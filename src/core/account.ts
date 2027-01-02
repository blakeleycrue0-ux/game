/**
 * Cuentas y partida en la nube. El correo y la contraseña los gestiona Netlify Identity: el juego ni los guarda ni los ve después.
 * Solo en la web publicada; la copia de un archivo se juega sin conexión y sin cuenta.
 */
import GoTrue, { type User } from 'gotrue-js';
import { clean, setName } from './player';
import type { Entry } from './store';
export interface Info { when: number; label: string; xp: number; credits: number; rank: string; jobs: number; level?: number; spent?: number; days?: number }
export interface Cloud { rev: number; info?: Info; entry?: Entry }
/** Qué copia se subió la última vez desde este navegador, y de quién es la partida que hay en él. */
export interface Mark { uid: string; rev: number; sum: string }
const MARK = 'mr.nube', KNOWN = 'mr.cuenta';
/** Mensajes para personas: qué ha pasado y qué hacer. */
export function explain(e: unknown): string {
  const q = e as { status?: number; json?: { msg?: string; error_description?: string; error?: string }; message?: string }, t = `${q?.json?.msg ?? ''} ${q?.json?.error_description ?? ''} ${q?.message ?? ''}`.toLowerCase();
  if (/already (been )?registered|already exists/.test(t)) return 'Ya hay una cuenta con ese correo. Inicia sesión.'; if (/not confirmed/.test(t)) return 'Falta confirmar el correo. Abre el enlace que te enviamos.';
  if (/no user found|invalid (password|grant|login)|invalid_grant/.test(t)) return 'El correo o la contraseña no son correctos.'; if (/signups? not allowed|disabled/.test(t)) return 'Ahora mismo no se pueden crear cuentas nuevas.'; if (/rate limit|too many|once every/.test(t) || q?.status === 429) return 'Demasiados intentos seguidos. Espera unos minutos.';
  if (/valid(ate)? email|email address|invalid format/.test(t)) return 'Ese correo no es válido.'; if (/expired|otp|token/.test(t)) return 'El enlace ha caducado. Pide otro.'; if (q?.status === 404 || (q?.status ?? 0) >= 500) return 'El servicio de cuentas no responde. Vuelve a intentarlo en un momento.'; return navigator.onLine === false ? 'Sin conexión. Comprueba la red y vuelve a intentarlo.' : 'No se ha podido conectar. Vuelve a intentarlo.';
}
const gz = async (s: string) => new Uint8Array(await new Response(new Blob([s]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());

class Account {
  readonly able = import.meta.env.MODE === 'production' && typeof location !== 'undefined' && /^https?:$/.test(location.protocol);
  private api = this.able ? new GoTrue({ APIUrl: `${location.origin}/.netlify/identity`, setCookie: false }) : null; user: User | null = null;
  get on() { return !!this.user; } get email() { return this.user?.email ?? ''; } get uid() { return this.user?.id ?? ''; } /** ya ha entrado alguna vez desde aquí */ get known() { try { return localStorage.getItem(KNOWN) === '1'; } catch { return false; } }
  private enter(u: User) { this.user = u; try { localStorage.setItem(KNOWN, '1'); } catch { /* sin almacenamiento */ } const n = clean(String((u.user_metadata as Record<string, unknown> | undefined)?.full_name ?? '')); if (n) setName(n); return u; }
  /** Recupera la sesión y atiende los enlaces de los correos. Devuelve qué hay que hacer a continuación. */
  async start(): Promise<'dentro' | 'fuera' | 'clave' | 'confirmada' | 'caducado'> {
    if (!this.api) return 'fuera'; const h = new URLSearchParams(location.hash.slice(1)), rec = h.get('recovery_token'), con = h.get('confirmation_token');
    if (rec || con) { history.replaceState(null, '', location.pathname + location.search); try { this.enter(rec ? await this.api.recover(rec, true) : await this.api.confirm(con!, true)); return rec ? 'clave' : 'confirmada'; } catch { return 'caducado'; } }
    const u = this.api.currentUser(); if (!u) return 'fuera'; this.user = u;
    // sin conexión se sigue dentro con la última sesión; si el servidor la rechaza, hay que volver a entrar
    try { await u.jwt(); } catch (e) { if ((e as { status?: number }).status && (e as { status: number }).status < 500) { u.clearSession(); this.user = null; return 'fuera'; } } return 'dentro';
  }
  async login(mail: string, pass: string) { return this.enter(await this.api!.login(mail.trim(), pass, true)); }
  /** Devuelve false si antes hay que confirmar el correo. */
  async signup(mail: string, pass: string, name: string) { const r = await this.api!.signup(mail.trim(), pass, { full_name: clean(name) }); if (!r.confirmed_at) return false; await this.login(mail, pass); return true; }
  forgot(mail: string) { return this.api!.requestPasswordRecovery(mail.trim()); }
  async password(p: string) { await this.user!.update({ password: p }); }
  rename(n: string) { const u = this.user; if (u) void u.update({ data: { full_name: clean(n) } }).catch(() => { /* se queda en este navegador */ }); }
  async logout() { const u = this.user; this.user = null; try { await u?.logout(); } catch { u?.clearSession(); } }
  get mark(): Mark | null { try { const m = JSON.parse(localStorage.getItem(MARK) ?? 'null'); return m && typeof m.uid === 'string' ? m : null; } catch { return null; } }
  set mark(m: Mark | null) { try { m ? localStorage.setItem(MARK, JSON.stringify(m)) : localStorage.removeItem(MARK); } catch { /* sin almacenamiento */ } }
  private async call(method: string, body?: Uint8Array<ArrayBuffer>, base?: number, last = false) {
    const t = await this.user!.jwt(); return fetch('/api/partida', { method, headers: { authorization: `Bearer ${t}`, ...(body ? { 'content-type': 'application/octet-stream', 'x-base': String(base) } : {}) }, body, keepalive: last && (body?.length ?? 0) < 60000, signal: last ? undefined : AbortSignal.timeout(15000) });
  }
  async fetch(): Promise<Cloud> { const r = await this.call('GET'); if (!r.ok) throw Object.assign(new Error(`Nube: ${r.status}`), { status: r.status }); return r.json(); }
  /** Sube una partida sobre la revisión `base`. Si en la nube hay otra más nueva, devuelve cuál y no la toca. */
  async send(e: Entry, base: number, last = false): Promise<{ rev: number } | { clash: Cloud }> {
    const uid = this.uid, r = await this.call('PUT', await gz(JSON.stringify(e)), base, last); if (r.status === 409) return { clash: await r.json() }; if (!r.ok) throw Object.assign(new Error(`Nube: ${r.status}`), { status: r.status });
    const { rev } = (await r.json()) as { rev: number }; if (this.uid === uid) this.mark = { uid, rev, sum: e.sum }; return { rev };
  }
  async erase() { const r = await this.call('DELETE'); if (!r.ok) throw Object.assign(new Error('borrar'), { status: r.status }); this.user?.clearSession(); this.user = null; this.mark = null; }
}
export const account = new Account();

/** Qué hacer al entrar, según lo que haya a cada lado. Lógica pura. */
export type Plan = 'nada' | 'subir' | 'bajar' | 'apartar' | 'preguntar-una' | 'preguntar-dos';
export function decide(uid: string, mark: Mark | null, local: { sum: string } | null, rev: number): Plan {
  if (local && mark && mark.uid !== uid) return 'apartar'; if (!local) return rev ? 'bajar' : 'nada';
  if (!mark) return rev ? 'preguntar-dos' : 'preguntar-una'; if (!rev) return 'subir';
  const same = local.sum === mark.sum; return rev === mark.rev ? (same ? 'nada' : 'subir') : same ? 'bajar' : 'preguntar-dos';
}
