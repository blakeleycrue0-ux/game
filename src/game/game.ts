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
import { skisGeometry } from '../world/gear';
import { snowmobileGeometry } from '../world/vehicles';
import type { Craft } from '../world/smurd';
import { VAN, type Van } from '../world/van';
import { Heli, HELI_TEXT } from './heli';
import { Ambulance } from './ambulance';
import { Handover, type Bay } from './handover';
import { KIT, MISSIONS, roam, type Kit, type Mission } from './missions';
import { CLOTHES, CREW, Person } from './people';
import { Visitors } from './visitors';
import type { Day } from '../world/day';
import { inHall, local } from '../world/lift';
import { Sled } from './sled';

type Mode = 'walk' | 'ski' | 'drive' | 'fly' | 'ride';
interface Action { x: number; z: number; r: number; label: string; run(): void; hold?: number; act?: Act; modes?: Mode[]; prio?: number; face?: boolean }
type Script = Generator<void, void, void>;
export interface Deps { world: World; scene: THREE.Scene; input: Input; sound: Sound; hud: Hud; chase: ChaseCamera; phys: SkierPhysics; rig: Rig; model: Figure; tracks: Tracks; spray: Spray; base: ReturnType<typeof buildBase>; craft: Craft; van: Van; /** visitantes simulados */ people: number; day: Day }

const DOORSTEP = { x: 44.4, z: AID.z }; // camilla ante las puertas del puesto médico
const PICKUP = { x: 13.6, z: -1289 }; // detrás de la ambulancia
const HOME = { x: -35.5, z: 40, h: -Math.PI / 2 };
const MOTO0 = { x: -49.4, z: 51.6, h: Math.PI / 2 }, SLED0 = { x: -41.6, z: 44.6, h: Math.PI / 2 };

export class Game {
  /** segundos de juego por segundo real; se cambia en el menú */ pace = 24;
  mode: Mode = 'walk';
  readonly walk: Walk; readonly moto: Moto; readonly sled: Sled; readonly heli: Heli; readonly skiers: Visitors;
  readonly motoRoot = new THREE.Group();
  /** gente fija de la base y del valle */
  private crew: Person[] = []; private patient: Person; private friend: Person; private folk: Person[];
  /** accidentados y acompañantes por parejas: los del aviso anterior siguen en su sitio hasta que nadie los ve */
  private hurtP: Person[]; private pals: Person[]; private turnP = 0;
  readonly van: Ambulance; /** equipos que recogen al paciente: ambulancia, puesto médico y helicóptero */ readonly amb: Handover; readonly clinic: Handover; readonly air: Handover; private mate: Person;
  private rope: THREE.Mesh; private flags: THREE.Mesh[] = [];
  private dt = 0; private cur: Action | null = null; private held = 0; private armed = true; busy: Act | null = null;
  bag = false; /** usos de material que quedan en la mochila */ kit = 0; helmets = 0; coffee = 0;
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
    { const g = skisGeometry(0xd9d7d1); this.kitSkis = new THREE.Mesh(g, base.mat); this.packed = new THREE.Mesh(g, base.mat); this.kitSkis.visible = this.packed.visible = false; scene.add(this.kitSkis); this.packed.scale.set(1.05, 1, 0.92); this.packed.position.set(0, 0.04, 0.245); this.packed.rotation.set(Math.PI / 2, 0, 0); d.model.bones.chest.add(this.packed); }
    this.motoRoot.add(new THREE.Mesh(snowmobileGeometry(), base.mat));
    this.skiers = new Visitors(scene, w, d.phys, base.lift, d.people, base.mat);
    const P = (o = CREW) => new Person(scene, w, o);
    // operadora de radio, mecánico, dos sanitarios en el valle y personal de telecabina
    const op = (st: number) => { const q = local(st, 4.9, 3.4); return P().place(q.x, q.z, st ? Math.PI * 0.62 : -Math.PI * 0.38); };
    this.crew = [P().place(-53.35, 41.0, -Math.PI / 2), P().place(-51.6, 50.6, Math.PI * 0.62, 'work'), P().place(47.0, AID.z - 1.7, -Math.PI / 2), P().place(47.2, AID.z + 1.9, -Math.PI / 2), op(0), op(1)];
    this.hurtP = [P(CLOTHES[0]), P(CLOTHES[3])]; this.pals = [P(CLOTHES[5]), P(CLOTHES[1])]; this.patient = this.hurtP[0]; this.friend = this.pals[0];
    const med = [P(), P(), P(), P()]; this.mate = P(); this.folk = [...this.hurtP, ...this.pals, ...med, this.mate]; for (const q of this.folk) q.on = false;
    this.van = new Ambulance(scene, w, d.van); this.amb = new Handover(scene, w, base.mat, med[0], med[1]); this.air = new Handover(scene, w, base.mat, med[2], med[3], true); this.clinic = new Handover(scene, w, base.mat, this.crew[2], this.crew[3]);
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
    this.d.chase.up = 0; if (instant) this.heli.reset(); else this.heli.recall(); this.heli.doors.fill(0); for (const q of [...this.hurtP, ...this.pals, this.mate]) { q.on = false; q.tilt = null; }
    this.van.reset(); this.amb.hide(); this.air.hide(); this.clinic.arrive(this.clinicBay(), true); this.staged = null; this.vanWant = false; this.rope.visible = false; this.flags.forEach((f) => (f.visible = false));
    this.d.base.lift.resume(); this.kit = 0; this.d.phys.tow = 0; this.d.rig.tow = null;
  }
  get pos() { return this.mode === 'ski' ? this.d.phys.pos : this.mode === 'drive' ? this.moto.pos : this.mode === 'fly' ? this.heli.pos : this.walk.pos; }
  get heading() { return this.mode === 'ski' ? this.d.phys.heading : this.mode === 'drive' ? this.moto.heading : this.mode === 'fly' ? this.heli.heading : this.walk.heading; }
  get speed() { return this.mode === 'ski' ? this.d.phys.speed : this.mode === 'drive' ? this.moto.speed : this.mode === 'fly' ? this.heli.speed : this.mode === 'ride' ? 0 : this.walk.speed; }
  get inside() { return this.mode === 'walk' && (inRoom(this.pos.x, this.pos.z) || inGarage(this.pos.x, this.pos.z)); }

  get indoors() { return this.inside || inHall(this.pos.x, this.pos.z) >= 0; }
  private set(m: Mode) {
    if (m !== 'ride') { this.trip = null; this.skiers.taken = -1; this.d.base.lift.rate = 1; this.hurry = false; }
    this.prep = null; this.mode = m; this.d.hud.mode(m); this.d.rig.poles = m === 'ski'; this.held = 0; this.busy = null; this.armed = false;
    if (m !== 'ski') { this.d.tracks.cut('sled'); this.d.rig.tow = null; this.d.phys.tow = 0; }
  }
  startShift() {
    this.free = null; this.mission = null; this.script = null; this.calm = null; this.target = null; this.stormTo = this.storm = 0; this.time = 0; this.callT = 7; this.d.day.hour = 8.7; this.newDay();
    this.park(true); this.d.tracks.clear(); this.d.spray.clear(); this.d.hud.hush();
    this.walk.place(HOME.x, HOME.z, HOME.h); this.set('walk'); this.d.chase.snapWalk(this.walk); this.ringing = false; this.d.hud.ring(false);
    this.d.hud.goal(this.bag ? 'De patrulla. Esquía o espera un aviso' : 'Entra en la base y equípate en tu taquilla');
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
  /** Ponerse o quitarse los esquís lleva un momento: se agacha y los coloca en la nieve. */
  private prep: { t: number; on: boolean } | null = null; private kitSkis: THREE.Mesh; private packed: THREE.Mesh;
  swap() {
    if (this.prep || this.travel || this.d.hud.open || this.busy || this.mode === 'fly' || this.mode === 'ride') return;
    if (this.mode === 'walk') { if (this.inside) this.d.hud.note('Los esquís se ponen fuera'); else this.prep = { t: 0, on: true }; }
    else if (this.mode === 'ski') { if (this.d.phys.speed > 2.4) this.d.hud.note('Frena antes de quitártelos'); else if (this.d.phys.mode === 'ski') { this.skisOff(); this.prep = { t: 0, on: false }; } }
    else this.dismount();
  }
  /** Junto a la puerta corredera derecha. */
  private doorway(out = 1.75, e = 1) { const h = this.heli, s = Math.sin(h.heading), c = -Math.cos(h.heading); return { x: h.pos.x - c * out * e + s * 0.75, z: h.pos.z + s * out * e + c * 0.75 }; }
  /** Lado del helicóptero en el que está el jugador: 1 derecho, -1 izquierdo. */
  private hside() { const h = this.heli; return (this.pos.x - h.pos.x) * Math.cos(h.heading) + (this.pos.z - h.pos.z) * Math.sin(h.heading) >= 0 ? 1 : -1; }
  private board() { this.set('fly'); this.heli.doors.fill(0); this.d.chase.snapHeli(this.heli); }
  private alight() { const q = this.doorway(); this.walk.place(q.x, q.z, this.heli.heading + Math.PI / 2); this.d.chase.snapWalk(this.walk, this.heli.heading + 0.35); this.set('walk'); }
  /** Directo al helipuerto con el equipo puesto y el aviso de vuelo en marcha. */
  startFlight() {
    this.startShift(); this.bag = true; this.begin(MISSIONS.find((m) => m.evac === 'vuelo')!); this.kit = 3;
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
  // ---------------------------------------------------------------- radio
  /** Botón de radio: contesta, elige la respuesta marcada o abre las opciones que tienen sentido ahora. */
  radio() {
    const { hud } = this.d; if (this.free || hud.open) return;
    if (hud.asking) { hud.pick(); return; }
    this.radioT = 2.2;
    if (this.ringing) { this.answered = true; return; }
    if (!this.bag) { this.say('Central', 'Primero equípate, patrulla. Tu taquilla es la 4, la roja.'); return; }
    this.menu();
  }
  /** Lo que dices tú: se transmite y se ve. */
  private tell(t: string) { this.radioT = 2.6; this.d.hud.say('Tú', t, true); }
  private menu() {
    const m = this.mission, near = m && this.dist(m.x, m.z) < 14, o: { label: string; sub?: string; run(): void }[] = [];
    if (!m) {
      o.push({ label: 'Pedir un aviso', run: () => { this.tell('Central, estoy disponible.'); this.callT = 2.5; } }, { label: 'Ver los avisos pendientes', run: () => this.offers() }, { label: 'Estado de la estación', run: () => { this.tell('Central, ¿cómo va la estación?'); this.say('Central', `Son las ${this.d.day.clock}. ${this.skiers.open ? 'Telecabina abierta al público' : 'Telecabina cerrada al público, en marcha para el personal'}. ${this.storm > 0.2 ? 'Ventisca en cotas altas.' : 'Sin cambios en las pistas.'}`); } });
      if (this.kit < 3) o.push({ label: 'Pedir material', run: () => { this.tell('Central, voy justo de material.'); if (this.dist(BASE.x, BASE.z) < 120) this.say('Central', 'Lo tienes en el almacén de la base.'); else { this.kit = 3; this.say('Patrulla dos', 'Te he dejado una bolsa completa en la próxima camilla.'); } } });
    } else {
      o.push({ label: 'Repetir la situación', run: () => { this.tell('Central, repite la situación.'); this.repeat(); } });
      if (this.calm !== null) o.push({ label: 'Estado del paciente', run: () => { const c = this.calm ?? 80; this.tell(c > 70 ? 'Paciente consciente y estable.' : c > 35 ? 'Paciente consciente, molesto por el traslado.' : 'El paciente empeora.'); this.say('Central', c > 70 ? 'Recibido. Avisamos al equipo médico.' : 'Recibido. Baja el ritmo y vigílalo.'); } });
      if (m.evac !== 'cuerda' && m.evac !== 'vuelo' && !this.sled.by && !this.sled.loaded && Math.hypot(this.sled.pos.x - m.x, this.sled.pos.z - m.z) > 60) o.push({ label: 'Pedir apoyo con la camilla', run: () => { this.tell('Central, necesito una camilla en el punto.'); this.support(m); } });
      if (near && this.calm !== null && m.evac === 'camilla' && !this.vanWant) o.push({ label: 'Pedir ambulancia en el valle', run: () => this.wantVan() });
      if (near && m.evac !== 'heli' && m.evac !== 'vuelo') o.push({ label: 'Pedir helicóptero', run: () => { this.tell('Central, ¿puede venir el helicóptero?'); this.say('Central', 'Negativo: la camilla llega antes y el paciente lo permite. Lo dejamos libre para algo grave.'); } });
      if (!this.sled.loaded && this.mode !== 'fly' && !this.air.busy && !this.amb.busy) o.push({ label: 'Ceder el aviso a otra patrulla', run: () => { this.tell('Central, no puedo seguir con este aviso.'); this.drop(); } });
    }
    this.d.hud.ask('Central', m ? 'Adelante, patrulla.' : 'Aquí Central. Dime.', o, { sec: 14 });
  }
  private repeat() { const t = this.target; this.say('Central', t ? `Recuerda: ${this.goalText.charAt(0).toLowerCase()}${this.goalText.slice(1)}.` : this.goalText); }
  /** Deja el aviso: lo cubre otra patrulla y tú sigues donde estás. */
  private drop() { const b = this.d.base.lift; b.resume(); this.rope.visible = false; this.d.chase.up = 0; this.flags.forEach((f) => (f.visible = false)); this.say('Central', 'Recibido. Lo cubre patrulla dos. Sigue atento a la radio.'); this.heli.recall(); this.clear(); this.callT = 60; }
  private clear() { this.mission = null; this.script = null; this.stepActs = []; this.target = null; this.calm = null; this.stormTo = 0; this.sig = 0; this.staged = null; this.ringing = false; this.d.hud.ring(false); this.goal(this.bag ? 'De patrulla. Esquía o espera un aviso' : 'Equípate en tu taquilla'); }
  /** Por qué no se puede acudir desde aquí, o null. */
  private blocked(m: Mission) {
    if (m.moto && this.mode !== 'drive' && this.dist(BASE.x, BASE.z) > 140) return 'hace falta la moto, en la base';
    if (m.evac === 'cuerda' && this.pos.z < m.z - 30) return 'está por encima y la telecabina no funciona';
    return null;
  }
  offers() {
    const next = MISSIONS.find((m) => !this.done[m.id] && !this.blocked(m));
    this.d.hud.sheet('Avisos', next ? 'Elige a cuál acudes.' : 'Puedes repetir cualquier aviso.', [...MISSIONS].sort((a, b) => (a === next ? -1 : b === next ? 1 : 0)).map((m) => { const no = this.blocked(m); return { label: m.title, sub: `Prioridad ${m.prio}. ${m.place}${no ? `. Ahora no: ${no}` : this.done[m.id] ? ` · resuelto en ${mmss(this.done[m.id])}` : ' · pendiente'}`, off: !!no, run: () => { this.tell(`Central, voy al aviso: ${m.title.toLowerCase()}.`); this.begin(m); } }; }));
  }
  private skip: string[] = []; private rounds = 0;
  /** Siguiente aviso: primero los de la temporada que se pueden atender desde aquí; si no hay, uno cercano. */
  private choose() { const free = MISSIONS.filter((q) => !this.done[q.id] && !this.skip.includes(q.id) && !this.blocked(q) && this.dist(q.x, q.z) > 130 && (this.dist(BASE.x, BASE.z) < 140 || q.z < this.pos.z - 60 || q.evac === 'vuelo')); return free[0] ?? roam(this.pos, this.rounds++); }
  private incoming(m: Mission) {
    const { hud } = this.d; hud.ask('Central', m.call.join(' '), [
      { label: 'Recibido, voy para allá', run: () => { this.tell('Recibido, Central. Voy para allá.'); this.begin(m); } },
      { label: 'Ahora no puedo', run: () => { this.tell('Central, ahora no puedo. Que vaya otra patrulla.'); this.say('Central', 'Entendido. Te aviso con el próximo.'); this.skip = [...this.skip.slice(-2), m.id]; this.callT = 50; this.goal('De patrulla. Esquía o espera un aviso'); } }], { sec: 40, end: () => { this.callT = 25; this.goal('De patrulla. Esquía o espera un aviso'); } });
  }
  private wantVan() { this.vanWant = true; this.tell('Central, necesito una ambulancia en el valle, junto al puesto médico.'); this.say('Central', 'Recibido. Ambulancia en camino al punto de recogida del valle.'); this.van.call(); }
  /** Patrulla dos deja la camilla junto al accidentado. Solo aparece cuando no se la puede ver llegar de la nada. */
  private support(m: Mission) { this.staged = m; this.say('Patrulla dos', this.kit > 0 ? 'Recibido, subo la camilla. Os espero allí.' : 'Recibido, subo la camilla y material de repuesto.'); }
  private staged: Mission | null = null; private vanWant = false;
  private seen(x: number, z: number, far = 190) { const c = this.d.chase.cam, dx = x - c.position.x, dz = z - c.position.z, d = Math.hypot(dx, dz); if (d < 14) return true; if (d > far) return false; c.getWorldDirection(this.v); return (dx * this.v.x + dz * this.v.z) / d > 0.2; }
  private fall(x: number, z: number) { const w = this.d.world; return Math.atan2(-(w.height(x + 2, z) - w.height(x - 2, z)), w.height(x, z + 2) - w.height(x, z - 2)); }
  private stage() {
    const m = this.staged; if (!m || this.sled.by || this.sled.loaded || this.seen(m.x, m.z) || this.seen(this.sled.pos.x, this.sled.pos.z, 60)) return;
    const f = this.fall(m.x, m.z), s = Math.sin(f), c = -Math.cos(f); this.sled.place(m.x - c * 3.4, m.z + s * 3.4, f); this.mate.place(m.x - c * 4.6 + s * 0.6, m.z + s * 4.6 + c * 0.6, f - Math.PI / 2); if (this.kit < 1) this.kit = 1; this.staged = null;
  }
  /** Recoge lo que ya no hace falta, pero nunca a la vista del jugador. */
  private tidy() {
    const m = this.mission, gone = (q: Person) => { if (q.on && !this.seen(q.pos.x, q.pos.z)) { q.on = false; q.tilt = null; } };
    for (const q of [...this.hurtP, ...this.pals]) if (q !== this.patient && q !== this.friend || !m) if (!(this.amb.patient === q && this.van.here) && !(this.air.patient === q && this.air.root.visible) && !(this.clinic.patient === q && this.clinic.busy)) gone(q);
    if (!m) { gone(this.mate); const s = this.sled; if (!s.by && !s.loaded && Math.hypot(s.pos.x - SLED0.x, s.pos.z - SLED0.z) > 4 && !this.seen(s.pos.x, s.pos.z, 120) && !this.seen(SLED0.x, SLED0.z, 90)) s.place(SLED0.x, SLED0.z, SLED0.h);
      const o = this.moto; if (this.mode !== 'drive' && Math.hypot(o.pos.x - MOTO0.x, o.pos.z - MOTO0.z) > 4 && !this.seen(o.pos.x, o.pos.z, 120) && !this.seen(MOTO0.x, MOTO0.z, 90)) o.place(MOTO0.x, MOTO0.z, MOTO0.h);
      if (this.flags[0].visible && !this.seen(this.flags[0].position.x, this.flags[0].position.z)) this.flags.forEach((f) => (f.visible = false)); }
  }
  begin(m: Mission) {
    if (this.mission) this.clear(); this.d.hud.drop(); this.turnP ^= 1; this.patient = this.hurtP[this.turnP]; this.friend = this.pals[this.turnP]; this.mate.on = this.mate.on && this.seen(this.mate.pos.x, this.mate.pos.z);
    for (const h of [this.amb, this.air, this.clinic]) if (h.patient === this.patient) h.patient = null; this.sled.load(false);
    this.mission = m; this.time = 0; this.falls = this.wrong = this.lost = 0; this.topSpeed = 0; this.calm = null; this.vanWant = false; this.ringing = false; this.d.hud.ring(false);
    this.script = this.rescue(m);
  }
  // ---- por dónde entra y sale cada equipo
  private clinicBay(): Bay { const k = this.d.base.clinic, x = AID.x + 3 - 1 - 0.25; return { x, z: AID.z, dx: -1, dz: 0, deck: 0.05, deep: 2.9, wait: 3.0, door: (v) => { k.want = v; }, gap: () => k.open }; }
  private vanBay(): Bay { const r = this.van.rear; return { ...r, deck: VAN.deck - VAN.sit, aisle: true, deep: 2.0, wait: 3.1, door: (v) => { this.van.open = v; }, gap: () => Math.min(...this.van.van.doors), root: this.van.van.root }; }
  /** Por la corredera del lado donde espera el paciente. */
  private airBay(to: { x: number; z: number }): Bay { const h = this.heli, s = Math.sin(h.heading), c = -Math.cos(h.heading), e = (to.x - h.pos.x) * -c + (to.z - h.pos.z) * s >= 0 ? 1 : -1, k = e > 0 ? 1 : 3; return { x: h.pos.x - c * 0.95 * e + s * 0.75, z: h.pos.z + s * 0.95 * e + c * 0.75, dx: -c * e, dz: s * e, deck: 0.62, deep: -2.3, wait: 4.6, door: (v) => { h.doors[k] = v; }, gap: () => h.craft.doors[k], root: h.root, slide: true }; }
  private vm = new THREE.Matrix4(); private hm = new THREE.Matrix4();
  /** Ambulancia, tripulación y puesto médico: avanzan solos, haya o no un aviso delante. */
  private crews(dt: number) {
    const { van, amb, air, clinic, heli } = this; this.vm.copy(van.van.root.matrixWorld); van.advance(dt, this.d.tracks); van.solid();
    if (van.parked && amb.state === 'dentro' && this.mission && this.vanWant) { amb.arrive(this.vanBay()); this.say('Ambulancia', 'Ambulancia en el punto de recogida. Preparamos la camilla.'); }
    { const k = this.d.base.clinic; k.open += clamp(k.want - k.open, -0.9 * dt, 0.9 * dt); }
    amb.update(dt); air.update(dt); clinic.update(dt);
    if (amb.done) { if (van.parked) { van.open = 0; if (van.van.doors[0] < 0.03) van.depart(); } else if (van.here) amb.carry(van.van.root.matrixWorld, this.vm); else { if (amb.patient) { amb.patient.on = false; amb.patient = null; } amb.hide(); } }
    this.heliAt.copy(this.hm); this.hm.makeRotationFromEuler(this.he.set(heli.nose, -heli.heading, heli.bank, 'YXZ')).setPosition(heli.pos); if (air.done && !heli.onGround) air.carry(this.hm, this.heliAt); if (air.done && (heli.atBase || (heli.away > 0 && heli.landed))) { if (air.patient) { air.patient.on = false; air.patient = null; } air.hide(); }
    if (clinic.done && (this.clinicT += dt) > 9) { this.clinicT = 0; clinic.arrive(this.clinicBay()); }
  }
  private heliAt = new THREE.Matrix4(); private he = new THREE.Euler(); private clinicT = 0;

  // ---------------------------------------------------------------- guion
  private goalText = '';
  /** Pregunta por radio dentro del guion; devuelve qué se ha contestado (-1 si nadie contesta). */
  private *talk(who: string, text: string, opts: string[], sec = 1e9): Generator<void, number, void> { let r = -2; this.d.sound.tone('ring'); this.d.hud.ask(who, text, opts.map((label, i) => ({ label, run: () => { this.tell(label.endsWith('.') ? label : `${label}.`); r = i; } })), { sec, end: () => { r = -1; } }); while (r === -2) { if (!this.d.hud.asking && r === -2) r = -1; yield; } return r; }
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
    const home = () => this.dist(BASE.x, BASE.z) < 140;
    if (this.kit < 1) { if (home()) { const s = this.spot('stock'); this.goal('Coge el material de rescate en el almacén', { ...s, label: 'Material' }); yield* this.wait(() => this.kit > 0); } else { this.kit = 1; this.say('Patrulla dos', 'Te dejo material en el punto.'); } }
    if (this.sled.by) { /* ya la lleva enganchada */ } else if (!m.moto && !home()) this.support(m);
    else if (m.moto) {
      this.goal('Sube a la moto en el garaje', { x: this.moto.pos.x, z: this.moto.pos.z, label: 'Moto' });
      while (this.mode !== 'drive') yield;
      this.goal('Acerca la moto a la camilla y engánchala', { x: this.sled.pos.x, z: this.sled.pos.z, label: 'Camilla' });
      while (this.sled.by !== 'moto') yield;
    } else {
      this.goal('Engancha la camilla y sal esquiando', { x: this.sled.pos.x, z: this.sled.pos.z, label: 'Camilla' });
      while (!this.sled.by && !this.staged && this.dist(m.x, m.z) > 60) yield;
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
      if (m.z > this.pos.z + 90 && this.mode !== 'ride') this.d.hud.note('Está más arriba: la telecabina te sube', 4);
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
      if (pick === m.need) { ok = true; this.kit--; this.calm = Math.min(100, (this.calm ?? 80) + 14); this.d.sound.tone('ok'); if (p.act === 'hurt') p.act = 'lie'; this.say('Accidentado', m.after); }
      else { this.wrong++; this.calm = Math.max(20, (this.calm ?? 80) - 12); this.d.sound.tone('no'); this.d.hud.note(m.wrong, 3); }
    }
    let lz: { x: number; z: number } | null = null;
    if (m.evac === 'ambulancia' || m.evac === 'heli') yield* this.transport(m);
    if (m.evac === 'heli') {
      // ---- zona de aterrizaje: llano despejado cerca
      lz = this.findFlat(m.x, m.z);
      this.say('Central', 'Recibido. El helicóptero despega ya. Marca la zona de aterrizaje con las cuatro balizas.'); this.heli.send(lz.x, lz.z);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * 6.283 + 0.78, x = lz.x + Math.cos(a) * 7.5, z = lz.z + Math.sin(a) * 7.5;
        this.goal(`Marca la zona de aterrizaje (${i} de 4)`, { x, z, label: 'Baliza' });
        yield* this.act({ x, z, r: 2.2, label: 'Clavar baliza', hold: 0.8, act: 'work', run: () => { const b = this.flags[i]; b.position.set(x, w.height(x, z), z); b.rotation.y = a; b.visible = true; } });
      }
      this.goal('Aléjate de las balizas mientras aterriza', { x: m.x, z: m.z });
      while (!this.heli.landed) yield;
      this.air.arrive(this.airBay(m)); this.say('Piloto', 'En tierra. La tripulación baja con la camilla.');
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
    // el destino puede cambiar por el camino si pides una ambulancia
    const team = () => (lz ? this.air : this.vanWant ? this.amb : this.clinic), where = () => { if (lz) { const q = this.airBay(m); return { x: q.x + q.dx * 7, z: q.z + q.dz * 7, label: 'Helicóptero' }; } return this.vanWant ? { ...PICKUP, label: 'Ambulancia' } : { ...DOORSTEP, label: 'Puesto médico' }; };
    let to = where(); const lead = () => { to = where(); this.goal(lz ? 'Lleva la camilla junto al helicóptero' : this.vanWant ? 'Baja con suavidad hasta la ambulancia' : 'Baja con suavidad hasta el puesto médico', to); }; lead();
    this.d.hud.note(lz ? 'Engancha la camilla y acércala' : 'Los golpes y la velocidad le hacen daño', 3.5);
    let to0 = this.vanWant;
    for (;;) {
      if (this.vanWant !== to0) { to0 = this.vanWant; lead(); }
      if (this.calm !== null && this.calm <= 0) {
        this.goal('Para y atiende al paciente', { x: this.sled.pos.x, z: this.sled.pos.z, label: 'Paciente' }); this.lost++;
        while (this.speed > 1.5) yield;
        yield* this.act({ x: this.sled.pos.x, z: this.sled.pos.z, r: 5.5, label: 'Atender al paciente', hold: 2.4, act: 'work', prio: 6, run: () => { this.calm = 45; } });
        lead();
      }
      const s = this.sled.pos;
      // hay que parar donde el equipo pueda llegar con la camilla: por detrás del vehículo, no al otro lado
      const r = this.van.rear, back = team() !== this.amb || !this.van.parked || (s.x - r.x) * r.dx + (s.z - r.z) * r.dz > 1;
      if (Math.hypot(s.x - to.x, s.z - to.z) < 9 && back && this.speed < 1.2) break;
      yield;
    }
    const crew = team(); if (crew === this.amb && !this.van.parked) { this.goal('Espera a la ambulancia', to); this.say('Ambulancia', `Llegamos en ${Math.max(5, Math.round(this.van.left / 9 / 5) * 5)} segundos.`); }
    while (crew.state !== 'espera') yield;
    yield* this.act({ x: this.sled.pos.x, z: this.sled.pos.z, r: 6, label: lz ? 'Entregar a la tripulación' : 'Entregar al equipo médico', hold: 1.2, modes: ['walk', 'ski', 'drive'], act: 'stand', run: () => {} });
    if (this.sled.by === 'ski' && this.mode === 'ski') this.skisOff(); this.sled.by = null;
    yield* this.deliver(crew, () => ({ x: this.sled.pos.x, z: this.sled.pos.z, h: this.sled.heading }), () => this.sled.load(false));
    if (this.kit < 3) { this.kit = 3; this.d.hud.note('El equipo médico te repone el material'); }
    if (lz) { if (m.friend) this.friend.act = 'stand'; this.say('Piloto', 'Paciente a bordo. Despegamos hacia el hospital.'); this.heli.hospital(); this.goal('Aléjate del helicóptero', null); let t = 0; while (t < 9) { t += this.dt; yield; } }
    else if (crew === this.amb) { this.say('Ambulancia', 'Paciente a bordo. Salimos hacia el hospital.'); while (this.van.parked) yield; let t = 0; while (t < 5) { t += this.dt; yield; } }
    yield* this.report(m);
    this.finish(m);
  }
  /** Decidir el transporte por radio. Central explica por qué no si no es el adecuado. */
  private *transport(m: Mission): Script {
    const heli = m.evac === 'heli', opts = ['Necesito una ambulancia en el valle', 'Necesito el helicóptero en el punto', 'Lo bajo yo hasta el puesto médico']; this.goal('Pide por radio el transporte adecuado', { x: m.x, z: m.z });
    for (;;) {
      const r = yield* this.talk('Central', 'Patrulla, ¿cómo está el paciente y qué transporte necesitas?', opts); if (r === (heli ? 1 : 0)) break; if (r < 0) { yield; continue; }
      this.say('Central', heli ? 'Con posible lesión de cuello no conviene bajarlo por la pista. Pide el helicóptero.' : r === 1 ? 'El helicóptero queda reservado para casos graves. Con una pierna inmovilizada, por carretera.' : 'Necesita radiografía en el hospital. Mejor que lo espere una ambulancia abajo.'); while (this.d.hud.talking) yield;
    }
    if (!heli) { this.vanWant = true; this.van.call(); this.say('Central', 'Recibido. Ambulancia en camino. Os espera en el valle, junto al puesto médico.'); }
  }
  /** El equipo recoge al paciente; termina con él dentro y la puerta cerrada. */
  private *deliver(crew: Handover, at: () => { x: number; z: number; h: number }, lift: () => void): Script {
    const p = this.patient; this.goal('Quédate a su lado mientras lo recogen', null); if (crew !== this.air) this.say('Sanitario', 'Hola. Lo pasamos a nuestra camilla y lo vemos dentro.');
    crew.take(p, at(), lift, () => { if (crew === this.clinic) p.on = false; }); while (!crew.done) yield; this.calm = this.calm === null ? null : Math.max(this.calm, 1);
  }
  private *report(m: Mission): Script { const c = this.calm ?? 90; yield* this.talk('Central', 'Patrulla, dame el parte final.', [c > 60 ? 'Paciente entregado, consciente y estable' : 'Paciente entregado. Ha sufrido en el traslado', 'Entregado sin novedad. Sigo de patrulla'], 25); this.say('Central', `Recibido. ${m.title}, cerrado a las ${this.d.day.clock}. Buen trabajo.`); }

  /** Salida en helicóptero: embarque, vuelo, atención en la ladera y regreso a la base. El piloto es automático. */
  private *airlift(m: Mission): Script {
    const h = this.heli, p = this.patient, [lx, lz] = m.lz!;
    p.place(m.x, m.z, 2.2, 'hurt');
    if (!this.bag) { const s = this.spot('locker'); this.goal('Coge tu mochila en la taquilla', { ...s, label: 'Taquilla' }); yield* this.wait(() => this.bag); }
    const afar = this.dist(BASE.x, BASE.z) > 140;
    if (this.kit < 1) { if (afar) { this.kit = 1; this.say('Piloto', 'Llevo material de sobra a bordo.'); } else { const s = this.spot('stock'); this.goal('Coge el material de rescate en el almacén', { ...s, label: 'Material' }); yield* this.wait(() => this.kit > 0); } }
    if (afar) { // recogida donde estés
      while (!h.atBase) { this.goal('Espera: el helicóptero termina otro servicio'); yield; }
      const q = this.findFlat(this.pos.x, this.pos.z); h.send(q.x, q.z); this.say('Piloto', 'Recibido. Te recojo ahí mismo. Busca el llano que te marco y mantente apartado.'); this.goal('Ve al punto de recogida', { ...q, label: 'Recogida' }); while (!h.landed) yield;
    }
    const get = function* (this: Game, first: boolean): Script {
      // sirve cualquiera de las dos correderas: se abre la del lado por el que llegas
      let e = 0, ok = false; const label = first ? 'Sube al helicóptero' : 'Sube otra vez al helicóptero';
      while (!ok) {
        const k = this.hside(); if (k !== e) { e = k; h.doors[1] = h.doors[3] = 0; const near = this.doorway(1.75, e); this.goal(label, { ...near, label: 'Helicóptero' }); this.stepActs = [{ ...near, r: 1.9, label: 'Subir al helicóptero', prio: 8, run: () => { ok = true; this.board(); } }]; }
        const q = this.doorway(1.75, e); if (this.dist(q.x, q.z) < 7) h.doors[e > 0 ? 1 : 3] = 1; yield;
      }
      this.stepActs = [];
      let t = 0; while (t < 1.4) { t += this.dt; yield; }
    };
    const ride = function* (this: Game, at: { x: number; z: number; label: string }, done: () => boolean): Script {
      let last = ''; while (!done()) { const s = HELI_TEXT[h.state]; if (s !== last) { last = s; this.goal(s, at); } yield; }
    };
    if (!afar && !h.atBase) { this.goal('Espera a que el helicóptero se pose y pare', { x: h.pos.x, z: h.pos.z, label: 'Helicóptero' }); while (!h.atBase) yield; }
    yield* get.call(this, true);
    this.say('Piloto', 'Puertas cerradas. Arrancamos.'); h.send(lx, lz);
    yield* ride.call(this, { x: m.x, z: m.z, label: 'Accidentado' }, () => h.landed);
    this.say('Piloto', 'Posados. Os espero con el rotor en marcha: salid agachados.'); h.doors[1] = 1;
    this.goal('Baja del helicóptero', null);
    yield* this.act({ x: h.pos.x, z: h.pos.z, r: 9, modes: ['fly'], label: 'Bajar del helicóptero', prio: 8, run: () => this.alight() });
    this.goal('Llega hasta el accidentado', { x: m.x, z: m.z }); this.calm = 80;
    let out = false; while (this.dist(m.x, m.z) > 3.2) { if (!out && this.dist(h.pos.x, h.pos.z) > 5) { out = true; this.air.arrive(this.airBay(m)); } yield; }
    if (!out) this.air.arrive(this.airBay(m));
    this.goal('Valora al accidentado', { x: m.x, z: m.z });
    yield* this.act({ x: m.x, z: m.z, r: 2.6, label: 'Valorar', hold: 2.4, act: 'work', run: () => {} });
    this.say('Accidentado', m.finding); this.d.sound.tone('ok');
    this.goal('Inmoviliza la pierna', { x: m.x, z: m.z });
    yield* this.act({ x: m.x, z: m.z, r: 2.6, label: `Poner: ${KIT[m.need].toLowerCase()}`, hold: 2.8, act: 'work', run: () => { p.act = 'lie'; this.calm = 94; this.kit--; } });
    this.say('Accidentado', m.after); this.d.sound.tone('ok');
    while (this.air.state !== 'espera') { this.goal('La tripulación trae la camilla', { x: m.x, z: m.z }); yield; }
    yield* this.act({ x: m.x, z: m.z, r: 3.4, label: 'Entregar a la tripulación', hold: 1.2, act: 'work', run: () => {} });
    yield* this.deliver(this.air, () => ({ x: p.pos.x, z: p.pos.z, h: p.heading }), () => {});
    yield* get.call(this, false); if (this.kit < 3) this.kit = 3;
    const drop = yield* this.talk('Piloto', 'Paciente a bordo. ¿Dónde te dejo de camino?', ['En la base', 'En la pista, tramo alto', 'En el valle'], 20);
    if (drop < 1) { this.say('Piloto', 'Volvemos a la base.'); h.back(); yield* ride.call(this, { x: h.pos.x, z: h.pos.z, label: 'Base' }, () => h.phase === 'despegue'); yield* ride.call(this, { ...HOME, label: 'Base' }, () => h.onGround); this.say('Equipo médico', 'Lo tenemos. Buen vuelo.'); this.goal('Baja del helicóptero', null); }
    else {
      const q = drop === 1 ? this.findFlat(pisteAt(-330)[0], -330) : { x: -48, z: -1236 }; this.say('Piloto', 'Hecho. Te dejo y sigo hacia el hospital.'); h.send(q.x, q.z);
      yield* ride.call(this, { ...q, label: 'Destino' }, () => h.phase === 'despegue'); yield* ride.call(this, { ...q, label: 'Destino' }, () => h.landed); h.doors[1] = 1; this.goal('Baja del helicóptero', null);
      yield* this.act({ x: h.pos.x, z: h.pos.z, r: 9, modes: ['fly'], label: 'Bajar del helicóptero', prio: 8, run: () => this.alight() });
      this.goal('Aléjate del helicóptero', null); while (this.dist(h.pos.x, h.pos.z) < 11) yield; h.doors[1] = 0; h.hospital();
    }
    yield* this.report(m);
    this.finish(m);
  }

  /** Rescate de la telecabina parada. */
  private *cabin(m: Mission): Script {
    while (this.mode === 'ride') { this.goal('Termina el viaje y sal de la cabina'); yield; }
    const w = this.d.world, h = this.d.base.lift.stopAt(m.z), gx = h.x, gz = h.z, top = h.y - 4.0, p = this.patient, f = this.friend;
    if (!this.bag) { const s = this.spot('locker'); this.goal('Coge tu mochila en la taquilla', { ...s, label: 'Taquilla' }); yield* this.wait(() => this.bag); }
    if (this.kit < 1 && this.dist(BASE.x, BASE.z) > 140) { this.kit = 1; this.say('Patrulla dos', 'Dejo cuerdas y arneses debajo de la cabina.'); }
    if (this.kit < 1) { const s = this.spot('stock'); this.goal('Coge las cuerdas en el almacén', { ...s, label: 'Cuerdas' }); yield* this.wait(() => this.kit > 0); }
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

  /** Cierra el aviso donde estés: ni ficha de resultados ni vuelta obligada a la base. */
  private finish(m: Mission) {
    const { hud, sound } = this.d, t = this.time, old = this.done[m.id], once = m.id === 'ronda', rec = !old || t < old;
    if (rec && !once) this.done[m.id] = t; this.jobs++; this.save(); sound.tone('ok'); this.last = { id: m.id, t, calm: this.calm, falls: this.falls, wrong: this.wrong, lost: this.lost };
    hud.note(`${this.falls + this.wrong + this.lost === 0 ? 'Rescate limpio' : 'Rescate completado'} · ${mmss(t)}${!once && old && rec ? `, mejor que ${mmss(old)}` : ''}`, 5);
    this.clear(); this.callT = 50; this.skip = [];
  }
  /** último aviso cerrado */ last: { id: string; t: number; calm: number | null; falls: number; wrong: number; lost: number } | null = null;

  // ---------------------------------------------------------------- puntos de la base
  private useSpot(id: string) {
    const { hud, sound, model } = this.d;
    if (id === 'map') this.map();
    if (id === 'radio') { this.radioT = 0; this.radio(); }
    if (id === 'locker') { this.bag = !this.bag || !!this.mission; model.setBag(this.bag); sound.tone('ok'); hud.note(this.bag ? 'Mochila, radio y arnés puestos' : 'Equipo guardado'); if (!this.mission) this.goal(this.bag ? 'De patrulla. Esquía o espera un aviso' : 'Equípate en tu taquilla'); this.callT = Math.min(this.callT, 5); }
    if (id === 'stock') { this.kit = 3; sound.tone('ok'); hud.note(this.mission?.evac === 'cuerda' ? 'Cuerdas y arneses en la mochila' : 'Material repuesto: férula, collarín, manta y vendaje', 2.6); }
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
        const label = s.id === 'locker' ? (this.bag ? (this.mission ? '' : 'Guardar el equipo') : 'Coger mochila y radio') : s.id === 'stock' ? (this.kit >= 3 ? '' : this.mission?.evac === 'cuerda' ? 'Coger las cuerdas' : 'Coger el material') : s.id === 'rest' && this.d.day.hour >= 16.75 && !this.mission && !this.script ? 'Terminar la jornada' : s.label;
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
    this.dt = dt; this.day += dt; this.d.day.hour = (this.d.day.hour + (dt * this.pace) / 3600) % 24;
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
      const w = this.walk, pr = this.prep; if (pr && (pr.t += dt) > (pr.on ? 0.95 : 0.7)) { this.prep = null; if (pr.on) { this.skisOn(); return this.after(dt); } } w.act = pr ? 'work' : this.busy ?? (this.radioT > 0 ? 'radio' : 'stand');
      const y = this.d.chase.heading, s = Math.sin(y), k = -Math.cos(y), ix = lock || this.busy || pr ? 0 : input.x, iy = lock || this.busy || pr ? 0 : input.y;
      w.step(dt, s * iy - k * ix, k * iy + s * ix, input.run, input.sprint, input.low);
      if (w.speed > 0.3) { this.stride += w.speed * dt; const L = lerp(0.68, 1.15, smoothstep(1.6, 3.6, w.speed)); if (this.stride > L) { this.stride = 0; this.foot ^= 1; const h = w.heading, e = this.foot ? 0.10 : -0.10; if (!this.inside) tracks.print(w.pos.x + Math.cos(h) * e, w.pos.z + Math.sin(h) * e, h); sound.step(w.speed > 2.4, this.inside); } }
    }
    this.after(dt);
  }
  private after(dt: number) {
    const { phys, hud, sound, tracks } = this.d;
    this.d.base.lift.update(dt); if (this.trip) this.rideStep(dt);
    this.skiers.on = this.storm < 0.3 && this.crowd; this.skiers.update(dt, this.pos, this.d.chase.cam, this.free || this.mode === 'ski' || this.mode === 'drive' ? [this.pos, ...(this.patient.on ? [this.patient.pos] : [])] : this.patient.on ? [this.patient.pos] : [], tracks);
    this.radioT = Math.max(0, this.radioT - dt);
    this.heli.advance(dt); this.crews(dt); if ((this.tidyT -= dt) < 0) { this.tidyT = 0.5; this.stage(); this.tidy(); }
    this.bounds();
    this.doAction(dt);
    this.tow(dt);
    // ---- guion y avisos
    if (this.script) { if (!this.travel) this.script.next(); }
    else if (!this.free && !this.mission && this.bag && !hud.open && !this.travel) {
      if (!this.ringing && !hud.asking && this.mode !== 'fly' && (this.callT -= dt) < 0) { this.ringing = true; this.answered = false; hud.ring(true); this.goal('Contesta a la radio'); this.ringT = 0; }
      if (this.ringing && this.answered) { this.ringing = false; hud.ring(false); this.callT = 60; this.incoming(this.choose()); }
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
  private tidyT = 0;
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
    const go = yield* this.talk('Central', 'Telecabina cerrada al público. Falta el último barrido: bajar la azul entera y confirmar cada tramo. ¿Lo haces tú?', ['Recibido, hago el barrido', 'Que lo haga otra patrulla'], 40);
    if (go !== 0) { this.say('Central', 'Recibido. Lo hace patrulla dos. Termina la jornada cuando quieras.'); this.script = null; this.goal('De patrulla. Esquía o espera un aviso'); return; }
    this.say('Central', 'Gracias. Empieza por el tramo alto.'); const names = ['tramo alto', 'tramo medio', 'pala del bosque', 'tramo bajo'];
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
    this.van.update(dt, cam, spray);
    this.skiers.draw(dt, cam, tracks);
    this.heli.update(dt, spray, cam);
    this.motoRoot.visible = true; { const k = this.kitSkis, w = this.walk, on = !!this.prep && this.mode === 'walk'; k.visible = on; this.packed.visible = this.mode === 'walk' && this.bag && !on && !this.indoors; if (on) { const s = Math.sin(w.heading), c = -Math.cos(w.heading), x = w.pos.x + s * 0.42, z = w.pos.z + c * 0.42, W = this.d.world; k.position.set(x, W.height(x, z) + 0.02, z); k.rotation.set(Math.atan((W.height(x + s * 0.7, z + c * 0.7) - W.height(x - s * 0.7, z - c * 0.7)) / 1.4), -w.heading, 0, 'YXZ'); } }
    sound.update({ mode: this.mode === 'fly' || this.mode === 'ride' ? 'walk' : this.mode, speed: this.mode === 'fly' ? this.speed * 0.4 : this.speed, groom: this.mode === 'ski' ? phys.groom : 1, steer: phys.steer, skid: phys.skid, landed: phys.landed, crashed: phys.crashed, inside: this.inside, gas: this.moto.gas, engine: this.mode === 'drive' ? 1 : 0,
      heli: this.heliHeard(cam.position, dt), storm: this.storm, van: { dist: this.van.pos.distanceTo(cam.position), speed: this.van.speed, on: this.van.here }, motion: phys.mode === 'ski' });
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
    for (const h of [this.amb, this.air, this.clinic]) if (h.root.visible && n(h.pos)) o.push(h.root);
    for (const q of [...this.crew, ...this.folk, ...this.skiers.list]) if (q.fig.root.visible && n(q.pos)) o.push(q.fig.root);
    return o;
  }
}
