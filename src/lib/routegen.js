// Génération de boucles selon : départ, distance cible, dénivelé positif cible.
// Principe : on sonde le relief autour du départ, on oriente les boucles vers le terrain
// correspondant au dénivelé voulu, puis on ajuste itérativement le rayon jusqu'à la distance cible.
import { destination, haversine, totalDistance, resample, smooth, elevationGain } from './geo.js';

const ROAD_FACTOR = 1.25; // les chemins sont plus longs que le cercle géométrique

function loopWaypoints(start, radius, theta, n, wobble = 0) {
  const center = destination(start, theta, radius);
  const back = (theta + 180) % 360;
  const pts = [start];
  for (let k = 1; k <= n; k++) {
    const a = back + (k * 360) / (n + 1) + (k % 2 ? wobble : -wobble);
    pts.push(destination(center, a, radius));
  }
  pts.push(start);
  return pts;
}

/** Sonde le relief dans 8 directions → [{bearing, relief, rough}] */
export async function probeTerrain(start, radius, eleFn) {
  const probes = [start];
  const dirs = [0, 45, 90, 135, 180, 225, 270, 315];
  for (const b of dirs) for (const f of [0.5, 1, 1.6]) probes.push(destination(start, b, radius * f));
  const z = await eleFn(probes);
  const z0 = z[0] ?? 0;
  return dirs.map((b, i) => {
    const zs = z.slice(1 + i * 3, 4 + i * 3).map((v) => v ?? z0);
    const relief = Math.max(...zs) - Math.min(z0, ...zs);
    const rough = Math.abs(zs[0] - z0) + Math.abs(zs[1] - zs[0]) + Math.abs(zs[2] - zs[1]);
    return { bearing: b, relief, rough };
  });
}

/**
 * @param {object} o
 * @param {{lat,lon}} o.start
 * @param {number} o.distance  mètres
 * @param {number} o.climb     mètres de D+ visés (0 = indifférent/plat)
 * @param {string} o.sport
 * @param {Function} o.routeFn (points, sport) => Promise<[{lat,lon}]>
 * @param {Function} o.eleFn   (points) => Promise<[number|null]>
 * @param {number} [o.count=3]
 * @param {Function} [o.onProgress]
 */
export async function generateLoops(o) {
  const { start, distance, climb = 0, sport, routeFn, eleFn, count = 3, onProgress = () => {} } = o;
  const r0 = distance / (2 * Math.PI * ROAD_FACTOR);
  onProgress('Analyse du relief autour du départ…');
  let terrain;
  try { terrain = await probeTerrain(start, r0, eleFn); }
  catch { terrain = [0, 45, 90, 135, 180, 225, 270, 315].map((b) => ({ bearing: b, relief: 0, rough: 0 })); }

  // Dénivelé « naturel » d'une boucle dans chaque direction ≈ 2 × relief rencontré
  const wantHilly = climb > 0;
  const ranked = terrain
    .map((t) => ({ ...t, expected: 2 * t.relief + t.rough }))
    .sort((a, b) => (wantHilly ? Math.abs(a.expected - climb) - Math.abs(b.expected - climb) : a.expected - b.expected));

  const shapes = [3, 4, 2, 5];
  const candidates = [];
  const tries = Math.min(8, count + 2);
  for (let i = 0; i < tries; i++) {
    const dir = ranked[i % ranked.length];
    const n = shapes[i % shapes.length];
    let radius = r0;
    let path = null, d = 0;
    onProgress(`Calcul de la boucle ${i + 1}/${tries}…`);
    try {
      for (let it = 0; it < 4; it++) {
        const wps = loopWaypoints(start, radius, dir.bearing + (i >= ranked.length ? 20 : 0), n, 12);
        path = await routeFn(wps, sport, i);
        d = totalDistance(path);
        const err = (d - distance) / distance;
        if (Math.abs(err) < 0.06) break;
        radius *= Math.max(0.5, Math.min(1.8, distance / d));
      }
    } catch (e) {
      console.warn('route KO', e);
      continue;
    }
    if (!path || path.length < 2) continue;
    const rs = resample(path, Math.max(25, d / 300));
    const z = smooth(await eleFn(rs), 5);
    rs.forEach((p, k) => (p.ele = z[k]));
    const { up, down } = elevationGain(z, 2);
    const score = Math.abs(d - distance) / distance + (wantHilly ? (0.8 * Math.abs(up - climb)) / Math.max(climb, 50) : up / 2000);
    candidates.push({ points: rs, distance: d, up, down, bearing: dir.bearing, score, created: Date.now(), sport, network: path.network });
  }
  // Élimine les quasi-doublons
  candidates.sort((a, b) => a.score - b.score);
  const uniq = [];
  for (const c of candidates) {
    const mid = c.points[Math.floor(c.points.length / 2)];
    if (!uniq.some((u) => haversine(u.points[Math.floor(u.points.length / 2)], mid) < distance * 0.05)) uniq.push(c);
    if (uniq.length >= count) break;
  }
  return uniq;
}
