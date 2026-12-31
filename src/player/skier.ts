/** Modelo del esquiador: esqueleto, ropa con piel (skinning), botas, esquís y bastones. */
import * as THREE from 'three';
import { box, cone, ellipsoid, mesh, smax, smin, type SDF } from './sdf';
import { shader, SHADOWS } from '../shaders';
import { smoothstep } from '../core/math';

/** Pose de reposo (m). Mira hacia -Z, derecha = +X. */
export const J = {
  hipY: 0.94, hipX: 0.1, kneeY: 0.52, kneeX: 0.142, ankleY: 0.13, ankleX: 0.168,
  spineY: 1.08, chestY: 1.24, neckY: 1.5, headY: 1.58,
  shX: 0.185, shY: 1.43, elX: 0.335, elY: 1.19, haX: 0.47, haY: 0.98,
};
export const THIGH = Math.hypot(J.hipY - J.kneeY, J.kneeX - J.hipX), SHIN = Math.hypot(J.kneeY - J.ankleY, J.ankleX - J.kneeX);
export const UPARM = Math.hypot(J.elX - J.shX, J.elY - J.shY), FOREARM = Math.hypot(J.haX - J.elX, J.haY - J.elY);

const BONES = ['pelvis', 'spine', 'chest', 'head', 'thighL', 'shinL', 'thighR', 'shinR', 'uarmL', 'farmL', 'uarmR', 'farmR'] as const;
export type BoneName = (typeof BONES)[number];

const S = (s: number) => (s < 0 ? 'L' : 'R');

function paint(o: { a: number; b?: number; c?: number; pattern?: number; gloss?: number; cloth?: number; skin?: boolean; glow?: number }) {
  return shader({
    side: THREE.FrontSide,
    defines: { PAT: o.pattern ?? 0 },
    uniforms: {
      cA: { value: new THREE.Color(o.a) }, cB: { value: new THREE.Color(o.b ?? o.a) }, cC: { value: new THREE.Color(o.c ?? o.a) },
      uGloss: { value: o.gloss ?? 0.1 }, uCloth: { value: o.cloth ?? 0 },
    },
    vertex: /* glsl */ `
      #include <skinning_pars_vertex>
      varying vec3 vW, vN, vR, vRN;
      void main(){
        vR = position; vRN = normal;
        #include <skinbase_vertex>
        vec3 objectNormal = normal;
        #include <skinnormal_vertex>
        vec3 transformed = position;
        #include <skinning_vertex>
        vec4 w = modelMatrix * vec4(transformed, 1.0);
        vW = w.xyz; vN = mat3(modelMatrix) * objectNormal;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragment: SHADOWS + /* glsl */ `
      uniform vec3 cA, cB, cC; uniform float uGloss, uCloth;
      varying vec3 vW, vN, vR, vRN;
      float ln(float d, float w){ float a = fwidth(d) + 1e-5; return 1.0 - smoothstep(w - a, w + a, abs(d)); }
      float st(float d){ float a = fwidth(d) + 1e-5; return smoothstep(-a, a, d); }
      void main(){
        vec3 N = normalize(vN), V = normalize(cameraPosition - vW);
        vec3 alb = cA; float gl = uGloss, seam = 0.0;
        #if PAT == 1
          // chaqueta: canesú oscuro, vivo claro y cremallera
          float ax = abs(vR.x);
          float yoke = vR.y - (1.325 + 0.10 * smoothstep(0.0, 0.2, ax) - 0.55 * max(0.0, ax - 0.2));
          alb = mix(alb, cB, st(yoke));
          alb = mix(alb, cC, ln(yoke + 0.012, 0.0055));
          seam = max(ln(vR.x, 0.0025) * step(vR.z, 0.0), ln(vR.y - 0.905, 0.002));
          seam = max(seam, ln(ax - 0.118, 0.0018) * step(vR.y, 1.31) * step(ax, 0.2));
          alb = mix(alb, cB, st(0.895 - vR.y));
        #elif PAT == 2
          // pantalón: refuerzo interior y costura lateral
          alb = mix(alb, cB, st(0.235 - vR.y) * 0.9);
          seam = max(ln(vR.z + 0.005, 0.002) * step(0.1, abs(vR.x)), ln(vR.y - 0.56, 0.0018) * step(vR.z, 0.0));
        #elif PAT == 3
          // casco: franja y ventilaciones
          alb = mix(alb, cB, st(0.021 - abs(vR.x)) * st(vR.y - 0.1));
          float vent = st(0.010 - abs(abs(vR.x) - 0.052)) * st(0.045 - abs(vR.z + 0.0)) * st(vR.y - 0.12);
          alb = mix(alb, vec3(0.012), vent); gl *= 1.0 - vent;
          alb = mix(alb, cC, st(0.012 - abs(vR.y - 0.015)));
        #elif PAT == 4
          // tabla: gráfica sobria
          float e = st(abs(vR.x) - 0.031);
          alb = mix(alb, cB, st(0.35 - abs(vR.z + 0.52)) * (1.0 - e));
          alb = mix(alb, cC, ln(vR.z + 0.15, 0.012) + ln(vR.z - 0.38, 0.006) + ln(vR.z - 0.41, 0.006));
          alb = mix(alb, vec3(0.03), e);
        #endif
        alb *= 1.0 - 0.45 * seam;
        #if PAT == 1 || PAT == 2
          // arrugas del tejido ancladas al cuerpo
          vec2 q = vec2(vR.x + vR.z * 0.7, vR.y);
          float f0 = texture2D(uNoise, q * vec2(0.55, 0.85)).r * 0.7 + texture2D(uNoise, q * vec2(1.9, 2.4)).r * 0.3;
          vec3 dpx = dFdx(vW), dpy = dFdy(vW), r1 = cross(dpy, N), r2 = cross(N, dpx);
          float det = dot(dpx, r1);
          vec3 g = sign(det) * (dFdx(f0) * r1 + dFdy(f0) * r2);
          N = normalize(abs(det) * N - g * 0.075);
        #endif
        float sh = min(treeShadow(vW + uSunDir * 0.3, 0.003), skierShadow(vW + N * 0.022, 0.0035));
        float nl = max(dot(N, uSunDir), 0.0);
        nl = mix(nl, clamp((dot(N, uSunDir) + 0.2) / 1.2, 0.0, 1.0), uCloth);
        // la nieve ilumina desde abajo
        vec3 amb = mix(uBounce * 1.0, uSkyCol * 0.78, N.y * 0.5 + 0.5);
        float occ = 1.0;
        #if PAT == 1
          occ = mix(0.62, 1.0, smoothstep(0.86, 1.12, vR.y));
          occ *= 1.0 - 0.45 * smoothstep(0.24, 0.12, abs(vR.x)) * step(0.13, abs(vR.x)) * smoothstep(1.38, 1.30, vR.y) * 0.8;
        #elif PAT == 2
          occ = mix(1.0, 0.6, smoothstep(0.80, 0.92, vR.y)) * mix(0.7, 1.0, smoothstep(0.01, 0.10, abs(vR.x)));
        #endif
        vec3 H = normalize(V + uSunDir);
        float fr = pow(1.0 - max(dot(N, V), 0.0), 5.0);
        vec3 c = alb * (uSunCol * nl * sh + amb * occ);
        c += uSunCol * sh * nl * gl * pow(max(dot(N, H), 0.0), mix(14.0, 160.0, gl)) * mix(1.0, 5.0, gl);
        vec3 R = reflect(-V, N);
        c += mix(uBounce, uSkyCol * 0.9, smoothstep(-0.1, 0.35, R.y)) * (gl * (0.10 + 0.9 * fr) + uCloth * 0.10 * fr) * occ;
        gl_FragColor = vec4(grade(applyFog(c, vW)), 1.0);
      }`,
  });
}

function skin(g: THREE.BufferGeometry, w: (x: number, y: number, z: number, add: (b: BoneName, v: number) => void) => void) {
  const p = g.attributes.position, n = p.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const l: [number, number][] = [];
    w(p.getX(i), p.getY(i), p.getZ(i), (b, v) => { if (v > 1e-3) l.push([BONES.indexOf(b), v]); });
    l.sort((a, b) => b[1] - a[1]);
    const t = l.slice(0, 4), s = t.reduce((a, b) => a + b[1], 0) || 1;
    t.forEach(([b, v], k) => { si[i * 4 + k] = b; sw[i * 4 + k] = v / s; });
  }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  return g;
}

function skiGeometry() {
  // planta con cotas (122-76-104), espátula levantada y cola suave
  const L0 = -1.02, L1 = 0.76, N = 44, p: number[] = [], n: number[] = [], ix: number[] = [];
  const half = (z: number) => {
    const t = (z - L0) / (L1 - L0);
    let w = 0.038 + 0.022 * Math.pow(Math.abs(t - 0.56) / 0.56, 2);
    if (t < 0.075) w *= Math.sqrt(1 - Math.pow(1 - t / 0.075, 2) * 0.985);
    if (t > 0.975) w *= Math.sqrt(1 - Math.pow((t - 0.975) / 0.025, 2) * 0.6);
    return w;
  };
  const lift = (z: number) => {
    const a = Math.max(0, L0 + 0.26 - z) / 0.26, b = Math.max(0, z - (L1 - 0.1)) / 0.1;
    return 0.125 * Math.pow(a, 2.1) + 0.022 * b * b;
  };
  const rows = [[-1, 0.0], [-1, 0.012], [-0.82, 0.0175], [0.82, 0.0175], [1, 0.012], [1, 0.0]];
  for (let i = 0; i <= N; i++) {
    const t = i / N, z = L0 + (L1 - L0) * (t < 0.2 ? (t / 0.2) ** 1.5 * 0.2 : t), w = half(z), y = lift(z);
    const thick = 0.75 + 0.6 * Math.exp(-(((z + 0.02) / 0.42) ** 2));
    for (const [x, h] of rows) { p.push(x * w, y + h * thick, z); n.push(x * 0.4, h > 0.015 ? 1 : h > 0 ? 0.5 : -1, 0); }
  }
  const m = rows.length;
  for (let i = 0; i < N; i++) for (let k = 0; k < m; k++) {
    const a = i * m + k, b = i * m + ((k + 1) % m), c = a + m, d = b + m;
    ix.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  g.setIndex(ix);
  g.computeVertexNormals();
  return g;
}

export class SkierModel {
  readonly root = new THREE.Group();
  readonly bones = {} as Record<BoneName, THREE.Bone>;
  /** esquí + bota, colocados en espacio de mundo por el rig */
  readonly feet: THREE.Group[] = [];
  readonly hands: THREE.Group[] = [];
  readonly poles: THREE.Group[] = [];
  readonly headG = new THREE.Group();

  constructor() {
    const rest: Record<BoneName, [number, number, number]> = {
      pelvis: [0, J.hipY, 0], spine: [0, J.spineY, 0], chest: [0, J.chestY, 0], head: [0, J.neckY, 0],
      thighL: [-J.hipX, J.hipY, 0], shinL: [-J.kneeX, J.kneeY, 0], thighR: [J.hipX, J.hipY, 0], shinR: [J.kneeX, J.kneeY, 0],
      uarmL: [-J.shX, J.shY, 0], farmL: [-J.elX, J.elY, 0], uarmR: [J.shX, J.shY, 0], farmR: [J.elX, J.elY, 0],
    };
    // Huesos planos (sin jerarquía): el rig calcula cada uno en espacio de mundo con IK.
    const list = BONES.map((b) => {
      const o = new THREE.Bone();
      o.position.set(...rest[b]);
      o.matrixAutoUpdate = true;
      this.bones[b] = o;
      this.root.add(o);
      return o;
    });
    this.root.updateMatrixWorld(true);
    const skel = new THREE.Skeleton(list);
    const skinned = (g: THREE.BufferGeometry, m: THREE.Material) => {
      const s = new THREE.SkinnedMesh(g, m);
      s.bind(skel, new THREE.Matrix4());
      s.frustumCulled = false;
      this.root.add(s);
    };

    const JACKET = 0xa62f17, DARK = 0x1b1e22, LIGHT = 0xe9e6df;
    // ---- chaqueta
    const torso = smin(0.09,
      cone([0, 0.93, 0.01], [0, 1.12, 0.012], 0.172, 0.158, 0.74),
      cone([0, 1.12, 0.012], [0, 1.34, 0.0], 0.158, 0.186, 0.74),
      cone([-0.12, 1.405, 0], [0.12, 1.405, 0], 0.088, 0.088, 1),
    );
    const arm = (s: number) => smin(0.05,
      cone([s * J.shX, J.shY, 0], [s * J.elX, J.elY, 0], 0.084, 0.064),
      cone([s * J.elX, J.elY, 0], [s * (J.haX - 0.012), J.haY + 0.022, 0], 0.064, 0.053));
    const collar = cone([0, 1.45, 0], [0, 1.535, -0.008], 0.092, 0.08);
    const folds: SDF = (x, y, z) => {
      const a = Math.abs(x);
      const el = Math.exp(-(((a - J.elX) / 0.07) ** 2)) * Math.sin((y + a * 0.7) * 105) * 0.0042;
      const wa = Math.exp(-(((y - 1.02) / 0.07) ** 2)) * Math.sin(y * 92 + x * 13 + z * 9) * 0.0042;
      return el + wa;
    };
    const body = smin(0.055, torso, arm(-1), arm(1), collar);
    const jacket = smax(0.018, (x, y, z) => body(x, y, z) + folds(x, y, z), (x, y, z) => 0.865 - y + (Math.abs(x) > 0.24 ? -1 : 0) - z * 0.12);
    skinned(skin(mesh(jacket, [-0.56, 0.8, -0.22], [0.56, 1.64, 0.24], 0.0215), (x, y, _z, add) => {
      const s = Math.sign(x), ax = Math.abs(x);
      // coordenada a lo largo del brazo
      const dx = J.elX - J.shX, dy = J.elY - J.shY, L = Math.hypot(dx, dy);
      const t = ((ax - J.shX) * dx + (y - J.shY) * dy) / (L * L);
      const off = Math.abs((ax - J.shX) * dy - (y - J.shY) * dx) / L;
      const inArm = smoothstep(-0.22, 0.30, t) * smoothstep(0.17, 0.10, off) * smoothstep(0.12, 0.2, ax);
      const fore = smoothstep(0.84, 1.16, t);
      add(('uarm' + S(s)) as BoneName, inArm * (1 - fore));
      add(('farm' + S(s)) as BoneName, inArm * fore);
      const r = 1 - inArm, c = smoothstep(1.13, 1.33, y), sp = smoothstep(0.95, 1.12, y) * (1 - c), h = smoothstep(1.49, 1.6, y) * 0.5;
      add('head', r * h); add('chest', r * c * (1 - h)); add('spine', r * sp); add('pelvis', r * (1 - c - sp));
    }), paint({ a: JACKET, b: DARK, c: LIGHT, pattern: 1, cloth: 1, gloss: 0.05 }));

    // ---- pantalón
    const leg = (s: number) => smin(0.05,
      cone([s * J.hipX, J.hipY - 0.03, 0.005], [s * J.kneeX, J.kneeY, -0.004], 0.098, 0.074),
      cone([s * J.kneeX, J.kneeY, -0.004], [s * J.ankleX, 0.15, 0.014], 0.074, 0.083));
    const kn: SDF = (x, y, z) => Math.exp(-(((y - 0.5) / 0.08) ** 2)) * Math.sin(y * 88 + x * 20) * 0.004 * (z > 0 ? 1 : 0.3)
      + Math.exp(-(((y - 0.29) / 0.05) ** 2)) * Math.sin(y * 105 + x * 12) * 0.0045;
    const hips = smin(0.06, cone([0, 0.93, 0.008], [0, 1.0, 0.008], 0.15, 0.148, 0.78), smin(0.012, leg(-1), leg(1)));
    const pants = smax(0.015, smax(0.012, (x, y, z) => hips(x, y, z) + kn(x, y, z), (_x, y) => 0.125 - y), (_x, y) => y - 1.05);
    skinned(skin(mesh(pants, [-0.29, 0.08, -0.18], [0.29, 1.1, 0.2], 0.02), (x, y, _z, add) => {
      const sR = smoothstep(-0.02, 0.02, x), up = smoothstep(0.80, 0.98, y), kn2 = smoothstep(0.585, 0.455, y);
      add('pelvis', up);
      for (const [q, w] of [['R', sR], ['L', 1 - sR]] as const) {
        add(('thigh' + q) as BoneName, (1 - up) * (1 - kn2) * w);
        add(('shin' + q) as BoneName, (1 - up) * kn2 * w);
      }
    }), paint({ a: 0x343a42, b: 0x15181b, pattern: 2, cloth: 1, gloss: 0.04 }));

    const rigid = (parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
      const o = new THREE.Mesh(g, m);
      o.position.set(x, y, z);
      o.frustumCulled = false;
      parent.add(o);
      return o;
    };
    // ---- mochila (se ve siempre desde atrás)
    const pack = smin(0.03, box([0, 0.02, 0.185], [0.128, 0.185, 0.07], 0.05), box([0, -0.05, 0.235], [0.096, 0.095, 0.045], 0.035));
    const dark = paint({ a: 0x2b2f34, gloss: 0.05, cloth: 1 }), black = paint({ a: 0x0c0d0f, gloss: 0.28 }), light = paint({ a: 0xd9d6cf, gloss: 0.12 });
    const chest = this.bones.chest;
    rigid(chest, mesh(pack, [-0.18, -0.24, 0.07], [0.18, 0.26, 0.32], 0.02), dark);
    for (const s of [-1, 1]) {
      rigid(chest, new THREE.BoxGeometry(0.018, 0.27, 0.008), black, s * 0.07, 0.03, 0.258).rotation.z = s * 0.05;
      const strap = smax(0.004, smin(0.02, cone([s * 0.095, 0.17, 0.13], [s * 0.1, 0.262, 0.0], 0.02, 0.02), cone([s * 0.1, 0.262, 0], [s * 0.105, 0.09, -0.142], 0.02, 0.02),
        cone([s * 0.105, 0.09, -0.142], [s * 0.15, -0.07, -0.02], 0.016, 0.014)), (x) => Math.abs(x - s * 0.102) - 0.05);
      rigid(chest, mesh(strap, [s * 0.11 - 0.09, -0.12, -0.19], [s * 0.11 + 0.09, 0.31, 0.18], 0.018), black);
    }
    rigid(chest, new THREE.BoxGeometry(0.05, 0.014, 0.006), light, 0, 0.115, 0.257);

    // ---- cabeza
    const H = this.headG;
    this.bones.head.add(H);
    H.position.y = J.headY - J.neckY;
    const shell = smax(0.012, smin(0.03, ellipsoid([0, 0.085, 0.008], [0.112, 0.118, 0.138]), ellipsoid([0, 0.02, 0.045], [0.104, 0.085, 0.1])),
      (_x, y, z) => -(y - 0.052 + Math.max(0, z + 0.02) * 0.95 + Math.max(0, -z - 0.02) * -0.12));
    rigid(H, mesh(shell, [-0.14, -0.1, -0.17], [0.14, 0.22, 0.18], 0.0145), paint({ a: 0xe4e2dc, b: 0x17191c, c: 0x17191c, pattern: 3, gloss: 0.42 }));
    const face = smin(0.03, ellipsoid([0, 0.045, -0.012], [0.083, 0.1, 0.1]), cone([0, -0.02, 0.0], [0, -0.11, 0.012], 0.066, 0.078));
    rigid(H, mesh(face, [-0.12, -0.2, -0.14], [0.12, 0.16, 0.12], 0.02), paint({ a: 0x1d2024, cloth: 1, gloss: 0.03 }));
    const gog = smax(0.01, ellipsoid([0, 0.052, -0.022], [0.099, 0.075, 0.12]), (_x, y, z) => Math.max(Math.abs(y - 0.046) - 0.041, z + 0.052));
    rigid(H, mesh(gog, [-0.12, -0.02, -0.17], [0.12, 0.12, -0.02], 0.0125), paint({ a: 0x2a1206, gloss: 1.0 }));
    const band = smax(0.004, ellipsoid([0, 0.075, 0.008], [0.1165, 0.124, 0.1435]), (_x, y, z) => Math.max(Math.abs(y - 0.066 - z * 0.12) - 0.016, -z - 0.06));
    rigid(H, mesh(band, [-0.14, 0.02, -0.08], [0.14, 0.12, 0.17], 0.0115), black);

    // ---- botas, esquís, manos, bastones
    const boot = smin(0.035,
      box([0, 0.05, -0.035], [0.05, 0.045, 0.148], 0.032),
      cone([0, 0.1, 0.03], [0, 0.265, -0.022], 0.062, 0.07));
    const bootG = mesh(smax(0.01, boot, (_x, y, z) => y - 0.285 + z * 0.2), [-0.1, -0.02, -0.21], [0.1, 0.33, 0.15], 0.019);
    const skiG = skiGeometry(), bootM = paint({ a: 0x1a1c1f, gloss: 0.3 }), skiM = paint({ a: 0xe8e5de, b: 0x15171a, c: 0xc23a16, pattern: 4, gloss: 0.35 });
    const fist = smin(0.03, ellipsoid([0, -0.052, -0.006], [0.043, 0.054, 0.05]), cone([0, 0.035, 0], [0, -0.02, 0], 0.052, 0.04), cone([0.0, -0.045, -0.035], [0.0, -0.07, -0.05], 0.022, 0.018));
    const fistG = mesh(fist, [-0.08, -0.13, -0.1], [0.08, 0.1, 0.08], 0.0165), gloveM = paint({ a: 0x16181b, cloth: 1, gloss: 0.06 });
    const shaftG = new THREE.CylinderGeometry(0.0085, 0.0055, 1.12, 7), gripG = new THREE.CylinderGeometry(0.0165, 0.014, 0.13, 8);
    const basketG = new THREE.CylinderGeometry(0.044, 0.05, 0.01, 12);
    for (const s of [-1, 1]) {
      const foot = new THREE.Group();
      rigid(foot, skiG, skiM);
      rigid(foot, bootG, bootM, 0, 0.045, 0);
      for (const z of [-0.2, 0.15]) rigid(foot, new THREE.BoxGeometry(0.056, 0.04, 0.085), black, 0, 0.038, z);
      for (const y of [0.14, 0.19, 0.25]) rigid(foot, new THREE.BoxGeometry(0.02, 0.012, 0.05), light, s * 0.066, y + 0.045, -0.01);
      this.root.add(foot);
      this.feet.push(foot);
      const hand = new THREE.Group();
      rigid(hand, fistG, gloveM);
      this.root.add(hand);
      this.hands.push(hand);
      const pole = new THREE.Group();
      rigid(pole, shaftG, light, 0, -0.56, 0);
      rigid(pole, gripG, black, 0, 0.0, 0);
      rigid(pole, basketG, black, 0, -1.05, 0);
      this.root.add(pole);
      this.poles.push(pole);
    }
  }
}
