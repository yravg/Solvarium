import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { engineApi } from '../src/engine/engineApi.js';
import { networkFromXer, networkFromProject } from '../src/analysis/parity/network.ts';
import { solveTimeCpm } from '../src/analysis/parity/timeCpm.ts';
import { mspxmlToProject, mspxmlToTables } from '../src/io/mspxml.ts';
import { mppDataToProject, mppToProject } from '../src/io/mpp.ts';
const wd = (d, on) =>
  `<WeekDay><DayType>${d}</DayType><DayWorking>${on}</DayWorking>${on ? '<WorkingTimes><WorkingTime><FromTime>08:00:00</FromTime><ToTime>12:00:00</ToTime></WorkingTime><WorkingTime><FromTime>13:00:00</FromTime><ToTime>17:00:00</ToTime></WorkingTime></WorkingTimes>' : ''}</WeekDay>`;
const MSP_XML = `<?xml version="1.0" encoding="UTF-8"?>
<Project xmlns="http://schemas.microsoft.com/project">
  <SaveVersion>14</SaveVersion><Name>Cleanroom Warehouse Fitout</Name>
  <StartDate>2026-02-02T08:00:00</StartDate><CalendarUID>1</CalendarUID><MinutesPerDay>480</MinutesPerDay>
  <Calendars><Calendar><UID>1</UID><Name>Standard</Name><IsBaseCalendar>1</IsBaseCalendar><WeekDays>${wd(1, 0)}${[2, 3, 4, 5, 6].map((d) => wd(d, 1)).join('')}${wd(7, 0)}</WeekDays></Calendar></Calendars>
  <Tasks>
    <Task><UID>0</UID><ID>0</ID><Name>Cleanroom Warehouse Fitout</Name><OutlineNumber>0</OutlineNumber><OutlineLevel>0</OutlineLevel><Summary>1</Summary></Task>
    <Task><UID>1</UID><ID>1</ID><Name>Site Survey &amp; Permits</Name><WBS>1.1</WBS><OutlineNumber>1.1</OutlineNumber><OutlineLevel>1</OutlineLevel><Start>2026-02-02T08:00:00</Start><Finish>2026-02-06T17:00:00</Finish><Duration>PT40H0M0S</Duration><PercentComplete>100</PercentComplete></Task>
    <Task><UID>2</UID><ID>2</ID><Name>Slab Trenching &amp; Conduit</Name><WBS>1.2</WBS><OutlineNumber>1.2</OutlineNumber><OutlineLevel>1</OutlineLevel><Start>2026-02-09T08:00:00</Start><Finish>2026-02-18T17:00:00</Finish><Duration>PT64H0M0S</Duration><PercentComplete>50</PercentComplete><PredecessorLink><PredecessorUID>1</PredecessorUID><Type>1</Type><LinkLag>0</LinkLag><LagFormat>7</LagFormat></PredecessorLink></Task>
  </Tasks>
</Project>`;

export const progressed = MSP_XML.replace('<CalendarUID>', '<StatusDate>2026-02-13T08:00:00</StatusDate><CalendarUID>')
  .replace(
    '<PercentComplete>100',
    '<ActualStart>2026-02-02T08:00:00</ActualStart><ActualFinish>2026-02-06T17:00:00</ActualFinish><PercentComplete>100',
  )
  .replace(
    '<PercentComplete>50',
    '<ActualStart>2026-02-09T08:00:00</ActualStart><RemainingDuration>PT32H</RemainingDuration><PhysicalPercentComplete>37</PhysicalPercentComplete><PercentComplete>50',
  );
const split = progressed
  .replace(
    '<RemainingDuration>',
    '<Stop>2026-02-12T17:00:00</Stop><Resume>2026-02-16T08:00:00</Resume><RemainingDuration>',
  )
  .replace('18T17:', '19T17:');
const laterStatus = progressed.replace('13T08:', '16T08:').replace('18T17:', '19T17:');
const planned = MSP_XML.replace(/<PercentComplete>\d+/g, '<PercentComplete>0');
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const binary = mppToProject(readFileSync(new URL('./fixtures/msp-progress.mpp', import.meta.url))).project;
  const [task] = binary.activities;
  assert.deepEqual(
    [task.actualStart, task.remain, task.pctComplete, task.physicalPercentComplete],
    ['2026-02-09T08:00', 4, 50, 37],
  );
  assert.equal(solveTimeCpm(networkFromProject(binary, binary.startDate)).EF[0], Date.UTC(2026, 1, 18, 16));
  const mod = await import('../src/engine/wasm/pkg/solvarium_wasm.js');
  mod.initSync({ module: readFileSync(new URL('../src/engine/wasm/pkg/solvarium_wasm_bg.wasm', import.meta.url)) });
  await engineApi.load(mod);
  for (const [label, xml] of Object.entries({ planned, percentages: MSP_XML, progressed, split, laterStatus })) {
    for (const [parser, { px }] of Object.entries({
      ts: mspxmlToTables(xml),
      rust: JSON.parse(mod.io_mspxml_parse(xml)),
    })) {
      const net = networkFromXer(px, { unit: 60000 });
      assert.equal(net.tasks.length, 2);
      if (label !== 'planned') {
        assert.deepEqual(
          net.tasks.map((t) => t.status),
          ['Complete', 'Active'],
        );
        assert.equal(net.tasks[1].dur, 1920);
      }
      if (label === 'progressed') {
        assert.equal(net.dataDate, Date.UTC(2026, 1, 13, 8));
        assert.equal(px.tables.TASK.rows[1].phys_complete_pct, '37');
        assert.equal(px.tables.TASK.rows[1].msp_percent_complete, '50');
      }
      if (label === 'percentages') assert.equal(px.tables.TASK.rows[1].act_start_date, '');
      for (const backend of ['js', 'wasm']) {
        engineApi.flag = backend === 'wasm';
        const r = engineApi.p6Cpm(net, {}, solveTimeCpm);
        assert.equal(engineApi.lastEngine, backend);
        assert.ok(r.ok);
        for (const key of ['ES', 'EF'])
          assert.deepEqual(
            Array.from(r[key]),
            net.tasks.map((t) => t.p6[key]),
            label + parser + backend + key,
          );
        if (label !== 'planned')
          assert.equal(r.RS[1], Date.UTC(2026, 1, label === 'split' || label === 'laterStatus' ? 16 : 13, 8));
        if (label === 'progressed') {
          const prevFlag = engineApi.flag;
          engineApi.flag = true;
          const changed = networkFromXer(px, { unit: 60000 });
          engineApi.flag = prevFlag;
          changed.tasks[1].dur -= 480;
          assert.equal(engineApi.p6Cpm(changed, {}, solveTimeCpm).EF[1], Date.UTC(2026, 1, 17, 17));
        }
        console.log(label, parser, backend, '4/4');
      }
    }
  }
  for (const { project } of [
    mspxmlToProject(progressed),
    mppToProject(Buffer.from(progressed)),
    mppDataToProject({
      startDate: '2026-02-02',
      statusDate: '2026-02-13',
      tasks: [
        {
          id: 1,
          name: 'A',
          startDate: '2026-02-02',
          finishDate: '2026-02-06',
          durationDays: 5,
          actualStart: '2026-02-02',
          actualFinish: '2026-02-06',
        },
        {
          id: 2,
          name: 'B',
          startDate: '2026-02-09',
          finishDate: '2026-02-18',
          durationDays: 8,
          actualStart: '2026-02-09',
          remainingDurationDays: 4,
          percentComplete: 50,
          physicalPercentComplete: 37,
        },
      ],
    }),
  ]) {
    assert.equal(project.dataDate, 11);
    const [a, b] = project.activities;
    assert.deepEqual(
      [a.actStart, a.actFinish, b.actStart, b.remain, b.pctComplete, b.physicalPercentComplete],
      [0, 5, 7, 4, 50, 37],
    );
  }
}
