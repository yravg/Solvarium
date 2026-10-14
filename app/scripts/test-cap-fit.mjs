// E-03 delete-to-fit for the activity cap (logic/capFit.js). Every expected value is worked out by hand. Run from app/: node scripts/test-cap-fit.mjs
import assert from 'node:assert/strict';
import '../src/i18n/ws/register.js';
import { capState, linkCounts, fitRows, pickIds, fitPlan, fitReady, capHint, lockedTools, isBig, BIG_PROJECT } from '../src/workspace/logic/capFit.js';
import { checkEdit, checkSave, bannerText, capLockReason, refusalText, noteCapRefusal } from '../src/workspace/logic/editions.js';
import { ribbonModel } from '../src/workspace/logic/ribbon.js';
import * as C from '../src/workspace/logic/commands.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

// 6 activities: A1 -> A2 -> A3 -> A4, A5 free-standing, A6 a milestone after A4
const act = (id, extra = {}, preds = []) => ({ id, name: 'Act ' + id, dur: 3, status: 'NotStart', preds: preds.map(p => ({ id: p, type: 'FS', lag: 0 })), ...extra });
const P = { name: 'P', activities: [act('A1', { status: 'Done' }), act('A2', { status: 'Active' }, ['A1']), act('A3', {}, ['A2']), act('A4', {}, ['A3']), act('A5'), act('A6', { dur: 0 }, ['A4'])] };

// state against the cap: only Free has one; open and Pro have none
eq(capState({ edition: 'free', cap: 4 }, P), { cap: 4, count: 6, over: true, atCap: false, mustDelete: 2, milestones: 1 });
eq(capState({ edition: 'free', cap: 6 }, P).mustDelete, 0);
eq(capState({ edition: 'free', cap: 6 }, P).atCap, true);
eq(capState({ edition: 'pro' }, P), { cap: null, count: 6, over: false, atCap: false, mustDelete: 0, milestones: 1 });
eq(capState({ edition: 'free', cap: 4 }, null).count, 0);

// links per activity: its own predecessors plus the links that name it (A2: 1 own + 1 from A3 = 2)
const lc = linkCounts(P);
eq([...lc.entries()], [['A1', 1], ['A2', 2], ['A3', 2], ['A4', 2], ['A5', 0], ['A6', 1]]);
eq(fitRows(P).map(r => r.links), [1, 2, 2, 2, 0, 1]);
eq(fitRows(P)[5].milestone, true);

// quick picks always give n ids
eq(pickIds(P, 'last', 2), ['A6', 'A5']);
eq(pickIds(P, 'notStarted', 3), ['A6', 'A5', 'A4']);
eq(pickIds(P, 'notStarted', 5), ['A6', 'A5', 'A4', 'A3', 'A2']); // not started first, then started ones from the end
eq(pickIds(P, 'noPreds', 2), ['A5', 'A1']); // A5 not started first, then A1 (started, no preds)
eq(pickIds(P, 'last', 99).length, 6);
eq(pickIds(P, 'last', 0), []);

// the plan: removing A3 takes its 2 links with it, nothing is re-wired (A4 loses its predecessor)
const plan = fitPlan(P, ['A3']);
eq([plan.removed, plan.linksGone, plan.left], [1, 2, 5]);
eq(plan.project.activities.find(a => a.id === 'A4').preds, []);
eq(P.activities.length, 6); // the input is not touched
const two = fitPlan(P, ['A3', 'A4', 'A3', 'nope']); // duplicates and unknown ids ignored; the A3-A4 link counts once
eq([two.removed, two.linksGone, two.left], [2, 3, 4]);

// the Delete button: ready exactly when enough are selected
const st = capState({ edition: 'free', cap: 4 }, P);
eq(fitReady(st, 1), { ready: false, need: 1 });
eq(fitReady(st, 2), { ready: true, need: 0 });
eq(fitReady(st, 5), { ready: true, need: 0 });
eq(fitReady(capState({ edition: 'free', cap: 9 }, P), 0), { ready: false, need: 0 }); // nothing to fit
eq(fitReady(capState({ edition: 'pro' }, P), 3).ready, false);

// the end to end rule: over the cap the edit is refused, after the fit it passes, and the fitted project saves
const rec = { edition: 'free', cap: 4 };
ok(bannerText(rec, P) && /4/.test(bannerText(rec, P)), 'banner before');
eq(checkEdit(rec, P, P).ok, false);
const fitted = fitPlan(P, pickIds(P, 'last', 2)).project;
eq(fitted.activities.length, 4);
eq(checkSave(rec, fitted).ok, true);
eq(checkEdit(rec, fitted, { ...fitted, name: 'Q' }).ok, true);
eq(bannerText(rec, fitted), null);

// E-03 hint at 90 % of the cap (ASSUMED): from ceil(0.9 x cap) up to the cap, never over it, none without a cap
eq(capHint(capState({ edition: 'free', cap: 40 }, { activities: Array.from({ length: 35 }, (_, i) => act('X' + i)) })), null);
eq(capHint(capState({ edition: 'free', cap: 40 }, { activities: Array.from({ length: 36 }, (_, i) => act('X' + i)) })), { n: 36, cap: 40 });
eq(capHint(capState({ edition: 'free', cap: 40 }, { activities: Array.from({ length: 40 }, (_, i) => act('X' + i)) })), { n: 40, cap: 40 });
eq(capHint(capState({ edition: 'free', cap: 40 }, { activities: Array.from({ length: 41 }, (_, i) => act('X' + i)) })), null); // over: the banner speaks
eq(capHint(capState({ edition: 'pro' }, P)), null);
// the edit tools that stay visible but locked while over the cap (the mock: Add activity, Edit, Link, Save); none under the cap
eq(lockedTools(capState({ edition: 'free', cap: 4 }, P)), ['add', 'edit', 'link', 'save']);
eq(lockedTools(capState({ edition: 'free', cap: 6 }, P)), []);
eq(lockedTools(capState({ edition: 'pro' }, P)), []);
// big projects get a skeleton for the counts
eq([isBig(P), isBig({ activities: Array.from({ length: BIG_PROJECT }, (_, i) => act('B' + i)) }), isBig(null)], [false, true, false]);

// G-15: with countMilestones off, only work activities count and the quick picks skip milestones (A6 frees no room)
const only = { edition: 'free', cap: 4, countMilestones: false };
eq(capState(only, P), { cap: 4, count: 5, over: true, atCap: false, mustDelete: 1, milestones: 1 });
eq(pickIds(P, 'last', 2, true), ['A5', 'A4']);
eq(pickIds(P, 'notStarted', 1, true), ['A5']);
eq(checkEdit(only, P, { ...P, name: 'Q' }).ok, false); // still over on work activities
ok(bannerText(only, P).includes('Only work activities'), 'banner says what is counted');
eq(checkSave(only, fitPlan(P, ['A6']).project).ok, false); // deleting the milestone does not help
eq(checkSave(only, fitPlan(P, ['A5']).project).ok, true);

// E-03 locked tools: the add / link / save tools carry the cap refusal while over the cap, nothing at the cap, nothing for the viewer (its own banner) or without a cap
const store = (rec) => ({ getItem: (k) => (k === 'airl.edition.v1' ? JSON.stringify(rec) : null), setItem() {} });
const refusal = refusalText({ ok: false, code: 'cap', cap: 4, count: 6 });
eq(capLockReason(P, store({ edition: 'free', cap: 4 })), refusal);
eq(capLockReason(P, store({ edition: 'free', cap: 6 })), '');
eq(capLockReason(P, store({ edition: 'pro' })), '');
eq(capLockReason(P, store({ edition: 'viewer' })), '');
// the ribbon's Add and Link buttons are aria-disabled-style locked (focusable, reason on hover) over the cap; Delete stays on
globalThis.localStorage = store({ edition: 'free', cap: 4 });
const rctx = { t: (k) => k, features: new Map(), nameOf: (id) => id, role: 'planner', canUndo: false, canRedo: false, windows: [], panels: {}, tab: 'gantt', focusKey: null, capOff: refusal };
const itemsOf = (ctx) => ribbonModel('schedule', ctx, {}).flatMap(c => c.items);
const lockedRb = itemsOf(rctx), freeRb = itemsOf({ ...rctx, capOff: '' });
for (const k of ['cmd:insert-row', 'cmd:link-selected']) { const it = lockedRb.find(x => x.key === k); ok(it && it.locked && it.reason === refusal && !it.disabled, 'ribbon ' + k + ' locked'); ok(!freeRb.find(x => x.key === k).locked, 'ribbon ' + k + ' free under the cap'); }
ok(!lockedRb.find(x => x.key === 'cmd:delete-rows').locked, 'ribbon Delete stays on over the cap');
// the commands (palette, hotkeys, ribbon click) give the same reason; Delete and Print stay enabled
const app = { project: P, wsRole: () => 'planner', _undo: null, wsApi: () => ({ prefs: () => ({ get: () => '' }) }), setState() {}, state: {} };
const cmds = new Map(C.buildCommands({ app, features: [], views: [], role: 'planner' }).map(c => [c.id, c]));
for (const id of ['insert-row', 'link-selected', 'unlink-selected', 'save-version', 'edit-cell', 'duplicate', 'paste']) eq(cmds.get(id).enabled(app), refusal, id + ' refuses over the cap');
ok(cmds.get('print-preview').enabled === undefined || !cmds.get('print-preview').enabled(app), 'Print stays enabled over the cap');
globalThis.localStorage = store({ edition: 'free', cap: 6 });
eq(cmds.get('insert-row').enabled(app), null);
// exactly at the cap: the refusal of one more raises the dialog state; over the cap (banner) and under it do not
const seen = []; const fake = { setState: (p) => seen.push(p) };
noteCapRefusal(fake, P, 'why', store({ edition: 'free', cap: 6 }));
noteCapRefusal(fake, P, 'why', store({ edition: 'free', cap: 4 }));
noteCapRefusal(fake, P, 'why', store({ edition: 'free', cap: 9 }));
noteCapRefusal(fake, P, '', store({ edition: 'free', cap: 6 }));
noteCapRefusal({}, P, 'why', store({ edition: 'free', cap: 6 }));
eq(seen, [{ capNote: 'why' }]);
delete globalThis.localStorage;
console.log('test-cap-fit: ' + n + ' checks passed');
