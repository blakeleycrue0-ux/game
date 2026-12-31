/**
 * Nieve levantada por el rotor. Cada copo grande es una nube blanda que se mueve dentro del flujo real de un rotor
 * cerca del suelo: el aire baja, sale hacia los lados pegado a la nieve, se frena y sube en un frente a unos doce
 * metros, y una parte vuelve por arriba. El campo se calcula aparte y las nubes solo lo siguen con su inercia.
 */
import * as THREE from 'three';
import { clamp, damp, smoothstep } from '../core/math';
import { noise2 } from '../core/noise';
import { shader, SHADOWS } from '../shaders';
import type { World } from '../world/ground';

const bell = (x: number, c: number, w: number) => Math.exp(-(((x - c) / w) ** 2));
export class Wash {
  readonly mesh: THREE.Mesh; private n: number; private p: Float32Array; private v: Float32Array; private a: Float32Array; private life: Float32Array; private span: Float32Array; private base: Float32Array;
  private iP: THREE.InstancedBufferAttribute; private iA: THREE.InstancedBufferAttribute; private head = 0; private acc = 0; private t = 0; alive = 0;
  /** nieve suelta que queda por levantar donde está ahora */ loose = 1; private at = new THREE.Vector2(1e9, 0);
  constructor(private w: World, cap: number) {
    this.n = cap; const F = (k: number) => new Float32Array(cap * k); this.p = F(4); this.v = F(4); this.a = F(4); this.life = F(1); this.span = F(1); this.base = F(1);
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.iP = new THREE.InstancedBufferAttribute(this.p, 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute; this.iA = new THREE.InstancedBufferAttribute(this.a, 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    g.setAttribute('iP', this.iP); g.setAttribute('iA', this.iA); g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, shader({ transparent: true, depthWrite: false,
      vertex: /* glsl */ `
        attribute vec4 iP, iA; varying vec2 vQ; varying vec4 vA; varying vec3 vW; varying float vD;
        void main(){
          vQ = position.xy; vA = iA; vec4 mv = viewMatrix * vec4(iP.xyz, 1.0); vD = -mv.z;
          float c = cos(iA.y), s = sin(iA.y); mv.xy += mat2(c, s, -s, c) * position.xy * iP.w * vec2(1.25, 0.9);
          vW = (inverse(viewMatrix) * mv).xyz; gl_Position = iA.x <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv;
        }`,
      fragment: SHADOWS + /* glsl */ `
        varying vec2 vQ; varying vec4 vA; varying vec3 vW; varying float vD;
        void main(){
          float r = length(vQ); if (r > 1.0) discard;
          // dos octavas de ruido que giran con la nube: bordes deshilachados, no discos
          float n = texture2D(uNoise, vQ * 0.085 + vA.z).r * 0.62 + texture2D(uNoise, vQ * 0.23 + vA.z * 1.7).g * 0.38;
          float d = smoothstep(1.0, 0.05, r + (n - 0.5) * 1.35), a = vA.x * d;
          // se funde con el suelo y con la cámara en lugar de cortarse
          a *= smoothstep(-0.10, 0.75, vW.y - vA.w) * smoothstep(0.6, 3.5, vD);
          if (a < 0.004) discard;
          vec3 V = normalize(cameraPosition - vW); float sh = treeShadow(vW, 0.003), back = pow(max(dot(-V, uSunDir), 0.0), 4.0);
          vec2 L = normalize((viewMatrix * vec4(uSunDir, 0.0)).xy + 1e-3);
          float lit = clamp(0.52 + 0.55 * dot(vQ, L) + (n - 0.5) * 1.7, 0.0, 1.0), thick = d * vA.x;
          // cara al sol, blanca; dentro y debajo, azul: eso es lo que da volumen sobre una pista también blanca
          vec3 c = vec3(0.93, 0.955, 1.0) * (uSkyCol * mix(0.62, 0.86, lit) + uBounce * 0.30 + uSunCol * sh * (mix(0.12, 0.80, lit) * (1.0 - 0.25 * thick) + 0.75 * back * (1.0 - thick)) + lamps(vW, vec3(0.0, 1.0, 0.0)) * 1.1);
          gl_FragColor = vec4(grade(applyFog(c, vW)), a);
        }` }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 58; this.mesh.visible = false;
  }
  /** `k` fuerza del chorro 0..1 en el suelo, `agl` altura de los patines. */
  update(dt: number, x: number, y: number, z: number, k: number, agl: number, pad: number, near: number) {
    this.t += dt; if (Math.hypot(x - this.at.x, z - this.at.y) > 9) { this.at.set(x, z); this.loose = 1; }
    this.loose = damp(this.loose, 0.42, 0.05 * k, dt); // lo que ya ha volado no vuelve a volar
    const gy = this.w.height(clamp(x, -380, 380), clamp(z, -1370, 92)), V = 15 * k, on = k > 0.02 && near < 260;
    if (on) {
      this.acc = Math.min(this.acc + dt * this.n * 0.40 * Math.pow(k, 1.3) * this.loose * pad, 40);
      while (this.acc >= 1) {
        this.acc--; const i = this.head++ % this.n, o = i * 4, a = Math.random() * 6.283, gust = 0.55 + 0.45 * noise2(Math.cos(a) * 2.2 + this.t * 0.9, Math.sin(a) * 2.2), r = 3.2 + 7.5 * Math.sqrt(Math.random()) + (pad < 1 ? 4 : 0), X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r, Y = this.w.height(X, Z);
        if (this.w.onPad(X, Z)) continue; const s = 0.35 + Math.random() * 0.75, big = Math.random() < 0.30 ? 1.7 : 1;
        this.p.set([X, Y + 0.15 + Math.random() * 0.3, Z, s * big], o); this.v.set([Math.cos(a) * V * 0.5, 0.2, Math.sin(a) * V * 0.5, 0.6 + Math.random() * 0.8], o); this.a.set([0, Math.random() * 6.28, Math.random(), Y], o);
        this.life[i] = this.span[i] = 1.5 + Math.random() * 2.3; this.base[i] = (0.20 + 0.34 * Math.random()) * clamp(0.35 + gust, 0.2, 1) * smoothstep(0, 0.35, k);
      }
    }
    let live = 0, top = 0; const H = 3.4 + Math.min(agl, 8) * 0.25;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue; const o = i * 4; if ((this.life[i] -= dt) <= 0) { this.a[o] = 0; continue; } live++; top = i;
      const P = this.p, dx = P[o] - x, dz = P[o + 2] - z, r = Math.hypot(dx, dz) || 1e-3, h = Math.max(0, P[o + 1] - this.a[o + 3]), nx = dx / r, nz = dz / r;
      // campo del rotor: chorro a ras de suelo, frente que sube y retorno por arriba
      const jet = V * smoothstep(0.5, 4.5, r) / (1 + (r / 11) ** 2) * Math.exp(-h / 1.25), ret = -V * 0.24 * bell(h, H, 1.7) * bell(r, 10, 5), up = V * 0.36 * bell(r, 11.5, 4.2) * Math.exp(-h / 3.6) - V * 0.30 * bell(r, 4, 3) * smoothstep(0.8, 3, h);
      const q = 0.33, tx = noise2(P[o] * q + this.t * 0.8, P[o + 2] * q) * (0.5 + V * 0.13), tz = noise2(P[o] * q, P[o + 2] * q - this.t * 0.8 + 31) * (0.5 + V * 0.13), ty = noise2(P[o] * 0.4 + 9, this.t * 1.1 + P[o + 2] * 0.4) * (0.2 + V * 0.07);
      const f = 1 - Math.exp(-dt * 3.4); this.v[o] += (nx * (jet + ret) + tx + 0.7 - this.v[o]) * f; this.v[o + 1] += (up + ty - 0.32 - this.v[o + 1]) * f; this.v[o + 2] += (nz * (jet + ret) + tz + 0.3 - this.v[o + 2]) * f;
      P[o] += this.v[o] * dt; P[o + 1] += this.v[o + 1] * dt; P[o + 2] += this.v[o + 2] * dt; if ((i + this.head) % 4 === 0) this.a[o + 3] = this.w.height(clamp(P[o], -380, 380), clamp(P[o + 2], -1370, 92)); if (P[o + 1] < this.a[o + 3] + 0.05) P[o + 1] = this.a[o + 3] + 0.05;
      P[o + 3] += dt * this.v[o + 3] * (0.55 + 0.35 * P[o + 3] * 0.6); this.a[o + 1] += dt * (this.a[o + 2] - 0.5) * 1.6;
      const e = 1 - this.life[i] / this.span[i]; this.a[o] = this.base[i] * smoothstep(0, 0.14, e) * (1 - smoothstep(0.45, 1, e)) / (1 + 0.20 * P[o + 3]);
    }
    void y; void gy; this.alive = live; this.mesh.visible = live > 0; (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = Math.max(top + 1, live ? 1 : 0); this.iP.needsUpdate = this.iA.needsUpdate = live > 0;
  }
}
