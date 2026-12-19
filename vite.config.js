import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
// `npm run build`        → web-app / PWA (dist/)
// `npm run build:single` → un seul fichier HTML autonome avec démo (dist-single/)
export default defineConfig(({ mode }) => mode === 'single'
  ? { base: './', plugins: [viteSingleFile()], build: { outDir: 'dist-single', assetsInlineLimit: 100_000_000, chunkSizeWarningLimit: 5000 } }
  : { base: './', build: { outDir: 'dist', chunkSizeWarningLimit: 2000 } });
