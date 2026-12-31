/** Cielo, cordilleras y fondo de valle. */
import * as THREE from 'three';
import { areaDist, farHeight, AREA } from './layout';
import { ALPS, alpsHeight } from './alps';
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
          vec3 zen = vec3(0.075, 0.185, 0.52), mid = vec3(0.21, 0.40, 0.80), hor = vec3(0.60, 0.73, 0.93);
          vec3 c = mix(hor, mid, 1.0 - exp(-h * 5.5));
          c = mix(c, zen, 1.0 - exp(-h * 1.9));
          c *= uDayK; c = mix(c, vec3(1.15, 0.46, 0.20) * (0.25 + 0.75 * pow(max(dot(normalize(d.xz + 1e-4), normalize(uSunDir.xz)), 0.0), 2.0)) * 0.8, uGlow * exp(-h * 7.0) * 0.75);
          if (uNight > 0.4 && h > 0.0) { vec3 q3 = d * 190.0, id3 = floor(q3); vec3 r3 = fract(sin(vec3(dot(id3, vec3(12.99, 78.23, 37.72)), dot(id3, vec3(39.35, 11.14, 83.16)), dot(id3, vec3(73.16, 52.24, 9.15)))) * 43758.55); c += vec3(0.85, 0.92, 1.0) * step(0.9965, r3.x) * smoothstep(0.32, 0.0, length(fract(q3) - 0.5)) * (0.15 + r3.y) * smoothstep(0.4, 1.0, uNight) * smoothstep(0.02, 0.25, h) * 0.55; }
          c += uSunCol * (0.16 * pow(s, 6.0) + 0.20 * pow(s, 60.0) + 0.9 * pow(s, 900.0)) * vec3(1.0, 0.92, 0.80);
          c += uSunCol * 9.0 * smoothstep(0.99985, 0.99994, s);
          // cirros altos, estirados por el viento
          vec2 p = d.xz / (h + 0.16);
          vec2 q = mat2(0.86, 0.5, -0.5, 0.86) * p + vec2(uTime * 0.0006, 0.0);
          vec2 w = vec2(n(q * 0.045), n(q * 0.045 + 0.37)) - 0.5;
          float ci = n(q * vec2(0.035, 0.12) + w * 0.13) * 0.62 + n(q * vec2(0.09, 0.42) + w * 0.3) * 0.28 + n(q * vec2(0.3, 0.9) + w * 0.4) * 0.14;
          float cov = n(q * 0.017 + 0.61);
          float a = smoothstep(0.50, 0.80, ci + (cov - 0.5) * 0.9) * smoothstep(0.02, 0.22, h) * 0.75;
          vec3 cc = vec3(0.80, 0.88, 1.0) * uDayK * 0.85 + uSunCol * (0.12 + 0.35 * pow(s, 8.0));
          c = mix(c, cc, a);
          // banco de nubes bajo, pegado al horizonte
          float az = atan(d.x, -d.z) / 6.2831853; // periódico: sin costura
          float b = textureLod(uNoise, vec2(az * 3.0 + uTime * 0.0002, d.y * 1.5), 0.0).r * 0.65 + textureLod(uNoise, vec2(az * 9.0, d.y * 5.0) + 0.2, 0.0).r * 0.35;
          float band = smoothstep(0.46, 0.64, b + 0.10 - abs(d.y - 0.135) * 2.1) * smoothstep(0.03, 0.10, d.y);
          c = mix(c, vec3(0.78, 0.86, 1.0) * uDayK + uSunCol * (0.05 + 0.25 * pow(s, 5.0)), band * 0.62);
          if (d.y < 0.0) c = mix(c, uFogCol, smoothstep(0.0, -0.06, d.y));
          c = mix(c, vec3(0.62, 0.69, 0.80) * uDayK * (0.92 + 0.14 * h), smoothstep(0.0, 0.7, uStorm));
          gl_FragColor = vec4(grade(c) + (ign(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
        }`,
    }),
  );
  m.frustumCulled = false;
  m.renderOrder = 50; // tras lo opaco: solo rellena lo que queda libre
  return m;
}

function axis(lo: number, hi: number, inner0: number, inner1: number, step: number) {
  // paso creciente: fino junto a la pista, ~1,3 % de la distancia a lo lejos
  const a: number[] = [];
  const next = (d: number) => Math.min(150, Math.max(16, 16 + d * 0.026 - Math.max(0, d - 1600) * 0.013));
  const left: number[] = [];
  for (let p = inner0, d = 0; p > lo; ) { const s = next(d); p -= s; d += s; left.push(p); }
  a.push(...left.reverse());
  for (let x = inner0; x < inner1 - 1; x += step) a.push(x);
  a.push(inner1);
  for (let p = inner1, d = 0; p < hi; ) { const s = next(d); p += s; d += s; a.push(p); }
  return a;
}

export class Backdrop {
  readonly group = new THREE.Group();
  private xs = axis(-8900, 8900, AREA.x0, AREA.x0 + AREA.w, 64);
  private zs = axis(-12400, 5000, AREA.z0, AREA.z0 + AREA.d, 64);

  /** altura interpolada de la malla lejana (disponible tras build) */
  at: (x: number, z: number) => number = () => 0;

  *build(): Generator<number> {
    const { xs, zs } = this, nx = xs.length, nz = zs.length;
    // ---- relieve a 24 m: normales, sombras entre cumbres y concavidad en una textura
    const { n, step, x0, z0 } = ALPS, F = new Float32Array(n * n);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const x = x0 + i * step, z = z0 + j * step;
        F[j * n + i] = areaDist(x, z) < 760 ? farHeight(x, z) : alpsHeight(x, z);
      }
      if (j % 24 === 0) yield (j / n) * 0.45;
    }
    const tex = new Uint8Array(n * n * 4);
    const hl = Math.hypot(SUN_DIR.x, SUN_DIR.z), hx = SUN_DIR.x / hl, hz = SUN_DIR.z / hl, tan = SUN_DIR.y / hl;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const k = j * n + i, i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(n - 1, j + 1);
        const gx = (F[j * n + i1] - F[j * n + i0]) / ((i1 - i0) * step), gz = (F[j1 * n + i] - F[j0 * n + i]) / ((j1 - j0) * step);
        const l = 1 / Math.hypot(gx, 1, gz);
        let vis = 1;
        for (let s = 1.6, q = 0; q < 15; q++, s *= 1.32) {
          const X = Math.round(i + hx * s), Z = Math.round(j + hz * s);
          if (X < 0 || Z < 0 || X >= n || Z >= n) break;
          const over = F[Z * n + X] - (F[k] + 8 + tan * s * step);
          vis = Math.min(vis, 1 - smoothstep(-0.03 * s * step, 0.03 * s * step, over));
        }
        const cv = (F[j * n + i0] + F[j * n + i1] + F[j0 * n + i] + F[j1 * n + i]) / 4 - F[k];
        const o = k * 4;
        tex[o] = 127.5 - gx * l * 127.5; tex[o + 1] = 127.5 - gz * l * 127.5;
        tex[o + 2] = vis * 255; tex[o + 3] = Math.max(0, Math.min(255, 128 + cv * 9));
      }
      if (j % 48 === 0) yield 0.45 + (j / n) * 0.35;
    }
    const map = new THREE.DataTexture(tex, n, n, THREE.RGBAFormat);
    map.magFilter = THREE.LinearFilter; map.minFilter = THREE.LinearMipmapLinearFilter;
    map.generateMipmaps = true; map.anisotropy = 4; map.needsUpdate = true;

    const H = new Float32Array(nx * nz);
    const inside = (x: number, z: number, m = 0) =>
      x > AREA.x0 + m && x < AREA.x0 + AREA.w - m && z > AREA.z0 + m && z < AREA.z0 + AREA.d - m;
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) H[j * nx + i] = inside(xs[i], zs[j], 1) ? 0 : farHeight(xs[i], zs[j]);
      if (j % 24 === 0) yield 0.8 + (j / nz) * 0.15;
    }
    const find = (a: number[], v: number) => {
      let lo = 0, hi = a.length - 2;
      while (lo < hi) { const m = (lo + hi + 1) >> 1; if (a[m] <= v) lo = m; else hi = m - 1; }
      return lo;
    };
    this.at = (x, z) => {
      const i = find(xs, x), j = find(zs, z);
      const u = (x - xs[i]) / (xs[i + 1] - xs[i]), v = (z - zs[j]) / (zs[j + 1] - zs[j]), k = j * nx + i;
      return (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + nx] * (1 - u) + H[k + nx + 1] * u) * v;
    };
    const pos = new Float32Array(nx * nz * 3);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) pos.set([xs[i], H[j * nx + i], zs[j]], (j * nx + i) * 3);
    const P = new THREE.BufferAttribute(pos, 3), mat = farMaterial(map), T = 48;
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
        g.setIndex(ix);
        g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
        const m = new THREE.Mesh(g, mat);
        m.matrixAutoUpdate = false;
        m.renderOrder = 40;
        this.group.add(m);
      }
  }
}

function farMaterial(map: THREE.Texture) {
  return shader({
    uniforms: { uMap: { value: map } },
    vertex: /* glsl */ `
      varying vec3 vW;
      void main(){ vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
    fragment: /* glsl */ `
      varying vec3 vW; uniform sampler2D uMap;
      float hN(vec2 p){ return texture2D(uNoise, p).r; }
      void main(){
        vec2 uv = (vW.xz - vec2(${ALPS.x0}.0, ${ALPS.z0}.0)) / ${ALPS.n * ALPS.step}.0 + 0.5 / ${ALPS.n}.0;
        vec4 t = texture2D(uMap, uv);
        vec3 N; N.xz = t.rg * 2.0 - 1.0; N.y = sqrt(max(0.02, 1.0 - dot(N.xz, N.xz)));
        float steep = 1.0 - N.y, cv = (t.a - 0.5) * 2.0; // cv>0: canal, <0: arista
        float dist = distance(cameraPosition, vW);
        // relieve por debajo de los 24 m: costillas que bajan por la línea de máxima pendiente
        vec2 dn = normalize(N.xz + 1e-4), sd = vec2(-dn.y, dn.x);
        vec2 fl = vec2(dot(vW.xz, sd), dot(vW.xz, dn) * 0.28 + vW.y * 0.2);
        vec2 e = vec2(1.0 / 256.0, 0.0);
        float a0 = hN(vW.xz * 0.0043), rib = hN(vW.xz * 0.0105 + vec2(vW.y * 0.0031, 0.0));
        vec2 g = vec2(hN(vW.xz * 0.0043 + e) - a0, hN(vW.xz * 0.0043 + e.yx) - a0) * 2.6
          + vec2(hN(vW.xz * 0.0105 + vec2(vW.y * 0.0031, 0.0) + e) - rib, hN(vW.xz * 0.0105 + vec2(vW.y * 0.0031, 0.0) + e.yx) - rib) * 2.2 * (1.0 - smoothstep(1500.0, 4500.0, dist));
        N = normalize(N - vec3(g.x, 0.0, g.y) * (0.5 + 3.2 * smoothstep(0.08, 0.35, steep)));
        float nl = max(dot(N, uSunDir), 0.0);
        float v1 = hN(vW.xz * 0.00062), v2 = hN(vW.xz * 0.0052 + vec2(vW.y * 0.0036, 0.0)), v3 = texture2D(uNoise, vW.xz * 0.017 + vec2(0.0, vW.y * 0.011)).g;
        // roca: paredes y aristas barridas; la nieve se queda en canales y repisas
        float ledge = hN(vec2(vW.y * 0.0125 + v1 * 1.4, (vW.x + vW.z) * 0.00045));
        float rk = steep + (v2 - 0.5) * 0.17 + (v3 - 0.5) * 0.11 + (ledge - 0.5) * 0.10 * (1.0 - smoothstep(2500.0, 6000.0, dist)) - cv * 0.30 + smoothstep(200.0, 1600.0, vW.y) * 0.05;
        float rock = smoothstep(0.225, 0.315, rk);
        vec3 stone = mix(vec3(0.145, 0.142, 0.150), vec3(0.265, 0.245, 0.225), v1) * (0.62 + 0.76 * v3) * (1.0 + (ledge - 0.5) * 0.5 * (1.0 - smoothstep(2000.0, 5000.0, dist)));
        // nieve prendida en la roca: nunca es una mancha uniforme
        stone = mix(stone, vec3(0.80, 0.84, 0.90), smoothstep(0.54, 0.78, v3 * 0.4 + v2 * 0.55 + N.y * 0.3 - 0.12) * 0.6);
        vec3 snow = vec3(0.83, 0.86, 0.905) * (0.94 + 0.12 * v2);
        vec3 alb = mix(snow, stone, rock);
        // bosque con límite arbolado irregular, más bajo en canales de alud
        float line = 330.0 + (v1 - 0.5) * 420.0 - max(cv, 0.0) * 160.0;
        float wood = (1.0 - smoothstep(line - 170.0, line + 50.0, vW.y)) * (1.0 - smoothstep(0.38, 0.50, steep));
        float patchy = smoothstep(0.40, 0.56, hN(vW.xz * 0.0013 + 0.4) * 0.55 + hN(vW.xz * 0.0052) * 0.45 + 0.06);
        float speck = texture2D(uNoise, vW.xz * 0.035).g;
        float cover = wood * patchy;
        float tree = smoothstep(0.62, 0.36, speck - cover * 0.34 + 0.16) * cover;
        alb = mix(alb, vec3(0.060, 0.078, 0.070) + 0.16 * speck * speck, tree * 0.92);
        float occ = clamp(1.0 - cv * 0.35, 0.62, 1.12);
        vec3 amb = uSkyCol * (0.42 + 0.36 * N.y) + uBounce * 0.12;
        vec3 c = alb * (uSunCol * mix(nl, nl * 0.72 + 0.08, tree) * mix(1.0, t.b, uFarSh) + amb * occ * mix(1.0, 0.62, tree));
        gl_FragColor = vec4(grade(applyFog(c, vW)), 1.0);
      }`,
  });
}
