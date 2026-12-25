import { GARES, TRONCONS } from './coeur/ligne.js';
import { ouvrirSource } from './source.js';

const $ = (s) => document.querySelector(s);
const NS = 'http://www.w3.org/2000/svg';
const svg = (nom, attrs = {}, ...enfants) => { const e = document.createElementNS(NS, nom); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); e.append(...enfants); return e; };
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

/* ---- Plan ---- */
const COURTS = { houillescarrieressurseine: 'Houilles–Carrières', acheresgrandcormier: 'Grand-Cormier', noisylegrandmontdest: 'Noisy-le-Grand' };
const COLONNES = { cergy: [24, 0], poissy: [54, 6], stgermain: [204, 4], tronc: [114, 11], chessy: [24, 19], boissy: [204, 19] };
const places = new Map();
for (const b of ['tronc', 'cergy', 'poissy', 'stgermain', 'chessy', 'boissy']) {
  let [x, rang] = COLONNES[b];
  for (const g of [...GARES.values()].filter((g) => g.branches.includes(b))) {
    if (places.has(g.id)) continue;
    if (g.id === 'maisonslaffitte') rang = 8; // laisse la place à la branche de Poissy
    places.set(g.id, { x, y: 24 + rang++ * 37 });
  }
}
const carte = $('#carte'), voies = new Map(), noeuds = new Map(), trains = new Map();
const coucheTrains = svg('g');
for (const t of TRONCONS) {
  const cle = `${t.ouest}>${t.est}`;
  const a = places.get(t.ouest), b = places.get(t.est), m = b.y - Math.min(37, b.y - a.y) / 2;
  // Les longues liaisons restent droites, puis bifurquent juste avant la gare de jonction.
  const d = a.x === b.x ? `M${a.x} ${a.y}V${b.y}` : `M${a.x} ${a.y}V${b.y - 37}C${a.x} ${m},${b.x} ${m},${b.x} ${b.y}`;
  const p = svg('path', { class: 'voie', d });
  voies.set(cle, p); carte.append(p);
}
for (const g of GARES.values()) {
  const { x, y } = places.get(g.id);
  const n = svg('g', { class: 'gare', tabindex: 0, role: 'button', 'aria-label': g.nom },
    svg('rect', { class: 'zone', x: x - 18, y: y - 17, width: 164, height: 34, rx: 6 }),
    svg('circle', { class: 'halo', cx: x, cy: y, r: 13 }), svg('circle', { cx: x, cy: y, r: 6 }), svg('text', { x: x + 19, y: y + 4.5 }, COURTS[g.id] ?? g.nom));
  n.addEventListener('click', () => choisirGare(g.id));
  n.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choisirGare(g.id); } });
  noeuds.set(g.id, n); carte.append(n);
}
carte.append(coucheTrains);

function placer(t) {
  const direct = voies.get(`${t.de}>${t.vers}`), p = direct ?? voies.get(`${t.vers}>${t.de}`);
  if (!p) return null;
  const l = p.getTotalLength(), q = p.getPointAtLength(l * (direct ? t.part : 1 - t.part));
  return { x: q.x + (t.sens === 'est' ? 10 : -10), y: q.y };
}
function dessinerTrains() {
  const vus = new Set();
  for (const t of etat.trains) {
    const q = placer(t); if (!q) continue;
    vus.add(t.id);
    let n = trains.get(t.id);
    if (!n) {
      n = svg('g', {}, svg('circle', { class: 'zone', r: 13 }), svg('path', { d: t.sens === 'est' ? 'M-6-8H6V3L0 10-6 3Z' : 'M-6 8H6V-3L0-10-6-3Z' }));
      n.addEventListener('click', () => { choisi = t.id; dessinerTrains(); });
      trains.set(t.id, n); coucheTrains.append(n);
    }
    n.setAttribute('class', `train ${t.niveau}${choisi === t.id ? ' choisi' : ''}`);
    n.style.transform = `translate(${q.x}px,${q.y}px)`;
    if (choisi === t.id) $('#detail').textContent = `${t.mission ? t.mission + ', ' : ''}vers ${nom(t.dest)}, prochaine gare ${nom(t.vers)}. ${NIVEAUX[t.niveau]} : ${t.raison}`;
  }
  for (const [id, n] of trains) if (!vus.has(id)) {
    n.remove(); trains.delete(id);
    if (choisi === id) { choisi = null; $('#detail').textContent = "Ce train n'est plus sur le plan."; }
  }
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
  $('#resume').replaceChildren(...bloc);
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
  $('#favoris').replaceChildren(...favoris.map((f) => { const b = el('button', '', nom(f)); b.type = 'button'; b.setAttribute('aria-current', f === gare); b.onclick = () => choisirGare(f); return b; }));
  for (const b of $('#sens').children) b.setAttribute('aria-pressed', b.dataset.sens === sens);
  for (const [id, n] of noeuds) { n.setAttribute('aria-current', id === gare); n.classList.toggle('trou', !!etat?.gares?.[id][sens].trou); }
  if (!etat?.gares) return;
  const g = etat.gares[gare][sens], visibles = g.passages.filter((p) => p.heure > Date.now() - 45000 || p.niveau === 'fantome').slice(0, 8);
  resume({ ...g, passages: visibles });
  $('#passages').replaceChildren(...(visibles.length ? visibles.map(ligne) : [el('li', 'vide', 'Aucun passage à afficher. La gare est peut-être le terminus de ce sens.')]));
  dessinerTrains();
}
function fraicheur() {
  const s = etat?.dernier ? Math.max(0, Math.round((Date.now() - etat.dernier) / 1000)) : null;
  $('#releve').textContent = s == null ? 'Aucun relevé reçu' : s < 90 ? `Relevé il y a ${s} s` : `Relevé il y a ${Math.round(s / 60)} min`;
}
function choisirGare(id) { gare = id; memoire.ecrire('gare', id); dessiner(); if (innerWidth < 860) $('#tableau').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); }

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
dessiner(); actualiser();
setInterval(() => { if (!document.hidden) actualiser(); }, demo ? 5000 : 20000);
setInterval(fraicheur, 1000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) actualiser(); });
