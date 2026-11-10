// WF-T06 hand-in drafts from the chat and the F198 Drafts window: gather the inputs of the open project (saved versions, contract dates,
// delay events), then write one of the nine drafts (analysis/drafts). Read-only: nothing here changes the schedule, nothing is sent.
//
// Contract: draftInputs(app) -> Promise<{ revisions, contract, events, ctxKey }>   (never rejects: a store that cannot be read gives the open
//   version alone, and the draft then names what is missing)
// Contract: buildDraft(kind, inputs, { eventId? }) -> draft(...) result ({ ok, value } | { ok: false, code, error }); value.facts = the facts used
// Contract: draftReply(app, msg) -> Promise<agent reply | null>   null when the message does not ask for a draft (drafts.js draftIntent)
//   reply = { role: 'agent', mode: 'rules', template: 'draft', text, chips: [], opens: [{ feature: 'F198', props: { kind, eventId } }] }
import { draftFacts } from '../analysis/drafts/facts.js';
import { draft, draftIntent, kindOf } from '../analysis/drafts/drafts.js';
import { tiaRun } from '../analysis/forensics/tia.js';
import { contractDates, loadRegister } from '../analysis/forensics/eot.js';
import { tiaStoreFor, projectKey } from '../analysis/forensics/stores.js';
import { loadRevisions } from '../analysis/forensics/revisions.js';
import { bestEffort } from '../util/safe.js';

export async function draftInputs(app) {
  const ctx = app.analysisCtx(app.renderVals());
  const open = { label: (ctx.meta && ctx.meta.rev && ctx.meta.rev !== '—' ? ctx.meta.rev : (ctx.meta && ctx.meta.name) || 'Open version'), project: ctx.project, startDate: ctx.startDate };
  const revs = await loadRevisions(ctx).then(r => r.filter(x => !x.tia), bestEffort('saved versions unreadable: the draft uses the open version alone'));
  // the open version and the saved ones before it (a later saved version is not "previous"); loadRevisions puts the open one in date order
  const at = (revs || []).findIndex(r => r.project === ctx.project);
  const revisions = at >= 0 ? revs.slice(0, at + 1) : [open];
  const key = projectKey(ctx);
  let contract = [], events = [];
  try { contract = contractDates(loadRegister(key, ctx.project, ctx.startDate)); } catch (e) { bestEffort('no EoT register: contract dates stay missing')(e); }
  try { events = tiaStoreFor(ctx).events() || []; } catch (e) { bestEffort('no event library: the EoT letter names the event as missing')(e); }
  const pack = await import('./claimsApp.js').then(m => m.claimPackInputs(app, revisions)).then(x => x, (e) => { bestEffort('no claim pack inputs: the pack names what to log')(e); return null; }); // WF-T11 claim pack
  return { revisions, contract, events, ctxKey: key, pack };
}

/** A delay event by id (EV-01), else the one whose title words the message names, else the latest by date. */
export function pickEvent(events, eventId, msg = '') {
  const evs = events || [];
  if (eventId) return evs.find(e => e.id === eventId) || null;
  const id = /\bEV-\d+\b/i.exec(msg); if (id) return evs.find(e => e.id.toUpperCase() === id[0].toUpperCase()) || null;
  const words = String(msg).toLowerCase().split(/\W+/).filter(w => w.length > 3);
  const hit = evs.find(e => String(e.title || '').toLowerCase().split(/\W+/).filter(w => w.length > 3).some(w => words.includes(w)));
  return hit || [...evs].sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.id).localeCompare(String(a.id)))[0] || null;
}

export function buildDraft(kind, inputs, { eventId = null, msg = '' } = {}) {
  const fx = draftFacts({ revisions: inputs.revisions, contract: inputs.contract });
  if (!fx.ok) return fx;
  const f = fx.value, opts = {};
  if (kind === 'eot-letter') {
    const ev = pickEvent(inputs.events, eventId, msg);
    if (ev) {
      const cur = inputs.revisions[inputs.revisions.length - 1];
      let run = null;
      try { run = tiaRun([cur], [ev], f.milestones.map(m => m.id), 'single', 0); } catch (e) { run = { mip: 'MIP 3.6', rows: [{ ev, error: e && e.message }] }; }
      opts.event = ev; opts.row = run.rows[0]; opts.mip = run.mip;
      f.src = { ...f.src, event: 'Delay event ' + ev.id + ' in the event library (Forensics, TIA)', tia: 'Time impact analysis of ' + ev.id + ' into ' + f.version + ' (analysis/forensics/tia.js tiaRun, ' + run.mip + ')' };
    }
  }
  if (kind === 'claim-pack') { opts.pack = inputs.pack || null; const id = eventId || (/\bEV-\d+\b/i.exec(msg) || [])[0]; opts.eventId = id ? id.toUpperCase() : null; }
  const d = draft(kind, f, opts);
  return d.ok ? { ok: true, value: { ...d.value, facts: f, eventId: opts.event ? opts.event.id : opts.eventId || null } } : d;
}

export async function draftReply(app, msg) {
  const kind = draftIntent(msg);
  if (!kind || !app.project) return null;
  const d = buildDraft(kind, await draftInputs(app), { msg });
  if (!d.ok) return { role: 'agent', mode: 'rules', template: 'draft', chips: [], text: d.error };
  const k = kindOf(kind);
  return { role: 'agent', mode: 'rules', template: 'draft', chips: [], opens: [{ feature: 'F198', props: { kind, eventId: d.value.eventId } }],
    text: 'Draft: ' + k.title + '. Every number is cited to the calculation it came from; the [to fill] parts are not in the schedule. Open it in Drafts to edit, copy or export (' + k.formats.join(', ') + '). Nothing is sent.\n\n' + d.value.text };
}
