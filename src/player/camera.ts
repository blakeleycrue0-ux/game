import * as THREE from 'three';
import { clamp, damp, lerp, smoothstep, Spring, wrapAngle } from '../core/math';
import type { HeightField } from '../world/terrain';
import type { SkierPhysics } from './physics';

/** Cámara de persecución: sigue la trayectoria (no los esquís), anticipa la curva y no hereda baches. */
export class ChaseCamera {
  readonly cam = new THREE.PerspectiveCamera(60, 1, 0.12, 15000);
  private yaw = 0;
  private focus = new THREE.Vector3();
  private roll = new Spring(0, 0.9, 1);
  private fov = 58;
  private dist = 5;
  private pitchH = 2;
  private slope = 0;
  private shake = 0;
  private follow = 11;
  /** separación añadida, p. ej. con la camilla enganchada */
  extra = 0;
  private n = new THREE.Vector3();

  constructor(private field: HeightField) {}

  snap(p: SkierPhysics) {
    this.yaw = p.heading;
    this.focus.set(p.pos.x, p.pos.y + 1.1, p.pos.z);
    this.roll.set(0);
    this.fov = 58; this.dist = 3.1 + this.extra; this.pitchH = 1.1; this.shake = 0;
    this.slope = 0;
    this.update(1, p);
  }

  update(dt: number, p: SkierPhysics) {
    const v = p.speed, c = this.cam;
    // rumbo: mezcla de velocidad real y esquís; en frenada manda la marcha
    const target = v > 2.5 ? p.course + wrapAngle(p.heading - p.course) * 0.35 * (1 - p.brake) : p.heading;
    const k = p.mode === 'fall' || p.mode === 'getup' ? 0.8 : lerp(1.6, 3.5, smoothstep(1, 12, v));
    this.yaw += wrapAngle(target + clamp(p.yawRate, -1, 1) * 0.10 - this.yaw) * (1 - Math.exp(-k * dt));
    // seguimiento: pegado en horizontal, amortiguado en vertical
    this.focus.x = damp(this.focus.x, p.pos.x, 16, dt);
    this.focus.z = damp(this.focus.z, p.pos.z, 16, dt);
    this.follow = damp(this.follow, p.mode === 'air' ? 6 : 11, 5, dt);
    this.focus.y = damp(this.focus.y, p.pos.y + 1.02, this.follow, dt);
    const sx = Math.sin(this.yaw), sz = -Math.cos(this.yaw);
    // inclinación media del terreno por delante: baja la mirada en las palas
    const look = 7 + v * 0.7;
    const gA = this.field.height(p.pos.x + sx * look, p.pos.z + sz * look);
    this.slope = damp(this.slope, clamp((gA - p.pos.y) / look, -0.6, 0.2), 2.4, dt);
    const fast = smoothstep(4, 26, v);
    this.dist = damp(this.dist, lerp(3.05, 3.75, fast) + this.extra + (p.mode === 'fall' ? 0.7 : 0), 2.2, dt);
    this.pitchH = damp(this.pitchH, lerp(0.95, 0.80, fast) + this.extra * 0.28 - this.slope * 1.7 * 1.0 - p.tuck * 0.18, 2.2, dt);
    const portrait = clamp(1 / c.aspect - 0.8, 0, 1.4);
    const d = this.dist * (1 + portrait * 0.06);
    const pos = c.position.set(this.focus.x - sx * d, this.focus.y + this.pitchH - this.slope * d * 0.55, this.focus.z - sz * d);
    const ground = this.field.height(pos.x, pos.z) + 0.75;
    if (pos.y < ground) pos.y = ground;
    // temblor leve por velocidad e impacto; nunca rotacional fuerte
    this.shake = damp(this.shake, 0, 7, dt) + p.impact * dt * 1.6;
    const t = performance.now() * 0.001, a = 0.006 * smoothstep(17, 30, v) + this.shake * 0.05;
    pos.x += Math.sin(t * 31) * a; pos.y += Math.sin(t * 37 + 1) * a;
    const ahead = 5.5 + v * 0.22;
    this.n.set(this.focus.x + sx * ahead, this.focus.y + 0.28 + this.slope * ahead * 0.92, this.focus.z + sz * ahead);
    c.up.set(0, 1, 0);
    c.lookAt(this.n);
    c.rotateZ(-this.roll.step(clamp(p.latAcc / 9.81, -1.2, 1.2) * 0.045, dt));
    this.fov = damp(this.fov, lerp(54, 68, smoothstep(6, 29, v)), 1.8, dt);
    // en vertical se abre el campo para no perder los lados de la pista
    const f = c.aspect < 1 ? 2 * Math.atan(Math.tan((this.fov * Math.PI) / 360) * lerp(1, 1.24, clamp((1 - c.aspect) / 0.55, 0, 1))) * 57.2958 : this.fov;
    if (Math.abs(c.fov - f) > 0.01) { c.fov = f; c.updateProjectionMatrix(); }
    c.updateMatrixWorld();
  }
}
