/**
 * Voces. Cada frase es un archivo en src/assets/voces/ con el identificador de quién habla y qué dice (Docs/RADIO.md).
 * Un mensaje se busca primero entero y, si no está, frase a frase: así las mismas piezas sirven para muchos avisos.
 */
const files = import.meta.glob('../assets/voces/*.{mp3,m4a,ogg,wav}', { eager: true, query: '?inline', import: 'default' }) as Record<string, string>;
const times = Object.values(import.meta.glob('../assets/voces/duraciones.json', { eager: true, import: 'default' }) as Record<string, Record<string, number>>)[0] ?? {};
const byId = Object.fromEntries(Object.entries(files).map(([k, v]) => [k.split('/').pop()!.replace(/\.\w+$/, ''), v]));
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** quién + huella del texto: `central_1x9k2f` */
export function voiceId(who: string, text: string) { let h = 2166136261; for (const c of plain(text)) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return `${plain(who).replace(/ /g, '-')}_${h.toString(36)}`; }
export const sentences = (t: string) => t.match(/[^.!?]+[.!?]*/g)?.map((s) => s.trim()).filter((s) => plain(s)) ?? [];
export interface Clip { url: string; sec: number }
/** pausa entre frases de un mismo mensaje */ export const BREATH = 0.17;
/** frases dichas en esta sesión que no tienen voz (pruebas) */ export const missing = new Set<string>();
export function clips(who: string, text: string): { list: Clip[]; full: boolean; sec: number } {
  const get = (t: string): Clip | null => { const id = voiceId(who, t), url = byId[id]; return url ? { url, sec: times[id] ?? 1 + t.length * 0.062 } : null; };
  const one = get(text); if (one) return { list: [one], full: true, sec: one.sec };
  const all = sentences(text), list: Clip[] = []; for (const s of all) { const c = get(s); if (c) list.push(c); else missing.add(`${who}: ${s}`); }
  return { list, full: list.length === all.length && list.length > 0, sec: list.reduce((a, c) => a + c.sec + BREATH, -BREATH) };
}
/** `data:` a bytes sin pasar por la red: algunas páginas no permiten pedir direcciones `data:` */
export function bytes(url: string): ArrayBuffer { const s = atob(url.slice(url.indexOf(',') + 1)), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b.buffer; }
