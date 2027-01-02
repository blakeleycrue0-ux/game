// Prepara sitio/: lo único que se sube a Netlify. Ni capturas, ni vídeos, ni código de más.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
const p = JSON.parse(readFileSync('package.json', 'utf8')); rmSync('sitio', { recursive: true, force: true }); mkdirSync('sitio');
cpSync('dist', 'sitio/publico', { recursive: true }); cpSync('netlify', 'sitio/netlify', { recursive: true }); cpSync('netlify.toml', 'sitio/netlify.toml');
writeFileSync('sitio/package.json', JSON.stringify({ name: 'alpine-web', private: true, type: 'module', version: p.version, dependencies: { '@netlify/blobs': p.devDependencies['@netlify/blobs'], '@netlify/functions': p.devDependencies['@netlify/functions'] } }, null, 2)); console.log('sitio/ listo', p.version);
