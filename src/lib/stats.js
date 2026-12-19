// Statistiques d'une activité enregistrée
import { haversine, cumulative, smooth, elevationGain } from './geo.js';

const MOVING_SPEED = { course: 1.0, marche: 0.5, velo: 1.5 }; // m/s

/** MET approximatifs (Compendium of Physical Activities) selon la vitesse */
export function met(sport, kmh) {
  if (sport === 'velo') return kmh < 16 ? 4 : kmh < 19 ? 6.8 : kmh < 22 ? 8 : kmh < 25 ? 10 : 12;
  if (sport === 'marche') return kmh < 3.2 ? 2.8 : kmh < 4.8 ? 3.5 : kmh < 5.6 ? 4.3 : kmh < 6.4 ? 5 : 7;
  return Math.max(6, 1.0 * kmh); // course : ≈ 1 MET par km/h
}

export function computeStats(points, sport = 'course', weight = 70) {
  const n = points.length;
  if (n < 2) return null;
  const cum = cumulative(points);
  const distance = cum[n - 1];
  const t0 = points[0].time, t1 = points[n - 1].time;
  const elapsed = (t1 - t0) / 1000;
  const thr = MOVING_SPEED[sport] ?? 1;

  let moving = 0, maxSpeed = 0;
  const speeds = [0];
  for (let i = 1; i < n; i++) {
    const dt = (points[i].time - points[i - 1].time) / 1000;
    const dd = cum[i] - cum[i - 1];
    const vmax = sport === 'velo' ? 30 : 12; // m/s : au-delà = saut GPS
    let v = dt > 0 ? dd / dt : 0;
    if (v > vmax) v = speeds[i - 1] || 0;
    speeds.push(v);
    if (v >= thr && dt < 60) moving += dt;
  }
  // vitesse max sur fenêtre glissante (anti-pics GPS)
  const vs = smooth(speeds, 7);
  maxSpeed = Math.max(...vs);

  const eles = smooth(points.map((p) => p.ele ?? null), 5);
  const { up, down } = elevationGain(eles, 3);
  const valid = eles.filter((e) => e != null);
  const eleMin = valid.length ? Math.min(...valid) : null;
  const eleMax = valid.length ? Math.max(...valid) : null;

  // Splits par km
  const splits = [];
  let kmIdx = 0, lastI = 0;
  for (let i = 1; i < n; i++) {
    if (cum[i] >= (kmIdx + 1) * 1000 || i === n - 1) {
      const dd = cum[i] - cum[lastI];
      const dt = (points[i].time - points[lastI].time) / 1000;
      const g = elevationGain(eles.slice(lastI, i + 1), 2);
      if (dd > 100) splits.push({ km: kmIdx + 1, dist: dd, time: dt, pace: dt / (dd / 1000), up: g.up, down: g.down });
      kmIdx++; lastI = i;
    }
  }

  // Meilleurs efforts (fenêtre glissante)
  const best = {};
  for (const target of [400, 1000, 5000, 10000, 21097]) {
    if (distance < target) continue;
    let j = 0, bestT = Infinity;
    for (let i = 0; i < n; i++) {
      while (j < n && cum[j] - cum[i] < target) j++;
      if (j >= n) break;
      bestT = Math.min(bestT, (points[j].time - points[i].time) / 1000);
    }
    if (isFinite(bestT)) best[target] = bestT;
  }

  const avgMoving = moving > 0 ? distance / moving : 0;
  const kcal = met(sport, avgMoving * 3.6) * weight * (moving / 3600);

  // Répartition des pentes
  const grades = { descente: 0, plat: 0, montee: 0, raide: 0 };
  for (let i = 1; i < n; i++) {
    const dd = cum[i] - cum[i - 1];
    if (dd < 1 || eles[i] == null || eles[i - 1] == null) continue;
    const g = ((eles[i] - eles[i - 1]) / dd) * 100;
    grades[g < -2 ? 'descente' : g < 2 ? 'plat' : g < 8 ? 'montee' : 'raide'] += dd;
  }

  return {
    distance, elapsed, moving, avgSpeed: avgMoving, maxSpeed, pace: avgMoving ? 1000 / avgMoving : Infinity,
    up, down, eleMin, eleMax, splits, best, kcal, grades,
    series: { dist: cum, ele: eles, speed: vs },
  };
}

/** Résumé hebdomadaire sur la liste d'activités */
export function weeklySummary(activities) {
  const weeks = new Map();
  for (const a of activities) {
    const d = new Date(a.start);
    const monday = new Date(d); monday.setHours(0, 0, 0, 0); monday.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    const k = `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, '0')}-${String(monday.getDate()).padStart(2, '0')}`;
    const w = weeks.get(k) || { week: k, distance: 0, time: 0, up: 0, count: 0 };
    w.distance += a.stats?.distance || 0; w.time += a.stats?.moving || 0; w.up += a.stats?.up || 0; w.count++;
    weeks.set(k, w);
  }
  return [...weeks.values()].sort((a, b) => a.week.localeCompare(b.week)).slice(-12);
}

export { haversine };
