// Reparto de triángulos por malla en la pista. Uso: node scripts/pesos.mjs [calidad]
import { createRequire } from 'node:module'; import { createServer } from 'vite';
const { chromium } = createRequire(import.meta.url)('playwright');
const server = await createServer({ server: { port: 0, hmr: false }, logLevel: 'error' }); await server.listen();
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), page = await b.newPage({ viewport: { width: 320, height: 200 } });
await page.goto(`${server.resolvedUrls.local[0]}?dev&fixed&q=${process.argv[2] ?? 'alta'}`); await page.waitForFunction(() => window.game?.state === 'menu', null, { timeout: 80000 });
console.log((await page.evaluate(async () => {
  const G = game, g = G.g; G.manual(true); G.begin(); G.input.poll = () => {}; const { pisteAt } = await import('/src/world/layout.ts'); g.walk.place(pisteAt(-420)[0], -420, 0); g.skisOn(); for (let i = 0; i < 40; i++) G.advance(0.05); G.present(0.05);
  let root = G.model.mesh ?? G.model.bones.chest; while (root.parent) root = root.parent; const out = [];
  root.traverseVisible((o) => { if (!o.isMesh) return; const q = o.geometry, n = (q.index ? q.index.count : q.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : q.isInstancedBufferGeometry ? q.instanceCount : 1); const p = []; for (let k = o; k; k = k.parent) p.unshift(k.name || k.type[0]); out.push([Math.round(n), p.join('/'), Object.keys(q.attributes).join(',').slice(0, 60)]); });
  return out.sort((a, c) => c[0] - a[0]).slice(0, 26);
})).map((q) => q.join('  ')).join('\n')); await b.close(); await server.close();
