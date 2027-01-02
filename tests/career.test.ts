import { describe, expect, it } from 'vitest';
import { Career, FROM, GEAR, MAX, PAY, PLACES, RANKS, SLOTS, levelOf, rankOf } from '../src/game/career';
import { PACE, check } from '../netlify/lib/ritmo';

describe('trayectoria', () => {
  it('paga cada hecho una sola vez, también tras cargar', () => {
    const c = new Career(); expect(c.award('1:0:3:rescate', 160, 'Rescate')).toMatchObject({ xp: 160, credits: 80, up: null, level: 2 }); expect(c.award('1:0:3:rescate', 160, 'Rescate')).toBeNull();
    const d = new Career(); d.restore(JSON.parse(JSON.stringify(c.save()))); expect(d.award('1:0:3:rescate', 160, 'Rescate')).toBeNull(); expect([d.xp, d.credits]).toEqual([160, 80]);
  });
  it('la curva sube siempre y va del 1 al 100', () => {
    for (let n = 2; n <= MAX; n++) { expect(FROM[n]).toBeGreaterThan(FROM[n - 1]); expect(levelOf(FROM[n])).toBe(n); expect(levelOf(FROM[n] - 1)).toBe(n - 1); } expect(levelOf(1e9)).toBe(100); expect(FROM[10]).toBeLessThan(2000); expect(FROM[100]).toBeGreaterThan(250000);
  });
  it('los rangos llegan en su nivel y se avisa', () => {
    for (const [n, r] of [[1, 0], [9, 0], [10, 1], [19, 1], [20, 2], [35, 3], [50, 4], [65, 5], [80, 6], [95, 7], [99, 7], [100, 8]]) expect(rankOf(n)).toBe(r);
    const c = new Career(), ups: string[] = []; for (let n = 2; n <= 100; n++) { const g = c.award(`r${n}`, FROM[n] - c.xp, 'x')!; expect(g.level).toBe(n); if (g.up) ups.push(g.up); } expect(ups).toEqual(RANKS.slice(1).map((r) => r.name)); expect(c.next).toBeNull(); expect(c.bar).toBeNull();
  });
  it('pide nivel y créditos, descuenta una vez y no deja usar lo ajeno', () => {
    const c = new Career(); expect(c.buy('esquis-1')).toBe(false); c.award('a', 200, 'x'); expect(c.buy('esquis-1')).toBe(true); expect(c.credits).toBe(20); expect(c.buy('esquis-1')).toBe(false); expect(c.credits).toBe(20); expect(c.wear('uniforme-3')).toBe(false); expect(c.using('esquis').id).toBe('esquis-1'); expect(c.why('uniforme-3')).toMatch(/nivel 35/);
  });
  it('sueldo: solo si se trabaja, una vez por jornada y más con el rango', () => {
    const c = new Career(); expect(c.wage()).toBeNull(); expect(c.close('j0')).toBeNull(); expect(c.credits).toBe(0);
    c.award('r', 100, 'x', 'rescues'); c.award('i', 40, 'x', 'inspections'); const w = c.wage()!; expect(w.total).toBe(PAY.base + PAY.rescue + PAY.inspection); const before = c.credits, saved = JSON.parse(JSON.stringify(c.save()));
    expect(c.close('j1')!.wage.total).toBe(w.total); expect(c.credits).toBe(before + w.total); expect(c.close('j1')).toBeNull(); c.award('r2', 10, 'x', 'rescues'); expect(c.close('j1')).toBeNull(); expect(c.credits).toBe(before + w.total + 5);
    const d = new Career(); d.restore(saved); expect(d.wage()!.total).toBe(w.total); expect(c.total.days).toBe(1);
  });
  it('repetir el mismo aviso da cada vez menos', () => { const c = new Career(); expect([c.worth('a'), c.worth('a'), c.worth('a'), c.worth('a'), c.worth('a'), c.worth('b')]).toEqual([1, 0.5, 0.25, 0.1, 0.1, 1]); });
  it('cada ranura tiene equipo de serie gratuito y un sitio donde cambiarse', () => {
    for (const s of Object.keys(SLOTS)) expect(GEAR.find((g) => g.slot === s)).toMatchObject({ cost: 0, level: 1 }); expect(new Set(GEAR.map((g) => g.id)).size).toBe(GEAR.length); expect(Object.values(PLACES).flat().sort()).toEqual(Object.keys(SLOTS).sort());
    for (const g of GEAR) for (const v of Object.values(g.feel ?? {})) expect(v).toBeGreaterThan(0.3), expect(v).toBeLessThanOrEqual(1.25); for (const g of GEAR) expect(g.feel?.top ?? 1).toBe(1);
  });
  it('partidas antiguas: conservan todo y nadie baja de categoría', () => {
    const c = new Career(); c.restore({ xp: 500, credits: 90, owned: ['esquis-1', 'casco-2'], worn: { casco: 'casco-2' }, paid: ['k'] }); expect(c.credits).toBe(90); expect(c.title).toBe('Patrullero'); expect(c.using('casco').id).toBe('casco-2'); expect(c.award('k', 5, 'x')).toBeNull();
    const d = new Career(); d.restore(JSON.parse(JSON.stringify(c.save()))); expect(d.xp).toBe(c.xp); d.restore({ xp: 100 }); expect(d.xp).toBe(100);
  });
  it('aguanta partidas estropeadas', () => {
    const c = new Career(); c.award('a', 50, 'x'); c.restore(undefined); expect([c.xp, c.credits]).toEqual([0, 0]); c.restore({ v: 2, xp: NaN, credits: -5, owned: ['no-existe', 'esquis-1'], worn: { esquis: 'uniforme-1', casco: 'casco-2' }, bike: 'moto-3', day: 'x', total: null } as never); expect([c.xp, c.credits]).toEqual([0, 0]); expect(c.using('casco').id).toBe('casco-0'); expect(c.using('esquis').id).toBe('esquis-0'); expect(c.bike).toBe('moto-0'); expect(c.day.rescues).toBe(0);
  });
});
describe('comprobación en el servidor', () => {
  const i = (xp: number, credits: number, spent = 0, days = 0) => ({ when: 0, label: '', rank: '', jobs: 0, xp, credits, spent, days });
  it('acepta jugar y no da por buena una subida imposible', () => {
    const a = check(i(500, 250), undefined, 0); expect(a).toEqual({ xp: 500, at: 0, ok: true }); expect(check(i(3000, 1500), a, 36e5).ok).toBe(true); const b = check(i(300000, 1000), a, 60e3); expect(b.ok).toBe(false); expect(b.xp).toBeLessThan(500 + PACE.burst + 200); expect(check(i(500, 999999), a, 36e5).ok).toBe(false);
  });
});
