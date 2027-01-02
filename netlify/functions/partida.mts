/** Partida de la cuenta: leer, guardar y borrar. Solo la suya; el correo no pasa por aquí. */
import type { Config } from '@netlify/functions';
import { admin } from '@netlify/identity';
import { load, open, put, who, wipe } from '../lib/cuentas';
const H = { 'cache-control': 'no-store' }, say = (b: unknown, status = 200) => Response.json(b, { status, headers: H });
export default async (req: Request) => {
  const o = req.headers.get('origin'); if (o && o !== new URL(req.url).origin) return say({ error: 'origen' }, 403);
  let uid: string | null; try { uid = await who(req); } catch (e) { console.error(e); return say({ error: 'cuentas' }, 503); } if (!uid) return say({ error: 'sesion' }, 401);
  if (req.method === 'GET') return say((await load(uid)) ?? { rev: 0 });
  if (req.method === 'PUT') {
    const b = new Uint8Array(await req.arrayBuffer()); if (b.length > 700_000) return say({ error: 'tamaño' }, 413); const s = open(b), base = Number(req.headers.get('x-base')); if (!s || !Number.isInteger(base) || base < 0) return say({ error: 'partida' }, 400);
    const r = await put(uid, base, s); return 'clash' in r ? say(r.clash, 409) : say(r);
  }
  // borrar la cuenta: primero el usuario; si no se puede, su partida sigue intacta
  try { await admin.deleteUser(uid); } catch (e) { console.error('Borrar cuenta:', e); return say({ error: 'cuenta' }, 502); }
  await wipe(uid).catch(() => wipe(uid)); return say({ ok: true });
};
export const config: Config = { path: '/api/partida', method: ['GET', 'PUT', 'DELETE'], rateLimit: { windowSize: 60, windowLimit: 60, aggregateBy: ['ip', 'domain'] } };
