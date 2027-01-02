/**
 * Conducción de vehículos de carretera y de la pisapistas. Modelo de bicicleta con adherencia limitada según el firme, tracción 4x4,
 * reparto de peso y cuatro ruedas que siguen el terreno con muelle y amortiguador: la caja cabecea al frenar y se inclina en curva.
 */
import { clamp, damp, lerp, smoothstep, wrapAngle } from '../core/math';
import type { World } from '../world/ground';
import type { Dim } from '../world/van';
import { Vec, type Obstacle } from './physics';

export interface Tune { /** kg */ mass: number; /** kW en rueda */ power: number; /** m/s */ top: number; /** giro máximo de rueda */ lock: number; /** blandura de la suspensión: frecuencia en Hz */ hz: number; /** altura del centro de masas */ cg: number; /** orugas: gira parado */ tracks?: boolean }
export const TUNES: Record<string, Tune> = {
  ambulancia: { mass: 3400, power: 105, top: 21, lock: 0.60, hz: 1.35, cg: 1.05 }, logistica: { mass: 3100, power: 100, top: 20, lock: 0.60, hz: 1.35, cg: 1.0 }, personal: { mass: 3200, power: 100, top: 20, lock: 0.60, hz: 1.35, cg: 1.0 },
  mando: { mass: 2250, power: 120, top: 25, lock: 0.62, hz: 1.6, cg: 0.82 }, mantenimiento: { mass: 2150, power: 105, top: 23, lock: 0.60, hz: 1.55, cg: 0.80 }, pisapistas: { mass: 8800, power: 300, top: 6.2, lock: 1, hz: 2.2, cg: 1.0, tracks: true },
};
export class Car {
  /** centro del vehículo, a ras de suelo */ pos = new Vec(); vel = new Vec(); normal = new Vec(0, 1, 0); heading = 0; speed = 0; /** ángulo de las ruedas */ steer = 0; gas = 0; brake = 0; yawRate = 0; latAcc = 0; accel = 0; impact = 0; slip = 0; groom = 1; tuck = 0; mode = 'ski' as const;
  /** caja: altura sobre la media de las ruedas, cabeceo y balanceo, con sus velocidades */ y = 0; pitch = 0; roll = 0; private vy = 0; private vp = 0; private vr = 0; readonly travel: [number, number, number, number] = [0, 0, 0, 0]; reverse = false; wheel = 0; private hold = 0;
  constructor(private w: World, private near: (x: number, z: number) => Obstacle[] | undefined, readonly d: Dim, readonly t: Tune) {}
  get course() { return this.speed < 0 ? this.heading : this.heading; }
  private h(f: number, r: number) { const s = Math.sin(this.heading), c = -Math.cos(this.heading); return this.w.height(this.pos.x + s * f - c * r, this.pos.z + c * f + s * r, this.pos.y + 0.3); }
  place(x: number, z: number, h: number) { this.pos.set(x, this.w.height(x, z), z); this.vel.set(0, 0, 0); this.heading = h; this.speed = this.steer = this.gas = this.brake = this.yawRate = this.latAcc = this.accel = this.vy = this.vp = this.vr = 0; this.reverse = false; const q = this.plane(); this.y = q.y; this.pitch = q.p; this.roll = q.r; this.settle(q); }
  /** plano que pasa por los cuatro apoyos */
  private plane() { const d = this.d, a = this.h(-d.front, d.track), b = this.h(-d.front, -d.track), c = this.h(-d.rear, d.track), e = this.h(-d.rear, -d.track), L = d.rear - d.front, f = (a + b) / 2, k = (c + e) / 2; return { a, b, c, e, y: k + (f - k) * (d.rear / L), p: Math.atan((f - k) / L), r: Math.atan((a + c - b - e) / (4 * d.track)) }; }
  private settle(q: ReturnType<Car['plane']>) { const d = this.d, at = (f: number, r: number) => this.y + Math.sin(this.pitch) * f + Math.sin(this.roll) * r; this.travel[0] = clamp(q.a - at(-d.front, d.track), -0.13, 0.12); this.travel[1] = clamp(q.b - at(-d.front, -d.track), -0.13, 0.12); this.travel[2] = clamp(q.c - at(-d.rear, d.track), -0.13, 0.12); this.travel[3] = clamp(q.e - at(-d.rear, -d.track), -0.13, 0.12); }

  /** `steer` −1..1 a la derecha positivo; freno con el coche parado: marcha atrás. Devuelve la fuerza del golpe. */
  step(dt: number, c: { steer: number; brake: number; gas: number }) {
    const T = this.t, d = this.d, { pos, vel } = this, L = d.rear - d.front; this.impact = damp(this.impact, 0, 5, dt); this.groom = this.w.groomAt(pos.x, pos.z); this.w.normal(pos.x, pos.z, this.normal, 1.4);
    const sn = Math.sin(this.heading), cs = -Math.cos(this.heading); let vf = vel.x * sn + vel.z * cs, vs = vel.x * -cs + vel.z * sn; const was = vf, v0 = Math.abs(vf), n = this.normal;
    // mandos: el volante tarda en girar y a velocidad gira menos
    const lock = T.tracks ? 1 : T.lock * lerp(1, 0.22, smoothstep(3, 20, v0)); this.steer = damp(this.steer, clamp(c.steer, -1, 1) * lock, T.tracks ? 4 : 5.5, dt); this.gas = damp(this.gas, c.gas, 5, dt); this.brake = damp(this.brake, c.brake, 10, dt);
    this.hold = c.brake > 0.5 && c.gas < 0.08 && vf < 0.3 ? this.hold + dt : vf < -0.05 && c.brake > 0.5 ? 9 : 0; this.reverse = this.hold > 0.35;
    // adherencia: calzada pisada, nieve honda o hielo; las cadenas de la pisapistas agarran siempre
    const ice = this.groom * smoothstep(0.42, 0.66, 0), mu = (T.tracks ? 0.95 : lerp(0.34, 0.52, this.groom)) - ice * 0.2, g = 9.81, grip = mu * g * n.y, up = -(n.x * sn + n.z * cs) / Math.max(n.y, 0.3), drag = lerp(T.tracks ? 0.5 : 1.7, T.tracks ? 0.35 : 0.28, this.groom);
    const force = this.reverse ? 0 : this.gas * Math.min(T.power * 1000 / Math.max(3, v0) / T.mass, grip * 0.92) * (1 - smoothstep(T.top * 0.9, T.top * 1.04, vf)); vf += force * dt; if (this.reverse) vf = Math.max(-3.4, vf - 2.4 * dt * (vf > -3.4 ? 1 : 0));
    const slope = g * up * n.y; if (c.gas < 0.05 && c.brake < 0.05 && v0 < 0.5 && Math.abs(slope) < grip) vf = damp(vf, 0, 6, dt); /* punto muerto con freno de mano */ else vf -= slope * dt;
    const stop = ((this.reverse ? 0 : this.brake * Math.min(8.5, grip * 1.05)) + drag * (1 - this.gas * 0.7) + 0.0016 * vf * vf + (c.gas < 0.05 ? (T.tracks && !this.reverse ? 4.5 : 0.5) : 0)) * dt; vf = Math.abs(vf) < stop && !this.reverse && c.gas < 0.05 ? 0 : vf - Math.sign(vf) * Math.min(Math.abs(vf), stop);
    // giro: el que piden las ruedas, recortado por el agarre; lo que sobra es deriva
    let want: number; if (T.tracks) want = this.steer * 0.62 * (0.35 + 0.65 * Math.min(1, v0 / 2 + this.gas)); else { want = vf * Math.tan(this.steer) / L; const max = grip / Math.max(1.5, v0); this.slip = damp(this.slip, Math.max(0, Math.abs(want) / max - 1), 6, dt); want = clamp(want, -max, max); }
    this.yawRate = damp(this.yawRate, want, T.tracks ? 5 : 7, dt); this.heading = wrapAngle(this.heading + this.yawRate * dt); vs += -this.yawRate * vf * dt * clamp(this.slip, 0, 1) * 0.6; vs = damp(vs, 0, lerp(3.2, 6.5, this.groom) * (1 - 0.5 * clamp(this.slip, 0, 1)), dt);
    const gx = Math.sin(this.heading), gz = -Math.cos(this.heading); vel.set(gx * vf - gz * vs, 0, gz * vf + gx * vs); pos.x += vel.x * dt; pos.z += vel.z * dt;
    // choques: tres círculos a lo largo; un golpe en una punta hace girar el coche
    let hit = (this.w.nets?.block(this, pos, d.hw, vel) ?? 0) * 0.7; const R = Math.min(d.hw, 1.0) + 0.04, half = d.hw > 1.5 ? [-1, 1] : [0]; for (const f of [-d.z0 - R, (-d.z0 - d.z1) / 2, -d.z1 + R]) for (const e of half) { const ox = gx * f - gz * e * (d.hw - R), oz = gz * f + gx * e * (d.hw - R), q = { x: pos.x + ox, y: pos.y, z: pos.z + oz }, x0 = q.x, z0 = q.z; hit = Math.max(hit, this.w.push(q, R, vel));
      for (const o of this.near(q.x, q.z) ?? []) { const dx = q.x - o.x, dz = q.z - o.z, r = o.r + R, D = Math.hypot(dx, dz) || 1e-3; if (D >= r) continue; q.x = o.x + (dx / D) * r; q.z = o.z + (dz / D) * r; const vn = (vel.x * dx + vel.z * dz) / D; if (vn < 0) { vel.x -= vn * 1.12 * dx / D; vel.z -= vn * 1.12 * dz / D; hit = Math.max(hit, -vn); } }
      const mx = q.x - x0, mz = q.z - z0; if (mx || mz) { pos.x += mx; pos.z += mz; const side = mx * -gz + mz * gx; this.heading = wrapAngle(this.heading + clamp(side * f / (f * f + 2.5) * 0.9, -0.05, 0.05)); } }
    if (hit > 0.8) this.impact = Math.max(this.impact, Math.min(1, hit / 8)); vf = vel.x * gx + vel.z * gz; this.speed = vf; this.wheel += vf * dt / d.R; this.accel = damp(this.accel, clamp((vf - was) / dt, -12, 8), 12, dt); this.latAcc = damp(this.latAcc, vf * this.yawRate, 8, dt); this.body(dt); pos.y = this.y; return hit;
  }
  /** Suspensión: la caja sigue a las ruedas con muelles; también la usa quien va por una ruta. */
  body(dt: number) {
    const q = this.plane(), T = this.t, w = 6.283 * T.hz, z = 0.42, k = w * w, c = 2 * z * w, squat = clamp(this.accel * T.cg / (this.d.rear - this.d.front) / k * 3.1, -0.055, 0.045), lean = clamp(this.latAcc * T.cg / this.d.track / k * 2.1, -0.075, 0.075), n = Math.max(1, Math.ceil(dt * 90)), h = dt / n;
    for (let i = 0; i < n; i++) { this.vy += ((q.y - this.y) * k - this.vy * c) * h; this.y += this.vy * h; this.vp += ((q.p + squat - this.pitch) * k - this.vp * c) * h; this.pitch += this.vp * h; this.vr += ((q.r + lean - this.roll) * k - this.vr * c) * h; this.roll += this.vr * h; }
    const gap = clamp(this.y - q.y, -0.10, 0.10); if (gap !== this.y - q.y) { this.y = q.y + gap; this.vy *= 0.3; } this.settle(q);
  }
  get lean() { return clamp(this.latAcc / 9.81, -0.3, 0.3); }
}
