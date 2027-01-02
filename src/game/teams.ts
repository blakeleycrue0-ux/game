/**
 * Equipos de apoyo. Cada uno son dos rescatistas con moto y camilla propias que viven en la base: descansan, reparan,
 * salen andando, montan, conducen por la montaña con la física de la moto, atienden, bajan al herido y vuelven.
 * Todo ocurre en su sitio y a su velocidad, se mire o no: nadie aparece junto al accidentado.
 */
import * as THREE from 'three';
import { clamp, damp, smoothstep, wrapAngle } from '../core/math';
import { Moto } from '../player/moto';
import type { Obstacle } from '../player/physics';
import type { Tracks } from '../player/snowfx';
import type { World } from '../world/ground';
import { FINISH_Z, pisteAt } from '../world/layout';
import { dress } from './bedding';
import { Sled } from './sled';
import { CREW, Person } from './people';
import type { Handover } from './handover';
import type { Incident, State } from './ops';
import type { Kit } from './missions';

type Script = Generator<void, void, void>; type P2 = [number, number];
interface Place { h: number; act: 'sit' | 'stand' | 'work'; dy: number; /** del sitio a la calle */ out: P2[] }
export interface Host {
  world: World; tracks: Tracks; near(x: number, z: number): Obstacle[] | undefined; seen(x: number, z: number, far?: number): boolean;
  /** el jugador y quien esté cerca: no se les atropella */ people(): { x: number; z: number }[];
  say(who: string, ...t: string[]): void; state(i: Incident, s: State, result?: string): void;
  clinic: Handover; /** la patrulla del jugador está entregando ahí */ clinicTaken(): boolean;
  /** pide el helicóptero; false si está ocupado */ heli(i: Incident, at: { x: number; z: number }): boolean; heliState(): 'viene' | 'espera' | 'recoge' | 'fuera'; heliTake(p: Person, at: { x: number; z: number; h: number }): void;
}
const FIND: Record<Kit, string> = { ferula: 'Posible fractura de pierna. Inmovilizamos.', collarin: 'Dolor de cuello. Lo inmovilizamos.', manta: 'Principio de hipotermia. Lo abrigamos.', vendaje: 'Es una contusión. Vendamos.' };
/** pasillo común de la base: sala de descanso → puerta */
const HALL: P2[] = [[-54.3, 43.5], [-51.6, 43.1], [-48.6, 41.4], [-47.0, 40.0], [-44.3, 40.0]];
export const POSTS: Record<'Bravo' | 'Charlie', { park: { x: number; z: number; h: number }; idle: [Place, Place] }> = {
  Bravo: { park: { x: -43.2, z: 61.2, h: 0.4 }, idle: [
    { h: Math.PI / 2, act: 'sit', dy: -0.17, out: [[-58.35, 41.6], [-58.0, 42.9], [-56.0, 43.5], ...HALL, [-44.0, 43.0], [-43.6, 47.5], [-42.5, 56.0], [-42.6, 58.6], [-44.1, 59.3], [-44.3, 60.8]] },
    { h: -Math.PI / 2, act: 'sit', dy: -0.17, out: [[-56.25, 41.6], [-56.2, 43.0], [-55.6, 43.6], ...HALL, [-44.0, 43.0], [-43.2, 47.5], [-42.1, 56.0], [-41.6, 59.6], [-42.1, 61.6]] }] },
  Charlie: { park: { x: -39.8, z: 61.2, h: 0.15 }, idle: [
    { h: 0.05, act: 'stand', dy: 0, out: [[-51.9, 36.2], [-52.2, 37.6], [-52.3, 41.2], [-50.8, 42.6], [-48.6, 41.4], [-47.0, 40.0], [-44.3, 40.0], [-44.0, 43.0], [-43.2, 47.5], [-41.3, 56.0], [-40.95, 61.0]] },
    { h: 2.4, act: 'work', dy: 0, out: [[-53.6, 53.4], [-52.0, 53.6], [-47.6, 53.4], [-44.6, 53.0], [-40.2, 54.8], [-38.6, 58.6], [-38.65, 61.3]] }] },
};
/** de la explanada a la pista: entre el asta y la farola, sin rozar la pisapistas; y la vuelta para aparcar mirando a la salida */
const GATE: P2[] = [[-39.4, 53], [-38.4, 48.6], [-37.4, 45.4], [-32, 39.5], [-24, 33], [-14, 25], [-6, 14]];
const LOOP: P2[] = [[-38.7, 53], [-38.4, 57], [-36.4, 62], [-37.4, 67]];
const DOCK: P2 = [39.2, -1257.4];

export class Team {
  /** El acompañante se aparta para dejar sitio al equipo. */
  private aside: { q: Person; x: number; z: number; at: Person } | null = null;
  readonly who: [Person, Person]; readonly moto: Moto; readonly root = new THREE.Group(); readonly sled: Sled;
  inc: Incident | null = null; /** motores en marcha a la espera de destino */ ready = false; alert = false; running = false; aboard = false; phase = 'en la base';
  private script: Script | null = null; private dt = 0; private k = [0, 0]; private patient: Person | null = null; /** qué guion sigue, su aviso y el último paso terminado: para retomar una partida guardada */ private plan: 'aviso' | 'base' | 'alarma' | null = null; private task: Incident | null = null; private at = 0; private mp = 0; private mr = 0; private wait = 0;
  readonly post: (typeof POSTS)['Bravo']; private q = new THREE.Quaternion(); private seats = [0, 1].map(() => new THREE.Vector3()); private hands: [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(), new THREE.Vector3()];
  /** pruebas: tramo recorrido y saltos bruscos de posición */ readonly stat = { dist: 0, jump: 0, stuck: 0, moved: 0 }; private last = new THREE.Vector3(); private lastP = [new THREE.Vector3(), new THREE.Vector3()];
  constructor(readonly name: 'Bravo' | 'Charlie', private h: Host, scene: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material) {
    this.post = POSTS[name]; this.moto = new Moto(h.world, h.near); this.sled = new Sled(h.world, mat); this.root.add(new THREE.Mesh(geo, mat)); this.who = [new Person(scene, h.world, CREW), new Person(scene, h.world, CREW)];
    scene.add(this.root, this.sled.root); this.reset();
  }
  reset() {
    const { x, z, h } = this.post.park; this.moto.place(x, z, h); this.sled.load(false); this.sled.place(x - Math.sin(h) * 3.1, z + Math.cos(h) * 3.1, h); this.script = null; this.plan = null; this.task = null; this.at = 0; this.aside = null; this.inc = null; this.patient = null; this.ready = this.alert = this.running = this.aboard = false; this.phase = 'en la base'; this.k = [0, 0];
    this.who.forEach((p, i) => { const q = this.post.idle[i]; p.place(q.out[0][0], q.out[0][1], q.h, q.act); p.pos.y += q.dy; p.on = true; }); this.last.set(x, 0, z); this.who.forEach((p, i) => this.lastP[i].copy(p.pos)); this.pose(1);
  }
  save(ref: (p: Person | null) => string | null) {
    const m = this.moto, s = this.sled; return { plan: this.plan, task: this.task?.id ?? null, inc: this.inc?.id ?? null, at: this.at, ready: this.ready, alert: this.alert, running: this.running, aboard: this.aboard, phase: this.phase, k: [...this.k], wait: this.wait, patient: ref(this.patient), moto: [m.pos.x, m.pos.z, m.heading], sled: [s.pos.x, s.pos.z, s.heading], loaded: s.loaded, who: this.who.map((p) => ({ x: p.pos.x, y: p.pos.y, z: p.pos.z, h: p.heading, a: p.act })) };
  }
  /** Repone al equipo donde estaba y retoma su guion desde el último paso terminado. */
  restore(s: ReturnType<Team['save']>, inc: (id: number | null) => Incident | null, who: (r: string | null) => Person | null) {
    this.reset(); this.moto.place(s.moto[0], s.moto[1], s.moto[2]); this.sled.place(s.sled[0], s.sled[1], s.sled[2]); this.sled.load(s.loaded); Object.assign(this, { at: s.at, ready: s.ready, alert: s.alert, running: s.running, aboard: s.aboard, phase: s.phase, k: [...s.k], wait: s.wait });
    /* a medio bajar de la moto: ya están en el suelo */ if (s.plan === 'aviso' && !s.aboard) { if (s.at === 1) this.at = 2; else if (s.at === 4 && s.loaded && Math.hypot(s.moto[0] - DOCK[0], s.moto[1] - DOCK[1]) < 6) this.at = 5; }
    this.inc = inc(s.inc); this.task = inc(s.task); this.patient = who(s.patient); this.pose(1);
    this.who.forEach((p, i) => { const q = s.who[i]; p.place(q.x, q.z, q.h, q.a); if (!s.plan) p.pos.y = q.y; }); if (s.aboard) this.ride();
    this.plan = s.plan; this.script = s.plan === 'aviso' && this.task ? this.job(this.task, true) : s.plan === 'alarma' ? this.stand() : s.plan ? this.home() : null; this.last.set(this.moto.pos.x, this.moto.pos.y, this.moto.pos.z); this.who.forEach((p, i) => this.lastP[i].copy(p.pos));
  }
  /** puede hacerse cargo de otro aviso */
  get free() { return !this.inc; }
  get pos() { return this.moto.pos; }
  get where() { return this.aboard ? this.moto.pos : this.who[0].pos; }
  /** Sale hacia un aviso; si volvía a la base, cambia de rumbo. */
  go(i: Incident) { this.inc = i; this.alert = this.ready = false; this.at = 0; this.script = this.job(i); }
  /** Alarma general: dejan lo que hacen, salen y esperan con la moto en marcha. */
  scramble() { if (this.inc || this.alert) return; this.alert = true; this.wait = 0; if (!this.aboard) this.script = this.stand(); }
  /** Fin de la alarma sin destino: vuelven a lo suyo. */
  release() { if (this.inc || !this.alert) return; this.alert = this.ready = false; this.script = this.home(); }
  /** Se le retira el aviso: lo coge otro. */
  recall() { this.inc = null; if (!this.patient) this.script = this.home(); }
  /** ¿lleva ya al paciente o lo está subiendo? */
  get loaded() { return !!this.patient; }

  // ---------------------------------------------------------------- a pie
  /** Alguien camina justo delante en la misma dirección: se espera a que pase. En las puertas entran de uno en uno. */
  private crowded(p: Person) { const s = Math.sin(p.heading), c = -Math.cos(p.heading); return [...this.who, ...(this.mate?.who ?? [])].some((q) => { if (q === p || q.speed < 0.2) return false; const dx = q.pos.x - p.pos.x, dz = q.pos.z - p.pos.z, d = Math.hypot(dx, dz); return d < 0.95 && dx * s + dz * c > 0.12 * d && Math.cos(q.heading - p.heading) > 0.2; }); }
  /** Avanza (1) o vuelve (-1) por el camino entre su sitio y la moto. */
  private *walk(dir: 1 | -1, v: number): Script {
    const end = [false, false]; const late = [0, 0.5];
    for (;;) {
      for (const i of [0, 1]) {
        if (end[i] || (late[i] -= this.dt) > 0) continue; const p = this.who[i], W = this.post.idle[i], n = W.out.length;
        if (p.act !== 'stand') { p.act = 'stand'; late[i] = 0.55; continue; } // se levanta o deja la herramienta
        const t = clamp(this.k[i], 0, n - 1), [x, z] = W.out[t], last = dir > 0 ? t === n - 1 : t === 0;
        if (this.crowded(p)) { p.speed = damp(p.speed, 0, 10, this.dt); continue; }
        if (p.go(this.dt, x, z, last ? Math.min(v, 1.8) : v, !last)) { if (last) end[i] = true; else this.k[i] = t + dir; }
      }
      if (end[0] && end[1]) return; yield;
    }
  }
  /** Desde donde estén hasta sentarse en la moto: por el pasillo de la base o andando por la nieve. */
  private *embark(v: number): Script {
    if (this.aboard) return; const k = this.post.park;
    if (Math.hypot(this.pos.x - k.x, this.pos.z - k.z) < 3) { const end = this.who.every((q, j) => { const [x, z] = this.post.idle[j].out.at(-1)!; return Math.hypot(q.pos.x - x, q.pos.z - z) < 1; }); if (!end) yield* this.walk(1, v); }
    else { const to = [this.side(0), this.side(1)]; this.who.forEach((q) => { q.act = 'stand'; q.low = 0; q.hands = null; }); let done = false; while (!done) { done = true; for (const j of [0, 1]) if (!this.who[j].go(this.dt, to[j][0], to[j][1], v)) done = false; yield; } }
    yield* this.board();
  }
  private *board(): Script { // suben: conductor delante, acompañante detrás
    this.who.forEach((p) => { p.act = 'stand'; p.low = 0; p.hands = null; }); const from = this.who.map((p) => p.pos.clone()), h0 = this.who.map((p) => p.heading); let t = 0;
    while (t < 1.3) { t += this.dt; this.pose(this.dt); for (const i of [0, 1]) { const p = this.who[i], k = smoothstep(i * 0.35, 0.95 + i * 0.35, t); p.pos.lerpVectors(from[i], this.seats[i], k); p.pos.y += Math.sin(k * Math.PI) * 0.22; p.heading = h0[i] + wrapAngle(this.moto.heading - h0[i]) * k; p.speed = 0; if (k > 0.6) p.act = 'sit'; } yield; }
    this.aboard = this.running = true;
  }
  private side(i: number, far = 1.15): P2 { const h = this.moto.heading, e = i ? 1 : -1; return [this.moto.pos.x + Math.cos(h) * far * e, this.moto.pos.z + Math.sin(h) * far * e + 0]; }
  private *leave(): Script { // se bajan, uno por cada lado
    this.aboard = false; const from = this.who.map((p) => p.pos.clone()), to = [0, 1].map((i) => { const [x, z] = this.side(i); return new THREE.Vector3(x, this.h.world.height(x, z), z); }); let t = 0;
    while (t < 1.2) { t += this.dt; for (const i of [0, 1]) { const p = this.who[i], k = smoothstep(i * 0.2, 0.9 + i * 0.2, t); p.pos.lerpVectors(from[i], to[i], k); p.pos.y += Math.sin(k * Math.PI) * 0.18; p.tilt = null; p.hands = null; p.act = k > 0.35 ? 'stand' : 'sit'; } yield; }
  }
  // ---------------------------------------------------------------- en moto
  /** el otro equipo, para no salir a la vez */ mate: Team | null = null;
  private yieldTo() { const o = this.mate; return this.name === 'Charlie' && !!o && this.inBase() && o.aboard && o.inBase() && o.running && !!o.inc && Math.hypot(this.pos.x - o.pos.x, this.pos.z - o.pos.z) < 9 && o.moto.speed > 0.2; }
  private inBase() { return this.pos.z > 18 && this.pos.x < -10; }
  /** Camino por la pista, pegado a un lado: deja el centro a quien esquía. */
  private route(to: P2, base = false): P2[] {
    const o: P2[] = [], p = this.pos, side = this.name === 'Bravo' ? 0.66 : 0.54, line = (z: number): P2 => { const [c, w] = pisteAt(z); return [c + w * side, z]; };
    if (this.inBase()) { const at = GATE.reduce((b, g, i) => (Math.hypot(g[0] - p.x, g[1] - p.z) < Math.hypot(GATE[b][0] - p.x, GATE[b][1] - p.z) ? i : b), 0); o.push(...GATE.slice(at)); }
    const z0 = Math.min(6, o.length ? 4 : p.z), z1 = base ? 4 : clamp(to[1], FINISH_Z + 14, 4), d = Math.sign(z1 - z0); if (Math.abs(z1 - z0) > 26) for (let z = z0 + d * 16; (z1 - z) * d > 12; z += d * 14) if (z > FINISH_Z + 10) o.push(line(z));
    if (base) o.push(...[...GATE].reverse().slice(0, -1), ...LOOP); o.push(to); return o;
  }
  private *drive(path: P2[], lim: number, stop = 1.6): Script {
    const m = this.moto; let i = 0, idle = 0, back = 0, best = 1e9, ox = m.pos.x, oz = m.pos.z, turn = 1;
    for (;;) {
      const p = m.pos, end = path[path.length - 1], left = Math.hypot(end[0] - p.x, end[1] - p.z); if (i === path.length - 1) { if (left < stop || (best < stop + 1.6 && left > best + 0.15)) break; best = Math.min(best, left); }
      const look = 5 + m.speed * 0.75; while (i < path.length - 1 && (Math.hypot(path[i][0] - p.x, path[i][1] - p.z) < look || Math.hypot(path[i + 1][0] - p.x, path[i + 1][1] - p.z) < Math.hypot(path[i + 1][0] - path[i][0], path[i + 1][1] - path[i][1]))) i++;
      let err = wrapAngle(Math.atan2(path[i][0] - p.x, -(path[i][1] - p.z)) - m.heading); const fx = Math.sin(m.heading), fz = -Math.cos(m.heading); let slow = 1;
      // árboles y rocas delante: los rodea. Gente: frena y se abre
      for (const f of [3, 7, 12]) for (const t of this.h.near(p.x + fx * f, p.z + fz * f) ?? []) { const dx = t.x - p.x, dz = t.z - p.z, a = dx * fx + dz * fz, b = -dx * fz + dz * fx; if (a > 0 && a < 13 && Math.abs(b) < t.r + 1.15) { err += (b >= 0 ? -1 : 1) * 0.75 * (1 - a / 15); slow = Math.min(slow, 0.55); } }
      for (const t of this.h.people()) { const dx = t.x - p.x, dz = t.z - p.z, a = dx * fx + dz * fz, b = -dx * fz + dz * fx; if (a > 0 && a < 6 + m.speed * 1.3 && Math.abs(b) < 2.3) { err += (b >= 0 ? -1 : 1) * 0.45; slow = Math.min(slow, a < 5 ? 0.12 : 0.4); } }
      const vm = Math.max(this.yieldTo() ? 0 : 1.4, Math.min(this.yieldTo() ? 0 : lim * slow, Math.sqrt(2 * 1.7 * Math.max(0, (i === path.length - 1 ? left : 1e4) - stop * 0.6)), Math.abs(err) > 0.9 ? 3 : Math.abs(err) > 0.4 ? 6.5 : 99));
      if (back > 0) { back -= this.dt; m.step(this.dt, { steer: turn, brake: 1, gas: 0 }); } else m.step(this.dt, { steer: clamp(err * 2.3, -1, 1), brake: m.speed > vm + 0.8 ? clamp((m.speed - vm) * 0.5, 0.15, 0.9) : 0, gas: m.speed < vm ? clamp((vm - m.speed) * 0.7, 0.25, 1) : 0 });
      // atascada: marcha atrás; si ni así, un empujón por el camino, solo cuando nadie la ve
      if (Math.hypot(p.x - ox, p.z - oz) > 1.2) { ox = p.x; oz = p.z; idle = 0; } else if (!this.yieldTo() && (idle += this.dt) > 3 && back <= 0) { this.stat.stuck++; back = 1.7; turn = -turn; if (idle > 16 && !this.h.seen(p.x, p.z)) { m.place(path[i][0], path[i][1], m.heading); this.stat.moved++; idle = 0; } }
      yield;
    }
    while (m.speed > 0.35) { m.step(this.dt, { steer: 0, brake: 0.8, gas: 0 }); yield; } m.vel.set(0, 0, 0); m.gas = 0;
  }
  /** Última maniobra: la dejan en su plaza a paso de persona. */
  private *settle(): Script { const m = this.moto, k = this.post.park, x = m.pos.x, z = m.pos.z, h = m.heading, a = wrapAngle(k.h - h), T = Math.max(1.5, Math.hypot(k.x - x, k.z - z) / 0.9, Math.abs(a) / 0.6); let t = 0; while (t < T) { t += this.dt; const u = smoothstep(0, T, t); m.pos.x = x + (k.x - x) * u; m.pos.z = z + (k.z - z) * u; m.heading = h + a * u; m.pos.y = this.h.world.height(m.pos.x, m.pos.z); this.sled.pull(m.pos.x - Math.sin(m.heading) * 1.56, m.pos.z + Math.cos(m.heading) * 1.56); yield; } }
  // ---------------------------------------------------------------- guiones
  private *stand(): Script { this.plan = 'alarma'; this.task = null; if (!this.ready) { this.phase = 'preparándose'; yield* this.embark(3.3); this.ready = true; this.phase = 'preparado'; this.h.say(this.name, `Equipo ${this.name} preparado.`, 'Motores en marcha.'); } while (this.alert) { if ((this.wait += this.dt) > 75) { this.release(); return; } yield; } }
  private *home(): Script {
    this.plan = 'base'; this.task = null; this.phase = 'regresando'; { const k = this.post.park; if (!this.aboard && Math.hypot(this.pos.x - k.x, this.pos.z - k.z) > 6) yield* this.embark(1.6); }
    if (this.aboard) { const k = this.post.park; if (Math.hypot(this.pos.x - k.x, this.pos.z - k.z) > 4) { yield* this.drive(this.route([-38.4, 50], true).slice(0, -5), 12.5, 3); yield* this.drive([...LOOP, [k.x - 1.2, k.z + 6.6], [k.x, k.z]], 3.4, 1.0); yield* this.settle(); } else if (Math.hypot(this.pos.x - k.x, this.pos.z - k.z) > 0.05) yield* this.settle(); this.running = false; yield* this.leave(); this.k = this.post.idle.map((q) => q.out.length - 1); }
    yield* this.walk(-1, 1.45); this.phase = 'en la base'; this.plan = null;
    // cada uno retoma su sitio
    let t = 0; while (t < 1.6) { t += this.dt; this.who.forEach((p, i) => { const q = this.post.idle[i]; p.face(this.dt, q.h); if (t > 1.1) { p.act = q.act; p.pos.y = this.h.world.height(p.pos.x, p.pos.z) + q.dy * smoothstep(1.1, 1.6, t); } }); yield; }
  }
  private *job(i: Incident, again = false): Script {
    const n = this.name, m = i.mission, p = i.patients[0]; this.plan = 'aviso'; this.task = i; if (!again) i.vehicles = ['Moto de nieve', 'Camilla'];
    if (this.at < 1) { this.phase = 'saliendo'; yield* this.embark(LEVELS(i) ? 3.3 : 2.1);
    this.h.state(i, 'EN CAMINO'); this.phase = 'en camino'; this.running = true; this.at = 1; }
    // para a un lado, con la camilla cerca del herido
    const e = this.pos.x >= p.pos.x ? 1 : -1, up = Math.sign(this.pos.z - p.pos.z) || 1; if (this.at < 2) { yield* this.drive(this.route([p.pos.x + e * 2.9, p.pos.z - up * 1.4]), 13.5, 1.5);
    this.running = false; this.h.state(i, 'EN ATENCIÓN'); this.phase = 'atendiendo'; this.h.say(n, `${n} en el punto.`, 'Empezamos la valoración.'); yield* this.leave(); this.at = 2; }
    // uno a cada lado del herido
    const f = i.friends[0]; if (f && this.at < 4) { f.act = 'stand'; this.aside = { q: f, x: p.pos.x - e * 2.7, z: p.pos.z + up * 0.5, at: p }; } const H = p.heading, ax = Math.sin(H), az = -Math.cos(H), beside = (s: number, d = 0.78, a = 0.15): P2 => [p.pos.x - az * d * s + ax * a, p.pos.z + ax * d * s + az * a], s0 = (this.who[0].pos.x - p.pos.x) * -az + (this.who[0].pos.z - p.pos.z) * ax >= 0 ? 1 : -1;
    const reach = function* (this: Team, to: P2[]): Script { let done = false; while (!done) { done = true; for (const j of [0, 1]) { const q = this.who[j]; if (!q.go(this.dt, to[j][0], to[j][1], 1.6)) done = false; else { const w = Math.atan2(p.pos.x - q.pos.x, -(p.pos.z - q.pos.z)); q.face(this.dt, w); if (Math.abs(wrapAngle(w - q.heading)) > 0.2) done = false; } } yield; } };
    let t = 0; if (this.at < 3) { yield* reach.call(this, [beside(s0), beside(-s0, 1.25, -0.5)]); this.who[0].act = 'work'; this.who[1].act = 'radio'; while (t < 9) { t += this.dt; yield; }
    this.h.say(n, FIND[m.need]); this.who[1].act = 'work'; t = 0; while (t < 13) { t += this.dt; yield; } if (p.act !== 'sit' || m.need !== 'manta') p.act = 'lie'; this.at = 3; } this.who.forEach((q) => { if (!this.aboard) q.act = 'stand'; });
    if (m.evac === 'heli') { yield* this.byAir(i, p, reach, beside, s0); return; }
    // ---- a la camilla: lo levantan entre los dos y lo llevan andando
    const L = this.sled; if (this.at < 4) { this.h.state(i, 'EVACUACIÓN'); this.patient = p; p.act = 'lie'; const bed = () => new THREE.Vector3(0, 0.10, -0.02).applyMatrix4(L.root.matrixWorld), a0 = p.pos.clone(), h0 = p.heading, ends = (k: number): P2 => { const hh = p.heading; return [p.pos.x + Math.sin(hh) * k, p.pos.z - Math.cos(hh) * k]; };
    yield* reach.call(this, [ends(1.2), ends(-1.2)]); const b1 = bed(), dist = a0.distanceTo(b1), turn = wrapAngle(L.heading - h0), T = Math.max(3.2, dist / 0.62), lat = (a0.x - L.pos.x) * Math.cos(L.heading) + (a0.z - L.pos.z) * Math.sin(L.heading) >= 0 ? 1 : -1, near = (j: number, u: number): P2 => { const [x, z] = ends(j ? -1.36 : 1.3), k = j ? 0 : 0.66 * lat * smoothstep(0.55, 0.9, u); return [x + Math.cos(L.heading) * k, z + Math.sin(L.heading) * k]; }; a0.y = this.h.world.height(a0.x, a0.z) + 0.08; t = 0;
    while (t < T) {
      t += this.dt; const u = smoothstep(0.08, 0.96, t / T); p.pos.lerpVectors(a0, b1, u); p.pos.y += Math.sin(Math.min(1, u * 1.0) * Math.PI) * 0.34; p.heading = h0 + turn * u; p.tilt = null;
      for (const j of [0, 1]) { const q = this.who[j], [x, z] = near(j, u), v = Math.hypot(x - q.pos.x, z - q.pos.z) / Math.max(this.dt, 1e-3); q.pos.set(x, this.h.world.height(x, z), z); q.speed = Math.min(1, v); q.heading = wrapAngle(p.heading + (j ? 0 : Math.PI)); q.low = 0.75 * (1 - 0.6 * Math.sin(u * Math.PI)); q.hands = this.grab(j, p); }
      yield;
    }
    this.who.forEach((q) => { q.hands = null; q.low = 0; q.speed = 0; }); L.load(true);
    // manta y correas, uno a cada lado
    const sheet = p.cover('trineo', p.wrap?.k ?? 0, 0, 1), by = (j: number, r: number, f: number): P2 => { const s = (j ? 1 : -1) * r, C = Math.cos(L.heading), S = Math.sin(L.heading); return [L.pos.x + C * s + S * f, L.pos.z + S * s - C * f]; };
    yield* reach.call(this, [by(0, 0.85, 1.3), by(1, 0.85, -1.3)]); yield* reach.call(this, [by(0, 0.72, -0.1), by(1, 0.72, -0.1)]); this.who.forEach((q) => { q.act = 'work'; }); L.stock = false; while (!dress(sheet, this.dt)) yield; this.who.forEach((q) => { q.act = 'stand'; });
    this.h.say(n, 'Paciente en la camilla.', 'Bajamos al puesto médico.'); this.phase = 'evacuando'; this.at = 4; }
    if (this.at < 5) { if (!this.aboard) { yield* reach.call(this, [this.side(0), this.side(1)]); yield* this.board(); }
    yield* this.drive(this.route(DOCK), 8.2, 2.2); this.running = false; yield* this.leave(); this.at = 5; } const c = this.h.clinic; if (this.patient) { while (c.state !== 'espera' || c.patient || this.h.clinicTaken()) yield;
    c.take(p, { x: L.pos.x, z: L.pos.z, h: L.heading }, () => { L.load(false); this.patient = null; }, () => { p.on = false; }); while (this.patient) yield; }
    this.h.state(i, 'RESUELTA', 'Entregado en el puesto médico'); this.h.say(n, 'Paciente entregado.', `${n} queda disponible.`); this.inc = null; this.plan = 'base'; this.task = null; yield* this.board(); yield* this.home();
  }
  private grab(j: number, p: Person): [THREE.Vector3, THREE.Vector3] { const s = Math.sin(p.heading), c = -Math.cos(p.heading), e = j ? -1 : 1; for (const i of [0, 1]) { const l = (i ? 1 : -1) * 0.2 * e; this.hands[i].set(p.pos.x + s * e * 0.74 - c * l, p.pos.y + 0.13, p.pos.z + c * e * 0.74 + s * l); } return this.hands; }
  /** Caso grave: no se mueve al herido hasta que llega el helicóptero. */
  private *byAir(i: Incident, p: Person, reach: (this: Team, to: P2[]) => Script, beside: (s: number, d?: number, a?: number) => P2, s0: number): Script {
    if (this.at < 4) { this.h.say(this.name, 'Necesitamos el helicóptero en el punto.'); this.who[0].act = 'work'; while (!this.h.heli(i, { x: p.pos.x, z: p.pos.z })) yield; i.vehicles.push('Helicóptero'); this.at = 4; }
    if (this.at < 5) { this.who[0].act = 'work'; this.who[1].act = 'radio';
    while (this.h.heliState() !== 'espera') yield; this.h.state(i, 'EVACUACIÓN'); this.who.forEach((q) => { q.act = 'stand'; }); yield* reach.call(this, [beside(s0, 3.2, 1.5), beside(s0, 3.6, 0)]);
    this.h.heliTake(p, { x: p.pos.x, z: p.pos.z, h: p.heading }); this.at = 5; } while (this.h.heliState() !== 'fuera') yield;
    this.h.state(i, 'RESUELTA', 'Trasladado en helicóptero al hospital'); this.h.say(this.name, 'Paciente a bordo del helicóptero.', `${this.name} queda disponible.`); this.inc = null; this.plan = 'base'; this.task = null; yield* reach.call(this, [this.side(0), this.side(1)]); yield* this.board(); yield* this.home();
  }

  // ---------------------------------------------------------------- cada paso
  tick(dt: number, me: { x: number; z: number }) {
    this.dt = dt; if (this.script?.next().done) this.script = null; const b = this.aside; if (b) { if (!b.q.on || !this.inc) this.aside = null; else if (b.q.go(dt, b.x, b.z, 1.3)) { b.q.face(dt, Math.atan2(b.at.pos.x - b.q.pos.x, -(b.at.pos.z - b.q.pos.z))); if (this.phase === 'evacuando') this.aside = null; } } const m = this.moto, s = this.sled;
    if (!this.aboard && m.speed > 0) m.vel.set(0, 0, 0);
    if (m.speed > 0.05) s.pull(m.pos.x - Math.sin(m.heading) * 1.56, m.pos.z + Math.cos(m.heading) * 1.56);
    const far = Math.hypot(m.pos.x - me.x, m.pos.z - me.z), close = far < 260; this.root.visible = s.root.visible = far < 480; /* más lejos no llega a un píxel */ if (close || m.speed < 0.05) s.update(dt); else s.pos.y = this.h.world.height(s.pos.x, s.pos.z);
    this.pose(dt); if (this.aboard) this.ride();
    if (this.patient && s.loaded) { const p = this.patient; if (!p.wrap) p.cover('trineo'); p.act = 'lie'; p.heading = s.heading; p.tilt = this.pq.copy(s.root.quaternion).multiply(this.q2.setFromAxisAngle(UP, s.heading)); p.pos.copy(this.v.set(0, 0.10, -0.02).applyMatrix4(s.root.matrixWorld)); }
    if (close && m.speed > 0.4) { const a = Math.sin(m.heading), c = -Math.cos(m.heading), t = this.h.tracks; t.trail('m' + this.name, m.pos.x - a * 0.5, m.pos.z - c * 0.5, a, c, 0.27, 0.8); t.trail('s' + this.name, s.pos.x, s.pos.z, Math.sin(s.heading), -Math.cos(s.heading), 0.30, 0.5); } else { this.h.tracks.cut('m' + this.name); this.h.tracks.cut('s' + this.name); }
    // control de continuidad: nada puede saltar de sitio
    const j = Math.hypot(m.pos.x - this.last.x, m.pos.z - this.last.z); this.stat.dist += j; this.stat.jump = Math.max(this.stat.jump, j - 20 * dt, ...this.who.map((p, i) => Math.hypot(p.pos.x - this.lastP[i].x, p.pos.z - this.lastP[i].z) - 20 * dt)); this.last.copy(m.pos as unknown as THREE.Vector3); this.who.forEach((p, i) => this.lastP[i].copy(p.pos));
  }
  private pq = new THREE.Quaternion(); private q2 = new THREE.Quaternion(); private v = new THREE.Vector3();
  private pose(dt: number) {
    const m = this.moto, s = Math.sin(m.heading), c = -Math.cos(m.heading), w = this.h.world, h = (f: number, r: number) => w.height(m.pos.x + s * f - c * r, m.pos.z + c * f + s * r), a = h(1.1, 0), b = h(-0.9, 0);
    this.mp = damp(this.mp, Math.atan((a - b) / 2), 12, dt); this.mr = damp(this.mr, Math.atan(h(0, 0.5) - h(0, -0.5)) - m.lean * 0.22, 10, dt); this.root.position.set(m.pos.x, (a + b) / 2 + 0.035, m.pos.z); this.root.rotation.set(this.mp, -m.heading, this.mr, 'YXZ'); this.root.updateMatrixWorld();
    for (const i of [0, 1]) this.seats[i].set(m.lean * 0.1, 0.02 + i * 0.04, 0.22 + i * 0.56).applyMatrix4(this.root.matrixWorld);
  }
  private ride() {
    this.q.copy(this.root.quaternion).multiply(this.q2.setFromAxisAngle(UP, this.moto.heading));
    for (const i of [0, 1]) { const p = this.who[i]; p.pos.copy(this.seats[i]); p.heading = this.moto.heading; p.speed = 0; p.act = 'sit'; p.tilt = this.q; p.low = 0; const st = this.moto.steer, H = (this.grips[i] ??= [new THREE.Vector3(), new THREE.Vector3()]); for (const e of [0, 1]) H[e].set((e ? 0.33 : -0.33) * (i ? 0.72 : 1), i ? 0.92 : 1.02, i ? 0.52 : 0.05 + st * (e ? 0.05 : -0.05)).applyMatrix4(this.root.matrixWorld); p.hands = H; }
  }
  private grips: [THREE.Vector3, THREE.Vector3][] = [];
  get people() { return this.who; }
}
const UP = new THREE.Vector3(0, 1, 0);
const LEVELS = (i: Incident) => i.prio === 'máxima' || i.prio === 'alta';
