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
}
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
export const CASES: Pick<Mission, 'title' | 'finding' | 'need' | 'wrong' | 'after' | 'evac' | 'prio' | 'call' | 'fem'>[] = [
  { title: 'Caída en pista', prio: 'media', call: ['Tenemos una caída en pista.', 'Posible lesión de brazo.'], finding: 'Me he hecho daño en la muñeca y en el codo. La mano la muevo.', need: 'vendaje', wrong: 'Eso no sujeta el brazo.', after: 'Mejor. Ya no late tanto.', evac: 'camilla' },
  { title: 'Choque entre dos esquiadores', prio: 'media', call: ['Tenemos un choque entre dos esquiadores.', 'Posible lesión de pierna.'], finding: 'Me han golpeado por detrás. Me duele la espinilla al apoyar.', need: 'ferula', wrong: 'La pierna sigue sin sujetar.', after: 'Gracias. Así no se mueve.', evac: 'ambulancia' },
  { title: 'Agotamiento', prio: 'baja', call: ['Hay una persona agotada, sentada en la nieve.', 'No tiene golpes.'], finding: 'No puedo más. Estoy mareada y tiritando.', need: 'manta', wrong: 'No tiene golpes: está helada y agotada.', after: 'Ya entro en calor.', evac: 'camilla', fem: true },
  { title: 'Golpe contra una baliza', prio: 'alta', call: ['Un esquiador ha chocado contra una baliza.', 'Se queja del cuello.'], finding: 'He dado contra un poste. Me duele el cuello al girar.', need: 'collarin', wrong: 'El cuello sigue sin sujetar.', after: 'Vale. No lo muevo.', evac: 'ambulancia' },
  { title: 'Resbalón leve', prio: 'baja', call: ['Avisan de un resbalón.', 'Parece leve.'], finding: 'Solo es la rodilla. Me da miedo seguir bajando.', need: 'vendaje', wrong: 'Eso no ayuda a la rodilla.', after: 'Con esto ya me apaño.', evac: 'camilla' },
  { title: 'Caída grave a mucha velocidad', prio: 'máxima', call: ['Caída grave a mucha velocidad.', 'Posible lesión de espalda.'], finding: 'Me duele mucho la espalda. Me cuesta mover los dedos.', need: 'collarin', wrong: 'Hay que sujetarle el cuello antes que nada.', after: 'De acuerdo. Me quedo quieto.', evac: 'heli' },
];
/** tramos de la pista azul, con el nombre que se usa por radio */
export const PARTS = ['tramo alto', 'tramo medio', 'pala del bosque', 'tramo bajo'];
export const partAt = (z: number) => PARTS[z > -300 ? 0 : z > -650 ? 1 : z > -980 ? 2 : 3];
/** Aviso suelto: `n` elige el caso, `z` el punto de la pista. */
export function caseAt(n: number, z: number, h: number): Mission {
  const c = CASES[n % CASES.length]; return { id: 'ronda', place: `Pista azul, ${partAt(z)}`, brief: '', x: piste(z, h), z, friend: n % 2 === 0, outfit: n % 6, ...c };
}
/** Dónde sale el siguiente: pista abajo si queda montaña; en el valle, a un paseo del puesto médico. */
export function roamZ(p: { z: number }, r: number) { const room = p.z + 1130, d = Math.min(260 + r * 260, room - 10); return room > 190 ? p.z - d : -1105 - r * 60; }
