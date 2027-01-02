/** Partidas: guardado automático, continuar, empezar de cero y copias en archivo. */
import { pack, parse, Store, unpack, type Entry, type Kind } from '../core/store';
import type { Mark } from '../core/account';
import type { Game } from '../game/game';
import { MIGRATIONS, restore, snapshot, VERSION } from '../game/save';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const PREFS = ['mr.radio', 'mr.pad', 'mr.pace', 'mr.mute', 'mr.nombre'];
/** segundos entre guardados automáticos */
export const EVERY = 30;
export const ago = (when: number, now = Date.now()) => { const m = Math.floor((now - when) / 60000); return m < 1 ? 'hace un momento' : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.floor(m / 60)} h` : new Date(when).toLocaleDateString('es', { day: 'numeric', month: 'long' }); };

export class SaveScreen {
  open = false; list: Entry[] = []; private store = new Store(); private t = 0; private kept = false; private soon = 0; private warned = false; private ask: (() => void) | null = null;
  constructor(private game: Game, private h: { playing: () => boolean; fresh: () => void; loaded: () => void; note: (s: string) => void }) {
    game.onSave = () => { this.soon = Math.max(this.soon, 0.4); };
    $('savesBtn').onclick = () => this.show(true); $('savesX').onclick = () => this.show(false); $('savesNow').onclick = () => void this.manual(); $('savesOut').onclick = () => this.exportFile(); $('savesIn').onclick = () => $('savesF').click();
    $('savesNew').onclick = () => this.confirmNew(); $('savesYes').onclick = () => { const f = this.ask; this.ask = null; this.show(false); f?.(); }; $('savesNo').onclick = () => { this.ask = null; this.opened ? this.face() : this.show(false); };
    $<HTMLInputElement>('savesF').onchange = async (e) => { const i = e.target as HTMLInputElement, f = i.files?.[0]; i.value = ''; if (f) await this.importFile(f); };
  }
  private opened = false; /** copia escrita */ onSaved: ((e: Entry) => void) | null = null;
  /** Pone una partida traída de la cuenta en lugar de la de este navegador. */
  async adopt(e: Entry) { unpack(e, VERSION, MIGRATIONS); await this.store.clear('turno'); this.list = [e]; await this.store.put(e); }
  async drop() { await this.store.clear('turno'); this.list = this.list.filter((e) => e.kind !== 'turno'); }
  /** Aparta la partida de otra persona que usa este navegador, para cuando vuelva a entrar. */
  async shelve(mark: Mark) { const e = this.latest(); if (e) localStorage.setItem(`mr.aparte.${mark.uid}`, JSON.stringify({ entry: e, mark })); await this.drop(); }
  unshelve(uid: string): { entry: Entry; mark: Mark } | null { const k = `mr.aparte.${uid}`; try { const q = JSON.parse(localStorage.getItem(k) ?? 'null'); if (!q) return null; unpack(q.entry, VERSION, MIGRATIONS); localStorage.removeItem(k); return q; } catch { return null; } }
  async read() { this.list = (await this.store.all()).filter((e) => { try { unpack(e, VERSION, MIGRATIONS); return true; } catch { return false; } }); return this.latest(); }
  latest(kind: Kind = 'turno') { return this.list.find((e) => e.kind === kind) ?? null; } // las bajadas libres guardadas por versiones anteriores ya no se ofrecen
  private label() { const g = this.game; return g.free ? 'Bajada libre' : g.mission ? g.mission.title : g.mode === 'ride' ? 'En la telecabina' : g.mode === 'drive' ? g.auto ? g.auto.name : 'En la moto de nieve' : g.mode === 'fly' ? 'En el helicóptero' : g.indoors ? 'En un edificio' : g.mode === 'ski' ? 'Esquiando' : 'A pie'; }
  private take() { const g = this.game; return pack(VERSION, g.free ? 'libre' : 'turno', this.label(), snapshot(g)); }

  /** Guarda ya. La copia inmediata se escribe antes de que la página muera. */
  async save(loud = false) {
    this.t = 0; this.soon = 0; let e: Entry; try { e = this.take(); } catch (x) { console.error('Guardado:', x); if (loud) this.h.note('No se ha podido guardar'); return false; }
    this.list = [e, ...this.list.filter((q) => q.kind !== e.kind), ...this.list.filter((q) => q.kind === e.kind).slice(0, 3)].sort((a, b) => b.when - a.when);
    const ok = await this.store.put(e); if (ok) this.onSaved?.(e); if (!ok && (loud || !this.warned)) { this.warned = true; this.h.note('Este navegador no permite guardar la partida'); } else if (ok && loud) this.h.note('Partida guardada');
    if (ok && !this.kept) { this.kept = true; void this.store.keep(); } return ok;
  }
  private async manual() { const ok = await this.save(true); this.face(); $('savesP').textContent = ok ? 'Partida guardada.' : 'Este navegador no permite guardar la partida. Puedes exportarla a un archivo.'; }
  /** Cada fotograma de juego. */
  update(dt: number) { this.t += dt; if (this.soon > 0 && (this.soon -= dt) <= 0) void this.save(); else if (this.t > EVERY) void this.save(); }

  /** Continúa la última partida del tipo pedido. Si no se puede abrir, prueba con las anteriores. */
  resume(kind?: Kind): boolean {
    const from = this.latest(kind); if (!from) return false; let skipped = 0;
    for (const e of this.list.filter((q) => q.kind === from.kind)) {
      try { restore(this.game, unpack(e, VERSION, MIGRATIONS) as never); this.t = 0; this.soon = 0; this.h.loaded(); if (skipped) this.h.note(`La última copia no se podía abrir. Sigues desde ${ago(e.when)}`); return true; } catch (x) { skipped++; console.warn('Partida descartada:', x); }
    }
    this.game.startShift(); return false;
  }
  /** Empieza de cero; pregunta antes si hay una partida que se perdería. */
  confirmNew(then: () => void = () => this.h.fresh()) {
    const go = async () => { await this.store.clear('turno'); this.list = this.list.filter((e) => e.kind !== 'turno'); then(); }, e = this.latest('turno'); if (!e) { this.show(false); void go(); return; }
    this.opened = this.open; this.ask = () => void go(); this.face(`Se borrará la partida guardada (${e.label.toLowerCase()}, ${ago(e.when)}) con sus misiones, experiencia, rango y créditos. Si quieres conservarla, expórtala antes.`); if (!this.open) this.show(true, true); $('savesNo').focus({ preventScroll: true });
  }
  private file(e: Entry) { const prefs: Record<string, string> = {}; for (const k of PREFS) { const v = localStorage.getItem(k); if (v !== null) prefs[k] = v; } return JSON.stringify({ ...e, prefs }); }
  private exportFile() {
    const e = this.h.playing() ? this.take() : this.latest(); if (!e) return; let text: string; try { text = this.file(e); } catch { text = JSON.stringify(e); }
    const a = document.createElement('a'), d = new Date(e.when), two = (n: number) => String(n).padStart(2, '0'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = `alpine-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); $('savesP').textContent = 'Partida exportada. Guarda el archivo para pasarla a otro dispositivo.';
  }
  private async importFile(f: File) {
    try { if (f.size > 2_000_000) throw new Error('El archivo es demasiado grande para ser una partida.'); const text = await f.text(), e = parse(text); unpack(e, VERSION, MIGRATIONS);
      const now = { ...e, when: Date.now() }, old = this.list; this.list = [now, ...old]; if (!this.tryOne(now)) { this.list = old; throw new Error('La partida no se ha podido abrir.'); }
      const p = JSON.parse(text).prefs; if (p && typeof p === 'object') for (const k of PREFS) if (typeof p[k] === 'string' && p[k].length < 2000) try { localStorage.setItem(k, p[k]); } catch { /* sin almacenamiento */ }
      await this.store.put(now); this.show(false); this.h.loaded(); this.h.note('Partida importada'); } catch (x) { this.face(); $('savesP').textContent = x instanceof Error ? x.message : 'El archivo no se ha podido leer.'; }
  }
  private tryOne(e: Entry) { const g = this.game, before = this.h.playing() ? snapshot(g) : null; try { restore(g, unpack(e, VERSION, MIGRATIONS) as never); return true; } catch (x) { console.warn('Importación:', x); if (before) try { restore(g, before); } catch { g.startShift(); } else g.startShift(); return false; } }

  private face(question = '') {
    const e = this.latest(), q = !!question; $('savesT').textContent = q ? 'Empezar una partida nueva' : 'Partida'; $('savesP').textContent = question || (e ? `Última copia: ${e.label.toLowerCase()}, ${ago(e.when)}.` : 'Todavía no hay ninguna partida guardada.');
    for (const id of ['savesNow', 'savesNew', 'savesOut', 'savesIn', 'savesX', 'savesI']) $(id).hidden = q; $('savesNow').hidden ||= !this.h.playing(); $('savesOut').hidden ||= !e && !this.h.playing(); $('savesYes').hidden = $('savesNo').hidden = !q;
  }
  show(v: boolean, asking = false) { this.open = v; if (v && !asking) { this.opened = true; this.face(); } if (!v) this.opened = false; $('saves').classList.toggle('on', v); if (!asking) (v ? $('savesX') : $('savesBtn')).focus({ preventScroll: true }); }
  cancel() { if (this.ask) $('savesNo').click(); else this.show(false); }
}
