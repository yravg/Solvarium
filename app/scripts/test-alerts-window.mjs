// F76 window (alerts and recommendations): server-renders the real window against the real engine and checks what a person sees, plus the i18n
// coverage of every string it uses. Interaction is covered by the logic suite (test-alerts.mjs); no browser is started here.
// Usage: node scripts/test-alerts-window.mjs
import { build } from 'esbuild';
import { readFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as E from '../src/engine/engine.js';
import * as S from '../src/alerts/store.js';
import * as R from '../src/alerts/recommend.js';
import alr from '../src/i18n/ws/alerts.json' with { type: 'json' };
import pl2o from '../src/i18n/ws/pl2o.json' with { type: 'json' };
import boards from '../src/i18n/ws/boards.json' with { type: 'json' };
const alerts = { en: { ...alr.en, ...pl2o.en, ...boards.en }, id: { ...alr.id, ...pl2o.id, ...boards.id } }; // pl2o: the strings the window chunk adds itself
import { makeApi } from '../src/workspace/api.js';
import '../src/i18n/ws/register.js';

let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ok  ' : '  FAIL ') + m + (c || got === undefined ? '' : '  [' + String(got).slice(0, 200) + ']')); if (!c) fails++; };
const here = dirname(fileURLToPath(import.meta.url));
const tmp = mkdtempSync(join(here, '../node_modules/.sm-alerts-'));
process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));
const css = { name: 'css', setup(b) { b.onLoad({ filter: /\.css$/ }, () => ({ contents: '', loader: 'js' })); } };
const glob = { name: 'glob', setup(b) { b.onLoad({ filter: /\.jsx?$/ }, a => { const t = readFileSync(a.path, 'utf8'); return t.includes('import.meta.glob(') ? { contents: t.replace(/import\.meta\.glob\([^)]*\)/g, '({})'), loader: 'jsx' } : null; }); } };
const entry = join(tmp, 'entry.jsx');
writeFileSync(entry, `import React from 'react'; import { renderToStaticMarkup } from 'react-dom/server'; import W from ${JSON.stringify(join(here, '../src/workspace/windows/F76Window.jsx').replace(/\\/g, '/'))};
import { OverlayChart } from ${JSON.stringify(join(here, '../src/workspace/windows/F76Timeline.jsx').replace(/\\/g, '/'))};
export default (api, props) => renderToStaticMarkup(React.createElement(W, { api, props }));
export const chart = (p) => renderToStaticMarkup(React.createElement(OverlayChart, p));`);
const out = join(tmp, 'out.mjs');
await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: out, jsx: 'automatic', plugins: [css, glob], external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'silent' });
const { default: render, chart } = await import(pathToFileURL(out).href);

const stubApp = (project, role = 'planner') => ({ project, E, state: { role, startDate: '2024-07-15' }, scenarios: [], cloneProject: (p) => p, saveScenarios() {}, setState() {}, wsSetExt() { return { ok: true }; } });
const html = (project, role, props) => render(makeApi(stubApp(project, role)), props);

// ---- strings: every key the window uses exists in English and Indonesian; the two tables carry the same keys
const src = ['F76Window', 'F76Timeline'].map(f => readFileSync(join(here, '../src/workspace/windows/' + f + '.jsx'), 'utf8')).join(' ');
const used = new Set([...src.matchAll(/ws\.alr\.[a-z_0-9]+/g)].map(m => m[0]));
const dyn = [];
for (const k of ['needs_input', 'open', 'acknowledged', 'resolved', 'dismissed', 'acknowledge', 'dismiss', 'resolve', 'reopen']) dyn.push('ws.alr.status_' + k);
for (const k of ['acknowledge', 'dismiss', 'resolve', 'reopen']) dyn.push('ws.alr.' + k, 'ws.alr.' + k + '_tip');
for (const k of ['disruption', 'recovery', 'sequence']) dyn.push('ws.alr.grp_' + k);
for (const k of ['critical_path', 'resource_conflict', 'milestone_risk']) dyn.push('ws.alr.rule_' + k);
const { KINDS } = await import('../src/alerts/disruption.js');
for (const k of KINDS) dyn.push('ws.alr.kind_' + k);
const missing = [...used, ...dyn].filter(k => !k.endsWith('_') && !(k in alerts.en && k in alerts.id));
ok(missing.length === 0, 'every ws.alr key used by the window exists in English and Indonesian', missing.join(' '));
ok(Object.keys(alerts.en).join() === Object.keys(alerts.id).join() && Object.keys(alerts.id).every(k => alerts.id[k].trim() && alerts.id[k] !== alerts.en[k] || /^ws\.alr\.(baseline)$|^ws\.f72\.layout_(manual|ai)_name$/.test(k)), 'Indonesian table complete and translated'); // f72 layout names are placeholders plus a proper noun, same in both languages

// ---- states
const live = E.buildConstruction();
const empty = html(live, 'planner');
ok(/data-testid="f76"/.test(empty) && /data-testid="f76-badge"[^>]*>0 open/.test(empty) && /data-testid="f76-empty"/.test(empty) && /Describe the alert scenario…/.test(empty), 'ALR-011 empty window: composer with its prompt, badge 0 open');
ok(/data-help="F76"/.test(empty) && /data-tip="/.test(empty), 'tips and help scope present');

let st = S.emptyState();
const a1 = S.createAlert(E, live, { id: 'a1', text: 'Add 50% to the duration of all #Piling activities', now: Date.parse('2025-01-05T10:00:00Z'), by: 'ana' });
const recs = await R.runRecommendations(E, live, a1, { iters: 5 });
st = S.upsert(st, { ...a1, recs });
const n1 = S.createAlert(E, live, { id: 'n1', text: 'Add 30% to the duration', source: 'email', from: 'site@acme.com', now: Date.parse('2025-01-06T10:00:00Z') });
st = S.upsert(st, n1);
const dupA = { ...a1, id: 'd1', title: 'Piers 1, 2 No Access Nov 2025', text: 'Piers 1, 2 No Access Nov 2025', recs: [], spec: { ...a1.spec, targets: ['A1'] } };
const dupB = { ...a1, id: 'd2', title: 'No Pier 1 & 2 Nov 2025', text: 'No Pier 1 & 2 Nov 2025', recs: [], spec: { ...a1.spec, targets: ['A2'] } };
st = S.upsert(S.upsert(st, dupA), dupB);
const withAlerts = { ...live, ext: { F76: st } };
const h = html(withAlerts, 'planner', { alert: 'a1' });
ok(/data-testid="f76-badge"[^>]*>4 open/.test(h), 'ALR-019 badge counts open alerts', (h.match(/f76-badge[^<]*</) || [])[0]);
ok(/created in app/.test(h) && /email from site@acme.com/.test(h), 'ALR-011 / ALR-010 source shown per alert');
ok(/data-testid="f76-spec-line"[^>]*>Duration x1.5 on A7, A8/.test(h) && /data-testid="f76-spec-kind"/.test(h), 'ALR-012 spec visible and editable');
ok(/data-testid="f76-baseline"/.test(h) && /data-testid="f76-donothing"/.test(h) && /↑\+/.test(h), 'ALR-002 baseline and do-nothing cards with delta chips');
ok(/data-testid="f76-dup-d1"/.test(h) && /data-testid="f76-dup-d2"/.test(h) && !/data-testid="f76-dup-a1"/.test(h), 'ALR-020 the demo duplicate pair is flagged');
ok(recs.every(r => h.includes('data-testid="f76-rec-' + r.candId + '"')) && recs.length >= 10, 'REC-001 every recommendation has a card', recs.length);
ok(recs.every(r => h.includes(r.colour)) && /data-testid="f76-chart"/.test(h) && recs.every(r => h.includes('f76-dot-' + r.id)), 'REC-014 / REC-020 card colour and chart dot for each');
ok(/Tier \d: #\d/.test(h) && /data-testid="f76-line-/.test(h), 'REC-011 tier line on the cards');
ok(/data-testid="f76-menu-/.test(h) && /f76-open-/.test(h), 'REC-030 / REC-031 Open and the Open menu');
// ---- TLC-030 / 032: the overlay control on the timeline, and the veil while a scenario loads
const seg = (v) => (h.match(new RegExp('<button[^>]*data-testid="f76-ov-' + v + '"[^>]*>')) || [''])[0];
ok(/data-testid="f76-timeline"/.test(h) && /aria-pressed="true"/.test(seg('baseline')) && !/disabled=""/.test(seg('alert')) && /disabled=""/.test(seg('recommendation')), 'TLC-030 Baseline · Alert · Recommendation on the timeline; Recommendation disabled with none selected', seg('recommendation'));
ok((h.match(/data-tl-bar="/g) || []).length === live.activities.length && /data-testid="f76-tl" data-loading="0"/.test(h) && !/f76-tl-loading/.test(h), 'TLC-030 the baseline draws one block per activity, no veil when idle');
{ const O = await import('../src/alerts/overlay.js'), al = O.overlaySchedule(E, live, a1, null, 'alert'), t = (k) => alerts.en[k];
  const veil = chart({ t, layout: O.overlayLayout(al, { ppd: 7, win: O.horizonOf(a1, recs), dayOf: (d) => new Date(Date.UTC(2024, 6, 15) + d * 86400000) }), loading: true, fmt: String });
  ok(/data-testid="f76-tl-loading"[^>]*>Loading schedule</.test(veil) && /role="status"/.test(veil) && (veil.match(/data-tl-bar="/g) || []).length === live.activities.length, 'TLC-032 "Loading schedule" over the chart while a scenario loads; the blocks stay underneath'); }
const hn = html(withAlerts, 'planner', { alert: 'n1' });
ok(/data-testid="f76-question"/.test(hn) && /Which activities/.test(hn) && /It never guesses the scope/.test(hn) && !/data-testid="f76-recs"/.test(hn) && !/f76-timeline/.test(hn), 'ALR-014 needs input: the question, no recommendations');
const hv = html(withAlerts, 'viewer', { alert: 'a1' });
ok(/<button[^>]*disabled=""[^>]*data-testid="f76-create"/.test(hv) && !/data-testid="f76-spec-kind"/.test(hv), 'viewer: read only (no create, no spec edit)');
const moved = { ...withAlerts, activities: withAlerts.activities.map(x => (x.id === 'A3' ? { ...x, dur: x.dur + 1 } : x)) };
ok(/data-testid="f76-stale"/.test(html(moved, 'planner', { alert: 'a1' })) && /data-testid="f76-stale-note"/.test(html(moved, 'planner', { alert: 'a1' })), 'REC-004 stale marker when the schedule moved');
const hr = html(withAlerts, 'planner', { tab: 'rules' });
ok(/data-testid="f76-board"/.test(h) && /data-testid="f76-col-alerts"/.test(h) && /data-testid="f76-pane-recs"/.test(h) && /data-testid="f76-pane-tl"/.test(h), 'S05 three columns: alerts, recommendations, chart');
ok(/data-testid="f76-pane-btn-recs"/.test(h) && /data-testid="f76-pane-btn-tl"/.test(h), 'S05 narrow screens: Recommendations and Chart switch');
ok(/data-testid="f76-card-a1-cost"/.test(h) && /data-testid="f76-card-a1-sev"/.test(h) && /data-testid="f76-card-a1-hits"/.test(h), 'S05 alert card: numbers, severity, activities hit');
ok(/data-testid="f76-merge-d[12]"/.test(h) && /data-testid="f76-keep-d2"/.test(h), 'S19 duplicate: merge into the first or keep both');
ok(/data-testid="f76-spec-table"/.test(h) && /data-testid="f76-strategies"/.test(h), 'S19 disruption table and strategies table');
ok(/data-testid="f76-to-gantt"/.test(h), 'S05 Open in Schedule from the chart');
ok(/data-testid="f76-scope-0"/.test(hn), 'S19 needs input: scope answers to pick');
ok(/data-testid="f76-acks"/.test(hr) && /data-testid="f76-causes"/.test(html(withAlerts, 'planner', { alert: 'a1' })), 'S19 acknowledgement list and history by cause');
ok(/f76-col-alerts/.test(empty) && /data-testid="f76-pick"/.test(empty), 'S19 nothing selected says so');
ok(/data-testid="f76-rules"/.test(hr) && /data-testid="f76-threshold"/.test(hr) && /f76-finding-resource_conflict/.test(hr), 'ALR-015 / ALR-016 rules tab: threshold, rules, findings');
const hi = html(withAlerts, 'planner', { tab: 'inbox' });
ok(/data-testid="f76-mail-create"/.test(hi) && /Paste an e-mail/.test(hi), 'INT-002 inbox tab: paste an e-mail');

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
