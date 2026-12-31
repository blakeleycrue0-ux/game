/** Sotobosque: hierba seca, matas de ramillas, piedras y troncos caídos. Todo cerca de la cámara; se aparta al pasar. */
import * as THREE from 'three';
import { AREA, LIFT_BOT, liftX, PADS, pisteAt } from './layout';
import type { HeightField } from './terrain';
import type { Tree } from './forest';
import type { Rock } from './rocks';
import { noise2 } from '../core/noise';
import { clamp01, lerp, rng, smoothstep } from '../core/math';
import { G, SHADOWS, shader, SNOW, TOUCH } from '../shaders';

export interface Log { x: number; y: number; z: number; rot: number; len: number; r: number; tilt: number }
const CELL = 6, FAR = 52;

/** Troncos caídos entre los árboles, nunca en pista ni en zonas despejadas. */
export function placeLogs(f: HeightField, trees: Tree[], rocks: Rock[]): Log[] {
  const r = rng(515), out: Log[] = [];
  for (let k = 0; k < trees.length && out.length < 420; k += 1 + ((r() * 26) | 0)) {
    const t = trees[k]; if (t.kind > 6 || t.dens < 0.25) continue;
    const a = r() * 6.283, d = lerp(1.6, 2.8, r()), x = t.x + Math.cos(a) * d, z = t.z + Math.sin(a) * d, len = lerp(2.2, 5.2, r()), rot = r() * 6.283;
    if (f.edgeAt(x, z) < 6 + len / 2 || Math.abs(x) > 370 || z < AREA.z0 + 8 || z > 84 || Math.abs(x - liftX(z)) < 8 || Math.abs(x - pisteAt(z)[0]) > 150) continue;
    if (rocks.some((o) => (o.x - x) ** 2 + (o.z - z) ** 2 < (o.r + len / 2) ** 2)) continue;
    const e = len / 2, y0 = f.height(x - Math.sin(rot) * e, z - Math.cos(rot) * e), y1 = f.height(x + Math.sin(rot) * e, z + Math.cos(rot) * e), R = lerp(0.13, 0.25, r());
    out.push({ x, z, y: (y0 + y1) / 2 + R * 0.35, rot, len, r: R, tilt: Math.atan2(y0 - y1, len) });
  }
  return out;
}

interface Buf { p: number[]; n: number[]; c: number[]; f: number[]; i: number[] }
const buf = (): Buf => ({ p: [], n: [], c: [], f: [], i: [] });
const geom = (b: Buf) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3)); g.setAttribute('aC', new THREE.Float32BufferAttribute(b.c, 4)); g.setAttribute('aF', new THREE.Float32BufferAttribute(b.f, 1)); g.setIndex(b.i); return g; };
type C3 = [number, number, number];
const vert = (b: Buf, x: number, y: number, z: number, n: C3, c: C3, snow: number, flex: number) => { b.p.push(x, y, z); b.n.push(...n); b.c.push(...c, snow); b.f.push(flex); return b.p.length / 3 - 1; };
/** cinta estrecha de dos caras que se afila */
function blade(b: Buf, pts: C3[], w: number, a: number, c0: C3, c1: C3, H: number, snow = 0) {
  const sx = Math.cos(a), sz = Math.sin(a); let q: number[] = [];
  pts.forEach((p, k) => { const t = k / (pts.length - 1), ww = w * (1 - t * 0.9), c = c0.map((v, i) => lerp(v, c1[i], t)) as C3, fl = Math.min(1, Math.max(0, p[1] / H)) ** 1.4, n: C3 = [-sz * 0.6, 0.75, sx * 0.6]; const l = vert(b, p[0] - sx * ww, p[1], p[2] - sz * ww, n, c, snow * t, fl), r = vert(b, p[0] + sx * ww, p[1], p[2] + sz * ww, n, c, snow * t, fl); if (k) b.i.push(q[0], q[1], l, q[1], r, l); q = [l, r]; });
}
function stem(b: Buf, p: C3, d: C3, len: number, w: number, r: () => number, depth: number, H: number, col: C3, lodMul: number) {
  const pts: C3[] = [p]; let q = p, v = d; const seg = depth ? 2 : 3;
  for (let k = 0; k < seg; k++) { v = [v[0] + (r() - 0.5) * 0.45, v[1] + (r() - 0.35) * 0.25, v[2] + (r() - 0.5) * 0.45]; const l = Math.hypot(...v), s = len / seg / l; q = [q[0] + v[0] * s, q[1] + v[1] * s, q[2] + v[2] * s]; pts.push(q); }
  const a = r() * 6.28; blade(b, pts, w, a, col, col.map((x) => x * 1.35) as C3, H, 0.55); if (depth < 2) blade(b, pts, w, a + 1.57, col, col.map((x) => x * 1.35) as C3, H, 0.55);
  if (depth < 2) for (let k = 0; k < (depth ? 2 : 3) * lodMul; k++) { const i = 1 + ((r() * (pts.length - 1)) | 0), o = pts[i], g = r() * 6.283; stem(b, o, [d[0] * 0.5 + Math.cos(g) * 0.75, 0.55 + r() * 0.5, d[2] * 0.5 + Math.sin(g) * 0.75], len * lerp(0.35, 0.6, r()), w * 0.55, r, depth + 1, H, col, lodMul); }
}
/** montoncito de nieve al pie: ancla la planta al suelo */
function heap(b: Buf, R: number, h: number, r: () => number) {
  const n = 14, w: C3 = [0.9, 0.92, 0.96], top = vert(b, 0, h, 0, [0, 1, 0], w, 1, 0); let prev: number[] = []; const j = r() * 6;
  for (let k = 1; k <= 4; k++) { const t = k / 4, row: number[] = []; for (let s = 0; s < n; s++) { const a = (s / n) * 6.283, rr = R * t * (1 + 0.18 * Math.sin(a * 2 + j)); row.push(vert(b, Math.sin(a) * rr, h * (0.5 + 0.5 * Math.cos(t * 3.0)) - (k === 4 ? 0.2 : 0.02), Math.cos(a) * rr, [Math.sin(a) * Math.sin(t * 3.0) * 0.4, 1, Math.cos(a) * Math.sin(t * 3.0) * 0.4], w, 1, 0)); } for (let s = 0; s < n; s++) { const q = (s + 1) % n; if (k === 1) b.i.push(top, row[s], row[q]); else b.i.push(prev[s], row[s], prev[q], prev[q], row[s], row[q]); } prev = row; }
}
function stone(b: Buf, x: number, z: number, R: number, seed: number) { // piedra angulosa con nieve en la coronación
  const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position, v = new THREE.Vector3(), k = b.p.length / 3; const q = (d: THREE.Vector3) => 1 + noise2(d.x * 1.6 + seed, d.y * 1.6 + d.z * 1.3) * 0.36 + noise2(d.x * 4 + d.z * 3, d.y * 4 + seed) * 0.09, e = new THREE.Vector3(), f = new THREE.Vector3(), pts: THREE.Vector3[] = [];
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); v.multiplyScalar(q(v)); pts.push(new THREE.Vector3(x + v.x * R, v.y * R * 0.66 + R * 0.16, z + v.z * R * 0.85)); }
  for (let i = 0; i < pts.length; i += 3) { const n = e.subVectors(pts[i + 1], pts[i]).cross(f.subVectors(pts[i + 2], pts[i])).normalize().clone(); for (let j = 0; j < 3; j++) { const o = pts[i + j], s = 0.17 + 0.05 * Math.sin(seed * 3); vert(b, o.x, o.y, o.z, [n.x, n.y, n.z], [s, s * 0.97, s * 0.94], 0, 0); b.i.push(k + i + j); } }
}

const VERT = TOUCH + /* glsl */ `
attribute vec4 iP, iQ, aC; attribute float aF; uniform float uTime; varying vec3 vW, vN; varying vec4 vC; varying float vK;
void main(){
  float dist = distance(cameraPosition, iP.xyz), grow = 1.0 - smoothstep(${(FAR * 0.72).toFixed(1)}, ${FAR.toFixed(1)}, dist), c = cos(iQ.x), s = sin(iQ.x);
  mat3 R = mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
  vec3 p = R * position * iP.w * vec3(1.0, grow, 1.0); p.y -= (1.0 - grow) * 0.3; p.y += dot(p.xz, iQ.yz);
  vec3 w = p + iP.xyz;
  float sway = aF * iP.w; w.x += sin(uTime * 1.9 + iP.x * 1.3 + position.y * 2.0) * 0.022 * sway; w.z += cos(uTime * 1.6 + iP.z * 1.1) * 0.018 * sway;
  w += touchBend(w, aF * 0.85, 1.25, uTime); w.y = max(w.y, iP.y - 0.3);
  vW = w; vN = R * normal; vC = aC; vK = iQ.w; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;
const FRAG = SHADOWS + SNOW + /* glsl */ `
varying vec3 vW, vN; varying vec4 vC; varying float vK;
void main(){
  vec3 N = normalize(vN), V = normalize(cameraPosition - vW); float dist = distance(cameraPosition, vW), sh = treeShadow(vW + uSunDir * 0.15, 0.003);
  if (vC.a > 0.98) { gl_FragColor = vec4(grade(applyFog(snowLight(N, V, vW, sh, 1.0, dist), vW)), 1.0); return; }
  float n = texture2D(uNoise, vW.xz * 0.9 + vW.y * 0.7).r, n2 = texture2D(uNoise, vW.xy * 2.3 + vW.z * 1.7).r;
  vec3 a = vC.rgb * (0.70 + 0.65 * n) * mix(vec3(0.85, 0.95, 1.05), vec3(1.15, 1.02, 0.85), vK);
  float sn = max(smoothstep(0.42, 0.66, N.y + (n - 0.5) * 0.9 - 0.18) * step(vC.a, 0.01), vC.a * smoothstep(0.50, 0.62, n2));
  a = mix(a, vec3(0.86, 0.89, 0.94), sn);
  float nl = clamp((dot(N, uSunDir) + 0.25) / 1.25, 0.0, 1.0);
  vec3 c = a * (uSunCol * nl * sh + mix(uBounce * 1.05, uSkyCol * 0.85, N.y * 0.5 + 0.5));
  gl_FragColor = vec4(grade(applyFog(c, vW)), 1.0);
}`;

interface Item { k: number; x: number; y: number; z: number; s: number; rot: number; gx: number; gz: number; h: number }
export class Under {
  /** proporción de plantas según la calidad */
  amount = 1;
  readonly group = new THREE.Group(); readonly shadowGroup = new THREE.Group();
  private sets: { geo: THREE.InstancedBufferGeometry; mesh: THREE.Mesh; p: THREE.InstancedBufferAttribute; q: THREE.InstancedBufferAttribute; n: number }[];
  private cells = new Map<number, Item[]>(); private last = new THREE.Vector3(1e9, 0, 0); private mark = new THREE.Vector3(1e9, 0, 0); private slot = 1;
  constructor(private f: HeightField, logs: Log[]) {
    const mat = shader({ vertex: VERT, fragment: FRAG, side: THREE.DoubleSide }), shapes: Buf[] = [];
    for (let v = 0; v < 2; v++) { // hierba seca que asoma
      const b = buf(), r = rng(31 + v), n = v ? 26 : 38; for (let k = 0; k < n; k++) { const a = r() * 6.283, d = Math.sqrt(r()) * 0.16, l = lerp(0.24, 0.62, r()), o = lerp(0.1, 0.62, r()) * l, x = Math.cos(a) * d, z = Math.sin(a) * d, dx = Math.cos(a + r() - 0.5), dz = Math.sin(a + r() - 0.5); blade(b, [[x, -0.12, z], [x + dx * o * 0.3, l * 0.55, z + dz * o * 0.3], [x + dx * o * 0.75, l * 0.88, z + dz * o * 0.75], [x + dx * o * 1.15, l * 0.92, z + dz * o * 1.15]], 0.0055, r() * 6.283, [0.16, 0.115, 0.055], [0.44, 0.335, 0.17], 0.62); } heap(b, 0.34, 0.06, r); shapes.push(b);
    }
    for (let v = 0; v < 2; v++) { // arbusto pelado
      const b = buf(), r = rng(57 + v), n = v ? 9 : 7; for (let k = 0; k < n; k++) { const a = (k / n) * 6.283 + r(), l = lerp(0.6, 1.15, r()); stem(b, [Math.cos(a) * 0.05, -0.1, Math.sin(a) * 0.05], [Math.cos(a) * 0.5, 0.95, Math.sin(a) * 0.5], l, 0.008, r, 0, 1.25, v ? [0.115, 0.060, 0.042] : [0.085, 0.070, 0.058], 1); } heap(b, 0.62, 0.13, r); shapes.push(b);
    }
    { const b = buf(), r = rng(91); for (const [x, z, R] of [[0, 0, 0.24], [0.42, 0.18, 0.13], [-0.30, 0.34, 0.10], [0.16, -0.42, 0.08], [-0.44, -0.12, 0.06]]) stone(b, x, z, R, r() * 40); shapes.push(b); }
    { const b = buf(), r = rng(17); for (let k = 0; k < 7; k++) { const a = r() * 6.283, d = r() * 0.5, l = lerp(0.3, 0.85, r()), x = Math.cos(a) * d, z = Math.sin(a) * d, g = r() * 6.283; blade(b, [[x, 0.012, z], [x + Math.cos(g) * l * 0.5, 0.03, z + Math.sin(g) * l * 0.5], [x + Math.cos(g + 0.2) * l, 0.015, z + Math.sin(g + 0.2) * l]], 0.011, g + 1.57, [0.10, 0.075, 0.055], [0.14, 0.105, 0.075], 9); } shapes.push(b); } // ramas y ramillas en el suelo
    this.sets = shapes.map((b, k) => { const src = geom(b), geo = new THREE.InstancedBufferGeometry(); geo.index = src.index; for (const a in src.attributes) geo.setAttribute(a, src.attributes[a]); const cap = [900, 900, 420, 420, 420, 420][k], p = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4), q = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); p.setUsage(THREE.DynamicDrawUsage); q.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('iP', p); geo.setAttribute('iQ', q); geo.instanceCount = 0; const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.renderOrder = 12; this.group.add(mesh); return { geo, mesh, p, q, n: 0 }; });
    this.makeLogs(logs);
  }

  private makeLogs(logs: Log[]) {
    const b = buf(), r = rng(3), S = 14, L = 9, bark: C3 = [0.135, 0.105, 0.085], cut: C3 = [0.36, 0.25, 0.15]; // unidad: radio 1, largo 1 en Z
    const row = (z: number, k: number) => Array.from({ length: S }, (_, s) => { const a = (s / S) * 6.283, q = 1 + noise2(s * 0.9 + 3, k * 0.8) * 0.16; return vert(b, Math.cos(a) * q, Math.sin(a) * q, z, [Math.cos(a), Math.sin(a), 0], bark, 0, 0); });
    let prev: number[] = []; for (let k = 0; k <= L; k++) { const q = row(k / L - 0.5, k); if (k) for (let s = 0; s < S; s++) { const t = (s + 1) % S; b.i.push(prev[s], prev[t], q[s], prev[t], q[t], q[s]); } prev = q; }
    for (const e of [-0.5, 0.5]) { const c = vert(b, 0, 0, e, [0, 0, e * 2], cut, 0.001, 0), ring = Array.from({ length: S }, (_, s) => vert(b, Math.cos((s / S) * 6.283), Math.sin((s / S) * 6.283), e, [0, 0, e * 2], cut, 0.02, 0)); for (let s = 0; s < S; s++) b.i.push(c, ring[s], ring[(s + 1) % S]); }
    for (let k = 0; k < 6; k++) { const a = r() * 3.14, z = r() * 0.8 - 0.4, l = 1.6 + r() * 2; blade(b, [[Math.cos(a) * 0.8, Math.sin(a) * 0.8, z], [Math.cos(a) * l, Math.sin(a) * l, z + 0.03]], 0.14, a + 1.57, bark, bark, 99); }
    { const n = 8, rows: number[][] = []; for (let k = 0; k <= n; k++) { const z = (k / n - 0.5) * 0.98, o = 0.75 + 0.3 * noise2(k * 0.7, 5); rows.push([-1.0, -0.6, 0, 0.6, 1.0].map((u) => vert(b, u * 0.95 * o, 0.32 + Math.cos(u * 1.35) * 0.98 * (k % n ? 1 : 0.86), z, [u * 0.7, 0.9, 0], [0.9, 0.92, 0.96], 1, 0))); if (k) for (let j = 0; j < 4; j++) { const A = rows[k - 1], B = rows[k]; b.i.push(A[j], B[j], A[j + 1], A[j + 1], B[j], B[j + 1]); } } }
    const geo = geom(b), mat = shader({ side: THREE.DoubleSide, vertex: 'attribute vec4 aC; varying vec3 vW, vN; varying vec4 vC; varying float vK; void main(){ vec4 w = instanceMatrix * vec4(position, 1.0); mat3 m = mat3(instanceMatrix); vW = w.xyz; vN = m * (normal / vec3(dot(m[0], m[0]), dot(m[1], m[1]), dot(m[2], m[2]))); vC = aC; vK = 0.5; gl_Position = projectionMatrix * viewMatrix * w; }', fragment: FRAG }), depth = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    const bands = new Map<number, Log[]>(); for (const l of logs) { const k = Math.floor(l.z / 180); (bands.get(k) ?? bands.set(k, []).get(k)!).push(l); }
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ');
    for (const l of bands.values()) { const m = new THREE.InstancedMesh(geo, mat, l.length), s = new THREE.InstancedMesh(geo, depth, l.length); l.forEach((o, i) => { M.compose(new THREE.Vector3(o.x, o.y, o.z), q.setFromEuler(e.set(o.tilt, o.rot, 0)), new THREE.Vector3(o.r, o.r, o.len)); m.setMatrixAt(i, M); s.setMatrixAt(i, M); }); m.computeBoundingSphere(); s.computeBoundingSphere(); m.renderOrder = 12; this.group.add(m); this.shadowGroup.add(s); }
  }

  private cell(i: number, j: number): Item[] {
    const key = (i + 2048) * 8192 + (j + 4096), had = this.cells.get(key); if (had) return had;
    const out: Item[] = [], r = rng(((i * 73856093) ^ (j * 19349663)) >>> 0), f = this.f; this.cells.set(key, out);
    for (let k = 0; k < 6; k++) {
      const x = (i + r()) * CELL, z = (j + r()) * CELL, a = r(), g = r(), rot = r() * 6.283, h = r();
      if (Math.abs(x) > 378 || z < AREA.z0 + 4 || z > 92) continue;
      const edge = f.edgeAt(x, z); if (edge < 0.9 || PADS.some((p) => Math.abs(x - p.x) < p.hx + (p === LIFT_BOT ? 16 : 3) && Math.abs(z - p.z) < p.hz + (p === LIFT_BOT ? 10 : 3))) continue;
      const pt = noise2(x * 0.075 + 9, z * 0.075), dens = 0.34 + pt * 0.9 + 0.25 * smoothstep(14, 2, edge); if (a > dens) continue;
      const kind = noise2(x * 0.05 - 40, z * 0.05) + (h - 0.5) * 0.7; const t = kind > 0.22 ? 2 + (g > 0.5 ? 1 : 0) : kind > -0.24 ? (g > 0.5 ? 1 : 0) : kind > -0.40 ? 4 : 5;
      const e = 0.35, y = f.height(x, z);
      out.push({ k: t, x, y, z, s: t < 2 ? lerp(0.7, 1.5, g * g + h * 0.2) : t < 4 ? lerp(0.55, 1.3, h) : lerp(0.6, 1.5, h * h), rot, gx: (f.height(x + e, z) - f.height(x - e, z)) / (2 * e), gz: (f.height(x, z + e) - f.height(x, z - e)) / (2 * e), h: clamp01(g) });
    }
    return out;
  }

  /** Repone lo cercano y guarda los roces de quien pasa. */
  update(cam: THREE.Vector3, who: { x: number; y: number; z: number }, speed: number, dt: number) {
    const T = G.uTouch.value, d = Math.hypot(who.x - this.mark.x, who.z - this.mark.z);
    T[0].set(who.x, who.y + 0.6, who.z, 0.55 + Math.min(0.45, speed * 0.05));
    for (let k = 1; k < 6; k++) T[k].w *= Math.exp(-dt * 1.7);
    if (d > 1.3) { T[this.slot].set(this.mark.x, who.y + 0.6, this.mark.z, d < 20 ? Math.min(1, 0.25 + speed * 0.09) : 0); this.slot = (this.slot % 5) + 1; this.mark.set(who.x, who.y, who.z); }
    if (cam.distanceToSquared(this.last) < 6) return; this.last.copy(cam);
    for (const s of this.sets) s.n = 0;
    for (let i = Math.floor((cam.x - FAR) / CELL); i <= Math.floor((cam.x + FAR) / CELL); i++) for (let j = Math.floor((cam.z - FAR) / CELL); j <= Math.floor((cam.z + FAR) / CELL); j++) for (const o of this.cell(i, j)) { const s = this.sets[o.k]; if (o.h > this.amount || s.n * 4 >= s.p.array.length || (o.x - cam.x) ** 2 + (o.z - cam.z) ** 2 > FAR * FAR) continue; s.p.array.set([o.x, o.y, o.z, o.s], s.n * 4); s.q.array.set([o.rot, o.gx, o.gz, o.h], s.n * 4); s.n++; }
    for (const s of this.sets) { s.geo.instanceCount = s.n; s.mesh.visible = s.n > 0; for (const a of [s.p, s.q]) { a.clearUpdateRanges(); a.addUpdateRange(0, s.n * 4); a.needsUpdate = true; } }

  }
}
