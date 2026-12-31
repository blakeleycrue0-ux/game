import * as THREE from 'three';
import './ui/style.css';
import { G } from './shaders';
import { AREA, FINISH_Z, pisteAt, START } from './world/layout';
import { HeightField, Terrain } from './world/terrain';
import { makeNoiseTexture, makeSnowDetail } from './world/textures';
import { Backdrop, makeSky } from './world/backdrop';
import { makeBranchAtlas } from './world/treeTextures';
import { makeTrees } from './world/treeModels';
import { Forest, plantForest, plantOuter, type Tree } from './world/forest';
import { placeRocks, Rocks } from './world/rocks';
import { makePoles } from './world/props';
import { Shadows } from './world/shadows';
import { SkierPhysics, type Controls, type Obstacle } from './player/physics';
import { SkierModel } from './player/skier';
import { Rig } from './player/rig';
import { ChaseCamera } from './player/camera';
import { makeFlakes, Spray, Tracks } from './player/snowfx';
import { Input } from './core/input';
import { Sound } from './core/audio';
import { detectTier, TIERS } from './core/quality';
import { clamp, clamp01, wrapAngle } from './core/math';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const params = new URLSearchParams(location.search);
type State = 'load' | 'menu' | 'run' | 'pause' | 'done';

async function boot() {
  const canvas = $<HTMLCanvasElement>('view');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // el revelado lo hace grade() en cada material
  renderer.toneMapping = THREE.NoToneMapping;
  let tier = TIERS[params.get('q') ?? ''] ?? detectTier(renderer.getContext() as WebGL2RenderingContext);
  let ratio = Math.min(devicePixelRatio, tier.ratio);

  // ---------- carga por pasos, cediendo el hilo para que la barra avance
  const bar = $('bar');
  const paint = () => new Promise<void>((r) => { const m = new MessageChannel(); m.port1.onmessage = () => r(); requestAnimationFrame(() => m.port2.postMessage(0)); setTimeout(r, 60); });
  const run = async (g: Generator<number>, a: number, b: number) => {
    let last = performance.now();
    for (const p of g) if (performance.now() - last > 40) { bar.style.width = `${a + (b - a) * p}%`; await paint(); last = performance.now(); }
    bar.style.width = `${b}%`;
    await paint();
  };
  await paint();
  G.uArea.value.set(AREA.x0, AREA.z0, AREA.w, AREA.d);
  G.uNoise.value = makeNoiseTexture();
  const field = new HeightField();
  await run(field.generate(), 2, 40);
  const planted = { trees: [] as Tree[], density: new Uint8Array(field.nx * field.nz) };
  await run(plantForest(field, planted), 40, 48);
  const rocks = placeRocks(field, planted.trees);
  const terrain = new Terrain(field, makeSnowDetail(), planted.density);
  await run((function* () { yield 1; })(), 48, 58);
  const backdrop = new Backdrop();
  await run(backdrop.build(), 58, 78);
  const outer: Tree[] = [];
  plantOuter((x, z) => backdrop.at(x, z), outer);
  const atlas = makeBranchAtlas();
  await run((function* () { yield 1; })(), 78, 88);
  const protos = makeTrees();
  const forest = new Forest(renderer, protos, planted.trees, outer, atlas);
  forest.bakeGroundShadow(field, rocks.filter((r) => r.r > 0.7));
  await run((function* () { yield 1; })(), 88, 95);

  const scene = new THREE.Scene(), rockSet = new Rocks(rocks), poles = makePoles(field);
  const model = new SkierModel(), rig = new Rig(model, field), chase = new ChaseCamera(field), tracks = new Tracks(field);
  const spray = new Spray(tier.spray, field);
  scene.add(terrain.group, backdrop.group, makeSky(), forest.group, rockSet.group, poles.mesh, model.root, tracks.group, spray.mesh, makeFlakes(tier.spray >> 1));
  const shadows = new Shadows(renderer, [forest.shadowGroup, rockSet.shadowGroup], tier.shadow, tier.shadowR, (x, z, R) => forest.updateShadowCasters(x, z, R));
  const applyTier = () => {
    forest.setQuality(tier.d0, tier.d1);
    terrain.lodScale = tier.lod;
  };
  applyTier();

  const obstacles: Obstacle[] = planted.trees.map((t) => ({ x: t.x, y: t.y, z: t.z, r: Math.max(0.1, protos[t.kind].trunk * t.s), h: protos[t.kind].height * t.s, brush: protos[t.kind].radius * t.s * (t.kind === 5 ? 0 : 0.5) }));
  for (const r of rocks) if (r.r > 0.45) obstacles.push({ x: r.x, y: r.y, z: r.z, r: r.r * 0.78, h: r.r * r.sy * 0.85 });
  const phys = new SkierPhysics(field, obstacles.filter((o) => !(o.r === 0.1 && o.h < 1.6)));

  // ---------- interfaz
  let state: State = 'load';
  let time = 0, top = 0, started = false, noteT = 0, falls = 0;
  const store = { get: () => { try { return Number(localStorage.getItem('vertiente.best')) || 0; } catch { return 0; } }, set: (v: number) => { try { localStorage.setItem('vertiente.best', String(v)); } catch { /* sin almacenamiento */ } } };
  let best = store.get();
  const sound = new Sound();
  const fmt = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0').replace('.', ',')}`;
  const note = (s: string, sec = 1.8) => { const n = $('note'); n.textContent = s; n.classList.add('on'); noteT = sec; };
  const input = new Input($('pad'), $('knob'), { brake: $('bBrake'), tuck: $('bTuck'), jump: $('bJump') }, {
    restart: () => { if (state !== 'load' && state !== 'menu') begin(); },
    pause: () => pause(),
    mute: () => mute(),
  });
  document.body.classList.toggle('has-touch', input.touch || params.has('touch'));
  $('help').innerHTML = (input.touch
    ? [['Pulgar izquierdo', 'arrastra para girar'], ['Bola', 'agacharse o remar'], ['Freno', 'derrape'], ['Salto', 'mantén y suelta']]
    : [['← →', 'girar'], ['↑', 'agacharse o remar'], ['↓', 'frenar'], ['Espacio', 'mantén y suelta para saltar'], ['R', 'volver a la cima'], ['P', 'pausa']]
  ).map(([a, b]) => `<span><b>${a}</b>${b}</span>`).join('');
  const mute = () => { sound.setMuted(!sound.muted); $('mute').textContent = sound.muted ? 'Sonido apagado' : 'Sonido activado'; };
  const menu = (title: string, text: string, go: string, res: [string, string][] = []) => {
    $('mt').textContent = title; $('ms').textContent = text; $('ms').hidden = !text; $('goT').textContent = go;
    $('res').hidden = !res.length;
    $('res').innerHTML = res.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('');
    $('menu').classList.remove('off');
  };
  const place = () => {
    phys.reset(START.x, START.z); rig.reset(); tracks.clear(); spray.clear();
    time = top = falls = 0; started = false;
    for (let i = 0; i < 30; i++) rig.update(1 / 30, phys);
  };
  const begin = () => {
    place(); chase.snap(phys);
    state = 'run';
    $('menu').classList.add('off'); $('menu').classList.remove('dim'); $('hud').hidden = false;
    $('best').textContent = best ? `Mejor ${fmt(best)}` : '';
    $('go').blur();
    note(input.touch ? 'Mantén Bola para arrancar' : 'Mantén ↑ para arrancar', 3);
  };
  const pause = () => {
    if (state === 'run') { state = 'pause'; input.release(); $('menu').classList.add('dim'); menu('Pausa', '', 'Seguir bajando'); sound.suspend(true); }
    else if (state === 'pause') { state = 'run'; $('menu').classList.add('off'); sound.suspend(false); }
  };
  const finish = () => {
    state = 'done';
    const rec = !best || time < best;
    if (rec) { best = time; store.set(best); }
    const len = 1300;
    $('menu').classList.add('dim');
    menu(rec ? 'Mejor bajada' : 'Abajo', '', 'Otra vez', [['Tiempo', fmt(time)], ['Punta', `${Math.round(top * 3.6)} km/h`], ['Media', `${Math.round((len / time) * 3.6)} km/h`], ['Caídas', String(falls)]]);
    $('hud').hidden = true;
  };
  $('go').onclick = () => { sound.start(); state === 'pause' ? pause() : begin(); };
  $('mute').onclick = mute;
  $('again').onclick = () => begin();
  $('stop').onclick = pause;
  document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'run') pause(); });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); setTimeout(() => location.reload(), 400); });

  const resize = () => {
    renderer.setPixelRatio(ratio);
    renderer.setSize(innerWidth, innerHeight, false);
    chase.cam.aspect = innerWidth / innerHeight;
    chase.cam.updateProjectionMatrix();
  };
  addEventListener('resize', resize);
  resize();

  // ---------- bucle
  const cam = chase.cam, ahead = new THREE.Vector3(), fwd = new THREE.Vector3();
  const auto: Controls = { steer: 0, brake: 0, tuck: 0, jump: false };
  /** Piloto automático (solo pruebas): sigue la pista con giros enlazados. */
  const pilot = () => {
    const look = 9 + phys.speed * 0.7, tz = phys.pos.z - look, tx = pisteAt(tz)[0] + Math.sin(tz * 0.07) * 8;
    auto.steer = clamp(wrapAngle(Math.atan2(tx - phys.pos.x, look) - phys.heading) * 2.4, -1, 1);
    auto.tuck = phys.speed < 5 ? 1 : 0;
    return auto;
  };
  let autopilot = params.has('auto');

  const advance = (dt: number) => {
    input.poll();
    const c = autopilot ? pilot() : state === 'done' ? { steer: 0, brake: 1, tuck: 0, jump: false } : input;
    const n = Math.max(1, Math.ceil(dt * 120));
    let landed = 0, crashed = 0;
    for (let i = 0; i < n; i++) { phys.step(dt / n, c); landed = Math.max(landed, phys.landed); crashed = Math.max(crashed, phys.crashed); }
    phys.landed = landed; phys.crashed = crashed;
    if (state !== 'run') return;
    if (!started && phys.speed > 0.6) started = true;
    if (started) time += dt;
    top = Math.max(top, phys.speed);
    if (crashed) { falls++; note('Al suelo'); }
    if (landed > 0 && phys.airT > 0.9 && !crashed) note(`${phys.airT.toFixed(1).replace('.', ',')} s en el aire`, 1.4);
    if (Math.abs(phys.pos.x) > 330 || phys.pos.z > 86 || phys.pos.z < AREA.z0 + 30) { begin(); note('Fuera de la montaña: vuelta a la cima', 2.6); }
    if (phys.pos.z < FINISH_Z) finish();
  };

  const present = (dt: number) => {
    G.uTime.value += dt;
    rig.update(dt, phys);
    if (state === 'menu') {
      // plano de portada: esquiador en la cima con el valle detrás
      const a = 0.62 + Math.sin(G.uTime.value * 0.05) * 0.10, wide = cam.aspect > 1;
      const f = wide ? 5.4 : 6.6;
      cam.position.set(phys.pos.x + Math.sin(a) * f, phys.pos.y + 1.55, phys.pos.z + Math.cos(a) * f);
      cam.position.y = Math.max(cam.position.y, field.height(cam.position.x, cam.position.z) + 1.2);
      const side = wide ? -1.9 : 0;
      cam.lookAt(phys.pos.x + Math.cos(a) * side, phys.pos.y + (wide ? 1.35 : 2.2), phys.pos.z - Math.sin(a) * side);
      if (cam.fov !== 44) { cam.fov = wide ? 44 : 52; cam.updateProjectionMatrix(); }
      cam.updateMatrixWorld();
    } else chase.update(dt, phys);
    tracks.update(phys, rig);
    spray.update(dt, phys, rig);
    G.uFocus.value.set(phys.pos.x, phys.pos.y + 0.9, phys.pos.z);
    cam.getWorldDirection(fwd).setY(0).normalize();
    ahead.copy(cam.position).addScaledVector(fwd, tier.shadowR * 0.62);
    ahead.y = field.height(clamp(ahead.x, -380, 380), clamp(ahead.z, AREA.z0 + 2, 90));
    terrain.update(cam.position);
    forest.update(cam.position);
    shadows.updateTrees(ahead);
    shadows.updateSkier(model.root, model.root.position, scene);
    renderer.render(scene, cam);
    if (state === 'run') {
      $('time').textContent = fmt(time);
      $('kmh').textContent = String(Math.round(phys.speed * 3.6));
      $('mark').style.top = `${clamp01(phys.pos.z / FINISH_Z) * 100}%`;
    }
    if (noteT > 0 && (noteT -= dt) <= 0) $('note').classList.remove('on');
    sound.update(phys);
    phys.landed = phys.crashed = 0;
  };

  // resolución adaptativa: baja píxeles antes que calidad
  let acc = 0, cnt = 0;
  const adapt = (ms: number) => {
    acc += ms;
    if (++cnt < 75) return;
    const avg = acc / cnt;
    acc = cnt = 0;
    if (avg < 21 || params.has('fixed')) return;
    if (ratio > tier.minRatio + 0.01) { ratio = Math.max(tier.minRatio, ratio * 0.85); resize(); }
    else if (tier.next) { tier = TIERS[tier.next]; ratio = Math.min(ratio, tier.ratio); applyTier(); resize(); }
  };

  place();
  shadows.updateTrees(ahead.set(0, field.height(0, -20), -20), true);
  await renderer.compileAsync(scene, cam);
  state = 'menu';
  bar.style.width = '100%';
  $<HTMLButtonElement>('go').disabled = false;
  $('goT').textContent = 'Empezar a bajar';
  setTimeout(() => (bar.style.opacity = '0'), 300);

  let last = performance.now(), manual = false;
  const frame = (now: number) => {
    requestAnimationFrame(frame);
    if (manual) return;
    const ms = now - last;
    last = now;
    if (state === 'pause') return;
    const dt = Math.min(ms / 1000, 0.05);
    if (state !== 'menu') advance(dt);
    present(dt);
    if (state === 'run' && ms < 250) adapt(ms);
  };
  requestAnimationFrame(frame);

  // ganchos de prueba (scripts/shots.mjs)
  if (params.has('dev')) Object.assign(window, {
    game: {
      THREE, renderer, scene, cam, phys, field, forest, rig, chase, rocks, G, model, begin, present, advance, shadows, terrain, backdrop,
      get state() { return state; },
      manual(v: boolean) { manual = v; }, auto(v: boolean) { autopilot = v; },
      sim(sec: number, c?: Partial<Controls>) {
        const k = Math.round(sec * 60);
        for (let i = 0; i < k; i++) {
          if (c) { autopilot = false; Object.assign(input, { poll() {} }, { steer: 0, brake: 0, tuck: 0, jump: false }, c); }
          advance(1 / 60); rig.update(1 / 60, phys); chase.update(1 / 60, phys); tracks.update(phys, rig); spray.update(1 / 60, phys, rig);
          if (i < k - 1) phys.landed = phys.crashed = 0;
        }
      },
    },
  });
}

boot().catch((e) => {
  console.error(e);
  $('goT').textContent = 'Este navegador no puede mostrar la montaña';
  $('ms').textContent = 'Hace falta WebGL 2. Prueba con Safari o Chrome actualizados.';
});
