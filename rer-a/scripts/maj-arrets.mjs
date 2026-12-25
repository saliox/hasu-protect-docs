// Construit data/arrets.json (numéro d'arrêt -> gare) depuis le jeu ouvert « arrets-lignes » d'IDFM.
import { writeFile } from 'node:fs/promises';
import { LIGNE, GARES, gareParNom } from '../public/coeur/ligne.js';

const base = 'https://data.iledefrance-mobilites.fr/api/explore/v2.1/catalog/datasets/arrets-lignes/exports/json';
const r = await fetch(`${base}?where=${encodeURIComponent(`id="IDFM:${LIGNE}"`)}`);
if (!r.ok) throw new Error(`IDFM a répondu ${r.status}`);
const lignes = await r.json(), arrets = {}, rates = new Set();
for (const l of lignes) {
  const num = String(l.stop_id).match(/(\d+)$/)?.[1], gare = gareParNom(l.stop_name);
  if (num && gare) arrets[num] = gare; else rates.add(`${l.stop_id} ${l.stop_name}`);
}
// Le direct peut désigner un quai (ArR) plutôt que la gare (ZdA) : on ajoute les quais de chaque gare.
const zones = Object.keys(arrets).map((z) => `"${z}"`).join(',');
if (zones) {
  const q = await fetch(`${base.replace('arrets-lignes', 'arrets')}?select=arrid,zdaid&where=${encodeURIComponent(`zdaid in (${zones})`)}`);
  if (!q.ok) throw new Error(`IDFM (quais) a répondu ${q.status}`);
  for (const { arrid, zdaid } of await q.json()) arrets[arrid] ??= arrets[zdaid];
}
const absentes = [...GARES.values()].filter((g) => !Object.values(arrets).includes(g.id)).map((g) => g.nom);
console.log(`${Object.keys(arrets).length} arrêts reconnus. Non reconnus : ${[...rates].join(', ') || 'aucun'}. Gares sans arrêt : ${absentes.join(', ') || 'aucune'}.`);
if (!Object.keys(arrets).length) throw new Error('Aucun arrêt reconnu, fichier inchangé');
await writeFile(new URL('../data/arrets.json', import.meta.url), JSON.stringify(arrets, null, 1) + '\n');
