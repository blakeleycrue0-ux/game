/** Bajadas completas de la cima al valle, encadenando pistas. Todo el trazado baja siempre en Z, así que basta una tabla por metro. */
import { clamp, clamp01, lerp, smoothstep } from '../core/math';
import { FINISH_Z, pisteAt, RUNS } from './layout';
import { DROP_IN, LANES } from './park';
import type { Run } from './runs';


export interface Route { id: string; /** pistas por las que pasa, además de la 1 */ runs: string[]; /** nivel mínimo: 0 principiante, 1 medio, 2 experto */ level: number; x: Float32Array; h: Float32Array; /** pista en cada metro */ on: Uint8Array; /** línea del parque */ lane: number }
const Z0 = 40, N = Math.ceil(Z0 - FINISH_Z + 80), at = (z: number) => clamp(Z0 - z, 0, N - 1.001);
function make(id: string, runs: string[], level: number, lane = -1): Route {
  const x = new Float32Array(N), h = new Float32Array(N), on = new Uint8Array(N);
  for (let i = 0; i < N; i++) { const [a, b] = pisteAt(Z0 - i); x[i] = a; h[i] = b; on[i] = 1; }
  let prev: Run | null = null;
  for (const r of runs) { const R = RUNS.find((q) => q.id === r)!, P = R.path, i0 = Math.ceil(Z0 - (prev?.to === r ? prev.path[prev.path.length - 1].z : P[0].z)); let k = 1; prev = R;
    for (let i = i0; i <= Z0 - P[P.length - 1].z; i++) { const z = Z0 - i; while (k < P.length - 1 && P[k].z > z) k++; const a = P[k - 1], b = P[k], t = clamp01((a.z - z) / Math.max(1e-3, a.z - b.z)), L = Math.hypot(b.x - a.x, b.z - a.z) / Math.max(0.3, a.z - b.z); x[i] = lerp(a.x, b.x, t) + (lane >= 0 && r === 'park' ? LANES[lane] * smoothstep(12, DROP_IN + 14, lerp(a.s, b.s, t)) * L : 0); h[i] = lerp(a.h, b.h, t) * Math.min(L, 1.7); on[i] = R.n; } }
  // enlaces sin esquinas: al salir de una pista y al volver a la 1
  const s = x.slice(); for (let n = 0; n < 2; n++) { for (let i = 0; i < N; i++) { let a = 0, w = 0; for (let j = -7; j <= 7; j++) { const q = clamp(i + j, 0, N - 1), g = 8 - Math.abs(j); a += x[q] * g; w += g; } s[i] = a / w; } x.set(s); }
  return { id, runs, level, x, h, on, lane };
}
export const ROUTES: Route[] = [
  make('vaguada', [], 1), make('enebros', ['enebros', 'mirador'], 0), make('solana', ['enebros', 'solana', 'mirador'], 1), make('variante', ['variante'], 2),
  make('loma', ['enebros', 'solana', 'mirador', 'loma'], 2), make('umbria', ['umbria'], 1),
  make('barranco', ['barranco'], 2), make('canal', ['barranco', 'canal'], 2), make('tubo', ['barranco', 'canal', 'tubo'], 2), make('parkS', ['park'], 1, 0), make('parkM', ['park'], 1, 1), make('parkL', ['park'], 2, 2),
];
/** centro y semianchura (medida en X) de la bajada a una altura */
export function routeAt(r: Route, z: number): [number, number] { const q = at(z), i = q | 0, t = q - i; return [lerp(r.x[i], r.x[i + 1], t), lerp(r.h[i], r.h[i + 1], t)]; }
/** cuánto se cruza la bajada en ese punto: dx por metro de Z */
export const leanAt = (r: Route, z: number) => { const a = routeAt(r, z)[0], b = routeAt(r, z - 4)[0]; return (b - a) / 4; };
export const runOn = (r: Route, z: number) => r.on[at(z) | 0];
/** Qué bajada toca: depende de quién es y de la vuelta que lleva, para que un grupo entero elija la misma. */
export function pickRoute(level: number, kind: string, id: number, lap: number, shut: ReadonlySet<string>): Route {
  const ok = ROUTES.filter((r) => !r.runs.some((q) => shut.has(q))), by = (ids: string[]) => ids.map((i) => ok.find((r) => r.id === i)).filter((r): r is Route => !!r);
  const L = level === 0 || kind === 'clase' || kind === 'familia' ? by(['enebros', 'vaguada', 'enebros', 'solana']) : level === 1 ? by(['vaguada', 'solana', 'parkS', 'umbria', 'enebros', 'umbria', 'parkM']) : by(['barranco', 'parkL', 'canal', 'variante', 'loma', 'tubo', 'umbria', 'parkM']);
  return L.length ? L[(id * 13 + lap * 5) % L.length] : ROUTES[0];
}
