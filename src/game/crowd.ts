/**
 * Choques entre personas: jugador, visitantes, equipos y motos. Cada contacto se resuelve con la velocidad relativa, el ángulo y
 * las masas; de ahí sale si es un roce, un desequilibrio, una caída o un accidente. Nadie atraviesa a nadie.
 */
export interface Body {
  x: number; y: number; z: number; vx: number; vz: number; r: number; /** kg */ m: number;
  /** recibe el cambio de velocidad y la velocidad de cierre del golpe */ hit?: (dvx: number, dvz: number, closing: number, other: Body) => void;
  /** se aparta sin golpe */ shift?: (dx: number, dz: number) => void; who?: unknown; /** cargan y suben a alguien: no se les empuja */ fixed?: boolean;
}
export interface Contact { a: Body; b: Body; closing: number; x: number; z: number }
const E = 0.12;

/** Un paso. `dt` sirve para no saltarse a quien se cruza deprisa entre dos fotogramas. */
export function collide(list: Body[], dt: number, out: Contact[] = []): Contact[] {
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j], R = a.r + b.r; let dx = b.x - a.x, dz = b.z - a.z; if (Math.abs(a.y - b.y) > 1.7 || Math.abs(dx) > 4 || Math.abs(dz) > 4) continue;
    const vx = b.vx - a.vx, vz = b.vz - a.vz, v2 = vx * vx + vz * vz, now = dx * dx + dz * dz;
    // punto de mayor cercanía dentro del último paso
    const px = dx - vx * dt, pz = dz - vz * dt, back = v2 > 1e-4 && px * px + pz * pz > R * R ? Math.max(0, Math.min(dt, (dx * vx + dz * vz) / v2)) : 0, cx = dx - vx * back, cz = dz - vz * back, d2 = cx * cx + cz * cz; if (Math.min(now, d2) >= R * R) continue;
    if (back > 0) { // se busca cuándo se tocaron: la normal es la de ese instante
      const q = (dx * vx + dz * vz) / v2, s = q + Math.sqrt(Math.max(0, (R * R - (now - q * q * v2)) / v2)), t = Math.min(s, dt); dx -= vx * t; dz -= vz * t;
    }
    let d = Math.hypot(dx, dz); if (d < 1e-4) { dx = 1; dz = 0; d = 1; } const nx = dx / d, nz = dz / d, wa = a.fixed ? 0 : 1 / a.m, wb = b.fixed ? 0 : 1 / b.m, w = wa + wb; if (!w) continue;
    const gap = R - Math.hypot(b.x - a.x, b.z - a.z), pass = (b.x - a.x) * nx + (b.z - a.z) * nz, push = pass < 0 ? R - pass : Math.max(0, gap);
    if (push > 0) { const k = push * 1.01 / w; a.shift?.(-nx * k * wa, -nz * k * wa); b.shift?.(nx * k * wb, nz * k * wb); }
    const vn = vx * nx + vz * nz; if (vn >= -0.05) continue; const J = (-(1 + E) * vn) / w;
    // el roce entre ropas arrastra un poco de lado
    const tx = vx - vn * nx, tz = vz - vn * nz, tl = Math.hypot(tx, tz), F = tl > 0.1 ? Math.min(0.22 * J, tl * 0.35 / w) / tl : 0;
    a.hit?.((-nx * J + tx * F) * wa, (-nz * J + tz * F) * wa, -vn, b); b.hit?.((nx * J - tx * F) * wb, (nz * J - tz * F) * wb, -vn, a); out.push({ a, b, closing: -vn, x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 });
  }
  return out;
}

/** Qué le pasa a alguien a pie con ese empujón. */
export const onFoot = (dv: number): 'roza' | 'tropieza' | 'cae' => (dv < 0.9 ? 'roza' : dv < 2.3 ? 'tropieza' : 'cae');
/** Gravedad según la velocidad de cierre: 0 se levanta solo, 1 hace falta ayuda, 2 emergencia. */
export const severity = (closing: number, motor = false): 0 | 1 | 2 => (closing > (motor ? 9 : 14) ? 2 : closing > (motor ? 5 : 8.5) ? 1 : 0);
