// Critical path watcher (home-hub PRD MOD-010): after each recalculation the band says which activities joined or left the critical path
// and where the finish moved. Read only (T0): it reads the CPM and keeps the last critical set of each schedule in this browser
// (storage.device); it never proposes or writes a change. Run twice on the same schedule it says the same thing.
const p = await sol.project.current();
const c = await sol.cpm.current();
const ids = c.activities.filter(a => a.critical).map(a => a.id);
const key = 'last:' + (p.key || p.name || 'open');
const prev = await sol.storage.device.get(key);
const known = !!(prev && Array.isArray(prev.ids));
const same = known && prev.ids.join() === ids.join() && prev.finishDate === c.finishDate;
let change = same ? prev.change : null;
if (known && !same) {
  const was = new Set(prev.ids), is = new Set(ids);
  change = { joined: ids.filter(id => !was.has(id)), left: prev.ids.filter(id => !is.has(id)), from: prev.finishDate, to: c.finishDate };
}
if (!same) await sol.storage.device.set(key, { ids, finishDate: c.finishDate, change });
if (!change) return { text: 'Watching the critical path: ' + ids.length + ' critical activities, no change yet.' };
const names = Object.fromEntries((await sol.activities.list({ ids: [...change.joined, ...change.left] })).map(a => [a.id, a.name]));
const line = (id, what) => (what === 'joined' ? '+ ' : '- ') + id + (names[id] ? ' ' + names[id] : '') + ' ' + what;
const items = [...change.joined.map(id => line(id, 'joined')), ...change.left.map(id => line(id, 'left'))];
const finish = change.from !== change.to ? ' The finish moved from ' + change.from + ' to ' + change.to + '.' : ' The finish did not move.';
if (!items.length) return { text: 'The critical path kept its ' + ids.length + ' activities after the last recalculation.' + finish };
return { view: [
  { type: 'text', text: 'After the last recalculation ' + change.joined.length + ' joined and ' + change.left.length + ' left the critical path (' + ids.length + ' critical now).' + finish },
  { type: 'list', items: items.length > 12 ? items.slice(0, 12).concat('and ' + (items.length - 12) + ' more') : items },
] };
