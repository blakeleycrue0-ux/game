// Mundo abierto: continuidad tras un rescate y persistencia de la gente, jugando la versión compilada. Uso: node scripts/abierto.mjs [avisos|gente]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const want = process.argv[2] ?? 'avisos', b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), page = await b.newPage({ viewport: { width: 96, height: 64 } }), errs = [];
page.on('pageerror', (e) => errs.push(e.message)); await page.goto('file://' + process.cwd() + '/jugar/mountain-rescue.html?dev&fixed&q=baja'); await page.waitForFunction(() => window.game?.state === 'menu', null, { timeout: 60000 });
const T = {
  avisos: () => {
    const G = window.game, g = G.g, o = []; G.manual(true); G.begin(); g.bag = true; g.crowd = false; const sim = (s) => G.sim(s, {}), ok = (n, v, x = '') => o.push([n, !!v, x]);
    const run = (f, max) => { let t = 0; while (!f() && t < max) { sim(0.05); t += 0.05; } return t; };
    // rescate recién cerrado en el valle: sigue ahí, sin menú y con otro aviso en camino
    g.walk.place(10, -1280, 0); const at = { x: g.pos.x, z: g.pos.z }; g.begin(G.missions.find((m) => m.id === 'esquiador')); g.finish(g.mission); sim(3);
    ok('cerrar un aviso no te mueve', Math.hypot(g.pos.x - at.x, g.pos.z - at.z) < 0.5); ok('sin pantallas al terminar', !G.hud.open && !g.mission);
    run(() => g.ringing, 90); ok('la radio vuelve a llamar en el valle', g.ringing); g.radio(); sim(0.3); ok('el aviso pide respuesta', G.hud.asking); const first = G.hud.q.text; G.hud.pick(1); sim(1); ok('se puede rechazar', !g.mission && !G.hud.asking);
    run(() => g.ringing, 260); g.radio(); sim(0.3); ok('llega otro distinto', G.hud.asking && G.hud.q.text !== first, G.hud.q?.text); G.hud.pick(0); sim(4); const m = g.mission; ok('aceptado sin pasar por la base', m && Math.hypot(g.pos.x - at.x, g.pos.z - at.z) < 0.5, m?.title);
    ok('la camilla la sube otra patrulla', Math.hypot(g.sled.pos.x - m.x, g.sled.pos.z - m.z) < 8, `${Math.round(Math.hypot(g.sled.pos.x - m.x, g.sled.pos.z - m.z))} m`); ok('accidentado en su sitio', g.patient.on && Math.hypot(g.patient.pos.x - m.x, g.patient.pos.z - m.z) < 1);
    const was = g.patient; g.finish(m); g.walk.place(m.x + 6, m.z + 4, 2.2); G.chase.snapWalk(g.walk); sim(8); ok('el accidentado no se borra a tu lado', was.on); g.walk.place(-40, 30, 0); sim(3); ok('se retira cuando nadie lo ve', !was.on);
    // aviso a mitad de pista
    for (const m of G.missions) g.done[m.id] = 1; g.walk.place(20, -420, 0); g.callT = 0; run(() => g.ringing, 5); g.radio(); sim(0.2); G.hud.pick(0); sim(2); ok('aviso generado cerca y pista abajo', g.mission && g.mission.z < -420 && g.mission.z > -960, `${g.mission?.title}, a ${Math.round(420 + g.mission.z) * -1} m`);
    // helicóptero que recoge al jugador en la pista
    g.clear(); g.kit = 3; g.begin(G.missions.find((m) => m.id === 'vuelo')); const t = run(() => g.heli.landed, 300); ok('el helicóptero recoge en la pista', g.heli.landed && Math.hypot(g.heli.pos.x - 20, g.heli.pos.z + 420) < 75, `${Math.round(t)} s`);
    // ritmo del día
    const h0 = G.day.hour; g.pace = 60; sim(10); const a = G.day.hour - h0; g.pace = 0; const h1 = G.day.hour; sim(10); ok('ritmo del día configurable', Math.abs(a - 600 / 3600) < 0.01 && G.day.hour === h1); return o;
  },
  gente: () => {
    const G = window.game, g = G.g, o = [], L = g.skiers.list; G.manual(true); G.begin(); g.bag = true; g.callT = 1e9; G.day.hour = 10; g.pace = 0; let jump = 0, vanish = 0, worst = ''; const st = new Set(), prev = L.map(() => null);
    const spots = [[0, 10], [10, -200], [25, -480], [20, -800], [-30, -1262], [44, 28], [-20, -1262]], cam = G.cam.position;
    for (let k = 0; k < spots.length * 420; k++) { const i = Math.floor(k / 420); if (k % 420 === 0) { g.walk.place(spots[i][0], spots[i][1], 0); prev.fill(null); G.chase.snapWalk(g.walk); } G.advance(0.05); g.present(0.05);
      L.forEach((p, j) => { st.add(p.state); const d = Math.hypot(p.pos.x - g.pos.x, p.pos.z - g.pos.z), q = prev[j]; if (q && p.state !== 'viaja' && q.s !== 'viaja') { const v = Math.hypot(p.pos.x - q.x, p.pos.z - q.z); if (v > 1.4) { jump++; worst = `${q.s}→${p.state} ${v.toFixed(1)} m a ${d | 0} m`; } if (q.on && !p.on && d < 140) vanish++; } prev[j] = { x: p.pos.x, z: p.pos.z, s: p.state, on: p.on }; }); }
    o.push(['nadie salta de sitio', !jump, `${jump} ${worst}`], ['nadie desaparece a menos de 140 m', !vanish], ['recorren todo el ciclo', st.size >= 7, [...st].join(' ')], ['hay esquiadores y snowboarders', L.some((p) => p.board) && L.some((p) => !p.board), `${L.filter((p) => p.board).length} de ${L.length} en tabla`]); return o;
  },
};
const r = await page.evaluate(T[want]); for (const [n, v, x] of r) { console.log(v ? 'OK  ' : 'MAL ', n, x ?? ''); if (!v) process.exitCode = 1; } if (errs.length) { console.log('ERRORES', errs.slice(0, 3)); process.exitCode = 1; } await b.close();
