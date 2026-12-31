/** Dos mapas: bosque cercano (se actualiza solo al avanzar) y esquiador (pequeño, cada frame). */
import * as THREE from 'three';
import { G, SUN_DIR } from '../shaders';

const BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

function depthTarget(n: number) {
  const rt = new THREE.WebGLRenderTarget(n, n, { depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const d = new THREE.DepthTexture(n, n, THREE.UnsignedIntType);
  d.compareFunction = THREE.LessEqualCompare;
  d.minFilter = d.magFilter = THREE.LinearFilter;
  rt.depthTexture = d;
  return rt;
}

export class Shadows {
  private treeCam = new THREE.OrthographicCamera();
  private skierCam = new THREE.OrthographicCamera(-1.9, 1.9, 1.9, -1.9, 0.1, 12);
  private treeRT: THREE.WebGLRenderTarget;
  private skierRT = depthTarget(512);
  private last = new THREE.Vector3(1e9, 0, 0);
  private treeScene = new THREE.Scene();
  private skierMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });

  constructor(private r: THREE.WebGLRenderer, statics: THREE.Object3D[], private size: number, readonly radius: number,
    private refill: (x: number, z: number, R: number) => void) {
    this.treeRT = depthTarget(size);
    this.treeScene.add(...statics);
    this.treeCam.left = this.treeCam.bottom = -radius;
    this.treeCam.right = this.treeCam.top = radius;
    this.treeCam.near = 1; this.treeCam.far = 260;
    this.treeCam.updateProjectionMatrix();
    G.uShTree.value = this.treeRT.depthTexture;
    G.uShSkier.value = this.skierRT.depthTexture;
  }

  addStatic(o: THREE.Object3D) { this.treeScene.add(o); }

  private aim(cam: THREE.OrthographicCamera, c: THREE.Vector3, back: number, texel: number) {
    cam.position.copy(c).addScaledVector(SUN_DIR, back);
    cam.lookAt(c);
    cam.updateMatrixWorld();
    if (texel) {
      // ajuste a texel: la sombra no "hierve" al moverse
      const v = new THREE.Vector3().applyMatrix4(cam.matrixWorldInverse.clone());
      const dx = v.x - Math.round(v.x / texel) * texel, dy = v.y - Math.round(v.y / texel) * texel;
      const m = cam.matrixWorld.elements;
      cam.position.x += m[0] * dx + m[4] * dy; cam.position.y += m[1] * dx + m[5] * dy; cam.position.z += m[2] * dx + m[6] * dy;
      cam.updateMatrixWorld();
    }
  }

  /** `ahead`: centro deseado, algo por delante de la cámara. */
  updateTrees(ahead: THREE.Vector3, force = false) {
    if (!force && this.last.distanceTo(ahead) < this.radius * 0.14) return;
    this.last.copy(ahead);
    this.refill(ahead.x, ahead.z, this.radius);
    this.aim(this.treeCam, ahead, 130, (2 * this.radius) / this.size);
    const old = this.r.getRenderTarget();
    this.r.setRenderTarget(this.treeRT);
    this.r.render(this.treeScene, this.treeCam);
    this.r.setRenderTarget(old);
    G.uShTreeM.value.copy(BIAS).multiply(this.treeCam.projectionMatrix).multiply(this.treeCam.matrixWorldInverse);
    G.uShTreeC.value.set(ahead.x, ahead.z, this.radius, 1 / this.size);
  }

  /** Sombra fina de lo que rodea al jugador; el encuadre crece solo si hace falta. */
  updateNear(list: THREE.Object3D[], pos: THREE.Vector3) {
    const c = pos.clone(); c.y += 0.7;
    let R = 1.9;
    for (const o of list) R = Math.max(R, Math.min(6.5, Math.hypot(o.position.x - pos.x, o.position.y - pos.y, o.position.z - pos.z) + (o === list[0] ? 0 : 1.7)));
    const k = this.skierCam; k.right = k.top = this.span = R > this.span ? R : this.span + (R - this.span) * 0.1; k.left = k.bottom = -k.right; k.far = 12 + R; k.updateProjectionMatrix();
    this.aim(k, c, 6 + R * 0.5, 0);
    const s = this.tmp, home = list.map((o) => o.parent);
    s.add(...list);
    s.overrideMaterial = this.skierMat;
    this.r.setRenderTarget(this.skierRT);
    this.r.render(s, k);
    this.r.setRenderTarget(null);
    s.overrideMaterial = null;
    list.forEach((o, i) => home[i]?.add(o));
    G.uShSkierM.value.copy(BIAS).multiply(k.projectionMatrix).multiply(k.matrixWorldInverse);
  }
  private span = 1.9;
  private tmp = new THREE.Scene();
}
