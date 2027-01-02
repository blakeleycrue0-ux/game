/** Objetos de los servicios: balizas de borde, tronco caído y restos de alud. Solo se dibujan mientras hacen falta. */
import * as THREE from 'three';
import { Builder, M } from './build';
import type { World } from './ground';

const rnd = (n: number) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
export class JobProps {
  readonly poles: THREE.Mesh[]; readonly trunk: THREE.Mesh; readonly slide: THREE.Mesh; readonly probe: THREE.Mesh; readonly lines: THREE.Mesh[]; private at = '';
  constructor(scene: THREE.Object3D, private w: World, mat: THREE.Material) {
    const add = (g: THREE.BufferGeometry) => { const m = new THREE.Mesh(g, mat); m.visible = false; scene.add(m); return m; };
    { const b = new Builder(); b.tube([0, -0.35, 0], [0, 1.9, 0], 0.028, M.paint, 0xe8e6df, 10); for (const y of [0.55, 1.15, 1.7]) b.tube([0, y, 0], [0, y + 0.2, 0], 0.0295, M.paint, 0xd2521a, 10); b.tube([0, 1.9, 0], [0, 1.93, 0], 0.033, M.rubber, 0x1c1e21, 10); b.quad([-0.1, 1.42, 0.034], [0.1, 1.42, 0.034], [0.1, 1.62, 0.034], [-0.1, 1.62, 0.034], M.paint, 0xd2521a); b.quad([0.1, 1.42, 0.032], [-0.1, 1.42, 0.032], [-0.1, 1.62, 0.032], [0.1, 1.62, 0.032], M.paint, 0xd2521a); const g = b.geometry(); this.poles = [add(g), add(g)]; }
    { // tronco de abeto partido: tres tramos que se estrechan, muñones y ramas con nieve
      const b = new Builder(), P = (t: number): [number, number, number] => [-2.3 + t * 4.6, 0.17 + Math.sin(t * 5) * 0.03, Math.sin(t * 2.6) * 0.16]; for (let i = 0; i < 9; i++) b.tube(P(i / 9), P((i + 1) / 9), 0.165 - i * 0.012, M.boards, i % 2 ? 0x4b3a2c : 0x423327, 12, 0.153 - i * 0.012, i === 0 || i === 8);
      for (let i = 0; i < 15; i++) { const t = 0.16 + rnd(i) * 0.8, a = rnd(i + 30) * 2.6 - 0.25, L = 0.35 + rnd(i + 60) * 0.75 * (1.1 - t * 0.5), p = P(t), q: [number, number, number] = [p[0] + L * 0.45, p[1] + Math.sin(a) * L * 0.8 + 0.03, p[2] + Math.cos(a) * L * (i % 2 ? 1 : -1)]; b.tube(p, q, 0.024, M.boards, 0x3c2f24, 6, 0.008); for (let k = 0; k < 6; k++) { const u = 0.35 + k * 0.12, e = k % 2 ? 1 : -1, c: [number, number, number] = [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u, p[2] + (q[2] - p[2]) * u]; b.tube(c, [c[0] + 0.1 + 0.05 * rnd(k + i), c[1] - 0.03, c[2] + e * 0.16], 0.013, M.fabric, 0x24382a, 5, 0.003); } }
      this.trunk = add(b.geometry()); this.trunk.castShadow = true; }
    { const b = new Builder(); b.tube([0, 0, 0], [0, 2.4, 0], 0.008, M.metal, 0xb9bec2, 6); for (let i = 1; i < 8; i++) b.tube([0, i * 0.3, 0], [0, i * 0.3 + 0.03, 0], 0.011, M.paint, 0xc0271d, 6); this.probe = add(b.geometry()); }
    { const b = new Builder(); b.tube([0, 0, 0], [0, 1, 0], 0.011, M.fabric, 0xd8a516, 6); const g = b.geometry(); this.lines = [add(g), add(g), add(g)]; for (const l of this.lines) l.frustumCulled = false; }
    this.slide = add(new THREE.BufferGeometry());
  }
  /** Baliza `i`: 0 tumbada sobre la nieve, 1 clavada. */
  pole(i: number, x: number, z: number, h: number, up: number) { const m = this.poles[i], k = up * up * (3 - 2 * up); m.visible = true; m.position.set(x, this.w.height(x, z) + 0.06 * (1 - k), z); m.rotation.set(0, -h, -(1 - k) * 1.5, 'YXZ'); }
  log(x: number, z: number, h: number) { const m = this.trunk, w = this.w, c = Math.cos(h), s = Math.sin(h), a = w.height(x - c * 2, z - s * 2), b = w.height(x + c * 2, z + s * 2); m.visible = true; m.position.set(x, (a + b) / 2, z); m.rotation.set(0, -h, Math.atan2(b - a, 4), 'YXZ'); }
  /** Cuerda entre dos personas. */
  line(i: number, a: THREE.Vector3, b: THREE.Vector3) { const m = this.lines[i]; m.visible = true; const d = b.clone().sub(a); m.position.copy(a); m.scale.set(1, Math.max(0.01, d.length()), 1); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); }
  /** Lengua de nieve rota: bloques angulosos, más grandes y apretados hacia el frente, apoyados en el relieve. `h`: hacia dónde cae. */
  debris(x: number, z: number, h: number) {
    const key = `${x.toFixed(1)},${z.toFixed(1)}`; this.slide.visible = true; if (key === this.at) return; this.at = key; const b = new Builder(), w = this.w, s = Math.sin(h), c = -Math.cos(h);
    for (let i = 0; i < 620; i++) { const u = rnd(i) ** 0.7, f = -34 + u * 46, W = 6 + 7 * Math.sin(Math.min(1, u * 1.1) * 2.4), r = (rnd(i + 1000) + rnd(i + 2000) - 1) * W, X = x + s * f - c * r, Z = z + c * f + s * r; if (Math.hypot(X - x, Z - z) < 1.7) continue; const q = (0.12 + rnd(i + 3000) ** 3 * 0.55) * (0.55 + u * 0.6), y = w.height(X, Z), sh = 0.90 + rnd(i + 5000) * 0.08, col = new THREE.Color(sh * 0.97, sh * 0.985, sh).getHex(); b.at(X, y + q * 0.1, Z, rnd(i + 4000) * 6.28, (rnd(i + 6000) - 0.5) * 0.9, (rnd(i + 7000) - 0.5) * 0.9); b.rbox(-q * (0.8 + rnd(i + 8000) * 0.7), -q * 0.55, -q, q * (0.8 + rnd(i + 9000) * 0.6), q * 0.5, q * 0.9, q * 0.16, M.snow, col); }
    this.slide.geometry.dispose(); this.slide.geometry = b.geometry();
  }
  hide() { for (const m of [...this.poles, this.trunk, this.slide, this.probe, ...this.lines]) m.visible = false; }
}
