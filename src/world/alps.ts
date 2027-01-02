/** Relieve real de los Alpes berneses (Terrain Tiles, dominio abierto) en ejes del juego. Ver Docs/RECURSOS.md. */
import { inflateSync } from 'three/examples/jsm/libs/fflate.module.js';
import { need, pull } from '../core/assets';
import raw from '../assets/alps.bin?url';

export const ALPS = { n: 768, step: 24, x0: -9216, z0: -12800 };
let H: Float32Array | null = null;

export const fetchAlps = () => pull('alps', raw);
export const bytesOf = (name: string) => inflateSync(need(name)) as Uint8Array;

function decode() {
  const { n } = ALPS, b = bytesOf('alps'), N = n * n, q = new Int32Array(N), h = new Float32Array(N);
  for (let k = 0; k < N; k++) {
    const z = b[k] | (b[k + N] << 8), d = z & 1 ? -((z + 1) >> 1) : z >> 1, i = k % n;
    const p = k < n ? (i ? q[k - 1] : 0) : i ? q[k - 1] + q[k - n] - q[k - n - 1] : q[k - n];
    q[k] = p + d;
    h[k] = (q[k] - 4096) / 2;
  }
  return h;
}

/** Altura (m) con interpolación bicúbica suave. */
export function alpsHeight(x: number, z: number) {
  const h = (H ??= decode()), { n, step, x0, z0 } = ALPS;
  const fx = Math.max(1, Math.min(n - 3.001, (x - x0) / step)), fz = Math.max(1, Math.min(n - 3.001, (z - z0) / step));
  const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j;
  const c = (a: number, b: number, d: number, e: number, t: number) => b + 0.5 * t * (d - a + t * (2 * a - 5 * b + 4 * d - e + t * (3 * (b - d) + e - a)));
  const row = (q: number) => { const k = q * n + i; return c(h[k - 1], h[k], h[k + 1], h[k + 2], u); };
  return c(row(j - 1), row(j), row(j + 1), row(j + 2), v);
}
