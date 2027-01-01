/**
 * Subir al accidentado a la camilla: el jugador a la cabeza y su compañero a los pies, o él solo arrastrándolo por las axilas.
 * Lo levantan, lo acercan, lo pasan por encima de la borda, le echan la manta y abrochan las tres correas. Nada cambia de sitio de golpe.
 */
import * as THREE from 'three';
import { clamp, clamp01, damp, lerp, smoothstep, wrapAngle } from '../core/math';
import type { Sound } from '../core/audio';
import { roll, STRAPS } from '../world/bed';
import type { Walk } from '../player/walker';
import type { World } from '../world/ground';
import { type Bedding, dress } from './bedding';
import type { Medkit } from './medkit';
import type { Person } from './people';
import type { Sled } from './sled';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), seg = (a: number, b: number, t: number) => smoothstep(0, 1, clamp01((t - a) / (b - a)));
/** distancia lateral a la que se deja junto a la camilla antes de pasarlo */ const SIDE = 0.76;
type P2 = [number, number]; type Script = Generator<void, void, void>;
interface Body { pos: { x: number; y: number; z: number }; heading: number; speed: number }
export type Step = 'llega' | 'levanta' | 'lleva' | 'pasa' | 'arropa' | 'ata';
export class Lift {
  private script: Script | null = null; private dt = 0; step0: Step = 'llega'; private p!: Person; private s!: Sled; private mate: Person | null = null; private hands: [THREE.Vector3, THREE.Vector3] = [V(), V()]; /** adónde van las manos */ private want: [THREE.Vector3, THREE.Vector3] = [V(), V()]; private mh: [THREE.Vector3, THREE.Vector3] = [V(), V()];
  private grip = false; private hold = 0; private pose = { act: 'stand' as Walk['act'], low: 0, turn: 0, bow: 0 }; private roll: THREE.Mesh; private ways = new Map<Body, { k: string; p: P2[] }>();
  constructor(scene: THREE.Object3D, mat: THREE.Material, private w: World, private walk: Walk, private sound: Sound, private bedding: Bedding, private med: Medkit) { this.roll = new THREE.Mesh(roll(), mat); this.roll.visible = false; scene.add(this.roll); }
  get active() { return !!this.script; } get owns() { return this.walk.hands === this.hands; }
  /** `on`: ya está dentro de la camilla; `next`: cambia la fase */
  begin(p: Person, s: Sled, mate: Person | null, on: () => void, next: (s: Step) => void) { this.p = p; this.s = s; this.mate = mate; this.ways.clear(); this.script = this.run(on, (k) => { this.step0 = k; next(k); }); }
  /** se interrumpe: lo que llevaban en brazos queda en la nieve */
  cancel() { if (!this.script) return; this.script = null; this.grip = false; this.pose = { act: 'stand', low: 0, turn: 0, bow: 0 }; this.roll.visible = false; if (this.mate) { this.mate.hands = null; this.mate.low = 0; this.mate.act = 'stand'; } const p = this.p; if (!this.s.loaded) { p.tilt = null; p.wrap = null; p.pos.y = this.w.height(p.pos.x, p.pos.z); } }
  step(dt: number) { this.dt = dt; if (this.script?.next().done) { this.script = null; this.grip = false; } const w = this.walk; w.vel.set(0, 0, 0); }
  /** postura y manos del jugador, antes de animar la figura */
  drive(dt: number) { const w = this.walk, o = this.pose; if (!this.script) { if (!this.owns) return false; this.hold = Math.max(0, this.hold - dt / 0.45); w.hold = smoothstep(0, 1, this.hold); w.turn = w.bow = 0; if (this.hold < 0.02) w.hands = null; return false; } this.hold = clamp01(this.hold + (this.grip ? dt : -dt) / 0.45);
    for (const i of [0, 1]) { const a = this.hands[i], b = this.want[i], d = a.distanceTo(b); if (this.hold < 0.06 || d > 2.5) a.copy(b); else if (d > 1e-4) a.lerp(b, Math.min(1, 2.8 * dt / d)); } // las manos van de un sitio a otro, no aparecen
    w.hands = this.hands; w.hold = smoothstep(0, 1, this.hold); w.act = o.act; w.low += clamp(damp(w.low, o.low, 7, dt) - w.low, -1.9 * dt, 2.4 * dt); w.turn = damp(w.turn, o.turn, 7, dt); w.bow = damp(w.bow, o.bow, 7, dt); return true; }

  // ---- ejes
  /** de la camilla al mundo: derecha, hacia la popa */ private bed(lat: number, z: number): P2 { const s = this.s, S = Math.sin(s.heading), C = Math.cos(s.heading); return [s.pos.x + C * lat - S * z, s.pos.z + S * lat + C * z]; }
  /** del paciente al mundo, con su inclinación */ private at(x: number, y: number, z: number, o = V()) { const p = this.p; o.set(x, y, z).applyAxisAngle(UP, -p.heading); if (p.tilt) o.applyQuaternion(p.tilt); return o.add(p.pos); }
  private slope(x: number, z: number) { return new THREE.Quaternion().setFromUnitVectors(UP, this.w.normal(x, z, V(), 0.8)); }
  // ---- andar rodeando la camilla y a la persona
  private blocked(a: P2, b: P2) {
    const s = this.s, p = this.p, box = [{ o: this.bed(0, -0.45), h: s.heading, x: 0.62, z: 1.80 }, ...(s.loaded ? [] : [{ o: [p.pos.x, p.pos.z] as P2, h: p.heading, x: 0.52, z: 1.12 }])];
    for (let i = 1; i < 16; i++) { const t = i / 16, x = lerp(a[0], b[0], t), z = lerp(a[1], b[1], t); if (Math.hypot(x - b[0], z - b[1]) < 0.45 || Math.hypot(x - a[0], z - a[1]) < 0.3) continue; for (const q of box) { const dx = x - q.o[0], dz = z - q.o[1], S = Math.sin(q.h), C = Math.cos(q.h); if (Math.abs(dx * C + dz * S) < q.x && Math.abs(-dx * S + dz * C) < q.z) return true; } } return false;
  }
  private route(a: P2, b: P2): P2[] {
    if (!this.blocked(a, b)) return [b]; const c: P2[] = [], p = this.p, S = Math.sin(p.heading), C = Math.cos(p.heading); for (const x of [-0.75, 0.75]) { for (const z of [-2.4, 1.52]) c.push(this.bed(x, z)); if (!this.s.loaded) for (const z of [-1.3, 1.3]) c.push([p.pos.x + C * x * 0.9 - S * z, p.pos.z + S * x * 0.9 + C * z]); }
    const d = (m: P2, n: P2) => Math.hypot(m[0] - n[0], m[1] - n[1]); let best = 1e9, out: P2[] = [b]; for (const m of c) { if (this.blocked(a, m)) continue; if (!this.blocked(m, b) && d(a, m) + d(m, b) < best) { best = d(a, m) + d(m, b); out = [m, b]; } for (const n of c) if (n !== m && !this.blocked(m, n) && !this.blocked(n, b)) { const L = d(a, m) + d(m, n) + d(n, b); if (L < best) { best = L; out = [m, n, b]; } } } return out;
  }
  private go(q: Body, x: number, z: number, h: number, v = 1.35) {
    const k = `${x.toFixed(1)},${z.toFixed(1)}`; let w = this.ways.get(q); if (!w || w.k !== k) this.ways.set(q, (w = { k, p: this.route([q.pos.x, q.pos.z], [x, z]) })); if (w.p.length === 1) w.p[0] = [x, z]; const t = w.p[0], dx = t[0] - q.pos.x, dz = t[1] - q.pos.z, d = Math.hypot(dx, dz), last = w.p.length === 1, dt = this.dt; if (!last && d < 0.28) { w.p.shift(); return false; }
    if (d > 0.22) { const off = wrapAngle(Math.atan2(dx, -dz) - q.heading); q.heading = wrapAngle(q.heading + clamp(off * 6, -4, 4) * dt); const want = v * clamp(Math.cos(off), 0, 1) * (last ? Math.min(1, 0.3 + d * 1.2) : 1); q.speed += clamp(want - q.speed, -4 * dt, 3 * dt); const s = Math.min(d, q.speed * dt); q.pos.x += dx / d * s; q.pos.z += dz / d * s; }
    else { const s = Math.min(d, 0.5 * dt), a = wrapAngle(h - q.heading); if (d > 1e-5) { q.pos.x += dx / d * s; q.pos.z += dz / d * s; } q.heading = wrapAngle(q.heading + clamp(a * 6, -3.4, 3.4) * dt); q.speed = Math.max(0, q.speed - 4 * dt); }
    this.ground(q); return last && d < 0.02 && Math.abs(wrapAngle(h - q.heading)) < 0.06;
  }
  private ground(q: Body) { q.pos.y = damp(q.pos.y, this.w.height(q.pos.x, q.pos.z), 20, this.dt); }
  /** se desplaza con la carga, sin dejar de mirarla */
  private shift(q: Body, x: number, z: number, h: number) { const dx = x - q.pos.x, dz = z - q.pos.z, d = Math.hypot(dx, dz), s = Math.min(d, 1.5 * this.dt); if (d > 1e-5) { q.pos.x += dx / d * s; q.pos.z += dz / d * s; } q.heading = wrapAngle(q.heading + clamp(wrapAngle(h - q.heading) * 6, -3, 3) * this.dt); q.speed = 0; this.ground(q); }

  private *run(on: () => void, next: (s: Step) => void): Script {
    const { p, s, mate: m, walk: w, pose: o } = this, W = this.w, h = s.heading; s.root.updateMatrixWorld(); p.act = 'lie'; if (m) m.act = 'stand';
    const S0 = Math.sin(h), C0 = Math.cos(h), rx = p.pos.x - s.pos.x, rz = p.pos.z - s.pos.z, l0 = rx * C0 + rz * S0, z0 = -rx * S0 + rz * C0, e = l0 >= 0 ? 1 : -1, had = !!this.med.coverOf(p); if (had) p.cover('trineo', 1, 0, 0);
    /** sitios: cabeza (popa) y pies */ const head = (k: number): P2 => { const q = this.at(0, 0, k); return [q.x, q.z]; };
    next('llega'); const HX = m ? 1.15 : 1.02; let t = 0; for (;;) { const a = head(HX), b = head(-1.36); let ok = this.go(w, a[0], a[1], p.heading); if (m && !this.go(m, b[0], b[1], wrapAngle(p.heading + Math.PI))) ok = false; t += this.dt; if (ok || t > 14) break; yield; }
    // ---- agacharse, agarrar y levantar
    next('levanta'); const from = p.pos.clone(), hd = p.heading, q0 = this.slope(from.x, from.z), q = new THREE.Quaternion(), ax = V(), T1 = 1.5; from.y = p.pos.y; const pitch = (k: number, sl: THREE.Quaternion) => { ax.set(Math.cos(p.heading), 0, Math.sin(p.heading)); p.tilt = q.setFromAxisAngle(ax, -0.52 * k).multiply(sl); };
    let over = 0; const mine = () => { for (const i of [0, 1]) this.at((i ? 1 : -1) === e ? e * 0.21 : lerp(-e * 0.21, e * 0.02, over), m ? 0.10 : 0.13, m ? 0.60 : 0.50, this.want[i]); }, theirs = () => { if (!m) return; for (const i of [0, 1]) this.at(i ? -0.14 : 0.14, 0.12, -0.80, this.mh[i]); m.hands = this.mh; };
    const stand = (duo: number) => { const a = head(HX - (m ? 0 : 0.10 * duo)); this.shift(w, a[0], a[1], p.heading); };
    this.sound.prop('nieve', 0.7); mine(); this.grip = true; o.low = 0.95; theirs(); t = 0;
    while (t < T1) { t += this.dt; const k = seg(0.55, T1, t); if (had) p.wrap!.tuck = seg(0.2, 0.9, t); if (m) { p.pos.y = from.y + 0.48 * k; p.tilt = q.copy(q0); } else { pitch(k, q0); p.pos.y = from.y + 0.42 * k; } o.low = lerp(0.95, m ? 0.72 : 0.48, k); if (m) m.low = lerp(0.9, 0.5, k) * Math.min(1, t / 0.4); mine(); theirs(); stand(k); yield; }
    // ---- hasta quedar en paralelo a la camilla
    next('lleva'); const turn = wrapAngle(h - hd), dist = Math.hypot(l0 - e * SIDE, z0), T2 = Math.max(0.8, dist / 0.62, Math.abs(turn) / 0.75), near = Math.abs(l0) < 1.0; t = 0; let puff = 0;
    while (t < T2) {
      t += this.dt; const u = smoothstep(0, 1, t / T2), ul = near ? smoothstep(0, 0.55, t / T2) : u, uz = near ? smoothstep(0.3, 1, t / T2) : u, c = this.bed(lerp(l0, e * SIDE, ul), z0 * (1 - uz)), g = W.height(c[0], c[1]); p.heading = hd + turn * u; p.pos.set(c[0], g + (m ? 0.48 : 0.42) + 0.012 * Math.sin(t * 7), c[1]);
      const sl = this.slope(c[0], c[1]); if (m) p.tilt = q.copy(sl); else pitch(1, sl); mine(); theirs(); const b = head(HX - (m ? 0 : 0.10)); this.shift(w, b[0], b[1], p.heading); if (m) { const f = head(-1.36); this.shift(m, f[0], f[1], wrapAngle(p.heading + Math.PI)); } if (!m && (puff += this.dt) > 0.7) { puff = 0; this.sound.prop('nieve', 0.5); } yield;
    }
    // ---- por encima de la borda
    const into = V(0, 0.10, -0.02).applyMatrix4(s.root.matrixWorld), flat = s.root.quaternion.clone().multiply(new THREE.Quaternion().setFromAxisAngle(UP, h));
    if (!m) { // solo: lo apoya al lado, pasa a la otra mano y lo mete rodándolo en brazos
      t = 0; while (t < 1.0) { t += this.dt; const k = 1 - seg(0, 1, t); pitch(k, this.slope(p.pos.x, p.pos.z)); p.pos.y = W.height(p.pos.x, p.pos.z) + 0.42 * k; o.low = lerp(0.95, 0.48, k); mine(); yield; }
      this.grip = false; o.low = 0; t = 0; for (;;) { const a = this.bed(e * (SIDE + 0.50), -0.04); t += this.dt; if (this.go(w, a[0], a[1], wrapAngle(h - e * Math.PI / 2)) || t > 8) break; yield; }
    }
    next('pasa'); const a0 = p.pos.clone(), t0 = p.tilt!.clone(), T3 = m ? 2.4 : 3.8, lift = m ? 0 : 1.5; t = 0; const sA = V(), sB = V(), side = () => this.put(this.at(e * 0.17, 0.08, 0.24, sA), this.at(e * 0.17, 0.08, -0.34, sB)); if (!m) side();
    while (t < T3) {
      t += this.dt; if (!m && t > 0.6) this.grip = true; const up = seg(lift * 0.8, lift + 0.9, t), k = seg(lift + 0.5, T3 - 0.5, t), dn = seg(T3 - 0.8, T3, t), top = Math.max(a0.y, into.y) + 0.26; p.pos.x = lerp(a0.x, into.x, k); p.pos.z = lerp(a0.z, into.z, k); p.pos.y = lerp(lerp(a0.y, top, up), into.y, dn); p.heading = h; p.tilt = q.copy(t0).slerp(flat, k);
      if (m) { over = k; mine(); theirs(); const a = this.bed(e * lerp(SIDE, 0.66, k), lerp(1.13, 0.80, k)), f = this.bed(Math.max(0.66, SIDE * (1 - k)) * e, -1.24); this.shift(w, a[0], a[1], wrapAngle(h - e * 0.75 * k)); this.shift(m, f[0], f[1], wrapAngle(h + Math.PI - e * 0.75 * k)); o.low = lerp(0.72, 0.95, dn); m.low = lerp(0.5, 0.85, dn); }
      else { side(); const a = this.bed(e * Math.max(0.68, SIDE * (1 - k) + 0.50), -0.04); this.shift(w, a[0], a[1], wrapAngle(h - e * Math.PI / 2)); o.low = t < lift ? 0.98 * Math.min(1, t / 0.5) : lerp(0.98, 0.72, up) + 0.3 * dn; }
      yield;
    }
    on(); this.sound.prop('tela', 1); if (m) { m.hands = null; m.low = 0; } this.grip = false; o.low = 0;
    // ---- la manta, que va enrollada en la popa
    const face = wrapAngle(h - e * Math.PI / 2), R = this.roll, spot = (z: number) => this.bed(e * 0.74, z), bed = p.cover('trineo', had ? 1 : 0, 0, 1); next('arropa'); const rest = (): void => { if (!m) return; const f = this.bed(e * 1.25, -1.05); this.go(m, f[0], f[1], wrapAngle(h - e * 1.9), 0.9); };
    if (!had) {
      if (s.stock) { t = 0; for (;;) { const a = this.bed(0, 1.62); rest(); t += this.dt; if (this.go(w, a[0], a[1], h) || t > 8) break; yield; }
        const r0 = s.rollAt(V(), q).clone(), rq = q.clone(); t = 0; while (t < 0.9) { t += this.dt; o.low = 0.5 * Math.min(1, t / 0.4); for (const i of [0, 1]) this.want[i].set(i ? 0.19 : -0.19, 0.0, 0.06).applyQuaternion(rq).add(r0); this.grip = true; rest(); yield; }
        s.stock = false; s.show(); R.visible = true; R.position.copy(r0); R.quaternion.copy(rq); this.sound.prop('velcro', 0.7); let c = 0;
        t = 0; for (;;) { c = Math.min(1, c + this.dt / 0.7); o.low = 0.5 * (1 - c); const a = spot(-0.18), ok = this.go(w, a[0], a[1], face, 1.0); this.carry(R, r0, rq, c); rest(); t += this.dt; if (ok || t > 9) break; yield; } }
      else { t = 0; for (;;) { const a = spot(-0.18); rest(); t += this.dt; if (this.go(w, a[0], a[1], face) || t > 8) break; yield; } }
      // de rodillas: la apoya en la cadera y la abre hacia los pies, el pecho y los lados
      o.act = 'kneel'; const c0 = R.position.clone(), cq = R.quaternion.clone(), lap = this.at(0, 0.33, -0.20), lq = s.root.quaternion.clone().multiply(new THREE.Quaternion().setFromAxisAngle(UP, Math.PI / 2)); t = 0; this.sound.prop('nieve', 0.6);
      while (t < 1.1) { t += this.dt; const k = seg(0.35, 1.05, t); o.bow = 0.30 * k; R.position.lerpVectors(c0, lap, k); R.position.y += 0.05 * Math.sin(k * Math.PI); R.quaternion.copy(cq).slerp(lq, k); this.ends(R); rest(); yield; }
      this.grip = true;
    } else { t = 0; for (;;) { const a = spot(STRAPS[0] - 0.05); rest(); t += this.dt; if (this.go(w, a[0], a[1], face) || t > 8) break; yield; } o.act = 'kneel'; t = 0; while (t < 0.6) { t += this.dt; rest(); yield; } }
    // ---- correas: pecho, cadera y piernas
    let n = -1, wait = 0; const A = V(), B = V();
    while (!dress(bed, this.dt) || (wait += this.dt) < 0.35) {
      rest(); const D = this.bedding.of(p), k = bed.straps, i = Math.min(2, Math.floor(k)); if (bed.k > 0.08) R.visible = false; const zt = bed.k < 1 || bed.tuck < 1 ? -0.18 : clamp(STRAPS[i], -0.5, 0.2), c = spot(zt); w.pos.x = damp(w.pos.x, c[0], 4, this.dt); w.pos.z = damp(w.pos.z, c[1], 4, this.dt); w.heading = face; this.ground(w);
      if (bed.k < 1 || bed.tuck < 1) { if (n < -0.5) { n = -0.4; this.sound.prop('tela', 1); } if (D) { A.copy(D.corner(bed.k, e, 1, 1)); B.copy(D.corner(bed.k, e, -1, 1)); this.put(A, B); } o.bow = 0.25; }
      else { if (i !== n) { if (n >= 0) this.sound.prop('hebilla', 1); else next('ata'); n = i; } const a = this.bedding.tip(p, i, -1), b = this.bedding.tip(p, i, 1); if (a && b) this.put(a, b); o.bow = 0.34; }
      yield;
    }
    this.sound.prop('hebilla', 1); this.grip = false; R.visible = false; o.bow = 0; o.act = 'stand'; t = 0; while (t < 0.5) { t += this.dt; yield; }
  }
  /** la lleva recogida contra el cuerpo */
  private carry(R: THREE.Mesh, a: THREE.Vector3, q: THREE.Quaternion, k: number) { const w = this.walk, F = V(Math.sin(w.heading), 0, -Math.cos(w.heading)), b = V(w.pos.x, w.pos.y + 0.98, w.pos.z).addScaledVector(F, 0.34); k = smoothstep(0, 1, k); R.position.lerpVectors(a, b, k); R.quaternion.copy(q).slerp(new THREE.Quaternion().setFromAxisAngle(UP, -w.heading), k); this.ends(R); }
  private ends(R: THREE.Mesh) { const a = V(-0.19, 0, 0.05).applyQuaternion(R.quaternion).add(R.position), b = V(0.19, 0, 0.05).applyQuaternion(R.quaternion).add(R.position); this.put(a, b); this.grip = true; }
  /** cada punto a la mano que le queda más a mano, sin pasarse del alcance */
  private put(a: THREE.Vector3, b: THREE.Vector3) { const w = this.walk, X = V(Math.cos(w.heading), 0, Math.sin(w.heading)); const [L, R] = a.clone().sub(b).dot(X) > 0 ? [b, a] : [a, b]; for (const [i, h] of [L, R].entries()) { const dx = h.x - w.pos.x, dz = h.z - w.pos.z, d = Math.hypot(dx, dz), k = d > 0.86 ? 0.86 / d : 1; this.want[i].set(w.pos.x + dx * k, h.y, w.pos.z + dz * k); } }
  get label() { return this.step0; }
  casters() { return this.roll.visible ? [this.roll] : []; }
}
