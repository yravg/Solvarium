// HOD Phase 1 pure cores: homeSide.js, homeWorkTabs.js, homeCli.js (cases ported from Clausarium test-home-side / test-home-cli, plus Solvarium rules).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialSide, sideOnChat, sideOnHide, sideOnShow, readHistoryDefault, writeHistoryDefault, historyVisible, readHomeDensity, writeHomeDensity, panesForDensity } from '../src/workspace/logic/homeSide.ts';
import * as ST from '../src/workspace/logic/homeStrip.ts';
import { parseAnsi, cliProviderId, parseCliProviderId, cliAuthBadge, buildEngineMenu, resolveCurrentEngine, slashCommandsFor, mergeTermBuffer, stripAnsiPlain, formatTermSelectionForChat, cliStudioVisible, cliPickRows } from '../src/workspace/logic/homeCli.ts';
import { QUICK_SCREENS, FILE_FILTERS, PLUS_CATS, fileKindOf, fileMatches, normalizeBrowserUrl, shouldAutoOpenWork, plusRows, tabKindBadge, clampSplitWidth, filterTreeEntries } from '../src/workspace/logic/homeWorkTabs.js';
import { CATALOG } from '../src/workspace/catalog.js';
import fs from 'node:fs';

test('initialSide: only a remembered manual hide starts hidden', () => {
  assert.deepEqual(initialSide('1'), { hidden: true, auto: false, dismissed: false });
  assert.deepEqual(initialSide('0'), { hidden: false, auto: false, dismissed: false });
  assert.deepEqual(initialSide(undefined), { hidden: false, auto: false, dismissed: false });
});

test('sideOnChat: the first chat use hides the menu automatically, and keeps it hidden while the thread stays', () => {
  const a = sideOnChat(initialSide('0'), true);
  assert.deepEqual(a, { hidden: true, auto: true, dismissed: false });
  assert.deepEqual(sideOnChat(a, true), a);
});

test('sideOnChat: idle undoes an automatic hide only', () => {
  const auto = { hidden: true, auto: true, dismissed: false };
  assert.deepEqual(sideOnChat(auto, false), { hidden: false, auto: false, dismissed: false });
  const manual = { hidden: true, auto: false, dismissed: false };
  assert.deepEqual(sideOnChat(manual, false), manual);
});

test('sideOnChat: a menu opened during the chat stays open for that chat, then the mark clears', () => {
  const shown = sideOnShow(initialSide('1'), true);
  assert.deepEqual(shown, { hidden: false, auto: false, dismissed: true });
  assert.deepEqual(sideOnChat(shown, true), shown);
  assert.deepEqual(sideOnChat(shown, false), { hidden: false, auto: false, dismissed: false });
});

test('sideOnShow: opened while the chat is idle, the next chat still hides it', () => {
  const shown = sideOnShow(initialSide('1'), false);
  assert.deepEqual(shown, { hidden: false, auto: false, dismissed: false });
  assert.deepEqual(sideOnChat(shown, true), { hidden: true, auto: true, dismissed: false });
});

test('sideOnHide / sideOnShow: a person beats the automatic rule', () => {
  assert.deepEqual(sideOnHide(), { hidden: true, auto: false, dismissed: false });
  assert.deepEqual(sideOnShow(initialSide('0'), false), { hidden: false, auto: false, dismissed: false });
  const hidden = sideOnHide();
  assert.deepEqual(sideOnChat(hidden, true), hidden, 'a manual hide is never reopened by chat use');
});

test('parseAnsi maps SGR colors and styles to token classes without raw hex', () => {
  const lines = parseAnsi('\u001b[1;32mOK\u001b[0m plain \u001b[31mERR\u001b[0m\nnext');
  assert.equal(lines.length, 2);
  assert.deepEqual(lines[0].spans, [
    { text: 'OK', cls: 't-fg-ok t-bold' },
    { text: ' plain ', cls: '' },
    { text: 'ERR', cls: 't-fg-bad' },
  ]);
  assert.deepEqual(lines[1].spans, [{ text: 'next', cls: '' }]);
});

test('parseAnsi handles carriage return overwrite, backspace, and OSC hyperlinks', () => {
  const lines = parseAnsi('Working...\rDone!     \n\u001b]8;;https://example.com\u0007Link\u001b]8;;\u0007\nabc\bX');
  assert.equal(lines.length, 3);
  assert.equal(lines[0].spans.map((s) => s.text).join('').trim(), 'Done!');
  assert.equal(lines[1].spans.map((s) => s.text).join(''), 'Link');
  assert.equal(lines[2].spans.map((s) => s.text).join(''), 'abX');
});

test('parseAnsi handles Ink cursor-forward spaces (ESC[nC), cursor-down (ESC[nB+CR), and 3-byte charset (ESC(B)', () => {
  const raw = 'Accessing\u001b[1Cworkspace:\u001b[1C/tmp/proj\u001b[1B\r\u001b(BReady\u001b[2Cnow';
  const plain = stripAnsiPlain(raw);
  assert.equal(plain, 'Accessing workspace: /tmp/proj\nReady  now');
});

test('parseAnsi 2D VT100 grid handles cursor-up redraws, absolute positioning, and alt screen buffer', () => {
  // Cursor up redraw (spinner frame replaced in place)
  const redraw = 'Line 1\nSpinning...\u001b[1A\rLine 1 (updated)\nDone!      ';
  assert.equal(stripAnsiPlain(redraw), 'Line 1 (updated)\nDone!');

  // Absolute row;col positioning
  const positioned = '\u001b[1;1HTop\u001b[2;3HIndented';
  assert.equal(stripAnsiPlain(positioned), 'Top\n  Indented');

  // Alternate screen buffer isolates TUI and restores main screen on ?1049l
  const alt = 'Before\n\u001b[?1049hTUI Screen\u001b[?1049lAfter';
  assert.equal(stripAnsiPlain(alt), 'Before\nAfter');
});

test('cli provider ids round-trip; badges are i18n keys', () => {
  assert.equal(cliProviderId('claude'), 'cli:claude');
  assert.equal(cliProviderId(''), '');
  assert.equal(parseCliProviderId('cli:codex'), 'codex');
  assert.equal(parseCliProviderId('openrouter'), '');
  assert.deepEqual(cliAuthBadge(null), { tone: 'mute', key: 'ws.home.od.cli_not_installed' });
  assert.deepEqual(cliAuthBadge({ installed: true, auth: 'required' }), { tone: 'warn', key: 'ws.home.od.cli_sign_in' });
});

test('buildEngineMenu: runner first, installed before not installed, unavailable API providers dropped', () => {
  const m = buildEngineMenu([{ id: 'a', available: true }, { id: 'b', available: false }],
    [{ id: 'gemini', installed: false }, { id: 'codex', installed: true }, { id: 'claude', installed: true }], { runner: 'claude' });
  assert.deepEqual(m.localClis.map(c => c.id), ['claude', 'codex', 'gemini']);
  assert.deepEqual(m.apiProviders.map(p => p.id), ['a']);
  assert.equal(m.installedCount, 2);
  assert.equal(m.localClis[2].canTerminal, false);
});

test('resolveCurrentEngine: cli, then api, then an installed cli, then Skedy Rules (offline fallback, never none)', () => {
  const clis = [{ id: 'codex', name: 'Codex', installed: true }];
  assert.equal(resolveCurrentEngine('cli:codex', [], clis).kind, 'cli');
  assert.equal(resolveCurrentEngine('x', [{ id: 'p', available: true }], clis).id, 'p');
  assert.equal(resolveCurrentEngine('', [], clis).cliId, 'codex');
  const off = resolveCurrentEngine('', [], []);
  assert.equal(off.kind, 'rules');
  assert.equal(off.ready, true);
});

test('slashCommandsFor: Solvarium chips /health /critical Inspect, every send ends in CR, Ctrl+C is SIGINT', () => {
  const c = slashCommandsFor('claude', 'Demo tower');
  const ids = c.map(x => x.id);
  for (const id of ['help', 'model', 'compact', 'status', 'clear', 'ctrlc', 'health', 'critical', 'inspect']) assert.ok(ids.includes(id), id);
  assert.equal(c.find(x => x.id === 'ctrlc').send, '\u0003');
  for (const x of c) if (x.id !== 'ctrlc') assert.ok(x.send.endsWith('\r'), x.id);
  assert.equal(c.find(x => x.id === 'inspect').label, 'Inspect Demo tower');
  assert.ok(!slashCommandsFor('aider', '').some(x => x.id === 'model'));
  assert.ok(!slashCommandsFor('claude', '').map(x => x.send).join('').includes('COP'));
});

test('terminal buffer, plain text and Send to Chat quote', () => {
  assert.equal(mergeTermBuffer('abc', 'def', 4), 'cdef');
  assert.equal(formatTermSelectionForChat('Claude', '/w', '\u001b[31m'), '');
  const q = formatTermSelectionForChat('Claude', '/w', 'line1\nline2');
  assert.ok(q.startsWith('From Claude terminal (/w):\n\n```text\nline1\nline2\n```'));
  assert.ok(formatTermSelectionForChat('C', '', 'x'.repeat(50), 10).includes('…\n' + 'x'.repeat(10)));
});

test('cliStudioVisible (OD-Q2): only a 200 from the local probe shows the CLI Terminal; 501 local_only and errors hide it', () => {
  assert.equal(cliStudioVisible(200), true);
  for (const s of [501, 404, 0, undefined, null, 'x']) assert.equal(cliStudioVisible(s), false);
});

test('parseAnsi emits token classes only (no raw hex) and every class exists in the token-class set', () => {
  const src = fs.readFileSync(new URL('../src/workspace/logic/homeCli.ts', import.meta.url), 'utf8');
  assert.ok(!/#[0-9a-f]{3,8}\b/i.test(src));
  const cls = new Set(parseAnsi('\u001b[30ma\u001b[91mb\u001b[1;2;3;4mc').flatMap(l => l.spans.map(s => s.cls)).join(' ').split(' ').filter(Boolean));
  for (const c of cls) assert.ok(/^t-(fg-[a-z]+|bold|dim|italic|ul)$/.test(c), c);
});


test('files: kinds and Files-view filters', () => {
  assert.equal(fileKindOf('a.XER'), 'schedule');
  assert.equal(fileKindOf('b.sprj'), 'schedule');
  assert.equal(fileKindOf('c.csv'), 'excel');
  assert.equal(fileKindOf('d.pdf'), 'pdf');
  assert.equal(fileKindOf('e.docx'), 'doc');
  assert.equal(fileKindOf('noext'), 'other');
  assert.ok(fileMatches('all', 'x.pdf') && fileMatches('pdf', 'x.pdf') && !fileMatches('excel', 'x.pdf'));
  assert.deepEqual(FILE_FILTERS, ['all', 'schedule', 'excel', 'pdf', 'doc']);
});

test('WEB tab: http(s) only; javascript:, data:, file: are refused', () => {
  assert.equal(normalizeBrowserUrl('example.com'), 'https://example.com/');
  assert.equal(normalizeBrowserUrl('localhost:33033'), 'http://localhost:33033/');
  assert.equal(normalizeBrowserUrl('http://127.0.0.1:5173/x'), 'http://127.0.0.1:5173/x');
  for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'file:///etc/passwd', '', '   ']) assert.equal(normalizeBrowserUrl(bad), '', bad);
});



test('homeStrip: tab memory, milestones by date with float, health row, pending proposals, demos then templates', () => {
  assert.equal(ST.stripTab('props'), 'props');
  assert.equal(ST.stripTab('bogus'), 'recent');
  const project = { activities: [{ id: 'M2', name: 'Finish', dur: 0 }, { id: 'A', name: 'Work', dur: 5 }, { id: 'M1', name: 'Start', dur: 0 }, { id: 'M3', name: 'Not solved', dur: 0 }] };
  const cpm = { ES: { M1: 0, A: 0, M2: 12 }, TF: { M1: 3, A: 0, M2: 0 } };
  const ms = ST.milestoneRows(project, cpm, (d) => 'd' + d);
  assert.deepEqual(ms.map(r => [r.id, r.date, r.tf, r.crit]), [['M1', 'd0', 3, false], ['M2', 'd12', 0, true]]);
  assert.deepEqual(ST.milestoneRows(project, null, null), []);
  assert.equal(ST.milestoneRows(project, cpm, null, 1).length, 1);
  assert.equal(ST.healthRow([]), null);
  assert.deepEqual(ST.healthRow([{ status: 'pass' }, { status: 'fail' }, { status: 'na' }]), { pass: 1, warn: 0, fail: 1, scored: 2, tone: 'bad' });
  const msgs = [{ role: 'user', t: 1 }, { role: 'agent', t: 2, proposal: { status: 'accepted', summary: 'x' } }, { role: 'agent', t: 3, proposal: { status: 'pending', summary: 'Delay A', edits: [1, 2] } }, { role: 'agent', t: 4, proposal: { status: 'pending', summary: 'Dash', editCount: 1, dash: {} } }];
  assert.deepEqual(ST.pendingProposals(msgs).map(p => [p.t, p.edits, p.dash]), [[4, 1, true], [3, 2, false]]);
  const cat = [{ key: 'blank', shelf: 'templates' }, { key: 'd1', shelf: 'demos', name: 'D1' }];
  assert.deepEqual(ST.demoRows(cat).map(r => r.key), ['d1', 'blank']);
  assert.deepEqual(ST.stripCounts({ recent: [1, 2], project, cpm, findings: [{ status: 'pass' }], msgs, catalog: cat }), { recent: 2, ms: 3, props: 2, demos: 1 });
});

test('cliPickRows (HOD-010): a CLI maps to its login provider; signed in only when that provider is ready; installed first', () => {
  const preset = { claude: 'claude-login', codex: 'codex-login' };
  const rows = cliPickRows([{ id: 'gemini', installed: false }, { id: 'codex', installed: true, name: 'Codex' }, { id: 'claude', installed: true, name: 'Claude Code' }],
    [{ id: 'claude-login', ok: true }, { id: 'codex-login', ok: false }], 'claude-login', preset);
  assert.deepEqual(rows.map(r => [r.id, r.ready, r.active, r.badge.key]), [
    ['codex', false, false, 'ws.home.od.cli_sign_in'], ['claude', true, true, 'ws.home.od.cli_signed_in'], ['gemini', false, false, 'ws.home.od.cli_not_installed']]);
  assert.deepEqual(cliPickRows(null, null, '', preset), []);
});

test('quick screens and F202 / F203 are permanent F<n> codes in the catalog with a descriptor', () => {
  const ids = new Set(CATALOG.map(c => c.id));
  for (const id of [...QUICK_SCREENS, 'F202', 'F203']) {
    assert.ok(ids.has(id), id);
    assert.ok(fs.existsSync(new URL('../src/workspace/features/' + id + '.js', import.meta.url)) || fs.existsSync(new URL('../src/workspace/features/' + id + '.ts', import.meta.url)), id + ' descriptor');
  }
  const max = Math.max(...[...ids].filter(i => /^F\d+$/.test(i)).map(i => +i.slice(1)));
  const locked = Math.max(...Object.keys(JSON.parse(fs.readFileSync(new URL('./fid-lock.json', import.meta.url), 'utf8')).fids).map(i => +i.slice(1)));
  assert.equal(max, locked, 'the newest catalog screen is the newest locked number (fid-lock.json)');
});

test('auto-open of the Files pane (OD-Q4) and the + picker rows (HOD-023)', () => {
  assert.equal(shouldAutoOpenWork({ width: 1280, chatStarted: true }), true);
  assert.equal(shouldAutoOpenWork({ width: 1279, chatStarted: true }), false);
  assert.equal(shouldAutoOpenWork({ width: 1528, chatStarted: true, dismissed: true }), false);
  assert.equal(shouldAutoOpenWork({ width: 1528, chatStarted: true, open: true }), false);
  assert.equal(shouldAutoOpenWork({ width: 1528, chatStarted: false }), false);
  const all = () => true, none = () => false;
  let r = plusRows('', CATALOG, all, (id) => id === 'F85');
  assert.deepEqual(r.create.map(c => c[0]), ['F203', 'F182']);
  assert.deepEqual(r.screens.map(x => x.id), QUICK_SCREENS.filter(i => i !== 'F182' && i !== 'F203' && i !== 'F202').concat(QUICK_SCREENS.includes('F182') ? ['F182'] : []).filter((v, i, a) => a.indexOf(v) === i).sort((a, b) => QUICK_SCREENS.indexOf(a) - QUICK_SCREENS.indexOf(b)));
  assert.equal(r.screens.find(x => x.id === 'F85').open, true);
  assert.equal(r.files, true);
  r = plusRows('calendar', CATALOG, all, none);
  assert.ok(r.screens.some(x => x.id === 'F03') && r.screens.length <= 8 && !r.create.length && !r.files);
  r = plusRows('', CATALOG, (id) => id !== 'F203', none);
  assert.deepEqual(r.create.map(c => c[0]), ['F182'], 'a screen that cannot open is not offered');
});

test('homeSide history panel: default open persisted and auto-hides with work pane below 1440px', () => {
  const mem = new Map();
  const st = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) };
  assert.equal(readHistoryDefault(st, 'u1'), true);
  assert.equal(writeHistoryDefault(st, 'u1', false), false);
  assert.equal(readHistoryDefault(st, 'u1'), false);
  assert.equal(writeHistoryDefault(st, 'u1', true), true);
  assert.equal(readHistoryDefault(st, 'u1'), true);
  assert.equal(historyVisible({ open: true, width: 1528, paneOpen: true }), true);
  assert.equal(historyVisible({ open: true, width: 1280, paneOpen: true }), false);
  assert.equal(historyVisible({ open: true, width: 1280, paneOpen: false }), true);
  assert.equal(historyVisible({ open: true, width: 1024, paneOpen: false }), false);
  assert.equal(historyVisible({ open: false, width: 1528, paneOpen: false }), false);
  assert.equal(historyVisible({ open: true, width: 1528, paneOpen: false, simple: true }), false);
  assert.equal(readHomeDensity(st, 'u1'), 'simple');
  assert.equal(writeHomeDensity(st, 'u1', 'desk'), 'desk');
  assert.equal(readHomeDensity(st, 'u1'), 'desk');
  assert.deepEqual(panesForDensity('simple'), { side: false, history: false, autoWork: false });
  assert.deepEqual(panesForDensity('desk'), { side: true, history: true, autoWork: true });
});

test('homeWorkTabs: tabKindBadge, clampSplitWidth, plusRows categories + recent files, filterTreeEntries', () => {
  assert.deepEqual(tabKindBadge('F202'), { tag: 'DIR', tone: 'dir' });
  assert.deepEqual(tabKindBadge('F203'), { tag: 'WEB', tone: 'web' });
  assert.deepEqual(tabKindBadge('F182'), { tag: 'XLS', tone: 'xls' });
  assert.deepEqual(tabKindBadge('F85'), { tag: 'F85', tone: 'scr' });
  assert.equal(clampSplitWidth(100, 1500), 420);
  assert.equal(clampSplitWidth(1200, 1500), 930);
  assert.equal(clampSplitWidth(700, 1500), 700);
  assert.deepEqual(PLUS_CATS, ['all', 'screens', 'schedule', 'excel', 'pdf', 'doc']);
  const files = [{ name: 'plan.xer', path: '/a/plan.xer' }, { name: 'cost.xlsx', path: '/a/cost.xlsx' }, { name: 'spec.pdf', path: '/a/spec.pdf' }];
  const all = () => true, none = () => false;
  let r = plusRows('', CATALOG, all, none, 'schedule', files);
  assert.equal(r.create.length, 0);
  assert.equal(r.screens.length, 0);
  assert.deepEqual(r.recentFiles.map(f => f.name), ['plan.xer']);
  r = plusRows('cost', CATALOG, all, none, 'all', files);
  assert.deepEqual(r.recentFiles.map(f => f.name), ['cost.xlsx']);
  const entries = [{ name: 'sub', dir: true }, { name: 'a.xer', dir: false }, { name: 'b.pdf', dir: false }];
  assert.deepEqual(filterTreeEntries(entries, { filter: 'schedule', query: '' }).map(e => e.name), ['sub', 'a.xer']);
  assert.deepEqual(filterTreeEntries(entries, { filter: 'all', query: 'pdf' }).map(e => e.name), ['b.pdf']);
});
