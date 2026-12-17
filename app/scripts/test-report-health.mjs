// FEAT-24: the F85 assurance findings as the 'health' section of the F47 audience template (so the organisation's template and rules apply),
// and 'report shared' through the FEAT-11 distribution senders. Usage: npm run test:report-health
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as E from '../src/engine/engine.js';
import * as A from '../src/analysis/reports/audience.js';
import { facts, narrative, traced, stamp } from '../src/analysis/reports/pack.js';
import { deliver } from '../src/alerts/notify.js';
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
const win = readFileSync(new URL('../src/workspace/windows/F47Audience.jsx', import.meta.url), 'utf8');
ok(win.includes('N.deliver(A.shareNotice(rep)') && win.includes('N.webhookConfig()') && win.includes('testid="f47a-share"'), 'the audience tab has Send to channels, using the user webhook config');
ok(['s_health', 'share', 'share_tip', 'shared'].every(k => S.en['ws.f47a.' + k] && S.id['ws.f47a.' + k]), 'EN and ID strings');
ok(!/discord\.com\/api\/webhooks\/\d{6,}/.test(win), 'no webhook URL in the source');
console.log('report-health: ' + n + ' checks passed');
