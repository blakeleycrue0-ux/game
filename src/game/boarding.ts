/** Embarque en el helicóptero: llegar a la puerta, dejar los esquís, abrir, subir por el patín, sentarse y cerrar; y lo mismo para bajar. */
import * as THREE from 'three';
import { clamp, clamp01, damp, smoothstep, wrapAngle } from '../core/math';
import { Climb, mirror, type Key } from '../player/climb';
import type { Walk } from '../player/walker';
import type { World } from '../world/ground';
import { CREW, Person } from './people';
import type { Heli } from './heli';

const H = Math.PI / 2, SPOT = [1.44, -0.98] as const;
// Costado derecho. Medidas de la malla: patín en x 0,87 y 0,52; suelo en y 0,86; hueco entre z -1,75 y -0,75; asiento trasero en y 1,12.
const SEAT = { p: [0.47, 1.27, -0.33], f: [[0.36, 0.86, -0.80], [0.58, 0.86, -0.80]], h: [[0.35, 1.36, -0.62], [0.59, 1.36, -0.62]] } as const;
const OUTER = [[1.44, 0, -0.86], [1.44, 0, -1.10]] as const;
/** De espaldas al hueco para dejar los esquís en el portaesquís del patín. */
const RACK: Key[] = [
  { t: 0, p: [1.44, 0.96, -0.98], yaw: -H, lean: 0.03, f: OUTER, h: [null, null] },
  { t: 0.8, p: [1.44, 0.95, -0.96], yaw: -H, lean: 0.02, f: OUTER, h: [null, null] },
  { t: 1.9, p: [1.42, 0.86, -0.90], yaw: -H - 0.35, lean: 0.42, f: OUTER, h: [null, null], look: -0.3 },
  { t: 2.6, p: [1.44, 0.96, -0.98], yaw: -H, lean: 0.05, f: OUTER, h: [null, null] },
];
const IN: Key[] = [
  { t: 0, p: [1.44, 0.96, -0.98], yaw: -H, lean: 0.05, f: OUTER, h: [null, null] },
  { t: 0.7, p: [1.36, 0.94, -1.10], yaw: -H + 0.25, lean: 0.20, f: OUTER, h: [null, [0.84, 1.22, -1.55]], look: 0.25 },
  { t: 1.7, p: [1.38, 0.95, -0.98], yaw: -H - 0.12, lean: 0.12, f: OUTER, h: [null, [0.96, 1.24, -1.0]], look: -0.1 },
  { t: 2.4, p: [1.24, 0.90, -0.94], yaw: -H, lean: 0.34, f: [[1.12, 0, -0.84], [1.44, 0, -1.10]], h: [[0.82, 1.50, -0.70], [0.78, 1.52, -1.60]] },
  { t: 3.1, p: [1.16, 0.93, -0.93], yaw: -H, lean: 0.40, f: [[1.12, 0, -0.84], [0.88, 0.53, -1.04]], h: [[0.82, 1.50, -0.70], [0.78, 1.52, -1.60]] },
  { t: 3.9, p: [0.90, 1.26, -0.93], yaw: -H, lean: 0.62, f: [[1.06, 0.14, -0.84], [0.88, 0.53, -1.04]], h: [[0.80, 1.50, -0.70], [0.78, 1.52, -1.60]] },
  { t: 4.6, p: [0.72, 1.40, -0.92], yaw: -H + 0.1, lean: 0.74, f: [[0.52, 0.86, -0.80], [0.88, 0.53, -1.04]], h: [[0.76, 1.50, -0.68], [0.60, 1.78, -1.55]] },
  { t: 5.3, p: [0.52, 1.44, -0.88], yaw: -H + 0.6, lean: 0.74, f: [[0.52, 0.86, -0.80], [0.54, 0.86, -1.00]], h: [[0.36, 1.42, -0.62], [0.50, 1.80, -1.50]] },
  { t: 6.0, p: [0.47, 1.40, -0.66], yaw: -0.25, lean: 0.62, f: [[0.36, 0.86, -0.80], [0.54, 0.86, -0.98]], h: [[0.33, 1.42, -0.80], [0.60, 1.55, -1.10]] },
  { t: 6.9, p: SEAT.p, yaw: 0, lean: 0.12, f: SEAT.f, h: [SEAT.h[0], [0.70, 1.32, -0.62]] },
  { t: 8.1, p: SEAT.p, yaw: 0, lean: 0.10, f: SEAT.f, h: [SEAT.h[0], [0.70, 1.32, -0.92]] },
  { t: 8.7, p: SEAT.p, yaw: 0, lean: 0.02, f: SEAT.f, h: SEAT.h },
];
const OUT: Key[] = [
  { t: 0, p: SEAT.p, yaw: 0, lean: 0.02, f: SEAT.f, h: SEAT.h },
  { t: 0.7, p: SEAT.p, yaw: 0, lean: 0.12, f: SEAT.f, h: [SEAT.h[0], [0.70, 1.32, -0.92]], look: 0.6 },
  { t: 1.7, p: SEAT.p, yaw: 0.05, lean: 0.16, f: SEAT.f, h: [SEAT.h[0], [0.70, 1.32, -0.64]], look: 0.6 },
  { t: 2.6, p: [0.47, 1.40, -0.68], yaw: 0.25, lean: 0.66, f: [[0.36, 0.86, -0.92], [0.58, 0.86, -0.80]], h: [[0.36, 1.60, -1.20], [0.76, 1.45, -0.68]] },
  { t: 3.4, p: [0.50, 1.43, -0.88], yaw: H - 0.3, lean: 0.72, f: [[0.46, 0.86, -1.04], [0.58, 0.86, -0.80]], h: [[0.70, 1.62, -1.58], [0.78, 1.48, -0.70]] },
  { t: 4.2, p: [0.70, 1.32, -0.92], yaw: H, lean: 0.62, f: [[0.52, 0.86, -1.04], [0.88, 0.53, -0.82]], h: [[0.78, 1.52, -1.58], [0.80, 1.46, -0.70]] },
  { t: 5.0, p: [0.98, 1.13, -0.93], yaw: H, lean: 0.42, f: [[1.04, 0.42, -1.04], [0.88, 0.53, -0.82]], h: [[0.80, 1.50, -1.50], [0.82, 1.40, -0.70]] },
  { t: 5.6, p: [1.16, 0.91, -0.94], yaw: H, lean: 0.30, f: [[1.30, 0, -1.08], [0.88, 0.53, -0.82]], h: [[0.86, 1.40, -1.42], [0.86, 1.30, -0.72]] },
  { t: 6.4, p: [1.38, 0.93, -0.96], yaw: H, lean: 0.24, f: [[1.30, 0, -1.08], [1.52, 0, -0.84]], h: [null, null] },
  { t: 7.0, p: [1.46, 0.96, -0.97], yaw: H, lean: 0.05, f: [[1.44, 0, -1.10], [1.52, 0, -0.84]], h: [null, null] },
];
const L = <T>(a: T[]) => a[a.length - 1] as T, SIDE = { rack: [RACK, mirror(RACK)], in: [IN, mirror(IN)], out: [OUT, mirror(OUT)] };
const CREWS: Key[] = [
  { t: 0, p: [0.47, 1.27, -2.13], yaw: 0, lean: 0.06, f: [[0.36, 0.95, -2.62], [0.58, 0.95, -2.62]], h: [[0.20, 1.16, -2.36], [0.44, 1.42, -2.52]] },
  { t: 0, p: [-0.47, 1.27, -2.13], yaw: 0, lean: 0.04, f: [[-0.58, 0.95, -2.60], [-0.36, 0.95, -2.62]], h: [[-0.59, 1.36, -2.42], [-0.35, 1.36, -2.42]] },
];

type Phase = 'fuera' | 'anda' | 'esquis' | 'sube' | 'dentro' | 'baja' | 'recoge' | 'gira';
export class Boarding {
  phase: Phase = 'fuera'; t = 0; e = 1; /** el jugador eligió verlo desde fuera */ outside = false; private skis = false;
  readonly man = new Climb(); private crew: Person[]; private seats = [new Climb(), new Climb()];
  private v = new THREE.Vector3(); private q = new THREE.Quaternion(); private from = { p: new THREE.Vector3(), q: new THREE.Quaternion() }; private rack = { p: new THREE.Vector3(), q: new THREE.Quaternion() }; private back = { p: new THREE.Vector3(), q: new THREE.Quaternion() };
  /** cambio de cámara: arranca de donde estaba, en ejes del helicóptero */
  private cut = { k: 1, sec: 1, p: new THREE.Vector3(), q: new THREE.Quaternion(), fov: 58 };
  constructor(scene: THREE.Object3D, private w: World, private h: Heli, private walk: Walk, private chest: THREE.Object3D, private pack: THREE.Object3D, private hear: (k: 'puerta' | 'cierre' | 'paso') => void) {
    this.back.p.copy(pack.position); this.back.q.copy(pack.quaternion); this.crew = CREWS.map(() => new Person(scene, w, CREW)); this.crew.forEach((p) => (p.act = 'climb'));
  }
  get active() { return this.phase !== 'fuera'; }
  /** sentado, con la puerta cerrada: ya se puede despegar */
  get ready() { return this.phase === 'dentro' && this.h.craft.doors[this.door] < 0.02; }
  get inside() { return this.phase === 'dentro'; }
  private get door() { return this.e > 0 ? 1 : 3; }
  private keys(n: 'rack' | 'in' | 'out') { return SIDE[n][this.e > 0 ? 0 : 1]; }
  begin(e: number, skis: boolean, cam: THREE.PerspectiveCamera) { this.e = e; this.skis = skis; this.outside = false; this.out = false; this.go('anda'); this.glide(cam, 1.4); }
  leave(cam: THREE.PerspectiveCamera) { if (this.phase !== 'dentro' || !this.h.onGround) return; this.go('baja'); this.glide(cam, 1.5); }
  /** Cambia entre el asiento y la vista exterior. */
  toggle(cam: THREE.PerspectiveCamera) { if (this.phase !== 'dentro') return; this.outside = !this.outside; this.glide(cam, 1.1); }
  save() { return { e: this.e, skis: this.skis, outside: this.outside }; }
  /** Partida guardada: sentado, puerta cerrada y esquís en el portaesquís. */
  restore(s: { e: number; skis: boolean; outside: boolean }) { this.e = s.e; this.skis = s.skis; this.outside = s.outside; this.out = false; this.go('dentro'); if (s.skis) { this.lift(); this.pack.position.copy(this.rack.p); this.pack.quaternion.copy(this.rack.q); } this.cut.k = 1; }
  abort() { this.phase = 'fuera'; this.wear(); this.cut.k = 1; }
  private go(p: Phase) { this.phase = p; this.t = 0; this.once = 0; }
  private once = 0;
  private wear() { if (this.pack.parent !== this.chest) { this.chest.add(this.pack); this.pack.position.copy(this.back.p); this.pack.quaternion.copy(this.back.q); } this.moving = false; }
  private moving = false;
  /** Suelta los esquís del cuerpo sin moverlos y los deja viajar en ejes del helicóptero. */
  private lift() { if (this.moving) return; this.moving = true; this.chest.updateWorldMatrix(true, false); this.h.root.attach(this.pack); this.from.p.copy(this.pack.position); this.from.q.copy(this.pack.quaternion); this.rack.p.set(this.e * 0.89, 0.60, 0.30); this.rack.q.setFromEuler(new THREE.Euler(0, 0, 0)); }
  private ground = (x: number, z: number) => { const p = this.v.set(x, 0, z).applyMatrix4(this.h.root.matrixWorld); return this.w.height(p.x, p.z) - p.y; };
  private cue(n: number, at: number, k: 'puerta' | 'cierre' | 'paso') { if (this.once === n && this.t >= at) { this.once++; this.hear(k); } }

  /** Avanza la maniobra. Devuelve true al terminar de bajar. */
  step(dt: number): boolean {
    const w = this.walk, h = this.h; this.t += dt; const t = this.t;
    if (this.phase === 'anda') {
      h.root.updateMatrixWorld(); const p = this.v.set(SPOT[0] * this.e, 0, SPOT[1]).applyMatrix4(h.root.matrixWorld), dx = p.x - w.pos.x, dz = p.z - w.pos.z, d = Math.hypot(dx, dz), near = d < 0.03, face = near || d < 0.25 ? h.heading - H * this.e : Math.atan2(dx, -dz), off = wrapAngle(face - w.heading);
      w.act = 'stand'; w.low = damp(w.low, 0, 4, dt); w.look = 0; w.heading = wrapAngle(w.heading + clamp(off * 5, -3.0, 3.0) * dt);
      const want = near ? 0 : Math.min(1.35, 0.25 + d * 1.6) * (d < 0.25 ? 1 : clamp(Math.cos(off) * 1.4, 0, 1)); w.speed += clamp(want - w.speed, -4 * dt, 2.4 * dt); const s = Math.min(d, w.speed * dt);
      if (d > 1e-4) { w.pos.x += dx / d * s; w.pos.z += dz / d * s; } w.pos.y = damp(w.pos.y, this.w.height(w.pos.x, w.pos.z), 22, dt); w.vel.set(0, 0, 0); if (near && Math.abs(off) < 0.05) { w.speed = 0; this.go(this.out ? 'recoge' : this.skis ? 'esquis' : 'sube'); }
    } else if (this.phase === 'esquis' || this.phase === 'recoge') {
      const T = L(RACK).t, back = this.phase === 'recoge', u = back ? T - t : t; if (back && u <= 0.55) this.wear(); else if (u > 0.55) this.lift();
      if (this.moving) { const k = smoothstep(0.55, 1.9, u), o = this.pack;
        this.v.copy(this.from.p).lerp(this.rack.p, k); const a = Math.sin(Math.PI * k); this.v.y += a * 0.30; this.v.x += a * 0.10 * this.e; o.position.copy(this.v); o.quaternion.slerpQuaternions(this.from.q, this.rack.q, smoothstep(0.1, 0.9, k)); }
      if (t >= T) { if (back) { this.wear(); this.go('gira'); return false; } this.go('sube'); }
    } else if (this.phase === 'gira') {
      const off = wrapAngle(h.heading + H * this.e - w.heading); w.speed = 0; w.vel.set(0, 0, 0); w.yaw = damp(w.yaw, clamp(off * 4, -2.6, 2.6), 9, dt); w.heading = wrapAngle(w.heading + w.yaw * dt); if (Math.abs(off) < 0.12) { this.phase = 'fuera'; return true; }
    } else if (this.phase === 'sube') {
      h.doors[this.door] = t < 0.7 ? 0 : t < 6.9 ? smoothstep(0.7, 1.7, t) : 1 - smoothstep(6.9, 8.0, t); this.cue(0, 0.75, 'puerta'); this.cue(1, 3.0, 'paso'); this.cue(2, 4.5, 'paso'); this.cue(3, 8.2, 'cierre');
      if (t >= L(IN).t) this.go('dentro');
    } else if (this.phase === 'dentro') h.doors[this.door] = 0;
    else if (this.phase === 'baja') {
      h.doors[this.door] = smoothstep(0.7, 1.7, t); this.cue(0, 0.75, 'puerta'); this.cue(1, 4.1, 'paso'); this.cue(2, 5.5, 'paso');
      if (t >= L(OUT).t) { const m = this.pose()!; w.place(m.pos.x, m.pos.z, m.heading); w.low = 0; if (this.skis) { this.out = true; this.go('anda'); } else { this.phase = 'fuera'; return true; } }
    }
    return false;
  }
  private out = false;
  /** Coloca el cuerpo del jugador en el paso actual; false si va andando por su cuenta. */
  pose(): Climb | null {
    const p = this.phase, r = this.h.root, m = this.man, g = this.ground, D = this.door;
    if (p === 'esquis' || p === 'recoge') { const u = p === 'esquis' ? this.t : L(RACK).t - this.t, w = smoothstep(0.35, 0.7, u) * (1 - smoothstep(1.9, 2.2, u)); m.pose(this.keys('rack'), u, r, g, (i, o) => { this.grip(i, o); return w; }); return m; }
    if (p === 'sube') { const c = this.h.craft, i1 = this.e > 0 ? 1 : 0, t = this.t; m.pose(this.keys('in'), t, r, g, (i, o) => { if (i !== i1) return 0; o.set(this.e * (0.83 + 0.13 * c.doors[D]), 1.22, -1.55 + 0.62 * c.doors[D]); return smoothstep(0.45, 0.7, t) * (1 - smoothstep(1.6, 1.95, t)); }); return m; }
    if (p === 'baja') { m.pose(this.keys('out'), this.t, r, g); return m; }
    if (p === 'dentro') { m.pose(this.keys('in'), L(IN).t, r, null); return m; }
    return null;
  }
  private grip(i: number, o: THREE.Vector3) { const k = this.pack; if (k.parent !== this.h.root) { this.chest.updateWorldMatrix(true, false); k.getWorldPosition(o); this.h.root.worldToLocal(o); } else o.copy(k.position); if (k.parent === this.h.root) this.q.copy(k.quaternion); else { k.getWorldQuaternion(this.q); this.q.premultiply(this.h.root.quaternion.clone().invert()); } o.add(new THREE.Vector3(0, 0.03, i === (this.e > 0 ? 0 : 1) ? 0.12 : -0.42).applyQuaternion(this.q)); }

  // ---------------------------------------------------------------- cámara
  private glide(cam: THREE.PerspectiveCamera, sec: number) { const c = this.cut, r = this.h.root; r.updateMatrixWorld(); c.p.copy(cam.position); r.worldToLocal(c.p); c.q.setFromRotationMatrix(r.matrixWorld).invert().multiply(cam.quaternion); c.fov = cam.fov; c.k = 0; c.sec = sec; }
  /** Vista de la maniobra desde el costado, junto a la cola. */
  watch(cam: THREE.PerspectiveCamera, dt: number) {
    const r = this.h.root, tall = cam.aspect < 1 ? 1.35 : 1, p = this.v.set(this.e * 4.5 * tall, 1.95, 1.25 * tall).applyMatrix4(r.matrixWorld); p.y = Math.max(p.y, this.w.height(p.x, p.z) + 0.7); cam.position.copy(p); cam.up.set(0, 1, 0);
    this.look.x = damp(this.look.x, this.e * (0.55 + 0.35 * clamp01(Math.abs(this.man.hip.x) - 0.5)), 3, dt); const q = this.v.set(this.look.x, 1.18, -0.95).applyMatrix4(r.matrixWorld); cam.lookAt(q); if (Math.abs(cam.fov - 46) > 0.05) { cam.fov = 46; cam.updateProjectionMatrix(); } cam.updateMatrixWorld();
  }
  private look = { x: 0.8 };
  /** Punto de vista desde el asiento. */
  eye(o: THREE.Vector3) { return o.set(this.e * 0.47, 1.99, -0.50).applyMatrix4(this.h.root.matrixWorld); }
  /** Funde con la vista anterior; se llama después de colocar la cámara. */
  blend(cam: THREE.PerspectiveCamera, dt: number) {
    const c = this.cut; if (c.k >= 1) return; c.k = Math.min(1, c.k + dt / c.sec); const k = c.k * c.k * (3 - 2 * c.k), r = this.h.root;
    cam.position.lerp(this.v.copy(c.p).applyMatrix4(r.matrixWorld), 1 - k); cam.quaternion.slerp(this.q.setFromRotationMatrix(r.matrixWorld).multiply(c.q), 1 - k); cam.fov = c.fov + (cam.fov - c.fov) * k; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  }
  get firstPerson() { return this.phase === 'dentro' && !this.outside && this.cut.k > 0.8; }
  hop(cam: THREE.PerspectiveCamera, sec: number) { this.glide(cam, sec); }

  /** Piloto y copiloto, siempre en sus asientos. */
  people(dt: number, cam: THREE.Camera) {
    const near = this.h.pos.distanceTo(cam.position) < 55; this.clock += dt;
    this.crew.forEach((p, i) => { p.on = near; if (!near) { p.fig.root.visible = false; return; } const c = this.seats[i]; c.pose([CREWS[i], CREWS[i]], 0, this.h.root, null); p.pos.copy(c.pos); p.heading = c.heading; p.tilt = c.tilt; p.body = c.body; p.look = Math.sin(this.clock * 0.31 + i * 2.1) * 0.35 + Math.sin(this.clock * 0.83 + i) * 0.12; p.update(dt, cam); });
  }
  private clock = 0;
}
