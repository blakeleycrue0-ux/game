import { describe, expect, it } from 'vitest';
import { B, read, stick, trigger, type Raw } from '../src/core/pad';
import { HZ, SkierPhysics, type Controls } from '../src/player/physics';

const btn = (n: number) => Array.from({ length: n }, () => ({ pressed: false, value: 0 }));
const idle: Controls = { steer: 0, brake: 0, tuck: 0, jump: false };
// ladera lisa de 12°
const k = Math.tan((12 * Math.PI) / 180), l = Math.hypot(1, k);
const slope = { height: (_x: number, z: number) => z * k, normal: (_x: number, _z: number, o: any) => o.set(0, 1 / l, -k / l), groomAt: () => 1 };
const ride = (c: Partial<Controls>, t: number, v = 12) => { const p = new SkierPhysics(slope, []); p.reset(0, 0); p.vel.set(0, -v * k / l, -v / l); for (let i = 0; i < t * HZ; i++) p.step(1 / HZ, { ...idle, ...c }); return p; };

describe('mando', () => {
  it('la zona muerta no da salto y llega al máximo', () => {
    expect(stick(0.09, 0, 0.1, 1.4)).toEqual([0, 0]); expect(stick(0.11, 0, 0.1, 1.4)[0]).toBeLessThan(0.01); expect(stick(-1, 0, 0.1, 1.4)[0]).toBeCloseTo(-1);
    let last = 0; for (let x = 0; x <= 1.001; x += 0.02) { const s = stick(x, 0, 0.1, 1.4)[0]; expect(s).toBeGreaterThanOrEqual(last); expect(s - last).toBeLessThan(0.05); last = s; }
    expect(trigger(0.03, 0.04)).toBe(0); expect(trigger(1, 0.04)).toBe(1);
  });
  it('entiende el DualSense sin remapear', () => {
    const g: Raw = { id: '054c-0ce6-DualSense', mapping: '', axes: [0.5, 0, 0.3, 0, 0, -0.4, 0, 0, 0, 1.28], buttons: btn(14) }, seen = new Set<number>();
    g.buttons[1].pressed = true; let s = read(g, seen); expect(s.b[B.cross]).toBe(1); expect(s.b[B.l2]).toBe(0); expect(s.rx).toBe(0.3); expect(s.ry).toBe(-0.4); expect(s.b[B.up]).toBe(0);
    (g.axes as number[])[3] = 1; s = read(g, seen); expect(s.b[B.l2]).toBe(1); expect(s.b[B.r2]).toBe(0); (g.axes as number[])[3] = -1; expect(read(g, seen).b[B.l2]).toBe(0);
    (g.axes as number[])[9] = 1 / 7; expect(read(g, seen).b[B.down]).toBe(1);
  });
  it('girar es progresivo: más stick, más giro', () => {
    const h = [0, 0.2, 0.4, 0.6, 0.8].map((s) => ride({ steer: s }, 0.8).heading); console.log('rumbo a 0,8 s', h.map((x) => x.toFixed(2)).join(' '));
    for (let i = 1; i < h.length; i++) expect(h[i]).toBeGreaterThan(h[i - 1] + 0.01);
  });
  it('L2 y R2 son progresivos', () => {
    const b = [0, 0.25, 0.5, 0.75, 1].map((x) => ride({ brake: x }, 1.5).speed), t = [0, 0.5, 1].map((x) => ride({ tuck: x }, 6, 20).speed); console.log('freno', b.map((x) => x.toFixed(1)).join(' '), 'bola', t.map((x) => x.toFixed(1)).join(' '));
    for (let i = 1; i < b.length; i++) expect(b[i]).toBeLessThan(b[i - 1] - 0.3); for (let i = 1; i < t.length; i++) expect(t[i]).toBeGreaterThan(t[i - 1]);
  });
  it('levantarse se pide, nunca mientras resbala, y lleva su tiempo', () => {
    const p = ride({}, 0.1, 4); p.rest = Infinity; p.crash(); expect(p.recover()).toBe(false); const run = (s: number) => { for (let i = 0; i < HZ * s; i++) p.step(1 / HZ, idle); };
    run(9); expect(p.mode).toBe('down'); expect(p.recover()).toBe(true); expect(p.mode).toBe('getup'); run(2.5); expect(p.mode).toBe('getup'); run(2.5); expect(p.mode).toBe('ski');
  });
});
