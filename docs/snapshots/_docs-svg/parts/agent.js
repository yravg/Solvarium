// Scheduling agent (app/src/agent + state/agentChat.js + the Agent views): feature catalogue for the docs-svg page.
// Pictures use only the host classes (.viz .box .hot .solid .off .warn .dot .ln .acc .ring .scan .glyph, text .m .l .b .a .w .s .mono).

// ---------------------------------------------------------------- picture helpers (local, pure)
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const S = (H, label, inner) => `<svg class="viz" viewBox="0 0 640 ${H}" role="img" aria-label="${esc(label)}">${inner}</svg>`;
const R = (x, y, w, h, c = 'box', rx = 8, kids = '') => `<rect class="${c}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}">${kids}</rect>`;
const T = (x, y, s, c = '') => `<text x="${x}" y="${y}" class="${c}">${esc(s)}</text>`;
const Ln = (x1, y1, x2, y2, c = 'ln') => `<line class="${c}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
const Ar = (x1, y, x2) => `<path class="ln" d="M${x1},${y} L${x2},${y} M${x2 - 6},${y - 4} L${x2},${y} L${x2 - 6},${y + 4}"/>`;
const an = (A, attr, values, kt, dur, begin = '0s') => (A ? `<animate attributeName="${attr}" values="${values}" keyTimes="${kt}" dur="${dur}" begin="${begin}" repeatCount="indefinite"/>` : '');
const pulse = (A) => an(A, 'opacity', '1;.55;1', '0;.5;1', '2s');
const dot = (A, path, dur = '3s') => (A ? `<circle class="dot" r="4"><animateMotion dur="${dur}" repeatCount="indefinite" path="${path}"/></circle>` : '');
const fit = (s, n) => (s.length > n ? s.slice(0, n - 1) + '~' : s);

// three boxes: input -> change (hot) -> result
const flow3 = (A, label, a, b, c, note = '') => S(note ? 140 : 120, label,
  R(14, 24, 170, 62) + T(99, 52, a[0], 'b') + T(99, 70, a[1], 'm')
  + Ar(188, 55, 230) + R(234, 20, 172, 70, 'hot', 8, pulse(A)) + T(320, 48, b[0], 'b') + T(320, 66, b[1], 'm') + T(320, 82, b[2] || '', 'm')
  + Ar(410, 55, 452) + R(456, 24, 170, 62, 'solid') + T(541, 52, c[0], 'w') + T(541, 70, c[1], 'w')
  + dot(A, 'M186,55 L454,55') + (note ? T(320, 120, note, 'm') : ''));

// mini Gantt: rows = [name, x0, x1, w, hot]; x within 130..620. A ghost marks where a moving bar started.
const gantt = (A, label, rows, note = '') => {
  let s = '';
  rows.forEach(([n, x0, x1, w, hot], i) => {
    const y = 14 + i * 30;
    s += T(14, y + 17, n, 'l m');
    if (x0 !== x1) s += R(x0, y, w, 20, 'box', 6);
    s += R(x1, y, w, 20, hot ? 'hot' : 'solid', 6, x0 !== x1 ? an(A, 'x', `${x0};${x1};${x1};${x0}`, '0;.4;.9;1', '5s') : (hot ? pulse(A) : ''));
  });
  const H = Math.max(120, 20 + rows.length * 30 + (note ? 22 : 0));
  return S(H, label, s + (note ? T(380, H - 8, note, 'm') : ''));
};

// small table: head = 3 labels, rows = [[a,b,c],..], hot = highlighted row index
const tbl = (A, label, head, rows, hot, note = '') => {
  let s = R(14, 10, 612, 28 + rows.length * 26, 'box') + T(30, 30, head[0], 'l m') + T(300, 30, head[1], 'l m') + T(470, 30, head[2], 'l m');
  s += R(18, 40 + hot * 26, 604, 24, 'hot', 6, pulse(A));
  rows.forEach((r, i) => { s += T(30, 57 + i * 26, r[0], 'l') + T(300, 57 + i * 26, r[1], 'l mono') + T(470, 57 + i * 26, r[2], i === hot ? 'l b' : 'l'); });
  const H = Math.max(120, 50 + rows.length * 26 + (note ? 24 : 0));
  return S(H, label, s + (note ? T(320, H - 8, note, 'm') : ''));
};

// row of states: items = [label, state] state in solid|warn|off ; checks the way a health table shows them
const meter = (A, label, items, note) => {
  let s = '';
  items.forEach(([n, c], i) => {
    const x = 14 + (i % 4) * 156, y = 12 + Math.floor(i / 4) * 46;
    s += R(x, y, 146, 38, 'box') + `<circle class="${c}" cx="${x + 18}" cy="${y + 19}" r="7">${c === 'warn' ? pulse(A) : ''}</circle>` + T(x + 32, y + 24, n, 'l');
  });
  const H = 22 + Math.ceil(items.length / 4) * 46 + 24;
  return S(H, label, s + T(320, H - 8, note, 'm'));
};

// ---------------------------------------------------------------- area
export const AREA = {
  id: 'agent',
  title: 'Scheduling agent',
  blurb: 'A chat that reads, explains and proposes changes to the open schedule. The rules decide every edit; a connected model may only phrase it, and nothing is written until the planner presses Accept.',
};

// ---------------------------------------------------------------- features
export const FEATURES = [
  {
    id: 'agent-chat-surfaces', name: 'Agent chat: tab, drawer and dock', kind: 'screen',
    summary: 'One chat reachable as the Agent tab, a floating drawer and a right-dock pane.',
    detail: `The Agent tab is the full chat. Every other tab except Agent and Gantt carries a floating Agent button that opens the same chat in a drawer (AgentDrawer.jsx, compact AgentTab), and the right dock has an Agent pane (DockAgent.jsx) that follows the four-panel layout mock: hello bubble, chat bubbles, a Proposal box, three suggestions and the composer. Everything the mock has no place for (processing steps, matches, cards, feedback, templates, builder, audit, scenarios, summary) follows below the mock part and is never removed. All three surfaces read the same state (agent.msgs, onAgentSend, onAgentDecide), so a question asked in the drawer shows in the tab. The composer is the contentEditable MentionInput with # and @ pickers. The chat mode Ask, Plan or Agent decides what a proposal may do (see the mode entry). Tests: test:agent; browser walks scripts/test-v3-agent-dock-ui.mjs and scripts/test-e2e-agent.mjs.`,
    source: 'app/src/views/AgentTab.jsx, app/src/views/AgentDrawer.jsx, app/src/views/DockAgent.jsx, app/src/state/agentChat.js',
    pic: (A) => flow3(A, 'One chat, three places', ['Agent tab', 'full chat'], ['Same messages', 'drawer + dock follow'], ['Open anywhere', 'same thread'], 'agent.msgs is shared by the tab, the drawer and the dock'),
  },
  {
    id: 'agent-chat-modes', name: 'Ask, Plan and Agent modes', kind: 'ui',
    summary: 'Three chat modes decide whether a proposal is dropped, review-only or fully actionable.',
    detail: `steps.js defines CHAT_MODES = ask, plan, agent and modeReply(msg, mode). In Agent mode (the default) a reply that carries a proposal keeps its Accept and Reject buttons. In Plan mode the proposal is flagged planOnly: it is shown for review, Accept is refused (agentDecide returns early on planOnly) and auto-apply never fires. In Ask mode the proposal is removed from the reply, its match list is kept, and the text ends with the line that no change is proposed and that Plan or Agent will propose it. The switch only changes how the same parsed answer is presented; the rule parser and the model path run identically. Test: test:agent.`,
    source: 'app/src/agent/steps.js, app/src/state/agentChat.js, app/src/agent/autoApply.js',
    pic: (A) => tbl(A, 'Chat mode and what a proposal does', ['mode', 'proposal card', 'Accept'], [['Ask', 'removed, text only', 'none'], ['Plan', 'planOnly, review', 'refused'], ['Agent', 'full card', 'allowed']], 2, 'same parsed answer, three presentations'),
  },
  {
    id: 'agent-hash-mentions', name: '# mentions and plain-name scope', kind: 'ui',
    summary: 'Pills for WBS, activity, resource and name narrow the request to exactly those activities.',
    detail: `Typing # opens a three-column picker (MentionInput.jsx) of WBS phases, activities and resources. A pick becomes an atomic pill and serialises to the token format of agent.js: #A7 for a single word, #"Multi word" for a phrase (mentions.js pillText, parseSegments, trailingQuery, applyPick). extractMentions reads those tokens; resolveMention and collectChips turn them into chips of kind wbs, activity, resource, name or code; inferPlainEntities also finds entities written without a #. With P6 names a WBS node is listed by its name and a repeated name by its code path. chipsToFilter builds the scope (WBS, resource and name filters are intersected) and filterActivities applies it. The explicit # mention always wins over what a model would guess. Test: test:agent (mentions helpers run under plain node because they are JSX-free).`,
    source: 'app/src/agent/mentions.js, app/src/views/MentionInput.jsx, app/src/agent/agent.js (extractMentions, resolveMention, collectChips, chipsToFilter)',
    pic: (A) => flow3(A, '# pill narrows the scope', ['"delay #Piping"', 'composer pill'], ['chip -> filter', 'WBS ∩ name'], ['14 matches', 'ids listed'], 'a pill is the scope; no guessing'),
  },
  {
    id: 'agent-scope-rules', name: 'Scope: every, location and soft codes', kind: 'engine',
    summary: 'Wording like every / each / all and building or zone names refine which activities are touched.',
    detail: `The scope of an edit is more than the pills. impliesEvery reads every, each and all so the edit expands to all matches and never to the first one only. parseLocationConstraint separates a building or zone ("S1-2") from the activity name so a compound name matches the right activities (resolveCompoundName). The AIRL project model has no activity codes, so projectSummary.inferSoftCodes derives soft codes from the names and codeContains scopes by them; the processing log says when a code was identified (wording.codeIdentified). coerceFilter normalises a filter handed over by a model. A request that names no usable scope does not edit anything: the agent answers with a question (see the clarify entry). Tests: test:agent, test:generative (scope cases).`,
    source: 'app/src/agent/agent.js (impliesEvery, parseLocationConstraint, coerceFilter, resolveCompoundName), app/src/agent/projectSummary.js, app/src/agent/wording.js',
    pic: (A) => tbl(A, 'Scope rules turn words into activity sets', ['wording', 'rule', 'result'], [['"every concrete repair"', 'impliesEvery', 'all matches'], ['"in S1-2"', 'location constraint', 'zone only'], ['"#Civil"', 'soft code', 'code scope']], 0),
  },
  {
    id: 'agent-intent-duration', name: 'Duration edits', kind: 'engine',
    summary: 'Increase or reduce a duration by percent, add days, or set it, including productivity drops.',
    detail: `parseDurationIntent and detectIntent turn the sentence into one of three duration operations: multiply_duration (a percentage, for example +20%), add_duration_days and set_duration. productivityFactor reads wording such as "productivity is down 20%" and converts it into the matching duration stretch. The result is a proposal whose edits list every activity with before and after, the activities touched are shown as match rows, and the new durations are integer working days on the engine day grid. The chat reply states the match count ("found N activities"). Nothing changes until Accept. Evaluation: the 37 core cases of evalset.js hold this parser at 100 percent in test:agent.`,
    source: 'app/src/agent/agent.js (parseDurationIntent, productivityFactor, buildEdits), app/src/agent/evalset.js',
    pic: (A) => gantt(A, 'Duration +20% stretches the bar', [['Pour slab', 130, 130, 200, false], ['Cure', 330, 330, 120, false], ['Backfill A', 130, 130, 240, true]], 'Backfill A 200 d -> 240 d (+20%)'),
  },
  {
    id: 'agent-intent-delay', name: 'Delay start', kind: 'engine',
    summary: 'Delay an activity or phase by days or weeks; mapped to lag on the incoming links.',
    detail: `parseDelayIntent reads "delay X by 2 weeks". The AIRL engine has no start constraint to push, so delay_start is mapped to a lag added on every incoming relationship of each matched activity (agent.js header). On a start activity with a start constraint (SNET, SO or MSO) the constraint day moves instead. The proposal shows the lag before and after per edge and the estimated finish impact. Durations and lags are integer working days. Calendar wording is converted with the project start date. Test: test:agent; evalset cases cover days, weeks and Indonesian wording.`,
    source: 'app/src/agent/agent.js (parseDelayIntent, buildEdits, START_CSTR)',
    pic: (A) => gantt(A, 'Delay start slides the bar by lag', [['Predecessor', 130, 130, 140, false], ['Piping', 270, 340, 150, true]], 'delay 10 d = +10 d lag on the incoming link'),
  },
  {
    id: 'agent-intent-lag', name: 'Lag after or before', kind: 'engine',
    summary: 'Add lag on outgoing or incoming relationships of the matched activities, per edge.',
    detail: `parseLagIntent handles "add 7 days lag after every concrete repair" (add_lag_after, outgoing links) and "lag before" (add_lag_before, incoming links). The edit is per relationship edge, so a proposal row names the predecessor and successor and the lag before and after. The wording every, each or all expands to all matches. The templates catalog lists the cues of this edit ("lag-after-every" and siblings) so the processing log can state how the request was interpreted. Test: test:agent; the broad set (evalset.broad.js) adds relative and abbreviated phrasings.`,
    source: 'app/src/agent/agent.js (parseLagIntent), app/src/agent/templates.js',
    pic: (A) => gantt(A, 'Lag opens a gap after the activity', [['Concrete repair', 130, 130, 150, false], ['Next activity', 280, 350, 160, true]], '+7 d lag after every matched activity'),
  },
  {
    id: 'agent-intent-constraint', name: 'Constraints from chat', kind: 'engine',
    summary: 'Set SNET, SNLT, FNET, FNLT, MSO, MFO or ALAP on the matched activities, with a calendar date.',
    detail: `parseConstraintIntent recognises the constraint types in CSTR_TYPES (SNET, SNLT, FNET, FNLT, MSO, MFO, ALAP) and, for the dated ones, a calendar date that parseCalendarDate reads. The date is converted to a day number from the app start date (ctx.startDate, day 0 of the engine grid), so "no earlier than 15 Jul 2024" lands on the right day. The edit kind is set_constraint (EDIT_KINDS in intents.js) and the proposal label shows the type and the date. Test: test:agent.`,
    source: 'app/src/agent/agent.js (parseConstraintIntent, parseCalendarDate, CSTR_TYPES), app/src/agent/intents.js',
    pic: (A) => gantt(A, 'A start-no-earlier-than wall holds the bar', [['Mobilise', 130, 130, 120, false], ['Install (SNET)', 250, 330, 160, true]], 'SNET 15 Jul pushes the start to the wall'),
  },
  {
    id: 'agent-intent-crew', name: 'Crew and resource demand', kind: 'engine',
    summary: 'Set, assign or release crew members on matched activities ("X needs 2 laborers").',
    detail: `parseCrewIntent reads "X needs 2 laborers", "assign 2 #LAB to X" and "release laborers from X" into { qty, resource, scopeText } with the crew words cut out of the scope, and the edit op is set_resource. A named crew change (F51) goes through the crew editor's own writer (workspace/logic/crews.js setCrew, crewChangeList): the proposal shows the crew members per crew and per activity, activities that have already started keep the old members and are listed as frozen, and the row field reads "crew members". The accept path rebuilds calendars and re-solves like any edit. Tests: test:agent-crew, test:agent.`,
    source: 'app/src/agent/agent.js (parseCrewIntent, crewProposal), app/src/workspace/logic/crews.js, app/scripts/test-agent-crew.mjs',
    pic: (A) => tbl(A, 'Crew demand before and after', ['activity', 'resource', 'demand'], [['Excavate A', 'LAB', '1 -> 2'], ['Excavate B', 'LAB (started)', 'kept at 1'], ['Excavate C', 'LAB', '1 -> 2']], 0, 'started work keeps its members'),
  },
  {
    id: 'agent-structural', name: 'Add and remove activities', kind: 'engine',
    summary: 'Insert an activity after a scope or remove one; removal bridges the successor links.',
    detail: `parseStructural and buildStructuralProposal handle "add inspection activity 5 days after every X" (add), several predecessors or zones (add_multi, with wording from wording.js) and "remove X" (remove). A removed activity bridges: each successor is linked to the removed activity's predecessors, so logic is kept (keptCounts, moveKept, applyStructural). A new activity gets the next free id (nextActivityId) and takes "with N <resource>" for its crew. Rows with field warning are shown to review and block auto-apply. On Accept the calendars and horizon are rebuilt and the priority order is rebuilt (LST) for structural accepts. Test: test:agent (structural add / remove cases).`,
    source: 'app/src/agent/agent.js (parseStructural, buildStructuralProposal, applyStructural, nextActivityId, moveKept)',
    pic: (A) => flow3(A, 'Remove bridges the links', ['A -> X -> B', 'remove X'], ['bridge', 'A -> B kept'], ['proposal rows', 'warnings listed'], 'logic is never left open'),
  },
  {
    id: 'agent-proposal-card', name: 'Proposal card and impact estimate', kind: 'ui',
    summary: 'Every edit comes as a card with before/after rows, a match count and an estimated impact.',
    detail: `A parsed edit never writes: it comes back as a proposal (summary, edits or structural rows, matches, scenarioName). estimateProposalImpact solves a dry-run CPM of the edited copy, without AIRL, and returns finish and span before and after plus an optional cost and overload mini-table (UX-17), which wording.estimatedImpactLine prints. The card is collapsible, lists the matched activities (click goes to the Gantt), carries Accept, Reject and a scenario name, and shows thumbs feedback (agentCards.setFeedback, AST-011). On a Spider project the numbers come from the Spider view. Tests: test:agent, test:agent-apply, test:agent-spider.`,
    source: 'app/src/agent/agent.js (estimateProposalImpact, buildEdits), app/src/agent/wording.js, app/src/agent/agentCards.js, app/src/views/AgentTab.jsx',
    pic: (A) => tbl(A, 'Proposal rows with the estimated impact', ['activity', 'field', 'before -> after'], [['A120 Piping', 'duration', '20 -> 24'], ['A130 Hydrotest', 'lag', '0 -> 5'], ['Finish', 'estimate', '812 -> 817']], 2, 'Accept / Reject below the card'),
  },
  {
    id: 'agent-accept-replan', name: 'Accept and replan', kind: 'life',
    summary: 'Accept applies the edit, rebuilds calendars, re-solves CPM and re-levels, into a new scenario.',
    detail: `agentDecide(msg, accept, draft, by, plan) is the one writer. It checks the tool gate (Accept is tier T2, the planner's), refuses a Plan-only proposal and one made on another project, then snapshots the change baseline (the Gantt delta column compares against it), rebuilds the calendars and horizon the way the Data tab Apply does, re-solves CPM and, if a levelled plan existed, levels again. The change lands in a new scenario named from the request (acceptInto, scenarioNameFrom); choosing the current draft keeps the active scenario's id and baseline. A set of 100 or more edits streams in chunk by chunk with a progress bar and Cancel (BLK-006); a re-level of a very large levelled schedule is made in the engine worker first (NFR-003). Reject marks the proposal rejected and writes nothing. Accepted proposals become lessons. Tests: test:agent-apply, test:agent.`,
    source: 'app/src/state/agentChat.js (agentDecide), app/src/agent/wording.js (acceptInto), app/src/agent/brain.js (createLessons)',
    pic: (A) => flow3(A, 'Accept runs the replan', ['Pending card', 'Accept pressed'], ['edit -> CPM', 'level again'], ['New scenario', 'Gantt delta'], 'Reject writes nothing'),
  },
  {
    id: 'agent-auto-apply', name: 'Auto-apply mode', kind: 'ui',
    summary: 'An optional per-user mode applies a safe proposal without pressing Accept; the default is Accept.',
    detail: `The setting agent.apply is 'accept' (default) or 'auto', per user in localStorage (airl.ws.agent.apply), switchable back at any time. autoApplyVerdict decides a pending proposal and returns auto true or a one-line reason it was held: not in Agent chat mode or planOnly (no reason shown), viewer role, no access under the F74 rights of the acting user (accessReason checks each edited activity), a pending clarification card, more than 50 activities (AUTO_APPLY_MAX), structural warnings to review, no impact estimate yet, or a levelled schedule of 2,000 or more activities replanned off the page. State agentAutoApply then calls the same agentDecide path as the Accept button. Owner decision of 2026-10-05. Test: test:agent-apply.`,
    source: 'app/src/agent/autoApply.js, app/src/state/agentChat.js (agentAutoApply)',
    pic: (A) => meter(A, 'Auto-apply holds a proposal when a rule trips', [['Agent mode', 'solid'], ['Can edit', 'solid'], ['Impact known', 'solid'], ['> 50 activities', 'warn'], ['Warnings', 'warn'], ['Viewer role', 'off']], 'all green -> applied; any amber -> Held for Accept'),
  },
  {
    id: 'agent-clarify-cards', name: 'Questions instead of guesses', kind: 'ui',
    summary: 'Ambiguous requests come back as a question card with a recommended option.',
    detail: `When the scope is missing, a value is ambiguous or two readings exist, the agent asks (CLARIFY_KIND in intents.js; generative what-ifs answer { ok: false, clarify }). agentCards.makeQuestionCard builds the radio card: at least two options with unique ids, at most one recommended, the recommended option preselected, and a Send button; answerCard locks it and defaultChoice reports the preselection. The same card carries knowledge-base conflicts between sources. Nothing is assumed (AST-013): an unanswered card stops auto-apply ('clarification pending'). The core and broad eval sets include clarify cases where an edit would be a failure. Tests: test:agent, test:pl3-agent.`,
    source: 'app/src/agent/agentCards.js, app/src/agent/intents.js, app/src/agent/kbChat.js (settleConflict)',
    pic: (A) => flow3(A, 'Ambiguity asks, never guesses', ['"shorten it"', 'no scope'], ['Question card', '2+ options, 1 recommended'], ['Send', 'then the request is asked again'], 'a missing id or amount is never invented'),
  },
  {
    id: 'agent-queries', name: 'Schedule questions', kind: 'engine',
    summary: 'Read-only answers: when, critical path, float, drag, duration, counts, resources, overload.',
    detail: `matchQuery(project, message, ctx) returns a typed query: when, critical, float_of, zerofloat, drag, duration, count, resource, summary, overload_days, list_month, help, and the engine commands level, optimize and optimize_n. queryTargets resolves the activities named in the question. Answers are read from the same CPM the screens show and every number is citable (see sources entry). A question is tier T0 (read) unless it returns a proposal card, replans or downloads: q:fix_housekeeping, q:compress_to, q:crash_advice and q:modes_sample are T1, q:level and q:optimize are T2, q:pdf_sample is T3 (tiers.js). test:pl3-agent runs every query type and fails if one proposes or replans below its tier.`,
    source: 'app/src/agent/agent.js (matchQuery, queryTargets), app/src/agent/tiers.js, app/scripts/test-pl3-agent.mjs',
    pic: (A) => flow3(A, 'A question reads the CPM', ['"when does Piping start"', 'typed query'], ['matchQuery', 'type: when'], ['Day 42', 'source chip'], 'read only, tier T0'),
  },
  {
    id: 'agent-diagnose-late', name: 'Why is it late: driving path', kind: 'engine',
    summary: 'Names the driving predecessor of a late start and can show the driving path.',
    detail: `diagnose_late answers "why is the start of X starting so late?" by naming the predecessor that drives the start from the CPM (sched.F), and driving_path (drivingPath) lists the chain back from the activity. Building and zone wording is disambiguated by parseLocationConstraint plus compound-name matching, so "Piping in S1-2" finds one activity. diagnoseDrivingWording in wording.js sets the reply text. The preset "Why is it late" fills it with the longest activity of the open project. Tests: test:agent, training pattern DIAGNOSE.md.`,
    source: 'app/src/agent/agent.js (diagnoseLate, drivingPath), app/src/agent/wording.js, app/src/agent/training/patterns/DIAGNOSE.md',
    pic: (A) => gantt(A, 'The driver sets the late start', [['Permit', 130, 130, 160, true], ['Design', 130, 130, 110, false], ['Install', 290, 290, 200, false]], 'Install starts when Permit finishes'),
  },
  {
    id: 'agent-crash-advice', name: 'Crash and compress advice', kind: 'engine',
    summary: 'Suggests which activities to compress for a target, and ranks crashing by net saving.',
    detail: `compress_to answers "what do I need to accelerate to get X 2 weeks earlier?" (compressionCandidates walks the predecessors of the target and proposes cuts to critical activities, at most 6 edits, never below zero days). crash_advice (crashAdvice) answers "what should I crash?" using the engine's crashWhatIf bound to the current order, so the agent never calls the engine itself: the best net saving per crashable activity over cuts of 1 to maxCut, best first. Both come back as proposals (tier T1) with the edit rows to Accept. Wording: compressIntro and compressReduceLine. Tests: test:agent, test:pl3-agent.`,
    source: 'app/src/agent/agent.js (compressionCandidates, crashAdvice), app/src/agent/wording.js',
    pic: (A) => gantt(A, 'Compressing the critical chain', [['Excavate', 130, 130, 180, false], ['Pipe', 310, 310, 170, true], ['Test', 480, 440, 90, true]], 'cut Pipe, the target moves 2 weeks earlier'),
  },
  {
    id: 'agent-lookahead', name: 'Lookahead and next-month lists', kind: 'engine',
    summary: 'Lists what runs in a scope next month, or builds a 3-week lookahead as a read-only answer.',
    detail: `list_month ("show me X activities for next month", activitiesInMonth) filters a scope by calendar month. lookaheadChat.lookaheadReply (FEAT-25) answers "3-week lookahead for HLV" and the Indonesian "look-ahead 3 minggu" as a read-only reply: no proposal, nothing to Accept, taken from the levelled plan when one exists and otherwise from the CPM. It is hooked into agentSend before the query matcher. The Next-month lookahead preset is the one-click version. Tests: test:agent, test:pl3-agent.`,
    source: 'app/src/agent/lookaheadChat.js, app/src/agent/agent.js (activitiesInMonth), app/src/agent/presets.js',
    pic: (A) => gantt(A, 'Only the window is listed', [['In window A', 200, 200, 120, true], ['In window B', 260, 260, 150, true], ['After window', 500, 500, 100, false]], '3-week window, read only'),
  },
  {
    id: 'agent-housekeeping', name: 'Fix open ends (housekeeping)', kind: 'engine',
    summary: 'Proposes links for dangling starts and ends and zeroes out leads.',
    detail: `buildHousekeepingProposal(project, cpm) links open starts and open ends and zeroes leads, using a solved CPM to choose the sink and start. In chat the wording "fix open ends" or "fix housekeeping" is routed to the Assurance cleanse rules (ANALYSIS_INTENTS openends / cleanse) so it lands as a cleanse proposal with the module cited. It is proposal tier T1: it appears as a card and changes nothing until Accept. Tests: test:agent, test:pl2-agent.`,
    source: 'app/src/agent/agent.js (buildHousekeepingProposal), app/src/agent/analysisTools.js (openends), app/src/analysis/quality/cleanse.js',
    pic: (A) => flow3(A, 'Open ends get a link', ['3 open ends', 'no successor'], ['Cleanse rules', 'link to finish'], ['Proposal card', 'links + lead = 0'], 'nothing changes until Accept'),
  },
  {
    id: 'agent-level-optimize', name: 'Level and optimize commands', kind: 'cmd',
    summary: 'Typed commands run the engine: level resources, run the search, optimize N times.',
    detail: `matchQuery recognises "level resources", "resource constrained", "run RCS" and "level the schedule" as the level command, "optimize", "run the search" and "search orderings" as optimize, and optimize_n for a repeated run. These replan what is on screen, so they are tier T2 (level, optimize, optimize_n) and the planner's own message is the confirmation. On a Spider project the Level menu runs Spider RSC instead (agent stays on the day grid for Level from chat, see the Spider entry). The engine itself is untouched; the agent only calls the typed schedule API. Tests: test:pl3-agent, test:agent.`,
    source: 'app/src/agent/agent.js (matchQuery level / optimize), app/src/agent/tiers.js',
    pic: (A) => flow3(A, 'Chat command to the engine', ['"level resources"', 'T2 command'], ['AIRL levelling', 'then ordering search'], ['Levelled plan', 'on screen'], 'runs only on the planner message'),
  },
  {
    id: 'agent-compare-critical', name: 'Compare critical path', kind: 'engine',
    summary: 'Compares the baseline critical chain with the current one and lists what entered or left.',
    detail: `compareCriticalPath(baselineIds, currentIds) compares two critical sets and the compare_critical query presents it ("Compare critical path" preset, "Baseline chain against the current one"). The answer lists activities that became critical, stopped being critical, and those that stayed. The baseline is the schedule snapshot the project kept. Test: test:agent.`,
    source: 'app/src/agent/agent.js (compareCriticalPath), app/src/agent/presets.js',
    pic: (A) => tbl(A, 'Critical set before and now', ['activity', 'baseline', 'now'], [['A120 Piping', 'critical', 'critical'], ['A140 Valves', 'float 4', 'critical'], ['A150 Paint', 'critical', 'float 6']], 1),
  },
  {
    id: 'agent-modes-pdf-samples', name: 'Modes sample and sample PDF', kind: 'io',
    summary: 'Two labelled samples: a duration proposal from a bundled modes sheet and a printable summary.',
    detail: `buildModesSampleProposal(project, modesPack) builds set_duration edits from the bundled modes sample (samples/modes-sample.json, a stand-in for a Modes.xlsx) and returns them as a proposal (tier T1). buildScheduleSummaryPdfHtml(project, schedule, opts) builds a print- and download-friendly schedule summary HTML, labelled as a sample (tier T3, because it downloads). Both exist to show the pipeline end to end; neither reads a client file. Test: test:pl3-agent (tier check).`,
    source: 'app/src/agent/agent.js (buildModesSampleProposal, buildScheduleSummaryPdfHtml), app/src/agent/samples/modesSample.js, app/src/agent/samples/modes-sample.json',
    pic: (A) => flow3(A, 'Bundled sample to a proposal', ['modes-sample.json', 'bundled'], ['set_duration rows', 'proposal'], ['Accept or reject', 'labelled sample']),
  },
  {
    id: 'agent-templates', name: 'Query templates and the processing log', kind: 'ui',
    summary: '73 named templates classify a request for the log; they never drive an edit.',
    detail: `templates.js holds QUERY_TEMPLATES (73 entries, the PlanLab catalogue from the Python Scheduling Agents backend plus AIRL additions for levelling, the optimizer, DCMA, housekeeping and summaries) in eight groups: Edit schedule, What-if, Add / remove activities, Search & scope, Ask the schedule, Analysis & health, Engine commands, Help. classifyQuery(message, ctx) is pattern based and deterministic; the real parser result (queryType, structural) pins the template so the log is honest. The reply's log reads Interpreted query as "<template-id>". The Templates popover on the Agent tab lists the catalogue with examples. Display only: execution stays with agent.js. Test: test:agent.`,
    source: 'app/src/agent/templates.js, app/src/agent/steps.js',
    pic: (A) => flow3(A, 'A template names the request', ['"add 7 d lag after all"', 'free text'], ['classifyQuery', 'lag-after-every'], ['Log line', 'Interpreted query as ...'], 'display only, never drives an edit'),
  },
  {
    id: 'agent-processing-steps', name: 'Processing steps, matches and export', kind: 'ui',
    summary: 'Each turn shows a progressive step log, grouped match rows, timings and Copy / Copy MD.',
    detail: `steps.buildProcessingSteps produces the grey indented log per turn: Processing query, Classifying, Interpreted query as, Filtering schedule (#chips), Generating edits, each with an elapsed time (formatElapsed). AgentTab renders it progressively while the agent is busy and collapsed above the reply afterwards. buildMatchGroups turns m.ids into rows (click goes to the Gantt). formatAgentTime prints the stamps and chatToMarkdown exports a whole chat; Copy, Copy MD and Fork sit under each reply. Replies stream into the thread at most once per 60 ms (NFR-007) and JSON meant for the rules is not shown. Tests: test:agent, test:agent-sessions.`,
    source: 'app/src/agent/steps.js, app/src/views/AgentBits.jsx (ProcessingSteps, MatchRows)',
    pic: (A) => tbl(A, 'Step log of one turn', ['step', 'detail', 'time'], [['Processing query', 'delay #Piping 2 weeks', '2 ms'], ['Interpreted as', 'delay-start', '1 ms'], ['Filtering', '14 activities', '3 ms'], ['Generating edits', '14 rows', '5 ms']], 3),
  },
  {
    id: 'agent-models', name: 'Pluggable model providers', kind: 'engine',
    summary: 'Any of nine providers can phrase a proposal; the rules still decide every edit.',
    detail: `models.js PROVIDER_PRESETS: Ollama (local, scheduling-agent-3b preferred), Claude (login) through the Claude Code CLI, Claude (Anthropic Messages API), OpenRouter, DeepSeek, 9router, andalai.com, LM Studio and a Custom OpenAI-compatible endpoint. Wire kinds are ollama, openai (/v1/chat/completions with tools), anthropic and claude-cli. A provider is usable only when providerReady is true: Save and test succeeded and a key is set if the preset needs one. Every provider gets one tool, propose_edits (plus propose_what_if for generative what-ifs). Its arguments pass through normalizeArgs and then resolveEditIntent: the wording and explicit # mentions win, and the model op only fills in when the rules find none. The model can never edit directly and a model caller never goes above tier T1. The Models tab (ModelSetupTab.jsx) has one card per provider (Base URL, key, model, Save and test, Disconnect) and the Provider and Model pills in the composer list only connected providers. Tests: test:agent, test:models-ui.`,
    source: 'app/src/agent/models.js, app/src/views/ModelSetupTab.jsx, app/src/agent/tiers.js',
    pic: (A) => flow3(A, 'The model proposes, the rules decide', ['Provider', 'propose_edits args'], ['normalizeArgs', 'resolveEditIntent'], ['Proposal card', 'wording wins'], 'model can never write the plan'),
  },
  {
    id: 'agent-grounding', name: 'Model grounding', kind: 'engine',
    summary: 'The model is briefed with the project summary, activity catalog, neighbours and lessons.',
    detail: `buildGrounding assembles the brief every provider gets: how-to-answer rules, the project summary (projectSummary.buildProjectSummary: WBS list, repeating name patterns such as parades or zones, cross-WBS interfaces, soft codes, glossary), the activity catalog with CPM early start, early finish and total float, the mentioned entities, the knowledge-network neighbourhood of those entities (brain.localGraph), the lessons accepted earlier on the same scope, the template the request classified as and the agent pack version. chatHistory adds the last 6 turns. On a Spider project the catalog and head line come from spiderAnswers.spiderFacts. A reply from a model that states a number or id found neither in the schedule nor in the request gets a visible warning chip (see sources entry). Test: test:agent (grounding checks).`,
    source: 'app/src/agent/models.js (buildGrounding, chatHistory), app/src/agent/projectSummary.js, app/src/agent/brain.js, app/src/agent/spiderAnswers.js',
    pic: (A) => tbl(A, 'What the model is told', ['block', 'content', 'source'], [['Summary', 'WBS, patterns', 'projectSummary'], ['Catalog', 'ES / EF / TF', 'CPM'], ['Neighbours', 'linked scope', 'brain'], ['Lessons', 'earlier accepts', 'lessons']], 1),
  },
  {
    id: 'agent-model-server', name: 'Model setup server and keys', kind: 'io',
    summary: 'Keys stay on the server in a gitignored file; the page only sees whether one is set.',
    detail: `On the dev or preview server, modelsetup.mjs exposes /api/model-setup, /api/model-setup/test and /api/llm/chat. Provider keys live in app/model-setup.local.json (gitignored); the browser only receives keySet and keyHint (abcd...wxyz). Saving with a blank key keeps the stored key; only Disconnect clears it; an unknown provider is refused with 400 and a cross-site request with 403. A static build has no /api, so openModelStore falls back to browser localStorage (airl.agent.models.v1) with direct fetch, and QA-07 lets the planner keep a key for this session only (sessionStorage, gone when the tab closes). Ollama in a static build needs OLLAMA_ORIGINS set to the page origin. Test: test:agent (model-setup server checks), test:models-ui.`,
    source: 'app/modelsetup.mjs, app/src/agent/models.js (openModelStore, keyHint, SESSION_KEYS_KEY)',
    pic: (A) => flow3(A, 'The key never reaches the page', ['Page', 'keySet + keyHint'], ['modelsetup.mjs', 'key in local.json'], ['Provider call', 'via /api/llm/chat'], 'blank key keeps; Disconnect clears'),
  },
  {
    id: 'agent-claude-login', name: 'Claude (login) provider', kind: 'engine',
    summary: 'Answers through the Claude Code CLI signed in on this computer; no API key is stored.',
    detail: `The preset claude-login (kind claude-cli) runs the Claude Code CLI installed on this computer with its own sign-in (claude auth login). claudeCli.mjs starts it with no tools, no MCP servers, no user or project settings and an empty working directory, so it can only write text, and only for requests from this computer (isLoopback). It exists in server mode only: a hosted or single-file copy shows that it is not available. Because the CLI cannot call a tool, the brief asks for propose_edits arguments as JSON and models.parseChatResponse reads them, the same path as a router that answers in content. Model aliases sonnet, opus and haiku plus the full Claude ids are offered (CLAUDE_LOGIN_MODELS). Test: test:agent.`,
    source: 'app/claudeCli.mjs, app/modelsetup.mjs, app/src/agent/models.js (CLAUDE_LOGIN_MODELS, parseChatResponse)',
    pic: (A) => flow3(A, 'Local CLI, no key stored', ['Chat request', 'from this computer'], ['claude CLI', 'no tools, empty dir'], ['JSON args', 'parsed by the rules'], 'loopback requests only'),
  },
  {
    id: 'agent-reply-speed', name: 'Reply speed: slow or fast', kind: 'ui',
    summary: 'Slow asks the model first; fast answers from the rules at once when they find something.',
    detail: `replySpeed.js stores the choice per user (localStorage airl.agent.speed.v1). Slow (default) asks the connected model first and falls back to the rules. Fast answers from the rules immediately when they already find an edit or a query and asks the model only when they find nothing. agentSend checks the speed before the model call (rulesFirst). With no connected provider both behave the same. Test: test:agent.`,
    source: 'app/src/agent/replySpeed.js, app/src/state/agentChat.js (agentSend)',
    pic: (A) => tbl(A, 'Who answers first', ['speed', 'first', 'then'], [['Slow (default)', 'model', 'rules fallback'], ['Fast', 'rules', 'model if none']], 0),
  },
  {
    id: 'agent-tiers', name: 'Tool tiers T0 to T3', kind: 'engine',
    summary: 'Every tool of the agent has a tier; a model never goes beyond a proposal.',
    detail: `tiers.js is the one table: T0 read, T1 propose, T2 commit, T3 export or send. The tools a routine names and every tool of the chat agent are in it (read, cpm, query, health_check, kb_answer are T0; propose, run_skill, report_draft, edit, struct, analysis, scenarios, propose_edits are T1; commit, apply_changes, accept are T2; export_xer, export_report, send_email, share_link, delete_version are T3). agentSend names the tool of each turn and toolGate(tool, by) refuses a caller above its maximum: a planner may reach T3, a model only T1, anything else only T0. An unknown tool is treated as T3. The planner's own message or click is the confirmation for every tier. Test: test:pl3-agent and the AGT-002 checks in test:agent.`,
    source: 'app/src/agent/tiers.js, app/src/state/agentChat.js (gate)',
    pic: (A) => S(150, 'Four tiers and who may reach them',
      ['T0 read', 'T1 propose', 'T2 commit', 'T3 send'].map((n, i) => R(14 + i * 156, 22, 146, 46, i === 1 ? 'hot' : 'box', 8, i === 1 ? pulse(A) : '') + T(87 + i * 156, 50, n, i === 1 ? 'b' : '')).join('')
      + Ln(14, 92, 170, 92, 'acc') + T(92, 112, 'model: up to T1', 'm') + Ln(14, 126, 626, 126, 'ln') + T(320, 144, 'planner: up to T3', 'm')),
  },
  {
    id: 'agent-dcma-health', name: 'Schedule health (DCMA, VT1 to VT13)', kind: 'engine',
    summary: 'A 13-check health set with health score, Markdown report and CSV of failing items.',
    detail: `dcma.js runs the active metric set (analysis/quality/metrics.js) on one project; the default set is the Validation tab preset VT1 to VT13: missing predecessors, missing successors, leads, relationship lags, hard dependency types, high total float, negative float, long durations, zero-duration with crew, critical path density, unassigned work, critical path test (delay the earliest not-started critical activity 10 d and re-solve) and schedule density. A band or weight the planner changes reaches every consumer (Validation tab, Dashboard, agent, pack, portfolio, submittal gate). Findings keep { id, status, title, message, ids, metric, threshold, items } plus code, cat and weight. dcmaHealthScore gives the score, buildHealthReportMd the Markdown report, healthItemsCsv the failing items, floatHistogram the Dashboard float distribution, openEndInfo and buildAssuranceNarrative the supporting text. Chat: "Run DCMA checks" (preset), "health score" (Assurance scorecard). Milestones are exempt. Tests: test:agent (13 checks), scripts/test-analysis-quality.mjs.`,
    source: 'app/src/agent/dcma.js, app/src/analysis/quality/metrics.js, app/src/agent/presets.js',
    pic: (A) => meter(A, 'Health checks pass, warn or fail', [['Missing pred', 'solid'], ['Leads', 'solid'], ['Lags', 'warn'], ['Hard links', 'warn'], ['Neg float', 'off'], ['CP test', 'solid']], 'green pass, amber warn, grey fail'),
  },
  {
    id: 'agent-analysis-tools', name: 'Analysis answers with a source', kind: 'engine',
    summary: 'Seventeen analysis intents answer from the analysis screens and cite module, revision and run.',
    detail: `analysisTools.js (F39) detects an analysis question (detectAnalysisIntent over ANALYSIS_INTENTS: openends, cleanse, fragnet, uncertainty, risks, progress, diff, guards, forensic, report, monthly, riskdrivers, pdate, costcurve, crash, health, quality, trace) and answers through answerAnalysis. Every answer cites its source (module, revision, data date, run settings, parity state) and carries a chip that opens the screen it came from; it also carries a record (T-61-04) that sessions keep. A proposal from an analysis screen passes the logic guards (guardProposal, T-61-08) before it is offered and is never applied here. ANALYSIS_PRESETS gives 18 one-click questions (P80 finish, Quality score, Health score, Logic guards, Forensic diff, Monthly metrics, Trace an activity, Risk drivers and more). earlierRuns and compareEarlier compare with the earlier run of the same module. Tests: test:pl3-agent, test:pl4-agent, test:agent.`,
    source: 'app/src/agent/analysisTools.js, app/src/state/agentChat.js (agentAnalysis)',
    pic: (A) => flow3(A, 'Answer, source chip, screen', ['"P80 finish?"', 'detectAnalysisIntent'], ['Risk · Monte Carlo', 'rev + data date + run'], ['Answer + chip', 'opens the screen'], 'no source, no number'),
  },
  {
    id: 'agent-live-analysis', name: 'Live Monte Carlo, fragnet and progress', kind: 'engine',
    summary: 'The chat can run a simulation, draft a fragnet impact or preview a progress update on the open plan.',
    detail: `analysisLive.js (QSR-012, TIA-001, PRG-001), loaded on demand, answers with a Monte Carlo run (qsra), a fragnet impact (draftFragnet, fragnetAnswer) and a progress preview (parseProgress, progressAnswer, progressLive) on the OPEN project through the same modules the analysis screens use. Pure above live: it answers from the project and the request, writes nothing and asks when the request does not say enough. "Commit progress ..." with the same rows applies the update as one named step. An activity named in the text is its Activity ID (any case) or the one whose full name is in the text. Test: test:pl4-agent, test:pl3-agent.`,
    source: 'app/src/agent/analysisLive.js, app/src/analysis/risk/, app/src/analysis/forensics/',
    pic: (A) => flow3(A, 'Preview first, commit by words', ['"record progress"', 'rows in the text'], ['Preview', 'dates + percent'], ['"commit progress"', 'one named step'], 'a preview writes nothing'),
  },
  {
    id: 'agent-progress-attach', name: 'Progress return attached in chat', kind: 'io',
    summary: 'A .xlsx, .xlsm or .csv attached to the chat becomes a progress preview, not a schedule import.',
    detail: `progressAttach.js (FEAT-12) reads an attached progress return through the import-template grid reader (io/importTemplates.js), so the F58 progress-return template and a contractor's own sheet are read the same way (progressFromGrid, progressFromAttachment, cellDate). The result is the chat request a planner would have pasted; sending it previews the update through analysisLive, and "commit progress ..." applies it. Pure: nothing is committed by the attachment alone. Test: test:pl4-agent.`,
    source: 'app/src/agent/progressAttach.js, app/src/io/importTemplates.js',
    pic: (A) => flow3(A, 'Sheet to chat request', ['progress.xlsx', 'attached'], ['grid reader', 'rows -> request'], ['Progress preview', 'not committed']),
  },
  {
    id: 'agent-risk-identification', name: 'Identify risks (rules, model, documents)', kind: 'engine',
    summary: 'Proposes risk-register rows from structure, from a model, or from cited document facts.',
    detail: `identifyRisks(env) (US-RR01) proposes register rows from the schedule structure and earlier lessons; with no model it states 'Deterministic: structural rules and earlier lessons only'. With a model connected, answerRisksWithModel sends at most RISK_MODEL_MAX (5) rows; parseModelRisks and checkRiskFigures reject any row whose figures are not probability 0 to 100 and optimistic <= most likely <= pessimistic. docRisks.js (RSK-002) reads the knowledge base: a block starting 'Risk: <title>' followed by Activities, Probability, Impact (O / ML / P in working days), Owner, Mitigation and Category lines updates a named register row or creates one, each estimate keeping the citation of its line; an estimate the document does not state is flagged as a question, never guessed. Accept lands the rows through acceptRiskRows. Tests: test:pl4-agent, test:pl3-risk.`,
    source: 'app/src/agent/analysisTools.js (identifyRisks, answerRisksWithModel, checkRiskFigures), app/src/agent/docRisks.js',
    pic: (A) => tbl(A, 'Proposed risk rows with their citations', ['risk', 'O / ML / P', 'from'], [['Late steel delivery', '5 / 10 / 20', 'rule: long path'], ['Weather standby', '2 / 4 / 9', 'document line 14'], ['Permit delay', '? / ? / ?', 'ask: not stated']], 2, 'a missing estimate is a question'),
  },
  {
    id: 'agent-knowledge-base', name: 'Knowledge base answers and skills', kind: 'skill',
    summary: 'Cited facts answer; disagreeing sources become a question; a matching skill is offered, not run.',
    detail: `kbChat.js (KB-005, SKL-001) is loaded on demand, only when the user has a wiki. kbReply answers from cited facts; sources that disagree become a conflict question card and the agent never picks (settleConflict records the person's decision, only a human can, then asks the question again). A matching skill is offered, never run unasked. A key output of a reply (keyOutputs.js, AST-010: edits, views, project sources, documents) gets Open (a feature window, or a tab and sub-tab with the first activity) and Download buttons (openOutput). Tests: test:pl3-agent, test:pl4-agent.`,
    source: 'app/src/agent/kbChat.js, app/src/agent/keyOutputs.js, app/src/agent/sources.js',
    pic: (A) => flow3(A, 'Two sources disagree', ['Doc A: 14 d', 'Doc B: 21 d'], ['Question card', 'agent never picks'], ['Decision recorded', 'then answered']),
  },
  {
    id: 'agent-roster', name: '@agents: specialists and Hermes bots', kind: 'agent',
    summary: 'Type @handle to ask a named specialist; app agents answer from a bundled pack, bots get a hand-off card.',
    detail: `roster.js lists the agents a planner can @mention. Four kind 'app' specialists are answered in the app: plan-schedule-bot (planning, scheduling, optimisation, forensic delay), spider-project-bot (Spider model, exports, engine behaviour), deltek-acumen-bot (Acumen-style diagnostics and risk) and timecostcurve (time-cost curves). Their text lives in agent/knowledge/<id>.md, bundled by scripts/build-agent-knowledge.mjs into knowledge/packs.js (lazy) and knowledge/info.js (size, sections, date, shown on the Models tab). rosterChat.routeMention builds the system prompt (persona + pack + project summary) and sends it through the model path; with no model, a rule-based answer quotes the matching pack section and says so. A line 'PROPOSE: <sentence>' at the end is fed through the rule engine like a typed request and still needs Accept. Kind 'hermes' agents (the manager Zedd, five field workers, grabber-bot, 2nd-brain, suhu-pmt) are not run here: the reply is a card with the agent's memory model and a ready-to-paste hand-off prompt, and it never pretends the bot answered. An @ only counts at the start or after whitespace or an opening bracket, so e-mail addresses are never a mention. Tests: test:agent-roster, test:agent.`,
    source: 'app/src/agent/roster.js, app/src/agent/rosterChat.js, app/src/agent/mentions.js, app/src/agent/knowledge/, app/scripts/build-agent-knowledge.mjs',
    pic: (A) => flow3(A, '@handle routes to a specialist', ['"@spider-project-bot ..."', '@ pill'], ['persona + pack', '+ project summary'], ['Cited answer', 'PROPOSE line -> rules'], 'hermes bots get a hand-off card'),
  },
  {
    id: 'agent-presets', name: 'Task presets', kind: 'ui',
    summary: '14 one-click requests pointed at real entities of the open project, plus a Copy prompt.',
    detail: `presets.js PRESETS: Delay impact, Accelerate a milestone, Weather / standby, Weather risk (Monte Carlo), Productivity drop, Insert activity, Next-month lookahead, Why is it late, Critical path review, Schedule health (DCMA), Fix open ends, Level and optimize, Schedule summary and Compare critical path. fillPreset points {wbs} at the first WBS phase that has working activities (or the first activity id), {act} at the longest activity and {actName} at its name, and returns the references. A preset starts its own chat session. buildPrompt assembles the Copy prompt text from PROJECT, REFERENCES, EARLIER ON THIS SCOPE and REQUEST blocks, so it can be pasted into any outside model. The Agent tab History splits into Chats and Tasks. Test: test:agent-sessions (every preset must parse on the construction project).`,
    source: 'app/src/agent/presets.js, app/src/state/agentChat.js (agentExamples)',
    pic: (A) => flow3(A, 'Preset names real entities', ['Delay impact', '{wbs} placeholder'], ['fillPreset', 'first phase with work'], ['"Delay Piping by 10 days"', 'new chat'], 'every preset must parse'),
  },
  {
    id: 'agent-sessions', name: 'Chat sessions, tags, fork and search', kind: 'screen',
    summary: 'Chats are kept locally per browser, grouped by day, searchable, taggable and forkable.',
    detail: `sessions.js stores the sessions as one JSON array under one local key (at most 200, newest first): { id, title, project, version, preset, created, updated, turns, tags?, forkOf? }. App saves agent.msgs into the open session on every update; the title is the preset label plus the first 60 characters of the first user turn. Operations: create, save, setTags (AST-012: one comma-separated field, lower case, no duplicates, 24 characters each, at most 8), fork(id, until) which copies the turns up to a point and marks forkOf, and remove. bucketSessions groups by Today, Yesterday, Last 7 days, Older and filters by title, any turn text or a tag; providerOf marks a session as llm or rules; agoLabel prints the age; analysisAnswers lists the analysis records a session holds. Test: test:agent-sessions.`,
    source: 'app/src/agent/sessions.js, app/src/views/AgentTab.jsx (History)',
    pic: (A) => tbl(A, 'History grouped by day', ['group', 'chat', 'tags'], [['Today', 'Delay Piping 10 d', 'whatif'], ['Today', 'Delay Piping 10 d (fork)', 'whatif'], ['Yesterday', 'Run DCMA checks', 'health']], 1),
  },
  {
    id: 'agent-brain', name: 'Knowledge network and lessons', kind: 'screen',
    summary: 'A graph of projects, versions, WBS, activities, resources and lessons; accepted proposals become lessons.',
    detail: `brain.js builds the network as pure data and never calls the engine. Node ids: p:<code> project, v:<code>/<version>, w:<code>/<wbs>, a:<code>/<actId>, r:<resource name> (shared across projects), n:<scope name> (shared) and l:<lessonId>. Edges follow structure: project to version to WBS to activity, activity to resource, and predecessor to successor. A scope name links the same name across projects. createLessons records an accepted proposal as a lesson keyed by chip nodes (chipNodeIds); scopeLessons surfaces them as 'Earlier on this scope' references in the next request and in the model grounding; lessonLine prints one. localGraph(brain, focus, hops) cuts the star around a node; BrainView.jsx draws it as a local star (focus in the centre, up to 40 neighbours on a ring) in the Agent tab Network view. Grants limit which other projects enter. Tests: test:agent, test:agent-sessions (knowledge network and lessons).`,
    source: 'app/src/agent/brain.js, app/src/views/BrainView.jsx',
    pic: (A) => S(160, 'Local star of the knowledge network',
      R(268, 62, 104, 36, 'hot', 18, pulse(A)) + T(320, 85, 'WBS Piping', 'b')
      + [[110, 30, 'Activity A120'], [110, 130, 'Resource LAB'], [530, 30, 'Lesson L7'], [530, 130, 'Project P1'], [320, 14, 'Scope: piping']].map(([x, y, n]) => Ln(320, 80, x, y, 'ln') + R(x - 62, y - 12, 124, 24, 'box', 12) + T(x, y + 4, n, 'm')).join('')),
  },
  {
    id: 'agent-sources', name: 'Number sources and invented-number warning', kind: 'engine',
    summary: 'Each number of a reply links to the schedule value it came from; unmatched ones raise a warning chip.',
    detail: `sources.js (AGT-010, NFR-011, AST-013, NFR-012) runs after a reply is pushed. sourceReply reads the reply as written and matches every number to a value of the open schedule: the activity named on the same line (duration, dates, float, crew, lag, the proposed value), a health metric, a resource, the scope asked, the project totals, the proposal the reply carries, the planner's own request or a count of the activities it lists. Dates and money are matched as printed with the app's own formatters. A reply with an analysis record or knowledge-base sources is cited as a whole. annotate patches the message: a model reply with a number or an activity ID that is in neither the schedule nor the request gets a visible warning chip, so the model cannot state data the engine does not hold unseen. Deliberate limit (ponytail comment): matched by value after the fact, so a number equal to several values lists them all. Tests: test:pl3-agent, test:agent.`,
    source: 'app/src/agent/sources.js, app/src/state/agent.js',
    pic: (A) => tbl(A, 'Each number is matched or flagged', ['reply text', 'matched value', 'status'], [['finishes day 217', 'CPM finish', 'linked'], ['float 6 d', 'A140 total float', 'linked'], ['cost 4.1 M', 'no value found', 'warning']], 2),
  },
  {
    id: 'agent-generative-gate', name: 'What-if wording gate', kind: 'engine',
    summary: 'One regular expression decides whether a sentence goes to the generative path.',
    detail: `workspace/logic/generativeGate.js exports WANTS_GENERATIVE, the one wording gate (GEN-013 / GEN-014) for: 'what if ...' (and the Indonesian bagaimana jika), another vessel, in parallel, swap, sequence, method, weather percent, strategies, order-only strategies, save top N. Both state/agentChat.js (to decide whether to lazy-load chatWire.js) and chatWire.js import this constant so a new phrasing is one edit and the two cannot drift. WANTS_MC_WHATIF (T-04-08) marks a delay or downtime percentage with a risk cue (risk, uncertain, probability, P50 / P80 / P90, Monte Carlo) as a Monte Carlo question rather than a flat stretch, while a plain '30% monsoon downtime' keeps the deterministic weather path. Compare sentences ('A vs B; C') also go to chatWire. Test: test:generative.`,
    source: 'app/src/workspace/logic/generativeGate.js, app/src/workspace/logic/chatWire.js, app/src/state/agentChat.js',
    pic: (A) => flow3(A, 'Sentence routed by the gate', ['"what if 2 rigs"', 'chat message'], ['WANTS_GENERATIVE', 'chatWire loaded'], ['Scenario + table', 'Accept not needed'], 'plain edits stay on the rule parser'),
  },
  {
    id: 'agent-gen-resource', name: 'What-if: another vessel or crew', kind: 'engine',
    summary: 'Add a resource row or change the capacity of an existing one, on a scenario copy.',
    detail: `workspace/logic/generative.js applyIntent covers add_resource { name, cap?, like?, assignTo? } (a new row that copies rate, colour and calendar from the like-resource, capacity too when none given; assignTo moves the demand of those activities from the like-resource) and scale_resource { res, cap } (two crews in parallel = cap 2). It never edits the open schedule: it returns a NEW project that the chat turns into a scenario, with a change set, notes, caveats and a summary. Nothing is guessed: a missing id, resource or amount answers { ok: false, clarify } and no project. The tri-constraint model (precedence, resources, space) is the frame (Custovic, Sriram and Hall 2021). Test: test:generative (offshore T and I sample with SIMOPS exclusion).`,
    source: 'app/src/workspace/logic/generative.js (applyIntent), app/src/agent/intents.js, app/scripts/test-generative.mjs',
    pic: (A) => gantt(A, 'A second rig runs the second job in parallel', [['Rig 1: pile A', 130, 130, 180, false], ['Rig 1: pile B', 310, 130, 180, true], ['Rig 2: pile B', 130, 130, 180, false]], 'cap 1 -> 2: finish moves earlier'),
  },
  {
    id: 'agent-gen-sequence', name: 'What-if: resequence and swap', kind: 'engine',
    summary: 'Chain activities in a given order, or run B before A; hard logic always wins.',
    detail: `resequence { ids, groups?, mode } chains the ids with soft finish-to-start links in the given order (per shared resource for WBS groups) or, in priority mode, adds no link and uses the AIRL priority list. swap_order { a, b } runs b before a: it reverses a direct hard FS link, else adds a soft FS link. When hard logic forbids the order the result is the nearest feasible order with a caveat, and a swap that logic forbids changes nothing and says why. Soft links are written with run id gen. No cycle can be created and the CPM must solve. Test: test:generative.`,
    source: 'app/src/workspace/logic/generative.js (resequence, swap_order), app/src/workspace/logic/optSoft.js',
    pic: (A) => gantt(A, 'Swap: jackets before topsides', [['Topsides', 300, 130, 170, true], ['Jackets', 130, 300, 170, true]], 'hard logic that forbids it is explained'),
  },
  {
    id: 'agent-gen-parallelise', name: 'What-if: run in parallel', kind: 'engine',
    summary: 'Drop soft links among activities and turn a direct hard FS into SS+0; reports the resource peak.',
    detail: `parallelise { ids } drops the soft links among the ids, turns a direct hard finish-to-start link between them into a start-to-start link with zero lag, and reports the resulting resource peak (resourcePeaks) so the planner sees whether the capacity allows it. The result is a scenario, not an edit of the open plan. Where resources do not allow overlap the levelled plan still serialises them; the peak and a caveat say so. Test: test:generative.`,
    source: 'app/src/workspace/logic/generative.js (parallelise, resourcePeaks)',
    pic: (A) => gantt(A, 'FS becomes SS+0', [['Weld', 130, 130, 200, false], ['Coat', 330, 140, 200, true]], 'peak 2 reported against capacity'),
  },
  {
    id: 'agent-gen-method', name: 'What-if: change method', kind: 'engine',
    summary: 'Apply a method of the library or a mode multiplier to a scope (activity, WBS, code, resource, filter).',
    detail: `change_method { ids, mode, factor?, scope? } (FEAT-15) applies a method from the library (ext.OPT.methods, methods.js) on the scope the sentence named: activity, WBS (a 'WBS 1.2' reference is read via wbsCodes), code, resource, field or a saved filter; else the ids. A more specific assignment already on the schedule wins and is listed. Otherwise a mode of project.ext.OPT.cfg.modes (duration, requirement or cost multipliers) or explicit { dur, req } multipliers is used. Test: test:generative.`,
    source: 'app/src/workspace/logic/generative.js (change_method), app/src/workspace/logic/methods.js',
    pic: (A) => tbl(A, 'Method changes duration and requirement', ['activity', 'method', 'dur / req'], [['Install jacket', 'crane lift', '10 -> 7 / 2 -> 3'], ['Grout', 'unchanged', '4 / 1']], 0),
  },
  {
    id: 'agent-gen-weather', name: 'What-if: weather downtime', kind: 'engine',
    summary: 'Stretch the durations on a vessel or calendar by a downtime percentage.',
    detail: `weather_downtime { pct, res? | cal? } multiplies the durations of the activities on that vessel or calendar by 1 / (1 - pct), rounded up. With the Weather screen's hindcast rows (opts.weather, FEAT-03) it uses duration over the workable share of the start month instead. The Weather preset asks "What if there's weather downtime during {wbs}". When the same sentence carries a risk cue (WANTS_MC_WHATIF) it is a Monte Carlo what-if instead (next entry). Tests: test:generative.`,
    source: 'app/src/workspace/logic/generative.js (weather_downtime), app/src/agent/presets.js',
    pic: (A) => gantt(A, '30% downtime stretches vessel work', [['Vessel work', 130, 130, 200, false], ['Vessel work (30%)', 130, 130, 286, true]], 'ceil(200 / 0.7) = 286'),
  },
  {
    id: 'agent-gen-mc', name: 'What-if with uncertainty: Monte Carlo', kind: 'engine',
    summary: 'A percentage with a risk cue runs a simulation on a copy and reports P50 / P80 / P90.',
    detail: `The mc_what_if kind (T-04-08) is duration uncertainty of pct percent: minimum 0, most likely pct, maximum 2 x pct of the affected durations, shape tri, pert or uniform, scope overall, a WBS or activity label, or a resource. It is answered by a Monte Carlo run on a COPY (P50, P80, P90 finish against the deterministic finish) and never an edit, so there is no Accept. The preset 'Weather risk (Monte Carlo)' uses it. The Monte Carlo kernel is a typed-array CPM spread over Web Workers in 250-iteration seeded blocks, so the result does not depend on the worker count. Tests: test:generative, test:pl4-agent.`,
    source: 'app/src/agent/intents.js (mc_what_if), app/src/workspace/logic/generativeGate.js (WANTS_MC_WHATIF), app/src/analysis/risk/',
    pic: (A) => S(130, 'P50 P80 P90 finish markers',
      R(30, 60, 580, 22, 'box', 11) + R(30, 60, 200, 22, 'solid', 11, an(A, 'width', '40;200;200;40', '0;.5;.9;1', '5s'))
      + Ln(330, 44, 330, 96, 'acc') + T(330, 36, 'P50', 'm') + Ln(430, 44, 430, 96, 'acc') + T(430, 36, 'P80', 'm') + Ln(520, 44, 520, 96, 'acc') + T(520, 36, 'P90', 'm') + T(320, 118, 'finish distribution of the copy, no edit', 'm')),
  },
  {
    id: 'agent-gen-compare', name: 'Compare what-ifs side by side', kind: 'engine',
    summary: '"Compare: A vs B; C" makes one scenario per sentence and a comparison table.',
    detail: `chatScenarios (chatWire.js) turns 'Compare: A vs B; C' or a 'what if X' into one scenario per what-if (creator agent, parent the schedule on screen, the note being the sentence) and a table of finish, delta, cost and resource peak (whatIfRows, whatIfTable, scenarioOps.compareRows; the CPM finish and any SIMOPS clashes are added). Plain edits and generative what-ifs both land here. A name that does not resolve is a question, never a guess. A model's generative JSON answer (generativeFromModel) is validated by applyIntent first (known ids, no cycle, CPM solves) and lands as a scenario, never as a direct edit. Tests: test:generative, test:pl2-wire.`,
    source: 'app/src/workspace/logic/chatWire.js, app/src/workspace/logic/scenarioOps.js, app/src/workspace/logic/generative.js (whatIfTable)',
    pic: (A) => tbl(A, 'One scenario per sentence', ['scenario', 'finish', 'peak'], [['Base', 'day 217', '3'], ['Second rig', 'day 198', '4'], ['In parallel', 'day 205', '5']], 1),
  },
  {
    id: 'agent-gen-strategies', name: 'Generate strategies (Pareto front)', kind: 'engine',
    summary: '"Generate 5 strategies" enumerates levers and returns the finish-versus-cost front.',
    detail: `workspace/logic/generate.js generateStrategies (GEN-015, ALICE part, bounded) enumerates strategy combinations from the levers of the schedule (scale a resource, switch an activity mode, change a method, permute the order of an exclusion group or of WBS groups), evaluates each with AIRL levelling and keeps the non-dominated set of finish against cost, at most maxStrategies, sorted by the objective (finish, cost or balanced). It is deterministic for a seed, honours the time budget, the exclusion groups (SIMOPS, resolved with soft FS links) and time windows (strategies that miss a due date are dropped), and runs off the page from 2,000 activities. Order-only mode keeps durations, capacities and methods byte-identical to the parent. 'Save the top 3' turns strategies into scenarios (chatSaveTop). Tests: test:generative, test:generative-order.`,
    source: 'app/src/workspace/logic/generate.js, app/src/workspace/logic/generateAsync.js, app/src/workspace/logic/chatWire.js (chatGenerate)',
    pic: (A) => S(150, 'Pareto front of finish against cost',
      Ln(40, 120, 600, 120) + Ln(40, 120, 40, 14)
      + [[120, 40], [200, 66], [300, 88], [430, 100]].map(([x, y]) => `<circle class="solid" cx="${x}" cy="${y}" r="6">${pulse(A)}</circle>`).join('')
      + `<circle class="off" cx="250" cy="50" r="6"/><circle class="off" cx="380" cy="70" r="6"/>`
      + T(320, 144, 'cost', 'm') + T(66, 26, 'finish', 'm') + T(500, 60, 'kept: not dominated', 'm')),
  },
  {
    id: 'agent-spider-answers', name: 'Answers on a Spider project', kind: 'engine',
    summary: 'On a Spider project the agent reads the same numbers the Gantt shows, with units and times.',
    detail: `spiderAnswers.js: when a project runs on the Spider minute engine, the agent answers from the same Spider CPM or RSC plan rows the Gantt shows (spiderAnalysis rows and runSpiderLevel rows through spiderCols.spiderCell and the header moment format), with no second calculation. answerSpiderQuery handles when, critical, duration, zerofloat, float_of, drag and rc_duration; floats are stated in the Gantt unit with the other in brackets (for example 8 h (1 d)); dates carry the time of day; durations are in working days; drag names its calendar (DRAG_CAL_LABEL: the activity's own, the project's or 24 h) and is computed only when the question is about drag. spiderFacts grounds a model on the same catalog line and spiderImpact states before / after of a proposal and Accept on the Spider plan. A stale Spider view says so. Any other profile or an AIRL plan on screen keeps the day-grid answers byte for byte; crash_advice and Level from chat stay day-grid. Tests: test:agent-spider (golden hashes prove other projects are unchanged), test:spider-app.`,
    source: 'app/src/agent/spiderAnswers.js, app/src/state/spider.js (agentSpider), app/scripts/test-agent-spider.mjs',
    pic: (A) => tbl(A, 'Same cells as the Gantt', ['question', 'Spider answer', 'unit'], [['when does A120 start', '12 Aug 08:00', 'minute CPM'], ['total float A120', '8 h (1 d)', 'h with d'], ['critical?', 'yes, RC float 0', 'RSC']], 1, 'no second calculation'),
  },
  {
    id: 'agent-evalset', name: 'Accuracy benchmark (evalset)', kind: 'engine',
    summary: '37 core cases held at 100 percent for the rules; 116 broad cases scored separately.',
    detail: `evalset.js EVAL_CASES is 37 planner requests on the built-in construction demo (Riverside Depot), each with the expected operation, value and exact activities. scoreCase, rulesAnswer and runEval score the rule parser alone, the connected model alone and the full chat pipeline; test:agent requires the rule parser to pass every case and the Models tab runs the same cases through the connected model. evalset.broad.js adds 116 cases in seven families (offshore, indonesian, abbrev, relative, scope, negative, generative); it may sit below 100 percent and is the target of the autoresearch loop (autoresearch/prepare.mjs, best score bundled at build). Negative cases expect a question, so an edit there is a failure. intents.js is the shared contract of names and shapes (EDIT_KINDS, CLARIFY_KIND, GENERATIVE_KINDS, GENERATIVE_FIELDS) so the eval cannot drift from the agent. Tests: test:agent, test:generative.`,
    source: 'app/src/agent/evalset.js, app/src/agent/evalset.broad.js, app/src/agent/intents.js, app/autoresearch/',
    pic: (A) => S(130, 'Core set at 100 percent, broad set below',
      R(30, 28, 580, 22, 'box', 11) + R(30, 28, 580, 22, 'solid', 11, an(A, 'width', '200;580;580;200', '0;.5;.9;1', '5s')) + T(320, 22, 'core: 37 of 37', 'm')
      + R(30, 76, 580, 22, 'box', 11) + R(30, 76, 470, 22, 'hot', 11) + T(320, 70, 'broad: 116 cases, scored apart', 'm') + T(320, 122, 'rules only, no model needed', 'm')),
  },
  {
    id: 'agent-schedule-api', name: 'Typed schedule API', kind: 'engine',
    summary: 'The chat reaches the engine only through one object; a change is a change set that propose hands over.',
    detail: `scheduleApi.js (AGT-001): the turn code (state/agent.js, state/agentChat.js, analysisTools, sources, scheduleBuilder, the proposal impact, chatWire, editStream) reaches the engine and the open plan only through this object. It reads and solves freely, a change is a change set that propose hands to the planner (validateChangeSet checks it), and commit is the one place that writes the plan. No module of agent/ imports the engine (test:pl5-worker 'AGT-001'). host is the App, or { E, project? } where no plan is open (the Reports screen, the schedule builder), where levelling is plain AIRL. The skills sandbox has the same contract in a worker (skillWorkerCore SCHEDULE_API). Test: test:pl5-worker.`,
    source: 'app/src/agent/scheduleApi.js, app/scripts/test-pl5-worker.mjs',
    pic: (A) => flow3(A, 'read and solve freely, write once', ['Agent turn', 'read / solve'], ['propose', 'change set validated'], ['commit', 'the only writer'], 'no agent module imports the engine'),
  },
  {
    id: 'agent-schedule-builder', name: 'AI schedule builder', kind: 'screen',
    summary: 'Describe a project, answer up to six scope questions, get a checked schedule to open.',
    detail: `scheduleBuilder.js (T-61-12..15) runs the question flow in views/ScheduleBuilder.jsx: describe the project, answer scope questions (type, location, start, calendar, milestones, exclusions; each skippable), pick a detail level (activities, resources, materials, cost), see a summary, then Generate. The spec comes from the configured model (builderPrompt, parseReply) or from sample data (mockSpec) and is turned into an engine project and checked with the engine (checkSpec, problemText) before anything can be opened (openBuilt). The builder's own language is detected (detectLang, English or Indonesian) and its questions are shown in that language. Pure JS with no React or fetch, so node tests share it. Tests: test:pl4-agent, test:pl3-agent.`,
    source: 'app/src/agent/scheduleBuilder.js, app/src/views/ScheduleBuilder.jsx',
    pic: (A) => flow3(A, 'Describe, ask, generate, check', ['Describe + 6 questions', 'skippable'], ['Model or sample', 'spec JSON'], ['Engine check', 'then Open'], 'nothing opens before the check passes'),
  },
  {
    id: 'agent-language', name: 'Indonesian and wording templates', kind: 'engine',
    summary: 'The parser reads English and Indonesian requests; replies use deterministic wording templates.',
    detail: `The rule parsers carry Indonesian cues (for example 'bagaimana jika', 'look-ahead 3 minggu', 'tambah', 'sewa', 'mobilisasi') next to the English ones, and the broad eval set has an indonesian family. wording.js holds the PlanLab-aligned chat wording as deterministic templates (greetingText, editsProposedLine, editsAcceptedLine, estimatedImpactLine, diagnoseDrivingWording, compress and bulk lines, addMultiPrereqWording, addMultiZoneWording). UI strings go through tr() (i18n) and the roster texts exist in en and id. No model is needed for any of this. Tests: test:agent, test:generative (EN + ID parser).`,
    source: 'app/src/agent/wording.js, app/src/agent/evalset.broad.js, app/src/i18n/',
    pic: null,
  },
  {
    id: 'agent-live-train', name: 'Live-train versions and learned patterns', kind: 'life',
    summary: 'agent.js and its helpers are versioned when a learned pack is applied, with rollback.',
    detail: `liveTrain.js versions the deterministic pipeline: when a learned pack is applied it snapshots agent.js and the tracked supporting files (DEFAULT_TRACKED: agent.js, dcma.js, liveTrain.js, trainMeta.js, wording.js, projectSummary.js, the samples and the training notes) into agent/versions/vN.NNNN, keeps a manifest and log, and offers rollback (nextVersionId, snapshotFiles, listVersions, readLog, rollback, proposeAndMaybeApply). Auto-apply defaults to ON (localStorage and manifest). Schedule edits still go through propose and Accept; this versions the code only. The learned material is under agent/training: CAPABILITIES.md (a PlanLab video catalogue with status have, next, later, out), LEARNED_v1.000x.md notes and training/patterns (BULK_EDIT, DIAGNOSE, REPORTING, STRUCTURAL_BULK, TIA, WORDING, ASSURANCE, SCHEDULING_AGENTS_REF). trainMeta.js is the browser-safe part (no node:fs) with LIVE_TRAIN_VERSION. Nine versions exist in the repo. Test: test:agent.`,
    source: 'app/src/agent/liveTrain.js, app/src/agent/trainMeta.js, app/src/agent/versions/manifest.json, app/src/agent/training/',
    pic: (A) => gantt(A, 'Versions snapshot, rollback goes back', [['v1.0007', 130, 130, 150, false], ['v1.0008', 280, 280, 150, false], ['v1.0009', 430, 430, 150, true]], 'rollback restores a snapshot'),
  },
];
