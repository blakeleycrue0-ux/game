/** Hora del día: posición y color del sol, cielo, exposición y encendido de las luces de la estación. */
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../core/math';
import { G, SUN_DIR } from '../shaders';

export interface Lamp { x: number; y: number; z: number; /** intensidad de noche */ p: number; /** fracción encendida de día */ day: number }
const RISE = 7.75, LONG = 10, DEG = Math.PI / 180, mix3 = (a: number[], b: number[], k: number) => a.map((v, i) => lerp(v, b[i], k));

export class Day {
  /** hora decimal */ hour = 9;
  /** 0 de día, 1 noche cerrada */ night = 0; /** altura del sol en grados */ el = 0;
  /** cambia cuando el sol se ha movido lo bastante para rehacer sombras */ step = 0;
  private dir = new THREE.Vector3(); private last = new THREE.Vector3(); private near: Lamp[] = [];
  constructor(readonly lamps: Lamp[]) { this.apply(0); }
  get clock() { const m = Math.floor(this.hour * 60) % 1440; return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; }

  apply(storm: number) {
    const h = this.hour % 24, t = (h - RISE) / LONG, up = t > 0 && t < 1;
    this.el = up ? 42 * Math.sqrt(Math.sin(Math.PI * t)) : -Math.min(30, (t <= 0 ? -t : t - 1) * LONG * 13); // rápido al salir y ponerse: crepúsculo corto
    const el = this.el, az = lerp(-18, 198, clamp(t, -0.03, 1.03)) * DEG, low = 1 - smoothstep(3, 24, el);
    const moon = el < -5; // el relevo ocurre con las dos luces a cero
    if (moon) this.dir.set(-0.42, 0.72, -0.36).normalize(); else { const e = Math.max(el, 2.5) * DEG; this.dir.set(Math.cos(az) * Math.cos(e), Math.sin(e), Math.sin(az) * Math.cos(e)); }
    if (this.last.distanceToSquared(this.dir) > 0.0062 ** 2) { this.last.copy(this.dir); SUN_DIR.copy(this.dir); this.step++; }
    const k = 1 - 0.82 * storm, d = smoothstep(-8, 9, el), night = this.night = 1 - d;
    const hi = 1 + 0.14 * smoothstep(30, 42, el); // a mediodía pega más
    const s = moon ? smoothstep(-5, -9, el) * 0.105 : smoothstep(-2, 7, el), col = moon ? [0.86, 1.02, 1.30] : mix3([3.15, 2.72, 2.16], [3.5, 1.72, 0.72], low * 0.85);
    G.uSunCol.value.setRGB(col[0] * s * k * hi, col[1] * s * k * hi, col[2] * s * k * hi * (1 + 0.25 * storm));
    const amb = lerp(0.030, 1, d * d * (3 - 2 * d) * 0.35 + d * 0.65), dusk = 4 * d * (1 - d), T = [amb * (1 + 0.20 * dusk), amb * (1 - 0.02 * dusk), amb * (1 + 0.12 * dusk + 0.35 * night)];
    G.uDayK.value.set(T[0], T[1], T[2]);
    G.uSkyCol.value.setRGB(lerp(0.36, 0.86, storm) * T[0], lerp(0.54, 0.98, storm) * T[1], lerp(0.92, 1.16, storm) * T[2]);
    G.uBounce.value.setRGB(0.42 * T[0], 0.48 * T[1], 0.60 * T[2]); G.uFogCol.value.setRGB(0.47 * T[0], 0.62 * T[1], 0.88 * T[2]);
    G.uNight.value = night; G.uGlow.value = low * smoothstep(-9, -1, el); G.uExpo.value = lerp(0.40, 1.15, smoothstep(0.35, 1, night)); G.uFarSh.value = Math.max(0, 1 - Math.hypot(this.dir.x - 0.81, this.dir.z - 0.27) / 0.55);
  }
  /** Las ocho lámparas más cercanas a la cámara y el frontal de quien juega. */
  light(eye: THREE.Vector3, head: { x: number; y: number; z: number; yaw: number; on: boolean }) {
    const L = G.uLamps.value as THREE.Vector4[], n = this.night, on = smoothstep(0.12, 0.45, n), exp = 0.40 / G.uExpo.value;
    this.near.length = 0; for (const l of this.lamps) if ((l.x - eye.x) ** 2 + (l.z - eye.z) ** 2 < 110 * 110) this.near.push(l);
    const far = (l: Lamp) => (l.x - eye.x) ** 2 + (l.z - eye.z) ** 2 + 6 * Math.max(0, Math.abs(l.y - eye.y) - 2) ** 2; this.near.sort((a, b) => far(a) - far(b));
    let c = 0; for (let i = 0; i < 8; i++) { const l = this.near[i], p = l ? l.p * Math.max(l.day, on) * exp : 0; if (p > 0) L[c++].set(l.x, l.y, l.z, p); }
    for (let i = c; i < 8; i++) L[i].w = 0;
    G.uLampN.value = c; G.uLampK.value = exp;
    G.uHead.value.set(head.x, head.y, head.z, head.on ? on * 5.5 * exp : 0); G.uHeadD.value.set(Math.sin(head.yaw) * 0.97, -0.24, -Math.cos(head.yaw) * 0.97).normalize();
  }
}
