/** Capa de interfaz: todo el DOM pasa por aquí. */
import { AREA, BASE, AID, LIFT_BOT } from '../world/layout';
import { drawMap, MAPW } from '../world/signs';
import type { HeightField } from '../world/terrain';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const put = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s; };
export const mmss = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
/** quién habla por radio; 1 = está en la montaña, con peor señal */
export const ON_AIR = new Map([['Central', 0], ['Ambulancia', 0], ['Piloto', 1], ['Patrulla dos', 1]]);
export interface Option { label: string; sub?: string; run(): void; off?: boolean }

export class Hud {
  private noteT = 0; private lines: { who: string; text: string; own?: boolean }[] = []; private lineT = 0;
  private map?: HTMLCanvasElement;
  open = false;
  constructor(private f: HeightField, readonly touch: boolean, private onLine: (who: string, text: string, sec: number, radio: boolean, own: boolean) => void) { $('sheetX').onclick = () => this.close(); }
  mode(m: string) { if (document.body.dataset.mode !== m) document.body.dataset.mode = m; }
  goal(t: string) { put($('goal'), t); }
  dist(t: string) { put($('dist'), t); }
  clock(t: string) { put($('time'), t); }
  speed(v: number) { put($('kmh'), String(Math.round(v * 3.6))); }
  patient(v: number | null, warn = false) {
    const p = $('patient'); p.hidden = v === null; if (v === null) return;
    put($('patientT'), warn ? 'Paciente: necesita que pares' : v > 70 ? 'Paciente estable' : v > 35 ? 'Paciente molesto' : 'Paciente grave');
    $('patientB').style.transform = `scaleX(${Math.max(0.02, v / 100).toFixed(3)})`; p.classList.toggle('bad', v <= 35 || warn);
  }
  note(s: string, sec = 2) { const n = $('note'); n.textContent = s; n.classList.add('on'); this.noteT = sec; }
  /** Frase de alguien. Si llega por radio, abre canal; si está delante, solo se lee. */
  say(who: string, text: string, own = false) { this.lines.push({ who, text, own }); if (this.lineT <= 0) this.next(); }
  hush() { this.lines = []; this.lineT = 0; this.drop(); $('radio').classList.remove('on'); }
  get talking() { return this.lineT > 0; }
  private next() {
    const l = this.lines.shift(), r = $('radio');
    if (!l) { if (this.q) this.face(this.q.who, this.q.text, 'Espera respuesta', 'wait'); else r.classList.remove('on'); return; }
    const air = l.own || ON_AIR.has(l.who); this.lineT = 1.7 + l.text.length * 0.052; this.face(l.own ? 'Tú' : l.who, l.text, !air ? '' : l.own ? 'Transmitiendo' : 'Recibiendo', !air ? 'none' : l.own ? 'tx' : 'rx'); this.onLine(l.who, l.text, this.lineT, air, !!l.own);
  }
  private face(who: string, text: string, state: string, led: string) { const r = $('radio'); put($('who'), who); put($('says'), text); put($('chan'), state); r.dataset.led = led; r.dataset.field = ON_AIR.get(who) ? '1' : ''; r.classList.add('on'); }
  // ---- respuestas: se eligen sin dejar de esquiar
  private q: { who: string; text: string; opts: Option[]; i: number; t: number; end?: () => void } | null = null;
  get asking() { return !!this.q; }
  ask(who: string, text: string, opts: Option[], o: { sec?: number; end?: () => void } = {}) {
    this.q = { who, text, opts, i: 0, t: o.sec ?? 1e9, end: o.end }; $('radio').classList.add('ask'); if (this.lineT <= 0 && !this.lines.length) this.next();
    $('ropts').replaceChildren(...opts.map((q, i) => { const b = document.createElement('button'), k = document.createElement('kbd'), s = document.createElement('span'); k.textContent = String(i + 1); s.textContent = q.label; b.append(k, s); if (q.sub) { const e = document.createElement('small'); e.textContent = q.sub; s.append(e); } b.disabled = !!q.off; b.onclick = () => this.pick(i); return b; })); this.mark();
  }
  private mark() { [...$('ropts').children].forEach((b, i) => b.classList.toggle('sel', i === this.q?.i)); }
  move(d: number) { const q = this.q; if (!q) return; for (let k = 0; k < q.opts.length; k++) { q.i = (q.i + d + q.opts.length) % q.opts.length; if (!q.opts[q.i].off) break; } this.mark(); }
  pick(i = this.q?.i ?? 0) { const q = this.q, o = q?.opts[i]; if (!o || o.off) return; this.drop(); this.lines = this.lines.filter((l) => l.own); this.lineT = 0; o.run(); if (this.lineT <= 0) this.next(); }
  drop() { this.q = null; $('radio').classList.remove('ask'); $('ropts').replaceChildren(); if (this.lineT <= 0) $('radio').classList.remove('on'); }
  ring(v: boolean) { $('bRadio').classList.toggle('ring', v); }
  act(label: string | null, hold = 0) {
    const a = $('act'); a.classList.toggle('off', !label); if (label) put($('actT'), label);
    $('actP').style.transform = `scaleX(${hold.toFixed(3)})`;
  }
  swap(label: string | null) { const b = $('bSwap'); b.hidden = !label; if (label) put(b, label); }
  marker(x: number, y: number, text: string | null, edge = 0) {
    const m = $('mark'); m.hidden = text === null; if (text === null) return;
    const r = $('radio'); if (r.classList.contains('on')) { const b = r.getBoundingClientRect(); m.hidden = x > b.left - 40 && x < b.right + 30 && y > b.top - 12 && y < b.bottom + 34; } // la flecha no tapa la radio
    m.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`; put($('markT'), text); m.dataset.edge = edge ? '1' : ''; $('markI').style.transform = `rotate(${edge.toFixed(2)}rad)`;
  }
  fade(v: boolean) { $('fade').classList.toggle('on', v); }
  update(dt: number) {
    if (this.noteT > 0 && (this.noteT -= dt) <= 0) $('note').classList.remove('on');
    if (this.lineT > 0 && (this.lineT -= dt) <= 0) this.next();
    const q = this.q; if (q && this.lineT <= 0 && !this.lines.length && (q.t -= dt) <= 0) { this.drop(); q.end?.(); }
  }
  dev(t: string | null) { const d = $('dev'); d.hidden = t === null; if (t) d.textContent = t; }

  // ---------- hoja: opciones, plano, resumen
  private onClose: (() => void) | null = null;
  sheet(title: string, text: string, opts: Option[], o: { stats?: [string, string][]; close?: string | null; onClose?: () => void } = {}) {
    this.open = true; $('sheet').classList.add('on'); $('sheetMap').hidden = true;
    $('sheetH').textContent = title; $('sheetP').textContent = text; $('sheetP').hidden = !text;
    $('sheetS').hidden = !o.stats?.length; $('sheetS').replaceChildren(...(o.stats ?? []).map(([a, b]) => { const d = document.createElement('div'), t = document.createElement('dt'), v = document.createElement('dd'); t.textContent = a; v.textContent = b; d.append(t, v); return d; }));
    $('sheetO').replaceChildren(...opts.map((q) => {
      const b = document.createElement('button'), s = document.createElement('span'); s.textContent = q.label; b.append(s);
      if (q.sub) { const i = document.createElement('small'); i.textContent = q.sub; b.append(i); }
      b.disabled = !!q.off; b.onclick = () => { this.close(true); q.run(); }; return b;
    }));
    $('sheetX').hidden = o.close === null; $('sheetX').textContent = o.close ?? 'Cerrar'; this.onClose = o.onClose ?? null;
    if (!this.touch) ($('sheetO').querySelector('button:not(:disabled)') as HTMLButtonElement | null)?.focus({ preventScroll: true });
  }
  close(picked = false) { if (!this.open) return; this.open = false; $('sheet').classList.remove('on'); const f = this.onClose; this.onClose = null; if (!picked) f?.(); }
  get closable() { return !$('sheetX').hidden; }

  /** Plano de la estación: cima arriba, con posición, aviso y zona de búsqueda. */
  showMap(me: { x: number; z: number; heading: number }, target: { x: number; z: number; r?: number; label: string } | null, others: { x: number; z: number; label: string }[]) {
    this.sheet('Plano de la estación', '', []);
    const c = $<HTMLCanvasElement>('sheetMap'); c.hidden = false;
    const W = 520, H = 1016, tall = innerHeight > innerWidth * 1.05, m = (this.map ??= drawMap(this.f, H, W, false));
    c.width = tall ? W : H; c.height = tall ? H : W; c.dataset.tall = tall ? '1' : '';
    const g = c.getContext('2d')!;
    const px = (x: number, z: number): [number, number] => { const a = ((z - MAPW.z0) / (MAPW.z1 - MAPW.z0)) * H, b = ((x - MAPW.x1) / (MAPW.x0 - MAPW.x1)) * W; return tall ? [W - b, a] : [a, b]; };
    if (tall) { g.setTransform(0, 1, -1, 0, W, 0); g.drawImage(m, 0, 0); g.setTransform(1, 0, 0, 1, 0, 0); } else g.drawImage(m, 0, 0);
    const F = '"Avenir Next", "Helvetica Neue", Arial, sans-serif';
    const text = (t: string, X: number, Y: number, size = 26, w = 500) => { g.font = `${w} ${size}px ${F}`; g.textBaseline = 'middle'; const tw = g.measureText(t).width; X = Math.min(Math.max(8, X), c.width - tw - 8); g.lineWidth = 6; g.lineJoin = 'round'; g.strokeStyle = 'rgba(255,255,255,.92)'; g.strokeText(t, X, Y); g.fillStyle = '#14181e'; g.fillText(t, X, Y); };
    const dot = (x: number, z: number, t: string, r = 7, col = '#14181e') => { const [X, Y] = px(x, z); g.beginPath(); g.arc(X, Y, r + 3, 0, 7); g.fillStyle = '#fff'; g.fill(); g.beginPath(); g.arc(X, Y, r, 0, 7); g.fillStyle = col; g.fill(); if (t) text(t, X + 16, Y); };
    dot(BASE.x, BASE.z, 'Base de rescate'); dot(AID.x, AID.z, 'Puesto médico'); dot(LIFT_BOT.x, LIFT_BOT.z, ''); { const [X, Y] = px(LIFT_BOT.x, LIFT_BOT.z); text('Telecabina', tall ? X - 60 : X - 150, Y + (tall ? 30 : 0)); }
    for (const o of others) dot(o.x, o.z, o.label, 6, '#4d5661');
    if (target) {
      const [X, Y] = px(target.x, target.z);
      if (target.r) { const r = (target.r / (MAPW.z0 - MAPW.z1)) * H; g.beginPath(); g.arc(X, Y, r, 0, 7); g.fillStyle = 'rgba(176,23,15,.16)'; g.fill(); g.lineWidth = 3; g.strokeStyle = '#b0170f'; g.stroke(); text(target.label, X + r + 6, Y, 26, 600); } else dot(target.x, target.z, target.label, 10, '#b0170f');
    }
    const [X, Y] = px(me.x, Math.min(MAPW.z0, Math.max(AREA.z0, me.z)));
    g.save(); g.translate(X, Y); g.rotate((tall ? Math.PI : Math.PI / 2) - me.heading); g.beginPath(); g.moveTo(0, -17); g.lineTo(12, 13); g.lineTo(0, 6); g.lineTo(-12, 13); g.closePath(); g.lineWidth = 6; g.strokeStyle = '#fff'; g.stroke(); g.fillStyle = '#1457b8'; g.fill(); g.restore();
  }
}
