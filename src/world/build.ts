/** Constructor de estructuras: acumula piezas en una sola malla con un material común (una llamada de dibujo). */
import * as THREE from 'three';
import { shader, SHADOWS, SNOW } from '../shaders';

/** Materiales del sombreador común. */
export const M = { paint: 0, boards: 1, planks: 2, concrete: 3, metal: 4, snow: 5, light: 6, fabric: 7, sign: 8, floor: 9, gloss: 10, stone: 11, glass: 12, rubber: 13, plaster: 14, heli: 15, sled: 16, /** ventana con habitación simulada: uv en metros, color = (semilla, ancho/4, alto/4) */ room: 17 } as const;
export type P3 = [number, number, number];
export interface Aabb { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number }
type Uv = [number, number, number, number];

export class Builder {
  private p: number[] = []; private n: number[] = []; private c: number[] = []; private u: number[] = []; private ix: number[] = [];
  /** colisiones para quien va a pie y para la cámara */
  readonly solid: Aabb[] = [];
  private col = new THREE.Color();
  private m = new THREE.Matrix4();
  private nm = new THREE.Matrix3();
  private v = new THREE.Vector3();

  /** transforma las piezas siguientes */
  at(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) { this.m.compose(this.v.set(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(1, 1, 1)); this.nm.setFromMatrix4(this.m); return this; }

  vert(p: P3, n: P3, col: number, mat: number, uv: [number, number] = [0, 0]) {
    this.v.set(...p).applyMatrix4(this.m); this.p.push(this.v.x, this.v.y, this.v.z);
    this.v.set(...n).applyMatrix3(this.nm).normalize(); this.n.push(this.v.x, this.v.y, this.v.z);
    this.col.set(col); this.c.push(this.col.r, this.col.g, this.col.b, mat); this.u.push(...uv);
    return this.p.length / 3 - 1;
  }
  tri(a: number, b: number, c: number) { this.ix.push(a, b, c); }

  /** cuadrilátero antihorario visto desde fuera */
  quad(a: P3, b: P3, c: P3, d: P3, mat: number, col: number, uv: Uv = [0, 0, 1, 1]) {
    const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    const n: P3 = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
    const [u0, v0, u1, v1] = uv, i = this.vert(a, n, col, mat, [u0, v0]);
    this.vert(b, n, col, mat, [u1, v0]); this.vert(c, n, col, mat, [u1, v1]); this.vert(d, n, col, mat, [u0, v1]);
    this.ix.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  /** ventana con habitación simulada, antihoraria desde fuera */
  room(a: P3, b: P3, c: P3, d: P3, seed: number) { const w = Math.hypot(b[0] - a[0], b[2] - a[2]), h = d[1] - a[1]; this.quad(a, b, c, d, M.room, new THREE.Color().setRGB(seed, Math.min(1, w / 4), Math.min(1, h / 4), THREE.LinearSRGBColorSpace).getHex(), [0, 0, w, h]); }
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, mat: number, col: number, solid = false, skip = '') {
    const s = (k: string) => !skip.includes(k);
    if (s('t')) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], mat, col);
    if (s('b')) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], mat, col);
    if (s('s')) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], mat, col);
    if (s('n')) this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], mat, col);
    if (s('e')) this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], mat, col);
    if (s('w')) this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], mat, col);
    if (solid) this.solid.push({ x0, y0, z0, x1, y1, z1 });
  }
  /** caja con cantos suaves (chaflán) */
  rbox(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r: number, mat: number, col: number, solid = false) {
    const cx = (x0 + x1) / 2, w = (x1 - x0) / 2;
    this.loft([[z0, 0.55], [z0 + r * 0.35, 0.86], [z0 + r, 1], [z1 - r, 1], [z1 - r * 0.35, 0.86], [z1, 0.55]].map(([z, k]) => ({ z, x: cx, y: (y0 + y1) / 2, w: w - r * (1 - k) * 1.6, u: (y1 - y0) / 2 - r * (1 - k) * 1.6, d: (y1 - y0) / 2 - r * (1 - k) * 1.6, r })), mat, col, 16);
    if (solid) this.solid.push({ x0, y0, z0, x1, y1, z1 });
  }
  /** volumen a lo largo de Z: secciones con semiancho w, alto arriba u, abajo d y radio de esquina r (o elipse si falta) */
  loft(st: { z: number; x?: number; y: number; w: number; u: number; d: number; r?: number; c?: number; m?: number }[], mat: number, col: number, seg = 18, cap = true, paint?: (a: number, z: number) => [number, number] | null) {
    const ring = (s: (typeof st)[0], k: number): P3 => {
      const a = (k / seg) * Math.PI * 2 + Math.PI / seg, c = Math.cos(a), q = Math.sin(a), h = q > 0 ? s.u : s.d;
      if (s.r === undefined) return [(s.x ?? 0) + c * s.w, s.y + q * h, s.z];
      const e = 0.32, x = Math.sign(c) * Math.abs(c) ** e, y = Math.sign(q) * Math.abs(q) ** e, l = Math.max(Math.abs(x), Math.abs(y));
      return [(s.x ?? 0) + (x / Math.max(l, 0.92)) * s.w * 0.995, s.y + (y / Math.max(l, 0.92)) * h * 0.995, s.z];
    };
    const base: number[] = [];
    st.forEach((s, i) => {
      const a = st[Math.max(0, i - 1)], b = st[Math.min(st.length - 1, i + 1)];
      for (let k = 0; k < seg; k++) {
        const p = ring(s, k), l = ring(s, k - 1), r = ring(s, k + 1), f = ring(b, k), g = ring(a, k);
        const t = [r[0] - l[0], r[1] - l[1], 0], v = [f[0] - g[0], f[1] - g[1], f[2] - g[2]];
        const n: P3 = [t[1] * v[2] - t[2] * v[1], t[2] * v[0] - t[0] * v[2], t[0] * v[1] - t[1] * v[0]];
        const o = paint?.((k + 0.5) / seg, s.z);
        const id = this.vert(p, n, o ? o[0] : s.c ?? col, o ? o[1] : s.m ?? mat);
        if (!k) base.push(id);
      }
    });
    for (let i = 0; i < st.length - 1; i++) for (let k = 0; k < seg; k++) {
      const a = base[i] + k, b = base[i] + ((k + 1) % seg), c = base[i + 1] + k, d = base[i + 1] + ((k + 1) % seg);
      this.ix.push(a, b, c, b, d, c);
    }
    if (cap) for (const [i, dir] of [[0, -1], [st.length - 1, 1]] as const) {
      const s = st[i], c = this.vert([s.x ?? 0, s.y + (s.u - s.d) / 2, s.z], [0, 0, dir], s.c ?? col, s.m ?? mat), ids: number[] = [];
      for (let k = 0; k < seg; k++) ids.push(this.vert(ring(s, k), [0, 0, dir], s.c ?? col, s.m ?? mat));
      for (let k = 0; k < seg; k++) dir > 0 ? this.ix.push(c, ids[k], ids[(k + 1) % seg]) : this.ix.push(c, ids[(k + 1) % seg], ids[k]);
    }
  }
  /** tubo entre dos puntos */
  tube(a: P3, b: P3, r: number, mat: number, col: number, seg = 8, r2 = r, cap = true) {
    const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), up = Math.abs(d.y) > d.length() * 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const x = new THREE.Vector3().crossVectors(d, up).normalize(), y = new THREE.Vector3().crossVectors(x, d).normalize(), id: number[] = [];
    for (let k = 0; k <= seg; k++) {
      const t = (k / seg) * Math.PI * 2, n = x.clone().multiplyScalar(Math.cos(t)).addScaledVector(y, Math.sin(t)), nn: P3 = [n.x, n.y, n.z];
      id.push(this.vert([a[0] + n.x * r, a[1] + n.y * r, a[2] + n.z * r], nn, col, mat), this.vert([b[0] + n.x * r2, b[1] + n.y * r2, b[2] + n.z * r2], nn, col, mat));
    }
    for (let k = 0; k < seg; k++) this.ix.push(id[k * 2], id[k * 2 + 2], id[k * 2 + 1], id[k * 2 + 1], id[k * 2 + 2], id[k * 2 + 3]);
    if (cap) { const nd = d.clone().normalize(); for (const [e, s, rr] of [[a, -1, r], [b, 1, r2]] as const) {
      const c = this.vert(e, [nd.x * s, nd.y * s, nd.z * s], col, mat), q: number[] = [];
      for (let k = 0; k <= seg; k++) { const t = (k / seg) * Math.PI * 2; q.push(this.vert([e[0] + (x.x * Math.cos(t) + y.x * Math.sin(t)) * rr, e[1] + (x.y * Math.cos(t) + y.y * Math.sin(t)) * rr, e[2] + (x.z * Math.cos(t) + y.z * Math.sin(t)) * rr], [nd.x * s, nd.y * s, nd.z * s], col, mat)); }
      for (let k = 0; k < seg; k++) s > 0 ? this.ix.push(c, q[k], q[k + 1]) : this.ix.push(c, q[k + 1], q[k]);
    } }
  }
  /** tubo que pasa por varios puntos */
  pipe(pts: P3[], r: number, mat: number, col: number, seg = 7) { for (let i = 0; i < pts.length - 1; i++) this.tube(pts[i], pts[i + 1], r, mat, col, seg); }

  /** Manto de nieve: rejilla sobre una superficie, con borde redondeado que cuelga. */
  drift(x0: number, z0: number, x1: number, z1: number, y: (x: number, z: number) => number, thick: number, nx = 14, nz = 14, wob = 0.05) {
    const id: number[] = [], H = (x: number, z: number) => {
      const e = Math.min(x - x0, x1 - x, z - z0, z1 - z), k = Math.min(1, Math.max(0, e / (thick * 0.9)));
      return y(x, z) + thick * Math.sqrt(1 - (1 - k) ** 2) * (1 + wob * (Math.sin(x * 1.3 + z * 0.7) + Math.sin(z * 1.9 - x * 0.4))) - (e <= 0.001 ? thick * 0.12 : 0);
    };
    const ax = (a: number, b: number, n: number) => { const o: number[] = [], t = Math.min(thick * 0.9, (b - a) / 2); for (const f of [0, 0.06, 0.25, 0.6, 1]) o.push(a + f * t); for (let i = 1; i < n; i++) o.push(a + t + ((b - a - 2 * t) * i) / n); for (const f of [1, 0.6, 0.25, 0.06, 0]) o.push(b - f * t); return o; };
    const xs = ax(x0, x1, nx), zs = ax(z0, z1, nz), e = 0.03;
    for (const z of zs) for (const x of xs) {
      const cx = Math.min(x1 - e, Math.max(x0 + e, x)), cz = Math.min(z1 - e, Math.max(z0 + e, z));
      id.push(this.vert([x, H(x, z), z], [H(cx - e, cz) - H(cx + e, cz), 2 * e, H(cx, cz - e) - H(cx, cz + e)], 0xffffff, M.snow));
    }
    const w = xs.length;
    for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < w - 1; i++) { const a = id[j * w + i], b = a + 1, c = a + w, d = c + 1; this.ix.push(a, c, b, b, c, d); }
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('aC', new THREE.Float32BufferAttribute(this.c, 4));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setIndex(this.ix);
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

/** Material de todo lo construido y de los vehículos. `inst`: variante instanciada. */
export function structMaterial(sign: THREE.Texture | null, o: { inst?: boolean; glass?: boolean } = {}) {
  return shader({
    uniforms: { uSign: { value: sign } },
    transparent: !!o.glass, depthWrite: !o.glass,
    defines: { ...(o.inst ? { INST: 1 } : {}), ...(o.glass ? { PANE: 1 } : {}) },
    vertex: /* glsl */ `
      attribute vec4 aC; varying vec3 vW, vN, vL, vLN, vC; varying vec2 vU; flat varying int vM; flat varying float vI;
      void main(){
        mat4 mm = modelMatrix;
        #ifdef INST
          mm = modelMatrix * instanceMatrix;
        #endif
        vec4 w = mm * vec4(position, 1.0);
        vW = w.xyz; vN = mat3(mm) * normal; vL = position; vLN = normal; vC = aC.rgb; vU = uv; vM = int(aC.a + 0.5); vI = vM >= 32 ? 1.0 : 0.0; if (vM >= 32) vM -= 32;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragment: SHADOWS + SNOW + /* glsl */ `
      varying vec3 vW, vN, vL, vLN, vC; varying vec2 vU; flat varying int vM; flat varying float vI; uniform sampler2D uSign, uAo; uniform vec4 uAoR[3]; uniform int uAoN;
      float floorAo(vec3 p){ for (int i = 0; i < 3; i++) { if (i >= uAoN) break; vec2 q = (p.xz - uAoR[i].xy) * uAoR[i].zw; if (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) return texture2D(uAo, vec2(q.x, (clamp(q.y, 0.003, 0.997) + float(i)) / float(uAoN))).r; } return 1.0; }
      // reflejo borroso de las luminarias del techo en suelos y superficies pulidas
      float bars(vec3 p, vec3 R, float rough){ if (R.y < 0.08) return 0.0; float t = (uInMax.y - 0.30 - p.y) / R.y; vec2 q = p.xz + R.xz * t - uInMin.xz - vec2(2.22, 1.82); q -= vec2(4.4, 3.6) * floor(q / vec2(4.4, 3.6) + 0.5); float w = 0.05 + rough * t; vec2 a = smoothstep(vec2(0.6, 0.09) + w, vec2(0.6, 0.09) - w * 0.6, abs(q)); return a.x * a.y * min(1.0, 0.16 / w + 0.12); }
      float groove(float d, float w){ float a = fwidth(d); return (1.0 - smoothstep(w, w + a + 0.002, abs(d))) * clamp(w / max(a, 1e-4), 0.0, 1.0); }
      vec3 envi(vec3 R, float ins, vec3 p){
        vec3 sky = mix(vec3(0.64, 0.76, 0.94), vec3(0.14, 0.29, 0.66), smoothstep(0.0, 0.7, R.y));
        float rg = 0.10 + (texture2D(uNoise, vec2(atan(R.x, R.z) * 0.33, 0.7)).r - 0.5) * 0.4;
        vec3 e = mix(vec3(0.56, 0.61, 0.72) * mix(1.0, 0.45, smoothstep(-0.02, rg, R.y)), sky, smoothstep(rg - 0.03, rg + 0.03, R.y));
        return mix(e * uDayK, (vec3(0.42, 0.37, 0.31) * (0.5 + 0.5 * R.y) + 0.10) * uLampK, ins);
      }
      void main(){
        vec3 N = normalize(vN), V = normalize(cameraPosition - vW), L = vL, ln = abs(normalize(vLN));
        float dist = distance(cameraPosition, vW), ins = indoors(vW), det = 1.0 - smoothstep(12.0, 60.0, dist);
        #ifdef PANE
          float fr = 0.05 + 0.95 * pow(1.0 - abs(dot(N, V)), 4.0);
          vec3 R0 = reflect(-V, faceforward(N, -V, N)); vec3 e = envi(R0, 0.0, vW);
          gl_FragColor = vec4(grade(applyFog(e * 0.9 + uSunCol * pow(max(dot(R0, uSunDir), 0.0), 400.0) * 3.0, vW)), clamp(0.16 + fr * 0.8, 0.0, 0.92)); return;
        #else
        float sh = min(treeShadow(vW + N * 0.05, 0.0035), skierShadow(vW + N * 0.02, 0.004));
        if (vM == 5) {
          float d1 = texture2D(uNoise, vW.xz * 0.35).r;
          N = normalize(N + vec3(d1 - 0.5, 0.0, texture2D(uNoise, vW.zx * 0.41).r - 0.5) * 0.35 * det);
          gl_FragColor = vec4(grade(applyFog(snowLight(N, V, vW, sh, 0.86 + 0.14 * N.y, dist) * (0.95 + 0.08 * d1), vW)), 1.0); return;
        }
        vec3 alb = vC; float gl = 0.05, spec = 0.0, emi = 0.0;
        // coordenadas de fachada según la cara
        vec2 q = ln.y > 0.7 ? L.xz : ln.x > ln.z ? vec2(L.z, L.y) : vec2(L.x, L.y);
        float n1 = texture2D(uNoise, q * 0.21).r, n2 = texture2D(uNoise, q * 0.93 + 0.3).g;
        if (vM == 1 || vM == 2) {
          vec2 b = vM == 1 ? q : q.yx; float w = 0.145, id = floor(b.x / w), f = fract(b.x / w) - 0.5;
          float g = texture2D(uNoise, vec2(b.x * 3.1 + id * 0.37, b.y * 0.16 + id * 0.71)).g, tone = texture2D(uNoise, vec2(id * 0.173, 0.41)).r;
          alb *= (0.66 + 0.75 * tone) * (0.72 + 0.56 * g);
          alb = mix(alb, vec3(dot(alb, vec3(0.33))) * 1.25, 0.22 + 0.25 * n1);
          float gr = groove(abs(f) - 0.5, 0.030); alb *= 1.0 - 0.72 * gr * mix(0.35, 1.0, det);
          N = normalize(N + (ln.x > ln.z ? vec3(0, 0, 1) : vec3(1, 0, 0)) * smoothstep(0.42, 0.5, abs(f)) * sign(f) * 0.25 * det); gl = 0.07;
        } else if (vM == 3) { alb *= 0.80 + 0.28 * n1 + 0.16 * (n2 - 0.5); }
        else if (vM == 4) { alb *= 0.82 + 0.30 * n2; gl = 0.42; spec = 0.13; }
        else if (vM == 7) { alb *= 0.84 + 0.26 * n2; vec2 wv = q * 1500.0; float wa = max(fwidth(wv.x), fwidth(wv.y)); alb *= 1.0 + 0.16 * sin(wv.x) * sin(wv.y) * (1.0 - smoothstep(0.8, 2.6, wa)); }
        else if (vM == 8) { vec4 t = texture2D(uSign, vU); alb = pow(t.rgb, vec3(2.2)); gl = 0.12; emi = 0.55 * smoothstep(0.2, 0.7, uNight) * uLampK; }
        else if (vM == 9) {
          vec2 t = fract(q / 0.60) - 0.5; float j = max(groove(abs(t.x) - 0.5, 0.008), groove(abs(t.y) - 0.5, 0.008));
          float id9 = texture2D(uNoise, floor(q / 0.60) * 0.137 + 0.31).r; vec3 mt = texture2D(uNoise, q * 1.9 + id9 * 3.0).rgb;
          alb *= (0.74 + 0.42 * id9) * (0.86 + 0.28 * mt.g) * (1.0 - 0.45 * j); alb *= 1.0 - 0.22 * smoothstep(0.55, 0.72, n1); gl = (0.34 - 0.20 * smoothstep(0.35, 0.65, mt.r)) * (1.0 - j); spec = 0.03; N = normalize(N + vec3(id9 - 0.5, 0.0, mt.b - 0.5) * 0.018);
          // nieve derretida cerca de la puerta
          alb *= 1.0 - 0.28 * smoothstep(0.52, 0.60, n1 * 0.7 + 0.35 * smoothstep(3.5, 0.0, uInMax.x - vW.x)) * ins; gl = mix(gl, 0.75, 0.8 * smoothstep(0.55, 0.61, n1 * 0.7 + 0.35 * smoothstep(3.2, 0.0, uInMax.x - vW.x)) * ins);
        } else if (vM == 10) { gl = 0.8; spec = 0.10; alb *= 0.97 + 0.05 * n1; }
        else if (vM == 11) {
          vec2 s = q / vec2(0.52, 0.27); s.x += 0.5 * mod(floor(s.y), 2.0) + 0.22 * sin(floor(s.y) * 7.1); vec2 id = floor(s), f = abs(fract(s) - 0.5);
          float tone = texture2D(uNoise, id * 0.137 + 0.21).r; float jt = max(smoothstep(0.42, 0.49, f.x), smoothstep(0.38, 0.48, f.y));
          alb *= (0.55 + 0.95 * tone) * (0.75 + 0.5 * n2); alb = mix(alb, vec3(0.13), jt * 0.65 * mix(0.4, 1.0, det));
        } else if (vM == 12) { gl = 1.0; spec = 0.075; }
        else if (vM == 13) { alb *= 0.8 + 0.4 * n2; gl = 0.12; }
        else if (vM == 14) { alb *= 0.93 + 0.12 * n1; if (ln.y < 0.5) { vec2 r14 = texture2D(uNoise, q * 2.6).rg; alb *= 0.965 + 0.07 * r14.r; N = normalize(N + vec3(r14.x - 0.5, 0.0, r14.y - 0.5) * 0.10 * det); alb *= 1.0 - 0.10 * smoothstep(1.5, 1.0, L.y) * smoothstep(0.42, 0.6, n1); } }
        else if (vM == 15) { // librea por píxel, en coordenadas del fuselaje
          float y = L.y, z = L.z, ax = abs(L.x), px = fwidth(y) + fwidth(z) * 0.5;
          #define ED(d) smoothstep(-px, px, (d))
          float belt = 1.44 + 0.16 * smoothstep(0.4, 3.2, z) + 0.13 * max(z - 2.2, 0.0) + 0.10 * smoothstep(-1.9, -2.7, z);
          vec3 red = vec3(0.40, 0.022, 0.012), wh = vec3(0.70, 0.70, 0.685);
          alb = mix(wh, red, ED(y - belt)); alb = mix(alb, vec3(0.62, 0.36, 0.02), ED(0.028 - abs(y - belt + 0.045)));
          alb = mix(alb, wh, ED(z - 3.35) * ED(4.35 - z)); alb = mix(alb, vec3(0.30, 0.018, 0.010), ED(0.13 - abs(z - 3.55)) );
          gl = 0.62; spec = 0.045;
          // acristalamiento: parabrisas y puertas con montantes
          float gx = smoothstep(0.0, 1.0, ax / 0.95);
          float ws = min(min(-1.42 - z - (y - 1.6) * 0.42, y - 1.36 + 0.10 * gx), 2.43 - y);
          vec2 d1 = abs(vec2(z + 0.98 + (y - 1.8) * 0.18, y - 1.90)) - vec2(0.40, 0.36), d2 = abs(vec2(z - 0.10, y - 1.90)) - vec2(0.50, 0.36);
          float s1 = 0.07 - length(max(d1 + 0.07, 0.0)), s2 = 0.07 - length(max(d2 + 0.07, 0.0));
          float w = max(ws, max(s1, s2) * step(0.45, ax)); w = min(w, max(ax - 0.035, y - 2.30) * step(z, -1.42) + step(-1.42, z));
          float gz = ED(w), fr2 = ED(w + 0.035) - gz;
          alb = mix(alb, vec3(0.018), fr2); gl = mix(gl, 0.15, fr2);
          if (gz > 0.0) { vec3 in3 = mix(vec3(0.020, 0.023, 0.027), vec3(0.055, 0.050, 0.045), smoothstep(1.75, 1.35, y)); alb = mix(alb, in3, gz); gl = mix(gl, 1.0, gz); spec = mix(spec, 0.10, gz); }
          // juntas de puertas, registros y remaches
          float sm = max(groove(abs(z + 0.98 + (y - 1.8) * 0.18) - 0.50, 0.006), groove(abs(z - 0.13) - 0.60, 0.006)) * step(1.02, y) * step(y, 2.38) * step(0.45, ax);
          sm = max(sm, max(groove(abs(z - 1.55) - 0.45, 0.005) * step(abs(y - 1.75), 0.33), groove(abs(y - 1.75) - 0.33, 0.005) * step(abs(z - 1.55), 0.45)) * step(0.3, ax));
          sm = max(sm, max(groove(z - 2.78, 0.006), groove(z - 5.2, 0.006))); alb *= 1.0 - 0.75 * sm * det; gl *= 1.0 - 0.6 * sm;
          // tirador, matrícula y polvo de nieve en los bajos
          alb = mix(alb, vec3(0.02), ED(0.012 - abs(y - 1.42)) * ED(0.07 - abs(z + 0.62)) * step(0.5, ax));
          float dirt = smoothstep(1.35, 0.85, y) * smoothstep(0.35, 0.7, n1 * 0.6 + n2 * 0.5); alb = mix(alb, vec3(0.50, 0.52, 0.55), dirt * 0.55); gl *= 1.0 - 0.7 * dirt; spec *= 1.0 - 0.8 * dirt;
          alb *= 0.93 + 0.12 * n1;
        } else if (vM == 16) { // capó de moto: rojo mate, zonas negras y vinilo
          float y = L.y, z = L.z, ax = abs(L.x), px = fwidth(y) + fwidth(z) * 0.5;
          alb = vec3(0.36, 0.020, 0.012); gl = 0.42; spec = 0.03;
          float dk = max(ED(0.475 + 0.10 * smoothstep(-1.2, -0.3, z) - y), ED(0.10 - abs(y - 0.60 - (z + 0.75) * 0.22)) * ED(z + 0.92) * step(0.2, ax));
          alb = mix(alb, vec3(0.022), dk); gl = mix(gl, 0.10, dk); spec *= 1.0 - dk;
          float ln2 = ED(0.012 - abs(y - 0.715 - (z + 0.75) * 0.22)) * step(0.2, ax) * ED(z + 1.0); alb = mix(alb, vec3(0.62), ln2);
          float vt = step(0.5, fract((z - y * 0.6) * 22.0)) * ED(0.055 - abs(y - 0.60 - (z + 0.75) * 0.22)) * ED(0.17 - abs(z + 0.62)) * step(0.25, ax); alb = mix(alb, vec3(0.003), vt);
          float sm = max(groove(ax - 0.10 - (z + 1.2) * 0.05, 0.004) * step(0.6, y), groove(z + 0.98 + (y - 0.5) * 0.8, 0.004)); alb *= 1.0 - 0.7 * sm * det;
          float dirt = smoothstep(0.60, 0.36, y) * smoothstep(0.38, 0.66, n1 * 0.6 + n2 * 0.5); alb = mix(alb, vec3(0.55, 0.57, 0.60), dirt * 0.7); gl *= 1.0 - 0.8 * dirt;
          alb *= 0.90 + 0.16 * n2;
        }
        else if (vM == 17) { // habitación detrás del cristal: se traza el rayo dentro de una caja, sin geometría
          vec2 sz = vC.gb * 4.0; float sd = vC.r, nt = smoothstep(0.25, 0.7, uNight); vec3 d = -V, T = normalize(cross(vec3(0.0, 1.0, 0.0), N)), D = vec3(dot(d, T), d.y, max(-dot(d, N), 1e-3)), p = vec3(vU, 0.0);
          vec3 lo = vec3(-0.6, -0.95, -0.01), hi = vec3(sz.x + 0.6, sz.y + 0.35, 3.8), t3 = (mix(lo, hi, step(0.0, D)) - p) / (sign(D) * max(abs(D), vec3(1e-4))); float tt = min(t3.x, min(t3.y, t3.z)); vec3 h = p + D * tt;
          float s2 = fract(sd * 17.31), s3 = fract(sd * 43.7), lit = step(s2, 0.62) * nt; vec3 wl = mix(vec3(0.52, 0.45, 0.36), vec3(0.42, 0.44, 0.44), s3);
          vec3 rc = tt == t3.z ? wl * (abs(h.x - sz.x * (0.3 + 0.4 * s2)) < 0.42 && abs(h.y - 1.05) < 0.28 ? 0.45 : 1.0) : tt == t3.y ? (D.y < 0.0 ? vec3(0.24, 0.16, 0.10) : vec3(0.7)) : wl * 0.85;
          // mueble a media sala y lámpara
          float tb = 2.3 / D.z; vec3 k = p + D * tb; if (tb < tt && k.y < -0.28 + 0.34 * step(abs(k.x - sz.x * s3), 0.5) && abs(k.x - sz.x * 0.5) < 0.9 + 0.4 * s3) { rc = mix(vec3(0.20, 0.10, 0.07), vec3(0.25, 0.27, 0.30), step(0.5, s3)); tt = tb; h = k; }
          float fall = 1.0 / (1.0 + 0.5 * dot(h - vec3(sz.x * 0.5, 1.2, 1.7), h - vec3(sz.x * 0.5, 1.2, 1.7)));
          vec3 rm = rc * (uDayK * 0.22 * exp(-h.z * 0.35) + vec3(2.5, 1.75, 1.02) * lit * fall * 2.0 * uLampK + vec3(0.02, 0.025, 0.04) * uLampK);
          float cw = sz.x * (0.10 + 0.17 * s3), cur = step(min(vU.x, sz.x - vU.x), cw); vec3 cc = mix(vec3(0.62, 0.58, 0.50), vec3(0.34, 0.12, 0.09), step(0.72, s2)) * (0.78 + 0.22 * sin(vU.x * 62.0));
          rm = mix(rm, cc * (uDayK * 0.42 + vec3(1.3, 0.9, 0.55) * lit * 0.62 * uLampK), cur); float fr = 0.05 + 0.95 * pow(1.0 - abs(dot(N, V)), 4.0);
          vec3 R0 = reflect(-V, N); rm = mix(rm, envi(R0, 0.0, vW), clamp(0.10 + fr * 0.8, 0.0, 0.9)) + uSunCol * pow(max(dot(R0, uSunDir), 0.0), 500.0) * 3.0;
          gl_FragColor = vec4(grade(applyFog(rm, vW)), 1.0); return;
        }
        if (vM == 6) { gl_FragColor = vec4(grade(applyFog(vC * 5.5 * uLampK, vW)), 1.0); return; }

        float occ = 1.0;
        if (ins > 0.75) { // rincones de la estancia
          vec3 a = min(vW - uInMin, uInMax - vW); a = mix(a, vec3(9.0), step(0.6, abs(N)));
          occ = (0.55 + 0.45 * smoothstep(0.0, 0.8, a.x)) * (0.55 + 0.45 * smoothstep(0.0, 0.8, a.z)) * (0.62 + 0.38 * smoothstep(0.0, 0.6, a.y));
        }
        if (vLN.y > 0.9 && (vM == 9 || vM == 2 || vM == 3 || vM == 13)) { float fa = floorAo(vW); occ *= fa; if (ins > 0.5 && vM == 2) gl = 0.16; }
        float nl = max(dot(N, uSunDir), 0.0);
        vec3 amb = mix(mix(uBounce * 0.98, uSkyCol * 0.80, N.y * 0.5 + 0.5), lampLight(vW, N), ins) * occ + (uLampN > 0 || uHead.w > 0.0 || uFloodK.x + uFloodK.y + uFloodK.z + uFloodK.w > 0.001 ? lamps(vW, N) * (1.0 - ins) : vec3(0.0));
        if (vI > 0.5) { // interiores de los edificios: luz propia de techo en retícula de 4 m, rincones y algo de día
          vec2 gq = (fract(vW.xz / 4.0) - 0.5) * 4.0; float pool = exp(-dot(gq, gq) * 0.30);
          amb = uLampK * vec3(1.42, 1.24, 1.00) * (0.50 + 0.16 * N.y + (0.30 + 0.34 * max(N.y, 0.0)) * pool) + uDayK * vec3(0.16, 0.19, 0.24) + lamps(vW, N) * 0.8; sh *= smoothstep(45.0, 28.0, dist);
        }
        vec3 c = alb * (uSunCol * nl * sh + amb);
        c += alb * emi; vec3 H = normalize(V + uSunDir), R = reflect(-V, N); float fr = pow(1.0 - max(dot(N, V), 0.0), 5.0);
        c += uSunCol * sh * nl * gl * pow(max(dot(N, H), 0.0), mix(12.0, 260.0, gl)) * mix(0.6, 5.0, gl);
        c += envi(R, max(ins, vI), vW) * mix(vec3(1.0), alb * 2.0, vM == 4 ? 0.7 : 0.0) * (spec + gl * 0.75 * fr) * occ;
        if (ins > 0.5 && gl > 0.1) c += vec3(2.6, 2.2, 1.7) * uLampK * bars(vW, R, mix(0.42, 0.05, gl) + 0.10 * n1) * (0.11 + 0.8 * fr) * (0.5 + gl) * occ;
        gl_FragColor = vec4(grade(applyFog(c, vW)), 1.0);
        #endif
      }`,
  });
}

/** Malla en coordenadas del mundo que solo se dibuja a menos de `d` metros. */
export function nearOnly(g: THREE.BufferGeometry, mat: THREE.Material, d: number) {
  g.computeBoundingSphere(); const c = g.boundingSphere!.center.clone(); g.translate(-c.x, -c.y, -c.z); g.computeBoundingSphere();
  const o = new THREE.LOD(); o.position.copy(c); o.addLevel(new THREE.Mesh(g, mat), 0); o.addLevel(new THREE.Object3D(), d + g.boundingSphere!.radius); o.updateMatrixWorld(); return o;
}
