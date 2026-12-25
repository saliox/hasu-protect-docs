// Topologie du RER A. Le réseau est un arbre : un seul chemin entre deux gares.
// Chaque branche est décrite d'ouest en est ; `min` = temps de parcours APPROXIMATIF depuis la gare
// précédente. Il ne sert qu'à placer un train quand sa gare précédente est inconnue, et au simulateur.
export const LIGNE = 'C01742';

const BRANCHES = [
  ['cergy', [['Cergy–Le Haut', 0], ['Cergy–Saint-Christophe', 3], ['Cergy–Préfecture', 3], ['Neuville–Université', 4], ["Conflans–Fin-d'Oise", 4], ['Achères–Ville', 4], ['Maisons-Laffitte', 7], ['Sartrouville', 3], ['Houilles–Carrières-sur-Seine', 4], ['Nanterre–Préfecture', 6]]],
  ['poissy', [['Poissy', 0], ['Achères–Grand-Cormier', 5], ['Maisons-Laffitte', 5]]],
  ['stgermain', [['Saint-Germain-en-Laye', 0], ['Le Vésinet–Le Pecq', 4], ['Le Vésinet–Centre', 2], ['Chatou–Croissy', 2], ['Rueil-Malmaison', 3], ['Nanterre–Ville', 4], ['Nanterre–Université', 2], ['Nanterre–Préfecture', 2]]],
  ['tronc', [['Nanterre–Préfecture', 0], ['La Défense', 3], ['Charles de Gaulle–Étoile', 4], ['Auber', 3], ['Châtelet–Les Halles', 3], ['Gare de Lyon', 3], ['Nation', 3], ['Vincennes', 4]]],
  ['chessy', [['Vincennes', 0], ['Val de Fontenay', 4], ['Neuilly-Plaisance', 3], ['Bry-sur-Marne', 3], ["Noisy-le-Grand–Mont d'Est", 2], ['Noisy–Champs', 3], ['Noisiel', 3], ['Lognes', 2], ['Torcy', 3], ['Bussy-Saint-Georges', 4], ["Val d'Europe", 5], ['Marne-la-Vallée–Chessy', 3]]],
  ['boissy', [['Vincennes', 0], ['Fontenay-sous-Bois', 2], ['Nogent-sur-Marne', 3], ['Joinville-le-Pont', 3], ['Saint-Maur–Créteil', 2], ['Le Parc de Saint-Maur', 2], ['Champigny', 2], ['La Varenne–Chennevières', 2], ['Sucy–Bonneuil', 3], ['Boissy-Saint-Léger', 3]]],
];

export const normaliser = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/\bst\b/g, 'saint').replace(/\b(rer|gare rer)\b/g, '').replace(/[^a-z0-9]/g, '');

export const GARES = new Map(); // id -> { id, nom, voisins: Map(id -> minutes), branches }
export const TRONCONS = [];     // { ouest, est, min, branche }
for (const [branche, gares] of BRANCHES) {
  let avant = null;
  for (const [nom, min] of gares) {
    const id = normaliser(nom);
    if (!GARES.has(id)) GARES.set(id, { id, nom, voisins: new Map(), branches: [] });
    const g = GARES.get(id);
    g.branches.push(branche);
    if (avant) {
      g.voisins.set(avant, min); GARES.get(avant).voisins.set(id, min);
      TRONCONS.push({ ouest: avant, est: id, min, branche });
    }
    avant = id;
  }
}

const ALIAS = {
  conflansfindoise: ['conflansfindoiserer', 'conflansfindoisegare'],
  chateletleshalles: ['chatelet', 'chateletleshallesrer'],
  charlesdegaulleetoile: ['etoile', 'charlesdegaulle'],
  ladefense: ['ladefensegrandearche', 'grandearche'],
  marnelavalleechessy: ['chessy', 'marnelavalleechessydisneyland', 'marnelavallee', 'garedemarnelavalleechessy'],
  noisylegrandmontdest: ['noisylegrand'],
  houillescarrieressurseine: ['houilles', 'houillescarrieres'],
  boissysaintleger: ['boissy'], saintgermainenlaye: ['saintgermain'], cergylehaut: ['cergy'],
  lavarennechennevieres: ['lavarenne'], neuvilleuniversite: ['neuville'],
};
const PAR_NOM = new Map([...GARES.keys()].map((id) => [id, id]));
for (const [id, noms] of Object.entries(ALIAS)) for (const n of noms) PAR_NOM.set(n, id);
export const gareParNom = (nom) => {
  const n = normaliser(nom);
  return PAR_NOM.get(n) ?? PAR_NOM.get(n.replace(/^gare(de|d)?/, '')) ?? null;
};

// Abscisse ouest -> est, en minutes depuis Nanterre–Préfecture.
const ABSCISSE = new Map([['nanterreprefecture', 0]]);
for (const file = ['nanterreprefecture']; file.length;) {
  const a = file.shift();
  for (const t of TRONCONS) {
    if (t.ouest === a && !ABSCISSE.has(t.est)) { ABSCISSE.set(t.est, ABSCISSE.get(a) + t.min); file.push(t.est); }
    if (t.est === a && !ABSCISSE.has(t.ouest)) { ABSCISSE.set(t.ouest, ABSCISSE.get(a) - t.min); file.push(t.ouest); }
  }
}

/** Sens de circulation entre deux gares : 'est', 'ouest' ou null. */
export function sensEntre(a, b) {
  const d = ABSCISSE.get(b) - ABSCISSE.get(a);
  return d > 0 ? 'est' : d < 0 ? 'ouest' : null;
}

const cacheChemins = new Map();
/** Liste des gares de a à b incluses. */
export function chemin(a, b) {
  const cle = `${a}>${b}`;
  if (cacheChemins.has(cle)) return cacheChemins.get(cle);
  const venuDe = new Map([[a, null]]);
  for (const file = [a]; file.length;) {
    const x = file.shift();
    if (x === b) break;
    for (const v of GARES.get(x)?.voisins.keys() ?? []) if (!venuDe.has(v)) { venuDe.set(v, x); file.push(v); }
  }
  const r = [];
  if (venuDe.has(b)) for (let x = b; x != null; x = venuDe.get(x)) r.unshift(x);
  cacheChemins.set(cle, r);
  return r;
}
