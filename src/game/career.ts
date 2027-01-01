/** Trayectoria: experiencia, créditos, rangos y material que se consigue jugando. No hay compras con dinero. Lógica pura, sin dibujo. */
export type Slot = 'esquis' | 'uniforme' | 'casco' | 'mochila' | 'moto';
export const SLOTS: Record<Slot, string> = { esquis: 'Esquís', uniforme: 'Uniforme', casco: 'Casco', mochila: 'Mochila', moto: 'Moto de nieve' };
export const RANKS: { name: string; xp: number }[] = [{ name: 'Rescatista en prácticas', xp: 0 }, { name: 'Patrullero', xp: 400 }, { name: 'Patrullero experimentado', xp: 1200 }, { name: 'Rescatista sénior', xp: 2600 }, { name: 'Especialista', xp: 4800 }, { name: 'Jefe de patrulla', xp: 8000 }];
export interface Gear { id: string; slot: Slot; name: string; cost: number; rank: number; /** colores en el orden que pide cada ranura */ c: number[] }
/** La primera de cada ranura es la de serie: gratis y siempre tuya. */
export const GEAR: Gear[] = [
  { id: 'esquis-0', slot: 'esquis', name: 'Blancos de serie', cost: 0, rank: 0, c: [0xd9d7d1] }, { id: 'esquis-1', slot: 'esquis', name: 'Rojos de patrulla', cost: 80, rank: 0, c: [0xa8160e] }, { id: 'esquis-2', slot: 'esquis', name: 'Travesía, azul noche', cost: 180, rank: 1, c: [0x1c3550] }, { id: 'esquis-3', slot: 'esquis', name: 'Naranja de alta visibilidad', cost: 320, rank: 2, c: [0xd8611a] },
  { id: 'uniforme-0', slot: 'uniforme', name: 'Rojo y grafito', cost: 0, rank: 0, c: [0xb0170f, 0x1f2226, 0x2a2e34] }, { id: 'uniforme-1', slot: 'uniforme', name: 'Rojo con pantalón rojo', cost: 160, rank: 1, c: [0xb0170f, 0x1f2226, 0x8f150e] }, { id: 'uniforme-2', slot: 'uniforme', name: 'Grafito y rojo', cost: 300, rank: 2, c: [0x2a2e34, 0xa8160e, 0x1b1d20] }, { id: 'uniforme-3', slot: 'uniforme', name: 'Blanco de alta montaña', cost: 520, rank: 4, c: [0xd6d3ca, 0xa8160e, 0x2a2e34] },
  { id: 'casco-0', slot: 'casco', name: 'Blanco con franja roja', cost: 0, rank: 0, c: [0xe2e0da, 0xa8160e] }, { id: 'casco-1', slot: 'casco', name: 'Negro mate', cost: 90, rank: 0, c: [0x1b1d20, 0x8d9299] }, { id: 'casco-2', slot: 'casco', name: 'Rojo de jefe de equipo', cost: 240, rank: 3, c: [0xa8160e, 0xe2e0da] },
  { id: 'mochila-0', slot: 'mochila', name: 'Negra', cost: 0, rank: 0, c: [0x1b1d20] }, { id: 'mochila-1', slot: 'mochila', name: 'Roja de intervención', cost: 140, rank: 1, c: [0x8f150e] }, { id: 'mochila-2', slot: 'mochila', name: 'Gris niebla', cost: 220, rank: 2, c: [0x5a6169] },
  { id: 'moto-0', slot: 'moto', name: 'Roja de patrulla', cost: 0, rank: 0, c: [0xa3170f] }, { id: 'moto-1', slot: 'moto', name: 'Blanca', cost: 350, rank: 2, c: [0xd6d3ca] }, { id: 'moto-2', slot: 'moto', name: 'Negra', cost: 480, rank: 3, c: [0x23272c] },
];
export const gear = (id: string) => GEAR.find((g) => g.id === id);
export interface Saved { xp: number; credits: number; owned: string[]; worn: Partial<Record<Slot, string>>; paid: string[]; log: [string, number][]; epoch: number; dist: number; laps: number; tour: Record<string, number[]> }
export interface Gain { xp: number; credits: number; why: string; /** rango nuevo, si ha subido */ up: string | null }
const num = (v: unknown) => (typeof v === 'number' && isFinite(v) && v >= 0 ? Math.floor(v) : 0);

export class Career {
  xp = 0; credits = 0; private owned = new Set<string>(); private worn: Partial<Record<Slot, string>> = {}; /** premios ya dados: cada hecho se paga una vez */ private paid = new Set<string>(); /** partida a la que pertenecen las claves */ epoch = 0; /** metros desde el último premio de patrulla y vueltas pagadas */ dist = 0; laps = 0; /** tramos recorridos de cada pista */ tour: Record<string, number[]> = {}; /** últimos premios */ log: [string, number][] = [];
  get rank() { let r = 0; RANKS.forEach((q, i) => { if (this.xp >= q.xp) r = i; }); return r; } get title() { return RANKS[this.rank].name; }
  /** lo que falta para el siguiente rango; null en el último */ get next() { const n = RANKS[this.rank + 1]; return n ? { name: n.name, left: n.xp - this.xp } : null; }
  /** Da un premio. Con la misma `key` no se repite nunca, ni tras cargar la partida. */
  award(key: string, xp: number, why: string): Gain | null { if (this.paid.has(key) || !(xp > 0)) return null; this.paid.add(key); const r = this.rank, n = Math.round(xp), c = Math.round(n / 2); this.xp += n; this.credits += c; this.log.unshift([why, n]); this.log.length = Math.min(this.log.length, 8); return { xp: n, credits: c, why, up: this.rank > r ? this.title : null }; }
  has(id: string) { const g = gear(id); return !!g && (g.cost === 0 || this.owned.has(id)); }
  /** por qué no se puede conseguir todavía, o null */ why(id: string) { const g = gear(id); if (!g) return 'No existe'; if (this.has(id)) return null; if (this.rank < g.rank) return `Desde ${RANKS[g.rank].name.toLowerCase()}`; return this.credits < g.cost ? `Te faltan ${g.cost - this.credits} créditos` : null; }
  buy(id: string) { const g = gear(id); if (!g || this.has(id) || this.why(id)) return false; this.credits -= g.cost; this.owned.add(id); this.worn[g.slot] = id; return true; }
  wear(id: string) { const g = gear(id); if (!g || !this.has(id)) return false; this.worn[g.slot] = id; return true; }
  using(s: Slot): Gear { const g = gear(this.worn[s] ?? ''); return g && g.slot === s && this.has(g.id) ? g : GEAR.find((q) => q.slot === s)!; }
  reset() { this.xp = this.credits = 0; this.owned.clear(); this.worn = {}; this.paid.clear(); this.log = []; this.dist = this.laps = 0; this.tour = {}; }
  save(): Saved { return { xp: this.xp, credits: this.credits, owned: [...this.owned], worn: { ...this.worn }, paid: [...this.paid].slice(-400), epoch: this.epoch, dist: this.dist, laps: this.laps, tour: JSON.parse(JSON.stringify(this.tour)), log: this.log.map((l) => [...l] as [string, number]) }; }
  /** Las partidas de antes no traen trayectoria: empiezan de cero. */
  restore(s?: Partial<Saved>) { this.reset(); if (!s || typeof s !== 'object') return; this.xp = num(s.xp); this.credits = num(s.credits); this.epoch = num(s.epoch); this.dist = num(s.dist); this.laps = num(s.laps); if (s.tour && typeof s.tour === 'object') for (const k of Object.keys(s.tour)) if (Array.isArray(s.tour[k])) this.tour[k] = s.tour[k].filter((v) => typeof v === 'number'); for (const id of Array.isArray(s.owned) ? s.owned : []) if (gear(id)) this.owned.add(id); for (const k of Object.keys(SLOTS) as Slot[]) { const id = s.worn?.[k]; if (id && gear(id)?.slot === k && this.has(id)) this.worn[k] = id; } for (const k of Array.isArray(s.paid) ? s.paid : []) if (typeof k === 'string') this.paid.add(k); if (Array.isArray(s.log)) this.log = s.log.filter((l) => Array.isArray(l) && typeof l[0] === 'string').slice(0, 8); }
}
