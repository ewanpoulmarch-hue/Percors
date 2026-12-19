// Données de démonstration (version HTML autonome uniquement)
import raw from './demo-track.json';
import { db } from './lib/store.js';
import { computeStats } from './lib/stats.js';

const pick = (p) => ({ lat: p.lat, lon: p.lon });
export async function seedDemo() {
  if (localStorage.getItem('percors.demo')) return;
  const points = raw.map(([lat, lon, ele, time]) => ({ lat, lon, ele, time }));
  const act = { kind: 'act', sport: 'course', start: points[0].time, points, name: 'Démo – Boucle des côtes de Clermont', author: 'Démo Percors' };
  act.stats = computeStats(points, 'course', 70);
  const t = points[0].time;
  act.messages = [
    { id: 'd1', author: 'Démo Percors', icon: '🥵', text: 'La montée vers Chanturgue pique, mais la vue sur la ville vaut le coup !', at: t + 3.2e6 },
    { id: 'd2', author: 'Sam', icon: '🔥', text: 'Belle allure ! On la refait ensemble dimanche ?', at: t + 5e6 },
  ];
  const at = (i) => points[Math.min(points.length - 1, i)];
  act.pins = [
    { id: 'p1', ...pick(at(110)), icon: '📸', text: 'Belle vue sur Clermont', author: 'Démo Percors', at: t + 1.9e6 },
    { id: 'p2', ...pick(at(150)), icon: '🍂', text: 'Chemin glissant après la pluie', author: 'Sam', at: t + 2.2e6 },
  ];
  await db.save('act', act);
  await db.save('rte', { kind: 'rte', sport: 'course', created: Date.now(), points: points.map(({ lat, lon, ele }) => ({ lat, lon, ele })), name: 'Démo – parcours à refaire (9 km)' });
  try { localStorage.setItem('percors.demo', '1'); } catch {}
}
