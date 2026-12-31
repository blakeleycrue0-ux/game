// Comprueba el embarque del helicóptero fotograma a fotograma: nadie salta, nadie desaparece, los pies pisan y solo se despega sentado y cerrado.
// Uso: node scripts/embarque.mjs [dcha|izq]
import { createRequire } from 'node:module'; import { createServer } from 'vite';
const { chromium } = createRequire(import.meta.url)('playwright'), what = process.argv[2] ?? 'dcha';
const server = await createServer({ server: { port: 0, hmr: false }, logLevel: 'error' }); await server.listen();
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), page = await b.newPage({ viewport: { width: 64, height: 48 } }), errs = [];
page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => m.type() === 'error' && errs.push(m.text().slice(0, 300)));
await page.goto(`${server.resolvedUrls.local[0]}?dev&fixed&q=baja`); await page.waitForFunction(() => window.game?.state === 'menu', null, { timeout: 60000 });
const r = await page.evaluate((what) => {
  const G = window.game, g = G.g, h = g.heli, B = g.boarding, M = G.model, out = [], ok = (n, v, x = '') => out.push([n, !!v, x]), V = h.pos.constructor; G.manual(true); G.begin(); g.startFlight(); G.hud.hush(); g.callT = 1e9;
  const e = what === 'izq' ? -1 : 1, W = g.doorway(4, e); g.walk.place(W.x, W.z, h.heading - Math.PI / 2 * e); G.chase.snapWalk(g.walk);
  const bones = ['pelvis', 'chest', 'head', 'handL', 'handR', 'footL', 'footR', 'shinL', 'shinR'], old = {}, top = {}, st = { hidden: 0, early: 0, cam: 0, camAt: '', phases: [], low: 0, lowAt: '', pack: 0, packAt: '' }; let lastPhase = '', cam0 = null, pk0 = null, secs = {};
  const frame = (c = {}) => {
    G.sim(1 / 60, c); g.present(1 / 60); h.root.updateMatrixWorld(); M.root.updateMatrixWorld(true); const f = B.phase + (g.mode === 'walk' ? '/pie' : ''); if (f !== lastPhase) { st.phases.push(f); lastPhase = f; } secs[f] = (secs[f] ?? 0) + 1 / 60;
    if (!M.root.visible) st.hidden++; if (!h.onGround && B.phase !== 'dentro') st.early++; if (h.phase === 'despegue' && h.craft.doors.some((d) => d > 0.03)) st.early++;
    for (const n of bones) { const p = M.bones[n].getWorldPosition(new V()); if (!h.onGround || n === 'head' && B.firstPerson) { old[n] = null; continue; } if (old[n] && !(/foot|shin/.test(n) && /anda|gira|pie/.test(f))) { /* al andar, el pie que vuela va deprisa: eso ya lo hace la marcha normal */ const d = p.distanceTo(old[n]) * 60; if (!(top[n]?.[0] > d)) top[n] = [+d.toFixed(2), f, +B.t.toFixed(2)]; } old[n] = p;
      if (/foot/.test(n) && B.active) { const u = p.y - 0.09 - g.d.world.height(p.x, p.z); if (u < st.low) { st.low = u; st.lowAt = f + B.t.toFixed(2); } } }
    if (g.packed.visible) { const p = g.packed.getWorldPosition(new V()); if (pk0 && h.onGround) { const d = p.distanceTo(pk0) * 60; if (d > st.pack) { st.pack = d; st.packAt = f + ' ' + B.t.toFixed(2); } } pk0 = p; } else pk0 = null;
    const c0 = G.cam.position.clone(); if (cam0 && h.onGround) { const d = c0.distanceTo(cam0) * 60; if (d > st.cam) { st.cam = d; st.camAt = f + ' ' + B.t.toFixed(2); } } cam0 = c0;
  };
  const until = (fn, max, c) => { let t = 0; while (!fn() && t < max) { frame(typeof c === 'function' ? c() : c); t += 1 / 60; } return fn(); };
  frame(); for (const k in top) delete top[k]; st.cam = 0;
  ok('aparece «Subir al helicóptero» al llegar', until(() => /Subir al/.test(g.cur?.label ?? ''), 6, { y: 0.6 })); ok('la puerta está cerrada hasta que la abre', h.craft.doors.every((d) => d < 0.02));
  frame({ act: true }); ok('se sienta y cierra', until(() => B.ready, 25)); ok('sigue en tierra hasta entonces', h.onGround); const seat = h.root.worldToLocal(M.bones.pelvis.getWorldPosition(new V())); ok('cadera sobre el asiento', Math.abs(seat.x - 0.47 * e) < 0.06 && Math.abs(seat.y - 1.27) < 0.08 && Math.abs(seat.z + 0.33) < 0.08, seat.toArray().map((v) => v.toFixed(2)).join(' '));
  ok('despega', until(() => !h.onGround, 30)); let drift = 0; const ref = seat.clone(); for (let i = 0; i < 60 * 20; i++) { frame(); drift = Math.max(drift, h.root.worldToLocal(M.bones.pelvis.getWorldPosition(new V())).distanceTo(ref)); } ok('en vuelo no se despega del asiento', drift < 0.03, drift.toFixed(3) + ' m');
  // el resto del vuelo, sin dibujar
  let t = 0; while (!/Bajar del/.test(g.cur?.label ?? '') && t < 200) { G.sim(1 / 30); t += 1 / 30; } ok('en tierra ofrece bajar', h.landed && /Bajar del/.test(g.cur?.label ?? ''));
  for (const n of bones) old[n] = null; cam0 = pk0 = null; for (let i = 0; i < 120; i++) frame(); frame({ act: true }); ok('baja y recupera el control', until(() => g.mode === 'walk', 25)); const x = g.walk.pos.x, z = g.walk.pos.z; for (let i = 0; i < 60; i++) frame({ y: 0.8 }); ok('puede andar', Math.hypot(g.walk.pos.x - x, g.walk.pos.z - z) > 0.4);
  const v = Object.entries(top).map(([k, q]) => `${k} ${q[0]} (${q[1]} ${q[2]})`).join(', '), mx = Math.max(...Object.values(top).map((q) => q[0])); ok('ninguna parte del cuerpo salta (máx. 5 m/s)', mx < 5, v);
  ok('el cuerpo nunca desaparece', !st.hidden, st.hidden); ok('no despega con la puerta abierta ni a medio subir', !st.early, st.early); ok('la cámara no corta (máx. 14 m/s)', st.cam < 14, st.cam.toFixed(1) + ' ' + st.camAt); ok('las botas no se hunden', st.low > -0.06, st.low.toFixed(3) + ' ' + st.lowAt); ok('los esquís no saltan (máx. 5 m/s)', st.pack < 5, st.pack.toFixed(1) + ' ' + st.packAt);
  ok('pasa por todas las fases', ['anda', 'esquis', 'sube', 'dentro', 'baja', 'recoge', 'gira'].every((q) => st.phases.includes(q)), st.phases.join(' > ')); return { out, secs };
}, what);
for (const [n, v, x] of r.out) console.log(v ? 'OK ' : 'MAL', n, x); console.log(Object.entries(r.secs).map(([k, v]) => `${k} ${v.toFixed(1)}s`).join(' · ')); console.log(errs.length ? 'ERRORES ' + errs : 'sin errores'); if (errs.length || r.out.some((q) => !q[1])) process.exitCode = 1; await b.close(); await server.close();
