/** Estadísticas de ALPINE: validar lo que llega, guardarlo por día y resumirlo para el panel. */
import { getStore } from '@netlify/blobs';

const EVENTS = ['game_loaded', 'play_clicked', 'session_started', 'guest_started', 'game_continued', 'signup_completed', 'login_completed', 'save_completed', 'mission_started', 'mission_completed', 'first_rescue_completed', 'level_up', 'vehicle_unlocked', 'session_ended', 'game_error'] as const;
type Ev = (typeof EVENTS)[number];
/** `at`: primera noticia en el servidor. `up`: última. */
export interface Row { id: string; sid: string; n: number; first: string; at: number; up: number; c: Partial<Record<Ev, number>>; play: number; load: number; dev: string; nav: string; from: string; miss: Record<string, number>; err: string[]; ver: string }

/** Solo el despliegue publicado escribe en los datos buenos; las vistas previas y las pruebas van aparte. */
export const store = () => getStore({ name: process.env.ALPINE_DATOS ?? 'uso-pruebas', consistency: 'strong' });
export const KEEP = 395;
/** Día en Madrid. */
export const dayOf = (t: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);
export const daysBack = (n: number, t = Date.now()) => dayOf(t - n * 864e5);

const DEV = ['móvil', 'tableta', 'ordenador'], NAV = ['dentro de otra app', 'Edge', 'Samsung', 'Opera', 'Firefox', 'Chrome', 'Safari', 'otro'], FROM = ['TikTok', 'Instagram', 'Facebook', 'YouTube', 'Google', 'WhatsApp', 'Reddit', 'Discord', 'directo', 'otra web'];
const ID = /^[0-9a-f-]{32,36}$/, int = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(0, Math.round(v))) : 0);
const one = (v: unknown, list: string[]) => (typeof v === 'string' && list.includes(v) ? v : list[list.length - 1]);
/** Acepta solo lo que se conoce; lo demás se descarta. */
export function check(b: unknown, now = Date.now()): Row | null {
  if (!b || typeof b !== 'object') return null; const r = b as Record<string, unknown>;
  if (r.v !== 1 || typeof r.id !== 'string' || !ID.test(r.id) || typeof r.sid !== 'string' || !ID.test(r.sid)) return null;
  const c: Row['c'] = {}; if (r.c && typeof r.c === 'object') for (const k of EVENTS) { const v = int((r.c as Record<string, unknown>)[k], 5000); if (v) c[k] = v; }
  const miss: Record<string, number> = {}; if (r.miss && typeof r.miss === 'object') for (const [k, v] of Object.entries(r.miss).slice(0, 30)) if (/^[a-z0-9_-]{1,24}$/i.test(k)) miss[k] = int(v, 500);
  const t = dayOf(now), first = typeof r.first === 'string' && /^20\d\d-\d\d-\d\d$/.test(r.first) && r.first <= t ? r.first : t;
  return { id: r.id, sid: r.sid, n: int(r.n, 1e6), first, at: now, up: now, c, play: int(r.play, 86400), load: int(r.load, 600000), dev: one(r.dev, DEV), nav: one(r.nav, NAV), from: one(r.from, FROM), miss, err: Array.isArray(r.err) ? r.err.filter((e) => typeof e === 'string').slice(0, 5).map((e: string) => e.replace(/[\p{C}<>]/gu, '').slice(0, 140)) : [], ver: typeof r.ver === 'string' && /^[\w.-]{1,16}$/.test(r.ver) ? r.ver : '' };
}

/** Una ficha por sesión. El resumen es acumulado: el que llega tarde o repetido no cambia nada. */
export async function put(r: Row) {
  const s = store(); let key = `s/${dayOf(r.at)}/${r.sid}`, old = (await s.get(key, { type: 'json' })) as Row | null;
  // una sesión que cruza la medianoche sigue en el día en que empezó
  if (!old && r.n > 1) { const y = `s/${daysBack(1, r.at)}/${r.sid}`, o = (await s.get(y, { type: 'json' })) as Row | null; if (o) { key = y; old = o; } }
  if (old) { if (old.n >= r.n || old.id !== r.id) return; r.at = old.at; if (r.first > old.first) r.first = old.first; }
  // nadie juega más tiempo del que ha pasado desde que llegó
  r.play = Math.min(r.play, Math.round((r.up - r.at) / 1000) + 300); await s.setJSON(key, r);
}

const many = async <T, R>(list: T[], f: (v: T) => Promise<R>, k = 20) => { const out: R[] = []; for (let i = 0; i < list.length; i += k) out.push(...(await Promise.all(list.slice(i, i + k).map(f)))); return out; };
const loose = async (day: string) => { const s = store(), { blobs } = await s.list({ prefix: `s/${day}/` }); return (await many(blobs, async (b) => (await s.get(b.key, { type: 'json' })) as Row | null)).filter((r): r is Row => !!r); };
export async function day(d: string): Promise<Row[]> { const packed = (await store().get(`d/${d}`, { type: 'json' })) as Row[] | null, rest = await loose(d); if (!packed) return rest; const seen = new Map(packed.map((r) => [r.sid, r])); for (const r of rest) if ((seen.get(r.sid)?.n ?? -1) < r.n) seen.set(r.sid, r); return [...seen.values()]; }
/** Cierra los días pasados en un solo archivo y borra lo que pasa del plazo. */
export async function close(now = Date.now()) {
  const s = store(), { blobs } = await s.list({ prefix: 's/' }), open = daysBack(1, now), days = new Set(blobs.map((b) => b.key.split('/')[1]).filter((d) => d < open)); let n = 0;
  for (const d of days) { const rows = await day(d); await s.setJSON(`d/${d}`, rows); const back = (await s.get(`d/${d}`, { type: 'json' })) as Row[] | null; if (back?.length !== rows.length) continue; await many(blobs.filter((b) => b.key.startsWith(`s/${d}/`)), (b) => s.delete(b.key)); n++; }
  const limit = daysBack(KEEP, now), { blobs: old } = await s.list({ prefix: 'd/' }); for (const b of old) if (b.key.slice(2) < limit) await s.delete(b.key); return n;
}

/** segundos de juego a partir de los que una visita es un jugador */ export const REAL = 30;
const median = (v: number[]) => { const q = [...v].sort((a, b) => a - b), k = q.length >> 1; return q.length ? (q.length % 2 ? q[k] : (q[k - 1] + q[k]) / 2) : 0; };
const tally = (v: string[]) => Object.entries(v.reduce<Record<string, number>>((o, k) => { o[k] = (o[k] ?? 0) + 1; return o; }, {})).sort((a, b) => b[1] - a[1]);
const sum = (R: Row[], k: Ev) => R.reduce((a, r) => a + (r.c[k] ?? 0), 0), ids = (R: Row[]) => new Set(R.map((r) => r.id));
export function summary(byDay: { day: string; rows: Row[] }[], now = Date.now()) {
  const R = byDay.flatMap((d) => d.rows), today = dayOf(now), started = R.filter((r) => r.c.session_started), real = R.filter((r) => r.play >= REAL), people = ids(R), players = ids(real);
  const on = new Map<string, Set<string>>(); for (const { day: d, rows } of byDay) for (const r of rows) if (r.play >= REAL) (on.get(r.id) ?? on.set(r.id, new Set()).get(r.id)!).add(d);
  // vuelven otro día: solo cuentan quienes ya han tenido un día siguiente para hacerlo
  const from = byDay[0]?.day ?? today, fresh = new Map<string, string>(); for (const r of real) if (r.first >= from && r.first < today) fresh.set(r.id, r.first); const back = [...fresh].filter(([id, f]) => [...on.get(id)!].some((d) => d > f)).length;
  const person = (f: (r: Row) => boolean) => ids(R.filter(f)).size, done = new Map<string, number>(); for (const r of R) done.set(r.id, (done.get(r.id) ?? 0) + (r.c.mission_completed ?? 0));
  const miss: Record<string, number> = {}; for (const r of R) for (const [k, v] of Object.entries(r.miss)) miss[k] = (miss[k] ?? 0) + v;
  return {
    now: now, from, to: today, live: R.filter((r) => now - r.up < 180e3 && !r.c.session_ended).length, recent: R.filter((r) => now - r.up < 1800e3).length,
    visits: R.length, people: people.size, players: players.size, started: started.length, continued: R.filter((r) => r.c.game_continued).length, accounts: sum(R, 'signup_completed'), logins: sum(R, 'login_completed'), rescues: sum(R, 'mission_completed'),
    play: { median: Math.round(median(started.map((r) => r.play))), total: R.reduce((a, r) => a + r.play, 0) }, load: Math.round(median(R.filter((r) => r.load).map((r) => r.load))),
    left: R.filter((r) => !r.c.session_started && now - r.up > 180e3).length, blocked: R.filter((r) => r.c.game_error && !r.c.game_loaded).length, back: { of: fresh.size, n: back },
    funnel: [['Abren la página', people.size], ['Termina de cargar', person((r) => !!r.c.game_loaded)], ['Pulsan jugar', person((r) => !!r.c.play_clicked || !!r.c.session_started)], ['Empiezan una partida', person((r) => !!r.c.session_started)], [`Juegan ${REAL} segundos o más`, players.size], ['Atienden una misión', person((r) => !!r.c.mission_started)], ['Completan una misión', [...done.values()].filter((n) => n > 0).length], ['Completan más de una', [...done.values()].filter((n) => n > 1).length]] as [string, number][],
    days: byDay.map((d) => ({ day: d.day, people: ids(d.rows).size, players: ids(d.rows.filter((r) => r.play >= REAL)).size, minutes: Math.round(d.rows.reduce((a, r) => a + r.play, 0) / 60), rescues: sum(d.rows, 'mission_completed') })),
    dev: tally(R.map((r) => r.dev)), nav: tally(R.map((r) => r.nav)), src: tally(R.map((r) => r.from)), miss: Object.entries(miss).sort((a, b) => b[1] - a[1]), levels: sum(R, 'level_up'), vehicles: sum(R, 'vehicle_unlocked'),
    errors: Object.values(R.flatMap((r) => r.err.map((e) => ({ e, r }))).reduce<Record<string, { text: string; n: number; last: number; nav: string; stop: number }>>((o, { e, r }) => { const q = (o[e] ??= { text: e, n: 0, last: 0, nav: '', stop: 0 }); q.n++; if (!r.c.game_loaded) q.stop++; if (r.up > q.last) { q.last = r.up; q.nav = `${r.nav}, ${r.dev}`; } return o; }, {})).sort((a, b) => b.last - a.last).slice(0, 20),
  };
}
export type Summary = ReturnType<typeof summary>;
