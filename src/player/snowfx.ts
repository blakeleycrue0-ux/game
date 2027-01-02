/** Huellas de esquí y nieve proyectada. */
import * as THREE from 'three';
import { clamp01, lerp, rng, smoothstep } from '../core/math';
import { shader, SHADOWS, SNOW } from '../shaders';
import type { HeightField } from '../world/terrain';
import type { SkierPhysics } from './physics';
import type { Rig } from './rig';
import { FINISH_Z, pisteAt } from '../world/layout';

const SEQ = { uSeq: { value: 0 }, uCap: { value: 1 } };
const trackMaterial = () => shader({
  transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, side: THREE.DoubleSide, uniforms: SEQ,
  vertex: /* glsl */ `
    attribute vec4 aT; attribute vec3 aS; uniform float uSeq, uCap; varying vec3 vW, vS; varying vec4 vT; varying float vF;
    void main(){ vW = position; vT = aT; vS = vec3(aS.x, 0.0, aS.z); vF = aS.y < 0.0 ? 1.0 : smoothstep(uCap, uCap * 0.62, uSeq - aS.y); // las más viejas se borran poco a poco
      gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
  fragment: SHADOWS + SNOW + /* glsl */ `
    varying vec3 vW, vS; varying vec4 vT; varying float vF; // u, longitud, profundidad, derrape
    void main(){
      float u = vT.x, au = abs(u);
      float dist = distance(cameraPosition, vW);
      // perfil: canal hundido con cordón a los lados
      float w = 0.62;
      float wall = exp(-pow((au - w) / 0.16, 2.0));
      float rim = exp(-pow((au - 0.86) / 0.10, 2.0));
      float n = texture2D(uNoise, vec2(u * 0.11, vT.y * 0.09)).g - 0.5;
      float sk = smoothstep(0.30, 0.95, vT.w);
      // derrape: el canto deja peldaños cruzados y un cordón ancho y deshecho, no un carril
      float scr = texture2D(uNoise, vec2(u * 0.16 + vT.y * 0.05, vT.y * 0.30)).g - 0.5, lump = texture2D(uNoise, vec2(u * 0.35, vT.y * 0.30)).r - 0.5;
      vec3 S = normalize(vS);
      vec3 dx = dFdx(vW), dy = dFdy(vW);
      vec3 N = normalize(cross(dx, dy)); if (N.y < 0.0) N = -N;
      float tilt = sign(u) * (-wall * 1.15 + rim * 0.5) * vT.z + n * 0.63;
      tilt *= 1.0 - 0.75 * sk; float ax = scr * sk * 0.95 * smoothstep(1.0, 0.5, au);
      N = normalize(N + S * (tilt + lump * sk * 0.55) + cross(N, S) * (n * 0.5 + ax));
      float inside = 1.0 - smoothstep(w - 0.1, w + 0.12, au);
      float ao = 1.0 - inside * 0.36 * vT.z;
      float sh = min(treeShadow(vW, 0.0016), skierShadow(vW, 0.002));
      vec3 c = snowLight(N, normalize(cameraPosition - vW), vW, sh, ao, dist);
      c *= mix(1.0, 0.94, inside * vT.z);
      float a = (1.0 - smoothstep(mix(0.82, 0.55, sk), 1.0, au + n * mix(0.22, 0.9, sk))) * clamp(vT.z * 1.5, 0.0, 1.0) * vF; if (a < 0.01) discard;
      a *= 1.0 - smoothstep(60.0, 190.0, dist) * 0.6;
      gl_FragColor = vec4(grade(applyFog(c, vW)), a);
    }`,
});

class Ribbon {
  readonly mesh: THREE.Mesh;
  private pos: THREE.BufferAttribute; private t: THREE.BufferAttribute; private s: THREE.BufferAttribute;
  n = 0;
  constructor(readonly cap: number, mat: THREE.Material, readonly dynamic: boolean) {
    const g = new THREE.BufferGeometry(), u = dynamic ? THREE.DynamicDrawUsage : THREE.StaticDrawUsage;
    // 2 columnas por segmento, 4 filas de vértices: el canal necesita interpolar bien
    this.pos = new THREE.BufferAttribute(new Float32Array(cap * 12), 3).setUsage(u);
    this.t = new THREE.BufferAttribute(new Float32Array(cap * 16), 4).setUsage(u);
    this.s = new THREE.BufferAttribute(new Float32Array(cap * 12), 3).setUsage(u);
    g.setAttribute('position', this.pos); g.setAttribute('aT', this.t); g.setAttribute('aS', this.s);
    const ix = new Uint32Array(cap * 6);
    for (let i = 0; i < cap; i++) ix.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6);
    g.setIndex(new THREE.BufferAttribute(ix, 1));
    g.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.renderOrder = 30;
  }
  quad(a: Edge, b: Edge) {
    const i = this.n % this.cap;
    const P = this.pos.array as Float32Array, T = this.t.array as Float32Array, S = this.s.array as Float32Array;
    [a, b].forEach((e, k) => {
      const o = i * 12 + k * 6, q = i * 16 + k * 8;
      P[o] = e.lx; P[o + 1] = e.ly; P[o + 2] = e.lz; P[o + 3] = e.rx; P[o + 4] = e.ry; P[o + 5] = e.rz;
      T.set([-1, e.d, e.depth, e.skid, 1, e.d, e.depth, e.skid], q);
      const q2 = this.dynamic ? this.n : -1; S.set([e.sx, q2, e.sz, e.sx, q2, e.sz], o);
    });
    this.pos.addUpdateRange(i * 12, 12); this.t.addUpdateRange(i * 16, 16); this.s.addUpdateRange(i * 12, 12);
    this.n++;
  }
  flush() {
    if (this.dynamic) { SEQ.uSeq.value = this.n; SEQ.uCap.value = this.cap; }
    this.pos.needsUpdate = this.t.needsUpdate = this.s.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, Math.min(this.n, this.cap) * 6);
  }
  clear() { this.n = 0; this.mesh.geometry.setDrawRange(0, 0); }
}
interface Edge { lx: number; ly: number; lz: number; rx: number; ry: number; rz: number; sx: number; sz: number; d: number; depth: number; skid: number }

function edgeAt(f: HeightField, x: number, z: number, dx: number, dz: number, half: number, d: number, depth: number, skid: number): Edge {
  // dx,dz: lateral unitario
  const lx = x - dx * half, lz = z - dz * half, rx = x + dx * half, rz = z + dz * half;
  return { lx, ly: f.height(lx, lz) + 0.012, lz, rx, ry: f.height(rx, rz) + 0.012, rz, sx: dx, sz: dz, d, depth, skid };
}

export class Tracks {
  readonly group = new THREE.Group();
  private rib: Ribbon;
  private last: (Edge | null)[] = [null, null];
  private lp = [new THREE.Vector3(), new THREE.Vector3()];
  private dist = 0;

  constructor(private f: HeightField) {
    const mat = trackMaterial();
    this.rib = new Ribbon(11000, mat, true);
    this.group.add(this.rib.mesh, this.older(mat));
  }

  /** Huellas de otros esquiadores: la montaña ya está vivida. */
  private older(mat: THREE.Material) {
    const r = rng(71), rib = new Ribbon(24000, mat, false), f = this.f;
    for (let k = 0; k < 30; k++) {
      const wild = k > 21;
      let z = wild ? lerp(-20, -900, r()) : lerp(8, -1000, r());
      const end = Math.max(FINISH_Z - 30, z - lerp(150, 380, r())), wl = lerp(20, 46, r()), amp = wl * lerp(0.07, wild ? 0.14 : 0.17, r());
      const o0 = (r() - 0.5) * 1.3, side = r() < 0.5 ? -1 : 1, ph = r() * 6;
      const line = (q: number) => {
        const [c, h] = pisteAt(q);
        return c + (wild ? side * (h + 11) : o0 * (h - 4)) + Math.sin((q / wl) * 2 * Math.PI + ph) * amp;
      };
      const prev: (Edge | null)[] = [null, null];
      let d = 0;
      let step = 0.8;
      for (; z > end; z -= step) {
        const x = line(z), tx = line(z - 0.6) - line(z + 0.6), l = Math.hypot(tx, 1.2), dx = 1.2 / l, dz = tx / l;
        d += (step * l) / 1.2;
        step = 0.96 / l; // paso constante a lo largo del arco: curvas sin esquinas
        const tr = Math.abs(tx) / l, g = f.groomAt(x, z);
        if (f.edgeAt(x, z) > 16) { prev[0] = prev[1] = null; continue; }
        for (const i of [0, 1]) {
          const s = (i ? 1 : -1) * 0.16;
          const e = edgeAt(f, x + dx * s, z + dz * s, dx, dz, lerp(0.17, 0.10, g) + tr * 0.05, d, lerp(0.85, 0.42, g) * smoothstep(0, 9, Math.min(d, (z - end) * 1.2)), tr * 0.6);
          if (prev[i]) rib.quad(prev[i]!, e);
          prev[i] = e;
        }
      }
    }
    rib.flush();
    return rib.mesh;
  }

  clear() { this.rib.clear(); this.last = [null, null]; this.slots.clear(); }
  private slots = new Map<string, { e: Edge; x: number; z: number; d: number }>();
  /** Huella continua de cualquier cosa (oruga, camilla, otros esquiadores). `null` corta el trazo. */
  trail(id: string, x: number, z: number, vx: number, vz: number, half: number, depth: number, gap = 0.35) {
    const l = this.slots.get(id), moved = l ? Math.hypot(x - l.x, z - l.z) : 0;
    if (l && moved < gap) return;
    const d = (l?.d ?? 0) + moved, n = Math.hypot(vx, vz) || 1, e = edgeAt(this.f, x, z, -vz / n, vx / n, half, d, depth, 0.15);
    if (l && moved < 3) { this.rib.quad(l.e, e); this.rib.flush(); }
    this.slots.set(id, { e, x, z, d });
  }
  cut(id: string) { this.slots.delete(id); }
  /** Pisada suelta de bota. */
  print(x: number, z: number, h: number) {
    const s = Math.sin(h), c = -Math.cos(h), e = (o: number) => edgeAt(this.f, x + s * o, z + c * o, -c, s, 0.085, o, 0.8, 0);
    this.rib.quad(e(-0.155), e(-0.035)); this.rib.quad(e(-0.02), e(0.165)); this.rib.flush();
  }

  update(p: SkierPhysics, rig: Rig) {
    const on = p.mode === 'ski';
    let any = false;
    for (const i of [0, 1]) {
      const k = rig.ski[i];
      if (!on || p.speed < 0.25) { if (!on) this.last[i] = null; continue; }
      const moved = Math.hypot(k.pos.x - this.lp[i].x, k.pos.z - this.lp[i].z);
      if (this.last[i] && moved < 0.3) continue;
      // anchura = proyección del esquí perpendicular a la marcha
      const vx = p.vel.x / p.speed, vz = p.vel.z / p.speed;
      const cross = Math.abs(k.fwd.x * vz - k.fwd.z * vx);
      const half = lerp(0.150, 0.098, p.groom) * (1 - 0.35 * p.ice) + cross * 0.66;
      this.dist += moved * 0.5;
      const load = clamp01(0.55 + Math.sign(rig.edgeAngle) * (i ? -1 : 1) * Math.abs(rig.edgeAngle) * 0.7);
      const e = edgeAt(this.f, k.pos.x, k.pos.z, -vz, vx, half, this.dist, lerp(1.0, 0.70, p.groom) * lerp(0.6, 1, load) * (1 - 0.62 * p.ice) * clamp01(0.35 + 0.65 * p.load), clamp01(cross * 2));
      if (this.last[i] && moved < 3) this.rib.quad(this.last[i]!, e);
      this.last[i] = e;
      this.lp[i].copy(k.pos);
      any = true;
    }
    if (any) this.rib.flush();
  }
}

/** Partículas de nieve: cúmulos blandos que nacen en el canto exterior. */
export class Spray {
  readonly mesh: THREE.Mesh;
  private n: number;
  private p: Float32Array; private v: Float32Array; private a: Float32Array;
  private iP: THREE.InstancedBufferAttribute; private iA: THREE.InstancedBufferAttribute;
  private head = 0; private acc = 0;

  constructor(cap: number, private f: { height(x: number, z: number): number }) {
    this.n = cap;
    this.p = new Float32Array(cap * 4); this.v = new Float32Array(cap * 4); this.a = new Float32Array(cap * 4);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.iP = new THREE.InstancedBufferAttribute(this.p, 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    this.iA = new THREE.InstancedBufferAttribute(this.a, 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    g.setAttribute('iP', this.iP); g.setAttribute('iA', this.iA);
    g.instanceCount = cap;
    this.mesh = new THREE.Mesh(g, shader({
      transparent: true, depthWrite: false,
      vertex: /* glsl */ `
        attribute vec4 iP, iA; varying vec2 vQ; varying vec4 vA; varying vec3 vW; uniform vec3 uFocus;
        void main(){
          vQ = position.xy; vA = iA; vW = iP.xyz;
          float c = cos(iA.y), s = sin(iA.y);
          vec2 q = mat2(c, s, -s, c) * position.xy * iP.w;
          vec4 mv = viewMatrix * vec4(iP.xyz, 1.0);
          // la nube no tapa al esquiador ni se pega a la cámara: se aclara en el cono de visión
          if (iA.w < 0.5) { vec3 d = uFocus - cameraPosition, k = iP.xyz - cameraPosition; float L = max(length(d), 0.1), t = dot(k, d) / L, r = length(k - d / L * t);
            float cone = (1.0 - smoothstep(L - 0.5, L + 0.5, t)) * (1.0 - smoothstep(0.7 + iP.w, 1.9 + iP.w, r)) * step(L, 14.0); vA.x *= (1.0 - cone * mix(0.22, 0.88, smoothstep(-0.75, -0.05, iP.y + iP.w * 0.6 - uFocus.y))) * smoothstep(0.8, 3.2, length(k)); }
          mv.xy += q;
          gl_Position = iA.x <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv;
        }`,
      fragment: SHADOWS + /* glsl */ `
        varying vec2 vQ; varying vec4 vA; varying vec3 vW;
        void main(){
          float r = length(vQ); if (r > 1.0) discard;
          // vA: opacidad, rotación, semilla, grano (1 = grumo, 0 = nube)
          float n = texture2D(uNoise, vQ * mix(0.10, 0.045, vA.w) + vA.z).r;
          float a = vA.x * smoothstep(1.0, mix(0.0, 0.45, vA.w), r + (n - 0.5) * mix(1.5, 0.7, vA.w));
          if (a < 0.004) discard;
          vec3 V = normalize(cameraPosition - vW);
          float sh = treeShadow(vW, 0.003);
          float back = pow(max(dot(-V, uSunDir), 0.0), 3.0);
          // volumen: canto iluminado hacia el sol, vientre en sombra azul
          float lit = 0.5 + 0.5 * dot(vQ, normalize((viewMatrix * vec4(uSunDir, 0.0)).xy + 1e-3)) + (n - 0.5) * 1.2;
          lit = clamp(lit, 0.0, 1.0); vec3 c = vec3(0.94, 0.96, 1.0) * (uSkyCol * mix(0.60, 0.84, lit) + uBounce * 0.32 + uSunCol * sh * (mix(0.14, 0.80, lit) + 0.7 * back) + lamps(vW, vec3(0.0, 1.0, 0.0)));
          gl_FragColor = vec4(grade(applyFog(c, vW)), a);
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 60;
  }
  get size() { return this.n; }
  clear() { this.a.fill(0); this.iA.needsUpdate = true; }

  private emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, alpha: number, grain: number) {
    const i = this.head++ % this.n;
    this.p.set([x, y, z, size], i * 4);
    this.v.set([vx, vy, vz, life], i * 4);
    this.a.set([alpha, Math.random() * 6.28, Math.random(), grain], i * 4);
    this.base[i] = alpha; this.max[i] = life; this.grow[i] = grain > 0.5 ? 0.15 : 1.5;
  }
  private base = new Float32Array(4000); private max = new Float32Array(4000); private grow = new Float32Array(4000);

  puff(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, alpha: number, grain = 0) { this.emit(x, y, z, vx, vy, vz, size, life, alpha, grain); }

  burst(x: number, y: number, z: number, vel: { x: number; y: number; z: number }, power: number) {
    const n = Math.min(110, 20 + power * 9);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, s = Math.random() * (1.2 + power * 0.25), g = Math.random() < 0.45 ? 1 : 0;
      this.emit(x + Math.cos(a) * 0.3, y + 0.05 + Math.random() * 0.3, z + Math.sin(a) * 0.3, vel.x * 0.45 + Math.cos(a) * s, 0.6 + Math.random() * (1 + power * 0.17), vel.z * 0.45 + Math.sin(a) * s,
        g ? 0.02 + Math.random() * 0.035 : 0.2 + Math.random() * 0.35, 0.5 + Math.random() * 0.8, g ? 0.9 : 0.34, g);
    }
  }

  update(dt: number, p: SkierPhysics, rig: Rig) {
    const v = p.speed, on = p.mode === 'ski' && v > 1.2;
    if (p.landed > 1.2) this.burst(p.pos.x, p.pos.y, p.pos.z, p.vel, p.landed * 1.2);
    if (p.crashed) this.burst(p.pos.x, p.pos.y, p.pos.z, p.vel, p.crashed);
    if (p.brush > 0.05 && v > 2 && Math.random() < dt * 30) {
      // nieve que cae de las ramas al rozarlas
      for (let i = 0; i < 5; i++) this.emit(p.pos.x + (Math.random() - 0.5) * 1.4, p.pos.y + 0.8 + Math.random() * 1.6, p.pos.z + (Math.random() - 0.5) * 1.4,
        p.vel.x * 0.3, -0.2, p.vel.z * 0.3, 0.14 + Math.random() * 0.22, 0.6 + Math.random() * 0.7, 0.4, Math.random() < 0.3 ? 1 : 0);
    }
    if (on || (p.mode === 'fall' && v > 1.5)) {
      const powder = 1 - p.groom, carve = Math.abs(rig.edgeAngle) * smoothstep(5, 14, v);
      const soft = 1 - 0.7 * p.ice, rate = p.mode === 'fall' ? 170 : (820 * p.skid * smoothstep(1, 10, v) + 360 * carve + powder * 260 * smoothstep(3, 14, v) + 12 * smoothstep(7, 18, v)) * soft;
      this.acc = Math.min(this.acc + rate * dt, 36);
      // la nieve sale hacia fuera de la curva (o hacia delante en la frenada)
      const ux = p.vel.x / v, uz = p.vel.z / v, out = -Math.sign(p.brake > 0.3 && v > 5 ? 0 : rig.edgeAngle);
      while (this.acc >= 1) {
        this.acc--;
        const i = Math.random() < 0.5 ? 0 : 1, k = rig.ski[i], s = (Math.random() - 0.42) * 1.5;
        const x = k.pos.x - k.fwd.x * s, z = k.pos.z - k.fwd.z * s, y = this.f.height(x, z) + 0.03;
        const e = 0.35 + 0.65 * Math.random(), side = out * e * (1.0 + 2.6 * p.skid + 2.0 * carve) + (Math.random() - 0.5) * 0.8;
        const fw = v * lerp(0.22, 0.62, p.brake) * e;
        const up = (0.35 + 2.3 * p.skid + 1.7 * carve + powder * 1.0) * e * smoothstep(0, 11, v) * 1.25 + 0.15;
        const grain = Math.random() < lerp(0.38, 0.62, p.groom) ? 1 : 0;
        this.emit(x, y, z, ux * fw - uz * side, up + p.vel.y * 0.3, uz * fw + ux * side, grain ? 0.010 + Math.random() * 0.022 : lerp(0.10, 0.34, Math.random()) * (0.6 + 0.7 * p.skid + 0.35 * carve + 0.4 * powder),
          grain ? 0.4 + Math.random() * 0.4 : 0.45 + Math.random() * 0.65, grain ? 0.95 : lerp(0.22, 0.55, clamp01(p.skid + carve * 0.6 + powder * 0.6)), grain);
      }
    }
    for (let i = 0; i < this.n; i++) {
      if (this.v[i * 4 + 3] <= 0) continue;
      const o = i * 4, life = (this.v[o + 3] -= dt);
      if (life <= 0) { this.a[o] = 0; continue; }
      const cloud = this.a[o + 3] < 0.5, k = Math.exp(-(cloud ? 2.8 : 0.7) * dt);
      this.v[o] *= k; this.v[o + 2] *= k;
      this.v[o + 1] = this.v[o + 1] * k - (cloud ? 1.6 : 8.5) * dt;
      this.p[o] += this.v[o] * dt; this.p[o + 1] += this.v[o + 1] * dt; this.p[o + 2] += this.v[o + 2] * dt;
      this.p[o + 3] += this.grow[i] * dt * (cloud ? this.p[o + 3] * 0.9 + 0.05 : 0);
      this.a[o] = this.base[i] * smoothstep(0, 0.6, life / this.max[i]);
    }
    this.iP.needsUpdate = this.iA.needsUpdate = true;
  }
}

/** Polvo de diamante: copos diminutos que dan referencia de velocidad. Todo en GPU. */
export function makeFlakes(n: number) {
  const g = new THREE.InstancedBufferGeometry(), r = rng(9), s = new Float32Array(n * 4).map(() => r());
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('iS', new THREE.InstancedBufferAttribute(s, 4));
  g.instanceCount = n;
  const m = new THREE.Mesh(g, shader({
    transparent: true, depthWrite: false,
    vertex: /* glsl */ `
      attribute vec4 iS; uniform float uTime, uStorm; uniform vec3 uWind, uEyeV; varying vec2 vQ; varying float vA; varying vec3 vW; uniform vec4 uRoof[12]; uniform vec2 uRoofY[12];
      void main(){
        if (iS.w > 0.34 + uStorm && uStorm < 0.66) { gl_Position = vec4(2.0); vA = 0.0; vQ = vec2(0.0); vW = vec3(0.0); return; }
        vec3 box = vec3(26.0, 12.0, 26.0);
        vec3 p = iS.xyz * box + vec3(uTime * 0.5 + uWind.x + sin(uTime * 0.7 + iS.w * 40.0) * 0.4, -uTime * (0.35 + iS.w * 0.4) - uWind.y, uTime * 0.25 + uWind.z);
        p = mod(p - cameraPosition, box) - box * 0.5 + cameraPosition;
        for (int i = 0; i < 12; i++) { vec4 r = uRoof[i]; if (p.x > r.x && p.z > r.y && p.x < r.z && p.z < r.w && p.y > uRoofY[i].x && p.y < uRoofY[i].y) { gl_Position = vec4(2.0); vA = 0.0; vQ = vec2(0.0); vW = p; return; } }
        vec4 mv = viewMatrix * vec4(p, 1.0);
        float d = -mv.z;
        vA = smoothstep(0.8, 2.5, d) * smoothstep(13.0, 6.0, length(p - cameraPosition)) * (0.35 + 0.65 * fract(iS.w * 7.0 + uTime * 0.6)); vA = mix(vA, smoothstep(0.8, 2.5, d) * smoothstep(13.0, 6.0, length(p - cameraPosition)), uStorm);
        vQ = position.xy; vW = p;
        float sz = (0.006 + 0.008 * iS.w) * (1.0 + uStorm * 1.7); vec3 ev = mat3(viewMatrix) * uEyeV * 0.012; vec2 t2 = ev.xy + mv.xy / max(d, 0.5) * -ev.z; float tl = length(t2); vec2 ta = tl > 1e-4 ? t2 / tl : vec2(1.0, 0.0);
        mv.xy += ta * position.x * (sz + min(tl, 0.22)) + vec2(-ta.y, ta.x) * position.y * sz * (1.0 - 0.45 * smoothstep(0.0, 0.2, tl));
        gl_Position = projectionMatrix * mv;
      }`,
    fragment: SHADOWS + /* glsl */ `
      varying vec2 vQ; varying float vA; varying vec3 vW;
      void main(){
        float a = vA * smoothstep(1.0, 0.2, length(vQ)) * 0.8 * (0.35 + 0.65 * treeShadow(vW, 0.003));
        if (a < 0.01) discard;
        gl_FragColor = vec4(1.0, 1.0, 1.0, a);
      }`,
  }));
  m.frustumCulled = false;
  m.renderOrder = 61;
  return m;
}
