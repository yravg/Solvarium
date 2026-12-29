// Agent memory, the seed pack: hand-written best-practice edits that make a cold store answer on day one. Source 'seed', never client data.
// Each row is what a planner would ask, the edit that usually works, and how far it moves the finish (and the over-capacity index) on a
// project of that class. Numbers are index points (before = 100, unit 'idx'), a rule of thumb from planning practice, not a measurement:
// the planner's own accepted edits (source chat) outrank a seed of the same fit (SEED_W in similarity.ts).
// Row: type, size, calendar, engine, request, scope, op, value, summary, finish after, over-capacity after (null = not touched), why.

export interface SeedMemoryEntry {
  cls: { type: string; size: string; cal: string; eng: string };
  message: string;
  scope: string[];
  edit: { op: string; value: number | null; scope: string; summary: string };
  kpi: { before: { finish: number; over?: number }; after: { finish: number; over?: number }; unit: 'idx' };
  outcome: 'accepted';
  source: 'seed';
  why: string;
}

const S = (type: string, size: string, cal: string, eng: string, message: string, scope: string, op: string, value: number | null, summary: string, fin: number, over: number | null, why: string): SeedMemoryEntry => ({
  cls: { type, size, cal, eng }, message, scope: [scope], edit: { op, value, scope, summary },
  kpi: { before: over == null ? { finish: 100 } : { finish: 100, over: 100 }, after: over == null ? { finish: fin } : { finish: fin, over }, unit: 'idx' },
  outcome: 'accepted', source: 'seed', why,
});

export const SEED: SeedMemoryEntry[] = [
  // crash the critical path
  S('construction', 'm', '5d', 'airl', 'crash the critical path activities by 10 percent', 'Critical path', 'multiply_duration', 0.9, 'Critical path 10 % shorter', 94, null, 'Cut only zero-float activities; shortening the rest costs money and moves nothing.'),
  S('construction', 'l', '6d', 'airl', 'crash the longest critical activities one at a time and re-check the float', 'Critical path', 'multiply_duration', 0.85, 'Longest critical 15 % shorter', 95, null, 'The critical path can switch after each cut, so crash one activity at a time and look again.'),
  S('offshore', 'm', '7d', 'airl', 'crash the marine spread activities on the critical path by 15 percent', 'Marine spread', 'multiply_duration', 0.85, 'Marine spread 15 % shorter', 92, null, 'Vessel days drive the cost; shorten the critical vessel campaign first and keep the spread together.'),
  S('manufacturing', 'm', '5d', 'airl', 'crash the bottleneck machine operation by 10 percent', 'Bottleneck', 'multiply_duration', 0.9, 'Bottleneck 10 % shorter', 93, null, 'The bottleneck sets the output of the whole line; a cut anywhere else changes nothing.'),
  S('surgery', 's', '5d', 'airl', 'shorten the longest theatre case on the critical list by 10 percent', 'Theatre list', 'multiply_duration', 0.9, 'Longest case 10 % shorter', 96, null, 'A long case blocks the room; trimming it frees the slot for the next patient.'),
  S('software', 'm', '5d', 'none', 'crash the critical sprint tasks by 15 percent', 'Sprint', 'multiply_duration', 0.85, 'Critical tasks 15 % shorter', 93, null, 'Only tasks on the longest chain move the release date; trim those first.'),
  S('generic', 's', '7d', 'spider', 'crash the critical activities by 10 percent before levelling', 'Critical path', 'multiply_duration', 0.9, 'Critical 10 % shorter, then level', 95, null, 'Crash first, level second: the resource run then starts from the shortest network.'),
  S('construction', 'm', '5d', 'spider', 'crash the critical activities by 10 percent in the Spider RSC plan', 'Critical path', 'multiply_duration', 0.9, 'Critical 10 % shorter under RSC', 94, null, 'Under RSC a cut helps only when the resource is not the blocker; read the delay reason first.'),
  S('any', 'any', 'any', 'any', 'crash only activities with zero total float', 'Zero float', 'multiply_duration', 0.9, 'Zero-float activities 10 % shorter', 94, null, 'Zero float means no slack: a cut there brings the finish forward day for day.'),
  S('construction', 'xl', '5d', 'spider', 'crash the activity with the largest drag first', 'Top drag', 'multiply_duration', 0.9, 'Top drag activity 10 % shorter', 93, null, 'Drag says how many days one activity holds back the finish; start with the biggest.'),
  // resequence, fast-track, overlap
  S('construction', 'm', '5d', 'airl', 'fast-track formwork and rebar with a 2 day overlap', 'Formwork', 'add_lag_after', -2, 'Overlap of 2 days', 95, null, 'An overlap lets the follower start before its predecessor ends, where the work front allows it.'),
  S('construction', 'm', '5d', 'airl', 'resequence the facade to run parallel to the internal fit-out', 'Facade', 'resequence', null, 'Facade parallel to fit-out', 93, null, 'Work that needs no common crew or space can run side by side.'),
  S('construction', 'l', '6d', 'spider', 'resequence the zones so the same crew moves from zone to zone without idle days', 'Zones', 'resequence', null, 'Zone order by crew flow', 94, 70, 'A crew that never waits finishes earlier than two crews that wait.'),
  S('offshore', 'm', '7d', 'airl', 're-sequence the pipeline lay behind the trenching with a lead of 2 days', 'Pipeline', 'add_lag_after', -2, 'Lead of 2 days', 94, null, 'The lay spread can follow the trench closely; a lead keeps the spread moving.'),
  S('manufacturing', 'm', '5d', 'airl', 'resequence the jobs by similar setup to cut changeovers', 'Jobs', 'resequence', null, 'Jobs grouped by setup', 92, null, 'Grouping jobs of the same setup removes changeover time on the bottleneck.'),
  S('surgery', 's', '5d', 'airl', 'resequence the short cases into the gaps between long cases', 'Theatre list', 'resequence', null, 'Short cases fill the gaps', 95, null, 'Short cases fill idle slots without moving the long ones.'),
  S('software', 'm', '5d', 'none', 'fast-track the backend and frontend work with a start-to-start link', 'Backend', 'add_lag_after', -3, 'Frontend starts 3 days into backend', 94, null, 'The frontend can start on agreed interfaces; it need not wait for the whole backend.'),
  S('generic', 's', '7d', 'airl', 'parallelise two independent chains that share no resource', 'Chains', 'resequence', null, 'Two chains side by side', 93, null, 'Chains with no shared resource can run together; the finish is the longer chain.'),
  S('construction', 'm', '5d', 'spider', 're-sequence the activities that wait for the same blocker in the levelling', 'Blocked activities', 'resequence', null, 'Order changed around the blocker', 96, 80, 'Many activities waiting on one blocker means the order is wrong, not the capacity.'),
  S('any', 'any', 'any', 'any', 'replace finish-to-start links with start-to-start plus lag where the work can overlap', 'Links', 'add_lag_after', -2, 'Start-to-start with lag', 95, null, 'Many finish-to-start links are habit; real overlap exists between trades.'),
  S('offshore', 'l', '7d', 'airl', 'swap the order of the two independent installation campaigns', 'Campaigns', 'resequence', null, 'Campaign order swapped', 96, null, 'Put the campaign that needs the longer calm window first while the season is open.'),
  S('construction', 's', '5d', 'none', 'resequence the finishing trades so plastering follows the roof, not the whole frame', 'Finishing', 'resequence', null, 'Finishing follows the roof', 94, null, 'Trades that need only a closed roof need not wait for the last frame bay.'),
  // add a crew, more capacity
  S('construction', 'm', '5d', 'airl', 'add a second crew on the critical excavation', 'Excavation', 'set_resource', 2, 'Excavation crew 2', 92, null, 'A second crew shortens a critical duration only when the work front and the equipment allow it.'),
  S('construction', 'm', '5d', 'airl', 'add a crew to the activity with the longest resource wait', 'Longest wait', 'set_resource', 2, 'Crew 2 where the wait is longest', 94, null, 'The activity that waits longest for its crew is where added capacity pays most.'),
  S('offshore', 'l', '7d', 'airl', 'add a second support vessel for the overlapping campaign window', 'Support vessel', 'set_resource', 2, 'Support vessel 2', 91, null, 'Two campaigns overlapping on one vessel queue; a second vessel removes the queue.'),
  S('manufacturing', 'm', '5d', 'airl', 'add a second shift on the bottleneck machine', 'Bottleneck', 'set_resource', 2, 'Second shift', 90, null, 'A shift adds capacity at the bottleneck without a new machine.'),
  S('surgery', 's', '5d', 'airl', 'add one anaesthetist crew so two theatres run in parallel', 'Anaesthesia', 'set_resource', 2, 'Anaesthesia crew 2', 91, null, 'The shared crew is the real limit, not the rooms.'),
  S('software', 's', '5d', 'none', 'add one developer to the critical stream, not more than one', 'Critical stream', 'set_resource', 2, 'Critical stream crew 2', 96, null, 'A second person on the longest stream helps; a third mostly adds coordination.'),
  S('construction', 'm', '5d', 'spider', 'add a crew to the resource with the longest levelling delay', 'Delayed resource', 'set_resource', 2, 'Crew 2 on the delayed resource', 93, 60, 'The delay reason names the resource that holds the plan back; add capacity there.'),
  S('generic', 'm', '6d', 'spider', 'raise the capacity of the over-allocated crew by one', 'Crew', 'set_resource', 2, 'Crew capacity plus one', 94, 30, 'Over-allocation shows the crew is the limit; one more removes the peak.'),
  S('construction', 'xl', '6d', 'spider', 'split one large crew into two crews working different zones', 'Crews', 'set_resource', 2, 'Two crews, two zones', 95, 65, 'Two crews in two zones cut travel and waiting while the headcount stays.'),
  S('any', 'any', 'any', 'any', 'add capacity only to the resource that blocks the critical path', 'Blocking resource', 'set_resource', 2, 'Capacity plus one on the blocker', 95, null, 'Capacity anywhere else adds cost and leaves the finish where it was.'),
  S('construction', 's', '5d', 'airl', 'assign a second crane crew to the frame erection', 'Crane', 'set_resource', 2, 'Crane crew 2', 93, null, 'Crane time is the usual limit of frame erection.'),
  // split activities
  S('construction', 'm', '5d', 'airl', 'split the slab pour into two zones so the formwork can follow', 'Slab', 'split_activity', 2, 'Slab in 2 zones', 94, null, 'The next trade starts after zone one while zone two is poured.'),
  S('construction', 'l', '5d', 'airl', 'split activities longer than 20 days into two parts', 'Long activities', 'split_activity', 2, 'Long activities in 2 parts', 95, null, 'Long activities hide partial hand-overs; two parts let successors start earlier.'),
  S('offshore', 'm', '7d', 'airl', 'split the spool fabrication into two batches so installation can start earlier', 'Spools', 'split_activity', 2, 'Spools in 2 batches', 93, null, 'Installation needs the first batch, not the last spool.'),
  S('manufacturing', 'm', '5d', 'airl', 'split the large job into two batches on two machines', 'Large job', 'split_activity', 2, 'Job in 2 batches', 92, null, 'Two batches on two machines halve the run time of the large job.'),
  S('software', 'm', '5d', 'none', 'split the big feature into two releasable parts', 'Feature', 'split_activity', 2, 'Feature in 2 parts', 95, null, 'The first part ships and gives feedback while the second is built.'),
  S('construction', 'm', '5d', 'spider', 'split the long activity that holds the crew so the next one starts earlier', 'Long activity', 'split_activity', 2, 'Long activity in 2 parts', 94, 75, 'A long hold on one crew blocks everything behind it; two parts release the crew sooner.'),
  S('generic', 'l', '7d', 'spider', 'split the longest non-critical activity that blocks the resource', 'Blocking activity', 'split_activity', 2, 'Blocker in 2 parts', 96, 60, 'Splitting the blocker lets the critical activity use the resource in between.'),
  S('any', 'any', 'any', 'any', 'split an activity when its successors need only part of its output', 'Partial hand-over', 'split_activity', 2, 'Activity in 2 parts', 94, null, 'Successors can start on the first part and do not wait for the whole activity.'),
  S('surgery', 's', '5d', 'airl', 'split the turnaround cleaning from the room setup so setup starts in parallel', 'Turnover', 'split_activity', 2, 'Turnover in 2 tasks', 96, null, 'Cleaning and setup use different people and can overlap.'),
  // weather buffer
  S('construction', 'm', '5d', 'airl', 'put the weather allowance on the exposed external activities only', 'External works', 'weather_downtime', 8, 'Weather 8 % on external works', 97, null, 'A global buffer pads work that rain never touches; put it where the weather bites.'),
  S('offshore', 'm', '7d', 'airl', 'add weather downtime to the marine installation windows in the monsoon season', 'Marine installation', 'weather_downtime', 25, 'Weather 25 % on marine work', 97, null, 'Offshore lifts stop in high seas; model the lost days on the marine activities only.'),
  S('offshore', 'l', '7d', 'spider', 'schedule the weather sensitive lifts in the calm season window', 'Lifts', 'weather_downtime', 15, 'Lifts moved to the calm window', 95, null, 'A lift moved into the calm window avoids a standby of the whole spread.'),
  S('construction', 'l', '6d', 'airl', 'move interior work into the wet season and keep groundworks for the dry months', 'Groundworks', 'resequence', null, 'Interior in the wet season', 96, null, 'Weather-proof work fills the wet months; groundworks wait for the dry ones.'),
  S('generic', 'm', '6d', 'spider', 'use a weather calendar with lost days for outdoor crews only', 'Outdoor crews', 'weather_downtime', 10, 'Weather 10 % on outdoor crews', 97, null, 'Indoor crews keep full working days; only the outdoor calendar loses days.'),
  S('construction', 's', '5d', 'none', 'add a weather buffer in front of the roof milestone, not after every activity', 'Roof', 'weather_downtime', 5, 'One weather buffer before the roof', 97, null, 'One buffer in front of the weather-critical milestone is enough.'),
  // Spider RSC priority
  S('construction', 'm', '5d', 'spider', 'raise the priority of the critical activities in the resource levelling', 'Critical path', 'set_priority', 90, 'Critical priority 90', 94, 55, 'RSC serves its priority list in order; the critical activities first keeps the finish.'),
  S('construction', 'l', '5d', 'spider', 'give priority to the activities with the lowest float when two compete for one crew', 'Lowest float', 'set_priority', 80, 'Low-float priority 80', 93, 60, 'When two activities want one crew, the one with less float must win.'),
  S('generic', 'm', '7d', 'spider', 'change the priority field to start order so the earliest start is served first', 'Priority field', 'set_priority', 50, 'Priority by start order', 96, 70, 'Start order is a stable tie-breaker and often matches the logic of the network.'),
  S('offshore', 'm', '7d', 'spider', 'give the vessel campaign with a fixed window the highest priority in the levelling', 'Vessel campaign', 'set_priority', 100, 'Fixed window priority 100', 92, 50, 'A campaign with a fixed window cannot move; let the rest flow around it.'),
  S('manufacturing', 'm', '5d', 'spider', 'prioritise the jobs with the closest due date in the resource levelling', 'Due date', 'set_priority', 80, 'Due date priority 80', 94, 65, 'Earliest due date first keeps the late jobs few.'),
  S('any', 'any', 'any', 'spider', 'priority to the activities with the largest drag first, then level again', 'Drag', 'set_priority', 90, 'Drag priority 90', 94, 60, 'Drag ranks the activities that hold the finish back; level them first.'),
  S('construction', 'xl', '6d', 'spider', 'lower the priority of activities with more than 10 days float so crews serve critical ones', 'Floating activities', 'set_priority', 20, 'Float priority 20', 95, 55, 'Activities with plenty of float can wait for a crew without hurting the finish.'),
  // use float, delay inside it
  S('construction', 'm', '5d', 'airl', 'delay non-critical activities inside their float to flatten the crew peak', 'Non-critical', 'delay_start', 3, 'Non-critical start +3 days', 100, 40, 'Float is free capacity in time: shifting inside it removes a peak with no loss of finish.'),
  S('manufacturing', 'm', '5d', 'airl', 'delay the low priority job by one day to avoid double booking the machine', 'Low priority job', 'delay_start', 1, 'Low priority job +1 day', 100, 30, 'One day of delay on the job with slack beats a conflict on the bottleneck.'),
  S('generic', 'm', '5d', 'spider', 'delay activities with float into the idle weeks of the shared crew', 'Floating activities', 'delay_start', 5, 'Floating activities +5 days', 99, 50, 'Idle weeks of a shared crew are where floating work belongs.'),
  S('offshore', 'm', '7d', 'airl', 'delay the non-critical onshore prefabrication to keep the vessel window free', 'Prefabrication', 'delay_start', 4, 'Prefabrication +4 days', 98, 60, 'Onshore work with float should not compete with the vessel window.'),
  S('any', 'any', 'any', 'any', 'use float before new crews to remove over-allocation', 'Float', 'delay_start', 2, 'Float used before new crews', 99, 45, 'Moving work inside its float costs nothing; new crews cost money.'),
  // calendars, lags, durations
  S('construction', 'm', '6d', 'airl', 'extend the working week to six days for the critical crew only', 'Critical crew', 'multiply_duration', 0.83, 'Six-day week for the critical crew', 95, null, 'Six days on the critical crew only keeps the cost of overtime small.'),
  S('manufacturing', 's', '5d', 'airl', 'remove the padding lag between assembly and test', 'Assembly', 'add_lag_after', -1, 'Padding lag of 1 day removed', 96, null, 'Safety lags added by habit often exceed what the process needs.'),
  S('software', 'm', '5d', 'none', 'shorten the review wait between code review and merge', 'Review', 'add_lag_after', -1, 'Review wait 1 day shorter', 97, null, 'Review wait is queue time; a daily review slot removes most of it.'),
  S('construction', 'm', '5d', 'airl', 'reduce the curing lag after concrete to the minimum the spec allows', 'Curing', 'add_lag_after', -1, 'Curing lag 1 day shorter', 97, null, 'The specified minimum curing is often shorter than the lag a plan carries by habit.'),
  S('offshore', 'm', '7d', 'spider', 'cut the mobilisation of the spread by sharing it between two campaigns', 'Mobilisation', 'multiply_duration', 0.8, 'Shared mobilisation 20 % shorter', 94, 85, 'One mobilisation for two campaigns saves a full set of vessel days.'),
];
