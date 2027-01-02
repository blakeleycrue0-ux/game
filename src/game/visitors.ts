/**
 * Visitantes de la estación. Cada uno existe siempre y hace el ciclo completo: baja la pista, se quita los esquís,
 * entra a pie, hace cola, sube en telecabina, sale arriba, descansa un rato y vuelve a bajar.
 * Cerca del jugador esquían con la física del juego; lejos avanzan por el mismo trazado con un cálculo barato.
 * Nunca se recolocan: al alejarse y volver siguen donde les toca.
 */
import * as THREE from 'three';
import { clamp, rng, wrapAngle } from '../core/math';
import { SkierPhysics, type Controls } from '../player/physics';
import type { Tracks } from '../player/snowfx';
import type { ChairLift } from '../world/chair';
import { ChairLine, MOUTHQ, LATE, SNOW } from './chairline';
import { FINISH_Z, LIFT_BOT, LIFT_TOP, RUNS } from '../world/layout';
import { local, type buildLift } from '../world/lift';
import type { World } from '../world/ground';
import { boardGeometry, skisGeometry } from '../world/gear';
import { route, SPOTS } from '../world/plaza';
import { clothes, Person, PUPIL, show, TEACHER } from './people';
import { Spill } from './spill';
import type { Rig } from '../player/rig';
import { travel } from '../player/mocap';
import { fallen } from '../player/physics';
import { leanAt, pickRoute, ROUTES, routeAt, type Route } from '../world/routes';
import { DROP_IN } from '../world/park';
import { onFoot, severity, type Body } from './crowd';

type Lift = ReturnType<typeof buildLift>;
type State = 'fila' | 'monta' | 'silla' | 'sale' | 'esqui' | 'andar' | 'cola' | 'embarca' | 'viaja' | 'baja' | 'prepara' | 'descansa' | 'marcha' | 'casa' | 'caido' | 'herido' | 'testigo' | 'parte' | 'recoge' | 'socorre' | 'vuelve';
/** Alguien tendido en la nieve sin esquís: visitante o jugador. */
export interface Downed { phys: SkierPhysics; rig: Rig }
interface Aid { v: Downed; who: Visitor | null; /** va, se agacha, tira, suelta y vuelve */ ph: 0 | 1 | 2 | 3; t: number; at: THREE.Vector3; grip: [THREE.Vector3, THREE.Vector3] }
const NEAR = 190, FAR = 230;
/** snowpark: línea de salida y final, en Z, y velocidad con la que se baja cada línea */
const PARK = RUNS.find((r) => r.id === 'park')!.path, PARK_IN = PARK.find((p) => p.s >= DROP_IN)!.z, PARK_OUT = PARK[PARK.length - 1].z + 24, PARK_V = [8.2, 11.6, 14.4];
const W = (st: number, x: number, z: number): [number, number] => { const p = local(st, x, z); return [p.x, p.z]; };
/** del final de pista a la cola: puerta del lado de subida y pasillo entre barandillas */
const IN = [W(1, -9.6, -6), W(1, -6.6, -6), W(1, -4.85, -5.2)];
const TAIL: [number, number][] = [W(1, -4.9, 2.9), ...[0, 1, 2, 3, 4, 5, 6].map((i) => W(1, -4.85, 1.9 - i * 0.95)), W(1, -5.05, -5.0), W(1, -5.95, -5.75), ...Array.from({ length: 26 }, (_, i) => W(1, -6.9 - i * 0.92, -6 - Math.sin(i * 0.22) * 0.5))];
const slot = (i: number): [number, number] => TAIL[Math.min(i, TAIL.length - 1)];
/** de la cabina a la calle por el pasillo exterior */
const OUT = [W(0, -6.4, 3.0), W(0, -6.4, -5.6), W(0, -9.4, -6)];
/** salida del valle, hacia el aparcamiento detrás del puesto médico */
const HOME: [number, number][] = [[-50, -1279], [-10, -1278], [32, -1279], [58, -1282]];
/** Quién viene hoy. `n` personas juntas; los monitores llevan alumnos y las familias, niños. Con equipos modestos sobran los del final. */
type Kind = 'solo' | 'amigos' | 'familia' | 'clase';
const PARTY: [Kind, number, number][] = [['solo', 1, 2], ['clase', 5, 0], ['solo', 1, 1], ['amigos', 3, 2], ['familia', 4, 0], ['solo', 1, 2], ['solo', 1, 0], ['amigos', 2, 1], ['solo', 1, 1], ['solo', 1, 2], ['amigos', 2, 1], ['clase', 4, 1], ['solo', 1, 0], ['familia', 3, 1], ['solo', 1, 2], ['amigos', 4, 2], ['solo', 1, 1], ['solo', 1, 0], ['amigos', 2, 1], ['solo', 1, 2], ['familia', 4, 1], ['solo', 1, 1]];
/** principiante, medio y experto: velocidad, anchura y ritmo de las curvas */
const LEVEL = [{ v: [4.2, 6.2], amp: [4.5, 7.5], wl: [26, 36], care: 0.55, fall: 3 }, { v: [6.8, 9.5], amp: [3, 6], wl: [22, 34], care: 0.8, fall: 1.2 }, { v: [10.5, 14.5], amp: [1.6, 4], wl: [13, 24], care: 1, fall: 0.5 }] as const;

const UP = new THREE.Vector3(0, 1, 0), ZX = new THREE.Vector3(1, 0, 0);
export class Visitor extends Person {
  /** ha visto una señal de accidente */ warned = false; /** va demasiado rápido: cuánto más de lo suyo */ rush = 0; /** le han dado el alto */ stop = false; /** sin forfait: al llegar abajo se marcha */ out = false; /** advertencias de hoy, y si va más despacio desde entonces */ warns = 0; calmed = false;
  /** telesilla: silla que ocupa, de dónde parte cada maniobra y si va a cogerla al acabar la bajada */ pod = -1; from: [number, number] = [0, 0]; fromY = 0; /** cabina: lo que le falta para llegar a su asiento */ ease = 0; lag = [0, 0, 0, 0]; slid = false; up: boolean | null = null;
  private floor: (x: number, z: number) => number;
  state: State = 'esqui'; path: [number, number][] = []; t = 0; cab = -1; seat = 0; spot = -1; near = false; falls = 0; mishap = 0;
  /** tras un golpe a pie: a qué vuelve y cómo resbala */ back: { state: State; t: number } | null = null; slide = new THREE.Vector3(); /** gravedad pendiente de un golpe esquiando */ hurt: 0 | 1 | 2 = 0; /** parado mirando lo que ha pasado */ gawk = 0; eye = { x: 0, z: 0 }; /** atención 0..1: los despistados reaccionan tarde */ care = 1; /** despiste en curso: va pegado a la trazada del de delante */ lapse = 0; lead: Visitor | null = null; private bed = new THREE.Vector3(); private laid = false;
  held = 0; was = { x: 0, z: 0 }; turnL = false; /** con quién va, puesto en el grupo y nivel */ boss: Visitor | null = null; idx = 0; kind: Kind = 'solo'; level = 1; /** parada en pista */ halt = 0; waited = 0; /** próxima parada */ mark = -120; /** puesto en la cola */ q = 99; /** sentado 0..1 */ sit = 0; /** lo que lleva: tabla o esquís, en la mano o en el suelo */ gear!: THREE.Mesh; board = false; private lean = 0; private cross = 0; private bt = new THREE.Quaternion(); private b2 = new THREE.Quaternion(); private n = new THREE.Vector3();
  /** esquís y bastones que se le han soltado */ spill!: Spill; /** ayuda que está dando */ aid: Aid | null = null; /** le gustaría que le ayudasen */ calls = false; get bedAt() { return this.bed; }
  readonly phys: SkierPhysics; c: Controls = { steer: 0, brake: 0, tuck: 0, jump: false };
  constructor(scene: THREE.Object3D, w: World, share: SkierPhysics, public id: number, readonly off: number, readonly amp: number, readonly wl: number, readonly v: number, wearing = clothes(id)) { super(scene, w, wearing); this.civil = true; this.floor = (x, z) => w.height(x, z); this.phys = new SkierPhysics(w, [], share); this.spill = new Spill(scene, w, this.fig, this.phys); }
  /** Material en la mano, de pie a su lado; en la nieve mientras se prepara; en el portaesquís de la cabina mientras viaja. */
  carry() {
    const g = this.gear, h = this.heading; if (this.spill.active) { this.spill.draw(this, this.fig.root.visible); if (!this.board && this.state !== 'caido') { g.visible = false; this.laid = false; return; } } if (this.state === 'descansa' && !this.path.length || this.state === 'parte' && this.sit > 0) { const q = SPOTS[this.spot], a = q?.seat ? q.h : h; if (!this.laid) { this.laid = true; const k = q?.seat ? 1.5 : -0.75, e = q?.seat ? (q.via![0] > q.x ? 1.25 : -1.25) : 0.35; this.bed.set(q?.seat ? q.x + e : this.pos.x + Math.sin(a) * k + Math.cos(a) * e, 0, q?.seat ? this.pos.z - Math.cos(a) * -0.75 : this.pos.z - Math.cos(a) * k + Math.sin(a) * e); this.bed.y = this.floor(this.bed.x, this.bed.z) + 0.02; } g.visible = this.fig.root.visible; g.position.copy(this.bed); g.quaternion.setFromAxisAngle(UP, -a - (q?.seat ? 0 : 0.5)); return; }
    const s = Math.sin(h), c = -Math.cos(h), at = (r: number, y: number, f: number) => g.position.set(this.pos.x + s * f - c * r, this.pos.y + y, this.pos.z + c * f + s * r); g.visible = this.fig.root.visible && this.act !== 'sit';
    if (!g.visible) { this.laid = false; return; }
    if (this.state === 'herido' || this.state === 'testigo' || this.state === 'caido' || this.state === 'socorre') { // suelto en la nieve, a su lado
      if (!this.laid) { this.laid = true; this.bed.set(this.pos.x - c * 0.85, 0, this.pos.z + s * 0.85); this.bed.y = this.floor(this.bed.x, this.bed.z) + 0.03; g.quaternion.setFromAxisAngle(UP, -h - 0.5); } g.position.copy(this.bed); return;
    }
    this.laid = false;
    if (this.state === 'prepara' || this.state === 'vuelve' && this.t < 0) { at(0, 0.02, 0.62); g.position.y = this.floor(g.position.x, g.position.z) + 0.02; g.quaternion.setFromAxisAngle(UP, -h - Math.PI / 2); }
    else { at(0.40, 0.88 + Math.abs(Math.sin(this.rig.stride * 6.283)) * 0.02 * Math.min(1, this.speed), 0.10); g.quaternion.setFromAxisAngle(UP, -h - Math.PI / 2).multiply(this.b2.setFromAxisAngle(ZX, Math.PI / 2 - 0.10)); }
  }
  /** Descenso en tabla: cuerpo de lado, canto según el giro y derrape al frenar. */
  surf(dt: number) {
    const q = this.phys, k = Math.min(1, dt * 7), gone = fallen(q.mode), fall = q.mode === 'fall' || q.mode === 'down' || (q.mode === 'getup' && q.rise < 0.35), up = q.mode === 'getup' ? 1 - q.rise : 0, h = q.heading; this.lean += (clamp(q.edge * 0.62 + q.latAcc * 0.018, -0.7, 0.7) * Math.min(1, q.speed / 6) - this.lean) * k; this.cross += ((q.brake > 0.3 ? 1.05 * q.stopSide : 0) + (q.speed < 1 || gone ? 1.2 : 0) - this.cross) * Math.min(1, dt * 4);
    this.n.set(q.normal.x, q.normal.y, q.normal.z).normalize(); this.bt.setFromUnitVectors(UP, this.n); this.b2.setFromAxisAngle(this.n.set(Math.sin(h), 0, -Math.cos(h)), this.lean); this.bt.multiply(this.b2);
    const y = h + this.cross; this.rig.poles = false; const p = this.pos;
    if (fall) { this.sink.set(p.x, p.y - 0.53, p.z); this.rig.walk(dt, { pos: this.sink, heading: h + Math.PI / 2, speed: 0, act: 'sit', look: -0.6 }); }
    else this.rig.walk(dt, { pos: p, heading: y + Math.PI / 2, speed: 0, act: 'ride', look: -1.15, tilt: this.bt, low: clamp(q.load - 0.9 + Math.abs(this.lean) + up * 1.5, 0, 1) });
    const g = this.gear; g.visible = this.fig.root.visible; g.position.copy(p); if (fall) { g.position.x += Math.cos(h) * 0.42; g.position.z += Math.sin(h) * 0.42; g.position.y = this.floor(g.position.x, g.position.z) + 0.03; } g.quaternion.copy(this.bt).multiply(this.b2.setFromAxisAngle(UP, -y));
  }
  private sink = new THREE.Vector3();
  /** bajada que lleva y cuántas ha hecho */ route: Route = ROUTES[0]; lap = 0; /** en una pieza del parque, y si corrige bien o mal */ onRail = false; nerve = 1; /** segundos esperando a un caído, y tregua si ya ha esperado bastante */ vigil = 0; tired = 0; /** atascado contra algo: cuánto lleva, y maniobra para rodearlo */ jam = 0; dodge = 0; side = 1; /** segundos fuera de la pista */ lost = 0;
  /** dentro del snowpark: metros hasta la zona de espera (negativo, ya ha salido); null fuera */ park(z: number) { return this.route.lane < 0 || z > PARK_IN + 34 || z < PARK_OUT ? null : z - PARK_IN; }
  line(z: number) { const k = routeAt(this.route, z); if (this.park(z) !== null) return k[0] + ((this.id % 5) - 2) * 0.03; return k[0] + clamp(this.off + Math.sin((z / this.wl) * 6.28) * this.amp, -k[1] + 3, k[1] - 3); }
}

/** obstáculo que se rodea; con `wide`, zona señalizada: además se frena al verla desde `far` */
export interface Block { x: number; z: number; wide?: number; far?: number; /** nadie baja mientras dure: se espera ladera arriba */ stop?: boolean }
/** a pie por la estación: se aparta de vehículos y helicóptero */ const ONFOOT = new Set<State>(['andar', 'cola', 'marcha', 'descansa', 'testigo', 'casa']);
export class Visitors {
  readonly line: ChairLine; readonly list: Visitor[] = []; on = true; /** la telecabina admite público */ open = true;
  /** alguien necesita ayuda tras un choque; devuelve false si ahora no se puede abrir otro aviso */ onHurt: (p: Person & { pos: THREE.Vector3 }, level: 1 | 2) => boolean = () => false; /** golpe a la vista: sonido */ onKnock: (x: number, z: number, v: number) => void = () => {};
  /** plazas ocupadas por cabina; el jugador también cuenta */
  taken = -1;
  constructor(scene: THREE.Object3D, private w: World, share: SkierPhysics, private lift: Lift, n: number, mat: THREE.Material, pods: ChairLift) {
    this.line = new ChairLine(pods, w);
    const tops = [0x26323c, 0x8c2f22, 0x3a5a48, 0xc9a23a], plank = tops.map(boardGeometry), skis = tops.map(skisGeometry);
    const r = rng(5), lerp = (a: readonly [number, number] | readonly number[]) => a[0] + (a[1] - a[0]) * r(), total = Math.min(n, PARTY.reduce((a, p) => a + p[1], 0)); let g = 0;
    for (const [kind, size, lv] of PARTY) {
      const first = this.list.length; if (first >= total) break; const L = LEVEL[lv], off = (r() - 0.5) * 17, amp = lerp(L.amp), wl = lerp(L.wl), v = lerp(L.v), boards = kind === 'amigos' ? g % 2 === 1 || size > 2 : kind === 'solo' && g % 3 === 2;
      for (let m = 0; m < size && this.list.length < total; m++) {
        const i = this.list.length, kid = (kind === 'clase' && lv === 0 && m > 0) || (kind === 'familia' && m >= 2), teach = kind === 'clase' && m === 0;
        const p = new Visitor(scene, w, share, i, off + (kind === 'amigos' ? (m - 1) * 2.2 : 0), amp, wl * (kind === 'amigos' ? 1 + m * 0.09 : 1), v * (kind === 'amigos' ? 1 + (r() - 0.5) * 0.12 : 1), teach ? TEACHER : kind === 'clase' ? PUPIL(i) : clothes(i)); this.list.push(p);
        p.kind = kind; p.level = teach ? 2 : lv; p.idx = m; p.boss = size > 1 ? this.list[first] : null; p.resize(kid ? 0.68 + r() * 0.13 : 0.94 + r() * 0.11);
        p.board = boards && !(kind === 'amigos' && m === 2); p.gear = new THREE.Mesh((p.board ? plank : skis)[i % 4], mat); p.gear.visible = false; if (kid) p.gear.scale.set(0.85, 1, 0.74); scene.add(p.gear);
        p.mishap = 1 + Math.floor(r() * 5); p.care = teach ? 1 : i % 4 === 2 ? 0.25 : L.care + (1 - L.care) * (((i * 7) % 5) / 4); p.mark = -90 - r() * 160;
      }
      const u = this.list.slice(first), k = (g * 0.381) % 1, z0 = -40 - (k / 0.44) * 1080; g++; // repartidos por todo el ciclo, cada grupo junto
      u.forEach((p, m) => {
        if (k < 0.44 || kind === 'clase' && g === 2) { const z = (kind === 'clase' && g === 2 ? -52 : z0) + m * 5; if (!m) this.choose(p); else { p.route = (p.boss ?? p).route; p.lap = (p.boss ?? p).lap; } this.launch(p, p.line(z), z); p.mark = Math.min(p.mark, z - 40); }
        else if (k < 0.47) { p.q = this.list.filter((o) => o.state === 'cola').length; p.place(...slot(p.q), Math.PI, 'stand'); p.state = 'cola'; p.t = turn++; }
        else if (k < 0.72 && m < 4) { p.state = 'viaja'; p.cab = this.pick(g); p.seat = m; p.act = 'reposa'; this.seatAt(p); }
        else { p.spot = this.freeSpot(p, k < 0.9); const q = SPOTS[p.spot]; p.place(q.x, q.z, q.h); p.state = 'descansa'; p.sit = q.seat ? 1 : 0; p.t = 12 + r() * 90; }
      });
    }
  }
  /** cabina de subida para el reparto inicial */
  private pick(i: number) { const up = this.lift.cabs.map((c, j) => [c, j] as const).filter(([c]) => c.at < 0 && c.x > (LIFT_TOP.x + (LIFT_BOT.x - LIFT_TOP.x) * ((LIFT_TOP.z - c.z) / (LIFT_TOP.z - LIFT_BOT.z)))); return up[(i * 7) % up.length][1]; }
  /** pistas cerradas */ readonly shut = new Set<string>();
  private choose(p: Visitor) { const b = p.boss ?? p, all = p.boss ? this.list.filter((m) => m.boss === p.boss) : [p], gone = all.find((m) => m !== p && m.state === 'esqui' && m.pos.z > -90); p.lap = gone ? gone.lap : Math.max(...all.map((m) => m.lap)) + 1; p.route = pickRoute(b.level, b.kind, b.id, p.lap, this.shut); }
  /** Pista recién cerrada: quien aún no ha entrado sigue por otra que pase por donde está. */
  divert(ids: string[]) {
    for (const p of this.list) { if (p.state !== 'esqui' || !p.route.runs.some((k) => ids.includes(k))) continue; const z = p.pos.z, first = p.route.runs.filter((k) => ids.includes(k)).map((k) => RUNS.find((r) => r.id === k)!).sort((a, b) => b.path[0].z - a.path[0].z)[0]; if (z < first.path[0].z + 6) continue;
      const on = p.route.runs.slice(0, p.route.runs.indexOf(first.id)), R = ROUTES.filter((r) => !r.runs.some((k) => this.shut.has(k)) && Math.abs(r.x[Math.max(0, Math.round(40 - z))] - p.route.x[Math.max(0, Math.round(40 - z))]) < 3).sort((a, b) => b.runs.filter((k) => on.includes(k)).length - a.runs.filter((k) => on.includes(k)).length)[0]; if (R) p.route = R; }
  }
  private launch(p: Visitor, x: number, z: number) { p.state = 'esqui'; p.near = false; p.act = 'stand'; p.pos.set(x, this.w.height(x, z), z); p.heading = 0; p.speed = 5; p.rig.reset(); }
  private walkTo(p: Visitor, path: [number, number][], state: State = 'andar') { p.state = state; p.path = [...route(p.pos.x, p.pos.z, ...path[0]), ...path.slice(1)]; p.act = 'stand'; }
  /** sigue el camino; true al final. */
  private follow(p: Visitor, dt: number, v = 1.35) { if (!p.path.length) { p.speed = 0; p.held = 0; return true; }
    // alguien le corta el paso: tras unos segundos parado, da un rodeo corto
    if (Math.hypot(p.pos.x - p.was.x, p.pos.z - p.was.z) > 0.35) { p.was.x = p.pos.x; p.was.z = p.pos.z; p.held = 0; } else if ((p.held += dt) > 2.5 + (p.id % 5) * 0.4) { p.held = 0; const a = p.heading + (p.turnL = !p.turnL, p.turnL ? 1.35 : -1.35); p.path.unshift([p.pos.x + Math.sin(a) * 0.95, p.pos.z - Math.cos(a) * 0.95]); }
    if (p.go(dt, p.path[0][0], p.path[0][1], v, p.path.length > 1)) p.path.shift(); return !p.path.length; }

  update(dt: number, me: { x: number; z: number }, cam: THREE.Camera, block: Block[], tracks: Tracks) {
    const queue = this.list.filter((p) => p.state === 'cola').sort((a, b) => a.t - b.t), { lift } = this;
    for (const p of this.list) {
      const d = Math.hypot(p.pos.x - me.x, p.pos.z - me.z); p.gawk = Math.max(0, p.gawk - dt);
      if (p.slide.lengthSq() > 1e-4 && p.state !== 'esqui') { p.pos.x += p.slide.x * dt; p.pos.z += p.slide.z * dt; this.w.push(p.pos, 0.3); p.pos.y = this.w.height(p.pos.x, p.pos.z); p.slide.multiplyScalar(Math.exp(-3.2 * dt)); }
      if (p.state === 'caido') { // al suelo, se queda un momento, hinca la rodilla y sigue con lo suyo
        p.speed = 0; p.t += dt; p.act = p.t < 1.9 + p.falls % 3 * 0.7 ? 'lie' : p.t < 4.4 ? 'hurt' : p.t < 5.6 ? 'kneel' : 'stand'; if (p.t > 6.2 && p.back) { p.state = p.back.state; p.t = p.back.t; p.back = null; } continue;
      }
      if (p.state === 'herido') { p.speed = 0; if (!p.on) { p.state = 'casa'; p.t = 0; p.tilt = null; p.place(HOME[3][0], HOME[3][1], 0); p.on = false; } continue; }
      if (p.spill.active) { p.spill.step(dt); if (d > 160 && ['casa', 'viaja', 'cola', 'descansa', 'andar'].includes(p.state)) p.spill.clear(); }
      if (p.state === 'recoge') { this.fetch(p, dt); continue; }
      if (p.state === 'socorre') { this.assist(p, dt); continue; }
      if (p.state === 'vuelve') { this.back(p, dt); continue; }
      if (p.on && ONFOOT.has(p.state)) { const was = p.pos.x; if (p.clearOff(dt)) { if (p.path.length && p.pos.x !== was && p.wary > 1.1) this.detour(p); continue; } }
      if (p.state === 'testigo') { p.speed = 0; p.t -= dt; p.face(dt, Math.atan2(p.eye.x - p.pos.x, -(p.eye.z - p.pos.z))); const v = this.list.find((q) => q.state === 'herido' && Math.hypot(q.pos.x - p.eye.x, q.pos.z - p.eye.z) < 3); p.act = !v || d < 9 ? 'stand' : 'wave'; if (!v || p.t < 0) { p.state = 'prepara'; p.t = 4.5; p.act = 'work'; } continue; }
      if (p.gawk > 0 && (p.state === 'descansa' && !p.path.length || p.state === 'andar' || p.state === 'cola' || p.state === 'marcha')) { p.face(dt, Math.atan2(p.eye.x - p.pos.x, -(p.eye.z - p.pos.z))); continue; }
      if (p.state === 'silla' || SNOW.has(p.state)) continue;
      if (p.state === 'esqui') this.ski(p, dt, d, block, tracks);
      else if (p.state === 'prepara') { p.speed = 0; if ((p.t -= dt) <= 0) { if (p.pos.z > -20) this.choose(p); this.launch(p, p.pos.x, p.pos.z); } }
      else if (p.state === 'andar') { if (this.follow(p, dt)) { p.state = 'cola'; p.t = turn++; p.q = Math.min(TAIL.length - 1, queue.length + 1); } }
      else if (p.state === 'cola') {
        if (!this.open) { this.walkTo(p, [W(1, -4.85, -5.4), W(1, -6.6, -6), W(1, -9.6, -6), ...HOME], 'marcha'); continue; }
        const i = queue.indexOf(p); if (p.q > i && Math.hypot(slot(p.q)[0] - p.pos.x, slot(p.q)[1] - p.pos.z) < 0.75) p.q--; if (p.q < i) p.q = i; const s = slot(p.q);
        if (p.go(dt, s[0], s[1], 1.1)) { const c = W(1, -2.7, 4.6); p.face(dt, i ? Math.atan2(slot(i - 1)[0] - p.pos.x, -(slot(i - 1)[1] - p.pos.z)) : Math.atan2(c[0] - p.pos.x, -(c[1] - p.pos.z))); }
        if (i === 0 && p.q === 0 && Math.hypot(s[0] - p.pos.x, s[1] - p.pos.z) < 0.6 && lift.running && lift.rate === 1) {
          const j = lift.cabs.findIndex((c, q) => c.at === 1 && c.k > 0.52 && c.k < 0.70 && this.seats(q).length < 4 && q !== this.taken);
          if (j >= 0) { p.cab = -1; const u = this.seats(j); p.seat = [0, 1, 2, 3].find((q) => !u.includes(q))!; p.cab = j; p.state = 'embarca'; p.t = 0; }
        }
      } else if (p.state === 'embarca') {
        const c = lift.cabs[p.cab], a = p.t < 1 ? 1.75 : 0.1, q = lift.point(p.cab, a, 0), y = q.y, dx = Math.hypot(q.x - p.pos.x, q.z - p.pos.z);
        if (p.t < 1 && (c.open < 0.9 || c.k > 0.93)) { p.state = 'cola'; p.t = -1; p.q = 0; p.cab = -1; continue; } // se cierra: espera a la siguiente
        p.go(dt, q.x, q.z, 1.5); if (p.t >= 1) p.pos.y = Math.max(p.pos.y, y);
        if (dx < 0.35) { if (p.t < 1) p.t = 1; else { const s = this.place(p.cab, p.seat); p.lag = [p.pos.x - s.x, p.pos.y - s.y, p.pos.z - s.z, wrapAngle(p.heading - s.h)]; p.ease = 1; p.state = 'viaja'; p.act = 'reposa'; } }
      } else if (p.state === 'marcha') { if (this.follow(p, dt)) { p.state = 'casa'; p.t = 0; } }
      else if (p.state === 'casa') { // en el valle: solo deja de dibujarse cuando nadie puede verlo
        p.speed = 0; if (d > 150) p.on = false; if (this.open && !p.out && (p.t += dt) > 4 + p.id * 5 && (p.on || d > 150)) { p.on = true; this.walkTo(p, [...[...HOME].reverse().slice(1), ...IN]); }
      } else if (p.state === 'viaja') this.seatAt(p, dt);
      else if (p.state === 'baja') {
        const q = lift.point(p.cab, 1.7, 0);
        if (p.go(dt, q.x, q.z, 1.3)) { p.cab = -1; p.state = 'descansa'; p.path = [...OUT]; this.seek(p, true); p.t = (p.kind === 'solo' ? 22 : 40) + (p.id * 17) % 70; }
      } else if (p.state === 'descansa') {
        const q = SPOTS[p.spot] as (typeof SPOTS)[number] | undefined, b = p.boss;
        if (this.follow(p, dt)) {
          p.t -= dt; const o = this.chum(p), gone = b && b !== p && !['descansa', 'andar', 'viaja', 'baja', 'cola', 'embarca'].includes(b.state) && (b.pos.z > -400 || !q?.top);
          if (q?.seat) { const a = wrapAngle(q.h - p.heading); if (Math.abs(a) > 0.06 && p.sit < 0.05) p.face(dt, q.h); else { p.heading += a * Math.min(1, dt * 5); p.speed = 0; p.sit = Math.min(1, p.sit + dt / 1.1); p.act = 'mesa'; } p.look = o ? clamp(wrapAngle(Math.atan2(o.pos.x - p.pos.x, -(o.pos.z - p.pos.z)) - p.heading), -1, 1) * 0.8 : 0; }
          else { p.face(dt, o ? Math.atan2(o.pos.x - p.pos.x, -(o.pos.z - p.pos.z)) : q ? q.h : -2.2); p.act = o && p.speed < 0.1 && (Math.floor(p.t / 7) + p.id) % 3 === 0 ? 'talk' : 'stand'; } // habla por turnos con quien tenga al lado
          // los grupos salen juntos: el primero espera a que estén todos, los demás van detrás de él
          const all = !b || b !== p || p.t < -100 || this.list.every((m) => m.boss !== p || m === p || (m.state === 'descansa' && !m.path.length && SPOTS[m.spot]?.top === q?.top) || (m.state === 'esqui' && !!q?.top) || m.state === 'herido' || m.state === 'casa');
          if ((p.t <= 0 && (b && b !== p ? gone || p.t < -130 : all)) || (gone && p.t > p.idx * 1.3 && (p.t = p.idx * 1.3) < 0) || (!this.open && !q?.top)) { p.state = 'parte'; p.t = 0; if (q?.top && !q.seat) p.path = route(p.pos.x, p.pos.z, 27.2 - (p.id % 4) * 1.5, 25.4 - (p.id % 5) * 1.3); } // nadie se calza entre las mesas
        } else p.act = 'stand';
      } else if (p.state === 'parte') { // se levanta, sale de la mesa y se calza o se va a la cola
        const q = SPOTS[p.spot] as (typeof SPOTS)[number] | undefined; p.act = 'stand'; p.look *= 0.9; if (p.sit > 0) { p.speed = 0; p.sit = Math.max(0, p.sit - dt / 0.9); if (p.sit <= 0 && q?.via) p.path = [q.via, ...(q.top ? route(...q.via, 27.2 - (p.id % 4) * 1.5, 25.4 - (p.id % 5) * 1.3) : [])]; }
        else if (this.follow(p, dt)) { const low = q && !q.top; p.spot = -1; if (low) this.walkTo(p, this.open ? [[IN[0][0] + 1.4, IN[0][1]]] : HOME, this.open ? 'andar' : 'marcha'); else { p.state = 'prepara'; p.t = p.level ? 4.5 : 6.5; p.act = 'work'; } }
      }
      if (p.state === 'viaja') { const c = lift.cabs[p.cab]; if (c.at === 0 && c.open > 0.95 && c.k > 0.42 + p.seat * 0.09 && lift.rate === 1) { p.state = 'baja'; p.act = 'stand'; } }
    }
    this.chairs(dt); this.seekHelp();
    for (const p of this.list) { if (p.sit > 0) p.pos.y = this.w.height(p.pos.x, p.pos.z) - 0.235 * p.sit * p.sit * (3 - 2 * p.sit) - 0.05 * (1 - p.size) * p.sit; if (!this.on) { p.fig.root.visible = p.gear.visible = false; continue; } if (p.state === 'silla') { p.skis = !p.board; p.update(dt, cam); this.hang(p); } else if (p.state !== 'esqui' && !SNOW.has(p.state)) { p.update(dt, cam, me); p.carry(); } }
  }
  /** el jugador, si está en el suelo sin esquís */ downed: Downed | null = null;
  /** quien le tiende la mano al jugador, cuando ya está a su lado */ get hand() { return this.list.find((p) => p.aid && !p.aid.who && p.aid.ph === 1 && p.aid.t > 2) ?? null; }
  /** En pie sin algún esquí: se lleva el que le quede y va a por los demás. */
  private afoot(p: Visitor) { const q = p.phys; p.near = false; p.place(q.pos.x, q.pos.z, q.heading); p.state = 'recoge'; p.t = 0; p.spill.carryRest(); }
  private fetch(p: Visitor, dt: number) {
    const n = p.t >= 10 ? null : p.spill.nearest(p.pos.x, p.pos.z); if (p.t > 0) { // agachado: coge una pieza, o se calza
      p.speed = 0; p.act = 'work'; p.t += dt; if (n) { p.face(dt, Math.atan2(n.item.p.x - p.pos.x, -(n.item.p.z - p.pos.z))); if (p.t > 0.9) { n.item.held = true; p.t = -0.35; } } else if (p.t > 13.6) { p.spill.clear(); this.launch(p, p.pos.x, p.pos.z); p.speed = 0; } return; }
    if (p.t < 0) { p.t = Math.min(0, p.t + dt); p.speed = 0; p.act = p.t < -0.15 ? 'work' : 'stand'; return; }
    p.act = 'stand'; if (!n) { p.speed = 0; const s = Math.sin(p.heading), c = -Math.cos(p.heading); for (const i of p.spill.items) { const e = i.part.endsWith('L') ? -1 : 1, k = i.part[0] === 's' ? 0.13 : 0.42; i.held = false; i.rest = true; i.yaw = p.heading + Math.PI / 2; i.p.set(p.pos.x + s * (0.62 + e * k), 0, p.pos.z + c * (0.62 + e * k)); i.p.y = this.w.height(i.p.x, i.p.z); } p.t = 10; return; }
    if (!n.item.rest) { p.speed = 0; p.face(dt, Math.atan2(n.item.p.x - p.pos.x, -(n.item.p.z - p.pos.z))); return; }
    if (n.d < 0.62) { p.t = 0.01; return; } p.path = [[n.item.p.x, n.item.p.z]]; this.follow(p, dt, 1.25);
  }
  /** Quien está cerca y ve a alguien tendido sin esquís se para, se los quita y va a echarle una mano. */
  private seekHelp() {
    const L: { v: Downed; who: Visitor | null }[] = this.downed ? [{ v: this.downed, who: null }] : []; for (const p of this.list) if (p.state === 'esqui' && p.near && p.calls && !p.hurt) L.push({ v: p, who: p });
    for (const { v, who } of L) {
      const q = v.phys; if ((q.mode !== 'down' && q.mode !== 'fall') || q.lie === 'esquis' || this.list.some((p) => p.aid?.v.phys === q)) continue; let best: Visitor | null = null, d0 = 1e9;
      for (const p of this.list) { if (p === who || p.state !== 'esqui' || !p.near || p.phys.mode !== 'ski' || p.size < 0.9 || p.spill.active) continue; const d = Math.hypot(p.pos.x - q.pos.x, p.pos.z - q.pos.z), up = p.pos.z - q.pos.z; if (up < -14 || d > 46) continue; const k = d + (who && p.boss && p.boss === who.boss ? -30 : 0) + p.speed * 1.5; if (k < d0) { d0 = k; best = p; } }
      if (!best) { if (who && q.mode === 'down' && q.modeT > 7) { who.calls = false; q.rest = 0; } continue; }
      if (who && q.mode === 'down') q.rest = 60; const p = best, d = Math.hypot(p.pos.x - q.pos.x, p.pos.z - q.pos.z); if (q.mode === 'down' && d < 34 && p.phys.speed < 1.2) { p.near = false; p.place(p.phys.pos.x, p.phys.pos.z, p.phys.heading); p.slide.set(0, 0, 0); p.state = 'socorre'; p.bedAt.copy(p.pos); p.aid = { v, who, ph: 0, t: -1.6, at: new THREE.Vector3(), grip: [new THREE.Vector3(), new THREE.Vector3()] }; }
      else if (d < 13 + p.phys.speed ** 2 / 5) { p.gawk = Math.max(p.gawk, 0.6); p.eye = { x: q.pos.x, z: q.pos.z }; p.lapse = 0; }
    }
  }
  /** Se acerca, se agacha, tiende la mano, tira cuando el otro se incorpora, suelta y vuelve a por sus esquís. */
  private assist(p: Visitor, dt: number) {
    const a = p.aid; if (!a) { p.state = 'prepara'; p.t = 4.5; p.act = 'work'; return; } const q = a.v.phys, w = this.w; a.t += dt; const gone = (a.who && a.who.state !== 'esqui') || (a.ph < 2 && Math.hypot(q.pos.x - p.pos.x, q.pos.z - p.pos.z) > 45) || !fallen(q.mode) || (!a.who && !this.downed);
    if (a.ph === 0 || a.ph === 1) { // delante de él, mirándole, al lado de la mano libre
      if (gone) { a.ph = 3; a.t = 0; p.path = []; }
      if (a.t < 0) { p.speed = 0; p.act = 'work'; return; } p.act = 'stand'; const o = travel('sentado', 0), h = q.lie === 'prono' ? q.heading + Math.PI : q.heading, s = Math.sin(h), k = -Math.cos(h), R = (x: number, z: number): [number, number] => [q.pos.x + -k * (x - o[0]) - s * (z - o[1]), q.pos.z + s * (x - o[0]) - k * (z - o[1])], up = R(-0.60, -0.58), to = R(-0.60, -0.58 + clamp((w.height(...up) - q.pos.y) * 0.9, 0, 0.26)); // desde arriba, más cerca: si no, no llega
      if (q.mode === 'down' && q.modeT > 30 && a.who) q.modeT = 2;
      if (a.ph === 0 && !gone) { // no le pasa por encima: rodea por el lado
        const c = R(o[0], o[1] - 0.2), dx = to[0] - p.pos.x, dz = to[1] - p.pos.z, D = Math.hypot(dx, dz); if (!p.path.length) { const u = clamp(((c[0] - p.pos.x) * dx + (c[1] - p.pos.z) * dz) / Math.max(1e-6, D * D), 0, 1), near = Math.hypot(p.pos.x + dx * u - c[0], p.pos.z + dz * u - c[1]); if (near < 0.85 && u < 1) { const e = -(p.pos.x - c[0]) * k + (p.pos.z - c[1]) * s > 0 ? 1 : -1; p.path.push(R(e * 1.35, -0.1)); } p.path.push(to); }
        p.path[p.path.length - 1] = to; if (this.follow(p, dt, 1.45)) { p.path = []; a.ph = 1; a.t = 0; } return; }
      if (a.ph === 1) { p.speed = 0; p.settle(dt, to[0], to[1]); p.face(dt, Math.atan2(q.pos.x - p.pos.x, -(q.pos.z - p.pos.z))); p.low = Math.min(1, p.low + dt / 0.9); if (a.t > 0.5) { q.sitUp(); this.reach(p, a); } if (a.who && a.t > 2.8 && q.mode === 'down' && q.modeT > 1.5) q.recover(); if (q.mode === 'getup') { a.ph = 2; a.t = 0; } else if (!a.who && a.t > 40) { a.ph = 3; a.t = 0; } return; }
    }
    if (a.ph === 2) { const u = q.rise; p.speed = 0; p.low = Math.max(0, 1 - clamp((u - 0.5) / 0.35, 0, 1)); this.reach(p, a); const k = clamp((u - 0.18) / 0.16, 0, 1) * (1 - clamp((u - 0.88) / 0.10, 0, 1)); a.v.rig.grab = k > 0 ? { at: a.grip[1], i: 0, k: k * k * (3 - 2 * k) } : null; if (gone || q.mode !== 'getup' || u > 0.985) { a.v.rig.grab = null; a.ph = 3; a.t = 0; } return; }
    // vuelve adonde dejó los esquís
    a.v.rig.grab = null; p.hands = null; p.low = Math.max(0, p.low - dt / 0.5); p.act = 'stand'; if (a.t < 0.9) { p.speed = 0; return; } const b = p.bedAt; if (!p.path.length) { const dx = b.x - p.pos.x, dz = b.z - p.pos.z, D = Math.hypot(dx, dz) || 1; p.path = [[b.x - (dx / D) * 0.62, b.z - (dz / D) * 0.62]]; if (D < 0.7) p.path = [[p.pos.x, p.pos.z]]; }
    if (this.follow(p, dt, 1.4)) { p.aid = null; p.path = []; p.state = 'prepara'; p.t = 4.5; p.act = 'work'; }
    void w;
  }
  /** Telesilla: cola, embarque, viaje y salida. */
  private chairs(dt: number) {
    const L = this.line, queue = L.waiting(this.list); L.open = this.open; L.dispatch(queue, this.list); const q = queue.filter((p) => p.state === 'fila');
    for (const p of this.list) { if (p.state !== 'silla' && !SNOW.has(p.state)) continue; const h = p.heading, was = p.state; L.step(p, dt, q, (p) => { const top = p.state === 'sale'; p.pod = -1; p.up = null; p.low = 0; p.act = 'stand'; p.state = 'esqui'; p.near = false; if (top) { p.lap++; p.mishap = 1 + (p.id * 3 + p.falls * 5) % 6; p.halt = p.waited = 0; p.mark = p.pos.z - 90 - Math.random() * 160; p.route = ROUTES.find((r) => r.id === ((p.boss ?? p).level > 0 && (p.lap + (p.boss ?? p).id) % 3 ? 'solana' : 'enebros') && !r.runs.some((q) => this.shut.has(q))) ?? ROUTES.find((r) => r.id === 'enebros')!; } else p.up = false; });
      if (SNOW.has(p.state)) L.ride(p, dt, was === p.state ? h : p.heading); }
  }
  /** Tabla o esquís de quien va en la silla: la tabla cuelga de un pie. */
  private hang(p: Visitor) { const g = this.g3; p.gear.visible = p.board && p.fig.root.visible; if (!p.gear.visible) return; const s = Math.sin(p.heading), c = -Math.cos(p.heading), k = p.size; g.set(p.pos.x + s * 0.33 * k + c * 0.12, p.pos.y + 0.15 * k, p.pos.z + c * 0.33 * k - s * 0.12); p.gear.position.copy(g); p.gear.quaternion.setFromAxisAngle(UP, -p.heading + 0.25); }
  private g3 = new THREE.Vector3();
  private sh = new THREE.Vector3();
  /** La mano tendida: entre los dos hombros, al alcance de ambos; la otra, apoyada en su rodilla. */
  private reach(p: Visitor, a: Aid) {
    const s = Math.sin(p.heading), c = -Math.cos(p.heading), g = a.grip, V = a.v.rig.shoulder(0, a.at), M = p.rig.shoulder(1, this.sh), D = Math.max(1e-3, V.distanceTo(M)), r = Math.min(0.55 * p.size, Math.max(D * 0.5, D - 0.5));
    g[1].copy(M).addScaledVector(V.sub(M), r / D); g[1].y -= 0.10 * clamp(1.1 - D, 0, 0.5); g[0].set(p.pos.x + s * (0.10 + 0.22 * p.low) + c * 0.20, p.pos.y + 0.86 - 0.26 * p.low, p.pos.z + c * (0.10 + 0.22 * p.low) - s * 0.20); p.hands = g;
  }
  /** Partida guardada: dónde va cada visitante en su ciclo. Con menos gente (equipo más modesto) sobran los últimos. */
  save() { return this.list.map((p) => ({ fall: p.state === 'esqui' && p.near && fallen(p.phys.mode) ? p.phys.saveFall() : undefined, calls: p.calls, spill: p.spill.active ? p.spill.save() : undefined, s: p.state === 'socorre' ? 'prepara' as State : p.state, x: p.pos.x, y: p.pos.y, z: p.pos.z, h: p.heading, v: p.speed, a: p.act, on: p.on, path: p.path, t: p.state === 'socorre' ? 4.5 : p.t, cab: p.cab, seat: p.seat, spot: p.spot, falls: p.falls, mishap: p.mishap, back: p.back, eye: p.eye, q: p.q, sit: p.sit, halt: p.halt, mark: p.mark, lap: p.lap, pod: p.pod as number | undefined, from: p.from as [number, number] | undefined, up: p.up as boolean | null | undefined, route: p.route.id as string | undefined, law: (p.rush || p.stop || p.out || p.warns || p.calmed ? [p.rush, +p.stop, +p.out, p.warns, +p.calmed] : undefined) as number[] | undefined })); }
  restore(a: ReturnType<Visitors['save']>) {
    this.taken = -1; this.list.forEach((p, i) => { const s = a[i]; if (!s) return; p.place(s.x, s.z, s.h, s.a); p.pos.y = s.s === 'viaja' || s.s === 'embarca' || s.s === 'silla' ? s.y : p.pos.y; p.state = s.s; p.near = false; p.speed = s.s === 'esqui' ? Math.min(s.v, 8) : 0; p.on = s.on; p.path = s.path.map((q) => [...q] as [number, number]); Object.assign(p, { t: s.t, cab: s.cab, seat: s.seat, spot: s.spot, falls: s.falls, mishap: s.mishap, back: s.back ?? null, eye: s.eye ?? { x: 0, z: 0 }, q: s.q ?? 9, sit: s.sit ?? 0, halt: s.halt ?? 0, waited: 0, mark: s.mark ?? -200, hurt: 0, gawk: 0, lap: s.lap ?? 0, pod: s.pod ?? -1, from: s.from ?? [s.x, s.z], fromY: s.y, slid: false, up: s.up ?? null, low: 0, route: ROUTES.find((r) => r.id === s.route) ?? ROUTES[0] }); { const l = s.law ?? [0, 0, 0, 0, 0]; p.rush = l[0]; p.stop = !!l[1]; p.out = !!l[2]; p.warns = l[3]; p.calmed = !!l[4]; } p.slide.set(0, 0, 0); if (s.s === 'cola') turn = Math.max(turn, s.t + 1); p.rig.reset(); if (s.s === 'viaja') this.seatAt(p); p.aid = null; p.hands = null; p.rig.grab = null; p.calls = !!s.calls; p.spill.restore(s.spill); p.phys.reset(s.x, s.z, s.h); if (s.fall) { p.near = true; p.speed = 0; p.phys.restoreFall(s.fall); p.phys.rest = 2.5; } });
  }
/** Sitio libre, cerca de los suyos si va en grupo; quien va solo prefiere sentarse a veces. */
  private freeSpot(p: Visitor, top: boolean) {
    const used = new Set(this.list.map((q) => q.spot)), mate = p.boss && this.list.find((q) => q !== p && q.boss === p.boss && q.spot >= 0 && SPOTS[q.spot].top === top), sit = (p.id * 5 + p.falls) % 3 !== 0; let best = -1, d0 = 1e9;
    SPOTS.forEach((q, i) => { if (q.top !== top || used.has(i)) return; const d = (mate ? Math.hypot(q.x - SPOTS[mate.spot].x, q.z - SPOTS[mate.spot].z) : ((i * 37 + p.id * 13) % 29) * 0.6) + (q.seat === (mate ? SPOTS[mate.spot].seat : sit) ? 0 : 6); if (d < d0) { d0 = d; best = i; } }); return best;
  }
  /** Va a un sitio libre; si no queda ninguno, espera de pie a un lado. */
  private seek(p: Visitor, top: boolean) { p.spot = this.freeSpot(p, top); const q = SPOTS[p.spot]; if (!q) { p.path.push([top ? 47.5 - (p.id % 6) * 1.3 : -46 + (p.id % 5) * 1.4, top ? 27.6 : -1277.4]); return; } const from = p.path[p.path.length - 1] ?? [p.pos.x, p.pos.z], to = q.via ?? [q.x, q.z]; p.path.push(...route(from[0], from[1], to[0], to[1])); if (q.via) p.path.push([q.x, q.z]); }
  /** con quién está: quien tenga cerca, parado como él */
  private chum(p: Visitor) { let best: Visitor | null = null, d0 = 2.9; for (const q of this.list) { if (q === p || q.state !== 'descansa' || q.path.length) continue; const d = Math.hypot(q.pos.x - p.pos.x, q.pos.z - p.pos.z); if (d < d0) { d0 = d; best = q; } } return best; }
  seats(c: number) { return this.list.filter((p) => p.cab === c).map((p) => p.seat); }
  /** plaza: 0 y 1 miran hacia delante, 2 y 3 hacia atrás */
  place(cab: number, seat: number) { const back = seat < 2, q = this.lift.point(cab, seat % 2 ? 0.34 : -0.36, back ? -0.54 : 0.54); return { x: q.x, y: q.y - 0.16, z: q.z, h: this.lift.cabs[cab].yaw + (back ? 0 : Math.PI) }; }
  /** el jugador entra: quien iba a subir espera a la siguiente. Devuelve la plaza libre */
  reserve(cab: number) { this.taken = cab; for (const p of this.list) if (p.cab === cab && p.state === 'embarca' && p.t < 1) { p.state = 'cola'; p.t = -1; p.q = 0; p.cab = -1; } const u = this.seats(cab); return [0, 1, 2, 3].find((q) => !u.includes(q)) ?? 0; }
  private seatAt(p: Visitor, dt = 9) {
    const q = this.place(p.cab, p.seat); p.ease = Math.max(0, p.ease - dt / 1.1); const k = p.ease * p.ease * (3 - 2 * p.ease), o = p.lag; p.pos.set(q.x + o[0] * k, q.y + o[1] * k, q.z + o[2] * k); p.heading = q.h + o[3] * k; p.speed = 0;
  }

  /** Cuerpos que pueden chocar cerca del jugador. */
  bodies(me: { x: number; z: number }, out: Body[]) {
    if (!this.on) return; for (const p of this.list) {
      if (!p.on || ['viaja', 'embarca', 'baja', 'casa', 'herido', 'testigo', 'silla', 'monta', 'sale'].includes(p.state) || Math.hypot(p.pos.x - me.x, p.pos.z - me.z) > FAR) continue;
      if (p.state === 'esqui') { if (p.near) { const q = p.phys; out.push({ x: q.pos.x, y: q.pos.y, z: q.pos.z, vx: q.vel.x, vz: q.vel.z, r: 0.34, m: 78, who: p, shift: (x, z) => { q.pos.x += x; q.pos.z += z; p.pos.x += x; p.pos.z += z; }, hit: (x, z, c, o) => this.knock(p, x, z, c, o) }); } continue; }
      const v = p.speed; out.push({ x: p.pos.x, y: p.pos.y, z: p.pos.z, vx: Math.sin(p.heading) * v + p.slide.x, vz: -Math.cos(p.heading) * v + p.slide.z, r: 0.27, m: p.sit > 0.1 || p.low > 0.3 ? 400 : 78, who: p, shift: (x, z) => { if (p.sit > 0.1 || p.low > 0.3) return; p.pos.x += x; p.pos.z += z; p.pos.y = this.w.height(p.pos.x, p.pos.z); }, hit: (x, z, c, o) => this.knock(p, x, z, c, o) });
    }
  }
  /** Reacción de un visitante a un golpe. */
  private knock(p: Visitor, x: number, z: number, closing: number, o: Body) {
    const at = { x: o.x, z: o.z }, sev = severity(closing, o.m > 200);
    if (p.state === 'esqui') { const up = p.phys.mode === 'ski' || p.phys.mode === 'air', r = p.phys.bump(x, z); if (r === 'cae' && up) { p.falls++; p.mishap = 0; if (sev > p.hurt) p.hurt = sev; } if (r !== 'roza') this.stir(p, sev); if (r === 'pierde') { p.gawk = 1.2; p.eye = at; } }
    else { const dv = Math.hypot(x, z), r = onFoot(dv); p.slide.x += x * 0.8; p.slide.z += z * 0.8; if (r === 'roza') { p.gawk = Math.max(p.gawk, 0.8); p.eye = at; } else if (r === 'tropieza') { p.gawk = 1.8; p.eye = at; } else if (p.state !== 'caido') { if (p.aid) { p.aid.v.rig.grab = null; p.aid = null; p.hands = null; p.low = 0; } p.back = { state: p.state, t: p.t }; p.state = 'caido'; p.t = 0; p.act = 'lie'; p.falls++; this.stir(p, sev); if (sev && this.onHurt(p, sev as 1 | 2)) { p.back = null; p.state = 'herido'; p.act = 'hurt'; } } }
    if (closing > 1.5) this.onKnock(p.pos.x, p.pos.z, closing);
  }
  /** ha tenido que apartarse: nada que rehacer, el camino sigue desde el siguiente punto */ private detour(p: Visitor) { while (p.path.length > 1 && Math.hypot(p.path[1][0] - p.pos.x, p.path[1][1] - p.pos.z) < Math.hypot(p.path[0][0] - p.pos.x, p.path[0][1] - p.pos.z)) p.path.shift(); }
  /** Quien está cerca se vuelve a mirar; si es serio, los de arriba se paran. */
  private stir(p: Visitor, sev: number) { for (const q of this.list) if (q !== p && Math.hypot(q.pos.x - p.pos.x, q.pos.z - p.pos.z) < 16 + sev * 8) { q.eye = { x: p.pos.x, z: p.pos.z }; q.gawk = Math.max(q.gawk, (q.state === 'esqui' ? (q.pos.z > p.pos.z ? 3 : 0) : 3) + sev * 2 + (q.id % 3) * 0.6); } }
  /** El herido se queda donde ha parado; uno de los que miran se quita los esquís y hace señas. */
  private settleHurt(p: Visitor) {
    const lv = p.hurt as 1 | 2, q = p.phys; p.hurt = 0; if (!this.onHurt(p, lv)) { q.rest = q.modeT + 2 + lv * 2; return; } p.state = 'herido'; p.near = false; p.place(q.pos.x, q.pos.z, q.heading + Math.PI / 2, lv > 1 ? 'lie' : 'hurt');
    const w = this.list.filter((o) => o !== p && o.state === 'esqui' && o.near && o.phys.mode === 'ski' && o.phys.speed < 2.5 && Math.hypot(o.pos.x - p.pos.x, o.pos.z - p.pos.z) < 14).sort((a, b) => a.pos.distanceTo(p.pos) - b.pos.distanceTo(p.pos))[0];
    if (w) { w.state = 'testigo'; w.near = false; w.t = 240; w.eye = { x: p.pos.x, z: p.pos.z }; w.act = 'stand'; w.speed = 0; w.slide.set(0, 0, 0); }
  }

  /** Velocidad que quiere llevar: a su nivel, con su grupo, o parado en un descanso. */
  private pace(p: Visitor, dt: number, z: number) {
    if (p.stop) return 0; if (p.rush) { p.halt = 0; return Math.min(17.5, Math.max(p.v, 9) * p.rush); }
    const b = p.boss, mine = b === p, yard = p.park(z);
    // snowpark: se baja de uno en uno por cada línea; los demás esperan su turno arriba
    if (yard !== null && p.hurt === 0) {
      p.halt = 0; if (z < p.mark) p.mark = z - 200; const v = PARK_V[p.route.lane] * (0.94 + (p.id % 5) * 0.03); if (yard <= 0.3) return v;
      let busy = false, ahead = 1e9; for (const m of this.list) { if (m === p || m.state !== 'esqui' && m.state !== 'recoge' && m.state !== 'caido' && m.state !== 'herido') continue; const k = z - m.pos.z; if (m.pos.z <= PARK_IN + 0.3 && m.pos.z > PARK_IN - 62 && Math.abs(m.pos.x - p.line(m.pos.z)) < 3.5) busy = true; if (k > 0 && k < 30 && m.pos.z > PARK_IN && m.route === p.route && m.state === 'esqui' || k === 0 && m.id < p.id && m.route === p.route) ahead = Math.min(ahead, k); }
      const room = Math.min(ahead - 3, busy || ahead < 1e9 ? yard - 2.2 : 1e9); return room < 0.4 ? 0 : Math.min(7, 0.8 + room * 0.5);
    }
    if (p.halt > 0) {
      const near = !mine || (p.waited += dt) > 45 || this.list.every((m) => m.boss !== p || m === p || m.state !== 'esqui' || (m.pos.z - z < 10 + m.idx * 5 && m.speed < 1.5)); if (near) p.halt -= dt; if (p.halt > 0) return 0; p.waited = 0; p.mark = z - (p.kind === 'clase' ? 150 : p.kind === 'familia' ? 230 : p.boss ? 340 : p.level ? 520 : 260) - Math.random() * 120;
    }
    p.tired = Math.max(0, p.tired - dt); let hold = false;
    if (b && !p.tired) for (const m of this.list) if (m.boss === b && m !== p && (m.state === 'recoge' || m.state === 'socorre' || m.state === 'vuelve' || m.state === 'esqui' && m.near && p.near && m.phys.mode !== 'ski' && m.phys.mode !== 'air')) { const d = z - m.pos.z; if (d > -1 && d < 16) hold = true; if (mine && d <= -1 || d < 0 && d > -60) { p.halt = Math.max(p.halt, 3); hold = true; } } // alguien de los suyos ha caído
    if (hold) { if ((p.vigil += dt) > 50) { p.vigil = p.halt = 0; p.tired = 60; } return 0; } p.vigil = 0; // se le espera un rato, no para siempre
    let f = b; if (b && !mine) for (const m of this.list) if (m.boss === b && m.idx < p.idx && m.state === 'esqui' && (f!.state !== 'esqui' || m.idx > f!.idx)) f = m;
    if (b && f && !mine && f.state === 'esqui') { const b = f, gap = z - b.pos.z - (b.idx ? 4.2 : 5.6); if (gap > -45 && gap < 160) return gap < 0.4 ? (b.speed < 1.5 ? 0 : clamp(b.speed + gap * 0.5, 0, p.v)) : clamp(b.speed + gap * 0.28, 0.9, p.v * 1.45); return gap < 0 ? p.v * 0.6 : p.v * 1.1; }
    if (z < p.mark && z > FINISH_Z + 90 && (mine || !b)) { p.halt = p.kind === 'clase' ? 14 : 8 + Math.random() * 18; return 0; }
    return p.calmed ? p.v * 0.75 : p.v;
  }
  /** Ha acabado fuera de la pista: se quita los esquís, vuelve andando con ellos en la mano y se los pone dentro. */
  private back(p: Visitor, dt: number) {
    p.t += dt; if (p.t < 0) { p.speed = 0; p.act = 'work'; return; } p.act = 'stand';
    if (p.t < 90 && !p.path.length) { const z = p.pos.z - 2, k = routeAt(p.route, z), e = p.pos.x - k[0]; if (Math.abs(e) > k[1] - 1.5) p.path = [[k[0] + Math.sign(e) * (k[1] - 3), z]]; }
    if (p.t > 90 || this.follow(p, dt, 1.2)) { p.path = []; p.state = 'prepara'; p.t = p.level ? 4.5 : 6.5; p.act = 'work'; }
  }
  private ski(p: Visitor, dt: number, d: number, block: Block[], tracks: Tracks) {
    const { phys: q, c } = p, want = this.pace(p, dt, p.pos.z);
    if (p.pos.z > -940) p.up = null; else if (p.up === null && p.pos.z > -1000) p.up = !this.shut.has('enebros') && !p.out && !p.rush && this.line.wants(p, this.list); const lift = p.up && p.pos.z < -985;
    if (p.near && d > FAR) { p.spill.clear(); p.near = false; p.pos.set(q.pos.x, q.pos.y, q.pos.z); tracks.cut('npc' + p.id + 0); tracks.cut('npc' + p.id + 1); }
    // se pasa a física completa solo con sitio libre alrededor
    if (!p.near && d < NEAR && (d < NEAR - 40 || !this.list.some((o) => o !== p && o.near && o.state === 'esqui' && Math.hypot(o.phys.pos.x - p.pos.x, o.phys.pos.z - p.pos.z) < 1.6))) { p.near = true; q.reset(p.pos.x, p.pos.z, p.heading); const v = p.speed; q.vel.set(Math.sin(p.heading) * v, 0, -Math.cos(p.heading) * v); p.rig.reset(); }
    const end = p.pos.z < FINISH_Z + 6;
    if (!p.near) {
      // lejos: mismo trazado, velocidad según la pendiente
      if (p.up && p.pos.z < MOUTHQ.z + 9) { this.join(p); return; }
      const tz = p.pos.z - 8, tx = end ? IN[0][0] + 8 : p.line(tz), a = Math.atan2(tx - p.pos.x, 8); p.speed += ((end ? Math.max(2, want * 0.6) : want) - p.speed) * Math.min(1, dt); p.heading = a;
      p.pos.x += Math.sin(a) * p.speed * dt; p.pos.z -= Math.cos(a) * p.speed * dt; p.pos.y = this.w.height(p.pos.x, p.pos.z); p.fig.root.visible = p.gear.visible = false;
      if (p.pos.z < LIFT_BOT.z + 22) this.arrive(p);
      return;
    }
    const look = (8 + q.speed * (p.park(q.pos.z) === null ? 0.7 : 0.45)) / Math.hypot(1, leanAt(p.route, q.pos.z - 4)), tz = q.pos.z - look; let tx = p.line(tz), dz = look; if (!end && (p.halt > 0 || (!p.boss && q.pos.z < p.mark + 40)) && p.kind !== 'clase') { const k = routeAt(p.route, tz); tx = k[0] + (p.off < 0 ? -1 : 1) * (k[1] - 2.6 - (p.id % 4) * 1.1); } // a descansar, a la orilla
    if (end) { tx = IN[0][0] + 8; dz = Math.max(3, q.pos.z - (LIFT_BOT.z + 16)); } if (lift) { tx = MOUTHQ.x - 1; dz = Math.max(0.5, q.pos.z - MOUTHQ.z); }
    // quien va delante tiene preferencia: se le ve venir, se abre la trazada o se frena. Los despistados reaccionan tarde
    const hx = Math.sin(q.course), hz = -Math.cos(q.course), reach = (3.5 + q.speed * 1.7) * (p.lapse > 0 ? 0 : p.care); let give = 0, slow = 0;
    if (q.speed > 1.5) for (const b of this.around) { if (b.who === p) continue; const dx = b.x - q.pos.x, dy = b.z - q.pos.z, f = dx * hx + dy * hz; if (f < 0.3 || f > reach) continue; const rel = (q.vel.x - b.vx) * hx + (q.vel.z - b.vz) * hz; if (rel < 0.4) continue; const t = f / rel, s = (dx + b.vx * t) * -hz + (dy + b.vz * t) * hx - (q.vel.x * -hz + q.vel.z * hx) * t; if (Math.abs(s) > 2.1 || t > 2.6) continue; const k = (1 - Math.abs(s) / 2.1) * (1 - t / 2.6); give += (s > 0 ? -1 : 1) * k * 1.6; if (t < 1.2 && Math.abs(s) < 1.1) slow = 1; }
    if (p.lapse > 0) { p.lapse -= dt; const l = p.lead; if (l && l.state === 'esqui' && l.near && q.pos.z > l.phys.pos.z + 0.5) tx = l.phys.pos.x; else p.lapse = 0; }
    else if (!end && !p.gawk && Math.random() < dt * this.lapses / 60) { p.lead = this.list.find((o) => o !== p && o.state === 'esqui' && o.near && q.pos.z - o.pos.z > 8 && q.pos.z - o.pos.z < 38) ?? null; if (p.lead) p.lapse = 9; }
    let calm = 1e9; for (const b of block) { const ahead = q.pos.z - b.z, W = b.wide ?? 5.5; if (b.stop) { if (ahead > W - 2 && ahead < b.far! && Math.abs(q.pos.x - b.x) < W + 10) { calm = Math.min(calm, Math.max(0, (ahead - W - 7) * 0.32)); p.warned = true; } else if (ahead <= W - 2 && ahead > -W && Math.abs(q.pos.x - b.x) < W) tx = b.x + (q.pos.x >= b.x ? 1 : -1) * (W + 3); continue; } if (ahead > (b.wide ? -20 : -2) && ahead < (b.far ?? 26) && Math.abs(tx - b.x) < W - 0.5) { let s = tx >= b.x ? 1 : -1; if (b.wide) { const k = routeAt(p.route, tz); if ((b.x + s * W - k[0]) * s > k[1] - 1.5) s = -s; } tx = b.x + s * W; } if (b.wide && ahead > -20 && ahead < b.far! && Math.abs(q.pos.x - b.x) < W + 14) { calm = 4.2 + Math.max(0, ahead - 12) * 0.16; p.warned = true; } } // esquís en cruz: se baja el ritmo y se deja sitio
   
    const stop = end ? Math.hypot(tx - q.pos.x, q.pos.z - (LIFT_BOT.z + 16)) : lift ? Math.hypot(tx - q.pos.x, q.pos.z - MOUTHQ.z) : 1e9, vmax = Math.min(p.lapse > 0 && p.lead ? Math.max(p.v, p.lead.phys.speed + 3.5) : want, 1.2 + stop * 0.35, calm);
    const tilt = Math.hypot(q.normal.x, q.normal.z), fall = tilt > 0.04 ? Math.atan2(q.normal.x, -q.normal.z) : 0, off = wrapAngle(q.heading - fall);
    // con esquís no se sube: si su traza queda por encima, cruza la ladera y la retoma más abajo
    let aim = Math.atan2(tx - q.pos.x, dz); if (tilt > 0.1) aim = fall + clamp(wrapAngle(aim - fall), -1.5, 1.5);
    if (q.mode === 'ski' && c.brake < 0.1 && vmax > 0.6 && q.speed < 0.4) { if ((p.jam += dt) > 2.5) { p.jam = 0; p.dodge = 3.5; p.side = -p.side; } } else if (q.speed > 1) p.jam = 0;
    if (p.dodge > 0) { p.dodge -= dt; aim = fall + p.side * 1.15; } // un árbol o una red delante: lo rodea por un lado y luego por el otro
    c.steer = Math.abs(off) > 1.9 ? -Math.sign(off) : clamp(wrapAngle(aim - q.heading) * 2.3 + give, -1, 1); /* mirando cuesta arriba solo se puede girar por el lado del valle */ c.brake = p.gawk > 0 && Math.hypot(p.eye.x - q.pos.x, p.eye.z - q.pos.z) > 3 ? 1 : slow ? 0.8 : vmax < 0.3 ? 1 : clamp((q.speed - vmax) * 0.55 + (p.level ? 0 : 0.12), 0, 0.85); c.tuck = !(p.gawk > 0) && q.speed < 4 && q.speed < vmax - 0.5 ? 1 : 0;
    const R = routeAt(p.route, q.pos.z), out = !end && !lift && q.mode === 'ski' && p.halt <= 0 && Math.abs(q.pos.x - R[0]) > R[1] + 3; p.lost = out ? p.lost + dt : 0;
    if (p.lost > 2) { const r = ROUTES.find((r) => { const k = routeAt(r, q.pos.z); return r.lane < 0 && r.level <= p.level + 1 && Math.abs(q.pos.x - k[0]) < k[1]; }); if (r) { p.route = r; p.lost = 0; } } // está en otra pista: sigue por ella
    if (p.lost > 4 && p.hurt === 0) { c.brake = 1; c.tuck = 0; if (q.speed < 0.5 && !p.spill.active) { p.lost = p.dodge = p.jam = 0; p.near = false; p.place(q.pos.x, q.pos.z, q.heading); p.state = 'vuelve'; p.t = -3.5; p.path = []; return; } }
    if (q.mode === 'rail') { if (!p.onRail) { p.onRail = true; p.nerve = Math.random() < [0.45, 0.28, 0.14][p.level] ? -0.6 : 1; } c.brake = c.tuck = 0; c.steer = clamp(-(q.lean * 1.7 + q.leanSpeed * 0.55) * p.nerve + (p.nerve < 0 ? 0.38 : 0), -1, 1); } else p.onRail = false;
    // un tropiezo de vez en cuando, y se levanta solo
    if (p.mishap > 0 && !end && q.mode === 'ski' && p.park(q.pos.z) === null && q.speed > 6 && q.pos.z < -180 - p.mishap * 130 / LEVEL[p.level].fall * (p.level ? 1 : 2)) { p.mishap = 0; p.falls++; q.crash(q.speed * (0.7 + Math.random() * 0.8)); }
    q.tight = p.board; const was = q.mode, n = Math.max(1, Math.round(dt * 60)); for (let i = 0; i < n; i++) q.step(dt / n, c);
    if (q.released) p.spill.drop(); if (q.fresh) { q.fresh = false; q.rest = 1.6 + Math.random() * 4; p.calls = q.lie !== 'esquis' && (!!p.boss || Math.random() < 0.5); }
    if (lift && q.mode === 'ski' && p.hurt === 0 && !p.spill.active && (stop < 2.6 || stop < 9 && q.speed < 0.7 || q.pos.z < MOUTHQ.z - 1)) { p.pos.set(q.pos.x, q.pos.y, q.pos.z); p.heading = q.heading; p.speed = q.speed; this.join(p); return; }
    if (was === 'getup' && q.mode === 'ski') { p.calls = false; if (p.spill.active) { this.afoot(p); return; } }
    if (p.hurt) { q.rest = 99; if (q.mode === 'down' && q.modeT > 0.4) { p.pos.set(q.pos.x, q.pos.y, q.pos.z); this.settleHurt(p); return; } }
    if (end && (stop < 4 || (q.speed < 0.6 && stop < 30) || q.pos.z < LIFT_BOT.z + 13)) { p.pos.set(q.pos.x, q.pos.y, q.pos.z); p.heading = q.heading; this.arrive(p); return; }
    p.pos.set(q.pos.x, q.pos.y, q.pos.z); p.heading = q.heading; p.speed = q.speed;
  }
  /** despistes por minuto y esquiador con alguien delante */ lapses = 0.35;
  /** todos los cuerpos del último paso, para verse venir */ around: Body[] = [];
  /** Se pone a la cola del telesilla sin quitarse los esquís. */
  private join(p: Visitor) { p.near = false; p.state = 'fila'; p.t = LATE + turn++; p.up = null; p.speed = Math.min(p.speed, 1.6); }
  private arrive(p: Visitor) { p.near = false; p.speed = 0; p.mishap = 1 + (p.id * 3 + p.falls * 5) % 6; p.halt = p.waited = 0; p.mark = -90 - Math.random() * 160; p.q = 99; p.rush = 0; if (!this.open || p.out) return this.walkTo(p, HOME, 'marcha'); if (p.boss || Math.random() < 0.4) { p.state = 'descansa'; p.act = 'stand'; p.path = []; this.seek(p, false); p.t = 8 + Math.random() * 26; } else this.walkTo(p, [[IN[0][0] + 1.4, IN[0][1]]]); }

  /** Dibujo de los que esquían: la figura completa con esquís, huellas incluidas. */
  draw(dt: number, cam: THREE.Camera, tracks: Tracks) {
    for (const s of this.list) {
      if (!this.on || !(s.state === 'esqui' ? s.near : SNOW.has(s.state))) continue;
      if (s.spill.active) s.spill.draw(s); const p = s.phys; s.fig.root.position.set(p.pos.x, p.pos.y, p.pos.z); s.rig.poles = !s.board; if (!s.board) s.gear.visible = false;
      const d = show(s.fig, cam, 260);
      if (s.board) s.gear.visible = d >= 0;
      if (d >= 0 && d < 130) { if (s.board) { s.surf(dt); if (d < 60 && p.mode === 'ski' && p.speed > 1) tracks.trail('npc' + s.id + 0, p.pos.x, p.pos.z, p.vel.x, p.vel.z, 0.24 + 0.5 * p.skid, 0.6, 0.5); } else s.rig.update(dt, p); if (d < 60 && !s.board && p.mode === 'ski' && p.speed > 1) for (const i of [0, 1]) tracks.trail('npc' + s.id + i, s.rig.ski[i].pos.x, s.rig.ski[i].pos.z, p.vel.x, p.vel.z, 0.12, 0.6, 0.5); }
      p.landed = p.crashed = 0;
    }
  }
}
let turn = 1;
