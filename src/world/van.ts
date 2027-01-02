/**
 * Ambulancia: carrocería Mercedes-Benz Sprinter de Webots (Cyberbotics, Apache 2.0) preparada con tools/ambulancia.mjs.
 * Ruedas, sala asistencial, puente de luces y rotulación son propios. Las puertas traseras giran sobre sus bisagras.
 */
import * as THREE from 'three';
import { MeshoptDecoder } from '../vendor/meshopt_decoder.js';
import { bytes } from '../core/assets';
import raw from '../assets/ambulancia.bin?url';
import { clamp01, damp } from '../core/math';
import { G, shader, SHADOWS } from '../shaders';
import { Builder, M } from './build';

/** medidas útiles en ejes propios (delante = -Z) */
export const VAN = { deck: 0.62, sill: 3.42, rear: 1.80, front: -2.45, track: 0.835, wheel: 0.405, /** cuánto baja la caja sobre las ruedas: negativo, va levantada */ sit: -0.06 };
/** eje de la camilla, centro de los asientos de los sanitarios y bisagras traseras */
export const VAN_AXIS = -0.17, SEATS = [1.0, 1.85] as const, DOOR = { x: 0.865, z: 3.18, swing: 1.95 };
export interface Dim { front: number; rear: number; R: number; track: number; sit: number; /** morro y cola */ z0: number; z1: number; hw: number; h: number; seat: [number, number, number]; wheel: [number, number, number]; /** aro */ rim: number }
export const VAN_DIM: Dim = { front: VAN.front, rear: VAN.rear, R: VAN.wheel, track: VAN.track, sit: VAN.sit, z0: -3.5, z1: 3.55, hw: 1.0, h: 2.75, seat: [-0.446, 0.42, -0.86], wheel: [-0.446, 1.50, -2.16], rim: 0.19 };
export type Style = 'ambulancia' | 'logistica' | 'personal';
export interface Van {
  root: THREE.Group; caster: THREE.Object3D;
  /** puertas traseras 0..1 (derecha, izquierda), dirección, giro de rueda, freno 0..1, luces azules, cruce y luz interior */
  doors: [number, number]; /** asientos abatibles bajados 0..1 */ seats: [number, number]; steer: number; roll: number; brake: number; blue: number; head: number; cab: number; /** intermitentes: −1 izquierda, 1 derecha, 2 los cuatro */ turn: number; /** recorrido de la suspensión en cada rueda: delantera derecha e izquierda, traseras */ travel: [number, number, number, number]; /** el que enciende las luces que alumbran el suelo (solo uno a la vez) */ lead: boolean; /** medidas para la física, el asiento y las manos */ dim: Dim; /** otra furgoneta igual con otra rotulación y otro interior */ make?(k: Style): Van;
  sync(dt: number, eye: THREE.Vector3): void;
}

const PARTS = /* glsl */ `
  uniform vec3 uMin, uSpan; uniform vec4 uDoor; varying vec3 vW, vN, vL, vLN, vC; varying vec2 vU; flat varying int vM;
  #ifdef PACKED
    attribute float aT;
  #else
    attribute vec4 aC;
  #endif
  void swing(inout vec3 p, inout vec3 n, float side, float o){ float a = side * o * 1.95, c = cos(a), s = sin(a); vec3 h = vec3(side * uDoor.z, 0.0, uDoor.w), q = p - h; p = vec3(c * q.x + s * q.z, q.y, c * q.z - s * q.x) + h; n = vec3(c * n.x + s * n.z, n.y, c * n.z - s * n.x); }
  void place(out vec3 p, out vec3 n){
    p = position * uSpan + uMin; n = normal; vL = p; vLN = n; vC = vec3(0.0); vU = uv;
    #ifdef PACKED
      int t = int(aT + 0.5), d = t / 16; vM = t - d * 16; if (d == 1) swing(p, n, 1.0, uDoor.x); if (d == 2) swing(p, n, -1.0, uDoor.y);
    #else
      vM = 16 + int(aC.a + 0.5); vC = aC.rgb;
    #endif
  }`;
const VERT = PARTS + 'void main(){ vec3 p, n; place(p, n); vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz; vN = mat3(modelMatrix) * n; gl_Position = projectionMatrix * viewMatrix * w; }';
const FRAG = SHADOWS + /* glsl */ `
  varying vec3 vW, vN, vL, vLN, vC; varying vec2 vU; flat varying int vM; uniform sampler2D tL; uniform vec4 uLight, uDoor; uniform vec2 uBlue; uniform vec3 uPaint;
  float blinkAt(float x){ float w = uLight.w; return (w > 1.5 || w * x > 0.01) ? 0.5 + 0.5 * sign(fract(uTime * 1.45) - 0.48) : 0.0; }
  vec3 envi(vec3 R, float r){
    vec3 sky = mix(vec3(0.66, 0.78, 0.95) * uDayK, uSkyCol * vec3(0.52, 0.60, 0.74), smoothstep(0.0, 0.75, R.y));
    float hz = 0.08 + (texture2D(uNoise, vec2(atan(R.x, R.z) * 0.33, 0.7)).r - 0.5) * 0.4, w = 0.03 + r * 0.75;
    return mix(vec3(0.60, 0.67, 0.80) * uDayK * 0.62, sky, smoothstep(hz - w, hz + w, R.y));
  }
  void main(){
    vec3 V = normalize(cameraPosition - vW), N = normalize(vN); bool in0 = dot(N, V) < 0.0; if (in0) N = -N; vec3 ln = normalize(vLN), R = reflect(-V, N);
    float fr = pow(1.0 - max(dot(N, V), 0.0), 5.0), sh = treeShadow(vW + N * 0.04, 0.0035), nl = max(dot(N, uSunDir), 0.0), open = max(uDoor.x, uDoor.y);
    #ifdef PANE
      float a = 0.42, f0 = 0.04 + 0.96 * fr, o = a + (1.0 - a) * f0, sp = pow(max(dot(R, uSunDir), 0.0), 900.0) * sh;
      gl_FragColor = vec4(grade(applyFog((vec3(0.02) * a + envi(R, 0.04) * f0) / o + uSunCol * sp * 3.0, vW)), clamp(o + sp, 0.0, 1.0)); return;
    #else
    vec3 alb = vec3(0.6), emi = vec3(0.0); float gl = 0.5, ro = 0.35, spec = 0.04; bool cabin = false;
    bool film = uPaint.r >= 0.0 && vM == 9 && abs(ln.x) > 0.6 && vL.z < 3.2 && !in0;
    if (vM == 0 || film) {
      alb = abs(uPaint); float s = step(0.0, vL.x);
      if (abs(ln.x) > 0.5 && vL.y > 0.40) { vec2 q = vec2(s > 0.5 ? (3.55 - vL.z) / 7.1 : (vL.z + 3.55) / 7.1, vL.y / 2.7); alb = pow(texture2D(tL, vec2(q.x, (q.y + (s > 0.5 ? 0.0 : 1.0)) * 0.380859)).rgb, vec3(2.2)); }
      else if (ln.z > 0.55 && vL.z > 2.6) alb = pow(texture2D(tL, vec2((vL.x + 1.0) * 0.5 * 0.1762, 0.761719 + vL.y / 2.7 * 0.238281)).rgb, vec3(2.2));
      else if (vL.z < -2.45 && ln.y > 0.25 && vL.y < 1.75) alb = pow(texture2D(tL, vec2(0.20 + clamp((0.62 - vL.x) / 1.24, 0.0, 1.0) * 0.30, 0.78 + clamp((-vL.z - 2.62) / 0.36, 0.0, 1.0) * 0.10)).rgb, vec3(2.2));
      ro = 0.16; spec = 0.05;
      // sal y nieve sucia en los bajos
      float dirt = smoothstep(1.05, 0.35, vL.y + (texture2D(uNoise, vL.zy * vec2(0.5, 0.9)).r - 0.5) * 0.7); alb = mix(alb, vec3(0.50, 0.50, 0.49), dirt * 0.42); ro = mix(ro, 0.7, dirt);
      if (in0) { alb = vec3(0.42, 0.43, 0.44); ro = 0.6; cabin = true; }
    }
    else if (vM == 1) { alb = vec3(0.030); ro = 0.55; if (vL.y < 0.7) alb = mix(alb, vec3(0.30), 0.35 * texture2D(uNoise, vL.zy * 0.8).r); cabin = vL.z > -2.4 && vL.z < -1.0 && abs(vL.x) < 0.86 && vL.y > 0.9; }
    else if (vM == 3) { alb = vec3(0.03); ro = 0.25; }
    else if (vM == 4) { alb = vec3(0.055, 0.06, 0.07); ro = 0.8; cabin = true; }
    else if (vM == 5) { alb = vec3(0.45); ro = 0.08; spec = 0.10; emi = vec3(1.0, 0.95, 0.86) * uLight.x * step(vL.z, 0.0) * 7.0 * smoothstep(0.13, 0.03, length(vec2(abs(vL.x) - 0.72, vL.y - 1.02))); }
    else if (vM == 6) { alb = vec3(0.55, 0.19, 0.01); ro = 0.15; emi = vec3(1.0, 0.36, 0.02) * blinkAt(vL.x) * 5.0; }
    else if (vM == 7) { alb = vec3(0.30, 0.010, 0.008); ro = 0.12; emi = vec3(1.0, 0.03, 0.02) * (0.35 * uLight.x + 2.2 * uLight.y); }
    else if (vM == 8) { alb = vec3(0.045); ro = 0.3; }
    else if (vM == 9) { alb = in0 ? vec3(0.20) : vec3(0.035, 0.040, 0.046); ro = 0.10; cabin = in0; }
    else {
      int m = vM - 16; alb = vC; cabin = vL.y > 0.6 && vL.y < 2.5;
      if (m == ${M.rubber}) { ro = 0.85; float r = length(vL.yz); alb *= 0.8 + 0.5 * texture2D(uNoise, vL.yz * 2.0).g; alb = mix(alb, vec3(0.72), 0.45 * smoothstep(0.55, 0.75, texture2D(uNoise, vL.yz * 3.1).r) * step(abs(vLN.x), 0.6)); cabin = false; }
      else if (m == ${M.metal}) { ro = 0.32; spec = 0.35; if (vL.y < 0.6 || abs(vL.x) > 0.93) cabin = false; }
      else if (m == ${M.light}) { emi = vC * uLight.z * 2.2; }
      else if (m == ${M.glass}) { ro = 0.10; cabin = false; if (vC.b > vC.r * 1.5) emi = vec3(0.10, 0.34, 1.0) * (vL.x > 0.0 ? uBlue.x : uBlue.y) * 9.0; else if (vC.g > vC.r * 0.75) emi = vec3(1.0, 0.95, 0.86) * uLight.x * 6.0 * step(vLN.z, -0.2); else if (vC.g < vC.r * 0.2) emi = vec3(1.0, 0.03, 0.02) * (0.35 * uLight.x + 2.2 * uLight.y); else emi = vec3(1.0, 0.36, 0.02) * (vL.y > 1.7 && vC.r > 0.9 ? uBlue.x * 2.2 : blinkAt(vL.x)) * 5.0; }
      else if (m == ${M.sign}) { vec4 t = texture2D(tL, vU); if (t.a < 0.5) discard; alb = pow(t.rgb, vec3(2.2)); ro = 0.25; cabin = false; }
      else if (m == ${M.sled}) { ro = 0.16; spec = 0.05; cabin = false; float dirt = smoothstep(1.0, 0.45, vL.y + (texture2D(uNoise, vL.zy * vec2(0.5, 0.9)).r - 0.5) * 0.6); alb = mix(alb, vec3(0.50, 0.50, 0.49), dirt * 0.38); ro = mix(ro, 0.7, dirt); if (in0) { alb = vec3(0.05); ro = 0.8; } }
      else if (m == ${M.gloss}) ro = 0.3; else ro = 0.75; if (abs(vL.x) > 0.95 || vL.z < -2.7) cabin = false;
    }
    vec3 c;
    if (cabin) {
      // dentro solo entra la claridad de las puertas y la luz del techo
      float back = exp(-max(3.3 - vL.z, 0.0) * 0.55) * open, cab = step(vL.z, 0.1);
      c = alb * (uSkyCol * (0.10 + 0.75 * back + 0.35 * cab) + uBounce * 0.25 * back + uLight.z * vec3(1.05, 1.02, 0.95) * (0.56 + 0.42 * max(N.y, 0.0)) * (1.0 - cab)) + envi(R, ro) * 0.05 * (back + 0.2);
    } else {
      float a2 = ro * ro; a2 *= a2; float nh = max(dot(N, normalize(V + uSunDir)), 0.0), q = nh * nh * (a2 - 1.0) + 1.0, D = a2 / (3.1416 * q * q), ao = 0.60 + 0.40 * smoothstep(-0.75, 0.15, N.y + 0.2 + (vL.y - 0.5) * 0.3);
      c = uSunCol * nl * sh * (alb + min(D * spec * 1.6, 9.0)) + alb * (mix(uBounce * 0.98, uSkyCol * 0.80, N.y * 0.5 + 0.5) + lamps(vW, N)) * ao + envi(R, ro) * (spec + (1.0 - spec) * fr * (1.0 - ro)) * ao;
    }
    gl_FragColor = vec4(grade(applyFog(c + emi, vW)), 1.0);
    #endif
  }`;

/** Rotulación propia de ALPINE para cada furgoneta. Sin emblemas de ningún servicio real. */
function livery(size: number, style: Style) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d')!, k = size / 2048; g.scale(k, k); const A = style === 'ambulancia', L = style === 'logistica';
  const BASE = A ? '#f1f0ec' : L ? '#3c4147' : '#e9e9e6', INK = L ? '#f1f0ec' : '#1c2126', RED = '#b3150f'; g.fillStyle = BASE; g.fillRect(0, 0, 2048, 2048); const F = '"Barlow Condensed", "Helvetica Neue", Arial, sans-serif', px = 288.4;
  const star = (x: number, y: number, r: number) => { g.save(); g.translate(x, y); g.fillStyle = '#fff'; for (let i = 0; i < 3; i++) { g.rotate(Math.PI / 3); g.fillRect(-r * 0.30, -r * 1.06, r * 0.60, r * 2.12); } g.fillStyle = '#1b3f8f'; for (let i = 0; i < 3; i++) { g.rotate(Math.PI / 3); g.fillRect(-r * 0.23, -r * 0.98, r * 0.46, r * 1.96); } g.restore(); };
  // cumbre de la marca: dos picos y la línea de nieve
  const peak = (x: number, y: number, w: number, ink: string) => { g.save(); g.translate(x, y); g.fillStyle = ink; g.beginPath(); g.moveTo(-w / 2, w * 0.28); g.lineTo(-w * 0.12, -w * 0.30); g.lineTo(w * 0.05, -w * 0.06); g.lineTo(w * 0.17, -w * 0.20); g.lineTo(w / 2, w * 0.28); g.closePath(); g.fill(); g.fillStyle = BASE; g.beginPath(); g.moveTo(-w * 0.12, -w * 0.30); g.lineTo(-w * 0.235, -w * 0.125); g.lineTo(-w * 0.15, -w * 0.165); g.lineTo(-w * 0.10, -w * 0.10); g.lineTo(-w * 0.04, -w * 0.17); g.lineTo(-w * 0.03, -w * 0.172); g.closePath(); g.fill(); g.restore(); };
  for (const s of [0, 1]) { // 0: costado derecho (el morro a la derecha) · 1: izquierdo
    const Y = (y: number) => s * 780 + y * px, X = (z: number) => (s ? z + 3.55 : 3.55 - z) * px, e = s ? -1 : 1; g.save(); g.beginPath(); g.rect(0, s * 780, 2048, 780); g.clip();
    // la textura va con la V hacia arriba: se dibuja cabeza abajo y se da la vuelta al texto
    const put = (f: () => void, x: number, y: number) => { g.save(); g.translate(x, y); g.scale(1, -1); f(); g.restore(); }, word = (t: string, z: number, y: number, px2: number, col: string, w = 700, sp = 0) => put(() => { g.fillStyle = col; g.font = `${w} ${px2}px ${F}`; (g as unknown as { letterSpacing: string }).letterSpacing = `${sp}px`; g.fillText(t, 0, 0); }, X(z), Y(y)); g.textAlign = 'center'; g.textBaseline = 'middle';
    // bajos oscuros y cordillera que sube hacia la trasera
    g.fillStyle = L ? '#24282c' : '#2a2f35'; g.fillRect(0, Y(0), 2048, 0.72 * px); g.beginPath(); g.moveTo(X(-3.55), Y(0.70)); for (const [z, y] of [[-1.2, 0.74], [0.2, 0.86], [0.9, 0.80], [1.7, 1.02], [2.15, 0.94], [2.8, 1.20], [3.55, 1.02]]) g.lineTo(X(z), Y(y)); g.lineTo(X(3.55), Y(0.60)); g.lineTo(X(-3.55), Y(0.60)); g.closePath(); g.fill();
    if (A) { g.fillStyle = RED; g.fillRect(0, Y(1.20), 2048, 0.20 * px); g.fillStyle = '#d9e021'; for (let x = -60; x < 2048; x += 168) { g.beginPath(); g.moveTo(x, Y(1.20)); g.lineTo(x + 84, Y(1.20)); g.lineTo(x + 84 + e * 42, Y(1.40)); g.lineTo(x + e * 42, Y(1.40)); g.closePath(); g.fill(); } word('AMBULANCIA', 1.25, 1.73, 112, RED, 700, 4); word('4×4', 2.98, 1.72, 74, INK, 700); star(X(-1.35), Y(0.98), 50); word('112', -0.55, 1.02, 92, RED, 700); word('ALPINE  ·  RESCATE DE MONTAÑA', 1.25, 1.49, 42, INK, 600, 3); put(() => peak(0, 0, 150, INK), X(1.25 - 1.52), Y(1.68)); }
    else { g.fillStyle = RED; g.fillRect(0, Y(1.24), 2048, 0.045 * px); put(() => peak(0, 0, L ? 300 : 150, INK), X(L ? 0.05 : 0.02), Y(L ? 1.70 : 1.03)); if (L) { word('ALPINE', 1.85, 1.84, 170, INK, 700, 14); word('LOGÍSTICA DE MONTAÑA', 1.85, 1.49, 50, INK, 500, 4); } else { word('ALPINE', 0.92, 1.04, 96, INK, 700, 12); } }
    g.restore();
  }
  { const o = 1560, h = 488, W = 361, Y = (y: number) => o + (y / 2.7) * h; g.save(); g.beginPath(); g.rect(0, o, W, h); g.clip(); g.fillStyle = BASE; g.fillRect(0, o, W, h); if (A) for (let i = -4; i < 9; i++) for (const s of [-1, 1]) { g.fillStyle = i % 2 ? RED : '#d9e021'; g.beginPath(); const a = Y(0.55) + i * 26, x0 = W / 2, x1 = s < 0 ? 0 : W; g.moveTo(x0, a + 60); g.lineTo(x1, a); g.lineTo(x1, a + 26); g.lineTo(x0, a + 86); g.closePath(); g.save(); g.clip(); g.fillRect(0, Y(0.55), W, Y(1.12) - Y(0.55)); g.restore(); } else { g.fillStyle = RED; g.fillRect(0, Y(1.24), W, 8); }
    g.textAlign = 'center'; g.textBaseline = 'middle'; const t = (s: string, y: number, q: number, col: string) => { g.save(); g.translate(W / 2, Y(y)); g.scale(1, -1); g.fillStyle = col; g.font = `700 ${q}px ${F}`; g.fillText(s, 0, 0); g.restore(); }; if (A) t('AMBULANCIA', 2.13, 48, RED); else t('ALPINE', 2.13, 46, INK); g.restore(); }
  // capó: en la ambulancia, escrito al revés para leerse en un retrovisor
  g.save(); g.translate(0.20 * 2048 + 307, 0.78 * 2048 + 102); g.scale(A ? -1 : 1, -1); g.fillStyle = A ? RED : INK; g.font = `700 ${A ? 60 : 64}px ${F}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(A ? 'AMBULANCIA' : 'ALPINE', 0, 0); g.restore();
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.anisotropy = 8; t.colorSpace = THREE.NoColorSpace; return t;
}
const PAINT: Record<Style, [number, number, number]> = { ambulancia: [0.87, 0.865, 0.83], logistica: [0.045, 0.053, 0.063], personal: [-0.81, -0.81, -0.79] };

/** Preparación 4x4: bajos con ejes y ballestas, aletines, defensa, estribos, faros auxiliares y pilotos altos. */
function offroad(style: Style) {
  const b = new Builder(), wy = VAN.wheel + VAN.sit, R = VAN.wheel + 0.075, D = 0x191b1e, ST = 0x5d6369;
  for (const z of [VAN.front, VAN.rear]) { for (const s of [-1, 1]) { // aletín: arco de goma con labio y paso de rueda oscuro
    const n = 16, P = (k: number, r: number, x: number): [number, number, number] => { const a = -0.12 + (k / n) * (Math.PI + 0.24); return [x, wy + Math.sin(a) * r + 0.03, z - Math.cos(a) * r]; };
    for (let k = 0; k < n; k++) { const x0 = s * 0.955, x1 = s * 1.035, q = (a: [number, number, number], c: [number, number, number], d: [number, number, number], e: [number, number, number]) => { if (s > 0) b.quad(a, c, d, e, M.rubber, D); else b.quad(e, d, c, a, M.rubber, D); };
      q(P(k, R + 0.055, x0), P(k, R + 0.045, x1), P(k + 1, R + 0.045, x1), P(k + 1, R + 0.055, x0)); q(P(k, R + 0.045, x1), P(k, R, x1 - s * 0.01), P(k + 1, R, x1 - s * 0.01), P(k + 1, R + 0.045, x1)); q(P(k, R, x1 - s * 0.01), P(k, R + 0.01, s * 0.60), P(k + 1, R + 0.01, s * 0.60), P(k + 1, R, x1 - s * 0.01)); }
    b.box(Math.min(s * 0.70, s * 0.99), 0.14 + VAN.sit, z + R + 0.02, Math.max(s * 0.70, s * 0.99), 0.46, z + R + 0.035, M.rubber, D); // faldilla
    // ballesta o muelle con amortiguador
    if (z > 0) for (let i = 0; i < 3; i++) b.pipe([[s * 0.56, wy + 0.16 - i * 0.022, z - 0.62 + i * 0.16], [s * 0.56, wy + 0.05 - i * 0.022, z], [s * 0.56, wy + 0.16 - i * 0.022, z + 0.62 - i * 0.16]], 0.013, M.metal, 0x3a3e42, 5); else for (let i = 0; i < 5; i++) b.pipe([0, 1, 2, 3, 4, 5, 6].map((j) => { const a = (j / 6) * 6.283; return [s * 0.52 + Math.cos(a) * 0.055, wy + 0.02 + i * 0.05 + j * 0.008, z + Math.sin(a) * 0.055] as [number, number, number]; }), 0.011, M.metal, 0xa8160e, 5);
    b.tube([s * 0.62, wy - 0.02, z + 0.14], [s * 0.60, wy + 0.34, z + 0.18], 0.028, M.gloss, 0xc9a21a, 9); }
    b.tube([-0.74, wy, z], [0.74, wy, z], 0.05, M.metal, 0x34383c, 10); b.loft([[-0.17, 0.05], [-0.12, 0.12], [0, 0.15], [0.12, 0.11], [0.19, 0.045]].map(([q, r]) => ({ z: z + q, x: z > 0 ? 0 : 0.2, y: wy, w: r, u: r, d: r })), M.metal, 0x3a3e42, 14); }
  for (const s of [-1, 1]) { b.box(Math.min(s * 0.42, s * 0.50), 0.27, -3.0, Math.max(s * 0.42, s * 0.50), 0.39, 3.3, M.metal, 0x24272a); // largueros y estribo tubular
    b.pipe([[s * 0.90, 0.36, -1.82], [s * 1.00, 0.24, -1.74], [s * 1.00, 0.24, 1.12], [s * 0.90, 0.36, 1.20]], 0.032, M.metal, D, 9); for (let i = 0; i < 9; i++) b.box(Math.min(s * 0.93, s * 1.02), 0.262, -1.5 + i * 0.29, Math.max(s * 0.93, s * 1.02), 0.272, -1.38 + i * 0.29, M.metal, ST); for (const z of [-1.5, -0.2, 1.0]) b.tube([s * 0.5, 0.33, z], [s * 1.0, 0.24, z], 0.018, M.metal, D, 6);
    // pilotos: intermitente lateral, antiniebla y catadióptrico
    b.rbox(Math.min(s * 0.985, s * 1.0), 1.10, -2.02, Math.max(s * 0.985, s * 1.0), 1.14, -1.90, 0.006, M.glass, 0xd0620c); b.rbox(s * 0.84 - 0.06, 0.48, 3.60, s * 0.84 + 0.06, 0.545, 3.63, 0.01, M.glass, 0xa01208); b.rbox(s * 0.66 - 0.05, 0.48, 3.60, s * 0.66 + 0.05, 0.545, 3.63, 0.01, M.glass, 0xd0620c); }
  b.tube([0, 0.33, -2.3], [0.1, 0.33, -0.9], 0.035, M.metal, ST, 8); b.tube([0.1, 0.33, -0.5], [0, 0.33, 1.7], 0.035, M.metal, ST, 8); b.rbox(-0.22, 0.20, -0.95, 0.26, 0.42, -0.45, 0.04, M.metal, 0x3a3e42); b.rbox(-0.9, 0.20, 0.0, -0.52, 0.44, 0.9, 0.04, M.rubber, 0x1f2225); b.pipe([[0.34, 0.27, -1.2], [0.36, 0.27, 2.4], [0.36, 0.25, 3.5]], 0.032, M.metal, 0x6d6a64, 8);
  // cubrecárter y defensa con barra alta y dos faros redondos
  b.quad([-0.62, 0.22, -2.9], [0.62, 0.22, -2.9], [0.62, 0.40, -3.22], [-0.62, 0.40, -3.22], M.metal, 0x7d8388); b.quad([-0.62, 0.40, -3.22], [0.62, 0.40, -3.22], [0.62, 0.22, -2.9], [-0.62, 0.22, -2.9], M.metal, 0x7d8388);
  b.pipe([[-0.78, 0.52, -3.240], [-0.60, 0.52, -3.460], [0.60, 0.52, -3.460], [0.78, 0.52, -3.240]], 0.036, M.metal, D, 9); b.pipe([[-0.44, 0.44, -3.420], [-0.44, 0.86, -3.480], [-0.38, 0.93, -3.480], [0.38, 0.93, -3.480], [0.44, 0.86, -3.480], [0.44, 0.44, -3.420]], 0.030, M.metal, D, 9); b.tube([0, 0.52, -3.460], [0, 0.93, -3.480], 0.018, M.metal, D, 7);
  for (const s of [-1, 1]) { b.tube([s * 0.24, 1.03, -3.400], [s * 0.24, 1.03, -3.500], 0.085, M.rubber, D, 18, 0.092); b.tube([s * 0.24, 1.03, -3.500], [s * 0.24, 1.03, -3.506], 0.078, M.glass, 0xe8e6da, 18); b.tube([s * 0.24, 0.93, -3.460], [s * 0.24, 0.96, -3.460], 0.015, M.metal, D, 6); }
  // toma de aire elevada en el montante derecho
  b.pipe([[0.985, 1.16, -1.98], [1.02, 1.30, -1.90], [0.985, 1.80, -1.50], [0.955, 2.28, -1.16]], 0.034, M.rubber, D, 9); b.rbox(0.905, 2.24, -1.24, 1.005, 2.40, -1.10, 0.02, M.rubber, D);
  if (style !== 'ambulancia') { for (const s of [-1, 1]) b.tube([s * 0.72, 2.64, -0.6], [s * 0.72, 2.64, 2.9], 0.02, M.metal, D, 7); for (let i = 0; i < 6; i++) b.box(-0.74, 2.625, -0.5 + i * 0.64, 0.74, 2.65, -0.44 + i * 0.64, M.metal, ST); if (style === 'logistica') { b.rbox(-0.5, 2.65, 0.2, 0.5, 2.92, 1.5, 0.05, M.gloss, 0x24282c); b.rbox(-0.66, 2.60, -0.98, 0.66, 2.70, -0.78, 0.03, M.glass, 0xff8c10); } else b.rbox(-0.46, 2.66, -1.02, 0.46, 2.78, -0.84, 0.03, M.sled, 0xdedede); }
  return b.geometry();
}
/** Caja de la furgoneta de reparto: baldas a los dos lados, cajas sujetas y carretilla. */
function cargo() {
  const b = new Builder(), y0 = VAN.deck; b.box(-0.88, y0 - 0.04, 0.10, 0.88, y0, 3.36, M.planks, 0x6b6357); b.box(-0.90, y0, 0.06, 0.90, 2.42, 0.12, M.paint, 0x8f9598); for (const s of [-1, 1]) { b.box(Math.min(s * 0.87, s * 0.885), y0, 0.12, Math.max(s * 0.87, s * 0.885), 1.95, 3.12, M.paint, 0xa9adab); for (const y of [0.98, 1.42, 1.86]) { b.box(Math.min(s * 0.46, s * 0.87), y, 0.14, Math.max(s * 0.46, s * 0.87), y + 0.02, 2.9, M.metal, 0x8d9297); for (let i = 0; i < 6; i++) { const h = 0.16 + ((i * 7 + y * 10) % 5) * 0.035, z = 0.2 + i * 0.44; b.rbox(Math.min(s * 0.50, s * 0.84), y + 0.02, z, Math.max(s * 0.50, s * 0.84), y + 0.02 + h, z + 0.34, 0.012, M.paint, [0x9a7b52, 0x8a6c45, 0x3b5f74, 0xa8894f, 0xd8d6cc][(i + Math.round(y * 3)) % 5]); } } }
  for (const [x, z, h, c] of [[-0.5, 0.4, 0.34, 0x9a7b52], [0.1, 0.35, 0.3, 0x8a6c45], [-0.45, 1.2, 0.28, 0x3b5f74], [0.3, 1.0, 0.34, 0xa8894f]] as const) b.rbox(x - 0.02, y0, z, x + 0.5, y0 + h, z + 0.6, 0.015, M.paint, c); b.pipe([[-0.1, y0 + 0.1, 2.5], [-0.1, y0 + 1.1, 2.3], [0.3, y0 + 1.1, 2.3], [0.3, y0 + 0.1, 2.5]], 0.018, M.metal, 0xa8160e, 7); b.box(-0.1, y0 + 0.06, 2.45, 0.3, y0 + 0.08, 2.75, M.metal, 0x8d9297); for (const x of [-0.42, 0.42]) b.box(x - 0.07, 2.39, 0.5, x + 0.07, 2.415, 3.0, M.light, 0xffffff); b.box(-0.80, 0.44, 3.38, 0.80, 0.50, 3.62, M.metal, 0x3a3e42);
  return b.geometry();
}

const Z0 = SEATS[0];
/** Sala asistencial, asientos y puente de luces. */
function inside() {
  const b = new Builder(), W = 0xb9bcbb, y0 = VAN.deck, y1 = 2.42, C = VAN_AXIS, STEEL = 0x9aa0a6;
  b.box(-0.88, y0 - 0.04, 0.10, 0.88, y0, 3.36, M.paint, 0x4a4f54); b.box(-0.84, y0, 3.28, 0.84, y0 + 0.006, 3.36, M.paint, 0xc9a21a); // suelo antideslizante y canto amarillo
  b.box(-0.90, y0, 0.06, 0.90, y1, 0.12, M.paint, W); b.box(0.02, 1.45, 0.12, 0.46, 1.95, 0.135, M.paint, 0x20262c); b.box(0, 1.43, 0.118, 0.48, 1.45, 0.14, M.metal, STEEL); b.box(0, 1.95, 0.118, 0.48, 1.97, 0.14, M.metal, STEEL);
  b.quad([-0.82, y1, 0.10], [0.82, y1, 0.10], [0.82, y1, 3.30], [-0.82, y1, 3.30], M.paint, 0xc6c8c6); for (const x of [-0.42, 0.42]) b.box(x - 0.07, y1 - 0.03, 0.5, x + 0.07, y1 - 0.005, 3.0, M.light, 0xffffff);
  // guía de la camilla: bancada baja, dos carriles, topes y anclaje con palanca
  b.rbox(C - 0.29, y0, 0.22, C + 0.29, y0 + 0.022, 2.74, 0.01, M.paint, 0x30353a); for (const s of [-1, 1]) { b.box(C + s * 0.245 - 0.012, y0 + 0.02, 0.22, C + s * 0.245 + 0.012, y0 + 0.055, 2.74, M.metal, STEEL); b.box(C + s * 0.20 - 0.05, y0 + 0.02, 0.20, C + s * 0.20 + 0.05, y0 + 0.16, 0.235, M.rubber, 0x17191b); }
  b.rbox(C + 0.24, y0, Z0 - 0.17, C + 0.33, y0 + 0.17, Z0 + 0.05, 0.015, M.paint, 0x3b4147); b.tube([C + 0.31, y0 + 0.16, Z0 - 0.06], [C + 0.33, y0 + 0.27, Z0 - 0.06], 0.012, M.metal, STEEL, 7); b.tube([C + 0.33, y0 + 0.25, Z0 - 0.06], [C + 0.335, y0 + 0.30, Z0 - 0.06], 0.02, M.gloss, 0xb01a12, 8);
  // izquierda: armarios con cajones, vitrinas con material, monitor, aspirador y mochila
  b.box(-0.88, y0, 0.14, -0.50, 1.36, 2.55, M.paint, 0xa9aeb0); b.box(-0.84, 1.56, 0.14, -0.58, 2.30, 2.75, M.paint, 0xb4b8b9); b.box(-0.895, 1.36, 0.14, -0.88, 1.56, 2.75, M.paint, 0x7d8488); b.rbox(-0.89, 1.355, 0.14, -0.49, 1.375, 2.56, 0.008, M.gloss, 0xd4d6d4);
  for (let i = 0; i < 4; i++) { const z = 0.18 + i * 0.59; b.box(-0.503, y0 + 0.03, z, -0.488, y0 + 0.36, z + 0.55, M.paint, 0x8f9598); b.box(-0.503, y0 + 0.39, z, -0.488, 1.33, z + 0.55, M.paint, 0x8f9598); b.box(-0.488, 1.10, z + 0.18, -0.475, 1.12, z + 0.37, M.metal, 0xb9bec4); b.box(-0.488, 0.88, z + 0.18, -0.475, 0.90, z + 0.37, M.metal, 0xb9bec4);
    // vitrina: marco, balda y cajas a la vista
    b.box(-0.582, 1.60, z, -0.576, 2.26, z + 0.55, M.gloss, 0x2c343a); for (const y of [1.61, 1.94]) { const n = 4; for (let q = 0; q < n; q++) { const e = (i * 7 + q * 5 + (y > 1.8 ? 3 : 0)) % 7, h = [0.09, 0.15, 0.07, 0.12, 0.10, 0.17, 0.08][e], a = z + 0.03 + q * 0.127, col = [0xd8dad6, 0xcfd6da, 0x8fa9ba, 0xd8dad6, 0xc2c8c6, 0x9fb3a4, 0xb9683f][e]; if (e === 1 || e === 5) for (const o of [0.028, 0.082]) { b.tube([-0.572, y, a + o], [-0.572, y + h - 0.03, a + o], 0.022, M.gloss, col, 8); b.tube([-0.572, y + h - 0.03, a + o], [-0.572, y + h, a + o], 0.012, M.gloss, 0x3b4147, 8); } else { b.box(-0.576, y, a, -0.566, y + h, a + 0.112, M.paint, col); b.box(-0.566, y + h * 0.3, a + 0.02, -0.565, y + h * 0.62, a + 0.092, M.paint, e === 6 ? 0xe6e6e0 : 0x5b7f98); } } b.box(-0.576, y - 0.012, z, -0.562, y, z + 0.55, M.metal, STEEL); } b.tube([-0.565, 1.86, z + 0.50], [-0.565, 2.0, z + 0.50], 0.008, M.metal, 0xc6cbd0, 6); }
  // monitor desfibrilador con su traza, sobre peana
  b.rbox(-0.82, 1.375, 0.66, -0.55, 1.65, 1.04, 0.02, M.gloss, 0x23282e); b.box(-0.551, 1.44, 0.72, -0.546, 1.61, 0.92, M.paint, 0x07100d); for (const [y, c] of [[1.565, 0x3fd68a], [1.515, 0x54b7e0], [1.465, 0xd9c545]] as const) { const pts: [number, number, number][] = []; for (let n = 0; n < 3; n++) { const o = 0.727 + n * 0.062; for (const [dz, dy] of [[0, 0], [0.018, 0], [0.023, 0.005], [0.028, 0], [0.032, -0.006], [0.036, 0.030], [0.040, -0.010], [0.044, 0], [0.054, 0.008]]) pts.push([-0.545, y + dy * (c === 0x3fd68a ? 1 : 0.55), o + dz]); } b.pipe(pts, 0.0016, M.light, c, 4); } for (let i = 0; i < 4; i++) b.tube([-0.552, 1.46 + i * 0.043, 0.975], [-0.542, 1.46 + i * 0.043, 0.975], 0.012, M.gloss, i ? 0x9aa1a7 : 0xc02418, 8); b.pipe([[-0.76, 1.65, 0.72], [-0.76, 1.70, 0.74], [-0.76, 1.70, 0.96], [-0.76, 1.65, 0.98]], 0.012, M.rubber, 0x15171a, 6);
  b.rbox(-0.84, 1.37, 1.5, -0.54, 1.60, 1.95, 0.04, M.fabric, 0xb01a12); b.box(-0.545, 1.46, 1.66, -0.536, 1.51, 1.79, M.paint, 0xe6e6e0); b.box(-0.545, 1.42, 1.70, -0.535, 1.55, 1.75, M.paint, 0xe6e6e0);
  b.rbox(-0.80, 1.37, 2.12, -0.56, 1.50, 2.42, 0.02, M.gloss, 0xc9cdcb); b.tube([-0.68, 1.50, 2.20], [-0.68, 1.62, 2.20], 0.055, M.gloss, 0xaeb9bd, 12); b.tube([-0.68, 1.62, 2.20], [-0.68, 1.64, 2.20], 0.06, M.gloss, 0x2f5f86, 12);
  // oxígeno detrás de los armarios, con manorreductor y tubo hasta la cabecera
  for (const x of [-0.76, -0.60]) { b.tube([x, y0 + 0.04, 2.70], [x, 1.30, 2.70], 0.07, M.gloss, 0xd9dbd8, 14); b.tube([x, 1.22, 2.70], [x, 1.33, 2.70], 0.05, M.gloss, 0xe4e6e2, 12, 0.03); b.tube([x, 1.33, 2.70], [x, 1.41, 2.70], 0.022, M.metal, STEEL, 8); b.tube([x + 0.02, 1.38, 2.70], [x + 0.07, 1.38, 2.70], 0.028, M.metal, 0xc6cbd0, 10); } for (const y of [0.86, 1.14]) b.box(-0.86, y, 2.62, -0.51, y + 0.03, 2.785, M.rubber, 0x202326);
  // pared derecha: panel, paso de rueda, respaldos con reposacabezas y cinturón, tomas y extintor
  b.box(0.865, y0, 0.12, 0.885, 1.90, 3.12, M.paint, 0xc2c5c3); b.quad([0.865, 1.90, 0.12], [0.865, 1.90, 3.12], [0.805, y1, 3.12], [0.805, y1, 0.12], M.paint, 0xc2c5c3); b.quad([-0.865, 1.90, 3.12], [-0.865, 1.90, 0.12], [-0.805, y1, 0.12], [-0.805, y1, 3.12], M.paint, 0xc2c5c3); b.box(0.858, 1.30, 0.12, 0.868, 1.36, 3.12, M.paint, 0x8f9598); b.rbox(0.74, y0, 1.42 - 0.02, 0.87, y0 + 0.30, 1.44, 0.01, M.paint, 0x7d8488);
  for (const z of SEATS) { b.rbox(0.785, 1.10, z - 0.23, 0.865, 1.66, z + 0.23, 0.035, M.fabric, 0x30363d); b.rbox(0.795, 1.68, z - 0.14, 0.86, 1.86, z + 0.14, 0.03, M.fabric, 0x262b31); b.box(0.779, 1.16, z - 0.05, 0.787, 1.60, z + 0.05, M.fabric, 0x3f464e); b.box(0.84, y0 + 0.30, z - 0.21, 0.866, 1.08, z + 0.21, M.metal, 0x6f767c); for (const s of [-1, 1]) b.tube([0.80, 1.62, z + s * 0.12], [0.775, 1.12, z + s * 0.16], 0.012, M.fabric, 0x14171a, 5); b.tube([0.83, 1.98, z + 0.1], [0.83, 1.98, z + 0.14], 0.03, M.gloss, 0x15181c, 10); }
  b.box(0.855, 1.42, 1.36, 0.868, 1.62, 1.50, M.gloss, 0xe2e4e0); for (const y of [1.47, 1.56]) b.tube([0.858, y, 1.43], [0.835, y, 1.43], 0.018, M.metal, 0xc6cbd0, 10);
  b.tube([0.79, y0 + 0.03, 2.52], [0.79, y0 + 0.40, 2.52], 0.055, M.gloss, 0xb3150f, 12); b.tube([0.79, y0 + 0.40, 2.52], [0.79, y0 + 0.47, 2.52], 0.025, M.rubber, 0x14171a, 8); b.box(0.73, y0 + 0.20, 2.45, 0.866, y0 + 0.23, 2.59, M.metal, STEEL);
  for (let i = 0; i < 3; i++) { b.box(0.80, 1.52 + i * 0.13, 2.36, 0.866, 1.63 + i * 0.13, 2.60, M.paint, [0x5d86a6, 0xd8dad6, 0x6f9a78][i]); b.box(0.797, 1.56 + i * 0.13, 2.44, 0.80, 1.59 + i * 0.13, 2.52, M.paint, 0x23282e); }
  // asideros de entrada, barra del techo y gotero
  b.pipe([[0.865, 1.24, 3.20], [0.82, 1.27, 3.26], [0.82, 1.68, 3.26], [0.865, 1.71, 3.20]], 0.014, M.metal, 0xc9a21a, 7);
  b.pipe([[0.20, y1 - 0.02, 0.5], [0.20, y1 - 0.10, 0.5], [0.20, y1 - 0.10, 3.0], [0.20, y1 - 0.02, 3.0]], 0.014, M.metal, 0xc9a21a, 6);
  b.pipe([[C - 0.16, y1, 1.02], [C - 0.16, 2.24, 1.02], [C - 0.12, 2.22, 1.02]], 0.007, M.metal, STEEL, 6); b.rbox(C - 0.18, 1.98, 0.96, C - 0.14, 2.22, 1.08, 0.015, M.gloss, 0xc7d3d6); b.pipe([[C - 0.16, 1.98, 1.02], [C - 0.16, 1.80, 1.02], [C - 0.20, 1.52, 1.0], [C - 0.27, 1.30, 0.98]], 0.004, M.gloss, 0xd5dde0, 5);
  b.box(-0.80, 0.44, 3.38, 0.80, 0.50, 3.62, M.metal, 0x3a3e42); for (let i = 0; i < 5; i++) b.box(-0.78, 0.50, 3.41 + i * 0.042, 0.78, 0.504, 3.42 + i * 0.042, M.metal, 0x6d7378); // estribo trasero
  // puente de luces y módulos laterales
  b.rbox(-0.74, 2.585, -1.05, 0.74, 2.635, -0.62, 0.03, M.gloss, 0x202429); for (const s of [-1, 1]) { b.rbox(Math.min(s * 0.28, s * 0.72), 2.62, -1.02, Math.max(s * 0.28, s * 0.72), 2.735, -0.65, 0.035, M.glass, 0x123b9a); b.rbox(s * 0.80 - 0.09, 2.60, 3.02, s * 0.80 + 0.09, 2.70, 3.26, 0.03, M.glass, 0x123b9a); } b.rbox(-0.26, 2.62, -1.02, 0.26, 2.72, -0.65, 0.035, M.gloss, 0xd7d9d8);
  return b.geometry();
}
/** asiento abatible: bisagra en la pared, se levanta solo al ponerse de pie */
function cushion(z: number) { const b = new Builder(); b.rbox(0.49, 1.01, z - 0.22, 0.86, 1.08, z + 0.22, 0.03, M.fabric, 0x30363d); b.rbox(0.50, 0.993, z - 0.20, 0.85, 1.015, z + 0.20, 0.008, M.paint, 0x3b4147); return b.geometry(); }
function wheel() {
  const b = new Builder(), R = VAN.wheel, seg = 28, ring = (pts: [number, number][], mat: number, col: number) => { for (let i = 0; i < seg; i++) { const a = i / seg * 6.28319, c = (i + 1) / seg * 6.28319, P = (q: [number, number], t: number): [number, number, number] => [q[0], Math.sin(t) * q[1], Math.cos(t) * q[1]]; for (let k = 0; k < pts.length - 1; k++) b.quad(P(pts[k], a), P(pts[k], c), P(pts[k + 1], c), P(pts[k + 1], a), mat, col); } };
  // perfil de fuera (+x) a dentro
  ring([[-0.11, 0.25], [-0.118, R - 0.05], [-0.09, R - 0.008], [-0.03, R], [0.03, R], [0.09, R - 0.008], [0.118, R - 0.05], [0.112, 0.235]], M.rubber, 0x1c1e20); ring([[0.112, 0.235], [0.075, 0.222], [0.05, 0.20], [0.062, 0.12], [0.075, 0.10], [0.075, 0.0]], M.metal, 0x8d9297);
  for (let i = 0; i < 10; i++) { const a = i / 10 * 6.28319; b.tube([0.050, Math.sin(a) * 0.168, Math.cos(a) * 0.168], [0.062, Math.sin(a) * 0.168, Math.cos(a) * 0.168], 0.024, M.rubber, 0x0b0c0d, 10); } for (let i = 0; i < 5; i++) { const a = i / 5 * 6.28319; b.tube([0.07, Math.sin(a) * 0.062, Math.cos(a) * 0.062], [0.088, Math.sin(a) * 0.062, Math.cos(a) * 0.062], 0.011, M.metal, 0x5b6066, 6); }
  for (let i = 0; i < 36; i++) { const a = i / 36 * 6.28319, c = (i + 0.62) / 36 * 6.28319, r = R + 0.011, P = (x: number, t: number, q: number): [number, number, number] => [x, Math.sin(t) * q, Math.cos(t) * q], e = i % 2 ? 0.012 : -0.012; for (const [x0, x1] of [[-0.112, -0.045], [-0.030 + e, 0.030 + e], [0.045, 0.112]]) { const q0 = Math.abs(x0) > 0.1 ? R - 0.018 : r, q1 = Math.abs(x1) > 0.1 ? R - 0.018 : r; b.quad(P(x0, a, q0), P(x0, c, q0), P(x1, c, q1), P(x1, a, q1), M.rubber, 0x232629); b.quad(P(x0, c, q0), P(x0, c, R - 0.03), P(x1, c, R - 0.03), P(x1, c, q1), M.rubber, 0x101214); b.quad(P(x0, a, R - 0.03), P(x0, a, q0), P(x1, a, q1), P(x1, a, R - 0.03), M.rubber, 0x101214); } }
  return b.geometry();
}

/** material de todos los vehículos de carretera */
export const mk = (uniforms: Record<string, THREE.IUniform>, defines: Record<string, number>, o = {}) => shader({ side: THREE.DoubleSide, uniforms, defines, vertex: VERT, fragment: FRAG, ...o });
export async function loadVan(size: number): Promise<Van> {
  const buf = (await bytes(raw)).buffer, n = new DataView(buf).getUint32(0, true), base = 4 + n, head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) as { box: number[][]; verts: number; vb: [number, number]; lods: [number, number, number][]; door: { x: number; z: number } };
  const V = head.verts, vb = new Uint8Array(V * 16); MeshoptDecoder.decodeGltfBuffer(vb, V, 16, new Uint8Array(buf, base + head.vb[0], head.vb[1]), 'ATTRIBUTES');
  const u = new Uint16Array(vb.buffer), s = new Int16Array(vb.buffer), P = new Uint16Array(V * 3), N = new Int16Array(V * 3), T = new Uint8Array(V);
  for (let i = 0; i < V; i++) { const k = i * 8; P.set([u[k], u[k + 1], u[k + 2]], i * 3); T[i] = u[k + 3]; N.set([s[k + 4], s[k + 5], s[k + 6]], i * 3); }
  const at = { position: new THREE.BufferAttribute(P, 3, true), normal: new THREE.BufferAttribute(N, 3, true), aT: new THREE.BufferAttribute(T, 1) };
  const ball = new THREE.Sphere(new THREE.Vector3(0, 1.4, 0), 4.6), solid: number[] = [], pane: number[] = [], rs: [number, number][] = [], rp: [number, number][] = [];
  for (const [cnt, o, l] of head.lods) { const q = new Uint32Array(cnt); MeshoptDecoder.decodeGltfBuffer(new Uint8Array(q.buffer), cnt, 4, new Uint8Array(buf, base + o, l), 'TRIANGLES'); const a = solid.length, b = pane.length; for (let i = 0; i < cnt; i += 3) (T[q[i]] % 16 === 2 ? pane : solid).push(q[i], q[i + 1], q[i + 2]); rs.push([a, solid.length - a]); rp.push([b, pane.length - b]); }
  const geo = (ix: number[]) => { const g = new THREE.BufferGeometry(); for (const [k, v] of Object.entries(at)) g.setAttribute(k, v); g.setIndex(ix); g.boundingSphere = ball; return g; };
  const box = head.box, wg = wheel(), G4 = (['ambulancia', 'logistica', 'personal'] as const), rigs = Object.fromEntries(G4.map((k) => [k, null])) as Record<Style, THREE.BufferGeometry | null>;
  const make = (style: Style): Van => { const un = { uDoor: { value: new THREE.Vector4(0, 0, head.door.x, head.door.z) }, uLight: { value: new THREE.Vector4() }, uBlue: { value: new THREE.Vector2() }, tL: { value: livery(size, style) }, uPaint: { value: new THREE.Vector3(...PAINT[style]) } };
  const pk = { ...un, uMin: { value: new THREE.Vector3(...box[0]) }, uSpan: { value: new THREE.Vector3(box[1][0] - box[0][0], box[1][1] - box[0][1], box[1][2] - box[0][2]) } }, fl = { ...un, uMin: { value: new THREE.Vector3() }, uSpan: { value: new THREE.Vector3(1, 1, 1) } };
  const root = new THREE.Group(), mBody = mk(pk, { PACKED: 1 }), mParts = mk(fl, {}), body = new THREE.Mesh(geo(solid), mBody), glass = new THREE.Mesh(geo(pane), mk(pk, { PACKED: 1, PANE: 1 }, { transparent: true, depthWrite: false })); glass.renderOrder = 30;
  const cabin = new THREE.Mesh(style === 'ambulancia' ? inside() : style === 'logistica' ? cargo() : new THREE.BufferGeometry(), mParts), under4 = new THREE.Mesh((rigs[style] ??= offroad(style)), mParts), wheels = [[1, 0], [-1, 0], [1, 1], [-1, 1]].map(([x, r]) => { const h = new THREE.Group(), w = new THREE.Mesh(wg, mParts); h.position.set(x * VAN.track, VAN.wheel + VAN.sit, r ? VAN.rear : VAN.front); w.scale.x = x; h.add(w); root.add(h); return { h, w, r }; }); cabin.frustumCulled = false; if (style === 'personal') cabin.visible = false;
  root.add(body, glass, cabin, under4); /* la malla conserva sus medidas de furgoneta (la luz interior depende de ellas) y gira en su bisagra */ const pads = SEATS.map((z) => { const h = new THREE.Group(), m = new THREE.Mesh(cushion(z), mParts); h.position.set(0.86, 1.045, 0); m.position.copy(h.position).negate(); h.add(m); root.add(h); return h; });
  // destellos azules visibles de lejos
  const L = [[0.5, 2.70, -0.84, 0], [-0.5, 2.70, -0.84, 1], [0.8, 2.66, 3.18, 0], [-0.8, 2.66, 3.18, 1], [0.70, 0.98, -3.32, 2], [-0.70, 0.98, -3.32, 2]], lp: number[] = [], lq: number[] = [], lk: number[] = [], li: number[] = [];
  L.forEach((l, i) => { for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { lp.push(l[0], l[1], l[2]); lq.push(x, y); lk.push(l[3]); } li.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); });
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3)); lg.setAttribute('uv', new THREE.Float32BufferAttribute(lq, 2)); lg.setAttribute('aK', new THREE.Float32BufferAttribute(lk, 1)); lg.setIndex(li); lg.boundingSphere = ball;
  const flare = new THREE.Mesh(lg, shader({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: un,
    vertex: `attribute float aK; uniform vec2 uBlue; uniform vec4 uLight; varying vec3 vC; varying vec2 vQ; void main(){ vQ = uv; vec4 w = modelMatrix * vec4(position, 1.0); float k = aK < 0.5 ? uBlue.x : aK < 1.5 ? uBlue.y : uLight.x * smoothstep(0.25, 0.95, dot(normalize(cameraPosition - w.xyz), normalize(mat3(modelMatrix) * vec3(0.0, -0.05, -1.0)))); vC = (aK < 1.5 ? ${style === 'ambulancia' ? 'vec3(0.12, 0.36, 1.0)' : 'vec3(1.0, 0.45, 0.06)'} : vec3(1.0, 0.93, 0.80)) * k; vec4 mv = viewMatrix * w; float D = length(mv.xyz); mv.xyz += normalize(-mv.xyz) * 0.2; mv.xy += uv * (0.42 + 0.017 * D) * step(0.02, k); gl_Position = projectionMatrix * mv; }`,
    fragment: 'varying vec3 vC; varying vec2 vQ; void main(){ float r = length(vQ), e = max(1.0 - r, 0.0), core = smoothstep(0.15, 0.04, r); gl_FragColor = vec4(vC * (pow(e, 3.4) * 0.85 + core + exp(-abs(vQ.y) * 34.0) * pow(max(1.0 - abs(vQ.x), 0.0), 3.0) * 0.4) + core * max(vC.b, vC.r) * 0.6, 1.0); }' })); flare.renderOrder = 63; root.add(flare);
  // suelo oscurecido bajo el vehículo
  const ag = new THREE.PlaneGeometry(2.9, 7.9); ag.rotateX(-Math.PI / 2); ag.translate(0, 0.05 + VAN.sit, 0);
  const under = new THREE.Mesh(ag, shader({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, uniforms: {}, vertex: 'varying vec2 vQ; void main(){ vQ = uv * 2.0 - 1.0; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }', fragment: 'varying vec2 vQ; void main(){ vec2 d = max(abs(vQ) - vec2(0.55, 0.80), 0.0) / vec2(0.45, 0.20); float k = 0.62 * smoothstep(1.0, 0.0, length(d)); gl_FragColor = vec4(mix(vec3(1.0), vec3(0.20, 0.25, 0.36), k), 1.0); }' })); under.renderOrder = 5; root.add(under);
  const plain = new THREE.ShaderMaterial({ side: THREE.DoubleSide, defines: { PACKED: 1 }, uniforms: pk, vertexShader: PARTS + 'void main(){ vec3 p, n; place(p, n); gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0); }', fragmentShader: 'void main(){ gl_FragColor = vec4(1.0); }' });
  const cg = geo(solid.slice(rs[2][0], rs[2][0] + rs[2][1])), caster = new THREE.Mesh(cg, plain); caster.frustumCulled = false; caster.visible = false;
  let lod = -1; const p = new THREE.Vector3();
  const van: Van = { root, caster, doors: [0, 0], seats: [1, 1], steer: 0, roll: 0, brake: 0, blue: 0, head: 0, cab: 0, turn: 0, travel: [0, 0, 0, 0], lead: style === 'ambulancia', dim: VAN_DIM,
    sync(dt, eye) {
      const D = root.position.distanceTo(eye), k = D < (lod === 0 ? 17 : 15) ? 0 : D < (lod === 1 ? 52 : 47) ? 1 : 2; if (!root.visible) { if (van.lead) { G.uPt.value[2].w = 0; G.uSp.value[1].w = 0; } return; }
      if (k !== lod) { lod = k; body.geometry.setDrawRange(...rs[k]); glass.geometry.setDrawRange(...rp[k]); }
      cabin.visible = style !== 'personal' && D < 120; under4.visible = D < 260; pads.forEach((m, i) => { m.visible = D < 60 && style === 'ambulancia'; m.rotation.z = -(1 - van.seats[i]) * 1.45; }); const U = un.uDoor.value; U.x = van.doors[0]; U.y = van.doors[1];
      wheels.forEach(({ h, w, r }, i) => { h.position.y = VAN.wheel + VAN.sit + van.travel[i]; h.rotation.y = r ? 0 : -van.steer; w.rotation.x = -van.roll; });
      const t = G.uTime.value, q = t % 0.9, b = (a: number) => Math.exp(-(((q - a) / 0.045) ** 2)) + 0.9 * Math.exp(-(((q - a - 0.14) / 0.045) ** 2)), l = van.blue * b(0.10), r = van.blue * b(0.55), nt = G.uNight.value;
      un.uBlue.value.set(l, r); un.uLight.value.set(van.head * (0.35 + 0.65 * nt), van.brake, damp(un.uLight.value.z, van.cab, 5, dt), van.turn); if (!van.lead) return;
      const near = D < 230 ? 1 : 0; p.set(l > r ? 0.6 : -0.6, 3.1, 0.6).applyMatrix4(root.matrixWorld); G.uPt.value[2].set(p.x, p.y, p.z, clamp01(l + r) * near * (0.45 + 1.5 * nt)); G.uPtC.value[2].set(0.08, 0.28, 1.0);
      p.set(0, 0.95, -3.5).applyMatrix4(root.matrixWorld); G.uSp.value[1].set(p.x, p.y, p.z, van.head * near * (0.15 + 3.0 * nt)); G.uSpD.value[1].set(0, -0.14, -1).transformDirection(root.matrixWorld); if (near && (van.blue || van.head)) G.uAux.value = 1;
    } };
  return van; };
  const first = make('ambulancia'); first.make = make; return first;
}
