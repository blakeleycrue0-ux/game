/** Camilla de ruedas, manta enrollada y correas. Origen en el suelo (camilla) o en su centro (manta); cabeza y pies en el eje Z. */
import * as THREE from 'three';
import { Builder, M, type P3 } from './build';

const C = 0xaab0b5, DARK = 0x17191b, RED = 0xa3170f, WEB = 0x1b1e22;
/** altura del chasis con las patas abiertas */ export const BED = 0.60;
/** dónde cruzan las correas, en ejes del paciente */ export const STRAPS = [0.20, -0.20, -0.62];

export function gurney() {
  const b = new Builder(), Y = BED;
  // ruedas de carga: apoyan en la guía de la ambulancia con las patas plegadas
  for (const e of [-1, 1]) for (const s of [-1, 1]) { b.tube([s * 0.20, Y - 0.06, e * 0.98], [s * 0.20, 0.335, e * 1.04], 0.013, M.metal, 0x8d9399, 6); b.tube([s * 0.20 - 0.018, 0.33, e * 1.04], [s * 0.20 + 0.018, 0.33, e * 1.04], 0.045, M.rubber, DARK, 12); b.tube([s * 0.20 - 0.021, 0.33, e * 1.04], [s * 0.20 + 0.021, 0.33, e * 1.04], 0.018, M.metal, 0x8d9399, 8); }
  // chasis de tubo con travesaños y empuñaduras a los dos extremos
  for (const s of [-1, 1]) {
    b.pipe([[s * 0.24, Y - 0.05, -1.24], [s * 0.24, Y - 0.05, 1.24]], 0.017, M.metal, C, 9);
    for (const e of [-1, 1]) { b.tube([s * 0.24, Y - 0.05, e * 1.07], [s * 0.24, Y - 0.05, e * 1.25], 0.022, M.rubber, DARK, 10); b.tube([s * 0.24, Y - 0.05, e * 1.055], [s * 0.24, Y - 0.05, e * 1.075], 0.026, M.metal, RED, 10); }
    // barandilla abatible: pasamanos, cinco montantes y bisagras
    const x = s * 0.318, top = Y + 0.155; b.pipe([[x, Y + 0.0, -0.70], [x, top - 0.03, -0.685], [x, top, -0.65], [x, top, 0.65], [x, top - 0.03, 0.685], [x, Y + 0.0, 0.70]], 0.0105, M.metal, C, 8); for (const z of [-0.42, -0.14, 0.14, 0.42]) b.tube([x, Y - 0.005, z], [x, top, z], 0.007, M.metal, C, 6);
    b.tube([x, Y - 0.005, -0.72], [x, Y - 0.005, 0.72], 0.010, M.metal, 0x8d9399, 6); for (const z of [-0.56, 0, 0.56]) b.box(Math.min(s * 0.245, x), Y - 0.02, z - 0.025, Math.max(s * 0.245, x), Y + 0.004, z + 0.025, M.metal, 0x55595e); b.rbox(x - 0.014, top - 0.045, -0.05, x + 0.014, top - 0.008, 0.05, 0.008, M.rubber, RED);
  }
  for (const z of [-0.95, -0.62, -0.3, 0.02, 0.35, 0.65, 0.95]) b.tube([-0.24, Y - 0.05, z], [0.24, Y - 0.05, z], 0.012, M.metal, C, 7);
  b.box(-0.225, Y - 0.046, -0.96, 0.225, Y - 0.032, 0.96, M.metal, 0x6a6f75);
  // colchoneta de tres piezas con ribete y costuras
  for (const [z0, z1] of [[-0.985, -0.335], [-0.328, 0.352], [0.359, 0.985]] as const) b.rbox(-0.285, Y - 0.032, z0, 0.285, Y + 0.045, z1, 0.030, M.fabric, 0x23303d);
  for (const s of [-1, 1]) b.tube([s * 0.286, Y + 0.006, -0.95], [s * 0.286, Y + 0.006, 0.95], 0.006, M.fabric, 0x8f979e, 5);
  // botella en su cuna, bajo la colchoneta
  b.tube([0, Y - 0.125, 0.30], [0, Y - 0.125, 0.66], 0.050, M.gloss, 0xd9dcde, 14); b.tube([0, Y - 0.125, 0.66], [0, Y - 0.125, 0.70], 0.050, M.gloss, 0x2c6b46, 14, 0.022); b.tube([0, Y - 0.125, 0.70], [0, Y - 0.125, 0.745], 0.014, M.metal, 0x8d9399, 8); for (const z of [0.36, 0.60]) for (const s of [-1, 1]) b.pipe([[s * 0.06, Y - 0.05, z], [s * 0.056, Y - 0.14, z], [0, Y - 0.178, z]], 0.006, M.metal, 0x55595e, 5);
  return b.geometry();
}
/** patas: montante de un metro que se estira y rueda con su horquilla, por separado para poder plegarlas */
export function strut() { const b = new Builder(), c = 0x8d9399; for (const s of [-1, 1]) b.tube([s * 0.22, 0, 0], [s * 0.22, -1, 0], 0.015, M.metal, c, 9); b.tube([-0.22, -0.52, 0], [0.22, -0.52, 0], 0.010, M.metal, c, 6); return b.geometry(); }
export function castor() {
  const b = new Builder(), c = 0x8d9399; for (const s of [-1, 1]) { b.tube([s * 0.22 - 0.02, 0, 0], [s * 0.22 + 0.02, 0, 0], 0.075, M.rubber, DARK, 18); b.tube([s * 0.22 - 0.022, 0, 0], [s * 0.22 + 0.022, 0, 0], 0.052, M.gloss, 0x9aa0a6, 14); b.tube([s * 0.22 - 0.026, 0, 0], [s * 0.22 + 0.026, 0, 0], 0.018, M.metal, 0x55595e, 8); for (const e of [-1, 1]) b.pipe([[s * 0.22 + e * 0.027, 0, 0], [s * 0.22 + e * 0.027, 0.07, 0], [s * 0.22, 0.094, 0]], 0.008, M.metal, c, 5); }
  b.tube([-0.22, 0.03, 0], [0.22, 0.03, 0], 0.010, M.metal, c, 6); return b.geometry();
}
/** correas recogidas sobre la colchoneta vacía */
export function idleStraps(y: number, x = 0.29, ends = -0.02) {
  const b = new Builder(); for (const z of STRAPS) { b.rbox(-x + 0.01, y, z - 0.024, x - 0.01, y + 0.007, z + 0.024, 0.003, M.fabric, WEB); for (const s of [-1, 1]) b.box(Math.min(s * x, s * (x - 0.012)), y + ends, z - 0.024, Math.max(s * x, s * (x - 0.012)), y + 0.006, z + 0.024, M.fabric, WEB); buckle(b, 0.03, y + 0.007, z); } return b.geometry();
}
function buckle(b: Builder, x: number, y: number, z: number) { b.rbox(x - 0.034, y, z - 0.030, x + 0.034, y + 0.014, z + 0.030, 0.006, M.rubber, 0x0e1012); b.rbox(x - 0.013, y + 0.010, z - 0.013, x + 0.013, y + 0.018, z + 0.013, 0.004, M.gloss, RED); }
export function buckleGeometry() { const b = new Builder(); buckle(b, 0, 0, 0); return b.geometry(); }
/** Manta enrollada con dos cintas, tumbada en X. */
export function roll() {
  const b = new Builder(), R = 0.082, L = 0.21, N = 22, blue = 0x3a4c63, hem = 0xb4b9bd; b.tube([-L, 0, 0], [L, 0, 0], R, M.fabric, blue, N);
  // vueltas de la tela a la vista en los dos cantos y solapa con su ribete
  for (const s of [-1, 1]) for (let i = 0; i < 40; i++) { const p = (k: number): P3 => { const a = k * 0.5, r = 0.008 + 0.070 * k / 40; return [s * (L + 0.003), Math.sin(a) * r, Math.cos(a) * r]; }; b.tube(p(i), p(i + 1), 0.0034, M.fabric, i % 2 ? hem : 0x8f979e, 4); }
  b.rbox(-L, R - 0.006, -0.03, L, R + 0.010, 0.045, 0.006, M.fabric, blue); b.rbox(-L - 0.001, R - 0.008, 0.038, L + 0.001, R + 0.011, 0.052, 0.006, M.fabric, hem);
  for (const x of [-0.12, 0.12]) { b.tube([x - 0.017, 0, 0], [x + 0.017, 0, 0], R + 0.013, M.fabric, WEB, N); buckle(b, x, R + 0.011, -0.01); } return b.geometry();
}
/** malla de una correa: dos mitades que salen de los lados y se juntan en la hebilla */
export const RIB = 12;
export function strapMesh(mat: THREE.Material) {
  const g = new THREE.BufferGeometry(), n = 2 * RIB * 4, ix: number[] = [], col = new Float32Array(n * 4), c = new THREE.Color(WEB); for (let i = 0; i < n; i++) { c.toArray(col, i * 4); col[i * 4 + 3] = M.fabric; }
  for (let h = 0; h < 2; h++) for (let i = 0; i < RIB - 1; i++) { const a = (h * RIB + i) * 4, d = a + 4, q = (x: number, y: number, z: number, w: number) => ix.push(x, y, z, x, z, w, x, z, y, x, w, z); q(a, d, d + 1, a + 1); q(a + 2, d + 2, d, a); q(a + 1, d + 1, d + 3, a + 3); }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('aC', new THREE.BufferAttribute(col, 4)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); g.setIndex(ix); const m = new THREE.Mesh(g, mat); m.frustumCulled = false; return m;
}
