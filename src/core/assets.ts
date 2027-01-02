/**
 * Archivos grandes del juego. En la web se piden aparte (y el navegador los guarda); en la versión de un solo archivo
 * vienen dentro como `data:`. El resto del código no nota la diferencia.
 */
const got = new Map<string, Uint8Array>();
/** `data:` a bytes sin pasar por la red: algunas páginas no permiten pedir direcciones `data:` */
const inner = (url: string) => { const s = atob(url.slice(url.indexOf(',') + 1)), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; };
/** Bytes de un archivo. Si la red falla, lo intenta dos veces más antes de rendirse. */
export async function bytes(url: string): Promise<Uint8Array<ArrayBuffer>> {
  if (url.startsWith('data:')) return inner(url);
  for (let i = 0; ; i++) try { const r = await fetch(url); if (!r.ok) throw new Error(`${r.status} al pedir ${url.split('/').pop()}`); return new Uint8Array(await r.arrayBuffer()); } catch (e) { if (i >= 2) throw e; await new Promise((ok) => setTimeout(ok, 600 * (i + 1))); }
}
export const feed = (name: string, b: Uint8Array) => { got.set(name, b); };
/** Lo que necesita quien construye el mundo sin poder esperar: hay que haberlo traído antes con `pull`. */
export const need = (name: string) => { const b = got.get(name); if (!b) throw new Error(`Falta cargar «${name}»`); return b; };
export const pull = async (name: string, url: string) => { if (!got.has(name)) feed(name, await bytes(url)); };
