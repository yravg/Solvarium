// Record an update in the What's new tour (src/workspace/logic/whatsNew.js): one command per finished wave item.
//   node scripts/whatsnew-add.mjs --release w7 --id L-14 --status new --title "Short title" --summary "One or two sentences." \
//        --step "F19|f19-cpm-dir|Point at this control.|{\"page\":\"cpm\"}" [--step "tab:gantt||Second step."] [--gap "what is still missing"]
// A step is "<F-id or tab:<tab>>|<data-testid or empty>|<text>|<props JSON, optional>". --release-new "id|yyyy-mm-dd|Title" starts a release first (it goes at the top).
// --file <path> edits another copy (the test uses it); --dry prints the entry and writes nothing. Run `node scripts/test-whatsnew.mjs` after: it checks windows and targets.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT = path.join(HERE, '..', 'src', 'workspace', 'logic', 'whatsNew.ts');

function parse(argv) {
  const o = { step: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry') o.dry = true;
    else if (a.startsWith('--')) { const v = argv[++i]; if (v === undefined) throw new Error(a + ' needs a value'); if (a === '--step') o.step.push(v); else o[a.slice(2)] = v; }
    else throw new Error('unexpected ' + a);
  }
  return o;
}
const q = (s) => "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";

export function entryLine(o) {
  if (!/^[A-Za-z0-9][A-Za-z0-9-]*$/.test(o.id || '')) throw new Error('--id: letters, digits and - only');
  if (!['new', 'improved', 'soon'].includes(o.status)) throw new Error('--status: new | improved | soon');
  if (!o.title || !o.summary) throw new Error('--title and --summary are required');
  if (!o.step.length) throw new Error('at least one --step is required');
  const steps = o.step.map((raw) => {
    const [where, target, text, props] = raw.split('|');
    if (!where || !text) throw new Error('--step "<window or tab:name>|<testid>|<text>|<props json>": ' + raw);
    if (props) JSON.parse(props); // fail here, not in the browser
    const open = where.startsWith('tab:') ? `t(${q(where.slice(4))}, ${target ? q(target) : 'null'}, ${q(text)})` : `s(${q(where)}, ${target ? q(target) : 'null'}, ${q(text)}${props ? ', ' + props : ''})`;
    return open;
  });
  const core = `e(${q(o.id)}, ${q(o.status)}, ${q(o.title)}, ${q(o.summary)},\n      ${steps.join(',\n      ')})`;
  return '    ' + (o.gap ? `gap(${core}, ${q(o.gap)})` : core) + ',\n';
}

export function addEntry(src, o) {
  if (src.includes(`e(${q(o.id)},`)) throw new Error(o.id + ' is already recorded');
  let out = src;
  if (o['release-new']) {
    const [id, date, title] = o['release-new'].split('|');
    if (!id || !/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !title) throw new Error('--release-new "id|yyyy-mm-dd|Title"');
    if (out.includes(`{ id: ${q(id)}, date:`)) throw new Error('release ' + id + ' exists');
    out = out.replace(/export const RELEASES(?::\s*[^=]+)?\s*=\s*\[\n/, (m) => `${m}  { id: ${q(id)}, date: ${q(date)}, title: ${q(title)}, entries: [\n  ] },\n`);
    o.release = o.release || id;
  }
  if (!o.release) throw new Error('--release <id> is required (or --release-new)');
  const at = out.indexOf(`{ id: ${q(o.release)}, date:`);
  if (at < 0) throw new Error('no release ' + o.release);
  const end = out.indexOf('\n  ] },', at);
  if (end < 0) throw new Error('release ' + o.release + ' has no closing line');
  return out.slice(0, end + 1) + entryLine(o) + out.slice(end + 1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const o = parse(process.argv.slice(2)), file = o.file || DEFAULT;
    const src = fs.readFileSync(file, 'utf8'), crlf = src.includes('\r\n');
    const next = addEntry(src.replace(/\r\n/g, '\n'), o);
    if (o.dry) console.log(entryLine(o));
    else { fs.writeFileSync(file, crlf ? next.replace(/\n/g, '\r\n') : next); console.log('recorded ' + o.id + ' in ' + path.relative(process.cwd(), file)); }
  } catch (err) { console.error('whatsnew-add: ' + err.message); process.exit(1); }
}
