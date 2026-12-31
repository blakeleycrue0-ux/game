/** Voces de radio opcionales. Basta con dejar archivos en src/assets/voces/ con el identificador de la frase (Docs/RADIO.md). */
const files = import.meta.glob('../assets/voces/*.{mp3,m4a,ogg,wav}', { eager: true, query: '?inline', import: 'default' }) as Record<string, string>;
const byId = Object.fromEntries(Object.entries(files).map(([k, v]) => [k.split('/').pop()!.replace(/\.\w+$/, ''), v]));
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** quién + huella del texto: `central_1x9k2f` */
export function voiceId(who: string, text: string) { let h = 2166136261; for (const c of plain(text)) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return `${plain(who).replace(/ /g, '-')}_${h.toString(36)}`; }
export const voiceUrl = (who: string, text: string): string | undefined => byId[voiceId(who, text)];
