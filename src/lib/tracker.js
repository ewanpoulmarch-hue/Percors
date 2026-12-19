// Enregistrement GPS
import { haversine } from './geo.js';

export class Tracker {
  constructor(onUpdate) {
    this.onUpdate = onUpdate;
    this.points = [];
    this.state = 'idle'; // idle | running | paused
    this.watchId = null;
    this.wakeLock = null;
    this.pausedMs = 0;
    this._pauseAt = 0;
  }

  async start() {
    if (!('geolocation' in navigator)) throw new Error('Géolocalisation indisponible sur cet appareil');
    this.points = [];
    this.startTime = Date.now();
    this.state = 'running';
    this._watch();
    await this._lock();
  }

  _watch() {
    this.watchId = navigator.geolocation.watchPosition(
      (pos) => this._onPos(pos),
      (err) => this.onUpdate?.({ error: err.message }),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 }
    );
  }

  async _lock() {
    try { this.wakeLock = await navigator.wakeLock?.request('screen'); } catch {}
  }

  _onPos(pos) {
    const c = pos.coords;
    const p = { lat: c.latitude, lon: c.longitude, ele: c.altitude ?? null, acc: c.accuracy, time: pos.timestamp || Date.now(), speed: c.speed };
    // dernières valeurs des capteurs Bluetooth (si < 5 s)
    if (this.hr && Date.now() - this.hrAt < 5000) p.hr = this.hr;
    if (this.power != null && Date.now() - this.powerAt < 5000) p.power = this.power;
    this.last = p;
    if (this.state !== 'running') { this.onUpdate?.({ pos: p }); return; }
    if (c.accuracy > 40) { this.onUpdate?.({ pos: p, weak: true }); return; }
    const prev = this.points[this.points.length - 1];
    if (prev && haversine(prev, p) < Math.max(3, c.accuracy * 0.3)) { this.onUpdate?.({ pos: p }); return; }
    this.points.push(p);
    this.onUpdate?.({ pos: p, added: true });
  }

  pause() { this.state = 'paused'; this._pauseAt = Date.now(); }
  resume() { this.state = 'running'; this.pausedMs += Date.now() - this._pauseAt; this._lock(); }

  stop() {
    if (this.watchId != null) navigator.geolocation.clearWatch(this.watchId);
    this.watchId = null;
    this.wakeLock?.release?.();
    this.state = 'idle';
    return this.points;
  }
}

/** Position unique */
export function locateOnce() {
  return new Promise((res, rej) =>
    navigator.geolocation.getCurrentPosition(
      (p) => res({ lat: p.coords.latitude, lon: p.coords.longitude }),
      (e) => rej(new Error(e.message)),
      { enableHighAccuracy: true, timeout: 15000 }
    )
  );
}
