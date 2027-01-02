/** Atlas de rótulos, plano de la estación y marcas: un único lienzo de 1024². */
import * as THREE from 'three';
import { AID, AREA, BASE, CHAIR, driveAt, LIFT_BOT, roadAt, LIFT_TOP, REFUGE, RUNS, SECTORS } from './layout';
import { COLOR, LEVEL_NAME } from './runs';
import type { HeightField } from './terrain';

type R = [number, number, number, number];
/** el lienzo mide 2048 × 1024: la mitad derecha lleva carteles, pantallas y papeles */
const N = 1024, NX = 2048;
const uv = (x: number, y: number, w: number, h: number): R => [x / NX, 1 - (y + h) / N, (x + w) / NX, 1 - y / N];
export const SIGN = {
  map: uv(4, 4, 1016, 520), base: uv(0, 532, 760, 84), h: uv(780, 540, 228, 228), aid: uv(0, 624, 512, 72), garage: uv(0, 704, 380, 56), ops: uv(392, 704, 370, 56),
  info: uv(0, 768, 250, 250), blue: uv(258, 784, 380, 60), slow: uv(646, 784, 370, 60), lift: uv(258, 852, 380, 60), risk: uv(646, 852, 370, 60), nurse: uv(258, 920, 380, 48), rest: uv(646, 920, 370, 48), screen: uv(258, 972, 180, 50), screen2: uv(446, 972, 180, 50), cross: uv(640, 972, 48, 48), num: uv(700, 972, 320, 48),
  poster1: uv(1028, 4, 248, 348), poster2: uv(1284, 4, 248, 348), poster3: uv(1540, 4, 248, 348), board: uv(1028, 360, 336, 252), radar: uv(1372, 360, 336, 190), cams: uv(1712, 360, 332, 190),
  paper1: uv(1796, 4, 80, 113), paper2: uv(1880, 4, 80, 113), paper3: uv(1964, 4, 80, 113), photo1: uv(1796, 124, 122, 84), photo2: uv(1922, 124, 122, 84), photo3: uv(1796, 212, 248, 140),
  heliSign: uv(1372, 556, 224, 165), clock: uv(1604, 556, 120, 120), ext: uv(1732, 556, 90, 90), aed: uv(1828, 556, 90, 90), exit: uv(1924, 556, 120, 45), keys: uv(1604, 682, 256, 80), pass: uv(1604, 780, 380, 60), tele: uv(1604, 850, 432, 60),
  park: uv(1604, 918, 436, 102), shut: uv(1378, 918, 220, 102),
  chair: uv(1376, 728, 220, 44), barDown: uv(1376, 776, 220, 44), barUp: uv(1376, 824, 220, 44), wait: uv(1376, 872, 220, 42),
};
/** rótulo y disco de cada pista, por número */
export const runSign = (n: number): R => uv(1028, 620 + (n - 1) * 36, 342, 35), runDisc = (n: number): R => uv(1028, 620 + (n - 1) * 36, 42, 35);
/** rótulo de cada sector de patrulla */ export const sectorSign = (i: number): R => uv(1872, 650 + i * 25, 108, 24);
/** Rectángulo del mundo que cubre el plano. El plano va girado: cima a la izquierda. */
export const MAPW = { z0: 110, z1: -1376, x0: -380, x1: 380 };
export let mapCanvas: HTMLCanvasElement;

/** Trozo del mundo que dibuja un plano, visto desde arriba y sin espejo. `turn`: cima a la izquierda y el este abajo; si no, cima arriba y el este a la izquierda, como se ve desde el valle. */
export interface MapView { x0: number; x1: number; z0: number; z1: number; turn: boolean }
export const WHOLE: MapView = { ...MAPW, turn: true };
/** zona baja ampliada: pueblo, hospital, telecabina y carretera */
export const VALLEY: MapView = { x0: -140, x1: 372, z0: -1114, z1: -1376, turn: false };
export const project = (v: MapView, w: number, h: number) => (x: number, z: number): [number, number] => v.turn ? [((z - v.z0) / (v.z1 - v.z0)) * w, ((x - v.x0) / (v.x1 - v.x0)) * h] : [((x - v.x1) / (v.x0 - v.x1)) * w, ((z - v.z0) / (v.z1 - v.z0)) * h];
/** Plano de la estación, dibujado a partir del relieve real del juego. */
export function drawMap(f: HeightField, w = 1016, h = 520, labels = true, v: MapView = WHOLE, houses: readonly (readonly number[])[] = []) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const at = project(v, w, h);
  const g = c.getContext('2d')!, im = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const X = v.turn ? v.x0 + ((v.x1 - v.x0) * y) / h : v.x1 + ((v.x0 - v.x1) * x) / w, Z = Math.max(AREA.z0 + 3, Math.min(v.z0 + ((v.z1 - v.z0) * (v.turn ? x / w : y / h)), AREA.z0 + AREA.d - 3)), a = f.height(X, Z), gx = f.height(X + 3, Z) - a, gz = f.height(X, Z - 3) - a, l = 0.80 + gx * 0.055 - gz * 0.03;
    const i = (y * w + x) * 4, q = v.turn ? 20 : 10, k = (a / q) % 1, line = Math.min(Math.abs(k), Math.abs(1 - k), Math.abs(1 + k)) < Math.hypot(gx, gz) / 3 / q * (v.turn ? 0.9 : 0.35) ? 0.86 : 1, wood = f.edgeAt(X, Z) > 3 ? 1 : 0;
    const t = Math.min(1, l) * line * 255, road = roadAt(X, Z).d < 3.6 || driveAt(X, Z) < 0 ? 1 : 0;
    im.data[i] = t * (road ? 0.72 : wood ? 0.80 : 0.97); im.data[i + 1] = t * (road ? 0.73 : wood ? 0.87 : 0.98); im.data[i + 2] = t * (road ? 0.75 : wood ? 0.83 : 1); im.data[i + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  for (const r of houses) { const [a, b] = at(r[0], r[1]), [d, e] = at(r[2], r[3]); g.fillStyle = '#59616b'; g.fillRect(Math.min(a, d), Math.min(b, e), Math.abs(d - a), Math.abs(e - b)); g.lineWidth = 1.5; g.strokeStyle = '#fff'; g.strokeRect(Math.min(a, d), Math.min(b, e), Math.abs(d - a), Math.abs(e - b)); }
  const path = (p: [number, number][], col: string, lw: number, dash: number[] = []) => { g.beginPath(); p.forEach(([x, z], i) => { const [X, Y] = at(x, z); i ? g.lineTo(X, Y) : g.moveTo(X, Y); }); g.strokeStyle = col; g.lineWidth = lw; g.setLineDash(dash); g.lineCap = g.lineJoin = 'round'; g.stroke(); };
  const thick = (r: (typeof RUNS)[number]) => (r.n === 1 ? 9 : 6);
  for (const r of [...RUNS].reverse()) { path(runLine(r), '#fff', thick(r) + 3); path(runLine(r), COLOR[r.level], thick(r)); } path([[LIFT_TOP.x, LIFT_TOP.z], [LIFT_BOT.x, LIFT_BOT.z]], '#22262c', 3, [10, 7]); path([[CHAIR.top.x, CHAIR.top.z], [CHAIR.bot.x, CHAIR.bot.z]], '#22262c', 3, [3, 6]);
  g.setLineDash([]);
  if (v.turn) for (const r of RUNS) { const p = r.path[Math.floor(r.path.length * ({ 1: 0.56, 5: 0.42, 10: 0.42, 11: 0.5 }[r.n] ?? 0.5))], [X, Y] = at(p.x, p.z), q = w / 1016; g.fillStyle = COLOR[r.level]; g.beginPath(); g.arc(X, Y, 11 * q, 0, 7); g.fill(); g.lineWidth = 2 * q; g.strokeStyle = '#fff'; g.stroke(); g.fillStyle = '#fff'; g.font = `700 ${14 * q}px "Helvetica Neue", Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(r.n), X, Y + 1); g.textAlign = 'left'; }
  if (!labels) return c;
  g.font = '600 21px "Helvetica Neue", Arial, sans-serif'; g.textBaseline = 'middle';
  const tag = (x: number, z: number, t: string, dx = 16, dy = 0) => { const [X, Y] = at(x, z); g.fillStyle = '#16191e'; g.beginPath(); g.arc(X, Y, 7, 0, 7); g.fill(); g.lineWidth = 5; g.strokeStyle = '#fff'; g.strokeText(t, X + dx, Y + dy); g.fillText(t, X + dx, Y + dy); };
  tag(BASE.x, BASE.z, 'Base de rescate', -20, 30); tag(AID.x, AID.z, 'Puesto médico', -100, -28); tag(LIFT_BOT.x, LIFT_BOT.z, 'Telecabina', -80, 28); tag(CHAIR.bot.x, CHAIR.bot.z, 'Telesilla Mirador', 14, 0); tag(REFUGE.x, REFUGE.z, 'La Collada', -112, 0);
  return c;
}
/** eje de una pista, aligerado para dibujarlo */
export const runLine = (r: (typeof RUNS)[number]) => r.path.filter((_, i) => i % 3 === 0 || i === r.path.length - 1).map((p) => [p.x, p.z] as [number, number]);

export function makeSigns(f: HeightField) {
  const c = document.createElement('canvas'); c.width = NX; c.height = N;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff'; g.fillRect(0, 0, NX, N);
  mapCanvas = drawMap(f);
  g.drawImage(mapCanvas, 4, 4);
  g.textBaseline = 'middle';
  const F = '"Helvetica Neue", "Avenir Next", Arial, sans-serif';
  const sign = (x: number, y: number, w: number, h: number, bg: string, fg: string, t: string, size: number, left = 0) => { g.fillStyle = bg; g.fillRect(x, y, w, h); g.fillStyle = fg; g.font = `600 ${size}px ${F}`; g.textAlign = left ? 'left' : 'center'; g.fillText(t, left ? x + left : x + w / 2, y + h / 2 + 2, w - 16 - left); };
  const cross = (x: number, y: number, s: number, bg: string) => { g.fillStyle = bg; g.beginPath(); g.roundRect(x, y, s, s, s * 0.16); g.fill(); g.fillStyle = '#fff'; g.fillRect(x + s * 0.4, y + s * 0.18, s * 0.2, s * 0.64); g.fillRect(x + s * 0.18, y + s * 0.4, s * 0.64, s * 0.2); };
  sign(0, 532, 760, 84, '#24282d', '#f1efe9', 'RESCATE DE MONTAÑA', 50, 98); cross(16, 545, 58, '#b0170f');
  g.fillStyle = '#54585d'; g.fillRect(772, 532, 244, 244); g.strokeStyle = '#f0ede4'; g.lineWidth = 11; g.beginPath(); g.arc(894, 654, 108, 0, 7); g.stroke(); sign(844, 594, 100, 120, '#54585d', '#f0ede4', 'H', 142);
  sign(0, 624, 512, 72, '#f1efe9', '#1b1e22', 'PUESTO MÉDICO', 42, 84); cross(14, 634, 52, '#b0170f');
  sign(0, 704, 380, 56, '#24282d', '#f1efe9', 'MOTOS DE NIEVE', 30); sign(392, 704, 370, 56, '#24282d', '#f1efe9', 'OPERACIONES', 30);
  sign(0, 768, 250, 250, '#f1efe9', '#16191e', '', 20);
  g.textAlign = 'left'; g.fillStyle = '#16191e'; g.font = `600 25px ${F}`; g.fillText('Parte de nieve', 18, 800); g.font = `400 21px ${F}`;
  ['Cima: 185 cm', 'Valle: 70 cm', 'Viento: 18 km/h', 'Visibilidad: buena', 'Aludes: nivel 2'].forEach((t, i) => g.fillText(t, 18, 842 + i * 35));
  sign(258, 784, 380, 60, '#1d5fae', '#fff', 'Pista azul  →', 34); sign(646, 784, 370, 60, '#f3c21b', '#16191e', 'DESPACIO', 34);
  sign(258, 852, 380, 60, '#24282d', '#fff', 'Telecabina  →', 32); sign(1604, 780, 380, 60, '#24282d', '#fff', 'Forfaits', 34); sign(1604, 850, 432, 60, '#24282d', '#fff', 'Telecabina', 38); sign(646, 852, 370, 60, '#f3c21b', '#16191e', 'Peligro: aludes', 32);
  sign(258, 920, 380, 48, '#f1efe9', '#1b1e22', 'Enfermería', 30); sign(646, 920, 370, 48, '#f1efe9', '#1b1e22', 'Descanso', 30);
  for (const [x, col] of [[258, '#39c07a'], [446, '#5aa7e8']] as const) { g.fillStyle = '#0b1118'; g.fillRect(x, 972, 180, 50); g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); for (let i = 0; i < 170; i++) { const y = 998 + (x === 258 ? (i % 42 === 20 ? -18 : i % 42 === 23 ? 12 : Math.sin(i * 0.4) * 1.5) : Math.sin(i * 0.11) * 12 * Math.sin(i * 0.031)); i ? g.lineTo(x + 5 + i, y) : g.moveTo(x + 5, y); } g.stroke(); }
  g.fillStyle = '#fff'; g.fillRect(640, 972, 48, 50); cross(640, 972, 48, '#b0170f');
  for (let i = 0; i < 6; i++) sign(700 + i * 53, 972, 53, 48, '#f1efe9', '#16191e', String(i + 1), 28);
  extras(g, F, cross);
  const t = new THREE.CanvasTexture(c); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 8;
  return t;
}

/** Carteles, pantallas, papeles y fotos: dibujados aquí, sin marcas ni imágenes de terceros. */
function extras(g: CanvasRenderingContext2D, F: string, cross: (x: number, y: number, s: number, bg: string) => void) {
  const box = (x: number, y: number, w: number, h: number, c: string) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  const txt = (t: string, x: number, y: number, s: number, c: string, w = 600, al: CanvasTextAlign = 'left', max = 400) => { g.font = `${w} ${s}px ${F}`; g.fillStyle = c; g.textAlign = al; g.fillText(t, x, y, max); };
  const clip = (x: number, y: number, w: number, h: number, f: () => void) => { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); f(); g.restore(); };
  const peaks = (x: number, y: number, w: number, h: number, seed: number, sky: [string, string], cols: string[]) => clip(x, y, w, h, () => { const q = g.createLinearGradient(0, y, 0, y + h); q.addColorStop(0, sky[0]); q.addColorStop(1, sky[1]); g.fillStyle = q; g.fillRect(x, y, w, h); cols.forEach((c, j) => { g.fillStyle = c; g.beginPath(); g.moveTo(x, y + h); for (let i = 0; i <= 24; i++) g.lineTo(x + (w * i) / 24, y + h * (0.30 + j * 0.2) + Math.sin(i * 0.9 + seed + j * 2) * h * 0.10 + Math.sin(i * 2.3 + seed * 3) * h * 0.05); g.lineTo(x + w, y + h); g.fill(); }); });
  // 1: aludes; 2: señales de rescate; 3: valoración inicial
  peaks(1028, 4, 248, 348, 1, ['#20344c', '#8fa9c0'], ['#dfe7ee', '#b8c8d6', '#5d7488']); box(1028, 4, 248, 62, '#f3c21b'); txt('Peligro de aludes', 1042, 36, 25, '#16191e'); for (let i = 0; i < 5; i++) { box(1042 + i * 44, 292, 40, 28, ['#8cc152', '#f3d33b', '#ee8f1f', '#d4311f', '#16191e'][i]); txt(String(i + 1), 1062 + i * 44, 307, 20, i === 4 ? '#fff' : '#16191e', 600, 'center'); } g.strokeStyle = '#16191e'; g.lineWidth = 4; g.strokeRect(1084, 290, 44, 32); txt('Hoy: nivel 2', 1042, 272, 21, '#fff');
  box(1284, 4, 248, 348, '#f1efe9'); box(1284, 4, 248, 52, '#24282d'); txt('Señales al helicóptero', 1296, 31, 20, '#fff'); for (const [i, t] of ['Sí, necesitamos ayuda', 'No necesitamos nada'].entries()) { const y = 128 + i * 144; g.strokeStyle = i ? '#24282d' : '#b0170f'; g.lineWidth = 13; g.lineCap = 'round'; g.beginPath(); g.arc(1350, y - 36, 12, 0, 7); g.stroke(); g.beginPath(); g.moveTo(1350, y); g.lineTo(1350, y + 40); g.moveTo(1350, y); g.lineTo(1312, y - 46); g.moveTo(1350, y); i ? g.lineTo(1388, y + 36) : g.lineTo(1388, y - 46); g.stroke(); txt(t.split(' ').slice(0, 2).join(' '), 1412, y - 8, 18, '#16191e', 600, 'left', 112); txt(t.split(' ').slice(2).join(' '), 1412, y + 16, 18, '#16191e', 400, 'left', 112); }
  box(1540, 4, 248, 348, '#f7f6f2'); cross(1552, 14, 40, '#b0170f'); txt('Primera valoración', 1602, 35, 19, '#16191e', 600, 'left', 178); ['Zona segura', 'Consciencia', 'Respiración', 'Hemorragias', 'Frío y abrigo', 'Traslado'].forEach((t, i) => { box(1552, 72 + i * 45, 34, 34, i < 4 ? '#24282d' : '#5d7488'); txt(String(i + 1), 1569, 90 + i * 45, 20, '#fff', 600, 'center'); txt(t, 1598, 90 + i * 45, 20, '#16191e', 400); });
  // tablón de turnos
  box(1028, 360, 336, 252, '#fbfbf9'); txt('Turno de hoy', 1042, 382, 22, '#16191e'); g.strokeStyle = '#8a8f94'; g.lineWidth = 1.5; for (let i = 0; i < 7; i++) { g.beginPath(); g.moveTo(1040, 404 + i * 30); g.lineTo(1352, 404 + i * 30); g.stroke(); } for (const x of [1130, 1236]) { g.beginPath(); g.moveTo(x, 404); g.lineTo(x, 584); g.stroke(); } [['Cima', '08:30', 'listo'], ['Pista azul', '09:00', 'en pista'], ['Pista roja', '09:00', 'en pista'], ['Garaje', '10:15', 'revisión'], ['Valle', '08:45', 'listo'], ['Vuelo', 'aviso', 'en base']].forEach((r, i) => r.forEach((t, k) => txt(t, [1044, 1140, 1246][k], 420 + i * 30, 17, k === 2 ? '#1d5fae' : '#2a2d31', 400))); txt('Revisar radios antes de salir', 1044, 599, 16, '#b0170f', 600);
  // radar y cámaras
  box(1372, 360, 336, 190, '#0c141c'); clip(1372, 360, 336, 190, () => { g.strokeStyle = '#25445a'; g.lineWidth = 1.5; for (const r of [30, 60, 90, 120]) { g.beginPath(); g.arc(1480, 455, r, 0, 7); g.stroke(); } for (let i = 0; i < 46; i++) { const a = i * 2.4, r = 14 + ((i * 37) % 88); g.fillStyle = ['#1f7a8a', '#2fa07a', '#c9b23a'][i % 3] + '99'; g.beginPath(); g.ellipse(1480 + Math.cos(a) * r, 455 + Math.sin(a) * r * 0.8, 9 + (i % 5) * 3, 6 + (i % 4) * 2, a, 0, 7); g.fill(); } }); txt('Meteo', 1612, 384, 18, '#dfe7ee'); ['Viento 18', 'Raf. 31', '−6 °C', 'Nieve 0'].forEach((t, i) => txt(t, 1612, 416 + i * 30, 17, '#9fc3d8', 400));
  box(1712, 360, 332, 190, '#0a0d10'); for (let i = 0; i < 4; i++) { const x = 1715 + (i % 2) * 165, y = 363 + (i >> 1) * 94; peaks(x, y, 161, 90, i * 2.1 + 0.7, ['#7f9db8', '#c3d2de'], ['#eef2f5', '#cfdbe5', i % 2 ? '#3c4f49' : '#dfe8ef']); txt(['Cima', 'Muro', 'Bosque', 'Valle'][i], x + 6, y + 80, 13, '#16191e'); }
  // papeles
  for (const [k, x] of [1796, 1880, 1964].entries()) { box(x, 4, 80, 113, '#f7f6f1'); box(x + 8, 12, 40, 6, '#33383e'); g.fillStyle = '#9a9ea2'; for (let i = 0; i < 13; i++) g.fillRect(x + 8, 26 + i * 6.4, 30 + ((i * 17 + k * 11) % 36), 2.2); if (k === 2) box(x + 8, 78, 64, 30, '#c3d2de'); if (k === 1) { g.strokeStyle = '#1d5fae'; g.lineWidth = 2; g.beginPath(); g.moveTo(x + 44, 104); g.quadraticCurveTo(x + 52, 92, x + 60, 104); g.lineTo(x + 70, 98); g.stroke(); } }
  // fotos enmarcadas
  peaks(1796, 124, 122, 84, 2.2, ['#e0a878', '#f1d9b8'], ['#8fa0b4', '#5d7088', '#39485a']); peaks(1922, 124, 122, 84, 5.1, ['#4f7ba6', '#b8d0e2'], ['#f0f4f7', '#d4e0e9', '#3b5048']); peaks(1796, 212, 248, 140, 8.4, ['#37618c', '#a9c6dc'], ['#eef3f7', '#cddbe6', '#e6edf3']);
  for (let i = 0; i < 6; i++) { const x = 1848 + i * 28, y = 318 + (i % 2) * 5; g.fillStyle = '#a3170f'; g.beginPath(); g.roundRect(x - 8, y - 14, 16, 24, 5); g.fill(); g.fillStyle = '#1c2024'; g.fillRect(x - 7, y + 10, 6, 15); g.fillRect(x + 1, y + 10, 6, 15); g.fillStyle = '#f1efe9'; g.beginPath(); g.arc(x, y - 20, 6.5, 0, 7); g.fill(); }
  // señales pequeñas
  box(1372, 556, 224, 165, '#f1efe9'); box(1372, 556, 224, 44, '#b0170f'); txt('Helipuerto', 1384, 579, 24, '#fff'); txt('No pasar', 1384, 624, 26, '#16191e'); txt('Rotor en marcha: espera', 1384, 658, 18, '#33383e', 400, 'left', 200); txt('la señal del piloto', 1384, 682, 18, '#33383e', 400, 'left', 200);
  g.fillStyle = '#f7f6f2'; g.fillRect(1604, 556, 120, 120); g.strokeStyle = '#16191e'; g.lineWidth = 3; for (let i = 0; i < 12; i++) { const a = i * 0.5236; g.beginPath(); g.moveTo(1664 + Math.cos(a) * 46, 616 + Math.sin(a) * 46); g.lineTo(1664 + Math.cos(a) * 54, 616 + Math.sin(a) * 54); g.stroke(); } g.lineWidth = 5; g.beginPath(); g.moveTo(1636, 602); g.lineTo(1664, 616); g.lineTo(1676, 574); g.stroke();
  box(1732, 556, 90, 90, '#b0170f'); g.fillStyle = '#fff'; g.beginPath(); g.roundRect(1764, 588, 24, 44, 6); g.fill(); g.fillRect(1771, 574, 10, 14); g.fillRect(1756, 574, 20, 6); box(1828, 556, 90, 90, '#1f7a4a'); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(1873, 628); g.bezierCurveTo(1830, 600, 1846, 568, 1873, 588); g.bezierCurveTo(1900, 568, 1916, 600, 1873, 628); g.fill(); g.fillStyle = '#1f7a4a'; g.beginPath(); g.moveTo(1878, 588); g.lineTo(1864, 606); g.lineTo(1874, 606); g.lineTo(1868, 620); g.lineTo(1884, 601); g.lineTo(1874, 601); g.fill();
  box(1924, 556, 120, 45, '#1f7a4a'); txt('SALIDA', 1984, 580, 27, '#fff', 600, 'center');
  box(1604, 682, 256, 80, '#16181b'); g.fillStyle = '#33373c'; for (let j = 0; j < 5; j++) for (let i = 0; i < 16; i++) if (!(j === 4 && i > 4 && i < 10)) g.fillRect(1608 + i * 15.8, 686 + j * 15, 13, 12); g.fillRect(1608 + 5 * 15.8, 746, 76, 12);
  // pistas: disco con el número, nombre y dificultad
  SECTORS.forEach((q, i) => { box(1872, 650 + i * 25, 108, 24, '#f4f3ee'); box(1872, 650 + i * 25, 6, 24, '#b0170f'); txt(`SECTOR ${q.name.toUpperCase()}`, 1928, 663 + i * 25, 14, '#16191e', 700, 'center', 96); });
  for (const r of RUNS) { const y = 0; g.save(); g.translate(0, 620 + (r.n - 1) * 36); g.scale(1, 35 / 42); /* se dibuja aplastado: en el cartel recupera su proporción */ box(1028, y, 342, 42, '#f4f3ee'); g.fillStyle = COLOR[r.level]; g.fillRect(1028, y, 42, 42); g.fillRect(1366, y, 4, 42); txt(String(r.n), 1049, y + 23, 30, '#fff', 700, 'center'); txt(r.name, 1080, y + 15, 22, '#16191e'); txt(LEVEL_NAME[r.level], 1080, y + 33, 14, '#4a4f55', 400); g.restore(); }
  box(1604, 918, 436, 102, '#16181b'); txt('SNOWPARK', 1620, 942, 34, '#fff', 700); txt('Casco obligatorio. Mira antes de saltar y espera tu turno.', 1620, 968, 15, '#d8dadc', 400, 'left', 410); for (const [i, [t, c]] of ([['Pequeña', '#2f8f4a'], ['Media', '#1d5fae'], ['Grande', '#b3261e']] as const).entries()) { box(1620 + i * 138, 984, 128, 28, c); txt(t, 1684 + i * 138, 999, 17, '#fff', 600, 'center'); }
  box(1378, 918, 220, 102, '#f3c21b'); box(1384, 924, 208, 90, '#b0170f'); txt('PISTA', 1488, 950, 32, '#fff', 700, 'center'); txt('CERRADA', 1488, 988, 32, '#fff', 700, 'center');
  // telesilla
  for (const [t, y, bg, fg] of [['Telesilla Mirador', 728, '#24282d', '#fff'], ['Baja la barra', 776, '#1d5fae', '#fff'], ['Levanta la barra', 824, '#1d5fae', '#fff'], ['Espera aquí', 872, '#f3c21b', '#16191e']] as const) { box(1376, y, 220, y === 872 ? 42 : 44, bg); txt(t, 1486, y + 23, 23, fg, 600, 'center', 206); }
}
