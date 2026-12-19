// Apparence personnalisable : thèmes, couleurs, police, taille, densité, arrondis, menu, disposition
import { settings } from './store.js';

export const PRESETS = {
  bearn: { name: 'Béarn', accent: '#C8102E', light: { bg: '#fff8e1', card: '#ffffff', ink: '#2a1208', mut: '#7a5f45', line: '#f3e3b5' }, dark: { bg: '#160b06', card: '#24130b', ink: '#fff3d1', mut: '#c9b08a', line: '#43281a' } },
  orange: { name: 'Orange sport', accent: '#fc5200', light: { bg: '#f5f5f4', card: '#ffffff', ink: '#1c1917', mut: '#78716c', line: '#e7e5e4' }, dark: { bg: '#0c0a09', card: '#1c1917', ink: '#f5f5f4', mut: '#a8a29e', line: '#292524' } },
  foret: { name: 'Forêt', accent: '#2f7d32', light: { bg: '#f1f5ee', card: '#ffffff', ink: '#17251a', mut: '#5f7262', line: '#dde6d8' }, dark: { bg: '#0d1510', card: '#16221a', ink: '#e8f1e6', mut: '#9db3a0', line: '#24362a' } },
  ocean: { name: 'Océan', accent: '#0b72b9', light: { bg: '#eef5fa', card: '#ffffff', ink: '#0f2233', mut: '#5b7488', line: '#d6e4ee' }, dark: { bg: '#07131d', card: '#0f2131', ink: '#e6f1f8', mut: '#93aec2', line: '#1c3448' } },
  montagne: { name: 'Montagne', accent: '#8b5e34', light: { bg: '#f6f2ec', card: '#fffdf9', ink: '#2a2118', mut: '#7d6d5c', line: '#e8dfd2' }, dark: { bg: '#15110c', card: '#221b14', ink: '#f3ebe0', mut: '#b3a28d', line: '#3a2f23' } },
  nuit: { name: 'Nuit', accent: '#8b5cf6', light: { bg: '#f4f3fb', card: '#ffffff', ink: '#1b1830', mut: '#6d6a85', line: '#e3e1f0' }, dark: { bg: '#0b0a14', card: '#161427', ink: '#ece9ff', mut: '#a29fc0', line: '#2a2745' } },
  contraste: { name: 'Contraste élevé', accent: '#d40000', light: { bg: '#ffffff', card: '#ffffff', ink: '#000000', mut: '#222222', line: '#000000' }, dark: { bg: '#000000', card: '#000000', ink: '#ffffff', mut: '#eeeeee', line: '#ffffff' } },
};

export const FONTS = {
  system: { name: 'Système', css: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" },
  arrondie: { name: 'Arrondie (Nunito)', css: "'Nunito', system-ui, sans-serif", g: 'Nunito:wght@400;600;800' },
  sport: { name: 'Sport (Barlow)', css: "'Barlow', system-ui, sans-serif", g: 'Barlow:wght@400;600;800' },
  lisible: { name: 'Très lisible (Atkinson)', css: "'Atkinson Hyperlegible', system-ui, sans-serif", g: 'Atkinson+Hyperlegible:wght@400;700' },
  classique: { name: 'Classique (Literata)', css: "'Literata', Georgia, serif", g: 'Literata:wght@400;600;800' },
};

export const DEFAULT_LOOK = { preset: 'bearn', accent: '', mode: 'auto', font: 'system', size: 1, density: 'normal', radius: 14, nav: 'auto', record: 'map' };

export const look = () => ({ ...DEFAULT_LOOK, ...(settings.get().look || {}) });

let mq;
export function applyTheme(l = look()) {
  const root = document.documentElement;
  const p = PRESETS[l.preset] || PRESETS.bearn;
  mq ||= window.matchMedia('(prefers-color-scheme: dark)');
  const dark = l.mode === 'dark' || (l.mode === 'auto' && mq.matches);
  const pal = dark ? p.dark : p.light;
  const css = {
    '--or': l.accent || p.accent, '--bg': pal.bg, '--card': pal.card, '--ink': pal.ink, '--mut': pal.mut, '--line': pal.line,
    '--radius': `${l.radius}px`, '--r-sm': `${Math.round(l.radius * 0.7)}px`, '--fs': l.size,
    '--font': FONTS[l.font]?.css || FONTS.system.css,
  };
  for (const [k, v] of Object.entries(css)) root.style.setProperty(k, v);
  root.dataset.dark = dark ? '1' : '';
  root.dataset.density = l.density;
  root.dataset.nav = l.nav;
  root.dataset.record = l.record;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', l.accent || p.accent);
  const f = FONTS[l.font];
  if (f?.g && !document.getElementById('gf-' + l.font)) {
    const link = document.createElement('link');
    link.id = 'gf-' + l.font; link.rel = 'stylesheet';
    link.href = `https://fonts.googleapis.com/css2?family=${f.g}&display=swap`;
    document.head.appendChild(link);
  }
  mq.onchange = () => look().mode === 'auto' && applyTheme();
}

export function saveLook(patch) {
  const l = { ...look(), ...patch };
  settings.set({ look: l });
  applyTheme(l);
  return l;
}
