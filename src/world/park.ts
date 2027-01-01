/**
 * Snowpark. Tres líneas de dificultad dentro de la pista 8: izquierda pequeña, centro media, derecha grande.
 * Los saltos y las rampas son nieve (parte del relieve); cajones, barandillas y tubos son piezas con física propia (`rails.ts`).
 */
import { clamp01, smoothstep } from '../core/math';

export type Lane = 0 | 1 | 2;
export const LANES = [-9, 0, 9.5] as const, LANE_NAME = ['Pequeña', 'Media', 'Grande'] as const;
export interface Jump { s: number; lane: Lane; /** altura del labio */ H: number; /** longitud de rampa, mesa y recepción */ R: number; D: number; L: number; /** semianchura */ w: number }
const J = [{ H: 0.7, R: 5.5, D: 3, L: 8, w: 2.7 }, { H: 1.5, R: 8.5, D: 6, L: 15, w: 3.2 }, { H: 2.5, R: 12, D: 10.5, L: 23, w: 3.9 }];
/** `s`: principio de la rampa, en metros desde el comienzo del parque */
export const JUMPS: Jump[] = [112, 226, 344].flatMap((s) => J.map((j, k) => ({ ...j, s: s + [4, 2, 0][k], lane: k as Lane })));
export type RailKind = 'cajon' | 'barandilla' | 'tubo';
export interface Piece { s: number; lane: Lane; kind: RailKind; name: string; /** largo, ancho útil y altura sobre la nieve */ len: number; w: number; h: number; /** forma: recta, quebrada hacia abajo, arcoíris o curva */ shape: 'recta' | 'descendente' | 'arcoiris' | 'curva'; col: number }
export const PIECES: Piece[] = [
  { s: 62, lane: 0, kind: 'cajon', name: 'Cajón ancho', len: 5, w: 0.62, h: 0.30, shape: 'recta', col: 0xd9a21c },
  { s: 60, lane: 1, kind: 'cajon', name: 'Cajón arcoíris', len: 7, w: 0.50, h: 0.36, shape: 'arcoiris', col: 0x2f6f9f },
  { s: 58, lane: 2, kind: 'barandilla', name: 'Barandilla recta', len: 8, w: 0.11, h: 0.50, shape: 'recta', col: 0xb3261e },
  { s: 180, lane: 0, kind: 'cajon', name: 'Cajón largo', len: 8, w: 0.50, h: 0.34, shape: 'recta', col: 0x2f8f6a },
  { s: 180, lane: 1, kind: 'tubo', name: 'Tubo redondo', len: 9, w: 0.32, h: 0.52, shape: 'recta', col: 0x8d959c },
  { s: 180, lane: 2, kind: 'barandilla', name: 'Barandilla quebrada', len: 11, w: 0.11, h: 0.62, shape: 'descendente', col: 0xd07a14 },
  { s: 300, lane: 0, kind: 'tubo', name: 'Tubo bajo', len: 6, w: 0.40, h: 0.34, shape: 'recta', col: 0x3a6ea5 },
  { s: 300, lane: 1, kind: 'barandilla', name: 'Barandilla arcoíris', len: 9, w: 0.11, h: 0.45, shape: 'arcoiris', col: 0x7a3f8f },
  { s: 302, lane: 2, kind: 'barandilla', name: 'Barandilla curva', len: 11, w: 0.13, h: 0.52, shape: 'curva', col: 0xc8c9c6 },
  { s: 418, lane: 0, kind: 'cajon', name: 'Cajón final', len: 6, w: 0.62, h: 0.32, shape: 'recta', col: 0xb3261e },
  { s: 418, lane: 1, kind: 'cajon', name: 'Cajón quebrado', len: 9, w: 0.46, h: 0.44, shape: 'descendente', col: 0x23262a },
  { s: 418, lane: 2, kind: 'tubo', name: 'Tubo grande', len: 8, w: 0.46, h: 0.80, shape: 'recta', col: 0x5d666e },
];
/** rampa de nieve delante de cada pieza: largo, y hueco hasta el hierro */
export const rampOf = (p: Piece) => ({ len: 3 + p.h * 3.4, gap: 0.35 });
/** dónde se espera turno antes de bajar */
export const DROP_IN = 26;
/** Nieve añadida a la pista en un punto: `s` recorrido, `u` lateral (+ derecha). */
export function parkSnow(s: number, u: number): number {
  let y = 0;
  for (const j of JUMPS) {
    const a = s - j.s, d = Math.abs(u - LANES[j.lane]); if (a < 0 || a > j.R + j.D + j.L || d > j.w + 2.2) continue;
    const b = a < j.R ? j.H * (a / j.R) ** 1.85 : a < j.R + 1 ? j.H - 0.22 * (a - j.R) : a < j.R + j.D ? j.H - 0.22 : (j.H - 0.22) * (1 - smoothstep(0, 1, (a - j.R - j.D) / j.L) * 0.5 - 0.5 * clamp01((a - j.R - j.D) / j.L));
    y = Math.max(y, b * (1 - smoothstep(j.w, j.w + 2.2, d)));
  }
  for (const p of PIECES) { const r = rampOf(p), a = s - (p.s - r.gap - r.len), d = Math.abs(u - LANES[p.lane]); if (a < 0 || a > r.len + 0.5 || d > 2) continue; y = Math.max(y, (p.h - 0.03) * Math.min(1, a / r.len) ** 1.3 * (1 - smoothstep(0.9, 2, d))); }
  return y;
}
