// Stage 1 Design Boards SMW-07..SMW-10 (Screens S07..S10, Requirements SMW37..SMW64):
// Deep Real-Work Use Cases for Solvarium Simple Mode.
import { SAMPLE_EPCI } from './sample-epci-ti.js';
import { SAMPLE_REAL_WORK } from './sample-real-work.js';

function topBarStatic(activeTitle) {
  return `<div class="smw-top">
    <span class="smw-logo"><span class="smw-logo-tile">S</span>Solvarium</span>
    <span class="pill acc">${SAMPLE_EPCI.name} · DD ${SAMPLE_EPCI.dataDateDisplay}</span>
    <span class="pill ok">${SAMPLE_EPCI.engineBadge}</span>
    <span class="pill navy ml-auto">${activeTitle}</span>
  </div>
  <div class="smw-health">
    <span>Finish <b>${SAMPLE_EPCI.currentFinish}</b> (${SAMPLE_EPCI.varianceDays} vs BL)</span>
    <span>Critical <b>${SAMPLE_EPCI.criticalCount}</b>/${SAMPLE_EPCI.totalActivities}</span>
    <span>Overloads <span class="pill bad">${SAMPLE_EPCI.overloadCount}</span></span>
    <span>DCMA-14 <b>${SAMPLE_EPCI.dcmaPass}/${SAMPLE_EPCI.dcmaTotal}</b></span>
  </div>`;
}

// ============================================================================
// BOARD SMW-07 (S07): Real-Work Home, 4 Clean-Room Blueprints & Plan Wizard
// ============================================================================
const smw07HomeBody = `${topBarStatic('Simple Mode · Real-Work Home')}
<div class="smw-shell">
  <div class="smw-main">
    <div class="smw-tabs">
      <button type="button" class="smw-tab on" data-feature="SMW37" data-does="Open Simple Mode Real-Work Home and workflow launcher">Home</button>
      <span class="smw-tab">Gantt</span>
      <span class="smw-tab">Resources</span>
      <span class="smw-tab">Reports</span>
      <div class="smw-tab-r">
        <button type="button" class="btn on" data-feature="SMW43" data-does="Open compact Workflows quick-jump menu from any Simple tab">Workflows ▾</button>
        <button type="button" class="btn" data-feature="SMW42" data-does="Restore a persisted project snapshot after browser reload">Snapshots (2)</button>
      </div>
    </div>
    <div class="sec-pad">
      <div class="new box-p" data-feature="SMW37">
        <div class="row-sb">
          <span><span class="newtag" data-feature="SMW37">NEW · SMW37</span><b>Guided Day-to-Day Real-Work Workflows</b></span>
          <button type="button" class="btn pri" data-feature="SMW39" data-does="Launch Plan and Baseline from Scratch wizard">Plan from Scratch</button>
        </div>
        <div class="grid3">
          ${SAMPLE_REAL_WORK.workflows.map((w) => `<button type="button" class="pb-chip" data-feature="SMW37" data-does="Start guided workflow ${w.title}">
            <span class="row-sb"><b>${w.title}</b><span class="pill acc">${w.badge}</span></span>
            <small>${w.sub}</small>
          </button>`).join('')}
        </div>
      </div>

      <div class="part box-s" data-feature="SMW38">
        <div class="row-sb">
          <span><span class="parttag" data-feature="SMW38">PARTIAL · SMW38</span><b>4 Clean-Room Industry Starter Blueprints (Real WBS, Calendars, Crew Bottlenecks &amp; Baselines)</b></span>
          <span class="pill ok">100% Clean-Room · 0 Client Files</span>
        </div>
        <div class="grid2">
          ${SAMPLE_REAL_WORK.blueprints.map((bp) => `<div class="pop-panel">
            <div class="row-sb">
              <b>${bp.name}</b>
              <span class="pill acc">${bp.tag}</span>
            </div>
            <div class="txt-m">${bp.acts} activities · ${bp.phases} phases · ${bp.calendars}</div>
            <div class="txt-2"><b>Built-in real challenge:</b> ${bp.bottleneck}</div>
            <div class="row-sb">
              <span class="pill ${bp.rag === 'On Track' ? 'ok' : 'warn'}">${bp.finish} · ${bp.variance}</span>
              <button type="button" class="btn pri" data-feature="SMW38" data-does="Load clean-room starter blueprint ${bp.name} into Simple Mode">Open Blueprint</button>
            </div>
          </div>`).join('')}
        </div>
      </div>
    </div>
  </div>
</div>`;

const smw07WizardBody = `${topBarStatic('Plan & Baseline from Scratch Wizard')}
<div class="smw-shell">
  <div class="smw-main sec-pad">
    <div class="new box-p" data-feature="SMW39">
      <div class="row-sb">
        <span><span class="newtag" data-feature="SMW39">NEW · SMW39</span><b>Step 2 of 3 — Configure Phases, Working Calendar &amp; Crew Limits</b></span>
        <span class="pill acc">Blueprint: MeuPredio Commercial Fit-Out &amp; MEP</span>
      </div>
      <div class="grid3">
        <div class="kpi-box"><span>Project Start Date</span><b>01-Jun-26</b><small>Target Finish: 08-Nov-26</small></div>
        <div class="kpi-box"><span>Default Working Calendar</span>
          <select class="btn" data-feature="SMW40" data-does="Select working calendar 5d Standard, 6d Site OT, or 24-7 Shift" aria-label="Working Calendar">
            <option>5-Day Standard (Mon-Fri)</option>
            <option>6-Day Site Overtime (Mon-Sat)</option>
            <option>24/7 Turnaround / Offshore</option>
          </select>
          <small>Per-phase override supported in Gantt</small>
        </div>
        <div class="kpi-box"><span>Rust CPM Preview</span><b>14-Nov-26</b><small>+6d vs target · 1 crew peak</small></div>
      </div>
      <div class="row-sb">
        <span class="txt-m">Calendar changes recalculate critical path through Rust WASM CPM immediately.</span>
        <span class="row-g">
          <button type="button" class="btn" data-feature="SMW40" data-does="Assign 6-day site calendar to MEP Rough-In phase">Switch MEP Phase to 6-Day</button>
          <button type="button" class="btn pri" data-feature="SMW41" data-does="Verify critical path via Rust CPM and lock Baseline BL1">Verify CPM &amp; Lock Baseline</button>
        </span>
      </div>
    </div>
    <div class="part box-s" data-feature="SMW42">
      <div class="row-sb">
        <span><span class="parttag" data-feature="SMW42">PARTIAL · SMW42</span><b>Persisted Snapshot Checkpoint:</b> v2 Baseline Lock (38 acts · 18 KB JSON stored in localStorage, survives reload)</span>
        <button type="button" class="btn" data-feature="SMW42" data-does="Restore persisted snapshot payload after reload">Restore v2</button>
      </div>
    </div>
  </div>
</div>`;

const smw07MenuBody = `${topBarStatic('Workflows Quick-Jump Menu')}
<div class="smw-shell">
  <div class="smw-main sec-pad">
    <div class="new box-s w-440" data-feature="SMW43">
      <div><span class="newtag" data-feature="SMW43">NEW · SMW43</span><b>Workflows Quick-Jump (Always 1 Click Away)</b></div>
      ${SAMPLE_REAL_WORK.workflows.map((w) => `<button type="button" class="pb-chip" data-feature="SMW43" data-does="Jump directly to ${w.title} from top bar">
        <span><b>${w.title}</b> · <span class="pill acc">${w.badge}</span></span>
        <small>${w.sub}</small>
      </button>`).join('')}
    </div>
  </div>
</div>`;

// ============================================================================
// BOARD SMW-08 (S08): Guided Weekly Site Progress Update & 2W/3W/6W Look-Ahead
// ============================================================================
const smw08UpdateBody = `${topBarStatic('F218 · Weekly Site Progress Update')}
<div class="smw-shell">
  <div class="smw-main">
    <div class="smw-tabs">
      <span class="smw-tab">Home</span>
      <span class="smw-tab">Gantt</span>
      <button type="button" class="smw-tab on" data-feature="SMW44" data-does="View Weekly Site Progress Update tab">Progress Update</button>
      <span class="smw-tab">Reports</span>
      <div class="smw-tab-r">
        <button type="button" class="btn" data-feature="SMW50" data-does="Open Weekly Progress Update in Full Mode as permanent window F218">Open in Full (F218)</button>
      </div>
    </div>
    <div class="gt-tb">
      <span class="newtag" data-feature="SMW44">NEW · SMW44</span>
      <span>Data Date: <b>${SAMPLE_REAL_WORK.progressPeriod.prevDD}</b> → <b>${SAMPLE_REAL_WORK.progressPeriod.nextDD}</b></span>
      <button type="button" class="btn pri" data-feature="SMW44" data-does="Advance Data Date by 7 days to next Friday">+7d Next Week</button>
      <button type="button" class="btn" data-feature="SMW46" data-does="Mark un-flagged active tasks as on-track to the new Data Date">Mark On-Track</button>
      <button type="button" class="btn on ml-auto" data-feature="SMW47" data-does="Run Rust CPM and highlight slipped critical tasks vs Baseline">Recalculate Slip (F9)</button>
    </div>
    <div class="sec-pad">
      <div class="new box-s" data-feature="SMW45">
        <div><span class="newtag" data-feature="SMW45">NEW · SMW45</span><b>Active &amp; Due-This-Week Tasks (${SAMPLE_REAL_WORK.progressPeriod.dueCount} tasks · ${SAMPLE_REAL_WORK.progressPeriod.slippedCount} slipped vs BL)</b></div>
        <table class="idx-tbl">
          <thead><tr><th>ID</th><th>Activity</th><th>Status</th><th>Actual Start</th><th>Rem Dur</th><th>% Comp</th><th>BL Var</th></tr></thead>
          <tbody>
            ${SAMPLE_REAL_WORK.progressPeriod.rows.map((r) => `<tr>
              <td><b>${r.id}</b></td>
              <td>${r.name}</td>
              <td><span class="pill ${r.status === 'Behind' ? 'bad' : r.status === 'Due Start' ? 'warn' : 'ok'}">${r.status}</span></td>
              <td>${r.as}</td>
              <td><input class="btn w-52" value="${r.rem}" aria-label="Remaining duration ${r.id}" data-feature="SMW45" data-does="Edit remaining duration for ${r.id}" /></td>
              <td>${r.pct}</td>
              <td><span class="pill ${r.blVar === '0d' ? 'ok' : 'bad'}">${r.blVar}</span></td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>
      <div class="new box-w" data-feature="SMW47">
        <span><span class="newtag" data-feature="SMW47">NEW · SMW47</span><b>Slipped Critical Drivers:</b> A2010 Topside Welding (+11d vs BL, driven by A1020 Rigging Design +4d). Sailaway M2040 pushed to 10-Aug-26.</span>
        <button type="button" class="btn warn" data-feature="SMW47" data-does="Open slipped critical driver in What-If Recovery Lab">Recover Slip →</button>
      </div>
    </div>
  </div>
</div>`;

const smw08LookaheadBody = `${topBarStatic('F218 · 2W / 3W / 6W Field Look-Ahead')}
<div class="smw-shell">
  <div class="smw-main sec-pad">
    <div class="part box-s" data-feature="SMW48">
      <div class="row-sb">
        <span class="row-g">
          <span class="parttag" data-feature="SMW48">PARTIAL · SMW48</span>
          <b>Field Look-Ahead Schedule</b>
          <span class="seg">
            <button type="button" class="sb" data-feature="SMW48" data-does="Filter Field Look-Ahead to 2 weeks">2W</button>
            <button type="button" class="sb on" data-feature="SMW48" data-does="Filter Field Look-Ahead to 3 weeks">3W</button>
            <button type="button" class="sb" data-feature="SMW48" data-does="Filter Field Look-Ahead to 6 weeks">6W</button>
          </span>
          <button type="button" class="btn" data-feature="SMW48" data-does="Group Field Look-Ahead by Crew or Phase">Group: Crew/Trade ▾</button>
        </span>
        <span class="row-g">
          <button type="button" class="btn on" data-feature="SMW49" data-does="Copy 3-Week Look-Ahead as TSV for Excel with plain-HTTP fallback">Copy for Excel</button>
          <button type="button" class="btn pri" data-feature="SMW49" data-does="Download 3-Week Field Look-Ahead Excel workbook">Download .xlsx</button>
        </span>
      </div>
      <table class="idx-tbl">
        <thead><tr><th>ID</th><th>Activity</th><th>Crew / Trade</th><th>Start</th><th>Finish</th><th>Float</th><th>Readiness</th></tr></thead>
        <tbody>
          ${SAMPLE_REAL_WORK.progressPeriod.lookahead3w.map((r) => `<tr>
            <td><b>${r.id}</b></td><td>${r.name}</td><td><span class="pill acc">${r.crew}</span></td><td>${r.start}</td><td>${r.finish}</td><td>${r.tf}</td><td>${r.state}</td>
          </tr>`).join('')}
        </tbody>
      </table>
    </div>
  </div>
</div>`;

const smw08OutOfSeqBody = `${topBarStatic('F218 · Out-of-Sequence & On-Track Guard')}
<div class="smw-shell">
  <div class="smw-main sec-pad">
    <div class="new box-b" data-feature="SMW46">
      <span><span class="newtag" data-feature="SMW46">NEW · SMW46</span><b>Out-of-Sequence Alert:</b> A2020 (Piping Hydrotest) has actual progress logged while predecessor A2010 (Topside Welding) is still 38% complete.</span>
      <button type="button" class="btn bad" data-feature="SMW46" data-does="Inspect out-of-sequence predecessor in Simple Gantt">Fix Logic Link</button>
    </div>
  </div>
</div>`;

// ============================================================================
// BOARD SMW-09 (S09): Recovery / What-If Lab & Change Order Delay Impact (TIA)
// ============================================================================
const smw09RecoveryBody = `${topBarStatic('F219 · Recovery & What-If Lab (Sandboxed)')}
<div class="smw-shell">
  <div class="smw-main">
    <div class="smw-tabs">
      <span class="smw-tab">Home</span>
      <span class="smw-tab">Gantt</span>
      <button type="button" class="smw-tab on" data-feature="SMW51" data-does="Switch to Recovery and What-If Sandbox mode">Recovery Lab</button>
      <button type="button" class="smw-tab" data-feature="SMW54" data-does="Switch to Change Order Delay Impact TIA mode">Delay Impact (TIA)</button>
      <div class="smw-tab-r">
        <button type="button" class="btn" data-feature="SMW57" data-does="Open What-If Recovery and TIA in Full Mode as permanent window F219">Open in Full (F219)</button>
      </div>
    </div>
    <div class="sec-pad">
      <div class="new box-p" data-feature="SMW51">
        <div class="row-sb">
          <span><span class="newtag" data-feature="SMW51">NEW · SMW51</span><b>Sandboxed Recovery Test — Live Schedule Untouched Until Apply</b></span>
          <span class="pill acc">Target: ${SAMPLE_REAL_WORK.whatIfRecovery.targetAct}</span>
        </div>
        <div class="grid4">
          <div class="kpi-box"><span>Current Finish</span><b>${SAMPLE_REAL_WORK.whatIfRecovery.finishBefore}</b><small>+11d vs BL</small></div>
          <div class="kpi-box"><span>What-If Finish</span><b>${SAMPLE_REAL_WORK.whatIfRecovery.finishAfter}</b><small>${SAMPLE_REAL_WORK.whatIfRecovery.daysSaved}</small></div>
          <div class="kpi-box"><span>Est. Cost Delta</span><b>${SAMPLE_REAL_WORK.whatIfRecovery.costDelta}</b><small>Overtime + 6d shift</small></div>
          <div class="kpi-box"><span>Welding Crew Peak</span><b>${SAMPLE_REAL_WORK.whatIfRecovery.peakAfter}</b><small>Was ${SAMPLE_REAL_WORK.whatIfRecovery.peakBefore}</small></div>
        </div>
        <div class="grid2">
          ${SAMPLE_REAL_WORK.whatIfRecovery.levers.map((lv) => `<button type="button" class="pb-chip" data-feature="SMW52" data-does="Toggle recovery lever ${lv.label} in Rust CPM sandbox">
            <span><b>${lv.label}</b></span>
            <small>${lv.impact}</small>
          </button>`).join('')}
        </div>
      </div>
      <div class="new box-s" data-feature="SMW53">
        <div class="row-sb">
          <span><span class="newtag" data-feature="SMW53">NEW · SMW53</span><b>Rust CPM Verdict:</b> Recovers 10 of 11 slipped days (Finish 29-Dec-26 to 19-Dec-26) with 0 crew overloads.</span>
          <span class="row-g">
            <button type="button" class="btn" data-feature="SMW53" data-does="Discard sandboxed recovery scenario with zero changes">Discard</button>
            <button type="button" class="btn pri" data-feature="SMW53" data-does="Apply recovery levers to live schedule with undo snapshot">Apply to Schedule</button>
          </span>
        </div>
      </div>
    </div>
  </div>
</div>`;

const smw09TiaBody = `${topBarStatic('F219 · Change Order / Delay Impact Check (Simple TIA)')}
<div class="smw-shell">
  <div class="smw-main sec-pad">
    <div class="part box-p" data-feature="SMW54">
      <div class="row-sb">
        <span><span class="parttag" data-feature="SMW54">PARTIAL · SMW54</span><b>Insert Named Change / Delay Event</b></span>
        <span class="pill bad">${SAMPLE_REAL_WORK.simpleTia.netImpact}</span>
      </div>
      <div class="grid3">
        <div class="kpi-box"><span>Event ID &amp; Title</span><b>${SAMPLE_REAL_WORK.simpleTia.eventId}</b><small>${SAMPLE_REAL_WORK.simpleTia.eventName}</small></div>
        <div class="kpi-box"><span>Linked Impacted Work</span><b>2 Activities</b><small>${SAMPLE_REAL_WORK.simpleTia.linkedTo}</small></div>
        <div class="kpi-box"><span>Project Finish Impact</span><b>${SAMPLE_REAL_WORK.simpleTia.finishAfter}</b><small>Was ${SAMPLE_REAL_WORK.simpleTia.finishBefore}</small></div>
      </div>
    </div>
    <div class="new box-s" data-feature="SMW55">
      <div class="row-sb">
        <span><span class="newtag" data-feature="SMW55">NEW · SMW55</span><b>Rust CPM Milestone Impact Table (Baseline vs Pre-Event vs Post-Event)</b></span>
        <span class="row-g">
          <button type="button" class="btn on" data-feature="SMW56" data-does="Export 1-page Change Order Delay Impact Summary HTML or PDF">Export 1-Page Summary</button>
          <button type="button" class="btn pri" data-feature="SMW56" data-does="Keep delay event in live schedule with undo snapshot">Keep Event</button>
        </span>
      </div>
      <table class="idx-tbl">
        <thead><tr><th>Milestone</th><th>Description</th><th>Baseline</th><th>Pre-Event</th><th>Post-Event</th><th>Impact</th></tr></thead>
        <tbody>
          ${SAMPLE_REAL_WORK.simpleTia.milestones.map((m) => `<tr>
            <td><b>${m.id}</b></td><td>${m.name}</td><td>${m.bl}</td><td>${m.pre}</td><td><b>${m.post}</b></td><td><span class="pill bad">${m.push}</span></td>
          </tr>`).join('')}
        </tbody>
      </table>
    </div>
  </div>
</div>`;

const smw09EmptyBody = `${topBarStatic('F219 · Clean Schedule — Zero Slip to Recover')}
<div class="smw-shell">
  <div class="smw-main sec-pad">
    <div class="pop-panel">
      <b>Schedule is On Track (0d variance vs Baseline)</b>
      <div class="txt-m">Select any activity to test proactive acceleration or switch to Delay Impact (TIA) to evaluate a proposed variation order.</div>
      <div class="row-g">
        <button type="button" class="btn pri" data-feature="SMW54" data-does="Start a new Change Order Delay Impact check">Test Delay Event (TIA)</button>
      </div>
    </div>
  </div>
</div>`;

// ============================================================================
// BOARD SMW-10 (S10): Crew Overload Mitigation & 1-Page Boss/Client Status Pack
// ============================================================================
const smw10CrewBody = `${topBarStatic('Simple Resources · Plain-English Crew Check & Mitigation')}
<div class="smw-shell">
  <div class="smw-main sec-pad">
    <div class="new box-b" data-feature="SMW59">
      <span><span class="newtag" data-feature="SMW59">NEW · SMW59</span><b>Bottleneck Alert:</b> ${SAMPLE_REAL_WORK.crewMitigation.alert}</span>
      <span class="pill bad">150% Peak</span>
    </div>
    <div class="grid2">
      <div class="part box-s" data-feature="SMW58">
        <div><span class="parttag" data-feature="SMW58">PARTIAL · SMW58</span><b>Calendar-Week Demand Histogram (WELD-CRW · Cap 12/d)</b></div>
        <div class="hist">
          <div class="hist-limit">Limit 12/d</div>
          ${SAMPLE_REAL_WORK.crewMitigation.weeks.map((w) => `<div class="hist-col">
            <div class="hist-bar ${w.over ? 'over' : ''}" style="height:${Math.round((w.val / 20) * 100)}%"></div>
            <span class="hist-lbl">${w.wk}</span>
          </div>`).join('')}
        </div>
      </div>
      <div class="new box-p" data-feature="SMW60">
        <div><span class="newtag" data-feature="SMW60">NEW · SMW60</span><b>Mitigation Trade-Off: Add Crew vs Level Schedule</b></div>
        <div class="pop-panel">
          <b>Option A — ${SAMPLE_REAL_WORK.crewMitigation.optionAddCrew.label}</b>
          <div class="txt-m">${SAMPLE_REAL_WORK.crewMitigation.optionAddCrew.finish} · ${SAMPLE_REAL_WORK.crewMitigation.optionAddCrew.overloads} · ${SAMPLE_REAL_WORK.crewMitigation.optionAddCrew.cost}</div>
          <button type="button" class="btn" data-feature="SMW60" data-does="Apply crew capacity increase to resolve overload with zero finish slip">Apply +6 Crew</button>
        </div>
        <div class="pop-panel">
          <b>Option B — ${SAMPLE_REAL_WORK.crewMitigation.optionLevel.label}</b>
          <div class="txt-m">${SAMPLE_REAL_WORK.crewMitigation.optionLevel.finish} · ${SAMPLE_REAL_WORK.crewMitigation.optionLevel.overloads} · ${SAMPLE_REAL_WORK.crewMitigation.optionLevel.cost}</div>
          <button type="button" class="btn pri" data-feature="SMW60" data-does="Preview WASM leveled schedule in Now vs Levelled diff">Preview Levelled</button>
        </div>
      </div>
    </div>
  </div>
</div>`;

const smw10PackBody = `${topBarStatic('Simple Reports · 1-Page Boss / Client Weekly Status Pack')}
<div class="smw-shell">
  <div class="smw-main sec-pad">
    <div class="part box-s" data-feature="SMW61">
      <div class="row-sb">
        <span><span class="parttag" data-feature="SMW61">PARTIAL · SMW61</span><b>${SAMPLE_EPCI.name} — Weekly Status Pack (DD ${SAMPLE_EPCI.dataDateDisplay})</b> <span class="pill warn">${SAMPLE_REAL_WORK.statusPack.rag}</span></span>
        <span class="row-g">
          <button type="button" class="btn on" data-feature="SMW63" data-does="Copy 1-page Status Summary for Email or Excel with plain-HTTP fallback">Copy for Email/Excel</button>
          <button type="button" class="btn pri" data-feature="SMW63" data-does="Print or save 1-page Boss and Client Status Pack as PDF">Print / PDF</button>
          <button type="button" class="btn" data-feature="SMW64" data-does="Open F217 Schedule Chat and F206 Playbooks pre-seeded with Simple Mode context">Ask Skedy (F217)</button>
        </span>
      </div>
      <div class="grid2">
        <div class="pop-panel">
          <b>Top 3 Risks &amp; Delays</b>
          ${SAMPLE_REAL_WORK.statusPack.topRisks.map((rk) => `<div class="txt-2">• ${rk}</div>`).join('')}
        </div>
        <div class="new box-p" data-feature="SMW62">
          <div><span class="newtag" data-feature="SMW62">NEW · SMW62</span><b>S-Curve Snapshot &amp; Key Milestones Variance</b></div>
          <table class="idx-tbl">
            <thead><tr><th>Milestone</th><th>BL</th><th>Forecast</th><th>Var</th></tr></thead>
            <tbody>
              ${SAMPLE_REAL_WORK.simpleTia.milestones.map((m) => `<tr><td><b>${m.id}</b> ${m.name}</td><td>${m.bl}</td><td>${m.pre}</td><td><span class="pill bad">+11d</span></td></tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </div>
</div>`;

const smw10SkedyBridgeBody = `${topBarStatic('Simple Mode → F217 Schedule Chat & F206 Playbooks Bridge')}
<div class="smw-shell">
  <div class="smw-main sec-pad">
    <div class="new box-p" data-feature="SMW64">
      <div class="row-sb">
        <span><span class="newtag" data-feature="SMW64">NEW · SMW64</span><b>Direct AI Bridge:</b> Passes active Simple Mode project, Data Date (${SAMPLE_EPCI.dataDateDisplay}), and top 3 risks straight into F217 Schedule Chat or F206 29+ Playbooks.</span>
        <span class="row-g">
          <button type="button" class="btn pri" data-feature="SMW64" data-does="Launch F217 Schedule Chat with current Simple Mode summary">Open F217 Chat</button>
          <button type="button" class="btn" data-feature="SMW64" data-does="Open F206 Skills Playbooks library">Open F206 Playbooks</button>
        </span>
      </div>
    </div>
  </div>
</div>`;

export const BOARDS_P3 = [
  {
    code: 'SMW-07',
    screen: 'S07',
    file: 'SMW-07-home-blueprints.dc.html',
    eyebrow: 'REAL-WORK HOME · 4 BLUEPRINTS · PLAN WIZARD',
    title: 'Simple Mode Real-Work Home, Blueprint Picker & Plan-from-Scratch',
    waveClass: 'w1',
    waveLabel: 'PHASE 2 · WAVE A',
    extendsText: 'SimpleWorkbench.jsx, SimpleTopBar.jsx, demoEpciTi.js',
    livesIn: 'app/src/views/simple/SimpleHomeTab.jsx + app/src/data/simpleBlueprints.js',
    beforeImg: 'before-smw07-home.png',
    beforeCommit: 'ce4d25cad',
    beforeCaption: 'Today Simple Mode opens directly into a raw Gantt grid with only 1 deep demo (epci-ti) and a 2-row New Project stub.',
    notesHtml: `<div class="note pn"><b>PARTIAL · SMW38 · Starter Blueprints:</b> Exists: demoEpciTi.js provides 1 deep EPCI demo plus 3 shallow legacy demos. Missing: 3 deep clean-room blueprints (MeuPredio Fit-Out, 21-Day Plant Turnaround, Apex ERP Go-Live) with real shift calendars and crew bottlenecks.</div>
    <div class="note pn"><b>PARTIAL · SMW42 · Snapshot Reload:</b> Exists: SimpleWorkbench.jsx creates in-memory snapshots. Missing: line 207 strips data: undefined before localStorage write; Wave A persists compact JSON payloads so reload restore works.</div>`,
    mustShow: [
      '6 guided real-work workflow launcher cards inside Simple Home.',
      '4 deep clean-room industry blueprints with real WBS, calendars, crew limits, and baselines.',
      'Plan & Baseline from Scratch wizard with calendar picker (5d / 6d / 24-7) and 1-click CPM check + Baseline lock.',
      'Persisted snapshots surviving reload and a compact Workflows quick-jump menu.',
    ],
    motion: [
      ['Blueprint Select', 'Loads real Rust CPM + overloads in < 150ms'],
      ['Wizard Step', 'Instant horizontal step swap (120ms)'],
      ['Workflows Menu', 'Popover anchors below top bar with Escape close'],
    ],
    stories: [
      { id: 'SMW37', prdId: 'SMW-37', status: 'new', summary: 'Simple Mode Real-Work Home & 6 Guided Workflow Launcher Cards.', location: 'SimpleHomeTab.jsx', does: 'Launches any of the 6 day-to-day real-work workflows directly in Simple Mode', accept: 'All 6 workflow cards render and open their target tab in 1 click.' },
      { id: 'SMW38', prdId: 'SMW-38', status: 'partial', summary: '4 Deep Clean-Room Industry Starter Blueprints (EPCI, MeuPredio Fit-Out, Turnaround, ERP Go-Live).', exists: 'demoEpciTi.js provides 1 deep EPCI demo plus 3 shallow legacy demos', missing: '3 new deep clean-room blueprints (34-38 acts each) with realistic shift calendars & bottlenecks', location: 'app/src/data/simpleBlueprints.js', does: 'Loads 4 realistic clean-room multi-phase schedules', accept: 'Each blueprint passes Rust CPM, has real overloads, and zero client names.' },
      { id: 'SMW39', prdId: 'SMW-39', status: 'new', summary: 'Guided Plan & Baseline from Scratch Wizard replacing the 2-row New Project stub.', location: 'SimpleHomeTab.jsx', does: 'Configures start date, target finish, phases, calendar, and crew limits', accept: 'Completing the wizard creates a multi-phase project with valid logic.' },
      { id: 'SMW40', prdId: 'SMW-40', status: 'new', summary: 'Inline Calendar Picker (5d / 6d / 24-7 / Cutover) in Wizard and Simple Gantt.', location: 'SimpleGanttTab.jsx + SimpleHomeTab.jsx', does: 'Assigns working calendar per project or phase and recomputes CPM', accept: 'Switching 5d to 6d updates finish date via Rust CPM immediately.' },
      { id: 'SMW41', prdId: 'SMW-41', status: 'new', summary: '1-Click Auto Critical Path Check & Lock Baseline step inside Plan Wizard.', location: 'SimpleHomeTab.jsx', does: 'Verifies critical path vs Target Finish and locks BL1', accept: 'Baseline bars and variance strip activate immediately after Lock.' },
      { id: 'SMW42', prdId: 'SMW-42', status: 'partial', summary: 'Fix persisted Snapshot storage so snapshots restore cleanly across page reloads.', exists: 'SimpleWorkbench.jsx:196-217 creates in-memory snapshots', missing: 'Line 207 strips data: undefined before writing localStorage', location: 'SimpleWorkbench.jsx', does: 'Persists compact snapshot payloads and restores them after reload', accept: 'Reloading browser and clicking Restore brings back exact activity count & dates.' },
      { id: 'SMW43', prdId: 'SMW-43', status: 'new', summary: 'Compact Top-Bar Workflows Quick-Jump menu reachable from any Simple Mode tab.', location: 'SimpleTopBar.jsx', does: 'Jumps directly to any of the 6 real-work workflows without returning to Home', accept: 'Clicking any menu item activates the workflow tab in 1 click.' },
    ],
    where: [
      ['Home & Wizard', 'app/src/views/simple/SimpleHomeTab.jsx'],
      ['Blueprints', 'app/src/data/simpleBlueprints.js'],
      ['Top Bar', 'app/src/views/simple/SimpleTopBar.jsx'],
    ],
    states: [
      { id: 'before', label: 'Before', entry: 'Open Simple Mode on ce4d25cad', data: 'before-smw07-home.png' },
      { id: 'after', label: 'After · Home & Blueprints', entry: 'Click Home tab in Simple Mode', data: 'sample-real-work.js -> blueprints + workflows', bodyHtml: smw07HomeBody },
      { id: 'wizard', label: 'Plan Wizard', entry: 'Home -> click Plan from Scratch', data: 'sample-real-work.js -> blueprints[1]', bodyHtml: smw07WizardBody },
      { id: 'menu', label: 'Workflows Menu', entry: 'Top bar -> click Workflows ▾', data: 'sample-real-work.js -> workflows', bodyHtml: smw07MenuBody },
    ],
  },
  {
    code: 'SMW-08',
    screen: 'S08',
    file: 'SMW-08-weekly-progress-lookahead.dc.html',
    eyebrow: 'F218 · WEEKLY PROGRESS UPDATE · 2W/3W/6W LOOK-AHEAD',
    title: 'Guided Weekly Site Progress Update & Field Look-Ahead',
    waveClass: 'w2',
    waveLabel: 'PHASE 2 · WAVE B',
    extendsText: 'SimpleWorkbench.jsx, simplePlaybooks.js, simpleBrief.js',
    livesIn: 'app/src/views/simple/SimpleProgressTab.jsx + app/src/workspace/windows/F218Window.jsx',
    beforeImg: 'before-smw08-progress.png',
    beforeCommit: 'ce4d25cad',
    beforeCaption: 'Today Simple Mode has no Data Date advance control and pb-prog blindly rolls % complete on a static date.',
    notesHtml: `<div class="note pn"><b>PARTIAL · SMW48 · Field Look-Ahead:</b> Exists: SimpleReportsTab.jsx supports 2W/3W/4W ungrouped list. Missing: 6W (42d) horizon, Crew/Trade grouping, and inline Copy for Excel inside Weekly Progress Update (F218).</div>
    <div class="note"><b>Permanent screen F218:</b> Clicking Open in Full opens F218 as a floatable workspace window with favourite star and r=F218 URL persistence.</div>`,
    mustShow: [
      'Data Date Advance control (+7d Next Week / custom date picker).',
      'Active & Due-This-Week statusing table with inline Remaining Duration & % Complete.',
      'Mark On-Track bulk helper plus Out-of-Sequence and Slipped Critical Driver alerts.',
      '2W / 3W / 6W Field Look-Ahead grouped by Crew or Phase with Copy for Excel & .xlsx export.',
    ],
    motion: [
      ['Advance DD', 'Re-filters active queue and runs Rust CPM (< 80ms)'],
      ['Copy Excel', 'Copies TSV with plain-HTTP textarea fallback + toast'],
      ['F218 Handoff', 'Switches to Full Mode with F218 window focused'],
    ],
    stories: [
      { id: 'SMW44', prdId: 'SMW-44', status: 'new', summary: 'Interactive Data Date Advance control (+7d Next Week / date picker) in Progress Update & Gantt.', location: 'SimpleProgressTab.jsx', does: 'Advances project.dataDate and refreshes active/due task queue', accept: 'Advancing +7d updates Health Strip Data Date and recomputes CPM.' },
      { id: 'SMW45', prdId: 'SMW-45', status: 'new', summary: 'Guided Active & Due-This-Week statusing table (Actual Start, Actual Finish, Remaining Duration, % Complete).', location: 'SimpleProgressTab.jsx + simpleProgress.js', does: 'Commits field progress edits with undo snapshot', accept: 'Editing remaining duration updates finish forecast immediately.' },
      { id: 'SMW46', prdId: 'SMW-46', status: 'new', summary: '1-Click Mark On-Track bulk helper plus automatic Behind Schedule and Out-of-Sequence badges.', location: 'simpleProgress.js', does: 'Flags out-of-sequence progress and bulk-updates on-track work', accept: 'Out-of-sequence task displays warning banner with Fix Logic action.' },
      { id: 'SMW47', prdId: 'SMW-47', status: 'new', summary: 'Live Rust CPM Slipped Critical & Near-Critical Driver highlight vs Baseline.', location: 'SimpleProgressTab.jsx', does: 'Lists tasks that slipped vs BL with driving predecessor and Recover Slip jump', accept: 'Slip callout matches exact Rust CPM variance days.' },
      { id: 'SMW48', prdId: 'SMW-48', status: 'partial', summary: 'Interactive 2W / 3W / 6W Field Look-Ahead grouped by Phase/WBS or Crew/Trade.', exists: 'SimpleReportsTab.jsx supports 2W/3W/4W ungrouped list', missing: '6W (42d) horizon, Crew/Trade grouping, and inline readiness status inside Progress flow', location: 'SimpleProgressTab.jsx + simpleProgress.js', does: 'Filters upcoming work by 14d/21d/42d and groups by crew or WBS', accept: 'Switching 2W/3W/6W updates row counts accurately from Data Date.' },
      { id: 'SMW49', prdId: 'SMW-49', status: 'new', summary: '1-Click Copy Look-Ahead for Excel (TSV clipboard with plain-HTTP textarea fallback) + .xlsx/PDF.', location: 'SimpleProgressTab.jsx', does: 'Copies tab-separated Look-Ahead table ready to paste into Excel', accept: 'Works on plain HTTP origins with 0 console errors.' },
      { id: 'SMW50', prdId: 'SMW-50', status: 'new', summary: 'Permanent workspace window F218 (Simple Workflows & Progress Update) with float, star, and r=F218.', location: 'features/F218.js + windows/F218Window.jsx + fid-lock.json', does: 'Provides direct Open in Full continuity for Weekly Progress Update', accept: 'test:fid-lock passes with F218 locked and r=F218 reopens it.' },
    ],
    where: [
      ['Pure Core', 'app/src/workspace/logic/simpleProgress.js'],
      ['Simple Tab', 'app/src/views/simple/SimpleProgressTab.jsx'],
      ['Full Window', 'app/src/workspace/windows/F218Window.jsx (F218)'],
    ],
    states: [
      { id: 'before', label: 'Before', entry: 'Open Simple Gantt on ce4d25cad', data: 'before-smw08-progress.png' },
      { id: 'after', label: 'After · Weekly Update', entry: 'Home -> Weekly Site Progress Update', data: 'sample-real-work.js -> progressPeriod', bodyHtml: smw08UpdateBody },
      { id: 'lookahead', label: '3W/6W Look-Ahead', entry: 'Progress Update -> Field Look-Ahead panel', data: 'sample-real-work.js -> progressPeriod.lookahead3w', bodyHtml: smw08LookaheadBody },
      { id: 'outofseq', label: 'Out-of-Sequence Alert', entry: 'Log progress on A2020 before A2010 finishes', data: 'sample-real-work.js -> progressPeriod.rows', bodyHtml: smw08OutOfSeqBody },
    ],
  },
  {
    code: 'SMW-09',
    screen: 'S09',
    file: 'SMW-09-whatif-recovery-tia.dc.html',
    eyebrow: 'F219 · WHAT-IF RECOVERY LAB · SIMPLE CHANGE ORDER TIA',
    title: 'Simple Recovery / What-If Lab & Change Order Delay Impact (TIA)',
    waveClass: 'w2',
    waveLabel: 'PHASE 2 · WAVE B',
    extendsText: 'SimpleWorkbench.jsx, simplePlaybooks.js, engineApi.js',
    livesIn: 'app/src/views/simple/SimpleWhatIfTab.jsx + app/src/workspace/windows/F219Window.jsx',
    beforeImg: 'before-smw09-whatif.png',
    beforeCommit: 'ce4d25cad',
    beforeCaption: 'Today pb-tia hardcodes +10d on critList[0] with no recovery levers, no event builder, and no milestone impact table.',
    notesHtml: `<div class="note pn"><b>PARTIAL · SMW54 · Simple TIA Builder:</b> Exists: pb-tia tests a hardcoded +10d slip on critList[0]. Missing: named delay event form (VO-04), multi-activity FS/SS link picker, milestone impact table, and 1-page export.</div>
    <div class="note"><b>Permanent screen F219:</b> Both Recovery Lab and Simple TIA execute on an isolated Rust CPM clone; Open in Full launches F219 with floating window, star, and r=F219.</div>`,
    mustShow: [
      '4 real recovery levers (Crash, Fast-Track SS+Lag, 6d/24-7 Calendar Shift, Level Crew) on any critical task.',
      'Before vs After Recovery Scorecard (Finish Date, Days Saved, Cost Delta, Peak Crew) + Apply/Discard.',
      'Named Change/Delay Event builder (VO-04, duration, link type/lag, impacted tasks).',
      'Rust CPM Milestone Impact Table + 1-Page Delay Impact Summary export.',
    ],
    motion: [
      ['Toggle Lever', 'Recomputes cloned Rust CPM in < 100ms and updates KPIs'],
      ['Apply / Keep', 'Commits with undo snapshot and shows Undo banner'],
      ['Export TIA', 'Generates printable 1-page HTML/PDF impact summary'],
    ],
    stories: [
      { id: 'SMW51', prdId: 'SMW-51', status: 'new', summary: 'Sandboxed Recovery & What-If Lab (F219) cloning app.project so live plan stays untouched until Apply.', location: 'SimpleWhatIfTab.jsx + simpleWhatIf.js', does: 'Runs multi-lever what-if scenarios on an isolated clone', accept: 'Discarding a scenario leaves live project byte-identical.' },
      { id: 'SMW52', prdId: 'SMW-52', status: 'new', summary: '4 Real Recovery Levers: Crash Duration, Fast-Track (SS+Lag), Calendar Shift (5d to 6d/24-7), Level Crew.', location: 'simpleWhatIf.js', does: 'Applies real schedule mutations on clone and validates cycle safety', accept: 'Each lever changes Rust CPM dates and cost delta deterministically.' },
      { id: 'SMW53', prdId: 'SMW-53', status: 'new', summary: 'Live Rust CPM Before vs After Recovery Scorecard with Undo-safe Apply and Discard.', location: 'SimpleWhatIfTab.jsx', does: 'Shows exact Finish Date, Days Saved, Cost Delta, and Crew Peak before commit', accept: 'Clicking Apply commits with undo snapshot; Undo restores original finish.' },
      { id: 'SMW54', prdId: 'SMW-54', status: 'partial', summary: 'Simple Change Order / Delay Impact (TIA) Event Builder (named event, duration, FS/SS+lag, impacted tasks).', exists: 'pb-tia tests a hardcoded +10d slip on critList[0]', missing: 'Interactive named delay event form with target activity picker and FS/SS lag selector', location: 'SimpleWhatIfTab.jsx + simpleWhatIf.js', does: 'Inserts a fragnet delay activity on clone and links to impacted tasks', accept: 'User can enter VO-04 (+12d) linked to A2010 and measure impact.' },
      { id: 'SMW55', prdId: 'SMW-55', status: 'new', summary: 'Exact Rust CPM Milestone & Project Impact Table (Baseline, Pre-Event, Post-Event, Days Pushed).', location: 'SimpleWhatIfTab.jsx', does: 'Compares every project milestone before and after the delay event', accept: 'Milestone push days match Rust CPM finish deltas 1:1.' },
      { id: 'SMW56', prdId: 'SMW-56', status: 'new', summary: '1-Click Export 1-Page Delay Impact Summary (HTML/PDF/Copy) + Keep Event / Discard.', location: 'SimpleWhatIfTab.jsx + simpleWhatIf.js', does: 'Exports clean 1-page client/claim impact summary without mutating schedule', accept: 'Exported HTML contains event metadata and exact milestone impact table.' },
      { id: 'SMW57', prdId: 'SMW-57', status: 'new', summary: 'Permanent workspace window F219 (What-If Recovery & Delay Impact) with float, star, and r=F219.', location: 'features/F219.js + windows/F219Window.jsx + fid-lock.json', does: 'Provides direct Open in Full continuity for What-If & TIA', accept: 'test:fid-lock passes with F219 locked and r=F219 reopens it.' },
    ],
    where: [
      ['Pure Core', 'app/src/workspace/logic/simpleWhatIf.js'],
      ['Simple Tab', 'app/src/views/simple/SimpleWhatIfTab.jsx'],
      ['Full Window', 'app/src/workspace/windows/F219Window.jsx (F219)'],
    ],
    states: [
      { id: 'before', label: 'Before', entry: 'Click What-If Delay / TIA in Skedy on ce4d25cad', data: 'before-smw09-whatif.png' },
      { id: 'after', label: 'After · Recovery Lab', entry: 'Home -> Fix Late Finish (What-If Recovery)', data: 'sample-real-work.js -> whatIfRecovery', bodyHtml: smw09RecoveryBody },
      { id: 'tia', label: 'Delay Impact (TIA)', entry: 'F219 -> click Delay Impact (TIA) tab', data: 'sample-real-work.js -> simpleTia', bodyHtml: smw09TiaBody },
      { id: 'empty', label: 'On-Track Empty State', entry: 'Open Recovery Lab on an on-track blueprint (erp-golive)', data: 'sample-real-work.js -> blueprints[3]', bodyHtml: smw09EmptyBody },
    ],
  },
  {
    code: 'SMW-10',
    screen: 'S10',
    file: 'SMW-10-crew-mitigation-status-pack.dc.html',
    eyebrow: 'CREW MITIGATION · 1-PAGE STATUS PACK · F217/F206 BRIDGE',
    title: 'Plain-English Crew Overload Resolution & 1-Page Boss/Client Status Pack',
    waveClass: 'w3',
    waveLabel: 'PHASE 2 · WAVE C',
    extendsText: 'SimpleResourcesTab.jsx, SimpleReportsTab.jsx, simpleBrief.js, F217, F206',
    livesIn: 'app/src/workspace/logic/simpleMitigation.js + SimpleResourcesTab.jsx + SimpleReportsTab.jsx',
    beforeImg: 'before-smw10-status.png',
    beforeCommit: 'ce4d25cad',
    beforeCaption: 'Today Resources uses abstract P1..P8 buckets and Reports shows a minimal table with no RAG badge, Top 3 Risks, S-curve, or F217 bridge.',
    notesHtml: `<div class="note pn"><b>PARTIAL · SMW58 · Calendar-Week Histogram:</b> Exists: SimpleResourcesTab.jsx renders 8 abstract P1..P8 buckets. Missing: real calendar week dates (Wk 1..Wk 8), plain-English bottleneck alert banner, and Add Crew vs Level trade-off compare.</div>
    <div class="note pn"><b>PARTIAL · SMW61 · 1-Page Status Pack:</b> Exists: SimpleReportsTab.jsx renders 4 KPI tiles and a critical list. Missing: RAG health badge, Top 3 Risks, Milestone Variance table, SVG S-Curve, Copy for Email/Excel, and Ask Skedy F217/F206 bridge.</div>`,
    mustShow: [
      'Real calendar-week resource histogram replacing abstract P1..P8 labels.',
      'Plain-English crew bottleneck alert banner with peak %, limit, week, and driving activities.',
      'Side-by-side Add +N Crew vs Level via WASM mitigation comparison before Apply/Undo.',
      '1-Page Boss/Client Status Pack (RAG, Top 3 Risks, Milestones Variance, S-Curve, Copy for Email/Excel, Ask Skedy F217/F206 bridge).',
    ],
    motion: [
      ['Mitigation Compare', 'Computes Add Crew vs WASM Level on clones in < 200ms'],
      ['Copy Summary', 'Copies formatted Email/Excel summary with plain-HTTP fallback'],
      ['Ask Skedy', 'Opens F217 Schedule Chat pre-seeded with active project context'],
    ],
    stories: [
      { id: 'SMW58', prdId: 'SMW-58', status: 'partial', summary: 'Real Calendar-Week Resource Histogram (Wk 1..Wk N with dates) replacing abstract P1..P8.', exists: 'SimpleResourcesTab.jsx renders 8 abstract P1..P8 buckets', missing: 'Real calendar week labels with start dates and click-to-filter concurrent tasks', location: 'simpleMitigation.js + SimpleResourcesTab.jsx', does: 'Maps daily demand onto real calendar weeks from project start', accept: 'Histogram labels display real week numbers and ISO dates.' },
      { id: 'SMW59', prdId: 'SMW-59', status: 'new', summary: 'Plain-English Crew & Equipment Bottleneck Alert Banner naming peak %, week, and driving tasks.', location: 'SimpleResourcesTab.jsx + simpleMitigation.js', does: 'Summarizes highest-severity crew overload in one plain-English sentence', accept: 'Alert text matches live peak demand, capacity, and driving activity IDs.' },
      { id: 'SMW60', prdId: 'SMW-60', status: 'new', summary: 'Side-by-Side Crew Mitigation Compare (Add +N Crew vs Level via WASM) with Finish & Cost delta.', location: 'simpleMitigation.js + SimpleResourcesTab.jsx', does: 'Compares hiring extra crew vs leveling finish slip before Apply/Undo', accept: 'Both options compute exact Rust CPM finish date and direct cost delta.' },
      { id: 'SMW61', prdId: 'SMW-61', status: 'partial', summary: 'Upgraded 1-Page Boss/Client Weekly Status Pack with RAG Health Badge & Top 3 Risks/Delays.', exists: 'SimpleReportsTab.jsx renders 4 KPI tiles and a critical list', missing: 'RAG Health badge (On Track/At Risk/Late) and plain-English Top 3 Risks/Delays', location: 'SimpleReportsTab.jsx + simpleBrief.js', does: 'Computes RAG status and top 3 schedule/crew risks from live CPM', accept: 'RAG badge updates automatically when variance crosses 0d / 10d thresholds.' },
      { id: 'SMW62', prdId: 'SMW-62', status: 'new', summary: 'Embedded Key Milestones Variance Table, 3-Week Look-Ahead Digest & Inline SVG S-Curve.', location: 'simpleBrief.js + SimpleReportsTab.jsx', does: 'Renders deterministic SVG Planned vs Earned S-Curve and milestone variance table', accept: 'SVG S-Curve and milestone table match live project BAC and CPM dates.' },
      { id: 'SMW63', prdId: 'SMW-63', status: 'new', summary: '1-Click Copy Status Summary for Email / Excel (plain-HTTP textarea fallback) + Print/PDF.', location: 'SimpleReportsTab.jsx', does: 'Copies clean executive digest to clipboard on HTTPS and plain HTTP origins', accept: 'Copy button succeeds with 0 errors on http://127.0.0.1.' },
      { id: 'SMW64', prdId: 'SMW-64', status: 'new', summary: '1-Click Ask Skedy Bridge launching F217 Schedule Chat & F206 29+ Playbooks with Simple Mode context.', location: 'SimpleReportsTab.jsx + SimpleWorkbench.jsx', does: 'Opens F217 Schedule Chat or F206 Playbooks pre-seeded with project & top risks', accept: 'Clicking Ask Skedy opens F217 with active project context intact.' },
    ],
    where: [
      ['Crew Mitigation', 'app/src/workspace/logic/simpleMitigation.js + SimpleResourcesTab.jsx'],
      ['Status Pack', 'app/src/analysis/reports/simpleBrief.js + SimpleReportsTab.jsx'],
      ['AI Bridge', 'F217 Schedule Chat + F206 Skills Playbooks'],
    ],
    states: [
      { id: 'before', label: 'Before', entry: 'Open Reports tab in Simple Mode on ce4d25cad', data: 'before-smw10-status.png' },
      { id: 'after', label: 'After · Status Pack', entry: 'Home -> Boss / Client 1-Page Status Pack', data: 'sample-real-work.js -> statusPack', bodyHtml: smw10PackBody },
      { id: 'crew', label: 'Crew Mitigation', entry: 'Home -> Check Crew & Crane Overload', data: 'sample-real-work.js -> crewMitigation', bodyHtml: smw10CrewBody },
      { id: 'bridge', label: 'Ask Skedy (F217/F206)', entry: 'Status Pack -> click Ask Skedy (F217)', data: 'sample-real-work.js -> statusPack', bodyHtml: smw10SkedyBridgeBody },
    ],
  },
];
