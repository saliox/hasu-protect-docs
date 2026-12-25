// Serveur sans dépendance : il interroge PRIM une seule fois pour tous les visiteurs et garde la clé secrète.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LIGNE } from './public/coeur/ligne.js';
import { lireSiri } from './public/coeur/lecture.js';
import { Suivi } from './public/coeur/suivi.js';

const ICI = fileURLToPath(new URL('.', import.meta.url)), PUBLIC = join(ICI, 'public');
const URL_PRIM = `https://prim.iledefrance-mobilites.fr/marketplace/estimated-timetable?LineRef=${encodeURIComponent(`STIF:Line::${LIGNE}:`)}`;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const JOUR = 86400000;

/** Relève PRIM au plus une fois par minute, seulement si quelqu'un regarde, sans dépasser le quota du jour. */
export class Collecteur {
  constructor({ cle, arrets, quota = 1000, recuperer = fetch, horloge = Date.now }) {
    Object.assign(this, { cle, arrets, quota, recuperer, horloge });
    this.suivi = new Suivi(); this.jour = null; this.faits = 0; this.prochain = 0; this.erreur = null; this.inconnus = []; this.enCours = null;
  }
  actualiser() {
    const t = this.horloge();
    if (this.enCours) return this.enCours;
    if (t < this.prochain) return Promise.resolve();
    this.enCours = this.#relever(t).finally(() => { this.enCours = null; });
    return this.enCours;
  }
  async #relever(t) {
    const jour = Math.floor(t / JOUR);
    if (jour !== this.jour) { this.jour = jour; this.faits = 0; }
    const reste = this.quota - this.faits, finJour = (jour + 1) * JOUR;
    if (reste <= 0) { this.prochain = finJour; this.erreur = 'quota'; return; }
    this.faits++;
    this.prochain = t + Math.max(60000, (finJour - t) / reste);
    try {
      const r = await this.recuperer(URL_PRIM, { headers: { accept: 'application/json', ...(this.cle ? { apikey: this.cle } : {}) }, signal: AbortSignal.timeout(20000) });
      if (r.status === 429) { this.prochain = t + 600000; this.erreur = 'quota'; return; }
      if (r.status === 401 || r.status === 403) { this.erreur = 'cle'; return; }
      if (!r.ok) { this.erreur = 'prim'; return; }
      const { t: tPrim, courses, inconnus } = lireSiri(await r.json(), this.arrets);
      this.inconnus = inconnus;
      this.suivi.integrer(tPrim ?? t, courses);
      this.erreur = null;
    } catch (e) {
      console.error('Relevé PRIM impossible :', e.message);
      this.erreur = 'prim';
    }
  }
  async etat() {
    await this.actualiser();
    return { ...this.suivi.etat(this.horloge()), erreur: this.erreur, arretsInconnus: this.inconnus.length };
  }
}

export function creerServeur(collecteur) {
  return http.createServer(async (req, res) => {
    const envoyer = (code, type, corps, cache = 'no-cache') => {
      res.writeHead(code, { 'content-type': `${type}; charset=utf-8`, 'cache-control': cache, 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
        'content-security-policy': "default-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; frame-ancestors 'none'; base-uri 'none'" });
      res.end(req.method === 'HEAD' ? undefined : corps);
    };
    if (!['GET', 'HEAD'].includes(req.method)) return envoyer(405, 'text/plain', 'Méthode refusée');
    let chemin;
    try { chemin = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { return envoyer(400, 'text/plain', 'Adresse invalide'); }
    if (chemin === '/api/etat') return envoyer(200, 'application/json', JSON.stringify(await collecteur.etat()), 'no-store');
    const fichier = normalize(join(PUBLIC, chemin === '/' ? 'index.html' : chemin));
    if (!fichier.startsWith(PUBLIC + sep) || !TYPES[extname(fichier)]) return envoyer(404, 'text/plain', 'Introuvable');
    try { envoyer(200, TYPES[extname(fichier)], await readFile(fichier)); } catch { envoyer(404, 'text/plain', 'Introuvable'); }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let arrets = {};
  try { arrets = JSON.parse(readFileSync(join(ICI, 'data/arrets.json'), 'utf8')); } catch { console.warn('data/arrets.json absent : lance « npm run arrets ».'); }
  const cle = process.env.PRIM_API_KEY;
  if (!cle) console.warn('PRIM_API_KEY absente : les relevés seront refusés, sauf si un proxy ajoute la clé.');
  const port = Number(process.env.PORT) || 3000;
  creerServeur(new Collecteur({ cle, arrets, quota: Number(process.env.PRIM_QUOTA) || 1000 })).listen(port, () => console.log(`RER A : http://localhost:${port}`));
}
