// Comprueba dentro del juego el ciclo completo del helicóptero: arranque, ida, posado en ladera, vuelta y apagado. Uso: node scripts/vuelo.mjs [ciclo|claros]
import { createRequire } from 'node:module'; import { createServer } from 'vite';
const { chromium } = createRequire(import.meta.url)('playwright'), what = process.argv[2] ?? 'ciclo';
const server = await createServer({ server: { port: 0, hmr: false }, logLevel: 'error' }); await server.listen();
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await b.newPage({ viewport: { width: 64, height: 48 } }), errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => m.type() === 'error' && errs.push(m.text().slice(0, 300)));
await page.goto(`${server.resolvedUrls.local[0]}?dev&fixed&q=baja`); await page.waitForFunction(() => window.game?.state === 'menu', null, { timeout: 60000 });
const r = await page.evaluate(async (what) => {
  const G = window.game, g = G.g, h = g.heli; G.manual(true); G.begin();
  if (what === 'claros') { const o = [], { pisteAt, trailAt } = await import('/src/world/layout.ts');
    for (let x = -340; x <= 340; x += 6) for (let z = -1200; z <= -150; z += 6) { if (Math.abs(x - pisteAt(z)[0]) < 110 || Math.abs(x - trailAt(z)[0]) < 60) continue; let q = 1e9; for (const t of G.phys.near(x, z) ?? []) q = Math.min(q, Math.hypot(t.x - x, t.z - z) - t.r); for (const t of G.forest.trees) { const d = Math.hypot(t.x - x, t.z - z); if (d < q) q = d; } if (q < 9) continue;
      const w = g.d.world, sl = Math.hypot(w.height(x + 4, z) - w.height(x - 4, z), w.height(x, z + 4) - w.height(x, z - 4)) / 8; o.push([x, z, +q.toFixed(1), +(Math.atan(sl) * 57.3).toFixed(1)]); }
    return o.sort((a, b) => a[3] - b[3]).slice(0, 25); }
  const bad = [], log = []; let last = '', t = 0, S = {}, pn = h.nose, pb = h.bank, ph = h.heading, pv = h.vel.clone(), pos = h.pos.clone(), pr = h.rpm; const mx = { v: 0, acc: 0, incl: 0, giro: 0, salto: 0, baja: 0, toque: 0 };
  const go = (until) => { for (let i = 0; i < 60 * 240 && !until(); i++) { t += 1 / 60; h.advance(1 / 60); const k = h.state + '/' + h.phase; if (k !== last) { log.push(`${t.toFixed(1)}s ${k} rpm ${h.rpm.toFixed(2)} alt ${h.agl.toFixed(1)}`); if (h.phase === 'contacto') mx.toque = -pv.y; last = k; }
      const D = h.pos.distanceTo(pos), a = h.vel.clone().sub(pv).length() * 60; mx.salto = Math.max(mx.salto, D); mx.v = Math.max(mx.v, h.speed); if (!h.onGround && h.phase !== 'contacto') mx.acc = Math.max(mx.acc, a); mx.incl = Math.max(mx.incl, Math.abs(h.nose), Math.abs(h.bank)); mx.giro = Math.max(mx.giro, Math.abs(Math.atan2(Math.sin(h.heading - ph), Math.cos(h.heading - ph))) * 60, Math.abs(h.nose - pn) * 60, Math.abs(h.bank - pb) * 60);
      if (Math.abs(h.rpm - pr) > 0.003) bad.push('salto de rpm ' + h.state); if (!h.onGround && h.rpm < 0.9) bad.push('vuela sin rotor'); const low = h.pos.y - h.rest(h.nose, h.bank); if (low < -0.02) bad.push('bajo tierra ' + low.toFixed(3) + ' ' + k); if (h.onGround && low > 0.04 && h.t > 1) bad.push('flota ' + low.toFixed(3) + ' ' + k);
      if (h.phase === 'crucero' && h.agl < 6) bad.push('roza ' + h.agl.toFixed(1)); pn = h.nose; pb = h.bank; ph = h.heading; pv.copy(h.vel); pos.copy(h.pos); pr = h.rpm; } return until(); };
  const { MISSIONS } = await import('/src/game/missions.ts'); const res = [];
  for (const m of MISSIONS.filter((q) => q.evac === 'heli' || q.evac === 'vuelo')) { const lz = m.evac === 'vuelo' ? { x: m.lz[0], z: m.lz[1] } : g.findFlat(m.x, m.z); log.push('--- ' + m.id); h.send(lz.x, lz.z); const a = go(() => h.landed); res.push([m.id, a, +Math.hypot(h.pos.x - lz.x, h.pos.z - lz.z).toFixed(2), 'inclinación ' + (h.nose * 57.3).toFixed(1) + '/' + (h.bank * 57.3).toFixed(1)]); for (let i = 0; i < 300; i++) h.advance(1 / 60); h.back(); res.push(['vuelta', go(() => h.atBase), +Math.hypot(h.pos.x + 64, h.pos.z - 21.8).toFixed(2)]); }
  return { log, mx, res, bad: [...new Set(bad)].slice(0, 12), n: bad.length, t };
}, what);
if (what === 'claros') console.log(r.map(String).join('\n')); else { console.log(r.log.join('\n')); console.log(JSON.stringify(r.mx), JSON.stringify(r.res), 'fallos', r.n, r.bad); if (r.n || r.res.some((q) => !q[1]) || errs.length) process.exitCode = 1; }
console.log(errs.length ? 'ERRORES ' + errs : 'sin errores'); await b.close(); await server.close();
