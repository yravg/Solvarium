// PlanLab-style query interpretation templates. Each template is a named
// classification the agent reports in its processing log as
//   Interpreted query as "<template-id>"
// Classification is pattern-based and deterministic; execution stays with
// agent.js (matchQuery / resolveEditIntent / parseStructural). The catalog is
// the one from the Python "Scheduling Agents" backend (templates.py) plus the
// AIRL-only commands (leveling, optimizer, DCMA, housekeeping, summaries).
// The planner-job pack (templatePack.js, ten categories, title + prompt + route) is appended to the same list below.

import { PACK_CATEGORIES, PACK_TEMPLATES, fillTemplate } from './templatePack.ts';

export const CATEGORY_LABELS: Record<string, string> = {
  edit: 'Edit schedule',
  what_if: 'What-if',
  structural: 'Add / remove activities',
  search: 'Search & scope',
  query: 'Ask the schedule',
  analysis: 'Analysis & health',
  command: 'Engine commands',
  help: 'Help',
  ...PACK_CATEGORIES,
};

const CATALOG_TEMPLATES = [
  {
    id: "lag-after-every", category: "edit", priority: 100,
    description: "Add lag days on outgoing relationships after every matching activity.",
    mapsTo: "propose_edits:add_lag_after",
    scopeRules: "code∩WBS when both present; 'every/each/all' expands to all matches (never first-only).",
    intentKind: "add_lag_after",
    examples: ["Add 7 days lag after every concrete repair on #S1-2", "insert 7 days lag after all #Concrete repair under #S1-2", "put 1 week lag after each Concrete repair in S1-2"],
    cues: [/\blag\b.+\b(after)\b.+\b(every|each|all)\b/i, /\b(every|each|all)\b.+\blag\b.+\bafter\b/i, /\b(add|put|insert|set)\b.+\blag\b.+\bafter\b.+\b(every|each|all)\b/i, /\bafter\s+(every|each|all)\b.+\blag\b/i],
  },
  {
    id: "lag-before-every", category: "edit", priority: 100,
    description: "Add lag days on incoming relationships before every matching activity.",
    mapsTo: "propose_edits:add_lag_before",
    scopeRules: "code∩WBS; expand every match; one edit per incoming edge.",
    intentKind: "add_lag_before",
    examples: ["Add 3 days lag before every #Deck works in #S1-2", "lag of 2 days before each Deck works under S1-2"],
    cues: [/\blag\b.+\b(before)\b.+\b(every|each|all)\b/i, /\b(add|put|insert|set)\b.+\blag\b.+\bbefore\b.+\b(every|each|all)\b/i],
  },
  {
    id: "lag-after-activity", category: "edit", priority: 40,
    description: "Add lag after a single named activity (not bulk every).",
    mapsTo: "propose_edits:add_lag_after",
    scopeRules: "Prefer activity or code∩WBS; if singular without every, still expand same-name siblings under scope.",
    intentKind: "add_lag_after",
    examples: ["Add 5 days lag after #Erect scaffolding in #S1-2"],
    cues: [/\blag\b.+\bafter\b/i, /\b(add|put|insert)\b.+\blag\b.+\bafter\b/i, /\bafter\b.+\blag\b/i],
  },
  {
    id: "lag-before-activity", category: "edit", priority: 40,
    description: "Add lag before a single named activity.",
    mapsTo: "propose_edits:add_lag_before",
    scopeRules: "Activity or code∩WBS; one edit per incoming edge.",
    intentKind: "add_lag_before",
    examples: ["Add 2 days lag before #Remove scaffolding in #S1-2"],
    cues: [/\blag\b.+\bbefore\b/i, /\b(add|put|insert)\b.+\blag\b.+\bbefore\b/i],
  },
  {
    id: "increase-lag-after", category: "edit", priority: 90,
    description: "Increase existing lag after matching activities.",
    mapsTo: "propose_edits:add_lag_after",
    scopeRules: "Same as lag-after-every; value is delta days.",
    intentKind: "add_lag_after",
    examples: ["Increase lag after every Concrete repair by 3 days"],
    cues: [/\bincrease\b.+\blag\b.+\bafter\b/i],
  },
  {
    id: "increase-lag-before", category: "edit", priority: 90,
    description: "Increase existing lag before matching activities.",
    mapsTo: "propose_edits:add_lag_before",
    scopeRules: "Same as lag-before-every; value is delta days.",
    intentKind: "add_lag_before",
    examples: ["Increase lag before Deck works by 2 days"],
    cues: [/\bincrease\b.+\blag\b.+\bbefore\b/i],
  },
  {
    id: "set-lag-after", category: "edit", priority: 85,
    description: "Set lag after activities to an absolute day count (implemented as add when baseline is 0).",
    mapsTo: "propose_edits:add_lag_after",
    scopeRules: "code∩WBS; every expands all matches.",
    intentKind: "add_lag_after",
    examples: ["Set 7 days lag after every Concrete repair on #S1-2"],
    cues: [/\bset\b.+\blag\b.+\bafter\b/i],
  },
  {
    id: "set-lag-before", category: "edit", priority: 85,
    description: "Set lag before activities to an absolute day count.",
    mapsTo: "propose_edits:add_lag_before",
    scopeRules: "code∩WBS when both present.",
    intentKind: "add_lag_before",
    examples: ["Set 3 days lag before Deck works"],
    cues: [/\bset\b.+\blag\b.+\bbefore\b/i],
  },
  {
    id: "duration-percent-increase", category: "edit", priority: 95,
    description: "Increase duration by a percentage (multiply by 1+pct/100).",
    mapsTo: "propose_edits:multiply_duration",
    scopeRules: "code∩WBS; 'all/every' expands full match set.",
    intentKind: "multiply_duration",
    examples: ["Add 50% to the duration of all #Concrete repair in #S1-2", "Increase duration of Remove scaffolding by 20%"],
    cues: [/(?:add|increase)\s+\d+(?:\.\d+)?\s*%\s*.*duration/i, /duration.+\+\s*\d+\s*%/i],
  },
  {
    id: "duration-percent-reduce", category: "edit", priority: 96,
    description: "Reduce duration by a percentage (multiply by 1-pct/100).",
    mapsTo: "propose_edits:multiply_duration",
    scopeRules: "code∩WBS; apply to every match under scope.",
    intentKind: "multiply_duration",
    examples: ["reduce the duration of remove scaffolding by 30%", "Decrease duration of #Deck works in #S1-2 by 25%", "Shorten Concrete repair by 10%"],
    cues: [/(?:reduce|decrease|shorten|cut)\s+(?:the\s+)?duration.+\d+(?:\.\d+)?\s*%/i, /duration.+(?:reduce|decrease|shorten).+\d+(?:\.\d+)?\s*%/i, /(?:reduce|decrease|shorten).+\bby\s+\d+(?:\.\d+)?\s*%/i],
  },
  {
    id: "duration-add-days", category: "edit", priority: 90,
    description: "Add N days to activity duration.",
    mapsTo: "propose_edits:add_duration_days",
    scopeRules: "code∩WBS or activity scope.",
    intentKind: "add_duration_days",
    examples: ["add 2 days to the duration of #Erect scaffolding in #S1-2"],
    cues: [/(?:add|increase)\s+\d+(?:\.\d+)?\s*days?\s+(?:to\s+)?(?:the\s+)?duration/i],
  },
  {
    id: "duration-subtract-days", category: "edit", priority: 92,
    description: "Subtract N days from activity duration.",
    mapsTo: "propose_edits:add_duration_days",
    scopeRules: "Value stored as negative days on add_duration_days.",
    intentKind: "add_duration_days",
    examples: ["subtract 1 day from the duration of Deck works", "reduce duration by 2 days"],
    cues: [/(?:subtract|remove|cut)\s+\d+(?:\.\d+)?\s*days?\s+(?:from\s+)?(?:the\s+)?duration/i, /(?:reduce|decrease|shorten)\s+(?:the\s+)?duration\s+by\s+\d+(?:\.\d+)?\s*days?/i],
  },
  {
    id: "set-duration", category: "edit", priority: 90,
    description: "Set absolute duration in days.",
    mapsTo: "propose_edits:set_duration",
    scopeRules: "code∩WBS or named activity.",
    intentKind: "set_duration",
    examples: ["set the duration to 10 days for #Deck works in #S1-2"],
    cues: [/\bset\b\s+(?:the\s+)?duration\s+(?:to\s+|of\s+)?\d+/i],
  },
  {
    id: "multiply-duration", category: "edit", priority: 88,
    description: "Scale duration by a factor (e.g. ×1.5 or double).",
    mapsTo: "propose_edits:multiply_duration",
    scopeRules: "code∩WBS; expand all matches.",
    intentKind: "multiply_duration",
    examples: ["multiply the duration by 1.5 for Concrete repair", "double the duration of Deck works"],
    cues: [/(?:multiply|scale)\s+(?:the\s+)?duration/i, /\bdouble\b.+\bduration\b/i, /\bhalve\b.+\bduration\b/i],
  },
  {
    id: "halve-duration", category: "edit", priority: 93,
    description: "Halve activity duration (×0.5).",
    mapsTo: "propose_edits:multiply_duration",
    scopeRules: "Named activity or code∩WBS.",
    intentKind: "multiply_duration",
    examples: ["halve the duration of Remove scaffolding"],
    cues: [/\bhalve\b.+\bduration\b/i, /\bhalf\b.+\bduration\b/i],
  },
  {
    id: "double-duration", category: "edit", priority: 93,
    description: "Double activity duration (×2).",
    mapsTo: "propose_edits:multiply_duration",
    scopeRules: "Named activity or code∩WBS.",
    intentKind: "multiply_duration",
    examples: ["double the duration of Erect scaffolding"],
    cues: [/\bdouble\b.+\bduration\b/i],
  },
  {
    id: "compress-duration", category: "edit", priority: 80,
    description: "Compress / crash duration by a percent or days.",
    mapsTo: "propose_edits:multiply_duration|add_duration_days",
    scopeRules: "Prefer percent→multiply; days→negative add_duration_days.",
    intentKind: "multiply_duration",
    examples: ["compress duration of Concrete repair by 15%", "crash Deck works by 2 days"],
    cues: [/\b(compress|crash)\b.+\b(duration|activity|works)\b/i],
  },
  {
    id: "delay-activity", category: "edit", priority: 90,
    description: "Delay start of matching activities by N days/weeks via start constraint.",
    mapsTo: "propose_edits:delay_start_constraint",
    scopeRules: "code∩WBS; never collapse to first activity when plural/code scope.",
    intentKind: "delay_start",
    examples: ["Delay #Concrete repair in #S1-2 by 14 days", "Delay Concrete repair S1-2 by 2 weeks"],
    cues: [/\bdelay\b.+\bby\s+\d+/i, /\bdelay\b.+\b\d+(?:\.\d+)?\s*(?:day|days|week|weeks)\b/i, /\b(push|slip|hold)\b.+\bby\s+\d+/i],
  },
  {
    id: "delay-start", category: "edit", priority: 70,
    description: "Push start constraint later for scoped activities.",
    mapsTo: "propose_edits:delay_start_constraint",
    scopeRules: "code∩WBS intersection.",
    intentKind: "delay_start",
    examples: ["Push start of #S1-2 Concrete repair by 5 days"],
    cues: [/\bpush\b.+\bstart\b/i, /\bdelay\b.+\bstart\b/i],
  },
  {
    id: "delay-by-weeks", category: "edit", priority: 92,
    description: "Delay by whole weeks (converted to days ×7).",
    mapsTo: "propose_edits:delay_start_constraint",
    scopeRules: "Weeks→days; code∩WBS.",
    intentKind: "delay_start",
    examples: ["Delay #Concrete repair by 2 weeks"],
    cues: [/\bdelay\b.+\b\d+\s*weeks?\b/i],
  },
  {
    id: "weather-downtime", category: "what_if", priority: 97,
    description: "Model weather downtime as a delay/lag during a scoped window or activity set.",
    mapsTo: "propose_edits:delay_start_constraint|add_lag_after",
    scopeRules: "If 'during X' → delay_start on X; if 'after X' → lag-after; expand every match under WBS.",
    intentKind: "delay_start",
    examples: ["what if there's weather downtime during Concrete repair on #S1-2", "add 5 days weather downtime after Erect scaffolding", "weather delay of 3 days on Deck works"],
    cues: [/\bweather\b.+\b(downtime|delay|hold|stoppage)\b/i, /\b(downtime|weather delay)\b/i],
  },
  {
    id: "weather-risk-mc", category: "what_if", priority: 98,
    description: "Weather / downtime risk as a duration uncertainty: a Monte Carlo on a copy gives the P50 / P80 / P90 finish against the deterministic finish (nothing is edited).",
    mapsTo: "mc_what_if",
    scopeRules: "Overall schedule unless a WBS, activity or resource is named; the percentage is the most likely extra time (triangular 0 .. 2 x pct).",
    intentKind: "mc_what_if",
    examples: ["What if there is weather risk with about 10% downtime on the overall schedule, give P50/P80/P90", "what if weather downtime can be around 15% on #Piling, what is the P80", "bagaimana jika ada risiko cuaca sekitar 10% untuk seluruh jadwal"],
    cues: [/\b(weather|downtime|monsoon|cuaca)\b.+\d+\s*%.+\b(risk|uncertain|probabilit|p(50|80|90)|monte)/i, /\b(risk|risiko|uncertain|probabilit|monte\s*carlo|p(50|80|90))\b.+\b(weather|downtime|monsoon|cuaca)\b.+\d+\s*%/i, /\b(weather|downtime|cuaca)\b.+\b(can\s+be|around|about|sekitar)\b.+\d+\s*%/i],
  },
  {
    id: "what-if-delay", category: "what_if", priority: 94,
    description: "What-if scenario: delay a scope and report proposed edits.",
    mapsTo: "propose_edits:delay_start_constraint",
    scopeRules: "Same as delay-activity; reply frames as scenario proposal.",
    intentKind: "delay_start",
    examples: ["what if we delay Remove scaffolding by 7 days"],
    cues: [/\bwhat\s+if\b.+\bdelay\b/i],
  },
  {
    id: "what-if-duration-change", category: "what_if", priority: 94,
    description: "What-if scenario changing durations.",
    mapsTo: "propose_edits:multiply_duration",
    scopeRules: "Parse embedded duration intent; expand matches.",
    intentKind: "multiply_duration",
    examples: ["what if we reduce Remove scaffolding duration by 30%"],
    cues: [/\bwhat\s+if\b.+\bduration\b/i],
  },
  {
    id: "force-start-constraint", category: "edit", priority: 75,
    description: "Force or set a start-not-earlier-than style delay.",
    mapsTo: "propose_edits:delay_start_constraint",
    scopeRules: "Activity or code∩WBS.",
    intentKind: "delay_start",
    examples: ["force start of Deck works 10 days later"],
    cues: [/\bforce\b.+\bstart\b/i, /\bstart[\s-]?no[\s-]?earlier\b/i],
  },
  {
    id: "add-activity-between", category: "structural", priority: 98,
    description: "Insert a new activity between two named activities under each matching WBS child.",
    mapsTo: "structural:add_between",
    scopeRules: "Resolve predecessor/successor names; if 'each child of WBS', expand per child WBS.",
    intentKind: null,
    examples: ["add activity Inspection between Concrete repair and Deck works under each child of #S1-2", "insert a buffer activity between Erect scaffolding and Concrete repair"],
    cues: [/\b(add|insert)\b.+\b(activity|task|buffer)\b.+\bbetween\b/i, /\bbetween\b.+\band\b.+\bunder\b/i],
  },
  {
    id: "add-activity-under-wbs", category: "structural", priority: 80,
    description: "Add a new activity under a WBS node.",
    mapsTo: "structural:add_under_wbs",
    scopeRules: "Target WBS id; optional code assignment.",
    intentKind: null,
    examples: ["add activity Site clean-up under #S1-2"],
    cues: [/\b(add|insert)\b.+\b(activity|task)\b.+\bunder\b/i],
  },
  {
    id: "insert-milestone", category: "structural", priority: 85,
    description: "Insert a milestone at a point in the logic.",
    mapsTo: "structural:insert_milestone",
    scopeRules: "Anchor after/before named activity or WBS.",
    intentKind: null,
    examples: ["insert milestone Handover after Remove scaffolding"],
    cues: [/\b(insert|add)\b.+\bmilestone\b/i],
  },
  {
    id: "split-activity", category: "structural", priority: 80,
    description: "Split an activity into multiple parts.",
    mapsTo: "structural:split",
    scopeRules: "Named activity; optional part count.",
    intentKind: null,
    examples: ["split Concrete repair into two activities"],
    cues: [/\bsplit\b.+\b(activity|into)\b/i],
  },
  {
    id: "remove-activity", category: "structural", priority: 70,
    description: "Remove or delete an activity from the schedule (proposal).",
    mapsTo: "structural:remove",
    scopeRules: "Exact activity or code∩WBS with confirmation.",
    intentKind: null,
    examples: ["remove activity Temporary works under S1-2"],
    cues: [/\b(remove|delete)\b.+\b(activity|task)\b/i],
  },
  {
    id: "search-edit", category: "search", priority: 60,
    description: "Search for matching items then propose an edit (generic PlanLab search-edit).",
    mapsTo: "find_items+propose_edits",
    scopeRules: "Intersection when code+WBS; then apply detected edit op.",
    intentKind: null,
    examples: ["find Concrete repair in S1-2 and add 2 days duration"],
    cues: [/\b(find|search|locate)\b.+\b(and|then)\b.+\b(add|delay|lag|set|increase|reduce)\b/i],
  },
  {
    id: "search-by-code", category: "search", priority: 50,
    description: "Find activities with a given activity code.",
    mapsTo: "find_items:code",
    scopeRules: "Match by code id/name; optional WBS intersect.",
    intentKind: null,
    examples: ["show all #Concrete repair activities", "find activities with code CON"],
    cues: [/\b(show|find|list|search)\b.+\b(code|activities with)\b/i, /\ball\b.+\b#?\w+.+\bactivities\b/i],
  },
  {
    id: "search-by-wbs", category: "search", priority: 55,
    description: "List or search activities under a WBS.",
    mapsTo: "find_items:wbs|answer_question:count",
    scopeRules: "WBS subtree expansion.",
    intentKind: null,
    examples: ["list activities under #S1-2", "what is in S13-14"],
    cues: [/\b(list|show|what).+\b(under|in|within)\b.+\b(s\d|#)/i, /\bactivities\b.+\bunder\b/i],
  },
  {
    id: "search-by-name", category: "search", priority: 45,
    description: "Search activities by name substring.",
    mapsTo: "find_items:activity",
    scopeRules: "name_contains filter.",
    intentKind: null,
    examples: ["find activities named scaffolding"],
    cues: [/\b(find|search)\b.+\b(named|name|called)\b/i],
  },
  {
    id: "count-matching", category: "query", priority: 88,
    description: "Count activities matching filters.",
    mapsTo: "filter_activities→count",
    scopeRules: "code∩WBS when both present.",
    intentKind: null,
    examples: ["how many activities match #Concrete repair in #S1-2"],
    cues: [/\bhow many\b.+\b(match|activities)\b/i, /\bcount\b.+\bactivities\b/i],
  },
  {
    id: "list-activities-in-wbs", category: "search", priority: 70,
    description: "Enumerate activities in a WBS node.",
    mapsTo: "find_items:wbs",
    scopeRules: "WBS subtree.",
    intentKind: null,
    examples: ["list all activities in #S1-2"],
    cues: [/\blist\b.+\bactivities\b.+\b(in|under)\b/i],
  },
  {
    id: "find-successors", category: "query", priority: 65,
    description: "Show successors of an activity.",
    mapsTo: "answer_question|graph",
    scopeRules: "Resolve activity; list outgoing relationships.",
    intentKind: null,
    examples: ["what comes after Concrete repair in S1-2", "show successors of A0006"],
    cues: [/\bsuccessors?\b/i, /\bwhat comes after\b/i, /\bafter\b.+\bwhat\b/i],
  },
  {
    id: "find-predecessors", category: "query", priority: 65,
    description: "Show predecessors of an activity.",
    mapsTo: "answer_question|graph",
    scopeRules: "Resolve activity; list incoming relationships.",
    intentKind: null,
    examples: ["what precedes Deck works", "show predecessors of Remove scaffolding"],
    cues: [/\bpredecessors?\b/i, /\bwhat (comes before|precedes)\b/i],
  },
  {
    id: "code-wbs-intersection", category: "search", priority: 20,
    description: "Explicit code ∩ WBS scoped search or edit.",
    mapsTo: "EditFilter codes+wbs_ids",
    scopeRules: "Always intersection — never union of code-only and WBS-only.",
    intentKind: null,
    examples: ["Concrete repair on #S1-2 only", "all CON under S1-2"],
    cues: [/\bon\s+#?s\d/i, /\bin\s+#?s\d/i, /\bunder\s+#?s\d/i],
  },
  {
    id: "multi-wbs-scope", category: "edit", priority: 30,
    description: "Scope an edit/query across multiple WBS nodes (OR within WBS, AND with code).",
    mapsTo: "propose_edits with multiple wbs_ids",
    scopeRules: "Multiple wbs_ids are OR; still AND with codes.",
    intentKind: null,
    examples: ["Add 50% to duration of Concrete repair in #S13-14 and #S1-2"],
    cues: [/#?s\d[\w-]*\s+and\s+#?s\d/i],
  },
  {
    id: "every-matching-edit", category: "edit", priority: 15,
    description: "Bulk edit applying to every/each/all matches.",
    mapsTo: "propose_edits (expanded filter)",
    scopeRules: "'every/each/all/any' forbids single activity_id collapse.",
    intentKind: null,
    examples: ["add lag after every …", "increase duration of all …"],
    cues: [/\b(every|each|all)\b/i],
  },
  {
    id: "single-activity-edit", category: "edit", priority: 25,
    description: "Edit a single explicitly identified activity.",
    mapsTo: "propose_edits with activity_ids",
    scopeRules: "activity_ids only when no every/code∩WBS bulk cue.",
    intentKind: null,
    examples: ["set duration of A0008 to 4 days"],
    cues: [/\bA\d{4}\b/i],
  },
  {
    id: "query-start-date", category: "query", priority: 90,
    description: "Ask when an activity or WBS starts.",
    mapsTo: "answer_question:start",
    scopeRules: "Resolve entity chip; WBS→min ES of subtree.",
    intentKind: null,
    examples: ["When does #S12-13 start?", "when does Erect scaffolding start"],
    cues: [/\bwhen\b.+\bstart/i, /\bstart\s+date\b/i, /\bearly\s+start\b/i],
  },
  {
    id: "query-finish-date", category: "query", priority: 90,
    description: "Ask when an activity or WBS finishes.",
    mapsTo: "answer_question:finish",
    scopeRules: "Resolve entity; WBS→max EF of subtree.",
    intentKind: null,
    examples: ["When does #S12-13 finish?", "when will Remove scaffolding end"],
    cues: [/\bwhen\b.+\b(finish|end)/i, /\bfinish\s+date\b/i, /\bearly\s+finish\b/i],
  },
  {
    id: "query-duration", category: "query", priority: 85,
    description: "Ask for planned duration of an activity.",
    mapsTo: "answer_question:duration",
    scopeRules: "Activity entity preferred.",
    intentKind: null,
    examples: ["what is the duration of Deck works", "how long is Concrete repair"],
    cues: [/\b(what is|what's)\b.+\bduration\b/i, /\bhow long\b/i],
  },
  {
    id: "query-float", category: "query", priority: 85,
    description: "Ask for total float of an activity.",
    mapsTo: "answer_question:float",
    scopeRules: "Activity entity.",
    intentKind: null,
    examples: ["what is the float of Deck works", "how much float does A0007 have"],
    cues: [/\b(total\s+)?float\b/i, /\bslack\b/i],
  },
  {
    id: "query-early-start", category: "query", priority: 80,
    description: "Ask specifically for early start (ES).",
    mapsTo: "answer_question:start",
    scopeRules: "Activity or WBS.",
    intentKind: null,
    examples: ["what is the early start of A0001"],
    cues: [/\bearly\s+start\b/i, /\b\bES\b/i],
  },
  {
    id: "query-late-finish", category: "query", priority: 80,
    description: "Ask for late finish (LF) / planned finish window.",
    mapsTo: "answer_question:finish",
    scopeRules: "Activity entity.",
    intentKind: null,
    examples: ["what is the late finish of Remove scaffolding"],
    cues: [/\blate\s+finish\b/i, /\b\bLF\b/i],
  },
  {
    id: "show-critical-path", category: "query", priority: 95,
    description: "Show critical path / critical activities.",
    mapsTo: "CPM critical filter",
    scopeRules: "All activities with is_critical; report project duration.",
    intentKind: null,
    examples: ["Show critical path", "list critical activities"],
    cues: [/\bcritical\s+path\b/i, /\bcritical\s+activities\b/i, /\bshow\b.+\bcritical\b/i, /^\s*critical\s+path\s*$/i],
  },
  {
    id: "is-activity-critical", category: "query", priority: 90,
    description: "Ask whether a specific activity is critical.",
    mapsTo: "answer_question:critical",
    scopeRules: "Resolve activity chip.",
    intentKind: null,
    examples: ["is Deck works critical?", "is A0007 on the critical path"],
    cues: [/\bis\b.+\bcritical\b/i, /\bon the critical path\b/i],
  },
  {
    id: "activities-with-zero-float", category: "query", priority: 88,
    description: "List activities with zero total float.",
    mapsTo: "CPM float==0",
    scopeRules: "Optional WBS scope.",
    intentKind: null,
    examples: ["show activities with zero float", "which activities have no float"],
    cues: [/\bzero\s+float\b/i, /\bno\s+float\b/i, /\bfloat\s*=\s*0\b/i],
  },
  {
    id: "query-project-duration", category: "query", priority: 90,
    description: "Ask overall project duration.",
    mapsTo: "project.project_duration_days",
    scopeRules: "Whole schedule.",
    intentKind: null,
    examples: ["how long is the project", "what is the project duration"],
    cues: [/\bproject\s+duration\b/i, /\bhow long\b.+\bproject\b/i],
  },
  {
    id: "compare-wbs-span", category: "query", priority: 70,
    description: "Compare time spans of two WBS nodes.",
    mapsTo: "answer_question×2",
    scopeRules: "Min ES / max EF per WBS.",
    intentKind: null,
    examples: ["compare span of #S1-2 and #S13-14"],
    cues: [/\bcompare\b.+\b(wbs|span|s\d)/i],
  },
  {
    id: "longest-path", category: "query", priority: 85,
    description: "Ask about the longest path / driving logic.",
    mapsTo: "CPM critical path",
    scopeRules: "Alias of critical path for this demo schedule.",
    intentKind: null,
    examples: ["what is the longest path", "show driving activities"],
    cues: [/\blongest\s+path\b/i, /\bdriving\s+activities\b/i],
  },
  {
    id: "accelerate-activity", category: "edit", priority: 82,
    description: "Accelerate / pull in an activity (reduce duration or remove lag).",
    mapsTo: "propose_edits:multiply_duration|add_duration_days",
    scopeRules: "Percent→reduce duration; days→subtract duration.",
    intentKind: "multiply_duration",
    examples: ["accelerate Remove scaffolding by 30%", "pull in Deck works by 2 days"],
    cues: [/\baccelerate\b/i, /\bpull\s+in\b/i],
  },
  {
    id: "push-out-finish", category: "edit", priority: 75,
    description: "Push finish later via delay or duration increase.",
    mapsTo: "propose_edits:delay_start_constraint|add_duration_days",
    scopeRules: "Prefer delay_start unless duration explicitly mentioned.",
    intentKind: "delay_start",
    examples: ["push out finish of Deck works by 5 days"],
    cues: [/\bpush\s+out\b/i, /\bpush\b.+\bfinish\b/i],
  },
  {
    id: "editing-schedule", category: "edit", priority: 10,
    description: "Generic schedule edit when a specific op is detected but no finer template wins.",
    mapsTo: "propose_edits",
    scopeRules: "Fallback edit label for UI.",
    intentKind: null,
    examples: ["change the schedule for Concrete repair"],
    cues: [/\b(edit|change|update|modify)\b.+\b(schedule|duration|lag|start)\b/i, /\b(edit|change|update|modify)\b.+\bschedule\b/i],
  },
  {
    id: "searching-schedule", category: "search", priority: 10,
    description: "Generic schedule search / browse.",
    mapsTo: "find_items",
    scopeRules: "Broad entity search.",
    intentKind: null,
    examples: ["search the schedule for scaffolding"],
    cues: [/\b(search|browse|look up)\b.+\bschedule\b/i, /\b(search|find|look up)\b.+\b(activit|wbs|code)\b/i],
  },
  {
    id: "understanding-request", category: "help", priority: 0,
    description: "Fallback when the query cannot be classified confidently.",
    mapsTo: "help",
    scopeRules: "No filter expansion.",
    intentKind: null,
    examples: ["hmm", "help me with this"],
    cues: [],
  },
  {
    id: "help-examples", category: "help", priority: 100,
    description: "User asks for help or examples of what the agent can do.",
    mapsTo: "help",
    scopeRules: "Return example prompts.",
    intentKind: null,
    examples: ["help", "what can you do", "show examples"],
    cues: [/^\s*help\s*$/i, /\bwhat can you do\b/i, /\bshow examples\b/i, /\bhow do i\b/i],
  },  // --- AIRL-only additions (no counterpart in the Python backend) ---
  {
    id: 'level-resources', category: 'command', priority: 90,
    description: 'Run AIRL serial placement under resource limits.',
    mapsTo: 'engine:airl', scopeRules: 'Whole project; current priority order.',
    intentKind: null,
    examples: ['Level resources', 'Level the schedule'],
    cues: [/\blevel\b/i],
  },
  {
    id: 'optimize-order', category: 'command', priority: 90,
    description: 'Run the memetic ordering search for a shorter leveled plan.',
    mapsTo: 'engine:optimize', scopeRules: 'Whole project; warm-started from the best known order.',
    intentKind: null,
    examples: ['Optimize', 'Optimize for 1000 iterations'],
    cues: [/\boptimi[sz]e\b/i, /\bsearch\s+for\s+\d+\s+iterations\b/i],
  },
  {
    id: 'dcma-health', category: 'analysis', priority: 90,
    description: 'Score schedule health with the active metric set (default: Validation tab preset).',
    mapsTo: 'dcma:run', scopeRules: 'Whole project.',
    intentKind: null,
    examples: ['Run DCMA checks', 'Show schedule assurance'],
    cues: [/\bdcma\b/i, /\bschedule\s+(health|assurance|quality)\b/i, /\b14[- ]point\b/i],
  },
  {
    id: 'fix-open-ends', category: 'analysis', priority: 90,
    description: 'Propose links for activities without predecessors or successors.',
    mapsTo: 'propose_edits:add_predecessor', scopeRules: 'Whole project; one proposal, reviewable.',
    intentKind: null,
    examples: ['Fix open ends', 'Fix housekeeping'],
    cues: [/\bopen\s+ends?\b/i, /\bhousekeeping\b/i, /\bdangling\b/i],
  },
  {
    id: 'schedule-summary', category: 'analysis', priority: 80,
    description: 'Counts, dates and the critical chain in one card.',
    mapsTo: 'answer_question:summary', scopeRules: 'Whole project.',
    intentKind: null,
    examples: ['Show schedule summary', 'Export schedule summary PDF'],
    cues: [/\bschedule\s+summary\b/i, /\bsummari[sz]e\s+the\s+(schedule|project)\b/i],
  },
  {
    id: 'compare-critical-path', category: 'analysis', priority: 85,
    description: 'Baseline critical chain against the current one.',
    mapsTo: 'answer_question:compare_critical', scopeRules: 'Whole project; needs a baseline.',
    intentKind: null,
    examples: ['Compare critical path'],
    cues: [/\bcompare\b.+\bcritical\b/i],
  },
  {
    id: 'diagnose-late-start', category: 'query', priority: 80,
    description: 'Which predecessor drives a late start, with the driving path.',
    mapsTo: 'answer_question:diagnose', scopeRules: 'One target activity; predecessors on its driving path.',
    intentKind: null,
    examples: ['Why is the start of Excavation in Building 2 starting so late?', 'Show the driving path'],
    cues: [/\bwhy\b.+\b(late|so late|delayed)\b/i, /\bdriving\s+path\b/i, /\bwhat\s+is\s+driving\b/i],
  },
  {
    id: 'lookahead-month', category: 'search', priority: 75,
    description: 'Activities in a scope that run next month.',
    mapsTo: 'answer_question:lookahead', scopeRules: 'Scope chips ∩ date window.',
    intentKind: null,
    examples: ['Show me #Piling activities for next month'],
    cues: [/\bnext\s+month\b/i, /\blook[- ]?ahead\b/i, /\bthis\s+month\b/i],
  },
  {
    id: 'query-drag', category: 'query', priority: 75,
    description: 'Critical-path drag: how much each critical activity delays the project.',
    mapsTo: 'answer_question:drag', scopeRules: 'Critical activities only.',
    intentKind: null,
    examples: ['Which activity is causing the most delay?', 'What is the drag of #J5?'],
    cues: [/\bdrag\b/i, /\bcausing\s+the\s+most\s+delay\b/i],
  },
  {
    id: 'query-resources', category: 'query', priority: 75,
    description: 'Resource load, overloads and the resource-constrained duration.',
    mapsTo: 'answer_question:resources', scopeRules: 'Resource chips; whole horizon.',
    intentKind: null,
    examples: ['How many overloaded resource-days are there?', 'What is the resource-constrained duration?'],
    cues: [/\boverload/i, /\bresource[- ]constrained\b/i, /\bresource\s+(usage|load|profile)\b/i],
  },
  {
    id: 'apply-sample-pack', category: 'command', priority: 70,
    description: 'Apply the bundled modes sample as a set-duration proposal.',
    mapsTo: 'propose_edits:set_duration', scopeRules: 'Rows of the sample pack.',
    intentKind: null,
    examples: ['Apply modes sample'],
    cues: [/\bmodes\s+sample\b/i],
  },
  {
    id: 'assign-crew', category: 'edit', priority: 80,
    description: 'Set, assign or release crew demand (units per day) on the scoped activities.',
    mapsTo: 'propose_edits:set_resource', scopeRules: 'Scope from the text around the crew words; demand above capacity is refused.',
    intentKind: 'set_resource',
    examples: ['#A12 needs 3 laborers', 'Assign 2 #Carpenters to #A14', 'Release carpenters from #A14'],
    cues: [/\bneeds?\s+\d+\s+\w+/i, /\bassign\s+\d+\b/i, /\b(?:release|unassign)\b.+\bfrom\b/i],
  },
  {
    id: 'crash-advice', category: 'query', priority: 80,
    description: 'Rank crash options by net money saved (time + LD saving minus crash cost).',
    mapsTo: 'engine.crashWhatIf over each crashable activity', scopeRules: 'Activities with crash data.',
    intentKind: null,
    examples: ['What should I crash?', 'Which activities are worth crashing?'],
    cues: [/\bworth\s+crashing\b/i, /\bwhat\s+should\s+i\s+crash\b/i, /\bcrash\s+(?:advice|options|candidates)\b/i],
  },
];

export interface QueryTemplate {
  id: string;
  category: string;
  priority: number;
  description: string;
  mapsTo: string;
  scopeRules: string;
  intentKind: string | null;
  examples: string[];
  cues: Array<RegExp | string>;
  text?: string;
  [key: string]: any;
}

export const QUERY_TEMPLATES: QueryTemplate[] = [...CATALOG_TEMPLATES, ...PACK_TEMPLATES];

const BY_ID = new Map<string, QueryTemplate>(QUERY_TEMPLATES.map(t => [t.id, t]));
export function allTemplateIds(): string[] { return QUERY_TEMPLATES.map(t => t.id); }

const QUERY_TYPE_TEMPLATE: Record<string, string> = {
  when: 'query-start-date', duration: 'query-project-duration', float_of: 'query-float', zerofloat: 'activities-with-zero-float',
  critical: 'show-critical-path', drag: 'query-drag', resource: 'query-resources', overload_days: 'query-resources',
  rc_duration: 'query-resources', count: 'count-matching', level: 'level-resources', optimize: 'optimize-order',
  optimize_n: 'optimize-order', dcma: 'dcma-health', assurance: 'dcma-health', fix_housekeeping: 'fix-open-ends',
  summary: 'schedule-summary', pdf_sample: 'schedule-summary', compare_critical: 'compare-critical-path',
  diagnose_late: 'diagnose-late-start', driving_path: 'diagnose-late-start', list_month: 'lookahead-month',
  compress_to: 'accelerate-activity', crash_advice: 'crash-advice', modes_sample: 'apply-sample-pack', help: 'help-examples',
};

export interface ClassifyQueryContext {
  intentKind?: string | null;
  queryType?: string | null;
  structural?: string | boolean | null;
  hasProposal?: boolean;
}

export function classifyQuery(message: string, ctx: ClassifyQueryContext = {}) {
  const text = String(message || '').trim();
  const lower = text.toLowerCase();
  const scores: Record<string, number> = {};
  for (const t of QUERY_TEMPLATES) scores[t.id] = 0;
  const add = (id: string, n: number) => { if (id in scores) scores[id] += n; };
  const every = /\b(every|each|all)\b/.test(lower);

  for (const t of QUERY_TEMPLATES) {
    for (const re of t.cues) if ((re instanceof RegExp ? re : new RegExp(re, 'i')).test(lower)) scores[t.id] += 10 + t.priority / 100;
    if (ctx.intentKind && t.intentKind === ctx.intentKind) scores[t.id] += 8 + t.priority / 50;
  }

  if (/\blag\b/.test(lower) && /\bafter\b/.test(lower)) add(every ? 'lag-after-every' : 'lag-after-activity', every ? 25 : 12);
  if (/\blag\b/.test(lower) && /\bbefore\b/.test(lower)) add(every ? 'lag-before-every' : 'lag-before-activity', every ? 25 : 12);
  if (/(?:reduce|decrease|shorten|cut).{0,40}\d+(?:\.\d+)?\s*%/.test(lower) || /duration.{0,40}(?:reduce|decrease|shorten).{0,20}\d+(?:\.\d+)?\s*%/.test(lower)) add('duration-percent-reduce', 25);
  if (/(?:add|increase)\s+\d+(?:\.\d+)?\s*%\s*.*duration|duration.+\+\s*\d+\s*%/.test(lower)) add('duration-percent-increase', 25);
  if (/\bweather\b/.test(lower) && /\b(downtime|delay|hold|stoppage)\b/.test(lower)) add('weather-downtime', 25);
  if (/\b(add|insert)\b.{0,40}\bbetween\b/.test(lower)) add('add-activity-between', 25);
  if (/\b(add|insert)\b.{0,60}\b(after|before)\b.{0,40}\bactivit/.test(lower) && !/\blag\b/.test(lower)) add('add-activity-under-wbs', 20);
  if (lower.includes('critical path') || /\bcritical\s+activities\b/.test(lower)) add('show-critical-path', 25);
  if (/\bdelay\b.+\bby\s+\d+/.test(lower) || /\bdelay\b.+\b\d+(?:\.\d+)?\s*(?:day|days|week|weeks)\b/.test(lower)) add('delay-activity', 18);
  if (/\bproductivity\b.+\bdown\b/.test(lower)) add('duration-percent-increase', 20);
  if (/\baccelerate\b|\bearlier\b/.test(lower)) add('accelerate-activity', 20);
  if (/\bremove\b|\bdelete\b/.test(lower) && /\bactivit/.test(lower)) add('remove-activity', 20);
  if (/\bcompare\b/.test(lower) && /\bcritical\b/.test(lower)) add('compare-critical-path', 30);

  if (ctx.queryType && QUERY_TYPE_TEMPLATE[ctx.queryType]) add(QUERY_TYPE_TEMPLATE[ctx.queryType], 40);
  if (ctx.structural === 'add') add('add-activity-between', 30);
  if (ctx.structural === 'remove') add('remove-activity', 30);
  if (ctx.hasProposal && Math.max(...Object.values(scores)) < 5) { add('search-edit', 15); add('editing-schedule', 10); }

  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  let [bestId, bestScore] = ranked[0];
  if (bestScore <= 0) { bestId = 'understanding-request'; bestScore = 0; }
  const template = BY_ID.get(bestId)!;
  return {
    templateId: bestId, template, score: bestScore, category: template.category,
    isEdit: ['edit', 'what_if', 'structural'].includes(template.category) || !!ctx.hasProposal,
    alternatives: ranked.slice(1, 4).filter(([, s]) => s > 0).map(([id]) => id),
  };
}

export function templateGroups(project?: any) {
  const out: Array<{ category: string; label: string; items: QueryTemplate[] }> = [];
  for (const cat of Object.keys(CATEGORY_LABELS)) {
    const items = QUERY_TEMPLATES.filter(t => t.category === cat).map(t => (project && t.text ? { ...t, examples: [fillTemplate(t as any, project).text] } : t));
    if (items.length) out.push({ category: cat, label: CATEGORY_LABELS[cat], items });
  }
  return out;
}
