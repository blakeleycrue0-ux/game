/** Física del esquí. Sin dependencias de render: se puede simular en tests. */
import type { Feel } from '../game/career';
import { length, travel, type Lie } from './mocap';
import { clamp, clamp01, damp, lerp, smoothstep, wrapAngle } from '../core/math';
import type { Barrier, Nets } from '../world/nets';
import type { Rail, Rails } from '../world/rails';

export interface Ground {
  height(x: number, z: number): number;
  normal(x: number, z: number, out: { x: number; y: number; z: number; set(x: number, y: number, z: number): any; normalize(): any }, r?: number): any;
  groomAt(x: number, z: number): number;
  iceAt?(x: number, z: number): number;
}
export interface Obstacle { x: number; y: number; z: number; r: number; h: number; /** radio de ramas bajas: frena sin derribar */ brush?: number; /** sin indicar, un árbol */ kind?: Kind }
export type Kind = 'arbol' | 'roca' | 'poste' | 'colchoneta';
export interface Controls { steer: number; brake: number; tuck: number; jump: boolean }

/** `rail`: deslizando sobre una pieza del snowpark. `down`: quieto en la nieve hasta que decide levantarse */
export type Mode = 'ski' | 'air' | 'rail' | 'fall' | 'down' | 'getup';
export const fallen = (m: Mode) => m === 'fall' || m === 'down' || m === 'getup';

const G = 9.81;
export const HZ = 120;

export class Vec {
  constructor(public x = 0, public y = 0, public z = 0) {}
  set(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; return this; }
  dot(o: { x: number; y: number; z: number }) { return this.x * o.x + this.y * o.y + this.z * o.z; }
  len() { return Math.sqrt(this.dot(this)); }
  scale(s: number) { this.x *= s; this.y *= s; this.z *= s; return this; }
  add(o: { x: number; y: number; z: number }, s = 1) { this.x += o.x * s; this.y += o.y * s; this.z += o.z * s; return this; }
  normalize() { const l = this.len() || 1; return this.scale(1 / l); }
}

export class SkierPhysics {
  pos = new Vec(); vel = new Vec();
  /** rumbo de los esquís: 0 = pendiente abajo (-Z), positivo = derecha */
  heading = 0;
  normal = new Vec(0, 1, 0);
  mode: Mode = 'ski';
  modeT = 0;
  /** señales para animación, sonido y partículas */
  steer = 0; brake = 0; tuck = 0;
  yawRate = 0; latAcc = 0; slip = 0; skid = 0; groom = 1; ice = 0; airT = 0; impact = 0; crouch = 0; push = 0; brush = 0;
  /** lado de la frenada: hacia dónde se cruzan los esquís */
  stopSide = 1;
  landed = 0; crashed = 0;
  /** peso aparente en g: sube en compresiones y curvas, baja al coronar */
  load = 1;
  /** canto metido −1..1: va por detrás del mando, y es lo que de verdad agarra */
  edge = 0;
  /** desequilibrio tras un empujón 0..1 y hacia qué lado */ wobble = 0; wobbleSide = 1; wobbleT = 0;
  private vy0 = 0;
  /** carga remolcada 0..1: frena peor y gira más despacio */
  tow = 0;
  /** colisión con construcciones: devuelve la velocidad del golpe */
  walls: ((p: Vec, v: Vec) => number) | null = null;
  /** redes de seguridad */ nets: Nets | null = null; private held: { b: Barrier; side: number } | null = null; /** cuánto cede la red */ netDepth = 0;
  /** snowpark: piezas, pieza en curso, sentido, recorrido y equilibrio −1..1 (+ a la derecha) */ rails: Rails | null = null; on: Rail | null = null; private dir = 1; private along = 0; lean = 0; private leanV = 0; get leanSpeed() { return this.leanV; } /** esquís cruzados sobre la pieza: 0 rectos */ slide: -1 | 0 | 1 = 0; /** metros deslizados en la última pieza y cómo acabó */ rode = { m: 0, ok: false }; private slipped = false; private free = 0;
  /** último golpe contra algo fijo, con su tipo */ struck: { kind: Kind | 'red' | 'muro' | 'barandilla'; hard: number } | null = null;
  private jumpHeld = 0; /** carácter de los esquís elegidos */ feel: Feel = {};
  private grid: Map<number, Obstacle[]> = new Map();
  private n = new Vec(0, 1, 0);

  constructor(private g: Ground, obstacles: Obstacle[], share?: SkierPhysics) {
    if (share) { this.grid = share.grid; this.nets = share.nets; this.rails = share.rails; }
    for (const o of obstacles)
      for (let i = Math.floor((o.x - (o.brush ?? o.r) - 1) / 8); i <= Math.floor((o.x + (o.brush ?? o.r) + 1) / 8); i++)
        for (let j = Math.floor((o.z - (o.brush ?? o.r) - 1) / 8); j <= Math.floor((o.z + (o.brush ?? o.r) + 1) / 8); j++) {
          const k = i * 65536 + j;
          (this.grid.get(k) ?? this.grid.set(k, []).get(k)!).push(o);
        }
  }

  /** cómo ha caído */ lie: Lie = 'esquis'; side = 1; /** esquís soltados (izquierdo, derecho) y bastones */ lost: [boolean, boolean] = [false, false]; lostPoles = false;
  /** acaba de soltar material: lo recoge quien lleve los objetos */ released = false; /** fuerza de la caída, m/s */ hard = 0; /** dados, sustituibles en las pruebas */ dice: () => number = Math.random;
  /** nadie le suelta los esquís (camilla enganchada) */ tight = false; /** espera en el suelo antes de levantarse solo; Infinity = hay que pedirlo */ rest = 1.2; private from: [number, number] = [0, 0];
  /** duración de la maniobra de levantarse y punto en que va */ get riseT() { return length(this.lie); } get rise() { return this.mode === 'getup' ? clamp01(this.modeT / this.riseT) : 0; }
  get speed() { return this.vel.len(); }
  /** rumbo real de la marcha */
  get course() { return Math.atan2(this.vel.x, -this.vel.z); }

  /** acaba de caerse y nadie lo ha atendido todavía */
  fresh = false;
  reset(x: number, z: number, heading = 0) {
    this.fresh = this.slipped = false; this.on = null; this.slide = 0; this.lean = 0;
    this.pos.set(x, this.g.height(x, z), z);
    this.vel.set(0, 0, 0);
    this.heading = heading;
    this.mode = 'ski'; this.lost = [false, false]; this.lostPoles = this.released = false; this.lie = 'esquis';
    this.modeT = this.steer = this.brake = this.tuck = this.yawRate = this.latAcc = this.slip = this.skid = this.edge = this.vy0 = 0; this.load = 1;
    this.airT = this.impact = this.crouch = this.push = this.jumpHeld = this.wobble = this.netDepth = 0; this.held = null;
    this.g.normal(x, z, this.normal);
  }

  step(dt: number, c: Controls) {
    this.modeT += dt;
    this.landed = 0; this.crashed = 0;
    this.impact = damp(this.impact, 0, 5, dt);
    const active = (this.mode === 'ski' || this.mode === 'rail') || this.mode === 'air';
    let st = active ? c.steer : 0;
    if (this.wobble > 0 && this.mode !== 'rail') { this.wobbleT += dt; this.wobble = Math.max(0, this.wobble - dt / 1.4); st = clamp(st * (1 - 0.6 * this.wobble) + Math.cos(this.wobbleT * 7) * 0.6 * this.wobble * this.wobbleSide, -1, 1); }
    // el cuerpo tiene masa: cuanto más rápido, más cuesta cargar el canto; soltarlo es algo más ágil
    const quick = 1 - smoothstep(5, 24, this.vel.len());
    this.steer = damp(this.steer, st, Math.abs(st) > Math.abs(this.steer) && st * this.steer >= 0 ? lerp(3.9, 5.6, quick) : lerp(5.4, 7.6, quick), dt);
    this.edge = damp(this.edge, this.steer, lerp(4.6, 7.5, quick), dt);
    this.brake = damp(this.brake, active ? c.brake : 0, c.brake > this.brake ? lerp(4.2, 6, quick) : 7, dt);
    this.tuck = damp(this.tuck, active ? c.tuck * (1 - c.brake) : 0, 4, dt);
    this.groom = damp(this.groom, this.g.groomAt(this.pos.x, this.pos.z), 10, dt);
    this.ice = damp(this.ice, this.g.iceAt?.(this.pos.x, this.pos.z) ?? 0, 8, dt);
    if (this.mode === 'rail') this.grind(dt, c);
    else if (this.mode === 'air') this.air(dt, c);
    else this.ground(dt, c);
    // lo que notan las piernas: aceleración vertical más la de la curva
    const ay = clamp((this.vel.y - this.vy0) / dt, -12, 28); this.vy0 = this.vel.y;
    this.load = damp(this.load, this.mode === 'air' ? 0 : clamp(Math.hypot(1 + ay / G, this.latAcc / G), 0.1, 2.6), 9, dt);
    this.net();
    this.collide(); this.squeeze(dt, c);
    if (this.rails) this.metal(dt);
  }

  private ground(dt: number, c: Controls) {
    const { pos, vel, n } = this;
    this.g.normal(pos.x, pos.z, n);
    this.normal.set(damp(this.normal.x, n.x, 14, dt), damp(this.normal.y, n.y, 14, dt), damp(this.normal.z, n.z, 14, dt)).normalize();
    // gravedad tangencial
    vel.x += G * n.y * n.x * dt;
    vel.z += G * n.y * n.z * dt;
    vel.y += (-G + G * n.y * n.y) * dt;

    const v = vel.len();
    const { turn = 1, hold: bite = 1, powder: wide = 1, tow: drag0 = 1 } = this.feel, powder = (1 - this.groom) / wide, tow = this.tow * drag0;
    const fall = this.mode !== 'ski';

    // ---- dirección
    let ux = Math.sin(this.heading), uz = -Math.cos(this.heading);
    if (!fall) {
      const as = Math.abs(this.steer);
      const grip = lerp(11.5, 8.4, powder) * (1 - 0.28 * this.ice);
      const low = 1.75 * (0.35 + 0.65 * as);
      const carve = (grip * (0.45 + 0.62 * as)) / Math.max(v, 0.5);
      let w = Math.min(low, carve) * Math.sign(this.steer) * smoothstep(0, 0.35, as);
      // apurar el giro cruza el esquí más de lo que el canto agarra: derrapa y frena
      w *= 1 + 0.85 * smoothstep(0.72, 1, as) + 0.55 * this.brake;
      w *= 1 - 0.45 * this.tuck;
      w *= (1 - 0.18 * tow) * turn;
      // un esquiador no gira sobre sí mismo: el esquí se cruza hasta cierto punto y no más…
      const tilt = Math.hypot(n.x, n.z), downhill = tilt > 0.04 ? Math.atan2(n.x, -n.z) : 0;
      const over = v > 1 ? wrapAngle(this.heading - this.course) * Math.sign(this.steer) : 0;
      w *= 1 - smoothstep(0.3, 0.75, over);
      // …y al pasar de la media ladera la pendiente lo para, nunca queda mirando cuesta arriba
      w *= 1 - smoothstep(1.35, 1.95, wrapAngle(this.heading - downhill) * Math.sign(this.steer));
      // autoalineación suave: el esquí quiere ir hacia donde va el cuerpo
      const course = this.course;
      const slip = v > 1 ? wrapAngle(this.heading - course) : 0;
      const align = -slip * lerp(0.4, 3.4, clamp01(1 - as * 1.1)) * smoothstep(1, 5, v);
      const seek = as < 0.08 && v > 1.5 ? wrapAngle(downhill - this.heading) * tilt * 0.32 : 0;
      this.yawRate = damp(this.yawRate, w + align + seek, lerp(11, 6.5, smoothstep(3, 20, v)), dt);
      this.heading = wrapAngle(this.heading + this.yawRate * dt);
      ux = Math.sin(this.heading); uz = -Math.cos(this.heading);
    }
    // eje del esquí apoyado en la pendiente
    const f = new Vec(ux, 0, uz);
    f.add(n, -f.dot(n)).normalize();
    const s = new Vec(f.y * n.z - f.z * n.y, f.z * n.x - f.x * n.z, f.x * n.y - f.y * n.x);

    let vf = vel.dot(f), vs = vel.dot(s);
    this.slip = v > 0.8 ? Math.atan2(vs, Math.max(Math.abs(vf), 0.01)) : 0;
    const before = Math.hypot(vf, vs);
    if (!fall) {
      // ---- agarre lateral del canto (limitado): define carving frente a derrape
      const hold = bite * lerp(15.5, 10.0, powder) * (1 - 0.42 * this.ice) * (1 - 0.35 * this.brake) 
        * (0.80 + 0.32 * Math.abs(this.edge)) * clamp(0.45 + 0.55 * this.load, 0.45, 1.25); // primero derrapa, luego muerde; sin peso no agarra
      const dv = Math.min(Math.abs(vs), hold * dt + Math.abs(vs) * 2.2 * dt);
      const vs2 = vs - Math.sign(vs) * dv;
      // un giro limpio conserva casi toda la velocidad; uno derrapado la gasta en nieve
      const clean = 1 - smoothstep(0.10, 0.42, Math.abs(this.slip));
      const kept = Math.hypot(vf, vs2);
      if (vf > 0.5) vf *= 1 + ((before - kept) / Math.max(kept, 0.1)) * 0.93 * clean;
      this.latAcc = damp(this.latAcc, (Math.sign(vs) * -dv) / dt, 9, dt);
      vs = vs2;
      this.skid = damp(this.skid, clamp01(smoothstep(0.07, 0.6, Math.abs(this.slip)) * smoothstep(2, 9, v) + this.brake * smoothstep(1.5, 6, v)), 12, dt);
    }

    // ---- rozamientos
    let dec = 0;
    if (fall) dec = lerp(5.4, 6.4, powder);
    else {
      dec += lerp(0.36, 0.85, powder) + powder * 0.035 * v;
      dec += this.brake * lerp(7.1, 6.3, powder) * (1 - 0.38 * this.ice) * lerp(0.62, 1, smoothstep(3, 14, v)) * (1 - 0.22 * tow);
      dec += Math.abs(Math.sin(this.slip)) * lerp(3.4, 3.8, powder);
      dec += Math.abs(this.steer) * 0.30 + Math.max(0, this.load - 1) * lerp(0.45, 0.9, powder); // la nieve se hunde bajo la carga
    }
    const drag = lerp(0.0049, 0.0027, this.tuck) * v * v;
    let sp = Math.hypot(vf, vs);
    const k = Math.max(0, sp - (dec + drag) * dt) / Math.max(sp, 1e-6);
    vf *= k; vs *= k; sp *= k;

    // ---- remar con los bastones en llano
    this.push = 0;
    if (!fall && c.tuck > 0.3 && c.brake < 0.1 && v < 6.2) {
      const down = -f.y; // >0 si apunta cuesta abajo
      if (down < 0.17) {
        this.push = 1 - smoothstep(4.6, 6.2, v);
        vf += 2.7 * this.push * smoothstep(0.3, 1, c.tuck) * dt;
      }
    }
    // cruzado a la pendiente y parado: el canto aguanta
    if (!fall && sp < 0.35 && (this.brake > 0.3 || Math.abs(f.y) < 0.06) && !this.push) { vf *= 0.86; vs *= 0.8; }
    if (vf < -1.2 && !fall) vf = damp(vf, -1.2, 4, dt);

    const vn0 = vel.dot(n);
    vel.set(f.x * vf + s.x * vs, f.y * vf + s.y * vs, f.z * vf + s.z * vs).add(n, Math.max(0, vn0));

    // ---- salto: cargar piernas y soltar
    if (!fall) {
      if (c.jump) this.jumpHeld = Math.min(0.55, this.jumpHeld + dt);
      else if (this.jumpHeld > 0) {
        const pop = lerp(2.5, 4.3, this.jumpHeld / 0.55);
        this.jumpHeld = 0;
        vel.add(n, pop * 0.55); vel.y += pop * 0.5;
        pos.add(vel, dt); pos.y += 0.02;
        return this.takeoff();
      }
      this.crouch = damp(this.crouch, this.jumpHeld > 0 ? 1 : 0, 14, dt);
    }

    pos.x += vel.x * dt; pos.y += vel.y * dt; pos.z += vel.z * dt;
    const gy = this.g.height(pos.x, pos.z), gap = pos.y - gy;
    if (gap <= 0.0) {
      pos.y = gy;
      this.g.normal(pos.x, pos.z, n);
      const vn = vel.dot(n);
      if (vn < 0) {
        const keep = vel.len();
        vel.add(n, -vn);
        if (vn > -2.4) vel.scale(keep / Math.max(vel.len(), 1e-3)); // rodar por el relieve no frena
        this.impact = Math.max(this.impact, clamp01((-vn - 0.5) / 5));
      }
    } else if (!fall) {
      // las piernas absorben hasta cierto punto; pasado un cambio de rasante, se vuela
      // (aceleración vertical que exigiría seguir el suelo, medida sobre la trayectoria)
      if (v > 5.5) {
        const e = 0.1, h0 = this.g.height(pos.x, pos.z), back = this.g.height(pos.x - vel.x * e, pos.z - vel.z * e);
        const acc = (this.g.height(pos.x + vel.x * e, pos.z + vel.z * e) - 2 * h0 + back) / (e * e);
        if (acc < -15) {
          vel.y = (h0 - back) / e;
          pos.y = gy + 0.02;
          return this.takeoff();
        }
      }
      pos.y = gy + Math.max(0, gap - 0.05) * 0.4;
      const vn = vel.dot(n);
      vel.add(n, -vn);
    } else pos.y = gy;

    if (this.mode === 'fall' && ((v < 0.7 && this.modeT > 0.9) || this.modeT > 4.5)) { this.mode = 'down'; this.modeT = 0; vel.scale(0.2); }
    else if (this.mode === 'down') {
      vel.scale(1 - Math.min(1, 6 * dt));
      // con los esquís puestos los cruza a la pendiente: si no, al apoyarse se irían cuesta abajo
      if (this.lie === 'esquis' && Math.hypot(n.x, n.z) > 0.04) { const d = Math.atan2(n.x, -n.z), to = d + this.side * 1.45, off = wrapAngle(to - this.heading); this.heading = wrapAngle(this.heading + clamp(off * 3, -1.5, 1.5) * dt); }
      if (this.modeT > this.rest) this.stand();
    } else if (this.mode === 'getup') {
      vel.scale(0);
      if (this.lie !== 'esquis') { const [x, z] = travel(this.lie, this.modeT / this.riseT), s = Math.sin(this.heading), k = -Math.cos(this.heading), dx = x - this.from[0], dz = z - this.from[1]; this.from = [x, z]; pos.x += -k * dx - s * dz; pos.z += s * dx - k * dz; pos.y = this.g.height(pos.x, pos.z); }
      if (this.modeT > this.riseT) { this.mode = 'ski'; this.modeT = 0; }
    }
  }

  private takeoff() {
    this.mode = 'air'; this.modeT = 0; this.airT = 0; this.crouch = 0; this.push = 0;
  }

  /** Engancharse a una pieza, o chocar con ella si se llega por debajo de la superficie. */
  private metal(dt: number) {
    const { pos, vel, mode } = this; if (mode === 'rail' || mode === 'down' || mode === 'getup') return; this.free = Math.max(0, this.free - dt);
    const q = this.rails!.at(pos.x, pos.z, 0.62, 0.45); if (!q) return; const r = q.rail.r, v = vel.x * q.dx + vel.z * q.dz, cross = vel.x * -q.dz + vel.z * q.dx, dir = v >= 0 ? 1 : -1, dy = pos.y - q.y, go = Math.abs(v);
    // de pie sobre la pieza: a su altura, encima del eje y más o menos en su dirección
    if (mode !== 'fall' && !this.free && !this.tow && !this.slipped && Math.abs(q.lat) < r + 0.16 && dy > -0.20 && dy < (mode === 'air' ? 0.07 : 0.20) && go > 2 && Math.abs(cross) < go * 0.6 && vel.y < q.slope * v + 1.6) {
      this.on = q.rail; this.dir = dir; this.along = clamp(q.s, 0.02, q.rail.len - 0.02); this.mode = 'rail'; this.modeT = 0; this.airT = this.crouch = this.push = 0; const flat = q.rail.p.kind === 'cajon';
      this.slide = flat && Math.abs(this.steer) < 0.45 ? 0 : this.steer > 0.1 ? 1 : this.steer < -0.1 ? -1 : this.stopSide < 0 ? -1 : 1; const hit = Math.max(0, q.slope * v - vel.y); this.impact = Math.max(this.impact, clamp01(0.15 + hit / 7)); this.rode = { m: 0, ok: false };
      this.lean = clamp(((q.lat * dir) / Math.max(r, 0.14)) * 0.16, -0.5, 0.5); this.leanV = clamp((cross * dir) / Math.max(go, 1) * 1.6 + this.steer * 0.25, -0.8, 0.8); const k = Math.hypot(1, q.slope), u = ((go + vel.y * q.slope * dir) / k) * 0.985; /* solo sigue la velocidad que va a lo largo */ vel.set(q.dx * dir * u / k, q.slope * dir * u / k, q.dz * dir * u / k); return;
    }
    // el hierro no se atraviesa
    const R = r + 0.24; if (Math.abs(q.lat) >= R || dy > -0.20 || q.s < -0.25 || q.s > q.rail.len + 0.25 || pos.y + 1.2 < q.y) return;
    const end = (dir > 0 ? q.s < 0.3 : q.s > q.rail.len - 0.3) && go > Math.abs(cross), sg = q.lat < 0 ? -1 : 1, hard = end ? go : Math.max(0, -cross * sg); if (hard > 0.8) this.struck = { kind: 'barandilla', hard };
    if (end) { const back = dir > 0 ? -0.27 - q.s : q.s - q.rail.len - 0.27; pos.x += q.dx * back * (dir > 0 ? 1 : -1); pos.z += q.dz * back * (dir > 0 ? 1 : -1); vel.x -= v * 1.1 * q.dx; vel.z -= v * 1.1 * q.dz; }
    else { const o = R - Math.abs(q.lat); pos.x += -q.dz * sg * o; pos.z += q.dx * sg * o; if (cross * sg < 0) { vel.x -= cross * 1.15 * -q.dz; vel.z -= cross * 1.15 * q.dx; } }
    if (mode !== 'air') pos.y = this.g.height(pos.x, pos.z); this.impact = Math.max(this.impact, clamp01(hard / 7)); if (hard > 3.6) { vel.scale(0.5); this.crash(hard * 1.3); } else if (hard > 1.2) this.sway(hard / 3.6, -q.dz * sg, q.dx * sg);
  }
  /** Deslizar: gravedad y poco roce a lo largo de la pieza; el equilibrio se escapa solo y se corrige con el giro. */
  private grind(dt: number, c: Controls) {
    const r = this.on!, { pos, vel } = this, P = r.pts, D = this.dir; let i = 1; while (i < P.length - 1 && P[i].s < this.along) i++;
    const a = P[i - 1], b = P[i], L = b.s - a.s, dx = (b.x - a.x) / L, dz = (b.z - a.z) / L, sl = (b.y - a.y) / L, k = Math.hypot(1, sl); let v = vel.len();
    v += (-G * sl * D / k - (r.p.kind === 'cajon' ? 0.05 : 0.075) * G / k - 0.0045 * v * v) * dt; if (v < 0.8) { this.slip0(c.steer || this.lean || 1); return; }
    // cajón ancho: casi se sostiene solo; barandilla: se escapa; tubo: más
    const wild = r.p.kind === 'cajon' ? 1.1 : r.p.kind === 'tubo' ? 3.2 + 0.8 / r.p.w * 0.3 : 4.6;
    this.leanV += (wild * this.lean + this.steer * 8.5 + Math.sin(this.modeT * 5.3 + r.len) * 0.28 * wild / 4) * dt; this.leanV *= Math.exp(-0.9 * dt); this.lean += this.leanV * dt; if (Math.abs(this.lean) > 1) { this.slip0(this.lean); return; }
    const s0 = this.along; this.along += (v * D * dt) / k; this.rode.m += Math.abs(this.along - s0); this.wobble = Math.max(0, Math.abs(this.lean) - 0.25); this.wobbleSide = this.lean < 0 ? -1 : 1; this.skid = damp(this.skid, 0, 10, dt); this.latAcc = damp(this.latAcc, 0, 6, dt); this.yawRate = 0;
    this.heading = Math.atan2(dx * D, -dz * D); this.normal.set(damp(this.normal.x, -dx * sl / k, 16, dt), damp(this.normal.y, 1 / k, 16, dt), damp(this.normal.z, -dz * sl / k, 16, dt)).normalize(); vel.set(dx * D * v / k, sl * D * v / k, dz * D * v / k);
    const t = clamp01((this.along - a.s) / L); pos.set(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t);
    if (c.jump) this.jumpHeld = Math.min(0.55, this.jumpHeld + dt); else if (this.jumpHeld > 0) { vel.y += lerp(2.4, 3.9, this.jumpHeld / 0.55); this.jumpHeld = 0; this.off(true); return; } this.crouch = damp(this.crouch, 0.35 + (this.jumpHeld > 0 ? 0.5 : 0), 10, dt);
    if (this.along <= 0 || this.along >= r.len) this.off(true);
  }
  private off(ok: boolean) { this.on = null; this.rode.ok = ok; this.slide = 0; this.wobble *= 0.5; this.free = 0.35; this.lean = this.leanV = 0; this.pos.y += 0.02; this.takeoff(); }
  /** Se sale por un lado: cae al suelo junto a la pieza, y con velocidad no aguanta de pie. */
  private slip0(side: number) {
    const r = this.on!, s = side < 0 ? -1 : 1, c = Math.cos(this.heading), q = Math.sin(this.heading), v = this.vel.len(); this.off(false); this.pos.x += c * s * (r.r + 0.30); this.pos.z += q * s * (r.r + 0.30); this.vel.x += c * s * 1.1; this.vel.z += q * s * 1.1; this.slipped = v > 4.5; if (!this.slipped) { this.wobble = 0.8; this.wobbleSide = s; this.wobbleT = 0; } this.free = 0.6;
  }

  private air(dt: number, _c: Controls) {
    const { pos, vel } = this;
    this.airT += dt;
    this.skid = damp(this.skid, 0, 10, dt);
    this.latAcc = damp(this.latAcc, 0, 4, dt);
    vel.y -= G * 1.10 * dt; // un punto más de gravedad: a esta escala el vuelo real parece lento
    const v = vel.len();
    vel.scale(1 - 0.0036 * v * dt);
    this.yawRate = damp(this.yawRate, this.steer * 0.95, 1.6, dt); // en el aire se gira con lo que se traía
    this.heading = wrapAngle(this.heading + this.yawRate * dt);
    pos.add(vel, dt);
    this.g.normal(pos.x, pos.z, this.n);
    this.normal.set(damp(this.normal.x, this.n.x, 2.5, dt), damp(this.normal.y, this.n.y, 2.5, dt), damp(this.normal.z, this.n.z, 2.5, dt)).normalize();
    const gy = this.g.height(pos.x, pos.z);
    if (pos.y > gy) return;
    pos.y = gy;
    const n = this.n, vn = vel.dot(n);
    vel.add(n, -vn);
    this.landed = -vn;
    this.impact = clamp01(-vn / 7);
    const off = Math.abs(wrapAngle(this.heading - this.course));
    this.mode = 'ski'; this.modeT = 0; const slipped = this.slipped; this.slipped = false;
    if (slipped || -vn > 11.5 || (off > 1.15 && vel.len() > 7 && this.airT > 0.35)) this.crash();
    else { vel.scale(1 - 0.028 * Math.max(0, -vn - 2)); this.load = 1 + Math.min(1.8, -vn * 0.28); this.edge *= 0.3; this.steer *= 0.5; } // las piernas se llevan el golpe antes de volver a mandar
  }

  /** Empieza a levantarse. Antes hay que haber dejado de resbalar y llevar un momento en el suelo. */
  recover() { if (this.mode !== 'down' || this.modeT < 0.9) return false; this.stand(); return true; }
  /** estado de la caída, para la partida guardada */
  saveFall() { return { m: this.mode, t: this.modeT, lie: this.lie, lost: [...this.lost] as [boolean, boolean], lp: this.lostPoles, side: this.side }; }
  restoreFall(s: ReturnType<SkierPhysics['saveFall']> | undefined) { if (!s || !['fall', 'down', 'getup'].includes(s.m)) { if (s) this.lostPoles = s.lp; return; } this.mode = s.m === 'fall' ? 'down' : s.m; this.modeT = s.t; this.lie = s.lie; this.lost = [s.lost[0], s.lost[1]]; this.lostPoles = s.lp; this.side = s.side; if (this.lie !== 'esquis') this.from = travel(this.lie, this.rise); }
  /** con ayuda se empieza sentado, de cara a quien tira */ sitUp() { if (this.mode === 'down' && this.lie !== 'esquis' && this.lie !== 'sentado') { if (this.lie === 'prono') this.heading = wrapAngle(this.heading + Math.PI); this.lie = 'sentado'; this.modeT = Math.min(this.modeT, 0.1); } }
  private stand() { this.mode = 'getup'; this.modeT = 0; this.vel.set(0, 0, 0); this.freeSpot(); if (this.lie !== 'esquis') this.from = travel(this.lie, 0); }

  /** Cae. `hard`: velocidad del golpe; las fijaciones saltan según la fuerza, nunca siempre. */
  crash(hard = this.speed) {
    if (fallen(this.mode)) return;
    const e = this.hard = Math.max(hard, this.speed * 0.9), r = this.dice(), one = this.tight ? 0 : 0.92 * smoothstep(7, 14.5, e), two = this.tight ? 0 : 0.85 * smoothstep(11.5, 21, e), L = this.dice() < 0.5;
    if (r < two) this.lost = [true, true]; else if (r < one) this.lost = [L, !L]; this.lostPoles = !this.tight && this.dice() < 0.8 * smoothstep(8, 17, e); this.released = this.lost[0] || this.lost[1] || this.lostPoles;
    this.side = this.wobble > 0.1 ? -this.wobbleSide : this.dice() < 0.5 ? -1 : 1;
    if (this.lost[0] && this.lost[1]) { const k = this.dice(), back = Math.abs(wrapAngle(this.heading - this.course)) > 1.9 && this.speed > 1; this.lie = back || k > 0.80 ? 'supino' : k < 0.42 ? 'prono' : k < 0.66 ? 'lado' : 'sentado'; } else this.lie = 'esquis';
    this.mode = 'fall'; this.fresh = true; this.modeT = 0; this.wobble = 0; this.crashed = Math.max(1, this.speed);
    this.jumpHeld = 0; this.crouch = 0; this.push = 0;
  }

  /** Empujón de otra persona: cambia la velocidad y, según de dónde venga, desequilibra o tira. De lado se aguanta menos que de frente. */
  bump(dx: number, dz: number): 'roza' | 'pierde' | 'cae' {
    const fx = Math.sin(this.heading), fz = -Math.cos(this.heading), along = dx * fx + dz * fz, side = dx * -fz + dz * fx; this.vel.x += dx; this.vel.z += dz;
    if (fallen(this.mode)) return 'cae';
    const k = (Math.abs(side) * 1.25 + Math.abs(along) * 0.85) * (1 + 0.6 * this.wobble) * (this.mode === 'air' ? 1.5 : 1); this.impact = Math.max(this.impact, clamp01(k / 5));
    if (k > 3.1) { this.crash(Math.max(this.speed * 0.8, k * 1.5)); return 'cae'; } if (k < 0.8) return 'roza';
    this.wobble = clamp01(Math.max(this.wobble, k / 3.1)); this.wobbleSide = side < 0 ? -1 : 1; this.wobbleT = 0; return 'pierde';
  }

  near(x: number, z: number) { return this.grid.get(Math.floor(x / 8) * 65536 + Math.floor(z / 8)); }

  /** Pierde el equilibrio sin caer, hacia el lado del golpe. */
  private sway(k: number, x: number, z: number) { this.wobble = clamp01(Math.max(this.wobble, k)); this.wobbleSide = x * Math.cos(this.heading) + z * Math.sin(this.heading) < 0 ? -1 : 1; this.wobbleT = 0; }
  /** La red cede como un muelle muy amortiguado: frena, devuelve un poco y nunca se atraviesa. */
  private net() {
    const { pos, vel } = this, R = 0.3, dt = 1 / HZ; this.netDepth = 0; if (!this.nets) return; const near = this.nets.near(pos.x, pos.z); if (!near) { this.held = null; return; }
    const on = (b: Barrier, m: number) => { const t = ((pos.x - b.ax) * (b.bx - b.ax) + (pos.z - b.az) * (b.bz - b.az)) / b.len; return t >= -m && t <= b.len + m; }, off = (b: Barrier, x = pos.x, z = pos.z) => (x - b.ax) * b.nx + (z - b.az) * b.nz;
    if (this.held && !on(this.held.b, 0)) { const h = this.held, n = near.find((b) => on(b, 0.05) && Math.abs(off(b)) < 2 && b.nx * h.b.nx + b.nz * h.b.nz > 0.5); if (n) h.b = n; else if (!on(h.b, 0.4)) this.held = null; }
    if (!this.held) for (const b of near) {
      if (!on(b, 0)) continue; const d = off(b), was = off(b, pos.x - vel.x * dt * 1.5, pos.z - vel.z * dt * 1.5), side = was >= 0 ? 1 : -1, vn = (vel.x * b.nx + vel.z * b.nz) * side; if (d * side >= R || d * side < -0.6 || vn >= 0) continue;
      this.held = { b, side }; const hard = -vn; if (hard > 0.8) this.struck = { kind: 'red', hard }; this.impact = Math.max(this.impact, clamp01(hard / 10));
      if (hard > 5.5) this.crash(hard * 0.9); else if (hard > 1.8) this.sway(hard / 5.5, b.nx * side, b.nz * side); break;
    }
    const h = this.held; if (!h) return; const nx = h.b.nx * h.side, nz = h.b.nz * h.side, d = off(h.b) * h.side; if (d >= R) { this.held = null; return; }
    const deep = R - d; let vn = vel.x * nx + vel.z * nz; const old = vn; vn += (30 * deep - (vn < 0 ? 3.4 : 9) * vn) * dt; if (deep > 1.35) { pos.x += nx * (deep - 1.35); pos.z += nz * (deep - 1.35); vn = Math.max(vn, 0); } vel.x += (vn - old) * nx; vel.z += (vn - old) * nz;
    const tx = -nz, tz = nx, vt = vel.x * tx + vel.z * tz, k = vt * Math.min(1, 1.3 * dt); vel.x -= tx * k; vel.z -= tz * k; // los esquís se enganchan en la malla
    this.netDepth = Math.min(deep, 1.35); if (this.mode !== 'air') pos.y = this.g.height(pos.x, pos.z); this.nets.press(this, pos.x + nx * (deep - R), pos.z + nz * (deep - R), -nx, -nz, this.netDepth + (this.mode === 'fall' || this.mode === 'down' ? 0.45 : 0.12));
  }

  private collide() {
    const { pos, vel } = this;
    this.brush = 0;
    if (this.walls) {
      const hit = this.walls(pos, vel);
      if (hit > 0) { if (this.mode !== 'air') pos.y = this.g.height(pos.x, pos.z); if (hit > 1) this.struck = { kind: 'muro', hard: hit }; if (hit > 4.2) { vel.scale(0.45); this.crash(hit * 1.25); } }
    }
    const list = this.near(pos.x, pos.z);
    if (!list) return;
    for (const o of list) {
      const dx = pos.x - o.x, dz = pos.z - o.z, R = o.r + 0.27, d2 = dx * dx + dz * dz;
      if (o.brush && d2 < o.brush * o.brush && pos.y < o.y + o.h * 0.5) {
        const b = 1 - Math.sqrt(d2) / o.brush;
        this.brush = Math.max(this.brush, b);
        vel.scale(1 - Math.min(0.05, (0.5 + 1.3 * b) / HZ));
      }
      if (d2 >= R * R || pos.y > o.y + o.h) continue;
      const d = Math.sqrt(d2) || 1e-3, nx = dx / d, nz = dz / d;
      pos.x = o.x + nx * R; pos.z = o.z + nz * R;
      const gy = this.g.height(pos.x, pos.z);
      if (this.mode !== 'air' || pos.y < gy) pos.y = gy;
      const vn = vel.x * nx + vel.z * nz;
      if (vn >= 0) continue;
      // golpe medido con la velocidad real sobre la ladera, no solo con su proyección horizontal
      const hard = -vn * vel.len() / Math.max(0.1, Math.hypot(vel.x, vel.z));
      const kind = o.kind ?? 'arbol', soft = kind === 'colchoneta', e = soft ? 1.04 : kind === 'roca' ? 1.12 : 1.22; if (hard > 1) this.struck = { kind, hard };
      vel.x -= vn * e * nx; vel.z -= vn * e * nz;
      if (soft) { // la espuma se come el golpe: se para, se desequilibra y solo cae si venía fuerte
        vel.scale(0.55); this.impact = Math.max(this.impact, clamp01(hard / 9)); if (hard > 7) this.crash(hard * 0.85); else if (hard > 2) this.sway(hard / 7, nx, nz);
      } else if (hard > (kind === 'roca' ? 3.4 : 4.2)) {
        // un choque absorbe energía: el cuerpo no rebota como una bola
        vel.scale(0.45);
        this.crash(hard * 1.25);
      } else { vel.scale(0.9); this.impact = Math.max(this.impact, hard / 6); }
    }
  }

  private jam = { t: 0, left: 0, x: 0, z: 0 };
  /** Encajado entre rocas o contra un poste, queriendo avanzar: sale a pasitos de lado, por donde haya hueco y mejor cuesta abajo. */
  private squeeze(dt: number, c: Controls) {
    const j = this.jam, { pos, vel, n } = this, go = this.mode === 'ski' && c.tuck > 0.3 && c.brake < 0.1;
    if (!go) { j.t = j.left = 0; return; } const free = (x: number, z: number, m: number) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const o of this.near(x + a * 2, z + b * 2) ?? []) if (Math.hypot(x - o.x, z - o.z) < o.r + 0.27 + m) return false; return true; };
    if (j.left <= 0) {
      if (vel.len() > 0.7 || free(pos.x, pos.z, 0.25)) { j.t = 0; return; } if ((j.t += dt) < 0.8) return; j.t = 0; let best = -1e9; const sx = Math.sin(this.heading), cz = -Math.cos(this.heading);
      for (let i = 0; i < 24; i++) { const a = i * Math.PI / 12, x = Math.sin(a), z = -Math.cos(a); let m = 0; while (m < 3 && free(pos.x + x * (m + 0.3), pos.z + z * (m + 0.3), m < 0.5 ? -0.05 : 0.02)) m += 0.3; const q = m + (x * n.x + z * n.z) * 2.5 + (x * sx + z * cz) * 0.4; if (m >= 0.9 && q > best) { best = q; j.x = x; j.z = z; j.left = m; } }
      if (best < -1e8) return;
    }
    const s = Math.min(j.left, 0.75 * dt); j.left -= s; pos.x += j.x * s; pos.z += j.z * s; pos.y = this.g.height(pos.x, pos.z); vel.scale(1 - Math.min(1, 8 * dt)); this.push = 0.6;
  }

  /** Al levantarse, separarse del obstáculo para no volver a chocar. */
  private freeSpot() {
    const p = this.pos;
    for (let it = 0; it < 6; it++)
      for (const o of this.near(p.x, p.z) ?? []) {
        const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz) || 1e-3, R = o.r + 1.1;
        if (d < R) { p.x = o.x + (dx / d) * R; p.z = o.z + (dz / d) * R; }
      }
    p.y = this.g.height(p.x, p.z);
  }
}

export const clampSteer = (v: number) => clamp(v, -1, 1);
