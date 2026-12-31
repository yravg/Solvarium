// FEAT-24: the F85 assurance findings as the 'health' section of the F47 audience template (so the organisation's template and rules apply),
// and 'report shared' through the FEAT-11 distribution senders. Usage: npm run test:report-health
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as E from '../src/engine/engine.js';
import * as A from '../src/analysis/reports/audience.ts';
import { facts, narrative, traced, stamp } from '../src/analysis/reports/pack.ts';
import { deliver } from '../src/alerts/notify.ts';
import S from '../src/i18n/ws/pl2r.json' with { type: 'json' };

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const p = E.datasets.construction(), START = '2024-07-01';
const meta = { name: 'Tower', rev: 'rev 02', dataDate: '01/07/2024', startDate: START };
const F = facts(E, p, START, null);
const X = { project: p, meta, F, sim: null, nar: narrative(p, meta, F, null, null), rows: traced(p, F, null) };

ok(A.SECTIONS.includes('health') && A.LABELS.health === 'Health checks', 'health checks is a section of the audience template');
const hl = A.healthLines(F, meta.rev), bad = F.findings.filter(f => f.status === 'fail' || f.status === 'warn');
ok(hl.length === (bad.length ? bad.length + 1 : 1) && hl.every(l => l.cite === 'DCMA · rev 02' && l.status === 'run'), 'one headline plus one statement per failing or warning check, each cited to DCMA on this revision', hl.length + ' ' + bad.length);
if (bad.length) {
  const firstWarn = hl.findIndex(l => l.text.startsWith('Warn')), lastFail = hl.map(l => l.text.startsWith('Fail')).lastIndexOf(true);
  ok(firstWarn < 0 || lastFail < firstWarn, 'failing checks come before warnings');
  const f0 = F.findings.find(f => f.status === 'fail') || bad[0];
  ok(hl.some(l => l.text.includes(f0.title) && l.ids.join() === (f0.ids || []).slice(0, 50).join()), 'a statement names its check and carries its activities (Source opens them)');
}
const passAll = A.healthLines({ findings: [{ status: 'pass' }, { status: 'pass' }], score: 100, sum: { fail: 0, warn: 0 } }, 'rev 1');
ok(passAll.length === 1 && /Every schedule check passes \(2 checks, score 100\)/.test(passAll[0].text), 'all pass: one statement');

ok(A.resolveAudience([], 'pmo').sections.includes('health'), 'the PMO starter prints the health checks');
const own = A.saveAudience([], { name: 'OWNERCO assurance', audience: 'client', sections: ['health', 'kpi'], rules: { maxLines: 2 } }, { at: '2026-10-05T00:00:00Z' });
const rep = A.audienceReport(own.template, X);
ok(rep.sections.map(s => s.key).join() === 'health,kpi' && rep.sections[0].lines.length === Math.min(2, hl.length) && rep.template === 'OWNERCO assurance', 'the tenant template decides: the health section in its order, cut to its maxLines');
ok(A.uncited(rep).length === 0, 'every health statement has its basis');
const html = A.audienceHtml(rep, stamp(meta, { state: 'unknown' }, Date.UTC(2026, 9, 5), false, 'Planner'));
ok(html.includes('<h2>Health checks</h2>') && html.includes('OWNERCO assurance'), 'the printed report carries the section under the tenant template name');

// report shared through the senders
const notice = A.shareNotice(rep, { by: 'Planner', link: 'https://x.test/r' });
ok(notice.title === 'Report shared: OWNERCO assurance' && notice.line.includes('Health checks') && notice.line.includes('shared by Planner'), 'the share notice names the template, the sections and who shared it');
const posted = [];
const res = await deliver(notice, { discord: 'https://discord.com/api/webhooks/1/abc', slack: 'http://insecure' }, { post: async (u, b) => { posted.push([u, b]); return { status: 204 }; }, project: 'Tower', retry: { backoff: [] } });
ok(res.find(r => r.channel === 'discord').sent && !res.find(r => r.channel === 'slack').sent && posted.length === 1 && posted[0][1].embeds[0].title.includes('Report shared: OWNERCO assurance'), 'the notice goes out through the FEAT-11 senders (Discord sent, an http Slack URL refused)');

// the window and the strings
const win = readFileSync(new URL('../src/workspace/windows/F47Audience.tsx', import.meta.url), 'utf8');
ok(win.includes('N.deliver(A.shareNotice(rep') && win.includes('N.webhookConfig()') && win.includes('testid="f47a-share"'), 'the audience tab has Send to channels, using the user webhook config');
ok(['s_health', 'share', 'share_tip', 'shared'].every(k => S.en['ws.f47a.' + k] && S.id['ws.f47a.' + k]), 'EN and ID strings');
ok(!/discord\.com\/api\/webhooks\/\d{6,}/.test(win), 'no webhook URL in the source');

// NULLG-01: an unscored set (zero-weight return of dcmaHealthScore, null) never prints "null" into a generated narrative.
const Fnull = { findings: [], score: null, sum: { pass: 0, warn: 0, fail: 0 }, cpm: { TF: {}, makespan: 0 }, slipWd: null, prevLabel: null };
const narNull = narrative({ activities: [] }, meta, Fnull, null);
ok(/No DCMA checks could be scored on this schedule/.test(narNull.sections[0].lines[0].text), 'narrative quality section says so when nothing is scored', narNull.sections[0].lines[0].text);
ok(!/\bnull\b/.test(JSON.stringify(narNull)), 'no raw null token anywhere in the narrative');
ok(!/0 of 0/.test(narNull.sections[0].lines[0].text), 'no zero-denominator "0 of 0" sentence');
const hlNull = A.healthLines(Fnull, 'rev 02');
ok(hlNull.length === 1 && /Every schedule check passes \(0 checks, score not computed\)/.test(hlNull[0].text), 'healthLines all-pass branch guards a null score', hlNull[0] && hlNull[0].text);
const hlNullWarn = A.healthLines({ ...Fnull, findings: [{ status: 'warn', title: 'Lags', message: 'check it' }] }, 'rev 02');
ok(/^Schedule assurance is not scored: /.test(hlNullWarn[0].text) && !/\bnull\b/.test(JSON.stringify(hlNullWarn)), 'healthLines scores-branch guards a null score with plain wording');
const Fnum = { ...Fnull, findings: [{ status: 'pass' }], score: 100, sum: { pass: 1, warn: 0, fail: 0 } };
const narNum = narrative({ activities: [] }, meta, Fnum, null);
ok(/Schedule quality scores 100: 1 pass, 0 warn, 0 fail across 1 DCMA check\./.test(narNum.sections[0].lines[0].text), 'a scored set still renders its numbers, now as the canonical tally');

// UX-003: the tally clause is one shared builder (agent/dcma.js dcmaTally) quoted by every scoring surface, and the
// buckets always sum to the stated total - the sentence can never claim "7 of 10" while listing 3 N/A beside it again.
const D = await import('../src/agent/dcma.js');
ok(D.dcmaTally({ pass: 7, warn: 0, fail: 3, na: 3 }) === '7 pass, 0 warn, 3 fail, 3 N/A across 13 DCMA checks', 'tally lists every bucket and states the true total', D.dcmaTally({ pass: 7, warn: 0, fail: 3, na: 3 }));
ok(D.dcmaTally({ pass: 1, warn: 0, fail: 0, na: 0, info: 0 }) === '1 pass, 0 warn, 0 fail across 1 DCMA check', 'singular unit for a one-check set');
ok(D.dcmaTally({ pass: 2, warn: 1, fail: 0, na: 0, info: 1 }) === '2 pass, 1 warn, 0 fail, 1 informational across 4 DCMA checks', 'informational bucket is listed too');
const tallySentence = narrative({ activities: [] }, meta, { ...Fnull, findings: [{ status: 'pass' }, { status: 'pass' }, { status: 'pass' }, { status: 'warn' }, { status: 'fail' }, { status: 'n/c' }, { status: 'pass' }, { status: 'pass' }, { status: 'pass' }, { status: 'fail' }], score: 70, sum: {} }, null).sections[0].lines[0].text;
const buckets = [...tallySentence.matchAll(/(\d+) (pass|warn|fail|N\/A|informational)/g)].map(m => +m[1]);
const statedTotal = +(tallySentence.match(/across (\d+) DCMA checks?\./) || [])[1];
ok(buckets.reduce((a, b) => a + b, 0) === statedTotal && statedTotal > 0, 'generated sentence: the listed buckets sum to the stated total (' + tallySentence + ')');

// UX-003: the narrative scores the metric set the caller threads in, never a silently different saved set - chip and
// narrative on one screen quote one number because they read one scheme (views/analysis/reports/useReport passes activeScheme).
const pW = E.datasets.construction();
const recorded = { name: 'Recorded', metrics: [{ code: 'LG1', weight: 1 }, { code: 'LG2', weight: 1 }, { code: 'LG3', weight: 1 }, { code: 'LG4', weight: 1 }, { code: 'FL1', weight: 1 }, { code: 'FL2', weight: 1 }, { code: 'DU1', weight: 1 }, { code: 'PR3', weight: 1 }, { code: 'RC1', weight: 1 }, { code: 'CP1', weight: 1 }, { code: 'CP2', weight: 1 }, { code: 'BL1', weight: 1 }, { code: 'BL2', weight: 1 }] };
pW.assurance = { scheme: recorded };
const FRec = facts(E, pW, '2024-07-01', null);
const focused = { name: 'Focused', metrics: [{ code: 'LG1', weight: 100 }] };
const FFoc = facts(E, pW, '2024-07-01', null, { scheme: focused });
const recRun = D.runHealth(pW, E.solveCPM(pW), recorded), focRun = D.runHealth(pW, E.solveCPM(pW), focused);
const rc = D.dcmaCounts(recRun), fc = D.dcmaCounts(focRun);
ok(FRec.score === Math.round(100 * (rc.pass + 0.5 * rc.warn) / (rc.pass + rc.warn + rc.fail)), 'without a threaded scheme the version record decides, as before');
ok(FFoc.score === Math.round(100 * (fc.pass + 0.5 * fc.warn) / (fc.pass + fc.warn + fc.fail)), 'an explicitly threaded scheme decides the score the narrative prints (the Reports screen passes the on-screen set)', `threaded ${FFoc.score} vs recorded ${FRec.score}`);
ok(FFoc.findings.length === 1 && FFoc.findings[0].id === 'dcma-missing-logic' && FRec.findings.length > 1, 'the threaded scheme alone defines the scored set the narrative quotes')

console.log('report-health: ' + n + ' checks passed');
