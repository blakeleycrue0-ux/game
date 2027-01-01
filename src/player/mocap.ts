/** Lectura de las poses capturadas (clips.ts). Sin dependencias de dibujo: la física también las consulta. */
import { CLIPS, FPS, SCALE } from './clips';
export type Clip = keyof typeof CLIPS;
/** cómo ha quedado en el suelo: con algún esquí puesto, o libre de ellos */
export type Lie = 'esquis' | Clip;
export const W = 60;
const data = {} as Record<Clip, Float32Array>;
for (const k of Object.keys(CLIPS) as Clip[]) { const s = atob(CLIPS[k].d), a = new Float32Array(s.length / 2); for (let i = 0; i < a.length; i++) a[i] = (((s.charCodeAt(i * 2) | (s.charCodeAt(i * 2 + 1) << 8)) << 16) >> 16) / SCALE; data[k] = a; }
/** ritmo de reproducción: con botas y nieve, algo más despacio que en el estudio cuando la captura es muy ágil */
const RATE: Record<Clip, number> = { prono: 0.95, lado: 1.25, supino: 1.0, sentado: 0.95 };
export const length = (l: Lie) => (l === 'esquis' ? 3.6 : (CLIPS[l].n - 1) / FPS / RATE[l]);
/** fila interpolada en el instante u (0..1) */
export function row(c: Clip, u: number, out: Float32Array) { const a = data[c], n = CLIPS[c].n, f = Math.max(0, Math.min(1, u)) * (n - 1), i = Math.min(n - 2, f | 0), t = f - i; for (let k = 0; k < W; k++) out[k] = a[i * W + k] * (1 - t) + a[(i + 1) * W + k] * t; return out; }
const R = new Float32Array(W);
/** recorrido del cuerpo desde el suelo hasta quedar de pie (x derecha, z atrás), respecto al final */
export function travel(c: Clip, u: number): [number, number] { row(c, u, R); return [R[57], R[59]]; }
