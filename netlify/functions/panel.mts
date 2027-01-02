/** Panel privado. La clave vive en la variable secreta ALPINE_PANEL; aquí solo se compara. */
import type { Config } from '@netlify/functions';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { day, daysBack, summary } from '../lib/datos';
import { page } from '../lib/pagina';
const key = () => process.env.ALPINE_PANEL ?? '', ok = () => key().length >= 20, LIFE = 30 * 86400, NAME = '__Host-panel';
const same = (a: string, b: string) => timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());
const sign = (t: string) => createHmac('sha256', key()).update(`panel.${t}`).digest('base64url');
const inside = (req: Request) => { const v = (req.headers.get('cookie') ?? '').split(/;\s*/).find((c) => c.startsWith(`${NAME}=`))?.slice(NAME.length + 1) ?? '', [t, s] = v.split('.'); return ok() && !!s && /^\d+$/.test(t) && Number(t) > Date.now() / 1000 && same(s, sign(t)); };
const base = { 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow', 'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'" };
const html = (b: string, status = 200, more: Record<string, string> = {}) => new Response(b, { status, headers: { ...base, 'content-type': 'text/html; charset=utf-8', ...more } });
export default async (req: Request) => {
  const u = new URL(req.url);
  if (req.method === 'POST') {
    const o = req.headers.get('origin'); if (o && o !== u.origin) return html(page('login', 'No se ha podido entrar.'), 403);
    const f = new URLSearchParams((await req.text()).slice(0, 2000)); if (f.has('salir')) return new Response(null, { status: 303, headers: { ...base, location: '/panel', 'set-cookie': `${NAME}=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Strict` } });
    if (!ok()) return html(page('login', 'El panel no tiene clave configurada.'), 503); if (!same((f.get('clave') ?? '').trim(), key())) return html(page('login', 'Esa clave no es correcta.'), 401);
    const t = String(Math.floor(Date.now() / 1000) + LIFE); return new Response(null, { status: 303, headers: { ...base, location: '/panel', 'set-cookie': `${NAME}=${t}.${sign(t)}; Path=/; Max-Age=${LIFE}; Secure; HttpOnly; SameSite=Strict` } });
  }
  if (!inside(req)) return u.pathname.endsWith('/datos') ? Response.json({ error: 'Hace falta entrar' }, { status: 401, headers: base }) : html(page('login'), 401);
  if (!u.pathname.endsWith('/datos')) return html(page('panel'));
  const n = [1, 7, 30, 90].find((d) => d === Number(u.searchParams.get('dias'))) ?? 7, list = Array.from({ length: n }, (_, i) => daysBack(n - 1 - i));
  const rows = []; for (const d of list) rows.push({ day: d, rows: await day(d) }); return Response.json(summary(rows), { headers: base });
};
export const config: Config = { path: ['/panel', '/panel/datos'], method: ['GET', 'POST'], rateLimit: { windowSize: 60, windowLimit: 30, aggregateBy: ['ip', 'domain'] } };
