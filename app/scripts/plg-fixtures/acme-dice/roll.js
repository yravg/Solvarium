// Not deterministic on purpose: the test kit must fail it.
const acts = await sol.activities.list();
const a = acts[Math.floor(Math.random() * acts.length)];
await sol.changes.propose({ label: 'Roll ' + a.id, edits: [{ activityId: a.id, field: 'duration', after: 1 + Math.floor(Math.random() * 20) }] });
return a.id;
