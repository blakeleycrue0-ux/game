/**
 * Ala norte de la base: cochera de motos y taller, comedor con sala de reunión, vestuario con duchas y dos dormitorios.
 * Se entra por las cocheras, o sin salir a la nieve por la galería acristalada que sale del garaje viejo.
 * Alturas relativas a la explanada (BASE.y); x y z del mundo.
 */
import * as THREE from 'three';
import { gable, wall } from './base';
import { Builder, M, nearOnly, structMaterial, type Aabb, type P3 } from './build';
import { BASE } from './layout';
import { SIGN } from './signs';
import { idleStraps } from './bed';
import { sledGeometry, snowmobileGeometry } from './vehicles';

/** contorno interior, tabique de la cochera y pasillo */
export const WING = { x0: -71, x1: -46, z0: 59, z1: 77, px: -58, c0: 67, c1: 69, fl: 0.06, eave: 4.25, rise: 3.3 };
/** galería entre el garaje viejo y la cochera nueva */
export const LINK = { x0: -49.7, x1: -47.7, z0: 55.4, z1: 59 };
/** sitio de la moto de reserva */
export const SPARE = { x: -50.2, z: 73.6, h: Math.PI / 2 };
/** tu litera: cama de abajo, al fondo a la derecha del primer dormitorio */
export const BUNK = { x: -58.55, z: 75.6 };
export const inWing = (x: number, z: number, m = 0) => (x > WING.x0 - m && x < WING.x1 + m && z > WING.z0 - m && z < WING.z1 + m) || (x > LINK.x0 - m && x < LINK.x1 + m && z > LINK.z0 - m && z <= LINK.z1);
export const WING_SPOTS = [
  { id: 'bunk', x: -59.9, z: 75.4, r: 1.3, label: 'Acostarte en tu litera' },
  { id: 'map', x: -63.2, z: 64.6, r: 1.5, label: 'Ver el plano de la reunión' },
  { id: 'meal', x: -69.5, z: 62.2, r: 1.5, label: 'Servirte algo caliente' },
  { id: 'stock', x: -53.4, z: 60.3, r: 1.5, label: 'Coger material' },
  { id: 'skis', x: -59.3, z: 64.6, r: 1.5, label: '' },
  { id: 'wear', x: -60.9, z: 62.4, r: 1.0, label: 'Cambiarte de ropa' },
  { id: 'garage', x: -56.4, z: 61.6, r: 1.3, label: 'Elegir moto' },
];
/** mesas del comedor */
export const TABLES: [number, number][] = [[-68.0, 61.35], [-65.3, 61.35]];

const C = { wood: 0x6b4630, dark: 0x33261d, stone: 0x8a8580, white: 0xe6e2da, plaster: 0xcfc6b8, red: 0xa3170f, steel: 0x8d9299, black: 0x15171a, pine: 0xa87e52, navy: 0x25303c, grey: 0x54585e, tile: 0xb9c3c4 };
type R4 = [number, number, number, number];
const uv = (x: number, y: number, w: number, h: number): R4 => [x / 1024, 1 - (y + h) / 512, (x + w) / 1024, 1 - y / 512];
const S = { garage: uv(0, 0, 1024, 112), beds: uv(0, 120, 340, 72), food: uv(342, 120, 340, 72), wash: uv(684, 120, 340, 72), plan: uv(0, 200, 512, 312), menu: uv(520, 200, 240, 312), mine: uv(768, 200, 256, 64), two: uv(768, 272, 256, 64), shop: uv(768, 344, 256, 64) };
function board() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d')!, F = '"Helvetica Neue", "Avenir Next", Arial, sans-serif'; g.textBaseline = 'middle';
  const s = (x: number, y: number, w: number, h: number, bg: string, fg: string, t: string, size: number) => { g.fillStyle = bg; g.fillRect(x, y, w, h); g.fillStyle = fg; g.font = `600 ${size}px ${F}`; g.textAlign = 'center'; g.fillText(t, x + w / 2, y + h / 2 + 3, w - 20); };
  s(0, 0, 1024, 112, '#1b1e22', '#f4f2ec', 'MOTOS Y TALLER', 76); s(0, 120, 340, 72, '#24282d', '#fff', 'Dormitorios', 42); s(342, 120, 340, 72, '#24282d', '#fff', 'Comedor', 42); s(684, 120, 340, 72, '#24282d', '#fff', 'Vestuario', 42);
  s(768, 200, 256, 64, '#a3170f', '#fff', 'Tu litera', 36); s(768, 272, 256, 64, '#24282d', '#fff', 'Dormitorio 2', 36); s(768, 344, 256, 64, '#d9a51e', '#16191e', 'Taller', 38);
  g.fillStyle = '#f3f2ee'; g.fillRect(0, 200, 512, 312); g.fillStyle = '#16191e'; g.textAlign = 'left'; g.font = `600 30px ${F}`; g.fillText('Plan del día', 22, 230); g.font = `400 21px ${F}`;
  [['8:30', 'Reunión y material'], ['9:00', 'Apertura de pistas'], ['12:30', 'Relevo de comida'], ['16:45', 'Último barrido'], ['17:30', 'Motos al garaje'], ['18:00', 'Entra la noche']].forEach(([a, b], i) => { const y = 272 + i * 38; g.fillStyle = '#8b2018'; g.fillText(a, 22, y); g.fillStyle = '#16191e'; g.fillText(b, 104, y); g.fillStyle = '#c9c7c0'; g.fillRect(22, y + 18, 468, 1.5); });
  g.fillStyle = '#20242a'; g.fillRect(520, 200, 240, 312); g.fillStyle = '#f4f2ec'; g.font = `600 30px ${F}`; g.fillText('Hoy', 540, 232); g.font = `400 23px ${F}`; ['Caldo', 'Lentejas', 'Tortilla', 'Pan y queso', 'Fruta'].forEach((t, i) => g.fillText(t, 540, 282 + i * 42));
  const t = new THREE.CanvasTexture(c); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 8; return t;
}

export function buildWing(mat: THREE.Material, glass: THREE.Material) {
  const b = new Builder(), g = new Builder(), q = new Builder(), f = new Builder(), W = WING, fl = W.fl, E = W.eave, T = 0.3, P = W.px, CH = 2.85, t = 0.12, zc = (W.z0 + W.z1) / 2, hw = (W.z1 - W.z0) / 2 + T;
  const roof = (z: number) => E + W.rise * (1 - Math.abs(z - zc) / hw);
  const sol = (x0: number, z0: number, x1: number, z1: number, y1: number, y0 = 0) => { b.solid.push({ x0, x1, z0, z1, y0, y1 }); };
  const at = (x = 0, z = 0, r = 0, y = 0) => { b.at(x, y, z, r); f.at(x, y, z, r); q.at(x, y, z, r); };
  const ext = (side: 0 | 1, inn: (y: number) => [number, number]) => (y0: number, _y: number, s: 0 | 1): [number, number] => (s === side ? (y0 < 0.95 ? [M.stone, C.stone] : [M.boards, C.wood]) : inn(y0));
  const room = (y: number): [number, number] => (y < 0.95 ? [M.boards, C.pine] : [M.plaster, C.plaster]), shop = (y: number): [number, number] => (y < 0.95 ? [M.concrete, 0x8c8984] : [M.boards, 0x8a6a4c]);
  const win = (a: number, c: number, y0 = 1.05, y1 = 2.4) => ({ a, b: c, y0, y1 }), door = (a: number, c: number, y1 = 2.25) => ({ a, b: c, y0: 0, y1, door: true });
  // ---------------------------------------------------------------- fachadas
  wall(b, g, 'z', W.x1, T, W.z0 - T, W.z1 + T, 0, E, [win(60.2, 64.0, 1.15, 2.9), { a: 65.4, b: 69.4, y0: 0, y1: 3.2, door: true }, { a: 71.6, b: 75.6, y0: 0, y1: 3.2, door: true }], ext(1, shop), 1);
  wall(b, g, 'z', W.x0 - T, T, W.z0 - T, W.z1 + T, 0, E, [win(60.6, 61.9, 1.5, 2.4), win(63.4, 64.7, 1.5, 2.4), win(67.3, 68.7), win(70.6, 72.2)], ext(0, room), 0);
  wall(b, g, 'x', W.z0 - T, T, W.x0, P, 0, E, [win(-69.8, -67.6), win(-66.4, -64.2), win(-61.4, -58.6, 1.95, 2.45)], ext(0, room), 0);
  wall(b, g, 'x', W.z0 - T, T, P, W.x1, 0, E, [door(LINK.x0 + 0.15, LINK.x1 - 0.15, 2.4)], ext(0, shop), 0);
  wall(b, g, 'x', W.z1, T, W.x0, P, 0, E, [win(-69.0, -66.6), win(-62.5, -60.1)], ext(1, room), 1);
  wall(b, g, 'x', W.z1, T, P, W.x1, 0, E, [win(-56.2, -53.0, 1.5, 2.9), win(-50.6, -47.8, 1.5, 2.9)], ext(1, shop), 1);
  gable(b, W.x0 - T, W.x1 + T, W.z0 - T, W.z1 + T, E, W.rise, 1.1, 0.42);
  // ---------------------------------------------------------------- tabiques
  const side = (k: 0 | 1) => (y: number, _y: number, s: 0 | 1): [number, number] => (s === k ? shop(y) : room(y)), inn = (y: number) => room(y);
  wall(b, g, 'z', P - t, t, W.z0, W.z1, 0, E, [door(W.c0 + 0.25, W.c1 - 0.25)], side(1), 2);
  wall(b, g, 'x', W.c0 - t, t, W.x0, P - t, 0, CH, [door(-67.2, -65.6), door(-60.7, -59.4)], inn, 2); wall(b, g, 'x', W.c1, t, W.x0, P - t, 0, CH, [door(-68.3, -67.0), door(-61.9, -60.6)], inn, 2);
  wall(b, g, 'z', -62 , t, W.z0, W.c0 - t, 0, CH, [], inn, 2); wall(b, g, 'z', -64.56, t, W.c1 + t, W.z1, 0, CH, [], inn, 2);
  for (const [x, n, m] of [[W.x1, -1, C.pine], [P, 1, 0x8a6a4c]] as const) { const v = (z: number, y: number) => b.vert([x, y, z], [n, 0, 0], m, M.boards), i = [v(W.z0 - T, E), v(W.z1 + T, E), v(zc, E + W.rise)]; n > 0 ? b.tri(i[1], i[0], i[2]) : b.tri(i[0], i[1], i[2]); }
  // suelos y techos
  const flat = (x0: number, z0: number, x1: number, z1: number, y: number, m: number, c: number) => b.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], m, c);
  b.box(W.x0 - T - 0.02, -0.9, W.z0 - T - 0.02, W.x1 + T + 0.5, 0.02, W.z1 + T + 0.02, M.concrete, 0x77767a, false, 'b');
  flat(P - t, W.z0, W.x1 + T, W.z1, fl, M.concrete, 0x7d7c7e); flat(W.x0, W.c0 - t, P - t, W.c1 + t, fl, M.floor, 0x6e6a64); flat(W.x0, W.z0, -62, W.c0 - t, fl, M.planks, 0x86623f); flat(-61.88, W.z0, P - t, W.c0 - t, fl, M.floor, 0x8c9796); flat(W.x0, W.c1 + t, P - t, W.z1, fl, M.planks, 0x8a6a4a);
  b.quad([W.x0, CH, W.z0], [P - t, CH, W.z0], [P - t, CH, W.z1], [W.x0, CH, W.z1], M.planks, 0xb99468); sol(W.x0, W.z0, P, W.z1, E, CH); for (let x = W.x0 + 1.4; x < P - 0.5; x += 2.1) b.box(x - 0.07, CH - 0.16, W.z0, x + 0.07, CH, W.z1, M.planks, C.dark, false, 't');
  for (const z of [65.4, 69.4, 71.6, 75.6]) flat(W.x1 - 11.5, z - 0.05, W.x1 + T, z + 0.05, fl + 0.006, M.paint, 0xd9a51e); // calles pintadas
  // ---------------------------------------------------------------- cerchas vistas y puente grúa del taller
  for (const x of [-55.2, -52.2, -49.2]) { b.box(x - 0.1, E - 0.28, W.z0, x + 0.1, E, W.z1, M.planks, C.wood); b.box(x - 0.09, E, zc - 0.09, x + 0.09, roof(zc) - 0.15, zc + 0.09, M.planks, C.wood); for (const s of [-1, 1]) { b.tube([x, E, zc + s * 0.1], [x, roof(zc + s * 4.4) - 0.2, zc + s * 4.4], 0.08, M.planks, C.wood, 6); b.tube([x, E - 0.05, zc + s * (hw - 0.4)], [x, roof(zc) - 0.25, zc], 0.1, M.planks, C.wood, 6); } }
  b.box(-57.6, E - 0.5, 74.4, -46.4, E - 0.28, 74.56, M.metal, 0xd9a51e); b.box(-54.35, E - 0.62, 74.32, -54.05, E - 0.5, 74.64, M.metal, C.grey); b.tube([-54.2, 2.25, 74.48], [-54.2, E - 0.6, 74.48], 0.012, M.metal, C.steel, 6); b.pipe([[-54.2, 2.25, 74.48], [-54.2, 2.12, 74.54], [-54.2, 2.03, 74.48], [-54.2, 2.10, 74.42]], 0.018, M.metal, C.red, 7);
  // portones recogidos arriba, con sus guías, y rótulos
  for (const [a, c] of [[65.4, 69.4], [71.6, 75.6]]) { for (let k = 0; k < 5; k++) b.box(W.x1 - 0.5 - k * 0.5, 3.34, a - 0.04, W.x1 - 0.04 - k * 0.5, 3.40, c + 0.04, M.metal, 0xb9bcc0); for (const z of [a - 0.07, c + 0.07]) { b.box(W.x1 - 2.7, 3.28, z - 0.03, W.x1 - 0.02, 3.34, z + 0.03, M.metal, C.steel); b.box(W.x1 - 0.1, fl, z - 0.03, W.x1 - 0.02, 3.3, z + 0.03, M.metal, C.steel); for (const k of [0.6, 2.6]) b.tube([W.x1 - k, 3.34, z], [W.x1 - k, 4.1, z], 0.012, M.metal, C.steel, 5); } for (const z of [a - 0.16, c + 0.16]) { b.tube([W.x1 + T + 0.28, 0, z], [W.x1 + T + 0.28, 0.9, z], 0.08, M.paint, 0xd9a51e, 12); sol(W.x1 + T + 0.2, z - 0.08, W.x1 + T + 0.36, z + 0.08, 0.9); } }
  const X = W.x1 + T; b.box(X, 3.42, 67.0, X + 0.07, 4.04, 74.0, M.paint, C.black); q.quad([X + 0.08, 3.46, 73.9], [X + 0.08, 3.46, 67.1], [X + 0.08, 4.0, 67.1], [X + 0.08, 4.0, 73.9], M.sign, 0xffffff, S.garage);
  // rótulos de pared: cara a +z (r=0), −z (π), +x (π/2), −x (−π/2)
  const art = (x: number, y: number, z: number, r: number, w: number, h: number, u: R4, own = true) => { at(x, z, r, y); b.box(-w / 2 - 0.02, -h / 2 - 0.02, 0, w / 2 + 0.02, h / 2 + 0.02, 0.025, M.paint, C.black); (own ? q : b).quad([-w / 2, -h / 2, 0.028], [w / 2, -h / 2, 0.028], [w / 2, h / 2, 0.028], [-w / 2, h / 2, 0.028], M.sign, 0xffffff, u); at(); };
  const Nz = W.c0 - t, HP = Math.PI / 2; art(-60.05, 2.5, W.c0, 0, 1.1, 0.23, S.wash); art(-66.4, 2.5, W.c0, 0, 1.1, 0.23, S.food); art(-61.25, 2.5, W.c1, Math.PI, 1.1, 0.23, S.beds); art(-67.65, 2.5, W.c1, Math.PI, 1.1, 0.27, S.two);
  art(P, 2.52, 68, HP, 1.4, 0.3, S.beds); art(P - t, 2.0, 75.6, -HP, 0.62, 0.155, S.mine); art(P, 2.75, 61.6, HP, 1.1, 0.275, S.shop);
  // ---------------------------------------------------------------- galería acristalada
  { const { x0, x1, z1 } = LINK, z0 = 55.7, e = z1 - T; b.box(x0 - 0.1, -0.5, z0, x1 + 0.1, fl, e, M.concrete, 0x77767a); flat(x0, z0 - T, x1, z1, fl + 0.006, M.rubber, 0x2b2e31); for (const [x, s] of [[x0, -1], [x1, 1]] as const) { b.box(x - 0.05, fl, z0, x + 0.05, 0.5, e, M.boards, C.wood); b.box(x - 0.05, 2.45, z0, x + 0.05, 2.6, e, M.metal, C.steel); for (const z of [z0 + 0.04, z0 + 1, z0 + 2, e - 0.04]) b.box(x - 0.04, 0.5, z - 0.04, x + 0.04, 2.45, z + 0.04, M.metal, C.steel); for (const k of [1, -1]) k > 0 ? g.quad([x, 0.5, e], [x, 0.5, z0], [x, 2.45, z0], [x, 2.45, e], M.glass, 0xffffff) : g.quad([x, 0.5, z0], [x, 0.5, e], [x, 2.45, e], [x, 2.45, z0], M.glass, 0xffffff); sol(Math.min(x, x + s * 0.1), z0, Math.max(x, x + s * 0.1), e, 2.6); }
    b.box(x0 - 0.25, 2.6, z0 - 0.02, x1 + 0.25, 2.74, e, M.planks, C.dark); b.drift(x0 - 0.28, z0 + 0.02, x1 + 0.28, e - 0.02, () => 2.73, 0.3, 6, 7); sol(x0 - 0.25, z0, x1 + 0.25, e, 3.05, 2.6); b.box(-48.95, 2.56, 57.0, -48.45, 2.6, 57.4, M.light, 0xffe2b8); }
  // ---------------------------------------------------------------- taller: banco, herramientas, estantería, trineos, moto en reparación
  b.box(P + 0.02, 0.86, 59.9, P + 0.78, 0.92, 63.4, M.planks, 0x7d5c3c); for (const z of [60.0, 61.6, 63.2]) { b.box(P + 0.06, fl, z, P + 0.12, 0.86, z + 0.08, M.metal, C.steel); b.box(P + 0.66, fl, z, P + 0.72, 0.86, z + 0.08, M.metal, C.steel); } sol(P, 59.9, P + 0.78, 63.4, 0.95); f.box(P + 0.01, 1.15, 60.0, P + 0.04, 2.35, 63.3, M.planks, 0x8c6a45);
  for (let k = 0; k < 14; k++) { const z = 60.15 + k * 0.22, y = 2.25 - (k % 3) * 0.06, l = 0.28 + ((k * 7) % 5) * 0.09; f.tube([P + 0.07, y, z], [P + 0.07, y - l, z], 0.014, M.metal, k % 4 ? C.steel : C.red, 6); if (k % 3 === 0) f.rbox(P + 0.05, y - l - 0.1, z - 0.03, P + 0.1, y - l, z + 0.03, 0.01, M.rubber, C.red); }
  f.rbox(P + 0.2, 0.92, 60.2, P + 0.62, 1.2, 60.9, 0.03, M.paint, C.red); f.rbox(P + 0.45, 0.92, 62.2, P + 0.68, 1.12, 62.42, 0.02, M.metal, 0x2f5f86); f.tube([P + 0.35, 1.02, 62.31], [P + 0.8, 1.02, 62.31], 0.03, M.metal, C.steel, 8); for (let k = 0; k < 4; k++) f.tube([P + 0.3, 0.92, 61.2 + k * 0.14], [P + 0.3, 1.08, 61.2 + k * 0.14], 0.05, M.metal, [0x6c7278, 0xd0802a, 0x2f6d9a, 0x6c7278][k], 10);
  { const x0 = -55.9, x1 = -50.9, z = W.z0; for (const y of [0.15, 0.78, 1.41, 2.04]) b.box(x0, fl + y, z, x1, fl + y + 0.035, z + 0.6, M.metal, 0x767c84); for (const x of [x0, -54.25, -52.6, x1 - 0.05]) for (const o of [0, 0.55]) b.box(x, fl, z + o, x + 0.05, 2.35, z + o + 0.05, M.metal, 0x4c5157); sol(x0, z, x1, z + 0.62, 2.3);
    for (let r = 0; r < 4; r++) for (let x = x0 + 0.14, k = r; x < x1 - 0.5; k++) { const w = 0.42 + ((k * 5 + r) % 4) * 0.1, h = 0.26 + ((k * 3 + r) % 3) * 0.07, y = fl + 0.185 + r * 0.63; if ((k * 7 + r * 3) % 6 === 4) { for (let j = 0; j < 2; j++) f.tube([x + 0.2, y + 0.14, z + 0.1 + j * 0.02], [x + 0.2, y + 0.14, z + 0.45], 0.14, M.fabric, [0xb52a1c, 0x2f6d9a][k % 2], 14); } else f.rbox(x, y, z + 0.06, x + w, y + h, z + 0.54, 0.03, M.paint, [C.red, 0xd0802a, C.navy, 0x5a636c, 0x49624e][(k * 3 + r) % 5]); x += w + 0.08; } }
  const mob = snowmobileGeometry(), sl = sledGeometry(), cover = idleStraps(0.19, 0.262), group = new THREE.Group(), put = (o: THREE.BufferGeometry, x: number, y: number, z: number, h: number) => { const m = new THREE.LOD(); m.addLevel(new THREE.Mesh(o, mat), 0); m.addLevel(new THREE.Object3D(), 70); m.position.set(x, y, z); m.rotation.y = -h; group.add(m); };
  // elevador con la moto en reparación
  b.box(-55.9, fl, 73.35, -52.5, 0.12, 74.45 + 0.9, M.metal, 0x3d4247); b.box(-55.7, 0.62, 73.7, -52.7, 0.70, 75.0, M.metal, 0xd9a51e); for (const z of [73.85, 74.85]) for (const s of [-1, 1]) b.tube([-54.2 - s * 1.1, 0.12, z], [-54.2 + s * 1.1, 0.62, z], 0.045, M.metal, C.steel, 8); put(mob, -54.2, 0.70, 74.35, -HP); sol(-55.9, 73.35, -52.5, 75.35, 1.9);
  // camillas de reserva, una con la funda puesta
  put(sl, -52.2, fl, 62.4, 0); put(cover, -52.2, fl, 62.4, 0); put(sl, -54.0, fl, 62.4, 0); for (const x of [-52.2, -54.0]) sol(x - 0.42, 61.0, x + 0.42, 63.7, 0.6);
  // bidones, extintor y compresor en el rincón
  for (const [x, z, c] of [[-46.55, 76.45, 0x2f5f86], [-47.2, 76.5, C.red]] as const) { b.tube([x, fl, z], [x, 0.94, z], 0.28, M.metal, c, 20); for (const y of [0.34, 0.64]) b.tube([x, y, z], [x, y + 0.03, z], 0.292, M.metal, c, 20); sol(x - 0.28, z - 0.28, x + 0.28, z + 0.28, 0.95); }
  b.tube([-57.2, 0.42, 71.0], [-57.2, 0.42, 72.3], 0.25, M.paint, 0x2f5f86, 18); b.rbox(-57.4, 0.66, 71.3, -57.0, 1.0, 71.9, 0.03, M.metal, C.grey); for (const z of [71.2, 72.1]) b.box(-57.4, fl, z - 0.03, -57.0, 0.25, z + 0.03, M.metal, C.black); sol(-57.5, 70.9, -56.9, 72.4, 1.0); f.pipe([[-57.2, 0.7, 72.2], [-57.6, 0.5, 72.6], [-57.7, 1.5, 72.8], [-57.7, 1.5, 73.0]], 0.014, M.rubber, 0xd0802a, 6);
  at(W.x1 - 0.02, 70.5, -HP); b.tube([0, 0.5, 0.1], [0, 0.95, 0.1], 0.075, M.gloss, 0xa81408, 16); b.quad([-0.13, 1.25, 0.01], [0.13, 1.25, 0.01], [0.13, 1.51, 0.01], [-0.13, 1.51, 0.01], M.sign, 0xffffff, SIGN.ext); at();
  // ---------------------------------------------------------------- comedor: cocina, mesas y rincón de reunión
  const K = W.x0; b.box(K, fl, 60.2, K + 0.62, 0.92, 65.0, M.boards, 0x7d8a84); b.box(K, 0.92, 60.15, K + 0.66, 0.97, 65.05, M.concrete, 0x4f5356); for (let k = 0; k < 8; k++) { f.box(K + 0.62, 0.12, 60.22 + k * 0.6, K + 0.635, 0.88, 60.78 + k * 0.6, M.paint, 0x8b978f); f.box(K + 0.635, 0.78, 60.4 + k * 0.6, K + 0.65, 0.80, 60.6 + k * 0.6, M.metal, C.steel); } sol(K, 60.15, K + 0.66, 65.05, 1.0);
  b.rbox(K + 0.02, fl, 65.15, K + 0.68, 1.95, 65.85, 0.03, M.metal, 0xb9bcc0); f.box(K + 0.68, 0.9, 65.25, K + 0.71, 1.5, 65.28, M.metal, C.grey); sol(K, 65.1, K + 0.7, 65.9, 2);
  f.box(K + 0.1, 0.971, 62.3, K + 0.56, 0.98, 63.0, M.gloss, C.black); f.tube([K + 0.33, 0.98, 62.5], [K + 0.33, 1.22, 62.5], 0.15, M.metal, 0xa9adb2, 22); f.tube([K + 0.33, 1.22, 62.5], [K + 0.33, 1.24, 62.5], 0.155, M.metal, 0x8d9299, 22); f.rbox(K + 0.1, 0.97, 61.2, K + 0.42, 1.38, 61.6, 0.03, M.gloss, C.black); f.box(K + 0.42, 1.24, 61.32, K + 0.425, 1.28, 61.48, M.light, 0x7fd0ff); f.box(K + 0.12, 0.965, 63.6, K + 0.5, 0.975, 64.3, M.metal, 0xa9adb2); f.pipe([[K + 0.1, 0.97, 63.95], [K + 0.1, 1.26, 63.95], [K + 0.28, 1.26, 63.95], [K + 0.28, 1.2, 63.95]], 0.014, M.metal, C.steel, 7);
  for (let k = 0; k < 7; k++) f.tube([K + 0.2 + (k % 2) * 0.1, 0.97, 64.45 + Math.floor(k / 2) * 0.12], [K + 0.2 + (k % 2) * 0.1, 1.06, 64.45 + Math.floor(k / 2) * 0.12], 0.04, M.paint, [C.white, C.red, C.navy][k % 3], 12); b.box(K, 2.46, 60.2, K + 0.35, 2.5, 65.0, M.planks, C.pine);
  for (const [x, z] of TABLES) { b.rbox(x - 0.95, 0.74, z - 0.42, x + 0.95, 0.80, z + 0.42, 0.02, M.planks, 0xa67c4e); for (const s of [-1, 1]) { b.tube([x + s * 0.7, fl, z], [x + s * 0.7, 0.74, z], 0.035, M.metal, C.steel, 8); b.rbox(x - 0.95, 0.47, z + s * 1.0 - 0.15, x + 0.95, 0.52, z + s * 1.0 + 0.15, 0.02, M.planks, 0x8a6844); for (const e of [-0.75, 0.75]) b.box(x + e - 0.03, fl, z + s * 1.0 - 0.12, x + e + 0.03, 0.47, z + s * 1.0 + 0.12, M.metal, C.steel); sol(x - 0.95, z + s * 1.0 - 0.17, x + 0.95, z + s * 1.0 + 0.17, 0.54); } sol(x - 0.95, z - 0.42, x + 0.95, z + 0.42, 0.82);
    for (const [u, v, c] of [[-0.5, 0.2, C.white], [0.45, -0.18, C.red], [0.1, 0.25, C.navy]] as const) { f.tube([x + u, 0.80, z + v], [x + u, 0.89, z + v], 0.04, M.paint, c, 12); f.tube([x + u, 0.875, z + v], [x + u, 0.878, z + v], 0.035, M.paint, 0x2a1609, 12); } f.tube([x - 0.45, 0.80, z - 0.2], [x - 0.45, 0.815, z - 0.2], 0.12, M.paint, C.white, 20, 0.14); f.loft([[-0.09, 0.5], [-0.05, 1], [0.05, 1], [0.09, 0.5]].map(([d, k]) => ({ z: z + 0.02 + d, x, y: 0.83, w: 0.17 * k, u: 0.06 * k, d: 0.03 })), M.fabric, 0x6a4220, 12); }
  const e = -62; b.box(e - 0.04, 1.05, 63.3, e, 2.55, 65.9, M.paint, C.black); b.quad([e - 0.045, 1.10, 63.35], [e - 0.045, 1.10, 65.85], [e - 0.045, 2.50, 65.85], [e - 0.045, 2.50, 63.35], M.sign, 0xffffff, SIGN.map); art(e, 1.75, 62.2, -HP, 1.55, 0.945, S.plan); art(-69.2, 1.75, Nz, Math.PI, 0.62, 0.8, S.menu); art(-63.6, 1.8, W.z0, 0, 0.6, 0.84, SIGN.poster2 as R4, false);
  const seat = (x: number, z: number, h: number) => { at(x, z, h); f.rbox(-0.22, 0.44, -0.21, 0.22, 0.475, 0.21, 0.02, M.paint, 0x2f3a44); f.rbox(-0.21, 0.62, 0.19, 0.21, 0.90, 0.225, 0.02, M.paint, 0x2f3a44); for (const s of [-1, 1]) { f.tube([s * 0.19, fl, -0.19], [s * 0.19, 0.45, -0.17], 0.012, M.metal, C.steel, 6); f.tube([s * 0.19, fl, 0.22], [s * 0.19, 0.9, 0.21], 0.012, M.metal, C.steel, 6); } at(); sol(x - 0.24, z - 0.24, x + 0.24, z + 0.24, 0.9); };
  for (const z of [63.5, 64.3, 65.7]) seat(-64.7, z, HP);
  // ---------------------------------------------------------------- vestuario: duchas, taquillas, secabotas y esquís de repuesto
  const V = -61.88, Vx = P - t; for (let k = 0; k < 3; k++) { const x0 = V + k * 1.28, x1 = x0 + 1.28; b.box(x0, fl, W.z0, x1, fl + 0.05, W.z0 + 1.2, M.concrete, 0xc7cccb); b.box(x0, fl, W.z0, x1, 1.9, W.z0 + 0.03, M.gloss, C.tile); for (const x of k ? [x0] : [x0, V + 3.84]) b.box(x - 0.02, fl, W.z0, x + 0.02, 2.0, W.z0 + 1.2, M.gloss, 0xdfe4e3); const m = (x0 + x1) / 2; f.pipe([[m, 1.0, W.z0 + 0.06], [m, 2.15, W.z0 + 0.06], [m, 2.2, W.z0 + 0.3]], 0.012, M.metal, C.steel, 7); f.tube([m, 2.2, W.z0 + 0.3], [m, 2.15, W.z0 + 0.31], 0.03, M.metal, C.steel, 14, 0.09); f.rbox(m - 0.1, 1.0, W.z0 + 0.03, m + 0.1, 1.06, W.z0 + 0.1, 0.01, M.metal, C.steel); f.tube([m, fl + 0.05, W.z0 + 0.6], [m, fl + 0.054, W.z0 + 0.6], 0.06, M.metal, C.grey, 14);
    const n = k === 1 ? 14 : 5, L = k === 1 ? 1.2 : 0.4; for (let i = 0; i < n; i++) { const X0 = x0 + 0.05 + (i / n) * L, X1 = x0 + 0.05 + ((i + 1) / n) * L, z = (j: number) => W.z0 + 1.18 + Math.sin(j * 1.7) * 0.035; const Q: [P3, P3, P3, P3] = [[X0, 0.25, z(i)], [X1, 0.25, z(i + 1)], [X1, 1.98, z(i + 1)], [X0, 1.98, z(i)]]; f.quad(...Q, M.fabric, 0x9fb4bb); f.quad(Q[1], Q[0], Q[3], Q[2], M.fabric, 0x9fb4bb); } } b.tube([V, 2.0, W.z0 + 1.18], [V + 3.84, 2.0, W.z0 + 1.18], 0.014, M.metal, C.steel, 8); sol(V, W.z0, V + 3.84, W.z0 + 1.22, 2.0);
  for (let i = 0; i < 7; i++) { const z = 61.0 + i * 0.56, c = i === 2 ? 0xb01d12 : 0x68717b; b.box(V, fl + 0.05, z, V + 0.5, 1.95, z + 0.54, M.paint, i === 2 ? C.red : 0x5a626b); f.box(V + 0.5, fl + 0.07, z + 0.012, V + 0.515, 1.93, z + 0.528, M.paint, c); for (let k = 0; k < 4; k++) f.box(V + 0.513, 1.64 + k * 0.045, z + 0.16, V + 0.52, 1.655 + k * 0.045, z + 0.38, M.paint, C.black); f.box(V + 0.515, 1.0, z + 0.06, V + 0.535, 1.16, z + 0.085, M.metal, C.steel); } sol(V, 61.0, V + 0.52, 64.95, 2.0);
  b.rbox(-60.55, 0.42, 61.4, -60.15, 0.47, 64.0, 0.02, M.planks, C.pine); for (const z of [61.7, 63.7]) b.box(-60.5, fl, z - 0.04, -60.2, 0.42, z + 0.04, M.metal, C.steel); sol(-60.55, 61.4, -60.15, 64.0, 0.5); f.rbox(-60.52, 0.47, 62.0, -60.2, 0.56, 62.4, 0.03, M.fabric, 0x3f6f93);
  b.box(Vx - 0.34, 0.25, 61.0, Vx, 0.31, 63.2, M.metal, C.grey); for (let k = 0; k < 7; k++) { const z = 61.18 + k * 0.3; f.pipe([[Vx - 0.17, 0.31, z], [Vx - 0.17, 0.72 + (k % 2) * 0.45, z]], 0.02, M.metal, C.steel, 6); if (k === 3) continue; const y = 0.55 + (k % 2) * 0.45, c = [0x23262a, 0x8a1f18, 0x2c4a6c, 0xbfc3c4][k % 4]; f.tube([Vx - 0.17, y + 0.06, z], [Vx - 0.17, y + 0.34, z], 0.06, M.paint, c, 12, 0.055); f.rbox(Vx - 0.34, y + 0.32, z - 0.05, Vx - 0.1, y + 0.43, z + 0.05, 0.03, M.paint, c); } sol(Vx - 0.36, 61.0, Vx, 63.2, 1.4);
  for (const y of [0.5, 1.35]) b.box(Vx - 0.1, y, 63.9, Vx, y + 0.07, 66.1, M.planks, C.dark); for (let k = 0; k < 8; k++) { const z = 64.0 + k * 0.26, c = [0xb5271c, 0x1f4f86, 0xd9d7d1, 0x23262a, 0x3c7a55][k % 5]; if (k === 5) continue; for (const o of [0, 0.09]) f.rbox(Vx - 0.14, fl + 0.02, z + o, Vx - 0.11, 1.68 + (k % 3) * 0.07, z + o + 0.08, 0.006, M.gloss, c); f.tube([Vx - 0.16, fl + 0.02, z + 0.2], [Vx - 0.12, 1.2, z + 0.2], 0.009, M.metal, C.black, 5); } sol(Vx - 0.2, 63.9, Vx, 66.1, 1.7);
  // ---------------------------------------------------------------- dormitorios: cuatro literas por cuarto, armarios y mesa bajo la ventana
  const INK = [0x49748c, 0x7a2018, 0x49624e, 0xb0851f], bunk = (x: number, z: number, s: 1 | -1, k: number, mine = false) => { // cabecera al norte; `s`: hacia qué lado (x) cae el pasillo
    at(x, z); for (const u of [-0.47, 0.47]) for (const v of [-1.02, 1.02]) b.box(u - 0.035, fl, v - 0.035, u + 0.035, 1.95, v + 0.035, M.planks, C.pine);
    for (const [i, y] of [0.34, 1.34].entries()) { const c = mine && !i ? C.red : INK[(k + i) % 4]; for (const u of [-0.47, 0.47]) b.box(u - 0.02, y - 0.02, -1.0, u + 0.02, y + 0.14, 1.0, M.planks, C.pine); b.box(-0.47, y - 0.02, -1.02, 0.47, y + 0.02, 1.02, M.planks, 0x8a6844); b.rbox(-0.44, y + 0.02, -0.99, 0.44, y + 0.18, 0.99, 0.04, M.fabric, 0xe2e0d8); b.rbox(-0.45, y + 0.10, -0.98, 0.45, y + 0.225, 0.42, 0.05, M.fabric, c); b.rbox(-0.46, y + 0.15, 0.36, 0.46, y + 0.235, 0.56, 0.03, M.fabric, 0xe9e7e0); b.rbox(-0.30, y + 0.17, 0.62, 0.30, y + 0.29, 0.95, 0.05, M.fabric, 0xf2f1ec); for (const v of [-1.02, 1.02]) b.box(-0.47, y + 0.18, v - 0.015, 0.47, y + 0.42, v + 0.015, M.planks, C.pine);
      f.box(-s * 0.40, y + 0.55, 0.90, -s * 0.34, y + 0.62, 0.98, M.metal, C.black); f.box(-s * 0.39, y + 0.54, 0.91, -s * 0.35, y + 0.55, 0.97, M.light, 0xffdca6); }
    b.box(s * 0.47 - 0.02, 1.66, -0.35, s * 0.47 + 0.02, 1.74, 1.0, M.planks, C.pine); for (const v of [-0.98, -0.62]) b.box(s * 0.50, fl, v - 0.02, s * 0.54, 1.75, v + 0.02, M.planks, C.pine); for (const y of [0.35, 0.65, 0.95, 1.25, 1.55]) b.box(s * 0.50, y, -0.98, s * 0.54, y + 0.035, -0.62, M.planks, C.pine);
    f.rbox(-0.38, fl, 0.1, 0.38, 0.28, 0.8, 0.02, M.fabric, [0x2b2e31, 0x8a1f18, 0x2c4a6c][k % 3]); at(); sol(x - 0.5, z - 1.05, x + 0.5, z + 1.05, 1.95); };
  for (const [r, x0, x1] of [[0, -64.44, P - t], [1, W.x0, -64.56]] as const) {
    for (const [i, [x, s]] of ([[x0 + 0.53, 1], [x1 - 0.53, -1]] as const).entries()) for (const [j, z] of [73.2, 75.6].entries()) bunk(x, z, s, r * 2 + i * 2 + j, !r && !!i && !!j);
    // armarios a los pies, junto a la puerta
    const wz = W.c1 + t; for (let k = 0; k < 3; k++) { const z = wz + 0.08 + k * 0.62; b.box(x1 - 0.55, fl, z, x1, 2.05, z + 0.6, M.boards, C.pine); f.box(x1 - 0.565, fl + 0.05, z + 0.015, x1 - 0.55, 2.02, z + 0.585, M.boards, 0xb98e60); f.box(x1 - 0.59, 1.0, z + 0.48, x1 - 0.565, 1.14, z + 0.5, M.metal, C.black); } sol(x1 - 0.56, wz, x1, wz + 1.96, 2.05);
    const m = (x0 + x1) / 2 + (r ? 0.1 : 0); b.rbox(m - 0.7, 0.72, W.z1 - 0.55, m + 0.7, 0.76, W.z1, 0.015, M.planks, 0xa67c4e); for (const u of [-0.64, 0.64]) b.box(m + u - 0.025, fl, W.z1 - 0.5, m + u + 0.025, 0.72, W.z1 - 0.05, M.metal, C.steel); sol(m - 0.7, W.z1 - 0.55, m + 0.7, W.z1, 0.78); seat(m, W.z1 - 0.85, Math.PI);
    at(m + 0.45, W.z1 - 0.28, 0, 0.76); f.tube([0, 0, 0], [0, 0.015, 0], 0.07, M.metal, C.black, 16); f.pipe([[0, 0, 0], [0, 0.3, 0.05], [0, 0.36, -0.1]], 0.008, M.metal, C.black, 6); f.tube([0, 0.38, -0.08], [0, 0.31, -0.13], 0.03, M.metal, C.red, 14, 0.07); at(); for (let k = 0; k < 5; k++) f.box(m - 0.55 + k * 0.04, 0.76, W.z1 - 0.3, m - 0.515 + k * 0.04, 0.96 - (k % 2) * 0.03, W.z1 - 0.14, M.paint, [0x6b2a1c, C.navy, 0x3d5642, 0x8a7a5c, 0x4c4f53][k]);
    if (!r) for (const [i, c] of [C.red, C.black, 0xc08a1e].entries()) { const z = 70.1 + i * 0.5; f.box(x0, 1.7, z - 0.02, x0 + 0.09, 1.73, z + 0.02, M.metal, C.black); f.loft([[-0.14, 0.5], [-0.07, 1], [0.07, 1], [0.14, 0.5]].map(([d, k]) => ({ z: z + d, x: x0 + 0.13, y: 1.32, w: 0.1 * k, u: 0.36, d: 0.42 })), M.fabric, c, 12); }
    at(m, 72.6); f.rbox(-1.1, fl, -1.6, 1.1, fl + 0.018, 1.6, 0.01, M.fabric, r ? 0x3f4d45 : 0x5a2f28); at(); if (!r) art(x0, 1.7, 71.75, HP, 0.5, 0.7, SIGN.poster1 as R4, false);
  }
  // pasillo: extintor, botiquín y cuadros
  for (const [x, u] of [[-64.0, SIGN.photo1], [-62.7, SIGN.photo2], [-70.1, SIGN.photo3]] as const) art(x, 1.6, W.c1, Math.PI, 0.8, 0.55, u as R4, false); art(-63.4, 1.6, W.c0, 0, 0.75, 1.05, SIGN.info as R4, false); at(-64.6, W.c0, 0); f.tube([0, 0.5, 0.1], [0, 0.95, 0.1], 0.075, M.gloss, 0xa81408, 16); at();
  // ---------------------------------------------------------------- luz
  const lamps: { x: number; y: number; z: number; p: number; day: number }[] = [], lamp = (x: number, y: number, z: number, p: number, day = 0.42) => lamps.push({ x, y: BASE.y + y, z, p, day });
  for (const [x, z] of [[-54, 62.6], [-49, 62.6], [-54, 68.2], [-49, 68.2], [-54, 73.4], [-49, 73.4]]) { b.box(x - 0.75, E - 0.62, z - 0.1, x + 0.75, E - 0.56, z + 0.1, M.paint, C.white); b.box(x - 0.7, E - 0.635, z - 0.07, x + 0.7, E - 0.62, z + 0.07, M.light, 0xe8f0ff); for (const s of [-0.6, 0.6]) b.tube([x + s, E - 0.56, z], [x + s, roof(z) - 0.1, z], 0.008, M.metal, C.black, 5); }
  for (const [x, z] of [[-52.5, 62.8], [-52.5, 68.2], [-52.5, 73.4]]) lamp(x, E - 0.8, z, 10);
  for (const [x, z, p] of [[-66.6, 61.4, 8], [-65.6, 64.9, 6], [-59.9, 62.9, 7], [-66.5, 68, 5], [-60.2, 68, 5], [-61.2, 72.6, 7], [-67.8, 72.6, 7]]) { b.tube([x, CH - 0.05, z], [x, CH, z], 0.2, M.paint, C.white, 24); b.tube([x, CH - 0.06, z], [x, CH - 0.05, z], 0.18, M.light, 0xffe2b8, 24); lamp(x, CH - 0.2, z, p); }
  for (const z of [64.7, 70.5, 76.3]) { b.rbox(X + 0.02, 3.1, z - 0.12, X + 0.3, 3.2, z + 0.12, 0.02, M.paint, C.black); b.box(X + 0.06, 3.09, z - 0.09, X + 0.26, 3.1, z + 0.09, M.light, 0xffdca6); } lamp(W.x1 + 1.5, 3.1, 70.5, 9, 0);
  const shell = new THREE.Mesh(b.geometry(), mat), pane = new THREE.Mesh(g.geometry(), glass), signs = new THREE.Mesh(q.geometry(), structMaterial(board())); pane.renderOrder = 60;
  group.add(shell, pane, signs, nearOnly(f.geometry(), mat, 70)); group.position.y = BASE.y;
  return { group, solid: b.solid as Aabb[], lamps, casters: [shell] };
}
