// Deterministic: reads the schedule and proposes one edit. The test kit runs it twice and gets the same hash.
const acts = await sol.activities.list();
const crit = new Set(await sol.cpm.critical());
const top = acts.filter(a => crit.has(a.id) && a.dur > 1).sort((a, b) => b.dur - a.dur || (a.id < b.id ? -1 : 1))[0];
if (!top) return { proposed: false };
await sol.changes.propose({ label: 'Shorten ' + top.id, edits: [{ activityId: top.id, field: 'duration', after: top.dur - 1 }] });
return { proposed: true, id: top.id };
