import { describe, expect, it } from 'vitest';
import { Air, PRIO, type Line } from '../src/core/air';
import { sentences, voiceId } from '../src/core/voices';
import { caseAt, CASES, MISSIONS } from '../src/game/missions';
import { Board, EVERY, PATIENCE, RATES, room, wait } from '../src/game/ops';

const line = (text: string, prio: number, ask = false): Line => ({ who: 'Central', text, way: 'near', prio, ask });
const radio = (sec = 2) => { const heard: string[] = []; let cut = 0; const a = new Air(() => sec, (l) => heard.push(l.text), () => { cut++; }); return { a, heard, cuts: () => cut, run: (t: string | number) => { for (let i = 0; i < Number(t) * 20; i++) a.tick(0.05); } }; };

describe('turno de palabra', () => {
  it('nunca hablan dos a la vez y se respeta el orden', () => {
    const { a, heard, run } = radio(); a.push(line('uno', PRIO.mision)); a.push(line('dos', PRIO.mision)); a.push(line('tres', PRIO.mision));
    expect(heard).toEqual(['uno']); run(1); expect(heard).toEqual(['uno']); run(1.6); expect(heard).toEqual(['uno', 'dos']); run(3); expect(heard).toEqual(['uno', 'dos', 'tres']);
  });
  it('lo importante pasa delante de lo que espera', () => { const { a, heard, run } = radio(); a.push(line('a', PRIO.equipos)); a.push(line('b', PRIO.equipos)); a.push(line('c', PRIO.mision)); run(8); expect(heard).toEqual(['a', 'c', 'b']); });
  it('una emergencia corta el mensaje en curso, que se repite una sola vez', () => {
    const { a, heard, cuts, run } = radio(); a.push(line('normal', PRIO.mision)); run(0.5); a.push(line('crítico', PRIO.critica)); expect(cuts()).toBe(1); expect(heard).toEqual(['normal', 'crítico']);
    run(3); expect(heard).toEqual(['normal', 'crítico', 'normal']); a.push(line('otro', PRIO.critica)); run(8); expect(heard).toEqual(['normal', 'crítico', 'normal', 'otro']);
  });
  it('dos mensajes críticos no se cortan entre sí', () => { const { a, heard, cuts, run } = radio(); a.push(line('x', PRIO.critica)); a.push(line('y', PRIO.critica)); expect(cuts()).toBe(0); run(5); expect(heard).toEqual(['x', 'y']); });
  it('la charla de fondo no hace cola ni se repite', () => { const { a, heard, run } = radio(); a.push(line('m', PRIO.mision)); expect(a.push(line('charla', PRIO.charla))).toBe(false); run(5); expect(heard).toEqual(['m']); a.push(line('charla', PRIO.charla)); a.push(line('ya', PRIO.critica)); run(6); expect(heard).toEqual(['m', 'charla', 'ya']); });
  it('un mensaje de equipos viejo caduca', () => { const { a, heard, run } = radio(50); a.push(line('largo', PRIO.critica)); a.push(line('viejo', PRIO.equipos)); run(30); a.push(line('largo2', PRIO.critica)); run(80); expect(heard).toEqual(['largo', 'largo2']); });
});

describe('voces', () => {
  it('divide en frases sin perder texto y con identificador estable', () => { expect(sentences('Patrulla Alfa, aquí Central. ¿Lo haces tú? ¡Aquí!')).toEqual(['Patrulla Alfa, aquí Central.', '¿Lo haces tú?', '¡Aquí!']); expect(voiceId('Tú', 'Alfa recibido.')).toBe(voiceId('Tú', 'alfa recibido')); });
});

describe('incidencias', () => {
  const m = (i: number) => caseAt(i, -300 - i * 90, 0.4);
  it('una nueva no sustituye a otra', () => { const b = new Board(), a = b.open(MISSIONS[0], '9:00'), c = b.open(MISSIONS[4], '9:01'); b.set(a, 'EN CAMINO', 'Alfa'); b.set(c, 'ASIGNADA', 'Bravo'); expect(a.id).not.toBe(c.id); expect([a.state, c.state]).toEqual(['EN CAMINO', 'ASIGNADA']); expect(b.of('Alfa')).toBe(a); expect(b.of('Bravo')).toBe(c); expect(b.active[0]).toBe(c); });
  it('guarda el historial de estados con hora y equipo', () => { const b = new Board(), a = b.open(m(0), '9:00'); for (const s of ['ASIGNADA', 'EN CAMINO', 'EN ATENCIÓN', 'EVACUACIÓN', 'RESUELTA'] as const) { b.tick(5); b.set(a, s, 'Bravo'); } expect(a.log.map((q) => q.state)).toEqual(['PENDIENTE', 'ASIGNADA', 'EN CAMINO', 'EN ATENCIÓN', 'EVACUACIÓN', 'RESUELTA']); expect(a.log.at(-1)!.t).toBe(25); expect(b.active).toHaveLength(0); });
  it('sin atender empeora; una leve se cierra sola', () => { const b = new Board(), med = b.open(m(0), ''), low = b.open(m(2), ''); expect([med.prio, low.prio]).toEqual(['media', 'baja']); const ev: string[] = []; for (let i = 0; i < 600; i++) ev.push(...b.tick(1).map((e) => `${e.kind}:${e.inc.id}:${e.inc.prio}`)); expect(ev).toEqual([`cancela:${low.id}:baja`, `empeora:${med.id}:alta`, `empeora:${med.id}:máxima`]); expect(low.state).toBe('CANCELADA'); expect(PATIENCE.máxima).toBe(Infinity); });
  it('mientras la atienden no empeora', () => { const b = new Board(), a = b.open(m(0), ''); b.set(a, 'EN CAMINO', 'Charlie'); for (let i = 0; i < 2000; i++) expect(b.tick(1)).toEqual([]); expect(a.prio).toBe('media'); });
  it('el ritmo cambia la espera y nunca baja del mínimo', () => { for (const r of [0, 0.5, 1]) { expect(wait(RATES.tranquila.every, 0, 2, r)).toBeGreaterThan(wait(RATES.normal.every, 0, 2, r)); expect(wait(RATES.normal.every, 0, 2, r)).toBeGreaterThan(wait(RATES.intensa.every, 0, 2, r)); expect(wait(1, 0, 2, r)).toBeGreaterThanOrEqual(EVERY.min * 0.8); } });
  it('con más incidencias abiertas o sin equipos se espera más', () => { expect(wait(150, 2, 2, 0.5)).toBeGreaterThan(wait(150, 0, 2, 0.5)); expect(wait(150, 1, 0, 0.5)).toBeGreaterThan(wait(150, 1, 1, 0.5)); expect(room('tranquila', 2, 0)).toBe(false); expect(room('intensa', 2, 0)).toBe(true); expect(room('intensa', 2, 2)).toBe(false); });
  it('los avisos sueltos cubren las cuatro prioridades', () => { expect(new Set(CASES.map((c) => c.prio)).size).toBe(4); });
});
