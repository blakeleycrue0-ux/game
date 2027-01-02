/** Gente: compañeros, accidentados y la base común de los visitantes. */
import * as THREE from 'three';
import { clamp, wrapAngle } from '../core/math';
import { Figure, RESCUE, type Outfit } from '../player/figure';
import { Rig, type Act } from '../player/rig';
import type { Body } from '../player/climb';
import type { World } from '../world/ground';
import { guard, inside, out, type Zone } from './safety';

const wear = (jacket: number, second: number, pants: number, helmet: number, stripe = 0xd8d5cc, ski = 0x20242a): Outfit => ({ ...RESCUE, jacket, second, pants, helmet, stripe, ski, rescue: false, bag: false });
export const CREW: Outfit = { ...RESCUE, bag: false };
export const CLOTHES = [wear(0x1f4f7a, 0x16263a, 0x23262b, 0x22262b), wear(0xc08a1e, 0x2a2d31, 0x2b3038, 0xe4e1d8), wear(0x3d6b4f, 0x1d2a24, 0x4a4238, 0x2a2d31), wear(0x6d2f52, 0x2a2430, 0x1f2227, 0xe4e1d8), wear(0xd6d2c6, 0x5a6169, 0x1f2a3c, 0x1f2a3c), wear(0x2a2d33, 0x8c3a1e, 0x34383d, 0x8c3a1e)];

/** Ropa de calle y de esquí: se combinan para que nadie vaya igual. */
const JACKET = [0x1f4f7a, 0xc08a1e, 0x3d6b4f, 0x6d2f52, 0xd6d2c6, 0x2a2d33, 0x9c3b22, 0x2f7f86, 0x7a7f86, 0x8a5a2b, 0x4a4f7d, 0xb8562e, 0x5b7a2c, 0x1b2f4a, 0xa98a9c], SECOND = [0x16263a, 0x2a2d31, 0x1d2a24, 0x5a6169, 0x8c3a1e, 0xd6d2c6, 0x34383d], PANTS = [0x23262b, 0x2b3038, 0x4a4238, 0x1f2a3c, 0x34383d, 0x565046, 0x6b6e70, 0x3a2b2b], HELMET = [0x22262b, 0xe4e1d8, 0x2a2d31, 0x1f2a3c, 0x8c3a1e, 0x6f767c, 0x35566b], SKI = [0x20242a, 0x8c2f22, 0x1f4f86, 0xc9a23a, 0x3a5a48, 0xd0cdc4];
export const clothes = (i: number): Outfit => (i < CLOTHES.length ? CLOTHES[i] : wear(JACKET[(i * 4 + 1) % 15], SECOND[(i * 3) % 7], PANTS[(i * 5 + 2) % 8], HELMET[(i * 2 + 3) % 7], [0xd8d5cc, 0x23262b, 0xa8160e, 0x35566b][i % 4], SKI[i % 6]));
const SKIN = [0xffffff, 0xf2dfd2, 0xd9b49c, 0xffeadf, 0xa87456, 0xe8c4ac, 0x7d5138], HAIR = [0x2b1d14, 0x14100e, 0x5a3a20, 0x8f6a3c, 0x6b6762, 0x3b2416, 0xb9b4ab, 0x7a3418];
/** ropa de calle o de trabajo sin casco: gorro o pelo, piel, corte de la prenda y calzado distintos */
export const casual = (i: number, o: Partial<Outfit> = {}): Outfit => ({ ...wear(JACKET[(i * 7 + 2) % 15], SECOND[(i * 5 + 1) % 7], PANTS[(i * 3) % 8], JACKET[(i * 11 + 4) % 15], SECOND[(i * 2 + 1) % 7]), head: [1, 2, 3, 1, 3, 2][i % 6], hair: HAIR[(i * 3 + (i >> 3)) % 8], skin: SKIN[(i * 5) % 7], style: [1, 0, 3, 2, 1, 3, 0][i % 7], smooth: i % 6 === 2 || i % 6 === 4 || i % 5 === 3, bare: i % 3 === 0, boots: [0x2a211b, 0x1c1d1f, 0x4a3524, 0x3a3a3c][i % 4], ...o });
/** uniforme de la escuela: todos los monitores iguales, y peto de color para los alumnos */
export const TEACHER = wear(0xa8160e, 0xa8160e, 0x1b1d20, 0xe4e1d8, 0xa8160e, 0xa8160e), PUPIL = (i: number) => wear([0xd07a12, 0xc9a23a, 0xd07a12, 0xb8562e][i % 4], 0xe0b020, PANTS[i % 8], HELMET[(i * 3 + 1) % 7], 0xe0b020, SKI[(i + 2) % 6]), WORKER = wear(0xc8641a, 0x23262b, 0x2b3038, 0xe0b020, 0x23262b), OPERATOR = wear(0x23303d, 0xc8641a, 0x23262b, 0x22262b);

const FWD = new THREE.Vector3();
/** Decide si se dibuja y con qué detalle. */
export function show(fig: Figure, cam: THREE.Camera, far = 170) {
  const p = fig.root.position, dx = p.x - cam.position.x, dy = p.y - cam.position.y, dz = p.z - cam.position.z, d = Math.hypot(dx, dy, dz);
  cam.getWorldDirection(FWD);
  const v = d < far && (d < 3 || (dx * FWD.x + dy * FWD.y + dz * FWD.z) / d > 0.25);
  fig.root.visible = v;
  if (v) fig.setLod(d > 42 ? 2 : d > 7.5 ? 1 : 0);
  return v ? d : -1;
}

/** Cómo va arropado y sujeto quien viaja en camilla. */
export interface Cover { /** manta desplegada */ k: number; /** remetida */ tuck: number; /** correas abrochadas, 0..3 */ straps: number; on: 'trineo' | 'camilla' }
export class Person {
  /** quienes llevan manta y correas ahora mismo */ static readonly bedded = new Set<Person>(); wrap: Cover | null = null;
  /** Lo arropa; sin más datos, del todo. */
  cover(on: Cover['on'], k = 1, straps = 3, tuck = 1) { Person.bedded.add(this); if (this.wrap) this.wrap.on = on; else this.wrap = { k, straps, tuck, on }; return this.wrap; }
  readonly fig: Figure; readonly rig: Rig;
  pos = new THREE.Vector3(); heading = 0; speed = 0; act: Act = 'stand'; look = 0; tilt: THREE.Quaternion | null = null; /** agarres en mundo */ hands: [THREE.Vector3, THREE.Vector3] | null = null; /** agachado 0..1 */ low = 0; /** apoyos en un vehículo */ body: Body | null = null;
  /** estatura respecto al adulto de referencia */ size = 1; resize(k: number) { this.size = this.rig.size = k; this.fig.root.scale.setScalar(k); return this; }
  /** zonas en las que nadie de paso entra */ static zones: readonly Zone[] = []; /** respeta las zonas; los rescatistas no llevan esta marca */ civil = false; /** apartándose o esperando fuera */ wary = 0;
  on = true; /** sentado en la silla, con esquís o con tabla */ skis = true;
  /** segundos que lleva en la misma postura y a la vista */ still = 0; private posture: Act = 'stand'; private posed = false; private hold = 0; /** agachado a la vista: nunca de golpe */ private crouch = 0; /** lo que le falta a cada mano para llegar a un agarre nuevo */ private slip: [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(), new THREE.Vector3()]; private last: [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(), new THREE.Vector3()];
  constructor(scene: THREE.Object3D, private w: World, outfit: Outfit) { this.fig = new Figure(outfit); this.rig = new Rig(this.fig, w); this.rig.poles = false; scene.add(this.fig.root); this.fig.root.visible = false; }
  place(x: number, z: number, h: number, act: Act = 'stand', y?: number) { this.pos.set(x, this.w.height(x, z, y), z); this.heading = h; this.act = act; this.speed = 0; this.tilt = null; this.hands = null; this.low = 0; this.on = true; this.wrap = null; this.yaw = 0; this.posed = false; return this; }
  /** Gira sobre el sitio sin prisa, con pasos. */
  face(dt: number, h: number) { const a = wrapAngle(h - this.heading); this.yaw += (clamp(a * 3, -1.9, 1.9) - this.yaw) * Math.min(1, dt * 7); this.heading = wrapAngle(this.heading + this.yaw * dt); this.speed += (0 - this.speed) * Math.min(1, dt * 8); }
  private yaw = 0;
  /** Camina hacia un punto; true al llegar. Encara primero, arranca poco a poco y frena al final (`pass`: punto de paso, no frena). */
  go(dt: number, x: number, z: number, v = 1.5, pass = false) {
    if (this.civil && Person.zones.length) { const g = guard(Person.zones, this.pos.x, this.pos.z, x, z); if (g === 'espera') { const q = inside(Person.zones, this.pos.x, this.pos.z, 3); if (q) this.face(dt, Math.atan2((q.ax + q.bx) / 2 - this.pos.x, -((q.az + q.bz) / 2 - this.pos.z))); this.wary = 0.5; return false; } if (g) { [x, z] = g; pass = true; } }
    const dx = x - this.pos.x, dz = z - this.pos.z, d = Math.hypot(dx, dz);
    if (d < (pass ? 0.45 : 0.12)) { if (!pass) this.speed = 0; return true; }
    const off = wrapAngle(Math.atan2(dx, -dz) - this.heading);
    this.yaw += (clamp(off * 4.5, -3.2, 3.2) - this.yaw) * Math.min(1, dt * 9); this.heading = wrapAngle(this.heading + this.yaw * dt);
    const want = v * clamp(Math.cos(off), 0, 1) * (pass ? 1 : Math.min(1, 0.22 + d * 1.1));
    this.speed += clamp(want - this.speed, -3.4 * dt, 1.9 * dt);
    // el avance sigue a la mirada; muy cerca va derecho al punto para no orbitarlo
    const k = clamp(1.4 - d, 0, 1), s = Math.min(d, this.speed * dt), fx = Math.sin(this.heading) * (1 - k) + (dx / d) * k, fz = -Math.cos(this.heading) * (1 - k) + (dz / d) * k;
    this.pos.x += fx * s; this.pos.z += fz * s; this.pos.y = this.w.height(this.pos.x, this.pos.z, this.pos.y);
    return false;
  }
  /** Si está dentro de una zona, sale deprisa por el lado más corto y luego se queda mirando. Devuelve true mientras se ocupa de ello. */
  clearOff(dt: number) {
    if (!this.civil) return false; this.wary = Math.max(0, this.wary - dt); const Z = Person.zones, q = Z.length ? inside(Z, this.pos.x, this.pos.z, this.wary > 0 ? 0.7 : 0) : null; if (!q) return false; this.wary = 1.2;
    let ex = 0, ez = 0; for (const o of Z) { const e = out(o, this.pos.x, this.pos.z), k = Math.max(0, o.r + 1 - e.d); ex += e.x * k; ez += e.z * k; } const e = out(q, this.pos.x, this.pos.z), l = Math.hypot(ex, ez); if (l < 0.05) { ex = e.x; ez = e.z; } else { ex /= l; ez /= l; }
    if (e.d > q.r + 0.55) { this.face(dt, Math.atan2(-e.x, e.z)); return true; } const c = this.civil; this.civil = false; this.act = 'stand'; this.go(dt, this.pos.x + ex * 3, this.pos.z + ez * 3, q.why === 'vehículo' ? 2.7 : 2.1, true); this.civil = c; this.w.push(this.pos, 0.3); this.pos.y = this.w.height(this.pos.x, this.pos.z, this.pos.y); return true;
  }
  /** Últimos centímetros hasta el sitio exacto, para que al agarrar algo no haya un salto; true al quedar clavado. */
  settle(dt: number, x: number, z: number) { const dx = x - this.pos.x, dz = z - this.pos.z, d = Math.hypot(dx, dz), k = Math.min(1, 0.4 * dt / Math.max(1e-6, d)); this.pos.x += dx * k; this.pos.z += dz * k; this.pos.y = this.w.height(this.pos.x, this.pos.z, this.pos.y); return d < 0.006; }
  update(dt: number, cam: THREE.Camera, eye?: { x: number; z: number }) {
    if (!this.on) { this.fig.root.visible = false; return; }
    this.fig.root.position.copy(this.pos); this.rig.poles = false;
    const d = show(this.fig, cam);
    if (d < 0 || (d > 60 && this.posed)) return;
    let look = this.look;
    if (eye && this.act !== 'lie') { const a = wrapAngle(Math.atan2(eye.x - this.pos.x, -(eye.z - this.pos.z)) - this.heading), r = Math.hypot(eye.x - this.pos.x, eye.z - this.pos.z); look = r < 7 && Math.abs(a) < 1.9 ? clamp(a, -1.0, 1.0) : 0; }
    this.look += (look - this.look) * Math.min(1, dt * 4);
    // las manos van al agarre y lo sueltan poco a poco
    if (!this.posed) { this.crouch = this.low; this.slip[0].set(0, 0, 0); this.slip[1].set(0, 0, 0); } this.crouch += clamp(this.low - this.crouch, -2.1 * dt, 2.1 * dt);
    if (this.hands) { for (const i of [0, 1]) { const a = this.last[i], b = this.hands[i], s = this.slip[i]; if (this.hold < 0.06) s.set(0, 0, 0); else if (a.distanceTo(b) - s.length() > 0.12 && this.posed) s.copy(a).sub(b); const l = s.length(); s.multiplyScalar(l > 1e-4 ? Math.max(0, 1 - 2.6 * dt / l) : 0); a.copy(b).add(s); } this.hold = this.posed ? Math.min(1, this.hold + dt / 0.45) : 1; } else this.hold = Math.max(0, this.hold - dt / 0.45);
    const k = this.hold * this.hold * (3 - 2 * this.hold);
    this.rig.walk(this.posed ? dt : 1, { pos: this.pos, heading: this.heading, speed: this.speed, act: this.act, look: this.look, tilt: this.tilt, hands: k > 0 && this.act !== 'climb' ? this.last : null, hold: k, low: this.crouch, body: this.body, skis: this.skis });
    this.posed = true; this.still = this.act === this.posture ? this.still + dt : 0; this.posture = this.act;
  }
}
