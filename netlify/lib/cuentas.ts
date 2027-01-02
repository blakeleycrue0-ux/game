/** Partidas en la nube. Una por cuenta, con número de revisión: nadie pisa lo que no ha visto. */
import { gunzipSync, gzipSync } from 'node:zlib';
import { getStore } from '@netlify/blobs';
import { digest, type Entry } from '../../src/core/store';
import { infoOf } from '../../src/game/resumen';
import { check, type Sure } from './ritmo';
import type { Info } from '../../src/core/account';

interface Save { rev: number; info: Info; entry: Entry; /** lo que el servidor da por bueno */ sure?: Sure }
const MAX = 2_000_000, box = () => getStore({ name: `${process.env.ALPINE_DATOS === 'uso' ? '' : 'pruebas-'}partidas`, consistency: 'strong' });

/** Pregunta al servidor de cuentas de quién es la sesión. */
export async function who(req: Request): Promise<string | null> {
  const a = req.headers.get('authorization') ?? ''; if (!/^Bearer [\w.-]{20,4000}$/.test(a)) return null;
  const r = await fetch(new URL('/.netlify/identity/user', process.env.ALPINE_CUENTAS ?? new URL(req.url).origin), { headers: { authorization: a }, signal: AbortSignal.timeout(6000) });
  if (r.status === 401 || r.status === 403 || r.status === 404) return null; if (!r.ok) throw new Error(`Cuentas: ${r.status}`); const u = (await r.json()) as { id?: string }; return typeof u.id === 'string' && /^[\w-]{8,64}$/.test(u.id) ? u.id : null;
}
export function open(body: Uint8Array): { entry: Entry; info: Info } | null {
  try {
    const q = JSON.parse(gunzipSync(body, { maxOutputLength: MAX }).toString()) as Entry; if (q.format !== 'alpine' || q.kind !== 'turno' || !Number.isInteger(q.version) || typeof q.data !== 'string' || digest(q.data) !== q.sum) return null;
    const entry: Entry = { format: 'alpine', version: q.version, kind: 'turno', when: Math.min(Number(q.when) || 0, Date.now()), label: String(q.label ?? '').slice(0, 80), sum: q.sum, data: q.data };
    return { entry, /* sale de la partida, no de lo que diga el navegador */ info: infoOf(entry) };
  } catch { return null; }
}
const read = async (key: string) => { const r = await box().getWithMetadata(key, { type: 'arrayBuffer' }); return r ? { etag: r.etag, save: JSON.parse(gunzipSync(Buffer.from(r.data)).toString()) as Save } : null; };
const zip = (s: Save) => { const b = gzipSync(JSON.stringify(s)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; };
export const load = async (uid: string) => (await read(`u/${uid}`))?.save ?? null;
/** Guarda si `base` es la revisión que hay. Si no, devuelve la que hay y no toca nada. */
export async function put(uid: string, base: number, s: { entry: Entry; info: Info }): Promise<{ rev: number } | { clash: { rev: number; info: Info } }> {
  const old = await read(`u/${uid}`), rev = old?.save.rev ?? 0; if (rev !== base) return { clash: { rev, info: old!.save.info } };
  // la que se sustituye por otra con menos recorrido se guarda aparte, por si fue sin querer
  if (old && old.save.info.xp > s.info.xp) await box().set(`previa/${uid}`, zip(old.save));
  const r = await box().set(`u/${uid}`, zip({ rev: rev + 1, ...s, sure: check(s.info, old?.save.sure) }), old ? { onlyIfMatch: old.etag! } : { onlyIfNew: true }); if (r && r.modified === false) { const now = (await load(uid))!; return { clash: { rev: now.rev, info: now.info } }; } return { rev: rev + 1 };
}
export const wipe = async (uid: string) => { await box().delete(`u/${uid}`); await box().delete(`previa/${uid}`); };
