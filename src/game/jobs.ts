/**
 * Servicios y operaciones especiales. Cada guion cuelga del mismo generador de avisos que los rescates: se reparte, se guarda y se
 * retoma igual (`at` y `memo` dicen por dónde iba). Aquí no hay cálculos médicos ni camilla salvo cuando la operación acaba en un rescate normal.
 */
import * as THREE from 'three';
import { clamp, lerp, wrapAngle } from '../core/math';
import { AID, BASE, CHAIR, pisteAt, RUNS } from '../world/layout';
import type { Game } from './game';
import { caseAt, OPS, type Mission, type Op } from './missions';
import type { Incident } from './ops';
import type { Person } from './people';
import { Visitor } from './visitors';

type Script = Generator<void, void, void>;
/** muelle de urgencias del hospital, dentro del lazo de acceso */
export const BAY = { x: 308.6, z: -1336, r: 5 };

/** Quien va detrás pisa por donde has pasado tú: así rodea árboles y redes sin pensar. */
export class Column {
  private trail: [number, number][] = []; gap = 0;
  constructor(readonly who: Person[], private near = 1.9, private step = 1.5) {}
  move(dt: number, me: { x: number; z: number }, v = 2.5) {
    const T = this.trail, l = T[T.length - 1]; if (!l || Math.hypot(l[0] - me.x, l[1] - me.z) > 0.6) T.push([me.x, me.z]); if (T.length > 400) T.splice(0, 100); this.gap = 0;
    this.who.forEach((p, i) => { let back = this.near + i * this.step, k = T.length - 1; while (k > 0 && back > 0) { back -= Math.hypot(T[k][0] - T[k - 1][0], T[k][1] - T[k - 1][1]); k--; }
      // de su sitio a la huella más cercana, y de ahí siguiendo la fila
      let b = k, d0 = 1e9; for (let q = Math.max(0, k - 90); q <= k; q++) { const d = Math.hypot(T[q][0] - p.pos.x, T[q][1] - p.pos.z); if (d <= d0) { d0 = d; b = q; } } const to = T[Math.min(k, b + 2)], far = Math.hypot(me.x - p.pos.x, me.z - p.pos.z); this.gap = Math.max(this.gap, far); p.act = 'stand';
      if (far < this.near + i * this.step * 0.8 || (b >= k && d0 < 0.5)) p.face(dt, Math.atan2(me.x - p.pos.x, -(me.z - p.pos.z))); else p.go(dt, to[0], to[1], clamp(0.9 + (far - this.near - i * this.step) * 0.45, 0.9, v), true); });
  }
}
/** Un claro sin árboles ni pistas cerca de un punto. */
function clearing(g: Game, x: number, z: number, r: number) { const w = g.d.world; let best = { x, z }, s0 = -1e9; for (let i = 0; i < 90; i++) { const a = i * 2.4, R = 6 * Math.sqrt(i), X = x + Math.cos(a) * R, Z = z + Math.sin(a) * R; let n = 0; for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) for (const o of g.d.phys.near(X + k * r * 0.7, Z + j * r * 0.7) ?? []) if (Math.hypot(o.x - X, o.z - Z) < r) n++; const q = -n * 3 - R * 0.05 + Math.min(0, (-w.field.edgeAt(X, Z) - r * 0.6)) * 0.5; if (q > s0) { s0 = q; best = { x: X, z: Z }; } } return best; }

/** Operación lista para abrirse: con su sitio real en la montaña. */
export function stageOp(g: Game, op: Op): Mission {
  const m: Mission = { ...OPS.find((q) => q.op === op)! }; if (op === 'alud') Object.assign(m, clearing(g, -262, -470, 13)); if (op === 'whiteout') Object.assign(m, clearing(g, m.x, m.z, 5));
  if (op === 'codigo') { const [x] = pisteAt(m.z); m.x = x; } if (op === 'cierre') { const z = clamp(g.pos.z, -900, -60); m.z = z; m.x = pisteAt(z)[0]; } if (op === 'silla') m.x = CHAIR.top.x + (CHAIR.bot.x - CHAIR.top.x) * ((CHAIR.top.z - m.z) / (CHAIR.top.z - CHAIR.bot.z)); return m;
}
/** ¿Se puede plantear este servicio ahora? Devuelve el aviso colocado o null. */
export function stageJob(g: Game, i: number, r: number): Mission | null {
  const c = caseAt(i, g.pos.z, 0), w = g.d.world;
  if (c.job === 'velocidad') { const v = speeder(g); if (!v) return null; return { ...c, x: v.pos.x, z: v.pos.z, place: placeOf(v.pos.x, v.pos.z) }; }
  if (c.job === 'cerrada') { const S = g.d.infra.gates.filter((q) => g.d.infra.shut.has(q.run.id) && g.dist(q.x, q.z) > 60 && !g.seen(q.x, q.z)).sort((a, b) => g.dist(a.x, a.z) - g.dist(b.x, b.z)), q = S[0]; if (!q) return null; const x = q.x + q.dx * 17, z = q.z + q.dz * 17; if (g.seen(x, z)) return null; return { ...c, x, z, place: `Pista ${q.run.n}, ${q.run.name}` }; }
  if (c.job === 'traslado') { if (g.van.here || g.amb.state !== 'dentro' || g.vanWant || g.dist(AID.x, AID.z) < 70 || g.seen(21, -1289, 260)) return null; return { ...c, x: 21, z: -1289, place: 'Puesto médico del valle' }; }
  const roam = g.roam(r), z = roam.z, k = pisteAt(z), e = roam.h > 0 ? 1 : -1; if (!roam) return null;
  const x = c.job === 'obstaculo' ? k[0] + e * k[1] * 0.3 : c.job === 'baliza' ? k[0] + e * (k[1] - 0.6) : k[0] + e * (k[1] - 2.2); void w; return { ...c, x, z, place: placeOf(x, z) };
}
const placeOf = (x: number, z: number) => { const k = pisteAt(z); if (Math.abs(x - k[0]) < k[1] + 4) return `Pista azul, ${z > -300 ? 'tramo alto' : z > -650 ? 'tramo medio' : z > -980 ? 'pala del bosque' : 'tramo bajo'}`; let b = RUNS[0], d = 1e9; for (const r of RUNS) for (const p of r.path) { const q = Math.hypot(p.x - x, p.z - z); if (q < d) { d = q; b = r; } } return `Pista ${b.n}, ${b.name}`; };
/** Uno de los que bajan solos, por encima de Alfa o cerca: así se le puede dar el alto. */
function speeder(g: Game) { return g.skiers.list.filter((v) => v.state === 'esqui' && v.boss === null && v.size > 0.9 && v.level > 0 && !v.out && v.pos.z > -820 && v.pos.z < -60 && v.pos.z - g.pos.z > -40 && v.pos.z - g.pos.z < 420 && g.dist(v.pos.x, v.pos.z) > 50).sort((a, b) => g.dist(a.pos.x, a.pos.z) - g.dist(b.pos.x, b.pos.z))[0] ?? null; }

/** Personas que trae cada servicio, colocadas al abrir el aviso. */
export function layJob(g: Game, i: Incident) {
  const m = i.mission, fall = g.fall(m.x, m.z), P = (x: number, z: number, h: number, act: Person['act'] = 'stand', size = 1, list = g.hurtP) => { const p = g.body(list); p.resize(size); p.place(x, z, h, act); return p; };
  const reach = (p: Person) => { i.patients.push(p); return p; }; i.patients = []; i.friends = [];
  if (m.job === 'menor') { reach(P(m.x, m.z, fall + 1, 'stand', m.size)); const q = meet(g, m); i.friends.push(P(q.x, q.z, g.fall(q.x, q.z) + Math.PI, 'wave', 1, g.pals)); }
  else if (m.job === 'velocidad') { const v = speeder(g); if (v) { v.rush = 1.45; reach(v); } }
  else if (m.job === 'cerrada') reach(P(m.x, m.z, fall + 0.4, 'stand'));
  else if (m.job === 'traslado') { const p = P(m.x, m.z, 0, 'lie'); reach(p); ready(g, p); }
  else if (m.job === 'whiteout') for (const k of [0, 1, 2]) { const q = stray(g, m, k); reach(P(q.x, q.z, k * 2, k === 1 ? 'sit' : 'stand')); if (k === 1) i.patients[1].pos.y -= 0.42; }
  else if (m.job === 'silla') { const C = g.d.base.chair; C.running = false; m.pods = [hung(g, 0, -1)]; m.pods.push(hung(g, 1, m.pods[0])); for (const k of [0, 1, 2, 3]) { reach(P(m.x, m.z, 0, 'stand', k === 1 ? 0.76 : 1)); } sitAll(g, m, i.patients, 0); }
  else if (m.job === 'lockdown') { const q = straggler(g); reach(P(q.x, q.z, 1, 'sit')).pos.y -= 0.42; }
}
/** Lo que se ve en la nieve mientras el aviso está abierto: balizas, tronco o alud. También al cargar la partida. */
export function dress(g: Game, i: Incident) {
  const m = i.mission, P = g.props, memo = (i.ctx as { memo?: { who?: number; k?: number } } | undefined)?.memo ?? {}; if (m.op === 'alud') { P.debris(m.x, m.z, g.fall(m.x, m.z)); g.propAt = { x: m.x, z: m.z }; }
  if (m.job === 'baliza') for (const k of [0, 1]) { const q = poleAt(m, k); P.pole(k, q.x, q.z, k, k < (memo.who ?? 0) ? 1 : 0); } if (m.job === 'obstaculo') logAt(g, m, memo.k ?? 0);
}
const poleAt = (m: Mission, k: number) => { const e = m.x > pisteAt(m.z)[0] ? 1 : -1, z = m.z - k * 9, q = pisteAt(z); return { x: q[0] + e * (q[1] - 0.4), z }; };
/** tronco a medio apartar: `u` de 0 a 1 */
const logAt = (g: Game, m: Mission, u: number) => { const k = pisteAt(m.z), e = m.x > k[0] ? 1 : -1, x1 = k[0] + e * (k[1] + 2.4), x = lerp(m.x, x1, u); g.props.log(x, m.z - u * 1.5, 0.25); g.hazard = u < 0.95 ? { x, z: m.z } : null; return { e, x1 }; };
/** La ambulancia espera junto al puesto médico con el paciente ya dentro. */
function ready(g: Game, p: Person) { g.van.restore({ state: 'parada', s: 0, speed: 0 }); g.van.hand(); g.van.care = true; g.amb.stow(g.vanBay(), p); }
const meet = (g: Game, m: Mission) => { const z = m.z - 46, k = pisteAt(z), e = m.x > pisteAt(m.z)[0] ? 1 : -1; void g; return { x: k[0] + e * (k[1] - 2.4), z }; };
const stray = (g: Game, m: Mission, k: number) => clearing(g, m.x + [0, 24, 46][k], m.z + [0, -26, 10][k], 3);
const straggler = (g: Game) => { const z = -690, k = pisteAt(z); void g; return { x: k[0] + k[1] - 3, z }; };

// ---------------------------------------------------------------- piezas comunes
function* goTo(g: Game, text: string, x: number, z: number, r = 7, label = g.mission!.title): Script { g.goal(text, { x, z, label }); while (g.dist(x, z) > r || g.speed > 2.4) yield; }
function* gear(g: Game): Script { if (!g.bag) { const s = g.spot('locker'); g.goal('Coge tu mochila en la taquilla', { ...s, label: 'Taquilla' }); yield* g.wait(() => g.bag); } }
/** Lleva a quien sea hasta un punto. */
function* lead(g: Game, who: Person[], to: { x: number; z: number; label: string }, text: string, r = 5, v = 2.5, rope = false, via: { x: number; z: number }[] = []): Script {
  const c = new Column(who), P = g.props, left = via.slice(); let told = 0; g.goal(text, left.length ? { ...left[0], label: 'Paso' } : to); for (;;) { if (left.length && g.dist(left[0].x, left[0].z) < 1.3) { left.shift(); g.goal(text, left.length ? { ...left[0], label: 'Paso' } : to); } const far = g.mode === 'walk' || g.mode === 'ski' ? c : null; if (far) c.move(g.step, g.pos, v); told -= g.step; if (c.gap > 24 && told <= 0) { told = 12; g.d.hud.note('Espera: se quedan atrás', 3); }
    if (rope) who.forEach((p, i) => { const a = i ? who[i - 1].pos : g.pos, A = new THREE.Vector3(a.x, a.y + 0.95, a.z), B = new THREE.Vector3(p.pos.x, p.pos.y + 0.95, p.pos.z); if (A.distanceTo(B) < 9) P.line(i, A, B); else P.lines[i].visible = false; });
    if (!left.length && who.every((p) => Math.hypot(p.pos.x - to.x, p.pos.z - to.z) < r + 2.5) && g.dist(to.x, to.z) < r) break; yield; } for (const p of who) p.act = 'stand'; for (const l of P.lines) l.visible = false;
}
/** Los guiones, por tipo de servicio. */
export function* job(g: Game, m: Mission): Script { while (g.mode === 'ride') { g.goal(g.trip?.pod !== undefined ? 'Termina el viaje en el telesilla' : 'Termina el viaje y sal de la cabina'); yield; } yield* gear(g); yield* ({ menor, velocidad, cerrada, baliza, obstaculo, traslado, whiteout, silla, lockdown })[m.job!](g, m); }

// ---------------------------------------------------------------- servicios
function* menor(g: Game, m: Mission): Script {
  const kid = g.patient, i = g.inc!, to = meet(g, m), mon = g.friend;
  if (g.at < 1) { g.ops.set(i, 'EN CAMINO'); yield* goTo(g, `Busca al niño: ${m.place.toLowerCase()}`, m.x, m.z, 7, 'Niño'); g.ops.set(i, 'EN ATENCIÓN'); g.say('Niño', 'Me he perdido. Iban todos delante y ya no los veo.'); g.mark(1); }
  if (g.at < 2) { g.goal('Habla con él', { x: m.x, z: m.z, label: 'Niño' }); yield* g.act({ x: kid.pos.x, z: kid.pos.z, r: 2.6, label: 'Agacharte y tranquilizarlo', hold: 1.6, act: 'kneel', run: () => {} }); g.say('Niño', 'Vale. Voy contigo.'); g.tell('Central, tengo al niño. Está bien. Lo llevo con su monitora.'); g.mark(2); }
  if (g.at < 3) { yield* lead(g, [kid], { ...to, label: 'Monitora' }, 'Acompáñalo despacio hasta su monitora', 4, 2.3); g.mark(3); }
  mon.act = 'stand'; g.say('Monitora', '¡Aquí estás! Gracias. Lo estábamos buscando por todas partes.'); let t = 0; while (t < 2.5) { t += g.step; mon.face(g.step, Math.atan2(kid.pos.x - mon.pos.x, -(kid.pos.z - mon.pos.z))); kid.go(g.step, mon.pos.x + 0.9, mon.pos.z - 0.4, 1.2); yield; } g.finish(m);
}
/** Conversación de una infracción: se identifica, se mira si ya lo habían avisado y se decide. */
function* sanction(g: Game, who: string, excuse: string, grave: string, warned: number): Generator<void, 'aviso' | 'forfait', void> {
  if (!g.memo.leg) { g.say(who, excuse); while (g.d.hud.talking) yield; } g.say('Central', warned ? 'Ese forfait ya tiene una advertencia de hoy.' : grave ? 'Sin advertencias hoy. ' + grave : 'Sin advertencias hoy. Es la primera.'); g.memo.leg = 1; while (g.d.hud.talking) yield;
  let r = -1; while (r < 0) { r = yield* g.talk('Central', '¿Qué haces, Alfa?', ['Le doy una advertencia', 'Le retiro el forfait'], 40); yield; }
  const need = grave || warned > 0 ? 1 : 0; if (r !== need) { g.wrong++; g.say('Central', need ? 'Recibido, aunque era para retirárselo.' : 'Recibido. Para una primera vez bastaba con avisarle.'); } else g.say('Central', r ? 'Recibido. Forfait anulado para hoy.' : 'Recibido. Queda apuntada la advertencia.');
  if (r) { g.fines.out++; g.say(who, 'Vaya. Bajo andando a la salida, entonces.'); } else { g.fines.warn++; g.say(who, 'Entendido. Bajo más tranquilo.'); } return r ? 'forfait' : 'aviso';
}
function* velocidad(g: Game, m: Mission): Script {
  const v = g.patient as Visitor, i = g.inc!; if (!(v instanceof Visitor)) { g.close('Ya no está en la pista'); return; } const gone = () => !['esqui', 'prepara', 'recoge', 'caido', 'vuelve'].includes(v.state), follow = () => { m.x = i.x = v.pos.x; m.z = i.z = v.pos.z; };
  if (g.at < 1) { g.ops.set(i, 'EN CAMINO'); v.rush = Math.max(v.rush, 1.45); g.goal('Ponte en su trazada y dale el alto', { x: v.pos.x, z: v.pos.z, label: 'Esquiador rápido' }); let ok = false;
    while (!ok) { follow(); g.aim(v.pos.x, v.pos.z); if (gone()) { v.rush = 0; g.close('Ha salido de la pista. Lo identifican en el valle.'); return; } const d = g.dist(v.pos.x, v.pos.z); g.stepActs = d < 32 ? [{ x: g.pos.x, z: g.pos.z, r: 1, label: 'Darle el alto', modes: ['walk', 'ski', 'drive'], prio: 7, run: () => { ok = true; } }] : []; yield; }
    g.stepActs = []; g.tell('¡Alto! Patrulla de pistas.'); v.rush = 0; v.stop = true; g.ops.set(i, 'EN ATENCIÓN'); g.mark(1); }
  if (g.at < 2) { v.stop = true; g.goal('Acércate a hablar con él', { x: v.pos.x, z: v.pos.z, label: 'Esquiador' }); while (g.dist(v.pos.x, v.pos.z) > 5 || g.speed > 2 || v.speed > 1) { follow(); g.aim(v.pos.x, v.pos.z); if (gone()) { v.stop = false; g.close('Ha salido de la pista. Lo identifican en el valle.'); return; } yield; }
    const grave = v.id % 3 === 0 ? 'Pero nos dicen que ha estado a punto de llevarse a un niño.' : ''; g.goal('Decide qué hacer', { x: v.pos.x, z: v.pos.z, label: 'Esquiador' }); const r = yield* sanction(g, 'Esquiador', '¿Iba rápido? No me había dado cuenta.', grave, v.warns); if (r === 'aviso') { v.warns++; v.calmed = true; } else v.out = true; v.stop = false; g.mark(2); }
  g.finish(m);
}
function* cerrada(g: Game, m: Mission): Script {
  const p = g.patient, i = g.inc!, q = g.d.infra.gates.slice().sort((a, b) => Math.hypot(a.x - m.x, a.z - m.z) - Math.hypot(b.x - m.x, b.z - m.z))[0], out = { x: q.x - q.dx * 5, z: q.z - q.dz * 5 };
  if (g.at < 1) { g.ops.set(i, 'EN CAMINO'); yield* goTo(g, `Entra en la pista cerrada: ${q.run.name}`, m.x, m.z, 6, 'Persona'); g.ops.set(i, 'EN ATENCIÓN'); g.mark(1); }
  if (g.at < 2) { g.goal('Habla con él', { x: p.pos.x, z: p.pos.z, label: 'Persona' }); const grave = g.storm > 0.3 || q.run.level === 'negra' ? 'Pero esa pista está cerrada por riesgo grave: pone en peligro a quien vaya a buscarlo.' : ''; yield* sanction(g, 'Esquiador', 'Vi la cuerda, pero había huellas y pensé que se podía.', grave, 0); g.mark(2); }
  yield* lead(g, [p], { ...out, label: 'Salida' }, 'Acompáñalo fuera del cierre, por el paso entre las cuerdas', 4, 2.0, false, [[-2.2, 5.4], [-2, 1.8], [2, 1.5], [2.2, -1.8]].map(([u, a]) => ({ x: q.x - q.dz * u + q.dx * a, z: q.z + q.dx * u + q.dz * a }))); g.finish(m);
}
function* baliza(g: Game, m: Mission): Script {
  const i = g.inc!, P = g.props, at = (k: number) => poleAt(m, k), up = () => g.memo.who ?? 0; for (const k of [0, 1]) { const q = at(k); P.pole(k, q.x, q.z, k, k < up() ? 1 : 0); }
  if (g.at < 1) { g.ops.set(i, 'EN CAMINO'); yield* goTo(g, `Busca las balizas caídas: ${m.place.toLowerCase()}`, m.x, m.z, 9, 'Balizas'); g.ops.set(i, 'EN ATENCIÓN'); g.mark(1); }
  for (let k = up(); k < 2; k++) { const q = at(k); g.goal(`Clava las balizas (${k} de 2)`, { ...q, label: 'Baliza' }); let done = false; g.stepActs = [{ ...q, r: 2.2, label: 'Clavar la baliza', hold: 2.6, act: 'work', prio: 5, run: () => { done = true; } }]; while (!done) { P.pole(k, q.x, q.z, k, clamp(g.pressing / 2.2, 0, 1)); yield; } g.stepActs = []; P.pole(k, q.x, q.z, k, 1); g.d.sound.prop('nieve', 0.8); g.memo.who = k + 1; }
  g.tell('Central, balizas en su sitio. Borde de pista señalizado.'); g.finish(m);
}
function* obstaculo(g: Game, m: Mission): Script {
  const i = g.inc!, P = g.props, put = () => logAt(g, m, g.memo.k ?? 0), { e, x1 } = put();
  if (g.at < 1) { g.ops.set(i, 'EN CAMINO'); yield* goTo(g, `Ve hasta el tronco: ${m.place.toLowerCase()}`, m.x, m.z + 4, 9, 'Tronco'); g.ops.set(i, 'EN ATENCIÓN'); g.mark(1); }
  if (g.at < 2) { const q = { x: m.x, z: m.z + 15 }; g.goal('Pon un cono unos metros más arriba', { ...q, label: 'Cono' }); yield* g.act({ ...q, r: 3.5, label: 'Poner el cono', hold: 0.9, act: 'work', run: () => { g.marks.put(0, g.pos.x, g.pos.z - 0.7); g.d.sound.prop('nieve', 0.7); } }); g.mark(2); }
  if (g.at < 3) { const near = () => ({ x: P.trunk.position.x + e * 2.5, z: P.trunk.position.z }); g.goal('Arrastra el tronco fuera de la pista', { ...near(), label: 'Tronco' }); while ((g.memo.k ?? 0) < 1) { const q = near(); g.stepActs = [{ ...q, r: 1.9, label: 'Mantén para arrastrar', hold: 1e9, act: 'work', prio: 5, face: false, run: () => {} }]; if (g.pressing > 0.25 && g.mode === 'walk') { g.memo.k = Math.min(1, (g.memo.k ?? 0) + g.step * 0.55 / Math.max(3, Math.abs(x1 - m.x))); put(); const n = near(), W = g.walk; W.pos.x = lerp(W.pos.x, n.x, Math.min(1, g.step * 6)); W.pos.z = lerp(W.pos.z, n.z, Math.min(1, g.step * 6)); W.heading += wrapAngle(Math.atan2(-e, 0) - W.heading) * Math.min(1, g.step * 6); g.aim(n.x, n.z); } yield; } g.stepActs = []; g.hazard = null; g.mark(3); }
  if (g.marks.up) { const c = g.marks.list[0].position; g.goal('Recoge el cono', { x: c.x, z: c.z, label: 'Cono' }); yield* g.act({ x: c.x, z: c.z, r: 2, label: 'Recoger el cono', hold: 0.5, act: 'work', run: () => g.marks.take(0) }); }
  g.tell('Central, pista despejada.'); g.finish(m);
}
function* traslado(g: Game, m: Mission): Script {
  const i = g.inc!, V = g.van, p = g.patient; if (!V.here) ready(g, p); if (!i.vehicles.includes('Ambulancia')) i.vehicles.push('Ambulancia'); g.calm ??= 88; const gate = () => { const s = Math.sin(V.heading), c = -Math.cos(V.heading); return { x: V.pos.x + s * 1.2 + c * 1.7, z: V.pos.z + c * 1.2 - s * 1.7 }; };
  if (g.at < 1) { g.ops.set(i, 'EN CAMINO'); g.goal('Baja al valle y ponte al volante de la ambulancia', { ...gate(), label: 'Ambulancia' }); while (g.auto !== V.drive) { const q = gate(); g.stepActs = [{ ...q, r: 2.1, label: 'Conducir la ambulancia', prio: 7, run: () => g.drive(V.drive) }]; yield; } g.stepActs = []; g.say('Sanitario', 'Vamos listos aquí atrás. Con suavidad, por favor.'); V.van.blue = 1; g.mark(1); }
  if (g.at < 2) { g.ops.set(i, 'EVACUACIÓN'); g.goal('Lleva al paciente a urgencias', { x: BAY.x, z: BAY.z, label: 'Urgencias' }); let warn = 0; for (;;) { const c = V.drive.car; warn -= g.step; if (c.impact > 0.25) g.calm = Math.max(5, g.calm! - 34 * c.impact * g.step * 3); if (Math.abs(c.latAcc) > 3.2 || c.accel < -5.5) { g.calm = Math.max(5, g.calm! - 7 * g.step); if (warn <= 0) { warn = 9; g.say('Sanitario', 'Más despacio. Aquí atrás se nota todo.'); } } if (Math.hypot(c.pos.x - BAY.x, c.pos.z - BAY.z) < BAY.r && Math.abs(c.speed) < 0.4) break; yield; }
    yield* g.act({ x: BAY.x, z: BAY.z, r: 12, modes: ['drive', 'walk'], label: 'Entregar al paciente', prio: 8, run: () => {} }); let done = false; g.go(() => { g.amb.hide(); p.on = false; p.tilt = null; V.want[0] = V.want[1] = 0; done = true; }); while (!done) yield; g.say('Urgencias', 'Lo tenemos. Pasa directo a observación.'); g.mark(2); }
  if (g.calm! < 45) g.wrong++; if (g.at < 3) { V.van.blue = 0; const r = yield* g.talk('Central', 'Traslado cerrado, Alfa. ¿Cómo vuelves?', ['Que me acerquen a la base', 'Me quedo por aquí'], 30); if (r === 0) { let ok = false; while (g.travel0) yield; g.go(() => { g.d.day.hour = Math.min(23.9, g.d.day.hour + 0.3); g.set('walk'); g.walk.place(-36, 24, -2.2); g.d.chase.snapWalk(g.walk); ok = true; }); while (!ok) yield; } g.mark(3); }
  g.finish(m);
}

// ---------------------------------------------------------------- operaciones especiales
function* whiteout(g: Game, m: Mission): Script {
  const i = g.inc!, L = i.patients, n = () => g.memo.who ?? 0; g.stormTo = 1;
  if (g.at < 1) { g.ops.set(i, 'EN CAMINO'); g.d.hud.note('Se ve a pocos metros. Fíate del receptor', 5); g.mark(1); }
  const names = ['Esquiadora', 'Esquiador', 'Esquiador'], lines = ['¡Aquí! No me he movido del sitio.', 'No siento los pies. No sabía hacia dónde ir.', 'Os oía, pero no veía a nadie.'], c = new Column(L.slice(0, n()));
  for (let k = n(); k < 3; k++) { const p = L[k]; g.sig = 0.01; g.beaconAt = { x: p.pos.x, z: p.pos.z }; g.goal(`Encuentra al grupo (${k} de 3)`, { x: p.pos.x + 9, z: p.pos.z - 7, r: 26, label: 'Señal' }); while (g.dist(p.pos.x, p.pos.z) > 5) { c.move(g.step, g.pos); yield; } g.sig = 0; g.beaconAt = null; g.ops.set(i, 'EN ATENCIÓN'); g.say(names[k], lines[k]); let ok = false; g.goal('Átalo a tu cuerda', { x: p.pos.x, z: p.pos.z, label: 'Esquiador' }); g.stepActs = [{ x: p.pos.x, z: p.pos.z, r: 2.4, label: 'Atarlo a la cuerda', hold: 1.8, act: 'work', prio: 6, run: () => { ok = true; } }]; while (!ok) { c.move(g.step, g.pos); yield; } g.stepActs = []; if (p.act === 'sit') { p.act = 'stand'; p.pos.y = g.d.world.height(p.pos.x, p.pos.z); } c.who.push(p); g.memo.who = k + 1; g.d.sound.tone('ok'); }
  if (g.at < 2) { g.ops.set(i, 'EVACUACIÓN'); g.tell('Central, tengo a los tres. Vamos en cordada hacia la base.'); yield* lead(g, L, { x: BASE.x + 12, z: BASE.z - 15, label: 'Base' }, 'Llévalos en cordada hasta la base', 6, 2.5, true); g.mark(2); }
  g.say('Esquiadora', 'Pensaba que no salíamos de esta. Gracias.'); g.finish(m);
}
/** pasajeros en su plaza: los dos de cada silla, sentados con las manos en la barra */
function sitAll(g: Game, m: Mission, L: Person[], from: number) { const C = g.d.base.chair; L.forEach((p, n) => { if (n < from) return; const q = C.seat(m.pods![n >> 1], 1 + (n % 2)); p.pos.set(q.x, q.y - 0.6, q.z); p.heading = q.h; p.act = 'silla'; p.low = 1; p.tilt = null; }); }
/** dos sillas ocupadas, a la altura a la que han quedado */
function hung(g: Game, k: number, no: number) { const c = g.d.base.chair, zs = [-455, -560]; let b = 0, d0 = 1e9; c.chairs.forEach((q, i) => { if (Math.cos(q.yaw) > 0 || i === no || g.skiers.list.some((v) => v.pod === i)) return; const d = Math.abs(q.z - zs[k]); if (d < d0) { d0 = d; b = i; } }); return b; }
function* silla(g: Game, m: Mission): Script {
  const C = g.d.base.chair, i = g.inc!, L = i.patients, w = g.d.world, rope = g.rope; C.running = false; const at = (k: number, s: number) => C.seat(m.pods![k], 1 + s);
  if (g.at < 1) { g.ops.set(i, 'EN CAMINO'); if (g.kit < 1) { g.kit = 1; g.say('Apoyo', 'Te dejo cuerdas y arneses al pie de la línea.'); } g.mark(1); }
  for (let n = g.memo.who ?? 0; n < 4; n++) { const k = n >> 1, s = at(k, n % 2), gx = s.x, gz = s.z, gy = w.height(gx, gz), p = L[n];
    if ((g.memo.leg ?? -1) < k) { yield* goTo(g, k ? 'Sigue hasta la segunda silla' : 'Ve hasta la primera silla parada', gx, gz, 9, 'Silla'); g.ops.set(i, 'EN ATENCIÓN'); g.say(k ? 'Pasajero' : 'Pasajera', k ? 'Aquí arriba. Se está haciendo de noche.' : 'Estoy con mi hijo. Tiene mucho frío. Bájalo a él primero.'); g.goal('Asegura la cuerda bajo la silla', { x: gx, z: gz, label: 'Cuerda' }); yield* g.act({ x: gx, z: gz, r: 3, label: 'Asegurar la cuerda', hold: 2.4, act: 'work', run: () => {} }); g.memo.leg = k; }
    rope.visible = true; g.d.chase.up = 1; g.ops.set(i, 'EVACUACIÓN'); const top = s.y + 2.1; let u = g.memo.k ?? 0; const first = k === 0 ? [1, 0][n % 2] : n % 2, q = L[k * 2 + first]; void p;
    const set = () => { q.act = u > 0.02 ? 'sit' : 'silla'; q.low = 0; q.pos.set(gx, lerp(s.y - 0.6, gy - 0.35, u), gz); rope.position.set(gx, q.pos.y + 1.2, gz); rope.scale.set(1, Math.max(0.1, top - q.pos.y - 1.2), 1); }; set(); g.goal(`Baja a los pasajeros (${n} de 4)`, { x: gx, z: gz, label: 'Cuerda' }); g.stepActs = [{ x: gx, z: gz, r: 5, label: 'Mantén para dar cuerda', hold: 1e9, act: 'work', prio: 6, run: () => {} }];
    while (u < 1) { if (g.pressing > 0) u = g.memo.k = Math.min(1, u + g.step / 6); set(); yield; } g.stepActs = []; g.d.sound.tone('ok'); q.pos.y = gy; q.act = 'stand'; const e = n % 2 ? 2.2 : -2.2; while (!q.go(g.step, gx + e, gz + 1.7)) yield; q.heading = Math.atan2(g.pos.x - q.pos.x, -(g.pos.z - q.pos.z)); g.memo.who = n + 1; g.memo.k = 0; if (n % 2) { rope.visible = false; g.d.chase.up = 0; }
  }
  if (g.at < 2) { const q = L[3].pos; g.goal('Dales mantas y comprueba que están bien', { x: q.x, z: q.z, label: 'Pasajeros' }); yield* g.act({ x: q.x, z: q.z, r: 3.5, label: 'Dar las mantas térmicas', hold: 2, act: 'work', run: () => {} }); g.mark(2); }
  C.running = true; g.say('Remontes', 'Motor auxiliar en marcha. Vaciamos el resto de la línea despacio. Gracias, Alfa.'); g.finish(m);
}
function* lockdown(g: Game, m: Mission): Script {
  const i = g.inc!, zs = [-150, -450, -690, -1000, -1180], names = ['tramo alto', 'tramo medio', 'pala del bosque', 'tramo bajo', 'llegada al valle'], p = g.patient; g.stormTo = 0.55;
  if (g.at < 1) { let r = -1; while (r < 0) { r = yield* g.talk('Central', 'Alfa, ¿confirmas el cierre total?', ['Confirmado, cerrad todo'], 30); yield; } g.lockdown(true); g.say('Megafonía', 'Por viento fuerte, la estación cierra. Diríjanse al valle, por favor.'); g.chat('Bravo', 'Bravo barre Los Enebros, La Solana y El Mirador.'); g.chat('Charlie', 'Charlie barre El Barranco y La Canal.'); g.ops.set(i, 'EN CAMINO'); g.mark(1); }
  for (let k = g.memo.leg ?? 0; k < zs.length; k++) { if (zs[k] > g.pos.z + 120 && k < 2 && !g.memo.leg) { g.memo.leg = k + 1; continue; } const z = zs[k], x = pisteAt(z)[0]; if (k === 2) { const q = p.pos; if (!g.memo.treated) { yield* goTo(g, 'Comprueba la pala del bosque', q.x, q.z, 6, 'Barrido'); g.ops.set(i, 'EN ATENCIÓN'); g.say('Esquiadora', 'Me ha tirado una racha y no me atrevo a seguir.'); yield* g.act({ x: q.x, z: q.z, r: 2.8, label: 'Ayudarla a levantarse', hold: 1.6, act: 'work', run: () => { p.act = 'stand'; p.pos.y = g.d.world.height(p.pos.x, p.pos.z); } }); g.memo.treated = true; } const t = { x: pisteAt(-735)[0] + pisteAt(-735)[1] - 3, z: -735 }; yield* lead(g, [p], { ...t, label: 'Zona abrigada' }, 'Acompáñala hasta la zona abrigada', 5, 2.4); g.say('Apoyo', 'La veo. La bajo yo con la moto.'); g.ops.set(i, 'EN CAMINO'); }
    else { g.goal(`Barrido: ${names[k]}`, { x, z, label: 'Barrido' }); while (g.dist(x, z) > 26) yield; } g.d.sound.tone('ok'); g.d.hud.note(`${names[k][0].toUpperCase()}${names[k].slice(1)}, despejado`); g.memo.leg = k + 1; }
  g.tell('Central, La Vaguada está vacía.'); g.say('Central', 'Recibido. Bravo y Charlie confirman las suyas. No queda nadie en la montaña.'); g.finish(m);
}
/** Antes del rescate normal: señal, sonda y pala. */
export function* dig(g: Game, m: Mission): Script {
  const P = g.props, p = g.patient, w = g.d.world, i = g.inc!, h = g.fall(m.x, m.z); P.debris(m.x, m.z, h);
  if (!g.memo.leg) { p.on = false; g.goal('Busca con el receptor sobre los restos del alud', { x: m.x + 11, z: m.z + 9, r: m.search, label: 'Alud' }); g.sig = 0.01; while (g.dist(m.x, m.z) > 3.2 || g.speed > 2) yield; g.sig = 0; g.ops.set(i, 'EN ATENCIÓN'); g.d.sound.tone('ok'); g.say('Central', 'Señal máxima. Está justo debajo. Sondea y cava.'); g.memo.leg = 1; }
  if (g.memo.leg < 2) { const q = [[1.1, 0.7], [-0.9, 0.4], [0, 0]]; for (let k = g.memo.who ?? 0; k < 3; k++) { const x = m.x + q[k][0], z = m.z + q[k][1]; g.goal(`Sondea la nieve (${k} de 3)`, { x, z, label: 'Sonda' }); let ok = false; g.stepActs = [{ x, z, r: 2.4, label: 'Sondear', hold: 1.5, act: 'work', prio: 6, run: () => { ok = true; } }]; while (!ok) { P.probe.visible = g.pressing > 0; P.probe.position.set(x, w.height(x, z) - clamp(g.pressing, 0, 1.3) * (k === 2 ? 0.7 : 1.3), z); yield; } g.stepActs = []; g.memo.who = k + 1; g.d.hud.note(k < 2 ? 'Nada. Prueba al lado' : '¡Contacto! Deja la sonda puesta', 3); } g.memo.leg = 2; }
  P.probe.visible = true; P.probe.position.set(m.x, w.height(m.x, m.z) - 0.7, m.z); g.goal('Cava hasta llegar a la persona', { x: m.x, z: m.z, label: 'Pala' }); g.stepActs = [{ x: m.x, z: m.z, r: 2.6, label: 'Mantén para cavar', hold: 1e9, act: 'shovel', prio: 6, run: () => {} }]; let puff = 0;
  while ((g.memo.k ?? 0) < 1) { if (g.pressing > 0) { g.memo.k = Math.min(1, (g.memo.k ?? 0) + g.step / 11); if ((puff -= g.step) < 0) { puff = 0.85; g.d.sound.prop('nieve', 0.9); for (let n = 0; n < 7; n++) g.d.spray.puff(m.x + (Math.random() - 0.5), w.height(m.x, m.z) + 0.2, m.z + (Math.random() - 0.5), (Math.random() - 0.5) * 2, 1.2 + Math.random(), (Math.random() - 0.5) * 2, 0.14, 0.7, 0.5); } } const k = g.memo.k ?? 0; if (k > 0.35) { if (!p.on) p.place(m.x, m.z, h + Math.PI / 2, 'lie'); p.pos.y = w.height(m.x, m.z) - 0.55 * (1 - clamp((k - 0.35) / 0.65, 0, 1)); } yield; }
  g.stepActs = []; P.probe.visible = false; p.pos.y = w.height(m.x, m.z); g.say('Accidentado', m.after); m.after = 'Mejor. Gracias.';
}
/** Tres heridos: se valora a los tres, se elige a quién llevas tú y los otros van a Bravo y Charlie. */
export function* triage(g: Game, m: Mission): Script {
  const ids = m.ids ?? [], all = () => [g.inc!, ...ids.map((id) => g.ops.list.find((q) => q.id === id)!)].filter(Boolean), say = [m.finding, 'Me duele mucho la pierna, pero puedo hablar.', 'Solo es la muñeca. Atended primero a los demás.'];
  const L = all(), order = [1, 0, 2].filter((k) => k < L.length); yield* goTo(g, `Llega hasta los heridos: ${m.place.toLowerCase()}`, m.x, m.z, 13, 'Heridos'); g.ops.set(g.inc!, 'EN ATENCIÓN');
  for (let n = g.memo.who ?? 0; n < order.length; n++) { const q = L[order[n]].patients[0]; g.goal(`Valora a los tres (${n} de ${order.length})`, { x: q.pos.x, z: q.pos.z, label: `Herido ${n + 1}` }); yield* g.act({ x: q.pos.x, z: q.pos.z, r: 2.4, label: 'Valorar y pasar al siguiente', hold: 1.6, act: 'kneel', run: () => {} }); g.say(`Herido ${n + 1}`, say[order[n]]); g.memo.who = n + 1; }
  if (!g.memo.leg) { while (g.d.hud.talking) yield; let r = -1; for (;;) { r = yield* g.talk('Central', 'Alfa, ¿a quién atiendes tú primero?', ['Al 1, el de la pierna', 'Al 2, el de la espalda', 'Al 3, el de la muñeca']); if (r === 1) break; if (r >= 0) { g.wrong++; g.say('Central', 'Ese puede esperar unos minutos. ¿Quién no siente las piernas?'); while (g.d.hud.talking) yield; } yield; } g.memo.leg = 1; g.say('Central', 'Recibido. Bravo y Charlie, un herido cada uno.'); }
  for (const q of L.slice(1)) { q.due = 0; const t = g.teams.find((k) => k.free); if (q.state === 'PENDIENTE' && t) g.assign(q, t); }
}
/** Los otros dos heridos de Code Alpine: avisos corrientes, para que Bravo y Charlie los atiendan como siempre. */
export function crowdOf(g: Game, m: Mission) {
  return ([[1, -5.5, 4, 'Herido 1'], [3, 6, 2.5, 'Herido 3']] as const).map(([c, dx, dz, title]) => { const q = { ...caseAt(c, m.z, 0), title, place: m.place, x: m.x + dx, z: m.z + dz, friend: false }, i = g.open(q); i.due = g.ops.t + 150; i.left = 1200; return i.id; });
}
