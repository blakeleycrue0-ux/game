import { describe, expect, it } from 'vitest';
import { HeightField } from '../src/world/terrain';
import { HZ, SkierPhysics, type Controls } from '../src/player/physics';
import { FINISH_Z, KICKERS, START, pisteAt, trailAt } from '../src/world/layout';
import { clamp, rng, wrapAngle } from '../src/core/math';
import { plantForest, type Tree } from '../src/world/forest';
import { placeRocks } from '../src/world/rocks';

const f = new HeightField();
for (const _ of f.generate());
const planted = { trees: [] as Tree[], density: new Uint8Array(f.nx * f.nz) };
for (const _ of plantForest(f, planted));
const rocks = placeRocks(f, planted.trees);
const world = [...planted.trees.map((t) => ({ x: t.x, y: t.y, z: t.z, r: 0.25 * t.s, h: 15 * t.s, brush: 1.5 * t.s })), ...rocks.map((r) => ({ x: r.x, y: r.y, z: r.z, r: r.r * 0.78, h: r.r }))];
const idle: Controls = { steer: 0, brake: 0, tuck: 0, jump: false };

function descend(line: (z: number) => number, extra: (p: SkierPhysics) => Partial<Controls> = () => ({}), max = 260) {
  const p = new SkierPhysics(f, world);
  p.reset(START.x, START.z);
  let t = 0, vmax = 0, air = 0, falls = 0, worst = 0;
  while (p.pos.z > FINISH_Z && t < max) {
    const look = 9 + p.speed * 0.75;
    const tx = line(p.pos.z - look), want = Math.atan2(tx - p.pos.x, look);
    p.step(1 / HZ, { ...idle, tuck: p.speed < 5 ? 1 : 0, steer: clamp(wrapAngle(want - p.heading) * 2.2, -1, 1), ...extra(p) });
    t += 1 / HZ; vmax = Math.max(vmax, p.speed);
    if (p.mode === 'air') air += 1 / HZ;
    if (p.crashed) falls++;
    worst = Math.max(worst, Math.abs(p.pos.x - line(p.pos.z)));
  }
  return { t, vmax, air, falls, worst, z: p.pos.z };
}

describe('física de esquí', () => {
  it('baja la pista principal completa', () => {
    const r = descend((z) => pisteAt(z)[0]);
    console.log('pista', r);
    expect(r.z).toBeLessThanOrEqual(FINISH_Z);
    expect(r.t).toBeGreaterThan(50); expect(r.t).toBeLessThan(130);
    expect(r.falls).toBe(0); expect(r.worst).toBeLessThan(14);
  });
  it('baja por la variante', () => {
    const r = descend((z) => (z < -372 && z > -920 ? trailAt(z)[0] : pisteAt(z)[0]), (p) => ({ brake: p.speed > 15 ? 0.7 : 0 }));
    console.log('variante', r);
    expect(r.z).toBeLessThanOrEqual(FINISH_Z); expect(r.falls).toBe(0);
  });
  it('pista y variante están libres de obstáculos, y el bosque está lleno', () => {
    for (const o of world) expect(f.edgeAt(o.x, o.z)).toBeGreaterThan(1.8);
    console.log('árboles', planted.trees.length, 'rocas', rocks.length);
    // no hay huecos: cada franja de 60 m tiene bosque a ambos lados
    for (let z = -120; z > FINISH_Z; z -= 60) for (const s of [-1, 1]) {
      const n = planted.trees.filter((t) => Math.abs(t.z - z) < 30 && (t.x - pisteAt(z)[0]) * s > 0 && Math.abs(t.x - pisteAt(z)[0]) < 90).length;
      expect(n, `z=${z} lado=${s}`).toBeGreaterThan(6); // la línea de la telecabina abre un pasillo sin árboles
    }
  });
  it('en la salida no resbala solo, y remando arranca', () => {
    const p = new SkierPhysics(f, []); p.reset(START.x, START.z);
    for (let i = 0; i < HZ * 4; i++) p.step(1 / HZ, idle);
    expect(Math.abs(p.pos.z - START.z)).toBeLessThan(0.3);
    let t = 0; while (p.speed < 5 && t < 20) { p.step(1 / HZ, { ...idle, tuck: 1 }); t += 1 / HZ; }
    console.log('arranque hasta 18 km/h', t); expect(t).toBeLessThan(6);
  });
  it('los resaltes hacen volar a velocidad de crucero', () => {
    for (const k of KICKERS) {
      const p = new SkierPhysics(f, []); p.reset(k.x, k.z + 24); p.vel.set(0, -4, -17);
      let air = 0; for (let i = 0; i < HZ * 4; i++) { p.step(1 / HZ, { ...idle, tuck: 1 }); if (p.mode === 'air') air += 1 / HZ; }
      console.log('resalte', k.z, air.toFixed(2)); expect(p.mode).not.toBe('fall'); expect(air).toBeGreaterThan(0.45); expect(air).toBeLessThan(2.2);
    }
  });
  it('mantener el giro cruza la pendiente y detiene; nunca hace la peonza', () => {
    for (const st of [-1, 1]) for (const v0 of [2, 8, 18]) {
      const p = new SkierPhysics(f, []); p.reset(pisteAt(-280)[0], -280); p.vel.set(0, -v0 * 0.3, -v0);
      let hmax = 0; for (let i = 0; i < HZ * 7; i++) { p.step(1 / HZ, { ...idle, steer: st }); hmax = Math.max(hmax, Math.abs(p.heading)); }
      console.log('giro mantenido', st, v0, 'rumbo', hmax.toFixed(2), 'v final', p.speed.toFixed(2), 'x', (p.pos.x - pisteAt(-280)[0]).toFixed(0));
      expect(hmax).toBeLessThan(2.5); expect(p.speed).toBeLessThan(6);
    }
  });
  it('agachado corre más; con giros amplios corre menos', () => {
    const n = descend((z) => pisteAt(z)[0]), t = descend((z) => pisteAt(z)[0], () => ({ tuck: 1 }));
    const s = descend((z) => pisteAt(z)[0] + Math.sin(z * 0.075) * 9);
    console.log('tuck', t, 'giros', s);
    expect(t.vmax).toBeGreaterThan(n.vmax + 2); expect(s.t).toBeGreaterThan(n.t + 3);
  });
  it('frena desde 18 m/s en una distancia creíble', () => {
    const p = new SkierPhysics(f, []);
    p.reset(pisteAt(-280)[0], -280); p.vel.set(0, -5, -18);
    const z0 = p.pos.z; let t = 0;
    while (p.speed > 0.5 && t < 15) { p.step(1 / HZ, { ...idle, brake: 1 }); t += 1 / HZ; }
    console.log('frenada', t, z0 - p.pos.z);
    expect(t).toBeLessThan(8); expect(z0 - p.pos.z).toBeGreaterThan(15); expect(z0 - p.pos.z).toBeLessThan(75);
  });
  it('un giro suave conserva velocidad mejor que uno forzado', () => {
    const run = (st: number) => { const p = new SkierPhysics(f, []); p.reset(pisteAt(-280)[0], -280); p.vel.set(0, -5, -16); for (let i = 0; i < HZ * 1.2; i++) p.step(1 / HZ, { ...idle, steer: st }); return p; };
    const a = run(0.45), b = run(1);
    console.log('suave', a.speed, a.slip, 'fuerte', b.speed, b.slip, b.course);
    expect(a.speed).toBeGreaterThan(b.speed); expect(Math.abs(b.slip)).toBeGreaterThan(Math.abs(a.slip));
  });
  it('ningún árbol real se atraviesa, a cualquier velocidad y desde cualquier lado', () => {
    const near = planted.trees.filter((t) => Math.abs(t.x) < 200 && t.z < -60 && t.z > -1150 && t.s > 0.5);
    const p = new SkierPhysics(f, world);
    let n = 0, through = 0, noFall = 0, stuck = 0;
    const log: string[] = [];
    for (let k = 0; k < near.length; k += Math.floor(near.length / 600)) {
      const t = near[k], v = [6, 10, 16, 23, 29][n % 5], a = (n % 7 - 3) * 0.4, R = 0.25 * t.s + 0.27;
      const sx = t.x - Math.sin(a) * 1.6, sz = t.z + Math.cos(a) * 1.6;
      if (planted.trees.some((o) => o !== t && Math.hypot(o.x - sx, o.z - sz) < 1.5)) continue; // salida ocupada por otro árbol
      n++;
      p.reset(sx, sz, a); p.vel.set(Math.sin(a) * v, 0, -Math.cos(a) * v);
      p.struck = null; let min = 9, fell = false;
      for (let i = 0; i < HZ * 0.5; i++) { p.step(1 / HZ, idle); min = Math.min(min, Math.hypot(p.pos.x - t.x, p.pos.z - t.z)); fell ||= p.mode === 'fall'; }
      if (min < R - 0.02) through++;
      // por debajo de unos 4 m/s de golpe frontal solo frena, a propósito: a 6 m/s puede no haber caída
      if (!fell && v >= 10 && ((p as SkierPhysics).struck?.hard ?? 99) > 4.2) { noFall++; log.push(`v${v} a${a.toFixed(1)} s${t.s.toFixed(2)} min${min.toFixed(2)}`); }
      for (let i = 0; i < HZ * 13 && p.mode !== 'ski'; i++) p.step(1 / HZ, idle);
      if (p.mode !== 'ski' || !Number.isFinite(p.pos.x)) stuck++;
    }
    console.log('choques', n, 'atravesados', through, 'sin caída', noFall, 'sin levantarse', stuck, log.slice(0, 8));
    expect(n).toBeGreaterThan(300); expect(through).toBe(0); expect(noFall).toBe(0); expect(stuck).toBe(0);
  });

  it('choca con un árbol, cae y se recupera', () => {
    const [x] = pisteAt(-280);
    const p = new SkierPhysics(f, [{ x, z: -300, y: f.height(x, -300), r: 0.3, h: 10 }]);
    p.reset(x, -280); p.vel.set(0, -4, -14);
    let fell = false; for (let i = 0; i < HZ * 14; i++) { p.step(1 / HZ, idle); fell ||= p.mode === 'fall'; }
    expect(fell).toBe(true); expect(p.mode).not.toBe('fall');
  });
  it('los esquís saltan según la fuerza del golpe, nunca siempre', () => {
    const rate = (v: number) => { let one = 0, two = 0, poles = 0; const r = rng(Math.round(v * 10)); for (let i = 0; i < 600; i++) { const p = new SkierPhysics(f, []); p.dice = r; p.reset(pisteAt(-280)[0], -280); p.crash(v); const n = +p.lost[0] + +p.lost[1]; if (n === 1) one++; if (n === 2) two++; if (p.lostPoles) poles++; } return [one / 600, two / 600, poles / 600]; };
    const a = [4, 7, 11, 16, 25].map(rate); console.log('suelta', a.map((x) => x.map((y) => y.toFixed(2)).join('/')).join('  '));
    expect(a[0]).toEqual([0, 0, 0]); expect(a[1][0] + a[1][1]).toBeLessThan(0.02); expect(a[2][0]).toBeGreaterThan(0.2); expect(a[3][1]).toBeGreaterThan(0.25); expect(a[4][1]).toBeGreaterThan(0.6); expect(a[4][0] + a[4][1]).toBeLessThan(1);
  });
  it('con la camilla enganchada no se sueltan', () => { const p = new SkierPhysics(f, []); p.tight = true; p.dice = () => 0; p.reset(pisteAt(-280)[0], -280); p.crash(28); expect(p.lost).toEqual([false, false]); });
  it('sin esquís se levanta con su propia maniobra y acaba de pie donde estaba tendido', () => {
    for (const k of [0.1, 0.5, 0.7, 0.9]) { const p = new SkierPhysics(f, []); let n = 0; p.dice = () => (n++ === 0 ? 0 : k); p.reset(pisteAt(-280)[0], -280); p.vel.set(0, -2, -5); p.crash(24); expect(p.lost).toEqual([true, true]); p.rest = 1; while (p.mode !== 'getup') p.step(1 / HZ, idle); const x = p.pos.x, z = p.pos.z; let t = 0; while (p.mode === 'getup' && t < 9) { p.step(1 / HZ, idle); t += 1 / HZ; } expect(p.mode).toBe('ski'); expect(t).toBeGreaterThan(2.5); expect(Math.hypot(p.pos.x - x, p.pos.z - z)).toBeLessThan(1.3); }
  });
  it('salta y aterriza', () => {
    const p = new SkierPhysics(f, []);
    p.reset(pisteAt(-280)[0], -280); p.vel.set(0, -4, -12);
    let air = 0; for (let i = 0; i < HZ * 3; i++) { p.step(1 / HZ, { ...idle, jump: i < 60 }); if (p.mode === 'air') air += 1 / HZ; }
    console.log('salto', air); expect(air).toBeGreaterThan(0.35); expect(air).toBeLessThan(2); expect(p.mode).toBe('ski');
  });
});
