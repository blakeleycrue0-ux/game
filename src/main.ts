import { Day } from './world/day';
import { HALL_LAMPS } from './world/lift';
import { Kit } from './world/kit';
import { Ways } from './game/ways';
import { buildHospital, buildHQ } from './world/center';
import { buildRefuge, buildTown } from './world/town';
import * as THREE from 'three';
import './ui/style.css';
import { G, SUN_DIR } from './shaders';
import { AREA, driveAt, HOSP, HQ, PARKING, pisteAt, RUNS, TOWN } from './world/layout';
import { JUMPS, LANES, PIECES } from './world/park';
import { ROUTES } from './world/routes';
import { HeightField, Terrain } from './world/terrain';
import { makeNoiseTexture, makeSnowDetail } from './world/textures';
import { Backdrop, makeSky } from './world/backdrop';
import { makeBranchAtlas } from './world/treeTextures';
import { makeTrees } from './world/treeModels';
import { Forest, plantForest, plantOuter, type Tree } from './world/forest';
import { placeRocks, Rocks } from './world/rocks';
import { placeLogs, Under } from './world/under';
import { makePoles } from './world/props';
import { buildBase } from './world/base';
import { makeSigns } from './world/signs';
import { makeYard } from './world/yard';
import { Post } from './core/post';
import { loadSmurd, oldCraft, type Craft } from './world/smurd';
import { World } from './world/ground';
import { Game } from './game/game';
import { PadScreen } from './ui/pads';
import { Hud } from './ui/hud';
import { OptionScreen } from './ui/options';
import { restore, snapshot } from './game/save';
import { SaveScreen } from './ui/saves';
import { loadVan, type Style } from './world/van';
import { makeCar, makeGroomer } from './world/rides';
import { clips, missing, voiceId } from './core/voices';
import { MISSIONS } from './game/missions';
import { Shadows } from './world/shadows';
import { buildPlaza, inPlaza } from './world/plaza';
import { makePads, Nets, PAD_R } from './world/nets';
import { buildPark, parkAt, Rails } from './world/rails';
import { buildMarks } from './world/marks';
import { Infra } from './world/infra';
import { SkierPhysics, type Controls, type Obstacle } from './player/physics';
import { Figure } from './player/figure';
import { Rig } from './player/rig';
import { ChaseCamera } from './player/camera';
import { makeFlakes, Spray, Tracks } from './player/snowfx';
import { Input } from './core/input';
import { Sound } from './core/audio';
import { fetchAlps } from './world/alps';
import { fetchFigure } from './player/figure';
import { account } from './core/account';
import { Front } from './ui/front';
import { stats } from './core/stats';
import { SettingScreen } from './ui/settings';
import { detectTier, TIERS } from './core/quality';
import { clamp, wrapAngle } from './core/math';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const params = new URLSearchParams(location.search);
type State = 'load' | 'menu' | 'run' | 'pause' | 'done';

const T0 = performance.now();
// la portada responde desde el primer momento: se puede entrar en la cuenta mientras carga
const settings = new SettingScreen(), front = new Front();
$('go').onclick = () => front.want(); $<HTMLButtonElement>('go').disabled = false;
addEventListener('error', (e) => { if (e.message) stats.error(`${e.message} (${(e.filename || '').split('/').pop()}:${e.lineno})`); });
addEventListener('unhandledrejection', (e) => stats.error(e.reason));
stats.start();

async function boot() {
  const canvas = $<HTMLCanvasElement>('view');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // el revelado lo hace grade() en cada material
  renderer.toneMapping = THREE.NoToneMapping;
  let tier = TIERS[params.get('q') ?? ''] ?? detectTier(renderer.getContext() as WebGL2RenderingContext);
  let ratio = Math.min(devicePixelRatio, tier.ratio);

  // ---------- carga por pasos, cediendo el hilo para que la barra avance
  const bar = { style: { set width(w: string) { $('bar').style.width = w; front.intro.progress = parseFloat(w); }, set opacity(o: string) { $('bar').style.opacity = o; } } };
  const paint = () => new Promise<void>((r) => { const m = new MessageChannel(); m.port1.onmessage = () => r(); requestAnimationFrame(() => m.port2.postMessage(0)); setTimeout(r, 60); });
  const run = async (g: Generator<number>, a: number, b: number) => {
    let last = performance.now();
    for (const p of g) if (performance.now() - last > 40) { bar.style.width = `${a + (b - a) * p}%`; await paint(); last = performance.now(); }
    bar.style.width = `${b}%`;
    await paint();
  };
  await paint();
  const heliP = params.get('heli') === 'antiguo' ? null : loadSmurd(tier.heli), vanP = loadVan(tier.shadow > 1600 ? 2048 : 1024); heliP?.catch(() => { /* se trata al usarlo */ }); vanP.catch(() => { /* ídem */ });
  await Promise.all([fetchAlps(), fetchFigure()]);
  G.uArea.value.set(AREA.x0, AREA.z0, AREA.w, AREA.d);
  G.uNoise.value = makeNoiseTexture();
  const field = new HeightField();
  await run(field.generate(), 2, 40);
  const planted = { trees: [] as Tree[], density: new Uint8Array(field.nx * field.nz) };
  await run(plantForest(field, planted), 40, 48);
  const rocks = placeRocks(field, planted.trees);
  const terrain = new Terrain(field, makeSnowDetail(), planted.density, makeYard(tier.shadow > 1600 ? 2048 : 1024));
  await run((function* () { yield 1; })(), 48, 58);
  const backdrop = new Backdrop();
  await run(backdrop.build(), 58, 78);
  const logs = placeLogs(field, planted.trees, rocks), outer: Tree[] = [];
  plantOuter((x, z) => backdrop.at(x, z), outer);
  planted.trees = planted.trees.filter((t) => !inPlaza(t.x, t.z) && driveAt(t.x, t.z) > 2.5 && ![TOWN, PARKING, HOSP, HQ].some((p) => Math.abs(t.x - p.x) < p.hx + 2 && Math.abs(t.z - p.z) < p.hz + 2) && !(t.x > 296 && t.x < 348 && t.z > -1340 && t.z < -1322));
  const atlas = makeBranchAtlas();
  await run((function* () { yield 1; })(), 78, 88);
  const protos = makeTrees();
  const forest = new Forest(renderer, protos, planted.trees, outer, atlas);
  forest.bakeGroundShadow(field, rocks.filter((r) => r.r > 0.7));
  await run((function* () { yield 1; })(), 88, 95);

  const scene = new THREE.Scene(), rockSet = new Rocks(rocks), poles = makePoles(field);
  const under = new Under(field, logs); scene.add(under.group);
  const signs = makeSigns(field), base = buildBase(field, signs);
  // helicóptero: si el modelo no se puede leer, el juego sigue con el anterior
  let craft: Craft; try { if (!heliP) throw null; craft = await heliP; } catch (e) { if (e) { console.error('Helicóptero:', e); stats.error(e); } craft = oldCraft(base.mat); }
  const kit = new Kit(), hq = buildHQ(kit), hosp = buildHospital(kit); buildTown(kit); const site = kit.finish(), hut = new Kit(1024); buildRefuge(hut); const collada = hut.finish(); scene.add(collada.group); for (const k of ['solids', 'floors', 'lamps', 'roofs', 'places', 'nodes'] as const) (kit[k] as unknown[]).push(...hut[k]); scene.add(site.group); kit.roofs.forEach((r, i) => { G.uRoof.value[4 + i]?.set(r[0], r[1], r[2], r[3]); G.uRoofY.value[4 + i]?.set(r[4], r[5]); });
  const van = await vanP;
  const plaza = buildPlaza(field, base.mat); scene.add(base.group, van.root, plaza.mesh);
  const world = new World(field, [...base.solids, ...plaza.solids], logs), day = new Day([...HALL_LAMPS, ...base.lamps, ...kit.lamps]); world.addSolids(kit.solids); world.addFloors(kit.floors); const ways = new Ways(kit.nodes, kit.places, world);
  world.cabins = base.lift.caps; world.chairs = base.chair.caps; const towers = [...base.lift.circles, ...base.chair.circles], infra = new Infra(field, base.mat); world.ropes = infra.caps; scene.add(infra.group);
  const model = new Figure(), rig = new Rig(model, world), chase = new ChaseCamera(world), tracks = new Tracks(field);
  const spray = new Spray(tier.spray, world);
  scene.add(terrain.group, backdrop.group, makeSky(), forest.group, rockSet.group, poles.mesh, model.root, tracks.group, spray.mesh, makeFlakes(tier.spray * 2));
  const shadows = new Shadows(renderer, [forest.shadowGroup, rockSet.shadowGroup, under.shadowGroup, ...[...base.casters, plaza.mesh, ...site.shells, ...collada.shells].map((o) => { const m = new THREE.Mesh(o.geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); m.position.copy(o.position); return m; })], tier.shadow, tier.shadowR, (x, z, R) => forest.updateShadowCasters(x, z, R));
  const applyTier = () => {
    forest.setQuality(tier.d0, tier.d1);
    terrain.lodScale = tier.lod;
    under.amount = tier.lod > 0.9 ? 1 : tier.lod - 0.15;
  };
  applyTier();

  const obstacles: Obstacle[] = planted.trees.map((t) => ({ x: t.x, y: t.y, z: t.z, r: Math.max(0.1, protos[t.kind].trunk * t.s), h: protos[t.kind].height * t.s, brush: protos[t.kind].radius * t.s * (t.kind === 5 || t.kind > 7 ? 0 : 0.5) }));
  for (const r of rocks) if (r.r > 0.45) obstacles.push({ x: r.x, y: r.y, z: r.z, r: r.r * 0.78, h: r.r * r.sy * 0.85, kind: 'roca' });
  // pilonas al alcance de quien se sale de la pista: acolchadas. Las demás quedan a la vista
  for (const c of infra.posts) if (c.r === 0.2) towers.push({ ...c, r: 0.22 });
  const padded = towers.filter((c) => field.edgeAt(c.x, c.z) < 15); scene.add(makePads(field, padded, base.mat));
  for (const c of towers) obstacles.push({ ...c, y: field.height(c.x, c.z), h: padded.includes(c) ? 2.4 : 12, ...(padded.includes(c) ? { r: PAD_R, kind: 'colchoneta' as const } : { kind: 'poste' as const }) });
  for (const c of padded) obstacles.push({ x: c.x, z: c.z, r: 0.5, y: field.height(c.x, c.z), h: 12, kind: 'poste' });
  for (const c of infra.posts) if (c.r !== 0.2) obstacles.push({ ...c, y: field.height(c.x, c.z), h: 2.6, kind: 'poste' });
  const nets = new Nets(field); world.nets = nets; scene.add(nets.group);
  const rails = new Rails(field), park = buildPark(field, rails, base.mat), marks = buildMarks(field, base.mat); world.rails = rails; world.metal = rails.solids(field); scene.add(park, marks.mesh); for (const q of marks.posts) obstacles.push({ ...q, y: field.height(q.x, q.z), r: 0.05, h: 2.4, kind: 'poste' });
  const phys = new SkierPhysics(world, obstacles.filter((o) => !(o.r === 0.1 && o.h < 1.6)));

  // ---------- interfaz
  let state: State = 'load', auto = params.has('auto');
  const sound = new Sound(), touch = matchMedia('(pointer: coarse)').matches || params.has('touch');
  const hud = new Hud(field, touch, (l, sec) => sound.speak(l.way, hud.voices ? clips(l.who, l.text).list : [], sec), () => sound.hush());
  const playing = () => state === 'run' && !hud.open;
  const input = new Input($('pad'), $('eye'), $('knob'), { brake: $('bBrake'), tuck: $('bTuck'), jump: $('bJump'), gas: $('bGas'), act: $('act') }, {
    pause: () => { if (hud.open) { if (hud.closable) hud.close(); } else pause(); },
    mute: () => mute(),
    map: () => { if (hud.open) { if (hud.closable) hud.close(); } else if (state === 'run') game.map(); },
    radio: () => { if (playing()) game.radio(); },
    swap: () => { if (playing()) game.swap(); },
    recover: () => { if (playing()) game.recover(); },
    center: () => { if (playing()) game.center(); },
    reply: (i) => { if (!playing() || !hud.asking) return false; hud.pick(i); return true; },
  });
  phys.nets = nets; phys.rails = rails;
  const game = new Game({ infra, world, scene, input, sound, hud, chase, phys, rig, model, tracks, spray, base, craft, van, people: tier.people, day, hq, hosp, ways, site: site.mat, roofs: kit.roofs });
  document.body.classList.toggle('has-touch', touch);
  $('bRadio').onclick = () => { if (playing()) game.radio(); };
  $('bMap').onclick = () => { if (playing()) game.map(); };
  $('bSwap').onclick = () => { if (playing()) game.swap(); };
  $('help').innerHTML = (touch
    ? [['Pulgar izquierdo', 'andar o girar'], ['Arrastrar a la derecha', 'mover la cámara'], ['Botón con texto', 'lo que puedes hacer ahí']]
    : [['WASD o flechas', 'moverse'], ['Mayús', 'esprintar'], ['X', 'agacharse'], ['Ratón', 'arrastra para mirar'], ['E', 'usar'], ['F', 'esquís'], ['Espacio', 'saltar'], ['C', 'levantarte'], ['V', 'centrar cámara'], ['R', 'radio'], ['1 a 5', 'responder por radio'], ['M', 'plano'], ['P', 'pausa']]
  ).map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('');
  const mute = (v = !sound.muted) => { sound.setMuted(v); try { localStorage.setItem('mr.mute', v ? '1' : '0'); } catch { /* sin almacenamiento */ } $('mute').textContent = sound.muted ? 'Sonido apagado' : 'Sonido activado'; };
  const menu = (title: string, text: string, go: string) => {
    $('mt').textContent = title; $('sub').hidden = true; $('ms').textContent = text; $('ms').hidden = !text; $('goT').textContent = go; $('goS').textContent = ''; $('go').hidden = false; $('fly').hidden = $('fresh').hidden = $('join').hidden = $('enter').hidden = true; $('saveNow').hidden = false; front.face();
    $('menu').classList.remove('off');
  };
  const enter = () => { state = 'run'; $('menu').classList.add('off'); $('menu').classList.remove('dim'); $('hud').hidden = false; (document.activeElement as HTMLElement | null)?.blur(); hud.close(true); };
  // si se empezó con el mando, algunos navegadores callan el sonido hasta el primer clic o tecla
  for (const t of ['pointerdown', 'keydown']) addEventListener(t, () => { if (state === 'run') sound.start(); });
  game.onStat = (k, id) => { if (k === 'inicio') stats.mission(id, false); else if (k === 'fin') stats.mission(id, true); else stats.ev(k === 'nivel' ? 'level_up' : 'vehicle_unlocked'); };
  const guest = () => { if (!account.able) stats.ev('guest_started', 1); };
  const begin = () => { game.startShift(); enter(); stats.ev('session_started'); guest(); };
  const fresh = () => { game.career.reset(); game.done = {}; game.save(); begin(); void saves.save(); };
  const free = () => { game.startFree(); enter(); }; // solo para las pruebas
  const flight = () => { game.startFlight(); enter(); stats.ev('session_started'); guest(); };
  const pads = new PadScreen(input.pad, touch), opts = new OptionScreen(sound, hud, game), saves: SaveScreen = new SaveScreen(game, { playing: () => state === 'run' || state === 'pause', fresh: () => { sound.start(); sound.suspend(false); fresh(); }, loaded: () => { sound.start(); sound.suspend(false); enter(); stats.ev('session_started'); stats.ev('game_continued'); guest(); }, note: (s) => hud.note(s, 2.4) }); saves.onSaved = (e) => { stats.ev('save_completed'); front.saved(e); };
  { const f = game.onSave!; game.onSave = (why) => { if (why === 'rescate') front.hurry(); f(why); }; }
  const pause = () => {
    if (state === 'run') { state = 'pause'; front.hurry(); void saves.save(); void front.solve(); input.release(); $('menu').classList.add('dim'); menu('Pausa', 'Las situaciones médicas son una simulación simplificada para jugar, no una guía de primeros auxilios.', 'Seguir'); if (input.device === 'pad') $('go').focus({ preventScroll: true }); sound.suspend(true); }
    else if (state === 'pause') { if (opts.open) opts.show(false); if (saves.open) saves.show(false); if (settings.open) settings.show(false); while (front.top) front.close(); state = 'run'; $('menu').classList.add('off'); sound.suspend(false); }
  };
  const play = () => { if (state !== 'pause' && !front.allowed) { front.retry(); return; } sound.start(); if (state === 'menu') stats.ev('play_clicked'); if (state === 'pause') pause(); else if (!saves.latest() || !saves.resume()) begin(); };
  $('saveNow').onclick = async () => { $('saveNow').textContent = (await saves.save()) ? 'Partida guardada' : 'No se ha podido guardar'; setTimeout(() => { $('saveNow').textContent = 'Guardar partida'; }, 2500); };
  $('fly').onclick = () => { if (front.allowed) saves.confirmNew(() => { sound.start(); sound.suspend(false); flight(); }); };
  $('fresh').onclick = () => saves.confirmNew();
  $('padBtn').onclick = () => pads.show(true);
  $('mute').onclick = () => mute(); try { if (localStorage.getItem('mr.mute') === '1') mute(true); } catch { /* sin almacenamiento */ }
  const PACES: [string, number][] = [['lento, una hora cada 5 min', 12], ['normal, una hora cada 2,5 min', 24], ['rápido, una hora por minuto', 60], ['detenido', 0]];
  let paceI = 1; try { paceI = clamp(Number(localStorage.getItem('mr.pace') ?? 1) | 0, 0, 3); } catch { /* sin almacenamiento */ }
  const pace = () => { game.pace = PACES[paceI][1]; $('pace').textContent = `Ritmo del día: ${PACES[paceI][0]}`; }; pace();
  $('pace').onclick = () => { paceI = (paceI + 1) % PACES.length; pace(); try { localStorage.setItem('mr.pace', String(paceI)); } catch { /* sin almacenamiento */ } };
  $('stop').onclick = pause;
  document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'run') pause(); });
  addEventListener('pagehide', () => { if (state === 'run') void saves.save(); });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); setTimeout(() => location.reload(), 400); });

  // ---------- mando: menús, botones sueltos y cámara. Se lee siempre, también en pausa
  input.pad.onChange = (on) => {
    if (on) { if (state === 'run') hud.note(`${input.pad.name} conectado`); return; }
    input.release(); if (state === 'run') { pause(); $('ms').textContent = 'El mando se ha desconectado. Vuelve a conectarlo y pulsa un botón, o sigue con el teclado.'; }
  };
  const padFrame = (dt: number) => {
    const p = input.pad; p.poll(); pads.update();
    if (p.active) input.device = 'pad';
    const on = input.device === 'pad'; if ((document.body.dataset.pad !== undefined) !== on) { if (on) document.body.dataset.pad = ''; else delete document.body.dataset.pad; document.querySelector('#act kbd')!.textContent = on ? '△' : 'E'; }
    if (!p.connected) return;
    if (pads.open) { if (p.hit('circle')) { p.eat(); pads.show(false); } else pads.nav($('pads'), dt); return; }
    if (opts.open) { if (p.hit('circle')) { p.eat(); opts.show(false); } else pads.nav($('opts'), dt); return; }
    if (saves.open) { if (p.hit('circle')) { p.eat(); saves.cancel(); } else pads.nav($('saves'), dt); return; }
    if (front.intro.on) { if (p.hit('cross') || p.hit('options')) { p.eat(); front.intro.end(); } return; }
    if (front.top) { if (p.hit('circle')) { p.eat(); front.close(); } else pads.nav($(front.top), dt); return; }
    if (settings.open) { if (p.hit('circle')) { p.eat(); settings.show(false); } else pads.nav($('conf'), dt); return; }
    if (state === 'menu' || state === 'pause') { if (state === 'pause' && (p.hit('options') || p.hit('circle'))) { p.eat(); pause(); } else pads.nav($('menu'), dt); return; }
    if (hud.open) { if (hud.closable && (p.hit('circle') || p.hit('options') || p.hit('create'))) { p.eat(); hud.close(); } else pads.nav($('sheet'), dt); return; }
    if (state !== 'run') return;
    if (p.hit('options')) { pause(); return; }
    if (p.hit('circle')) game.recover();
    if (p.hit('square')) game.swap();
    if (p.hit('l1')) game.radio(); if (hud.asking) { if (p.hit('up')) hud.move(-1); if (p.hit('down')) hud.move(1); }
    if (p.hit('create') || p.hit('touch')) { p.eat(); game.map(); }
    if (p.hit('r3')) game.center();
    const k = 520 * p.set.look * dt; input.dx += p.rx * k; input.dy += p.ry * k * (p.set.invert ? -1 : 1) * 0.7;
  };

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
  const ap: Controls = { steer: 0, brake: 0, tuck: 0, jump: false };
  /** Piloto automático (solo pruebas): sigue la pista con giros enlazados. */
  const pilot = () => {
    const look = 9 + phys.speed * 0.7, tz = phys.pos.z - look, tx = pisteAt(tz)[0] + Math.sin(tz * 0.07) * 8;
    ap.steer = clamp(wrapAngle(Math.atan2(tx - phys.pos.x, look) - phys.heading) * 2.4, -1, 1);
    ap.tuck = phys.speed < 5 ? 1 : 0;
    return ap;
  };
  const advance = (dt: number) => { input.poll(); game.advance(dt, state === 'done' ? { steer: 0, brake: 1, tuck: 0, jump: false } : auto ? pilot() : null); };

  let sunStep = 0, sunSkip = 0; const sunBaked = SUN_DIR.clone();
  let heliHome = true, post: Post | null = null;
  const heliCaster = craft.caster; heliCaster.position.copy(game.heli.pos); heliCaster.rotation.set(0, -game.heli.heading, 0); shadows.addStatic(heliCaster); shadows.addStatic(van.caster); for (const u of game.fleet.list) { u.van.caster.visible = true; shadows.addStatic(u.van.caster); } let vanStamp = -1, fleetStamp = -1, fleetMoved = true;
  const focus = new THREE.Vector3();
  const present = (dt: number) => {
    G.uTime.value += dt;
    game.present(dt, state !== 'menu');
    if (state === 'menu') {
      base.lift.update(dt); base.chair.update(dt);
      // portada: el helicóptero de guardia en su plataforma y la montaña detrás, con el sol bajo
      const a = Math.sin(G.uTime.value * 0.06), tall = cam.aspect < 1, q = game.heli.pos, fv = tall ? 62 : clamp(38 * 1.78 / cam.aspect, 32, 50);
      cam.position.set(q.x + 11 + a * 0.5, q.y + 1.9, q.z + 9 - a * 0.9); cam.lookAt(q.x - (tall ? 3 : 9), q.y + (tall ? 0.6 : 4), q.z - 1);
      if (cam.fov !== fv) { cam.fov = fv; cam.updateProjectionMatrix(); }
      cam.updateMatrixWorld();
    }
    const p = game.pos;
    focus.set(p.x, p.y, p.z);
    G.uFocus.value.set(p.x, p.y + 0.9, p.z);
    cam.getWorldDirection(fwd).setY(0).normalize();
    ahead.copy(cam.position).addScaledVector(fwd, tier.shadowR * 0.62);
    ahead.y = field.height(clamp(ahead.x, -380, 380), clamp(ahead.z, AREA.z0 + 2, 90));
    terrain.update(cam.position);
    forest.update(cam.position);
    under.update(cam.position, p, game.speed, dt);
    base.update(dt, p.x, p.z);
    const home = game.heli.atBase; heliCaster.visible = home; const vanMoved = game.van.stamp !== vanStamp; vanStamp = game.van.stamp; van.caster.visible = game.van.parked; { let n = 0; for (const u of game.fleet.list) { n += u.stamp; u.van.caster.visible = !u.busy && !u.mine; } if (n !== fleetStamp) { fleetStamp = n; fleetMoved = true; } else fleetMoved = false; }
    const moved = day.step !== sunStep; if (moved) { sunStep = day.step; if (++sunSkip >= 9 || sunBaked.distanceTo(SUN_DIR) > 0.12) { sunSkip = 0; sunBaked.copy(SUN_DIR); forest.relight(); } }
    day.light(cam.position, { x: p.x, y: p.y + 1.7, z: p.z, yaw: game.heading, on: state === 'run' && game.mode !== 'fly' && !game.indoors });
    shadows.updateTrees(ahead, home !== heliHome || moved || vanMoved || fleetMoved); heliHome = home;
    shadows.updateNear(game.casters(), focus);
    game.heli.fx.render(renderer);
    if (tier.post && !params.has('nopost')) { post ??= new Post(renderer); post.glow = !params.has("noglow"); post.render(scene, cam); } else renderer.render(scene, cam);
    hud.update(dt);
  };

  // ---------- medidor de desarrollo (?dev o ?fps)
  const meter = params.has('dev') || params.has('fps');
  let mN = 0, mT = 0, mR = 0, worst = 0;
  const measure = (ms: number, cpu: number) => {
    mN++; mT += ms; mR += cpu; worst = Math.max(worst, ms);
    if (mT < 500) return;
    const r = renderer.info, heap = (performance as any).memory?.usedJSHeapSize;
    hud.dev(`${(1000 * mN / mT).toFixed(0)} fps   peor ${worst.toFixed(0)} ms\nCPU ${(mR / mN).toFixed(1)} ms\n${r.render.calls} llamadas\n${(r.render.triangles / 1000).toFixed(0)}k triángulos\n${r.memory.geometries} geom · ${r.memory.textures} text${heap ? `\n${(heap / 1048576).toFixed(0)} MB JS` : ''}\n${renderer.domElement.width}×${renderer.domElement.height}`);
    mN = mT = mR = worst = 0;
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

  game.startShift(); hud.hush(); await saves.read();
  shadows.updateTrees(ahead.set(-40, field.height(-40, 40), 40), true);
  await renderer.compileAsync(scene, cam);
  state = 'menu';
  bar.style.width = '100%';
  day.hour = 7.9; game.walk.place(game.heli.pos.x + 2.6, game.heli.pos.z + 4.4, 1.2); // solo para la portada: al empezar o continuar se vuelve a colocar todo
  $('go').onclick = play; $('menu').dataset.listo = ''; setTimeout(() => (bar.style.opacity = '0'), 300); stats.loaded(performance.now() - T0);
  present(1 / 60); front.intro.reveal(); front.ready({ saves, play, playing: () => state === 'run', paused: () => state === 'pause', note: (t) => hud.note(t, 4), named: (n) => { game.name = n; } });

  let last = performance.now(), manual = false;
  const frame = (now: number) => {
    requestAnimationFrame(frame);
    if (manual) return;
    const ms = Math.max(0, now - last); // tras una carga larga, el primer aviso del navegador llega con hora anterior
    last = now;
    const dt = Math.min(ms / 1000, 0.05);
    padFrame(dt);
    if (state === 'pause') return;
    const c0 = performance.now();
    if (state !== 'menu') advance(dt); if (state === 'run') { saves.update(dt); stats.tick(Math.min(ms / 1000, 1)); }
    present(dt);
    if (meter) measure(ms, performance.now() - c0);
    if (state === 'run' && ms < 250) adapt(ms);
  };
  requestAnimationFrame(frame);

  // ganchos de prueba (scripts/)
  if (params.has('dev') && (!account.able || location.hostname === 'localhost')) Object.assign(window, {
    game: {
      garage: (k: string) => (k === 'mando' || k === 'mantenimiento' ? makeCar(k) : k === 'pisapistas' ? makeGroomer(base.mat) : van.make!(k as Style)), THREE, renderer, day, scene, cam, phys, field, world, forest, rig, chase, rocks, G, model, begin, free, flight, settings, front, present, advance, shadows, terrain, backdrop, base, g: game, hud, input, pads, sound, van, opts, saves, pisteAt, park: { JUMPS, LANES, PIECES, parkAt }, runs: RUNS, routes: ROUTES, marks: marks.list, infra, snapshot, restore, voiceId, missing, clips, missions: MISSIONS,
      get state() { return state; },
      /** Fotogramas completos (mando incluido) sin dibujar. */
      step(sec: number) { for (let i = Math.max(1, Math.round(sec * 60)); i > 0; i--) { padFrame(1 / 60); if (state === 'pause' || state === 'menu') continue; G.uTime.value += 1 / 60; advance(1 / 60); game.present(1 / 60); hud.update(1 / 60); } },
      manual(v: boolean) { manual = v; }, auto(v: boolean) { auto = v; },
      sim(sec: number, c?: Partial<Controls> & { x?: number; y?: number; gas?: number; act?: boolean; run?: boolean; sprint?: boolean; low?: boolean }) {
        const k = Math.round(sec * 60);
        if (c) { auto = false; Object.assign(input, { poll() {} }, { steer: 0, brake: 0, tuck: 0, jump: false, gas: 0, x: 0, y: 0, act: false, run: false, sprint: false, low: false }, c); }
        for (let i = 0; i < k; i++) { advance(1 / 60); game.present(1 / 60); hud.update(1 / 60); }
      },
    },
  });
}

boot().catch((e) => {
  console.error(e); stats.error(e); const gl = !!document.createElement('canvas').getContext('webgl2'); $('load').hidden = true; front.intro.end(); $('go').hidden = false; $('join').hidden = $('enter').hidden = true; $('ms').hidden = false;
  $('goT').textContent = gl ? 'Volver a intentarlo' : 'Este navegador no puede mostrar la montaña'; $<HTMLButtonElement>('go').disabled = !gl; $('go').onclick = () => location.reload();
  $('ms').textContent = gl ? 'La carga se ha interrumpido. Comprueba la conexión. Tu partida guardada sigue en este navegador.' : 'Hace falta WebGL 2. Prueba con Safari o Chrome actualizados.';
});
