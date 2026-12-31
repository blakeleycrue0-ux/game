import * as THREE from 'three';
import { AREA, FINISH_Z, PADS, pisteAt, TRAIL, LEDGE } from './layout';
import type { HeightField } from './terrain';
import type { Tree } from './forest';
import { noise2 } from '../core/noise';
import { lerp, rng } from '../core/math';
import { shader, SHADOWS, SNOW } from '../shaders';

export interface Rock { x: number; y: number; z: number; r: number; sy: number; rot: number; kind: number }

export function placeRocks(f: HeightField, trees: Tree[]): Rock[] {
  const r = rng(404), out: Rock[] = [];
  const add = (x: number, z: number, s: number) => {
    if (x < AREA.x0 + 5 || x > -AREA.x0 - 5 || z < AREA.z0 + 5 || z > AREA.z0 + AREA.d - 5) return;
    if (f.edgeAt(x, z) < 2.2 + s || PADS.some((p) => Math.abs(x - p.x) < p.hx + 6 + s && Math.abs(z - p.z) < p.hz + 6 + s)) return;
    for (const o of out) if ((o.x - x) ** 2 + (o.z - z) ** 2 < (o.r + s) ** 2 * 0.35) return;
    out.push({ x, z, y: f.height(x, z) - s * 0.12, r: s, sy: lerp(0.62, 1.05, r()), rot: r() * 6.283, kind: (r() * 4) | 0 });
  };
  const cluster = (x: number, z: number, n: number, s: number, spread: number) => {
    for (let i = 0; i < n; i++) {
      const a = r() * 6.283, d = Math.sqrt(r()) * spread * (i ? 1 : 0);
      add(x + Math.cos(a) * d, z + Math.sin(a) * d, s * (i ? lerp(0.18, 0.62, r() * r()) : 1));
    }
  };
  // crestón de la cima y miradores
  cluster(-98, 44, 14, 4.4, 13); cluster(36, 66, 12, 3.6, 10); cluster(-70, -18, 9, 3.2, 10); cluster(44, -14, 7, 2.4, 8); cluster(-46, -58, 7, 2.6, 8); cluster(-4, 84, 10, 3.6, 9);
  cluster(66, -120, 7, 2.9, 8);
  // hitos repartidos por la bajada
  for (const z of [-205, -300, -455, -575, -700, -800, -905, -1010, -1105]) {
    const [cx, hw] = pisteAt(z), s = r() < 0.5 ? -1 : 1;
    cluster(cx + s * (hw + 7 + r() * 7), z, 5 + r() * 4, lerp(1.3, 2.7, r()), 6);
  }
  for (let i = 1; i < TRAIL.length - 1; i++) {
    const [z, x, hw] = TRAIL[i], s = i % 2 ? 1 : -1;
    cluster(x + s * (hw + 5), z + 12, 4, lerp(1.1, 2.0, r()), 4);
  }
  // afloramientos en los escalones del terreno
  for (let k = 0; k < 5200; k++) {
    const x = lerp(-300, 300, r()), z = lerp(FINISH_Z - 90, 90, r());
    const c = noise2(x * 0.013 - 30, z * 0.013 + 12);
    if (c > 0.40 && c < 0.60 && r() < 0.2) cluster(x, z, 3, lerp(0.7, 2.4, r() * r()), 3.5);
    else if (r() < 0.018) add(x, z, lerp(0.35, 1.0, r() * r()));
  }
  // no dejar árboles creciendo dentro de rocas grandes
  for (let i = trees.length - 1; i >= 0; i--) {
    const t = trees[i];
    if (out.some((o) => o.r > 0.8 && (o.x - t.x) ** 2 + (o.z - t.z) ** 2 < (o.r * 0.9) ** 2)) trees.splice(i, 1);
  }
  return out.filter((o) => Math.hypot(o.x - LEDGE.x, o.z - LEDGE.z) > LEDGE.clear);
}

/** Bloque: esfera recortada por planos aleatorios (fracturas) + rugosidad. */
function rockGeo(seed: number, detail: number) {
  const r = rng(seed * 977 + 3), g = new THREE.IcosahedronGeometry(1, detail);
  const planes: [THREE.Vector3, number][] = [];
  for (let i = 0; i < 11; i++)
    planes.push([new THREE.Vector3(r() - 0.5, (r() - 0.5) * 0.9, r() - 0.5).normalize(), lerp(0.62, 0.92, r())]);
  const p = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3(), d = new THREE.Vector3();
  const nor = new Float32Array(p.count * 3);
  const radius = (q: THREE.Vector3) => {
    let m = 1.15;
    for (const [n, k] of planes) {
      const c = q.dot(n);
      if (c > 0.05) {
        const t = k / c;
        // mínimo suave: aristas gastadas, no de cristal
        const h = Math.max(0.05 - Math.abs(m - t), 0) / 0.05;
        m = Math.min(m, t) - h * h * 0.0125;
      }
    }
    return m * (1 + noise2(q.x * 3.1 + seed * 7, q.y * 3.1 + q.z * 2.3) * 0.05 + noise2(q.x * 7 + q.z * 5, q.y * 8 + seed) * 0.022);
  };
  const a = new THREE.Vector3(), b = new THREE.Vector3(), t1 = new THREE.Vector3(), t2 = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    d.fromBufferAttribute(p, i).normalize();
    v.copy(d).multiplyScalar(radius(d));
    p.setXYZ(i, v.x, v.y, v.z);
    t1.set(d.y, d.z, -d.x).cross(d).normalize(); t2.copy(d).cross(t1);
    const e = 0.05;
    a.copy(d).addScaledVector(t1, e).normalize(); a.multiplyScalar(radius(a)).sub(v);
    b.copy(d).addScaledVector(t2, e).normalize(); b.multiplyScalar(radius(b)).sub(v);
    a.cross(b).normalize();
    if (a.dot(d) < 0) a.negate();
    nor.set([a.x, a.y, a.z], i * 3);
  }
  const o = new THREE.BufferGeometry();
  o.setAttribute('position', p);
  o.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return o;
}

export class Rocks {
  readonly group = new THREE.Group();
  readonly shadowGroup = new THREE.Group();
  constructor(rocks: Rock[]) {
    const mat = shader({
      vertex: /* glsl */ `
        varying vec3 vW, vN; varying vec3 vL;
        void main(){ vec4 w = instanceMatrix * vec4(position, 1.0); vW = w.xyz; vL = position;
          mat3 m = mat3(instanceMatrix); vN = m * (normal / vec3(dot(m[0],m[0]), dot(m[1],m[1]), dot(m[2],m[2])));
          gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragment: SHADOWS + SNOW + /* glsl */ `
        varying vec3 vW, vN; varying vec3 vL;
        void main(){
          vec3 N = normalize(vN), an = pow(abs(N), vec3(4.0)); an /= an.x + an.y + an.z;
          vec3 q = vW * 0.11;
          #define TRI(s) (texture2D(uNoise, q.zy*s)*an.x + texture2D(uNoise, q.xz*s)*an.y + texture2D(uNoise, q.xy*s)*an.z)
          vec4 a = TRI(1.0), b = TRI(4.0);
          // estratos inclinados + grietas
          float st = texture2D(uNoise, vec2((vW.y + vW.x * 0.35 + a.r * 0.5) * 0.33, 0.3)).r;
          float crack = smoothstep(0.0, 0.09, abs(a.r - 0.5)) * smoothstep(0.0, 0.14, abs(b.r - 0.47));
          vec3 alb = mix(vec3(0.115, 0.112, 0.115), vec3(0.30, 0.285, 0.27), a.g * 0.55 + st * 0.6 - 0.1);
          alb = mix(alb, vec3(0.30, 0.22, 0.14), smoothstep(0.58, 0.75, b.r) * 0.35);
          alb = mix(alb, vec3(0.21, 0.23, 0.15), smoothstep(0.60, 0.72, a.r) * 0.5);
          alb *= mix(0.45, 1.0, crack);
          vec3 bump = vec3(dFdx(b.g + a.g), dFdy(b.g + a.g), 0.0);
          vec3 dpx = dFdx(vW), dpy = dFdy(vW);
          vec3 r1 = cross(dpy, N), r2 = cross(N, dpx);
          float det = dot(dpx, r1);
          float dist = distance(cameraPosition, vW);
          vec3 g = sign(det) * (bump.x * r1 + bump.y * r2);
          vec3 Nr = normalize(abs(det) * N - g * 0.16 * (1.0 - smoothstep(12.0, 60.0, dist)));
          // la nieve se queda en repisas y cubre la coronación
          float snow = smoothstep(0.44, 0.62, N.y + (a.g - 0.5) * 0.5 + (b.r - 0.5) * 0.22);
          vec3 V = normalize(cameraPosition - vW);
          float sh = min(treeShadow(vW + N * 0.1, 0.003), skierShadow(vW, 0.004));
          float ao = mix(0.55, 1.0, smoothstep(-0.35, 0.5, vL.y));
          float nl = max(dot(Nr, uSunDir), 0.0);
          vec3 amb = mix(uBounce * 0.6, uSkyCol * 0.75, N.y * 0.5 + 0.5) * ao;
          vec3 c = alb * (uSunCol * nl * sh + amb);
          vec3 sn = snowLight(normalize(N + vec3(0.0, 0.5, 0.0) + (Nr - N) * 0.3), V, vW, sh, ao, dist);
          c = mix(c, sn, snow);
          gl_FragColor = vec4(grade(applyFog(c, vW)), 1.0);
        }`,
    });
    const depth = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    // por tamaño: las grandes merecen más polígonos; las pequeñas no
    for (const big of [true, false])
      for (let k = 0; k < 4; k++) {
        const list = rocks.filter((r) => r.kind === k && r.r > 1.2 === big);
        if (!list.length) continue;
        const geo = rockGeo(k, big ? 8 : 3);
        // troceado por franjas para que el frustum descarte lo que no se ve
        const bands = new Map<number, Rock[]>();
        for (const r of list) { const b = Math.floor(r.z / 260); (bands.get(b) ?? bands.set(b, []).get(b)!).push(r); }
        for (const l of bands.values()) {
          const m = new THREE.InstancedMesh(geo, mat, l.length), s = new THREE.InstancedMesh(geo, depth, l.length);
          const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
          l.forEach((r, i) => {
            M.compose(new THREE.Vector3(r.x, r.y, r.z), q.setFromEuler(e.set(0, r.rot, 0)), new THREE.Vector3(r.r, r.r * r.sy, r.r * 0.9));
            m.setMatrixAt(i, M); s.setMatrixAt(i, M);
          });
          m.computeBoundingSphere(); s.computeBoundingSphere();
          m.renderOrder = 15;
          this.group.add(m);
          if (big) this.shadowGroup.add(s);
        }
      }
  }
}
