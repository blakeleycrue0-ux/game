/**
 * Flota de la estación: cada vehículo tiene conductor, horario y recorrido propio por calles y pistas, y el jugador puede coger el que
 * esté libre. En ruta siguen la calzada, frenan en las curvas y ceden el paso; en las paradas encienden los cuatro intermitentes.
 */
import * as THREE from 'three';
import { clamp, damp, wrapAngle } from '../core/math';
import type { Obstacle } from '../player/physics';
import type { Spray, Tracks } from '../player/snowfx';
import { Car, TUNES } from '../player/car';
import type { World } from '../world/ground';
import { pisteAt, smooth } from '../world/layout';
import { makeCar, makeGroomer } from '../world/rides';
import type { Van } from '../world/van';
import { Route } from './ambulance';
import { CREW, Person, WORKER } from './people';

type P = [number, number];
interface Leg { p: P[]; /** marcha atrás */ rev?: boolean; /** espera al llegar, en segundos */ stop?: number; what?: string }
interface Spec { id: string; name: string; short: string; home: [x: number, z: number, h: number]; top: number; legs: Leg[]; /** horas de salida */ times: number[]; /** repite el recorrido mientras dure el turno */ until?: number; wear: 'obra' | 'rescate'; use: string }
/** carretera del valle, de oeste a este, y su vuelta de abajo */
const east = (p: P[]) => p.map(([x, z]): P => [x, z - 1.6]), west = (p: P[]) => p.map(([x, z]): P => [x, z + 1.6]); // cada sentido por su derecha
const EAST = east([[110, -1315.2], [132, -1317], [170, -1315.2], [212, -1313], [256, -1318.4], [292, -1322.6]]), UP: P[] = [[304, -1324], [311.5, -1324.4], [316, -1327], [318, -1331.5], [321, -1335.8], [326, -1337]], DOWN: P[] = [[326, -1337], [330.6, -1335.8], [333.6, -1331.5], [333.2, -1326.6], [329.4, -1322.2], [322, -1321], ...west([[306, -1322.6], [292, -1322.6], [256, -1318.4], [212, -1313], [170, -1315.2], [132, -1317]])];
const PLAZA: P[] = [[99.5, -1312], [100, -1306], [103.6, -1300.6], [110.5, -1298.9]], OUT: P[] = [[141, -1298.6], [147.4, -1300.4], [149.4, -1306], [152, -1313], [160, -1316.8]], LOOP: P[] = [[84, -1309.4], [54, -1304.6], [32, -1310.4], [14, -1312], [0, -1305], [-3, -1296], [4, -1289.5], [14, -1288.6], [21, -1289], [32, -1290.5], [44, -1298.6], [56, -1305.4], [84, -1312.6]];
const down: P[] = [], up: P[] = []; for (let z = 4; z >= -690; z -= 22) { const [x, h] = pisteAt(z), [, k] = pisteAt(z - 10); down.push([x - Math.min(h, k) * (z < -500 && z > -590 ? 0.498 : 0.40), z]); up.unshift([x + Math.min(h, k) * 0.40, z]); } const turn = pisteAt(-712)[0];
export const FLEET: Spec[] = [
  { id: 'logistica', name: 'Furgoneta de logística', short: 'Logística', home: [104, -1354.6, Math.PI / 2], top: 10.5, times: [7.5, 10.1, 13.4, 16.9], wear: 'obra', use: 'Reparte en el pueblo y el hospital', legs: [
    { p: [[104, -1354.6], [118, -1354.4], [131, -1353.6], [138.5, -1350], [141, -1344], [138.5, -1337.6], [131, -1335], [116, -1334.2], [106.5, -1332.6], [100.4, -1327], [99.4, -1319], ...PLAZA, [123, -1298.9]], stop: 26, what: 'Reparto en la plaza' }, { p: [[123, -1298.9], ...OUT, [170, -1316.8], ...EAST.slice(3), ...UP], stop: 20, what: 'Material en el hospital' }, { p: [...DOWN, [113, -1314], [105, -1317.2], [102.6, -1323], [101, -1330], [95.6, -1334.8], [89, -1336.6], [84, -1341], [83.6, -1348], [88, -1353.4], [95, -1354.6], [104, -1354.6]] }] },
  { id: 'personal', name: 'Furgoneta del personal', short: 'Personal', home: [133, -1334.9, -Math.PI / 2], top: 11, times: [7, 9.6, 12.9, 16.4, 18.9], wear: 'rescate', use: 'Lleva al personal entre pueblo, telecabina y hospital', legs: [
    { p: [[133, -1334.9], [118, -1334], [107, -1332.8], [100.4, -1327], [99.4, -1319], ...PLAZA, [117, -1298.9]], stop: 14, what: 'Parada del pueblo' }, { p: [[117, -1298.9], ...OUT, [170, -1316.8], ...EAST.slice(3), ...UP], stop: 14, what: 'Parada del hospital' }, { p: [...DOWN, [108, -1313.6], ...LOOP.slice(0, 3), [23, -1311.8]], stop: 14, what: 'Parada de pie de pistas' }, { p: [[23, -1311.8], ...LOOP.slice(3), [94.6, -1314], [99, -1319], [99.6, -1326], [96.6, -1333.4], [89, -1336.6], [84, -1341], [84, -1347], [89, -1350.6], [100, -1350.9], [131, -1350.9], [138.5, -1349], [141.2, -1343.5], [139.4, -1337.2], [133, -1334.9]] }] },
  { id: 'mando', name: 'Todoterreno de mando', short: 'Mando', home: [38, -1270, 0], top: 11, times: [12.1, 18.6], wear: 'rescate', use: 'Jefatura: recorre los sectores del valle', legs: [
    { p: [[38, -1270], [37, -1261], [32, -1255], [25, -1256], [21, -1263], [20, -1273], [23, -1283], [31, -1290], [44, -1298.6], [56, -1305.4], [84, -1312.6], ...EAST, ...UP], stop: 16, what: 'Reunión en el hospital' }, { p: [...DOWN, [108, -1313.6], ...LOOP.slice(0, 6), [3, -1288], [12, -1284], [26, -1283.5], [35, -1280], [38, -1270]] }] },
  { id: 'mantenimiento', name: 'Camioneta de mantenimiento', short: 'Mantenimiento', home: [-44, -1301, 2.0], top: 10, times: [8.7, 14.4], wear: 'obra', use: 'Revisa alumbrado, balizas y accesos', legs: [
    { p: [[-44, -1301], [-35, -1297], [-22, -1293], [-8, -1290.5], [6, -1288.9], [21, -1289], [32, -1290.5], [44, -1298.6], [56, -1305.4], [84, -1312.6], [94, -1313], [99.6, -1308.6], [102.6, -1302], [107.5, -1299], [133, -1298.9]], stop: 22, what: 'Farolas de la plaza' }, { p: [[133, -1298.9], ...OUT, [170, -1316.8], ...EAST.slice(3), ...UP], stop: 18, what: 'Cuadro del hospital' }, { p: [...DOWN, [108, -1313.6], ...LOOP.slice(0, 4), [0, -1314], [-16, -1315], [-34, -1313.6], [-46, -1313.4], [-52.6, -1308], [-49.5, -1302.4], [-44, -1301]] }] },
  { id: 'pisapistas', name: 'Pisapistas', short: 'Pisapistas', home: [-33.5, 52.4, 0.35], top: 5.4, times: [6.1, 17.4], until: 2.2, wear: 'obra', use: 'Prepara la pista azul al cerrar', legs: [
    { p: [[-33.5, 52.4], [-31, 46], [-25, 38], [-17, 24], ...down, [turn - 4, -708], [turn + 3, -709], ...up, [5, 14], [-5, 23], [-15, 27], [-21.5, 32], [-22, 38], [-17, 41.8], [-12, 43]], stop: 8, what: 'Relevo' }, { p: [[-12, 43], [-17, 41.8], [-23, 41.6], [-29, 44.4], [-32.2, 48.5], [-33.5, 52.4]] , rev: true }] },
];
/** lo que se puede conducir: una caja con ruedas y su física */
export interface Gap { x: number; z: number; r?: number; /** otra unidad: si las dos esperan, pasa la primera de la lista */ u?: Unit; first?: boolean }
export interface Drive { id: string; name: string; van: Van; car: Car }

export class Unit implements Drive {
  readonly id: string; readonly name: string; readonly car: Car; readonly driver: Person; /** la lleva el jugador */ mine = false; leg = -1; s = 0; v = 0; wait = 0; held = 0; stamp = 0; away = 0; private routes: Route[]; private last = -1; private hands: [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(), new THREE.Vector3()]; private q = new THREE.Quaternion(); private up = new THREE.Vector3(0, 1, 0); private runs = 0;
  constructor(scene: THREE.Object3D, private w: World, near: (x: number, z: number) => Obstacle[] | undefined, readonly spec: Spec, readonly van: Van) {
    this.id = spec.id; this.name = spec.name; this.car = new Car(w, near, van.dim, TUNES[spec.id]); this.routes = spec.legs.map((l) => new Route(smooth(l.p, 1.5))); scene.add(van.root); this.driver = new Person(scene, w, spec.wear === 'obra' ? WORKER : CREW); this.driver.on = false; this.home();
  }
  get busy() { return this.leg >= 0; } get here() { return Math.hypot(this.car.pos.x - this.spec.home[0], this.car.pos.z - this.spec.home[1]) < 4; }
  get state() { const l = this.spec.legs[this.leg - 1]; return this.mine ? 'La llevas tú' : !this.busy ? (this.here ? 'En su plaza' : 'Aparcada fuera') : this.wait > 0 && l?.what ? l.what : 'En ruta'; }
  route(i = this.leg) { return this.routes[i]; }
  home() { this.leg = -1; this.v = this.s = this.wait = this.away = 0; this.put(this.routes[0], false); this.car.place(this.car.pos.x, this.car.pos.z, this.car.heading); this.stamp++; this.pose(); }
  start() { if (this.busy || this.mine) return; this.leg = 0; this.s = this.v = 0; this.wait = 2.5; this.runs++; this.stamp++; }
  /** hora de salir: una vez por cada cita del día */
  due(hour: number) { const t = this.spec.times.findIndex((q) => hour >= q && hour < q + 0.35), k = t; if (k < 0) { this.last = -1; return false; } if (this.last === k) return false; this.last = k; return true; }
  private put(r: Route, rev: boolean) { const d = this.van.dim, [x, z] = r.at(this.s), y = r.yaw(this.s) + (rev ? Math.PI : 0), c = this.car; const was = c.heading; c.heading = wrapAngle(y); c.pos.x = x + Math.sin(y) * d.rear; c.pos.z = z - Math.cos(y) * d.rear; return was; }
  /** el recorrido pasa por el eje trasero */
  step(dt: number, hour: number, block: Gap[], tracks: Tracks) {
    const c = this.car, v = this.van, v0 = this.v; if (!this.mine) {
      if (this.busy) {
        const L = this.spec.legs[this.leg], r = this.routes[this.leg]; let want = 0; if (this.wait > 0) this.wait -= dt; else {
          const rest = r.len - this.s; want = L.rev ? 1.9 : this.spec.top; const grip = this.id === 'pisapistas' ? 1.2 : 1.9; for (let k = 0; k <= 20; k += 2) want = Math.min(want, Math.sqrt(grip / Math.max(1e-3, Math.abs(r.bend(this.s + k))) + 2 * 1.4 * k)); want = Math.min(want, Math.sqrt(2 * 1.15 * Math.max(0, rest)) + (rest > 0.05 ? 0.12 : 0));
          // cede el paso a quien esté en la trazada
          let gap = 1e9; const e = L.rev ? -1 : 1, sn = Math.sin(c.heading) * e, cs = -Math.cos(c.heading) * e, nose = L.rev ? v.dim.z1 : -v.dim.z0, far = 6 + this.v * 2.6; for (const q of block) { if (q.u && q.first && this.held > 2.5 && q.u.held > 2) continue; const dx = q.x - c.pos.x, dz = q.z - c.pos.z, f = dx * sn + dz * cs; if (f < 0.5 || f > far + nose) continue; const p = r.at(Math.min(r.len - 0.01, this.s + f + (L.rev ? -v.dim.rear : v.dim.rear))); if (Math.hypot(q.x - p[0], q.z - p[1]) < v.dim.hw + 0.7 + (q.r ?? 0)) gap = Math.min(gap, f - nose - (q.r ?? 0)); } const halt = Math.sqrt(2 * 2.6 * Math.max(0, gap - 1.5)); this.held = halt < 0.5 ? this.held + dt : 0; want = Math.min(want, halt);
          this.v = Math.max(0, this.v + clamp(want - this.v, (halt < this.v ? -6 : -2.8) * dt, 1.3 * dt)); this.s += this.v * dt; const was = this.put(r, !!L.rev), e2 = L.rev ? -1 : 1; c.yawRate = damp(c.yawRate, wrapAngle(c.heading - was) / Math.max(dt, 1e-3), 8, dt); v.steer = damp(v.steer, clamp(Math.atan(r.bend(this.s) * (v.dim.rear - v.dim.front)) * (L.rev ? -1 : 1), -0.6, 0.6), 5, dt); c.speed = this.v * e2; c.wheel += c.speed * dt / v.dim.R; c.accel = damp(c.accel, (this.v - v0) / Math.max(dt, 1e-3) * e2, 10, dt); c.latAcc = damp(c.latAcc, c.speed * c.yawRate, 6, dt); c.vel.set(Math.sin(c.heading) * c.speed, 0, -Math.cos(c.heading) * c.speed);
          if (rest < 0.08) { this.v = 0; this.s = 0; this.wait = L.stop ?? 0.8; this.leg++; if (this.leg >= this.spec.legs.length) { const on = this.spec.until !== undefined && (hour > 17 || hour < this.spec.until || (hour > 6 && hour < 7.2)); this.leg = on ? 0 : -1; this.wait = on ? 6 : 0; this.stamp++; } }
        } if (this.wait > 0) { this.v = 0; c.speed = 0; c.vel.set(0, 0, 0); c.accel = damp(c.accel, 0, 8, dt); c.latAcc = damp(c.latAcc, 0, 8, dt); }
        c.body(dt); c.pos.y = c.y;
      } else { v.steer = damp(v.steer, 0, 2, dt); }
    } else v.steer = c.steer;
    const on = this.busy || this.mine, L = this.spec.legs[this.leg]; v.roll = c.wheel; v.brake = damp(v.brake, this.mine ? (c.brake > 0.15 && !c.reverse ? 1 : 0) : this.busy && (this.wait > 0 || c.accel < -0.4) ? 1 : 0, 9, dt); v.head = on ? 1 : 0; v.blue = this.id === 'pisapistas' || this.id === 'mantenimiento' ? (on ? 1 : 0) : this.id === 'logistica' ? (this.wait > 3 && this.busy ? 1 : 0) : this.mine && v.blue ? 1 : 0; v.cab = !this.mine && this.wait > 3 ? 0.5 : 0; v.turn = this.busy && this.wait > 3 ? 2 : this.busy && !L?.rev && Math.abs(v.steer) > 0.16 ? Math.sign(v.steer) : this.mine && Math.abs(v.steer) > 0.3 && Math.abs(c.speed) < 6 ? Math.sign(v.steer) : 0;
    if (on || this.driver.on) this.pose();
    if (Math.abs(c.speed) > 0.4) { const sn = Math.sin(c.heading), cs = -Math.cos(c.heading), d = v.dim; if (this.id === 'pisapistas') tracks.trail('piso', c.pos.x - sn * 3.3, c.pos.z - cs * 3.3, sn, cs, 2.0, 0.5, 0.35); for (const e of [-1, 1]) tracks.trail(this.id + e, c.pos.x - sn * d.rear - cs * d.track * e, c.pos.z - cs * d.rear + sn * d.track * e, sn, cs, this.id === 'pisapistas' ? 0.55 : 0.12, this.id === 'pisapistas' ? 0.25 : 0.4, 0.6); }
  }
  /** caja, conductor y manos en su sitio */
  pose(body: { pos: THREE.Vector3; heading: number; tilt?: THREE.Quaternion; hands?: [THREE.Vector3, THREE.Vector3] } | null = null) { seatIn(this, body ?? this.driver, this.hands, this.q, this.up); if (!body) { this.driver.on = this.busy; this.driver.act = 'sit'; } }
  solid() { if (this.mine) return; solidOf(this, this.w); }
  save() { const c = this.car; return { id: this.id, x: c.pos.x, z: c.pos.z, h: c.heading, leg: this.leg, s: this.s, v: this.v, wait: this.wait, mine: this.mine, last: this.last }; }
  restore(s?: ReturnType<Unit['save']>) { this.home(); this.mine = false; this.last = -1; if (!s || ![s.x, s.z, s.h, s.s, s.v, s.wait, s.leg].every((q) => typeof q === 'number' && isFinite(q))) return; this.last = s.last; if (s.leg >= 0 && s.leg < this.routes.length) { this.leg = s.leg; this.s = clamp(s.s, 0, this.routes[s.leg].len); this.v = s.v; this.wait = s.wait; this.put(this.routes[s.leg], !!this.spec.legs[s.leg].rev); this.car.place(this.car.pos.x, this.car.pos.z, this.car.heading); } else this.car.place(s.x, s.z, s.h); this.pose(); }
}
/** coloca la caja según la física y sienta a alguien al volante */
export function seatIn(u: Drive, who: { pos: THREE.Vector3; heading: number; tilt?: THREE.Quaternion | null; hands?: [THREE.Vector3, THREE.Vector3] | null }, hands: [THREE.Vector3, THREE.Vector3], q: THREE.Quaternion, up: THREE.Vector3) {
  const c = u.car, v = u.van, d = v.dim, r = v.root; r.position.set(c.pos.x, c.y - d.sit, c.pos.z); r.rotation.set(c.pitch, -c.heading, -c.roll, 'YXZ'); r.updateMatrixWorld(); v.caster.position.copy(r.position); v.caster.quaternion.copy(r.quaternion); for (let i = 0; i < 4; i++) v.travel[i] = c.travel[i];
  who.pos.set(...d.seat).applyMatrix4(r.matrixWorld); who.heading = c.heading; who.tilt = q.copy(r.quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(up, c.heading)); const a = v.steer * 1.6, [wx, wy, wz] = d.wheel; for (const i of [0, 1]) { const t = (i ? 0.35 : Math.PI - 0.35) - a; hands[i].set(wx + Math.cos(t) * d.rim, wy + Math.sin(t) * d.rim * 0.9, wz + Math.sin(t) * 0.06 + 0.02).applyMatrix4(r.matrixWorld); } who.hands = hands;
}
export function solidOf(u: Drive, w: World) { const c = u.car, d = u.van.dim, s = Math.sin(c.heading), k = -Math.cos(c.heading), r = d.hw > 1.5 ? 0.95 : 0.55, e0 = d.hw - r; for (const e of [-e0, e0]) w.capsules.push({ x0: c.pos.x + s * (-d.z0 - r) - k * e, z0: c.pos.z + k * (-d.z0 - r) + s * e, x1: c.pos.x - s * (d.z1 - r) - k * e, z1: c.pos.z - k * (d.z1 - r) + s * e, r, y0: c.pos.y, y1: c.pos.y + d.h }); }

export class Fleet {
  readonly list: Unit[]; on = true; private eye = new THREE.Vector3();
  constructor(scene: THREE.Object3D, private w: World, near: (x: number, z: number) => Obstacle[] | undefined, van: Van, mat: THREE.Material) { this.list = FLEET.map((s) => new Unit(scene, w, near, s, s.id === 'pisapistas' ? makeGroomer(mat) : s.id === 'mando' || s.id === 'mantenimiento' ? makeCar(s.id) : van.make!(s.id as 'logistica' | 'personal'))); }
  get(id: string) { return this.list.find((u) => u.id === id)!; }
  get mine() { return this.list.find((u) => u.mine) ?? null; }
  reset() { for (const u of this.list) { u.mine = false; u.home(); } }
  update(dt: number, hour: number, me: { x: number; z: number }, block: Gap[], tracks: Tracks, seen: (x: number, z: number) => boolean) {
    for (const u of this.list) { if (this.on && u.due(hour) && u.here && !u.mine) u.start(); const mi = this.list.indexOf(u), others: Gap[] = [...block, ...this.list.flatMap((o, oi) => (o === u ? [] : [-1, 0, 1].map((f) => ({ x: o.car.pos.x + Math.sin(o.car.heading) * f * 2, z: o.car.pos.z - Math.cos(o.car.heading) * f * 2, r: o.van.dim.hw * 0.8, u: o, first: mi < oi }))))]; u.step(dt, hour, others, tracks);
      // si alguien la dejó lejos, mantenimiento la recoge cuando nadie mira
      if (!u.mine && !u.busy && !u.here) { u.away += dt; if (u.away > 90 && Math.hypot(u.car.pos.x - me.x, u.car.pos.z - me.z) > 90 && !seen(u.car.pos.x, u.car.pos.z) && !seen(u.spec.home[0], u.spec.home[1])) u.home(); } else u.away = 0; }
  }
  solid() { for (const u of this.list) u.solid(); }
  /** el más cercano con motor en marcha: para el sonido */
  loud(eye: THREE.Vector3) { let b: Unit | null = null, d = 1e9; for (const u of this.list) if (u.busy || u.mine) { const q = u.mine ? 1 : u.van.root.position.distanceTo(eye); if (q < d) { d = q; b = u; } } return b && { u: b, d: b.mine ? 3.5 : d }; }
  draw(dt: number, cam: THREE.Camera, spray: Spray) {
    this.eye.setFromMatrixPosition(cam.matrixWorld); for (const u of this.list) { const v = u.van, D = v.root.position.distanceTo(this.eye); v.root.visible = D < 900; v.sync(dt, this.eye); u.driver.update(dt, cam);
      const c = u.car; if (Math.abs(c.speed) > 2.5 && D < 90 && Math.random() < dt * Math.abs(c.speed) * 3 * this.w.groomAt(c.pos.x, c.pos.z)) { const s = Math.sin(c.heading), k = -Math.cos(c.heading), e = Math.random() < 0.5 ? -v.dim.track : v.dim.track, x = c.pos.x - s * (v.dim.rear + 0.4) - k * e, z = c.pos.z - k * (v.dim.rear + 0.4) + s * e; spray.puff(x, this.w.height(x, z) + 0.08, z, s * c.speed * 0.3, 0.5 + Math.random() * 0.8, k * c.speed * 0.3, 0.10 + Math.random() * 0.16, 0.6, 0.35); } }
  }
  /** quién alumbra el suelo: el que lleva el jugador o el más cercano con luces */
  lead(amb: Van, eye: THREE.Vector3, force: Van | null) { let b = force; if (!b) { let d = amb.root.visible ? amb.root.position.distanceTo(eye) : 1e9; b = amb; for (const u of this.list) if (u.van.head > 0) { const q = u.van.root.position.distanceTo(eye) + 12; if (q < d) { d = q; b = u.van; } } } amb.lead = b === amb; for (const u of this.list) u.van.lead = u.van === b; return b !== amb; }
  save() { return this.list.map((u) => u.save()); }
  restore(s?: ReturnType<Fleet['save']>) { for (const u of this.list) u.restore(Array.isArray(s) ? s.find((q) => q?.id === u.id) : undefined); }
}
