/** Capa de interfaz: todo el DOM pasa por aquí. */
import { Air, PRIO, type Line, type Way } from '../core/air';
import { clips } from '../core/voices';
import { AREA, BASE, AID, CHAIR, HOSP, LIFT_BOT, PARKING, REFUGE, RUNS, SECTOR_LINES, SECTORS, TOWN } from '../world/layout';
import { drawMap, project, runLine, VALLEY, WHOLE } from '../world/signs';
import type { HeightField } from '../world/terrain';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const put = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s; };
export const mmss = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
/** quién habla por radio y cómo llega: `field` está en la montaña, con peor señal. Los demás hablan cara a cara. */
export const ON_AIR = new Map<string, Way>([['Central', 'near'], ['Ambulancia', 'near'], ['Puesto médico', 'near'], ['Remontes', 'near'], ['Piloto', 'field'], ['Bravo', 'field'], ['Charlie', 'field'], ['Apoyo', 'field'], ['Megafonía', 'pa']]);
/** Barra de nivel. */ export interface Bar { label: string; now: number; need: number }
/** punto del plano: `hot` emergencia, `car` vehículo */ export interface MapDot { x: number; z: number; label: string; hot?: boolean; car?: boolean }
export interface Tab { label: string; on: boolean; run(): void }
export interface Option { label: string; sub?: string; run(): void; off?: boolean }

export class Hud {
  private noteT = 0;
  private map?: HTMLCanvasElement; private valley?: HTMLCanvasElement;
  open = false; /** voces activadas: el mensaje dura lo que se tarda en decirlo */ voices = true;
  readonly air = new Air((l) => { const c = clips(l.who, l.text), read = 1.7 + l.text.length * 0.052; return this.voices && c.full ? c.sec + (l.way === 'pa' ? 1.5 : 0.62) : read; }, (l, sec) => this.show(l, sec), () => this.onCut());
  constructor(private f: HeightField, readonly touch: boolean, private onLine: (l: Line, sec: number) => void, private onCut: () => void) { $('sheetX').onclick = () => this.close(); }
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
  /** premios: pasan de uno en uno, sin tapar el aviso principal */ private gains: { n: string; why: string; bar?: Bar; run?: () => void }[] = []; private gainT = 0;
  gain(n: string, why: string, bar?: Bar, run?: () => void) { this.gains.push({ n, why, bar, run }); }
  private award(dt: number) { const e = $('gain'); if (this.gainT > 0) { if ((this.gainT -= dt) <= 0.4) e.classList.remove('on'); return; } const g = this.gains.shift(); if (!g) return; g.run?.(); put($('gainN'), g.n); put($('gainT'), g.why); $('gainL').hidden = !g.bar; if (g.bar) { put($('gainK'), `${g.bar.label} · ${g.bar.now} / ${g.bar.need} XP`); $('gainB').style.transform = `scaleX(${(g.bar.now / g.bar.need).toFixed(3)})`; } e.classList.add('on'); this.gainT = 2.9; }
  /** Frase de alguien. Si llega por radio, abre canal; si está delante, se oye tal cual. */
  say(who: string, text: string, own = false, prio: number = PRIO.mision) { this.air.push({ who, text, way: own ? 'own' : ON_AIR.get(who) ?? 'face', prio }); }
  /** Prueba de radio desde los ajustes. */
  test() { this.air.drop((l) => l.prio === PRIO.charla); this.say('Central', 'Patrulla Alfa, aquí Central. Prueba de radio.', false, PRIO.critica); }
  hush() { this.air.drop(() => true); this.drop(); $('radio').classList.remove('on'); }
  get talking() { return this.air.busy || this.air.list.some((l) => l.prio >= PRIO.mision); }
  private show(l: Line, sec: number) {
    const own = l.way === 'own', air = l.way !== 'face' && l.way !== 'pa';
    this.face(own ? 'Tú' : l.who, l.text, l.ask ? 'Espera respuesta' : !air ? '' : own ? 'Transmitiendo' : 'Recibiendo', l.ask ? 'wait' : !air ? 'none' : own ? 'tx' : 'rx'); $('radio').dataset.urge = l.prio >= PRIO.critica ? '1' : ''; this.onLine(l, sec);
  }
  private idle() { if (this.q) { this.face(this.q.who, this.q.text, 'Espera respuesta', 'wait'); $('radio').dataset.urge = ''; } else $('radio').classList.remove('on'); }
  private face(who: string, text: string, state: string, led: string) { const r = $('radio'); put($('who'), who); put($('says'), text); put($('chan'), state); r.dataset.led = led; r.dataset.field = ON_AIR.get(who) === 'field' ? '1' : ''; r.classList.add('on'); }
  // ---- respuestas: se eligen sin dejar de esquiar
  private q: { who: string; text: string; opts: Option[]; i: number; t: number; end?: () => void } | null = null;
  get asking() { return !!this.q; }
  ask(who: string, text: string, opts: Option[], o: { sec?: number; end?: () => void; prio?: number } = {}) {
    this.q = { who, text, opts, i: 0, t: o.sec ?? 1e9, end: o.end }; $('radio').classList.add('ask'); this.air.push({ who, text, way: ON_AIR.get(who) ?? 'face', prio: o.prio ?? PRIO.mision, ask: true });
    $('ropts').replaceChildren(...opts.map((q, i) => { const b = document.createElement('button'), k = document.createElement('kbd'), s = document.createElement('span'); k.textContent = String(i + 1); s.textContent = q.label; b.append(k, s); if (q.sub) { const e = document.createElement('small'); e.textContent = q.sub; s.append(e); } b.disabled = !!q.off; b.onclick = () => this.pick(i); return b; })); this.mark();
  }
  private mark() { [...$('ropts').children].forEach((b, i) => b.classList.toggle('sel', i === this.q?.i)); }
  move(d: number) { const q = this.q; if (!q) return; for (let k = 0; k < q.opts.length; k++) { q.i = (q.i + d + q.opts.length) % q.opts.length; if (!q.opts[q.i].off) break; } this.mark(); }
  pick(i = this.q?.i ?? 0) { const q = this.q, o = q?.opts[i]; if (!o || o.off) return; this.drop(); this.air.drop((l) => l.ask || (l.prio === PRIO.mision && l.way !== 'own')); o.run(); if (!this.air.busy) this.idle(); }
  drop() { this.q = null; this.air.drop((l) => !!l.ask); $('radio').classList.remove('ask'); $('ropts').replaceChildren(); if (!this.air.busy) $('radio').classList.remove('on'); }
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
  /** Aviso de emergencia general, arriba y centrado, hasta que se da por terminada. */
  alarm(title: string | null, text = '') { const a = $('alarm'); a.classList.toggle('on', !!title); if (title) { put($('alarmT'), title); put($('alarmP'), text); } }
  /** emergencias abiertas, junto al botón de radio */
  count(n: number) { const e = $('bCount'); e.hidden = !n; put(e, String(n)); }
  fade(v: boolean) { $('fade').classList.toggle('on', v); }
  update(dt: number) {
    this.award(dt);
    if (this.noteT > 0 && (this.noteT -= dt) <= 0) $('note').classList.remove('on');
    const was = this.air.busy; this.air.tick(dt); if (was && !this.air.busy) this.idle();
    const q = this.q; if (q && !this.air.busy && (q.t -= dt) <= 0) { this.drop(); q.end?.(); }
  }
  dev(t: string | null) { const d = $('dev'); d.hidden = t === null; if (t) d.textContent = t; }

  // ---------- hoja: opciones, plano, resumen
  private onClose: (() => void) | null = null;
  sheet(title: string, text: string, opts: Option[], o: { tabs?: Tab[]; bar?: Bar; stats?: [string, string][]; close?: string | null; onClose?: () => void } = {}) {
    this.open = true; $('sheet').classList.add('on'); $('sheetMap').hidden = true;
    $('sheetH').textContent = title; $('sheetP').textContent = text; $('sheetP').hidden = !text;
    $('sheetN').hidden = !o.tabs; $('sheetN').replaceChildren(...(o.tabs ?? []).map((t) => { const b = document.createElement('button'); b.textContent = t.label; b.setAttribute('aria-current', t.on ? 'page' : 'false'); b.onclick = () => { if (!t.on) { this.close(true); t.run(); } }; return b; }));
    $('sheetB').hidden = !o.bar; if (o.bar) { const q = o.bar; $('sheetBN').textContent = q.label; $('sheetBX').textContent = q.need > 1 ? `${new Intl.NumberFormat('es').format(q.now)} / ${new Intl.NumberFormat('es').format(q.need)} XP` : 'Nivel máximo'; $('sheetBB').style.transform = `scaleX(${(q.now / q.need).toFixed(3)})`; }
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

  /** Plano de la estación o de la zona baja: relieve real, con posición, aviso, zona de búsqueda, pistas cerradas y vehículos. */
  showMap(me: { x: number; z: number; heading: number }, target: { x: number; z: number; r?: number; label: string } | null, others: MapDot[], o: { tabs?: Tab[]; text?: string; valley?: boolean; shut?: ReadonlySet<string>; houses?: readonly (readonly number[])[]; opts?: Option[] } = {}) {
    this.sheet('Mapa', o.text ?? '', o.opts ?? [], { tabs: o.tabs });
    const c = $<HTMLCanvasElement>('sheetMap'); c.hidden = false; const low = !!o.valley, v = low ? VALLEY : WHOLE;
    const W = 520, H = 1016, tall = !low && innerHeight > innerWidth * 1.05, m = low ? (this.valley ??= drawMap(this.f, H, W, false, VALLEY, o.houses)) : (this.map ??= drawMap(this.f, H, W, false, WHOLE, o.houses));
    c.width = tall ? W : H; c.height = tall ? H : W; c.dataset.tall = tall ? '1' : ''; const at = project(v, H, W);
    const g = c.getContext('2d')!;
    const px = (x: number, z: number): [number, number] => { const [a, b] = at(x, z); return tall ? [W - b, a] : [a, b]; };
    if (tall) { g.setTransform(0, 1, -1, 0, W, 0); g.drawImage(m, 0, 0); g.setTransform(1, 0, 0, 1, 0, 0); } else g.drawImage(m, 0, 0);
    const F = '"Avenir Next", "Helvetica Neue", Arial, sans-serif', used: [number, number, number, number][] = [];
    // sectores de patrulla y pistas cerradas, por encima del relieve
    if (!low) { g.strokeStyle = 'rgba(20,24,30,.34)'; g.lineWidth = 1.5; g.setLineDash([2, 6]); for (const [a, b, d, e] of SECTOR_LINES) { g.beginPath(); g.moveTo(...px(a, b)); g.lineTo(...px(d, e)); g.stroke(); } g.setLineDash([]); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 17px ${F}`; g.fillStyle = 'rgba(20,24,30,.5)'; for (const q of SECTORS) { const [X, Y] = px(q.x, q.z); g.fillText(q.name.toUpperCase(), X, Y); } g.textAlign = 'left'; }
    for (const r of RUNS) if (o.shut?.has(r.id)) { for (const [col, lw] of [['#fff', 11], ['#9aa1a8', 7]] as const) { g.beginPath(); runLine(r).forEach(([x, z], i) => { const [X, Y] = px(x, z); i ? g.lineTo(X, Y) : g.moveTo(X, Y); }); g.lineJoin = g.lineCap = 'round'; g.strokeStyle = col; g.lineWidth = lw; g.stroke(); } g.strokeStyle = '#b0170f'; g.lineWidth = 3; for (const u of [0.2, 0.5, 0.8]) { const p = r.path[Math.floor(r.path.length * u)], [X, Y] = px(p.x, p.z); g.beginPath(); g.moveTo(X - 7, Y - 7); g.lineTo(X + 7, Y + 7); g.moveTo(X + 7, Y - 7); g.lineTo(X - 7, Y + 7); g.stroke(); } }
    const hit = (b: [number, number, number, number]) => used.some((u) => b[0] < u[2] && b[2] > u[0] && b[1] < u[3] && b[3] > u[1]);
    /** texto donde quepa sin pisar a otro: a la derecha, a la izquierda, debajo o encima */
    const text = (t: string, X: number, Y: number, size = 24, w = 500, gap = 15) => { g.font = `${w} ${size}px ${F}`; g.textBaseline = 'middle'; g.textAlign = 'left'; const tw = g.measureText(t).width, h = size * 0.62; let P: [number, number] | null = null; for (const [a, b] of [[X + gap, Y], [X - gap - tw, Y], [X - tw / 2, Y + gap + h], [X - tw / 2, Y - gap - h], [X + gap, Y + h * 1.7], [X + gap, Y - h * 1.7], [X - gap - tw, Y + h * 1.7]] as const) { const q = Math.min(Math.max(8, a), c.width - tw - 8); if (Math.abs(q - a) > 30 || b < 14 || b > c.height - 14 || hit([q - 2, b - h, q + tw + 2, b + h])) continue; P = [q, b]; break; } if (!P) return false; used.push([P[0] - 2, P[1] - h, P[0] + tw + 2, P[1] + h]); g.lineWidth = 6; g.lineJoin = 'round'; g.strokeStyle = 'rgba(255,255,255,.92)'; g.strokeText(t, ...P); g.fillStyle = '#14181e'; g.fillText(t, ...P); return true; };
    const inside = (x: number, z: number) => !low || (x > v.x0 && x < v.x1 && z < v.z0 && z > v.z1);
    const mark = (x: number, z: number, r: number, col: string, square = false) => { const [X, Y] = px(x, z); g.fillStyle = '#fff'; g.beginPath(); square ? g.roundRect(X - r - 2, Y - r - 2, r * 2 + 4, r * 2 + 4, 3) : g.arc(X, Y, r + 3, 0, 7); g.fill(); g.fillStyle = col; g.beginPath(); square ? g.roundRect(X - r, Y - r, r * 2, r * 2, 2) : g.arc(X, Y, r, 0, 7); g.fill(); used.push([X - r - 3, Y - r - 3, X + r + 3, Y + r + 3]); return [X, Y] as const; };
    const own: MapDot[] = (low ? [{ ...AID, label: 'Puesto médico' }, { ...HOSP, label: 'Hospital' }, { ...LIFT_BOT, label: 'Telecabina' }, { x: 116, z: -1225, label: 'Hotel Cumbre Alta' }, { x: 151, z: -1252, label: 'Hotel La Vaguada' }, { x: 84.5, z: -1269, label: 'Restaurante El Portillo' }, { x: 84.5, z: -1240, label: 'Café Nevero' }, { x: 117, z: -1290, label: 'Cordal Sport' }, { x: 138, z: -1290, label: 'Turismo y forfaits' }, { ...PARKING, label: 'Aparcamiento' }] : [{ ...BASE, label: 'Base de rescate' }, { ...AID, label: 'Puesto médico' }, { ...HOSP, label: 'Hospital' }, { ...LIFT_BOT, label: 'Telecabina' }, { ...CHAIR.bot, label: 'Telesilla' }, { ...REFUGE, label: 'La Collada' }, { ...TOWN, label: 'Pueblo y hoteles' }]).map((q) => ({ x: q.x, z: q.z, label: q.label })), F2 = low ? 20 : 23;
    const list = [...others.filter((q) => q.hot), ...own.map((q) => ({ ...q, own: true })), ...others.filter((q) => !q.hot)].filter((q) => inside(q.x, q.z)) as (MapDot & { own?: boolean })[], where = list.map((q) => mark(q.x, q.z, q.hot ? 8 : q.own ? 6 : 5, q.hot ? '#b0170f' : q.own ? '#14181e' : q.car ? '#c46a12' : '#1457b8', q.car)); let P: readonly [number, number] | null = null;
    if (target && inside(target.x, target.z)) { const [X, Y] = px(target.x, target.z); if (target.r) { const r = Math.abs(px(target.x, target.z - target.r)[low ? 1 : tall ? 1 : 0] - (low || tall ? Y : X)); g.beginPath(); g.arc(X, Y, r, 0, 7); g.fillStyle = 'rgba(176,23,15,.16)'; g.fill(); g.lineWidth = 3; g.strokeStyle = '#b0170f'; g.stroke(); P = [X, Y]; text(target.label, X, Y, 24, 600, r + 6); } else { P = mark(target.x, target.z, 9, '#b0170f'); text(target.label, ...P, 24, 600); } }
    const q = px(Math.min(v.x1, Math.max(v.x0, me.x)), Math.min(v.z0, Math.max(AREA.z0, me.z))); used.push([q[0] - 14, q[1] - 14, q[0] + 14, q[1] + 14]); list.forEach((d, i) => d.label && text(d.label, ...where[i], d.hot ? F2 + 1 : d.own ? F2 : F2 - 4, d.hot ? 600 : 500));
    if (inside(me.x, me.z)) { g.save(); g.translate(...q); g.rotate((low || tall ? Math.PI : Math.PI / 2) + me.heading); g.beginPath(); g.moveTo(0, -17); g.lineTo(12, 13); g.lineTo(0, 6); g.lineTo(-12, 13); g.closePath(); g.lineWidth = 6; g.strokeStyle = '#fff'; g.stroke(); g.fillStyle = '#1457b8'; g.fill(); g.restore(); }
  }
}
