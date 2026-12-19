// Outils géométriques purs (testables sans navigateur)
const R = 6371008.8;
const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;

export function haversine(a, b) {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

export function bearing(a, b) {
  const y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat));
  const x =
    Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) -
    Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon));
  return (deg(Math.atan2(y, x)) + 360) % 360;
}

export function destination(p, brg, dist) {
  const d = dist / R;
  const b = rad(brg);
  const lat1 = rad(p.lat);
  const lon1 = rad(p.lon);
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(b));
  const lon2 = lon1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(lat1), Math.cos(d) - Math.sin(lat1) * Math.sin(lat2));
  return { lat: deg(lat2), lon: ((deg(lon2) + 540) % 360) - 180 };
}

export function cardinal(brg) {
  const dirs = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest'];
  return dirs[Math.round(brg / 45) % 8];
}

/** Distances cumulées (m) */
export function cumulative(points) {
  const out = [0];
  for (let i = 1; i < points.length; i++) out.push(out[i - 1] + haversine(points[i - 1], points[i]));
  return out;
}

export function totalDistance(points) {
  const c = cumulative(points);
  return c[c.length - 1] || 0;
}

/** Lissage simple des altitudes (moyenne glissante) */
export function smooth(values, win = 5) {
  const h = Math.floor(win / 2);
  return values.map((_, i) => {
    let s = 0, n = 0;
    for (let j = Math.max(0, i - h); j <= Math.min(values.length - 1, i + h); j++) {
      if (values[j] != null && !Number.isNaN(values[j])) { s += values[j]; n++; }
    }
    return n ? s / n : values[i];
  });
}

/** Dénivelés positif / négatif avec seuil d'hystérésis pour filtrer le bruit GPS */
export function elevationGain(eles, threshold = 3) {
  let up = 0, down = 0;
  let ref = null;
  for (const e of eles) {
    if (e == null || Number.isNaN(e)) continue;
    if (ref == null) { ref = e; continue; }
    const d = e - ref;
    if (d >= threshold) { up += d; ref = e; }
    else if (d <= -threshold) { down -= d; ref = e; }
  }
  return { up, down };
}

/** Rééchantillonne une polyligne à pas constant (m) */
export function resample(points, step) {
  if (points.length < 2) return points.slice();
  const cum = cumulative(points);
  const total = cum[cum.length - 1];
  const out = [];
  let j = 0;
  for (let d = 0; d <= total; d += step) {
    while (j < cum.length - 2 && cum[j + 1] < d) j++;
    const seg = cum[j + 1] - cum[j] || 1;
    const t = (d - cum[j]) / seg;
    const a = points[j], b = points[j + 1];
    out.push({
      lat: a.lat + (b.lat - a.lat) * t,
      lon: a.lon + (b.lon - a.lon) * t,
      ele: a.ele != null && b.ele != null ? a.ele + (b.ele - a.ele) * t : a.ele ?? b.ele,
      time: a.time != null && b.time != null ? a.time + (b.time - a.time) * t : undefined,
      dist: d,
    });
  }
  const last = points[points.length - 1];
  if (out.length && out[out.length - 1].dist < total) out.push({ ...last, dist: total });
  return out;
}

/** Point interpolé à une distance donnée le long du tracé */
export function pointAt(points, cum, d) {
  if (d <= 0) return { ...points[0], idx: 0 };
  const total = cum[cum.length - 1];
  if (d >= total) return { ...points[points.length - 1], idx: points.length - 1 };
  let lo = 0, hi = cum.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= d) lo = m; else hi = m; }
  const t = (d - cum[lo]) / (cum[hi] - cum[lo] || 1);
  const a = points[lo], b = points[hi];
  return {
    lat: a.lat + (b.lat - a.lat) * t,
    lon: a.lon + (b.lon - a.lon) * t,
    ele: a.ele != null && b.ele != null ? a.ele + (b.ele - a.ele) * t : a.ele,
    idx: lo,
  };
}

export function bbox(points, pad = 0) {
  let s = 90, w = 180, n = -90, e = -180;
  for (const p of points) { s = Math.min(s, p.lat); n = Math.max(n, p.lat); w = Math.min(w, p.lon); e = Math.max(e, p.lon); }
  return { s: s - pad, w: w - pad, n: n + pad, e: e + pad };
}

/** Distance minimale d'un point à un tracé (approx. sur les sommets rééchantillonnés) */
export function distanceToTrack(p, pts) {
  let m = Infinity;
  for (const q of pts) m = Math.min(m, haversine(p, q));
  return m;
}

export const fmt = {
  km: (m) => (m / 1000).toFixed(m < 10000 ? 2 : 1) + ' km',
  dur: (s) => {
    s = Math.round(s);
    const h = Math.floor(s / 3600), mn = Math.floor((s % 3600) / 60), sec = s % 60;
    return h ? `${h}h${String(mn).padStart(2, '0')}` : `${mn}:${String(sec).padStart(2, '0')}`;
  },
  pace: (sPerKm) => (!isFinite(sPerKm) || sPerKm <= 0 ? '–' : `${Math.floor(sPerKm / 60)}'${String(Math.round(sPerKm % 60)).padStart(2, '0')}"/km`),
  speed: (ms) => (ms * 3.6).toFixed(1) + ' km/h',
  m: (v) => Math.round(v) + ' m',
};
