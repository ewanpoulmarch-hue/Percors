// Rejeu accéléré d'un parcours : 3D relief (MapLibre + IGN, sans clé),
// Google Earth 3D (Photorealistic 3D, clé Google) et recomposition Street View (clé Google)
import * as maplibregl from 'maplibre-gl';
import mlWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
// Dans la version HTML autonome, le worker est embarqué en data: → on le convertit en blob:
let mlWorker = mlWorkerUrl;
if (mlWorker.startsWith('data:')) {
  const [head, body] = mlWorker.split(',');
  const bytes = head.includes('base64') ? Uint8Array.from(atob(body), (c) => c.charCodeAt(0)) : new TextEncoder().encode(decodeURIComponent(body));
  mlWorker = URL.createObjectURL(new Blob([bytes], { type: 'text/javascript' }));
}
maplibregl.setWorkerUrl(mlWorker);
import 'maplibre-gl/dist/maplibre-gl.css';
import { cumulative, pointAt, bearing, haversine, resample, fmt } from './geo.js';
import { wmts, loadGoogleMaps } from './services.js';

/** Horloge de lecture commune : progression 0..1 sur `duration` secondes, vitesse réglable */
export class Player {
  constructor(points, onFrame) {
    this.points = points;
    this.cum = cumulative(points);
    this.total = this.cum[this.cum.length - 1];
    this.onFrame = onFrame;
    this.duration = 40; // secondes de film
    this.t = 0;
    this.playing = false;
    this._raf = null;
  }
  play() {
    if (this.playing) return;
    this.playing = true;
    let last = performance.now();
    const loop = (now) => {
      if (!this.playing) return;
      this.t = Math.min(1, this.t + (now - last) / 1000 / this.duration);
      last = now;
      this.frame();
      if (this.t >= 1) { this.playing = false; return; }
      this._raf = requestAnimationFrame(loop);
    };
    this._raf = requestAnimationFrame(loop);
  }
  pause() { this.playing = false; cancelAnimationFrame(this._raf); }
  seek(t) { this.t = Math.max(0, Math.min(1, t)); this.frame(); }
  frame() {
    const d = this.t * this.total;
    const p = pointAt(this.points, this.cum, d);
    const ahead = pointAt(this.points, this.cum, Math.min(this.total, d + Math.max(60, this.total * 0.01)));
    const a = this.points[0], b = this.points[p.idx];
    const realTime = a.time && b.time ? (b.time - a.time) / 1000 : null;
    this.onFrame({ t: this.t, d, p, heading: bearing(p, ahead), realTime });
  }
  destroy() { this.pause(); }
}

// Lissage d'angle pour une caméra fluide
const lerpAngle = (a, b, k) => { const d = ((b - a + 540) % 360) - 180; return (a + d * k + 360) % 360; };

/** 3D relief libre : orthophoto IGN drapée sur le modèle de terrain */
export function replayTerrain(container, points, hud, imagery = 'ortho', pins = [], photos = []) {
  const layer = imagery === 'plan' ? wmts('GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2') : wmts('ORTHOIMAGERY.ORTHOPHOTOS', 'image/jpeg');
  const map = new maplibregl.Map({
    container,
    style: {
      version: 8,
      sources: {
        img: { type: 'raster', tiles: [layer], tileSize: 256, maxzoom: 19, attribution: '© IGN Géoplateforme' },
        dem: { type: 'raster-dem', tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'], encoding: 'terrarium', tileSize: 256, maxzoom: 14, attribution: 'Terrain : Mapzen/AWS' },
        hs: { type: 'raster-dem', tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'], encoding: 'terrarium', tileSize: 256, maxzoom: 14 },
      },
      layers: [
        { id: 'img', type: 'raster', source: 'img' },
        { id: 'hs', type: 'hillshade', source: 'hs', paint: { 'hillshade-exaggeration': 0.25 } },
      ],
      terrain: { source: 'dem', exaggeration: 1.4 },
      sky: { 'sky-color': '#9cc8ff', 'horizon-color': '#e8f2ff', 'fog-color': '#ffffff', 'sky-horizon-blend': 0.6 },
    },
    center: [points[0].lon, points[0].lat], zoom: 14, pitch: 60, maxPitch: 80, attributionControl: { compact: true },
  });
  const coords = points.map((p) => [p.lon, p.lat]);
  let camBearing = bearing(points[0], points[Math.min(points.length - 1, 5)]);
  let player;
  // si le modèle de terrain est inaccessible, on repasse en 2,5D pour garder le tracé visible
  let demErr = 0;
  map.on('error', (e) => { if (String(e?.error?.url || e?.error?.message || '').includes('terrarium') && ++demErr === 3) map.setTerrain(null); });
  map.on('load', () => {
    map.addSource('full', { type: 'geojson', data: { type: 'Feature', geometry: { type: 'LineString', coordinates: coords } } });
    map.addSource('done', { type: 'geojson', data: { type: 'Feature', geometry: { type: 'LineString', coordinates: [coords[0], coords[0]] } } });
    map.addLayer({ id: 'full', type: 'line', source: 'full', paint: { 'line-color': '#ffffff', 'line-width': 5, 'line-opacity': 0.7 } });
    map.addLayer({ id: 'done', type: 'line', source: 'done', paint: { 'line-color': (getComputedStyle(document.documentElement).getPropertyValue('--or').trim() || '#C8102E'), 'line-width': 6 } });
    const el = document.createElement('div'); el.className = 'runner-dot';
    const marker = new maplibregl.Marker({ element: el }).setLngLat(coords[0]).addTo(map);
    // icônes et messages posés sur le parcours
    for (const x of pins) {
      const pe = document.createElement('div'); pe.className = 'pin3d'; pe.textContent = x.icon;
      pe.title = x.text || '';
      new maplibregl.Marker({ element: pe, anchor: 'bottom' }).setLngLat([x.lon, x.lat]).addTo(map);
    }
    for (const x of photos) {
      const pe = document.createElement('div'); pe.className = 'phpin';
      pe.innerHTML = `<img src="${x.thumb}" alt="">`;
      new maplibregl.Marker({ element: pe, anchor: 'bottom' }).setLngLat([x.lon, x.lat]).addTo(map);
    }
    // photo affichée en grand au passage
    const shown = document.createElement('img'); shown.className = 'replay-photo hidden'; container.appendChild(shown);
    let shownId = null;
    player = new Player(points, ({ d, p, heading, realTime, t }) => {
      camBearing = lerpAngle(camBearing, heading, 0.06);
      marker.setLngLat([p.lon, p.lat]);
      map.getSource('done').setData({ type: 'Feature', geometry: { type: 'LineString', coordinates: [...coords.slice(0, p.idx + 1), [p.lon, p.lat]] } });
      map.jumpTo({ center: [p.lon, p.lat], bearing: camBearing, pitch: 62, zoom: 15.3 });
      const near = pins.find((x) => haversine(p, x) < 80);
      const ph = photos.find((x) => haversine(p, x) < 60);
      if ((ph?.id || null) !== shownId) { shownId = ph?.id || null; shown.classList.toggle('hidden', !ph); if (ph) shown.src = ph.thumb; }
      hud({ d, ele: p.ele, realTime, t, note: near ? `${near.icon} ${near.text || ''}` : '' });
    });
    player.frame();
    container.dispatchEvent(new CustomEvent('ready', { detail: player }));
  });
  return { map, get player() { return player; }, destroy: () => { player?.destroy(); map.remove(); } };
}

/** Google Earth 3D (Photorealistic 3D Tiles via Maps JavaScript API – librairie maps3d) */
export async function replayGoogleEarth(container, points, hud) {
  const gm = await loadGoogleMaps();
  const { Map3DElement, Polyline3DElement, Marker3DElement } = await gm.importLibrary('maps3d');
  const map = new Map3DElement({
    center: { lat: points[0].lat, lng: points[0].lon, altitude: 0 },
    range: 900, tilt: 65, heading: 0, mode: 'HYBRID',
  });
  map.style.width = '100%'; map.style.height = '100%';
  container.innerHTML = ''; container.appendChild(map);
  const path = points.map((p) => ({ lat: p.lat, lng: p.lon }));
  const line = new Polyline3DElement({ strokeColor: (getComputedStyle(document.documentElement).getPropertyValue('--or').trim() || '#C8102E'), strokeWidth: 8, altitudeMode: 'CLAMP_TO_GROUND', drawsOccludedSegments: true });
  line.path = path; try { line.coordinates = path; } catch {}
  map.append(line);
  let marker = null;
  try { marker = new Marker3DElement({ position: path[0], altitudeMode: 'CLAMP_TO_GROUND' }); map.append(marker); } catch {}
  let h = 0;
  const player = new Player(points, ({ d, p, heading, realTime, t }) => {
    h = lerpAngle(h, heading, 0.05);
    map.center = { lat: p.lat, lng: p.lon, altitude: p.ele ?? 0 };
    map.heading = h; map.tilt = 67; map.range = 700;
    if (marker) marker.position = { lat: p.lat, lng: p.lon };
    hud({ d, ele: p.ele, realTime, t });
  });
  player.frame();
  return { player, destroy: () => { player.destroy(); container.innerHTML = ''; } };
}

/**
 * Recomposition Street View : on échantillonne le parcours, on cherche le panorama
 * le plus proche de chaque point puis on les enchaîne en regardant dans le sens de la marche.
 */
export async function replayStreetView(container, points, hud, onStatus = () => {}) {
  const gm = await loadGoogleMaps();
  const { StreetViewPanorama, StreetViewService, StreetViewSource } = await gm.importLibrary('streetView');
  const total = cumulative(points).at(-1);
  const frames = Math.min(120, Math.max(20, Math.round(total / 40)));
  const samples = resample(points, total / frames);
  const svc = new StreetViewService();
  const panos = [];
  let seen = new Set();
  for (let i = 0; i < samples.length; i++) {
    onStatus(`Recherche des vues Street View… ${i + 1}/${samples.length}`);
    try {
      const { data } = await svc.getPanorama({ location: { lat: samples[i].lat, lng: samples[i].lon }, radius: 50, sources: [StreetViewSource.OUTDOOR ?? 'outdoor'] });
      const id = data.location.pano;
      if (seen.has(id)) continue;
      seen.add(id);
      const nx = samples[Math.min(samples.length - 1, i + 2)];
      panos.push({ id, heading: bearing(samples[i], nx), d: samples[i].dist, p: samples[i] });
    } catch { /* pas de vue ici (chemin forestier…) */ }
  }
  onStatus(panos.length ? `${panos.length} vues trouvées sur ${samples.length} points.` : 'Aucune vue Street View sur ce parcours (chemins hors réseau routier).');
  if (!panos.length) return null;
  container.innerHTML = '';
  const pano = new StreetViewPanorama(container, { pano: panos[0].id, pov: { heading: panos[0].heading, pitch: 0 }, addressControl: false, linksControl: false, panControl: false, zoomControl: false, fullscreenControl: false, motionTracking: false });
  const player = new Player(points, () => {});
  player.duration = Math.max(20, panos.length * 0.9);
  let cur = -1;
  player.onFrame = ({ d, p, realTime, t }) => {
    let k = panos.findIndex((x) => x.d > d) - 1;
    if (k < 0) k = d > 0 ? panos.length - 1 : 0;
    if (k !== cur) { cur = k; pano.setPano(panos[k].id); pano.setPov({ heading: panos[k].heading, pitch: 0 }); }
    hud({ d, ele: p.ele, realTime, t });
  };
  player.frame();
  return { player, destroy: () => { player.destroy(); container.innerHTML = ''; } };
}

export function hudText({ d, ele, realTime, note }) {
  return `${fmt.km(d)}${ele != null ? ' · ' + Math.round(ele) + ' m' : ''}${realTime != null ? ' · ' + fmt.dur(realTime) : ''}${note ? '   ' + note : ''}`;
}
export { haversine };
