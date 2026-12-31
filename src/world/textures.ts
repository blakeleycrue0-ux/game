import * as THREE from 'three';
import { noiseTile } from '../core/noise';
import { rng } from '../core/math';

/** Textura base 256² repetible. R: fbm suave, G: fbm fino, B: ruido blanco, A: ruido blanco. */
export function makeNoiseTexture() {
  const n = 256, d = new Uint8Array(n * n * 4), r = rng(5);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const u = x / n, v = y / n, i = (y * n + x) * 4;
      let a = 0, b = 0;
      for (let o = 0, f = 4, g = 0.55; o < 5; o++, f *= 2, g *= 0.52) a += noiseTile(u * f, v * f, f) * g;
      for (let o = 0, f = 16, g = 0.6; o < 4; o++, f *= 2, g *= 0.62) b += noiseTile(u * f + 3, v * f + 7, f) * g;
      d[i] = 128 + a * 120;
      d[i + 1] = 128 + b * 105;
      d[i + 2] = r() * 255;
      d[i + 3] = r() * 255;
    }
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/** Normales de detalle de nieve (RG) + altura (B): grano, costra y ondulación de viento. */
export function makeSnowDetail() {
  const n = 512, h = new Float32Array(n * n);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const u = x / n, v = y / n;
      const w = noiseTile(u * 3, v * 3, 3) * 0.6;
      // sastrugi: crestas alargadas y asimétricas
      let rip = noiseTile(u * 5 + w * 0.4, v * 16 + w * 1.4, 16) ;
      rip = 1 - Math.sqrt(rip * rip + 0.03); // cresta redondeada: el pliegue vivo dibujaba vetas
      let a = rip * rip * 1.2 + noiseTile(u * 9, v * 9, 9) * 0.8;
      for (let o = 0, f = 24, g = 0.34; o < 4; o++, f *= 2, g *= 0.55) a += noiseTile(u * f, v * f, f) * g;
      h[y * n + x] = a;
    }
  const d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const dx = h[y * n + ((x + 1) % n)] - h[y * n + ((x + n - 1) % n)];
      const dy = h[((y + 1) % n) * n + x] - h[((y + n - 1) % n) * n + x];
      d[i * 4] = Math.max(0, Math.min(255, 128 - dx * 230));
      d[i * 4 + 1] = Math.max(0, Math.min(255, 128 - dy * 230));
      d[i * 4 + 2] = Math.max(0, Math.min(255, 90 + h[i] * 60));
      d[i * 4 + 3] = 255;
    }
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
