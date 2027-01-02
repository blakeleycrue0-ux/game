/** Trayectoria: experiencia, niveles, rangos, sueldo y material que se consigue jugando. No hay compras con dinero. Lógica pura, sin dibujo. */
export type Slot = 'esquis' | 'uniforme' | 'pantalon' | 'casco' | 'gafas' | 'guantes' | 'botas' | 'mochila' | 'moto';
export const SLOTS: Record<Slot, string> = { esquis: 'Esquís', uniforme: 'Chaqueta', pantalon: 'Pantalón', casco: 'Casco', gafas: 'Gafas', guantes: 'Guantes', botas: 'Botas', mochila: 'Mochila', moto: 'Moto de nieve' };
/** Dónde se cambia cada cosa. */
export const PLACES = { almacen: ['esquis', 'mochila'], vestuario: ['uniforme', 'pantalon', 'casco', 'gafas', 'guantes', 'botas'], garaje: ['moto'] } as const satisfies Record<string, readonly Slot[]>;
export type Place = keyof typeof PLACES;

/* ---------------------------------------------------------------- lo que se puede ajustar */
/** XP para pasar del nivel n al n+1: base + lineal·(n−1) + cuadrado·(n−1)². Hasta el 100 hacen falta unos 305 000 XP. */
export const CURVE = { base: 100, linear: 15, square: 0.7 };
export const MAX = 100;
export const RANKS: { name: string; level: number }[] = [{ name: 'Rescatista en prácticas', level: 1 }, { name: 'Patrullero', level: 10 }, { name: 'Patrullero experimentado', level: 20 }, { name: 'Rescatista sénior', level: 35 }, { name: 'Especialista de montaña', level: 50 }, { name: 'Supervisor de patrulla', level: 65 }, { name: 'Jefe de operaciones', level: 80 }, { name: 'Subcomandante', level: 95 }, { name: 'Comandante alpino', level: 100 }];
/** Sueldo de la jornada en créditos. Sin trabajo hecho no se cobra. */
export const PAY = { base: 60, perRank: 20, rescue: 30, inspection: 12, help: 10, sweep: 25, clean: 30 };
/** Repetir el mismo aviso en una jornada da cada vez menos. */
export const REPEAT = [1, 0.5, 0.25, 0.1];

const step = (n: number) => Math.round(CURVE.base + CURVE.linear * (n - 1) + CURVE.square * (n - 1) ** 2);
/** XP total con la que empieza cada nivel; FROM[1] = 0 */
export const FROM: number[] = (() => { const t = [0, 0]; for (let n = 1; n < MAX; n++) t.push(t[n] + step(n)); return t; })();
export const levelOf = (xp: number) => { let n = 1; while (n < MAX && xp >= FROM[n + 1]) n++; return n; };
export const rankOf = (level: number) => { let r = 0; RANKS.forEach((q, i) => { if (level >= q.level) r = i; }); return r; };

/** Cómo se comportan unos esquís o una moto respecto a los de serie (1 = igual). Diferencias pequeñas: cambia el carácter, no la física. */
export interface Feel { turn?: number; hold?: number; powder?: number; pull?: number; top?: number; tow?: number }
export interface Gear { id: string; slot: Slot; name: string; cost: number; /** nivel mínimo */ level: number; /** colores en el orden que pide cada ranura */ c: number[]; about?: string; feel?: Feel }
/** La primera de cada ranura es la de serie: gratis y siempre tuya. */
export const GEAR: Gear[] = [
  { id: 'esquis-0', slot: 'esquis', name: 'Blancos de serie', cost: 0, level: 1, c: [0xd9d7d1], about: 'Equilibrados' },
  { id: 'esquis-1', slot: 'esquis', name: 'Rojos de patrulla', cost: 80, level: 2, c: [0xa8160e], about: 'Más agarre en pista pisada', feel: { hold: 1.06, powder: 0.97 } },
  { id: 'esquis-2', slot: 'esquis', name: 'Travesía, azul noche', cost: 180, level: 6, c: [0x1c3550], about: 'Ligeros, giran antes y agarran algo menos', feel: { turn: 1.08, hold: 0.96, powder: 1.05 } },
  { id: 'esquis-3', slot: 'esquis', name: 'Naranja de alta visibilidad', cost: 320, level: 12, c: [0xd8611a], about: 'Estables con la camilla', feel: { tow: 0.75, turn: 0.97 } },
  { id: 'esquis-4', slot: 'esquis', name: 'Anchos de nieve profunda', cost: 900, level: 22, c: [0x2f6b52], about: 'Flotan fuera de pista', feel: { powder: 1.25, hold: 0.94 } },
  { id: 'esquis-5', slot: 'esquis', name: 'Canto firme, grafito', cost: 1600, level: 40, c: [0x2a2e34], about: 'Muerden en hielo y pista dura', feel: { hold: 1.12, turn: 1.03, powder: 0.9 } },
  { id: 'uniforme-0', slot: 'uniforme', name: 'Roja y grafito', cost: 0, level: 1, c: [0xb0170f, 0x1f2226, 0x2a2e34] },
  { id: 'uniforme-1', slot: 'uniforme', name: 'Roja con pantalón rojo', cost: 160, level: 5, c: [0xb0170f, 0x1f2226, 0x8f150e] },
  { id: 'uniforme-2', slot: 'uniforme', name: 'Grafito y rojo', cost: 300, level: 10, c: [0x2a2e34, 0xa8160e, 0x1b1d20] },
  { id: 'uniforme-3', slot: 'uniforme', name: 'Blanca de alta montaña', cost: 520, level: 35, c: [0xd6d3ca, 0xa8160e, 0x2a2e34] },
  { id: 'uniforme-4', slot: 'uniforme', name: 'Azul noche de operaciones', cost: 2400, level: 65, c: [0x1a2738, 0xa8160e, 0x15171a] },
  { id: 'pantalon-0', slot: 'pantalon', name: 'El de la chaqueta', cost: 0, level: 1, c: [] }, { id: 'pantalon-1', slot: 'pantalon', name: 'Negro reforzado', cost: 120, level: 4, c: [0x15171a] }, { id: 'pantalon-2', slot: 'pantalon', name: 'Rojo de patrulla', cost: 200, level: 9, c: [0x8f150e] }, { id: 'pantalon-3', slot: 'pantalon', name: 'Gris niebla', cost: 380, level: 18, c: [0x6a7078] },
  { id: 'casco-0', slot: 'casco', name: 'Blanco con franja roja', cost: 0, level: 1, c: [0xe2e0da, 0xa8160e] }, { id: 'casco-1', slot: 'casco', name: 'Negro mate', cost: 90, level: 3, c: [0x1b1d20, 0x8d9299] }, { id: 'casco-2', slot: 'casco', name: 'Rojo de jefe de equipo', cost: 240, level: 20, c: [0xa8160e, 0xe2e0da] },
  { id: 'gafas-0', slot: 'gafas', name: 'Lente ámbar', cost: 0, level: 1, c: [0xc06a1c] }, { id: 'gafas-1', slot: 'gafas', name: 'Lente azul', cost: 70, level: 3, c: [0x2b6ea8] }, { id: 'gafas-2', slot: 'gafas', name: 'Lente rosa, luz plana', cost: 130, level: 8, c: [0xb8506a] }, { id: 'gafas-3', slot: 'gafas', name: 'Lente humo', cost: 260, level: 16, c: [0x4a4f56] },
  { id: 'guantes-0', slot: 'guantes', name: 'Negros', cost: 0, level: 1, c: [0x313338] }, { id: 'guantes-1', slot: 'guantes', name: 'Rojos', cost: 60, level: 2, c: [0x9a1710] }, { id: 'guantes-2', slot: 'guantes', name: 'Cuero tostado', cost: 150, level: 11, c: [0x7a5230] },
  { id: 'botas-0', slot: 'botas', name: 'Negras', cost: 0, level: 1, c: [0x34363a] }, { id: 'botas-1', slot: 'botas', name: 'Blancas', cost: 140, level: 7, c: [0xc9c7c0] }, { id: 'botas-2', slot: 'botas', name: 'Rojas', cost: 260, level: 14, c: [0x96170f] },
  { id: 'mochila-0', slot: 'mochila', name: 'Negra', cost: 0, level: 1, c: [0x1b1d20] }, { id: 'mochila-1', slot: 'mochila', name: 'Roja de intervención', cost: 140, level: 5, c: [0x8f150e] }, { id: 'mochila-2', slot: 'mochila', name: 'Gris niebla', cost: 220, level: 10, c: [0x5a6169] },
  { id: 'moto-0', slot: 'moto', name: 'Patrulla, roja', cost: 0, level: 1, c: [0xa3170f], about: 'La de serie' },
  { id: 'moto-1', slot: 'moto', name: 'Patrulla ligera, blanca', cost: 350, level: 10, c: [0xd6d3ca], about: 'Arranca y gira con más viveza', feel: { pull: 1.1, turn: 1.08, tow: 1.15 } },
  { id: 'moto-2', slot: 'moto', name: 'Rescate pesada, negra', cost: 1100, level: 20, c: [0x23272c], about: 'Apenas nota la camilla, pero gira más despacio', feel: { pull: 1.08, turn: 0.9, tow: 0.35 } },
  { id: 'moto-3', slot: 'moto', name: 'Mantenimiento, amarilla', cost: 1900, level: 30, c: [0xc98a12], about: 'Oruga ancha para nieve sin pisar', feel: { powder: 1.25, turn: 0.95, tow: 0.7 } },
];
export const gear = (id: string) => GEAR.find((g) => g.id === id);
/** Lo hecho en la jornada, para el resumen y el sueldo. */
export interface Day { xp: number; credits: number; rescues: number; clean: number; inspections: number; helps: number; sweep: number; seen: Record<string, number> }
const blank = (): Day => ({ xp: 0, credits: 0, rescues: 0, clean: 0, inspections: 0, helps: 0, sweep: 0, seen: {} });
export type Kind = 'rescues' | 'clean' | 'inspections' | 'helps' | 'sweep';
/** Lo que se lleva hecho desde el principio. */
export interface Total { rescues: number; clean: number; inspections: number; helps: number; days: number }
const none = (): Total => ({ rescues: 0, clean: 0, inspections: 0, helps: 0, days: 0 });
export interface Saved { v: 2; xp: number; credits: number; owned: string[]; worn: Partial<Record<Slot, string>>; paid: string[]; log: [string, number][]; epoch: number; dist: number; laps: number; tour: Record<string, number[]>; day: Day; total: Total; /** moto que hay en el mundo */ bike: string }
export interface Gain { xp: number; credits: number; why: string; /** nivel nuevo, si ha subido */ level: number | null; /** rango nuevo, si ha subido */ up: string | null; /** lo que se puede conseguir desde ahora */ opens: Gear[] }
export interface Wage { total: number; lines: [string, number][] }
const num = (v: unknown) => (typeof v === 'number' && isFinite(v) && v >= 0 ? Math.floor(v) : 0);
const pick = <T extends object>(base: T, s: unknown): T => { const q = s as Record<string, unknown> | undefined; if (q && typeof q === 'object') for (const k of Object.keys(base)) if (typeof (base as Record<string, unknown>)[k] === 'number') (base as Record<string, unknown>)[k] = num(q[k]); return base; };

export class Career {
  xp = 0; credits = 0; private owned = new Set<string>(); private worn: Partial<Record<Slot, string>> = {}; /** premios ya dados: cada hecho se paga una vez */ private paid = new Set<string>(); /** partida a la que pertenecen las claves */ epoch = 0; /** metros desde el último premio de patrulla y vueltas pagadas */ dist = 0; laps = 0; /** tramos recorridos de cada pista */ tour: Record<string, number[]> = {}; /** últimos premios */ log: [string, number][] = []; day = blank(); total = none(); bike = 'moto-0';
  get level() { return levelOf(this.xp); } get rank() { return rankOf(this.level); } get title() { return RANKS[this.rank].name; }
  /** dentro del nivel: lo que llevas y lo que pide; null en el último */ get bar() { const n = this.level; return n >= MAX ? null : { now: this.xp - FROM[n], need: FROM[n + 1] - FROM[n] }; }
  /** lo que falta para el siguiente rango; null en el último */ get next() { const n = RANKS[this.rank + 1]; return n ? { name: n.name, level: n.level, left: FROM[n.level] - this.xp } : null; }
  /** Da un premio. Con la misma `key` no se repite nunca, ni tras cargar la partida. */
  award(key: string, xp: number, why: string, kind?: Kind): Gain | null {
    if (this.paid.has(key) || !(xp > 0)) return null; this.paid.add(key); const l = this.level, r = this.rank, n = Math.max(1, Math.round(xp)), c = Math.round(n / 2);
    this.xp += n; this.credits += c; this.day.xp += n; this.day.credits += c; if (kind) { this.day[kind]++; if (kind !== 'sweep') this.total[kind]++; }
    this.log.unshift([why, n]); this.log.length = Math.min(this.log.length, 8); const to = this.level; return { xp: n, credits: c, why, level: to > l ? to : null, up: this.rank > r ? this.title : null, opens: to > l ? GEAR.filter((g) => g.cost && g.level > l && g.level <= to) : [] };
  }
  /** Cuánto vale hoy otra vez el mismo aviso. */
  worth(id: string) { const n = this.day.seen[id] ?? 0; this.day.seen[id] = n + 1; return REPEAT[Math.min(n, REPEAT.length - 1)]; }
  /** Sueldo de la jornada, si se ha trabajado. */
  wage(): Wage | null {
    const d = this.day; if (!(d.rescues + d.inspections + d.helps + d.sweep)) return null; const lines: [string, number][] = [['Sueldo de ' + this.title.toLowerCase(), PAY.base + PAY.perRank * this.rank]], add = (t: string, n: number, k: number) => { if (n) lines.push([`${t}: ${n}`, n * k]); };
    add('Rescates', d.rescues, PAY.rescue); add('Sin fallos', d.clean, PAY.clean); add('Revisiones', d.inspections, PAY.inspection); add('Ayudas', d.helps, PAY.help); if (d.sweep) lines.push(['Último barrido', PAY.sweep]); return { total: lines.reduce((s, l) => s + l[1], 0), lines };
  }
  /** Cierra la jornada `key` y cobra. Una jornada vacía no cuenta ni paga. */
  close(key: string): { wage: Wage; day: Day } | null { const w = this.wage(), day = this.day; this.day = blank(); this.tour = {}; if (!w || this.paid.has(key)) return null; this.paid.add(key); this.credits += w.total; this.total.days++; return { wage: w, day }; }
  has(id: string) { const g = gear(id); return !!g && (g.cost === 0 || this.owned.has(id)); }
  /** por qué no se puede conseguir todavía, o null */ why(id: string) { const g = gear(id); if (!g) return 'No existe'; if (this.has(id)) return null; if (this.level < g.level) return `Desde el nivel ${g.level}`; return this.credits < g.cost ? `Te faltan ${g.cost - this.credits} créditos` : null; }
  buy(id: string) { const g = gear(id); if (!g || this.has(id) || this.why(id)) return false; this.credits -= g.cost; this.owned.add(id); this.worn[g.slot] = id; return true; }
  wear(id: string) { const g = gear(id); if (!g || !this.has(id)) return false; this.worn[g.slot] = id; return true; }
  using(s: Slot): Gear { const g = gear(this.worn[s] ?? ''); return g && g.slot === s && this.has(g.id) ? g : GEAR.find((q) => q.slot === s)!; }
  get count() { return this.owned.size; }
  /** créditos gastados, para comprobar que las cuentas cuadran */ get spent() { let n = 0; for (const id of this.owned) n += gear(id)?.cost ?? 0; return n; }
  reset() { this.xp = this.credits = 0; this.owned.clear(); this.worn = {}; this.paid.clear(); this.log = []; this.dist = this.laps = 0; this.tour = {}; this.day = blank(); this.total = none(); this.bike = 'moto-0'; }
  save(): Saved { return { v: 2, xp: this.xp, credits: this.credits, owned: [...this.owned], worn: { ...this.worn }, paid: [...this.paid].slice(-400), epoch: this.epoch, dist: this.dist, laps: this.laps, tour: JSON.parse(JSON.stringify(this.tour)), log: this.log.map((l) => [...l] as [string, number]), day: { ...this.day, seen: { ...this.day.seen } }, total: { ...this.total }, bike: this.bike }; }
  /** Las partidas de antes no traen trayectoria: empiezan de cero. Las anteriores a los niveles conservan XP, créditos y equipo. */
  restore(s?: Partial<Saved>) {
    this.reset(); if (!s || typeof s !== 'object') return; this.xp = num(s.xp); this.credits = num(s.credits); this.epoch = num(s.epoch); this.dist = num(s.dist); this.laps = num(s.laps);
    // quien ya había dejado las prácticas con los rangos antiguos no vuelve a ellas
    if (s.v !== 2 && this.xp >= 400) this.xp = Math.max(this.xp, FROM[RANKS[1].level]);
    if (s.tour && typeof s.tour === 'object') for (const k of Object.keys(s.tour)) if (Array.isArray(s.tour[k])) this.tour[k] = s.tour[k].filter((v) => typeof v === 'number');
    for (const id of Array.isArray(s.owned) ? s.owned : []) if (gear(id)) this.owned.add(id);
    for (const k of Object.keys(SLOTS) as Slot[]) { const id = s.worn?.[k]; if (id && gear(id)?.slot === k && this.has(id)) this.worn[k] = id; }
    for (const k of Array.isArray(s.paid) ? s.paid : []) if (typeof k === 'string') this.paid.add(k);
    if (Array.isArray(s.log)) this.log = s.log.filter((l) => Array.isArray(l) && typeof l[0] === 'string').slice(0, 8);
    pick(this.day, s.day); pick(this.total, s.total); if (s.day?.seen && typeof s.day.seen === 'object') for (const k of Object.keys(s.day.seen)) this.day.seen[k] = num(s.day.seen[k]);
    this.bike = typeof s.bike === 'string' && gear(s.bike)?.slot === 'moto' && this.has(s.bike) ? s.bike : this.using('moto').id;
  }
}
