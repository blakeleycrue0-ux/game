/** Distribución del bosque, LODs, impostores y sombra horneada. */
import * as THREE from 'three';
import { stationFront } from './layout';
import { AREA, FINISH_Z, lineGap, pisteAt, trailAt, trailExists, LEDGE } from './layout';
import type { HeightField } from './terrain';
import { fbm2, noise2 } from '../core/noise';
import { clamp01, lerp, rng, smoothstep } from '../core/math';
import { G, SHADOWS, shader, SNOW, SUN_DIR, TOUCH } from '../shaders';
import type { TreeProto } from './treeModels';

const CELL = 32;
const VIEWS = 8, TW = 160, TH = 336;

export interface Tree { x: number; y: number; z: number; s: number; rot: number; snow: number; hue: number; dens: number; kind: number }

/** Reparto natural: rejilla con jitter + densidad por ruido, borde de pista, altitud y claros. */
export function* plantForest(f: HeightField, out: { trees: Tree[]; density: Uint8Array }): Generator<number> {
  const r = rng(2024), step = 3.7;
  const { trees, density } = out;
  const raw = new Float32Array(density.length);
  let row = 0;
  for (let z = AREA.z0 + 2; z < AREA.z0 + AREA.d - 2; z += step) {
    const [cx] = pisteAt(z);
    const [tx] = trailAt(z), te = trailExists(z);
    for (let x = AREA.x0 + 2; x < AREA.x0 + AREA.w - 2; x += step) {
      const a = r(), b = r(), c = r(), d = r(), e = r(), g = r();
      const px = x + (a - 0.5) * step * 0.95, pz = z + (b - 0.5) * step * 0.95;
      const edge = f.edgeAt(px, pz);
      if (edge < 2.4 || lineGap(px, pz) < 6.5 || stationFront(px, pz) || Math.hypot(px - LEDGE.x, pz - LEDGE.z) < LEDGE.clear) continue; // la línea de la telecabina va talada
      const stand = fbm2(px * 0.011 + 3, pz * 0.011, 3); // rodales y claros
      const fine = noise2(px * 0.06, pz * 0.06 + 20);
      let p = 0.40 + stand * 0.75 + fine * 0.16;
      // zona alta: límite del bosque, árboles sueltos y claros abiertos
      const alt = smoothstep(-20, -330, pz);
      p = p * lerp(0.46, 1, alt) - (1 - alt) * 0.10;
      // pala abierta fuera de pista a la izquierda, con árboles sueltos
      const bowl = Math.exp(-(((px - (cx - 62)) / 30) ** 2)) * smoothstep(-150, -215, pz) * smoothstep(-470, -400, pz);
      p *= 1 - bowl * 0.9;
      // pasillo esquiable entre árboles a la derecha del desvío
      const glade = Math.exp(-(((px - (cx + 48)) / 17) ** 2)) * smoothstep(-820, -870, pz) * smoothstep(-1080, -1030, pz);
      p *= 1 - glade * 0.72;
      // más allá del pasillo útil, bosque cerrado
      const lateral = Math.min(Math.abs(px - cx), te > 0 ? Math.abs(px - tx) : 1e9, edge + 12);
      p += smoothstep(90, 190, lateral) * 0.38 * alt;
      p *= smoothstep(2, 9, edge) * 0.35 + 0.65;
      p *= 1 - smoothstep(0.55, 0.9, 1 - f.normal(px, pz, tmpN, 2).y) ;
      if (pz < FINISH_Z - 60) p *= 1 - smoothstep(80, 40, Math.abs(px - cx)) * 0.9;
      if (c > p * 0.86) continue;
      const small = clamp01(1 - edge / 11);
      let kind: number;
      const zone = noise2(px * 0.008 + 60, pz * 0.008);
      if (d < 0.10 + small * 0.26) kind = 7;
      else if (alt < 0.75 && e < 0.5) kind = e < 0.22 ? 6 : 2;
      else if (zone > 0.25 && e < 0.62) kind = e < 0.31 ? 3 : 4;
      else if (zone < -0.42 && e < 0.5) kind = e < 0.32 ? 5 : 6;
      else kind = e < 0.36 ? 0 : e < 0.6 ? 1 : e < 0.76 ? 2 : e < 0.9 ? 3 : 4;
      // variedad: arbustos bajos, alerces pelados, troncos secos y tocones, sin alterar el reparto
      const h = (a * 97.31 + b * 31.77) % 1;
      if (kind === 7) { if (h < 0.46) kind = 11; }
      else if (h < 0.030) kind = 9;
      else if (h < 0.058) kind = 10;
      else if (h < (alt < 0.8 ? 0.20 : Math.abs(zone) < 0.14 ? 0.26 : 0.09)) kind = 8;
      const s = (kind === 11 ? lerp(0.55, 1.35, g) : kind === 10 ? lerp(0.7, 1.35, g) : kind === 7 ? lerp(0.5, 1.45, g * g + 0.1) : lerp(0.55, 1.22, Math.pow(g, 0.8))) * lerp(0.62, 1, alt) * lerp(0.86, 1.06, clamp01(edge / 40));
      const y = f.height(px, pz) - 0.05, tall = (c * 211.7 + d * 47.3) % 1, S = kind < 7 ? s * (tall > 0.9 ? 1.24 : tall < 0.24 ? 0.68 : 1) : s; // algunos asoman sobre el resto y otros se quedan bajo el dosel
      trees.push({
        x: px, y, z: pz, s: S, rot: ((c * 53.17 + a * 19.3) % 1) * 6.283, snow: clamp01(lerp(0.96, 0.70, alt) + noise2(px * 0.02, pz * 0.02 + 9) * 0.3 + (g - 0.5) * 0.4),
        hue: (b * 71.9 + e * 13.7) % 1, dens: 0, kind, // de los mismos dados: talar en un sitio no recoloca el resto
      });
      const i = Math.round(px - AREA.x0), j = Math.round(pz - AREA.z0);
      raw[j * f.nx + i] += kind === 7 || kind > 9 ? 0.2 : kind > 7 ? s * 0.35 : s;
    }
    if (row++ % 24 === 0) yield (AREA.z0 - z) / -AREA.d;
  }
  yield 0.97;
  { // regeneración: corros de árboles jóvenes y matas en los claros y al borde del bosque
    const q = rng(4711); let left = 420;
    for (let k = 0; k < 6000 && left > 0; k++) {
      const x = lerp(AREA.x0 + 8, AREA.x0 + AREA.w - 8, q()), z = lerp(AREA.z0 + 8, 40, q()), [cx] = pisteAt(z), n = 2 + Math.floor(q() * 5), big = q();
      if (Math.abs(x - cx) > 150 || f.edgeAt(x, z) < 6 || lineGap(x, z) < 11 || stationFront(x, z) || Math.hypot(x - LEDGE.x, z - LEDGE.z) < LEDGE.clear + 4 || f.normal(x, z, tmpN, 2).y < 0.72) continue; left--;
      for (let i = 0; i < n; i++) {
        const a = q() * 6.283, d = Math.sqrt(q()) * 3.4, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, g = q(), shrub = q() < 0.22, s = shrub ? lerp(0.5, 1.2, g) : lerp(0.35, 1.0 + big * 1.3, g * g);
        if (f.edgeAt(px, pz) < 3.5) continue;
        trees.push({ x: px, y: f.height(px, pz) - 0.04, z: pz, s, rot: q() * 6.283, snow: 0.7 + q() * 0.3, hue: q(), dens: 0, kind: shrub ? 11 : 7 });
      }
    }
  }
  // densidad local = media en caja (oclusión de la luz del cielo dentro del bosque)
  boxBlur(raw, f.nx, f.nz, 7);
  boxBlur(raw, f.nx, f.nz, 4);
  for (let i = 0; i < raw.length; i++) density[i] = Math.min(255, raw[i] * 255 * 28);
  for (const t of trees) t.dens = density[Math.round(t.z - AREA.z0) * f.nx + Math.round(t.x - AREA.x0)] / 255;
}
const tmpN = new THREE.Vector3();

function boxBlur(a: Float32Array, w: number, h: number, R: number) {
  const t = new Float32Array(Math.max(w, h));
  const pass = (n: number, m: number, sn: number, sm: number) => {
    for (let q = 0; q < m; q++) {
      const o = q * sm;
      let s = 0;
      for (let i = 0; i < R; i++) s += a[o + i * sn];
      for (let i = 0; i < n; i++) {
        if (i + R < n) s += a[o + (i + R) * sn];
        if (i - R - 1 >= 0) s -= a[o + (i - R - 1) * sn];
        t[i] = s / (2 * R + 1);
      }
      for (let i = 0; i < n; i++) a[o + i * sn] = t[i];
    }
  };
  pass(w, h, 1, w);
  pass(h, w, w, 1);
}

/** Árboles de las laderas exteriores: solo impostores. */
export function plantOuter(heightOf: (x: number, z: number) => number, trees: Tree[]) {
  const r = rng(77);
  for (let k = 0; k < 26000; k++) {
    const x = lerp(-1150, 1150, r()), z = lerp(-2500, 220, r());
    if (x > AREA.x0 && x < AREA.x0 + AREA.w && z > AREA.z0 && z < AREA.z0 + AREA.d) continue;
    const ox = Math.max(0, Math.abs(x) - 384), oz = Math.max(0, z - 96, -1376 - z), d = Math.hypot(ox, oz);
    const p = 0.62 + fbm2(x * 0.006, z * 0.006 + 50, 2) * 0.9;
    const alt = smoothstep(60, -330, z);
    if (r() > p * lerp(0.25, 1, alt) * (1 - smoothstep(500, 1100, d) * 0.55)) continue;
    const e = r();
    trees.push({
      x, z, y: heightOf(x, z) - 0.8, s: lerp(0.7, 1.25, r()), rot: r() * 6.283, snow: 0.6 + r() * 0.4, hue: r(), dens: 0.6,
      kind: e < 0.33 ? 0 : e < 0.56 ? 1 : e < 0.70 ? 2 : e < 0.86 ? 3 : e < 0.92 ? 4 : e < 0.98 ? 8 : 9,
    });
  }
}

const FOLIAGE = /* glsl */ `
vec3 treeLight(vec3 alb, vec3 N, vec3 V, float ao, float snow, float sh, float leaf){
  float nl = dot(N, uSunDir);
  float dif = clamp((nl + 0.28 * leaf) / (1.0 + 0.28 * leaf), 0.0, 1.0);
  // luz que atraviesa las agujas a contraluz
  float back = pow(max(dot(-V, uSunDir), 0.0), 3.0) * leaf * (1.0 - snow);
  vec3 sun = uSunCol * sh * (dif * mix(0.55, 1.0, ao) + back * 0.55 * ao);
  float up = N.y * 0.5 + 0.5;
  // cielo azul por arriba, rebote cálido-neutro de la nieve por abajo
  vec3 amb = mix(uBounce * 1.55, vec3(0.46, 0.56, 0.72) * uDayK * 1.55, up) * (0.24 + 0.76 * ao);
  return alb * (sun + amb);
}
vec3 leafColor(vec3 c, float hue, float ao){
  c = pow(c, vec3(2.2));
  c *= mix(vec3(0.80, 0.97, 1.02), vec3(1.16, 1.02, 0.84), hue);
  return c * mix(1.0, 1.42, fract(hue * 7.7));
}
`;

/** Variación por ejemplar: anchura de copa e inclinación. Igual en malla, impostor y sombra. */
const VARY = /* glsl */ `
float treeWide(float rot){ return 0.80 + 0.46 * fract(rot * 7.13); }
vec2 treeLean(float rot){ float a = rot * 5.7; return vec2(cos(a), sin(a)) * 0.055 * fract(rot * 3.71); }
`;
const treeWide = (rot: number) => 0.80 + 0.46 * ((rot * 7.13) % 1);

const INST_VERT = VARY + TOUCH + /* glsl */ `
attribute vec4 iP, iR; attribute vec2 aD;
varying vec3 vW, vN, vLocal; varying vec2 vUv, vD; varying vec4 vI; varying float vDist, vH;
uniform float uTime; uniform float uProtoH;
void main(){
  float s = iP.w, c = cos(iR.x), sn = sin(iR.x);
  mat3 R = mat3(c, 0.0, -sn, 0.0, 1.0, 0.0, sn, 0.0, c);
  vec3 p = position;
  vH = clamp(p.y / uProtoH, 0.0, 1.0);
  // brisa apenas perceptible
  float w = vH * vH * 0.05 + (aD.y < 1.5 ? length(p.xz) * 0.006 : 0.0);
  p.x += sin(uTime * 1.1 + iP.x * 0.3 + p.y * 0.35) * w;
  p.z += cos(uTime * 0.9 + iP.z * 0.3 + p.x * 0.5) * w;
  p.xz *= treeWide(iR.x);
  vLocal = p;
  vec3 wp = R * p * s + iP.xyz;
  wp.xz += treeLean(iR.x) * max(p.y, 0.0) * s;
  wp += touchBend(wp, aD.y < 1.5 ? 0.62 * smoothstep(0.10, 0.9, length(p.xz)) : 0.0, 1.9, uTime);
  vW = wp; vN = R * normal; vUv = uv; vD = aD; vI = iR;
  vDist = distance(cameraPosition, iP.xyz);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`;

/** Disolver lo que estorba: ramas pegadas a la cámara o entre ella y el esquiador. */
const CLEAR = /* glsl */ `
float clearView(vec3 wp){
  vec3 a = wp - cameraPosition, d = uFocus - cameraPosition;
  float L = length(d); d /= L;
  float t = dot(a, d);
  float r = length(a - d * t);
  // también justo alrededor del esquiador, por si roza una copa
  float cone = (t > 0.0 && t < L + 1.2) ? smoothstep(2.3, 1.1, r) : 0.0;
  return max(cone, smoothstep(5.0, 3.2, length(a)));
}`;

export class Forest {
  readonly group = new THREE.Group();
  readonly shadowGroup = new THREE.Group();
  readonly atlasA: THREE.WebGLRenderTarget;
  readonly atlasB: THREE.WebGLRenderTarget;
  /** distancias de cambio de LOD */
  d0 = 42; d1 = 120;
  private lods: { mesh: THREE.Mesh; geo: THREE.InstancedBufferGeometry; iP: THREE.InstancedBufferAttribute; iR: THREE.InstancedBufferAttribute; n: number }[][] = [];
  private shadows: typeof this.lods[0] = [];
  private cells = new Map<number, Tree[]>();
  private last = new THREE.Vector3(1e9, 0, 0);
  private lodRange = [new THREE.Vector4(), new THREE.Vector4()]; /** los jóvenes, matas y tocones bajan de detalle a la mitad de distancia */ private lodSmall = [new THREE.Vector4(), new THREE.Vector4()];
  private impRange = { value: new THREE.Vector2() };

  constructor(
    private renderer: THREE.WebGLRenderer, readonly protos: TreeProto[], readonly trees: Tree[], outer: Tree[],
    private atlas: { color: THREE.Texture; aux: THREE.Texture },
  ) {
    const rt = () => new THREE.WebGLRenderTarget(VIEWS * TW, protos.length * TH, {
      depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 2,
    });
    this.atlasA = rt(); this.atlasB = rt();
    this.bakeImpostors();
    for (const t of trees) {
      const k = this.key(Math.floor(t.x / CELL), Math.floor(t.z / CELL));
      let c = this.cells.get(k);
      if (!c) this.cells.set(k, (c = []));
      c.push(t);
    }
    this.buildLods();
    this.buildImpostors(trees.concat(outer));
  }
  private key(i: number, j: number) { return (i + 512) * 4096 + (j + 2048); }

  private bakeImpostors() {
    const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera();
    const u = { uPass: { value: 0 }, uRot: { value: 0 }, uA: { value: this.atlas.color }, uB: { value: this.atlas.aux } };
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...u, uNoise: G.uNoise }, side: THREE.DoubleSide, blending: THREE.NoBlending,
      vertexShader: /* glsl */ `
        attribute vec2 aD; uniform float uRot; varying vec2 vUv, vD; varying vec3 vN, vL;
        void main(){ float c = cos(uRot), s = sin(uRot); mat3 R = mat3(c,0.,-s, 0.,1.,0., s,0.,c);
          vUv = uv; vD = aD; vN = R * normal; vL = position; gl_Position = projectionMatrix * viewMatrix * vec4(R * position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uPass; uniform sampler2D uA, uB, uNoise; varying vec2 vUv, vD; varying vec3 vN, vL;
        void main(){
          vec4 a = texture2D(uA, vUv), b = texture2D(uB, vUv);
          float snow = b.b * ((vD.y > 0.5 || gl_FrontFacing) ? 1.0 : 0.1);
          float ao = vD.x * mix(0.55, 1.0, b.a);
          vec3 N = normalize(vN);
          if (vD.y > 1.5) { float f = texture2D(uNoise, vec2(vUv.x * 2.0, vUv.y * 0.12)).g; a = vec4(mix(vec3(0.17,0.14,0.12), vec3(0.42,0.36,0.31), f), 1.0); snow = 0.0; ao = vD.x; }
          if (vD.y > 2.5) discard;
          if (a.a < 0.42) discard;
          gl_FragColor = uPass < 0.5 ? vec4(a.rgb, 1.0) : vec4(N.xy * 0.5 + 0.5, snow, ao);
        }`,
    });
    const mesh = new THREE.Mesh(undefined, mat);
    mesh.frustumCulled = false;
    scene.add(mesh);
    const r = this.renderer, old = r.getClearColor(new THREE.Color()), oa = r.getClearAlpha(), ac = r.autoClear;
    r.autoClear = false;
    for (const pass of [0, 1]) {
      const t = pass ? this.atlasB : this.atlasA;
      r.setRenderTarget(t);
        r.setClearColor(pass ? new THREE.Color().setRGB(0.5, 0.5, 0.4) : 0, pass ? 1 : 0);
      r.clear();
      u.uPass.value = pass;
      this.protos.forEach((p, j) => {
        mesh.geometry = p.lod0;
        cam.left = -p.radius; cam.right = p.radius; cam.bottom = -0.3; cam.top = p.height; cam.near = 0; cam.far = 40;
        cam.position.set(0, 0, 20);
        cam.updateProjectionMatrix();
        for (let k = 0; k < VIEWS; k++) {
          t.viewport.set(k * TW + 2, j * TH + 2, TW - 4, TH - 4);
          r.setRenderTarget(t);
          u.uRot.value = -(k / VIEWS) * Math.PI * 2;
          r.render(scene, cam);
        }
      });
      t.viewport.set(0, 0, t.width, t.height);
    }
    r.setRenderTarget(null);
    r.setClearColor(old, oa);
    r.autoClear = ac;
    mat.dispose();
  }

  private material(proto: TreeProto, lod: 0 | 1) {
    return shader({
      side: THREE.DoubleSide, alphaToCoverage: true,
      uniforms: { uA: { value: this.atlas.color }, uB: { value: this.atlas.aux }, uProtoH: { value: proto.height }, uRange: { value: (/joven|mata|tocon/.test(proto.name) ? this.lodSmall : this.lodRange)[lod] } },
      vertex: INST_VERT,
      fragment: SHADOWS + SNOW + FOLIAGE + CLEAR + /* glsl */ `
        uniform sampler2D uA, uB; uniform vec4 uRange;
        varying vec3 vW, vN, vLocal; varying vec2 vUv, vD; varying vec4 vI; varying float vDist, vH;
        void main(){
          float n = ign(gl_FragCoord.xy);
          if (vDist > uRange.z && n < (vDist - uRange.z) / (uRange.w - uRange.z)) discard;
          if (vDist < uRange.y && n > (vDist - uRange.x) / (uRange.y - uRange.x)) discard;
          float gone = clearView(vW); if (gone > 0.97) discard;
          vec3 V = normalize(cameraPosition - vW), N = normalize(vN);
          float alpha = 1.0, snow = 0.0, ao = vD.x, leaf = 1.0;
          // bosque cerrado: menos luz abajo
          float deep = mix(1.0, mix(0.52, 1.0, smoothstep(0.0, 0.7, vH)), vI.w);
          vec3 alb;
          if (vD.y < 1.5) {
            vec2 dx = dFdx(vUv) * 1024.0, dy = dFdy(vUv) * 1024.0;
            float mip = max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy))));
            vec4 a = texture2D(uA, vUv), b = texture2D(uB, vUv);
            alpha = a.a * (1.0 + mip * 0.32);
            alpha = clamp((alpha - 0.42) / max(fwidth(alpha), 0.001) + 0.5, 0.0, 1.0);
            if (alpha < 0.05) discard;
            float top = vD.y > 0.5 ? 0.62 : (gl_FrontFacing ? 1.0 : 0.0);
            float patchy = texture2D(uNoise, vLocal.xz * 0.11 + vI.x).r;
            float sm = b.b;
            #ifdef PINE
            sm = texture2D(uB, vUv, 3.0).b; // en los penachos la nieve va en parches, no en puntos
            #endif
            snow = smoothstep(0.18, 0.46, sm * top * (0.55 + 0.75 * vI.y) + (patchy - 0.5) * 0.6 * top);
            vec3 T = normalize(cross(vec3(0.0, 1.0, 0.001), N)), B = cross(N, T);
            vec2 nm = (b.rg - 0.5) * 1.5 * (1.0 - snow * 0.6);
            N = normalize(N + T * nm.x + B * nm.y + vec3(0.0, snow * 0.35, 0.0));
            if (vD.y < 0.5 && !gl_FrontFacing) { ao *= 0.62; N.y -= 0.35; N = normalize(N); }
            ao *= mix(0.55, 1.0, b.a) ;
            alb = mix(leafColor(a.rgb, vI.z, ao), vec3(0.88, 0.91, 0.96), snow * 0.94);
          } else if (vD.y < 2.5) {
            // corteza: placas verticales con fisuras
            vec2 q = vec2(vUv.x * 3.0, vUv.y * 0.32 + vI.z);
            float a = texture2D(uNoise, q * vec2(0.5, 0.35)).r, f = texture2D(uNoise, q * vec2(0.7, 0.5) + a * 0.14).g;
            float fis = smoothstep(0.30, 0.62, f);
            alb = mix(vec3(0.030, 0.024, 0.020), mix(vec3(0.135, 0.105, 0.085), vec3(0.20, 0.175, 0.155), a), fis);
            #ifdef PINE
            alb = mix(alb, mix(vec3(0.10, 0.045, 0.02), vec3(0.36, 0.17, 0.085), fis), smoothstep(0.25, 0.55, vH));
            #endif
            // liquen y nieve pegada por el viento en la cara norte
            alb = mix(alb, vec3(0.16, 0.18, 0.12), smoothstep(0.62, 0.78, a) * 0.45);
            snow = smoothstep(0.55, 0.75, a * 0.6 + f * 0.25 + dot(N, normalize(vec3(0.6, 0.0, 0.8))) * 0.32) * vI.y * 0.9;
            #ifdef LOW
            snow = smoothstep(0.22, 0.05, vLocal.y + (a - 0.5) * 0.3) * 0.8;
            #else
            snow = max(snow * 0.8, smoothstep(0.55, 0.1, vLocal.y + (a - 0.5) * 0.9) * 0.75);
            #endif
            alb = mix(alb, vec3(0.86, 0.90, 0.95), snow);
            vec2 e = vec2(0.012, 0.0);
            float fx = texture2D(uNoise, (q + e) * vec2(0.7, 0.5) + a * 0.14).g - f;
            N = normalize(N - cross(vec3(0.0,1.0,0.0), N) * fx * 2.6 * (1.0 - snow));
            leaf = 0.0;
          } else { alb = vec3(0.92, 0.945, 0.975); snow = 1.0; leaf = 0.0; deep = 1.0; }
          if (gone > 0.0) { // se abre por manojos de ramas, con borde limpio
            float m = 0.5 + (texture2D(uNoise, vLocal.xz * 0.23 + vLocal.y * vec2(0.19, 0.11)).r - 0.5) * 1.5; alpha = min(alpha, clamp((m - gone * 1.35 + 0.18) / max(fwidth(m) * 1.5, 0.02), 0.0, 1.0)); if (alpha < 0.05) discard; }
          float sh = treeShadow(vW + N * 0.12 + uSunDir * 0.35, 0.003);
          vec3 c = vD.y > 2.5 ? snowLight(N, V, vW, sh, 0.95 * (1.0 - 0.30 * vI.w), distance(cameraPosition, vW)) : treeLight(alb, N, V, ao * deep, snow, sh, leaf);
          gl_FragColor = vec4(grade(applyFog(c, vW)), alpha);
        }`,
      defines: /pino|mata/.test(proto.name) ? { PINE: 1 } : proto.name === 'tocon' ? { LOW: 1 } : {},
    });
  }

  private instanced(geo: THREE.BufferGeometry, cap: number, mat: THREE.Material) {
    const g = new THREE.InstancedBufferGeometry();
    g.index = geo.index;
    for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]);
    const iP = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4), iR = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    iP.setUsage(THREE.DynamicDrawUsage); iR.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iP', iP); g.setAttribute('iR', iR);
    g.instanceCount = 0;
    const mesh = new THREE.Mesh(g, mat);
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    return { mesh, geo: g, iP, iR, n: 0 };
  }

  private buildLods() {
    const depth = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: { uA: { value: this.atlas.color }, uProtoH: { value: 15 }, uTime: { value: 0 }, uTouch: G.uTouch },
      vertexShader: INST_VERT,
      fragmentShader: `uniform sampler2D uA; varying vec2 vUv, vD; void main(){ if (vD.y > 2.5 || (vD.y < 1.5 && texture2D(uA, vUv).a < 0.36)) discard; gl_FragColor = vec4(1.0); }`,
    });
    this.lods = [0, 1].map((l) => this.protos.map((p) => {
      const o = this.instanced(l ? p.lod1 : p.lod0, l ? 700 : 160, this.material(p, l as 0 | 1));
      o.mesh.renderOrder = 10 + l;
      this.group.add(o.mesh);
      return o;
    }));
    this.shadows = this.protos.map((p) => {
      const o = this.instanced(p.lod1, 600, depth);
      this.shadowGroup.add(o.mesh);
      return o;
    });
  }

  private fill(o: Forest['shadows'][0], t: Tree) {
    if (o.n * 4 >= o.iP.array.length) return;
    o.iP.array.set([t.x, t.y, t.z, t.s], o.n * 4);
    o.iR.array.set([t.rot, t.snow, t.hue, t.dens], o.n * 4);
    o.n++;
  }
  private flush(o: Forest['shadows'][0]) {
    o.geo.instanceCount = o.n;
    o.mesh.visible = o.n > 0;
    for (const a of [o.iP, o.iR]) { a.clearUpdateRanges(); a.addUpdateRange(0, o.n * 4); a.needsUpdate = true; }
  }
  private near(x: number, z: number, R: number, fn: (t: Tree) => void) {
    for (let i = Math.floor((x - R) / CELL); i <= Math.floor((x + R) / CELL); i++)
      for (let j = Math.floor((z - R) / CELL); j <= Math.floor((z + R) / CELL); j++) {
        const c = this.cells.get(this.key(i, j));
        if (c) for (const t of c) fn(t);
      }
  }

  setQuality(d0: number, d1: number) {
    this.d0 = d0; this.d1 = d1;
    this.lodRange[0].set(-2, -1, d0 * 0.8, d0);
    this.lodRange[1].set(d0 * 0.8, d0, d1 * 0.86, d1);
    { const e = d0 * 0.45; this.lodSmall[0].copy(this.lodRange[0]); this.lodSmall[0].z = e * 0.8; this.lodSmall[0].w = e; this.lodSmall[1].set(e * 0.8, e, d1 * 0.86, d1); }
    this.impRange.value.set(d1 * 0.86, d1);
    this.last.x = 1e9;
  }

  /** Recalcula qué árboles van en cada LOD (solo si la cámara se ha movido). */
  update(cam: THREE.Vector3) {
    if (cam.distanceToSquared(this.last) < 9) return;
    this.last.copy(cam);
    const pad = 4, b1 = this.d1 + pad;
    for (const l of this.lods) for (const o of l) o.n = 0;
    this.near(cam.x, cam.z, b1, (t) => {
      const d = Math.hypot(t.x - cam.x, t.y - cam.y, t.z - cam.z);
      const m = t.kind === 7 || t.kind > 9 ? 0.45 : 1;
      if (d < this.d0 * m + pad) this.fill(this.lods[0][t.kind], t);
      if (d > this.d0 * m * 0.8 - pad && d < b1) this.fill(this.lods[1][t.kind], t);
    });
    for (const l of this.lods) for (const o of l) this.flush(o);
  }

  /** Lista de árboles que proyectan sombra en la zona pedida. */
  updateShadowCasters(x: number, z: number, R: number) {
    for (const o of this.shadows) o.n = 0;
    this.near(x + SUN_DIR.x * 14, z + SUN_DIR.z * 14, R + 22, (t) => this.fill(this.shadows[t.kind], t));
    for (const o of this.shadows) this.flush(o);
  }

  private buildImpostors(all: Tree[]) {
    const mat = shader({
      side: THREE.DoubleSide, alphaToCoverage: true,
      uniforms: {
        uA: { value: this.atlasA.texture }, uB: { value: this.atlasB.texture }, uImp: this.impRange,
        uSize: { value: this.protos.map((p) => new THREE.Vector2(p.radius, p.height)) },
      },
      vertex: VARY + /* glsl */ `
        attribute vec4 iP, iR; attribute float iK;
        uniform vec2 uSize[${this.protos.length}]; uniform vec2 uImp;
        varying vec2 vUv; varying vec3 vW, vX, vZ; varying vec4 vI; varying float vDist, vH;
        void main(){
          vec2 sz = uSize[int(iK + 0.5)];
          sz.x *= treeWide(iR.x);
          vec3 to = cameraPosition - iP.xyz; vDist = length(to);
          float th = atan(to.x, to.z);
          vZ = vec3(sin(th), 0.0, cos(th)); vX = vec3(vZ.z, 0.0, -vZ.x);
          float k = mod(floor((th - iR.x) / 6.2831853 * ${VIEWS}.0 + 0.5), ${VIEWS}.0);
          vec2 q = position.xy;
          vec2 tile = vec2(${TW}.0, ${TH}.0);
          vUv = (vec2(k, iK) * tile + 2.0 + q * (tile - 4.0)) / (tile * vec2(${VIEWS}.0, ${this.protos.length}.0));
          vH = q.y;
          vec3 wp = iP.xyz + (vX * (q.x * 2.0 - 1.0) * sz.x + vec3(0.0, mix(-0.3, sz.y, q.y), 0.0)) * iP.w;
          wp.xz += treeLean(iR.x) * max(wp.y - iP.y, 0.0);
          if (vDist < uImp.x) wp = iP.xyz;
          vW = wp; vI = iR;
          gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
        }`,
      fragment: SHADOWS + FOLIAGE + /* glsl */ `
        uniform sampler2D uA, uB; uniform vec2 uImp;
        varying vec2 vUv; varying vec3 vW, vX, vZ; varying vec4 vI; varying float vDist, vH;
        void main(){
          if (vDist < uImp.y && ign(gl_FragCoord.xy) > (vDist - uImp.x) / (uImp.y - uImp.x)) discard;
          vec2 sz = vec2(${VIEWS * TW}.0, ${this.protos.length * TH}.0);
          vec2 dx = dFdx(vUv) * sz, dy = dFdy(vUv) * sz;
          float mip = max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy))));
          vec4 a = texture2D(uA, vUv), b = texture2D(uB, vUv);
          // deshacer la mezcla con el fondo que introducen los mipmaps
          float cov = max(a.a, 0.08);
          a.rgb /= cov; b = clamp((b - (1.0 - a.a) * vec4(0.5, 0.5, 0.4, 1.0)) / cov, 0.0, 1.0);
          float al = a.a * (1.0 + mip * 0.28);
          float alpha = clamp((al - 0.45) / max(fwidth(al), 0.001) + 0.5, 0.0, 1.0);
          if (alpha < 0.05) discard;
          vec2 n = b.rg * 2.0 - 1.0;
          vec3 N = normalize(vX * n.x + vec3(0.0, n.y, 0.0) + vZ * sqrt(max(0.05, 1.0 - dot(n, n))));
          float cl = texture2D(uNoise, vUv * vec2(9.0, 7.0) + vI.x).r;
          float snow = smoothstep(0.17, 0.50, b.b * (0.55 + 0.75 * vI.y) + (cl - 0.5) * 0.45);
          float ao = b.a * mix(1.0, mix(0.52, 1.0, smoothstep(0.0, 0.7, vH)), vI.w);
          vec3 alb = mix(leafColor(a.rgb, vI.z, ao), vec3(0.88, 0.91, 0.96), snow * 0.9);
          N = normalize(N + vec3(0.0, snow * 0.35, 0.0));
          vec3 V = normalize(cameraPosition - vW);
          // en masa, los árboles se dan sombra entre sí por la parte baja
          float sh = mix(1.0, smoothstep(-0.15, 0.75, vH), 0.75 * vI.w);
          vec3 c = treeLight(alb, N, V, ao, snow, sh, 1.0);
          gl_FragColor = vec4(grade(applyFog(c, vW)), alpha);
        }`,
    });
    const quad = new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]);
    const S = 192, bins = new Map<string, Tree[]>();
    for (const t of all) {
      const k = Math.floor(t.x / S) + '|' + Math.floor(t.z / S);
      (bins.get(k) ?? bins.set(k, []).get(k)!).push(t);
    }
    for (const list of bins.values()) {
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(quad, 3));
      g.setIndex([0, 1, 2, 0, 2, 3]);
      const P = new Float32Array(list.length * 4), R = new Float32Array(list.length * 4), K = new Float32Array(list.length);
      const box = new THREE.Box3(), v = new THREE.Vector3();
      list.forEach((t, i) => {
        P.set([t.x, t.y, t.z, t.s], i * 4);
        R.set([t.rot, t.snow, t.hue, t.dens], i * 4);
        K[i] = t.kind;
        box.expandByPoint(v.set(t.x - 4, t.y, t.z - 4));
        box.expandByPoint(v.set(t.x + 4, t.y + 24, t.z + 4));
      });
      g.setAttribute('iP', new THREE.InstancedBufferAttribute(P, 4));
      g.setAttribute('iR', new THREE.InstancedBufferAttribute(R, 4));
      g.setAttribute('iK', new THREE.InstancedBufferAttribute(K, 1));
      g.instanceCount = list.length;
      g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      const m = new THREE.Mesh(g, mat);
      m.matrixAutoUpdate = false;
      m.renderOrder = 20;
      this.group.add(m);
    }
  }

  /** Sombra de todo el bosque proyectada sobre el terreno (R: sol, G: luz de cielo). */
  bakeGroundShadow(f: HeightField, rocks: { x: number; z: number; r: number }[]) {
    const rt = new THREE.WebGLRenderTarget(1024, 2048, {
      depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 4,
    });
    const cam = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1);
    const n = this.trees.length, A = new Float32Array((n + rocks.length) * 4), B = new Float32Array((n + rocks.length) * 4), uS = { value: new THREE.Vector2() };
    const lay = () => {
      const hl = Math.hypot(SUN_DIR.x, SUN_DIR.z), sx = -SUN_DIR.x / hl, sz = -SUN_DIR.z / hl, tan = SUN_DIR.y / hl, th = Math.atan2(SUN_DIR.x, SUN_DIR.z); uS.value.set(sx, sz);
      this.trees.forEach((t, i) => {
        const p = this.protos[t.kind], H = p.height * t.s;
        const m = (f.height(t.x + sx * 10, t.z + sz * 10) - t.y) / 10;
        A.set([t.x, t.z, H / Math.max(0.22, tan + m), p.radius * t.s * treeWide(t.rot)], i * 4);
        const k = ((Math.round(((th - t.rot) / (Math.PI * 2)) * VIEWS) % VIEWS) + VIEWS) % VIEWS;
        B.set([k, t.kind, 0, 0], i * 4);
      });
    };
    lay();
    rocks.forEach((r, i) => { A.set([r.x, r.z, r.r * 1.5, r.r], (n + i) * 4); B.set([0, 0, 1, 0], (n + i) * 4); });
    const mk = (blob: boolean) => {
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]), 3));
      g.setIndex([0, 1, 2, 0, 2, 3]);
      g.setAttribute('iA', new THREE.InstancedBufferAttribute(A, 4));
      g.setAttribute('iB', new THREE.InstancedBufferAttribute(B, 4));
      g.instanceCount = n + rocks.length;
      const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
        depthTest: false, side: THREE.DoubleSide, transparent: true, blending: THREE.CustomBlending,
        blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendEquation: THREE.AddEquation,
        defines: blob ? { BLOB: 1 } : {},
        uniforms: { uA: { value: this.atlasA.texture }, uArea: G.uArea, uS },
        vertexShader: /* glsl */ `
          attribute vec4 iA, iB; uniform vec4 uArea; uniform vec2 uS; varying vec2 vUv, vQ; varying float vR;
          void main(){
            vec2 q = position.xy, s = vec2(-uS.y, uS.x);
            #ifdef BLOB
            vec2 p = iA.xy + (q * 2.0 - 1.0) * iA.w * 1.25;
            #else
            vec2 p = iA.xy + uS * q.y * iA.z + s * (q.x * 2.0 - 1.0) * iA.w;
            #endif
            vQ = q; vR = iB.z;
            vUv = (iB.xy * vec2(${TW}.0, ${TH}.0) + 2.0 + q * vec2(${TW - 4}.0, ${TH - 4}.0)) / vec2(${VIEWS * TW}.0, ${this.protos.length * TH}.0);
            gl_Position = vec4((p - uArea.xy) / uArea.zw * 2.0 - 1.0, 0.0, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform sampler2D uA; varying vec2 vUv, vQ; varying float vR;
          void main(){
            #ifdef BLOB
            float d = length(vQ * 2.0 - 1.0);
            gl_FragColor = vec4(1.0, 1.0 - 0.34 * smoothstep(1.0, 0.0, d), 1.0, 1.0);
            #else
            float a = vR > 0.5 ? smoothstep(1.0, 0.6, length(vQ * 2.0 - 1.0)) : texture2D(uA, vUv, 1.5).a;
            gl_FragColor = vec4(1.0 - a * 0.94, 1.0, 1.0, 1.0);
            #endif
          }`,
      }));
      mesh.frustumCulled = false;
      return mesh;
    };
    const s = new THREE.Scene(), parts = [mk(false), mk(true)];
    s.add(...parts);
    const r = this.renderer, draw = () => {
      const old = r.getClearColor(new THREE.Color()), oa = r.getClearAlpha();
      r.setClearColor(0xffffff, 1); r.setRenderTarget(rt); r.render(s, cam); r.setRenderTarget(null); r.setClearColor(old, oa);
    };
    draw(); G.uBaked.value = rt.texture;
    this.relight = () => { lay(); for (const m of parts) { const g = m.geometry as THREE.InstancedBufferGeometry; g.attributes.iA.needsUpdate = g.attributes.iB.needsUpdate = true; } draw(); };
  }
  /** Rehace la sombra de todo el mapa con el sol actual. */
  relight = () => {};
}
