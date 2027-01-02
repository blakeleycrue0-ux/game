/**
 * Pistas de la estación: trazado, número, nombre y dificultad. La 1 y la 2 son las de siempre (`PISTE` y `TRAIL`);
 * las demás se tallan en la ladera siguiendo su eje, con su propia pendiente y sus curvas.
 */
import { clamp01, lerp, smoothstep } from '../core/math';
import { parkSnow } from './park';

export type Level = 'verde' | 'azul' | 'roja' | 'negra' | 'park';
export interface Node { x: number; z: number; /** semianchura */ h: number; /** altura del eje */ y: number; /** recorrido desde arriba */ s: number }
export interface Run { id: string; n: number; name: string; level: Level; path: Node[]; len: number; /** de dónde sale y adónde llega */ from: string; to: string }
export const COLOR: Record<Level, string> = { verde: '#1f8f4a', azul: '#1d5fae', roja: '#c0271d', negra: '#17191c', park: '#e07a12' };
export const LEVEL_NAME: Record<Level, string> = { verde: 'Muy fácil', azul: 'Fácil', roja: 'Difícil', negra: 'Muy difícil', park: 'Snowpark' };
type P = [x: number, z: number, h: number];
interface Def { id: string; n: number; name: string; level: Level; from: string; to: string; pts: P[]; /** desnivel añadido para dar carácter: z inicial, z máximo, z de bajada, z final, metros */ lift?: [number, number, number, number, number]; /** bañeras: z inicial, z final */ moguls?: [number, number] }
const DEFS: Def[] = [
  { id: 'enebros', n: 3, name: 'Los Enebros', level: 'verde', from: 'vaguada', to: 'mirador', pts: [[12, -26, 7], [60, -62, 7], [120, -92, 7], [158, -122, 7.5], [150, -158, 7.5], [108, -196, 7], [104, -232, 7], [160, -272, 7], [214, -310, 7.5], [222, -350, 7.5], [170, -392, 7], [142, -432, 7], [176, -480, 7], [236, -520, 7.5], [250, -556, 8]] },
  { id: 'mirador', n: 5, name: 'El Mirador', level: 'verde', from: 'enebros', to: 'vaguada', pts: [[250, -556, 8], [214, -600, 7.5], [158, -640, 7], [150, -676, 7], [200, -716, 7], [252, -756, 7.5], [250, -796, 7.5], [190, -840, 7], [128, -882, 7], [120, -920, 7], [168, -962, 7], [206, -1002, 7.5], [190, -1040, 7.5], [130, -1082, 7.5], [80, -1126, 8], [36, -1172, 9]] },
  { id: 'solana', n: 6, name: 'La Solana', level: 'azul', from: 'enebros', to: 'mirador', pts: [[220, -342, 8], [262, -376, 10], [300, -430, 12], [318, -520, 12], [304, -610, 12], [318, -700, 13], [300, -790, 12], [270, -870, 12], [262, -940, 11], [208, -1004, 9]] },
  { id: 'barranco', n: 7, name: 'El Barranco', level: 'roja', from: 'vaguada', to: 'vaguada', pts: [[-14, -32, 8], [-52, -84, 10], [-84, -160, 10], [-104, -250, 10], [-118, -340, 10], [-132, -430, 10], [-128, -530, 11], [-112, -630, 10], [-92, -720, 10], [-52, -806, 11]] },
  { id: 'canal', n: 4, name: 'La Canal', level: 'negra', from: 'barranco', to: 'vaguada', pts: [[-118, -338, 8], [-160, -384, 9], [-196, -450, 10], [-214, -540, 10], [-222, -640, 11], [-206, -740, 10], [-192, -840, 10], [-184, -930, 10], [-168, -1020, 11], [-126, -1110, 11], [-72, -1180, 12], [-20, -1234, 14]], lift: [-372, -450, -462, -560, 10], moguls: [-600, -720] },
  { id: 'tubo', n: 9, name: 'El Tubo', level: 'negra', from: 'canal', to: 'canal', pts: [[-214, -540, 8], [-256, -600, 8], [-284, -680, 8], [-290, -770, 8], [-272, -860, 9], [-230, -930, 9], [-184, -990, 9]], lift: [-572, -670, -684, -770, 9] },
  { id: 'loma', n: 10, name: 'La Loma', level: 'roja', from: 'solana', to: 'solana', pts: [[266, -380, 8], [308, -394, 9], [342, -440, 9], [355, -520, 9], [352, -610, 9], [360, -700, 9], [350, -790, 9], [324, -866, 9], [284, -918, 9], [261, -946, 9]], lift: [-430, -520, -536, -640, 8] },
  { id: 'umbria', n: 11, name: 'La Umbría', level: 'azul', from: 'vaguada', to: 'vaguada', pts: [[-38, -806, 8], [-58, -852, 8], [-68, -910, 8], [-72, -970, 8], [-74, -1040, 8], [-66, -1096, 8], [-44, -1146, 9], [-14, -1196, 10]] },
  { id: 'park', n: 8, name: 'Snowpark', level: 'park', from: 'vaguada', to: 'vaguada', pts: [[18, -136, 9], [-6, -182, 13], [-28, -238, 15], [-42, -310, 15], [-47, -390, 15], [-46, -470, 15], [-38, -540, 14], [-40, -600, 12]] },
];
const STEP = 3, CELL = 32, REACH = 42, BLEND = 17;
function dense(p: P[]): Node[] {
  const o: Node[] = []; for (let i = 0; i < p.length - 1; i++) { const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)], n = Math.max(1, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / STEP));
    for (let k = 0; k < n + (i === p.length - 2 ? 1 : 0); k++) { const t = k / n, t2 = t * t, t3 = t2 * t, q = (j: 0 | 1) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3); o.push({ x: q(0), z: q(1), h: lerp(b[2], c[2], t), y: 0, s: 0 }); } }
  for (let i = 1; i < o.length; i++) o[i].s = o[i - 1].s + Math.hypot(o[i].x - o[i - 1].x, o[i].z - o[i - 1].z); return o;
}
/** pistas talladas; la 1 y la 2 las añade `layout` */
export const CUT: Run[] = DEFS.map((d) => { const path = dense(d.pts); return { id: d.id, n: d.n, name: d.name, level: d.level, from: d.from, to: d.to, path, len: path.at(-1)!.s }; });
const grid = new Map<number, [number, number][]>();
CUT.forEach((r, ri) => r.path.forEach((p, i) => { const c = new Set<number>(); for (const a of [-REACH, -REACH / 2, 0, REACH / 2, REACH]) for (const b of [-REACH, -REACH / 2, 0, REACH / 2, REACH]) c.add(Math.floor((p.x + a) / CELL) * 4096 + Math.floor((p.z + b) / CELL)); for (const k of c) (grid.get(k) ?? grid.set(k, []).get(k)!).push([ri, i]); }));
/** pista más cercana en cada punto: distancia al eje, semianchura y altura del eje */
export interface Hit { run: number; d: number; h: number; y: number; s: number; /** lado: + derecha bajando */ side: number }
const hits: Hit[] = CUT.map((_, run) => ({ run, d: 0, h: 0, y: 0, s: 0, side: 0 })), best = CUT.map(() => [1e9, -1] as [number, number]);
const out: Hit[] = [];
export function runsNear(x: number, z: number): Hit[] {
  out.length = 0; const c = grid.get(Math.floor(x / CELL) * 4096 + Math.floor(z / CELL)); if (!c) return out; for (const b of best) { b[0] = 1e9; b[1] = -1; }
  for (const [r, i] of c) { const p = CUT[r].path[i], q = (p.x - x) ** 2 + (p.z - z) ** 2; if (q < best[r][0]) { best[r][0] = q; best[r][1] = i; } }
  for (let r = 0; r < CUT.length; r++) { const i = best[r][1]; if (i < 0 || best[r][0] > REACH * REACH) continue; const P = CUT[r].path, h = hits[r]; let D = 1e9;
    for (const j of [i - 1, i]) { const a = P[j], b = P[j + 1]; if (!a || !b) continue; const dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz, t = clamp01(((x - a.x) * dx + (z - a.z) * dz) / L2), qx = a.x + dx * t - x, qz = a.z + dz * t - z, d = Math.hypot(qx, qz); if (d < D) { D = d; h.d = d; h.h = lerp(a.h, b.h, t); h.y = lerp(a.y, b.y, t); h.s = lerp(a.s, b.s, t); h.side = ((x - a.x) * -dz + (z - a.z) * dx) > 0 ? 1 : -1; } }
    out.push(h); }
  return out;
}
/** Rasante: sigue el monte suavizado, siempre cuesta abajo, con el carácter de cada pista. `raw` es el terreno sin tallar. */
export function gradeRuns(raw: (x: number, z: number) => number) {
  const Y = new Map<string, number[]>();
  for (const [k, d] of DEFS.entries()) {
    const P = CUT[k].path, a = P.map((p) => raw(p.x, p.z)), y = P.map((p, i) => { let s = 0, w = 0; for (let j = Math.max(0, i - 14); j <= Math.min(P.length - 1, i + 14); j++) { const q = Math.exp(-(((P[j].s - p.s) / 20) ** 2)); s += a[j] * q; w += q; } return s / w; });
    const e0 = (i: number) => smoothstep(0, 24, P[i].s) * smoothstep(0, 24, CUT[k].len - P[i].s); P.forEach((p, i) => { y[i] = lerp(a[i], y[i], e0(i)); });
    // las fáciles reparten el desnivel; las difíciles conservan los muros del monte
    const even = { verde: 0.72, azul: 0.34, roja: 0.05, negra: 0, park: 0.55 }[d.level], a0 = y[0], a1 = y[y.length - 1]; P.forEach((p, i) => { y[i] = lerp(y[i], lerp(a0, a1, p.s / CUT[k].len), even); });
    if (d.lift) { const [z0, z1, z2, z3, m] = d.lift; P.forEach((p, i) => { y[i] += m * smoothstep(z0, z1, p.z) * (1 - smoothstep(z2, z3, p.z)); }); }
    // quien sale de otra pista tallada arranca a su altura, y quien llega acaba en la suya
    const join = (id: string, i: number) => { const r = CUT.findIndex((q) => q.id === id), v = Y.get(id); if (r < 0 || !v) return null; let b = 0, D = 1e9; CUT[r].path.forEach((q, j) => { const t = Math.hypot(q.x - P[i].x, q.z - P[i].z); if (t < D) { D = t; b = j; } }); return v[b]; };
    for (const [id, i0] of [[d.from, 0], [d.to, P.length - 1]] as const) { const v = join(id, i0); if (v === null) continue; const off = v - y[i0]; P.forEach((p, i) => { y[i] += off * (1 - smoothstep(0, 70, Math.abs(p.s - P[i0].s))); }); }
    const m = 0.06, end = P.length - 1; for (let i = end - 1; i > 0; i--) y[i] = Math.max(y[i], y[i + 1] + m * (P[i + 1].s - P[i].s)); for (let i = 1; i < end; i++) y[i] = Math.min(y[i], y[i - 1] - m * (P[i].s - P[i - 1].s)); for (let n = 0; n < 2; n++) for (let i = 1; i < end; i++) y[i] = (y[i - 1] + y[i] * 2 + y[i + 1]) / 4;
    P.forEach((p, i) => { p.y = y[i]; }); Y.set(d.id, y);
  }
}
/** Altura con las pistas talladas. `main`: distancia al borde de las pistas 1 y 2 y explanadas, que mandan dentro de las suyas. */
export function carve(x: number, z: number, y: number, main: number): number {
  const H = runsNear(x, z); if (!H.length) return y; let W = 0, A = 0, K = 0;
  for (const h of H) { const k = 1 - smoothstep(h.h - 0.5, h.h + BLEND, h.d); if (k <= 0) continue; const d = DEFS[h.run]; let c = h.y; if (d.moguls && h.d < h.h) c += 0.34 * Math.sin(h.s * 1.15 + h.side * h.d * 0.2) * Math.sin(h.side * h.d * 0.95 + h.s * 0.12) * smoothstep(0, 18, d.moguls[0] - z) * smoothstep(0, 18, z - d.moguls[1]) * smoothstep(h.h, h.h - 3, h.d); // bañeras
    if (d.level === 'park') c += parkSnow(h.s, h.side * h.d);
    c += (d.level === 'verde' ? 0.03 : 0.012) * h.side * h.d * Math.min(1, h.s / 40); const w = k * k; A += c * w; W += w; K = Math.max(K, k); }
  return W ? lerp(y, A / W, K * smoothstep(0, 11, main)) : y;
}
