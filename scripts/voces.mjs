// Escribe en Docs/RADIO.md la lista de frases fijas de la radio con el nombre de archivo que espera cada una. Uso: node scripts/voces.mjs
import fs from 'node:fs'; import { createServer } from 'vite';
const server = await createServer({ server: { port: 0, hmr: false }, logLevel: 'error' }), { voiceId } = await server.ssrLoadModule('/src/core/voices.ts'), { MISSIONS } = await server.ssrLoadModule('/src/game/missions.ts').catch(() => ({}));
const src = fs.readFileSync('src/game/game.ts', 'utf8'), rows = new Map(), add = (who, t) => t && rows.set(voiceId(who, t), [who, t]);
for (const m of src.matchAll(/(?:say|talk|radio)\(\s*'([^']+)',\s*((?:'(?:[^'\\]|\\.)*'(?:,\s*)?)+)/g)) for (const q of m[2].matchAll(/'((?:[^'\\]|\\.)*)'/g)) add(m[1], q[1]);
for (const m of src.matchAll(/tell\(\s*'([^']+)'/g)) add('Tú', m[1]);
for (const m of MISSIONS ?? []) for (const t of m.call ?? []) add('Central', t);
const doc = fs.readFileSync('Docs/RADIO.md', 'utf8').split('<!-- frases -->')[0];
fs.writeFileSync('Docs/RADIO.md', doc + '<!-- frases -->\n\n| Archivo | Quién | Frase |\n|---|---|---|\n' + [...rows].sort((a, b) => a[1][0].localeCompare(b[1][0], 'es')).map(([id, [w, t]]) => `| \`${id}\` | ${w} | ${t} |`).join('\n') + '\n');
console.log(rows.size, 'frases'); await server.close(); process.exit(0);
