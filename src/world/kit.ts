/**
 * Piezas para levantar edificios de varias plantas: muros con huecos reales, forjados que se pisan, escaleras, balcones,
 * cubiertas con nieve, muebles y rótulos. Cada casa se dibuja en sus ejes (fachada a +Z) y se coloca girada en cuartos de vuelta.
 */
import * as THREE from 'three';
import { Builder, M, nearOnly, structMaterial, type Aabb, type P3 } from './build';
import type { Floor } from './ground';
import type { Lamp } from './day';
import type { Act } from '../player/rig';

export const WOOD = 0x6b4a2e, PINE = 0xa9825a, DARKW = 0x3c2a1c, WHITE = 0xd6d4cc, CREAM = 0xcfc6b2, STEEL = 0x8d9399, DARK = 0x24272b, RED = 0xa8160e, STONE = 0x8a857c, NAVY = 0x1f3550;
type Uv = [number, number, number, number];
export interface Hole { a: number; b: number; y0: number; y1: number; door?: boolean }
/** sitio útil para alguien: dónde está, hacia dónde mira, qué hace y a qué se dedica ese sitio */
export interface Place { x: number; z: number; y: number; h: number; act: Act; kind: string; /** por dónde se llega */ via?: [number, number] }
export interface Node { x: number; z: number; y: number; tag: string; /** enlaces a mano (escaleras) */ to?: number[] }

/** Parte una malla en casillas de `size` metros, para no dibujar lo que queda fuera de la vista o lejos. Cada triángulo va entero a la casilla de su centro. `part`: 1 solo los triángulos grandes, −1 solo el detalle menudo, que de lejos no llega a un píxel. */
function split(g: THREE.BufferGeometry, size: number, part = 0) {
  const ix = g.index!.array, P = g.getAttribute('position') as THREE.BufferAttribute, cells = new Map<number, number[]>(); for (let i = 0; i < ix.length; i += 3) { const a = ix[i], b = ix[i + 1], c = ix[i + 2]; if (part) { const e = (p: number, q: number) => Math.hypot(P.getX(p) - P.getX(q), P.getY(p) - P.getY(q), P.getZ(p) - P.getZ(q)); if ((Math.max(e(a, b), e(b, c), e(c, a)) > 0.45 ? 1 : -1) !== part) continue; } const k = Math.floor((P.getX(a) + P.getX(b) + P.getX(c)) / 3 / size) * 4096 + Math.floor((P.getZ(a) + P.getZ(b) + P.getZ(c)) / 3 / size); (cells.get(k) ?? cells.set(k, []).get(k)!).push(a, b, c); }
  return [...cells.values()].map((l) => { const at = new Map<number, number>(), from: number[] = [], idx = l.map((v) => { let n = at.get(v); if (n === undefined) { at.set(v, (n = from.length)); from.push(v); } return n; }), o = new THREE.BufferGeometry(); for (const [name, q] of Object.entries(g.attributes) as [string, THREE.BufferAttribute][]) { const s = q.itemSize, d = new Float32Array(from.length * s); from.forEach((v, i) => { for (let k = 0; k < s; k++) d[i * s + k] = q.array[v * s + k]; }); o.setAttribute(name, new THREE.BufferAttribute(d, s)); } o.setIndex(idx); o.computeBoundingSphere(); o.computeBoundingBox(); return o; });
}
export class Kit {
  readonly b = new Builder(); readonly i = new Builder(); readonly g = new Builder();
  readonly solids: Aabb[] = []; readonly floors: Floor[] = []; readonly lamps: Lamp[] = []; readonly roofs: [number, number, number, number, number, number][] = []; readonly places: Place[] = []; readonly nodes: Node[] = [];
  private cv = document.createElement('canvas'); private cx: CanvasRenderingContext2D; private sx = 0; private sy = 0; private sh = 0; private memo = new Map<string, Uv>(); readonly tex: THREE.CanvasTexture;
  constructor(size = 2048) { this.cv.width = size; this.cv.height = size; this.cx = this.cv.getContext('2d')!; this.cx.fillStyle = '#222'; this.cx.fillRect(0, 0, size, size); this.tex = new THREE.CanvasTexture(this.cv); this.tex.colorSpace = THREE.NoColorSpace; this.tex.anisotropy = 8; }
  /** reserva un trozo del lienzo de rótulos y lo pinta */
  paint(id: string, w: number, h: number, f: (c: CanvasRenderingContext2D, w: number, h: number) => void): Uv {
    const m = this.memo.get(id); if (m) return m; const W = this.cv.width, H = this.cv.height;
    if (this.sx + w + 4 > W) { this.sx = 0; this.sy += this.sh + 4; this.sh = 0; } if (this.sy + h > H) throw new Error('rótulos: no cabe ' + id);
    this.cx.save(); this.cx.translate(this.sx, this.sy); this.cx.beginPath(); this.cx.rect(0, 0, w, h); this.cx.clip(); f(this.cx, w, h); this.cx.restore();
    const u: Uv = [(this.sx + 1) / W, 1 - (this.sy + h - 1) / H, (this.sx + w - 1) / W, 1 - (this.sy + 1) / H]; this.sx += w + 4; this.sh = Math.max(this.sh, h); this.memo.set(id, u); return u;
  }
  /** rótulo de texto */
  text(t: string, bg = '#16181b', fg = '#e9e6de', w = 512, h = 84, sub = '') {
    return this.paint(t + bg + sub, w, h, (c) => { c.fillStyle = bg; c.fillRect(0, 0, w, h); c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle'; let s = h * (sub ? 0.46 : 0.58); c.font = `600 ${s}px "Barlow Condensed", Oswald, "Arial Narrow", sans-serif`; while (c.measureText(t).width > w * 0.90) { s *= 0.94; c.font = `600 ${s}px "Barlow Condensed", Oswald, "Arial Narrow", sans-serif`; } c.fillText(t, w / 2, h * (sub ? 0.37 : 0.53)); if (sub) { c.font = `500 ${h * 0.22}px "Barlow Condensed", "Arial Narrow", sans-serif`; c.globalAlpha = 0.8; c.fillText(sub, w / 2, h * 0.77); } });
  }
  /** lista: título y filas */
  board(id: string, title: string, rows: [string, string][], bg = '#1c1f22', w = 300, h = 360) {
    return this.paint(id, w, h, (c) => { c.fillStyle = bg; c.fillRect(0, 0, w, h); c.fillStyle = '#ece8dd'; c.textBaseline = 'middle'; let q = w * 0.095; do { c.font = `600 ${q}px "Barlow Condensed", "Arial Narrow", sans-serif`; q *= 0.95; } while (c.measureText(title).width > w * 0.86); c.fillText(title, w * 0.07, h * 0.09); c.fillRect(w * 0.07, h * 0.155, w * 0.86, 2); const s = Math.min(w * 0.072, (h * 0.78) / rows.length * 0.62); c.font = `500 ${s}px "Barlow Condensed", "Arial Narrow", sans-serif`; rows.forEach(([a, b], k) => { const y = h * (0.21 + (k + 0.3) * 0.78 / rows.length); c.textAlign = 'left'; c.fillText(a, w * 0.07, y); c.textAlign = 'right'; c.fillText(b, w * 0.93, y); }); c.textAlign = 'left'; });
  }
  /** Mallas: cáscara (da sombra), interiores (solo de cerca) y cristales. */
  finish(near = 75) {
    const mat = structMaterial(this.tex), group = new THREE.Group(), sg = this.b.geometry(), shells = split(sg, 64, 1).map((g) => new THREE.Mesh(g, mat)), fine = split(sg, 64, -1).map((g) => nearOnly(g, mat, 120)), ig = this.i.geometry(), a = ig.getAttribute('aC') as THREE.BufferAttribute;
    for (let k = 0; k < a.count; k++) a.setW(k, a.getW(k) + 32);
    const pane = structMaterial(null, { glass: true }); for (const g of split(this.g.geometry(), 128)) { const m = new THREE.Mesh(g, pane); m.renderOrder = 3; group.add(m); } group.add(...shells, ...fine, ...split(ig, 32).map((g) => nearOnly(g, mat, near))); this.tex.needsUpdate = true;
    return { group, shells: [...shells, ...fine.map((o) => ({ geometry: (o.children[0] as THREE.Mesh).geometry, position: o.position }))], mat };
  }
}

export class House {
  readonly ry: number; private c: number; private s: number; /** constructor en uso para muebles */ o: Builder;
  constructor(readonly k: Kit, readonly x: number, readonly z: number, readonly y: number, readonly q = 0) { this.ry = (q * Math.PI) / 2; this.c = Math.round(Math.cos(this.ry)); this.s = Math.round(Math.sin(this.ry)); this.o = k.i; this.home(); }
  /** vuelve a los ejes de la casa */
  home() { for (const b of [this.k.b, this.k.i, this.k.g]) b.at(this.x, this.y, this.z, this.ry); }
  w(x: number, z: number): [number, number] { return [this.x + x * this.c + z * this.s, this.z - x * this.s + z * this.c]; }
  /** rumbo del juego (0 = −Z) de alguien que en la casa mira hacia (dx, dz) */
  h(dx: number, dz: number) { const [a, b] = [dx * this.c + dz * this.s, -dx * this.s + dz * this.c]; return Math.atan2(a, -b); }
  rect(x0: number, z0: number, x1: number, z1: number) { const [a, b] = this.w(x0, z0), [c, d] = this.w(x1, z1); return { x0: Math.min(a, c), x1: Math.max(a, c), z0: Math.min(b, d), z1: Math.max(b, d) }; }
  sol(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) { this.k.solids.push({ ...this.rect(x0, z0, x1, z1), y0: this.y + y0, y1: this.y + y1 }); }
  /** mueble en (x, y, z) girado `a`; `s` = [semiancho, alto, semifondo] si estorba */
  put(x: number, y: number, z: number, a: number, f: (b: Builder) => void, s?: [number, number, number]) {
    const [X, Z] = this.w(x, z); this.o.at(X, this.y + y, Z, this.ry + a); f(this.o); this.home();
    if (s) { const t = Math.abs(Math.sin(a)) > 0.7; this.sol(x - (t ? s[2] : s[0]), y, z - (t ? s[0] : s[2]), x + (t ? s[2] : s[0]), y + s[1], z + (t ? s[0] : s[2])); }
  }
  lamp(x: number, y: number, z: number, p = 5, day = 0) { const [X, Z] = this.w(x, z); this.k.lamps.push({ x: X, y: this.y + y, z: Z, p, day }); }
  node(x: number, y: number, z: number, tag = '') { const [X, Z] = this.w(x, z); this.k.nodes.push({ x: X, z: Z, y: this.y + y, tag }); return this.k.nodes.length - 1; }
  /** sitio para alguien; mira hacia (dx, dz). `via`: desde dónde se llega */
  place(kind: string, x: number, y: number, z: number, dx: number, dz: number, act: Act = 'stand', via?: [number, number]) { const [X, Z] = this.w(x, z); this.k.places.push({ x: X, z: Z, y: this.y + y, h: this.h(dx, dz), act, kind, via: via && this.w(...via) }); }
  /** muro exterior o tabique. `out`: cara de fuera (+1/−1) o 0 si es interior. Cara de dentro al constructor de interiores */
  wall(ax: 'x' | 'z', at: number, from: number, to: number, y0: number, y1: number, holes: Hole[] = [], out: 1 | -1 | 0 = 0, skin: [number, number] = [M.plaster, CREAM], inner: [number, number] = [M.plaster, WHITE], t = out ? 0.3 : 0.14, frame = DARKW) {
    const { b, i, g } = this.k, a0 = at - t / 2, a1 = at + t / 2, X = ax === 'x';
    const face = (o: Builder, side: 1 | -1, a: number, c: number, l: number, h: number, m: [number, number]) => { const p = side > 0 ? a1 : a0; X ? (side > 0 ? o.quad([a, l, p], [c, l, p], [c, h, p], [a, h, p], m[0], m[1]) : o.quad([c, l, p], [a, l, p], [a, h, p], [c, h, p], m[0], m[1])) : side > 0 ? o.quad([p, l, c], [p, l, a], [p, h, a], [p, h, c], m[0], m[1]) : o.quad([p, l, a], [p, l, c], [p, h, c], [p, h, a], m[0], m[1]); };
    const slab = (a: number, c: number, l: number, h: number) => { if (c - a < 0.01 || h - l < 0.01) return; for (const s of [1, -1] as const) s === out ? face(b, s, a, c, l, h, skin) : face(i, s, a, c, l, h, inner); X ? this.sol(a, l, a0, c, h, a1) : this.sol(a0, l, a, a1, h, c); };
    const bar = (o: Builder, a: number, c: number, l: number, h: number, e = 0.03, m: number = M.paint, col = frame) => X ? o.box(a, l, a0 - e, c, h, a1 + e, m, col) : o.box(a0 - e, l, a, a1 + e, h, c, m, col), F = out ? b : i;
    let p = from; for (const o of [...holes].sort((m, n) => m.a - n.a)) {
      slab(p, o.a, y0, y1); slab(o.a, o.b, y0, o.y0); slab(o.a, o.b, o.y1, y1); const f = 0.07; bar(F, o.a - f, o.a, o.y0, o.y1 + f); bar(F, o.b, o.b + f, o.y0, o.y1 + f); bar(F, o.a, o.b, o.y1, o.y1 + f); if (!o.door) bar(F, o.a - f, o.b + f, o.y0 - f, o.y0, 0.06);
      const m = (a0 + a1) / 2, n = o.door ? 0 : Math.max(1, Math.round((o.b - o.a) / 1.4)); for (let k = 1; k < n; k++) { const u = o.a + ((o.b - o.a) * k) / n; X ? F.box(u - 0.025, o.y0, m - 0.03, u + 0.025, o.y1, m + 0.03, M.paint, frame) : F.box(m - 0.03, o.y0, u - 0.025, m + 0.03, o.y1, u + 0.025, M.paint, frame); }
      if (!o.door && out) { X ? g.quad([o.a, o.y0, m], [o.b, o.y0, m], [o.b, o.y1, m], [o.a, o.y1, m], M.glass, 0xffffff) : g.quad([m, o.y0, o.b], [m, o.y0, o.a], [m, o.y1, o.a], [m, o.y1, o.b], M.glass, 0xffffff); X ? this.sol(o.a, o.y0, m - 0.05, o.b, o.y1, m + 0.05) : this.sol(m - 0.05, o.y0, o.a, m + 0.05, o.y1, o.b); }
      p = o.b;
    }
    slab(p, to, y0, y1);
  }
  /** suelo pisable con su canto y, si hay, techo de la planta de abajo. `hole`: hueco de escalera */
  deck(x0: number, z0: number, x1: number, z1: number, y: number, mat: [number, number], hole?: [number, number, number, number], ceil = true) {
    const P: [number, number, number, number][] = hole ? [[x0, z0, x1, hole[1]], [x0, hole[3], x1, z1], [x0, hole[1], hole[0], hole[3]], [hole[2], hole[1], x1, hole[3]]] : [[x0, z0, x1, z1]], i = this.k.i;
    for (const [a, c, d, e] of P) { if (d - a < 0.02 || e - c < 0.02) continue; i.quad([a, y, e], [d, y, e], [d, y, c], [a, y, c], mat[0], mat[1]); this.k.floors.push({ ...this.rect(a, c, d, e), y: this.y + y, low: y < 0.5 }); if (y > 1) { if (ceil) i.quad([a, y - 0.28, c], [d, y - 0.28, c], [d, y - 0.28, e], [a, y - 0.28, e], M.plaster, 0xdad6cb); this.sol(a, y - 0.28, c, d, y, e); } }
    if (hole) { const [a, c, d, e] = hole; for (const q of [[[a, y - 0.28, c], [d, y - 0.28, c], [d, y, c], [a, y, c]], [[d, y - 0.28, e], [a, y - 0.28, e], [a, y, e], [d, y, e]], [[a, y - 0.28, e], [a, y - 0.28, c], [a, y, c], [a, y, e]], [[d, y - 0.28, c], [d, y - 0.28, e], [d, y, e], [d, y, c]]] as [P3, P3, P3, P3][]) i.quad(...q, M.plaster, WHITE); }
  }
  /** techo raso con sus plafones en la retícula de 4 m que ilumina el sombreador */
  ceiling(x0: number, z0: number, x1: number, z1: number, y: number, col = 0xdad6cb) { this.k.i.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], M.plaster, col); this.lights(x0, z0, x1, z1, y); }
  lights(x0: number, z0: number, x1: number, z1: number, y: number) { const r = this.rect(x0, z0, x1, z1), i = this.k.i; for (let X = Math.ceil((r.x0 - 2) / 4) * 4 + 2; X < r.x1 - 0.4; X += 4) for (let Z = Math.ceil((r.z0 - 2) / 4) * 4 + 2; Z < r.z1 - 0.4; Z += 4) { if (X < r.x0 + 0.4 || Z < r.z0 + 0.4) continue; i.at(X, this.y + y, Z); i.tube([0, -0.07, 0], [0, 0, 0], 0.24, M.paint, WHITE, 18); i.tube([0, -0.075, 0], [0, -0.07, 0], 0.21, M.light, 0x8f7f62, 18); } this.home(); }
  /** escalera de ida y vuelta: el primer tramo sube hacia −Z pegado a x0 y el segundo vuelve hacia +Z. Hueco de 2,7 × 5,3 */
  stairs(x0: number, z1: number, y: number, rise: number, mat: [number, number] = [M.stone, 0x77726b]) {
    const W = 1.27, G = 0.16, R = 3.9, zt = z1 - R, zb = z1 - 5.3, n = 9, i = this.k.i, x1 = x0 + W + G + W, h = rise / 2;
    const flight = (a: number, lo: number, up: 1 | -1) => { for (let s = 0; s < n; s++) { const yy = lo + (h * (s + 1)) / n, za = up > 0 ? z1 - (s * R) / n : zt + (s * R) / n, zc = up > 0 ? za - R / n : za + R / n; i.box(a, yy - h / n - 0.06, Math.min(za, zc), a + W, yy, Math.max(za, zc), mat[0], mat[1]); i.box(a, yy - 0.004, (up > 0 ? za - 0.05 : za), a + W, yy + 0.003, up > 0 ? za : za + 0.05, M.rubber, DARK); } this.k.floors.push(this.ramp(a, zt, a + W, z1, up > 0 ? lo + h : lo, up > 0 ? lo : lo + h)); };
    flight(x0, y, 1); i.box(x0, y + h - 0.2, zb, x1, y + h, zt, mat[0], mat[1]); this.k.floors.push({ ...this.rect(x0, zb, x1, zt), y: this.y + y + h }); flight(x0 + W + G, y + h, -1);
    // barandilla central y barra
    const xm = x0 + W + G / 2; i.pipe([[xm, y + 0.95, z1], [xm, y + h + 0.95, zt + 0.05], [xm, y + rise + 0.95, z1]], 0.022, M.metal, STEEL, 8); for (let s = 0; s <= 8; s++) { const t = s / 8, z = z1 - t * (R - 0.05); i.tube([xm, y + t * h, z], [xm, y + t * h + 0.95, z], 0.011, M.metal, STEEL, 6); i.tube([xm, y + rise - t * h, z], [xm, y + rise - t * h + 0.95, z], 0.011, M.metal, STEEL, 6); }
    this.sol(x0 + W, y, zt, x0 + W + G, y + rise, z1);
    const a = this.node(x0 + W / 2, y, z1 + 0.7), b = this.node(x0 + W / 2, y + h, zt - 0.7), c = this.node(x1 - W / 2, y + h, zt - 0.7), d = this.node(x1 - W / 2, y + rise, z1 + 0.7), N = this.k.nodes; N[a].to = [b]; N[b].to = [a, c]; N[c].to = [b, d]; N[d].to = [c];
  }
  private ramp(x0: number, z0: number, x1: number, z1: number, yz0: number, yz1: number): Floor { const r = this.rect(x0, z0, x1, z1), [ax, az] = this.w(x0, z0), [bx, bz] = this.w(x0, z1), alongX = Math.abs(ax - bx) > Math.abs(az - bz), up = alongX ? bx > ax : bz > az; return { ...r, ax: alongX ? 'x' : 'z', y: this.y + (up ? yz0 : yz1), y1: this.y + (up ? yz1 : yz0) }; }
  rail(x0: number, z0: number, x1: number, z1: number, y: number, col = STEEL, o = this.k.i) { const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / 0.14)); o.tube([x0, y + 1.02, z0], [x1, y + 1.02, z1], 0.025, M.metal, col, 8); for (let k = 0; k <= n; k++) { const t = k / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t; o.tube([x, y, z], [x, y + 1.02, z], k % 8 ? 0.008 : 0.02, M.metal, col, 6); } this.sol(Math.min(x0, x1) - 0.04, y, Math.min(z0, z1) - 0.04, Math.max(x0, x1) + 0.04, y + 1.05, Math.max(z0, z1) + 0.04); }
  /** cubierta a dos aguas con cumbrera en X (o en Z), vigas, hastiales y nieve */
  roof(w: number, d: number, eave: number, rise: number, over = 1.1, alongZ = false, skin: [number, number] = [M.boards, WOOD]) {
    const b = this.k.b, [X, Z] = this.w(0, 0); if (alongZ) { b.at(X, this.y, Z, this.ry + Math.PI / 2); [w, d] = [d, w]; }
    const hd = d / 2, kk = rise / hd, X0 = -w / 2 - over * 0.8, X1 = w / 2 + over * 0.8, Y = (z: number) => eave + rise - Math.abs(z) * kk, t = 0.22, ze = hd + over;
    for (const s of [1, -1]) { const q = (a: P3, c: P3, e: P3, f: P3, m: number, col: number) => s > 0 ? b.quad(a, c, e, f, m, col) : b.quad(c, a, f, e, m, col), ye = Y(ze); q([X0, ye, s * ze], [X0, Y(0), 0], [X1, Y(0), 0], [X1, ye, s * ze], M.planks, DARKW); q([X0, ye, s * ze], [X1, ye, s * ze], [X1, ye + t, s * ze], [X0, ye + t, s * ze], M.planks, DARKW);
      for (const [x, g] of [[X1, 1], [X0, -1]] as const) { const Q = s * g > 0 ? (a: P3, c: P3, e: P3, f: P3) => b.quad(a, c, e, f, M.planks, DARKW) : (a: P3, c: P3, e: P3, f: P3) => b.quad(c, a, f, e, M.planks, DARKW); Q([x, ye, s * ze], [x, Y(0), 0], [x, Y(0) + t, 0], [x, ye + t, s * ze]); }
      for (let x = X0 + 0.4; x < X1; x += 1.7) { const r = 0.07, yy = ye - 0.16; b.box(x - r, yy, Math.min(s * ze, s * (hd - 0.2)), x + r, yy + 0.2, Math.max(s * ze, s * (hd - 0.2)), M.planks, DARKW); } }
    for (const [x, g] of [[w / 2, 1], [-w / 2, -1]] as const) { const n: P3 = [g, 0, 0], a = b.vert([x, eave, -hd], n, skin[1], skin[0]), c = b.vert([x, eave, hd], n, skin[1], skin[0]), e = b.vert([x, eave + rise, 0], n, skin[1], skin[0]); g > 0 ? b.tri(c, a, e) : b.tri(a, c, e); const zz = Math.min(1.1, hd * 0.3); b.room(...(g > 0 ? [[x + 0.02, eave + 0.5, zz], [x + 0.02, eave + 0.5, -zz], [x + 0.02, eave + 0.5 + rise * 0.3, -zz], [x + 0.02, eave + 0.5 + rise * 0.3, zz]] : [[x - 0.02, eave + 0.5, -zz], [x - 0.02, eave + 0.5, zz], [x - 0.02, eave + 0.5 + rise * 0.3, zz], [x - 0.02, eave + 0.5 + rise * 0.3, -zz]]) as [P3, P3, P3, P3], 0.3 + g * 0.1); }
    b.drift(X0 - 0.05, -ze - 0.06, X1 + 0.05, ze + 0.06, (_x, z) => Y(z) + t - 0.05 - 0.10 * Math.exp(-(z ** 2) * 3), 0.46, 16, 22);
    const r = alongZ ? this.rect(-ze, X0, ze, X1) : this.rect(X0, -ze, X1, ze); this.k.solids.push({ ...r, y0: this.y + eave + rise * 0.3, y1: this.y + eave + rise + 0.5 }); this.home();
  }
  /** balcón de madera con barandilla de tablas; `p`: plano de la fachada a +Z (`s` = +1) o −Z */
  balcony(x0: number, x1: number, y: number, p: number, s: 1 | -1 = 1, dep = 1.2) {
    const b = this.k.b, z = (d: number) => p + s * d, bx = (a: number, l: number, d0: number, c: number, h: number, d1: number, m: number, col: number) => b.box(a, l, Math.min(z(d0), z(d1)), c, h, Math.max(z(d0), z(d1)), m, col);
    bx(x0, y - 0.16, 0, x1, y, dep, M.planks, DARKW); bx(x0, y + 0.92, dep - 0.07, x1, y + 1.0, dep, M.planks, WOOD); bx(x0, y + 0.10, dep - 0.06, x1, y + 0.16, dep - 0.02, M.planks, WOOD); for (let x = x0 + 0.06; x < x1 - 0.1; x += 0.19) bx(x, y + 0.08, dep - 0.045, x + 0.13, y + 0.94, dep - 0.02, M.planks, PINE);
    for (const x of [x0, x1 - 0.06]) { bx(x, y, 0, x + 0.06, y + 1.0, 0.05, M.planks, WOOD); bx(x, y + 0.92, 0, x + 0.06, y + 1.0, dep, M.planks, WOOD); for (let d = 0.2; d < dep; d += 0.2) bx(x + 0.01, y, d, x + 0.05, y + 0.92, d + 0.12, M.planks, PINE); }
    b.drift(x0 + 0.02, Math.min(z(0.5), z(dep)), x1 - 0.02, Math.max(z(0.5), z(dep)), () => y + 0.99, 0.10, 6, 2);
  }
  /** rótulo plano de fachada mirando a +Z (`s` 1), −Z, o a los lados con `a` */
  sign(x: number, y: number, z: number, w: number, h: number, uv: Uv, a = 0, o = this.k.b, lit = false) { const [X, Z] = this.w(x, z); o.at(X, this.y + y, Z, this.ry + a); o.box(-w / 2 - 0.04, -h / 2 - 0.04, 0, w / 2 + 0.04, h / 2 + 0.04, 0.05, M.metal, DARK); o.quad([-w / 2, -h / 2, 0.053], [w / 2, -h / 2, 0.053], [w / 2, h / 2, 0.053], [-w / 2, h / 2, 0.053], M.sign, 0xffffff, uv); this.home(); if (lit) this.lamp(x + Math.sin(a) * 0.9, y + 0.4, z + Math.cos(a) * 0.9, 2.4); }
  /** declara el volumen a cubierto de la nieve */
  cover(w: number, d: number, h: number) { const r = this.rect(-w / 2, -d / 2, w / 2, d / 2); this.k.roofs.push([r.x0, r.z0, r.x1, r.z1, this.y - 0.5, this.y + h]); }
}
