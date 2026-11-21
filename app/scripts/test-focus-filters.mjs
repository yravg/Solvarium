import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bus } from '../src/workspace/logic/viewBus.js';
import {
  recordFilter,
  undoFilter,
  redoFilter,
  clearAllFilters,
  getFilterHistoryStatus,
} from '../src/workspace/logic/filterHistory.js';

let appState = {
  gantt: { focus: null },
};
const fakeApp = {
  get state() { return appState; },
  setState(fn) {
    appState = typeof fn === 'function' ? fn(appState) : { ...appState, ...fn };
  },
};

bus.set('filter', null);
bus.set('filterDef', null);
appState.gantt.focus = null;

recordFilter(fakeApp);
let status = getFilterHistoryStatus(fakeApp);
assert.equal(status.canUndo, false, 'initially canUndo is false');
assert.equal(status.canRedo, false, 'initially canRedo is false');
assert.equal(status.canClear, false, 'initially canClear is false');

const filter1 = { ids: ['A1', 'A2'], label: 'Filter 1' };
bus.set('filter', filter1);
recordFilter(fakeApp);

status = getFilterHistoryStatus(fakeApp);
assert.equal(status.canUndo, true, 'canUndo is true after filter applied');
assert.equal(status.canRedo, false, 'canRedo is false after filter applied');
assert.equal(status.canClear, true, 'canClear is true after filter applied');

const filter2 = { ids: ['A1'], label: 'Filter 2' };
bus.set('filter', filter2);
recordFilter(fakeApp);

undoFilter(fakeApp);
assert.equal(bus.get('filter').label, 'Filter 1', 'undo restores Filter 1');
status = getFilterHistoryStatus(fakeApp);
assert.equal(status.canUndo, true, 'canUndo is true');
assert.equal(status.canRedo, true, 'canRedo is true after undo');

redoFilter(fakeApp);
assert.equal(bus.get('filter').label, 'Filter 2', 'redo restores Filter 2');

clearAllFilters(fakeApp);
assert.equal(bus.get('filter'), null, 'filter cleared');
status = getFilterHistoryStatus(fakeApp);
assert.equal(status.canUndo, true, 'undo available after clear');
assert.equal(status.canClear, false, 'canClear false when cleared');

undoFilter(fakeApp);
assert.equal(bus.get('filter').label, 'Filter 2', 'undo restores Filter 2 after clear');

const here = dirname(fileURLToPath(import.meta.url));
const read = (f) => readFileSync(join(here, '../src', f), 'utf8');

const tab = read('views/GanttTab.jsx');
assert.ok(tab.includes('!inFocus && toolSlot ? createPortal(tool, toolSlot) : tool'), 'toolbar stays inline in body during focus mode');
assert.ok(tab.includes('!inFocus && app.wsFeature && app.wsFeature(\'F108\')'), 'formulas button hidden during focus mode');
assert.ok(tab.includes('{!inFocus ? <span className="lbl">{mc.label}</span> : null}'), 'mode buttons show icon only during focus mode');

const css = read('views/GanttTab.css');
assert.ok(css.includes('&.ws-focus .gt-toolbar.tool'), 'GanttTab.css styles toolbar in ws-focus');
assert.ok(css.includes('&.ws-focus [data-testid="gantt-modes"] .lbl'), 'GanttTab.css hides mode labels in ws-focus');

const menu = read('workspace/components/FilterSortMenu.jsx');
assert.ok(menu.includes('data-testid="fs-f-clear"'), 'FilterSortMenu has clear filter icon button');
assert.ok(menu.includes('data-testid="fs-f-undo"'), 'FilterSortMenu has undo filter icon button');
assert.ok(menu.includes('data-testid="fs-f-redo"'), 'FilterSortMenu has redo filter icon button');

const gv = read('state/ganttView.js');
assert.ok(gv.includes('Math.max(Math.ceil(win * ppd) + 170, Math.max(0, st.gtViewW || 0))'), 'chartW fills gtViewW when project timeline is narrower than viewport');
assert.ok(gv.includes('const tierWin = ppd > 0 ? Math.max(win, Math.ceil(chartW / ppd)) : win;'), 'tierWin extends timescale headers to cover full chartW');
assert.ok(gv.includes('buildTiers({ day0, win: tierWin, ppd'), 'buildTiers uses tierWin');

console.log('✓ All focus and filter tests passed');
