// RIGHT panel: the two panes (Details of the selected activity, Agent) and the icon bar. Card contents are data, so cards are compared by box,
// header text and font; the live app has more cards after the mock's four (allowed, listed as INFO).
const folded = [
  // the live panel also holds the icon bar (mock: .panes + .rbar), so its width and background are compared on the panes and the bar instead
  ['panes', '.panes', '[data-testid=insp-panel]', 'x y h'],
  ['pane', '.panes > .pane', '[data-testid=insp-panel] > .ws-insp-pane', 'x y w h bg bd', { list: true }],
  ['grip', '.panes .grip', '[data-testid^=insp-split]', 'x y w h', { list: true }],
  ['head', '.panes .ph', '[data-testid=insp-panel] .ws-pan-hd', 'x y w h font color bg bd', { list: true }],
  ['head-title', '.panes .ph .t', '[data-testid=insp-panel] .ws-pan-hd .ttl', 'x y w h font color', { list: true, t: 'skip' }],
  ['head-icon', '.panes .ph .t svg', '[data-testid=insp-panel] .ws-pan-hd .ttl svg', 'x y w h', { list: true }],
  ['head-id', '.panes .ph .t em', '[data-testid=insp-panel] .ws-pan-hd .ttl em', 'x font color', { t: 'skip' }],
  ['head-btn', '.panes .ph .ibt', '[data-testid=insp-panel] .ws-pan-hd button.ib', 'x y w h color bg rad', { list: true }],
  ['body', '.panes .pb', '[data-testid=insp-panel] .ws-insp-body', 'x y w', { list: true }],
  ['card', '.pb details.g', '[data-testid=insp-panel] details.dk-g', 'x w bd rad bg', { list: true, t: 'skip' }],
  ['card-sum', '.pb details.g > summary', '[data-testid=insp-panel] details.dk-g > summary', 'x w h font color text', { list: true }],
  ['card-body', '.pb details.g > .gb', '[data-testid=insp-panel] details.dk-g > .gb', 'x w', { list: true }],
  ['chat', '.pb .chat', '[data-testid=insp-panel] .dk-chat', 'x y w h font color bg bd'],
  ['composer', '.pane .comp', '[data-testid=agent-composer]', 'x y w h bg bd'],
  ['composer-input', '.comp input', '[data-testid=agent-composer] .mention-editor', 'x y w h font bd rad bg'],
  ['composer-send', '.comp button.btn', '[data-testid=agent-send]', 'x y w h font color bg rad'],
  ['bar', '.rbar', '[data-testid=insp-panel] .ws-insp-icons', 'x y w h bg bd'],
  ['bar-btn', '.rbar > button', '.ws-insp-icons > button.ib', 'x y w h color bg rad', { list: true }],
  ['bar-icon', '.rbar > button svg', '.ws-insp-icons > button.ib svg', 'x y w h', { list: true }],
  ['bar-sep', '.rbar .hr', '.ws-insp-icons .hr', 'x y w h bg'],
];
export default { folded };
