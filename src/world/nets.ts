/**
 * Redes de seguridad y colchonetas. La malla no se simula hilo a hilo: quien choca la empuja, el paño cede alrededor del
 * cuerpo y los postes flexan; al soltarse vuelve con un par de oscilaciones.
 */
import * as THREE from 'three';
import { shader, SHADOWS } from '../shaders';
import { Builder, M, nearOnly } from './build';
import { pisteAt, trailAt } from './layout';
import { CUT, runsNear } from './runs';
import type { HeightField } from './terrain';

/** tramo entre dos postes; la normal es horizontal */
export interface Barrier { ax: number; az: number; bx: number; bz: number; nx: number; nz: number; len: number }
const SPAN = 2.5, TOP = 1.86, COLS = 6, ROWS = 6, DENTS = 6;
/** tramos: lado exterior de las curvas y separación con la variante. z inicial, z final, lado, trazado */
const RUNS: [number, number, 1 | -1, 'piste' | 'trail'][] = [
  [-252, -346, 1, 'piste'], [-612, -742, -1, 'piste'], [-1006, -1084, 1, 'piste'], [-566, -640, 1, 'trail'], [-846, -884, 1, 'piste'],
];
interface Dent { key: unknown; x: number; z: number; dx: number; dz: number; amp: number; vel: number; to: number; live: boolean }

function routes(): [number, number][][] {
  const out: [number, number][][] = [];
  for (const [z0, z1, s, k] of RUNS) { const at = k === 'piste' ? pisteAt : trailAt, p: [number, number][] = []; for (let z = z0; z >= z1; z -= 2) { const [c, h] = at(z); p.push([c + s * (h + 0.7), z]); } out.push(p); }
  // cuña donde la variante se separa de la azul
  let z = -372; while (z > -470 && trailAt(z)[0] - trailAt(z)[1] - pisteAt(z)[0] - pisteAt(z)[1] < 3.4) z -= 1;
  const v: [number, number][] = [], w: [number, number][] = []; for (let q = z; q > z - 24; q -= 2) { v.push([pisteAt(q)[0] + pisteAt(q)[1] + 0.9, q]); w.push([trailAt(q)[0] - trailAt(q)[1] - 0.7, q]); }
  out.push([...v.reverse(), [(v.at(-1)![0] + w[0][0]) / 2, z + 1.2], ...w]);
  // pistas talladas: por fuera de las curvas cerradas, dejando libres los cruces
  for (const [k, r] of CUT.entries()) {
    const P = r.path, K = 5; let run: [number, number][] = [], side = 0; const end = () => { if (run.length > 11) out.push(run); run = []; };
    for (let i = K; i < P.length - K; i++) {
      const a = P[i - K], b = P[i], c = P[i + K], t = Math.atan2(c.x - b.x, b.z - c.z) - Math.atan2(b.x - a.x, a.z - b.z), R = (c.s - a.s) / 2 / Math.max(1e-4, Math.abs(t)), e = t > 0 ? -1 : 1;
      if (R > (r.level === 'negra' ? 130 : r.level === 'roja' ? 120 : r.level === 'azul' ? 85 : 34) || r.level === 'park') { end(); continue; } if (e !== side) end(); side = e;
      const L = Math.hypot(c.x - a.x, c.z - a.z), x = b.x - ((c.z - a.z) / L) * e * (b.h + 0.8), z = b.z + ((c.x - a.x) / L) * e * (b.h + 0.8), [p, ph] = pisteAt(z), [q, qh] = trailAt(z);
      if (Math.abs(x - p) < ph + 5 || (z < -366 && z > -930 && Math.abs(x - q) < qh + 5) || runsNear(x, z).some((h) => h.run !== k && h.d < h.h + 5)) { end(); continue; } run.push([x, z]);
    } end();
  }
  return out;
}
/** reparte postes a distancia constante */
function even(p: [number, number][]) {
  const L = [0]; for (let i = 1; i < p.length; i++) L.push(L[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  const n = Math.max(1, Math.round(L.at(-1)! / SPAN)), o: [number, number][] = []; let j = 1;
  for (let i = 0; i <= n; i++) { const s = (i / n) * L.at(-1)!; while (j < p.length - 1 && L[j] < s) j++; const t = Math.min(1, (s - L[j - 1]) / (L[j] - L[j - 1])); o.push([p[j - 1][0] + (p[j][0] - p[j - 1][0]) * t, p[j - 1][1] + (p[j][1] - p[j - 1][1]) * t]); }
  return o;
}

const BEND = /* glsl */ `uniform vec4 uDent[${DENTS}]; uniform vec2 uPush[${DENTS}]; uniform float uTime;
  vec2 bend(vec2 p, float h){ vec2 o = vec2(0.0); for (int i = 0; i < ${DENTS}; i++) { vec2 d = p - uDent[i].xy; o += uPush[i] * uDent[i].z * exp(-dot(d, d) / (2.0 * uDent[i].w * uDent[i].w)); } return o * h; }`;

export class Nets {
  readonly group = new THREE.Group(); readonly list: Barrier[] = []; readonly runs: [number, number][][];
  private grid = new Map<number, Barrier[]>(); private dents: Dent[] = []; private u = { uDent: { value: [...Array(DENTS)].map(() => new THREE.Vector4(0, 0, 0, 1)) }, uPush: { value: [...Array(DENTS)].map(() => new THREE.Vector2()) } };
  constructor(f: HeightField) {
    this.runs = routes().map(even);
    const net = shader({ uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertex: BEND + /* glsl */ `attribute vec3 aN; attribute vec3 aU; varying vec3 vW, vN, vU;
        void main(){ vU = aU; vec3 p = position; float h = smoothstep(0.0, 1.1, aU.y); p.xz += bend(p.xz, 0.86 + 0.14 * smoothstep(0.0, 0.5, aU.y));
          p.xz += aN.xz * aU.z * (0.035 + 0.030 * sin(uTime * 2.1 + p.x * 0.9 + p.z * 0.7) * h); p.y -= aU.z * 0.045 * h;
          vW = p; vN = aN; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
      fragment: SHADOWS + /* glsl */ `varying vec3 vW, vN, vU;
        float thread(vec2 q, float w){ vec2 f = abs(fract(q) - 0.5), a = fwidth(q); vec2 l = 1.0 - smoothstep(vec2(w) - a * 0.5, vec2(w) + a * 0.5, 0.5 - f); float near = max(l.x, l.y), avg = 1.0 - (1.0 - 2.0 * w) * (1.0 - 2.0 * w); return mix(near, avg, smoothstep(0.35, 0.9, max(a.x, a.y))); }
        void main(){ float y = vU.y; vec2 q = vU.xy / 0.050; float a = thread(q, 0.115);
          float ay = fwidth(y), hem = max(1.0 - smoothstep(0.022, 0.022 + ay, abs(y - ${(TOP - 0.02).toFixed(2)})), 1.0 - smoothstep(0.018, 0.018 + ay, abs(y - 0.10)));
          float mid = 1.0 - smoothstep(0.007, 0.007 + ay, abs(y - 0.95)); a = max(a, max(hem, mid)); if (a < 0.02) discard;
          vec3 N = normalize(vN); vec3 V = normalize(cameraPosition - vW); if (dot(N, V) < 0.0) N = -N;
          float weave = 0.88 + 0.12 * sin(vU.x * 900.0) * (1.0 - smoothstep(0.3, 1.5, fwidth(vU.x) * 900.0)); vec3 alb = mix(vec3(0.80, 0.115, 0.010), vec3(0.62, 0.075, 0.008), max(hem, mid)) * weave;
          float d = dot(N, uSunDir), sh = treeShadow(vW, 0.004); float lit = max(d, 0.0) * 0.75 + 0.35 * max(-d, 0.0) + 0.16;
          vec3 c = alb * (uSunCol * lit * sh + mix(uBounce, uSkyCol * 0.9, 0.5)); gl_FragColor = vec4(grade(applyFog(c, vW)), a); }` });
    const post = shader({ uniforms: this.u,
      vertex: BEND + /* glsl */ `attribute vec3 aN; attribute vec2 aP; varying vec3 vW, vN; varying vec2 vP; void main(){ vP = aP; vec3 p = position; float h = clamp(aP.x / ${TOP.toFixed(2)}, 0.0, 1.1); p.xz += bend(p.xz, 0.9 * h * (1.6 - 0.6 * h)); vW = p; vN = aN; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
      fragment: SHADOWS + /* glsl */ `varying vec3 vW, vN; varying vec2 vP;
        void main(){ vec3 N = normalize(vN), a = vP.y > 1.5 ? vec3(0.55) : vP.y > 0.5 ? vec3(0.03) : vec3(0.66, 0.60, 0.02); if (vP.y < 0.5) { if (vP.x > 1.66 && vP.x < 1.76) a = vec3(0.72); if (vP.x < 0.10) a = vec3(0.10); }
          vec3 V = normalize(cameraPosition - vW), H = normalize(V + uSunDir); float sh = treeShadow(vW, 0.003), s = pow(max(dot(N, H), 0.0), 60.0) * 0.5;
          vec3 c = a * (uSunCol * max(dot(N, uSunDir), 0.0) * sh + mix(uBounce, uSkyCol * 0.85, N.y * 0.5 + 0.5)) + uSunCol * s * sh * 0.25; gl_FragColor = vec4(grade(applyFog(c, vW)), 1.0); }` });
    for (const r of this.runs) this.build(f, r, net, post);
  }
  private build(f: HeightField, r: [number, number][], net: THREE.Material, post: THREE.Material) {
    const P: number[] = [], N: number[] = [], U: number[] = [], I: number[] = [], p2: number[] = [], n2: number[] = [], a2: number[] = [], i2: number[] = []; let s = 0;
    /** barra con el eje a→b; `h0,h1` alturas para la flexión */
    const bar = (a: number[], b: number[], rad: number, h0: number, h1: number, kind: number, seg = 7) => {
      const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), x = new THREE.Vector3(1, 0, 0).cross(d).normalize(), y = d.clone().normalize().cross(x), i0 = p2.length / 3, R = 4;
      for (let j = 0; j <= R; j++) for (let k = 0; k < seg; k++) { const t = (k / seg) * 6.2832, n = x.clone().multiplyScalar(Math.cos(t)).addScaledVector(y, Math.sin(t)), q = A.clone().addScaledVector(d, j / R).addScaledVector(n, rad); p2.push(q.x, q.y, q.z); n2.push(n.x, n.y, n.z); a2.push(h0 + (h1 - h0) * (j / R), kind); }
      for (let j = 0; j < R; j++) for (let k = 0; k < seg; k++) { const q = i0 + j * seg + k, w = i0 + j * seg + ((k + 1) % seg); i2.push(q, w, q + seg, w, w + seg, q + seg); }
      const c = p2.length / 3; p2.push(...b); n2.push(0, 1, 0); a2.push(h1, kind); for (let k = 0; k < seg; k++) i2.push(c, i0 + R * seg + k, i0 + R * seg + ((k + 1) % seg));
    };
    for (let i = 0; i < r.length; i++) {
      const [x, z] = r[i], y = f.height(x, z), e = Math.sin(i * 7.3) * 0.03; bar([x, y - 0.3, z], [x + e, y + 2.02, z + e * 0.6], 0.017, -0.3, 2.02, 0);
      bar([x, y + TOP - 0.05, z], [x, y + TOP + 0.01, z], 0.027, TOP, TOP, 1); bar([x, y + 0.07, z], [x, y + 0.13, z], 0.027, 0.1, 0.1, 1); // ganchos que sujetan el paño
      if (i === 0 || i === r.length - 1) { // tensor del extremo, clavado a la nieve
        const [qx, qz] = r[i ? i - 1 : 1], l = Math.hypot(x - qx, z - qz), ex = x + ((x - qx) / l) * 1.7, ez = z + ((z - qz) / l) * 1.7, ey = f.height(ex, ez); bar([ex, ey + 0.10, ez], [x, y + TOP, z], 0.006, 0, TOP, 2, 5); bar([ex, ey - 0.3, ez], [ex, ey + 0.16, ez], 0.02, 0, 0, 1); bar([(ex + x) / 2, (ey + y + TOP) / 2, (ez + z) / 2 - 0.03], [(ex + x) / 2, (ey + y + TOP) / 2 + 0.16, (ez + z) / 2 + 0.03], 0.017, 0.9, 0.9, 1);
      }
      if (i === r.length - 1) break;
      const [bx, bz] = r[i + 1], len = Math.hypot(bx - x, bz - z), nx = (bz - z) / len, nz = -(bx - x) / len, b: Barrier = { ax: x, az: z, bx, bz, nx, nz, len }; this.list.push(b);
      for (let u = Math.floor((Math.min(x, bx) - 2.5) / 8); u <= Math.floor((Math.max(x, bx) + 2.5) / 8); u++) for (let v = Math.floor((Math.min(z, bz) - 2.5) / 8); v <= Math.floor((Math.max(z, bz) + 2.5) / 8); v++) { const k = u * 65536 + v; (this.grid.get(k) ?? this.grid.set(k, []).get(k)!).push(b); }
      const i0 = P.length / 3; for (let c = 0; c <= COLS; c++) for (let w = 0; w <= ROWS; w++) { const t = c / COLS, v = 0.08 + (w / ROWS) * (TOP - 0.08), px = x + (bx - x) * t, pz = z + (bz - z) * t; P.push(px, f.height(px, pz) + v, pz); N.push(nx, 0, nz); U.push(s + len * t, v, 4 * t * (1 - t)); }
      for (let c = 0; c < COLS; c++) for (let w = 0; w < ROWS; w++) { const q = i0 + c * (ROWS + 1) + w; I.push(q, q + ROWS + 1, q + 1, q + 1, q + ROWS + 1, q + ROWS + 2); } s += len;
    }
    const geo = (p: number[], at: [string, number[], number][], ix: number[]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); for (const [k, a, n] of at) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); g.setIndex(ix); g.computeBoundingSphere(); g.boundingSphere!.radius += 1.5; return g; };
    const m = new THREE.Mesh(geo(P, [['aN', N, 3], ['aU', U, 3]], I), net); m.renderOrder = 42; this.group.add(new THREE.Mesh(geo(p2, [['aN', n2, 3], ['aP', a2, 2]], i2), post), m);
  }
  near(x: number, z: number) { return this.grid.get(Math.floor(x / 8) * 65536 + Math.floor(z / 8)); }
  /** alguien empuja la red: dónde, hacia dónde y cuánto */
  press(key: unknown, x: number, z: number, dx: number, dz: number, amp: number) {
    let d = this.dents.find((q) => q.key === key && Math.hypot(q.x - x, q.z - z) < 3); if (!d) { d = { key, x, z, dx, dz, amp: 0, vel: 0, to: 0, live: true }; this.dents.push(d); if (this.dents.length > DENTS) this.dents.splice(0, 1); }
    d.x = x; d.z = z; d.dx = dx; d.dz = dz; d.to = amp; d.live = true;
  }
  update(dt: number) {
    for (const d of this.dents) { if (d.live) { d.vel = (d.to - d.amp) / Math.max(dt, 1e-3) * 0.3; d.amp = d.to; d.live = false; } else { const n = 3, h = Math.min(dt, 0.1) / n; for (let i = 0; i < n; i++) { d.vel += (-95 * d.amp - 4.2 * d.vel) * h; d.amp += d.vel * h; } } }
    this.dents = this.dents.filter((d) => Math.abs(d.amp) + Math.abs(d.vel) * 0.05 > 0.004);
    for (let i = 0; i < DENTS; i++) { const d = this.dents[i]; this.u.uDent.value[i].set(d?.x ?? 0, d?.z ?? 0, d?.amp ?? 0, 1.25); this.u.uPush.value[i].set(d?.dx ?? 0, d?.dz ?? 0); }
  }
  get moving() { return this.dents.length; }
  /** A pie o en moto: la red cede un palmo y para. Devuelve la velocidad perdida. */
  block(key: unknown, p: { x: number; z: number }, r: number, v: { x: number; z: number }) {
    let hit = 0; for (const b of this.near(p.x, p.z) ?? []) {
      const rx = p.x - b.ax, rz = p.z - b.az, t = (rx * (b.bx - b.ax) + rz * (b.bz - b.az)) / b.len; if (t < 0 || t > b.len) continue; const d = rx * b.nx + rz * b.nz, vn = v.x * b.nx + v.z * b.nz, side = d - vn * 0.05 >= 0 ? 1 : -1, x = d * side; if (x >= r || x < -1.4) continue;
      const give = Math.min(0.34, 0.06 + 0.10 * Math.hypot(v.x, v.z)); this.press(key, p.x - b.nx * x * side, p.z - b.nz * x * side, -b.nx * side, -b.nz * side, Math.min(r - x, give + 0.05)); if (x < r - give) { const k = r - give - x; p.x += b.nx * side * k; p.z += b.nz * side * k; }
      const c = vn * side; if (c < 0) { v.x -= c * b.nx * side; v.z -= c * b.nz * side; hit = Math.max(hit, -c); }
    } return hit;
  }
}

/** Colchonetas alrededor de una pilona: ocho cojines de espuma con funda, correas y hebillas. */
export const PAD_R = 1.24;
export function makePads(f: HeightField, at: { x: number; z: number }[], mat: THREE.Material) {
  // de lejos, ocho bloques por poste, juntos por tramos de pista; de cerca, cada colchoneta con costuras, cinchas y hebillas
  const group = new THREE.Group(), far = new Map<number, Builder>(), N = 8, IN = 0.92, TH = 0.30, H = 2.3;
  for (const p of at) {
    const b = new Builder(), zone = Math.round(p.z / 180), low = far.get(zone) ?? far.set(zone, new Builder()).get(zone)!;
    let y = 1e9; for (let k = 0; k < N; k++) y = Math.min(y, f.height(p.x + Math.cos(k) * IN, p.z + Math.sin(k) * IN)); y = Math.max(y, f.height(p.x, p.z) - 0.25) - 0.03; const top = f.height(p.x, p.z) + H;
    for (let k = 0; k < N; k++) {
      const a = (k / N) * Math.PI * 2, w = Math.tan(Math.PI / N) * (IN + TH * 0.45) - 0.012, col = k % 2 ? 0xc9421a : 0xd9d6cf;
      b.at(p.x + Math.cos(a) * IN, y, p.z + Math.sin(a) * IN, -a + Math.PI / 2); // +Z hacia fuera
      low.at(p.x + Math.cos(a) * IN, y, p.z + Math.sin(a) * IN, -a + Math.PI / 2); low.box(-w + 0.03, 0, 0, w - 0.03, top - y - 0.03, TH - 0.035, M.fabric, col, false, 'bn');
      b.rbox(-w, 0, 0, w, top - y, TH, 0.09, M.fabric, col); b.box(-w * 0.86, (top - y) * 0.5 - 0.012, TH - 0.004, w * 0.86, (top - y) * 0.5 + 0.012, TH + 0.004, M.rubber, 0x3a2418);
      for (const h of [0.34, 1.15, 1.96]) { b.box(-w - 0.02, h - 0.026, TH - 0.002, w + 0.02, h + 0.026, TH + 0.009, M.fabric, 0x17191c); if (k % 4 === 1) { b.rbox(-0.05, h - 0.04, TH + 0.004, 0.05, h + 0.04, TH + 0.026, 0.006, M.metal, 0xa3a8ad); b.box(0.06, h - 0.17, TH + 0.008, 0.10, h + 0.02, TH + 0.014, M.fabric, 0x17191c); } }
      for (const h of [0.10, top - y - 0.10]) for (const q of [-w * 0.72, w * 0.72]) b.tube([q, h, TH - 0.01], [q, h, TH + 0.006], 0.014, M.metal, 0x8d9297, 8);
    }
    b.at(); group.add(nearOnly(b.geometry(), mat, 45));
  }
  for (const b of far.values()) { b.at(); group.add(new THREE.Mesh(b.geometry(), mat)); }
  return group;
}
