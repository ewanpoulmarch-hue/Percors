import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import Chart from 'chart.js/auto';
import './style.css';
import { settings, db } from './lib/store.js';
import { BASEMAPS, OVERLAYS, geocode, route, elevations, overpassPOI, googleSatelliteUrl } from './lib/services.js';
import { generateLoops } from './lib/routegen.js';
import { computeStats, weeklySummary } from './lib/stats.js';
import { suggestSessions, weeklyPlanHint, SPORTS, LEVELS } from './lib/training.js';
import { buildCourse, checkControls, score } from './lib/orienteering.js';
import { shareLink, unpack, toGPX, fromGPX, download, shareNative } from './lib/share.js';
import { Tracker, locateOnce } from './lib/tracker.js';
import { ICONS, PIN_PRESETS, newMessage, newPin, uidOf, mergeSocial, visible, timeAgo } from './lib/social.js';
import { addPhoto, photoURL, deletePhoto, positionAtTime, kmOf, exportBundle, importBundle } from './lib/photos.js';
import { enrich, historicAlong, noteText, osmNote } from './lib/history.js';
import { classify } from './lib/orienteering.js';
import { haversine } from './lib/geo.js';
import { PRESETS, FONTS, DEFAULT_LOOK, look, applyTheme, saveLook } from './lib/theme.js';
import { GOALS, buildBlock, estimateFromHistory } from './lib/plan.js';
import { analyzeHR, adaptation, hrZones, hrProfile, hrTarget, ZONE_NAMES } from './lib/fitness.js';
import { importFIT, importTCX, workoutFIT } from './lib/watchfiles.js';
import { connectSensor, bleAvailable } from './lib/sensors.js';
import { mountProfile } from './lib/profile.js';
import { fmt, bbox, totalDistance, resample, smooth, elevationGain, cumulative } from './lib/geo.js';

// ---------------------------------------------------------------- utilitaires UI
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const main = $('#main');
const sheet = $('#sheet');
const esc = (s) => String(s ?? '').replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
const accent = () => getComputedStyle(document.documentElement).getPropertyValue('--or').trim() || '#C8102E';
const SPORT_ICON = { course: '🏃', marche: '🚶', velo: '🚴' };

function toast(msg, ms = 2600) {
  const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.add('hidden'), ms);
}
function openSheet(html) { sheet.innerHTML = `<div class="sheet-inner"><button class="close" aria-label="Fermer">✕</button>${html}</div>`; sheet.classList.remove('hidden'); $('.close', sheet).onclick = closeSheet; return sheet; }
function closeSheet() { sheet.dispatchEvent(new Event('closing')); sheet.classList.add('hidden'); sheet.innerHTML = ''; }

let charts = [];
function chart(canvas, cfg) { const c = new Chart(canvas, cfg); charts.push(c); return c; }
function clearCharts() { charts.forEach((c) => c.destroy()); charts = []; }

// ---------------------------------------------------------------- sélecteur d'icônes + dialogue
function iconGrid(selected = '') {
  return `<div class="icongrid">${Object.entries(ICONS).map(([cat, list]) => `<div class="icat"><small>${cat}</small><div>${list.map((i) => `<button type="button" class="ico ${i === selected ? 'on' : ''}" data-i="${i}">${i}</button>`).join('')}</div></div>`).join('')}</div>`;
}
function bindIconGrid(root, onPick) {
  $$('.ico', root).forEach((b) => (b.onclick = () => { $$('.ico', root).forEach((x) => x.classList.toggle('on', x === b)); onPick(b.dataset.i); }));
}
/** Petit dialogue « icône + message » → Promise<{icon,text}|null> */
function iconDialog({ title, presets = PIN_PRESETS, icon = '📍', placeholder = 'Votre message (facultatif)' }) {
  return new Promise((resolve) => {
    const d = document.createElement('div');
    d.className = 'dlg';
    d.innerHTML = `<div class="dlg-in"><h3>${esc(title)}</h3>
      ${presets.length ? `<div class="row wrap presets">${presets.map(([i, t]) => `<button type="button" class="chip" data-i="${i}" data-t="${esc(t)}">${i} ${esc(t)}</button>`).join('')}</div>` : ''}
      <div class="row"><span class="bigico" id="d-ico">${icon}</span><input id="d-txt" maxlength="280" placeholder="${esc(placeholder)}" /></div>
      ${iconGrid(icon)}
      <div class="row end"><button class="btn" id="d-no">Annuler</button><button class="btn primary" id="d-ok">Ajouter</button></div></div>`;
    document.body.appendChild(d);
    let cur = icon;
    const setIco = (i) => { cur = i; $('#d-ico', d).textContent = i; };
    bindIconGrid(d, setIco);
    $$('.presets .chip', d).forEach((b) => (b.onclick = () => { setIco(b.dataset.i); if (!$('#d-txt', d).value) $('#d-txt', d).value = b.dataset.t; }));
    const close = (v) => { d.remove(); resolve(v); };
    $('#d-no', d).onclick = () => close(null);
    $('#d-ok', d).onclick = () => close({ icon: cur, text: $('#d-txt', d).value });
    $('#d-txt', d).onkeydown = (e) => e.key === 'Enter' && $('#d-ok', d).click();
    setTimeout(() => $('#d-txt', d).focus(), 50);
  });
}
function histHTML(p) {
  const t = noteText(p);
  return `<div class="histnote">${p.wiki?.thumb ? `<img src="${p.wiki.thumb}" alt="">` : ''}<b>${p.icon || '🏛️'} ${esc(p.name || p.type || '')}</b><p>${esc(t || 'Pas d’information disponible.')}</p>${p.wiki?.url ? `<a href="${p.wiki.url}" target="_blank" rel="noopener">Lire sur Wikipédia</a> <small>(CC BY-SA)</small>` : p.note ? '<small>Source : OpenStreetMap</small>' : ''}</div>`;
}
/** Carte flottante non bloquante pendant la course */
function showHistCard(p, title) {
  document.querySelector('.histcard')?.remove();
  const d = document.createElement('div');
  d.className = 'histcard';
  d.innerHTML = `<button class="close">✕</button><small>${esc(title)}</small>${histHTML(p)}`;
  document.body.appendChild(d);
  d.querySelector('.close').onclick = () => d.remove();
  setTimeout(() => d.remove(), 25000);
  if ('speechSynthesis' in window && settings.get().speak) { const u = new SpeechSynthesisUtterance(`${p.name || p.type}. ${noteText(p, 300)}`); u.lang = 'fr-FR'; speechSynthesis.speak(u); }
}
const photoIcon = (thumb) => L.divIcon({ className: '', html: `<div class="phpin"><img src="${thumb}" alt=""></div>`, iconSize: [46, 46], iconAnchor: [23, 46] });
const pinIcon = (i) => L.divIcon({ className: '', html: `<div class="pin">${i}</div>`, iconSize: [34, 34], iconAnchor: [17, 34], popupAnchor: [0, -30] });
const pinPopup = (x) => `<div class="pinpop"><b>${x.icon} ${esc(x.text || '')}</b><br><small>${esc(x.author || '')} · ${timeAgo(x.at)}</small></div>`;

// ---------------------------------------------------------------- cartes Leaflet (IGN + Google)
async function makeMap(el, opts = {}) {
  const s = settings.get();
  const map = L.map(el, { zoomControl: !opts.mini, attributionControl: true, ...opts }).setView(opts.center || [46.6, 2.4], opts.zoom || 6);
  const bases = {};
  for (const [k, b] of Object.entries(BASEMAPS)) bases[b.name] = L.tileLayer(b.url, { maxZoom: b.max, maxNativeZoom: Math.min(b.max, 18), attribution: b.attr, subdomains: 'abc' });
  if (s.googleKey) {
    try {
      const url = await googleSatelliteUrl();
      bases['Google Satellite'] = L.tileLayer(url, { maxZoom: 21, attribution: 'Google' });
    } catch (e) { console.warn(e); }
  }
  const overlays = {};
  for (const o of Object.values(OVERLAYS)) overlays[o.name] = L.tileLayer(o.url, { opacity: o.opacity, maxNativeZoom: 17, maxZoom: 19 });
  const def = Object.values(BASEMAPS).find((b, i) => Object.keys(BASEMAPS)[i] === s.basemap)?.name;
  (bases[def] || Object.values(bases)[0]).addTo(map);
  if (!opts.mini) L.control.layers(bases, overlays, { position: 'topright' }).addTo(map);
  map.on('baselayerchange', (e) => { const k = Object.keys(BASEMAPS).find((k) => BASEMAPS[k].name === e.name); if (k) settings.set({ basemap: k }); });
  setTimeout(() => map.invalidateSize(), 50);
  return map;
}
const ll = (pts) => pts.map((p) => [p.lat, p.lon]);
function drawTrack(map, pts, color = accent(), fit = true) {
  const line = L.polyline(ll(pts), { color, weight: 5, opacity: 0.9 }).addTo(map);
  L.circleMarker(ll(pts)[0], { radius: 7, color: '#fff', fillColor: '#16a34a', fillOpacity: 1, weight: 2 }).addTo(map);
  L.circleMarker(ll(pts).at(-1), { radius: 6, color: '#fff', fillColor: '#111', fillOpacity: 1, weight: 2 }).addTo(map);
  if (fit) map.fitBounds(line.getBounds(), { padding: [24, 24] });
  return line;
}
const flagIcon = (n, found) => L.divIcon({ className: '', html: `<div class="ctrl ${found ? 'found' : ''}">${n}</div>`, iconSize: [28, 28], iconAnchor: [14, 14] });

// ---------------------------------------------------------------- navigation
const views = { record: viewRecord, plan: viewPlan, program: viewProgram, feed: viewFeed, orient: viewOrient, settings: viewSettings };
let cleanup = () => {};
function go(name, arg) {
  cleanup(); cleanup = () => {}; clearCharts();
  $$('#nav button').forEach((b) => b.classList.toggle('active', b.dataset.view === name));
  main.innerHTML = '';
  views[name](arg);
}
$$('#nav button').forEach((b) => (b.onclick = () => go(b.dataset.view)));

// ---------------------------------------------------------------- ENREGISTRER
let activeGuide = null;
const sensor = { hr: null, power: null, hrVal: null, powerVal: null }; // parcours ou course d'orientation à suivre
let tracker = null;
function viewRecord() {
  const s = settings.get();
  main.innerHTML = `
  <section class="record">
    <div id="rmap" class="map"></div>
    <div class="panel rec-panel">
      <div class="row sports">${Object.entries(SPORTS).map(([k, v]) => `<button class="chip ${k === s.sport ? 'on' : ''}" data-sport="${k}">${SPORT_ICON[k]} ${v}</button>`).join('')}</div>
      ${activeGuide ? `<div class="guide">${activeGuide.course ? '🚩 Course d’orientation' : '🧭 Parcours'} : <b>${esc(activeGuide.name)}</b> <button class="link" id="unguide">retirer</button></div>` : ''}
      <div class="bigstats">
        <div><small>Durée</small><b id="r-time">0:00</b></div>
        <div><small>Distance</small><b id="r-dist">0.00 km</b></div>
        <div><small id="r-pace-l">${s.sport === 'velo' ? 'Vitesse' : 'Allure'}</small><b id="r-pace">–</b></div>
        <div><small>D+</small><b id="r-up">0 m</b></div>
        <div class="hrcell ${sensor.hr ? '' : 'hidden'}"><small>❤️ FC</small><b id="r-hr">–</b></div>
        <div class="pwcell ${sensor.power ? '' : 'hidden'}"><small>⚡ Puissance</small><b id="r-pw">–</b></div>
      </div>
      <div class="row wrap sensors"><button class="btn sm" id="r-hrbtn">❤️ ${sensor.hr ? esc(sensor.hr.name || 'Cardio connecté') : 'Connecter cardio / montre'}</button>${s.sport === 'velo' ? `<button class="btn sm" id="r-pwbtn">⚡ ${sensor.power ? 'Capteur connecté' : 'Capteur de puissance'}</button>` : ''}<span class="small" id="r-sens"></span></div>
      <div id="r-orient" class="small"></div>
      <div class="row controls">
        <button class="btn primary big" id="r-start">▶ Démarrer</button>
        <button class="btn hidden" id="r-pause">⏸ Pause</button>
        <button class="btn hidden" id="r-pin" title="Poser une icône ici">📍</button>
        <label class="btn hidden" id="r-photo" title="Prendre une photo">📷<input type="file" accept="image/*" capture="environment" hidden></label>
        <button class="btn danger hidden" id="r-stop">■ Terminer</button>
      </div>
      <button class="watch-exit" id="r-wexit">quitter le mode montre</button>
      <p class="hint">Gardez l’écran allumé pendant l’enregistrement (l’app Android peut enregistrer écran éteint, voir README).</p>
    </div>
  </section>`;
  let map, line, me, timer;
  makeMap($('#rmap'), { zoom: 15 }).then((m) => {
    map = m;
    line = L.polyline([], { color: accent(), weight: 5 }).addTo(map);
    if (activeGuide) {
      L.polyline(ll(activeGuide.points), { color: '#2563eb', weight: 4, dashArray: '6 8', opacity: 0.8 }).addTo(map);
      activeGuide.course?.controls.forEach((c) => L.marker([c.lat, c.lon], { icon: flagIcon(c.n, c.found) }).bindPopup(`${c.icon} ${esc(c.type)}<br>${esc(c.clue)}${c.found && noteText(c) ? '<hr>' + histHTML(c) : ''}`).addTo(map));
      activeGuide.course?.along?.forEach((h) => L.marker([h.lat, h.lon], { icon: L.divIcon({ className: '', html: `<div class="histpin ${h.met ? 'met' : ''}">🏛️</div>`, iconSize: [26, 26] }) }).bindPopup(histHTML(h)).addTo(map));
      map.fitBounds(L.latLngBounds(ll(activeGuide.points.length ? activeGuide.points : activeGuide.course.controls)).pad(0.1));
    } else locateOnce().then((p) => map.setView([p.lat, p.lon], 15)).catch(() => {});
    if (tracker?.points.length) line.setLatLngs(ll(tracker.points));
    (tracker?.photos || []).forEach((x) => L.marker([x.lat, x.lon], { icon: photoIcon(x.thumb) }).addTo(map));
    (tracker?.pins || []).forEach((x) => L.marker([x.lat, x.lon], { icon: pinIcon(x.icon) }).bindPopup(pinPopup(x)).addTo(map));
  });
  $$('.sports .chip').forEach((b) => (b.onclick = () => { settings.set({ sport: b.dataset.sport }); go('record'); }));
  $('#unguide')?.addEventListener('click', () => { activeGuide = null; go('record'); });

  const showSensors = () => {
    if (sensor.hrVal) { $('#r-hr').textContent = sensor.hrVal; const z = hrZones(settings.get()); const zi = z.findIndex((x) => sensor.hrVal <= x.hi); $('#r-hr').dataset.z = zi < 0 ? 5 : zi + 1; }
    if (sensor.powerVal != null) $('#r-pw').textContent = sensor.powerVal + ' W';
  };
  const linkSensor = async (kind) => {
    try {
      const h = await connectSensor(kind, (v) => {
        if (kind === 'hr') { sensor.hrVal = v; if (tracker) { tracker.hr = v; tracker.hrAt = Date.now(); } }
        else { sensor.powerVal = v; if (tracker) { tracker.power = v; tracker.powerAt = Date.now(); } }
        if ($('#r-hr')) showSensors();
      }, (st) => $('#r-sens') && ($('#r-sens').textContent = st));
      sensor[kind] = h; go('record');
    } catch (e) { if (e.name !== 'NotFoundError') toast(e.message); }
  };
  $('#r-wexit').onclick = () => { saveLook({ record: 'map' }); go('record'); };
  $('#r-hrbtn').onclick = () => (sensor.hr ? (sensor.hr.disconnect(), (sensor.hr = null), go('record')) : linkSensor('hr'));
  $('#r-pwbtn')?.addEventListener('click', () => (sensor.power ? (sensor.power.disconnect(), (sensor.power = null), go('record')) : linkSensor('power')));
  showSensors();

  const upd = () => {
    if (!tracker) return;
    const pts = tracker.points;
    const el = (Date.now() - tracker.startTime - tracker.pausedMs - (tracker.state === 'paused' ? Date.now() - tracker._pauseAt : 0)) / 1000;
    const d = totalDistance(pts);
    $('#r-time').textContent = fmt.dur(el);
    $('#r-dist').textContent = fmt.km(d);
    const sp = settings.get().sport;
    $('#r-pace').textContent = d > 50 ? (sp === 'velo' ? fmt.speed(d / el) : fmt.pace(el / (d / 1000))) : '–';
    $('#r-up').textContent = fmt.m(elevationGain(smooth(pts.map((p) => p.ele), 5), 3).up);
    if (activeGuide?.course) {
      const c = activeGuide.course;
      const next = c.controls.find((x) => !x.found);
      $('#r-orient').innerHTML = `🚩 ${c.controls.filter((x) => x.found).length}/${c.controls.length} balises · ${score(c)} pts${c.along?.length ? ` · 🏛️ ${c.along.filter((h) => h.met).length}/${c.along.length} lieux historiques` : ''}` + (next ? ` · prochaine : ${next.icon} ${esc(next.type)} – ${esc(next.hint || '')}` : ' · 🎉 Toutes trouvées !');
    }
  };
  const onUpdate = ({ pos, added, error }) => {
    if (error) return toast('GPS : ' + error);
    if (!map || !pos) return;
    if (!me) me = L.circleMarker([pos.lat, pos.lon], { radius: 8, color: '#fff', fillColor: '#2563eb', fillOpacity: 1, weight: 3 }).addTo(map);
    me.setLatLng([pos.lat, pos.lon]);
    if (added) { line.addLatLng([pos.lat, pos.lon]); map.panTo([pos.lat, pos.lon], { animate: true }); }
    if (activeGuide?.course) {
      const hits = checkControls(activeGuide.course, pos);
      hits.forEach((h) => { toast(`✅ Balise ${h.n} trouvée : ${h.type} (+${h.points} pts)`); navigator.vibrate?.(300); if (noteText(h)) showHistCard(h, `Balise ${h.n} trouvée – à propos de ce lieu`); });
      const met = (activeGuide.course.along || []).filter((h) => !h.met && haversine(pos, h) < 40);
      met.forEach((h) => { h.met = true; h.metAt = Date.now(); navigator.vibrate?.([100, 80, 100]); showHistCard(h, '🏛️ Lieu historique sur votre chemin'); });
      if (hits.length || met.length) go('record');
    }
  };
  const setButtons = () => {
    const st = tracker?.state || 'idle';
    $('#r-start').classList.toggle('hidden', st !== 'idle');
    $('#r-pause').classList.toggle('hidden', st === 'idle');
    $('#r-stop').classList.toggle('hidden', st === 'idle');
    $('#r-pin').classList.toggle('hidden', st === 'idle');
    $('#r-photo').classList.toggle('hidden', st === 'idle');
    $('#r-pause').textContent = st === 'paused' ? '▶ Reprendre' : '⏸ Pause';
  };
  if (tracker) { tracker.onUpdate = onUpdate; }
  setButtons();
  timer = setInterval(upd, 1000); upd();
  cleanup = () => clearInterval(timer);

  $('#r-start').onclick = async () => {
    tracker = new Tracker(onUpdate);
    try { await tracker.start(); setButtons(); toast('Enregistrement démarré'); }
    catch (e) { toast(e.message); tracker = null; }
  };
  $('#r-photo input').onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f || !tracker) return;
    const pos = tracker.last || tracker.points.at(-1);
    try {
      const ph = await addPhoto(f, pos, settings.get().author || 'Moi');
      ph.at = Date.now();
      (tracker.photos ||= []).push(ph);
      if (map && ph.lat != null) L.marker([ph.lat, ph.lon], { icon: photoIcon(ph.thumb) }).addTo(map);
      toast('📷 Photo géolocalisée ajoutée');
    } catch (er) { toast(er.message); }
  };
  $('#r-pin').onclick = async () => {
    const pos = tracker?.last || tracker?.points.at(-1);
    if (!pos) return toast('Position GPS pas encore disponible');
    const r = await iconDialog({ title: 'Marquer cet endroit' });
    if (!r) return;
    const pin = newPin(pos, settings.get().author, r.icon, r.text);
    (tracker.pins ||= []).push(pin);
    if (map) L.marker([pin.lat, pin.lon], { icon: pinIcon(pin.icon) }).bindPopup(pinPopup(pin)).addTo(map);
    toast(`${pin.icon} ajouté`);
  };
  $('#r-pause').onclick = () => { tracker.state === 'paused' ? tracker.resume() : tracker.pause(); setButtons(); };
  $('#r-stop').onclick = async () => {
    const pts = tracker.stop();
    const t = tracker; tracker = null; setButtons();
    if (pts.length < 2) return toast('Trace trop courte, non enregistrée');
    toast('Correction des altitudes (IGN)…');
    try { const z = await elevations(pts); pts.forEach((p, i) => { if (z[i] != null) p.gpsEle = p.ele, p.ele = z[i]; }); } catch {}
    const sp = settings.get().sport;
    const act = {
      kind: 'act', sport: sp, start: t.startTime, points: pts,
      name: `${SPORTS[sp]} du ${new Date(t.startTime).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}`,
      author: settings.get().author, guide: activeGuide?.name, course: activeGuide?.course,
      pins: t.pins || [], messages: [], photos: t.photos || [],
    };
    act.uid = uidOf(act);
    act.stats = computeStats(pts, sp, settings.get().weight);
    act.hrStats = analyzeHR(pts, settings.get(), sp);
    await db.save('act', act);
    activeGuide = null;
    openActivity(act);
  };
}

// ---------------------------------------------------------------- PARCOURS (génération)
let planState = { start: null, results: [] };
function viewPlan(pre) {
  const s = settings.get();
  main.innerHTML = `
  <section class="split">
    <div class="panel form">
      <h2>Proposer un parcours</h2>
      <label>Départ</label>
      <div class="row"><input id="p-q" placeholder="Adresse, lieu… ou touchez la carte" value="${esc(planState.start?.label || '')}" /><button class="btn" id="p-me" title="Ma position">📍</button></div>
      <div id="p-sugg" class="sugg"></div>
      <label>Activité</label>
      <select id="p-sport">${Object.entries(SPORTS).map(([k, v]) => `<option value="${k}" ${k === s.sport ? 'selected' : ''}>${v}</option>`).join('')}</select>
      <label>Distance <b><span id="p-dv">10</span> km</b></label>
      <input type="range" id="p-d" min="2" max="150" step="1" value="${s.sport === 'velo' ? 40 : 10}" />
      <label>Dénivelé positif visé <b><span id="p-ev">150</span> m</b></label>
      <input type="range" id="p-e" min="0" max="2000" step="10" value="150" />
      <div class="hint">0 m = le plus plat possible</div>
      <label>Réseau de chemins</label>
      <select id="p-net">
        <option value="mix">IGN + OpenStreetMap (le plus de sentiers)</option>
        <option value="ign">IGN uniquement (BD TOPO)</option>
        <option value="osm">OpenStreetMap uniquement</option>
      </select>
      <button class="btn primary" id="p-go">Générer 3 propositions</button>
      <button class="btn wide" id="p-draw">✏️ Tracer moi-même sur la photo aérienne</button>
      <div id="p-status" class="small"></div>
      <div id="p-res" class="cards"></div>
    </div>
    <div class="mapcol"><div id="pmap" class="map"></div><div id="p-prof" class="profile-wrap"></div></div>
  </section>`;
  const dv = $('#p-dv'), d = $('#p-d'), ev = $('#p-ev'), e = $('#p-e');
  const sync = () => { dv.textContent = d.value; ev.textContent = e.value; };
  if (pre) { $('#p-sport').value = pre.sport; d.value = Math.max(2, Math.round(pre.km)); e.value = pre.climb; if (pre.note) $('#p-status').textContent = pre.note; }
  d.oninput = e.oninput = sync; sync();
  let map, startMk, layers = L.layerGroup(), profChart;
  const setStart = (p) => {
    planState.start = p; $('#p-q').value = p.label || `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}`;
    if (startMk) startMk.setLatLng([p.lat, p.lon]); else startMk = L.marker([p.lat, p.lon], { draggable: true }).addTo(map).on('dragend', (ev) => { const q = ev.target.getLatLng(); setStart({ lat: q.lat, lon: q.lng }); });
    map.setView([p.lat, p.lon], Math.max(map.getZoom(), 13));
  };
  makeMap($('#pmap')).then((m) => {
    map = m; layers.addTo(map);
    map.on('click', (ev) => setStart({ lat: ev.latlng.lat, lon: ev.latlng.lng }));
    if (planState.start) setStart(planState.start);
    if (planState.results.length) renderResults();
  });
  let qT;
  $('#p-q').oninput = (ev) => {
    clearTimeout(qT);
    const q = ev.target.value.trim(); if (q.length < 3) return ($('#p-sugg').innerHTML = '');
    qT = setTimeout(async () => {
      try {
        const r = await geocode(q);
        $('#p-sugg').innerHTML = r.map((x, i) => `<button data-i="${i}">${esc(x.label)}</button>`).join('');
        $$('#p-sugg button').forEach((b) => (b.onclick = () => { setStart(r[b.dataset.i]); $('#p-sugg').innerHTML = ''; }));
      } catch { /* hors-ligne */ }
    }, 300);
  };
  $('#p-draw').onclick = () => openEditor(planState.start, $('#p-sport').value);
  $('#p-me').onclick = () => locateOnce().then((p) => setStart({ ...p, label: 'Ma position' })).catch((er) => toast(er.message));
  $('#p-go').onclick = async () => {
    if (!planState.start) return toast('Choisissez un point de départ');
    const btn = $('#p-go'); btn.disabled = true;
    const sport = $('#p-sport').value;
    try {
      planState.results = await generateLoops({
        start: planState.start, distance: +d.value * 1000, climb: +e.value, sport,
        routeFn: (w, sp, i) => { const net = $('#p-net').value; return route(w, sp, net === 'mix' ? (i % 2 ? 'osm' : 'ign') : net); },
        eleFn: elevations, count: 3, onProgress: (m) => ($('#p-status').textContent = m),
      });
      planState.results.forEach((r, i) => (r.name = `Boucle ${i + 1} – ${(r.distance / 1000).toFixed(1)} km / +${Math.round(r.up)} m`));
      $('#p-status').textContent = planState.results.length ? '' : 'Aucun parcours trouvé : déplacez le départ près d’un chemin ou d’une route.';
      renderResults();
    } catch (er) { $('#p-status').textContent = 'Erreur : ' + er.message; }
    btn.disabled = false;
  };
  const colors = [accent(), '#2563eb', '#16a34a'];
  function renderResults() {
    layers.clearLayers();
    $('#p-res').innerHTML = planState.results.map((r, i) => `
      <div class="card" data-i="${i}" style="border-left:5px solid ${colors[i]}">
        <b>${SPORT_ICON[r.sport]} ${esc(r.name)}</b>
        <div class="small">${r.network === 'osm' ? '🗺️ chemins OpenStreetMap' : r.network === 'ign' ? '🗺️ chemins IGN' : ''} · Écart distance ${Math.round(((r.distance - d.value * 1000) / (d.value * 1000)) * 100)} % · D− ${Math.round(r.down)} m</div>
        <div class="row wrap">
          <button class="btn sm" data-a="follow">▶ Suivre</button>
          <button class="btn sm" data-a="save">💾 Garder</button>
          <button class="btn sm" data-a="train">🏋️ Exercices</button>
          <button class="btn sm" data-a="3d">🎬 Aperçu 3D</button>
          <button class="btn sm" data-a="share">🔗 Partager</button>
          <button class="btn sm" data-a="gpx">GPX</button>
        </div>
      </div>`).join('');
    planState.results.forEach((r, i) => {
      const pl = L.polyline(ll(r.points), { color: colors[i], weight: i ? 4 : 6, opacity: 0.85 }).addTo(layers);
      pl.on('click', () => select(i));
    });
    if (planState.results.length) { map.fitBounds(L.latLngBounds(planState.results.flatMap((r) => ll(r.points))).pad(0.05)); select(0); }
    $$('#p-res .card').forEach((c) => {
      const r = planState.results[c.dataset.i];
      c.onclick = (ev) => { if (!ev.target.dataset.a) select(+c.dataset.i); };
      $$('button', c).forEach((b) => (b.onclick = () => routeAction(b.dataset.a, { ...r, kind: 'rte', author: settings.get().author })));
    });
  }
  function select(i) {
    $$('#p-res .card').forEach((c) => c.classList.toggle('sel', +c.dataset.i === i));
    const r = planState.results[i];
    profChart?.destroy();
    profChart = mountProfile($('#p-prof'), r.points, { compact: true, sport: r.sport, onHover: (p) => hoverDot(map, p) });
  }
  cleanup = () => profChart?.destroy();
}

async function routeAction(a, item) {
  if (a === 'follow') { activeGuide = item; go('record'); }
  if (a === 'save') { await db.save('rte', { ...item, created: Date.now() }); toast('Parcours enregistré dans « Activités »'); }
  if (a === 'train') showTraining(item);
  if (a === '3d') openReplay(item);
  if (a === 'share') shareItem(item);
  if (a === 'gpx') download(slug(item.name) + '.gpx', toGPX(item));
}
const slug = (s) => String(s || 'trace').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase();

/** Point de la carte synchronisé avec le survol du profil */
function hoverDot(map, p) {
  if (!map) return;
  map._hoverDot ||= L.circleMarker([0, 0], { radius: 8, color: '#fff', weight: 3, fillColor: '#111', fillOpacity: 1, interactive: false });
  if (!p || p.lat == null) { map._hoverDot.remove(); return; }
  map._hoverDot.setLatLng([p.lat, p.lon]).addTo(map);
}

function profileChart(canvas, pts, withSpeed = null, hrSeries = null) {
  const cum = cumulative(pts);
  const step = Math.max(1, Math.floor(pts.length / 400));
  const idx = pts.map((_, i) => i).filter((i) => i % step === 0);
  const ds = [{ label: 'Altitude (m)', data: idx.map((i) => ({ x: cum[i] / 1000, y: pts[i].ele })), fill: true, borderColor: accent(), backgroundColor: accent() + '26', pointRadius: 0, tension: 0.2, yAxisID: 'y' }];
  if (withSpeed) ds.push({ label: 'Vitesse (km/h)', data: idx.map((i) => ({ x: cum[i] / 1000, y: withSpeed[i] * 3.6 })), borderColor: '#2563eb', pointRadius: 0, borderWidth: 1.2, tension: 0.3, yAxisID: 'y2' });
  if (hrSeries) ds.push({ label: 'FC (bpm)', data: idx.map((i) => ({ x: cum[i] / 1000, y: hrSeries[i] })), borderColor: '#dc2626', pointRadius: 0, borderWidth: 1.2, tension: 0.3, yAxisID: 'y3', spanGaps: true });
  return chart(canvas, {
    type: 'line', data: { datasets: ds },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: 'index', intersect: false },
      scales: { x: { type: 'linear', title: { display: true, text: 'km' } }, y: { title: { display: true, text: 'm' } }, ...(withSpeed ? { y2: { position: 'right', grid: { display: false }, title: { display: true, text: 'km/h' } } } : {}), ...(hrSeries ? { y3: { position: 'right', grid: { display: false }, title: { display: true, text: 'bpm' } } } : {}) },
      plugins: { legend: { display: !!(withSpeed || hrSeries) } },
    },
  });
}

// ---------------------------------------------------------------- TRACÉ MANUEL (chemins vus sur la photo)
async function openEditor(start, sport = settings.get().sport) {
  const s = settings.get();
  const sh = openSheet(`
    <div class="editor">
      <h2>✏️ Tracer un parcours</h2>
      <p class="small">Touchez la carte point par point le long du chemin. <b>Collé au chemin</b> suit le réseau IGN/OpenStreetMap ; <b>Tracé libre</b> relie en ligne droite pour suivre un sentier visible sur la photo mais absent des cartes (rapprochez les points dans les virages).</p>
      <div class="row wrap tools">
        <button class="chip on" data-m="snap">🧲 Collé au chemin</button>
        <button class="chip" data-m="free">✍️ Tracé libre</button>
        <select id="e-net" class="inline"><option value="osm">réseau OpenStreetMap</option><option value="ign">réseau IGN</option></select>
        <button class="btn sm" id="e-undo">↶ Annuler</button>
        <button class="btn sm" id="e-loop">⟲ Boucler</button>
        <button class="btn sm" id="e-clear">🗑 Effacer</button>
      </div>
      <div id="emap" class="map editmap"></div>
      <div class="row between wrap"><b id="e-info">0 km</b><span class="small" id="e-status"></span></div>
      <div class="row wrap"><input id="e-name" placeholder="Nom du parcours" value="Mon parcours tracé" /><button class="btn primary" id="e-save">💾 Enregistrer</button></div>
    </div>`);
  sh.querySelector('.sheet-inner').classList.add('full');
  const m = await makeMap($('#emap', sh), { zoom: 16, center: start ? [start.lat, start.lon] : undefined });
  // fond photo par défaut : Google Satellite si clé, sinon photo IGN
  m.eachLayer((l) => l instanceof L.TileLayer && m.removeLayer(l));
  let photo = null;
  if (s.googleKey) { try { photo = L.tileLayer(await googleSatelliteUrl(), { maxZoom: 21, attribution: 'Google' }); } catch {} }
  (photo || L.tileLayer(BASEMAPS.ortho.url, { maxZoom: 20, maxNativeZoom: 19, attribution: BASEMAPS.ortho.attr })).addTo(m);
  L.tileLayer(OVERLAYS.relief.url, { opacity: 0.15, maxNativeZoom: 17, maxZoom: 21 }).addTo(m);
  if (!start) locateOnce().then((p) => m.setView([p.lat, p.lon], 16)).catch(() => m.setView([46.6, 2.4], 6));

  let mode = 'snap';
  const wps = []; // [{lat,lon}]
  const segs = []; // segment i relie wps[i] → wps[i+1] : {mode, pts}
  const lineSnap = L.layerGroup().addTo(m);
  const marks = L.layerGroup().addTo(m);
  const all = () => (segs.length ? segs.flatMap((sg, i) => (i ? sg.pts.slice(1) : sg.pts)) : wps.slice());
  const redraw = () => {
    lineSnap.clearLayers(); marks.clearLayers();
    segs.forEach((sg) => L.polyline(ll(sg.pts), { color: sg.mode === 'free' ? '#facc15' : accent(), weight: 5, dashArray: sg.mode === 'free' ? '8 6' : null }).addTo(lineSnap));
    wps.forEach((p, i) => L.circleMarker([p.lat, p.lon], { radius: i ? 5 : 8, color: '#fff', weight: 2, fillColor: i ? '#111' : '#16a34a', fillOpacity: 1 }).addTo(marks));
    const pts = all();
    $('#e-info', sh).textContent = `${fmt.km(totalDistance(pts))} · ${wps.length} points · ${segs.filter((x) => x.mode === 'free').length} tronçons libres`;
  };
  const addSeg = async (a, b) => {
    let pts = [a, b], used = mode;
    if (mode === 'snap') {
      try { pts = await route([a, b], sport, $('#e-net', sh).value); }
      catch { used = 'free'; $('#e-status', sh).textContent = 'Pas de chemin trouvé : tronçon tracé en ligne droite.'; }
    }
    segs.push({ mode: used, pts });
  };
  m.on('click', async (e) => {
    const p = { lat: e.latlng.lat, lon: e.latlng.lng };
    wps.push(p);
    if (wps.length > 1) { $('#e-status', sh).textContent = mode === 'snap' ? 'Calcul…' : ''; await addSeg(wps.at(-2), p); if ($('#e-status', sh).textContent === 'Calcul…') $('#e-status', sh).textContent = ''; }
    redraw();
  });
  $$('.tools .chip', sh).forEach((b) => (b.onclick = () => { mode = b.dataset.m; $$('.tools .chip', sh).forEach((c) => c.classList.toggle('on', c === b)); }));
  $('#e-undo', sh).onclick = () => { wps.pop(); if (segs.length >= wps.length && segs.length) segs.pop(); redraw(); };
  $('#e-clear', sh).onclick = () => { wps.length = 0; segs.length = 0; redraw(); };
  $('#e-loop', sh).onclick = async () => { if (wps.length < 2) return; const a = wps.at(-1); wps.push(wps[0]); await addSeg(a, wps[0]); redraw(); };
  $('#e-save', sh).onclick = async () => {
    const raw = all();
    if (raw.length < 2) return toast('Ajoutez au moins deux points');
    $('#e-status', sh).textContent = 'Calcul du dénivelé (IGN)…';
    const d = totalDistance(raw);
    const pts = resample(raw, Math.max(10, d / 600)).map(({ lat, lon }) => ({ lat, lon }));
    const z = smooth(await elevations(pts).catch(() => pts.map(() => null)), 3);
    pts.forEach((p, i) => (p.ele = z[i]));
    const g = elevationGain(z, 2);
    const item = { kind: 'rte', sport, name: $('#e-name', sh).value || 'Parcours tracé', points: pts, created: Date.now(), distance: d, up: g.up, down: g.down, author: settings.get().author, drawn: true, messages: [], pins: [] };
    item.uid = uidOf(item);
    await db.save('rte', item);
    toast('Parcours enregistré');
    openActivity(item);
  };
  redraw();
}

// ---------------------------------------------------------------- PROGRAMME HEBDOMADAIRE
function hrLine(d) {
  const s = settings.get();
  const zones = (d.struct || []).flatMap((b) => (b.kind === 'repeat' ? [b.work.zone] : [b.zone])).filter((z, i, arr) => z && z !== 'rec' && arr.indexOf(z) === i);
  const t = zones.map((z) => { const h = hrTarget(z, s); return h ? `${{ ef: 'endurance', mf: 'endurance', z2: 'endurance', seuil: 'seuil', vma: 'VMA', vo2: 'VO2', ss: 'sweet spot', spec: 'allure', cote: 'côtes', force: 'force', mr: 'soutenu', z3: 'tempo' }[z] || z} ${h.lo}–${h.hi}` : ''; }).filter(Boolean);
  return t.length ? `<div class="small hrline">❤️ ${t.join(' · ')} bpm${hrProfile(s).estimated ? ' (FC max estimée)' : ''}</div>` : '';
}
function viewProgram() {
  const s = settings.get();
  const pr = { sport: s.sport, level: s.level, goal: 'forme', hours: 3, days: 3, week: 1, ...(s.program || {}) };
  const save = (patch) => { Object.assign(pr, patch); settings.set({ program: { ...pr } }); };
  const done = (() => { try { return JSON.parse(localStorage.getItem('percors.done') || '{}'); } catch { return {}; } })();
  main.innerHTML = `<section class="split">
    <div class="panel form">
      <h2>Mon programme</h2>
      <details class="params" ${s.program ? '' : 'open'}><summary id="g-sumline">Paramètres</summary>
      <label>Sport</label><select id="g-sport">${Object.entries(SPORTS).map(([k, v]) => `<option value="${k}" ${k === pr.sport ? 'selected' : ''}>${v}</option>`).join('')}</select>
      <label>Objectif</label><select id="g-goal"></select>
      <label>Niveau</label><select id="g-level">${Object.entries(LEVELS).map(([k, v]) => `<option value="${k}" ${k === pr.level ? 'selected' : ''}>${v}</option>`).join('')}</select>
      <label>Temps disponible par semaine <b id="g-hv"></b></label><input type="range" id="g-h" min="1" max="15" step="0.5" value="${pr.hours}" />
      <label>Séances par semaine <b id="g-dv"></b></label><input type="range" id="g-d" min="2" max="7" step="1" value="${pr.days}" />
      <div class="grid2"><div id="g-vmab"><label>VMA (km/h)</label><input type="number" step="0.5" id="g-vma" value="${s.vma}" /></div><div id="g-ftpb"><label>FTP (W)</label><input type="number" id="g-ftp" value="${s.ftp}" /></div></div>
      <button class="btn wide" id="g-est">🔎 Estimer depuis mes activités</button>
      <div id="g-estr" class="small"></div>
      </details>
      <p class="small">Principes : environ 80 % du temps en endurance facile, une sortie longue par semaine, 1 séance de qualité (débutant) ou 2 (régulier, expert), bloc de 4 semaines dont la dernière allégée.</p>
    </div>
    <div class="program panel"><div id="g-adapt"></div><div class="tabs" id="g-weeks"></div><div id="g-sum" class="gsum"></div><div id="g-days" class="cards"></div></div>
  </section>`;
  let adapt = { factor: 1, notes: [] };
  db.list('act').then((acts) => {
    adapt = adaptation(acts, settings.get(), pr.sport);
    $('#g-adapt').innerHTML = adapt.notes.length ? `<div class="adapt"><b>🔄 Ajusté d’après vos dernières sorties${adapt.factor !== 1 ? ` (volume ×${adapt.factor})` : ''}</b><ul>${adapt.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul></div>` : '';
    render();
  });
  const fillGoals = () => { const g = GOALS[pr.sport]; if (!g[pr.goal]) pr.goal = 'forme'; $('#g-goal').innerHTML = Object.entries(g).map(([k, v]) => `<option value="${k}" ${k === pr.goal ? 'selected' : ''}>${v}</option>`).join(''); $('#g-vmab').classList.toggle('hidden', pr.sport !== 'course'); $('#g-ftpb').classList.toggle('hidden', pr.sport !== 'velo'); };
  const render = () => {
    $('#g-hv').textContent = `${pr.hours} h`.replace('.5 h', ' h 30'); $('#g-dv').textContent = pr.days;
    $('#g-sumline').innerHTML = `<b>${SPORTS[pr.sport]}</b> · ${esc(GOALS[pr.sport][pr.goal] || '')} · ${LEVELS[pr.level]} · ${pr.hours} h · ${pr.days} séances <span class="edit">modifier</span>`;
    const st = settings.get();
    const block = buildBlock({ ...pr, vma: st.vma, ftp: st.ftp, factor: adapt.factor });
    $('#g-weeks').innerHTML = block.map((w) => `<button class="chip ${w.week === pr.week ? 'on' : ''}" data-w="${w.week}">S${w.week}${w.week === 4 ? ' · allégée' : ''}</button>`).join('');
    $$('#g-weeks .chip').forEach((b) => (b.onclick = () => { save({ week: +b.dataset.w }); render(); }));
    const w = block[pr.week - 1];
    $('#g-sum').innerHTML = `<b>${w.label}</b><div class="stats3"><span>⏱ ${Math.floor(w.minutes / 60)} h ${String(w.minutes % 60).padStart(2, '0')}</span><span>≈ ${w.km} km</span><span>${w.quality} séance${w.quality > 1 ? 's' : ''} de qualité</span><span>≈ ${w.easyPct} % facile</span></div>
      <div class="weekbar">${w.days.map((d) => `<i title="${d.day}" class="${d.rest ? 'rest' : d.type}" style="flex:${d.rest ? 12 : d.minutes}"></i>`).join('')}</div>`;
    $('#g-days').innerHTML = w.days.map((d, i) => d.rest ? `<div class="card rest"><b>${d.day}</b> <span class="small">· repos ou mobilité / renforcement 15 min</span></div>` : `
      <div class="card sess ${d.type}">
        <div class="row between"><b>${d.day} · ${esc(d.title)}</b><label class="check"><input type="checkbox" data-k="${pr.sport}-${pr.goal}-${pr.week}-${i}" ${done[`${pr.sport}-${pr.goal}-${pr.week}-${i}`] ? 'checked' : ''}/> fait</label></div>
        <div class="small">${{ qualite: '⚡ Qualité', longue: '🛤 Sortie longue', endurance: '🌿 Endurance' }[d.type]} · ${esc(d.focus)} · ${d.minutes} min · ≈ ${d.km} km${d.hills ? ' · ⛰ vallonné' : ''}</div>
        <ul>${d.steps.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
        ${hrLine(d)}
        <div class="row wrap"><button class="btn sm" data-route="${i}">🧭 Trouver un parcours</button><button class="btn sm" data-fit="${i}">⌚ Envoyer à la montre (.fit)</button></div>
      </div>`).join('');
    $$('#g-days [data-fit]').forEach((b) => (b.onclick = () => {
      const d = w.days[+b.dataset.fit];
      const bytes = workoutFIT(d, pr.sport, settings.get());
      const name = slug(`${d.day}-${d.title}`) + '.fit';
      const blob = new Blob([bytes], { type: 'application/vnd.ant.fit' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
      const file = new File([blob], name, { type: 'application/octet-stream' });
      if (navigator.canShare?.({ files: [file] })) shareNative({ title: d.title, url: location.href, file });
      toast('Séance exportée : copiez-la dans GARMIN/NewFiles (USB) ou importez-la dans l’app de votre montre');
    }));
    $$('#g-days input[type=checkbox]').forEach((c) => (c.onchange = () => { done[c.dataset.k] = c.checked; try { localStorage.setItem('percors.done', JSON.stringify(done)); } catch {} }));
    $$('#g-days [data-route]').forEach((b) => (b.onclick = () => {
      const d = w.days[+b.dataset.route];
      const km = d.type === 'qualite' ? Math.max(3, d.km * 0.9) : d.km;
      const climb = Math.round(km * (d.hills ? (pr.sport === 'velo' ? 15 : 30) : pr.sport === 'velo' ? 5 : 8) / 10) * 10;
      go('plan', { sport: pr.sport, km, climb, note: `Séance « ${d.title} » : ${Math.round(km)} km${d.hills ? ', parcours vallonné' : ''}. Choisissez le départ puis générez.` });
    }));
  };
  fillGoals(); render();
  $('#g-sport').onchange = (e) => { save({ sport: e.target.value }); fillGoals(); render(); };
  $('#g-goal').onchange = (e) => { save({ goal: e.target.value }); render(); };
  $('#g-level').onchange = (e) => { save({ level: e.target.value }); settings.set({ level: e.target.value }); render(); };
  $('#g-h').oninput = (e) => { save({ hours: +e.target.value }); render(); };
  $('#g-d').oninput = (e) => { save({ days: +e.target.value }); render(); };
  $('#g-vma').onchange = (e) => { settings.set({ vma: +e.target.value }); render(); };
  $('#g-ftp').onchange = (e) => { settings.set({ ftp: +e.target.value }); render(); };
  $('#g-est').onclick = async () => {
    const est = estimateFromHistory(await db.list('act'), pr.sport);
    if (!est) return ($('#g-estr').textContent = 'Pas assez de sorties de ce sport sur les 4 dernières semaines.');
    save({ hours: est.hours, days: est.days, level: est.level });
    if (est.vma) settings.set({ vma: est.vma });
    $('#g-estr').textContent = `D’après ${est.count} sorties en 4 semaines : ${est.hours} h/semaine, ${est.days} séances, niveau ${LEVELS[est.level].toLowerCase()}${est.kmWeek ? `, ${est.kmWeek} km/semaine` : ''}${est.vma ? `, VMA estimée ≥ ${est.vma} km/h` : ''}. Ajustez si besoin.`;
    $('#g-h').value = est.hours; $('#g-d').value = est.days; $('#g-level').value = est.level; if (est.vma) $('#g-vma').value = est.vma;
    render();
  };
}

// ---------------------------------------------------------------- EXERCICES
function showTraining(item) {
  const s = settings.get();
  const sport = item.sport || s.sport;
  const render = (level) => {
    const list = suggestSessions(item.points, sport, level, s);
    $('#t-list').innerHTML = list.map((x) => `
      <div class="card ${x.fit < 0.5 ? 'dim' : ''}">
        <div class="row between"><b>${esc(x.name)}</b><span class="badge">${x.fit >= 1 ? 'idéal ici' : x.fit >= 0.5 ? 'possible' : 'peu adapté'}</span></div>
        <div class="small">🎯 ${esc(x.goal)}</div>
        <ol>${x.steps.map((st) => `<li>${esc(st.label)} ${st.dose ? `<i>${esc(st.dose)}</i>` : ''} ${st.zone ? `<span class="zone">${esc(st.zone)}</span>` : ''}</li>`).join('')}</ol>
        <div class="small">📍 ${esc(x.where)}</div>
        ${x.tip ? `<div class="small tip">💡 ${esc(x.tip)}</div>` : ''}
      </div>`).join('');
  };
  openSheet(`
    <h2>🏋️ Exercices adaptés – ${SPORTS[sport]}</h2>
    <div class="row">${Object.entries(LEVELS).map(([k, v]) => `<button class="chip ${k === s.level ? 'on' : ''}" data-l="${k}">${v}</button>`).join('')}</div>
    <p class="small">${weeklyPlanHint(sport, s.level)} ${sport === 'course' ? `Allures calculées pour une VMA de ${s.vma} km/h.` : sport === 'velo' ? `Puissances pour une FTP de ${s.ftp} W.` : ''} Réglez-les dans Réglages.</p>
    <div id="t-list" class="cards"></div>`);
  $$('.sheet .chip').forEach((b) => (b.onclick = () => { $$('.sheet .chip').forEach((c) => c.classList.toggle('on', c === b)); settings.set({ level: b.dataset.l }); render(b.dataset.l); }));
  render(s.level);
}

// ---------------------------------------------------------------- ACTIVITÉS
async function viewFeed() {
  main.innerHTML = `<section class="feed panel">
    <div class="row between wrap"><h2>Mes activités</h2>
      <div class="row"><label class="btn sm">⌚ Importer montre / GPX<input type="file" id="f-gpx" accept=".fit,.tcx,.gpx,.percors,.json" hidden multiple></label></div></div>
    <div class="weekchart"><canvas id="f-week"></canvas></div>
    <div class="tabs"><button class="chip on" data-k="act">Activités</button><button class="chip" data-k="rte">Parcours gardés</button><button class="chip" data-k="shr">Reçus d’amis</button></div>
    <div id="f-list" class="cards"></div></section>`;
  const acts = await db.list('act');
  const wk = weeklySummary(acts);
  if (wk.length) chart($('#f-week'), { type: 'bar', data: { labels: wk.map((w) => 'sem. du ' + new Date(w.week + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })), datasets: [{ label: 'km / semaine', data: wk.map((w) => +(w.distance / 1000).toFixed(1)), backgroundColor: accent(), maxBarThickness: 48, borderRadius: 6 }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, title: { display: true, text: 'Kilomètres par semaine' } }, scales: { y: { beginAtZero: true } } } });
  else $('.weekchart').remove();
  const show = async (k) => {
    $$('.tabs .chip').forEach((c) => c.classList.toggle('on', c.dataset.k === k));
    const items = k === 'act' ? acts : await db.list(k);
    $('#f-list').innerHTML = items.length ? items.map((a) => {
      const st = a.stats || { distance: totalDistance(a.points) };
      const upv = st.up ?? a.up;
      return `<div class="card act" data-id="${a.id}">
        ${routeThumb(a.points)}
        <div class="act-body">
          <div class="act-head"><span class="avatar">${SPORT_ICON[a.sport] || '•'}</span><div><b>${esc(a.name)}</b><small>${new Date(a.start || a.created).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}${a.author && k === 'shr' ? ` · par ${esc(a.author)}` : ''}</small></div></div>
          <div class="kpis"><span><small>Distance</small><b>${fmt.km(st.distance)}</b></span>${st.moving ? `<span><small>Temps</small><b>${fmt.dur(st.moving)}</b></span>` : ''}${upv != null ? `<span><small>D+</small><b>${Math.round(upv)} m</b></span>` : ''}${a.hrStats ? `<span><small>FC moy.</small><b>${a.hrStats.avg}</b></span>` : ''}</div>
          ${socialLine(a)}
        </div>
      </div>`;
    }).join('') : `<p class="small">${k === 'shr' ? 'Les traces ouvertes depuis un lien d’ami apparaîtront ici.' : 'Rien pour l’instant.'}</p>`;
    $$('#f-list .card').forEach((c) => (c.onclick = async () => openActivity(await db.get(c.dataset.id))));
  };
  $$('.tabs .chip').forEach((c) => (c.onclick = () => show(c.dataset.k)));
  show('act');
  $('#f-gpx').onchange = async (ev) => {
    for (const f of ev.target.files) {
      if (/\.(percors|traceo|json)$/i.test(f.name)) {
        try {
          const it = await importBundle(await f.text());
          const local = await findByUid(it.uid || uidOf(it));
          if (local) { mergeSocial(local, it); await db.save(local.kind, local); }
          else await db.save('shr', { ...it, kind: 'shr', shared: true });
        } catch (er) { toast(er.message); }
        continue;
      }
      let g;
      try {
        if (/\.fit$/i.test(f.name)) g = importFIT(await f.arrayBuffer());
        else if (/\.tcx$/i.test(f.name)) g = importTCX(await f.text());
        else g = fromGPX(await f.text());
      } catch (er) { toast(`${f.name} : ${er.message}`); continue; }
      if (g.indoor) { toast(`${f.name} : activité sans GPS (tapis / home-trainer) non importée sur la carte`); continue; }
      if (g.points.length < 2) continue;
      const hasTime = g.points.every((p) => p.time);
      if (g.points.some((p) => p.ele == null)) { const z = await elevations(g.points).catch(() => []); g.points.forEach((p, i) => (p.ele ??= z[i])); }
      const item = { ...g, kind: hasTime ? 'act' : 'rte', start: g.points[0].time || Date.now(), created: Date.now() };
      if (hasTime) { item.stats = computeStats(g.points, g.sport, settings.get().weight); item.hrStats = analyzeHR(g.points, settings.get(), g.sport); }
      else Object.assign(item, { distance: totalDistance(g.points), ...elevationGain(g.points.map((p) => p.ele)) });
      await db.save(item.kind, item);
    }
    toast('Import terminé'); go('feed');
  };
}

function hrAdvice(h, a) {
  const tips = [];
  const hard = (h.inZone[4] + h.inZone[5]) / h.total, easy = (h.inZone[0] + h.inZone[1] + h.inZone[2]) / h.total;
  if (easy > 0.8) tips.push('Sortie majoritairement en endurance : idéal pour construire la base.');
  else if (hard > 0.4) tips.push('Sortie intense (plus de 40 % en zones 4–5) : prévoyez 1 à 2 jours faciles ensuite.');
  if (h.drift != null && (a.stats?.moving || 0) > 2400) tips.push(h.drift > 7 ? `Dérive cardiaque de ${h.drift} % : à cette allure l’endurance lâche en fin de sortie ; ralentissez les sorties longues et hydratez-vous.` : h.drift < 3 ? `Dérive de ${h.drift} % : excellente stabilité aérobie, vous pouvez allonger la sortie longue.` : `Dérive de ${h.drift} % : correcte.`);
  if (hrProfile(settings.get()).estimated) tips.push('Zones calculées avec une FC max estimée : renseignez âge, FC max et FC de repos dans Réglages.');
  return tips.join(' ');
}

/** Vignette SVG du tracé (cartes d'activité) */
function routeThumb(pts, w = 120, h = 90) {
  if (!pts?.length) return '';
  const step = Math.max(1, Math.floor(pts.length / 120));
  const sp = pts.filter((_, i) => i % step === 0);
  const k = Math.cos((sp[0].lat * Math.PI) / 180);
  const xs = sp.map((p) => p.lon * k), ys = sp.map((p) => -p.lat);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const sc = Math.min((w - 16) / (x1 - x0 || 1e-9), (h - 16) / (y1 - y0 || 1e-9));
  const ox = (w - (x1 - x0) * sc) / 2, oy = (h - (y1 - y0) * sc) / 2;
  const d = sp.map((p, i) => `${i ? 'L' : 'M'}${((xs[i] - x0) * sc + ox).toFixed(1)} ${((ys[i] - y0) * sc + oy).toFixed(1)}`).join('');
  return `<svg class="thumb" viewBox="0 0 ${w} ${h}" aria-hidden="true"><path d="${d}" fill="none" stroke="var(--or)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}

function socialLine(a) {
  const ms = visible(a.messages), ps = visible(a.pins), ph = visible(a.photos);
  if (!ms.length && !ps.length && !ph.length) return '';
  const last = ms.at(-1);
  return `<div class="social small">${ph.length ? `<span class="thumbs">${ph.slice(0, 4).map((x) => `<img src="${x.thumb}" alt="">`).join('')}</span> 📷 ${ph.length} ` : ''}${ms.length ? `💬 ${ms.length}` : ''} ${ps.length ? `📍 ${ps.length} ${ps.slice(0, 6).map((x) => x.icon).join('')}` : ''}${last ? ` · <i>${esc(last.author)} : ${last.icon} ${esc(last.text.slice(0, 60))}</i>` : ''}</div>`;
}

/** Enregistre l'élément ; une trace reçue par lien est rangée dans « Reçus d'amis » au premier message */
async function persist(a) {
  a.uid ||= uidOf(a);
  if (!a.id) a.kind = a.kind === 'act' || a.kind === 'rte' ? (a.shared ? 'shr' : a.kind) : a.kind || 'shr';
  await db.save(a.kind, a);
}

async function findByUid(uid) {
  for (const k of ['act', 'rte', 'shr']) { const f = (await db.list(k)).find((x) => (x.uid || uidOf(x)) === uid); if (f) return f; }
  return null;
}

async function lightbox(a, x, refresh) {
  const url = await photoURL(x.id);
  const d = document.createElement('div');
  d.className = 'dlg lightbox';
  const own = (x.author || 'Moi') === (settings.get().author || 'Moi');
  d.innerHTML = `<div class="lb-in"><img src="${url || x.thumb}" alt="">
    <div class="row between wrap"><span class="small">📷 ${esc(x.author || '')} · ${new Date(x.at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}${x.lat != null ? ` · km ${kmOf(a.points, x).toFixed(1)} · ${x.lat.toFixed(5)}, ${x.lon.toFixed(5)}` : ''}</span>
    <span class="row">${own ? '<button class="btn sm danger" id="lb-del">Supprimer</button>' : ''}<button class="btn sm" id="lb-x">Fermer</button></span></div>
    <input id="lb-cap" placeholder="Légende…" value="${esc(x.caption || '')}" ${own ? '' : 'readonly'} /></div>`;
  document.body.appendChild(d);
  const close = async () => { if (own && $('#lb-cap', d).value !== (x.caption || '')) { x.caption = $('#lb-cap', d).value; await persist(a); } d.remove(); if (url) URL.revokeObjectURL(url); refresh?.(); };
  $('#lb-x', d).onclick = close;
  d.onclick = (e) => e.target === d && close();
  $('#lb-del', d)?.addEventListener('click', async () => { x.del = true; await deletePhoto(x.id); await persist(a); d.remove(); refresh?.(); });
}

function openActivity(a) {
  go('feed');
  const s = settings.get();
  const isAct = a.points[0]?.time && a.points.at(-1).time > a.points[0].time;
  const st = isAct ? a.stats || computeStats(a.points, a.sport, s.weight) : null;
  const dist = st?.distance ?? totalDistance(a.points);
  const g = elevationGain(smooth(a.points.map((p) => p.ele), 5), 3);
  const cell = (l, v) => `<div><small>${l}</small><b>${v}</b></div>`;
  const hrs = a.points.some((p) => p.hr) ? (a.hrStats = analyzeHR(a.points, s, a.sport)) : null;
  if (hrs && a.id) db.save(a.kind, a);
  const sh = openSheet(`
    <h2>${SPORT_ICON[a.sport] || ''} <span contenteditable="${!a.shared}" id="a-name">${esc(a.name)}</span></h2>
    ${a.author ? `<div class="small">par ${esc(a.author)}${a.guide ? ' · parcours suivi : ' + esc(a.guide) : ''}</div>` : ''}
    <div class="row between maptools"><span class="small" id="a-pinhint"></span><div class="row"><label class="btn sm">📷 Ajouter des photos<input type="file" id="a-addph" accept="image/*" multiple hidden></label><button class="btn sm" id="a-addpin">📍 Ajouter une icône</button></div></div>
    <div id="amap" class="map mid"></div>
    <div id="a-gallery" class="gallery"></div>
    <div class="grid stats">
      ${cell('Distance', fmt.km(dist))}
      ${st ? cell('Temps en mouvement', fmt.dur(st.moving)) + cell('Temps total', fmt.dur(st.elapsed)) : ''}
      ${st ? (a.sport === 'velo' ? cell('Vitesse moy.', fmt.speed(st.avgSpeed)) : cell('Allure moy.', fmt.pace(st.pace))) : ''}
      ${st ? cell('Vitesse max', fmt.speed(st.maxSpeed)) : ''}
      ${cell('D+ / D−', `+${Math.round(st?.up ?? g.up)} / −${Math.round(st?.down ?? g.down)} m`)}
      ${st?.eleMin != null ? cell('Alt. min / max', `${Math.round(st.eleMin)} / ${Math.round(st.eleMax)} m`) : ''}
      ${st ? cell('Calories (estim.)', Math.round(st.kcal) + ' kcal') : ''}
      ${a.course ? cell('Orientation', `${a.course.controls.filter((c) => c.found).length}/${a.course.controls.length} · ${score(a.course)} pts`) : ''}
    </div>
    <div class="row wrap actions">
      <button class="btn primary" data-a="3d">🎬 Rejouer en 3D</button>
      <button class="btn" data-a="train">🏋️ Exercices sur ce parcours</button>
      <button class="btn" data-a="follow">▶ Refaire ce parcours</button>
      <button class="btn" data-a="share">🔗 Partager</button>
      <button class="btn" data-a="gpx">⬇ GPX</button>
      ${a.shared && !a.id ? '<button class="btn primary" data-a="keep">💾 Enregistrer chez moi</button>' : ''}
    </div>
    ${a.course && [...a.course.controls.filter((c) => c.found), ...(a.course.along || []).filter((h) => h.met)].some((p) => noteText(p)) ? `<h3>📜 Lieux historiques rencontrés</h3><div class="histlist">${[...a.course.controls.filter((c) => c.found), ...(a.course.along || []).filter((h) => h.met)].filter((p) => noteText(p)).map((p) => `<details class="hist" open><summary>${p.icon} ${esc(p.name || p.type)}${p.n ? ` · balise ${p.n}` : ''}</summary>${histHTML(p)}</details>`).join('')}</div>` : ''}
    ${a.course?.along?.length && !a.course.along.some((h) => h.met) && !a.start ? `<h3>🏛️ Lieux historiques du circuit</h3><div class="histlist">${a.course.along.map((h) => `<details class="hist"><summary>${h.icon} ${esc(h.name || h.type)}</summary>${histHTML(h)}</details>`).join('')}</div>` : ''}
    <h3>💬 Messages</h3>
    <div id="a-thread" class="thread"></div>
    <div class="composer">
      <div class="row"><button class="btn sm" id="c-icobtn" title="Choisir une icône">😀</button><textarea id="c-txt" rows="2" maxlength="1000" placeholder="Écrire un message, une impression, un conseil…"></textarea><button class="btn primary" id="c-send">Envoyer</button></div>
      <div id="c-icons" class="hidden">${iconGrid()}</div>
      <div class="row wrap quick">${['💪 Bien joué !', '🔥 Quelle forme', '👏 Bravo', '😅 Ça piquait', '📸 Superbe coin', '🏃 On la refait ensemble ?'].map((q) => `<button class="chip" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>
      <p class="small">Messages et icônes sont envoyés avec le lien « 🔗 Partager ». Quand votre ami répond et vous renvoie son lien, les fils se fusionnent.</p>
    </div>
    ${hrs ? `<h3>❤️ Cardio${hrs.power ? ' & puissance' : ''}</h3>
      <div class="grid stats">${cell('FC moyenne', hrs.avg + ' bpm')}${cell('FC max', hrs.max + ' bpm')}${cell('Charge (TRIMP)', hrs.trimp)}${hrs.drift != null ? cell('Dérive cardiaque', (hrs.drift > 0 ? '+' : '') + hrs.drift + ' %') : ''}${hrs.cadence ? cell('Cadence moy.', hrs.cadence + (a.sport === 'velo' ? ' tr/min' : ' pas/min')) : ''}${hrs.power ? cell('Puissance moy.', hrs.power + ' W') : ''}</div>
      <div class="bars zones">${hrs.zones.map((z, i) => { const t = hrs.inZone[i + 1] + (i === 0 ? hrs.inZone[0] : 0); return `<div><span>${z.name}<br><small>${z.lo}–${z.hi} bpm</small></span><i class="z${i + 1}" style="width:${(t / hrs.total) * 100}%"></i><b>${Math.round((t / hrs.total) * 100)} %</b></div>`; }).join('')}</div>
      <p class="small">${hrAdvice(hrs, a)}</p>` : ''}
    <h3>Profil altimétrique</h3><div id="a-prof"></div>
    ${st ? `<h3>Répartition du terrain</h3><div class="bars">${Object.entries(st.grades).map(([k, v]) => `<div><span>${{ descente: '↘ Descente', plat: '→ Plat', montee: '↗ Montée', raide: '⛰ Raide (>8 %)' }[k]}</span><i style="width:${(v / st.distance) * 100}%"></i><b>${((v / st.distance) * 100).toFixed(0)} %</b></div>`).join('')}</div>` : ''}
    ${st?.splits.length ? `<h3>Temps intermédiaires</h3><table class="splits"><tr><th>km</th><th>${a.sport === 'velo' ? 'Vitesse' : 'Allure'}</th><th>D+</th><th>D−</th></tr>${st.splits.map((x) => `<tr><td>${x.km}</td><td>${a.sport === 'velo' ? fmt.speed(x.dist / x.time) : fmt.pace(x.pace)}</td><td>${Math.round(x.up)}</td><td>${Math.round(x.down)}</td></tr>`).join('')}</table>` : ''}
    ${a.id ? '<div class="danger-zone actions"><button class="btn ghost-danger" data-a="del">Supprimer cette activité</button></div>' : ''}
    ${st && Object.keys(st.best).length ? `<h3>Meilleurs efforts</h3><div class="grid stats">${Object.entries(st.best).map(([k, v]) => cell({ 400: '400 m', 1000: '1 km', 5000: '5 km', 10000: '10 km', 21097: 'Semi' }[k], fmt.dur(v))).join('')}</div>` : ''}
  `);
  const me = () => settings.get().author || 'Moi';
  let amap, pinLayer = L.layerGroup(), addMode = false;
  const drawPins = () => {
    pinLayer.clearLayers();
    visible(a.pins).forEach((x) => {
      const mk = L.marker([x.lat, x.lon], { icon: pinIcon(x.icon) }).addTo(pinLayer);
      const own = (x.author || 'Moi') === me();
      mk.bindPopup(pinPopup(x) + (own ? `<br><button class="link" data-del="${x.id}">supprimer</button>` : ''));
      mk.on('popupopen', (e) => { const b = e.popup.getElement().querySelector('[data-del]'); if (b) b.onclick = async () => { x.del = true; await persist(a); drawPins(); }; });
    });
  };
  makeMap($('#amap', sh)).then((m) => {
    amap = m; pinLayer.addTo(m);
    drawTrack(m, a.points);
    a.course?.controls.forEach((c) => L.marker([c.lat, c.lon], { icon: flagIcon(c.n, c.found) }).bindPopup(`${c.icon} ${esc(c.type)}`).addTo(m));
    drawPins();
    m.on('click', async (e) => {
      if (!addMode || placing.length) return;
      setMode(false);
      const r = await iconDialog({ title: 'Icône sur la carte' });
      if (!r) return;
      (a.pins ||= []).push(newPin({ lat: e.latlng.lat, lon: e.latlng.lng }, me(), r.icon, r.text));
      await persist(a); drawPins(); renderThread();
    });
  });
  // ---- photos
  const phLayer = L.layerGroup();
  let placing = []; // photos sans position à placer d'un clic
  const drawPhotos = () => {
    phLayer.clearLayers();
    const list = visible(a.photos).filter((x) => x.lat != null);
    list.forEach((x) => L.marker([x.lat, x.lon], { icon: photoIcon(x.thumb) }).on('click', () => lightbox(a, x, drawPhotos)).addTo(phLayer));
    $('#a-gallery', sh).innerHTML = visible(a.photos).map((x) => `<button class="gthumb" data-id="${x.id}"><img src="${x.thumb}" alt=""><small>${x.lat != null ? 'km ' + kmOf(a.points, x).toFixed(1) : 'à placer'}</small></button>`).join('');
    $$('.gthumb', sh).forEach((b) => (b.onclick = () => lightbox(a, a.photos.find((p) => p.id === b.dataset.id), drawPhotos)));
  };
  setTimeout(() => { if (amap) phLayer.addTo(amap); drawPhotos(); }, 300);
  const nextPlace = () => { $('#a-pinhint', sh).textContent = placing.length ? `📷 Touchez la carte pour placer la photo (${placing.length} restante${placing.length > 1 ? 's' : ''})` : ''; $('#amap', sh).classList.toggle('crosshair', !!placing.length); };
  $('#a-addph', sh).onchange = async (e) => {
    const files = [...e.target.files]; e.target.value = '';
    let placed = 0;
    for (const f of files) {
      const pos = positionAtTime(a.points, f.lastModified);
      const ph = await addPhoto(f, pos, me());
      (a.photos ||= []).push(ph);
      if (pos) placed++; else placing.push(ph);
    }
    await persist(a); drawPhotos(); nextPlace();
    toast(`${files.length} photo(s) ajoutée(s)${placed ? `, ${placed} placée(s) d'après l'heure de prise de vue` : ''}`);
  };
  const placeClick = async (e) => {
    if (!placing.length) return false;
    const ph = placing.shift();
    ph.lat = +e.latlng.lat.toFixed(6); ph.lon = +e.latlng.lng.toFixed(6);
    await persist(a); drawPhotos(); nextPlace();
    return true;
  };
  const waitMap = setInterval(() => { if (amap) { clearInterval(waitMap); amap.on('click', placeClick); phLayer.addTo(amap); } }, 100);

  const setMode = (on) => { addMode = on; $('#a-addpin', sh).classList.toggle('on', on); $('#a-pinhint', sh).textContent = on ? 'Touchez la carte à l’endroit voulu…' : ''; $('#amap', sh).classList.toggle('crosshair', on); };
  $('#a-addpin', sh).onclick = () => setMode(!addMode);

  // fil de messages
  let cIcon = '';
  const renderThread = () => {
    const ms = visible(a.messages);
    $('#a-thread', sh).innerHTML = ms.length ? ms.map((m) => `
      <div class="msg ${m.author === me() ? 'mine' : ''}">
        <div class="bubble">${m.icon ? `<span class="micon">${m.icon}</span>` : ''}${esc(m.text).replace(/\n/g, '<br>')}</div>
        <small>${esc(m.author)} · ${timeAgo(m.at)}${m.author === me() ? ` · <button class="link" data-del="${m.id}">supprimer</button>` : ''}</small>
      </div>`).join('') : '<p class="small">Aucun message pour l’instant. Racontez votre sortie !</p>';
    $$('[data-del]', $('#a-thread', sh)).forEach((b) => (b.onclick = async () => { a.messages.find((m) => m.id === b.dataset.del).del = true; await persist(a); renderThread(); }));
  };
  renderThread();
  $('#c-icobtn', sh).onclick = () => $('#c-icons', sh).classList.toggle('hidden');
  bindIconGrid($('#c-icons', sh), (i) => { cIcon = i; $('#c-icobtn', sh).textContent = i; });
  const send = async (text, icon) => {
    if (!text.trim() && !icon) return;
    (a.messages ||= []).push(newMessage(me(), icon, text));
    await persist(a);
    $('[data-a=keep]', sh)?.remove();
    $('#c-txt', sh).value = ''; cIcon = ''; $('#c-icobtn', sh).textContent = '😀'; $('#c-icons', sh).classList.add('hidden');
    renderThread();
    if (a.shared) toast('Message ajouté : renvoyez le lien à votre ami pour qu’il le voie');
  };
  $('#c-send', sh).onclick = () => send($('#c-txt', sh).value, cIcon);
  $('#c-txt', sh).onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#c-send', sh).click(); } };
  $$('.quick .chip', sh).forEach((b) => (b.onclick = () => { const [i, ...t] = b.dataset.q.split(' '); send(t.join(' '), i); }));
  const prof = mountProfile($('#a-prof', sh), a.points, { sport: a.sport, speed: st?.series.speed, onHover: (p) => amap && hoverDot(amap, p) });
  sheet.addEventListener('closing', () => prof.destroy(), { once: true });
  $('#a-name', sh).onblur = async (ev) => { if (a.id) { a.name = ev.target.textContent.trim(); await db.save(a.kind, a); } };
  $$('.actions button', sh).forEach((b) => (b.onclick = async () => {
    const x = b.dataset.a;
    if (x === 'del') { if (confirm('Supprimer définitivement ?')) { for (const p of a.photos || []) await deletePhoto(p.id); await db.del(a.id); closeSheet(); go('feed'); } return; }
    if (x === 'keep') { await persist(a); toast('Enregistré dans « Reçus d’amis »'); b.remove(); return; }
    if (x === 'follow') closeSheet();
    routeAction(x, a);
  }));
}

async function shareItem(item) {
  const url = await shareLink({ ...item, author: item.author || settings.get().author });
  const sh = openSheet(`
    <h2>🔗 Partager « ${esc(item.name)} »</h2>
    <p class="small">Le lien contient toute la trace : votre ami l’ouvre dans son navigateur (PC ou téléphone) ou dans l’app, voit la carte, les stats, le replay 3D et peut l’enregistrer.</p>
    <textarea readonly class="linkbox">${esc(url)}</textarea>
    <div class="row wrap">
      <button class="btn primary" id="s-native">📤 Envoyer…</button>
      <button class="btn" id="s-copy">📋 Copier le lien</button>
      <a class="btn" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(item.name + ' ' + url)}">WhatsApp</a>
      <a class="btn" href="mailto:?subject=${encodeURIComponent('Percors : ' + item.name)}&body=${encodeURIComponent(url)}">E-mail</a>
      <button class="btn" id="s-gpx">⬇ Fichier GPX</button>
      ${visible(item.photos).length ? `<button class="btn" id="s-bundle">📷 Avec les ${visible(item.photos).length} photos (.percors)</button>` : ''}
    </div>
    ${visible(item.photos).length ? '<p class="small">Les photos sont trop lourdes pour un lien : envoyez le fichier .percors (trace + messages + photos), votre ami l’importe dans « Activités → Importer ».</p>' : ''}
    ${url.length > 8000 ? '<p class="small warn">Trace très longue : certains messageries coupent les liens. Préférez le fichier GPX.</p>' : ''}`);
  $('#s-copy', sh).onclick = async () => { await navigator.clipboard.writeText(url); toast('Lien copié'); };
  $('#s-native', sh).onclick = async () => toast(await shareNative({ title: item.name, text: `${item.name} sur Percors`, url }));
  $('#s-bundle', sh)?.addEventListener('click', async () => {
    toast('Préparation du fichier…');
    const f = download(slug(item.name) + '.percors', await exportBundle({ ...item, author: item.author || settings.get().author }), 'application/json');
    if (navigator.canShare?.({ files: [f] })) shareNative({ title: item.name, url, file: f });
  });
  $('#s-gpx', sh).onclick = async () => {
    const f = download(slug(item.name) + '.gpx', toGPX(item));
    if (navigator.canShare?.({ files: [f] })) shareNative({ title: item.name, url, file: f });
  };
}

// ---------------------------------------------------------------- REPLAY
async function openReplay(item) {
  const { replayTerrain, replayGoogleEarth, replayStreetView, hudText } = await import('./lib/replay.js');
  const hasKey = !!settings.get().googleKey;
  const sh = openSheet(`
    <div class="replay">
      <div class="row tabs">
        <button class="chip on" data-m="terrain">⛰ 3D relief (IGN)</button>
        <button class="chip" data-m="earth">🌍 Google Earth 3D</button>
        <button class="chip" data-m="sv">🚶 Street View</button>
      </div>
      <div id="rp" class="replay-view"></div>
      <div class="hud" id="rp-hud"></div>
      <div class="row controls">
        <button class="btn primary" id="rp-play">▶</button>
        <input type="range" id="rp-seek" min="0" max="1000" value="0" />
        <select id="rp-speed"><option value="20">×rapide (20 s)</option><option value="40" selected>×normal (40 s)</option><option value="90">×lent (90 s)</option></select>
      </div>
      <div id="rp-status" class="small"></div>
    </div>`);
  let cur = null;
  const hud = (o) => { $('#rp-hud').textContent = hudText(o); $('#rp-seek').value = Math.round(o.t * 1000); if (o.t >= 1) $('#rp-play').textContent = '↺'; };
  const pts = item.points.length > 3000 ? resample(item.points, totalDistance(item.points) / 3000) : item.points;
  const start = async (mode) => {
    cur?.destroy(); cur = null;
    const box = $('#rp'); box.innerHTML = ''; $('#rp-status').textContent = '';
    $('#rp-play').textContent = '▶';
    try {
      if (mode !== 'terrain' && !hasKey) throw new Error('Ce mode utilise Google : ajoutez votre clé API Google Maps dans Réglages (le mode « 3D relief IGN » fonctionne sans clé).');
      if (mode === 'terrain') { cur = replayTerrain(box, pts, hud, 'ortho', visible(item.pins), visible(item.photos).filter((x) => x.lat != null)); }
      if (mode === 'earth') cur = await replayGoogleEarth(box, pts, hud);
      if (mode === 'sv') cur = await replayStreetView(box, pts, hud, (m) => ($('#rp-status').textContent = m));
    } catch (e) { $('#rp-status').textContent = e.message; }
  };
  const P = () => cur?.player;
  $('#rp-play').onclick = () => { const p = P(); if (!p) return; if (p.playing) { p.pause(); $('#rp-play').textContent = '▶'; } else { if (p.t >= 1) p.seek(0); p.play(); $('#rp-play').textContent = '⏸'; } };
  $('#rp-seek').oninput = (e) => P()?.seek(e.target.value / 1000);
  $('#rp-speed').onchange = (e) => { if (P()) P().duration = +e.target.value; };
  $$('.replay .chip').forEach((b) => (b.onclick = () => { $$('.replay .chip').forEach((c) => c.classList.toggle('on', c === b)); start(b.dataset.m); }));
  sheet.addEventListener('closing', () => cur?.destroy(), { once: true });
  start('terrain');
}

// ---------------------------------------------------------------- ORIENTATION
let orientState = { start: null, course: null };
function viewOrient() {
  main.innerHTML = `
  <section class="split">
    <div class="panel form">
      <h2>Course d’orientation</h2>
      <p class="small">Les balises sont des éléments réels du lieu (sources, arbres, croix, fontaines, points de vue…) issus d’OpenStreetMap.</p>
      <label>Départ</label>
      <div class="row"><button class="btn" id="o-me">📍 Ma position</button><span class="small">ou touchez la carte</span></div>
      <label>Rayon <b><span id="o-rv">1.5</span> km</b></label><input type="range" id="o-r" min="300" max="6000" step="100" value="1500" />
      <label>Nombre de balises <b id="o-nv">6</b></label><input type="range" id="o-n" min="3" max="15" value="6" />
      <label>Type d’objets</label>
      <select id="o-mix"><option value="tous">Naturels et humains</option><option value="naturel">Naturels uniquement</option><option value="humain">Patrimoine / humains uniquement</option></select>
      <label>Format</label>
      <select id="o-mode"><option value="ligne">Circuit (dans l’ordre)</option><option value="score">Score (ordre libre, max de points)</option></select>
      <button class="btn primary" id="o-go">Créer la course</button>
      <div id="o-status" class="small"></div>
      <div id="o-res"></div>
    </div>
    <div class="mapcol"><div id="omap" class="map"></div></div>
  </section>`;
  const r = $('#o-r'), n = $('#o-n');
  r.oninput = n.oninput = () => { $('#o-rv').textContent = (r.value / 1000).toFixed(1); $('#o-nv').textContent = n.value; };
  let map, mk, grp = L.layerGroup();
  const setStart = (p) => { orientState.start = p; if (mk) mk.setLatLng([p.lat, p.lon]); else mk = L.marker([p.lat, p.lon]).addTo(map); map.setView([p.lat, p.lon], 14); };
  makeMap($('#omap')).then((m) => { map = m; grp.addTo(map); map.on('click', (e) => setStart({ lat: e.latlng.lat, lon: e.latlng.lng })); if (orientState.start) setStart(orientState.start); if (orientState.course) render(); });
  $('#o-me').onclick = () => locateOnce().then(setStart).catch((e) => toast(e.message));
  $('#o-go').onclick = async () => {
    if (!orientState.start) return toast('Choisissez un départ');
    $('#o-status').textContent = 'Recherche des objets remarquables…';
    try {
      const rad = +r.value;
      const b = bbox([orientState.start], rad / 111000 * 1.1);
      b.w = orientState.start.lon - (rad / (111000 * Math.cos((orientState.start.lat * Math.PI) / 180))); b.e = 2 * orientState.start.lon - b.w;
      const pois = await overpassPOI(b);
      const c = buildCourse(pois, orientState.start, { controls: +n.value, maxRadius: rad, mix: $('#o-mix').value, mode: $('#o-mode').value });
      if (!c.controls.length) { $('#o-status').textContent = 'Pas assez d’objets ici : agrandissez le rayon ou changez de type.'; return; }
      // tracé indicatif reliant les balises par les chemins
      try { c.track = await route([orientState.start, ...c.controls, orientState.start], 'marche'); } catch { c.track = [orientState.start, ...c.controls, orientState.start]; }
      // commentaires historiques : balises + lieux historiques croisés sur le chemin
      c.along = historicAlong(pois.map(classify), c.track, c.controls, 60);
      await enrich([...c.controls, ...c.along], (k, t) => ($('#o-status').textContent = `Recherche des informations historiques… ${k}/${t}`));
      c.along.forEach((h) => (h.met = false));
      orientState.course = c;
      $('#o-status').textContent = c.controls.length < +n.value ? `Seulement ${c.controls.length} objets adaptés trouvés.` : '';
      render();
    } catch (e) { $('#o-status').textContent = 'Erreur : ' + e.message; }
  };
  function render() {
    const c = orientState.course; grp.clearLayers();
    L.polyline(ll(c.track || []), { color: '#7c3aed', weight: 3, dashArray: '4 8', opacity: 0.6 }).addTo(grp);
    c.controls.forEach((x) => L.marker([x.lat, x.lon], { icon: flagIcon(x.n) }).bindPopup(`<b>${x.icon} ${esc(x.type)}</b>${x.name ? '<br>' + esc(x.name) : ''}<br>${esc(x.clue)}${noteText(x) ? `<hr>📜 ${esc(noteText(x, 300))}` : ''}`).addTo(grp));
    (c.along || []).forEach((h) => L.marker([h.lat, h.lon], { icon: L.divIcon({ className: '', html: '<div class="histpin">🏛️</div>', iconSize: [26, 26] }) }).bindPopup(histHTML(h)).addTo(grp));
    map.fitBounds(L.latLngBounds(c.controls.map((x) => [x.lat, x.lon]).concat([[c.start.lat, c.start.lon]])).pad(0.15));
    $('#o-res').innerHTML = `
      <div class="card"><b>${c.controls.length} balises · ≈ ${fmt.km(totalDistance(c.track || []))} par les chemins</b>
      <ol class="clues">${c.controls.map((x) => `<li>${x.icon} <b>${esc(x.type)}</b> (${x.points} pts)<br><span class="small">${esc(x.hint)}</span><br><span class="small">❓ ${esc(x.clue)}</span>${noteText(x) ? `<details class="hist"><summary>📜 Histoire du lieu (dévoilée à la balise)</summary>${histHTML(x)}</details>` : ''}</li>`).join('')}</ol>
      ${c.along?.length ? `<h3>🏛️ Lieux historiques sur le chemin (${c.along.length})</h3><div class="histlist">${c.along.map((h) => `<details class="hist"><summary>${h.icon} ${esc(h.name || h.type)}</summary>${histHTML(h)}</details>`).join('')}</div>` : '<p class="small">Aucun lieu historique documenté à proximité du circuit.</p>'}
      <div class="row wrap"><button class="btn primary" id="o-start">▶ Partir</button><button class="btn" id="o-share">🔗 Défier un ami</button><button class="btn" id="o-gpx">GPX</button></div></div>`;
    const item = () => ({ kind: 'rte', name: `Orientation ${c.controls.length} balises`, sport: 'marche', points: (c.track || []).map((p) => ({ lat: p.lat, lon: p.lon })), course: c, author: settings.get().author });
    $('#o-start').onclick = () => { c.controls.forEach((x) => (x.found = false)); (c.along || []).forEach((h) => (h.met = false)); activeGuide = item(); settings.set({ sport: 'marche' }); go('record'); };
    $('#o-share').onclick = () => shareItem(item());
    $('#o-gpx').onclick = () => download('orientation.gpx', toGPX(item()));
  }
}

// ---------------------------------------------------------------- RÉGLAGES
const seg = (label, k, opts, cur) => `<label>${label}</label><div class="seg" data-k="${k}">${opts.map(([v, t]) => `<button class="chip ${v === cur ? 'on' : ''}" data-v="${v}">${t}</button>`).join('')}</div>`;
function viewSettings() {
  const s = settings.get();
  const L0 = look();
  const accents = ['#C8102E', '#fc5200', '#e11d48', '#db2777', '#9333ea', '#2563eb', '#0891b2', '#059669', '#65a30d', '#ca8a04', '#57534e'];
  main.innerHTML = `<section class="panel form narrow">
    <h2>Apparence</h2>
    <label>Thème</label>
    <div class="presets-grid">${Object.entries(PRESETS).map(([k, p]) => `<button class="preset ${k === L0.preset ? 'on' : ''}" data-p="${k}"><div class="sw"><i style="background:${p.accent}"></i><i style="background:${p.light.bg}"></i><i style="background:${p.dark.card}"></i></div>${p.name}</button>`).join('')}</div>
    <label>Couleur d’accent</label>
    <div class="colors">${['', ...accents].map((c) => `<button data-c="${c}" title="${c || 'couleur du thème'}" class="${c === (L0.accent || '') ? 'on' : ''}" style="background:${c || PRESETS[L0.preset].accent}">${c ? '' : '↺'}</button>`).join('')}<input type="color" id="l-color" value="${L0.accent || PRESETS[L0.preset].accent}" title="Couleur personnalisée" /></div>
    ${seg('Mode', 'mode', [['auto', '🌗 Automatique'], ['light', '☀️ Clair'], ['dark', '🌙 Sombre']], L0.mode)}
    <label>Police</label>
    <select id="l-font">${Object.entries(FONTS).map(([k, f]) => `<option value="${k}" ${k === L0.font ? 'selected' : ''}>${f.name}</option>`).join('')}</select>
    <label>Taille du texte <b id="l-sizev">${Math.round(L0.size * 100)} %</b></label>
    <input type="range" id="l-size" min="0.85" max="1.4" step="0.05" value="${L0.size}" />
    ${seg('Densité', 'density', [['compact', 'Compacte'], ['normal', 'Normale'], ['aere', 'Aérée']], L0.density)}
    ${seg('Arrondi des cartes', 'radius', [['4', '▢ Carré'], ['14', '▢ Normal'], ['24', '◯ Très arrondi']], String(L0.radius))}
    ${seg('Position du menu', 'nav', [['auto', 'Automatique'], ['bottom', '⬇ En bas'], ['left', '⬅ À gauche'], ['top', '⬆ En haut']], L0.nav)}
    ${seg('Écran d’enregistrement', 'record', [['map', '🗺️ Carte en grand'], ['stats', '🔢 Chiffres en grand'], ['split', '◫ Côte à côte'], ['montre', '⌚ Mode montre']], L0.record)}
    <div class="row wrap" style="margin-top:12px"><button class="btn" id="l-reset">↺ Apparence par défaut</button></div>

    <h2 class="sep">Réglages</h2>
    <label>Votre prénom / pseudo (affiché quand vous partagez)</label><input id="s-author" value="${esc(s.author || '')}" />
    <label>Sport par défaut</label><select id="s-sport">${Object.entries(SPORTS).map(([k, v]) => `<option value="${k}" ${k === s.sport ? 'selected' : ''}>${v}</option>`).join('')}</select>
    <label>Niveau</label><select id="s-level">${Object.entries(LEVELS).map(([k, v]) => `<option value="${k}" ${k === s.level ? 'selected' : ''}>${v}</option>`).join('')}</select>
    <div class="grid2">
      <div><label>Poids (kg)</label><input type="number" id="s-weight" value="${s.weight}" /></div>
      <div><label>VMA course (km/h)</label><input type="number" step="0.5" id="s-vma" value="${s.vma}" /></div>
      <div><label>FTP vélo (W)</label><input type="number" id="s-ftp" value="${s.ftp}" /></div>
    </div>
    <h3>❤️ Profil cardio (montre / ceinture)</h3>
    <div class="grid2">
      <div><label>Âge</label><input type="number" id="s-age" value="${s.age || ''}" placeholder="35" /></div>
      <div><label>FC max (bpm)</label><input type="number" id="s-hrmax" value="${s.hrMax || ''}" placeholder="${hrProfile(s).max} (estimée)" /></div>
      <div><label>FC repos (bpm)</label><input type="number" id="s-hrrest" value="${s.hrRest || ''}" placeholder="60" /></div>
    </div>
    <p class="small">Zones actuelles : ${hrZones(s).map((z) => `Z${z.z} ${z.lo}–${z.hi}`).join(' · ')} bpm. Avec une FC max renseignée, les séances exportées vers la montre utilisent des cibles cardio ; sinon allure (VMA) ou puissance (FTP).</p>
    <label class="check"><input type="checkbox" id="s-speak" ${s.speak ? 'checked' : ''}/> Lire à voix haute les informations historiques pendant l’orientation</label>
    <h3>Google (optionnel)</h3>
    <p class="small">Active la couche satellite Google, le replay « Google Earth 3D » et la recomposition Street View. Créez une clé sur console.cloud.google.com (API : Maps JavaScript, Map Tiles, Street View) et <b>restreignez-la à votre domaine / à l’app</b>. La clé reste sur cet appareil.</p>
    <input id="s-gkey" type="password" autocomplete="off" placeholder="Clé API Google Maps" value="${esc(s.googleKey)}" />
    <button class="btn primary" id="s-save">Enregistrer</button>
    <h3>Données</h3>
    <div class="row wrap"><button class="btn" id="s-export">⬇ Sauvegarder tout (JSON)</button><label class="btn">⬆ Restaurer<input type="file" id="s-import" accept=".json" hidden></label></div>
    <p class="small">Vos traces restent sur votre appareil. Rien n’est envoyé à un serveur, sauf quand vous partagez un lien.</p>
    <p class="small">Cartes © IGN Géoplateforme, © OpenStreetMap, OpenTopoMap · Itinéraires IGN / OSRM · Relief Mapzen/AWS · Google Maps Platform (votre clé).</p>
  </section>`;
  $$('.preset').forEach((b) => (b.onclick = () => { saveLook({ preset: b.dataset.p, accent: '' }); go('settings'); }));
  $$('.colors button').forEach((b) => (b.onclick = () => { saveLook({ accent: b.dataset.c }); go('settings'); }));
  $('#l-color').oninput = (e) => saveLook({ accent: e.target.value });
  $('#l-color').onchange = () => go('settings');
  $('#l-font').onchange = (e) => saveLook({ font: e.target.value });
  $('#l-size').oninput = (e) => { saveLook({ size: +e.target.value }); $('#l-sizev').textContent = Math.round(e.target.value * 100) + ' %'; };
  $$('.seg[data-k] .chip').forEach((b) => (b.onclick = () => {
    const k = b.closest('.seg').dataset.k;
    saveLook({ [k]: k === 'radius' ? +b.dataset.v : b.dataset.v });
    $$('.chip', b.closest('.seg')).forEach((c) => c.classList.toggle('on', c === b));
  }));
  $('#l-reset').onclick = () => { saveLook({ ...DEFAULT_LOOK }); go('settings'); };
  $('#s-save').onclick = () => {
    settings.set({ age: +$('#s-age').value || '', hrMax: +$('#s-hrmax').value || '', hrRest: +$('#s-hrrest').value || '', speak: $('#s-speak').checked, author: $('#s-author').value.trim(), sport: $('#s-sport').value, level: $('#s-level').value, weight: +$('#s-weight').value, vma: +$('#s-vma').value, ftp: +$('#s-ftp').value, googleKey: $('#s-gkey').value.trim() });
    toast('Réglages enregistrés');
  };
  $('#s-export').onclick = async () => {
    const all = { v: 1, act: await db.list('act'), rte: await db.list('rte'), shr: await db.list('shr') };
    download(`percors-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(all), 'application/json');
  };
  $('#s-import').onchange = async (e) => {
    const j = JSON.parse(await e.target.files[0].text());
    for (const k of ['act', 'rte', 'shr']) for (const it of j[k] || []) await db.save(k, it);
    toast('Restauration terminée');
  };
}

// ---------------------------------------------------------------- liens partagés + démarrage
async function handleHash() {
  const m = location.hash.match(/^#s=(.+)$/);
  if (!m) return false;
  try {
    const item = await unpack(m[1]);
    history.replaceState(null, '', location.pathname + location.search);
    if (item.points[0]?.time && item.points.at(-1).time > item.points[0].time) item.stats = computeStats(item.points, item.sport, settings.get().weight);
    const local = item.uid && (await findByUid(item.uid));
    if (local) {
      const before = visible(local.messages).length + visible(local.pins).length;
      mergeSocial(local, item); await db.save(local.kind, local);
      const n = visible(local.messages).length + visible(local.pins).length - before;
      toast(n > 0 ? `${n} nouveau${n > 1 ? 'x' : ''} message${n > 1 ? 's' : ''} / icône${n > 1 ? 's' : ''} reçu${n > 1 ? 's' : ''}` : 'Trace déjà à jour');
      openActivity(local);
    } else {
      toast(`Trace partagée${item.author ? ' par ' + item.author : ''}`);
      openActivity(item);
    }
    return true;
  } catch (e) { toast('Lien de partage invalide'); return false; }
}
window.addEventListener('hashchange', handleHash);
if (/[?&]montre/.test(location.search)) saveLook({ record: 'montre' });
applyTheme();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
if (import.meta.env.MODE === 'single') {
  import('./demo.js').then((m) => m.seedDemo()).then(() => { if (!location.hash) { go('feed'); toast('Version de démonstration : une sortie exemple est déjà chargée'); } });
}
go('record');
handleHash();

export { go };
