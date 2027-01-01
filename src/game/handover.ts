/**
 * Entrega del paciente: dos sanitarios sacan la camilla, la llevan junto al trineo, pasan a la persona y la meten en
 * la ambulancia, en el puesto médico o en el helicóptero. Todo avanza por un recorrido continuo; nada cambia de sitio de golpe.
 */
import * as THREE from 'three';
import { clamp, lerp, smoothstep, wrapAngle } from '../core/math';
import type { World } from '../world/ground';
import { Builder, M } from '../world/build';
import { sledCover } from '../world/vehicles';
import type { Person } from './people';
import { FOOT, Loading, OUT, type Deck } from './loading';

/** Hueco por el que se sale: umbral, dirección hacia fuera, altura del piso y puerta. */
export interface Bay { x: number; z: number; dx: number; dz: number; deck: number; /** dentro: distancia del umbral al centro de la camilla */ deep: number; wait: number; door(v: number): void; /** apertura real 0..1 */ gap(): number; /** se mueve con el vehículo */ root?: THREE.Object3D; slide?: boolean; /** dentro van a un lado de la camilla: no caben a los extremos */ /** ambulancia: la tripulación viaja dentro y la camilla va anclada a una guía */ van?: Deck }
type State = 'dentro' | 'viaja' | 'descarga' | 'alza' | 'abre' | 'baja' | 'saca' | 'sale' | 'espera' | 'va' | 'coge' | 'pasa' | 'suelta' | 'gira' | 'vuelve' | 'mete' | 'monta' | 'cierra' | 'listo';
const HALF = 1.24, BED = 0.60, GAP = 0.98;

function gurney() {
  const b = new Builder(), C = 0xaab0b5, Y = BED;
  // ruedas de carga: apoyan en la guía de la ambulancia con las patas plegadas
  for (const e of [-1, 1]) for (const s of [-1, 1]) { b.tube([s * 0.20, Y - 0.06, e * 0.98], [s * 0.20, 0.335, e * 1.04], 0.013, M.metal, 0x8d9399, 6); b.tube([s * 0.20 - 0.018, 0.33, e * 1.04], [s * 0.20 + 0.018, 0.33, e * 1.04], 0.045, M.rubber, 0x17191b, 12); }
  for (const s of [-1, 1]) { b.pipe([[s * 0.24, Y - 0.05, -1.24], [s * 0.24, Y - 0.05, 1.24]], 0.016, M.metal, C, 7); for (const e of [-1, 1]) b.tube([s * 0.24, Y - 0.05, e * 1.06], [s * 0.24, Y - 0.05, e * 1.25], 0.021, M.rubber, 0x15171a, 8); b.pipe([[s * 0.30, Y + 0.02, -0.70], [s * 0.31, Y + 0.17, -0.67], [s * 0.31, Y + 0.17, 0.67], [s * 0.30, Y + 0.02, 0.70]], 0.011, M.metal, C, 6); }
  for (const z of [-0.95, -0.3, 0.35, 0.95]) b.tube([-0.24, Y - 0.05, z], [0.24, Y - 0.05, z], 0.012, M.metal, C, 6);
  b.rbox(-0.285, Y - 0.035, -0.98, 0.285, Y + 0.045, 0.98, 0.035, M.fabric, 0x23303d);
  return b.geometry();
}
/** patas: montante de un metro que se estira y rueda con su horquilla, por separado para poder plegarlas */
function strut() { const b = new Builder(), C = 0x8d9399; for (const s of [-1, 1]) b.tube([s * 0.22, 0, 0], [s * 0.22, -1, 0], 0.015, M.metal, C, 7); return b.geometry(); }
function castor() { const b = new Builder(), C = 0x8d9399; for (const s of [-1, 1]) { b.tube([s * 0.22 - 0.02, 0, 0], [s * 0.22 + 0.02, 0, 0], 0.075, M.rubber, 0x17191b, 14); b.tube([s * 0.22 - 0.026, 0, 0], [s * 0.22 + 0.026, 0, 0], 0.028, M.metal, C, 8); } b.tube([-0.22, 0, 0], [0.22, 0, 0], 0.012, M.metal, C, 6); return b.geometry(); }

export class Handover {
  state: State = 'dentro'; readonly root = new THREE.Group(); private legs: { e: number; strut: THREE.Mesh; wheel: THREE.Mesh }[]; readonly trip: Loading; private cover: THREE.Mesh;
  private path: THREE.Vector2[] = []; private len: number[] = []; private s = 0; private v = 0; private t = 0; private dir = 1;
  private bay: Bay | null = null; patient: Person | null = null; private flip = 1; private src = { pos: new THREE.Vector3(), h: 0, tilt: null as THREE.Quaternion | null }; private onLift: (() => void) | null = null; private onOut: (() => void) | null = null;
  private p = new THREE.Vector3(); private q = new THREE.Quaternion(); private hands = [0, 1].map(() => [new THREE.Vector3(), new THREE.Vector3()] as [THREE.Vector3, THREE.Vector3]); private aboard = false; private heading = 0; private grip = [1, 1]; private ord: [Person, Person];
  constructor(scene: THREE.Object3D, private w: World, mat: THREE.Material, readonly a: Person, readonly b: Person, /** se lleva a pulso, sin ruedas */ carried = false) {
    const sg = strut(), wg = castor(); this.legs = [-1, 1].map((e) => { const l = { e, strut: new THREE.Mesh(sg, mat), wheel: new THREE.Mesh(wg, mat) }; l.strut.position.set(0, BED - 0.06, e * 0.35); l.strut.visible = l.wheel.visible = !carried; this.root.add(l.strut, l.wheel); return l; }); this.cover = new THREE.Mesh(sledCover(true), mat); this.cover.position.set(0, BED - 0.155, 0); this.cover.scale.set(0.94, 1, 1); this.cover.visible = false;
    this.root.add(new THREE.Mesh(gurney(), mat), this.cover); this.fold(() => 0, 1, false); this.root.visible = false; scene.add(this.root); this.ord = [a, b];
    this.trip = new Loading(w, a, b, { root: this.root, onSnow: (d) => { this.s = this.bay!.deep + d; this.pose(0); }, place: (h) => { this.heading = h; if (this.aboard && this.patient) this.lay(this.patient); }, legs: (f, o, p) => this.fold(f, o, p) });
  }
  /** Pliega cada par de patas (0 en el suelo, 1 recogidas hacia `out`); con `plant` las ruedas buscan la nieve. */
  private fold(f: (e: number) => number, out: number, plant: boolean) {
    for (const { e, strut, wheel } of this.legs) {
      const k = f(e), w = this.p.set(0, 0, e * 0.78); let h = BED - 0.06 - 0.075; if (plant && k < 1) { w.applyMatrix4(this.root.matrixWorld); h = clamp(this.root.position.y + BED - 0.06 - this.w.height(w.x, w.z) - 0.075, 0.30, 1.0); }
      const z = lerp(e * 0.43, out * 0.50, smoothstep(0, 1, k)), y = -lerp(h, 0.10, smoothstep(0, 0.85, k)); wheel.position.set(0, BED - 0.06 + y, e * 0.35 + z); strut.rotation.x = Math.atan2(-z, -y); strut.scale.y = Math.hypot(y, z);
    }
  }
  get busy() { return this.state !== 'dentro' && this.state !== 'viaja' && this.state !== 'espera' && this.state !== 'listo'; }
  /** el paciente ya está dentro y las puertas cerradas */
  get done() { return this.state === 'listo'; }
  get pos() { return this.root.position; }

  // ---- recorrido
  private route(pts: [number, number][]) {
    let p = pts.map(([x, z]) => new THREE.Vector2(x, z));
    for (let k = 0; k < 3; k++) { const o = [p[0]]; for (let i = 0; i < p.length - 1; i++) { if (i) o.push(p[i].clone().lerp(p[i + 1], 0.25)); if (i < p.length - 2) o.push(p[i].clone().lerp(p[i + 1], 0.75)); } o.push(p[p.length - 1]); p = o; }
    this.bend = 1; this.path = p; this.len = [0]; for (let i = 1; i < p.length; i++) this.len.push(this.len[i - 1] + p[i].distanceTo(p[i - 1]));
  }
  private get total() { return this.len[this.len.length - 1]; }
  /** al recibir destino, el tramo que queda por delante se curva poco a poco desde la recta en la que esperaban */
  private bend = 1;
  private on(s: number) { const q = this.way(s), b = this.bay; if (this.bend < 1 && b && s > b.deep + b.wait) { const k = smoothstep(0, 1, this.bend), d = s - b.deep; q.set(lerp(b.x + b.dx * d, q.x, k), lerp(b.z + b.dz * d, q.y, k)); } return q; }
  private way(s: number) { const P = this.path, L = this.len, n = P.length; if (s <= 0) return P[0].clone().addScaledVector(P[1].clone().sub(P[0]).normalize(), s); if (s >= this.total) return P[n - 1].clone().addScaledVector(P[n - 1].clone().sub(P[n - 2]).normalize(), s - this.total); let i = 1; while (L[i] < s) i++; return P[i - 1].clone().lerp(P[i], (s - L[i - 1]) / Math.max(1e-6, L[i] - L[i - 1])); }
  /** altura del suelo: piso del vehículo por dentro del umbral, terreno por fuera */
  private floor(x: number, z: number) { const g = this.w.height(x, z), b = this.bay; if (!b) return g; const t = (x - b.x) * b.dx + (z - b.z) * b.dz, l = Math.abs((x - b.x) * b.dz - (z - b.z) * b.dx); if (l > 1.4 || t > 0.6 || t < -4.6) return g; return lerp(this.w.height(b.x + b.dx, b.z + b.dz) + b.deck, g, smoothstep(-0.05, 0.42, t)); }

  /** Prepara al equipo dentro del vehículo (o fuera, esperando). */
  arrive(bay: Bay, outside = false) {
    this.bay = bay; const I = [bay.x - bay.dx * bay.deep, bay.z - bay.dz * bay.deep] as [number, number], W = [bay.x + bay.dx * bay.wait, bay.z + bay.dz * bay.wait] as [number, number];
    this.route([I, W]); this.dir = 1; this.v = 0; this.t = 0; this.aboard = false; this.patient = null; this.cover.visible = false; this.ord = [this.a, this.b]; this.grip = [1, 1]; this.root.visible = true; this.a.on = this.b.on = true;
    for (const m of this.ord) { m.act = 'stand'; m.tilt = null; }
    if (bay.van) { this.state = 'viaja'; this.grip = [0, 0]; this.trip.ride(bay.van, 0, 1); return; }
    if (outside) { this.s = this.total; this.state = 'espera'; } else { this.s = 0; this.state = 'abre'; } this.pose(0);
  }
  /** La ambulancia ha parado: abren y sacan la camilla. */
  open(bay: Bay) { this.bay = bay; const I = [bay.x - bay.dx * bay.deep, bay.z - bay.dz * bay.deep] as [number, number]; this.route([I, [bay.x + bay.dx * bay.wait, bay.z + bay.dz * bay.wait]]); this.grip = [0, 0]; this.trip.start(); this.to('descarga'); }
  /** Va a por la persona: posición, rumbo y qué hacer al levantarla y al terminar. */
  take(p: Person, at: { x: number; z: number; h: number }, lift: () => void, out: () => void) {
    const b = this.bay!, W = this.on(this.s), I = this.path[0]; let best = 1e9, C = [0, 0], D = [0, 0];
    for (const e of [-1, 1]) for (const f of [-1, 1]) { const dx = Math.sin(at.h) * f, dz = -Math.cos(at.h) * f, x = at.x + Math.cos(at.h) * GAP * e, z = at.z + Math.sin(at.h) * GAP * e, ax = x - dx * 2.4 - W.x, az = z - dz * 2.4 - W.y, d = Math.hypot(ax, az) - 2.2 * ((x - W.x) * dx + (z - W.y) * dz) / Math.max(1, Math.hypot(x - W.x, z - W.y)); if (d < best) { best = d; C = [x, z]; D = [dx, dz]; this.flip = f; } }
    const pre = Math.hypot(C[0] - W.x, C[1] - W.y) > 3.2; const now = this.s; this.route([[W.x, W.y], [W.x + b.dx * 0.9, W.y + b.dz * 0.9], ...(pre ? [[C[0] - D[0] * 2.2, C[1] - D[1] * 2.2] as [number, number]] : []), [C[0], C[1]]]);
    // el tramo recto hasta el umbral no cambia: sigue desde donde estaba y vuelve por el mismo eje
    this.path.unshift(I.clone()); this.len = [0]; for (let i = 1; i < this.path.length; i++) this.len.push(this.len[i - 1] + this.path[i].distanceTo(this.path[i - 1])); this.s = now; this.bend = 0;
    this.patient = p; this.onLift = lift; this.onOut = out; this.src.h = at.h; this.state = 'va'; this.t = 0;
  }
  // ---- helicóptero: la camilla entra de lado por la corredera y gira dentro; la tripulación sube detrás
  private slot(root: THREE.Object3D, u: number) { // 0 fuera, junto a la puerta · 1 colocada dentro
    this.pose(0); root.updateMatrixWorld(); const k = smoothstep(0, 1, u), a = this.root.position.clone(), qa = this.root.quaternion.clone(), b = this.p.set(0.12, this.bay!.deck - 0.42, -0.25).applyMatrix4(root.matrixWorld), h = Math.atan2(-Math.sin(root.rotation.y), Math.cos(root.rotation.y));
    const t = this.lieTurn(h); this.root.position.lerpVectors(a, b, k); this.root.position.y = lerp(a.y, b.y, smoothstep(0, 0.4, u)); this.root.quaternion.copy(qa).slerp(this.q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -t), smoothstep(0.25, 1, u)); this.root.updateMatrixWorld();
    if (this.aboard && this.patient) { const p = this.patient; this.bed(p.pos); const e = new THREE.Euler().setFromQuaternion(this.root.quaternion, 'YXZ'); this.heading = -e.y; p.heading = this.lieH; p.tilt = this.root.quaternion.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.heading)); }
  }
  /** rumbo final dentro: el sentido del aparato que menos obliga a girar */
  private lieTurn(h: number) { return Math.abs(wrapAngle(h - this.heading)) <= Math.PI / 2 ? h : h + Math.PI; }
  private seat(root: THREE.Object3D, i: number, u: number) { // sube de la nieve al asiento
    const m = this.ord[i], b = this.bay!, out = new THREE.Vector3(b.x + b.dx * 0.55 - b.dz * (i ? 0.45 : -0.45), 0, b.z + b.dz * 0.55 + b.dx * (i ? 0.45 : -0.45)); out.y = this.w.height(out.x, out.z);
    const sill = new THREE.Vector3(b.x - b.dx * 0.1, out.y + b.deck, b.z - b.dz * 0.1), inn = new THREE.Vector3(i ? -0.45 : 0.45, b.deck - 0.32, i ? 0.30 : -1.05).applyMatrix4(root.matrixWorld), k = smoothstep(0, 1, u); m.hands = null; m.tilt = null;
    if (u < 0.55) m.pos.lerpVectors(out, sill, k / smoothstep(0, 1, 0.55)); else m.pos.lerpVectors(sill, inn, (k - smoothstep(0, 1, 0.55)) / (1 - smoothstep(0, 1, 0.55)));
    m.low = u > 0.6 ? 0 : smoothstep(0.15, 0.42, u); m.speed = u > 0.02 && u < 0.6 ? 0.8 : 0; m.act = u > 0.6 ? 'sit' : 'stand'; m.heading = Math.atan2(-b.dx, b.dz) * 1; return out;
  }
  /** Partida guardada: en qué punto iba y de dónde se recogió a la persona. */
  save() { return { state: this.state, t: this.t, from: this.patient ? { x: this.src.pos.x, y: this.src.pos.y, z: this.src.pos.z, h: this.src.h } : null }; }
  get clock() { return this.t; }
  /** Tripulación y paciente ya sentados en el helicóptero, que puede estar en vuelo. */
  stow(bay: Bay, p: Person) { this.arrive(bay); this.patient = p; p.on = true; this.dir = -1; this.flip = 1; this.aboard = true; this.cover.visible = true; this.ord = [this.b, this.a]; this.slot(bay.root!, 1); for (const i of [0, 1]) this.seat(bay.root!, i, 1); this.onOut = this.onLift = null; this.to('listo'); this.t = 9; }
  hide() { this.state = 'dentro'; this.root.visible = false; this.a.on = this.b.on = false; this.a.hands = this.b.hands = null; this.bay = null; }

  /** Coloca camilla y sanitarios según el punto del recorrido. */
  private pose(dt: number) {
    const s = this.s, F = this.on(s + HALF * this.dir), B = this.on(s - HALF * this.dir), C = this.on(s), hf = this.floor(F.x, F.y), hb = this.floor(B.x, B.y), h = Math.atan2(F.x - B.x, -(F.y - B.y)); this.heading = h;
    this.root.position.set((F.x + B.x) / 2 * 0.5 + C.x * 0.5, (hf + hb) / 2, (F.y + B.y) / 2 * 0.5 + C.y * 0.5); this.root.rotation.set(Math.atan2(hf - hb, HALF * 2), -h, 0, 'YXZ'); this.root.updateMatrixWorld();
    for (const i of [0, 1]) {
      const m = this.ord[i], q = this.on(s + (i ? -1 : 1) * this.dir * (HALF + 0.30)); if (this.grip[i] > 0.5) { m.pos.set(q.x, this.floor(q.x, q.y), q.y); m.heading = Math.atan2(F.x - B.x, -(F.y - B.y)); m.speed = Math.abs(this.v); m.act = 'stand'; m.hands = this.hands[i]; }
      for (const e of [0, 1]) this.hands[i][e].set((e ? 0.24 : -0.24), BED - 0.05, (i ? 1 : -1) * 1.20).applyMatrix4(this.root.matrixWorld);
    }
    if (this.aboard && this.patient) this.lay(this.patient);
    void dt;
  }
  private bed(out: THREE.Vector3) { return out.set(0, BED - 0.055, 0.02).applyMatrix4(this.root.matrixWorld); }
  private get lieH() { return this.heading + (this.flip * (this.dir > 0 ? 1 : -1) > 0 ? 0 : Math.PI); }
  private lay(p: Person) { this.bed(p.pos); p.heading = this.lieH; p.act = 'lie'; p.speed = 0; this.q.copy(this.root.quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.heading)); p.tilt = this.q; this.cover.rotation.y = this.flip * this.dir > 0 ? 0 : Math.PI; }
  private run(dt: number, to: number, vm: number) { const d = to - this.s, w = Math.sign(d) * Math.min(vm, Math.sqrt(2 * 0.7 * Math.abs(d)) + 0.03); this.v += clamp(w - this.v, -1.6 * dt, 1.1 * dt); if (Math.abs(this.v * dt) >= Math.abs(d)) { this.s = to; this.v = 0; } else this.s += this.v * dt; this.pose(dt); return this.s === to; }
  private to(st: State) { this.state = st; this.t = 0; }

  update(dt: number) {
    const b = this.bay; if (!b || this.state === 'dentro') return; this.t += dt; const P = this.patient;
    // pegado al vehículo mientras no ha salido
    if (b.van && (this.state === 'viaja' || this.state === 'listo')) this.trip.ride(b.van, dt, this.dir);
    if (this.state === 'viaja') return;
    if (this.state === 'descarga') { if (this.trip.unload(b.van!, dt)) { this.fold(() => 0, 1, false); this.s = b.deep + OUT; this.v = 0; this.grip = [1, 1]; this.to('espera'); } return; }
    if (this.state === 'alza') { if (this.trip.load(b.van!, dt)) this.to('listo'); return; }
    if (this.state === 'listo') { if (this.t > 2 && this.onOut) { this.onOut(); this.onOut = null; } return; }
    if (this.state === 'abre') { b.door(1); this.pose(dt); if (b.gap() > 0.86) this.to(b.slide ? 'baja' : 'sale'); }
    else if (this.state === 'baja') { for (const i of [0, 1]) this.seat(b.root!, i, 1 - clamp((this.t - i * 0.7) / 1.7, 0, 1)); this.slot(b.root!, 1); if (this.t > 2.5) this.to('saca'); }
    else if (this.state === 'saca') { this.near(dt, 1 - clamp(this.t / 2.6, 0, 1)); if (this.t > 2.6 && this.ready) this.to('sale'); }
    else if (this.state === 'sale') { this.grip = [1, 1]; if (this.run(dt, this.total, 0.75)) this.to('espera'); }
    else if (this.state === 'espera') { this.v = 0; this.pose(dt); }
    else if (this.state === 'va') { this.bend = Math.min(1, this.bend + dt / 1.8); if (this.run(dt, this.total, 1.25)) { this.to('coge'); this.src.pos.copy(P!.pos); this.src.tilt = P!.tilt?.clone() ?? null; this.src.h = P!.heading; } }
    else if (this.state === 'coge' || this.state === 'pasa' || this.state === 'suelta') {
      // se sueltan de la camilla y se colocan a la cabeza y a los pies, entre trineo y camilla
      const bp = this.bed(this.p).clone(), mx = (bp.x + this.src.pos.x) / 2, mz = (bp.z + this.src.pos.z) / 2, f = this.dir, dx = Math.sin(this.heading), dz = -Math.cos(this.heading), k = this.state === 'pasa' ? smoothstep(0.15, 2.5, this.t) : this.state === 'suelta' ? 1 : 0;
      const low = this.state === 'coge' ? 0 : this.state === 'pasa' ? smoothstep(0, 0.35, this.t) * (1 - 0.55 * k) : Math.max(0, 0.45 - this.t);
      let all = true;
      for (const i of [0, 1]) { const m = this.ord[i], e = i ? -1 : 1, home = this.on(this.s + e * f * (HALF + 0.30)), ext = 1.22, wx = mx + (bp.x - mx) * 0.7 * k * (this.state === 'coge' ? 0 : 1) + dx * e * ext, wz = mz + (bp.z - mz) * 0.7 * k + dz * e * ext; this.grip[i] = 0; m.low = low; m.act = 'stand';
        if (this.state === 'suelta') { m.hands = null; if (m.go(dt, home.x, home.y, 1.0)) { if (!m.settle(dt, home.x, home.y)) all = false; const w = wrapAngle(this.heading + Math.PI - m.heading); m.face(dt, this.heading + Math.PI); if (Math.abs(w) > 0.08) all = false; } else all = false; }
        else if (this.state === 'coge') { m.hands = null; const w = Math.atan2(-dx * e, dz * e); if (m.go(dt, wx, wz, 1.0)) { if (!m.settle(dt, wx, wz)) all = false; m.face(dt, w); if (Math.abs(wrapAngle(w - m.heading)) > 0.12) all = false; } else all = false; }
        else { const sx = wx - m.pos.x, sz = wz - m.pos.z; m.speed = Math.min(0.5, Math.hypot(sx, sz) / Math.max(dt, 1e-3)); m.pos.set(wx, this.floor(wx, wz), wz); m.hands = this.hands[i]; for (const q of [0, 1]) { const l = (q ? 1 : -1) * 0.19 * e; this.hands[i][q].set(P!.pos.x + dx * e * 0.74 - dz * l, P!.pos.y + 0.13, P!.pos.z + dz * e * 0.74 + dx * l); } } }
      if (this.state === 'coge' && all) { this.to('pasa'); this.onLift?.(); this.onLift = null; }
      else if (this.state === 'pasa') { // lo levantan, lo pasan por encima y lo apoyan
        P!.pos.lerpVectors(this.src.pos, bp, k); P!.pos.y = lerp(this.src.pos.y, bp.y, smoothstep(0, 0.45, k)) + Math.sin(Math.PI * k) * 0.12; P!.act = 'lie'; P!.speed = 0; const w = wrapAngle(this.lieH - this.src.h); P!.heading = this.src.h + w * k; if (this.src.tilt) P!.tilt = this.src.tilt.clone().slerp(this.q.copy(this.root.quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.heading)), k);
        if (this.t > 2.9) { this.aboard = true; this.lay(P!); this.cover.visible = true; this.to('suelta'); } }
      else if (this.state === 'suelta' && all && this.t > 0.6) { // cambian de sentido: quien iba detrás abre camino
        this.dir = -1; this.flipHold(); this.grip = [1, 1]; this.a.low = this.b.low = 0; this.v = 0; this.bend = 1; this.pose(0); this.to('vuelve'); }
      if (this.aboard && this.state !== 'pasa') this.lay(P!);
    }
    else if (this.state === 'vuelve' && b.van) { if (this.run(dt, b.deep + FOOT, 1.25)) { this.grip = [0, 0]; this.trip.begin(); this.to('alza'); } }
    else if (this.state === 'vuelve') { b.door(1); const stop = this.len.length ? b.deep + 2.0 : 0; if (b.gap() < 0.8 && this.s < stop + 0.6) { this.v = Math.min(0, this.v + 3 * dt); this.s += this.v * dt; this.pose(dt); } else if (this.run(dt, 0, this.s < b.deep + 1.8 ? 0.7 : 1.25)) this.to(b.slide ? 'mete' : 'cierra'); }
    else if (this.state === 'mete') { this.near(dt, clamp(this.t / 2.8, 0, 1)); if (this.t > 2.8) this.to('monta'); }
    else if (this.state === 'monta') { this.slot(b.root!, 1); for (const i of [0, 1]) { const u = clamp((this.t - i * 0.8) / 1.7, 0, 1), m = this.ord[i]; if (u <= 0) { const o = this.seat(b.root!, i, 0).clone(); m.pos.copy(o); } else this.seat(b.root!, i, u); } if (this.t > 2.8) this.to('cierra'); }
    else if (this.state === 'cierra') { if (!b.slide) this.pose(dt); if (this.t > 0.7) b.door(0); if (this.t > 1 && b.gap() < 0.04) this.to('listo'); }
  }
  private ready = false;
  /** acompañan la camilla con las manos mientras entra o sale por la puerta */
  private near(dt: number, u: number) {
    const b = this.bay!, at = this.ord.map((m) => m.pos.clone()); this.grip = [1, 1]; const home = this.ord.map((_, i) => { const q = this.on(this.s + (i ? -1 : 1) * this.dir * (HALF + 0.30)); return q; }); this.slot(b.root!, u); this.ready = true;
    for (const i of [0, 1]) { const m = this.ord[i], side = i ? 0.45 : -0.45, far = u > 0.5, tx = far ? b.x + b.dx * 0.55 - b.dz * side : home[i].x, tz = far ? b.z + b.dz * 0.55 + b.dx * side : home[i].y; m.pos.copy(at[i]); m.act = 'stand'; m.hands = null; if (!m.go(dt, tx, tz, 0.9)) this.ready = false; }
  }
  /** al invertir la marcha, el de atrás pasa a ser el de delante */
  private flipHold() { this.ord = [this.ord[1], this.ord[0]]; }
  /** Quien va dentro se mueve con el vehículo. */
  carry(to: THREE.Matrix4, from: THREE.Matrix4) { const m = from.clone().invert().premultiply(to), dy = Math.atan2(m.elements[8], m.elements[10]); this.root.applyMatrix4(m); this.root.updateMatrixWorld(); for (const p of [this.a, this.b, ...(this.aboard && this.patient ? [this.patient] : [])]) { p.pos.applyMatrix4(m); p.heading = wrapAngle(p.heading - dy); p.speed = 0; } for (const h of this.hands) for (const v of h) v.applyMatrix4(m); }
}
