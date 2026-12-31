// Capturas reproducibles para revisar la calidad visual. Uso: node scripts/shots.mjs [nombres...] [--q=alta] [--size=1280x720]
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { createServer } from 'vite';
const { chromium } = createRequire(import.meta.url)('playwright');
const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) ?? `--${k}=${d}`).split('=')[1];
const names = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const [w, h] = arg('size', '1280x720').split('x').map(Number);
const out = arg('out', 'shots'), pre = arg('pre', '');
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
  const g = game; g.free(); g.auto(false);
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
  const g = game; g.free(); g.auto(false);
  const x = g.poseAt?.[0] ?? 4, z = g.poseAt?.[1] ?? -14, y = g.field.height(x, z);
  const w = { pos: { x, y, z }, heading: 0.5, speed, act };
  g.rig.update = (dt) => g.rig.walk(dt, w);
  for (let i = 0; i < sec * 60; i++) g.rig.walk(1 / 60, w);
  g.phys.pos.x = x; g.phys.pos.z = z; g.phys.pos.y = y;
  g.chase.update = () => { const c = g.cam; c.fov = fov; c.updateProjectionMatrix(); c.position.set(x + Math.sin(0.5 + a) * dist, y + up, z - Math.cos(0.5 + a) * dist); c.lookAt(x, y + look, z); c.updateMatrixWorld(); };
}, [act, speed, a, dist, up, look, sec, fov]);
const view = (p, t, fov) => async () => { await at(20, 0, 0, 0); await page.evaluate(([x, z]) => { game.phys.pos.x = x; game.phys.pos.z = z; game.phys.pos.y = game.field.height(x, z); }, [t[0], t[2]]); await cam(p, t, fov); };
const run = (f) => () => page.evaluate(`(async()=>{const game=window.game,g=game.g;${f}})()`);
const UNTIL = `const until=(re,c={})=>{for(let i=0;i<900&&!re.test(g.goalText);i++)game.sim(0.1,c);return g.goalText};`;
const hour = (h) => page.evaluate((h) => { game.day.hour = h; for (let i = 0; i < 3; i++) game.present(0.01); }, h);
const SHOTS = {
  k_cabina: run(UNTIL+`game.begin(); g.bag=true; g.begin((await import('/src/game/missions.ts')).MISSIONS[5]); g.kit=true; until(/cabina parada/); const h=g.target; g.walk.place(h.x,h.z+0.5,0.5); g.d.chase.snapWalk(g.walk,0.5); until(/Asegura/); until(/Baja a/,{act:true}); game.sim(0.1,{}); game.sim(3.6,{act:true}); game.hud.hush();`),
  k_zoom: async () => { await SHOTS.k_cabina(); await run('const q=g.patient.pos; game.cam.position.set(q.x+3.5,q.y+1,q.z+3.5); game.cam.lookAt(q.x,q.y,q.z); game.cam.updateMatrixWorld(); game.g.present=()=>{};')(); },
  k_medico: run(UNTIL+`game.begin(); g.bag=true; const m=(await import('/src/game/missions.ts')).MISSIONS[0]; g.begin(m); g.kit=true; until(/Engancha/); g.sled.by='ski'; until(/Llega/); g.sled.by=null; g.sled.place(m.x-3.5,m.z+2.6,0.2); g.walk.place(m.x-0.8,m.z+1.6,0.4); game.chase.snapWalk(g.walk,0.9); until(/Valora/); game.sim(1.2,{act:true}); game.hud.hush();`),
  k_material: run(UNTIL+`game.begin(); g.bag=true; const m=(await import('/src/game/missions.ts')).MISSIONS[0]; g.begin(m); g.kit=true; until(/Engancha/); g.sled.by='ski'; until(/Llega/); g.sled.by=null; g.sled.place(m.x-3.5,m.z+2.6,0.2); g.walk.place(m.x-0.8,m.z+1.6,0.4); game.chase.snapWalk(g.walk,0.9); until(/Valora/); until(/Elige/,{act:true}); game.sim(0.2,{});`),
  j_inicio: run(`game.begin(); game.sim(1,{});`),
  j_dentro: run(`game.begin(); g.walk.place(-49.5,41.5,-1.2); game.chase.snapWalk(g.walk); game.sim(1.2,{});`),
  j_moto: run(`game.begin(); g.bag=true; g.moto.place(-30,30,0.3); g.sled.place(-31,34,0.3); g.sled.by='moto'; g.mount(); game.sim(2.6,{gas:1});`),
  j_camilla: run(`game.begin(); g.bag=true; g.walk.place(20,-128,0); g.sled.place(20,-125.5,0); g.sled.load(true); g.patient.on=true; g.calm=80; g.skisOn(true); game.sim(2.6,{});`),
  j_herido: run(`game.begin(); g.bag=g.kit=true; g.begin((await import('/src/game/missions.ts')).MISSIONS[0]); g.sled.by='ski'; game.sim(0.2,{}); const m=g.mission; g.walk.place(m.x-1.5,m.z+3.2,0.4); g.set('walk'); g.sled.place(m.x-3,m.z+3,0.2); game.chase.snapWalk(g.walk,0.5); game.sim(1.5,{});`),
  j_plano: run(`game.begin(); g.bag=true; g.begin((await import('/src/game/missions.ts')).MISSIONS[1]); g.walk.place(20,-128,0); g.goal('x',{x:85,z:-534,r:85,label:'Zona de búsqueda'}); g.map();`),
  j_hoja: run(`game.begin(); g.bag=g.kit=true; g.done={esquiador:183}; g.offers();`),
  j_material: run(`game.begin(); g.bag=g.kit=true; const m=(await import('/src/game/missions.ts')).MISSIONS[0]; g.begin(m); g.sled.by='ski'; g.sled.by='ski'; g.script.next(); g.script.next(); g.script.next(); g.sled.by=null; g.sled.place(m.x-3,m.z+3,0.2); g.walk.place(m.x-0.6,m.z+1.7,0.3); g.set('walk'); game.chase.snapWalk(g.walk,0.9); game.sim(0.3,{}); game.sim(2,{act:true});`),
  j_heli: run(`game.begin(); g.bag=g.kit=true; g.walk.place(30,-955,0.6); game.chase.snapWalk(g.walk,0.6); g.heli.pos.set(44,game.field.height(44,-975)+4,-975); g.heli.to.set(44,game.field.height(44,-975),-975); g.heli.home=false; g.heli.rpm=g.heli.engine=g.heli.load=1; g.heli.phase='descenso'; g.heli.state='aterrizando'; game.sim(1.6,{});`),
  j_cabina: run(`game.begin(); g.bag=g.kit=true; g.begin((await import('/src/game/missions.ts')).MISSIONS[5]); g.sled.by=null; game.sim(0.1,{}); const h=game.base.lift.stopAt(g.mission.z); g.walk.place(h.x,h.z+0.6,0); game.chase.snapWalk(g.walk,0.5); for(let i=0;i<5;i++){game.sim(1.2,{act:true});} game.sim(0.1,{}); game.sim(3.4,{act:true}); game.chase.tilt=-0.25;`),
  j_puesto: run(`game.begin(); g.bag=true; g.walk.place(40,-1262,1.57); g.sled.place(37.7,-1262,1.57); g.sled.load(true); g.patient.on=true; g.calm=80; g.skisOn(true); game.chase.snap(game.phys); game.sim(0.6,{brake:1});`),
  j_tormenta: run(`game.begin(); g.bag=true; g.storm=g.stormTo=0.8; g.walk.place(60,-330,0); g.skisOn(); g.d.phys.vel.set(0,-1,-7); game.sim(1.5,{});`),

  l_abordo: run(`game.begin(); const L=game.base.lift; g.walk.place(-61.4,-1296.2,0); g.d.chase.snapWalk(g.walk,0.4); let n=0; while(!/Subir a la cab/.test(g.cur?.label??'')&&n++<900) game.sim(0.1,{}); game.sim(0.1,{act:true}); game.sim(26,{}); game.present(0.01)`),
  l_abordo2: async () => { await SHOTS.l_abordo(); await run('game.chase.yaw+=0.75; game.sim(20,{}); game.present(0.01)')(); }, l_sube: run(`game.begin(); g.walk.place(-61.4,-1296.2,0); g.d.chase.snapWalk(g.walk,-0.6); let n=0; while(!/Subir a la cab/.test(g.cur?.label??'')&&n++<900) game.sim(0.1,{}); game.sim(0.1,{act:true}); game.sim(0.7,{}); game.present(0.01)`),
  l_gente: run(`game.begin(); g.walk.place(-58.0,-1284.6,2.6); g.d.chase.snapWalk(g.walk,2.6); game.sim(40,{}); game.present(0.01)`), l_reposo: run(`game.begin(); g.walk.place(44,27,0.9); g.d.chase.snapWalk(g.walk,0.9); game.sim(6,{}); game.present(0.01)`),
  d_alba: async () => { await at(-60,0,6,2); await hour(8.1); }, d_medio: async () => { await at(-60,0,6,2); await hour(12.7); }, d_tarde: async () => { await at(-60,0,6,2); await hour(17.2); }, d_noche: async () => { await at(-60,0,6,2); await hour(20.5); },
  n_valle: async () => { await SHOTS.l_valle(); await hour(18.1); }, n_dentro: async () => { await SHOTS.l_dentro(); await hour(20.5); }, n_base: async () => { await SHOTS.b_frente(); await hour(18.0); }, n_base2: async () => { await SHOTS.b_frente(); await hour(21); }, n_hall: async () => { await SHOTS.b_hall(); await hour(20.5); },
  l_valle: view([-44, 3.6, -1274], [-64, 3.0, -1290], 58), l_frente: view([-60, 2.0, -1262], [-66, 3.4, -1290], 56), l_dentro: view([-60.2, 1.75, -1286.4], [-66.5, 1.7, -1296], 74), l_cola: view([-61.2, 1.7, -1292.4], [-66.6, 1.8, -1297.5], 74), l_polea: view([-70.6, 1.7, -1285.5], [-65.5, 3.4, -1296.5], 72), l_sup: view([44, 3.2, 28], [61, 3.0, 43], 58), l_lat: view([-50, 1.9, -1293], [-60, 2.6, -1289], 64),
  b_frente: view([-22, 3.4, 33], [-46, 2.2, 41], 60), b_aire: view([-8, 24, 4], [-50, 0, 36], 55), b_hall: view([-46.8, 2.0, 45.2], [-53, 1.1, 37], 72), b_hall2: view([-54.4, 2.0, 35], [-49, 1.1, 43], 72),
  b_enf: view([-56, 2.0, 39.2], [-62, 0.9, 36], 72), b_desc: view([-56, 2.0, 40.6], [-62, 0.9, 43.6], 72), b_garaje: view([-37, 1.9, 53.5], [-46, 1.0, 50.5], 58), b_heli: view([-52, 2.6, 13], [-64, 1.8, 22], 52),
  b_camilla: view([-39.6, 1.9, 34.6], [-42.4, 0.5, 35], 60), v_mata: async () => { await at(-300, 0, 0, 0); const [x, z] = await page.evaluate(() => { const t = game.forest.trees.find((t) => t.kind === 11 && t.z < -250 && t.z > -420 && Math.abs(t.x) < 120); return [t.x, t.z]; }); await cam([x + 3, 1.3, z + 3.2], [x, 0.6, z], 52); },
  v_toc: async () => { await at(-300, 0, 0, 0); const [x, z] = await page.evaluate(() => { const t = game.forest.trees.find((t) => t.kind === 10 && t.z < -250 && t.z > -620 && Math.abs(t.x) < 160); return [t.x, t.z]; }); await cam([x + 3, 1.4, z + 3.2], [x, 0.6, z], 58); },
  h_lod1: view([-86, 5, 40], [-64, 1.6, 21.8], 26), h_lod2: view([-112, 14, 60], [-64, 1.6, 21.8], 14),
  h_lado: view([-60, 2.6, 33.5], [-64, 1.7, 21.8], 48), h_tres: view([-72, 2.0, 30.5], [-64, 1.6, 21.8], 48), h_morro: view([-73.5, 1.5, 24.5], [-66, 1.4, 21.8], 42), h_cola: view([-53, 3.4, 26.5], [-60, 1.9, 21.8], 46), h_cerca: view([-69.2, 1.7, 25.6], [-66, 1.4, 21.8], 50), h_arriba: view([-70, 12, 12], [-64, 1.5, 21.8], 46), h_lejos: view([-30, 6, 40], [-64, 1.5, 21.8], 40),
  b_cat: view([-39.5, 2.0, 45.6], [-33.5, 1.4, 52.4], 50), b_banco: view([-24, 1.8, 68], [-24.5, 0.3, 61], 55), b_op: view([-50.8, 1.9, 42.6], [-54.6, 1.35, 39.6], 60), b_ent: view([-51.6, 1.8, 41.2], [-46.6, 1.2, 40.2], 66), b_enf2: view([-62.6, 1.9, 36.0], [-58.6, 1.2, 39.2], 70), b_des2: view([-56.4, 1.8, 43.8], [-61.4, 1.1, 41.2], 66), b_gar2: view([-48.2, 2.0, 49.0], [-56.5, 1.0, 52.8], 66), b_ext: view([-27.5, 2.6, 46.5], [-42, 1.6, 49], 60), b_norte: view([-46, 2.8, 24.5], [-58, 1.2, 33.5], 58), b_heli2: view([-57.5, 1.9, 13.5], [-64, 1.7, 21.8], 42), b_heli3: view([-73, 2.2, 14.5], [-64, 1.8, 21.8], 42), b_sm: view([-39.2, 1.25, 48.6], [-42.8, 0.5, 50.6], 40), b_moto: view([-39.6, 1.5, 48.2], [-42.5, 0.6, 50.5], 50), b_valle: view([22, 3.2, -1246], [50, 1.4, -1262], 58), b_lift: view([42, 3, 20], [62, 4.5, 40], 62), b_linea: view([-10, 5, -250], [16, 9, -420], 60),
  m_frente: () => pose('stand', 0, 0.5, 3.4, 1.4, 0.95), m_detras: () => pose('stand', 0, 2.75, 3.4, 1.6, 0.95),
  m_lado: () => pose('stand', 0, 1.6, 3.4, 1.4, 0.95), m_cara: () => pose('stand', 0, 0.55, 1.5, 1.72, 1.55), m_espalda: () => pose('stand', 0, 2.9, 1.6, 1.6, 1.35),
  m_anda: () => pose('stand', 1.5, 1.5, 3.6, 1.2, 0.9, 1.3), m_anda2: () => pose('stand', 1.5, 1.5, 3.6, 1.2, 0.9, 1.6), m_corre: () => pose('stand', 3.8, 1.5, 3.6, 1.2, 0.9, 1.4), m_corre2: () => pose('stand', 3.8, 1.2, 3.6, 1.2, 0.9, 1.55),
  m_rodilla: () => pose('kneel', 0, 1.2, 3.2, 1.2, 0.6), m_trabaja: () => pose('work', 0, -0.9, 3.2, 1.2, 0.6), m_radio: () => pose('radio', 0, 0.4, 2.4, 1.6, 1.3), m_saluda: () => pose('wave', 0, 0.4, 3.8, 1.4, 1.1),
  m_tumbado: () => pose('lie', 0, 1.2, 3.2, 1.6, 0.3), m_herido: () => pose('hurt', 0, 0.9, 3.2, 1.3, 0.4), m_sentado: () => pose('sit', 0, 1.1, 3.2, 1.3, 0.8),
  f_sube: run(`game.flight(); { const q=g.doorway(); g.walk.place(q.x,q.z,0); } game.sim(0.4,{}); game.sim(0.1,{act:true}); game.sim(1.6,{}); g.heli.engine=g.heli.rpm=1; if(g.heli.state!=='apagado') { g.heli.state='listo'; g.heli.t=0; } for(let i=0;i<500&&!(g.heli.agl>6);i++) game.sim(0.5,{}); `),
  f_crucero: run(`game.flight(); { const q=g.doorway(); g.walk.place(q.x,q.z,0); } game.sim(0.4,{}); game.sim(0.1,{act:true}); game.sim(1.6,{}); g.heli.engine=g.heli.rpm=1; if(g.heli.state!=='apagado') { g.heli.state='listo'; g.heli.t=0; } for(let i=0;i<500&&!(g.heli.phase==='crucero'&&g.heli.speed>22);i++) game.sim(0.5,{}); `),
  f_freno: run(`game.flight(); { const q=g.doorway(); g.walk.place(q.x,q.z,0); } game.sim(0.4,{}); game.sim(0.1,{act:true}); game.sim(1.6,{}); g.heli.engine=g.heli.rpm=1; if(g.heli.state!=='apagado') { g.heli.state='listo'; g.heli.t=0; } for(let i=0;i<500&&!(g.heli.phase==='crucero'&&Math.hypot(g.heli.pos.x+106,g.heli.pos.z+924)<130);i++) game.sim(0.5,{}); `),
  f_baja: run(`game.flight(); { const q=g.doorway(); g.walk.place(q.x,q.z,0); } game.sim(0.4,{}); game.sim(0.1,{act:true}); game.sim(1.6,{}); g.heli.engine=g.heli.rpm=1; if(g.heli.state!=='apagado') { g.heli.state='listo'; g.heli.t=0; } for(let i=0;i<500&&!(g.heli.phase==='descenso'&&g.heli.agl<3.5);i++) game.sim(0.5,{}); `),
  f_tierra: run(`game.flight(); { const q=g.doorway(); g.walk.place(q.x,q.z,0); } game.sim(0.4,{}); game.sim(0.1,{act:true}); game.sim(1.6,{}); g.heli.engine=g.heli.rpm=1; if(g.heli.state!=='apagado') { g.heli.state='listo'; g.heli.t=0; } for(let i=0;i<500&&!(g.heli.landed);i++) game.sim(0.5,{}); game.sim(1,{}); game.sim(0.1,{act:true}); game.sim(1.5,{});`),
  f_abajo: run(`game.begin(); g.skiers.on=false; g.kit=true; g.walk.place(-122,-908,2.4); game.chase.snapWalk(g.walk,2.4); g.heli.engine=g.heli.rpm=1; g.heli.state="listo"; g.heli.send(-106,-924); for(let i=0;i<500&&!(g.heli.phase==="descenso"&&g.heli.agl<4);i++) game.sim(0.5,{});`),
  f_base: run(`game.flight(); game.sim(1,{});`),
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
await page.evaluate(async () => { const m = await import('/src/world/layout.ts'); game.lines = { p: m.pisteAt, t: m.trailAt }; game._cu = game.chase.update.bind(game.chase); delete game.chase.update; game._ru = game.rig.update; });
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
  await page.evaluate(() => { delete game.chase.update; delete game.rig.update; });
  await SHOTS[n]();
  if (n !== 'menu') await page.evaluate(() => { game.cam.near = 0.12; });
  await page.waitForTimeout(n === 'menu' ? 400 : 600);
  const info = await page.evaluate(() => { game.present(1 / 60); game.present(1 / 60); const r = game.renderer.info.render; const k = r.calls + ' llamadas, ' + (r.triangles / 1000 | 0) + 'k tris'; game.phys.speed; return k; });
  if (arg('ui', '') === '') await page.addStyleTag({ content: '#note,#dev{display:none!important}' });
  await page.screenshot({ path: `${out}/${pre}${n}.png` });
  console.log(n, info);
}
await b.close();
await server.close();
