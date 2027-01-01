import { describe, expect, it } from 'vitest';
import { collide, onFoot, severity, type Body } from '../src/game/crowd';
import { SkierPhysics } from '../src/player/physics';
const flat = { height: () => 0, normal: (_x: number, _z: number, o: any) => o.set(0, 1, 0), groomAt: () => 1 };
const body = (x: number, z: number, vx: number, vz: number, m = 80, r = 0.34): Body & { hits: number[] } => { const b: any = { x, y: 0, z, vx, vz, r, m, hits: [], shift: (a: number, c: number) => { b.x += a; b.z += c; }, hit: (a: number, c: number, k: number) => { b.vx += a; b.vz += c; b.hits.push(k); } }; return b; };
describe('choques entre personas', () => {
  it('conserva la cantidad de movimiento y reparte según la masa', () => { const a = body(0, 0, 0, -10, 90), b = body(0.1, -0.5, 0, 0, 60), p = a.vz * 90; collide([a, b], 1 / 60); expect(a.vz * 90 + b.vz * 60).toBeCloseTo(p, 3); expect(b.vz).toBeLessThan(-4); expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.67); });
  it('no se atraviesan aunque se crucen entre dos fotogramas', () => { const a = body(0, -0.5, 0, -30), b = body(0, 0.3, 0, 30); const c = collide([a, b], 1 / 30); expect(c.length).toBe(1); expect(c[0].closing).toBeCloseTo(60, 0); expect(a.z).toBeGreaterThan(b.z); });
  it('alejarse o pasar de largo no es un golpe', () => { expect(collide([body(0, 0, 0, 5), body(0, -0.5, 0, -5)], 1 / 60)).toHaveLength(0); expect(collide([body(0, 0, 0, -10), body(2, -0.5, 0, 0)], 1 / 60)).toHaveLength(0); });
  it('un cuerpo fijo no se mueve', () => { const a = body(0, 0, 0, -5), b = { ...body(0, -0.5, 0, 0), fixed: true }; collide([a, b], 1 / 60); expect(a.vz).toBeGreaterThan(0); expect(b.z).toBe(-0.5); });
  it('roce, desequilibrio y caída según el empujón, y de lado cuesta más aguantar', () => {
    const s = () => { const p = new SkierPhysics(flat, []); p.reset(0, 0); return p; }; expect(s().bump(0.3, 0)).toBe('roza'); expect(s().bump(1.5, 0)).toBe('pierde'); expect(s().bump(2.8, 0)).toBe('cae'); expect(s().bump(0, -2.8)).toBe('pierde'); expect(s().bump(0, 5)).toBe('cae');
    const p = s(); p.bump(1.8, 0); expect(p.wobble).toBeGreaterThan(0.5); expect(p.bump(1.8, 0)).toBe('cae');
  });
  it('un esquiador desequilibrado se recupera solo', () => { const p = new SkierPhysics(flat, []); p.reset(0, 0); p.vel.set(0, 0, -8); p.bump(1.5, 0); for (let i = 0; i < 240; i++) p.step(1 / 120, { steer: 0, brake: 0, tuck: 0, jump: false }); expect(p.wobble).toBe(0); expect(p.mode).toBe('ski'); });
  it('la gravedad depende de la velocidad del golpe', () => { expect([2, 9, 15].map((v) => severity(v))).toEqual([0, 1, 2]); expect(severity(6, true)).toBe(1); expect([0.5, 1.5, 4].map(onFoot)).toEqual(['roza', 'tropieza', 'cae']); });
});
