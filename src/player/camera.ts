import * as THREE from 'three';
import { clamp, damp, lerp, smoothstep, Spring, wrapAngle } from '../core/math';
import type { World } from '../world/ground';

/** Lo que la cámara necesita saber de quien se mueve (esquiador o moto). */
export interface Follow { pos: { x: number; y: number; z: number }; heading: number; speed: number; course: number; yawRate: number; brake: number; tuck: number; impact: number; latAcc: number; mode: string }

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
  extra = 0; private sway = new Spring(0, 0.8, 1); private heave = new Spring(0, 1.5, 0.75);
  private n = new THREE.Vector3();
  /** giro libre con el dedo; al soltar en marcha vuelve sola detrás */
  off = 0; tilt = 0.16; private idle = 9;
  private head = new THREE.Vector3();

  /** Arrastre de cámara en píxeles. */
  drag(dx: number, dy: number, walking: boolean) { if (!dx && !dy) return; this.idle = 0; if (walking) this.yaw += dx * 0.0052; else this.off = clamp(this.off + dx * 0.0052, -3, 3); this.tilt = clamp(this.tilt + dy * 0.0042, -0.35, 1.05); }
  /** Vuelve detrás con suavidad. */
  center() { this.back = 0.7; this.idle = 9; }
  private back = 0;
  get heading() { return this.yaw; }
  snapWalk(w: { pos: { x: number; y: number; z: number }; heading: number }, yaw = w.heading) { this.yaw = yaw; this.tilt = 0.16; this.idle = 9; this.dist = 3; this.roll.set(0); this.focus.set(w.pos.x, w.pos.y + 1.45, w.pos.z); this.walk(1, { ...w, speed: 0 }, false); }

  /** 0..1: se aleja y mira hacia arriba (rescate de la telecabina) */
  up = 0; private lift = 0;

  /** A pie: órbita alrededor del patrullero, sin atravesar paredes ni terreno. */
  walk(dt: number, w: { pos: { x: number; y: number; z: number }; heading: number; speed: number }, inside: boolean, low = 0) {
    const c = this.cam;
    this.idle += dt;
    if (this.idle > 1.4 && w.speed > 0.5) {
      const d = wrapAngle(w.heading - this.yaw);
      if (Math.abs(d) < 2.5) this.yaw += d * (1 - Math.exp(-1.15 * dt)); // de cara a la cámara no gira: se podría andar en círculos
      this.tilt = damp(this.tilt, inside ? 0.18 : 0.15, 0.8, dt);
    }
    if (this.back > 0) { this.back -= dt; this.yaw += wrapAngle(w.heading - this.yaw) * (1 - Math.exp(-9 * dt)); this.tilt = damp(this.tilt, 0.16, 9, dt); }
    this.yaw = wrapAngle(this.yaw);
    this.focus.x = damp(this.focus.x, w.pos.x, 18, dt); this.focus.z = damp(this.focus.z, w.pos.z, 18, dt);
    this.focus.y = damp(this.focus.y, w.pos.y + (inside ? 1.5 : 1.42) - low * 0.65, 9, dt);
    const portrait = clamp(1 / c.aspect - 0.8, 0, 1.4), D = (inside ? 2.35 : 3.1) + portrait * 0.25 + low * 0.2 + (this.lift = damp(this.lift, this.up, 1.6, dt)) * 5;
    const fx = Math.sin(this.yaw), fz = -Math.cos(this.yaw), ct = Math.cos(this.tilt), side = 0.30 * (1 - Math.min(1, portrait));
    const h = this.head.set(this.focus.x - fz * side, this.focus.y, this.focus.z + fx * side);
    const pos = this.n.set(h.x - fx * ct * D, h.y + Math.sin(this.tilt) * D + 0.12, h.z - fz * ct * D);
    if (inside) pos.y = Math.min(pos.y, w.pos.y + 2.75);
    const free = Math.max(0.25, this.field.ray(h, pos, 0.16) - 0.03);
    this.dist = free < this.dist ? free : damp(this.dist > 1 ? 1 : this.dist, free, 4, dt);
    pos.lerpVectors(h, pos, this.dist);
    const ground = this.field.height(pos.x, pos.z, pos.y) + 0.3;
    if (pos.y < ground) pos.y = ground;
    c.position.copy(pos); c.up.set(0, 1, 0);
    c.lookAt(h.x + fx * 4, h.y - Math.sin(this.tilt) * 3.2 - 0.10 + this.lift * 3.4, h.z + fz * 4);
    const base = inside ? 66 : 58, f = c.aspect < 1 ? 2 * Math.atan(Math.tan((base * Math.PI) / 360) * 1.16) * 57.2958 : base;
    this.fov = damp(this.fov, base, 5, dt);
    if (Math.abs(c.fov - f) > 0.05) { c.fov = damp(c.fov, f, 6, dt); c.updateProjectionMatrix(); }
    c.updateMatrixWorld();
  }

  /** Sentado en la cabina: mirada libre desde los ojos; el rumbo acompaña a la cabina. */
  private cy = 0;
  snapCabin(yaw: number, face = yaw) { this.cy = yaw; this.yaw = face; this.tilt = 0.10; this.blend = 0; this.from.copy(this.cam.position); }
  private lq = new THREE.Quaternion(); private blend = 1; private from = new THREE.Vector3();
  /** Mira hacia un rumbo sin mover la cámara. */
  face(yaw: number) { this.yaw = this.cy = yaw; this.tilt = 0.10; this.blend = 1; }
  cabin(dt: number, x: number, y: number, z: number, yaw: number, lean?: THREE.Quaternion) {
    const c = this.cam; this.yaw = wrapAngle(this.yaw + wrapAngle(yaw - this.cy)); this.cy = yaw; this.blend = Math.min(1, this.blend + dt / 0.9);
    const k = smoothstep(0, 1, this.blend), t = clamp(this.tilt, -0.9, 0.9), fx = Math.sin(this.yaw), fz = -Math.cos(this.yaw); this.n.set(x, y, z); c.position.lerpVectors(this.from, this.n, k); c.up.set(0, 1, 0);
    c.lookAt(c.position.x + fx * Math.cos(t), c.position.y - Math.sin(t), c.position.z + fz * Math.cos(t));
    /* la cabina se inclina y los ojos van con ella */ if (lean) c.quaternion.premultiply(this.lq.setFromAxisAngle(c.up, yaw).premultiply(lean));
    const base = c.aspect < 1 ? 78 : 68; if (Math.abs(c.fov - base) > 0.05) { c.fov = damp(c.fov, base, 6, dt); c.updateProjectionMatrix(); } this.fov = base; c.updateMatrixWorld();
  }

  /** A bordo: órbita exterior amplia que sigue al helicóptero y anticipa hacia dónde va. */
  snapHeli(h: { pos: THREE.Vector3; heading: number }) { this.yaw = wrapAngle(h.heading + 0.75); this.tilt = 0.13; this.idle = 0; this.dist = 1; this.focus.copy(h.pos); this.focus.y += 1.9; this.roll.set(0); }
  heli(dt: number, h: { pos: THREE.Vector3; vel: THREE.Vector3; heading: number; speed: number; load: number; onGround: boolean }) {
    const c = this.cam, fast = smoothstep(4, 22, h.speed); this.idle += dt;
    if (this.idle > 2.2) { this.yaw += wrapAngle(h.heading + lerp(0.75, 0.42, fast) - this.yaw) * (1 - Math.exp(-(0.25 + 0.5 * fast) * dt)); this.tilt = damp(this.tilt, lerp(0.13, 0.20, fast), 0.6, dt); }
    if (this.back > 0) { this.back -= dt; this.yaw += wrapAngle(h.heading - this.yaw) * (1 - Math.exp(-7 * dt)); }
    this.yaw = wrapAngle(this.yaw);
    /* centro del conjunto, cola incluida */ const cx = h.pos.x - Math.sin(h.heading) * 1.5, cz = h.pos.z + Math.cos(h.heading) * 1.5; this.focus.x = damp(this.focus.x, cx, 9, dt); this.focus.z = damp(this.focus.z, cz, 9, dt); this.focus.y = damp(this.focus.y, h.pos.y + 1.9, 6, dt);
    const tall = clamp(1 / c.aspect - 0.8, 0, 1.4), D = 14.5 + fast * 3 + tall * 9, sx = Math.sin(this.yaw), sz = -Math.cos(this.yaw), ct = Math.cos(this.tilt);
    const pos = this.n.set(this.focus.x - sx * ct * D, this.focus.y + Math.sin(this.tilt) * D, this.focus.z - sz * ct * D), free = Math.max(0.35, this.field.ray(this.focus, pos, 0.4, false) - 0.03);
    this.dist = free < this.dist ? damp(this.dist, free, 10, dt) : damp(this.dist, free, 1.5, dt); pos.lerpVectors(this.focus, pos, this.dist);
    const g = this.field.height(clamp(pos.x, -380, 380), clamp(pos.z, -1370, 92)) + 1.1; if (pos.y < g) pos.y = g;
    c.position.copy(pos); c.up.set(0, 1, 0); c.lookAt(this.focus.x + sx * 2 * fast, this.focus.y - 0.2, this.focus.z + sz * 2 * fast);
    this.fov = damp(this.fov, 50 + 5 * fast, 3, dt); const f = c.aspect < 1 ? this.fov * 1.12 : this.fov; if (Math.abs(c.fov - f) > 0.05) { c.fov = f; c.updateProjectionMatrix(); }
    c.updateMatrixWorld();
  }

  constructor(private field: World) {}

  snap(p: Follow) {
    this.yaw = p.heading;
    this.focus.set(p.pos.x, p.pos.y + 1.1, p.pos.z);
    this.roll.set(0);
    this.off = 0; this.tilt = 0.16; this.back = 0; this.fov = 58; this.dist = 3.1 + this.extra; this.pitchH = 1.1; this.shake = 0;
    this.slope = 0;
    this.update(1, p);
  }

  update(dt: number, p: Follow) {
    const v = p.speed, c = this.cam;
    // rumbo: mezcla de velocidad real y esquís; en frenada manda la marcha
    const target = v > 2.5 ? p.course + wrapAngle(p.heading - p.course) * 0.35 * (1 - p.brake) : p.heading;
    const k = p.mode === 'fall' || p.mode === 'down' || p.mode === 'getup' ? 0.8 : lerp(1.6, 3.5, smoothstep(1, 12, v));
    this.yaw += wrapAngle(target + clamp(p.yawRate, -1, 1) * 0.10 - this.yaw) * (1 - Math.exp(-k * dt));
    this.idle += dt;
    if (this.back > 0) { this.back -= dt; this.off = damp(this.off, 0, 9, dt); this.tilt = damp(this.tilt, 0.16, 9, dt); }
    if (this.idle > 0.7) { this.off = damp(this.off, 0, 2.6, dt); this.tilt = damp(this.tilt, 0.16, 2.6, dt); }
    const pit = this.tilt - 0.16;
    // seguimiento: pegado en horizontal, amortiguado en vertical
    this.focus.x = damp(this.focus.x, p.pos.x, 16, dt);
    this.focus.z = damp(this.focus.z, p.pos.z, 16, dt);
    this.follow = damp(this.follow, p.mode === 'air' ? 6 : 11, 5, dt);
    this.focus.y = damp(this.focus.y, p.pos.y + 1.02, this.follow, dt);
    const yaw = this.yaw + this.off, sx = Math.sin(yaw), sz = -Math.cos(yaw);
    // inclinación media del terreno por delante: baja la mirada en las palas
    const look = 7 + v * 0.7;
    const gA = this.field.height(p.pos.x + sx * look, p.pos.z + sz * look);
    this.slope = damp(this.slope, clamp((gA - p.pos.y) / look, -0.6, 0.2), 2.4, dt);
    const fast = smoothstep(4, 26, v);
    this.dist = damp(this.dist, lerp(3.05, 3.75, fast) + this.extra + (p.mode === 'fall' || p.mode === 'down' ? 0.7 : 0), 2.2, dt);
    this.pitchH = damp(this.pitchH, lerp(0.95, 0.80, fast) + this.extra * 0.28 - this.slope * 1.7 * 1.0 - p.tuck * 0.18, 2.2, dt);
    const portrait = clamp(1 / c.aspect - 0.8, 0, 1.4);
    const d = this.dist * (1 + portrait * 0.06);
    const lat = this.sway.step(-clamp(p.latAcc / 9.81, -1.1, 1.1) * 0.42 * smoothstep(5, 14, v), dt), hv = this.heave.step((p.mode === 'air' ? -0.30 : 0) + p.impact * -0.32, dt);
    const pos = c.position.set(this.focus.x - sx * d - sz * lat, this.focus.y + this.pitchH + hv - this.slope * d * 0.55 + Math.sin(pit) * d, this.focus.z - sz * d + sx * lat);
    const ground = this.field.height(pos.x, pos.z) + 0.75;
    if (pos.y < ground) pos.y = ground;
    this.head.set(this.focus.x, this.focus.y + 0.3, this.focus.z);
    const free = this.field.ray(this.head, pos, 0.2);
    if (free < 1) pos.lerpVectors(this.head, pos, Math.max(0.2, free - 0.03));
    // temblor leve por velocidad e impacto; nunca rotacional fuerte
    this.shake = damp(this.shake, 0, 7, dt) + p.impact * dt * 1.6;
    const t = performance.now() * 0.001, a = 0.006 * smoothstep(17, 30, v) + this.shake * 0.05;
    pos.x += Math.sin(t * 31) * a; pos.y += Math.sin(t * 37 + 1) * a;
    const ahead = 5.5 + v * 0.22;
    this.n.set(this.focus.x + sx * ahead, this.focus.y + 0.28 + this.slope * ahead * 0.92 - Math.sin(pit) * ahead * 0.75, this.focus.z + sz * ahead);
    c.up.set(0, 1, 0);
    c.lookAt(this.n);
    c.rotateZ(-this.roll.step(clamp(p.latAcc / 9.81, -1.2, 1.2) * 0.045, dt));
    this.fov = damp(this.fov, lerp(54, 71, smoothstep(6, 29, v)), 1.8, dt);
    // en vertical se abre el campo para no perder los lados de la pista
    const f = c.aspect < 1 ? 2 * Math.atan(Math.tan((this.fov * Math.PI) / 360) * lerp(1, 1.24, clamp((1 - c.aspect) / 0.55, 0, 1))) * 57.2958 : this.fov;
    if (Math.abs(c.fov - f) > 0.01) { c.fov = f; c.updateProjectionMatrix(); }
    c.updateMatrixWorld();
  }
}
