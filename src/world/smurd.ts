/**
 * Helicóptero de rescate. Modelo: «Elicopter SMURD Romania» de solid3DDD (Sketchfab), CC BY 4.0,
 * empaquetado con tools/smurd_tex.py y tools/smurd.mjs. Cuatro mallas (célula, metal, cabina y cristales):
 * los rotores, las turbinas y las puertas giran en el sombreador, así que animarlos no añade llamadas de dibujo.
 */
import * as THREE from 'three';
import { bytes } from '../core/assets';
import raw from '../assets/smurd.bin?url';
import light from '../assets/smurd-ligero.bin?url';
import { G, shader, SHADOWS } from '../shaders';
import { clamp, damp, smoothstep } from '../core/math';
import { MeshoptDecoder } from '../vendor/meshopt_decoder.js';
import { helicopterGeometry } from './vehicles';

/** Lo que el vuelo le pide al aparato, sea cual sea el modelo. */
export interface Craft {
  readonly root: THREE.Group;
  /** sombra fija mientras está parado en la base */
  readonly caster: THREE.Object3D;
  /** silueta ligera para la sombra en vuelo */
  readonly silhouette: THREE.Object3D;
  readonly real: boolean; /** nieve en suspensión alrededor, 0..1 */ dust?: number;
  main: number; tail: number; rpm: number; load: number; tiltX: number; tiltZ: number; power: number;
  /** 0 cerrada · 1 abierta: delante derecha, detrás derecha, delante izquierda, detrás izquierda */
  readonly doors: number[];
  sync(dt: number, cam: THREE.Vector3): void;
  /** brillo de la baliza roja ahora mismo, 0..1 */ flash?(): number;
}
export interface Detail { near: number; mid: number; far: number; full: boolean; tex: number }

const PARTS = /* glsl */ `
  attribute float aT; uniform vec3 uMin, uSpan, uPiv[9]; uniform vec4 uRot, uDoor, uCone; varying float vT, vR;
  vec3 rx(vec3 p, float a){ float c = cos(a), s = sin(a); return vec3(p.x, c * p.y - s * p.z, s * p.y + c * p.z); }
  vec3 ry(vec3 p, float a){ float c = cos(a), s = sin(a); return vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x); }
  vec3 rz(vec3 p, float a){ float c = cos(a), s = sin(a); return vec3(c * p.x - s * p.y, s * p.x + c * p.y, p.z); }
  void part(inout vec3 p, inout vec3 n){
    int t = int(aT + 0.5); vT = aT; vR = 0.0; if (t == 0) return;
    vec3 q = p - uPiv[t]; vR = length(t == 2 ? q.yz : q.xz);
    if (t == 1) {
      // pala flexible: cuelga en reposo y forma cono al sustentar
      float k = max(vR - 0.6, 0.0); q.y += uCone.x * k * k; q = ry(q, uRot.x); n = ry(n, uRot.x);
      q = rx(rz(q, uCone.z), uCone.y); n = rx(rz(n, uCone.z), uCone.y);
    } else if (t == 2) { q = rx(q, uRot.y); n = rx(n, uRot.y); }
    else if (t < 5) { q = rz(q, uRot.z); n = rz(n, uRot.z); }
    else {
      float sd = t < 7 ? 1.0 : -1.0, o = t == 5 ? uDoor.x : t == 6 ? uDoor.y : t == 7 ? uDoor.z : uDoor.w;
      if (t == 5 || t == 7) { q = ry(q, sd * o * 1.15); n = ry(n, sd * o * 1.15); } // batiente
      else q += vec3(sd * 0.13 * smoothstep(0.0, 0.18, o), 0.0, 1.02 * smoothstep(0.12, 1.0, o)); // corredera
    }
    p = q + uPiv[t];
  }`;
const VERT = PARTS + /* glsl */ `
  varying vec3 vW, vN, vL; varying vec2 vU;
  void main(){ vec3 p = position * uSpan + uMin, n = normal; part(p, n); vL = p; vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz; vN = mat3(modelMatrix) * n; vU = uv; gl_Position = projectionMatrix * viewMatrix * w; }`;
/** Entorno de montaña reducido a dos tonos y horizonte; `r` lo desenfoca según la rugosidad. */
const ENV = /* glsl */ `
  varying vec3 vW, vN, vL; varying vec2 vU; varying float vT, vR;
  vec3 envi(vec3 R, float r){
    vec3 sky = mix(vec3(0.66, 0.78, 0.95) * uDayK, uSkyCol * vec3(0.52, 0.60, 0.74), smoothstep(0.0, 0.75, R.y));
    float hz = 0.05 + (texture2D(uNoise, vec2(atan(R.x, R.z) * 0.33, 0.7)).r - 0.5) * 0.3, w = 0.03 + r * 0.75;
    vec3 gr = mix(uBounce * 1.35, vec3(0.44, 0.50, 0.62) * uDayK, 0.5);
    return mix(gr, sky, smoothstep(hz - w, hz + w, R.y));
  }`;

/** La versión ligera es el mismo modelo sin el nivel de detalle que esos equipos no dibujan nunca y con las texturas a su tamaño. */
async function decode(size: number, full: boolean) {
  const buf = (await bytes(full || import.meta.env.MODE === 'single' ? raw : light)).buffer, dv = new DataView(buf), n = dv.getUint32(0, true), base = 4 + n;
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) as { box: number[][]; pivots: number[][]; tex: Record<string, [number, number]>; mats: { name: string; verts: number; vb: [number, number]; lods: [number, number, number][] }[] };
  const at = (o: number, l: number) => new Uint8Array(buf, base + o, l);
  const geos: Record<string, { geo: THREE.BufferGeometry; ranges: [number, number][] }> = {};
  for (const m of head.mats) {
    const vb = new Uint8Array(m.verts * 20); MeshoptDecoder.decodeGltfBuffer(vb, m.verts, 20, at(...m.vb), 'ATTRIBUTES');
    const u = new Uint16Array(vb.buffer), s = new Int16Array(vb.buffer), P = new Uint16Array(m.verts * 3), N = new Int16Array(m.verts * 3), U = new Uint16Array(m.verts * 2), T = new Uint8Array(m.verts);
    for (let i = 0; i < m.verts; i++) { const k = i * 10; P.set([u[k], u[k + 1], u[k + 2]], i * 3); T[i] = u[k + 3]; N.set([s[k + 4], s[k + 5], s[k + 6]], i * 3); U.set([u[k + 8], u[k + 9]], i * 2); }
    const total = m.lods.reduce((a, l) => a + l[0], 0), I = new Uint32Array(total), ranges: [number, number][] = []; let c = 0;
    for (const [cnt, o, l] of m.lods) { if (!cnt) { ranges.push([0, 0]); continue; } const q = new Uint32Array(cnt); MeshoptDecoder.decodeGltfBuffer(new Uint8Array(q.buffer), cnt, 4, at(o, l), 'TRIANGLES'); I.set(q, c); /* el descodificador ignora byteOffset: necesita su propio buffer */ ranges.push([c, cnt]); c += cnt; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(P, 3, true)); geo.setAttribute('normal', new THREE.BufferAttribute(N, 3, true)); geo.setAttribute('uv', new THREE.BufferAttribute(U, 2, true)); geo.setAttribute('aT', new THREE.BufferAttribute(T, 1));
    geo.setIndex(new THREE.BufferAttribute(I, 1)); geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.8, 1.6), 7); geos[m.name] = { geo, ranges };
  }
  const tex: Record<string, THREE.Texture> = {};
  await Promise.all(Object.entries(head.tex).map(async ([k, v]) => {
    const bmp = await createImageBitmap(new Blob([at(...v)], { type: 'image/webp' }), { colorSpaceConversion: 'none' });
    // el color exterior va siempre a 1K; lo demás baja a la mitad en móvil
    const w = k === 'body_c' || k === 'frame_c' ? 1024 : size, cv = document.createElement('canvas'); cv.width = cv.height = w; const cx = cv.getContext('2d')!; cx.imageSmoothingQuality = 'high'; cx.drawImage(bmp, 0, 0, w, w); bmp.close();
    const t = new THREE.CanvasTexture(cv); t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.NoColorSpace; tex[k] = t;
  }));
  return { head, geos, tex };
}

/** Discos de los rotores a plena velocidad: el desenfoque real de las palas en vez de un parpadeo. */
function discMaterial(u: Record<string, THREE.IUniform>) {
  return shader({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: u,
    vertex: PARTS + 'varying vec3 vW; varying vec2 vP; void main(){ vec3 p = position, n = vec3(0.0, 1.0, 0.0); part(p, n); vP = uv; vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragment: /* glsl */ `varying vec3 vW; varying vec2 vP; varying float vT, vR; uniform float uBlur; uniform vec4 uRot;
      void main(){
        bool tail = vT > 1.5; float r = vP.x, a;
        // fracción del círculo que tapan las palas a ese radio, más un resto de estela giratoria
        float cover = tail ? 0.42 * smoothstep(0.12, 0.17, r) * (1.0 - smoothstep(0.49, 0.51, r)) : min(4.0 * 0.29 / (6.2832 * max(r, 0.4)), 0.32) * smoothstep(0.45, 1.0, r) * (1.0 - smoothstep(4.7, 5.08, r));
        float st = 0.5 + 0.5 * cos(vP.y * (tail ? 10.0 : 4.0) + uTime * 23.0); a = cover * (1.35 + 1.0 * st * st) * uBlur;
        vec3 alb = tail ? vec3(0.06) : mix(vec3(0.045), vec3(0.30, 0.24, 0.06), smoothstep(4.2, 4.6, r)), V = normalize(cameraPosition - vW);
        vec3 c = alb * (uSunCol * 0.62 + uSkyCol * 0.75) + uSunCol * 0.02;
        a = mix(a, min(a * 2.2, 0.7), pow(1.0 - abs(V.y), 6.0) * step(vT, 1.5));
        gl_FragColor = vec4(grade(applyFog(c, vW)), a);
      }` });
}

export async function loadSmurd(d: Detail): Promise<Craft> {
  const { head, geos, tex } = await decode(d.tex, d.full), V3 = (a: number[]) => new THREE.Vector3(a[0], a[1], a[2]);
  const span = V3(head.box[1]).sub(V3(head.box[0]));
  const u = { uMin: { value: V3(head.box[0]) }, uSpan: { value: span }, uPiv: { value: head.pivots.map(V3) }, uRot: { value: new THREE.Vector4() }, uDoor: { value: new THREE.Vector4() }, uCone: { value: new THREE.Vector4() }, uBlur: { value: 0 }, uFar: { value: 0 }, uLamp: { value: new THREE.Vector4() } };
  const lit = (k: 'frame' | 'body' | 'interior') => shader({ side: THREE.DoubleSide, defines: k === 'interior' ? { CABIN: 1, ALB: "0.9" } : k === "body" ? { COAT: 1, ALB: "0.80" } : { ALB: "1.0" }, uniforms: { ...u, tC: { value: tex[`${k}_c`] }, tR: { value: tex[`${k}_r`] }, tN: { value: tex[`${k}_n`] } }, vertex: VERT,
    fragment: SHADOWS + ENV + /* glsl */ `
      uniform sampler2D tC, tR, tN; uniform float uBlur;
      void main(){
        // a plena velocidad las palas se disuelven en su disco; el buje se queda
        if (vT > 0.5 && vT < 2.5 && vR > (vT < 1.5 ? 0.62 : 0.15) && uBlur > ign(gl_FragCoord.xy)) discard;
        vec3 V = normalize(cameraPosition - vW), N = normalize(vN); if (!gl_FrontFacing) N = -N;
        vec3 alb = pow(texture2D(tC, vU).rgb, vec3(2.2)) * ALB, rm = texture2D(tR, vU).rgb, m = texture2D(tN, vU).xyz * 2.0 - 1.0;
        // base tangente a partir de las derivadas: no hace falta guardar tangentes
        vec3 p1 = dFdx(vW), p2 = dFdy(vW), s = cross(p2, N), t = cross(N, p1); vec2 d1 = dFdx(vU), d2 = dFdy(vU);
        vec3 T = s * d1.x + t * d2.x, B = s * d1.y + t * d2.y; float inv = 1.0 / sqrt(max(max(dot(T, T), dot(B, B)), 1e-20));
        N = normalize(T * inv * m.x - B * inv * m.y + N * max(m.z, 0.2));
        float ro = clamp(rm.g, 0.08, 1.0), me = rm.b, a2 = ro * ro; a2 *= a2;
        float nv = max(dot(N, V), 1e-3), nl = max(dot(N, uSunDir), 0.0); vec3 H = normalize(V + uSunDir), R = reflect(-V, N); float nh = max(dot(N, H), 0.0);
        float sh = treeShadow(vW + N * 0.04, 0.0035), ao = 1.0;
        #ifdef CABIN
          sh *= 0.30; ao = 0.42 + 0.30 * smoothstep(0.9, 2.1, vL.y); // el sol solo entra por las ventanas
        #else
          ao = 0.62 + 0.38 * smoothstep(-0.75, 0.15, N.y + 0.2);
        #endif
        vec3 F0 = mix(vec3(0.04), alb, me), dif = alb * (1.0 - me);
        // el sol: difuso más lóbulo GGX
        float q = nh * nh * (a2 - 1.0) + 1.0, D = a2 / (3.1416 * q * q), k = (ro + 1.0) * (ro + 1.0) * 0.125, vis = 0.25 / ((nl * (1.0 - k) + k) * (nv * (1.0 - k) + k)), hv = pow(1.0 - max(dot(H, V), 0.0), 5.0);
        vec3 c = uSunCol * nl * sh * (dif + (F0 + (1.0 - F0) * hv) * min(D * vis, 12.0));
        vec3 amb = mix(uBounce * 0.98, uSkyCol * 0.80, N.y * 0.5 + 0.5) + lamps(vW, N);
        vec3 Fe = F0 + (max(vec3(1.0 - ro), F0) - F0) * pow(1.0 - nv, 5.0);
        c += (dif * amb + envi(R, ro) * Fe * (1.0 - 0.35 * ro)) * ao;
        #ifdef COAT
          // barniz del original: 0,34 y muy liso, atenuado para que la pintura no parezca un juguete
          float fc = 0.34 * (0.04 + 0.96 * pow(1.0 - nv, 5.0)); c = c * (1.0 - fc) + envi(R, 0.12) * fc * ao + uSunCol * sh * step(0.0, nl) * 0.34 * 0.35 * pow(nh, 420.0) * 6.0;
        #endif
        gl_FragColor = vec4(grade(applyFog(c, vW)), 1.0);
      }` });
  const glass = shader({ side: THREE.DoubleSide, transparent: true, depthWrite: false, uniforms: u, vertex: VERT, fragment: SHADOWS + ENV + /* glsl */ `
      uniform float uFar;
      void main(){
        vec3 V = normalize(cameraPosition - vW), N = normalize(vN); if (dot(N, V) < 0.0) N = -N; vec3 R = reflect(-V, N);
        float fr = 0.04 + 0.96 * pow(1.0 - max(dot(N, V), 0.0), 5.0), sh = treeShadow(vW, 0.0035), sp = pow(max(dot(R, uSunDir), 0.0), 900.0) * sh;
        // tinte original (0,012 con 0,30 de opacidad); de lejos se cierra porque la cabina deja de dibujarse
        float a = mix(0.30, 0.90, uFar), o = a + (1.0 - a) * fr; vec3 c = (vec3(0.012) * a * (1.0 - fr) + envi(R, 0.05) * fr) / o + uSunCol * sp * 3.0;
        gl_FragColor = vec4(grade(applyFog(c, vW)), clamp(o + sp, 0.0, 1.0));
      }` });
  const root = new THREE.Group(), mesh = (k: string, mat: THREE.Material) => { const m = new THREE.Mesh(geos[k].geo, mat); root.add(m); return m; };
  const mats = { frame: lit('frame'), body: lit('body'), interior: lit('interior') };
  const M = { frame: mesh('frame', mats.frame), body: mesh('body', mats.body), interior: mesh('interior', mats.interior), glass: mesh('glass', glass) }; M.glass.renderOrder = 30;
  // discos: una malla para los dos rotores
  const dp: number[] = [], du: number[] = [], dt2: number[] = [], di: number[] = [];
  for (const [t, r0, r1, piv] of [[1, 0.45, 5.1, head.pivots[1]], [2, 0.12, 0.515, head.pivots[2]]] as [number, number, number, number[]][]) { const o = dp.length / 3, n = 72;
    for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2; for (const r of [r0, (r0 + r1) / 2, r1]) { dp.push(...(t === 1 ? [piv[0] + Math.sin(a) * r, piv[1] - 0.07, piv[2] + Math.cos(a) * r] : [piv[0], piv[1] + Math.sin(a) * r, piv[2] + Math.cos(a) * r])); du.push(r, a); dt2.push(t); } }
    for (let i = 0; i < n; i++) for (const e of [0, 1]) { const a = o + i * 3 + e; di.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); } }
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute(dp, 3)); dg.setAttribute('uv', new THREE.Float32BufferAttribute(du, 2)); dg.setAttribute('aT', new THREE.Float32BufferAttribute(dt2, 1)); dg.setIndex(di);
  const disc = new THREE.Mesh(dg, discMaterial(u)); dg.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.8, 1.6), 8); disc.renderOrder = 62; root.add(disc);
  // luces: baliza roja en lo alto de la deriva, estroboscópicas y posición en los planos fijos, faro bajo el morro
  const L = [[0, 3.62, 6.72, 1, 0.045, 0.02, 0], [0, 0.42, -0.9, 1, 0.045, 0.02, 0], [1.37, 1.95, 5.2, 0.05, 1, 0.25, 1], [-1.37, 1.95, 5.2, 1, 0.05, 0.03, 1], [0, 2.35, 7.12, 1, 1, 1, 2], [-0.87, 0.47, -3.3, 1, 0.94, 0.82, 3]], lp: number[] = [], lc: number[] = [], lq: number[] = [], li: number[] = [];
  L.forEach((l, i) => { for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { lp.push(l[0], l[1], l[2]); lc.push(l[3], l[4], l[5], l[6]); lq.push(x, y); } li.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); });
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3)); lg.setAttribute('aC', new THREE.Float32BufferAttribute(lc, 4)); lg.setAttribute('uv', new THREE.Float32BufferAttribute(lq, 2)); lg.setIndex(li);
  const lamps = new THREE.Mesh(lg, shader({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: u,
    vertex: `attribute vec4 aC; uniform vec4 uLamp; varying vec3 vC; varying vec2 vQ;
      void main(){ vQ = uv; float k = aC.w < 0.5 ? uLamp.x : aC.w < 1.5 ? uLamp.y : aC.w < 2.5 ? uLamp.z : uLamp.w; vec4 w = modelMatrix * vec4(position, 1.0);
        if (aC.w > 2.5) k *= smoothstep(0.1, 0.8, dot(normalize(cameraPosition - w.xyz), normalize(mat3(modelMatrix) * vec3(0.0, -0.35, -1.0))));
        vC = aC.rgb * k; vec4 mv = viewMatrix * w; float D = length(mv.xyz), s = (aC.w < 0.5 ? 0.55 + 0.021 * D : aC.w < 1.5 ? 0.16 + 0.0065 * D : 0.42 + 0.017 * D) * (0.72 + 0.28 * min(k, 1.0)) * step(0.02, k); mv.xyz += normalize(-mv.xyz) * 0.22; mv.xy += uv * s; gl_Position = projectionMatrix * mv; }`,
    // núcleo que satura, halo ancho y un destello horizontal corto, como lo ve una cámara
    fragment: 'varying vec3 vC; varying vec2 vQ; void main(){ float r = length(vQ), e = max(1.0 - r, 0.0), core = smoothstep(0.17, 0.05, r), halo = pow(e, 3.4) * 0.85 + 0.10 / (1.0 + 90.0 * r * r) * e, ray = exp(-abs(vQ.y) * 34.0) * pow(max(1.0 - abs(vQ.x), 0.0), 3.0) * 0.45; float m = max(vC.r, max(vC.g, vC.b)); gl_FragColor = vec4(vC * (halo + ray + core) + core * m * vec3(0.75), 1.0); }' }));
  lg.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.8, 1.6), 9); lamps.renderOrder = 63; root.add(lamps);
  // haz del faro: solo se ve cuando hay algo en el aire que lo refleje (nieve levantada, noche)
  const cg = new THREE.CylinderGeometry(0.10, 3.6, 17, 28, 1, true); cg.translate(0, -8.5, 0); cg.rotateX(Math.atan2(1, 0.36)); cg.translate(-0.87, 0.47, -3.4);
  const bu = { uK: { value: 0 }, uO: { value: new THREE.Vector3(-0.87, 0.47, -3.4) } }, beam = new THREE.Mesh(cg, shader({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: bu,
    vertex: 'uniform vec3 uO; varying vec3 vN, vW; varying float vL; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = mat3(modelMatrix) * normal; vL = distance(position, uO); gl_Position = projectionMatrix * viewMatrix * w; }',
    fragment: 'uniform float uK; varying vec3 vN, vW; varying float vL; void main(){ float f = abs(dot(normalize(vN), normalize(cameraPosition - vW))); float n = texture2D(uNoise, vW.xy * 0.05 + uTime * 0.05).r; gl_FragColor = vec4(vec3(1.0, 0.95, 0.86) * uK * pow(f, 2.2) * exp(-vL * 0.16) * (0.6 + 0.8 * n), 1.0); }' }));
  beam.renderOrder = 61; beam.frustumCulled = false; beam.visible = false; root.add(beam); const q3 = new THREE.Vector3(); let beat = 0;

  // variantes para sombra: misma malla, nivel mínimo, sin materiales
  const flat = (k: 2 | 3, mat: THREE.Material) => { const g = new THREE.Group(); for (const n of ['frame', 'body', 'glass']) { const s = geos[n], q = new THREE.BufferGeometry(); for (const a of ['position', 'aT']) q.setAttribute(a, s.geo.getAttribute(a)); q.setIndex(s.geo.getIndex()); q.setDrawRange(...s.ranges[k]); const m = new THREE.Mesh(q, mat); m.frustumCulled = false; g.add(m); } return g; };
  const plain = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: u, vertexShader: PARTS + 'void main(){ vec3 p = position * uSpan + uMin, n = vec3(0.0); part(p, n); gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0); }', fragmentShader: 'varying float vT, vR; uniform float uBlur; void main(){ if (vT > 0.5 && vT < 1.5 && vR > 0.62 && uBlur > 0.5) discard; gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); }' });

  const c: Craft & { lod: number } = { root, caster: flat(2, plain), silhouette: flat(3, plain), real: true, main: 0.4, tail: 0, rpm: 0, load: 0, tiltX: 0, tiltZ: 0, power: 0, doors: [0, 0, 0, 0], lod: -1, dust: 0, flash: () => Math.min(1, beat),
    sync(dt, cam) {
      const w = c.rpm; c.main = (c.main + dt * 41.4 * w) % (Math.PI * 2); c.tail = (c.tail + dt * 41.4 * 9.07 * w) % (Math.PI * 2);
      u.uRot.value.set(c.main, c.tail, (u.uRot.value.z + dt * 90 * clamp(c.power * 1.4, 0, 1)) % (Math.PI * 2), 0);
      u.uDoor.value.fromArray(c.doors); u.uBlur.value = smoothstep(0.42, 0.78, w);
      u.uCone.value.set(-0.0062 * (1 - w * w) + 0.0068 * w * c.load, c.tiltX, c.tiltZ, 0);
      const t = G.uTime.value, on = c.power > 0.02 ? 1 : 0; const n = G.uNight.value, bq = t % 1.05, bk = on * (Math.exp(-(((bq - 0.10) / 0.055) ** 2)) + 0.85 * Math.exp(-(((bq - 0.30) / 0.055) ** 2))), st = t % 1.4, sk = on * (st > 0.70 && st < 0.76 || st > 0.86 && st < 0.92 ? 1.7 : 0), fk = on * smoothstep(0.7, 0.95, w); beat = bk;
      u.uLamp.value.set(bk * 1.5, on * (0.55 + 0.45 * n), sk, fk * 1.5);
      // lo mismo que se ve, ilumina: baliza y estroboscópica sobre el entorno, faro sobre la nieve
      const near = root.position.distanceToSquared(cam) < 260 * 260 ? 1 : 0, A = (i: number, x: number, y: number, z: number, k: number) => { q3.set(x, y, z).applyMatrix4(root.matrixWorld); G.uPt.value[i].set(q3.x, q3.y, q3.z, k * near); };
      A(0, 0, 3.4, 5.6, bk * (0.35 + 1.0 * n) * (n > 0.3 ? 1.5 : 1.0)); G.uPtC.value[0].set(1, 0.05, 0.02); A(1, 0, 2.2, 7.4, sk * (0.3 + 0.8 * n)); G.uPtC.value[1].set(0.92, 0.97, 1.1);
      q3.set(-0.87, 0.47, -3.4).applyMatrix4(root.matrixWorld); G.uSp.value[0].set(q3.x, q3.y, q3.z, fk * near * (1.0 + 3.4 * n)); G.uSpD.value[0].set(0, -0.36, -1).transformDirection(root.matrixWorld);
      G.uAux.value = near && on ? 1 : 0; beam.visible = !!near && fk > 0.05 && root.position.distanceTo(cam) > 6; bu.uK.value = fk * (0.16 * n + (0.16 + 0.22 * n) * c.dust!);
      lamps.visible = !!on; disc.visible = u.uBlur.value > 0.01;
      // detalle por distancia con histéresis; el original completo solo de cerca y donde sobra potencia
      const D = root.position.distanceTo(cam), k = (e: number, lod: number) => D < e * (c.lod <= lod && c.lod >= 0 ? 1.08 : 1);
      const lod = d.full && k(d.near, 0) ? 0 : k(d.mid, 1) ? 1 : k(d.far, 2) ? 2 : 3;
      if (lod !== c.lod) { c.lod = lod; for (const n of ['frame', 'body', 'glass', 'interior'] as const) M[n].geometry.setDrawRange(...geos[n].ranges[lod]); M.interior.visible = lod < 3; }
      u.uFar.value = damp(u.uFar.value, lod === 3 ? 1 : 0, 6, dt);
    } };
  c.sync(0, new THREE.Vector3(1e4, 0, 0));
  return c;
}

/** Modelo anterior, hecho por código. Queda como reserva: `?heli=antiguo`, o si el nuevo no se puede leer. */
export function oldCraft(mat: THREE.Material): Craft {
  const g = helicopterGeometry(), root = new THREE.Group(), rotor = new THREE.Mesh(g.rotor, mat); rotor.position.set(0, g.hub, g.hubZ);
  const dm = shader({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uA: { value: 0 } },
    vertex: 'varying vec3 vL, vW; void main(){ vL = position; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragment: 'varying vec3 vL, vW; uniform float uA; void main(){ float r = length(vL.xz); float a = 0.5 + 0.5 * cos(atan(vL.x, vL.z) * 4.0 + uTime * 31.0); vec3 c = mix(vec3(0.05), vec3(0.55, 0.40, 0.06), step(4.55, r)); gl_FragColor = vec4(grade(applyFog(c, vW)), uA * (0.13 + 0.12 * a) * smoothstep(0.3, 0.9, r)); }' });
  const disc = new THREE.Mesh(g.disc, dm); disc.position.set(0, g.hub + 0.1, g.hubZ); disc.renderOrder = 62; root.add(new THREE.Mesh(g.body, mat), rotor, disc);
  const flat = () => new THREE.Mesh(g.body, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, color: 0 }));
  const c: Craft = { root, caster: flat(), silhouette: flat(), real: false, main: 0, tail: 0, rpm: 0, load: 0, tiltX: 0, tiltZ: 0, power: 0, doors: [0, 0, 0, 0],
    sync(dt) { rotor.rotation.y += dt * 38 * c.rpm; disc.visible = c.rpm > 0.35; dm.uniforms.uA.value = smoothstep(0.35, 0.9, c.rpm); rotor.visible = c.rpm < 0.85; } };
  return c;
}
