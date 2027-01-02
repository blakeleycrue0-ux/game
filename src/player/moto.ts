/** Moto de nieve: tracción en la oruga, deriva en nieve y vuelco evitado; atasca en árboles. */
import { clamp, clamp01, damp, lerp, smoothstep, wrapAngle } from '../core/math';
import type { Feel } from '../game/career';
import { Vec, type Obstacle } from './physics';
import type { World } from '../world/ground';

export class Moto {
  pos = new Vec(); vel = new Vec(); normal = new Vec(0, 1, 0);
  heading = 0; steer = 0; brake = 0; tuck = 0; yawRate = 0; latAcc = 0; impact = 0; gas = 0; groom = 1; load = 0;
  mode = 'ski' as 'ski' | 'fall' | 'air' | 'down' | 'getup';
  private n = new Vec(0, 1, 0); /** carácter de la moto elegida */ feel: Feel = {};
  constructor(private w: World, private near: (x: number, z: number) => Obstacle[] | undefined) {}
  get speed() { return this.vel.len(); }
  get course() { return Math.atan2(this.vel.x, -this.vel.z); }
  place(x: number, z: number, h: number) { this.pos.set(x, this.w.height(x, z), z); this.vel.set(0, 0, 0); this.heading = h; this.w.normal(x, z, this.normal, 1.2); this.gas = this.steer = this.yawRate = 0; }

  step(dt: number, c: { steer: number; brake: number; gas: number }) {
    this.steer = damp(this.steer, c.steer, 7, dt); this.brake = damp(this.brake, c.brake, 9, dt); this.gas = damp(this.gas, c.gas, 4, dt);
    this.impact = damp(this.impact, 0, 5, dt);
    this.groom = this.w.groomAt(this.pos.x, this.pos.z);
    const { pos, vel, n } = this;
    this.w.normal(pos.x, pos.z, n, 1.2);
    this.normal.set(damp(this.normal.x, n.x, 11, dt), damp(this.normal.y, n.y, 11, dt), damp(this.normal.z, n.z, 11, dt)).normalize();
    const fx = Math.sin(this.heading), fz = -Math.cos(this.heading), sx = -fz, sz = fx;
    let vf = vel.x * fx + vel.z * fz, vs = vel.x * sx + vel.z * sz;
    const { turn = 1, pull = 1, top = 1, tow = 1, powder: wide = 1 } = this.feel, load = this.load * tow, powder = (1 - this.groom) / wide, up = -(n.x * fx + n.z * fz) / Math.max(n.y, 0.3); // >0 cuesta arriba
    const vmax = lerp(17, 12, powder) * top - 2.5 * load;
    // tracción con curva de potencia; la pendiente resta, pero sube rampas esquiables
    vf += this.gas * (8.2 * pull - 1.0 * load) * (1 - smoothstep(vmax * 0.55, vmax * 1.05, vf)) * dt;
    vf -= 9.81 * up * n.y * (this.gas > 0.2 ? 0.62 : 0.8) * dt;
    const back = this.brake > 0.5 && this.gas < 0.08 && vf < 0.4; // marcha atrás: freno a fondo estando parada
    vf -= Math.sign(vf) * Math.min(Math.abs(vf), ((1.0 + powder * 0.9) * (1 - this.gas * 0.6) + (back ? 0 : this.brake * 9) + 0.006 * vf * vf) * dt);
    // parada: la oruga engranada no rueda sola
    if (!back && this.gas < 0.05 && Math.abs(vf) < 0.7) vf = damp(vf, 0, 8, dt);
    if (back) vf = Math.max(-2.2, vf - 6 * dt);
    const w = this.steer * lerp(1.25, 0.95, smoothstep(2, 14, Math.abs(vf))) * smoothstep(0.1, 2.2, Math.abs(vf)) * Math.sign(vf || 1) * (1 - 0.2 * load) * turn;
    this.yawRate = damp(this.yawRate, w, 8, dt);
    this.heading = wrapAngle(this.heading + this.yawRate * dt);
    vs = damp(vs, 0, lerp(6.5, 4.2, powder), dt);
    this.latAcc = damp(this.latAcc, vf * this.yawRate, 8, dt);
    const gx = Math.sin(this.heading), gz = -Math.cos(this.heading);
    vel.set(gx * vf - gz * vs, 0, gz * vf + gx * vs);
    pos.x += vel.x * dt; pos.z += vel.z * dt;
    let hit = (this.w.nets?.block(this, pos, 0.95, vel) ?? 0) * 0.6;
    for (const o of [1, -1]) { // morro y cola
      const q = { x: pos.x + gx * o * 0.75, y: pos.y, z: pos.z + gz * o * 0.75 }, x0 = q.x, z0 = q.z;
      hit = Math.max(hit, this.w.push(q, 0.55, vel));
      for (const t of this.near(q.x, q.z) ?? []) {
        const dx = q.x - t.x, dz = q.z - t.z, R = t.r + 0.5, d = Math.hypot(dx, dz) || 1e-3;
        if (d >= R) continue;
        q.x = t.x + (dx / d) * R; q.z = t.z + (dz / d) * R;
        const vn = (vel.x * dx + vel.z * dz) / d;
        if (vn < 0) { vel.x -= vn * 1.15 * dx / d; vel.z -= vn * 1.15 * dz / d; hit = Math.max(hit, -vn); }
      }
      pos.x += q.x - x0; pos.z += q.z - z0;
    }
    if (hit > 1) this.impact = Math.max(this.impact, clamp01(hit / 7));
    pos.y = damp(pos.y, this.w.height(pos.x, pos.z), 26, dt);
    return hit;
  }
  /** Inclinación visual del conductor en curva. */
  get lean() { return clamp(this.latAcc / 9.81, -0.6, 0.6); }
}
