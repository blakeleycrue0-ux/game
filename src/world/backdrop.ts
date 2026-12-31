/** Cielo, cordilleras y fondo de valle. */
import * as THREE from 'three';
import { farHeight, AREA } from './layout';
import { shader, SUN_DIR } from '../shaders';
import { smoothstep } from '../core/math';

export function makeSky() {
  const m = new THREE.Mesh(
    new THREE.SphereGeometry(1, 48, 32),
    shader({
      side: THREE.BackSide, depthWrite: false, depthTest: true,
      vertex: /* glsl */ `
        varying vec3 vD;
        void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }`,
      fragment: /* glsl */ `
        varying vec3 vD;
        float n(vec2 p){ return texture2D(uNoise, p).r; }
        void main(){
          vec3 d = normalize(vD);
          float h = max(d.y, 0.0);
          float s = max(dot(d, uSunDir), 0.0);
          vec3 zen = vec3(0.085, 0.215, 0.60), mid = vec3(0.24, 0.45, 0.88), hor = vec3(0.66, 0.79, 0.98);
          vec3 c = mix(hor, mid, 1.0 - exp(-h * 5.5));
          c = mix(c, zen, 1.0 - exp(-h * 1.9));
          c += uSunCol * (0.16 * pow(s, 6.0) + 0.20 * pow(s, 60.0) + 0.9 * pow(s, 900.0)) * vec3(1.0, 0.92, 0.80);
          c += uSunCol * 9.0 * smoothstep(0.99985, 0.99994, s);
          // cirros altos, estirados por el viento
          vec2 p = d.xz / (h + 0.16);
          vec2 q = mat2(0.86, 0.5, -0.5, 0.86) * p + vec2(uTime * 0.0006, 0.0);
          vec2 w = vec2(n(q * 0.045), n(q * 0.045 + 0.37)) - 0.5;
          float ci = n(q * vec2(0.035, 0.12) + w * 0.13) * 0.62 + n(q * vec2(0.09, 0.42) + w * 0.3) * 0.28 + n(q * vec2(0.3, 0.9) + w * 0.4) * 0.14;
          float cov = n(q * 0.017 + 0.61);
          float a = smoothstep(0.50, 0.80, ci + (cov - 0.5) * 0.9) * smoothstep(0.02, 0.22, h) * 0.75;
          vec3 cc = vec3(0.80, 0.88, 1.0) * 0.85 + uSunCol * (0.12 + 0.35 * pow(s, 8.0));
          c = mix(c, cc, a);
          // banco de nubes bajo, pegado al horizonte
          float az = atan(d.x, -d.z) / 6.2831853; // periódico: sin costura
          float b = textureLod(uNoise, vec2(az * 3.0 + uTime * 0.0002, d.y * 1.5), 0.0).r * 0.65 + textureLod(uNoise, vec2(az * 9.0, d.y * 5.0) + 0.2, 0.0).r * 0.35;
          float band = smoothstep(0.46, 0.64, b + 0.10 - abs(d.y - 0.135) * 2.1) * smoothstep(0.03, 0.10, d.y);
          c = mix(c, vec3(0.78, 0.86, 1.0) + uSunCol * (0.05 + 0.25 * pow(s, 5.0)), band * 0.62);
          if (d.y < 0.0) c = mix(c, uFogCol, smoothstep(0.0, -0.06, d.y));
          gl_FragColor = vec4(grade(c) + (ign(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
        }`,
    }),
  );
  m.frustumCulled = false;
  m.renderOrder = 50; // tras lo opaco: solo rellena lo que queda libre
  return m;
}

function axis(lo: number, hi: number, inner0: number, inner1: number, step: number, cap: number) {
  const a: number[] = [];
  let s = 20, p = inner0;
  const left: number[] = [];
  while (p > lo) { p -= s; s = Math.min(cap, s * 1.045); left.push(p); }
  a.push(...left.reverse());
  for (let x = inner0; x < inner1 - 1; x += step) a.push(x);
  p = inner1; s = 20;
  a.push(p);
  while (p < hi) { p += s; s = Math.min(cap, s * 1.045); a.push(p); }
  return a;
}

export class Backdrop {
  readonly group = new THREE.Group();
  private xs = axis(-7200, 7200, AREA.x0, AREA.x0 + AREA.w, 64, 52);
  private zs = axis(-8200, 1800, AREA.z0, AREA.z0 + AREA.d, 64, 52);

  /** altura interpolada de la malla lejana (disponible tras build) */
  at: (x: number, z: number) => number = () => 0;

  *build(): Generator<number> {
    const { xs, zs } = this, nx = xs.length, nz = zs.length;
    const H = new Float32Array(nx * nz);
    const inside = (x: number, z: number, m = 0) =>
      x > AREA.x0 + m && x < AREA.x0 + AREA.w - m && z > AREA.z0 + m && z < AREA.z0 + AREA.d - m;
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) H[j * nx + i] = inside(xs[i], zs[j], 1) ? 0 : farHeight(xs[i], zs[j]);
      if (j % 12 === 0) yield (j / nz) * 0.8;
    }
    const find = (a: number[], v: number) => {
      let lo = 0, hi = a.length - 2;
      while (lo < hi) { const m = (lo + hi + 1) >> 1; if (a[m] <= v) lo = m; else hi = m - 1; }
      return lo;
    };
    const at = (x: number, z: number) => {
      const i = find(xs, x), j = find(zs, z);
      const u = (x - xs[i]) / (xs[i + 1] - xs[i]), v = (z - zs[j]) / (zs[j + 1] - zs[j]), k = j * nx + i;
      return (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + nx] * (1 - u) + H[k + nx + 1] * u) * v;
    };
    this.at = at;
    const pos = new Float32Array(nx * nz * 3), nor = new Float32Array(nx * nz * 3), sh = new Float32Array(nx * nz);
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i, x = xs[i], z = zs[j], y = H[k];
        pos.set([x, y, z], k * 3);
        const i0 = Math.max(0, i - 1), i1 = Math.min(nx - 1, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(nz - 1, j + 1);
        const gx = inside(xs[i0], z, 1) || inside(xs[i1], z, 1) ? 0 : (H[j * nx + i1] - H[j * nx + i0]) / (xs[i1] - xs[i0]);
        const gz = inside(x, zs[j0], 1) || inside(x, zs[j1], 1) ? 0 : (H[j1 * nx + i] - H[j0 * nx + i]) / (zs[j1] - zs[j0]);
        const l = 1 / Math.hypot(gx, 1, gz);
        nor.set([-gx * l, l, -gz * l], k * 3);
        // sombra arrojada entre cumbres, marchando hacia el sol
        let vis = 1;
        if (y > -120 && Math.hypot(x, z + 900) > 1500) {
          const hx = SUN_DIR.x / Math.hypot(SUN_DIR.x, SUN_DIR.z), hz = SUN_DIR.z / Math.hypot(SUN_DIR.x, SUN_DIR.z);
          const tan = SUN_DIR.y / Math.hypot(SUN_DIR.x, SUN_DIR.z);
          for (let s = 60, n = 0; n < 16; n++, s *= 1.22) {
            const X = x + hx * s, Z = z + hz * s;
            if (X < xs[0] || X > xs[nx - 1] || Z < zs[0] || Z > zs[nz - 1] || inside(X, Z)) break;
            const over = at(X, Z) - (y + 6 + tan * s);
            vis = Math.min(vis, 1 - smoothstep(-0.02 * s, 0.05 * s, over));
          }
        }
        sh[k] = vis;
      }
    yield 0.95;
    const P = new THREE.BufferAttribute(pos, 3), N = new THREE.BufferAttribute(nor, 3), S = new THREE.BufferAttribute(sh, 1);
    const mat = farMaterial();
    const T = 48;
    for (let tj = 0; tj < nz - 1; tj += T)
      for (let ti = 0; ti < nx - 1; ti += T) {
        const ix: number[] = [];
        const box = new THREE.Box3();
        const p = new THREE.Vector3();
        for (let j = tj; j < Math.min(nz - 1, tj + T); j++)
          for (let i = ti; i < Math.min(nx - 1, ti + T); i++) {
            if (inside((xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2)) continue;
            const k = j * nx + i;
            ix.push(k, k + nx, k + 1, k + 1, k + nx, k + nx + 1);
            box.expandByPoint(p.fromArray(pos, k * 3));
            box.expandByPoint(p.fromArray(pos, (k + nx + 1) * 3));
          }
        if (!ix.length) continue;
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', P);
        g.setAttribute('normal', N);
        g.setAttribute('aSh', S);
        g.setIndex(ix);
        g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
        const m = new THREE.Mesh(g, mat);
        m.matrixAutoUpdate = false;
        m.renderOrder = 40;
        this.group.add(m);
      }
  }
}

function farMaterial() {
  return shader({
    vertex: /* glsl */ `
      attribute float aSh; varying vec3 vW, vN; varying float vS;
      void main(){ vW = position; vN = normal; vS = aSh; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
    fragment: /* glsl */ `
      varying vec3 vW, vN; varying float vS;
      float hN(vec2 p){ return texture2D(uNoise, p).r; }
      void main(){
        vec3 N = normalize(vN);
        // relieve fino por gradiente de ruido, más marcado en paredes
        float steep = 1.0 - N.y;
        vec2 e = vec2(1.0 / 256.0, 0.0);
        vec2 g = vec2(0.0);
        vec2 p = vW.xz * 0.0011 + vec2(0.0, vW.y * 0.0007);
        g += vec2(hN(p + e) - hN(p - e), hN(p + e.yx) - hN(p - e.yx)) * 1.0;
        p = vW.xz * 0.0041 + vec2(vW.y * 0.0021, 0.0);
        g += vec2(hN(p + e) - hN(p - e), hN(p + e.yx) - hN(p - e.yx)) * 0.9;
        N = normalize(N - vec3(g.x, 0.0, g.y) * (1.1 + 5.0 * steep));
        float nl = max(dot(N, uSunDir), 0.0);
        float v1 = hN(vW.xz * 0.0009), v2 = hN(vW.xz * 0.006 + vec2(vW.y * 0.004, 0.0));
        // roca donde no aguanta la nieve
        float rock = smoothstep(0.30, 0.50, steep + (v2 - 0.5) * 0.42 + (v1 - 0.5) * 0.16);
        vec3 alb = mix(vec3(0.90, 0.93, 0.97), vec3(0.17, 0.165, 0.175) * (0.6 + 0.8 * v2), rock * 0.92);
        // bosque de fondo con límite arbolado irregular
        float line = 300.0 + (v1 - 0.5) * 520.0;
        float wood = (1.0 - smoothstep(line - 130.0, line + 60.0, vW.y)) * (1.0 - smoothstep(0.45, 0.6, steep));
        float patchy = smoothstep(0.36, 0.52, hN(vW.xz * 0.0013 + 0.4) * 0.6 + hN(vW.xz * 0.0052) * 0.4 + (1.0 - smoothstep(-140.0, 40.0, vW.y)) * -0.12);
        float speck = texture2D(uNoise, vW.xz * 0.035).g;
        float cover = wood * patchy;
        float tree = smoothstep(0.62, 0.38, speck - cover * 0.32 + 0.16) * cover;
        alb = mix(alb, vec3(0.050, 0.075, 0.062) + 0.10 * speck * speck, tree * 0.93);
        vec3 amb = uSkyCol * (0.42 + 0.36 * N.y) + uBounce * 0.12;
        vec3 c = alb * (uSunCol * mix(nl, nl * 0.75 + 0.1, tree) * vS + amb * mix(1.0, 0.62, tree));
        gl_FragColor = vec4(grade(applyFog(c, vW)), 1.0);
      }`,
  });
}
