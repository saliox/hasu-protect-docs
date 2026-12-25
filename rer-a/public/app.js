import { GARES, TRONCONS, chemin } from './coeur/ligne.js';
import { ouvrirSource } from './source.js';

const $ = (s) => document.querySelector(s);
const NS = 'http://www.w3.org/2000/svg';
const svg = (nom, attrs = {}, ...enfants) => { const e = document.createElementNS(NS, nom); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); e.append(...enfants); return e; };
/** Ne remplace le contenu que s'il a changé : le focus et la lecture vocale ne sautent pas chaque seconde. */
const remplir = (cible, ...enfants) => { const neuf = el('div', '', ...enfants); if (neuf.innerHTML !== cible.innerHTML) cible.replaceChildren(...neuf.childNodes); };
const el = (nom, classe, ...enfants) => { const e = document.createElement(nom); if (classe) e.className = classe; e.append(...enfants); return e; };
const NIVEAUX = { fiable: 'Fiable', douteux: 'Douteux', fantome: 'Fantôme', supprime: 'Supprimé', theorique: 'Théorique', verification: 'À vérifier' };
const ERREURS = {
  cle: "La clé PRIM manque ou est refusée : aucun passage en direct.",
  quota: 'Le quota de relevés PRIM est atteint : les données ne sont plus actualisées.',
  prim: 'PRIM ne répond pas correctement : les données peuvent être anciennes.',
  serveur: 'Connexion impossible : ce que tu vois peut être dépassé.',
};
const nom = (id) => GARES.get(id)?.nom ?? id;
const heure = (t) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' });

const memoire = {
  lire(cle, defaut) { try { return JSON.parse(localStorage.getItem('rera.' + cle)) ?? defaut; } catch { return defaut; } },
  ecrire(cle, v) { try { localStorage.setItem('rera.' + cle, JSON.stringify(v)); } catch { /* stockage refusé : on continue sans */ } },
};
let gare = memoire.lire('gare', 'chateletleshalles'), sens = memoire.lire('sens', 'est');
if (!GARES.has(gare)) gare = 'chateletleshalles';
if (sens !== 'ouest') sens = 'est';
const lus = memoire.lire('favoris', []);
let favoris = Array.isArray(lus) ? lus.filter((g) => GARES.has(g)) : [];
let etat = null, choisi = null;

$('#gare').append(...[...GARES.values()].sort((a, b) => a.nom.localeCompare(b.nom, 'fr')).map((g) => new Option(g.nom, g.id)));

/* ---- Plan : une seule ligne verticale, avec la branche choisie à chaque bout ---- */
const OUEST = { cergy: 'Cergy', poissy: 'Poissy', stgermain: 'Saint-Germain' }, EST = { chessy: 'Chessy', boissy: 'Boissy' };
const PAS = 50, AXE = 58, VOIE = 11, HAUT = 34;
const CORRESP = {
  ladefense: ['1', 'E'], charlesdegaulleetoile: ['1', '2', '6'], auber: ['3', '7', '8', '9', 'E'], chateletleshalles: ['1', '4', '7', '11', '14', 'B', 'D'],
  garedelyon: ['1', '14', 'D'], nation: ['1', '2', '6', '9'], valdefontenay: ['E'],
};
const TEINTES = { 1: '#ffcd00', 2: '#003ca6', 3: '#837902', 4: '#cf009e', 6: '#6eca97', 7: '#fa9aba', 8: '#e19bdf', 9: '#b6bd00', 11: '#704b1c', 14: '#62259d', B: '#3b82c4', D: '#00814f', E: '#b0578f' };
const CLAIRES = ['2', '3', '4', '11', '14', 'B', 'D', 'E'];
let brancheOuest = memoire.lire('ouest', 'cergy'), brancheEst = memoire.lire('est', 'chessy');
if (!OUEST[brancheOuest]) brancheOuest = 'cergy';
if (!EST[brancheEst]) brancheEst = 'chessy';
const carte = $('#carte'), noeuds = new Map(), trains = new Map(), hauteurs = new Map();
let coucheTrains = null;

function suivreGare() {
  const b = GARES.get(gare).branches;
  if (!b.includes('tronc')) {
    if (!b.includes(brancheOuest)) brancheOuest = b.find((x) => OUEST[x]) ?? brancheOuest;
    if (!b.includes(brancheEst)) brancheEst = b.find((x) => EST[x]) ?? brancheEst;
  }
}
const BOUTS = { cergy: 'cergylehaut', poissy: 'poissy', stgermain: 'saintgermainenlaye', chessy: 'marnelavalleechessy', boissy: 'boissysaintleger' };

function dessinerLigne() {
  const route = chemin(BOUTS[brancheOuest], BOUTS[brancheEst]);
  hauteurs.clear(); noeuds.clear(); trains.clear();
  route.forEach((g, i) => hauteurs.set(g, HAUT + i * PAS));
  const bas = HAUT + (route.length - 1) * PAS;
  carte.setAttribute('viewBox', `0 0 380 ${bas + HAUT}`);
  const fourches = [];
  for (const t of TRONCONS) {
    const o = hauteurs.get(t.ouest), e = hauteurs.get(t.est);
    if (o == null && e != null) fourches.push(`M${AXE - 14} ${e}C${AXE - 14} ${e - 22},${AXE - 44} ${e - 12},${AXE - 44} ${e - 40}`);
    if (e == null && o != null) fourches.push(`M${AXE - 14} ${o}C${AXE - 14} ${o + 22},${AXE - 44} ${o + 12},${AXE - 44} ${o + 40}`);
  }
  coucheTrains = svg('g');
  carte.replaceChildren(
    ...fourches.map((d) => svg('path', { class: 'fourche', d })),
    svg('path', { class: 'quai', d: `M${AXE} ${HAUT}V${bas}` }),
    ...[-VOIE, VOIE].map((x) => svg('path', { class: 'rail', d: `M${AXE + x} ${HAUT - 8}V${bas + 8}` })),
    ...route.map((id) => {
      const y = hauteurs.get(id), g = GARES.get(id), lien = CORRESP[id] ?? [];
      const pastilles = lien.map((l, i) => svg('g', { transform: `translate(${105 + i * 21} ${y + 13})` },
        svg('rect', { x: -9, y: -9, width: 18, height: 18, rx: /\d/.test(l) ? 9 : 5, fill: TEINTES[l] }),
        svg('text', { class: 'lettre', y: 4, fill: CLAIRES.includes(l) ? '#fff' : '#1c1211' }, l)));
      const n = svg('g', { class: 'gare', tabindex: 0, role: 'button' },
        svg('rect', { class: 'zone', x: 86, y: y - 23, width: 292, height: 46, rx: 8 }),
        svg('rect', { class: 'arret', x: AXE - 24, y: y - 3.5, width: 48, height: 7, rx: 3.5 }),
        svg('text', { class: 'nom', x: 96, y: lien.length ? y - 2 : y + 5.5 }, g.nom),
        ...pastilles, svg('text', { class: 'vide', x: 370, y: y + 15 }), svg('text', { class: 'delai', x: 370, y: y + 5.5 }));
      n.addEventListener('click', () => choisirGare(id));
      n.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choisirGare(id); } });
      noeuds.set(id, n);
      return n;
    }),
    coucheTrains);
}

// Petit train vu de dessus, nez vers le bas ; retourné pour l'autre sens.
const silhouette = () => svg('g', { class: 'rame' },
  svg('path', { class: 'caisse', d: 'M-7.5-20Q-7.5-23-4.5-23H4.5Q7.5-23 7.5-20V13Q7.5 23 0 23T-7.5 13Z' }),
  svg('path', { class: 'vitre', d: 'M-5 12.5Q0 9.5 5 12.5Q4.5 18.5 0 18.5T-5 12.5Z' }),
  svg('path', { class: 'toit', d: 'M-3.5-18H3.5V-9H-3.5ZM-3.5-5.5H3.5V4.5H-3.5Z' }));

function dessinerTrains() {
  const vus = new Set();
  for (const t of etat.trains) {
    if (!hauteurs.has(t.de) || !hauteurs.has(t.vers)) continue;
    vus.add(t.id);
    let n = trains.get(t.id);
    if (!n) {
      const rame = silhouette();
      if (t.sens === 'ouest') rame.setAttribute('transform', 'rotate(180) scale(.86)');
      else rame.setAttribute('transform', 'scale(.86)');
      n = { g: svg('g', {}, svg('rect', { class: 'zone', x: -13, y: -24, width: 26, height: 48 }), rame) };
      n.g.addEventListener('click', () => { choisi = choisi === t.id ? null : t.id; dessinerTrains(); });
      trains.set(t.id, n); coucheTrains.append(n.g);
    }
    n.t = t;
    const classe = `train ${t.niveau}${t.sens === sens ? '' : ' autre'}${choisi === t.id ? ' choisi' : ''}`;
    if (n.g.getAttribute('class') !== classe) {
      n.g.setAttribute('class', classe);
      if (t.niveau === 'douteux' || choisi === t.id) coucheTrains.append(n.g); // toujours visible par-dessus les autres
    }
  }
  for (const [id, n] of trains) if (!vus.has(id)) { n.g.remove(); trains.delete(id); }
  const c = etat.trains.find((t) => t.id === choisi), d = $('#detail');
  if (!c) choisi = null;
  d.hidden = !c;
  if (c) {
    const texte = `Vers ${nom(c.dest)}${c.mission ? ` (${c.mission})` : ''}. Prochaine gare : ${nom(c.vers)}, ${heure(c.fin)}. ${NIVEAUX[c.niveau]} : ${c.raison}`;
    if (d.textContent !== texte) d.textContent = texte;
  }
  animer();
}
/** Place chaque train selon l'heure exacte : arrêt court en gare, puis départ et freinage progressifs. */
function animer() {
  const t = Date.now();
  for (const { g, t: x } of trains.values()) {
    const brut = Math.min(1, Math.max(0, (t - x.debut) / Math.max(1, x.fin - x.debut)));
    const f = Math.max(0, (brut - 0.15) / 0.85), doux = f * f * (3 - 2 * f);
    const a = hauteurs.get(x.de), b = hauteurs.get(x.vers);
    g.setAttribute('transform', `translate(${AXE + (x.sens === 'est' ? VOIE : -VOIE)} ${(a + (b - a) * doux).toFixed(2)})`);
  }
}
function dessinerDelais() {
  for (const [id, n] of noeuds) {
    const g = etat?.gares?.[id][sens], p = g?.passages.find((x) => x.niveau === 'fiable' && x.heure > Date.now() - 45000);
    const d = p ? `${minutes(p)} min` : g?.passages.length ? '?' : '';
    n.lastChild.textContent = d;
    n.lastChild.setAttribute('y', hauteurs.get(id) + (g?.trou ? -2 : 5.5));
    n.querySelector('.vide').textContent = g?.trou ? `trou ${g.trou.minutes} min` : '';
    n.setAttribute('aria-current', id === gare);
    n.classList.toggle('trou', !!g?.trou);
    n.setAttribute('aria-label', `${nom(id)}${p ? `, prochain train crédible dans ${d}` : ''}${g?.trou ? `, trou de ${g.trou.minutes} min` : ''}`);
  }
}
function dessinerBranches() {
  for (const [zone, noms, active] of [['#ouest', OUEST, brancheOuest], ['#est', EST, brancheEst]]) {
    for (const b of $(zone).children) b.setAttribute('aria-pressed', b.dataset.branche === active);
  }
}
for (const [zone, noms] of [['#ouest', OUEST], ['#est', EST]]) {
  $(zone).append(...Object.entries(noms).map(([id, n]) => { const b = el('button', '', n); b.type = 'button'; b.dataset.branche = id; return b; }));
  $(zone).addEventListener('click', (e) => {
    const b = e.target.closest('button')?.dataset.branche; if (!b) return;
    if (OUEST[b]) { brancheOuest = b; memoire.ecrire('ouest', b); } else { brancheEst = b; memoire.ecrire('est', b); }
    dessinerLigne(); dessiner();
  });
}

/* ---- Tableau ---- */
const minutes = (p) => Math.max(0, Math.floor((p.heure - Date.now()) / 60000));
const attente = (p) => (minutes(p) === 0 ? "À l'approche" : `${minutes(p)} min`);

function resume(g) {
  const bloc = [];
  const bon = g.passages.find((p) => p.niveau === 'fiable');
  if (bon) {
    bloc.push(el('p', '', 'Prochain train crédible'), el('p', 'gros', attente(bon)), el('p', '', `vers ${nom(bon.dest)}, à ${heure(bon.heure)}`));
  } else {
    bloc.push(el('p', 'gros', 'Rien de sûr'), el('p', '', g.passages.length ? "Aucun des trains annoncés n'est confirmé pour l'instant." : 'Aucun train annoncé dans ce sens.'));
  }
  const piege = g.passages.find((p) => ['douteux', 'fantome'].includes(p.niveau) && (!bon || p.heure < bon.heure));
  if (piege) bloc.push(el('p', 'alerte', `Ne compte pas sur le train annoncé à ${heure(piege.heure)} vers ${nom(piege.dest)}. ${piege.raison}`));
  if (g.trou) {
    const p = el('p', 'alerte', `Trou de ${g.trou.minutes} min sans train ${g.trou.debut <= etat.t ? `jusqu'à ${heure(g.trou.fin)}` : `entre ${heure(g.trou.debut)} et ${heure(g.trou.fin)}`}, au lieu de ${g.trou.habituel} min d'habitude.`);
    bloc.push(p);
  }
  remplir($('#resume'), ...bloc);
}
function ligne(p) {
  const li = el('li', p.niveau);
  const dest = el('span', 'dest', nom(p.dest));
  if (p.mission) dest.append(' ', el('small', '', p.mission));
  if (p.voie) dest.append(' ', el('small', '', `voie ${p.voie}`));
  li.append(el('div', 'attente', `${minutes(p)} min`, el('small', '', heure(p.heure))), el('div', 'haut', dest, el('span', 'avis', NIVEAUX[p.niveau])), el('div', 'raison', p.raison));
  return li;
}
function dessiner() {
  $('#gare').value = gare;
  $('#favori').setAttribute('aria-pressed', favoris.includes(gare));
  remplir($('#favoris'), ...favoris.map((f) => { const b = el('button', '', nom(f)); b.type = 'button'; b.setAttribute('aria-current', f === gare); b.dataset.gare = f; return b; }));
  for (const b of $('#sens').children) b.setAttribute('aria-pressed', b.dataset.sens === sens);
  dessinerBranches(); dessinerDelais();
  if (!etat?.gares) return;
  const g = etat.gares[gare][sens], visibles = g.passages.filter((p) => p.heure > Date.now() - 45000 || p.niveau === 'fantome').slice(0, 8);
  resume({ ...g, passages: visibles });
  remplir($('#passages'), ...(visibles.length ? visibles.map(ligne) : [el('li', 'vide', 'Aucun passage à afficher. La gare est peut-être le terminus de ce sens.')]));
  dessinerTrains();
}
function fraicheur() {
  const s = etat?.dernier ? Math.max(0, Math.round((Date.now() - etat.dernier) / 1000)) : null;
  $('#releve').textContent = s == null ? 'Aucun relevé reçu' : s < 90 ? `Relevé il y a ${s} s` : `Relevé il y a ${Math.round(s / 60)} min`;
}
function choisirGare(id) {
  const avant = brancheOuest + brancheEst;
  gare = id; memoire.ecrire('gare', id); suivreGare();
  if (avant !== brancheOuest + brancheEst) dessinerLigne();
  dessiner();
  if (innerWidth < 860) $('#tableau').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
}

$('#favoris').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) choisirGare(b.dataset.gare); });
$('#gare').addEventListener('change', (e) => choisirGare(e.target.value));
$('#favori').addEventListener('click', () => { favoris = favoris.includes(gare) ? favoris.filter((f) => f !== gare) : [...favoris, gare]; memoire.ecrire('favoris', favoris); dessiner(); });
$('#sens').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { sens = b.dataset.sens; memoire.ecrire('sens', sens); dessiner(); } });

const demo = $('meta[name=mode]').content === 'demo' || new URLSearchParams(location.search).has('demo');
const source = ouvrirSource(demo);
async function actualiser() {
  let erreur = null;
  try { etat = await source(); erreur = etat.erreur; } catch { erreur = 'serveur'; }
  const b = $('#bandeau');
  b.textContent = demo ? 'Démonstration : ces trains sont inventés, avec des pannes volontaires. Ne t\'en sers pas pour voyager.' : ERREURS[erreur] ?? (etat?.partiel ? 'Le flux PRIM est incomplet : des trains peuvent manquer.' : '');
  b.hidden = !b.textContent;
  dessiner(); fraicheur();
}
suivreGare(); dessinerLigne(); dessiner(); actualiser();
setInterval(() => { if (!document.hidden) actualiser(); }, demo ? 5000 : 10000);
setInterval(() => { fraicheur(); if (etat?.gares && !document.hidden) dessiner(); }, 1000);
if (matchMedia('(prefers-reduced-motion:reduce)').matches) setInterval(animer, 5000);
else (function boucle() { animer(); requestAnimationFrame(boucle); })();
document.addEventListener('visibilitychange', () => { if (!document.hidden) actualiser(); });
