/** Ascensor del edificio central: cabina que sube de verdad, puertas que estorban mientras están cerradas y piso que lleva a quien está encima. */
import * as THREE from 'three';
import { clamp, smoothstep } from '../core/math';
import { Builder, M, type Aabb } from '../world/build';
import type { Lift } from '../world/center';
import type { World } from '../world/ground';

export const PLANTAS = ['Planta baja: taller, enfermería y almacén', 'Primera: central, comedor y vestuarios', 'Segunda: dormitorios y descanso'];
export class Elevator {
  at = 0; to = 0; y: number; v = 0; open = 0; private wait = 0; private cab: THREE.Mesh; private leaves: { l: THREE.Mesh; r: THREE.Mesh; box: Aabb; y: number }[]; private inner: [THREE.Mesh, THREE.Mesh]; private side: [number, number]; /** avisos al jugador y sonido */ onSound = (_k: 'puerta' | 'para') => {}; private mine = -1;
  constructor(scene: THREE.Object3D, w: World, readonly L: Lift, mat: THREE.Material) {
    const h = L.house, inn = (b: Builder) => { const g = b.geometry(), a = g.getAttribute('aC') as THREE.BufferAttribute; for (let k = 0; k < a.count; k++) a.setW(k, a.getW(k) + 32); return g; }, b = new Builder(), X = 0.93, Z = 0.90;
    b.box(-X, -0.06, -Z, X, 0, Z, M.rubber, 0x2a2d30); b.quad([-X, 2.35, -Z], [X, 2.35, -Z], [X, 2.35, Z], [-X, 2.35, Z], M.paint, 0xb9bcc0); b.box(-0.5, 2.325, -0.5, 0.5, 2.35, 0.5, M.light, 0xb0a894);
    b.box(-X, 0, -Z, X, 2.35, -Z + 0.03, M.metal, 0x8d9399); for (const s of [-1, 1]) { b.box(Math.min(s * X, s * (X - 0.03)), 0, -Z, Math.max(s * X, s * (X - 0.03)), 2.35, Z, M.metal, 0x8d9399); b.tube([s * (X - 0.08), 0.95, -Z + 0.15], [s * (X - 0.08), 0.95, Z - 0.35], 0.018, M.metal, 0xc6cbd0, 8); b.box(Math.min(s * 0.53, s * X), 0, Z - 0.05, Math.max(s * 0.53, s * X), 2.35, Z, M.metal, 0x8d9399); } b.tube([-X + 0.1, 0.95, -Z + 0.08], [X - 0.1, 0.95, -Z + 0.08], 0.018, M.metal, 0xc6cbd0, 8); b.quad([-0.6, 1.1, -Z + 0.035], [0.6, 1.1, -Z + 0.035], [0.6, 2.1, -Z + 0.035], [-0.6, 2.1, -Z + 0.035], M.gloss, 0xaab4ba);
    b.box(0.62, 0.95, Z - 0.065, 0.80, 1.45, Z - 0.05, M.paint, 0x2b3036); for (let i = 0; i < 3; i++) b.tube([0.71, 1.08 + i * 0.13, Z - 0.066], [0.71, 1.08 + i * 0.13, Z - 0.075], 0.032, M.light, 0x8f8468, 14); b.box(-0.53, 2.1, Z - 0.05, 0.53, 2.35, Z, M.metal, 0x8d9399);
    this.cab = new THREE.Mesh(inn(b), mat); this.cab.rotation.y = h.ry; this.cab.position.set(L.x, L.ys[0], L.z); scene.add(this.cab);
    const leaf = new Builder(); leaf.box(-0.265, 0, -0.02, 0.265, 2.1, 0.02, M.metal, 0xa4a9ae); leaf.box(-0.262, 0.02, 0.02, -0.25, 2.08, 0.022, M.rubber, 0x24272b); leaf.box(-0.262, 0.02, -0.022, -0.25, 2.08, -0.02, M.rubber, 0x24272b); const g = inn(leaf), mk = (z: number) => { const m = new THREE.Mesh(g, mat); m.rotation.y = h.ry; m.userData.z = z; scene.add(m); return m; }; this.side = [Math.cos(h.ry), -Math.sin(h.ry)];
    this.leaves = L.ys.map((y, i) => { const r = h.rect(0.04, -5.80, 1.10, -5.70), box: Aabb = { ...r, y0: y, y1: y + 2.1 } as Aabb; w.addSolids([box]); void i; return { l: mk(-5.68), r: mk(-5.68), box, y }; }); this.inner = [mk(-5.85), mk(-5.85)]; this.y = L.ys[0]; this.draw();
  }
  get moving() { return this.at !== this.to || Math.abs(this.v) > 0.001; }
  get floor() { return this.L.ys.reduce((b, y, i) => (Math.abs(y - this.y) < Math.abs(this.L.ys[b] - this.y) ? i : b), 0); }
  inside(p: { x: number; y: number; z: number }) { const f = this.L.floor; return p.x > f.x0 && p.x < f.x1 && p.z > f.z0 && p.z < f.z1 && Math.abs(p.y - this.y) < 0.9; }
  /** planta en cuya puerta está `p`, o −1 */
  door(p: { x: number; y: number; z: number }) { const [x, z] = this.L.house.w(0.57, -5.0); return Math.hypot(p.x - x, p.z - z) < 1.15 ? this.L.ys.findIndex((y) => Math.abs(y - p.y) < 0.6) : -1; }
  go(i: number) { this.to = i; this.wait = this.at === i ? 6 : 0.9; if (this.at === i && this.open < 0.5) this.onSound('puerta'); }
  call(i: number) { if (!this.moving || this.at === i) this.go(i); else this.mine = i; }
  update(dt: number, riders: { x: number; y: number; z: number }[]) {
    const L = this.L; this.wait = Math.max(0, this.wait - dt);
    if (this.at === this.to) { // parado: abre al llamarlo y se cierra solo si nadie estorba
      const f = L.ys[this.at], [dx, dz] = L.house.w(0.57, -5.75), busy = riders.some((p) => Math.abs(p.y - f) < 0.8 && Math.hypot(p.x - dx, p.z - dz) < 0.75), want = this.wait > 0 || (busy && this.open > 0.05) ? 1 : 0; this.slide(dt, want); if (this.mine >= 0 && this.open <= 0) { this.go(this.mine); this.mine = -1; } }
    else if (this.open > 0) { if (this.wait <= 0) this.slide(dt, riders.some((p) => { const [dx, dz] = L.house.w(0.57, -5.75); return Math.abs(p.y - L.ys[this.at]) < 0.8 && Math.hypot(p.x - dx, p.z - dz) < 0.42; }) ? 1 : 0); }
    else { const g = L.ys[this.to], d = g - this.y, w = Math.sign(d) * Math.min(1.35, Math.sqrt(2 * 0.7 * Math.abs(d)) + 0.02); this.v += clamp(w - this.v, -0.9 * dt, 0.9 * dt); const up = this.v * dt; if (Math.abs(up) >= Math.abs(d)) { this.y = g; this.v = 0; this.at = this.to; this.wait = 7; this.onSound('para'); } else this.y += up; }
    L.floor.y = this.y; for (const p of riders) if (this.inside(p) && this.moving) p.y = this.y; this.draw();
  }
  private slide(dt: number, want: number) { const o = this.open; this.open = clamp(this.open + Math.sign(want - this.open) * dt / 1.3, 0, 1); if (o !== this.open && ((o === 0 && want) || (o === 1 && !want))) this.onSound('puerta'); }
  private draw() {
    const h = this.L.house, k = smoothstep(0, 1, this.open); this.cab.position.y = this.y; const put = (m: THREE.Mesh, s: number, o: number, y: number, z: number) => { const [X, Z] = h.w(0.57 + s * (0.265 + 0.50 * o), z); m.position.set(X, y, Z); m.rotation.y = h.ry + (s < 0 ? Math.PI : 0); };
    this.leaves.forEach((q, i) => { const o = i === this.at && Math.abs(this.y - q.y) < 0.02 ? k : 0; put(q.l, -1, o, q.y, -5.69); put(q.r, 1, o, q.y, -5.69); (q.box as { y0: number }).y0 = o > 0.6 ? 1e6 : q.y; (q.box as { y1: number }).y1 = o > 0.6 ? 1e6 + 1 : q.y + 2.1; }); put(this.inner[0], -1, k, this.y, -5.82); put(this.inner[1], 1, k, this.y, -5.82); void this.side;
  }
  save() { return { y: this.y, at: this.at, to: this.to, open: this.open }; }
  restore(s?: { y: number; at: number; to: number; open: number }) { const n = this.L.ys.length, ok = (v: unknown) => typeof v === 'number' && v >= 0 && v < n; if (s && ok(s.at) && ok(s.to)) { this.at = this.to = s.to; this.y = this.L.ys[s.to]; this.open = 0; } else { this.at = this.to = 0; this.y = this.L.ys[0]; this.open = 0; } this.v = 0; this.wait = 0; this.L.floor.y = this.y; this.draw(); }
}
