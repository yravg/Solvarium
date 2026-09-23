// Optional local-LLM front end (Ollama), same contract as the Python backend:
// the model is offered one tool, propose_edits; its arguments are coerced
// through the deterministic pipeline in agent.js, so the model can phrase the
// proposal but never bypass it. Any failure falls back to the rule parser.
//
// Browser → Ollama needs CORS: start Ollama with OLLAMA_ORIGINS set, e.g.
//   OLLAMA_ORIGINS=http://localhost:5174 ollama serve
//
// Preferred fine-tune tag (Scheduling Agents QLoRA → ollama create):
//   scheduling-agent-3b
import { detectIntent, chipsToFilter, collectChips, coerceFilter } from './agent.js';

export const PREFERRED_OLLAMA_MODEL = 'scheduling-agent-3b';

export async function ollamaHealth(baseUrl) {
  try {
    const r = await fetch(baseUrl.replace(/\/$/, '') + '/api/tags', { signal: AbortSignal.timeout(2500) });
    if (!r.ok) return { ok: false, detail: 'HTTP ' + r.status };
    const j = await r.json();
    return { ok: true, models: (j.models || []).map(m => m.name) };
  } catch (e) {
    return { ok: false, detail: e.message };
  }
}

/** Prefer scheduling-agent-3b (exact or :latest), then explicit override, then first tag. */
export function pickOllamaModel(preferred, available) {
  const list = available || [];
  const want = String(preferred || PREFERRED_OLLAMA_MODEL).trim();
  if (want) {
    const hit = list.find(n => n === want || n === want + ':latest' || n.startsWith(want + ':'));
    if (hit) return hit;
    // User typed a name even if /api/tags hasn't listed it yet — still try it.
    if (preferred && String(preferred).trim()) return String(preferred).trim();
  }
  const soft = list.find(n => /^scheduling-agent-3b\b/i.test(n))
    || list.find(n => /^scheduling-agent\b/i.test(n));
  return soft || list[0] || want || '';
}

const TOOL = {
  type: 'function',
  function: {
    name: 'propose_edits',
    description: 'Propose deterministic schedule edits. Scope with wbs names, resource ids, activity ids, or a name fragment; pick one operation.',
    parameters: {
      type: 'object',
      properties: {
        op: { type: 'string', enum: ['multiply_duration', 'add_duration_days', 'set_duration', 'delay_start', 'add_lag_after', 'add_lag_before'] },
        value: { type: 'number' },
        wbs_ids: { type: 'array', items: { type: 'string' } },
        activity_ids: { type: 'array', items: { type: 'string' } },
        resource_ids: { type: 'array', items: { type: 'string' } },
        name_contains: { type: 'string' },
      },
      required: ['op', 'value'],
    },
  },
};

function systemPrompt(project) {
  const wbs = [...new Set(project.activities.map(a => a.wbs).filter(Boolean))];
  const res = project.resources.map(r => `${r.id} (${r.name})`);
  return [
    'You are a construction scheduling agent. You NEVER edit the schedule yourself;',
    'you either answer briefly from the given facts or call propose_edits once.',
    `Project: ${project.name} — ${project.activities.length} activities.`,
    wbs.length ? `WBS phases: ${wbs.join(' | ')}` : '',
    res.length ? `Resources: ${res.join(', ')}` : '',
    'Activities: ' + project.activities.slice(0, 60).map(a => `${a.id}=${a.name} (${a.dur}d)`).join('; '),
  ].filter(Boolean).join('\n');
}

// Coerce LLM tool args exactly like normalize_propose_edits_args in the
// Python backend: the message wins whenever it is unambiguous.
export function normalizeArgs(project, args, message) {
  const det = detectIntent(message);
  let kind = args.op, value = Number(args.value) || 0;
  if (det.kind !== 'unknown') { kind = det.kind; value = det.value; }
  let filt = {
    wbsIds: args.wbs_ids || [], activityIds: args.activity_ids || [],
    resourceIds: args.resource_ids || [], nameContains: args.name_contains || null,
  };
  const wbsNames = new Set([...new Set(project.activities.map(a => a.wbs).filter(Boolean))].map(w => w.toLowerCase()));
  filt.wbsIds = filt.wbsIds.filter(w => wbsNames.has(String(w).toLowerCase()));
  const actIds = new Set(project.activities.map(a => a.id.toLowerCase()));
  filt.activityIds = filt.activityIds.filter(a => actIds.has(String(a).toLowerCase()));
  const resIds = new Set(project.resources.map(r => r.id.toLowerCase()));
  filt.resourceIds = filt.resourceIds.filter(r => resIds.has(String(r).toLowerCase()));
  if (!filt.wbsIds.length && !filt.activityIds.length && !filt.resourceIds.length && !filt.nameContains) {
    filt = chipsToFilter(collectChips(project, message));
  }
  filt = coerceFilter(filt, message, kind);
  return { kind, value, filter: filt };
}

export async function ollamaChat(baseUrl, model, project, message) {
  const body = {
    model, stream: false,
    messages: [
      { role: 'system', content: systemPrompt(project) },
      { role: 'user', content: message },
    ],
    tools: [TOOL],
    options: { temperature: 0 },
  };
  const r = await fetch(baseUrl.replace(/\/$/, '') + '/api/chat', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(60000),
  });
  if (!r.ok) throw new Error('Ollama HTTP ' + r.status);
  const j = await r.json();
  const msg = j.message || {};
  const call = (msg.tool_calls || [])[0];
  if (call && call.function && call.function.name === 'propose_edits') {
    let args = call.function.arguments;
    if (typeof args === 'string') { try { args = JSON.parse(args); } catch { args = {}; } }
    return { toolArgs: args || {}, text: msg.content || '' };
  }
  return { toolArgs: null, text: (msg.content || '').trim() };
}
