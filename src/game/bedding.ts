/** Ropa de cama de las camillas: la manta cae sobre la silueta real de quien va tumbado y tres correas la ciñen. Va con la persona, del trineo a la ambulancia. */
import * as THREE from 'three';
import { clamp01, damp } from '../core/math';
import { RIB, STRAPS, buckleGeometry, strapMesh } from '../world/bed';
import type { World } from '../world/ground';
import { Drape } from './drape';
import type { Medkit } from './medkit';
import { Person, type Cover } from './people';

/** anclaje de las correas, en ejes del paciente */ const ANCHOR: Record<Cover['on'], [number, number]> = { trineo: [0.312, 0.105], camilla: [0.309, 0.035] };
interface Belt { mesh: THREE.Mesh; buckle: THREE.Mesh; f: number; /** recorrido de borde a borde */ line: [number, number][]; len: number[]; z: number }
interface Item { drape: Drape; own: boolean; belts: Belt[]; root: THREE.Group; tilted: boolean; on: string }
export class Bedding {
  private items = new Map<Person, Item>(); private buckle = buckleGeometry();
  constructor(private scene: THREE.Object3D, private w: World, private mat: THREE.Material, private med: Medkit) {}
  /** la tela de esa persona, si ya se ve */ of(p: Person) { const i = this.items.get(p); return i?.drape.ready ? i.drape : null; }
  /** punta suelta de una correa en el mundo: la que lleva cada mano */
  tip(p: Person, n: number, side: number) { const b = this.items.get(p)?.belts[n]; if (!b || !b.line.length) return null; const [x, y] = this.along(b, side < 0 ? 0 : 1, 1, Math.max(0.12, b.f)); return b.mesh.localToWorld(new THREE.Vector3(x, y + 0.02, b.z)); }
  draw() {
    for (const p of Person.bedded) {
      if (!p.wrap || !p.on) { this.free(p); Person.bedded.delete(p); continue; }
      let i = this.items.get(p); const worn = this.med.coverOf(p); if (i && !i.own && i.drape !== worn) { this.free(p); i = undefined; }
      if (!i) { i = { drape: worn ?? new Drape(this.mat), own: !worn, belts: [], root: new THREE.Group(), tilted: !!worn, on: '' }; for (const z of STRAPS) { const mesh = strapMesh(this.mat), buckle = new THREE.Mesh(this.buckle, this.mat); i.root.add(mesh, buckle); i.belts.push({ mesh, buckle, f: -1, line: [], len: [], z }); } if (i.own) this.scene.add(i.drape.mesh); this.scene.add(i.root); this.items.set(p, i); }
      const seen = p.fig.root.visible, D = i.drape, B = p.wrap;
      // se mide al verla por primera vez y otra vez al quedar sobre la camilla
      if (seen && p.act === 'lie' && p.still > 0.8 && (!D.ready || (i.tilted && p.tilt && B.tuck >= 1))) { D.fit(p, this.w, this.med.gear(p)); i.tilted = false; i.on = ''; }
      const show = seen && D.ready; D.mesh.visible = show && B.k > 0; i.root.visible = show && B.straps > 0; if (!show) continue;
      if (D.hull !== (B.on === 'trineo')) { D.hull = B.on === 'trineo'; D.touch(); }
      D.set(clamp01(B.k), clamp01(B.tuck)); D.at(p); i.root.position.copy(D.mesh.position); i.root.quaternion.copy(D.mesh.quaternion); i.root.scale.copy(D.mesh.scale); i.root.updateMatrixWorld(true);
      if (i.on !== B.on) { i.on = B.on; for (const b of i.belts) { this.path(b, D, B.on); b.f = -1; } } i.belts.forEach((b, n) => this.belt(b, clamp01(B.straps - n)));
    }
  }
  /** La correa va tensa: envolvente superior de la tela entre los dos anclajes. */
  private path(b: Belt, D: Drape, on: Cover['on']) {
    const [ax, ay] = ANCHOR[on], pts: [number, number][] = [[-ax, ay]]; for (let i = 0; i <= 20; i++) { const x = (i / 20 * 2 - 1) * 0.283; pts.push([x, Math.max(D.over(x, b.z - 0.02), D.over(x, b.z), D.over(x, b.z + 0.02)) + 0.007]); } pts.push([ax, ay]);
    const h: [number, number][] = []; for (const q of pts) { while (h.length > 1) { const a = h[h.length - 2], c = h[h.length - 1]; if ((c[0] - a[0]) * (q[1] - a[1]) - (c[1] - a[1]) * (q[0] - a[0]) >= 0) h.pop(); else break; } h.push(q); } b.line = h; b.len = [0]; for (let i = 1; i < h.length; i++) b.len.push(b.len[i - 1] + Math.hypot(h[i][0] - h[i - 1][0], h[i][1] - h[i - 1][1]));
  }
  /** punto de la mitad `half`, a la fracción `u` de lo que ha salido (`f`) */
  private along(b: Belt, half: number, u: number, f: number): [number, number] { const L = b.len[b.len.length - 1], mid = L * 0.53, s = half ? L - (L - mid) * u * f : mid * u * f; let i = 1; while (i < b.len.length - 1 && b.len[i] < s) i++; const k = (s - b.len[i - 1]) / Math.max(1e-6, b.len[i] - b.len[i - 1]), a = b.line[i - 1], c = b.line[i]; return [a[0] + (c[0] - a[0]) * k, a[1] + (c[1] - a[1]) * k]; }
  private belt(b: Belt, f: number) {
    b.mesh.visible = f > 0.02; b.buckle.visible = f > 0.5; if (f === b.f || f <= 0.02) return; b.f = f; const P = b.mesh.geometry.getAttribute('position') as THREE.BufferAttribute, N = b.mesh.geometry.getAttribute('normal') as THREE.BufferAttribute;
    for (let h = 0; h < 2; h++) for (let i = 0; i < RIB; i++) { const u = i / (RIB - 1), [x, y] = this.along(b, h, u, f), [x1, y1] = this.along(b, h, Math.min(1, u + 0.05), f), [x0, y0] = this.along(b, h, Math.max(0, u - 0.05), f), s = h ? -1 : 1, d = Math.hypot(x1 - x0, y1 - y0) || 1, nx = -(y1 - y0) / d * s, ny = Math.max(0.05, (x1 - x0) / d * s), a = (h * RIB + i) * 4, lift = f < 1 ? 0.05 * u * (1 - f) : 0; for (let k = 0; k < 4; k++) { const z = b.z + (k & 1 ? 0.024 : -0.024), t = k & 2 ? 0 : 0.006; P.setXYZ(a + k, x + nx * t, y + ny * t + lift, z); N.setXYZ(a + k, nx, ny, k & 2 ? (k & 1 ? 0.8 : -0.8) : 0); } }
    P.needsUpdate = N.needsUpdate = true; const [x, y] = this.along(b, 0, 1, f), [x1, y1] = this.along(b, 0, 0.9, f); b.buckle.position.set(x, y + 0.005, b.z); b.buckle.rotation.z = Math.atan2(y - y1, x - x1);
  }
  private free(p: Person) { const i = this.items.get(p); if (!i) return; this.items.delete(p); i.root.removeFromParent(); for (const b of i.belts) b.mesh.geometry.dispose(); if (i.own) { i.drape.mesh.removeFromParent(); i.drape.mesh.geometry.dispose(); } }
  casters() { const o: THREE.Object3D[] = []; for (const i of this.items.values()) if (i.own && i.drape.mesh.visible) o.push(i.drape.mesh); return o; }
}
/** Avance de arropar y abrochar: 2 s la manta y 0,85 s cada correa. Devuelve true al acabar. */
export const DRESS = { cloth: 2.0, belt: 0.85 };
export function dress(b: Cover, dt: number) { if (b.k < 1) { b.k = Math.min(1, b.k + dt / DRESS.cloth); return false; } if (b.tuck < 1) { b.tuck = Math.min(1, b.tuck + dt / 0.5); return false; } b.straps = Math.min(3, b.straps + dt / DRESS.belt); return b.straps >= 3; }
export const ease = (v: number, to: number, dt: number) => damp(v, to, 9, dt);
