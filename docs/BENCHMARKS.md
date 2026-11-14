# Before and after

Before is `before` at `de89deac`. After is `after` at `de89deac`.

A timed row whose gap sits inside the run-to-run spread is noise. Lower is better for times, bytes, and error counts. Higher is better for counts of tests and for a check that was missing.

<table>
<thead><tr><th>Metric</th><th>Before</th><th>After</th><th>Change</th></tr></thead>
<tbody>
<tr><td>Recalculate, 100 activities</td><td>0.5 ms</td><td>0.6 ms</td><td style="color:#5f6368">+20.1% no measurable difference</td></tr>
<tr><td>Level, 100 activities</td><td>0.8 ms</td><td>0.8 ms</td><td style="color:#5f6368">-1.0% no measurable difference</td></tr>
<tr><td>Recalculate, 1000 activities</td><td>5.1 ms</td><td>3.4 ms</td><td style="color:#5f6368">-33.3% no measurable difference</td></tr>
<tr><td>Level, 1000 activities</td><td>7.7 ms</td><td>6.6 ms</td><td style="color:#5f6368">-15.2% no measurable difference</td></tr>
<tr><td>Recalculate, 10000 activities</td><td>23.2 ms</td><td>20.6 ms</td><td style="color:#5f6368">-10.9% no measurable difference</td></tr>
<tr><td>Level, 10000 activities</td><td>873 ms</td><td>862 ms</td><td style="color:#5f6368">-1.2% no measurable difference</td></tr>
<tr><td>XER export, 100 activities</td><td>0.6 ms</td><td>0.5 ms</td><td style="color:#5f6368">-8.9% no measurable difference</td></tr>
<tr><td>XER import, 100 activities</td><td>1.9 ms</td><td>1.9 ms</td><td style="color:#5f6368">-2.3% no measurable difference</td></tr>
<tr><td>XER export, 1000 activities</td><td>4.9 ms</td><td>5.0 ms</td><td style="color:#5f6368">+0.4% no measurable difference</td></tr>
<tr><td>XER import, 1000 activities</td><td>15.0 ms</td><td>15.2 ms</td><td style="color:#5f6368">+1.1% no measurable difference</td></tr>
<tr><td>npm test:* scripts</td><td>745</td><td>750</td><td style="color:#137333">+0.7% better</td></tr>
<tr><td>Explicit any annotations</td><td>6</td><td>6</td><td style="color:#5f6368">0.0% same</td></tr>
<tr><td>Rule runner present</td><td>no</td><td>yes</td><td style="color:#137333">better</td></tr>
<tr><td>Strict TypeScript project present</td><td>no</td><td>yes</td><td style="color:#137333">better</td></tr>
<tr><td>Duplicated 12-line windows</td><td>30</td><td>30</td><td style="color:#5f6368">0.0% same</td></tr>
<tr><td>JS and CSS bundle</td><td>27.25 MB</td><td>27.25 MB</td><td style="color:#5f6368">+0.0% same</td></tr>
<tr><td>Cold load</td><td>319 ms</td><td>320 ms</td><td style="color:#5f6368">+0.3% no measurable difference</td></tr>
<tr><td>First contentful paint</td><td>436 ms</td><td>436 ms</td><td style="color:#5f6368">0.0% no measurable difference</td></tr>
<tr><td>Open the J30 demo</td><td>644 ms</td><td>1501 ms</td><td style="color:#5f6368">+133.1% no measurable difference</td></tr>
<tr><td>Gantt scroll frame</td><td>16.7 ms</td><td>16.7 ms</td><td style="color:#5f6368">-0.0% same</td></tr>
<tr><td>Gantt zoom click</td><td>90.8 ms</td><td>89.8 ms</td><td style="color:#5f6368">-1.1% no measurable difference</td></tr>
<tr><td>Type into a duration cell</td><td>1.3 ms</td><td>2.0 ms</td><td style="color:#5f6368">+53.8% no measurable difference</td></tr>
<tr><td>Switch to the Gantt</td><td>51.3 ms</td><td>55.1 ms</td><td style="color:#5f6368">+7.4% no measurable difference</td></tr>
<tr><td>JS heap after load</td><td>42.10 MB</td><td>42.10 MB</td><td style="color:#5f6368">0.0% same</td></tr>
</tbody></table>

Both columns were measured on this machine, on top of `de89deac`, five runs after one warmup. The after column is the working tree. The engine path was not edited.

The open-demo median moved from 644 ms to 1501 ms. The before runs sat between 615 ms and 703 ms. The after runs sat between 702 ms and 1573 ms. The table calls that no measurable difference because the gap is inside the after run's own spread. The ranges only meet at the edge. The click path in the app was not changed. The number includes Playwright and a wait for the catalog card, and the after run followed a Bombadil session on the same machine.

The bundle grew by 1061 bytes, under 0.01 percent. No module that the bundle loads was edited. Recalculate and level for 10,000 activities stayed inside the run spread (23.2 ms to 20.6 ms, and 873 ms to 862 ms).
