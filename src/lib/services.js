// Services cartographiques : IGN Géoplateforme (sans clé), OSRM vélo, Overpass (OSM), Google (clé utilisateur)
import { settings } from './store.js';

const GPF = 'https://data.geopf.fr';

export const wmts = (layer, format = 'image/png', style = 'normal') =>
  `${GPF}/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${layer}&STYLE=${style}` +
  `&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=${encodeURIComponent(format)}`;

export const BASEMAPS = {
  plan: { name: 'Plan IGN', url: wmts('GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2'), max: 19, attr: '© IGN Géoplateforme' },
  ortho: { name: 'Photo aérienne IGN', url: wmts('ORTHOIMAGERY.ORTHOPHOTOS', 'image/jpeg'), max: 19, attr: '© IGN Géoplateforme' },
  topo: { name: 'OpenTopoMap', url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', max: 17, attr: '© OpenStreetMap, SRTM, OpenTopoMap' },
};
export const OVERLAYS = {
  relief: { name: 'Estompage relief IGN', url: wmts('ELEVATION.ELEVATIONGRIDCOVERAGE.SHADOW', 'image/png', 'estompage_grayscale'), opacity: 0.35 },
  pentes: { name: 'Pentes montagne IGN', url: wmts('GEOGRAPHICALGRIDSYSTEMS.SLOPES.MOUNTAIN'), opacity: 0.5 },
};

async function getJSON(url, opts) {
  const r = await fetch(url, opts);
  if (!r.ok) throw new Error(`HTTP ${r.status} – ${url.split('?')[0]}`);
  return r.json();
}

/** Géocodage IGN (adresses, lieux-dits, POI) */
export async function geocode(q) {
  const j = await getJSON(`${GPF}/geocodage/search?q=${encodeURIComponent(q)}&limit=6`);
  return j.features.map((f) => ({ label: f.properties.label, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }));
}

/**
 * Itinéraire passant par une liste de points [{lat,lon}] – renvoie [{lat,lon}]
 * network : 'ign' (BD TOPO) | 'osm' (OpenStreetMap : nombreux sentiers absents de l'IGN)
 */
export async function route(points, sport, network = 'ign') {
  const ll = (p) => `${p.lon.toFixed(6)},${p.lat.toFixed(6)}`;
  const osrm = async (profile) => {
    const j = await getJSON(`https://routing.openstreetmap.de/routed-${profile}/route/v1/driving/${points.map(ll).join(';')}?overview=full&geometries=geojson`);
    return j.routes[0].geometry.coordinates.map(([lon, lat]) => ({ lat, lon }));
  };
  if (sport === 'velo' || network === 'osm') {
    try { const r = await osrm(sport === 'velo' ? 'bike' : 'foot'); r.network = 'osm'; return r; }
    catch (e) { console.warn('OSRM indisponible, repli IGN', e); }
  }
  const start = points[0], end = points[points.length - 1];
  const mid = points.slice(1, -1);
  const url =
    `${GPF}/navigation/itineraire?resource=bdtopo-osrm&profile=${sport === 'velo' ? 'car' : 'pedestrian'}` +
    `&optimization=shortest&start=${ll(start)}&end=${ll(end)}` +
    (mid.length ? `&intermediates=${mid.map(ll).join('|')}` : '') +
    `&geometryFormat=geojson&getSteps=false&getBbox=false`;
  const j = await getJSON(url);
  const r = j.geometry.coordinates.map(([lon, lat]) => ({ lat, lon }));
  r.network = 'ign';
  return r;
}

/** Altitudes IGN (RGE ALTI en France, repli mondial) par lots */
export async function elevations(points) {
  const out = [];
  const B = 100;
  for (let i = 0; i < points.length; i += B) {
    const chunk = points.slice(i, i + B);
    const url =
      `${GPF}/altimetrie/1.0/calcul/alti/rest/elevation.json?resource=ign_rge_alti_wld&zonly=true` +
      `&lon=${chunk.map((p) => p.lon.toFixed(6)).join('|')}&lat=${chunk.map((p) => p.lat.toFixed(6)).join('|')}`;
    try {
      const j = await getJSON(url);
      for (const z of j.elevations) out.push(typeof z === 'number' ? (z < -1000 ? null : z) : z?.z ?? null);
    } catch {
      chunk.forEach(() => out.push(null));
    }
  }
  return out;
}

/** Points d'intérêt OSM pour l'orientation */
export async function overpassPOI(b) {
  const box = `${b.s},${b.w},${b.n},${b.e}`;
  const q = `[out:json][timeout:25];(
    node["natural"~"^(peak|spring|tree|rock|stone|cave_entrance|saddle|cliff)$"](${box});
    node["waterway"="waterfall"](${box});
    node["historic"](${box});
    node["man_made"~"^(cross|tower|water_well|survey_point|obelisk|lighthouse|windmill|watermill)$"](${box});
    node["amenity"~"^(fountain|drinking_water|place_of_worship|bench|shelter)$"](${box});
    node["tourism"~"^(viewpoint|artwork|picnic_site|information)$"](${box});
    node["leisure"="picnic_table"](${box});
  );out body 400;`;
  let lastErr;
  for (const ep of ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter']) {
    try {
      const j = await getJSON(ep, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
      return j.elements;
    } catch (e) { lastErr = e; }
  }
  throw lastErr;
}

// ---------- Google (clé API fournie par l'utilisateur dans Réglages) ----------
let gmapsPromise = null;
export function loadGoogleMaps() {
  const key = settings.get().googleKey;
  if (!key) return Promise.reject(new Error('Ajoutez votre clé API Google Maps dans Réglages.'));
  if (window.google?.maps?.importLibrary) return Promise.resolve(window.google.maps);
  if (gmapsPromise) return gmapsPromise;
  gmapsPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=beta&language=fr&region=FR&loading=async&callback=__gmReady`;
    window.__gmReady = () => resolve(window.google.maps);
    s.onerror = () => { gmapsPromise = null; reject(new Error('Chargement Google Maps impossible')); };
    document.head.appendChild(s);
  });
  return gmapsPromise;
}

/** Tuiles satellite Google officielles (Map Tiles API) */
let gSession = null;
export async function googleSatelliteUrl() {
  const key = settings.get().googleKey;
  if (!key) return null;
  if (!gSession || gSession.expiry * 1000 < Date.now() + 60000) {
    gSession = await getJSON(`https://tile.googleapis.com/v1/createSession?key=${encodeURIComponent(key)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mapType: 'satellite', language: 'fr-FR', region: 'FR' }),
    });
  }
  return `https://tile.googleapis.com/v1/2dtiles/{z}/{x}/{y}?session=${gSession.session}&key=${encodeURIComponent(key)}`;
}
