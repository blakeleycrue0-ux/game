// Mete JS y CSS dentro del HTML: un único archivo que se abre con doble clic o desde el iPhone.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
let h = readFileSync('dist-single/index.html', 'utf8');
const read = (p) => readFileSync('dist-single/' + p.replace(/^\.\//, ''), 'utf8');
h = h.replace(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g, (_, p) => `<style>${read(p)}</style>`);
let js = '';
h = h.replace(/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/g, (_, p) => { js += read(p); return ''; });
h = h.replace('</body>', () => `<script type="module">${js.replace(/<\/script/g, '<\\/script')}</script>\n</body>`);
mkdirSync('jugar', { recursive: true });
writeFileSync('jugar/mountain-rescue.html', h);
console.log('jugar/mountain-rescue.html', (h.length / 1024).toFixed(0), 'KB');
