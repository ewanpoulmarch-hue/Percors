// Post-traitement de la version HTML autonome : embarque le worker MapLibre et les icônes dans index.html
import { readFileSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
const dir = 'dist-single';
let html = readFileSync(`${dir}/index.html`, 'utf8');
for (const f of readdirSync(dir).filter((f) => /^maplibre-gl-worker-.*\.js$/.test(f))) {
  const data = 'data:text/javascript;base64,' + readFileSync(`${dir}/${f}`).toString('base64');
  html = html.split(`new URL(\`${f}\`,import.meta.url).href`).join(JSON.stringify(data));
  html = html.split(`new URL(\`${f}\`,import.meta.url)`).join(`new URL(${JSON.stringify(data)})`);
  if (html.includes(f)) throw new Error('référence au worker non remplacée');
  rmSync(`${dir}/${f}`);
}
const svg = 'data:image/svg+xml;base64,' + readFileSync('public/icons/icon.svg').toString('base64');
html = html.replace(/<link rel="manifest"[^>]*>/, '').replace(/<link rel="apple-touch-icon"[^>]*>/, '')
  .replace(/href="icons\/icon\.svg"/g, `href="${svg}"`).replace(/src="icons\/icon\.svg"/g, `src="${svg}"`);
writeFileSync(`${dir}/Percors.html`, html);
rmSync(`${dir}/index.html`);
console.log('dist-single/Percors.html', (html.length / 1e6).toFixed(2), 'Mo');
