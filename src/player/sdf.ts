/** Modelado por campos de distancia + surface nets: ropa y casco con volúmenes continuos, sin juntas. */
import * as THREE from 'three';
import { clamp01 } from '../core/math';

export type SDF = (x: number, y: number, z: number) => number;
type P3 = [number, number, number];

export function cone(a: P3, b: P3, ra: number, rb: number, sz = 1): SDF {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = (b[2] - a[2]) / sz, l2 = bx * bx + by * by + bz * bz;
  return (x, y, z) => {
    const px = x - a[0], py = y - a[1], pz = (z - a[2]) / sz;
    const t = clamp01((px * bx + py * by + pz * bz) / l2);
    return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - (ra + (rb - ra) * t);
  };
}
export function ellipsoid(c: P3, r: P3): SDF {
  return (x, y, z) => {
    const a = (x - c[0]) / r[0], b = (y - c[1]) / r[1], d = (z - c[2]) / r[2];
    const k0 = Math.hypot(a, b, d), k1 = Math.hypot(a / r[0], b / r[1], d / r[2]);
    return k1 < 1e-6 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1;
  };
}
export function box(c: P3, h: P3, r: number): SDF {
  return (x, y, z) => {
    const a = Math.abs(x - c[0]) - h[0] + r, b = Math.abs(y - c[1]) - h[1] + r, d = Math.abs(z - c[2]) - h[2] + r;
    return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(d, 0)) + Math.min(Math.max(a, b, d), 0) - r;
  };
}
export const smin = (k: number, ...f: SDF[]): SDF => (x, y, z) => {
  let d = f[0](x, y, z);
  for (let i = 1; i < f.length; i++) {
    const e = f[i](x, y, z), h = Math.max(k - Math.abs(d - e), 0) / k;
    d = Math.min(d, e) - h * h * k * 0.25;
  }
  return d;
};
export const smax = (k: number, a: SDF, b: SDF): SDF => (x, y, z) => {
  const d = a(x, y, z), e = b(x, y, z), h = Math.max(k - Math.abs(d - e), 0) / k;
  return Math.max(d, e) + h * h * k * 0.25;
};

export function mesh(f: SDF, lo: P3, hi: P3, s: number): THREE.BufferGeometry {
  const nx = Math.ceil((hi[0] - lo[0]) / s) + 1, ny = Math.ceil((hi[1] - lo[1]) / s) + 1, nz = Math.ceil((hi[2] - lo[2]) / s) + 1;
  const v = new Float32Array(nx * ny * nz), id = (i: number, j: number, k: number) => (k * ny + j) * nx + i;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) v[id(i, j, k)] = f(lo[0] + i * s, lo[1] + j * s, lo[2] + k * s);
  const vi = new Int32Array(v.length).fill(-1), pos: number[] = [], idx: number[] = [];
  const C = [0, 1, 2, 3, 4, 5, 6, 7].map((c) => [c & 1, (c >> 1) & 1, c >> 2]);
  const E: [number, number][] = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const g = C.map((c) => v[id(i + c[0], j + c[1], k + c[2])]);
    let x = 0, y = 0, z = 0, n = 0;
    for (const [a, b] of E) {
      if (g[a] < 0 === g[b] < 0) continue;
      const t = g[a] / (g[a] - g[b]);
      x += C[a][0] + (C[b][0] - C[a][0]) * t; y += C[a][1] + (C[b][1] - C[a][1]) * t; z += C[a][2] + (C[b][2] - C[a][2]) * t; n++;
    }
    if (!n) continue;
    vi[id(i, j, k)] = pos.length / 3;
    pos.push(lo[0] + (i + x / n) * s, lo[1] + (j + y / n) * s, lo[2] + (k + z / n) * s);
  }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const o = v[id(i, j, k)] < 0;
    if (o !== v[id(i + 1, j, k)] < 0) quad(vi[id(i, j - 1, k - 1)], vi[id(i, j, k - 1)], vi[id(i, j, k)], vi[id(i, j - 1, k)], !o);
    if (o !== v[id(i, j + 1, k)] < 0) quad(vi[id(i - 1, j, k - 1)], vi[id(i - 1, j, k)], vi[id(i, j, k)], vi[id(i, j, k - 1)], !o);
    if (o !== v[id(i, j, k + 1)] < 0) quad(vi[id(i - 1, j - 1, k)], vi[id(i, j - 1, k)], vi[id(i, j, k)], vi[id(i - 1, j, k)], !o);
  }
  const nor = new Float32Array(pos.length), e = s * 0.35;
  for (let i = 0; i < pos.length; i += 3) {
    const [x, y, z] = [pos[i], pos[i + 1], pos[i + 2]];
    // un paso de Newton pega el vértice a la superficie real
    let gx = f(x + e, y, z) - f(x - e, y, z), gy = f(x, y + e, z) - f(x, y - e, z), gz = f(x, y, z + e) - f(x, y, z - e);
    const l = Math.hypot(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l;
    const d = Math.max(-s * 0.5, Math.min(s * 0.5, f(x, y, z)));
    pos[i] -= gx * d; pos[i + 1] -= gy * d; pos[i + 2] -= gz * d;
    nor.set([gx, gy, gz], i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}
