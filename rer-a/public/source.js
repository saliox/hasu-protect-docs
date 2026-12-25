// D'où vient l'état affiché : du serveur, ou d'une simulation dans le navigateur pour la démo.
import { lireSiri } from './coeur/lecture.js';
import { Suivi } from './coeur/suivi.js';
import { simuler } from './coeur/simulateur.js';

export function ouvrirSource(demo) {
  if (!demo) return async () => {
    const r = await fetch('api/etat', { signal: AbortSignal.timeout(25000) });
    if (!r.ok) throw new Error(`Serveur : ${r.status}`);
    return r.json();
  };
  let suivi = new Suivi();
  return async () => {
    const t = Date.now(), PAS = 60000;
    if (t - (suivi.dernier ?? 0) > 10 * PAS) suivi = new Suivi(); // premier affichage ou retour de veille
    for (let x = suivi.dernier ? suivi.dernier + PAS : t - 12 * PAS; x <= t; x += PAS) suivi.integrer(x, lireSiri(simuler(x)).courses);
    return { ...suivi.etat(t), erreur: null };
  };
}
