// Mochila médica, esquís en cruz y trayectoria, jugando con los mismos mandos que una persona.
// Uso: node scripts/mochila.mjs [flujo] [errores] [guardado] [cruz] [carrera] [tactil]
import { createRequire } from 'node:module';
import { createServer } from 'vite';
const { chromium } = createRequire(import.meta.url)('playwright'), want = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const server = await createServer({ server: { port: 0, hmr: false }, logLevel: 'error' }); await server.listen();
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const KITS = ['ferula', 'collarin', 'manta', 'vendaje'];
const setup = async (id, crowd = false) => {
  const page = await b.newPage({ viewport: { width: 64, height: 48 } }), errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => m.type() === 'error' && errs.push(m.text().slice(0, 300)));
  await page.goto(`${server.resolvedUrls.local[0]}?dev&fixed&q=baja`); await page.waitForFunction(() => window.game?.state === 'menu', null, { timeout: 90000 });
  await page.evaluate(([id, crowd]) => {
    const G = window.game, g = G.g, I = G.input; G.manual(true); G.begin(); I.poll = () => {}; g.crowd = crowd; g.callT = 1e9; g.rate = 'tranquila'; g.every = 1e9; g.bag = true; const m = G.missions.find((q) => q.id === id); g.begin(m); g.kit = 3; g.at = m.evac === 'vuelo' ? 6 : 2; g.memo = {}; g.script = g.rescue(m, false);
    const p = g.patient.pos; g.walk.place(p.x + 2.1, p.z + 1.2, -1); g.set('walk'); G.chase.snapWalk(g.walk, -1);
    const set = (o) => Object.assign(I, { x: 0, y: 0, act: false, run: false, steer: 0, brake: 0, tuck: 0 }, o);
    window.tick = (n, o) => { for (let i = 0; i < n; i++) { set(o ?? {}); G.advance(1 / 30); g.present(1 / 30); G.hud.update(1 / 30); window.watch?.(); } };
    window.press = () => { tick(2); tick(2, { act: true }); tick(1); };
    /** espera a que termine el gesto */ window.calm = (s = 9) => { for (let i = 0; i < s * 30 && (g.med.busy || g.cross.busy); i++) tick(1); tick(8); };
    window.hold = (s = 6) => { const l = g.cur?.label; for (let i = 0; i < s * 30 && g.cur?.label === l; i++) tick(1, { act: true }); tick(3); };
    /** elige con izquierda y derecha, como el jugador */ window.pick = (re) => { for (let i = 0; i < 12; i++) { tick(2); if (re.test(g.cur?.label ?? '')) return true; tick(2, { x: 1 }); } return false; };
  }, [id, crowd]);
  return { page, errs };
};
const T = {
  // las cuatro piezas, de principio a fin: cada paso es una acción del jugador
  async flujo() {
    const out = []; await Promise.all(['esquiador', 'vuelo'].map(async (id) => { const { page, errs } = await setup(id); out.push(...(await page.evaluate((id) => {
      const G = window.game, g = G.g, M = g.med, bad = [], ok = (c, t) => { if (!c) bad.push(`${id}: ${t} [${g.cur?.label}]`); }, L = () => g.cur?.label ?? ''; let jump = 0, was = null, handFar = 0;
      // nada aparece de golpe: lo que se ve de la mochila no salta entre fotogramas
      window.watch = () => { const r = M.root; if (r.visible) { const p = r.position.clone(); if (was) jump = Math.max(jump, p.distanceTo(was)); was = p; } else was = null; if (M.hand && !M.busy && !M.task) { const i = M.item[M.hand].position, b = g.d.model.bones, o = g.d.model.root.position, d = Math.min(...['L', 'R'].map((s) => b['pole' + s].position.clone().add(o).distanceTo(i))); handFar = Math.max(handFar, d); } };
      tick(10); ok(/^Arrodillarte/.test(L()), 'no ofrece arrodillarse'); press(); calm(); ok(M.active && g.walk.act === 'kneel', 'no está de rodillas'); ok(/^Valorar/.test(L()), 'no valora'); ok(!/Quitar/.test(L()), 'mochila antes de valorar'); hold(); ok(/^Quitarte/.test(L()), 'no pide quitarse la mochila');
      press(); ok(!M.off, 'se quita al instante'); calm(12); ok(M.off && M.root.visible && !M.open, 'no está en la nieve'); { const p = M.root.position, h = g.d.world.height(p.x, p.z); ok(Math.abs(p.y - h) < 0.25, `flota ${(p.y - h).toFixed(2)}`); }
      ok(/^Abrir/.test(L()), 'no ofrece abrir'); press(); calm(); ok(M.open, 'no se abre'); ok(M.lid.rotation.x < -1.5, 'la tapa no se levanta');
      const need = g.mission.need, W = { ferula: /férula/, collarin: /collarín/, manta: /manta/, vendaje: /vendaje/ }; ok(pick(new RegExp('^Coger.*' + W[need].source)), 'no encuentra el material'); ok(M.hover === need, 'no señala el objeto'); press(); calm(); ok(M.hand === need, 'no lo tiene en la mano'); ok(!M.rise(), 'se levanta con el material en la mano');
      tick(20); hold(8); ok(M.worn.some((w) => w.who === g.patient && w.kit === need), 'no queda puesto'); ok(g.memo.treated, 'no cuenta como atendido'); ok(!M.hand, 'sigue en la mano'); tick(10); ok(/^Cerrar/.test(L()), 'no pide cerrar'); ok(g.at < (id === 'vuelo' ? 8 : 4), 'avanza sin recoger'); press(); calm(); ok(!M.open, 'no se cierra'); ok(/^Ponerte/.test(L()), 'no pide ponérsela'); press(); calm(14); tick(60); ok(!M.off && !M.active, 'no se levanta con la mochila puesta'); ok(g.at >= (id === 'vuelo' ? 8 : 4), 'el guion no sigue'); ok(g.packed.visible, 'faltan los esquís en la espalda'); ok(g.kit === 2, `material ${g.kit}`);
      ok(jump < 0.30, `la mochila salta ${jump.toFixed(2)} m`); ok(handFar < 0.34, `objeto lejos de la mano ${handFar.toFixed(2)} m`); ok(g.career.xp === 30, `XP ${g.career.xp}`); window.notes = `${id}: salto máximo de la mochila entre fotogramas ${(jump * 100).toFixed(0)} cm, objeto a ${(handFar * 100).toFixed(0)} cm de la palma`; return bad;
    }, id)), ...errs); console.log('   ', await page.evaluate(() => window.notes)); await page.close(); })); return out;
  },
  async errores() {
    const { page, errs } = await setup('esquiador'), r = await page.evaluate(() => {
      const g = window.game.g, M = g.med, bad = [], ok = (c, t) => { if (!c) bad.push(`${t} [${g.cur?.label}]`); }; tick(10); press(); calm(); hold(); press(); calm(12); press(); calm();
      pick(/collarín/); press(); calm(); tick(20); hold(8); ok(g.wrong === 1, 'no cuenta el error'); calm(); ok(!M.worn.length, 'el collarín se queda puesto'); ok(!M.hand && !M.taken.has('collarin'), 'no vuelve a la mochila'); ok(!g.memo.treated, 'lo da por bueno'); ok(g.kit === 3, 'gasta material');
      // se puede coger algo y devolverlo, y levantarse dejando la mochila
      pick(/manta/); press(); calm(); ok(M.hand === 'manta', 'no coge la manta'); ok(pick(/^Guardar/), 'no ofrece guardar'); press(); calm(); ok(!M.hand && !M.taken.has('manta'), 'no la guarda'); g.swap(); tick(50); ok(!M.active && M.off && M.open && M.root.visible, 'no se levanta dejando la mochila'); const q = M.root.position.clone(); tick(40, { y: 1 }); ok(M.root.position.distanceTo(q) < 1e-6, 'la mochila se mueve sola'); const mode = g.mode; g.swap(); tick(40); ok(g.mode === mode, 'se pone los esquís sin la mochila');
      // vuelve, atiende bien: sin premio de acierto a la primera
      const p = g.patient.pos; g.walk.place(p.x + 1.8, p.z + 0.8, -1); tick(5); press(); calm(); pick(/férula/); press(); calm(); tick(20); hold(8); ok(g.memo.treated, 'no atiende a la segunda'); ok(g.career.xp === 0, `XP por error ${g.career.xp}`); return bad;
    }); await page.close(); return [...r, ...errs];
  },
  // guarda y repone en cada momento de la secuencia: ni se duplica ni se pierde nada
  async guardado() {
    const { page, errs } = await setup('ambulancia'), r = await page.evaluate(async () => {
      const G = window.game, g = G.g, M = g.med, bad = []; let n = 0; const ok = (c, t) => { if (!c) bad.push(`${t} [${g.cur?.label} paso ${n}]`); };
      const again = () => { n++; const a = G.snapshot(g), xp = g.career.xp, cr = g.career.credits, k = [M.off, M.open, M.hand, M.worn.length, M.skis, g.cross.on].join(), c = M.clipName; G.restore(g, JSON.parse(JSON.stringify(a))); const d = G.snapshot(g); ok(g.career.xp === xp && g.career.credits === cr, 'cambia la experiencia'); if (!c) ok([M.off, M.open, M.hand, M.worn.length, M.skis, g.cross.on].join() === k, `cambia el estado ${k} → ${[M.off, M.open, M.hand, M.worn.length, M.skis, g.cross.on]}`); ok(JSON.stringify(a.med) === JSON.stringify(d.med), `mochila distinta ${JSON.stringify(a.med)} ${JSON.stringify(d.med)}`); ok(JSON.stringify(a.career) === JSON.stringify(d.career), 'trayectoria distinta'); ok(a.task?.at === d.task?.at, 'paso distinto'); tick(6); };
      let did = ''; for (let i = 0; i < 30 && g.at < 4; i++) { tick(4); const l = g.cur?.label ?? ''; if (!l) { calm(); continue; } if (!/Poner: férula|Coger: férula|Arrod|Valorar|Quitar|Abrir|Cerrar|Ponerte/.test(l)) { pick(/férula/); continue; }
        did += l[0]; again(); if (/férula/.test(l)) pick(/férula/); if (g.cur.hold) tick(12, { act: true }); else { press(); tick(14); } again(); /* a medias: vuelve a empezar el gesto */ tick(4); if (/férula/.test(l)) pick(/férula/); if (g.cur?.hold) hold(8); else { press(); calm(14); } }
      calm(); tick(30); ok(g.at >= 4, `no termina (${did})`); ok(M.worn.filter((w) => w.kit === 'ferula').length === 1, `férulas puestas ${M.worn.length}`); ok(g.career.xp === 30, `XP ${g.career.xp}`); ok(!M.off, 'mochila perdida'); window.n = n;
      // las partidas de la versión publicada no traen estos datos
      const old = G.snapshot(g); delete old.med; delete old.cross; delete old.career; G.restore(g, old); tick(30); ok(!M.off && !M.worn.length && g.career.xp === 0, 'partida antigua mal repuesta'); ok(g.at >= 4, 'partida antigua pierde el paso');
      // partida nueva: sin experiencia heredada
      g.career.xp = 999; document.getElementById('fresh').onclick && 0; g.career.reset(); ok(g.career.xp === 0 && g.career.rank === 0, 'no empieza de cero'); return bad;
    }); console.log('   ', await page.evaluate(() => `${window.n} guardados y cargas durante la atención`)); await page.close(); return [...r, ...errs];
  },
  async cruz() {
    const { page, errs } = await setup('esquiador', true), r = await page.evaluate(async () => {
      const G = window.game, g = G.g, C = g.cross, bad = [], ok = (c, t) => { if (!c) bad.push(`${t} [${g.cur?.label}]`); }, p = g.patient.pos, w = g.d.world; g.walk.place(p.x + 0.5, p.z + 9, 0); tick(10); ok(g.pos.y > p.y, 'no está ladera arriba'); ok(/^Clavar/.test(g.cur?.label ?? ''), 'no ofrece clavarlos'); press(); ok(!C.on, 'aparecen de golpe'); let far = 0, prev = null; window.watch = () => { const m = C.skis[0]; if (m.visible) { if (prev) far = Math.max(far, m.position.distanceTo(prev)); prev = m.position.clone(); } }; calm(); window.watch = null; ok(C.on, 'no quedan clavados'); ok(far < 0.25, `saltan ${far.toFixed(2)} m`); ok(!g.packed.visible, 'siguen en la espalda');
      for (const m of C.skis) { const d = new G.THREE.Vector3(0, 0, 0.85).applyQuaternion(m.quaternion).add(m.position); ok(d.y < w.height(d.x, d.z) - 0.05, 'no entran en la nieve'); } const at = C.skis[0].position.clone(); tick(60); ok(C.skis[0].position.distanceTo(at) < 1e-6, 'se mueven'); g.swap(); tick(40); ok(g.mode === 'walk', 'se pone unos esquís que están clavados'); ok(g.career.xp === 25, `XP ${g.career.xp}`);
      const a = G.snapshot(g); G.restore(g, JSON.parse(JSON.stringify(a))); ok(C.on && Math.hypot(C.x - a.cross.x, C.z - a.cross.z) < 0.01, 'no se guardan'); ok(g.career.xp === 25, 'premio repetido');
      // visitantes bajando hacia la señal, con y sin ella
      g.crowd = true; g.lapses = 0; g.skiers.lapses = 0; const run = async (on) => { C.on = on; let min = 1e9, v = 0, n = 0, hit = 0; const L = g.skiers.list.filter((q) => q.state === 'esqui').slice(0, 6); for (const [i, q] of L.entries()) { q.place(C.x + (i % 3 - 1) * 1.6, C.z + 62 + i * 16, 0); q.near = false; q.route = G.routes[0]; /* la pregunta es si frenan, no por dónde bajan */ q.state = 'esqui'; q.speed = 8; q.halt = 0; q.mark = -1e9; q.mishap = 0; q.boss = null; q.hurt = 0; } for (let t = 0; t < 26 * 30; t++) { tick(1); for (const q of L) if (q.state === 'esqui') { const d = Math.hypot(q.pos.x - C.x, q.pos.z - C.z); min = Math.min(min, d); if (q.pos.z > C.z - 6 && q.pos.z < C.z + 9) { v += q.speed; n++; if (Math.abs(q.pos.x - C.x) < 2.4) hit++; } } if (t % 60 === 0) await new Promise((r) => setTimeout(r)); } return { min, v: v / Math.max(1, n), n, hit }; };
      g.walk.place(p.x - 30, p.z + 4, 0); const no = await run(false), si = await run(true); window.notes = `sin señal: pasan a ${no.min.toFixed(1)} m y ${(no.v * 3.6).toFixed(0)} km/h · con esquís en cruz: a ${si.min.toFixed(1)} m y ${(si.v * 3.6).toFixed(0)} km/h`; ok(si.n > 0 && si.min > 3, `pasan demasiado cerca: ${si.min.toFixed(1)} m`); ok(si.v < no.v * 0.85, `no frenan: ${no.v.toFixed(1)} → ${si.v.toFixed(1)}`);
      C.on = true; g.walk.place(C.x, C.z + 1, 0); tick(6); ok(/^Recoger los esquís/.test(g.cur?.label ?? ''), 'no ofrece recogerlos'); press(); calm(); ok(!C.on && g.packed.visible, 'no vuelven a la espalda'); return bad;
    }); console.log('   ', await page.evaluate(() => window.notes)); await page.close(); return [...r, ...errs];
  },
  async carrera() {
    const { page, errs } = await setup('esquiador'), r = await page.evaluate(() => {
      const G = window.game, g = G.g, c = g.career, bad = [], ok = (q, t) => { if (!q) bad.push(t); }; g.finish(g.mission); const x = c.xp; ok(x === 200, `rescate ${x}`); ok(c.credits === 100, `créditos ${c.credits}`); tick(5); const s = G.snapshot(g); for (let i = 0; i < 3; i++) G.restore(g, JSON.parse(JSON.stringify(s))); ok(c.xp === x, 'se duplica al cargar');
      g.profile(); ok(/prácticas, nivel 2/.test(document.getElementById('sheetP').textContent), 'no dice el rango'); G.hud.close(true); g.shop('almacen'); const B = () => [...document.querySelectorAll('#sheetO button')], find = (t) => B().find((q) => q.textContent.includes(t)); find('Esquís').click(); ok(find('azul noche').disabled, 'deja coger algo de otro nivel'); find('Rojos de patrulla').click(); ok(c.credits === 20 && c.using('esquis').id === 'esquis-1', 'no lo consigue'); tick(2); ok(g.d.model.mesh.material.uniforms.cK.value.getHex() === 0xa8160e, 'no cambia el color'); find('Blancos de serie').click(); ok(c.using('esquis').id === 'esquis-0' && c.credits === 20, 'volver al de serie cuesta'); G.hud.close(true);
      const k = G.snapshot(g); c.reset(); G.restore(g, k); ok(c.has('esquis-1') && c.credits === 20, 'pierde lo conseguido');
      // patrullar: cuenta lo esquiado
      g.set('ski'); const d = c.dist; for (let i = 0; i < 40; i++) { G.phys.reset(10, -200 - i * 3); g.patrol(); } ok(c.dist - d > 100, 'no cuenta la patrulla'); const t = c.xp; for (let z = 0; z > -1150; z -= 4) { G.phys.reset(G.pisteAt(z)[0], z); g.patrol(); } ok(c.xp > t, 'no premia revisar la pista'); const e = c.xp; for (let z = 0; z > -1150; z -= 4) { G.phys.reset(G.pisteAt(z)[0], z); g.patrol(); } ok(c.xp <= e + 10, 'premia dos veces la misma pista'); return bad;
    }); await page.close(); return [...r, ...errs];
  },
  // teléfono: dedo real sobre el mando y el botón, en vertical y apaisado
  async tactil() {
    const out = []; await Promise.all([[390, 844], [844, 390]].map(async ([w, h]) => {
      const tag = w > h ? 'apaisado' : 'vertical', c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 }), page = await c.newPage(); page.on('pageerror', (e) => out.push(e.message));
      await page.goto(`${server.resolvedUrls.local[0]}?dev&fixed&q=baja`); await page.waitForFunction(() => window.game?.state === 'menu', null, { timeout: 90000 });
      await page.evaluate(() => { const G = window.game, g = G.g; G.manual(true); G.begin(); g.crowd = false; g.callT = 1e9; g.bag = true; const m = G.missions.find((q) => q.id === 'esquiador'); g.begin(m); g.kit = 3; g.at = 2; g.memo = {}; g.script = g.rescue(m, false); const p = g.patient.pos; g.walk.place(p.x + 2.1, p.z + 1.2, -1); g.set('walk'); G.chase.snapWalk(g.walk, -1); window.run = (n) => { for (let i = 0; i < n; i++) { G.input.poll(1 / 30); G.advance(1 / 30); g.present(1 / 30); G.hud.update(1 / 30); } return g.cur?.label ?? ''; }; window.calm = () => { for (let i = 0; i < 300 && g.med.busy; i++) run(1); return run(8); }; });
      const cdp = await c.newCDPSession(page), T = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] }), run = (n) => page.evaluate((n) => window.run(n), n), calm = () => page.evaluate(() => window.calm()), over = new Set();
      const at = async (id) => page.evaluate((id) => { const r = document.getElementById(id).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width, r.height]; }, id), look = async (k) => { const o = await page.evaluate(() => { const g = window.game.g; g.say('Central', 'Nuevo aviso. Tenemos una caída en pista. Pista azul, pala del bosque. Prioridad media.'); run(2); const q = (i) => document.getElementById(i).getBoundingClientRect(), a = q('act'), r = q('radio'), s = q('pad'), hit = (m, n) => m.left < n.right - 1 && n.left < m.right - 1 && m.top < n.bottom - 1 && n.top < m.bottom - 1; return [hit(a, r) && 'radio sobre la acción', (a.left < 0 || a.right > innerWidth || a.bottom > innerHeight) && 'acción fuera', a.height < 44 && 'botón pequeño'].filter(Boolean); }); o.forEach((q) => over.add(`${q} (${k})`)); };
      const tap = async (n = 0) => { const [x, y] = await at('act'); await T('touchStart', x, y); await run(n || 2); await T('touchEnd'); return run(2); };
      const side = async () => { const [x, y] = await at('pad'); await T('touchStart', x, y); await T('touchMove', x + 60, y); await run(3); await T('touchEnd'); return run(4); };
      let l = await run(10); const seq = []; for (let i = 0; i < 40; i++) { seq.push(l); if (await page.evaluate(() => window.game.g.at >= 4)) break; if (i % 3 === 0) await look(l); if (/^(Coger|Poner):/.test(l) && !/férula/.test(l)) { l = await side(); continue; } if (/^Levant/.test(l)) { l = await side(); continue; } const hold = /^(Valorar|Poner: )/.test(l); await tap(hold ? 190 : 0); await calm(); l = await run(10); }
      if (!(await page.evaluate(() => window.game.g.at >= 4 && !window.game.g.med.off))) out.push(`${tag}: no termina: ${seq.join(' > ')}`); await side().catch(() => {}); over.forEach((q) => out.push(`${tag}: ${q}`)); await c.close();
    })); return out;
  },
};
let fail = 0; await Promise.all((want.length ? want : Object.keys(T)).map(async (k) => { const t = Date.now(); let r; try { r = await T[k](); } catch (e) { r = [e.message.slice(0, 600)]; } console.log(r.length ? 'MAL ' : 'OK  ', k, `${((Date.now() - t) / 1000).toFixed(0)} s`, r.slice(0, 12).join('\n       ')); if (r.length) fail = 1; }));
await b.close(); await server.close(); process.exit(fail);
