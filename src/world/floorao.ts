/** Sombra de contacto de los suelos interiores: proyecta los muebles sobre el suelo, más oscura cuanto más cerca lo tocan. */
import * as THREE from 'three';
import { G } from '../shaders';
export interface FloorRect { x0: number; z0: number; w: number; d: number; y: number }
const W = 512, H = 384;
export function bakeFloors(rects: FloorRect[], geos: THREE.BufferGeometry[]) {
  const data = new Uint8Array(W * H * rects.length).fill(255), u = G.uAoR.value as THREE.Vector4[];
  rects.forEach((r, k) => {
    u[k].set(r.x0, r.z0, 1 / r.w, 1 / r.d); const c = new Float32Array(W * H), sx = W / r.w, sz = H / r.d;
    for (const g of geos) {
      const p = g.attributes.position.array as Float32Array, ix = g.index!.array, m = g.attributes.aC.array as Float32Array;
      for (let i = 0; i < ix.length; i += 3) {
        const a = ix[i] * 3, b = ix[i + 1] * 3, d = ix[i + 2] * 3, lo = Math.min(p[a + 1], p[b + 1], p[d + 1]) - r.y; if (lo < 0.012 || lo > 0.95 || m[ix[i] * 4 + 3] === 6) continue;
        const X = [(p[a] - r.x0) * sx, (p[b] - r.x0) * sx, (p[d] - r.x0) * sx], Z = [(p[a + 2] - r.z0) * sz, (p[b + 2] - r.z0) * sz, (p[d + 2] - r.z0) * sz];
        const i0 = Math.max(0, Math.floor(Math.min(...X))), i1 = Math.min(W - 1, Math.floor(Math.max(...X))), j0 = Math.max(0, Math.floor(Math.min(...Z))), j1 = Math.min(H - 1, Math.floor(Math.max(...Z))); if (i0 > i1 || j0 > j1) continue;
        const s = Math.exp(-lo * 1.15), ar = (X[1] - X[0]) * (Z[2] - Z[0]) - (X[2] - X[0]) * (Z[1] - Z[0]), thin = Math.abs(ar) < 1.5 || (i1 - i0) < 2 || (j1 - j0) < 2;
        for (let j = j0; j <= j1; j++) for (let q = i0; q <= i1; q++) {
          if (!thin) { const x = q + 0.5, z = j + 0.5, e = (n: number, o: number) => (X[o] - X[n]) * (z - Z[n]) - (Z[o] - Z[n]) * (x - X[n]), f = Math.sign(ar); if (e(0, 1) * f < 0 || e(1, 2) * f < 0 || e(2, 0) * f < 0) continue; }
          else if ((i1 - i0) > 3 && (j1 - j0) > 3) continue;
          const o = j * W + q; if (s > c[o]) c[o] = s;
        }
      }
    }
    // dos desenfoques: uno prieto (contacto) y uno ancho (penumbra)
    const blur = (src: Float32Array, R: number) => { const t = new Float32Array(W * H), o = new Float32Array(W * H), n = 2 * R + 1; for (let j = 0; j < H; j++) { let s = 0; for (let i = -R; i < W; i++) { if (i + R < W) s += src[j * W + i + R]; if (i - R - 1 >= 0) s -= src[j * W + i - R - 1]; if (i >= 0) t[j * W + i] = s / n; } } for (let i = 0; i < W; i++) { let s = 0; for (let j = -R; j < H; j++) { if (j + R < H) s += t[(j + R) * W + i]; if (j - R - 1 >= 0) s -= t[(j - R - 1) * W + i]; if (j >= 0) o[j * W + i] = s / n; } } return o; };
    const a = blur(blur(c, 1), 2), b = blur(blur(c, 7), 7); for (let i = 0; i < W * H; i++) data[k * W * H + i] = 255 * (1 - Math.min(0.82, a[i] * 0.55 + b[i] * 0.80));
  });
  const t = new THREE.DataTexture(data, W, H * rects.length, THREE.RedFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; G.uAo.value = t; G.uAoN.value = rects.length;
}
