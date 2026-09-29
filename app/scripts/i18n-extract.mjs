// F40 codemod: move user-visible strings of JSX files into src/i18n/en.js as tr('key') calls.
// Usage: node scripts/i18n-extract.mjs <file.jsx> ...   (rewrites files in place, merges keys into en.js)
// Handles: JSX text runs (text + {expr} slots become one template), text attributes, string and
// template literals inside JSX, UI-named object properties (getter at module scope), ctx.toast('...').
// Re-running is safe: already-extracted code has no plain text left to match.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { parse } from '@babel/parser';
import _traverse from '@babel/traverse';
import { GLOSSARY } from '../src/i18n/glossary.js';
const traverse = _traverse.default;

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(here, '../src');
const EN = path.join(SRC, 'i18n/en.js');
const en = (await import('file://' + EN.split(path.sep).join('/') + '?' + Date.now())).default;
const table = { ...en };

const ATTRS = new Set(['title', 'placeholder', 'aria-label', 'alt', 'label']);
const TECH = new Set(['className', 'style', 'key', 'id', 'type', 'name', 'value', 'kind', 'variant', 'tone', 'size', 'icon', 'href', 'src', 'd', 'fill',
  'stroke', 'transform', 'viewBox', 'unit', 'cls', 'area', 'tab', 'sub', 'mode', 'field', 'k', 'color', 'col', 'bg', 'fg', 'width', 'height', 'file',
  'board', 'testid', 'align', 'cat', 'status', 'state', 'dir', 'role', 'htmlFor', 'accept', 'download', 'target', 'rel', 'format', 'fmt', 'ink']);
const PROPS = new Set(['label', 'title', 'head', 'text', 'hint', 'caption', 'desc', 'note', 'help', 'tip', 'lbl', 'cap', 'what', 'why', 'msg',
  'empty', 'body', 'sub', 'detail', 'action', 'btn', 'h', 'caveat', 'short', 'long', 'tag', 'q', 'a']);
const GL = new Set(GLOSSARY);
const UNITS = new Set(['d', 'h', 'wd', 'cd', 'mo', 'wk', 'min', 'k', 'm', 'x', 'vs', 'n', 'rev']);

// Worth translating: has a word that is not a locked term, code or unit.
function wordy(s) {
  const words = s.replace(/\{\w+\}/g, ' ').match(/[A-Za-z][A-Za-z'’-]*/g) || [];
  return words.some(w => w.length > 1 && !GL.has(w) && !UNITS.has(w.toLowerCase()) && !/^[A-Z0-9]{1,5}$/.test(w) && !/^(ms|px|em|pt)$/.test(w));
}
// Stricter test for bare string literals (they are often ids or class names).
const texty = (s) => wordy(s) && (/[A-Za-z]{2,}[^\n]*\s+\S/.test(s.trim()) || /^[A-Z][a-z]{2,}/.test(s)) && !/^[a-z0-9_.-]+$/.test(s) && !/^(#|\.|\/|https?:)/.test(s);

function areaOf(file) {
  const rel = path.relative(path.join(SRC, 'views'), file).split(path.sep);
  return rel[0] === 'analysis' ? (rel.length > 2 ? rel[1] : 'shell') : rel[0].replace(/\.jsx?$/, '').toLowerCase();
}
function keyFor(area, text) {
  let slug = text.replace(/\{\w+\}/g, ' ').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  if (slug.length > 40) slug = slug.slice(0, 40).replace(/_[^_]*$/, '');
  slug = slug || 'x';
  let k = area + '.' + slug, n = 2;
  while (table[k] != null && table[k] !== text) k = area + '.' + slug + '_' + n++;
  table[k] = text;
  return k;
}
const q = (s) => JSON.stringify(s).replace(/^"|"$/g, '').replace(/'/g, "\\'").replace(/\\"/g, '"');
const call = (k, slots) => `tr('${k}'${slots && slots.length ? ', { ' + slots.map(([n, src]) => (n === src ? n : `${n}: ${src}`)).join(', ') + ' }' : ''})`;

function applyEdits(src, edits) {
  edits.sort((a, b) => b.start - a.start);
  let last = Infinity;
  for (const e of edits) { if (e.end > last) continue; src = src.slice(0, e.start) + e.text + src.slice(e.end); last = e.start; }
  return src;
}
const P = (src) => parse(src, { sourceType: 'module', plugins: ['jsx'] });
const hasJsx = (p) => { let f = false; p.traverse({ JSXElement() { f = true; }, JSXFragment() { f = true; } }); return f; };
const inFunction = (p) => !!p.getFunctionParent();

function attrName(p) { const a = p.findParent(x => x.isJSXAttribute()); return a ? (a.node.name.name || '') : null; }
function isCustomEl(attrPath) { const el = attrPath.parentPath.node.name; return el.type !== 'JSXIdentifier' || /^[A-Z]/.test(el.name); }
function textAttrOk(attrPath) {
  const n = attrPath.node.name.name;
  if (typeof n !== 'string' || n.startsWith('data-') || n.startsWith('on')) return false;
  return ATTRS.has(n) || (isCustomEl(attrPath) && !TECH.has(n));
}

// CSS class names in the app: a literal made only of these is a class list, not text.
const CSS = new Set();
for (const f of [path.join(SRC, 'styles.css'), ...fs.readdirSync(path.join(SRC, 'views/analysis'), { recursive: true }).filter(x => x.endsWith('.css')).map(x => path.join(SRC, 'views/analysis', x))])
  for (const m of fs.readFileSync(f, 'utf8').matchAll(/\.([A-Za-z][\w-]*)/g)) CSS.add(m[1]);
const classy = (s) => s.trim().split(/\s+/).every(w => CSS.has(w));
const FILEISH = /download|write|csv|xlsx|export|save|blob|file|filename|setItem|getItem|log|error|warn/i;
const isStr = (n) => n.type === 'StringLiteral' || n.type === 'TemplateLiteral';
const stringy = (n) => isStr(n) || (n.type === 'BinaryExpression' && n.operator === '+' && (stringy(n.left) || stringy(n.right)));
const leaves = (n) => [n.left, n.right].flatMap(x => (x.type === 'BinaryExpression' && x.operator === '+' && stringy(x) ? leaves(x) : [x]));
// Literals the file compares against, switches on or uses as keys: never translate those.
function usedAsValue(ast) {
  const out = new Set();
  traverse(ast, {
    BinaryExpression(p) { if (/^[!=]==?$/.test(p.node.operator)) for (const x of [p.node.left, p.node.right]) if (x.type === 'StringLiteral') out.add(x.value); },
    SwitchCase(p) { if (p.node.test && p.node.test.type === 'StringLiteral') out.add(p.node.test.value); },
    CallExpression(p) { for (const a of p.node.arguments) if (a.type === 'StringLiteral') out.add(a.value); },
  });
  return out;
}
function blocked(p) {
  const ap = p.findParent(x => x.isJSXAttribute() || x.isFunction());
  if (ap && ap.isJSXAttribute() && !textAttrOk(ap)) return true;
  if (p.findParent(x => x.isObjectProperty() && /^(style|className|key|id|fontFamily|border\w*|grid\w*)$/.test(x.node.key.name || x.node.key.value || ''))) return true;
  return !!p.findParent(x => x.isCallExpression() && FILEISH.test(x.node.callee.type === 'MemberExpression' ? x.node.callee.property.name || '' : x.node.callee.name || ''));
}

// Pass C: string concatenations become one template; texty literals in arrays and ternaries inside functions.
function passC(src, area) {
  const ast = P(src), vals = usedAsValue(ast), edits = [];
  traverse(ast, {
    BinaryExpression(p) {
      const n = p.node;
      if (n.operator !== '+' || !stringy(n) || (p.parent.type === 'BinaryExpression' && p.parent.operator === '+' && stringy(p.parent)) || !inFunction(p) || blocked(p)) return;
      const slots = []; let text = ''; let lit = '';
      for (const x of leaves(n)) {
        if (x.type === 'StringLiteral') { text += x.value; lit += x.value; }
        else if (x.type === 'TemplateLiteral') x.quasis.forEach((qs, i) => { text += qs.value.cooked; lit += qs.value.cooked; const e = x.expressions[i]; if (e) text += '{' + slotName(e, src.slice(e.start, e.end), slots) + '}'; });
        else text += '{' + slotName(x, src.slice(x.start, x.end), slots) + '}';
      }
      if (!texty(lit) || classy(lit) || /\n/.test(lit) || (lit.match(/,/g) || []).length > 2 || /\{/.test(lit)) return;
      edits.push({ start: n.start, end: n.end, text: call(keyFor(area, text), slots) });
      p.skip();
    },
    StringLiteral(p) {
      const s = p.node.value, par = p.parent;
      if (!/^(ArrayExpression|ConditionalExpression|LogicalExpression)$/.test(par.type) || (par.type === 'ConditionalExpression' && par.test === p.node)) return;
      if (!inFunction(p) || !texty(s) || classy(s) || vals.has(s) || blocked(p) || p.findParent(x => x.isBinaryExpression() && x.node.operator !== '+')) return;
      if (p.findParent(x => x.isBinaryExpression() && x.node.operator === '+' && stringy(x.node))) return; // handled as a concatenation
      edits.push({ start: p.node.start, end: p.node.end, text: call(keyFor(area, s)) });
    },
  });
  return applyEdits(src, edits);
}

// Pass A: attributes, literals inside JSX, object properties, toasts.
function passA(src, area, file) {
  const edits = [];
  traverse(P(src), {
    JSXAttribute(p) {
      const v = p.node.value;
      if (v && v.type === 'StringLiteral' && textAttrOk(p) && (ATTRS.has(p.node.name.name) ? wordy(v.value) : texty(v.value)))
        edits.push({ start: v.start, end: v.end, text: `{${call(keyFor(area, v.value))}}` });
    },
    StringLiteral(p) {
      const s = p.node.value, par = p.parent;
      if (par.type === 'JSXAttribute' || par.type === 'ImportDeclaration' || par.type === 'ExportNamedDeclaration') return;
      if (par.type === 'ObjectProperty' && par.key === p.node) return;
      if (par.type === 'BinaryExpression' && par.operator !== '+') return;
      if (par.type === 'SwitchCase' || par.type === 'MemberExpression') return;
      // toast / confirm messages
      if (par.type === 'CallExpression') {
        if (blocked(p)) return;
        const c = par.callee; const nm = c.type === 'MemberExpression' ? c.property.name : c.name;
        if (/^(toast|confirm|alert|setNote|kpi)$/.test(nm) && par.arguments[0] === p.node && wordy(s)) edits.push({ start: p.node.start, end: p.node.end, text: call(keyFor(area, s)) });
        return;
      }
      if (par.type === 'ObjectProperty' && par.value === p.node) {
        const k = par.key.name || par.key.value;
        if (!PROPS.has(k) || !texty(s) || /demo\.js$/.test(file)) return;
        if (inFunction(p)) edits.push({ start: p.node.start, end: p.node.end, text: call(keyFor(area, s)) });
        else if (!par.computed && !par.shorthand) edits.push({ start: par.start, end: par.end, text: `get ${par.key.type === 'Identifier' ? k : JSON.stringify(k)}() { return ${call(keyFor(area, s))}; }` });
        return;
      }
      if (!p.findParent(x => x.isJSXExpressionContainer())) return;
      const an = attrName(p);
      if (an !== null) { const ap = p.findParent(x => x.isJSXAttribute()); if (!textAttrOk(ap)) return; }
      if (par.type === 'CallExpression' || par.type === 'NewExpression' || par.type === 'ArrayExpression') return;
      if (texty(s)) edits.push({ start: p.node.start, end: p.node.end, text: call(keyFor(area, s)) });
    },
    TemplateLiteral(p) {
      if (p.parent.type === 'TaggedTemplateExpression' || !p.findParent(x => x.isJSXExpressionContainer())) return;
      const an = attrName(p);
      if (an !== null && !textAttrOk(p.findParent(x => x.isJSXAttribute()))) return;
      if (p.parent.type === 'CallExpression' || p.parent.type === 'BinaryExpression' && p.parent.operator !== '+') return;
      const slots = []; let text = '';
      p.node.quasis.forEach((qs, i) => {
        text += qs.value.cooked;
        const e = p.node.expressions[i];
        if (e) { const esrc = src.slice(e.start, e.end); const nm = slotName(e, esrc, slots); text += '{' + nm + '}'; }
      });
      if (!texty(text.replace(/\{\w+\}/g, 'x'))) return;
      edits.push({ start: p.node.start, end: p.node.end, text: call(keyFor(area, text), slots) });
    },
  });
  return applyEdits(src, edits);
}

function slotName(e, esrc, slots) {
  const hit = slots.find(s => s[1] === esrc);
  if (hit) return hit[0];
  let nm = e.type === 'Identifier' ? e.name : e.type === 'MemberExpression' && !e.computed ? e.property.name : 'v' + slots.length;
  if (!/^[A-Za-z_]\w*$/.test(nm) || nm === 'tr') nm = 'v' + slots.length;
  while (slots.some(s => s[0] === nm)) nm += '_';
  slots.push([nm, esrc]);
  return nm;
}

// React's JSX text rule: drop whitespace lines, trim line joins, join lines with one space.
function cleanJsx(v) {
  const lines = v.split(/\r\n|\n|\r/);
  let out = '';
  lines.forEach((l, i) => {
    let t = l.replace(/\t/g, ' ');
    if (i > 0) t = t.replace(/^ +/, '');
    if (i < lines.length - 1) t = t.replace(/ +$/, '');
    if (t) { if (out) out += ' '; out += t; }
  });
  return out;
}

// Pass B: runs of JSX text + simple {expr} children become one tr() template.
function passB(src, area) {
  const edits = [];
  const visit = (p) => {
    const kids = p.get('children');
    let run = [];
    const flush = () => {
      while (run.length && run[run.length - 1].isJSXText() && !cleanJsx(run[run.length - 1].node.value)) run.pop();
      while (run.length && run[0].isJSXText() && !cleanJsx(run[0].node.value)) run.shift();
      if (run.some(k => k.isJSXText())) {
        const slots = []; let text = '';
        for (const k of run) {
          if (k.isJSXText()) text += cleanJsx(k.node.value);
          else { const e = k.node.expression; text += '{' + slotName(e, src.slice(e.start, e.end), slots) + '}'; }
        }
        if (wordy(text)) {
          const a = run[0].node, b = run[run.length - 1].node;
          // keep the run's own leading/trailing same-line spaces out of the key, but render them
          const m = /^( *)([\s\S]*?)( *)$/.exec(text);
          edits.push({ start: a.start, end: b.end, text: (m[1] ? `{' '}` : '') + `{${call(keyFor(area, m[2]), slots)}}` + (m[3] ? `{' '}` : '') });
        }
      }
      run = [];
    };
    for (const k of kids) {
      if (k.isJSXText()) run.push(k);
      else if (k.isJSXExpressionContainer() && k.node.expression.type !== 'JSXEmptyExpression' && !hasJsx(k)) run.push(k);
      else flush();
    }
    flush();
  };
  traverse(P(src), { JSXElement: visit, JSXFragment: visit });
  return applyEdits(src, edits);
}

function addImport(src, file) {
  if (!/\btr\(/.test(src) || /import \{[^}]*\btr\b[^}]*\} from '[^']*i18n\/index\.js'/.test(src)) return src;
  let rel = path.relative(path.dirname(file), path.join(SRC, 'i18n/index.js')).split(path.sep).join('/');
  if (!rel.startsWith('.')) rel = './' + rel;
  const imports = [...src.matchAll(/^import [^;]+;/gm)];
  const at = imports.length ? imports[imports.length - 1].index + imports[imports.length - 1][0].length : 0;
  return src.slice(0, at) + (at ? '\n' : '') + `import { tr } from '${rel}';` + (at ? '' : '\n') + src.slice(at);
}

for (const f of process.argv.slice(2)) {
  const file = path.resolve(f), area = areaOf(file);
  const before = fs.readFileSync(file, 'utf8');
  if (/\b(const|let|var|function)\s+tr\b|\(tr\)|\btr\s*=>/.test(before)) { console.error('skip (binds tr): ' + f); continue; }
  let s = passC(before, area);
  s = passA(s, area, file);
  s = passB(s, area);
  s = addImport(s, file);
  P(s); // must still parse
  if (s !== before) { fs.writeFileSync(file, s); console.log('rewrote ' + path.relative(SRC, file)); }
}

// Write en.js grouped by area.
const groups = {};
for (const [k, v] of Object.entries(table)) (groups[k.split('.')[0]] ||= []).push([k, v]);
let out = '// English source table (F40). Keys: <area>.<slug>. Every other table must have exactly these keys (test:i18n).\nexport default {\n';
for (const g of Object.keys(groups).sort()) {
  out += `  // ${g}\n`;
  for (const [k, v] of groups[g].sort((a, b) => a[0].localeCompare(b[0]))) out += `  '${k}': '${q(v)}',\n`;
}
fs.writeFileSync(EN, out + '};\n');
console.log(Object.keys(table).length + ' keys in en.js');
