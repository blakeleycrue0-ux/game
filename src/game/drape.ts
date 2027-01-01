/** Manta térmica: una tela que cae sobre la silueta real del paciente. La altura sale de su propia malla, así que nada la atraviesa. */
import * as THREE from 'three';
import { clamp, clamp01, lerp, smoothstep } from '../core/math';
import { M } from '../world/build';
import type { World } from '../world/ground';
import type { Person } from './people';

const NX = 20, NZ = 30, HW = 0.50, Z0 = -1.06, Z1 = 0.50, C = 0.04, GX = 32, GZ = 46, X0 = -0.64, ZM = -1.20;
export class Drape {
  /** ya ha medido el cuerpo */ ready = false; readonly mesh: THREE.Mesh; /** remetida bajo el cuerpo, al ir en camilla */ tuck = 0; private k = -1; /** va dentro del casco del trineo, que se estrecha en la proa */ hull = false;
  private top = new Float32Array(GX * GZ); private low = new Float32Array(GX * GZ); private raw = new Float32Array(GX * GZ); private q = new THREE.Quaternion();
  constructor(mat: THREE.Material) {
    const n = (NX + 1) * (NZ + 1), g = new THREE.BufferGeometry(), ix: number[] = [], col = new Float32Array(n * 2 * 4), base = new THREE.Color(0x3a4c63), hem = new THREE.Color(0xb4b9bd), un = new THREE.Color(0x8f979e);
    for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) { const a = j * (NX + 1) + i, edge = i === 0 || j === 0 || i === NX || j === NZ, band = j === NZ - 2 || j === NZ - 1, c = edge ? hem : band ? hem : base; c.toArray(col, a * 4); col[a * 4 + 3] = M.fabric; un.toArray(col, (a + n) * 4); col[(a + n) * 4 + 3] = M.fabric; if (i < NX && j < NZ) { const b = a + 1, d = a + NX + 1, e = d + 1; ix.push(a, d, b, b, d, e, a + n, b + n, d + n, b + n, e + n, d + n); } }
    // canto: une la cara de arriba con la de abajo y da grosor
    const rim: number[] = []; for (let i = 0; i <= NX; i++) rim.push(i); for (let j = 1; j <= NZ; j++) rim.push(j * (NX + 1) + NX); for (let i = NX - 1; i >= 0; i--) rim.push(NZ * (NX + 1) + i); for (let j = NZ - 1; j >= 0; j--) rim.push(j * (NX + 1)); for (let i = 0; i < rim.length - 1; i++) { const a = rim[i], b = rim[i + 1]; ix.push(a, b, b + n, a, b + n, a + n); }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 6), 3)); g.setAttribute('aC', new THREE.BufferAttribute(col, 4)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 4), 2)); g.setIndex(ix); this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false;
  }
  /** Mide el cuerpo tumbado: la altura mayor de su malla en cada celda, en ejes del paciente. */
  fit(p: Person, w: World, extra: THREE.Object3D[] = []) {
    const { top: T, low } = this, m = p.fig.mesh, pos = m.geometry.getAttribute('position'), v = new THREE.Vector3(), tilt = p.tilt ? p.tilt.clone() : new THREE.Quaternion(), inv = tilt.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -p.heading)).invert(); T.fill(-9); this.k = -1; this.ready = true; p.fig.root.updateMatrixWorld(true); m.skeleton.update();
    const dat = m.geometry.getAttribute('aD'); for (let i = 0; i < pos.count; i++) { const mt = dat.getX(i); if (mt > 2 && mt < 11 && mt !== 7) { if (mt === 8 || mt === 9 || mt === 10) continue; } v.fromBufferAttribute(pos, i); m.applyBoneTransform(i, v); v.applyQuaternion(inv); if (v.z > 0.56) continue; const a = Math.floor((v.x - X0) / C), b = Math.floor((v.z - ZM) / C); if (a < 0 || b < 0 || a >= GX || b >= GZ || v.y > 0.75) continue; for (const [da, db] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const q = (b + db) * GX + a + da; if (a + da >= 0 && a + da < GX && b + db >= 0 && b + db < GZ) T[q] = Math.max(T[q], v.y); } }
    // férula, collarín o venda también abultan
    const a3 = new THREE.Vector3(), b3 = new THREE.Vector3(), c3 = new THREE.Vector3(), rd = (q: THREE.BufferAttribute, i: number, m: THREE.Matrix4, o: THREE.Vector3) => o.fromBufferAttribute(q, i).applyMatrix4(m).sub(p.fig.root.position).applyQuaternion(inv).divideScalar(p.size);
    for (const o of extra) { o.updateWorldMatrix(true, true); o.traverse((e) => { if (!(e instanceof THREE.Mesh) || !e.visible) return; const q = e.geometry.getAttribute('position') as THREE.BufferAttribute, ix = e.geometry.getIndex()!; for (let i = 0; i < ix.count; i += 3) { rd(q, ix.getX(i), e.matrixWorld, a3); rd(q, ix.getX(i + 1), e.matrixWorld, b3); rd(q, ix.getX(i + 2), e.matrixWorld, c3); const n = Math.min(12, Math.ceil(Math.max(a3.distanceTo(b3), b3.distanceTo(c3), a3.distanceTo(c3)) / 0.03)); for (let u = 0; u <= n; u++) for (let w2 = 0; w2 <= n - u; w2++) { const k = u / n, l = w2 / n; v.copy(a3).multiplyScalar(1 - k - l).addScaledVector(b3, k).addScaledVector(c3, l); if (v.y > 0.75) continue; const a = Math.floor((v.x - X0) / C), b = Math.floor((v.z - ZM) / C); for (const [da, db] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) if (a + da >= 0 && a + da < GX && b + db >= 0 && b + db < GZ) { const r = (b + db) * GX + a + da; T[r] = Math.max(T[r], v.y); } } } }); }
    const s = Math.sin(p.heading), c = Math.cos(p.heading); for (let b = 0; b < GZ; b++) for (let a = 0; a < GX; a++) { const x = X0 + (a + 0.5) * C, z = ZM + (b + 0.5) * C; low[b * GX + a] = p.tilt ? 0.02 : Math.min(0.25, w.height(p.pos.x + x * c - z * s, p.pos.z + x * s + z * c) - p.pos.y) + 0.018; T[b * GX + a] = Math.max(T[b * GX + a], low[b * GX + a]); }
    // la tela no entra en los huecos: dilata y suaviza, sin bajar nunca del cuerpo
    const body = T.slice(); this.raw.set(body); for (let n = 0; n < 7; n++) { const o = T.slice(); for (let b = 1; b < GZ - 1; b++) for (let a = 1; a < GX - 1; a++) { const i = b * GX + a, m2 = (o[i - 1] + o[i + 1] + o[i - GX] + o[i + GX] + o[i] * 2) / 6; T[i] = Math.max(body[i], m2); } }
  }
  private h(a: Float32Array, x: number, z: number) { const u = Math.min(GX - 1.001, Math.max(0, (x - X0) / C - 0.5)), v = Math.min(GZ - 1.001, Math.max(0, (z - ZM) / C - 0.5)), i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, q = j * GX + i; return lerp(lerp(a[q], a[q + 1], f), lerp(a[q + GX], a[q + GX + 1], f), g); }
  private P(i: number, j: number, k: number, tuck: number): [number, number, number] {
    const kz = lerp(0.13, 1, smoothstep(0, 0.55, k)), kx = lerp(0.19, 1, smoothstep(0.45, 1, k)), u = i / NX * 2 - 1, t = j / NZ; let x = u * HW * kx, z = lerp(-0.20, lerp(Z0, Z1, t), kz); z = -0.20 + (lerp(Z0, Z1, t) + 0.20) * kz;
    const fold = (1 - kx) * 0.032 * (1 - Math.abs(u) ** 6) + (1 - kz) * 0.030 * (1 - Math.abs(t * 2 - 1) ** 6), wr = 0.008 * Math.sin(t * 21 + u * 5) * (1 - Math.abs(u) * 0.3) + 0.006 * Math.sin(u * 13 + t * 7.3) + 0.010 * Math.abs(u) ** 2 * Math.sin(t * 34 + 1.3);
    const y = this.h(this.top, x, z) + 0.022 + fold + wr * 0.55 + Math.abs(wr) * 0.45; if (tuck <= 0) return [x, y, z]; // remetida: cubre de lado a lado y las dos últimas bandas caen a plomo hasta la colchoneta
    const a = Math.abs(u), in1 = Math.min(1, a / 0.8), full = smoothstep(0.55, 1, kx), drop = clamp01((a - 0.8) / 0.2), X = Math.sign(u) * (in1 * 0.29 * kx + drop * lerp(0.05 * kx, 0.012, full)), Y = Math.max(lerp(this.h(this.top, X * 0.9, z) + 0.026 + Math.abs(wr) + fold, 0.12, 0.6 * smoothstep(0.7, 1, in1) * full), this.h(this.raw, X, z) + 0.020 + fold);
    let Q = X, H = lerp(Y, 0.085, drop * full); if (this.hull) { const n = Math.max(0, 1 - (z + 1.03) / 0.462), w = (0.335 - 0.115 * n * n) * 0.93 - 0.022; Q = clamp(X, -w, w); H = Math.max(H, 0.25 * n ** 2.2 - 0.055 + 0.05 * n); z = Math.max(z, -0.985); }
    return [lerp(x, Q, tuck), lerp(y, H, tuck), z];
  }
  /** vuelve a colocarse aunque nada haya cambiado */ touch() { this.k = -1; }
  /** `k`: desplegada 0..1; `tuck`: remetida 0..1 */
  set(k: number, tuck: number) {
    tuck = tuck < 0.004 ? 0 : tuck > 0.996 ? 1 : tuck; if (k === this.k && tuck === this.tuck) return; this.k = k; this.tuck = tuck; const g = this.mesh.geometry, p = g.getAttribute('position') as THREE.BufferAttribute, n = (NX + 1) * (NZ + 1);
    for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) { const a = j * (NX + 1) + i, [x, y, z] = this.P(i, j, k, tuck), r = i === 0 || j === 0 || i === NX || j === NZ ? 0.003 : 0; p.setXYZ(a, x, y - r, z); p.setXYZ(a + n, x, y - 0.014 + r, z); }
    const nr = g.getAttribute('normal') as THREE.BufferAttribute, A = new THREE.Vector3(), B = new THREE.Vector3(), q = (i: number, j: number) => Math.min(NZ, Math.max(0, j)) * (NX + 1) + Math.min(NX, Math.max(0, i)); for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) { const a = q(i, j); A.fromBufferAttribute(p, q(i, j + 1)).sub(B.fromBufferAttribute(p, q(i, j - 1))); const u = A.clone(); A.fromBufferAttribute(p, q(i + 1, j)).sub(B.fromBufferAttribute(p, q(i - 1, j))); u.cross(A).normalize(); nr.setXYZ(a, u.x, u.y, u.z); nr.setXYZ(a + n, -u.x, -u.y, -u.z); } p.needsUpdate = nr.needsUpdate = true;
  }
  /** altura de la tela remetida, en ejes del paciente */
  over(x: number, z: number) { const u = Math.max(-0.8, Math.min(0.8, x / 0.29 * 0.8)), t = (z - Z0) / (Z1 - Z0); return this.P((u + 1) / 2 * NX, t * NZ, 1, 1)[1]; }
  /** Sigue al paciente, también sobre la camilla. */
  at(p: Person) { const m = this.mesh; m.position.copy(p.fig.root.position); m.scale.setScalar(p.size); m.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -p.heading); if (p.tilt) m.quaternion.premultiply(this.q.copy(p.tilt)); m.updateMatrixWorld(); }
  /** esquina cercana en el mundo, para las manos */ corner(k: number, side: number, end: number, tuck = 0) { const [x, y, z] = this.P(side > 0 ? NX : 0, end > 0 ? NZ - 4 : 5, clamp01(k), tuck); return this.mesh.localToWorld(new THREE.Vector3(x, y + 0.02, z)); }
}
