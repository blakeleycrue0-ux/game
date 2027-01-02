/** Lo esencial de una partida guardada, para enseñarla o compararla sin abrirla. */
import type { Info } from '../core/account';
import type { Entry } from '../core/store';
import { Career } from './career';
export function infoOf(e: Entry): Info { const d = JSON.parse(e.data), c = new Career(); c.restore(d.career); return { when: e.when, label: e.label, xp: c.xp, credits: c.credits, rank: c.title, level: c.level, spent: c.spent, days: c.total.days, jobs: Math.max(0, Math.floor(Number(d.shift?.jobs) || 0)) }; }
