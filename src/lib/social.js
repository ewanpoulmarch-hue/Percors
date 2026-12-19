// Messages et icônes attachés aux sorties / parcours.
// Sans serveur : le fil de discussion et les icônes voyagent dans le lien de partage
// et se fusionnent quand un ami renvoie sa version.

export const ICONS = {
  'Ressenti': ['💪', '🔥', '😅', '🥵', '😎', '🥳', '😴', '🤕', '❤️', '👏', '👍', '🙌'],
  'Sport': ['🏃', '🚶', '🚴', '⛰️', '🏁', '⏱️', '🥇', '🎯', '🧭', '🚩', '🥾', '🎒'],
  'Terrain': ['🪨', '🌲', '🍂', '💧', '🌊', '❄️', '🌧️', '☀️', '🌬️', '🪵', '🌾', '🏞️'],
  'Lieux': ['📸', '👀', '⛲', '⛪', '🏰', '🗿', '🍽️', '☕', '🚻', '🅿️', '🏠', '🚉'],
  'Alerte': ['⚠️', '🚧', '🐕', '🐄', '🚜', '⛔', '🕳️', '🦟', '🔇', '🔦', '🩹', '🚑'],
};
export const ALL_ICONS = Object.values(ICONS).flat();

export const PIN_PRESETS = [
  ['📸', 'Belle vue'], ['💧', 'Point d’eau'], ['⚠️', 'Passage délicat'], ['🚧', 'Chemin fermé'],
  ['🍂', 'Boueux / glissant'], ['🐕', 'Chien'], ['☕', 'Pause café'], ['🏁', 'Arrivée du segment'],
];

const rid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export function newMessage(author, icon, text) {
  return { id: rid(), author: author || 'Moi', icon: icon || '', text: (text || '').trim().slice(0, 1000), at: Date.now() };
}
export function newPin(p, author, icon, text) {
  return { id: rid(), lat: +p.lat.toFixed(6), lon: +p.lon.toFixed(6), author: author || 'Moi', icon: icon || '📍', text: (text || '').trim().slice(0, 280), at: Date.now() };
}

/** Identifiant stable d'une trace (même trace chez tous les amis) */
export function uidOf(item) {
  if (item.uid) return item.uid;
  const p = item.points?.[0];
  return `${Math.round(item.start || item.created || 0)}_${p ? p.lat.toFixed(4) + '_' + p.lon.toFixed(4) : ''}`;
}

/** Union par id, triée par date ; les suppressions sont conservées (champ `del`) */
export function mergeById(a = [], b = []) {
  const m = new Map();
  for (const x of [...a, ...b]) {
    const cur = m.get(x.id);
    m.set(x.id, cur ? { ...cur, ...x, del: cur.del || x.del } : x);
  }
  return [...m.values()].sort((x, y) => x.at - y.at);
}

export function mergeSocial(target, incoming) {
  target.messages = mergeById(target.messages, incoming.messages);
  target.pins = mergeById(target.pins, incoming.pins);
  target.photos = mergeById(target.photos, incoming.photos);
  return target;
}

export const visible = (list = []) => list.filter((x) => !x.del);

export function timeAgo(t) {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'à l’instant';
  if (s < 3600) return `il y a ${Math.floor(s / 60)} min`;
  if (s < 86400) return `il y a ${Math.floor(s / 3600)} h`;
  return new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}
