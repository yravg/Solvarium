// PLG-050: Build with AI in Dev Tools (PRD 6.11). The planner describes what the extension should do; a model of the Models tab (agent/models.js
// providers, the same store the chat uses) answers with whole files; the answer only ever lands in a CANDIDATE of the working copy, which is
// checked (manifest + static scan), run through the test kit and shown as a diff. Nothing is saved until the planner presses Keep, and the
// model can never install, publish or deploy: Create version stays a separate button. When Jev (TypeSafe, a System One decision model) is
// connected, one decision step first classifies the request (what to build, and whether it is an extension request at all) and the class is
// passed to the model as a hint; a low-confidence or failed decision is ignored. Pure apart from the callbacks it is given.
//
//   buildWithAI({ copy, request, chat, decide?, runKit?, rounds? }) -> Promise<{ ok, candidate, diff, kit, check, notes, decision, errors, rounds }>
//     chat(system, messages) -> Promise<{ text }>          the provider call (modelStore.chat bound to a provider and model)
//     decide(state, questions) -> Promise<{ answers, model }>  Jev, optional
//     runKit(candidate) -> Promise<{ ok, rows }>            the test kit (plugins/testKit.js on the sandbox project), optional
//   parseReply(text) -> { ok, manifest, files, remove, notes, error }   the model's JSON answer
//   applyReply(copy, reply) -> { ok, candidate, errors }               paths and the key checked; the copy itself is never changed
import { aiContext, diffCopies, checkCopy } from './devtools.ts';
import { choiceQ } from '../agent/systemOne.ts';

export interface ParsedAiReply {
  ok: true;
  manifest: Record<string, any> | null;
  files: Record<string, unknown>;
  remove: string[];
  notes: string;
}

export type ParseReplyResult = ParsedAiReply | { ok: false; error: string };

export interface BuildWithAiOptions {
  copy: Record<string, any>;
  request: string;
  chat: (system: string, messages: any) => Promise<any>;
  decide?: ((state: Record<string, any>, questions: Record<string, any>) => Promise<{ answers?: Record<string, any>; model?: string }>) | null;
  runKit?: ((candidate: any) => Promise<{ ok: boolean; rows: Array<Record<string, any>> }>) | null;
  rounds?: number;
}

export const MIN_CONF = 0.7;
const MAX_FILES = 64, MAX_FILE = 256 * 1024;
const SAFE_PATH = /^(?!\/)(?!.*(^|\/)\.\.?(\/|$))[A-Za-z0-9._\-/]{1,120}$/;
const TEXT_FILE = /\.(m?js|html?|css|json|md|txt|svg|spd|csv)$/i;
export const KINDS: Record<string, string> = {
  window: 'a window: a panel or board the planner opens and looks at',
  js: 'a JS command: one action that reads the schedule and returns a result or proposes a change',
  'spider-script': 'a Spider-script command: a scripted batch of schedule commands',
  engine: 'an engine rule: a priority, calendar or levelling rule the scheduling engine calls',
  change: 'a change to what the extension already has (fix, rename, add a field)',
};

const CONTRACT = [
  'Answer with ONE JSON object and nothing else (a ```json fence is allowed):',
  '{ "manifest": { ...the whole solvarium-extension.json, only when it changes... }, "files": { "path/in/package.ext": "the whole new text of the file" }, "remove": ["path"], "notes": "one short paragraph for the planner" }',
  'Rules: keep the extension key; give every changed file in full (no diff, no ellipsis); paths are relative, no "..", text files only;',
  'a window entry is an HTML file that may name package files in <script src> and <link rel="stylesheet" href>; a JS command file is the body of an async function that returns its result;',
  'ask only for the scopes the code uses; no network, no eval, no Function, no dynamic import, no parent or top access, no Date.now or Math.random in commands (the test kit runs every command twice and the results must be equal).',
].join('\n');

/** the model's answer: the first ```json fence, else the outermost braces */
export function parseReply(text: unknown): ParseReplyResult {
  const s = String(text || ''), fence = /```(?:json)?\s*\n([\s\S]*?)```/i.exec(s);
  const body = fence ? fence[1] : s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1);
  let o: any;
  try { o = JSON.parse(body); } catch (e: any) { return { ok: false, error: 'the answer is not one JSON object (' + e.message + ')' }; }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return { ok: false, error: 'the answer is not one JSON object' };
  const files = o.files && typeof o.files === 'object' && !Array.isArray(o.files) ? o.files : {};
  return { ok: true, manifest: o.manifest && typeof o.manifest === 'object' ? o.manifest : null, files, remove: Array.isArray(o.remove) ? o.remove.map(String) : [], notes: typeof o.notes === 'string' ? o.notes.slice(0, 2000) : '' };
}

export function applyReply(copy: { manifest: Record<string, any>; files: Record<string, string> }, reply: ParsedAiReply): { ok: boolean; candidate: { manifest: Record<string, any>; files: Record<string, string> }; errors: string[] } {
  const errors: string[] = [], cand = { manifest: JSON.parse(JSON.stringify(copy.manifest)), files: { ...copy.files } };
  if (reply.manifest) {
    if (reply.manifest.key !== copy.manifest.key) errors.push('the answer changes the extension key (' + copy.manifest.key + ' -> ' + reply.manifest.key + '): refused');
    else cand.manifest = { ...reply.manifest, version: copy.manifest.version }; // the version moves only through Create version
  }
  const paths = Object.keys(reply.files);
  if (paths.length > MAX_FILES) errors.push('the answer has ' + paths.length + ' files (at most ' + MAX_FILES + ')');
  for (const p of paths) {
    const t = reply.files[p];
    if (p === 'solvarium-extension.json') { errors.push('the manifest goes in "manifest", not in "files"'); continue; }
    if (!SAFE_PATH.test(p) || !TEXT_FILE.test(p)) { errors.push('unsafe or non-text path refused: ' + p); continue; }
    if (typeof t !== 'string') { errors.push(p + ': the file text is not a string'); continue; }
    if (t.length > MAX_FILE) { errors.push(p + ': larger than 256 KB'); continue; }
    cand.files[p] = t;
  }
  for (const p of reply.remove) { if (p in cand.files) delete cand.files[p]; }
  return { ok: !errors.length, candidate: cand, errors };
}

async function classify(decide: NonNullable<BuildWithAiOptions['decide']>, request: string) {
  try {
    const { answers, model } = await decide({ request }, { kind: choiceQ('What does `request` ask to build in a Solvarium extension?', { none_of_these: 'It is not a request to build or change an extension', ...KINDS }) });
    const a = answers && answers.kind;
    return a && a.choice && a.confidence >= MIN_CONF ? { kind: a.choice as string, confidence: a.confidence as number, model: model || 'jev' } : { kind: null as string | null, confidence: a ? (a.confidence as number) : 0, model: model || 'jev' };
  } catch (e: any) { return { kind: null as string | null, confidence: 0, error: String((e && e.message) || e) }; }
}

export async function buildWithAI({ copy, request, chat, decide = null, runKit = null, rounds = 2 }: BuildWithAiOptions) {
  const decision = decide ? await classify(decide, request) : null;
  if (decision && decision.kind === 'none_of_these') return { ok: false, candidate: null, diff: [], kit: null, check: null, notes: '', decision, errors: ['Jev reads this as not a request to build an extension; reword it'], rounds: 0 };
  const system = aiContext(copy as any, 'all') + '\n## How to answer\n\n' + CONTRACT + '\n';
  const messages = [{ role: 'user', content: (decision && decision.kind ? 'Kind (from a decision model): ' + decision.kind + ' = ' + KINDS[decision.kind] + '\n' : '') + 'Request: ' + String(request) }];
  let last: Record<string, any> = { errors: ['no answer'] };
  for (let r = 1; r <= rounds; r++) {
    let reply: { text?: string };
    try { reply = await chat(system, messages); } catch (e: any) { return { ...last, ok: false, candidate: null, diff: [], kit: null, decision, errors: ['the model call failed: ' + String((e && e.message) || e)], rounds: r }; }
    const text = (reply && reply.text) || '', parsed = parseReply(text);
    let errors: string[] = [], cand: any = null, check: any = null, kit: any = null;
    if (!parsed.ok) errors = [parsed.error];
    else {
      const ap = applyReply(copy as any, parsed); cand = ap.candidate; errors = ap.errors.slice();
      check = checkCopy(cand);
      errors.push(...check.errors, ...check.scan.findings.map((f: any) => f.file + ' line ' + f.line + ': ' + f.rule));
      if (!errors.length && runKit) { kit = await runKit(cand); for (const row of kit.rows.filter((x: any) => x.status === 'fail')) errors.push('test kit: ' + row.kind + ' ' + row.id + ' on ' + row.project + ': ' + row.note); }
    }
    last = { ok: !errors.length, candidate: cand, diff: cand ? diffCopies(copy as any, cand) : [], kit, check, notes: parsed.ok ? parsed.notes : '', decision, errors, rounds: r };
    if (last.ok) return last;
    // one repair round: the model sees what failed and answers again
    messages.push({ role: 'assistant', content: text.slice(0, 20000) }, { role: 'user', content: 'That answer was refused:\n- ' + errors.slice(0, 20).join('\n- ') + '\nAnswer again with the whole JSON object.' });
  }
  return last;
}
