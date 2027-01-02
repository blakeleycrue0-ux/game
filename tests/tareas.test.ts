import { describe, expect, it } from 'vitest';
import { CASES, CHANCE, MISSIONS, OPS, draw, inHours, kindFor } from '../src/game/missions';
const rnd = (s: number) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
describe('reparto de avisos', () => {
  it('hay veinte categorías distintas o más', () => { const t = new Set([...MISSIONS.map((m) => m.title), ...CASES.map((c) => c.title)]); expect(t.size).toBeGreaterThanOrEqual(20); });
  it('de día salen todas las de día y nunca las de noche', () => { const s = new Set<number>(); for (let n = 0; n < 60; n++) s.add(kindFor(n, 12, () => true)); for (const k of s) expect(inHours(CASES[k].hours, 12)).toBe(true); expect(s.size).toBe(CASES.filter((c) => inHours(c.hours, 12)).length); });
  it('de noche hay rescates y ninguno fuera de horario', () => { const s = new Set<number>(); for (let n = 0; n < 60; n++) s.add(kindFor(n, 21, () => true)); expect(s.size).toBeGreaterThan(0); for (const k of s) expect(inHours(CASES[k].hours, 21)).toBe(true); });
  it('no repite seguido', () => { for (let n = 0; n < 60; n++) expect(kindFor(n, 12, () => true)).not.toBe(kindFor(n + 1, 12, () => true)); });
  it('respeta lo que no se puede', () => { for (let n = 0; n < 60; n++) expect(CASES[kindFor(n, 12, (i) => !CASES[i].job)].job).toBeUndefined(); });
});
describe('operaciones especiales', () => {
  it('son cinco y se sortean una vez por jornada, un 5 % entre todas', () => { expect(OPS.length).toBe(5); expect(CHANCE).toBe(0.05); const r = rnd(7), N = 200000, c: Record<string, number> = {}; let k = 0; for (let i = 0; i < N; i++) { const d = draw(r); if (d.op) { k++; c[d.op] = (c[d.op] ?? 0) + 1; const o = OPS.find((q) => q.op === d.op)!; expect(d.at).toBeGreaterThanOrEqual(o.from); expect(d.at).toBeLessThanOrEqual(o.to); expect(d.state).toBe('espera'); } } expect(k / N).toBeGreaterThan(0.047); expect(k / N).toBeLessThan(0.053); expect(Object.keys(c).length).toBe(5); for (const v of Object.values(c)) expect(v / k).toBeGreaterThan(0.17); });
  it('la hora no es fija', () => { const r = rnd(3), h = new Set<string>(); while (h.size < 20) { const d = draw(r); if (d.op) h.add(d.at.toFixed(2)); } expect(h.size).toBe(20); });
});
