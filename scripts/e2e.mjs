// Prueba el archivo final tal como lo abrirá una persona: teclado en escritorio y táctil en iPhone emulado.
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const url = 'file://' + resolve('jugar/mountain-rescue.html');
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ok = (c, m) => { console.log(c ? 'OK  ' : 'MAL ', m); if (!c) process.exitCode = 1; };
const open = async (o) => {
  const c = await b.newContext(o), p = await c.newPage();
  p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && p.errs.push(m.text()));
  await p.goto(url + '?q=baja&fixed&dev'); await p.waitForSelector('#go:not([disabled])', { timeout: 90000 });
  return p;
};
const st = (p) => p.evaluate(() => ({ s: game.state, mode: game.g.mode, v: game.g.speed, x: game.g.pos.x, z: game.g.pos.z, h: game.g.heading, m: game.phys.mode, bag: game.g.bag, goal: document.querySelector('#goal').textContent, act: document.querySelector('#actT').textContent, open: game.hud.open, by: game.g.sled.by, mission: game.g.mission?.id }));
// espera en segundos DE JUEGO: con render por software el reloj real no vale
const gs = (p, sec) => p.evaluate((n) => { window._t = game.G.uTime.value + n; }, sec).then(() => p.waitForFunction(() => game.G.uTime.value >= window._t, null, { timeout: 60000 }));
const put = (p, x, z, h) => p.evaluate(([x, z, h]) => { game.g.walk.place(x, z, h); game.chase.snapWalk(game.g.walk); }, [x, z, h]);
const desk = async () => {
  const p = await open({ viewport: { width: 320, height: 200 } }); let a, c;
  await p.click('#go'); a = await st(p); ok(a.s === 'run' && a.mode === 'walk', 'el turno empieza a pie, en la base');
  await p.keyboard.down('KeyW'); await gs(p, 1.5); await p.keyboard.up('KeyW'); c = await st(p); ok(c.x < a.x - 1.2, 'W anda hacia la puerta');

  const spot = await p.evaluate(() => { const h = game.g; const s = h.spot('locker'); h.walk.place(s.x, s.z, 0); return s.label; });
  await gs(p, 0.3); await p.keyboard.press('KeyE', { delay: 250 }); await gs(p, 0.3); a = await st(p); ok(a.bag, `taquilla: E coge la mochila (${spot})`);
  await p.waitForFunction(() => document.querySelector('#bRadio').classList.contains('ring'), null, { timeout: 60000 }); ok(true, 'la radio suena sola');
  await p.keyboard.press('KeyR'); await gs(p, 0.4); a = await st(p); ok(a.mission === 'esquiador', 'contestar con R abre el primer aviso');
  await p.keyboard.press('KeyM'); await p.waitForSelector('#sheetMap', { state: 'visible', timeout: 5000 }); ok((await st(p)).open, 'M abre el plano'); await p.keyboard.press('KeyM'); await p.waitForTimeout(200); ok(!(await st(p)).open, 'M lo cierra');
  ok(!p.errs.length, 'sin errores (base) ' + p.errs.join('|')); await p.close();
};
const ski = async () => {
  const p = await open({ viewport: { width: 200, height: 130 } }); let a, c; await p.evaluate(() => game.begin());
  await put(p, -39, 30, 0); await p.keyboard.press('KeyF', { delay: 60 }); await gs(p, 0.3); ok((await st(p)).mode === 'ski', 'F pone los esquís');
  await p.keyboard.down('ArrowUp'); await gs(p, 3); a = await st(p); ok(a.v > 1.5, `↑ arranca (${a.v.toFixed(1)} m/s)`);
  await p.keyboard.up('ArrowUp'); await p.keyboard.down('ArrowRight'); await gs(p, 1.5); c = await st(p); ok(c.h > a.h + 0.05, '→ gira a la derecha'); await p.keyboard.up('ArrowRight');
  await p.keyboard.press('p'); await p.waitForTimeout(300); a = await st(p); await p.waitForTimeout(500); c = await st(p); ok(a.s === 'pause' && a.z === c.z, 'pausa congela');
  await p.keyboard.press('p'); await p.waitForTimeout(200); ok((await st(p)).s === 'run', 'reanuda');
  ok(!p.errs.length, 'sin errores (escritorio) ' + p.errs.join('|')); await p.close();
};
const free = async () => {
  const p = await open({ viewport: { width: 200, height: 130 } }); let a;
  await p.click('#alt', { force: true }); ok((await st(p)).mode === 'ski', 'bajada libre empieza esquiando');
  await p.evaluate(() => { const t = game.forest.trees.find((t) => Math.abs(t.x) < 200 && t.z < -400 && t.z > -500 && t.s > 0.8 && t.kind < 5); game.phys.reset(t.x, t.z + 3, 0); game.phys.vel.set(0, -2, -12); });
  await gs(p, 0.6); a = await st(p); ok(/fall|getup/.test(a.m), 'chocar con un árbol tira al suelo');
  await p.evaluate(() => { game.manual(true); game.sim(5, {}); game.manual(false); }); ok((await st(p)).m === 'ski', 'se levanta y sigue');
  await p.evaluate(() => { game.phys.reset(0, -1210, 0); game.phys.vel.set(0, -1, -14); }); await p.waitForFunction(() => game.state === 'done', null, { timeout: 40000 });
  await p.waitForSelector('#sheetS', { state: 'visible', timeout: 5000 }); ok(true, 'llegar abajo muestra resultados');
  ok(!p.errs.length, 'sin errores (bajada) ' + p.errs.join('|')); await p.close();
};
const phone = async () => {
  const p = await open({ ...devices['iPhone 13'], defaultBrowserType: undefined, deviceScaleFactor: 1 });
  await p.tap('#go'); await p.waitForTimeout(200); let a = await st(p); ok(a.s === 'run', 'táctil: empieza');
  const c = await p.context().newCDPSession(p), ev = (type, touchPoints) => c.send('Input.dispatchTouchEvent', { type, touchPoints }), s = { x: 90, y: 560, id: 2 };
  await ev('touchStart', [s]); await ev('touchMove', [{ ...s, y: 500 }]); await gs(p, 1.4); await ev('touchEnd', []);
  let q = await st(p); ok(q.x < a.x - 1, 'táctil: palanca hacia delante anda');
  const y0 = await p.evaluate(() => game.chase.heading); await ev('touchStart', [{ x: 300, y: 430, id: 3 }]); await ev('touchMove', [{ x: 230, y: 430, id: 3 }]); await gs(p, 0.3); await ev('touchEnd', []);
  ok(Math.abs(await p.evaluate(() => game.chase.heading) - y0) > 0.1, 'táctil: arrastrar a la derecha mueve la cámara');
  await put(p, -39, 30, 0); await gs(p, 0.3); await p.tap('#bSwap'); await gs(p, 0.3); ok((await st(p)).mode === 'ski', 'táctil: botón de esquís');
  const box = await p.locator('#bTuck').boundingBox(), T = { x: box.x + 30, y: box.y + 30, id: 1 };
  await ev('touchStart', [T]); await gs(p, 3.5); a = await st(p); ok(a.v > 1.2, `táctil: Bola rema (${a.v.toFixed(1)} m/s)`);
  await ev('touchStart', [T, s]); await ev('touchMove', [T, { ...s, x: 30 }]); await gs(p, 1.5);
  ok((await st(p)).h < a.h - 0.05, 'táctil: izquierda gira a la izquierda'); await ev('touchEnd', []);
  await p.evaluate(() => { const g = game.g; game.phys.vel.set(0, 0, 0); g.skisOff(); g.walk.place(g.moto.pos.x, g.moto.pos.z + 1.2, 0); }); await gs(p, 0.3); await p.tap('#act'); await gs(p, 0.3); ok((await st(p)).mode === 'drive', 'táctil: el botón de acción sube a la moto');
  const over = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth); ok(!over, 'táctil: nada se sale de la pantalla');
  ok(!p.errs.length, 'sin errores (iPhone) ' + p.errs.join('|')); await p.close();
};
const only = process.argv[2];
await Promise.all(Object.entries({ desk, ski, phone, free }).filter(([n]) => !only || n === only).map(([, f]) => f().catch((e) => ok(false, `${f.name}: ${e.message.slice(0, 300)}`))));
await b.close();
