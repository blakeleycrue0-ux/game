/**
 * Atlas de ramas de coníferas pintado aguja a aguja en 2D.
 * A: color + alfa.  B: normal.xy, máscara de nieve, oclusión.
 * Celdas (2x2): 0 rama de pícea, 1 cortina colgante, 2 rama de abeto, 3 penacho de pino.
 */
import * as THREE from 'three';
import { clamp, lerp, rng } from '../core/math';

const S = 512;

interface Brush { col: CanvasRenderingContext2D; msk: CanvasRenderingContext2D; nor: CanvasRenderingContext2D; aux: CanvasRenderingContext2D }

function ctx(w: number, h: number, fill: string) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = fill;
  g.fillRect(0, 0, w, h);
  g.lineCap = 'round';
  return g;
}

export function makeBranchAtlas() {
  const b: Brush = {
    col: ctx(S * 2, S * 2, 'rgb(38,52,36)'), msk: ctx(S * 2, S * 2, '#000'),
    nor: ctx(S * 2, S * 2, 'rgb(128,128,0)'), aux: ctx(S * 2, S * 2, 'rgb(0,150,0)'),
  };
  const r = rng(99);
  const all = [b.col, b.msk, b.nor, b.aux];

  const line = (x0: number, y0: number, x1: number, y1: number, w: number, rgb: number[], ao: number) => {
    const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1;
    // normal de un cilindro fino: perpendicular al trazo, con dispersión
    const s = (r() - 0.5) * 1.5;
    const styles = [
      `rgb(${rgb[0] | 0},${rgb[1] | 0},${rgb[2] | 0})`, '#fff',
      `rgb(${(128 + (-dy / l) * s * 90) | 0},${(128 + (dx / l) * s * 90) | 0},0)`, `rgb(0,${(ao * 255) | 0},0)`,
    ];
    all.forEach((g, i) => {
      g.strokeStyle = styles[i];
      g.lineWidth = w;
      g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
    });
  };
  const snowBlob = (x: number, y: number, rad: number, a: number) => {
    const g = b.aux;
    g.globalCompositeOperation = 'lighter';
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, `rgba(255,0,0,${a})`);
    gr.addColorStop(0.6, `rgba(255,0,0,${a * 0.75})`);
    gr.addColorStop(1, 'rgba(255,0,0,0)');
    g.fillStyle = gr;
    g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill();
    g.globalCompositeOperation = 'source-over';
  };
  const cell = (cx: number, cy: number, fn: () => void) => {
    all.forEach((g) => { g.save(); g.beginPath(); g.rect(cx * S + 3, cy * S + 3, S - 6, S - 6); g.clip(); g.translate(cx * S, cy * S); });
    fn();
    all.forEach((g) => g.restore());
  };
  const green = (base: number[], k: number) => {
    const v = lerp(0.62, 1.32, r()) * k;
    return [base[0] * v * lerp(0.85, 1.25, r()), base[1] * v, base[2] * v * lerp(0.85, 1.15, r())];
  };

  /** Ramilla con agujas a ambos lados. */
  const twig = (x: number, y: number, a: number, len: number, needle: number, base: number[], ao: number, dens = 1, curve = 0) => {
    const st = 2.6 / dens, n = Math.max(3, (len / st) | 0);
    let px = x, py = y, ang = a;
    const pts: number[][] = [];
    for (let i = 0; i <= n; i++) {
      pts.push([px, py, ang]);
      ang += curve / n;
      px += Math.cos(ang) * st; py += Math.sin(ang) * st;
    }
    line(x, y, pts[n >> 1][0], pts[n >> 1][1], 2.6, [66, 48, 34], ao * 0.8);
    line(pts[n >> 1][0], pts[n >> 1][1], px, py, 1.8, [72, 54, 36], ao * 0.9);
    for (let i = 0; i <= n; i++) {
      const [qx, qy, qa] = pts[i], t = i / n;
      const nl = needle * lerp(1, 0.62, t * t) * lerp(0.8, 1.15, r());
      for (const s of [-1, 1]) {
        const na = qa + s * lerp(0.95, 0.5, t) + (r() - 0.5) * 0.35;
        line(qx, qy, qx + Math.cos(na) * nl, qy + Math.sin(na) * nl, lerp(1.7, 2.3, r()), green(base, lerp(0.72, 1.12, t)), clamp(ao + t * 0.25, 0, 1));
      }
      if (r() < 0.5) line(qx, qy, qx + Math.cos(qa) * nl * 0.8, qy + Math.sin(qa) * nl * 0.8, 2, green(base, 1.1), clamp(ao + 0.25, 0, 1));
    }
  };

  /** Rama completa: eje hacia abajo del lienzo (v=0 tronco, v=1 punta). */
  const bough = (base: number[], o: { side: number; gap: number; ang: number; needle: number; sub: number; snow: number }) => {
    const cx = S / 2;
    line(cx, 0, cx + 4, S * 0.55, 7, [58, 43, 32], 0.45);
    line(cx + 4, S * 0.55, cx, S * 0.93, 4, [62, 46, 32], 0.6);
    const items: (() => void)[] = [];
    for (let y = 14; y < S * 0.95; y += o.gap * lerp(0.75, 1.25, r()))
      for (const s of [-1, 1]) {
        const t = y / S;
        const len = S * o.side * (1 - Math.pow(t, 2.4)) * lerp(0.68, 1.08, r()) * lerp(0.62, 1, Math.min(1, t * 4)) + 14;
        const a = Math.PI / 2 - s * lerp(o.ang, o.ang * 0.55, t) + (r() - 0.5) * 0.16;
        items.push(() => {
          const m = Math.max(1, Math.round((len / 60) * o.sub));
          for (let k = 1; k <= m; k++) {
            const d = (k / (m + 1)) * len;
            for (const q of [-1, 1])
              twig(cx + Math.cos(a) * d, y + Math.sin(a) * d, a + q * 0.72, len * 0.36 * (1 - k / (m + 2)) + 10, o.needle * 0.9, base, 0.42 + 0.3 * t);
          }
          twig(cx, y, a, len, o.needle, base, 0.4 + 0.3 * t, 1.05, s * 0.22);
          for (let d = len * 0.12; d < len * 0.9; d += 13)
            if (r() < o.snow) snowBlob(cx + Math.cos(a) * d + (r() - 0.5) * 8, y + Math.sin(a) * d, lerp(9, 21, r()), 0.8);
        });
      }
    items.sort(() => r() - 0.5).forEach((f) => f());
    twig(cx, S * 0.8, Math.PI / 2, S * 0.17, o.needle, base, 0.8);
    for (let y = 20; y < S * 0.9; y += 12) if (r() < o.snow + 0.1) snowBlob(cx + (r() - 0.5) * 12, y, lerp(12, 24, r()), 0.85);
  };

  cell(0, 0, () => bough([62, 88, 50], { side: 0.45, gap: 17, ang: 1.02, needle: 13, sub: 1.25, snow: 0.62 }));
  cell(1, 0, () => {
    // ramillas péndulas bajo la rama (típicas de Picea abies)
    line(0, 6, S, 6, 6, [58, 43, 32], 0.5);
    for (let k = 0; k < 74; k++) {
      const x = 10 + r() * (S - 20), env = Math.sin((x / S) * Math.PI) * 0.45 + 0.5;
      twig(x, 2 + r() * 14, Math.PI / 2 + (r() - 0.5) * 0.5, S * env * lerp(0.4, 0.98, r()), 12, [52, 76, 45], 0.35 + r() * 0.3, 1, (r() - 0.5) * 0.4);
    }
    for (let k = 0; k < 40; k++) snowBlob(r() * S, 4 + r() * 60, lerp(8, 18, r()), 0.6);
  });
  cell(0, 1, () => bough([46, 82, 58], { side: 0.44, gap: 13, ang: 1.22, needle: 15, sub: 1.0, snow: 0.72 }));
  cell(1, 1, () => {
    // penacho de pino: brotes con agujas largas radiales
    const c = S / 2;
    for (let k = 0; k < 24; k++) {
      const a = r() * 6.283, d = Math.sqrt(r()) * S * 0.31, x = c + Math.cos(a) * d, y = c + Math.sin(a) * d;
      line(c, c, x, y, 3, [84, 58, 40], 0.35);
      const depth = 0.35 + 0.6 * (k / 24);
      for (let i = 0; i < 105; i++) {
        const na = r() * 6.283, l = lerp(38, 82, r());
        line(x, y, x + Math.cos(na) * l, y + Math.sin(na) * l, lerp(1.6, 2.3, r()), green([60, 88, 54], 0.62 + 0.6 * depth), depth);
      }
      if (r() < 0.8) snowBlob(x, y, lerp(20, 42, r()), 0.8);
    }
  });

  const n = S * 2;
  const C = b.col.getImageData(0, 0, n, n).data, M = b.msk.getImageData(0, 0, n, n).data;
  const N = b.nor.getImageData(0, 0, n, n).data, A = b.aux.getImageData(0, 0, n, n).data;
  const a = new Uint8Array(n * n * 4), c = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n * 4; i += 4) {
    a[i] = C[i]; a[i + 1] = C[i + 1]; a[i + 2] = C[i + 2]; a[i + 3] = M[i];
    c[i] = N[i]; c[i + 1] = N[i + 1]; c[i + 2] = A[i]; c[i + 3] = A[i + 1];
  }
  const tex = (d: Uint8Array) => {
    const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat);
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
  };
  return { color: tex(a), aux: tex(c) };
}
