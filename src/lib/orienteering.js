// Courses d'orientation construites à partir d'objets naturels et humains du lieu (OpenStreetMap)
import { haversine, bearing, cardinal, destination } from './geo.js';

const CATALOG = [
  [(t) => t.natural === 'peak', 'Sommet', 'naturel', '⛰️', 'Point culminant : quelle vue avez-vous vers le sud ?'],
  [(t) => t.natural === 'spring', 'Source', 'naturel', '💧', 'Une source : l’eau coule-t-elle aujourd’hui ?'],
  [(t) => t.natural === 'tree', 'Arbre remarquable', 'naturel', '🌳', 'Arbre isolé : de quelle essence s’agit-il ?'],
  [(t) => ['rock', 'stone'].includes(t.natural), 'Rocher', 'naturel', '🪨', 'Un gros rocher : de quelle couleur est-il ?'],
  [(t) => t.natural === 'cave_entrance', 'Grotte', 'naturel', '🕳️', 'Entrée de grotte (ne pas y entrer seul).'],
  [(t) => t.natural === 'saddle', 'Col', 'naturel', '🏔️', 'Point bas entre deux sommets.'],
  [(t) => t.natural === 'cliff', 'Falaise', 'naturel', '🧗', 'Restez à distance du bord.'],
  [(t) => t.waterway === 'waterfall', 'Cascade', 'naturel', '🌊', 'Écoutez : on l’entend avant de la voir.'],
  [(t) => t.man_made === 'cross' || t.historic === 'wayside_cross', 'Croix', 'humain', '✝️', 'Croix de chemin : une date est-elle gravée ?'],
  [(t) => t.historic === 'wayside_shrine', 'Oratoire', 'humain', '🛐', 'Petit oratoire : quel saint y est représenté ?'],
  [(t) => ['memorial', 'monument'].includes(t.historic), 'Monument', 'humain', '🗿', 'Monument : combien de noms ou quelle date ?'],
  [(t) => ['castle', 'ruins', 'fort', 'archaeological_site', 'boundary_stone', 'milestone'].includes(t.historic), 'Patrimoine', 'humain', '🏰', 'Élément historique : cherchez une plaque.'],
  [(t) => t.historic, 'Patrimoine', 'humain', '🏛️', 'Élément historique du lieu.'],
  [(t) => t.amenity === 'fountain' || t.amenity === 'drinking_water' || t.man_made === 'water_well', 'Fontaine / puits', 'humain', '⛲', 'Point d’eau : combien de becs / quelle forme ?'],
  [(t) => t.amenity === 'place_of_worship', 'Chapelle / église', 'humain', '⛪', 'Lieu de culte : quelle forme a le clocher ?'],
  [(t) => ['tower', 'lighthouse', 'windmill', 'watermill', 'obelisk'].includes(t.man_made), 'Tour / moulin', 'humain', '🗼', 'Construction remarquable.'],
  [(t) => t.man_made === 'survey_point', 'Borne géodésique', 'humain', '📍', 'Borne IGN : notez son numéro.'],
  [(t) => t.tourism === 'viewpoint', 'Point de vue', 'naturel', '👀', 'Point de vue : quel village apercevez-vous ?'],
  [(t) => t.tourism === 'artwork', 'Œuvre d’art', 'humain', '🎨', 'Œuvre : quel matériau ?'],
  [(t) => t.amenity === 'shelter', 'Abri', 'humain', '🛖', 'Abri : combien de places assises ?'],
  [(t) => t.amenity === 'bench' || t.leisure === 'picnic_table' || t.tourism === 'picnic_site', 'Banc / pique-nique', 'humain', '🪑', 'Petite pause possible ici.'],
  [(t) => t.tourism === 'information', 'Panneau', 'humain', 'ℹ️', 'Panneau : quelle altitude indique-t-il ?'],
];

export function classify(el) {
  const t = el.tags || {};
  for (const [test, type, family, icon, clue] of CATALOG) {
    if (test(t)) return { id: el.id, lat: el.lat, lon: el.lon, type, family, icon, clue, name: t.name || '', tags: t };
  }
  return null;
}

/**
 * Construit une course.
 * @param {Array} pois  éléments OSM bruts
 * @param {{lat,lon}} start
 * @param {object} o  { controls: n, maxRadius: m, mode: 'ligne'|'score', mix: 'tous'|'naturel'|'humain' }
 */
export function buildCourse(pois, start, o) {
  const { controls = 6, maxRadius = 2000, mix = 'tous', mode = 'ligne' } = o;
  let items = pois.map(classify).filter(Boolean).filter((p) => haversine(start, p) <= maxRadius && haversine(start, p) > 60);
  if (mix !== 'tous') items = items.filter((p) => p.family === mix);
  // diversité : on limite les bancs/panneaux, on favorise les types variés et bien répartis
  const weight = (p) => (['Banc / pique-nique', 'Panneau'].includes(p.type) ? 0.3 : p.tags?.wikipedia || p.tags?.wikidata || p.tags?.['ref:mhs'] ? 1.5 : 1);
  const chosen = [];
  const minSpacing = Math.max(120, maxRadius / (controls + 1));
  const sorted = items.sort((a, b) => weight(b) - weight(a) || Math.random() - 0.5);
  for (const p of sorted) {
    if (chosen.length >= controls) break;
    if (chosen.some((c) => haversine(c, p) < minSpacing)) continue;
    if (chosen.filter((c) => c.type === p.type).length >= Math.ceil(controls / 3)) continue;
    chosen.push(p);
  }
  // Ordre : plus proche voisin depuis le départ, puis retour
  const order = [];
  let cur = start;
  const pool = chosen.slice();
  while (pool.length) {
    pool.sort((a, b) => haversine(cur, a) - haversine(cur, b));
    const nx = pool.shift();
    order.push(nx);
    cur = nx;
  }
  let prev = start, length = 0;
  const legs = order.map((c, i) => {
    const d = haversine(prev, c);
    const b = bearing(prev, c);
    length += d;
    const leg = {
      ...c, n: i + 1, points: 10 + Math.round(d / 100),
      legDist: d, legBearing: b,
      hint: `Depuis ${i ? 'la balise ' + i : 'le départ'} : ${Math.round(d / 10) * 10} m vers le ${cardinal(b)} (azimut ${Math.round(b)}°).`,
      found: false,
    };
    prev = c;
    return leg;
  });
  length += order.length ? haversine(prev, start) : 0;
  return { start, mode, controls: legs, length, created: Date.now() };
}

/** Validation : l'utilisateur est-il à moins de `tol` mètres d'une balise ? */
export function checkControls(course, pos, tol = 25) {
  const hits = [];
  for (const c of course.controls) {
    if (c.found) continue;
    if (course.mode === 'ligne') {
      const next = course.controls.find((x) => !x.found);
      if (next !== c) continue;
    }
    if (haversine(pos, c) <= tol + (pos.acc || 0) * 0.5) { c.found = true; c.foundAt = Date.now(); hits.push(c); }
  }
  return hits;
}

export function score(course) {
  return course.controls.filter((c) => c.found).reduce((s, c) => s + c.points, 0);
}

/** Démo hors-ligne : génère des objets fictifs autour d'un point (utile sans réseau) */
export function demoPOIs(start, n = 20) {
  const types = [{ natural: 'tree' }, { natural: 'spring' }, { man_made: 'cross' }, { amenity: 'fountain' }, { tourism: 'viewpoint' }, { historic: 'memorial' }, { natural: 'rock' }];
  return Array.from({ length: n }, (_, i) => {
    const p = destination(start, (i * 137) % 360, 200 + ((i * 397) % 1500));
    return { id: i, lat: p.lat, lon: p.lon, tags: types[i % types.length] };
  });
}
