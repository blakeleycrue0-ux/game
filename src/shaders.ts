/** GLSL y uniforms compartidos: una única luz, una única niebla, un único revelado para todo el juego. */
import * as THREE from 'three';

export const SUN_DIR = new THREE.Vector3(0.78, 0.50, 0.26).normalize();

export const G = {
  uTime: { value: 0 },
  uSunDir: { value: SUN_DIR },
  uSunCol: { value: new THREE.Color(3.55, 2.98, 2.26) },
  uSkyCol: { value: new THREE.Color(0.38, 0.55, 0.92) },
  uBounce: { value: new THREE.Color(0.42, 0.48, 0.60) },
  uFogCol: { value: new THREE.Color(0.47, 0.62, 0.88) },
  uNoise: { value: null as THREE.Texture | null },
  uShTree: { value: null as THREE.Texture | null },
  uShTreeM: { value: new THREE.Matrix4() },
  uShTreeC: { value: new THREE.Vector4() },
  uShSkier: { value: null as THREE.Texture | null },
  uShSkierM: { value: new THREE.Matrix4() },
  uBaked: { value: null as THREE.Texture | null },
  uArea: { value: new THREE.Vector4() },
  uFocus: { value: new THREE.Vector3() },
  /** roces recientes (x, y, z, fuerza): la vegetación se aparta y vuelve balanceándose */
  uTouch: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, -1e4, 0, 0)) },
  /** densidad de la bruma: 1 = día claro */
  uHaze: { value: 1 },
  uExpo: { value: 0.40 },
  /** ventisca 0..1 y desplazamiento acumulado del viento */
  uStorm: { value: 0 },
  uWind: { value: new THREE.Vector3() }, /** velocidad de la cámara */ uEyeV: { value: new THREE.Vector3() },
  /** luz del día sobre las constantes de cielo, noche 0..1, arrebol y vigencia de la sombra lejana horneada */
  uDayK: { value: new THREE.Vector3(1, 1, 1) }, uNight: { value: 0 }, uGlow: { value: 0 }, uFarSh: { value: 1 },
  /** luces de la estación (xyz, intensidad), cuántas hay, ajuste de exposición y linterna frontal */
  uLamps: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) }, uLampN: { value: 0 }, uLampK: { value: 1 }, uHead: { value: new THREE.Vector4() }, uHeadD: { value: new THREE.Vector3(0, 0, -1) },
  /** focos de pista: luz horneada sobre el relieve (un circuito por canal) y potencia de cada circuito */ uFlood: { value: null as THREE.Texture | null }, uFloodK: { value: new THREE.Vector4() },
  /** luces que se mueven: destellos de vehículos (3 puntos con color) y focos (2). `uAux` = 1 si hay alguna encendida */
  uAux: { value: 0 }, uPt: { value: Array.from({ length: 3 }, () => new THREE.Vector4()) }, uPtC: { value: Array.from({ length: 3 }, () => new THREE.Vector3()) }, uSp: { value: Array.from({ length: 2 }, () => new THREE.Vector4()) }, uSpD: { value: Array.from({ length: 2 }, () => new THREE.Vector3(0, -1, 0)) },
  /** chorro del rotor sobre la vegetación (x, y, z, fuerza) */ uWash: { value: new THREE.Vector4() },
  /** sombra de contacto de los suelos interiores */
  uAo: { value: null as THREE.Texture | null }, uAoR: { value: Array.from({ length: 3 }, () => new THREE.Vector4()) }, uAoN: { value: 0 },
  /** interior de la base (caja en mundo) y encendido de sus lámparas */
  /** edificios por dentro (x0, z0, x1, z1) y su tramo de altura: ahí ni nieva ni entra la ventisca */
  uRoof: { value: Array.from({ length: 14 }, () => new THREE.Vector4(1e6, 1e6, 1e6, 1e6)) }, uRoofY: { value: Array.from({ length: 14 }, () => new THREE.Vector2()) },
  uInMin: { value: new THREE.Vector3(1e6, 1e6, 1e6) },
  uInMax: { value: new THREE.Vector3(-1e6, -1e6, -1e6) },
};

export const COMMON = /* glsl */ `
precision highp float;
precision highp sampler2DShadow;
uniform float uTime;
uniform vec3 uSunDir, uSunCol, uSkyCol, uBounce, uFogCol, uFocus;
uniform float uHaze, uExpo, uStorm;
uniform vec3 uWind;
uniform vec3 uInMin, uInMax, uDayK, uHeadD;
uniform float uNight, uGlow, uFarSh, uLampK;
uniform int uLampN;
uniform vec4 uLamps[8], uHead, uPt[3], uSp[2]; uniform vec3 uPtC[3], uSpD[2]; uniform float uAux;
uniform sampler2D uNoise;
uniform highp sampler2DShadow uShTree;
uniform highp sampler2DShadow uShSkier;
uniform mat4 uShTreeM, uShSkierM;
uniform vec4 uShTreeC;
uniform sampler2D uBaked;
uniform vec4 uArea;
uniform sampler2D uFlood; uniform vec4 uFloodK;

uniform vec4 uRoof[14]; uniform vec2 uRoofY[14];
bool roofed(vec3 p){ for (int i = 0; i < 14; i++) { vec4 r = uRoof[i]; if (p.x > r.x && p.z > r.y && p.x < r.z && p.z < r.w && p.y > uRoofY[i].x && p.y < uRoofY[i].y) return true; } return false; }
vec3 applyFog(vec3 c, vec3 wp){
  vec3 d = wp - cameraPosition;
  float dist = length(d);
  vec3 v = d / dist;
  // densidad que decae con la altura: bruma azul en el valle, cumbres limpias
  float h0 = max(cameraPosition.y + 160.0, 0.0), h1 = max(wp.y + 160.0, 0.0);
  float k = 1.0 / 420.0;
  float dh = (h1 - h0) * k;
  float avg = abs(dh) < 1e-3 ? exp(-h0*k) : (exp(-h0*k) - exp(-h1*k)) / dh;
  float od = dist * (0.000062 + 0.00030 * avg) * uHaze;
  float s = max(dot(v, uSunDir), 0.0);
  vec3 fc = uFogCol + uSunCol * (0.10 * pow(s, 5.0) + 0.05 * s);
  // ventisca: velo gris que se lo come todo a unas decenas de metros
  od = od * vec3(0.72, 0.92, 1.25).y; float gale = uStorm * uStorm * 0.0135; if (gale > 0.0 && roofed(cameraPosition) && roofed(wp)) gale = 0.0; vec3 T = exp(-od * vec3(0.783, 1.0, 1.359) - gale * dist);
  fc = mix(fc, vec3(0.62, 0.69, 0.80) * uDayK * (0.9 + 0.1 * v.y), uStorm);
  return c * T + fc * (1.0 - T);
}
/** Revelado: hombro suave para que la nieve no se queme y un punto de contraste en sombras. */
vec3 grade(vec3 x){
  x *= uExpo;
  x = (x*(1.42*x + 0.10)) / (x*(1.32*x + 0.62) + 0.10);
  float l = dot(x, vec3(0.2126,0.7152,0.0722));
  x = mix(vec3(l), x, 1.09);
  x = clamp(x, 0.0, 1.0);
  return mix(x*12.92, 1.055*pow(x, vec3(1.0/2.4)) - 0.055, step(0.0031308, x));
}
/** 1 dentro de la base. Ahí no llega el cielo: manda la luz cálida de las lámparas. */
float indoors(vec3 p){
  vec3 a = smoothstep(uInMin - 0.1, uInMin + 0.1, p), b = 1.0 - smoothstep(uInMax - 0.1, uInMax + 0.1, p);
  // garaje: portón abierto a +X, la luz de tubos gana hacia el fondo
  float g = 0.72 * smoothstep(uInMax.x - 0.4, uInMax.x - 4.0, p.x) * step(uInMax.x - 15.1, p.x) * step(uInMax.z + 0.2, p.z) * step(p.z, uInMax.z + 9.6) * step(p.y, uInMax.y + 0.75) * step(uInMin.y, p.y);
  return max(a.x * a.y * a.z * b.x * b.y * b.z, g);
}
vec3 lampLight(vec3 p, vec3 N){
  vec2 g = abs(fract((p.xz - uInMin.xz) / vec2(4.4, 3.6)) - 0.5) * vec2(4.4, 3.6);
  p = clamp(p, uInMin, uInMax); float h = max(uInMax.y - p.y, 0.15), r2 = dot(g, g);
  float d = (0.42 + 0.58 * max(N.y, 0.0)) * (3.9 / (2.4 + r2 * 0.85 + h * 0.35));
  // claridad de día que entra por la fachada y las ventanas del fondo
  float day = 0.5 * exp(-(uInMax.x - p.x) * 0.22) * (0.45 + 0.55 * max(N.x, 0.0)) + 0.32 * exp(-(p.z - uInMin.z) * 0.45) * (0.4 + 0.6 * max(-N.z, 0.0)) + 0.3 * exp(-(p.x - uInMin.x) * 0.45) * (0.4 + 0.6 * max(-N.x, 0.0));
  return uLampK * (vec3(2.05, 1.78, 1.42) * d * 0.80 + vec3(0.47, 0.44, 0.41) * (0.78 + 0.22 * N.y)) + vec3(0.95, 1.12, 1.40) * uDayK * day * 1.5;
}
/** Focos de pista. La dirección sale de hacia dónde crece la luz. */
vec3 floods(vec3 p, vec3 N){
  vec2 u = (p.xz - uArea.xy) / uArea.zw, e = 5.0 / uArea.zw; vec4 a = texture2D(uFlood, u), b = texture2D(uFlood, u + vec2(e.x, 0.0)), c = texture2D(uFlood, u + vec2(0.0, e.y));
  float k = dot(a * a, uFloodK); if (k < 1e-4) return vec3(0.0);
  vec2 g = vec2(dot(b * b, uFloodK), dot(c * c, uFloodK)) - k; vec3 L = normalize(vec3(g / k * 2.4, 1.0).xzy);
  return vec3(1.0, 0.935, 0.83) * k * 1.6 * (0.22 + 0.86 * max(dot(N, L), 0.0));
}
/** Luces cálidas de la estación y frontal del patrullero. */
vec3 lamps(vec3 p, vec3 N){
  vec3 o = vec3(0.0);
  for (int i = 0; i < 8; i++) { if (i >= uLampN) break; vec3 d = uLamps[i].xyz - p; float r2 = dot(d, d); o += uLamps[i].w * (0.30 + 0.70 * max(dot(N, d) / sqrt(r2 + 1e-3), 0.0)) / (1.0 + r2 * 0.16) * smoothstep(34.0, 10.0, sqrt(r2)); }
  o *= vec3(1.0, 0.77, 0.51); if (uFloodK.x + uFloodK.y + uFloodK.z + uFloodK.w > 0.001) o += floods(p, N);
  if (uHead.w > 0.0) { vec3 d = p - uHead.xyz; float r = length(d), a = dot(d / max(r, 1e-3), uHeadD); o += vec3(0.86, 0.94, 1.0) * uHead.w * pow(smoothstep(0.55, 1.0, a), 3.2) * (0.35 + 0.65 * max(dot(N, -d / max(r, 1e-3)), 0.0)) / (1.0 + r * r * 0.022) * smoothstep(0.3, 1.2, r); }
  if (uAux > 0.0) {
    for (int i = 0; i < 3; i++) if (uPt[i].w > 0.001) { vec3 d = uPt[i].xyz - p; float r2 = dot(d, d); o += uPtC[i] * uPt[i].w * (0.35 + 0.65 * max(dot(N, d) / sqrt(r2 + 1e-3), 0.0)) / (1.0 + r2 * 0.035) * smoothstep(48.0, 12.0, sqrt(r2)); }
    for (int i = 0; i < 2; i++) if (uSp[i].w > 0.001) { vec3 d = p - uSp[i].xyz; float r = length(d), a = dot(d / max(r, 1e-3), uSpD[i]); o += vec3(1.0, 0.95, 0.86) * uSp[i].w * (0.75 * smoothstep(0.90, 0.985, a) + 0.25 * smoothstep(0.72, 0.95, a)) * (0.35 + 0.65 * max(dot(N, -d / max(r, 1e-3)), 0.0)) / (1.0 + r * r * 0.006) * smoothstep(0.2, 1.0, r); }
  }
  return o;
}
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
`;

/** Vegetación que se aparta: el primer roce es quien pasa ahora; los demás, su estela que se apaga. */
export const TOUCH = /* glsl */ `
uniform vec4 uTouch[6], uWash;
vec3 touchBend(vec3 wp, float flex, float reach, float time){
  vec3 o = vec3(0.0);
  for (int i = 0; i < 6; i++) {
    if (uTouch[i].w < 0.01) continue;
    vec3 d = wp - uTouch[i].xyz; float r = length(d.xz), k = uTouch[i].w * (1.0 - smoothstep(0.15, reach, r)) * (1.0 - smoothstep(1.0, 2.0, abs(d.y)));
    if (k < 0.002) continue;
    vec2 n = d.xz / max(r, 0.08);
    float sw = i == 0 ? 1.0 : cos(time * 10.0 + float(i) * 1.7 + r * 3.0) * 0.55;
    o.xz += n * k * sw; o.y -= k * abs(sw) * 0.45;
  }
  if (uWash.w > 0.01) { vec2 d = wp.xz - uWash.xz; float r = length(d), k = uWash.w * smoothstep(27.0, 6.0, r); o.xz += d / max(r, 0.1) * k * (0.62 + 0.38 * sin(time * 14.0 + wp.x * 2.3 + wp.z * 1.7) * sin(time * 5.1 + wp.x)); o.y -= 0.22 * k; }
  return o * flex;
}
`;

/** Muestreo de sombras: mapa cercano (árboles reales) fundido con sombra horneada de todo el mapa. */
export const SHADOWS = /* glsl */ `
float bakedShadow(vec3 wp){
  vec2 uv = (wp.xz - uArea.xy) / uArea.zw;
  return texture2D(uBaked, uv).r;
}
float treeShadow(vec3 wp, float bias){
  vec2 rel = abs(wp.xz - uShTreeC.xy);
  float w = 1.0 - smoothstep(uShTreeC.z*0.72, uShTreeC.z*0.95, max(rel.x, rel.y));
  float far = bakedShadow(wp);
  if (w <= 0.0) return far;
  vec4 p = uShTreeM * vec4(wp, 1.0);
  vec3 q = vec3(p.xy, p.z - bias);
  float t = uShTreeC.w * 1.3;
  float a = ign(gl_FragCoord.xy) * 6.283;
  vec2 r = vec2(cos(a), sin(a)) * t;
  float s = texture(uShTree, q) * 0.2
    + (texture(uShTree, q + vec3(r, 0.0)) + texture(uShTree, q + vec3(-r, 0.0))
    + texture(uShTree, q + vec3(r.y, -r.x, 0.0)) + texture(uShTree, q + vec3(-r.y, r.x, 0.0))) * 0.2;
  return mix(far, s, w);
}
float skierShadow(vec3 wp, float bias){
  vec4 p = uShSkierM * vec4(wp, 1.0);
  if (p.x <= 0.002 || p.x >= 0.998 || p.y <= 0.002 || p.y >= 0.998 || p.z >= 1.0) return 1.0;
  vec3 q = vec3(p.xy, p.z - bias);
  float t = 1.6 / 512.0;
  return (texture(uShSkier, q + vec3(t, t, 0.0)) + texture(uShSkier, q + vec3(-t, t, 0.0))
    + texture(uShSkier, q + vec3(t, -t, 0.0)) + texture(uShSkier, q + vec3(-t, -t, 0.0))) * 0.25;
}
`;

/** Nieve: difusa con luz envolvente, sombras azules, brillo rasante y destellos. */
export const SNOW = /* glsl */ `
vec3 snowLight(vec3 N, vec3 V, vec3 wp, float shadow, float ao, float dist){
  float nl = dot(N, uSunDir);
  float dif = clamp(nl, 0.0, 1.0);
  // dispersión: el terminador se tiñe apenas, no corta en negro
  vec3 wrap = clamp((nl + vec3(0.06, 0.09, 0.16)) / (1.0 + vec3(0.06, 0.09, 0.16)), 0.0, 1.0);
  vec3 sun = uSunCol * mix(vec3(dif), wrap, 0.7) * shadow;
  vec3 amb = uSkyCol * (0.42 + 0.36 * N.y) + uBounce * 0.12;
  vec3 c = vec3(0.86, 0.885, 0.925) * (sun + amb * ao + (uNight > 0.05 || uAux > 0.0 ? lamps(wp, N) : vec3(0.0)));
  vec3 H = normalize(uSunDir + V);
  float nh = max(dot(N, H), 0.0);
  float fr = pow(1.0 - max(dot(N, V), 0.0), 4.0);
  c += uSunCol * shadow * (0.10 * pow(nh, 22.0) + 0.35 * fr * pow(nh, 8.0)) * step(0.0, nl);
  // destellos de cristales: celdas ancladas al suelo que se encienden según el ángulo
  if (dist < 26.0) {
    vec2 p = wp.xz * 60.0;
    vec2 id = floor(p), f = fract(p) - 0.5;
    vec3 r = texture2D(uNoise, (id + 0.5) / 256.0).agb;
    vec3 gN = normalize(N + (r - 0.5) * 1.5);
    float g = pow(max(dot(gN, H), 0.0), 420.0) * smoothstep(0.34, 0.05, length(f + (r.xy - 0.5) * 0.3));
    c += uSunCol * g * shadow * 3.4 * (1.0 - smoothstep(8.0, 26.0, dist));
  }
  return c;
}
`;

export function shader(o: {
  vertex: string; fragment: string; uniforms?: Record<string, THREE.IUniform>;
} & Omit<THREE.ShaderMaterialParameters, 'uniforms' | 'vertexShader' | 'fragmentShader'>) {
  const { vertex, fragment, uniforms, ...rest } = o;
  return new THREE.ShaderMaterial({
    ...rest,
    uniforms: { ...G, ...(uniforms ?? {}) } as Record<string, THREE.IUniform>,
    vertexShader: vertex,
    fragmentShader: COMMON + fragment,
  });
}
