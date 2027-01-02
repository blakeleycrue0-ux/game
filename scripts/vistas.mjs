// Vistas libres del mundo para revisar edificios: node scripts/vistas.mjs --out=dir 'nombre|x,y,z|tx,ty,tz|hora|fov' … (alturas sobre el suelo)
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) ?? `--${k}=${d}`).split('=')[1], out = arg('out', 'shots'), [w, h] = arg('size', '1280x720').split('x').map(Number); mkdirSync(out, { recursive: true });
let url = arg('url', ''), server; if (!url) { const { createServer } = await import('vite'); server = await createServer({ server: { port: 0, hmr: false }, logLevel: 'error' }); await server.listen(); url = server.resolvedUrls.local[0]; }
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), page = await b.newPage({ viewport: { width: w, height: h } });
page.on('console', (m) => { if (m.type() === 'error') console.log('[error]', m.text().slice(0, 1200)); }); page.on('pageerror', (e) => console.log('[pageerror]', e.stack?.slice(0, 600)));
await page.goto(`${url}?dev&fixed&q=${arg('q', 'alta')}`); await page.waitForFunction(() => window.game?.state === 'menu' || !document.getElementById('ms').hidden && /interrumpido/.test(document.getElementById('ms').textContent), null, { timeout: 60000 }); await page.evaluate(() => { game.manual(true); game.free(); game.auto(false); });
for (const a of process.argv.slice(2).filter((q) => q.includes('|'))) {
  const [n, p, t, hour = '12', fov = '60'] = a.split('|'); await page.evaluate(([p, t, hour, fov]) => { const g = game, c = g.cam; p[1] += g.world.height(p[0], p[2]); t[1] += g.world.height(t[0], t[2]); g.day.hour = hour; if (g.g.hour !== undefined) g.g.hour = hour; c.fov = fov; c.updateProjectionMatrix(); g.phys.reset(p[0], p[2], 0); g.chase.update = () => { c.position.set(...p); c.lookAt(...t); c.updateMatrixWorld(); }; g.g.walk?.place(p[0], p[2], 0, p[1]); if (g.mode0 !== 'walk') { g.g.set?.('walk'); } g.sim(window.esperar ?? 0.1); g.day.hour = hour; g.chase.update(); g.present(0.016); g.day.apply?.(0); g.renderer.render(g.scene, c); }, [p.split(',').map(Number), t.split(',').map(Number), +hour, +fov]);
  await page.screenshot({ path: `${out}/${n}.png` }); console.log(n);
}
await b.close(); await server?.close();
