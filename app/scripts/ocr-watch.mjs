// OCR-02: keep the OCR improving. The weekly job (.github/workflows/ocr-pin.yml) asks what moved upstream, scores the candidate against
// the pinned engine on the same synthetic scans (scripts/ocr-bench.mjs) and proposes the move only when it reads better.
//   node scripts/ocr-watch.mjs --latest             print { engine, lang, refs } now published (npm registry, GitHub releases)
//   node scripts/ocr-watch.mjs --apply latest.json  write the pin for what is installed (engine, core) + the latest model and reference tags
//   node scripts/ocr-watch.mjs --judge base.json cand.json   exit 0 adopt, 1 keep the pin; prints the reason
// Pure parts (cer, newer, plan, judge) are tested by scripts/test-ocr-watch.mjs.
// The watch list (ocr.pin.json "watch") is where a person or an agent adds a reference worth following: an entry with a GitHub url is
// reported when it publishes a release; only the engine, its core and the language model are moved automatically, and only on a better score.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP, validatePin } from './ocr-assets.mjs';

export const MARGIN = 0.002; // a candidate must cut the character error rate by at least 0.2 points

/** character error rate: edit distance / length of the truth (whitespace folded on both sides) */
export function cer(truth, got) {
  const a = String(truth).replace(/\s+/g, ' ').trim(), b = String(got).replace(/\s+/g, ' ').trim();
  if (!a.length) return b.length ? 1 : 0;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = row;
  }
  return prev[b.length] / a.length;
}

/** is version a newer than b (x.y.z, numeric)? */
export function newer(a, b) {
  const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

/** plan(pin, latest, installed) -> { pin, moves, refs }: the pin a candidate run would use, what it moves, and which references published
 *  something new since they were last seen. latest { engine, lang: { version, integrity }, refs: { name: tag } }; installed { engine, core }. */
export function plan(pin, latest, installed = {}) {
  const next = JSON.parse(JSON.stringify(pin)), moves = [], refs = [];
  const move = (what, from, to, set) => { if (to && newer(to, from)) { moves.push(what + ' ' + from + ' -> ' + to); set(); } };
  move('tesseract.js', pin.engine.version, installed.engine, () => { next.engine.version = installed.engine; });
  move('tesseract.js-core', pin.core.version, installed.core, () => { next.core.version = installed.core; });
  const l = latest.lang || {};
  move(pin.lang.package, pin.lang.version, l.integrity ? l.version : null, () => { next.lang.version = l.version; next.lang.integrity = l.integrity; });
  next.seen = { ...(pin.seen || {}) };
  for (const [name, tag] of Object.entries(latest.refs || {})) {
    if (tag && next.seen[name] !== tag) { refs.push(name + ': ' + (next.seen[name] || 'not seen before') + ' -> ' + tag); next.seen[name] = tag; }
  }
  return { pin: next, moves, refs };
}

/** judge(base, cand) -> { adopt, reason }: adopt only a real gain in accuracy; a tie or a loss keeps the pin */
export function judge(base, cand, margin = MARGIN) {
  const pct = (x) => (x * 100).toFixed(2) + ' %';
  if (!base || !cand || !(base.cer >= 0) || !(cand.cer >= 0)) return { adopt: false, reason: 'a score is missing: nothing is adopted' };
  if (base.pages !== cand.pages) return { adopt: false, reason: 'the two runs read a different number of pages (' + base.pages + ' and ' + cand.pages + '): not comparable' };
  if (cand.cer <= base.cer - margin) return { adopt: true, reason: 'character error rate ' + pct(base.cer) + ' -> ' + pct(cand.cer) + ' on ' + cand.pages + ' synthetic scans' };
  return { adopt: false, reason: 'no gain: character error rate ' + pct(base.cer) + ' -> ' + pct(cand.cer) + ' (needs ' + pct(margin) + ' better)' };
}

const PIN = join(APP, 'scripts', 'ocr.pin.json');
const getJson = async (url) => {
  const r = await fetch(url, { headers: { accept: 'application/json', 'user-agent': 'ocr-watch', ...(process.env.GITHUB_TOKEN && /api\.github\.com/.test(url) ? { authorization: 'Bearer ' + process.env.GITHUB_TOKEN } : {}) } });
  return r.ok ? r.json() : null;
};
async function latestNow(pin) {
  const npm = async (name) => getJson('https://registry.npmjs.org/' + name.replace('/', '%2F') + '/latest');
  const e = await npm('tesseract.js'), l = await npm(pin.lang.package), refs = {};
  for (const w of pin.watch) {
    const m = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)$/.exec(w.url);
    const rel = m && await getJson('https://api.github.com/repos/' + m[1] + '/releases/latest');
    if (rel && rel.tag_name) refs[w.name] = rel.tag_name;
  }
  return { engine: e && e.version, lang: l ? { version: l.version, integrity: l.dist && l.dist.integrity } : null, refs };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, a, b] = process.argv.slice(2), read = (f) => JSON.parse(readFileSync(f, 'utf8'));
  const pin = validatePin(read(PIN));
  if (cmd === '--latest') console.log(JSON.stringify(await latestNow(pin), null, 2));
  else if (cmd === '--apply') {
    const ver = (n) => read(join(APP, 'node_modules', n, 'package.json')).version;
    const p = plan(pin, read(a), { engine: ver('tesseract.js'), core: ver('tesseract.js-core') });
    writeFileSync(PIN, JSON.stringify(validatePin(p.pin), null, 2) + '\n');
    console.log(['Moves: ' + (p.moves.join('; ') || 'none'), 'References with a new release: ' + (p.refs.join('; ') || 'none')].join('\n'));
    process.exit(p.moves.length ? 0 : 3); // 3: nothing to score
  } else if (cmd === '--judge') { const j = judge(read(a), read(b)); console.log(j.reason); process.exit(j.adopt ? 0 : 1); }
  else { console.error('usage: ocr-watch.mjs --latest | --apply latest.json | --judge base.json cand.json'); process.exit(2); }
}
