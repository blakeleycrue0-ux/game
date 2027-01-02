/**
 * Animación procedural: la pose nace de la física o de la marcha, pasa por muelles y se resuelve con IK.
 * No hay clips que cortar: cada modo describe una Pose y los cambios de modo se funden.
 */
import * as THREE from 'three';
import { clamp, clamp01, lerp, smoothstep, Spring, wrapAngle } from '../core/math';
import { noise2 } from '../core/noise';
import { REST, type BoneName, type Figure } from './figure';
import { ANKLE, GRIP } from './joints';
import { row, W as ROW, type Clip } from './mocap';
import type { SkierPhysics } from './physics';
import type { Body } from './climb';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const Q = () => new THREE.Quaternion();
const UP = V(0, 1, 0), FWD = V(0, 0, -1), XAX = V(1, 0, 0);
type Ground = { height(x: number, z: number, y?: number): number; normal(x: number, z: number, o: THREE.Vector3, e?: number): THREE.Vector3 };

/** Cuaternión que lleva (dir0, hint0) a (dir, hint). */
const _m = new THREE.Matrix4(), _x = V(), _y = V(), _z = V(), _q0 = Q(), _q1 = Q();
function frame(dir: THREE.Vector3, hint: THREE.Vector3, out: THREE.Quaternion) {
  _y.copy(dir).normalize();
  _x.crossVectors(_y, hint);
  if (_x.lengthSq() < 1e-6) _x.crossVectors(_y, _z.set(0.3, 0.2, 1));
  _x.normalize();
  _z.crossVectors(_x, _y);
  return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
}
function orient(d0: THREE.Vector3, h0: THREE.Vector3, d: THREE.Vector3, h: THREE.Vector3, out: THREE.Quaternion) {
  frame(d0, h0, _q0).invert();
  return frame(d, h, out).multiply(_q0);
}
/** IK de dos huesos: devuelve la articulación intermedia (y acerca `t` si no alcanza). */
function joint(a: THREE.Vector3, t: THREE.Vector3, l1: number, l2: number, hint: THREE.Vector3, out: THREE.Vector3) {
  const d = t.clone().sub(a);
  let L = d.length();
  const max = (l1 + l2) * 0.996, min = Math.abs(l1 - l2) + 0.05;
  if (L > max) { t.copy(a).addScaledVector(d, max / L); L = max; } else if (L < min) L = min;
  d.normalize();
  const c = (l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), s = Math.sqrt(Math.max(0, 1 - c * c));
  const h = hint.clone().addScaledVector(d, -hint.dot(d)).normalize();
  return out.copy(a).addScaledVector(d, l1 * c).addScaledVector(h, l1 * s);
}
const rest = (b: string) => V(...REST[b]);
const LIMB = ['L', 'R'].map((S) => {
  const h = rest('thigh' + S), k = rest('shin' + S), a = rest('foot' + S), s = rest('uarm' + S), e = rest('farm' + S), w = rest('hand' + S), g = GRIP[S as 'L' | 'R'];
  return {
    th: k.clone().sub(h), sh: a.clone().sub(k), ua: e.clone().sub(s), fa: w.clone().sub(e), bend: e.clone().sub(s.clone().add(w).multiplyScalar(0.5)),
    hip: h.sub(rest('pelvis')), shd: s.sub(rest('chest')), gd: V(...g.d), gax: V(...g.ax), gc: V(...g.c).sub(w), l: [k.distanceTo(rest('thigh' + S)), a.distanceTo(k), 0, 0],
  };
});
for (const l of LIMB) { l.l[2] = l.ua.length(); l.l[3] = l.fa.length(); }
const LEG = LIMB[0].l[0] + LIMB[0].l[1];
const SP = rest('spine').sub(rest('pelvis')), CH = rest('chest').sub(rest('spine')), HE = rest('head').sub(rest('chest'));

/** Pose completa relativa al origen de la figura. */
export class Pose {
  P = V(0, 0.98, 0);
  q = [Q(), Q(), Q(), Q()]; // pelvis, columna, pecho, cabeza
  foot = [V(-0.12, 0, 0), V(0.12, 0, 0)];
  fq = [Q(), Q()];
  knee = [V(0, 0, -1), V(0, 0, -1)];
  hand = [V(-0.3, 0.9, 0), V(0.3, 0.9, 0)];
  elbow = [V(-1, -1, 1), V(1, -1, 1)];
  /** eje del puño (hacia el pulgar) */
  grip = [V(0, 0, -1), V(0, 0, -1)];
  pole = [V(0, 1, 0), V(0, 1, 0)];
  /** altura de la bota sobre el apoyo: 0,045 con esquí */
  lift = 0;
  private vs() { return [this.P, ...this.foot, ...this.knee, ...this.hand, ...this.elbow, ...this.grip, ...this.pole]; }
  private qs() { return [...this.q, ...this.fq]; }
  copy(o: Pose) { const a = this.vs(), b = o.vs(); a.forEach((v, i) => v.copy(b[i])); const c = this.qs(), d = o.qs(); c.forEach((v, i) => v.copy(d[i])); this.lift = o.lift; return this; }
  mix(o: Pose, t: number) { const a = this.vs(), b = o.vs(); a.forEach((v, i) => v.lerp(b[i], t)); const c = this.qs(), d = o.qs(); c.forEach((v, i) => v.slerp(d[i], t)); this.lift = lerp(this.lift, o.lift, t); return this; }
  turn(q: THREE.Quaternion) { for (const v of this.vs()) v.applyQuaternion(q); for (const c of this.qs()) c.premultiply(q); return this; }
}

const _h = new THREE.Vector3();
const _slope = new THREE.Vector3();
export type Act = 'tarea' | 'teclea' | 'come' | 'banco' | 'brazos' | 'movil' | 'bolsillos' | 'silla' | 'mesa' | 'reposa' | 'talk' | 'shovel' | 'stand' | 'kneel' | 'work' | 'radio' | 'wave' | 'lie' | 'sit' | 'hurt' | 'point' | 'ride' | 'climb';
export interface Walker { pos: { x: number; y: number; z: number }; heading: number; speed: number; act: Act; /** mirada relativa */ look?: number; yaw?: number; hands?: [THREE.Vector3, THREE.Vector3] | null; tilt?: THREE.Quaternion | null; /** firmeza del agarre 0..1 */ hold?: number; /** agachado 0..1 */ low?: number; /** de rodillas: giro e inclinación añadidos del torso */ turn?: number; bow?: number; /** en la silla: con los esquís puestos */ skis?: boolean; /** cuerpo dirigido por apoyos (`climb`) */ body?: Body | null }

export class Rig {
  /** espalda doblada y cuclillas al llegar al suelo */ private stoop = 0; private squat = 0;
  private lean = new Spring(0, 2.1, 0.78);
  private edge = new Spring(0, 3.0, 0.85);
  private hip = new Spring(0.86, 2.5, 0.62);
  private pitch = new Spring(0.2, 2.0, 0.85);
  private twist = new Spring(0, 1.7, 0.85);
  private skiYaw = new Spring(0, 2.6, 0.82);
  private wedge = new Spring(0, 2.2, 0.9);
  private tuck = new Spring(0, 1.9, 0.9);
  private idle = new Spring(1, 1.0, 1);
  private air = new Spring(0, 2.4, 0.9);
  private fall = new Spring(0, 2.0, 0.9);
  private look = new Spring(0, 1.8, 0.95);
  private handY = [new Spring(0, 2.2, 0.55), new Spring(0, 2.2, 0.55)];
  private plant = [0, 0];
  private plantArmed = 0;
  private stroke = 0;
  private pushW = new Spring(0, 2.2, 0.9);
  private n = V();
  private fallSide = 1;
  private fallYaw = 0;
  private up = new THREE.Vector3(0, 1, 0);
  private t = 0;
  /** datos para huellas y partículas */
  readonly ski = [0, 1].map(() => ({ pos: V(), fwd: V(), side: V() }));
  edgeAngle = 0;

  private pose = new Pose();
  private from = new Pose();
  private shown = new Pose();
  private mode = '';
  private blend = 1;
  private phase = 0; get stride() { return this.phase; }
  private gait = new Spring(0, 2.6, 1);
  private acc = new Spring(0, 1.7, 0.8);
  private bank = new Spring(0, 1.8, 0.85);
  private sag = new Spring(0, 2.0, 0.55);
  private v0 = 0;
  private h0 = 0;
  /** apoyo de cada pie en el mundo: mientras pisa, no se mueve */
  private grd = [0, 1].map(() => ({ at: V(), yaw: 0, off: V(), dy: 0, step: 0, down: false }));
  /** cada persona se balancea a su aire */
  private seed = Math.random() * 100;
  private along = new Spring(0, 1.6, 0.8);
  private rideV = 0;
  /** agarres en mundo (camilla): sustituyen a los bastones */
  tow: [THREE.Vector3, THREE.Vector3] | null = null;
  poles = true;
  /** hombro, en el mundo */ shoulder(i: 0 | 1, o: THREE.Vector3) { return o.copy(this.m.bones[i ? 'uarmR' : 'uarmL'].position).multiplyScalar(this.size).add(this.origin); }
  /** pecho, en el mundo */ chest(o: THREE.Vector3) { return o.copy(this.m.bones.chest.position).multiplyScalar(this.size).add(this.origin).addScaledVector(UP, 0.12); }
  /** otra persona le da la mano: punto en el mundo, mano (0 izquierda, 1 derecha) y fuerza del agarre */ grab: { at: THREE.Vector3; i: 0 | 1; k: number } | null = null;
  private held(p: Pose) { const g = this.grab; if (g && g.k > 0) { p.hand[g.i].lerp(_h.copy(g.at).sub(this.origin).divideScalar(this.size), g.k); p.grip[g.i].lerp(_h.set(0, 1, 0), g.k * 0.6).normalize(); } }
  readonly origin = V(); /** talla: la pose se calcula en la escala del adulto */ size = 1;

  constructor(private m: Figure, private field: Ground) {}

  private enter(mode: string, dt: number, sec: number) {
    if (mode !== this.mode) { if (this.mode) { this.from.copy(this.shown); this.blend = 0; } this.mode = mode; }
    this.blend = Math.min(1, this.blend + dt / sec);
  }

  /** Funde con el modo anterior y coloca los huesos. */
  private solve(skis: boolean | [boolean, boolean], poles: boolean) {
    const p = this.shown.copy(this.pose), B = this.m.bones;
    if (this.blend < 1) { const t = this.blend * this.blend * (3 - 2 * this.blend); p.copy(this.from).mix(this.pose, t); }
    const set = (b: BoneName, pos: THREE.Vector3, rot: THREE.Quaternion) => { B[b].position.copy(pos); B[b].quaternion.copy(rot); };
    const sp = SP.clone().applyQuaternion(p.q[0]).add(p.P), ch = CH.clone().applyQuaternion(p.q[1]).add(sp), he = HE.clone().applyQuaternion(p.q[2]).add(ch);
    set('pelvis', p.P, p.q[0]); set('spine', sp, p.q[1]); set('chest', ch, p.q[2]); set('head', he, p.q[3]);
    for (const i of [0, 1]) {
      const S = i ? 'R' : 'L', l = LIMB[i], q = Q();
      // pierna
      const h = l.hip.clone().applyQuaternion(p.q[0]).add(p.P);
      const an = V(0, ANKLE + p.lift, 0.03).applyQuaternion(p.fq[i]).add(p.foot[i]);
      const kn = joint(h, an, l.l[0], l.l[1], p.knee[i], V());
      set(('thigh' + S) as BoneName, h, orient(l.th, FWD, kn.clone().sub(h), p.knee[i], q));
      set(('shin' + S) as BoneName, kn, orient(l.sh, FWD, an.clone().sub(kn), p.knee[i], q));
      set(('foot' + S) as BoneName, an, p.fq[i]);
      const ski = B[('ski' + S) as BoneName];
      ski.position.copy(p.foot[i]); ski.quaternion.copy(p.fq[i]); ski.scale.setScalar((typeof skis === 'boolean' ? skis : skis[i]) ? 1 : 0);
      // brazo
      const shd = l.shd.clone().applyQuaternion(p.q[2]).add(ch), hd = p.hand[i].clone();
      const el = joint(shd, hd, l.l[2], l.l[3], p.elbow[i], V());
      set(('uarm' + S) as BoneName, shd, orient(l.ua, l.bend, el.clone().sub(shd), p.elbow[i], q));
      const fa = hd.clone().sub(el);
      set(('farm' + S) as BoneName, el, orient(l.fa, l.bend, fa, p.elbow[i], q));
      const hq = orient(l.gax, l.gd, p.grip[i], fa, Q());
      set(('hand' + S) as BoneName, hd, hq);
      const po = B[('pole' + S) as BoneName];
      po.position.copy(l.gc).applyQuaternion(hq).add(hd);
      frame(p.pole[i], FWD, po.quaternion);
      po.scale.setScalar(poles ? 1 : 0);
    }
    const g = this.grab; if (g && g.k > 0) { const a = B[g.i ? 'poleR' : 'poleL'], b = B[g.i ? 'poleL' : 'poleR']; a.position.lerp(_h.copy(b.position).addScaledVector(_x.set(0.03, 0, 0.02).applyQuaternion(b.quaternion), 1), g.k); a.quaternion.slerp(b.quaternion, g.k); } // da la mano: los dos bastones, en la otra
  }

  /** A pie, de rodillas, tumbado… Todo en ejes locales y luego se gira al rumbo. */
  walk(dt: number, w: Walker) {
    this.t += dt;
    const t = this.t + this.seed, p = this.pose, K = this.size, v = this.gait.step(Math.abs(w.speed) / K, dt), /* marcha atrás: el mismo paso al revés */ rev = w.speed < -0.02 ? -1 : 1, move = smoothstep(0.10, 0.75, v), run = smoothstep(2.1, 3.4, v), spr = smoothstep(3.7, 5.2, v), low = smoothstep(0, 1, w.low ?? 0);
    const inv = 1 / Math.max(dt, 1e-3), yr = clamp(wrapAngle(w.heading - this.h0) * inv, -7, 7); this.h0 = w.heading;
    // el cuerpo acusa los cambios: se echa adelante al arrancar, atrás al parar y hacia dentro al girar
    const ac = this.acc.step(clamp((w.speed - this.v0) * inv, -7, 6), dt), bank = this.bank.step(clamp(yr * w.speed * 0.055, -0.22, 0.22), dt); this.v0 = w.speed;
    const sag = this.sag.step(Math.min(Math.abs(ac) * 0.008, 0.04), dt);
    this.enter(w.act, dt, w.act === 'lie' ? 0.8 : 0.38);
    const e = (y: number, pit: number, r: number, o: THREE.Quaternion) => o.setFromAxisAngle(UP, -y).multiply(_q0.setFromAxisAngle(XAX, -pit)).multiply(_q1.setFromAxisAngle(FWD, r));
    const br = Math.sin(t * 1.6) * 0.012, look = w.look ?? 0;
    p.lift = 0;
    const duty = lerp(0.64, 0.36, run) - 0.075 * spr, T = lerp(1.18, 0.66, smoothstep(0.6, 3.4, v)) - 0.07 * spr - 0.10 * low * move, S = v * T * duty;
    this.phase = (this.phase + rev * (dt / T) * (v > 0.05 ? 1 : 0) + 1) % 1;
    const ph = this.phase * Math.PI * 2;
    // ---- base: de pie o andando
    // en reposo el peso descansa en una pierna y cambia cada pocos segundos
    const still = 1 - move, hang = smoothstep(-0.18, 0.18, noise2(t * 0.09, 4)) * 2 - 1, slow = noise2(t * 0.23, 11);
    p.P.set(Math.cos(ph) * 0.030 * move * (1 - run) + (hang * 0.042 + slow * 0.010) * still, 0.972 - 0.022 * move - 0.05 * run - sag - 0.012 * still + (Math.cos(ph * 2 + 0.7) * lerp(0.020, 0.044, run)) * move + br * 0.2, 0.03 - 0.03 * run - ac * 0.006);
    const lean = 0.055 * move + 0.17 * run + 0.11 * spr + 0.30 * low + clamp(ac * 0.030, -0.12, 0.13), tw = Math.sin(ph) * lerp(0.13, 0.19, run) * move, rl = Math.cos(ph) * lerp(0.050, 0.035, run) * move;
    e(tw + hang * 0.07 * still, lean * 0.6 + 0.02 * still, rl + hang * 0.055 * still + bank * 0.7, p.q[0]);
    e(-tw * 0.1, lean + 0.03 * still, -rl * 0.3 - hang * 0.02 * still + bank * 0.8, p.q[1]);
    e(-tw * 0.85 - hang * 0.05 * still, lean * 1.1 + 0.055 * still + br, -rl * 0.55 - hang * 0.035 * still + bank * 0.6, p.q[2]);
    e(look + clamp(yr * 0.10, -0.45, 0.45) + noise2(t * 0.16, 21) * 0.55 * still, 0.03 + lean * 0.1 + noise2(t * 0.21, 27) * 0.12 * still, bank * 0.15 + hang * 0.02 * still, p.q[3]);
    for (const i of [0, 1]) {
      const s = i ? 1 : -1, u = (this.phase + (i ? 0.5 : 0)) % 1;
      let f: number, y = 0, pit: number;
      if (u < duty) { const k = u / duty; f = S * (0.5 - k); pit = 0.26 * (1 - smoothstep(0, 0.16, k)) - 0.52 * smoothstep(0.72, 1, k); }
      else { const k = (u - duty) / (1 - duty); f = S * (-0.5 + smoothstep(0, 1, k) * 0.7 + k * 0.3); y = Math.sin(Math.PI * k) * lerp(0.085, 0.20, run); pit = lerp(-0.52, 0.26, smoothstep(0.05, 0.85, k)) - 0.5 * run * Math.sin(Math.PI * Math.min(1, k * 1.6)); }
      pit *= move;
      p.foot[i].set(s * lerp(0.128, 0.085, move), y * move + (pit < 0 ? Math.sin(-pit) * 0.17 : Math.sin(pit) * 0.10), -f * move - (1 - move) * (i ? 0.055 : -0.045));
      p.fq[i].setFromAxisAngle(UP, -s * lerp(i ? 0.30 : 0.16, 0.07, move)).multiply(_q0.setFromAxisAngle(XAX, pit));
      p.knee[i].set(s * lerp(0.26, 0.06, move), 0, -1);
      const arm = noise2(t * 0.19 + i * 40, 33) * still;
      const sw = -Math.sin(ph + (i ? Math.PI : 0)) * -1 * move, bend = run;
      p.hand[i].set(s * lerp(0.345 + arm * 0.02, 0.30 - sw * 0.03, move) + p.P.x * 0.6, lerp(0.930 + arm * 0.012, 0.965, move) + 0.19 * bend + (sw > 0 ? sw * lerp(0.075, 0.15, run) : -sw * lerp(0.02, 0.07, run)), -0.075 - arm * 0.045 - sw * lerp(sw > 0 ? 0.25 : 0.17, 0.28, run) - 0.10 * bend - lean * 0.35);
      p.elbow[i].set(s * 0.55, -0.35, 1);
      p.grip[i].set(-s * 0.25, 0.25 + 0.6 * bend, -1).normalize();
      p.pole[i].set(0, 1, 0);
    }
    if (low > 0.01) { // agachado: cadera abajo y atrás, espalda larga, manos delante de las rodillas
      p.P.y -= 0.34 * low; p.P.z += 0.13 * low; p.q[3].multiply(_q0.setFromAxisAngle(XAX, 0.55 * low));
      for (const i of [0, 1]) { const s = i ? 1 : -1; p.hand[i].y -= 0.30 * low; p.hand[i].z -= 0.26 * low; p.hand[i].x -= s * 0.07 * low; p.foot[i].x += s * 0.05 * low; p.knee[i].x += s * 0.22 * low; }
    }
    { // alcanza lo que está en el suelo: dobla también la espalda, sin prisa
      const y = w.hands ? ((w.hands[0].y + w.hands[1].y) / 2 - w.pos.y) / K : 1, on = w.act === 'stand' && w.hands ? low : 0; this.stoop += clamp(on * clamp01((0.85 - y) / 0.45) - this.stoop, -1.5 * dt, 1.5 * dt); this.squat += clamp(on * clamp01((0.3 - y) / 0.25) - this.squat, -1.5 * dt, 1.5 * dt);
      if (w.act === 'stand' && this.stoop > 0.002) { const b = smoothstep(0, 1, this.stoop); p.P.y -= 0.10 * b + 0.13 * this.squat; p.P.z += 0.10 * b; for (const [i, a] of [0.35, 0.62, 0.78, 0.30].entries()) p.q[i].multiply(_q0.setFromAxisAngle(XAX, -a * b)); }
    }
    const act = w.act;
    if (act === 'radio') {
      // mano izquierda al micro del tirante, cabeza hacia él
      p.hand[0].set(-0.115, 1.435, -0.265); p.elbow[0].set(-0.9, -0.9, 0.25); p.grip[0].set(0.25, 1, -0.25).normalize();
      e(-0.20, 0.17 + Math.sin(t * 5.3) * 0.02, -0.10, p.q[3]);
    } else if (act === 'talk') {
      // conversación: gesticula con una mano, luego la otra, y asiente
      for (const i of [0, 1]) { const s = i ? 1 : -1, g = smoothstep(0.05, 0.42, noise2(t * 0.34 + i * 17, 51)); p.hand[i].lerp(_h.set(s * (0.25 + 0.06 * Math.sin(t * 2.3 + i)), 1.13 + 0.07 * Math.sin(t * 3.1 + i * 2) + 0.05 * Math.sin(t * 5.7), -0.34 - 0.05 * Math.sin(t * 2.7 + i)), g); p.grip[i].lerp(_h.set(-s * 0.5, 0.55, -0.7), g).normalize(); }
      p.q[3].multiply(_q0.setFromAxisAngle(XAX, -0.07 * Math.max(0, Math.sin(t * 2.9)) * smoothstep(0.1, 0.3, noise2(t * 0.5, 71))));
    } else if (act === 'shovel') {
      // pala: se agacha y la clava, la carga y la vuelca a un lado
      const u = (t * 0.36) % 1, dig = smoothstep(0, 0.28, u) * (1 - smoothstep(0.36, 0.56, u)), toss = smoothstep(0.50, 0.66, u) * (1 - smoothstep(0.74, 1, u));
      p.P.y -= 0.16 * dig + 0.03; p.P.z += 0.07 * dig; e(-0.25 * toss, 0.16 + 0.34 * dig, 0, p.q[0]); e(-0.5 * toss, 0.26 + 0.44 * dig, 0, p.q[1]); e(-0.85 * toss, 0.34 + 0.46 * dig, 0, p.q[2]); e(-0.6 * toss, 0.42 + 0.3 * dig, 0, p.q[3]);
      p.foot[0].z -= 0.20; p.foot[1].z += 0.13; p.knee[0].x -= 0.2; p.knee[1].x += 0.2;
      p.hand[1].set(0.20 - 0.10 * toss, 1.02 - 0.20 * dig + 0.10 * toss, -0.16 - 0.10 * dig); p.hand[0].set(-0.08 - 0.34 * toss, 0.78 - 0.34 * dig + 0.20 * toss, -0.50 - 0.20 * dig + 0.06 * toss); for (const i of [0, 1]) { p.elbow[i].set(i ? 1 : -1, -0.5, 0.5); p.grip[i].set(0, 0.2, -1).normalize(); }
    } else if (act === 'wave' || act === 'point') {
      const k = act === 'wave' ? Math.sin(t * 5.2) : 0;
      for (const i of act === 'wave' ? [0, 1] : [1]) { const s = i ? 1 : -1; p.hand[i].set(s * (0.34 + 0.13 * k), act === 'wave' ? 1.93 : 1.45, act === 'wave' ? -0.10 : -0.62); p.elbow[i].set(s, -0.3, 0.2); p.grip[i].set(-s * 0.6, 0.6, -0.2).normalize(); }
    } else if (act === 'kneel' || act === 'work') {
      const k = act === 'work' ? 1 : 0, a = t * 3.1;
      const tn = w.turn ?? 0, bw = w.bow ?? 0; p.P.set(0.0, 0.515 + br - bw * 0.05, 0.05 - bw * 0.10);
      e(tn * 0.18, 0.24 + 0.10 * k + bw * 0.5, 0, p.q[0]); e(tn * 0.55, 0.40 + 0.16 * k + bw, 0, p.q[1]); e(tn + 0.05 * Math.sin(a * 0.5) * k, 0.55 + 0.20 * k + br + bw * 1.1, 0, p.q[2]); e(tn * 0.5 + look * 0.6 + 0.12 * Math.sin(a * 0.31) * k, 0.62 + 0.10 * k + bw * 0.6, 0, p.q[3]);
      p.foot[0].set(-0.17, 0, -0.30); p.fq[0].setFromAxisAngle(UP, 0.12); p.knee[0].set(-0.32, 0.25, -1);
      p.foot[1].set(0.15, 0.135, 0.43); p.fq[1].setFromAxisAngle(XAX, -1.12); p.knee[1].set(0.10, -0.55, -1);
      for (const i of [0, 1]) {
        const s = i ? 1 : -1, b = a + i * 2.1;
        p.hand[i].set(s * (0.15 + 0.045 * Math.sin(b) * k), lerp(0.60, 0.40, k) + 0.045 * Math.sin(b * 1.3) * k, -0.50 - 0.08 * k + 0.05 * Math.cos(b * 0.8) * k);
        p.elbow[i].set(s, -0.5, 0.5); p.grip[i].set(-s * 0.75, 0.25, -0.55).normalize();
      }
    } else if (act === 'silla') {
      // sentado en el telesilla: piernas colgando con los esquís, manos en la barra (`low`) o sobre los muslos; mira el paisaje
      const L = look + 0.55 * noise2(t * 0.13, 47), g = 0.05 * Math.sin(t * 1.3); p.P.set(0, 0.70, 0.16); e(0, 0.14, 0, p.q[0]); e(L * 0.08, 0.12, 0, p.q[1]); e(L * 0.25, 0.16 + br, 0, p.q[2]); e(L, 0.10, 0.04 * noise2(t * 0.3, 41), p.q[3]);
      for (const i of [0, 1]) {
        const s = i ? 1 : -1; p.foot[i].set(s * 0.13, 0.19, -0.33 + g * s * 0.4 * (1 - low)); p.fq[i].setFromAxisAngle(XAX, -0.10 + g * s * (1 - low)); p.knee[i].set(s * 0.14, 0.6, -1);
        p.hand[i].set(s * lerp(0.15, 0.19, low), lerp(0.84, 0.945, low), lerp(-0.20, -0.40, low)); p.elbow[i].set(s, -0.75, 0.25); p.grip[i].set(-s * 0.95, 0.12, -0.3).normalize(); p.pole[i].set(s * 0.10, 0.20, 1).normalize();
      }
    } else if (act === 'sit') {
      p.P.set(0, 0.70, 0.18); e(0, 0.10, 0, p.q[0]); e(0, 0.16, 0, p.q[1]); e(0, 0.22 + br, 0, p.q[2]); e(look, 0.05, 0, p.q[3]);
      for (const i of [0, 1]) {
        const s = i ? 1 : -1;
        p.foot[i].set(s * 0.27, 0.27, -0.22); p.fq[i].identity(); p.knee[i].set(s * 0.22, 0.5, -1);
        p.hand[i].set(s * 0.33, 1.02, -0.47); p.elbow[i].set(s, -0.6, 0.4); p.grip[i].set(-s, 0.1, 0.1).normalize();
      }
    } else if (act === 'tarea') {
      // de pie ante un mostrador o un banco de trabajo: mira lo que hace, coge, aparta y vuelve
      const c = (t * 0.22) % 1, reach = smoothstep(0.55, 0.68, c) * (1 - smoothstep(0.82, 0.96, c)), sd = Math.floor(t * 0.22) % 2 ? 1 : -1; p.P.z += 0.02; e(reach * sd * 0.10, 0.05, 0, p.q[0]); e(reach * sd * 0.22, 0.10, 0, p.q[1]); e(reach * sd * 0.40, 0.16 + br, 0, p.q[2]); e(look + reach * sd * 0.50, 0.42 - 0.18 * reach, 0, p.q[3]);
      for (const i of [0, 1]) { const s = i ? 1 : -1, a = t * 2.4 + i * 2.2, r = reach * (s === sd ? 1 : 0); p.hand[i].set(s * (0.15 + 0.035 * Math.sin(a)) + r * sd * 0.22, 1.09 + 0.025 * Math.abs(Math.sin(a * 1.1)) + r * 0.14, -0.38 + 0.035 * Math.cos(a * 0.9) - r * 0.08); p.elbow[i].set(s * 0.7, -0.8, 0.5); p.grip[i].set(-s * 0.7, 0.1, -0.7).normalize(); }
    } else if (act === 'brazos') {
      e(hang * 0.05, 0.03, hang * 0.05, p.q[2]); for (const i of [0, 1]) { const s = i ? 1 : -1; p.hand[i].set(-s * 0.13, 1.19 + i * 0.045 + br, -0.235 - i * 0.045); p.elbow[i].set(s * 0.9, -0.55, 0.05); p.grip[i].set(-s, 0.12, -0.1).normalize(); }
    } else if (act === 'movil') {
      // mira la pantalla y de vez en cuando levanta la vista
      const up = smoothstep(0.25, 0.4, noise2(t * 0.16, 91)); p.q[3].multiply(_q0.setFromAxisAngle(XAX, -0.48 * (1 - up))); p.hand[1].set(0.07, 1.21 + br - 0.06 * up, -0.34); p.hand[0].set(-0.045 + 0.02 * Math.sin(t * 6) * (1 - up), 1.19 + br - 0.06 * up, -0.315); for (const i of [0, 1]) { const s = i ? 1 : -1; p.elbow[i].set(s * 0.75, -0.9, 0.25); p.grip[i].set(-s * 0.35, 0.85, -0.4).normalize(); }
    } else if (act === 'bolsillos') {
      for (const i of [0, 1]) { const s = i ? 1 : -1; p.hand[i].set(s * 0.215 + p.P.x * 0.8, 0.985 + br, -0.155); p.elbow[i].set(s * 0.95, -0.2, 0.45); p.grip[i].set(-s * 0.55, -0.45, -0.7).normalize(); }
    } else if (act === 'teclea' || act === 'come' || act === 'banco') {
      // silla con mesa: al teclado, comiendo o bebiendo; en un banco o sofá, recostado
      const k = act === 'teclea', n = act === 'banco', back = n ? -0.16 : 0.10 + 0.05 * noise2(t * 0.13, 31); p.P.set(0, 0.70, n ? 0.20 : 0.18); e(0, back * 0.5, 0, p.q[0]); e(look * 0.10, back, 0, p.q[1]); e(look * 0.25, back + 0.05 + br, 0, p.q[2]); e(look + 0.35 * noise2(t * 0.15, 21) * (k ? 0.4 : 1), (k ? 0.10 : 0.04) - back * 0.6, 0.05 * noise2(t * 0.3, 41), p.q[3]);
      const u = (t * 0.085 + this.seed * 0.13) % 1, sip = act === 'come' ? smoothstep(0.10, 0.19, u) * (1 - smoothstep(0.30, 0.39, u)) : 0, bite = act === 'come' ? Math.max(0, Math.sin(t * 1.25)) ** 2 * smoothstep(0.45, 0.5, u) * (1 - smoothstep(0.92, 0.97, u)) : 0;
      for (const i of [0, 1]) {
        const s = i ? 1 : -1; p.foot[i].set(s * (0.13 + i * 0.03), 0.27, (n ? -0.30 : -0.18) - i * 0.08); p.fq[i].identity(); p.knee[i].set(s * 0.15, 0.5, -1);
        if (k) p.hand[i].set(s * 0.10 + 0.012 * Math.sin(t * 7 + i), 1.045 + 0.010 * Math.abs(Math.sin(t * 9 + i * 1.7)), -0.44); else if (n) p.hand[i].set(s * 0.13, 0.84 + br * 0.4, -0.13); else p.hand[i].set(s * (0.16 + i * 0.03), 1.05, -0.43);
        if (i && sip) p.hand[1].lerp(_h.set(0.045, 1.43, -0.17), sip); if (i && bite) p.hand[1].lerp(_h.set(0.055, 1.38, -0.19), bite); p.elbow[i].set(s, -0.75, 0.25); p.grip[i].set(-s * 0.9, 0.15, -0.35).normalize();
      }
      if (sip) p.q[3].multiply(_q0.setFromAxisAngle(XAX, 0.20 * sip));
    } else if (act === 'mesa' || act === 'reposa') {
      // sentado a la mesa (antebrazos apoyados, gesticula al hablar) o en la cabina con las manos en los muslos
      const q = act === 'mesa', lean = q ? 0.10 + 0.07 * noise2(t * 0.11, 31) : 0.02, sway = 0.05 * noise2(t * 0.17, 37);
      p.P.set(0, 0.70, 0.18); e(sway, 0.04 + lean * 0.4, 0, p.q[0]); e(look * 0.10, 0.06 + lean, sway * 0.5, p.q[1]); e(look * 0.28, 0.08 + lean + br, 0, p.q[2]); e(look, 0.06 - lean + 0.05 * Math.max(0, Math.sin(t * 2.3)) * smoothstep(0.1, 0.35, noise2(t * 0.4, 73)), 0.05 * noise2(t * 0.3, 41), p.q[3]);
      for (const i of [0, 1]) {
        const s = i ? 1 : -1, g = q ? smoothstep(0.12, 0.45, noise2(t * 0.30 + i * 23, 53)) : 0;
        p.foot[i].set(s * (0.15 + i * 0.04), 0.27, -0.16 - i * 0.10); p.fq[i].identity(); p.knee[i].set(s * 0.16, 0.5, -1);
        if (q) p.hand[i].set(s * (0.13 + i * 0.05) + sway * 0.4, 1.045, -0.44 - i * 0.05).lerp(_h.set(s * (0.25 + 0.05 * Math.sin(t * 2.1 + i)), 1.22 + 0.06 * Math.sin(t * 2.9 + i * 2), -0.42 - 0.05 * Math.sin(t * 2.5)), g); else p.hand[i].set(s * 0.15, 0.80, -0.20);
        p.elbow[i].set(s, -0.75, 0.25); p.grip[i].set(-s * 0.95, 0.12, -0.3).normalize();
      }
    } else if (act === 'climb' && w.body) {
      // subir a un vehículo o ir sentado: mandan los apoyos; el torso se reparte la inclinación y la cabeza sigue mirando al frente
      const b = w.body, n = b.lean; p.P.copy(b.p); e(0, n * 0.62, 0, p.q[0]); e(look * 0.10, n * 0.92, 0, p.q[1]); e(look * 0.22, n * 1.08 + br, 0, p.q[2]); e(look, n * 0.42 + 0.03, 0, p.q[3]);
      for (const i of [0, 1]) {
        const s = i ? 1 : -1; p.foot[i].copy(b.foot[i]); p.fq[i].setFromAxisAngle(XAX, b.toe[i]); p.knee[i].set(s * 0.16, 0.35, -1); p.hand[i].copy(b.hand[i]); if (n < 0.2) p.hand[i].y += br;
        p.elbow[i].set(s * 0.8, -0.8, 0.5); p.grip[i].set(-s * 0.75, 0.25, -0.55).normalize();
      }
    } else if (act === 'ride') {
      // sobre la tabla: de lado a la marcha, rodillas flexionadas y brazos abiertos; `low` recoge más el cuerpo
      const c = 0.10 * low + Math.sin(t * 2.3) * 0.008; p.P.set(-0.02, 0.80 - c, 0.13 + c * 0.5); e(-0.22, 0.20, 0, p.q[0]); e(-0.34, 0.34 + c, 0, p.q[1]); e(-0.46, 0.42 + c + br, -0.03, p.q[2]); e(look, 0.12, 0, p.q[3]);
      for (const i of [0, 1]) { const s = i ? 1 : -1; p.foot[i].set(s * 0.26, 0.035, 0.0); p.fq[i].setFromAxisAngle(UP, -s * (i ? 0.05 : 0.26)); p.knee[i].set(s * 0.30, 0.1, -1); p.hand[i].set(s * (0.50 + 0.03 * Math.sin(t * 1.9 + i)), 0.98 - c + (i ? 0.05 : -0.02), i ? 0.02 : -0.26); p.elbow[i].set(s * 0.5, -0.8, 0.5); p.grip[i].set(-s * 0.2, 0.1, -1).normalize(); }
    } else if (act === 'lie' || act === 'hurt') {
      const h = act === 'hurt' ? 1 : 0; // herido: incorporado sobre un codo, se sujeta la pierna
      const pit = lerp(-1.50, -0.72, h);
      p.P.set(0, 0.150, 0); e(0, lerp(-1.52, -1.05, h), 0, p.q[0]); e(0, lerp(-1.50, -0.86, h), 0, p.q[1]); e(0, pit + br, 0, p.q[2]);
      e(look + Math.sin(t * 0.8) * 0.12, lerp(-1.36, -0.18, h) + Math.sin(t * 0.6) * 0.05, 0, p.q[3]);
      for (const i of [0, 1]) {
        const s = i ? 1 : -1, up = h * (i ? 1 : 0);
        p.foot[i].set(s * 0.13, lerp(0.135, 0.06, up), -0.86 + 0.24 * up); p.fq[i].setFromAxisAngle(UP, -s * 0.22).multiply(_q0.setFromAxisAngle(XAX, lerp(1.38, 0.72, up))); p.knee[i].set(s * 0.15, 1, -0.15);
        p.hand[i].set(s * 0.10, 0.36 + br, lerp(0.13, 0.0, 1)); p.elbow[i].set(s * 0.45, -0.8, 0.25); p.grip[i].set(-s * 0.9, 0.1, 0.3).normalize();
      }
      if (h) { p.hand[1].set(0.17, 0.37 + 0.01 * Math.sin(t * 2.2), -0.36); p.hand[0].set(-0.34, 0.09, 0.28); p.elbow[0].set(-0.8, 0.3, 0.8); }
    }
    this.origin.set(w.pos.x, w.pos.y, w.pos.z);
    p.turn(_q1.setFromAxisAngle(UP, -w.heading));
    if (w.tilt) p.turn(w.tilt);
    else if ((act === 'lie' || act === 'hurt') && Math.abs(w.pos.y - this.field.height(w.pos.x, w.pos.z, w.pos.y)) < 0.25) p.turn(_q1.setFromUnitVectors(UP, this.field.normal(w.pos.x, w.pos.z, _slope, 0.8))); // tumbado sigue la ladera
    if (w.hands) for (const i of [0, 1]) p.hand[i].lerp(_h.copy(w.hands[i]).sub(this.origin).divideScalar(K), w.hold ?? 1);
    // ---- apoyo fijo: el pie que pisa se queda clavado; el que vuela corrige hasta su sitio
    const free = !w.tilt && (act === 'stand' || act === 'talk' || act === 'shovel' || act === 'radio' || act === 'wave' || act === 'point' || act === 'tarea' || act === 'brazos' || act === 'movil' || act === 'bolsillos');
    for (const i of [0, 1]) {
      const g = this.grd[i], o = this.grd[1 - i], F = p.foot[i], X = this.origin.x + F.x * K, Z = this.origin.z + F.z * K;
      if (!free) { g.off.set(0, 0, 0); g.dy = 0; g.at.set(X, 0, Z); g.yaw = w.heading; g.down = false; g.step = 0; continue; }
      const u = (this.phase + (i ? 0.5 : 0)) % 1, walking = v > 0.22, stance = walking ? u < duty : g.step <= 0;
      if (stance) {
        if (!g.down) { g.at.set(X + g.off.x * K, 0, Z + g.off.z * K); g.yaw = w.heading + g.dy; g.down = true; }
        g.off.set((g.at.x - X) / K, 0, (g.at.z - Z) / K); g.dy = wrapAngle(g.yaw - w.heading);
        const L = Math.hypot(g.off.x, g.off.z), far = walking ? 0.30 : 0.10;
        if (L > 0.9) { g.off.set(0, 0, 0); g.dy = 0; g.down = false; }
        else if (!walking && (L > far || Math.abs(g.dy) > 0.34) && o.step <= 0) { g.step = 1; g.down = false; }
        else if (walking && L > far) { g.off.multiplyScalar(far / L); g.at.set(X + g.off.x * K, 0, Z + g.off.z * K); }
      } else {
        g.down = false;
        const k = Math.exp(-dt * (walking ? 13 : 11)); g.off.multiplyScalar(k); g.dy *= k;
        if (g.step > 0) { g.step = walking ? 0 : g.step - dt / 0.30; F.y += Math.sin(Math.PI * clamp01(g.step)) * 0.055; }
      }
      F.x += g.off.x; F.z += g.off.z; const a = clamp(g.dy, -0.7, 0.7); if (Math.abs(a) > 0.002) { _q0.setFromAxisAngle(UP, -a); p.fq[i].premultiply(_q0); p.knee[i].applyQuaternion(_q1.setFromAxisAngle(UP, -a * 0.6)); }
    }
    // los pies pisan el terreno real
    if (act !== 'lie' && act !== 'sit' && act !== 'mesa' && act !== 'reposa' && act !== 'silla' && act !== 'teclea' && act !== 'come' && act !== 'banco' && !w.tilt) for (const i of [0, 1]) p.foot[i].y += clamp((this.field.height(w.pos.x + p.foot[i].x * K, w.pos.z + p.foot[i].z * K, w.pos.y) - w.pos.y) / K, -0.35, 0.35);
    this.m.root.position.copy(this.origin);
    const on = act === 'silla' && (w.skis ?? true); this.solve(on, on);
  }

  reset() {
    for (const s of [this.lean, this.edge, this.twist, this.skiYaw, this.wedge, this.tuck, this.air, this.fall, this.look, this.pushW]) s.set(0);
    this.hip.set(0.86); this.pitch.set(0.2); this.idle.set(1);
    this.plant = [0, 0];
    this.up.set(0, 1, 0);
  }

  update(dt: number, p: SkierPhysics) {
    this.t += dt;
    const t = this.t, v = p.speed, m = this.m;
    const rail = p.mode === 'rail', ski = p.mode === 'ski' || rail, inAir = p.mode === 'air';
    if (p.crashed) { this.fallSide = p.side; this.fallYaw = this.roll = 0; }
    if (p.lie !== 'esquis' && (p.mode === 'fall' || p.mode === 'down' || p.mode === 'getup')) { this.ground(dt, p, p.lie); return; }

    // ---------- objetivos
    const lat = clamp(p.latAcc / 9.81, -1.35, 1.35);
    const lean = this.lean.step(rail ? p.lean * 0.42 : ski ? (Math.atan(lat) * 0.80 + p.edge * 0.10) * smoothstep(1.5, 7, v) + Math.cos(p.wobbleT * 7) * 0.34 * p.wobble * p.wobbleSide : p.steer * 0.10, dt);
    const fast = smoothstep(5, 9, v);
    const hockey = p.brake * fast, snow = p.brake * (1 - fast);
    const skiYaw = this.skiYaw.step(rail ? p.slide * 1.42 : ski ? p.stopSide * hockey * 1.12 : 0, dt);
    const wedge = this.wedge.step(ski ? snow : 0, dt);
    const edge = this.edge.step(rail ? -p.slide * 0.06 : ski ? lean * 1.12 + p.steer * 0.12 - p.stopSide * hockey * 0.52 : 0, dt);
    this.edgeAngle = edge;
    const tuckT = p.tuck * smoothstep(5.5, 9, v) * (ski ? 1 : 0.4);
    const tuck = this.tuck.step(tuckT, dt);
    const idle = this.idle.step(ski && v < 1.2 && !p.push ? 1 : 0, dt);
    const air = this.air.step(inAir ? 1 : 0, dt);
    const fall = clamp(this.fall.step(p.mode === 'fall' || p.mode === 'down' || (p.mode === 'getup' && p.rise < 0.99) ? 1 : 0, dt), 0, 1.05);
    // levantarse con esquís: se sienta sobre ellos, apoya la mano del monte, pasa el peso encima y estira las piernas
    const gu = p.mode === 'getup' ? p.rise : 0, fr0 = fall * (1 - smoothstep(0.10, 0.48, gu)), ff = fall * (1 - smoothstep(0.02, 0.40, gu)), fd = fall * (1 - smoothstep(0.42, 0.94, gu)), fh = smoothstep(0.03, 0.22, gu) * (1 - smoothstep(0.62, 0.84, gu)), calm = p.mode === 'down' ? noise2(t * 0.5, 61) * 0.16 : 0;
    const push = this.pushW.step(p.push > 0.05 ? 1 : 0, dt);
    // vibración del terreno: las piernas trabajan aunque el torso vaya quieto
    const chatter = noise2(p.pos.x * 0.8 + p.pos.z * 0.9, 3) * 0.022 * smoothstep(4, 16, v) * (ski ? 1 : 0) * (1.35 - p.groom * 0.8);
    const unweight = Math.abs(p.steer) < 0.35 && Math.abs(lean) > 0.18 ? 0.05 : 0; // extensión entre giro y giro
    // aceleración a lo largo: al frenar el cuerpo se carga adelante, al acelerar se queda un punto atrás
    const al = this.along.step(ski ? clamp((v - this.rideV) / Math.max(dt, 1e-3), -7, 5) : 0, dt); this.rideV = v;
    const ld = clamp(p.load - 1, -0.6, 1.4) * (ski ? 1 : 0);
    const hipT = -0.085 * ld * smoothstep(2, 7, v) + 0.80 + 0.075 * idle - 0.17 * tuck - 0.10 * Math.abs(lean) - 0.21 * p.crouch - 0.26 * p.impact * (inAir ? 0 : 1)
      - 0.08 * hockey - 0.06 * wedge + unweight - 0.04 * smoothstep(8, 20, v) - 0.12 * air * smoothstep(0.15, 0.5, p.airT) + 0.035 * Math.sin(this.stroke) * push;
    const hip = this.hip.step(hipT, dt) + chatter + Math.sin(t * 1.7) * 0.006 * idle;
    const pitch = this.pitch.step(0.44 - 0.27 * idle + 0.72 * tuck + 0.26 * p.crouch + 0.34 * p.impact + 0.08 * Math.abs(lean) + 0.1 * air + 0.075 * ld * smoothstep(2, 7, v) - clamp(al * 0.018, -0.09, 0.05)
      + push * (0.18 + 0.24 * Math.sin(this.stroke)), dt);
    // el torso mira valle abajo; las piernas giran por debajo
    const twist = this.twist.step(clamp(-p.yawRate * 0.34, -0.55, 0.55) * (1 - tuck), dt);
    const look = this.look.step(clamp(p.yawRate * 0.42, -0.6, 0.6) + (idle > 0.5 ? noise2(t * 0.22, 8) * 0.7 * idle : 0), dt);

    // ---------- marco de referencia
    const C = V().set(p.pos.x, p.pos.y, p.pos.z);
    m.root.position.copy(C); this.origin.copy(C);
    this.enter('ski', dt, 0.4);
    const pose = this.pose;
    pose.lift = 0.045;
    this.n.set(p.normal.x, p.normal.y, p.normal.z);
    const U = this.up.lerp(this.n.clone().lerp(UP, 0.42).normalize(), 1 - Math.exp(-9 * dt)).normalize().clone();
    this.fallYaw += dt * fall * this.fallSide * Math.min(5, v * 0.55);
    if (p.mode !== 'fall') this.fallYaw *= Math.exp(-2.2 * dt);
    const course = p.heading + this.fallYaw * fall;
    const F = V().set(Math.sin(course), 0, -Math.cos(course));
    F.addScaledVector(U, -F.dot(U)).normalize();
    const R = F.clone().cross(U).normalize();
    const rel = (f: number, r: number, u: number) => V().addScaledVector(F, f).addScaledVector(R, r).addScaledVector(U, u);

    // ---------- esquís
    const stance = 0.142 + 0.022 * smoothstep(5, 18, v) + 0.20 * wedge + 0.05 * Math.abs(lean) + 0.03 * hockey + (rail ? 0.11 * Math.abs(Math.sin(skiYaw)) : 0);
    const feet = pose.foot;
    const q = new THREE.Quaternion(), q2 = new THREE.Quaternion();
    for (const i of [0, 1]) {
      const s = i ? 1 : -1;
      const lead = 0.19 * Math.sin(lean) * s + 0.02 * s * idle;
      const yaw = skiYaw - s * wedge * 0.25 + (inAir ? s * 0.02 : 0);
      const f = F.clone().multiplyScalar(Math.cos(yaw)).addScaledVector(R, Math.sin(yaw));
      const off = rel(lead - Math.sin(skiYaw) * s * stance * 0.6, s * stance * Math.cos(skiYaw), 0);
      const w = C.clone().add(off);
      const nrm = this.field.normal(w.x, w.z, V(), 0.7);
      const gy = this.field.height(w.x, w.z);
      let roll = edge + (i ? 1 : -1) * wedge * -0.22;
      if (air > 0.01 || fall > 0.01) nrm.lerp(U, clamp01(air + ff)).normalize();
      w.y = lerp(gy, C.y + off.y, clamp01(air + (inAir || rail ? 1 : 0)));
      // recogida de piernas en el aire
      w.addScaledVector(U, 0.10 * air * smoothstep(0.1, 0.4, p.airT));
      w.addScaledVector(nrm, Math.abs(Math.sin(roll)) * 0.036 + 0.006);
      if (fall > 0.01) {
        // tumbado: los esquís se cruzan y se despegan de la nieve
        const wob = Math.sin(t * 9 + i * 2) * clamp01(v / 8) * 0.25;
        w.addScaledVector(R, -this.fallSide * 0.52 * ff).addScaledVector(F, s * (0.17 + calm) * ff).addScaledVector(U, (0.10 + (s === this.fallSide ? 0.16 : 0) + wob * 0.4) * ff);
        roll += (-this.fallSide * 1.05 + calm) * ff + wob;
        f.applyAxisAngle(U, (s * 0.35 + wob + calm) * ff).addScaledVector(U, (0.12 * s + wob * 0.5) * ff).normalize();
      }
      f.addScaledVector(nrm, -f.dot(nrm) * (1 - 0.7 * ff)).normalize();
      if (inAir || air > 0.05) f.addScaledVector(U, 0.10 * air).normalize();
      const r = f.clone().cross(nrm).normalize(), n2 = r.clone().cross(f);
      q.setFromRotationMatrix(_m.makeBasis(r, n2, f.clone().negate()));
      q.premultiply(q2.setFromAxisAngle(f, roll));
      feet[i].copy(w).sub(C);
      pose.fq[i].copy(q);
      const k = this.ski[i];
      k.pos.copy(w); k.fwd.copy(f); k.side.set(1, 0, 0).applyQuaternion(q);
    }

    // ---------- pelvis y columna
    const mid = feet[0].clone().add(feet[1]).multiplyScalar(0.5);
    const hipL = ANKLE + 0.045 + (hip - 0.165) * (LEG / 0.81);
    const back = 0.045 + (0.80 - Math.min(hip, 0.8)) * 0.62 + 0.05 * tuck;
    const P = mid.clone().addScaledVector(U, hipL * Math.cos(lean)).addScaledVector(R, Math.sin(lean) * hipL * 0.93 - p.stopSide * hockey * -0.10).addScaledVector(F, -back - 0.09 * hockey);
    if (fall > 0.01) {
      const down = U.clone().multiplyScalar(0.21 + 0.05 * Math.abs(Math.sin(t * 7)) * clamp01(v / 8) + 0.17 * smoothstep(0.12, 0.45, gu)).addScaledVector(R, this.fallSide * (0.08 + 0.10 * smoothstep(0.05, 0.3, gu) * (1 - smoothstep(0.35, 0.6, gu)))).addScaledVector(F, -0.05 - 0.13 * smoothstep(0.1, 0.42, gu));
      P.lerp(down, clamp01(fd));
    }
    const torsoYaw = twist + skiYaw * -0.05;
    const basis = (yaw: number, pit: number, roll: number) => {
      const a = new THREE.Quaternion().setFromRotationMatrix(_m.makeBasis(R, U, F.clone().negate()));
      return a.multiply(q2.setFromAxisAngle(FWD, roll)).multiply(new THREE.Quaternion().setFromAxisAngle(UP, -yaw)).multiply(new THREE.Quaternion().setFromAxisAngle(_x.set(1, 0, 0), -pit));
    };
    const fr = this.fallSide * (1.32 * fr0 + 0.30 * fh), fb = fr0 + 0.9 * smoothstep(0.15, 0.45, gu) * (1 - smoothstep(0.5, 0.92, gu));
    const qP = basis(torsoYaw * 0.35 + skiYaw * 0.55, pitch * 0.62, lean * 0.66 + fr);
    const qS = basis(torsoYaw * 0.7 + skiYaw * 0.22, pitch * 0.92, lean * 0.30 + fr);
    const breathe = Math.sin(t * 1.7) * 0.012 * (0.4 + idle);
    const qC = basis(torsoYaw + push * 0, pitch * 1.18 + breathe + 0.35 * fb, lean * 0.04 + fr * (1 - 0.35 * (p.mode === 'down' ? 1 : 0)));
    pose.P.copy(P); pose.q[0].copy(qP); pose.q[1].copy(qS); pose.q[2].copy(qC);
    // la cabeza se mantiene nivelada y se adelanta a la curva
    pose.q[3].copy(basis(look, lerp(0.10, 0.02, idle) + 0.12 * tuck + 0.3 * fr0 + calm, lean * 0.05 + fr * (p.mode === 'down' ? 0.45 : 0.8)));
    for (const i of [0, 1]) {
      const s = i ? 1 : -1;
      pose.knee[i].set(0, 0, -1).applyQuaternion(pose.fq[i]).addScaledVector(R, Math.sin(lean) * 0.5 - s * wedge * 0.3 + s * 0.08);
    }
    const ch = SP.clone().applyQuaternion(qP).add(P).add(CH.clone().applyQuaternion(qS));

    // ---------- clavada de bastón al iniciar cada giro
    const dir = Math.sign(p.steer);
    if (ski && v > 4 && Math.abs(p.steer) > 0.25 && dir !== this.plantArmed && tuck < 0.4 && !hockey) {
      this.plant[dir > 0 ? 1 : 0] = 1;
      this.plantArmed = dir;
    }
    if (Math.abs(p.steer) < 0.08) this.plantArmed = 0;
    if (push > 0.05) this.stroke += dt * 5.4;

    // ---------- brazos y bastones
    const qA = basis(torsoYaw + look * 0.15, pitch * 0.35 + 0.35 * fb, lean * 0.3 + fr);
    for (const i of [0, 1]) {
      const s = i ? 1 : -1;
      this.plant[i] = Math.max(0, this.plant[i] - dt / 0.55);
      const pl = Math.sin(Math.PI * clamp01(this.plant[i])) ;
      const bounce = this.handY[i].step((p.impact - 0.2 * Math.abs(p.latAcc) / 20) * -0.12 + chatter * 1.4 + p.wobble * (0.26 + 0.16 * Math.sin(p.wobbleT * 7 + i * 3.1)) + air * (0.14 + 0.05 * Math.sin(t * 3 + i)), dt);
      const shd = ch.clone().add(LIMB[i].shd.clone().applyQuaternion(qC));
      const st = Math.sin(this.stroke), stF = push * (1 - tuck);
      const bal = clamp(lean * s, -1, 1); // brazo exterior algo más alto y abierto
      const tgt = V().set(
        s * (0.17 + 0.05 * idle * -1 - 0.10 * tuck + 0.09 * air - bal * 0.05 + 0.03 * hockey),
        -0.30 - 0.03 * idle + 0.09 * tuck + 0.05 * pl - bal * 0.07 + bounce - stF * (0.02 - 0.16 * st),
        -(0.36 - 0.13 * idle + 0.13 * tuck + 0.13 * pl) + stF * (-0.02 - 0.34 * st + 0.10),
      );
      if (fall > 0.01) tgt.lerp(_x.set(s * 0.35, 0.18 + 0.16 * Math.sin(t * 8 + i * 2) * clamp01(v / 6) + calm * 0.5, -0.28), clamp01(fr0));
      const hd = shd.clone().add(tgt.applyQuaternion(qA));
      if (fh > 0.01 && s === this.fallSide) { const X = C.x + R.x * s * 0.50 + F.x * 0.10, Z = C.z + R.z * s * 0.50 + F.z * 0.10; hd.lerp(_x.set(X - C.x, this.field.height(X, Z) + 0.07 - C.y, Z - C.z), fh); } // mano en la nieve
      const eh = V().set(s * lerp(0.85, 0.35, tuck), -0.75, 0.55).applyQuaternion(qA);
      pose.elbow[i].copy(eh);
      pose.hand[i].copy(hd);
      // bastón: arrastra hacia atrás con la velocidad, vertical al clavar o en parado
      const trail = clamp01(smoothstep(1, 9, v) * (1 - pl) + tuck) * (1 - idle);
      const pd = V().addScaledVector(F, lerp(0.10, -0.78, trail) + pl * 0.35 - stF * 0.45).addScaledVector(U, lerp(-1, lerp(-0.62, -0.16, tuck), trail)).addScaledVector(R, s * (0.10 + 0.10 * air) + lean * 0.12);
      if (fall > 0.01) pd.lerp(V().addScaledVector(R, s * 0.8).addScaledVector(F, 0.5).addScaledVector(U, 0.05), clamp01(Math.max(fr0, s === this.fallSide ? fh : 0)));
      pd.normalize();
      const grip = hd;
      // la punta nunca atraviesa la nieve
      const tip = grip.clone().addScaledVector(pd, 1.1).add(C), g = this.field.height(tip.x, tip.z) - 0.05;
      if (tip.y < g) {
        tip.y = g;
        pd.copy(tip).sub(C).sub(grip).normalize();
      }
      pose.pole[i].copy(pd).negate();
      pose.grip[i].copy(pose.pole[i]);
      if (this.tow && fall < 0.3) {
        // camilla: puños en los tiradores, brazos atrás y abajo
        pose.hand[i].copy(this.tow[i]).sub(C);
        pose.elbow[i].copy(R).multiplyScalar(s * 0.8).addScaledVector(U, -0.1).addScaledVector(F, -0.7);
        pose.grip[i].copy(F).addScaledVector(U, 0.5).normalize();
      }
    }
    this.held(this.pose); this.solve([!p.lost[0], !p.lost[1]], this.poles && !this.tow && !p.lostPoles);
  }
  private roll = 0; private raw = new Float32Array(ROW); private limb = [0, 0, 0, 0].map((_, i) => i * 7.3);
  /** Sin esquís: rueda, queda tendido y se levanta con una captura de movimiento real. */
  private ground(dt: number, p: SkierPhysics, lie: Clip) {
    const t = this.t, v = p.speed, r = row(lie, p.rise, this.raw), o = this.pose, loose = p.mode === 'fall' ? clamp01(v / 7) : 0, still = p.mode === 'down' ? 1 : 0; this.fall.set(0);
    this.enter('suelo' + lie, dt, this.mode.startsWith("suelo") ? 1.3 : 0.6); this.m.root.position.set(p.pos.x, p.pos.y, p.pos.z); this.origin.copy(this.m.root.position); o.lift = 0;
    const v3 = (k: number, a: THREE.Vector3) => a.set(r[k], r[k + 1], r[k + 2]), q4 = (k: number, a: THREE.Quaternion) => a.set(r[k], r[k + 1], r[k + 2], r[k + 3]).normalize();
    v3(0, o.P); for (let i = 0; i < 4; i++) q4(3 + i * 4, o.q[i]);
    for (const i of [0, 1]) { const k = 19 + i * 19; v3(k, o.foot[i]); q4(k + 3, o.fq[i]); v3(k + 7, o.knee[i]); v3(k + 10, o.hand[i]); v3(k + 13, o.elbow[i]); v3(k + 16, o.grip[i]); o.pole[i].copy(UP); }
    // el cuerpo con ropa abulta más que el actor
    const low = 1 - smoothstep(0.35, 0.8, o.P.y); o.P.y += 0.035 * low;
    // brazos y piernas acusan el golpe mientras resbala; en el suelo se mueve un poco: respira, recoge una pierna, busca apoyo con la mano
    for (const i of [0, 1]) { const a = this.limb[i], b = this.limb[i + 2];
      o.hand[i].x += loose * 0.22 * Math.sin(t * 7 + a) + still * 0.05 * noise2(t * 0.7, a); o.hand[i].y += loose * 0.20 * Math.abs(Math.sin(t * 8.3 + a)) + still * 0.06 * Math.max(0, noise2(t * 0.6, a + 3)); o.hand[i].z += still * 0.07 * noise2(t * 0.5, a + 9);
      o.foot[i].y += loose * 0.24 * Math.abs(Math.sin(t * 6.4 + b)); o.foot[i].z += loose * 0.16 * Math.sin(t * 5.7 + b) + still * 0.10 * noise2(t * 0.45, b); }
    o.q[3].multiply(_q0.setFromAxisAngle(UP, still * 0.35 * noise2(t * 0.4, 83))); o.q[2].multiply(_q0.setFromAxisAngle(XAX, still * 0.03 * Math.sin(t * 2.1)));
    // rueda sobre sí mismo cuando va deprisa
    this.roll += dt * loose * this.fallSide * 4.6; if (p.mode !== 'fall') { const to = Math.round(this.roll / (Math.PI * 2)) * Math.PI * 2; this.roll += (to - this.roll) * Math.min(1, dt * 5); }
    const axis = _h.set(r[0] - (o.foot[0].x + o.foot[1].x) / 2, 0, r[2] - (o.foot[0].z + o.foot[1].z) / 2); if (axis.lengthSq() < 0.05) axis.set(0, 0, 1); const turn = Math.abs(Math.sin(this.roll / 2)); if (Math.abs(this.roll) > 0.01) { o.P.y -= 0.16; for (const i of [0, 1]) { o.hand[i].y -= 0.16; o.foot[i].y -= 0.16; } o.turn(_q0.setFromAxisAngle(axis.normalize(), this.roll).clone()); o.P.y += 0.16 + 0.07 * turn; for (const i of [0, 1]) { o.hand[i].y += 0.16 + 0.07 * turn; o.foot[i].y += 0.16 + 0.07 * turn; } }
    // rumbo y ladera: tumbado sigue la pendiente, de pie solo los apoyos
    o.turn(_q0.setFromAxisAngle(UP, -p.heading).clone()); const n = this.n.set(p.normal.x, p.normal.y, p.normal.z); o.turn(_q1.identity().slerp(_q0.setFromUnitVectors(UP, n), low).clone());
    const gy = (a: THREE.Vector3) => this.field.height(p.pos.x + a.x, p.pos.z + a.z) - p.pos.y;
    for (const i of [0, 1]) { const g = gy(o.foot[i]), h = gy(o.hand[i]); o.foot[i].y = Math.max(o.foot[i].y + g * (1 - low), g + 0.01); o.hand[i].y = Math.max(o.hand[i].y + h * (1 - low), h + 0.06); } o.P.y = Math.max(o.P.y, gy(o.P) + 0.15);
    for (const k of this.ski) k.pos.copy(this.origin);
    this.held(o); this.solve(false, this.poles && !p.lostPoles);
  }
}
