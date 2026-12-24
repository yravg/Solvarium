import assert from 'node:assert/strict';
import { readMetricXml } from '../src/io/acumenMetricsXml.js';
import { evalMetric } from '../src/analysis/quality/fuse.js';

const profile = `Synthetic compatible .aft/.xml interchange only. No vendor AFT fixture was available;
this tests neither native Deltek AFT compatibility nor parity with a vendor export.
Version 1 is case-sensitive, attribute-only XML. Group and Metric names are unique within their parent.
Activity metrics apply to ribbons and scheduled overlapping phases. Each requires a nonnegative integer
weight, a formula and a highlight boolean (true highlights the primary population). COUNT counts records;
SecondaryFilter explicitly selects COUNT / secondary record count, with fractional threshold minima.
Other formulas are SUM, MIN, MAX or AVERAGE of one supported numeric activity field, without a denominator.
PrimaryFilter is mandatory. Both filters include every status and kind unless disabled by boolean attributes
(complete, inProgress, planned, normal, hammock, milestone, summary). Expressions are ANDed, comparing
float/duration/link-count fields with decimal literals, or Critical with a boolean. Thresholds are optional,
each with a unique minimum, opaque ARGB color and explicit fail flag. No macros, extensions or DTD.`;

const count = `<Metric name="Long" weight="2" formula="COUNT" highlight="true" description="A &amp; B" remarks="&#x41;&#66;">
  <PrimaryFilter complete="false" milestone="false">
    <Expression left="OriginalDuration" op="&gt;" right="20"/>
    <Expression left="Critical" op="=" right="true"/>
  </PrimaryFilter>
  <SecondaryFilter complete="false" milestone="false"/>
  <Threshold min="0" name="OK" color="#FF008000" fail="false"/>
  <Threshold min="0.5" name="Review" color="#FFFF0000" fail="true" description="Half or more"/>
</Metric>`;
const sum = `<Metric name='Float' weight='0' formula='SUM(TotalFloat)' highlight='false'>
  <PrimaryFilter><Expression left='TotalFloat' op='&lt;=' right='-1.5'/></PrimaryFilter>
</Metric>`;
const wrap = body => `<MetricLibrary version="1"><Group name="Quality" remarks="Example">${body}</Group></MetricLibrary>`;
const xml = wrap(count + sum);
const { groups } = readMetricXml(`\uFEFF<?xml version="1.0" encoding="UTF-8"?>\r\n${xml}`);
assert.equal(groups.length, 1);
assert.equal(groups[0].name, 'Quality');
assert.equal(groups[0].remarks, 'Example');
assert.equal(groups[0].metrics.length, 2);
const [ratio, aggregate] = groups[0].metrics;
assert.equal(ratio.description, 'A & B');
assert.equal(ratio.remarks, 'AB');
assert.equal(ratio.weight, 2);
assert.deepEqual(aggregate.filters.primary.expressions, [{ left: 'TotalFloat', op: '<=', right: '-1.5' }]);
const rows = [
  { id: 'a', originalduration: 21, critical: true, totalfloat: -2 },
  { id: 'b', originalduration: 23, critical: false, totalfloat: 1 },
  { id: 'c', originalduration: 31, critical: true, totalfloat: -1.5, activitystatus: 'Complete' },
  { id: 'd', originalduration: 30, critical: true, totalfloat: 0, activitytypeex: 'Start Milestone' },
];
assert.deepEqual(evalMetric(ratio, rows), {
  primary: 1, secondary: 0.5, value: 0.5, ids: ['a'], error: null,
  band: { name: 'Review', min: 0.5, color: '#FFFF0000', fail: true, description: 'Half or more' },
});
assert.equal(evalMetric(ratio, []).value, null);
assert.equal(evalMetric(aggregate, rows).value, -3.5);
assert.deepEqual(evalMetric(aggregate, rows).ids, []);
const plain = readMetricXml(wrap(count.replace(/<SecondaryFilter[^>]+>/, ''))).groups[0].metrics[0];
assert.equal(evalMetric(plain, rows).value, 1);
assert.equal(readMetricXml(xml.replace('</MetricLibrary>', `<Group name="B">${sum}</Group></MetricLibrary>`)).groups.length, 2);

function reject(input, reason = /^Error: Metric XML:/) {
  assert.throws(() => readMetricXml(input), reason);
}
for (const input of [null, new Uint8Array(), '', 'binary', '<AFT/>', '<MetricLibrary version="1"/>', xml + xml,
  xml.slice(0, -1), xml.replace('</Group>', '</Metric>'), '<!DOCTYPE x SYSTEM "file:///x">' + xml,
  '<?bad?>' + xml, wrap(''), wrap('<![CDATA[<Metric/>]]>'), wrap(sum + sum), '<a>'.repeat(6),
  ' '.repeat(2097153), wrap(sum.repeat(257)), wrap('<Metric/>'.repeat(16384))]) reject(input);
for (const [from, to] of [
  ['version="1"', 'version="2"'], ['Quality', ' '], ['A &amp; B', '&unknown;'], ['A &amp; B', '&#xD800;'],
  ['Quality', 'A\0B'], ['Quality', 'a'.repeat(4097)], ['weight="2"', 'weight="1" weight="2"'],
  ['weight="2"', 'weight="-1"'], ['weight="2"', ''], ['highlight="true"', 'highlight="yes"'],
  ['COUNT', 'SUM(TotalFloat)'], ['SUM(TotalFloat)', 'SUM(Unknown)'], ['SUM(TotalFloat)', 'EVAL(1)'],
  ['PrimaryFilter complete', 'PrimaryFilter join="OR" complete'], ['<SecondaryFilter', '<TripwireFilter'],
  ['<SecondaryFilter', '<PrimaryFilter'], ['<SecondaryFilter', '<SecondaryFilter/><SecondaryFilter'],
  ['OriginalDuration', 'Unknown'], ['&gt;', 'contains'], ['right="20"', 'right="false"'], ['right="true"', 'right="1"'],
  ['min="0.5"', 'min="0.0"'], ['min="0.5"', 'min="Infinity"'], ['#FFFF0000', 'url(x)'], ['fail="true"', ''],
  ['</Metric>', '<RelationshipBased/></Metric>'], ['</Metric>', 'unexpected</Metric>'], ['<Group ', '<Group __proto__="x" '],
]) {
  const bad = xml.replace(from, to);
  assert.notEqual(bad, xml);
  reject(bad);
}
reject(wrap(count.replace(/<PrimaryFilter[\s\S]*?<\/PrimaryFilter>/, '')), /missing PrimaryFilter/);
console.log(profile.split('\n')[0], 'PASS');
