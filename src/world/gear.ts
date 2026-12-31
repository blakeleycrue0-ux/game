/** Material que lleva la gente: esquís con bastones y tablas. Eje largo en Z, punta en -Z, suela en y = 0. */
import { Builder, M, type P3 } from './build';

/** tabla o esquí con espátulas levantadas */
function plank(b: Builder, x: number, L: number, w: number, waist: number, tail: number, top: number, th: number) {
  const N = 22, P = (i: number): [number, number, number] => { const t = i / N * 2 - 1, a = Math.abs(t), end = Math.max(0, (a - 0.80) / 0.20), up = t < 0 ? 0.075 : tail; return [t * L / 2, 0.004 + end * end * up, (waist + (w - waist) * Math.min(1, a / 0.8) ** 2) * Math.sqrt(Math.max(0, 1 - end ** 2.6)) / 2]; };
  for (let i = 0; i < N; i++) { const [z0, y0, w0] = P(i), [z1, y1, w1] = P(i + 1), q = (s: number, y: number, z: number, h: number): P3 => [x + s, y + h, z];
    b.quad(q(-w0, y0, z0, th), q(-w1, y1, z1, th), q(w1, y1, z1, th), q(w0, y0, z0, th), M.gloss, top); b.quad(q(w0, y0, z0, 0), q(w1, y1, z1, 0), q(-w1, y1, z1, 0), q(-w0, y0, z0, 0), M.gloss, 0x16181b);
    b.quad(q(w0, y0, z0, 0), q(w0, y0, z0, th), q(w1, y1, z1, th), q(w1, y1, z1, 0), M.metal, 0x8a8f95); b.quad(q(-w1, y1, z1, 0), q(-w1, y1, z1, th), q(-w0, y0, z0, th), q(-w0, y0, z0, 0), M.metal, 0x8a8f95); }
}
export function boardGeometry(top: number) {
  const b = new Builder(); plank(b, 0, 1.56, 0.295, 0.250, 0.075, top, 0.011);
  for (const z of [-0.26, 0.26]) { b.rbox(-0.13, 0.015, z - 0.065, 0.13, 0.035, z + 0.065, 0.012, M.rubber, 0x1d1f22); b.rbox(0.095, 0.03, z - 0.07, 0.135, 0.22, z + 0.07, 0.015, M.rubber, 0x24272b); }
  return b.geometry();
}
export function skisGeometry(top: number) {
  const b = new Builder();
  for (const x of [-0.055, 0.055]) { plank(b, x, 1.70, 0.100, 0.072, 0.02, top, 0.014); b.rbox(x - 0.032, 0.018, -0.20, x + 0.032, 0.062, -0.10, 0.01, M.rubber, 0x202327); b.rbox(x - 0.032, 0.018, 0.10, x + 0.032, 0.080, 0.21, 0.01, M.rubber, 0x202327); }
  for (const x of [-0.13, 0.13]) { b.tube([x, 0.03, -0.55], [x, 0.03, 0.62], 0.008, M.metal, 0x9aa0a6, 6); b.tube([x, 0.03, 0.62], [x, 0.03, 0.75], 0.017, M.rubber, 0x1b1d20, 7); b.tube([x, 0.03, -0.49], [x, 0.03, -0.47], 0.042, M.rubber, 0x1b1d20, 9); }
  return b.geometry();
}
