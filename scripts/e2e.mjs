// Prueba el archivo final tal como lo abrirá una persona: teclado en escritorio y táctil en iPhone emulado.
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const url = 'file://' + resolve('jugar/vertiente.html');
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ok = (c, m) => { console.log(c ? 'OK  ' : 'MAL ', m); if (!c) process.exitCode = 1; };
const open = async (o) => {
  const c = await b.newContext(o), p = await c.newPage();
  p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && p.errs.push(m.text()));
  await p.goto(url + '?q=baja&fixed&dev'); await p.waitForSelector('#go:not([disabled])', { timeout: 90000 });
  return p;
};
const st = (p) => p.evaluate(() => ({ s: game.state, v: game.phys.speed, x: game.phys.pos.x, z: game.phys.pos.z, h: game.phys.heading, m: game.phys.mode }));
// espera en segundos DE JUEGO: con render por software el reloj real no vale
const gs = (p, sec) => p.evaluate((n) => { window._t = game.G.uTime.value + n; }, sec).then(() => p.waitForFunction(() => game.G.uTime.value >= window._t, null, { timeout: 60000 }));
const desk = async () => {
  const p = await open({ viewport: { width: 320, height: 200 } });
  await p.click('#go'); ok((await st(p)).s === 'run', 'botón empieza la bajada');
  await p.keyboard.down('ArrowUp'); await gs(p, 3); let a = await st(p); ok(a.v > 2, `remar con ↑ arranca (${a.v.toFixed(1)} m/s)`);
  await p.keyboard.up('ArrowUp'); await p.keyboard.down('ArrowRight'); await gs(p, 1.5); let c = await st(p); ok(c.h > a.h + 0.05, '→ gira a la derecha'); await p.keyboard.up('ArrowRight');
  await p.keyboard.press('p'); await p.waitForTimeout(300); a = await st(p); await p.waitForTimeout(500); c = await st(p); ok(a.s === 'pause' && a.z === c.z, 'pausa congela'); await p.click('#go');
  await p.waitForTimeout(200); ok((await st(p)).s === 'run', 'reanuda');
  await p.keyboard.press('r'); await p.waitForTimeout(100); ok(Math.abs((await st(p)).z - 25) < 1, 'R vuelve a la cima');
  await p.evaluate(() => { game.phys.reset(0, -1210, 0); game.phys.vel.set(0, -1, -14); }); await gs(p, 3.2);
  ok((await st(p)).s === 'done', 'llegar abajo muestra resultados'); ok(await p.isVisible('#res'), 'resultados visibles');
  await p.keyboard.press('r'); await p.waitForTimeout(200); ok((await st(p)).s === 'run', 'R tras acabar reinicia');
  ok(!p.errs.length, 'sin errores (escritorio) ' + p.errs.join('|'));
  await p.close();
};
const crash = async () => {
  const p = await open({ viewport: { width: 160, height: 100 } }); await p.click('#go'); let a;
  await p.evaluate(() => { const t = game.forest.trees.find((t) => Math.abs(t.x) < 200 && t.z < -400 && t.z > -500 && t.s > 0.8 && t.kind < 5); game.phys.reset(t.x, t.z + 3, 0); game.phys.vel.set(0, -2, -12); });
  await gs(p, 0.6); a = await st(p); ok(/fall|getup/.test(a.m), 'chocar con un árbol tira al suelo'); await p.evaluate(() => { game.manual(true); game.sim(5, {}); }); ok((await st(p)).m === 'ski', 'se levanta y sigue');
  ok(!p.errs.length, 'sin errores (choque) ' + p.errs.join('|')); await p.close();
};
const phone = async () => {
  const p = await open({ ...devices['iPhone 13'], defaultBrowserType: undefined, deviceScaleFactor: 1 });
  await p.tap('#go'); await p.waitForTimeout(200); ok((await st(p)).s === 'run', 'táctil: empieza');
  ok(await p.isVisible('#bBrake'), 'táctil: botones visibles');
  const c = await p.context().newCDPSession(p), box = await p.locator('#bTuck').boundingBox();
  const T = { x: box.x + 30, y: box.y + 30, id: 1 }, s = { x: 90, y: 600, id: 2 };
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [T] }); await gs(p, 3.5);
  const a = await st(p); ok(a.v > 1.5, `táctil: Bola rema (${a.v.toFixed(1)} m/s)`);
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [T, s] });
  await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [T, { ...s, x: 30 }] }); await gs(p, 1.5);
  await p.screenshot({ path: 'shots/iphone.png' });
  ok((await st(p)).h < a.h - 0.05, 'táctil: arrastrar a la izquierda gira a la izquierda');
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  ok(!p.errs.length, 'sin errores (iPhone) ' + p.errs.join('|'));
  await p.close();
};
const only = process.argv[2];
await Promise.all(Object.entries({ desk, phone, crash }).filter(([n]) => !only || n === only).map(([, f]) => f()));
await b.close();
