/** Personaje: una sola malla con piel (cuerpo, ropa y equipo) y un material que pinta el uniforme en pose de reposo. */
import * as THREE from 'three';
import { pull } from '../core/assets';
import raw from '../assets/patroller.bin?url';
import { bytesOf } from '../world/alps';
import { shader, SHADOWS } from '../shaders';
import { ANKLE, BONES, EYE, HEM, MESH, NECK, PACK_Y, PACK_Z, REST, type BoneName } from './joints';

export { BONES, REST, type BoneName };

export const fetchFigure = () => pull('patroller', raw);
const geos: THREE.BufferGeometry[] = [];
function geometries() {
  if (geos.length) return geos;
  const b = bytesOf('patroller');
  let o = 0;
  const u16 = (n: number) => { const r = new Uint16Array(n); for (let i = 0; i < n; i++) r[i] = b[o + i] | (b[o + n + i] << 8); o += 2 * n; return r; };
  const undo = (z: Uint16Array) => { let p = 0; for (let i = 0; i < z.length; i++) { p = (p + ((z[i] >> 1) ^ -(z[i] & 1))) & 0xffff; z[i] = p; } return z; };
  const u8 = (n: number) => { o += n; return b.subarray(o - n, o); };
  for (const [n, t] of MESH.lods) {
    const P = [0, 1, 2].map(() => undo(u16(n))), ix = undo(u16(t * 3));
    const pos = new Float32Array(n * 3), nor = new Int8Array(n * 4), dat = new Uint8Array(n * 4), si = new Uint8Array(n * 4), sw = new Uint8Array(n * 4);
    for (let a = 0; a < 3; a++) for (let i = 0; i < n; i++) pos[i * 3 + a] = MESH.o[a] + P[a][i] * MESH.s[a];
    for (let a = 0; a < 3; a++) { const d = u8(n); let p = 0; for (let i = 0; i < n; i++) { p = (p + d[i]) & 255; nor[i * 4 + a] = p; } }
    for (let a = 0; a < 2; a++) { const d = u8(n); for (let i = 0; i < n; i++) dat[i * 4 + a] = d[i]; }
    for (let a = 0; a < 3; a++) { const d = u8(n); for (let i = 0; i < n; i++) si[i * 4 + a] = d[i]; }
    for (let a = 0; a < 2; a++) { const d = u8(n); for (let i = 0; i < n; i++) sw[i * 4 + a] = d[i]; }
    for (let i = 0; i < n; i++) sw[i * 4 + 2] = Math.max(0, 255 - sw[i * 4] - sw[i * 4 + 1]);
    // el simplificado deja algún vértice suelto lejísimos de su hueso (sale un pico): se pliega sobre un vecino de su triángulo
    const far = (i: number) => { const r = REST[BONES[si[i * 4]]]; return !!r && Math.hypot(pos[i * 3] - r[0], pos[i * 3 + 1] - r[1], pos[i * 3 + 2] - r[2]) > 1.2; };
    for (let t = 0; t < ix.length; t += 3) for (let k = 0; k < 3; k++) { const i = ix[t + k], j = [ix[t + ((k + 1) % 3)], ix[t + ((k + 2) % 3)]].find((q) => !far(q)); if (far(i) && j !== undefined) pos.copyWithin(i * 3, j * 3, j * 3 + 3); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true));
    g.setAttribute('aD', new THREE.BufferAttribute(dat, 4));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true));
    g.setIndex(new THREE.BufferAttribute(ix, 1));
    geos.push(g);
  }
  geos.push(coarse(geos[1], 0.05));
  return geos;
}
/** Tercer detalle, para quien está a más de 40 m: se juntan los vértices cercanos del mismo hueso y material. */
function coarse(g: THREE.BufferGeometry, cell: number) {
  const A = ['position', 'normal', 'aD', 'skinIndex', 'skinWeight'].map((k) => g.getAttribute(k) as THREE.BufferAttribute), [P, , D, S] = A, ix = g.getIndex()!.array, rep = new Map<string, number>(), to = new Int32Array(P.count), keep: number[] = [];
  for (let i = 0; i < P.count; i++) { const b = S.getX(i), c = b > 15 ? cell * 0.7 : cell, k = `${Math.round(P.getX(i) / c)},${Math.round(P.getY(i) / c)},${Math.round(P.getZ(i) / c)},${b},${D.getX(i)}`; let r = rep.get(k); if (r === undefined) { r = keep.length; keep.push(i); rep.set(k, r); } to[i] = r; }
  const o = new THREE.BufferGeometry(), out: number[] = [];
  for (const [k, a] of ['position', 'normal', 'aD', 'skinIndex', 'skinWeight'].map((k, i) => [k, A[i]] as const)) { const n = a.itemSize, src = a.array, d = new (src.constructor as Float32ArrayConstructor)(keep.length * n); keep.forEach((i, j) => { for (let q = 0; q < n; q++) d[j * n + q] = src[i * n + q]; }); o.setAttribute(k, new THREE.BufferAttribute(d, n, a.normalized)); }
  for (let t = 0; t < ix.length; t += 3) { const a = to[ix[t]], b = to[ix[t + 1]], c = to[ix[t + 2]]; if (a !== b && b !== c && a !== c) out.push(a, b, c); }
  o.setIndex(out); return o;
}

const parts = new Map<string, THREE.BufferGeometry>();
/** Una pieza del equipo suelta (esquí o bastón), con la misma malla y el mismo material que lleva puesta. */
export function piece(f: Figure, bone: BoneName) {
  let g = parts.get(bone); if (!g) {
    const src = geometries()[1], A = ['position', 'normal', 'aD'] as const, S = src.getAttribute('skinIndex'), ix = src.getIndex()!.array, id = BONES.indexOf(bone), to = new Map<number, number>(), out: number[] = [];
    for (let t = 0; t < ix.length; t += 3) if (S.getX(ix[t]) === id) for (let k = 0; k < 3; k++) { const i = ix[t + k]; let j = to.get(i); if (j === undefined) to.set(i, (j = to.size)); out.push(j); }
    g = new THREE.BufferGeometry(); for (const k of A) { const a = src.getAttribute(k) as THREE.BufferAttribute, n = a.itemSize, d = new (a.array.constructor as Float32ArrayConstructor)(to.size * n); for (const [i, j] of to) for (let q = 0; q < n; q++) d[j * n + q] = a.array[i * n + q]; g.setAttribute(k, new THREE.BufferAttribute(d, n, a.normalized)); }
    g.setIndex(out); parts.set(bone, g);
  }
  return new THREE.Mesh(g, f.mesh.material);
}

/** Colores: chaqueta, 2.º tono, pantalón, casco, franja del casco, lente, mochila, esquí. */
export interface Outfit { jacket: number; second: number; pants: number; helmet: number; stripe: number; lens: number; pack: number; ski: number; rescue: boolean; bag: boolean; gloves?: number; boots?: number; /** cabeza: 0 casco y gafas, 1 gorro de lana, 2 pelo corto, 3 pelo largo */ head?: number; hair?: number; skin?: number; /** 0 técnica, 1 plumífero, 2 cuadros, 3 polar lisa, 4 bata o casaca */ style?: number; /** sin barba */ smooth?: boolean; /** manos sin guantes */ bare?: boolean }
export const RESCUE: Outfit = { jacket: 0xb0170f, second: 0x1f2226, pants: 0x2a2e34, helmet: 0xe2e0da, stripe: 0xa8160e, lens: 0xc06a1c, pack: 0x1b1d20, ski: 0xd9d7d1, rescue: true, bag: true };

const arm = (a: string, b: string) => { const p = REST[a], q = REST[b], d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], l = Math.hypot(...d); return { p, d: d.map((v) => v / l), l }; };
const UA = arm('uarmR', 'farmR'), FA = arm('farmR', 'handR');

function material(o: Outfit) {
  const c = (h: number) => ({ value: new THREE.Color(h) });
  return shader({
    uniforms: {
      cJ: c(o.jacket), cS: c(o.second), cP: c(o.pants), cH: c(o.helmet), cT: c(o.stripe), cL: c(o.lens), cB: c(o.pack), cK: c(o.ski), cG: c(o.gloves ?? 0x313338), cZ: c(o.boots ?? 0x34363a), uRank: { value: 0 },
      uRescue: { value: o.rescue ? 1 : 0 }, uHat: { value: o.head ?? 0 }, uStyle: { value: o.style ?? 0 }, uBare: { value: o.bare ? 1 : 0 }, uShave: { value: o.smooth ? 1 : 0 }, cHair: c(o.hair ?? 0x2b1d14), cSkin: c(o.skin ?? 0xffffff), uBag: { value: o.bag ? 1 : 0 }, uFace: { value: 0 },
    },
    vertex: /* glsl */ `
      #include <skinning_pars_vertex>
      attribute vec4 aD; uniform float uBag, uHat;
      varying vec3 vW, vN, vR, vRN, vL3; varying float vAO; flat varying int vM;
      void main(){
        vR = position; vRN = normal; vM = int(aD.x + 0.5); vAO = aD.y / 255.0;
        #include <skinbase_vertex>
        vec3 objectNormal = normal;
        #include <skinnormal_vertex>
        vec3 transformed = position;
        if (uHat > 0.5) { // sin casco: la misma cáscara se ciñe al cráneo; las botas de esquí pierden volumen
          vec3 o = vec3(0.0, ${(EYE[1] + 0.03).toFixed(4)}, ${(EYE[2] + 0.085).toFixed(4)});
          if (vM == 3) { // casquete liso: cada punto se proyecta sobre el cráneo
            vec3 d = transformed - o, u = normalize(d + vec3(0.0, 0.0, 0.0)); float thick = uHat < 1.5 ? 0.010 : 0.004; vec3 rad = vec3(0.0790, 0.1120, 0.1010) + thick; float back = smoothstep(-0.2, 0.6, u.z);
            vec3 q = u / length(u / rad); if (u.y < 0.0) q.y *= uHat > 2.5 ? 1.0 + 0.75 * back : 0.95; if (uHat > 2.5 && u.y < 0.0) q.xz *= 1.0 - 0.20 * smoothstep(-0.1, -0.9, u.y) ; if (uHat < 1.5) q.y *= u.y > 0.0 ? 1.10 : 0.8;
            transformed = o + q; objectNormal = normalize(u / rad); 
#ifdef USE_SKINNING
            objectNormal = vec3(skinMatrix * vec4(objectNormal, 0.0));
#endif
            vAO = 1.0; }
          if (vM == 7) { float cx = sign(position.x) * ${REST.footR[0].toFixed(3)}; transformed.x = cx + (transformed.x - cx) * 0.82; }
        }
        vL3 = transformed;
        #include <skinning_vertex>
        vec4 w = modelMatrix * vec4(transformed, 1.0);
        vW = w.xyz; vN = mat3(modelMatrix) * objectNormal;
        gl_Position = projectionMatrix * viewMatrix * w;
        if (uBag < 0.5 && vM < 2) vAO = max(vAO, 0.88 * (1.0 - smoothstep(0.05, 0.09, distance(position.xy, vec2(-0.089, ${(NECK - 0.085).toFixed(4)})))) * step(position.z, 0.03)); if (uHat > 0.5 && vM == 2) vAO = mix(vAO, 1.0, 0.8);
        if (uBag < 0.9 && vM < 2) vAO = mix(vAO, 1.0, smoothstep(-0.06, 0.02, position.z) * smoothstep(0.88, 0.96, position.y));
        if ((uBag < 0.5 && vM == 10) || (uBag < 0.9 && (vM == 8 || vM == 9)) || (uHat > 0.5 && (vM == 4 || vM == 5))) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragment: SHADOWS + /* glsl */ `
      uniform vec3 cJ, cS, cP, cH, cT, cL, cB, cK, cG, cZ, cHair, cSkin; uniform float uRescue, uFace, uRank, uHat, uStyle, uShave, uBare;
      varying vec3 vW, vN, vR, vRN, vL3; varying float vAO; flat varying int vM;
      float aa(float d){ return fwidth(d) * 0.75 + 1e-5; }
      float ln(float d, float w){ float a = aa(d); return 1.0 - smoothstep(w - a, w + a, abs(d)); }
      float st(float d){ float a = aa(d); return smoothstep(-a, a, d); }
      float bx(vec2 p, vec2 b){ vec2 q = abs(p) - b; return -(length(max(q, 0.0)) + min(max(q.x, q.y), 0.0)); }
      // insignia ficticia: escudo redondeado, cruz blanca y cresta de montaña debajo
      void badge(vec2 p, float s, inout vec3 alb, inout float gl, vec3 ground){
        p /= s; float px = fwidth(p.x) + fwidth(p.y);
        if (px > 1.2) return;
        float sh = bx(p, vec2(0.74, 0.82)) + 0.20;
        float k = smoothstep(-px, px, sh), rim = smoothstep(-px, px, sh - 0.075);
        float cr = max(bx(p - vec2(0.0, 0.16), vec2(0.17, 0.50)), bx(p - vec2(0.0, 0.16), vec2(0.50, 0.17)));
        float mt = -abs(p.y + 0.56 + abs(abs(p.x) - 0.24) * 0.75) + 0.055;
        mt = min(mt, 0.58 - abs(p.x));
        vec3 c = mix(vec3(0.80), ground, rim);
        c = mix(c, vec3(0.86), smoothstep(-px, px, max(cr, mt)));
        alb = mix(alb, c, k); gl = mix(gl, 0.10, k);
      }
      vec3 envir(vec3 R){
        float ridge = 0.05 + (texture2D(uNoise, vec2(atan(R.x, R.z) * 0.35, 0.3)).r - 0.5) * 0.34;
        vec3 sky = mix(vec3(0.66, 0.78, 0.95), vec3(0.13, 0.28, 0.66), smoothstep(0.0, 0.7, R.y));
        vec3 snow = vec3(0.70, 0.74, 0.82) * mix(1.0, 0.55, smoothstep(-0.02, ridge, R.y));
        return uDayK * mix(snow, sky, smoothstep(ridge - 0.03, ridge + 0.03, R.y)) + uSunCol * pow(max(dot(R, uSunDir), 0.0), 220.0) * 5.0;
      }
      void main(){
        if (uFace > 0.5 && vR.y > 1.47 && abs(vR.x) < 0.125) discard; // vista en primera persona: la propia cabeza no tapa
        vec3 N = normalize(vN), V = normalize(cameraPosition - vW), r = vR;
        float ax = abs(r.x), front = step(r.z, 0.03), camD = distance(cameraPosition, vW);
        vec3 alb = vec3(0.02); float gl = 0.08, cloth = 0.0, seam = 0.0, refl = 0.0, bump = 0.0, mirror = 0.0, sss = 0.0;
        if (vM == 0) {
          // ---------------- chaqueta técnica
          cloth = 1.0; bump = 1.0; alb = cJ; gl = 0.07;
          vec3 pa = vec3(ax, r.yz);
          float ua = dot(pa - vec3(${UA.p.join(',')}), vec3(${UA.d.join(',')})), fa = dot(pa - vec3(${FA.p.join(',')}), vec3(${FA.d.join(',')}));
          float isArm = smoothstep(${(UA.p[0] + 0.02).toFixed(3)}, ${(UA.p[0] + 0.05).toFixed(3)}, ax);
          // canesú y hombros en segundo tono, laterales y codos reforzados
          float yoke = r.y - (${(NECK - 0.115).toFixed(4)} + 0.045 * smoothstep(0.02, 0.17, ax) - 1.05 * max(0.0, ax - 0.175));
          float side = min(${(HEM + 0.36).toFixed(3)} - r.y, 0.052 - abs(r.z - 0.045)) * step(ax, 0.25);
          float under = min(fa + 0.05, (${FA.p[1].toFixed(4)} + ${FA.d[1].toFixed(4)} * fa) - 0.006 - r.y) * isArm;
          float dark = max(st(yoke), max(st(side) * (1.0 - isArm), st(under) * isArm));
          dark = max(dark, st(fa - ${(FA.l - 0.055).toFixed(3)}) * isArm);
          alb = mix(alb, cS, dark);
          alb = mix(alb, cS, st(r.y - ${(NECK + 0.005).toFixed(4)}) );
          float line = ln(yoke + 0.006, 0.0035);
          // cremallera central con solapa, bolsillos de pecho y costuras
          float zip = ln(r.x, 0.0036) * front;
          alb = mix(alb, vec3(0.012), zip);
          seam = max(ln(r.x - 0.020, 0.0012) * front, ln(yoke, 0.0014));
          seam = max(seam, ln(r.y - ${(HEM + 0.018).toFixed(4)}, 0.0012) * (1.0 - isArm));
          seam = max(seam, max(ln(ua - 0.012, 0.0013), ln(fa - ${(FA.l - 0.055).toFixed(3)}, 0.0014)) * isArm);
          float pz = ln(r.y - ${(NECK - 0.120).toFixed(4)} - (ax - 0.08) * 0.35, 0.0030) * step(abs(ax - 0.082), 0.045) * front;
          float hz = ln(ax - 0.128 + (r.y - ${(HEM + 0.10).toFixed(3)}) * 0.25, 0.0030) * step(abs(r.y - ${(HEM + 0.10).toFixed(3)}), 0.062) * front;
          alb = mix(alb, vec3(0.010), max(pz, hz));
          if (uRescue > 0.5) {
            // bandas reflectantes: faldón, pecho, brazo y antebrazo
            float b1 = ln(r.y - ${(HEM + 0.062).toFixed(4)}, 0.0135) * (1.0 - isArm);
            float b2 = ln(r.y - ${(NECK - 0.262).toFixed(4)}, 0.0120) * (1.0 - isArm);
            float b3 = ln(ua - 0.205, 0.0125) * isArm, b4 = ln(fa - 0.135, 0.0125) * isArm;
            refl = max(max(b1, b2), max(b3, b4));
            float edge = max(max(ln(r.y - ${(HEM + 0.062).toFixed(4)}, 0.0185), ln(r.y - ${(NECK - 0.262).toFixed(4)}, 0.0168)) * (1.0 - isArm), max(ln(ua - 0.205, 0.0172), ln(fa - 0.135, 0.0172)) * isArm);
            alb = mix(alb, cS, edge);
            alb = mix(alb, vec3(0.46, 0.47, 0.48) * (0.93 + 0.07 * step(0.5, fract((r.x + r.y) * 160.0))), refl);
            refl = max(refl, line);
            alb = mix(alb, vec3(0.46), line);
            // insignias: manga y pecho izquierdo; nombre en el derecho
            vec3 o3 = cross(vec3(${UA.d.join(',')}), vec3(0.0, 0.0, 1.0));
            if (isArm > 0.99 && ua > 0.05 && dot(vRN * vec3(sign(r.x), 1.0, 1.0), normalize(vec3(0.75, 0.62, 0.1))) > 0.35) badge(vec2(r.z - ${(UA.p[2]).toFixed(3)}, 0.112 - ua), 0.038, alb, gl, cJ * 0.9);
            if (vRN.z < -0.2) {
              float tag = bx(vec2(r.x - 0.088, r.y - ${(NECK - 0.205).toFixed(4)}), vec2(0.036, 0.011));
              alb = mix(alb, vec3(0.74), st(tag));
              alb = mix(alb, vec3(0.03), st(tag - 0.004) * step(0.42, fract(r.x * 130.0)) * step(abs(r.y - ${(NECK - 0.205).toFixed(4)}), 0.0045));
              // galones: uno a cuatro blancos, después dorados
              if (uRank > 0.5) { float gold = step(4.5, uRank), n = gold > 0.5 ? uRank - 4.0 : uRank, gx = (r.x - 0.088) / 0.0125 + n * 0.5, gi = floor(gx); vec2 gp = vec2((fract(gx) - 0.5) * 0.0125, r.y - ${(NECK - 0.184).toFixed(4)}); if (gi >= 0.0 && gi < n) alb = mix(alb, mix(vec3(0.78), vec3(0.72, 0.47, 0.10), gold), st(bx(gp, vec2(0.0038, 0.0065)))); }
            }
          } else if (uStyle < 0.5) { alb = mix(alb, vec3(0.75), line * 0.6); }
          else if (uStyle < 1.5) { // plumífero: canales horizontales en cuerpo y mangas
            float u = mix(r.y, ua + step(0.0, fa) * fa, step(0.5, isArm)) / 0.052, q = fract(u) - 0.5; alb = cJ * (0.80 + 0.32 * (1.0 - 4.0 * q * q)); seam = max(ln(q * 0.052 - 0.026, 0.0016), ln(q * 0.052 + 0.026, 0.0016)); alb = mix(alb, vec3(0.012), zip); gl = 0.16;
          } else if (uStyle < 2.5) { // camisa de franela a cuadros
            vec2 q = vec2(mix(r.x, ua * 1.0, isArm), r.y + r.z * isArm) / 0.07; float a = step(0.5, fract(q.x)), e = step(0.5, fract(q.y)); alb = mix(cJ, cS, 0.5 * a + 0.5 * e); alb = mix(alb, vec3(0.5), max(ln(fract(q.x) - 0.25, 0.03), ln(fract(q.y) - 0.25, 0.03)) * 0.35); seam = ln(r.x - 0.018, 0.0012) * front; gl = 0.03;
          } else if (uStyle < 3.5) { alb = cJ * (0.90 + 0.14 * texture2D(uNoise, r.xy * 9.0).r); alb = mix(alb, cS, st(r.y - ${(NECK - 0.01).toFixed(4)})); alb = mix(alb, vec3(0.02), zip * step(${(NECK - 0.19).toFixed(4)}, r.y)); seam = max(ln(r.y - ${(HEM + 0.03).toFixed(4)}, 0.0014) * (1.0 - isArm), ln(fa - ${(FA.l - 0.03).toFixed(3)}, 0.0014) * isArm); gl = 0.02; }
          else { alb = cJ; float nk = st(r.y - ${(NECK - 0.16).toFixed(4)} - ax * 1.5) * front * (1.0 - isArm); alb = mix(alb, cS, nk); seam = max(ln(r.y - ${(NECK - 0.16).toFixed(4)} - ax * 1.5, 0.002) * front * (1.0 - isArm), max(ln(bx(vec2(ax - 0.09, r.y - ${(HEM + 0.13).toFixed(3)}), vec2(0.055, 0.06)), 0.0014) * front, ln(fa - 0.02, 0.0016) * isArm)); gl = 0.03; }
        } else if (vM == 1) {
          // ---------------- pantalón: rodilla y bajo reforzados, cremallera lateral
          cloth = 1.0; bump = 1.0; alb = cP; gl = 0.06;
          vec2 k = vec2(ax - ${REST.shinR[0].toFixed(3)}, r.y - ${(REST.shinR[1] - 0.03).toFixed(3)});
          float knee = min(bx(k, vec2(0.062, 0.115)) + 0.02, (0.01 - r.z) * 2.0);
          float cuff = min(${(ANKLE + 0.17).toFixed(3)} - r.y, ${(REST.footR[0] + 0.012).toFixed(3)} - ax);
          if (uHat > 0.5) { knee = cuff = -1.0; } float ref = max(st(knee), st(cuff));
          alb = mix(alb, cS * 0.65, ref);
          seam = max(max(ln(knee, 0.0014), ln(cuff, 0.0014)), ln(r.z - 0.045, 0.0016) * step(${REST.thighR[0].toFixed(3)}, ax));
          seam = max(seam, ln(r.y - ${(HEM - 0.235).toFixed(3)}, 0.0013) * step(r.z, 0.02) * step(ax, 0.2));
          alb = mix(alb, vec3(0.008), ln(r.z - 0.052, 0.0026) * step(${REST.thighR[0].toFixed(3)}, ax) * step(r.y, ${(HEM - 0.10).toFixed(3)}));
          if (uRescue > 0.5) {
            refl = ln(r.y - ${(ANKLE + 0.235).toFixed(3)}, 0.0125);
            alb = mix(alb, vec3(0.44), refl);
          }
        } else if (vM == 2) {
          // ---------------- cara; el cuello va cubierto
          float gait = r.y - ${(EYE[1] - 0.112).toFixed(4)} - 1.3 * max(0.0, r.z - ${(EYE[2] + 0.055).toFixed(3)});
          float g = st(-gait);
          vec3 sk = mix(vec3(0.50, 0.275, 0.185), vec3(0.47, 0.305, 0.225), step(0.5, uHat)) * cSkin * (0.92 + 0.16 * texture2D(uNoise, r.xy * 7.0).r);
          float nose = exp(-dot(r.xy - vec2(0.0, ${(EYE[1] - 0.042).toFixed(4)}), r.xy - vec2(0.0, ${(EYE[1] - 0.042).toFixed(4)})) * 1400.0);
          sk = mix(sk, vec3(0.52, 0.17, 0.12), 0.35 * nose + 0.22 * exp(-pow((r.y - ${(EYE[1] - 0.045).toFixed(4)}) * 32.0, 2.0)) * smoothstep(0.02, 0.05, ax));
          float lip = exp(-pow((r.y - ${(EYE[1] - 0.080).toFixed(4)}) * 150.0, 2.0)) * smoothstep(0.029, 0.014, ax);
          sk = mix(sk, vec3(0.36, 0.115, 0.095), lip * 0.75);
          float beard = smoothstep(${(EYE[1] - 0.062).toFixed(4)}, ${(EYE[1] - 0.092).toFixed(4)}, r.y) * (1.0 - lip);
          sk = mix(sk, cHair * 0.6 + 0.01, beard * 0.38 * (1.0 - uShave) * (0.6 + 0.8 * texture2D(uNoise, r.xy * 22.0).a));
          if (uHat > 0.5) { // sin gafas: ojos, párpado y cejas
            vec2 e = vec2(ax - 0.0315, r.y - ${EYE[1].toFixed(4)}); float fr2 = step(r.z, ${(EYE[2] + 0.03).toFixed(3)}), lid = bx(e, vec2(0.0125, 0.0048)) + 0.003;
            sk *= 1.0 - 0.34 * exp(-dot(e * vec2(1.0, 1.5), e * vec2(1.0, 1.5)) * 2200.0) * fr2; vec3 ey = mix(vec3(0.62), vec3(0.055, 0.035, 0.022), smoothstep(0.0062, 0.0050, length(e))); sk = mix(sk, ey, st(lid) * fr2); sk = mix(sk, vec3(0.03), ln(lid, 0.0011) * step(-0.001, e.y) * fr2);
            sk = mix(sk, cHair * 0.5, st(bx(e - vec2(0.001, 0.0185 - 2.2 * e.x * e.x * 8.0), vec2(0.0165, 0.0026))) * 0.85 * fr2); }
          g *= step(uHat, 1.5) ; alb = mix(sk, uHat > 0.5 ? cS : vec3(0.030, 0.032, 0.036), g); cloth = g; sss = 1.0 - g; gl = mix(0.16, 0.03, g); bump = g * 0.8;
        } else if (vM == 3) {
          // ---------------- casco
          gl = 0.34; alb = cH;
          if (uHat > 1.5) { vec3 h = vL3; float hl = ${(EYE[1] + 0.058).toFixed(4)} - 7.0 * h.x * h.x + 0.006 * texture2D(uNoise, h.xy * 9.0).r, tm = smoothstep(${(EYE[2] + 0.045).toFixed(3)}, ${(EYE[2] + 0.075).toFixed(3)}, h.z); if (h.y < mix(hl, ${(EYE[1]).toFixed(4)} + (uHat < 2.5 ? 0.022 * (1.0 - smoothstep(${(EYE[2] + 0.08).toFixed(3)}, ${(EYE[2] + 0.13).toFixed(3)}, h.z)) : -0.05), tm) && h.z < ${(EYE[2] + 0.10).toFixed(3)}) discard; if (uHat < 2.5 && h.y < ${(EYE[1] - 0.085).toFixed(4)}) discard; float sd = texture2D(uNoise, vec2(atan(r.x, r.z - ${(EYE[2] + 0.085).toFixed(3)}) * 5.0, r.y * 0.8)).r; sd = mix(sd, texture2D(uNoise, vec2(atan(r.x, r.z - ${(EYE[2] + 0.085).toFixed(3)}) * 16.0, r.y * 1.6)).r, 0.5); alb = cHair * (0.10 + 0.85 * smoothstep(0.28, 0.72, sd)); gl = 0.10; cloth = 0.3; }
          else if (uHat > 0.5) { r = vL3; if (r.y < ${(EYE[1] + 0.030).toFixed(4)} - 0.045 * smoothstep(${(EYE[2] + 0.03).toFixed(3)}, ${(EYE[2] + 0.12).toFixed(3)}, r.z)) discard; float v = r.y - ${(EYE[1] + 0.03).toFixed(4)}, fold = st(0.030 - v), rb = sin(atan(r.x, r.z - ${(EYE[2] + 0.085).toFixed(3)}) * 74.0); alb = mix(cH, cT, fold); alb *= 0.82 + 0.20 * rb * (1.0 - smoothstep(2.0, 9.0, camD)) + 0.10 * sin(r.y * 900.0) * (1.0 - smoothstep(1.0, 4.0, camD)); seam = ln(v - 0.030, 0.002); cloth = 1.0; gl = 0.02; bump = 0.5; }
          else {
          alb = mix(alb, cT, st(0.0215 - ax) * st(r.y - ${(EYE[1] + 0.06).toFixed(3)}));
          alb = mix(alb, vec3(0.70), ln(ax - 0.0235, 0.0014) * st(r.y - ${(EYE[1] + 0.06).toFixed(3)}));
          float ear = min(${(EYE[1] + 0.012).toFixed(4)} - r.y, r.z - ${(EYE[2] + 0.02).toFixed(3)});
          alb = mix(alb, vec3(0.022), st(ear)); gl = mix(gl, 0.05, st(ear));
          if (uRescue > 0.5) badge(vec2((r.z - ${(EYE[2] + 0.10).toFixed(3)}) * sign(-r.x) * -1.0, r.y - ${(EYE[1] + 0.058).toFixed(4)}) , 0.024, alb, gl, cT);
          float rib = ln(ax - 0.050, 0.0012) * st(r.y - ${(EYE[1] + 0.085).toFixed(3)}); alb *= 1.0 - 0.75 * rib;
          float jn = ln(r.y - ${(EYE[1] + 0.047).toFixed(4)} - 0.10 * max(0.0, r.z - ${(EYE[2] + 0.06).toFixed(3)}), 0.0011); alb *= 1.0 - 0.7 * jn;
          alb *= 0.90 + 0.16 * texture2D(uNoise, r.xz * 2.6 + r.y).r; gl *= 0.75 + 0.5 * texture2D(uNoise, r.xy * 4.0).r; }
          alb *= mix(0.25, 1.0, smoothstep(0.25, 0.6, vAO));
        } else if (vM == 4) { alb = cL * 0.10; gl = 1.0; mirror = 1.0; }
        else if (vM == 5) { alb = vec3(0.016); gl = 0.22; }
        else if (vM == 6) {
          cloth = 0.6; bump = 0.7; gl = 0.10; alb = uRescue > 0.5 || uHat > 0.5 ? cG : cS * 0.8; if (uBare > 0.5) { alb = vec3(0.47, 0.305, 0.225) * cSkin; cloth = 0.0; bump = 0.0; sss = 1.0; gl = 0.14; }
        } else if (vM == 7) {
          // ---------------- botas de esquí
          alb = mix(cZ, cZ * 0.6 + 0.03, st(r.y - ${(ANKLE - 0.02).toFixed(3)})); gl = 0.36;
          float bk = st(abs(ax - ${REST.footR[0].toFixed(3)}) - 0.0505) * step(0.06, r.y) * st(r.x * sign(r.x) - ${REST.footR[0].toFixed(3)});
          if (uHat > 0.5) { alb = mix(cZ, vec3(0.03), st(0.030 - r.y)) * (0.85 + 0.3 * texture2D(uNoise, r.xy * 9.0 + r.z * 5.0).r); gl = 0.08; bk = 0.0; cloth = 0.4; seam = ln(r.y - 0.033, 0.002); }
          alb = mix(alb, vec3(0.42, 0.43, 0.44), bk * 0.85); gl = mix(gl, 0.75, bk);
        } else if (vM == 8) {
          // ---------------- mochila médica
          cloth = 1.0; bump = 0.6; gl = 0.07; alb = cB;
          vec2 q = vec2(r.x, r.y - ${PACK_Y.toFixed(4)});
          float rear = step(${(PACK_Z + 0.118).toFixed(4)}, r.z);
          float pk = bx(q - vec2(0.0, -0.070), vec2(0.094, 0.094)) + 0.010;
          alb = mix(alb, cJ * 0.92, st(pk) * rear);
          seam = max(ln(pk, 0.0016) * rear, ln(q.y - 0.150, 0.0014));
          alb = mix(alb, vec3(0.008), ln(bx(q - vec2(0.0, -0.075), vec2(0.082, 0.102)), 0.0026) * rear * step(-0.02, q.y));
          if (uRescue > 0.5) {
            float cr = max(bx(q - vec2(0.0, -0.078), vec2(0.0145, 0.046)), bx(q - vec2(0.0, -0.078), vec2(0.046, 0.0145)));
            alb = mix(alb, vec3(0.80), st(cr) * rear); refl = st(cr) * rear * 0.5;
            float bd = ln(q.y - 0.090, 0.0095) * rear * step(ax, 0.135);
            alb = mix(alb, vec3(0.46), bd); refl = max(refl, bd);
          }
        } else if (vM == 9) { alb = vec3(0.020, 0.021, 0.023) * (0.8 + 0.4 * step(0.5, 0.5)); cloth = 0.6; gl = 0.10; }
        else if (vM == 10) {
          alb = vec3(0.020); gl = 0.22;
          float led = 1.0 - smoothstep(0.0, 0.004, distance(r.xy, vec2(-0.089, ${(NECK - 0.071).toFixed(4)})));
          alb = mix(alb, vec3(1.6, 0.15, 0.05), led);
        } else if (vM == 11) {
          // ---------------- tabla
          float e = st(ax - 0.0335); alb = cK; gl = 0.42;
          alb = mix(alb, cS, st(0.36 - abs(r.z + 0.52)) * (1.0 - e));
          alb = mix(alb, cT, (ln(r.z + 0.15, 0.013) + ln(r.z - 0.38, 0.007) + ln(r.z - 0.41, 0.007)) * (1.0 - e));
          alb = mix(alb, vec3(0.02), e);
        } else { alb = vec3(0.34, 0.35, 0.36); gl = 0.6; }

        if (cloth > 0.9) { // trama visible de cerca, roce en los bordes y nieve seca en los bajos
          float wn = texture2D(uNoise, vec2(r.x + r.z, r.y) * 1.7).r, rub = 1.0 - smoothstep(2.0, 9.0, camD);
          alb *= 0.90 + 0.22 * wn; alb = alb * 0.94 + 0.006 * cloth;
          float fw = (fwidth(r.x + r.z) + fwidth(r.y)) * 900.0; alb *= 1.0 + 0.16 * rub * (1.0 - smoothstep(0.6, 2.0, fw)) * sin((r.x + r.z + r.y) * 900.0);
          if (vM == 1) alb = mix(alb, vec3(0.55, 0.57, 0.60), 0.55 * smoothstep(0.34, 0.06, r.y) * smoothstep(0.50, 0.66, texture2D(uNoise, r.xy * 5.5 + r.z * 3.0).r));
        }
        if (vM == 7) alb = mix(alb, vec3(0.62, 0.65, 0.69), (uHat > 0.5 ? 0.18 : 0.75) * smoothstep(0.13, 0.02, r.y) * smoothstep(0.44, 0.60, texture2D(uNoise, r.xz * 6.0 + r.y * 3.0).r));
        alb *= 1.0 - 0.55 * seam;
        float detail = 1.0 - smoothstep(4.0, 14.0, camD);
        if (bump > 0.0 && detail > 0.0) {
          // arrugas pequeñas y trama, ancladas al tejido
          vec2 q = vec2(r.x + r.z * 0.8, r.y);
          // pliegues blandos y largos, más marcados donde la tela se dobla; nada de cuero arrugado
          float bend = exp(-pow((r.y - ${REST.shinR[1].toFixed(3)}) * 7.0, 2.0)) * float(vM == 1) + (vM == 0 ? exp(-pow((dot(vec3(ax, r.yz) - vec3(${FA.p.join(',')}), vec3(${FA.d.join(',')}))) * 9.0, 2.0)) * step(0.2, ax) + 0.6 * exp(-pow((r.y - ${(HEM + 0.10).toFixed(3)}) * 9.0, 2.0)) : 0.0);
          float f0 = texture2D(uNoise, q * vec2(0.42, 0.95)).r * 0.95 + texture2D(uNoise, q * vec2(1.0, 3.1)).r * (0.10 + 0.34 * bend) + texture2D(uNoise, q * vec2(5.0, 6.0)).r * 0.035 - 0.05 * seam;
          float near = 1.0 - smoothstep(0.10, 0.30, (fwidth(q.x) + fwidth(r.y)) * 230.0);
          f0 += near * 0.022 * (sin(q.x * 1450.0) * sin(r.y * 1450.0));
          vec3 dpx = dFdx(vW), dpy = dFdy(vW), r1 = cross(dpy, N), r2 = cross(N, dpx);
          float det = dot(dpx, r1);
          vec3 g = sign(det) * (dFdx(f0) * r1 + dFdy(f0) * r2);
          N = normalize(abs(det) * N - g * 0.034 * bump * detail);
        }
        float ins = indoors(vW);
        float sh = min(treeShadow(vW + uSunDir * 0.3, 0.003), skierShadow(vW + N * 0.022, 0.0035));
        float ndl = dot(N, uSunDir), nl = mix(max(ndl, 0.0), clamp((ndl + 0.16) / 1.16, 0.0, 1.0), cloth * 0.8);
        vec3 nl3 = mix(vec3(nl), clamp((ndl + vec3(0.42, 0.20, 0.12)) / vec3(1.42, 1.20, 1.12), 0.0, 1.0), sss);
        float occ = mix(1.0, vAO, 0.92);
        vec3 amb = mix(uBounce * 1.05, uSkyCol * 0.80, N.y * 0.5 + 0.5);
        amb = mix(amb, lampLight(vW, N), ins) + lamps(vW, N) * (1.0 - ins);
        vec3 H = normalize(V + uSunDir);
        float nh = max(dot(N, H), 0.0), fr = pow(1.0 - max(dot(N, V), 0.0), 5.0), sunOcc = smoothstep(0.12, 0.55, vAO);
        vec3 sun = uSunCol * sh * sunOcc;
        vec3 c = alb * (sun * nl3 + amb * occ * (0.55 + 0.45 * occ));
        c += sun * nl * gl * pow(nh, mix(10.0, 180.0, gl)) * mix(0.9, 5.0, gl) * (1.0 - 0.72 * cloth);
        // brillo rasante del tejido
        c += amb * cloth * 0.16 * fr * occ;
        vec3 R = reflect(-V, N);
        vec3 en = mix(envir(R), lampLight(vW, R) * 0.4, ins);
        c += en * occ * gl * (0.05 + 0.85 * fr) * (1.0 - cloth * 0.8);
        if (mirror > 0.0) { float fz = pow(1.0 - max(dot(N, V), 0.0), 1.6); vec3 tint = mix(cL * vec3(1.15, 0.85, 0.75), cL.bgr * 0.55 + vec3(0.10, 0.09, 0.16), smoothstep(0.10, 0.75, fz)); c = (en * mix(tint * 0.62 + 0.015, vec3(1.0), 0.05 + 0.95 * fr) * mix(0.30, 1.0, smoothstep(-0.25, 0.35, R.y)) + vec3(0.008)) * (0.3 + 0.7 * occ) + sun * pow(nh, 300.0) * 6.0; }
        // retrorreflexión: devuelve la luz hacia quien mira desde el lado del sol
        c += refl * (sun * (0.10 + 0.55 * pow(max(dot(V, uSunDir), 0.0), 6.0)) + amb * 0.22) * (0.4 + 0.6 * nl);
        gl_FragColor = vec4(grade(applyFog(c, vW)), 1.0);
      }`,
  });
}

export class Figure {
  readonly root = new THREE.Group();
  readonly bones = {} as Record<BoneName, THREE.Bone>;
  readonly mesh: THREE.SkinnedMesh;
  private geo = geometries();
  /** esquís puestos */
  skis = true;
  constructor(readonly outfit: Outfit = RESCUE) {
    // Huesos planos (sin jerarquía): el rig coloca cada uno en el espacio de `root`.
    const list = BONES.map((b) => {
      const o = new THREE.Bone(), r = REST[b];
      if (r) o.position.set(...r);
      this.bones[b] = o;
      this.root.add(o);
      return o;
    });
    this.root.updateMatrixWorld(true);
    this.mesh = new THREE.SkinnedMesh(this.geo[0], material(outfit));
    this.mesh.bind(new THREE.Skeleton(list), new THREE.Matrix4());
    this.mesh.frustumCulled = false;
    this.root.add(this.mesh);
  }
  /** `pack` falso: lleva el arnés y la radio, pero la mochila está en otra parte */ setBag(v: boolean, pack = true, radio = true) { (this.mesh.material as THREE.ShaderMaterial).uniforms.uBag.value = v ? (pack ? 1 : radio ? 0.7 : 0.4) : 0; }
  /** oculta la cabeza a la cámara en primera persona */ faceless(v: boolean) { (this.mesh.material as THREE.ShaderMaterial).uniforms.uFace.value = v ? 1 : 0; }
  /** cambia colores del equipo sin tocar la malla */ dye(o: Partial<Pick<Outfit, 'jacket' | 'second' | 'pants' | 'helmet' | 'stripe' | 'pack' | 'ski' | 'lens' | 'gloves' | 'boots'>>) { const u = (this.mesh.material as THREE.ShaderMaterial).uniforms, K = { jacket: 'cJ', second: 'cS', pants: 'cP', helmet: 'cH', stripe: 'cT', pack: 'cB', ski: 'cK', lens: 'cL', gloves: 'cG', boots: 'cZ' } as const; for (const k of Object.keys(o) as (keyof typeof K)[]) (u[K[k]].value as THREE.Color).set(o[k]!); }
  /** galones del rango en el pecho */ insignia(rank: number) { (this.mesh.material as THREE.ShaderMaterial).uniforms.uRank.value = rank; }
  /** 0 cerca, 1 medio, 2 lejos */ setLod(k: number) { this.mesh.geometry = this.geo[k]; }
  dispose() { this.mesh.skeleton.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
