import type { Info } from '../../src/core/account';
export interface Sure { xp: number; at: number; ok: boolean }
/**
 * Ritmo creíble de juego. El servidor no ve los rescates, así que no puede demostrar cada uno: lo que hace es no dar por buena una subida
 * que no cabe en el tiempo pasado, ni unos créditos que no salen de la experiencia y los sueldos. La partida del jugador nunca se toca.
 */
export const PACE = { first: 30000, burst: 3000, hour: 7000, wage: 2500 };
export function check(i: Info, old: Sure | undefined, now = Date.now()): Sure {
  const top = old ? old.xp + PACE.burst + PACE.hour * Math.max(0, now - old.at) / 36e5 : PACE.first, xp = Math.floor(Math.min(i.xp, top)), paid = i.credits + (i.spent ?? 0) <= i.xp / 2 + 2000 + PACE.wage * ((i.days ?? 0) + 1);
  return { xp, at: now, ok: xp >= i.xp && paid };
}
