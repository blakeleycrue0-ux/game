/** Los avisos. Situaciones simplificadas para jugar: no son instrucciones médicas. */
import { LEDGE, liftX, pisteAt, trailAt } from '../world/layout';

export type Kit = 'ferula' | 'collarin' | 'manta' | 'vendaje';
export const KIT: Record<Kit, string> = { ferula: 'Férula de pierna', collarin: 'Collarín', manta: 'Manta térmica', vendaje: 'Vendaje compresivo' };
export type Prio = 'baja' | 'media' | 'alta' | 'máxima';
export const LEVEL: Record<Prio, number> = { baja: 0, media: 1, alta: 2, máxima: 3 };
export interface Mission {
  id: string; prio: Prio; title: string; place: string; brief: string; /** qué ha pasado y qué hay que saber, sin saludo */ call: string[]; /** voz femenina */ fem?: boolean;
  x: number; z: number;
  /** radio de búsqueda: el punto exacto no se conoce */
  search?: number;
  evac: 'camilla' | 'heli' | 'cuerda' | 'vuelo' | 'ambulancia';
  /** punto de toma del helicóptero */
  lz?: [number, number];
  moto?: boolean; storm?: number; friend?: boolean;
  finding: string; need: Kit; wrong: string; after: string; outfit: number;
  /** tarea con guion propio (jobs.ts): nada de camilla ni mochila médica */ job?: Job; /** operación especial */ op?: Op;
  /** bajo la nieve: hay que sondear y cavar */ buried?: boolean; /** varios heridos a la vez: primero se clasifica */ triage?: boolean;
  /** horas del día en las que tiene sentido */ hours?: [number, number][]; /** qué se dice si se cierra sin Alfa */ gone?: string; /** estatura si no es un adulto */ size?: number; /** sillas ocupadas */ pods?: number[]; /** los demás avisos de la misma operación */ ids?: number[];
}
export type Job = 'menor' | 'velocidad' | 'cerrada' | 'baliza' | 'obstaculo' | 'traslado' | 'whiteout' | 'silla' | 'lockdown';
export type Op = 'whiteout' | 'silla' | 'alud' | 'cierre' | 'codigo';
const piste = (z: number, k: number) => { const [c, h] = pisteAt(z); return c + h * k; };
export const MISSIONS: Mission[] = [
  { id: 'esquiador', prio: 'media', title: 'Esquiador herido', place: 'Pista azul, tramo medio', brief: 'Caída con dolor de pierna. Un compañero hace señas.', x: piste(-452, 0.62), z: -452, evac: 'camilla', friend: true, outfit: 0,
    call: ['Esquiador caído en la pista azul, tramo medio.', 'No puede levantarse. Su compañero está con él, haciendo señas. Lleva la camilla.'],
    finding: 'He oído un crujido en la pierna derecha. No puedo apoyarla.', need: 'ferula', wrong: 'Así la pierna sigue moviéndose.', after: 'Mucho mejor así. Gracias.' },
  { id: 'ambulancia', prio: 'media', title: 'Evacuación en ambulancia', place: 'Pista azul, pala del bosque', brief: 'Tobillo lesionado. Hay que bajarlo hasta la ambulancia.', x: piste(-742, 0.55), z: -742, evac: 'ambulancia', friend: true, outfit: 2,
    call: ['Esquiador lesionado en la pala del bosque, en la azul.', 'Está consciente y acompañado, pero no puede bajar. Valóralo y nos dices qué transporte necesitas.'],
    finding: 'Se me ha doblado el tobillo dentro de la bota. Lo noto muy hinchado y no puedo apoyarlo.', need: 'ferula', wrong: 'El tobillo se sigue moviendo dentro de la bota.', after: 'Así aguanto mucho mejor.' },
  { id: 'bosque', prio: 'alta', title: 'Persona perdida', place: 'Bosque entre la pista y la variante', brief: 'Sin contacto visual. Lleva un localizador encendido.', x: trailAt(-560)[0] - 27, z: -560, search: 85, evac: 'camilla', fem: true, outfit: 3,
    call: ['Tenemos a una persona perdida en el bosque, entre la pista y la variante.', 'Lleva localizador. Te guiará la señal del receptor: cuanto más fuerte, más cerca.'],
    finding: 'Llevo una hora quieta y ya no siento las manos. No me he golpeado.', need: 'manta', wrong: 'No está lesionada: lo que tiene es frío.', after: 'Ya entro en calor. Creía que no vendría nadie.' },
  { id: 'aislada', prio: 'media', title: 'Zona aislada', place: 'Ladera oeste, fuera de pista', brief: 'Terreno sin pisar: hace falta la moto de nieve.', x: -150, z: -330, evac: 'camilla', moto: true, friend: true, outfit: 1,
    call: ['Accidente en la ladera oeste, lejos de la pista.', 'Con esquís no podrías volver a subir. Coge la moto del garaje y engancha la camilla.'],
    finding: 'La rodilla se ha hinchado muchísimo. El resto está bien.', need: 'vendaje', wrong: 'Eso no baja la hinchazón de la rodilla.', after: 'Aguanta. Ya puedo moverme un poco.' },
  { id: 'helicoptero', prio: 'máxima', title: 'Evacuación en helicóptero', place: 'Rellano inferior de la pista', brief: 'Golpe fuerte. Hay que preparar la zona de aterrizaje.', x: piste(-948, -0.45), z: -948, evac: 'heli', friend: true, outfit: 4,
    call: ['Caída a mucha velocidad en el rellano de abajo.', 'Puede necesitar helicóptero. Valóralo y nos dices.'],
    finding: 'Me duele el cuello. Me hormiguean los dedos.', need: 'collarin', wrong: 'El cuello sigue sin sujetar.', after: 'Vale. No me muevo.' },
  { id: 'tormenta', prio: 'alta', title: 'Tormenta', place: 'Variante del bosque', brief: 'Ventisca. Se ve muy poco: sigue las balizas y el receptor.', x: trailAt(-655)[0] + 8, z: -655, search: 60, storm: 0.8, evac: 'camilla', outfit: 5,
    call: ['Entra la tormenta y falta un esquiador en la variante.', 'La visibilidad cae por momentos. Ve despacio y fíate del receptor.'],
    finding: 'No veía nada y me senté a esperar. Estoy helado.', need: 'manta', wrong: 'Sigue tiritando. Necesita calor.', after: 'Mejor. No me sueltes.' },
  { id: 'telecabina', prio: 'alta', title: 'Telecabina parada', place: 'Línea de la telecabina, tramo alto', brief: 'Dos personas dentro de una cabina. Descenso con cuerda.', x: liftX(-205), z: -205, evac: 'cuerda', outfit: 2,
    call: ['La telecabina se ha parado por una avería.', 'Hay dos personas en una cabina del tramo alto. Coge las cuerdas del almacén: hay que bajarlas.'],
    finding: '', need: 'manta', wrong: '', after: '' },
  { id: 'vuelo', prio: 'alta', title: 'Vuelo de rescate', place: 'Ladera oeste, bosque alto', brief: 'Lejos de la pista. Vas a bordo del helicóptero.', x: LEDGE.x + 10.5, z: LEDGE.z + 6.5, lz: [LEDGE.x, LEDGE.z], evac: 'vuelo', outfit: 3,
    call: ['Esquiador lesionado en la ladera oeste, lejos de la pista.', 'Por tierra tardaríais demasiado. El helicóptero os espera en la base.'],
    finding: 'Me he torcido la rodilla contra un tocón. No puedo bajar.', need: 'ferula', wrong: '', after: 'Qué alivio. No sabía si me veríais.' },
];

/** Avisos sueltos de la estación: los puede atender cualquier equipo. Salen cerca de la patrulla, para no obligar a volver a ningún sitio. */
type Case = Pick<Mission, 'title' | 'finding' | 'need' | 'wrong' | 'after' | 'evac' | 'prio' | 'call' | 'fem'> & Partial<Pick<Mission, 'job' | 'hours' | 'gone' | 'size' | 'search' | 'friend' | 'outfit'>>;
const OPEN: [number, number][] = [[9, 16.6]], LATE: [number, number][] = [[16.9, 24], [0, 7.5]], none = { finding: '', need: 'manta' as Kit, wrong: '', after: '', evac: 'camilla' as const, friend: false };
export const CASES: Case[] = [
  { title: 'Caída en pista', prio: 'media', call: ['Tenemos una caída en pista.', 'Posible lesión de brazo.'], finding: 'Me he hecho daño en la muñeca y en el codo. La mano la muevo.', need: 'vendaje', wrong: 'Eso no sujeta el brazo.', after: 'Mejor. Ya no late tanto.', evac: 'camilla' },
  { title: 'Choque entre dos esquiadores', prio: 'media', call: ['Tenemos un choque entre dos esquiadores.', 'Posible lesión de pierna.'], finding: 'Me han golpeado por detrás. Me duele la espinilla al apoyar.', need: 'ferula', wrong: 'La pierna sigue sin sujetar.', after: 'Gracias. Así no se mueve.', evac: 'ambulancia' },
  { title: 'Agotamiento', prio: 'baja', call: ['Hay una persona agotada, sentada en la nieve.', 'No tiene golpes.'], finding: 'No puedo más. Estoy mareada y tiritando.', need: 'manta', wrong: 'No tiene golpes: está helada y agotada.', after: 'Ya entro en calor.', evac: 'camilla', fem: true },
  { title: 'Golpe contra una baliza', prio: 'alta', call: ['Un esquiador ha chocado contra una baliza.', 'Se queja del cuello.'], finding: 'He dado contra un poste. Me duele el cuello al girar.', need: 'collarin', wrong: 'El cuello sigue sin sujetar.', after: 'Vale. No lo muevo.', evac: 'ambulancia' },
  { title: 'Resbalón leve', prio: 'baja', call: ['Avisan de un resbalón.', 'Parece leve.'], finding: 'Solo es la rodilla. Me da miedo seguir bajando.', need: 'vendaje', wrong: 'Eso no ayuda a la rodilla.', after: 'Con esto ya me apaño.', evac: 'camilla' },
  { title: 'Caída grave a mucha velocidad', prio: 'máxima', call: ['Caída grave a mucha velocidad.', 'Posible lesión de espalda.'], finding: 'Me duele mucho la espalda. Me cuesta mover los dedos.', need: 'collarin', wrong: 'Hay que sujetarle el cuello antes que nada.', after: 'De acuerdo. Me quedo quieto.', evac: 'heli' },
  { title: 'Indisposición', prio: 'alta', call: ['Una persona se encuentra mal en la pista.', 'No se ha caído. Dice que le falta el aire.'], finding: 'No me he dado ningún golpe. Me mareo y tengo mucho frío.', need: 'manta', wrong: 'No tiene ninguna lesión que sujetar. Necesita calor y calma.', after: 'Respiro mejor. No te vayas.', evac: 'ambulancia', friend: true },
  { title: 'Persona que no ha vuelto', prio: 'alta', call: ['Falta una persona que tenía que haber vuelto al valle.', 'Su teléfono da señal cerca de la pista. Ve con el receptor.'], finding: 'Se me hizo de noche y me senté a esperar. Estoy helado.', need: 'manta', wrong: 'No está lesionado: lo que tiene es frío.', after: 'Menos mal. Creía que pasaba aquí la noche.', evac: 'camilla', search: 55, hours: LATE },
  { ...none, title: 'Menor separado de su grupo', prio: 'media', job: 'menor', size: 0.74, hours: OPEN, call: ['Un niño se ha separado de su clase.', 'Está bien, pero asustado. Su monitora espera más abajo, a la orilla.'], gone: 'Su monitora lo ha encontrado.' },
  { ...none, title: 'Exceso de velocidad', prio: 'baja', job: 'velocidad', hours: OPEN, call: ['Nos avisan de un esquiador que baja demasiado rápido entre la gente.'], gone: 'Ha salido de la pista. Lo identifican en el valle.' },
  { ...none, title: 'Persona en pista cerrada', prio: 'media', job: 'cerrada', call: ['Hay alguien dentro de una pista cerrada.', 'Sácalo de ahí antes de que siga bajando.'], gone: 'Ha salido por su cuenta.' },
  { ...none, title: 'Balizas caídas', prio: 'baja', job: 'baliza', call: ['Faltan dos balizas en el borde de la pista.', 'Hay que volver a clavarlas.'], gone: 'Las ha colocado el equipo de pistas.' },
  { ...none, title: 'Obstáculo en la pista', prio: 'media', job: 'obstaculo', call: ['Un tronco ha caído sobre la pista.', 'Señaliza la zona y apártalo.'], gone: 'Lo ha retirado la pisapistas.' },
  { ...none, title: 'Traslado al hospital', prio: 'media', job: 'traslado', evac: 'ambulancia', call: ['Hay un paciente listo para ir al hospital y falta conductor.', 'La ambulancia espera junto al puesto médico del valle.'], gone: 'Ha llegado otro conductor.' },
];
/** orden en que se reparten: se alternan rescates y servicios */ const ORDER = [0, 11, 1, 9, 2, 6, 12, 3, 8, 4, 10, 7, 13, 5];
export const inHours = (h: Mission['hours'], t: number) => !h || h.some(([a, b]) => t >= a && t < b);
/** Categoría del aviso suelto número `n` a la hora `t`; `can` descarta lo que ahora no es posible. */
export function kindFor(n: number, t: number, can: (i: number) => boolean = () => true) { const L = ORDER.filter((i) => inHours(CASES[i].hours, t) && can(i)); return L[n % L.length] ?? 2; }
/** Operaciones especiales. Como mucho una por jornada y casi nunca: `chance` es la probabilidad conjunta. */
export const CHANCE = 0.05;
const big = { ...none, gone: 'Lo ha resuelto el equipo de apoyo.', place: '', brief: '', x: 0, z: 0, outfit: 0 };
export const OPS: (Mission & { op: Op; /** ventana horaria en la que puede empezar */ from: number; to: number })[] = [
  { ...big, id: 'op-whiteout', op: 'whiteout', job: 'whiteout', prio: 'alta', title: 'Whiteout', place: 'Collado de la cima, junto a la base', storm: 1, x: -112, z: -52, outfit: 1, from: 10, to: 15.5, call: ['Visibilidad cero en la cima. Un grupo de tres se ha dispersado.', 'Encuéntralos uno a uno y tráelos juntos hasta la base.'] },
  { ...big, id: 'op-silla', op: 'silla', job: 'silla', evac: 'cuerda', prio: 'alta', title: 'Last Chair', place: 'Telesilla de Los Enebros', x: 0, z: -470, outfit: 2, from: 16.4, to: 17.6, call: ['El telesilla se ha parado en la última subida, con gente arriba.', 'El motor auxiliar tardará. Hay que bajar con cuerda a quienes llevan más frío.'] },
  { ...big, id: 'op-alud', op: 'alud', evac: 'heli', prio: 'máxima', title: 'Avalanche', place: 'Ladera oeste', x: 0, z: 0, buried: true, search: 40, outfit: 3, from: 9.5, to: 15.5, call: ['Ha caído un alud en la ladera oeste.', 'Hay una persona enterrada. Lleva localizador.'], finding: 'No podía moverme. Me duele el cuello.', need: 'collarin', wrong: 'El cuello sigue sin sujetar.', after: 'Aire. Por fin aire.' },
  { ...big, id: 'op-cierre', op: 'cierre', job: 'lockdown', prio: 'alta', title: 'Mountain Lockdown', place: 'Toda la estación', storm: 0.55, x: 0, z: 0, outfit: 4, from: 10.5, to: 15, call: ['El viento sube por encima del límite. Cerramos la montaña entera.', 'Bravo y Charlie barren las demás pistas. Tú barres La Vaguada.'] },
  { ...big, id: 'op-codigo', op: 'codigo', evac: 'heli', prio: 'máxima', title: 'Code Alpine', place: 'Pista azul, tramo medio', x: 0, z: -520, triage: true, outfit: 5, from: 10, to: 16, call: ['Código Alpine. Varios heridos en el mismo punto.', 'Clasifica a los tres antes de atender a nadie.'], finding: 'No siento bien las piernas. Me duele la espalda.', need: 'collarin', wrong: 'Hay que sujetarle el cuello antes que nada.', after: 'Vale. No me muevo.' },
];
export interface Draw { op: Op | null; /** hora a partir de la que puede empezar */ at: number; state: 'espera' | 'activa' | 'pasada' }
/** Sorteo único de la jornada. `r` da números entre 0 y 1. */
export function draw(r: () => number): Draw { if (r() >= CHANCE) return { op: null, at: 0, state: 'pasada' }; const o = OPS[Math.min(OPS.length - 1, Math.floor(r() * OPS.length))]; return { op: o.op, at: o.from + r() * (o.to - o.from) * 0.8, state: 'espera' }; }
/** tramos de la pista azul, con el nombre que se usa por radio */
export const PARTS = ['tramo alto', 'tramo medio', 'pala del bosque', 'tramo bajo'];
export const partAt = (z: number) => PARTS[z > -300 ? 0 : z > -650 ? 1 : z > -980 ? 2 : 3];
/** Aviso suelto: `n` elige el caso, `z` el punto de la pista. */
export function caseAt(n: number, z: number, h: number, v = n): Mission {
  const c = CASES[n % CASES.length]; return { id: 'ronda', place: `Pista azul, ${partAt(z)}`, brief: '', x: piste(z, h), z, friend: v % 2 === 0, outfit: v % 6, ...c };
}
/** Dónde sale el siguiente: pista abajo si queda montaña; en el valle, a un paseo del puesto médico. */
export function roamZ(p: { z: number }, r: number) { const room = p.z + 1130, d = Math.min(260 + r * 260, room - 10); return room > 190 ? p.z - d : -1105 - r * 60; }
