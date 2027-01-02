// Prueba el archivo final tal como lo abrirá una persona: teclado en escritorio y táctil en iPhone emulado.
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const url = 'file://' + resolve('jugar/mountain-rescue.html');
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ok = (c, m) => { console.log(c ? 'OK  ' : 'MAL ', m); if (!c) process.exitCode = 1; };
const open = async (o, init) => {
  const c = await b.newContext(o), p = await c.newPage(); if (init) await p.addInitScript(...init);
  p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && p.errs.push(m.text()));
  await p.goto(url + '?q=baja&fixed&dev'); await p.waitForSelector('#menu[data-listo]', { timeout: 90000 });
  return p;
};
const st = (p) => p.evaluate(() => ({ s: game.state, mode: game.g.mode, v: game.g.speed, x: game.g.pos.x, z: game.g.pos.z, h: game.g.heading, m: game.phys.mode, bag: game.g.bag, goal: document.querySelector('#goal').textContent, act: document.querySelector('#actT').textContent, open: game.hud.open, by: game.g.sled.by, mission: game.g.mission?.id }));
// espera en segundos DE JUEGO: con render por software el reloj real no vale
const gs = (p, sec) => p.evaluate((n) => { window._t = game.G.uTime.value + n; }, sec).then(() => p.waitForFunction(() => game.G.uTime.value >= window._t, null, { timeout: 60000 }));
const put = (p, x, z, h) => p.evaluate(([x, z, h]) => { game.g.walk.place(x, z, h); game.chase.snapWalk(game.g.walk); }, [x, z, h]);
const desk = async () => {
  const p = await open({ viewport: { width: 320, height: 200 } }); let a, c;
  await p.click('#go', { force: true }); a = await st(p); ok(a.s === 'run' && a.mode === 'walk' && await p.evaluate(() => !!game.g.indoors), 'el turno empieza a pie, dentro de la base'); ok(await p.evaluate(() => ![...document.querySelectorAll('button')].some((b) => /bajada/i.test(b.textContent))), 'no hay ninguna bajada suelta en los menús'); await put(p, -35.5, 40, -Math.PI / 2); a = await st(p);
  await p.keyboard.down('KeyW'); await gs(p, 1.5); await p.keyboard.up('KeyW'); c = await st(p); ok(c.x < a.x - 1.2, 'W anda hacia la puerta');

  const spot = await p.evaluate(() => { const h = game.g; const s = h.spot('locker'); h.walk.place(s.x, s.z, 0); return s.label; });
  await gs(p, 0.3); await p.keyboard.press('KeyE', { delay: 250 }); await gs(p, 0.3); a = await st(p); ok(a.bag, `taquilla: E coge la mochila (${spot})`);
  await p.waitForFunction(() => document.querySelector('#bRadio').classList.contains('ring'), null, { timeout: 60000 }); ok(true, 'la radio suena sola');
  await p.keyboard.press('KeyR'); await gs(p, 0.4); ok(await p.evaluate(() => game.hud.asking), 'R contesta y Central espera respuesta'); await p.keyboard.press('Digit1'); await gs(p, 0.4); a = await st(p); ok(a.mission === 'esquiador', 'la tecla 1 acepta el aviso');
  await p.keyboard.press('KeyM'); await p.waitForSelector('#sheetMap', { state: 'visible', timeout: 5000 }); ok((await st(p)).open, 'M abre el plano'); await p.keyboard.press('KeyM'); await p.waitForTimeout(200); ok(!(await st(p)).open, 'M lo cierra');
  ok(!p.errs.length, 'sin errores (base) ' + p.errs.join('|')); await p.close();
};
const ski = async () => {
  const p = await open({ viewport: { width: 200, height: 130 } }); let a, c; await p.evaluate(() => game.begin());
  await put(p, -39, 30, 0); await p.keyboard.press('KeyF', { delay: 60 }); await gs(p, 1.3); ok((await st(p)).mode === 'ski', 'F pone los esquís');
  await p.keyboard.down('ArrowUp'); await gs(p, 3); a = await st(p); ok(a.v > 1.5, `↑ arranca (${a.v.toFixed(1)} m/s)`);
  await p.keyboard.up('ArrowUp'); await p.keyboard.down('ArrowRight'); await gs(p, 1.5); c = await st(p); ok(c.h > a.h + 0.05, '→ gira a la derecha'); await p.keyboard.up('ArrowRight');
  await p.keyboard.press('p'); await p.waitForTimeout(300); a = await st(p); await p.waitForTimeout(500); c = await st(p); ok(a.s === 'pause' && a.z === c.z, 'pausa congela');
  await p.keyboard.press('p'); await p.waitForTimeout(200); ok((await st(p)).s === 'run', 'reanuda');
  ok(!p.errs.length, 'sin errores (escritorio) ' + p.errs.join('|')); await p.close();
};
const free = async () => {
  const p = await open({ viewport: { width: 200, height: 130 } }); let a;
  await p.evaluate(() => game.free()); ok((await st(p)).mode === 'ski', 'descenso de prueba');
  await p.evaluate(() => { const t = game.forest.trees.find((t) => Math.abs(t.x) < 200 && t.z < -400 && t.z > -500 && t.s > 0.8 && t.kind < 5); game.phys.reset(t.x, t.z + 3, 0); game.phys.vel.set(0, -2, -12); });
  await gs(p, 0.6); a = await st(p); ok(/fall|getup/.test(a.m), 'chocar con un árbol tira al suelo');
  await p.evaluate(() => { game.manual(true); const g = game.g; game.sim(6, {}); window.LAY = game.phys.mode; g.recover(); game.sim(7, {}); g.spill.clear(); g.set('ski'); game.manual(false); }); ok(await p.evaluate(() => LAY) === 'down', 'se queda en el suelo'); ok((await st(p)).m === 'ski', 'se levanta cuando lo pides y sigue');
  await p.evaluate(() => { game.phys.reset(0, -1210, 0); game.phys.vel.set(0, -1, -14); }); await p.waitForFunction(() => game.g.pos.z < -1236, null, { timeout: 40000 }); ok((await st(p)).s === 'run', 'llegar abajo no corta la partida');
  ok(!p.errs.length, 'sin errores (bajada) ' + p.errs.join('|')); await p.close();
};
const phone = async () => {
  const p = await open({ ...devices['iPhone 13'], defaultBrowserType: undefined, deviceScaleFactor: 1 });
  const gs = (p, sec) => p.evaluate((s) => game.step(s), sec); await p.tap('#go'); await p.waitForTimeout(200); let a = await st(p); ok(a.s === 'run', 'táctil: empieza'); await put(p, -35.5, 40, -Math.PI / 2); a = await st(p); const man = (v) => p.evaluate((v) => game.manual(v), v), tap = async (q) => { await man(false); await p.waitForTimeout(500); await p.tap(q); await p.waitForTimeout(500); await man(true); }; /* Chrome solo entrega los toques si el juego pinta */ await man(true);
  const c = await p.context().newCDPSession(p), ev = (type, touchPoints) => c.send('Input.dispatchTouchEvent', { type, touchPoints }), s = { x: 90, y: 560, id: 2 };
  await ev('touchStart', [s]); await ev('touchMove', [{ ...s, y: 500 }]); await gs(p, 1.4); await ev('touchEnd', []);
  let q = await st(p); ok(q.x < a.x - 1, 'táctil: palanca hacia delante anda');
  const y0 = await p.evaluate(() => game.chase.heading); await ev('touchStart', [{ x: 300, y: 430, id: 3 }]); await ev('touchMove', [{ x: 230, y: 430, id: 3 }]); await gs(p, 0.3); await ev('touchEnd', []);
  ok(Math.abs(await p.evaluate(() => game.chase.heading) - y0) > 0.1, 'táctil: arrastrar a la derecha mueve la cámara');
  await put(p, -39, 30, 0); await gs(p, 0.3); await tap('#bSwap'); await gs(p, 1.3); ok((await st(p)).mode === 'ski', 'táctil: botón de esquís');
  const box = await p.locator('#bTuck').boundingBox(), T = { x: box.x + 30, y: box.y + 30, id: 1 };
  await ev('touchStart', [T]); await gs(p, 3.5); a = await st(p); ok(a.v > 1.2, `táctil: Bola rema (${a.v.toFixed(1)} m/s)`);
  await ev('touchStart', [T, s]); await ev('touchMove', [T, { ...s, x: 30 }]); await gs(p, 1.5);
  ok((await st(p)).h < a.h - 0.05, 'táctil: izquierda gira a la izquierda'); await ev('touchEnd', []);
  await p.evaluate(() => { const g = game.g; game.phys.vel.set(0, 0, 0); g.skisOff(); g.walk.place(g.moto.pos.x, g.moto.pos.z + 1.2, 0); }); await gs(p, 0.3); await tap('#act'); await gs(p, 0.3); ok((await st(p)).mode === 'drive', 'táctil: el botón de acción sube a la moto');
  const over = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth); ok(!over, 'táctil: nada se sale de la pantalla');
  ok(!p.errs.length, 'sin errores (iPhone) ' + p.errs.join('|')); await p.close();
};
// DualSense SIMULADO: comprueba nuestro código, no el mando físico
const FAKE = (raw) => {
  const g = { id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 18 }, () => ({ pressed: false, value: 0 })) };
  if (raw) Object.assign(g, { id: '054c-0ce6-DualSense Wireless Controller', mapping: '', axes: [0, 0, 0, 0, 0, 0, 0, 0, 0, 1.2857], buttons: Array.from({ length: 14 }, () => ({ pressed: false, value: 0 })) });
  window.fake = { g, on: false, set(i, v) { g.buttons[i] = { pressed: v > 0.1, value: v }; } };
  navigator.getGamepads = () => [window.fake.on ? g : null, null, null, null];
};
const pad = async (raw = false) => {
  const p = await open({ viewport: { width: 640, height: 400 } }, [FAKE, raw]); let a, c; const T = raw ? 'sin remapear: ' : 'mando: ';
  const I = raw ? { x: 1, o: 2, sq: 0, tri: 3, opt: 9, r3: 11, up: null } : { x: 0, o: 1, sq: 2, tri: 3, opt: 9, r3: 11 };
  const set = (i, v) => p.evaluate(([i, v]) => fake.set(i, v), [i, v]), ax = (i, v) => p.evaluate(([i, v]) => { fake.g.axes[i] = v; }, [i, v]);
  const gs = (p, sec) => p.evaluate((s) => game.step(s), sec), tick = (n = 3) => gs(p, n / 60);
  await p.evaluate(() => game.manual(true));
  const press = async (i) => { await set(i, 1); await tick(); await set(i, 0); await tick(); };
  const L2 = (v) => (raw ? ax(3, v * 2 - 1) : set(6, v)), R2 = (v) => (raw ? ax(4, v * 2 - 1) : set(7, v)), RX = 2;
  const txt = () => p.textContent('#padBtn');
  ok(/sin detectar/.test(await txt()), T + 'antes de la primera pulsación lo explica'); await p.evaluate(() => { fake.on = true; }); await tick(); ok(/DualSense conectado/.test(await txt()), T + 'lo detecta');
  if (!raw) {
    await p.click('#confBtn'); await p.click('#padBtn'); await ax(0, 0.7); await set(4, 1); await tick(5); await p.waitForTimeout(400); await p.screenshot({ path: 'shots/mando.png' });
    ok(await p.evaluate(() => document.querySelector('#padB .on')?.textContent === 'L1'), T + 'la pantalla de prueba marca lo pulsado'); await ax(0, 0); await set(4, 0); await tick(); await press(I.o); ok(!(await p.evaluate(() => game.pads.open)), T + '○ cierra la pantalla'); await press(I.o); ok(!(await p.$('#conf.on')), T + '○ otra vez cierra los ajustes');
    await p.evaluate(() => document.activeElement.blur());
  }
  await press(I.x); a = await st(p); ok(a.s === 'run' && a.mode === 'walk', T + '✕ en el menú empieza el turno en la base'); await p.evaluate(() => { game.free(); game.g.free = null; game.g.callT = 1e9; }); a = await st(p); ok(a.m === 'ski', T + 'la ✕ del menú no salta');
  if (raw) { await gs(p, 0.8); ok((await st(p)).v < 0.3, T + 'gatillos sin tocar no reman'); await L2(0); }
  await R2(1); await gs(p, 3); a = await st(p); ok(a.v > 2, T + `R2 arranca (${a.v.toFixed(1)} m/s)`); await R2(0);
  await ax(0, 0.06); await gs(p, 0.4); ok(await p.evaluate(() => game.input.steer) === 0, T + 'la zona muerta ignora la deriva');
  a = await st(p); await ax(0, 0.8); await gs(p, 1.2); c = await st(p); ok(c.h > a.h + 0.05, T + 'stick izquierdo gira a la derecha'); await ax(0, 0);
  await p.evaluate(() => { game.phys.reset(0, -300, 0); game.phys.vel.set(0, -2, -12); }); a = await st(p); await L2(1); await gs(p, 2); c = await st(p); ok(c.v < a.v * 0.65, T + `L2 frena (${a.v.toFixed(0)} → ${c.v.toFixed(1)} m/s)`); await L2(0);
  await p.evaluate(() => { game.phys.reset(0, -300, 0); game.phys.vel.set(0, -1, -8); window.air = 0; const o = game.phys.step.bind(game.phys); game.phys.step = (d, c) => { o(d, c); if (game.phys.mode === 'air') window.air += d; }; }); await set(I.x, 1); await gs(p, 0.4); await set(I.x, 0); await gs(p, 0.8); ok(await p.evaluate(() => air) > 0.15, T + '✕ salta');
  const off = () => p.evaluate(() => game.chase.off); await ax(RX, 1); await gs(p, 0.4); const o1 = await off(); ok(o1 > 0.2, T + 'stick derecho mueve la cámara'); await ax(RX, 0); await press(I.r3); await gs(p, 0.5); ok(Math.abs(await off()) < o1 * 0.2, T + 'R3 la recentra');
  await p.evaluate(() => { game.phys.reset(0, -300, 0); game.phys.vel.set(0, -1, -5); game.phys.crash(3); }); for (let i = 0; i < 200 && !(await p.evaluate(() => game.phys.mode === 'down' && game.phys.modeT > 1)); i++) await gs(p, 0.05); await set(I.o, 1); await tick(); a = await st(p); await set(I.o, 0); ok(a.m === 'getup', T + '○ levanta tras caer');
  for (let i = 0; i < 40 && (await st(p)).m !== 'ski'; i++) await gs(p, 0.25); ok((await st(p)).m === 'ski', T + 'y se puede seguir');
  a = await st(p); await set(I.o, 1); await gs(p, 1.3); await set(I.o, 0); c = await st(p); ok(Math.hypot(c.x - a.x, c.z - a.z) < 30 && c.z < -250, T + '○ mantenido ya no te manda a la cima');
  await press(I.opt); ok((await st(p)).s === 'pause', T + 'Options pausa'); await press(I.opt); ok((await st(p)).s === 'run', T + 'Options reanuda');
  if (!raw) {
    await press(I.opt); await press(13); await press(I.x); await p.waitForTimeout(600); ok(/guardad/i.test(await p.textContent('#saveNow')), T + 'la cruceta y ✕ eligen en la pausa'); await press(I.opt); await p.evaluate(() => game.begin());
    await p.evaluate(() => { const s = game.g.spot('locker'); game.g.walk.place(s.x, s.z, 0); }); await gs(p, 0.3); ok(await p.textContent('#act kbd') === '△', T + 'se enseña △ en la acción'); await press(I.tri); ok((await st(p)).bag, T + '△ interactúa');
  }
  await p.evaluate(() => { fake.on = false; }); await tick(); ok((await st(p)).s === 'pause', T + 'al desconectarse, pausa');
  ok(!p.errs.length, T + 'sin errores ' + p.errs.join('|')); await p.close();
};
const padraw = () => pad(true);
const only = process.argv[2];
await Promise.all(Object.entries({ pad: () => pad(), padraw, desk, ski, phone, free }).filter(([n]) => !only || n === only).map(([, f]) => f().catch((e) => ok(false, `${f.name}: ${e.message.slice(0, 300)}`))));
await b.close();
