/**
 * Mochila médica: se quita de la espalda, se sujeta con las manos, se deja en la nieve, se abre la cremallera y se trabaja con lo que hay dentro.
 * Un objeto está siempre en un solo sitio: su hueco, la mano o el paciente. Todo el movimiento sale de las mismas posturas; no hay cortes.
 * Situación simplificada para jugar, no es una guía de primeros auxilios.
 */
import * as THREE from 'three';
import { clamp, clamp01, damp, lerp, smoothstep, wrapAngle } from '../core/math';
import type { Sound } from '../core/audio';
import { REST, type Figure } from '../player/figure';
import type { Walk } from '../player/walker';
import { BAG, bagBody, bagLid, collar, folded, roll, splintHalf, splintStrap, wrap, zipAt, zipPull } from '../world/pack';
import type { World } from '../world/ground';
import { KIT, type Kit, type Mission } from './missions';
import type { Person } from './people';
import { Drape } from './drape';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), ease = (t: number) => smoothstep(0, 1, t), seg = (a: number, b: number, t: number) => ease(clamp01((t - a) / (b - a)));
export const KITS = Object.keys(KIT) as Kit[];
/** dónde se trabaja */
export type Zone = 'pierna' | 'cuello' | 'cuerpo' | 'rodilla' | 'brazo';
export const zoneOf = (k: Kit, m?: Pick<Mission, 'finding'> | null): Zone => (k === 'ferula' ? 'pierna' : k === 'collarin' ? 'cuello' : k === 'manta' ? 'cuerpo' : /muñeca|codo|brazo/.test(m?.finding ?? '') ? 'brazo' : 'rodilla');
interface Pose { p: THREE.Vector3; q: THREE.Quaternion }
const pose = (): Pose => ({ p: V(), q: new THREE.Quaternion() }), mix = (a: Pose, b: Pose, t: number, o: Pose) => { o.p.lerpVectors(a.p, b.p, t); o.q.slerpQuaternions(a.q, b.q, t); return o; };
const basis = (x: THREE.Vector3, y: THREE.Vector3, z: THREE.Vector3, o: THREE.Quaternion) => o.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
type Clip = 'arrodilla' | 'esquis' | 'quita' | 'abre' | 'coge' | 'guarda' | 'cierra' | 'alza' | 'cuelga' | 'levanta';
const LEN: Record<Clip, number> = { arrodilla: 1.3, esquis: 2.0, quita: 3.6, abre: 2.5, coge: 1.25, guarda: 1.15, cierra: 2.1, alza: 3.3, cuelga: 1.9, levanta: 0.8 };
export interface Option { label: string; kit?: Kit; hold?: number; run(): void }
/** lo que lleva puesto un paciente */
export interface Worn { who: Person; kit: Kit; zone: Zone; node: THREE.Object3D; drape?: Drape }
export interface Saved { off: boolean; x: number; z: number; a: number; open: boolean; hand: Kit | null; taken: Kit[]; kneel: { side: 1 | -1; x: number; z: number; h: number } | null; skis: boolean; worn: { who: string; kit: Kit; zone: Zone }[] }

/** plano cercano de la cámara normal (camera.ts) */ const NEAR = 0.12;
export class Medkit {
  /** la mochila no está en la espalda */ off = false; open = false; hand: Kit | null = null; private taken = new Set<Kit>();
  /** esquís en la nieve, junto a la mochila */ skis = false;
  /** de rodillas junto a alguien */ kneel: { who: Person; side: 1 | -1; x: number; z: number; h: number } | null = null;
  readonly worn: Worn[] = []; readonly root = new THREE.Group(); private lid: THREE.Mesh; private pull: THREE.Mesh; private ski: THREE.Mesh;
  /** material en su hueco o en la mano */ private item: Record<Kit, THREE.Group>; private bits = { half: null as unknown as THREE.Object3D, drape: null as Drape | null, straps: [] as THREE.Object3D[], roll: null as unknown as THREE.Object3D, wrap: null as THREE.Mesh | null };
  private clip: { n: Clip; t: number; kit?: Kit; then?: () => void; did: number } | null = null; private queue: { n: Clip; kit?: Kit }[] = [];
  /** tarea mantenida: valorar o colocar, 0..1 */ progress = 0; task: 'valora' | 'pone' | null = null; mission: Mission | null = null;
  /** opción elegida */ sel = 0; private rep = 0; first = true;
  private lying = pose(); private lidA = 0; private zip = 0; private grip = 0; private turn = 0; private bow = 0; private slide = 0; private focus = V(); private look = V(); private eye = V(); private blend = 0; private from = pose(); private yaw = 0; private tilt = 0; private back = 0; private fov = 0;
  /** color de la mochila */ paint(shell: number) { const a = this.root.children[0] as THREE.Mesh, k = new THREE.Color(shell).multiplyScalar(1.25).getHex(); a.geometry.dispose(); a.geometry = bagBody(shell); this.lid.geometry.dispose(); this.lid.geometry = bagLid(shell, k); }
  /** color de los esquís que se dejan en la nieve */ skin(g: THREE.BufferGeometry) { this.ski.geometry = g; }
  onPut: ((k: Kit, z: Zone) => void) | null = null;

  constructor(private scene: THREE.Object3D, private mat: THREE.Material, private w: World, private fig: Figure, private walk: Walk, private sound: Sound, skiGeo: THREE.BufferGeometry) {
    const mesh = (g: THREE.BufferGeometry) => new THREE.Mesh(g, mat); this.root.add(mesh(bagBody())); this.lid = mesh(bagLid()); this.lid.position.set(0, BAG.h, BAG.body); this.pull = mesh(zipPull()); this.ski = mesh(skiGeo); this.ski.visible = false; this.root.add(this.lid, this.pull); this.root.visible = false; scene.add(this.root, this.ski);
    const g = (...o: THREE.Object3D[]) => { const q = new THREE.Group(); q.add(...o); scene.add(q); return q; }, half = mesh(splintHalf()), hinge = new THREE.Group(); hinge.add(half); hinge.position.set(0, 0, 0); this.bits.half = hinge;
    const other = mesh(splintHalf()); hinge.rotation.z = Math.PI; this.item = { ferula: g(other, hinge), collarin: g(mesh(collar())), manta: g(mesh(folded())), vendaje: g(mesh(roll())) };
  }
  get busy() { return !!this.clip || this.queue.length > 0; } get active() { return !!this.kneel; }
  /** el jugador está quieto y espera una orden */ get idle() { return !!this.kneel && !this.busy; }
  /** la mochila no está en la espalda, ni siquiera a medio quitar */ get shown() { return this.off || this.clip?.n === 'quita' && this.clip.t > 0.18 || this.clip?.n === 'alza' && this.clip.t < 0.82; }
  /** la vista está en los ojos */ get inside() { return this.blend > 0.5; }
  get skiOff() { return this.skis || this.clip?.n === 'esquis' && this.clip.t > 0.02 || this.clip?.n === 'cuelga' && this.clip.t < 0.98; }
  get clipName() { return this.clip?.n ?? null; }

  // ---------------------------------------------------------------- órdenes
  /** Se acerca por su lado y se arrodilla. */
  begin(who: Person, m: Mission | null) {
    const p = who.pos, h = who.heading, c = Math.cos(h), s = Math.sin(h), lx = (this.walk.pos.x - p.x) * c + (this.walk.pos.z - p.z) * s; let side: 1 | -1 = lx >= 0 ? 1 : -1;
    const at = (e: number, r: number, f: number): [number, number] => [p.x + c * r * e + s * f, p.z + s * r * e - c * f], bad = (e: number) => { let n = 0; for (const [x, z] of [at(e, 0.78, 0.1), at(e, 0.95, -0.62)]) { const y = this.w.height(x, z); n += Math.abs(y - p.y) * 1.2; const q = { x, y, z }, v = { x: 0, z: 0 }; this.w.push(q, 0.3, v); n += Math.hypot(q.x - x, q.z - z) * 6; for (const o of this.others) if (Math.hypot(o.x - x, o.z - z) < 0.75) n += 1.5; } return n; };
    if (bad(side) > bad(-side as 1 | -1) + 0.5) side = -side as 1 | -1; const [x, z] = at(side, 0.78, 0.05); this.mission = m;
    this.kneel = { who, side, x, z, h: wrapAngle(h - side * Math.PI / 2) }; this.slide = 0; this.sel = 0; this.yaw = this.tilt = 0; this.play('arrodilla');
  }
  /** gente alrededor, para no arrodillarse encima */ others: { x: number; z: number }[] = [];
  rise() { if (!this.kneel || this.busy || this.hand) return false; this.play('levanta'); return true; }
  /** opciones disponibles, en orden fijo */
  options(kit: number, done: boolean): Option[] {
    if (!this.kneel || this.busy) return []; if (!this.off) return [{ label: 'Quitarte la mochila', run: () => { if (this.pack.skis) this.play('esquis', 'quita'); else this.play('quita'); } }];
    if (this.hand) { const k = this.hand; return [{ label: `Poner: ${KIT[k].toLowerCase()}`, kit: k, hold: 3.4, run: () => this.put() }, { label: `Guardar: ${KIT[k].toLowerCase()}`, kit: k, run: () => this.play({ n: 'guarda', kit: k }) }]; }
    if (!this.open) return [{ label: 'Abrir la mochila', run: () => this.play('abre') }, { label: 'Ponerte la mochila', run: () => this.wear() }].slice(done ? 1 : 0).concat(done ? [{ label: 'Abrir la mochila', run: () => this.play('abre') }] : []);
    const shut: Option = { label: 'Cerrar la mochila', run: () => this.play('cierra') }, a: Option[] = KITS.filter((k) => !this.taken.has(k) && kit > 0).map((k) => ({ label: `Coger: ${KIT[k].toLowerCase()}`, kit: k, run: () => this.play({ n: 'coge', kit: k }) })); return done ? [shut, ...a] : [...a, shut];
  }
  private wear() { if (this.skis) this.play('alza', 'cuelga'); else this.play('alza'); }
  /** izquierda y derecha eligen; vale para teclas, palanca y dedo */
  choose(x: number, n: number, dt: number) { if (Math.abs(x) < 0.5) this.rep = 0; else if ((this.rep -= dt) <= 0) { this.rep = this.rep < -0.5 ? 0.34 : 0.34; this.sel = (this.sel + Math.sign(x) + n) % Math.max(1, n); this.sound.prop('tela', 0.25); } this.sel = Math.min(this.sel, Math.max(0, n - 1)); }
  private play(...a: (Clip | { n: Clip; kit?: Kit })[]) { this.queue = a.map((q) => (typeof q === 'string' ? { n: q } : q)); this.next(); }
  private next() { const q = this.queue.shift(); this.clip = q ? { ...q, t: 0, did: 0 } : null; this.sel = 0; if (q?.n === 'quita') this.place(); }
  /** dónde irá la mochila: al lado libre, con la tapa hacia fuera */
  private place() { const k = this.kneel!, F = this.fwd(k.h), R = V(-F.z, 0, F.x), e = this.packSide(); const c = V(k.x, 0, k.z).addScaledVector(F, 0.20).addScaledVector(R, e * 0.72); this.settle(c.x, c.z, Math.atan2(R.x * e * 0.94 + F.x * 0.34, -(R.z * e * 0.94 + F.z * 0.34))); }
  /** lado de la cabeza del paciente visto por quien se arrodilla: -1 izquierda */ private packSide() { return this.kneel!.side > 0 ? -1 : 1; }
  /** mochila tendida: centro y rumbo de la parte de arriba */ private at = { x: 0, z: 0, a: 0 };
  private settle(x: number, z: number, a: number) { Object.assign(this.at, { x, z, a }); const n = this.w.normal(x, z, V(), 0.35), y = V(Math.sin(a), 0, -Math.cos(a)); y.addScaledVector(n, -y.dot(n)).normalize(); const X = V().crossVectors(y, n); basis(X, y, n, this.lying.q); this.lying.p.set(x, this.w.height(x, z), z).addScaledVector(y, -BAG.h / 2).addScaledVector(n, 0.022); }
  private fwd(h: number) { return V(Math.sin(h), 0, -Math.cos(h)); }

  // ---------------------------------------------------------------- simulación
  /** lo que la mochila necesita del juego */ pack = { skis: false };
  /** mirar alrededor con el ratón, la palanca derecha o el dedo */ gaze(dx: number, dy: number) { if (!dx && !dy) return; this.yaw = clamp(this.yaw + dx * 0.004, -1.5, 1.5); this.tilt = clamp(this.tilt + dy * 0.0035, -0.9, 0.7); this.back = 1.6; }
  /** tiene las manos del jugador ocupadas o soltándose */ get owns() { return this.walk.hands === this.hands; }
  step(dt: number) {
    const k = this.kneel, w = this.walk;
    if (!k) return; if (this.back > 0) this.back -= dt; if (this.back <= 0) { this.yaw = damp(this.yaw, 0, 2.2, dt); this.tilt = damp(this.tilt, 0, 2.2, dt); }
    const c = this.clip; if (c) { const was = c.t; if (c.n === 'arrodilla' && was === 0) { // primero llega a su sitio
      const dx = k.x - w.pos.x, dz = k.z - w.pos.z, d = Math.hypot(dx, dz), turn = wrapAngle((d > 0.25 ? Math.atan2(dx, -dz) : k.h) - w.heading); w.heading = wrapAngle(w.heading + clamp(turn, -4.2 * dt, 4.2 * dt)); const s = Math.min(d, (Math.abs(turn) < 1.2 || d < 0.3 ? 1.25 : 0.25) * dt); if (d > 1e-4) { w.pos.x += dx / d * s; w.pos.z += dz / d * s; } w.speed = d > 0.03 ? 1.0 : 0; w.pos.y = damp(w.pos.y, this.w.height(w.pos.x, w.pos.z), 18, dt); this.walkIn += dt;
      if ((d > 0.03 || Math.abs(wrapAngle(k.h - w.heading)) > 0.06) && this.walkIn < 4) return; this.walkIn = 0; w.pos.x = k.x; w.pos.z = k.z; w.speed = 0; }
      c.t += dt / LEN[c.n]; this.beats(c, was); if (c.t >= 1) { this.finish(c.n, c.kit); this.next(); } }
    w.vel.set(0, 0, 0); w.speed = 0; w.heading = k.h;
    // se corre un poco de rodillas hasta la zona que toca
    const want = this.task || this.hand ? this.along() : 0; this.slide = damp(this.slide, want, 3.2, dt); const S = this.fwd(k.h), X = V(-S.z, 0, S.x); w.pos.x = k.x + X.x * this.slide; w.pos.z = k.z + X.z * this.slide; w.pos.y = damp(w.pos.y, this.w.height(w.pos.x, w.pos.z), 14, dt);
  }
  private walkIn = 0;
  private along() { const z = this.task === 'valora' ? 'cuerpo' : this.hand ? zoneOf(this.hand, this.mission) : 'cuerpo', e = this.packSide(); return (z === 'pierna' ? -0.36 : z === 'rodilla' ? -0.22 : z === 'brazo' ? 0 : z === 'cuello' ? 0.16 : -0.05) * e; }
  private beats(c: { n: Clip; t: number; kit?: Kit; did: number }, was: number) {
    const at = (t: number) => was < t && c.t >= t, p = (k: Parameters<Sound['prop']>[0], v = 0.8) => this.sound.prop(k, v);
    if (c.n === 'arrodilla' && at(0.55)) p('nieve'); if (c.n === 'esquis') { if (at(0.25)) p('tela'); if (at(0.8)) p('nieve'); } if (c.n === 'quita') { if (at(0.10)) p('hebilla'); if (at(0.24) || at(0.45)) p('tela'); if (at(0.90)) p('nieve', 1); }
    if (c.n === 'abre') { if (at(0.10)) p('cremallera'); if (at(0.74)) p('tela'); } if (c.n === 'cierra') { if (at(0.12)) p('tela'); if (at(0.42)) p('cremallera'); } if ((c.n === 'coge' && at(0.5)) || (c.n === 'guarda' && at(0.6))) p('tela', 0.6);
    if (c.n === 'alza') { if (at(0.15)) p('nieve', 0.5); if (at(0.6)) p('tela'); if (at(0.93)) p('hebilla'); } if (c.n === 'cuelga' && at(0.75)) p('hebilla');
  }
  private finish(n: Clip, kit?: Kit) {
    if (n === 'esquis') { this.skis = true; this.pack.skis = false; } if (n === 'cuelga') { this.skis = false; this.pack.skis = true; } if (n === 'quita') this.off = true; if (n === 'abre') this.open = true; if (n === 'cierra') { this.open = false; this.taken.clear(); } if (n === 'coge') { this.hand = kit!; this.taken.add(kit!); } if (n === 'guarda') { this.hand = null; this.taken.delete(kit!); }
    if (n === 'alza') this.off = false; if (n === 'levanta') { this.kneel = null; this.task = null; }
  }
  private put() { const k = this.hand!, z = zoneOf(k, this.mission); this.progress = 1; this.hand = null; this.task = null; this.wear1(this.kneel!.who, k, z); this.progress = 0; this.sel = 0; this.onPut?.(k, z); }
  /** Lo retira del paciente y vuelve a la mochila: no era lo que necesitaba. */
  undo(k: Kit) { const i = this.worn.findIndex((q) => q.who === this.kneel?.who && q.kit === k); if (i < 0) return; this.strip(this.worn[i]); this.worn.splice(i, 1); this.hand = k; this.play({ n: 'guarda', kit: k }); }

  // ---------------------------------------------------------------- lo que queda puesto
  wear1(who: Person, kit: Kit, zone: Zone) {
    if (this.worn.some((q) => q.who === who && q.kit === kit)) return; const node = new THREE.Group(), mk = (g: THREE.BufferGeometry) => { const m = new THREE.Mesh(g, this.mat); node.add(m); return m; }; let drape: Drape | undefined;
    if (kit === 'ferula') { const a = mk(splintHalf()), b = mk(splintHalf()); b.rotation.z = Math.PI; void a; for (const y of [-0.20, -0.03, 0.14]) { const s = mk(splintStrap()); s.position.y = y; s.scale.setScalar(y < 0 ? 0.95 : 1.02); } this.limb(node, 'shinR', zone); who.fig.bones.shinR.add(node); }
    else if (kit === 'collarin') { mk(collar()); this.limb(node, 'chest', zone); who.fig.bones.chest.add(node); }
    else if (kit === 'vendaje') { mk(this.bandage(who.fig, zone)); const b = zone === 'brazo' ? 'farmR' : 'shinR'; this.limb(node, b, zone); who.fig.bones[b].add(node); }
    else { drape = this.bits.drape?.mesh.visible ? this.bits.drape : new Drape(this.mat); if (this.bits.drape === drape) this.bits.drape = null; node.add(drape.mesh); drape.mesh.visible = drape.ready; this.scene.add(node); }
    this.worn.push({ who, kit, zone, node, drape });
  }
  /** sitio y giro sobre el hueso, en la pose de reposo */
  private limb(o: THREE.Object3D, b: string, z: Zone) {
    const A = V(...REST[b]), end = { shinR: 'footR', farmR: 'handR', chest: 'head' }[b]!, B = V(...REST[end]), d = B.clone().sub(A), up = d.clone().normalize().negate(); if (b === 'chest') { o.position.copy(V(0, 1.578, 0.012).sub(A)); return; }
    const t = z === 'pierna' ? 0.55 : z === 'rodilla' ? 0.15 : 0.60; o.position.copy(d).multiplyScalar(t); if (z !== 'brazo') o.position.z += 0.012; o.quaternion.setFromUnitVectors(UP, up);
  }
  /** Venda a la medida: el radio sale de la propia malla del miembro, en reposo, por ángulo y altura. */
  private bandage(fig: Figure, z: Zone) {
    const key = z === 'brazo' ? 1 : 0, L = key ? 0.17 : 0.21, NA = 24, NY = 9; let G = this.girth[key]; if (!G) {
      const o = new THREE.Object3D(), b = key ? 'farmR' : 'shinR', g = fig.mesh.geometry.getAttribute('position'), v = V(), R = new Float32Array(NA * NY).fill(0), H = L + 0.04; this.limb(o, b, z); o.position.add(V(...REST[b])); const inv = o.quaternion.clone().invert();
      for (let i = 0; i < g.count; i++) { v.fromBufferAttribute(g, i).sub(o.position).applyQuaternion(inv); const r = Math.hypot(v.x, v.z), y = (v.y / H + 0.5) * (NY - 1); if (r > (key ? 0.075 : 0.125) || y < -0.6 || y > NY - 0.4) continue; const a = ((Math.atan2(v.z, v.x) / (Math.PI * 2)) + 1) * NA, j = Math.round(y); for (const e of [0, 1]) { const q = Math.min(NY - 1, Math.max(0, j)) * NA + (Math.floor(a) + e) % NA; R[q] = Math.max(R[q], r); } }
      for (let n = 0; n < 24; n++) for (let j = 0; j < NY; j++) for (let a = 0; a < NA; a++) if (!R[j * NA + a]) R[j * NA + a] = Math.max(R[j * NA + (a + 1) % NA], R[j * NA + (a + NA - 1) % NA]); // huecos entre vértices
      const W = R.slice(); for (let j = 0; j < NY; j++) for (let a = 0; a < NA; a++) { const q = (e: number, f: number) => W[Math.min(NY - 1, Math.max(0, j + f)) * NA + (a + e + NA) % NA]; R[j * NA + a] = Math.max(W[j * NA + a], (q(-1, 0) + q(1, 0) + q(0, 1) + q(0, -1)) / 4); } G = this.girth[key] = R; }
    const T = G, H = L + 0.04; return wrap((a, y) => { const u = ((a / (Math.PI * 2)) % 1 + 1) % 1 * NA, h = clamp((y / H + 0.5) * (NY - 1), 0, NY - 1.001), i = Math.floor(u), j = Math.floor(h), f = u - i, k = h - j, q = (e: number, n: number) => T[(j + n) * NA + (i + e) % NA]; return lerp(lerp(q(0, 0), q(1, 0), f), lerp(q(0, 1), q(1, 1), f), k); }, L, 5);
  }
  private girth: Float32Array[] = [];
  private strip(q: Worn) { q.node.removeFromParent(); q.node.traverse((m) => { if (m instanceof THREE.Mesh) m.geometry.dispose(); }); }
  /** quita de en medio lo de quien ya no está */ prune() { for (let i = this.worn.length - 1; i >= 0; i--) if (!this.worn[i].who.on) { this.strip(this.worn[i]); this.worn.splice(i, 1); } }
  reset() { for (const q of this.worn) this.strip(q); this.worn.length = 0; this.stow(); }
  /** mochila a la espalda y de pie, sin animación: solo al empezar, cancelar lejos o reponer */
  stow() { this.off = this.open = this.skis = false; this.hand = null; this.taken.clear(); this.kneel = null; this.clip = null; this.queue.length = 0; this.task = null; this.pack.skis = false; this.blend = 0; if (this.bits.drape) { this.bits.drape.mesh.removeFromParent(); this.bits.drape.mesh.geometry.dispose(); this.bits.drape = null; } this.dropWrap(); }

  // ---------------------------------------------------------------- dibujo
  private chestPose(o: Pose) { const b = this.fig.bones.chest; o.q.copy(b.quaternion); o.p.set(0, -0.126, 0.080).applyQuaternion(b.quaternion).add(b.position).add(this.fig.root.position); return o; }
  private a = pose(); private b = pose(); private c = pose(); private bag = pose();
  private P(x: number, y: number, z: number, o = V()) { return o.set(x, y, z).applyQuaternion(this.bag.q).add(this.bag.p); }
  /** hueco de cada cosa en la mochila */
  private slot(k: Kit, o: Pose) {
    const s = { ferula: [-0.083, 0.292, 0.060], collarin: [0.084, 0.110, 0.062], manta: [0.084, 0.345, 0.052], vendaje: [-0.083, 0.415, 0.055] }[k], e = { ferula: [Math.PI, 0, 0], collarin: [Math.PI / 2, 0, 0], manta: [0, 0, 0], vendaje: [0, 0, Math.PI / 2] }[k]; o.q.setFromEuler(new THREE.Euler(e[0], e[1], e[2])); o.p.set(s[0], s[1], s[2]); if (k === 'ferula') o.p.y = 0.022; o.p.applyQuaternion(this.bag.q).add(this.bag.p); o.q.premultiply(this.bag.q); return o;
  }
  /** dentro del hueco va apretado (0) y en la mano recupera su forma (1) */ private fitted(k: Kit, v: number) { const a = k === 'collarin' ? 0.80 : k === 'ferula' ? 0.72 : 1; this.item[k].scale.set(lerp(a, 1, v), lerp(a, 1, v), lerp(k === 'ferula' ? 0.40 : a, 1, v)); }
  private target(who: Person, z: Zone, o: Pose) { const b = who.fig.bones, n = new THREE.Object3D(), bone = z === 'cuello' ? 'chest' : z === 'brazo' ? 'farmR' : z === 'cuerpo' ? 'pelvis' : 'shinR'; if (z === 'cuerpo') { o.p.copy(b.pelvis.position).multiplyScalar(who.size).add(who.fig.root.position).addScaledVector(UP, 0.24); o.q.setFromAxisAngle(UP, -who.heading).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -Math.PI / 2)); return o; } this.limb(n, bone, z); o.p.copy(n.position).applyQuaternion(b[bone].quaternion).add(b[bone].position).multiplyScalar(who.size).add(who.fig.root.position); o.q.copy(b[bone].quaternion).multiply(n.quaternion); return o; }
  private dropWrap() { const q = this.bits.wrap; if (q) { q.removeFromParent(); q.geometry.dispose(); this.bits.wrap = null; } for (const s of this.bits.straps) { s.removeFromParent(); } this.bits.straps.length = 0; }

  /** Postura del jugador para este fotograma: se llama antes de animar la figura. */
  drive(dt: number, held: number) {
    const k = this.kneel, w = this.walk; if (!k) { this.grip = damp(this.grip, 0, 8, dt); w.turn = w.bow = 0; if (this.grip < 0.02 && w.hands === this.hands) { w.hands = null; } w.hold = this.grip; return; }
    const c = this.clip, t = c?.t ?? 0, F = this.fwd(k.h), X = V(-F.z, 0, F.x), e = this.packSide(), K = V(w.pos.x, w.pos.y, w.pos.z), loc = (f: number, r: number, u: number, o = V()) => o.copy(K).addScaledVector(F, f).addScaledVector(X, r).addScaledVector(UP, u), L = loc(0.46, -0.16, 0.52), R = loc(0.46, 0.16, 0.52); let grip = 0, turn = 0, bow = 0, zip = this.open ? 1 : 0, lid = this.open ? 1 : 0;
    this.progress = this.task ? held : 0; const pt = this.target(k.who, this.task === 'valora' ? 'cuerpo' : this.hand ? zoneOf(this.hand, this.mission) : 'cuerpo', this.c), zone = this.task === 'valora' ? 'cuerpo' : this.hand ? zoneOf(this.hand, this.mission) : 'cuerpo'; this.focus.copy(k.who.fig.bones.chest.position).add(k.who.fig.root.position);
    // ---- mochila
    const worn = this.chestPose(this.a), side = this.b, front = pose(); basis(F.clone().negate(), UP, X.clone(), side.q); side.p.copy(loc(-0.02, 0.36, 0.52)); basis(X.clone().negate(), V().copy(UP).addScaledVector(F, 0.35).normalize(), V(), front.q); { const y = V().copy(UP).addScaledVector(F, 0.38).normalize(), x = X.clone().negate(), z = V().crossVectors(x, y); basis(x, y, z, front.q); } front.p.copy(loc(0.42, 0, 0.30));
    const B = this.bag, take = (u: number) => { if (u < 0.20) { B.p.copy(worn.p); B.q.copy(worn.q); } else if (u < 0.42) mix(worn, side, seg(0.20, 0.42, u), B); else if (u < 0.60) { const q = seg(0.40, 0.60, u); mix(side, front, q, B); B.p.addScaledVector(F, 0.10 * Math.sin(q * Math.PI)); } else if (u < 0.70) { B.p.copy(front.p); B.q.copy(front.q); } else { const q = seg(0.70, 0.94, u); mix(front, this.lying, q, B); B.p.addScaledVector(UP, 0.16 * Math.sin(q * Math.PI)); } };
    const bagHands = (u: number) => { // tirantes, costado, asas laterales
      const s = loc(0.20, -0.15, 0.98), r = loc(0.20, 0.17, 0.98), hl = this.P(BAG.w + 0.02, 0.27, 0.05), hr = this.P(-BAG.w - 0.02, 0.27, 0.05), top = this.P(0, BAG.h + 0.03, 0.03), a = seg(0.36, 0.52, u), b = seg(0.16, 0.30, u); L.lerpVectors(s, loc(0.34, -0.02, 0.60), b).lerp(hl, a); R.lerpVectors(r, top, b).lerp(hr, a); grip = Math.min(seg(0, 0.10, u), 1 - seg(0.95, 1, u)); };
    if (c?.n === 'quita') { take(t); bagHands(t); turn = e * 0.55 * seg(0.68, 0.9, t) + 0.35 * seg(0.15, 0.3, t) * (1 - seg(0.45, 0.6, t)); bow = 0.30 * seg(0.7, 0.92, t) - 0.18 * (1 - seg(0.45, 0.62, t)); this.gazeAt(loc, t); }
    else if (c?.n === 'alza') { const u = 1 - t; take(u); bagHands(u); turn = e * 0.55 * seg(0.68, 0.9, u) + 0.35 * seg(0.15, 0.3, u) * (1 - seg(0.45, 0.6, u)); bow = 0.30 * seg(0.7, 0.92, u) - 0.18 * (1 - seg(0.45, 0.62, u)); this.gazeAt(loc, u); }
    else if (this.off) { B.p.copy(this.lying.p); B.q.copy(this.lying.q); } else { B.p.copy(worn.p); B.q.copy(worn.q); }
    const overBag = () => { turn = e * 0.62; bow = 0.26; this.focus.copy(this.P(0, 0.26, 0.05)); };
    if (c?.n === 'esquis' || c?.n === 'cuelga') { const u = c.n === 'esquis' ? t : 1 - t, v = seg(0.15, 0.85, u), g = this.skiPose(v, worn); grip = Math.min(seg(0, 0.14, u), 1 - seg(0.9, 1, u)); L.copy(V(-0.10, 0.03, -0.30).applyQuaternion(g.q).add(g.p)); R.copy(V(0.10, 0.03, 0.25).applyQuaternion(g.q).add(g.p)); turn = 0.35 * v; bow = 0.22 * v; this.focus.copy(loc(1.5, 0.30, 0.55)).lerp(loc(1.1, 0.55, 0.1), v); }
    if (c?.n === 'abre' || c?.n === 'cierra') { const u = c.n === 'abre' ? t : 1 - t; overBag(); zip = seg(0.10, 0.64, u); lid = seg(0.68, 0.96, u); grip = Math.min(seg(0, 0.10, t), 1 - seg(0.92, 1, t)); zipAt(zip, L); this.P(L.x, L.y, L.z + 0.03, L); const edge = this.lidEdge(lid); if (e < 0) { R.copy(L).lerp(edge, seg(0.62, 0.72, u)); L.copy(this.P(BAG.w, 0.35, 0.10)); } else { L.lerp(edge, seg(0.62, 0.72, u)); R.copy(this.P(-BAG.w, 0.35, 0.10)); } }
    this.lidA = lid; this.zip = zip;
    // ---- material: del hueco a la mano, de la mano al paciente
    const hold = pose(); { const q = this.hand ?? c?.kit; hold.p.copy(loc(0.50, e * 0.10, 0.50)); hold.q.setFromAxisAngle(UP, -k.h); if (q === 'ferula') hold.q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.5, 0, Math.PI / 2, 'YXZ'))); if (q === 'manta') hold.q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.9, 0, 0))); if (q === 'vendaje') hold.q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3, 0, 0.5))); }
    const two = (k2: Kit, q: Pose) => { const w2 = k2 === 'ferula' ? V(0, 0.15, 0) : V(k2 === 'collarin' ? 0.10 : k2 === 'manta' ? 0.07 : 0.035, 0, 0), a = w2.clone().applyQuaternion(q.q), s = Math.sign(a.dot(X)) || 1; R.copy(q.p).addScaledVector(a, s); L.copy(q.p).addScaledVector(a, -s); };
    for (const q of KITS) this.fitted(q, 0); this.bits.half.rotation.set(Math.PI, 0, Math.PI); for (const s of this.bits.straps) s.visible = false; if (this.bits.wrap) this.bits.wrap.visible = false; if (this.bits.drape) this.bits.drape.mesh.visible = false; this.item.manta.visible = this.item.vendaje.visible = true;
    for (const q of KITS) { const o = this.slot(q, pose()); this.item[q].position.copy(o.p); this.item[q].quaternion.copy(o.q); }
    if (c?.n === 'coge' || c?.n === 'guarda') { const q = c.kit!, u = c.n === 'coge' ? t : 1 - t, s = this.slot(q, pose()), v = seg(0.45, 1, u), o = mix(s, hold, v, pose()); o.p.addScaledVector(UP, 0.10 * Math.sin(v * Math.PI)); const fade = seg(0.3, 0.9, u); turn = e * 0.62 * (1 - fade); bow = 0.28 * (1 - fade) + 0.08; this.focus.copy(this.P(0, 0.26, 0.05)).lerp(o.p, fade * 0.8); two(q, o); if (u < 0.45) { const a = seg(0, 0.40, u); const rest = loc(0.44, e * 0.25, 0.55); (e < 0 ? R : R).lerpVectors(rest, s.p, a); L.lerpVectors(loc(0.44, -0.2, 0.5), this.P(0.10, 0.02, 0.10), a); } grip = Math.min(1, seg(0, 0.12, u)); this.item[q].position.copy(o.p); this.item[q].quaternion.copy(o.q); this.fitted(q, v); }
    else if (this.hand) { const q = this.hand, o = pose(), u = this.task === 'pone' ? held : 0; mix(hold, hold, 0, o); this.item[q].scale.setScalar(1); grip = 1; this.focus.copy(hold.p).lerp(pt.p, 0.45); bow = 0.10; if (u > 0) this.apply(q, zone, u, hold, pt, o, L, R, X, F); else two(q, o); if (u > 0) { this.focus.copy(hold.p).lerp(pt.p, seg(0, 0.3, u)); bow = lerp(0.10, zone === 'cuerpo' ? 0.30 : 0.42, seg(0, 0.3, u)); } this.item[q].position.copy(o.p); this.item[q].quaternion.copy(o.q); }
    else if (this.task === 'valora') { // pulso en el cuello, hombros, abdomen y pierna: las manos recorren el cuerpo
      const b = k.who.fig.bones, org = k.who.fig.root.position, at = (n: 'head' | 'chest' | 'uarmR' | 'pelvis' | 'shinR' | 'footR' | 'handR', y: number) => b[n].position.clone().multiplyScalar(k.who.size).add(org).addScaledVector(UP, y), T = [[at('chest', 0.17), at('uarmR', 0.10)], [at('pelvis', 0.22).addScaledVector(X, e * 0.2), at('pelvis', 0.19)], [at('shinR', 0.12), at('footR', 0.13)]], u = held * 2.999, i = Math.floor(u), f = seg(0.45, 1, u - i), n = T[Math.min(2, i + 1)], m = T[i]; const p0 = m[0].clone().lerp(n[0], f), p1 = m[1].clone().lerp(n[1], f); if (p0.clone().sub(p1).dot(X) > 0) { R.copy(p0); L.copy(p1); } else { L.copy(p0); R.copy(p1); } for (const q of [L, R]) q.y += 0.012 * Math.sin(held * 60); grip = seg(0, 0.10, held); bow = 0.34; this.focus.copy(p0).lerp(p1, 0.5); }
    else if (!c && this.off && this.open) { overBag(); const o = this.hover; if (o) { const s = this.slot(o, pose()); this.item[o].position.copy(s.p).addScaledVector(UP, 0.035 + 0.006 * Math.sin(performance.now() * 0.005)); R.copy(s.p).addScaledVector(UP, 0.12).addScaledVector(X, 0.05); L.copy(this.P(e < 0 ? -0.02 : 0.02, 0.0, 0.14)); } else { const s = this.lidEdge(1); (e < 0 ? L : R).copy(s).addScaledVector(UP, 0.02); (e < 0 ? R : L).copy(this.P(0, 0, 0.14)); } grip = 1; }
    else if (!c && this.off) overBag();
    if (c?.n === 'arrodilla') bow = 0.1 * t; if (c?.n === 'levanta') { grip = 0; }
    // ---- a la figura: el blanco es la palma y el rig mueve la muñeca
    const d = (o: THREE.Vector3, r: number) => { const s = loc(0.05, r * 0.2, 0.95).sub(o).normalize(); return o.addScaledVector(s, 0.085).addScaledVector(UP, 0.02); }; d(L, -1); d(R, 1); const g = 1 - Math.exp(-dt * 16); this.hands[0].lerp(L, this.fresh ? 1 : g); this.hands[1].lerp(R, this.fresh ? 1 : g); this.fresh = false; this.grip = damp(this.grip, grip, 10, dt); this.turn = damp(this.turn, turn, 6, dt); this.bow = damp(this.bow, bow, 6, dt); w.hands = this.hands; w.hold = this.grip; w.turn = this.turn; w.bow = this.bow; w.act = c?.n === 'levanta' && t > 0.15 ? 'stand' : c?.n === 'arrodilla' && t === 0 ? 'stand' : 'kneel';
    w.look = clamp(wrapAngle(Math.atan2(this.focus.x - K.x, -(this.focus.z - K.z)) - k.h), -1.1, 1.1);
  }
  /** hasta tenerla delante mira al paciente, no a su propio hombro */ private gazeAt(loc: (f: number, r: number, u: number) => THREE.Vector3, u: number) { this.focus.copy(loc(1.3, 0, 0.35)).lerp(this.P(0, 0.27, 0.06), seg(0.44, 0.62, u)); }
  private fresh = true; private hands: [THREE.Vector3, THREE.Vector3] = [V(), V()]; /** objeto señalado */ hover: Kit | null = null;
  private lidEdge(k: number) { const a = -1.95 * k, y = -BAG.h + 0.01, z = 0.03; return this.P(0, BAG.h + y * Math.cos(a) - z * Math.sin(a), BAG.body + y * Math.sin(a) + z * Math.cos(a)); }
  /** esquís: de la espalda a la nieve, a la derecha de quien se arrodilla */
  private skiPose(v: number, worn: Pose) { const k = this.kneel!, F = this.fwd(k.h), X = V(-F.z, 0, F.x), e = -this.packSide(), a = pose(), b = pose(), x = k.x + X.x * e * 0.55 - F.x * 0.55, z = k.z + X.z * e * 0.55 - F.z * 0.55, n = this.w.normal(x, z, V(), 0.7), d = F.clone().addScaledVector(n, -F.dot(n)).normalize(); basis(V().crossVectors(d, n), n, d.clone().negate(), b.q); b.p.set(x, this.w.height(x, z) + 0.015, z); a.q.copy(worn.q).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), Math.PI / 2)); a.p.set(0, 0.17, 0.17).applyQuaternion(worn.q).add(worn.p); const o = mix(a, b, v, pose()); o.p.addScaledVector(X, e * 0.35 * Math.sin(v * Math.PI)).addScaledVector(UP, 0.12 * Math.sin(v * Math.PI)); return o; }
  /** Colocación mantenida: cada objeto, con su gesto. */
  private apply(q: Kit, zone: Zone, u: number, hold: Pose, pt: Pose, o: Pose, L: THREE.Vector3, R: THREE.Vector3, X: THREE.Vector3, F: THREE.Vector3) {
    const go = seg(0, 0.34, u), fast = clamp01((u - 0.40) / 0.58); mix(hold, pt, go, o); const axis = V(0, 1, 0).applyQuaternion(pt.q), out = F.clone().negate();
    if (q === 'ferula') { // se despliega, entra por debajo desde fuera y se abrochan las tres cintas
      this.bits.half.rotation.x = Math.PI * (1 - seg(0.02, 0.24, u)); const s = Math.sin(go * Math.PI); o.p.addScaledVector(out, 0.20 * s).addScaledVector(UP, 0.06 * s); const a = axis.clone().multiplyScalar(0.16); R.copy(o.p).addScaledVector(a, Math.sign(a.dot(X)) || 1); L.copy(o.p).addScaledVector(a, -(Math.sign(a.dot(X)) || 1));
      if (!this.bits.straps.length) for (const y of [-0.20, -0.03, 0.14]) { const m = new THREE.Mesh(splintStrap(), this.mat); m.position.y = y; m.userData.y = y; m.scale.setScalar(y < 0 ? 0.95 : 1.02); this.item.ferula.add(m); this.bits.straps.push(m); } this.bits.straps.forEach((s2, i) => { const f = clamp01(fast * 3 - i), n = ((s2 as THREE.Mesh).geometry.getIndex()!.count / 24) | 0; s2.visible = f > 0; (s2 as THREE.Mesh).geometry.setDrawRange(0, Math.ceil(f * 24) * n); if (f > 0 && f < 1) { const a2 = 1.4 + f * 3.7, h = V(Math.sin(a2) * 0.13, s2.userData.y, Math.cos(a2) * 0.13).applyQuaternion(pt.q).add(pt.p); R.copy(h); L.copy(pt.p).addScaledVector(axis, s2.userData.y).addScaledVector(out, 0.13); } });
      if (u > 0.4 && Math.floor(fast * 3) !== this.beat) { this.beat = Math.floor(fast * 3); this.sound.prop('velcro', 0.8); } if (u < 0.1) this.beat = -1;
    } else if (q === 'collarin') { // por encima y desde el lado, se encaja y se cierra
      const s = Math.sin(go * Math.PI), open = 1 - seg(0.40, 0.62, u); o.p.addScaledVector(UP, 0.16 * s + 0.05 * open * go); this.item.collarin.scale.set(1 + 0.10 * open * go, 1, 1 + 0.06 * open * go); const x = V(1, 0, 0).applyQuaternion(pt.q), e = Math.sign(x.dot(X)) || 1; R.copy(o.p).addScaledVector(x, 0.11 * e); L.copy(o.p).addScaledVector(x, -0.11 * e); if (fast > 0.5) { const a = (fast - 0.5) * 2; R.addScaledVector(UP, -0.03 * Math.sin(a * 9)); } if (u > 0.62 && this.beat !== 9) { this.beat = 9; this.sound.prop('velcro', 0.8); } if (u < 0.5) this.beat = -1;
    } else if (q === 'vendaje') { // el rollo da vueltas al miembro y deja la venda puesta
      const b = this.bits.wrap ??= (() => { const m = new THREE.Mesh(this.bandage(this.kneel!.who.fig, zone), this.mat); this.scene.add(m); return m; })(), n = b.geometry.userData.n as number, f = clamp01((u - 0.26) / 0.70), i = Math.floor(f * n); b.visible = f > 0; b.position.copy(pt.p); b.quaternion.copy(pt.q); b.geometry.setDrawRange(0, i * 6); const a = f * 5 * Math.PI * 2, len = zone === 'brazo' ? 0.17 : 0.21, r = (zone === 'brazo' ? 0.056 : 0.095) + 0.036; const at = V(Math.cos(a) * r, len / 2 - f * (len - 0.064) - 0.032, Math.sin(a) * r).applyQuaternion(pt.q).add(pt.p); const g = seg(0, 0.26, u); o.p.lerpVectors(hold.p, at, g); o.q.slerpQuaternions(hold.q, pt.q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(UP, -a * 2.5)), g); this.item.vendaje.scale.setScalar(lerp(1, 0.55, f)); R.copy(o.p).addScaledVector(UP, 0.03); L.copy(pt.p).addScaledVector(axis, (Math.sign(axis.dot(X)) || 1) * -0.16).addScaledVector(UP, 0.07); if (Math.floor(f * 5) !== this.beat) { this.beat = Math.floor(f * 5); this.sound.prop('tela', 0.5); }
    } else { // se apoya doblada sobre la cadera, se abre hacia los pies y el pecho y luego a los lados
      const D = this.bits.drape ??= new Drape(this.mat), f = clamp01((u - 0.30) / 0.68), who = this.kneel!.who; if (f > 0) { if (!D.mesh.parent) { this.scene.add(D.mesh); D.fit(who, this.w); } D.set(f, 0); D.mesh.visible = true; D.at(who); this.item.manta.visible = false; const e1 = D.corner(f, this.kneel!.side, -1), e2 = D.corner(f, this.kneel!.side, 1); if (e1.clone().sub(e2).dot(X) > 0) { R.copy(e1); L.copy(e2); } else { L.copy(e1); R.copy(e2); } const reach = this.walk.pos; for (const h of [L, R]) { const dx = h.x - reach.x, dz = h.z - reach.z, q2 = Math.hypot(dx, dz); if (q2 > 0.78) { h.x = reach.x + dx / q2 * 0.78; h.z = reach.z + dz / q2 * 0.78; } } if (Math.floor(f * 4) !== this.beat) { this.beat = Math.floor(f * 4); this.sound.prop('tela', 0.7); } } else { const x = X.clone().multiplyScalar(0.09); R.copy(o.p).add(x); L.copy(o.p).sub(x); }
    }
  }
  private beat = -1;
  /** Coloca las mallas después de animar la figura. */
  draw(dt: number, seen = true) {
    const c = this.clip, on = this.shown; this.root.visible = seen && !!on; if (on) { if (!this.kneel) { this.bag.p.copy(this.lying.p); this.bag.q.copy(this.lying.q); this.lidA = this.zip = this.open ? 1 : 0; } this.root.position.copy(this.bag.p); this.root.quaternion.copy(this.bag.q); this.lid.rotation.x = -1.95 * this.lidA; zipAt(this.zip, this.pull.position); this.pull.position.z += 0.004; this.pull.rotation.z = Math.atan2(this.pull.position.y - 0.27, this.pull.position.x); this.pull.visible = true; }
    const inside = on && (this.lidA > 0.01); if (on && !this.kneel) for (const q of KITS) { const o = this.slot(q, pose()); this.item[q].position.copy(o.p); this.item[q].quaternion.copy(o.q); this.fitted(q, 0); this.bits.half.rotation.x = Math.PI; }
    for (const q of KITS) this.item[q].visible = seen && (q === this.hand ? !(q === 'manta' && !!this.bits.drape?.mesh.visible) : c?.kit === q ? true : !!inside && !this.taken.has(q) && this.stock);
    this.ski.visible = !!this.skiOff; if (this.ski.visible) { const k = this.kneel; if (k && (c?.n === 'esquis' || c?.n === 'cuelga')) { const o = this.skiPose(seg(0.15, 0.85, c.n === 'esquis' ? c.t : 1 - c.t), this.a); this.ski.position.copy(o.p); this.ski.quaternion.copy(o.q); } else if (k && this.skis) { const o = this.skiPose(1, this.a); this.ski.position.copy(o.p); this.ski.quaternion.copy(o.q); } }
    if (!this.hand && this.bits.drape) { this.bits.drape.mesh.removeFromParent(); this.bits.drape.mesh.geometry.dispose(); this.bits.drape = null; } if (!this.hand && (this.bits.wrap || this.bits.straps.length)) this.dropWrap();
    for (const q of this.worn) if (q.drape && !q.who.wrap /* en camilla la mueve la ropa de cama */) { const p = q.who, on = p.on && p.fig.root.visible && !p.tilt /* en camilla la sujeta la funda */; if (on && !q.drape.ready && p.act === 'lie' && p.still > 0.8) q.drape.fit(p, this.w); q.drape.mesh.visible = on && q.drape.ready; if (on && q.drape.ready) { q.drape.set(1, 0); q.drape.at(p); } }
  }
  /** la manta que ya lleva y lo que abulta debajo */
  coverOf(p: Person) { return this.worn.find((q) => q.who === p && q.drape)?.drape ?? null; } gear(p: Person) { return this.worn.filter((q) => q.who === p && !q.drape).map((q) => q.node); }
  /** quedan existencias en la mochila */ stock = true;
  /** mallas que hacen sombra de cerca */ casters(): THREE.Object3D[] { const o: THREE.Object3D[] = []; if (this.root.visible) o.push(this.root); if (this.ski.visible) o.push(this.ski); for (const q of KITS) if (this.item[q].visible && (q === this.hand || this.clip?.kit === q)) o.push(this.item[q]); for (const q of this.worn) if (q.drape && q.drape.mesh.visible) o.push(q.drape.mesh); return o; }
  /** Ojos de quien atiende: entra y sale de la vista exterior sin saltos. Devuelve el peso 0..1. */
  camera(dt: number, cam: THREE.PerspectiveCamera) {
    const want = this.kneel && this.first && this.clip?.n !== 'levanta' && !(this.clip?.n === 'arrodilla' && this.clip.t < 0.25) ? 1 : 0; this.blend = clamp01(this.blend + (want ? dt / 0.9 : -dt / 0.6)); this.fig.faceless(this.blend > 0.55); if (this.blend <= 0) { this.cold = true; if (cam.near !== NEAR) { cam.near = NEAR; cam.updateProjectionMatrix(); } return 0; }
    const b = this.fig.bones.head, e = V(0, 0.125, -0.13).applyQuaternion(b.quaternion).add(b.position).add(this.fig.root.position); if (this.cold) { this.eye.copy(e); this.look.copy(this.focus); this.cold = false; } const g = 1 - Math.exp(-dt * 9), l = 1 - Math.exp(-dt * 5); if (this.kneel) { const o = this.kneel.who.fig; for (const [n, r] of [['chest', 0.46], ['head', 0.34], ['pelvis', 0.44], ['farmL', 0.36], ['farmR', 0.36], ['uarmL', 0.38], ['uarmR', 0.38]] as const) { const c = V().copy(o.bones[n].position).multiplyScalar(this.kneel.who.size).add(o.root.position), q = e.clone().sub(c), l = q.length(); if (l < r) e.add(q.addScaledVector(UP, 0.15).normalize().multiplyScalar(r - l)); } } // no se mete en el cuerpo del paciente
    this.eye.lerp(e, g); this.look.lerp(this.focus, l);
    const d = this.look.clone().sub(this.eye), y = Math.atan2(d.x, -d.z) + this.yaw, p = clamp(Math.atan2(-d.y, Math.hypot(d.x, d.z)) + this.tilt, -0.6, 1.25), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-p, -y, 0, 'YXZ')), k = ease(this.blend); this.from.p.copy(cam.position); this.from.q.copy(cam.quaternion); const f0 = cam.fov, f1 = cam.aspect < 1 ? 84 : 66;
    cam.position.lerpVectors(this.from.p, this.eye, k); cam.quaternion.slerpQuaternions(this.from.q, q, k); this.fov = lerp(f0, f1, k); const near = k > 0.5 ? 0.06 : NEAR; if (Math.abs(cam.fov - this.fov) > 0.02 || cam.near !== near) { cam.near = near; cam.fov = this.fov; cam.updateProjectionMatrix(); } cam.updateMatrixWorld(); return k;
  }
  private cold = true;

  // ---------------------------------------------------------------- guardado
  /** Los gestos de un par de segundos se guardan en el estado del que partían. */
  save(ref: (p: Person) => string | null): Saved | undefined {
    const c = this.clip, k = this.kneel, kn = k && c?.n !== 'arrodilla' && c?.n !== 'levanta' ? { side: k.side, x: k.x, z: k.z, h: k.h } : null; if (!this.off && !kn && !this.worn.length) return undefined;
    return { off: this.off, x: this.at.x, z: this.at.z, a: this.at.a, open: this.open, hand: this.hand, taken: [...this.taken], kneel: kn, skis: this.skis, worn: this.worn.flatMap((q) => { const w = ref(q.who); return w ? [{ who: w, kit: q.kit, zone: q.zone }] : []; }) };
  }
  restore(s: Saved | undefined, who: (r: string) => Person | null, patient: Person, m: Mission | null) {
    this.reset(); if (!s) return; this.off = s.off; this.open = s.open; this.skis = s.skis; this.taken = new Set(s.taken); this.hand = s.hand; if (s.off) this.settle(s.x, s.z, s.a); this.mission = m;
    for (const q of s.worn) { const p = who(q.who); if (p) this.wear1(p, q.kit, q.zone); }
    if (s.kneel) { this.kneel = { who: patient, ...s.kneel }; this.walk.pos.x = s.kneel.x; this.walk.pos.z = s.kneel.z; this.walk.heading = s.kneel.h; this.slide = 0; this.fresh = true; }
  }
}
