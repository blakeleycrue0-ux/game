/**
 * Catálogo de la radio. Recorre el código, saca cada frase que puede decir alguien y escribe la tabla de Docs/RADIO.md.
 *   node scripts/voces.mjs [catalogo.json]     el .json es la entrada de scripts/voces.py
 * Acaba con error si alguna frase del catálogo no tiene archivo de voz.
 */
import fs from 'node:fs'; import { createServer, parseSync } from 'vite';
const server = await createServer({ server: { port: 0, hmr: false }, logLevel: 'error' }), V = await server.ssrLoadModule('/src/core/voices.ts'), M = await server.ssrLoadModule('/src/game/missions.ts');
const all = [...M.MISSIONS, ...M.CASES], places = [...new Set([...M.MISSIONS.map((m) => m.place), ...M.PARTS.map((p) => `Pista azul, ${p}`)])], rows = new Map(), odd = new Set();
const add = (who, text) => { if (who === 'Bravo' && /Charlie/.test(text) || who === 'Charlie' && /Bravo/.test(text)) return; for (const s of V.sentences(text)) rows.set(V.voiceId(who, s), { who, text: s }); };
const TEAMS = ['Bravo', 'Charlie'];
/** valores posibles de lo que se mete en una frase */
const VALUES = [[/mission\.place$|^m\.place$/, places], [/call\[0\]$/, all.map((m) => m.call[0])], [/\.call(\.join\(' '\))?$/, all.flatMap((m) => m.call)], [/\.prio$/, Object.keys(M.LEVEL)], [/^(t|q|this)\.name$|^n$|^name$/, TEAMS]];
const run = (code, f) => {
  const txt = (n) => code.slice(n.start, n.end);
  const values = (n) => {
    if (n.type === 'Literal') return typeof n.value === 'string' ? [n.value] : []; if (['ParenthesizedExpression', 'TSAsExpression'].includes(n.type)) return values(n.expression); if (n.type === 'SpreadElement') return values(n.argument);
    if (n.type === 'ConditionalExpression') return [...values(n.consequent), ...values(n.alternate)]; if (n.type === 'ArrayExpression') return n.elements.flatMap(values);
    if (n.type === 'TemplateLiteral') return n.expressions.reduce((a, e, i) => { const v = values(e), q = n.quasis[i + 1].value.cooked; return a.flatMap((x) => v.map((y) => x + y + q)); }, [n.quasis[0].value.cooked]);
    const src = txt(n), k = VALUES.find(([r]) => r.test(src)); if (k) return k[1]; if (!/^(x|t|text|label|who|lines|l|w|opts)$|label\.|c\[|lines\[|m\.(finding|after|need)|FIND|t\.join/.test(src)) odd.add(src); return [];
  };
  const walk = (n) => {
    if (n.type === 'CallExpression') {
      const path = txt(n.callee), name = path.split('.').pop(), a = n.arguments;
      if (name === 'tell') values(a[0]).forEach((t) => add('Tú', t));
      else if (name === 'at' && a.length > 2) a.slice(2).flatMap(values).forEach((t) => add('Central', t));
      else if (name === 'say' && a.length === 1) values(a[0]).forEach((t) => add('Central', t));
      else if (['say', 'chat', 'talk', 'ask'].includes(name) && a.length > 1) {
        const local = path === 'talk', who = /^HURT/.test(txt(a[0])) ? ['Accidentado', 'Accidentada'] : values(a[0]), lines = local ? [a[2]] : path === 'this.say' || path === 'this.h.say' ? a.slice(1) : [a[1]];
        for (const w of who) for (const t of lines.flatMap(values)) add(w, t);
        if (path === 'this.talk' && a[2].type === 'ArrayExpression') values(a[2]).forEach((t) => add('Tú', t));
      }
    }
    if (n.type === 'VariableDeclarator' && n.init) {
      const id = n.id.name; if (id === 'CHAT') for (const e of n.init.elements) { const [w, t, r] = values(e); add(w, t); add('Central', r); }
      if (id === 'FIND') n.init.properties.forEach((p) => TEAMS.forEach((w) => add(w, p.value.value))); if (id === 'opts' && n.init.type === 'ArrayExpression') values(n.init).forEach((t) => add('Tú', t));
    }
    for (const k in n) { const v = n[k]; if (v && typeof v === 'object') Array.isArray(v) ? v.forEach((q) => q?.type && walk(q)) : v.type && walk(v); }
  };
  walk(parseSync(`${f}.ts`, code).program);
};
for (const f of ['game', 'teams']) run(fs.readFileSync(`src/game/${f}.ts`, 'utf8'), f);
for (const m of all) for (const t of [m.finding, m.after]) if (t) add(m.fem ? 'Accidentada' : 'Accidentado', t);
add('Central', 'Patrulla Alfa, aquí Central. Prueba de radio.');
const list = [...rows].map(([id, r]) => ({ id, ...r })).sort((a, b) => a.who.localeCompare(b.who, 'es') || a.text.localeCompare(b.text, 'es'));
if (odd.size) console.log('expresiones sin valores conocidos:', [...odd].join(' | '));
if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify(list, null, 1));
const have = new Set(fs.readdirSync('src/assets/voces').map((f) => f.replace(/\.\w+$/, ''))), none = list.filter((r) => !have.has(r.id));
const doc = fs.readFileSync('Docs/RADIO.md', 'utf8').split('<!-- frases -->')[0];
fs.writeFileSync('Docs/RADIO.md', doc + '<!-- frases -->\n\n| Archivo | Quién | Frase |\n|---|---|---|\n' + list.map((r) => `| \`${r.id}\` | ${r.who} | ${r.text} |`).join('\n') + '\n');
console.log(`${list.length} frases, ${list.length - none.length} con voz`); await server.close(); process.exit(none.length ? 1 : 0);
