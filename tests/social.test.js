import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newMessage, newPin, mergeSocial, visible, uidOf } from '../src/lib/social.js';
import { pack, unpack } from '../src/lib/share.js';
import { positionAtTime } from '../src/lib/photos.js';
import { destination } from '../src/lib/geo.js';

const start = { lat: 45.7772, lon: 3.087 };
const pts = Array.from({ length: 100 }, (_, i) => ({ ...destination(start, 90, i * 10), ele: 400, time: 1e12 + i * 4000 }));

test('aller-retour d’un fil de messages entre deux amis via le lien', async () => {
  const mine = { kind: 'act', name: 'Sortie', sport: 'course', start: pts[0].time, points: pts, author: 'Alex', messages: [newMessage('Alex', '💪', 'Belle sortie')], pins: [newPin(pts[50], 'Alex', '📸', 'Vue sur le puy')] };
  mine.uid = uidOf(mine);
  // l'ami ouvre le lien, répond, ajoute une icône, renvoie son lien
  const chez_ami = await unpack(await pack(mine));
  assert.equal(chez_ami.uid, mine.uid);
  assert.equal(chez_ami.messages[0].text, 'Belle sortie');
  assert.equal(chez_ami.pins[0].icon, '📸');
  chez_ami.messages.push(newMessage('Sam', '🔥', 'Bravo !'));
  chez_ami.pins.push(newPin(pts[80], 'Sam', '⚠️', 'Boue'));
  const retour = await unpack(await pack(chez_ami));
  mergeSocial(mine, retour);
  assert.deepEqual(visible(mine.messages).map((m) => m.author), ['Alex', 'Sam']);
  assert.equal(visible(mine.pins).length, 2);
  // suppression propagée
  mine.messages[0].del = true;
  const ami2 = await unpack(await pack(mine));
  assert.equal(visible(ami2.messages).length, 1);
});

test('photo de la galerie placée sur la trace d’après son heure', () => {
  const p = positionAtTime(pts, 1e12 + 50 * 4000 + 2000);
  assert.ok(Math.abs(p.lon - (pts[50].lon + pts[51].lon) / 2) < 1e-6);
  assert.equal(positionAtTime(pts, 1e12 - 3600e3), null);
});

import { osmNote, isHistoric, historicAlong } from '../src/lib/history.js';
test('commentaire historique construit depuis OpenStreetMap', () => {
  const t = { historic: 'wayside_cross', name: 'Croix de la Garde', start_date: 'C18', 'ref:mhs': 'PA00091234', inscription: 'O CRUX AVE' };
  const n = osmNote(t);
  assert.match(n, /Croix de chemin « Croix de la Garde »/);
  assert.match(n, /18e siècle/);
  assert.match(n, /Monuments historiques \(Mérimée PA00091234\)/);
  assert.match(n, /O CRUX AVE/);
  assert.ok(isHistoric(t) && !isHistoric({ amenity: 'bench' }));
  const along = historicAlong([{ id: 1, lat: pts[30].lat + 0.0002, lon: pts[30].lon, tags: t }, { id: 2, lat: pts[30].lat + 0.01, lon: pts[30].lon, tags: t }], pts);
  assert.deepEqual(along.map((x) => x.id), [1]);
});
