/** Caídas, material suelto, levantarse, ayuda y guardado. node scripts/caidas.mjs <jugador|visitantes|ayuda|guardar> */
import { createRequire } from 'node:module'; import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright'), which = process.argv[2] ?? 'jugador', b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--allow-file-access-from-files'] });
const p = await b.newPage({ viewport: { width: 320, height: 200 } }), errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.goto(`file://${resolve('jugar/mountain-rescue.html')}?dev&fixed&q=media`); await p.waitForFunction(() => window.game?.state === 'menu', null, { timeout: 60000 }); await p.evaluate(() => game.manual(true));
const R = await p.evaluate((which) => {
  const G = window.game, g = G.g, P = G.phys, out = [], ok = (t, v, x = '') => out.push([!!v, t, String(x)]); G.begin(); g.bag = true; g.callT = 1e9; G.hud.hush(); G.day.hour = 11;
  const H = (x, z) => G.world.height(x, z), sim = (s, c = {}) => G.sim(s, c), until = (f, m = 60, c = {}) => { let t = 0; while (!f() && t < m) { sim(1 / 30, typeof c === 'function' ? c() : c); t += 1 / 30; } return t; };
  const fall = (v, hard, dice, x = 20, z = -300) => { let n = 0; P.reset(x, z, 0); g.spill.clear(); g.set('ski'); G.rig.reset(); P.vel.set(0, -v * 0.25, -v); P.dice = () => dice[Math.min(n++, dice.length - 1)]; P.crash(hard); };
  /** vigila saltos del cuerpo y de cada pieza */
  const guard = () => { const w = { body: 0, item: 0, under: 0, pelvis: 0 }; let last = null, L = new Map(), lp = null; return { w, tick() { const q = g.pos; if (last) w.body = Math.max(w.body, Math.hypot(q.x - last.x, q.z - last.z) - g.speed / 30); last = { x: q.x, z: q.z }; for (const i of g.spill.items) { const m = i.mesh.position; if (L.has(i) && !i.held) w.item = Math.max(w.item, L.get(i).distanceTo(m) - i.v.length() / 30); L.set(i, m.clone()); if (!i.held) w.under = Math.max(w.under, H(i.p.x, i.p.z) - i.p.y); } if (g.mode === 'ski') { const c = G.rig.chest(G.cam.position.clone()); if (lp) w.pelvis = Math.max(w.pelvis, lp.distanceTo(c) - P.speed / 30); lp = c; } else lp = null; } }; };
  /** anda hasta un punto con la cámara como referencia */
  const goTo = (x, z, w) => until(() => w?.tick() || Math.hypot(g.pos.x - x, g.pos.z - z) < 0.9, 60, () => { const a = Math.atan2(x - g.pos.x, -(z - g.pos.z)) - G.chase.heading; return { x: Math.sin(a), y: Math.cos(a) }; });
  if (which === 'jugador') {
    g.skiers.on = false; g.crowd = false;
    fall(4, 4, [0.9, 0.5, 0.9, 0.3]); ok('caída leve: conserva los esquís y los bastones', !P.lost[0] && !P.lost[1] && !P.lostPoles && P.mode === 'fall'); until(() => P.mode === 'down', 9); sim(12); ok('se queda en la nieve hasta que lo pides', P.mode === 'down'); g.recover(); const t0 = until(() => P.mode === 'ski', 9); ok('levantarse con esquís lleva su tiempo', t0 > 3 && g.mode === 'ski', t0.toFixed(1) + ' s');
    for (const [name, dice, n, lie] of [['un esquí', [0.5, 0.3, 0.9, 0.5], 1, 'esquis'], ['dos, boca abajo', [0, 0.5, 0.9, 0.5, 0.1], 2, 'prono'], ['dos, de lado', [0, 0.5, 0.9, 0.5, 0.5], 2, 'lado'], ['dos y bastones, sentado', [0, 0.5, 0.1, 0.5, 0.7], 2, 'sentado'], ['dos, boca arriba', [0, 0.5, 0.9, 0.5, 0.95], 2, 'supino']]) {
      fall(9, n === 1 ? 13 : 20, dice); sim(1 / 30); const w = guard(), e = until(() => { w.tick(); return P.mode === 'down'; }, 9); ok(`${name}: saltan ${n}`, P.lost.filter(Boolean).length === n && g.spill.skis.length === n && P.lie === lie, P.lie); until(() => { w.tick(); return P.modeT > 1.2; }, 3); g.recover(); const t = until(() => { w.tick(); return P.mode === 'ski' || g.mode === 'walk'; }, 9); w.tick(); ok(`${name}: en pie en ${t.toFixed(1)} s y a pie`, t > 2.5 && g.mode === 'walk');
      const far = g.spill.skis.map((i) => Math.hypot(i.p.x - g.pos.x, i.p.z - g.pos.z).toFixed(1)); until(() => { w.tick(); return g.spill.loose.every((i) => i.rest); }, 12); ok(`${name}: esquís parados en la nieve a ${far.join(' y ')} m`, g.spill.loose.every((i) => i.rest && Math.abs(i.p.y - H(i.p.x, i.p.z)) < 0.02) && far.every((d) => d < 30));
      g.swap(); sim(1 / 30); w.tick(); ok(`${name}: sin ellos no se los puede poner`, g.mode === 'walk' && !g.prep);
      for (let k = 0; k < 5 && g.spill.loose.length; k++) { const i = g.spill.nearest(g.pos.x, g.pos.z).item; goTo(i.p.x, i.p.z, w); for (let u = 0; u < 6; u++) { sim(1 / 30); w.tick(); } g.gather()?.run(); until(() => { w.tick(); return i.held && !g.pick; }, 4); }
      ok(`${name}: lo recoge todo`, !g.spill.loose.length, g.spill.loose.length); g.swap(); until(() => g.mode === 'ski', 4); ok(`${name}: se los pone y vuelve a esquiar`, g.mode === 'ski' && !g.spill.items.length && P.mode === 'ski');
      ok(`${name}: sin saltos del cuerpo ni del material`, w.w.body < 0.09 && w.w.item < 0.12 && w.w.under < 0.05 && w.w.pelvis < 0.25, JSON.stringify(w.w, (k, v) => (typeof v === 'number' ? +v.toFixed(3) : v)));
    }
  }
  const L = g.skiers.list, near = (q, x, z) => { q.state = 'esqui'; q.near = false; q.path = []; q.cab = -1; q.sit = 0; q.spot = -1; q.halt = 0; q.mark = -2000; q.boss = null; q.pos.set(x, H(x, z), z); q.speed = 7; q.rig.reset(); q.mishap = 0; };
  const away = () => { g.crowd = true; for (const q of L) { q.state = 'casa'; q.t = -1e6; q.on = false; } }, one = (q, x, z) => { q.on = true; q.route = G.routes[0]; near(q, x, z); return q; };
  const topple = (q, hard, dice) => { let n = 0; q.phys.dice = () => dice[Math.min(n++, dice.length - 1)]; q.phys.crash(hard); };
  if (which === 'visitantes') {
    g.walk.place(45, -300, 0); const X = G.pisteAt(-300)[0];
    for (const [name, k, hard, dice, n] of [['leve', 0, 4, [0.9, 0.5, 0.9, 0.5], 0], ['un esquí', 0, 13, [0.5, 0.3, 0.9, 0.5], 1], ['los dos', 5, 22, [0, 0.5, 0.1, 0.5, 0.5], 2]]) {
      away(); const q = one(L[k], X, -285); sim(1.5); topple(q, hard, dice); sim(0.05); ok(`${name}: pierde ${n}`, q.spill.skis.length === n, q.spill.skis.length); let last = null, jump = 0, seen = new Set(), t = 0, back = 0;
      for (; t < 110; t += 1 / 30) { sim(1 / 30); seen.add(q.state + (q.state === 'esqui' ? ':' + q.phys.mode : '')); if (last) jump = Math.max(jump, Math.hypot(q.pos.x - last.x, q.pos.z - last.z) - q.speed / 30); last = { x: q.pos.x, z: q.pos.z }; if (q.state === 'esqui' && q.phys.mode === 'ski' && q.phys.speed > 3 && q.near) { back = t; break; } }
      ok(`${name}: se levanta y sigue esquiando`, back > 4 && !q.spill.items.length, `${back.toFixed(0)} s · ${[...seen].join(' > ')}`); ok(`${name}: ${n ? 'va a pie a por su material' : 'sin ir a por nada'}`, seen.has('recoge') === n > 0); ok(`${name}: sin saltos`, jump < 0.1, jump.toFixed(3)); }
    away(); const s = one(L.find((q) => q.board), X, -285); sim(1.5); topple(s, 25, [0]); sim(0.1); ok('la tabla no se suelta', !s.spill.items.length && s.phys.mode === 'fall'); const t = until(() => s.phys.mode === 'ski' && s.phys.speed > 3, 30); ok('el de la tabla sigue', t < 29, t.toFixed(0) + ' s');
  }
  if (which === 'ayuda') {
    const X = G.pisteAt(-300)[0], W = (r, b) => r.m.bones[b].position.clone().multiplyScalar(r.size).add(r.origin); for (const [who, d] of [['visitante', 0.1], ['visitante', 0.9], ['jugador', 0.1], ['jugador', 0.5]]) {
      away(); const me = who === 'jugador'; if (me) fall(6, 22, [0, 0.5, 0.9, 0.5, d], X, -300); else g.set('walk'), g.walk.place(X + 14, -300, 0);
      const h = one(L[9], X + 4, -272), v = me ? null : one(L[0], X, -292), ph = me ? P : v.phys; if (!me) { sim(1); topple(v, 22, [0, 0.5, 0.9, 0.5, d]); sim(0.05); v.calls = true; }
      let t = 0, hand = 0, gap = 9, pull = 0, overlap = 9, jump = 0, last = null, done = 0, sep = 9; const A = G.cam.position.clone(), rig = me ? G.rig : v.rig; let lie = ''; const seen = new Set();
      for (; t < 90; t += 1 / 30) { if (!me) { if (Math.hypot(ph.pos.x + 7 - g.pos.x, ph.pos.z - g.pos.z) > 3) g.walk.place(ph.pos.x + 7, ph.pos.z, 4.7); G.chase.heading = Math.atan2(ph.pos.x - g.pos.x, -(ph.pos.z - g.pos.z)); } /* la cámara los mira: fuera de plano no se dibujan */ sim(1 / 30); if (me && g.skiers.hand) { hand ||= t; g.recover(); } const a = h.aid; if (a) { lie = ph.lie; seen.add(a.ph); if (a.ph === 2 && rig.grab && rig.grab.k > 0.95) { pull++; const D = W(rig, 'handL').distanceTo(W(h.rig, 'handR')); gap = gap === 9 ? D : Math.max(gap, D); } if (a.ph > 0 && a.ph < 3) { rig.chest(A); sep = Math.min(sep, Math.hypot(A.x - h.pos.x, A.z - h.pos.z)); } } if (last) jump = Math.max(jump, Math.hypot(h.pos.x - last.x, h.pos.z - last.z) - Math.max(h.speed, h.phys.speed) / 30); last = { x: h.pos.x, z: h.pos.z }; if (seen.has(3) && !h.aid && h.state === 'esqui') { done = t; break; } }
      const T = `${who} ${lie} ${d}`; ok(`${T}: le tienden la mano y se agarran`, pull > 10, `${pull} pasos · fases ${[...seen].join('')}`); ok(`${T}: las manos se tocan`, gap < 0.16, gap.toFixed(3)); ok(`${T}: los cuerpos no se cruzan`, sep > 0.42, sep.toFixed(2)); ok(`${T}: el que ayuda vuelve a esquiar, sin saltos`, done > 0 && jump < 0.1, `${done.toFixed(0)} s · ${jump.toFixed(3)}`); void overlap;
    }
  }
  if (which === 'guardar') {
    const X = G.pisteAt(-300)[0], cp = (i) => i.items.map((k) => [k.part, +k.p.x.toFixed(2), +k.p.z.toFixed(2), k.held]).join('|');
    for (const at of ['en el suelo', 'levantándose', 'a pie, con uno en la mano']) {
      away(); g.set('walk'); g.walk.place(X + 9, -300, 0); g.spill.clear(); const v = one(L[0], X - 6, -285); sim(1.2); topple(v, 22, [0, 0.5, 0.1, 0.5, 0.5]); fall(6, 22, [0, 0.5, 0.1, 0.5, 0.1], X + 5, -300); until(() => P.mode === 'down', 9); sim(4); if (at !== 'en el suelo') { g.recover(); sim(1.5); } if (at[0] === 'a') { until(() => g.mode === 'walk', 9); const i = g.spill.nearest(g.pos.x, g.pos.z).item; goTo(i.p.x, i.p.z); sim(0.2); g.gather()?.run(); until(() => i.held && !g.pick, 4); }
      const a = [g.mode, P.mode, P.lie, P.lost.join(), cp(g.spill), v.state, v.phys.mode, cp(v.spill)], m = { x: g.pos.x, z: g.pos.z }, s = JSON.parse(JSON.stringify(G.snapshot(g))); G.begin(); G.restore(g, s); const w = L[0], c = [g.mode, P.mode, P.lie, P.lost.join(), cp(g.spill), w.state, w.phys.mode, cp(w.spill)];
      ok(`${at}: vuelve igual`, a.join() === c.join() && Math.hypot(g.pos.x - m.x, g.pos.z - m.z) < 0.5, `${c.slice(0, 4).join(' ')} · ${c[5]} ${c[6]}`); if (a.join() !== c.join()) out.push([false, 'antes', a.join(' ; ')], [false, 'después', c.join(' ; ')]);
      if (P.mode === 'down' && g.mode === 'ski') { sim(1.2); g.recover(); } until(() => g.mode === 'walk', 9); ok(`${at}: se puede seguir`, g.mode === 'walk' && g.spill.active); const t = until(() => w.state === 'esqui' && w.phys.mode === 'ski' && w.speed > 3, 120); ok(`${at}: el visitante también`, t < 119, t.toFixed(0) + ' s');
    }
    const old = JSON.parse(JSON.stringify(G.snapshot(g))); delete old.fall; old.crowd.forEach((q) => { delete q.fall; delete q.spill; delete q.calls; }); G.restore(g, old); ok('una partida anterior a esto se abre', !g.spill.active);
  }
  return out;
}, which);
for (const [v, t, x] of R) console.log(v ? 'OK   ' : 'FALLO', t, x); if (errs.length) console.log('ERRORES', [...new Set(errs)].join('\n')); await b.close(); process.exit(R.some((r) => !r[0]) || errs.length ? 1 : 0);
