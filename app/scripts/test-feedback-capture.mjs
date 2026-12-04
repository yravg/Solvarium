// F204 feedback capture (workspace/logic/feedbackCapture.js): selector building on fake DOM nodes, screen id, url cleaning, payload
// validation with the server's limits, the local-only inbox and the CSV the server also writes. Hand-computed expectations.
import {
  INTENTS, LIMITS, buildSelector, screenOf, labelOf, cleanUrl, themeOf, buildPayload, toMarkdown,
  addLocal, setLocalStatus, filterRows, toCsv,
} from '../src/workspace/logic/feedbackCapture.js';

let failed = 0;
const ok = (c, label) => { console.log((c ? 'PASS  ' : 'FAIL  ') + label); if (!c) failed++; };

// a tiny DOM: tag, attributes, children; parentElement and children wired by el()
function el(tag, attrs = {}, kids = [], text = '') {
  const n = { tagName: tag.toUpperCase(), id: attrs.id || '', attrs, children: kids, parentElement: null, textContent: text || kids.map(k => k.textContent).join('') };
  n.getAttribute = (k) => (k in attrs ? attrs[k] : null);
  kids.forEach(k => { k.parentElement = n; });
  return n;
}

// selectors
const cell2 = el('td', {}, [], '43');
const row = el('tr', {}, [el('td', {}, [], 'A'), cell2, el('td', {}, [], 'x')]);
const table = el('table', {}, [el('tbody', {}, [el('tr'), row])]);
const win = el('div', { 'data-testid': 'f12', 'data-help': 'F12' }, [el('div', {}, [table])]);
el('body', {}, [win]);
ok(buildSelector(win) === '[data-testid="f12"]', 'an element with data-testid is its own selector');
ok(buildSelector(el('button', { id: 'go-1' })) === '#go-1', 'a plain id becomes #id');
ok(buildSelector(el('button', { id: '1bad id' })) === 'button', 'an id that is not a CSS identifier is not used');
ok(buildSelector(cell2) === '[data-testid="f12"] > div > table > tbody > tr:nth-of-type(2) > td:nth-of-type(2)', 'a path anchored at the nearest data-testid, nth-of-type only among same-tag siblings');
ok(buildSelector(el('span', { 'data-testid': 'say "hi"\\' })) === '[data-testid="say \\"hi\\"\\\\"]', 'quotes and backslashes are escaped');
let deep = el('i'); for (let i = 0; i < 80; i++) deep = el('section', {}, [deep]);
let leaf = deep; while (leaf.children.length) leaf = leaf.children[0];
const long = buildSelector(leaf);
ok(long.length <= LIMITS.selector && long.endsWith('section > i') && !long.startsWith(' >'), `a deep path keeps its nearest segments within ${LIMITS.selector} characters (${long.length})`);

// screen id and label
ok(screenOf(cell2) === 'F12', 'screenOf: nearest data-help F<n>');
const inWin = el('b'); el('div', { 'data-testid': 'ws-win-F204' }, [el('div', {}, [inWin])]);
ok(screenOf(inWin) === 'F204', 'screenOf: the window frame testid ws-win-F<n> when no data-help');
ok(screenOf(el('div', { 'data-help': 'U03' })) === '', 'screenOf: only F numbers count');
ok(labelOf(el('button', { 'aria-label': ' Save   plan ' })) === 'Save plan', 'labelOf: aria-label, spaces collapsed');
ok(labelOf(el('td', {}, [], 'x'.repeat(200))).length === 60, 'labelOf: text cut at 60');

// url, theme
ok(cleanUrl('/?token=t1&x=1#r=204&session=s') === '/?x=1#r=204', 'cleanUrl keeps x and r, drops token and session');
ok(cleanUrl('/#apiKey=1') === '/', 'cleanUrl drops an emptied hash');
ok(themeOf('dark-hc') === 'dark' && themeOf('light') === 'light' && themeOf(null) === 'light', 'themeOf');

// payload validation
const base = { text: '  Wrong total ', screen: 'F12', url: '/?code=9#r=12', viewport: { w: 1440, h: 900 }, theme: 'dark', appVersion: '1.2.3', lang: 'en', orgId: '7',
  pins: [{ selector: '[data-testid="f12"]', intent: 'wrong', note: ' 43 not 42 ', label: 'Total', screen: 'F12' }] };
const p = buildPayload(base);
ok(p.ok && p.value.text === 'Wrong total' && p.value.url === '/#r=12' && p.value.orgId === '7', 'payload: trimmed text, cleaned url, orgId kept');
ok(p.ok && JSON.stringify(p.value.context) === '{"viewport":{"w":1440,"h":900},"theme":"dark","appVersion":"1.2.3","lang":"en"}', 'payload: context');
ok(p.ok && JSON.stringify(p.value.pins) === '[{"selector":"[data-testid=\\"f12\\"]","intent":"wrong","note":"43 not 42","label":"Total","screen":"F12"}]', 'payload: pins trimmed');
ok(!('orgId' in buildPayload({ ...base, orgId: null }).value), 'payload: no orgId key when there is no organisation');
const err = (over) => buildPayload({ ...base, ...over }).error;
ok(err({ text: ' ' }) === 'text' && err({ text: 'x'.repeat(4001) }) === 'text', 'refuses empty or over-long text');
ok(buildPayload({ ...base, text: 'x'.repeat(4000) }).ok, 'accepts exactly 4000 characters');
ok(err({ pins: Array.from({ length: 6 }, () => base.pins[0]) }) === 'pins', 'refuses a sixth pin');
ok(err({ pins: [{ ...base.pins[0], selector: '' }] }) === 'selector', 'refuses a pin without a selector');
ok(err({ pins: [{ ...base.pins[0], intent: 'bug' }] }) === 'intent', 'refuses an unknown intent');
ok(err({ pins: [{ ...base.pins[0], note: 'n'.repeat(1001) }] }) === 'note', 'refuses an over-long pin note');
ok(err({ pins: [{ ...base.pins[0], label: 'l'.repeat(121) }] }) === 'label', 'refuses an over-long label');
ok(err({ screen: 'C109' }) === 'screen', 'refuses a screen that is not F<n>');
ok(err({ url: '/' + 'u'.repeat(500) }) === 'url', 'refuses a url over 500');
ok(INTENTS.join() === 'wrong,missing,unclear,idea', 'intents match the server');

// markdown
ok(toMarkdown(p.value) === '## Feedback F12\n\nWrong total\n\n1. [wrong] `[data-testid="f12"]` (Total) - 43 not 42\n\nURL: /#r=12 · 1440x900 · dark · 1.2.3', 'toMarkdown');

// local inbox (the local owner reads it in F204 when there is no server)
let list = addLocal([], p.value, { id: 'L-1', at: '2026-01-01T00:00:00.000Z' });
list = addLocal(list, buildPayload({ ...base, text: 'Second', pins: [] }).value, { id: 'L-2', at: '2026-01-02T00:00:00.000Z' });
ok(list.length === 2 && list[0].id === 'L-2' && list[1].pins[0].n === 1 && list[1].status === 'open' && list[1].orgId === null, 'addLocal: newest first, numbered pins, open, rows shaped like the server');
const done = setLocalStatus(list, 'L-1', 'done', '2026-01-03T00:00:00.000Z');
ok(done[1].status === 'done' && done[1].updatedAt === '2026-01-03T00:00:00.000Z' && list[1].status === 'open', 'setLocalStatus: a copy, the old list untouched');
ok(setLocalStatus(list, 'L-1', 'fixed') === list, 'setLocalStatus refuses an unknown status');
ok(filterRows(done, 'done').length === 1 && filterRows(done, '').length === 2, 'filterRows by status, empty = all');
let many = []; for (let i = 0; i < 205; i++) many = addLocal(many, p.value, { id: 'L' + i, at: 'x' });
ok(many.length === 200 && many[0].id === 'L204', 'the local inbox keeps the newest 200');

// CSV, the same columns and cell rules as server/feedback.mjs
const csv = toCsv([{ ...done[1], author: '', email: '', text: '=SUM(A1), "x"' }]);
ok(csv === 'id,status,created_at,updated_at,org_id,author,email,screen,url,text,pins\r\n'
  + 'L-1,done,2026-01-01T00:00:00.000Z,2026-01-03T00:00:00.000Z,,,,F12,/#r=12,"\'=SUM(A1), ""x""","#1 [wrong] [data-testid=""f12""] - 43 not 42"\r\n', 'toCsv: formula guard, quoting, pins column');

console.log(failed ? `\n${failed} FAILED` : '\nall feedback capture checks passed');
process.exit(failed ? 1 : 0);
