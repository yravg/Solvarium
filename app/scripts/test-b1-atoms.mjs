// The atom layer stays real B1 code (src/design/DESIGN.md "Shared pieces"): vendor/yravg-b1/atoms.css is the generator's output, and every declaration in it
// sits verbatim in the B1 rule its comment names, in a vendored file. The check reads the sources itself; it shares no code with the generator but the output test.
//   node scripts/test-b1-atoms.mjs   (npm run test:b1-atoms)
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { generate, P, segmentedCss, VENDOR } from './gen-b1-atoms.mjs';

const postcss = createRequire(import.meta.url)('postcss');
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const lf = (s) => s.replace(/\r/g, ''); // a Windows checkout has CRLF on both the vendored sources and the output
const norm = (v) => v.replace(/var\(--b1-/g, 'var(--').replace(/\s+/g, ' ').trim();

const cache = {};
const rulesOf = (file) => {
  if (cache[file]) return cache[file];
  const blocks = [...readFileSync(join(VENDOR, file), 'utf8').matchAll(/const [A-Z_]*CSS = `([\s\S]*?)`;/g)];
  return (cache[file] = blocks.flatMap(m => { const a = []; postcss.parse(m[1]).walkRules(r => a.push(r)); return a; }));
};

// Problems in a generated sheet: a rule with no named source, a source file that is not vendored, a rule the source lacks, a declaration that is not in it.
function verify(text) {
  const bad = [];
  let rules = 0, decls = 0, comment = null;
  postcss.parse(text).each(n => {
    if (n.type === 'comment') { comment = n.text; return; }
    if (n.type !== 'rule') return;
    const m = /^(\S+) (.+)$/.exec(comment || '');
    comment = null;
    if (!m) { bad.push('no source named on ' + n.selector); return; }
    const [, file, from] = m;
    if (!existsSync(join(VENDOR, file))) { bad.push('unknown source file ' + file); return; }
    if (n.selector === 'html') { // a piece's own variables
      const defs = new Set(rulesOf(file).filter(r => r.selector === from).flatMap(r => r.nodes.filter(d => d.type === 'decl').map(d => d.prop + ':' + norm(d.value))));
      n.walkDecls(d => { decls++; if (!defs.has(d.prop + ':' + norm(d.value))) bad.push('not verbatim: ' + from + ' ' + d.prop); });
      return;
    }
    rules++;
    const src = rulesOf(file).filter(r => r.selectors.includes(from));
    if (!src.length) { bad.push('no such rule in ' + file + ': ' + from); return; }
    const have = new Set(src.flatMap(r => r.nodes.filter(d => d.type === 'decl').map(d => d.prop + ':' + norm(d.value))));
    n.walkDecls(d => { decls++; if (!have.has(d.prop + ':' + norm(d.value))) bad.push('not verbatim: ' + from + ' ' + d.prop + ': ' + d.value); });
  });
  return { bad, rules, decls };
}

const css = readFileSync(join(VENDOR, 'atoms.css'), 'utf8'), g = generate();
ok(!g.missing.length, 'every alias finds its source rule' + (g.missing.length ? ': ' + g.missing.join('; ') : ''));
ok(lf(g.css) === lf(css), 'atoms.css is the generator\'s output: node scripts/gen-b1-atoms.mjs');
const v = verify(css);
ok(!v.bad.length && v.rules > 0, v.rules + ' rules and ' + v.decls + ' declarations verbatim in their named B1 rule' + (v.bad.length ? ': ' + v.bad.slice(0, 5).join('; ') : ''));
ok(P.every(p => existsSync(join(VENDOR, p.file))), 'every source file is vendored');
ok(lf(readFileSync(join(VENDOR, 'segmented.css'), 'utf8')) === lf(segmentedCss()), 'segmented.css is the piece\'s own sheet, unchanged');
ok(!/^html body|:not\(\.b1-full\)/m.test(css), 'rules sit at html X, not above it');

// The guard itself: a changed value, an unknown file and an unnamed rule must all fail.
ok(verify(css.replace(/^ {2}([\w-]+): /m, '  $1: 12345px ')).bad.length > 0, 'a changed declaration fails');
ok(verify(`/* nowhere/gone.tsx .x */\nhtml .x { color: red; }`).bad.some(b => /unknown source file/.test(b)), 'an unknown source file fails');
ok(verify(`html .x { color: red; }`).bad.some(b => /no source named/.test(b)), 'a rule with no source fails');

ok(readFileSync(join(VENDOR, '../../src/design/ui/ui.css'), 'utf8').includes("@import '../../../vendor/yravg-b1/atoms.css';"), 'ui.css loads atoms.css');
console.log(fails ? fails + ' failed' : 'all passed');
process.exit(fails ? 1 : 0);
