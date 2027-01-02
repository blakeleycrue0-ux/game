import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
const version = JSON.parse(readFileSync('package.json', 'utf8')).version as string;
/** `--mode single`: todo dentro para jugar/mountain-rescue.html. Por defecto, la web: archivos aparte que el navegador guarda. */
export default defineConfig(({ mode }) => ({ base: './', define: { __VERSION__: JSON.stringify(version) }, assetsInclude: ['**/*.bin'], test: { setupFiles: ['tests/archivos.mjs'] }, build: { target: 'es2022', outDir: mode === 'single' ? 'dist-single' : 'dist', assetsInlineLimit: mode === 'single' ? 1e8 : 0, chunkSizeWarningLimit: 2000 } }));
