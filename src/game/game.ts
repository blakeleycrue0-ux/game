/** Reglas del juego: modos (a pie, esquís, moto), acciones por contexto y guion de cada rescate. */
import { CUT, runsNear } from '../world/runs';
import * as THREE from 'three';
import type { Input } from '../core/input';
import type { Sound } from '../core/audio';
import { clamp, damp, lerp, smoothstep, wrapAngle } from '../core/math';
import type { ChaseCamera } from '../player/camera';
import type { Figure } from '../player/figure';
import { Moto } from '../player/moto';
import type { Controls, SkierPhysics } from '../player/physics';
import type { Act, Rig, Walker } from '../player/rig';
import type { Spray, Tracks } from '../player/snowfx';
import { Walk } from '../player/walker';
import { G } from '../shaders';
import type { Hud, MapDot } from '../ui/hud';
import { mmss } from '../ui/hud';
import { inGarage, inRoom, SPOTS, type buildBase } from '../world/base';
import type { World } from '../world/ground';
import { AID, AREA, BASE, FINISH_Z, pisteAt, sectorAt, SECTORS, START, RUNS } from '../world/layout';
import { Builder, M } from '../world/build';
import { skisGeometry } from '../world/gear';
import { snowmobileGeometry } from '../world/vehicles';
import { Cones, disc, lane, ring, type Zone } from './safety';
import { Career, GEAR, PLACES, RANKS, SLOTS, gear, type Gain, type Kind, type Place, type Slot } from './career';
import { Cross, MARK } from './cross';
import { Medkit, type Option as Care } from './medkit';
import type { Craft } from '../world/smurd';
import { VAN, VAN_AXIS, type Van } from '../world/van';
import type { buildHospital, buildHQ } from '../world/center';
import type { Ways } from './ways';
import { Heli, HELI_TEXT } from './heli';
import { Boarding } from './boarding';
import { Ambulance } from './ambulance';
import { Handover, type Bay } from './handover';
import type { Deck } from './loading';
import { collide, type Body, type Contact } from './crowd';
import { caseAt, CASES, draw, kindFor, LEVEL, MISSIONS, OPS, roamZ, type Draw, type Kit, type Mission, type Op } from './missions';
import { crowdOf, dig, dress, job, layJob, stageJob, stageOp, triage } from './jobs';
import { JobProps } from '../world/jobprops';
import { Board, live, RATES, room, wait, type Incident, type Rate, type Unit } from './ops';
import { Team, type Host } from './teams';
import { PRIO } from '../core/air';
import { CLOTHES, CREW, Person } from './people';
import { Locals } from './locals';
import { Fleet, seatIn, type Drive } from './fleet';
import { Elevator, PLANTAS } from './hq';
import { Town } from './town';
import { Spill, type Item } from './spill';
import { fallen } from '../player/physics';
import { type Block, Visitors } from './visitors';
import type { Day } from '../world/day';
import { GATE } from '../world/chair';
import { CIRCUITS, MODES, type Infra, type LightMode } from '../world/infra';
import { glide } from './chairline';
import { inHall, local } from '../world/lift';
import { inStation, stn } from '../world/station';
import { BUNK, inWing, SPARE, TABLES, WING_SPOTS } from '../world/wing';
import { Sled } from './sled';
import { Bedding } from './bedding';
import { Lift, type Step } from './lift';

type Mode = 'walk' | 'ski' | 'drive' | 'fly' | 'ride';
export interface Action { x: number; z: number; r: number; label: string; run(): void; hold?: number; act?: Act; modes?: Mode[]; prio?: number; face?: boolean }
type Script = Generator<void, void, void>;
export interface Deps { site: THREE.Material; roofs: [number, number, number, number, number, number][]; infra: Infra; world: World; scene: THREE.Scene; input: Input; sound: Sound; hud: Hud; chase: ChaseCamera; phys: SkierPhysics; rig: Rig; model: Figure; tracks: Tracks; spray: Spray; base: ReturnType<typeof buildBase>; craft: Craft; van: Van; /** visitantes simulados */ people: number; day: Day; hq: ReturnType<typeof buildHQ>; hosp: ReturnType<typeof buildHospital>; ways: Ways }

const DOORSTEP = { x: 44.4, z: AID.z }; // camilla ante las puertas del puesto médico
const PICKUP = { x: 13.6, z: -1289 }; // detrás de la ambulancia
/** el turno empieza dentro de la base, delante de las taquillas */
const HOME = { x: -50.6, z: 41.4, h: -2.5 };
const nf = (n: number) => new Intl.NumberFormat('es').format(n);
const MOTO0 = { x: -49.4, z: 51.6, h: Math.PI / 2 }, SLED0 = { x: -41.6, z: 44.6, h: Math.PI / 2 };

export interface Ctx { script: Script | null; calm: number | null; time: number; falls: number; wrong: number; lost: number; sig: number; stormTo: number; stepActs: Action[]; goal: string; target: Game['target']; at: number; memo: Memo }
/** lo que un guion necesita recordar para poder retomarse tras cerrar el juego */
/** Camino a `to` sin pasar por encima de `c`. */
function near0(c: { x: number; z: number }, a: { x: number; z: number }, to: [number, number], r: number): [number, number] { const A = Math.atan2(a.x - c.x, a.z - c.z), d = wrapAngle(Math.atan2(to[0] - c.x, to[1] - c.z) - A); if (Math.abs(d) < 0.7) return to; const k = A + Math.sign(d) * 0.6; return [c.x + Math.sin(k) * (r + 0.7), c.z + Math.cos(k) * (r + 0.7)]; }
export interface Memo { lz?: { x: number; z: number }; flags?: number; afar?: boolean; drop?: number; to?: { x: number; z: number }; hang?: { x: number; y: number; z: number }; who?: number; k?: number; crew?: 'amb' | 'air' | 'clinic'; leg?: number; /** ya lleva puesto lo que necesitaba */ treated?: boolean; /** sillas ocupadas */ }
const HURT = (m: Mission) => (m.fem ? 'Accidentada' : 'Accidentado');
/** conversación de fondo: puesto, mensaje y respuesta de Central */
const CHAT: [string, string, string][] = [
  ['Remontes', 'Remontes a Central. Telecabina funcionando sin incidencias.', 'Recibido, remontes.'],
  ['Puesto médico', 'Puesto médico a Central. Todo en calma por aquí.', 'Recibido, puesto médico.'],
  ['Remontes', 'Remontes a Central. Poca cola en la estación del valle.', 'Recibido, remontes.'],
  ['Piloto', 'Helicóptero revisado y disponible. Viento flojo en la base.', 'Recibido, piloto.'],
  ['Remontes', 'Remontes a Central. Se está levantando algo de viento en la línea.', 'Recibido. Avisad si aumenta.'],
];
const UP = new THREE.Vector3(0, 1, 0);
export class Game {
  /** segundos de juego por segundo real; se cambia en el menú */ pace = 24;
  mode: Mode = 'walk';
  readonly walk: Walk; readonly moto: Moto; readonly sled: Sled; readonly heli: Heli; readonly boarding: Boarding; readonly skiers: Visitors; readonly locals: Locals; /** pueblo, hospital y edificio central */ readonly town: Town; /** furgonetas, todoterrenos y pisapistas */ readonly fleet: Fleet; /** lo que conduces si no es la moto */ auto: Drive | null = null; /** ascensor del edificio central */ readonly hq: Elevator;
  readonly motoRoot = new THREE.Group();
  /** moto de reserva de la cochera nueva: si la tuya se ha quedado lejos, se coge esta y la otra pasa a ser la de reserva */
  readonly spare = { x: 0, z: 0, h: 0, root: new THREE.Group(), box: { x0: 0, x1: 0, y0: 0, y1: 0, z0: 0, z1: 0 } };
  putSpare(x: number, z: number, h: number) { const q = this.spare, w = this.d.world, s = Math.sin(h), c = -Math.cos(h), a = w.height(x + s * 1.1, z + c * 1.1), b = w.height(x - s * 0.9, z - c * 0.9), y = (a + b) / 2, hx = Math.abs(s) * 1.25 + Math.abs(c) * 0.42, hz = Math.abs(c) * 1.25 + Math.abs(s) * 0.42; Object.assign(q, { x, z, h }); q.root.position.set(x, y - 0.02, z); q.root.rotation.set(Math.atan2(a - b, 2), -h, 0, 'YXZ'); q.root.updateMatrixWorld(); Object.assign(q.box, { x0: x - hx, x1: x + hx, z0: z - hz, z1: z + hz, y0: y - 0.5, y1: y + 1.1 }); }
  private takeSpare() { const q = this.spare, m = this.moto, old = { x: m.pos.x, z: m.pos.z, h: m.heading }; if (this.sled.by === 'moto') this.sled.by = null; m.place(q.x, q.z, q.h); this.putSpare(old.x, old.z, old.h); this.syncMoto(1); this.d.sound.tone('ok'); this.d.hud.note('Moto de reserva lista. El mecánico recogerá la otra', 4); this.onSave?.('modo'); }
  /** gente fija de la base y del valle */
  crew: Person[] = []; patient: Person; friend: Person; folk: Person[];
  /** accidentados y acompañantes por parejas: los del aviso anterior siguen en su sitio hasta que nadie los ve */
  hurtP: Person[]; pals: Person[];
  /** incidencias abiertas y cerradas de la jornada */ readonly ops = new Board(); /** la que lleva el jugador */ inc: Incident | null = null; readonly teams: Team[];
  /** ritmo de los avisos y segundos medios entre ellos */ rate: Rate = 'normal'; every = RATES.normal.every;
  readonly van: Ambulance; /** equipos que recogen al paciente: ambulancia, puesto médico y helicóptero */ readonly amb: Handover; readonly clinic: Handover; readonly air: Handover; readonly bedding: Bedding; /** subir al paciente a la camilla */ readonly lift: Lift; mate: Person;
  /** mochila médica abierta en la nieve y lo que llevan puesto los pacientes */ readonly med: Medkit; /** esquís en cruz */ readonly cross: Cross; /** experiencia, rango y equipo */ readonly career = new Career();
  rope: THREE.Mesh; flags: THREE.Mesh[] = [];
  private dt = 0; private cur: Action | null = null; private held = 0; private armed = true; busy: Act | null = null;
  bag = false; /** usos de material que quedan en la mochila */ kit = 0; helmets = 0; coffee = 0;
  mission: Mission | null = null; script: Script | null = null;
  time = 0; day = 0; calm: number | null = null; falls = 0; wrong = 0; lost = 0;
  /** equipo que está recogiendo o esperando a tu paciente */ private taking: Handover | null = null;
  target: { x: number; z: number; y?: number; label: string; r?: number } | null = null;
  /** objetos de los servicios */ readonly props: JobProps; /** tronco en mitad de la pista */ hazard: { x: number; z: number } | null = null; /** de dónde sale la señal si no es del punto del aviso */ beaconAt: { x: number; z: number } | null = null; /** advertencias y forfaits retirados hoy */ fines = { warn: 0, out: 0 }; /** sorteo de la jornada */ special: Draw = { op: null, at: 0, state: 'pasada' }; /** hora hasta la que sigue cerrada la montaña */ locked = 0;
  /** segundos del último paso */ get step() { return this.dt; } /** fundido en marcha */ get travel0() { return !!this.travel; } /** segundos manteniendo el botón en el paso del guion */ get pressing() { return this.cur && this.stepActs.some((a) => a.label === this.cur!.label) ? this.held : 0; } /** mueve el marcador sin repetir el aviso */ aim(x: number, z: number) { if (this.target) { this.target.x = x; this.target.z = z; } }
  private ringing = false; private answered = false; private ringT = 0; callT = 0;
  storm = 0; stormTo = 0; sig = 0; sigT = 0;
  private stride = 0; private foot = 0; private radioT = 0; private travel: { t: number; mid(): void; done: boolean } | null = null;
  free: { t: number; top: number; falls: number; on: boolean } | null = null;
  done: Record<string, number> = {}; best = 0; topSpeed = 0;
  onFinish: (() => void) | null = null; /** hechos para las estadísticas de uso */ onStat: ((k: 'inicio' | 'fin' | 'nivel' | 'vehiculo', id: string) => void) | null = null; /** nombre del patrullero, si lo ha puesto */ name = ''; /** algo que merece guardarse: cambio de vehículo, edificio o fin de un rescate */ onSave: ((why: 'modo' | 'puerta' | 'rescate') => void) | null = null; private wasIn = false;
  private v = new THREE.Vector3();

  constructor(readonly d: Deps) {
    const near = (x: number, z: number) => d.phys.near(x, z), { world: w, scene, base } = d;
    this.walk = new Walk(w, near); this.moto = new Moto(w, near); this.sled = new Sled(w, base.mat); this.heli = new Heli(w, d.craft, d.spray.size);
    { const g = skisGeometry(0xd9d7d1); this.kitSkis = new THREE.Mesh(g, base.mat); this.packed = new THREE.Mesh(g, base.mat); this.kitSkis.visible = this.packed.visible = false; scene.add(this.kitSkis); this.packed.scale.set(1.05, 1, 0.92); this.packed.position.set(0, 0.04, 0.245); this.packed.rotation.set(Math.PI / 2, 0, 0); d.model.bones.chest.add(this.packed); }
    this.boarding = new Boarding(scene, w, this.heli, this.walk, d.model.bones.chest, this.packed, (k) => { if (k === 'paso') d.sound.step(false, true); else d.sound.door(k === 'cierre'); });
    const sm = snowmobileGeometry(); this.motoRoot.add((this.motoSkin = new THREE.Mesh(sm, base.mat)));
    this.med = new Medkit(scene, base.mat, w, d.model, this.walk, d.sound, this.packed.geometry); this.cross = new Cross(scene, w, d.model, this.walk, d.sound); this.med.onPut = (k) => this.applied(k); this.bedding = new Bedding(scene, w, base.mat, this.med); this.lift = new Lift(scene, base.mat, w, this.walk, d.sound, this.bedding, this.med);
    this.props = new JobProps(scene, w, base.mat); this.spill = new Spill(scene, w, d.model, d.phys); this.skiers = new Visitors(scene, w, d.phys, base.lift, d.people, base.mat, base.chair); this.locals = new Locals(scene, w, base.mat, d.people > 20 ? 99 : 7); this.fleet = new Fleet(scene, w, near, d.van, base.mat); this.hq = new Elevator(scene, w, d.hq.lift, d.site); this.hq.onSound = (k) => { const L = d.hq.lift, v = Math.min(1, 3 / Math.max(3, Math.hypot(d.chase.cam.position.x - L.x, d.chase.cam.position.y - this.hq.y, d.chase.cam.position.z - L.z))); if (k === 'puerta') d.sound.prop('rueda', v); else if (v > 0.2) d.sound.tone('beep', 0.5 * v); }; this.town = new Town(scene, w, d.ways, base.mat, d.people / 44);
    const P = (o = CREW) => new Person(scene, w, o);
    // operadora de radio, mecánico, dos sanitarios en el valle y personal de telecabina
    const op = (st: number) => { const q = local(st, 4.9, 3.4); return P().place(q.x, q.z, st ? Math.PI * 0.62 : -Math.PI * 0.38); };
    this.crew = [P().place(-53.35, 41.0, -Math.PI / 2), P().place(-51.6, 50.6, Math.PI * 0.62, 'work'), P().place(47.0, AID.z - 1.7, -Math.PI / 2), P().place(47.2, AID.z + 1.9, -Math.PI / 2), op(0), op(1)];
    // un compañero en la mesa del comedor
    if (d.people > 20) { const [tx, tz] = TABLES[0], m = P().place(tx + 0.44, tz + 0.84, 0, 'mesa'); m.pos.y -= 0.235; m.fig.skis = false; this.crew.push(m); }
    { const q = this.spare, W = this.d.world.solids; q.root.add(new THREE.Mesh(sm, base.mat)); scene.add(q.root); W.push(q.box); this.putSpare(SPARE.x, SPARE.z, SPARE.h); }
    this.hurtP = [0, 3, 4, 2].map((i) => P(CLOTHES[i])); this.pals = [5, 1, 2, 4].map((i) => P(CLOTHES[i])); this.patient = this.hurtP[0]; this.friend = this.pals[0];
    const med = [P(), P(), P(), P()]; this.mate = P(); this.folk = [...this.hurtP, ...this.pals, ...med, this.mate]; for (const q of this.folk) q.on = false;
    this.kin = (o) => { const q = P(o); q.on = false; this.folk.push(q); return q; };
    this.van = new Ambulance(scene, w, d.van, near); this.amb = new Handover(scene, w, base.mat, med[0], med[1]); { const v = d.van; this.deck = { root: v.root, want: this.van.want, doors: v.doors, seats: v.seats, hear: (k) => d.sound.prop(k, Math.min(1, 3 / Math.max(3, v.root.position.distanceTo(d.chase.cam.position)))) }; } this.air = new Handover(scene, w, base.mat, med[2], med[3], true); this.clinic = new Handover(scene, w, base.mat, this.crew[2], this.crew[3]);
    const rb = new Builder(); rb.tube([0, 0, 0], [0, 1, 0], 0.012, M.fabric, 0xd8a516, 6); this.rope = new THREE.Mesh(rb.geometry(), base.mat); this.rope.visible = false; this.rope.frustumCulled = false;
    const fb = new Builder(); fb.tube([0, 0, 0], [0, 0.75, 0], 0.015, M.metal, 0x2a2d31, 6); fb.box(-0.02, 0.42, 0, 0.02, 0.74, 0.38, M.fabric, 0xff6a12); fb.tube([0, 0.75, 0], [0, 0.82, 0], 0.03, M.light, 0xff9320, 8); const fg = fb.geometry();
    for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(fg, base.mat); m.visible = false; this.flags.push(m); scene.add(m); }
    this.cones = new Cones(scene, w, base.mat, 6); this.marks = new Cones(scene, w, base.mat, 4); this.locals.cones = this.cones; this.locals.onCone = (x, z) => { if (this.dist(x, z) < 25) d.sound.prop('nieve', 0.5); }; this.van.people = () => { const v = this.van, o: { x: number; z: number; r?: number }[] = this.around0(v.pos, 30); for (const u of [...this.fleet.list, ...(this.auto ? [this.auto] : [])]) { const c = u.car; if (Math.hypot(c.pos.x - v.pos.x, c.pos.z - v.pos.z) < 40) for (const f of [-2, 2]) o.push({ x: c.pos.x + Math.sin(c.heading) * f, z: c.pos.z - Math.cos(c.heading) * f, r: 1 }); } return o; }; this.heli.clear = () => !this.around0(this.heli.goalAt, 10).length;
    scene.add(this.sled.root, this.motoRoot, this.heli.root, this.heli.fx.group, this.rope);
    d.phys.walls = (p, v) => w.push(p, 0.32, v, 1.7, false);
    for (const h of [this.amb, this.air, this.clinic]) h.bedding = this.bedding;
    this.teams = (['Bravo', 'Charlie'] as const).map((n) => new Team(n, this.host(n), scene, sm, base.mat)); this.teams[0].mate = this.teams[1]; this.teams[1].mate = this.teams[0];
    this.skiers.onHurt = (p, n) => this.accident(p, n); this.skiers.onKnock = (x, z, v) => { const r = this.dist(x, z); if (r < 45) d.sound.knock((v / 9) / (1 + r / 9)); };
    this.load(); this.park(true);
  }
  private load() { try { const s = JSON.parse(localStorage.getItem('mr.save') ?? '{}'); this.done = s.done ?? {}; this.best = s.best ?? (Number(localStorage.getItem('vertiente.best')) || 0); } catch { /* sin almacenamiento */ } }
  save() { try { localStorage.setItem('mr.save', JSON.stringify({ done: this.done, best: this.best })); } catch { /* sin almacenamiento */ } }

  /** Devuelve vehículos y accidentados a su sitio. */
  park(instant = false) {
    this.putSpare(SPARE.x, SPARE.z, SPARE.h); this.sled.load(false); this.sled.place(SLED0.x, SLED0.z, SLED0.h); this.moto.place(MOTO0.x, MOTO0.z, MOTO0.h); this.moto.load = 0; this.syncMoto(1);
    this.d.chase.up = 0; if (instant) this.heli.reset(); else this.heli.recall(); this.heli.doors.fill(0); for (const q of [...this.hurtP, ...this.pals, this.mate]) { q.on = false; q.tilt = null; }
    this.ops.clear(); this.props.hide(); this.hazard = this.beaconAt = null; this.d.base.chair.running = true; this.inc = null; this.siren = null; this.d.hud.alarm(null); this.d.base.alarm.on = 0; this.heliFor = null; this.teams.forEach((t) => t.reset()); this.crewBack();
    this.van.reset(); this.fleet.reset(); this.auto = null; this.amb.hide(); this.air.hide(); this.clinic.arrive(this.clinicBay(), true); this.staged = null; this.vanWant = false; this.rope.visible = false; this.flags.forEach((f) => (f.visible = false));
    this.lift.cancel(); this.med.reset(); this.cross.reset(); this.marks.clear(); this.cones.clear(); for (const q of this.locals.list) if (q.duty) { q.duty = null; q.civil = true; } this.d.base.lift.resume(); this.kit = 0; this.d.phys.tow = 0; this.d.rig.tow = null;
  }
  /** se está reponiendo una partida: no se guarda ni se avisa */ loading = false;
  /** otra persona para la reserva de accidentados y acompañantes */
  grow(n: number) { return this.kin(CLOTHES[(n * 5 + 1) % CLOTHES.length]); }
  /** Tras reponer una partida: coloca moto y camilla sobre la nieve y calla lo que se haya dicho al rehacerla. */
  settled() { this.syncMoto(1); this.sled.update(1); this.tow(0); this.wasIn = this.indoors; this.d.hud.hush(); this.d.tracks.clear(); this.d.spray.clear(); }
  /** conduces algo que no es la moto */ get wheel() { return this.mode === 'drive' ? this.auto : null; } private get onMoto() { return this.mode === 'drive' && !this.auto; }
  get pos() { return this.mode === 'ski' ? this.d.phys.pos : this.mode === 'drive' ? (this.auto?.car ?? this.moto).pos : this.mode === 'fly' ? this.heli.pos : this.walk.pos; }
  get heading() { return this.mode === 'ski' ? this.d.phys.heading : this.mode === 'drive' ? (this.auto?.car ?? this.moto).heading : this.mode === 'fly' ? this.heli.heading : this.walk.heading; }
  get speed() { return this.mode === 'ski' ? this.d.phys.speed : this.mode === 'drive' ? Math.abs((this.auto?.car ?? this.moto).speed) : this.mode === 'fly' ? this.heli.speed : this.mode === 'ride' ? 0 : this.walk.speed; }
  get inside() { return this.mode === 'walk' && (inRoom(this.pos.x, this.pos.z) || inGarage(this.pos.x, this.pos.z) || inWing(this.pos.x, this.pos.z)); }

  /** edificio central, hospital, hotel, tiendas y cafés */ get housed() { const p = this.pos; return this.d.roofs.some((r) => p.x > r[0] + 0.3 && p.x < r[2] - 0.3 && p.z > r[1] + 0.3 && p.z < r[3] - 0.3 && p.y > r[4] && p.y < r[5]); }
  get indoors() { return this.inside || (this.mode === 'walk' && this.housed) || inHall(this.pos.x, this.pos.z) >= 0 || inStation(this.pos.x, this.pos.z); }
  set(m: Mode) {
    if (m !== 'ride') { this.trip = null; this.skiers.taken = -1; this.skiers.line.guest = null; this.d.base.lift.rate = this.d.base.chair.rate = 1; this.hurry = false; }
    if (m !== 'drive' && this.auto) this.leaveCar(); if (m !== 'fly') this.boarding?.abort(); this.prep = null; this.mode = m; this.d.hud.mode(m); this.d.rig.poles = m === 'ski'; this.held = 0; this.busy = null; this.armed = false;
    if (!this.loading) this.onSave?.('modo');
    if (m !== 'ski') { this.d.tracks.cut('sled'); this.d.rig.tow = null; this.d.phys.tow = 0; }
  }
  startShift() {
    this.career.epoch++;
    this.spill.clear(); this.pick = null; this.d.infra.reset(); this.nightWas = -1; this.skiers.shut.clear();
    this.free = null; this.mission = null; this.script = null; this.calm = null; this.target = null; this.stormTo = this.storm = 0; this.time = 0; this.callT = this.rate === 'tranquila' ? 24 : 7; this.d.day.hour = 8.7; this.newDay();
    this.park(true); this.d.tracks.clear(); this.d.spray.clear(); this.d.hud.hush();
    this.walk.place(HOME.x, HOME.z, HOME.h); this.set('walk'); this.d.chase.snapWalk(this.walk); this.ringing = false; this.d.hud.ring(false);
    this.d.hud.goal(this.bag ? 'De patrulla. Esquía o espera un aviso' : 'Equípate en tu taquilla');
  }
  /** Descenso suelto desde la cima: solo para las pruebas; no está en ningún menú. */
  startFree() {
    this.startShift(); this.free = { t: 0, top: 0, falls: 0, on: false }; this.d.day.hour = 10;
    this.d.phys.reset(START.x, START.z); this.d.rig.reset(); this.set('ski'); this.d.chase.extra = 0; this.d.chase.snap(this.d.phys); this.d.hud.goal('Bajada libre hasta el valle');
  }

  // ---------------------------------------------------------------- cambios de modo
  skisOn(tow = false) {
    if (this.spill.skis.length) { this.d.hud.note(this.short(), 3); return; } if (this.away()) return;
    const p = this.walk.pos; this.pick = null; this.spill.leave();
    this.d.phys.reset(p.x, p.z, this.walk.heading); this.d.phys.lostPoles = this.spill.active; this.d.rig.reset(); this.set('ski');
    if (tow) { this.sled.by = 'ski'; this.d.phys.heading = this.sled.heading; } else if (this.sled.by === 'ski') this.sled.by = null;
  }
  /** lo que se le ha soltado al jugador */ readonly spill: Spill; private pick: { item: Item; t: number } | null = null;
  private short() { const a = this.spill.skis.length, b = this.spill.nearest(this.pos.x, this.pos.z, 'skis')!; return `Te ${a > 1 ? 'faltan los dos esquís' : 'falta un esquí'}: ${a > 1 ? 'el más cercano ' : ''}a ${Math.max(1, Math.round(b.d))} m`; }
  /** En pie tras una caída sin algún esquí: sigue a pie, con lo que le quede en la mano, a buscar lo demás. */
  private afoot() { const p = this.d.phys; if (!p.lost[0] && !p.lost[1]) return; this.spill.carryRest(); this.skisOff(); this.d.hud.note(this.short(), 4); }
  skisOff() {
    const p = this.d.phys.pos; if (this.sled.by === 'ski') this.sled.by = null;
    this.walk.place(p.x, p.z, this.d.phys.heading); this.d.chase.snapWalk(this.walk, this.d.chase.heading); this.set('walk');
  }
  /** Ponerse o quitarse los esquís lleva un momento: se agacha y los coloca en la nieve. */
  private prep: { t: number; on: boolean } | null = null; private kitSkis: THREE.Mesh; private packed: THREE.Mesh;
  /** Los esquís están clavados o junto a la mochila: avisa de dónde. */
  private away() { const c = this.cross, hud = this.d.hud; if (c.busy) return true; if (c.on) { hud.note(`Tus esquís están clavados a ${Math.max(1, Math.round(this.dist(c.x, c.z)))} m: recógelos`, 3); return true; } if (this.med.off) { hud.note('Tienes la mochila en la nieve', 3); return true; } return false; }
  swap() {
    if (this.med.active) { if (!this.med.busy && !this.d.hud.open && this.held <= 0 && !this.med.rise() && this.med.hand) this.d.hud.note('Deja antes lo que llevas en la mano', 2.4); return; } if (this.cross.busy || this.lift.active) return;
    if (this.mode === 'fly' && !this.d.hud.open) this.boarding.toggle(this.d.chase.cam);
    if (this.prep || this.travel || this.d.hud.open || this.busy || this.mode === 'fly' || this.mode === 'ride') return;
    if (this.mode === 'walk') { if (this.inside || this.housed) this.d.hud.note('Los esquís se ponen fuera'); else if (this.spill.skis.length) this.d.hud.note(this.short(), 3); else if (!this.away()) this.prep = { t: 0, on: true }; }
    else if (this.mode === 'ski') { if (this.d.phys.speed > 2.4) this.d.hud.note('Frena antes de quitártelos'); else if (this.d.phys.mode === 'ski') { this.skisOff(); this.prep = { t: 0, on: false }; } else this.d.hud.note('Primero levántate'); }
    else this.dismount();
  }
  /** Junto a la puerta corredera derecha. */
  private doorway(out = 1.75, e = 1) { const h = this.heli, s = Math.sin(h.heading), c = -Math.cos(h.heading); return { x: h.pos.x - c * out * e + s * 0.75, z: h.pos.z + s * out * e + c * 0.75 }; }
  /** Lado del helicóptero en el que está el jugador: 1 derecho, -1 izquierdo. */
  private hside() { const h = this.heli; return (this.pos.x - h.pos.x) * Math.cos(h.heading) + (this.pos.z - h.pos.z) * Math.sin(h.heading) >= 0 ? 1 : -1; }
  /** Embarque a pie: nadie desaparece; ver boarding.ts. */
  private board() { const e = this.hside(), w = this.walk; if (this.mode !== 'walk') return; this.set('fly'); this.heli.doors.fill(0); this.boarding.begin(e, this.bag, this.d.chase.cam); w.vel.set(0, 0, 0); }
  private alight() { this.boarding.leave(this.d.chase.cam); }
  /** Directo al helipuerto con el equipo puesto y el aviso de vuelo en marcha. */
  startFlight() {
    this.startShift(); this.bag = true; this.begin(MISSIONS.find((m) => m.evac === 'vuelo')!); this.kit = 3;
    const q = this.doorway(9.5); this.walk.place(q.x - 3, q.z, Math.atan2(this.heli.pos.x - q.x + 3, q.z - this.heli.pos.z)); this.d.chase.snapWalk(this.walk);
  }
  private mount() { this.set('drive'); this.moto.gas = 0; this.d.chase.snap(this.moto); }
  /** Al volante de un vehículo de la flota: se abre la puerta, fundido corto y dentro. */
  drive(u: Drive) { const f = this.fleet.list.find((q) => q === u); this.d.sound.door(false); this.go(() => { this.d.sound.door(true); if (f) { f.mine = true; f.leg = -1; f.stamp++; f.driver.on = false; } else if (u === this.van.drive) this.van.take(); this.auto = u; this.set('drive'); this.auto = u; this.d.world.capsules.length = 0; /* su propio volumen ya no estorba */ u.car.gas = u.car.brake = 0; this.d.chase.extra = this.far(u); this.d.chase.snap(u.car); this.onStat?.('vehiculo', u.id); }); }
  private far(u: Drive) { return u.van.dim.hw > 1.5 ? 6.4 : u.van.dim.h > 2.4 ? 5.4 : 3.9; }
  private leaveCar() { if (this.auto === this.van.drive) this.van.release(); const f = this.fleet.list.find((q) => q === this.auto); if (f) { f.mine = false; f.car.speed = 0; f.car.vel.set(0, 0, 0); f.van.blue = 0; f.stamp++; f.pose(); } this.auto = null; }
  /** baja por la puerta del conductor, o por la otra si esa da a una pared */
  private stepOut() { const u = this.auto!; if (Math.abs(u.car.speed) > 0.8) { this.d.hud.note('Detén el vehículo primero'); return; } const c = u.car, d = u.van.dim, s = Math.sin(c.heading), k = -Math.cos(c.heading), W = this.d.world; let at = { x: c.pos.x, z: c.pos.z }; for (const e of [-1, 1]) { const f = -d.seat[2], x = c.pos.x + s * f - k * e * (d.hw + 0.5), z = c.pos.z + k * f + s * e * (d.hw + 0.5), q = { x, y: W.height(x, z), z }; W.push(q, 0.32); at = { x: q.x, z: q.z }; if (Math.hypot(q.x - x, q.z - z) < 0.2) break; } this.d.sound.door(false); this.go(() => { this.d.sound.door(true); this.walk.place(at.x, at.z, c.heading); this.set('walk'); this.d.chase.snapWalk(this.walk, c.heading); this.onSave?.('modo'); }); }
  private dismount() {
    if (this.auto) { this.stepOut(); return; }
    if (this.moto.speed > 1.2) { this.d.hud.note('Para la moto primero'); return; }
    const m = this.moto, s = Math.cos(m.heading), c = Math.sin(m.heading);
    this.walk.place(m.pos.x - s * 1.05, m.pos.z - c * 1.05, m.heading); this.d.chase.snapWalk(this.walk, m.heading); this.set('walk');
  }
  private nearHitch(r: number, from = this.pos) { if (this.sled.by) return false; const h = this.sled.hitch(this.v); return Math.hypot(h.x - from.x, h.z - from.z) < r || Math.hypot(this.sled.pos.x - from.x, this.sled.pos.z - from.z) < r * 0.7; }
  /** Fundido, traslado y vuelta. */
  go(mid: () => void) { if (this.travel) return; this.travel = { t: 0, mid, done: false }; this.d.hud.fade(true); }
  // ---- telecabina: se sube andando, se viaja sentado y se sale andando
  trip: { /** silla del telesilla, si no va en cabina */ pod?: number; cab: number; seat: number; from: number; phase: 'entra' | 'viaje' | 'sale'; t: number; a: THREE.Vector3 } | null = null;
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
  hurry = false;
  // ---- telesilla: se sube y se baja con los esquís puestos
  private sit() {
    const L = this.skiers.line, pod = L.next(), p = this.pos; if (pod < 0) return; const from = { x: p.x, y: p.y, z: p.z }, h = this.heading; L.guest = { pod, seat: 3 };
    this.walk.place(p.x, p.z, h); this.trip = { pod, cab: -1, seat: 3, from: 1, phase: 'entra', t: 0, a: new THREE.Vector3(from.x, from.y, from.z) }; this.set('ride'); this.d.sound.tone('ok');
  }
  private chairStep(dt: number) {
    const t = this.trip!, c = this.d.base.chair, w = this.walk, q = this.d.phys, L = this.skiers.line, pod = t.pod!; t.t += dt; w.vel.set(0, 0, 0); w.speed = 0;
    if (t.phase === 'entra') {
      const [x1, z1] = L.spot(t.seat), left = c.toLoad(pod), u = clamp(t.t / 3.4, 0, 1), g = glide(t.a.x, t.a.z, x1, z1, u * u * (3 - 2 * u)), h0 = w.heading, v = Math.hypot(g.x - w.pos.x, g.z - w.pos.z) / Math.max(dt, 1e-3);
      w.heading = wrapAngle(h0 + clamp(wrapAngle(g.h - h0), -2.6 * dt, 2.6 * dt)); w.pos.set(g.x, this.d.world.height(g.x, g.z), g.z); q.pos.set(g.x, w.pos.y, g.z); q.heading = w.heading; q.vel.set(Math.sin(w.heading) * v, 0, -Math.cos(w.heading) * v); q.push = v > 0.25 && v < 2.2 ? 1 : 0; q.brake = q.tuck = q.edge = q.steer = q.latAcc = q.yawRate = 0; this.d.world.normal(g.x, g.z, q.normal);
      if (left < 0.12 || left > c.total / 2) { t.phase = 'viaje'; t.t = 0; t.a.set(w.pos.x, w.pos.y, w.pos.z); this.d.sound.knock(0.2); } return;
    }
    const s = c.seat(pod, t.seat), k = Math.min(1, t.t / 0.55), e = k * k * (3 - 2 * k); w.act = 'silla'; w.low = s.bar; w.heading = s.h; w.pos.set(t.a.x + (s.x - t.a.x) * e, t.a.y + (s.y - 0.60 - t.a.y) * e, k < 1 ? t.a.z + (s.z - t.a.z) * Math.max(e, 0.5) : s.z);
    const left = c.toLeave(pod); if (left < 30) this.hurry = false; c.rate = damp(c.rate, this.hurry ? 6 : 1, 3, dt); if (Math.abs(c.rate - 1) < 0.02) c.rate = 1;
    if (t.t > 2 && left < 0.15) { const h = s.h; w.low = 0; w.act = 'stand'; this.set('ski'); q.reset(s.x, s.z, h); q.vel.set(Math.sin(h) * 3.4, 0, -Math.cos(h) * 3.4); this.d.chase.snap(q); this.d.chase.cam.position.y += 1.5; this.d.hud.note('Gira a la derecha: Los Enebros y La Solana', 5); }
  }
  private rideStep(dt: number) {
    if (this.trip!.pod !== undefined) return this.chairStep(dt);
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
  center() { if (this.med.active) this.med.first = !this.med.first; else this.d.chase.center(); }
  // ---------------------------------------------------------------- radio
  /** Botón de radio: contesta, elige la respuesta marcada o abre las opciones que tienen sentido ahora. */
  radio() {
    const { hud } = this.d; if (this.free || hud.open) return;
    if (hud.asking) { hud.pick(); return; }
    this.radioT = 2.2;
    if (this.ringing) { this.answered = true; return; }
    if (!this.bag) { this.say('Central', 'Primero equípate, Alfa. Tu taquilla es la cuatro, la roja.'); return; }
    this.menu();
  }
  /** Lo que dices tú: se transmite y se ve. */
  tell(t: string) { this.radioT = 2.6; this.d.hud.say('Tú', t, true); }
  private menu() {
    const m = this.mission, near = m && this.dist(m.x, m.z) < 14, o: { label: string; sub?: string; run(): void }[] = [], n = this.ops.active.length;
    const board = { label: n ? `Ver las incidencias (${n})` : 'Ver los avisos', run: () => this.offers() };
    if (!m) {
      o.push({ label: 'Pedir un aviso', run: () => { this.tell('Central, Alfa disponible.'); const i = this.ops.pending[0]; if (i) this.call(i); else this.callT = Math.min(this.callT, 2.5); } }, board, { label: 'Estado de la estación', run: () => { this.tell('Central, ¿cómo va la estación?'); this.say('Central', `${this.skiers.open ? 'Telecabina abierta al público.' : 'Telecabina cerrada al público, en marcha para el personal.'} ${this.storm > 0.2 ? 'Ventisca en cotas altas.' : 'Sin cambios en las pistas.'} ${n ? 'Tenemos incidencias abiertas.' : 'Ninguna incidencia abierta.'}`); } });
      if (this.kit < 3) o.push({ label: 'Pedir material', run: () => { this.tell('Central, voy justo de material.'); if (this.dist(BASE.x, BASE.z) < 120) this.say('Central', 'Lo tienes en el almacén de la base.'); else { this.kit = 3; this.say('Apoyo', 'Te he dejado una bolsa completa en la próxima camilla.'); } } });
    } else {
      o.push({ label: 'Repetir la situación', run: () => { this.tell('Central, repite la situación.'); this.say('Central', 'Repito.', ...m.call, `${m.place}.`); } }, board);
      if (this.calm !== null) o.push({ label: 'Estado del paciente', run: () => { const c = this.calm ?? 80; this.tell(c > 70 ? 'Paciente consciente y estable.' : c > 35 ? 'Paciente consciente, molesto por el traslado.' : 'El paciente empeora.'); this.say('Central', c > 70 ? 'Recibido. Avisamos al equipo médico.' : 'Recibido. Baja el ritmo y vigílalo.'); } });
      if (m.evac !== 'cuerda' && m.evac !== 'vuelo' && !this.sled.by && !this.sled.loaded && Math.hypot(this.sled.pos.x - m.x, this.sled.pos.z - m.z) > 60) o.push({ label: 'Pedir apoyo con la camilla', run: () => { this.tell('Central, necesito una camilla en el punto.'); this.support(m); } });
      if (near && this.calm !== null && m.evac === 'camilla' && !this.vanWant) o.push({ label: 'Pedir ambulancia en el valle', run: () => this.wantVan() });
      if (near && m.evac !== 'heli' && m.evac !== 'vuelo') o.push({ label: 'Pedir helicóptero', run: () => { this.tell('Central, ¿puede venir el helicóptero?'); this.say('Central', 'Negativo: la camilla llega antes y el paciente lo permite. Lo dejamos libre para algo grave.'); } });
      if (!this.sled.loaded && !this.lift.active && this.mode !== 'fly' && !this.air.busy && !this.amb.busy) o.push({ label: 'Ceder el aviso a otro equipo', run: () => { this.tell('Central, no puedo seguir con este aviso.'); this.drop(); } });
    }
    this.d.hud.ask('Central', m ? 'Adelante, Alfa.' : 'Aquí Central. Te escucho.', o, { sec: 14 });
  }
  /** Deja el aviso: lo cubre otro equipo y tú sigues donde estás. */
  private drop() {
    const i = this.inc, b = this.d.base.lift; b.resume(); this.rope.visible = false; this.d.chase.up = 0; this.flags.forEach((f) => (f.visible = false)); if (this.heliFor === 'Alfa') { this.heli.recall(); this.heliFor = null; } this.clear();
    if (i) {
      i.ctx = undefined; if (i.mission.evac === 'cuerda') { this.ops.set(i, 'CANCELADA', null, 'Avería resuelta por mantenimiento'); this.say('Central', 'Recibido. La avería la resuelve mantenimiento.'); }
      else { this.ops.set(i, 'PENDIENTE', null); const t = this.nearest(i); if (t) { this.say('Central', 'Recibido. Lo cubre otro equipo.'); this.assign(i, t); } else { i.due = this.ops.t + 20; this.say('Central', 'Recibido. No quedan equipos libres. El aviso queda pendiente.'); } }
    }
    this.callT = Math.max(this.callT, 40);
  }
  private clear() { this.lift.cancel(); if (this.med.off || this.med.active) this.med.stow(); this.mission = null; this.inc = null; this.script = null; this.stepActs = []; this.target = null; this.calm = null; this.stormTo = 0; this.sig = 0; this.beaconAt = null; this.staged = null; this.taking = null; this.ringing = false; this.d.hud.ring(false); this.goal(this.bag ? 'De patrulla. Esquía o espera un aviso' : 'Equípate en tu taquilla'); }
  /** Por qué no se puede acudir desde aquí, o null. */
  private blocked(m: Mission) {
    if (m.moto && !this.onMoto && this.dist(BASE.x, BASE.z) > 140) return 'hace falta la moto, en la base';
    if (m.evac === 'cuerda' && this.pos.z < m.z - 30) return 'está por encima y la telecabina no funciona';
    return null;
  }

  // ---------------------------------------------------------------- incidencias
  /** Lista de incidencias de la jornada y, debajo, avisos de la temporada que se pueden pedir. */
  offers(tabs = false) {
    const act = this.ops.active, back = act.map((i) => ({ label: `${i.type}`, sub: `N.º ${i.id} · ${this.state(i)} · ${i.mission.place}`, run: () => this.consult(i) }));
    const free = MISSIONS.filter((m) => !act.some((i) => i.mission === m)), next = free.find((m) => !this.done[m.id] && !this.blocked(m)), stay = this.inc ? this.stuck() : null;
    this.d.hud.sheet('Avisos', act.length ? 'Toca una incidencia para consultarla, acudir o asignarla.' : next ? 'Ninguna incidencia abierta. Puedes elegir un aviso.' : 'Puedes repetir cualquier aviso.', [...back, ...[...free].sort((a, b) => (a === next ? -1 : b === next ? 1 : 0)).map((m) => { const no = stay ?? this.blocked(m); return { label: m.title, sub: `Prioridad ${m.prio}. ${m.place}${no ? `. Ahora no: ${no}` : this.done[m.id] ? ` · resuelto en ${mmss(this.done[m.id])}` : ''}`, off: !!no, run: () => { this.tell('Central, Alfa acude al aviso.'); this.begin(m); } }; })], { tabs: tabs ? this.tabs('avisos') : undefined });;
  }
  private state(i: Incident) { return `${i.prio === 'máxima' ? 'PRIORIDAD MÁXIMA' : `prioridad ${i.prio}`} · ${i.state}${i.by ? ` · ${i.by}` : ''}`; }
  /** Ficha de una incidencia, con lo que se puede hacer con ella. */
  consult(i: Incident) {
    const mine = this.inc === i, no = mine ? null : (this.inc ? this.stuck() : null) ?? this.blocked(i.mission), early = i.state === 'PENDIENTE' || i.state === 'ASIGNADA' || i.state === 'EN CAMINO', o: { label: string; sub?: string; off?: boolean; run(): void }[] = [];
    if (!mine && live(i)) o.push({ label: this.inc ? 'Dejar lo mío y acudir' : 'Acudir', sub: no ? `Ahora no: ${no}` : !early ? 'Otro equipo ya está con el paciente' : i.ctx ? 'Se retoma donde la dejaste' : undefined, off: !!no || !early, run: () => { this.tell('Central, Alfa acude al aviso.'); this.take(i); } });
    if (live(i)) for (const t of this.teams) { const why = i.by === t.name ? 'ya lo lleva' : !t.free ? 'ocupado con otro aviso' : !this.able(i.mission) ? 'solo puede hacerlo Alfa' : !early ? 'ya se está atendiendo' : null; o.push({ label: `Asignar a ${t.name}`, sub: why ?? `Libre, ${t.phase}`, off: !!why || (mine && !!this.stuck()), run: () => { this.tell(`Central, que salga ${t.name}.`); i.sent = true; if (mine) { this.clear(); i.ctx = undefined; } this.assign(i, t); } }); }
    o.push({ label: 'Volver a la lista', run: () => this.offers() });
    const s = this.ops.t - i.born, left = i.state === 'PENDIENTE' && isFinite(i.left) ? mmss(i.left) : '';
    this.d.hud.sheet(i.type, `${i.mission.place}. ${i.mission.call.join(' ')}`, o, { stats: [['Número', String(i.id)], ['Prioridad', i.prio], ['Estado', i.state.toLowerCase()], ['Equipo', i.by ?? 'sin asignar'], ['Avisado', `${i.clock}, hace ${mmss(s)}`], ['Pacientes', String(Math.max(1, i.patients.length))], ...(left ? [[i.prio === 'baja' ? 'Se cierra solo en' : 'Empeora en', left] as [string, string]] : []), ...(i.vehicles.length ? [['Vehículos', i.vehicles.join(', ')] as [string, string]] : [])] });
  }
  /** Lo que impide soltar el aviso actual, o null si se puede cambiar. */
  private stuck() { return this.med.off || this.med.active ? 'tienes la mochila en la nieve' : this.cross.on ? 'tus esquís señalan el accidente' : this.sled.loaded ? 'llevas al paciente en la camilla' : this.heliFor === 'Alfa' || this.mode === 'fly' ? 'el helicóptero está en marcha' : this.vanWant || this.taking || this.amb.busy && this.amb.patient === this.patient ? 'el transporte ya viene' : this.rope.visible ? 'estás descolgando a los pasajeros' : this.travel ? 'espera un momento' : null; }
  /** Bravo y Charlie van en moto con camilla: ni descuelgan cabinas ni embarcan en el vuelo de rescate. */
  private able(m: Mission) { return !m.job && !m.op && m.evac !== 'cuerda' && m.evac !== 'vuelo'; }
  private nearest(i: Incident) { return this.able(i.mission) ? this.teams.filter((t) => t.free).sort((a, b) => Math.hypot(a.where.x - i.x, a.where.z - i.z) - Math.hypot(b.where.x - i.x, b.where.z - i.z))[0] ?? null : null; }
  /** Abre una incidencia: la persona ya está en su sitio, vaya quien vaya. */
  open(m: Mission): Incident {
    const i = this.ops.open(m, this.d.day.clock); i.due = this.ops.t + 45; if (!this.able(m) && !m.job) i.left = m.op ? 900 : Infinity; // solo Alfa puede: se espera a que quiera
    if (m.job) { layJob(this, i); dress(this, i); } else if (m.evac !== 'cuerda') { this.lay(i); if (m.op) dress(this, i); } if (m.prio === 'máxima') this.emergency(i); return i;
  }
  private kin: (o: (typeof CLOTHES)[number]) => Person;
  /** Persona libre de verdad: ni en un aviso abierto ni a la vista esperando a que la recojan. */
  body(list: Person[]) {
    const used = (q: Person) => this.ops.active.some((i) => i.patients.includes(q) || i.friends.includes(q)) || q === this.amb.patient || q === this.air.patient || q === this.clinic.patient;
    let p = list.find((q) => !q.on && !used(q)); if (!p && list.length < 7) list.push((p = this.grow(list.length))); p ??= list.find((q) => !used(q) && !this.seen(q.pos.x, q.pos.z)) ?? list.find((q) => !used(q)) ?? list[0]; return p;
  }
  private lay(i: Incident) {
    const m = i.mission, p = this.body(this.hurtP), fall = this.fall(m.x, m.z); i.patients = [p]; p.resize(m.size ?? 1); if (m.buried) { p.place(m.x, m.z, fall + Math.PI / 2, 'lie'); p.on = false; return; }
    p.place(m.x, m.z, m.evac === 'vuelo' ? 2.2 : fall + Math.PI / 2, m.evac === 'vuelo' ? 'hurt' : m.need === 'manta' ? 'sit' : m.need === 'collarin' ? 'lie' : 'hurt'); if (p.act === 'sit') p.pos.y -= 0.42; // sentado en la nieve
    if (m.friend) { const f = this.body(this.pals); i.friends = [f]; f.place(m.x + Math.sin(fall) * -1.9 + 0.7, m.z + Math.cos(fall) * 1.9, fall + Math.PI, 'wave'); }
  }
  /** Central llama a Alfa; si no contesta en un par de segundos, habla igualmente. */
  call(i: Incident) { this.calling = i; this.ringing = true; this.answered = false; this.callFor = 2.6; this.d.hud.ring(true); this.goal('Central llama por radio'); this.ringT = 2.4; this.d.sound.tone(LEVEL[i.prio] >= 2 ? 'urge' : 'ring'); }
  calling: Incident | null = null; private callFor = 0;
  private incoming(i: Incident) {
    const { hud } = this.d, m = i.mission, idle = () => { this.asked = null; this.goal('De patrulla. Esquía o espera un aviso'); }, t = this.able(m) ? this.teams.filter((q) => q.free) : []; if (i.state !== 'PENDIENTE') { idle(); return; }
    this.asked = i; hud.ask('Central', `Patrulla Alfa, aquí Central. ${m.call.join(' ')} ${m.place}. Prioridad ${i.prio}. Confirma disponibilidad.`, [
      { label: 'Recibido, voy para allá', run: () => { this.tell('Alfa recibido. Vamos para allá.'); this.told = true; this.take(i); } },
      ...t.map((q) => ({ label: `Que salga ${q.name}`, run: () => { this.tell(`Central, que salga ${q.name}.`); i.sent = true; this.assign(i, q); idle(); } })),
      ...(t.length ? [] : [{ label: 'Ahora no puedo', run: () => { this.tell('Central, ahora no puedo.'); this.say('Central', 'Entendido. El aviso queda pendiente.'); i.due = this.ops.t + 280; idle(); } }])], { sec: 26, end: () => { i.due = this.ops.t + (t.length ? 0 : 200); idle(); }, prio: i.prio === 'máxima' ? PRIO.critica : PRIO.mision });
  }
  private told = false; /** incidencia por la que Central espera respuesta */ asked: Incident | null = null;
  /** Un equipo de apoyo se hace cargo. */
  assign(i: Incident, t: Team) {
    if (!t.free || !live(i)) return; const old = this.teams.find((q) => q.inc === i); if (old) old.recall();
    this.ops.set(i, 'ASIGNADA', t.name); i.ctx = undefined; const { air } = this.d.hud, say = (w: string, x: string) => this.d.hud.say(w, x, false, PRIO.mision); air.drop((l) => l !== air.now && l.who === t.name && l.prio === PRIO.equipos); // lo que iba a decir ya no viene a cuento
    say('Central', `${t.name}, aquí Central. ${i.mission.call[0]} ${i.mission.place}.`); say(t.name, `Recibido, Central. ${t.name} sale hacia el punto.`); t.go(i);
  }
  /** El jugador se hace cargo. Lo que tuviera entre manos queda pendiente, tal como estaba. */
  take(i: Incident) {
    if (this.inc === i) return; if (this.inc) this.suspend(); const { hud } = this.d; hud.drop(); this.teams.find((t) => t.inc === i)?.recall(); this.mate.on = this.mate.on && this.seen(this.mate.pos.x, this.mate.pos.z);
    if (i.mission.evac === 'cuerda' && !i.mission.job && !i.patients.length) i.patients = [this.body(this.hurtP), this.body(this.pals)];
    this.patient = i.patients[0] ?? this.hurtP.find((q) => !q.on) ?? this.hurtP[0]; this.friend = i.friends[0] ?? i.patients[1] ?? this.pals.find((q) => !q.on) ?? this.pals[0]; if (!this.sled.loaded || !i.ctx) this.sled.load(false);
    this.inc = i; this.mission = i.mission; this.ringing = false; this.calling = this.asked = null; hud.ring(false); this.ops.set(i, 'ASIGNADA', 'Alfa'); const c = i.ctx as Ctx | undefined; i.ctx = undefined;
    if (c) { Object.assign(this, { calm: c.calm, time: c.time, falls: c.falls, wrong: c.wrong, lost: c.lost, sig: c.sig, stormTo: c.stormTo, stepActs: c.stepActs, at: c.at, memo: c.memo, plot: 'rescate', script: c.script ?? this.rescue(i.mission, false) }); this.goalText = c.goal; hud.goal(c.goal); this.target = c.target; if (this.calm !== null) this.ops.set(i, 'EN ATENCIÓN'); this.say('Central', 'Recibido, Alfa. Retomas el aviso donde lo dejaste.'); return; }
    if (!this.loading) this.onStat?.('inicio', i.mission.id);
    this.time = 0; this.falls = this.wrong = this.lost = 0; this.topSpeed = 0; this.calm = null; this.vanWant = false; this.at = 0; this.memo = {}; this.plot = 'rescate'; this.script = this.rescue(i.mission, this.told); this.told = false;
  }
  private suspend() {
    const i = this.inc!; i.ctx = { script: this.script!, calm: this.calm, time: this.time, falls: this.falls, wrong: this.wrong, lost: this.lost, sig: this.sig, stormTo: this.stormTo, stepActs: this.stepActs, goal: this.goalText, target: this.target, at: this.at, memo: this.memo } satisfies Ctx;
    if (this.d.hud.open) this.d.hud.close(true); this.ops.set(i, 'PENDIENTE', null); i.due = this.ops.t + 25; const k = i.ctx; this.clear(); i.ctx = k;
  }
  /** Siguiente aviso: primero los de la temporada que se pueden atender desde aquí; si no hay, uno cercano. */
  skip: string[] = []; rounds = 0; /** pruebas: solo esta categoría */ only: number | null = null;
  roam(r: number) { return { z: Math.max(-1120, roamZ(this.pos, r)), h: this.rounds % 2 ? 1 : -1 }; }
  /** Operación especial: con la radio encima, sin nada entre manos y dentro de su ventana. Una por jornada y solo si salió en el sorteo. */
  private specials() {
    const s = this.special, o = s.op && OPS.find((q) => q.op === s.op), h = this.d.day.hour; if (!o || s.state !== 'espera') return; if (h > o.to + 0.5) { s.state = 'pasada'; return; }
    if (h < s.at || !this.bag || this.mission || this.script || this.siren || this.ringing || this.ops.active.length || this.travel || this.mode === 'fly' || this.mode === 'ride' || this.d.hud.open || this.d.hud.asking) return; if (this.launchOp(s.op!)) s.state = 'activa';
  }
  /** Abre la operación en el mundo y avisa como cualquier otra incidencia. */
  launchOp(op: Op) { const m = stageOp(this, op); if (op !== 'cierre' && this.seen(m.x, m.z)) return null; if (m.triage) m.ids = crowdOf(this, m); return this.raise(m); }
  /** Cierra un servicio que ya no tiene sentido. */
  close(text: string) { const i = this.inc; this.d.hud.note(text, 5); if (i) this.ops.set(i, 'CANCELADA', null, text); this.stepActs = []; this.clear(); this.callT = Math.max(this.callT, 30); }
  /** Cierre total: todas las cuerdas puestas y remontes sin público hasta dentro de dos horas. */
  lockdown(on: boolean) { const I = this.d.infra; for (const q of I.gates) if (on) I.hand.set(q.run.id, true); else I.hand.delete(q.run.id); this.locked = on ? this.d.day.hour + 2 : 0; }
  private choose(): Mission | null {
    const open = (m: Mission) => this.ops.list.some((i) => i.mission === m), busy = !!this.mission || !!this.script;
    if (!busy) { const m = MISSIONS.find((q) => !this.done[q.id] && !open(q) && !this.skip.includes(q.id) && !this.blocked(q) && this.dist(q.x, q.z) > 130 && (this.dist(BASE.x, BASE.z) < 140 || q.z < this.pos.z - 60 || q.evac === 'vuelo')); if (m && !this.seen(m.x, m.z)) return m; }
    // aviso suelto: ni encima de otro ni delante de quien mira
    const n = this.rounds, hour = this.d.day.hour, bad = new Set<number>(), fit = (i: number) => this.only !== null ? i === this.only : !bad.has(i) && !(CASES[i].job && (busy || this.ops.active.some((q) => q.mission.job === CASES[i].job))); for (let k = 0; k < 16; k++) { const h = Math.sin((n * 12 + k) * 12.9898 + 4.1) * 43758.5453, r = h - Math.floor(h), z = busy || k > 6 ? -170 - r * 930 : roamZ(this.pos, r), c = this.only ?? kindFor(n, hour, fit), m = CASES[c].job ? stageJob(this, c, r) : caseAt(c, z, ((n + k) % 2 ? 1 : -1) * (0.35 + 0.35 * r), n); if (!m) { bad.add(c); if (this.only !== null) return null; continue; } if (this.ops.active.some((i) => Math.hypot(i.x - m.x, i.z - m.z) < 90) || this.seen(m.x, m.z) || this.dist(m.x, m.z) < 45) continue; this.rounds++; return m; }
    return null;
  }
  /** Entra un aviso nuevo y Central decide a quién llama. */
  raise(m: Mission | null = this.choose()): Incident | null {
    if (!m) return null; const i = this.open(m), { hud, sound } = this.d;
    if (!this.mission && !this.script && this.mode !== 'fly' && !hud.open && !hud.asking && !this.travel) { if (i.id % 3 === 2) this.chat('Remontes', 'Remontes a Central. Vemos a alguien caído en la pista.'); this.call(i); return i; }
    if (i.prio !== 'máxima') { if (LEVEL[i.prio] > 1) sound.tone('urge'); hud.say('Central', `Nuevo aviso. ${m.call[0]} ${m.place}. Prioridad ${i.prio}.`, false, PRIO.equipos); i.due = this.ops.t + 9; return i; }
    // emergencia grave con Alfa ocupada: se le pregunta, pero nadie espera por ello
    i.due = this.ops.t + 14; const t = this.teams.filter((q) => q.free); if (!hud.asking && t.length) hud.ask('Central', 'Alfa, ¿a quién enviamos?', [...t.map((q) => ({ label: `Que salga ${q.name}`, run: () => { this.tell(`Central, que salga ${q.name}.`); this.assign(i, q); } })), ...(this.stuck() || this.blocked(m) ? [] : [{ label: 'Voy yo y dejo esto', run: () => { this.tell('Alfa recibido. Vamos para allá.'); this.told = true; this.take(i); } }])], { sec: 12, prio: PRIO.critica });
    return i;
  }
  chat(who: string, text: string) { this.d.hud.say(who, text, false, PRIO.equipos); }
  // ---- emergencia general
  /** sirena y girofaros en marcha por una incidencia concreta */ siren: { i: Incident; t: number; horn: boolean } | null = null;
  emergency(i: Incident) {
    const { hud, sound } = this.d; this.siren = { i, t: 0, horn: true }; hud.alarm('Emergencia · prioridad máxima', `${i.type}. ${i.mission.place}`); sound.tone('urge');
    hud.say('Central', `Atención a todas las patrullas. Emergencia de prioridad máxima. ${i.mission.call[0]} ${i.mission.place}.`, false, PRIO.critica);
    if (this.dist(BASE.x, BASE.z) < 130) hud.say('Megafonía', 'Emergencia en pista. Equipos de rescate, a los vehículos.', false, PRIO.critica);
    this.teams.forEach((t) => t.scramble()); this.crew[0].act = 'radio'; this.crew[1].act = 'stand';
  }
  private crewBack() { if (!this.crew) return; this.crew[0].act = 'stand'; this.crew[1].act = 'work'; }
  private alarmTick(dt: number) {
    const a = this.siren, b = this.d.base.alarm; if (!a) { b.on = 0; return; } a.t += dt; b.on = 1; const s = a.i.state, rolling = s !== 'PENDIENTE' && s !== 'ASIGNADA';
    // la bocina calla cuando alguien ha salido; los girofaros siguen hasta que hay un equipo con el paciente
    a.horn = a.t < 12 || (a.t < 45 && !rolling); this.crew[1].face(dt, -2.0);
    if (a.t > 10) this.d.hud.alarm('Emergencia · prioridad máxima', `${a.i.type}. ${a.i.mission.place} · ${a.i.by ? `${a.i.by}, ` : ''}${s.toLowerCase()}`);
    if (!live(a.i) || s === 'EN ATENCIÓN' || s === 'EVACUACIÓN' || a.t > 200) { this.siren = null; b.on = 0; this.d.hud.alarm(null); this.teams.forEach((t) => t.release()); this.crewBack(); this.chat('Central', 'Fin de la alarma general. Gracias a todos.'); }
  }
  /** Reparto, evolución y ritmo de los avisos. Corre siempre, haya o no una misión en marcha. */
  private operations(dt: number) {
    const { hud } = this.d, say = (t: string) => this.chat('Central', t);
    for (const e of this.ops.tick(dt)) {
      const m = e.inc.mission;
      if (e.kind === 'cancela') { if (m.job === 'silla') this.d.base.chair.running = true; if (m.job === 'obstaculo') this.hazard = null; say(`Aviso cancelado. ${m.place}. ${e.inc.mission.job || e.inc.mission.op ? e.inc.result : 'La persona se ha levantado y sigue por su cuenta.'}`); const sp = m.job === 'velocidad' ? this.skiers.list.find((q) => q === e.inc.patients[0]) : null; if (sp) { sp.rush = 0; continue; } for (const p of [...e.inc.patients, ...e.inc.friends]) { p.act = 'stand'; p.pos.y = this.d.world.height(p.pos.x, p.pos.z); const v = this.skiers.list.find((q) => q === p); if (v && v.state === 'herido') { if (v.spill.skis.length) { v.state = 'recoge'; v.t = 0; v.spill.carryRest(); } else { v.state = 'prepara'; v.t = 4.5; v.act = 'work'; } } } }
      else if (e.inc.prio === 'máxima' && !this.siren) this.emergency(e.inc); else say(`Atención. El aviso pendiente empeora. ${m.place}. Prioridad ${e.inc.prio}.`);
    }
    for (const t of this.teams) t.tick(dt, this.pos); this.heliDesk(); this.alarmTick(dt); hud.count(this.ops.pending.length);
    if (this.calling && this.calling.state !== 'PENDIENTE') { this.calling = null; if (this.ringing) { this.ringing = false; hud.ring(false); } }
    for (const i of this.ops.pending) {
      if (this.ops.t < (i.due ?? 0) || i === this.calling) continue;
      const t = this.nearest(i); if (t) { this.assign(i, t); continue; }
      const idle = this.bag && !this.mission && !this.script && !this.ringing && !hud.asking && !hud.open && this.mode !== 'fly' && !this.travel; i.due = this.ops.t + (idle ? 90 : 12);
      if (idle && !this.blocked(i.mission)) this.call(i); else if (!i.warned && this.able(i.mission)) { i.warned = true; say('No quedan equipos libres. El aviso queda pendiente.'); }
    }
    this.specials(); if (!this.bag || this.travel) return;
    if (this.crash && this.dist(this.crash.x, this.crash.z) < 60) this.callT = Math.max(this.callT, 8); // hay un herido delante: primero se comunica ese
    if ((this.callT -= dt) <= 0) { const n = this.ops.active.length; if (this.ringing || hud.open || !room(this.rate, n, this.ops.pending.length) || !this.raise()) this.callT = 5; else this.callT = this.pause(n + 1); }
    // charla de fondo entre puestos cuando no pasa nada
    if ((this.chatT -= dt) <= 0) { this.chatT = 55 + ((this.chats * 37) % 60); if (!this.siren && !hud.asking && !hud.talking && this.ops.active.length < 2) { const c = CHAT[this.chats++ % CHAT.length]; hud.say(c[0], c[1], false, PRIO.charla); if (hud.air.now?.text === c[1]) this.chat('Central', c[2]); } }
  }
  /** Cambia el ritmo de los avisos; el que ya está en cuenta atrás se acorta si ahora tocan antes. */
  pacing(rate: Rate, every: number) { this.rate = rate; this.every = every; this.callT = Math.min(this.callT, every); }
  chatT = 38; chats = 0;
  private pause(open: number) { const h = Math.sin((this.ops.list.length + 1) * 78.233 + this.shifts) * 43758.5453; return wait(this.every, open, this.teams.filter((t) => t.free).length, h - Math.floor(h)); }

  // ---- helicóptero compartido: un servicio cada vez
  heliFor: Unit | null = null; heliTo = { x: 0, z: 0 };
  private heliFree() { return !this.heliFor && this.heli.free && this.air.state === 'dentro'; }
  private heliDesk() {
    if (!this.heliFor || this.heliFor === 'Alfa') return; const h = this.heli;
    if (h.landed && this.air.state === 'dentro') { this.air.arrive(this.airBay(this.heliTo)); this.chat('Piloto', 'En tierra. La tripulación baja con la camilla.'); }
    else if (this.air.done) { this.heliFor = null; h.hospital(); this.chat('Piloto', 'Paciente a bordo. Despegamos hacia el hospital.'); }
  }
  /** Lo que los equipos de apoyo pueden pedir al resto del juego. */
  private host(name: Unit): Host {
    const g = this; return {
      world: this.d.world, tracks: this.d.tracks, near: (x, z) => this.d.phys.near(x, z), seen: (x, z, f) => this.seen(x, z, f), clinic: this.clinic, clinicTaken: () => this.taking === this.clinic,
      people: () => [this.pos, ...this.around0(this.teams.find((t) => t.name === name)?.pos ?? this.pos, 25), ...this.skiers.list.filter((q) => q.state === 'esqui').map((q) => q.pos), ...this.teams.filter((t) => t.name !== name && t.aboard && !(t.pos.z > 18 && t.pos.x < -10)).map((t) => t.pos)],
      say: (who, ...t) => this.chat(who, t.join(' ')), state: (i, s, r) => { this.ops.set(i, s, name, r ?? null); if (s === 'RESUELTA') { this.helped++; if (i.sent) this.earn(`${i.id}:coordina`, 25, `${name}, bien coordinado`, 'helps'); this.chat('Central', `Recibido, ${name}. Aviso cerrado.`); } },
      heli: (i, at) => { if (!g.heliFree()) return false; g.heliFor = name; g.heliTo = { ...at }; const q = g.findFlat(at.x, at.z); g.heli.send(q.x, q.z); g.chat('Central', 'Recibido. El helicóptero sale hacia vosotros.'); void i; return true; },
      heliState: () => (g.heliFor !== name ? 'fuera' : g.air.state === 'espera' ? 'espera' : g.air.patient ? 'recoge' : 'viene'), heliTake: (p, at) => this.air.take(p, at, () => {}, () => {}),
    };
  }
  /** avisos resueltos por los otros equipos */ helped = 0;
  private wantVan() { if (this.van.loan) { this.van.reset(); this.amb.hide(); } this.vanWant = true; this.inc?.vehicles.push('Ambulancia'); this.tell('Central, necesito una ambulancia en el valle, junto al puesto médico.'); this.say('Central', 'Recibido. Ambulancia en camino al punto de recogida del valle.'); this.van.call(); }
  /** Un equipo de apoyo deja la camilla junto al accidentado. Solo aparece cuando no se la puede ver llegar de la nada. */
  private support(m: Mission) { this.staged = m; this.say('Apoyo', this.kit > 0 ? 'Recibido, subo la camilla. Os espero allí.' : 'Recibido, subo la camilla y material de repuesto.'); }
  staged: Mission | null = null; vanWant = false;
  seen(x: number, z: number, far = 190) { const c = this.d.chase.cam, dx = x - c.position.x, dz = z - c.position.z, d = Math.hypot(dx, dz); if (d < 14) return true; if (d > far) return false; c.getWorldDirection(this.v); return (dx * this.v.x + dz * this.v.z) / d > 0.2; }
  fall(x: number, z: number) { const w = this.d.world; return Math.atan2(-(w.height(x + 2, z) - w.height(x - 2, z)), w.height(x, z + 2) - w.height(x, z - 2)); }
  private stage() {
    const m = this.staged; if (!m || this.sled.by || this.sled.loaded || this.seen(m.x, m.z) || this.seen(this.sled.pos.x, this.sled.pos.z, 60)) return;
    const f = this.fall(m.x, m.z), s = Math.sin(f), c = -Math.cos(f); this.sled.place(m.x - c * 3.4, m.z + s * 3.4, f); this.mate.place(m.x - c * 4.6 + s * 0.6, m.z + s * 4.6 + c * 0.6, f - Math.PI / 2); if (this.kit < 1) this.kit = 1; this.staged = null;
  }
  /** Recoge lo que ya no hace falta, pero nunca a la vista del jugador. */
  private tidy() {
    const m = this.mission, gone = (q: Person) => { if (q.on && !this.seen(q.pos.x, q.pos.z)) { q.on = false; q.tilt = null; } };
    if (!this.sled.stock && !this.sled.loaded && !this.lift.active && !this.seen(this.sled.pos.x, this.sled.pos.z, 60)) { this.sled.stock = true; this.sled.show(); }
    const held = (q: Person) => this.ops.active.some((i) => i.patients.includes(q) || i.friends.includes(q)); for (const q of [...this.hurtP, ...this.pals, ...this.skiers.list.filter((v) => v.state === 'herido')]) if ((q !== this.patient && q !== this.friend || !m) && !held(q)) if (!(this.amb.patient === q && this.van.here) && !(this.air.patient === q && this.air.root.visible) && !(this.clinic.patient === q && this.clinic.busy)) gone(q);
    if (!this.ops.active.some((i) => i.mission.job === 'baliza' || i.mission.job === 'obstaculo' || i.mission.op === 'alud')) { const P = this.props; this.hazard = null; for (const o of [...P.poles, P.trunk, P.slide, P.probe]) if (o.visible && !this.seen(o.position.x || this.propAt.x, o.position.z || this.propAt.z)) o.visible = false; }
    if (!m) { gone(this.mate); const s = this.sled; if (!s.by && !s.loaded && Math.hypot(s.pos.x - SLED0.x, s.pos.z - SLED0.z) > 4 && !this.seen(s.pos.x, s.pos.z, 120) && !this.seen(SLED0.x, SLED0.z, 90)) s.place(SLED0.x, SLED0.z, SLED0.h);
      { const q = this.spare; if (Math.hypot(q.x - SPARE.x, q.z - SPARE.z) > 1 && !this.seen(q.x, q.z, 120) && !this.seen(SPARE.x, SPARE.z, 90)) this.putSpare(SPARE.x, SPARE.z, SPARE.h); }
      const o = this.moto; if (!this.onMoto && Math.hypot(o.pos.x - MOTO0.x, o.pos.z - MOTO0.z) > 4 && !this.seen(o.pos.x, o.pos.z, 120) && !this.seen(MOTO0.x, MOTO0.z, 90)) o.place(MOTO0.x, MOTO0.z, MOTO0.h);
      if (this.flags[0].visible && !this.seen(this.flags[0].position.x, this.flags[0].position.z)) this.flags.forEach((f) => (f.visible = false)); for (const k of this.marks.list) if (k.visible && !this.seen(k.position.x, k.position.z)) k.visible = false; }
  }
  /** Acude a un aviso concreto; si aún no existía, se abre. */
  begin(m: Mission) { const i = this.ops.active.find((q) => q.mission === m) ?? this.open(m); if (this.inc === i) this.clear(); this.take(i); }
  // ---- por dónde entra y sale cada equipo
  clinicBay(): Bay { const k = this.d.base.clinic, x = AID.x + 3 - 1 - 0.25; return { x, z: AID.z, dx: -1, dz: 0, deck: 0.05, deep: 2.9, wait: 3.0, door: (v) => { k.want = v; }, gap: () => k.open }; }
  private deck: Deck = null!;
  vanBay(): Bay { const r = this.van.rear, h = this.van.heading; return { ...r, x: r.x + Math.cos(h) * VAN_AXIS, z: r.z + Math.sin(h) * VAN_AXIS, deck: VAN.deck - VAN.sit, deep: 2.0, wait: 3.1, door: (v) => { this.van.want[0] = this.van.want[1] = v; }, gap: () => Math.min(...this.van.van.doors), root: this.van.van.root, van: this.deck }; }
  /** Por la corredera del lado donde espera el paciente. */
  airBay(to: { x: number; z: number }): Bay { const h = this.heli, s = Math.sin(h.heading), c = -Math.cos(h.heading), e = (to.x - h.pos.x) * -c + (to.z - h.pos.z) * s >= 0 ? 1 : -1, k = e > 0 ? 1 : 3; return { x: h.pos.x - c * 0.95 * e + s * 0.75, z: h.pos.z + s * 0.95 * e + c * 0.75, dx: -c * e, dz: s * e, deck: 0.62, deep: -2.3, wait: 4.6, door: (v) => { h.doors[k] = v; }, gap: () => h.craft.doors[k], root: h.root, slide: true }; }
  private hm = new THREE.Matrix4();
  /** Ambulancia, tripulación y puesto médico: avanzan solos, haya o no un aviso delante. */
  private crews(dt: number) {
    const { van, amb, air, clinic, heli } = this; van.care = amb.state === 'viaja' || amb.done; if (van.loan && !van.mine && this.mission?.job !== 'traslado' && !this.ops.active.some((i) => i.mission.job === 'traslado') && !this.seen(van.pos.x, van.pos.z)) { van.reset(); amb.hide(); } van.advance(dt, this.d.tracks); van.solid(); this.fleet.on = !this.free; this.fleet.update(dt, this.d.day.hour, this.pos, this.onRoad(), this.d.tracks, (x, z) => this.seen(x, z, 120)); this.fleet.solid();
    if (van.here && !van.loan && amb.state === 'dentro') amb.arrive(this.vanBay());
    if (van.parked && amb.state === 'viaja' && this.mission && this.vanWant) { amb.open(this.vanBay()); this.say('Ambulancia', 'Ambulancia en el punto de recogida. Preparamos la camilla.'); }
    { const k = this.d.base.clinic; k.open += clamp(k.want - k.open, -0.9 * dt, 0.9 * dt); }
    amb.update(dt); air.update(dt); clinic.update(dt);
    if (amb.done && !van.loan) { if (van.parked) van.depart(); else if (!van.here) { if (amb.patient) { amb.patient.on = false; amb.patient = null; } amb.hide(); } }
    this.heliAt.copy(this.hm); this.hm.makeRotationFromEuler(this.he.set(heli.nose, -heli.heading, heli.bank, 'YXZ')).setPosition(heli.pos); if (air.done && !heli.onGround) air.carry(this.hm, this.heliAt); if (air.done && (heli.atBase || (heli.away > 0 && heli.landed))) { if (air.patient) { air.patient.on = false; air.patient = null; } air.hide(); }
    if (clinic.done && (this.clinicT += dt) > 9) { this.clinicT = 0; clinic.arrive(this.clinicBay()); }
  }
  private heliAt = new THREE.Matrix4(); private he = new THREE.Euler(); clinicT = 0;

  // ---------------------------------------------------------------- guion
  goalText = '';
  /** Pregunta por radio dentro del guion; devuelve qué se ha contestado (-1 si nadie contesta). */
  *talk(who: string, text: string, opts: string[], sec = 1e9): Generator<void, number, void> { let r = -2; this.d.sound.tone('ring'); this.d.hud.ask(who, text, opts.map((label, i) => ({ label, run: () => { this.tell(label.endsWith('.') ? label : `${label}.`); r = i; } })), { sec, end: () => { r = -1; } }); while (r === -2) { if (!this.d.hud.asking && r === -2) r = -1; yield; } return r; }
  goal(t: string, at: { x: number; z: number; y?: number; label?: string; r?: number } | null = null) { this.goalText = t; this.d.hud.goal(t); this.target = at ? { label: this.mission?.title ?? 'Aviso', ...at } : null; }
  say(who: string, ...t: string[]) { for (const x of t) this.d.hud.say(who, x); }
  stepActs: Action[] = [];
  /** último paso terminado del guion en marcha y sus datos: con esto se retoma una partida guardada */ at = 0; memo: Memo = {}; plot: 'rescate' | 'barrido' | null = null;
  mark(n: number) { this.at = Math.max(this.at, n); }
  *act(a: Action): Script { let ok = false; const b = { ...a, prio: a.prio ?? 5, run: () => { ok = true; a.run(); } }; this.stepActs = [b]; while (!ok) yield; this.stepActs = []; }
  *wait(f: () => boolean): Script { while (!f()) yield; }
  dist(x: number, z: number) { return Math.hypot(this.pos.x - x, this.pos.z - z); }
  spot(id: string) { return SPOTS.find((s) => s.id === id)!; }

  /** Atención de rodillas junto al paciente: valorar, mochila, material, recoger. `a` y `b`: pasos del guion al valorar y al terminar. */
  private *care(m: Mission, a: number, b: number): Script {
    const p = this.patient, med = this.med, at = () => ({ x: m.x, z: m.z });
    while (this.at < b) {
      const done = !!this.memo.treated;
      if (!med.active) {
        if (done && !med.off) break; const g = done ? 'Vuelve a por tu mochila' : this.at < a ? 'Arrodíllate junto al accidentado' : 'Vuelve junto al accidentado'; if (this.goalText !== g) this.goal(g, at());
        this.stepActs = [{ x: p.pos.x, z: p.pos.z, r: 2.6, label: done ? 'Arrodillarte a recoger' : 'Arrodillarte a su lado', prio: 5, run: () => this.kneel(p, m) }]; yield; continue;
      }
      this.stepActs = []; if (done && !med.off && !med.busy) { med.rise(); while (med.active) yield; break; }
      const g = this.at < a ? 'Valora al accidentado' : done ? (med.open ? 'Cierra la mochila' : 'Ponte la mochila') : !med.off ? 'Quítate la mochila y déjala en la nieve' : !med.open ? 'Abre la mochila' : `«${m.finding}» Elige el material`; if (this.goalText !== g) this.goal(g, at()); yield;
    }
    this.stepActs = []; this.mark(b); this.onSave?.('puerta');
  }
  private kneel(p: Person, m: Mission) { const o = this.med.others; o.length = 0; for (const q of [...this.folk, ...this.skiers.list]) if (q.on && q !== p && this.dist(q.pos.x, q.pos.z) < 6) o.push(q.pos); o.push(this.sled.pos); this.med.pack.skis = this.packed.visible; this.med.stock = this.kit > 0; this.med.begin(p, m); this.hintK || this.d.hud.note(this.d.hud.touch ? 'Desliza a los lados para elegir' : 'Izquierda y derecha para elegir, V cambia la vista', 4); this.hintK = true; }
  private hintK = false;
  /** Opciones de rodillas: las da la mochila; valorar y colocar se hacen manteniendo el botón. */
  private cares(): Care[] { const m = this.mission, med = this.med; if (!m) return [{ label: 'Levantarte', run: () => void med.rise() }]; if (this.at < (m.evac === 'vuelo' ? 7 : 3)) return [{ label: 'Valorar', hold: 3.4, run: () => this.assess(m) }]; return med.options(this.memo.treated ? 0 : this.kit, !!this.memo.treated); }
  private assess(m: Mission) { const f = this.friend; if (m.friend) f.act = 'stand'; this.say(HURT(m), m.finding); this.d.sound.tone('ok'); this.mark(m.evac === 'vuelo' ? 7 : 3); }
  /** El paciente ya lo lleva puesto: ¿era lo que necesitaba? */
  private applied(k: Kit) {
    const m = this.mission; if (!m) return; if (k === m.need) { this.kit = Math.max(0, this.kit - 1); this.memo.treated = true; this.calm = Math.min(100, (this.calm ?? 80) + 14); this.d.sound.tone('ok'); this.say(HURT(m), m.after); if (!this.wrong) this.earn(`${m.id === 'ronda' ? this.inc?.id : m.id}:cura`, 30, 'Atención acertada'); }
    else { this.wrong++; this.calm = Math.max(20, (this.calm ?? 80) - 12); this.d.sound.tone('no'); this.d.hud.note(m.wrong || 'No es lo que necesita.', 3); this.med.undo(k); }
  }
  /** Antes de marcharse se recogen los esquís que señalaban el accidente. */
  private *collect(): Script { const c = this.cross; if (!c.on && !c.busy) return; this.goal('Recoge tus esquís', { x: c.x, z: c.z, label: 'Esquís' }); while (c.on || c.busy) yield; }

  // ---------------------------------------------------------------- trayectoria
  /** Cada hecho se paga una vez: la clave lleva la partida, el turno y la incidencia. */
  private earn(key: string, xp: number, why: string, kind?: Kind) { if (this.free || this.loading) return; const g = this.career.award(`${this.career.epoch}:${this.shifts}:${key}`, xp, why, kind); if (g) { if (g.level) this.onStat?.('nivel', String(g.level)); this.cheer(g); } }
  private cheer(g: Gain) { const c = this.career, b = c.bar; this.d.hud.gain(`+${g.xp} XP`, g.why, b ? { label: `Nivel ${c.level}`, now: b.now, need: b.need } : undefined); if (!g.level) return; const o = g.opens; this.d.hud.gain(`Nivel ${g.level}`, o.length ? `Ya puedes conseguir: ${o.slice(0, 2).map((q) => `${SLOTS[q.slot].toLowerCase()} ${q.name.toLowerCase()}`).join(' y ')}${o.length > 2 ? ` y ${o.length - 2} más` : ''}` : g.up ?? 'Sigue así', undefined, () => this.d.sound.tone('level')); if (g.up) { this.d.hud.gain('Ascenso', g.up); this.dress(); } }
  private walked = { x: 0, z: 0, d: 0 };
  /** Patrullar y revisar pistas: cuenta lo recorrido de verdad, no los traslados. */
  private patrol() {
    const p = this.pos, w = this.walked, d = Math.hypot(p.x - w.x, p.z - w.z); w.x = p.x; w.z = p.z; if (this.free || !this.bag || (this.mode !== 'ski' && !this.onMoto) || d > 6) return;
    { const t = (this.career.tour.sectores ??= []), i = SECTORS.indexOf(sectorAt(p.x, p.z)); if (!t.includes(i)) { t.push(i); if (t.length === SECTORS.length) this.earn('sectores', 60, 'Los cinco sectores, recorridos', 'inspections'); } }
    const c = this.career; if ((c.dist += d) >= 1500) { c.dist -= 1500; this.earn(`ronda${++c.laps}`, 10, 'De patrulla'); } if ((w.d += d) < 8 || this.mode !== 'ski') return; w.d = 0;
    for (const h of runsNear(p.x, p.z)) if (h.d < h.h) this.seenRun(CUT[h.run].id, h.s / CUT[h.run].len, CUT[h.run].name); const k = pisteAt(p.z); if (Math.abs(p.x - k[0]) < k[1] && p.z < 10 && p.z > FINISH_Z) this.seenRun('vaguada', (10 - p.z) / (10 - FINISH_Z), 'La Vaguada');
  }
  private seenRun(id: string, u: number, name: string) { const t = (this.career.tour[id] ??= []), i = Math.min(9, Math.floor(u * 10)); if (t.includes(i)) return; t.push(i); if (t.length === 8) this.earn(`revisa:${id}`, 40, `${name}, revisada`, 'inspections'); }
  /** Perfil de patrullero. */
  profile(tabs = false) {
    const c = this.career, n = c.next, b = c.bar, t = c.total; this.d.input.release();
    this.d.hud.sheet(this.name || 'Patrullero', `${c.title}, nivel ${c.level}. ${n ? `${n.name} en el nivel ${n.level}.` : 'Has llegado a lo más alto.'}`, [], { tabs: tabs ? this.tabs('perfil') : undefined, bar: b ? { label: `Nivel ${c.level}`, now: b.now, need: b.need } : { label: `Nivel ${c.level}`, now: 1, need: 1 }, stats: [['Experiencia total', `${nf(c.xp)} XP`], ['Créditos', nf(c.credits)], ['Rescates', nf(t.rescues)], ['Sin fallos', nf(t.clean)], ['Revisiones', nf(t.inspections)], ['Ayudas', nf(t.helps)], ['Jornadas', nf(t.days)], ['Equipo conseguido', `${c.count} de ${GEAR.filter((g) => g.cost).length}`], ...c.log.slice(0, 4).map(([w, x]) => [w, `+${x} XP`] as [string, string])] });
  }
  /** Almacén, vestuario y garaje: ver, conseguir y ponerse cada cosa donde toca. */
  shop(at: Place) {
    const c = this.career; this.d.input.release(); const T = { almacen: 'Almacén', vestuario: 'Vestuario', garaje: 'Garaje' }[at]; if (PLACES[at].length === 1) { this.rack(PLACES[at][0], at); return; }
    this.d.hud.sheet(T, `Nivel ${c.level}. Tienes ${nf(c.credits)} créditos. El material médico no cuesta nada.`, PLACES[at].map((s) => ({ label: SLOTS[s], sub: c.using(s).name, run: () => this.rack(s, at) })));
  }
  private rack(s: Slot, at: Place) {
    const c = this.career, back = { label: PLACES[at].length > 1 ? 'Volver' : 'Cerrar', run: () => { if (PLACES[at].length > 1) this.shop(at); } };
    this.d.hud.sheet(SLOTS[s], `Nivel ${c.level}. Tienes ${nf(c.credits)} créditos.`, [...GEAR.filter((g) => g.slot === s).map((g) => {
      const on = c.using(s) === g, no = c.why(g.id), how = g.about ? `${g.about}. ` : '';
      return { label: g.name, sub: how + (on ? 'En uso' : c.has(g.id) ? 'Tuyo' : no ? `${nf(g.cost)} créditos. ${no}` : `Conseguir por ${nf(g.cost)} créditos`), off: on || !!no, run: () => { if (c.has(g.id)) c.wear(g.id); else { if (!c.buy(g.id)) return; if (s === 'moto') this.onStat?.('vehiculo', g.id); } this.d.sound.tone('ok'); if (s === 'moto') this.bring(); else { this.dress(); this.rack(s, at); } this.onSave?.('puerta'); } };
    }), back]);
  }
  /** La moto elegida sale del garaje por su sitio: si la otra está fuera, hay que devolverla antes. */
  private bring() {
    const c = this.career, g = c.using('moto'); if (c.bike === g.id) return; const q = this.moto.pos, home = Math.hypot(q.x - MOTO0.x, q.z - MOTO0.z) < 45 && !this.onMoto && this.sled.by !== 'moto';
    if (!home) { this.d.hud.note('La tendrás en el garaje al devolver la moto que está fuera', 5); return; }
    this.go(() => { c.bike = g.id; this.moto.place(MOTO0.x, MOTO0.z, MOTO0.h); this.dress(); this.syncMoto(1); this.d.hud.note(`${g.name}: lista en su plaza del garaje`, 4); });
  }
  /** cambia la moto pendiente cuando la otra vuelve a su plaza */ private swapBike() { const c = this.career, g = c.using('moto'); if (c.bike === g.id || this.onMoto || this.sled.by === 'moto' || this.d.hud.open) return; const q = this.moto.pos; if (inGarage(q.x, q.z) && this.dist(q.x, q.z) > 6) { c.bike = g.id; this.moto.place(MOTO0.x, MOTO0.z, MOTO0.h); this.dress(); this.syncMoto(1); } }
  private motoSkin!: THREE.Mesh; private worn0 = '';
  /** Aplica los colores del equipo elegido a lo que lleva el jugador y a su moto. */
  dress() {
    const c = this.career, [k, u, h, b, p, v, w, f] = (['esquis', 'uniforme', 'casco', 'mochila', 'pantalon', 'gafas', 'guantes', 'botas'] as Slot[]).map((s) => c.using(s)), m = gear(c.bike)!, id = [k, u, h, b, m, p, v, w, f].map((g) => g.id).join() + c.rank; this.moto.feel = m.feel ?? {}; this.d.phys.feel = k.feel ?? {}; if (id === this.worn0) return; const was = this.worn0.split(','); this.worn0 = id;
    this.d.model.dye({ jacket: u.c[0], second: u.c[1], pants: p.c[0] ?? u.c[2], lens: v.c[0], gloves: w.c[0], boots: f.c[0], helmet: h.c[0], stripe: h.c[1], pack: b.c[0], ski: k.c[0] }); this.d.model.insignia(c.rank);
    if (was[0] !== k.id) { const g = skisGeometry(k.c[0]); this.packed.geometry = this.kitSkis.geometry = g; this.med.skin(g); } if (was[3] !== b.id) this.med.paint(b.cost ? b.c[0] : 0x23262b); if (was[4] !== m.id) this.motoSkin.geometry = snowmobileGeometry(m.c[0]);
  }

  *rescue(m: Mission, told = false): Script {
    const w = this.d.world, i = this.inc!; const st = (s: Incident['state']) => { if (this.inc === i) this.ops.set(i, s); };
    if (this.at) { /* se retoma: nadie repite el aviso */ } else if (told) this.say('Central', 'Recibido, Alfa. El aviso es tuyo.'); else this.say('Central', ...m.call, `${m.place}. Prioridad ${m.prio}. El aviso es tuyo.`); this.stormTo = m.storm ?? 0;
    const p = this.patient, f = this.friend;
    if (m.job) { yield* job(this, m); return; }
    if (m.evac === 'cuerda') { yield* this.cabin(m); return; }
    if (m.evac === 'vuelo') { yield* this.airlift(m); return; }
    // ---- equipo
    if (this.at < 1) {
    if (!this.bag) { const s = this.spot('locker'); this.goal('Coge tu mochila en la taquilla', { ...s, label: 'Taquilla' }); yield* this.wait(() => this.bag); }
    const home = () => this.dist(BASE.x, BASE.z) < 140;
    if (this.kit < 1) { if (home()) { const s = this.spot('stock'); this.goal('Coge el material de rescate en el almacén', { ...s, label: 'Material' }); yield* this.wait(() => this.kit > 0); } else { this.kit = 1; this.say('Apoyo', 'Te dejo material en el punto.'); } }
    if (this.sled.by) { /* ya la lleva enganchada */ } else if (!m.moto && !home()) this.support(m);
    else if (m.moto) {
      this.goal('Sube a la moto en el garaje', { x: this.moto.pos.x, z: this.moto.pos.z, label: 'Moto' });
      while (!this.onMoto) yield;
      this.goal('Acerca la moto a la camilla y engánchala', { x: this.sled.pos.x, z: this.sled.pos.z, label: 'Camilla' });
      while (this.sled.by !== 'moto') yield;
    } else {
      this.goal('Engancha la camilla y sal esquiando', { x: this.sled.pos.x, z: this.sled.pos.z, label: 'Camilla' });
      while (!this.sled.by && !this.staged && this.dist(m.x, m.z) > 60) yield;
    }
    this.mark(1); st('EN CAMINO'); }
    // ---- aproximación
    if (m.triage && this.at < 2) yield* triage(this, m);
    if (m.buried && this.at < 2) { yield* dig(this, m); this.mark(2); }
    if (this.at < 2) {
    if (m.search) {
      const a = { x: m.x + 21, z: m.z + 26 };
      this.goal('Busca con el receptor: sigue la señal', { ...a, r: m.search, label: 'Zona de búsqueda' });
      this.sig = 0.01;
      while (this.dist(m.x, m.z) > 13) yield;
      this.sig = 0; this.d.sound.tone('ok'); this.d.hud.note('¡Ahí está!'); if (p.act === 'sit') this.say(HURT(m), '¡Aquí! ¡Estoy aquí!');
      this.goal('Acércate y para a su lado', { x: m.x, z: m.z });
    } else {
      this.goal(`Llega hasta el aviso: ${m.place.toLowerCase()}`, { x: m.x, z: m.z });
      if (m.z > this.pos.z + 90 && this.mode !== 'ride') this.d.hud.note('Está más arriba: la telecabina te sube', 4);
      while (this.dist(m.x, m.z) > 24) yield;
      this.goal('Frena y para a su lado', { x: m.x, z: m.z });
    }
    while (this.dist(m.x, m.z) > 7 || this.speed > 2.4) yield;
    this.mark(2); }
    // ---- valoración
    if (this.at < 3) {
    this.goal('Valora al accidentado', { x: m.x, z: m.z }); st('EN ATENCIÓN');
    if (m.friend && this.calm === null) this.say('Compañero', 'Menos mal que has llegado. Está ahí.');
    this.calm ??= 82;
    }
    yield* this.care(m, 3, 4);
    let lz: { x: number; z: number } | null = this.memo.lz ?? null;
    if (this.at < 5) { if (m.evac === 'ambulancia' || m.evac === 'heli') yield* this.transport(m); this.mark(5); }
    if (m.evac === 'heli' && this.at < 7) {
      // ---- zona de aterrizaje: llano despejado cerca
      if (this.at < 6) {
      while (!this.heliFree()) { this.goal('Espera: el helicóptero termina otro servicio', { x: m.x, z: m.z }); yield; } this.heliFor = 'Alfa'; i.vehicles.push('Helicóptero');
      lz = this.memo.lz = this.findFlat(m.x, m.z); this.memo.flags = 0;
      this.say('Central', 'Recibido. El helicóptero despega ya. Marca la zona de aterrizaje con las cuatro balizas.'); this.heli.send(lz.x, lz.z); this.mark(6); }
      for (let i = this.memo.flags ?? 0; i < 4; i++) {
        const a = (i / 4) * 6.283 + 0.78, x = lz!.x + Math.cos(a) * 7.5, z = lz!.z + Math.sin(a) * 7.5;
        this.goal(`Marca la zona de aterrizaje (${i} de 4)`, { x, z, label: 'Baliza' });
        yield* this.act({ x, z, r: 2.2, label: 'Clavar baliza', hold: 0.8, act: 'work', run: () => { const b = this.flags[i]; b.position.set(x, w.height(x, z), z); b.rotation.y = a; b.visible = true; this.memo.flags = i + 1; } });
      }
      this.goal('Aléjate de las balizas mientras aterriza', { x: m.x, z: m.z });
      while (!this.heli.landed) yield;
      this.air.arrive(this.airBay(m)); this.say('Piloto', 'En tierra. La tripulación baja con la camilla.'); this.mark(7);
    }
    // ---- a la camilla
    if (this.at < 8) {
    this.goal('Sube al paciente a la camilla', { x: m.x, z: m.z });
    let far = ''; // el marcador señala la camilla hasta que la llevas contigo; entonces, al paciente
    for (;;) {
      const close = Math.hypot(this.sled.pos.x - p.pos.x, this.sled.pos.z - p.pos.z) < 8;
      const has = this.sled.by ? 'si' : 'no'; if (!close && far !== has) { far = has; this.goal('Trae la camilla junto al paciente', this.sled.by ? { x: m.x, z: m.z } : { x: this.sled.pos.x, z: this.sled.pos.z, label: 'Camilla' }); }
      if (close || this.sled.loaded) break; yield;
    }
    this.goal('Sube al paciente a la camilla', { x: m.x, z: m.z });
    if (!this.sled.loaded) {
      yield* this.act({ x: p.pos.x, z: p.pos.z, r: 2.8, label: 'Subir a la camilla', hold: 0.8, act: 'stand', run: () => {} }); if (this.sled.by === 'mano') this.sled.by = null;
      // ayuda quien esté con él: su compañero o quien ha subido la camilla
      const help = [f, this.mate].find((q, n) => (n || m.friend) && q.on && q !== p && Math.hypot(q.pos.x - p.pos.x, q.pos.z - p.pos.z) < 14) ?? null, tell: Partial<Record<Step, string>> = { llega: help ? 'Entre los dos: tú a la cabeza' : 'Estás solo: arrástralo hasta la camilla', arropa: 'Arrópalo con la manta', ata: 'Abrocha las tres correas' };
      this.held = 0; this.busy = null; this.goal('Sube al paciente a la camilla', null); this.lift.begin(p, this.sled, help, () => this.sled.load(true), (k) => { const g = tell[k]; if (g) this.goal(g, null); }); while (this.lift.active) yield;
    }
    st('EVACUACIÓN'); if (!i.vehicles.includes('Camilla')) i.vehicles.push('Camilla'); this.mark(8); }
    yield* this.collect();
    // ---- traslado
    // el destino puede cambiar por el camino si pides una ambulancia
    const team = () => (lz ? this.air : this.vanWant ? this.amb : this.clinic), where = () => { if (lz) { const q = this.airBay(m); return { x: q.x + q.dx * 7, z: q.z + q.dz * 7, label: 'Helicóptero' }; } return this.vanWant ? { ...PICKUP, label: 'Ambulancia' } : { ...DOORSTEP, label: 'Puesto médico' }; };
    if (this.at < 9) {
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
    const crew = (this.taking = team()); if (crew === this.amb && !this.van.parked) { this.goal('Espera a la ambulancia', to); this.say('Ambulancia', this.van.left / 9 > 45 ? 'Llegamos en un par de minutos.' : 'Llegamos en menos de un minuto.'); }
    while (crew.state !== 'espera') yield;
    yield* this.act({ x: this.sled.pos.x, z: this.sled.pos.z, r: 6, label: lz ? 'Entregar a la tripulación' : 'Entregar al equipo médico', hold: 1.2, modes: ['walk', 'ski', 'drive'], act: 'stand', run: () => {} });
    this.memo.crew = crew === this.air ? 'air' : crew === this.amb ? 'amb' : 'clinic'; this.mark(9); }
    const crew = this[this.memo.crew ?? 'clinic']; if (this.at < 10) { this.taking = crew;
    if (this.sled.by === 'ski' && this.mode === 'ski') this.skisOff(); this.sled.by = null;
    yield* this.deliver(crew, () => ({ x: this.sled.pos.x, z: this.sled.pos.z, h: this.sled.heading }), () => this.sled.load(false)); this.mark(10); }
    if (this.at < 11) { if (this.kit < 3) { this.kit = 3; this.d.hud.note('El equipo médico te repone el material'); }
    if (lz) { if (m.friend) this.friend.act = 'stand'; this.say('Piloto', 'Paciente a bordo. Despegamos hacia el hospital.'); this.heli.hospital(); this.heliFor = null; this.goal('Aléjate del helicóptero', null); let t = 0; while (t < 9) { t += this.dt; yield; } }
    else if (crew === this.amb) { this.say('Ambulancia', 'Paciente a bordo. Salimos hacia el hospital.'); while (this.van.parked) yield; let t = 0; while (t < 5) { t += this.dt; yield; } } this.mark(11); }
    yield* this.report(m);
    this.finish(m);
  }
  /** Decidir el transporte por radio. Central explica por qué no si no es el adecuado. */
  private *transport(m: Mission): Script {
    const heli = m.evac === 'heli', opts = ['Necesito una ambulancia en el valle', 'Necesito el helicóptero en el punto', 'Lo bajo yo hasta el puesto médico']; this.goal('Pide por radio el transporte adecuado', { x: m.x, z: m.z });
    for (;;) {
      const r = yield* this.talk('Central', 'Alfa, ¿cómo está el paciente y qué transporte necesitas?', opts); if (r === (heli ? 1 : 0)) break; if (r < 0) { yield; continue; }
      this.say('Central', heli ? 'Con posible lesión de cuello no conviene bajarlo por la pista. Pide el helicóptero.' : r === 1 ? 'El helicóptero queda reservado para casos graves. Con una pierna inmovilizada, por carretera.' : 'Necesita radiografía en el hospital. Mejor que lo espere una ambulancia abajo.'); while (this.d.hud.talking) yield;
    }
    if (!heli) { if (this.van.loan) { this.van.reset(); this.amb.hide(); } this.vanWant = true; this.inc?.vehicles.push('Ambulancia'); this.van.call(); this.say('Central', 'Recibido. Ambulancia en camino. Os espera en el valle, junto al puesto médico.'); }
  }
  /** El equipo recoge al paciente; termina con él dentro y la puerta cerrada. */
  private *deliver(crew: Handover, at: () => { x: number; z: number; h: number }, lift: () => void): Script {
    const p = this.patient; this.goal('Quédate a su lado mientras lo recogen', null); if (crew.patient !== p) { /* si no, se retoma a medias */ if (crew !== this.air) this.say('Sanitario', 'Hola. Lo pasamos a nuestra camilla y lo vemos dentro.');
    while (crew.state !== 'espera') yield; crew.take(p, at(), lift, () => { if (crew === this.clinic) p.on = false; }); } while (!crew.done) yield; this.taking = null; this.calm = this.calm === null ? null : Math.max(this.calm, 1);
  }
  private *report(m: Mission): Script { const c = this.calm ?? 90; yield* this.talk('Central', 'Alfa, dame el parte final.', [c > 60 ? 'Paciente entregado, consciente y estable' : 'Paciente entregado. Ha sufrido en el traslado', 'Entregado sin novedad. Sigo de patrulla'], 25); void m; this.say('Central', 'Recibido, Alfa. Aviso cerrado. Buen trabajo.'); }

  /** Salida en helicóptero: embarque, vuelo, atención en la ladera y regreso a la base. El piloto es automático. */
  private *airlift(m: Mission): Script {
    const h = this.heli, p = this.patient, [lx, lz] = m.lz!;
    const i = this.inc!, st = (s: Incident['state']) => { if (this.inc === i) this.ops.set(i, s); };
    const afar = (this.memo.afar ??= this.dist(BASE.x, BASE.z) > 140);
    if (this.at < 1) {
    if (!this.bag) { const s = this.spot('locker'); this.goal('Coge tu mochila en la taquilla', { ...s, label: 'Taquilla' }); yield* this.wait(() => this.bag); }
    while (!this.heliFree()) { this.goal('Espera: el helicóptero termina otro servicio'); yield; } this.heliFor = 'Alfa'; i.vehicles.push('Helicóptero');
    if (this.kit < 1) { if (afar) { this.kit = 1; this.say('Piloto', 'Llevo material de sobra a bordo.'); } else { const s = this.spot('stock'); this.goal('Coge el material de rescate en el almacén', { ...s, label: 'Material' }); yield* this.wait(() => this.kit > 0); } }
    this.mark(1); }
    if (afar && this.at < 2) { // recogida donde estés
      if (!this.memo.to) { while (!h.atBase) { this.goal('Espera: el helicóptero termina otro servicio'); yield; }
      const q = this.findFlat(this.pos.x, this.pos.z); this.memo.to = q; h.send(q.x, q.z); this.say('Piloto', 'Recibido. Te recojo ahí mismo. Busca el llano que te marco y mantente apartado.'); }
      const q = this.memo.to; this.goal('Ve al punto de recogida', { ...q, label: 'Recogida' }); while (!h.landed) yield; this.mark(2);
    }
    const get = function* (this: Game, first: boolean): Script {
      // sirve cualquiera de las dos correderas: se abre la del lado por el que llegas
      let e = 0, ok = false; const label = first ? 'Sube al helicóptero' : 'Sube otra vez al helicóptero';
      while (!ok) {
        const k = this.hside(); if (k !== e) { e = k; h.doors[1] = h.doors[3] = 0; const near = this.doorway(1.75, e); this.goal(label, { ...near, label: 'Helicóptero' }); this.stepActs = [{ ...near, r: 1.9, label: 'Subir al helicóptero', prio: 8, run: () => { ok = true; this.board(); } }]; }
        const q = this.doorway(1.75, e); void q; yield;
      }
      this.stepActs = [];
      this.goal('Subes a bordo', null); while (!this.boarding.ready) yield;
    };
    const ride = function* (this: Game, at: { x: number; z: number; label: string }, done: () => boolean): Script {
      let last = ''; while (!done()) { const s = HELI_TEXT[h.state]; if (s !== last) { last = s; this.goal(s, at); } yield; }
    };
    if (this.at < 3) { if (!afar && !h.atBase) { this.goal('Espera a que el helicóptero se pose y pare', { x: h.pos.x, z: h.pos.z, label: 'Helicóptero' }); while (!h.atBase) yield; }
    yield* get.call(this, true);
    this.say('Piloto', 'Puertas cerradas. Arrancamos.'); h.send(lx, lz); st('EN CAMINO'); this.mark(3); }
    if (this.at < 4) { yield* ride.call(this, { x: m.x, z: m.z, label: 'Accidentado' }, () => h.landed);
    this.say('Piloto', 'Posados. Os espero con el rotor en marcha: salid agachados.'); this.mark(4); }
    if (this.at < 5) {
    this.goal('Baja del helicóptero', null);
    yield* this.act({ x: h.pos.x, z: h.pos.z, r: 9, modes: ['fly'], label: 'Bajar del helicóptero', prio: 8, run: () => this.alight() });
    this.goal('Llega hasta el accidentado', { x: m.x, z: m.z }); this.calm = 80; while (this.mode === 'fly') yield; this.mark(5); }
    if (this.at < 6) { this.goal('Llega hasta el accidentado', { x: m.x, z: m.z });
    while (this.dist(m.x, m.z) > 3.2) { if (this.air.state === 'dentro' && this.dist(h.pos.x, h.pos.z) > 5) this.air.arrive(this.airBay(m)); yield; }
    if (this.air.state === 'dentro') this.air.arrive(this.airBay(m)); st('EN ATENCIÓN'); this.mark(6); }
    yield* this.care(m, 7, 8);
    if (this.at < 9) { while (this.air.state !== 'espera') { this.goal('La tripulación trae la camilla', { x: m.x, z: m.z }); yield; }
    yield* this.act({ x: m.x, z: m.z, r: 3.4, label: 'Entregar a la tripulación', hold: 1.2, act: 'work', run: () => {} }); this.mark(9); }
    if (this.at < 10) { this.taking = this.air; yield* this.deliver(this.air, () => ({ x: p.pos.x, z: p.pos.z, h: p.heading }), () => {}); this.mark(10); }
    if (this.at < 11) { st('EVACUACIÓN'); yield* this.collect(); yield* get.call(this, false); if (this.kit < 3) this.kit = 3; this.mark(11); }
    const drop = this.memo.drop ?? (yield* this.talk('Piloto', 'Paciente a bordo. ¿Dónde te dejo de camino?', ['Déjame en la base', 'Déjame en la pista, tramo alto', 'Déjame en el valle'], 20));
    if (drop < 1) { if (this.at < 12) { this.say('Piloto', 'Volvemos a la base.'); h.back(); this.memo.drop = drop; this.mark(12); } if (this.at < 13) { yield* ride.call(this, { x: h.pos.x, z: h.pos.z, label: 'Base' }, () => !h.onGround); this.mark(13); } yield* ride.call(this, { ...HOME, label: 'Base' }, () => h.onGround); this.say('Equipo médico', 'Lo tenemos. Buen vuelo.'); this.goal('Baja del helicóptero', null); }
    else {
      const q = this.at >= 12 ? this.memo.to! : drop === 1 ? this.findFlat(pisteAt(-330)[0], -330) : { x: -48, z: -1236 }; if (this.at < 12) { this.say('Piloto', 'Hecho. Te dejo y sigo hacia el hospital.'); h.send(q.x, q.z); this.memo.to = q; this.memo.drop = drop; this.mark(12); }
      if (this.at < 13) { yield* ride.call(this, { ...q, label: 'Destino' }, () => !h.onGround); this.mark(13); } if (this.at < 14) { yield* ride.call(this, { ...q, label: 'Destino' }, () => h.landed); this.mark(14); }
      if (this.at < 15) { this.goal('Baja del helicóptero', null);
      yield* this.act({ x: h.pos.x, z: h.pos.z, r: 9, modes: ['fly'], label: 'Bajar del helicóptero', prio: 8, run: () => this.alight() }); while (this.mode === 'fly') yield; this.mark(15); }
      if (this.at < 16) { this.goal('Aléjate del helicóptero', null); while (this.dist(h.pos.x, h.pos.z) < 11) yield; h.doors[1] = 0; h.hospital(); this.mark(16); }
    }
    yield* this.report(m);
    this.finish(m);
  }

  /** Rescate de la telecabina parada. */
  private *cabin(m: Mission): Script {
    while (this.mode === 'ride') { this.goal(this.trip?.pod !== undefined ? 'Termina el viaje en el telesilla' : 'Termina el viaje y sal de la cabina'); yield; }
    const w = this.d.world, h = (this.memo.hang ??= this.d.base.lift.stopAt(m.z)), gx = h.x, gz = h.z, top = h.y - 4.0, i = this.inc!, [p, f] = i.patients;
    if (this.at < 1) { this.ops.set(i, 'EN CAMINO');
    if (!this.bag) { const s = this.spot('locker'); this.goal('Coge tu mochila en la taquilla', { ...s, label: 'Taquilla' }); yield* this.wait(() => this.bag); }
    if (this.kit < 1 && this.dist(BASE.x, BASE.z) > 140) { this.kit = 1; this.say('Apoyo', 'Dejo cuerdas y arneses debajo de la cabina.'); }
    if (this.kit < 1) { const s = this.spot('stock'); this.goal('Coge las cuerdas en el almacén', { ...s, label: 'Cuerdas' }); yield* this.wait(() => this.kit > 0); }
    this.mark(1); }
    if (this.at < 2) { this.goal('Ve hasta la cabina parada', { x: gx, z: gz, y: top + 1, label: 'Cabina' });
    while (this.dist(gx, gz) > 9 || this.speed > 2.4) yield;
    this.ops.set(i, 'EN ATENCIÓN'); this.say('Pasajera', '¡Estamos aquí arriba! Somos dos. No estamos heridos, pero hace mucho frío.'); this.mark(2); }
    if (this.at < 3) { this.goal('Asegura la cuerda debajo de la cabina', { x: gx, z: gz, label: 'Cuerda' });
    yield* this.act({ x: gx, z: gz, r: 2.8, label: 'Asegurar la cuerda', hold: 3, act: 'work', run: () => {} }); this.mark(3); }
    if (this.at < 4) { const gy = w.height(gx, gz); this.rope.visible = true; this.d.chase.up = 1;
    const who = [p, f]; this.ops.set(i, 'EVACUACIÓN');
    for (const i of [0, 1]) {
      if (i < (this.memo.who ?? 0)) continue; const q = who[i]; q.place(gx, gz, 0.6 + i, 'sit'); q.pos.y = top - 1.1; let k = this.memo.k ?? 0;
      const set = () => { q.pos.y = lerp(top - 1.1, gy - 0.35, k); this.rope.position.set(gx, q.pos.y + 1.2, gz); this.rope.scale.set(1, Math.max(0.1, top + 0.4 - q.pos.y - 1.2), 1); };
      set(); this.goal(`Baja a los pasajeros (${i} de 2)`, { x: gx, z: gz, label: 'Cuerda' });
      this.stepActs = [{ x: gx, z: gz, r: 4.5, label: 'Mantén para dar cuerda', hold: 1e9, act: 'work', prio: 5, run: () => {} }];
      while (k < 1) { if (this.held > 0 && this.cur === this.stepActs[0]) k = this.memo.k = Math.min(1, k + this.dt / 7); set(); yield; }
      this.stepActs = []; this.d.sound.tone('ok'); this.rope.scale.y = Math.max(0.1, top - gy - 1);
      this.rope.position.y = gy + 1; const side = i ? 2.4 : -2.4; q.pos.y = gy; q.act = 'stand';
      while (!q.go(this.dt, gx + side, gz + 1.6)) yield;
      q.heading = Math.atan2(this.pos.x - q.pos.x, -(this.pos.z - q.pos.z));
      this.say(i ? 'Pasajero' : 'Pasajera', i ? 'Tierra firme. Por fin.' : 'Gracias. Ahora mi padre, por favor.'); this.memo.who = i + 1; this.memo.k = 0;
    } this.mark(4); }
    if (this.at < 5) { this.rope.visible = false; this.d.chase.up = 0; this.goal('Comprueba que los dos están bien', { x: gx - 2.4, z: gz + 1.6, label: 'Pasajeros' });
    yield* this.act({ x: gx - 2.4, z: gz + 1.6, r: 2.8, label: 'Dar las mantas térmicas', hold: 2, act: 'stand', run: () => {} });
    this.mark(5); this.d.base.lift.resume(); this.say('Central', 'Avería resuelta. La telecabina vuelve a moverse. Buen trabajo, Alfa.'); }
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
  finish(m: Mission) {
    const { hud, sound } = this.d, t = this.time, old = this.done[m.id], once = m.id === 'ronda' || !!m.op, rec = !old || t < old;
    if (rec && !once) this.done[m.id] = t; this.jobs++; this.save(); this.onStat?.('fin', m.id); sound.tone('ok'); this.last = { id: m.id, t, calm: this.calm, falls: this.falls, wrong: this.wrong, lost: this.lost };
    { const id = this.inc?.id, ok = this.falls + this.wrong + this.lost === 0, aid = m.job && !m.op; { const k = this.career.worth(once ? m.title : m.id), night = G.uNight.value > 0.5, bad = (m.storm ?? 0) > 0.5; this.earn(`${id}:rescate`, (m.op ? 400 : aid ? { baja: 60, media: 90, alta: 130, máxima: 160 }[m.prio] : { baja: 120, media: 160, alta: 220, máxima: 300 }[m.prio]) * k * (night ? 1.25 : 1) * (bad ? 1.2 : 1), night ? `${m.title}, de noche` : bad ? `${m.title}, con tormenta` : m.title, aid ? 'helps' : 'rescues'); if (ok) this.earn(`${id}:limpio`, (aid ? 15 : 40) * k, aid ? 'Servicio sin fallos' : 'Rescate limpio', 'clean'); } }
    hud.note(`${m.op ? `Operación ${m.title} completada` : m.job ? 'Servicio completado' : this.falls + this.wrong + this.lost === 0 ? 'Rescate limpio' : 'Rescate completado'} · ${mmss(t)}${!once && old && rec ? `, mejor que ${mmss(old)}` : ''}`, 5);
    if (this.inc) this.ops.set(this.inc, 'RESUELTA', 'Alfa', `Entregado en ${mmss(t)}`); if (this.heliFor === 'Alfa') this.heliFor = null; this.clear(); this.callT = Math.max(this.callT, Math.min(50, this.every * 0.4)); this.skip = []; for (const i of this.ops.pending) i.due = Math.max(i.due ?? 0, this.ops.t + 8); this.onSave?.('rescate');
  }
  /** último aviso cerrado */ last: { id: string; t: number; calm: number | null; falls: number; wrong: number; lost: number } | null = null;

  // ---------------------------------------------------------------- puntos de la base
  private useSpot(id: string) {
    const { hud, sound, model } = this.d;
    if (id === 'map') this.map(); if (id === 'skis') this.shop('almacen'); if (id === 'wear') this.shop('vestuario'); if (id === 'garage') this.shop('garaje');
    if (id === 'radio') { this.radioT = 0; this.radio(); }
    if (id === 'locker') { this.bag = !this.bag || !!this.mission; model.setBag(this.bag); sound.tone('ok'); hud.note(this.bag ? 'Mochila, radio y arnés puestos' : 'Equipo guardado'); if (!this.mission) this.goal(this.bag ? 'De patrulla. Esquía o espera un aviso' : 'Equípate en tu taquilla'); this.callT = Math.min(this.callT, 5); }
    if (id === 'stock') { this.kit = 3; sound.tone('ok'); hud.note(this.mission?.evac === 'cuerda' ? 'Cuerdas y arneses en la mochila' : 'Material repuesto: férula, collarín, manta y vendaje', 2.6); }
    if (id === 'nurse') { const n = Object.keys(this.done).length; hud.sheet('Enfermería', n ? `Has traído a ${n === 1 ? 'una persona' : `${n} personas`} esta temporada. Todas se recuperan bien.` : 'Todo en calma. Las dos camas están libres.', [], { stats: MISSIONS.filter((m) => this.done[m.id]).map((m) => [m.title, mmss(this.done[m.id])] as [string, string]) }); }
    if (id === 'bunk') this.sleep();
    if (id === 'meal') { this.coffee++; sound.tone('ok'); hud.note(this.mission ? 'Un trago rápido: hay un aviso activo' : 'Caldo caliente. Buen provecho'); }
    if (id === 'rest' && !this.mission && !this.script && this.d.day.hour >= 16.75) { this.endDay(); return; }
    if (id === 'rest') { this.coffee++; hud.note(this.mission ? 'Ahora no: hay un aviso activo' : 'Un café junto a la estufa'); if (!this.mission) this.callT = Math.min(this.callT, 2.5); }
  }
  /** Puntos de uso del edificio central. */
  private use(u: { id: string; x: number; y: number; z: number }) {
    if (u.id === 'uniforme') this.shop('vestuario'); if (u.id === 'mapa') this.map(); if (u.id === 'botiquin') this.useSpot('stock');
    if (u.id === 'dormir') this.sleep({ x: this.walk.pos.x, z: this.walk.pos.z, h: this.walk.heading, y: u.y });
    if (u.id === 'parte') { const h = this.d.day.hour, on = this.town.staff('base', h); this.d.input.release(); this.d.hud.sheet('Turnos de hoy', `Son las ${this.d.day.clock}. De servicio en el edificio: ${on.length}.`, [], { stats: [...on.map((q) => [q.name, `${Math.floor(q.from)}:${q.from % 1 ? '30' : '00'} a ${Math.floor(q.to) % 24}:${q.to % 1 ? '30' : '00'}`] as [string, string]), ...this.teams.map((t) => [`Equipo ${t.name}`, t.phase] as [string, string])] }); }
  }
  private tabs(on: 'mapa' | 'perfil' | 'avisos' | 'estacion' | 'progreso') { return ([['mapa', 'Mapa', () => this.map()], ['avisos', 'Avisos', () => this.offers(true)], ['estacion', 'Estación', () => this.plant()], ['progreso', 'Progreso', () => this.progress()], ['perfil', 'Perfil', () => this.profile(true)]] as const).map(([id, label, run]) => ({ label, on: id === on, run })); }
  /** Tablet: estado de la estación, equipos y vehículos. */
  plant() {
    const { day, infra: I, base } = this.d, shut = RUNS.filter((r) => I.shut.has(r.id)).map((r) => r.name); this.d.input.release();
    const far = (x: number, z: number) => { const d = this.dist(x, z); return d < 1000 ? `a ${Math.round(d / 10) * 10} m` : `a ${(d / 1000).toFixed(1).replace('.', ',')} km`; }, H = this.heli;
    this.d.hud.sheet('Estación', '', [], { tabs: this.tabs('estacion'), stats: [['Hora', day.clock], ['Jornada', String(this.shifts + 1)], ['Tiempo', this.sky], ['Telecabina', base.lift.running ? this.skiers.open ? 'Abierta' : 'Solo personal' : 'Parada'], ['Pistas cerradas', shut.length ? shut.join(', ') : 'Ninguna'], ...(I.fail !== null ? [['Avería', `Luz en ${CIRCUITS[I.fail].name}`] as [string, string]] : []),
      ...this.teams.map((t) => [`Equipo ${t.name}`, t.free ? `Libre, ${t.phase}` : t.phase] as [string, string]), ...this.fleet.list.map((u) => [u.spec.short, u.mine || u.here ? u.state : `${u.state}, ${far(u.car.pos.x, u.car.pos.z)}`] as [string, string]), ['Tu moto', this.onMoto ? 'La llevas tú' : far(this.moto.pos.x, this.moto.pos.z)], ['Camilla', this.sled.by ? 'Enganchada' : far(this.sled.pos.x, this.sled.pos.z)], ['Helicóptero', H.atBase ? 'En el helipuerto' : this.heliFor ? `Con ${this.heliFor}` : 'En vuelo']] });
  }
  /** Plano: la montaña entera o la zona baja ampliada, con lo que pasa ahora mismo. */
  map(valley = this.pos.z < -1130 && this.pos.x > 40) {
    const { hud, infra: I, day, roofs } = this.d; if (hud.open || this.free) return; const o: MapDot[] = [], away = (x: number, z: number) => Math.hypot(x - BASE.x, z - BASE.z) > 60, H = this.heli;
    for (const i of this.ops.active) if (i !== this.inc) o.push({ x: i.x, z: i.z, hot: true, label: `${i.id}. ${i.by ?? 'Pendiente'}` }); if (I.fail !== null) { const b = I.boxes.find((q) => q.g === I.fail)!; o.push({ x: b.x, z: b.z, label: 'Avería de luz' }); }
    for (const t of this.teams) if (t.aboard && away(t.pos.x, t.pos.z)) o.push({ x: t.pos.x, z: t.pos.z, label: t.name }); for (const u of this.fleet.list) if (!u.mine) o.push({ x: u.car.pos.x, z: u.car.pos.z, label: valley || u.id === 'pisapistas' ? u.spec.short : '', car: true });
    if (this.van.here && !this.van.mine) o.push({ x: this.van.pos.x, z: this.van.pos.z, label: 'Ambulancia', car: true }); if (!H.atBase && this.mode !== 'fly') o.push({ x: H.pos.x, z: H.pos.z, label: 'Helicóptero', car: true }); if (!this.onMoto && away(this.moto.pos.x, this.moto.pos.z)) o.push({ x: this.moto.pos.x, z: this.moto.pos.z, label: 'Tu moto', car: true }); if (!this.sled.by && away(this.sled.pos.x, this.sled.pos.z)) o.push({ x: this.sled.pos.x, z: this.sled.pos.z, label: 'Camilla', car: true });
    hud.showMap({ x: this.pos.x, z: this.pos.z, heading: this.heading }, this.target, o, { tabs: this.tabs('mapa'), valley, shut: I.shut, houses: roofs, text: `${day.clock}. ${this.sky}. Jornada ${this.shifts + 1}. Estás en el sector ${sectorAt(this.pos.x, this.pos.z).name}.${I.shut.size ? ` ${I.shut.size === 1 ? 'Una pista cerrada' : `${I.shut.size} pistas cerradas`}.` : ''}`, opts: [{ label: valley ? 'Ver la montaña entera' : 'Ampliar la zona baja', run: () => this.map(!valley) }] });
  }
  /** el tiempo, en dos palabras */ private get sky() { const s = this.storm; return s > 0.6 ? 'Tormenta' : s > 0.25 ? 'Nieve y viento' : 'Despejado'; }
  /** Tablet: nivel, rango, experiencia y lo que se ha hecho en la jornada. */
  progress() {
    const c = this.career, n = c.next, b = c.bar, d = c.day, seen = c.tour.sectores ?? [], up = GEAR.filter((g) => g.cost && g.level > c.level).sort((a, b) => a.level - b.level).slice(0, 3); this.d.input.release();
    this.d.hud.sheet('Progreso', `${c.title}. ${n ? `Te faltan ${nf(n.left)} XP para ${n.name.toLowerCase()}, en el nivel ${n.level}.` : 'Has llegado a lo más alto.'}`, [], { tabs: this.tabs('progreso'), bar: b ? { label: `Nivel ${c.level}`, now: b.now, need: b.need } : { label: `Nivel ${c.level}`, now: 1, need: 1 }, stats: [['Nivel', `${c.level} de 100`], ['Rango', `${c.rank + 1} de ${RANKS.length}`], ['Experiencia total', `${nf(c.xp)} XP`], ['XP de hoy', `${nf(d.xp)} XP`], ['Rescates de hoy', nf(d.rescues)], ['Servicios y ayudas de hoy', nf(d.helps)], ['Revisiones de hoy', nf(d.inspections)], ['Sectores recorridos hoy', `${seen.length} de ${SECTORS.length}${seen.length && seen.length < SECTORS.length ? `. Faltan ${SECTORS.filter((_, i) => !seen.includes(i)).map((q) => q.name).join(', ')}` : ''}`], ...up.map((g) => [`Nivel ${g.level}`, `${SLOTS[g.slot]}: ${g.name}`] as [string, string])] });
  }

  /** Acciones disponibles ahora mismo. */
  private gather() {
    const med = this.med; med.hover = null; if (this.cross.busy) return null;
    if (med.active) { const o = this.cares(), n = o.length; this.picks = n; if (!n) return null; if (this.held <= 0) med.choose(this.d.hud.open || this.d.hud.asking ? 0 : this.d.input.x, n, this.dt); const q = o[Math.min(med.sel, n - 1)]; if (med.open && !med.hand) med.hover = q.kit ?? null; return { x: this.pos.x, z: this.pos.z, r: 9, label: q.label, hold: q.hold, act: 'kneel' as Act, run: q.run }; }
    this.picks = 1;
    if (this.mode === 'ski' && fallen(this.d.phys.mode)) return this.d.phys.mode === 'down' && this.d.phys.modeT > 0.9 ? { x: this.pos.x, z: this.pos.z, r: 1, label: this.skiers.hand ? 'Aceptar la mano y levantarte' : 'Levantarse', run: () => { this.recover(); } } : null;
    const a: Action[] = [...this.stepActs], m = this.mode, p = this.pos, { hud } = this.d;
    if (this.spill.active && !this.pick && (m === 'walk' || (m === 'ski' && this.speed < 1.5))) { const q = this.spill.nearest(p.x, p.z); if (q && q.d < 1.7) a.push({ x: q.item.p.x, z: q.item.p.z, r: 1.7, label: `Recoger el ${q.item.name}`, prio: 4, modes: ['walk', 'ski'], run: () => { if (q.item.rest) this.pick = { item: q.item, t: 0 }; } }); }
    if (m === 'walk' && this.spill.skis.length) { const [x, z] = stn(-7.5, 2.4); if (this.spill.nearest(p.x, p.z, 'skis')!.d > 60 && this.dist(x, z) < 2) a.push({ x, z, r: 1.8, label: 'Pedir unos esquís de repuesto', prio: 5, run: () => { this.spill.clear(); this.d.sound.tone('ok'); this.d.hud.note('Esquís y bastones de repuesto'); } }); }
    if (m === 'walk' && this.spill.skis.length) { const q = this.spill.nearest(p.x, p.z, 'skis')!, k = [SPOTS.find((s) => s.id === 'locker')!, WING_SPOTS.find((s) => s.id === 'skis')!].sort((a, b) => this.dist(a.x, a.z) - this.dist(b.x, b.z))[0]; if (q.d > 150 && this.dist(k.x, k.z) < k.r + 0.6) a.push({ ...k, label: 'Coger unos esquís de repuesto', prio: 5, run: () => { this.spill.clear(); this.d.sound.tone('ok'); this.d.hud.note('Esquís y bastones de repuesto'); } }); }
    { const I = this.d.infra; // cierres, cuadros averiados y mando de luces
      if (!this.free && (m === 'walk' || m === 'ski') && this.speed < 2) for (const q of I.gates) if (this.dist(q.x, q.z) < q.h + 5) { const id = q.run.id, w = I.why(id, this.storm), no = I.shut.has(id); if (this.dist(q.sign.x, q.sign.z) < 3.4 && !w) a.push({ x: q.sign.x, z: q.sign.z, r: 3.4, label: `${no ? 'Abrir' : 'Cerrar'} ${q.run.name}`, prio: 1, hold: 1.4, act: 'work', modes: ['walk', 'ski'], run: () => { I.hand.set(id, !no); this.d.sound.tone('ok'); } }); }
      if (I.fail !== null) for (const q of I.boxes) if (q.g === I.fail && this.dist(q.x, q.z) < 2) a.push({ x: q.x, z: q.z, r: 2, label: 'Reparar el cuadro de luz', prio: 4, hold: 4, act: 'work', run: () => { I.fail = null; this.jobs++; this.earn(`luz${this.jobs}`, 40, 'Luz repuesta', 'inspections'); this.d.sound.tone('ok'); hud.note(`Luz repuesta en ${CIRCUITS[q.g].name}`, 4); if (/^Repara el cuadro/.test(this.goalText)) this.goal('De patrulla. Esquía o espera un aviso'); this.onSave?.('rescate'); } });
      if (m === 'walk' && this.inside && this.dist(-54.3, 34.8) < 1.3) { const o = Object.keys(MODES) as LightMode[], k = o[(o.indexOf(I.mode) + 1) % o.length]; a.push({ x: -54.3, z: 34.8, r: 1.3, label: `Luces de pista: ${MODES[k]}`, prio: 1, run: () => { I.mode = k; this.d.sound.tone('ok'); hud.note(`Luces de pista ${MODES[k]}`, 3); } }); }
    }
    if (m === 'walk') { const c = this.cross, M = this.mission, q = this.patient; // señalizar con los esquís, ladera arriba del accidente
      if (c.on && this.dist(c.x, c.z) < 1.9) a.push({ x: c.x, z: c.z, r: 1.9, label: 'Recoger los esquís', prio: this.sled.loaded || !M || this.at > 8 ? 6 : 1, run: () => c.pull() });
      if (c.on && !M && this.dist(c.x, c.z) > 60) { const k = [SPOTS.find((s) => s.id === 'locker')!, WING_SPOTS.find((s) => s.id === 'skis')!].find((s) => this.dist(s.x, s.z) < s.r + 0.6); if (k) a.push({ ...k, label: 'Coger unos esquís de repuesto', prio: 5, run: () => { c.reset(); this.d.sound.tone('ok'); } }); }
      if (M && !M.job && this.at < 8 && !this.sled.loaded && !this.med.off && M.evac !== 'cuerda' && this.patient.on && this.marks.up < 4) { const q = this.patient.pos, d = this.dist(q.x, q.z), s = this.dist(this.sled.pos.x, this.sled.pos.z); if ((s < 9 || this.marks.up) && d > 3.5 && d < 16 && p.y > q.y - 0.3 && this.marks.list.every((m) => !m.visible || this.dist(m.position.x, m.position.z) > 2)) a.push({ x: p.x, z: p.z, r: 1, label: `Poner un cono (${this.marks.up} de 4)`, prio: -1, hold: 0.8, act: 'work', run: () => { const i = this.marks.list.findIndex((m) => !m.visible), h = this.walk.heading; this.marks.put(i, p.x + Math.sin(h) * 0.6, p.z - Math.cos(h) * 0.6); this.d.sound.prop('nieve', 0.7); if (this.marks.up === 3) this.earn(`${M.id}:conos`, 20, 'Zona señalizada'); } }); }
      if (this.marks.up && (!M || this.at >= 8)) { const i = this.marks.list.findIndex((m) => m.visible && this.dist(m.position.x, m.position.z) < 1.3); if (i >= 0) a.push({ x: p.x, z: p.z, r: 1, label: 'Recoger el cono', prio: 3, hold: 0.5, act: 'work', run: () => { this.marks.take(i); this.d.sound.prop('nieve', 0.5); } }); }
      if (M && !M.job && !c.on && this.packed.visible && !this.sled.loaded && !this.med.off && q.on && M.evac !== 'cuerda') { const d = this.dist(q.pos.x, q.pos.z); if (d > 4.5 && d < 20 && p.y > q.pos.y + 0.35) a.push({ x: p.x, z: p.z, r: 1, label: 'Clavar los esquís en cruz', prio: 0, run: () => c.plant() }); } }
    if (m === 'walk' && !this.inside) for (const u of this.fleet.list) { const c = u.car, d = u.van.dim, s = Math.sin(c.heading), k = -Math.cos(c.heading), x = c.pos.x - s * d.seat[2] + k * d.hw, z = c.pos.z - k * d.seat[2] - s * d.hw; if (!u.busy && this.dist(x, z) < 1.7) a.push({ x, z, r: 1.7, label: `Conducir ${u.id === 'mando' ? 'el todoterreno de mando' : `la ${u.name.toLowerCase()}`}`, prio: 2, run: () => this.drive(u) }); }
    if (m === 'walk' && this.dist(this.d.hq.lift.x, this.d.hq.lift.z) < 30) { const E = this.hq, H = this.d.hq, f = E.door(p);
      if (E.inside(p) && !E.moving) a.push({ x: p.x, z: p.z, r: 1, label: 'Elegir planta', prio: 6, face: false, run: () => { this.d.input.release(); hud.sheet('Ascensor', `Estás en la ${['planta baja', 'primera planta', 'segunda planta'][E.floor]}.`, PLANTAS.map((t, i) => ({ label: t, run: () => E.go(i) })).filter((_, i) => i !== E.floor)); } });
      else if (f >= 0 && !E.inside(p) && !(E.at === f && E.open > 0.5)) a.push({ x: H.lift.x, z: H.lift.z, r: 3, label: 'Llamar al ascensor', prio: 2, run: () => { E.call(f); this.d.sound.tone('beep', 0.5); } });
      for (const u of H.uses) if (Math.abs(u.y - p.y) < 1 && this.dist(u.x, u.z) < 1.5) a.push({ x: u.x, z: u.z, r: 1.5, label: u.label, prio: 2, run: () => this.use(u) }); }
    if (m === 'walk') {
      for (const s of [...SPOTS, ...WING_SPOTS]) if (this.dist(s.x, s.z) < s.r + 0.6) {
        const label = s.id === 'locker' ? (this.bag ? (this.mission ? '' : 'Guardar el equipo') : 'Coger mochila y radio') : s.id === 'stock' ? (this.kit >= 3 ? '' : this.mission?.evac === 'cuerda' ? 'Coger las cuerdas' : 'Coger el material') : s.id === 'rest' && this.d.day.hour >= 16.75 && !this.mission && !this.script ? 'Terminar la jornada' : s.id === 'skis' ? 'Elegir esquís y mochila' : s.label;
        if (label) a.push({ ...s, label, run: () => this.useSpot(s.id) });
      }
      const talk = (who: string, q: Person, lines: string[]) => a.push({ x: q.pos.x, z: q.pos.z, r: 1.7, label: 'Hablar', prio: -1, run: () => this.say(who, lines[Math.floor(this.day / 7) % lines.length]) });
      talk('Operadora', this.crew[0], ['El plano está en la pared. Los avisos entran por esta emisora.', 'Hoy hay placas de hielo en la azul. Frena antes de las palas.']);
      talk('Mecánico', this.crew[1], ['La moto está a punto. Con la camilla enganchada frena bastante peor.', 'Si te quedas sin nieve pisada, no sueltes el gas.']);
      if (this.town.zone) for (const q of this.town.list) if (!q.gone && q.on && q.down <= 0 && q.act !== 'lie' && Math.abs(q.pos.y - p.y) < 1.5 && this.dist(q.pos.x, q.pos.z) < 2.2) a.push({ x: q.pos.x, z: q.pos.z, r: 1.9, label: 'Hablar', prio: -1, run: () => hud.note(`${q.job.name}: ${q.job.say[(q.id + Math.floor(this.day / 9)) % q.job.say.length]}`, 4) });
      if (this.locals.on) for (const q of this.locals.list) if (q.on && q.down <= 0 && this.dist(q.pos.x, q.pos.z) < 2) { const l = q.role.say; if (l) a.push({ x: q.pos.x, z: q.pos.z, r: 1.7, label: 'Hablar', prio: -1, run: () => hud.note(`${q.role.name}: ${l[Math.floor(this.day / 7) % l.length]}`, 4) }); }
      if (!this.inside && this.nearHitch(2.2)) { // si se ha pasado del paciente, con esquís no la sube: se arrastra a pie
        const q = this.patient.pos, up = /^Trae la camilla/.test(this.goalText) && q.y > this.sled.pos.y + 0.4; if (!/^Sube al paciente/.test(this.goalText)) a.push({ x: this.sled.pos.x, z: this.sled.pos.z, r: 9, label: up ? 'Arrastrar la camilla' : 'Enganchar la camilla', prio: 1, run: () => { if (up) { this.sled.by = 'mano'; this.haul = { t: 0, back: 0.34 }; } else this.skisOn(true); } }); }
      if (this.sled.by === 'mano') a.push({ x: p.x, z: p.z, r: 1, label: 'Soltar la camilla', prio: 1, run: () => { this.sled.by = null; } });
      if (this.dist(this.spare.x, this.spare.z) < 2.0 && this.dist(this.moto.pos.x, this.moto.pos.z) > 25) a.push({ x: this.spare.x, z: this.spare.z, r: 2.4, label: 'Coger la moto de reserva', prio: 1, run: () => this.takeSpare() });
      if (Math.hypot(this.moto.pos.x - p.x, this.moto.pos.z - p.z) < 2.0) a.push({ x: this.moto.pos.x, z: this.moto.pos.z, r: 2.4, label: 'Subir a la moto', prio: 2, run: () => this.mount() });
      const cab = this.door(); if (cab >= 0) { const q = this.d.base.lift.point(cab, 0.9, 0); a.push({ x: q.x, z: q.z, r: 3, label: 'Subir a la cabina', prio: 1, run: () => this.enter(cab) }); }
    } else if (m === 'ride') {
      const t = this.trip!, l = this.d.base.lift, c = l.cabs[t.cab], act = (label: string, run: () => void) => a.push({ x: p.x, z: p.z, r: 2, label, modes: ['ride'], run });
      if (t.pod !== undefined) { const k = this.d.base.chair, far = k.toLeave(t.pod); if (t.phase === 'viaje' && t.t > 12 && far > 32) act(this.hurry ? 'Velocidad normal' : 'Acelerar el viaje', () => { this.hurry = !this.hurry; }); } else
      if (t.phase === 'viaje') { if (c.at >= 0) { if (c.open > 0.95 && c.k < 0.9) act('Salir de la cabina', () => this.leave()); } else if (l.running) act(this.hurry ? 'Velocidad normal' : 'Acelerar el viaje', () => { this.hurry = !this.hurry; }); }
    } else if (m === 'drive' && this.auto) {
      const v = this.auto.van; if (['ambulancia', 'mando'].includes(this.auto.id)) a.push({ x: p.x, z: p.z, r: 1, label: v.blue ? 'Apagar las luces de emergencia' : 'Encender las luces de emergencia', prio: -2, modes: ['drive'], run: () => { v.blue = v.blue ? 0 : 1; this.d.sound.tone('beep', 0.4); } });
    } else if (m === 'drive') {
      if (this.moto.speed < 2 && !this.sled.by && this.nearHitch(5)) a.push({ x: p.x, z: p.z, r: 1, label: 'Enganchar la camilla', prio: 3, modes: ['drive'], run: () => { this.sled.by = 'moto'; this.d.sound.tone('ok'); } });
    }
    if ((m === 'ski' || m === 'walk') && this.d.base.chair.running && !this.sled.by && this.dist(GATE.x - 2, GATE.z) < 7 && this.speed < 3.5) a.push({ x: p.x, z: p.z, r: 2, label: m === 'ski' ? 'Subir al telesilla' : 'Ponerte los esquís para subir', modes: ['ski', 'walk'], run: () => (this.mode === 'ski' ? this.sit() : this.swap()) });
    const c = this.crash; if (c) { if (c.state !== 'PENDIENTE' || this.mission) this.crash = null; else if (!this.script && m !== 'fly' && m !== 'ride') a.push({ x: c.x, z: c.z, r: 7, label: 'Avisar a Central', modes: ['walk', 'ski', 'drive'], prio: 6, run: () => this.report0(c) }); }
    if (m === 'fly' && !this.script && this.boarding.inside && this.heli.onGround) a.push({ x: p.x, z: p.z, r: 9, label: 'Bajar del helicóptero', modes: ['fly'], run: () => this.alight() });
    let best: Action | null = null, bs = -1e9;
    for (const q of a) { const d = this.dist(q.x, q.z); if (d > q.r || !(q.modes ?? ['walk']).includes(m)) continue; const s = (q.prio ?? 0) * 10 - d; if (s > bs) { bs = s; best = q; } }
    // con esquís junto a algo que exige ir a pie: el mismo botón los quita
    if (!best && m !== 'walk' && m !== 'fly' && m !== 'ride' && this.speed < 2.4) {
      const need = this.stepActs.find((q) => !q.modes && this.dist(q.x, q.z) < q.r + 7) || (m === 'ski' && !this.free && (inHall(p.x, p.z, 5) >= 0 || inStation(p.x, p.z, 2)));
      if (need) best = { x: p.x, z: p.z, r: 1, label: m === 'ski' ? 'Quitarte los esquís' : 'Bajar de la moto', run: () => this.swap() };
    }
    return best;
  }

  /** cuántas opciones hay para elegir */ private picks = 1;
  private doAction(dt: number) {
    const { input, hud } = this.d, best = this.lift.active ? null : this.gather();
    if (!input.act) this.armed = true;
    const same = best && this.cur && best.label === this.cur.label;
    if (!same) this.held = 0; this.cur = best;
    if (this.held <= 0) this.busy = null;
    if (!best || hud.open) { this.med.task = null; this.busy = null; this.held = 0; hud.act(null); return; }
    if (best.hold) {
      if (input.act && this.armed) {
        this.held += dt; this.busy = best.act ?? 'work';
        if (this.mode === 'walk' && this.dist(best.x, best.z) > 0.4) this.walk.heading += wrapAngle(Math.atan2(best.x - this.pos.x, -(best.z - this.pos.z)) - this.walk.heading) * Math.min(1, dt * 7);
      } else { this.held = Math.max(0, this.held - dt * 2.5); this.busy = null; }
      if (this.med.active) { const t = this.held > 0 && best.hold < 1e5 ? (this.med.hand ? 'pone' : 'valora') : null; if (t && !this.med.task && t === 'pone') this.laid(); this.med.task = t; }
      if (this.held >= best.hold) { this.med.task = null; this.held = 0; this.busy = null; this.armed = false; best.run(); }
    } else if (input.act && this.armed) { this.armed = false; best.run(); }
    hud.act(this.cur ? (this.picks > 1 ? `‹  ${best.label}  ›` : best.label) : null, best.hold ? Math.min(1, best.hold > 1e6 ? 0 : this.held / best.hold) : 0);
  }

  /** Para colocarle algo, el paciente se tumba. */
  private laid() { const p = this.patient; if (p.act !== 'lie') { p.act = 'lie'; this.sink = true; } } private sink = false;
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
      let landed = 0, crashed = 0; const was = phys.mode;
      for (let i = 0; i < n; i++) { phys.step(dt / n, c); landed = Math.max(landed, phys.landed); crashed = Math.max(crashed, phys.crashed); }
      phys.landed = landed; phys.crashed = crashed;
      phys.tight = this.sled.by === 'ski'; phys.rest = Infinity; if (phys.released) this.spill.drop(); if (crashed) this.fell(crashed); if (was === 'getup' && phys.mode === 'ski') this.afoot();
      if (landed > 1.5) input.pad.rumble(landed / 12, landed / 9, 90 + landed * 12);
      if (landed > 4) this.hurt((landed - 3) * 4);
      if (this.sled.loaded && this.sled.by) { if (phys.speed > 12.5) this.hurt((phys.speed - 12.5) * 1.6 * dt); if (phys.impact > 0.5) this.hurt(14 * dt); }
    } else if (this.auto && this.mode === 'drive') {
      const c = this.auto.car, i = lock ? { steer: 0, brake: 0, gas: 0 } : input, n = Math.max(1, Math.ceil(dt * 90)); let hit = 0; for (let k = 0; k < n; k++) hit = Math.max(hit, c.step(dt / n, i)); if (hit > 2) { input.pad.rumble(Math.min(1, hit / 9), 0.5, 200); sound.knock(Math.min(1, hit / 10)); hud.note(hit > 6 ? 'Golpe fuerte' : 'Cuidado', 2); }
    } else if (this.mode === 'drive') {
      const hit = this.moto.step(dt, lock ? { steer: 0, brake: 0.4, gas: 0 } : input); this.moto.load = this.sled.by === 'moto' ? (this.sled.loaded ? 1 : 0.5) : 0;
      if (hit > 2.5) { input.pad.rumble(0.7, 0.5, 200); hud.note('Cuidado'); this.hurt(hit * 5); }
      if (this.sled.loaded && this.sled.by && this.moto.speed > 11.5) this.hurt((this.moto.speed - 11.5) * 1.8 * dt);
    } else if (this.mode === 'walk') {
      const w = this.walk, pr = this.prep; if (pr && (pr.t += dt) > (pr.on ? 0.95 : 0.7)) { this.prep = null; if (pr.on) { this.skisOn(); return this.after(dt); } } w.act = this.trip0.t > 0 ? (this.trip0.t > 1.9 ? 'lie' : this.trip0.t > 0.7 ? 'hurt' : 'kneel') : pr || this.pick ? 'work' : this.busy ?? (this.radioT > 0 ? 'radio' : 'stand');
      if (this.med.active || this.cross.busy) { this.med.step(dt); const e = this.cross.step(dt); if (e === 'clava') { const id = this.mission && this.mission.id !== 'ronda' ? this.mission.id : this.inc?.id; this.earn(`${id}:cruz`, 25, 'Accidente señalizado'); this.d.hud.note('Zona señalizada. Recoge los esquís antes de irte', 3.5); this.onSave?.('puerta'); } return this.after(dt); }
      if (this.lift.active) { this.lift.step(dt); return this.after(dt); }
      const y = this.d.chase.heading, s = Math.sin(y), k = -Math.cos(y), stay = lock || this.busy || pr || this.pick || this.haul?.t! >= 0, ix = stay ? 0 : input.x, iy = stay ? 0 : input.y;
      w.step(dt, s * iy - k * ix, k * iy + s * ix, input.run, input.sprint, input.low);
      if (w.speed > 0.3) { this.stride += w.speed * dt; const L = lerp(0.68, 1.15, smoothstep(1.6, 3.6, w.speed)); if (this.stride > L) { this.stride = 0; this.foot ^= 1; const h = w.heading, e = this.foot ? 0.10 : -0.10; if (!this.inside) tracks.print(w.pos.x + Math.cos(h) * e, w.pos.z + Math.sin(h) * e, h); sound.step(w.speed > 2.4, this.inside); } }
    }
    this.after(dt);
  }
  private after(dt: number) {
    this.swapBike();
    const { phys, hud, sound, tracks } = this.d; this.spill.step(dt); this.grabbing(dt);
    this.d.base.lift.update(dt); this.d.base.chair.update(dt); if (this.trip) this.rideStep(dt);
    if (this.mode === 'fly' && this.boarding.step(dt)) { /* cámara a lo largo del costado: detrás del personaje está el fuselaje */ const y = this.heli.heading - 0.35 * this.boarding.e, c = this.d.chase, cam = c.cam; this.set('walk'); this.boarding.hop(cam, 1.6); c.snapWalk(this.walk, y); }
    this.skiers.downed = this.mode === 'ski' && fallen(phys.mode) && phys.lie !== 'esquis' ? { phys, rig: this.d.rig } : null; if (!this.skiers.downed) this.d.rig.grab = null;
    this.skiers.on = this.storm < 0.3 && this.crowd; this.skiers.update(dt, this.pos, this.d.chase.cam, this.free || this.mode === 'ski' || this.mode === 'drive' ? [this.pos, ...this.lying()] : this.lying(), tracks);
    this.locals.on = this.storm < 0.3 && this.crowd; this.locals.update(dt, this.d.day.hour, this.pos, this.d.chase.cam); this.hq.update(dt, this.mode === 'walk' ? [this.walk.pos] : []); this.town.on = this.crowd; this.town.update(dt, this.d.day.hour, this.pos, this.d.chase.cam);
    const al = this.alert; if (al && (al.t -= dt) <= 0) { this.alert = null; if (al.i.state !== 'RESUELTA' && al.i.state !== 'CANCELADA') this.emergency(al.i); }
    this.safety(dt); this.station(dt); this.contacts(dt); this.d.world.nets?.update(dt);
    this.radioT = Math.max(0, this.radioT - dt);
    this.heli.advance(dt); this.crews(dt); if ((this.tidyT -= dt) < 0) { this.tidyT = 0.5; this.stage(); this.tidy(); }
    if (this.sink) { const p = this.patient, y = this.d.world.height(p.pos.x, p.pos.z); p.pos.y = damp(p.pos.y, y, 5, dt); if (Math.abs(p.pos.y - y) < 0.01 || p.tilt) { if (!p.tilt) p.pos.y = y; this.sink = false; } } this.med.prune(); this.patrol();
    this.bounds(); { const k = this.indoors; if (k !== this.wasIn) { this.wasIn = k; this.onSave?.('puerta'); } }
    this.doAction(dt);
    this.tow(dt);
    // ---- guion y avisos
    if (this.script) { if (!this.travel) this.script.next(); }
    else if (this.ringing && this.calling && !hud.open && !this.travel && ((this.callFor -= dt) <= 0 || this.answered)) { const i = this.calling; this.ringing = false; this.calling = null; hud.ring(false); this.incoming(i); }
    if (!this.free) this.operations(dt);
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
  private lying() { const o: Block[] = []; if (this.cross.on) o.push({ x: this.cross.x, z: this.cross.z, wide: MARK.wide, far: MARK.far }); for (const i of this.ops.active) for (const p of i.patients) if (p.on && i.mission.job !== 'velocidad' && i.mission.job !== 'silla') o.push(p.pos); if (this.hazard) o.push({ x: this.hazard.x, z: this.hazard.z, wide: 6, far: 50 }); for (const t of this.teams) if (t.aboard || t.inc) o.push(t.pos); if (this.marks.up) { const m = this.marks.list.filter((q) => q.visible), n = m.length; o.push({ x: m.reduce((s, q) => s + q.position.x, 0) / n, z: m.reduce((s, q) => s + q.position.z, 0) / n, wide: 7 + n, far: 50 }); } const H = this.heli.danger; if (H && H.z < -30) o.push({ x: H.x, z: H.z, wide: 15, far: 75, stop: true }); return o; }
  // ---- seguridad: zonas que nadie de paso pisa
  cones!: Cones; /** conos de la camilla, para el accidente */ marks!: Cones; private told2 = { heli: '', van: 0 };
  /** gente a pie (y el jugador) cerca de un punto */
  private around0(at: { x: number; z: number }, r: number) { const o: { x: number; z: number }[] = [], n = (q: { x: number; z: number }) => { if (Math.hypot(q.x - at.x, q.z - at.z) < r) o.push(q); }; if (this.mode !== 'fly' && this.mode !== 'ride' && !this.indoors) n(this.pos); for (const q of this.locals.list) if (q.on && this.locals.on && !q.duty) n(q.pos); if (this.skiers.on) for (const q of this.skiers.list) if (q.on && !['viaja', 'silla', 'casa'].includes(q.state)) n(q.pos); return o; }
  private safety(dt: number) {
    const Z: Zone[] = [], h = this.heli, H = h.danger, v = this.van, add = (q: Zone | null) => { if (q) Z.push(q); };
    if (H) Z.push(disc(H.x, H.z, H.near ? 15 : 13, 'helicóptero'));
    const m = this.moto; if (this.auto) { const c = this.auto.car; add(lane(c.pos.x, c.pos.z, c.vel.x, c.vel.z, 1.2, 3.4, 2.6)); } for (const u of this.fleet.list) if (u.busy && u.wait <= 0) { const s = Math.sin(u.car.heading), c = -Math.cos(u.car.heading), e = u.car.speed < 0 ? -1 : 1, w = Math.max(u.v, 1.2) * e; add(lane(u.car.pos.x, u.car.pos.z, s * w, c * w, u.van.dim.hw + 0.15, -u.van.dim.z0, 2.6)); } if (this.onMoto) add(lane(m.pos.x, m.pos.z, m.vel.x, m.vel.z, 0.75, 1.4)); for (const t of this.teams) if (t.aboard) add(lane(t.moto.pos.x, t.moto.pos.z, t.moto.vel.x, t.moto.vel.z, 0.75, 1.4));
    if (v.here && !v.parked) { const s = Math.sin(v.heading), c = -Math.cos(v.heading), w = Math.max(v.speed, 1.3); add(lane(v.pos.x, v.pos.z, s * w, c * w, 1.15, 3.4, 2.6)); }
    const bay = v.parked ? { x: v.rear.x + v.rear.dx * 2.2, z: v.rear.z + v.rear.dz * 2.2 } : null; if (bay) Z.push(disc(bay.x, bay.z, 4.2, 'carga'));
    for (const i of this.ops.active) for (const p of i.patients) if (p.on && i.state !== 'PENDIENTE' && !i.mission.job) Z.push(disc(p.pos.x, p.pos.z, 3.2, 'rescate')); Person.zones = Z;
    // Central avisa de cada llegada una vez
    const key = H && !h.onGround ? `${Math.round(H.x)},${Math.round(H.z)}` : ''; if (key && key !== this.told2.heli && this.dist(H!.x, H!.z) < 220 && !this.loading) this.chat('Central', h.toBase ? 'Helicóptero entrando en la base. Plataforma despejada, por favor.' : 'Helicóptero en aproximación. Despejad la zona y nadie a menos de quince metros.'); this.told2.heli = key || (H ? this.told2.heli : '');
    if (v.held > 2.5 && this.dist(v.pos.x, v.pos.z) < 14 && this.told2.van <= 0) { this.told2.van = 12; this.d.hud.note('La ambulancia está esperando a que le dejes paso', 3); } this.told2.van -= dt;
    // conos alrededor de la carga: los pone alguien de la estación
    const W = this.locals.list.find((q) => q.duty); if (bay && !W && !this.cones.up && this.locals.on) { const a = Math.atan2(v.rear.dx, -v.rear.dz); this.locals.assign({ x: bay.x, z: bay.z, spots: ring(bay.x, bay.z, 4.7, a - 1.5, a + 1.5, 6), post: [bay.x + Math.sin(a + 0.5) * 6, bay.z - Math.cos(a + 0.5) * 6], k: 0, t: 0, phase: 'pone' }, this.d.day.hour); }
    if (W && !bay && W.duty!.phase !== 'recoge') { const d = W.duty!; d.phase = 'recoge'; d.k = 0; d.t = 0; } if (!W && !bay && this.cones.up && !this.seen(this.cones.list[0].position.x, this.cones.list[0].position.z)) this.cones.clear();
    this.company(dt);
  }
  /** gente y vehículos a los que la flota cede el paso */
  private onRoad() { const o: { x: number; z: number; r?: number }[] = []; if (this.mode !== 'fly' && this.mode !== 'ride') { o.push({ x: this.pos.x, z: this.pos.z, r: this.auto ? 1 : 0 }); if (this.auto) { const c = this.auto.car; for (const f of [-2, 2]) o.push({ x: c.pos.x + Math.sin(c.heading) * f, z: c.pos.z - Math.cos(c.heading) * f, r: 0.9 }); } } const v = this.van; if (v.here) for (const f of [-2.4, 0, 2.4]) o.push({ x: v.pos.x + Math.sin(v.heading) * f, z: v.pos.z - Math.cos(v.heading) * f, r: 0.9 }); if (this.town.zone) for (const q of this.town.list) if (!q.gone && q.on) o.push(q.pos); if (this.locals.on) for (const q of this.locals.list) if (q.on) o.push(q.pos); if (this.skiers.on) for (const q of this.skiers.list) if (q.on && !['viaja', 'silla', 'casa'].includes(q.state)) o.push(q.pos); for (const i of this.ops.active) for (const p of i.patients) if (p.on) o.push({ x: p.pos.x, z: p.pos.z, r: 2 }); o.push({ x: this.moto.pos.x, z: this.moto.pos.z, r: 0.6 }); return o; }
  private mood = new WeakMap<Person, { t: number; at: [number, number] | null; told: boolean }>();
  /** Acompañantes: avisan, hacen señas, señalan a quién atender, se apartan y miran con preocupación. */
  private company(dt: number) {
    for (const i of this.ops.active) {
      if (i.mission.job) continue; const f = i.friends[0], p = i.patients[0], mine = this.inc === i; if (!f?.on || !p?.on || f === p || f.tilt || f.hands || (mine && (this.at >= 7 || this.lift.active))) continue; const team = mine ? null : this.teams.find((t) => t.inc === i);
      if (team && team.at >= 1 && team.at < 9 && !team.aboard) continue; // el equipo ya lo ha apartado
      let s = this.mood.get(f); if (!s) this.mood.set(f, (s = { t: 0, at: null, told: false })); s.t += dt; const r = team ? team.pos : this.pos, d = Math.hypot(r.x - p.pos.x, r.z - p.pos.z), to = (x: number, z: number) => f.face(dt, Math.atan2(x - f.pos.x, -(z - f.pos.z)));
      if (d > 9) { s.at = null; s.told = false; const k = s.t % 15; if (s.t < 7) { f.act = 'radio'; to(p.pos.x, p.pos.z); } else if (d < 90 || k < 6) { f.act = 'wave'; to(r.x, r.z); } else if (k < 11) { f.act = 'kneel'; to(p.pos.x, p.pos.z); } else { f.act = 'stand'; to(p.pos.x, p.pos.z); } continue; }
      if (!s.told) { s.told = true; s.t = 100; } if (s.t < 101.8) { f.act = 'point'; to(p.pos.x, p.pos.z); continue; }
      const close = Math.hypot(r.x - f.pos.x, r.z - f.pos.z) < 1.3; if (!s.at || (close && s.t > 104)) { // un sitio a tres metros, lejos de quien atiende, de la camilla y de los esquís en cruz
        let best = -1; for (let k = 0; k < 16; k++) { const a = k * 0.3927, x = p.pos.x + Math.sin(a) * 3.6, z = p.pos.z - Math.cos(a) * 3.6, g = Math.min(Math.hypot(x - r.x, z - r.z), Math.hypot(x - this.sled.pos.x, z - this.sled.pos.z), this.cross.on ? Math.hypot(x - this.cross.x, z - this.cross.z) : 9, 4) - Math.hypot(x - f.pos.x, z - f.pos.z) * 0.25; if (g > best) { best = g; s.at = [x, z]; } } s.at ??= [f.pos.x, f.pos.z]; s.t = 102; }
      if (Math.hypot(s.at[0] - f.pos.x, s.at[1] - f.pos.z) > 0.3) { f.act = 'stand'; /* rodea al paciente, nunca por encima */ const g = near0(p.pos, f.pos, s.at, 2.4); f.go(dt, g[0], g[1], 1.4, g !== s.at); } else { to(p.pos.x, p.pos.z); f.act = (s.t - 102) % 14 > 9 ? 'kneel' : 'stand'; }
    }
  }
  tidyT = 0; /** dónde está el alud */ propAt = { x: 0, z: 0 };
  // ---- choques entre personas
  private bods: Body[] = []; /** choques recientes, para las pruebas */ readonly hits: Contact[] = []; private trip0 = { t: 0, x: 0, z: 0 };
  private contacts(dt: number) {
    const L = this.bods, { phys, hud, input, sound } = this.d, p = this.pos; L.length = 0;
    if (this.mode === 'ski') L.push({ x: p.x, y: p.y, z: p.z, vx: phys.vel.x, vz: phys.vel.z, r: 0.34, m: this.sled.by === 'ski' ? 150 : 88, who: 'yo', shift: (x, z) => { phys.pos.x += x; phys.pos.z += z; }, hit: (x, z, c) => { const up = !fallen(phys.mode), r = phys.bump(x, z); if (!up || r === 'roza') return; input.pad.rumble(Math.min(1, c / 9), 0.5, 160); if (r === 'pierde') sound.knock(c / 9); else this.fell(phys.crashed); this.hurt(c * 2); } });
    else if (this.auto) { const c = this.auto.car, d = this.auto.van.dim, s = Math.sin(c.heading), k = -Math.cos(c.heading); for (const o of [-d.z0 - 1, -d.z0 / 3, -d.z1 / 3, 1 - d.z1]) L.push({ x: p.x + s * o, y: p.y, z: p.z + k * o, vx: c.vel.x, vz: c.vel.z, r: Math.min(1, d.hw), m: c.t.mass, who: 'yo', shift: (x, z) => { c.pos.x += x; c.pos.z += z; }, hit: (x, z, q) => { c.vel.x += x; c.vel.z += z; c.impact = Math.max(c.impact, Math.min(1, q / 7)); if (q > 1.5) { input.pad.rumble(0.6, 0.4, 180); sound.knock(Math.min(1, q / 9)); hud.note('Cuidado con la gente', 2.5); } } }); }
    else if (this.mode === 'drive') { const m = this.moto, f = [Math.sin(m.heading), -Math.cos(m.heading)]; for (const o of [0.8, -0.6]) L.push({ x: p.x + f[0] * o, y: p.y, z: p.z + f[1] * o, vx: m.vel.x, vz: m.vel.z, r: 0.62, m: 330, who: 'yo', shift: (x, z) => { m.pos.x += x; m.pos.z += z; }, hit: (x, z, c) => { m.vel.x += x; m.vel.z += z; m.impact = Math.max(m.impact, Math.min(1, c / 7)); if (c > 1.5) { input.pad.rumble(0.7, 0.5, 200); sound.knock(c / 7); this.hurt(c * 3); } } }); }
    else if (this.mode === 'walk' && !this.travel) { const w = this.walk; L.push({ x: p.x, y: p.y, z: p.z, vx: w.vel.x, vz: w.vel.z, r: 0.27, m: 85, who: 'yo', shift: (x, z) => { w.pos.x += x; w.pos.z += z; }, hit: (x, z, c) => { const dv = Math.hypot(x, z); if (dv < 0.9) return; this.trip0.x += x; this.trip0.z += z; if (dv > (this.inside ? 3.8 : 2.3) && !this.busy && this.trip0.t <= 0) { this.trip0.t = 3.2; sound.knock(c / 8); input.pad.rumble(0.9, 0.7, 320); hud.note('Te han tirado', 2); } } }); }
    this.skiers.bodies(p, L); this.locals.bodies(p, L); this.town.bodies(p, L);
    for (const t of this.teams) if (t.aboard) { const m = t.moto; L.push({ x: m.pos.x, y: m.pos.y, z: m.pos.z, vx: m.vel.x, vz: m.vel.z, r: 0.85, m: 420, who: t, fixed: true }); } else if (!t.inc) for (const q of t.who) if (q.on) L.push({ x: q.pos.x, y: q.pos.y, z: q.pos.z, vx: 0, vz: 0, r: 0.27, m: 85, who: q, fixed: true });
    /* quien está en el suelo o atendiéndolo no se atropella: se choca con él y punto */ for (const q of [...this.hurtP, ...this.pals, ...this.skiers.list]) if (q.on && !q.tilt && ['herido', 'testigo', undefined].includes((q as { state?: string }).state) && this.dist(q.pos.x, q.pos.z) < 60) L.push({ x: q.pos.x, y: q.pos.y, z: q.pos.z, vx: 0, vz: 0, r: 0.27, m: 78, who: q, fixed: true });
    this.skiers.around = L; const n = this.hits.length; collide(L, dt, this.hits); if (this.hits.length > n + 40) this.hits.length = n + 40; if (this.hits.length > 60) this.hits.splice(0, this.hits.length - 60);
    const f = this.trip0; if (f.t > 0 || Math.abs(f.x) + Math.abs(f.z) > 0.01) { f.t -= dt; if (this.mode === 'walk') { const w = this.walk; w.pos.x += f.x * dt; w.pos.z += f.z * dt; this.d.world.push(w.pos, 0.3); } const k = Math.exp(-3.4 * dt); f.x *= k; f.z *= k; }
  }
  /** Agacharse y coger una pieza de la nieve. */
  private grabbing(dt: number) { const k = this.pick; if (!k) return; if (this.mode === 'walk') this.walk.heading += wrapAngle(Math.atan2(k.item.p.x - this.pos.x, -(k.item.p.z - this.pos.z)) - this.walk.heading) * Math.min(1, dt * 5); if ((k.t += dt) < 0.75) return; if (!k.item.held) { k.item.held = true; this.d.sound.tone('ok'); } if (k.t < 1.25) return; this.pick = null;
    if (this.mode === 'ski') { if (!this.spill.loose.length) { this.spill.clear(); this.d.phys.lostPoles = false; } return; } const n = this.spill.skis.length; this.d.hud.note(n ? this.short() : this.spill.loose.length ? 'Ya puedes ponerte los esquís. Queda algún bastón' : 'Equipo completo. Ya puedes ponerte los esquís', 3.5); }
  private fell(speed: number) { const { hud, input, phys } = this.d; if (!speed) return; this.falls++; this.drops++; if (this.free) this.free.falls++; const n = +phys.lost[0] + +phys.lost[1]; hud.note(n > 1 ? 'Han saltado los dos esquís' : n ? 'Ha saltado un esquí' : phys.lostPoles ? 'Has perdido los bastones' : 'Al suelo', 3); input.pad.rumble(0.9, 0.7, 320); this.hurt(34); }
  /** Un visitante no se levanta tras un choque: se abre un aviso con esa misma persona. */
  private accident(p: Person, level: 1 | 2) {
    if (this.free || this.d.hud.asking || this.ops.active.length > 2) return false; const m = { ...caseAt(level > 1 ? 5 : 1, p.pos.z, 0), x: p.pos.x, z: p.pos.z, friend: false }, on = runsNear(p.pos.x, p.pos.z).filter((h) => h.d < h.h + 4).sort((a, b) => a.d - b.d)[0]; if (on && Math.abs(p.pos.x - pisteAt(p.pos.z)[0]) > pisteAt(p.pos.z)[1]) m.place = `Pista ${CUT[on.run].n}, ${CUT[on.run].name}`; const i = this.ops.open(m, this.d.day.clock); i.patients = [p]; i.due = this.ops.t + 26; this.crash = i; if (!this.mission) this.d.hud.note('Hay un herido. Avisa a Central', 4); return true;
  }
  /** último accidente presenciado, sin comunicar */ crash: Incident | null = null;
  /** El jugador lo comunica desde el sitio y se queda con el aviso. */
  private report0(i: Incident) { this.crash = null; this.earn(`${i.id}:parte`, 20, 'Accidente comunicado', 'helps'); this.tell(`${i.mission.call[0]} ${i.mission.place}.`); if (i.prio === 'máxima') this.alert = { i, t: 3.4 }; this.told = true; this.take(i); }
  /** la alarma general espera a que termines de hablar */ private alert: { i: Incident; t: number } | null = null;
  /** falso solo en pruebas */ crowd = true;
  // ---- jornada
  jobs = 0; shifts = 0; newsN = 0; swept = false; drops = 0;
  private newDay() { for (const i of this.ops.active) if ((i.mission.job || i.mission.op) && i !== this.inc) { this.ops.set(i, 'CANCELADA', null, i.mission.gone ?? 'Lo ha resuelto el turno de noche'); for (const p of i.patients) { const v = this.skiers.list.find((q) => q === p); if (v) v.rush = 0; } } this.props.hide(); this.hazard = null; this.d.base.chair.running = true; this.special = draw(Math.random); this.fines = { warn: 0, out: 0 }; if (this.locked) this.lockdown(false); for (const v of this.skiers.list) { v.out = v.calmed = v.stop = false; v.warns = v.rush = 0; } this.career.tour = {}; this.swapAtHome(); this.jobs = this.drops = 0; this.newsN = 0; this.helped = 0; this.swept = false; }
  /** Horario: apertura a las 9:00, cierre al público a las 16:45, barrido y vuelta a la base. */
  private workday() {
    const h = this.d.day.hour; if (this.locked && (h > this.locked || h < 6)) { this.lockdown(false); if (this.bag && h < 16.5) this.say('Central', 'El viento ha bajado. Reabrimos pistas y remontes.'); } this.skiers.open = h >= 9 && h < 16.75 && !this.locked;
    const at = (n: number, t: number, ...l: string[]) => { if (this.newsN === n && h >= t) { this.newsN = n + 1; if (this.bag && h < t + 0.6) this.say('Central', ...l); return true; } return false; };
    at(0, 8.75, 'Buenos días a todos. Pista azul pisada y abierta. Variante del bosque abierta, con hielo en las palas.', 'La telecabina abre al público a las nueve.');
    at(1, 9, 'Son las nueve. Telecabina abierta al público.');
    at(2, 13, 'Parte de mediodía: viento flojo en cotas altas, sin cambios en las pistas.');
    at(3, 16.5, 'En quince minutos cerramos la telecabina al público.');
    if (this.newsN === 4 && h >= 16.75 && !this.mission && !this.script && this.bag && !this.d.hud.open && !this.travel) { this.newsN = 5; this.calling = null; this.ringing = false; this.d.hud.ring(false); this.at = 0; this.memo = {}; this.plot = 'barrido'; this.script = this.sweep(); }
  }
  /** Luces, cierres de pista y averías. */
  private station(dt: number) {
    const { infra: I, hud, day } = this.d, was = this.nightWas, n = G.uNight.value; this.nightWas = n;
    // al encender los focos, a veces salta un circuito: hay que ir al cuadro
    if (!this.free && was >= 0 && was < 0.4 && n >= 0.4 && I.fail === null && I.mode === 'auto' && (this.jobs * 7 + this.shifts * 3 + Math.floor(this.day)) % 5 < 2) this.blackout(Math.floor(this.day) % 2);
    const c = I.update(dt, day.hour, this.storm); if (!c) return; const S = this.skiers; S.shut.clear(); for (const k of I.shut) S.shut.add(k);
    const name = (k: string) => RUNS.find((r) => r.id === k)!.name, tell = (l: string[], t: string, one: string) => { if (l.length && this.bag && !this.free) hud.note(l.length > 1 ? `${t}: ${l.map(name).join(', ')}` : `${one}: ${name(l[0])}`, 4); }; if (c.shut.length) S.divert(c.shut); tell(c.shut, 'Pistas cerradas', 'Pista cerrada'); tell(c.opened, 'Pistas abiertas', 'Pista abierta');
  }
  private nightWas = -1;
  /** Avería de un circuito de focos: se encienden las balizas de emergencia hasta que se repara. */
  blackout(g: number) { const I = this.d.infra, b = I.boxes.find((q) => q.g === g)!; I.fail = g; this.d.hud.note(`Sin luz en ${CIRCUITS[g].name}. Revisa el cuadro eléctrico`, 6); if (!this.mission && !this.script && this.bag) this.goal(`Repara el cuadro de luz: ${CIRCUITS[g].name}`, { x: b.x, z: b.z, label: 'Cuadro de luz' }); }
  /** Último barrido: bajar la pista entera comprobando que no queda nadie. */
  *sweep(): Script {
    const go = this.memo.leg !== undefined ? 0 : yield* this.talk('Central', 'Telecabina cerrada al público. Falta el último barrido: bajar la azul entera y confirmar cada tramo. ¿Lo haces tú?', ['Recibido, hago el barrido', 'Que lo haga otra patrulla'], 40);
    if (go !== 0) { this.say('Central', 'Recibido. Lo hace otro equipo. Termina la jornada cuando quieras.'); this.script = null; this.goal('De patrulla. Esquía o espera un aviso'); return; }
    if (this.memo.leg === undefined) this.say('Central', 'Gracias. Empieza por el tramo alto.'); const names = ['tramo alto', 'tramo medio', 'pala del bosque', 'tramo bajo'];
    for (const [i, z] of [-150, -450, -760, -1060].entries()) {
      if (i < (this.memo.leg ?? 0)) continue; this.memo.leg = i; const x = pisteAt(z)[0]; this.goal(`Último barrido: ${names[i]}`, { x, z, label: 'Barrido' });
      while (this.dist(x, z) > 26) yield;
      this.d.sound.tone('ok'); this.d.hud.note(`${names[i].charAt(0).toUpperCase()}${names[i].slice(1)} despejado`);
    }
    this.swept = true; this.earn('barrido', 120, 'Último barrido', 'sweep'); this.say('Central', 'Recibido, pista despejada. La telecabina sigue en marcha para el personal: vuelve a la base.');
    this.goal('Vuelve a la base y termina la jornada', { ...this.spot('rest'), label: 'Base' }); this.script = null;
  }
  /** Tu litera: dormir hasta mañana o echar una siesta. Te levantas al lado de la cama. */
  private sleep(bed = { x: BUNK.x - 1.2, z: BUNK.z - 0.2, h: -Math.PI / 2, y: undefined as number | undefined }) {
    const { hud, day } = this.d; if (this.mission || this.script || this.siren) { hud.note('Ahora no: hay trabajo en marcha'); return; }
    const up = (fn: () => void) => this.go(() => { fn(); this.walk.place(bed.x, bed.z, bed.h, bed.y); this.set('walk'); this.d.chase.snapWalk(this.walk); this.onSave?.('puerta'); }), late = day.hour >= 15.5;
    this.d.input.release(); hud.sheet('Tu litera', `Son las ${day.clock}.`, [
      { label: 'Dormir hasta mañana', run: () => this.endDay(bed) },
      ...(late ? [] : [{ label: 'Siesta de una hora', run: () => up(() => { day.hour += 1; this.callT = Math.max(this.callT, 20); hud.note('Una hora de siesta', 3); }) }]), { label: 'Ahora no', run: () => {} }]);
  }
  /** Jornada completada: resumen, sueldo y día siguiente. */
  private endDay(bed: { x: number; z: number; h: number; y?: number } | null = null) {
    const c = this.career, d = c.day, w = c.wage(), { hud, day } = this.d; this.d.input.release();
    const next = () => { const paid = c.close(`${c.epoch}:${this.shifts}:sueldo`); this.go(() => {
      this.shifts++; this.newDay(); day.hour = bed ? 8.2 : 8.7; this.park(); if (bed) this.walk.place(bed.x, bed.z, bed.h, bed.y); else this.walk.place(HOME.x, HOME.z, HOME.h); this.set('walk'); this.d.chase.snapWalk(this.walk); this.d.tracks.clear(); this.bag = false; this.d.model.setBag(false); this.callT = bed ? 40 : 25; this.goal(bed ? 'Equípate en tu taquilla' : 'Entra en la base y equípate en tu taquilla');
      if (paid) hud.gain(`+${nf(paid.wage.total)} créditos`, 'Sueldo de la jornada', undefined, () => this.d.sound.tone('ok')); this.onSave?.('rescate'); }); };
    hud.sheet(w ? 'Jornada completada' : 'Fin de la jornada', w ? `${day.clock}. ${this.swept ? 'Pista barrida y cerrada.' : 'El último barrido lo ha hecho otra patrulla.'}` : `${day.clock}. Sin trabajo apuntado hoy: no hay sueldo.`, [{ label: w ? `Cobrar ${nf(w.total)} créditos y empezar otro día` : 'Empezar otro día', run: next }, { label: 'Seguir de guardia', run: () => {} }],
      { stats: [['Rescates', String(d.rescues)], ['Revisiones', String(d.inspections)], ['Por otros equipos', String(this.helped)], ['Caídas', String(this.drops)], ...(this.ops.active.length ? [['Pasan al turno de noche', String(this.ops.active.length)] as [string, string]] : []), ['XP de hoy', `${nf(d.xp)} XP`], ['Créditos de hoy', nf(d.credits)], ...(w ? w.lines.map(([t, n]) => [t, `${nf(n)} cr.`] as [string, string]) : []), ['Rango', `${c.title}, nivel ${c.level}`]] });
  }
  private swapAtHome() { const c = this.career; c.bike = c.using('moto').id; this.dress(); }
  private hurt(n: number) { if (this.calm !== null && this.sled.loaded && this.sled.by) this.calm = Math.max(0, this.calm - n); }
  private beacon(dt: number) {
    const m = this.beaconAt ?? this.mission!, d = this.dist(m.x, m.z); this.sig = clamp(1 - (d - 10) / 190, 0.02, 1);
    if ((this.sigT -= dt) <= 0) { this.sigT = lerp(1.7, 0.16, Math.pow(this.sig, 1.4)); this.d.sound.tone('beep', this.sig); }
  }
  private bounds() {
    if (this.mode === 'fly' || this.mode === 'ride') return;
    const p = this.pos;
    if (p.x > AREA.x0 + 12 && p.x < -AREA.x0 - 12 && p.z > AREA.z0 + 14 && p.z < 90) return;
    if (this.mode === 'ski') { const z = clamp(p.z, FINISH_Z, 10), k = pisteAt(z); this.d.hud.note('Fuera de la zona de patrulla', 2.6); this.d.phys.reset(k[0], z); this.d.chase.snap(this.d.phys); if (this.sled.by === 'ski') this.sled.place(k[0], z + 2.3, 0), (this.sled.by = 'ski'); }
    else { p.x = clamp(p.x, AREA.x0 + 12, -AREA.x0 - 12); p.z = clamp(p.z, AREA.z0 + 14, 90); }
  }
  tow(dt: number) {
    const s = this.sled, { rig, tracks, phys } = this.d, moving = this.speed > 0.3;
    if (s.by === 'ski' && this.mode === 'ski') {
      const f = [Math.sin(phys.heading), -Math.cos(phys.heading)]; s.pull(phys.pos.x - f[0] * 0.30, phys.pos.z - f[1] * 0.30); rig.tow = s.grips;
    } else if (s.by === 'mano' && this.mode === 'walk') { const q = this.patient.pos; rig.tow = null; this.hauling(dt); if (Math.hypot(s.pos.x - q.x, s.pos.z - q.z) < 5) s.by = null;
    } else { rig.tow = null; if (s.by === 'mano') s.by = null; this.haul = null; if (s.by === 'moto') { const m = this.moto; s.pull(m.pos.x - Math.sin(m.heading) * 1.56, m.pos.z + Math.cos(m.heading) * 1.56); } }
    s.update(dt); const hand = s.by === 'mano'; this.walk.drag = hand ? 0.35 : 0; if (hand || !(this.med.owns || this.cross.owns || this.lift.owns)) this.walk.hands = hand ? s.grips : null; if (hand || !(this.med.owns || this.cross.owns || this.lift.owns)) this.walk.hold = damp(this.walk.hold, hand && this.haul && this.haul.t > 0.01 || this.haul?.t! < 0 ? 1 : 0, 8, dt);
    if (s.by && moving) { const h = s.heading; tracks.trail('sled', s.pos.x, s.pos.z, Math.sin(h), -Math.cos(h), 0.30, 0.5); } else if (!s.by) tracks.cut('sled');
    if (this.sled.loaded) {
      const p = this.patient; if (!p.wrap) p.cover('trineo'); p.act = 'lie'; p.heading = s.heading; p.tilt = this.tiltQ(s);
      p.pos.copy(this.v.set(0, 0.10, -0.02).applyMatrix4(s.root.matrixWorld));
    }
  }
  /** Camilla a mano: `t` ≥ 0 mientras se coloca (ir a las varas y girarla hacia arriba), -1 tirando; `back`: del cuerpo a las varas. */
  private haul: { t: number; back: number; best?: number; wait?: number } | null = null;
  private hauling(dt: number) {
    const H = (this.haul ??= { t: -1, back: 0.34 }), s = this.sled, w = this.walk, q = this.patient.pos;
    if (H.t >= 0) {
      const h = s.hitch(this.v), X = h.x + Math.sin(s.heading) * H.back, Z = h.z - Math.cos(s.heading) * H.back, d = Math.hypot(X - w.pos.x, Z - w.pos.z), turn = wrapAngle(Math.atan2(q.x - s.pos.x, s.pos.z - q.z) - s.heading), da = wrapAngle(s.heading - w.heading);
      if (H.t === 0) { const k = Math.min(1, (1.1 * dt) / Math.max(d, 1e-4)); /* con un árbol o una roca en medio no se llega a las varas: entonces arrima él la camilla */ H.wait = d < (H.best ?? 1e9) - 0.004 ? 0 : (H.wait ?? 0) + dt; H.best = Math.min(H.best ?? 1e9, d); if (H.wait > 0.6) { s.pos.x += (w.pos.x - X) * k; s.pos.z += (w.pos.z - Z) * k; } else { w.pos.x += (X - w.pos.x) * k; w.pos.z += (Z - w.pos.z) * k; } w.heading = wrapAngle(w.heading + clamp(da, -2.6 * dt, 2.6 * dt)); w.speed = d > 0.05 ? 1.1 : 0; if (d < 0.02 && Math.abs(da) < 0.05) H.t = 0.02; } // hasta las varas
      else { H.t += dt; const r = clamp(turn * 3, -0.5, 0.5) * smoothstep(0.35, 0.9, H.t); s.heading = wrapAngle(s.heading + r * dt); const e = s.hitch(this.v); w.pos.x = e.x + Math.sin(s.heading) * H.back; w.pos.z = e.z - Math.cos(s.heading) * H.back; w.heading = s.heading; w.speed = Math.abs(r) * 2.3; if (Math.abs(turn) < 0.06) H.t = -1; } // la gira paso a paso
      w.pos.y = damp(w.pos.y, this.d.world.height(w.pos.x, w.pos.z), 22, dt);
    } else s.pull(w.pos.x - Math.sin(w.heading) * H.back, w.pos.z + Math.cos(w.heading) * H.back);
    // en cuesta las varas se vencen hacia atrás: se acerca lo justo para llevarlas junto a las caderas
    const gx = (s.grips[0].x + s.grips[1].x) / 2 - w.pos.x, gz = (s.grips[0].z + s.grips[1].z) / 2 - w.pos.z, b = -gx * Math.sin(w.heading) + gz * Math.cos(w.heading); if (H.t !== 0) H.back = clamp(H.back + clamp(0.16 - b, -0.5, 0.5) * 3 * dt, -0.6, 0.5);
  }
  private q = new THREE.Quaternion();
  /** Orientación de la camilla sin el rumbo, que ya lo pone la figura. */
  private tiltQ(s: Sled) { return this.q.copy(s.root.quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), s.heading)); }
  private syncMoto(dt: number) {
    const m = this.moto, s = Math.sin(m.heading), c = -Math.cos(m.heading), w = this.d.world, h = (f: number, r: number) => w.height(m.pos.x + s * f - c * r, m.pos.z + c * f + s * r);
    const pt = Math.atan((h(1.1, 0) - h(-0.9, 0)) / 2.0), rl = Math.atan((h(0, 0.5) - h(0, -0.5)) / 1.0);
    this.mp = damp(this.mp, pt, 12, dt); this.mr = damp(this.mr, rl - m.lean * 0.22, 10, dt);
    const r = this.motoRoot; r.position.set(m.pos.x, (h(1.1, 0) + h(-0.9, 0)) / 2 + 0.035 /* los esquís apoyan sobre la nieve, no dentro */ + (m.gas > 0.02 ? Math.sin(this.day * 71) * 0.003 : 0), m.pos.z); r.rotation.set(this.mp, -m.heading, this.mr, 'YXZ'); r.updateMatrixWorld();
  }
  private mp = 0; private mr = 0; private wk = { pos: new THREE.Vector3(), heading: 0, speed: 0, act: 'sit' as Act, look: 0, hands: null as [THREE.Vector3, THREE.Vector3] | null, tilt: null as THREE.Quaternion | null };
  private hands: [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(), new THREE.Vector3()]; private mq = new THREE.Quaternion();

  // ---------------------------------------------------------------- presentación
  present(dt: number, camera = true) {
    const { rig, phys, chase, tracks, spray, sound, hud, input, model } = this.d, cam = chase.cam;
    model.setBag(this.bag || !!this.free, !this.med.shown, !this.med.inside); this.dress();
    if (this.mode === 'walk') { if (!this.lift.drive(dt) && !this.lift.owns && !this.cross.drive(dt)) this.med.drive(dt, this.cur?.hold && this.med.active ? Math.min(1, this.held / this.cur.hold) : 0); }
    this.storm = damp(this.storm, this.stormTo, 0.35, dt); if (Math.abs(this.storm - this.stormTo) < 0.002) this.storm = this.stormTo;
    this.weather(dt);
    this.syncMoto(dt);
    this.spill.draw(this.mode === 'ski' ? phys : this.walk, true, this.mode === 'walk');
    if (this.mode === 'ski') { rig.update(dt, phys); if (!phys.lost[0] && !phys.lost[1]) tracks.update(phys, rig); }
    else if (this.auto) { const u = this.auto, w = this.wk; seatIn(u, w as never, this.hands, this.mq, UP); w.look = u.car.steer * 0.5; rig.walk(dt, w); }
    else if (this.mode === 'drive') {
      const r = this.motoRoot, w = this.wk, st = this.moto.steer;
      w.pos.set(this.moto.lean * 0.10, 0.02, 0.22).applyMatrix4(r.matrixWorld); w.heading = this.moto.heading; w.look = st * 0.4;
      w.tilt = this.mq.copy(r.quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.moto.heading));
      for (const i of [0, 1]) this.hands[i].set(i ? 0.33 : -0.33, 1.02, 0.05 + st * (i ? 0.05 : -0.05)).applyMatrix4(r.matrixWorld); w.hands = this.hands; rig.walk(dt, w);
      const m = this.moto; if (m.speed > 0.4) { const s = Math.sin(m.heading), c = -Math.cos(m.heading); tracks.trail('moto', m.pos.x - s * 0.5, m.pos.z - c * 0.5, s, c, 0.27, 0.8); for (const e of [-1, 1]) tracks.trail('skid' + e, m.pos.x + s * 0.3 - c * 0.53 * e, m.pos.z + c * 0.3 + s * 0.53 * e, s, c, 0.10, 0.5, 0.5);
        if (Math.random() < dt * m.speed * 4 * (0.4 + m.gas)) { const x = m.pos.x - s * 1.3, z = m.pos.z - c * 1.3; spray.puff(x + (Math.random() - 0.5) * 0.4, this.d.world.height(x, z) + 0.1, z, -s * 2 + m.vel.x * 0.4, 1 + Math.random() * 1.8 * (1.4 - m.groom), -c * 2 + m.vel.z * 0.4, 0.14 + Math.random() * 0.2, 0.7, 0.4); } }
    } else if (this.trip?.pod !== undefined && this.trip.phase === 'entra') { rig.poles = true; rig.update(dt, phys); } else if (this.mode === 'walk' || this.mode === 'ride') rig.walk(dt, this.walk);
    this.heli.settle(dt); if (this.mode === 'fly') this.aboard(dt);
    model.root.visible = this.trip?.phase !== 'viaje' || this.trip.pod !== undefined;
    spray.update(dt, this.mode === 'ski' ? phys : this.still, rig);
    this.med.draw(dt); this.cross.draw();
    const me = this.pos;
    if (camera) {
      const lock = hud.open; if (this.med.active && this.med.first) { if (!lock) this.med.gaze(input.dx, input.dy); } else if (!lock) chase.drag(input.dx, input.dy, this.mode === 'walk' || this.mode === 'fly' || this.mode === 'ride'); input.dx = input.dy = 0;
      if (this.mode === 'walk') chase.walk(dt, this.walk, this.inside || this.housed, this.busy === 'work' || this.busy === 'kneel' ? 1 : this.walk.low * 0.55);
      else if (this.trip?.pod !== undefined) chase.walk(dt, this.walk, false, 0);
      else if (this.mode === 'ride' && this.trip!.phase === 'viaje') { const c = this.d.base.lift.cabs[this.trip!.cab], q = this.walk.pos; chase.cabin(dt, q.x, q.y + 1.38, q.z, c.yaw); }
      else if (this.mode === 'ride') chase.walk(dt, this.walk, true, 0);
      else if (this.mode === 'fly') this.lens(dt);
      else { chase.extra = damp(chase.extra, this.auto ? this.far(this.auto) : this.mode === 'drive' ? 1.5 : this.sled.by === 'ski' ? 1.5 : 0, 2, dt); chase.update(dt, this.mode === 'ski' ? phys : this.auto?.car ?? this.moto); }
    }
    if (camera) this.boarding.blend(cam, dt); const eye = camera ? this.med.camera(dt, cam) : 0; model.bones.head.scale.setScalar(this.boarding.firstPerson || eye > 0.62 ? 0.001 : 1); this.boarding.people(dt, cam);
    for (const p of this.crew) p.update(dt, cam, me); for (const p of this.folk) p.update(dt, cam, me);
    for (const t of this.teams) for (const p of t.who) p.update(dt, cam, me); this.d.base.guests = this.guests; this.bedding.draw();
    { const other = this.fleet.lead(this.d.van, cam.position, this.auto?.van ?? null), A = this.d.van; if (other && !A.root.visible) { A.lead = false; } } this.van.update(dt, cam, spray); this.fleet.draw(dt, cam, spray);
    this.skiers.draw(dt, cam, tracks);
    this.heli.update(dt, spray, cam); this.glow(cam);
    this.motoRoot.visible = true; { const k = this.kitSkis, w = this.walk, on = !!this.prep && this.mode === 'walk'; k.visible = on; this.packed.visible = (this.mode === 'walk' || this.mode === 'fly') && this.bag && !on && !this.indoors && !this.spill.active && !this.med.skiOff && !this.cross.on && !this.cross.moving; if (on) { const s = Math.sin(w.heading), c = -Math.cos(w.heading), x = w.pos.x + s * 0.42, z = w.pos.z + c * 0.42, W = this.d.world; k.position.set(x, W.height(x, z) + 0.02, z); k.rotation.set(Math.atan((W.height(x + s * 0.7, z + c * 0.7) - W.height(x - s * 0.7, z - c * 0.7)) / 1.4), -w.heading, 0, 'YXZ'); } }
    sound.update({ mode: this.mode === 'fly' || this.mode === 'ride' ? 'walk' : this.mode, speed: this.mode === 'fly' ? this.speed * 0.4 : this.speed, groom: this.mode === 'ski' ? phys.groom : 1, steer: phys.steer, skid: phys.skid, landed: phys.landed, crashed: phys.crashed, inside: this.inside, gas: this.moto.gas, engine: this.onMoto ? 1 : 0,
      heli: this.heliHeard(cam.position, dt), storm: this.storm, van: this.motorHeard(cam.position), sled: this.heardSled(cam.position), siren: this.heardSiren(cam), motion: phys.mode === 'ski' });
    phys.landed = phys.crashed = 0;
    this.interface(cam);
  }
  /** el motor diésel más cercano: la ambulancia, la flota o el que llevas */
  private motorHeard(eye: THREE.Vector3) { const v = this.van, d = v.pos.distanceTo(eye), q = this.fleet.loud(eye), a = { dist: d, speed: v.speed, on: v.here, horn: v.horn }; if (this.auto) return { dist: 4, speed: Math.abs(this.auto.car.speed) + this.auto.car.gas * 3, on: true, horn: false }; return q && (!v.here || (q.d < d && !v.horn)) ? { dist: q.d, speed: q.u.id === 'pisapistas' ? 7 + Math.abs(q.u.car.speed) : Math.abs(q.u.car.speed), on: true, horn: false } : a; }
  private aw: Walker = { pos: new THREE.Vector3(), heading: 0, speed: 0, act: 'climb' };
  /** El cuerpo del jugador mientras sube, viaja y baja. */
  private aboard(dt: number) {
    const m = this.boarding.pose(), { rig, chase } = this.d; if (!m) { rig.walk(dt, this.walk); return; }
    const w = this.aw, o = this.boarding.firstPerson ? clamp(wrapAngle(chase.heading - this.heli.heading), -1.1, 1.1) * 0.35 : 0; w.pos = m.pos; w.heading = m.heading; w.tilt = m.tilt; w.body = m.body; w.look = m.look + o; rig.walk(dt, w);
  }
  /** Cámara de vuelo: el costado mientras se sube o se baja, los ojos una vez sentado, o la vista exterior si se elige. */
  private lens(dt: number) {
    const { chase } = this.d, b = this.boarding, h = this.heli; if (!b.inside) { b.watch(chase.cam, dt); this.seated = false; return; }
    if (!this.seated) { this.seated = true; b.hop(chase.cam, 1.5); chase.snapCabin(h.heading); chase.snapHeli(h); chase.face(h.heading); }
    if (b.outside) { chase.heli(dt, h); this.out = true; return; }
    if (this.out) { this.out = false; chase.face(h.heading); }
    const q = b.eye(this.v); chase.cabin(dt, q.x, q.y, q.z, h.heading, h.root.quaternion);
  }
  private seated = false; private out = false;
  private still = { pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, speed: 0, mode: 'air', landed: 0, crashed: 0, brush: 0 } as any;
  private hd = 0; private heliHeard(eye: THREE.Vector3, dt: number) {
    const h = this.heli, d = h.pos.distanceTo(eye), v = clamp((d - this.hd) / Math.max(dt, 1e-3), -60, 60); this.hd = d;
    return { state: h.state, touch: h.phase === 'contacto', rpm: h.rpm, engine: h.engine, load: h.load, dist: d, away: v };
  }
  private eye = new THREE.Vector3();
  private get guests() { return this.teams.flatMap((t) => t.who.map((p) => p.pos)); }
  /** Destello del girofaro sobre lo que tiene cerca. Comparte la tercera luz móvil con la ambulancia, que está en el valle. */
  private glow(cam: THREE.Camera) {
    if (G.uPt.value[2].w > 0.001 || G.uSp.value[1].w > 0.001) { G.uAux.value = 1; if (this.van.pos.distanceTo(cam.position) < 230) return; }
    const a = this.d.base.alarm; if (a.glow <= 0.01 || a.at.distanceTo(cam.position) > 160) return; G.uPt.value[2].set(a.at.x, a.at.y, a.at.z, a.glow * (this.inside ? 0.55 : 1.1 + 1.6 * this.d.day.night)); G.uPtC.value[2].set(1, 0.07, 0.03); G.uAux.value = 1;
  }
  private heardSled(eye: THREE.Vector3) { let k = 0, speed = 0, gas = 0; for (const t of this.teams) if (t.running) { const d = Math.hypot(t.pos.x - eye.x, t.pos.y - eye.y, t.pos.z - eye.z), q = 1 / (1 + Math.max(0, d - 4) / 14) * smoothstep(260, 140, d); if (q > k) { k = q; speed = t.moto.speed; gas = t.moto.gas; } } return { k, speed, gas }; }
  private heardSiren(cam: THREE.Camera) { const m = this.d.base.alarm.mast, e = cam.matrixWorld.elements, dx = m.x - cam.position.x, dy = m.y - cam.position.y, dz = m.z - cam.position.z, dist = Math.hypot(dx, dy, dz) || 1; return { on: !!this.siren?.horn, dist, pan: (dx * e[0] + dy * e[1] + dz * e[2]) / dist * 0.8 }; }
  private weather(dt: number) {
    const s = this.storm; G.uStorm.value = s; G.uHaze.value = 1 + s * 5; this.d.day.apply(s);
    const e = this.d.chase.cam.position; if (dt > 0.004) { const q = G.uEyeV.value as THREE.Vector3, k = 1 - Math.exp(-dt * 6); q.x += ((e.x - this.eye.x) / dt - q.x) * k; q.y += ((e.y - this.eye.y) / dt - q.y) * k; q.z += ((e.z - this.eye.z) / dt - q.z) * k; if (q.length() > 45) q.set(0, 0, 0); } this.eye.copy(e);
    G.uWind.value.x += dt * s * 9; G.uWind.value.y += dt * s * 1.6; G.uWind.value.z += dt * s * 4;
  }
  private interface(cam: THREE.PerspectiveCamera) {
    const { hud } = this.d, t = this.target;
    hud.clock(this.free ? mmss(this.free.t) : this.mission ? mmss(this.time) : this.d.day.clock);
    if (this.mode !== 'walk') hud.speed(this.speed); if (this.mode === 'fly') hud.mode(this.heli.onGround ? 'walk' : 'fly');
    hud.patient(this.sled.loaded ? this.calm : null, this.calm !== null && this.calm <= 0);
    hud.swap(this.med.active ? (this.med.idle && !this.med.hand ? 'Levantarte' : null) : this.cross.busy ? null : this.mode === 'fly' && this.boarding.inside ? (this.boarding.outside ? 'Vista interior' : 'Vista exterior') : this.free || this.travel || this.mode === 'fly' || this.mode === 'ride' ? null : this.mode === 'walk' ? (this.inside ? null : 'Esquís') : this.speed < 2.4 ? (this.mode === 'ski' ? 'A pie' : 'Bajar') : null);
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
    for (const u of this.fleet.list) if (!('make' in u.van) && u.id !== 'logistica' && u.id !== 'personal' && n(u.car.pos)) o.push(u.van.root);
    if (n(this.sled.pos)) o.push(this.sled.root); if (n(this.moto.pos)) o.push(this.motoRoot);
    for (const h of [this.amb, this.air, this.clinic]) if (h.root.visible && n(h.pos)) o.push(h.root);
    for (const t of this.teams) { if (n(t.moto.pos)) o.push(t.root); if (n(t.sled.pos)) o.push(t.sled.root); }
    for (const q of [...this.crew, ...this.folk, ...this.skiers.list, ...this.locals.list, ...this.town.list, ...this.teams.flatMap((t) => t.who)]) if (q.fig.root.visible && n(q.pos)) o.push(q.fig.root);
    o.push(...this.med.casters(), ...this.bedding.casters(), ...this.lift.casters(), ...this.cross.casters());
    return o;
  }
}
