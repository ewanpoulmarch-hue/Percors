// Photos géolocalisées : redimensionnement, stockage IndexedDB, placement sur la trace
import { get, set, del } from 'idb-keyval';
import { cumulative } from './geo.js';

const rid = () => 'ph' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

function loadImage(file) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { res(img); URL.revokeObjectURL(url); };
    img.onerror = () => rej(new Error('Image illisible'));
    img.src = url;
  });
}
function draw(img, max) {
  const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c;
}

/** Réduit la photo (1600 px max) et crée une vignette ; renvoie les métadonnées (sans l'image) */
export async function addPhoto(file, pos, author, caption = '') {
  const img = await loadImage(file);
  const big = draw(img, 1600);
  const blob = await new Promise((r) => big.toBlob(r, 'image/jpeg', 0.82));
  const thumb = draw(img, 240).toDataURL('image/jpeg', 0.7);
  const id = rid();
  await set(id, blob);
  return { id, lat: pos?.lat ?? null, lon: pos?.lon ?? null, at: file.lastModified || Date.now(), taken: Date.now(), author, caption, thumb, w: big.width, h: big.height };
}

export async function photoURL(id) {
  const b = await get(id);
  return b ? URL.createObjectURL(b) : null;
}
export const deletePhoto = (id) => del(id);

/** Position sur la trace à l'heure de prise de vue (photos de la galerie) */
export function positionAtTime(points, t) {
  if (!points[0]?.time || t < points[0].time - 120000 || t > points.at(-1).time + 120000) return null;
  let i = points.findIndex((p) => p.time >= t);
  if (i <= 0) return { lat: points[i < 0 ? points.length - 1 : 0].lat, lon: points[i < 0 ? points.length - 1 : 0].lon };
  const a = points[i - 1], b = points[i], k = (t - a.time) / (b.time - a.time || 1);
  return { lat: a.lat + (b.lat - a.lat) * k, lon: a.lon + (b.lon - a.lon) * k };
}

/** km du tracé le plus proche d'une photo */
export function kmOf(points, p) {
  const c = cumulative(points);
  let best = 0, bd = Infinity;
  points.forEach((q, i) => { const d = (q.lat - p.lat) ** 2 + ((q.lon - p.lon) * Math.cos((p.lat * Math.PI) / 180)) ** 2; if (d < bd) { bd = d; best = i; } });
  return c[best] / 1000;
}

// ---------- paquet .percors (trace + messages + photos) ----------
const blobToDataURL = (b) => new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); });

export async function exportBundle(item) {
  const photos = {};
  for (const p of item.photos || []) { if (p.del) continue; const b = await get(p.id); if (b) photos[p.id] = await blobToDataURL(b); }
  const { id, ...rest } = item;
  return JSON.stringify({ percors: 1, item: rest, photos });
}

export async function importBundle(text) {
  const j = JSON.parse(text);
  if (!(j.percors || j.traceo) || !j.item) throw new Error('Fichier .percors invalide');
  for (const [pid, data] of Object.entries(j.photos || {})) {
    if (await get(pid)) continue;
    const blob = await (await fetch(data)).blob();
    await set(pid, blob);
  }
  return j.item;
}
