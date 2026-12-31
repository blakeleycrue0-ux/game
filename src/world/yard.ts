/** Nieve trabajada alrededor de la base: caminos apisonados, huellas y roderas. R: altura, G: uso. */
import * as THREE from 'three';
import { rng } from '../core/math';

/** esquina y lado del cuadrado cubierto, en metros */
export const YARD = { x: -84, z: 2, s: 76 };
type P = [number, number];

export function makeYard(n: number) {
  const c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d')!, k = n / YARD.s, r = rng(91), X = (x: number) => (x - YARD.x) * k, Z = (z: number) => (z - YARD.z) * k;
  g.fillStyle = 'rgb(128,0,0)'; g.fillRect(0, 0, n, n); g.lineCap = g.lineJoin = 'round';
  // curva suave por los puntos
  const line = (p: P[], step = 0.5): [number, number, number][] => {
    const o: [number, number, number][] = [], cr = new THREE.CatmullRomCurve3(p.map(([x, z]) => new THREE.Vector3(x, 0, z))), L = cr.getLength(), q = new THREE.Vector3(), t = new THREE.Vector3();
    for (let d = 0; d <= L; d += step) { cr.getPointAt(d / L, q); cr.getTangentAt(d / L, t); o.push([q.x, q.z, Math.atan2(t.x, -t.z)]); }
    return o;
  };
  const stroke = (p: P[], w: number, col: string, off = 0, dash: number[] = []) => { g.beginPath(); line(p).forEach(([x, z, a], i) => { const u = X(x + Math.cos(a) * off), v = Z(z + Math.sin(a) * off); i ? g.lineTo(u, v) : g.moveTo(u, v); }); g.strokeStyle = col; g.lineWidth = w * k; g.setLineDash(dash.map((d) => d * k)); g.stroke(); g.setLineDash([]); };
  const walks: [P[], number][] = [
    [[[-45, 40], [-41, 38], [-40, 31], [-46, 26], [-55, 23]], 2.2], [[[-44.5, 40], [-41, 44], [-41, 49], [-44, 51]], 1.9], [[[-44.5, 40], [-36, 39], [-27, 33], [-21, 28]], 2.6],
    [[[-44, 35.2], [-42, 37.5], [-41, 40], [-42, 43], [-44, 44.6]], 1.3], [[[-46, 32], [-55, 31.4], [-66, 33], [-68, 40], [-66, 48]], 1.2], [[[-27, 33], [-22, 40], [-18, 46]], 1.7],
  ];
  // caminos: hundidos, con reborde de nieve apartada
  for (const [p, w] of walks) { g.globalAlpha = 0.5; stroke(p, w + 0.7, 'rgb(168,20,0)'); g.globalAlpha = 0.75; stroke(p, w, 'rgb(98,120,0)'); g.globalAlpha = 0.5; stroke(p, w * 0.6, 'rgb(92,190,0)'); g.globalAlpha = 1; }
  // rodera de moto: banda con tacos entre dos esquís
  const moto = (p: P[]) => {
    stroke(p, 0.62, 'rgba(160,30,0,.5)'); stroke(p, 0.46, 'rgb(88,95,0)'); stroke(p, 0.46, 'rgb(128,95,0)', 0, [0.045, 0.085]);
    for (const s of [-0.53, 0.53]) { stroke(p, 0.24, 'rgba(160,30,0,.5)', s); stroke(p, 0.14, 'rgb(84,80,0)', s); }
  };
  moto([[-48, 50.5], [-41, 50.8], [-33, 48], [-24, 41], [-15, 30], [-9, 22]]); moto([[-48, 51.4], [-40, 52.2], [-30, 50], [-20, 46], [-9, 47]]); moto([[-47, 49.7], [-41, 48], [-37, 41], [-37.5, 33], [-44, 27.5], [-53, 26.5]]);
  // huellas
  const foot = (x: number, z: number, a: number, s: number, d: number) => {
    g.save(); g.translate(X(x), Z(z)); g.rotate(a); g.scale(k, k); g.globalAlpha = d;
    g.fillStyle = 'rgb(158,60,0)'; g.beginPath(); g.ellipse(0, 0, 0.085, 0.185, 0, 0, 7); g.fill();
    g.fillStyle = 'rgb(66,120,0)'; g.beginPath(); g.ellipse(0, -0.055, 0.056, 0.10, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(-0.004 * s, 0.10, 0.044, 0.052, 0, 0, 7); g.fill();
    g.restore();
  };
  const trail = (p: P[], spread: number, d: number) => { const o = (r() - 0.5) * spread, w = 0.62 + r() * 0.16; let s = r() < 0.5 ? 1 : -1; for (const [x, z, a] of line(p, w)) { s = -s; const e = o + s * 0.11 + (r() - 0.5) * 0.10; foot(x + Math.cos(a) * e, z + Math.sin(a) * e, a + s * 0.10 + (r() - 0.5) * 0.14, s, d * (0.75 + r() * 0.25)); } };
  for (const [p, w] of walks) for (let i = 0; i < Math.round(w * 6); i++) trail(i % 2 ? p : [...p].reverse(), w * 1.05, 0.8);
  // rutas sueltas de quien va a lo suyo
  const ends: P[] = [[-44, 40], [-46.5, 33], [-40, 50], [-56, 24], [-21, 28], [-39, 35], [-39, 45], [-28, 20], [-18, 47], [-30, 55], [-52, 16], [-68, 34], [-24, 12]];
  for (let i = 0; i < 46; i++) { const a = ends[(r() * ends.length) | 0], b = ends[(r() * ends.length) | 0]; if (a === b) continue; trail([a, [(a[0] + b[0]) / 2 + (r() - 0.5) * 9, (a[1] + b[1]) / 2 + (r() - 0.5) * 9], b], 1.2, 0.7 + r() * 0.3); }
  const t = new THREE.CanvasTexture(c); t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.flipY = false; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}
