// UX-008 (2027-01-01, ledger clarity fix): the "Suggested analyses" dock header and the composer context pill sat side by side,
// both stating "· N activities" (one naming the file type, one the project name). The sub-line now names the file type without
// repeating the count, so the activities figure appears exactly once on the Home page. This suite pins the pure core
// workspace/logic/homeSuggest.ts, the string tables it renders through, and the dedupe contract itself.
// Usage: node scripts/test-home-suggestions.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as S from '../src/workspace/logic/homeSuggest.ts';
import home from '../src/i18n/ws/home.json' with { type: 'json' };

let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? 'PASS  ' : 'FAIL  ') + m); };
const eq = (a, b, m) => {
  const same = JSON.stringify(a) === JSON.stringify(b);
  ok(same, m + (same ? '' : ' :: got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b)));
};
const src = (p) => readFileSync(fileURLToPath(new URL('../src/' + p, import.meta.url)), 'utf8');

const fmt = (tpl, vals) => String(tpl || '').replace(/\{(\w+)\}/g, (_, k) => (vals && vals[k] !== undefined ? String(vals[k]) : '{' + k + '}'));
const block = (lang) => home[lang] || {};

// ---- facts: the open schedule defines the counts, a waiting import defines the file kind
const proj = { activities: [{ id: 'A1' }, { id: 'A2' }, { id: 'A3' }], links: [{ id: 'L1' }], resources: [], rates: {} };
eq(S.facts(proj, 'XER').activities, 3, 'facts counts the activities of the open project');
eq(S.facts(null, null), { kind: null, activities: 0, links: 0, resources: 0, costed: false, p6: false }, 'no project and no waiting file: empty facts, nothing throws');

// ---- suggest: every item labels and why-resolves through the ws.home.sg_* table, in both shipped languages
const langs = ['en', 'id'];
for (const lang of langs) {
  const tab = block(lang);
  const f = S.facts({ activities: new Array(30), links: [], resources: [], rates: {} }, 'PRJ');
  const s = S.suggest(f);
  ok(s.ask.length > 0 && s.open.length > 0, lang + ': a project with activities always offers suggestions');
  const keys = [...s.ask, ...s.open].flatMap((it) => [it.label, it.why]);
  ok(keys.every((k) => typeof tab[k] === 'string' && tab[k].length > 0), lang + ': every label and why resolves to a real string (no raw keys leak)');
  ok(keys.filter((k) => !tab[k]).length === 0, lang + ': zero unresolved sg_ keys');
}

// ---- UX-008 regression guard: the sub-line never restates the activities count, so the number appears exactly once
// (on the composer context pill / side count) and the two neighbouring chips can never repeat it side by side
for (const lang of langs) {
  const tab = block(lang);
  const word = lang === 'id' ? 'aktivitas' : 'activities';
  ok(!/\{n\}/.test(tab['ws.home.sg_sub'] || ''), lang + ': sg_sub carries no count placeholder');
  ok(!/\{n\}/.test(tab['ws.home.sg_sub_nokind'] || ''), lang + ': sg_sub_nokind carries no count placeholder');
  ok(!(tab['ws.home.sg_sub'] || '').includes(word), lang + ': sg_sub never states an activities count (the context pill owns that number)');
  ok(!(tab['ws.home.sg_sub_nokind'] || '').includes(word), lang + ': sg_sub_nokind never states an activities count');
  ok(/{kind}/.test(tab['ws.home.sg_sub'] || ''), lang + ': sg_sub still names the file kind');
  // and the rendered pair differs: the sub-line is about the FILE TYPE, the pill is about the PROJECT
  const sub = fmt(tab['ws.home.sg_sub'], { kind: 'XER', n: 94 });
  const pill = fmt(tab['ws.home.ctx'], { name: 'North Star', n: 94, date: '01-Apr-2022' });
  ok(sub !== pill && sub.includes('XER') && !sub.includes('94'), lang + ': rendered sub-line names the kind without the count ("' + sub + '")');
  ok(pill.includes('94 activities') || pill.includes('94 aktivitas'), lang + ': the context pill keeps the single count ("' + pill + '")');
}

// ---- the component renders through the table, never a hard-coded sentence
const view = src('views/HomeSuggest.tsx');
ok(view.includes("tr('ws.home.sg_sub'") && view.includes("tr('ws.home.sg_sub_nokind'"), 'HomeSuggest renders both sub-line variants through tr()');
ok(!/Suggested for a /.test(view), 'no hard-coded suggestion sentence survives in the component');

console.log(fails ? '\n' + fails + ' failure(s)' : '\nAll suggestion-dock string checks passed');
process.exit(fails ? 1 : 0);