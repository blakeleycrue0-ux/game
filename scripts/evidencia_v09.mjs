// Escenas de la fase 1 de la v0.9: central, alarma, equipos y varias incidencias. Todas ocurren dentro de la partida compilada.
import { execFileSync } from 'node:child_process'; import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
export default ({ ev, shot, film, arg, page }) => {
  const start = (h = 11) => `E.shift(${h}); g.crowd=${arg('crowd', '0') === '1'}; const T=(n)=>g.teams.find(t=>t.name===n); const mk=(id,z,h=0.55)=>{ const was={...g.done}; for(const m of E.ms) g.done[m.id]=1; let r; for(let n=0;n<30&&!r;n++){ g.rounds=id; r=g.choose(); } g.done=was; return r; }; g.newsN=9; g.goal('De patrulla. Esquía o espera un aviso'); E.flash=()=>{ for(let i=0;i<60&&g.d.base.alarm.glow<.85;i++) E.sim(1/60); };`;
  const T = (n) => `const t=g.teams.find(q=>q.name==='${n}');`, by = (f, r, h, th, fov) => `E.cam([0,0,0],[0,0,0],${fov}); { const c0=()=>{ const c=game.cam, m=t.moto, s=Math.sin(m.heading), k=-Math.cos(m.heading); const x=m.pos.x+s*${f}-k*${r}, z=m.pos.z+k*${f}+s*${r}; c.fov=${fov}; c.near=.12; c.updateProjectionMatrix(); c.position.set(x,E.gy(x,z)+${h},z); c.lookAt(m.pos.x,m.pos.y+${th},m.pos.z); c.updateMatrixWorld(); }; for(const q of ['walk','update','heli','cabin']) game.chase[q]=c0; }`;
  /**
   * Vídeo con el sonido del propio juego. El navegador pinta despacio aquí, así que se graba fotograma a fotograma: el motor de audio del juego
   * (los mismos nodos, voces y filtros) se crea sobre un contexto que graba y se detiene en cada fotograma. Imagen y sonido salen de la misma
   * partida y del mismo instante; no se añade ni se monta nada después. `acts`: pulsaciones reales de teclado o ratón, con su segundo.
   */
  const sound = async (name, sec, before, acts = [], c = '{}', fps = +arg('fps', 12)) => {
    const dir = arg('dir', 'shots/ev'), tmp = `${dir}/.f_${name}`, n = Math.round(sec * fps); rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true }); let k = 0;
    await page.exposeFunction('__frame', async (i) => {
      while (k < acts.length && acts[k][0] <= i / fps + 1e-6) { const a = acts[k++][1]; if (typeof a === 'string') await page.keyboard.press(a); else await a(); }
      await ev(`const t=a; game.sim(${1 / fps}, ${c}); game.present(1/1200)`, i / fps); await page.screenshot({ path: `${tmp}/${String(i).padStart(4, '0')}.jpg`, type: 'jpeg', quality: 86 });
    });
    await ev(`const S=game.sound, oc=window.OC=new OfflineAudioContext(2, Math.ceil(${sec}*44100), 44100); const go=OfflineAudioContext.prototype.resume; oc.resume=()=>Promise.resolve(); window.GO=()=>go.call(oc); if(S.c) throw new Error('el audio ya estaba en marcha'); S.make=()=>oc; S.start(); ` + before);
    const wav = Buffer.from(await page.evaluate(async ({ n, fps }) => {
      const oc = window.OC; const step = (i) => oc.suspend(i / fps).then(async () => { await window.__frame(i); if (i + 1 < n) step(i + 1); await window.GO(); }); step(0); const b = await oc.startRendering(), L = b.getChannelData(0), R = b.getChannelData(1), o = new Int16Array(L.length * 2); for (let i = 0; i < L.length; i++) { o[i * 2] = Math.max(-1, Math.min(1, L[i])) * 32767; o[i * 2 + 1] = Math.max(-1, Math.min(1, R[i])) * 32767; }
      const u = new Uint8Array(o.buffer); let t = ''; for (let i = 0; i < u.length; i += 32768) t += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(t);
    }, { n, fps }), 'base64'); writeFileSync(`${tmp}/s.raw`, wav); const f = `${dir}/${arg('pre', '')}${name}.mp4`;
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', `${tmp}/%04d.jpg`, '-f', 's16le', '-ar', '44100', '-ac', '2', '-i', `${tmp}/s.raw`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '26', '-preset', 'slow', '-c:a', 'aac', '-b:a', '112k', '-movflags', '+faststart', '-shortest', f]); rmSync(tmp, { recursive: true, force: true });
    console.log(f, await page.evaluate(() => `${game.sound.played} mensajes con voz, ${game.missing.size} sin voz ${game.sound.failed}`));
  };
  /** arrastra el ratón de verdad, a trozos, como quien mira a un lado */
  const look = (t0, sec, dx, n = 12) => [[t0, async () => { await page.mouse.move(560, 220); await page.mouse.down(); }], ...Array.from({ length: n }, (_, i) => [t0 + sec * (i + 1) / n, () => page.mouse.move(560 + dx * (i + 1) / n, 220)]), [t0 + sec + 0.1, () => page.mouse.up()]];
  return {
    // ---- vídeos con sonido
    a_alarma: async () => sound('alarma_general', +arg('sec', 48), start(16.6) + `g.walk.place(-35.6,46.6,-1.32); game.chase.snapWalk(g.walk); E.sim(.2); window.M5=mk(5,-300);`, [[1.5, () => ev('g.raise(M5)')], ...look(+arg('lt', 11), 1.6, +arg('dx', -230)), [22, '2']]),
    a_dos: async () => sound('dos_emergencias', +arg('sec', 46), start(11) + `const m0=mk(0,-300); const i0=g.open(m0); g.assign(i0,g.teams[0]); const P=i0.patients[0]; g.walk.place(m0.x-7,m0.z-9,2.6); game.chase.snapWalk(g.walk); E.until(()=>g.teams[0].pos.z<m0.z+95&&g.teams[0].aboard,90); game.hud.hush(); window.M3=mk(3,-600);`, [[1, () => ev('g.raise(M3)')], [15.5, '2'], [28, 'r'], [31, () => page.locator('#ropts button', { hasText: 'incidencias' }).click({ timeout: 4000 })], [35, () => page.locator('#sheetO button').first().click({ timeout: 4000 })], [40, () => page.click('#sheetX')]]),
    a_equipo: async () => sound('bravo_atiende', +arg('sec', 48), start(11) + `const m0=mk(3,-300); const i0=window.I=g.open(m0); g.assign(i0,g.teams[0]); const P=i0.patients[0]; g.walk.place(P.pos.x+5.2,P.pos.z-6.5,-2.4); E.cam([P.pos.x+4.4,1.6,P.pos.z-5.4],[P.pos.x-0.4,0.6,P.pos.z+0.6],54); E.until(()=>I.state==='EN CAMINO'&&Math.hypot(g.teams[0].pos.x-P.pos.x,g.teams[0].pos.z-P.pos.z)<38,90); game.hud.hush();`),
    // ---- lo mismo en la v0.8, para comparar (--html=jugar/anteriores/mountain-rescue-v0.8.html)
    antes: async () => {
      await ev(`E.shift(11); g.crowd=false; g.walk.place(-49.6,42.6,-1.9); E.cam([-48.6,1.65,43.9],[-54.6,1.25,40.2],62); E.sim(1)`); await shot('base_sin_equipos'); await ev(`g.walk.place(-34,45,-1.2); E.cam([-34.5,1.7,43.0],[-45,2.6,47.4],60); E.sim(.5)`); await shot('exterior_sin_alarma');
      await ev(`E.free(); g.walk.place(24,-150,0.1); game.chase.snapWalk(g.walk); g.ringing=true; g.answered=true; E.sim(.6)`); await shot('aviso'); await ev(`game.hud.pick(0); E.sim(2); g.offers()`); await shot('lista'); await ev('game.hud.close(true)'); },
    prueba: async () => { await ev(start(16.6) + `g.walk.place(-35.6,46.6,-1.32); game.chase.snapWalk(g.walk); E.sim(.4)`); await shot(); },
    menu: async () => { await shot(); },
    base_equipos: async () => { await ev(start(+arg('h', 11)) + `g.walk.place(-49.4,41.2,-1.6); E.cam([-53.2,1.55,44.2],[-57.6,0.85,41.4],52); E.sim(1);`); await shot('bravo_descansa'); await ev(`E.cam([-49.0,1.6,38.4],[-52.2,1.0,35.6],52); E.sim(.4)`); await shot('charlie_plano'); await ev(`g.walk.place(-34,50,-1); E.cam([-33.6,1.9,49.6],[-41,1.4,52.6],58); E.sim(.6)`); await shot('motos'); },
    alarma: async () => {
      await ev(start(+arg('h', 17.2)) + `g.walk.place(-35.5,45,-1.2); const m=mk(5,-500); g.raise(m); g.d.hud.drop(); E.cam([-34.5,1.7,43.0],[-45,2.6,47.4],60); E.sim(2.2); E.flash()`); await shot('1_sirena');
      await ev(T('Bravo') + `E.until(()=>t.who[0].pos.x>-46,30); E.sim(.7); E.flash()`); await shot('2_salen'); await ev(T('Bravo') + `E.until(()=>t.aboard,40); g.walk.place(-38,45,2.6); E.cam([-37.6,1.7,66.0],[-41.9,1.1,60.6],56); E.sim(.3); E.flash()`); await shot('3_montan'); },
    alarma_dentro: async () => { await ev(start(11) + `g.walk.place(-49.6,42.6,-1.9); const m=mk(5,-500); g.raise(m); g.d.hud.drop(); E.cam([-48.6,1.65,43.9],[-54.6,1.25,40.2],62); E.sim(1.6)`); await shot('1'); await ev(`E.sim(2.6)`); await shot('2'); },
    equipo: async () => {
      await ev(start(11) + `const m=mk(0,-420); const i=g.open(m); g.assign(i,g.teams[0]); g.walk.place(m.x+16,m.z+10,-1); window.I=i;` + T('Bravo') + `E.until(()=>t.aboard&&t.moto.speed>9&&t.pos.z<-120,90);` + by(6.5, 3.6, 1.5, 0.8, 46) + `E.sim(.1)`); await shot('1_en_camino');
      await ev(T('Bravo') + `E.until(()=>I.state==='EN ATENCIÓN',90); E.sim(7); const p=I.patients[0]; E.cam([p.pos.x+3.4,1.5,p.pos.z-3.6],[p.pos.x,0.45,p.pos.z],48); E.sim(.1)`); await shot('2_atienden');
      await ev(T('Bravo') + `E.until(()=>t.loaded,60); E.sim(2.0)`); await shot('3_levantan'); await ev(T('Bravo') + `E.until(()=>t.aboard&&t.moto.speed>6,60);` + by(-7.0, 3.4, 1.7, 0.6, 48) + `E.sim(.4)`); await shot('4_evacuan');
      await ev(T('Bravo') + `g.walk.place(30,-1268,0.6); E.until(()=>g.clinic.patient,200); E.cam([35.2,1.8,-1263.2],[41.5,0.9,-1259.5],54); E.sim(1.2)`); await shot('5_entregan'); },
    aviso: async () => { await ev(start(11) + `delete game.chase.walk; g.walk.place(24,-150,0.1); game.chase.snapWalk(g.walk); const m=mk(1,-420); g.raise(m); E.until(()=>game.hud.asking,12); E.sim(.6); E.free(); E.sim(.05)`); await shot('1_pregunta'); await ev(`game.hud.pick(0); E.sim(1.2); g.raise(null); { g.rounds=3; const m=g.choose(); g.raise(m);} E.sim(4)`); await shot('2_segunda'); await ev(`{ g.rounds=5; const m=g.choose(); g.raise(m);} E.sim(3.4)`); await shot('3_critica'); await ev(`game.hud.pick(0); E.sim(.4); g.offers(); E.sim(.1)`); await shot('4_lista'); await ev(`game.hud.close(true); g.consult(g.ops.active.find(i=>i.by&&i.by!=='Alfa')||g.ops.active[0])`); await shot('5_ficha'); await ev(`game.hud.close(true); E.sim(24); g.map()`); await shot('6_plano'); await ev(`game.hud.close(true)`); },
    ajustes: async () => { await page.evaluate(() => { game.input.h?.pause?.(); }); await page.keyboard.press('p'); await page.click('#optsBtn'); await page.waitForTimeout(400); await page.screenshot({ path: `${arg('dir', 'shots/ev')}/${arg('pre', '')}ajustes.jpg`, type: 'jpeg', quality: 86 }); },
  };
};
