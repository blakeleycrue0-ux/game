/**
 * Subir y bajar de vehículos con el cuerpo entero: claves de cadera, torso, pies y manos en ejes del vehículo.
 * El esqueleto se resuelve con IK en rig.ts; aquí solo se decide dónde está cada apoyo en cada instante.
 */
import * as THREE from 'three';
import { clamp01, wrapAngle } from '../core/math';

type P3 = readonly [number, number, number];
/** Clave: cadera, rumbo del cuerpo (0 = morro, + derecha), inclinación, pies y manos (null: colgando). Índices 0 izquierda, 1 derecha. */
export interface Key { t: number; p: P3; yaw: number; lean: number; f: readonly [P3, P3]; h: readonly [P3 | null, P3 | null]; look?: number }
/** Cuerpo en ejes de la figura (origen bajo la cadera, mirando a -Z). */
export interface Body { p: THREE.Vector3; lean: number; foot: [THREE.Vector3, THREE.Vector3]; hand: [THREE.Vector3, THREE.Vector3]; toe: [number, number] }
export const HIP = 0.95;

const V = () => new THREE.Vector3(), ease = (x: number) => { const k = clamp01(x); return k * k * k * (k * (6 * k - 15) + 10); }, UP = new THREE.Vector3(0, 1, 0);
/** La misma maniobra por el otro costado. */
export const mirror = (ks: readonly Key[]): Key[] => { const m = (p: P3 | null) => (p ? [-p[0], p[1], p[2]] as const : null); return ks.map((k) => ({ t: k.t, p: m(k.p)!, yaw: -k.yaw, lean: k.lean, look: -(k.look ?? 0), f: [m(k.f[1])!, m(k.f[0])!], h: [m(k.h[1]), m(k.h[0])] })); };

export class Climb {
  readonly body: Body = { p: V(), lean: 0, foot: [V(), V()], hand: [V(), V()], toe: [0, 0] };
  readonly pos = V(); heading = 0; look = 0; readonly tilt = new THREE.Quaternion();
  /** cadera y rumbo en ejes del vehículo */
  readonly hip = V(); yaw = 0;
  /** cuánto manda el terreno sobre la cadera (0 dentro, 1 fuera) */ out = (h: THREE.Vector3): number => (Math.abs(h.x) > 1 ? 1 : 0);
  private a = V(); private b = V(); private q = new THREE.Quaternion(); private m = new THREE.Matrix4();
  private hang(k: Key, i: number, o: THREE.Vector3) { const s = i ? 0.27 : -0.27, c = Math.cos(k.yaw), n = Math.sin(k.yaw); return o.set(k.p[0] + s * c + 0.06 * n, k.p[1] - 0.15, k.p[2] + s * n - 0.06 * c); }
  /**
   * Coloca el cuerpo en el instante `t`. `ground(x, z)` da la altura del suelo en ejes del vehículo; las claves a ras de suelo la siguen.
   * `grab` sustituye una mano por un punto vivo (tirador de la puerta, esquís) con un peso 0..1.
   */
  pose(ks: readonly Key[], t: number, root: THREE.Object3D, ground: ((x: number, z: number) => number) | null, grab?: (i: number, o: THREE.Vector3) => number) {
    let i = 0; while (i < ks.length - 2 && t >= ks[i + 1].t) i++;
    const A = ks[i], B = ks[Math.min(i + 1, ks.length - 1)], L = Math.max(1e-3, B.t - A.t), u = clamp01((t - A.t) / L), e = ease(u);
    // cadera, giro e inclinación: velocidad continua entre claves
    const at = (n: number, g: (k: Key) => number) => { if (n <= 0 || n >= ks.length - 1) return 0; const p = ks[n - 1], q = ks[n + 1], c = ks[n], d0 = g(c) - g(p), d1 = g(q) - g(c); return d0 * d1 <= 0 ? 0 : (g(q) - g(p)) / (q.t - p.t); };
    const her = (g: (k: Key) => number) => { const u2 = u * u, u3 = u2 * u; return g(A) * (2 * u3 - 3 * u2 + 1) + g(B) * (3 * u2 - 2 * u3) + L * (at(i, g) * (u3 - 2 * u2 + u) + (i + 1 < ks.length ? at(i + 1, g) : 0) * (u3 - u2)); };
    const lift = (y: number, x: number, z: number) => (ground ? ground(x, z) * (1 - clamp01(y / 0.45)) : 0);
    const h = this.hip.set(her((k) => k.p[0]), her((k) => k.p[1]), her((k) => k.p[2])); h.y += ground ? ground(h.x, h.z) * (1 - clamp01((h.y - 0.95) / 0.3)) * this.out(h) : 0;
    this.yaw = her((k) => k.yaw); this.look = her((k) => k.look ?? 0); const b = this.body; b.lean = her((k) => k.lean);
    const back = (v: THREE.Vector3) => { v.x -= h.x; v.y -= h.y - HIP; v.z -= h.z; v.applyAxisAngle(UP, this.yaw); };
    for (const n of [0, 1]) {
      const p = A.f[n], q = B.f[n], d = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]), arc = Math.sin(Math.PI * e), F = b.foot[n].set(p[0] + (q[0] - p[0]) * e, p[1] + (q[1] - p[1]) * e, p[2] + (q[2] - p[2]) * e);
      F.y += arc * Math.min(0.16, d * 0.42) + lift(F.y, F.x, F.z); b.toe[n] = -arc * Math.min(0.45, d * 0.5); back(F);
      const H = b.hand[n]; if (A.h[n]) H.set(...A.h[n]!); else this.hang(A, n, H); if (B.h[n]) this.b.set(...B.h[n]!); else this.hang(B, n, this.b); H.lerp(this.b, e);
      if (grab) { const w = grab(n, this.a.copy(H)); if (w > 0) H.lerp(this.a, w); } back(H);
    }
    b.p.set(0, HIP, 0);
    // al mundo
    root.updateMatrixWorld(); this.m.copy(root.matrixWorld); const f = this.a.set(0, 0, -1).transformDirection(this.m), hv = Math.atan2(f.x, -f.z);
    this.pos.set(h.x, h.y - HIP, h.z).applyMatrix4(this.m); this.heading = wrapAngle(hv + this.yaw); this.tilt.setFromRotationMatrix(this.m).multiply(this.q.setFromAxisAngle(UP, hv));
  }
}
