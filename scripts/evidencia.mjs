// Evidencias: juega un HTML ya compilado (el que se entrega) y guarda capturas o vídeo de momentos concretos.
// node scripts/evidencia.mjs <escena...> [--html=jugar/mountain-rescue.html] [--dir=Docs/Capturas/01_Helicoptero] [--pre=despues_] [--size=1280x720] [--q=alta]
// Las escenas `v_*` graban vídeo: el juego avanza fotograma a fotograma, así que el movimiento es el real aunque aquí se dibuje despacio.
import { createRequire } from 'node:module'; import { mkdirSync, rmSync } from 'node:fs'; import { resolve } from 'node:path'; import { execFileSync } from 'node:child_process';
const { chromium } = createRequire(import.meta.url)('playwright');
const arg = (k, d) => { const a = process.argv.find((q) => q.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; }, names = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const [W, H] = arg('size', names[0]?.startsWith('v_') ? '854x480' : '1280x720').split('x').map(Number), dir = arg('dir', 'shots/ev'), pre = arg('pre', ''); mkdirSync(dir, { recursive: true });
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--allow-file-access-from-files'] });
const page = await b.newPage({ viewport: { width: W, height: H } }), errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => m.type() === 'error' && errs.push(m.text().slice(0, 400)));
await page.goto(`file://${resolve(arg('html', 'jugar/mountain-rescue.html'))}?dev&fixed&q=${arg('q', 'alta')}${arg('mas', '')}`); await page.waitForFunction(() => window.game?.state === 'menu', null, { timeout: 60000 });
await page.addStyleTag({ content: '#dev{display:none!important} #menu,#fade{transition:none!important}' });
await page.evaluate(() => {
  const G = game; G.manual(true); const E = (window.E = {});
  E.gy = (x, z) => G.world.height(x, z);
  /** cámara fija: solo para mirar, el juego sigue igual */
  E.cam = (p, t, fov = 50) => { const f = () => { const c = G.cam; c.fov = fov; c.near = 0.12; c.updateProjectionMatrix(); const P = typeof p === 'function' ? p() : p; c.position.set(P[0], E.gy(P[0], P[2]) + P[1], P[2]); const q = typeof t === 'function' ? t() : [t[0], E.gy(t[0], t[2]) + t[1], t[2]]; c.lookAt(...q); c.updateMatrixWorld(); }; for (const k of ['walk', 'update', 'heli', 'cabin']) G.chase[k] = f; };
  E.ms = G.missions; E.missions = async () => G.missions;
  E.free = () => { for (const k of ['walk', 'update', 'heli', 'cabin']) delete G.chase[k]; };
  E.sim = (s, c = {}) => G.sim(s, c); E.until = (f, max = 200, c = {}) => { let t = 0; while (!f() && t < max) { G.sim(0.05, c); t += 0.05; } return t; };
  E.shift = (h) => { G.begin(); G.g.bag = true; G.g.callT = 1e9; G.hud.hush(); if (h) G.day.hour = h; };
  /** helicóptero en crucero hacia un punto */
  E.heli = (x, z, from = 60) => { const h = G.g.heli; h.reset(); h.engine = h.rpm = h.load = 1; h.state = 'listo'; h.send(x, z); h.t = 9; E.until(() => h.phase === 'crucero', 60); h.pos.set(x + from, E.gy(x + from, z + from * 0.6) + 34, z + from * 0.6); h.heading = Math.atan2(-from, from * 0.6); h.vel.set(-9, -1, -5.4); return h; };
});
const ev = (f, a) => page.evaluate(`(async(a)=>{const game=window.game,g=game.g,E=window.E;${f}})(${JSON.stringify(a ?? null)})`);
let cur = '';
const shot = async (n) => { await ev('game.present(1/600);game.present(1/600)'); const p = `${dir}/${pre}${cur}${n ? '_' + n : ''}.jpg`; await page.screenshot({ path: p, type: 'jpeg', quality: 86 }); console.log(p); };
/** vídeo: `sec` segundos a `fps`, con los mandos que devuelva `c` (texto de función de t) */
const film = async (sec, c = '{}', fps = 15) => {
  const tmp = `${dir}/.f_${pre}${cur}`; rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true }); const n = Math.round(sec * fps);
  for (let i = 0; i < n; i++) { await ev(`const t=a; game.sim(${1 / fps}, ${c}); game.present(1/1200)`, i / fps); await page.screenshot({ path: `${tmp}/${String(i).padStart(4, '0')}.jpg`, type: 'jpeg', quality: 88 }); }
  const o = `${dir}/${pre}${cur.replace(/^v_/, '')}.mp4`; execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', `${tmp}/%04d.jpg`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '25', '-preset', 'slow', '-movflags', '+faststart', o]);
  if (!arg('keep', '')) rmSync(tmp, { recursive: true, force: true }); console.log(o);
};
const run = (sec, c, every) => film(sec, c, every);
const LZ = [44, -975];
const S = {
  // ---- helicóptero
  heli_nieve: async () => { await ev(`E.shift(11); g.crowd=false; g.walk.place(${LZ[0] + 14},${LZ[1] + 27},3.6); E.heli(${LZ}); E.cam([${LZ[0] - 17},1.8,${LZ[1] + 12}],()=>[g.heli.pos.x,Math.min(g.heli.pos.y+0.8,E.gy(${LZ})+9),g.heli.pos.z],52)`);
    for (const [n, h] of [['1_18m', 18], ['2_9m', 9], ['3_4m', 4], ['4_1m', 1.0]]) { await ev(`E.until(()=>g.heli.agl<${h},120)`); await shot(n); } await ev(`E.until(()=>g.heli.landed,60); E.sim(1.5)`); await shot('5_posado'); await ev(`g.heli.back(); E.until(()=>g.heli.agl>2.2,60); E.sim(0.3)`); await shot('6_despegue'); },
  heli_noche: async () => { await ev(`E.shift(19.2); g.crowd=false; g.walk.place(${LZ[0] + 14},${LZ[1] + 27},3.6); const h=E.heli(${LZ}); E.cam([${LZ[0] - 17},1.8,${LZ[1] + 12}],()=>[g.heli.pos.x,g.heli.pos.y+0.6,g.heli.pos.z],50); E.until(()=>h.agl<9,120)`); await flash(); await shot('9m'); await ev('E.until(()=>g.heli.landed,60)'); await flash(); await shot('posado'); },
  heli_dia: async () => { await ev(`E.shift(16.2); g.crowd=false; g.walk.place(${LZ[0] + 14},${LZ[1] + 27},3.6); const h=E.heli(${LZ}); E.cam([${LZ[0] - 17},1.8,${LZ[1] + 12}],()=>[g.heli.pos.x,g.heli.pos.y+0.6,g.heli.pos.z],46); E.until(()=>h.agl<11,120)`); await flash(); await shot(); },
  v_heli: async () => { await ev(`E.shift(11); g.crowd=false; g.walk.place(${LZ[0] + 14},${LZ[1] + 27},3.6); E.heli(${LZ},90); E.cam([${LZ[0] - 17},1.8,${LZ[1] + 12}],()=>[g.heli.pos.x,g.heli.pos.y+0.4,g.heli.pos.z],54); E.until(()=>g.heli.agl<22&&g.heli.phase!=='crucero'||g.heli.agl<14,60)`); await film(+arg('sec', 16), '{}', +arg('fps', 12)); },
  // ---- esquiador
  huellas: async () => { await ev(`E.shift(10.5); game.free(); game.phys.reset(34,-420); game.phys.vel.set(0,-3,-13); game.chase.snap(game.phys); window.HP=[]; const go=(s,c)=>{for(let i=0;i<s*20;i++){E.sim(0.05,c); HP.push([game.phys.pos.x,game.phys.pos.z]);}}; go(1.2,{steer:-0.75}); go(1.3,{steer:0.85}); go(1.0,{steer:-0.8}); go(0.35,{steer:0}); go(0.75,{brake:1}); E.sim(0.6,{brake:1})`);
    for (const [n, k, h, D] of [['carving', 28, 1.7, 3.4], ['curva', 50, 2.6, 6], ['derrape', 86, 1.3, 2.6]]) { await ev(`const [x,z]=HP[${k}],[x2,z2]=HP[${k}-6]; E.cam([x+0.9,${h},z-${D}],[x2,0,z2],50)`); await shot(n); } },
  esquia: async () => { await ev(`E.shift(10.5); game.free(); game.phys.reset(34,-420); game.phys.vel.set(0,-3,-14); game.chase.snap(game.phys)`); for (const [n, s, c] of [['1_entra', 0.45, '{steer:-0.7}'], ['2_canto', 0.8, '{steer:-0.9}'], ['3_cambio', 0.5, '{steer:0.6}'], ['4_derrapa', 0.8, '{steer:1}'], ['5_frena', 0.5, '{brake:1}']]) { await ev(`E.sim(${s},${c}); const p=game.phys,q=p.pos,A=p.course; E.cam([q.x+Math.sin(A+2.5)*4.4,1.35,q.z-Math.cos(A+2.5)*4.4],()=>[game.phys.pos.x,game.phys.pos.y+0.8,game.phys.pos.z],44)`); await shot(n); } },
  v_esquia: async () => { await ev(`E.shift(10.5); game.free(); game.phys.reset(34,-420); game.phys.vel.set(0,-3,-10); game.chase.snap(game.phys)`); await film(+arg('sec', 9), '({steer:t<7.4?Math.sin(t*1.9)*-0.9:0,brake:t>7.6?1:0})', 15); },
  v_anda: async () => { await ev(`E.shift(10.5); g.walk.place(-24,30,0.4); E.cam([-19,1.5,24],()=>[g.walk.pos.x,g.walk.pos.y+0.95,g.walk.pos.z],38); game.chase.heading=0`); await film(+arg('sec', 8), '({x:t<2.6?-0.1:t<4.8?0.75:t<6.2?-0.8:0,y:t<2.6?0.7:t<4.8?0.35:t<6.2?0.55:0,run:t>4.8&&t<6.2})', 15); },
  ...(await import('./evidencia_mas.mjs').catch(() => ({ default: () => ({}) }))).default({ ev: (f, a) => ev(f, a), shot: (n) => shot(n), film: (...a) => film(...a), arg, page }),
  ...(await import('./evidencia_choques.mjs')).default({ ev: (f, a) => ev(f, a), film: (...a) => film(...a) }),
  ...(await import('./evidencia_gente.mjs')).default({ ev: (f, a) => ev(f, a), shot: (n) => shot(n), film: (...a) => film(...a), arg }),
  ...(await import('./evidencia_caidas.mjs')).default({ ev: (f, a) => ev(f, a), shot: (n) => shot(n), film: (...a) => film(...a), arg }),
  ...(await import('./evidencia_parque.mjs')).default({ ev: (f, a) => ev(f, a), shot: (n) => shot(n), film: (...a) => film(...a), arg }),
  ...(await import('./evidencia_silla.mjs')).default({ ev: (f, a) => ev(f, a), shot: (n) => shot(n), film: (...a) => film(...a), arg }),
  ...(await import('./evidencia_estacion.mjs')).default({ ev: (f, a) => ev(f, a), shot: (n) => shot(n), film: (...a) => film(...a), arg }),
  ...(await import('./evidencia_base.mjs')).default({ ev: (f, a) => ev(f, a), shot: (n) => shot(n), film: (...a) => film(...a), arg }),
  ...(await import('./evidencia_mundo.mjs')).default({ ev: (f, a) => ev(f, a), shot: (n) => shot(n), film: (...a) => film(...a) }),
  ...(await import('./evidencia_infra.mjs')).default({ ev: (f, a) => ev(f, a), shot: (n) => shot(n), film: (...a) => film(...a), arg }),
  ...(await import('./evidencia_redes.mjs')).default({ ev: (f, a) => ev(f, a), shot: (n) => shot(n), film: (...a) => film(...a) }),
  ...(await import('./evidencia_inter.mjs')).default({ ev: (f, a) => ev(f, a), shot: (n) => shot(n), film: (...a) => film(...a), arg, page }),
  ...(await import('./evidencia_v09.mjs')).default({ ev: (f, a) => ev(f, a), shot: (n) => shot(n), film: (...a) => film(...a), arg, page }),
};
/** espera al destello de la baliza */
async function flash() { await ev(`let best=0,at=0; const T=game.G.uTime; for(let i=0;i<90;i++){E.sim(1/60); const t=T.value; const v=(g.heli.craft.flash?.()??Math.pow(Math.max(0,Math.sin(t*5.2)),6)); if(v>0.93) break;}`); }
for (const n of names) { cur = n; await ev('E.free(); game.hud.close(true)'); if (!S[n]) { console.log('sin escena', n, Object.keys(S).join(' ')); continue; } await S[n](); }
if (errs.length) console.log('ERRORES', [...new Set(errs)].join('\n')); await b.close();
