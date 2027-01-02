/** Patrullero a pie: andar, correr, subir cuestas con esfuerzo y no atravesar nada. */
import { clamp, damp, lerp, smoothstep, wrapAngle } from '../core/math';
import { Vec, type Obstacle } from './physics';
import type { World } from '../world/ground';
import type { Act } from './rig';
import type { Vector3 } from 'three';

export class Walk {
  pos = new Vec(); vel = new Vec();
  heading = 0; speed = 0; yaw = 0; act: Act = 'stand'; look = 0; low = 0; private wind = 1; /** arrastra algo: va más despacio */ drag = 0; /** lo que agarran las manos */ hands: [Vector3, Vector3] | null = null; hold = 0; /** de rodillas: giro e inclinación del torso */ turn = 0; bow = 0;
  constructor(private w: World, private near: (x: number, z: number) => Obstacle[] | undefined) {}
  place(x: number, z: number, heading: number, y?: number) { this.pos.set(x, this.w.height(x, z, y), z); this.vel.set(0, 0, 0); this.heading = heading; this.speed = this.yaw = 0; this.act = 'stand'; }

  /** `mx,mz`: dirección deseada en mundo, módulo 0..1. */
  step(dt: number, mx: number, mz: number, run: boolean, sprint = false, low = false) {
    this.low = damp(this.low, low && this.act === 'stand' ? 1 : 0, 6, dt); // aguante: el esprint se agota y se recupera
    const fast = sprint && !low && this.wind > 0; this.wind = clamp(this.wind + (fast && this.speed > 3.2 ? -dt / 9 : dt / 6), this.wind <= 0 ? -0.25 : 0, 1); if (this.wind < 0) this.wind += dt / 6;
    const m = Math.min(1, Math.hypot(mx, mz)), free = this.act === 'stand' || this.act === 'radio';
    const powder = 1 - this.w.groomAt(this.pos.x, this.pos.z);
    let top = lerp(1.75, 3.6, run ? 1 : smoothstep(0.75, 1, m) * 0.5) * m; if (fast) top = 5.4 * m; top *= 1 - 0.62 * this.low;
    if (this.act === 'radio') top = Math.min(top, 1.6);
    if (!free) top = 0;
    if (this.drag) top = Math.min(top, 1.9) * (1 - this.drag);
    // cuesta arriba o en nieve honda cuesta
    const ux = m > 0.01 ? mx / m : 0, uz = m > 0.01 ? mz / m : 0;
    const g = (this.w.height(this.pos.x + ux * 0.5, this.pos.z + uz * 0.5, this.pos.y) - this.w.height(this.pos.x, this.pos.z, this.pos.y)) * 2;
    top *= (1 - 0.42 * powder) * clamp(1 - Math.max(0, g) * 1.1 - Math.max(0, -g - 0.3) * 0.5, 0.3, 1);
    // se gira con los pies: el cuerpo encara primero y avanza hacia donde mira; corriendo la vuelta es más abierta
    let off = 0;
    if (m > 0.05 && free) { off = wrapAngle(Math.atan2(ux, -uz) - this.heading); this.yaw = damp(this.yaw, clamp(off * 8, -1, 1) * Math.min(Math.abs(off) * 8, lerp(6.4, 4.4, smoothstep(1.5, 3.5, this.speed))), 16, dt); }
    else this.yaw = damp(this.yaw, 0, 14, dt);
    this.heading = wrapAngle(this.heading + this.yaw * dt);
    const face = m > 0.05 ? clamp(Math.cos(off), 0, 1) ** 1.5 : 0, now = this.speed, want = top * face;
    const go = now + clamp(want - now, -(5.2 + now) * dt, (3.4 + 1.4 * m) * dt); // arrancar y pararse cuesta un paso
    const hx = Math.sin(this.heading), hz = -Math.cos(this.heading);
    this.vel.x = damp(this.vel.x, hx * go, 20, dt); this.vel.z = damp(this.vel.z, hz * go, 20, dt);
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;
    this.w.push(this.pos, 0.30, this.vel); this.w.nets?.block(this, this.pos, 0.30, this.vel);
    for (const o of this.near(this.pos.x, this.pos.z) ?? []) {
      const dx = this.pos.x - o.x, dz = this.pos.z - o.z, R = o.r + 0.28, d = Math.hypot(dx, dz) || 1e-3;
      if (d < R) { this.pos.x = o.x + (dx / d) * R; this.pos.z = o.z + (dz / d) * R; }
    }
    this.pos.y = damp(this.pos.y, this.w.height(this.pos.x, this.pos.z, this.pos.y), 22, dt);
    this.speed = Math.hypot(this.vel.x, this.vel.z);
  }
}
