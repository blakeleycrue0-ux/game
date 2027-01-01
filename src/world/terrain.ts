import { CUT, runsNear } from './runs';
import * as THREE from 'three';
import { AREA, heightAt, iceAt, PADS, pisteAt, trailAt, trailExists, type Surface } from './layout';
import { clamp, clamp01, smoothstep } from '../core/math';
import { YARD } from './yard';
import { COMMON, G, SHADOWS, SNOW, shader } from '../shaders';

/** Rejilla de alturas a 1 m. La física y la malla leen exactamente los mismos datos. */
export class HeightField {
  readonly nx = AREA.w + 1;
  readonly nz = AREA.d + 1;
  readonly h = new Float32Array(this.nx * this.nz);
  readonly groom = new Uint8Array(this.nx * this.nz);
  readonly edge = new Float32Array(this.nx * this.nz);
  /** rejilla de 2 m. R: hielo, G: nieve pisoteada (explanadas), 0..255 */
  readonly sx = (AREA.w >> 1) + 1;
  readonly sz = (AREA.d >> 1) + 1;
  readonly surf = new Uint8Array(this.sx * this.sz * 4);

  /** Genera por franjas para poder pintar el progreso de carga. */
  *generate(): Generator<number> {
    const s: Surface = { groom: 0, edge: 0, main: 0 };
    for (let j = 0; j < this.nz; j++) {
      for (let i = 0; i < this.nx; i++) {
        const k = j * this.nx + i;
        this.h[k] = heightAt(AREA.x0 + i, AREA.z0 + j, s);
        this.groom[k] = s.groom * 255;
        this.edge[k] = s.edge;
      }
      if (j % 48 === 0) yield j / this.nz;
    }
    for (let j = 0; j < this.sz; j++)
      for (let i = 0; i < this.sx; i++) {
        const x = AREA.x0 + i * 2, z = AREA.z0 + j * 2, o = (j * this.sx + i) * 4;
        let t = 0;
        for (const p of PADS) t = Math.max(t, smoothstep(4, -3, Math.max(Math.abs(x - p.x) - p.hx, Math.abs(z - p.z) - p.hz)));
        this.surf[o] = runsNear(x, z).some((h) => CUT[h.run].id === 'park' && h.d < h.h + 2) ? 0 : 255 * iceAt(x, z, this.groomAt(x, z)) * (1 - t); // el snowpark se prepara cada noche: sin placas
        this.surf[o + 1] = 255 * t;
        this.surf[o + 3] = 255;
      }
  }

  height(x: number, z: number) {
    const fx = clamp(x - AREA.x0, 0, this.nx - 1.001), fz = clamp(z - AREA.z0, 0, this.nz - 1.001);
    const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * this.nx + i, h = this.h;
    // misma diagonal que los triángulos de la malla
    return u + v < 1
      ? h[k] + u * (h[k + 1] - h[k]) + v * (h[k + this.nx] - h[k])
      : h[k + this.nx + 1] + (1 - u) * (h[k + this.nx] - h[k + this.nx + 1]) + (1 - v) * (h[k + 1] - h[k + this.nx + 1]);
  }

  /** Normal suavizada sobre `r` metros (la huella de unos esquís no nota cada arista). */
  normal(x: number, z: number, out: THREE.Vector3, r = 1.1) {
    const dx = (this.height(x + r, z) - this.height(x - r, z)) / (2 * r);
    const dz = (this.height(x, z + r) - this.height(x, z - r)) / (2 * r);
    return out.set(-dx, 1, -dz).normalize();
  }

  groomAt(x: number, z: number) {
    const i = Math.round(clamp(x - AREA.x0, 0, this.nx - 1)), j = Math.round(clamp(z - AREA.z0, 0, this.nz - 1));
    return this.groom[j * this.nx + i] / 255;
  }
  iceAt(x: number, z: number) {
    const i = Math.round(clamp((x - AREA.x0) / 2, 0, this.sx - 1)), j = Math.round(clamp((z - AREA.z0) / 2, 0, this.sz - 1));
    return this.surf[(j * this.sx + i) * 4] / 255;
  }
  edgeAt(x: number, z: number) {
    const i = Math.round(clamp(x - AREA.x0, 0, this.nx - 1)), j = Math.round(clamp(z - AREA.z0, 0, this.nz - 1));
    return this.edge[j * this.nx + i];
  }
}

const CHUNK = 64;
const STEPS = [1, 2, 4, 8];

interface Chunk { mesh: THREE.Mesh; geos: (THREE.BufferGeometry | null)[]; cx: number; cz: number; x: number; z: number }

export class Terrain {
  readonly group = new THREE.Group();
  readonly material: THREE.ShaderMaterial;
  private chunks: Chunk[] = [];
  private index = new Map<number, THREE.BufferAttribute>();
  /** multiplicador de distancias de LOD según calidad */
  lodScale = 1;

  constructor(readonly field: HeightField, snowDetail: THREE.Texture, density: Uint8Array, yard: THREE.Texture) {
    this.material = terrainMaterial(this.bakeNormals(density), snowDetail, surfTexture(field), yard);
    for (let z = AREA.z0; z < AREA.z0 + AREA.d; z += CHUNK)
      for (let x = AREA.x0; x < AREA.x0 + AREA.w; x += CHUNK) {
        const mesh = new THREE.Mesh(undefined, this.material);
        mesh.matrixAutoUpdate = false;
        const c: Chunk = { mesh, geos: [null, null, null, null], cx: x + CHUNK / 2, cz: z + CHUNK / 2, x, z };
        mesh.geometry = this.geometry(c, 3);
        this.chunks.push(c);
        this.group.add(mesh);
      }
  }

  /** Normales a 1 m por píxel: la iluminación no depende del LOD de la malla. */
  private bakeNormals(density: Uint8Array) {
    const f = this.field, w = f.nx, d = f.nz, data = new Uint8Array(w * d * 4);
    // relieve local (cóncavo/convexo) con media en caja separable: ayuda a leer el terreno
    const R = 7, tmp = new Float32Array(w * d), blur = new Float32Array(w * d);
    for (let j = 0; j < d; j++) {
      let s = 0;
      for (let i = -R; i <= R; i++) s += f.h[j * w + clamp(i, 0, w - 1)];
      for (let i = 0; i < w; i++) {
        tmp[j * w + i] = s / (2 * R + 1);
        s += f.h[j * w + Math.min(w - 1, i + R + 1)] - f.h[j * w + Math.max(0, i - R)];
      }
    }
    for (let i = 0; i < w; i++) {
      let s = 0;
      for (let j = -R; j <= R; j++) s += tmp[clamp(j, 0, d - 1) * w + i];
      for (let j = 0; j < d; j++) {
        blur[j * w + i] = s / (2 * R + 1);
        s += tmp[Math.min(d - 1, j + R + 1) * w + i] - tmp[Math.max(0, j - R) * w + i];
      }
    }
    for (let j = 0; j < d; j++)
      for (let i = 0; i < w; i++) {
        const k = j * w + i;
        const dx = (f.h[j * w + Math.min(w - 1, i + 1)] - f.h[j * w + Math.max(0, i - 1)]) / 2;
        const dz = (f.h[Math.min(d - 1, j + 1) * w + i] - f.h[Math.max(0, j - 1) * w + i]) / 2;
        const l = 1 / Math.sqrt(1 + dx * dx + dz * dz);
        data[k * 4] = 127.5 - dx * l * 127.5;
        data[k * 4 + 1] = 127.5 - dz * l * 127.5;
        data[k * 4 + 2] = f.groom[k];
        const ao = clamp01(0.5 + (f.h[k] - blur[k]) * 0.42);
        // 4 bits de relieve + 4 de densidad no filtran bien: se combinan en un solo término de oclusión
        data[k * 4 + 3] = 255 * clamp01((0.62 + 0.38 * Math.min(1, ao * 1.7)) * (1 - 0.34 * (density[k] / 255)));
      }
    const t = new THREE.DataTexture(data, w, d, THREE.RGBAFormat);
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
  }

  private indexFor(n: number) {
    let ix = this.index.get(n);
    if (ix) return ix;
    const a: number[] = [], w = n + 1;
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const k = j * w + i;
        a.push(k, k + w, k + 1, k + 1, k + w, k + w + 1);
      }
    // faldones contra grietas entre LODs
    const base = w * w;
    const ring: number[] = [];
    for (let i = 0; i < n; i++) ring.push(i);
    for (let j = 0; j < n; j++) ring.push(j * w + n);
    for (let i = n; i > 0; i--) ring.push(n * w + i);
    for (let j = n; j > 0; j--) ring.push(j * w);
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i], q = ring[(i + 1) % ring.length], P = base + i, Q = base + ((i + 1) % ring.length);
      a.push(p, q, P, q, Q, P);
    }
    ix = new THREE.BufferAttribute(new Uint16Array(a), 1);
    this.index.set(n, ix);
    return ix;
  }

  private geometry(c: Chunk, lod: number) {
    const got = c.geos[lod];
    if (got) return got;
    const st = STEPS[lod], n = CHUNK / st, w = n + 1, f = this.field;
    const v = new Float32Array((w * w + n * 4) * 4);
    let o = 0, lo = 1e9, hi = -1e9;
    const put = (x: number, z: number, drop: number) => {
      const y = f.h[(z - AREA.z0) * f.nx + (x - AREA.x0)] - drop;
      lo = Math.min(lo, y); hi = Math.max(hi, y);
      // coordenada lateral a la pista: sirve para dibujar el pisado siguiendo el trazado
      const [px, ph] = pisteAt(z);
      let lat = x - px;
      if (trailExists(z) > 0 && Math.abs(lat) > ph + 3) lat = x - trailAt(z)[0];
      if (Math.abs(lat) > ph) for (const h of runsNear(x, z)) if (h.d < h.h + 3 && h.d < Math.abs(lat) + 2) lat = h.side * h.d;
      v[o++] = x; v[o++] = y; v[o++] = z; v[o++] = lat;
    };
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) put(c.x + i * st, c.z + j * st, 0);
    const s = 0.6 + st * 0.9;
    for (let i = 0; i < n; i++) put(c.x + i * st, c.z, s);
    for (let j = 0; j < n; j++) put(c.x + CHUNK, c.z + j * st, s);
    for (let i = n; i > 0; i--) put(c.x + i * st, c.z + CHUNK, s);
    for (let j = n; j > 0; j--) put(c.x, c.z + j * st, s);
    const g = new THREE.BufferGeometry();
    const ib = new THREE.InterleavedBuffer(v, 4);
    g.setAttribute('position', new THREE.InterleavedBufferAttribute(ib, 3, 0));
    g.setAttribute('aLat', new THREE.InterleavedBufferAttribute(ib, 1, 3));
    g.setIndex(this.indexFor(n));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(c.cx, (lo + hi) / 2, c.cz), Math.hypot(CHUNK * 0.7072, (hi - lo) / 2));
    c.geos[lod] = g;
    return g;
  }

  update(cam: THREE.Vector3) {
    const s = this.lodScale;
    for (const c of this.chunks) {
      const dx = Math.max(0, Math.abs(cam.x - c.cx) - CHUNK / 2), dz = Math.max(0, Math.abs(cam.z - c.cz) - CHUNK / 2);
      const d = Math.hypot(dx, dz);
      const lod = d < 34 * s ? 0 : d < 130 * s ? 1 : d < 380 * s ? 2 : 3;
      c.mesh.geometry = this.geometry(c, lod);
    }
  }
}

function surfTexture(f: HeightField) {
  const t = new THREE.DataTexture(f.surf, f.sx, f.sz, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

function terrainMaterial(normals: THREE.Texture, detail: THREE.Texture, surf: THREE.Texture, yard: THREE.Texture) {
  return shader({
    uniforms: { uYard: { value: yard }, uNorm: { value: normals }, uDetail: { value: detail }, uSurf: { value: surf } },
    vertex: /* glsl */ `
      attribute float aLat;
      varying vec3 vW; varying float vLat;
      void main(){ vW = position; vLat = aLat; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
    fragment: SHADOWS + SNOW + /* glsl */ `
      varying vec3 vW; varying float vLat;
      uniform sampler2D uNorm, uDetail, uSurf, uYard;
      void main(){
        vec2 uv = (vW.xz - uArea.xy) / uArea.zw;
        vec4 t = texture2D(uNorm, (uv * uArea.zw + 0.5) / (uArea.zw + 1.0));
        vec3 N; N.xz = t.rg * 2.0 - 1.0; N.y = sqrt(max(0.05, 1.0 - dot(N.xz, N.xz)));
        float groom = t.b, ao = t.a;
        vec3 toC = cameraPosition - vW; float dist = length(toC); vec3 V = toC / dist;

        vec2 sf = texture2D(uSurf, (uv * uArea.zw * 0.5 + 0.5) / (uArea.zw * 0.5 + 1.0)).rg;

        // --- nieve virgen: ondulación de viento a dos escalas
        vec2 d1 = texture2D(uDetail, vW.xz * 0.085).rg - 0.5;
        vec2 d2 = texture2D(uDetail, vW.zx * 0.41 + 0.3).rg - 0.5;
        vec2 d3 = texture2D(uDetail, vW.xz * 0.019).rg - 0.5;
        float f1 = 1.0 - smoothstep(60.0, 240.0, dist), f2 = 1.0 - smoothstep(8.0, 45.0, dist);
        // dunas de viento: crestas largas que asoman a contraluz
        vec2 dune = texture2D(uDetail, vec2(vW.x * 0.031 + vW.z * 0.012, vW.z * 0.021)).rg - 0.5;
        vec2 wild = d1 * 0.78 * f1 + d2 * 0.50 * f2 + d3 * 0.55 + dune * 0.65 * (1.0 - smoothstep(180.0, 600.0, dist));

        // --- pista pisada: canales de la pisapistas siguiendo el trazado
        float pitch = 118.0;
        float px = fwidth(vLat) * pitch;
        float vis = (1.0 - smoothstep(0.7, 2.2, px));
        float lane = vLat / 5.2;
        float seam = abs(fract(lane + 0.5) - 0.5) * 5.2;
        float wear = texture2D(uNoise, vW.xz * 0.013).r * 0.7 + texture2D(uNoise, vec2(vLat * 0.09, vW.z * 0.006)).r * 0.6;
        float fresh = smoothstep(0.42, 0.82, wear);
        float cord = cos(vLat * pitch) * 0.40 * vis * fresh;
        // paso de esquiadores: nieve rascada y amontonada
        vec2 scr = texture2D(uDetail, vec2(vW.x * 0.34, vW.z * 0.07) + d3 * 0.16).rg - 0.5;
        vec2 packed = vec2(cord, 0.0) + scr * 0.95 * (1.0 - fresh * 0.6) * f1 + d2 * 0.16 * f2 + d3 * 0.30;
        packed.x += (vLat - (floor(lane + 0.5)) * 5.2) * exp(-seam * seam * 30.0) * 1.4 * f1 * fresh;
        // --- cordón de nieve removida en el borde
        float rim = groom * (1.0 - groom) * 4.0;
        vec2 clod = (texture2D(uDetail, vW.xz * 0.23).rg - 0.5) * 1.5 + (texture2D(uDetail, vW.xz * 0.7).rg - 0.5) * 0.9 * f2;
        // --- explanadas: pisadas y rodadas superpuestas, sin peinar
        vec2 tr1 = texture2D(uDetail, vW.xz * 0.31).rg - 0.5, tr2 = texture2D(uDetail, vW.zx * 0.83 + 0.2).rg - 0.5;
        packed = mix(packed, tr1 * 1.25 * f1 + tr2 * 0.75 * f2 + d3 * 0.4, sf.g);
        // --- hielo: el viento se lleva la capa suelta; superficie lisa con estrías
        float ice = smoothstep(0.30, 0.62, sf.r + (texture2D(uNoise, vW.xz * 0.11).r - 0.5) * 0.55);
        packed = mix(packed, scr * vec2(0.5, 0.2) + d3 * 0.12, ice);
        vec2 dn = mix(wild, packed, groom) + clod * rim * f1;

        // explanada de la base: caminos, huellas y roderas con relieve propio
        float used = 0.0, dip = 0.0;
        vec2 yu = (vW.xz - vec2(${YARD.x.toFixed(1)}, ${YARD.z.toFixed(1)})) / ${YARD.s.toFixed(1)}; vec2 ye = min(yu, 1.0 - yu);
        float yk = smoothstep(0.0, 0.06, min(ye.x, ye.y));
        if (yk > 0.0) {
          float e = max(1.0 / 2048.0, fwidth(yu.x) * 0.7);
          vec4 y0 = texture2D(uYard, yu); float hx = texture2D(uYard, yu + vec2(e, 0.0)).r - y0.r, hz = texture2D(uYard, yu + vec2(0.0, e)).r - y0.r;
          float fy = yk * (1.0 - smoothstep(35.0, 110.0, dist));
          used = y0.g * yk; dip = clamp((0.5 - y0.r) * 3.0, -0.6, 1.0) * fy;
          dn = mix(dn, dn * 0.6, used) - vec2(hx, hz) * (0.30 / (e * ${YARD.s.toFixed(1)})) * fy;
        }
        N = normalize(N + vec3(dn.x, 0.0, dn.y));
        float cav = texture2D(uDetail, vW.xz * 0.085).b;
        ao *= mix(1.0, 0.86 + 0.28 * cav, f1 * (1.0 - groom * 0.7));
        ao *= 1.0 - 0.10 * (0.5 - 0.5 * cos(vLat * pitch)) * vis * fresh * groom * (1.0 - max(ice, sf.g));
        // microrrelieve: grano y pequeñas oclusiones a pocos metros
        float mic = texture2D(uDetail, vW.xz * 1.35).b * 0.6 + texture2D(uDetail, vW.zx * 0.53 + 0.4).b * 0.4;
        float f0 = 1.0 - smoothstep(3.0, 22.0, dist);
        ao *= 1.0 + (mic - 0.42) * (0.34 * f0 + 0.12 * f1) * (1.0 - ice * 0.8);

        ao *= 1.0 - 0.34 * dip;
        float sh = min(treeShadow(vW, 0.0016), skierShadow(vW, 0.002));
        vec3 c = snowLight(N, V, vW, sh, ao, dist);
        // tono: polvo claro y seco, pisada más densa y fría, hielo azul grisáceo
        float big = texture2D(uNoise, vW.xz * 0.0041).r, midv = texture2D(uNoise, vW.xz * 0.027 + 0.3).r;
        vec3 tone = mix(vec3(1.0, 0.997, 0.99), vec3(0.925, 0.950, 0.985), groom);
        tone *= 0.93 + 0.10 * big + 0.05 * midv;
        tone = mix(tone, vec3(0.86, 0.885, 0.92), sf.g * (0.45 + 0.55 * midv));
        tone = mix(tone, vec3(0.80, 0.815, 0.835), used * 0.55);
        c *= tone;
        if (ice > 0.01) {
          float fr = 0.03 + 0.6 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
          vec3 R = reflect(-V, N);
          vec3 sky = uDayK * mix(vec3(0.60, 0.73, 0.93), vec3(0.21, 0.40, 0.80), clamp(R.y * 2.2, 0.0, 1.0));
          float sp = pow(max(dot(R, uSunDir), 0.0), 90.0);
          c = mix(c, c * vec3(0.70, 0.815, 0.90) + sky * fr + uSunCol * sp * 0.55 * sh, ice * 0.85);
        }
        gl_FragColor = vec4(grade(applyFog(c, vW)), 1.0);
      }`,
  });
}

export { COMMON, G };
