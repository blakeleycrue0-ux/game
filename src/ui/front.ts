/** Portada: intro, menú, cuenta y qué partida se usa. El juego no empieza hasta que hay sesión y la partida está decidida. */
import { account, decide, explain, type Cloud, type Info } from '../core/account';
import { clean, getName, setName } from '../core/player';
import { stats } from '../core/stats';
import type { Entry } from '../core/store';
import { infoOf } from '../game/resumen';
import { Intro } from './intro';
import { ago, type SaveScreen } from './saves';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const nf = new Intl.NumberFormat('es'), line = (i: Info) => `${i.rank}. ${nf.format(i.xp)} XP, ${nf.format(i.credits)} créditos`;
export interface World { saves: SaveScreen; play(): void; playing(): boolean; paused(): boolean; note(s: string): void; named(n: string): void }
type Form = 'alta' | 'entrar' | 'perdida' | 'clave' | 'aviso';
/** segundos entre subidas a la cuenta mientras se juega */ const EVERY = 150;

export class Front {
  readonly intro = new Intro(() => this.face()); private w: World | null = null; private form: Form = 'alta'; private stack: string[] = []; private from = new Map<string, HTMLElement | null>();
  /** ya se sabe si hay sesión */ private known = false; /** la partida de la cuenta está decidida */ private settled = !account.able; private go = false; private busy = false; private sure = false;
  constructor() {
    for (const id of ['auth', 'cuenta', 'keys', 'cred', 'priv']) $(`${id}X`).onclick = () => this.close(id); $('keysBtn').onclick = () => this.open('keys'); $('credBtn').onclick = () => this.open('cred'); $('privBtn').onclick = $('authPriv').onclick = () => this.open('priv');
    $('join').onclick = () => this.auth('alta'); $('enter').onclick = () => this.auth('entrar'); $('me').onclick = () => this.panel();
    $('authAlt').onclick = () => this.auth(this.form === 'alta' ? 'entrar' : 'alta'); $('authLost').onclick = () => this.auth('perdida'); $('authF').onsubmit = (e) => { e.preventDefault(); void this.submit(); };
    $('cuSync').onclick = () => void this.manual(); $('cuOut').onclick = () => void this.out(); $('cuDel').onclick = () => void this.erase();
    // lo que se escribe no debe llegar a los controles del juego
    for (const t of ['keydown', 'keyup']) $('auth').addEventListener(t, (e) => { e.stopPropagation(); if ((e as KeyboardEvent).key === 'Escape' && t === 'keydown') this.close('auth'); });
    this.face(); void this.begin();
  }
  private async begin() {
    const r = await account.start(); this.known = true; this.face();
    if (r === 'clave') { this.intro.end(); this.auth('clave'); } else if (r === 'confirmada') { this.intro.end(); stats.ev('signup_completed', 1); void this.settle(); } else if (r === 'caducado') { this.intro.end(); this.auth('perdida'); $('authE').textContent = 'Ese enlace ya no vale. Pide otro.'; } else if (r === 'dentro') void this.settle();
  }
  /** El mundo está cargado. */
  ready(w: World) { this.w = w; $('load').textContent = ''; this.intro.loaded(); w.named(getName()); this.face(); if (account.on) void this.settle(); else if (!account.able && this.go) w.play(); }
  /** ¿se puede entrar a la montaña? */
  get allowed() { return !account.able || (account.on && this.settled); }
  /** Pulsar Jugar mientras aún carga. */
  want() { this.go = true; $('load').textContent = 'Empiezas en cuanto termine de cargar'; $('menu').classList.add('wanted'); }

  // ---------- menú
  face() {
    const w = this.w, inn = account.on, guest = !account.able, last = w && this.allowed ? w.saves.latest() : null, paused = w?.paused(); $('me').hidden = !inn; if (inn) { $('meN').textContent = getName() || 'Mi cuenta'; const i = last && infoOf(last); $('meR').textContent = i ? i.rank : ''; } if (paused) return;
    $('join').hidden = $('enter').hidden = inn || guest || !this.known; $('go').hidden = !inn && !guest; $('fresh').hidden = !last; $('fly').hidden = !w || !this.allowed; for (const [id, pri] of [['join', !account.known], ['enter', account.known]] as const) $(id).classList.toggle('pri', pri); $('menu').classList.toggle('back', account.known);
    $('goT').textContent = last ? 'Continuar partida' : guest ? 'Jugar ahora' : 'Empezar'; $('goS').textContent = last ? `${last.label}, ${ago(last.when)}` : ''; const b = $<HTMLButtonElement>('go'); b.disabled = inn && !!w && !this.settled;
  }

  // ---------- paneles
  get top() { return this.stack.at(-1) ?? null; }
  open(id: string) { if (this.stack.includes(id)) return; this.from.set(id, document.activeElement as HTMLElement | null); this.stack.push(id); $(id).classList.add('on'); const x = $(id).querySelector<HTMLElement>('input:not([hidden]), .done'); if (!(id === 'auth' && matchMedia('(pointer: coarse)').matches)) x?.focus({ preventScroll: true }); }
  close(id = this.top ?? '') { if (!id || id === 'choose') return; this.stack = this.stack.filter((q) => q !== id); $(id).classList.remove('on'); (document.activeElement as HTMLElement | null)?.blur(); this.from.get(id)?.focus({ preventScroll: true }); if (id === 'auth') $<HTMLInputElement>('pass').value = ''; }

  // ---------- entrar y crear cuenta
  auth(f: Form) {
    this.form = f; const T = { alta: ['Crear cuenta', 'Tu rango, tu experiencia y tus créditos te siguen a cualquier dispositivo.', 'Crear cuenta y jugar'], entrar: ['Iniciar sesión', '', 'Entrar'], perdida: ['Recuperar la cuenta', 'Te enviamos un enlace para poner otra contraseña.', 'Enviar enlace'], clave: ['Nueva contraseña', 'Escribe la que quieras usar a partir de ahora.', 'Guardar y jugar'], aviso: ['Revisa tu correo', '', 'Ya lo he confirmado'] }[f];
    $('authT').textContent = T[0]; $('authP').textContent = T[1]; $('authP').hidden = !T[1]; $('authGo').textContent = T[2]; $('authE').textContent = ''; $('fN').hidden = f !== 'alta'; $('fM').hidden = f === 'clave' || f === 'aviso'; $('fP').hidden = f === 'perdida' || f === 'aviso'; $('authLost').hidden = f !== 'entrar'; $('authL').hidden = f !== 'alta'; $('authAlt').hidden = f === 'clave'; $('authAlt').textContent = f === 'alta' ? 'Ya tengo cuenta' : f === 'entrar' ? 'Crear una cuenta nueva' : 'Volver';
    $('fPt').textContent = f === 'entrar' ? 'Contraseña' : 'Contraseña, 8 caracteres o más'; $<HTMLInputElement>('pass').autocomplete = f === 'entrar' ? 'current-password' : 'new-password'; if (f === 'alta' && !$<HTMLInputElement>('name').value) $<HTMLInputElement>('name').value = getName(); if (this.stack.includes('auth')) { if (!matchMedia('(pointer: coarse)').matches) $(f === 'alta' ? 'name' : f === 'clave' ? 'pass' : 'mail').focus({ preventScroll: true }); } else this.open('auth');
  }
  private async submit() {
    if (this.busy) return; const f = this.form, mail = $<HTMLInputElement>('mail').value.trim(), pass = $<HTMLInputElement>('pass').value, name = clean($<HTMLInputElement>('name').value), bad = (t: string, id?: string) => { $('authE').textContent = t; if (id) $(id).focus({ preventScroll: true }); };
    if (f === 'aviso') return this.auth('entrar'); if (f !== 'clave' && !/^\S+@\S+\.\S{2,}$/.test(mail)) return bad('Escribe un correo válido.', 'mail'); if (f !== 'perdida' && !pass) return bad('Escribe la contraseña.', 'pass'); if ((f === 'alta' || f === 'clave') && pass.length < 8) return bad('La contraseña necesita 8 caracteres o más.', 'pass');
    this.busy = true; const b = $<HTMLButtonElement>('authGo'), was = b.textContent; b.disabled = true; b.textContent = 'Un momento'; $('authE').textContent = '';
    try {
      if (f === 'alta') { if (name) setName(name); if (!(await account.signup(mail, pass, name))) { this.auth('aviso'); $('authP').hidden = false; $('authP').textContent = `Hemos enviado un enlace a ${mail}. Ábrelo para activar la cuenta. Si no llega en unos minutos, mira en la carpeta de correo no deseado.`; return; } stats.ev('signup_completed', 1); }
      else if (f === 'entrar') { await account.login(mail, pass); stats.ev('login_completed'); } else if (f === 'clave') { await account.password(pass); stats.ev('login_completed'); }
      else { await account.forgot(mail).catch((e) => { if ((e as { status?: number }).status !== 404) throw e; }); this.auth('aviso'); $('authGo').textContent = 'Volver'; $('authP').hidden = false; $('authP').textContent = `Si hay una cuenta con ${mail}, le llega un enlace para poner otra contraseña.`; return; }
      $<HTMLInputElement>('name').value = ''; this.close('auth'); this.w?.named(getName()); this.go = true; this.intro.end(); this.face(); await this.settle();
    } catch (e) { bad(explain(e)); if (/Ya hay una cuenta/.test($('authE').textContent!)) { const t = $('authE').textContent; this.auth('entrar'); $('authE').textContent = t; } } finally { this.busy = false; b.disabled = false; if (b.textContent === 'Un momento') b.textContent = was; }
  }

  // ---------- qué partida se usa
  private settling = false;
  private async settle() {
    const w = this.w; if (!account.on) return; if (!w) { $('load').textContent = this.go ? 'Empiezas en cuanto termine de cargar' : ''; return; } if (this.settling) return; if (this.settled) { this.done(); return; } this.settling = true; $('load').textContent = 'Buscando tu partida'; this.face();
    try {
      const uid = account.uid, cloud = await account.fetch(); let m = account.mark, local = w.saves.latest();
      if (decide(uid, m, local, cloud.rev) === 'apartar') { await w.saves.shelve(m!); local = null; m = account.mark = null; } if (!local) { const q = w.saves.unshelve(uid); if (q) { await w.saves.adopt(q.entry); local = q.entry; m = account.mark = q.mark; } }
      const p = decide(uid, m, local, cloud.rev);
      if (p === 'subir') await this.raise(local!, cloud.rev); else if (p === 'bajar') await this.lower(cloud); else if (p === 'preguntar-una') await this.one(local!); else if (p === 'preguntar-dos') await this.two(local!, cloud);
      this.done();
    } catch (e) {
      const s = (e as { status?: number }).status; if (s === 401) { await account.logout(); this.settling = false; this.face(); this.auth('entrar'); $('authE').textContent = 'La sesión ha caducado. Vuelve a entrar.'; return; }
      // sin red, quien ya jugaba aquí con esta cuenta sigue: se subirá después
      if (account.mark?.uid === account.uid && w.saves.latest()) { this.done(); w.note('Sin conexión con tu cuenta. Se guarda aquí y se subirá después'); return; }
      this.settling = false; $('load').textContent = 'No se ha podido leer tu partida.'; $('goT').textContent = 'Volver a intentarlo'; const b = $<HTMLButtonElement>('go'); b.disabled = false; return;
    }
  }
  private done() { this.settling = false; this.settled = true; $('load').textContent = ''; $('menu').classList.remove('wanted'); this.face(); if (this.go) { this.go = false; this.w!.play(); } }
  /** Reintento desde el botón principal cuando la cuenta no respondió. */
  retry() { if (account.on && !this.settled && this.w) { void this.settle(); return true; } return false; }
  private async raise(e: Entry, base: number) { const r = await account.send(e, base); if ('clash' in r) await this.two(e, r.clash); }
  private async lower(c: Cloud) { const q = c.entry ? c : await account.fetch(); await this.w!.saves.adopt(q.entry!); account.mark = { uid: account.uid, rev: q.rev, sum: q.entry!.sum }; }
  private choose(title: string, text: string, opts: [string, string, () => Promise<void>][]) {
    return new Promise<void>((ok) => {
      $('chT').textContent = title; $('chP').textContent = text; $('chE').textContent = ''; $('chO').replaceChildren(...opts.map(([a, b, run]) => { const q = document.createElement('button'), t = document.createElement('b'), s = document.createElement('small'); q.className = 'row'; t.textContent = a; s.textContent = b; q.append(t, s);
        q.onclick = async () => { const all = $('chO').querySelectorAll('button'); all.forEach((x) => (x.disabled = true)); try { await run(); this.stack = this.stack.filter((x) => x !== 'choose'); $('choose').classList.remove('on'); ok(); } catch (e) { console.warn(e); $('chE').textContent = 'No se ha podido guardar. Comprueba la conexión y vuelve a elegir.'; all.forEach((x) => (x.disabled = false)); } }; return q; })); this.intro.end(); this.open('choose'); $('chO').querySelector('button')?.focus({ preventScroll: true });
    });
  }
  private one(e: Entry) { const i = infoOf(e), w = this.w!; return this.choose('Ya tienes una partida aquí', 'La jugaste en este navegador antes de tener cuenta.', [['Llevarla a mi cuenta', `${line(i)}. ${ago(i.when)}`, () => this.raise(e, 0)], ['Empezar de cero', 'La partida de este navegador se borra', async () => { await w.saves.drop(); account.mark = null; }]]); }
  private two(e: Entry, c: Cloud) { const i = infoOf(e), k = c.info!; return this.choose('Hay dos partidas', 'Elige con cuál sigues. La otra se sustituye. Nunca se suman.', [['La de tu cuenta', `${line(k)}. ${ago(k.when)}`, () => this.lower({ rev: c.rev, entry: c.entry })], ['La de este navegador', `${line(i)}. ${ago(i.when)}`, () => this.raise(e, c.rev)]]); }

  // ---------- subir mientras se juega
  private at = 0; private next: Entry | null = null; private timer = 0; private sending = false; private clash: Cloud | null = null; private rush = false; private rushed = false; private warned = false;
  /** algo importante: se sube en cuanto se guarde */ hurry() { this.rush = true; }
  saved(e: Entry) { if (!account.on || !this.settled || this.clash) return; this.next = e; const wait = this.rush ? 0 : Math.max(0, EVERY * 1000 - (Date.now() - this.at)); if (this.rush && this.sending) this.rushed = true; this.rush = false; if (this.timer && wait) return; clearTimeout(this.timer); this.timer = 0; if (!wait) void this.push(); else this.timer = window.setTimeout(() => { this.timer = 0; void this.push(); }, wait); }
  private async push(last = false): Promise<boolean> {
    if (this.sending) return false; const e = this.next; if (!e) return true; this.sending = true; this.next = null; this.at = Date.now();
    try { const m = account.mark, r = await account.send(e, m?.uid === account.uid ? m.rev : 0, last); if ('clash' in r) { this.clash = r.clash; this.w!.note('Esta partida se ha seguido en otro dispositivo. Pausa para elegir'); if (this.w!.paused()) void this.solve(); return false; } this.warned = false; return true; }
    catch (x) { console.warn('Nube:', x); this.next ??= e; if (!this.warned) { this.warned = true; this.w!.note('Sin conexión con tu cuenta. La partida sigue guardada aquí'); } return false; } finally { this.sending = false; /* lo guardado mientras se subía, o lo que no llegó */ if (this.next && !this.timer && !this.clash && account.on) this.timer = window.setTimeout(() => { this.timer = 0; void this.push(); }, this.warned ? 30000 : this.rushed ? 1000 : EVERY * 1000); this.rushed = false; }
  }
  /** Al pausar: si otro dispositivo ha seguido la partida, toca elegir. */
  async solve() { const c = this.clash, e = this.w?.saves.latest(); if (!c || !e || this.stack.includes('choose')) return; await this.two(e, c); this.clash = null; const now = this.w!.saves.latest(); if (now && now.sum !== e.sum) this.w!.saves.resume(); }

  // ---------- mi cuenta
  panel() {
    const e = this.w?.saves.latest(), i = e && this.settled ? infoOf(e) : null; $('cuT').textContent = getName() || 'Mi cuenta'; $('cuM').textContent = account.email; $('cuS').replaceChildren(...(i ? [['Rango', i.rank], ['Experiencia', `${nf.format(i.xp)} XP`], ['Créditos', nf.format(i.credits)], ['Rescates', nf.format(i.jobs)]] : []).map(([a, b]) => { const d = document.createElement('div'), t = document.createElement('dt'), v = document.createElement('dd'); t.textContent = a; v.textContent = b; d.append(t, v); return d; }));
    const m = account.mark; $('cuC').textContent = !e ? 'Todavía no hay ninguna partida.' : m && m.sum === e.sum ? 'Guardada en tu cuenta.' : 'Lo último está en este navegador, pendiente de subir.'; $('cuSync').hidden = !e; $('cuDel').textContent = 'Borrar la cuenta'; this.sure = false; this.open('cuenta');
  }
  private async manual() { const w = this.w; if (!w || !this.settled) return; $('cuC').textContent = 'Guardando'; if (w.playing() || w.paused()) await w.saves.save(); const e = w.saves.latest(); while (this.sending) await new Promise((r) => setTimeout(r, 100)); this.next = e; const ok = await this.push(); $('cuC').textContent = ok ? 'Guardada en tu cuenta.' : 'No se ha podido subir. Sigue guardada en este navegador.'; }
  private async out() { const w = this.w; $('cuC').textContent = 'Guardando antes de salir'; if (w && this.settled) { if (w.paused()) await w.saves.save(); const e = w.saves.latest(); if (e && account.mark?.sum !== e.sum) { while (this.sending) await new Promise((r) => setTimeout(r, 100)); this.next = e; await this.push(); } } this.next = null; clearTimeout(this.timer); this.timer = 0; await account.logout(); if (w?.paused()) { location.reload(); return; } this.close('cuenta'); this.settled = false; this.go = false; this.clash = null; this.face(); }
  private async erase() {
    if (!this.sure) { this.sure = true; $('cuDel').textContent = 'Pulsa otra vez: se borran la cuenta y su partida para siempre'; return; }
    $('cuC').textContent = 'Borrando'; try { await account.erase(); await this.w?.saves.drop(); setName(''); try { localStorage.removeItem('mr.cuenta'); } catch { /* sin almacenamiento */ } location.reload(); } catch { $('cuC').textContent = 'No se ha podido borrar la cuenta. Vuelve a intentarlo.'; }
  }
}
