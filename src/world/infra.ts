/**
 * Infraestructura de pistas: focos sobre postes, cuadros de luz, cañones de nieve, cierres de pista y paneles de información.
 * La luz de los focos se calcula una vez sobre el relieve (un canal por circuito) y cada material la lee: cuesta lo mismo con 10 focos que con 100.
 */
import * as THREE from 'three';
import { clamp, smoothstep } from '../core/math';
import { G, shader } from '../shaders';
import { Builder, M } from './build';
import { AID, AREA, BASE, CHAIR, LIFT_BOT, LIFT_TOP, RUNS } from './layout';
import type { Run } from './runs';
import { SIGN } from './signs';
import type { HeightField } from './terrain';

/** circuitos independientes: cada uno se enciende, se apaga y se avería por su cuenta */
export const CIRCUITS = [{ id: 'vaguada', name: 'La Vaguada' }, { id: 'solana', name: 'Enebros, Solana y snowpark' }, { id: 'base', name: 'Base y estaciones' }, { id: 'emergencia', name: 'Emergencia' }] as const;
export type LightMode = 'auto' | 'todas' | 'base' | 'apagadas';
export const MODES: Record<LightMode, string> = { auto: 'automáticas', todas: 'todas encendidas', base: 'solo la base', apagadas: 'apagadas' };
/** pistas sin focos: de noche se cierran */ const DARK = ['barranco', 'canal', 'tubo', 'loma', 'umbria'], STORMY = ['barranco', 'canal', 'tubo', 'park'], CLOSABLE = ['enebros', 'solana', 'loma', 'barranco', 'canal', 'tubo', 'umbria', 'park'];
const STEEL = 0x7d848a, DARKC = 0x23272c;
interface Flood { x: number; y: number; z: number; /** hacia dónde apunta */ ax: number; az: number; g: number; p: number; h: number }
export interface Gate { run: Run; x: number; z: number; dx: number; dz: number; h: number; mesh: THREE.Mesh; /** postes */ posts: { x: number; z: number }[]; caps: { x0: number; z0: number; x1: number; z1: number; r: number; y0: number; y1: number }[]; sign: { x: number; z: number } }
export interface Box { g: number; x: number; z: number; h: number }

const dirAt = (r: Run, i: number) => { const a = r.path[Math.max(0, i - 2)], c = r.path[Math.min(r.path.length - 1, i + 2)], L = Math.hypot(c.x - a.x, c.z - a.z); return [(c.x - a.x) / L, (c.z - a.z) / L] as const; };
const near = (r: Run, z: number) => { let b = 0, D = 1e9; r.path.forEach((p, i) => { const d = Math.abs(p.z - z); if (d < D) { D = d; b = i; } }); return b; };

export class Infra {
  readonly group = new THREE.Group(); readonly floods: Flood[] = []; readonly boxes: Box[] = []; readonly gates: Gate[] = [];
  /** obstáculos: postes de foco y cañones */ readonly posts: { x: number; z: number; r: number }[] = []; readonly guns: { x: number; z: number; h: number }[] = [];
  /** cuerdas puestas ahora mismo */ readonly caps: Gate['caps'] = [];
  /** circuito averiado */ fail: number | null = null; mode: LightMode = 'auto'; /** encendido real de cada circuito, 0..1 */ readonly on = [0, 0, 0, 0];
  readonly shut = new Set<string>(); /** decisión de la patrulla, manda sobre lo automático salvo por luz o ventisca */ readonly hand = new Map<string, boolean>();
  private K = new THREE.Vector4(); private glow: THREE.ShaderMaterial; private snow: THREE.ShaderMaterial; private board: { c: HTMLCanvasElement; t: THREE.CanvasTexture; key: string }; private clock = 0; gunK = 0;

  constructor(private f: HeightField, mat: THREE.Material) {
    const H = (x: number, z: number) => f.height(x, z), chunk = new Map<number, Builder>(), B = (z: number) => { const k = Math.floor(-z / 260); return chunk.get(k) ?? chunk.set(k, new Builder()).get(k)!; };
    // ---- postes a lo largo de las pistas iluminadas, alternando lados
    const line = (id: string, g: number, gap: number, off = 0) => { const r = RUNS.find((q) => q.id === id)!; let side = 1;
      for (let s = 26 + off; s < r.len - 8; s += gap) { let i = 0; while (i < r.path.length - 1 && r.path[i].s < s) i++; const p = r.path[i], [dx, dz] = dirAt(r, i); let ok = false;
        for (const e of [side, -side]) { for (const o of [2.6, 3.6, 5]) { const x = p.x - dz * e * (p.h + o), z = p.z + dx * e * (p.h + o); if (f.edgeAt(x, z) < 1.4 || this.busy(x, z)) continue; this.pole(B(z), x, z, p.x + dx * 8, p.z + dz * 8, g, 11.5, 1); ok = true; side = -e; break; } if (ok) break; } } };
    line('vaguada', 0, 47); line('enebros', 1, 52, 30); line('mirador', 1, 54); line('solana', 1, 50, 14); line('park', 1, 44);
    // ---- base, helipuerto, estaciones y puesto médico
    for (const [x, z, ax, az, p] of [[-36, 27, -28, 38, 0.8], [-36, 54, -32, 46, 0.8], [-74, 12, -64, 21.8, 0.9], [-52, 10.5, -62, 20, 0.8], [47, 30, 60, 30, 0.8], [22, 48, 34, 36, 0.7], [AID.x - 17, AID.z + 15, AID.x - 2, AID.z + 6, 0.9], [LIFT_BOT.x + 14, LIFT_BOT.z + 15, LIFT_BOT.x + 2, LIFT_BOT.z + 12, 0.9], [CHAIR.bot.x - 15, CHAIR.bot.z - 9, CHAIR.bot.x - 4, CHAIR.bot.z + 3, 0.8], [CHAIR.top.x - 14, CHAIR.top.z + 12, CHAIR.top.x - 6, CHAIR.top.z + 1, 0.8]] as const) { let X: number = x, Z: number = z; for (let k = 0; k < 8 && this.busy(X, Z); k++) { X += 1.6; } this.pole(B(Z), X, Z, ax, az, 2, 9, p); }
    // ---- emergencia: balizas de batería en los puntos de encuentro; solo actúan cuando falla un circuito
    for (const [x, z] of [[-30, 30], [AID.x - 14, AID.z + 17], [CHAIR.bot.x - 12, CHAIR.bot.z - 6], [CHAIR.top.x - 12, CHAIR.top.z + 9], [LIFT_BOT.x + 11, LIFT_BOT.z + 17], ...[-170, -380, -600, -820, -1040].map((z) => { const r = RUNS[0], i = near(r, z), [dx, dz] = dirAt(r, i), p = r.path[i]; return [p.x - dz * (p.h + 2), p.z + dx * (p.h + 2)]; })]) { if (this.busy(x, z)) continue; const b = B(z), y = H(x, z); b.at(x, y, z); b.tube([0, -0.4, 0], [0, 3.1, 0], 0.05, M.metal, 0xc9471c, 10); b.rbox(-0.22, 0.25, -0.13, 0.22, 0.75, 0.13, 0.03, M.paint, 0xd8561c); b.box(-0.16, 3.05, -0.1, 0.16, 3.2, 0.1, M.paint, DARKC); b.at(); this.posts.push({ x, z, r: 0.16 }); this.floods.push({ x, y: y + 3.1, z, ax: x, az: z, g: 3, p: 0.34, h: 3.1 }); }
    // ---- un cuadro por circuito, junto a la pista
    const van = RUNS.find((r) => r.id === 'vaguada')!, sol = RUNS.find((r) => r.id === 'solana')!; for (const [r, z, g] of [[van, -560, 0], [sol, -560, 1]] as const) { const i = near(r, z), p = r.path[i], [dx, dz] = dirAt(r, i); for (const e of [1, -1]) { const x = p.x - dz * e * (p.h + 3.2), zz = p.z + dx * e * (p.h + 3.2); if (this.busy(x, zz) || f.edgeAt(x, zz) < 1.5) continue; this.cabinet(B(zz), x, zz, Math.atan2(p.x - x, p.z - zz), g); break; } }
    this.cabinet(B(28), -41.6, 28.4, 0, 2);
    // mando general dentro de la base, junto a la enfermería
    { const b = B(40), y = BASE.y + 0.08, X = -54.995; b.box(X, y + 1.05, 34.5, X + 0.1, y + 1.85, 35.1, M.paint, 0x8f969a); b.box(X + 0.1, y + 1.1, 34.54, X + 0.12, y + 1.8, 35.06, M.paint, 0xb6bbbd); for (let k = 0; k < 4; k++) { b.box(X + 0.12, y + 1.2, 34.63 + k * 0.11, X + 0.14, y + 1.3, 34.67 + k * 0.11, M.paint, k === 3 ? 0xb0170f : DARKC); b.box(X + 0.12, y + 1.4, 34.635 + k * 0.11, X + 0.13, y + 1.43, 34.665 + k * 0.11, M.light, k === 3 ? 0xff5a3a : 0x7dffa0); } b.tube([X + 0.05, y + 1.85, 34.8], [X + 0.05, y + 2.95, 34.8], 0.014, M.metal, STEEL, 6); }
    // ---- cañones de nieve con ventilador
    for (const [r, zs] of [[van, [-110, -300, -470, -700, -890, -1110]], [sol, [-460, -700]]] as const) for (const z of zs) { const i = near(r, z), p = r.path[i], [dx, dz] = dirAt(r, i); for (const e of [-1, 1]) { const x = p.x - dz * e * (p.h + 2.9), zz = p.z + dx * e * (p.h + 2.9); if (this.busy(x, zz) || f.edgeAt(x, zz) < 1.5) continue; this.gun(B(zz), x, zz, Math.atan2(p.x + dx * 9 - x, -(p.z + dz * 9 - zz))); break; } }
    for (const b of chunk.values()) { const m = new THREE.Mesh(b.geometry(), mat); this.group.add(m); }
    // ---- cierres
    for (const id of CLOSABLE) this.gate(RUNS.find((r) => r.id === id)!, mat);
    this.bake(); this.group.add(this.halos()); this.glow = (this.group.children.at(-1) as THREE.Mesh).material as THREE.ShaderMaterial; const s = this.plume(); this.snow = s.material as THREE.ShaderMaterial; this.group.add(s);
    const c = document.createElement('canvas'); c.width = 512; c.height = 320; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; this.board = { c, t, key: '' }; this.panels(mat, t);
  }
  /** sin pisar lo que ya hay */
  private busy(x: number, z: number) { return Math.abs(x) > 372 || this.posts.some((p) => Math.hypot(p.x - x, p.z - z) < 2.2) || [LIFT_TOP, LIFT_BOT].some((p) => Math.abs(x - p.x) < 9.5 && Math.abs(z - p.z) < 10.5) || [CHAIR.top, CHAIR.bot].some((p) => Math.hypot(x - p.x, z - p.z) < 9.5) || (x > -66 && x < -43 && z > 31 && z < 58) || RUNS.some((r) => Math.hypot(r.path[0].x - x, r.path[0].z - z) < 5) || this.f.edgeAt(x, z) < 0.3 && Math.hypot(x - BASE.x, z - BASE.z) > 40; }

  private pole(b: Builder, x: number, z: number, ax: number, az: number, g: number, h: number, p: number) {
    const y = this.f.height(x, z), ry = Math.atan2(ax - x, az - z); b.at(x, y, z, ry);
    b.tube([0, -1.4, 0], [0, 0.28, 0], 0.42, M.concrete, 0x85827c, 14); b.box(-0.26, 0.28, -0.26, 0.26, 0.32, 0.26, M.metal, STEEL); for (const [i, k] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.tube([i * 0.2, 0.32, k * 0.2], [i * 0.2, 0.38, k * 0.2], 0.025, M.metal, 0x4c5257, 6);
    b.tube([0, 0.3, 0], [0, h, 0], 0.15, M.metal, STEEL, 12, 0.08); b.box(-0.09, 0.8, 0.13, 0.09, 1.25, 0.17, M.metal, 0x62686e);
    for (let k = 2.6; k < h - 0.8; k += 0.42) b.tube([-0.2, k, -0.06], [0.2, k, -0.06], 0.011, M.metal, 0x62686e, 5);
    // cruceta con proyectores orientados a la nieve
    b.rbox(-0.95, h - 0.1, -0.06, 0.95, h + 0.04, 0.06, 0.02, M.metal, STEEL); const tilt = Math.atan2(h, Math.hypot(ax - x, az - z) + 3), c = Math.cos(tilt), s = Math.sin(tilt);
    const P = (X: number, Y: number, Z: number, o: number): [number, number, number] => [X + o, h + 0.26 + Y * c - Z * s, Z * c + Y * s + 0.16]; // girado hacia abajo
    for (const o of [-0.68, 0, 0.68]) { for (const e of [-0.27, 0.27]) b.tube([o + e, h + 0.02, 0], [o + e, h + 0.28, 0.1], 0.016, M.metal, 0x4c5257, 5);
      const q = (v: [number, number, number][], m: number, col: number) => b.quad(P(...v[0], o), P(...v[1], o), P(...v[2], o), P(...v[3], o), m, col), X = 0.24, Y = 0.17, D = 0.16;
      q([[-X, -Y, D], [X, -Y, D], [X, Y, D], [-X, Y, D]], M.glass, 0x8f979c); q([[X, -Y, -D], [-X, -Y, -D], [-X, Y, -D], [X, Y, -D]], M.metal, DARKC); q([[-X, Y, D], [X, Y, D], [X, Y, -D], [-X, Y, -D]], M.metal, DARKC); q([[-X, -Y, -D], [X, -Y, -D], [X, -Y, D], [-X, -Y, D]], M.metal, DARKC); q([[X, -Y, D], [X, -Y, -D], [X, Y, -D], [X, Y, D]], M.metal, DARKC); q([[-X, -Y, -D], [-X, -Y, D], [-X, Y, D], [-X, Y, -D]], M.metal, DARKC);
      for (let k = -4; k <= 4; k++) q([[k * 0.05, Y, -D], [k * 0.05, Y, D], [k * 0.05, Y + 0.05, D], [k * 0.05, Y + 0.05, -D]], M.metal, 0x34393f); }
    b.at(); this.posts.push({ x, z, r: g === 2 ? 0.19 : 0.2 }); this.floods.push({ x: x + Math.sin(ry) * 0.3, y: y + h + 0.2, z: z + Math.cos(ry) * 0.3, ax, az, g, p, h });
  }
  private cabinet(b: Builder, x: number, z: number, ry: number, g: number) {
    b.at(x, this.f.height(x, z), z, ry); b.box(-0.5, -0.6, -0.25, 0.5, 0.18, 0.25, M.concrete, 0x85827c); b.rbox(-0.42, 0.18, -0.18, 0.42, 1.48, 0.18, 0.02, M.paint, 0x9aa0a3); b.box(-0.46, 1.48, -0.22, 0.46, 1.53, 0.24, M.metal, 0x6c7278); b.box(-0.005, 0.24, 0.18, 0.005, 1.42, 0.186, M.paint, 0x30353a); b.box(0.05, 0.78, 0.18, 0.08, 0.98, 0.21, M.metal, DARKC); b.quad([-0.3, 1.05, 0.187], [-0.1, 1.05, 0.187], [-0.1, 1.25, 0.187], [-0.3, 1.25, 0.187], M.paint, 0xf3c21b); b.drift(-0.45, -0.21, 0.45, 0.23, () => 1.52, 0.1, 3, 3); b.at();
    this.boxes.push({ g, x, z, h: ry }); this.posts.push({ x, z, r: 0.5 });
  }
  private gun(b: Builder, x: number, z: number, h: number) {
    const y = this.f.height(x, z); b.at(x, y, z, -h); // −z local = hacia donde sopla
    for (const e of [-1, 1]) { b.tube([e * 0.62, 0.08, 0.7], [e * 0.1, 0.5, -0.1], 0.045, M.metal, 0xc99a1a, 8); b.rbox(e * 0.62 - 0.09, -0.06, 0.25, e * 0.62 + 0.09, 0.09, 1.0, 0.04, M.rubber, DARKC); } b.tube([0, 0.05, -0.85], [0, 0.5, -0.05], 0.05, M.metal, 0xc99a1a, 8); b.rbox(-0.1, -0.06, -1.05, 0.1, 0.07, -0.7, 0.03, M.rubber, DARKC);
    b.tube([0, 0.4, 0], [0, 1.35, 0], 0.09, M.metal, STEEL, 12); for (const e of [-1, 1]) b.tube([0, 1.3, 0], [e * 0.52, 1.75, 0], 0.045, M.metal, STEEL, 8);
    const q = (t: number): [number, number, number] => [0, 1.78 + t * 0.36, -t]; b.tube(q(-0.55), q(0.5), 0.5, M.paint, 0xe2e4e3, 26, 0.43); b.tube(q(0.5), q(0.56), 0.45, M.metal, 0x3d444a, 26); b.tube(q(-0.62), q(-0.55), 0.47, M.metal, DARKC, 26, 0.5); b.tube(q(-0.5), q(0.35), 0.16, M.metal, 0x565c63, 14); for (let k = 0; k < 22; k++) { const a = (k / 22) * 6.283, o = q(0.57); b.tube([Math.cos(a) * 0.40, o[1] + Math.sin(a) * 0.40, o[2]], [Math.cos(a) * 0.41, o[1] + 0.02 + Math.sin(a) * 0.41, o[2] - 0.05], 0.018, M.metal, 0xb08a60, 5); }
    b.rbox(0.28, 0.55, -0.02, 0.62, 1.15, 0.34, 0.03, M.paint, 0xc0471a); b.pipe([[0.45, 0.6, 0.3], [0.6, 0.1, 0.9], [0.8, 0.03, 1.8], [1.1, 0.02, 2.6]], 0.035, M.rubber, 0x1c4f8c, 7); b.tube([1.1, -0.4, 2.6], [1.1, 0.75, 2.6], 0.1, M.paint, 0xb0170f, 12); b.at();
    this.guns.push({ x, z, h }); this.posts.push({ x, z, r: 0.75 }); const c = Math.cos(h), s = Math.sin(h); this.posts.push({ x: x + c * 1.1 - s * 2.6, z: z + s * 1.1 + c * 2.6, r: 0.14 });
  }
  /** Cierre: dos tramos de cuerda al tresbolillo con banderolas y el cartel. La patrulla pasa entre ellos; quien va recto, no. */
  private gate(r: Run, mat: THREE.Material) {
    let i = r.path.findIndex((p) => p.s > 14); const f = this.f; while (i < 20 && Math.min(...RUNS.filter((q) => q !== r).map((q) => q.path.reduce((m, p) => Math.min(m, Math.hypot(p.x - r.path[i].x, p.z - r.path[i].z) - p.h), 1e9))) < 2.5) i++;
    const p = r.path[i], [dx, dz] = dirAt(r, i), rx = -dz, rz = dx, W = p.h + 0.6, b = new Builder(), posts: Gate['posts'] = [], caps: Gate['caps'] = [];
    const rope = (a: number, c: number, along: number) => { const n = 4, pt = (k: number) => { const u = a + ((c - a) * k) / n; return [p.x + rx * u + dx * along, p.z + rz * u + dz * along] as const; };
      for (let k = 0; k <= n; k++) { const [x, z] = pt(k), y = f.height(x, z); b.tube([x, y - 0.3, z], [x, y + 1.15, z], 0.022, M.paint, k % 2 ? 0xf1efe9 : 0xc0271d, 8); posts.push({ x, z }); if (!k) continue; const [x0, z0] = pt(k - 1), y0 = f.height(x0, z0);
        for (const h of [0.95, 0.5]) { const P = (t: number): [number, number, number] => [x0 + (x - x0) * t, y0 + (y - y0) * t + h - Math.sin(t * 3.1416) * 0.07, z0 + (z - z0) * t]; for (let j = 0; j < 5; j++) b.tube(P(j / 5), P((j + 1) / 5), 0.011, M.fabric, j % 2 ? 0xf3c21b : 0xc0271d, 5); if (h > 0.9) for (const t of [0.25, 0.5, 0.75]) { const q = P(t), w = 0.09, v = b.vert([q[0] - rx * w, q[1], q[2] - rz * w], [dx, 0, dz], 0xe06a12, M.fabric), u = b.vert([q[0] + rx * w, q[1], q[2] + rz * w], [dx, 0, dz], 0xe06a12, M.fabric), s = b.vert([q[0], q[1] - 0.22, q[2]], [dx, 0, dz], 0xe06a12, M.fabric); b.tri(v, u, s); b.tri(u, v, s); } }
      }
      const [x0, z0] = pt(0), [x1, z1] = pt(n), y = Math.min(f.height(x0, z0), f.height(x1, z1)); caps.push({ x0, z0, x1, z1, r: 0.08, y0: y - 1, y1: Math.max(f.height(x0, z0), f.height(x1, z1)) + 1.1 }); };
    rope(-W, 1.1, 0); rope(-1.1, W, 3.4);
    const sx = p.x - rx * (W * 0.45) - dx * 0.5, sz = p.z - rz * (W * 0.45) - dz * 0.5; b.at(sx, f.height(sx, sz), sz, Math.atan2(-dx, -dz)); for (const e of [-0.55, 0.55]) b.tube([e, -0.3, -0.04], [e, 1.75, -0.04], 0.025, M.metal, STEEL, 8); b.box(-0.66, 1.1, -0.03, 0.66, 1.74, -0.004, M.paint, DARKC); b.quad([-0.64, 1.12, 0], [0.64, 1.12, 0], [0.64, 1.71, 0], [-0.64, 1.71, 0], M.sign, 0xffffff, SIGN.shut); b.at();
    const mesh = new THREE.Mesh(b.geometry(), mat); mesh.visible = false; this.group.add(mesh); this.gates.push({ run: r, x: p.x, z: p.z, dx, dz, h: p.h, mesh, posts, caps, sign: { x: sx, z: sz } });
  }

  /** Mapa de luz: irradiancia de cada foco sobre el relieve, en raíz cuadrada para no perder tonos. */
  private bake() {
    const W = 512, N = 1024, d = new Float32Array(W * N * 4), sx = AREA.w / W, sz = AREA.d / N, R = 52;
    for (const q of this.floods) { const soft = q.g === 3, L = Math.hypot(q.ax - q.x, q.az - q.z) || 1, H = q.h, D = Math.hypot(L, H), ux = soft ? 0 : (q.ax - q.x) / D, uz = soft ? 0 : (q.az - q.z) / D, uy = soft ? -1 : -H / D;
      const i0 = Math.max(0, Math.floor((q.x - R - AREA.x0) / sx)), i1 = Math.min(W - 1, Math.ceil((q.x + R - AREA.x0) / sx)), j0 = Math.max(0, Math.floor((q.z - R - AREA.z0) / sz)), j1 = Math.min(N - 1, Math.ceil((q.z + R - AREA.z0) / sz));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = AREA.x0 + (i + 0.5) * sx, z = AREA.z0 + (j + 0.5) * sz, dx = x - q.x, dz = z - q.z, dy = this.f.height(x, z) - q.y, r2 = dx * dx + dy * dy + dz * dz, r = Math.sqrt(r2); if (r > R || dy > -0.3) continue;
        const a = (dx * ux + dy * uy + dz * uz) / r, cone = soft ? 1 : 0.10 + 0.90 * smoothstep(-0.25, 0.88, a), nl = clamp(-dy / r * 1.15 + 0.12, 0, 1); d[(j * W + i) * 4 + q.g] += (q.p * cone * nl * 1.05) / (1 + r2 * 0.0042) * smoothstep(R, R * 0.55, r); } }
    const o = new Uint8Array(W * N * 4); for (let i = 0; i < o.length; i++) o[i] = Math.min(255, Math.round(Math.sqrt(Math.min(1, d[i] / 1.6)) * 255));
    const t = new THREE.DataTexture(o, W, N, THREE.RGBAFormat); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; G.uFlood.value = t;
  }
  /** lente encendida y halo, con el tamaño que tendría para una cámara */
  private halos() {
    const p: number[] = [], a: number[] = [], u: number[] = [], ix: number[] = []; let n = 0;
    for (const q of this.floods) { const L = Math.hypot(q.ax - q.x, q.az - q.z) || 1, dx = (q.ax - q.x) / L, dz = (q.az - q.z) / L; for (const o of q.g === 3 ? [0] : [-0.68, 0, 0.68]) { const x = q.x + dz * o, z = q.z - dx * o; for (const [i, k] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { p.push(x, q.y, z); a.push(q.g === 3 ? 0 : dx, q.g === 3 ? 0 : dz, q.g, q.p); u.push(i, k); } ix.push(n, n + 1, n + 2, n, n + 2, n + 3); n += 4; } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('aD', new THREE.Float32BufferAttribute(a, 4)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(ix);
    const m = new THREE.Mesh(g, shader({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertex: `attribute vec4 aD; uniform vec4 uFloodK; varying float vK; varying vec2 vQ; void main(){ vQ = uv; vec3 v = cameraPosition - position; float D = length(v); v /= D; float f = dot(aD.xy, aD.xy) < 0.1 ? 0.5 : smoothstep(-0.05, 0.85, dot(v, normalize(vec3(aD.x, -0.75, aD.y))));
        vK = (aD.z < 0.5 ? uFloodK.x : aD.z < 1.5 ? uFloodK.y : aD.z < 2.5 ? uFloodK.z : uFloodK.w) * f; vec4 mv = viewMatrix * vec4(position, 1.0); float s = (0.34 + 0.0085 * D) * step(0.004, vK); mv.xyz += normalize(-mv.xyz) * 0.35; mv.xy += uv * s; gl_Position = projectionMatrix * mv; vK *= exp(-D * 0.0016); }`,
      fragment: 'varying float vK; varying vec2 vQ; void main(){ float r = length(vQ), e = max(1.0 - r, 0.0); gl_FragColor = vec4(vec3(1.0, 0.94, 0.84) * min(vK * 2.2, 1.3) * (pow(e, 3.0) * 0.55 + smoothstep(0.26, 0.08, r)), 1.0); }' }));
    m.frustumCulled = false; m.renderOrder = 61; return m;
  }
  /** nieve producida por los cañones: todo el vuelo se calcula en la tarjeta gráfica */
  private plume() {
    const N = 380, p: number[] = [], a: number[] = [], u: number[] = [], ix: number[] = []; let n = 0; for (const q of this.guns) { const y = this.f.height(q.x, q.z) + 2; for (let i = 0; i < N; i++) { const s = Math.random(), b = Math.random(), c = Math.random(); for (const [e, k] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { p.push(q.x, y, q.z); a.push(q.h, s, b, c); u.push(e, k); } ix.push(n, n + 1, n + 2, n, n + 2, n + 3); n += 4; } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('aS', new THREE.Float32BufferAttribute(a, 4)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(ix);
    const m = new THREE.Mesh(g, shader({ transparent: true, depthWrite: false, uniforms: { uK: { value: 0 } },
      vertex: `attribute vec4 aS; uniform float uTime; varying vec2 vQ; varying float vA; varying vec3 vW; void main(){ vQ = uv; float t = fract(aS.y + uTime * 0.21), T = t * 4.8, h = aS.x + (aS.z - 0.5) * (0.20 + 0.22 * t); float d = 15.0 * (1.0 - exp(-T * 0.62)); vec3 w = position + vec3(sin(h) * (0.6 + d), 0.2 + d * 0.38 - 0.42 * T * T + (aS.w - 0.5) * (0.5 + 2.6 * t), -cos(h) * (0.6 + d)); w.x += sin(uTime * 0.7 + aS.w * 6.0) * t * 1.2;
        vW = w; vA = smoothstep(0.0, 0.05, t) * (1.0 - smoothstep(0.55, 1.0, t)); vec4 mv = viewMatrix * vec4(w, 1.0); mv.xy += uv * (0.22 + 1.9 * t); gl_Position = projectionMatrix * mv; }`,
      fragment: 'uniform float uK; varying vec2 vQ; varying float vA; varying vec3 vW; void main(){ float r = length(vQ); if (r > 1.0) discard; float e = 1.0 - r, n = texture2D(uNoise, vW.xy * 0.21 + vW.zz * 0.13).r; vec3 c = vec3(0.93, 0.955, 1.0) * (uSkyCol * 0.8 + uBounce * 0.3 + uSunCol * 0.34 + lamps(vW, vec3(0.0, 1.0, 0.0)) * 1.2); gl_FragColor = vec4(grade(applyFog(c, vW)), e * e * vA * (0.30 + 0.5 * n) * 0.5 * uK); }' }));
    m.frustumCulled = false; m.renderOrder = 57; m.visible = false; return m;
  }
  /** pantallas de información: hora, tiempo y pistas abiertas, al pie de los remontes */
  private panels(mat: THREE.Material, t: THREE.CanvasTexture) {
    const b = new Builder(), pos: number[] = [], uv: number[] = [], ix: number[] = []; let n = 0;
    for (const [x, z, ry] of [[41, 27, Math.PI * 0.15], [CHAIR.bot.x - 17, CHAIR.bot.z + 13, Math.PI * 0.95], [LIFT_BOT.x + 16, LIFT_BOT.z + 22, Math.PI * 0.05]] as const) { const y = this.f.height(x, z), c = Math.cos(ry), s = Math.sin(ry); b.at(x, y, z, ry); for (const e of [-1.05, 1.05]) { b.tube([e, -0.6, 0], [e, 3.3, 0], 0.07, M.metal, 0x4c5257, 12); this.posts.push({ x: x + e * c, z: z - e * s, r: 0.1 }); } b.rbox(-1.3, 1.65, -0.1, 1.3, 3.25, 0.06, 0.03, M.paint, 0x16191c); b.box(-1.36, 3.25, -0.16, 1.36, 3.31, 0.24, M.metal, 0x4c5257); b.drift(-1.36, -0.16, 1.36, 0.24, () => 3.3, 0.12, 6, 3); b.at();
      for (const [X, Y, U, V] of [[-1.2, 1.72, 0, 0], [1.2, 1.72, 1, 0], [1.2, 3.18, 1, 1], [-1.2, 3.18, 0, 1]]) { pos.push(x + X * c + 0.066 * s, y + Y, z - X * s + 0.066 * c); uv.push(U, V); } ix.push(n, n + 1, n + 2, n, n + 2, n + 3); n += 4; }
    this.group.add(new THREE.Mesh(b.geometry(), mat)); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix);
    this.group.add(new THREE.Mesh(g, shader({ uniforms: { uT: { value: t } }, vertex: 'varying vec2 vQ; varying vec3 vW; void main(){ vQ = uv; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }', fragment: 'uniform sampler2D uT; varying vec2 vQ; varying vec3 vW; void main(){ vec3 c = texture2D(uT, vQ).rgb; gl_FragColor = vec4(grade(applyFog(c * c * 2.1 * uLampK + 0.012 * uSkyCol, vW)), 1.0); }' })));
  }
  private draw(hour: number, storm: number) {
    const q = `${Math.floor(hour * 12)}|${[...this.shut].join()}|${storm > 0.3}`; if (q === this.board.key) return; this.board.key = q; const g = this.board.c.getContext('2d')!, F = '"Helvetica Neue", Arial, sans-serif'; g.fillStyle = '#07090b'; g.fillRect(0, 0, 512, 320); g.textBaseline = 'middle';
    const T = (t: string, x: number, y: number, s: number, c: string, al: CanvasTextAlign = 'left') => { g.font = `600 ${s}px ${F}`; g.textAlign = al; g.fillStyle = c; g.fillText(t, x, y); }, m = Math.floor(hour * 12) * 5 % 1440; T(`${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`, 20, 34, 42, '#fff'); T(storm > 0.3 ? 'Ventisca' : `${Math.round(-9 + 6 * Math.sin(((hour - 8) / 12) * 3.14))} °C`, 492, 34, 32, storm > 0.3 ? '#ff7a3a' : '#ffd27a', 'right'); g.fillStyle = '#3a4046'; g.fillRect(20, 62, 472, 2);
    RUNS.forEach((r, i) => { const y = 80 + i * 22, no = this.shut.has(r.id); T(`${r.n}  ${r.name}`, 20, y, 20, no ? '#7c838a' : '#eef1f3'); T(no ? 'Cerrada' : 'Abierta', 492, y, 20, no ? '#ff5a4a' : '#5ad07f', 'right'); }); this.board.t.needsUpdate = true;
  }

  open(id: string) { return !this.shut.has(id); }
  /** por qué está cerrada sin que la patrulla pueda abrirla */
  why(id: string, storm: number): string | null { const r = RUNS.find((q) => q.id === id)!; if (storm > 0.45 && STORMY.includes(id)) return 'por ventisca'; if (G.uNight.value > 0.62 && (DARK.includes(id) || this.dim(r))) return 'por falta de luz'; if (r.from !== 'vaguada' && this.shut.has(r.from) && id !== 'solana') return 'porque su acceso está cerrado'; return null; }
  private dim(r: Run) { return ['enebros', 'solana', 'park'].includes(r.id) && (this.fail === 1 || this.mode === 'apagadas' || this.mode === 'base'); }
  /** Actualiza luces y cierres. Devuelve las pistas que cambian de estado. */
  update(dt: number, hour: number, storm: number): { shut: string[]; opened: string[] } | null {
    const n = G.uNight.value, auto = smoothstep(0.30, 0.55, Math.max(n, storm * 0.5)), exp = 0.40 / G.uExpo.value; this.clock -= dt;
    for (let g = 0; g < 4; g++) { let w = g === 3 ? (this.fail !== null && n > 0.2 ? 1 : 0) : this.mode === 'auto' ? auto : this.mode === 'todas' ? 1 : this.mode === 'base' ? (g === 2 ? 1 : 0) : 0; if (g === this.fail) w = 0; this.on[g] += clamp(w - this.on[g], -dt * 1.5, dt * 0.45); } // los proyectores tardan en coger toda la potencia
    this.K.set(this.on[0], this.on[1], this.on[2], this.on[3]).multiplyScalar(2.6 * exp); G.uFloodK.value.copy(this.K); void this.glow;
    this.gunK += clamp((hour > 17.2 || hour < 8.9) && storm < 0.3 ? 1 - this.gunK : -this.gunK, -dt * 0.2, dt * 0.2); this.snow.uniforms.uK.value = this.gunK; (this.group.children.find((o) => (o as THREE.Mesh).material === this.snow)!).visible = this.gunK > 0.02;
    if (this.clock > 0) return null; this.clock = 1; const a: string[] = [], b: string[] = [];
    for (const q of this.gates) { const id = q.run.id, v = !!this.why(id, storm) || this.hand.get(id) === true, was = this.shut.has(id); if (v === was) continue; if (v) { this.shut.add(id); a.push(id); } else { this.shut.delete(id); b.push(id); } }
    if (a.length || b.length) this.rope(); this.draw(hour, storm); return a.length || b.length ? { shut: a, opened: b } : null;
  }
  private rope() { this.caps.length = 0; for (const q of this.gates) { const v = this.shut.has(q.run.id); q.mesh.visible = v; if (v) this.caps.push(...q.caps); } }
  save() { return { mode: this.mode, fail: this.fail, hand: [...this.hand], shut: [...this.shut], on: [...this.on] }; }
  restore(s?: ReturnType<Infra['save']>) { this.reset(); if (!s) return; this.mode = s.mode; this.fail = s.fail; for (const [k, v] of s.hand) this.hand.set(k, v); for (const k of s.shut) this.shut.add(k); s.on.forEach((v, i) => (this.on[i] = v)); this.rope(); }
  reset() { this.mode = 'auto'; this.fail = null; this.hand.clear(); this.shut.clear(); this.clock = 0; this.on.fill(0); this.gunK = 0; this.rope(); }
}
