// Docs-SVG part: Workspace screens F51-F75. Pure data + picture functions; colours come only from the host classes.
export const AREA = { id: 'ws-f51-f75', title: 'Workspace screens F51 to F75', blurb: 'The second half of the Spider feature canvas as workspace windows: crews and teams, signals, the Why? trace, the control cycle, diagrams, themes, resource periods, cost and material screens, risk screens, publish and measurement, scripts, time-location charts, finance, users and portfolio. Each window reads the open project and its schedule and writes back through one undoable commit.' };

// ---- picture helpers (host classes only: .box .hot .solid .off .warn .dot .ln .acc .ring .scan, text .m .l .b .a .w .s .mono)
const E = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
const R = (x, y, w, h, c = 'box', rx = 8) => `<rect class="${c}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"/>`;
const T = (x, y, s, c = '') => `<text x="${x}" y="${y}" class="${c}">${E(s)}</text>`;
const L = (x1, y1, x2, y2, c = 'ln') => `<line class="${c}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
const an = (A, s) => (A ? s : '');
const SV = (label, H, inner) => `<svg class="viz" viewBox="0 0 640 ${H}" role="img" aria-label="${E(label)}">${inner}</svg>`;
// evenly spaced keyTimes that start at 0 and end at 1
const kt = (n) => Array.from({ length: n }, (_, i) => +(i / (n - 1)).toFixed(4)).join(';');
const ani = (A, attr, vals, dur = 4, extra = '') => an(A, `<animate attributeName="${attr}" values="${vals.join(';')}" keyTimes="${kt(vals.length)}" dur="${dur}s" ${extra} repeatCount="indefinite"/>`);
const mot = (A, path, dur = 3, begin = 0) => an(A, `<circle class="dot" r="4"><animateMotion dur="${dur}s" begin="${begin}s" repeatCount="indefinite" path="${path}"/></circle>`);

// input -> change -> result
const flow = (label, a, b, c, note) => (A) => SV(label, 140,
  R(14, 30, 180, 62, 'box') + T(104, 56, cut(a[0], 24), 'b') + T(104, 74, cut(a[1], 26), 'm')
  + L(198, 61, 234, 61) + R(238, 24, 164, 74, 'hot') + T(320, 54, cut(b[0], 22), 'b') + T(320, 72, cut(b[1], 24), 'm')
  + L(406, 61, 442, 61) + R(446, 30, 180, 62, 'solid') + T(536, 56, cut(c[0], 24), 'w') + T(536, 74, cut(c[1], 26), 'w s')
  + T(320, 124, cut(note, 80), 'm') + mot(A, 'M198,61 L442,61', 3));

// mini Gantt; rows = [name, x, w, class]; row `mv` slides by dx (static shows the result position)
const gantt = (label, rows, mv, dx, note) => (A) => {
  let s = '';
  rows.forEach(([n, x, w, c], i) => {
    const y = 20 + i * 28, moving = i === mv, rx = moving ? x + dx : x;
    s += T(36, y + 15, cut(n, 8), 'm') + R(80, y, 520, 22, 'box', 4);
    s += `<rect class="${c}" x="${rx}" y="${y + 3}" width="${w}" height="16" rx="4">${moving ? ani(A, 'x', [x, rx, rx, x], 5) : ''}</rect>`;
  });
  return SV(label, Math.max(120, 30 + rows.length * 28 + 24), s + T(320, Math.max(120, 30 + rows.length * 28 + 24) - 10, cut(note, 80), 'm'));
};

// mini table; cols = names, rows = arrays; hot = highlighted row (the highlight walks the rows when animated)
const table = (label, cols, rows, hot, note) => (A) => {
  const cw = Math.floor(560 / cols.length), x0 = 40;
  let s = '';
  cols.forEach((c, j) => { s += T(x0 + j * cw + cw / 2, 28, cut(c, 14), 'b'); });
  s += L(x0, 36, x0 + cw * cols.length, 36);
  const ys = rows.map((_, i) => 42 + i * 26);
  s += `<rect class="hot" x="${x0}" y="${ys[hot]}" width="${cw * cols.length}" height="24" rx="6">${ani(A, 'y', [...ys, ys[hot]], 6, 'calcMode="discrete"')}</rect>`;
  rows.forEach((r, i) => r.forEach((v, j) => { s += T(x0 + j * cw + cw / 2, ys[i] + 16, cut(String(v), 14), i === hot ? 'b' : 'm'); }));
  return SV(label, 60 + rows.length * 26 + 28, s + T(320, 60 + rows.length * 26 + 18, cut(note, 80), 'm'));
};

// bars that grow from the baseline: items = [name, 0..1, class]
const bars = (label, items, note) => (A) => {
  const n = items.length, gw = Math.floor(560 / n), base = 108;
  let s = L(40, base, 600, base);
  items.forEach(([nm, v, c], i) => {
    const h = Math.round(70 * v), x = 40 + i * gw + gw / 2 - 18;
    s += `<rect class="${c}" x="${x}" y="${base - h}" width="36" height="${h}" rx="4">${ani(A, 'height', [4, h, h, 4], 5)}${ani(A, 'y', [base - 4, base - h, base - h, base - 4], 5)}</rect>` + T(x + 18, base + 16, cut(nm, 12), 'm');
  });
  return SV(label, 150, s + T(320, 20, cut(note, 80), 'm'));
};

// a curve with a marker; pts = [[x,y]...] inside 40..600 x 30..100
const curve = (label, pts, mark, note) => (A) => {
  const d = 'M' + pts.map((p) => p.join(',')).join(' L');
  return SV(label, 140, L(40, 104, 600, 104) + L(40, 30, 40, 104)
    + `<path class="acc" fill="none" d="${d}"/>` + `<circle class="solid" cx="${mark[0]}" cy="${mark[1]}" r="6"/>` + T(mark[0], mark[1] - 12, cut(mark[2], 18), 'b')
    + T(320, 128, cut(note, 80), 'm') + mot(A, d, 5));
};

// a tab strip; the highlighted tab walks along when animated
const tabs = (label, names, note) => (A) => {
  const n = names.length, w = Math.floor(580 / n), xs = names.map((_, i) => 30 + i * w);
  let s = '';
  names.forEach((nm, i) => { s += R(xs[i], 22, w - 6, 32, 'box', 8) + T(xs[i] + (w - 6) / 2, 43, cut(nm, Math.floor(w / 8)), 'm'); });
  s += `<rect class="hot" x="${xs[0]}" y="22" width="${w - 6}" height="32" rx="8">${ani(A, 'x', [...xs, xs[0]], n * 1.4, 'calcMode="discrete"')}</rect>`;
  s += R(30, 66, 580, 44, 'box') + T(320, 92, cut(note, 76), 'm');
  return SV(label, 124, s);
};

// a root with children; kid 0 is the highlighted one
const tree = (label, root, kids, note) => (A) => {
  const n = kids.length, w = Math.floor(580 / n);
  let s = R(240, 12, 160, 30, 'hot') + T(320, 32, cut(root, 20), 'b');
  kids.forEach((k, i) => {
    const cx = 30 + i * w + (w - 8) / 2;
    s += L(320, 42, cx, 70) + `<rect class="${i === 0 ? 'solid' : 'box'}" x="${cx - (w - 8) / 2}" y="70" width="${w - 8}" height="32" rx="8">${i === 0 ? ani(A, 'opacity', [1, 0.45, 1], 3) : ''}</rect>` + T(cx, 91, cut(k, Math.floor(w / 8)), i === 0 ? 'w' : 'm');
  });
  return SV(label, 130, s + T(320, 122, cut(note, 80), 'm'));
};

// ---- the features
const W = 'app/src/workspace/windows/', G = 'app/src/workspace/logic/', S = 'app/scripts/';

const P1 = [
  { id: 'ws-f51-f75-f51-screen', name: 'F51 Crews, skills and teams (window)', kind: 'screen',
    summary: 'One window for multi-resources (crews), skill pools, teams and the assignment hierarchy.',
    detail: 'F51 groups the ways one activity can ask for several resources. Four tabs: Crews, Skills, Teams and Hierarchy, with live counts of crews, pools, participants and team activities in the title bar. A pill says whether the project has a Spider source (the crew is written into the Spider tables) or only the day grid. Every writer in logic/crews.js is pure and returns a new project or an error, and the window saves it through one undoable commit. Minimum role is planner. Tests: test-ws-c05.mjs and test-ws-c05-ui.mjs.',
    source: W + 'F51Window.jsx, ' + G + 'crews.js, ' + G + 'resModel.js, ' + S + 'test-ws-c05.mjs',
    pic: tabs('F51 tabs: crews, skills, teams, hierarchy', ['Crews', 'Skills', 'Teams', 'Hierarchy'], 'counts + Spider source pill, one undoable commit') },
  { id: 'ws-f51-f75-f51-crews', name: 'Crews (multi-resources)', kind: 'engine',
    summary: 'A crew bundles members x quantity x load and expands to resource demand when assigned.',
    detail: 'A crew (a multi-resource) lists member resources with a quantity and a load. When the crew is assigned to an activity it expands to the demand of its members: crewDemand in logic/crews.js turns the crew into per-resource units. On a Spider project the crew lives in the resourcesMults table (ContentCodes of the form "units code R|P load") and its use in assignsResourcesMults, so the Spider levelling reads exactly what the window shows. Add, edit and remove are addCrew, setCrew and removeCrew. Before an edit is applied the change list names every activity the crew touches.',
    source: G + 'crews.js (readCrews, crewDemand, addCrew, setCrew, removeCrew), ' + W + 'F51Window.jsx',
    pic: flow('Crew expands to member demand', ['Crew PAVE', '1 foreman + 3 labour'], ['Assign to activity', 'expand members'], ['Demand per resource', 'foreman 1, labour 3'], 'members x quantity x load = demand on the activity') },
  { id: 'ws-f51-f75-f51-skills', name: 'Skill pools (By Quantity / By Productivity)', kind: 'engine',
    summary: 'A pool lists members by priority and resolves to the first member that fits.',
    detail: 'A skill pool is an ordered list of resources that can do the same work. The order is the member priority: the Spider levelling takes the first member in that order that fits (resourcesSkills, ContentCodes "R code load"). The pool can be By Quantity or By Productivity. The plan records which member the pool picked, and the usage counts and the over-capacity figures include that member. The pool is edited in the Skills tab and each change shows its effect before it is applied.',
    source: G + 'crews.js (readSkills), ' + G + 'plan.js (assigned), ' + W + 'F51Window.jsx',
    pic: table('Skill pool resolves to first member that fits', ['Priority', 'Member', 'Free', 'Picked'], [[1, 'Crane A', 'no', ''], [2, 'Crane B', 'yes', 'picked'], [3, 'Crane C', 'yes', '']], 1, 'order = priority; first member that fits wins') },
  { id: 'ws-f51-f75-f51-teams', name: 'Teams on one activity', kind: 'engine',
    summary: 'Independent assignment sets of one activity with a start lag, a share rule and a priority.',
    detail: 'A team is an independent set of assignments of one activity. Each team has its own start lag, a share rule (how the activity is shared between teams) and a priority, so two teams can work the same activity at different times. The Teams tab lists the team activities and the participants counted in the title bar. "Update participants" can leave activities that already started on the old crew, so history is not rewritten. A team is the top level of the assignment hierarchy.',
    source: W + 'F51Window.jsx, ' + G + 'crews.js, ' + S + 'test-ws-c05.mjs',
    pic: gantt('Two teams on one activity with a start lag', [['Team 1', 100, 220, 'solid'], ['Team 2', 190, 220, 'hot']], 1, 40, 'team 2 starts after its own lag') },
  { id: 'ws-f51-f75-f51-hierarchy', name: 'Change list, hierarchy and where-used', kind: 'ui',
    summary: 'Preview every activity a crew edit touches, see team > crew > skill > resource, and find where an item is used.',
    detail: 'Before a crew edit is applied, crewChangeList shows each affected activity, so nothing changes silently. "Update participants" can keep started activities on the old crew. The Hierarchy tab draws the assignment hierarchy team > multi-resource > skill > resource, and whereUsed lists the activities that use a given crew, pool or resource. Together they answer "what breaks if I change this?" before the commit.',
    source: G + 'crews.js (crewChangeList, whereUsed), ' + W + 'F51Window.jsx',
    pic: tree('Assignment hierarchy', 'Team', ['Crew', 'Skill pool', 'Resource'], 'team > multi-resource > skill > resource') },

  { id: 'ws-f51-f75-f52-screen', name: 'F52 Signals and indicators (window)', kind: 'screen',
    summary: 'One signal definition colours table cells, Gantt bars, markers and dashboard tiles.',
    detail: 'F52 holds five tabs: Signals, Markers, Types, Indicator tiles and View > Other. A signal is a list of value intervals with a colour and an icon; the same signal serves table cells, Gantt bars, bands and the six Dashboard tiles. Everything is saved on the project (ext.F52), so it travels with every saved version. A signal can be made from a colour rule of Gantt Layouts and then colours the bars with the same colours. Logic is pure in logic/signals.js and logic/indicators.js. Tests: test-ws-c03.mjs.',
    source: W + 'F52Window.jsx, ' + G + 'signals.js, ' + G + 'indicators.js, ' + S + 'test-ws-c03.mjs',
    pic: tabs('F52 tabs', ['Signals', 'Markers', 'Types', 'Tiles', 'View>Other'], 'one definition, saved in ext.F52') },
  { id: 'ws-f51-f75-f52-signals', name: 'Signals: value intervals with colour and icon', kind: 'engine',
    summary: 'A value falls into an interval; the interval gives the colour, icon and label.',
    detail: 'validateSignal checks the intervals; signalFor(signal, value) returns the interval a value falls in with its code, colour, icon and label. The lower bound is included, the upper bound excluded, and an empty bound is open, so intervals tile the number line without overlap. signalFromRule converts a Gantt colour rule (range bands) into a signal with the same colour. DEFAULT_SIGNALS supplies a starting set and describeSignal prints the rule as text. A signal used on the Gantt is listed with the hint "on the Gantt of this project".',
    source: G + 'signals.js (signalFor, validateSignal, signalFromRule, DEFAULT_SIGNALS)',
    pic: bars('Value intervals coloured by a signal', [['< 0', 0.35, 'warn'], ['0 to 5', 0.6, 'hot'], ['>= 5', 0.9, 'solid']], 'from is included, to is excluded') },
  { id: 'ws-f51-f75-f52-markers', name: 'Markers on activities', kind: 'ui',
    summary: 'Draws the signal glyph for each value; unsupported icons fall back to a colour dot.',
    detail: 'markerOf(signal, value) returns the code, colour and glyph to draw for an activity value; when the chosen icon is not supported it returns a colour dot flagged as fallback. markersSvg draws the markers; the Markers tab lists the first activities that hit each signal code. The same marker appears in table cells and on Gantt bars, so a value reads the same everywhere.',
    source: G + 'signals.js (markerOf, markersSvg, ICONS), ' + W + 'F52Window.jsx',
    pic: table('Markers beside activity values', ['Activity', 'Value', 'Marker'], [['A', '12', 'green dot'], ['B', '-3', 'red dot'], ['C', '4', 'amber dot']], 1, 'signal code -> colour + glyph') },
  { id: 'ws-f51-f75-f52-types', name: 'Activity type styles', kind: 'ui',
    summary: 'Gives the six activity types a colour and a line form.',
    detail: 'The Types tab styles the six DPH activity types: Duration, Productivity, Hammock, Milestone, Switch and Trigger. Each type gets a colour and one of the line forms. Duration keeps the normal bar colour and Hammock the hammock colour until a style is set here. The 2D colours and brackets are separate. typesOf, DPH_TYPES and LINE_FORMS in logic/signals.js carry the data.',
    source: G + 'signals.js (typesOf, DPH_TYPES, LINE_FORMS), ' + W + 'F52Window.jsx',
    pic: gantt('Type styles on bars', [['Duration', 100, 160, 'solid'], ['Hammock', 150, 200, 'hot'], ['Milestone', 360, 14, 'warn']], 1, 0, 'colour + line form per type') },
  { id: 'ws-f51-f75-f52-tiles', name: 'Indicator tiles (finish, cost, SPI, CPI, probability, buffer)', kind: 'ui',
    summary: 'Six Dashboard tiles coloured by signals; a tile without its input says why.',
    detail: 'indicatorTiles builds finish date, cost, SPI, CPI, success probability and buffer consumption from the schedule the app has. Each tile returns value, sub text, a signal and a state. A tile whose input does not exist shows the reason ("cost not set up", "no actual cost entered", "run a Monte Carlo") instead of a made-up zero. SPI and CPI need costs or work content and a data date after the start; probability needs a stored Monte Carlo run. The tab shows the same six tiles as the Dashboard.',
    source: G + 'indicators.js (indicatorTiles, earnedFraction, plannedFraction), ' + W + 'F52Window.jsx',
    pic: bars('Six indicator tiles', [['Finish', 0.5, 'hot'], ['Cost', 0.7, 'solid'], ['SPI', 0.9, 'solid'], ['CPI', 0.4, 'warn'], ['P(ok)', 0.6, 'hot'], ['Buffer', 0.3, 'off']], 'no input -> the tile says why') },
  { id: 'ws-f51-f75-f52-other', name: 'View > Other list', kind: 'ui',
    summary: 'Lists what each View > Other entry opens; unbuilt entries show their story.',
    detail: 'VIEW_OTHER lists the entries of Spider\'s View > Other menu. An entry that exists opens its screen; an entry that is not built shows the story code that will build it, so the gap is visible rather than hidden. It is a text list, so there is no picture (text only).',
    source: G + 'signals.js (VIEW_OTHER), ' + W + 'F52Window.jsx', pic: null },

  { id: 'ws-f51-f75-f53-screen', name: 'F53 Why? trace (window)', kind: 'screen',
    summary: 'Explains a start, finish or cost from the schedule on screen.',
    detail: 'F53 explains one date or cost of one activity: the driving link, the controlling constraint, the calendar and the resource reason. Tabs: Why?, Reason of delay and Detailed schedule. It is the same panel the Gantt opens beside the chart when a date cell is clicked, and its Gantt setting is saved with the layout. Nothing is recalculated: explainWhy reads the same CPM the Validation tab scores, and a levelled plan (AIRL or Spider RSC) is read as the engine placed it. Tests: test-ws-c03.mjs.',
    source: W + 'F53Window.jsx, ' + G + 'whyTrace.js, ' + S + 'test-ws-c03.mjs',
    pic: tabs('F53 tabs', ['Why?', 'Reason of delay', 'Detailed schedule'], 'read from the schedule on screen') },
  { id: 'ws-f51-f75-f53-why', name: 'Why? driving chain for a date', kind: 'engine',
    summary: 'Names the link, constraint, calendar or resource that sets one activity date.',
    detail: 'explainWhy({ project, cpm, plan, id, field }) returns the activity, the field (start, finish or cost), the day, the early date, whether the activity was placed later than its precedence date and the reason, with the driving links. It is pure: it edits nothing, builds no second CPM and does not call the scheduler. Click a date cell on the Gantt and the explanation opens beside the chart. If a resource held the activity back the reason says so.',
    source: G + 'whyTrace.js (explainWhy, impliedStart), ' + W + 'F53Window.jsx',
    pic: gantt('Driving chain behind a start date', [['Excav', 100, 120, 'solid'], ['Pour', 230, 100, 'hot'], ['Cure', 340, 120, 'box']], 1, 0, 'Cure starts here because Pour finishes here (FS)') },
  { id: 'ws-f51-f75-f53-reasons', name: 'Reason of delay per activity', kind: 'ui',
    summary: 'A table that fills the reason of delay of every activity: resource, link, constraint or none.',
    detail: 'delayReasons classifies each activity by what keeps it from starting at the project start. The header counts them as resource, link, constraint and none. A resource reason means the levelling placed the activity later than its precedence date. A note on the screen explains each word.',
    source: G + 'whyTrace.js (delayReasons, reasonText), ' + W + 'F53Window.jsx',
    pic: table('Reason of delay per activity', ['Activity', 'Reason'], [['Excavate', 'none'], ['Pour', 'link'], ['Install', 'resource']], 2, 'resource | link | constraint | none') },
  { id: 'ws-f51-f75-f53-detail', name: 'Detailed schedule (working intervals)', kind: 'ui',
    summary: 'Shows each activity as runs of working days with calendar gaps between them.',
    detail: 'workingIntervals returns one interval per run of working days, so gaps are calendar breaks (shaded weekends). The screen notes when the plan has no interruptions. The resource histogram reads the same working intervals. occupiedDays gives the set of days an activity uses.',
    source: G + 'whyTrace.js (workingIntervals, occupiedDays), ' + W + 'F53Window.jsx',
    pic: gantt('Working intervals with a weekend gap', [['Activity', 100, 120, 'solid']], 0, 0, 'two runs of working days, one calendar gap') },

  { id: 'ws-f51-f75-f54-screen', name: 'F54 Control cycle and change control (window)', kind: 'screen',
    summary: 'The monthly control loop in one window: cycle, corrective action, change request, truncate, close.',
    detail: 'Five tabs: Cycle, Corrective action, Change request, Truncate and Close. The Cycle tab shows the control log with one row per revision (measured month-end, baseline, status Confirmed / Probable / Unknown, period metrics, finish versus baseline) and checkpoints, plus a workbook. The rules are in logic/control.js; the control log and period metrics are the Monthly screen\'s. Cost at completion comes from the F46 earned-value forecast. Accept actions go through the approval check of the organisation kept by F74. Tests: test-ws-c08.mjs.',
    source: W + 'F54Window.jsx, ' + G + 'control.js, ' + G + 'approve.js, ' + S + 'test-ws-c08.mjs',
    pic: tabs('F54 tabs', ['Cycle', 'Action', 'Change', 'Truncate', 'Close'], 'one control loop, five steps') },
  { id: 'ws-f51-f75-f54-cycle', name: 'Control cycle log and checkpoints', kind: 'engine',
    summary: 'One row per revision with status, period metrics and finish against baseline.',
    detail: 'cycleRows(revs) builds the control log from the forensic revisions: measured month-end, baseline, status (Confirmed, Probable or Unknown), the period metrics and the finish compared with the baseline. checkpoints marks the points a month closes at. The numbers are the existing ones of the Monthly screen; this window adds no second calculation.',
    source: G + 'control.js (cycleRows, checkpoints), ' + W + 'F54Window.jsx',
    pic: table('Control log per month', ['Month', 'Status', 'Finish vs BL'], [['Jan', 'Confirmed', '+0'], ['Feb', 'Probable', '+3 d'], ['Mar', 'Unknown', '+8 d']], 1, 'one row per revision') },
  { id: 'ws-f51-f75-f54-action', name: 'Corrective action with Accept / Reject', kind: 'ui',
    summary: 'Rework items are previewed with their cost and effect before they are accepted.',
    detail: 'addItems adds corrective items, itemCost prices an item and actionPreview shows the schedule effect. The result is a proposal: nothing touches the plan until Accept, and Reject drops it. Where an approval is required the approvalError check names the missing right.',
    source: G + 'control.js (addItems, itemCost, actionPreview), ' + G + 'approve.js',
    pic: flow('Corrective action preview', ['Rework item', 'cost + duration'], ['Preview', 'finish before / after'], ['Accept or Reject', 'one undo step'], 'nothing changes until Accept') },
  { id: 'ws-f51-f75-f54-change', name: 'Change request and new baseline BL2', kind: 'engine',
    summary: 'Accepting a change request creates baseline BL2; link treatments are explicit.',
    detail: 'crImpact computes the impact of a change request and LINK_TREATMENTS lists how links are treated. On Accept a new baseline (BL2) is created. The Accept is checked against the organisation\'s approval rules (COL-002) that F74 keeps on the project.',
    source: G + 'control.js (crImpact, LINK_TREATMENTS), ' + G + 'approve.js (approvalError), ' + W + 'F54Window.jsx',
    pic: flow('Change request makes BL2', ['Change request', 'impact on finish and cost'], ['Accept', 'approval check'], ['Baseline BL2', 'new baseline'], 'a new baseline on Accept') },
  { id: 'ws-f51-f75-f54-truncate', name: 'Truncate (snapshot project) and Close', kind: 'engine',
    summary: 'Truncate keeps a snapshot project; Close ends the period.',
    detail: 'truncate(project, ...) produces a snapshot project cut at the data date so the history is kept as its own project. The Close tab finishes the cycle. The rules are pure functions over day-grid projects in logic/control.js; the window offers the result for review.',
    source: G + 'control.js (truncate), ' + W + 'F54Window.jsx',
    pic: gantt('Truncate at the data date', [['Done', 100, 200, 'solid'], ['Open', 300, 150, 'off']], 1, 0, 'snapshot keeps the left part as a project') },

  { id: 'ws-f51-f75-f55-screen', name: 'F55 Diagrams hub (window)', kind: 'screen',
    summary: 'The View > Diagrams list plus network, neighbourhood, WBS and OBS diagrams.',
    detail: 'The window lists what each View > Diagrams entry opens; an entry that needs a model Solvarium does not have is listed but disabled. Diagrams are scenes (boxes, paths, texts) built in logic/diagrams.js from the project and its CPM; the window draws the scene as SVG and Export SVG writes the same scene, so what you see is what you export. The selected activity stays selected, with its driving chain traced, when you switch between network, WBS, OBS and the predecessor diagram. Tests: test-ws-c03.mjs.',
    source: W + 'F55Window.jsx, ' + G + 'diagrams.js, ' + S + 'test-ws-c03.mjs',
    pic: tabs('F55 diagrams', ['Network', 'Neighbours', 'WBS', 'OBS'], 'scene -> SVG on screen -> same scene exported') },
  { id: 'ws-f51-f75-f55-network', name: 'Activity network with drag-to-link', kind: 'ui',
    summary: 'Layered activity-on-node layout; dragging between boxes proposes a link.',
    detail: 'layeredLayout ranks activities by their longest predecessor chain, and aoaLayout draws activity-on-arrow with event circles and dashed dummy arrows. Drag from one box to another to propose a link; hold Shift for SS, Ctrl for FF, Alt for SF. proposeLink only builds an edited copy for an Accept / Reject card showing before and after, and Accept goes through api.commit as one undo step. The driving chain of the selected activity can be marked.',
    source: G + 'diagrams.js (layeredLayout, aoaLayout, proposeLink), ' + G + 'ganttEdit.js (linkTypeFor), ' + W + 'F55Window.jsx',
    pic: flow('Drag a link, review, accept', ['Drag A to B', 'Shift SS, Ctrl FF, Alt SF'], ['Proposal card', 'before / after'], ['Link added', 'api.commit, one undo'], 'a dragged link is a proposal') },
  { id: 'ws-f51-f75-f55-neighbours', name: 'Predecessor / successor diagram', kind: 'ui',
    summary: 'The neighbourhood of one activity as a small diagram.',
    detail: 'neighbourhood builds the predecessors and successors of the selected activity as a scene, so a dense network can be read one activity at a time. It uses the same selection as the other diagrams, and exports to SVG like them.',
    source: G + 'diagrams.js (neighbourhood), ' + W + 'F55Window.jsx',
    pic: tree('Neighbourhood of an activity', 'Selected', ['Pred 1', 'Pred 2', 'Succ 1'], 'predecessors and successors of one activity') },
  { id: 'ws-f51-f75-f55-orgcharts', name: 'WBS and OBS org charts with roll-ups', kind: 'ui',
    summary: 'Tree charts of phases and of the responsible organisation, with roll-ups.',
    detail: 'wbsTree rolls up each phase: dates, duration in working days, cost from resources and critical activities. obsTree builds the organisation breakdown; a node rolls up the resources of its branch. The OBS is saved on the project (name, responsible person, parent and resources of each node) and defaultObs supplies a start. Both export to SVG.',
    source: G + 'diagrams.js (wbsTree, obsTree, defaultObs), ' + W + 'F55Window.jsx',
    pic: tree('WBS / OBS with roll-ups', 'Project', ['Phase 1', 'Phase 2', 'Phase 3'], 'roll-up: dates, working days, cost, critical count') },

  { id: 'ws-f51-f75-f56-screen', name: 'F56 Themes, accessibility and contrast (window)', kind: 'screen',
    summary: 'Theme choice, critical-bar style, contrast table, reduced motion, keyboard map and an automated check.',
    detail: 'F56 holds the per-user display settings: theme (light, dark or follow system) with a Gantt preview in each, the scale preview, the critical-bar style (colour, hatched or outline), the contrast table, reduced motion (MOT-001..004), the keyboard map with an accessible-name sample, and the automated check card. These are display settings kept in the user\'s preferences (api.prefs F56 and F39\'s motion pref); no schedule data changes. Rules live in logic/a11y.js and logic/a11yAudit.js. Tests: test-ws-c12.mjs.',
    source: W + 'F56Window.jsx, ' + G + 'a11y.js, ' + G + 'a11yAudit.js, ' + G + 'appearance.js, ' + S + 'test-ws-c12.mjs',
    pic: tabs('F56 sections', ['Theme', 'Contrast', 'Motion', 'Keys', 'Check'], 'display settings only, schedule untouched') },
  { id: 'ws-f51-f75-f56-theme', name: 'Theme: light, dark, follow system', kind: 'ui',
    summary: 'Three themes; dark is a root filter with the dark chrome counter-filtered.',
    detail: 'THEMES and normTheme accept light, dark or system. themeCss builds the CSS of the dark theme as a root filter, and the dark chrome is counter-filtered so it keeps its look; darkFilter(hex) gives the colour a light colour becomes. appearance.js applies it in one style element, loaded lazily only when an appearance pref exists. The critical-bar style is read by the Gantt itself.',
    source: G + 'a11y.js (THEMES, themeCss, darkFilter), ' + G + 'appearance.js, ' + W + 'F56Window.jsx',
    pic: flow('Theme switch', ['Theme: system', 'or light / dark'], ['themeCss', 'root filter'], ['Whole app restyled', 'Gantt preview shows it'], 'a per-user display setting') },
  { id: 'ws-f51-f75-f56-contrast', name: 'Contrast table', kind: 'engine',
    summary: 'WCAG ratios per theme and per schedule colour: text 4.5:1, graphics 3:1.',
    detail: 'ratio(a, b) and lum(hex) implement the WCAG 2.x contrast ratio and relative luminance. The table checks page tokens and the effective schedule colours in each theme against 4.5:1 for text and 3:1 for graphics. A raised-contrast option exists as tokens in appearance.js. The numbers in the picture are illustrative.',
    source: G + 'a11y.js (ratio, lum, tokenColors, schedColors), ' + W + 'F56Window.jsx',
    pic: table('Contrast ratio per colour', ['Colour', 'Theme', 'Ratio'], [['Text', 'light', '7.1'], ['Critical bar', 'dark', '3.4'], ['Grid line', 'dark', '2.1']], 2, 'text needs 4.5:1, graphics 3:1') },
  { id: 'ws-f51-f75-f56-audit', name: 'Reduced motion, keyboard map and automated check', kind: 'ui',
    summary: 'Motion rules, the keyboard map and an in-browser audit of serious accessibility rules.',
    detail: 'Reduced motion follows MOT-001..004 and animateRows turns row animation off above 2000 affected rows or when the user prefers reduced motion. The keyboard map lists the shortcuts and an accessible-name sample. auditDom(root) checks the elements on screen against button-name, link-name, input-name, image-alt, role-img-alt, html-has-lang and aria-hidden-focus, and reports checked and serious counts for the four screens in AUDIT_TABS (projects, gantt, data, reports). It is not a full audit. Picture numbers are illustrative.',
    source: G + 'a11yAudit.js (auditDom, AUDIT_TABS), ' + G + 'motion.js (animateRows), ' + W + 'F56Window.jsx',
    pic: table('Automated check card', ['Screen', 'Checked', 'Serious'], [['projects', 120, 0], ['gantt', 340, 0], ['data', 210, 1]], 2, 'serious rules that need no colour maths') },
];

const P2 = [
  { id: 'ws-f51-f75-f57-screen', name: 'F57 Resource periods (window)', kind: 'screen',
    summary: 'Availability, seasonal productivity, overtime and production events for each resource.',
    detail: 'Four tabs: Availability, Productivity, Overtime and Production. The data lives in project.ext.F57 and is saved with every version. The histogram\'s available line follows the periods and events. What reaches an engine is stated on screen: zero-quantity periods become Spider calendar exceptions, seasonal productivity writes stretched durations (with Undo), and the overtime tiers scale assignment cost; the rest is displayed and reported (F14) and says so. Logic: logic/periods.js and logic/overtime.js. Tests: test-ws-c05.mjs.',
    source: W + 'F57Window.jsx, ' + G + 'periods.js, ' + G + 'overtime.js, ' + S + 'test-ws-c05.mjs',
    pic: tabs('F57 tabs', ['Availability', 'Productivity', 'Overtime', 'Production'], 'ext.F57, saved with every version') },
  { id: 'ws-f51-f75-f57-avail', name: 'Availability and cost periods with recurrence', kind: 'engine',
    summary: 'Dated periods set quantity and daily cost, repeating weekly, monthly or yearly.',
    detail: 'A period has a start and finish (inclusive), a quantity, an optional cost per day and a repeat of none, weekly, monthly or yearly. availableOn and costOn read the period that covers a day, and rscAvailability builds the availability function the histogram uses. A period with quantity zero becomes a Spider calendar exception, so the levelling sees a resource that is off site.',
    source: G + 'periods.js (availableOn, costOn, rscAvailability, REPEATS), ' + W + 'F57Window.jsx',
    pic: bars('Available quantity by period', [['Jan', 0.7, 'solid'], ['Feb', 0.7, 'solid'], ['Mar', 0, 'off'], ['Apr', 0.4, 'hot']], 'a zero-quantity period removes the resource') },
  { id: 'ws-f51-f75-f57-prod', name: 'Seasonal productivity', kind: 'engine',
    summary: 'Productivity changes by season and stretches the durations it affects, with Undo.',
    detail: 'Seasonal productivity periods change how fast a resource works. Applying them writes stretched durations to the affected activities as one undoable step, and the screen says so. The data is part of ext.F57.',
    source: G + 'periods.js, ' + W + 'F57Window.jsx',
    pic: gantt('Productivity 50 % stretches a bar', [['Winter', 100, 220, 'hot'], ['Summer', 100, 110, 'solid']], 0, 0, 'same work, longer duration in the slow season') },
  { id: 'ws-f51-f75-f57-overtime', name: 'Overtime rules and pay tiers', kind: 'engine',
    summary: 'Time-of-day and weekly tiers raise the assignment cost.',
    detail: 'A rule has tiers (cost component or *, from and to as HH:MM with 24:00 allowed, weekdays Monday-first, percentage) and a weekly part: hours beyond the regular hours of a week pay at least a percentage. The rule applies to cost, or to cost and time. payBreakdown prints the pay-tier card with the paid hours of each tier; calendarFactor scales assignment cost; checkTier validates a tier. The tiers scale assignment cost, which is what reaches the engine.',
    source: G + 'overtime.js (payBreakdown, calendarFactor, checkTier, normalizeRule), ' + W + 'F57Window.jsx',
    pic: table('Pay tiers', ['Tier', 'Hours', 'Pay'], [['Regular', '08-17', '100 %'], ['Evening', '17-22', '150 %'], ['Weekly over 40 h', 'rest', '200 %']], 1, 'higher tiers raise assignment cost') },
  { id: 'ws-f51-f75-f57-production', name: 'Production events and consumption check', kind: 'ui',
    summary: 'Production events by date or anchored to an activity, with a consumption check.',
    detail: 'Production events are recorded by date or anchored to an activity; the Production tab lists them and runs a consumption check against the loading. They are displayed and reported (F14); the screen states they do not alter the engine.',
    source: G + 'periods.js, ' + W + 'F57Window.jsx',
    pic: flow('Production event check', ['Event', 'date or activity anchor'], ['Consumption check', 'against loading'], ['Report in F14', 'not an engine input'], 'displayed and reported only') },

  { id: 'ws-f51-f75-f58-screen', name: 'F58 Cost centres and derived centres (window)', kind: 'screen',
    summary: 'Centres group components and roll cost up by activity, resource, assignment and phase.',
    detail: 'Tabs: Centres, Roll-up and Structure. A centre groups components (and resources or materials) and rolls cost up per activity, resource, assignment and WBS phase. Every column says whether the unit cost was applied (money = quantity x unit cost) or ignored (the quantity before the unit cost), because the two differ. Logic: logic/costCentres.js over the F32 cost calculation; data in project.ext.F58. Tests: test-ws-c06.mjs.',
    source: W + 'F58Window.jsx, ' + G + 'costCentres.js, ' + G + 'costModel.js, ' + S + 'test-ws-c06.mjs',
    pic: tabs('F58 tabs', ['Centres', 'Roll-up', 'Structure'], 'applied versus ignored unit cost on every column') },
  { id: 'ws-f51-f75-f58-derived', name: 'Derived centres', kind: 'engine',
    summary: 'A centre computed from other centres, such as Total cost or Cash flow.',
    detail: 'A derived centre is computed from other centres: the module\'s own examples are Custo Total = Investimento + Operacao + Despesas + Reserva and Fluxo de Caixa = Custo Total + Financiamento. addCentre, updateCentre, removeCentre, moveCentre and setMember edit the structure; normalizeCentres cleans a saved record. A derived value is recomputed whenever its parts change.',
    source: G + 'costCentres.js (addCentre, setMember, normalizeCentres), ' + W + 'F58Window.jsx',
    pic: flow('Derived centre', ['Invest + Operate', '+ Expenses + Reserve'], ['Sum', 'derived centre'], ['Total cost', 'updates with parts'], 'computed from other centres') },
  { id: 'ws-f51-f75-f58-rollup', name: 'Roll-up by activity, resource, assignment and phase', kind: 'ui',
    summary: 'The same centre cost seen along four axes.',
    detail: 'The Roll-up tab presents a centre\'s cost per activity, per resource, per assignment and per WBS phase. Each value is labelled applied or ignored (unit cost). The totals follow the F32 cost calculation.',
    source: G + 'costCentres.js, ' + G + 'costModel.js, ' + W + 'F58Window.jsx',
    pic: table('Centre roll-up', ['Phase', 'Centre A', 'Centre B', 'Total'], [['Design', 10, 4, 14], ['Build', 80, 25, 105], ['Test', 12, 6, 18]], 1, 'applied unit cost = money') },

  { id: 'ws-f51-f75-f59-screen', name: 'F59 Materials, sets and entries (window)', kind: 'screen',
    summary: 'Materials master, kits, centres, dated deliveries and consumption / supply entries.',
    detail: 'Tabs: Materials, Centres, Sets, Periods and deliveries, Assignments, On activities and Totals. A material has a unit, a price (with dated price periods), a type and an opening stock. Consumption and supply attach to activities, assignments, resources or phases. Material rows can be shown under the activities (Ctrl+M) with a Quantity [Deficit] column, and material totals appear beside resource totals. Data in project.ext.F59. The balance and constrained scheduling are on F68. Tests: test-ws-c06.mjs.',
    source: W + 'F59Window.jsx, ' + G + 'materials.js, ' + S + 'test-ws-c06.mjs',
    pic: tabs('F59 tabs', ['Materials', 'Centres', 'Sets', 'Periods', 'Entries', 'Activities', 'Totals'], 'saved in ext.F59 with every version') },
  { id: 'ws-f51-f75-f59-entries', name: 'Consumption and supply entries', kind: 'engine',
    summary: 'Fixed, per hour, per volume unit or profile entries; negative consumption is supply.',
    detail: 'An entry attaches to an activity, assignment, resource or phase as a FIXED quantity, PER HOUR (hours of the object), PER VOLUME unit, or a PROFILE (a quantity at the start and at the finish). Negative consumption is supply, a dated delivery. MODES, TYPES, TIMINGS and KINDS list the options and the module returns new objects from every edit.',
    source: G + 'materials.js (MODES, TYPES, TIMINGS, KINDS, addMaterial, updateMaterial), ' + W + 'F59Window.jsx',
    pic: table('Entries', ['Target', 'Mode', 'Qty'], [['Pour', 'per volume', '2.4'], ['Crane', 'per hour', '0.8'], ['Delivery', 'supply', '-500']], 2, 'negative quantity = supply') },
  { id: 'ws-f51-f75-f59-sets', name: 'Material sets (kits) and centres', kind: 'ui',
    summary: 'Kits group materials; centres group them for cost.',
    detail: 'The Sets tab defines kits so one entry can book several materials. The Centres tab groups materials for the cost roll-up of F58. Deliveries are dated in the Periods and deliveries tab. Picture numbers are illustrative.',
    source: G + 'materials.js, ' + W + 'F59Window.jsx',
    pic: tree('A kit books several materials', 'Kit', ['Cement', 'Sand', 'Rebar'], 'one entry, many materials') },

  { id: 'ws-f51-f75-f60-screen', name: 'F60 Three scenarios (window)', kind: 'screen',
    summary: 'Optimistic, most likely and pessimistic versions of one project, side by side.',
    detail: 'Tabs: Settings, Edit and Results. The most likely version is the project itself; the other two are overrides kept in project.ext.F60 (durations, activities that exist only there, activities left out). Every version is evaluated by the same engine CPM, never a second calculation. Results show the goal summary and buffers side by side. Save as scenario writes CODE_opt, CODE_exp and CODE_pes saved versions, and Synchronize actual data copies chosen fields. Tests: test-ws-c09.mjs.',
    source: W + 'F60Window.jsx, ' + G + 'riskScenarios.js, ' + G + 'riskVersions.js, ' + S + 'test-ws-c09.mjs',
    pic: tabs('F60 tabs', ['Settings', 'Edit', 'Results'], 'three versions, one CPM') },
  { id: 'ws-f51-f75-f60-edit', name: 'Duration editor across the three versions', kind: 'ui',
    summary: 'Edit optimistic and pessimistic durations next to the most likely one.',
    detail: 'The Edit tab shows one duration per version. setDur sets an override and addActivity adds an activity that exists only in some versions. Every edit returns a new project, so the window commits it as one undo step. Factor-driven generation (generateFromFactors) can fill the optimistic and pessimistic values.',
    source: G + 'riskScenarios.js (setDur, addActivity), ' + G + 'riskVersions.js (generateFromFactors), ' + W + 'F60Window.jsx',
    pic: table('Three-point durations', ['Activity', 'Opt', 'Likely', 'Pess'], [['Excavate', 8, 10, 15], ['Pour', 4, 5, 8], ['Cure', 3, 3, 3]], 0, 'o / ml / p per activity') },
  { id: 'ws-f51-f75-f60-save', name: 'Save as scenario and Synchronize', kind: 'io',
    summary: 'Writes the three versions as CODE_opt / CODE_exp / CODE_pes and syncs actual data.',
    detail: 'scenarioVersionPlan plans the three saved versions named with the suffixes _opt, _exp and _pes; bindVersion binds an existing version to a scenario row. Synchronize actual data copies SYNC_FIELDS from the project to the scenarios. The Risk menu of Spider (Settings Ctrl+, / Analyze risks Ctrl+R / Success probability / Re-create trends / Synchronize / Delete results) routes to these actions and to F66, F43 and F63 through riskMenu.js.',
    source: G + 'riskVersions.js, ' + G + 'riskMenu.js, ' + W + 'F60Window.jsx',
    pic: flow('Save as scenario', ['Project RIV', 'with o / p overrides'], ['Save as scenario', 'three versions'], ['RIV_opt, RIV_exp, RIV_pes', 'saved versions'], 'each stored as a normal version') },

  { id: 'ws-f51-f75-f61-screen', name: 'F61 Switch and Trigger activities (window)', kind: 'screen',
    summary: 'Decision branches and risk events as zero-duration activities.',
    detail: 'A Switch has a Yes / No state, set manually or by a formula that is evaluated live, and its outgoing links are Yes, No or Always. A Trigger has a probability, a Monte Carlo flag and a description. The CPM option "Select most likely schedule" applies a rule with a seeded Monte Carlo over the triggers. The window shows the branch list with cancelled activities, a flip-the-switch preview and the scope decision. Every edit is one api.commit; the decision is the one the Spider minute CPM and the import take (analysis/parity/branches.js). Tests: test-ws-c02.mjs.',
    source: W + 'F61Window.jsx, ' + G + 'switches.js, ' + S + 'test-ws-c02.mjs',
    pic: tabs('F61 parts', ['Switch', 'Trigger', 'Branches', 'Preview'], 'zero-duration decision activities') },
  { id: 'ws-f51-f75-f61-switch', name: 'Switch state, formula and flip preview', kind: 'engine',
    summary: 'Flipping a switch cancels one branch; a preview shows the result first.',
    detail: 'The day-grid fields are a.dph "Switch" with a.sw = { state, mode, formula } and on a link p.cond = Yes, No or Always. evalFormula evaluates the formula, switchState reads the state and applyBranches decides which activities are cancelled. The flip preview shows the effect before it is applied.',
    source: G + 'switches.js (evalFormula, switchState, applyBranches, makeSwitch), ' + W + 'F61Window.jsx',
    pic: flow('Flip the switch', ['Switch = Yes', 'link cond Yes / No'], ['applyBranches', 'cancel the other branch'], ['Branch B cancelled', 'dates recomputed'], 'preview first, one commit') },
  { id: 'ws-f51-f75-f61-trigger', name: 'Trigger probability and most-likely schedule', kind: 'engine',
    summary: 'Triggers carry a probability; the most likely schedule picks branches by a rule.',
    detail: 'A Trigger holds a.trig = { prob, mc, desc }. mostLikelyOf applies the "Select most likely schedule" rule, and a seeded Monte Carlo over triggers with the mc flag shows how often each branch happens. Seeded means the same inputs always give the same answer.',
    source: G + 'switches.js (mostLikelyOf), ' + W + 'F61Window.jsx',
    pic: bars('Trigger probability', [['Yes', 0.7, 'solid'], ['No', 0.3, 'off']], 'probability decides the most likely branch') },

  { id: 'ws-f51-f75-f62-screen', name: 'F62 Trend and variance tables (window)', kind: 'screen',
    summary: 'One trend point per saved version, plus variance, finish, series, probability and reports.',
    detail: 'Tabs: Trend, Variance, Finish, Series, Probability and Reports. The logic in logic/trendTable.js works over revisions (label, cutoff, project) from oldest to newest: trendTable gives one point per version and object, varianceTable the trenddif, seriesTable the SPI, CPI, SPI(t) in both labelled definitions, BEI and CPLI per version. The probability trend reads stored Monte Carlo runs. A stored-trend signature tells when a baseline or contract-date change makes the trend stale, and Re-create trends refreshes it. Tests: test-ws-c08.mjs.',
    source: W + 'F62Window.jsx, ' + G + 'trendTable.js, ' + G + 'eva.js, ' + S + 'test-ws-c08.mjs',
    pic: curve('Trend over versions', [[40, 100], [140, 90], [240, 78], [340, 70], [440, 52], [540, 44], [600, 38]], [600, 38, 'latest version'], 'one point per saved version') },
  { id: 'ws-f51-f75-f62-reports', name: 'Report templates and outputs', kind: 'io',
    summary: 'Trend and variance reports written as Markdown, CSV, Excel, Word or a print page.',
    detail: 'reportFromRows builds one small report model and logic/reportFormats.js writes it as Markdown, CSV, Excel (writeXlsx), Word (a minimal WordprocessingML package zipped with fflate) and a print-ready HTML page for PDF. No new dependency is added. Each template also shows its scripted call.',
    source: G + 'reportFormats.js, ' + G + 'trendTable.js, ' + W + 'F62Window.jsx',
    pic: flow('One report, five outputs', ['Report model', 'title, sections, rows'], ['reportFormats', 'md csv xlsx docx html'], ['File or print page', 'PDF via the browser'], 'no new dependency') },

  { id: 'ws-f51-f75-f63-screen', name: 'F63 Targets, buffers and trends (window)', kind: 'screen',
    summary: 'The critical schedule that ends at a target, buffers against fixed targets, success-probability trends.',
    detail: 'Tabs: Critical, Buffers, Table, Trends and Export. A target is the value the three-point curve reaches at the required probability; a buffer is the target minus the plan value (most likely by default). Targets are fixed at the baseline in F43; later data dates are scored against them. The Critical tab can apply the target finish dates or copy the schedule as a new project. The duration choice is optimistic or most likely. Tests: test-ws-c09.mjs.',
    source: W + 'F63Window.jsx, ' + G + 'riskTargets.js, ' + G + 'riskCurves.js, ' + S + 'test-ws-c09.mjs',
    pic: tabs('F63 tabs', ['Critical', 'Buffers', 'Table', 'Trends', 'Export'], 'targets fixed at the baseline') },
  { id: 'ws-f51-f75-f63-buffers', name: 'Buffers and consumption indicator', kind: 'engine',
    summary: 'Buffer = target minus plan value; a consumption indicator shows how much is used.',
    detail: 'targetRows(...) turns a required probability into a target using the three-point curve (model "spider" is a documented calibration, because the exact curve is not published). measure gives the buffer and probOfValue the probability of a value. Later data dates are scored against the fixed targets so a shrinking buffer is visible.',
    source: G + 'riskTargets.js (targetRows, measure, probOfValue), ' + G + 'riskCurves.js (cdf, MODELS)',
    pic: bars('Buffer consumed', [['Target', 1, 'box'], ['Plan', 0.7, 'solid'], ['Buffer', 0.3, 'hot']], 'target minus plan value') },
  { id: 'ws-f51-f75-f63-trends', name: 'Success-probability trend per data date', kind: 'ui',
    summary: 'The probability of meeting the target at each data date.',
    detail: 'The Trends tab plots the success probability for each data date against the fixed targets and exports the table. It reads stored runs; without a stored run it says so rather than drawing a value. Picture numbers are illustrative.',
    source: G + 'riskTargets.js, ' + W + 'F63Window.jsx',
    pic: curve('Success probability trend', [[40, 90], [150, 80], [260, 74], [370, 60], [480, 52], [600, 40]], [600, 40, 'now'], 'probability per data date') },

  { id: 'ws-f51-f75-f64-screen', name: 'F64 Funding, financing and currencies (window)', kind: 'screen',
    summary: 'Funding against expense, cost-constrained scheduling, cost of money and currencies.',
    detail: 'Tabs: Funding, Cost of money, Currencies and Cost-constrained scheduling. Funding activities are negative-cost milestones on NET dates; the screen compares them with expense per period and marks periods red where expense exceeds funding. The cost of money uses a monthly rate, and currencies are first-class with dated rates. Data in project.ext.F64 over the F32 cost calculation. Tests: test-ws-c06.mjs and test-ws-c06-finance.mjs.',
    source: W + 'F64Window.jsx, ' + G + 'finance.js, ' + G + 'fundingActs.js, ' + G + 'constrain.js, ' + S + 'test-ws-c06-finance.mjs',
    pic: tabs('F64 tabs', ['Funding', 'Cost of money', 'Currencies', 'Constrained'], 'funding versus expense') },
  { id: 'ws-f51-f75-f64-funding', name: 'Funding as activities', kind: 'engine',
    summary: 'Funding tranches become negative-cost milestones with a Start-No-Earlier-Than date.',
    detail: 'linkTranches turns funding tranches into zero-duration milestones with an SNET constraint on the NET date and puts one cost entry (component FND, money in, so negative cost) on each. They are ordinary activities, movable and deletable; the project, the F32 cost model and the F64 funding model change together in one commit. fundingExpense compares cumulative expense with cumulative funding; unlinkTranche reverses the link.',
    source: G + 'fundingActs.js (linkTranches, unlinkTranche, fundingExpense), ' + W + 'F64Window.jsx',
    pic: bars('Funding versus expense', [['P1', 0.5, 'solid'], ['P2', 0.9, 'warn'], ['P3', 0.6, 'solid']], 'red where expense exceeds funding') },
  { id: 'ws-f51-f75-f64-constrained', name: 'Cost-constrained scheduling', kind: 'engine',
    summary: 'Delays work with SNET constraints until expense stays within funding.',
    detail: 'The loop in logic/constrain.js solves the CPM, finds the first moment cumulative expense passes cumulative funding, delays the causing activity with a Start-No-Earlier-Than constraint, and repeats until nothing is broken or nothing can move (isMovable, delayToFit, fundingViolation). Only components flagged use-in-scheduling count. The result is a preview that can be applied as one commit or undone with undoDelays.',
    source: G + 'constrain.js (fundingViolation, delayToFit, undoDelays), ' + W + 'F64Window.jsx',
    pic: flow('Constrain by funding', ['Expense > funding', 'at month 3'], ['Delay with SNET', 'solve, repeat'], ['Within funding', 'preview, then apply'], 'same loop as material-constrained') },
  { id: 'ws-f51-f75-f64-money', name: 'Cost of money and currencies', kind: 'engine',
    summary: 'Monthly financing rate and currencies with dated rates.',
    detail: 'The cost of money applies a monthly rate to the cash position. Currencies are first-class objects with dated exchange rates, The maths is in finance.js, which also drives F73. Picture numbers are illustrative.',
    source: G + 'finance.js, ' + W + 'F64Window.jsx',
    pic: table('Currencies with dated rates', ['Currency', 'From', 'Rate'], [['EUR', '2025-01', '1.00'], ['USD', '2025-01', '0.92'], ['USD', '2025-07', '0.95']], 2, 'the rate in force on the date applies') },

  { id: 'ws-f51-f75-f65-screen', name: 'F65 Publish (window)', kind: 'screen',
    summary: 'Publish a version as a read-only page or offline ZIP, and take notes and progress back.',
    detail: 'Tabs: Publish, Web, Notes and Progress. The page is self-contained: Gantt SVG pages, activity table, dashboard tiles, notes and a progress-entry form. It holds the dates calculated when it was published and no scheduling engine. An optional hosting target is a plain HTTP endpoint (PUT the page, GET the notes, DELETE). The way back: notes keyed by activity id and progress proposals that the viewer sends back as files, which the planner reviews and accepts. Tests: test-ws-c07.mjs.',
    source: W + 'F65Window.jsx, ' + G + 'publish.js, ' + S + 'test-ws-c07.mjs',
    pic: tabs('F65 tabs', ['Publish', 'Web', 'Notes', 'Progress'], 'read-only out, reviewed proposals back') },
  { id: 'ws-f51-f75-f65-roundtrip', name: 'Publish and the way back', kind: 'io',
    summary: 'Page or ZIP out; notes and progress files come back as proposals to review.',
    detail: 'The published page cannot change the plan. Notes are keyed by activity id and progress comes back as a proposal file; the planner opens it in the Notes or Progress tab, reviews it and only then accepts, so the plan changes through the usual commit. PLANS and planCtx choose which plans are published; ROLE_COLS lists the columns per role.',
    source: G + 'publish.js (PLANS, planCtx, ROLE_COLS, PUBLISH_ACTIONS), ' + W + 'F65Window.jsx',
    pic: flow('Publish round trip', ['Version', 'Gantt, table, notes'], ['Web viewer', 'reads, writes notes'], ['Proposal file', 'review, then Accept'], 'the page never edits the plan') },
];

const P3 = [
  { id: 'ws-f51-f75-f66-screen', name: 'F66 SolvaRisk, Monte Carlo risk analysis (window)', kind: 'screen',
    summary: 'Monte Carlo setup, results, tornados, risk Gantt, risk events and data views in one window.',
    detail: 'Seven tabs: Setup, Results, Tornado, Gantt, Risks, Data and Views. Setup chooses mode, base values, distribution, correlation, iterations, seed, a field table and the activity selection, all stored in project.ext.F66. The run is the seeded src/analysis/risk/mc.js, spread over Web Workers in 250-iteration blocks, so the same setup gives the same result for any worker count. The window also covers the Risk menu edits and a determinism check. Tests: test-ws-c09.mjs.',
    source: W + 'F66Window.jsx, ' + G + 'mcSetup.js, app/src/analysis/risk/mc.js, ' + S + 'test-ws-c09.mjs',
    pic: tabs('F66 tabs', ['Setup', 'Results', 'Tornado', 'Gantt', 'Risks', 'Data', 'Views'], 'seeded, same result for any worker count') },
  { id: 'ws-f51-f75-f66-results', name: 'Results: criticality, histogram, scatter, P10 to P90', kind: 'ui',
    summary: 'Distribution of finish and cost with percentiles and a data table.',
    detail: 'The Results tab shows criticality per activity, a histogram with its cumulative curve, a finish-cost scatter, P10 to P90 and a data table. runPayload in logic/mcSetup.js turns the stored setup into a run, and the result is turned back into views and edits. Every edit returns a new project, so it is one undo step.',
    source: G + 'mcSetup.js (runPayload, MODES, DIST_LABELS, FIELDS), ' + W + 'F66Window.jsx',
    pic: bars('Finish date histogram', [['d-4', 0.2, 'box'], ['d-2', 0.55, 'hot'], ['plan', 1, 'solid'], ['d+2', 0.6, 'hot'], ['d+4', 0.25, 'box']], 'iterations land on finish dates') },
  { id: 'ws-f51-f75-f66-tornado', name: 'Tornado charts', kind: 'ui',
    summary: 'Ranks activities by their influence on the result with three selectable measures.',
    detail: 'The Tornado tab has a radio with three measures (ssi, cru and rho in the code) and draws the ranked bars from the run. It reads the same stored result as the other tabs and recomputes nothing on its own.',
    source: W + 'F66Window.jsx (torn radio), ' + G + 'mcSetup.js',
    pic: bars('Tornado ranking', [['Excav', 0.9, 'solid'], ['Pour', 0.6, 'hot'], ['Cure', 0.3, 'box']], 'most influential first') },
  { id: 'ws-f51-f75-f66-qsra', name: 'Risk events, removal curves and CDF read-outs', kind: 'engine',
    summary: 'Shape of the finish distribution, tail by risk combination, removal influence and the CDF chart.',
    detail: 'F66Qsra.jsx reads analysis/risk/qsra.js: the shape of the finish distribution (QSR-011), the tail by risk combination (QSR-010), the time buffers left out of the run (QSR-009) and the removal curves (QSR-007), one row per risk event with the curve without it overlaid on hover and grouping none or by type. The CDF chart (QSR-004) marks Deterministic, Pre P90 and Post P90 with density, zoom and Chart / Grid. The post curve is the same run in post-mitigation mode with the same inputs and seed. Removal influence (QSR-006) is one pool run per risk, drawn as each lands.',
    source: 'app/src/workspace/windows/F66Qsra.jsx, app/src/analysis/risk/qsra.js',
    pic: curve('CDF with pre and post P90', [[40, 104], [160, 96], [260, 76], [360, 50], [460, 36], [600, 30]], [460, 36, 'P90'], 'pre and post mitigation curves') },
  { id: 'ws-f51-f75-f66-risks', name: 'Risk Gantt, periods, areas and common risks', kind: 'ui',
    summary: 'Risk events with the trigger chart, risk periods and areas, and common risks.',
    detail: 'The Gantt and Risks tabs draw the risk Gantt with the risk events and the trigger chart, and list risk periods, areas and common risks. The Risk menu edits (Settings, Analyze, Success probability, Delete results) route here through riskMenu.js. Delete results clears the stored run.',
    source: W + 'F66Window.jsx, ' + G + 'riskMenu.js',
    pic: gantt('Risk Gantt with an event', [['Excav', 100, 200, 'solid'], ['Weather', 200, 60, 'warn'], ['Pour', 300, 150, 'hot']], 1, 0, 'risk event placed on the activity it hits') },

  { id: 'ws-f51-f75-f67-screen', name: 'F67 Measurement round (window)', kind: 'screen',
    summary: 'Distribute a form per manager, take returns back, consolidate and Apply.',
    detail: 'Tabs: Distribute, Consolidate, Sub-files and Web. defaultManagers proposes one manager per top-level WBS phase; buildForm, formCsv and formJson produce the form of each manager with its open activities and plan dates. Returns come back as CSV, JSON, Excel or the WEB entry client and are consolidated into the Performance Input (F34) draft, reviewed, and applied. The round record lives in ext.F67; the schedule changes only through F34\'s Apply. Tests: test-ws-c08.mjs.',
    source: W + 'F67Window.jsx, ' + G + 'measure.js, ' + G + 'perfInput.js, ' + G + 'perfApply.js, ' + S + 'test-ws-c08.mjs',
    pic: flow('Measurement round', ['Form per manager', 'CSV, JSON, Excel, web'], ['Consolidate', 'Performance Input draft'], ['Apply (F34)', 'next version saved'], 'the schedule changes only through Apply') },
  { id: 'ws-f51-f75-f67-apply', name: 'Apply creates the next version', kind: 'engine',
    summary: 'F34 Apply moves the data date and saves the result as the next version.',
    detail: 'perfApply transfers the input to the schedule, appends the period to the archive, moves the data date to the period end, re-solves and saves the result as the NEXT version (CODE.VER+1, lifecycle Updated). The base version is never written, and a base that is no longer the latest is refused as stale. dryRun previews it.',
    source: G + 'perfApply.js (dryRun, defaultApply, normalizeApply), ' + W + 'F67Window.jsx',
    pic: gantt('Apply moves the data date', [['Done', 100, 220, 'solid'], ['Open', 320, 140, 'hot']], 1, 40, 'actuals in, data date forward, new version') },
  { id: 'ws-f51-f75-f67-subfiles', name: 'Sub-file split and three-way merge', kind: 'io',
    summary: 'Split the plan into sub-files and merge them back with a conflict report.',
    detail: 'The Sub-files tab splits the project per manager and merges the returned parts with a three-way merge. Conflicts are reported instead of silently overwritten. It is part of the measure.js logic. Picture is illustrative; the merge is part of measure.js.',
    source: G + 'measure.js, ' + W + 'F67Window.jsx',
    pic: flow('Three-way merge', ['Base + two edits', 'per manager'], ['Merge', 'conflict check'], ['Merged plan or report', 'conflicts listed'], 'conflicts are reported, not overwritten') },

  { id: 'ws-f51-f75-f68-screen', name: 'F68 Material balance and constrained scheduling (window)', kind: 'screen',
    summary: 'Balance per material, the Material Gantt and material-constrained scheduling.',
    detail: 'Balance(t) = opening stock + supply to day t minus consumption to day t, per material, on the schedule the screens show. The Material Gantt draws consumption bars, supply markers and the balance line (negative in red). The warnings list says which material goes negative, on what date and through which activity; it never aborts. Actual material costs are kept in project.ext.F59.actuals and feed earned-value actual cost. A limit period of week or month is selectable. Tests: test-ws-c06.mjs.',
    source: W + 'F68Window.jsx, ' + G + 'materials.js, ' + G + 'constrain.js, ' + S + 'test-ws-c06.mjs',
    pic: curve('Material balance line', [[40, 40], [140, 60], [240, 84], [340, 102], [440, 70], [600, 46]], [340, 102, 'negative'], 'opening + supply - consumption') },
  { id: 'ws-f51-f75-f68-constrained', name: 'Material-constrained scheduling', kind: 'engine',
    summary: 'Off by default; when on, delays the causing activity with SNET until stock stays non-negative.',
    detail: 'The option is OFF by default so results equal the current ones. When on, the loop in logic/constrain.js solves the CPM, finds the first moment a stock goes negative (materialViolation), delays the causing activity with a Start-No-Earlier-Than constraint and repeats. The result is a preview first, then applied as one commit, and undoDelays reverses it.',
    source: G + 'constrain.js (materialViolation, delayToFit, isMovable), ' + W + 'F68Window.jsx',
    pic: flow('Constrain by stock', ['Stock < 0', 'on day 12'], ['Delay with SNET', 'solve, repeat'], ['Stock >= 0', 'preview, apply once'], 'off by default') },

  { id: 'ws-f51-f75-f69-screen', name: 'F69 Interruptions (window)', kind: 'screen',
    summary: 'Interruptible activities and work interruption stages.',
    detail: 'The activity\'s interruption page has Split Y / N, continuous performance not less than, and continuous work. The project option is disabled, allowed, or restricted to N hours. Work interruption stages give a volume and a lag before the next stage; the duration includes the lags. Split bars show their gaps and the working-interval list comes from the Spider RSC run when the plan is levelled, otherwise from the stages. An interruptible activity must not be linked to its interrupter. Tests: test-ws-c02.mjs.',
    source: W + 'F69Window.jsx, ' + G + 'interruptions.js, ' + S + 'test-ws-c02.mjs',
    pic: gantt('A split bar with a gap', [['Interruptible', 100, 130, 'solid']], 0, 0, 'stage 1, lag, stage 2') },
  { id: 'ws-f51-f75-f69-stages', name: 'Work interruption stages and the engine rule', kind: 'engine',
    summary: 'Stages (volume %, lag) split an activity; the engine only splits when the option allows it.',
    detail: 'a.intr = { split, minChunk, minChunkUnit, continuous, stages, workDur }. On a Spider source these map to Split, f_InterruptNotLong, f_InterruptNotLongUnit and f_ContinuousWork, and the stages to a workInterruptions table. The engine side is timeCpm fitContinuous and spiderRsc placeSplit, both gated by the activity flags and the project\'s interruption option.',
    source: G + 'interruptions.js (intrOf, optionsOf, setInterruptible, setStages)',
    pic: table('Stages', ['Stage', 'Volume %', 'Lag'], [[1, 40, '2 d'], [2, 60, '0']], 0, 'duration includes the lags') },

  { id: 'ws-f51-f75-f70-screen', name: 'F70 Command reference (window)', kind: 'screen',
    summary: 'Script commands of seven families, plus phase copy, document sheets and reference books.',
    detail: 'Tabs: Reference, Phase, Document, Book and Console. The reference lists the script commands of seven families (Spider PRD Appendix B) with signature cards, the screen that does the same job and a status of implemented, stub or unsupported. A command with a script binding also runs through executeCommand, which the script editor calls. The console runs bound commands. Tests: test-ws-c07.mjs.',
    source: W + 'F70Window.jsx, ' + G + 'cmdRef.js, ' + S + 'test-ws-c07.mjs',
    pic: tabs('F70 tabs', ['Reference', 'Phase', 'Document', 'Book', 'Console'], 'implemented, stub or unsupported') },
  { id: 'ws-f51-f75-f70-phase', name: 'Phase copy and update round trip', kind: 'io',
    summary: 'Copy a WBS phase out as a project, edit it and update it back.',
    detail: 'copyPhaseAsProject copies a phase (a WBS node and everything under it) out as a project; updatePhaseByProject puts the edited copy back. Links that leave the phase are not copied, as in Spider; on the way back the phase\'s own links are replaced by the copy\'s and its links to the rest of the project stay. Inserting a project as a phase is also supported.',
    source: G + 'phaseOps.js (phases, copyPhaseAsProject, updatePhaseByProject), ' + W + 'F70Window.jsx',
    pic: flow('Phase round trip', ['Phase "Build"', 'WBS node + children'], ['Edit as project', 'external links dropped'], ['Update back', 'own links replaced'], 'links to the rest stay') },
  { id: 'ws-f51-f75-f70-doc', name: 'Document sheets applied to the activity table', kind: 'io',
    summary: 'A typed sheet with a formula run is applied with accept / reject per row.',
    detail: 'docSheets.js defines a typed-column sheet (TEXT, NUM, TIME), fields, a filter, a formula run, compare and merge with another document, and apply to the activity table with accept or reject per row. The formula is parsed in the module (numbers, field names, + - * / ( ), ROUND, FLOOR, CEIL, ABS, MIN, MAX): there is no eval. Documents are stored in ext.F70.docs.',
    source: G + 'docSheets.js (newDoc, addField, TYPES), ' + W + 'F70Window.jsx',
    pic: table('Sheet rows with accept / reject', ['Activity', 'New dur', 'Row'], [['A', 12, 'accept'], ['B', 9, 'reject'], ['C', 5, 'accept']], 1, 'per-row accept or reject') },
  { id: 'ws-f51-f75-f70-book', name: 'Reference books', kind: 'io',
    summary: 'A book of norms applied as one audited, reversible step with a version diff.',
    detail: 'A book is { code, version, name, rules } where each rule selects activities (WBS path contains or id matches) and changes their duration by multiplying, adding or setting a norm. Rules apply in order, each to what the previous left. validateBook, parseBook and applyBook check and apply it; projectHash supports the audit and the reversal.',
    source: G + 'refBooks.js (validateBook, parseBook, applyBook, projectHash), ' + W + 'F70Window.jsx',
    pic: flow('Apply a reference book', ['Book v3 norms', 'mul, add or set dur'], ['applyBook', 'audited step'], ['Durations changed', 'reversible, diffed'], 'rules apply in order') },

  { id: 'ws-f51-f75-f71-screen', name: 'F71 Script editor, library and recorder (window, Alt+E)', kind: 'screen',
    summary: 'Editor for the Spider-compatible command grammar with Run, Step, Stop and a library.',
    detail: 'Tabs: Editor, Library, Recorder and Batches; hotkey Alt+E. The editor offers highlighting, completion with the signature and effect, and line-linked errors. Run, Step and Stop write a log. User and project scripts live in the library; project scripts live in ext.F71 and travel with every version. A run is the same session the command line and the hosted API use (cmdSession.js), with no eval and no Function. Tests: test-ws-c11.mjs.',
    source: W + 'F71Window.jsx, ' + G + 'cmdScript.js, ' + G + 'scriptLib.js, ' + G + 'cmdSession.js, ' + S + 'test-ws-c11.mjs',
    pic: tabs('F71 tabs', ['Editor', 'Library', 'Recorder', 'Batches'], 'one session shared with CLI and API') },
  { id: 'ws-f51-f75-f71-editor', name: 'Editor diagnostics and completion', kind: 'engine',
    summary: 'Line-linked errors and completions for the script grammar.',
    detail: 'Statements end with ";" (the last may omit it); NAME (arg, KEY : value); "//" starts a comment; <<macro>> is replaced from the macro map or file before parsing. diagnose(text) returns line, severity and message; completions(text, offset) returns the commands and parameters that fit, and highlightLines colours the text. The interpreter only calls registry commands (cmdRegistry.js, the rows of Appendix B plus SM_ extension commands).',
    source: G + 'cmdScript.js, ' + G + 'scriptLib.js (diagnose, completions, highlightLines), ' + G + 'cmdRegistry.js',
    pic: table('Diagnostics by line', ['Line', 'Severity', 'Message'], [[3, 'error', 'unknown command'], [7, 'warning', 'macro not set']], 0, 'click an error to jump to its line') },
  { id: 'ws-f51-f75-f71-proposal', name: 'Proposal mode: before / after, then Accept', kind: 'ui',
    summary: 'A script can run as a proposal; the plan changes only on Accept, as one undo step.',
    detail: 'In proposal mode the run is shown as before and after and applied only on Accept, in one undo step. The same shape is used for an Agent proposal expressed as a script (scriptLib.js, F35). The picture shows the order of steps, not real output.',
    source: G + 'scriptLib.js, ' + W + 'F71Window.jsx',
    pic: flow('Script as a proposal', ['Run script', 'dryRun'], ['Before / after', 'diff on screen'], ['Accept', 'one undo step'], 'nothing changes until Accept') },
  { id: 'ws-f51-f75-f71-batch', name: 'Recorder, monthly control and nightly batch', kind: 'io',
    summary: 'Record your actions as a script, or run a monthly control / nightly batch with a log.',
    detail: 'The Record toggle writes the actions you make as script commands. The Batches tab runs a monthly control or nightly batch with a per-step log and a failure notice. The same run is available from the command line (scripts/schedmate-cli.mjs: run <script> with options such as --macros, --dry-run and --skip-unsupported).',
    source: W + 'F71Window.jsx, ' + G + 'cmdCli.js, ' + G + 'cmdSession.js',
    pic: flow('Nightly batch', ['Batch script', 'step 1..n'], ['cmdSession', 'per-step log'], ['Report or failure notice', 'exit code 0 / 1 / 2'], 'same engine as the CLI') },

  { id: 'ws-f51-f75-f72-screen', name: 'F72 SolvaTL time-location chart (window)', kind: 'screen',
    summary: 'Activities as segments on a location axis against time, with series, clashes and 2D zones.',
    detail: 'Tabs: Chart, Locations, From schedule and 2D zones. An activity is a segment from (X start, activity start) to (X finish, activity finish); series (teams) share a colour and a line form, and two series that cross are flagged as a team clash. A scrub date moves a work front along every segment and is shared with the Gantt playback. The dates are the plan the Gantt shows, never a second schedule. The setup and zones are saved in ext.F72. Tests: test-ws-c03.mjs.',
    source: W + 'F72Window.jsx, ' + G + 'lob.js, ' + S + 'test-ws-c03.mjs',
    pic: gantt('Time-location segments', [['Zone 1', 100, 160, 'solid'], ['Zone 2', 190, 160, 'hot'], ['Zone 3', 280, 160, 'solid']], 2, 0, 'diagonal build-up; crossing lines = team clash') },
  { id: 'ws-f51-f75-f72-edit', name: 'Chart editor and compare overlay', kind: 'ui',
    summary: 'Drag blocks to change location only; a second plan is drawn as ghost lines.',
    detail: 'A drag on the chart changes location only (the start or finish position of a block); dates always come from the schedule. Decoupled activities live on the chart (ext.F72.free) and are not schedule activities. The compare overlay draws a second plan as ghost lines. snap and locAt keep positions on the axis.',
    source: G + 'lobEdit.js (snap, locAt, moveSeg, EDITOR_TABS)',
    pic: gantt('Drag changes location, not dates', [['Block', 100, 150, 'hot']], 0, 80, 'x moves, the dates stay') },
  { id: 'ws-f51-f75-f72-library', name: 'From schedule: derive the chart from existing positions', kind: 'io',
    summary: 'Builds a chart from UDFs, then codes, then names and can write positions back as UDFs.',
    detail: 'The From schedule tab makes a chart from where the schedule already records positions (UDFs first, then codes, then names), shows the mapping used, saves it to the chart library, opens, renames or deletes it, and writes positions back as UDFs as one named, undoable change. A schedule with no position data gets a refusal and one question, never an invented axis.',
    source: 'app/src/workspace/windows/F72Library.jsx, app/src/analysis/tlchart/derive.js',
    pic: flow('Derive a chart', ['Schedule UDFs', 'codes, names'], ['deriveChart', 'mapping shown'], ['Library chart', 'write back as UDFs'], 'no positions: refusal, never invented') },
  { id: 'ws-f51-f75-f72-ai', name: 'Generate locations by AI', kind: 'agent',
    summary: 'A connected model proposes locations; every id and number is validated here.',
    detail: 'lobAi.js has one-shot prompt templates (LOC_TEMPLATES) that ask the connected model for start and finish location and team per activity, the axis range and control points. The window passes ask(system, messages); parseLocations checks every id against the activities and every number, and locationsPatch builds the patch the window saves. The model never writes the project.',
    source: G + 'lobAi.js (LOC_TEMPLATES, locationsBrief, parseLocations, locationsPatch)',
    pic: flow('Generate by AI', ['Prompt template', 'activities + axis'], ['Model reply', 'validated by parseLocations'], ['Patch saved', 'model never writes'], 'ids and numbers checked') },
  { id: 'ws-f51-f75-f72-zones', name: '2D zones coloured by status', kind: 'ui',
    summary: 'Zones take a status colour at the scrub date.',
    detail: 'The 2D zones tab colours zones by status at the scrub date, so the same scrub moves the chart and the zones. STATUS_COLORS and PALETTE in lob.js define the colours; the zones are saved in ext.F72. The picture shows example zone names and statuses only.',
    source: G + 'lob.js (STATUS_COLORS, PALETTE), ' + W + 'F72Window.jsx',
    pic: table('Zone status at the scrub date', ['Zone', 'Status'], [['North', 'done'], ['Centre', 'in progress'], ['South', 'not started']], 1, 'colour = status at the scrub date') },

  { id: 'ws-f51-f75-f73-screen', name: 'F73 Investment analysis and payment generator (window)', kind: 'screen',
    summary: 'NPV, IRR, MIRR and payback on the left; a payment schedule generator on the right.',
    detail: 'Left: NPV, IRR, MIRR and payback over period cash flows, with every option stated in the result (period month, quarter or year; simple or complex; start or end of period; payback first or last; a discount rate and a capitalisation flag per component) and a cumulative chart with the payback marker. Right: the payment generator. The cash flows come from a textbook example, the project or typed values. Data in project.ext.F73. Tests: test-ws-c06.mjs and test-ws-c06-finance.mjs.',
    source: W + 'F73Window.jsx, ' + G + 'finance.js, ' + G + 'payments.js, ' + G + 'financeCommands.js, ' + S + 'test-ws-c06-finance.mjs',
    pic: curve('Cumulative cash flow and payback', [[40, 110], [140, 104], [240, 90], [340, 68], [440, 46], [600, 30]], [340, 68, 'payback'], 'payback marker on the cumulative curve') },
  { id: 'ws-f51-f75-f73-npv', name: 'NPV, IRR, MIRR and payback options', kind: 'engine',
    summary: 'Pure finance maths with each option stated in the result.',
    detail: 'The factor is (1 + r)^-t for the complex method and 1 / (1 + r t) for the simple one; rates are per period. Period, timing (start or end) and payback reading are settings, and each is repeated in the result so a number is never read without its assumptions. The functions are npv, irr, mirr and payback over period cash flows, with no schedule engine.',
    source: G + 'finance.js (PERIODS, AT, timeOf, factorOf, npv), ' + W + 'F73Window.jsx',
    pic: table('NPV options in the result', ['Option', 'Setting'], [['Period', 'month'], ['Method', 'complex'], ['Timing', 'end of period']], 1, 'every assumption is printed with the answer') },
  { id: 'ws-f51-f75-f73-payments', name: 'Payment schedule generator', kind: 'engine',
    summary: 'Creates a Payment phase of zero-duration milestones by period or by phase.',
    detail: 'generate creates a phase "Payment" of zero-duration milestones, each anchored on its due date with an SNET constraint, by period (month, quarter or year from project start to finish plus an advance) or by phase, with a delay in working hours on a calendar. The milestones are ordinary activities: editable, movable, removable. The amounts are kept in project.ext.F73.generated, and a re-run replaces only its own milestones.',
    source: G + 'payments.js (MODES, PAYMENT_PERIODS, defaultOptions, dueDate), ' + W + 'F73Window.jsx',
    pic: gantt('Payment milestones', [['Advance', 100, 14, 'warn'], ['Month 1', 200, 14, 'warn'], ['Month 2', 300, 14, 'warn']], 2, 0, 'zero-duration milestones on due dates') },
  { id: 'ws-f51-f75-f73-commands', name: 'Financial script commands', kind: 'cmd',
    summary: 'PROJSETCOST, PROJSETNPV, PROJSETPAYBACK and PROJCALCIRR / MIRR / PAYBACK.',
    detail: 'The three PROJSET commands set the options and the three PROJCALC commands calculate. They run over the same settings object the dialog edits, so a command and a click give the same result. The PRD gives the signatures and the 11 PROJSETCOST keys but not the value domains; the readings are SchedMate\'s and are stated in the dialog.',
    source: G + 'financeCommands.js (COST_KEYS, defaultSettings, parseCommands, runCommands)',
    pic: flow('Command equals click', ['PROJSETCOST ...', 'PROJCALCIRR'], ['Same settings object', 'as the dialog'], ['Same result', 'IRR, MIRR, payback'], 'one set of settings') },

  { id: 'ws-f51-f75-f74-screen', name: 'F74 Users, access rights, notifications and chat (window, Alt+U)', kind: 'screen',
    summary: 'The organisation of the open project: users, rights, invitations, notices, chat and audit.',
    detail: 'Eleven tabs: Users, Access rights, Groups, Viewer mode, Invitations, Notifications, Security, Chat, Audit log, Commands and Team. The organisation lives in ext.F74.org of the project, so it travels with every saved version. All rules are in logic/access.js and every function returns a new organisation. Commands whose contract does not exist yet stay disabled, with the reason. Hotkey Alt+U. Tests: test-ws-c11.mjs and test-ws-c11-server.mjs.',
    source: W + 'F74Window.jsx, ' + G + 'access.js, ' + S + 'test-ws-c11.mjs',
    pic: tabs('F74 tabs', ['Users', 'Access', 'Viewer', 'Invites', 'Notify', 'Security', 'Chat', 'Audit'], 'organisation kept in ext.F74.org') },
  { id: 'ws-f51-f75-f74-access', name: 'Access matrix: user x WBS node x field group', kind: 'engine',
    summary: 'Rights are none, read or write; the most specific grant wins.',
    detail: 'A right is user x WBS node x field group giving none, read or write. The most specific grant wins: an exact node beats "*", an exact group beats "*", and a later grant beats an earlier one. Roles set the base level (ROLES, ROLE_LEVEL). The Groups tab edits user groups and their grants per node and field group (COL-002).',
    source: G + 'access.js (GROUPS, LEVELS, ROLES, ROLE_LEVEL), app/src/workspace/windows/F74Team.jsx',
    pic: table('Access matrix', ['User', 'Node', 'Group', 'Right'], [['Ana', '*', 'dates', 'read'], ['Ana', 'Civil', 'dates', 'write'], ['Bo', '*', 'cost', 'none']], 1, 'exact node beats *') },
  { id: 'ws-f51-f75-f74-viewer', name: 'Viewer mode', kind: 'ui',
    summary: 'A viewer sees a read-only banner and controls that change the schedule are disabled with the reason.',
    detail: 'viewerMode.js makes the role store (projects/role.js) decide app-wide: a viewer sees a read-only banner and the header controls that change or publish the schedule are disabled, each with the reason as its title. "View as" lets an admin see the app as a named viewer without signing out. The tab also shows the 404 / 403 answers the hosted API gives.',
    source: G + 'viewerMode.js (isViewOnly, VIEW_ONLY_CONTROLS, viewerBanner), ' + W + 'F74Window.jsx',
    pic: flow('Viewer sees a read-only app', ['Role: viewer', 'or View as'], ['Banner + disabled controls', 'reason in the title'], ['Read-only app', 'no change or publish'], 'enforced app-wide') },
  { id: 'ws-f51-f75-f74-notify', name: 'Notifications with confirmation, invitations and notice rules', kind: 'ui',
    summary: 'A preview needs a confirmation before anything is logged as sent; start / finish rules make pending notices.',
    detail: 'The notification preview needs a confirmation before anything is logged as sent. Invitations by e-mail and the users table (edit addresses, notify flags and distribution stamps) are edited in the window, and start / finish notice rules make pending notices from the plan (F74Notices.jsx). A field commits on blur, so one edit is one version and one audit row, and a refused value goes back to the stored one.',
    source: 'app/src/workspace/windows/F74Notices.jsx, ' + G + 'access.js, ' + W + 'F74Window.jsx',
    pic: flow('Notification needs a confirm', ['Notice rule', 'start / finish'], ['Preview', 'confirm required'], ['Logged as sent', 'audit row'], 'nothing is logged before confirmation') },
  { id: 'ws-f51-f75-f74-crypt', name: 'Export encryption (passphrase)', kind: 'io',
    summary: 'Optional AES-GCM 256 encryption of exports with a session-only passphrase.',
    detail: 'exportCrypt.js derives the key with PBKDF2-SHA-256 from the passphrase and a random salt (WebCrypto, no dependency) and encrypts with AES-GCM 256. The passphrase has at least 8 characters, is kept only in memory for the session and is never written to storage, a project, a version or an audit row; only the envelope (salt, iv, ciphertext) leaves.',
    source: G + 'exportCrypt.js (checkPassphrase, setPassphrase, clearPassphrase, hasPassphrase, isEnvelope)',
    pic: flow('Encrypted export', ['Export file', 'passphrase 8+ chars'], ['PBKDF2 + AES-GCM', 'salt and iv'], ['Envelope', 'passphrase not stored'], 'WebCrypto, no dependency') },
  { id: 'ws-f51-f75-f74-team', name: 'Team: presence, access requests and comments', kind: 'ui',
    summary: 'Who has the schedule open, access requests an owner decides, and comments with replies.',
    detail: 'The Team tab uses the organisation on the SchedMate server (logic/collab.js): who has the schedule open now and a notice when the stored version was saved again (COL-001), access requests an owner approves or refuses and the form that asks for access (COL-004), and comments on the schedule, an activity or an agent chat with replies and delete (COL-006). Signed out, only the ask form works. The client never throws: no server gives status 0 with the reason.',
    source: 'app/src/workspace/windows/F74Team.jsx, ' + G + 'collab.js (orgRequest, collabClient)',
    pic: flow('Ask for access', ['Ask form', 'signed-out works'], ['Owner decides', 'approve or refuse'], ['Member', 'rights apply'], 'needs a server membership for the rest') },
  { id: 'ws-f51-f75-f74-chat', name: 'Chat threads and audit log', kind: 'ui',
    summary: 'Chat threads are off by default; every change leaves an audit row.',
    detail: 'Chat threads are off by default and are switched on per organisation. The audit log is append-only and lists who did what. The Commands tab lists the commands that stay disabled until their contract exists. This is a text and table screen, so there is no picture (text only).',
    source: G + 'access.js, ' + W + 'F74Window.jsx', pic: null },

  { id: 'ws-f51-f75-f75-screen', name: 'F75 Portfolio (window, Alt+P)', kind: 'screen',
    summary: 'A programme of projects: Gantt, hierarchy, links, levelling, dashboard, report and commands.',
    detail: 'Tabs: Projects Gantt, Hierarchy, Links and levelling, Dashboard, Report and Commands; hotkey Alt+P. The programme (members, PBS, links, priorities, toggle) lives in ext.F75 and every figure is recomputed from the members on each render; a member project is only READ here and never changed. A failed read keeps a row, and every figure cites its version and data date. Tests: test-ws-c11.mjs.',
    source: W + 'F75Window.jsx, ' + G + 'portfolio.js, ' + G + 'portfolioDemo.js, ' + S + 'test-ws-c11.mjs',
    pic: tabs('F75 tabs', ['Gantt', 'Hierarchy', 'Links', 'Dashboard', 'Report', 'Commands'], 'members are read, never changed') },
  { id: 'ws-f51-f75-f75-gantt', name: 'Projects Gantt and aggregate dashboard', kind: 'ui',
    summary: 'One bar per project with milestone markers, and totals over the members.',
    detail: 'readFacts returns for each member its version, data date, start, finish, makespan, cost, load, progress, health and milestones, or a status that says why the read failed. The Gantt draws one bar per project with milestone markers and offers a table view; the dashboard aggregates the figures. The demo "Riverside programme" is built from the engine\'s own sample projects (no client data), with one member whose version file cannot be read.',
    source: G + 'portfolio.js (readFacts, healthOf), ' + G + 'portfolioDemo.js (demoProgramme), ' + W + 'F75Window.jsx',
    pic: gantt('Projects Gantt', [['Depot', 100, 260, 'solid'], ['Road', 200, 120, 'hot'], ['Landscape', 330, 150, 'solid'], ['Unreadable', 100, 40, 'off']], 1, 0, 'one bar per project; a failed read keeps its row') },
  { id: 'ws-f51-f75-f75-links', name: 'PBS hierarchy, cross-project links and shared levelling', kind: 'engine',
    summary: 'PBS of any depth, links between projects, priorities and a shared-resource levelling.',
    detail: 'The Hierarchy tab holds the PBS of any depth. The Links and levelling tab holds cross-project links and priorities and shows shared levelling across members. The numbers are computed from the members\' schedules; the members themselves are not edited.',
    source: G + 'portfolio.js, ' + W + 'F75Window.jsx',
    pic: tree('PBS hierarchy', 'Programme', ['Depot', 'Road works', 'Landscape'], 'cross-project links and priorities') },
  { id: 'ws-f51-f75-f75-commands', name: 'Portfolio report and commands', kind: 'cmd',
    summary: 'CSV and print report; portfolio commands only report.',
    detail: 'The Report tab writes a CSV and a print page. The Commands tab lists the portfolio commands (from the cmdRegistry), which only report: a member project is READ here and never changed. The picture shows the order of steps, not real figures.',
    source: G + 'portfolio.js, ' + G + 'cmdRegistry.js, ' + W + 'F75Window.jsx',
    pic: flow('Portfolio report', ['Members', 'read only'], ['Aggregate', 'cites version + data date'], ['CSV or print page', 'no member edited'], 'commands only report') },
];

export const FEATURES = [...P1, ...P2, ...P3];
