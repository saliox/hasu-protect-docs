// Fabrique des réponses au format PRIM, avec des pannes volontaires. Sert aux tests et à la démo.
// Tout dépend uniquement de l'heure demandée : le même instant donne toujours la même réponse.
import { GARES, LIGNE, chemin } from './ligne.js';

const MIN = 60000, RYTHME = 4 * MIN, CYCLE = 14;
const ROUTES = [['boissysaintleger', 'saintgermainenlaye'], ['marnelavalleechessy', 'cergylehaut'], ['boissysaintleger', 'saintgermainenlaye'], ['marnelavalleechessy', 'poissy']];
const CODES = { saintgermainenlaye: 'ZEBU', cergylehaut: 'UPAC', poissy: 'TERI', boissysaintleger: 'NEGE', marnelavalleechessy: 'QIKY' };
const CENTRE = 'chateletleshalles';
const iso = (t) => new Date(t).toISOString();

/** Pannes : 3 bloqué, 6-7 trou, 10 théorique, 12 fantôme à quai. */
export function simuler(t) {
  const courses = [];
  for (const sens of ['ouest', 'est']) {
    const decalage = sens === 'est' ? 2 * MIN : 0;
    const k0 = Math.floor((t - decalage) / RYTHME);
    for (let k = k0 - 18; k <= k0 + 28; k++) {
      const phase = (((k + (sens === 'est' ? 7 : 0)) % CYCLE) + CYCLE) % CYCLE;
      if (phase === 6 || phase === 7) continue;
      const r = ROUTES[((k % 4) + 4) % 4], [de, vers] = sens === 'ouest' ? r : [r[1], r[0]];
      const route = chemin(de, vers), centre = k * RYTHME + decalage;
      if (phase === 12 && t > centre - 20000) continue;
      const cumul = [0];
      for (let i = 1; i < route.length; i++) cumul.push(cumul[i - 1] + GARES.get(route[i - 1]).voisins.get(route[i]) * MIN);
      const depart = centre - cumul[route.indexOf(CENTRE)];
      const retard = phase === 3 ? Math.min(6 * MIN, Math.max(0, t - (centre - 10.5 * MIN))) : 0;
      const appels = route.map((g, i) => {
        const prevu = depart + cumul[i], touche = phase !== 3 || prevu > centre - 10.5 * MIN;
        return { g, prevu, attendu: prevu + (touche ? retard : 0) };
      }).filter((a) => a.attendu > t - 20000);
      if (!appels.length || appels[0].attendu > t + 90 * MIN) continue;
      courses.push({
        LineRef: { value: `STIF:Line::${LIGNE}:` },
        DatedVehicleJourneyRef: { value: `DEMO:${sens}:${k}` },
        DestinationName: [{ value: GARES.get(vers).nom }],
        JourneyNote: [{ value: CODES[vers] }],
        EstimatedCalls: { EstimatedCall: appels.map((a) => ({
          StopPointRef: { value: `DEMO:${a.g}` }, StopPointName: [{ value: GARES.get(a.g).nom }],
          AimedArrivalTime: iso(a.prevu), ...(phase === 10 ? {} : { ExpectedArrivalTime: iso(a.attendu) }),
        })) },
      });
    }
  }
  return { Siri: { ServiceDelivery: { ResponseTimestamp: iso(t), EstimatedTimetableDelivery: [{ EstimatedJourneyVersionFrame: [{ EstimatedVehicleJourney: courses }] }] } } };
}
