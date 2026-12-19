import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeHR, hrZones, adaptation } from '../src/lib/fitness.js';
import { Encoder, Profile } from '@garmin/fitsdk';
import { importFIT } from '../src/lib/watchfiles.js';
import { destination } from '../src/lib/geo.js';
import { writeFileSync } from 'node:fs';

const s = { age: 40, hrRest: 55 };
const start = { lat: 43.2951, lon: -0.3708 }; // Pau
// 50 min : vitesse constante, FC qui dérive de 140 à 155
const pts = Array.from({ length: 600 }, (_, i) => ({ ...destination(start, 45, i * 14.5), ele: 200, time: 1e12 + i * 5000, hr: Math.round(140 + (15 * i) / 600) }));

test('zones de Karvonen et analyse cardio', () => {
  const z = hrZones(s);
  assert.equal(z[4].hi, 180); // Tanaka : 208 - 0.7×40 = 180
  const h = analyzeHR(pts, s, 'course');
  assert.equal(h.max, 155);
  assert.ok(h.drift > 4 && h.drift < 12, 'dérive ≈ 10 %');
  assert.ok(h.trimp > 50);
});

test('surcharge détectée → volume réduit', () => {
  const now = Date.now();
  const mk = (daysAgo, min) => ({ sport: 'course', start: now - daysAgo * 864e5, stats: { moving: min * 60 } });
  const acts = [mk(1, 90), mk(2, 80), mk(3, 90), mk(4, 70), mk(5, 90), mk(20, 30), mk(25, 30)];
  const a = adaptation(acts, s, 'course');
  assert.ok(a.acwr > 1.5 && a.factor === 0.8, JSON.stringify(a));
});

test('fichier FIT de montre : import avec FC', () => {
  const enc = new Encoder();
  enc.onMesg(Profile.MesgNum.FILE_ID, { type: 'activity', manufacturer: 'garmin', product: 1, timeCreated: new Date(pts[0].time) });
  enc.onMesg(Profile.MesgNum.SESSION, { sport: 'running', timestamp: new Date(pts.at(-1).time), startTime: new Date(pts[0].time), totalTimerTime: 3000, totalDistance: 8700 });
  for (const p of pts) enc.onMesg(Profile.MesgNum.RECORD, { timestamp: new Date(p.time), positionLat: Math.round(p.lat / (180 / 2 ** 31)), positionLong: Math.round(p.lon / (180 / 2 ** 31)), altitude: p.ele, heartRate: p.hr, cadence: 85 });
  const bytes = enc.close();
  writeFileSync('/tmp/montre-test.fit', bytes);
  const g = importFIT(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  assert.equal(g.sport, 'course');
  assert.equal(g.points.length, 600);
  assert.ok(Math.abs(g.points[10].lat - pts[10].lat) < 1e-5);
  assert.equal(g.points[599].hr, 155);
});
