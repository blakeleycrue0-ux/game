/** Nombre del patrullero: opcional, se queda en este navegador y solo se enseña en su ficha. */
const KEY = 'mr.nombre';
export const MAX = 20;
/** Quita lo que no es texto normal y recorta. Vacío: sigue siendo invitado. */
export const clean = (s: string) => [...s.normalize('NFC').replace(/[\p{C}<>]/gu, '').replace(/\s+/g, ' ').trim()].slice(0, MAX).join('').trim();
export const getName = () => { try { return clean(localStorage.getItem(KEY) ?? ''); } catch { return ''; } };
export const setName = (s: string) => { const n = clean(s); try { n ? localStorage.setItem(KEY, n) : localStorage.removeItem(KEY); } catch { /* sin almacenamiento */ } return n; };
