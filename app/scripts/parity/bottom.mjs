// BOTTOM panel: the selected-activity bar, the tab row and the Predecessors body (the mock's default tab). Data (names, dates, counts) is
// skipped or digit-normalised; the live app has the activity selected that has the same badges as the mock's A9 (one predecessor, successor, assignment).
const folded = [
  ['bottom', '.bottom', '[data-testid=bp-panel]', 'x y w h bg bd'],
  ['grip', '.bottom .bgrip', '[data-testid=bp-grip]', 'x y w h'],
  ['sel', '.bottom .bsel', '[data-testid=bp-sel]', 'x y w h font color bg bd'],
  ['sel-tag', '.bsel .tag', '[data-testid=bp-sel] .ws-bp-tag', 'x y w h font color bg rad text'],
  ['sel-id', '.bsel .aid', '[data-testid=bp-sel] .aid', 'x font color', { t: 'skip' }],
  ['sel-name', '.bsel .nm', '[data-testid=bp-sel] .nm', 'font color', { t: 'skip' }],
  ['sel-kv', '.bsel .kv', '[data-testid=bp-sel] .kv', 'font color', { t: 'skip' }],
  ['sel-kv-b', '.bsel .kv b', '[data-testid=bp-sel] .kv b', 'font color', { list: true, t: 'skip' }],
  ['sel-btn', '.bsel .ibt', '[data-testid=bp-sel] button.ibt', 'w h color bg rad font', { list: true, t: 'digits' }],
  ['tabs', '.bottom .btabs', '.ws-bp-tabs', 'x y w h bg bd'],
  // the first five tabs are data-free; from Problems on the count (5 in the mock, two digits live) widens the badge, so those rows allow 6 px
  ['tab', '.btabs > button.t:nth-of-type(-n+5)', '.ws-bp-tabs > button.t:nth-of-type(-n+5)', 'x y w h font color bg bd text', { list: true, t: 'digits' }],
  ['tab-after', '.btabs > button.t:nth-of-type(n+6)', '.ws-bp-tabs > button.t:nth-of-type(n+6)', 'x y w h font color bg bd text', { list: true, t: 'digits', tol: 6 }],
  ['tab-badge', '.btabs .bdg', '.ws-bp-tabs .bdg', 'w h font color bg rad', { list: true, t: 'skip', tol: 6 }],
  ['body', '.bottom .bbody', '.ws-bp-body', 'x y w h'],
  ['main', '.bbody .bmain', '.ws-bp-main', 'x y w h'],
  ['table-head', '.bmain table.tb thead tr', '[data-testid=bp-preds] thead tr', 'x y h bg bd'],
  ['table-th', '.bmain .tb th', '[data-testid=bp-preds] th', 'y h font color bg bd text', { list: true, t: 'digits' }],
  ['table-row', '.bmain .tb tbody tr', '[data-testid=bp-preds] tbody tr', 'x y h font color bd', { t: 'skip' }],
  ['table-td', '.bmain .tb tbody td', '[data-testid=bp-preds] tbody td', 'y h font color bd', { list: true, t: 'skip' }],
  ['side', '.bbody .bside', '[data-testid=bp-logic]', 'x y w h bg bd'],
  ['side-title', '.bside h4', '[data-testid=bp-logic] h4', 'x y w h font color', { t: 'digits' }],
  ['side-svg', '.bside svg', '[data-testid=bp-logic] svg', 'x y w'],
  ['side-legend', '.bside > div', '[data-testid=bp-logic] .lg', 'x w h font color', { t: 'skip' }],
];
export default { folded };
