/** Conducción de la ambulancia: sigue la carretera del valle por el eje trasero, frena en las curvas y se detiene junto al puesto médico. */
import * as THREE from 'three';
import { clamp, damp, wrapAngle, smoothstep } from '../core/math';
import type { Spray, Tracks } from '../player/snowfx';
import { G } from '../shaders';
import type { World } from '../world/ground';
import { ROAD_IN, ROAD_OUT } from '../world/layout';
import { VAN, type Van } from '../world/van';
import { CREW, Person } from './people';
import { Car, TUNES } from '../player/car';
import type { Obstacle } from '../player/physics';
import { seatIn, type Drive } from './fleet';

type State = 'fuera' | 'llega' | 'parada' | 'sale';
export class Route {
  private l: number[] = [0]; readonly len: number;
  constructor(private p: [number, number][]) { for (let i = 1; i < p.length; i++) this.l.push(this.l[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); this.len = this.l[p.length - 1]; }
  at(s: number): [number, number] { s = clamp(s, 0, this.len - 1e-3); let a = 0, b = this.l.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (this.l[m] <= s) a = m; else b = m; } const t = (s - this.l[a]) / Math.max(1e-6, this.l[b] - this.l[a]), p = this.p; return [p[a][0] + (p[b][0] - p[a][0]) * t, p[a][1] + (p[b][1] - p[a][1]) * t]; }
  yaw(s: number, d = 1.6) { const a = this.at(Math.max(0, s - d)), b = this.at(Math.min(this.len - 1e-3, s + d)); return Math.atan2(b[0] - a[0], -(b[1] - a[1])); }
  /** curvatura con signo: positiva hacia la derecha */
  bend(s: number) { s = Math.min(s, this.len - 4.4); return wrapAngle(this.yaw(s + 2.4) - this.yaw(s - 2.4)) / 4.8; }
}
/** la ambulancia circula por su derecha en el tramo de doble sentido */
const lane = (p: readonly (readonly [number, number])[], e: number) => p.map(([x, z]): [number, number] => [x, z + e * smoothstep(38, 66, x)]), IN = new Route(lane(ROAD_IN, 1.6)), OUT = new Route(lane(ROAD_OUT, -1.6));

export class Ambulance {
  state: State = 'fuera'; readonly pos = new THREE.Vector3(); heading = 0; speed = 0;
  /** cambia al pararse o arrancar: la sombra fija se rehace */ stamp = 0;
  /** 0..1 pedido para cada puerta trasera, derecha e izquierda */ readonly want: [number, number] = [0, 0]; /** alguien trabaja o viaja en la parte de atrás */ care = false;
  /** gente delante: frena y espera a que se aparten */ people: () => { x: number; z: number; r?: number }[] = () => []; /** segundos detenida por alguien */ held = 0;
  readonly driver: Person;
  private s = 0; private pitch = 0; private roll = 0; private y = 0; private dive = 0; private hands: [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(), new THREE.Vector3()]; private eye = new THREE.Vector3(); private q = new THREE.Quaternion(); private up = new THREE.Vector3(0, 1, 0); private hush = 0; private swing: [number, number] = [0, 0];
  /** la lleva el jugador */ mine = false; /** prestada para un traslado: aparcada donde se haya dejado, sin ruta */ loan = false; readonly drive: Drive;
  constructor(scene: THREE.Object3D, private w: World, readonly van: Van, near: (x: number, z: number) => Obstacle[] | undefined) { this.drive = { id: 'ambulancia', name: 'Ambulancia', van, car: new Car(w, near, van.dim, TUNES.ambulancia) }; this.driver = new Person(scene, w, CREW); this.driver.on = false; van.root.visible = false; }
  save() { return { state: this.state, s: this.s, speed: this.speed, care: this.care, hush: this.hush, loan: this.loan ? [this.pos.x, this.pos.z, this.heading] : undefined }; }
  /** Queda a disposición del jugador donde esté aparcada. */
  hand(at?: number[]) { this.state = 'parada'; this.speed = 0; this.loan = true; this.van.root.visible = true; this.driver.on = false; const c = this.drive.car; c.place(at?.[0] ?? this.pos.x, at?.[1] ?? this.pos.z, at?.[2] ?? this.heading); this.pos.x = c.pos.x; this.pos.z = c.pos.z; this.heading = c.heading; this.y = this.w.height(this.pos.x, this.pos.z); this.stamp++; }
  take() { this.mine = true; this.stamp++; } release() { this.mine = false; const c = this.drive.car; c.speed = 0; c.vel.set(0, 0, 0); this.stamp++; }
  /** Coloca la ambulancia en su punto de la carretera o parada en la recogida. */
  restore(s: { state: State; s: number; speed: number; hush?: number; loan?: number[] }) {
    this.mine = this.loan = false; if (s.state === 'fuera') { this.reset(); return; } this.van.root.visible = this.driver.on = true; this.state = s.state; this.s = s.state === 'parada' ? IN.len : s.s; this.speed = s.speed; this.hush = s.hush ?? 0; this.track(s.state === 'sale' ? OUT : IN); this.y = this.w.height(this.pos.x, this.pos.z); this.stamp++; this.want[0] = this.want[1] = 0; this.van.doors[0] = this.van.doors[1] = 0; if (s.loan) this.hand(s.loan);
  }
  get here() { return this.state !== 'fuera'; }
  get parked() { return this.state === 'parada'; }
  /** metros que faltan hasta el punto de recogida */
  get left() { return this.state === 'llega' ? IN.len - this.s : this.parked ? 0 : -1; }
  /** umbral trasero y dirección de salida */
  get rear() { const s = Math.sin(this.heading), c = -Math.cos(this.heading); return { x: this.pos.x - s * VAN.sill, z: this.pos.z - c * VAN.sill, dx: -s, dz: -c }; }
  /** bitonal: en carretera, nunca al llegar ni con gente alrededor */
  get horn() { return this.state === 'llega' ? this.left > 48 : this.state === 'sale' && this.care && this.s > 26; }
  call() { if (this.state === 'fuera') { this.s = 0; this.speed = 6; this.state = 'llega'; this.van.root.visible = true; this.driver.on = true; this.track(IN); this.y = this.pos.y = this.w.height(this.pos.x, this.pos.z); } }
  depart() { if (this.parked) { this.want[0] = this.want[1] = 0; this.s = 0; this.state = 'sale'; this.hush = 1.6; this.stamp++; } }
  reset() { this.mine = this.loan = false; this.state = 'fuera'; this.speed = 0; this.want[0] = this.want[1] = 0; this.swing = [0, 0]; this.care = false; this.van.root.visible = false; this.van.doors[0] = this.van.doors[1] = 0; this.driver.on = false; this.stamp++; }
  private track(r: Route) { const [x, z] = r.at(this.s); this.heading = r.yaw(this.s); this.pos.x = x + Math.sin(this.heading) * VAN.rear; this.pos.z = z - Math.cos(this.heading) * VAN.rear; }

  advance(dt: number, tracks: Tracks) {
    const v = this.van; for (const i of [0, 1] as const) { /* la hoja arranca y frena: pesa */ const x = this.want[i] - v.doors[i], w = Math.sign(x) * Math.min(1.05, Math.sqrt(3.2 * Math.abs(x))); this.swing[i] += clamp(w - this.swing[i], -2.6 * dt, 2.6 * dt); if (Math.abs(x) < 0.004 && Math.abs(this.swing[i]) < 0.15) { v.doors[i] = this.want[i]; this.swing[i] = 0; } else v.doors[i] = clamp(v.doors[i] + this.swing[i] * dt, 0, 1); } v.cab = this.parked ? 1 : this.care ? 0.55 : 0;
    if (!this.here) return;
    if (this.loan) { // la física manda: caja, ruedas y dirección salen del coche
      const c = this.drive.car; if (!this.mine) c.body(dt); this.pos.x = c.pos.x; this.pos.z = c.pos.z; this.heading = c.heading; this.speed = Math.abs(c.speed); this.y = c.y; this.pos.y = c.y - v.dim.sit; v.steer = this.mine ? c.steer : damp(v.steer, 0, 2, dt); v.roll = c.wheel; v.brake = damp(v.brake, this.mine && c.brake > 0.15 && !c.reverse ? 1 : 0, 9, dt); v.head = this.mine ? 1 : 0; if (!this.mine) { v.blue = 0; seatIn(this.drive, this.driver, this.hands, this.q, this.up); } v.cab = this.care ? 0.55 : 0; v.turn = this.mine && Math.abs(v.steer) > 0.3 && this.speed < 6 ? Math.sign(v.steer) : 0;
      if (this.speed > 0.4) { const s = Math.sin(this.heading), k = -Math.cos(this.heading); for (const e of [-1, 1]) tracks.trail('van' + e, this.pos.x - s * VAN.rear - k * VAN.track * e, this.pos.z - k * VAN.rear + s * VAN.track * e, s, k, 0.11, 0.35, 0.6); } return;
    }
    let want = 0; const r = this.state === 'llega' ? IN : OUT, v0 = this.speed;
    if (this.state !== 'parada') {
      const rest = this.state === 'llega' ? this.left : 1e9; want = 12.5;
      for (let k = 0; k <= 22; k += 2) want = Math.min(want, Math.sqrt(2.1 / Math.max(1e-3, Math.abs(r.bend(this.s + k))) + 2 * 1.5 * k)); // frena antes de la curva
      want = Math.min(want, Math.sqrt(2 * 1.25 * Math.max(0, rest)) + (rest > 0.05 ? 0.12 : 0)); if (this.hush > 0) { if (Math.max(...v.doors) < 0.03) this.hush -= dt; want = 0; }
      let gap = 1e9; { const s = Math.sin(this.heading), c = -Math.cos(this.heading), far = 7 + this.speed * 2.6; for (const q of this.people()) { const dx = q.x - this.pos.x, dz = q.z - this.pos.z, f = dx * s + dz * c; if (f < 1 || f > far + 3) continue; /* por la trazada, no en línea recta */ const e = r.at(Math.min(r.len - 0.01, this.s + f + VAN.rear)); if (Math.hypot(q.x - e[0], q.z - e[1]) < 1.75 + (q.r ?? 0) * 0.6) gap = Math.min(gap, f - 3.4 - (q.r ?? 0)); } } const stop = Math.sqrt(2 * 2.8 * Math.max(0, gap - 1.6)); this.held = stop < 0.6 ? this.held + dt : 0; want = Math.min(want, stop);
      this.speed = Math.max(0, this.speed + clamp(want - this.speed, (stop < this.speed ? -6 : -3.2) * dt, 1.5 * dt)); this.s += this.speed * dt; this.track(r);
      v.steer = damp(v.steer, Math.atan(r.bend(this.s) * 4.25), 5, dt); v.roll += this.speed * dt / VAN.wheel;
      if (this.state === 'llega' && rest < 0.06) { this.state = 'parada'; this.speed = 0; this.stamp++; }
      if (this.state === 'sale' && this.s >= OUT.len - 2.5) { this.reset(); return; }
      const s = Math.sin(this.heading), c = -Math.cos(this.heading); if (this.speed > 0.4) for (const e of [-1, 1]) tracks.trail('van' + e, this.pos.x - s * VAN.rear - c * VAN.track * e, this.pos.z - c * VAN.rear + s * VAN.track * e, s, c, 0.11, 0.35, 0.6);
    } else v.steer = damp(v.steer, 0, 1, dt);
    const acc = (this.speed - v0) / Math.max(dt, 1e-3); v.brake = damp(v.brake, acc < -0.25 || (this.parked && this.want[0] < 0.5) ? 1 : 0, 9, dt); v.blue = this.state === 'sale' && this.hush > 0 ? 0.6 : 1; v.head = 1;
    // cuatro ruedas sobre el terreno, con la carrocería cabeceando al frenar
    const s = Math.sin(this.heading), c = -Math.cos(this.heading), h = (f: number, e: number) => this.w.height(this.pos.x + s * f - c * e, this.pos.z + c * f + s * e), fr = (h(-VAN.front, 0.85) + h(-VAN.front, -0.85)) / 2, bk = (h(-VAN.rear, 0.85) + h(-VAN.rear, -0.85)) / 2, L = VAN.rear - VAN.front;
    const k = (x: number, t: number, w: number) => damp(x, t, w, dt); this.dive = k(this.dive, clamp(acc * 0.006, -0.02, 0.015), 4);
    this.pitch = k(this.pitch, Math.atan((fr - bk) / L), 9); this.roll = k(this.roll, Math.atan((h(0, 0.85) - h(0, -0.85)) / 1.7) * 0.9 - clamp(this.speed ** 2 * r.bend(this.s) * 0.006, -0.03, 0.03), 5);
    this.y = k(this.y, bk + (fr - bk) * (VAN.rear / L), 14); this.pos.y = this.y - VAN.sit;
    const root = v.root; root.position.copy(this.pos); root.rotation.set(this.pitch + this.dive, -this.heading, -this.roll, 'YXZ'); root.updateMatrixWorld();
    v.caster.position.copy(root.position); v.caster.quaternion.copy(root.quaternion);
    const d = this.driver; d.pos.set(-0.446, 0.42, -0.86).applyMatrix4(root.matrixWorld); d.heading = this.heading; d.act = 'sit'; d.tilt = this.q.copy(root.quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(this.up, this.heading));
    const a = v.steer * 1.6; for (const i of [0, 1]) { const t = (i ? 0.35 : Math.PI - 0.35) - a; this.hands[i].set(-0.446 + Math.cos(t) * 0.19, 1.50 + Math.sin(t) * 0.17, -2.16 + Math.sin(t) * 0.06).applyMatrix4(root.matrixWorld); } d.hands = this.hands;
  }
  /** Cápsulas de choque; va después del helicóptero, que vacía la lista. */
  solid() {
    if (!this.here || this.mine) return; const s = Math.sin(this.heading), c = -Math.cos(this.heading), p = this.pos;
    for (const e of [-0.45, 0.45]) this.w.capsules.push({ x0: p.x + s * 2.9 - c * e, z0: p.z + c * 2.9 + s * e, x1: p.x - s * 2.9 - c * e, z1: p.z - c * 2.9 + s * e, r: 0.60, y0: p.y, y1: p.y + 2.7 });
  }
  update(dt: number, cam: THREE.Camera, spray: Spray) {
    this.eye.setFromMatrixPosition(cam.matrixWorld); this.van.sync(dt, this.eye); this.driver.update(dt, cam);
    if (this.here && this.speed > 3 && this.pos.distanceTo(this.eye) < 90 && Math.random() < dt * this.speed * 3) { const s = Math.sin(this.heading), c = -Math.cos(this.heading), e = Math.random() < 0.5 ? -0.85 : 0.85, x = this.pos.x - s * 2.1 - c * e, z = this.pos.z - c * 2.1 + s * e; spray.puff(x, this.w.height(x, z) + 0.08, z, s * this.speed * 0.3 + (Math.random() - 0.5), 0.5 + Math.random() * 0.8, c * this.speed * 0.3 + (Math.random() - 0.5), 0.10 + Math.random() * 0.16, 0.6, 0.35); }
    void G;
  }
}
