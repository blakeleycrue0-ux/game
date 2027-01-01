/**
 * Señal de accidente: los dos esquís del patrullero clavados en cruz ladera arriba. Salen de la espalda, se cruzan en las manos y se hincan en la nieve;
 * mientras están puestos, los visitantes frenan y abren la trazada. Al acabar se recogen y vuelven a la espalda.
 */
import * as THREE from 'three';
import { clamp01, damp, smoothstep, wrapAngle } from '../core/math';
import type { Sound } from '../core/audio';
import { piece, type Figure } from '../player/figure';
import type { Walk } from '../player/walker';
import type { World } from '../world/ground';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), seg = (a: number, b: number, t: number) => smoothstep(0, 1, clamp01((t - a) / (b - a)));
/** inclinación de cada esquí, altura del cruce y lo que entra en la nieve */ const TILT = 0.52, CROSS = 0.60, DEEP = 0.24, HALF = 0.85;
export const MARK = { /** hasta dónde se ve venir */ far: 42, /** semiancho que se deja libre */ wide: 7 };
export class Cross {
  on = false; x = 0; z = 0; h = 0; clip: { n: 'clava' | 'saca'; t: number } | null = null; private skis: THREE.Mesh[]; private hands: [THREE.Vector3, THREE.Vector3] = [V(), V()]; private hold = 0;
  constructor(scene: THREE.Object3D, private w: World, private fig: Figure, private walk: Walk, private sound: Sound) { this.skis = (['skiL', 'skiR'] as const).map((b) => { const m = piece(fig, b); m.visible = false; m.frustumCulled = false; scene.add(m); return m; }); }
  get busy() { return !!this.clip; } get owns() { return this.walk.hands === this.hands; } /** ya no están en la espalda */ get moving() { return !!this.clip && this.clip.t > 0; }
  /** el cuerpo mira hacia la ladera de arriba, de donde vienen los demás */
  plant() { const p = this.walk.pos, n = this.w.normal(p.x, p.z, V(), 2), up = Math.hypot(n.x, n.z) > 0.03 ? Math.atan2(-n.x, n.z) : 0; this.h = up; this.x = p.x + Math.sin(up) * 0.55; this.z = p.z - Math.cos(up) * 0.55; this.clip = { n: 'clava', t: 0 }; }
  pull() { if (this.on) this.clip = { n: 'saca', t: 0 }; }
  reset() { this.on = false; this.clip = null; for (const m of this.skis) m.visible = false; }
  /** avanza el gesto; devuelve lo que acaba de terminar */
  step(dt: number): 'clava' | 'saca' | null {
    const c = this.clip, w = this.walk; if (!c) return null; const was = c.t, spot = { x: this.x - Math.sin(this.h) * 0.55, z: this.z + Math.cos(this.h) * 0.55 }, d = wrapAngle(this.h - w.heading), dx = spot.x - w.pos.x, dz = spot.z - w.pos.z, L = Math.hypot(dx, dz);
    w.vel.set(0, 0, 0); if (was === 0 && (L > 0.04 || Math.abs(d) > 0.08) && (this.walkIn += dt) < 4) { w.heading = wrapAngle(w.heading + Math.sign(d) * Math.min(Math.abs(d), 3.4 * dt)); const s = Math.min(L, 1.1 * dt); if (L > 1e-3) { w.pos.x += dx / L * s; w.pos.z += dz / L * s; } w.speed = L > 0.04 ? 0.9 : 0; w.pos.y = damp(w.pos.y, this.w.height(w.pos.x, w.pos.z), 18, dt); return null; }
    this.walkIn = 0; w.speed = 0; c.t += dt / (c.n === 'clava' ? 3.0 : 2.4); const hit = (t: number) => was < t && c.t >= t; if (c.n === 'clava') { if (hit(0.12)) this.sound.prop('tela', 0.8); if (hit(0.72)) this.sound.prop('clava', 1); if (hit(0.84)) this.sound.prop('clava', 0.7); } else { if (hit(0.18)) this.sound.prop('nieve', 1); if (hit(0.8)) this.sound.prop('tela', 0.8); }
    if (c.t < 1) return null; this.clip = null; this.on = c.n === 'clava'; return c.n;
  }
  private walkIn = 0;
  private target(i: number, lift: number, o: { p: THREE.Vector3; q: THREE.Quaternion }) { // -z del esquí mira hacia arriba; la suela, hacia quien lo clava
    const F = V(Math.sin(this.h), 0, -Math.cos(this.h)), X = V(-F.z, 0, F.x), s = i ? 1 : -1, d = V().addScaledVector(X, s * Math.sin(TILT)).addScaledVector(UP, Math.cos(TILT)).normalize(), c = V(this.x, this.w.height(this.x, this.z) + CROSS + lift, this.z).addScaledVector(F, s * 0.03), low = (CROSS + DEEP) / Math.cos(TILT);
    o.p.copy(c).addScaledVector(d, HALF - low); const z = d.clone().negate(), y = F.clone().addScaledVector(z, -F.dot(z)).normalize(), x = V().crossVectors(y, z); o.q.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)); return o;
  }
  private back(i: number, o: { p: THREE.Vector3; q: THREE.Quaternion }) { const b = this.fig.bones.chest; o.q.copy(b.quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), Math.PI / 2)); o.p.set(i ? 0.055 : -0.055, 0.04, 0.245).applyQuaternion(b.quaternion).add(b.position).add(this.fig.root.position); return o; }
  /** manos y postura, antes de animar la figura */
  drive(dt: number) {
    const c = this.clip, w = this.walk; if (!c) { if (w.hands === this.hands) { this.hold = damp(this.hold, 0, 8, dt); w.hold = this.hold; if (this.hold < 0.02) w.hands = null; } return false; }
    const u = c.n === 'clava' ? c.t : 1 - c.t, grab = V(), F = V(Math.sin(w.heading), 0, -Math.cos(w.heading)), X = V(-F.z, 0, F.x); for (const i of [0, 1]) { const o = this.at(i, u), down = V(0, 0, -1).applyQuaternion(o.q); grab.copy(o.p).addScaledVector(down, 0.05 + 0.25 * seg(0.4, 0.6, u)); const s = grab.clone().sub(V(w.pos.x, w.pos.y, w.pos.z)).dot(X); this.hands[i].copy(grab).addScaledVector(X, (i ? 1 : -1) * 0.03 - 0 * s).addScaledVector(F, -0.09); }
    this.hold = damp(this.hold, c.t < 0.94 ? 1 : 0, 10, dt); w.hands = this.hands; w.hold = this.hold; w.act = 'stand'; w.low = 0.75 * seg(0.60, 0.82, u) * (c.n === 'clava' ? 1 - seg(0.88, 1, u) : 1); w.turn = w.bow = 0; return true;
  }
  /** espalda → delante del pecho, ya cruzados → hincados con dos empujones */
  private at(i: number, u: number) {
    const a = this.back(i, { p: V(), q: new THREE.Quaternion() }), hi = this.target(i, 0.62, { p: V(), q: new THREE.Quaternion() }), F = V(Math.sin(this.h), 0, -Math.cos(this.h)), X = V(-F.z, 0, F.x), k = seg(0.08, 0.50, u), push = 0.62 * (1 - seg(0.60, 0.74, u) * 0.72 - seg(0.78, 0.88, u) * 0.28), e = this.target(i, push, { p: V(), q: new THREE.Quaternion() });
    if (u >= 0.5) return e; const o = { p: a.p.clone().lerp(hi.p, k), q: a.q.clone().slerp(hi.q, k) }, arc = Math.sin(k * Math.PI); o.p.addScaledVector(X, (i ? 1 : -1) * 0.48 * arc).addScaledVector(UP, 0.20 * arc); return o;
  }
  draw() { const c = this.clip, v = this.on || (!!c && c.t > 0); for (const i of [0, 1]) { const m = this.skis[i]; m.visible = v; if (!v) continue; const o = c ? this.at(i, c.n === 'clava' ? c.t : 1 - c.t) : this.target(i, 0, { p: V(), q: new THREE.Quaternion() }); m.position.copy(o.p); m.quaternion.copy(o.q); } }
  casters() { return this.skis.filter((m) => m.visible); }
  save() { return this.on || this.clip?.n === 'saca' ? { x: this.x, z: this.z, h: this.h } : undefined; }
  restore(s?: { x: number; z: number; h: number }) { this.reset(); if (s) { Object.assign(this, { x: s.x, z: s.z, h: s.h }); this.on = true; } }
}
