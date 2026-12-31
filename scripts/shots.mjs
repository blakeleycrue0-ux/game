// Capturas reproducibles para revisar la calidad visual. Uso: node scripts/shots.mjs [nombres...] [--q=alta] [--size=1280x720]
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { createServer } from 'vite';
const { chromium } = createRequire(import.meta.url)('playwright');
const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) ?? `--${k}=${d}`).split('=')[1];
const names = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const [w, h] = arg('size', '1280x720').split('x').map(Number);
const out = arg('out', 'shots');
mkdirSync(out, { recursive: true });
const server = await createServer({ server: { port: 0, hmr: false }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|swiftshader/i.test(m.text())) console.log('[' + m.type() + ']', m.text().slice(0, 1500)); });
page.on('pageerror', (e) => console.log('[pageerror]', e.stack?.slice(0, 800)));
const t0 = Date.now();
await page.goto(`${url}?dev&fixed&q=${arg('q', 'alta')}${arg('touch', '') ? '&touch' : ''}`);
await page.waitForFunction(() => window.game?.state === 'menu', null, { timeout: 30000 });
console.log('carga', ((Date.now() - t0) / 1000).toFixed(1), 's');
await page.evaluate(() => game.manual(true));

// coloca al esquiador en z (y desvío lateral) con velocidad y simula unos segundos
const at = (z, dx, v, sec, c, line = 'p') => page.evaluate(([z, dx, v, sec, c, line]) => {
  const g = game; g.begin(); g.auto(false);
  const L = g.lines[line](z)[0], n = g.lines[line](z - 10)[0], hd = Math.atan2(n - L, 10);
  g.phys.reset(L + dx, z, hd);
  g.phys.vel.set(Math.sin(hd) * v, -v * 0.25, -Math.cos(hd) * v);
  g.chase.snap(g.phys);
  if (sec) { if (c) g.sim(sec, c); else { g.auto(true); g.sim(sec); } }
}, [z, dx, v, sec, c, line]);
const cam = (p, t, fov = 55) => page.evaluate(([p, t, fov]) => {
  const g = game, c = g.cam; c.fov = fov; c.updateProjectionMatrix();
  const gy = (q) => g.field.height(q[0], q[2]) + q[1];
  g.chase.update = () => { c.position.set(p[0], gy(p), p[2]); c.lookAt(t[0], gy(t), t[2]); c.updateMatrixWorld(); };
}, [p, t, fov]);
const close = (back, up, side, fov = 40) => page.evaluate(([back, up, side, fov]) => {
  const g = game, c = g.cam, p = g.phys;
  const s = Math.sin(p.heading), k = -Math.cos(p.heading);
  c.fov = fov; c.updateProjectionMatrix();
  g.chase.update = () => { c.position.set(p.pos.x - s * back - k * side, p.pos.y + up, p.pos.z - k * back + s * side); c.lookAt(p.pos.x, p.pos.y + 0.85, p.pos.z); c.updateMatrixWorld(); };
}, [back, up, side, fov]);
if (arg('info', '')) console.log(await page.evaluate(() => {
  const g = game, o = {}, n = (m) => (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3;
  g.forest.lods.forEach((l, i) => l.forEach((k, j) => { o[g.forest.protos[j].name + ' lod' + i] = n(k.mesh); }));
  o.trees = g.forest.trees.length; o.rocks = g.rocks.length;
  o.skier = 0; g.model.root.traverse((m) => { if (m.isMesh) o.skier += n(m); });
  o.backdrop = g.backdrop.group.children.reduce((a, m) => a + n(m), 0);
  o.rockMeshes = g.scene.children[4].children.map((m) => n(m) * m.count | 0).join(',');
  return JSON.stringify(o, null, 1);
}));
if (arg('atlas', '')) {
  const { writeFileSync } = await import('node:fs');
  for (const k of ['atlasA', 'atlasB']) {
    const d = await page.evaluate((k) => { const g = game, rt = g.forest[k], w = rt.width, h = rt.height, b = new Uint8Array(w * h * 4);
      g.renderer.readRenderTargetPixels(rt, 0, 0, w, h, b); const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'), im = x.createImageData(w, h);
      for (let y = 0; y < h; y++) for (let i = 0; i < w * 4; i++) im.data[y * w * 4 + i] = i % 4 === 3 ? 255 : b[(h - 1 - y) * w * 4 + i]; x.putImageData(im, 0, 0); return c.toDataURL('image/png').split(',')[1]; }, k);
    writeFileSync(`${out}/${k}.png`, Buffer.from(d, 'base64'));
  }
}
// pose a pie: figura principal en la cima, sin física
const pose = (act, speed, a, dist, up, look, sec = 1, fov = 32) => page.evaluate(([act, speed, a, dist, up, look, sec, fov]) => {
  const g = game; g.begin(); g.auto(false);
  const x = g.poseAt?.[0] ?? 4, z = g.poseAt?.[1] ?? -14, y = g.field.height(x, z);
  const w = { pos: { x, y, z }, heading: 0.5, speed, act };
  g.rig.update = (dt) => g.rig.walk(dt, w);
  for (let i = 0; i < sec * 60; i++) g.rig.walk(1 / 60, w);
  g.phys.pos.x = x; g.phys.pos.z = z; g.phys.pos.y = y;
  g.chase.update = () => { const c = g.cam; c.fov = fov; c.updateProjectionMatrix(); c.position.set(x + Math.sin(0.5 + a) * dist, y + up, z - Math.cos(0.5 + a) * dist); c.lookAt(x, y + look, z); c.updateMatrixWorld(); };
}, [act, speed, a, dist, up, look, sec, fov]);
const SHOTS = {
  m_frente: () => pose('stand', 0, 0.5, 3.4, 1.4, 0.95), m_detras: () => pose('stand', 0, 2.75, 3.4, 1.6, 0.95),
  m_lado: () => pose('stand', 0, 1.6, 3.4, 1.4, 0.95), m_cara: () => pose('stand', 0, 0.55, 1.5, 1.72, 1.55), m_espalda: () => pose('stand', 0, 2.9, 1.6, 1.6, 1.35),
  m_anda: () => pose('stand', 1.5, 1.5, 3.6, 1.2, 0.9, 1.3), m_anda2: () => pose('stand', 1.5, 1.5, 3.6, 1.2, 0.9, 1.6), m_corre: () => pose('stand', 3.8, 1.5, 3.6, 1.2, 0.9, 1.4), m_corre2: () => pose('stand', 3.8, 1.2, 3.6, 1.2, 0.9, 1.55),
  m_rodilla: () => pose('kneel', 0, 1.2, 3.2, 1.2, 0.6), m_trabaja: () => pose('work', 0, -0.9, 3.2, 1.2, 0.6), m_radio: () => pose('radio', 0, 0.4, 2.4, 1.6, 1.3), m_saluda: () => pose('wave', 0, 0.4, 3.8, 1.4, 1.1),
  m_tumbado: () => pose('lie', 0, 1.2, 3.2, 1.6, 0.3), m_herido: () => pose('hurt', 0, 0.9, 3.2, 1.3, 0.4), m_sentado: () => pose('sit', 0, 1.1, 3.2, 1.3, 0.8),
  menu: () => page.evaluate(() => 0),
  cima: () => at(0, 0, 0, 0),
  pista1: () => at(-120, 0, 12, 2.2),
  pista2: () => at(-430, 0, 16, 2.0),
  pista3: () => at(-760, 0, 15, 2.0),
  final: () => at(-1080, 0, 16, 1.6),
  variante: () => at(-500, 0, 10, 0.8, { steer: 0 }, 't'),
  bosque: () => at(-600, 40, 7, 0.8, { steer: 0 }),
  palas: () => at(-260, -58, 10, 1.4, { steer: 0.5 }),
  giro: async () => { await at(-430, 6, 16, 0.9, { steer: -0.8 }); },
  fuerte: async () => { await at(-430, 8, 17, 1.1, { steer: -1 }); await close(-2.4, 1.3, 3.0); },
  freno: async () => { await at(-430, 0, 15, 0.8, { brake: 1 }); await close(-3.6, 1.2, 1.4); },
  cunia: async () => { await at(-1240, 0, 4, 0.8, { brake: 1 }); await close(-3.6, 1.2, 1.4); },
  bola: async () => { await at(-430, 0, 20, 1.2, { tuck: 1 }); await close(0.5, 1.1, 3.4); },
  salto: async () => { await at(-430, 0, 15, 0.55, { jump: true }); await page.evaluate(() => game.sim(0.42, { jump: false })); await close(0.8, 0.9, 3.8); },
  caida: async () => { await at(-430, 0, 14, 0.2, {}); await page.evaluate(() => { game.phys.crash(); game.sim(0.7, {}); }); await close(2.5, 1.6, 2.5); },
  espalda: async () => { await at(-430, 0, 12, 1.0, {}); await close(2.9, 1.5, 0.2); },
  lado: async () => { await at(-430, 0, 12, 1.0, {}); await close(0.2, 1.0, 3.1); },
  frente: async () => { await at(-430, 0, 12, 1.0, {}); await close(-3.0, 1.2, 0.8); },
  idle: async () => { await at(0, 0, 0, 1.0, {}); await close(-2.8, 1.2, 1.2); },
  remar: async () => { await at(2, 0, 2, 1.0, { tuck: 1 }); await close(0.4, 1.1, 3.4); },
  arbol: async () => { await at(-300, 0, 0, 0); await cam([88, 3.2, -300], [100, 6, -312], 60); },
  arbol2: async () => { await at(-300, 0, 0, 0); await cam([30, 4, -470], [70, 6, -500], 50); },
  nieve: async () => { await at(-300, 0, 0, 0); await cam([44, 1.0, -330], [60, 0, -336], 60); },
  aerea: async () => { await at(-300, 0, 0, 0); await cam([-120, 120, 60], [30, 0, -420], 60); },
  rocas: async () => { await at(-300, 0, 0, 0); await cam([-20, 2.2, 12], [-34, 1, 30], 55); },
};
await page.evaluate(async () => { const m = await import('/src/world/layout.ts'); game.lines = { p: m.pisteAt, t: m.trailAt }; game._cu = game.chase.update; game._ru = game.rig.update; });
if (arg('film', '')) { // tira de fotogramas: --film=z,desvío,velocidad,cada,n
  const [z, dx, v, every, n] = arg('film', '').split(',').map(Number);
  await at(z, dx, v, 0);
  await page.evaluate(() => game.auto(true));
  for (let i = 0; i < n; i++) {
    await page.evaluate((e) => { game.auto(true); game.sim(e); game.present(1 / 600); }, every);
    await page.screenshot({ path: `${out}/film${String(i).padStart(2, '0')}.png`, clip: { x: w * 0.25, y: h * 0.18, width: w * 0.5, height: h * 0.82 } });
  }
}
for (const n of names.length ? names : arg('film', '') ? [] : Object.keys(SHOTS)) {
  await page.evaluate(() => { game.chase.update = game._cu; game.rig.update = game._ru; });
  await SHOTS[n]();
  if (n !== 'menu') await page.evaluate(() => { game.cam.near = 0.12; });
  await page.waitForTimeout(n === 'menu' ? 400 : 600);
  const info = await page.evaluate(() => { game.present(1 / 60); game.present(1 / 60); const r = game.renderer.info.render; const k = r.calls + ' llamadas, ' + (r.triangles / 1000 | 0) + 'k tris'; game.phys.speed; return k; });
  if (arg('ui', '') === '') await page.addStyleTag({ content: '#note{display:none}' });
  await page.screenshot({ path: `${out}/${n}.png` });
  console.log(n, info);
}
await b.close();
await server.close();
