// Moteur de fiabilité : il garde la mémoire des relevés successifs et repère les annonces qui ne
// tiennent pas debout. Il ne sait PAS ce qui se passe sur le quai : « fiable » veut dire
// « cohérent d'un relevé à l'autre », jamais « garanti ».
import { GARES, chemin } from './ligne.js';

const S = 1000, MIN = 60 * S;
export const SEUILS = {
  perime: 3 * MIN,        // relevé trop vieux
  recul: 3 * MIN,         // durée minimale pour juger une dérive
  memoire: 6 * MIN,       // historique gardé par arrêt
  bloqueAZero: 2 * MIN,   // temps passé « à l'approche »
  saut: 2.5 * MIN,        // variation d'heure jugée instable
  confiance: 2 * MIN,     // durée de suivi avant de dire « fiable »
  trouMin: 10 * MIN, trouRatio: 2.5, trouHorizon: 60 * MIN,
  fantomeVisible: 10 * MIN,
};

export class Suivi {
  constructor() { this.courses = new Map(); this.fantomes = []; this.dernier = null; this.partiel = false; }

  /** Intègre un relevé. `t` en ms, `courses` au format de lireSiri. */
  integrer(t, courses) {
    if (this.dernier != null && t <= this.dernier) return;
    // Une réponse vide ou amputée de moitié est une panne du flux, pas une disparition de trains.
    const actives = [...this.courses.values()].filter((c) => c.arrets.some((a) => (a.attendu ?? a.prevu) > t));
    const vues = new Set(courses.map((c) => c.id));
    const perdues = actives.filter((c) => !vues.has(c.id)).length;
    this.partiel = actives.length >= 4 && perdues > actives.length / 2;
    if (this.partiel && courses.length === 0) return;
    this.dernier = t;

    for (const c of courses) {
      const m = this.courses.get(c.id);
      const nouveau = { ...c, vuA: t, premier: m?.premier ?? t, passes: m?.passes ?? [], arrets: [] };
      for (const a of c.arrets) {
        const avant = m?.arrets.find((x) => x.gare === a.gare);
        const hist = (avant?.hist ?? []).filter((h) => t - h.t <= SEUILS.memoire);
        if (a.attendu != null) hist.push({ t, attendu: a.attendu });
        const proche = a.attendu != null && a.attendu - t <= MIN && a.attendu >= t - 45 * S;
        nouveau.arrets.push({ ...a, hist, zeroDepuis: proche ? avant?.zeroDepuis ?? t : null });
      }
      for (const a of m?.arrets ?? []) {
        if (c.arrets.some((x) => x.gare === a.gare)) continue;
        if (a.attendu != null && a.attendu > t + MIN && !a.supprime && !this.partiel) this.#fantome(m, a, t, courses);
        else if ((a.attendu ?? a.prevu) <= t + MIN) nouveau.passes.push({ gare: a.gare, heure: Math.min(a.attendu ?? a.prevu, t) });
      }
      this.courses.set(c.id, nouveau);
    }

    for (const [id, m] of this.courses) {
      if (vues.has(id)) continue;
      if (this.partiel) { if (t - m.vuA > 15 * MIN) this.courses.delete(id); continue; }
      const restants = m.arrets.filter((a) => a.attendu != null && !a.supprime && a.attendu > t + MIN);
      if (restants.length) {
        // Il devait encore rouler : même l'arrêt où il était « à quai » n'est donc pas confirmé.
        for (const a of m.arrets) if (a.attendu != null && !a.supprime && a.attendu > m.vuA - 45 * S) this.#fantome(m, a, t, courses);
      }
      this.courses.delete(id);
    }
    this.fantomes = this.fantomes.filter((f) => t - f.t <= SEUILS.fantomeVisible);
  }

  #fantome(m, a, t, courses) {
    // Le même train peut revenir sous un autre identifiant : ce n'est pas un fantôme.
    const rebaptise = courses.some((c) => c.id !== m.id && c.sens === m.sens && !this.courses.get(c.id)?.arrets.some((x) => x.hist.some((h) => h.t < t))
      && c.arrets.some((x) => x.gare === a.gare && Math.abs((x.attendu ?? x.prevu) - a.attendu) <= 90 * S));
    if (rebaptise || this.fantomes.some((f) => f.id === m.id && f.gare === a.gare)) return;
    this.fantomes.push({ id: m.id, gare: a.gare, sens: m.sens, dest: m.dest, mission: m.mission, attendu: a.attendu, t, aQuai: a.attendu - m.vuA <= 1.5 * MIN });
  }

  /** Verdict sur un arrêt d'une course : { niveau, raison }. */
  verdict(course, arret, t) {
    const min = (ms) => Math.max(1, Math.round(ms / MIN));
    if (arret.supprime) return { niveau: 'supprime', raison: 'Annoncé supprimé.' };
    if (arret.attendu == null) return { niveau: 'theorique', raison: "Horaire prévu, aucune donnée en direct sur ce train." };
    const age = t - this.dernier;
    if (age > SEUILS.perime) return { niveau: 'douteux', raison: `Données figées depuis ${min(age)} min.` };
    if (t - course.vuA > SEUILS.perime) return { niveau: 'douteux', raison: `Ce train n'est plus dans le flux depuis ${min(t - course.vuA)} min.` };
    if (arret.zeroDepuis != null && this.dernier - arret.zeroDepuis >= SEUILS.bloqueAZero) {
      return { niveau: 'douteux', raison: `Affiché « à l'approche » depuis ${min(this.dernier - arret.zeroDepuis)} min sans arriver.` };
    }
    const amont = course.arrets.find((x) => x !== arret && x.attendu != null && !x.supprime && x.attendu > this.dernier
      && x.attendu >= arret.attendu && chemin(x.gare, course.dest).includes(arret.gare));
    if (amont) return { niveau: 'douteux', raison: `Annoncé ici alors qu'il est encore attendu à ${GARES.get(amont.gare).nom}, avant.` };
    const h = arret.hist, fin = h.at(-1);
    const ref = h.filter((x) => fin.t - x.t >= SEUILS.recul).at(-1);
    if (ref) {
      const derive = fin.attendu - ref.attendu, duree = fin.t - ref.t;
      if (derive >= 0.75 * duree) return { niveau: 'douteux', raison: `L'attente ne baisse plus depuis ${min(duree)} min.` };
    }
    const debut = h[0];
    if (Math.abs(fin.attendu - debut.attendu) >= SEUILS.saut) {
      const d = fin.attendu - debut.attendu;
      return { niveau: 'douteux', raison: `Heure ${d > 0 ? 'repoussée' : 'avancée'} de ${min(Math.abs(d))} min en peu de temps.` };
    }
    if (fin.t - debut.t < SEUILS.confiance) return { niveau: 'verification', raison: 'Vient d\'apparaître, pas encore assez de recul.' };
    return { niveau: 'fiable', raison: `Heure stable depuis ${min(fin.t - debut.t)} min.` };
  }

  /** Position estimée : entre deux gares voisines, ou null si le train n'est pas encore parti. */
  position(course, t) {
    const suivant = course.arrets.find((a) => !a.supprime && (a.attendu ?? a.prevu) > t);
    if (!suivant) return null;
    const heure = suivant.attendu ?? suivant.prevu;
    const passe = [...course.passes, ...course.arrets.filter((a) => (a.attendu ?? a.prevu) <= t).map((a) => ({ gare: a.gare, heure: a.attendu ?? a.prevu }))]
      .sort((a, b) => a.heure - b.heure).at(-1);
    if (passe && passe.gare !== suivant.gare) {
      const route = chemin(passe.gare, suivant.gare);
      const durees = route.slice(1).map((g, i) => GARES.get(route[i]).voisins.get(g));
      const echelle = Math.max(1, heure - passe.heure) / durees.reduce((a, b) => a + b, 0);
      let debut = passe.heure;
      for (let i = 0; i < durees.length; i++) {
        const fin = debut + durees[i] * echelle;
        if (t <= fin || i === durees.length - 1) return troncon(route[i], route[i + 1], debut, fin, t);
        debut = fin;
      }
    }
    // Gare précédente inconnue : on recule depuis la prochaine, seulement si le train est tout proche.
    const avant = [...GARES.get(suivant.gare).voisins].find(([v]) => {
      const r = chemin(v, course.dest);
      return r[1] === suivant.gare;
    });
    if (!avant || heure - t > avant[1] * MIN) return null;
    return troncon(avant[0], suivant.gare, heure - avant[1] * MIN, heure, t);
  }

  /** Vue complète pour l'interface, à l'instant t. */
  etat(t) {
    const gares = {}, trains = [];
    for (const id of GARES.keys()) gares[id] = { est: { passages: [], trou: null }, ouest: { passages: [], trou: null } };
    const perime = this.dernier == null || t - this.dernier > SEUILS.perime;
    for (const c of this.courses.values()) {
      const pos = this.position(c, t);
      let pire = null;
      for (const a of c.arrets) {
        const heure = a.attendu ?? a.prevu;
        if (heure < t - 45 * S) continue;
        const v = this.verdict(c, a, t);
        if (!pire) pire = v; // le verdict de la prochaine gare représente le train
        if (a.gare === c.dest) continue; // on ne monte pas à bord au terminus
        gares[a.gare][c.sens].passages.push({ id: c.id, dest: c.dest, mission: c.mission, heure, voie: a.voie, ...v });
      }
      if (pos && pire) trains.push({ id: c.id, dest: c.dest, mission: c.mission, sens: c.sens, ...pos, ...pire });
    }
    for (const f of this.fantomes) {
      if (f.gare === f.dest || f.attendu > t + 15 * MIN) continue;
      gares[f.gare][f.sens].passages.push({ id: f.id, dest: f.dest, mission: f.mission, heure: f.attendu, voie: '', niveau: 'fantome',
        raison: f.aQuai ? "Annoncé à l'approche, puis effacé de toute la ligne." : `Effacé des annonces il y a ${Math.max(1, Math.round((t - f.t) / MIN))} min.` });
    }
    for (const g of Object.values(gares)) for (const s of ['est', 'ouest']) {
      g[s].passages.sort((a, b) => a.heure - b.heure);
      if (!perime) g[s].trou = trouver(g[s].passages, t);
    }
    return { t, dernier: this.dernier, perime, partiel: this.partiel, gares, trains };
  }
}

// `debut` et `fin` permettent à l'interface d'animer le train entre deux relevés.
const troncon = (de, vers, debut, fin, t) => ({ de, vers, debut, fin, part: Math.min(1, Math.max(0, (t - debut) / Math.max(1, fin - debut))) });

/** Premier intervalle anormalement long, comparé au rythme habituel de la gare. */
export function trouver(passages, t) {
  const h = passages.filter((p) => !['fantome', 'supprime'].includes(p.niveau) && p.heure > t && p.heure < t + SEUILS.trouHorizon).map((p) => p.heure);
  if (h.length < 4) return null;
  const ecarts = h.slice(1).map((x, i) => x - h[i]);
  const mediane = [...ecarts].sort((a, b) => a - b)[Math.floor(ecarts.length / 2)];
  const seuil = Math.max(SEUILS.trouMin, SEUILS.trouRatio * mediane);
  const bornes = [t, ...h];
  for (let i = 1; i < bornes.length; i++) {
    if (bornes[i] - bornes[i - 1] >= seuil) {
      return { debut: bornes[i - 1], fin: bornes[i], minutes: Math.round((bornes[i] - bornes[i - 1]) / MIN), habituel: Math.max(1, Math.round(mediane / MIN)) };
    }
  }
  return null;
}
