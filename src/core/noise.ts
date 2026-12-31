import { rng } from './math';

const P = new Uint8Array(512);
const GX = new Float32Array(512);
const GY = new Float32Array(512);
{
  const r = rng(1337);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [p[i], p[j]] = [p[j], p[i]];
  }
  for (let i = 0; i < 512; i++) {
    P[i] = p[i & 255];
    const a = (P[i] / 256) * Math.PI * 2;
    GX[i] = Math.cos(a);
    GY[i] = Math.sin(a);
  }
}

/** Ruido de gradiente 2D, ~[-1, 1]. */
export function noise2(x: number, y: number) {
  const fx = Math.floor(x), fy = Math.floor(y);
  const X = fx & 255, Y = fy & 255;
  x -= fx; y -= fy;
  const u = x * x * x * (x * (x * 6 - 15) + 10);
  const v = y * y * y * (y * (y * 6 - 15) + 10);
  const a = P[X] + Y, b = P[X + 1] + Y;
  const aa = P[a & 511], ab = P[(a + 1) & 511], ba = P[b & 511], bb = P[(b + 1) & 511];
  const n00 = GX[aa] * x + GY[aa] * y;
  const n10 = GX[ba] * (x - 1) + GY[ba] * y;
  const n01 = GX[ab] * x + GY[ab] * (y - 1);
  const n11 = GX[bb] * (x - 1) + GY[bb] * (y - 1);
  const nx0 = n00 + u * (n10 - n00), nx1 = n01 + u * (n11 - n01);
  return (nx0 + v * (nx1 - nx0)) * 1.45;
}

export function fbm2(x: number, y: number, oct: number, gain = 0.5, lac = 2.03) {
  let s = 0, a = 1, n = 0;
  for (let i = 0; i < oct; i++) {
    s += a * noise2(x, y);
    n += a;
    a *= gain;
    x = x * lac + 17.3;
    y = y * lac - 9.1;
  }
  return s / n;
}

/** Crestas afiladas con erosión aproximada: cordilleras. */
export function ridged2(x: number, y: number, oct: number) {
  let s = 0, a = 0.5, w = 1;
  for (let i = 0; i < oct; i++) {
    let n = 1 - Math.abs(noise2(x, y));
    n *= n;
    s += n * a * w;
    w = Math.min(1, n * 1.6);
    a *= 0.5;
    const nx = x * 1.62 - y * 1.21 + 5.2;
    y = x * 1.21 + y * 1.62 + 1.3;
    x = nx;
  }
  return s;
}

/** Ruido de gradiente periódico (para texturas que se repiten). */
export function noiseTile(x: number, y: number, per: number) {
  const fx = Math.floor(x), fy = Math.floor(y);
  const m = (v: number) => ((v % per) + per) % per;
  const X0 = m(fx), X1 = m(fx + 1), Y0 = m(fy), Y1 = m(fy + 1);
  x -= fx; y -= fy;
  const u = x * x * x * (x * (x * 6 - 15) + 10);
  const v = y * y * y * (y * (y * 6 - 15) + 10);
  const h = (i: number, j: number) => P[P[i & 255] + (j & 255)];
  const g = (k: number, dx: number, dy: number) => GX[k] * dx + GY[k] * dy;
  const a = g(h(X0, Y0), x, y), b = g(h(X1, Y0), x - 1, y);
  const c = g(h(X0, Y1), x, y - 1), d = g(h(X1, Y1), x - 1, y - 1);
  return (a + u * (b - a) + v * (c + u * (d - c) - a - u * (b - a))) * 1.45;
}
