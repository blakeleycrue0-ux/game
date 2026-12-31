export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const clamp01 = (v: number) => clamp(v, 0, 1);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Suavizado exponencial independiente del framerate. */
export const damp = (a: number, b: number, k: number, dt: number) => b + (a - b) * Math.exp(-k * dt);
export const wrapAngle = (a: number) => {
  a = (a + Math.PI) % (Math.PI * 2);
  return (a < 0 ? a + Math.PI * 2 : a) - Math.PI;
};

/** PRNG determinista (mulberry32): la montaña es siempre la misma. */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Muelle amortiguado: da peso y continuidad a las animaciones. */
export class Spring {
  v = 0;
  constructor(public x: number, public freq = 3, public zeta = 0.8) {}
  step(target: number, dt: number) {
    const w = this.freq * Math.PI * 2;
    // integración semi-implícita estable
    const f = 1 + 2 * dt * this.zeta * w;
    const oo = w * w;
    const det = 1 / (f + dt * dt * oo);
    const x = (f * this.x + dt * this.v + dt * dt * oo * target) * det;
    this.v = (this.v + dt * oo * (target - this.x)) * det;
    this.x = x;
    return x;
  }
  set(x: number) {
    this.x = x;
    this.v = 0;
  }
}
