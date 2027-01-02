import { describe, expect, it } from 'vitest';
import { decide, explain } from '../src/core/account';
import { clean } from '../src/core/player';
const A = { sum: 'a' }, m = (uid: string, rev: number, sum: string) => ({ uid, rev, sum });
describe('partida local y partida de la cuenta', () => {
  it('sin nada a ningún lado, se empieza', () => expect(decide('u', null, null, 0)).toBe('nada'));
  it('cuenta nueva con partida de invitado: se pregunta, no se sube sola', () => expect(decide('u', null, A, 0)).toBe('preguntar-una'));
  it('ordenador nuevo: baja la de la cuenta', () => expect(decide('u', null, null, 4)).toBe('bajar'));
  it('dos partidas sin relación: elige la persona', () => expect(decide('u', null, A, 4)).toBe('preguntar-dos'));
  it('se siguió aquí: sube', () => expect(decide('u', m('u', 4, 'viejo'), A, 4)).toBe('subir'));
  it('se siguió en otro sitio: baja', () => expect(decide('u', m('u', 4, 'a'), A, 6)).toBe('bajar'));
  it('se siguió en los dos: elige la persona', () => expect(decide('u', m('u', 4, 'viejo'), A, 6)).toBe('preguntar-dos'));
  it('la partida de otra persona no se mezcla', () => { expect(decide('u', m('otra', 4, 'a'), A, 0)).toBe('apartar'); expect(decide('u', m('otra', 4, 'a'), A, 9)).toBe('apartar'); });
  it('todo igual: nada', () => expect(decide('u', m('u', 4, 'a'), A, 4)).toBe('nada'));
});
describe('textos', () => {
  it('explica los fallos sin jerga', () => { expect(explain({ status: 400, json: { msg: 'A user with this email address has already been registered' } })).toMatch(/Ya hay una cuenta/); expect(explain({ status: 400, json: { error: 'invalid_grant', error_description: 'No user found with that email, or password invalid.' } })).toMatch(/no son correctos/); expect(explain({ status: 404 })).toMatch(/no responde/); });
  it('limpia el nombre', () => { expect(clean('  Ana <b>\n Ruiz ')).toBe('Ana b Ruiz'); expect(clean('x'.repeat(50)).length).toBe(20); expect(clean('​ ')).toBe(''); });
});
