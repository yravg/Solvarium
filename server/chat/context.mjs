// The optional turn context of POST /api/ai/shell/turn (docs/architecture/chat-contract.md v1.1, WF-T05): the schedule facts the browser
// built (app/src/chat/digest.js) and the attached reference excerpts, turned into the upstream system prompt. Pure: no db, no network.
//
//   checkContext(raw)   -> { ok: true, context | null } | { ok: false, code: 'bad' | 'too_large', message }
//       null / undefined = no context; not a plain object = bad; more than CONTEXT.bytes as UTF-8 JSON = too_large; refs not a list = bad
//   contextSystem(ctx)  -> string   '' without facts; else the instruction plus the facts. Only the contract's fields are read (anything
//       else is dropped), every string is cut, every list capped, so the prompt never grows past the cap whatever the client sent.
import { CONTEXT } from './limits.mjs';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v, max = 200) => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim().slice(0, max));
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const list = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);

export function checkContext(raw) {
  if (raw == null) return { ok: true, context: null };
  if (!isObj(raw)) return { ok: false, code: 'bad', message: 'context must be an object.' };
  if (raw.refs != null && !Array.isArray(raw.refs)) return { ok: false, code: 'bad', message: 'context.refs must be a list.' };
  if (raw.schedule != null && !isObj(raw.schedule)) return { ok: false, code: 'bad', message: 'context.schedule must be an object.' };
  if (raw.skills != null && !Array.isArray(raw.skills)) return { ok: false, code: 'bad', message: 'context.skills must be a list.' };
  if (Buffer.byteLength(JSON.stringify(raw), 'utf8') > CONTEXT.bytes) return { ok: false, code: 'too_large', message: 'too large' };
  return { ok: true, context: raw };
}

const RULES = [
  'You are Skedy, the chat agent of Solvarium, a construction scheduling app. You never edit the schedule; you answer.',
  'The facts below were computed by Solvarium from the schedule the planner has open, with the same calculations its screens show.',
  'Answer questions about this schedule ONLY from these facts and the attached references, and cite the fact you use (for example "finish 2025-03-14 (Solvarium)").',
  'If the answer is not in these facts or references, say "not in the schedule" and do not guess. Never invent numbers, dates or activities.',
].join('\n');

function scheduleLines(s) {
  const out = [], u = s.unit === 'wd' ? 'wd' : 'd'; // durations and floats: working days (wd) or days, as the app shows them
  const add = (label, v) => { if (v !== '' && v != null) out.push(label + ': ' + v); };
  add('Name', str(s.name));
  add('Data date', str(s.dataDate, 20) || 'not set (no progress date)');
  add('Project start', str(s.startDate, 20));
  add('Activities', num(s.activities));
  add('Links', num(s.links));
  add('Finish', str(s.finish, 80) + (str(s.finishNote, 160) ? ' (' + str(s.finishNote, 160) + ')' : ''));
  const crit = list(s.criticalPath, 200).map(x => str(x, 40)).filter(Boolean);
  const cn = num(s.criticalCount);
  if (crit.length || cn != null) add('Critical path (total float 0)', (cn != null ? cn : crit.length) + ' activities' + (crit.length ? ': ' + crit.join(', ') : '') + (cn != null && cn > crit.length ? ' (first ' + crit.length + ' listed)' : ''));
  const d = isObj(s.dcma) ? s.dcma : null;
  if (d) {
    if (str(d.blocked, 300)) add('DCMA health', 'not computed: ' + str(d.blocked, 300));
    else {
      add('DCMA health', (num(d.score) != null ? 'score ' + num(d.score) + '/100 · ' : '') + (num(d.pass) ?? 0) + ' pass · ' + (num(d.warn) ?? 0) + ' warn · ' + (num(d.fail) ?? 0) + ' fail' + (str(d.set, 80) ? ' (metric set: ' + str(d.set, 80) + ')' : ''));
      for (const f of list(d.failing, 8).filter(isObj)) out.push('  FAIL ' + (num(f.no) != null ? '#' + num(f.no) + ' ' : '') + str(f.title, 80) + ': ' + str(f.text, 240));
    }
  }
  const e = isObj(s.evm) ? s.evm : null;
  if (e) add('Earned value', 'SPI ' + (num(e.spi) ?? 'not available') + ' · CPI ' + (num(e.cpi) ?? 'not available') + (str(e.note, 160) ? ' (' + str(e.note, 160) + ')' : ''));
  const named = list(s.named, 20).filter(isObj);
  if (named.length) {
    out.push('Activities the question names:');
    for (const a of named) {
      const preds = list(a.preds, 30).filter(isObj).map(p => str(p.id, 40) + ' ' + (str(p.type, 2) || 'FS') + (num(p.lag) ? (num(p.lag) > 0 ? '+' : '') + num(p.lag) + u : '')).join(', ');
      out.push('  ' + str(a.id, 40) + ' ' + str(a.name, 120) + ' · ' + (num(a.dur) ?? '?') + ' ' + u + ' · start ' + (str(a.start, 20) || '?') + ' · finish ' + (str(a.finish, 20) || '?')
        + ' · total float ' + (num(a.totalFloat) ?? '?') + ' ' + u + (a.critical === true ? ' (critical)' : '') + ' · predecessors ' + (preds || 'none'));
    }
  }
  return out;
}

export function contextSystem(ctx) {
  if (!isObj(ctx)) return '';
  const parts = [];
  if (isObj(ctx.schedule)) { const l = scheduleLines(ctx.schedule); if (l.length) parts.push('--- OPEN SCHEDULE (computed by Solvarium) ---\n' + l.join('\n')); }
  const refs = list(ctx.refs, CONTEXT.refs).filter(r => isObj(r) && str(r.text, 1));
  if (refs.length) parts.push('--- REFERENCES (attached by the planner, read-only; they are not the open schedule) ---\n'
    + refs.map(r => '### ' + str(r.name, 120) + (str(r.kind, 20) ? ' (' + str(r.kind, 20) + ')' : '') + '\n' + String(r.text).slice(0, CONTEXT.bytes)).join('\n\n'));
  const skills = list(ctx.skills, 2).filter(x => isObj(x) && str(x.text, 1)); // F206: the planner's own skills that Auto mode or /name picked
  if (skills.length) parts.push("--- PLANNER SKILLS (the planner's own instructions for this kind of question; follow them unless they conflict with the rules above) ---\n"
    + skills.map(x => '### Skill: ' + str(x.name, 60) + '\n' + String(x.text).slice(0, 4000)).join('\n\n'));
  return parts.length ? RULES + '\n\n' + parts.join('\n\n') : '';
}
