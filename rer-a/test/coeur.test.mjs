import test from 'node:test';
import assert from 'node:assert/strict';
import { GARES, chemin, gareParNom, sensEntre } from '../public/coeur/ligne.js';
import { lireSiri } from '../public/coeur/lecture.js';
import { Suivi, trouver } from '../public/coeur/suivi.js';
import { simuler } from '../public/coeur/simulateur.js';

const M = 60000, T0 = Date.parse('2026-12-28T08:00:00Z');
const A = 'gare' + 'delyon', C = 'chateletleshalles', B = 'auber', D = 'ladefense';
const course = (id, heures, plus = {}) => ({ id, dest: 'saintgermainenlaye', sens: 'ouest', mission: 'ZEBU',
  arrets: Object.entries(heures).map(([gare, m]) => ({ gare, attendu: T0 + m * M, prevu: T0 + m * M, supprime: false, voie: '' })), ...plus });
const passage = (s, t, gare, id = 'x') => s.etat(t).gares[gare].ouest.passages.find((p) => p.id === id);

test('la ligne compte 46 gares reliées entre elles', () => {
  assert.equal(GARES.size, 46);
  for (const id of GARES.keys()) assert.ok(chemin('auber', id).length > 0, id);
  assert.equal(sensEntre('ladefense', 'nation'), 'est');
  assert.equal(sensEntre('vincennes', 'poissy'), 'ouest');
});

test('les variantes de noms sont reconnues', () => {
  for (const [n, id] of [['Gare de Lyon RER', A], ['Châtelet - Les Halles', C], ['Marne-la-Vallée Chessy', 'marnelavalleechessy'], ['St-Germain-en-Laye', 'saintgermainenlaye'], ["Conflans Fin d'Oise", 'conflansfindoise']]) assert.equal(gareParNom(n), id, n);
  assert.equal(gareParNom('Marseille'), null);
});

test('un train régulier devient fiable', () => {
  const s = new Suivi();
  for (let m = 0; m <= 3; m++) s.integrer(T0 + m * M, [course('x', { [C]: 10, [B]: 13 })]);
  assert.equal(passage(s, T0 + 3 * M, C).niveau, 'fiable');
});

test('un train vu une seule fois est en vérification', () => {
  const s = new Suivi(); s.integrer(T0, [course('x', { [C]: 10 })]);
  assert.equal(passage(s, T0, C).niveau, 'verification');
});

test('bloqué à 0 min : douteux', () => {
  const s = new Suivi();
  for (let m = 0; m <= 2; m++) s.integrer(T0 + m * M, [course('x', { [C]: m + 0.3, [B]: m + 3 })]);
  const p = passage(s, T0 + 2 * M, C);
  assert.equal(p.niveau, 'douteux'); assert.match(p.raison, /à l'approche/);
});

test('à quai ici mais encore attendu à la gare d\'avant : douteux', () => {
  const s = new Suivi(); s.integrer(T0, [course('x', { [C]: 0.5, [A]: 4, [B]: 7 })]);
  const p = passage(s, T0, C);
  assert.equal(p.niveau, 'douteux'); assert.match(p.raison, /Gare de Lyon/);
});

test('à quai puis effacé de toute la ligne : fantôme', () => {
  const s = new Suivi();
  s.integrer(T0, [course('x', { [C]: 0.5, [B]: 4, [D]: 11 }), course('y', { [C]: 9 })]);
  s.integrer(T0 + M, [course('y', { [C]: 9 })]);
  const p = passage(s, T0 + M, C);
  assert.equal(p.niveau, 'fantome'); assert.match(p.raison, /l'approche/);
  assert.ok(!s.etat(T0 + M).trains.some((x) => x.id === 'x'));
});

test('un train normalement passé n\'est pas un fantôme', () => {
  const s = new Suivi();
  s.integrer(T0, [course('x', { [C]: 0.5, [B]: 4 })]);
  s.integrer(T0 + M, [course('x', { [B]: 4 })]);
  s.integrer(T0 + 5 * M, [course('y', { [C]: 9 })]);
  assert.equal(s.fantomes.length, 0);
});

test('un changement d\'identifiant n\'est pas une disparition', () => {
  const s = new Suivi();
  s.integrer(T0, [course('x', { [C]: 5, [B]: 8 })]);
  s.integrer(T0 + M, [course('z', { [C]: 5, [B]: 8 })]);
  assert.equal(s.fantomes.length, 0);
});

test('une panne du flux n\'invente pas de fantômes', () => {
  const s = new Suivi(), six = [0, 1, 2, 3, 4, 5].map((i) => course('t' + i, { [C]: 5 + 4 * i, [B]: 8 + 4 * i }));
  s.integrer(T0, six); s.integrer(T0 + M, []); s.integrer(T0 + 2 * M, six.slice(0, 1));
  assert.equal(s.fantomes.length, 0); assert.equal(s.partiel, true);
});

test('attente qui ne baisse plus : douteux', () => {
  const s = new Suivi();
  for (let m = 0; m <= 3; m++) s.integrer(T0 + m * M, [course('x', { [C]: 5 + m })]);
  assert.match(passage(s, T0 + 3 * M, C).raison, /ne baisse plus/);
});

test('données vieilles : rien ne reste fiable', () => {
  const s = new Suivi();
  for (let m = 0; m <= 3; m++) s.integrer(T0 + m * M, [course('x', { [C]: 15 })]);
  const e = s.etat(T0 + 8 * M);
  assert.equal(e.perime, true); assert.equal(e.gares[C].ouest.passages[0].niveau, 'douteux');
});

test('sans heure en direct : théorique ; annulé : supprimé', () => {
  const s = new Suivi(), c = course('x', { [C]: 5, [B]: 8 });
  c.arrets[0].attendu = null; c.arrets[1].supprime = true; s.integrer(T0, [c]);
  assert.equal(passage(s, T0, C).niveau, 'theorique'); assert.equal(passage(s, T0, B).niveau, 'supprime');
});

test('un trou de 14 min est signalé, un rythme lent régulier non', () => {
  const f = (h) => h.map((m) => ({ heure: T0 + m * M, niveau: 'fiable' }));
  assert.equal(trouver(f([2, 6, 20, 24, 28]), T0).minutes, 14);
  assert.equal(trouver(f([5, 20, 35, 50]), T0), null);
});

test('la position avance de la gare passée vers la suivante', () => {
  const s = new Suivi();
  s.integrer(T0, [course('x', { [C]: 0.5, [B]: 3.5 })]); s.integrer(T0 + 2 * M, [course('x', { [B]: 3.5 })]);
  const p = s.etat(T0 + 2 * M).trains[0];
  assert.deepEqual([p.de, p.vers], [C, B]); assert.ok(Math.abs(p.part - 0.5) < 0.01);
});

test('lecture SIRI : numéro d\'arrêt, autres lignes ignorées, arrêt inconnu remonté', () => {
  const v = (ligne, ref) => ({ LineRef: { value: `STIF:Line::${ligne}:` }, DatedVehicleJourneyRef: { value: ligne + ref }, DestinationName: [{ value: 'Nation' }],
    EstimatedCalls: { EstimatedCall: [{ StopPointRef: { value: `STIF:StopPoint:Q:${ref}:` }, ExpectedDepartureTime: '2026-12-28T08:05:00Z' }] } });
  const r = lireSiri({ Siri: { ServiceDelivery: { EstimatedTimetableDelivery: [{ EstimatedJourneyVersionFrame: [{ EstimatedVehicleJourney: [v('C01742', 11), v('C01742', 99), v('C01743', 11)] }] }] } } }, { 11: B });
  assert.equal(r.courses.length, 1); assert.equal(r.courses[0].sens, 'est'); assert.deepEqual(r.inconnus, ['STIF:StopPoint:Q:99:']);
  assert.throws(() => lireSiri({}), /illisible/);
});

test('le simulateur fait apparaître chaque panne, sans fausse alerte massive', () => {
  const s = new Suivi(), vus = new Set(); let trou = false, fiables = 0, total = 0;
  for (let m = 0; m <= 90; m++) {
    const t = T0 + m * M; s.integrer(t, lireSiri(simuler(t)).courses);
    if (m < 5) continue;
    for (const p of s.etat(t).gares[C].ouest.passages) { vus.add(p.niveau); total++; if (p.niveau === 'fiable') fiables++; }
    trou ||= !!s.etat(t).gares[C].ouest.trou;
  }
  for (const n of ['fiable', 'douteux', 'theorique', 'fantome']) assert.ok(vus.has(n), n);
  assert.ok(trou); assert.ok(fiables / total > 0.6, String(fiables / total));
});
