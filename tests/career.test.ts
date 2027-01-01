import { describe, expect, it } from 'vitest';
import { Career, GEAR, RANKS, SLOTS } from '../src/game/career';

describe('trayectoria', () => {
  it('paga cada hecho una sola vez, también tras cargar', () => {
    const c = new Career(); expect(c.award('1:0:3:rescate', 160, 'Rescate')).toMatchObject({ xp: 160, credits: 80, up: null }); expect(c.award('1:0:3:rescate', 160, 'Rescate')).toBeNull();
    const d = new Career(); d.restore(JSON.parse(JSON.stringify(c.save()))); expect(d.award('1:0:3:rescate', 160, 'Rescate')).toBeNull(); expect([d.xp, d.credits]).toEqual([160, 80]);
  });
  it('sube de rango en orden y avisa', () => {
    const c = new Career(); expect(c.title).toBe('Rescatista en prácticas'); let ups: string[] = []; for (let i = 0; i < 90; i++) { const g = c.award(`r${i}`, 100, 'x'); if (g?.up) ups.push(g.up); } expect(ups).toEqual(RANKS.slice(1).map((r) => r.name)); expect(c.next).toBeNull();
  });
  it('pide rango y créditos, descuenta una vez y no deja usar lo ajeno', () => {
    const c = new Career(); expect(c.buy('esquis-1')).toBe(false); c.award('a', 200, 'x'); expect(c.buy('esquis-1')).toBe(true); expect(c.credits).toBe(20); expect(c.buy('esquis-1')).toBe(false); expect(c.credits).toBe(20); expect(c.wear('uniforme-3')).toBe(false); expect(c.using('esquis').id).toBe('esquis-1'); expect(c.why('uniforme-3')).toMatch(/especialista/);
  });
  it('cada ranura tiene equipo de serie gratuito', () => { for (const s of Object.keys(SLOTS)) expect(GEAR.find((g) => g.slot === s)).toMatchObject({ cost: 0, rank: 0 }); expect(new Set(GEAR.map((g) => g.id)).size).toBe(GEAR.length); });
  it('aguanta partidas antiguas o estropeadas', () => {
    const c = new Career(); c.award('a', 50, 'x'); c.restore(undefined); expect([c.xp, c.credits]).toEqual([0, 0]); c.restore({ xp: NaN, credits: -5, owned: ['no-existe', 'esquis-1'], worn: { esquis: 'uniforme-1', casco: 'casco-2' } } as never); expect([c.xp, c.credits]).toEqual([0, 0]); expect(c.using('casco').id).toBe('casco-0'); expect(c.using('esquis').id).toBe('esquis-0');
  });
});
