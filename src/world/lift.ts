/**
 * Telecabina desembragable. Un único circuito cerrado: baja, da la vuelta en el valle, sube y da la vuelta arriba.
 * Las cabinas van repartidas a intervalos de tiempo iguales, así que al frenar en la estación se juntan sin tocarse.
 */
import * as THREE from 'three';
import { smoothstep, wrapAngle } from '../core/math';
import { G, shader } from '../shaders';
import { Builder, M, structMaterial, type Aabb, type P3 } from './build';
import { LIFT_BOT, LIFT_TOP, liftX } from './layout';
import { SIGN } from './signs';
import type { HeightField } from './terrain';

/** separación del eje, altura del raíl sobre la explanada, boca, eje de la polea y velocidades */
export const OFF = 2.7; const RAIL = 4.17, MOUTH = -9, HUB = 4, LINE = 6, SLOW = 0.35;
export const DECK = 0.12, HALL = { x: 7.5, z: 8.8 };
const STEEL = 0x3b4147, GREY = 0x8d9299, WOOD = 0x6b4630, STONE = 0x8b8379, CONC = 0x77767a, YEL = 0xc99a1a;
type Cap = { x0: number; z0: number; x1: number; z1: number; r: number; y0: number; y1: number };
export interface Cab { x: number; y: number; z: number; yaw: number; open: number; /** 0 arriba, 1 valle, -1 en línea */ at: number; /** 0..1 dentro de la zona lenta */ k: number }
/** Ejes de estación (boca hacia −z local) a mundo. Arriba k=1; en el valle va girada media vuelta. */
export const local = (st: number, x: number, z: number) => { const p = st ? LIFT_BOT : LIFT_TOP, k = st ? -1 : 1; return { x: p.x + k * x, z: p.z + k * z }; };
/** luminarias que alumbran cada estación por dentro y su boca */
export const HALL_LAMPS = [0, 1].flatMap((st) => ([[-5.4, 4.5, -4.5, 7, 0.36], [5.4, 4.5, -4.5, 7, 0.36], [-4.6, 4.5, 5.2, 7, 0.36], [4.6, 4.5, 5.2, 7, 0.36]] as const).map(([x, y, z, p, day]) => { const w = local(st, x, z); return { x: w.x, y: (st ? LIFT_BOT : LIFT_TOP).y + y, z: w.z, p, day }; }));
export const inHall = (x: number, z: number, m = 0) => [LIFT_TOP, LIFT_BOT].findIndex((p) => Math.abs(x - p.x) < HALL.x + m && Math.abs(z - p.z) < HALL.z + m);

export function buildLift(f: HeightField, mat: THREE.Material, glass: THREE.Material, group: THREE.Group) {
  const solids: Aabb[] = [], casters: THREE.Mesh[] = [];
  const put = (b: Builder, m: THREE.Material, order = 0) => { const o = new THREE.Mesh(b.geometry(), m); o.renderOrder = order; group.add(o); return o; };
  for (const st of [0, 1]) { const b = new Builder(), g = new Builder(); hall(st, b, g, solids); casters.push(put(b, mat)); put(g, glass, 60); }

  // ---------------------------------------------------------------- pilonas, fuera de la pista
  const b = new Builder(), mid: P3[] = [[LIFT_TOP.x, LIFT_TOP.y + RAIL, LIFT_TOP.z + MOUTH]], circles: { x: number; z: number; r: number }[] = [];
  for (let z = 6, first = true; z > LIFT_BOT.z + 60; ) {
    let q = z; for (let k = 0; k < 14 && f.edgeAt(liftX(q), q) < 2.5; k++) q -= 6;
    if (q < LIFT_BOT.z + 40) break;
    const x = liftX(q), y = f.height(x, q), h = first ? 10.5 : 15.5 + 2.5 * Math.sin(q * 0.021);
    b.tube([x, y - 1.5, q], [x, y + h, q], 0.46, M.metal, GREY, 16, 0.32); b.tube([x, y - 1.2, q], [x, y + 0.45, q], 0.85, M.concrete, 0x8c8984, 14);
    b.rbox(x - OFF - 0.7, y + h - 0.2, q - 0.22, x + OFF + 0.7, y + h + 0.25, q + 0.22, 0.05, M.metal, GREY);
    // tren de poleas a cada lado, con pasarela de mantenimiento
    for (const s of [-1, 1]) {
      b.rbox(x + s * OFF - 0.1, y + h + 0.28, q - 1.5, x + s * OFF + 0.1, y + h + 0.55, q + 1.5, 0.05, M.metal, 0x34383d); for (let k = -3; k <= 3; k++) b.tube([x + s * OFF - 0.12, y + h + 0.58, q + k * 0.42], [x + s * OFF + 0.12, y + h + 0.58, q + k * 0.42], 0.17, M.rubber, 0x17191b, 10);
      const e = x + s * (OFF + 0.95); b.box(e - 0.28, y + h - 0.12, q - 1.3, e + 0.28, y + h - 0.07, q + 1.3, M.metal, 0x6c7278); for (const r of [0.45, 0.95]) b.tube([e + s * 0.27, y + h + r, q - 1.3], [e + s * 0.27, y + h + r, q + 1.3], 0.02, M.metal, YEL, 6); for (const t of [-1.3, 0, 1.3]) b.tube([e + s * 0.27, y + h - 0.1, q + t], [e + s * 0.27, y + h + 0.95, q + t], 0.02, M.metal, YEL, 6);
    }
    for (let k = 1; k < h - 1; k += 0.45) b.box(x - 0.18, y + k, q + 0.34, x + 0.18, y + k + 0.03, q + 0.44, M.metal, 0x6c7278, false, 'btew');
    mid.push([x, y + h + 0.76, q]); circles.push({ x, z: q, r: 0.9 }); z = q - (first ? 66 : 104); first = false;
  }
  mid.push([LIFT_BOT.x, LIFT_BOT.y + RAIL, LIFT_BOT.z - MOUTH]); casters.push(put(b, mat));

  // ---------------------------------------------------------------- circuito
  const cable: P3[] = [];
  for (let i = 0; i < mid.length - 1; i++) { const a = mid[i], c = mid[i + 1], L = Math.abs(c[2] - a[2]), n = Math.max(4, Math.round(L / 9)); for (let k = i ? 1 : 0; k <= n; k++) { const t = k / n; cable.push([a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t - 4 * t * (1 - t) * L * 0.022, a[2] + (c[2] - a[2]) * t]); } }
  const P: P3[] = [], zone: [number, number][] = [[0, 0], [0, 0]];
  const turn = (st: number) => {
    const y = (st ? LIFT_BOT : LIFT_TOP).y + RAIL, add = (x: number, z: number) => { const w = local(st, x, z); P.push([w.x, y, w.z]); }, n = 26;
    for (let z = MOUTH + 0.5; z < HUB - 1.5; z += 0.5) add(OFF, z); add(OFF, HUB - 1.5); zone[st][0] = P.length - 1; add(OFF, HUB - 0.7);
    for (let i = 0; i <= 32; i++) { const a = (i / 32) * Math.PI; add(Math.cos(a) * OFF, HUB + Math.sin(a) * OFF); }
    add(-OFF, HUB - 0.7); add(-OFF, HUB - 1.5); zone[st][1] = P.length - 1; for (let i = 1; i < n; i++) { const z = HUB - 1.5 - i * 0.5; if (z > MOUTH + 0.2) add(-OFF, z); }
  };
  for (const p of cable) P.push([p[0] - OFF, p[1], p[2]]); turn(1); for (const p of [...cable].reverse()) P.push([p[0] + OFF, p[1], p[2]]); turn(0); P.push([...P[0]]);
  const n = P.length, S = new Float64Array(n), T = new Float64Array(n), Y = new Float64Array(n), at = new Int8Array(n).fill(-1);
  for (let i = 1; i < n; i++) S[i] = S[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1], P[i][2] - P[i - 1][2]);
  for (let i = 0; i < n; i++) { const a = P[Math.max(0, i - 1)], c = P[Math.min(n - 1, i + 1)]; Y[i] = Math.atan2(c[0] - a[0], -(c[2] - a[2])); }
  // frena en el raíl de la estación, no en el cable
  const acc = (LINE * LINE - SLOW * SLOW) / (2 * 11.4), vel = (s: number) => { let v = LINE; for (const [a, c] of zone) { const d = Math.max(S[a] - s, s - S[c], 0); v = Math.min(v, Math.sqrt(SLOW * SLOW + 2 * acc * d)); } return v; };
  for (let i = 1; i < n; i++) T[i] = T[i - 1] + (2 * (S[i] - S[i - 1])) / (vel(S[i]) + vel(S[i - 1]));
  for (const st of [0, 1]) for (let i = zone[st][0] - 24; i <= zone[st][1] + 24; i++) if (P[i] && inHall(P[i][0], P[i][2], 0.3) === st) at[i] = st;
  const total = T[n - 1], N = Math.round(total / 15);
  const sample = (tau: number, o: Cab): Cab => {
    const t = ((tau % total) + total) % total; let lo = 0, hi = n - 2; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (T[m] <= t) lo = m; else hi = m - 1; }
    const k = (t - T[lo]) / Math.max(1e-9, T[lo + 1] - T[lo]), a = P[lo], c = P[lo + 1];
    o.x = a[0] + (c[0] - a[0]) * k; o.y = a[1] + (c[1] - a[1]) * k; o.z = a[2] + (c[2] - a[2]) * k; o.yaw = Y[lo] + wrapAngle(Y[lo + 1] - Y[lo]) * k; o.at = at[lo]; o.open = 0; o.k = -1;
    for (const [i, j] of zone) if (t > T[i] && t < T[j]) { o.k = (t - T[i]) / (T[j] - T[i]); o.open = smoothstep(0, 1.6, Math.min(t - T[i], T[j] - t)); }
    return o;
  };

  // cable: cinta que siempre mira a la cámara y nunca baja de un píxel. En la estación rodea la polea
  const rp: number[] = [], ro: number[] = [], ri: number[] = [];
  P.forEach((p, i) => { const k = rp.length / 3; rp.push(...p, ...p); ro.push(-1, 1); if (i) ri.push(k - 2, k - 1, k, k - 1, k + 1, k); });
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3)); rg.setAttribute('aS', new THREE.Float32BufferAttribute(ro, 1)); rg.setIndex(ri);
  const rope = new THREE.Mesh(rg, cableMaterial()); rope.frustumCulled = false; group.add(rope);
  const wg = wheelGeometry(), wheels = [LIFT_TOP, LIFT_BOT].map((p, st) => { const o = new THREE.Mesh(wg, mat), w = local(st, 0, HUB); o.position.set(w.x, p.y + RAIL, w.z); group.add(o); return o; });

  // ---------------------------------------------------------------- cabinas
  const cg = cabinGeometry(), SEE = 48 ** 2, im = structMaterial(null, { inst: true }), ig = structMaterial(null, { inst: true, glass: true }); im.side = THREE.DoubleSide; ig.side = THREE.DoubleSide;
  const inst = (g: THREE.BufferGeometry, m: THREE.Material, order = 0) => { const o = new THREE.InstancedMesh(g, m, N); o.frustumCulled = false; o.renderOrder = order; group.add(o); return o; };
  const body = inst(cg.body, im), trim = inst(cg.trim, im), pane = inst(cg.pane, ig, 58), leaf = [-1, 1].map((s) => [inst(cg.leaf(s), im), inst(cg.leafPane(s), ig, 59)]);
  const cabs: Cab[] = Array.from({ length: N }, () => ({ x: 0, y: 0, z: 0, yaw: 0, open: 0, at: -1, k: -1 })), caps: Cap[] = [];
  const m = new THREE.Matrix4(), q = new THREE.Matrix4(), e = new THREE.Euler(); let tau = 0, clock = 0, hold: { tau: number } | null = null;
  const place = () => {
    caps.length = 0; let near = 0; const f = G.uFocus.value as THREE.Vector3;
    for (let i = 0; i < N; i++) {
      const c = sample(tau + (i * total) / N, cabs[i]), sway = c.at < 0 ? Math.sin(clock * 0.9 + i * 2.1) * 0.022 : 0;
      m.makeRotationFromEuler(e.set(sway, -c.yaw, sway * 0.6, 'YXZ')); m.setPosition(c.x, c.y, c.z); body.setMatrixAt(i, m); if ((c.x - f.x) ** 2 + (c.y - 3 - f.y) ** 2 + (c.z - f.z) ** 2 < SEE) trim.setMatrixAt(near++, m); pane.setMatrixAt(i, m);
      leaf.forEach((l, j) => { q.makeTranslation(-0.035 * smoothstep(0, 0.2, c.open), 0, (j ? 1 : -1) * 0.44 * c.open).premultiply(m); l[0].setMatrixAt(i, q); l[1].setMatrixAt(i, q); });
      if (c.at >= 0) { const s = Math.sin(c.yaw) * 0.2, k = -Math.cos(c.yaw) * 0.2; caps.push({ x0: c.x + s, z0: c.z + k, x1: c.x - s, z1: c.z - k, r: 0.98, y0: c.y - 4.1, y1: c.y - 1.8 }); }
    }
    trim.count = near; trim.visible = near > 0;
    for (const o of [body, trim, pane, ...leaf.flat()]) o.instanceMatrix.needsUpdate = true;
  };
  place();
  const out = new THREE.Vector3();
  const api = {
    solids, circles, casters, cabs, caps, running: true, /** aceleración del reloj durante el viaje */ rate: 1,
    update(dt: number) {
      if (!api.running) return;
      let d = dt * api.rate;
      if (hold) { const left = hold.tau - tau; if (d >= left) { d = left; api.running = false; hold = null; } }
      tau += d; clock += dt; const w = (d * LINE) / OFF; if (Math.abs(d) < 1) { wheels[0].rotation.y -= w; wheels[1].rotation.y -= w; }
      if (tau > total * 64) tau -= total * 64;
      place();
    },
    /** segundos hasta que la cabina `i` llegue a la próxima estación */
    eta(i: number) { const t = (tau + (i * total) / N) % total; return Math.min(...zone.map(([a]) => (((T[a] - 8 - t) % total) + total) % total)); },
    save() { return { tau, clock, hold: hold?.tau ?? null, running: api.running }; },
    restore(s: { tau: number; clock: number; hold: number | null; running: boolean }) { tau = s.tau; clock = s.clock; hold = s.hold === null ? null : { tau: s.hold }; api.running = s.running; api.rate = 1; place(); },
    resume() { hold = null; api.running = true; },
    /** Detiene la línea en cuanto una cabina de bajada pase justo sobre `z`. Devuelve ya el punto donde quedará. */
    stopAt(z: number) {
      let a = 0, c = cable.length - 1; for (let i = 0; i < c; i++) if (P[i][2] > z) a = i; const k = (P[a][2] - z) / (P[a][2] - P[a + 1][2]), want = T[a] + (T[a + 1] - T[a]) * k, step = total / N;
      const wait = (((want - tau) % step) + step) % step; hold = { tau: tau + wait };
      return { x: P[a][0] + (P[a + 1][0] - P[a][0]) * k, y: P[a][1] + (P[a + 1][1] - P[a][1]) * k, z };
    },
    /** Punto en ejes de la cabina: `side` hacia la puerta, `along` hacia delante. */
    point(i: number, side: number, along: number) { const c = cabs[i], s = Math.sin(c.yaw), k = -Math.cos(c.yaw); return out.set(c.x + k * side + s * along, c.y - 4.0, c.z - s * side + k * along); },
  };
  return api;
}

/** Nave de embarque: pórticos de acero, zócalo de piedra, cristaleras, cubierta a dos aguas y maquinaria a la vista. */
function hall(st: number, b: Builder, g: Builder, solids: Aabb[]) {
  const p = st ? LIFT_BOT : LIFT_TOP, k = st ? -1 : 1, { x: X, z: Z } = HALL, E = 5.5, H = 7.3;
  const at = (x = 0, y = 0, z = 0, r = 0) => { const w = local(st, x, z); const yaw = (st ? Math.PI : 0) + r; b.at(w.x, p.y + y, w.z, yaw); g.at(w.x, p.y + y, w.z, yaw); };
  const sol = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number) => { const a = local(st, x0, z0), c = local(st, x1, z1); solids.push({ x0: Math.min(a.x, c.x), x1: Math.max(a.x, c.x), z0: Math.min(a.z, c.z), z1: Math.max(a.z, c.z), y0: p.y + y0 - (y0 ? 0 : 1), y1: p.y + y1 }); };
  void k; at();
  b.box(-X - 0.9, -1.2, -Z - 0.6, X + 0.9, DECK, Z + 0.7, M.concrete, CONC);
  // goma antideslizante y línea amarilla junto al paso de las cabinas
  const ring = (r0: number, r1: number, y: number, m: number, c: number) => { const o: [number, number][] = [[1, -Z], [1, HUB]]; void o; const pts: [number, number, number][] = []; for (const z of [-Z + 0.4, -3, 0, HUB]) pts.push([1, 0, z]); for (let i = 1; i < 16; i++) { const a = (i / 16) * Math.PI; pts.push([Math.cos(a), Math.sin(a), HUB]); } for (const z of [HUB, 0, -3, -Z + 0.4]) pts.push([-1, 0, z]); for (let i = 0; i < pts.length - 1; i++) { const [c0, s0, z0] = pts[i], [c1, s1, z1] = pts[i + 1]; b.quad([c0 * r0, y, z0 + s0 * r0], [c1 * r0, y, z1 + s1 * r0], [c1 * r1, y, z1 + s1 * r1], [c0 * r1, y, z0 + s0 * r1], m, c); } };
  ring(1.62, 3.72, DECK + 0.004, M.concrete, 0x56585c); ring(3.80, 3.92, DECK + 0.006, M.paint, YEL); ring(3.92, 4.75, DECK + 0.006, M.rubber, 0x2b2e31);

  // pórticos: perfiles en I, cartelas y cerchas
  const beam = (a: P3, c: P3, h: number, w: number, col = STEEL) => { b.tube(a, c, h / 2, M.metal, col, 4); void w; };
  for (const z of [-Z, -3, 3, Z]) {
    for (const s of [-1, 1]) {
      b.box(s * X - 0.15, DECK, z - 0.02, s * X + 0.15, E, z + 0.02, M.metal, STEEL); for (const d of [-0.15, 0.15]) b.box(s * X + d - 0.015, DECK, z - 0.13, s * X + d + 0.015, E, z + 0.13, M.metal, STEEL);
      b.box(s * X - 0.24, DECK, z - 0.2, s * X + 0.24, DECK + 0.04, z + 0.2, M.metal, 0x565c63); sol(s * X - 0.18, z - 0.15, s * X + 0.18, z + 0.15, 0, E);
      b.at(); at(); const L = Math.hypot(X, H - E); void L; beam([s * X, E - 0.05, z], [0, H - 0.05, z], 0.34, 0.14);
      beam([s * X, E - 0.9, z], [s * (X - 1.3), E + 0.12, z], 0.16, 0.1);
    }
    b.box(-X, E - 0.38, z - 0.07, X, E - 0.10, z + 0.07, M.metal, STEEL); b.tube([0, E - 0.2, z], [0, H - 0.1, z], 0.06, M.metal, STEEL, 6);
    for (const s of [-1, 1]) b.tube([s * 3.4, E - 0.2, z], [s * 3.4, E + 0.95, z], 0.045, M.metal, STEEL, 6);
  }
  // carril: dos perfiles colgados que siguen el circuito, con ruedas de goma que frenan y lanzan las cabinas
  const track: P3[] = []; for (let z = MOUTH + 0.3; z < HUB; z += 1.2) track.push([OFF, RAIL + 0.26, z]); for (let i = 0; i <= 16; i++) { const a = (i / 16) * Math.PI; track.push([Math.cos(a) * OFF, RAIL + 0.26, HUB + Math.sin(a) * OFF]); } for (let z = HUB - 0.5; z > MOUTH; z -= 1.2) track.push([-OFF, RAIL + 0.26, z]);
  for (let i = 0; i < track.length - 1; i++) { const a = track[i], c = track[i + 1]; b.tube(a, c, 0.085, M.metal, 0x5d646b, 6, 0.085, false); }
  for (const s of [-1, 1]) for (let z = MOUTH + 0.6; z < HUB - 0.2; z += 0.46) { b.tube([s * OFF - 0.07, RAIL + 0.56, z], [s * OFF + 0.07, RAIL + 0.56, z], 0.19, M.rubber, 0x191b1d, 12); }
  for (const s of [-1, 1]) { b.box(s * OFF - 0.24, RAIL + 0.47, MOUTH + 0.3, s * OFF - 0.18, RAIL + 0.65, HUB, M.metal, YEL); b.box(s * OFF + 0.18, RAIL + 0.47, MOUTH + 0.3, s * OFF + 0.24, RAIL + 0.65, HUB, M.metal, YEL); for (const z of [-Z, -3, 3]) b.box(s * OFF - 0.06, RAIL + 0.3, z - 0.05, s * OFF + 0.06, E - 0.1, z + 0.05, M.metal, STEEL); }
  for (const a of [0.6, 1.57, 2.54]) b.tube([Math.cos(a) * OFF, RAIL + 0.3, HUB + Math.sin(a) * OFF], [Math.cos(a) * OFF, E + 0.2, HUB + Math.sin(a) * OFF], 0.05, M.metal, STEEL, 6);
  // isla central: bancada, eje de la polea, motor y reductora
  b.rbox(-1.15, DECK, HUB - 1.15, 1.15, 0.95, HUB + 1.15, 0.05, M.concrete, 0x8c8984); b.tube([0, 0.9, HUB], [0, RAIL - 0.2, HUB], 0.42, M.metal, GREY, 18, 0.34); b.tube([0, RAIL + 0.2, HUB], [0, E - 0.2, HUB], 0.24, M.metal, GREY, 14);
  b.rbox(-0.55, E - 0.75, HUB - 0.55, 0.55, E - 0.12, HUB + 0.55, 0.06, M.paint, 0x2d5f86); b.tube([0, E - 0.42, HUB - 0.55], [0, E - 0.42, HUB - 1.75], 0.30, M.paint, 0x2d5f86, 16); for (let i = 0; i < 6; i++) b.tube([0, E - 0.42, HUB - 0.8 - i * 0.15], [0, E - 0.42, HUB - 0.84 - i * 0.15], 0.335, M.metal, 0x274f6e, 16);
  b.rbox(-0.9, DECK, -5.2, 0.9, 2.05, -2.6, 0.04, M.metal, 0x6f767c); for (const z of [-4.35, -3.5]) b.box(0.9, 0.3, z - 0.004, 0.905, 1.95, z + 0.004, M.paint, 0x4a4e52); b.box(0.9, 1.2, -4.1, 0.93, 1.45, -3.75, M.paint, 0x15181b); b.box(0.905, 0.4, -5.0, 0.915, 0.7, -4.5, M.metal, 0x5a5f64);
  sol(-1.2, HUB - 1.2, 1.2, HUB + 1.2, 0, 4); sol(-0.9, -5.2, 0.9, -2.6, 0, 2.05);
  // valla de la isla
  const rail = (x0: number, z0: number, x1: number, z1: number, c = STEEL) => { const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / 1.5)); for (const y of [0.5, 0.8, 1.05]) b.tube([x0, DECK + y, z0], [x1, DECK + y, z1], y > 1 ? 0.026 : 0.014, M.metal, c, 8); for (let i = 0; i <= n; i++) { const t = i / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t; b.tube([x, DECK, z], [x, DECK + 1.05, z], 0.022, M.metal, c, 8); b.tube([x, DECK, z], [x, DECK + 0.015, z], 0.06, M.metal, c, 10); } sol(Math.min(x0, x1) - 0.04, Math.min(z0, z1) - 0.04, Math.max(x0, x1) + 0.04, Math.max(z0, z1) + 0.04, 0, 1.1); };
  rail(-1.5, -6, -1.5, HUB - 1.6, YEL); rail(1.5, -6, 1.5, HUB - 1.6, YEL);
  // colas ordenadas en el lado de subida y salida despejada en el de bajada
  rail(-5.55, -3.8, -5.55, 1.6); rail(-4.15, -7.8, -4.15, 2.2); rail(4.15, -7.8, 4.15, 1.0);

  // cerramientos: zócalo de piedra, montantes, travesaño y vidrio
  const bay = (z0: number, z1: number, s: number, door?: [number, number]) => {
    const x = s * X, seg = door ? [[z0, door[0]], [door[1], z1]] : [[z0, z1]], pane = (a: number, c: number, y0: number, y1: number) => { g.quad([x, y0, c], [x, y0, a], [x, y1, a], [x, y1, c], M.glass, 0xffffff); g.quad([x - 0.02, y0, a], [x - 0.02, y0, c], [x - 0.02, y1, c], [x - 0.02, y1, a], M.glass, 0xffffff); };
    for (const [a, c] of seg) {
      b.box(x - 0.17, DECK, a, x + 0.17, 0.78, c, M.stone, STONE); b.box(x - 0.21, 0.78, a, x + 0.21, 0.85, c, M.concrete, 0x9a968f); sol(x - 0.17, a, x + 0.17, c, 0, E);
      const n = Math.max(1, Math.round((c - a) / 1.45)); for (let i = 0; i <= n; i++) { const z = a + ((c - a) * i) / n; b.box(x - 0.07, 0.85, z - 0.03, x + 0.07, E - 0.38, z + 0.03, M.metal, STEEL); } pane(a, c, 0.85, 2.92); 
      b.box(x - 0.075, 0.85, a, x + 0.075, 0.91, c, M.metal, STEEL);
    }
    b.box(x - 0.08, 2.86, z0, x + 0.08, 2.96, z1, M.metal, STEEL); pane(z0, z1, 2.96, E - 0.38); b.box(x - 0.16, E - 0.38, z0, x + 0.16, E, z1, M.boards, WOOD);
    if (door) { for (const z of door) b.box(x - 0.13, DECK, z - 0.06, x + 0.13, 2.92, z + 0.06, M.metal, 0x565c63); const y0 = 2.98, u = s * st1; void u; b.box(x - 0.1 + s * 0.1, 3.02, door[0] - 0.3, x + 0.1 + s * 0.1, 3.56, door[1] + 0.3, M.paint, 0x15181b); void y0;
      const X1 = x + s * 0.205, A = door[0] - 0.28, C = door[1] + 0.28, hh = (C - A) * 60 / 380 / 2; s > 0 ? b.quad([X1, 3.29 - hh, C], [X1, 3.29 - hh, A], [X1, 3.29 + hh, A], [X1, 3.29 + hh, C], M.sign, 0xffffff, SIGN.lift) : b.quad([X1, 3.29 - hh, A], [X1, 3.29 - hh, C], [X1, 3.29 + hh, C], [X1, 3.29 + hh, A], M.sign, 0xffffff, SIGN.lift);
      // rampa corta con felpudo
      b.quad([x + s * 0.9, DECK + 0.005, s > 0 ? door[1] : door[0]], [x + s * 0.9, DECK + 0.005, s > 0 ? door[0] : door[1]], [x - s * 1.3, DECK + 0.005, s > 0 ? door[0] : door[1]], [x - s * 1.3, DECK + 0.005, s > 0 ? door[1] : door[0]], M.rubber, 0x232527); }
  };
  const st1 = 1;
  for (const s of [-1, 1]) { bay(-Z, -3, s, [-7.2, -4.8]); bay(-3, 3, s); bay(3, Z, s); }
  { // testero
    b.box(-X, DECK, Z - 0.17, X, 0.78, Z + 0.17, M.stone, STONE); b.box(-X, 0.78, Z - 0.21, X, 0.85, Z + 0.21, M.concrete, 0x9a968f); sol(-X, Z - 0.17, X, Z + 0.17, 0, E);
    for (let i = 0; i <= 10; i++) { const x = -X + (2 * X * i) / 10; b.box(x - 0.03, 0.85, Z - 0.07, x + 0.03, E - 0.38, Z + 0.07, M.metal, STEEL); } b.box(-X, 2.86, Z - 0.08, X, 2.96, Z + 0.08, M.metal, STEEL);
    g.quad([-X, 0.85, Z], [X, 0.85, Z], [X, E - 0.38, Z], [-X, E - 0.38, Z], M.glass, 0xffffff); g.quad([X, 0.85, Z - 0.02], [-X, 0.85, Z - 0.02], [-X, E - 0.38, Z - 0.02], [X, E - 0.38, Z - 0.02], M.glass, 0xffffff);
    for (const [z, d] of [[Z + 0.1, 1], [Z - 0.1, -1], [-Z - 0.1, -1], [-Z + 0.1, 1]] as const) { // hastiales de madera
      const i0 = b.vert([-X, E - 0.38, z], [0, 0, d], WOOD, M.boards), i1 = b.vert([X, E - 0.38, z], [0, 0, d], WOOD, M.boards), i2 = b.vert([X, E, z], [0, 0, d], WOOD, M.boards), i3 = b.vert([0, H, z], [0, 0, d], WOOD, M.boards), i4 = b.vert([-X, E, z], [0, 0, d], WOOD, M.boards);
      for (const t of [[i0, i1, i2], [i0, i2, i3], [i0, i3, i4]]) d > 0 ? b.tri(t[0], t[1], t[2]) : b.tri(t[0], t[2], t[1]);
    }
    b.box(-3.6, E - 0.30, -Z - 0.24, 3.6, E + 0.28, -Z - 0.12, M.paint, 0x15181b); b.quad([1.87, E - 0.27, -Z - 0.245], [-1.87, E - 0.27, -Z - 0.245], [-1.87, E + 0.25, -Z - 0.245], [1.87, E + 0.25, -Z - 0.245], M.sign, 0xffffff, SIGN.tele);
  }
  // cubierta: chapa con juntas alzadas, canto, techo de madera, canalón, bajantes y nieve
  const OV = 0.95, OZ = 0.9, y = (x: number) => H + 0.16 - (Math.abs(x) / X) * (H - E), W = X + OV;
  for (const s of [-1, 1]) {
    const a: P3 = [0, y(0), -Z - OZ], c: P3 = [s * W, y(W), -Z - OZ], d: P3 = [s * W, y(W), Z + OZ], e: P3 = [0, y(0), Z + OZ], dn = (q: P3): P3 => [q[0], q[1] - 0.2, q[2]];
    s > 0 ? b.quad(a, e, d, c, M.metal, 0x4b5158) : b.quad(a, c, d, e, M.metal, 0x4b5158); s > 0 ? b.quad(dn(a), dn(c), dn(d), dn(e), M.planks, 0x9a7148) : b.quad(dn(a), dn(e), dn(d), dn(c), M.planks, 0x9a7148);
    s > 0 ? b.quad(dn(c), c, d, dn(d), M.metal, STEEL) : b.quad(c, dn(c), dn(d), d, M.metal, STEEL); s > 0 ? b.quad(dn(d), d, e, dn(e), M.metal, STEEL) : b.quad(d, dn(d), dn(e), e, M.metal, STEEL); s > 0 ? b.quad(c, dn(c), dn(a), a, M.metal, STEEL) : b.quad(dn(c), c, a, dn(a), M.metal, STEEL);
    b.tube([s * (W + 0.07), y(W) - 0.16, -Z - OZ], [s * (W + 0.07), y(W) - 0.16, Z + OZ], 0.085, M.metal, 0x565c63, 10);
    for (const z of [-Z + 0.35, Z - 0.35]) { b.pipe([[s * (W + 0.05), y(W) - 0.2, z], [s * (X + 0.32), E - 0.5, z], [s * (X + 0.32), 0.35, z], [s * (X + 0.5), 0.2, z]], 0.05, M.metal, 0x565c63, 8); for (const h of [1.4, 3.2]) b.box(s * (X + 0.32) - 0.07, h, z - 0.07, s * (X + 0.32) + 0.07, h + 0.04, z + 0.07, M.metal, 0x44494f); }
    const x0 = s > 0 ? 0.05 : -W + 0.22, x1 = s > 0 ? W - 0.22 : -0.05; b.drift(x0, -Z - OZ + 0.12, x1, Z + OZ - 0.12, (q) => y(q) + 0.0, 0.34, 9, 16, 0.10);
    // barra guardanieves sobre las puertas
    b.tube([s * (W - 0.35), y(W - 0.35) + 0.30, -Z - OZ + 0.2], [s * (W - 0.35), y(W - 0.35) + 0.30, Z + OZ - 0.2], 0.025, M.metal, STEEL, 6);
  }
  sol(-W, -Z - OZ, W, Z + OZ, E - 0.1, H + 0.6);
  // luz: luminarias lineales colgadas
  for (const x of [-5.4, 5.4]) for (const z of [-6, 0, 6]) { b.box(x - 0.09, 4.72, z - 0.75, x + 0.09, 4.80, z + 0.75, M.paint, 0x1d2023); b.box(x - 0.065, 4.705, z - 0.72, x + 0.065, 4.72, z + 0.72, M.light, 0xffd9a8); for (const d of [-0.6, 0.6]) b.tube([x, 4.8, z + d], [x, 5.75, z + d], 0.008, M.metal, 0x1d2023, 4); }

  // puesto del operador, con consola, parada de emergencia y pantallas
  const cx = 5.2, cz = 6.5; b.box(cx, DECK, cz, X - 0.2, 1.0, cz + 0.06, M.boards, WOOD); b.box(cx, DECK, cz, cx + 0.06, 1.0, Z - 1.4, M.boards, WOOD); b.box(cx - 0.03, 2.55, cz - 0.03, X - 0.2, 2.68, Z - 0.2, M.metal, STEEL);
  for (const [x, z] of [[cx + 0.03, cz + 0.03], [X - 0.25, cz + 0.03], [cx + 0.03, Z - 1.4]]) b.box(x - 0.035, 1.0, z - 0.035, x + 0.035, 2.55, z + 0.035, M.metal, STEEL);
  g.quad([X - 0.2, 1.0, cz], [cx, 1.0, cz], [cx, 2.55, cz], [X - 0.2, 2.55, cz], M.glass, 0xffffff); g.quad([cx, 1.0, cz], [cx, 1.0, Z - 1.4], [cx, 2.55, Z - 1.4], [cx, 2.55, cz], M.glass, 0xffffff);
  b.box(cx + 0.1, 0.92, cz + 0.08, X - 0.3, 0.97, cz + 0.62, M.planks, 0x8a6844); b.quad([cx + 1.15, 0.99, cz + 0.14], [cx + 0.35, 0.99, cz + 0.14], [cx + 0.35, 1.22, cz + 0.02 + 0.06], [cx + 1.15, 1.22, cz + 0.08], M.paint, 0x24282c);
  b.tube([cx + 1.5, 0.97, cz + 0.4], [cx + 1.5, 1.02, cz + 0.4], 0.05, M.paint, YEL, 12); b.tube([cx + 1.5, 1.02, cz + 0.4], [cx + 1.5, 1.06, cz + 0.4], 0.035, M.paint, 0xb0261a, 12);
  b.box(cx + 0.45, 1.0, cz + 0.42, cx + 1.15, 1.42, cz + 0.46, M.paint, 0x15181b); b.quad([cx + 0.48, 1.03, cz + 0.465], [cx + 1.12, 1.03, cz + 0.465], [cx + 1.12, 1.39, cz + 0.465], [cx + 0.48, 1.39, cz + 0.465], M.sign, 0xffffff, SIGN.cams); sol(cx, cz, X, cz + 0.6, 0, 2.6); sol(cx, cz, cx + 0.08, Z - 1.4, 0, 2.6);

  // plano de pistas e información, junto a la cola
  at(-X + 0.42, 0, 0, Math.PI / 2); b.box(-1.6, 1.0, -0.05, 1.6, 2.72, 0, M.paint, 0x20242a); b.quad([-1.52, 1.08, 0.006], [1.52, 1.08, 0.006], [1.52, 2.64, 0.006], [-1.52, 2.64, 0.006], M.sign, 0xffffff, SIGN.map); for (const x of [-1.4, 1.4]) b.box(x - 0.04, DECK, -0.06, x + 0.04, 1.0, 0, M.metal, STEEL);
  at(-4.9, 0, 4.4, Math.PI); at();
  // pantallas de horario colgadas
  for (const [x, z, u] of [[-5.0, -1.2, SIGN.board], [5.0, -1.2, SIGN.radar]] as const) { b.box(x - 0.72, 3.0, z - 0.04, x + 0.72, 3.0 + (u === SIGN.board ? 1.1 : 0.84), z + 0.04, M.paint, 0x15181b); const h = u === SIGN.board ? 1.04 : 0.78; b.quad([x + 0.69, 3.03, z - 0.045], [x - 0.69, 3.03, z - 0.045], [x - 0.69, 3.03 + h, z - 0.045], [x + 0.69, 3.03 + h, z - 0.045], M.sign, 0xffffff, u); for (const d of [-0.5, 0.5]) b.tube([x + d, 3.0 + h, z], [x + d, 5.6, z], 0.012, M.metal, STEEL, 5); }
  // papelera, extintor y banco
  b.tube([-6.9, DECK, 2.6], [-6.9, 0.85, 2.6], 0.19, M.metal, 0x565c63, 16); b.tube([-6.9, 0.85, 2.6], [-6.9, 0.88, 2.6], 0.21, M.paint, 0x1d2023, 16); b.tube([7.15, 0.95, 2.6], [7.15, 1.42, 2.6], 0.08, M.gloss, 0xa3170f, 12); b.quad([7.28, 1.6, 2.75], [7.28, 1.6, 2.45], [7.28, 1.9, 2.45], [7.28, 1.9, 2.75], M.sign, 0xffffff, SIGN.ext);
  for (const yy of [0.52]) for (let i = 0; i < 3; i++) b.box(6.75 + i * 0.14, yy, -1.6, 6.87 + i * 0.14, yy + 0.04, 1.4, M.planks, 0x8a6844); for (const z of [-1.3, 1.1]) b.box(6.78, DECK, z - 0.03, 7.12, 0.52, z + 0.03, M.metal, STEEL); sol(6.7, -1.6, 7.2, 1.4, 0, 0.6);
  apron(st, b, g, at, sol);
  b.at(); g.at();
}

/** Alrededor de la nave: taquilla de forfaits, esquiero, bancos, plano, farolas y la nieve apartada por la pala. */
function apron(st: number, b: Builder, g: Builder, at: (x?: number, y?: number, z?: number, r?: number) => void, sol: (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number) => void) {
  const { x: X, z: Z } = HALL, SKI = [0xb5271c, 0x1f4f86, 0xd9d7d1, 0x23262a, 0x3c7a55, 0xd08a1e];
  for (const s of [-1, 1]) {
    // esquiero contra el zócalo: dos travesaños y esquís apoyados por parejas, con huecos
    const x = s * (X + 0.62), z0 = -2.4, n = 11, st0 = 0.27;
    for (const z of [z0 - 0.15, z0 + n * st0]) { b.box(x - 0.26, 0, z - 0.03, x + 0.26, 0.05, z + 0.03, M.metal, STEEL); b.box(x - 0.03, 0, z - 0.03, x + 0.03, 1.16, z + 0.03, M.metal, STEEL); }
    b.box(x - 0.035, 1.08, z0 - 0.15, x + 0.035, 1.15, z0 + n * st0, M.planks, 0x8a6844); b.box(x - 0.035, 0.42, z0 - 0.15, x + 0.035, 0.48, z0 + n * st0, M.planks, 0x8a6844);
    for (let i = 0; i < n; i++) {
      const h = Math.abs(Math.sin(i * 12.9 + st * 4.1 + s * 7.7) * 43758.5) % 1; if (h < 0.32) continue; const z = z0 + i * st0, L = 1.52 + h * 0.3, c = SKI[Math.floor(h * 97) % SKI.length], f = (y: number) => x + s * (0.30 - y * 0.20);
      for (const d of [0, 0.095]) { b.quad([f(0.04) + 0.012, 0.04, z + d], [f(0.04) + 0.012, 0.04, z + d + 0.08], [f(L) + 0.012, L, z + d + 0.08], [f(L) + 0.012, L, z + d], M.gloss, c); b.quad([f(0.04) - 0.012, 0.04, z + d + 0.08], [f(0.04) - 0.012, 0.04, z + d], [f(L) - 0.012, L, z + d], [f(L) - 0.012, L, z + d + 0.08], M.gloss, c);
        b.box(f(0.75) - 0.045, 0.62, z + d + 0.01, f(0.75) + 0.045, 0.74, z + d + 0.07, M.rubber, 0x191b1d); b.box(f(0.95) - 0.04, 0.90, z + d + 0.012, f(0.95) + 0.04, 0.97, z + d + 0.068, M.rubber, 0x191b1d); }
      if (h > 0.5) for (const d of [-0.05, 0.22]) { b.tube([f(0) + s * 0.03, 0.02, z + d], [f(1.2), 1.2, z + d], 0.008, M.metal, 0x2a2d30, 5); b.tube([f(1.2), 1.2, z + d], [f(1.32), 1.32, z + d], 0.016, M.rubber, 0x191b1d, 6); }
    }
    sol(x - 0.3, z0 - 0.2, x + 0.3, z0 + n * st0 + 0.1, 0, 1.2);
    // banco y papelera
    const bx = s * (X + 0.62); for (let i = 0; i < 3; i++) b.box(bx - 0.2 + i * 0.14, 0.44, 1.3, bx - 0.08 + i * 0.14, 0.48, 3.1, M.planks, 0x8a6844); for (const z of [1.55, 2.8]) b.box(bx - 0.18, 0, z - 0.03, bx + 0.18, 0.44, z + 0.03, M.metal, STEEL); sol(bx - 0.25, 1.3, bx + 0.25, 3.1, 0, 0.5);
    // nieve apartada en el testero
    b.drift(s > 0 ? 2.2 : -X - 0.6, Z + 0.9, s > 0 ? X + 0.6 : -2.6, Z + 2.9, () => -0.12, 0.95, 14, 8, 0.22);
    // farola de doble brazo en la esquina de la boca
    const fx = s * (X + 1.5), fz = -Z - 1.4; b.tube([fx, -0.4, fz], [fx, 4.3, fz], 0.055, M.metal, 0x34383d, 8, 0.04); b.box(fx - 0.10, -0.1, fz - 0.10, fx + 0.10, 0.06, fz + 0.10, M.concrete, CONC); b.box(fx - 0.42, 4.28, fz - 0.07, fx + 0.42, 4.35, fz + 0.07, M.metal, 0x34383d); for (const d of [-0.34, 0.34]) b.box(fx + d - 0.08, 4.255, fz - 0.06, fx + d + 0.08, 4.28, fz + 0.06, M.light, 0xffd9a8); sol(fx - 0.1, fz - 0.1, fx + 0.1, fz + 0.1, 0, 4.3);
  }
  // taquilla adosada en el lado de subida: madera sobre zócalo, ventanilla con repisa y alero
  const k = -1, x0 = k * (X + 2.75), x1 = k * (X + 0.2), z0 = 4.1, z1 = 7.6, H0 = 2.75, H1 = 3.25;
  b.box(x0, -0.6, z0, x1, 0.55, z1, M.stone, STONE); b.box(x0 - 0.04, 0.55, z0 - 0.04, x1, 0.61, z1 + 0.04, M.concrete, 0x9a968f);
  const W0 = 1.02, W1 = 2.12, a = z0 + 0.75, c = z1 - 0.75, wall = (xa: number, ya: number, za: number, xb: number, yb: number, zb: number) => b.box(xa, ya, za, xb, yb, zb, M.boards, WOOD);
  wall(x0, 0.61, z0, x0 + 0.12, W0, z1); wall(x0, W1, z0, x0 + 0.12, H0, z1); wall(x0, W0, z0, x0 + 0.12, W1, a); wall(x0, W0, c, x0 + 0.12, W1, z1); wall(x0, 0.61, z0, x1, H0, z0 + 0.12); wall(x0, 0.61, z1 - 0.12, x1, H0, z1);
  for (const z of [a, (a + c) / 2, c]) b.box(x0 - 0.03, W0, z - 0.035, x0 + 0.13, W1, z + 0.035, M.paint, 0x24282c); for (const y of [W0, W1]) b.box(x0 - 0.03, y - 0.035, a, x0 + 0.13, y + 0.035, c, M.paint, 0x24282c);
  g.quad([x0 + 0.03, W0, a], [x0 + 0.03, W0, c], [x0 + 0.03, W1, c], [x0 + 0.03, W1, a], M.glass, 0xffffff); b.box(x0 - 0.30, W0 - 0.09, a - 0.1, x0 + 0.02, W0 - 0.04, c + 0.1, M.metal, 0x8b9299);
  b.box(x0 + 0.13, 0.61, z0 + 0.12, x1, 0.63, z1 - 0.12, M.rubber, 0x35383b); b.quad([x1 - 0.05, 0.6, z1 - 0.12], [x1 - 0.05, 0.6, z0 + 0.12], [x1 - 0.05, H1, z0 + 0.12], [x1 - 0.05, H1, z1 - 0.12], M.plaster, 0xb9b4a8); b.quad([x0 + 0.12, H0 - 0.03, z0], [x1, H0 - 0.03, z0], [x1, H0 - 0.03, z1], [x0 + 0.12, H0 - 0.03, z1], M.planks, 0x9a7148);
  b.box(x0 + 0.5, H0 - 0.09, z0 + 1.1, x0 + 0.62, H0 - 0.05, z1 - 1.1, M.light, 0xffd9a8); b.box(x0 + 0.14, W0 - 0.12, a - 0.2, x0 + 0.72, W0 - 0.07, c + 0.2, M.planks, 0x8a6844); // mostrador
  for (const z of [a + 0.35, c - 0.55]) { b.box(x0 + 0.50, W0 - 0.05, z, x0 + 0.53, W0 + 0.27, z + 0.44, M.paint, 0x15181b); b.box(x0 + 0.54, W0 - 0.06, z + 0.05, x0 + 0.68, W0 - 0.05, z + 0.38, M.rubber, 0x23262a); }
  const pin = (u: Uv4, z: number, y: number, w: number, h: number) => b.quad([x1 - 0.06, y, z + w], [x1 - 0.06, y, z], [x1 - 0.06, y + h, z], [x1 - 0.06, y + h, z + w], M.sign, 0xffffff, u); pin(SIGN.poster1, z0 + 0.6, 1.3, 0.66, 0.92); pin(SIGN.poster2, z0 + 1.45, 1.3, 0.66, 0.92); pin(SIGN.clock, z1 - 0.95, 1.95, 0.34, 0.34);
  const ry = (x: number) => H0 + 0.08 + ((x - x0) / (x1 - x0)) * (H1 - H0), rx = x0 - 0.75, RZ = 0.45, q0: P3 = [rx, ry(rx), z0 - RZ], q1: P3 = [rx, ry(rx), z1 + RZ], q2: P3 = [x1, ry(x1), z1 + RZ], q3: P3 = [x1, ry(x1), z0 - RZ], lo = (q: P3): P3 => [q[0], q[1] - 0.14, q[2]];
  b.quad(q0, q1, q2, q3, M.metal, 0x4b5158); b.quad(lo(q0), lo(q3), lo(q2), lo(q1), M.planks, 0x9a7148); b.quad(lo(q0), lo(q1), q1, q0, M.metal, STEEL); b.quad(lo(q3), lo(q0), q0, q3, M.metal, STEEL); b.quad(lo(q1), lo(q2), q2, q1, M.metal, STEEL);
  b.drift(rx + 0.1, z0 - RZ + 0.08, x1 - 0.04, z1 + RZ - 0.08, (x) => ry(x), 0.26, 6, 10, 0.08);
  b.box(x0 - 0.05, 2.24, a - 0.1, x0, 2.62, c + 0.1, M.paint, 0x15181b); { const h = 0.31, m = (a + c) / 2, w = h * 380 / 60 / 2; void w; b.quad([x0 - 0.055, 2.27, m - 0.97], [x0 - 0.055, 2.27, m + 0.97], [x0 - 0.055, 2.27 + h, m + 0.97], [x0 - 0.055, 2.27 + h, m - 0.97], M.sign, 0xffffff, SIGN.pass); }
  sol(x0, z0, x1, z1, 0, 3.4);
  // plano grande a pie de nave, del lado por el que se llega
  at(-X - 3.9, 0, -1.2, -Math.PI / 2); for (const x of [-1.12, 1.12]) b.box(x - 0.06, -0.6, -0.06, x + 0.06, 2.35, 0.06, M.planks, 0x6b4a30); b.box(-1.2, 0.95, -0.03, 1.2, 2.2, 0.03, M.paint, 0x20242a); b.quad([-1.14, 1.0, 0.036], [1.14, 1.0, 0.036], [1.14, 2.15, 0.036], [-1.14, 2.15, 0.036], M.sign, 0xffffff, SIGN.map); b.box(-1.35, 2.35, -0.22, 1.35, 2.41, 0.22, M.planks, 0x6b4a30); b.drift(-1.34, -0.21, 1.34, 0.21, () => 2.41, 0.12, 8, 4, 0.03); at();
  sol(-X - 4.0, -2.4, -X - 3.8, 0, 0, 2.4);
}
type Uv4 = [number, number, number, number];

export function wheelGeometry() {
  const b = new Builder(), R = OFF - 0.05, n = 40;
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, c = ((i + 1) / n) * Math.PI * 2, p = (t: number, r: number, y: number): P3 => [Math.cos(t) * r, y, Math.sin(t) * r];
    b.quad(p(a, R, -0.09), p(a, R, 0.09), p(c, R, 0.09), p(c, R, -0.09), M.rubber, 0x222527); b.quad(p(a, R - 0.22, 0.09), p(c, R - 0.22, 0.09), p(c, R, 0.09), p(a, R, 0.09), M.metal, YEL); b.quad(p(a, R, -0.09), p(c, R, -0.09), p(c, R - 0.22, -0.09), p(a, R - 0.22, -0.09), M.metal, YEL); b.quad(p(a, R - 0.22, 0.09), p(a, R - 0.22, -0.09), p(c, R - 0.22, -0.09), p(c, R - 0.22, 0.09), M.metal, YEL); }
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; b.tube([Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3], [Math.cos(a) * (R - 0.2), 0, Math.sin(a) * (R - 0.2)], 0.075, M.metal, YEL, 6); }
  b.tube([0, -0.22, 0], [0, 0.22, 0], 0.44, M.metal, 0x5d646b, 20); return b.geometry();
}

/** Cabina de ocho plazas: contorno redondeado, vidrio en banda, bancos enfrentados y puerta doble en el costado del andén. */
function cabinGeometry() {
  const HX = 0.98, HZ = 1.08, R = 0.34, D = 0.45, pts: [number, number, number, number][] = []; // x, z, nx, nz
  const corner = (cx: number, cz: number, a0: number) => { for (let i = 0; i <= 5; i++) { const a = a0 + (i / 5) * (Math.PI / 2); pts.push([cx + Math.cos(a) * R, cz + Math.sin(a) * R, Math.cos(a), Math.sin(a)]); } };
  corner(HX - R, HZ - R, 0); corner(-(HX - R), HZ - R, Math.PI / 2); pts.push([-HX, D, -1, 0], [-HX, -D, -1, 0]); corner(-(HX - R), -(HZ - R), Math.PI); corner(HX - R, -(HZ - R), Math.PI * 1.5); pts.push([...pts[0]]);
  const door = (i: number) => pts[i][0] < -HX + 1e-6 && Math.abs(pts[i][1] - D) < 1e-6 && Math.abs(pts[i + 1][1] + D) < 1e-6;
  const wrap = (b: Builder, lv: [number, number][], mat: number, col: number, skip: boolean, t = 0, flip = false) => {
    for (let j = 0; j < lv.length - 1; j++) for (let i = 0; i < pts.length - 1; i++) { if (skip && door(i)) continue; const p = (q: number, l: [number, number]): P3 => [pts[q][0] * l[1] - pts[q][2] * t, l[0], pts[q][1] * l[1] - pts[q][3] * t], a = p(i, lv[j]), c = p(i + 1, lv[j]), d = p(i + 1, lv[j + 1]), e = p(i, lv[j + 1]); flip ? b.quad(a, c, d, e, mat, col) : b.quad(c, a, e, d, mat, col); }
  };
  const b = new Builder(), trim = new Builder(), g = new Builder(), RED = 0x8e1a12, DARK = 0x1c1f22, LIN = 0xa9a79f;
  wrap(b, [[-4.03, 0.86], [-3.98, 0.93], [-3.78, 0.975], [-3.22, 1.0]], M.gloss, RED, true); wrap(b, [[-3.22, 1.004], [-3.15, 1.004]], M.paint, DARK, true); wrap(b, [[-2.20, 0.945], [-2.08, 0.93]], M.paint, DARK, false);
  wrap(b, [[-2.08, 0.945], [-1.98, 0.90], [-1.90, 0.70], [-1.875, 0.3], [-1.87, 0.001]], M.gloss, 0xc9c8c2, false); wrap(b, [[-3.98, 0.93], [-3.2, 0.99]], M.plaster, LIN, true, 0.04, true); wrap(b, [[-2.12, 0.92], [-2.08, 0.6], [-2.07, 0.001]], M.plaster, LIN, false, 0.03, true);
  b.quad([-0.84, -4.0, 0.92], [0.84, -4.0, 0.92], [0.84, -4.0, -0.92], [-0.84, -4.0, -0.92], M.rubber, 0x34373a); b.quad([-0.8, -4.03, -0.9], [0.8, -4.03, -0.9], [0.8, -4.03, 0.9], [-0.8, -4.03, 0.9], M.metal, DARK);
  wrap(g, [[-3.15, 0.998], [-2.20, 0.945]], M.glass, 0xffffff, true);
  // montantes en las esquinas y junto a la puerta
  for (let i = 0; i < pts.length - 1; i++) if (i === 2 || i === 8 || i === 12 || i === 13 || i === 16 || i === 22) { const q = pts[i]; b.tube([q[0] * 0.998, -3.17, q[1] * 0.998], [q[0] * 0.945, -2.14, q[1] * 0.945], 0.035, M.paint, DARK, 6); }
  for (const z of [D, -D]) b.tube([-HX * 0.95, -4.0, z], [-HX, -3.17, z], 0.03, M.paint, DARK, 6);
  // interior y cestas: piezas finas que solo se dibujan de cerca
  { const b = trim;
  for (const s of [-1, 1]) { b.rbox(-0.72, -3.62, s * 0.76 - 0.2, 0.8, -3.52, s * 0.76 + 0.2, 0.03, M.planks, 0x8a6844); b.box(-0.6, -3.98, s * 0.8 - 0.03, 0.7, -3.62, s * 0.8 + 0.03, M.metal, 0x5d646b); }
  b.tube([0.55, -4.0, 0], [0.55, -2.08, 0], 0.018, M.metal, 0xa8adb2, 8);
  for (const s of [-1, 1]) { // cojín por plaza, respaldo acolchado y calefactor
    for (let i = 0; i < 4; i++) { const x = -0.68 + i * 0.365; b.rbox(x, -3.525, s * 0.75 - 0.185, x + 0.345, -3.475, s * 0.75 + 0.185, 0.02, M.fabric, 0x3b4148); b.rbox(x, -3.42, s * 0.955 - 0.03, x + 0.345, -3.18, s * 0.955 + 0.03, 0.02, M.fabric, 0x3b4148); }
    b.box(-0.5, -3.93, s * 0.76 - 0.01, 0.6, -3.72, s * 0.76 + 0.01, M.metal, 0x6f767c); for (let i = 0; i < 6; i++) b.box(-0.45, -3.91 + i * 0.03, s * 0.745 - 0.004, 0.55, -3.90 + i * 0.03, s * 0.745 + 0.004, M.paint, DARK);
    b.tube([-0.62, -2.28, s * 0.80], [0.70, -2.28, s * 0.80], 0.014, M.metal, 0xa8adb2, 8); for (const x of [-0.62, 0.70]) b.tube([x, -2.28, s * 0.80], [x, -2.09, s * 0.80], 0.012, M.metal, 0xa8adb2, 6);
  }
  for (let i = 0; i < 9; i++) b.box(-0.8, -4.0, -0.42 + i * 0.105, 0.82, -3.992, -0.40 + i * 0.105, M.rubber, 0x1f2224); // suelo ranurado
  b.box(-0.45, -2.105, -0.05, 0.45, -2.092, 0.05, M.light, 0xffe2bd); b.box(0.80, -3.62, -0.07, 0.915, -3.46, 0.07, M.paint, YEL); b.tube([0.785, -3.54, 0], [0.80, -3.54, 0], 0.03, M.paint, 0xb0261a, 10); // luz y llamada de emergencia
  // cestas de esquís a los lados de la puerta
  for (const s of [-1, 1]) { b.box(-1.17, -3.9, s * 0.72 - 0.16, -0.98, -3.86, s * 0.72 + 0.16, M.metal, DARK); for (const d of [-0.16, 0, 0.16]) b.box(-1.17, -3.9, s * 0.72 + d - 0.01, -1.15, -3.42, s * 0.72 + d + 0.01, M.metal, DARK); b.box(-1.175, -3.44, s * 0.72 - 0.17, -0.98, -3.41, s * 0.72 + 0.17, M.metal, DARK); }
  }
  // brazo, amortiguador y pinza
  b.box(-0.5, -1.90, -0.09, 0.5, -1.82, 0.09, M.metal, 0x34383d); b.pipe([[0, -1.84, 0], [0.0, -1.5, 0], [0.30, -1.15, 0], [0.34, -0.45, 0], [0.12, -0.12, 0], [0, -0.06, 0]], 0.055, M.metal, 0x4a5057, 10); b.rbox(-0.10, -0.12, -0.30, 0.10, 0.05, 0.30, 0.03, M.metal, 0x34383d); for (const z of [-0.2, 0.2]) b.tube([-0.05, 0.15, z], [0.05, 0.15, z], 0.075, M.rubber, 0x191b1d, 10);
  const leaf = (s: number) => { const d = new Builder(), q = new Builder(), z0 = s < 0 ? -D : 0, z1 = s < 0 ? 0 : D, X = (y: number) => -HX * (y < -3.2 ? 0.95 + (y + 4) * 0.0625 : 1 - (y + 3.2) * 0.055) - 0.022, st = (y0: number, y1: number, a: number, c: number, m: number, col: number, b2: Builder, o = 0) => { b2.quad([X(y0) - o, y0, a], [X(y0) - o, y0, c], [X(y1) - o, y1, c], [X(y1) - o, y1, a], m, col); };
    st(-3.98, -3.2, z0, z1, M.gloss, RED, d); st(-3.2, -3.12, z0, z1, M.paint, DARK, d); st(-2.2, -2.12, z0, z1, M.paint, DARK, d); for (const [a, c] of [[z0, z0 + 0.035], [z1 - 0.035, z1]]) st(-3.98, -2.12, a, c, M.rubber, DARK, d, 0.006); st(-3.12, -2.2, z0, z1, M.glass, 0xffffff, q); return [d.geometry(), q.geometry()]; };
  const L = { [-1]: leaf(-1), 1: leaf(1) } as Record<number, THREE.BufferGeometry[]>;
  return { body: b.geometry(), trim: trim.geometry(), pane: g.geometry(), leaf: (s: number) => L[s][0], leafPane: (s: number) => L[s][1] };
}

export const cableMaterial = () => shader({
  side: THREE.DoubleSide,
  vertex: /* glsl */ `attribute float aS; varying vec3 vW; varying float vA; void main(){ vec4 v = viewMatrix * vec4(position, 1.0); float w = max(0.026, -v.z * 0.0007); vA = 0.026 / w; v.y += aS * w; vW = position; gl_Position = projectionMatrix * v; }`,
  fragment: /* glsl */ `varying vec3 vW; varying float vA; void main(){ gl_FragColor = vec4(grade(applyFog(mix(vec3(0.10, 0.12, 0.16), vec3(0.03), vA), vW)), 1.0); }`,
});
