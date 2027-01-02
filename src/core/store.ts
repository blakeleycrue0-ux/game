/**
 * Almacén de partidas del dispositivo. Cada partida se guarda en tres huecos que rotan en IndexedDB: si el último se estropea
 * queda el anterior. Además se deja una copia inmediata en localStorage, que es lo único que llega a escribirse si el
 * navegador se cierra de golpe. Aquí nada sale del dispositivo; la copia de la cuenta va aparte, en core/account.ts.
 */
export type Kind = 'turno' | 'libre';
export interface Entry { format: 'alpine'; version: number; kind: Kind; when: number; label: string; sum: string; data: string }
export type Migration = (data: any) => any;
const DB = 'alpine', BOX = 'partidas', SLOTS = 3, MAX = 2_000_000;

/** Huella del contenido: descubre datos cortados o tocados, no pretende ser una firma. */
export function digest(s: string) {
  let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909); return (b >>> 0).toString(16).padStart(8, '0') + (a >>> 0).toString(16).padStart(8, '0');
}
export const pack = (version: number, kind: Kind, label: string, data: unknown, when = Date.now()): Entry => { const text = JSON.stringify(data); return { format: 'alpine', version, kind, when, label, sum: digest(text), data: text }; };

/** Abre una partida: comprueba forma y huella y la pone al día si es de una versión anterior. */
export function unpack(e: unknown, version: number, migrations: Record<number, Migration> = {}): unknown {
  const q = e as Entry; if (!q || q.format !== 'alpine' || typeof q.data !== 'string' || (q.kind !== 'turno' && q.kind !== 'libre') || !Number.isInteger(q.version) || q.version < 1 || !Number.isFinite(q.when)) throw new Error('Esto no es una partida de ALPINE.');
  if (q.version > version) throw new Error('La partida es de una versión más nueva del juego.'); if (digest(q.data) !== q.sum) throw new Error('La partida está dañada.');
  let d = JSON.parse(q.data); for (let v = q.version; v < version; v++) { const f = migrations[v]; if (!f) throw new Error('La partida es de una versión que ya no se puede leer.'); d = f(d); } return d;
}
/** Lee un archivo exportado. Solo datos: nunca se ejecuta nada de lo que trae. */
export function parse(text: string): Entry {
  if (text.length > MAX) throw new Error('El archivo es demasiado grande para ser una partida.'); let q: any; try { q = JSON.parse(text); } catch { throw new Error('El archivo no es una partida de ALPINE.'); }
  if (!q || typeof q !== 'object') throw new Error('El archivo no es una partida de ALPINE.'); return { format: q.format, version: q.version, kind: q.kind, when: q.when, label: String(q.label ?? '').slice(0, 80), sum: String(q.sum), data: q.data };
}

const ask = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
export class Store {
  private db: Promise<IDBDatabase | null>; private turn: Record<Kind, number> = { turno: 0, libre: 0 }; private chain: Promise<unknown> = Promise.resolve(); private epoch = 0;
  constructor() {
    this.db = new Promise((ok) => { try { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(BOX); r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); ok(r.result); }; r.onerror = r.onblocked = () => ok(null); } catch { ok(null); } });
  }
  private box(d: IDBDatabase, mode: IDBTransactionMode) { return d.transaction(BOX, mode).objectStore(BOX); }
  /** Escritura inmediata; cabe aunque la página se esté cerrando. */
  now(e: Entry) { try { localStorage.setItem(`mr.partida.${e.kind}`, JSON.stringify(e)); return true; } catch { return false; } }
  /** Guarda en el siguiente hueco. Devuelve si ha quedado escrita en algún sitio. */
  put(e: Entry): Promise<boolean> {
    const quick = this.now(e), epoch = this.epoch, job = this.chain.then(async () => {
      if (epoch !== this.epoch) return quick; const d = await this.db; if (!d) return quick;
      try { const t = d.transaction(BOX, 'readwrite'), k = `${e.kind}:${this.turn[e.kind]}`; this.turn[e.kind] = (this.turn[e.kind] + 1) % SLOTS; t.objectStore(BOX).put(e, k); await new Promise<void>((ok, no) => { t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error); }); return true; } catch { return quick; }
    }); this.chain = job; return job;
  }
  /** Todo lo guardado, de lo más nuevo a lo más viejo. */
  async all(): Promise<Entry[]> {
    const out: Entry[] = []; for (const k of ['turno', 'libre'] as const) try { const s = localStorage.getItem(`mr.partida.${k}`); if (s) out.push(JSON.parse(s)); } catch { /* copia ilegible: quedan las demás */ }
    const d = await this.db; if (d) try { const keys = await ask(this.box(d, 'readonly').getAllKeys()), vals = await ask(this.box(d, 'readonly').getAll()); const newest: Record<string, number> = {};
      vals.forEach((e: Entry, i) => { out.push(e); const [k, n] = String(keys[i]).split(':'); if (e?.when > (newest[k] ?? 0)) { newest[k] = e.when; this.turn[k as Kind] = (Number(n) + 1) % SLOTS; } }); } catch { /* sin IndexedDB */ }
    const seen = new Set<string>(); return out.filter((e) => e && typeof e === 'object' && Number.isFinite(e.when) && !seen.has(e.kind + e.when + e.sum) && seen.add(e.kind + e.when + e.sum)).sort((a, b) => b.when - a.when);
  }
  async clear(kind: Kind) {
    this.epoch++; try { localStorage.removeItem(`mr.partida.${kind}`); } catch { /* sin almacenamiento */ }
    const d = await this.db; if (d) await this.chain.then(() => { const b = this.box(d, 'readwrite'); return Promise.all([0, 1, 2].map((i) => ask(b.delete(`${kind}:${i}`)))); }).catch(() => {});
  }
  /** Pide al navegador que no borre las partidas por falta de espacio; puede negarse. */
  async keep() { try { return (await navigator.storage?.persist?.()) ?? false; } catch { return false; } }
}
