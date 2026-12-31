// Medidas dentro del juego: deslizamiento de los pies al andar y peso de la escena. Uso: node scripts/medidas.mjs <pies|carga> [alta|media|baja] [antiguo]
import { createRequire } from 'node:module'; import { createServer } from 'vite';
const { chromium } = createRequire(import.meta.url)('playwright'), what = process.argv[2] ?? 'pies';
const server = await createServer({ server: { port: 0, hmr: false }, logLevel: 'error' }); await server.listen();
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await b.newPage({ viewport: { width: 320, height: 200 } }), errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => m.type() === 'error' && errs.push(m.text().slice(0, 300)));
await page.goto(`${server.resolvedUrls.local[0]}?dev&fixed&q=${what === 'carga' ? process.argv[3] ?? 'alta' : 'baja'}${process.argv[4] ? '&heli=' + process.argv[4] : ''}`); await page.waitForFunction(() => window.game?.state === 'menu', null, { timeout: 80000 });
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
if (what === 'carga') for (const [n, p] of [['base', null], ['pista', [-420, 'ski']], ['bosque', [-300, 'ski']], ['heli-cerca', ['h', 'cerca']], ['heli-vuelo', ['h', 'vuelo']], ['heli-posandose', ['h', 'baja']]]) console.log(n, await page.evaluate((p) => { const G = window.game; if (p?.[0] === 'h') { const g = G.g, h = g.heli; if (p[1] === 'cerca') { G.flight(); G.advance(1 / 60); } else { if (g.mode !== 'fly') { g.board(); h.engine = h.rpm = 1; h.state = 'listo'; h.t = 0; h.send(-106, -924); } for (let i = 0; i < 9000 && !(p[1] === 'vuelo' ? h.speed > 24 : h.phase === 'descenso' && h.agl < 3); i++) { h.advance(1 / 60); if (h.phase === 'descenso') h.fx.update(1 / 60, h, g.d.spray, h.pos); } G.chase.snapHeli(h); for (let i = 0; i < 40; i++) G.chase.heli(1 / 20, h); } } else if (p) { G.free(); G.phys.reset(n(p[0]), p[0], 0); } function n() { return p[0] === -300 ? 100 : 0; } G.advance(1 / 60); G.present(1 / 60); G.advance(1 / 60); const gl = G.renderer.getContext(), px = new Uint8Array(4), T = []; for (let i = 0; i < 6; i++) { const a = performance.now(); G.present(1 / 60); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); T.push(performance.now() - a); } T.sort((a, b) => a - b); G.renderer.info.autoReset = false; G.renderer.info.reset(); G.present(1 / 60); const r = G.renderer.info.render; return `${r.calls} llamadas · ${(r.triangles / 1000).toFixed(0)}k triángulos · ${T[2].toFixed(0)} ms por software · ${G.renderer.info.memory.textures} texturas`; }, p));
console.log(errs.length ? 'ERRORES ' + errs : 'sin errores'); await b.close(); await server.close();
