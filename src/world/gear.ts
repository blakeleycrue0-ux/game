/** Material que lleva la gente: esquís con bastones y tablas. Eje largo en Z, punta en -Z, suela en y = 0. */
import { Builder, M, type P3 } from './build';

/** tabla o esquí con espátulas levantadas */
function plank(b: Builder, x: number, L: number, w: number, waist: number, tail: number, top: number, th: number) {
  const N = 22, P = (i: number): [number, number, number] => { const u = i / N * 2 - 1, t = Math.sign(u) * (1 - (1 - Math.abs(u)) ** 1.9), a = Math.abs(t), end = Math.max(0, (a - 0.80) / 0.20), up = t < 0 ? 0.075 : tail; return [t * L / 2, 0.004 + end * end * up, (waist + (w - waist) * Math.min(1, a / 0.8) ** 2) * Math.sqrt(Math.max(0, 1 - end ** 2.6)) / 2]; };
  for (let i = 0; i < N; i++) { const [z0, y0, w0] = P(i), [z1, y1, w1] = P(i + 1), q = (s: number, y: number, z: number, h: number): P3 => [x + s, y + h, z];
    b.quad(q(-w0, y0, z0, th), q(-w1, y1, z1, th), q(w1, y1, z1, th), q(w0, y0, z0, th), M.gloss, top); b.quad(q(w0, y0, z0, 0), q(w1, y1, z1, 0), q(-w1, y1, z1, 0), q(-w0, y0, z0, 0), M.gloss, 0x16181b);
    b.quad(q(w0, y0, z0, 0), q(w0, y0, z0, th), q(w1, y1, z1, th), q(w1, y1, z1, 0), M.metal, 0x8a8f95); b.quad(q(-w1, y1, z1, 0), q(-w1, y1, z1, th), q(-w0, y0, z0, th), q(-w0, y0, z0, 0), M.metal, 0x8a8f95); }
}
export function boardGeometry(top: number) {
  const b = new Builder(); plank(b, 0, 1.56, 0.295, 0.250, 0.075, top, 0.011);
  // fijaciones: disco y base, respaldo curvado que abraza el talón, correa de tobillo y de puntera
  for (const z of [-0.26, 0.26]) {
    b.rbox(-0.125, 0.013, z - 0.055, 0.115, 0.030, z + 0.055, 0.010, M.rubber, 0x24272b); b.tube([0, 0.028, z], [0, 0.034, z], 0.045, M.metal, 0x6d737a, 14);
    for (const s of [-1, 1]) b.rbox(-0.06, 0.025, z + s * 0.060 - 0.007, 0.105, 0.062, z + s * 0.060 + 0.007, 0.006, M.rubber, 0x1d1f22);
    const A = (k: number) => (k / 5 - 1) * 1.15, wall = (k: number, y: number, r: number): P3 => [0.055 + Math.cos(A(k)) * (r + (y - 0.05) * 0.10), y, z + Math.sin(A(k)) * (r - (y - 0.05) * 0.06)], top = (k: number) => 0.215 - 0.085 * Math.abs(A(k) / 1.15) ** 2.2;
    for (let k = 0; k < 10; k++) { b.quad(wall(k, 0.05, 0.068), wall(k, top(k), 0.068), wall(k + 1, top(k + 1), 0.068), wall(k + 1, 0.05, 0.068), M.rubber, 0x2b2f34); b.quad(wall(k + 1, 0.05, 0.061), wall(k + 1, top(k + 1), 0.061), wall(k, top(k), 0.061), wall(k, 0.05, 0.061), M.rubber, 0x15171a); b.quad(wall(k, top(k), 0.061), wall(k + 1, top(k + 1), 0.061), wall(k + 1, top(k + 1), 0.068), wall(k, top(k), 0.068), M.rubber, 0x2b2f34); }
    for (const [x, h, w] of [[0.012, 0.098, 0.022], [-0.085, 0.058, 0.014]]) for (let k = 0; k < 7; k++) { const q = (i: number, d: number): P3 => { const a = (i / 7) * Math.PI; return [x + d, 0.04 + Math.sin(a) * (h - 0.04), z - Math.cos(a) * 0.066]; }; b.quad(q(k, -w), q(k, w), q(k + 1, w), q(k + 1, -w), M.fabric, 0x31353a); b.quad(q(k + 1, -w), q(k + 1, w), q(k, w), q(k, -w), M.fabric, 0x31353a); }
  }
  return b.geometry();
}
export function skisGeometry(top: number) {
  const b = new Builder();
  for (const x of [-0.055, 0.055]) { plank(b, x, 1.70, 0.100, 0.072, 0.02, top, 0.014); b.rbox(x - 0.032, 0.018, -0.20, x + 0.032, 0.062, -0.10, 0.01, M.rubber, 0x202327); b.rbox(x - 0.032, 0.018, 0.10, x + 0.032, 0.080, 0.21, 0.01, M.rubber, 0x202327); }
  for (const x of [-0.13, 0.13]) { b.tube([x, 0.03, -0.55], [x, 0.03, 0.62], 0.008, M.metal, 0x9aa0a6, 6); b.tube([x, 0.03, 0.62], [x, 0.03, 0.75], 0.017, M.rubber, 0x1b1d20, 7); b.tube([x, 0.03, -0.49], [x, 0.03, -0.47], 0.042, M.rubber, 0x1b1d20, 9); }
  return b.geometry();
}
