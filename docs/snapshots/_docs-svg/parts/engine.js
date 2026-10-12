// docs-svg part: engine area (engines, analysis, views of the plan, import / export).
// Pictures use only the host classes (.viz .box .hot .solid .off .warn .dot .ln .acc .ring .scan, text .m .l .b .a .w .s .mono).
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const R = (x, y, w, h, c = 'box', rx = 6, i = '') => `<rect class="${c}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}">${i}</rect>`;
const C = (x, y, r, c = 'box', i = '') => `<circle class="${c}" cx="${x}" cy="${y}" r="${r}">${i}</circle>`;
const T = (x, y, t, c = '') => `<text x="${x}" y="${y}" class="${c}">${esc(t)}</text>`;
const L = (x1, y1, x2, y2, c = 'ln', m = false) => `<line class="${c}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"${m ? ' marker-end="url(#ah)"' : ''}/>`;
const P = (d, c = 'ln', i = '', m = false) => `<path class="${c}" d="${d}"${m ? ' marker-end="url(#ah)"' : ''}>${i}</path>`;
const SV = (h, label, inner) => `<svg class="viz" viewBox="0 0 640 ${h}" role="img" aria-label="${esc(label)}"><defs><marker id="ah" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path class="solid" d="M0,0 L8,4 L0,8 z"/></marker></defs>${inner}</svg>`;
const an = (A, s) => (A ? s : '');
// SMIL: evenly spaced keyTimes, always 0 .. 1, never decreasing. The base attribute of the element is the finished state.
const mv = (A, attr, vals, dur = 5) => an(A, `<animate attributeName="${attr}" values="${vals.join(';')}" keyTimes="${vals.map((_, i) => +(i / (vals.length - 1)).toFixed(3)).join(';')}" dur="${dur}s" repeatCount="indefinite"/>`);
const blink = (A, dur = 2) => mv(A, 'opacity', [1, 0.45, 1], dur);
// input -> change -> result: three boxes with a moving dot; k = [title, sub] per box, foot = one line under the row
const flow3 = (A, label, a, b, c, foot) => SV(150, label,
  R(14, 26, 170, 62, 'box') + T(99, 54, a[0], 'b') + T(99, 72, a[1], 'm') +
  R(235, 26, 170, 62, 'hot') + T(320, 54, b[0], 'b') + T(320, 72, b[1], 'm') +
  R(456, 26, 170, 62, 'box') + T(541, 54, c[0], 'b') + T(541, 72, c[1], 'm') +
  L(186, 57, 233, 57, 'ln', true) + L(407, 57, 454, 57, 'ln', true) +
  an(A, `<circle class="dot" r="4"><animateMotion dur="4s" repeatCount="indefinite" path="M186,57 L454,57"/></circle>`) +
  T(320, 124, foot, 'm'));

export const AREA = {
  id: 'engine',
  title: 'Engines and analysis',
  blurb: 'The scheduling maths behind every screen: the day-grid AIRL and ARCL engines, CPM, drag, the Spider minute CPM with its float set, levelling and parity gate, the P6 profile, the Gantt and Timeline views, Monte Carlo risk, forensic delay analysis, and the import and export of XER, Excel, Spider JSON, .sprj and PSPLIB files. Every number a view shows comes from one of these modules, and each has a self-test suite.',
};

export const FEATURES = [
  // ------------------------------------------------------------------ day-grid engine
  {
    id: 'engine-airl-placement', name: 'AIRL serial placement', kind: 'engine',
    summary: 'Takes activities in priority order and gives each the earliest start where its resources are free.',
    detail: 'AIRL (Activity Iteration Resource Leveling) is the core of src/engine/engine.js. The loop is verbatim from the method: go down the priority list to the first unscheduled task whose predecessors are all placed, find the earliest start precedence allows, push it later until every resource it needs is available for its whole run, repeat. Time is an integer day grid (day 0 = project start); an activity of d working days occupies the first d working days of its own calendar and its finish is exclusive. Completed and in-progress work is pre-placed at its actuals, not-started work never starts before the data date, constraints push the start like in the CPM, LOE activities are placed last and use no resources. A plain project (no status, constraints or LOE) behaves exactly as the classic method; ARCL must equal AIRL on such a project (test:arcl). Tests: npm run test:engine, test:progress.',
    source: 'app/src/engine/engine.js, app/scripts/test-engine.mjs, app/scripts/test-progress.mjs',
    pic: (A) => SV(150, 'AIRL pushes a task later until its resource is free',
      R(14, 14, 118, 112, 'box') + T(73, 34, 'Priority list', 'm') + T(73, 60, '1 · A', 'l') + T(73, 80, '2 · B', 'l') + T(73, 100, '3 · C', 'l') +
      L(160, 118, 620, 118) + T(390, 140, 'time (days), one resource', 'm') +
      R(170, 26, 130, 22, 'solid', 5) + T(235, 41, 'A', 'w') +
      R(170, 56, 130, 22, 'off', 5) + T(235, 71, 'C (other resource)', 'm') +
      R(300, 86, 130, 22, 'hot', 5, mv(A, 'x', [170, 170, 300, 300], 6)) + T(365, 101, 'B waits for A', 'b') +
      L(300, 40, 300, 110, 'acc')),
  },
  {
    id: 'engine-search', name: 'Memetic order search', kind: 'engine',
    summary: 'Searches the order of the priority list; the best order always replays through plain airl().',
    detail: 'createOptimizer (engine.js) searches orderings of the priority list. On a classic RCPSP (isFastProject: unit grid, no calendars or exotic links) it uses a fast memetic genetic algorithm with double justification; otherwise a legacy annealing optimizer, which also handles other objectives (cost, idle, peak) through the objective builder. One seeded RNG (mulberry32) drives everything, so the same dataset, seed and budget give the identical schedule. The search starts from a warm best-known order (stored per project signature in localStorage and public/best-order-227.json) and never regresses below it. Invariants kept green by test:engine: j301_1 has CPM 38 and the search must reach the optimum 43; j12051_2 replays its stored order to exactly 227 d; the best order from any optimizer replays identically through airl(project, order).',
    source: 'app/src/engine/engine.js, app/src/analysis/optimize/objective.js, app/scripts/test-engine.mjs, app/scripts/bench-psplib.mjs',
    pic: (A) => SV(150, 'Search lowers the makespan until the optimum 43',
      L(50, 18, 50, 112) + L(50, 112, 610, 112) + L(50, 96, 610, 96, 'off') + T(580, 90, 'optimum 43', 'm') +
      T(330, 134, 'evaluations (fixed seed, fixed budget)', 'm') +
      P('M50,30 L130,30 L130,48 L230,48 L230,66 L350,66 L350,82 L470,82 L470,96 L600,96', 'acc') +
      C(50, 30, 5, 'dot', an(A, '<animateMotion dur="6s" repeatCount="indefinite" path="M0,0 L80,0 L80,18 L180,18 L180,36 L300,36 L300,52 L420,52 L420,66 L550,66"/>'))),
  },
  {
    id: 'engine-priority-rules', name: 'Priority rules (makeOrder)', kind: 'engine',
    summary: 'Six rules turn the CPM into a first priority list: LST, LFT, SLK, ES, MTS and a seeded random.',
    detail: 'makeOrder(project, rule, seed) sorts the activities by a key taken from the CPM: LST (latest start, the default), LFT (latest finish), SLK (total float), ES (earliest start), MTS (most total successors, ties by LST) or RND (seeded random). Ties break by earliest start, then by id, so the list is deterministic. The order is the starting point of every search and of the drag table in AIRL mode. The agent, the Simulate tour and the Search settings popover let the user pick the rule. It throws if the logic has a cycle (cpmOrThrow).',
    source: 'app/src/engine/engine.js, app/src/views/SimulateTab.jsx',
    pic: (A) => SV(130, 'Rule LST turns the CPM into an ordered list',
      ['LST', 'LFT', 'SLK', 'ES', 'MTS', 'RND'].map((t, i) => R(16 + i * 66, 20, 60, 30, i === 0 ? 'hot' : 'box', 6, i === 0 ? blink(A) : '') + T(46 + i * 66, 40, t, i === 0 ? 'b' : 'm')).join('') +
      L(46, 54, 46, 78, 'acc', true) + R(16, 82, 396, 30, 'box') + T(214, 102, 'order: smallest latest start first, ties by ES then id', 'm') +
      R(450, 20, 176, 92, 'box') + T(538, 44, 'CPM (solveCPM)', 'b') + T(538, 64, 'LS, LF, TF, ES', 'm') + T(538, 84, 'feed the key', 'm')),
  },
  {
    id: 'engine-cpm-daygrid', name: 'Day-grid CPM (solveCPM)', kind: 'engine',
    summary: 'Forward and backward pass with FS, SS, FF, SF links, lags and working calendars.',
    detail: 'solveCPM is the trusted day-grid critical path method. It handles the four link types with lags counted on the predecessor calendar, per-activity calendars (weekly pattern plus holiday exceptions), and optional P6 semantics: activity status, constraints, level-of-effort and out-of-sequence handling (retained logic by default, or progress override where remaining work starts at the data date). It returns early and late dates, total float, the critical set and the project makespan in elapsed and working days, and it reports a cycle with the path (cycleMessage) instead of looping. durOverride lets callers re-solve with changed durations, which is how drag, crash and Monte Carlo work. The engine is treated as trusted math: it changes only with a failing test. Tests: test:engine, test:cpm-float-calendars.',
    source: 'app/src/engine/engine.js, app/scripts/test-engine.mjs, app/scripts/test-cpm-float-calendars.mjs',
    pic: (A) => SV(150, 'Forward pass places B after A, SS link starts C with A, float tail shows slack',
      R(40, 22, 150, 24, 'solid', 5) + T(115, 38, 'A', 'w') +
      R(190, 56, 190, 24, 'solid', 5) + T(285, 72, 'B  (FS + lag)', 'w') +
      R(80, 90, 150, 24, 'box', 5) + T(155, 106, 'C  (SS from A)', 'm') +
      R(230, 90, 150, 24, 'off', 5, mv(A, 'width', [10, 150, 150], 4)) + T(305, 106, 'float', 'm') +
      L(190, 46, 190, 56, 'acc') + L(40, 46, 80, 90, 'acc', true) +
      L(380, 118, 380, 130, 'ln') + T(380, 144, 'finish', 'm')),
  },
  {
    id: 'engine-float-working-days', name: 'Float in working days', kind: 'engine',
    summary: 'Total float and the critical flag count WORKING days of the activity\'s own calendar, never elapsed days.',
    detail: 'The grid keeps early starts unsnapped: the successor of a Friday finish has ES on Saturday while it really starts on Monday, so a plain "to minus from" would count the weekend as float. solveCPM therefore measures float with floatWd, the difference of working-day indices on the activity\'s own calendar (the way P6 and Spider do). On continuous calendars the numbers are byte-identical to the old elapsed-day maths. The same rule feeds the Gantt float tails, the critical colouring and the DCMA float checks. Tests: npm run test:cpm-float-calendars.',
    source: 'app/src/engine/engine.js, app/scripts/test-cpm-float-calendars.mjs',
    pic: (A) => SV(130, 'A weekend between early and late dates is not float',
      ['Fri', 'Sat', 'Sun', 'Mon'].map((d, i) => R(120 + i * 100, 22, 96, 36, i === 1 || i === 2 ? 'off' : 'box', 4) + T(168 + i * 100, 45, d, 'm')).join('') +
      R(124, 68, 392, 16, 'hot', 8, mv(A, 'width', [96, 392, 392], 4)) + T(320, 108, 'elapsed: 3 days   working: 1 day', 'b') +
      T(70, 80, 'float', 'm')),
  },
  {
    id: 'engine-p6-status-constraints', name: 'Status, constraints and LOE', kind: 'engine',
    summary: 'Complete and in-progress work, nine constraint types and level-of-effort follow P6 rules in the day grid.',
    detail: 'Optional fields on the project and its activities switch on P6 semantics without touching a plain project: project.dataDate, status NotStart / Active / Complete with actStart, actFinish and remain, constraints cstr / cstr2 of type SNET, SNLT, FNET, FNLT, SO, FO, MSO, MFO or ALAP, and kind LOE (spans its FS/SS predecessors to its FF/SF successors, never drives, uses no resources and is outside the critical set). A completed activity is frozen at its actuals; an Active one keeps its start and schedules the remaining work from max(data date, retained logic). Un-interruptible activities (continuous work) keep their working days in a row. The P6 mapping table is in io/README-xer.md; tests are test:progress and test:xer.',
    source: 'app/src/engine/engine.js, app/src/io/README-xer.md, app/scripts/test-progress.mjs',
    pic: (A) => SV(150, 'Done work frozen, active work reschedules after the data date, SNET holds a start',
      L(300, 12, 300, 130, 'acc') + T(300, 144, 'data date', 'a') +
      R(30, 22, 230, 20, 'solid', 5) + T(145, 36, 'Complete (frozen)', 'w') +
      R(150, 52, 150, 20, 'solid', 5) + R(300, 52, 150, 20, 'hot', 5, mv(A, 'width', [70, 150, 150], 4)) + T(375, 66, 'remaining', 'b') +
      R(400, 82, 150, 20, 'box', 5) + P('M400,76 L408,82 L400,88 L392,82 z', 'warn') + T(480, 96, 'SNET holds start', 'm') +
      R(150, 108, 400, 12, 'off', 6) + T(350, 119, 'LOE', 'm')),
  },
  {
    id: 'engine-validate', name: 'Project validation', kind: 'engine',
    summary: 'One pure check before the engine sees a project: errors stop the edit, warnings are shown.',
    detail: 'validateProject reads a day-grid project and never changes it. Errors are things that would crash, loop or compute a wrong plan silently (no activity list, a bad horizon, a cycle); warnings mean the engine runs but part of the input is ignored or clipped (an unknown link, a demand above capacity, a horizon too short). Each issue is {code, id, message}; each list is capped at 200 so a column of 100,000 bad cells cannot become 100,000 messages, and the counts stay exact. It is called by state/commit.js on every edit, by state/io.js for the import summary, and by agent/scheduleApi.js and projects/planApi.js. findCycle / cycleMessage in engine.js give the loop path.',
    source: 'app/src/engine/validate.js, app/src/engine/engine.js, app/scripts/test-engine-guards.mjs',
    pic: (A) => SV(150, 'A loop in the logic is an error; an unknown link only a warning',
      C(110, 60, 24, 'box') + T(110, 65, 'A') + C(230, 60, 24, 'box') + T(230, 65, 'B') + C(170, 108, 24, 'box') + T(170, 113, 'C') +
      L(134, 60, 206, 60, 'acc', true) + P('M218,80 L186,92', 'acc', '', true) + P('M156,90 L116,78', 'acc', '', true) +
      R(300, 36, 140, 30, 'warn', 6, blink(A)) + T(370, 56, 'error: cycle', 'w') +
      R(300, 80, 140, 30, 'box') + T(370, 100, 'warning: unknown link', 'm') +
      R(470, 36, 150, 74, 'hot') + T(545, 62, 'edit refused', 'b') + T(545, 82, 'or flagged', 'm')),
  },
  {
    id: 'engine-self-tests', name: 'Engine self-tests and invariants', kind: 'engine',
    summary: 'Built-in tests pin the numbers that must never change.',
    detail: 'runSelfTests() in engine.js returns {id, name, pass, expected, got, ms} rows that the Validation tab lists. Pinned invariants: j301_1 CPM 38 with optimum 43; j12051_2 stored order replays to 227 d (PlanLab AIRL reference: P6 312, Spider 249, PlanLab 227; the engine reaches 226 d via a warm-started search); drag on the four-activity sample A=3 B=3 C=2 D=0, reverse-path drag -5 and a calendar drag 3 greater than the duration 2. Datasets come from buildConstruction, buildJ30, buildJ120 and the drag builders. npm run test:engine runs them plus the j30 optimum and j12051_2 replay, and must stay green; npm test is the fast gate over the must-stay-green suites.',
    source: 'app/src/engine/engine.js, app/scripts/test-engine.mjs, app/src/views/ValidationTab.jsx',
    pic: (A) => SV(130, 'Four pinned results that must stay exact',
      [['j301_1', 'optimum 43'], ['j12051_2', 'replay 227 d'], ['drag fig1', 'A3 B3 C2 D0'], ['replay', 'airl(order)']].map((t, i) => R(14 + i * 156, 26, 148, 62, 'box', 8, blink(A, 2 + i * 0.4)) + T(88 + i * 156, 52, t[0], 'b') + T(88 + i * 156, 72, t[1], 'm')).join('') +
      T(320, 116, 'pass = green, any change fails the gate', 'm')),
  },
  // ------------------------------------------------------------------ ARCL
  {
    id: 'engine-arcl-domain', name: 'ARCL domain modules', kind: 'engine',
    summary: 'Time windows, urgency, skills and sequence-dependent setups enforced inside the placement.',
    detail: 'ARCL (Adaptive Resource Constraint Leveling, src/engine/arcl.js) extends the AIRL core with optional project.domain data: timeWindows {actId: {release, due}} (day indices, due exclusive), urgency {actId: 1..3} (3 = emergency), skills {resources, needs} checked by skillCheck, and setupTimes [{res, from, to, dur}] for changeovers. arclPlace enforces them natively and reports due-date violations. With no domain data arclPlace must equal airl, which test:arcl asserts. Surgery and Job-shop demo datasets (buildSurgery, buildManufacturing) show the two non-construction classes. Thesis reference values are kept in REFERENCES.',
    source: 'app/src/engine/arcl.js, app/scripts/test-arcl.mjs',
    pic: (A) => SV(150, 'A task is placed only inside its release-due window',
      R(190, 24, 280, 90, 'off', 8) + T(330, 20, 'time window: release to due', 'm') +
      R(190, 50, 90, 24, 'solid', 5, mv(A, 'x', [120, 190, 190], 4)) + T(235, 66, 'task', 'w') +
      R(300, 84, 90, 24, 'hot', 5) + T(345, 100, 'setup 1 d', 'b') +
      L(190, 22, 190, 118, 'acc') + L(470, 22, 470, 118, 'acc') + T(190, 136, 'release', 'm') + T(470, 136, 'due', 'm')),
  },
  {
    id: 'engine-arcl-adaptive', name: 'ARCL adaptive search', kind: 'engine',
    summary: 'Learns priority-feature weights and picks its own move mix per instance.',
    detail: 'The general-path ARCL optimizer (createARCL) has two adaptive layers. First, the priority of an activity is a composite score of normalised features (FEATURES: latest start, total float, duration, resource load, successor weight, urgency, ...), and a distribution over weight vectors is re-fit each generation to the elite candidates, cross-entropy style. Second, move operators earn credit for improvement and are chosen by UCB1. The returned object has the same shape the App consumes from createOptimizer (step, best, cur, iter), objective time only: score = makespan + 8 times the total due-date miss. Fixed seed, deterministic. Test: test:arcl.',
    source: 'app/src/engine/arcl.js, app/scripts/test-arcl.mjs',
    pic: (A) => SV(150, 'Weights are re-fit to the elite orders; operators earn credit',
      ['LST', 'SLK', 'DUR'].map((t, i) => T(34, 38 + i * 30, t, 'l m') + R(70, 26 + i * 30, [150, 90, 120][i], 18, 'solid', 5, mv(A, 'width', [60, [150, 90, 120][i], [150, 90, 120][i]], 5))).join('') +
      L(250, 62, 300, 62, 'acc', true) + R(304, 34, 150, 56, 'hot') + T(379, 58, 'elite orders', 'b') + T(379, 76, 'refit mean and sigma', 'm') +
      R(486, 20, 140, 28, 'box') + T(556, 39, 'op 1  UCB1', 'm') + R(486, 56, 140, 28, 'solid', 6, blink(A)) + T(556, 75, 'op 2  chosen', 'w') + R(486, 92, 140, 28, 'box') + T(556, 111, 'op 3', 'm')),
  },
  {
    id: 'engine-arcl-detect', name: 'Problem-class detection', kind: 'engine',
    summary: 'detectClass routes classic RCPSP to the fast optimizer and domain problems to ARCL.',
    detail: 'Phase 0 of ARCL classifies the instance and returns {cls, strategy, traits}. Classic unit-grid RCPSP with 60 or more activities and no time windows or setups goes to the fast memetic GA with double justification (PSPLIB-class, large or small); a project with domain.kind surgery or manufacturing gets urgency-seeded or setup-aware placement with an annealed ordering search; everything else is a generalized RCPSP (calendars, lags) solved by ARCL placement and simulated annealing. The traits list (activity and resource counts, link kinds and lags, calendar constraints, windows, urgency, skills, setups) is shown to the user. createSolver wraps the choice.',
    source: 'app/src/engine/arcl.js, app/scripts/test-arcl.mjs',
    pic: (A) => SV(150, 'The instance traits pick the search strategy',
      R(14, 46, 130, 56, 'box') + T(79, 70, 'Project', 'b') + T(79, 88, 'traits', 'm') +
      P('M214,74 L254,44 L294,74 L254,104 z', 'hot', blink(A)) + T(254, 79, 'class', 'b') + L(146, 74, 212, 74, 'ln', true) +
      L(294, 74, 360, 28) + L(294, 74, 360, 74) + L(294, 74, 360, 120) +
      R(364, 14, 262, 28, 'box') + T(495, 33, 'fast memetic GA (RCPSP)', 'm') +
      R(364, 60, 262, 28, 'box') + T(495, 79, 'ARCL + annealing (calendars, lags)', 'm') +
      R(364, 106, 262, 28, 'box') + T(495, 125, 'urgency / setup aware (domain)', 'm')),
  },
  // ------------------------------------------------------------------ drag, crash
  {
    id: 'engine-drag-removal', name: 'Removal drag', kind: 'engine',
    summary: 'Set an activity to zero duration, re-solve, and the finish moves earlier by its drag.',
    detail: 'computeDragTable (engine.js) follows the PlanLab method: for each activity with a positive duration, override its duration to 0, re-solve, and the drag is the difference in project duration, reported in elapsed days and working days (dragWd), plus dragCost = dragWd times dayCost. Mode cpm solves pure logic; mode airl re-places with the same priority order so resource-constrained drag shows. Rows are sorted by drag, then id, and carry the float. The Drag Lab tab and the F06 review window present the table. Drag is removal drag, not the capped "slack-limited" figure: reverse paths can be negative and a calendar drag can exceed the duration, both pinned in the self-tests.',
    source: 'app/src/engine/engine.js, app/src/views/DragLabTab.jsx, app/src/workspace/windows/F06Window.jsx',
    pic: (A) => SV(150, 'Remove X, the finish line moves earlier by the drag',
      R(30, 22, 120, 22, 'solid', 5) + T(90, 37, 'W', 'w') +
      R(150, 22, 160, 22, 'off', 5) + T(230, 37, 'X', 'm') +
      R(150, 22, 4, 22, 'hot', 2, mv(A, 'width', [160, 4, 4, 160], 6)) +
      R(154, 52, 120, 22, 'solid', 5, mv(A, 'x', [310, 154, 154, 310], 6)) + T(214, 67, 'Y', 'w') +
      L(274, 12, 274, 120, 'acc') + T(274, 134, 'finish after', 'm') +
      L(430, 12, 430, 120, 'ln') + T(430, 134, 'finish before', 'm') +
      R(300, 84, 128, 28, 'box') + T(364, 103, 'drag = 4 d (example)', 'b')),
  },
  {
    id: 'engine-drag-invariants', name: 'Drag modes and pinned cases', kind: 'engine',
    summary: 'CPM drag versus AIRL drag, reverse paths and calendar drag are all pinned by tests.',
    detail: 'Three small builders pin the drag rules: buildDragFig1 (A=3 B=3 C=2 D=0, so a parallel branch D drags nothing), buildDragReverse (the reverse-path drag is -5, i.e. removing the activity makes the finish later) and buildDragCalendar (the drag of an activity on a weekend-working calendar is 3 days against a duration of 2). computeDragTable(mode: "airl") re-solves with the AIRL order so resource conflicts count as drag; in cpm mode critical means "on the CPM critical set", in airl mode "drag greater than zero". They run inside runSelfTests and the Validation tab.',
    source: 'app/src/engine/engine.js, app/scripts/test-engine.mjs',
    pic: (A) => SV(130, 'Three cases the tests keep exact',
      [['fig1', 'A3 B3 C2 D0'], ['reverse path', 'drag -5'], ['calendar', 'drag 3 > dur 2']].map((t, i) => R(16 + i * 208, 24, 196, 66, i === 1 ? 'warn' : 'box', 8, blink(A, 2 + i * 0.5)) + T(114 + i * 208, 52, t[0], i === 1 ? 'w' : 'b') + T(114 + i * 208, 72, t[1], i === 1 ? 'w' : 'm')).join('') +
      T(320, 116, 'removal drag is signed and not capped at the duration', 'm')),
  },
  {
    id: 'engine-crash-whatif', name: 'Crash what-if', kind: 'engine',
    summary: 'Cut one activity, re-solve, and see time saving plus penalty saving minus crash cost.',
    detail: 'crashWhatIf(project, actId, cut) works on an activity with a crash record {maxCut, costPerDay}. The cut is clamped to min(cut, maxCut, duration), the project is re-solved in AIRL (or CPM) mode, and the result reports the saved working and elapsed days, the time-cost saving, the penalty saving, the crash cost (cut times costPerDay) and the net payoff = time saving + penalty saving - crash cost. A negative net says the crash does not pay. Used by the agent crash_advice query and the Time-Cost screens.',
    source: 'app/src/engine/engine.js, app/src/analysis/timecost/crash.js, app/scripts/test-crash.mjs',
    pic: (A) => SV(130, 'Net payoff of cutting an activity',
      R(16, 30, 100, 36, 'solid', 6, mv(A, 'width', [150, 100, 100, 150], 5)) + T(91, 53, 'cut 2 d', 'w') +
      R(206, 20, 130, 26, 'box') + T(271, 38, '+ time saving', 'm') + R(206, 54, 130, 26, 'box') + T(271, 72, '+ penalty saving', 'm') +
      R(206, 88, 130, 26, 'warn') + T(271, 106, '- crash cost', 'w') +
      L(340, 67, 400, 67, 'acc', true) + R(404, 40, 220, 54, 'hot') + T(514, 62, 'net payoff', 'b') + T(514, 80, '> 0: crashing pays', 'm')),
  },
  {
    id: 'engine-crash-curve', name: 'Time-cost crash curve', kind: 'screen',
    summary: 'Shortens the driving path step by step by minimum cuts and finds the least-cost point.',
    detail: 'The Time-Cost screens (analysis/timecost/crash.js, ported from the reference crash_curve.py) crash the project on the day-grid CPM. Candidates are the driving path to the indirect-end milestone, re-traced after every step; each step is a Phillips-Dessouky minimum cut over the zero-float event network so parallel paths are cut together and a crashed day may be given back when that is cheaper. Indirect saved = weekly indirect rate / 7 times the calendar days the end milestone moves; without the milestone or the rate the curve still runs to the finish but has no least-cost point. Screens: Crash, Candidates, Compare, Acceleration, Network (AON and AOA event graph), Playback. Test: test:crash, test:analysis-timecost.',
    source: 'app/src/analysis/timecost/crash.js, app/src/analysis/timecost/network.js, app/src/views/analysis/timecost/Crash.jsx, app/scripts/test-crash.mjs',
    pic: (A) => SV(150, 'Direct cost rises, indirect cost falls, total has a least-cost point',
      L(50, 18, 50, 116) + L(50, 116, 610, 116) +
      P('M60,100 Q250,100 420,56 T600,26', 'acc') + P('M60,30 Q250,50 420,90 T600,106', 'ln') +
      P('M60,48 Q250,34 360,60 T600,88', 'hot') +
      C(300, 46, 6, 'solid', mv(A, 'cx', [120, 300, 300], 5)) + T(300, 36, 'least cost', 'b') +
      T(560, 138, 'days saved', 'm') + T(110, 138, 'direct up / indirect down', 'm')),
  },
  {
    id: 'engine-acceleration', name: 'Acceleration plan', kind: 'screen',
    summary: 'Caps each remaining duration at 20 percent, prices the days saved against LD avoided, writes back to a copy of the XER.',
    detail: 'analysis/timecost/accel.js builds an acceleration plan: each measure is limited to 20 percent of the remaining duration (or the measure\'s own limit), the days saved are set against the contract variance and the price against the liquidated damages avoided (ldExposure). The write-back changes only TASK remaining durations in a copy of the original XER and adds one activity note per changed task (measure, cost, revision); logic, lags, constraints and every other line are untouched, and diffProjects verifies it. The Acceleration panel in the Time-Cost area shows the plan.',
    source: 'app/src/analysis/timecost/accel.js, app/src/analysis/timecost/costs.js, app/src/views/analysis/timecost/Acceleration.jsx, app/scripts/test-accel.mjs',
    pic: (A) => SV(130, 'Remaining duration is cut by at most one fifth',
      R(30, 28, 400, 26, 'solid', 5) + R(350, 28, 80, 26, 'hot', 5, mv(A, 'width', [80, 0, 0, 80], 5)) + T(390, 45, '20 % cap', 'b') +
      T(200, 45, 'remaining duration', 'w') +
      L(432, 41, 480, 41, 'acc', true) + R(484, 22, 142, 38, 'box') + T(555, 38, 'XER copy', 'b') + T(555, 54, 'only TASK remain', 'm') +
      T(320, 100, 'days saved vs contract variance, price vs LD avoided', 'm')),
  },
  // ------------------------------------------------------------------ Spider minute CPM
  {
    id: 'engine-calc-profiles', name: 'Calculation profiles: day, Spider, P6', kind: 'ui',
    summary: 'A per-version choice decides which engine\'s numbers every screen shows, and every export carries the stamp.',
    detail: 'state/spider.js decides which engine a screen reads. calcProfile() is "day" (the Solvarium day grid), "spider" (the Spider minute CPM, the default for a project with a Spider source) or "p6" (P6 options, the default for an XER). The choice is a carried per-version record (projects/spiderCalc.js, kind spider-calc) set from the header chip, the Search settings popover or the version properties. With the Spider profile the Gantt table, KPI strip, Dashboard, Data tab, DCMA (cpmForView) and the analysis CPM read spiderAnalysis(project), and the bars follow the Spider dates. calcStamp() puts the profile on every export. AIRL, engine.js and the agent are untouched. Tests: test:spider-app, test:spider-ui.',
    source: 'app/src/state/spider.js, app/src/projects/spiderCalc.js, app/src/analysis/parity/stamp.js, app/src/views/SpiderBits.jsx',
    pic: (A) => SV(130, 'One chip switches the engine behind every screen',
      ['Day grid', 'Spider', 'P6'].map((t, i) => R(30 + i * 110, 26, 100, 34, i === 1 ? 'solid' : 'box', 17, i === 1 ? blink(A) : '') + T(80 + i * 110, 48, t, i === 1 ? 'w' : 'm')).join('') +
      L(360, 43, 410, 43, 'acc', true) + R(414, 20, 212, 46, 'hot') + T(520, 41, 'Gantt, KPI, Dashboard,', 'b') + T(520, 57, 'Data, DCMA, exports', 'm') +
      T(320, 100, 'stamp on every export: profile, revision, parity', 'm')),
  },
  {
    id: 'engine-spider-cpm', name: 'Spider minute CPM', kind: 'engine',
    summary: 'A forward and backward pass to the minute on each activity\'s effective working calendar.',
    detail: 'analysis/parity/timeCpm.js solveTimeCpm runs a CPM to the minute (seconds or hours optional) beside the day-grid engine, which stays for levelling. With net.options.profile = "spider" (solveSpiderCpm) it follows Spider semantics: the effective calendar of an activity is its own calendar AND its assigned resources\' calendars (lunch shifts included), link lags are counted on the link\'s own calendar, hammocks never drive, StartDir becomes an early-start floor and FinDir a late-finish ceiling, SF free float is included and milestones settle. Moments are UTC wall-clock milliseconds; durations, lags and float are integer working units (net.unit ms). networkFromSpider builds the net from the Spider JSON. Tests: test:spider-minute-cpm (hand-computed synthetic cases in CI, plus the gate on the owner\'s exports through AIRL_SPIDER_DIR, skipped without them).',
    source: 'app/src/analysis/parity/timeCpm.js, app/src/analysis/parity/network.js, app/scripts/test-spider-minute-cpm.mjs',
    pic: (A) => SV(150, 'Work stops at the lunch break and resumes after it, to the minute',
      R(60, 30, 130, 26, 'box') + T(125, 47, 'morning shift', 'm') + R(190, 30, 40, 26, 'off') + T(210, 47, 'lunch', 'm') + R(230, 30, 130, 26, 'box') + T(295, 47, 'afternoon shift', 'm') +
      R(100, 72, 130, 24, 'solid', 5, mv(A, 'width', [60, 130, 130], 5)) + R(230, 72, 60, 24, 'solid', 5) + T(190, 88, '8 h task', 'w') +
      L(290, 60, 290, 110, 'acc') + T(290, 126, 'finish at 290: shift end rules', 'm') +
      R(420, 40, 200, 56, 'hot') + T(520, 64, 'unit = minute', 'b') + T(520, 82, 'start rolls, finish stays', 'm')),
  },
  {
    id: 'engine-spider-effective-calendar', name: 'Effective calendar', kind: 'engine',
    summary: 'The hours an activity can really work are the overlap of its calendar and its resources\' calendars.',
    detail: 'networkFromSpider (analysis/parity/network.js) reads the full Spider calendar model kept in meta.spiderCal (readSpiderCalendarModel: weeks, intra-day days, exceptions with repeat, resource calendars, assigns) and builds, per activity, an effective calendar by intersecting the shifts of the activity calendar with those of every assigned resource (intersectShifts). Total float and finish float use this effective calendar; free float, flex and super reserve use the activity\'s own plain calendar. The drag calendar defaults to the activity\'s own calendar without its resources. This is why a 16 h activity can last 16 h on a 7 h/day effective calendar yet drag in 8 h days.',
    source: 'app/src/analysis/parity/network.js, app/src/io/spider.js, app/scripts/test-spider-minute-cpm.mjs',
    pic: (A) => SV(130, 'Activity hours AND resource hours leave the effective hours',
      R(30, 22, 400, 20, 'box') + T(20, 36, 'activity', 'l m') + R(110, 54, 320, 20, 'box') + T(20, 68, 'crew', 'l m') +
      R(110, 22, 320, 52, 'hot', 6, blink(A, 3)) +
      R(110, 90, 320, 20, 'solid', 5) + T(270, 104, 'effective = overlap', 'w') +
      T(530, 60, 'AND, not OR', 'b') + T(530, 80, 'intersectShifts', 'm')),
  },
  {
    id: 'engine-spider-float-set', name: 'Spider float set', kind: 'engine',
    summary: 'Total, finish, free, super and flex float in hours and days, signed, from the early and late dates.',
    detail: 'analysis/parity/spiderFloats.js turns early and late dates plus the network into one row per activity, using definitions derived from the owner\'s real Spider exports. Total float = working time between ES and LS on the effective calendar (signed; Reserv = max(0, TF); days = TF / mean work day). Finish float = LF minus EF the same way. Free float = minimum over successor links of the plain-calendar gap, per link type (FS ES vs EF + lag, SS ES vs ES + lag, FF EF vs EF + lag, SF EF vs ES + lag). Also super reserve, FLEX start and finish, negative-float families, criticality, calendar days, and project and WBS duration as the union of working time. spiderExportFields renames the row to Spider\'s own field names. Rows keep working units plus *H hours and *D days. Test: test:spider-floats.',
    source: 'app/src/analysis/parity/spiderFloats.js, app/src/analysis/parity/api.js, app/scripts/test-spider-floats.mjs',
    pic: (A) => SV(150, 'The same early and late dates give different floats per definition',
      R(150, 22, 130, 20, 'solid', 5) + T(60, 36, 'early', 'l m') +
      R(280, 62, 130, 20, 'box', 5) + T(60, 76, 'late', 'l m') +
      R(280, 22, 130, 20, 'off', 5, mv(A, 'width', [0, 130, 130], 4)) + T(345, 36, 'total float', 'm') +
      R(280, 100, 70, 16, 'hot', 5, mv(A, 'width', [0, 70, 70], 4)) + T(60, 112, 'free float', 'l m') +
      L(150, 52, 150, 128) + L(410, 52, 410, 128) + T(480, 76, 'hours  |  days', 'b') + T(480, 96, 'signed, can be negative', 'm')),
  },
  {
    id: 'engine-spider-project-duration', name: 'Project duration as union of working time', kind: 'engine',
    summary: 'Duration counts only the working time while at least one activity is executing, each instant once.',
    detail: 'analysis/parity/spiderProject.js spiderProjectDuration (obsCont.DurPlan) is the union of every activity\'s working segments on its effective calendar between early start and early finish, hammocks included. It is not finish minus start: a gap between two activities is not counted, and a 7 h/day activity beside an 8 h/day one adds nothing while they overlap. This was settled on all 18 Spider exports of the owner (CPM and RSC; for example 283.4847 h for the 1 km road). The same file provides spiderFinishFloat and spiderCostRollup (obsCont.CostPlan against the sum of assignment plan costs). Nothing here changes a date.',
    source: 'app/src/analysis/parity/spiderProject.js, app/scripts/test-spider-golden.mjs',
    pic: (A) => SV(130, 'Overlap is counted once, the gap not at all',
      R(40, 22, 200, 22, 'solid', 5) + R(180, 52, 160, 22, 'solid', 5) + R(400, 22, 180, 22, 'solid', 5) +
      R(240, 88, 100, 14, 'off', 4) + T(290, 114, 'gap: not counted', 'm') +
      R(40, 88, 200, 14, 'hot', 4, mv(A, 'width', [0, 200, 200], 4)) +
      L(40, 80, 580, 80, 'ln') + T(490, 62, 'union = DurPlan', 'b')),
  },
  {
    id: 'engine-spider-drag', name: 'Spider activity drag', kind: 'engine',
    summary: 'Removal drag in hours on the Spider minute CPM, signed and not capped by the duration.',
    detail: 'analysis/parity/spiderDrag.js computeSpiderDrag(net, {calendar, only, adjust}) sets an activity\'s duration to 0, re-runs the Spider CPM and reports how much the project finish moves earlier (f_DRAGH / f_DRAGD of a withCPD export). The unit is the working hour of the drag calendar: the activity\'s own calendar (default, without its resources), the project calendar or clock hours (24h); days = hours / mean work day. Drag is signed: a removal can move the finish later (1 km road: snb -19.67 h). A volume lag scales with its reference and the duration adjustment (f_Adjusted stretch) is applied. Rules were settled on the owner\'s exports and are scored by the golden gate. Test: npm run test:spider-golden.',
    source: 'app/src/analysis/parity/spiderDrag.js, app/scripts/test-spider-golden.mjs, app/src/analysis/gantt/spiderCols.js',
    pic: (A) => SV(150, 'Remove the activity and the finish moves in hours of the drag calendar',
      R(30, 26, 160, 22, 'solid', 5) + R(190, 26, 150, 22, 'hot', 5, mv(A, 'width', [150, 2, 2, 150], 6)) + T(265, 41, 'activity', 'b') +
      R(30, 62, 310, 22, 'off', 5) + R(30, 62, 160, 22, 'solid', 5, mv(A, 'width', [310, 160, 160, 310], 6)) + T(110, 77, 'path after it', 'w') +
      L(340, 20, 340, 100, 'acc') + L(190, 20, 190, 100, 'ln') +
      R(380, 40, 240, 50, 'box') + T(500, 62, 'drag = 18 h (example)', 'b') + T(500, 80, '= 2.25 d of an 8 h calendar', 'm')),
  },
  {
    id: 'engine-spider-rsc', name: 'Spider resource-constrained scheduling', kind: 'engine',
    summary: 'Serial priority list that gives each activity the earliest resource-feasible start, on the minute net.',
    detail: 'analysis/parity/spiderRsc.js solveSpiderRsc levels a networkFromSpider net the way Spider RSC Advance does. Repeat: among activities whose logic predecessors are placed, take the best priority key [field value, higher Prior first, shorter duration, total float, order] and give it the earliest resource-feasible start; later activities fill earlier holes and never push a placed one. The start jumps to the finish of the blocking activity, and the blocker and resource are recorded. Demand = Number x Load / 100, crews expand to members, skill pools take the first allowed member that fits the whole duration, resources flagged f_UseInSched = No are unlimited, hammocks never drive. A backward pass on FS links gives resource-constrained late dates and total float (clamped at 0). A load that varies over time is not modelled (counted and warned by spiderVariableLoad). Tests: test:spider-rsc, test:spider-app.',
    source: 'app/src/analysis/parity/spiderRsc.js, app/src/analysis/parity/spiderLevel.js, app/scripts/test-spider-rsc.mjs',
    pic: (A) => SV(150, 'An activity jumps to the finish of the one blocking the resource',
      L(40, 100, 610, 100) + T(325, 132, 'time, one crane with capacity 1', 'm') +
      R(60, 54, 190, 32, 'solid', 6) + T(155, 74, 'A (higher key)', 'w') +
      R(250, 54, 160, 32, 'hot', 6, mv(A, 'x', [100, 250, 250], 5)) + T(330, 74, 'B waits', 'b') +
      R(250, 14, 160, 28, 'box') + T(330, 32, 'delay: crane, blocker A', 'm') +
      L(250, 44, 250, 54, 'acc')),
  },
  {
    id: 'engine-spider-rsc-links', name: 'Generated resource dependencies and delay reasons', kind: 'engine',
    summary: 'Every levelling names the resource and the activity that held each start.',
    detail: 'A run of solveSpiderRsc returns, per activity, the delay reason (the resource that held it and the activity that held it, or the logic link that fixed the start) and the generated finish-to-start resource dependencies blocker -> activity (Spider\'s f_ResourLink). runSpiderLevel / levelledForApp carry them to the screens: the Delay reason column, the resource-constrained float RC FLT (total float of the logic network PLUS the generated dependencies), and the F44 Levelling results window, where each dependency can be Disabled or Enabled (as flagged FS logic links on AIRL, as Spider\'s own resource links on a Spider project). The priority field values come from the CPM of the logic plus links the file already carries, so re-levelling a levelled file reproduces it. Tests: test:spider-rsc, test:spider-app.',
    source: 'app/src/analysis/parity/spiderRsc.js, app/src/analysis/parity/spiderLevel.js, app/src/workspace/windows/F44Window.jsx, app/src/workspace/logic/levelResults.js',
    pic: (A) => SV(130, 'A dashed dependency is generated from the blocker to the held activity',
      R(30, 36, 130, 30, 'solid', 6) + T(95, 56, 'Crane job', 'w') +
      R(300, 36, 130, 30, 'hot', 6) + T(365, 56, 'Lift 2', 'b') +
      P('M162,51 L296,51', 'acc', mv(A, 'opacity', [0.2, 1, 1], 3), true) + T(230, 40, 'resource link', 'm') +
      R(470, 28, 156, 46, 'box') + T(548, 48, 'Delay reason:', 'm') + T(548, 64, 'Crane (Crane job)', 'b') +
      T(320, 108, 'Disable / Enable each link in the Levelling results window', 'm')),
  },
  {
    id: 'engine-spider-optimize', name: 'Optimization pass and best of variants', kind: 'engine',
    summary: 'Solvarium\'s own search over priority orders on top of the exact Spider dispatch, always verified.',
    detail: 'Level variant "best" (bestOfDispatchVariants) tries every priority field x direction and keeps the shortest result: a deterministic stand-in for Spider\'s Optimization, labelled as ours. Variant "optimise" (analysis/parity/spiderOptimize.js) runs the AIRL-style annealing search over priority orders on the minute RSC kernel, seeded with the ten dispatch variants, with a fixed seed and evaluation count (never wall-clock), so every machine gets the same result and it is never longer than the best variant. The search only decides which eligible activity is placed next; every start still comes from Spider\'s rules, and verifySpiderSchedule re-checks calendars, precedence with lags, floors, capacity per segment and pool members before the plan is returned; a plan that fails is refused. Default stays "advance" (parity).',
    source: 'app/src/analysis/parity/spiderOptimize.js, app/src/analysis/parity/spiderRsc.js, app/src/analysis/parity/spiderLevel.js, app/scripts/test-spider-rsc.mjs',
    pic: (A) => SV(150, 'Ten variants seed a search; the winner must pass the feasibility check',
      ['v1', 'v2', 'v3', 'v4'].map((t, i) => R(16 + i * 54, 30, 48, 28, i === 2 ? 'hot' : 'box', 6, i === 2 ? blink(A) : '') + T(40 + i * 54, 49, t, 'm')).join('') +
      L(236, 44, 280, 44, 'acc', true) + R(284, 22, 150, 44, 'box') + T(359, 40, 'order search', 'b') + T(359, 56, 'fixed seed', 'm') +
      L(436, 44, 480, 44, 'acc', true) + R(484, 22, 142, 44, 'solid') + T(555, 40, 'verify', 'w') + T(555, 56, 'refuse if bad', 'w') +
      T(320, 110, 'never longer than the best variant, never relaxes a constraint', 'm')),
  },
  {
    id: 'engine-spider-rsc-drag-pool', name: 'RSC drag on a worker pool', kind: 'engine',
    summary: 'One re-levelling per activity, spread over Web Workers with a progress bar and Cancel.',
    detail: 'Resource-constrained drag removes each activity and re-levels the plan (rscDrag). One levelling costs 3 to 30 ms at 200 to 1000 activities, and the whole map took 0.7 / 4.4 / 29 s for 200 / 500 / 1000 activities on one thread, so analysis/parity/spiderDragPool.js startRscDrag spreads the removals over up to 8 workers (one per core), or runs them on the page in 16 ms slices that yield to the UI where no worker can start (the single-file build on file://). The numbers are identical for any worker count; Cancel stops at once and reports nothing, because a partial drag would mislead. The levelled plan on screen decides the priority used (picked variant or optimised priority values). Test: test:spider-app.',
    source: 'app/src/analysis/parity/spiderDragPool.js, app/src/analysis/parity/spiderDrag.worker.js, app/src/analysis/parity/rscDragCore.js, app/scripts/test-spider-app.mjs',
    pic: (A) => SV(130, 'Workers share the removals; Cancel keeps nothing partial',
      ['W1', 'W2', 'W3'].map((t, i) => R(16, 20 + i * 30, 300, 22, 'box', 6) + R(16, 20 + i * 30, 300, 22, 'solid', 6, mv(A, 'width', [20, 300, 300], 4 + i)) + T(330, 36 + i * 30, t, 'l m')).join('') +
      L(370, 62, 410, 62, 'acc', true) + R(414, 36, 212, 52, 'hot') + T(520, 58, 'map: code -> drag', 'b') + T(520, 76, 'same for any worker count', 'm')),
  },
  {
    id: 'engine-spider-parity', name: 'Spider parity card', kind: 'screen',
    summary: 'The live minute calculation compared with the values Spider itself exported into the file.',
    detail: 'spiderParity(project, {tolH = 0.5, drag}) scores, per activity, ES, EF, LS, LF, total float (Spider writes it clipped at 0), free float, criticality and drag (when the export carries f_DRAGH), and per project start, finish and duration, within 0.5 h. A value the file does not carry is not checked. State is passed, failed, edited (the project was edited after import, so a difference is expected and nothing is claimed), stale (the Spider source no longer describes the project) or nothing (no exported values). Both CPM exports and levelled (RSC) exports are checked. The parity badge sits in the project header; the same numbers are what scripts/test-spider-golden.mjs scores on the owner\'s 18 exports, which must reach 100 percent on a CPM export.',
    source: 'app/src/analysis/parity/spiderParity.js, app/src/projects/ParityBadge.jsx, app/scripts/test-spider-parity.mjs, app/scripts/test-spider-golden.mjs',
    pic: (A) => SV(150, 'Each value from the app is compared with the value in the file',
      R(16, 18, 290, 100, 'box') + T(161, 36, 'Spider file', 'm') + T(60, 62, 'ES', 'l') + T(60, 82, 'TF', 'l') + T(60, 102, 'DRAG', 'l') +
      R(334, 18, 160, 100, 'box') + T(414, 36, 'live CPM', 'm') +
      ['ok', 'ok', 'ok'].map((t, i) => C(540, 56 + i * 20, 8, 'solid', blink(A, 2 + i * 0.3)) + T(570, 61 + i * 20, 'within 0.5 h', 'l m')).join('')),
  },
  {
    id: 'engine-spider-edit-sync', name: 'Keeping the Spider source live', kind: 'engine',
    summary: 'Edits of the day-grid project are carried into the Spider source; what cannot be carried marks it stale.',
    detail: 'io/spiderEdit.js syncSpiderSource(project) reads the day-grid state the Spider source describes (spiderToProject(source)), diffs it with the edited project and writes each difference into the source: duration, lag, links, activity add / remove, capacity, demand, calendar, name, SNET / FNLT. Any other constraint and a crew demand are reported as unsupported and leave the Spider view stale. Every editor of the day grid (Data Apply, agent Accept, AI logic, scenario restore) calls spiderSyncEdit. A stale view shows the SpiderStale notice with Rebuild (from the day grid) or Use day grid. migrateSpiderSource brings a version saved before the resource columns to the current format without marking it stale. Tests: test:spider-app, test:agent-spider.',
    source: 'app/src/io/spiderEdit.js, app/src/io/spider.js, app/src/views/SpiderBits.jsx, app/scripts/test-spider-app.mjs',
    pic: (A) => SV(130, 'A supported edit keeps the source live, an unsupported one marks it stale',
      R(16, 28, 150, 40, 'box') + T(91, 52, 'edit duration', 'b') +
      L(168, 48, 220, 48, 'acc', true) + R(224, 28, 170, 40, 'solid') + T(309, 52, 'source updated', 'w') +
      R(16, 80, 150, 36, 'box') + T(91, 103, 'edit crew demand', 'm') +
      L(168, 98, 220, 98, 'acc', true) + R(224, 80, 170, 36, 'warn', 6, blink(A)) + T(309, 103, 'stale: Rebuild', 'w') +
      R(430, 28, 196, 88, 'hot') + T(528, 64, 'numbers recompute', 'b') + T(528, 84, 'or the notice says why', 'm')),
  },
  {
    id: 'engine-switch-trigger', name: 'Switch and trigger branches', kind: 'engine',
    summary: 'A Yes/No switch and a probabilistic trigger decide which links are taken and which activities are cancelled.',
    detail: 'analysis/parity/branches.js branchState is the one pure function shared by the Spider minute CPM, the Spider import and the day-grid editor. A switch is a zero-duration decision with state Yes or No; each outgoing link has a condition Yes, No or Always. A trigger is a zero-duration risk event with an occurrence probability; the schedule treats it as not occurring unless 100 percent, and the CPM option "Select most likely schedule" makes it occur above 50 percent (most likely branch) or at a threshold. A Monte Carlo iteration forces the outcome per trigger. An activity whose incoming links are all untaken (or come from cancelled ones) is cancelled and drops out of schedule, cost and resources; a join reached by any taken link stays. The F61 window edits all of it.',
    source: 'app/src/analysis/parity/branches.js, app/src/workspace/windows/F61Window.jsx, app/src/workspace/logic/switches.js',
    pic: (A) => SV(150, 'The Yes link is taken; the No branch is cancelled',
      C(100, 70, 26, 'hot', blink(A)) + T(100, 74, 'Switch', 'b') + T(100, 112, 'state: Yes', 'm') +
      L(126, 62, 300, 34, 'acc', true) + L(126, 78, 300, 108, 'ln') +
      R(304, 18, 130, 32, 'solid') + T(369, 38, 'Branch A runs', 'w') +
      R(304, 92, 130, 32, 'off') + T(369, 112, 'Branch B cancelled', 'm') +
      L(436, 34, 500, 62, 'acc', true) + L(436, 108, 500, 80, 'ln') + R(504, 52, 120, 40, 'box') + T(564, 76, 'join stays', 'b')),
  },
  {
    id: 'engine-interruptions', name: 'Interruptible and continuous activities', kind: 'engine',
    summary: 'An activity may split around a break or must stay whole inside one working interval.',
    detail: 'F69 adds Spider\'s Split Y/N and Continuous work. In the minute CPM, fitContinuous / fitContinuousBack (timeCpm.js) place an activity of d units inside ONE working interval of its calendar (no lunch, night or weekend inside) and return the input if d fits no interval. In the Spider RSC, placeSplit lets a levelled activity pause when a resource is taken. The project option is disabled, allowed or restricted to N hours; work interruption stages carry a volume and a lag before the next stage. On the day grid an un-interruptible activity (a.intr.continuous) keeps its working days in a row. Bars draw as pieces cut only where the levelling interrupted; lunch, night and weekend are calendar time, not interruptions.',
    source: 'app/src/analysis/parity/timeCpm.js, app/src/analysis/parity/spiderRsc.js, app/src/workspace/logic/interruptions.js, app/src/workspace/windows/F69Window.jsx',
    pic: (A) => SV(130, 'Interruptible work splits around the break, continuous work waits for a long enough interval',
      R(20, 24, 100, 22, 'solid', 5) + R(150, 24, 100, 22, 'solid', 5) + R(120, 24, 30, 22, 'off', 3) + T(70, 62, 'split', 'm') +
      R(330, 24, 120, 22, 'off', 5) + R(450, 24, 30, 22, 'off', 3) + R(480, 24, 140, 22, 'solid', 5, mv(A, 'x', [330, 480, 480], 4)) + T(550, 62, 'continuous', 'm') +
      T(320, 104, 'bars are cut only at recorded pauses', 'm')),
  },
  // ------------------------------------------------------------------ P6 profile
  {
    id: 'engine-p6-profile', name: 'P6 scheduling options profile', kind: 'engine',
    summary: 'The same minute CPM follows the options stored in an XER: retained logic, progress override, lag calendar, constraints, LOE.',
    detail: 'solveTimeCpm defaults to the Primavera P6 profile: net.options come from the XER SCHEDOPTIONS and project rows (readSchedOptions in io/schedOptions.js picks the subject project and every flag). Options include lagCal (predecessor, successor, 24 hour or project calendar), floatType (finish, start or smallest float), retained logic versus progress override, open critical, an outer constraint (start, finish or both), criticalType and criticalUnits, and use of the project end. Tasks have types task, start, finish, loe and wbs, statuses NotStart, Active and Complete, and constraints CS_*. Out-of-sequence progress, external predecessors and successors, and P6 dates kept on each task (task.p6) are supported. The dialog F19 shows the imported options and marks any the engines do not have, never faking them.',
    source: 'app/src/analysis/parity/timeCpm.js, app/src/io/schedOptions.js, app/src/workspace/windows/F19Window.jsx, app/scripts/test-cpm-minutes.mjs',
    pic: (A) => SV(150, 'The XER options drive the calculation',
      R(14, 22, 190, 100, 'box') + T(109, 42, 'XER SCHEDOPTIONS', 'b') + T(109, 64, 'retained logic', 'm') + T(109, 82, 'lag calendar', 'm') + T(109, 100, 'float type', 'm') +
      L(206, 72, 260, 72, 'acc', true) + R(264, 40, 160, 64, 'hot', 6, blink(A)) + T(344, 68, 'solveTimeCpm', 'b') + T(344, 86, 'minute grid', 'm') +
      L(426, 72, 470, 72, 'acc', true) + R(474, 40, 152, 64, 'box') + T(550, 66, 'ES EF LS LF', 'b') + T(550, 86, 'total float', 'm')),
  },
  {
    id: 'engine-p6-parity-gate', name: 'P6 parity gate', kind: 'engine',
    summary: 'Preconditions on the file, then a zero-tolerance comparison of the CPM dates with those stored by P6.',
    detail: 'analysis/parity/parity.js runParity checks the reference file first (checkPreconditions): scheduling options supported, every activity calendar in the file, exported right after a reschedule, same data date both sides, unlevelled dates compared, multiple-float-path setting, LOE and WBS-summary rules, hours converted on each activity\'s calendar. Then compareParity compares ES, EF, LS, LF (and TF) of the not-started activities with zero tolerance; in-progress activities compare only EF, LF and float, because the early start is an actual. The state is passed, failed, rejected (preconditions fail) or loop. The result is stamped on every analysis export (parityWord: passed / failed / not checked), and the F02 header shows the badge. Tests: test:parity, test:p6-wiring.',
    source: 'app/src/analysis/parity/parity.js, app/src/analysis/parity/api.js, app/src/analysis/parity/stamp.js, app/scripts/test-analysis-parity.mjs',
    pic: (A) => SV(150, 'Zero tolerance: any differing date fails the gate',
      R(16, 22, 180, 100, 'box') + T(106, 42, 'XER dates', 'm') + T(106, 70, 'ES 15/10 08:00', 'mono') + T(106, 92, 'TF 12 d', 'mono') +
      R(260, 22, 180, 100, 'hot') + T(350, 42, 'solver', 'm') + T(350, 70, 'ES 15/10 08:00', 'mono') + T(350, 92, 'TF 12 d', 'mono') +
      L(198, 72, 258, 72, 'acc', true) + C(540, 72, 34, 'solid', blink(A)) + T(540, 77, 'passed', 'w') + T(540, 124, 'mismatches 0', 'm')),
  },
  {
    id: 'engine-time-units', name: 'Time units and display', kind: 'ui',
    summary: 'Minute is the default resolution; the display switches between d, h:mm and h:mm:ss without recalculating.',
    detail: 'analysis/parity/units.js defines the CPM resolution (hour 3,600,000 ms, minute 60,000 ms default, second 1,000 ms) and the display modes d, h:mm (default) and h:mm:ss. fmtDate prints a UTC wall-clock moment as 15/10/24, 15/10/24 08:00 or 15/10/24 08:00:00. fmtWork prints working time: 3.5 in d, or "3d 04:30" where the hours are working hours of the activity\'s calendar. Display never recalculates; changing the resolution does. Setup lives in the analysis Parity area (SetupUnits). Test: test:cpm-minutes.',
    source: 'app/src/analysis/parity/units.js, app/src/views/analysis/parity/SetupUnits.jsx, app/scripts/test-cpm-minutes.mjs',
    pic: (A) => SV(120, 'One duration, three displays',
      ['3.5', '3d 04:30', '3d 04:30:00'].map((t, i) => R(16 + i * 210, 26, 196, 40, i === 1 ? 'hot' : 'box', 8, i === 1 ? blink(A) : '') + T(114 + i * 210, 52, t, 'mono b')).join('') +
      T(114, 90, 'd', 'm') + T(324, 90, 'h:mm (default)', 'm') + T(534, 90, 'h:mm:ss', 'm')),
  },
  {
    id: 'engine-export-stamp', name: 'Export stamp', kind: 'io',
    summary: 'Every CSV and Markdown export starts with the revision, data date, parity result and calculation profile.',
    detail: 'analysis/parity/stamp.js keeps the open revision (published by the Shell on each render) and the calculation stamp of the project. stampLine builds "name · rev · DD data date · parity passed · 0 mismatches · profile"; stamped(name, data) puts it on the first line of a CSV (prefixed "# ") or a Markdown quote line and leaves a file that already names its parity status alone. XLSX and other binary files are not touched. The point is that no analysis file leaves the app without saying which revision it was computed on and whether that revision passed P6 parity.',
    source: 'app/src/analysis/parity/stamp.js, app/src/state/spider.js',
    pic: (A) => SV(130, 'The first line of the file carries the stamp',
      R(150, 14, 340, 104, 'box') + R(160, 24, 320, 22, 'hot', 4, blink(A)) + T(170, 39, '# rev 07 · DD 15/10/24 · parity passed', 'l mono') +
      L(170, 64, 440, 64) + L(170, 80, 400, 80) + L(170, 96, 420, 96)),
  },
  // ------------------------------------------------------------------ Gantt and Timeline
  {
    id: 'engine-gantt-timescale', name: 'Gantt time scale', kind: 'ui',
    summary: 'Zoom presets, fit, header tiers, non-work shading and the data-date line, all computed without the DOM.',
    detail: 'analysis/gantt/timescale.js (SPG-01..05, F47) is pure: clampPpd bounds pixels per day, resolvePpd turns the settings into a scale ("whole" fits the later of makespan and compared finish into the view width, "fromDD" uses the week preset and asks the view to scroll to the data date), and header tiers number either by date or by project-relative week and month (projectWeek = floor(t/7)+1, projectMonth counts months since the start month). Non-work time is shaded from the calendar and the data-date line is drawn at its day. Day 0 is the project start and day indices are on the engine grid. Every display option is one key of st.gantt, defined and clamped by normalizeSettings. Tests: test:gantt-parity, test:timeline.',
    source: 'app/src/analysis/gantt/timescale.js, app/src/analysis/gantt/settings.js, app/src/views/GanttTab.jsx, app/scripts/test-gantt-parity.mjs',
    pic: (A) => SV(130, 'Zoom changes pixels per day; weekends stay shaded and the data date stays marked',
      R(20, 20, 600, 22, 'box') + ['W1', 'W2', 'W3', 'W4'].map((t, i) => T(95 + i * 150, 36, t, 'm')).join('') +
      [0, 1, 2, 3].map((i) => R(130 + i * 150, 50, 30, 54, 'off')).join('') +
      R(40, 62, 200, 18, 'solid', 5, mv(A, 'width', [100, 200, 200], 4)) +
      L(300, 46, 300, 110, 'acc') + T(300, 124, 'data date', 'm')),
  },
  {
    id: 'engine-gantt-layers', name: 'Schedule layers', kind: 'ui',
    summary: 'Float tails, ALAP ghost, FLEX, a compared revision, constraints and driving links over one CPM.',
    detail: 'analysis/gantt/layers.js (SPG-06..12, 14, F48, F49) draws extra information over the bars from the single CPM result the Validation tab scores (state/scenarios.js): it never solves a second schedule, except for the compared revision, which is a different project. Layers are the float tail (total float), the ALAP ghost bar at the late dates, FLEX, free float per link type (freeFloats, Spider 1.9: FS succ.S - pred.F, SS, FF, SF less the lag, last activity FF = TF), the earlier revision as a thin bar below the current one, constraint and deadline marks, and driving links (drivingPreds, longestPath from forensics/windows.js). Tests: test:gantt-layers, test:e2e-gantt.',
    source: 'app/src/analysis/gantt/layers.js, app/src/analysis/forensics/windows.js, app/scripts/test-gantt-layers.mjs',
    pic: (A) => SV(150, 'Bar, float tail, ALAP ghost and the compared revision stack on one row',
      R(120, 24, 160, 18, 'solid', 5) + T(60, 38, 'bar', 'l m') +
      R(280, 24, 110, 18, 'off', 5, mv(A, 'width', [0, 110, 110], 3)) + T(335, 38, 'float', 'm') +
      R(210, 56, 160, 18, 'box', 5) + T(60, 70, 'ALAP', 'l m') +
      R(150, 88, 160, 8, 'warn', 3, mv(A, 'x', [100, 150, 150], 3)) + T(60, 98, 'compared', 'l m') +
      L(120, 112, 540, 112) + P('M120,26 L120,100', 'acc') + T(560, 40, 'one CPM', 'b') + T(560, 58, 'no second solve', 'm')),
  },
  {
    id: 'engine-gantt-links', name: 'Link arrow routing', kind: 'ui',
    summary: 'Spider style or P6 style routing for FS, SS, FF and SF links, with a lag offset.',
    detail: 'analysis/gantt/linkPath.js linkPath(style, type, pred, succ, {rowH, barH, shift}) returns an SVG path from pixel geometry. In the Spider style (default, saved per layout as linkStyle) FS and FF leave the predecessor\'s right edge, SS and SF its lower left, and the arrow lands on the top edge of the successor, or the bottom edge when it sits above. In the P6 style it draws elbow arrows from the predecessor end or start into the successor start or end. A lag shifts the leaving point by shift pixels. The function is pure, so the SVG export and the screen draw the same line. Test: test:gantt-parity.',
    source: 'app/src/analysis/gantt/linkPath.js, app/src/analysis/gantt/svgExport.js, app/scripts/test-gantt-parity.mjs',
    pic: (A) => SV(150, 'Same link, two routing styles',
      R(30, 24, 110, 16, 'solid', 4) + R(110, 64, 110, 16, 'hot', 4) + P('M140,32 L152,32 L152,60', 'acc', mv(A, 'opacity', [0.3, 1, 1], 3), true) + T(125, 108, 'Spider: lands on top', 'm') +
      R(360, 24, 110, 16, 'solid', 4) + R(440, 64, 110, 16, 'hot', 4) + P('M470,32 L490,32 L490,56 L436,56 L436,72 L440,72', 'acc', mv(A, 'opacity', [0.3, 1, 1], 3), true) + T(455, 108, 'P6: elbow', 'm')),
  },
  {
    id: 'engine-gantt-colors', name: 'Colour rules, labels and float heat map', kind: 'ui',
    summary: 'A rule maps a field to a bar colour: numeric bands or categories, with presets such as criticality and float gradient.',
    detail: 'analysis/gantt/colors.js (SPG-17..21, F50) keeps colour rules separate for activities and summary rows. A rule maps a field to a colour by numeric ranges or categorical values. Presets are Criticality (CRIT_BANDS: TF < 0, TF = 0, TF <= 5 d, more), WBS, Main resource and Criticality index (supplied by F28). FLOAT_GRADIENT is the heat map of PRD US-DG02: deep red for negative float through amber and green to blue for plenty, with configurable bands or edges (floatGradientRule). The same file builds the bar labels and tooltips from fields. Rules are saved with the layout. Test: test:gantt-parity.',
    source: 'app/src/analysis/gantt/colors.js, app/src/views/GanttCrit.jsx, app/scripts/test-gantt-parity.mjs',
    pic: (A) => SV(130, 'Float value in, bar colour out',
      R(16, 22, 150, 28, 'box') + T(91, 41, 'TF = -2 d', 'mono') + R(16, 56, 150, 28, 'box') + T(91, 75, 'TF = 0', 'mono') + R(16, 90, 150, 28, 'box') + T(91, 109, 'TF = 40 d', 'mono') +
      L(170, 70, 230, 70, 'acc', true) +
      R(236, 22, 180, 28, 'warn', 6, blink(A)) + T(326, 41, 'negative', 'w') + R(236, 56, 180, 28, 'solid') + T(326, 75, 'critical', 'w') + R(236, 90, 180, 28, 'hot') + T(326, 109, 'plenty of float', 'b') +
      T(530, 70, 'bands editable', 'm')),
  },
  {
    id: 'engine-gantt-filters', name: 'Hierarchy, filters and row structure', kind: 'ui',
    summary: 'Expand to a level, hide levels, open-end and dangling filters, and group by WBS, code or main resource.',
    detail: 'analysis/gantt/filters.js (SPG-22..25, F51) gives expand to level, hide levels (groupVisibility), invert, show or hide selected, a uses-resource filter, and open-end and dangling filters that share the DCMA exclusions through openEndInfo. The row structure switch uses groupKeyOf: the WBS path, the first activity code, or the main resource (OBS) by largest demand, with "No code" and "Unassigned" buckets. structuresAvailable reports which structures the data can drive, so a project without codes does not offer the code structure. levelOf counts the depth of a path split on " / ". Test: test:gantt-parity.',
    source: 'app/src/analysis/gantt/filters.js, app/src/agent/dcma.js, app/scripts/test-gantt-parity.mjs',
    pic: (A) => SV(150, 'The same activities regrouped by a different structure',
      R(20, 20, 270, 100, 'box') + T(155, 38, 'WBS', 'b') + R(34, 48, 242, 20, 'hot') + T(160, 62, 'Civil  (3)', 'm') + R(34, 76, 242, 20, 'hot') + T(160, 90, 'Piping  (4)', 'm') +
      L(296, 70, 340, 70, 'acc', true) +
      R(346, 20, 270, 100, 'box') + T(481, 38, 'Main resource', 'b') + R(360, 48, 242, 20, 'solid', 6, blink(A)) + T(481, 62, 'Crane  (2)', 'w') + R(360, 76, 242, 20, 'solid') + T(481, 90, 'Unassigned  (5)', 'w')),
  },
  {
    id: 'engine-gantt-layouts', name: 'Gantt layouts', kind: 'ui',
    summary: 'A named bundle of every display setting, per user or published for the project by an admin.',
    detail: 'analysis/gantt/layouts.js (SPG-30, F53, F54): a layout is {id, name, owner, scope, project, settings, savedAt}, where settings are exactly the st.gantt keys passed through normalizeSettings, so an old or hand-edited layout cannot break the view. Phase 1 stores per user and project in localStorage (schedmate.gantt.layouts.v1) and exports or imports JSON (format schedmate.gantt.layout). Phase 2 adds project scope: canPublish allows only owner or admin to write it, others copy a project layout into their own and edit the copy. Every record carries owner and scope from day one, so no conversion was needed. makeLayout refuses a layout without an owner. Test: test:gantt-parity.',
    source: 'app/src/analysis/gantt/layouts.js, app/src/analysis/gantt/settings.js, app/src/state/ganttLayouts.js, app/src/workspace/windows/F54Window.jsx',
    pic: (A) => SV(130, 'Admins publish a layout, users copy it and edit the copy',
      R(20, 24, 170, 40, 'solid') + T(105, 48, 'Project layout', 'w') + T(105, 84, 'scope: project', 'm') +
      L(194, 44, 270, 44, 'acc', true) + T(232, 36, 'copy', 'm') +
      R(274, 24, 170, 40, 'hot', 6, blink(A)) + T(359, 48, 'My copy', 'b') + T(359, 84, 'scope: user', 'm') +
      L(448, 44, 500, 44, 'ln', true) + R(504, 24, 116, 40, 'box') + T(562, 48, 'JSON file', 'm')),
  },
  {
    id: 'engine-gantt-progress', name: 'Progress fill', kind: 'ui',
    summary: 'Bars filled by physical percent as stored in the XER, or by duration percent, never rebuilt from dates.',
    detail: 'analysis/gantt/progress.js (SPG-10, F48 task 6) progressPct(a, field) returns 0-100 or null. Physical percent, the default, is read as stored in TASK.phys_complete_pct. Duration percent is (target - remain) / target clamped 0-100, and null when the target duration is not known. A milestone shows 0 or 100. EVA mode (field "eva") uses physical percent when a BAC exists, because the BCWP / BAC of an activity is its physical percent. unitsOf keeps the P6 fractional units of an assignment on reqRaw; a step-weighted physical percent from TASKPROC is added as well. Defaults decided by the owner: physical percent fill. Test: test:gantt-parity, test:progress.',
    source: 'app/src/analysis/gantt/progress.js, app/src/io/xer.js, app/scripts/test-gantt-parity.mjs',
    pic: (A) => SV(120, 'Physical percent fills the bar from the left',
      R(60, 30, 400, 28, 'box') + R(60, 30, 400, 28, 'solid', 6, mv(A, 'width', [0, 260, 260], 4)) + T(260, 49, '65 %', 'w') +
      T(60, 88, 'read from phys_complete_pct', 'l m') + T(60, 108, 'milestone: 0 or 100', 'l m') + R(500, 30, 120, 28, 'hot') + T(560, 49, 'dur % option', 'b')),
  },
  {
    id: 'engine-gantt-svg-export', name: 'Gantt SVG, table and note export', kind: 'io',
    summary: 'The whole project range as one SVG or paged A3 and A1 sheets, with table, scale, legend and links, text selectable.',
    detail: 'analysis/gantt/svgExport.js (SPG-31..33, F53) ganttSvg(model, opts) builds an SVG that covers the whole project range: table columns, time scale, legend, data-date line, links, notes and the diagram strip. Text stays as selectable text elements, never outlines. PAGE_W gives the landscape widths of A3 (1587 px) and A1 (3178 px) at 96 dpi; opts.from and opts.to draw a page range and the table part repeats on every page. The same module writes the table as CSV through csvCell and the notes. The model comes from the same rows and link paths the screen draws, so the export equals the screen. Test: test:gantt-parity.',
    source: 'app/src/analysis/gantt/svgExport.js, app/src/analysis/gantt/linkPath.js, app/src/util/csv.js',
    pic: (A) => SV(130, 'The table part repeats on every page of the chart',
      R(20, 20, 90, 90, 'box') + T(65, 70, 'table', 'm') + R(110, 20, 150, 90, 'solid') + T(185, 70, 'page 1', 'w') +
      R(300, 20, 90, 90, 'box') + T(345, 70, 'table', 'm') + R(390, 20, 150, 90, 'hot', 6, blink(A)) + T(465, 70, 'page 2', 'b') +
      T(580, 70, 'A3 / A1', 'b')),
  },
  {
    id: 'engine-gantt-lazy-rows', name: 'Large project row window', kind: 'engine',
    summary: 'Above 20,000 activities the Gantt keeps one stub per row and builds only the rows in view.',
    detail: 'analysis/gantt/rowWindow.js (GNT-017) holds LAZY = {rows: 20000, worker: 300000}. Above rows activities the Gantt keeps one stub per activity and builds the full row only when it is drawn (gtRowOf); lastOnly gives a Map of one entry for the tooltip and export, which read rows one at a time. rowTops lays rows of different heights (phase, activity, assignment) on a Float64Array of tops, and a window query returns the rows for a viewport at scrollTop plus spacers that keep the scroll height. The CPM of an edit above worker activities is not run on the page: state/workspace.js wsCommitBig solves it in a worker, because the worker copy shares the tab memory and at 1,000,000 activities the tab dies (IMP-007); 300,000 is measured. The constants are an object so a test can lower them.',
    source: 'app/src/analysis/gantt/rowWindow.js, app/src/state/workspace.js, app/scripts/measure-pl4-gantt-mem.mjs, app/scripts/test-pl4-gantt.mjs',
    pic: (A) => SV(150, 'Only the rows in view are built',
      Array.from({ length: 6 }, (_, i) => R(30, 18 + i * 20, 280, 16, i >= 2 && i <= 4 ? 'solid' : 'off', 4, i === 3 ? blink(A) : '')).join('') +
      R(24, 38, 292, 62, 'ring', 6) + T(480, 54, 'built: in view', 'b') + T(480, 74, 'stubs: all others', 'm') + T(480, 94, '> 20,000 rows', 'mono')),
  },
  {
    id: 'engine-gantt-spider-columns', name: 'Spider columns of the Gantt table', kind: 'ui',
    summary: 'Float, drag and criticality columns from the Spider CPM, in hours or days, sortable from the header.',
    detail: 'analysis/gantt/spiderCols.js (F06 float review) lists SPIDER_COLS: total float, finish float, free float, super reserve, FLEX start and finish, negative float, drag, assigned calendar, criticality, critical type, and, with a levelled plan only, RC float and delay. spiderCell returns {text, num, color} for one row of spiderAnalysis(project), spiderSortValue gives the header-click sort key, fmtFloatValue prints "12.5 h" or "1.56 d" with a true minus, and sortCodes is a stable sort with nulls last. Every column is a real Spider quantity; the file only formats and orders, it calculates nothing. The unit (hours or days), the visible columns and the sort are layout settings. Test: test:spider-app.',
    source: 'app/src/analysis/gantt/spiderCols.js, app/src/views/GanttColChooser.jsx, app/src/analysis/parity/spiderFloats.js',
    pic: (A) => SV(130, 'Header click sorts; a unit switch shows hours or days',
      ['Activity', 'TF', 'FF', 'Drag'].map((t, i) => R(20 + i * 110, 20, 104, 24, i === 1 ? 'solid' : 'box', 5) + T(72 + i * 110, 37, t, i === 1 ? 'w' : 'b')).join('') +
      [['A12', '-3.5 h', '0 h', '8 h'], ['B07', '0 h', '2 h', '4 h'], ['C03', '12.5 h', '12.5 h', '0 h']].map((r, j) => r.map((t, i) => T(72 + i * 110, 66 + j * 20, t, 'mono' + (i === 1 && j === 0 ? ' b' : ''))).join('')).join('') +
      R(480, 20, 140, 24, 'hot', 12, blink(A)) + T(550, 37, 'h  |  d', 'b')),
  },
  {
    id: 'engine-gantt-resource', name: 'Resource Gantt roll-up and histogram', kind: 'ui',
    summary: 'Department rows with quantity, duration and cost, daily demand, and series for the diagram strip.',
    detail: 'analysis/gantt/resource.js (SPG-26..29, F52) is pure. departments(project, S, F) groups resources by type (P6 rsrc_type) and rolls up quantity (units x duration x hours per day of the activity calendar), duration, cost (rate per hour) and first and last use. Daily demand of a resource is read from dd.usage (units per day) or converted to hours. The same file builds the histogram modes and the diagram-strip series, using the S-curve of timecost/playback.js and the EVA colours of the user preferences. Activities with zero duration or no start do not count. Test: test:gantt-parity.',
    source: 'app/src/analysis/gantt/resource.js, app/src/analysis/timecost/playback.js, app/src/util/userPrefs.js',
    pic: (A) => SV(130, 'Daily demand rolls up into a department row and a histogram',
      [30, 50, 70, 50, 20, 40, 60].map((h, i) => R(30 + i * 36, 104 - h, 28, h, i === 2 ? 'hot' : 'box', 3, i === 2 ? blink(A) : '')).join('') +
      L(24, 104, 290, 104) + L(24, 60, 290, 60, 'warn') + T(300, 64, 'capacity', 'l m') +
      R(390, 24, 230, 70, 'box') + T(505, 46, 'Department: Cranes', 'b') + T(505, 66, 'qty  duration  cost', 'm') + T(505, 84, 'first - last use', 'm')),
  },
  {
    id: 'engine-timeline', name: 'Timeline mode', kind: 'screen',
    summary: 'Gantt mode with two looks, the default AIRL look and a PlanLab look with violet blocks and red critical.',
    detail: 'Gantt, Timeline mode (views/TimelineView.jsx, layout in views/timelineLayout.js) draws the schedule as blocks on a calendar. Two looks are chosen by gt.style: "airl" (default, unchanged) or "planlab", whose TL_THEMES entry gives a white background, dark header, violet blocks and red critical blocks, with a legend strip in GanttTab. The theme is read from v.gtTlTheme. The AIRL look is not altered by the PlanLab look. Static wiring checks for both looks sit at the end of test:timeline.',
    source: 'app/src/views/TimelineView.jsx, app/src/views/timelineLayout.js, app/src/views/GanttTab.jsx, app/scripts/test-timeline.mjs',
    pic: (A) => SV(130, 'The same layout in two looks',
      R(20, 20, 280, 90, 'box') + R(34, 34, 100, 20, 'solid', 5) + R(150, 60, 120, 20, 'hot', 5) + R(60, 86, 90, 14, 'solid', 5) + T(160, 126, 'airl', 'm') +
      R(340, 20, 280, 90, 'box') + R(354, 34, 100, 20, 'hot', 5, blink(A)) + R(470, 60, 120, 20, 'warn', 5) + R(380, 86, 90, 14, 'hot', 5) + T(480, 126, 'planlab', 'm')),
  },
  {
    id: 'engine-playback', name: 'Time-lapse playback and S-curve', kind: 'ui',
    summary: 'Scrub or play a day and see planned progress per activity and the cumulative planned cost.',
    detail: 'analysis/timecost/playback.js (F23) progressAt(a, res, t) is the planned fraction complete of an activity at day t under a schedule (complete work is 100 percent). sCurve builds the cumulative planned cost, spread evenly over each activity, and countCurve the cumulative activities finished (whole days, LOE excluded). Completed work costs nothing in the curve (never priced). PERIOD = 7 days per tick. A known TODO (US-ES01) says the S-curve basis must equal forensics/trend.js cumulativePlan once that exports a per-day series. The Gantt playback (GanttPlay.jsx) and the time-location chart share the scrub date. Test: test:timecost.',
    source: 'app/src/analysis/timecost/playback.js, app/src/views/GanttPlay.jsx, app/src/analysis/forensics/trend.js',
    pic: (A) => SV(130, 'Scrub date moves; progress and the S-curve follow',
      L(30, 100, 400, 100) + P('M30,100 C120,98 200,70 290,40 C340,24 380,22 400,22', 'acc') +
      L(240, 20, 240, 104, 'ln') + C(240, 60, 6, 'hot', A ? '<animate attributeName="cx" values="60;240;240" keyTimes="0;0.8;1" dur="5s" repeatCount="indefinite"/>' : '') +
      R(450, 30, 170, 18, 'solid', 5) + R(450, 56, 100, 18, 'solid', 5) + R(450, 82, 170, 18, 'off', 5) + T(535, 118, 'progress at the date', 'm')),
  },
  {
    id: 'engine-time-location', name: 'Time-location chart (line of balance)', kind: 'screen',
    summary: 'Each activity as a segment from location to location against time, with team clashes and 2D zones.',
    detail: 'F72 draws segments from (X start, activity start) to (X finish, activity finish) against a location axis; the maths is in workspace/logic/lob.js. Series are made by field value with a colour and a line form, and a team clash is marked where two series cross. A scrub date is shared with the Gantt playback, and 2D zones are coloured by status at the scrub date. Axis setup and the zones are saved on the project (ext.F72). Analysis helpers sit in analysis/tlchart. The chart reads the schedule; it adds no dates of its own.',
    source: 'app/src/workspace/windows/F72Window.jsx, app/src/workspace/logic/lob.js, app/src/analysis/tlchart',
    pic: (A) => SV(150, 'Crews travel along the location axis; crossing lines are clashes',
      L(60, 20, 60, 120) + L(60, 120, 440, 120) + T(30, 70, 'km', 'm') + T(250, 138, 'time', 'm') +
      P('M70,112 L400,32', 'acc') + P('M70,60 L400,108', 'ln') + C(222, 78, 9, 'warn', blink(A)) +
      R(470, 40, 150, 44, 'box') + T(545, 60, 'clash', 'b') + T(545, 76, 'two crews, one place', 'm')),
  },
  {
    id: 'engine-dragtab', name: 'Drag Lab, Simulate and How screens', kind: 'screen',
    summary: 'Three teaching screens: drag per activity, the animated placement of an AIRL run, and a seven-stage walkthrough.',
    detail: 'DragLabTab shows the removal drag table of the engine (computeDragTable) next to the activities, for the day-grid network: fig1 gives A=3 B=3 C=2 D=0, and a reverse path gives -5. SimulateTab runs a tour, the animated serial placement of an AIRL order and a live search on screen; its left and right rails fold (Rail.jsx, state in airl.rail.<id>). HowTab is the seven-stage walkthrough of the algorithm. The screens read the same engine functions as the rest of the app and compute no private numbers. Text only here: they are interactive screens with no single input -> result to picture honestly. Invariants are tested in test:engine.',
    source: 'app/src/views/DragLabTab.jsx, app/src/views/SimulateTab.jsx, app/src/views/HowTab.jsx, app/src/views/Rail.jsx',
    pic: null,
  },
  // ------------------------------------------------------------------ Monte Carlo
  {
    id: 'engine-mc-core', name: 'Monte Carlo core', kind: 'engine',
    summary: 'Seeded schedule and cost risk run in blocks of iterations that give the same numbers on any number of workers.',
    detail: 'analysis/risk/mc.js is pure and seeded (F24, F26, F28, F29, F31, F45). prepare() builds the engine project with fragnets and wide calendars, the deterministic CPM and the input checks; makeRunCtx() holds what does not change per iteration (typed tables, the CPM solver, the hour net); blockSteps() draws, solves and accumulates one block of BLOCK iterations into typed arrays; the Aggregator merges the partials in block order into the result the UI reads. Block b has its own random stream (sample.js), which is why the result does not depend on the worker count. mcPool.js spreads 250-iteration blocks over Web Workers (mc.worker.js, mcWorkerCore.js). The same project, config, seed and iteration count give identical arrays. Test: test:montecarlo.',
    source: 'app/src/analysis/risk/mc.js, app/src/analysis/risk/mcPool.js, app/src/analysis/risk/mcWorkerCore.js, app/scripts/test-analysis-montecarlo.mjs',
    pic: (A) => SV(150, 'Blocks of iterations run on workers; merged in block order',
      ['B1', 'B2', 'B3', 'B4'].map((t, i) => R(16, 18 + i * 28, 120, 22, 'box', 5) + R(16, 18 + i * 28, 120, 22, 'solid', 5, mv(A, 'width', [10, 120, 120], 3 + i * 0.6)) + T(76, 34 + i * 28, t + ' x 250', 'w')).join('') +
      L(140, 66, 230, 66, 'acc', true) + R(234, 40, 150, 52, 'hot') + T(309, 62, 'merge in order', 'b') + T(309, 80, 'same seed, same result', 'm') +
      L(386, 66, 440, 66, 'acc', true) + R(444, 40, 176, 52, 'box') + T(532, 62, 'finish and cost', 'b') + T(532, 80, 'arrays per run', 'm')),
  },
  {
    id: 'engine-mc-kernels', name: 'Fast CPM kernels', kind: 'engine',
    summary: 'A typed-array CPM per iteration that equals solveCPM, with an hour version and safe fallbacks.',
    detail: 'analysis/risk/cpmKernel.js is the typed-array CPM each iteration solves on. It is equal to solveCPM and falls back to it for LOE, ALAP, fractional durations and levelled runs, so a feature the kernel cannot do is never silently wrong. hourKernel.js does the same on the hour net used when the project runs on the minute-level calendar. fingerprint.js and runState.js identify and keep the run state, so a result can be checked against the inputs that made it. The point of the kernels is speed (US-MC01, WP4): thousands of iterations on thousands of activities without building objects per iteration. Test: test:montecarlo.',
    source: 'app/src/analysis/risk/cpmKernel.js, app/src/analysis/risk/hourKernel.js, app/src/analysis/risk/fingerprint.js, app/scripts/test-analysis-montecarlo.mjs',
    pic: (A) => SV(120, 'Fast path when it can, exact path when it must',
      R(16, 30, 150, 44, 'box') + T(91, 56, 'one iteration', 'b') + L(168, 52, 220, 52, 'acc', true) +
      R(224, 18, 180, 32, 'solid', 6, blink(A)) + T(314, 39, 'typed-array kernel', 'w') +
      R(224, 58, 180, 32, 'box') + T(314, 79, 'solveCPM fallback', 'm') +
      L(406, 52, 460, 52, 'ln', true) + R(464, 30, 156, 44, 'hot') + T(542, 56, 'equal results', 'b')),
  },
  {
    id: 'engine-mc-samplers', name: 'Samplers and rank correlation', kind: 'engine',
    summary: 'Triangular, PERT, uniform and lognormal draws through inverse CDFs, with grouped rank correlation.',
    detail: 'analysis/risk/sample.js maps a uniform u in (0,1) to a value through the inverse CDF of each distribution (DISTS: tri, pert, uni, logn), with a mulberry32 stream from makeRng. Because every sampler takes a uniform, correlation can drive them: correlate.js (F31) uses a one-factor Gaussian copula per group, with the Pearson factor pearsonFor(rho) = 2 sin(pi rho / 6) so the Spearman rank correlation between any two members equals the group target. Members that share a cause (all marine work, one crew) move together; the first group of an activity wins. uncertainty.js (F25) validates ranges, falls back to the most likely value (remaining duration once started) and expands templates. Test: test:montecarlo.',
    source: 'app/src/analysis/risk/sample.js, app/src/analysis/risk/correlate.js, app/src/analysis/risk/uncertainty.js, app/scripts/test-analysis-montecarlo.mjs',
    pic: (A) => SV(150, 'One shared draw moves every member of a group',
      R(16, 24, 150, 36, 'box') + T(91, 47, 'group draw u', 'b') +
      L(168, 42, 230, 30, 'acc', true) + L(168, 42, 230, 70, 'acc', true) + L(168, 42, 230, 110, 'acc', true) +
      R(234, 16, 150, 28, 'solid') + T(309, 35, 'Crane work', 'w') + R(234, 56, 150, 28, 'solid') + T(309, 75, 'Lift crew', 'w') + R(234, 96, 150, 28, 'hot', 6, blink(A)) + T(309, 115, 'Rigging', 'b') +
      R(420, 40, 200, 56, 'box') + T(520, 62, 'Spearman target', 'm') + T(520, 82, 'rho per group', 'b')),
  },
  {
    id: 'engine-mc-readouts', name: 'Percentiles, criticality and tornados', kind: 'engine',
    summary: 'P10 to P90, milestone probabilities, cruciality and SSI tornados, driving paths and merge bias.',
    detail: 'analysis/risk/sensitivity.js turns a simulation result into read-outs (F27, F28): percentiles at PLEVELS 10 to 90, milestone probabilities, the criticality index, the cruciality tornado and the SSI (schedule sensitivity) tornado, driving paths with hidden-critical flags, the merge-node bias and a pre-run heuristic. Tornados are ranked by cruciality or SSI, never by correlation (F27 acceptance). wdAt maps a day index to working days. The same read-outs feed the Monte Carlo window (F66): histogram with cumulative curve, finish-cost scatter, P10-P90 table, and the risk Gantt. Nothing here changes the run or the schedule. Test: test:montecarlo.',
    source: 'app/src/analysis/risk/sensitivity.js, app/src/workspace/windows/F66Window.jsx, app/scripts/test-analysis-montecarlo.mjs',
    pic: (A) => SV(150, 'Many finishes in, a percentile curve and a ranked tornado out',
      [28, 60, 44, 26, 12].map((h, i) => R(20 + i * 48, 110 - h, 40, h, i === 2 ? 'hot' : 'box', 3, i === 2 ? blink(A) : '')).join('') + L(16, 110, 262, 110) + T(140, 130, 'P10 ... P90', 'm') +
      R(330, 22, 210, 18, 'solid', 4) + R(330, 48, 160, 18, 'solid', 4) + R(330, 74, 100, 18, 'solid', 4) + R(330, 100, 50, 18, 'solid', 4) + T(560, 66, 'ranked by SSI', 'm') + L(328, 18, 328, 122)),
  },
  {
    id: 'engine-mc-register', name: 'Risk register and risk events', kind: 'engine',
    summary: 'A 5x5 map, proposals from schedule findings, probabilistic events on activities, and a CSV or Excel round trip.',
    detail: 'analysis/risk/register.js (F26) holds register rows {id, title, acts, prob, postProb, o, ml, p, cost, owner, due, mitigation, mitigationCost, category, source, status}. Status is accepted, proposed or closed. It gives the bands of the 5x5 map and proposals from schedule findings (the removal-drag table of the engine and the DCMA health suite), and reads and writes CSV and xlsx through the safe zip and sheet readers. An accepted risk event fires with its probability in each iteration and adds a duration and cost to its activities; the trigger of a branch can be forced per iteration (branches.js). Weather-type rows carry a weather field for the weather module. Test: test:montecarlo.',
    source: 'app/src/analysis/risk/register.js, app/src/analysis/quality/xlsx.js, app/src/io/safeZip.js, app/scripts/test-analysis-montecarlo.mjs',
    pic: (A) => SV(150, 'A finding becomes a risk with probability and impact',
      R(16, 28, 150, 40, 'box') + T(91, 52, 'schedule finding', 'm') + L(168, 48, 220, 48, 'acc', true) +
      R(224, 28, 180, 40, 'hot') + T(314, 52, 'risk row, 40 %', 'b') +
      L(406, 48, 450, 48, 'acc', true) + R(454, 22, 166, 52, 'solid', 6, blink(A)) + T(537, 44, 'fires in a run', 'w') + T(537, 62, 'adds days and cost', 'w') +
      T(320, 110, 'accepted, proposed or closed; CSV and xlsx round trip', 'm')),
  },
  {
    id: 'engine-mc-weather', name: 'Weather windows', kind: 'engine',
    summary: 'Workability and waiting time from a wave hindcast: Hs and Tp limits per operation, seeded.',
    detail: 'analysis/risk/weather.js (F50) takes hindcast rows parsed by parseHindcastSeries. An operation is workable at a step when Hs is at most alpha times its Hs limit and, if both are given, Tp lies in its range. monthlyWorkability returns the share of time workable per calendar month (null for a month without data), and a waiting-time model adds the wait before a window of the needed length opens. Pure and seeded: the same series, limits and seed give the same numbers. A register row can be marked as weather so that a run uses the waiting time instead of a fixed duration risk. Test: test:montecarlo.',
    source: 'app/src/analysis/risk/weather.js, app/src/analysis/risk/register.js, app/scripts/test-analysis-montecarlo.mjs',
    pic: (A) => SV(140, 'Waves under the limit open the window',
      P('M20,90 C60,40 100,100 140,60 C180,24 220,96 260,70 C300,50 340,100 380,64', 'ln') +
      L(20, 62, 400, 62, 'warn') + T(412, 66, 'Hs limit x alpha', 'l m') +
      R(270, 70, 110, 32, 'solid', 5, mv(A, 'opacity', [0.3, 1, 1], 3)) + T(325, 90, 'workable', 'w') + R(40, 108, 80, 18, 'off', 4) + T(80, 121, 'wait', 'm')),
  },
  {
    id: 'engine-mc-cost-jcl', name: 'Cost risk and joint confidence', kind: 'engine',
    summary: 'Cost from the same iterations as the finish dates, with deterministic cost and a joint confidence level.',
    detail: 'analysis/risk/jcl.js (F45) gets cost from the same iterations as the finish dates, so each figure carries that run\'s seed and iteration count. detCost is the deterministic cost: every item at its base (time-dependent x 1, fixed x 1), no events fired, plus indirect cost as rate per week x deterministic weeks. Time-dependent items scale with the sampled duration. The joint confidence level is the share of iterations that meet both a finish target and a cost target. Liquidated damages are never part of this cost. F43 (analyze risks, SDPM) turns a required probability into a finish and a total-cost target. Test: test:montecarlo.',
    source: 'app/src/analysis/risk/jcl.js, app/src/workspace/windows/F43Window.jsx, app/scripts/test-analysis-montecarlo.mjs',
    pic: (A) => SV(150, 'Finish and cost from one run; the corner met by both is the JCL',
      L(40, 20, 40, 120) + L(40, 120, 340, 120) + T(190, 140, 'finish', 'm') + T(16, 70, 'cost', 'm') +
      [[90, 90], [160, 80], [230, 48], [120, 100], [210, 90]].map((p) => C(p[0] + 40, p[1], 4, 'dot')).join('') +
      R(40, 70, 190, 50, 'hot', 4, blink(A, 4)) + R(400, 40, 220, 56, 'box') + T(510, 62, 'JCL = share inside', 'b') + T(510, 82, 'both targets', 'm')),
  },
  {
    id: 'engine-mc-exposure', name: 'LD and standby exposure', kind: 'engine',
    summary: 'Liquidated damages and standby cost per iteration, from a contract date typed in the EoT register.',
    detail: 'analysis/risk/exposure.js (F29, F30) ldDays(res, k, ldDay) returns, per iteration, the calendar days the tracked finish runs past the LD date (finish day = t - 1). The LD date is always an input from the Contract / EoT register (forensics/eot.js, engine day index); nothing derives it from the schedule. ldRows and the reference helpers of timecost/costs.js give the LD rows and refuse an incomplete one (ldComplete, ldMissingParts). The result is an exposure distribution beside the finish distribution, with standby cost for the vessels still on hire. Test: test:montecarlo.',
    source: 'app/src/analysis/risk/exposure.js, app/src/analysis/timecost/costs.js, app/src/analysis/forensics/eot.js, app/scripts/test-analysis-montecarlo.mjs',
    pic: (A) => SV(130, 'Days past the typed LD date become cost',
      L(30, 90, 420, 90) + L(250, 30, 250, 100, 'warn') + T(250, 22, 'LD date (typed)', 'm') +
      [60, 120, 180, 230].map((x) => C(x, 84, 5, 'dot')).join('') + [290, 330, 380].map((x) => C(x, 84, 5, 'solid', blink(A))).join('') +
      R(450, 36, 170, 52, 'box') + T(535, 58, 'LD days x rate', 'b') + T(535, 76, 'per iteration', 'm')),
  },
  {
    id: 'engine-mc-qsra', name: 'QSRA read-outs', kind: 'engine',
    summary: 'Buffers, removal curves, tail analysis by risk combination, shape detection and the CDF chart model.',
    detail: 'analysis/risk/qsra.js adds QSRA read-outs on the unchanged Monte Carlo result: buffer handling (QSR-009), removal curves for the hover overlay (QSR-007, what the finish curve would be without a risk), tail analysis by risk combination (QSR-010), shape detection (QSR-011), the CDF chart model with markers, density, zoom and grid (QSR-004), and the grouping of removal rows (QSR-008). All functions are pure, no DOM; a result r is what simulate() returns (r.finish[k], r.wdIdx, r.det.EF, r.tracked, r.events, r.firedBits). The F66Qsra view draws them. Test: test:montecarlo.',
    source: 'app/src/analysis/risk/qsra.js, app/src/workspace/windows/F66Qsra.jsx, app/scripts/test-analysis-montecarlo.mjs',
    pic: (A) => SV(150, 'Remove one risk and see how far the curve moves',
      P('M30,110 C100,106 160,60 200,30 C230,16 280,14 330,14', 'ln') +
      P('M30,110 C100,108 150,80 180,52 C210,30 260,22 330,20', 'acc', A ? '<animate attributeName="opacity" values="0.3;1;1" keyTimes="0;0.5;1" dur="4s" repeatCount="indefinite"/>' : '') +
      L(30, 120, 340, 120) + T(190, 140, 'finish', 'm') +
      R(400, 30, 220, 40, 'box') + T(510, 55, 'without risk R3: -6 d', 'b') + R(400, 80, 220, 40, 'box') + T(510, 105, 'tail by combination', 'm')),
  },
  {
    id: 'engine-mc-scenarios', name: 'Risk scenarios and three versions', kind: 'engine',
    summary: 'Saved run snapshots, and optimistic, most likely and pessimistic versions of one project.',
    detail: 'analysis/risk/scenarios.js (F32) saves a run\'s inputs and read-outs under airl.scenarios.v1:risk:<project>, with list, rename and delete; the list is capped at SCENARIO_CAP = 50 and evicts the oldest first. It never touches the schedule. F60 (risk scenarios) compares the optimistic, most likely and pessimistic versions of one project side by side with a goal summary and buffers, can save them as CODE_opt, CODE_exp and CODE_pes versions, and synchronizes actual data. Every number is the engine CPM (riskScenarios.js).',
    source: 'app/src/analysis/risk/scenarios.js, app/src/workspace/windows/F60Window.jsx',
    pic: (A) => SV(130, 'Three versions of one project side by side',
      ['opt', 'exp', 'pes'].map((t, i) => R(20 + i * 205, 26, 190, 60, i === 1 ? 'hot' : 'box', 8, i === 1 ? blink(A) : '') + T(115 + i * 205, 52, ['optimistic', 'most likely', 'pessimistic'][i], 'b') + T(115 + i * 205, 72, ['finish 14/03', 'finish 02/04', 'finish 28/04'][i], 'mono')).join('') +
      T(320, 112, 'saved as CODE_opt, CODE_exp, CODE_pes', 'm')),
  },
  {
    id: 'engine-mc-benchmark', name: 'Monte Carlo benchmark', kind: 'engine',
    summary: 'A run compared with an export of Spider Project or Primavera Risk Analysis, check by check.',
    detail: 'analysis/risk/benchmark.js (F45) compares a run of mc.js with the export of a reference tool, Spider Project (main) or Primavera Risk Analysis (additional), on P50, P80 and P90 finish, the probability of the contract and LD dates, the finish S-curve, the criticality index and the tornado rank. It also times a 5,000-activity run. A check passes inside its band, warns inside the band but past WARN_AT of it, and fails outside it. The reference file is data the user supplies, as CSV or JSON with one row per activity, P-dates as ISO, dd/mm/yyyy or an engine finish day index. Nothing here changes the run or the project.',
    source: 'app/src/analysis/risk/benchmark.js, app/src/analysis/risk/sensitivity.js, app/scripts/test-analysis-montecarlo.mjs',
    pic: (A) => SV(130, 'Each statistic is checked inside a tolerance band',
      ['P50', 'P80', 'P90'].map((t, i) => T(40, 40 + i * 28, t, 'l b') + L(90, 36 + i * 28, 400, 36 + i * 28) + R(190, 28 + i * 28, 120, 16, 'off', 4) + C([250, 280, 340][i], 36 + i * 28, 6, ['solid', 'solid', 'warn'][i], i === 2 ? blink(A) : '')).join('') +
      R(440, 30, 180, 60, 'box') + T(530, 54, 'pass / warn / fail', 'b') + T(530, 74, 'vs reference tool', 'm')),
  },
  // ------------------------------------------------------------------ Forensics
  {
    id: 'engine-forensic-diff', name: 'Forensic diff of two revisions', kind: 'engine',
    summary: 'Added, deleted, changed and renumbered activities and relationships between two updates (AACE MIP 3.3).',
    detail: 'analysis/forensics/diff.js (F12) matches activities on activity code and relationships on (predecessor, successor, type). An activity that disappears while one with the same name and WBS appears is reported as a renumber, not a delete plus add. It lists changes to durations, constraints, calendars, logic and options (optionChanges), the finish and total-float movement in working days, and exports through rowsCsv and rowsMd or a print page. The shared helpers of rev.js (prep, finishIso, dataDateIso, tfWd, wdDiff) are the one definition of those quantities for the whole forensic module. Test: scripts/test-analysis-forensics.mjs.',
    source: 'app/src/analysis/forensics/diff.js, app/src/analysis/forensics/rev.js, app/src/analysis/forensics/print.js, app/scripts/test-analysis-forensics.mjs',
    pic: (A) => SV(150, 'Match by code; a new code with the same name is a renumber',
      R(16, 20, 250, 110, 'box') + T(141, 38, 'update 4', 'm') + T(40, 62, 'A100  Pour slab', 'l mono') + T(40, 84, 'A110  Cure', 'l mono') + T(40, 106, 'A120  Strip', 'l mono') +
      R(374, 20, 250, 110, 'box') + T(499, 38, 'update 5', 'm') + T(398, 62, 'A100  Pour slab', 'l mono') + T(398, 84, 'B110  Cure', 'l mono', ) + T(398, 106, 'A120  Strip  +3 d', 'l mono') +
      L(270, 84, 370, 84, 'acc', true) + R(280, 92, 80, 22, 'hot', 6, blink(A)) + T(320, 108, 'renumber', 'm')),
  },
  {
    id: 'engine-forensic-windows', name: 'Update window analysis and milestone history', kind: 'engine',
    summary: 'Longest path before and after each update, milestone float erosion and finish movement history.',
    detail: 'analysis/forensics/windows.js (F14, MIP 3.3) computes the longest path (longestPath, drivingPreds) before and after each update window, the float erosion of milestones against typed contract dates, and a concurrency flag from delay events tagged employer, contractor or neutral (a flag only, never a conclusion). analysis/forensics/history.js (F13) gives the milestone history, the largest finish movements and the snapshot matrix across all revisions. The Gantt driving-link layer reads the same driving predecessor function. Test: scripts/test-analysis-forensics.mjs.',
    source: 'app/src/analysis/forensics/windows.js, app/src/analysis/forensics/history.js, app/scripts/test-analysis-forensics.mjs',
    pic: (A) => SV(140, 'Window by window, the longest path may move',
      L(30, 100, 610, 100) + ['U1', 'U2', 'U3'].map((t, i) => L(30 + i * 190, 30, 30 + i * 190, 100, 'ln') + T(30 + i * 190, 120, t, 'm')).join('') +
      R(40, 40, 170, 18, 'solid', 5) + R(230, 40, 150, 18, 'solid', 5) + R(400, 66, 190, 18, 'hot', 5, mv(A, 'x', [300, 400, 400], 4)) + T(500, 36, 'path switches', 'm')),
  },
  {
    id: 'engine-forensic-halfstep', name: 'Half-step (bifurcated) analysis', kind: 'engine',
    summary: 'Splits the change between two updates into progress and revision, in working days, to the day.',
    detail: 'analysis/forensics/halfStep.js (F15, MIP 3.4). A* is update A plus only the actual progress reported in update B: status, actual start and finish, remaining duration, data date. No logic, duration, constraint or option revision from B is applied. A* is rescheduled with A\'s options. Progress effect = A* - A and revision effect = B - A*, both in working days on B\'s calendar, so progress + revision equals the total to the day. The source updates are cloned and never changed (cloneProject). Test: scripts/test-analysis-forensics.mjs.',
    source: 'app/src/analysis/forensics/halfStep.js, app/src/analysis/forensics/diff.js, app/src/analysis/forensics/rev.js, app/scripts/test-analysis-forensics.mjs',
    pic: (A) => SV(130, 'A to A* is progress; A* to B is revision; the two add up',
      R(30, 40, 90, 36, 'box') + T(75, 63, 'A', 'b') + R(270, 40, 90, 36, 'hot', 6, blink(A)) + T(315, 63, 'A*', 'b') + R(510, 40, 90, 36, 'box') + T(555, 63, 'B', 'b') +
      L(122, 58, 266, 58, 'acc', true) + L(362, 58, 506, 58, 'acc', true) + T(194, 38, 'progress', 'm') + T(434, 38, 'revision', 'm') +
      L(75, 96, 555, 96, 'ln') + T(315, 116, 'total = progress + revision', 'm')),
  },
  {
    id: 'engine-forensic-tia', name: 'Time impact analysis with fragnets', kind: 'engine',
    summary: 'Insert delay fragnets into an update on a clone and measure the finish impact in working days (MIP 3.6, 3.7).',
    detail: 'analysis/forensics/tia.js (F16) defines an event {id, title, date, source, tag employer|contractor|neutral, fragnet:{acts, links, ties, snet}}. ties connect fragnet activities to existing activities of the update. insertFragnets works on a clone, so the source update is never changed; the impact is the change of the finish, in working days only, with no money in these tables. A table of events gives each event\'s own impact and the cumulative impact. recovery.js (TIA-006) then shortens open, driving (zero-float) work, longest first, one cut at a time and re-solving after each, until the impacted finish is back on the unimpacted one; it returns edits in the agent\'s edit shape and applies nothing. Tests: test:tia, test-pl3-tia.',
    source: 'app/src/analysis/forensics/tia.js, app/src/analysis/forensics/recovery.js, app/scripts/test-tia.mjs, app/scripts/test-pl3-tia.mjs',
    pic: (A) => SV(150, 'Insert the delay on a clone; the finish moves by the impact',
      R(30, 26, 170, 22, 'solid', 5) + R(200, 26, 150, 22, 'solid', 5) + R(350, 26, 120, 22, 'solid', 5) + T(540, 42, 'unimpacted', 'l m') +
      R(30, 66, 170, 22, 'solid', 5) + R(200, 66, 60, 22, 'warn', 5, mv(A, 'width', [0, 60, 60], 3)) + R(260, 66, 150, 22, 'solid', 5) + R(410, 66, 120, 22, 'solid', 5) + T(540, 82, 'impacted', 'l m') +
      L(470, 20, 470, 98, 'ln') + L(530, 56, 530, 98, 'acc') + T(500, 120, '+ 4 working days', 'b')),
  },
  {
    id: 'engine-forensic-trend', name: 'Trend, BEI and earned schedule', kind: 'engine',
    summary: 'BEI, earned schedule and SPI(t) per revision against the baseline, plus a monthly report definition.',
    detail: 'analysis/forensics/trend.js (F17) uses the first revision as baseline. At each revision\'s data date: planned = baseline activities whose baseline finish is before the data date, actual = activities complete in that revision, BEI = actual / planned, ES = the time at which the baseline curve reached the actual count, and SPI(t) = ES / AT (earned schedule over actual time). Basis is activity count unless cost is loaded. analysis/forensics/monthly.js (F43, US-PMR01) measures each calendar month on its month-end revision against the previous one; its SPI(t) is a different measure (rev.js SPIT_PMR) and is not mixed with the trend one. Test: scripts/test-analysis-forensics.mjs.',
    source: 'app/src/analysis/forensics/trend.js, app/src/analysis/forensics/monthly.js, app/src/analysis/forensics/rev.js, app/scripts/test-analysis-forensics.mjs',
    pic: (A) => SV(150, 'Actual progress against the baseline curve gives ES and SPI(t)',
      L(40, 120, 400, 120) + L(40, 20, 40, 120) + P('M40,118 C140,110 260,60 390,22', 'ln') + P('M40,118 C140,116 240,90 330,64', 'acc') +
      L(330, 64, 330, 120, 'ln') + C(330, 64, 6, 'hot', blink(A)) + T(330, 138, 'AT', 'm') + T(250, 138, 'ES', 'm') +
      R(450, 30, 170, 64, 'box') + T(535, 54, 'BEI = actual / planned', 'b') + T(535, 76, 'SPI(t) = ES / AT', 'm')),
  },
  {
    id: 'engine-forensic-eot', name: 'Contract and EoT register', kind: 'engine',
    summary: 'Contract dates and claimed and awarded extensions of time per milestone, from which the LD date follows.',
    detail: 'analysis/forensics/eot.js (F18) keeps one row per contract milestone with its claims {ev, claimed (wd), awarded (wd or null while pending), notice, noticeDays, limitDays, status}. Contract dates are typed from the contract, never computed from the schedule. LD date = contract date + EoT awarded; time-barred or non-compliant claims are excluded. The register is read-only to schedule calculations: nothing here changes a project. It is the single source of the LD date for the risk exposure module (risk/exposure.js) and carries optional dates such as RFD, wellhead and loadout for the scenario book. Test: scripts/test-analysis-forensics.mjs.',
    source: 'app/src/analysis/forensics/eot.js, app/src/analysis/risk/exposure.js, app/scripts/test-analysis-forensics.mjs',
    pic: (A) => SV(130, 'Contract date plus the extension awarded is the LD date',
      R(20, 36, 150, 44, 'box') + T(95, 62, 'contract 01/06', 'b') + T(190, 62, '+', 'b') +
      R(210, 36, 150, 44, 'hot', 6, blink(A)) + T(285, 62, 'EoT 12 wd', 'b') + T(380, 62, '=', 'b') + R(400, 36, 140, 44, 'solid') + T(470, 62, 'LD date', 'w') +
      T(320, 110, 'typed in, never derived from the schedule', 'm')),
  },
  {
    id: 'engine-forensic-spread', name: 'Marine spread days per revision', kind: 'engine',
    summary: 'Vessel active days per revision of an offshore Excel schedule, kept per version for standby exposure.',
    detail: 'analysis/forensics/spread.js (US-MS01) counts marine spread days per revision (vessel x active days), kept per version so the vessel standby exposure in the LD model can read how the spread grew or shrank between revisions. It is read-only to io/xlsxGantt.js: only the vessel rows of the import (project resources and the meta.asPlanned spans) are read. Stored as the spread-days record of each Projects store version (one record, id 1, not carried into new versions: every version keeps the spread of its own import), with vessels {rid, vessel, activeDays, counterDays, spans, first, last} and totalVesselDays.',
    source: 'app/src/analysis/forensics/spread.js, app/src/io/xlsxGantt.js, app/src/analysis/forensics/stores.js',
    pic: (A) => SV(130, 'Vessel days counted per revision',
      ['Rev 1', 'Rev 2', 'Rev 3'].map((t, i) => T(30, 40 + i * 28, t, 'l m') + R(100, 28 + i * 28, [200, 260, 320][i], 18, i === 2 ? 'hot' : 'solid', 4, i === 2 ? mv(A, 'width', [200, 320, 320], 4) : '') + T([320, 380, 440][i], 42 + i * 28, ['200 d', '260 d', '320 d'][i], 'l mono')).join('') +
      T(530, 84, 'standby grows', 'm')),
  },
  {
    id: 'engine-logic-generation', name: 'Logic generation and review', kind: 'engine',
    summary: 'Candidate links for a schedule with no usable network, scored for open ends and loops; real links never change.',
    detail: 'analysis/logic/generate.js detectNoLogic tells whether a schedule needs generated logic (for example an Excel export whose only linkage is shared resources). generateLogic returns candidate links {from, to, type, lag, rule, confidence}; depth 1 builds a resource chain plus open-end closure, depth 2 adds WBS and date sequencing, depth 3 adds loop and date-conflict checks. applyLogic returns a copy with the candidates as predecessors flagged ai:true, and scoreLogic counts open ends, loops and the longest path after CPM. analysis/logic/review.js lets a model add or remove links, but every answer is validated (known ids, no self links, no loops, no duplicates), so a bad answer is ignored and cannot break the network. Test: test:logic-gen.',
    source: 'app/src/analysis/logic/generate.js, app/src/analysis/logic/review.js, app/scripts/test-logic-gen.mjs',
    pic: (A) => SV(140, 'Open-ended activities get candidate links; a loop is refused',
      ['A', 'B', 'C', 'D'].map((t, i) => R(30 + i * 150, 44, 100, 34, 'box', 6) + T(80 + i * 150, 66, t, 'b')).join('') +
      [0, 1, 2].map((i) => L(132 + i * 150, 61, 178 + i * 150, 61, 'acc', true)).join('') +
      P('M580,80 C560,120 90,120 80,82', 'warn', mv(A, 'opacity', [0.2, 1, 1], 3)) + T(320, 112, 'rejected: would make a loop', 'm') + T(320, 28, 'candidate links, ai:true', 'm')),
  },
  {
    id: 'engine-progress-status', name: 'Progress statusing and scheduled pulls', kind: 'engine',
    summary: 'One deterministic status update in Full, Auto or Partial mode; pulls always preview and never commit silently.',
    detail: 'analysis/progress/status.js statusUpdate (PRG-002..005) derives, never caches: inferred values come from the live forecast now. It never overwrites what a person entered (the gate is per field) and tracks who wrote what in a.prov[field] = user, inferred or import. Inferred values are stripped at the start of each run, so running the same update twice changes nothing. Full mode: reported activities take their updates, everything else is assumed not progressed, the data date moves, and unreported work that should have started or finished is listed in missing for confirmation. Auto mode statuses unreported activities from the forecast. analysis/progress/pulls.js (ADM-001) reads a source (csv, api, p6, opc, sharepoint) through an adapter on a cadence and returns a PREVIEW; a source naming an unregistered adapter is refused. Tests: test:progress, test:progress-attach.',
    source: 'app/src/analysis/progress/status.js, app/src/analysis/progress/pulls.js, app/scripts/test-progress.mjs, app/scripts/test-progress-attach.mjs',
    pic: (A) => SV(140, 'Reported rows in, a preview out, committed only by a person or policy',
      R(16, 34, 150, 44, 'box') + T(91, 54, 'reported rows', 'b') + T(91, 70, 'or pull from source', 'm') + L(168, 56, 220, 56, 'acc', true) +
      R(224, 34, 170, 44, 'hot') + T(309, 54, 'statusUpdate', 'b') + T(309, 70, 'user entries win', 'm') + L(396, 56, 440, 56, 'acc', true) +
      R(444, 34, 176, 44, 'solid', 6, blink(A)) + T(532, 54, 'preview', 'w') + T(532, 70, 'one undoable commit', 'w') + T(320, 112, 'run twice, same result', 'm')),
  },
  {
    id: 'engine-lookahead', name: 'Look-ahead', kind: 'engine',
    summary: 'Activities that start, run or finish in the next N weeks, with resources, constraint and float.',
    detail: 'analysis/lookahead/lookahead.js (FEAT-25) takes a window of N weeks from the data date and returns rows {id, name, wbs, start, finish, dur, resources, constraint, status, critical, float} for activities that start, run or finish inside it, filtered by resource or WBS. It is pure and reads the schedule the screens show: sched = {S, F, critical, TF} on the day grid, where a CPM gives ES and EF and a levelled plan S and F. parseLookahead reads English and Indonesian wording ("3-week lookahead for HLV", "look-ahead 3 minggu", "lookahead 2 weeks"). The result becomes a table, a saved F24 filter and an Excel sheet. Test: test:lookahead.',
    source: 'app/src/analysis/lookahead/lookahead.js, app/scripts/test-lookahead.mjs',
    pic: (A) => SV(130, 'Only what touches the window is listed',
      R(230, 14, 180, 92, 'hot', 6, blink(A, 4)) + T(320, 124, 'next 3 weeks', 'm') +
      R(40, 24, 160, 14, 'off', 4) + R(180, 44, 180, 14, 'solid', 5) + R(300, 64, 200, 14, 'solid', 5) + R(420, 84, 190, 14, 'off', 4)),
  },
  {
    id: 'engine-p6-exact-dates', name: 'P6 exact dates kept from the file', kind: 'engine',
    summary: 'The early, late, actual, remaining and target dates with hours that the XER holds, shown or hidden, never used to schedule.',
    detail: 'analysis/p6dates/p6dates.js (FEAT-04, owner decision 2026-10-05) keeps the dates the imported P6 file holds, with their hours, as information the planner can show or hide (shown by default). It is display only: the engine never reads them, so scheduling is unchanged. project.p6Exact = {v, day0, rows} where each row is [ES, EF, LS, LF, AS, AF, RS, RF, TS, TE] in minutes after day0 00:00 (P6 wall-clock read as UTC like io/xer.js) or null when the file has no such date. It is kept on the project so a saved version keeps it, and compact so a 3,000-activity file stays small. The module is pure and import-free; io/xer.js uses it on import. Text only: it is a stored table, with no change to picture.',
    source: 'app/src/analysis/p6dates/p6dates.js, app/src/io/xer.js',
    pic: null,
  },
  {
    id: 'engine-objective', name: 'Optimisation objective builder', kind: 'engine',
    summary: 'A weighted score over finish, cost, idle, peak and lateness, with a strict mode, that the search minimises.',
    detail: 'analysis/optimize/objective.js (OPT-004, OPT-001) buildObjective(spec) returns {score(project, res), terms(project, res), spec}, lower is better. spec = {makespan, cost, idle, peak, late, milestones:[{id, target, early, late}]} are weights, and with the default spec (only the makespan term) the search is the plain time objective. optimizeObjective(project, spec, {seed, iters, strict}) returns {ok, order, res, score, terms, baseline, strict, audit, tried}. It is pure logic over the AIRL engine: nothing here changes engine.js or any AIRL result, and a found order replays through plain airl(). The generator of Pareto strategies and the forensic recovery plan use the same optimiser.',
    source: 'app/src/analysis/optimize/objective.js, app/src/workspace/logic/optRun.js, app/src/engine/engine.js',
    pic: (A) => SV(130, 'Weights turn a plan into one score; lower wins',
      ['finish', 'cost', 'peak'].map((t, i) => T(40, 36 + i * 28, t, 'l m') + R(100, 24 + i * 28, [200, 120, 80][i], 18, 'box', 4) + R(100, 24 + i * 28, [200, 120, 80][i], 18, 'solid', 4, mv(A, 'width', [10, [200, 120, 80][i], [200, 120, 80][i]], 3 + i * 0.5))).join('') +
      L(320, 66, 380, 66, 'acc', true) + R(384, 40, 236, 52, 'hot') + T(502, 62, 'score = sum of terms', 'b') + T(502, 80, 'strict mode available', 'm')),
  },
  // ------------------------------------------------------------------ Import and export
  {
    id: 'engine-io-read-dispatch', name: 'One reader for every schedule file', kind: 'io',
    summary: 'One sniffer and one reader per format serve header import, chat attach, Compare and Portfolio.',
    detail: 'io/readSchedule.js is the single dispatch for every schedule file: the header import (state/io.js), chat attach, Compare, Portfolio, the import wizard (detectFormat, readWorkbook) and the drop toast. detectFormat is the one sniffer and READERS holds the one reader per format. It throws an Error with a plain-language message; a workbook with no known layout throws ImportError NO_TASK_TABLE (io/importError.js) with detail {buf, sheet}, so a caller can open the column mapper (AI mapping or the wizard). Callers branch on the code, never the message. PSPLIB .sm text comes back as {kind: "SM", text} for the caller\'s own loader. Test: test:import-dispatch.',
    source: 'app/src/io/readSchedule.js, app/src/io/importError.js, app/src/io/importCheck.js, app/scripts/test-import-dispatch.mjs',
    pic: (A) => flow3(A, 'The file is sniffed once, then one reader runs', ['any file', 'xer xml xlsx json sm'], ['detectFormat', 'one sniffer'], ['project model', 'or ImportError code'], 'callers branch on the error code, never the message'),
  },
  {
    id: 'engine-io-upload-guard', name: 'Upload guard and zip-bomb guard', kind: 'io',
    summary: 'Size, extension and signature checks before any reader runs, and declared-size limits before any unzip.',
    detail: 'io/uploadGuard.js (T-12-03) checks size, extension and file signature before a reader parses a file. It is pure, so the browser import and a server upload endpoint share it, and it returns a message or null. io/importCheck.js (F04) gives plain-language errors for an empty file, an unsupported one, malformed XML and a file with no activities, shown as "<file name>: <message>", over the list of openable extensions (sprj, xer, xml, p6xml, xlsx, xlsm, csv, json, sm, txt). io/safeZip.js (QA-02) replaces fflate\'s bare unzipSync in every XLSX or ZIP reader: it checks the declared sizes in the filter before anything is inflated, which bounds the memory a file can take. Measured on the owner\'s client books: largest 18 MB unpacked, ratio at most 5.5. Test: scripts/test-upload-local.mjs.',
    source: 'app/src/io/uploadGuard.js, app/src/io/importCheck.js, app/src/io/safeZip.js, app/scripts/test-upload-local.mjs',
    pic: (A) => SV(130, 'Checks run before any parser sees the bytes',
      R(14, 40, 120, 44, 'box') + T(74, 66, 'file', 'b') + L(136, 62, 176, 62, 'acc', true) +
      R(180, 28, 150, 68, 'hot', 6, blink(A)) + T(255, 52, 'size, type,', 'b') + T(255, 68, 'signature', 'b') + T(255, 86, 'declared unzip size', 'm') +
      L(332, 62, 372, 62, 'acc', true) + R(376, 40, 100, 44, 'solid') + T(426, 66, 'reader', 'w') +
      L(255, 98, 255, 112, 'warn', true) + T(255, 124, 'refused with a message', 'm')),
  },
  {
    id: 'engine-io-xer', name: 'Primavera P6 XER import', kind: 'io',
    summary: 'A lossless XER parse and a project model on the day grid, with calendars, constraints, status, actuals and options.',
    detail: 'io/xer.js parseXER returns {header, tables} generically and losslessly; xerToProject returns the engine project and meta. Durations and lags become integer working days on the day grid, calendars are weekly 7-boolean patterns plus per-day exceptions, and day 0 is the earliest of plan start, data date and any actual or early start so every date has a non-negative index; project.dataDate is the index of PROJECT.last_recalc_date. P6 constraints, status, actuals, remaining duration and LOE flags map to a.cstr, a.status, a.actStart, a.actFinish, a.remain, a.kind; P6\'s own dates and raw values stay in meta for comparison. decodeXERBytes reads UTF-8 first and falls back to cp1252, cp1251 and gb18030 by the least damaged text. XER version bounds XER_MIN and XER_MAX come from schedOptions.js. Tests: test:xer, test:xer-tz, test:xer-fidelity (real files from AIRL_P6_DIR, skipped without them).',
    source: 'app/src/io/xer.js, app/src/io/schedOptions.js, app/src/analysis/p6dates/p6dates.js, app/scripts/test-xer.mjs',
    pic: (A) => flow3(A, 'Tables in, an engine project out; nothing is dropped silently', ['.xer file', 'TASK PRED CALENDAR'], ['parseXER', 'lossless tables'], ['engine project', 'day grid + meta'], 'P6 dates and raw values stay in meta for comparison'),
  },
  {
    id: 'engine-io-xer-export', name: 'XER export, check and write-back', kind: 'io',
    summary: 'A pre-export check, a hardened writer, status and actuals written back, and revision provenance in the file.',
    detail: 'io/xerCheck.js (F03) lists what the file will carry and every value that cannot be written exactly; each finding is {code, ids, text} with stable codes, warnings let the planner continue and errors block the export. io/xer.js projectToXER is the hardened writer (over engine toXER), writeBackXER writes status, actuals, calendars and options back into the source XER, and roundTrip returns a diff report. io/xerExport.js exports one stored project version: TASK status, actuals, remaining work and the PROJECT data date, with the file name from project code, version label and data date, and keeps each surviving activity\'s task_id while listing inserted, removed and re-timed activities (revision note). io/xerUdf.js adds user-defined fields and activity codes (UDFTYPE, UDFVALUE, ACTVTYPE, ACTVCODE, TASKACTV) so values such as time-location positions travel with the file. Test: test:xer-fidelity.',
    source: 'app/src/io/xerCheck.js, app/src/io/xer.js, app/src/io/xerExport.js, app/src/io/xerUdf.js, app/scripts/test-xer-fidelity.mjs',
    pic: (A) => SV(150, 'Errors block the write; warnings continue; the written file is re-read',
      R(14, 30, 150, 50, 'box') + T(89, 52, 'project version', 'b') + T(89, 68, 'status, actuals', 'm') + L(166, 55, 206, 55, 'acc', true) +
      R(210, 24, 150, 62, 'hot', 6, blink(A)) + T(285, 48, 'xerCheck', 'b') + T(285, 66, 'errors block', 'm') + T(285, 80, 'warnings pass', 'm') +
      L(362, 55, 402, 55, 'acc', true) + R(406, 30, 214, 50, 'solid') + T(513, 52, '.xer + revision note', 'w') + T(513, 68, 'task_id kept', 'w') +
      L(513, 82, 513, 104, 'ln', true) + T(513, 122, 'round trip re-reads it', 'm')),
  },
  {
    id: 'engine-io-p6xml-msp', name: 'P6 XML, MS Project XML', kind: 'io',
    summary: 'APIBusinessObjects and MSPDI XML read into XER-shaped tables, then the same project model.',
    detail: 'io/p6xml.js (F04) parses a small dependency-free XML tree, converts Primavera P6 XML (APIBusinessObjects) into XER-shaped tables with a list of unmapped elements (p6xmlToTables) and then into the same project and meta as an XER (p6xmlToProject). io/mspxml.js does the same for Microsoft Project XML (MSPDI): mspxmlToTables, mspxmlToProject. Because both produce XER-shaped tables, every downstream step (calendars, constraints, options, analysis) is shared with the XER path and nothing is read twice. io/p6xmlWrite.js writes P6 XML back. What the source holds that the model cannot carry is listed as unmapped and shown by the import report (F45 matrix).',
    source: 'app/src/io/p6xml.js, app/src/io/mspxml.js, app/src/io/p6xmlWrite.js, app/src/workspace/logic/fidelity.js',
    pic: (A) => flow3(A, 'Two XML dialects become XER-shaped tables', ['P6 XML / MSPDI', 'APIBusinessObjects'], ['XER-shaped tables', 'unmapped listed'], ['same project', 'as an XER'], 'one downstream path for all three formats'),
  },
  {
    id: 'engine-io-spider-json', name: 'Spider JSON import and export', kind: 'io',
    summary: 'The ProjTabJSONExport read into a project with the Spider source kept, and written back with edits.',
    detail: 'io/spider.js spiderToProject(textOrObj, opts) reads the Spider JSON export into the engine project and meta; projectToSpiderJSON(project, res, opts) writes it, projectToSpiderTabText writes the SPSC tab text OPER and LINK tables. The calendar model stays in meta.spiderCal (readSpiderCalendarModel), the reduced source stays on project.spiderSource (reduceSpiderSource, size guarded) with a fingerprint, and migrateSpiderSource brings an older saved version up to date. io/spiderCarry.js (SP-AD-03) keeps the rest losslessly, per row and per table (about 130 tables the source does not keep) in project.ext.F13j, so the project can be written back as the Spider file it came from with the edits made since; above CARRY_MAX_CHARS = 600,000 only counts are kept and the report says so. Tests: test:spider, test:spider-app, test:spider-library-ui.',
    source: 'app/src/io/spider.js, app/src/io/spiderCarry.js, app/src/io/README-spider.md, app/scripts/test-spider.mjs',
    pic: (A) => flow3(A, 'The reduced source feeds the minute engine; the carry keeps the rest', ['Spider JSON', 'about 130 tables'], ['reduced source', 'calendars + resources'], ['project + carry', 'written back later'], 'above 600,000 characters only counts are kept'),
  },
  {
    id: 'engine-io-spider-model', name: 'Spider model, organisation and sprj files', kind: 'io',
    summary: 'Cost, material, risk and organisation data from a Spider file, and the native .sprj decoded in the browser.',
    detail: 'io/spiderModel.js spiderModelExt(sp, project) loads what a Spider file holds beyond the schedule into the models the windows read (docs/prds/spider-import-map.md). It is pure and touches nothing on the day grid, so the CPM and RSC suites stay byte-identical. Calculated columns (Plan, Total, Pes, Exp, Opt) are never imported: the app computes them, only INPUT columns are read. io/spiderOrg.js maps users, access rights and areas to the F74 organisation and the PBS to the F75 programme; users are personal data, so no name or address goes into a warning or a report, and the pbs shape is marked UNVERIFIED in its header. io/sprj.js decodes the native .sprj into the Spider JSON shape in the browser without upload: 152 of 152 probe files decode; start and finish dates are never invented. Tests: test:sprj, test:spider.',
    source: 'app/src/io/spiderModel.js, app/src/io/spiderOrg.js, app/src/io/sprj.js, app/scripts/test-sprj.mjs',
    pic: (A) => flow3(A, 'The native file is decoded locally; only input columns are read', ['.sprj', 'binary, no spec'], ['sprj2json decoder', 'status OK / WARN / ERROR'], ['Spider JSON shape', 'then spiderToProject'], 'dates Spider calculates are never invented'),
  },
  {
    id: 'engine-io-xlsx-gantt', name: 'Excel Gantt import and export', kind: 'io',
    summary: 'The offshore daily-grid vessel Gantt workbook read as merged spans, and written back as fresh OOXML.',
    detail: 'io/xlsxGantt.js reads the "daily-grid vessel Gantt" workbook (offshore .xlsm family) directly from OOXML with fflate, not SheetJS, because the community SheetJS build does not expose cell fills, and the workbook encodes each activity as a merged horizontal span whose top-left cell carries the label and a solid fill. Writing is hand-built OOXML. All unzipping goes through safeZip. The vessel rows and meta.asPlanned spans of the import feed the spread module (forensics/spread.js). Test: test:xlsx (real files from AIRL_P6_DIR, skipped without them); the format notes are in io/README-xlsx.md.',
    source: 'app/src/io/xlsxGantt.js, app/src/io/README-xlsx.md, app/src/io/safeZip.js, app/scripts/test-xlsx.mjs',
    pic: (A) => SV(140, 'A merged, filled span in the grid becomes an activity',
      Array.from({ length: 5 }, (_, i) => R(30 + i * 72, 20, 68, 20, 'off', 2)).join('') +
      R(66, 50, 180, 20, 'solid', 3, blink(A)) + T(156, 65, 'Lift module', 'w') + R(210, 78, 140, 20, 'hot', 3) + T(280, 93, 'Hook-up', 'b') +
      L(400, 62, 440, 62, 'acc', true) + R(444, 40, 176, 44, 'box') + T(532, 60, 'activity, start,', 'b') + T(532, 76, 'finish, vessel', 'm')),
  },
  {
    id: 'engine-io-xlsx-templates', name: 'Excel task-table templates and AI column map', kind: 'io',
    summary: 'Declarative templates for tables with one row per activity, learned ones beside the built-in, and a model-assisted map.',
    detail: 'io/xlsxTemplates.js is a declarative registry for Excel task tables (for example a P6 export with Activity ID, Activity Name, Remaining Duration, Start, Finish, Total Float). The standard readers in xlsxGantt.js stay first in line and are never edited by a template; the registry handles only files they refuse. Built-in templates are frozen and learned ones (phase 2) are added beside them and can never replace a built-in id. io/importTemplates.js builds blank import templates to download. When nothing fits, io/xlsxAiMap.js asks the configured model to map columns: only sheet names, the header row and at most 15 sample rows are sent; the answer is validated, dry-run through the same parser as every template and shown in the import preview, and nothing is saved as a learned template until confirmed. Test: test:xlsx-templates.',
    source: 'app/src/io/xlsxTemplates.js, app/src/io/xlsxAiMap.js, app/src/io/importTemplates.js, app/scripts/test-xlsx-templates.mjs',
    pic: (A) => SV(150, 'A model proposes a column map; the parser proves it before it is saved',
      R(14, 28, 150, 52, 'box') + T(89, 50, 'sheet header +', 'b') + T(89, 68, '15 sample rows', 'm') + L(166, 54, 206, 54, 'acc', true) +
      R(210, 28, 130, 52, 'hot', 6, blink(A)) + T(275, 50, 'model maps', 'b') + T(275, 68, 'columns', 'm') + L(342, 54, 382, 54, 'acc', true) +
      R(386, 28, 234, 52, 'solid') + T(503, 50, 'dry run in the parser', 'w') + T(503, 68, 'preview, then confirm', 'w') + T(320, 116, 'nothing is learned until confirmed', 'm')),
  },
  {
    id: 'engine-io-psplib', name: 'PSPLIB .sm benchmark files', kind: 'io',
    summary: 'The j30, j60, j90 and j120 single-mode RCPSP sets parse into a project, with CSV and XER export.',
    detail: 'engine.js parseSM(text) reads a PSPLIB single-mode .sm file (the j30, j60, j90 and j120 sets) and returns {jobs, caps, horizon, nJobs, nRes} with jobs[j] = [dur, [successors], [demands]]. It throws a readable Error on anything unreadable, including multi-mode .mm files and a file with no PRECEDENCE RELATIONS, REQUESTS/DURATIONS or RESOURCEAVAILABILITIES section. buildFromSMText creates the project, scheduleCSV writes the schedule as CSV and toXER as XER. These files carry the invariants of the engine: j301_1 has CPM 38 and optimum 43, and j12051_2 replays to exactly 227 d. A PSPLIB-shaped XER is recognised by the library shelf. Tests: test:engine, test:bench-psplib.',
    source: 'app/src/engine/engine.js, app/public/uploads/j12051_2.sm, app/scripts/bench-psplib.mjs, app/scripts/lib-psplib-xer.mjs',
    pic: (A) => flow3(A, 'A benchmark file in, a project the search can solve', ['.sm file', 'j30 ... j120'], ['parseSM', 'jobs, caps, horizon'], ['AIRL project', 'optimum 43 for j301_1'], 'multi-mode .mm files are refused with a clear message'),
  },
  {
    id: 'engine-io-export-dialog', name: 'Export dialog and fidelity report', kind: 'screen',
    summary: 'Every format with options, a fidelity report before anything is written, and a round-trip check after.',
    detail: 'F12 (workspace/windows/F12Window.jsx, logic in workspace/logic/exportFormats.js) lists every export format with its options and shows the fidelity report before anything is written: what the file carries, what the target cannot hold, and warnings and errors with activity IDs; errors block (exportReport, exportPreCheck, conversionPreview). buildExport writes the file and exportRoundTrip re-reads what was written and compares it. The table exports of what is on screen sit in the same dialog. F45 (Interchange fidelity) shows the format x entity matrix, Scheduled, Carried or Lost, both ways, with live round trips on the open project and the Riverside demo and the suites behind each claim. F13 handles Spider tables (TSV) with date order and encoding, and the round-trip check export -> import -> export.',
    source: 'app/src/workspace/windows/F12Window.jsx, app/src/workspace/windows/F45Window.jsx, app/src/workspace/windows/F13Window.jsx, app/src/workspace/logic/exportFormats.js',
    pic: (A) => SV(150, 'See what the target cannot hold before the file is written',
      R(14, 22, 190, 100, 'box') + T(109, 42, 'format: P6 XER', 'b') + T(109, 64, 'carried: 412 tasks', 'm') + T(109, 82, 'lost: 3 resource curves', 'm') + R(24, 92, 170, 22, 'warn', 6, blink(A)) + T(109, 108, '2 warnings, 0 errors', 'w') +
      L(206, 72, 250, 72, 'acc', true) + R(254, 44, 160, 56, 'solid') + T(334, 68, 'write file', 'w') + T(334, 86, 'blocked on error', 'w') +
      L(416, 72, 456, 72, 'acc', true) + R(460, 44, 160, 56, 'hot') + T(540, 68, 'round trip', 'b') + T(540, 86, 're-read and diff', 'm')),
  },
  {
    id: 'engine-io-import-wizard', name: 'Import wizard', kind: 'screen',
    summary: 'Detect, map columns, dry-run per table with a validator, then import with Undo; Cancel changes nothing.',
    detail: 'F16 (workspace/windows/F16Window.jsx, logic in workspace/logic/importWizard.js) works in three steps. One: detect the format, the encoding, the counts, the project or sheet and the date order. Two: map the columns of a spreadsheet and save the mapping as a template. Three: a dry-run report per table, the validator (errorCount, fileChecks), and what is carried and what is lost. Then Import, or add as a project, with Undo import; Cancel changes nothing. It reuses detectFormat and readWorkbook from readSchedule.js, so the wizard and the plain header import cannot disagree about a file. restoreAppState puts the app back for Undo. Test: test:import-dispatch.',
    source: 'app/src/workspace/windows/F16Window.jsx, app/src/workspace/logic/importWizard.js, app/src/io/readSchedule.js, app/scripts/test-import-dispatch.mjs',
    pic: (A) => SV(130, 'Three steps; nothing changes until Import',
      ['1 Detect', '2 Map', '3 Dry run'].map((t, i) => R(16 + i * 150, 30, 138, 44, i === 2 ? 'hot' : 'box', 8, i === 2 ? blink(A) : '') + T(85 + i * 150, 57, t, 'b')).join('') +
      L(156, 52, 164, 52, 'ln', true) + L(306, 52, 314, 52, 'ln', true) + L(456, 52, 484, 52, 'acc', true) +
      R(488, 30, 132, 44, 'solid') + T(554, 57, 'Import + Undo', 'w') + T(320, 108, 'Cancel changes nothing', 'm')),
  },
  {
    id: 'engine-io-pdf-offline', name: 'PDF text and offline ZIP page', kind: 'io',
    summary: 'Text of a PDF for the schedule builder, and an offline index.html so an exported ZIP opens from disk.',
    detail: 'io/pdfText.js (GEN-001) extracts the text of a PDF for the schedule builder: text only, no OCR and no images, at most PDF_MAX_PAGES = 60 pages and PDF_MAX_CHARS = 24,000 characters. The reader (unpdf, pdf.js inside) is loaded only when a PDF is opened, never with the shell, so the single-file build does not carry it. isPDF checks the %PDF signature. io/offlineHtml.js (T-07-02) builds the offline index.html of the ZIP export: from a served build it fetches the page and inlines every same-origin module script and stylesheet; from the single-file build it rebuilds the page from its own inline style and script tags; on the dev server, which loads /src/main.jsx through Vite and cannot be inlined, it says so. Test: scripts/test-offline-zip.mjs.',
    source: 'app/src/io/pdfText.js, app/src/io/offlineHtml.js, app/scripts/test-offline-zip.mjs',
    pic: (A) => SV(130, 'Two small converters at the file boundary',
      R(16, 26, 120, 40, 'box') + T(76, 51, 'PDF', 'b') + L(138, 46, 178, 46, 'acc', true) + R(182, 26, 150, 40, 'hot', 6, blink(A)) + T(257, 51, 'text, 60 pages', 'b') +
      R(16, 80, 120, 36, 'box') + T(76, 103, 'built page', 'b') + L(138, 98, 178, 98, 'acc', true) + R(182, 80, 150, 36, 'solid') + T(257, 103, 'inlined index.html', 'w') +
      T(480, 70, 'no OCR, no images', 'm') + T(480, 98, 'opens from disk', 'm')),
  },
];
