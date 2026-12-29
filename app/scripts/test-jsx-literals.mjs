// i18n guard: no new hard-coded English text in JSX. Scans src/**/*.jsx for text a user reads (JSX text runs, text attributes,
// string literals inside JSX expressions, toast messages) and fails on any literal that is not already in jsx-literals.baseline.json.
// Heuristics follow scripts/i18n-extract.mjs. A hit is fixed by moving the text to an i18n row and calling tr('key').
//   node scripts/test-jsx-literals.mjs            check against the baseline
//   node scripts/test-jsx-literals.mjs --update   rewrite the baseline (only when a literal is deliberately English, say a code sample)
//   node scripts/test-jsx-literals.mjs --list     print every hit
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { parse } from '@babel/parser';
import _traverse from '@babel/traverse';
import { GLOSSARY } from '../src/i18n/glossary.ts';
const traverse = _traverse.default;

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(here, '../src');
const BASE = path.join(here, 'jsx-literals.baseline.json');

const ATTRS = new Set(['title', 'placeholder', 'aria-label', 'alt', 'label']);
const TECH = new Set(['className', 'style', 'key', 'id', 'type', 'name', 'value', 'kind', 'variant', 'tone', 'size', 'icon', 'href', 'src', 'd', 'fill',
  'stroke', 'transform', 'viewBox', 'unit', 'cls', 'area', 'tab', 'sub', 'mode', 'field', 'k', 'color', 'col', 'bg', 'fg', 'width', 'height', 'file',
  'board', 'testid', 'align', 'cat', 'status', 'state', 'dir', 'role', 'htmlFor', 'accept', 'download', 'target', 'rel', 'format', 'fmt', 'ink']);
const PROPS = new Set(['label', 'title', 'head', 'text', 'hint', 'caption', 'desc', 'note', 'help', 'tip', 'lbl', 'cap', 'what', 'why', 'msg', 'empty', 'body', 'detail', 'placeholder']);
const GL = new Set(GLOSSARY);
const UNITS = new Set(['d', 'h', 'wd', 'cd', 'mo', 'wk', 'min', 'k', 'm', 'x', 'vs', 'n', 'rev']);
const wordy = (s) => (s.replace(/\{\w+\}/g, ' ').match(/[A-Za-z][A-Za-z'’-]*/g) || [])
  .some(w => w.length > 1 && !GL.has(w) && !UNITS.has(w.toLowerCase()) && !/^[A-Z0-9]{1,5}$/.test(w) && !/^(ms|px|em|pt)$/.test(w));
const texty = (s) => wordy(s) && (/[A-Za-z]{2,}[^\n]*\s+\S/.test(s.trim()) || /^[A-Z][a-z]{2,}/.test(s)) && !/^[a-z0-9_.-]+$/.test(s) && !/^(#|\.|\/|https?:)/.test(s);

// CSS class names: a literal made only of these is a class list, not text.
const CSS = new Set();
for (const f of fs.readdirSync(SRC, { recursive: true }).filter(x => x.endsWith('.css')))
  for (const m of fs.readFileSync(path.join(SRC, f), 'utf8').matchAll(/\.([A-Za-z][\w-]*)/g)) CSS.add(m[1]);
const classy = (s) => s.trim().split(/\s+/).every(w => CSS.has(w));

function cleanJsx(v) { // React's JSX text rule
  const lines = v.split(/\r\n|\n|\r/); let out = '';
  lines.forEach((l, i) => {
    let t = l.replace(/\t/g, ' ');
    if (i > 0) t = t.replace(/^ +/, '');
    if (i < lines.length - 1) t = t.replace(/ +$/, '');
    if (t) out += (out ? ' ' : '') + t;
  });
  return out;
}
const customEl = (attrPath) => { const n = attrPath.parentPath.node.name; return n.type !== 'JSXIdentifier' || /^[A-Z]/.test(n.name); };
function textAttrOk(attrPath) {
  const n = attrPath.node.name.name;
  if (typeof n !== 'string' || n.startsWith('data-') || n.startsWith('on')) return false;
  return ATTRS.has(n) || (customEl(attrPath) && !TECH.has(n));
}

export function scan(src) {
  const hits = [];
  const add = (node, text) => hits.push({ line: node.loc.start.line, text: text.replace(/\s+/g, ' ').trim() });
  const ast = parse(src, { sourceType: 'module', plugins: ['jsx', 'typescript'] });
  traverse(ast, {
    JSXText(p) { const t = cleanJsx(p.node.value); if (t && wordy(t)) add(p.node, t); },
    JSXAttribute(p) {
      const v = p.node.value;
      if (v && v.type === 'StringLiteral' && textAttrOk(p) && (ATTRS.has(p.node.name.name) ? wordy(v.value) : texty(v.value))) add(v, v.value);
    },
    StringLiteral(p) {
      const s = p.node.value, par = p.parent;
      if (par.type === 'JSXAttribute' || par.type === 'ImportDeclaration' || par.type === 'ExportNamedDeclaration' || par.type === 'MemberExpression' || par.type === 'SwitchCase') return;
      if (par.type === 'ObjectProperty' && par.key === p.node) return;
      if (par.type === 'ObjectProperty' && par.value === p.node && PROPS.has(par.key.name || par.key.value) && texty(s) && !classy(s)) { add(p.node, s); return; }
      if (par.type === 'BinaryExpression' && par.operator !== '+') return;
      if (par.type === 'CallExpression') { // toast('...') and friends
        const c = par.callee, nm = c.type === 'MemberExpression' ? c.property.name : c.name;
        if (/^(toast|confirm|alert|setNote)$/.test(nm) && par.arguments[0] === p.node && wordy(s)) add(p.node, s);
        return;
      }
      if (!p.findParent(x => x.isJSXExpressionContainer()) || par.type === 'NewExpression' || par.type === 'ArrayExpression') return;
      const ap = p.findParent(x => x.isJSXAttribute());
      if (ap && !textAttrOk(ap)) return;
      if (p.findParent(x => x.isObjectProperty() && /^(style|className|key|id)$/.test(x.node.key.name || x.node.key.value || ''))) return;
      if (texty(s) && !classy(s)) add(p.node, s);
    },
  });
  return hits;
}

const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.jsx') ? [path.join(d, e.name)] : []));
export function scanAll() {
  const out = [];
  for (const f of walk(SRC)) {
    const rel = path.relative(SRC, f).split(path.sep).join('/');
    let hits; try { hits = scan(fs.readFileSync(f, 'utf8')); } catch (e) { out.push({ file: rel, line: 0, text: 'PARSE ERROR ' + e.message }); continue; }
    for (const h of hits) out.push({ file: rel, ...h });
  }
  return out;
}

if (import.meta.url === 'file:///' + process.argv[1].split(path.sep).join('/') || process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const all = scanAll();
  const key = (h) => h.file + '|' + h.text;
  if (process.argv.includes('--list')) { for (const h of all) console.log(h.file + ':' + h.line + '  ' + h.text); console.log(all.length + ' hits'); process.exit(0); }
  if (process.argv.includes('--update')) {
    fs.writeFileSync(BASE, JSON.stringify([...new Set(all.map(key))].sort(), null, 0).replace(/","/g, '",\n"') + '\n');
    console.log('baseline written: ' + new Set(all.map(key)).size + ' entries'); process.exit(0);
  }
  const base = new Set(JSON.parse(fs.readFileSync(BASE, 'utf8')));
  const fresh = all.filter(h => !base.has(key(h)));
  const left = new Set(all.map(key));
  const stale = [...base].filter(k => !left.has(k));
  let fail = 0, pass = 0;
  const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS  ' : 'FAIL  ') + m); };
  ok(!all.some(h => h.text.startsWith('PARSE ERROR')), 'every .jsx file parses');
  ok(!fresh.length, 'no new hard-coded JSX text (' + all.length + ' known literals in the baseline)');
  for (const h of fresh.slice(0, 40)) console.log('   new literal  ' + h.file + ':' + h.line + '  ' + h.text.slice(0, 100));
  ok(!stale.length, 'baseline has no entry that was fixed or removed (run --update to drop ' + stale.length + ')');
  for (const k of stale.slice(0, 10)) console.log('   stale  ' + k.slice(0, 120));
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
