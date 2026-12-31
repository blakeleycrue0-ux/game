// Telemetría de movimiento: bajada completa con piloto automático; busca tirones de cámara/cuerpo y mide CPU.
import { createRequire } from 'node:module';
import { createServer } from 'vite';
const { chromium } = createRequire(import.meta.url)('playwright');
const server = await createServer({ server: { port: 0, hmr: false }, logLevel: 'error' });
await server.listen();
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await b.newPage({ viewport: { width: 640, height: 360 } });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto(`${server.resolvedUrls.local[0]}?dev&fixed&q=media`);
await page.waitForFunction(() => window.game?.state === 'menu', null, { timeout: 120000 });
console.log(JSON.stringify(await page.evaluate(() => {
  const g = game, q = new g.THREE.Quaternion(), prev = {}, worst = {}, acc = {};
  g.manual(true); g.begin(); g.auto(true);
  let cpu = 0, n = 0, max = 0, bad = 0;
  const track = (k, v, t) => { // aceleración máxima (segunda diferencia)
    const p = prev[k]; if (p) { const d = v.clone().sub(p.v); if (p.d) { const a = d.clone().sub(p.d).length(); acc[k] = (acc[k] ?? 0) + a; if (!worst[k] || a > worst[k][0]) worst[k] = [+a.toFixed(4), +t.toFixed(2), g.phys.mode, +g.phys.pos.z.toFixed(0)]; } p.d = d; p.v = v.clone(); } else prev[k] = { v: v.clone() };
  };
  let t = 0;
  while (g.state === 'run' && t < 200) {
    const t0 = performance.now();
    g.sim(1 / 60);
    const e = performance.now() - t0; cpu += e; n++; max = Math.max(max, e); t += 1 / 60;
    if (t < 1) continue;
    const b = g.model.bones, root = g.model.root.position;
    track('camPos-esquiador', g.cam.position.clone().sub(root), t);
    track('camDir', g.cam.getWorldDirection(new g.THREE.Vector3()), t);
    track('pelvis', b.pelvis.position, t); track('cabeza', b.head.position, t);
    track('manoI', g.model.hands[0].position, t); track('manoD', g.model.hands[1].position, t);
    track('rodillaI', b.shinL.position, t); track('pieI', g.model.feet[0].position, t);
    if (!Number.isFinite(b.head.position.x + g.cam.position.x)) bad++;
  }
  g.present(1 / 60);
  return { estado: g.state, tiempo: t.toFixed(1), NaN: bad, cpuMedia_ms: (cpu / n).toFixed(3), cpuMax_ms: max.toFixed(1), peorAceleracion_m_por_frame2: worst, media: Object.fromEntries(Object.entries(acc).map(([k, v]) => [k, +(v / n).toFixed(5)])) };
}), null, 1));
await b.close(); await server.close();
