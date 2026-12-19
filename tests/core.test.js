import { test } from 'node:test';
import assert from 'node:assert/strict';
import { haversine, destination, totalDistance, elevationGain, resample } from '../src/lib/geo.js';
import { computeStats } from '../src/lib/stats.js';
import { encodeTrack, decodeTrack } from '../src/lib/share.js';
import { generateLoops } from '../src/lib/routegen.js';
import { buildCourse, demoPOIs, checkControls } from '../src/lib/orienteering.js';
import { suggestSessions, analyseRoute } from '../src/lib/training.js';

const start = { lat: 45.7772, lon: 3.087 }; // Clermont-Ferrand
const line = (n, step, slope = 0) => Array.from({ length: n }, (_, i) => ({ ...destination(start, 90, i * step), ele: 400 + i * step * slope, time: 1e12 + i * 1000 * step / 3 }));

test('haversine ~ 111 km par degré', () => {
  assert.ok(Math.abs(haversine({ lat: 0, lon: 0 }, { lat: 1, lon: 0 }) - 111195) < 50);
});
test('D+ avec hystérésis ignore le bruit', () => {
  const noisy = Array.from({ length: 200 }, (_, i) => 100 + (i % 2 ? 1 : -1));
  assert.equal(elevationGain(noisy, 3).up, 0);
  assert.equal(Math.round(elevationGain([0, 10, 20, 10, 30], 3).up), 40);
});
test('stats : 5 km à 3 m/s', () => {
  const pts = line(501, 10);
  const s = computeStats(pts, 'course', 70);
  assert.ok(Math.abs(s.distance - 5000) < 5);
  assert.ok(Math.abs(s.pace - 333.3) < 2, 'allure ≈ 5:33/km');
  assert.equal(s.splits.length, 5);
  assert.ok(s.best[1000] > 330 && s.best[1000] < 336);
  assert.ok(s.kcal > 200);
});
test('partage : encode/décode sans perte significative', () => {
  const pts = line(300, 7, 0.05);
  const back = decodeTrack(encodeTrack(pts));
  assert.equal(back.length, pts.length);
  assert.ok(haversine(back[150], pts[150]) < 1.5);
  assert.ok(Math.abs(back[299].ele - pts[299].ele) <= 0.5);
  assert.ok(Math.abs(back[299].time - pts[299].time) <= 500);
});
test('génération de boucles atteint la distance cible (routage simulé)', async () => {
  // routeur simulé : chemin droit entre waypoints avec facteur de détour 1.3
  const routeFn = async (wps) => { const out = []; for (let i = 0; i < wps.length - 1; i++) out.push(...resample([wps[i], wps[i + 1]], 20).map((p) => ({ lat: p.lat, lon: p.lon }))); return out; };
  const eleFn = async (pts) => pts.map((p) => 300 + (p.lat - start.lat) * 20000); // relief : monte vers le nord
  const res = await generateLoops({ start, distance: 10000, climb: 150, sport: 'course', routeFn, eleFn, count: 3 });
  assert.ok(res.length >= 1);
  for (const r of res) assert.ok(Math.abs(r.distance - 10000) / 10000 < 0.08, `distance ${r.distance}`);
  console.log('  boucles :', res.map((r) => `${(r.distance / 1000).toFixed(2)} km +${Math.round(r.up)} m cap ${r.bearing}°`).join(' | '));
});
test('orientation : course construite et validation GPS', () => {
  const c = buildCourse(demoPOIs(start, 30), start, { controls: 6, maxRadius: 2000 });
  assert.ok(c.controls.length >= 4);
  const first = c.controls[0];
  assert.equal(checkControls(c, { lat: first.lat, lon: first.lon, acc: 5 }).length, 1);
  assert.equal(checkControls(c, { lat: c.controls[3].lat, lon: c.controls[3].lon }).length, 0, 'ordre imposé en mode ligne');
});
test('exercices : côte détectée et placée', () => {
  const flat = line(60, 10, 0);
  const last = flat.at(-1);
  const hill = Array.from({ length: 40 }, (_, i) => ({ ...destination(last, 90, (i + 1) * 10), ele: last.ele + (i + 1) * 0.8 }));
  const pts = [...flat, ...hill];
  const a = analyseRoute(pts);
  assert.ok(a.hills.length >= 1 && a.hills[0].grade > 6);
  const s = suggestSessions(pts, 'course', 'regulier', { vma: 14, ftp: 200 });
  const cotes = s.find((x) => x.id === 'cotes');
  assert.equal(cotes.fit, 1);
  assert.match(cotes.where, /Côte au km 0\.6/);
  console.log('  ', cotes.where, '|', s[0].steps.map((x) => x.zone).join(', '));
});
