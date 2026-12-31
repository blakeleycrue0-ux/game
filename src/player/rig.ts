/**
 * Animación procedural: la pose nace de la física (inclinación, canto, impacto, frenada…)
 * pasa por muelles y se resuelve con IK. No hay clips que cortar: todo fluye de un estado a otro.
 */
import * as THREE from 'three';
import { clamp, clamp01, lerp, smoothstep, Spring } from '../core/math';
import { noise2 } from '../core/noise';
import { FOREARM, J, SHIN, THIGH, UPARM, type BoneName, type SkierModel } from './skier';
import type { SkierPhysics } from './physics';
import type { HeightField } from '../world/terrain';

const V = () => new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** Cuaternión que lleva (dir0, hint0) a (dir, hint). */
const _m = new THREE.Matrix4(), _x = V(), _y = V(), _z = V(), _q0 = new THREE.Quaternion();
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
/** IK de dos huesos: devuelve la articulación intermedia. */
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

const FWD = new THREE.Vector3(0, 0, -1);

export class Rig {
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

  constructor(private m: SkierModel, private field: HeightField) {}

  reset() {
    for (const s of [this.lean, this.edge, this.twist, this.skiYaw, this.wedge, this.tuck, this.air, this.fall, this.look, this.pushW]) s.set(0);
    this.hip.set(0.86); this.pitch.set(0.2); this.idle.set(1);
    this.plant = [0, 0];
    this.up.set(0, 1, 0);
  }

  update(dt: number, p: SkierPhysics) {
    this.t += dt;
    const t = this.t, v = p.speed, m = this.m;
    const ski = p.mode === 'ski', inAir = p.mode === 'air';
    if (p.crashed) { this.fallSide = Math.random() < 0.5 ? -1 : 1; this.fallYaw = 0; }

    // ---------- objetivos
    const lat = clamp(p.latAcc / 9.81, -1.35, 1.35);
    const lean = this.lean.step(ski ? Math.atan(lat) * 0.86 * smoothstep(1.5, 7, v) : p.steer * 0.12, dt);
    const fast = smoothstep(5, 9, v);
    const hockey = p.brake * fast, snow = p.brake * (1 - fast);
    const skiYaw = this.skiYaw.step(ski ? p.stopSide * hockey * 1.12 : 0, dt);
    const wedge = this.wedge.step(ski ? snow : 0, dt);
    const edge = this.edge.step(ski ? lean * 1.12 + p.steer * 0.12 - p.stopSide * hockey * 0.52 : 0, dt);
    this.edgeAngle = edge;
    const tuckT = p.tuck * smoothstep(5.5, 9, v) * (ski ? 1 : 0.4);
    const tuck = this.tuck.step(tuckT, dt);
    const idle = this.idle.step(ski && v < 1.2 && !p.push ? 1 : 0, dt);
    const air = this.air.step(inAir ? 1 : 0, dt);
    const fall = clamp(this.fall.step(p.mode === 'fall' ? 1 : 0, dt), 0, 1.05);
    const push = this.pushW.step(p.push > 0.05 ? 1 : 0, dt);
    // vibración del terreno: las piernas trabajan aunque el torso vaya quieto
    const chatter = noise2(p.pos.x * 0.8 + p.pos.z * 0.9, 3) * 0.022 * smoothstep(4, 16, v) * (ski ? 1 : 0) * (1.35 - p.groom * 0.8);
    const unweight = Math.abs(p.steer) < 0.35 && Math.abs(lean) > 0.18 ? 0.05 : 0; // extensión entre giro y giro
    const hipT = 0.80 + 0.075 * idle - 0.17 * tuck - 0.10 * Math.abs(lean) - 0.21 * p.crouch - 0.26 * p.impact * (inAir ? 0 : 1)
      - 0.08 * hockey - 0.06 * wedge + unweight - 0.04 * smoothstep(8, 20, v) - 0.12 * air * smoothstep(0.15, 0.5, p.airT) + 0.035 * Math.sin(this.stroke) * push;
    const hip = this.hip.step(hipT, dt) + chatter + Math.sin(t * 1.7) * 0.006 * idle;
    const pitch = this.pitch.step(0.44 - 0.27 * idle + 0.72 * tuck + 0.26 * p.crouch + 0.34 * p.impact + 0.08 * Math.abs(lean) + 0.1 * air
      + push * (0.18 + 0.24 * Math.sin(this.stroke)), dt);
    // el torso mira valle abajo; las piernas giran por debajo
    const twist = this.twist.step(clamp(-p.yawRate * 0.26, -0.45, 0.45) * (1 - tuck), dt);
    const look = this.look.step(clamp(p.yawRate * 0.42, -0.6, 0.6) + (idle > 0.5 ? noise2(t * 0.22, 8) * 0.7 * idle : 0), dt);

    // ---------- marco de referencia
    const C = V().set(p.pos.x, p.pos.y, p.pos.z);
    m.root.position.copy(C);
    this.n.set(p.normal.x, p.normal.y, p.normal.z);
    const U = this.up.lerp(this.n.clone().lerp(UP, 0.42).normalize(), 1 - Math.exp(-9 * dt)).normalize().clone();
    this.fallYaw += dt * fall * this.fallSide * Math.min(5, v * 0.55);
    const course = p.heading + this.fallYaw * fall;
    const F = V().set(Math.sin(course), 0, -Math.cos(course));
    F.addScaledVector(U, -F.dot(U)).normalize();
    const R = F.clone().cross(U).normalize();
    const rel = (f: number, r: number, u: number) => V().addScaledVector(F, f).addScaledVector(R, r).addScaledVector(U, u);

    // ---------- esquís
    const stance = 0.142 + 0.022 * smoothstep(5, 18, v) + 0.20 * wedge + 0.05 * Math.abs(lean) + 0.03 * hockey;
    const feet: THREE.Vector3[] = [];
    const q = new THREE.Quaternion(), q2 = new THREE.Quaternion();
    for (const i of [0, 1]) {
      const s = i ? 1 : -1;
      const lead = 0.15 * Math.sin(lean) * s + 0.02 * s * idle;
      const yaw = skiYaw - s * wedge * 0.25 + (inAir ? s * 0.02 : 0);
      const f = F.clone().multiplyScalar(Math.cos(yaw)).addScaledVector(R, Math.sin(yaw));
      const off = rel(lead - Math.sin(skiYaw) * s * stance * 0.6, s * stance * Math.cos(skiYaw), 0);
      const w = C.clone().add(off);
      const nrm = this.field.normal(w.x, w.z, V(), 0.7);
      const gy = this.field.height(w.x, w.z);
      let roll = edge + (i ? 1 : -1) * wedge * -0.22;
      if (air > 0.01 || fall > 0.01) nrm.lerp(U, clamp01(air + fall)).normalize();
      w.y = lerp(gy, C.y + off.y, clamp01(air + (inAir ? 1 : 0)));
      // recogida de piernas en el aire
      w.addScaledVector(U, 0.10 * air * smoothstep(0.1, 0.4, p.airT));
      w.addScaledVector(nrm, Math.abs(Math.sin(roll)) * 0.036 + 0.006);
      if (fall > 0.01) {
        // tumbado: los esquís se cruzan y se despegan de la nieve
        const wob = Math.sin(t * 9 + i * 2) * clamp01(v / 8) * 0.25;
        w.addScaledVector(R, -this.fallSide * 0.52 * fall).addScaledVector(F, s * 0.17 * fall).addScaledVector(U, (0.10 + (s === this.fallSide ? 0.16 : 0) + wob * 0.4) * fall);
        roll += -this.fallSide * 1.05 * fall + wob;
        f.applyAxisAngle(U, (s * 0.35 + wob) * fall).addScaledVector(U, (0.12 * s + wob * 0.5) * fall).normalize();
      }
      f.addScaledVector(nrm, -f.dot(nrm) * (1 - 0.7 * fall)).normalize();
      if (inAir || air > 0.05) f.addScaledVector(U, 0.10 * air).normalize();
      const r = f.clone().cross(nrm).normalize(), n2 = r.clone().cross(f);
      q.setFromRotationMatrix(_m.makeBasis(r, n2, f.clone().negate()));
      q.premultiply(q2.setFromAxisAngle(f, roll));
      const foot = m.feet[i];
      foot.position.copy(w).sub(C);
      foot.quaternion.copy(q);
      feet.push(foot.position.clone());
      const k = this.ski[i];
      k.pos.copy(w); k.fwd.copy(f); k.side.set(1, 0, 0).applyQuaternion(q);
    }

    // ---------- pelvis y columna
    const mid = feet[0].clone().add(feet[1]).multiplyScalar(0.5);
    const back = 0.045 + (0.80 - Math.min(hip, 0.8)) * 0.62 + 0.05 * tuck;
    const P = mid.clone().addScaledVector(U, hip * Math.cos(lean)).addScaledVector(R, Math.sin(lean) * hip * 0.93 - p.stopSide * hockey * -0.10).addScaledVector(F, -back - 0.09 * hockey);
    if (fall > 0.01) {
      const down = U.clone().multiplyScalar(0.21 + 0.05 * Math.abs(Math.sin(t * 7)) * clamp01(v / 8)).addScaledVector(R, this.fallSide * 0.08).addScaledVector(F, -0.05);
      P.lerp(down, clamp01(fall));
    }
    const torsoYaw = twist + skiYaw * -0.05;
    const basis = (yaw: number, pit: number, roll: number) => {
      const a = new THREE.Quaternion().setFromRotationMatrix(_m.makeBasis(R, U, F.clone().negate()));
      return a.multiply(q2.setFromAxisAngle(FWD, roll)).multiply(new THREE.Quaternion().setFromAxisAngle(UP, -yaw)).multiply(new THREE.Quaternion().setFromAxisAngle(_x.set(1, 0, 0), -pit));
    };
    const fr = this.fallSide * 1.32 * fall;
    const qP = basis(torsoYaw * 0.35 + skiYaw * 0.55, pitch * 0.62, lean * 0.62 + fr);
    const qS = basis(torsoYaw * 0.7 + skiYaw * 0.22, pitch * 0.92, lean * 0.40 + fr);
    const breathe = Math.sin(t * 1.7) * 0.012 * (0.4 + idle);
    const qC = basis(torsoYaw + push * 0, pitch * 1.18 + breathe + 0.35 * fall, lean * 0.24 + fr);
    const B = m.bones;
    const set = (b: BoneName, pos: THREE.Vector3, rot: THREE.Quaternion) => { B[b].position.copy(pos); B[b].quaternion.copy(rot); };
    const sp = P.clone().add(V().set(0, J.spineY - J.hipY, 0).applyQuaternion(qP));
    const ch = sp.clone().add(V().set(0, J.chestY - J.spineY, 0).applyQuaternion(qS));
    const he = ch.clone().add(V().set(0, J.neckY - J.chestY, 0).applyQuaternion(qC));
    set('pelvis', P, qP); set('spine', sp, qS); set('chest', ch, qC);
    // la cabeza se mantiene nivelada y se adelanta a la curva
    set('head', he, basis(look, lerp(0.10, 0.02, idle) + 0.12 * tuck + 0.3 * fall, lean * 0.12 + fr * 0.8));

    // ---------- piernas
    for (const i of [0, 1]) {
      const s = i ? 1 : -1, S = i ? 'R' : 'L';
      const h = P.clone().add(V().set(s * J.hipX, 0, 0).applyQuaternion(qP));
      const foot = m.feet[i];
      const an = foot.position.clone().add(V().set(0, J.ankleY + 0.035, 0.0).applyQuaternion(foot.quaternion));
      const kneeDir = V().set(0, 0, -1).applyQuaternion(foot.quaternion).addScaledVector(R, Math.sin(lean) * 0.5 - s * wedge * 0.3 + s * 0.08);
      const kn = joint(h, an, THIGH, SHIN, kneeDir, V());
      const th = kn.clone().sub(h), sh = an.clone().sub(kn);
      set(('thigh' + S) as BoneName, h, orient(V().set(s * (J.kneeX - J.hipX), J.kneeY - J.hipY, 0), FWD, th, kneeDir, new THREE.Quaternion()));
      set(('shin' + S) as BoneName, kn, orient(V().set(s * (J.ankleX - J.kneeX), J.ankleY - J.kneeY, 0), FWD, sh, kneeDir, new THREE.Quaternion()));
    }

    // ---------- clavada de bastón al iniciar cada giro
    const dir = Math.sign(p.steer);
    if (ski && v > 4 && Math.abs(p.steer) > 0.25 && dir !== this.plantArmed && tuck < 0.4 && !hockey) {
      this.plant[dir > 0 ? 1 : 0] = 1;
      this.plantArmed = dir;
    }
    if (Math.abs(p.steer) < 0.08) this.plantArmed = 0;
    if (push > 0.05) this.stroke += dt * 5.4;

    // ---------- brazos y bastones
    const qA = basis(torsoYaw + look * 0.15, pitch * 0.35 + 0.35 * fall, lean * 0.3 + fr);
    for (const i of [0, 1]) {
      const s = i ? 1 : -1, S = i ? 'R' : 'L';
      this.plant[i] = Math.max(0, this.plant[i] - dt / 0.55);
      const pl = Math.sin(Math.PI * clamp01(this.plant[i])) ;
      const bounce = this.handY[i].step((p.impact - 0.2 * Math.abs(p.latAcc) / 20) * -0.12 + chatter * 1.4 + air * (0.14 + 0.05 * Math.sin(t * 3 + i)), dt);
      const shd = ch.clone().add(V().set(s * J.shX, J.shY - J.chestY, 0).applyQuaternion(qC));
      const st = Math.sin(this.stroke), stF = push * (1 - tuck);
      const bal = clamp(lean * s, -1, 1); // brazo exterior algo más alto y abierto
      const tgt = V().set(
        s * (0.17 + 0.05 * idle * -1 - 0.10 * tuck + 0.09 * air - bal * 0.05 + 0.03 * hockey),
        -0.30 - 0.03 * idle + 0.09 * tuck + 0.05 * pl - bal * 0.07 + bounce - stF * (0.02 - 0.16 * st),
        -(0.36 - 0.13 * idle + 0.13 * tuck + 0.13 * pl) + stF * (-0.02 - 0.34 * st + 0.10),
      );
      if (fall > 0.01) tgt.lerp(_x.set(s * 0.35, 0.18 + 0.16 * Math.sin(t * 8 + i * 2) * clamp01(v / 6), -0.28), clamp01(fall));
      const hd = shd.clone().add(tgt.applyQuaternion(qA));
      const eh = V().set(s * lerp(0.85, 0.35, tuck), -0.75, 0.55).applyQuaternion(qA);
      const el = joint(shd, hd, UPARM, FOREARM, eh, V());
      const d0 = V().set(s * (J.elX - J.shX), J.elY - J.shY, 0), d1 = V().set(s * (J.haX - J.elX), J.haY - J.elY, 0);
      set(('uarm' + S) as BoneName, shd, orient(d0, _z.set(0, 0, 1).clone(), el.clone().sub(shd), eh, new THREE.Quaternion()));
      const fa = hd.clone().sub(el), qF = orient(d1, V().set(0, 0, 1), fa, eh, new THREE.Quaternion());
      set(('farm' + S) as BoneName, el, qF);
      const hand = m.hands[i];
      hand.position.copy(hd);
      frame(fa.clone().negate(), F, hand.quaternion);
      // bastón: arrastra hacia atrás con la velocidad, vertical al clavar o en parado
      const trail = clamp01(smoothstep(1, 9, v) * (1 - pl) + tuck) * (1 - idle);
      const pd = V().addScaledVector(F, lerp(0.10, -0.78, trail) + pl * 0.35 - stF * 0.45).addScaledVector(U, lerp(-1, lerp(-0.62, -0.16, tuck), trail)).addScaledVector(R, s * (0.10 + 0.10 * air) + lean * 0.12);
      if (fall > 0.01) pd.lerp(V().addScaledVector(R, s * 0.8).addScaledVector(F, 0.5).addScaledVector(U, 0.05), clamp01(fall));
      pd.normalize();
      const pole = m.poles[i];
      const grip = hd.clone().add(V().set(0, -0.052, -0.012).applyQuaternion(hand.quaternion));
      // la punta nunca atraviesa la nieve
      const tip = grip.clone().addScaledVector(pd, 1.1).add(C), g = this.field.height(tip.x, tip.z) - 0.05;
      if (tip.y < g) {
        tip.y = g;
        pd.copy(tip).sub(C).sub(grip).normalize();
      }
      pole.position.copy(grip);
      frame(pd.negate(), F, pole.quaternion);
    }
    void FWD;
  }
}
