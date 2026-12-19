// Persistance locale : réglages (localStorage) et activités / parcours (IndexedDB)
import { get, set, del, keys } from 'idb-keyval';

const DEFAULTS = {
  googleKey: '',
  sport: 'course', // course | marche | velo
  level: 'debutant', // debutant | regulier | expert
  weight: 70,
  basemap: 'plan',
  vma: 12, // km/h (course)
  ftp: 180, // W (vélo)
};

function safeParse(s) { try { return JSON.parse(s); } catch { return null; } }

export const settings = {
  get() { return { ...DEFAULTS, ...(safeParse(localStorage.getItem('percors.settings')) || {}) }; },
  set(patch) { const v = { ...settings.get(), ...patch }; try { localStorage.setItem('percors.settings', JSON.stringify(v)); } catch {} return v; },
};

export const db = {
  async save(kind, obj) {
    obj.id = obj.id || `${kind}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    await set(obj.id, obj);
    return obj;
  },
  get: (id) => get(id),
  del: (id) => del(id),
  async list(kind) {
    const ks = (await keys()).filter((k) => String(k).startsWith(kind + '_'));
    const items = await Promise.all(ks.map((k) => get(k)));
    return items.filter(Boolean).sort((a, b) => (b.start || b.created || 0) - (a.start || a.created || 0));
  },
};
