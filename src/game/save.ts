/**
 * Partida guardada: foto completa de la jornada y su reposición. Lo que iba a medias (camilla, puertas, equipos) no se
 * aproxima: se vuelve a poner en marcha la misma simulación hasta el punto en que estaba.
 */
import * as THREE from 'three';
import { AREA } from '../world/layout';
import { inGarage, inRoom } from '../world/base';
import { inHall } from '../world/lift';
import { inStation } from '../world/station';
import { inWing, SPARE } from '../world/wing';
import type { Ctx, Game, Memo } from './game';
import type { Handover } from './handover';
import { MISSIONS, type Mission } from './missions';
import type { Incident, State, Unit } from './ops';
import type { Person } from './people';
import { dress } from './jobs';
import type { Act } from '../player/rig';
import type { Migration } from '../core/store';

/** sube al cambiar la forma de los datos; `MIGRATIONS` adapta los anteriores */
export const VERSION = 1;
/** de la versión n a la n+1 */
export const MIGRATIONS: Record<number, Migration> = {};
type V3 = [number, number, number];
interface Man { s?: number; on: boolean; x: number; y: number; z: number; h: number; a: Act }
interface Task { calm: number | null; time: number; falls: number; wrong: number; lost: number; sig: number; stormTo: number; at: number; memo: Memo }
interface Inc { id: number; m: string | Mission; prio: Incident['prio']; born: number; clock: string; state: State; log: Incident['log']; p: string[]; f: string[]; by: Unit | null; vehicles: string[]; left: number | null; result: string | null; due?: number; warned?: boolean; sent?: boolean; ctx?: Task }
type Hand = ReturnType<Handover['save']> & { p: string | null };
export interface Snapshot {
  me: { mode: Game['mode']; x: number; y: number; z: number; h: number; yaw: number; tilt: number; in: boolean; trip: { pod?: number; cab: number; seat: number; from: number } | null; board: { e: number; skis: boolean; outside: boolean } | null };
  kit: { bag: boolean; kit: number; coffee: number };
  sky: { hour: number; day: number; storm: number; stormTo: number };
  shift: { jobs: number; shifts: number; news: number; swept: boolean; drops: number; helped: number; skip: string[]; rounds: number; callT: number; chatT: number; chats: number };
  done: Record<string, number>; best: number; /** sorteo de la jornada, cierre total y sanciones */ special?: Game['special']; locked?: number; fines?: Game['fines'];
  moto: V3; spare?: V3; sled: { at: V3; by: 'ski' | 'moto' | 'mano' | null; loaded: boolean }; flags: V3[]; cones?: (number[] | null)[][]; staged: string | Mission | null; van: { state: 'fuera' | 'llega' | 'parada' | 'sale'; s: number; speed: number; hush: number; loan?: number[] }; vanWant: boolean;
  heli: ReturnType<Game['heli']['save']>; heliFor: Unit | null; heliTo: { x: number; z: number };
  hands: Record<'amb' | 'air' | 'clinic', Hand>; doorAt: V3 | null;
  ops: { n: number; t: number; list: Inc[]; mine: number | null; call: number | null; siren: { id: number; t: number } | null };
  task: (Task & { plot: 'rescate' | 'barrido' }) | null;
  men: { hurt: Man[]; pals: Man[]; mate: Man };
  hq?: ReturnType<Game['hq']['save']>; fleet?: ReturnType<Game['fleet']['save']>; auto?: string | null; lift: ReturnType<Game['d']['base']['lift']['save']>; chair?: ReturnType<Game['d']['base']['chair']['save']>; infra?: ReturnType<Game['d']['infra']['save']>; crowd: ReturnType<Game['skiers']['save']>; /** caída del jugador y material suelto */ fall?: { p: ReturnType<Game['d']['phys']['saveFall']>; spill: ReturnType<Game['spill']['save']> }; /** personal y paseantes */ locals?: ReturnType<Game['locals']['save']>; teams: ReturnType<Game['teams'][0]['save']>[];
  /** texto de la tarea cuando no hay misión */ idle: string;
  free: { t: number; top: number; falls: number; on: boolean } | null;
  /** mochila y material puesto, esquís en cruz y trayectoria: las partidas anteriores no los traen */ med?: ReturnType<Game['med']['save']>; cross?: { x: number; z: number; h: number }; career?: ReturnType<Game['career']['save']>;
}

const P3 = (p: { x: number; z: number }, h: number): V3 => [p.x, p.z, h];
const ref = (g: Game, p: Person | null) => { if (!p) return null; const a = g.hurtP.indexOf(p); if (a >= 0) return `h${a}`; const b = g.pals.indexOf(p); if (b >= 0) return `p${b}`; const c = (g.skiers.list as Person[]).indexOf(p); return c >= 0 ? `v${c}` : null; };
const known = (m: Mission): string | Mission => (MISSIONS.includes(m) ? m.id : { ...m });
const mission = (m: string | Mission): Mission => { if (typeof m !== 'string') return m; const q = MISSIONS.find((k) => k.id === m); if (!q) throw new Error(`Aviso desconocido: ${m}`); return q; };
const man = (p: Person): Man => ({ on: p.on, x: p.pos.x, y: p.pos.y, z: p.pos.z, h: p.heading, a: p.act, s: p.size });

export function snapshot(g: Game): Snapshot {
  const { d } = g, lift = d.base.lift, c = d.chase, b = g.boarding;
  // maniobras de un par de segundos: se guardan como terminadas o como no empezadas
  let mode = g.mode, p = { x: g.pos.x, y: g.pos.y, z: g.pos.z }, h = g.heading; const trip = g.trip;
  if (mode === 'fly' && ['anda', 'esquis', 'sube', 'gira', 'recoge'].includes(b.phase)) { mode = 'walk'; p = { x: g.walk.pos.x, y: g.walk.pos.y, z: g.walk.pos.z }; h = g.walk.heading; }
  if (mode === 'ride' && trip!.phase === 'sale') { mode = 'walk'; const q = lift.point(trip!.cab, 1.75, 0); p = { x: q.x, y: q.y, z: q.z }; }
  const task = (k: Pick<Ctx, 'calm' | 'time' | 'falls' | 'wrong' | 'lost' | 'sig' | 'stormTo' | 'at' | 'memo'>): Task => ({ calm: k.calm, time: k.time, falls: k.falls, wrong: k.wrong, lost: k.lost, sig: k.sig, stormTo: k.stormTo, at: k.at, memo: { ...k.memo } });
  const hand = (q: Handover): Hand => ({ ...q.save(), p: ref(g, q.patient) }), who = (a: Person[]) => a.map((q) => ref(g, q)!).filter(Boolean);
  const open = g.ops.list.filter((i) => i.state !== 'RESUELTA' && i.state !== 'CANCELADA'), keep = new Set([...open, ...g.ops.list.slice(-24)]), asked = d.hud.asking && g.asked?.state === 'PENDIENTE' ? g.asked : null;
  const s: Snapshot = {
    me: { mode, ...p, h, yaw: c.heading, tilt: c.tilt, in: g.inside, trip: mode === 'ride' && trip ? { pod: trip.pod, cab: trip.cab, seat: trip.seat, from: trip.from } : null, board: mode === 'fly' ? b.save() : null },
    kit: { bag: g.bag, kit: g.kit, coffee: g.coffee }, sky: { hour: d.day.hour, day: g.day, storm: g.storm, stormTo: g.stormTo },
    shift: { jobs: g.jobs, shifts: g.shifts, news: g.newsN, swept: g.swept, drops: g.drops, helped: g.helped, skip: [...g.skip], rounds: g.rounds, callT: g.callT, chatT: g.chatT, chats: g.chats },
    done: { ...g.done }, best: g.best, special: { ...g.special }, locked: g.locked, fines: { ...g.fines }, moto: P3(g.moto.pos, g.moto.heading), spare: [g.spare.x, g.spare.z, g.spare.h], sled: { at: P3(g.sled.pos, g.sled.heading), by: g.sled.by, loaded: g.sled.loaded },
    cones: [g.cones.save(), g.marks.save()], flags: g.flags.filter((f) => f.visible).map((f) => P3(f.position, f.rotation.y)), staged: g.staged && known(g.staged), van: g.van.save(), vanWant: g.vanWant,
    heli: g.heli.save(), heliFor: g.heliFor, heliTo: { ...g.heliTo }, hands: { amb: hand(g.amb), air: hand(g.air), clinic: hand(g.clinic) }, doorAt: null,
    ops: { n: g.ops.count, t: g.ops.t, mine: g.inc?.id ?? null, call: (g.calling ?? asked)?.id ?? null, siren: g.siren && { id: g.siren.i.id, t: g.siren.t },
      list: g.ops.list.filter((i) => keep.has(i)).map((i) => ({ id: i.id, m: known(i.mission), prio: i.prio, born: i.born, clock: i.clock, state: i.state, log: i.log.map((l) => ({ ...l })), p: who(i.patients), f: who(i.friends), by: i.by, vehicles: [...i.vehicles], left: isFinite(i.left) ? i.left : null, result: i.result, due: i.due, warned: i.warned, sent: i.sent, ctx: i.ctx ? task(i.ctx as Ctx) : undefined })) },
    task: g.plot && g.script && (g.inc || g.plot === 'barrido') ? { ...task(g), plot: g.plot } : null,
    men: { hurt: g.hurtP.map(man), pals: g.pals.map(man), mate: man(g.mate) }, lift: lift.save(), hq: g.hq.save(), fleet: g.fleet.save(), auto: g.mode === 'drive' && g.auto ? g.auto.id : null, chair: d.base.chair.save(), infra: d.infra.save(), crowd: g.skiers.save(), fall: mode === 'ski' || g.spill.active ? { p: d.phys.saveFall(), spill: g.spill.save() } : undefined, locals: g.locals.save(), teams: g.teams.map((t) => t.save((q) => ref(g, q))), idle: g.goalText.slice(0, 120), free: g.free && { ...g.free }, med: g.med.save((q) => ref(g, q)), cross: g.cross.save(), career: g.career.save(),
  };
  return JSON.parse(JSON.stringify(s)); // copia suelta: nada de lo guardado cambia después
}

const LATE = ['pasa', 'arropa', 'suelta', 'gira', 'vuelve', 'mete', 'monta', 'alza', 'cierra', 'listo'];
/** Comprueba que los datos tienen la forma esperada y que ningún número se ha estropeado. */
export function check(s: unknown): asserts s is Snapshot {
  const q = s as Snapshot, fail = (t: string) => { throw new Error(`Partida dañada: ${t}`); };
  if (!q || typeof q !== 'object') fail('vacía'); for (const k of ['me', 'kit', 'sky', 'shift', 'done', 'moto', 'sled', 'van', 'heli', 'hands', 'ops', 'men', 'lift', 'crowd', 'teams'] as const) if (!q[k] || typeof q[k] !== 'object') fail(k);
  if (!['walk', 'ski', 'drive', 'fly', 'ride'].includes(q.me.mode)) fail('modo'); for (const v of [q.me.x, q.me.y, q.me.z, q.me.h, q.me.yaw, q.sky.hour, q.sky.day, q.ops.t, q.ops.n, q.lift.tau, ...q.moto, ...q.sled.at, ...q.heli.pos, ...q.heli.vel, ...q.heli.n]) if (typeof v !== 'number' || !isFinite(v)) fail('números');
  if (q.me.mode === 'ride' && !q.me.trip) fail('cabina'); if (!Array.isArray(q.ops.list) || !Array.isArray(q.crowd) || q.teams.length !== 2) fail('listas');
  if (Object.values(q.done).some((v) => typeof v !== 'number')) fail('misiones');
}

/** Repone la partida. Si algo no encaja lanza un error y quien llama prueba con la copia anterior. */
export function restore(g: Game, s: Snapshot) {
  check(s); const { d } = g, w = d.world, lift = d.base.lift, W = (m: Mission | string | null) => (m ? mission(m) : null); g.startShift(); g.loading = true;
  try {
    d.model.setBag(s.kit.bag); g.bag = s.kit.bag; g.kit = s.kit.kit; g.coffee = s.kit.coffee; d.day.hour = s.sky.hour; g.day = s.sky.day; g.storm = s.sky.storm; g.stormTo = s.sky.stormTo;
    Object.assign(g, { jobs: s.shift.jobs, shifts: s.shift.shifts, newsN: s.shift.news, swept: s.shift.swept, drops: s.shift.drops, helped: s.shift.helped, skip: [...s.shift.skip], rounds: s.shift.rounds, callT: s.shift.callT, chatT: s.shift.chatT, chats: s.shift.chats, done: { ...s.done }, best: Math.min(s.best || Infinity, g.best || Infinity) % Infinity || 0 }); g.save();
    g.special = s.special ? { ...s.special } : { op: null, at: 0, state: 'pasada' }; g.locked = s.locked ?? 0; g.fines = s.fines ?? { warn: 0, out: 0 }; lift.restore(s.lift); g.hq.restore(s.hq); g.fleet.restore(s.fleet); d.infra.restore(s.infra); g.skiers.shut.clear(); for (const k of d.infra.shut) g.skiers.shut.add(k); d.base.chair.restore(s.chair);
    // ---- gente
    const fill = (a: Person[], m: Man[]) => { while (a.length < m.length) a.push(g.grow(a.length)); m.forEach((q, i) => set(a[i], q)); }, set = (p: Person, q: Man) => { p.place(q.x, q.z, q.h, q.a); p.pos.y = q.y; p.on = q.on; p.resize(q.s ?? 1); };
    fill(g.hurtP, s.men.hurt); fill(g.pals, s.men.pals); set(g.mate, s.men.mate);
    const who = (r: string | null) => (r ? (r[0] === 'h' ? g.hurtP : r[0] === 'v' ? (g.skiers.list as Person[]) : g.pals)[Number(r.slice(1))] ?? null : null), men = (a: string[]) => a.map((r) => { const p = who(r); if (!p) throw new Error('Falta una persona'); return p; });
    // ---- incidencias
    const list: Incident[] = s.ops.list.map((i) => ({ id: i.id, mission: mission(i.m), type: mission(i.m).title, prio: i.prio, x: mission(i.m).x, z: mission(i.m).z, born: i.born, clock: i.clock, state: i.state, log: i.log, patients: men(i.p), friends: men(i.f), by: i.by, vehicles: i.vehicles, left: i.left ?? Infinity, result: i.result, due: i.due, warned: i.warned, sent: i.sent,
      ctx: i.ctx ? ({ ...i.ctx, script: null, stepActs: [], goal: '', target: null } satisfies Ctx) : undefined })), inc = (id: number | null) => list.find((i) => i.id === id) ?? null;
    g.ops.refill(list, s.ops.n, s.ops.t); if (s.ops.siren) { const i = inc(s.ops.siren.id); if (i) g.siren = { i, t: s.ops.siren.t, horn: true }; }
    g.career.restore(s.career); g.dress();
    // ---- vehículos
    const M = s.moto, L = s.sled; g.moto.place(M[0], M[1], M[2]); { const q = s.spare ?? [SPARE.x, SPARE.z, SPARE.h]; g.putSpare(q[0], q[1], q[2]); } g.sled.place(L.at[0], L.at[1], L.at[2]); g.sled.by = L.by; g.sled.load(L.loaded); g.staged = W(s.staged); g.vanWant = s.vanWant;
    g.cones.restore(s.cones?.[0]); g.marks.restore(s.cones?.[1]); s.flags.forEach((f, i) => { const m = g.flags[i]; m.position.set(f[0], w.height(f[0], f[1]), f[1]); m.rotation.y = f[2]; m.visible = true; });
    g.heli.restore(s.heli); g.heliFor = s.heliFor; g.heliTo = { ...s.heliTo }; g.skiers.restore(s.crowd); g.locals.restore(s.locals); g.teams.forEach((t, i) => t.restore(s.teams[i], inc, who));
    // ---- entregas a medias: la misma maniobra, adelantada hasta donde iba
    for (const k of ['amb', 'air', 'clinic'] as const) bring(g, k, s, who);
    g.van.restore(s.van); if (s.van.loan) { const p = who(s.hands.amb.p); if (p) g.amb.stow(g.vanBay(), p); else g.amb.hide(); } for (const i of list) if (i.mission.job || i.mission.op) { if (i.state !== 'RESUELTA' && i.state !== 'CANCELADA') dress(g, i); }
    // ---- jugador
    const me = s.me, x = THREE.MathUtils.clamp(me.x, AREA.x0 + 12, -AREA.x0 - 12), z = THREE.MathUtils.clamp(me.z, AREA.z0 + 14, 90);
    g.trip = null; if (me.mode === 'ride') {
      const t = me.trip!; if (t.pod !== undefined) { const c = d.base.chair, q = c.chairs[t.pod] && c.seat(t.pod, t.seat); if (!q) throw new Error('Silla desconocida'); g.walk.place(q.x, q.z, q.h); g.walk.pos.y = q.y - 0.6; g.trip = { ...t, phase: 'viaje', t: 9, a: new THREE.Vector3(q.x, q.y, q.z) }; g.set('ride'); g.skiers.line.guest = { pod: t.pod, seat: t.seat }; d.chase.snapWalk(g.walk, me.yaw); }
      else { if (!lift.cabs[t.cab]) throw new Error('Cabina desconocida'); g.skiers.taken = t.cab; const q = g.skiers.place(t.cab, t.seat); g.walk.place(q.x, q.z, q.h); g.walk.pos.y = q.y; g.trip = { ...t, phase: 'viaje', t: 9, a: new THREE.Vector3(q.x, q.y, q.z) }; g.set('ride'); d.chase.snapCabin(lift.cabs[t.cab].yaw, me.yaw); d.chase.face(me.yaw); }
    } else if (me.mode === 'fly') { g.walk.place(g.heli.pos.x, g.heli.pos.z, g.heli.heading); g.set('fly'); g.boarding.restore(me.board ?? { e: 1, skis: s.kit.bag, outside: false }); d.chase.face(me.yaw); }
    else if (me.mode === 'drive') { const u = s.auto ? g.fleet.list.find((q) => q.id === s.auto) : null, a = s.auto === 'ambulancia' && g.van.loan ? g.van.drive : null; g.set('drive'); if (a) { g.van.take(); g.auto = a; } if (u) { u.mine = true; u.leg = -1; u.driver.on = false; g.auto = u; } d.chase.snap((u ?? a)?.car ?? g.moto); }
    else {
      // nunca dentro de una pared, de un árbol o bajo la nieve: se aparta lo justo y se apoya en el suelo
      const gone = !me.in && inWing(x, z, 0.5); /* partida anterior al ala norte: delante de las cocheras */ const p = { x: gone ? -43.4 : x, y: 0, z: gone ? 67.5 : z }, v = { x: 0, z: 0 }; p.y = w.height(p.x, p.z, me.y); for (let n = 0; n < 8; n++) { w.push(p, 0.34, v); for (const o of d.phys.near(p.x, p.z) ?? []) { const dx = p.x - o.x, dz = p.z - o.z, D = Math.hypot(dx, dz) || 1e-3, R = o.r + 0.4; if (D < R) { p.x = o.x + (dx / D) * R; p.z = o.z + (dz / D) * R; } } }
      if (me.in && !inRoom(p.x, p.z) && !inGarage(p.x, p.z) && !inWing(p.x, p.z) && inHall(p.x, p.z) < 0 && !inStation(p.x, p.z)) { p.x = x; p.z = z; }
      if (me.mode === 'ski') { d.phys.reset(p.x, p.z, me.h); d.rig.reset(); g.set('ski'); d.phys.restoreFall(s.fall?.p); d.chase.snap(d.phys); if (g.sled.by === 'ski') d.phys.tow = g.sled.loaded ? 1 : 0.5; }
      else { g.walk.place(p.x, p.z, me.h, me.y); g.set('walk'); d.chase.snapWalk(g.walk, me.yaw); d.chase.tilt = me.tilt; }
    }
    if (me.mode !== 'drive' && me.mode !== 'fly') g.spill.restore(s.fall?.spill);
    // ---- guion: sigue desde el último paso terminado
    const t = s.task; g.at = 0; g.memo = {}; if (t) {
      Object.assign(g, { calm: t.calm, time: t.time, falls: t.falls, wrong: t.wrong, lost: t.lost, sig: t.sig, stormTo: t.stormTo, at: t.at, memo: t.memo, plot: t.plot });
      if (t.plot === 'barrido') g.script = g.sweep();
      else { const i = inc(s.ops.mine); if (!i) throw new Error('Misión sin aviso'); g.inc = i; g.mission = i.mission; g.patient = i.patients[0] ?? g.hurtP.find((q) => !q.on) ?? g.hurtP[0]; g.friend = i.friends[0] ?? i.patients[1] ?? g.pals.find((q) => !q.on) ?? g.pals[0]; g.script = g.rescue(i.mission, false); }
    } else if (!s.free) { const c = inc(s.ops.call); g.goal(typeof s.idle === 'string' ? s.idle : ''); if (c && c.state === 'PENDIENTE') g.call(c); }
    if (s.free) { g.free = { ...s.free }; g.goal(typeof s.idle === 'string' ? s.idle : ''); }
    if (g.siren) { const i = g.siren.i; d.hud.alarm('Emergencia · prioridad máxima', `${i.type}. ${i.mission.place}`); }
    g.med.restore(s.med, who, g.patient, g.mission); g.cross.restore(s.cross); g.settled();
  } finally { g.loading = false; }
}

/** Lleva una entrega hasta el estado guardado. */
function bring(g: Game, k: 'amb' | 'air' | 'clinic', s: Snapshot, who: (r: string | null) => Person | null) {
  const q = s.hands[k], h = g[k]; if (q.state === 'dentro') { h.hide(); return; } const p = who(q.p), late = LATE.includes(q.state) && !!p, heli = g.heli;
  if (k === 'amb') { if (s.van.loan) { h.hide(); return; } if (s.van.state === 'fuera') { h.hide(); return; } g.van.restore(s.van.state === 'sale' ? { state: 'parada', s: 0, speed: 0 } : s.van); h.arrive(g.vanBay()); if (q.state === 'viaja' || s.van.state === 'llega') return; h.open(g.vanBay()); }
  else if (k === 'air') { const to = q.from ?? s.heliTo; if (q.state === 'listo' && p) { h.stow(g.airBay(to), p); return; } if (!heli.onGround) { h.hide(); return; } h.arrive(g.airBay(s.ops.mine !== null && s.heliFor === 'Alfa' ? g.ops.list.find((i) => i.id === s.ops.mine)!.mission : to)); }
  else h.arrive(g.clinicBay(), true);
  const c = g.d.base.clinic, run = (until: () => boolean) => { for (let i = 0; i < 4500; i++) { if (until()) return; const dt = 1 / 30; if (k === 'amb') g.van.advance(dt, g.d.tracks); else if (k === 'air') heli.settle(dt); else c.open += THREE.MathUtils.clamp(c.want - c.open, -0.9 * dt, 0.9 * dt); h.update(dt); } throw new Error(`La entrega no llega a «${q.state}»`); };
  const early = ['abre', 'baja', 'saca', 'sale', 'descarga']; if (early.includes(q.state)) { run(() => (h.state === q.state && h.clock >= q.t) || h.state === 'espera'); return; }
  run(() => h.state === 'espera');
  if ((q.state === 'va' || q.state === 'coge') && p && s.ops.mine !== null && s.task!.at >= 9 && s.ops.list.find((i) => i.id === s.ops.mine)!.p[0] === q.p) { // iban a por tu paciente, todavía en la camilla
    h.take(p, { x: p.pos.x, z: p.pos.z, h: p.heading }, () => { if (g.sled.loaded) g.sled.load(false); }, () => { if (k === 'clinic') p.on = false; }); run(() => (h.state === q.state && h.clock >= q.t) || h.state === 'pasa'); return;
  }
  if (!late || !q.from) return; // con otros equipos vuelven a acercarse
  const out = p!.on, f = q.from; p!.on = true; p!.pos.set(f.x, f.y, f.z); p!.heading = f.h; p!.tilt = null; p!.act = 'lie'; h.take(p!, f, () => {}, () => { if (k === 'clinic') p!.on = false; });
  const at = LATE.indexOf(q.state); run(() => (h.state === q.state && (h.clock >= q.t || q.state === 'listo')) || LATE.indexOf(h.state) > at); if (k === 'clinic' && q.state === 'listo') p!.on = out;
}
