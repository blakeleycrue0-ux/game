/** Reglas del juego: modos (a pie, esquís, moto), acciones por contexto y guion de cada rescate. */
import * as THREE from 'three';
import type { Input } from '../core/input';
import type { Sound } from '../core/audio';
import { clamp, damp, lerp, smoothstep, wrapAngle } from '../core/math';
import type { ChaseCamera } from '../player/camera';
import type { Figure } from '../player/figure';
import { Moto } from '../player/moto';
import type { Controls, SkierPhysics } from '../player/physics';
import type { Act, Rig } from '../player/rig';
import type { Spray, Tracks } from '../player/snowfx';
import { Walk } from '../player/walker';
import { G } from '../shaders';
import type { Hud } from '../ui/hud';
import { mmss } from '../ui/hud';
import { inGarage, inRoom, SPOTS, type buildBase } from '../world/base';
import type { World } from '../world/ground';
import { AID, AREA, BASE, FINISH_Z, pisteAt, START } from '../world/layout';
import { Builder, M } from '../world/build';
import { snowmobileGeometry } from '../world/vehicles';
import type { Craft } from '../world/smurd';
import { Heli, HELI_TEXT } from './heli';
import { KIT, MISSIONS, type Kit, type Mission } from './missions';
import { CLOTHES, CREW, Person } from './people';
import { Visitors } from './visitors';
import type { Day } from '../world/day';
import { inHall, local } from '../world/lift';
import { Sled } from './sled';

type Mode = 'walk' | 'ski' | 'drive' | 'fly' | 'ride';
interface Action { x: number; z: number; r: number; label: string; run(): void; hold?: number; act?: Act; modes?: Mode[]; prio?: number; face?: boolean }
type Script = Generator<void, void, void>;
export interface Deps { world: World; scene: THREE.Scene; input: Input; sound: Sound; hud: Hud; chase: ChaseCamera; phys: SkierPhysics; rig: Rig; model: Figure; tracks: Tracks; spray: Spray; base: ReturnType<typeof buildBase>; craft: Craft; /** visitantes simulados */ people: number; day: Day }

/** un minuto de juego cada 2,5 s: una jornada entera en unos 25 minutos */
const PACE = 24;
const DOORSTEP = { x: 47.5, z: AID.z }; // camilla ante las puertas del puesto médico
const HOME = { x: -35.5, z: 40, h: -Math.PI / 2 };
const MOTO0 = { x: -49.4, z: 51.6, h: Math.PI / 2 }, SLED0 = { x: -41.6, z: 44.6, h: Math.PI / 2 };

export class Game {
  mode: Mode = 'walk';
  readonly walk: Walk; readonly moto: Moto; readonly sled: Sled; readonly heli: Heli; readonly skiers: Visitors;
  readonly motoRoot = new THREE.Group();
  /** gente fija de la base y del valle */
  private crew: Person[] = []; private patient: Person; private friend: Person; private folk: Person[];
  private rope: THREE.Mesh; private flags: THREE.Mesh[] = [];
  private dt = 0; private cur: Action | null = null; private held = 0; private armed = true; busy: Act | null = null;
  bag = false; kit = false; helmets = 0; coffee = 0;
  mission: Mission | null = null; private script: Script | null = null;
  time = 0; day = 0; private calm: number | null = null; private falls = 0; private wrong = 0; private lost = 0;
  private target: { x: number; z: number; y?: number; label: string; r?: number } | null = null;
  private ringing = false; private answered = false; private ringT = 0; private callT = 0;
  storm = 0; private stormTo = 0; private sig = 0; private sigT = 0;
  private stride = 0; private foot = 0; private radioT = 0; private travel: { t: number; mid(): void; done: boolean } | null = null;
  free: { t: number; top: number; falls: number; on: boolean } | null = null;
  done: Record<string, number> = {}; best = 0; topSpeed = 0;
  onFinish: (() => void) | null = null;
  private v = new THREE.Vector3();

  constructor(readonly d: Deps) {
    const near = (x: number, z: number) => d.phys.near(x, z), { world: w, scene, base } = d;
    this.walk = new Walk(w, near); this.moto = new Moto(w, near); this.sled = new Sled(w, base.mat); this.heli = new Heli(w, d.craft, d.spray.size);
    this.motoRoot.add(new THREE.Mesh(snowmobileGeometry(), base.mat));
    this.skiers = new Visitors(scene, w, d.phys, base.lift, d.people);
    const P = (o = CREW) => new Person(scene, w, o);
    // operadora de radio, mecánico, dos sanitarios en el valle y personal de telecabina
    const op = (st: number) => { const q = local(st, 4.9, 3.4); return P().place(q.x, q.z, st ? Math.PI * 0.62 : -Math.PI * 0.38); };
    this.crew = [P().place(-53.35, 41.0, -Math.PI / 2), P().place(-51.6, 50.6, Math.PI * 0.62, 'work'), P().place(47.0, AID.z - 1.7, -Math.PI / 2), P().place(47.2, AID.z + 1.9, -Math.PI / 2), op(0), op(1)];
    this.folk = [];
    this.patient = P(CLOTHES[0]); this.friend = P(CLOTHES[5]); this.patient.on = this.friend.on = false;
    const rb = new Builder(); rb.tube([0, 0, 0], [0, 1, 0], 0.012, M.fabric, 0xd8a516, 6); this.rope = new THREE.Mesh(rb.geometry(), base.mat); this.rope.visible = false; this.rope.frustumCulled = false;
    const fb = new Builder(); fb.tube([0, 0, 0], [0, 0.75, 0], 0.015, M.metal, 0x2a2d31, 6); fb.box(-0.02, 0.42, 0, 0.02, 0.74, 0.38, M.fabric, 0xff6a12); fb.tube([0, 0.75, 0], [0, 0.82, 0], 0.03, M.light, 0xff9320, 8); const fg = fb.geometry();
    for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(fg, base.mat); m.visible = false; this.flags.push(m); scene.add(m); }
    scene.add(this.sled.root, this.motoRoot, this.heli.root, this.heli.fx.group, this.rope);
    d.phys.walls = (p, v) => w.push(p, 0.32, v);
    this.load(); this.park(true);
  }
  private load() { try { const s = JSON.parse(localStorage.getItem('mr.save') ?? '{}'); this.done = s.done ?? {}; this.best = s.best ?? (Number(localStorage.getItem('vertiente.best')) || 0); } catch { /* sin almacenamiento */ } }
  save() { try { localStorage.setItem('mr.save', JSON.stringify({ done: this.done, best: this.best })); } catch { /* sin almacenamiento */ } }

  /** Devuelve vehículos y accidentados a su sitio. */
  private park(instant = false) {
    this.sled.load(false); this.sled.place(SLED0.x, SLED0.z, SLED0.h); this.moto.place(MOTO0.x, MOTO0.z, MOTO0.h); this.moto.load = 0; this.syncMoto(1);
    this.d.chase.up = 0; if (instant) this.heli.reset(); else this.heli.recall(); this.heli.doors.fill(0); this.patient.on = this.friend.on = false; this.patient.tilt = null; this.rope.visible = false; this.flags.forEach((f) => (f.visible = false));
    this.d.base.lift.resume(); this.kit = false; this.d.phys.tow = 0; this.d.rig.tow = null;
  }
  get pos() { return this.mode === 'ski' ? this.d.phys.pos : this.mode === 'drive' ? this.moto.pos : this.mode === 'fly' ? this.heli.pos : this.walk.pos; }
  get heading() { return this.mode === 'ski' ? this.d.phys.heading : this.mode === 'drive' ? this.moto.heading : this.mode === 'fly' ? this.heli.heading : this.walk.heading; }
  get speed() { return this.mode === 'ski' ? this.d.phys.speed : this.mode === 'drive' ? this.moto.speed : this.mode === 'fly' ? this.heli.speed : this.mode === 'ride' ? 0 : this.walk.speed; }
  get inside() { return this.mode === 'walk' && (inRoom(this.pos.x, this.pos.z) || inGarage(this.pos.x, this.pos.z)); }

  get indoors() { return this.inside || inHall(this.pos.x, this.pos.z) >= 0; }
  private set(m: Mode) {
    if (m !== 'ride') { this.trip = null; this.skiers.taken = -1; this.d.base.lift.rate = 1; this.hurry = false; }
    this.mode = m; this.d.hud.mode(m); this.d.rig.poles = m === 'ski'; this.held = 0; this.busy = null; this.armed = false;
    if (m !== 'ski') { this.d.tracks.cut('sled'); this.d.rig.tow = null; this.d.phys.tow = 0; }
  }
  startShift() {
    this.free = null; this.mission = null; this.script = null; this.calm = null; this.target = null; this.stormTo = this.storm = 0; this.time = 0; this.callT = 7; this.d.day.hour = 8.7; this.newDay();
    this.park(true); this.d.tracks.clear(); this.d.spray.clear(); this.d.hud.hush();
    this.walk.place(HOME.x, HOME.z, HOME.h); this.set('walk'); this.d.chase.snapWalk(this.walk); this.ringing = false; this.d.hud.ring(false);
    this.d.hud.goal(this.bag ? 'En espera. Pide aviso por radio' : 'Entra en la base y equípate en tu taquilla');
  }
  startFree() {
    this.startShift(); this.free = { t: 0, top: 0, falls: 0, on: false }; this.d.day.hour = 10;
    this.d.phys.reset(START.x, START.z); this.d.rig.reset(); this.set('ski'); this.d.chase.extra = 0; this.d.chase.snap(this.d.phys); this.d.hud.goal('Bajada libre hasta el valle');
  }

  // ---------------------------------------------------------------- cambios de modo
  skisOn(tow = false) {
    const p = this.walk.pos;
    this.d.phys.reset(p.x, p.z, this.walk.heading); this.d.rig.reset(); this.set('ski');
    if (tow) { this.sled.by = 'ski'; this.d.phys.heading = this.sled.heading; } else if (this.sled.by === 'ski') this.sled.by = null;
  }
  skisOff() {
    const p = this.d.phys.pos; if (this.sled.by === 'ski') this.sled.by = null;
    this.walk.place(p.x, p.z, this.d.phys.heading); this.d.chase.snapWalk(this.walk, this.d.chase.heading); this.set('walk');
  }
  swap() {
    if (this.travel || this.d.hud.open || this.busy || this.mode === 'fly' || this.mode === 'ride') return;
    if (this.mode === 'walk') { if (this.inside) this.d.hud.note('Los esquís se ponen fuera'); else this.skisOn(); }
    else if (this.mode === 'ski') { if (this.d.phys.speed > 2.4) this.d.hud.note('Frena antes de quitártelos'); else if (this.d.phys.mode === 'ski') this.skisOff(); }
    else this.dismount();
  }
  /** Junto a la puerta corredera derecha. */
  private doorway(out = 1.75) { const h = this.heli, s = Math.sin(h.heading), c = -Math.cos(h.heading); return { x: h.pos.x - c * out - s * 0.35, z: h.pos.z + s * out - c * 0.35 }; }
  private board() { this.set('fly'); this.heli.doors[1] = 0; this.d.chase.snapHeli(this.heli); }
  private alight() { const q = this.doorway(); this.walk.place(q.x, q.z, this.heli.heading + Math.PI / 2); this.d.chase.snapWalk(this.walk, this.heli.heading + 0.35); this.set('walk'); }
  /** Directo al helipuerto con el equipo puesto y el aviso de vuelo en marcha. */
  startFlight() {
    this.startShift(); this.bag = true; this.begin(MISSIONS.find((m) => m.evac === 'vuelo')!); this.kit = true;
    const q = this.doorway(9.5); this.walk.place(q.x - 3, q.z, Math.atan2(this.heli.pos.x - q.x + 3, q.z - this.heli.pos.z)); this.d.chase.snapWalk(this.walk);
  }
  private mount() { this.set('drive'); this.moto.gas = 0; this.d.chase.snap(this.moto); }
  private dismount() {
    if (this.moto.speed > 1.2) { this.d.hud.note('Para la moto primero'); return; }
    const m = this.moto, s = Math.cos(m.heading), c = Math.sin(m.heading);
    this.walk.place(m.pos.x - s * 1.05, m.pos.z - c * 1.05, m.heading); this.d.chase.snapWalk(this.walk, m.heading); this.set('walk');
  }
  private nearHitch(r: number, from = this.pos) { if (this.sled.by) return false; const h = this.sled.hitch(this.v); return Math.hypot(h.x - from.x, h.z - from.z) < r || Math.hypot(this.sled.pos.x - from.x, this.sled.pos.z - from.z) < r * 0.7; }
  /** Fundido, traslado y vuelta. */
  private go(mid: () => void) { if (this.travel) return; this.travel = { t: 0, mid, done: false }; this.d.hud.fade(true); }
  // ---- telecabina: se sube andando, se viaja sentado y se sale andando
  private trip: { cab: number; seat: number; from: number; phase: 'entra' | 'viaje' | 'sale'; t: number; a: THREE.Vector3 } | null = null;
  /** cabina con las puertas abiertas delante del jugador */
  private door() {
    const l = this.d.base.lift; if (!l.running) return -1; let best = -1, bd = 1.9;
    l.cabs.forEach((c, i) => { if (c.open < 0.9 || c.k < 0.08 || c.k > 0.86) return; const q = l.point(i, 1.3, 0), d = this.dist(q.x, q.z); if (d < bd) { bd = d; best = i; } });
    return best;
  }
  private enter(i: number) {
    const seat = this.skiers.reserve(i); this.trip = { cab: i, seat, from: this.d.base.lift.cabs[i].at, phase: 'entra', t: 0, a: new THREE.Vector3(this.pos.x, this.pos.y, this.pos.z) }; this.set('ride'); this.d.sound.tone('ok');
  }
  private leave() { const t = this.trip!; t.phase = 'sale'; t.t = 0; t.a.set(this.walk.pos.x, this.walk.pos.y, this.walk.pos.z); this.d.base.lift.rate = 1; }
  private hurry = false;
  private rideStep(dt: number) {
    const t = this.trip!, l = this.d.base.lift, c = l.cabs[t.cab], w = this.walk, seat = this.skiers.place(t.cab, t.seat); t.t += dt; w.act = 'stand'; w.vel.set(0, 0, 0);
    if (t.phase === 'viaje') {
      w.pos.set(seat.x, seat.y, seat.z); w.heading = seat.h; w.speed = 0; w.act = 'sit';
      if (c.at >= 0 && c.at !== t.from) this.hurry = false;
      l.rate = damp(l.rate, this.hurry && l.running ? clamp(l.eta(t.cab) / 5, 1, 6) : 1, 3, dt); if (Math.abs(l.rate - 1) < 0.02) l.rate = 1;
      if (c.at >= 0 && c.at !== t.from && c.open > 0.95 && c.k > 0.8) this.leave(); // última puerta: baja solo
      return;
    }
    const D = 1.5, k = Math.min(1, t.t / D), out = l.point(t.cab, 1.75, 0).clone(), sill = l.point(t.cab, 0.55, 0).clone(), s = new THREE.Vector3(seat.x, seat.y + 0.16, seat.z);
    const p = t.phase === 'entra' ? [t.a, sill, s] : [s, sill, out], q = k < 0.6 ? this.v.lerpVectors(p[0], p[1], k / 0.6) : this.v.lerpVectors(p[1], p[2], (k - 0.6) / 0.4);
    const dx = q.x - w.pos.x, dz = q.z - w.pos.z; if (Math.hypot(dx, dz) > 1e-3) w.heading += wrapAngle(Math.atan2(dx, -dz) - w.heading) * Math.min(1, dt * 7);
    w.speed = 1.2; w.pos.set(q.x, Math.max(q.y, this.d.world.height(q.x, q.z)), q.z);
    if (k < 1) return;
    if (t.phase === 'entra') { t.phase = 'viaje'; this.d.chase.snapCabin(c.yaw, seat.h); }
    else { const y = w.heading; w.place(out.x, out.z, y); this.set('walk'); this.d.chase.snapWalk(w, y); this.d.hud.note(inHall(out.x, out.z, 1) ? 'Estación del valle' : 'Estación superior'); }
  }
  /** Botón de levantarse tras una caída. */
  recover() { return this.mode === 'ski' && this.d.phys.recover(); }
  center() { this.d.chase.center(); }
  radio() {
    const { hud, sound } = this.d;
    if (this.free || hud.open) return;
    this.radioT = 2.2; sound.tone('radio');
    if (this.ringing) { this.answered = true; return; }
    if (this.mission) { this.repeat(); return; }
    if (!this.bag) { hud.say('Central', 'Primero equípate, patrulla. Tu taquilla es la 4, la roja.'); return; }
    this.offers();
  }
  private repeat() { const t = this.target; this.d.hud.say('Central', t ? `Recuerda: ${this.goalText.charAt(0).toLowerCase()}${this.goalText.slice(1)}.` : this.goalText); }
  /** Lista de avisos: el siguiente sin resolver va primero. */
  offers() {
    const next = MISSIONS.find((m) => !this.done[m.id]);
    this.d.hud.sheet('Avisos', next ? 'Elige a cuál acudes.' : 'Turno completo. Puedes repetir cualquier aviso.', [...MISSIONS].sort((a, b) => (a === next ? -1 : b === next ? 1 : 0)).map((m) => ({ label: m.title, sub: `Prioridad ${m.prio}. ${m.place}${this.done[m.id] ? ` · resuelto en ${mmss(this.done[m.id])}` : ' · pendiente'}`, run: () => this.begin(m) })));
  }
  begin(m: Mission) {
    this.park(); this.mission = m; this.time = 0; this.falls = this.wrong = this.lost = 0; this.topSpeed = 0; this.calm = null; this.ringing = false; this.d.hud.ring(false);
    this.script = this.rescue(m);
  }

  // ---------------------------------------------------------------- guion
  private goalText = '';
  private goal(t: string, at: { x: number; z: number; y?: number; label?: string; r?: number } | null = null) { this.goalText = t; this.d.hud.goal(t); this.target = at ? { label: this.mission?.title ?? 'Aviso', ...at } : null; }
  private say(who: string, ...t: string[]) { for (const x of t) this.d.hud.say(who, x); }
  private stepActs: Action[] = [];
  private *act(a: Action): Script { let ok = false; const b = { ...a, prio: a.prio ?? 5, run: () => { ok = true; a.run(); } }; this.stepActs = [b]; while (!ok) yield; this.stepActs = []; }
  private *wait(f: () => boolean): Script { while (!f()) yield; }
  private dist(x: number, z: number) { return Math.hypot(this.pos.x - x, this.pos.z - z); }
  private spot(id: string) { return SPOTS.find((s) => s.id === id)!; }

  private *rescue(m: Mission): Script {
    const w = this.d.world;
    this.say('Central', ...m.call, `Prioridad ${m.prio}. Punto: ${m.place.charAt(0).toLowerCase()}${m.place.slice(1)}. Quedas asignado.`); this.stormTo = m.storm ?? 0;
    const p = this.patient, f = this.friend;
    if (m.evac === 'cuerda') { yield* this.cabin(m); return; }
    if (m.evac === 'vuelo') { yield* this.airlift(m); return; }
    // accidentado cruzado a la pendiente
    const g = [w.height(m.x + 2, m.z) - w.height(m.x - 2, m.z), w.height(m.x, m.z + 2) - w.height(m.x, m.z - 2)], fall = Math.atan2(-g[0], g[1]);
    p.place(m.x, m.z, fall + Math.PI / 2, m.need === 'manta' ? 'sit' : m.need === 'collarin' ? 'lie' : 'hurt');
    if (p.act === 'sit') p.pos.y -= 0.42; // sentado en la nieve
    if (m.friend) f.place(m.x + Math.sin(fall) * -1.9 + 0.7, m.z + Math.cos(fall) * 1.9, fall + Math.PI, 'wave');
    // ---- equipo
    if (!this.bag) { const s = this.spot('locker'); this.goal('Coge tu mochila en la taquilla', { ...s, label: 'Taquilla' }); yield* this.wait(() => this.bag); }
    if (!this.kit) { const s = this.spot('stock'); this.goal('Coge el material de rescate en el almacén', { ...s, label: 'Material' }); yield* this.wait(() => this.kit); }
    if (m.moto) {
      this.goal('Sube a la moto en el garaje', { ...MOTO0, label: 'Moto' });
      while (this.mode !== 'drive') yield;
      this.goal('Acerca la moto a la camilla y engánchala', { ...SLED0, label: 'Camilla' });
      while (this.sled.by !== 'moto') yield;
    } else {
      this.goal('Engancha la camilla y sal esquiando', { ...SLED0, label: 'Camilla' });
      while (!this.sled.by) yield;
    }
    // ---- aproximación
    if (m.search) {
      const a = { x: m.x + 21, z: m.z + 26 };
      this.goal('Busca con el receptor: sigue la señal', { ...a, r: m.search, label: 'Zona de búsqueda' });
      this.sig = 0.01;
      while (this.dist(m.x, m.z) > 13) yield;
      this.sig = 0; this.d.sound.tone('ok'); this.d.hud.note('¡Ahí está!'); if (p.act === 'sit') this.say('Accidentado', '¡Aquí! ¡Estoy aquí!');
      this.goal('Acércate y para a su lado', { x: m.x, z: m.z });
    } else {
      this.goal(`Llega hasta el aviso: ${m.place.toLowerCase()}`, { x: m.x, z: m.z });
      while (this.dist(m.x, m.z) > 24) yield;
      this.goal('Frena y para a su lado', { x: m.x, z: m.z });
    }
    while (this.dist(m.x, m.z) > 7 || this.speed > 2.4) yield;
    // ---- valoración
    this.goal('Valora al accidentado', { x: m.x, z: m.z });
    if (m.friend) this.say('Compañero', 'Menos mal que has llegado. Está ahí.');
    this.calm = 82;
    yield* this.act({ x: m.x, z: m.z, r: 2.6, label: 'Valorar', hold: 2.4, act: 'work', run: () => { if (m.friend) f.act = 'stand'; } });
    this.say('Accidentado', m.finding); this.d.sound.tone('ok');
    this.goal('Elige el material adecuado', { x: m.x, z: m.z });
    for (let ok = false; !ok;) {
      let pick: Kit | null = null, closed = false;
      this.d.hud.sheet('Material de la mochila', `«${m.finding}»`, (Object.keys(KIT) as Kit[]).map((k) => ({ label: KIT[k], run: () => { pick = k; } })), { close: 'Volver a mirar', onClose: () => { closed = true; } });
      while (!pick && !closed) yield;
      if (!pick) { yield* this.act({ x: m.x, z: m.z, r: 2.6, label: 'Abrir la mochila', run: () => {} }); continue; }
      yield* this.act({ x: m.x, z: m.z, r: 2.6, label: `Poner: ${KIT[pick as Kit].toLowerCase()}`, hold: 2.8, act: 'work', run: () => {} });
      if (pick === m.need) { ok = true; this.calm = Math.min(100, (this.calm ?? 80) + 14); this.d.sound.tone('ok'); if (p.act === 'hurt') p.act = 'lie'; this.say('Accidentado', m.after); }
      else { this.wrong++; this.calm = Math.max(20, (this.calm ?? 80) - 12); this.d.sound.tone('no'); this.d.hud.note(m.wrong, 3); }
    }
    let lz: { x: number; z: number } | null = null;
    if (m.evac === 'heli') {
      // ---- zona de aterrizaje: llano despejado cerca
      lz = this.findFlat(m.x, m.z);
      this.goal('Pide el helicóptero por radio', { x: m.x, z: m.z });
      this.ringing = true; this.answered = false; this.d.hud.ring(true);
      while (!this.answered) yield;
      this.ringing = false; this.d.hud.ring(false);
      this.say('Central', 'Recibido. El helicóptero despega ya. Marca la zona de aterrizaje con las cuatro balizas.'); this.heli.send(lz.x, lz.z);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * 6.283 + 0.78, x = lz.x + Math.cos(a) * 7.5, z = lz.z + Math.sin(a) * 7.5;
        this.goal(`Marca la zona de aterrizaje (${i} de 4)`, { x, z, label: 'Baliza' });
        yield* this.act({ x, z, r: 2.2, label: 'Clavar baliza', hold: 0.8, act: 'work', run: () => { const b = this.flags[i]; b.position.set(x, w.height(x, z), z); b.rotation.y = a; b.visible = true; } });
      }
      this.goal('Aléjate de las balizas mientras aterriza', { x: m.x, z: m.z });
      while (!this.heli.landed) yield;
      this.say('Piloto', 'En tierra. Traed al paciente cuando queráis.');
    }
    // ---- a la camilla
    this.goal('Sube al paciente a la camilla', { x: m.x, z: m.z });
    let far = false;
    for (;;) {
      const close = Math.hypot(this.sled.pos.x - p.pos.x, this.sled.pos.z - p.pos.z) < 11;
      if (!close && !far) { far = true; this.goal('Trae la camilla junto al paciente', { x: this.sled.pos.x, z: this.sled.pos.z, label: 'Camilla' }); }
      if (close) break; yield;
    }
    this.goal('Sube al paciente a la camilla', { x: m.x, z: m.z });
    yield* this.act({ x: m.x, z: m.z, r: 2.8, label: 'Subir a la camilla', hold: 3.0, act: 'work', run: () => { this.sled.load(true); p.act = 'lie'; if (m.friend) f.act = 'stand'; } });
    // ---- traslado
    const to = lz ?? DOORSTEP;
    this.goal(lz ? 'Lleva la camilla hasta el helicóptero' : 'Baja con suavidad hasta el puesto médico', { ...to, label: lz ? 'Helicóptero' : 'Puesto médico' });
    this.d.hud.note(lz ? 'Engancha la camilla y acércala' : 'Los golpes y la velocidad le hacen daño', 3.5);
    const R = 10;
    for (;;) {
      if (this.calm !== null && this.calm <= 0) {
        this.goal('Para y atiende al paciente', { x: this.sled.pos.x, z: this.sled.pos.z, label: 'Paciente' }); this.lost++;
        while (this.speed > 1.5) yield;
yield* this.act({ x: this.sled.pos.x, z: this.sled.pos.z, r: 5.5, label: 'Atender al paciente', hold: 2.4, act: 'work', prio: 6, run: () => { this.calm = 45; } });
        this.goal(lz ? 'Lleva la camilla hasta el helicóptero' : 'Sigue hasta el puesto médico, despacio', { ...to, label: lz ? 'Helicóptero' : 'Puesto médico' });
      }
      const s = this.sled.pos;
      if (Math.hypot(s.x - to.x, s.z - to.z) < R && this.speed < 1.6) break;
      yield;
    }
    yield* this.act({ x: to.x, z: to.z, r: 14, label: lz ? 'Entregar a la tripulación' : 'Entregar al equipo médico', hold: 1.6, modes: ['walk', 'ski', 'drive'], act: 'stand', run: () => { this.sled.load(false); p.on = false; if (m.friend && lz) f.on = false; } });
    if (lz) { this.say('Piloto', 'Paciente a bordo. Despegamos.'); this.heli.back(); this.goal('Aléjate del helicóptero', null); let t = 0; while (t < 9) { t += this.dt; yield; } this.say('Central', 'Buen trabajo, patrulla. Va camino del hospital.'); }
    else this.say('Equipo médico', 'Lo tenemos. Desde aquí seguimos nosotros.');
    let t = 0; while (t < 2.2) { t += this.dt; yield; }
    this.finish(m);
  }

  /** Salida en helicóptero: embarque, vuelo, atención en la ladera y regreso a la base. El piloto es automático. */
  private *airlift(m: Mission): Script {
    const h = this.heli, p = this.patient, [lx, lz] = m.lz!;
    p.place(m.x, m.z, 2.2, 'hurt');
    if (!this.bag) { const s = this.spot('locker'); this.goal('Coge tu mochila en la taquilla', { ...s, label: 'Taquilla' }); yield* this.wait(() => this.bag); }
    if (!this.kit) { const s = this.spot('stock'); this.goal('Coge el material de rescate en el almacén', { ...s, label: 'Material' }); yield* this.wait(() => this.kit); }
    const get = function* (this: Game, first: boolean): Script {
      const near = this.doorway(); this.goal(first ? 'Sube al helicóptero' : 'Sube otra vez al helicóptero', { ...near, label: 'Helicóptero' });
      while (this.dist(near.x, near.z) > 7) yield; h.doors[1] = 1;
      yield* this.act({ ...near, r: 1.9, label: 'Subir al helicóptero', prio: 8, run: () => this.board() });
      let t = 0; while (t < 1.4) { t += this.dt; yield; }
    };
    const ride = function* (this: Game, at: { x: number; z: number; label: string }, done: () => boolean): Script {
      let last = ''; while (!done()) { const s = HELI_TEXT[h.state]; if (s !== last) { last = s; this.goal(s, at); } yield; }
    };
    if (!h.atBase) { this.goal('Espera a que el helicóptero se pose y pare', { x: h.pos.x, z: h.pos.z, label: 'Helicóptero' }); while (!h.atBase) yield; }
    yield* get.call(this, true);
    this.say('Piloto', 'Puertas cerradas. Arrancamos.'); h.send(lx, lz);
    yield* ride.call(this, { x: m.x, z: m.z, label: 'Accidentado' }, () => h.landed);
    this.say('Piloto', 'Posados. Os espero con el rotor en marcha: salid agachados.'); h.doors[1] = 1;
    this.goal('Baja del helicóptero', null);
    yield* this.act({ x: h.pos.x, z: h.pos.z, r: 9, modes: ['fly'], label: 'Bajar del helicóptero', prio: 8, run: () => this.alight() });
    this.goal('Llega hasta el accidentado', { x: m.x, z: m.z }); this.calm = 80;
    while (this.dist(m.x, m.z) > 3.2) yield;
    this.goal('Valora al accidentado', { x: m.x, z: m.z });
    yield* this.act({ x: m.x, z: m.z, r: 2.6, label: 'Valorar', hold: 2.4, act: 'work', run: () => {} });
    this.say('Accidentado', m.finding); this.d.sound.tone('ok');
    this.goal('Inmoviliza la pierna', { x: m.x, z: m.z });
    yield* this.act({ x: m.x, z: m.z, r: 2.6, label: `Poner: ${KIT[m.need].toLowerCase()}`, hold: 2.8, act: 'work', run: () => { p.act = 'lie'; this.calm = 94; } });
    this.say('Accidentado', m.after); this.d.sound.tone('ok');
    // la carga con camilla y cabrestante llegará más adelante: de momento, un fundido
    this.goal('Llévalo al helicóptero', { x: m.x, z: m.z });
    let moved = false; yield* this.act({ x: m.x, z: m.z, r: 2.6, label: 'Llevar a bordo', hold: 1.6, act: 'work', run: () => { this.go(() => { p.on = false; const q = this.doorway(2.6); this.walk.place(q.x, q.z, h.heading - Math.PI / 2); this.d.chase.snapWalk(this.walk); moved = true; }); } });
    while (!moved) yield;
    yield* get.call(this, false);
    this.say('Piloto', 'Paciente a bordo. Volvemos a la base.'); h.back();
    yield* ride.call(this, { x: h.pos.x, z: h.pos.z, label: 'Base' }, () => h.phase === 'despegue');
    yield* ride.call(this, { ...HOME, label: 'Base' }, () => h.onGround);
    this.say('Equipo médico', 'Lo tenemos. Buen vuelo.'); this.goal(HELI_TEXT.apagando);
    let t = 0; while (t < 7) { t += this.dt; yield; }
    this.finish(m);
  }

  /** Rescate de la telecabina parada. */
  private *cabin(m: Mission): Script {
    while (this.mode === 'ride') { this.goal('Termina el viaje y sal de la cabina'); yield; }
    const w = this.d.world, h = this.d.base.lift.stopAt(m.z), gx = h.x, gz = h.z, top = h.y - 4.0, p = this.patient, f = this.friend;
    if (!this.bag) { const s = this.spot('locker'); this.goal('Coge tu mochila en la taquilla', { ...s, label: 'Taquilla' }); yield* this.wait(() => this.bag); }
    if (!this.kit) { const s = this.spot('stock'); this.goal('Coge las cuerdas en el almacén', { ...s, label: 'Cuerdas' }); yield* this.wait(() => this.kit); }
    this.goal('Ve hasta la cabina parada', { x: gx, z: gz, y: top + 1, label: 'Cabina' });
    while (this.dist(gx, gz) > 9 || this.speed > 2.4) yield;
    this.say('Pasajera', '¡Aquí arriba! Somos dos. Estamos bien, pero hace mucho frío.');
    this.goal('Asegura la cuerda debajo de la cabina', { x: gx, z: gz, label: 'Cuerda' });
    yield* this.act({ x: gx, z: gz, r: 2.8, label: 'Asegurar la cuerda', hold: 3, act: 'work', run: () => {} });
    const gy = w.height(gx, gz); this.rope.visible = true; this.d.chase.up = 1;
    const who = [p, f];
    for (const i of [0, 1]) {
      const q = who[i]; q.place(gx, gz, 0.6 + i, 'sit'); q.pos.y = top - 1.1; let k = 0;
      const set = () => { q.pos.y = lerp(top - 1.1, gy - 0.35, k); this.rope.position.set(gx, q.pos.y + 1.2, gz); this.rope.scale.set(1, Math.max(0.1, top + 0.4 - q.pos.y - 1.2), 1); };
      set(); this.goal(`Baja a los pasajeros (${i} de 2)`, { x: gx, z: gz, label: 'Cuerda' });
      this.stepActs = [{ x: gx, z: gz, r: 4.5, label: 'Mantén para dar cuerda', hold: 1e9, act: 'work', prio: 5, run: () => {} }];
      while (k < 1) { if (this.held > 0 && this.cur === this.stepActs[0]) k = Math.min(1, k + this.dt / 7); set(); yield; }
      this.stepActs = []; this.d.sound.tone('ok'); this.rope.scale.y = Math.max(0.1, top - gy - 1);
      this.rope.position.y = gy + 1; const side = i ? 2.4 : -2.4; q.pos.y = gy; q.act = 'stand';
      while (!q.go(this.dt, gx + side, gz + 1.6)) yield;
      q.heading = Math.atan2(this.pos.x - q.pos.x, -(this.pos.z - q.pos.z));
      this.say(i ? 'Pasajero' : 'Pasajera', i ? 'Tierra firme. Por fin.' : 'Gracias. Ahora mi padre, por favor.');
    }
    this.rope.visible = false; this.d.chase.up = 0; this.goal('Comprueba que los dos están bien', { x: gx - 2.4, z: gz + 1.6, label: 'Pasajeros' });
    yield* this.act({ x: gx - 2.4, z: gz + 1.6, r: 2.8, label: 'Dar las mantas térmicas', hold: 2, act: 'stand', run: () => {} });
    this.d.base.lift.resume(); this.say('Central', 'Avería resuelta. La telecabina vuelve a moverse. Buen trabajo, patrulla.');
    let t = 0; while (t < 3) { t += this.dt; yield; }
    this.finish(m);
  }

  private findFlat(x: number, z: number) {
    const w = this.d.world; let best = { x, z }, score = 1e9;
    for (let a = 0; a < 24; a++) for (const r of [20, 26, 32, 40, 50, 60]) {
      const X = x + Math.cos(a / 24 * 6.283) * r, Z = z + Math.sin(a / 24 * 6.283) * r;
      if (w.field.edgeAt(X, Z) > -7) continue;
      let lo = 1e9, hi = -1e9; for (let k = 0; k < 8; k++) { const y = w.height(X + Math.cos(k * 0.785) * 3, Z + Math.sin(k * 0.785) * 3); lo = Math.min(lo, y); hi = Math.max(hi, y); }
      const s = hi - lo + r * 0.012 + Math.max(0, Z - z) * 0.05; if (s < score) { score = s; best = { x: X, z: Z }; }
    }
    return best;
  }

  private finish(m: Mission) {
    const { hud, sound, input } = this.d, t = this.time, old = this.done[m.id], rec = !old || t < old, calm = this.calm;
    if (rec) this.done[m.id] = t; this.jobs++; this.save(); sound.tone('ok'); input.release();
    const clean = this.falls === 0 && this.wrong === 0 && this.lost === 0, next = MISSIONS.find((q) => !this.done[q.id]);
    this.script = null; this.stepActs = []; this.target = null; this.calm = null; this.stormTo = 0;
    this.goal('Rescate completado');
    const back = (then?: Mission) => this.go(() => { this.mission = null; this.park(); this.walk.place(HOME.x, HOME.z, HOME.h); this.set('walk'); this.d.chase.snapWalk(this.walk); this.d.tracks.clear(); if (then) this.begin(then); else { this.goal('En espera. Pide aviso por radio'); this.callT = 45; } });
    const stats: [string, string][] = [['Tiempo', mmss(t)]];
    if (calm !== null) stats.push(['Paciente', calm > 70 ? 'Estable' : calm > 35 ? 'Molesto' : 'Grave']);
    if (m.need && m.evac !== 'cuerda' && m.evac !== 'vuelo') stats.push(['Errores', String(this.wrong)]); stats.push(['Caídas', String(this.falls)]);
    hud.sheet(clean ? 'Rescate limpio' : 'Rescate completado', `${m.title}. ${rec && old ? `Mejoras tu tiempo de ${mmss(old)}.` : old ? `Tu mejor tiempo sigue siendo ${mmss(old)}.` : 'Primera vez que lo resuelves.'}`,
      [...(next ? [{ label: 'Siguiente aviso', sub: next.title, run: () => back(next) }] : []), { label: 'Volver a la base', run: () => back() }, { label: 'Repetir', run: () => back(m) }], { stats, close: null });
  }

  // ---------------------------------------------------------------- puntos de la base
  private useSpot(id: string) {
    const { hud, sound, model } = this.d;
    if (id === 'map') this.map();
    if (id === 'radio') { this.radioT = 0; if (this.mission && !this.ringing) this.repeat(); else this.radio(); }
    if (id === 'locker') { this.bag = !this.bag || !!this.mission; model.setBag(this.bag); sound.tone('ok'); hud.note(this.bag ? 'Mochila, radio y arnés puestos' : 'Equipo guardado'); if (!this.mission) this.goal(this.bag ? 'En espera. Pide aviso por radio' : 'Equípate en tu taquilla'); this.callT = Math.min(this.callT, 5); }
    if (id === 'stock') { this.kit = true; sound.tone('ok'); hud.note(this.mission?.evac === 'cuerda' ? 'Cuerdas y arneses en la mochila' : 'Material repuesto: férula, collarín, manta y vendaje', 2.6); }
    if (id === 'nurse') { const n = Object.keys(this.done).length; hud.sheet('Enfermería', n ? `Has traído a ${n === 1 ? 'una persona' : `${n} personas`} esta temporada. Todas se recuperan bien.` : 'Todo en calma. Las dos camas están libres.', [], { stats: MISSIONS.filter((m) => this.done[m.id]).map((m) => [m.title, mmss(this.done[m.id])] as [string, string]) }); }
    if (id === 'rest' && !this.mission && !this.script && this.d.day.hour >= 16.75) { this.endDay(); return; }
    if (id === 'rest') { this.coffee++; hud.note(this.mission ? 'Ahora no: hay un aviso activo' : 'Un café junto a la estufa'); if (!this.mission) this.callT = Math.min(this.callT, 2.5); }
  }
  map() {
    const { hud } = this.d; if (hud.open || this.free) return;
    const o = this.sled.by ? [] : [{ x: this.sled.pos.x, z: this.sled.pos.z, label: 'Camilla' }];
    hud.showMap({ x: this.pos.x, z: this.pos.z, heading: this.heading }, this.target, Math.hypot(this.sled.pos.x - BASE.x, this.sled.pos.z - BASE.z) > 60 ? o : []);
  }

  /** Acciones disponibles ahora mismo. */
  private gather() {
    if (this.mode === 'ski' && this.d.phys.mode === 'fall') return this.d.input.device === 'touch' ? { x: this.pos.x, z: this.pos.z, r: 1, label: 'Levantarse', run: () => this.recover() } : null;
    const a: Action[] = [...this.stepActs], m = this.mode, p = this.pos;
    if (m === 'walk') {
      for (const s of SPOTS) if (this.dist(s.x, s.z) < s.r + 0.6) {
        const label = s.id === 'locker' ? (this.bag ? (this.mission ? '' : 'Guardar el equipo') : 'Coger mochila y radio') : s.id === 'stock' ? (this.kit ? '' : this.mission?.evac === 'cuerda' ? 'Coger las cuerdas' : 'Coger el material') : s.id === 'rest' && this.d.day.hour >= 16.75 && !this.mission && !this.script ? 'Terminar la jornada' : s.label;
        if (label) a.push({ ...s, label, run: () => this.useSpot(s.id) });
      }
      const talk = (q: Person, lines: string[]) => a.push({ x: q.pos.x, z: q.pos.z, r: 1.7, label: 'Hablar', prio: -1, run: () => this.say('Patrullero', lines[Math.floor(this.day / 7) % lines.length]) });
      talk(this.crew[0], ['El plano está en la pared. Los avisos entran por esta emisora.', 'Hoy hay placas de hielo en la azul. Frena antes de las palas.']);
      talk(this.crew[1], ['La moto está a punto. Con la camilla enganchada frena bastante peor.', 'Si te quedas sin nieve pisada, no sueltes el gas.']);
      if (!this.inside && this.nearHitch(2.2)) a.push({ x: this.sled.pos.x, z: this.sled.pos.z, r: 9, label: 'Enganchar la camilla', prio: 1, run: () => this.skisOn(true) });
      if (Math.hypot(this.moto.pos.x - p.x, this.moto.pos.z - p.z) < 2.0) a.push({ x: this.moto.pos.x, z: this.moto.pos.z, r: 2.4, label: 'Subir a la moto', prio: 2, run: () => this.mount() });
      const cab = this.door(); if (cab >= 0) { const q = this.d.base.lift.point(cab, 0.9, 0); a.push({ x: q.x, z: q.z, r: 3, label: 'Subir a la cabina', prio: 1, run: () => this.enter(cab) }); }
    } else if (m === 'ride') {
      const t = this.trip!, l = this.d.base.lift, c = l.cabs[t.cab], act = (label: string, run: () => void) => a.push({ x: p.x, z: p.z, r: 2, label, modes: ['ride'], run });
      if (t.phase === 'viaje') { if (c.at >= 0) { if (c.open > 0.95 && c.k < 0.9) act('Salir de la cabina', () => this.leave()); } else if (l.running) act(this.hurry ? 'Velocidad normal' : 'Acelerar el viaje', () => { this.hurry = !this.hurry; }); }
    } else if (m === 'drive') {
      if (this.moto.speed < 2 && !this.sled.by && this.nearHitch(5)) a.push({ x: p.x, z: p.z, r: 1, label: 'Enganchar la camilla', prio: 3, modes: ['drive'], run: () => { this.sled.by = 'moto'; this.d.sound.tone('ok'); } });
    }
    let best: Action | null = null, bs = -1e9;
    for (const q of a) { const d = this.dist(q.x, q.z); if (d > q.r || !(q.modes ?? ['walk']).includes(m)) continue; const s = (q.prio ?? 0) * 10 - d; if (s > bs) { bs = s; best = q; } }
    // con esquís junto a algo que exige ir a pie: el mismo botón los quita
    if (!best && m !== 'walk' && m !== 'fly' && m !== 'ride' && this.speed < 2.4) {
      const need = this.stepActs.find((q) => !q.modes && this.dist(q.x, q.z) < q.r + 7) || (m === 'ski' && !this.free && inHall(p.x, p.z, 5) >= 0);
      if (need) best = { x: p.x, z: p.z, r: 1, label: m === 'ski' ? 'Quitarte los esquís' : 'Bajar de la moto', run: () => this.swap() };
    }
    return best;
  }

  private doAction(dt: number) {
    const { input, hud } = this.d, best = this.gather();
    if (!input.act) this.armed = true;
    const same = best && this.cur && best.label === this.cur.label;
    if (!same) this.held = 0; this.cur = best;
    if (this.held <= 0) this.busy = null;
    if (!best || hud.open) { this.busy = null; this.held = 0; hud.act(null); return; }
    if (best.hold) {
      if (input.act && this.armed) {
        this.held += dt; this.busy = best.act ?? 'work';
        if (this.mode === 'walk' && this.dist(best.x, best.z) > 0.4) this.walk.heading += wrapAngle(Math.atan2(best.x - this.pos.x, -(best.z - this.pos.z)) - this.walk.heading) * Math.min(1, dt * 7);
      } else { this.held = Math.max(0, this.held - dt * 2.5); this.busy = null; }
      if (this.held >= best.hold) { this.held = 0; this.busy = null; this.armed = false; best.run(); }
    } else if (input.act && this.armed) { this.armed = false; best.run(); }
    hud.act(this.cur ? best.label : null, best.hold ? Math.min(1, best.hold > 1e6 ? 0 : this.held / best.hold) : 0);
  }

  // ---------------------------------------------------------------- simulación
  advance(dt: number, auto?: Controls | null) {
    const { input, phys, hud, sound, tracks } = this.d;
    this.dt = dt; this.day += dt; this.d.day.hour = (this.d.day.hour + (dt * PACE) / 3600) % 24;
    if (this.travel) {
      const t = this.travel; t.t += dt;
      if (!t.done && t.t > 0.7) { t.done = true; t.mid(); }
      if (t.t > 1.1) { hud.fade(false); this.travel = null; }
    }
    const lock = hud.open || !!this.travel;
    if (this.mode === 'ski') {
      const c = auto ?? (lock ? { steer: 0, brake: 1, tuck: 0, jump: false } : input), n = Math.max(1, Math.ceil(dt * 120));
      phys.tow = this.sled.by === 'ski' ? (this.sled.loaded ? 1 : 0.5) : 0;
      let landed = 0, crashed = 0;
      for (let i = 0; i < n; i++) { phys.step(dt / n, c); landed = Math.max(landed, phys.landed); crashed = Math.max(crashed, phys.crashed); }
      phys.landed = landed; phys.crashed = crashed;
      if (crashed) { this.falls++; this.drops++; if (this.free) this.free.falls++; hud.note(`Al suelo. ${input.device === 'pad' ? '○' : input.device === 'keys' ? 'C' : 'Botón Levantarse'} para levantarte`, 3); input.pad.rumble(0.9, 0.7, 320); this.hurt(34); }
      if (landed > 1.5) input.pad.rumble(landed / 12, landed / 9, 90 + landed * 12);
      if (landed > 4) this.hurt((landed - 3) * 4);
      if (this.sled.loaded && this.sled.by) { if (phys.speed > 12.5) this.hurt((phys.speed - 12.5) * 1.6 * dt); if (phys.impact > 0.5) this.hurt(14 * dt); }
    } else if (this.mode === 'drive') {
      const hit = this.moto.step(dt, lock ? { steer: 0, brake: 0.4, gas: 0 } : input); this.moto.load = this.sled.by === 'moto' ? (this.sled.loaded ? 1 : 0.5) : 0;
      if (hit > 2.5) { input.pad.rumble(0.7, 0.5, 200); hud.note('Cuidado'); this.hurt(hit * 5); }
      if (this.sled.loaded && this.sled.by && this.moto.speed > 11.5) this.hurt((this.moto.speed - 11.5) * 1.8 * dt);
    } else if (this.mode === 'walk') {
      const w = this.walk; w.act = this.busy ?? (this.radioT > 0 ? 'radio' : 'stand');
      const y = this.d.chase.heading, s = Math.sin(y), k = -Math.cos(y), ix = lock || this.busy ? 0 : input.x, iy = lock || this.busy ? 0 : input.y;
      w.step(dt, s * iy - k * ix, k * iy + s * ix, input.run, input.sprint, input.low);
      if (w.speed > 0.3) { this.stride += w.speed * dt; const L = lerp(0.68, 1.15, smoothstep(1.6, 3.6, w.speed)); if (this.stride > L) { this.stride = 0; this.foot ^= 1; const h = w.heading, e = this.foot ? 0.10 : -0.10; if (!this.inside) tracks.print(w.pos.x + Math.cos(h) * e, w.pos.z + Math.sin(h) * e, h); sound.step(w.speed > 2.4, this.inside); } }
    }
    this.d.base.lift.update(dt); if (this.trip) this.rideStep(dt);
    this.skiers.on = this.storm < 0.3 && this.crowd; this.skiers.update(dt, this.pos, this.d.chase.cam, this.free || this.mode === 'ski' || this.mode === 'drive' ? [this.pos, ...(this.patient.on ? [this.patient.pos] : [])] : this.patient.on ? [this.patient.pos] : [], tracks);
    this.radioT = Math.max(0, this.radioT - dt);
    this.heli.advance(dt);
    this.bounds();
    this.doAction(dt);
    this.tow(dt);
    // ---- guion y avisos
    if (this.script) { if (!this.travel) this.script.next(); }
    else if (!this.free && !this.mission && this.bag && !hud.open && !this.travel) {
      if (!this.ringing && (this.callT -= dt) < 0) { this.ringing = true; this.answered = false; hud.ring(true); this.goal('Contesta a la radio'); this.ringT = 0; }
      if (this.ringing && this.answered) { this.ringing = false; hud.ring(false); this.begin(MISSIONS.find((q) => !this.done[q.id]) ?? MISSIONS[(this.jobs + this.shifts * 3) % MISSIONS.length]); }
    }
    if (!this.free) this.workday();
    if (this.ringing && (this.ringT -= dt) <= 0) { this.ringT = 2.4; sound.tone('ring'); }
    if (this.mission && this.script) this.time += dt;
    if (this.free) {
      const f = this.free; if (!f.on && phys.speed > 0.6) f.on = true; if (f.on) f.t += dt; f.top = Math.max(f.top, phys.speed);
      if (phys.pos.z < FINISH_Z) this.onFinish?.();
    }
    if (this.sig) this.beacon(dt);
    // ---- compañeros
    const mv = this.crew[0]; mv.look = 0;
  }
  /** falso solo en pruebas */ crowd = true;
  // ---- jornada
  private jobs = 0; private shifts = 0; private told = 0; private swept = false; private drops = 0;
  private newDay() { this.jobs = this.drops = 0; this.told = 0; this.swept = false; }
  /** Horario: apertura a las 9:00, cierre al público a las 16:45, barrido y vuelta a la base. */
  private workday() {
    const h = this.d.day.hour; this.skiers.open = h >= 9 && h < 16.75;
    const at = (n: number, t: number, ...l: string[]) => { if (this.told === n && h >= t) { this.told = n + 1; if (this.bag && h < t + 0.6) this.say('Central', ...l); return true; } return false; };
    at(0, 8.75, 'Buenos días, patrulla. Pista azul pisada y abierta. Variante del bosque abierta, con hielo en las palas.', 'La telecabina abre al público a las nueve.');
    at(1, 9, 'Son las nueve. Telecabina abierta al público.');
    at(2, 13, 'Parte de mediodía: viento flojo en cotas altas, sin cambios en las pistas.');
    at(3, 16.5, 'En quince minutos cerramos la telecabina al público.');
    if (this.told === 4 && h >= 16.75 && !this.mission && !this.script && this.bag && !this.d.hud.open && !this.travel) { this.told = 5; this.ringing = false; this.d.hud.ring(false); this.script = this.sweep(); }
  }
  /** Último barrido: bajar la pista entera comprobando que no queda nadie. */
  private *sweep(): Script {
    this.say('Central', 'Telecabina cerrada al público. Haz el último barrido: baja la azul entera y confirma cada tramo.'); const names = ['tramo alto', 'tramo medio', 'pala del bosque', 'tramo bajo'];
    for (const [i, z] of [-150, -450, -760, -1060].entries()) {
      const x = pisteAt(z)[0]; this.goal(`Último barrido: ${names[i]}`, { x, z, label: 'Barrido' });
      while (this.dist(x, z) > 26) yield;
      this.d.sound.tone('ok'); this.d.hud.note(`${names[i].charAt(0).toUpperCase()}${names[i].slice(1)} despejado`);
    }
    this.swept = true; this.say('Central', 'Recibido, pista despejada. La telecabina sigue en marcha para el personal: vuelve a la base.');
    this.goal('Vuelve a la base y termina la jornada', { ...this.spot('rest'), label: 'Base' }); this.script = null;
  }
  private endDay() {
    this.d.input.release(); const n = this.jobs;
    this.d.hud.sheet('Fin de la jornada', `${this.d.day.clock}. ${this.swept ? 'Pista barrida y cerrada.' : 'El último barrido lo ha hecho otra patrulla.'}`, [{ label: 'Empezar el día siguiente', run: () => this.go(() => { this.shifts++; this.newDay(); this.d.day.hour = 8.7; this.park(); this.walk.place(HOME.x, HOME.z, HOME.h); this.set('walk'); this.d.chase.snapWalk(this.walk); this.d.tracks.clear(); this.bag = false; this.d.model.setBag(false); this.callT = 25; this.goal('Entra en la base y equípate en tu taquilla'); }) }, { label: 'Seguir de guardia', run: () => {} }], { stats: [['Avisos resueltos', String(n)], ['Caídas', String(this.drops)], ['Turno', String(this.shifts + 1)]] });
  }
  private hurt(n: number) { if (this.calm !== null && this.sled.loaded && this.sled.by) this.calm = Math.max(0, this.calm - n); }
  private beacon(dt: number) {
    const m = this.mission!, d = this.dist(m.x, m.z); this.sig = clamp(1 - (d - 10) / 190, 0.02, 1);
    if ((this.sigT -= dt) <= 0) { this.sigT = lerp(1.7, 0.16, Math.pow(this.sig, 1.4)); this.d.sound.tone('beep', this.sig); }
  }
  private bounds() {
    if (this.mode === 'fly' || this.mode === 'ride') return;
    const p = this.pos;
    if (p.x > AREA.x0 + 12 && p.x < -AREA.x0 - 12 && p.z > AREA.z0 + 14 && p.z < 90) return;
    if (this.mode === 'ski') { const z = clamp(p.z, FINISH_Z, 10), k = pisteAt(z); this.d.hud.note('Fuera de la zona de patrulla', 2.6); this.d.phys.reset(k[0], z); this.d.chase.snap(this.d.phys); if (this.sled.by === 'ski') this.sled.place(k[0], z + 2.3, 0), (this.sled.by = 'ski'); }
    else { p.x = clamp(p.x, AREA.x0 + 12, -AREA.x0 - 12); p.z = clamp(p.z, AREA.z0 + 14, 90); }
  }
  private tow(dt: number) {
    const s = this.sled, { rig, tracks, phys } = this.d, moving = this.speed > 0.3;
    if (s.by === 'ski' && this.mode === 'ski') {
      const f = [Math.sin(phys.heading), -Math.cos(phys.heading)]; s.pull(phys.pos.x - f[0] * 0.30, phys.pos.z - f[1] * 0.30); rig.tow = s.grips;
    } else { rig.tow = null; if (s.by === 'moto') { const m = this.moto; s.pull(m.pos.x - Math.sin(m.heading) * 1.56, m.pos.z + Math.cos(m.heading) * 1.56); } }
    s.update(dt);
    if (s.by && moving) { const h = s.heading; tracks.trail('sled', s.pos.x, s.pos.z, Math.sin(h), -Math.cos(h), 0.30, 0.5); } else if (!s.by) tracks.cut('sled');
    if (this.sled.loaded) {
      const p = this.patient; p.act = 'lie'; p.heading = s.heading; p.tilt = this.tiltQ(s);
      p.pos.copy(this.v.set(0, 0.10, -0.02).applyMatrix4(s.root.matrixWorld));
    }
  }
  private q = new THREE.Quaternion();
  /** Orientación de la camilla sin el rumbo, que ya lo pone la figura. */
  private tiltQ(s: Sled) { return this.q.copy(s.root.quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), s.heading)); }
  private syncMoto(dt: number) {
    const m = this.moto, s = Math.sin(m.heading), c = -Math.cos(m.heading), w = this.d.world, h = (f: number, r: number) => w.height(m.pos.x + s * f - c * r, m.pos.z + c * f + s * r);
    const pt = Math.atan((h(1.1, 0) - h(-0.9, 0)) / 2.0), rl = Math.atan((h(0, 0.5) - h(0, -0.5)) / 1.0);
    this.mp = damp(this.mp, pt, 12, dt); this.mr = damp(this.mr, rl - m.lean * 0.22, 10, dt);
    const r = this.motoRoot; r.position.set(m.pos.x, (h(1.1, 0) + h(-0.9, 0)) / 2 - 0.02 + (m.gas > 0.02 ? Math.sin(this.day * 71) * 0.003 : 0), m.pos.z); r.rotation.set(this.mp, -m.heading, this.mr, 'YXZ'); r.updateMatrixWorld();
  }
  private mp = 0; private mr = 0; private wk = { pos: new THREE.Vector3(), heading: 0, speed: 0, act: 'sit' as Act, look: 0, hands: null as [THREE.Vector3, THREE.Vector3] | null, tilt: null as THREE.Quaternion | null };
  private hands: [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(), new THREE.Vector3()]; private mq = new THREE.Quaternion();

  // ---------------------------------------------------------------- presentación
  present(dt: number, camera = true) {
    const { rig, phys, chase, tracks, spray, sound, hud, input, model } = this.d, cam = chase.cam;
    model.setBag(this.bag || !!this.free);
    this.storm = damp(this.storm, this.stormTo, 0.35, dt); if (Math.abs(this.storm - this.stormTo) < 0.002) this.storm = this.stormTo;
    this.weather(dt);
    this.syncMoto(dt);
    if (this.mode === 'ski') { rig.update(dt, phys); tracks.update(phys, rig); }
    else if (this.mode === 'drive') {
      const r = this.motoRoot, w = this.wk, st = this.moto.steer;
      w.pos.set(this.moto.lean * 0.10, 0.02, 0.22).applyMatrix4(r.matrixWorld); w.heading = this.moto.heading; w.look = st * 0.4;
      w.tilt = this.mq.copy(r.quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.moto.heading));
      for (const i of [0, 1]) this.hands[i].set(i ? 0.33 : -0.33, 1.02, 0.05 + st * (i ? 0.05 : -0.05)).applyMatrix4(r.matrixWorld); w.hands = this.hands; rig.walk(dt, w);
      const m = this.moto; if (m.speed > 0.4) { const s = Math.sin(m.heading), c = -Math.cos(m.heading); tracks.trail('moto', m.pos.x - s * 0.5, m.pos.z - c * 0.5, s, c, 0.27, 0.8); for (const e of [-1, 1]) tracks.trail('skid' + e, m.pos.x + s * 0.9 - c * 0.53 * e, m.pos.z + c * 0.9 + s * 0.53 * e, s, c, 0.10, 0.5, 0.5);
        if (Math.random() < dt * m.speed * 4 * (0.4 + m.gas)) { const x = m.pos.x - s * 1.3, z = m.pos.z - c * 1.3; spray.puff(x + (Math.random() - 0.5) * 0.4, this.d.world.height(x, z) + 0.1, z, -s * 2 + m.vel.x * 0.4, 1 + Math.random() * 1.8 * (1.4 - m.groom), -c * 2 + m.vel.z * 0.4, 0.14 + Math.random() * 0.2, 0.7, 0.4); } }
    } else if (this.mode === 'walk' || this.mode === 'ride') rig.walk(dt, this.walk);
    model.root.visible = this.mode !== 'fly' && this.trip?.phase !== 'viaje';
    spray.update(dt, this.mode === 'ski' ? phys : this.still, rig);
    const me = this.pos;
    if (camera) {
      const lock = hud.open; if (!lock) chase.drag(input.dx, input.dy, this.mode === 'walk' || this.mode === 'fly' || this.mode === 'ride'); input.dx = input.dy = 0;
      if (this.mode === 'walk') chase.walk(dt, this.walk, this.inside, this.busy === 'work' || this.busy === 'kneel' ? 1 : this.walk.low * 0.55);
      else if (this.mode === 'ride' && this.trip!.phase === 'viaje') { const c = this.d.base.lift.cabs[this.trip!.cab], q = this.walk.pos; chase.cabin(dt, q.x, q.y + 1.38, q.z, c.yaw); }
      else if (this.mode === 'ride') chase.walk(dt, this.walk, true, 0);
      else if (this.mode === 'fly') chase.heli(dt, this.heli);
      else { chase.extra = damp(chase.extra, this.mode === 'drive' ? 1.5 : this.sled.by === 'ski' ? 1.5 : 0, 2, dt); chase.update(dt, this.mode === 'ski' ? phys : this.moto); }
    }
    for (const p of this.crew) p.update(dt, cam, me); for (const p of this.folk) p.update(dt, cam, me);
    this.patient.update(dt, cam, me); this.friend.update(dt, cam, me);
    this.skiers.draw(dt, cam, tracks);
    this.heli.update(dt, spray, cam);
    this.motoRoot.visible = true;
    sound.update({ mode: this.mode === 'fly' || this.mode === 'ride' ? 'walk' : this.mode, speed: this.mode === 'fly' ? this.speed * 0.4 : this.speed, groom: this.mode === 'ski' ? phys.groom : 1, steer: phys.steer, skid: phys.skid, landed: phys.landed, crashed: phys.crashed, inside: this.inside, gas: this.moto.gas, engine: this.mode === 'drive' ? 1 : 0,
      heli: this.heliHeard(cam.position, dt), storm: this.storm, motion: phys.mode === 'ski' });
    phys.landed = phys.crashed = 0;
    this.interface(cam);
  }
  private still = { pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, speed: 0, mode: 'air', landed: 0, crashed: 0, brush: 0 } as any;
  private hd = 0; private heliHeard(eye: THREE.Vector3, dt: number) {
    const h = this.heli, d = h.pos.distanceTo(eye), v = clamp((d - this.hd) / Math.max(dt, 1e-3), -60, 60); this.hd = d;
    return { state: h.state, touch: h.phase === 'contacto', rpm: h.rpm, engine: h.engine, load: h.load, dist: d, away: v };
  }
  private eye = new THREE.Vector3();
  private weather(dt: number) {
    const s = this.storm; G.uStorm.value = s; G.uHaze.value = 1 + s * 5; this.d.day.apply(s);
    const e = this.d.chase.cam.position; if (dt > 0.004) { const q = G.uEyeV.value as THREE.Vector3, k = 1 - Math.exp(-dt * 6); q.x += ((e.x - this.eye.x) / dt - q.x) * k; q.y += ((e.y - this.eye.y) / dt - q.y) * k; q.z += ((e.z - this.eye.z) / dt - q.z) * k; if (q.length() > 45) q.set(0, 0, 0); } this.eye.copy(e);
    G.uWind.value.x += dt * s * 9; G.uWind.value.y += dt * s * 1.6; G.uWind.value.z += dt * s * 4;
  }
  private interface(cam: THREE.PerspectiveCamera) {
    const { hud } = this.d, t = this.target;
    hud.clock(this.free ? mmss(this.free.t) : this.mission ? mmss(this.time) : this.d.day.clock);
    if (this.mode !== 'walk') hud.speed(this.speed);
    hud.patient(this.sled.loaded ? this.calm : null, this.calm !== null && this.calm <= 0);
    hud.swap(this.free || this.travel || this.mode === 'fly' || this.mode === 'ride' ? null : this.mode === 'walk' ? (this.inside ? null : 'Esquís') : this.speed < 2.4 ? (this.mode === 'ski' ? 'A pie' : 'Bajar') : null);
    if (!t) { hud.dist(this.free && this.best ? `Mejor ${mmss(this.best)}` : ''); hud.marker(0, 0, null); return; }
    const d = this.dist(t.x, t.z);
    hud.dist(this.sig ? `Señal ${this.sig > 0.8 ? 'muy fuerte' : this.sig > 0.55 ? 'fuerte' : this.sig > 0.28 ? 'media' : 'débil'}` : d < 6 ? '' : `${Math.round(d / 5) * 5} m`);
    if (t.r && d < t.r || (d < 3 && this.mode === 'walk')) { hud.marker(0, 0, null); return; }
    const y = t.y ?? this.d.world.height(t.x, t.z) + (d > 40 ? 3.2 : 2.3), v = this.v.set(t.x, y, t.z).applyMatrix4(cam.matrixWorldInverse), W = innerWidth, H = innerHeight, behind = v.z > -0.2;
    const f = 1 / Math.tan(cam.fov * Math.PI / 360); let sx = v.x * f / cam.aspect / Math.max(0.2, Math.abs(v.z)), sy = v.y * f / Math.max(0.2, Math.abs(v.z));
    const mx = 1 - 64 / W, top = 1 - 2 * Math.min(210, H * 0.30) / H, bot = -0.30; let edge = 0;
    if (behind || Math.abs(sx) > mx || sy > top || sy < bot) {
      if (behind || Math.abs(sx) > mx) { const sd = behind ? Math.sign(v.x || 1) : Math.sign(sx); sx = sd * mx; edge = sd * Math.PI / 2; sy = clamp(behind ? 0 : sy, bot, top * 0.6); } else sy = clamp(sy, bot, top);
    }
    hud.marker((sx * 0.5 + 0.5) * W, (0.5 - sy * 0.5) * H, d < 1000 ? `${t.label === 'Zona de búsqueda' ? 'Zona' : ''} ${Math.round(d)} m`.trim() : `${(d / 1000).toFixed(1).replace('.', ',')} km`, edge);
  }
  /** Objetos que proyectan sombra fina además del jugador. */
  casters() {
    const p = this.pos, o: THREE.Object3D[] = [this.d.model.root], n = (q: { x: number; z: number }) => Math.hypot(q.x - p.x, q.z - p.z) < 6;
    if (n(this.sled.pos)) o.push(this.sled.root); if (n(this.moto.pos)) o.push(this.motoRoot);
    for (const q of [this.patient, this.friend, ...this.crew, ...this.folk, ...this.skiers.list]) if (q.fig.root.visible && n(q.pos)) o.push(q.fig.root);
    return o;
  }
}
