// XLG-118..119 Extraction review queue (board 50). Pure; every function returns new objects, a finding and its source values are never edited.
// finding: { id: 'R-0412', report, day: ISO, queue (one of QUEUES), field, a: { value, source, grade, ocr }, b: { ... } | null,
//   impact (hours or units the choice moves), unit, fields: { a: {name: value}, b: {name: value} } (twins / revisions), text, signedFinal,
//   log: [{ at, text }] (received / extracted lines from the reader) }
// needsPerson(f) -> the rule that keeps f for a person, or null: OCR, two sources that disagree, a date or owner written as words, a change to a
//   signed final report, a day with two reports or a duplicate number. compareFields(a, b) -> { total, equal, diffs }.
// reviewQueue(findings, { at }) -> { queues: [{ name, count }], open: [sorted by impact, largest first], closed, log, openCount }: a twin or
//   revision whose fields are all equal closes on its own with a log line; one a rule keeps is never auto-closed. Each open item gets an
//   'Opened' audit line.
// openBy(item, who, at) / decide(item, { choice: 'A'|'B'|'correct'|'reject', value, reason, by, at }) -> the item with one more audit line.
//   A reason is required; the decided item keeps both values; reject leaves the day open. downstream(item, ctx) -> what each choice changes.
export const QUEUES = ['Low confidence', 'Excel vs PDF', 'Draft vs final', 'Two DPRs same day', 'Duplicate report no.', 'Typo dates', 'OCR values'];
const DAY_QUEUES = new Set(['Two DPRs same day', 'Duplicate report no.']);
const same = (x, y) => (typeof x === 'number' || typeof y === 'number') && x !== '' && y !== '' && x != null && y != null ? Number(x) === Number(y) : String(x ?? '') === String(y ?? '');

export function compareFields(a = {}, b = {}) {
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])];
  const diffs = keys.filter(k => !same(a[k], b[k]));
  return { total: keys.length, equal: keys.length - diffs.length, diffs };
}

export function needsPerson(f) {
  if (f.queue === 'OCR values' || (f.a && f.a.ocr) || (f.b && f.b.ocr)) return 'OCR';
  if (DAY_QUEUES.has(f.queue)) return 'day';
  if (f.text) return 'text';
  if (f.signedFinal) return 'final';
  if (f.fields ? compareFields(f.fields.a, f.fields.b).diffs.length : f.b && !same(f.a.value, f.b.value)) return '2 sources';
  return null;
}

export function reviewQueue(findings, { at = '' } = {}) {
  const open = [], closed = [], log = [];
  for (const f of findings) {
    if (!QUEUES.includes(f.queue)) throw new Error(`${f.id}: unknown queue "${f.queue}"`);
    const twin = f.fields && !needsPerson(f);
    if (twin) {
      const c = compareFields(f.fields.a, f.fields.b);
      const text = `Auto-closed: ${f.report} ${f.a.source} and ${f.b.source}, ${c.equal} of ${c.total} equal`;
      closed.push({ ...f, status: 'Auto', audit: [...(f.log || []), { at, text }] }); log.push(text);
    } else open.push({ ...f, status: 'Open', rule: needsPerson(f), audit: [...(f.log || []), { at, text: `Opened: ${f.queue}${f.impact ? ', impact ' + f.impact + (f.unit ? ' ' + f.unit : '') : ''}` }] });
  }
  open.sort((x, y) => (Math.abs(y.impact || 0) - Math.abs(x.impact || 0)) || (x.id < y.id ? -1 : 1));
  return { queues: QUEUES.map(name => ({ name, count: open.filter(f => f.queue === name).length })), open, closed, log, openCount: open.length };
}

export const autoClose = (item) => { const r = needsPerson(item); if (r) throw new Error(`${item.id} always needs a person (${r})`); return { ...item, status: 'Auto' }; };

export function openBy(item, who, at) { return { ...item, audit: [...item.audit, { at, text: 'Opened by ' + who }] }; }

export function decide(item, { choice, value, reason, by, at }) {
  if (!String(reason || '').trim()) throw new Error(item.id + ': a reason is required');
  if (!['A', 'B', 'correct', 'reject'].includes(choice)) throw new Error(item.id + ': choice must be A, B, correct or reject');
  if (choice === 'correct' && (value == null || value === '')) throw new Error(item.id + ': a corrected value is required');
  if (choice === 'B' && !item.b) throw new Error(item.id + ': there is no value B');
  const chosen = choice === 'A' ? item.a.value : choice === 'B' ? item.b.value : choice === 'correct' ? value : null;
  const text = choice === 'reject' ? `Rejected by ${by}: ${reason.trim()}; day kept open` : `Decision ${choice} (${chosen}) by ${by}: ${reason.trim()}; both values kept`;
  return { ...item, status: choice === 'reject' ? 'Rejected' : 'Decided', decision: { choice, value: chosen, reason: reason.trim(), by, at, a: item.a.value, b: item.b ? item.b.value : null },
    audit: [...item.audit, { at, text }] };
}

// ctx: { toDateBefore (accumulated before this day), startA, startB (the linked activity's start under each value), charter: 'Heron June' }
export function downstream(item, ctx = {}) {
  const opt = (v) => ({ value: Number(v), toDate: Math.round(((ctx.toDateBefore || 0) + Number(v)) * 10) / 10 });
  const A = opt(item.a.value), B = item.b ? opt(item.b.value) : null;
  return {
    logbook: { day: item.day, field: item.field, A, B },
    charter: ctx.charter ? { sheet: ctx.charter, hours: { A: A.value, B: B && B.value } } : null,
    schedule: ctx.startA === ctx.startB ? { change: false, start: ctx.startA ?? null } : { change: true, A: ctx.startA, B: ctx.startB },
  };
}

// the extracted record after a decision: the chosen value, both source values beside it; the source files are not touched
export const recordValue = (item) => item.decision && item.decision.choice !== 'reject' ? { value: item.decision.value, a: item.decision.a, b: item.decision.b, by: item.decision.by } : null;
