/**
 * Diseño de la montaña: trazados, perfil de la bajada y función de altura.
 * Convención: metros, Y arriba, se baja hacia -Z, derecha = +X.
 */
import { clamp01, lerp, smoothstep } from '../core/math';
import { fbm2, noise2, ridged2 } from '../core/noise';

/** Zona jugable de alta resolución. */
export const AREA = { x0: -384, z0: -1376, w: 768, d: 1472 };
export const START = { x: 0, z: 25 };
export const FINISH_Z = -1232;

type P = [z: number, x: number, half: number];

export const PISTE: P[] = [
  [110, 0, 20], [40, 0, 20], [-40, 2, 18], [-130, 20, 15], [-230, 52, 15], [-330, 60, 17], [-420, 34, 18],
  [-520, -14, 18], [-630, -52, 14], [-740, -58, 13], [-850, -20, 14], [-950, 26, 17],
  [-1050, 40, 18], [-1140, 20, 20], [-1230, 0, 28], [-1320, 0, 36], [-1420, 0, 38],
];
/** Variante estrecha por el bosque. Fuera de este rango de z no existe. */
export const TRAIL: P[] = [
  [-372, 52, 7], [-430, 76, 6.5], [-510, 104, 5.6], [-600, 122, 5], [-690, 108, 5], [-770, 88, 5.6],
  [-850, 74, 5.4], [-920, 44, 7],
];

function sample(pts: P[], z: number): [number, number] {
  const n = pts.length;
  if (z >= pts[0][0]) return [pts[0][1], pts[0][2]];
  if (z <= pts[n - 1][0]) return [pts[n - 1][1], pts[n - 1][2]];
  let i = 0;
  while (z < pts[i + 1][0]) i++;
  const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n - 1, i + 2)];
  const h = p2[0] - p1[0], t = (z - p1[0]) / h, t2 = t * t, t3 = t2 * t;
  const m1 = ((p2[1] - p0[1]) / (p2[0] - p0[0])) * h, m2 = ((p3[1] - p1[1]) / (p3[0] - p1[0])) * h;
  const x = (2 * t3 - 3 * t2 + 1) * p1[1] + (t3 - 2 * t2 + t) * m1 + (3 * t2 - 2 * t3) * p2[1] + (t3 - t2) * m2;
  return [x, lerp(p1[2], p2[2], t * t * (3 - 2 * t))];
}

export const pisteAt = (z: number) => sample(PISTE, z);
export const trailAt = (z: number) => sample(TRAIL, z);
export const trailExists = (z: number) => smoothstep(-366, -384, z) * smoothstep(-926, -905, z);

/** Pendiente (dy/dz) a lo largo de la bajada: palas, rellanos y cambios de rasante. */
const SLOPES: [number, number][] = [
  [200, -0.3], [70, -0.12], [30, 0.03], [8, 0.1], [-25, 0.26], [-90, 0.31], [-170, 0.27], [-215, 0.15], [-245, 0.36],
  [-330, 0.32], [-385, 0.17], [-430, 0.2], [-470, 0.4], [-560, 0.36], [-610, 0.17], [-640, 0.33], [-740, 0.28],
  [-785, 0.13], [-815, 0.42], [-890, 0.35], [-950, 0.24], [-1000, 0.33], [-1090, 0.29], [-1160, 0.2],
  [-1225, 0.09], [-1290, 0.045], [-1400, 0.05], [-1600, 0.16], [-2100, 0.1], [-2500, 0.02], [-9000, 0],
];
const PROF_Z0 = 200, PROF_STEP = 4, PROF_N = 2300;
const PROFILE = new Float32Array(PROF_N);
{
  let y = 0, k = 0;
  for (let i = 0; i < PROF_N; i++) {
    const z = PROF_Z0 - i * PROF_STEP;
    while (k < SLOPES.length - 2 && z < SLOPES[k + 1][0]) k++;
    const t = clamp01((z - SLOPES[k][0]) / (SLOPES[k + 1][0] - SLOPES[k][0]));
    PROFILE[i] = y;
    y -= lerp(SLOPES[k][1], SLOPES[k + 1][1], t * t * (3 - 2 * t)) * PROF_STEP;
  }
  const y0 = PROFILE[Math.round((PROF_Z0 - FINISH_Z) / PROF_STEP)];
  for (let i = 0; i < PROF_N; i++) PROFILE[i] -= y0;
}
export function profile(z: number) {
  const f = Math.max(0, Math.min(PROF_N - 2, (PROF_Z0 - z) / PROF_STEP));
  const i = Math.floor(f), t = f - i;
  // Hermite para que no se noten los tramos
  const a = PROFILE[Math.max(0, i - 1)], b = PROFILE[i], c = PROFILE[i + 1], d = PROFILE[Math.min(PROF_N - 1, i + 2)];
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
}

export interface Surface {
  /** 0 = nieve virgen, 1 = pista pisada */
  groom: number;
  /** distancia al borde de pista más cercano (negativa dentro) */
  edge: number;
}

export function surfaceAt(x: number, z: number, out: Surface): Surface {
  const [cx, hw] = pisteAt(z);
  let e = Math.abs(x - cx) - hw;
  // borde irregular, como lo deja una pisapistas
  e += noise2(z * 0.045, 3.7) * 1.6 + noise2(x * 0.11, z * 0.11) * 0.7;
  const te = trailExists(z);
  if (te > 0) {
    const [tx, th] = trailAt(z);
    const t = Math.abs(x - tx) - th * te + noise2(z * 0.09, 11.2) * 0.9;
    e = Math.min(e, t);
  }
  out.edge = e;
  out.groom = smoothstep(0.9, -0.9, e);
  return out;
}

/** Macro-relieve compartido por la zona jugable y el entorno lejano. */
function macro(x: number, z: number) {
  let y = profile(z);
  const [cx] = pisteAt(z);
  const ax = Math.abs(x - cx * 0.6);
  // Arriba es una loma abierta; más abajo la pista discurre por una vaguada arbolada.
  const valley = smoothstep(-60, -420, z);
  const s = Math.max(0, ax - 55);
  const fall = -0.0011 * s * s * smoothstep(420, 0, s) - 0.16 * s * smoothstep(0, 60, s);
  const rise = 46 * smoothstep(25, 330, s) + 0.10 * Math.max(0, s - 260);
  const lower = smoothstep(-1250, -1700, z);
  y += lerp(fall, rise * (1 - 0.75 * lower), valley);
  return y;
}

export const KICKERS = [
  { x: 48, z: -292, h: 0.9, len: 9, w: 5 },
  { x: -34, z: -566, h: 1.15, len: 10, w: 5.5 },
  { x: -48, z: -824, h: 0.95, len: 9, w: 5 },
  { x: 34, z: -1016, h: 1.2, len: 10, w: 6 },
  { x: 119, z: -640, h: 0.7, len: 7, w: 4 },
  { x: -8, z: -356, h: 1.2, len: 9, w: 6 },
];

export function heightAt(x: number, z: number, s: Surface): number {
  surfaceAt(x, z, s);
  let y = macro(x, z);
  const off = smoothstep(-2, 26, s.edge);
  // ondulación amplia: afecta a todo, incluida la pista (peraltes y contrapendientes suaves)
  y += fbm2(x * 0.0062 + 4.1, z * 0.0062, 2) * lerp(3.4, 9.5, off);
  y += noise2(x * 0.021 + 9, z * 0.021) * lerp(0.55, 2.3, off);
  if (off > 0) {
    y += off * (fbm2(x * 0.055, z * 0.055 + 40, 3) * 0.95);
    // afloramientos: escalones bruscos en el fuera de pista
    const c = noise2(x * 0.013 - 30, z * 0.013 + 12);
    y += off * smoothstep(0.42, 0.62, c) * 4.2;
  }
  // rugosidad menor: la pista está casi lisa
  y += noise2(x * 0.17, z * 0.17) * lerp(0.03, 0.17, 1 - s.groom);
  // resaltes para saltar, siempre en un lado: se pueden esquivar
  for (const k of KICKERS) {
    // rampa cóncava de entrada, labio en k.z y recepción a favor de pendiente
    const u = k.z - z, dx = Math.abs(x - k.x) / k.w;
    if (u < -k.len || u > 5 || dx > 1) continue;
    const t = (u + k.len) / k.len;
    y += k.h * (u < 0 ? t * t : 1 - smoothstep(0, 5, u)) * smoothstep(1, 0.6, dx);
  }
  // nieve virgen algo más alta y cordón removido en el borde
  const b = s.edge - 0.7;
  y += (1 - s.groom) * 0.16 + Math.exp(-b * b * 0.9) * (0.13 + 0.1 * noise2(x * 0.5, z * 0.5));
  return y;
}

/** Altura del entorno lejano (cordilleras y fondo de valle). */
export function farHeight(x: number, z: number): number {
  const dx = x * 0.9, dz = z + 900;
  const d = Math.sqrt(dx * dx + dz * dz);
  // distancia al rectángulo jugable: garantiza continuidad en la costura
  const ox = Math.max(0, Math.abs(x) - 384), oz = Math.max(0, z - 96, -1376 - z);
  const near = smoothstep(40, 1000, Math.sqrt(ox * ox + oz * oz));
  let far = -130 + 26 * noise2(x * 0.0012, z * 0.0012);
  const m = smoothstep(1700, 6400, d);
  const warp = noise2(x * 0.0003 + 7, z * 0.0003) * 700;
  const r = ridged2((x + warp) * 0.00026 + 2.4, (z - warp) * 0.00026 + 0.7, 7);
  far += m * (Math.pow(r, 2.2) * 2050 + r * 160);
  // contrafuertes y canales: detalle que se lee a contraluz
  far += m * (1 - Math.abs(noise2(x * 0.0016 + 3, z * 0.0016))) * r * 150;
  far += smoothstep(1100, 2400, d) * (1 - m) * fbm2(x * 0.0021, z * 0.0021, 4) * 90;
  if (near >= 1) return far;
  return lerp(heightAt(x, z, tmp), far, near);
}
const tmp: Surface = { groom: 0, edge: 0 };

