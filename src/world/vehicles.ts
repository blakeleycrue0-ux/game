/** Vehículos: camilla-trineo, moto de nieve y helicóptero. Origen en el suelo, morro hacia -Z. */
import * as THREE from 'three';
import { Builder, M, type P3 } from './build';
import { SIGN } from './signs';

const RED = 0xa3170f, BLACK = 0x131518, STEEL = 0x8d9299, LIGHT = 0xe2e0da, DARK = 0x24282d;
const geo = (b: Builder) => b.geometry();

/** Tiradores de la camilla en su propio espacio (punta donde agarra el patrullero). */
export const SLED = { hx: 0.30, hy: 0.86, hz: -2.05, len: 1.95, bed: 0.25 };

export function sledGeometry() {
  const b = new Builder();
  // casco de fibra: fondo plano, bordas altas y proa levantada
  const st: [number, number, number, number][] = []; // z, semiancho, fondo, borda
  for (let i = 0; i <= 14; i++) { const t = i / 14, z = -1.05 + t * 2.1, n = Math.max(0, 1 - t / 0.22), p = Math.max(0, (t - 0.9) / 0.1); st.push([z, 0.335 - 0.115 * n * n - 0.03 * p, 0.045 + 0.25 * n ** 2.2 + 0.03 * p, 0.30 + 0.12 * n * n]); }
  const prof = (s: (typeof st)[0], inside: boolean): P3[] => { const [z, w, y0, y1] = s, k = inside ? 0.024 : 0; return [[-w - 0.03, y1, z], [-w + k, y1 - 0.03, z], [-w * 0.93 + k, y0 + 0.07 + k, z], [-w * 0.74 + k, y0 + k, z], [w * 0.74 - k, y0 + k, z], [w * 0.93 - k, y0 + 0.07 + k, z], [w - k, y1 - 0.03, z], [w + 0.03, y1, z]]; };
  for (const inside of [false, true]) for (let i = 0; i < st.length - 1; i++) { const a = prof(st[i], inside), c = prof(st[i + 1], inside); for (let k = 0; k < 7; k++) inside ? b.quad(a[k], c[k], c[k + 1], a[k + 1], M.gloss, k === 3 ? 0x2a2d31 : 0x7d130c) : b.quad(a[k], a[k + 1], c[k + 1], c[k], M.gloss, RED); }
  for (const e of [0, st.length - 1]) { const p = prof(st[e], false); for (let k = 1; k < 6; k++) { b.quad(p[0], p[k], p[k + 1], p[7], M.gloss, RED); b.quad(p[7], p[k + 1], p[k], p[0], M.gloss, RED); } }
  // patines, borda de goma, franja reflectante y cruz
  for (const x of [-0.17, 0.17]) b.pipe([[x, 0.17, -0.92], [x, 0.045, -0.66], [x, 0.022, -0.4], [x, 0.022, 0.95]], 0.021, M.metal, STEEL, 6);
  for (const s of [-1, 1]) { for (let i = 0; i < st.length - 1; i++) b.tube([s * (st[i][1] + 0.03), st[i][3], st[i][0]], [s * (st[i + 1][1] + 0.03), st[i + 1][3], st[i + 1][0]], 0.017, M.rubber, BLACK, 6, 0.017, false); const x = s * 0.342; b.quad(...(s > 0 ? [[x, 0.17, 0.72], [x, 0.17, -0.5], [x + 0.003, 0.225, -0.5], [x + 0.003, 0.225, 0.72]] : [[x, 0.17, -0.5], [x, 0.17, 0.72], [x - 0.003, 0.225, 0.72], [x - 0.003, 0.225, -0.5]]) as [P3, P3, P3, P3], M.metal, 0xb9bcc0); }
  // varas: de la proa a las manos, con empuñaduras y freno de cadena
  for (const s of [-1, 1]) { b.pipe([[s * 0.20, 0.33, -0.92], [s * 0.27, 0.52, -1.35], [s * SLED.hx, SLED.hy - 0.03, SLED.hz + 0.30], [s * SLED.hx, SLED.hy, SLED.hz - 0.10]], 0.017, M.metal, STEEL, 8); b.tube([s * SLED.hx, SLED.hy - 0.012, SLED.hz + 0.12], [s * SLED.hx, SLED.hy, SLED.hz - 0.12], 0.024, M.rubber, RED, 8); }
  b.tube([-0.235, 0.42, -1.12], [0.235, 0.42, -1.12], 0.015, M.metal, STEEL, 6); b.pipe([[-0.20, 0.32, -0.95], [-0.1, 0.10, -1.05], [0.1, 0.10, -1.05], [0.20, 0.32, -0.95]], 0.012, M.metal, 0x55595e, 5);
  b.pipe([[-0.24, 0.34, 1.04], [-0.24, 0.62, 1.10], [0.24, 0.62, 1.10], [0.24, 0.34, 1.04]], 0.017, M.metal, STEEL, 7);
  // colchoneta
  b.rbox(-0.265, 0.09, -0.78, 0.265, 0.19, 0.98, 0.04, M.fabric, 0x3a4048);
  return geo(b);
}
/** Lona y correas sobre la persona tumbada (o material recogido si no hay nadie). */
export function sledCover(patient: boolean) {
  const b = new Builder();
  if (patient) {
    // manta: cubre de pecho a pies y se mete entre las bordas
    const N = 16, S = 12, id: number[] = [], H = (t: number) => 0.445 + 0.075 * Math.exp(-(((t - 0.10) / 0.2) ** 2)) - 0.03 * t + 0.055 * Math.exp(-(((t - 0.97) / 0.07) ** 2)), P = (i: number, k: number): P3 => { const t = i / N, a = k / S * 2 - 1, z = 0.36 - t * 1.26; return [a * (0.315 - 0.06 * t), 0.27 + (H(t) - 0.27) * Math.pow(Math.max(0, 1 - Math.abs(a) ** 2.6), 0.62) + 0.006 * Math.sin(i * 1.7 + k * 1.1), z]; };
    for (let i = 0; i <= N; i++) for (let k = 0; k <= S; k++) { const p = P(i, k), a = P(i, Math.min(S, k + 1)), c = P(i, Math.max(0, k - 1)), d = P(Math.min(N, i + 1), k), e = P(Math.max(0, i - 1), k), u = [a[0] - c[0], a[1] - c[1], a[2] - c[2]], v = [d[0] - e[0], d[1] - e[1], d[2] - e[2]]; id.push(b.vert(p, [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], 0xc4561a, M.fabric)); }
    for (let i = 0; i < N; i++) for (let k = 0; k < S; k++) { const a = id[i * (S + 1) + k], c = a + S + 1; b.tri(a, a + 1, c); b.tri(a + 1, c + 1, c); }
    for (const i of [2, 6.5, 11]) for (let k = 0; k < S; k++) { const p = P(i, k), q = P(i, k + 1); b.quad([p[0], p[1] + 0.007, p[2] + 0.022], [q[0], q[1] + 0.007, q[2] + 0.022], [q[0], q[1] + 0.007, q[2] - 0.022], [p[0], p[1] + 0.007, p[2] - 0.022], M.fabric, BLACK); }
  } else {
    b.tube([-0.2, 0.28, 0.62], [0.2, 0.28, 0.62], 0.10, M.fabric, 0xc4561a, 14); b.tube([-0.21, 0.28, 0.36], [0.21, 0.28, 0.36], 0.085, M.fabric, 0x5a636c, 14); b.rbox(-0.2, 0.19, -0.35, 0.2, 0.40, 0.12, 0.05, M.fabric, RED); b.quad([-0.08, 0.402, -0.03], [0.08, 0.402, -0.03], [0.08, 0.402, -0.19], [-0.08, 0.402, -0.19], M.sign, 0xffffff, SIGN.cross);
    for (const z of [0.62, 0.36, -0.12]) for (const s of [-1, 1]) b.tube([s * 0.31, 0.30, z], [s * 0.05, 0.395, z], 0.012, M.fabric, BLACK, 5);
  }
  return geo(b);
}

export function snowmobileGeometry() {
  const b = new Builder();
  // oruga y túnel
  const trk = (y0: number, y1: number, z0: number, z1: number) => { const p: P3[] = [], n = 7, r = (y1 - y0) / 2; for (let k = 0; k <= n; k++) { const a = -Math.PI / 2 + (k / n) * Math.PI; p.push([0, (y0 + y1) / 2 + Math.sin(a) * r, z1 + Math.cos(a) * r]); } for (let k = 0; k <= n; k++) { const a = Math.PI / 2 + (k / n) * Math.PI; p.push([0, (y0 + y1) / 2 + Math.sin(a) * r, z0 + Math.cos(a) * r]); } return p; };
  const t = trk(0.02, 0.36, -0.22, 1.18), w = 0.235;
  for (let i = 0; i < t.length; i++) { const p = t[i], q = t[(i + 1) % t.length]; b.quad([-w, p[1], p[2]], [w, p[1], p[2]], [w, q[1], q[2]], [-w, q[1], q[2]], M.rubber, 0x1d1f22); }
  for (const s of [-1, 1]) { const c = b.vert([s * w, 0.19, 0.48], [s, 0, 0], 0x0c0d0f, M.rubber), id = t.map((p) => b.vert([s * w, p[1], p[2]], [s, 0, 0], 0x1d1f22, M.rubber)); id.forEach((a, i) => { const q = id[(i + 1) % id.length]; s > 0 ? b.tri(c, a, q) : b.tri(c, q, a); }); for (const z of [-0.18, 0.14, 0.46, 0.80, 1.14]) b.tube([s * (w - 0.01), 0.16, z], [s * (w + 0.012), 0.16, z], z > 1 || z < -0.1 ? 0.125 : 0.085, M.metal, 0x5d6268, 14); }
  for (let k = 0; k < 22; k++) { const z = -0.2 + k * 0.066; b.box(-w, -0.008, z, w, 0.025, z + 0.018, M.rubber, 0x2a2d31); }
  b.loft([{ z: -0.35, y: 0.42, w: 0.27, u: 0.05, d: 0.08, r: 1 }, { z: 1.34, y: 0.42, w: 0.27, u: 0.05, d: 0.08, r: 1 }], M.metal, 0x34383d, 16); b.quad([-0.24, 0.10, 1.42], [0.24, 0.10, 1.42], [0.25, 0.40, 1.33], [-0.25, 0.40, 1.33], M.rubber, BLACK); b.quad([0.24, 0.10, 1.42], [-0.24, 0.10, 1.42], [-0.25, 0.40, 1.33], [0.25, 0.40, 1.33], M.rubber, BLACK);
  // carrocería: morro bajo y ancho, capó con nervio
  const body = [[-1.36, 0.42, 0.06, 0.03, 0.03], [-1.28, 0.44, 0.23, 0.07, 0.08], [-1.10, 0.47, 0.335, 0.13, 0.14], [-0.85, 0.50, 0.385, 0.20, 0.18], [-0.58, 0.53, 0.38, 0.27, 0.20], [-0.34, 0.56, 0.33, 0.30, 0.20], [-0.16, 0.57, 0.25, 0.27, 0.16], [0.0, 0.56, 0.19, 0.18, 0.12]];
  b.loft(body.map(([z, y, ww, u, d]) => ({ z, y, w: ww, u, d })), M.gloss, RED, 30, true, (a, z) => { const q = Math.sin(a * 6.2832), c = Math.abs(Math.cos(a * 6.2832)); if (q < -0.35) return [BLACK, M.rubber]; if (z < -0.95 && z > -1.32 && q > 0.05 && q < 0.6 && c > 0.55) return [0x0d1116, M.glass]; if (c < 0.16 && q > 0) return [LIGHT, M.gloss]; if (q > 0.05 && q < 0.32 && z > -0.95) return [BLACK, M.paint]; return null; });
  for (const s of [-1, 1]) { b.box(s * 0.20 - 0.075, 0.515, -1.215, s * 0.20 + 0.075, 0.555, -1.195, M.light, 0xfff2d6); b.quad(...(s > 0 ? [[0.392, 0.45, -0.52], [0.392, 0.45, -0.80], [0.392, 0.67, -0.80], [0.380, 0.67, -0.52]] : [[-0.392, 0.45, -0.80], [-0.392, 0.45, -0.52], [-0.380, 0.67, -0.52], [-0.392, 0.67, -0.80]]) as [P3, P3, P3, P3], M.sign, 0xffffff, SIGN.cross); }
  // parabrisas
  const ws: [P3[], P3[]] = [[], []]; for (let k = 0; k <= 10; k++) { const a = (k / 10 - 0.5) * 2.3; ws[0].push([Math.sin(a) * 0.34, 0.76 - 0.12 * Math.abs(a) ** 2 * 0.5, -0.30 - Math.cos(a) * 0.30]); ws[1].push([Math.sin(a) * 0.29, 1.16 - 0.16 * Math.abs(a) ** 2 * 0.5, -0.12 - Math.cos(a) * 0.23]); }
  for (let k = 0; k < 10; k++) { b.quad(ws[0][k + 1], ws[0][k], ws[1][k], ws[1][k + 1], M.glass, 0x1c2630); b.quad(ws[0][k], ws[0][k + 1], ws[1][k + 1], ws[1][k], M.glass, 0x1c2630); }
  // manillar, tablero
  b.pipe([[0, 0.70, -0.22], [0, 0.98, 0.0]], 0.022, M.metal, 0x34383d, 8); b.pipe([[-0.36, 1.0, 0.06], [-0.18, 1.01, -0.02], [0.18, 1.01, -0.02], [0.36, 1.0, 0.06]], 0.015, M.metal, 0x34383d, 8); for (const s of [-1, 1]) { b.tube([s * 0.25, 1.005, 0.01], [s * 0.38, 0.998, 0.068], 0.022, M.rubber, BLACK, 8); b.pipe([[s * 0.24, 1.0, 0.0], [s * 0.27, 1.0, -0.06], [s * 0.38, 0.99, -0.01]], 0.007, M.metal, STEEL, 5); } b.box(-0.10, 0.90, -0.17, 0.10, 0.92, -0.05, M.paint, BLACK); b.box(-0.07, 0.921, -0.15, 0.07, 0.925, -0.07, M.light, 0x23506e);
  // asiento largo, soporte trasero con caja sanitaria y luz de aviso
  b.loft([{ z: -0.02, y: 0.62, w: 0.10, u: 0.10, d: 0.13 }, { z: 0.10, y: 0.62, w: 0.165, u: 0.125, d: 0.15 }, { z: 0.55, y: 0.61, w: 0.18, u: 0.115, d: 0.15 }, { z: 0.72, y: 0.63, w: 0.175, u: 0.135, d: 0.17 }, { z: 0.90, y: 0.62, w: 0.13, u: 0.09, d: 0.14 }], M.fabric, BLACK, 20);
  b.rbox(-0.27, 0.50, 0.92, 0.27, 0.82, 1.36, 0.05, M.gloss, RED); b.quad([-0.11, 0.56, 1.365], [0.11, 0.56, 1.365], [0.11, 0.78, 1.365], [-0.11, 0.78, 1.365], M.sign, 0xffffff, SIGN.cross); b.pipe([[-0.24, 0.47, 0.95], [-0.24, 0.90, 1.32], [0.24, 0.90, 1.32], [0.24, 0.47, 0.95]], 0.016, M.metal, BLACK, 7);
  b.tube([0.20, 0.88, 1.30], [0.20, 1.55, 1.34], 0.012, M.metal, 0x34383d, 6); b.tube([0.20, 1.55, 1.34], [0.20, 1.65, 1.34], 0.045, M.light, 0xff9320, 12); b.box(-0.24, 0.40, 1.365, -0.10, 0.45, 1.375, M.light, 0xc01208); b.box(0.10, 0.40, 1.365, 0.24, 0.45, 1.375, M.light, 0xc01208);
  // estribos
  for (const s of [-1, 1]) { b.box(s > 0 ? 0.25 : -0.40, 0.245, -0.30, s > 0 ? 0.40 : -0.25, 0.27, 1.10, M.metal, 0x34383d); b.pipe([[s * 0.40, 0.26, 1.10], [s * 0.40, 0.29, -0.28], [s * 0.36, 0.48, -0.42]], 0.016, M.metal, BLACK, 6);
    // tren delantero y esquís
    b.pipe([[s * 0.20, 0.42, -0.78], [s * 0.50, 0.26, -0.82]], 0.02, M.metal, 0x34383d, 7); b.pipe([[s * 0.20, 0.34, -0.60], [s * 0.50, 0.24, -0.82]], 0.017, M.metal, 0x34383d, 7); b.tube([s * 0.28, 0.58, -0.75], [s * 0.47, 0.28, -0.82], 0.038, M.metal, 0xc4a01e, 10); b.tube([s * 0.51, 0.38, -0.84], [s * 0.53, 0.06, -0.80], 0.024, M.metal, 0x34383d, 8);
    const sk: [number, number, number][] = [[-1.52, 0.20, 0.05], [-1.42, 0.10, 0.075], [-1.26, 0.035, 0.082], [-1.0, 0.012, 0.085], [-0.45, 0.012, 0.085], [-0.34, 0.03, 0.07]]; for (let i = 0; i < sk.length - 1; i++) { const [z0, y0, w0] = sk[i], [z1, y1, w1] = sk[i + 1], x = s * 0.53; b.quad([x - w0, y0 + 0.02, z0], [x - w1, y1 + 0.02, z1], [x + w1, y1 + 0.02, z1], [x + w0, y0 + 0.02, z0], M.gloss, BLACK); b.quad([x + w0, y0, z0], [x + w1, y1, z1], [x - w1, y1, z1], [x - w0, y0, z0], M.gloss, BLACK); for (const e of [-1, 1]) b.tube([x + e * w0, y0 + 0.01, z0], [x + e * w1, y1 + 0.01, z1], 0.013, M.rubber, RED, 5, 0.013, false); }
    b.pipe([[s * 0.53, 0.19, -1.50], [s * 0.53, 0.22, -1.30], [s * 0.53, 0.05, -1.08]], 0.011, M.metal, RED, 6); }
  // enganche alto para las varas de la camilla
  b.tube([0, 0.36, 1.54], [0, 0.88, 1.56], 0.022, M.metal, 0x34383d, 8); b.tube([-0.31, 0.86, 1.56], [0.31, 0.86, 1.56], 0.018, M.metal, 0x34383d, 8);
  b.tube([0, 0.36, 1.34], [0, 0.36, 1.56], 0.022, M.metal, STEEL, 8);
  return geo(b);
}

/** Helicóptero ligero de rescate con rotor de cola carenado. Devuelve fuselaje, rotor y disco. */
export function helicopterGeometry() {
  const b = new Builder(), Y = 1.72;
  const st = [[-3.10, 1.42, 0.04, 0.03, 0.03], [-3.02, 1.43, 0.26, 0.17, 0.20], [-2.80, 1.48, 0.50, 0.38, 0.40], [-2.45, 1.56, 0.70, 0.62, 0.58], [-1.95, 1.64, 0.84, 0.86, 0.72], [-1.30, 1.70, 0.91, 0.98, 0.80], [-0.40, 1.72, 0.93, 1.00, 0.82], [0.60, 1.72, 0.92, 0.98, 0.81], [1.35, 1.76, 0.84, 0.92, 0.74], [1.95, 1.88, 0.66, 0.78, 0.60], [2.45, 2.02, 0.44, 0.58, 0.42], [2.95, 2.14, 0.28, 0.38, 0.28], [3.8, 2.24, 0.215, 0.27, 0.22], [4.9, 2.33, 0.17, 0.21, 0.18], [5.65, 2.40, 0.12, 0.17, 0.15]];
  b.loft(st.map(([z, y, w, u, d]) => ({ z, y, w, u, d })), M.gloss, RED, 36, true, (a, z) => {
    const q = Math.sin(a * 6.2832), c = Math.abs(Math.cos(a * 6.2832));
    if (z < -1.7 && z > -3.0 && q > -0.30 && q < 0.88) return c < 0.07 ? [DARK, M.paint] : [0x0c1218, M.glass];
    if (z > -1.5 && z < 0.9 && q > 0.06 && q < 0.72 && c > 0.5) return [0x0c1218, M.glass];
    if (q > -0.42 && q < -0.12) return [0xd8a516, M.gloss];
    if (q <= -0.42) return [LIGHT, M.gloss];
    if (z > 3.2 && z < 4.6) return [LIGHT, M.gloss];
    return null;
  });
  for (const s of [-1, 1]) { const x = s * 0.937; for (const z of [-1.55, -0.42, 0.72]) b.tube([s * 0.90, Y - 0.62, z], [s * 0.925, Y + 0.40, z], 0.014, M.paint, 0x5d100b, 5); b.quad(...(s > 0 ? [[x, 1.22, 0.62], [x, 1.22, 0.14], [x, 1.70, 0.14], [x, 1.70, 0.62]] : [[x, 1.22, 0.14], [x, 1.22, 0.62], [x, 1.70, 0.62], [x, 1.70, 0.14]]) as [P3, P3, P3, P3], M.sign, 0xffffff, SIGN.cross); }
  // cubierta de turbinas, tomas y escapes
  b.loft([[-1.15, 2.62, 0.22, 0.10], [-0.85, 2.68, 0.46, 0.28], [-0.1, 2.70, 0.58, 0.40], [0.9, 2.66, 0.56, 0.38], [1.6, 2.56, 0.40, 0.28], [2.1, 2.46, 0.22, 0.14]].map(([z, y, w, u]) => ({ z, y, w, u, d: 0.3 })), M.gloss, LIGHT, 22); for (const s of [-1, 1]) { b.tube([s * 0.28, 2.80, 1.2], [s * 0.46, 2.92, 1.85], 0.12, M.metal, 0x4c4f53, 12, 0.13); b.box(s * 0.48 - 0.05, 2.62, -0.45, s * 0.48 + 0.08, 2.86, -0.05, M.paint, BLACK); }
  b.tube([0, 3.0, 0.1], [0, 3.52, 0.1], 0.085, M.metal, 0x3a3e44, 12); b.tube([0, 3.38, 0.1], [0, 3.44, 0.1], 0.20, M.metal, 0x55595e, 14);
  // deriva con fenestrón
  const fz = 6.12, fy = 2.42, R = 0.56; for (let k = 0; k < 28; k++) { const a = (k / 28) * 6.2832, c = ((k + 1) / 28) * 6.2832, o = (t: number, r: number, x: number): P3 => [x, fy + Math.sin(t) * r * (Math.sin(t) > 0 ? 1.0 : 0.96), fz + Math.cos(t) * r]; const ro = 0.80; b.quad(o(a, ro, 0.10), o(c, ro, 0.10), o(c, R, 0.12), o(a, R, 0.12), M.gloss, RED); b.quad(o(a, R, -0.12), o(c, R, -0.12), o(c, ro, -0.10), o(a, ro, -0.10), M.gloss, RED); b.quad(o(c, ro, 0.10), o(a, ro, 0.10), o(a, ro, -0.10), o(c, ro, -0.10), M.gloss, RED); b.quad(o(a, R, 0.12), o(c, R, 0.12), o(c, R, -0.12), o(a, R, -0.12), M.gloss, LIGHT); }
  for (let k = 0; k < 9; k++) { const a = (k / 9) * 6.2832; b.tube([0, fy, fz], [0, fy + Math.sin(a) * 0.54, fz + Math.cos(a) * 0.54], 0.028, M.metal, 0x55595e, 5); } b.tube([-0.10, fy, fz], [0.10, fy, fz], 0.10, M.metal, 0x34383d, 12);
  const fin: [P3, P3, P3, P3] = [[0, 3.10, 5.75], [0, 3.10, 6.55], [0, 4.02, 6.98], [0, 4.02, 6.55]]; for (const s of [-1, 1]) { const p = fin.map(([, y, z]) => [s * 0.055, y, z] as P3); s > 0 ? b.quad(p[1], p[0], p[3], p[2], M.gloss, LIGHT) : b.quad(p[0], p[1], p[2], p[3], M.gloss, LIGHT); } b.tube([0, 3.08, 5.72], [0, 4.03, 6.54], 0.055, M.gloss, RED, 8); b.tube([0, 3.08, 6.56], [0, 4.03, 6.98], 0.03, M.gloss, RED, 8);
  b.rbox(-1.10, 2.36, 4.75, 1.10, 2.41, 5.12, 0.02, M.gloss, LIGHT); for (const s of [-1, 1]) { b.rbox(s * 1.10 - 0.02, 2.12, 4.68, s * 1.10 + 0.02, 2.68, 5.22, 0.02, M.gloss, RED); }
  // patines
  for (const s of [-1, 1]) { b.pipe([[s * 1.10, 0.28, -2.15], [s * 1.10, 0.10, -1.85], [s * 1.10, 0.075, -1.5], [s * 1.10, 0.075, 1.75]], 0.055, M.metal, DARK, 9); for (const z of [-1.05, 0.95]) b.pipe([[s * 1.10, 0.09, z], [s * 0.95, 0.45, z], [s * 0.45, 0.93, z]], 0.045, M.metal, DARK, 8); }
  b.tube([0.55, 0.92, -2.2], [0.55, 0.80, -2.2], 0.11, M.light, 0xfff2d6, 12);
  const r = new Builder(); for (let k = 0; k < 4; k++) { const a = (k / 4) * Math.PI * 2; r.at(0, 0, 0, a); r.box(-0.07, -0.02, -0.75, 0.07, 0.02, -0.15, M.metal, 0x34383d); const P = (z: number): [number, number] => [z, -0.022 * (-z) ** 1.35 * 0.5]; for (let i = 0; i < 6; i++) { const [z0, y0] = P(-0.7 - i * 0.74), [z1, y1] = P(-0.7 - (i + 1) * 0.74), c = i === 5 ? 0xd8a516 : 0x24282d; r.quad([-0.14, y0, z0], [0.14, y0, z0], [0.14, y1, z1], [-0.14, y1, z1], M.paint, c); r.quad([0.14, y0 - 0.01, z0], [-0.14, y0 - 0.01, z0], [-0.14, y1 - 0.01, z1], [0.14, y1 - 0.01, z1], M.paint, c); } } r.at();
  const d = new Builder(), c = d.vert([0, 0, 0], [0, 1, 0], 0, 0), n = 40, id: number[] = []; for (let i = 0; i <= n; i++) id.push(d.vert([Math.cos((i / n) * 6.2832) * 5.15, -0.1, Math.sin((i / n) * 6.2832) * 5.15], [0, 1, 0], 0, 0)); for (let i = 0; i < n; i++) d.tri(c, id[i + 1], id[i]);
  return { body: geo(b), rotor: geo(r), disc: geo(d), hub: 3.42, hubZ: 0.1 };
}
export type HeliGeometry = ReturnType<typeof helicopterGeometry>;
void THREE;
