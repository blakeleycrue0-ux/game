/** Lo que el helicóptero hace en el suelo: sombra en vuelo, nieve que corre a ras de suelo y nube levantada por el rotor. */
import * as THREE from 'three';
import { clamp, damp, smoothstep } from '../core/math';
import type { Spray } from '../player/snowfx';
import { G, shader, SHADOWS, SUN_DIR } from '../shaders';
import type { World } from '../world/ground';
import type { Craft } from '../world/smurd';
import type { Heli } from './heli';
import { Wash } from './wash';

const N = 26, R = 6.4;
/** Malla que se amolda al terreno. */
class Sheet {
  readonly mesh: THREE.Mesh; private p: Float32Array; private x = 1e9; private z = 1e9;
  constructor(private w: World, mat: THREE.Material, private hx: number, private hz: number, order: number) {
    this.p = new Float32Array(N * N * 3); const uv = new Float32Array(N * N * 2), ix: number[] = [], g = new THREE.BufferGeometry();
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { uv.set([i / (N - 1) * 2 - 1, j / (N - 1) * 2 - 1], (j * N + i) * 2); if (i && j) { const a = j * N + i; ix.push(a, a - N, a - 1, a - 1, a - N, a - N - 1); } }
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(ix);
    this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = order; this.mesh.visible = false;
  }
  lay(x: number, z: number, cx = 1, cz = 0) {
    if (Math.abs(x - this.x) + Math.abs(z - this.z) < 0.03) return; this.x = x; this.z = z;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = (i / (N - 1) * 2 - 1) * this.hx, b = (j / (N - 1) * 2 - 1) * this.hz, X = x + a * cx - b * cz, Z = z + a * cz + b * cx; this.p.set([X, this.w.height(X, Z) + 0.035, Z], (j * N + i) * 3); }
    this.mesh.geometry.attributes.position.needsUpdate = true;
  }
}

export class HeliGround {
  readonly group = new THREE.Group();
  private shade: Sheet; private skim: Sheet; private rt = new THREE.WebGLRenderTarget(256, 256, { depthBuffer: false }); private cam = new THREE.OrthographicCamera(-R, R, R, -R, 0.1, 40); private scene = new THREE.Scene();
  private M = new THREE.Matrix4(); private uS = { uSil: { value: this.rt.texture }, uM: { value: this.M }, uSoft: { value: 0.01 }, uK: { value: 0 } }; private uW = { uC: { value: new THREE.Vector4() }, uP: { value: 0 } };
  private flow = 0; private acc = 0; private k = 0; private hold = new THREE.Group();
  readonly wash: Wash;
  constructor(private w: World, private craft: Craft, cap = 420) {
    this.wash = new Wash(w, cap);
    this.scene.background = new THREE.Color(1, 1, 1); this.hold.add(craft.silhouette); this.scene.add(this.hold);
    this.shade = new Sheet(w, shader({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, uniforms: this.uS,
      vertex: 'uniform mat4 uM; varying vec3 vW; varying vec2 vS, vQ; void main(){ vW = position; vQ = uv; vS = (uM * vec4(position, 1.0)).xy; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      fragment: SHADOWS + /* glsl */ `varying vec3 vW; varying vec2 vS, vQ; uniform sampler2D uSil; uniform float uSoft, uK;
        void main(){
          float s = 0.0, a = ign(gl_FragCoord.xy) * 6.283; for (int i = 0; i < 9; i++) { a += 2.39996; vec2 q = vS + vec2(cos(a), sin(a)) * uSoft * sqrt((float(i) + 0.5) / 9.0); s += (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) ? 1.0 - texture2D(uSil, q).r : 0.0; }
          s *= uK / 9.0 * treeShadow(vW, 0.003) * smoothstep(1.0, 0.9, max(abs(vQ.x), abs(vQ.y)));
          gl_FragColor = vec4(mix(vec3(1.0), vec3(0.50, 0.61, 0.78), s), 1.0);
        }` }), 9, 16, 5);
    this.skim = new Sheet(w, shader({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, uniforms: this.uW,
      vertex: 'varying vec3 vW; void main(){ vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      fragment: SHADOWS + /* glsl */ `varying vec3 vW; uniform vec4 uC; uniform float uP;
        void main(){
          vec2 d = vW.xz - uC.xz; float r = length(d), a = atan(d.x, d.y) / 6.28318;
          // hebras de nieve que salen del centro y se deshacen
          float n1 = texture2D(uNoise, vec2(a * 5.0 + r * 0.012, r * 0.055 - uP * 0.42)).r, n2 = texture2D(uNoise, vec2(a * 11.0 - r * 0.02, r * 0.10 - uP * 0.66)).g;
          float edge = 9.0 + 9.0 * texture2D(uNoise, vec2(a * 2.0, uP * 0.05)).r, q = n1 * 0.62 + n2 * 0.48; float k = uC.w * smoothstep(1.0, 6.0, r) * smoothstep(edge, edge * 0.35, r) * smoothstep(0.40, 0.66, q);
          if (k < 0.004) discard;
          vec3 c = vec3(0.93, 0.95, 0.99) * (uSkyCol * 0.80 + uBounce * 0.3 + uSunCol * treeShadow(vW, 0.003) * mix(0.42, 0.95, smoothstep(0.46, 0.70, q)) + uSkyCol * 0.22 + lamps(vW, vec3(0.0, 1.0, 0.0)));
          gl_FragColor = vec4(grade(applyFog(c, vW)), min(k * 0.62, 0.55));
        }` }), 18, 18, 6);
    this.group.add(this.shade.mesh, this.skim.mesh, this.wash.mesh);
  }
  /** Silueta vista desde el sol. Va antes de pintar la escena. */
  render(r: THREE.WebGLRenderer) {
    if (!this.shade.mesh.visible) return;
    const old = r.getRenderTarget(); r.setRenderTarget(this.rt); r.render(this.scene, this.cam); r.setRenderTarget(old);
  }
  update(dt: number, h: Heli, spray: Spray, eye: THREE.Vector3) {
    const p = h.pos, near = Math.hypot(eye.x - p.x, eye.z - p.z);
    // ---- sombra: solo hace falta fuera del aparcamiento (allí manda el mapa fijo)
    const on = this.craft.real ? !h.atBase && near < 420 : false; this.shade.mesh.visible = on;
    if (on) {
      let t = 0; for (let i = 0; i < 6; i++) { const y = this.w.height(clamp(p.x - SUN_DIR.x * t, -380, 380), clamp(p.z - SUN_DIR.z * t, -1370, 92)); t = damp(t, (p.y + 1 - y) / SUN_DIR.y, 1.2, 1); }
      const gx = p.x - SUN_DIR.x * t, gz = p.z - SUN_DIR.z * t, l = Math.hypot(SUN_DIR.x, SUN_DIR.z);
      // malla alargada en la dirección del sol
      this.shade.lay(gx, gz, SUN_DIR.z / l, -SUN_DIR.x / l);
      this.hold.position.copy(h.root.position); this.hold.quaternion.copy(h.root.quaternion);
      const c = this.cam; c.position.set(p.x, p.y + 1.5, p.z).addScaledVector(SUN_DIR, 16); c.lookAt(p.x, p.y + 1.5, p.z); c.updateMatrixWorld();
      this.M.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
      this.uS.uSoft.value = 0.004 + t * 0.0045 / R; this.uS.uK.value = smoothstep(130, 25, t) * 0.92 + 0.08;
    }
    // ---- chorro del rotor: depende de la potencia y de la altura, y desaparece por encima de 20 m
    const agl = h.agl, want = this.craft.real || h.rpm > 0 ? h.rpm ** 2 * smoothstep(0.12, 0.95, h.load) * smoothstep(19, 1.8, agl) : 0;
    this.k = damp(this.k, want, 1.8, dt); const k = this.k; this.flow += dt * (0.4 + 0.6 * h.rpm);
    const pad = this.w.onPad(p.x, p.z), seen = k > 0.02 && near < 190; this.skim.mesh.visible = seen; this.craft.dust = k * this.wash.loose * (pad ? 0.5 : 1);
    (G.uWash.value as THREE.Vector4).set(p.x, p.y, p.z, near < 190 ? k : 0); this.wash.update(dt, p.x, p.y, p.z, k, agl, pad ? 0.55 : 1, near); if (!seen) return;
    this.skim.lay(p.x, p.z); this.uW.uC.value.set(p.x, 0, p.z, k * (pad ? 0.62 : 1) * (0.5 + 0.5 * this.wash.loose)); this.uW.uP.value = this.flow;
    // granos sueltos, rápidos y rasantes
    this.acc += dt * k * (pad ? 0.6 : 1) * spray.size * 0.12; const nn = Math.min(8, this.acc | 0); this.acc -= Math.floor(this.acc);
    for (let i = 0; i < nn; i++) {
      const a = Math.random() * 6.283, r = 3.6 + Math.random() * 7 + (pad ? 3.2 : 0), c = Math.cos(a), s = Math.sin(a), x = p.x + c * r, z = p.z + s * r, v = (8 + Math.random() * 8) * (0.4 + 0.6 * k), y = this.w.height(x, z);
      if (!this.w.onPad(x, z)) spray.puff(x, y + 0.06, z, c * v, 0.5 + Math.random() * 1.4, s * v, 0.012 + Math.random() * 0.026, 0.5 + Math.random() * 0.5, 0.8 * k, 1);
    }
  }
}
