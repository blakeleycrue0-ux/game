// Jornada completa: apertura, cierre, barrido y día siguiente. El reloj se adelanta; lo demás pasa como en el juego.
import { createRequire } from 'node:module';
import { createServer } from 'vite';
const { chromium } = createRequire(import.meta.url)('playwright');
const server = await createServer({ server: { port: 0, hmr: false }, logLevel: 'error' }); await server.listen();
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await b.newPage({ viewport: { width: 64, height: 48 } }), errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => m.type() === 'error' && errs.push(m.text().slice(0, 300)));
await page.goto(`${server.resolvedUrls.local[0]}?dev&fixed&q=baja`); await page.waitForFunction(() => window.game?.state === 'menu', null, { timeout: 60000 });
const r = await page.evaluate(async () => {
  const G = game, g = G.g, I = G.input, V = g.skiers, out = [], ok = (n, v, x = '') => out.push([!!v, n, String(x)]); G.manual(true); G.begin(); I.poll = () => {}; g.callT = 1e9; g.bag = true;
  let K = 0; const run = async (s) => { for (let k = 0; k < s * 20; k++) { G.advance(0.05); if (++K % 200 === 0) { G.present(0.05); await new Promise((q) => setTimeout(q)); } } }, set = (o) => Object.assign(I, { x: 0, y: 0, act: false, run: false, steer: 0, brake: 0, tuck: 0 }, o);
  ok('antes de abrir no se admite público', G.day.hour < 9 && (await run(1), !V.open)); G.day.hour = 9; await run(1); ok('abre a las 9', V.open);
  const n0 = G.day.night, s0 = G.G.uSunDir.value.clone(); G.day.hour = 14; await run(1); G.present(0.01); ok('el sol se ha movido', s0.distanceTo(G.G.uSunDir.value) > 0.5); ok('de día es de día', n0 < 0.05);
  G.day.hour = 16.5; await run(2); G.day.hour = 16.75; await run(1); ok('Central pregunta quién hace el barrido', G.hud.asking); G.hud.pick(0); await run(1); ok('cierra y pide el barrido', !V.open && /barrido: tramo alto/.test(g.goalText), g.goalText);
  g.walk.place(0, 10, 0); g.skisOn(); let t = 0; const { pisteAt } = await import('/src/world/layout.ts');
  for (; t < 300 && /barrido/.test(g.goalText); t += 0.1) { const p = g.pos, z = p.z - 12, a = Math.atan2(pisteAt(z)[0] - p.x, 12) - g.heading; set({ steer: Math.max(-1, Math.min(1, a * 2.3)), brake: g.speed > 13 ? 1 : 0, tuck: g.speed < 5 ? 1 : 0 }); g.recover(); if (g.mode === 'walk') { g.spill.clear(); g.skisOn(); } await run(0.1); }
  ok('barrido terminado esquiando', /termina la jornada/.test(g.goalText), `${t.toFixed(0)} s · ${G.day.clock}`); set({});
  set({ brake: 1 }); await run(8); set({}); g.swap(); ok('se quita los esquís', g.mode === 'walk', g.mode); await run(240); ok('los visitantes se van a casa', V.list.every((p) => /marcha|casa|esqui|viaja|baja|descansa|prepara/.test(p.state)) && V.list.some((p) => /casa|marcha/.test(p.state)), V.list.map((p) => p.state).join(' '));
  G.day.hour = 21; await run(1); G.present(0.01); ok('noche con luces y frontal', G.day.night > 0.95 && G.G.uHead.value.w > 0, G.day.night);
  g.walk.place(-60.4, 43.2, 0); await run(0.5); ok('se puede terminar la jornada', g.cur?.label === 'Terminar la jornada', g.cur?.label); set({ act: true }); await run(0.1); set({}); await run(0.1);
  ok('resumen del día', G.hud.open && /Fin de la jornada/.test(document.querySelector('#sheetT')?.textContent ?? document.body.textContent)); [...document.querySelectorAll('#sheetO button')].find((q) => /siguiente/.test(q.textContent))?.click(); await run(3);
  ok('amanece el día siguiente', G.day.hour > 8.6 && G.day.hour < 9 && !g.bag && G.day.night < 0.2, G.day.clock); G.day.hour = 9; await run(150); ok('vuelven los visitantes', V.list.filter((p) => !/casa|marcha/.test(p.state)).length > V.list.length / 2, V.list.map((p) => p.state).join(' '));
  return out;
});
for (const [v, n, x] of r) console.log(v ? 'OK  ' : 'MAL ', n, x); if (errs.length) console.log(errs.join('\n')); console.log(r.filter((q) => q[0]).length + '/' + r.length);
await b.close(); await server.close(); process.exit(errs.length || r.some((q) => !q[0]) ? 1 : 0);
