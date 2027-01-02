/**
 * Diseño de la montaña: trazados, perfil de la bajada y función de altura.
 * Convención: metros, Y arriba, se baja hacia -Z, derecha = +X.
 */
import { clamp, clamp01, lerp, smoothstep } from '../core/math';
import { fbm2, noise2 } from '../core/noise';
import { alpsHeight } from './alps';
import { carve, CUT, gradeRuns, runsNear, type Node, type Run } from './runs';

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

/** Explanadas construidas: base de rescate, puesto médico del valle y estaciones de la telecabina. */
export interface Pad { x: number; z: number; hx: number; hz: number; blend: number; y: number; ax: number; az: number; /** caída de la explanada hacia el este */ gx?: number }
const pad = (x: number, z: number, hx: number, hz: number, blend: number, ax: number, az: number): Pad => ({ x, z, hx, hz, blend, ax, az, y: 0 });
export const BASE = pad(-48, 38, 30, 25, 18, -18, 32);
/** ala norte de la base, al mismo nivel */
export const ANNEX = pad(-58, 71, 17, 10, 11, -18, 32);
export const AID = pad(50, -1262, 20, 17, 16, 28, -1262);
export const LIFT_TOP = pad(62, 44, 10, 11, 12, 50, 44);
export const LIFT_BOT = pad(-66, -1292, 10, 11, 14, -52, -1292);
/** edificio de la estación del valle, junto a la nave de la telecabina y a su misma altura */
export const STN = pad(-87.3, -1291.5, 15, 16.5, 12, -52, -1292);
/** plaza delante del edificio: se llega esquiando o andando, sin árboles en medio */
export const stationFront = (x: number, z: number) => x > -108 && x < -50 && z > -1278 && z < -1244 - Math.max(0, -84 - x) * 0.5;
/** telesilla del Mirador: explanadas de llegada (arriba) y de embarque (abajo) */
export const CHAIR_TOP: Pad = { ...pad(246, -298, 25, 14, 14, 246, -298), gx: 0.05 };
export const CHAIR_BOT: Pad = { ...pad(219, -1030, 14, 14, 15, 211, -1026), gx: 0.02 };
/** centro de la polea de cada estación */
export const CHAIR = { top: { x: 262, z: -296 }, bot: { x: 222, z: -1033 } };
export const chairX = (z: number) => lerp(CHAIR.top.x, CHAIR.bot.x, (CHAIR.top.z - z) / (CHAIR.top.z - CHAIR.bot.z));
/** edificio central de la base: tres plantas, al este del ala norte */
export const HQ = pad(-22, 73, 15, 11, 12, -18, 32);
/** pueblo al pie de las pistas: plaza, hoteles y comercios; al otro lado de la carretera, el aparcamiento */
export const TOWN = pad(119, -1252, 43, 46, 24, 96, -1268);
export const PARKING = pad(112, -1346, 34, 17, 12, 100, -1346);
/** hospital comarcal, carretera arriba */
export const HOSP = pad(322, -1349, 25, 15, 12, 322, -1330);
/** restaurante de montaña, a un paseo de la llegada del telesilla y de la entrada a La Solana */
export const REFUGE = pad(304, -318, 17, 15, 14, 296, -322);
export const PADS = [REFUGE, BASE, ANNEX, HQ, AID, LIFT_TOP, LIFT_BOT, STN, CHAIR_TOP, CHAIR_BOT, TOWN, PARKING, HOSP];
/** accesos rodados: de la carretera a la plaza, al aparcamiento y al hospital */
export const DRIVES: [number, number, number, number, number][] = [[101, -1312, 101, -1292, 4.2], [101, -1318, 101, -1334, 4.2], [150, -1317, 150, -1292, 3.6], [309, -1324, 309, -1340, 4.4], [318, -1324, 318, -1336, 3.6], [333.5, -1324, 333.5, -1336, 3.6], [104, -1299.4, 147, -1299.4, 2.4], [70, -1254, 82, -1254, 3.4]];
export const driveAt = (x: number, z: number) => { let e = 1e9; if (z > -1240 || x < 60) return e; for (const [a, b, c, d, h] of DRIVES) { const dx = c - a, dz = d - b, t = clamp01(((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz)); e = Math.min(e, Math.hypot(a + dx * t - x, b + dz * t - z) - h); } return e; };
export const padY = (p: Pad, x: number) => p.y + (x - p.x) * (p.gx ?? 0);
const padDist = (p: Pad, x: number, z: number) => {
  const a = Math.abs(x - p.x) - p.hx, b = Math.abs(z - p.z) - p.hz;
  return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0);
};
/** Terraza junto a la telecabina de arriba: nieve pisada, casi llana, con la caída general del terreno. */
export const TERRACE = { ...pad(36, 32.5, 13.5, 12.5, 9, 36, 32), gx: 0, gz: 0 };
/** Rellano natural en la ladera oeste, lejos de la pista: cabe un helicóptero y se conserva algo de pendiente. */
export const LEDGE = { x: -106, z: -924, r: 9, blend: 13, clear: 16, y: 0, gx: 0, gz: 0 };
/** Línea de la telecabina: recta entre estaciones, cruza la pista por encima. */
export const liftX = (z: number) => lerp(LIFT_TOP.x, LIFT_BOT.x, (LIFT_TOP.z - z) / (LIFT_TOP.z - LIFT_BOT.z));
/** distancia lateral a la línea más cercana: por ahí el bosque va talado */
export const lineGap = (x: number, z: number) => Math.min(Math.abs(x - liftX(z)), z < CHAIR.top.z + 6 && z > CHAIR.bot.z - 6 ? Math.abs(x - chairX(z)) + 0.5 : 1e9);

/**
 * Carretera nevada del valle: entra por el este, da la vuelta en el fondo de la pista y para junto al puesto médico.
 * `ROAD_IN` acaba donde se detiene la ambulancia; `ROAD_OUT` sale de ahí y vuelve a la misma carretera.
 */
const RD: [number, number][] = [[383, -1318], [300, -1323], [212, -1313], [132, -1317], [84, -1311], [54, -1306]];
export const smooth = (p: [number, number][], step = 2) => { const o: [number, number][] = []; for (let i = 0; i < p.length - 1; i++) { const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)], n = Math.max(1, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / step)); for (let k = 0; k < n; k++) { const t = k / n, f = (q: 0 | 1) => b[q] + 0.5 * t * (c[q] - a[q] + t * (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q] + t * (3 * (b[q] - c[q]) + d[q] - a[q]))); o.push([f(0), f(1)]); } } o.push(p[p.length - 1]); return o; };
export const ROAD_IN = smooth([...RD, [32, -1311], [14, -1312], [0, -1305], [-3, -1296], [4, -1289.5], [14, -1288.6], [21, -1289]]);
export const ROAD_OUT = smooth([[21, -1289], [32, -1290.5], [44, -1298], ...[...RD].reverse()]);
const ROAD = [...ROAD_IN, ...ROAD_OUT.slice(0, 26)].map(([x, z]) => ({ x, z, y: 0 }));
/** punto de la carretera más cercano: distancia y altura de la calzada */
const near = { d: 1e9, y: 0 };
export function roadAt(x: number, z: number) {
  near.d = 1e9; if (z > -1268 || x < -24) return near;
  let a = 1e18, b = 1e18, ya = 0, yb = 0;
  for (const p of ROAD) { const q = (p.x - x) ** 2 + (p.z - z) ** 2; if (q < a) { b = a; yb = ya; a = q; ya = p.y; } else if (q < b) { b = q; yb = p.y; } }
  near.d = Math.sqrt(a); const k = Math.sqrt(b) + 1e-3; near.y = (ya * k + yb * near.d) / (k + near.d); return near;
}

/** Placas de hielo en la pista: donde el viento barre y donde más se frena. */
export function iceAt(x: number, z: number, groom: number) {
  const a = noise2(x * 0.045 + 31, z * 0.03 - 7) + noise2(x * 0.13, z * 0.09 + 5) * 0.35;
  return groom * smoothstep(0.42, 0.66, a) * smoothstep(-40, -110, z);
}

export interface Surface {
  /** 0 = nieve virgen, 1 = pista pisada */
  groom: number;
  /** distancia al borde de pista más cercano (negativa dentro) */
  edge: number;
  /** lo mismo, contando solo las pistas 1 y 2 y las explanadas */
  main: number;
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
  for (const p of PADS) if (Math.abs(x - p.x) < p.hx + 30 && Math.abs(z - p.z) < p.hz + 30) e = Math.min(e, padDist(p, x, z) - 1.5);
  if (Math.abs(x - TERRACE.x) < 40 && Math.abs(z - TERRACE.z) < 40) e = Math.min(e, padDist(TERRACE, x, z) - 1 + noise2(x * 0.2, z * 0.2) * 0.8);
  const rd = roadAt(x, z).d - 3.5; if (rd < 40) e = Math.min(e, rd + noise2(x * 0.09, z * 0.09) * 0.5);
  e = Math.min(e, driveAt(x, z)); out.main = e; if (carved) for (const h of runsNear(x, z)) e = Math.min(e, h.d - h.h + noise2(x * 0.1 + 7, z * 0.1) * 0.8);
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
  let y = naturalHeight(x, z, s); const A = TERRACE, da = padDist(A, x, z); if (da < A.blend) y = lerp(A.y + (x - A.x) * A.gx + (z - A.z) * A.gz + noise2(x * 0.4, z * 0.4) * 0.03, y, smoothstep(0, A.blend, da));
  for (const p of PADS) {
    const d = padDist(p, x, z);
    if (d < p.blend) y = lerp(padY(p, clamp(x, p.x - p.hx, p.x + p.hx)), y, smoothstep(0, p.blend, d));
  }
  const r = roadAt(x, z); if (r.d < 17) y = lerp(r.y + noise2(x * 0.3, z * 0.3) * 0.015, y, smoothstep(3.2, 17, r.d));
  const L = LEDGE, d = Math.hypot(x - L.x, z - L.z) - L.r; if (d < L.blend) y = lerp(L.y + (x - L.x) * L.gx + (z - L.z) * L.gz + noise2(x * 0.5, z * 0.5) * 0.02, y, smoothstep(0, L.blend, d));
  return y;
}

function naturalHeight(x: number, z: number, s: Surface): number {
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
  if (carved) y = carve(x, z, y, s.main);
  // nieve virgen algo más alta y cordón removido en el borde
  const b = s.edge - 0.7;
  y += (1 - s.groom) * 0.16 + Math.exp(-b * b * 0.9) * (0.13 + 0.1 * noise2(x * 0.5, z * 0.5));
  return y;
}
/** las pistas talladas se añaden cuando ya se conoce el monte sin ellas */
let carved = false;

/** Entorno: relieve real de los Alpes, fundido con la ladera jugable a lo largo de 700 m. */
export function farHeight(x: number, z: number): number {
  const d = areaDist(x, z), far = alpsHeight(x, z);
  if (d >= 760) return far;
  // detalle propio del monte en la transición, para que la costura no quede lisa
  const w = smoothstep(20, 760, d);
  return lerp(heightAt(x, z, tmp), far, w) + fbm2(x * 0.006, z * 0.006, 3) * 14 * w * (1 - w) * 4;
}
/** Distancia al rectángulo jugable. */
export const areaDist = (x: number, z: number) =>
  Math.hypot(Math.max(0, AREA.x0 - x, x - AREA.x0 - AREA.w), Math.max(0, z - AREA.z0 - AREA.d, AREA.z0 - z));
const tmp: Surface = { groom: 0, edge: 0, main: 0 };
{ // calzada: rasante suave, sin seguir cada ondulación del monte
  const raw = ROAD.map((p) => naturalHeight(p.x, p.z, tmp)); ROAD.forEach((p) => { let a = 0, w = 0; ROAD.forEach((q, j) => { const d = Math.hypot(q.x - p.x, q.z - p.z), k = Math.exp(-((d / (12 + 0.16 * Math.max(0, p.x - 40))) ** 2)); a += raw[j] * k; w += k; }); p.y = a / w; });
  const e = ROAD[0]; for (const p of ROAD) if (p.x > 90) { const t = (p.x - 90) / (e.x - 90); p.y = lerp(p.y, lerp(-3.3, e.y, t), 0.5 * smoothstep(0, 0.3, t)); }
}
for (const p of PADS) p.y = naturalHeight(p.ax, p.az, tmp);
TOWN.y = -0.7; PARKING.y = -2.9; HQ.y = BASE.y; HOSP.y = roadAt(322, -1322).y;
{ const A = TERRACE, h = (a: number, b: number) => naturalHeight(A.x + a, A.z + b, tmp); let n = 0, y = 0, gx = 0, gz = 0; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const q = h(i * 6, j * 6); n++; y += q; gx += q * i * 6; gz += q * j * 6; } gx /= 1800; gz /= 1800; const k = Math.min(1, 0.05 / Math.hypot(gx, gz)); A.y = y / n; A.gx = gx * k; A.gz = gz * k; }
{ const L = LEDGE, h = (a: number, b: number) => naturalHeight(L.x + a, L.z + b, tmp), gx = (h(9, 0) - h(-9, 0)) / 18, gz = (h(0, 9) - h(0, -9)) / 18, k = Math.min(1, 0.085 / Math.hypot(gx, gz)); L.gx = gx * k; L.gz = gz * k; L.y = (h(0, 0) * 2 + h(9, 0) + h(-9, 0) + h(0, 9) + h(0, -9)) / 6; }

// ---------- pistas talladas y catálogo completo
gradeRuns((x, z) => naturalHeight(x, z, tmp)); carved = true;
const along = (at: (z: number) => [number, number], z0: number, z1: number): Node[] => { const o: Node[] = []; for (let z = z0; z >= z1; z -= 3) { const [x, h] = at(z); o.push({ x, z, h, y: 0, s: o.length ? o[o.length - 1].s + Math.hypot(x - o[o.length - 1].x, 3) : 0 }); } return o; };
const own = (id: string, n: number, name: string, level: Run['level'], path: Node[], from: string, to: string): Run => ({ id, n, name, level, path, len: path[path.length - 1].s, from, to });
export const RUNS: Run[] = [own('vaguada', 1, 'La Vaguada', 'azul', along(pisteAt, 20, FINISH_Z), 'cima', 'valle'), own('variante', 2, 'La Variante', 'roja', along(trailAt, -372, -920), 'vaguada', 'vaguada'), ...CUT].sort((a, b) => a.n - b.n);

/** Sectores de patrulla: entre todos cubren la montaña entera, sin huecos ni solapes. */
export interface Sector { id: string; name: string; /** punto para el rótulo del plano */ x: number; z: number }
export const SECTORS: Sector[] = [{ id: 'cima', name: 'Cima', x: 210, z: -110 }, { id: 'centro', name: 'Centro', x: 96, z: -560 }, { id: 'este', name: 'Este', x: 236, z: -960 }, { id: 'oeste', name: 'Oeste', x: -335, z: -560 }, { id: 'valle', name: 'Valle', x: -270, z: -1230 }];
const EAST0 = 128, WEST0 = -88, TOP0 = -215, LOW0 = -1085;
export const SECTOR_LINES: [number, number, number, number][] = [[AREA.x0, TOP0, AREA.x0 + AREA.w, TOP0], [AREA.x0, LOW0, AREA.x0 + AREA.w, LOW0], [EAST0, TOP0, EAST0, LOW0], [WEST0, TOP0, WEST0, LOW0]];
export const sectorAt = (x: number, z: number): Sector => SECTORS[z > TOP0 ? 0 : z < LOW0 ? 4 : x > EAST0 ? 2 : x < WEST0 ? 3 : 1];
