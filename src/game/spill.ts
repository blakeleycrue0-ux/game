/**
 * Material suelto: esquís y bastones que saltan en una caída. Cada pieza conserva su sitio, cae, resbala hasta pararse y espera en la nieve
 * a que su dueño la recoja; en la mano se ve llevarla. Nada aparece ni desaparece.
 */
import * as THREE from 'three';
import { clamp, wrapAngle } from '../core/math';
import { piece, type Figure } from '../player/figure';
import type { SkierPhysics } from '../player/physics';
import type { World } from '../world/ground';

export type Part = 'skiL' | 'skiR' | 'poleL' | 'poleR';
const PARTS: Part[] = ['skiL', 'skiR', 'poleL', 'poleR'], ski = (p: Part) => p[0] === 's';
const UP = new THREE.Vector3(0, 1, 0), N = new THREE.Vector3(), F = new THREE.Vector3(), R = new THREE.Vector3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), XA = new THREE.Vector3(1, 0, 0);
export interface Bearer { pos: { x: number; y: number; z: number }; heading: number }
export class Item {
  p = new THREE.Vector3(); v = new THREE.Vector3(); yaw = 0; spin = 0; tilt = 0; tv = 0; /** parado en la nieve */ rest = false; held = false; t = 0;
  constructor(readonly part: Part, readonly mesh: THREE.Mesh) {}
  get name() { return ski(this.part) ? 'esquí' : 'bastón'; }
}
/** Lo que ha perdido una persona. */
export class Spill {
  readonly items: Item[] = [];
  constructor(private scene: THREE.Object3D, private w: World, private fig: Figure, private phys: SkierPhysics) {}
  get active() { return this.items.length > 0; }
  /** piezas que siguen en la nieve */ get loose() { return this.items.filter((i) => !i.held); }
  get skis() { return this.items.filter((i) => !i.held && ski(i.part)); }
  private add(part: Part) { const m = piece(this.fig, part); this.scene.add(m); const i = new Item(part, m); this.items.push(i); return i; }
  /** Salta lo que dice la física; lo que sigue puesto no se toca. */
  drop() {
    const q = this.phys, rnd = q.dice, c = q.course, s = Math.sin(q.heading), k = -Math.cos(q.heading); q.released = false;
    for (const part of PARTS) {
      const e = part.endsWith('L') ? -1 : 1, on = ski(part) ? q.lost[e < 0 ? 0 : 1] : q.lostPoles; if (!on || this.items.some((i) => i.part === part)) continue;
      const i = this.add(part), f = ski(part) ? 0.55 + rnd() * 0.4 : 0.35 + rnd() * 0.35, lat = (rnd() - 0.5) * 2.4 + e * 0.9;
      i.p.set(q.pos.x - k * e * (ski(part) ? 0.15 : 0.45), q.pos.y + (ski(part) ? 0.06 : 0.7), q.pos.z + s * e * (ski(part) ? 0.15 : 0.45));
      i.v.set(q.vel.x * f - Math.cos(c) * -lat, 1.2 + rnd() * 0.16 * Math.min(12, q.hard), q.vel.z * f + Math.sin(c) * lat); i.yaw = q.heading; i.spin = (rnd() - 0.5) * (ski(part) ? 7 : 10); i.tv = (rnd() - 0.5) * 5;
    }
  }
  /** Simula las piezas en movimiento. */
  step(dt: number) {
    const q = this.phys; if (q.mode === 'fall' || q.mode === 'down') for (const i of this.items) { // el cuerpo aparta lo que tendría debajo
      if (i.held || i.p.y > q.pos.y + 0.5) continue; const s = Math.sin(i.yaw), c = -Math.cos(i.yaw), dx = i.p.x - q.pos.x, dz = i.p.z - q.pos.z, along = clamp(-(dx * s + dz * c), -0.95, 0.95), nx = dx + s * along, nz = dz + c * along, d = Math.hypot(nx, nz), R = 0.5; if (d >= R) continue;
      const k = Math.min(R - d, 1.6 * dt), e = d > 0.02 ? 1 / d : 0; i.p.x += (e ? nx * e : -c) * k; i.p.z += (e ? nz * e : s) * k; i.p.y = Math.max(i.p.y, this.w.height(i.p.x, i.p.z)); if (i.rest) i.p.y = this.w.height(i.p.x, i.p.z);
    }
    for (const i of this.items) {
      if (i.held || i.rest) continue; i.t += dt; const g = this.w.height(i.p.x, i.p.z), { p, v } = i;
      v.y -= 9.81 * dt; p.addScaledVector(v, dt); i.yaw = wrapAngle(i.yaw + i.spin * dt); const gy = this.w.height(p.x, p.z);
      if (p.y > gy + 0.03) { i.tilt += i.tv * dt; }
      else { // en la nieve: roza, gira cada vez menos y se para; la talonera abierta y los frenos clavan antes que un esquí con peso
        p.y = gy; this.w.normal(p.x, p.z, N, 0.6); const vn = v.dot(N); if (vn < 0) v.addScaledVector(N, -vn * (vn < -2.5 ? 1.22 : 1)); i.tilt *= Math.exp(-14 * dt); i.tv *= Math.exp(-8 * dt); i.spin *= Math.exp(-3.4 * dt);
        const mu = ski(i.part) ? 0.82 : 0.78, sp = v.length(), dec = mu * 9.81 * N.y * dt; if (sp <= dec + 0.02) { v.set(0, 0, 0); if (Math.abs(i.tilt) < 0.03 && Math.abs(i.spin) < 0.4) { i.rest = true; i.tilt = 0; } } else v.multiplyScalar(1 - dec / sp);
      }
      const hit = this.w.push(p, 0.18, v, 0.2); this.w.nets?.block(i, p, 0.2, v); for (const o of this.phys.near(p.x, p.z) ?? []) { const dx = p.x - o.x, dz = p.z - o.z, D = Math.hypot(dx, dz) || 1e-3, L = o.r + 0.14; if (D < L && p.y < o.y + o.h) { p.x = o.x + (dx / D) * L; p.z = o.z + (dz / D) * L; const b = (v.x * dx + v.z * dz) / D; if (b < 0) { v.x -= (1.3 * b * dx) / D; v.z -= (1.3 * b * dz) / D; i.spin *= 0.5; } } }
      if (hit > 1) i.spin *= 0.5; if (p.y < g - 2) p.y = this.w.height(p.x, p.z); if (i.t > 14) { i.rest = true; i.tilt = 0; p.y = this.w.height(p.x, p.z); }
    }
  }
  /** Coloca las mallas: en la nieve siguiendo la ladera, o en la mano de quien las lleva. */
  draw(who: Bearer, seen = true, hands = true) {
    let n = 0; for (const i of this.items) {
      const m = i.mesh; m.visible = seen && (hands || !i.held);
      if (i.held) { const h = who.heading, s = Math.sin(h), c = -Math.cos(h), pole = !ski(i.part), r = (pole ? -0.40 : 0.38 + n * 0.035), f = pole ? 0.08 + n * 0.03 : 0.12; n++;
        m.position.set(who.pos.x + s * f - c * r, who.pos.y + (pole ? 1.02 : 0.86), who.pos.z + c * f + s * r); m.quaternion.setFromAxisAngle(UP, -h - (pole ? 0 : Math.PI / 2)); if (!pole) m.quaternion.multiply(Q.setFromAxisAngle(XA, Math.PI / 2 - 0.08)); continue; }
      m.position.copy(i.p); this.w.normal(i.p.x, i.p.z, N, 0.5); F.set(Math.sin(i.yaw), 0, -Math.cos(i.yaw)); F.addScaledVector(N, -F.dot(N)).normalize(); R.crossVectors(F, N);
      m.quaternion.setFromRotationMatrix(M.makeBasis(R, N, F.negate())).multiply(Q.setFromAxisAngle(XA, i.tilt)); if (!ski(i.part)) { m.position.addScaledVector(N, 0.035); m.quaternion.multiply(Q.setFromAxisAngle(XA, Math.PI / 2)); } else m.position.addScaledVector(N, 0.012 + 0.5 * Math.abs(Math.sin(i.tilt)) * 0.8);
    }
  }
  /** los esquís y bastones que no saltaron, a la mano: para ir a pie hay que quitárselos */
  carryRest() { for (const part of PARTS) if (!this.items.some((i) => i.part === part)) this.add(part).held = true; }
  nearest(x: number, z: number, only?: 'skis') { let b: Item | null = null, d0 = 1e9; for (const i of this.loose) { if (only && !ski(i.part)) continue; const d = Math.hypot(i.p.x - x, i.p.z - z); if (d < d0) { d0 = d; b = i; } } return b && { item: b, d: d0 }; }
  /** se queda en la nieve lo que no ha recogido; lo que llevaba en la mano se lo pone */ leave() { for (const i of this.items) if (i.held) this.scene.remove(i.mesh); this.items.splice(0, this.items.length, ...this.items.filter((i) => !i.held)); }
  clear() { for (const i of this.items) { this.scene.remove(i.mesh); } this.items.length = 0; }
  save() { return this.items.map((i) => ({ k: i.part, p: i.p.toArray(), v: i.v.toArray(), y: i.yaw, s: i.spin, r: i.rest, h: i.held })); }
  restore(a?: ReturnType<Spill['save']>) { this.clear(); for (const s of a ?? []) { if (!PARTS.includes(s.k)) continue; const i = this.add(s.k); i.p.fromArray(s.p); i.v.fromArray(s.v); i.yaw = s.y; i.spin = clamp(s.s, -9, 9); i.rest = s.r; i.held = s.h; if (i.rest) i.p.y = this.w.height(i.p.x, i.p.z); } }
}
