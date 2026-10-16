// Help wave E4 / workspace options (Spider help: Workspace options, pages Primary, Additional, Column names; New projects and documents options).
// Column names: the 14 bracket tokens of the column headers ([Remaining] ... [Probability 3 scenarios]) are editable; the header text of every window is rewritten
// in one pass by tr(). Usage: node scripts/test-help-e4-options.mjs   (npm run test:help-e4-options)
import * as CN from '../src/workspace/logic/columnNames.js';
import * as SO from '../src/workspace/logic/wsSpiderOptions.js';
import '../src/i18n/ws/register.js';
import { tr, setTextFilter, setLocale } from '../src/i18n/index.js';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ok   ' : '  FAIL ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));

console.log('column names: the 14 tokens of the help, in 4 frames');
eq(CN.TOKENS.length, 14, 'fourteen tokens');
eq(CN.FRAMES.map(f => CN.TOKENS.filter(t => t.frame === f).length), [3, 5, 3, 3], 'Calculated 3, Initial 5, Project comparison 3, Risk analysis 3');
eq(CN.TOKENS.map(t => t.def).slice(0, 3), ['[Remaining]', '[Actual]', '[Cumulative]'], 'defaults are the help words');

console.log('normalize');
eq(CN.normNames({}), {}, 'nothing set stays empty (no custom name)');
eq(CN.normNames({ remaining: '(left)', actual: '  ', fixed: '[Fixed]', nope: 'x' }), { remaining: '(left)' }, 'blank and default values drop out, unknown keys drop out');
eq(CN.normNames({ remaining: 'x'.repeat(40) }).remaining.length, 24, 'at most 24 characters');
eq(CN.normNames(null), {}, 'null -> {}');

console.log('apply: one pass, English and Indonesian default tokens');
const names = CN.normNames({ remaining: '(left)', actual: '[Remaining]', perHour: '/h', pctPerHour: '%/h' });
eq(CN.applyNames('Volume [Remaining]', names), 'Volume (left)', 'English token replaced');
eq(CN.applyNames('Volume [Sisa]', names), 'Volume (left)', 'Indonesian token replaced');
eq(CN.applyNames('A [Remaining] [Actual]', names), 'A (left) [Remaining]', 'a custom value that looks like a token is not replaced again');
eq(CN.applyNames('Cost [% per hour] and [Per hour]', names), 'Cost %/h and /h', 'the % token and the plain one are separate');
eq(CN.applyNames('No token here', names), 'No token here', 'text without a token is untouched');
const same = 'Volume [Remaining]';
ok(CN.applyNames(same, {}) === same, 'no custom names: the very same string comes back');
eq(CN.reset(), {}, 'All by default clears every name');

console.log('tr() applies the filter');
setLocale('en');
const base = tr('ws.f01.f_volrem');
eq(base, 'Volume [Remaining]', 'default header');
setTextFilter(CN.filterFor(CN.normNames({ remaining: '(left)' })));
eq(tr('ws.f01.f_volrem'), 'Volume (left)', 'header rewritten by tr');
setTextFilter(null);
eq(tr('ws.f01.f_volrem'), base, 'filter removed: header back');

console.log('Spider workspace options (Primary, Additional)');
const d = SO.readAll(() => undefined);
eq(d.autosaveMin, 0.5, 'default autosave every 30 s = 0.5 minute (the Undo and saving default)');
eq(SO.norm('autosaveMin', 99), 10, 'autosave at most every 10 minutes (the saving range is 10 to 600 s)');
eq(SO.norm('autosaveMin', 0.04), 0.2, 'autosave at least every 12 s');
eq(d.recentLen, 8, 'default recent files 8 (the launcher list today)');
eq(SO.norm('recentLen', 500), 50, 'recent list capped at 50');
eq(SO.norm('recentLen', -3), 0, 'recent list floor 0');
eq(SO.norm('undoDepth', 5000), 1000, 'undo depth 0-1000 (help)');
eq(SO.norm('dateOrder', 'x'), 'dmy', 'unknown date order -> Day-Month-Year');
eq(SO.norm('dateDelim', '/'), '/', 'slash delimiter');
eq(SO.norm('dateDelim', '#'), '.', 'unknown delimiter -> point');
eq(SO.norm('timeDelim', ';'), ':', 'unknown time delimiter -> colon');
eq(SO.norm('spreadsheet', 'calc'), 'calc', 'LibreOffice Calc');
eq(SO.norm('spreadsheet', 'x'), 'excel', 'unknown -> Excel');
eq(SO.norm('weekSun', 1), true, 'week from Sunday is a boolean');
eq(SO.weekStart({ weekSun: true }), 0, 'week from Sunday -> weekStart 0');
eq(SO.weekStart({ weekSun: false }), 1, 'default week starts Monday');
eq(SO.norm('apiPort', 80), 1024, 'port floor 1024');
eq(SO.norm('chatPort', ''), 8010, 'chat server default port 8010');
eq(SO.norm('apiPort', ''), 8080, 'API server default port 8080');
eq(SO.groupDigits(1234567.891, 2, true), '1 234 567.89', 'digit groups separated with spaces');
eq(SO.groupDigits(-1234, 0, true), '-1 234', 'negative number');
eq(SO.groupDigits(1234.5, 1, false), '1234.5', 'option off: plain');
eq(SO.dateWithOptions('2021-03-07', { dateOrder: 'dmy', dateDelim: '/', year2: false }), '07/03/2021', 'Day-Month-Year with slash');
eq(SO.dateWithOptions('2021-03-07', { dateOrder: 'mdy', dateDelim: '-', year2: true }), '03-07-21', 'Month-Day-Year, hyphen, two-digit year');
eq(SO.dateWithOptions('2021-03-07', { dateOrder: 'ymd', dateDelim: '.', year2: false }), '2021.03.07', 'Year-Month-Day, point');
eq(SO.timeWithOptions(15, 5, { timeDelim: '.' }), '15.05', 'time with point');
eq(SO.parseTypedDate('7_3_21_15', { dateOrder: 'dmy' }), { iso: '2021-03-07', time: '15:00' }, 'help example: 7_3_21_15 is 03/07/2021 15:00');
eq(SO.parseTypedDate('7 3 21', { dateOrder: 'dmy' }), { iso: '2021-03-07', time: '' }, 'spaces as delimiters');
eq(SO.parseTypedDate('3-7-2021', { dateOrder: 'mdy' }), { iso: '2021-03-07', time: '' }, 'Month-Day-Year order');
eq(SO.parseTypedDate('32.1.21', { dateOrder: 'dmy' }), null, 'day 32 is not a date');
eq(SO.parseTypedDate('hello', { dateOrder: 'dmy' }), null, 'not a date -> null');
eq(SO.recentCap(8, 3), 3, 'recent list shorter than its length keeps all');

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
