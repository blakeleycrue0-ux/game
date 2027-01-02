/**
 * Helicóptero de rescate. Procedimiento completo de arranque y apagado, y un modelo de vuelo sencillo pero honesto:
 * para acelerar hay que inclinarse. El guiado pide aceleraciones, la actitud las sigue con inercia y es la
 * inclinación real la que mueve el aparato; nada cambia de sitio de golpe.
 */
import * as THREE from 'three';
import { clamp, damp, lerp, smoothstep, wrapAngle } from '../core/math';
import type { Spray } from '../player/snowfx';
import { PAD_H } from '../world/base';
import type { World } from '../world/ground';
import type { Craft } from '../world/smurd';
import { HeliGround } from './helifx';

export type HeliState = 'apagado' | 'preparando' | 'arrancando' | 'acelerando' | 'listo' | 'vuelo' | 'aterrizando' | 'apagando';
export const HELI_TEXT: Record<HeliState, string> = { apagado: 'Motores apagados', preparando: 'Preparando el arranque', arrancando: 'Arrancando motores', acelerando: 'Rotor acelerando', listo: 'Listo para despegar', vuelo: 'En vuelo', aterrizando: 'Aterrizando', apagando: 'Motores apagándose' };
type Phase = 'suelo' | 'despegue' | 'crucero' | 'estacionario' | 'descenso' | 'contacto';

const G0 = 9.81, HOME_YAW = -Math.PI / 2;
/** apoyos de los patines, en ejes del aparato (derecha, atrás) */
const FEET = [[1.06, -2.0], [-1.06, -2.0], [1.06, 1.35], [-1.06, 1.35], [1.06, -0.3], [-1.06, -0.3]];

export class Heli {
  readonly pos = new THREE.Vector3(); readonly vel = new THREE.Vector3();
  heading = HOME_YAW; state: HeliState = 'apagado'; phase: Phase = 'suelo';
  /** 0..1: vueltas de los motores y del rotor */
  engine = 0; rpm = 0; load = 0;
  nose = 0; bank = 0;
  private nv = 0; private bv = 0; private yv = 0; private t = 0; private clock = 0;
  private to = new THREE.Vector3(); private yawTo = HOME_YAW; private from = new THREE.Vector3(); private home = true; private queued: { x: number; z: number } | null = null; private busy = false;
  private hold = 0; private up = 0; readonly fx: HeliGround;
  /** aceleración vertical en g y mayor cambio de actitud: para comprobar que no hay tirones */
  g = 1;
  readonly doors = [0, 0, 0, 0];
  constructor(private w: World, readonly craft: Craft, cap = 420) { this.fx = new HeliGround(w, craft, cap); this.reset(); }
  /** Estado completo para la partida guardada: con él sigue volando, arrancando o parado exactamente donde estaba. */
  save() { const v = (q: THREE.Vector3) => q.toArray(); return { pos: v(this.pos), vel: v(this.vel), to: v(this.to), from: v(this.from), heading: this.heading, yawTo: this.yawTo, state: this.state, phase: this.phase, n: [this.engine, this.rpm, this.load, this.nose, this.bank, this.nv, this.bv, this.yv, this.t, this.clock, this.hold, this.up, this.away], home: this.home, busy: this.busy, queued: this.queued, doors: [...this.doors], open: [...this.craft.doors] }; }
  restore(s: ReturnType<Heli['save']>) {
    this.pos.fromArray(s.pos); this.vel.fromArray(s.vel); this.to.fromArray(s.to); this.from.fromArray(s.from); Object.assign(this, { heading: s.heading, yawTo: s.yawTo, state: s.state, phase: s.phase, home: s.home, busy: s.busy, queued: s.queued });
    [this.engine, this.rpm, this.load, this.nose, this.bank, this.nv, this.bv, this.yv, this.t, this.clock, this.hold, this.up, this.away] = s.n; if (this.phase === 'suelo' && this.w.onPad(this.pos.x, this.pos.z)) this.pos.y = Math.max(this.pos.y, this.w.height(this.pos.x, this.pos.z)); if (this.home) this.to.y = this.w.height(this.to.x, this.to.z); for (let i = 0; i < 4; i++) { this.doors[i] = s.doors[i]; this.craft.doors[i] = s.open[i]; } this.sync(0); this.craft.root.updateMatrixWorld();
  }
  /** a dónde va */ get goalAt() { return this.to; } get toBase() { return this.home; }
  get root() { return this.craft.root; }
  get atBase() { return this.state === 'apagado' && this.home; }
  get onGround() { return this.phase === 'suelo'; }
  /** en tierra lejos de la base, con el rotor en marcha */
  /** en tierra y disponible para un aviso */
  get free() { return this.away <= 0; }
  get landed() { return this.onGround && !this.home && this.state === 'listo' && !this.busy; }
  get speed() { return Math.hypot(this.vel.x, this.vel.z); }
  /** el rotor es un peligro: va a posarse, está en tierra girando o acaba de salir */ get danger() { const d = Math.hypot(this.to.x - this.pos.x, this.to.z - this.pos.z); if (this.onGround) return this.rpm > 0.12 ? { x: this.pos.x, z: this.pos.z, near: true } : null; if (this.phase === 'estacionario' || this.phase === 'descenso' || this.phase === 'contacto' || this.phase === 'crucero' && d < 170 && this.away <= 0) return { x: this.to.x, z: this.to.z, near: this.phase !== 'crucero' }; return this.agl < 14 ? { x: this.pos.x, z: this.pos.z, near: true } : null; }
  /** altura de los patines sobre el terreno */
  get agl() { return this.pos.y - this.ground(this.pos.x, this.pos.z); }

  reset() {
    this.pos.set(PAD_H.x, this.w.height(PAD_H.x, PAD_H.z), PAD_H.z); this.vel.set(0, 0, 0); this.heading = this.yawTo = HOME_YAW; this.state = 'apagado'; this.phase = 'suelo'; this.engine = this.rpm = this.load = this.nose = this.bank = this.nv = this.bv = this.yv = 0;
    this.home = true; this.busy = false; this.queued = null; this.doors.fill(0); this.to.copy(this.pos); this.sync(0);
  }
  /** Ordena volar a un punto. En tierra pasa por toda la secuencia de arranque; en el aire, cambia de rumbo. */
  send(x: number, z: number, yaw?: number) { this.away = 0; this.go(x, z, false, yaw ?? this.uphill(x, z)); }
  /** Se lleva al paciente fuera de la zona, detrás del monte del este; luego vuelve solo a la base. */
  hospital() { this.away = 30; this.go(356, -760, false, Math.PI / 2); }
  away = 0; /** ¿está despejado el suelo? si no, espera en estacionario */ clear: () => boolean = () => true; /** segundos esperando a que se aparten */ waits = 0;
  back() { this.away = 0; this.go(PAD_H.x, PAD_H.z, true, HOME_YAW); }
  /** Fin de un aviso: si anda fuera, vuelve volando; si está en la base, sigue a lo suyo. */
  recall() { this.queued = null; if (!this.home || (this.busy && this.onGround)) this.back(); }
  private go(x: number, z: number, home: boolean, yaw: number) {
    if (this.onGround && Math.hypot(x - this.pos.x, z - this.pos.z) < 2) { this.home = home; this.busy = false; if (home && this.state !== 'apagado') this.set('apagando'); return; }
    this.to.set(x, this.w.height(x, z), z); this.home = home; this.yawTo = yaw; this.busy = true; this.from.copy(this.pos);
    if (!this.onGround) { if (this.phase === 'contacto' || this.phase === 'descenso' || this.phase === 'estacionario') this.phase = 'despegue'; this.set('vuelo'); return; }
    this.set(this.rpm > 0.9 ? 'listo' : this.engine > 0.5 ? 'acelerando' : 'preparando');
  }
  private set(s: HeliState) { this.state = s; this.t = 0; }
  /** morro cuesta arriba: es como se posa uno en una ladera */
  private uphill(x: number, z: number) { const w = this.w, gx = w.height(x + 3, z) - w.height(x - 3, z), gz = w.height(x, z + 3) - w.height(x, z - 3); return Math.hypot(gx, gz) > 0.25 ? Math.atan2(gx, -gz) : this.heading; }
  private ground(x: number, z: number) { return this.w.height(clamp(x, -380, 380), clamp(z, -1370, 92)); }
  /** Actitud de los patines apoyados y altura mínima para que ningún apoyo entre en la nieve. */
  private rest(nose = this.nose, bank = this.bank) {
    const s = Math.sin(this.heading), c = Math.cos(this.heading); let y = -1e9;
    for (const [r, b] of FEET) y = Math.max(y, this.ground(this.pos.x + c * r - s * b, this.pos.z + s * r + c * b) - (Math.sin(bank) * r - Math.sin(nose) * b));
    return y;
  }
  private plane(): [number, number] {
    const s = Math.sin(this.heading), c = Math.cos(this.heading), h = (r: number, b: number) => this.ground(this.pos.x + c * r - s * b, this.pos.z + s * r + c * b);
    return [Math.atan((h(1.06, -1.9) + h(-1.06, -1.9) - h(1.06, 1.4) - h(-1.06, 1.4)) / 6.6), Math.atan((h(1.06, -1.9) + h(1.06, 1.4) - h(-1.06, -1.9) - h(-1.06, 1.4)) / 4.24)];
  }

  private engines(dt: number) {
    this.t += dt; const s = this.state, fly = !this.onGround;
    if (s === 'preparando') { this.engine = Math.max(0, this.engine - dt * 0.1); if (this.t > 4) this.set('arrancando'); }
    if (s === 'arrancando') { this.engine = Math.min(0.62, this.engine + dt * (0.05 + 0.05 * smoothstep(0, 4, this.t))); if (this.engine >= 0.62) this.set('acelerando'); }
    if (s === 'acelerando') { this.engine = Math.min(1, this.engine + dt * 0.07); if (this.rpm > 0.985) this.set('listo'); }
    if (s === 'listo') { this.engine = damp(this.engine, 1, 1, dt); if (this.busy && this.t > 2.5) { if (this.queued) { const q = this.queued; this.queued = null; this.send(q.x, q.z); } this.phase = 'despegue'; this.hold = 0; this.up = 0; this.from.copy(this.pos); this.set('vuelo'); } }
    // enfriamiento a ralentí, corte de combustible y rotor girando libre hasta pararse
    if (s === 'apagando') { this.engine = this.t < 5 ? damp(this.engine, 0.66, 0.8, dt) : Math.max(0, this.engine - dt * (0.03 + 0.12 * this.engine)); if (this.rpm < 0.003 && this.t > 5) { this.rpm = this.engine = 0; this.set('apagado'); } }
    // el rotor es muy pesado: sube con el par sobrante y baja por su propia resistencia
    const drive = smoothstep(0.24, 0.62, this.engine) * (0.7 + 0.3 * this.engine), max = s === 'arrancando' ? 0.045 : 0.115;
    if (fly || drive > this.rpm) this.rpm += clamp((fly ? 1 : drive) - this.rpm + 0.012, 0, 1) > 0 ? Math.min(max * dt * (0.35 + 1.1 * smoothstep(0, 0.3, this.rpm)), Math.max(0, (fly ? 1 : drive) - this.rpm)) : 0;
    else this.rpm = Math.max(drive, this.rpm - dt * (0.012 + 0.075 * this.rpm));
    const want = fly ? clamp(0.86 + (this.g - 1) * 1.6 + 0.0002 * this.speed ** 2, 0.5, 1.15) : s === 'listo' && this.busy ? 0.30 + 0.35 * smoothstep(0.8, 2.5, this.t) : 0.22 * this.rpm;
    this.load = damp(this.load, want, 1.6, dt);
  }

  private fly(dt: number) {
    const { pos, vel, to } = this, dx = to.x - pos.x, dz = to.z - pos.z, d = Math.hypot(dx, dz), ux = d > 0.01 ? dx / d : 0, uz = d > 0.01 ? dz / d : 0, gy = this.ground(pos.x, pos.z), h = pos.y - gy, v = Math.hypot(vel.x, vel.z);
    let wx = 0, wz = 0, wy = 0, yaw = this.heading, [tn, tb] = [0, 0];
    const keep = (x: number, z: number, k = 0.42, m = 2.2) => { wx = (x - pos.x) * k; wz = (z - pos.z) * k; const q = Math.hypot(wx, wz); if (q > m) { wx *= m / q; wz *= m / q; } };
    this.hold += dt;
    if (this.phase === 'despegue') {
      // despega, comprueba el mando a dos metros y sube en vertical hasta librar edificio y árboles
      keep(this.from.x, this.from.z); this.up = damp(this.up, h < 2 ? 0.9 : this.hold < 5 ? 0.15 : 3.4, 0.9, dt); wy = this.up;
      if (h > 15) this.phase = 'crucero';
    } else if (this.phase === 'crucero') {
      const err = wrapAngle(Math.atan2(dx, -dz) - this.heading), look = clamp(v * 3, 30, 110);
      let top = gy; for (const k of [0.25, 0.5, 0.75, 1]) top = Math.max(top, this.ground(pos.x + ux * Math.min(d, look * k), pos.z + uz * Math.min(d, look * k)));
      const y = Math.max(top, to.y) + lerp(13, 46, smoothstep(25, 230, d)), low = y - pos.y;
      const vm = Math.min(38, Math.sqrt(2 * 1.25 * Math.max(0, d - 3)) + 0.4) * clamp(1 - (low - 10) / 42, 0.3, 1) * clamp(1 - (-low - 9) / 30, 0.22, 1) * (d > 25 ? 0.12 + 0.88 * smoothstep(1.2, 0.35, Math.abs(err)) : 1);
      wx = ux * vm; wz = uz * vm; wy = clamp(low * 0.45, -5.5, 7.5); yaw = d > 30 ? Math.atan2(dx, -dz) : this.yawTo;
      if (d < 3.5 && v < 2.4) { this.phase = 'estacionario'; this.hold = 0; this.set('aterrizando'); }
    } else if (this.phase === 'estacionario') {
      keep(to.x, to.z); yaw = this.yawTo; wy = clamp((to.y + 11 - pos.y) * 0.4, -1.6, 1.6);
      if (this.hold > 2 && d < 0.7 && v < 0.6 && Math.abs(wrapAngle(this.yawTo - this.heading)) < 0.08) { if (this.clear() || this.waits > 25) { this.phase = 'descenso'; this.waits = 0; } else this.waits += dt; }
    } else if (this.phase === 'descenso') {
      keep(to.x, to.z, 0.5, 1.2); yaw = this.yawTo; wy = -clamp(0.32 + 0.22 * (pos.y - this.rest()), 0.42, 2.3);
      if (pos.y - this.rest() < 0.015) { this.phase = 'contacto'; this.hold = 0; }
    } else { // contacto: el primer patín toca, el resto se asienta y se descarga el rotor
      [tn, tb] = this.plane(); yaw = this.heading; wy = -0.5;
    }
    const touch = this.phase === 'contacto', air = smoothstep(0, 1.2, h);
    // guiado → aceleración deseada → inclinación
    let ax = (wx - vel.x) * 0.55, az = (wz - vel.z) * 0.55; const am = Math.hypot(ax, az), lim = 2.9; if (am > lim) { ax *= lim / am; az *= lim / am; }
    this.clock += dt; const c0 = this.clock, dr = 0.16 * air; ax += dr * Math.sin(c0 * 0.71) * Math.cos(c0 * 0.23); az += dr * Math.sin(c0 * 0.53 + 2) * Math.cos(c0 * 0.31);
    const drag = 0.012 + 0.0014 * v, s = Math.sin(this.heading), c = Math.cos(this.heading), lx = ax + vel.x * drag, lz = az + vel.z * drag, fwd = lx * s - lz * c, side = lx * c + lz * s;
    if (!touch) { tn = clamp(-Math.atan(fwd / G0), -0.30, 0.24) * air; tb = clamp(-Math.atan(side / G0), -0.42, 0.42) * air; if (h < 1.5 && this.phase !== 'crucero') { const [pn, pb] = this.plane(), k = this.phase === 'despegue' ? 1 - smoothstep(0, 0.6, h) : 0; tn = lerp(tn, pn, k); tb = lerp(tb, pb, k); } }
    // actitud: muelle con amortiguamiento crítico y velocidad angular limitada
    const wn = touch ? 1.5 : 1.9, acc = (t: number, a: number, w: number) => clamp(wn * wn * (t - a) - 2 * wn * w, -0.9, 0.9);
    this.nv = clamp(this.nv + acc(tn, this.nose, this.nv) * dt, -0.42, 0.42); this.bv = clamp(this.bv + acc(tb, this.bank, this.bv) * dt, -0.5, 0.5); this.nose += this.nv * dt; this.bank += this.bv * dt;
    const yw = touch ? 0 : clamp(wrapAngle(yaw - this.heading) * 0.75, -0.5, 0.5) * smoothstep(1.2, 3, h); this.yv += clamp((yw - this.yv) * 1.6, -0.35, 0.35) * dt; this.heading = wrapAngle(this.heading + this.yv * dt);
    this.craft.tiltX = damp(this.craft.tiltX, clamp((tn - this.nose) * 0.5, -0.08, 0.08), 6, dt); this.craft.tiltZ = damp(this.craft.tiltZ, clamp((tb - this.bank) * 0.5, -0.08, 0.08), 6, dt);
    if (touch) { vel.x = damp(vel.x, 0, 5, dt); vel.z = damp(vel.z, 0, 5, dt); }
    else { const f = -Math.tan(this.nose) * G0 * air, r = -Math.tan(this.bank) * G0 * air; vel.x += (f * s + r * c - vel.x * drag) * dt; vel.z += (-f * c + r * s - vel.z * drag) * dt; }
    const vy = vel.y; vel.y += clamp((wy - vel.y) * 1.3, -2.4, 2.6) * dt; this.g = 1 + (vel.y - vy) / Math.max(dt, 1e-4) / G0;
    pos.addScaledVector(vel, dt);
    const min = this.rest(); if (pos.y < min) { pos.y = min; if (vel.y < 0) vel.y = touch ? 0 : vel.y * 0.5; }
    if (touch) {
      if (this.hold > 1.4 && Math.abs(this.nose - tn) < 0.006 && Math.abs(this.bank - tb) < 0.006) { pos.y = min; vel.set(0, 0, 0); this.nv = this.bv = this.yv = 0; this.g = 1; this.phase = 'suelo'; this.busy = false; this.set(this.home ? 'apagando' : 'listo'); }
    }
  }

  private sync(dt: number) {
    const c = this.craft; c.rpm = this.rpm; c.load = this.load; c.power = this.state === 'apagado' ? 0 : Math.max(this.engine, 0.03);
    c.root.position.copy(this.pos); c.root.rotation.set(this.nose, -this.heading, this.bank, 'YXZ');
    // vibración propia del rotor, solo a la vista
    const k = smoothstep(0.1, 0.5, this.rpm) * (1.6 - this.rpm) * 0.0022; c.root.rotation.z += Math.sin(this.clock * 27) * k; c.root.position.y += Math.sin(this.clock * 54) * k * 0.4 + 0.0005;
    for (let i = 0; i < 4; i++) c.doors[i] = damp(c.doors[i], this.doors[i], 2.6, dt);
  }
  private eye = new THREE.Vector3();
  /** Simula. Se llama con el paso del juego. */
  advance(dt: number) {
    const n = Math.max(1, Math.ceil(dt * 60 - 0.01)), q = dt / n;
    for (let i = 0; i < n; i++) { this.engines(q); if (!this.onGround) this.fly(q); else { this.clock += q; const [a, b] = this.plane(); this.nose = damp(this.nose, a, 4, q); this.bank = damp(this.bank, b, 4, q); this.craft.tiltX = damp(this.craft.tiltX, 0, 2, q); this.craft.tiltZ = damp(this.craft.tiltZ, 0, 2, q); } }
    this.solid(); if (this.away > 0 && this.landed && (this.away -= dt) <= 0) this.back();
  }
  /** Coloca el aparato antes de dibujar a quien va dentro: así nadie va un fotograma por detrás. */
  settle(dt: number) { this.sync(dt); this.settled = true; this.craft.root.updateMatrixWorld(); }
  private settled = false;
  update(dt: number, spray: Spray, cam: THREE.Camera) { if (!this.settled) this.sync(dt); this.settled = false; this.eye.setFromMatrixPosition(cam.matrixWorld); this.craft.sync(dt, this.eye); this.fx.update(dt, this, spray, this.eye); }
  /** Fuselaje y cola como cápsulas: a pie, con esquís o en moto no se atraviesan. */
  private solid() {
    const s = Math.sin(this.heading), c = -Math.cos(this.heading), p = this.pos, C = this.w.capsules; C.length = 0;
    if (this.agl > 3) return;
    C.push({ x0: p.x + s * 2.7, z0: p.z + c * 2.7, x1: p.x - s * 1.6, z1: p.z - c * 1.6, r: 0.86, y0: p.y, y1: p.y + 2.6 }, { x0: p.x - s * 1.6, z0: p.z - c * 1.6, x1: p.x - s * 6.6, z1: p.z - c * 6.6, r: 0.28, y0: p.y + 1.1, y1: p.y + 3 });
  }
}
