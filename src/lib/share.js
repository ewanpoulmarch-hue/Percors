// Partage : liens autonomes (la trace est dans l'URL, sans serveur), GPX, partage natif
import { uidOf } from './social.js';
// Format compact : polyline encodée (lat, lon ×1e5 ; altitude ×1 ; temps en s) puis deflate + base64url.

function encSigned(v, out) {
  v = v < 0 ? ~(v << 1) : v << 1;
  while (v >= 0x20) { out.push(String.fromCharCode((0x20 | (v & 0x1f)) + 63)); v >>= 5; }
  out.push(String.fromCharCode(v + 63));
}
function decSigned(str, pos) {
  let res = 0, shift = 0, b;
  do { b = str.charCodeAt(pos.i++) - 63; res |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
  return res & 1 ? ~(res >> 1) : res >> 1;
}

export function encodeTrack(points) {
  const out = [];
  let pl = 0, pn = 0, pe = 0, pt = 0;
  const t0 = points[0]?.time ?? 0;
  for (const p of points) {
    const la = Math.round(p.lat * 1e5), lo = Math.round(p.lon * 1e5);
    const e = Math.round(p.ele ?? 0), t = Math.round(((p.time ?? t0) - t0) / 1000);
    encSigned(la - pl, out); encSigned(lo - pn, out); encSigned(e - pe, out); encSigned(t - pt, out);
    pl = la; pn = lo; pe = e; pt = t;
  }
  return { t0, s: out.join('') };
}

export function decodeTrack({ t0, s }) {
  const pts = [];
  const pos = { i: 0 };
  let la = 0, lo = 0, e = 0, t = 0;
  while (pos.i < s.length) {
    la += decSigned(s, pos); lo += decSigned(s, pos); e += decSigned(s, pos); t += decSigned(s, pos);
    pts.push({ lat: la / 1e5, lon: lo / 1e5, ele: e, time: t0 + t * 1000 });
  }
  return pts;
}

const b64u = {
  enc: (bytes) => { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); },
  dec: (str) => { const s = atob(str.replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(s, (c) => c.charCodeAt(0)); },
};

async function pipe(bytes, Stream) {
  const cs = new Stream('deflate-raw');
  const w = cs.writable.getWriter(); w.write(bytes); w.close();
  return new Uint8Array(await new Response(cs.readable).arrayBuffer());
}

/** Objet partagé → chaîne compacte pour l'URL */
export async function pack(item) {
  const payload = {
    v: 1, k: item.kind, n: item.name, sp: item.sport, st: item.start || item.created,
    tr: encodeTrack(item.points), by: item.author || '',
    u: uidOf(item),
    ms: (item.messages || []).map((m) => [m.id, m.author, m.icon, m.text, m.at, m.del ? 1 : 0]),
    pn: (item.pins || []).map((x) => [x.id, x.lat, x.lon, x.author, x.icon, x.text, x.at, x.del ? 1 : 0]),
    oc: item.course ? {
      c: item.course.controls.map((c) => [c.lat, c.lon, c.icon, c.type, c.clue, c.points, c.name || '', (c.wiki?.text || c.note || '').slice(0, 400), c.wiki?.url || '']),
      a: (item.course.along || []).map((h) => [h.lat, h.lon, h.icon, h.type, h.name || '', (h.wiki?.text || h.note || '').slice(0, 400), h.wiki?.url || '', h.met ? 1 : 0]),
      m: item.course.mode,
    } : undefined,
  };
  const raw = new TextEncoder().encode(JSON.stringify(payload));
  return b64u.enc(await pipe(raw, CompressionStream));
}

export async function unpack(str) {
  const raw = await pipe(b64u.dec(str), DecompressionStream);
  const p = JSON.parse(new TextDecoder().decode(raw));
  const item = { kind: p.k, name: p.n, sport: p.sp, start: p.st, created: p.st, author: p.by, points: decodeTrack(p.tr), shared: true, uid: p.u };
  item.messages = (p.ms || []).map(([id, author, icon, text, at, del]) => ({ id, author, icon, text, at, ...(del ? { del: true } : {}) }));
  item.pins = (p.pn || []).map(([id, lat, lon, author, icon, text, at, del]) => ({ id, lat, lon, author, icon, text, at, ...(del ? { del: true } : {}) }));
  if (p.oc) item.course = {
    mode: p.oc.m,
    controls: p.oc.c.map(([lat, lon, icon, type, clue, points, name, note, url], i) => ({ lat, lon, icon, type, clue, points, name, note, wiki: url ? { text: note, url } : undefined, n: i + 1, found: false })),
    along: (p.oc.a || []).map(([lat, lon, icon, type, name, note, url, met], i) => ({ id: 'h' + i, lat, lon, icon, type, name, note, wiki: url ? { text: note, url } : undefined, met: !!met })),
  };
  return item;
}

export async function shareLink(item) {
  const base = location.href.split('#')[0];
  return `${base}#s=${await pack(item)}`;
}

/** Partage natif (Android / navigateurs compatibles), sinon copie dans le presse-papier */
export async function shareNative({ title, text, url, file }) {
  try {
    if (file && navigator.canShare?.({ files: [file] })) { await navigator.share({ title, text, url, files: [file] }); return 'partagé'; }
    if (navigator.share) { await navigator.share({ title, text, url }); return 'partagé'; }
  } catch (e) { if (e.name === 'AbortError') return 'annulé'; }
  await navigator.clipboard?.writeText(url);
  return 'lien copié';
}

// ---------- GPX ----------
const esc = (s) => String(s ?? '').replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));

export function toGPX(item) {
  const typ = { course: 'running', marche: 'hiking', velo: 'cycling' }[item.sport] || 'running';
  const pts = item.points.map((p) =>
    `<trkpt lat="${p.lat.toFixed(7)}" lon="${p.lon.toFixed(7)}">${p.ele != null ? `<ele>${p.ele.toFixed(1)}</ele>` : ''}${p.time ? `<time>${new Date(p.time).toISOString()}</time>` : ''}${p.hr || p.cad ? `<extensions><gpxtpx:TrackPointExtension>${p.hr ? `<gpxtpx:hr>${p.hr}</gpxtpx:hr>` : ''}${p.cad ? `<gpxtpx:cad>${p.cad}</gpxtpx:cad>` : ''}</gpxtpx:TrackPointExtension></extensions>` : ''}</trkpt>`
  ).join('\n      ');
  const wpts = [
    ...(item.course?.controls || []).map((c) => `<wpt lat="${c.lat}" lon="${c.lon}"><name>Balise ${c.n}</name><desc>${esc(c.type + ' – ' + c.clue)}</desc></wpt>`),
    ...(item.pins || []).filter((x) => !x.del).map((x) => `<wpt lat="${x.lat}" lon="${x.lon}"><name>${esc(x.icon + ' ' + (x.text || ''))}</name><desc>${esc(x.author)}</desc></wpt>`),
  ].join('\n  ');
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Percors" xmlns="http://www.topografix.com/GPX/1/1" xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1">
  <metadata><name>${esc(item.name)}</name></metadata>
  ${wpts}
  <trk><name>${esc(item.name)}</name><type>${typ}</type>
    <trkseg>
      ${pts}
    </trkseg>
  </trk>
</gpx>`;
}

const ext = (n, local) => { const e = n.getElementsByTagNameNS('*', local)[0]; return e ? +e.textContent : undefined; };
export function fromGPX(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  const nodes = [...doc.querySelectorAll('trkpt, rtept')];
  const points = nodes.map((n) => ({
    lat: +n.getAttribute('lat'), lon: +n.getAttribute('lon'),
    ele: n.querySelector('ele') ? +n.querySelector('ele').textContent : null,
    time: n.querySelector('time') ? Date.parse(n.querySelector('time').textContent) : undefined,
    // extensions Garmin / Strava : fréquence cardiaque, cadence, puissance
    hr: ext(n, 'hr'), cad: ext(n, 'cad'), power: ext(n, 'power') ?? ext(n, 'PowerInWatts'),
  }));
  const name = doc.querySelector('trk > name, metadata > name')?.textContent || 'Trace importée';
  const pins = [...doc.querySelectorAll('wpt')].map((w, i) => {
    const label = w.querySelector('name')?.textContent || '';
    const m = label.match(/^(\p{Extended_Pictographic}\uFE0F?)\s*(.*)$/u);
    return { id: 'gpx' + i, lat: +w.getAttribute('lat'), lon: +w.getAttribute('lon'), icon: m ? m[1] : '📍', text: m ? m[2] : label, author: w.querySelector('desc')?.textContent || '', at: Date.now() };
  });
  const type = doc.querySelector('trk > type')?.textContent || '';
  const sport = /cycl|bik|ride/i.test(type) ? 'velo' : /hik|walk/i.test(type) ? 'marche' : 'course';
  return { name, sport, points, pins };
}

export function download(filename, text, mime = 'application/gpx+xml') {
  const blob = new Blob([text], { type: mime });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  return new File([blob], filename, { type: mime });
}
