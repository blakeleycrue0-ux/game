/** Base de rescate (exterior e interior transitable), garaje, helipuerto y puesto médico del valle. */
import * as THREE from 'three';
import { Builder, M, structMaterial, type Aabb, type P3 } from './build';
import { AID, BASE, LIFT_BOT, LIFT_TOP, STN } from './layout';
import { bakeFloors } from './floorao';
import { buildChair } from './chair';
import { buildLift } from './lift';
import { buildStation, STN_HALF } from './station';
import { buildWing, LINK, WING } from './wing';
import { SIGN } from './signs';
import { furnish } from './furnish';
import { G } from '../shaders';
import type { HeightField } from './terrain';

const C = { wood: 0x6b4630, dark: 0x33261d, stone: 0x8a8580, white: 0xe6e2da, plaster: 0xcfc6b8, red: 0xa3170f, steel: 0x8d9299, black: 0x15171a, floor: 0x5d5f62, pine: 0xa87e52, navy: 0x25303c, green: 0x49624e, grey: 0x54585e };
/** Interior: hall, enfermería y descanso. */
export const ROOM = { x0: -64, x1: -46, z0: 34, z1: 46, h: 3.25, floor: 0.08 };
export const DOOR = { x: -46, z: 40, w: 2.1 };
export const GAR = { x0: -61, x1: -46, z0: 46.4, z1: 55.4, h: 3.9 };
/** helipuerto elevado: `y` es la altura de la plataforma y `x1` el pie de la rampa, que sube desde el este */
export const PAD_H = { x: -64, z: 21.8, r: 8, y: 1.5, x1: -43.4, w: 1.7 };
/** altura de la rampa del helipuerto sobre la explanada */
export const rampY = (x: number) => PAD_H.y * Math.max(0, Math.min(1, (PAD_H.x1 - x) / (PAD_H.x1 - PAD_H.x - PAD_H.r + 0.1)));
/** paso interior de la sala de descanso al garaje */
const PASS = { a: -56.62, b: -55.42 };
const T = 0.3;

type Hole = { a: number; b: number; y0: number; y1: number; door?: boolean };
/** Muro a lo largo de un eje, con huecos. `out`/`inn`: acabado de cada cara. */
export function wall(b: Builder, g: Builder, axis: 'x' | 'z', at: number, t: number, from: number, to: number, y0: number, y1: number, holes: Hole[], skin: (y0: number, y1: number, side: 0 | 1) => [number, number], outside: 0 | 1 | 2, frame = C.white) {
  const slab = (a: number, c: number, l: number, h: number, solid: boolean) => {
    if (c - a < 0.01 || h - l < 0.01) return;
    const cuts = [l, ...(l < 0.95 && h > 0.95 ? [0.95] : []), h];
    for (let i = 0; i < cuts.length - 1; i++) {
      const [lo, hi] = [cuts[i], cuts[i + 1]], s0 = skin(lo, hi, 0), s1 = skin(lo, hi, 1), p0 = at - (outside === 0 && hi <= 0.95 ? 0.06 : 0), p1 = at + t + (outside === 1 && hi <= 0.95 ? 0.06 : 0);
      if (axis === 'x') { b.box(a, lo, p0, c, hi, p1, s0[0], s0[1], false, 's'); b.quad([a, lo, p1], [c, lo, p1], [c, hi, p1], [a, hi, p1], s1[0], s1[1]); }
      else { b.box(p0, lo, a, p1, hi, c, s0[0], s0[1], false, 'e'); b.quad([p1, lo, c], [p1, lo, a], [p1, hi, a], [p1, hi, c], s1[0], s1[1]); }
    }
    if (solid) b.solid.push(axis === 'x' ? { x0: a, x1: c, y0: l, y1: h, z0: at, z1: at + t } : { x0: at, x1: at + t, y0: l, y1: h, z0: a, z1: c });
  };
  let p = from;
  for (const h of [...holes].sort((m, n) => m.a - n.a)) {
    slab(p, h.a, y0, y1, true);
    slab(h.a, h.b, y0, h.y0, true); slab(h.a, h.b, h.y1, y1, true);
    // marco y cristal
    const f = 0.075, d0 = at - 0.045, d1 = at + t + 0.045, B = (a: number, c: number, l: number, k: number) => axis === 'x' ? b.box(a, l, d0, c, k, d1, M.paint, frame) : b.box(d0, l, a, d1, k, c, M.paint, frame);
    B(h.a - f, h.a, h.y0 - (h.door ? 0 : f), h.y1 + f); B(h.b, h.b + f, h.y0 - (h.door ? 0 : f), h.y1 + f); B(h.a, h.b, h.y1, h.y1 + f);
    if (!h.door) {
      B(h.a, h.b, h.y0 - f, h.y0); const m = at + t / 2, w = 0.025;
      const bar = (a: number, c: number, l: number, k: number) => axis === 'x' ? b.box(a, l, m - w, c, k, m + w, M.paint, frame) : b.box(m - w, l, a, m + w, k, c, M.paint, frame);
      if (h.b - h.a > 1.3) bar((h.a + h.b) / 2 - w, (h.a + h.b) / 2 + w, h.y0, h.y1);
      if (axis === 'x') g.quad([h.a, h.y0, m], [h.b, h.y0, m], [h.b, h.y1, m], [h.a, h.y1, m], M.glass, 0xffffff);
      else g.quad([m, h.y0, h.b], [m, h.y0, h.a], [m, h.y1, h.a], [m, h.y1, h.b], M.glass, 0xffffff);
      b.solid.push(axis === 'x' ? { x0: h.a, x1: h.b, y0: h.y0, y1: h.y1, z0: at, z1: at + t } : { x0: at, x1: at + t, y0: h.y0, y1: h.y1, z0: h.a, z1: h.b });
    }
    p = h.b;
  }
  slab(p, to, y0, y1, true);
}

/** Cubierta a dos aguas con cumbrera en X, aleros, vigas vistas y nieve encima. */
export function gable(b: Builder, x0: number, x1: number, z0: number, z1: number, eave: number, rise: number, over: number, snow: number) {
  const zc = (z0 + z1) / 2, hw = (z1 - z0) / 2, k = rise / hw, X0 = x0 - over * 0.7, X1 = x1 + over, Z0 = z0 - over, Z1 = z1 + over, Y = (z: number) => eave + rise - Math.abs(z - zc) * k, t = 0.20;
  for (const [a, c] of [[Z0, zc], [zc, Z1]] as const) {
    const ya = Y(a), yc = Y(c);
    b.quad([X0, ya, a], [X0, yc, c], [X1, yc, c], [X1, ya, a], M.planks, C.dark); b.quad([X0, ya, c > zc ? a : a], [X1, ya, a], [X1, yc, c], [X0, yc, c], M.planks, C.dark);
    const n = Math.sign(a - zc + c - zc);
    // canto y cara superior
    b.quad([X1, ya, a], [X1, yc, c], [X1, yc + t, c], [X1, ya + t, a], M.planks, C.dark); b.quad([X1, yc, c], [X1, ya, a], [X1, ya + t, a], [X1, yc + t, c], M.planks, C.dark);
    b.quad([X0, yc, c], [X0, ya, a], [X0, ya + t, a], [X0, yc + t, c], M.planks, C.dark); b.quad([X0, ya, a], [X0, yc, c], [X0, yc + t, c], [X0, ya + t, a], M.planks, C.dark);
    const e = n < 0 ? a : c, ye = Y(e);
    if (n < 0) b.quad([X1, ye, e], [X0, ye, e], [X0, ye + t, e], [X1, ye + t, e], M.planks, C.dark); else b.quad([X0, ye, e], [X1, ye, e], [X1, ye + t, e], [X0, ye + t, e], M.planks, C.dark);
    for (let x = X0 + 0.5; x < X1; x += 1.35) { b.quad([x - 0.06, ya - 0.14, a], [x + 0.06, ya - 0.14, a], [x + 0.06, yc - 0.14, c], [x - 0.06, yc - 0.14, c], M.planks, C.dark); const s = (xx: number, d: number) => d > 0 ? b.quad([xx, ya - 0.14, a], [xx, yc - 0.14, c], [xx, yc, c], [xx, ya, a], M.planks, C.dark) : b.quad([xx, yc - 0.14, c], [xx, ya - 0.14, a], [xx, ya, a], [xx, yc, c], M.planks, C.dark); s(x - 0.06, 1); s(x + 0.06, -1); s(x - 0.06, -1); s(x + 0.06, 1); }
  }
  b.drift(X0 - 0.06, Z0 - 0.08, X1 + 0.06, Z1 + 0.08, (_x, z) => Y(z) + t - 0.05 - 0.10 * Math.exp(-((z - zc) ** 2) * 3), snow, 18, 26);
  // testeros
  for (const [x, d] of [[x0, -1], [x1, 1]] as const) {
    const n: P3 = [d, 0, 0], a = b.vert([x, eave, z0], n, C.wood, M.boards), c = b.vert([x, eave, z1], n, C.wood, M.boards), e = b.vert([x, eave + rise, zc], n, C.wood, M.boards);
    d > 0 ? b.tri(c, a, e) : b.tri(a, c, e);
  }
  b.solid.push({ x0: X0, x1: X1, z0: Z0, z1: Z1, y0: eave, y1: eave + rise + snow });
}

export interface Spot { id: string; x: number; z: number; y?: number; r: number; label: string }
/** Puntos con los que se puede interactuar. Todos hacen algo (ver game/base actions). */
export const SPOTS: Spot[] = [
  { id: 'map', x: -51, z: 35.4, r: 1.7, label: 'Ver el plano' },
  { id: 'radio', x: -53.6, z: 40, r: 1.6, label: 'Usar la emisora' },
  { id: 'locker', x: -52.8, z: 44.7, r: 1.5, label: 'Abrir tu taquilla' },
  { id: 'stock', x: -48.2, z: 44.7, r: 1.5, label: 'Coger material' },
  { id: 'nurse', x: -59.6, z: 37.2, r: 2.0, label: 'Pasar por la enfermería' },
  { id: 'rest', x: -60.4, z: 43.2, r: 2.0, label: 'Descansar un rato' },
];

export function buildBase(f: HeightField, sign: THREE.Texture) {
  const b = new Builder(), g = new Builder(), R = ROOM, fl = R.floor;
  // ---------------------------------------------------------------- casa
  const ext = (side: 0 | 1) => (y0: number, _y1: number, s: 0 | 1): [number, number] => s === side ? (y0 < 0.95 ? [M.stone, C.stone] : [M.boards, C.wood]) : (y0 < 0.95 ? [M.boards, C.pine] : [M.plaster, C.plaster]);
  const inn = (y0: number): [number, number] => y0 < 0.95 ? [M.boards, C.pine] : [M.plaster, C.plaster];
  const H = R.h + fl, win = (a: number, bb: number, y0 = 1.05, y1 = 2.45): Hole => ({ a, b: bb, y0, y1 });
  wall(b, g, 'z', R.x1, T, R.z0 - T, R.z1 + T, 0, H + 0.25, [{ a: DOOR.z - DOOR.w / 2, b: DOOR.z + DOOR.w / 2, y0: 0, y1: 2.45, door: true }, win(35, 37.6), win(42.4, 45)], ext(1), 1);
  wall(b, g, 'z', R.x0 - T, T, R.z0 - T, R.z1 + T, 0, H + 0.25, [win(36, 38), win(42, 44)], ext(0), 0);
  wall(b, g, 'x', R.z0 - T, T, R.x0, R.x1, 0, H + 0.25, [win(-61.8, -59.4), win(-54.4, -53.2)], ext(0), 0);
  wall(b, g, 'x', R.z1, T, R.x0, R.x1, 0, H + 0.25, [win(-62.6, -61.2), { ...PASS, y0: 0, y1: 2.3, door: true }], ext(1), 1); b.box(PASS.a, 0, R.z1 - 0.02, PASS.b, fl, GAR.z0 + 0.02, M.metal, 0x8d9299);
  // tabiques
  wall(b, g, 'z', -55.12, 0.12, R.z0, R.z1, fl, H, [{ a: 35.6, b: 37.2, y0: fl, y1: 2.3, door: true }, { a: 42.8, b: 44.4, y0: fl, y1: 2.3, door: true }], inn, 2);
  wall(b, g, 'x', 39.94, 0.12, R.x0, -55.12, fl, H, [], inn, 2);
  const floor = (x0: number, z0: number, x1: number, z1: number, m: number, c: number) => b.quad([x0, fl, z1], [x1, fl, z1], [x1, fl, z0], [x0, fl, z0], m, c);
  floor(-55.12, R.z0, R.x1 + T, R.z1, M.floor, 0x6e6a64); floor(R.x0, R.z0, -55.12, 40, M.floor, 0x93a19a); floor(R.x0, 40, -55.12, R.z1, M.planks, 0x86623f); b.box(-55.15, fl, 35.6, -54.97, fl + 0.012, 37.2, M.metal, 0x8d9299); b.box(-55.15, fl, 42.8, -54.97, fl + 0.012, 44.4, M.metal, 0x8d9299);
  // rodapié en todas las estancias, interrumpido en las puertas
  const skirt = (x0: number, z0: number, x1: number, z1: number) => b.box(x0, fl, z0, x1, fl + 0.11, z1, M.paint, 0x3a3029);
  for (const [z0, z1] of [[R.z0, 35.6], [37.2, 39.94], [40.06, 42.8], [44.4, R.z1]]) { skirt(-55.145, z0, -55.12, z1); skirt(-55.0, z0, -54.975, z1); }
  for (const [x0, x1] of [[R.x0, -55.12], [-55, R.x1]]) { skirt(x0, R.z0, x1, R.z0 + 0.025); x0 === R.x0 ? (skirt(x0, R.z1 - 0.025, PASS.a - 0.08, R.z1), skirt(PASS.b + 0.08, R.z1 - 0.025, x1, R.z1)) : skirt(x0, R.z1 - 0.025, x1, R.z1); } skirt(R.x0, 39.915, -55.12, 39.94); skirt(R.x0, 40.06, -55.12, 40.085);
  skirt(R.x0, R.z0, R.x0 + 0.025, R.z1); for (const [z0, z1] of [[R.z0, DOOR.z - DOOR.w / 2 - 0.08], [DOOR.z + DOOR.w / 2 + 0.08, R.z1]]) skirt(R.x1 - 0.025, z0, R.x1, z1);
  // instalaciones: conducto de ventilación con rejillas, bandeja de cables, tubo eléctrico, detectores y tubería de calefacción
  const dz = R.z1 - 0.62; b.tube([-54.9, H - 0.42, dz], [R.x1 - 0.1, H - 0.42, dz], 0.19, M.metal, 0x9aa0a5, 20); for (let x = -54; x < R.x1; x += 1.5) b.tube([x, H - 0.42, dz], [x + 0.05, H - 0.42, dz], 0.205, M.metal, 0x858b90, 20); for (const x of [-52.6, -48.8]) { b.box(x - 0.24, H - 0.63, dz - 0.10, x + 0.24, H - 0.58, dz + 0.10, M.metal, 0x6c7278); for (let i = -4; i <= 4; i++) b.box(x + i * 0.05 - 0.008, H - 0.637, dz - 0.085, x + i * 0.05 + 0.008, H - 0.628, dz + 0.085, M.paint, C.black); }
  b.box(-54.99, 2.98, R.z0, -54.86, 3.0, R.z1 - 0.9, M.metal, 0x8d9299); b.box(-54.875, 2.98, R.z0, -54.86, 3.05, R.z1 - 0.9, M.metal, 0x8d9299); for (const [o, c] of [[0, 0x15171a], [0.03, 0x2c4a6c], [0.055, 0x15171a]]) b.tube([-54.96 + o, 3.018, R.z0 + 0.1], [-54.96 + o, 3.018, R.z1 - 1], 0.012, M.rubber, c, 6);
  for (const z of [38.75, 40.1, 41.25]) b.pipe([[-54.985, 3.0, z], [-54.985, 0.95, z], [-54.985, 0.75, z + 0.04]], 0.011, M.metal, 0x8d9299, 6);
  for (const [x, z] of [[-50.4, 37.7], [-59.8, 37.2], [-59.8, 43.2]]) { b.tube([x, H - 0.05, z], [x, H, z], 0.065, M.paint, 0xe2dfd7, 18, 0.075); b.tube([x + 0.03, H - 0.055, z], [x + 0.03, H - 0.05, z], 0.006, M.light, 0xff3a20, 6); }
  for (const h of [0.20, 0.28]) b.tube([R.x1 - 0.05, h, 34.1], [R.x1 - 0.05, h, 38.6], 0.013, M.metal, 0xb08a60, 8);
  b.quad([R.x0, H, R.z0], [R.x1, H, R.z0], [R.x1, H, R.z1], [R.x0, H, R.z1], M.planks, 0xb99468);
  for (let x = R.x0 + 1.5; x < R.x1; x += 3) b.box(x - 0.09, H - 0.2, R.z0, x + 0.09, H, R.z1, M.planks, C.dark, false, 't');
  for (let x = R.x0 + 2.2; x < R.x1; x += 4.4) for (let z = R.z0 + 1.8; z < R.z1; z += 3.6) { b.box(x - 0.6, H - 0.27, z - 0.09, x + 0.6, H - 0.22, z + 0.09, M.light, 0xffe2b8); }
  gable(b, R.x0 - T, R.x1 + T, R.z0 - T, R.z1 + T, H + 0.25, 3.0, 1.35, 0.42);
  // chimenea de piedra
  b.box(-60.2, H + 0.1, 42.6, -59.3, 8.0, 43.6, M.stone, C.stone); b.box(-60.3, 8.0, 42.5, -59.2, 8.12, 43.7, M.concrete, 0x77736d); b.drift(-60.34, 42.46, -59.16, 43.74, () => 8.10, 0.22, 3, 3);
  // porche: postes, tejadillo, rótulo y alfombrilla
  const px = R.x1 + T;
  b.box(px, 2.78, 37.6, px + 2.1, 2.92, 42.4, M.planks, C.dark); b.drift(px - 0.02, 37.5, px + 2.2, 42.5, (x) => 2.90 + (px + 2.1 - x) * 0.02, 0.26, 5, 8); b.solid.push({ x0: px, x1: px + 2.2, z0: 37.5, z1: 42.5, y0: 2.78, y1: 3.2 });
  for (const z of [37.8, 42.2]) { b.box(px + 1.85, 0, z - 0.1, px + 2.05, 2.78, z + 0.1, M.planks, C.dark, true); b.box(px + 1.78, 0, z - 0.17, px + 2.12, 0.35, z + 0.17, M.stone, C.stone); }
  b.box(px, 3.32, 37.35, px + 0.10, 4.00, 42.65, M.paint, 0x24282d); b.quad([px + 0.105, 3.36, 42.62], [px + 0.105, 3.36, 37.38], [px + 0.105, 3.96, 37.38], [px + 0.105, 3.96, 42.62], M.sign, 0xffffff, SIGN.base);
  for (const z of [38.4, 41.6]) b.box(px + 0.1, 4.08, z - 0.14, px + 0.42, 4.14, z + 0.14, M.light, 0xffe0ae);
  b.box(px + 0.02, 0.0, DOOR.z - 1.05, px + 1.2, 0.05, DOOR.z + 1.05, M.rubber, 0x24262a);
  for (const z of [38.35, 41.65]) { b.box(px, 1.95, z - 0.09, px + 0.12, 2.25, z + 0.09, M.light, 0xffd79a); }
  // balconada y ventana del altillo
  b.quad([px + 0.02, 4.75, 41.0], [px + 0.02, 4.75, 39.0], [px + 0.02, 5.75, 39.0], [px + 0.02, 5.75, 41.0], M.glass, 0x10161d);
  for (const [z0, z1, y0, y1] of [[38.9, 41.1, 4.66, 4.75], [38.9, 41.1, 5.75, 5.84], [38.9, 39.0, 4.66, 5.84], [41.0, 41.1, 4.66, 5.84], [39.96, 40.04, 4.7, 5.8]]) b.box(px, y0, z0, px + 0.07, y1, z1, M.paint, C.white);

  // ---------------------------------------------------------------- hall de operaciones
  const zN = R.z0;
  b.box(-53.0, 0.88, zN, -49.0, 2.72, zN + 0.05, M.planks, C.dark); b.quad([-52.9, 0.98, zN + 0.055], [-49.1, 0.98, zN + 0.055], [-49.1, 2.62, zN + 0.055], [-52.9, 2.62, zN + 0.055], M.sign, 0xffffff, SIGN.map);
  b.quad([-52.0, 2.80, zN + 0.02], [-50.0, 2.80, zN + 0.02], [-50.0, 3.10, zN + 0.02], [-52.0, 3.10, zN + 0.02], M.sign, 0xffffff, SIGN.ops);
  b.box(-48.6, 1.35, zN, -47.3, 2.65, zN + 0.04, M.paint, C.black); b.quad([-48.55, 1.40, zN + 0.045], [-47.35, 1.40, zN + 0.045], [-47.35, 2.60, zN + 0.045], [-48.55, 2.60, zN + 0.045], M.sign, 0xffffff, SIGN.info);
  const desk = (x0: number, z0: number, x1: number, z1: number, h = 0.76, col = C.pine) => { b.box(x0, h - 0.045 + fl, z0, x1, h + fl, z1, M.planks, col); for (const x of [x0 + 0.04, x1 - 0.09]) for (const z of [z0 + 0.04, z1 - 0.09]) b.box(x, fl, z, x + 0.05, h + fl - 0.04, z + 0.05, M.metal, 0x2a2d31); b.solid.push({ x0, x1, z0, z1, y0: 0, y1: h + fl }); };
  // mostrador de radio contra el tabique
  desk(-55.0, 38.5, -54.2, 41.5);
  const ty = 0.76 + fl;
  for (const [z, s] of [[38.98, SIGN.screen2], [40.98, SIGN.screen]] as const) { b.box(-54.86, ty + 0.12, z - 0.30, -54.82, ty + 0.50, z + 0.30, M.paint, C.black); b.quad([-54.815, ty + 0.14, z + 0.28], [-54.815, ty + 0.14, z - 0.28], [-54.815, ty + 0.48, z - 0.28], [-54.815, ty + 0.48, z + 0.28], M.sign, 0xffffff, s); b.box(-54.87, ty, z - 0.03, -54.83, ty + 0.14, z + 0.03, M.metal, 0x2a2d31); b.box(-54.92, ty, z - 0.12, -54.74, ty + 0.012, z + 0.12, M.metal, 0x2a2d31); }
  b.rbox(-54.92, ty, 39.62, -54.60, ty + 0.17, 40.32, 0.02, M.paint, 0x2a2e33); b.box(-54.60, ty + 0.10, 39.70, -54.592, ty + 0.145, 39.92, M.light, 0xff9a3a); for (const z of [40.02, 40.12, 40.22]) b.tube([-54.60, ty + 0.085, z], [-54.575, ty + 0.085, z], 0.022, M.metal, C.steel, 10);
  b.tube([-54.45, ty, 40.0], [-54.45, ty + 0.03, 40.0], 0.05, M.paint, C.black, 12); b.pipe([[-54.45, ty + 0.03, 40.0], [-54.47, ty + 0.20, 40.0], [-54.40, ty + 0.27, 40.0]], 0.007, M.metal, C.black); b.tube([-54.41, ty + 0.265, 40.0], [-54.35, ty + 0.30, 40.0], 0.018, M.paint, C.black, 8);
  b.box(-54.7, ty, 38.75, -54.35, ty + 0.012, 39.2, M.paint, C.black);
  // taquillas numeradas y banco
  for (let i = 0; i < 6; i++) {
    const x = -54.75 + i * 0.56, z = R.z1; b.box(x, fl + 0.06, z - 0.52, x + 0.54, fl + 2.0, z, M.paint, i === 3 ? C.red : 0x5a626b); b.box(x + 0.012, fl + 0.08, z - 0.535, x + 0.528, fl + 1.98, z - 0.52, M.paint, i === 3 ? 0xb01d12 : 0x68717b, false, 's');
    for (let k = 0; k < 4; k++) b.box(x + 0.16, fl + 1.70 + k * 0.045, z - 0.54, x + 0.38, fl + 1.715 + k * 0.045, z - 0.533, M.paint, C.black); b.box(x + 0.44, fl + 1.0, z - 0.56, x + 0.465, fl + 1.16, z - 0.535, M.metal, C.steel);
    b.quad([x + 0.35, fl + 1.44, z - 0.537], [x + 0.19, fl + 1.44, z - 0.537], [x + 0.19, fl + 1.60, z - 0.537], [x + 0.35, fl + 1.60, z - 0.537], M.sign, 0xffffff, [SIGN.num[0] + i * 53 / 2048, SIGN.num[1], SIGN.num[0] + (i + 1) * 53 / 2048, SIGN.num[3]]);
  }
  b.solid.push({ x0: -54.8, x1: -51.4, z0: R.z1 - 0.55, z1: R.z1, y0: 0, y1: 2.1 });
  // estantería de material: cajas, férulas, mantas, cuerdas, camilla de cuchara
  const sx0 = -50.4, sx1 = -46.4; for (const y of [0.12, 0.72, 1.32, 1.92]) b.box(sx0, fl + y, R.z1 - 0.55, sx1, fl + y + 0.035, R.z1, M.metal, 0x767c84); for (const x of [sx0, (sx0 + sx1) / 2, sx1 - 0.04]) for (const z of [R.z1 - 0.55, R.z1 - 0.04]) b.box(x, fl, z, x + 0.04, fl + 2.2, z + 0.04, M.metal, 0x4c5157);
  const bx = (x: number, y: number, w: number, h: number, col: number, cr = false) => { b.rbox(x, fl + y, R.z1 - 0.50, x + w, fl + y + h, R.z1 - 0.06, 0.03, M.paint, col); if (cr) b.quad([x + w / 2 + 0.09, fl + y + h / 2 - 0.09, R.z1 - 0.505], [x + w / 2 - 0.09, fl + y + h / 2 - 0.09, R.z1 - 0.505], [x + w / 2 - 0.09, fl + y + h / 2 + 0.09, R.z1 - 0.505], [x + w / 2 + 0.09, fl + y + h / 2 + 0.09, R.z1 - 0.505], M.sign, 0xffffff, SIGN.cross); };
  bx(-50.2, 0.16, 0.7, 0.42, C.red, true); bx(-49.4, 0.16, 0.7, 0.42, C.red, true); bx(-48.2, 0.16, 0.8, 0.36, C.navy); bx(-47.3, 0.16, 0.7, 0.44, 0xd0802a);
  bx(-50.2, 0.76, 0.5, 0.34, 0xd0802a, true); bx(-49.6, 0.76, 0.5, 0.34, 0xd0802a, true); for (let k = 0; k < 4; k++) b.rbox(-48.2, fl + 0.76 + k * 0.09, R.z1 - 0.48, -47.6, fl + 0.84 + k * 0.09, R.z1 - 0.08, 0.03, M.fabric, [0xb0851f, 0x5a636c, 0xb0851f, 0x7a2018][k]); bx(-47.3, 0.76, 0.7, 0.30, C.white, true);
  for (let k = 0; k < 3; k++) b.tube([-49.9 + k * 0.45, fl + 1.50, R.z1 - 0.48], [-49.9 + k * 0.45, fl + 1.50, R.z1 - 0.18], 0.15, M.fabric, [0xb52a1c, 0x2f6d9a, 0xc9932b][k], 14); for (let k = 0; k < 4; k++) b.tube([-47.95 + k * 0.17, fl + 1.36, R.z1 - 0.3], [-47.95 + k * 0.17, fl + 1.80, R.z1 - 0.3], 0.06, M.gloss, 0x2f7a55, 12); bx(-47.2, 1.36, 0.6, 0.34, C.red, true);
  bx(-50.2, 1.96, 1.2, 0.26, C.grey); bx(-48.6, 1.96, 0.9, 0.30, C.navy);
  b.solid.push({ x0: sx0, x1: sx1, z0: R.z1 - 0.58, z1: R.z1, y0: 0, y1: 2.3 });
  // mesa central con plano y cascos
  desk(-50.6, 38.7, -48.4, 40.1, 0.78); b.quad([-50.2, ty + 0.026, 40.0], [-48.9, ty + 0.026, 40.0], [-48.9, ty + 0.026, 39.25], [-50.2, ty + 0.026, 39.25], M.sign, 0xffffff, SIGN.map);
  for (const [x, z, c] of [[-48.65, 39.0, 0xe2e0da], [-48.68, 39.42, C.red]] as const) b.loft([[-0.13, 0.35], [-0.09, 0.8], [0, 1], [0.09, 0.8], [0.13, 0.35]].map(([dz, k]) => ({ z: z + dz, x, y: ty + 0.02, w: 0.11 * k, u: 0.15 * k, d: 0.02 })), M.gloss, c, 14);
  // percha con chaquetas junto a la puerta
  b.box(-46.12, 1.72, 41.35, -46.0, 1.78, 42.3, M.planks, C.dark); for (const [z, c] of [[41.55, C.red], [41.85, C.black], [42.12, C.red]] as const) b.loft([[-0.10, 0.5], [-0.05, 1], [0.05, 1], [0.10, 0.5]].map(([d, k]) => ({ z: z + d, x: -46.16, y: 1.35, w: 0.09 * k, u: 0.36, d: 0.42 })), M.fabric, c, 12);

  // ---------------------------------------------------------------- enfermería
  for (const z of [34.35, 37.95]) {
    b.rbox(-63.6, fl + 0.52, z, -61.4, fl + 0.70, z + 0.95, 0.05, M.fabric, 0xdfe4e6); b.rbox(-63.5, fl + 0.70, z + 0.15, -63.05, fl + 0.80, z + 0.80, 0.05, M.fabric, 0xf2f2ef); b.rbox(-62.6, fl + 0.68, z - 0.02, -61.42, fl + 0.74, z + 0.97, 0.03, M.fabric, 0x49748c);
    for (const x of [-63.5, -61.5]) for (const q of [z + 0.08, z + 0.84]) b.tube([x, fl, q], [x, fl + 0.54, q], 0.022, M.metal, C.steel, 6); for (const q of [z, z + 0.95]) b.pipe([[-63.4, fl + 0.6, q], [-63.4, fl + 0.95, q], [-62.6, fl + 0.95, q], [-62.6, fl + 0.6, q]], 0.014, M.metal, C.steel, 6);
    b.solid.push({ x0: -63.7, x1: -61.3, z0: z - 0.05, z1: z + 1.0, y0: 0, y1: 0.8 });
  }
  b.tube([-63.7, fl, 36.4], [-63.7, fl + 1.9, 36.4], 0.016, M.metal, C.steel, 6); b.rbox(-63.78, fl + 1.55, 36.32, -63.62, fl + 1.85, 36.48, 0.03, M.gloss, 0xcfdde2);
  b.box(-63.95, fl + 1.25, 36.8, -63.80, fl + 1.65, 37.4, M.paint, C.white); b.quad([-63.795, fl + 1.30, 37.36], [-63.795, fl + 1.30, 36.84], [-63.795, fl + 1.60, 36.84], [-63.795, fl + 1.60, 37.36], M.sign, 0xffffff, SIGN.screen);
  b.box(-58.9, fl, 34.02, -56.6, fl + 0.90, 34.55, M.paint, C.white, true); b.box(-58.95, fl + 0.90, 34.0, -56.55, fl + 0.94, 34.58, M.concrete, 0x9aa0a3); b.box(-58.9, 1.75, 34.02, -56.6, 2.45, 34.35, M.paint, C.white); for (let k = 1; k < 4; k++) { b.box(-58.9 + k * 0.575 - 0.004, fl + 0.03, 34.551, -58.9 + k * 0.575 + 0.004, fl + 0.88, 34.555, M.paint, 0x8c8c88); }
  b.quad([-57.95, 1.95, 34.355], [-57.55, 1.95, 34.355], [-57.55, 2.35, 34.355], [-57.95, 2.35, 34.355], M.sign, 0xffffff, SIGN.cross); b.pipe([[-57.0, fl + 0.94, 34.12], [-57.0, fl + 1.16, 34.12], [-57.0, fl + 1.16, 34.28]], 0.012, M.metal, C.steel);
  b.quad([-54.99, 2.42, 37.1], [-54.99, 2.42, 35.7], [-54.99, 2.60, 35.7], [-54.99, 2.60, 37.1], M.sign, 0xffffff, SIGN.nurse); b.quad([-54.99, 2.42, 44.3], [-54.99, 2.42, 42.9], [-54.99, 2.60, 42.9], [-54.99, 2.60, 44.3], M.sign, 0xffffff, SIGN.rest);
  // ---------------------------------------------------------------- descanso
  b.rbox(-63.9, fl + 0.12, 41.0, -63.05, fl + 0.45, 43.4, 0.08, M.fabric, C.green); b.rbox(-63.95, fl + 0.40, 41.0, -63.70, fl + 0.88, 43.4, 0.09, M.fabric, C.green); for (const z of [40.86, 43.24]) b.rbox(-63.9, fl + 0.12, z, -63.1, fl + 0.62, z + 0.24, 0.07, M.fabric, C.green); b.rbox(-63.7, fl + 0.48, 41.15, -63.45, fl + 0.82, 41.6, 0.08, M.fabric, 0xb0851f);
  b.solid.push({ x0: -64, x1: -63.0, z0: 40.8, z1: 43.5, y0: 0, y1: 0.9 }); desk(-62.3, 41.5, -61.4, 42.9, 0.42);
  for (const [x, z] of [[-61.9, 41.9], [-61.75, 42.5]]) { b.tube([x, fl + 0.42, z], [x, fl + 0.51, z], 0.038, M.paint, C.white, 12); b.tube([x, fl + 0.495, z], [x, fl + 0.498, z], 0.033, M.paint, 0x2a1609, 12); }
  b.box(-60.6, fl, 45.35, -57.4, fl + 0.90, 45.98, M.boards, C.pine, true); b.box(-60.65, fl + 0.90, 45.3, -57.35, fl + 0.94, 46, M.concrete, 0x6c6f72); b.rbox(-60.1, fl + 0.94, 45.5, -59.75, fl + 1.36, 45.92, 0.04, M.gloss, C.black); b.box(-59.99, fl + 1.24, 45.49, -59.86, fl + 1.28, 45.5, M.light, 0x7fd0ff); b.rbox(-58.4, fl + 0.94, 45.5, -57.6, fl + 1.22, 45.92, 0.04, M.metal, 0xb9bcc0);
  b.box(-60.6, 1.75, 45.65, -58.6, 1.79, 46, M.planks, C.pine); for (let k = 0; k < 6; k++) b.tube([-60.45 + k * 0.17, 1.79, 45.8], [-60.45 + k * 0.17, 1.89, 45.8], 0.04, M.paint, [C.white, C.red, C.navy][k % 3], 10);
  // estufa con fuego
  b.rbox(-60.05, fl, 40.35, -59.35, fl + 0.95, 40.95, 0.04, M.metal, 0x1b1c1e); b.quad([-59.92, fl + 0.30, 40.955], [-59.48, fl + 0.30, 40.955], [-59.48, fl + 0.70, 40.955], [-59.92, fl + 0.70, 40.955], M.light, 0xff7a22); b.tube([-59.7, fl + 0.95, 40.6], [-59.7, H, 40.6], 0.075, M.metal, 0x1b1c1e, 12); b.solid.push({ x0: -60.1, x1: -59.3, z0: 40.2, z1: 41.0, y0: 0, y1: 1.0 });
  desk(-57.9, 41.0, -56.7, 42.2, 0.74); for (const [x, z] of [[-58.35, 41.6], [-56.25, 41.6]]) { b.box(x - 0.2, fl + 0.42, z - 0.2, x + 0.2, fl + 0.46, z + 0.2, M.planks, C.pine); for (const i of [-1, 1]) for (const j of [-1, 1]) b.tube([x + i * 0.17, fl, z + j * 0.17], [x + i * 0.17, fl + 0.42, z + j * 0.17], 0.018, M.planks, C.dark, 6); }

  // ---------------------------------------------------------------- garaje
  const Q = GAR, wallG = (y0: number): [number, number] => y0 < 0.95 ? [M.concrete, 0x8c8984] : [M.boards, 0x5c4433];
  wall(b, g, 'x', Q.z1, T, Q.x0, Q.x1, 0, Q.h, [win(-57.5, -55, 1.5, 2.5), { a: LINK.x0 + 0.15, b: LINK.x1 - 0.15, y0: 0, y1: 2.4, door: true }], (y0, _y1, s) => s ? (y0 < 0.95 ? [M.stone, C.stone] : [M.boards, C.wood]) : wallG(y0), 1);
  wall(b, g, 'z', Q.x0 - T, T, Q.z0, Q.z1 + T, 0, Q.h, [], (y0, _y1, s) => !s ? (y0 < 0.95 ? [M.stone, C.stone] : [M.boards, C.wood]) : wallG(y0), 0);
  wall(b, g, 'z', Q.x1, T, Q.z0 - 0.1, Q.z1 + T, 0, Q.h, [{ a: 47.4, b: 54.4, y0: 0, y1: 3.2, door: true }], (y0, _y1, s) => s ? (y0 < 0.95 ? [M.stone, C.stone] : [M.boards, C.wood]) : wallG(y0), 1);
  b.quad([Q.x0, 0.05, Q.z1], [Q.x1 + T, 0.05, Q.z1], [Q.x1 + T, 0.05, Q.z0], [Q.x0, 0.05, Q.z0], M.concrete, 0x77767a); b.box(Q.x0 - T - 0.3, Q.h, Q.z0 - 0.05, Q.x1 + T + 0.9, Q.h + 0.22, Q.z1 + T + 0.6, M.planks, C.dark, true); b.drift(Q.x0 - T - 0.4, Q.z0 - 0.02, Q.x1 + T + 1.0, Q.z1 + T + 0.7, () => Q.h + 0.2, 0.42, 14, 10);
  for (let k = 0; k < 5; k++) b.box(Q.x1 - 0.55, 3.2 - 0.0 + k * 0.11, 47.35, Q.x1 - 0.02, 3.3 + k * 0.11, 54.45, M.metal, 0xb9bcc0);
  b.quad([px + 0.02, 3.32, 53.1], [px + 0.02, 3.32, 48.7], [px + 0.02, 3.80, 48.7], [px + 0.02, 3.80, 53.1], M.sign, 0xffffff, SIGN.garage);
  for (const x of [-58, -51]) b.box(x - 0.7, Q.h - 0.08, 50.8, x + 0.7, Q.h - 0.03, 51.0, M.light, 0xe8f0ff);
  desk(-60.8, 48, -60.0, 52, 0.9, 0x7d5c3c); b.box(-60.98, 1.2, 48.2, -60.94, 2.3, 51.8, M.planks, 0x8c6a45); for (let k = 0; k < 8; k++) b.tube([-60.9, 2.05 - (k % 3) * 0.05, 48.5 + k * 0.42], [-60.9, 1.55 - (k % 2) * 0.12, 48.5 + k * 0.42], 0.018, M.metal, k % 3 ? C.steel : C.red, 6); b.rbox(-60.7, 0.98, 50.6, -60.2, 1.24, 51.3, 0.03, M.paint, C.red);
  for (const [x, z, c] of [[-59.4, 54.9, C.red], [-58.9, 54.9, C.red], [-58.4, 54.95, 0x2f6d9a]] as const) { b.rbox(x, 0.05, z - 0.18, x + 0.36, 0.52, z + 0.18, 0.03, M.paint, c); b.tube([x + 0.1, 0.5, z], [x + 0.1, 0.58, z], 0.025, M.paint, C.black, 8); } b.solid.push({ x0: -59.5, x1: -58, z0: 54.6, z1: 55.4, y0: 0, y1: 0.6 });

  // ---------------------------------------------------------------- helipuerto
  const h = PAD_H, HY = h.y; { const n = 48, P = (k: number, r: number, y: number): P3 => { const a = (k / n) * 6.2832; return [h.x + Math.cos(a) * r, y, h.z + Math.sin(a) * r]; }, ramp = (k: number) => { const p = P(k + 0.5, h.r, 0); return p[0] > h.x && Math.abs(p[2] - h.z) < h.w; };
    const top = b.vert([h.x, HY, h.z], [0, 1, 0], 0x5b5f64, M.concrete), low = b.vert([h.x, HY - 0.16, h.z], [0, -1, 0], 0x6a6f75, M.metal), id: number[] = [], il: number[] = []; for (let k = 0; k <= n; k++) { id.push(b.vert(P(k, h.r, HY), [0, 1, 0], 0x5b5f64, M.concrete)); il.push(b.vert(P(k, h.r, HY - 0.16), [0, -1, 0], 0x6a6f75, M.metal)); }
    for (let k = 0; k < n; k++) { b.tri(top, id[k + 1], id[k]); b.tri(low, il[k], il[k + 1]); b.quad(P(k + 1, h.r, HY - 0.36), P(k, h.r, HY - 0.36), P(k, h.r, HY), P(k + 1, h.r, HY), M.metal, 0x565c63); b.quad(P(k, h.r - 0.08, HY - 0.36), P(k + 1, h.r - 0.08, HY - 0.36), P(k + 1, h.r - 0.08, HY - 0.16), P(k, h.r - 0.08, HY - 0.16), M.metal, 0x565c63); b.quad(P(k, h.r - 0.45, HY + 0.006), P(k + 1, h.r - 0.45, HY + 0.006), P(k + 1, h.r - 0.7, HY + 0.006), P(k, h.r - 0.7, HY + 0.006), M.paint, 0xe6e4de);
      if (k % 4 === 0) { const [x, , z] = P(k, h.r - 0.2, 0); b.tube([x, HY, z], [x, HY + 0.08, z], 0.07, M.paint, C.black, 8); b.tube([x, HY + 0.08, z], [x, HY + 0.14, z], 0.05, M.light, 0x6fe08a, 8); }
      if (ramp(k)) continue; // red perimetral inclinada hacia fuera, con su marco; en el hueco, la rampa
      const A = P(k, h.r, HY - 0.08), B = P(k + 1, h.r, HY - 0.08), D = P(k, h.r + 1.1, HY + 0.52), E = P(k + 1, h.r + 1.1, HY + 0.52); b.tube(D, E, 0.03, M.metal, 0xb9bcc0, 7); b.tube(A, D, 0.028, M.metal, 0xb9bcc0, 7); if (ramp(k + 1) || ramp((k + 1) % n)) b.tube(B, E, 0.028, M.metal, 0xb9bcc0, 7); const L = (p: P3, q: P3, t: number): P3 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]; for (const t of [0.2, 0.4, 0.6, 0.8]) { b.tube(L(A, D, t), L(B, E, t), 0.006, M.metal, 0x8d9299, 4, 0.006, false); b.tube(L(A, B, t), L(D, E, t), 0.006, M.metal, 0x8d9299, 4, 0.006, false); }
      const m = P(k + 0.5, h.r + 0.3, 0); b.solid.push({ x0: m[0] - 0.55, x1: m[0] + 0.55, z0: m[2] - 0.55, z1: m[2] + 0.55, y0: 0, y1: HY + 0.52 }); }
    for (let k = 0; k < 8; k++) { const [x, , z] = P(k * 6 + 3, h.r - 1.3, 0), [x2, , z2] = P(k * 6 + 9, h.r - 1.3, 0); b.box(x - 0.3, -0.5, z - 0.3, x + 0.3, 0.16, z + 0.3, M.concrete, 0x8c8984); b.tube([x, 0.1, z], [x, HY - 0.3, z], 0.13, M.metal, 0x7b8188, 14); b.tube([x, HY - 0.28, z], [x2, HY - 0.28, z2], 0.1, M.metal, 0x565c63, 8); b.tube([x, HY - 0.28, z], [h.x, HY - 0.28, h.z], 0.1, M.metal, 0x565c63, 8); b.tube([x, 0.25, z], [x2, HY - 0.35, z2], 0.035, M.metal, 0x7b8188, 7); }
    // rampa de chapa con bandas antideslizantes y barandilla
    const x0 = h.x + h.r - 0.3, x1 = h.x1, w = h.w, Y = rampY, sgn = [-1, 1] as const; b.quad([x0, Y(x0), h.z + w], [x1, 0.02, h.z + w], [x1, 0.02, h.z - w], [x0, Y(x0), h.z - w], M.metal, 0x767c84); b.quad([x0, Y(x0) - 0.12, h.z - w], [x1, -0.1, h.z - w], [x1, -0.1, h.z + w], [x0, Y(x0) - 0.12, h.z + w], M.metal, 0x565c63);
    for (let x = x1 - 0.5; x > x0 + 0.3; x -= 0.55) b.quad([x - 0.05, Y(x - 0.05) + 0.03, h.z + w - 0.1], [x + 0.05, Y(x + 0.05) + 0.03, h.z + w - 0.1], [x + 0.05, Y(x + 0.05) + 0.03, h.z - w + 0.1], [x - 0.05, Y(x - 0.05) + 0.03, h.z - w + 0.1], M.rubber, 0x2b2e31);
    for (const s of sgn) { const z = h.z + s * (w + 0.06); const F = (a: P3, c: P3, d: P3, e: P3) => (s > 0 ? b.quad(a, c, d, e, M.metal, 0x565c63) : b.quad(c, a, e, d, M.metal, 0x565c63)); F([x0, Y(x0) - 0.3, z], [x1, -0.28, z], [x1, 0.06, z], [x0, Y(x0) + 0.05, z]); for (const q of [0.5, 1.02]) b.tube([x0 + 0.3, Y(x0 + 0.3) + q, z], [x1, q, z], q > 1 ? 0.026 : 0.016, M.metal, 0xb9bcc0, 8); for (let k = 0; k <= 7; k++) { const x = x0 + 0.3 + ((x1 - x0 - 0.3) * k) / 7; b.tube([x, Math.min(0, Y(x) - 0.3), z], [x, Y(x) + 1.02, z], 0.024, M.metal, 0xb9bcc0, 8); if (k < 7) b.solid.push({ x0: x, x1: x + (x1 - x0 - 0.3) / 7, z0: z - 0.06, z1: z + 0.06, y0: 0, y1: Y(x) + 1.02 }); } } }
  b.quad([h.x - 4.6, HY + 0.012, h.z + 4.6], [h.x + 4.6, HY + 0.012, h.z + 4.6], [h.x + 4.6, HY + 0.012, h.z - 4.6], [h.x - 4.6, HY + 0.012, h.z - 4.6], M.sign, 0xffffff, SIGN.h);
  // manga de viento
  b.tube([h.x + 10.6, 0, h.z - 6.5], [h.x + 10.6, 5.2, h.z - 6.5], 0.05, M.metal, C.steel, 8); for (let k = 0; k < 5; k++) b.tube([h.x + 10.6 + k * 0.32, 5.1 - k * 0.05, h.z - 6.5], [h.x + 10.92 + k * 0.32, 5.05 - k * 0.05, h.z - 6.5], 0.20 - k * 0.022, M.fabric, k % 2 ? 0xe8e4da : 0xc24a17, 10, 0.18 - k * 0.022, false);

  // ---------------------------------------------------------------- explanada
  const posts: { x: number; y: number; z: number; p: number; day: number }[] = [];
  const lamp = (x: number, z: number) => { posts.push({ x: x + 0.7, y: BASE.y + 4.3, z, p: 7, day: 0 }); b.tube([x, 0, z], [x, 4.3, z], 0.06, M.metal, 0x2a2d31, 8, 0.045); b.tube([x, 4.25, z], [x + 0.7, 4.45, z], 0.035, M.metal, 0x2a2d31, 6); b.rbox(x + 0.45, 4.40, z - 0.13, x + 1.0, 4.50, z + 0.13, 0.03, M.paint, 0x2a2d31); b.box(x + 0.52, 4.385, z - 0.09, x + 0.94, 4.40, z + 0.09, M.light, 0xffdca6); b.drift(x + 0.44, z - 0.14, x + 1.01, z + 0.14, () => 4.49, 0.08, 2, 2); b.solid.push({ x0: x - 0.1, x1: x + 0.1, z0: z - 0.1, z1: z + 0.1, y0: 0, y1: 4.3 }); };
  lamp(-36.5, 32.4); lamp(-36.5, 47.6); lamp(-53, 31.2);
  const flag = (x: number, z: number, a: number, c: number) => { b.tube([x, 0, z], [x, 7.6, z], 0.05, M.metal, 0xb9bcc0, 8, 0.03); b.tube([x, 7.6, z], [x, 7.68, z], 0.06, M.metal, 0xc9a24a, 8); for (let k = 0; k < 8; k++) { const f = (i: number) => Math.sin(i * 1.05) * 0.10 * (i / 8), X = (i: number) => x + 0.05 + i * 0.23, col = k === 3 || k === 4 ? C.white : k < 4 ? a : c; const p: [P3, P3, P3, P3] = [[X(k), 6.25 - k * 0.018, z + f(k)], [X(k + 1), 6.25 - (k + 1) * 0.018, z + f(k + 1)], [X(k + 1), 7.45 - (k + 1) * 0.018, z + f(k + 1)], [X(k), 7.45 - k * 0.018, z + f(k)]]; b.quad(...p, M.fabric, col); b.quad(p[1], p[0], p[3], p[2], M.fabric, col); } };
  flag(-39, 34.6, C.red, C.red); flag(-39, 45.4, C.red, C.red);
  // portaesquís con tablas junto a la puerta
  const rack = (z0: number, n: number) => { for (const y of [0.45, 1.15]) b.box(px + 0.55, y, z0, px + 0.63, y + 0.07, z0 + n * 0.24, M.planks, C.dark); for (const z of [z0, z0 + n * 0.24 - 0.08]) b.box(px + 0.5, 0, z, px + 0.68, 1.3, z + 0.08, M.planks, C.dark); for (let k = 0; k < n; k++) if (k % 4 !== 2) { const z = z0 + 0.13 + k * 0.24, c = [0xd9d7d1, 0x24567a, 0xb52a1c, 0x2a2d31, 0xc9932b][k % 5]; for (const d of [-0.035, 0.035]) { b.box(px + 0.66 + d * 0.2, 0.02, z + d - 0.012, px + 0.75, 1.72 + (k % 3) * 0.05, z + d + 0.012, M.gloss, c); } } b.solid.push({ x0: px + 0.45, x1: px + 0.8, z0, z1: z0 + n * 0.24, y0: 0, y1: 1.3 }); };
  rack(34.3, 11); rack(43.2, 10);
  // indicadores
  const post = (x: number, z: number, list: Uv4[], yaw: number) => { b.at(x, 0, z, yaw); b.tube([0, 0, 0], [0, 2.75, 0], 0.06, M.planks, C.dark, 8); list.forEach((u, i) => { const y = 2.42 - i * 0.36; b.box(-0.98, y - 0.155, 0.055, 0.98, y + 0.155, 0.095, M.paint, C.black); b.quad([-0.96, y - 0.14, 0.098], [0.96, y - 0.14, 0.098], [0.96, y + 0.14, 0.098], [-0.96, y + 0.14, 0.098], M.sign, 0xffffff, u); }); b.drift(-0.2, -0.12, 0.2, 0.12, () => 2.74, 0.10, 2, 2); b.at(); };
  type Uv4 = [number, number, number, number];
  post(-20.5, 28.2, [SIGN.blue, SIGN.lift, SIGN.slow], -Math.PI / 2 + 0.15);
  // montones de nieve apartada en los bordes
  for (const [x, z, w, d, t] of [[-72, 81.2, 24, 3.4, 1.2], [-30, 59.6, 12, 3, 1.0], [-77.4, 33, 3.0, 22, 1.1], [-40, 14.2, 13, 2.8, 0.9]]) b.drift(x, z, x + w, z + d, (q, w2) => -0.42 - 0.35 * Math.max(0, (2 * (q - x) / w - 1) ** 6 + (2 * (w2 - z) / d - 1) ** 6), t + 0.15, 14, 10, 0.16);
  // banco
  b.box(px + 0.35, 0.44, 43.1 - 0.9 + 0.0, px + 0.36, 0.45, 43.1 - 0.89, M.planks, C.pine);

  furnish(b, g);
  // alarma: mástil con bocina y girofaro entre la casa y el garaje, y dos avisadores dentro
  const MAST = { x: -44.7, z: 46.15, y: 5.5 }; b.tube([MAST.x, 0, MAST.z], [MAST.x, MAST.y, MAST.z], 0.06, M.metal, C.steel, 10, 0.05); b.solid.push({ x0: MAST.x - 0.07, x1: MAST.x + 0.07, z0: MAST.z - 0.07, z1: MAST.z + 0.07, y0: 0, y1: MAST.y });
  b.tube([MAST.x + 0.04, 4.85, MAST.z], [MAST.x + 0.22, 4.85, MAST.z], 0.06, M.metal, 0x5d6268, 12); b.tube([MAST.x + 0.22, 4.85, MAST.z], [MAST.x + 0.62, 4.85, MAST.z], 0.06, M.paint, C.red, 20, 0.23); b.tube([MAST.x + 0.55, 4.85, MAST.z], [MAST.x + 0.56, 4.85, MAST.z], 0.19, M.rubber, C.black, 18);
  b.box(MAST.x - 0.12, 1.25, MAST.z - 0.2, MAST.x - 0.05, 1.65, MAST.z + 0.1, M.paint, 0xb8bcc0);
  const BEACON: [number, number, number][] = [[MAST.x, MAST.y, MAST.z], [-46.16, 2.98, 40.0], [-55.34, 2.86, 42.35]];
  for (const [x, y, z] of BEACON) { b.tube([x, y, z], [x, y + 0.05, z], 0.105, M.metal, C.black, 16); b.tube([x, y + 0.05, z], [x, y + 0.17, z], 0.085, M.gloss, 0x5a0f0a, 16, 0.075); b.tube([x, y + 0.17, z], [x, y + 0.2, z], 0.075, M.gloss, 0x5a0f0a, 16, 0.03); }
  const mat = structMaterial(sign), glass = structMaterial(sign, { glass: true }), group = new THREE.Group();
  const add = (bb: Builder, m: THREE.Material, y: number, order = 0) => { const o = new THREE.Mesh(bb.geometry(), m); o.position.y = y; o.updateMatrixWorld(); o.matrixAutoUpdate = false; o.renderOrder = order; group.add(o); return o; };
  const house = add(b, mat, BASE.y); add(g, glass, BASE.y, 60);
  // puerta corredera de dos hojas
  const leaves = [-1, 1].map((s) => { const d = new Builder(), q = new Builder(); const w = DOOR.w / 2; const z0 = s < 0 ? -w : 0, z1 = s < 0 ? 0 : w; const x = DOOR.x + 0.10; for (const [a, c, l, k] of [[z0, z0 + 0.08, 0.06, 2.42], [z1 - 0.08, z1, 0.06, 2.42], [z0, z1, 0.06, 0.55], [z0, z1, 2.32, 2.42]]) d.box(x, l, DOOR.z + a, x + 0.07, k, DOOR.z + c, M.paint, C.red); q.quad([x + 0.035, 0.55, DOOR.z + z1], [x + 0.035, 0.55, DOOR.z + z0], [x + 0.035, 2.32, DOOR.z + z0], [x + 0.035, 2.32, DOOR.z + z1], M.glass, 0xffffff); const o = new THREE.Group(); o.add(new THREE.Mesh(d.geometry(), mat)); const gl = new THREE.Mesh(q.geometry(), glass); gl.renderOrder = 61; o.add(gl); o.position.y = BASE.y; group.add(o); return o; });
  let open = 0;
  const lit = BEACON.map(([x, y, z]) => { const q = new Builder(); q.tube([x, y + 0.045, z], [x, y + 0.175, z], 0.093, M.light, 0xff2010, 16, 0.083); q.tube([x, y + 0.175, z], [x, y + 0.208, z], 0.083, M.light, 0xff2010, 16, 0.032); const o = new THREE.Mesh(q.geometry(), mat); o.position.y = BASE.y; o.visible = false; group.add(o); return o; });
  G.uInMin.value.set(R.x0 - 0.02, BASE.y - 0.5, R.z0 - 0.02); G.uInMax.value.set(R.x1 + 0.02, BASE.y + H + 0.04, R.z1 + 0.02);

  [[R.x0 - T, R.z0 - T, R.x1 + T, GAR.z1 + T, BASE.y + H + 0.3], [WING.x0 - T, WING.z0 - T, WING.x1 + T, WING.z1 + T, BASE.y + WING.eave + WING.rise], [LINK.x0, GAR.z1, LINK.x1, WING.z0, BASE.y + 2.6], [STN.x - STN_HALF, STN.z - STN_HALF, STN.x + STN_HALF, STN.z + STN_HALF, LIFT_BOT.y + 9]].forEach((q, i) => { G.uRoof.value[i].set(q[0], q[1], q[2], q[3]); G.uRoofY.value[i].set((i === 3 ? LIFT_BOT.y : BASE.y) - 1, q[4]); });

  // ---------------------------------------------------------------- puesto médico del valle
  const v = new Builder(), vg = new Builder(), A = AID, ax = A.x + 3, X0 = ax - 1, X1 = ax + 11, Z0 = A.z - 5, Z1 = A.z + 5, sk = (s: 0 | 1) => (y0: number, _y: number, k: 0 | 1): [number, number] => k === s ? (y0 < 0.95 ? [M.stone, C.stone] : [M.boards, 0x7a5236]) : [M.plaster, C.plaster];
  wall(v, vg, 'z', X0 - T, T, Z0, Z1, 0, 3.2, [{ a: A.z - 1.3, b: A.z + 1.3, y0: 0, y1: 2.5, door: true }, win(A.z + 2.2, A.z + 4), win(A.z - 4, A.z - 2.2)], sk(0), 0);
  wall(v, vg, 'z', X1, T, Z0, Z1, 0, 3.2, [], sk(1), 1); wall(v, vg, 'x', Z0 - T, T, X0 - T, X1 + T, 0, 3.2, [win(ax + 3, ax + 5)], sk(0), 0); wall(v, vg, 'x', Z1, T, X0 - T, X1 + T, 0, 3.2, [win(ax + 3, ax + 5)], sk(1), 1);
  v.quad([X0, 0.05, Z1], [X1, 0.05, Z1], [X1, 0.05, Z0], [X0, 0.05, Z0], M.floor, C.floor); v.quad([X0, 3.2, Z0], [X1, 3.2, Z0], [X1, 3.2, Z1], [X0, 3.2, Z1], M.planks, C.pine); gable(v, X0 - T, X1 + T, Z0 - T, Z1 + T, 3.2, 2.5, 1.2, 0.42);
  // marquesina para la camilla y puertas opacas batientes
  const flaps = [-1, 1].map((s) => { const d = new Builder(), y0 = 0.05, w = 1.26; d.box(-0.05, y0, s < 0 ? 0 : -w, 0.05, 2.48, s < 0 ? w : 0, M.paint, 0xd8d5cd); const c = s < 0 ? w / 2 + 0.03 : -w / 2 - 0.03; d.quad([-0.055, 1.35, c - 0.28], [-0.055, 1.35, c + 0.28], [-0.055, 1.95, c + 0.28], [-0.055, 1.95, c - 0.28], M.sign, 0xffffff, SIGN.cross); d.box(-0.07, 0.95, s < 0 ? w - 0.16 : -w + 0.10, -0.05, 1.12, s < 0 ? w - 0.10 : -w + 0.16, M.metal, 0x9aa0a6); d.box(-0.058, y0, s < 0 ? 0 : -w, 0.058, 0.30, s < 0 ? w : 0, M.metal, 0x8f959b); const o = new THREE.Mesh(d.geometry(), mat); o.position.set(X0 - 0.17, A.y, A.z + s * 1.28); group.add(o); return o; });
  v.solid.push({ x0: X0 - 0.22, x1: X0, z0: A.z - 1.28, z1: A.z + 1.28, y0: 0.05, y1: 2.48 });
  // sala de recepción: lo que se ve al abrir
  v.box(X0 + 0.5, 3.12, A.z - 1.6, X0 + 8, 3.18, A.z - 1.3, M.light, 0xfff2dc); v.box(X0 + 0.5, 3.12, A.z + 1.3, X0 + 8, 3.18, A.z + 1.6, M.light, 0xfff2dc);
  v.box(X0 + 7.6, 0.05, Z0 + 0.1, X0 + 7.75, 3.2, A.z - 0.9, M.plaster, C.plaster); v.box(X0 + 7.6, 0.05, A.z + 0.9, X0 + 7.75, 3.2, Z1 - 0.1, M.plaster, C.plaster); v.box(X0 + 7.55, 0.05, A.z - 0.9, X0 + 7.6, 2.3, A.z + 0.9, M.paint, 0x8aa0a6);
  v.box(X0 + 1.2, 0.05, Z0 + 0.12, X0 + 4.6, 0.95, Z0 + 0.75, M.paint, 0xdfe1df); v.box(X0 + 1.15, 0.95, Z0 + 0.1, X0 + 4.65, 1.0, Z0 + 0.8, M.gloss, 0x59636b); v.box(X0 + 1.2, 1.5, Z0 + 0.12, X0 + 4.6, 2.3, Z0 + 0.45, M.paint, 0xc9cecd);
  for (const [x, h] of [[5.2, 1.7], [5.75, 1.7]] as const) v.box(X0 + x, 0.05, Z1 - 0.6, X0 + x + 0.5, h, Z1 - 0.1, M.paint, 0xb9bfbe); v.rbox(X0 + 1.4, 0.55, Z1 - 1.0, X0 + 3.4, 0.72, Z1 - 0.25, 0.05, M.fabric, 0x31586b); for (const x of [1.6, 3.2]) v.tube([X0 + x, 0.05, Z1 - 0.62], [X0 + x, 0.55, Z1 - 0.62], 0.03, M.metal, 0x9aa0a6, 8);
  v.box(X0 + 0.02, 0.05, A.z - 1.3, X0 + 7.5, 0.055, A.z - 1.24, M.paint, 0xb3150f); v.box(X0 + 0.02, 0.05, A.z + 1.24, X0 + 7.5, 0.055, A.z + 1.3, M.paint, 0xb3150f);
  v.box(X0 - 3.4, 2.75, A.z - 2.6, X0 - T, 2.90, A.z + 2.6, M.planks, C.dark); v.drift(X0 - 3.5, A.z - 2.7, X0 - T, A.z + 2.7, () => 2.88, 0.28, 6, 8); for (const z of [A.z - 2.4, A.z + 2.4]) v.box(X0 - 3.25, 0, z - 0.1, X0 - 3.05, 2.75, z + 0.1, M.planks, C.dark, true);
  v.box(X0 - 3.52, 2.60, A.z - 2.2, X0 - 3.42, 3.10, A.z + 2.2, M.paint, C.black); v.quad([X0 - 3.525, 2.62, A.z - 1.75], [X0 - 3.525, 2.62, A.z + 1.75], [X0 - 3.525, 3.08, A.z + 1.75], [X0 - 3.525, 3.08, A.z - 1.75], M.sign, 0xffffff, SIGN.aid);
  v.box(X0 - 2.2, 2.68, A.z - 0.7, X0 - 1.9, 2.75, A.z + 0.7, M.light, 0xffe6c0); v.solid.push({ x0: X0, x1: X1, z0: Z0, z1: Z1, y0: 0, y1: 5.6 });
  const aid = add(v, mat, A.y); add(vg, glass, A.y, 60);
  const lift = buildLift(f, mat, glass, group), chair = buildChair(f, mat, glass, group), station = buildStation(mat, glass), wing = buildWing(mat, glass); group.add(station.group, wing.group);

  bakeFloors([{ x0: R.x0, z0: R.z0, w: 18.4, d: 24, y: fl }, ...[LIFT_TOP, LIFT_BOT].map((q) => ({ x0: q.x - 8, z0: q.z - 9.4, w: 16, d: 18.8, y: q.y + 0.13 }))], [house.geometry, lift.casters[0].geometry, lift.casters[1].geometry]);

  const lifted = (s: Aabb[], y: number) => s.map((q) => ({ ...q, y0: q.y0 + y - (q.y0 === 0 ? 1 : 0), y1: q.y1 + y }));
  const solids = [...lifted(b.solid, BASE.y), ...lifted(wing.solid, BASE.y), ...lifted(v.solid, A.y), ...lift.solids, ...chair.solids, ...station.solids];
  return {
    group, mat, solids, house, aid, lift, chair,
    /** puertas del puesto médico: pedido y apertura real */ clinic: { want: 0, open: 0 },
    /** farolas, apliques de la entrada, garaje, helipuerto y marquesina del puesto médico */
    lamps: [...posts, ...chair.lamps, ...station.lamps, { x: DOOR.x + 1.6, y: BASE.y + 3.6, z: 40, p: 8, day: 0 }, { x: GAR.x1 + 1.2, y: BASE.y + 3.0, z: (GAR.z0 + GAR.z1) / 2, p: 6, day: 0 }, ...wing.lamps, { x: PAD_H.x, y: BASE.y + PAD_H.y + 3.4, z: PAD_H.z, p: 6, day: 0 }, { x: X0 - 2, y: A.y + 2.6, z: A.z, p: 7, day: 0 }],
    /** solo lo que da sombra */
    casters: [house, aid, ...wing.casters, ...lift.casters, ...chair.casters, ...station.casters],
    /** quien más cruza la puerta principal */ guests: [] as { x: number; z: number }[],
    /** girofaros: 0 apagados, 1 emergencia general. `glow` es el destello de este instante */ alarm: { on: 0, glow: 0, at: new THREE.Vector3(), mast: new THREE.Vector3(MAST.x + 0.6, BASE.y + 4.85, MAST.z) },
    update(dt: number, px: number, pz: number) {
      const by = (x: number, z: number) => Math.hypot(x - DOOR.x, z - DOOR.z) < 3.4, want = by(px, pz) || this.guests.some((q) => by(q.x, q.z)) ? 1 : 0;
      { const a = this.alarm, w = Math.max(0, Math.sin(G.uTime.value * 7.4)); a.glow = a.on * w ** 3; lit.forEach((o) => { o.visible = a.glow > 0.12; }); const inside = px > R.x0 && px < R.x1 && pz > R.z0 && pz < R.z1, k = inside ? (px < -55.1 ? 2 : 1) : 0; a.at.set(BEACON[k][0] + (k ? -0.35 : 0.3), BASE.y + BEACON[k][1] + (k ? -0.25 : 0.1), BEACON[k][2]); }
      open += (want - open) * (1 - Math.exp(-6 * dt));
      const k = this.clinic; const e = k.open * k.open * (3 - 2 * k.open); flaps[0].rotation.y = -e * 1.75; flaps[1].rotation.y = e * 1.75;
      leaves[0].position.z = -open * 0.98; leaves[1].position.z = open * 0.98;
    },
  };
}
export const inRoom = (x: number, z: number, m = 0) => x > ROOM.x0 - m && x < ROOM.x1 + T + m && z > ROOM.z0 - m && z < ROOM.z1 + m;
export const inGarage = (x: number, z: number) => (x > PASS.a - 0.5 && x < PASS.b + 0.5 && z >= ROOM.z1 && z <= GAR.z0) || x > GAR.x0 && x < GAR.x1 + T && z > GAR.z0 && z < GAR.z1;
