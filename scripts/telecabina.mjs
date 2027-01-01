// Prueba del viaje completo y de los visitantes, sin tocar nada por dentro salvo los mandos. Uso: node scripts/telecabina.mjs [viaje|gente]
import { createRequire } from 'node:module';
import { createServer } from 'vite';
const { chromium } = createRequire(import.meta.url)('playwright');
const what = process.argv[2] ?? 'viaje', server = await createServer({ server: { port: 0, hmr: false }, logLevel: 'error' }); await server.listen();
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await b.newPage({ viewport: { width: 64, height: 48 } }), errs = [];
page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => m.type() === 'error' && errs.push(m.text().slice(0, 300)));
await page.goto(`${server.resolvedUrls.local[0]}?dev&fixed&q=baja`); await page.waitForFunction(() => window.game?.state === 'menu', null, { timeout: 60000 });
const r = await page.evaluate(async (what) => {
  const G = game, g = G.g, I = G.input, L = G.base.lift, out = []; G.manual(true); G.begin(); I.poll = () => {};
  const { local, inHall } = await import('/src/world/lift.ts'); const dt = 1 / 30, step = async (k) => { G.advance(dt); if (k % 90 === 0) { G.present(dt); await new Promise((q) => setTimeout(q)); } };
  const idle = () => Object.assign(I, { x: 0, y: 0, act: false, run: false, steer: 0, brake: 0, tuck: 0 }), ok = (n, v, x = '') => out.push([!!v, n, x]);
  // ninguna cabina atraviesa a otra, ni una caja sólida, ni el suelo
  if (what === 'viaje') {
    let gap = 9e9, lw = '', wall = 0, low = 9e9;
    for (let i = 0; i < 1500; i++) { L.update(0.05); const c = L.cabs; for (let a = 0; a < c.length; a++) { const q = c[a], e = c[(a + 1) % c.length]; gap = Math.min(gap, Math.hypot(q.x - e.x, q.y - e.y, q.z - e.z)); const lo = q.y - 4.03 - G.world.height(q.x, q.z); if (lo < low) { low = lo; lw = `${q.x.toFixed(1)},${q.z.toFixed(1)}`; }
      if (inHall(q.x, q.z, 3) >= 0) for (const s of [[0, 0], [0.85, 0.9], [0.85, -0.9], [-0.85, 0.9], [-0.85, -0.9]]) { const p = L.point(a, s[0], s[1]); for (const k of L.solids) if (p.x > k.x0 && p.x < k.x1 && p.z > k.z0 && p.z < k.z1 && q.y - 3.9 < k.y1 && q.y - 2 > k.y0) wall++; } } }
    ok('separación entre cabinas > 2,6 m', gap > 2.6, gap.toFixed(2)); ok('no atraviesan paredes', wall === 0, wall); ok('no tocan el suelo', low > 0, low.toFixed(2) + ' en ' + lw);
    g.crowd = false;
    for (const [st, name] of [[1, 'subida'], [0, 'bajada']]) {
      const S = local(st, -13, -6); g.walk.place(S.x, S.z, 0); G.chase.snapWalk(g.walk); let i = 0;
      const to = async (lx, lz, lim) => { const q = local(st, lx, lz); for (let k = 0; k < lim * 30 && Math.hypot(q.x - g.pos.x, q.z - g.pos.z) > 0.35; k++) { idle(); const a = Math.atan2(q.x - g.pos.x, -(q.z - g.pos.z)) - G.chase.heading; I.x = Math.sin(a) * 0.7; I.y = Math.cos(a) * 0.7; await step(i++); } return Math.hypot(q.x - g.pos.x, q.z - g.pos.z) < 0.6; };
      ok(`${name}: entra andando`, await to(-6.6, -6, 25) && await to(-6.5, 2.6, 25) && await to(-4.9, 4.2, 20), `${g.pos.x.toFixed(1)},${g.pos.z.toFixed(1)}`); idle();
      let w = 0; while (!/Subir a la cabina/.test(g.cur?.label ?? '') && w < 40 * 30) { await step(i++); w++; } ok(`${name}: llega cabina y abre`, w < 40 * 30, (w / 30).toFixed(0) + ' s');
      let jump = 0, prev = { ...g.pos }; const seen = new Set(); I.act = true; await step(i++); I.act = false; ok(`${name}: embarca`, g.mode === 'ride');
      let t = 0, fast = 0; for (; t < 300 * 30 && g.mode === 'ride'; t++) { I.act = false; const rate = Math.max(1, L.rate); if (/Acelerar/.test(g.cur?.label ?? '') && !fast && t % 2) { fast = 1; I.act = true; } await step(i++); const d = Math.hypot(g.pos.x - prev.x, g.pos.y - prev.y, g.pos.z - prev.z); prev = { x: g.pos.x, y: g.pos.y, z: g.pos.z }; jump = Math.max(jump, d / rate); seen.add(L.cabs[g.trip?.cab ?? 0].at); }
      ok(`${name}: llega y sale andando`, g.mode === 'walk' && inHall(g.pos.x, g.pos.z) === 1 - st, `${(t / 30).toFixed(0)} s · ${g.pos.x.toFixed(1)},${g.pos.z.toFixed(1)}`); ok(`${name}: sin saltos de posición`, jump < 0.5, jump.toFixed(2) + ' m/paso');
    }
  } else {
    const V = g.skiers.list, prev = V.map((p) => ({ x: p.pos.x, y: p.pos.y, z: p.pos.z })), st = V.map(() => new Set()), stuck = V.map(() => 0), jumps = []; g.walk.place(-57, -1282, 0); let falls = 0;
    for (let k = 0; k < 30 * 620; k++) {
      if (k === 30 * 300) g.walk.place(48, 30, 0); // a mitad, el jugador en la otra punta: nadie debe saltar por eso
      await step(k);
      V.forEach((p, i) => { const a = prev[i], d = Math.hypot(p.pos.x - a.x, p.pos.y - a.y, p.pos.z - a.z); if (d > 1.2) jumps.push(`${i}:${p.state}:${d.toFixed(1)}`); if (d < 0.002 && !/cola|descansa|prepara|casa/.test(p.state)) { if (++stuck[i] === (p.state === 'esqui' ? 3000 : 600)) /* los grupos se paran a esperar a los suyos */ jumps.push(`${i} atascado ${p.state} ${p.pos.x.toFixed(1)},${p.pos.z.toFixed(1)}`); } else stuck[i] = 0; prev[i] = { x: p.pos.x, y: p.pos.y, z: p.pos.z }; st[i].add(p.state); });
    }
    falls = V.reduce((a, p) => a + p.falls, 0); const all = st.filter((s) => s.size >= 7).length;
    ok('nadie salta ni se atasca', !jumps.length, jumps.slice(0, 6).join(' ')); ok('la mayoría completa el ciclo', all >= V.length * 0.6, `${all}/${V.length} · ${st.map((s) => s.size).join(',')}`); ok('hay algún tropiezo', falls > 0, falls); ok('se ven todos los momentos del día', new Set(st.flatMap((s) => [...s])).size >= 9, V.map((p) => p.state).join(' '));
  }
  return out;
}, what);
for (const [v, n, x] of r) console.log(v ? 'OK  ' : 'MAL ', n, x); if (errs.length) console.log(errs.join('\n')); console.log(r.filter((q) => q[0]).length + '/' + r.length);
await b.close(); await server.close(); process.exit(errs.length || r.some((q) => !q[0]) ? 1 : 0);
