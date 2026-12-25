// Traduit une réponse PRIM (SIRI Lite « estimated-timetable ») en une liste de courses simple.
import { LIGNE, GARES, gareParNom, sensEntre } from './ligne.js';

const liste = (x) => (Array.isArray(x) ? x : x == null ? [] : [x]);
const texte = (x) => { const v = liste(x)[0]; return (typeof v === 'object' ? v?.value : v) ?? ''; };
const date = (x) => { const t = Date.parse(x ?? ''); return Number.isFinite(t) ? t : null; };
const numero = (ref) => String(ref).match(/(\d+):?$/)?.[1] ?? null;

/**
 * @param {object} siri  réponse brute
 * @param {Record<string,string>} arrets  numéro d'arrêt IDFM -> id de gare
 * @returns {{t:number|null, courses:Array, inconnus:string[]}}  temps en millisecondes
 */
export function lireSiri(siri, arrets = {}) {
  const livraison = siri?.Siri?.ServiceDelivery;
  if (!livraison) throw new Error('Réponse PRIM illisible : ServiceDelivery absent');
  const inconnus = new Set();
  const courses = [];
  for (const d of liste(livraison.EstimatedTimetableDelivery)) {
    for (const f of liste(d.EstimatedJourneyVersionFrame)) {
      for (const v of liste(f.EstimatedVehicleJourney)) {
        if (!texte(v.LineRef).includes(LIGNE)) continue;
        const id = texte(v.DatedVehicleJourneyRef) || texte(v.FramedVehicleJourneyRef?.DatedVehicleJourneyRef);
        if (!id) continue;
        const arretsCourse = [];
        for (const c of liste(v.EstimatedCalls?.EstimatedCall)) {
          const ref = texte(c.StopPointRef);
          const gare = arrets[numero(ref)] ?? gareParNom(texte(c.StopPointName));
          if (!GARES.has(gare)) { inconnus.add(ref); continue; }
          arretsCourse.push({
            gare,
            attendu: date(c.ExpectedArrivalTime) ?? date(c.ExpectedDepartureTime),
            prevu: date(c.AimedArrivalTime) ?? date(c.AimedDepartureTime),
            supprime: [c.ArrivalStatus, c.DepartureStatus].some((s) => /cancel/i.test(texte(s))),
            voie: texte(c.ArrivalPlatformName),
          });
        }
        const utiles = arretsCourse.filter((a) => a.attendu ?? a.prevu)
          .sort((a, b) => (a.attendu ?? a.prevu) - (b.attendu ?? b.prevu));
        if (!utiles.length) continue;
        const destNom = texte(v.DestinationName) || texte(liste(v.EstimatedCalls?.EstimatedCall)[0]?.DestinationDisplay);
        const dest = arrets[numero(texte(v.DestinationRef))] ?? gareParNom(destNom) ?? utiles.at(-1).gare;
        const sens = sensEntre(utiles[0].gare, utiles.at(-1).gare) ?? sensEntre(utiles[0].gare, dest);
        if (!sens) continue; // terminus seul restant : plus rien à prendre
        courses.push({
          id, dest, sens, mission: texte(v.JourneyNote) || texte(v.VehicleJourneyName), arrets: utiles,
        });
      }
    }
  }
  return { t: date(livraison.ResponseTimestamp), courses, inconnus: [...inconnus] };
}
