// Medidas dentro del juego: deslizamiento de los pies al andar y peso de la escena. Uso: node scripts/medidas.mjs <pies|carga>
import { createRequire } from 'node:module'; import { createServer } from 'vite';
const { chromium } = createRequire(import.meta.url)('playwright'), what = process.argv[2] ?? 'pies';
const server = await createServer({ server: { port: 0, hmr: false }, logLevel: 'error' }); await server.listen();
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await b.newPage({ viewport: { width: 320, height: 200 } }), errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => m.type() === 'error' && errs.push(m.text().slice(0, 300)));
await page.goto(`${server.resolvedUrls.local[0]}?dev&fixed&q=${what === 'carga' ? 'alta' : 'baja'}`); await page.waitForFunction(() => window.game?.state === 'menu', null, { timeout: 80000 });
console.log(JSON.stringify(await page.evaluate(async (what) => {
  const G = window.game, g = G.g; G.manual(true); G.begin(); const I = G.input; I.poll = () => {};
  if (what === 'pies') {
    const { Walk } = await import('/src/player/walker.ts'); void Walk; const res = {}, w = g.walk;
    for (const [name, f, run] of [['anda', () => [1, 0], false], ['corre', () => [1, 0], true], ['gira', (t) => [Math.cos(t * 1.4), Math.sin(t * 1.4)], false], ['media vuelta', (t) => [t % 3 < 1.5 ? 1 : -1, 0], false]]) {
      w.place(-30, 20, Math.PI / 2); let slip = 0, n = 0, worst = 0, vmax = 0, low = 9; const last = [null, null];
      for (let t = 0; t < 7; t += 1 / 60) { const [x, z] = f(t); w.step(1 / 60, x * 0.7, z * 0.7, run); g.d.rig.walk(1 / 60, w); vmax = Math.max(vmax, w.speed);
        const fe = ['L', 'R'].map((S) => { const q = g.d.model.bones['foot' + S].position, o = g.d.rig.origin; return [q.x + o.x, q.y + o.y - G.field.height(q.x + o.x, q.z + o.z), q.z + o.z]; });
// se mide el hueso ya resuelto, cuando la suela está plana (sin contar cómo rueda el talón o la punta)
        g.d.rig.grd.forEach((q, i) => { const c = fe[i], flat = q.down && c[1] < low + 0.012; if (t < 0.6) low = Math.min(low, c[1]); if (t > 1 && flat && last[i]) { const d = Math.hypot(c[0] - last[i][0], c[2] - last[i][2]); slip += d; worst = Math.max(worst, d); n++; } last[i] = flat ? c : null; }); }
      res[name] = { velocidad: +vmax.toFixed(2), deslizaMediaMm: +(slip / n * 1000).toFixed(2), peorMm: +(worst * 1000).toFixed(1) };
    } return res;
  }
  return null;
}, what)));
if (what === 'carga') for (const [n, p] of [['base', null], ['pista', [-420, 'ski']], ['bosque', [-300, 'ski']]]) console.log(n, await page.evaluate((p) => { const G = window.game; if (p) { G.free(); G.phys.reset(n(p[0]), p[0], 0); } function n() { return p[0] === -300 ? 100 : 0; } G.advance(1 / 60); G.present(1 / 60); G.advance(1 / 60); G.renderer.info.autoReset = false; G.renderer.info.reset(); G.present(1 / 60); const r = G.renderer.info.render; return `${r.calls} llamadas · ${(r.triangles / 1000).toFixed(0)}k triángulos`; }, p));
console.log(errs.length ? 'ERRORES ' + errs : 'sin errores'); await b.close(); await server.close();
