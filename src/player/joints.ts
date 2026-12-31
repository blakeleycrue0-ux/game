/** Generado por tools/patroller.py. Pose de reposo (m), mirando a -Z, derecha = +X. */
export const BONES = ["pelvis", "spine", "chest", "head", "thighL", "shinL", "footL", "uarmL", "farmL", "handL", "thighR", "shinR", "footR", "uarmR", "farmR", "handR", "skiL", "skiR", "poleL", "poleR"] as const;
export type BoneName = (typeof BONES)[number];
type V3 = [number, number, number];
export const REST: Record<string, V3> = {"pelvis": [0.0, 0.995, 0.0534], "spine": [0.0, 1.0911, 0.0756], "chest": [0.0, 1.2269, 0.0744], "head": [0.0, 1.6066, 0.03], "thighL": [-0.113, 0.995, 0.0534], "shinL": [-0.1571, 0.5563, 0.0178], "footL": [-0.2022, 0.1085, 0.03], "uarmL": [-0.1938, 1.4751, 0.0274], "farmL": [-0.3658, 1.2778, 0.0297], "handL": [-0.5027, 1.1476, -0.1635], "thighR": [0.113, 0.995, 0.0534], "shinR": [0.1571, 0.5563, 0.0178], "footR": [0.2022, 0.1085, 0.03], "uarmR": [0.1938, 1.4751, 0.0274], "farmR": [0.3658, 1.2778, 0.0297], "handR": [0.5027, 1.1476, -0.1635]};
/** Agarre: centro del tubo, eje (hacia el pulgar), dirección de los nudillos y normal de la palma. */
export const GRIP: Record<'L' | 'R', { c: V3; ax: V3; d: V3; pn: V3 }> = {"L": {"c": [-0.5318, 1.0638, -0.2523], "ax": [0.3811, 0.4497, -0.8078], "d": [-0.4348, -0.4673, -0.7698], "pn": [0.7466, -0.665, -0.018]}, "R": {"c": [0.5318, 1.0638, -0.2523], "ax": [-0.3811, 0.4497, -0.8078], "d": [0.4348, -0.4673, -0.7698], "pn": [-0.7466, -0.665, -0.018]}};
export const EYE: V3 = [0.0, 1.7224, -0.0848];
export const HEM = 0.9400, NECK = 1.6066, PACK_Y = 1.3716, PACK_Z = 0.1476, ANKLE = 0.1085;
export const MESH = { lods: [[22082, 42206], [4581, 8012]], o: [-0.5759361254413985, -1.121, -1.021], s: [1.7565746074169362e-05, 4.615664395564379e-05, 2.6886396581979096e-05] };
