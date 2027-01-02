/** Recibe el resumen anónimo de una sesión. No guarda la dirección IP ni el navegador completo. */
import type { Config } from '@netlify/functions';
import { check, put } from '../lib/datos';
const none = (status: number) => new Response(null, { status, headers: { 'cache-control': 'no-store' } });
export default async (req: Request) => {
  const from = req.headers.get('origin'); if (from && from !== new URL(req.url).origin) return none(403);
  if (/bot|crawl|spider|preview|headless|lighthouse/i.test(req.headers.get('user-agent') ?? '') && !process.env.ALPINE_LOCAL) return none(204);
  const text = await req.text(); if (text.length > 4096) return none(413);
  let b: unknown; try { b = JSON.parse(text); } catch { return none(400); }
  const r = check(b); if (!r) return none(400);
  try { await put(r); } catch (e) { console.error('Estadísticas:', e); return none(503); } return none(204);
};
export const config: Config = { path: '/api/e', method: 'POST', rateLimit: { windowSize: 60, windowLimit: 40, aggregateBy: ['ip', 'domain'] } };
