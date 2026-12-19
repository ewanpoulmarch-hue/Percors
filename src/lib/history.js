// Commentaires historiques sur les lieux : données OpenStreetMap + résumé Wikipédia quand il existe
import { haversine } from './geo.js';

const HIST_FR = {
  castle: 'Château', ruins: 'Ruines', fort: 'Fort', archaeological_site: 'Site archéologique', memorial: 'Mémorial',
  monument: 'Monument', wayside_cross: 'Croix de chemin', wayside_shrine: 'Oratoire', boundary_stone: 'Borne ancienne',
  milestone: 'Borne milliaire', church: 'Église', chapel: 'Chapelle', manor: 'Manoir', tower: 'Tour', city_gate: 'Porte de ville',
  citywalls: 'Remparts', mine: 'Ancienne mine', mill: 'Ancien moulin', building: 'Bâtiment ancien', bridge: 'Pont ancien',
  tomb: 'Tombe', menhir: 'Menhir', dolmen: 'Dolmen', lavoir: 'Lavoir', aqueduct: 'Aqueduc', charcoal_pile: 'Ancienne charbonnière',
};
const SITE_FR = { megalith: 'Mégalithe', tumulus: 'Tumulus', fortification: 'Fortification', settlement: 'Habitat ancien', necropolis: 'Nécropole' };

export const isHistoric = (t = {}) => !!(t.historic || t.heritage || t['ref:mhs'] || t['heritage:operator'] || (t.wikipedia && (t.tourism === 'attraction' || t.amenity === 'place_of_worship')));

/** Commentaire construit à partir des tags OSM (toujours disponible, hors-ligne) */
export function osmNote(t = {}) {
  const parts = [];
  const kind = SITE_FR[t.site_type] || (t.megalith_type && t.megalith_type[0].toUpperCase() + t.megalith_type.slice(1)) || HIST_FR[t.historic] || (t.historic && t.historic !== 'yes' ? t.historic.replace(/_/g, ' ') : '');
  if (kind) parts.push(kind + (t.name ? ` « ${t.name} »` : ''));
  else if (t.name) parts.push(t.name);
  const date = t.start_date || t['construction_date'] || t['historic:date'];
  if (date) parts.push(`daté de ${String(date).replace(/^C(\d+)/, '$1e siècle').replace(/^~/, 'environ ')}`);
  if (t['historic:civilization']) parts.push(`époque ${t['historic:civilization'].replace(/_/g, ' ')}`);
  if (t['ref:mhs'] || t.heritage === '2' || t.heritage === '3') parts.push(`protégé au titre des Monuments historiques${t['ref:mhs'] ? ` (Mérimée ${t['ref:mhs']})` : ''}${t['mhs:inscription_date'] ? `, ${t['mhs:inscription_date']}` : ''}`);
  if (t.memorial === 'war_memorial' || t['memorial:type'] === 'war_memorial') parts.push('monument aux morts');
  if (t.architect) parts.push(`architecte : ${t.architect}`);
  if (t.religion === 'christian' && t.denomination === 'catholic' && !kind) parts.push('lieu de culte catholique');
  let txt = parts.join(', ');
  if (txt) txt = txt[0].toUpperCase() + txt.slice(1) + '.';
  if (t.inscription) txt += ` Inscription : « ${String(t.inscription).slice(0, 200)} ».`;
  if (t.description) txt += ' ' + String(t.description).slice(0, 300);
  return txt.trim();
}

async function json(url) {
  const r = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
const shorten = (s, n = 3) => (s.match(/[^.!?]+[.!?]+(\s|$)/g) || [s]).slice(0, n).join('').trim();

async function wikiSummary(lang, title) {
  const j = await json(`https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, '_'))}`);
  if (j.type === 'disambiguation' || !j.extract) return null;
  return { text: shorten(j.extract), url: j.content_urls?.desktop?.page, title: j.title, thumb: j.thumbnail?.source };
}

/** Résumé Wikipédia : via le tag wikipedia, sinon wikidata, sinon article géolocalisé tout proche */
export async function wikiFor(place) {
  const t = place.tags || {};
  try {
    if (t.wikipedia) {
      const [lang, ...rest] = t.wikipedia.includes(':') ? t.wikipedia.split(':') : ['fr', t.wikipedia];
      const r = await wikiSummary(lang.length <= 3 ? lang : 'fr', rest.join(':'));
      if (r) return r;
    }
    if (t.wikidata) {
      const j = await json(`https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${t.wikidata}&props=sitelinks&sitefilter=frwiki&format=json&origin=*`);
      const title = j.entities?.[t.wikidata]?.sitelinks?.frwiki?.title;
      if (title) { const r = await wikiSummary('fr', title); if (r) return r; }
    }
    const g = await json(`https://fr.wikipedia.org/w/api.php?action=query&list=geosearch&gscoord=${place.lat}|${place.lon}&gsradius=150&gslimit=5&format=json&origin=*`);
    const words = (place.name || '').toLowerCase().split(/[\s'’-]+/).filter((w) => w.length > 3);
    const hit = (g.query?.geosearch || []).find((a) => a.dist < 40 || words.some((w) => a.title.toLowerCase().includes(w)));
    if (hit) return await wikiSummary('fr', hit.title);
  } catch { /* hors-ligne ou service indisponible */ }
  return null;
}

/** Ajoute `note` (+ `wiki`) aux lieux ; n requêtes en parallèle */
export async function enrich(places, onProgress = () => {}) {
  let done = 0;
  const queue = places.slice();
  const worker = async () => {
    while (queue.length) {
      const p = queue.shift();
      p.note = p.note || osmNote(p.tags);
      if (isHistoric(p.tags) || p.tags?.wikipedia || p.tags?.wikidata) {
        const w = await wikiFor(p);
        if (w) p.wiki = w;
      }
      onProgress(++done, places.length);
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return places;
}

/** Lieux historiques à moins de `max` m du tracé (hors balises) */
export function historicAlong(classified, track, exclude = [], max = 60) {
  const ex = new Set(exclude.map((c) => c.id));
  const step = Math.max(1, Math.floor(track.length / 400));
  const pts = track.filter((_, i) => i % step === 0);
  return classified
    .filter((p) => p && !ex.has(p.id) && isHistoric(p.tags))
    .filter((p) => pts.some((q) => haversine(p, q) < max))
    .slice(0, 25);
}

export function noteText(p, max = 600) {
  const base = p.wiki?.text || p.note || '';
  return base.length > max ? base.slice(0, max - 1) + '…' : base;
}
