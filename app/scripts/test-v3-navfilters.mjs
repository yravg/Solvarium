// Navigator saved filters (v3): the built-in table and the pure apply / clear / isActive / capture / save / remove / parse functions.
// Usage: node scripts/test-v3-navfilters.mjs
import assert from 'node:assert/strict';
import * as F from '../src/workspace/logic/navFilters.js';
import { OPEN_FILTERS, normalizeSettings } from '../src/analysis/gantt/settings.js';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('  ok ' + name); };
const by = (id) => F.BUILTIN.find(f => f.id === id);

t('built-ins are the real open-end filters, frozen', () => {
  assert.deepEqual(F.BUILTIN.map(f => f.id), ['nopred', 'nosucc']);
  assert.deepEqual(by('nopred').set, { openFilter: 'noPred' });
  assert.deepEqual(by('nosucc').set, { openFilter: 'noSucc' });
  assert.ok(Object.isFrozen(F.BUILTIN) && Object.isFrozen(by('nopred')) && Object.isFrozen(by('nopred').set));
  for (const f of F.BUILTIN) assert.ok(OPEN_FILTERS.includes(f.set.openFilter), f.id + ' is a value the Gantt accepts');
});

t('apply sets exactly the chip keys and leaves the rest', () => {
  const g = { zoom: 'month', filterRes: 'R1' };
  assert.deepEqual(F.apply(g, by('nopred')), { zoom: 'month', filterRes: 'R1', openFilter: 'noPred' });
  assert.deepEqual(g, { zoom: 'month', filterRes: 'R1' });
});

t('clear removes exactly the chip keys', () => {
  const g = { zoom: 'month', filterRes: 'R1', openFilter: 'noPred' };
  assert.deepEqual(F.clear(g, by('nopred')), { zoom: 'month', filterRes: 'R1' });
  assert.deepEqual(normalizeSettings(F.clear(g, by('nopred'))).openFilter, 'none');
});

t('isActive reads a missing key as its default', () => {
  assert.equal(F.isActive({}, by('nopred')), false);
  assert.equal(F.isActive({ openFilter: 'noPred' }, by('nopred')), true);
  assert.equal(F.isActive({ openFilter: 'noSucc' }, by('nopred')), false);
  assert.equal(F.isActive({ openFilter: 'noPred' }, { id: 'u1', name: 'x', set: {} }), false);
  assert.equal(F.isActive({ openFilter: 'noPred', filterRes: 'R2' }, { id: 'u1', name: 'x', set: { openFilter: 'noPred', filterRes: 'R2' } }), true);
});

t('capture keeps only the filter keys that differ from the neutral value', () => {
  assert.deepEqual(F.capture({}), {});
  assert.deepEqual(F.capture({ zoom: 'day', selMode: 'only' }), {});
  assert.deepEqual(F.capture({ openFilter: 'noSucc', zoom: 'day' }), { openFilter: 'noSucc' });
  assert.deepEqual(F.capture({ filterRes: 'R3', openFilter: 'none' }), { filterRes: 'R3' });
  assert.deepEqual(F.capture({ filterRes: 'R3', invertFilter: true }), { filterRes: 'R3', invertFilter: true });
  assert.deepEqual(F.capture({ invertFilter: true }), {});
});

t('save and remove round trip', () => {
  let list = [];
  list = F.save(list, '  Crane crew  ', { filterRes: 'R3', zoom: 'day' });
  assert.deepEqual(list, [{ id: 'u1', name: 'Crane crew', set: { filterRes: 'R3' } }]);
  list = F.save(list, 'Open ends', { openFilter: 'noSucc' });
  assert.deepEqual(list.map(f => f.id + ':' + f.name), ['u1:Crane crew', 'u2:Open ends']);
  list = F.remove(list, 'u1');
  assert.deepEqual(list, [{ id: 'u2', name: 'Open ends', set: { openFilter: 'noSucc' } }]);
  list = F.save(list, 'Again', { filterRes: 'R9' });
  assert.equal(list[1].id, 'u3', 'ids never reuse a live one');
  assert.deepEqual(F.remove(list, 'nope'), list);
});

t('save refuses an empty name or nothing to save', () => {
  const list = [{ id: 'u1', name: 'A', set: { filterRes: 'R1' } }];
  assert.equal(F.save(list, '   ', { filterRes: 'R2' }), list);
  assert.equal(F.save(list, 'B', { zoom: 'day' }), list);
});

t('save caps the list and the name', () => {
  let list = [];
  for (let i = 0; i < 20; i++) list = F.save(list, 'f' + i, { filterRes: 'R' + i });
  assert.equal(list.length, F.MAX_SAVED);
  assert.equal(F.save([], 'x'.repeat(100), { filterRes: 'R1' })[0].name.length, 40);
});

t('parse: malformed storage gives []', () => {
  for (const raw of [null, undefined, '', 'not json', '{"a":1}', '42', '"x"', 'null', '[1,2]', '[{"id":"u1"}]', '[{"id":"u1","name":"A","set":{}}]', '[{"id":"u1","name":"A","set":{"zoom":"day"}}]'])
    assert.deepEqual(F.parse(raw), [], String(raw));
});

t('parse keeps valid entries, drops bad keys and values, dedupes ids', () => {
  const raw = JSON.stringify([
    { id: 'u1', name: 'A', set: { openFilter: 'noPred', zoom: 'day' } },
    { id: 'u1', name: 'dup', set: { filterRes: 'R1' } },
    { id: 'u2', name: 'B', set: { openFilter: 'bogus', filterRes: 'R2', invertFilter: 'yes' } },
    { id: 7, name: 'C', set: { filterRes: 'R1' } },
  ]);
  assert.deepEqual(F.parse(raw), [
    { id: 'u1', name: 'A', set: { openFilter: 'noPred' } },
    { id: 'u2', name: 'B', set: { filterRes: 'R2' } },
  ]);
});

t('parse round trips save', () => {
  const list = F.save(F.save([], 'A', { openFilter: 'noPred' }), 'B', { filterRes: 'R2', invertFilter: true });
  assert.deepEqual(F.parse(JSON.stringify(list)), list);
});

t('groupIds collects a group and all its descendants', () => {
  const node = { acts: ['a'], kids: [{ acts: ['b', 'c'], kids: [{ acts: ['d'], kids: [] }] }, { acts: [], kids: [] }] };
  assert.deepEqual(F.groupIds(node), ['a', 'b', 'c', 'd']);
  assert.deepEqual(F.groupIds(null), []);
});

t('storage key is per project', () => {
  assert.equal(F.storageKey('demo:construction'), 'airl.navfilters.v1:demo:construction');
});

t('aside 2026-12-13: a greyed My activities says why and how to enable it', () => {
  const obs = (nodes) => ({ activities: [{ id: 'A', req: { CREW: 1 } }], ext: { F55: { obs: { nodes } } } });
  assert.equal(F.quickWhy('mine', obs([]), { user: '' }), 'ws.v3nav.q_mine_user', 'no signed-in name');
  assert.equal(F.quickWhy('mine', obs([{ id: 'n1', person: 'Ann' }]), { user: 'Bob' }), 'ws.v3nav.q_mine_obs', 'no OBS node names the user');
  assert.equal(F.quickWhy('mine', obs([{ id: 'n1', person: ' ann ' }]), { user: 'Ann' }), 'ws.v3nav.q_mine_res', 'named (case and spaces ignored), no resources');
  assert.deepEqual(F.quickIds('mine', obs([{ id: 'n1', person: 'Ann', resources: ['CREW'] }]), { user: 'Ann' }), ['A'], 'with resources the chip has work');
  assert.equal(F.quickWhy('crit', obs([]), {}), 'ws.v3nav.q_none', 'other chips keep the generic reason');
  assert.equal(F.quickWhy('mine', null, { user: 'Ann' }), 'ws.v3nav.q_mine_obs', 'no project: no OBS');
});

console.log(n + ' checks passed');
