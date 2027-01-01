/**
 * Carga y descarga de la ambulancia. Dos sanitarios viajan sentados junto a la camilla; el de atrás abre y baja, el de
 * dentro la empuja por la guía, y a la vuelta la meten entre los dos, la bloquean, cierran y se sientan. Medidas en ejes de la furgoneta.
 */
import * as THREE from 'three';
import { clamp, clamp01, smoothstep, wrapAngle } from '../core/math';
import { Climb, type Key } from '../player/climb';
import { DOOR, SEATS, VAN, VAN_AXIS } from '../world/van';
import type { World } from '../world/ground';
import type { Person } from './people';

type P3 = readonly [number, number, number];
const H = Math.PI / 2, D = VAN.deck, S = 0.50, X = 0.52, G = 0.96, UP = 1.46;
export type Noise = 'pestillo' | 'portazo' | 'paso' | 'rueda' | 'ancla';
/** Lo que la maniobra necesita del vehículo. */
export interface Deck { root: THREE.Object3D; /** puertas pedidas, derecha e izquierda */ want: [number, number]; doors: readonly [number, number]; seats: [number, number]; hear(k: Noise): void }
/** Lo que necesita de la camilla. */
export interface Bed { readonly root: THREE.Group; onSnow(d: number): void; place(heading: number): void; legs(f: (e: number) => number, out: number, plant: boolean): void }

const k = (t: number, p: P3, yaw: number, lean: number, L: P3, R: P3, h: Key['h'] = [null, null], look = 0): Key => ({ t, p, yaw, lean, f: [L, R], h, look });
const sit = (t: number, z: number, lean = 0.06, look = 0): Key => k(t, [0.70, 1.17, z], -H, lean, [0.30, D, z + 0.11], [0.30, D, z - 0.11], [[0.41, 1.27, z + 0.12], [0.41, 1.27, z - 0.12]], look);
const RAIL: P3 = [0.82, 1.48, 3.28], Z = SEATS;
/** del suelo de la caja al estribo y a la nieve, mirando hacia fuera */
const down = (t: number): Key[] => [
  k(t, [X, UP - 0.01, 2.98], -Math.PI, 0.34, [0.62, D, 3.08], [0.40, D, 2.86], [RAIL, null]),
  k(t + 0.75, [X, 1.29, 3.28], -Math.PI, 0.36, [0.62, D, 3.08], [0.40, S, 3.50], [RAIL, null]),
  k(t + 1.5, [X, 1.02, 3.66], -Math.PI, 0.26, [0.62, 0, 3.96], [0.40, S, 3.50], [[0.80, 1.36, 3.34], null]),
  k(t + 2.2, [X, G - 0.02, 4.0], -Math.PI, 0.10, [0.62, 0, 3.96], [0.41, 0, 4.12]),
  k(t + 2.6, [X, G, 4.08], -Math.PI, 0.03, [0.63, 0, 4.06], [0.41, 0, 4.12]),
];
/** y al revés, mirando al morro */
const up: Key[] = [
  k(0, [X, G, 4.15], 0, 0.03, [0.41, 0, 4.15], [0.63, 0, 4.15]),
  k(0.75, [X, 1.0, 3.96], 0, 0.30, [0.41, 0, 4.15], [0.63, S, 3.54], [null, RAIL]),
  k(1.5, [X, 1.33, 3.58], 0, 0.46, [0.42, S, 3.52], [0.63, S, 3.54], [null, RAIL]),
  k(2.2, [X, 1.41, 3.26], 0, 0.44, [0.42, S, 3.52], [0.61, D, 3.12], [null, [0.80, 1.55, 3.14]]),
  k(2.8, [X, UP, 2.98], 0, 0.32, [0.42, D, 2.86], [0.61, D, 3.12]),
];
/** el de atrás: se levanta, abre las dos hojas y baja */
const R_OUT: Key[] = [
  sit(0, Z[1]), k(0.7, [0.66, 1.20, Z[1] + 0.02], -H, 0.52, [0.32, D, Z[1] + 0.11], [0.32, D, Z[1] - 0.11], [[0.36, 1.24, Z[1] + 0.14], [0.36, 1.24, Z[1] - 0.12]]),
  k(1.5, [0.50, UP, Z[1] + 0.07], -H, 0.34, [0.34, D, Z[1] + 0.11], [0.34, D, Z[1] - 0.11]), k(2.1, [0.50, UP, 2.28], -H - 0.6, 0.26, [0.52, D, 2.42], [0.34, D, Z[1] - 0.11]),
  k(2.7, [0.40, UP, 2.70], -Math.PI + 0.3, 0.26, [0.52, D, 2.42], [0.26, D, 2.82]), k(3.3, [0.16, UP, 2.72], -Math.PI, 0.18, [0.27, D, 2.94], [0.26, D, 2.82]),
  k(4.0, [0.04, UP - 0.01, 2.74], -Math.PI, 0.16, [0.16, D, 2.96], [-0.08, D, 2.90]), k(4.9, [0.04, UP - 0.05, 3.06], -Math.PI, 0.60, [0.16, D, 2.96], [-0.08, D, 2.90]),
  k(5.4, [0.20, UP, 2.96], -Math.PI, 0.30, [0.40, D, 3.02], [-0.08, D, 2.90], [[0.70, 1.52, 3.22], null]), ...down(6.0),
];
const PUSH = 3.0, PASS = 5.2;
/** el de dentro: suelta el anclaje, acompaña la camilla hasta la puerta y baja detrás */
const F_OUT: Key[] = [
  sit(0, Z[0]), k(0.7, [0.66, 1.20, Z[0] + 0.02], -H, 0.52, [0.32, D, Z[0] + 0.11], [0.32, D, Z[0] - 0.11], [[0.36, 1.24, Z[0] + 0.14], [0.36, 1.24, Z[0] - 0.12]]),
  k(1.4, [0.52, UP - 0.02, Z[0]], -H, 0.46, [0.34, D, Z[0] + 0.12], [0.34, D, Z[0] - 0.10]), k(2.1, [0.54, UP - 0.16, Z[0]], -H, 0.86, [0.34, D, Z[0] + 0.12], [0.34, D, Z[0] - 0.10], [null, [0.15, 0.86, Z[0] - 0.06]]),
  k(2.9, [0.52, UP - 0.02, Z[0] + 0.02], -H, 0.46, [0.34, D, Z[0] + 0.12], [0.34, D, Z[0] - 0.10]), k(3.6, [0.52, UP - 0.02, 1.24], -H, 0.46, [0.34, D, 1.54], [0.34, D, Z[0] - 0.10]),
  k(4.2, [0.52, UP - 0.02, 1.50], -H, 0.46, [0.34, D, 1.54], [0.34, D, 1.32]), k(4.8, [0.52, UP - 0.02, 1.80], -H, 0.44, [0.34, D, 2.04], [0.34, D, 1.32]), k(PASS, [0.52, UP, 1.93], -H, 0.36, [0.34, D, 2.04], [0.34, D, 1.82]),
  k(5.8, [0.51, UP, 2.24], -H - 0.6, 0.26, [0.52, D, 2.40], [0.34, D, 1.82]), k(6.4, [0.51, UP, 2.60], -Math.PI + 0.25, 0.26, [0.52, D, 2.40], [0.40, D, 2.86]), ...down(7.0),
];
const GRIP = 4.6, PULL = 5.0, LOCK = 7.9;
/** sube por el pasillo, tira de la camilla hasta el tope, la ancla y se sienta */
const F_IN: Key[] = [...up,
  k(3.4, [0.51, UP, 2.60], -0.25, 0.28, [0.42, D, 2.86], [0.56, D, 2.36]), k(4.0, [0.51, UP, 2.24], -0.9, 0.28, [0.38, D, 2.16], [0.56, D, 2.36]), k(GRIP, [0.52, UP - 0.02, 2.04], -H, 0.44, [0.34, D, 2.14], [0.34, D, 1.90]),
  k(PULL, [0.52, UP - 0.02, 2.02], -H, 0.46, [0.34, D, 2.14], [0.34, D, 1.90]), k(5.6, [0.52, UP - 0.02, 1.80], -H, 0.46, [0.34, D, 2.14], [0.34, D, 1.46]), k(6.2, [0.52, UP - 0.02, 1.50], -H, 0.46, [0.34, D, 1.68], [0.34, D, 1.46]),
  k(6.8, [0.52, UP - 0.02, 1.20], -H, 0.46, [0.34, D, 1.68], [0.34, D, Z[0] - 0.10]), k(7.2, [0.52, UP - 0.02, 1.04], -H, 0.46, [0.34, D, Z[0] + 0.12], [0.34, D, Z[0] - 0.10]), k(LOCK, [0.54, UP - 0.16, Z[0]], -H, 0.86, [0.34, D, Z[0] + 0.12], [0.34, D, Z[0] - 0.10], [null, [0.15, 0.86, Z[0] - 0.06]]),
  k(8.7, [0.53, UP - 0.03, Z[0]], -H, 0.44, [0.34, D, Z[0] + 0.12], [0.34, D, Z[0] - 0.10]), k(9.4, [0.64, 1.24, Z[0]], -H, 0.52, [0.32, D, Z[0] + 0.11], [0.32, D, Z[0] - 0.11], [[0.40, 1.27, Z[0] + 0.12], [0.40, 1.27, Z[0] - 0.12]]), sit(10.0, Z[0]), sit(10.4, Z[0]),
];
/** sube, se vuelve hacia la puerta, tira de una hoja y de la otra y se sienta */
const SHUT = [5.2, 7.3] as const;
const R_IN: Key[] = [...up,
  k(3.4, [0.46, UP, 2.96], -0.9, 0.28, [0.42, D, 2.86], [0.40, D, 2.80]), k(4.0, [0.38, UP, 2.96], -2.2, 0.28, [0.42, D, 3.08], [0.40, D, 2.80]), k(4.6, [0.34, UP, 2.96], -Math.PI, 0.32, [0.42, D, 3.08], [0.18, D, 2.92]),
  k(SHUT[0], [0.44, UP - 0.06, 3.05], -Math.PI, 0.64, [0.48, D, 3.10], [0.18, D, 2.92]), k(6.4, [0.26, UP, 2.76], -Math.PI, 0.16, [0.48, D, 3.10], [0.02, D, 2.92]), k(6.9, [-0.10, UP, 2.78], -Math.PI, 0.20, [0.06, D, 3.02], [-0.42, D, 2.96]),
  k(SHUT[1], [-0.34, UP - 0.06, 3.05], -Math.PI, 0.64, [-0.18, D, 3.04], [-0.42, D, 2.96]), k(8.5, [-0.22, UP, 2.74], -Math.PI, 0.14, [-0.18, D, 3.04], [-0.42, D, 2.96]), k(9.1, [0.02, UP, 2.74], -2.7, 0.18, [0.20, D, 2.98], [-0.42, D, 2.96]), k(9.7, [0.28, UP, 2.74], -2.2, 0.24, [0.20, D, 2.98], [0.24, D, 2.80]),
  k(10.3, [0.46, UP, 2.60], -1.8, 0.28, [0.46, D, 2.72], [0.24, D, 2.80]), k(10.9, [0.51, UP, 2.32], -H, 0.28, [0.46, D, 2.72], [0.36, D, 2.12]), k(11.4, [0.52, UP, 2.02], -H, 0.32, [0.34, D, Z[1] + 0.12], [0.36, D, 2.12]), k(11.9, [0.53, UP - 0.02, Z[1]], -H, 0.42, [0.34, D, Z[1] + 0.12], [0.34, D, Z[1] - 0.10]),
  k(12.6, [0.64, 1.24, Z[1]], -H, 0.52, [0.32, D, Z[1] + 0.11], [0.32, D, Z[1] - 0.11], [[0.40, 1.27, Z[1] + 0.12], [0.40, 1.27, Z[1] - 0.12]]), sit(13.2, Z[1]), sit(13.6, Z[1]),
];
const RIDE = Z.map((z, i) => [sit(0, z, 0.06, i ? 0.35 : 0.1), sit(1, z, 0.06, i ? 0.35 : 0.1)]), end = (a: Key[]) => a[a.length - 1].t;
/** centro de la camilla respecto al umbral: anclada, relevo entre los dos sanitarios, a pie de estribo y fuera */
export const IN = -2.0, HALFWAY = -1.0, FOOT = 2.3, OUT = 3.1;
const REACH = 1.24, NEAR = 3.98;

export class Loading {
  /** segundos de la maniobra de cada uno; −1: aún no ha empezado */
  tr = -1; tf = -1; d = IN; private lift = 1; private v = 0; private t = 0; private ready = 0; private rolled = 0; private once = new Set<string>();
  private cr = new Climb(); private cf = new Climb(); private hr = [new THREE.Vector3(), new THREE.Vector3()] as [THREE.Vector3, THREE.Vector3]; private hf = [new THREE.Vector3(), new THREE.Vector3()] as [THREE.Vector3, THREE.Vector3];
  private p = new THREE.Vector3(); private q = new THREE.Quaternion(); private q2 = new THREE.Quaternion(); private clock = 0;
  /** `r` va atrás, junto a la puerta; `f`, delante */
  constructor(private w: World, private r: Person, private f: Person, private bed: Bed) { for (const c of [this.cr, this.cf]) c.out = (h) => smoothstep(3.3, 3.9, h.z); }

  private yaw(o: THREE.Object3D) { const e = o.matrixWorld.elements; return Math.atan2(-e[8], e[10]); }
  private to(o: THREE.Object3D, x: number, z: number) { return this.p.set(x, 0, z).applyMatrix4(o.matrixWorld); }
  private ground = (o: THREE.Object3D) => (x: number, z: number) => { const p = this.to(o, x, z); return this.w.height(p.x, p.z) - p.y; };
  private say(b: Deck, key: string, on: boolean, n: Noise) { if (on && !this.once.has(key)) { this.once.add(key); b.hear(n); } }

  /** Camilla sobre la guía a `d` del umbral; `lift` 0 la deja sobre la nieve. */
  private set(b: Deck, dir: number) {
    const R = this.bed.root, h = wrapAngle(this.yaw(b.root) + (dir > 0 ? Math.PI : 0)), k = smoothstep(0, 1, this.lift); this.bed.onSnow(this.d); this.p.copy(R.position); this.q.copy(R.quaternion);
    R.position.set(VAN_AXIS, D - 0.26, VAN.sill + this.d).applyMatrix4(b.root.matrixWorld); this.q2.setFromAxisAngle(UPV, dir > 0 ? Math.PI : 0); b.root.getWorldQuaternion(R.quaternion).multiply(this.q2);
    if (k < 1) { R.position.lerpVectors(this.p, R.position.clone(), k); R.quaternion.copy(this.q.slerp(R.quaternion.clone(), k)); } R.updateMatrixWorld(); this.bed.place(h);
    // las patas de cada lado se pliegan al llegar al estribo; las ruedas pequeñas siguen por la guía
    const o = dir > 0 ? -1 : 1; this.bed.legs((e) => (e === o ? smoothstep(0.75, 0.05, this.d) : smoothstep(1.5, 0.85, this.d)), o, true);
  }
  /** empuñaduras del extremo `e` (−1 morro de la camilla en ejes propios) */
  private grips(o: [THREE.Vector3, THREE.Vector3], local: number, swap: boolean) { for (const i of [0, 1]) o[i].set((i ? 0.24 : -0.24) * (swap ? -1 : 1), 0.55, local * 1.20).applyMatrix4(this.bed.root.matrixWorld); return o; }
  private leaf(i: number, o: THREE.Vector3, d: readonly [number, number]) { const s = i ? -1 : 1, a = s * d[i] * DOOR.swing, x = -s * 0.46, z = 0.24, c = Math.cos(a), n = Math.sin(a); return o.set(s * DOOR.x + c * x + n * z, 1.32, DOOR.z + c * z - n * x); }
  private wear(m: Person, c: Climb) { m.act = 'climb'; m.pos.copy(c.pos); m.heading = c.heading; m.tilt = c.tilt; m.body = c.body; m.look = c.look; m.speed = 0; m.low = 0; m.hands = null; }
  private foot(m: Person) { m.act = 'stand'; m.tilt = null; m.low = 0; m.look = 0; }
  /** Anda hasta un punto en ejes del vehículo y encara; true al quedar colocado. */
  private go(m: Person, b: Deck, dt: number, x: number, z: number, yaw: number) { this.foot(m); const p = this.to(b.root, x, z), px = p.x, pz = p.z; if (!m.go(dt, px, pz, 1.05)) return false; const h = this.yaw(b.root) + yaw, set = m.settle(dt, px, pz); m.face(dt, h); return set && Math.abs(wrapAngle(h - m.heading)) < 0.10; }
  /** Sigue al extremo exterior de la camilla sin pisar el estribo. */
  private slack = new THREE.Vector4(0, 0, 0, 0); /* lo que sobra al tomar el extremo se absorbe en un segundo */
  private tail(m: Person, b: Deck, dir: number) { this.foot(m); const p = this.to(b.root, VAN_AXIS, Math.max(NEAR, VAN.sill + this.d + REACH + 0.30)); if (this.slack.z < 0) this.slack.set(m.pos.x - p.x, m.pos.z - p.z, 1, wrapAngle(m.heading - this.yaw(b.root))); const q = smoothstep(0, 1, this.slack.z), x = p.x + this.slack.x * q, z = p.z + this.slack.y * q; m.pos.set(x, this.w.height(x, z), z); m.heading = this.yaw(b.root) + this.slack.w * q; m.speed = Math.max(NEAR, VAN.sill + this.d + REACH + 0.3) > NEAR + 1e-3 ? -this.v : 0; m.hands = this.grips(this.hr, dir > 0 ? -1 : 1, dir > 0); }
  private rolling(b: Deck, dt: number, to: number, vm: number) { const x = to - this.d, w = Math.sign(x) * Math.min(vm, Math.sqrt(1.1 * Math.abs(x)) + 0.02); this.v += clamp(w - this.v, -0.9 * dt, 0.9 * dt); if (Math.abs(this.v * dt) >= Math.abs(x)) { this.d = to; this.v = 0; } else this.d += this.v * dt; this.rolled += Math.abs(this.v * dt); if (this.rolled > 0.22) { this.rolled = 0; b.hear('rueda'); } return this.d === to; }
  private seats(b: Deck, dt: number) { const z = (m: Person, c: Climb): number => (m.act === 'climb' ? clamp01((1.40 - c.hip.y) / 0.14) * (c.hip.z < 2.3 ? 1 : 0) : 0); b.seats[0] += clamp(z(this.f, this.cf) - b.seats[0], -2.2 * dt, 2.2 * dt); b.seats[1] += clamp(z(this.r, this.cr) - b.seats[1], -2.2 * dt, 2.2 * dt); }
  /** la mano que agarra la barandilla de la camilla al desplazarla desde el pasillo */
  private rail = (w: number) => (i: number, o: THREE.Vector3) => { if (w > 0) o.set(VAN_AXIS + 0.305, D - 0.26 + 0.77, VAN.sill + this.d + (i ? -0.24 : 0.24) - 0.41); return w; };

  /** Sentados, con la camilla anclada. */
  ride(b: Deck, dt: number, dir: number) {
    this.clock += dt; this.d = IN; this.lift = 1; this.v = 0; this.set(b, dir); const s = Math.sin(this.clock * 0.55);
    for (const [m, c, ks] of [[this.r, this.cr, RIDE[1]], [this.f, this.cf, RIDE[0]]] as const) { c.pose(ks, 0, b.root, null); c.body.lean += 0.03 * s + 0.02; c.look += 0.25 * s; this.wear(m, c); }
    b.seats[0] = b.seats[1] = 1;
  }
  start() { this.tr = 0; this.tf = -1; this.t = 0; this.ready = 0; this.once.clear(); this.v = 0; }

  /** Descarga: true cuando los dos están en su sitio con la camilla en la nieve. */
  unload(b: Deck, dt: number) {
    const O = b.root, g = this.ground(O); this.clock += dt;
    // el de atrás
    if (this.tr < end(R_OUT)) {
      this.tr = Math.min(end(R_OUT), this.tr + dt); const t = this.tr, w = smoothstep(3.3, 3.8, t) * (1 - smoothstep(4.8, 5.3, t)); if (t > 3.9) b.want[0] = b.want[1] = 1; this.say(b, 'abre', t > 3.85, 'pestillo'); this.say(b, 'p1', t > 6.7, 'paso'); this.say(b, 'p2', t > 7.4, 'paso');
      this.cr.pose(R_OUT, t, O, g, (i, o) => { this.leaf(i, o, b.doors); return w; }); this.wear(this.r, this.cr); if (t >= end(R_OUT)) this.foot(this.r);
    } else if (this.ready === 0) { if (this.go(this.r, b, dt, VAN_AXIS, NEAR, 0)) { this.ready = 1; this.t = 0; } }
    // el de dentro
    if (this.tf < 0 && this.tr > 4.3) this.tf = 0;
    if (this.tf >= 0 && this.tf < end(F_OUT)) {
      const hold = this.tf <= PASS && this.tf + dt > PASS && (this.ready < 1 || this.t < 0.5); if (!hold) this.tf = Math.min(end(F_OUT), this.tf + dt); const t = this.tf; this.say(b, 'suelta', t > 2.1, 'ancla');
      if (t > PUSH && t <= PASS) { const o = this.d; this.d = IN + (HALFWAY - IN) * smoothstep(PUSH, PASS - 0.1, t); this.rolled += Math.abs(this.d - o); if (this.rolled > 0.22) { this.rolled = 0; b.hear('rueda'); } }
      const w = smoothstep(2.5, 2.95, t) * (1 - smoothstep(PASS, PASS + 0.35, t)); this.say(b, 'p3', t > 7.7, 'paso'); this.say(b, 'p4', t > 8.4, 'paso');
      this.cf.pose(F_OUT, t, O, g, this.rail(w)); this.wear(this.f, this.cf); if (t >= end(F_OUT)) this.foot(this.f);
    } else if (this.tf < 0) { this.cf.pose(RIDE[0], 0, O, null); this.wear(this.f, this.cf); }
    if (this.ready >= 1 && this.ready < 3) this.t += dt;
    if (this.ready === 1 && this.tf > PASS && this.rolling(b, dt, OUT, 0.62)) this.ready = 2;
    this.set(b, 1); if (this.ready === 1 || this.ready === 2) this.tail(this.r, b, 1);
    const home = VAN.sill + OUT; let set = false;
    if (this.tf >= end(F_OUT) && this.d > 2.5) { if (this.go(this.f, b, dt, VAN_AXIS, home - REACH - 0.30, Math.PI)) { this.f.hands = this.grips(this.hf, 1, false); set = this.ready >= 2; } }
    if (this.ready === 2 && set) { this.lift = Math.max(0, this.lift - dt / 1.3); if (this.lift === 0) this.ready = 3; }
    if (this.ready === 3) { this.r.hands = null; if (this.go(this.r, b, dt, VAN_AXIS, home + REACH + 0.30, Math.PI)) return true; }
    this.seats(b, dt); return false;
  }

  begin() { this.tr = this.tf = -1; this.t = 0; this.ready = 0; this.once.clear(); this.v = 0; this.d = FOOT; this.lift = 0; this.slack.z = -1; }
  /** Carga: true cuando la camilla está anclada, las puertas cerradas y los dos sentados. */
  load(b: Deck, dt: number) {
    if (this.slack.z > 0) this.slack.z = Math.max(0, this.slack.z - dt);
    const O = b.root, g = this.ground(O); this.clock += dt; this.t += dt; b.want[0] = this.tr > SHUT[0] + 0.1 ? 0 : 1; b.want[1] = this.tr > SHUT[1] + 0.1 ? 0 : 1;
    if (this.ready === 0) { this.lift = Math.min(1, this.lift + dt / 1.4); if (this.lift === 1) { this.ready = 1; this.t = 0; } }
    if (this.ready === 1 && this.t > 1.2 && this.rolling(b, dt, HALFWAY, 0.62)) this.ready = 2;
    // quien iba delante se aparta, la guía con las manos y sube antes de que llegue al tope
    if (this.ready === 0) { this.set(b, -1); this.foot(this.f); this.f.hands = this.grips(this.hf, -1, false); }
    else if (this.tf < 0) {
      const side = this.d > 0.25; if (this.go(this.f, b, dt, side ? 0.60 : X, side ? 4.35 : 4.15, side ? -H : 0) && !side) { this.tf = 0; }
      const w = side && this.d < 1.75 && this.f.speed < 0.1; if (w) { for (const i of [0, 1]) this.hf[i].set(VAN_AXIS + 0.24, D - 0.26 + 0.57, 4.35 + (i ? -0.14 : 0.14)).applyMatrix4(O.matrixWorld); this.f.hands = this.hf; } else this.f.hands = null;
    }
    if (this.tf >= 0) {
      const hold = this.tf <= PULL && this.tf + dt > PULL && this.ready < 2; if (!hold) this.tf = Math.min(end(F_IN), this.tf + dt); const t = this.tf;
      if (t > PULL && this.ready >= 2) { const o = this.d; this.d = HALFWAY + (IN - HALFWAY) * smoothstep(PULL, 7.1, t); this.rolled += Math.abs(this.d - o); if (this.rolled > 0.22) { this.rolled = 0; b.hear('rueda'); } }
      this.say(b, 'p1', t > 0.7, 'paso'); this.say(b, 'p2', t > 2.1, 'paso'); this.say(b, 'ancla', t > LOCK, 'ancla'); const w = smoothstep(GRIP - 0.35, GRIP + 0.1, t) * (1 - smoothstep(7.15, 7.5, t)); this.cf.pose(F_IN, t, O, g, this.rail(w)); this.wear(this.f, this.cf);
    }
    this.set(b, -1);
    // quien empuja la suelta cuando el de dentro ya tira de ella
    if (this.tf < PULL + 0.1) { this.tail(this.r, b, -1); } else if (this.tr < 0) { this.r.hands = null; if (this.go(this.r, b, dt, X, 4.15, 0) && this.tf > PULL + 0.6) this.tr = 0; }
    if (this.tr >= 0) {
      this.tr = Math.min(end(R_IN), this.tr + dt); const t = this.tr, w = (n: number) => smoothstep(SHUT[n] - 0.45, SHUT[n], t) * (1 - smoothstep(SHUT[n] + 0.9, SHUT[n] + 1.25, t)); this.say(b, 'p3', t > 0.7, 'paso'); this.say(b, 'p4', t > 2.1, 'paso'); this.say(b, 'c0', b.doors[0] < 0.03 && t > SHUT[0] + 0.5, 'portazo'); this.say(b, 'c1', b.doors[1] < 0.03 && t > SHUT[1] + 0.5, 'portazo');
      this.cr.pose(R_IN, t, O, g, (i, o) => { this.leaf(i, o, b.doors); return w(i); }); this.wear(this.r, this.cr);
    }
    this.seats(b, dt); return this.tr >= end(R_IN) && this.tf >= end(F_IN) && Math.max(...b.doors) < 0.03;
  }
}
const UPV = new THREE.Vector3(0, 1, 0);
