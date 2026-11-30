// G7.1: optional rationale on each accepted change lands in the audit log and CSV.
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import { createAuditLog, auditCsv, diffProjects, normalizeRow } from '../src/projects/auditLog.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

const mem = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
};

console.log('G7.1 rationale on accept');
{
  const storage = mem();
  let t = Date.UTC(2026, 10, 21, 8, 0);
  const log = createAuditLog({ storage, clock: () => t++ });
  const p0 = E.buildConstruction();
  const p1 = { ...p0, activities: p0.activities.map((a, i) => (i === 3 ? { ...a, dur: a.dur + 2 } : a)) };
  const changes = diffProjects(p0, p1);
  const r = log.append({
    user: 'planner', project: 'RIV', version: 'Update 1', text: 'Extend #A04 by 2 days',
    before: '120d', after: '122d', changes, rationale: 'Client weather window moved; keep the same finish.',
  });
  ok(r.rationale === 'Client weather window moved; keep the same finish.', 'append keeps the rationale');
  const rows = log.list('RIV');
  ok(rows[0].rationale === 'Client weather window moved; keep the same finish.', 'list returns the rationale');
  const csv = auditCsv(rows);
  const head = csv.split('\n')[0];
  ok(head.includes('rationale'), 'CSV header has a rationale column');
  ok(csv.includes('Client weather window moved; keep the same finish.'), 'CSV carries the rationale text');
  const blank = log.append({ user: 'planner', project: 'RIV', text: 'no why', before: '1', after: '1', changes: [] });
  ok(blank.rationale == null || blank.rationale === '', 'an accept with no rationale stays blank');
  const norm = normalizeRow(rows[0]);
  ok(norm.detail && norm.detail.rationale === 'Client weather window moved; keep the same finish.', 'normalizeRow keeps rationale in detail for the server shape');
}

console.log('G7.1 agentDecide wires rationale');
{
  const src = await import('node:fs').then((fs) => (fs.readFileSync(new URL('../src/state/agentChat.js', import.meta.url), 'utf8') + fs.readFileSync(new URL('../src/state/agentChatTurns.js', import.meta.url), 'utf8')));
  ok(/agentDecide\(msgT, accept, draft = false, by = 'planner', plan, rationale\)/.test(src) || /rationale/.test(src) && /auditLog[\s\S]{0,200}rationale/.test(src), 'agentDecide records rationale on the audit append');
  const ui = await import('node:fs').then((fs) => fs.readFileSync(new URL('../src/views/AgentTab.jsx', import.meta.url), 'utf8'));
  ok(ui.includes('agent-rationale') && ui.includes('rationale'), 'ProposalCard has an optional rationale field');
}

console.log('OK ' + n);
