/** Atlas de rótulos, plano de la estación y marcas: un único lienzo de 1024². */
import * as THREE from 'three';
import { AID, AREA, BASE, FINISH_Z, LIFT_BOT, LIFT_TOP, pisteAt, TRAIL, trailAt } from './layout';
import type { HeightField } from './terrain';

type R = [number, number, number, number];
const N = 1024;
const uv = (x: number, y: number, w: number, h: number): R => [x / N, 1 - (y + h) / N, (x + w) / N, 1 - y / N];
export const SIGN = {
  map: uv(4, 4, 1016, 520), base: uv(0, 532, 760, 84), h: uv(772, 532, 244, 244), aid: uv(0, 624, 512, 72), garage: uv(0, 704, 380, 56), ops: uv(392, 704, 370, 56),
  info: uv(0, 768, 250, 250), blue: uv(258, 784, 380, 60), slow: uv(646, 784, 370, 60), lift: uv(258, 852, 380, 60), risk: uv(646, 852, 370, 60), nurse: uv(258, 920, 380, 48), rest: uv(646, 920, 370, 48), screen: uv(258, 972, 180, 50), screen2: uv(446, 972, 180, 50), cross: uv(640, 972, 48, 48), num: uv(700, 972, 320, 48),
};
/** Rectángulo del mundo que cubre el plano. El plano va girado: cima a la izquierda. */
export const MAPW = { z0: 110, z1: -1376, x0: -380, x1: 380 };
export let mapCanvas: HTMLCanvasElement;

/** Plano de la estación, dibujado a partir del relieve real del juego. */
export function drawMap(f: HeightField, w = 1016, h = 520, labels = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d')!, im = g.createImageData(w, h);
  const wx = (py: number) => MAPW.x1 + ((MAPW.x0 - MAPW.x1) * py) / h, wz = (px: number) => MAPW.z0 + ((MAPW.z1 - MAPW.z0) * px) / w;
  const sx = (z: number) => ((z - MAPW.z0) / (MAPW.z1 - MAPW.z0)) * w, sy = (x: number) => ((x - MAPW.x1) / (MAPW.x0 - MAPW.x1)) * h;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const X = wx(y), Z = Math.min(wz(x), AREA.z0 + AREA.d - 3), a = f.height(X, Z), gx = f.height(X + 3, Z) - a, gz = f.height(X, Z - 3) - a, l = 0.80 + gx * 0.055 - gz * 0.03;
    const i = (y * w + x) * 4, k = (a / 20) % 1, line = Math.min(Math.abs(k), Math.abs(1 - k), Math.abs(1 + k)) < Math.hypot(gx, gz) / 3 / 20 * 0.9 ? 0.86 : 1, wood = f.edgeAt(X, Z) > 3 ? 1 : 0;
    const v = Math.min(1, l) * line * 255;
    im.data[i] = v * (wood ? 0.80 : 0.97); im.data[i + 1] = v * (wood ? 0.87 : 0.98); im.data[i + 2] = v * (wood ? 0.83 : 1); im.data[i + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  const path = (pts: [number, number][], col: string, lw: number, dash: number[] = []) => { g.beginPath(); pts.forEach(([x, z], i) => (i ? g.lineTo(sx(z), sy(x)) : g.moveTo(sx(z), sy(x)))); g.strokeStyle = col; g.lineWidth = lw; g.setLineDash(dash); g.lineCap = g.lineJoin = 'round'; g.stroke(); };
  const P: [number, number][] = [], T: [number, number][] = [];
  for (let z = 25; z > FINISH_Z; z -= 12) P.push([pisteAt(z)[0], z]);
  for (let z = TRAIL[0][0]; z > TRAIL[TRAIL.length - 1][0]; z -= 12) T.push([trailAt(z)[0], z]);
  path(P, '#1d5fae', 9); path(T, '#b3261e', 6); path([[LIFT_TOP.x, LIFT_TOP.z], [LIFT_BOT.x, LIFT_BOT.z]], '#22262c', 3, [10, 7]);
  g.setLineDash([]); if (!labels) return c;
  g.font = '600 21px "Helvetica Neue", Arial, sans-serif'; g.textBaseline = 'middle';
  const tag = (x: number, z: number, t: string, dx = 16, dy = 0) => { const X = sx(z), Y = sy(x); g.fillStyle = '#16191e'; g.beginPath(); g.arc(X, Y, 7, 0, 7); g.fill(); g.lineWidth = 5; g.strokeStyle = '#fff'; g.strokeText(t, X + dx, Y + dy); g.fillText(t, X + dx, Y + dy); };
  tag(BASE.x, BASE.z, 'Base de rescate', -20, 30); tag(AID.x, AID.z, 'Puesto médico', -100, -28); tag(LIFT_BOT.x, LIFT_BOT.z, 'Telecabina', -80, 28);
  return c;
}

export function makeSigns(f: HeightField) {
  const c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff'; g.fillRect(0, 0, N, N);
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
  sign(258, 852, 380, 60, '#24282d', '#fff', 'Telecabina  →', 32); sign(646, 852, 370, 60, '#f3c21b', '#16191e', 'Peligro: aludes', 32);
  sign(258, 920, 380, 48, '#f1efe9', '#1b1e22', 'Enfermería', 30); sign(646, 920, 370, 48, '#f1efe9', '#1b1e22', 'Descanso', 30);
  for (const [x, col] of [[258, '#39c07a'], [446, '#5aa7e8']] as const) { g.fillStyle = '#0b1118'; g.fillRect(x, 972, 180, 50); g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); for (let i = 0; i < 170; i++) { const y = 998 + (x === 258 ? (i % 42 === 20 ? -18 : i % 42 === 23 ? 12 : Math.sin(i * 0.4) * 1.5) : Math.sin(i * 0.11) * 12 * Math.sin(i * 0.031)); i ? g.lineTo(x + 5 + i, y) : g.moveTo(x + 5, y); } g.stroke(); }
  g.fillStyle = '#fff'; g.fillRect(640, 972, 48, 50); cross(640, 972, 48, '#b0170f');
  for (let i = 0; i < 6; i++) sign(700 + i * 53, 972, 53, 48, '#f1efe9', '#16191e', String(i + 1), 28);
  const t = new THREE.CanvasTexture(c); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 8;
  return t;
}
