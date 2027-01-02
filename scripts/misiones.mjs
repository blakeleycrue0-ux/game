// Robot de pruebas: juega cada misión de principio a fin con los mismos mandos que una persona. Uso: node scripts/misiones.mjs [ids…]
import { createRequire } from 'node:module';
import { createServer } from 'vite';
const { chromium } = createRequire(import.meta.url)('playwright');
const want = process.argv.slice(2).filter((a) => !a.startsWith('--')), verbose = process.argv.includes('--v'), every = Number((process.argv.find((a) => a.startsWith('--guardar')) ?? '').split('=')[1] ?? 0) || (process.argv.includes('--guardar') ? 11 : 0); // --guardar[=s]: guarda y repone la partida sin parar mientras juega
const server = await createServer({ server: { port: 0, hmr: false }, logLevel: 'error' }); await server.listen();
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ids = want.length ? want : ['esquiador', 'ambulancia', 'bosque', 'aislada', 'helicoptero', 'tormenta', 'telecabina', 'vuelo'];
const play = async (id) => {
  const page = await b.newPage({ viewport: { width: 64, height: 48 } }), errs = [];
  page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => m.type() === 'error' && errs.push(m.text().slice(0, 300)));
  await page.goto(`${server.resolvedUrls.local[0]}?dev&fixed&q=baja`);
  await page.waitForFunction(() => window.game?.state === 'menu', null, { timeout: 180000 });
  const r = await page.evaluate(async ([id, verboseP, every]) => {
    const G = window.game, g = G.g, I = G.input, log = []; G.manual(true); G.begin();
    const { MISSIONS } = await import('/src/game/missions.ts'), { pisteAt } = await import('/src/world/layout.ts'), { inRoom, inGarage, DOOR } = await import('/src/world/base.ts');
    const J = await import('/src/game/jobs.ts'), { caseAt } = await import('/src/game/missions.ts'); g.bag = false; if (id === 'caso-7') G.day.hour = 20; const m = id.startsWith('op-') ? J.stageOp(g, id.slice(3)) : id.startsWith('caso-') ? { ...caseAt(Number(id.slice(5)), -480, 0.5) } : MISSIONS.find((q) => q.id === id), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), cl = (v, a, b) => Math.max(a, Math.min(b, v));
    G.g.crowd = false; I.poll = () => {}; delete g.done[id]; if (m.triage) m.ids = J.crowdOf(g, m); g.begin(m);
    const set = (o) => Object.assign(I, { steer: 0, brake: 0, tuck: 0, jump: false, gas: 0, x: 0, y: 0, act: false, run: false }, o);
    let last = '', prev = '', wp = 0, wq = 0, t = 0, stuck = 0, old = { x: 0, z: 0 }, turn = 0, hold = 0, rev = 0, still = 0;
    for (; t < 760; t += 1 / 30) {
      const T = g.target, p = g.pos, c = {}; const goal = g.goalText + ' [' + g.mode + ']';
      if (t % 20 < 0.03 && verboseP) log.push(`   ${t.toFixed(0)}s en ${p.x | 0},${p.z | 0} v${g.speed.toFixed(1)}`);
      if (goal !== last) { log.push(`${t.toFixed(0)}s ${goal}`); last = goal; hold = -1; }
      if (g.last) break;
      if (every && t > 1 && t % every < 1 / 30) { const a = G.snapshot(g); log.push(`${t.toFixed(0)}s   guardar: ${a.me.mode} paso ${a.task?.at} ${a.hands.amb.state}/${a.hands.air.state}/${a.hands.clinic.state} ${a.van.state} ${a.heli.phase}`); try { G.restore(g, JSON.parse(JSON.stringify(a))); } catch (e) { throw new Error(`${log.slice(-4).join(' · ')} → ${e.message}`); } G.hud.close(true); prev = ''; /* suelta el botón: al volver nadie lo tiene pulsado */ const b = G.snapshot(g), D = (q) => Math.hypot(a.me.x - b.me.x, a.me.z - b.me.z); if (D() > 1.2 || a.me.mode !== b.me.mode || a.task?.at !== b.task?.at || a.sled.loaded !== b.sled.loaded || a.ops.list.length !== b.ops.list.length || a.kit.kit !== b.kit.kit) log.push(`   DISTINTO ${D().toFixed(2)} ${JSON.stringify([a.me.mode, b.me.mode, a.task, b.task])}`), (window.bad = (window.bad ?? 0) + 1); }
      if (G.hud.asking) { const q = G.hud.q.opts.map((o) => o.label), k = q.findIndex((l) => (m.evac === 'heli' ? /helicóptero en/ : /ambulancia|^Al 2/).test(l) || /^Al 2/.test(l)); log.push(`${t.toFixed(0)}s   radio: ${q[Math.max(0, k)]}`); G.hud.pick(Math.max(0, k)); }
      if (G.hud.open) { const bt = [...document.querySelectorAll('#sheetO button')]; const names = { ferula: 'Férula', collarin: 'Collarín', manta: 'Manta', vendaje: 'Vendaje' }; bt.find((q) => q.textContent.startsWith(names[m.need]))?.click(); }
      if (g.ringing) g.radio();
      const lab = g.cur?.label ?? '';
      let tx = T?.x ?? p.x, tz = T?.z ?? p.z;
      if (T?.r && g.sig) { tx = m.x; tz = m.z; } // el robot sí sabe seguir la señal
      const d = Math.hypot(tx - p.x, tz - p.z);
      const useful = (/^Recoge tus/.test(g.goalText) && /^Recoger los esq/.test(lab)) || !/en cruz$|^Recoger los esquís$/.test(lab) && /^Levantarse|Aceptar la mano|Recoger el|Coger|Arrodillarte|Quitarte la mochila|Cerrar la mochila|Valorar|Poner|Abrir|Arrastrar la camilla|Clavar baliza|Subir a la camilla|Entregar|Atender|Asegurar|Sondear|cavar|cuerda|mantas|Enganchar|Subir a la moto|Subir al helic|Llevar a bordo|esquís|Bajar de/.test(lab) && !(/Enganchar/.test(lab) && !/amilla|médico|helic|despacio|ambulancia/i.test(g.goalText)) && !(/Subir a la moto/.test(lab) && !(m.moto && (/moto/.test(g.goalText) || (g.sled.loaded && !/atiende/.test(g.goalText))))) && !(/esquís|Bajar de/.test(lab) && d > 12 && !g.stepActs.length)
        && !(m.moto && /Enganchar/.test(lab) && g.mode === 'walk');
      if (hold < 0) hold = 0; else if (useful && g.speed < 2.6) c.act = Math.floor(hold) % 2 === 0 || !!g.cur?.hold; hold = useful ? hold + 0.5 : 0;
      const door = { x: DOOR.x, z: DOOR.z }, inn = inRoom(p.x, p.z), tin = inRoom(tx, tz), gar = inGarage(p.x, p.z), tgar = inGarage(tx, tz);
      if (g.mode === 'fly') { stuck = 0; old = { x: p.x, z: p.z }; }
      else if (g.mode === 'walk') {
        if (inn !== tin) { if (inn) { if (Math.abs(p.z - door.z) > 0.7 && p.x > -47.5) { tx = -48; tz = door.z; } else { tx = p.x < -47.3 && Math.abs(p.z - door.z) > 0.5 ? -47.4 : -43; tz = door.z; } } else { if (p.x > -44.5 && Math.abs(p.z - door.z) > 0.6) { tx = -43; tz = door.z; } else { tx = -48; tz = door.z; } } }
        else if (gar !== tgar) { if (p.x > -44 && Math.abs(p.z - 50.8) > 1.5) { tx = -42.5; tz = 50.8; } else { tx = gar ? -42 : -48.0; tz = 50.8; } }
        if (m.evac === 'vuelo' && !inn && !tin && tz < 25 && p.z > 27) { tx = -39; tz = 24; } // rodea la fachada
        const near = /Entregar|Atender/.test(lab); const drop = !near && m.evac !== 'vuelo' && !tin && !tgar && !inn && !gar && d > 45;
        if (m.moto && g.sled.loaded && !lab.includes('moto') && g.sled.by === 'moto') { tx = g.moto.pos.x; tz = g.moto.pos.z; }
        else if (g.sled.loaded && !g.sled.by && !m.moto) { const h = g.sled.hitch(); tx = h.x; tz = h.z; }
        else if (drop && !m.moto) { if (g.sled.by === null && m.evac !== 'cuerda') { const h = g.sled.hitch(); tx = h.x; tz = h.z; } else { if (!g.busy) g.swap(); } }
        const lost = g.spill.items.length && !inn && !tin ? g.spill.nearest(p.x, p.z) : null; if (lost) { tx = lost.item.p.x; tz = lost.item.p.z; } // tras una caída fuerte, primero su material
        if (!c.act || !g.cur?.hold) { const a = Math.atan2(tx - p.x, -(tz - p.z)) + turn, y = G.chase.heading, q = Math.min(1, Math.hypot(tx - p.x, tz - p.z)); if (q > 0.25) { c.x = Math.sin(a - y) * q; c.y = Math.cos(a - y) * q; c.run = d > 5; } }
      } else {
        const drive = g.mode === 'drive', v = g.speed; let ax = tx, az = tz;
        if (drive && !g.sled.by) { const h = g.sled.hitch(); if (p.x < -44) { ax = -38; az = 50.8; } else { ax = h.x + 2; az = h.z; } }
        else if (p.z - tz > 45 && !(drive && !g.sled.loaded)) { const look = 14 + v * 0.8; az = p.z - look; ax = pisteAt(az)[0]; if (p.z - tz < 110) ax += (tx - ax) * 0.6; if (p.z > 28) { ax = -8; az = 18; } }
        if (drive && g.sled.by && !g.sled.loaded) { const W = [[-34, 30], [-32, 6], [-60, -30], [-100, -120], [-130, -240]]; if (wp < W.length) { [ax, az] = W[wp]; if (Math.hypot(ax - p.x, az - p.z) < 9 || p.z < az - 4) wp++; } }
        if (drive && g.sled.loaded) { const W = [[-60, -400], [20, -440]]; if (wq < W.length) { [ax, az] = W[wq]; if (Math.hypot(ax - p.x, az - p.z) < 14) wq++; } }
        const h = wrap(Math.atan2(ax - p.x, -(az - p.z)) - g.heading + turn); c.steer = cl(h * 2.2, -1, 1);
        const lim = g.sled.loaded ? 9 : 14, stop = Math.max(0, d - (g.stepActs.length ? 1 : 3)), vm = Math.min(lim, 1.2 + stop * (drive ? 0.45 : 0.30)) * (Math.abs(h) > 1 ? 0.5 : 1);
        if (v > vm || (d < 5 && !(drive && !g.sled.by))) c.brake = 1; else { c.tuck = v < 4 ? 1 : 0; c.gas = 1; }
        if (drive && !g.sled.by) { const q = g.sled.hitch(), dh = Math.hypot(q.x - p.x, q.z - p.z); if (dh < 3.6 && p.x > -44) { c.gas = 0; c.brake = v > 0.5 ? 1 : 0; } else if (v > 4) c.gas = 0; }
        if (lab === 'Quitarte los esquís' && !useful) c.act = false;
        still = !drive && v < 0.5 && G.phys.mode === 'ski' ? still + 1 / 30 : 0; if (still > 6 && d < 45 && !g.sled.loaded) { still = 0; g.swap(); } // se ha pasado y la señal queda cuesta arriba: a pie
      }
      // atascado: rodea
      stuck += 1 / 30; if (Math.hypot(p.x - old.x, p.z - old.z) > 0.8 || g.busy || G.hud.open || /Aléjate|Pide|Espera|Quédate|trae la/.test(g.goalText)) { old = { x: p.x, z: p.z }; stuck = 0; turn *= 0.97; } if (stuck > 2.5) { turn = (Math.random() < 0.5 ? -1 : 1) * 1.1; stuck = 1; if (g.mode === 'drive') rev = 2.2; }
      if (rev > 0) { rev -= 1 / 30; c.gas = 0; c.brake = 1; c.steer = Math.sign(turn) || 1; }
      if (g.med.active) { c.x = c.y = 0; const W = { ferula: /férula/, collarin: /collarín/, manta: /manta/, vendaje: /vendaje/ }[m.need]; if (/^Coger/.test(lab) && !W.test(lab)) { c.act = false; c.x = Math.floor(t * 4) % 2; } } // de rodillas: elige con izquierda y derecha
      if (lab !== prev) c.act = false; prev = lab;
      set(c); G.advance(1 / 30); g.present(1 / 30); G.hud.update(1 / 30); if (t % 2 < 0.03) await new Promise((r) => setTimeout(r));
    }
    if (m.triage) { let w = 0; const L = () => g.ops.list.filter((q) => m.ids.includes(q.id)); for (; w < 400 && L().some((q) => q.state !== 'RESUELTA'); w += 1 / 30) { g.advance(1 / 30); g.present(1 / 30); } log.push(`${t.toFixed(0)}s los otros: ${L().map((q) => q.by + ' ' + q.state).join(', ')} a los ${w.toFixed(0)} s`); if (L().some((q) => q.state !== 'RESUELTA')) g.last = null; } return { ok: !!g.last, t: g.time, calm: JSON.stringify(g.last), falls: g.falls, log, at: [g.pos.x | 0, g.pos.z | 0], lab: g.done[id] ? g.cur?.label : `${g.cur?.label} ${g.mode}/${G.phys.mode} v${g.speed.toFixed(1)} t${t.toFixed(0)} rumbo${g.heading.toFixed(1)} hacia ${m.x | 0},${m.z | 0} faltan ${g.spill.items.map((q) => `${q.p.x | 0},${q.p.z | 0}`)} caídas ${g.falls}` };
  }, [id, process.argv.includes('--p'), every]).catch((e) => ({ ok: false, log: [e.message.slice(0, 900)], at: [] })); const bad = await page.evaluate(() => window.bad ?? 0); if (bad) errs.push(`${bad} reposiciones distintas`);
  console.log(r.ok && !errs.length ? 'OK  ' : 'MAL ', id, r.ok ? `${r.calm}` : `parado en ${r.at} «${r.lab}»`, errs.join('|')); if (!r.ok || errs.length) process.exitCode = 1;
  if (verbose || !r.ok) console.log(r.log.slice(-16).map((l) => '     ' + l).join('\n'));
  await page.close();
};
await Promise.all(ids.map(play));
await b.close(); await server.close();
