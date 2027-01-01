/** Gente: compañeros, accidentados y la base común de los visitantes. */
import * as THREE from 'three';
import { clamp, wrapAngle } from '../core/math';
import { Figure, RESCUE, type Outfit } from '../player/figure';
import { Rig, type Act } from '../player/rig';
import type { Body } from '../player/climb';
import type { World } from '../world/ground';

const wear = (jacket: number, second: number, pants: number, helmet: number, stripe = 0xd8d5cc, ski = 0x20242a): Outfit => ({ ...RESCUE, jacket, second, pants, helmet, stripe, ski, rescue: false, bag: false });
export const CREW: Outfit = { ...RESCUE, bag: false };
export const CLOTHES = [wear(0x1f4f7a, 0x16263a, 0x23262b, 0x22262b), wear(0xc08a1e, 0x2a2d31, 0x2b3038, 0xe4e1d8), wear(0x3d6b4f, 0x1d2a24, 0x4a4238, 0x2a2d31), wear(0x6d2f52, 0x2a2430, 0x1f2227, 0xe4e1d8), wear(0xd6d2c6, 0x5a6169, 0x1f2a3c, 0x1f2a3c), wear(0x2a2d33, 0x8c3a1e, 0x34383d, 0x8c3a1e)];

const FWD = new THREE.Vector3();
/** Decide si se dibuja y con qué detalle. */
export function show(fig: Figure, cam: THREE.Camera, far = 170) {
  const p = fig.root.position, dx = p.x - cam.position.x, dy = p.y - cam.position.y, dz = p.z - cam.position.z, d = Math.hypot(dx, dy, dz);
  cam.getWorldDirection(FWD);
  const v = d < far && (d < 3 || (dx * FWD.x + dy * FWD.y + dz * FWD.z) / d > 0.25);
  fig.root.visible = v;
  if (v) fig.setLod(d > 7.5);
  return v ? d : -1;
}

export class Person {
  readonly fig: Figure; readonly rig: Rig;
  pos = new THREE.Vector3(); heading = 0; speed = 0; act: Act = 'stand'; look = 0; tilt: THREE.Quaternion | null = null; /** agarres en mundo */ hands: [THREE.Vector3, THREE.Vector3] | null = null; /** agachado 0..1 */ low = 0; /** apoyos en un vehículo */ body: Body | null = null;
  on = true;
  private posed = false; private hold = 0; private last: [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(), new THREE.Vector3()];
  constructor(scene: THREE.Object3D, private w: World, outfit: Outfit) { this.fig = new Figure(outfit); this.rig = new Rig(this.fig, w); this.rig.poles = false; scene.add(this.fig.root); this.fig.root.visible = false; }
  place(x: number, z: number, h: number, act: Act = 'stand') { this.pos.set(x, this.w.height(x, z), z); this.heading = h; this.act = act; this.speed = 0; this.tilt = null; this.hands = null; this.low = 0; this.on = true; this.yaw = 0; this.posed = false; return this; }
  /** Gira sobre el sitio sin prisa, con pasos. */
  face(dt: number, h: number) { const a = wrapAngle(h - this.heading); this.yaw += (clamp(a * 3, -1.9, 1.9) - this.yaw) * Math.min(1, dt * 7); this.heading = wrapAngle(this.heading + this.yaw * dt); this.speed += (0 - this.speed) * Math.min(1, dt * 8); }
  private yaw = 0;
  /** Camina hacia un punto; true al llegar. Encara primero, arranca poco a poco y frena al final (`pass`: punto de paso, no frena). */
  go(dt: number, x: number, z: number, v = 1.5, pass = false) {
    const dx = x - this.pos.x, dz = z - this.pos.z, d = Math.hypot(dx, dz);
    if (d < (pass ? 0.45 : 0.12)) { if (!pass) this.speed = 0; return true; }
    const off = wrapAngle(Math.atan2(dx, -dz) - this.heading);
    this.yaw += (clamp(off * 4.5, -3.2, 3.2) - this.yaw) * Math.min(1, dt * 9); this.heading = wrapAngle(this.heading + this.yaw * dt);
    const want = v * clamp(Math.cos(off), 0, 1) * (pass ? 1 : Math.min(1, 0.22 + d * 1.1));
    this.speed += clamp(want - this.speed, -3.4 * dt, 1.9 * dt);
    // el avance sigue a la mirada; muy cerca va derecho al punto para no orbitarlo
    const k = clamp(1.4 - d, 0, 1), s = Math.min(d, this.speed * dt), fx = Math.sin(this.heading) * (1 - k) + (dx / d) * k, fz = -Math.cos(this.heading) * (1 - k) + (dz / d) * k;
    this.pos.x += fx * s; this.pos.z += fz * s; this.pos.y = this.w.height(this.pos.x, this.pos.z);
    return false;
  }
  /** Últimos centímetros hasta el sitio exacto, para que al agarrar algo no haya un salto; true al quedar clavado. */
  settle(dt: number, x: number, z: number) { const dx = x - this.pos.x, dz = z - this.pos.z, d = Math.hypot(dx, dz), k = Math.min(1, 0.4 * dt / Math.max(1e-6, d)); this.pos.x += dx * k; this.pos.z += dz * k; this.pos.y = this.w.height(this.pos.x, this.pos.z); return d < 0.006; }
  update(dt: number, cam: THREE.Camera, eye?: { x: number; z: number }) {
    if (!this.on) { this.fig.root.visible = false; return; }
    this.fig.root.position.copy(this.pos); this.rig.poles = false;
    const d = show(this.fig, cam);
    if (d < 0 || (d > 60 && this.posed)) return;
    let look = this.look;
    if (eye && this.act !== 'lie') { const a = wrapAngle(Math.atan2(eye.x - this.pos.x, -(eye.z - this.pos.z)) - this.heading), r = Math.hypot(eye.x - this.pos.x, eye.z - this.pos.z); look = r < 7 && Math.abs(a) < 1.9 ? clamp(a, -1.0, 1.0) : 0; }
    this.look += (look - this.look) * Math.min(1, dt * 4);
    // las manos van al agarre y lo sueltan poco a poco
    if (this.hands) { this.last[0].copy(this.hands[0]); this.last[1].copy(this.hands[1]); this.hold = this.posed ? Math.min(1, this.hold + dt / 0.45) : 1; } else this.hold = Math.max(0, this.hold - dt / 0.45);
    const k = this.hold * this.hold * (3 - 2 * this.hold);
    this.rig.walk(this.posed ? dt : 1, { pos: this.pos, heading: this.heading, speed: this.speed, act: this.act, look: this.look, tilt: this.tilt, hands: k > 0 && this.act !== 'climb' ? this.last : null, hold: k, low: this.low, body: this.body });
    this.posed = true;
  }
}
