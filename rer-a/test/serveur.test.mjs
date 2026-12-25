import test from 'node:test';
import assert from 'node:assert/strict';
import { Collecteur, creerServeur } from '../serveur.mjs';
import { simuler } from '../public/coeur/simulateur.js';

const T0 = Date.parse('2026-12-28T08:00:00Z');
const faux = (o = {}) => {
  let t = T0, appels = 0;
  const c = new Collecteur({ cle: 'k', arrets: {}, horloge: () => t, recuperer: async (u, i) => { appels++; if (o.verifier) o.verifier(u, i); return { ok: !o.status, status: o.status ?? 200, json: async () => simuler(t) }; }, ...o.opts });
  return { c, avancer: (ms) => { t += ms; }, appels: () => appels };
};

test('dix visiteurs simultanés = un seul appel, puis un toutes les 30 s au plus', async () => {
  const f = faux({ verifier: (u, i) => { assert.match(u, /C01742/); assert.equal(i.headers.apikey, 'k'); } });
  await Promise.all(Array.from({ length: 10 }, () => f.c.etat()));
  assert.equal(f.appels(), 1);
  f.avancer(20000); await f.c.etat(); assert.equal(f.appels(), 1);
  f.avancer(15000); await f.c.etat(); assert.equal(f.appels(), 2);
});
test('le quota du jour n\'est jamais dépassé', async () => {
  const f = faux({ opts: { quota: 5 } });
  for (let i = 0; i < 960; i++) { await f.c.etat(); f.avancer(60000); }
  assert.ok(f.appels() <= 5);
});
test('une journée entière regardée reste couverte jusqu\'au bout', async () => {
  const f = faux({ opts: { quota: 1000, recuperer: async () => { n++; return { ok: true, status: 200, json: async () => ({ Siri: { ServiceDelivery: {} } }) }; } } }); let n = 0; f.appels = () => n; f.avancer(-8 * 3600000);
  let dernier = 0, pireAttente = 0, avant = 0;
  for (let i = 0; i < 8600; i++) { f.c.actualiser(); await f.c.enCours; if (f.appels() !== avant) { pireAttente = Math.max(pireAttente, i - dernier); dernier = i; avant = f.appels(); } f.avancer(10000); }
  assert.ok(f.appels() <= 1000); assert.ok(pireAttente <= 18, `${pireAttente * 10} s`);
});
test('clé refusée et quota atteint sont annoncés', async () => {
  assert.equal((await faux({ status: 401 }).c.etat()).erreur, 'cle');
  assert.equal((await faux({ status: 429 }).c.etat()).erreur, 'quota');
});
test('le serveur livre l\'état et les pages, mais rien hors de public', async () => {
  const s = creerServeur(faux().c); await new Promise((r) => s.listen(0, r));
  const u = `http://localhost:${s.address().port}`;
  const e = await (await fetch(u + '/api/etat')).json();
  assert.ok(e.trains.length > 5); assert.ok(!JSON.stringify(e).includes('apikey'));
  assert.equal((await fetch(u + '/')).status, 200);
  for (const p of ['/..%2fserveur.mjs', '/..%2fpackage.json', '/%E0%A4%A', '/rien.js']) assert.ok((await fetch(u + p)).status >= 400, p);
  assert.equal((await fetch(u, { method: 'POST' })).status, 405);
  s.close(); s.closeAllConnections();
});
