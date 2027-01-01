/** Camilla de rescate: remolque cinemático que sigue los tiradores y se adapta al terreno. */
import * as THREE from 'three';
import { damp } from '../core/math';
import type { World } from '../world/ground';
import { idleStraps, roll } from '../world/bed';
import { SLED, sledGeometry } from '../world/vehicles';

const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), M = new THREE.Matrix4();
export class Sled {
  readonly root = new THREE.Group();
  readonly pos = new THREE.Vector3();
  heading = 0;
  /** quién la lleva; 'mano': a pie, tirando de las varas */ by: 'ski' | 'moto' | 'mano' | null = null;
  loaded = false;
  readonly grips: [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(), new THREE.Vector3()];
  /** queda la manta enrollada en la popa */ stock = true; private kit: THREE.Mesh; private empty: THREE.Mesh;
  private pitch = 0; private roll = 0; /** proa levantada al tirar a pie */ private nose = 0;
  constructor(private w: World, mat: THREE.Material) {
    this.kit = new THREE.Mesh(roll(), mat); this.kit.position.set(...SLED.roll); this.empty = new THREE.Mesh(idleStraps(0.19, 0.262), mat);
    this.root.add(new THREE.Mesh(sledGeometry(), mat), this.kit, this.empty);
    this.load(false);
  }
  load(v: boolean) { this.loaded = v; this.show(); }
  /** correas sueltas si va vacía; la manta, mientras no se haya usado */ show() { this.empty.visible = !this.loaded; this.kit.visible = this.stock && !this.loaded; }
  rollAt(p: THREE.Vector3, q: THREE.Quaternion) { this.root.updateMatrixWorld(); this.kit.getWorldQuaternion(q); return this.kit.getWorldPosition(p); }
  place(x: number, z: number, h: number) { this.pos.set(x, this.w.height(x, z), z); this.heading = h; this.by = null; this.stock = true; this.show(); this.update(1); }
  /** Punto delantero, donde se agarran las varas. */
  hitch(out = new THREE.Vector3()) { return out.set(this.pos.x + Math.sin(this.heading) * -SLED.hz, 0, this.pos.z + Math.cos(this.heading) * SLED.hz); }
  pull(x: number, z: number) {
    const dx = x - this.pos.x, dz = z - this.pos.z, d = Math.hypot(dx, dz) || 1, L = -SLED.hz;
    this.heading = Math.atan2(dx, -dz);
    this.pos.x = x - (dx / d) * L; this.pos.z = z - (dz / d) * L;
  }
  update(dt: number) {
    const s = Math.sin(this.heading), c = -Math.cos(this.heading), h = (f: number, r: number) => this.w.height(this.pos.x + s * f - c * r, this.pos.z + c * f + s * r);
    const a = h(0.85, 0), b = h(-0.85, 0), l = h(0, -0.3), r = h(0, 0.3);
    this.pitch = damp(this.pitch, (a - b) / 1.7, 14, dt); this.roll = damp(this.roll, (r - l) / 0.6, 10, dt);
    this.pos.y = damp(this.pos.y, (a + b + l + r) / 4 + 0.01, 24, dt);
    this.nose = damp(this.nose, this.by === 'mano' ? 0.11 : 0, 5, dt);
    // base ortonormal: -Z hacia delante
    Z.set(-s, -this.pitch - this.nose, -c).normalize(); X.set(-c, this.roll, s).normalize(); Y.crossVectors(Z, X).normalize(); X.crossVectors(Y, Z);
    this.root.quaternion.setFromRotationMatrix(M.makeBasis(X, Y, Z)); this.root.position.copy(this.pos); this.root.position.y += this.nose * 0.8; this.root.updateMatrixWorld();
    for (const i of [0, 1]) this.grips[i].set(i ? SLED.hx : -SLED.hx, SLED.hy, SLED.hz).applyMatrix4(this.root.matrixWorld);
  }
}
