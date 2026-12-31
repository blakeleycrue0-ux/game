import { defineConfig } from 'vite';
export default defineConfig({ base: './', assetsInclude: ['**/*.bin'], build: { target: 'es2022', assetsInlineLimit: 1e8, chunkSizeWarningLimit: 2000 } });
