/**
 * Telesilla de cuatro plazas del Mirador: desembragable, en un circuito cerrado. Se embarca abajo andando con los esquís puestos,
 * la silla recoge por detrás, la barra baja al salir y sube antes de llegar; arriba se sale deslizando mientras la silla sigue y da la vuelta.
 */
import * as THREE from 'three';
import { clamp, lerp, smoothstep, wrapAngle } from '../core/math';
import { Builder, M, structMaterial, type Aabb, type P3 } from './build';
import { CHAIR, CHAIR_BOT, CHAIR_TOP, chairX, padY } from './layout';
import { cableMaterial, OFF, wheelGeometry } from './lift';
import { SIGN } from './signs';
import type { HeightField } from './terrain';

const RAIL = 5.0, LINE = 5, SLOW = 1.05, GAP = 9.5, MOUTH = 8, STEEL = 0x3b4147, GREY = 0x8d9299, YEL = 0xc99a1a, DARK = 0x1c1f22;
/** del cable al asiento, y ancho de plaza */
export const DROP = 4.46, SEAT = 0.58;
/** línea de embarque y punto donde se sale, en Z; puerta de la cola */
export const LOAD = { x: chairX(CHAIR.bot.z + 5) - OFF, z: CHAIR.bot.z + 5 }, LEAVE = { x: chairX(CHAIR.top.z - 2) - OFF, z: CHAIR.top.z - 2 }, GATE = { x: LOAD.x - 4.4, z: LOAD.z - 1.8 };
export interface Chair { x: number; y: number; z: number; yaw: number; /** barra: 0 arriba, 1 abajo */ bar: number; /** velocidad sobre el cable */ v: number; s: number }
type Cap = { x0: number; z0: number; x1: number; z1: number; r: number; y0: number; y1: number };
export type ChairLift = ReturnType<typeof buildChair>;

export function buildChair(f: HeightField, mat: THREE.Material, glass: THREE.Material, group: THREE.Group) {
  const solids: Aabb[] = [], circles: { x: number; z: number; r: number }[] = [], casters: THREE.Mesh[] = [], { top: T, bot: B } = CHAIR, ty = padY(CHAIR_TOP, T.x) + RAIL, by = padY(CHAIR_BOT, B.x) + RAIL;
  const put = (b: Builder, m: THREE.Material, order = 0) => { const o = new THREE.Mesh(b.geometry(), m); o.renderOrder = order; group.add(o); return o; };
  // ---------------------------------------------------------------- torres: fuera de las pistas y con altura para que nadie roce la nieve
  const tw: { x: number; z: number; g: number; h: number }[] = [], tower = (z: number, h: number) => { const x = chairX(z); tw.push({ x, z, g: f.height(x, z), h }); };
  tower(T.z - 21, 8.6); for (let z = T.z - 84; z > B.z + 62; ) { let q = z; for (let k = 0; k < 16 && f.edgeAt(chairX(q), q) < 2.6; k++) q -= 4; if (q < B.z + 50) break; tower(q, 11); z = q - 66; } tower(B.z + 23, 8.4);
  const span = (a: P3, c: P3, t: number): P3 => { const L = Math.hypot(c[2] - a[2], c[0] - a[0]); return [lerp(a[0], c[0], t), lerp(a[1], c[1], t) - 4 * t * (1 - t) * L * 0.02, lerp(a[2], c[2], t)]; };
  const head = (q: (typeof tw)[0]): P3 => [q.x, q.g + q.h, q.z], ends: [P3, P3] = [[chairX(T.z - MOUTH), ty, T.z - MOUTH], [chairX(B.z + MOUTH + 3), by, B.z + MOUTH + 3]];
  for (let n = 0; n < 40; n++) { let bad = false; for (let i = 0; i < tw.length - 1; i++) for (let k = 1; k < 12; k++) { const p = span(head(tw[i]), head(tw[i + 1]), k / 12), need = Math.max(f.height(p[0] - OFF, p[2]), f.height(p[0] + OFF, p[2])) + 7.6 - p[1]; if (need > 0) { bad = true; const j = k < 6 ? i : i + 1; tw[j].h += 0.3; } } if (!bad) break; }
  const b = new Builder();
  tw.forEach((q, i) => { const y = q.g, h = q.h - 0.72, yaw = Math.atan2(T.x - B.x, T.z - B.z); b.at();
    b.tube([q.x, y - 1.6, q.z], [q.x, y + h, q.z], 0.42, M.metal, GREY, 16, 0.27); b.tube([q.x, y - 1.3, q.z], [q.x, y + 0.4, q.z], 0.78, M.concrete, 0x8c8984, 14); b.at(q.x, y, q.z, yaw);
    b.rbox(-OFF - 0.55, h - 0.18, -0.2, OFF + 0.55, h + 0.2, 0.2, 0.05, M.metal, GREY); for (const s of [-1, 1]) b.tube([s * 0.25, h - 1.15, 0], [s * 1.7, h - 0.1, 0], 0.07, M.metal, GREY, 8);
    for (const s of [-1, 1]) { b.rbox(s * OFF - 0.09, h + 0.24, -1.25, s * OFF + 0.09, h + 0.48, 1.25, 0.04, M.metal, 0x34383d); for (let k = -2; k <= 2; k++) b.tube([s * OFF - 0.1, h + 0.52, k * 0.5], [s * OFF + 0.1, h + 0.52, k * 0.5], 0.18, M.rubber, 0x17191b, 12);
      const e = s * (OFF + 0.85); b.box(e - 0.26, h - 0.1, -1.1, e + 0.26, h - 0.05, 1.1, M.metal, 0x6c7278); for (const r of [0.45, 0.95]) b.tube([e + s * 0.25, h + r, -1.1], [e + s * 0.25, h + r, 1.1], 0.02, M.metal, YEL, 6); for (const t of [-1.1, 0, 1.1]) b.tube([e + s * 0.25, h - 0.08, t], [e + s * 0.25, h + 0.95, t], 0.02, M.metal, YEL, 6); }
    for (let k = 2.2; k < h - 1; k += 0.42) b.box(-0.17, k, -0.44, 0.17, k + 0.03, -0.32, M.metal, 0x6c7278, false, 'btew'); for (const s of [-0.19, 0.19]) b.tube([s, 2.1, -0.42], [s, h - 0.4, -0.4], 0.018, M.metal, 0x6c7278, 5);
    // número de torre, mirando a quien sube; avisos de la barra en la primera y en la última
    const u = SIGN.num, w = (u[2] - u[0]) / 6, n = tw.length - 1 - i, plate = (y0: number, hw: number, hh: number, uv: [number, number, number, number]) => { b.box(-hw - 0.03, y0 - 0.03, -0.50, hw + 0.03, y0 + hh + 0.03, -0.47, M.paint, DARK); b.quad([hw, y0, -0.505], [-hw, y0, -0.505], [-hw, y0 + hh, -0.505], [hw, y0 + hh, -0.505], M.sign, 0xffffff, uv); };
    if (n < 6) plate(h - 1.0, 0.24, 0.44, [u[0] + n * w, u[1], u[0] + (n + 1) * w, u[3]]); if (!n) plate(h - 1.75, 1.1, 0.44, SIGN.barDown); if (i === 1) plate(h - 1.75, 1.1, 0.44, SIGN.barUp);
    circles.push({ x: q.x, z: q.z, r: 0.8 }); });
  b.at(); casters.push(put(b, mat));

  // ---------------------------------------------------------------- circuito: baja por el este, vuelta abajo, sube por el oeste, vuelta arriba
  const mid = [ends[0], ...tw.map(head), ends[1]], rope: P3[] = []; for (let i = 0; i < mid.length - 1; i++) { const a = mid[i], c = mid[i + 1], n = Math.max(4, Math.round(Math.abs(c[2] - a[2]) / 6)), short = i === 0 || i === mid.length - 2; for (let k = i ? 1 : 0; k <= n; k++) { const t = k / n; if (!short) { rope.push(span(a, c, t)); continue; } const e = i ? 1 - t : t, lo = i ? c[1] : a[1], hi = i ? a[1] : c[1]; rope.push([lerp(a[0], c[0], t), lerp(lo, hi, e * e * (1.5 - 0.5 * e)), lerp(a[2], c[2], t)]); } }
  const P: P3[] = [], turnB = () => { for (let z = B.z + MOUTH + 2.6; z > B.z; z -= 0.5) P.push([chairX(z) + OFF, by, z]); for (let i = 0; i <= 28; i++) { const a = (i / 28) * Math.PI; P.push([B.x + Math.cos(a) * OFF, by, B.z - Math.sin(a) * OFF]); } for (let z = B.z + 0.5; z < B.z + MOUTH + 2.8; z += 0.5) P.push([chairX(z) - OFF, by, z]); }, turnT = () => { for (let z = T.z - MOUTH + 0.4; z < T.z; z += 0.5) P.push([chairX(z) - OFF, ty, z]); for (let i = 0; i <= 28; i++) { const a = Math.PI - (i / 28) * Math.PI; P.push([T.x + Math.cos(a) * OFF, ty, T.z + Math.sin(a) * OFF]); } for (let z = T.z - 0.5; z > T.z - MOUTH + 0.3; z -= 0.5) P.push([chairX(z) + OFF, ty, z]); };
  for (const p of rope) P.push([p[0] + OFF, p[1], p[2]]); turnB(); const up0 = P.length; for (const p of [...rope].reverse()) P.push([p[0] - OFF, p[1], p[2]]); turnT(); P.push([...P[0]]);
  const n = P.length, S = new Float64Array(n), TT = new Float64Array(n), Y = new Float64Array(n); for (let i = 1; i < n; i++) S[i] = S[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1], P[i][2] - P[i - 1][2]);
  for (let i = 0; i < n; i++) { const a = P[i ? i - 1 : n - 2], c = P[i < n - 1 ? i + 1 : 1]; Y[i] = Math.atan2(c[0] - a[0], -(c[2] - a[2])); }
  const sAt = (z: number, from: number) => { let i = from; while (i < n - 1 && P[i][2] < z) i++; return S[i]; }, sLoad = sAt(LOAD.z, up0 - Math.round(MOUTH * 2 + 4)), sLeave = sAt(LEAVE.z, up0 + 40), len = S[n - 1];
  // despacio desde antes de la vuelta de abajo hasta pasado el embarque, y en toda la estación de arriba
  const zone: [number, number][] = [[sLoad - 20, sLoad + 2.5], [sLeave - 5, sLeave + 15]], ACC = (LINE * LINE - SLOW * SLOW) / 32, vel = (s: number) => { let v = LINE; for (const [a, c] of zone) { const d = Math.max(0, Math.min(Math.abs(s - a), Math.abs(s - c), Math.abs(s + len - c), Math.abs(s - len - a))) * (s >= a && s <= c ? 0 : 1); v = Math.min(v, Math.sqrt(SLOW * SLOW + 2 * ACC * d)); } return v; };
  for (let i = 1; i < n; i++) TT[i] = TT[i - 1] + (2 * (S[i] - S[i - 1])) / (vel(S[i]) + vel(S[i - 1]));
  const total = TT[n - 1], N = Math.round(total / GAP), tAt = (s: number) => { let i = 1; while (i < n - 1 && S[i] < s) i++; return lerp(TT[i - 1], TT[i], clamp((s - S[i - 1]) / Math.max(1e-9, S[i] - S[i - 1]), 0, 1)); }, tLoad = tAt(sLoad), tLeave = tAt(sLeave);
  const sample = (tau: number, o: Chair) => { const t = ((tau % total) + total) % total; let lo = 0, hi = n - 2; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (TT[m] <= t) lo = m; else hi = m - 1; }
    const k = (t - TT[lo]) / Math.max(1e-9, TT[lo + 1] - TT[lo]), a = P[lo], c = P[lo + 1]; o.x = lerp(a[0], c[0], k); o.y = lerp(a[1], c[1], k); o.z = lerp(a[2], c[2], k); o.yaw = Y[lo] + wrapAngle(Y[lo + 1] - Y[lo]) * k; o.s = lerp(S[lo], S[lo + 1], k); o.v = vel(o.s); o.bar = smoothstep(sLoad + 4, sLoad + 13, o.s) * (1 - smoothstep(sLeave - 30, sLeave - 17, o.s)); return o; };
  const rp: number[] = [], ro: number[] = [], ri: number[] = []; P.forEach((p, i) => { const k = rp.length / 3; rp.push(...p, ...p); ro.push(-1, 1); if (i) ri.push(k - 2, k - 1, k, k - 1, k + 1, k); });
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3)); rg.setAttribute('aS', new THREE.Float32BufferAttribute(ro, 1)); rg.setIndex(ri); rg.computeBoundingSphere(); group.add(new THREE.Mesh(rg, cableMaterial()));
  const wg = wheelGeometry(), wheels = [[T, ty], [B, by]].map(([p, y]) => { const o = new THREE.Mesh(wg, mat), q = p as { x: number; z: number }; o.position.set(q.x, y as number, q.z); group.add(o); return o; });
  for (const st of [0, 1]) { const q = new Builder(), g = new Builder(); station(st, q, g, solids); casters.push(put(q, mat)); put(g, glass, 60); }

  // ---------------------------------------------------------------- sillas
  const im = structMaterial(null, { inst: true }); im.side = THREE.DoubleSide; const cg = chairGeometry(), inst = (g: THREE.BufferGeometry) => { const o = new THREE.InstancedMesh(g, im, N); o.frustumCulled = false; group.add(o); return o; }, body = inst(cg.body), bars = inst(cg.bar);
  const chairs: Chair[] = Array.from({ length: N }, () => ({ x: 0, y: 0, z: 0, yaw: 0, bar: 0, v: 0, s: 0 })), caps: Cap[] = [], m = new THREE.Matrix4(), q = new THREE.Matrix4(), r = new THREE.Matrix4(), e = new THREE.Euler(); let tau = 0, clock = 0;
  const swing = (i: number) => { const c = chairs[i], k = smoothstep(SLOW + 0.6, LINE, c.v); return Math.sin(clock * 1.1 + i * 1.7) * 0.018 * k; };
  const place = () => { caps.length = 0; for (let i = 0; i < N; i++) { const c = sample(tau + (i * total) / N, chairs[i]); m.makeRotationFromEuler(e.set(swing(i), -c.yaw, 0, 'YXZ')); m.setPosition(c.x, c.y, c.z); body.setMatrixAt(i, m); q.makeTranslation(0, cg.pivot[1], cg.pivot[2]).multiply(r.makeRotationX((1 - c.bar) * 1.9)); bars.setMatrixAt(i, q.premultiply(m));
      if (c.v < SLOW + 0.5) { const s = Math.sin(c.yaw), k = -Math.cos(c.yaw); caps.push({ x0: c.x + k * 0.95 - s * 0.35, z0: c.z - s * 0.95 - k * 0.35, x1: c.x - k * 0.95 - s * 0.35, z1: c.z + s * 0.95 - k * 0.35, r: 0.22, y0: c.y - DROP - 0.3, y1: c.y - DROP + 1 }); } } body.instanceMatrix.needsUpdate = bars.instanceMatrix.needsUpdate = true; };
  place(); const til = (i: number, t1: number) => (((t1 - tau - (i * total) / N) % total) + total) % total;
  const api = {
    solids, circles, casters, caps, chairs, towers: tw, gap: total / N, total, running: true, /** aceleración del reloj durante el viaje */ rate: 1,
    lamps: [[LOAD.x - 2, by - RAIL + 4.6, LOAD.z + 1], [LEAVE.x - 1, ty - RAIL + 4.6, LEAVE.z]].map(([x, y, z]) => ({ x, y, z, p: 9, day: 0 })),
    update(dt: number) { if (!api.running) return; const d = dt * api.rate; tau += d; clock += dt; if (tau > total * 64) tau -= total * 64; const w = (d * LINE) / OFF; for (const o of wheels) o.rotation.y += w; place(); },
    /** segundos hasta que la silla llegue a la línea de embarque o al punto de salida */ toLoad: (i: number) => til(i, tLoad), toLeave: (i: number) => til(i, tLeave),
    save: () => ({ tau, clock, running: api.running }), restore(s?: { tau: number; clock: number; running: boolean }) { api.rate = 1; if (!s) return; tau = s.tau; clock = s.clock; api.running = s.running; place(); },
    /** Plaza `k` (0 a la izquierda de quien va sentado): punto del asiento y rumbo. */
    seat(i: number, k: number) { const c = chairs[i], s = Math.sin(c.yaw), q = -Math.cos(c.yaw), a = (k - 1.5) * SEAT, w = swing(i) * DROP; return { x: c.x - q * a + s * (w - 0.02), y: c.y - DROP, z: c.z + s * a + q * (w - 0.02), h: c.yaw, bar: c.bar }; },
  };
  return api;
}

/** Estación: bancada con columna, carenado sobre la polea, caseta del operador, pasillos de la cola y señales. */
function station(st: number, b: Builder, g: Builder, solids: Aabb[]) {
  const c = st ? CHAIR.bot : CHAIR.top, p = st ? CHAIR_BOT : CHAIR_TOP, y0 = padY(p, c.x), k = st ? -1 : 1, Z = (z: number) => c.z - k * z, sol = (x0: number, z0: number, x1: number, z1: number, y1: number) => solids.push({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1), y0: y0 - 2, y1: y0 + y1 });
  // z local: 0 en el eje de la polea, positivo hacia la línea
  const at = (x = 0, y = 0, z = 0, r = 0) => { b.at(c.x + x, y0 + y, Z(z), r); g.at(c.x + x, y0 + y, Z(z), r); }, yaw = (st ? 0 : Math.PI) + 0.054;
  at(0, 0, 0, yaw); // +z local = hacia la línea
  b.tube([0, -1.5, 0], [0, 0.5, 0], 1.05, M.concrete, 0x8c8984, 18); b.tube([0, 0.4, 0], [0, RAIL - 0.25, 0], 0.46, M.metal, GREY, 20, 0.38); b.tube([0, RAIL + 0.2, 0], [0, RAIL + 0.6, 0], 0.3, M.metal, GREY, 14);
  b.tube([0, -1.5, 6.6], [0, 0.35, 6.6], 0.8, M.concrete, 0x8c8984, 16); b.tube([0, 0.3, 6.6], [0, RAIL + 0.5, 6.6], 0.30, M.metal, GREY, 16, 0.24); sol(c.x - 0.5, c.z - 0.5, c.x + 0.5, c.z + 0.5, 6); sol(c.x - 0.35, Z(6.25), c.x + 0.35, Z(6.95), 6);
  // carriles de las pinzas, bajo el carenado
  const track: P3[] = []; for (let z = 8.2; z > 0; z -= 1.2) track.push([OFF, RAIL + 0.2, z]); for (let i = 0; i <= 16; i++) { const a = (i / 16) * Math.PI; track.push([Math.cos(a) * OFF, RAIL + 0.2, -Math.sin(a) * OFF]); } for (let z = 0.6; z < 8.4; z += 1.2) track.push([-OFF, RAIL + 0.2, z]); b.pipe(track, 0.07, M.metal, 0x5d646b, 6);
  for (const s of [-1, 1]) { for (let z = 0.2; z < 8; z += 0.5) b.tube([s * OFF - 0.06, RAIL + 0.46, z], [s * OFF + 0.06, RAIL + 0.46, z], 0.18, M.rubber, 0x191b1d, 10); for (const z of [0.2, 3.4, 6.6]) { b.rbox(Math.min(0, s * (OFF + 0.3)), RAIL + 0.62, z - 0.12, Math.max(0, s * (OFF + 0.3)), RAIL + 0.84, z + 0.12, 0.03, M.metal, STEEL); b.tube([s * OFF, RAIL + 0.2, z], [s * OFF, RAIL + 0.7, z], 0.045, M.metal, STEEL, 6); } }
  // carenado: cáscara gris con faldón oscuro, abierta por debajo
  const W = OFF + 1.05, sec = (w: number, h: number, z: number) => ({ z, y: RAIL + 0.95, w, u: h, d: 0.28, r: 0.5 }); b.loft([sec(W * 0.62, 0.35, -W - 0.25), sec(W * 0.86, 0.68, -W + 0.35), sec(W, 0.92, -W + 1.5), sec(W, 1.0, 1), sec(W, 1.0, 6.2), sec(W * 0.985, 0.90, 8.2), sec(W * 0.95, 0.72, 8.9)], M.gloss, 0xc9ccce, 28);
  b.loft([-W + 0.6, 1, 8.5].map((z, i) => ({ z, y: RAIL + 0.78, w: W * (i ? 1.005 : 0.93), u: 0.1, d: 0.22, r: 0.4 })), M.paint, 0x2b3036, 24); b.box(-W + 0.5, RAIL + 1.96, -1.5, W - 0.5, RAIL + 1.99, 6, M.metal, 0x8d9299);
  b.drift(-W + 0.35, -W + 1.4, W - 0.35, 7.6, () => RAIL + 1.84, 0.24, 8, 12, 0.1);
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) b.box(s * W - 0.006, RAIL + 1.05, 0.4 + i * 0.5, s * W + 0.006, RAIL + 1.4, 0.7 + i * 0.5, M.paint, 0x2b3036);
  { const w = 1.5, h = (w * 2 * 44) / 220, z = 8.93; b.box(-w - 0.05, RAIL + 0.62, 8.6, w + 0.05, RAIL + 0.74 + h, z - 0.01, M.paint, DARK); b.quad([-w, RAIL + 0.68, z], [w, RAIL + 0.68, z], [w, RAIL + 0.68 + h, z], [-w, RAIL + 0.68 + h, z], M.sign, 0xffffff, SIGN.chair); }
  for (const s of [-1, 1]) b.box(s * 1.3 - 0.08, RAIL + 0.56, 1, s * 1.3 + 0.08, RAIL + 0.62, 5, M.light, 0xffe6c0);
  // caseta del operador: junto al embarque (abajo) o a la salida (arriba)
  const hx = st ? -7.6 : 6.6, hz = st ? 11.4 : 2.2; at(hx, 0, hz); hut(b, g, st); sol(c.x + hx - 1.35, Z(hz) - 1.15, c.x + hx + 1.35, Z(hz) + 1.15, 3);
  const post = (x: number, z: number, h = 1.05, col = 0x1d5fae) => { b.tube([x, -0.5, z], [x, h, z], 0.03, M.metal, col, 8); b.tube([x, h, z], [x, h + 0.04, z], 0.045, M.paint, DARK, 8); }, rope = (a: [number, number], d: [number, number], h = 0.98) => { const q = (t: number): P3 => [lerp(a[0], d[0], t), h - 0.12 * 4 * t * (1 - t), lerp(a[1], d[1], t)]; for (let i = 0; i < 6; i++) b.tube(q(i / 6), q((i + 1) / 6), 0.018, M.fabric, 0x1d5fae, 5, 0.018, false); };
  const board = (x: number, z: number, r: number, uv: [number, number, number, number], w: number, h: number) => { b.at(c.x + x, y0, Z(z), r); for (const s of [-1, 1]) b.tube([s * (w / 2 - 0.1), -0.5, 0], [s * (w / 2 - 0.1), 1.5 + h, 0], 0.03, M.metal, 0x565c63, 8); b.box(-w / 2 - 0.03, 1.42, -0.06, w / 2 + 0.03, 1.48 + h + 0.03, -0.03, M.paint, DARK); b.quad([w / 2, 1.45, -0.064], [-w / 2, 1.45, -0.064], [-w / 2, 1.45 + h, -0.064], [w / 2, 1.45 + h, -0.064], M.sign, 0xffffff, uv); };
  b.at(c.x, y0, c.z); // ejes del mundo para la cola
  if (st) {
    const gx = GATE.x - c.x, gz = GATE.z - c.z, x0 = gx - 8.6; for (const s of [-1, 1]) { const z = gz + s * 1.75; let last: [number, number] | null = null; for (let x = gx + 0.1; x >= x0; x -= 2.15) { const q: [number, number] = [x, z + (x < x0 + 1 ? s * 0.5 : 0)]; post(q[0], q[1]); if (last) { rope(last, q); rope(last, q, 0.6); } last = q; } }
    // puertas: dos postes con brazo entre plaza y plaza
    for (let i = 0; i < 5; i++) { const z = gz + (i - 2) * 0.66; b.tube([gx, -0.5, z], [gx, 0.95, z], 0.045, M.metal, 0x565c63, 10); b.rbox(gx - 0.07, 0.72, z - 0.05, gx + 0.07, 0.98, z + 0.05, 0.02, M.paint, 0x24282d); b.box(gx - 0.072, 0.86, z - 0.02, gx - 0.068, 0.92, z + 0.02, M.light, 0x49d07a); }
    { const X = LOAD.x - c.x, z = LOAD.z - c.z; b.quad([X - 1.3, 0.04, z + 0.62], [X + 1.3, 0.04, z + 0.62], [X + 1.3, 0.04, z + 0.46], [X - 1.3, 0.04, z + 0.46], M.paint, 0xb3150f); } // línea de embarque
    board(gx - 0.3, gz - 2.7, Math.PI / 2, SIGN.wait, 1.3, 0.25); board(-9.5, 7.6, Math.PI / 2, SIGN.chair, 2.2, 0.44);
  } else {
    // arriba: red de seguridad tras la polea y flechas de salida
    for (let x = -4; x <= 4; x += 2) b.tube([x, -0.5, 7.2], [x, 1.5, 7.2], 0.04, M.metal, 0xc8641a, 8); for (let h = 0.2; h < 1.45; h += 0.2) b.tube([-4, h, 7.2], [4, h, 7.2], 0.008, M.fabric, 0xc8641a, 4, 0.008, false); for (let x = -4; x < 4; x += 0.2) b.tube([x, 0.2, 7.2], [x, 1.4, 7.2], 0.006, M.fabric, 0xc8641a, 4, 0.006, false); sol(c.x - 4, c.z + 7.1, c.x + 4, c.z + 7.3, 1.5);
  }
  b.at(); g.at();
}
/** Caseta de madera con ventanas a la línea, mesa, pantalla y chimenea de la estufa. */
function hut(b: Builder, g: Builder, st: number) {
  const X = 1.3, Z = 1.1, H = 2.35, W = 0x6b4630, wall = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number) => b.box(x0, y0, z0, x1, y1, z1, M.boards, W);
  b.box(-X - 0.1, -1.4, -Z - 0.1, X + 0.1, 0.12, Z + 0.1, M.concrete, 0x77767a); const s = st ? 1 : -1; // la ventana grande mira a la línea
  for (const z of [-Z, Z - 0.08]) { wall(-X, z, X, z + 0.08, 0.12, 0.95); wall(-X, z, X, z + 0.08, 2.0, H); wall(-X, z, -X + 0.3, z + 0.08, 0.95, 2.0); wall(X - 0.3, z, X, z + 0.08, 0.95, 2.0); g.quad([-X, 0.95, z + 0.05], [X, 0.95, z + 0.05], [X, 2, z + 0.05], [-X, 2, z + 0.05], M.glass, 0xffffff); g.quad([X, 0.95, z + 0.03], [-X, 0.95, z + 0.03], [-X, 2, z + 0.03], [X, 2, z + 0.03], M.glass, 0xffffff); b.box(-X + 0.28, 0.92, z - 0.03, X - 0.28, 0.97, z + 0.11, M.paint, DARK); }
  const a = s * (X - 0.04), q = -s * (X - 0.04); wall(a - 0.04, -Z, a + 0.04, Z, 0.12, 0.95); wall(a - 0.04, -Z, a + 0.04, Z, 2.0, H); g.quad([a, 0.95, Z], [a, 0.95, -Z], [a, 2, -Z], [a, 2, Z], M.glass, 0xffffff); g.quad([a - 0.01, 0.95, -Z], [a - 0.01, 0.95, Z], [a - 0.01, 2, Z], [a - 0.01, 2, -Z], M.glass, 0xffffff);
  wall(q - 0.04, -Z, q + 0.04, -0.35, 0.12, H); wall(q - 0.04, 0.5, q + 0.04, Z, 0.12, H); wall(q - 0.04, -0.35, q + 0.04, 0.5, 2.05, H); b.box(q - 0.03, 0.12, -0.35, q + 0.03, 2.05, 0.5, M.paint, 0x4b5158); b.tube([q - s * 0.05, 1.05, -0.24], [q - s * 0.05, 1.05, -0.12], 0.02, M.metal, GREY, 8);
  b.box(Math.min(a, a - s * 0.5), 0.86, -Z + 0.1, Math.max(a, a - s * 0.5), 0.91, Z - 0.1, M.planks, 0x8a6844); b.box(a - s * 0.3 - 0.02, 0.91, -0.5, a - s * 0.3 + 0.02, 1.25, 0.1, M.paint, DARK); b.tube([a - s * 0.3, 0.91, 0.55], [a - s * 0.3, 0.97, 0.55], 0.05, M.paint, YEL, 12); b.tube([a - s * 0.3, 0.97, 0.55], [a - s * 0.3, 1.0, 0.55], 0.035, M.paint, 0xb0261a, 12);
  b.box(-X - 0.35, H, -Z - 0.35, X + 0.35, H + 0.12, Z + 0.35, M.planks, 0x5b3d2a); b.drift(-X - 0.34, -Z - 0.34, X + 0.34, Z + 0.34, () => H + 0.12, 0.3, 7, 7, 0.08); b.tube([-s * 0.7, H, -0.6], [-s * 0.7, H + 1.0, -0.6], 0.07, M.metal, 0x34383d, 10); b.box(-0.3, H - 0.05, -0.06, 0.3, H - 0.02, 0.06, M.light, 0xffd9a8);
}

/** Silla de cuatro plazas: pinza, percha curva, bastidor, cojines y barra con reposapiés que gira sobre el respaldo. */
function chairGeometry() {
  const b = new Builder(), r = new Builder(), y = -DROP, w = SEAT * 2, F = 0x2b3036;
  b.rbox(-0.14, -0.13, -0.26, 0.14, 0.13, 0.26, 0.04, M.metal, GREY); b.tube([-0.2, 0.1, 0], [0.2, 0.1, 0], 0.07, M.rubber, DARK, 10);
  b.pipe([[0, -0.1, 0], [0, -1.6, 0], [0, -2.5, 0.10], [0, -3.1, 0.34], [0, y + 1.0, 0.52]], 0.055, M.metal, GREY, 10); b.tube([-w - 0.12, y + 0.95, 0.52], [w + 0.12, y + 0.95, 0.52], 0.045, M.metal, GREY, 10);
  for (const s of [-1, 1]) { b.tube([0, y + 1.75, 0.40], [s * (w - 0.15), y + 0.97, 0.52], 0.032, M.metal, GREY, 8); b.pipe([[s * (w + 0.1), y + 0.95, 0.52], [s * (w + 0.1), y + 0.05, 0.42], [s * (w + 0.1), y - 0.08, 0.34], [s * (w + 0.1), y - 0.09, -0.14]], 0.036, M.metal, GREY, 8); }
  b.tube([-w - 0.1, y - 0.11, 0.3], [w + 0.1, y - 0.11, 0.3], 0.032, M.metal, GREY, 8); b.tube([-w - 0.1, y - 0.11, -0.08], [w + 0.1, y - 0.11, -0.08], 0.032, M.metal, GREY, 8);
  for (let i = 0; i < 4; i++) { const x = (i - 1.5) * SEAT; b.rbox(x - 0.27, y - 0.08, -0.18, x + 0.27, y + 0.0, 0.36, 0.03, M.rubber, F);
    for (const [z0, z1, m, c] of [[0.38, 0.45, M.rubber, F], [0.455, 0.475, M.gloss, 0x8e1a12]] as const) { const X0 = x - 0.27, X1 = x + 0.27, lo = y + 0.1, hi = y + 0.68, t = 0.08; b.quad([X1, lo, z0], [X0, lo, z0], [X0, hi, z0 + t], [X1, hi, z0 + t], m, c); b.quad([X0, lo, z1], [X1, lo, z1], [X1, hi, z1 + t], [X0, hi, z1 + t], m, c); b.quad([X0, hi, z0 + t], [X0, hi, z1 + t], [X1, hi, z1 + t], [X1, hi, z0 + t], m, c); for (const s of [X0, X1]) b.quad([s, lo, z0], [s, lo, z1], [s, hi, z1 + t], [s, hi, z0 + t], m, c); } }
  // barra, respecto a su eje en el respaldo; bajada queda delante del cuerpo
  const pv: P3 = [0, y + 0.72, 0.50], f = -0.94, d = -0.42; for (const s of [-1, 1]) { const x = s * (w + 0.03); r.pipe([[x, 0, 0], [x, -0.10, -0.45], [x, d, f]], 0.026, M.metal, YEL, 8); r.tube([x - s * 0.06, 0, 0], [x + s * 0.08, 0, 0], 0.05, M.metal, GREY, 10); }
  r.tube([-w - 0.03, d, f], [w + 0.03, d, f], 0.03, M.rubber, DARK, 10); for (const x of [-SEAT, SEAT]) { r.pipe([[x, d, f], [x, d - 0.35, f - 0.04], [x, -1.20, f + 0.10]], 0.022, M.metal, YEL, 7); r.tube([x - 0.52, -1.20, f + 0.10], [x + 0.52, -1.20, f + 0.10], 0.024, M.rubber, DARK, 8); }
  return { body: b.geometry(), bar: r.geometry(), pivot: pv };
}
