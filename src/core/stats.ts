/**
 * Estadísticas de uso, propias y anónimas. Cada sesión envía un resumen acumulado a `/api/e`; repetirlo no cuenta dos veces.
 * Nunca se envían el nombre, el correo, la partida ni la posición. Se apaga en Ajustes, y también si el navegador pide no ser medido.
 * Ver Docs/ESTADISTICAS.md.
 */
export const EVENTS = ['game_loaded', 'play_clicked', 'session_started', 'guest_started', 'game_continued', 'signup_completed', 'login_completed', 'save_completed', 'mission_started', 'mission_completed', 'first_rescue_completed', 'level_up', 'vehicle_unlocked', 'session_ended', 'game_error'] as const;
export type Ev = (typeof EVENTS)[number];
export interface Report { v: 1; id: string; sid: string; n: number; day: string; first: string; c: Partial<Record<Ev, number>>; play: number; load: number; dev: string; nav: string; from: string; miss: Record<string, number>; err: string[]; ver: string }

const ID = 'mr.id', OFF = 'mr.stats', SES = 'mr.sesion', YEAR = 390 * 864e5, IDLE = 30 * 60e3, BEAT = 120;
const uuid = () => crypto.randomUUID?.() ?? [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const read = (s: Storage, k: string) => { try { return JSON.parse(s.getItem(k) ?? 'null'); } catch { return null; } };
const write = (s: () => Storage, k: string, v: unknown) => { try { s().setItem(k, JSON.stringify(v)); } catch { /* sin almacenamiento */ } };

export const device = (ua: string, coarse: boolean, small: number) => (/iPad|Tablet/i.test(ua) || (coarse && small >= 700) ? 'tableta' : coarse && /Mobi|iPhone|Android/i.test(ua) ? 'móvil' : 'ordenador');
export const browser = (ua: string) => (/TikTok|musical_ly|Instagram|FBAN|FBAV/i.test(ua) ? 'dentro de otra app' : /Edg\//.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung' : /OPR\//.test(ua) ? 'Opera' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'otro');
export const origin = (ref: string, ua: string, own: string) => {
  if (/TikTok|musical_ly/i.test(ua)) return 'TikTok'; if (/Instagram/i.test(ua)) return 'Instagram'; if (/FBAN|FBAV/i.test(ua)) return 'Facebook';
  let h = ''; try { h = new URL(ref).hostname; } catch { return 'directo'; } if (!h || h === own) return 'directo';
  for (const [r, n] of [[/tiktok/, 'TikTok'], [/instagram/, 'Instagram'], [/youtu/, 'YouTube'], [/facebook|fb\./, 'Facebook'], [/google/, 'Google'], [/whatsapp/, 'WhatsApp'], [/reddit/, 'Reddit'], [/discord/, 'Discord']] as const) if (r.test(h)) return n; return 'otra web';
};
/** De un error solo interesa qué ha pasado y dónde: fuera direcciones, parámetros y todo lo que parezca un dato. */
export const tidy = (e: unknown) => String(e instanceof Error ? `${e.name}: ${e.message}` : e).replace(/\S+@\S+/g, '·').replace(/(https?|blob|data|file):\S*/g, (u) => u.split(/[?#]/)[0].split('/').pop()!.slice(0, 40) || '·').replace(/\s+/g, ' ').slice(0, 140);

class Stats {
  private r: Report | null = null; private t = 0; private sent = 0; private wait = 0; private dirty = false; private live = false;
  /** ¿pide el navegador no ser medido? */ readonly refused = typeof navigator !== 'undefined' && (navigator.doNotTrack === '1' || (navigator as { globalPrivacyControl?: boolean }).globalPrivacyControl === true);
  /** solo en la web publicada: ni en la copia de un archivo ni con los ganchos de prueba */ readonly able = import.meta.env.MODE !== 'single' && typeof location !== 'undefined' && /^https?:$/.test(location.protocol) && !new URLSearchParams(location.search).has('dev');
  get on() { if (!this.able || this.refused) return false; try { return localStorage.getItem(OFF) !== '0'; } catch { return false; } }
  /** Al apagarlas se borra también el identificador. */
  set(v: boolean) { try { if (v) { localStorage.setItem(OFF, '1'); this.start(); } else { localStorage.setItem(OFF, '0'); localStorage.removeItem(ID); sessionStorage.removeItem(SES); this.r = null; } } catch { /* sin almacenamiento */ } }
  start() {
    if (this.r || !this.on) return; const now = Date.now(); let me = read(localStorage, ID) as { id: string; at: number; first: string; res?: number } | null, old: { at: number; r: Report } | null = null;
    if (!me || typeof me.id !== 'string' || now - me.at > YEAR) write(() => localStorage, ID, (me = { id: uuid(), at: now, first: today() }));
    try { old = read(sessionStorage, SES); } catch { /* sin almacenamiento */ }
    // recargar la página no es otra visita
    if (old?.r && old.r.id === me.id && now - old.at < IDLE) this.r = old.r;
    else { const ua = navigator.userAgent, coarse = matchMedia('(pointer: coarse)').matches; this.r = { v: 1, id: me.id, sid: uuid(), n: 0, day: today(), first: me.first, c: {}, play: 0, load: 0, dev: device(ua, coarse, Math.min(screen.width, screen.height)), nav: browser(ua), from: origin(document.referrer, ua, location.hostname), miss: {}, err: [], ver: __VERSION__ }; }
    if (!this.live) { this.live = true; addEventListener('pagehide', () => { this.ev('session_ended', 1); this.flush(true); }); addEventListener('pageshow', (e) => { if (e.persisted && this.r) delete this.r.c.session_ended; }); document.addEventListener('visibilitychange', () => { if (document.hidden && this.dirty) this.flush(true); }); }
    this.dirty = true; this.flush();
  }
  /** Apunta un hecho. Con `to`, lo fija en vez de sumar. */
  ev(k: Ev, to?: number) { const r = this.r; if (!r) return; r.c[k] = to ?? (r.c[k] ?? 0) + 1; this.soon(); }
  mission(id: string, done: boolean) {
    const r = this.r; if (!r) return; this.ev(done ? 'mission_completed' : 'mission_started'); if (!done) return; r.miss[id] = (r.miss[id] ?? 0) + 1;
    const me = read(localStorage, ID); if (me && !me.res) { this.ev('first_rescue_completed', 1); write(() => localStorage, ID, { ...me, res: 1 }); }
  }
  error(e: unknown) { const r = this.r; if (!r) return; const s = tidy(e); this.ev('game_error'); if (r.err.length < 5 && !r.err.includes(s)) r.err.push(s); }
  loaded(ms: number) { if (this.r) { if (!this.r.load) this.r.load = Math.round(ms); this.ev('game_loaded', 1); } }
  /** Cada fotograma de juego de verdad: ni menú ni pausa. */
  tick(dt: number) { const r = this.r; if (!r) return; r.play += dt; this.t += dt; if (this.t > BEAT) { this.t = 0; this.dirty = true; this.flush(); } }
  private soon() { this.dirty = true; if (!this.wait) this.wait = window.setTimeout(() => { this.wait = 0; this.flush(); }, Math.max(1500, 15000 - (Date.now() - this.sent))); }
  flush(last = false) {
    const r = this.r; if (!r || (!this.dirty && !last)) return; this.dirty = false; this.sent = Date.now(); r.n++; write(() => sessionStorage, SES, { at: Date.now(), r });
    const body = JSON.stringify({ ...r, play: Math.round(r.play) });
    try { if (!last || !navigator.sendBeacon?.('/api/e', new Blob([body], { type: 'application/json' }))) void fetch('/api/e', { method: 'POST', body, headers: { 'content-type': 'application/json' }, keepalive: true, credentials: 'omit' }).catch(() => { /* nunca molesta al juego */ }); } catch { /* ídem */ }
  }
}
export const stats = new Stats();
