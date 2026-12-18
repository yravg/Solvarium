const rail = (activeIdx) => {
  const stages = [
    ['1 · Tender VBP', 'P75 Reserve +4.05d', 'ok'],
    ['2 · Baseline Lock', 'Vd $250k/d Locked', 'ok'],
    ['3 · Fever & NPV', 'Buffer 62% Watch', 'warn'],
    ['4 · pDRAG & RL', 'Top ΔVi $1.75M', 'acc'],
    ['5 · COD / RFSU', '14/16 Subsystems', 'warn'],
    ['6 · Handover', 'Cited [1]..[6]', 'ok'],
  ];
  return `<div class="rail6">${stages.map(([t, sub, st], i) =>
    `<div class="stg ${i === activeIdx ? 'on' : ''}"><b>${t}</b><small>${sub} · ${st.toUpperCase()}</small></div>`
  ).join('')}</div>`;
};

const FEVER_AND_NPV_SVG = `<div class="grid3">
  <div class="panel new" data-feature="SDV10">
    <span class="newtag">NEW · SDV10 · SDPM FEVER CHART</span>
    <div class="ptitle"><span>Buffer Fever Chart (U01..U05)</span><span>62% Watch</span></div>
    <svg class="viz" viewBox="0 0 310 175" role="img" aria-label="SDPM Fever Chart">
      <polygon points="32,148 296,148 296,90 32,126" fill="#ECF8F0" stroke="#BBE3C8"/>
      <polygon points="32,126 296,90 296,38 32,102" fill="#FDF6E3" stroke="#E8C97A"/>
      <polygon points="32,102 296,38 296,14 32,14" fill="#FDECEC" stroke="#F5C2C2"/>
      <line x1="32" y1="14" x2="32" y2="148" stroke="#525252" stroke-width="1"/>
      <line x1="32" y1="148" x2="296" y2="148" stroke="#525252" stroke-width="1"/>
      <polyline fill="none" stroke="#1B2A4A" stroke-width="2.4" points="48,142 98,131 154,114 210,88 258,72"/>
      <circle cx="48" cy="142" r="3.8" fill="#166534"/><circle cx="98" cy="131" r="3.8" fill="#166534"/>
      <circle cx="154" cy="114" r="3.8" fill="#734400"/><circle cx="210" cy="88" r="3.8" fill="#734400"/>
      <circle cx="258" cy="72" r="4.8" fill="#B91C1C"/>
      <text x="245" y="64" font-size="10" font-weight="700" fill="#171717">U05 (62%)</text>
      <text x="95" y="166" font-size="10" fill="#525252">% Critical Scope Completed (0% → 100%)</text>
    </svg>
  </div>
  <div class="panel new" data-feature="SDV03">
    <span class="newtag">NEW · SDV03 · NPV PROBABILITY CURVE</span>
    <div class="ptitle"><span>Project Value (NPV) Distribution</span><span>E[V] $18.12M</span></div>
    <svg class="viz" viewBox="0 0 310 175" role="img" aria-label="Project Value NPV Distribution">
      <path d="M 32 146 C 72 145, 102 122, 138 68 C 162 32, 184 32, 208 72 C 240 124, 266 145, 296 146 L 296 148 L 32 148 Z" fill="rgba(10,116,115,0.14)" stroke="#075E5D" stroke-width="2.2"/>
      <line x1="138" y1="26" x2="138" y2="148" stroke="#734400" stroke-dasharray="4 3" stroke-width="1.5"/>
      <line x1="173" y1="20" x2="173" y2="148" stroke="#075E5D" stroke-width="2"/>
      <text x="86" y="42" font-size="10" font-weight="700" fill="#734400">P80 $16.9M</text>
      <text x="178" y="34" font-size="10" font-weight="700" fill="#075E5D">P50 $18.4M</text>
      <line x1="32" y1="148" x2="296" y2="148" stroke="#525252" stroke-width="1"/>
      <text x="88" y="166" font-size="10" fill="#525252">Project Value V(π) · One Economic Reality</text>
    </svg>
  </div>
  <div class="panel new" data-feature="SDV01">
    <span class="newtag">NEW · SDV01 · VALUE CREATION NEEDLE</span>
    <div class="ptitle"><span>Value Creation vs Destruction</span><span>+$1.15M Net</span></div>
    <svg class="viz" viewBox="0 0 310 175" role="img" aria-label="Value Creation vs Destruction Needle">
      <path d="M 48 138 A 106 106 0 0 1 118 46" fill="none" stroke="#B91C1C" stroke-width="18"/>
      <path d="M 122 44 A 106 106 0 0 1 188 44" fill="none" stroke="#D3D7E1" stroke-width="18"/>
      <path d="M 192 46 A 106 106 0 0 1 262 138" fill="none" stroke="#166534" stroke-width="18"/>
      <line x1="155" y1="138" x2="222" y2="68" stroke="#1B2A4A" stroke-width="3.5"/>
      <circle cx="155" cy="138" r="6" fill="#1B2A4A"/>
      <text x="34" y="162" font-size="10" font-weight="700" fill="#B91C1C">Destruction (-COD/LD)</text>
      <text x="192" y="162" font-size="10" font-weight="700" fill="#166534">Creation (+COD/Risk)</text>
    </svg>
  </div>
</div>`;

export const BOARDS = [
  {
    code: 'S01',
    file: 'S01-f222-vbp-sdpm-lifecycle.dc.html',
    screenId: 'S01',
    surfaceLabel: 'F222 (New Permanent Screen)',
    waveClass: 'wa',
    waveLabel: 'SLICES VS-1 .. VS-5',
    eyebrow: 'ONE PROJECT VALUE FUNCTION · CLIENT/CONTRACTOR PROJECTIONS · pDRAG × Vd · 6-STAGE SDPM',
    title: 'Value & SDPM Lifecycle Workbench (F222): One Value Function Across Tender to Handover',
    extendsText: 'F43 Analyze Risks, F60 Three Scenarios, F63 Targets & Buffers, F73 Investment NPV, F189 Contract LDs & F198 Handover Drafts',
    livesIn: 'app/src/analysis/value/valueFunction.js, app/src/workspace/features/F222.js, windows/F222Window.jsx',
    menuActive: 'Project',
    height: 2140,
    mustShow: [
      '[SDV01][SDV06] One Project Value Function V(π) = f(time, cost, risk, benefits) with instant Client (COD/NPV/IRR), Contractor (Margin/Cash/LD/Entitlement), and Joint Convergence projections.',
      '[SDV04] Five-Step VBP Activity Quantification: DRAG_i (d) × CI_i (0..1) = pDRAG_i (d) × V_d ($/d) = ΔV_i ($), verified on the Solar VBP Golden vector ($250k/d: 10d×0.70=$1.75M vs 5d×0.20=$250k).',
      '[SDV03][SDV10] SDPM Buffer Fever Chart (% Scope vs % Buffer Consumed), Project Value (NPV) P50/P80 Probability Distribution, and Value Creation vs Destruction Gauge.',
      '[SDV07]..[SDV14] Complete 6-phase SDPM rail: 1 Tender VBP Bid → 2 Baseline & Target Lock → 3 Fever & NPV → 4 pDRAG & RL Recovery → 5 COD/RFSU Gate → 6 Cited Handover Dossier.',
    ],
    motion: [
      ['Projection Lens', 'Switching Client / Contractor / Joint cross-fades KPI projections in 120ms from one shared engine solve.'],
      ['Stage Rail Click', 'Clicking stages 1..6 switches lifecycle view state in 140ms and persists active stage in api.prefs(F222).'],
    ],
    where: [
      ['Value Engine', 'app/src/analysis/value/valueFunction.js (pure deterministic oracle; 0 clocks, 0 unseeded RNG)'],
      ['Permanent Screen', 'F222 registered in app/src/workspace/catalog.js & app/scripts/fid-lock.json + Simple Mode extra tab'],
      ['Shared Math', 'financeCommands.js (NPV/IRR), engine.js (DRAG/costs), exposure.js (LDs), riskTargets.js (SDPM targets/buffers)'],
    ],
    notesHtml: `<div class="note"><b>Click Client / Contractor / Joint Projection:</b> Reconciles Owner NPV &amp; COD inflows with Contractor Margin, LDs, and Entitlement over one single Project Value Function V(π).</div>
<div class="note"><b>Click Lock SDPM Targets &amp; Vd:</b> Freezes P75 finish/cost targets (fixTargets), stamps backward Critical Schedule, and binds Vd ($/day) in project.ext.F222 &amp; .slv.</div>`,
    states: [
      {
        id: 's1_tender',
        label: '1 · Tender VBP Bid',
        entry: 'Click Project > Value & SDPM (F222) > click Stage 1 Tender VBP pill',
        data: 'app/src/workspace/logic/riskTargets.js (A20 & Solar VBP Golden)',
        bodyHtml: `<div class="w-hdr">
  <div class="w-ttl"><span class="w-code">F222</span>Value &amp; SDPM Lifecycle · Solar &amp; Subsea EPCI Package <span class="pill acc">Projection: Joint Convergence</span></div>
  <div class="w-acts">
    <button type="button" class="btn" data-does="Switch Client, Contractor, or Joint projection lens" data-feature="SDV06">Lens: Client | Contractor | Joint</button>
    <button type="button" class="btn" data-does="Select Value Function preset profile" data-feature="SDV06">Preset: Balanced VBP</button>
    <button type="button" class="btn pri" data-does="Lock tender P75 targets as contract baseline" data-feature="SDV09">Promote to Baseline Lock</button>
  </div>
</div>
${rail(0)}
<div class="pad">
  <div class="formula-bar">
    <span><b>ONE PROJECT VALUE FUNCTION:</b> V(π) = NPV_cash(π) − C_indirect − C_idle − C_accel + Φ_Bonus/LD(π) − λ_risk·TailLoss(π; P75)</span>
    <span>Vd = <b>$250,000 / wd</b></span>
  </div>
  <div class="grid4">
    <div class="kpi"><span>Client Projection (NPV)</span><b>$18.42M</b><small>IRR 16.8% · COD 14-Nov-27</small></div>
    <div class="kpi"><span>Contractor Projection</span><b>$2.85M (14.2%)</b><small>LD Cap $2.0M · Cash +$1.1M</small></div>
    <div class="kpi"><span>SDPM P75 Time Reserve</span><b>+14.0 wd</b><small>ML 118 wd → Target 132 wd</small></div>
    <div class="kpi"><span>SDPM P75 Cost Reserve</span><b>+$420,000</b><small>Prob(Meet Both) = 75.0%</small></div>
  </div>
  <div class="grid2">
    <div class="panel new" data-feature="SDV08">
      <span class="newtag">NEW · SDV08 · TENDER 3-SCENARIO VBP BID BUILDER</span>
      <div class="ptitle"><span>Three-Scenario Uncertainty &amp; Contingency Pricing</span><span>Target Confidence q = 75%</span></div>
      <table class="tbl">
        <thead><tr><th>Scenario Version</th><th style="width:86px">Duration</th><th style="width:96px">Direct Cost</th><th style="width:96px">Client NPV</th><th style="width:96px">Builder Margin</th></tr></thead>
        <tbody>
          <tr><td><b>Optimistic (F60 Opt)</b></td><td class="num">104 wd</td><td class="num">$16.40M</td><td class="num">$20.90M</td><td class="num">$3.62M</td></tr>
          <tr class="hi"><td><b>Most Likely (Plan ML)</b></td><td class="num">118 wd</td><td class="num">$17.15M</td><td class="num">$18.85M</td><td class="num">$3.10M</td></tr>
          <tr><td><b>SDPM P75 Bid Target</b></td><td class="num"><b>132 wd</b></td><td class="num"><b>$17.57M</b></td><td class="num"><b>$18.42M</b></td><td class="num"><b>$2.85M</b></td></tr>
          <tr><td><b>Pessimistic (F60 Pes)</b></td><td class="num">151 wd</td><td class="num">$18.90M</td><td class="num">$14.10M</td><td class="num">$1.05M</td></tr>
        </tbody>
      </table>
    </div>
    <div class="panel new" data-feature="SDV02">
      <span class="newtag">NEW · SDV02 · AUTO-HYDRATED VALUE DRIVERS (.SLV)</span>
      <div class="ptitle"><span>Reconciled Client &amp; Contractor Value Terms</span><span>ext.F222</span></div>
      <div class="where">
        <span><b>Client Value Drivers:</b> COD Early In-Service Revenue ($185k/d), F73 Discount Rate (8.0%/yr), Operational Availability Upside.</span>
        <span><b>Contractor Value Drivers:</b> Indirect Spread Burn ($35k/d), Liquidated Damages ($30k/d, Cap $2.0M), Crew Idle Cost, Claim Defensibility.</span>
        <span><b>A20 Reference Parity:</b> At q = 70%, ML 19d / Opt 12d / Pes 35d yields exact 23.05d target and 4.05d time reserve (riskTargets.js).</span>
      </div>
    </div>
  </div>
</div>`,
      },
      {
        id: 's2_baseline',
        label: '2 · Baseline Lock',
        entry: 'Click Project > Value & SDPM (F222) > click Stage 2 Baseline Lock pill',
        data: 'app/src/workspace/logic/riskTargets.js (fixTargets & criticalSchedule)',
        bodyHtml: `<div class="w-hdr">
  <div class="w-ttl"><span class="w-code">F222</span>Stage 2 · Contract Baseline, Fixed SDPM Targets &amp; Critical Schedule Lock</div>
  <div class="w-acts">
    <button type="button" class="btn" data-does="Stamp backward critical schedule FNLT targets" data-feature="SDV09">Build Critical Schedule</button>
    <button type="button" class="btn pri" data-does="Freeze fixed SDPM targets and Vd in SLV1 baseline" data-feature="SDV09">Lock Baseline &amp; Targets</button>
  </div>
</div>
${rail(1)}
<div class="pad">
  <div class="panel new" data-feature="SDV09">
    <span class="newtag">NEW · SDV09 · FIXED SDPM TARGETS &amp; CONTRACT Vd BINDING</span>
    <div class="ptitle"><span>Locked Project &amp; WBS Targets (Scored Across All Future Data Dates)</span><span>Status: LOCKED @ DD 0</span></div>
    <table class="tbl">
      <thead><tr><th>WBS / Milestone Scope</th><th style="width:74px">Req Prob</th><th style="width:88px">Probable</th><th style="width:88px">Target*</th><th style="width:86px">Buffer_0</th><th style="width:98px">Bound Vd ($/d)</th><th style="width:96px">LD Cap</th></tr></thead>
      <tbody>
        <tr class="hi"><td><b>Whole Project (COD / Handover)</b></td><td class="num">75%</td><td class="num">118 wd</td><td class="num">132 wd</td><td class="num">14.0 wd</td><td class="num">$250,000/d</td><td class="num">$2,000,000</td></tr>
        <tr><td>WBS 1.2 · Foundations &amp; Piling</td><td class="num">75%</td><td class="num">34 wd</td><td class="num">39 wd</td><td class="num">5.0 wd</td><td class="num">$95,000/d</td><td class="num">$500,000</td></tr>
        <tr><td>WBS 1.4 · Inverter &amp; Grid Substation</td><td class="num">80%</td><td class="num">86 wd</td><td class="num">95 wd</td><td class="num">9.0 wd</td><td class="num">$250,000/d</td><td class="num">$1,500,000</td></tr>
      </tbody>
    </table>
  </div>
  <div class="grid2">
    <div class="panel new" data-feature="SDV07">
      <span class="newtag">NEW · SDV07 · PERMANENT F222 &amp; SIMPLE TAB</span>
      <div class="ptitle"><span>Workspace &amp; Simple Mode Presence</span><span>catalog.js + fid-lock.json</span></div>
      <div class="where"><span><b>Full Mode:</b> Project &gt; Value &amp; SDPM (F222) dockable window. <b>Simple Mode:</b> Optional extra tab keeping DEFAULT_TABS = ['gantt','res','reports'].</span></div>
    </div>
    <div class="panel new" data-feature="SDV14">
      <span class="newtag">NEW · SDV14 · STAGE-GATE AUDIT TRAIL</span>
      <div class="ptitle"><span>F160 Activity Log Stamp</span><span>SHA-256 Fingerprint</span></div>
      <div class="where"><span><b>Fingerprint:</b> fnv1a([finish.tp, cost.tp, target=132wd, Vd=250000]) logged atomically with 1-step Undo.</span></div>
    </div>
  </div>
</div>`,
      },
      {
        id: 's3_fever',
        label: '3 · Fever & NPV Curve',
        entry: 'Click Project > Value & SDPM (F222) > click Stage 3 Fever & NPV pill',
        data: 'app/public/uploads/solvarium-demo/corridor_5.json (5-Update Series)',
        bodyHtml: `<div class="w-hdr">
  <div class="w-ttl"><span class="w-code">F222</span>Stage 3 · SDPM Execution Fever Chart, NPV Probability &amp; Value Needle <span class="pill warn">Buffer 62% · WATCH</span></div>
  <div class="w-acts">
    <button type="button" class="btn" data-does="Recreate SDPM probability and E[V] trends across versions" data-feature="SDV10">Re-create 5-Update Trend</button>
    <button type="button" class="btn pri" data-does="Launch Stage 4 pDRAG × Vd recovery generator" data-feature="SDV11">Recover Buffer (+$1.15M)</button>
  </div>
</div>
${rail(2)}
<div class="pad">
  ${FEVER_AND_NPV_SVG}
  <div class="panel new" data-feature="SDV10">
    <span class="newtag">NEW · SDV10 · PERIOD-OVER-PERIOD SUCCESS PROBABILITY &amp; E[V] TREND</span>
    <div class="ptitle"><span>Fixed-Target SDPM &amp; Economic Value Trend Across Updates</span><span>Targets Frozen at U01</span></div>
    <table class="tbl">
      <thead><tr><th>Update</th><th style="width:90px">Data Date</th><th style="width:90px">Forecast</th><th style="width:92px">Buffer Used</th><th style="width:92px">P(Finish≤T*)</th><th style="width:92px">P(Cost≤C*)</th><th style="width:105px">Expected E[V]</th><th style="width:82px">Zone</th></tr></thead>
      <tbody>
        <tr><td>U01 Baseline</td><td class="mono">01-Aug-26</td><td class="num">118 wd</td><td class="num">0.0%</td><td class="num">75.0%</td><td class="num">75.0%</td><td class="num">$18.42M</td><td><span class="pill ok">OK</span></td></tr>
        <tr><td>U03 Pier Cap</td><td class="mono">01-Oct-26</td><td class="num">123 wd</td><td class="num">35.7%</td><td class="num">68.4%</td><td class="num">71.2%</td><td class="num">$17.95M</td><td><span class="pill ok">OK</span></td></tr>
        <tr class="hi"><td><b>U05 Current</b></td><td class="mono">18-Dec-26</td><td class="num"><b>126.7 wd</b></td><td class="num"><b>62.1%</b></td><td class="num"><b>58.2%</b></td><td class="num"><b>66.5%</b></td><td class="num"><b>$17.27M</b></td><td><span class="pill warn">WATCH</span></td></tr>
      </tbody>
    </table>
  </div>
</div>`,
      },
      {
        id: 's4_recovery',
        label: '4 · pDRAG × Vd & RL',
        entry: 'Click Project > Value & SDPM (F222) > click Stage 4 pDRAG & RL pill',
        data: 'Solar VBP Golden & Riverside Depot (computeActivityValueImpact)',
        bodyHtml: `<div class="w-hdr">
  <div class="w-ttl"><span class="w-code">F222</span>Stage 4 · Activity Value Impact (ΔVi = pDRAGi × Vd) &amp; RL Value Recovery</div>
  <div class="w-acts">
    <button type="button" class="btn" data-does="Compute 5-step DRAG, CI, pDRAG, Vd, and ΔVi table" data-feature="SDV04">Recalculate pDRAG × Vd</button>
    <button type="button" class="btn pri" data-does="Generate audited value-maximizing recovery branches" data-feature="SDV11">Generate Recovery Branches</button>
  </div>
</div>
${rail(3)}
<div class="pad">
  <div class="formula-bar">
    <span><b>5-STEP VBP PIPELINE:</b> 1. DRAG_i = ΔT_i (d) &#8594; 2. CI_i = P(i critical) &#8594; 3. pDRAG_i = CI_i × DRAG_i &#8594; 4. V_d ($/d) &#8594; <b>5. ΔV_i = pDRAG_i × V_d ($)</b></span>
  </div>
  <div class="panel new" data-feature="SDV04">
    <span class="newtag">NEW · SDV04 · CRITICAL VALUE PATH RANKING (ΔVi = pDRAGi × Vd)</span>
    <div class="ptitle"><span>Activities Ranked by Expected Value Impact (Solar VBP Golden + Subsea Tie-In)</span><span>Vd = $250,000 / day</span></div>
    <table class="tbl">
      <thead><tr><th style="width:74px">Act ID</th><th>Activity Name</th><th style="width:76px">1. DRAG</th><th style="width:72px">2. CI</th><th style="width:82px">3. pDRAG</th><th style="width:92px">4. Vd ($/d)</th><th style="width:108px">5. ΔVi ($)</th><th style="width:104px">Crash Cost/d</th></tr></thead>
      <tbody>
        <tr class="hi"><td class="mono"><b>ACT-A</b></td><td><b>Main Inverter &amp; Grid Tie-In (Golden A)</b></td><td class="num">10.0 d</td><td class="num">0.70</td><td class="num"><b>7.00 d</b></td><td class="num">$250,000</td><td class="num"><b>$1,750,000</b></td><td class="num">$32,000/d</td></tr>
        <tr><td class="mono">A14</td><td>Substation Structural Steel Frame A</td><td class="num">6.0 d</td><td class="num">0.65</td><td class="num">3.90 d</td><td class="num">$250,000</td><td class="num">$975,000</td><td class="num">$22,000/d</td></tr>
        <tr><td class="mono"><b>ACT-B</b></td><td><b>East Array Trenching (Golden B)</b></td><td class="num">5.0 d</td><td class="num">0.20</td><td class="num"><b>1.00 d</b></td><td class="num">$250,000</td><td class="num"><b>$250,000</b></td><td class="num">$18,000/d</td></tr>
        <tr><td class="mono">A28</td><td>Perimeter Access Road</td><td class="num">4.0 d</td><td class="num">0.05</td><td class="num">0.20 d</td><td class="num">$250,000</td><td class="num">$50,000</td><td class="num">$9,000/d</td></tr>
      </tbody>
    </table>
  </div>
  <div class="panel new" data-feature="SDV11">
    <span class="newtag">NEW · SDV11 · COUNTERFACTUAL RECOVERY BRANCHES (PROPOSE-ONLY)</span>
    <div class="ptitle"><span>Generated Recovery Options Ranked by Net ΔE[V]</span><span>0 Direct Schedule Edits (ADR 0004)</span></div>
    <table class="tbl">
      <thead><tr><th>Recovery Branch</th><th style="width:88px">Finish</th><th style="width:86px">Buffer %</th><th style="width:86px">P(Meet T*)</th><th style="width:95px">Action Cost</th><th style="width:105px">Net ΔE[V]</th></tr></thead>
      <tbody>
        <tr class="hi"><td><b>R1 · Crash ACT-A (-3d) + RL Re-sequence (rcpsp-rl)</b></td><td class="num">121.0 wd</td><td class="num">21.4% OK</td><td class="num">78.4%</td><td class="num">$96,000</td><td class="num"><b>+$1,154,000</b></td></tr>
        <tr><td>R2 · Second Shift Substation Crew (+2 cap)</td><td class="num">123.0 wd</td><td class="num">35.7% OK</td><td class="num">72.1%</td><td class="num">$140,000</td><td class="num">+$610,000</td></tr>
      </tbody>
    </table>
  </div>
</div>`,
      },
      {
        id: 's5_rfsu',
        label: '5 · COD / RFSU Gate',
        entry: 'Click Project > Value & SDPM (F222) > click Stage 5 COD / RFSU pill',
        data: 'app/src/analysis/contract/exposure.js (COD & RFSU Milestones)',
        bodyHtml: `<div class="w-hdr">
  <div class="w-ttl"><span class="w-code">F222</span>Stage 5 · Commissioning, Commercial Operation Date (COD) &amp; RFSU Gate</div>
  <div class="w-acts">
    <button type="button" class="btn pri" data-does="Audit RFSU subsystem blockers and COD value exposure" data-feature="SDV12">Run RFSU Gate Audit</button>
  </div>
</div>
${rail(4)}
<div class="pad">
  <div class="panel new" data-feature="SDV12">
    <span class="newtag">NEW · SDV12 · SUBSYSTEM TURNOVER &amp; COD VALUE-AT-STAKE GATE</span>
    <div class="ptitle"><span>Mechanical Completion → RFSU → COD Gate Readiness</span><span>14 / 16 Subsystems Ready</span></div>
    <table class="tbl">
      <thead><tr><th style="width:88px">System</th><th>Turnover Milestone</th><th style="width:90px">Driving pDRAG</th><th style="width:86px">Buffer (h)</th><th style="width:105px">Value at Stake</th><th style="width:90px">Gate Verdict</th></tr></thead>
      <tbody>
        <tr class="hi"><td class="mono">SYS-04</td><td>33kV Grid Harmonic Test &amp; Energization</td><td class="num">3.20 d</td><td class="num">16 h</td><td class="num">$800,000</td><td><span class="pill warn">WATCH</span></td></tr>
        <tr><td class="mono">SYS-01</td><td>PV Array Block A-D Cold Commissioning</td><td class="num">0.00 d</td><td class="num">64 h</td><td class="num">$0</td><td><span class="pill ok">READY</span></td></tr>
        <tr><td class="mono">MS-COD</td><td>Commercial Operation Date (In-Service)</td><td class="num">3.20 d</td><td class="num">24 h</td><td class="num">$800,000</td><td><span class="pill warn">AT RISK</span></td></tr>
      </tbody>
    </table>
  </div>
</div>`,
      },
      {
        id: 's6_handover',
        label: '6 · Cited Handover',
        entry: 'Click Project > Value & SDPM (F222) > click Stage 6 Handover pill',
        data: 'app/src/analysis/drafts/handover.js (handoverDraft + valueFunction)',
        bodyHtml: `<div class="w-hdr">
  <div class="w-ttl"><span class="w-code">F222</span>Stage 6 · Handover Value Attribution, Entitlement &amp; Cited Close-Out Dossier</div>
  <div class="w-acts">
    <button type="button" class="btn pri" data-does="Export fully cited Handover and Value Close-Out Dossier" data-feature="SDV13">Export Cited Handover (.docx / .md)</button>
  </div>
</div>
${rail(5)}
<div class="pad">
  <div class="panel new" data-feature="SDV13">
    <span class="newtag">NEW · SDV13 · LIFECYCLE VALUE BRIDGE &amp; CITED HANDOVER DOSSIER</span>
    <div class="ptitle"><span>Tender → Locked Baseline → Final Realized Project Value (100% Cited)</span><span>0 Uncited Figures</span></div>
    <table class="tbl">
      <thead><tr><th>Lifecycle Milestone</th><th style="width:92px">Finish (wd)</th><th style="width:105px">Client NPV</th><th style="width:110px">Builder Margin</th><th style="width:110px">Entitlement / LD</th><th>Citation Source</th></tr></thead>
      <tbody>
        <tr><td>Stage 1 · Tender P75 Bid</td><td class="num">132 wd [1]</td><td class="num">$18.42M [2]</td><td class="num">$2.85M [2]</td><td class="num">$0 LD [3]</td><td class="mono">[1] riskTargets · [2] F73</td></tr>
        <tr><td>Stage 2 · Approved Baseline (+EoT)</td><td class="num">136 wd [4]</td><td class="num">$18.55M [2]</td><td class="num">$2.92M [2]</td><td class="num">+4 wd EoT [4]</td><td class="mono">[4] F113 TIA Window</td></tr>
        <tr class="hi"><td><b>Stage 6 · Handover Realized</b></td><td class="num"><b>131 wd [5]</b></td><td class="num"><b>$19.18M [6]</b></td><td class="num"><b>$3.14M [6]</b></td><td class="num"><b>+$150k Bonus [3]</b></td><td class="mono">[5] CPM · [6] valueFunction</td></tr>
      </tbody>
    </table>
  </div>
</div>`,
      },
    ],
    stories: [
      { id: 'SDV01', src: 'VS-1', status: 'new', summary: 'Pure deterministic Project Value Function V(π) with Client, Contractor, and Joint projections.', location: 'app/src/analysis/value/valueFunction.js', does: 'Compute V(π), VI(π), Client/Contractor/Joint projections, and Value Creation/Destruction terms', accept: 'Hand-computed tests pass within 1e-6; 0 clocks or Math.random.' },
      { id: 'SDV02', src: 'VS-1', status: 'new', summary: 'Auto-hydrate valueSpec & Vd ($/day) from F32/F73 NPV, dayCost, F189 LDs, and F63 targets into .slv.', location: 'valueFunction.js + solvarium-core ext.F222', does: 'Populate value parameters from open project and round-trip through SLV1', accept: 'Opening F73/F189 project hydrates Vd; .slv round-trip lossless.' },
      { id: 'SDV03', src: 'VS-1', status: 'new', summary: 'Project Value (NPV) P50/P80 distribution & Risk-Adjusted E[V] over 3-Scenarios and Monte Carlo.', location: 'valueFunction.js + mc.js + riskTargets.js', does: 'Evaluate E[V], P50[V], P80[V], P(T<=T*), and Value Creation needle', accept: 'Deterministic for fixed seed on A20 and Corridor 5-Update Series.' },
      { id: 'SDV04', src: 'VS-1', status: 'new', summary: '5-Step Activity Value Impact pipeline: DRAG_i -> CI_i -> pDRAG_i = CI_i * DRAG_i -> Vd -> ΔVi = pDRAG_i * Vd.', location: 'app/src/analysis/value/valueFunction.js', does: 'Rank Critical Value Path activities by expected dollar impact ΔVi', accept: 'Matches Solar VBP Golden ($250k/d: 10d*0.70=$1.75M, 5d*0.20=$250k).' },
      { id: 'SDV06', src: 'VS-1', status: 'new', summary: 'Client / Contractor / Joint projection switcher & VBP preset profiles with Vd tornado.', location: 'F222Window.jsx + valueFunction.js', does: 'Switch stakeholder projections in <50ms over one shared model', accept: 'All 3 lenses reconcile identically to Joint economic surplus.' },
      { id: 'SDV07', src: 'VS-2', status: 'new', summary: 'Register permanent screen F222 (Value & SDPM) in catalog.js, fid-lock.json, and Simple extra tabs.', location: 'catalog.js, fid-lock.json, F222.js, simpleMode.js', does: 'Mount F222 in Full workspace and optional Simple tab', accept: 'test-fid-lock.mjs, test:registry, and test-simple-mode.mjs pass.' },
      { id: 'SDV08', src: 'VS-2', status: 'new', summary: 'Stage 1 Tendering & VBP Bid builder: 3-scenario uncertainty, P75 time/cost reserves, and Client/Builder bid card.', location: 'F222Window.jsx (Stage 1)', does: 'Price contingency reserves and expected bid value from required confidence q', accept: 'A20 q=70% yields exact 23.05d target and 4.05d reserve.' },
      { id: 'SDV09', src: 'VS-2', status: 'new', summary: 'Stage 2 Contract Baseline & SDPM Target Lock binding fixed targets, Critical Schedule, and Vd.', location: 'F222Window.jsx (Stage 2) + riskTargets.js', does: 'Freeze project/WBS targets and stamp backward Critical Schedule', accept: 'Targets freeze at dataDate with 1-step Undo.' },
      { id: 'SDV10', src: 'VS-3', status: 'new', summary: 'Stage 3 SVG SDPM Fever Chart, NPV Probability Curve, and Value Creation/Destruction Gauge.', location: 'F222Window.jsx (Stage 3)', does: 'Plot % scope vs % buffer consumed and period E[V] trend', accept: 'Corridor 5-Update Series plots all 5 points accurately.' },
      { id: 'SDV11', src: 'VS-4', status: 'new', summary: 'Stage 4 pDRAG × Vd & RL What-If recovery generator producing audited non-mutating branches.', location: 'F222Window.jsx (Stage 4)', does: 'Rank crash, shift, and rcpsp-rl recovery options by net ΔE[V]', accept: 'All generated branches pass auditSchedule and preserve ADR 0004.' },
      { id: 'SDV12', src: 'VS-5', status: 'new', summary: 'Stage 5 Commissioning, COD & RFSU readiness gate with subsystem pDRAG blockers and LD exposure.', location: 'F222Window.jsx (Stage 5) + exposure.js', does: 'Track subsystem turnover blockers and COD value-at-stake', accept: 'Lists exact driving predecessors, buffer hours, and gate status.' },
      { id: 'SDV13', src: 'VS-5', status: 'new', summary: 'Stage 6 Lifecycle Value Bridge, Entitlement split, and engine-cited Handover Dossier export.', location: 'F222Window.jsx (Stage 6) + handover.js', does: 'Export Tender->Baseline->Final value attribution with [n] citations', accept: 'Zero uncited numbers in exported dossier.' },
      { id: 'SDV14', src: 'VS-2', status: 'new', summary: 'Interactive 6-Stage Lifecycle Gate Rail persisted in api.prefs(F222) and logged in F160.', location: 'F222Window.jsx', does: 'Navigate stages 1..6 via real DOM clicks and log gate locks', accept: 'Stage selection persists per project with 0 URL-only shortcuts.' },
    ],
  },
  {
    code: 'S02',
    file: 'S02-whatif-pdrag-pareto.dc.html',
    screenId: 'S02',
    surfaceLabel: 'F80 / F192 / F208',
    waveClass: 'wb',
    waveLabel: 'SLICE VS-4',
    eyebrow: 'COUNTERFACTUAL WHAT-IF MATRIX · 6-BAR ΔV WATERFALL · VALUE-CONFIDENCE PARETO · RCPSP-RL',
    title: 'Counterfactual What-If Value Studio & Option-Gated RL Value Optimizer',
    extendsText: 'F80 Scenarios, F192 Optimize Scatter, F208 Now vs Levelled & engine-rs solvarium-rcpsp (rcpsp-rl)',
    livesIn: 'app/src/workspace/windows/F80Window.jsx, F192Window.jsx, F208Window.jsx, engine/rcpspRl.js',
    menuActive: 'Tools',
    beforeImg: 'b-f05.png',
    beforeCaption: 'Current F80/F192/F208 compare finish dates, direct cost, and crew peaks separately without unified Project Value E[V], 6-bar Value Creation/Destruction waterfall, or pDRAG causal attribution.',
    height: 1960,
    mustShow: [
      '[SDV15] E[V], ΔV, P(Target), and Buffer % columns in F80 Scenarios & F208 Compare plus an exact 6-bar additive Value Creation/Destruction waterfall.',
      '[SDV16] Expected Project Value E[V] ($), SDPM Success Probability (%), and Total pDRAG (d) as selectable X/Y/Color axes in F192 Optimize Pareto scatter.',
      '[SDV17] "Why ΔV?" counterfactual activity diff ranking the top 5 activities driving value gain or loss between any two branches.',
      '[SDV05] Option-gated Value Optimizer (optimizeValue + rcpsp-rl) maximizing E[V] with strict auditSchedule certificate while keeping default AIRL untouched.',
    ],
    motion: [
      ['Waterfall Expand', 'Selecting any scenario row animates the 6-bar additive ΔV waterfall in 140ms.'],
      ['Pareto Hover', 'Hovering a solution dot highlights its Client NPV and Contractor Margin tooltip immediately.'],
    ],
    where: [
      ['RL & Value Search', 'engine-rs/crates/solvarium-rcpsp/src/rl.rs + app/src/engine/rcpspRl.js + optimize/objective.js'],
      ['Scenario Surfaces', 'app/src/workspace/windows/F80Window.jsx, F192Window.jsx, F208Window.jsx'],
      ['Standing Guard', 'ADR 0003 enforced: test:airl-clash stays bit-identical when option is off'],
    ],
    notesHtml: `<div class="note"><b>Click Run RL Value Search (rcpsp-rl):</b> Runs GRPO + DAPO + 1-step rollout + FBI policy search scored on V(π), returning only auditSchedule-certified feasible plans.</div>
<div class="note pn"><b>Exists:</b> F80 scenario fork/compare and F192 time-vs-cost scatter. <b>Missing:</b> Unified E[V] &amp; P(Target) columns, 6-bar Value Creation/Destruction waterfall, Value-Confidence Pareto axes, and Why-ΔV activity attribution.</div>`,
    states: [
      {
        id: 'before',
        label: 'Before',
        entry: 'Click Tools > Scenarios (F80) on open project',
        data: 'Riverside Depot (buildConstruction)',
      },
      {
        id: 'after',
        label: 'After · Waterfall & Why ΔV',
        entry: 'Click Tools > Scenarios (F80) > select R1 RL + Crash Branch > open Value Waterfall',
        data: 'Riverside Depot + Solar VBP Golden scenarios',
        bodyHtml: `<div class="w-hdr">
  <div class="w-ttl"><span class="w-code">F80</span>Counterfactual What-If Value Matrix &amp; 6-Bar Waterfall <span class="pill ok">Best ΔE[V]: +$1,154,000</span></div>
  <div class="w-acts">
    <button type="button" class="btn" data-does="Run option-gated rcpsp-rl value optimizer" data-feature="SDV05">Run rcpsp-rl Value Search</button>
    <button type="button" class="btn" data-does="Inspect top 5 activities driving ΔV" data-feature="SDV17">Why ΔV? (Top 5 Drivers)</button>
    <button type="button" class="btn pri" data-does="Stage selected What-If branch as T1 proposal" data-feature="SDV15">Propose Selected Branch</button>
  </div>
</div>
<div class="pad">
  <div class="panel part" data-feature="SDV15">
    <span class="parttag">PARTIAL · SDV15 · SCENARIO VALUE, PROBABILITY &amp; 6-BAR WATERFALL</span>
    <div class="ptitle"><span>Multi-Branch What-If Ranking by Expected Project Value E[V]</span><span>Vd = $250,000 / wd</span></div>
    <table class="tbl">
      <thead><tr><th>Scenario Branch</th><th style="width:78px">Finish</th><th style="width:84px">P(Meet T*)</th><th style="width:84px">Buffer %</th><th style="width:98px">Expected E[V]</th><th style="width:98px">Net ΔE[V]</th><th style="width:84px">Audit</th></tr></thead>
      <tbody>
        <tr><td>B0 · Current Unrecovered Update (U05)</td><td class="num">126.7 wd</td><td class="num">58.2%</td><td class="num">62.1%</td><td class="num">$17.27M</td><td class="num">$0</td><td><span class="pill ok">Verified</span></td></tr>
        <tr class="hi"><td><b>B1 · Crash ACT-A (-3d) + rcpsp-rl Leveling</b></td><td class="num"><b>121.0 wd</b></td><td class="num"><b>78.4%</b></td><td class="num"><b>21.4%</b></td><td class="num"><b>$18.42M</b></td><td class="num"><b>+$1,154,000</b></td><td><span class="pill ok">Verified</span></td></tr>
        <tr><td>B2 · Overtime Steel + MEP Second Shift</td><td class="num">123.0 wd</td><td class="num">72.1%</td><td class="num">35.7%</td><td class="num">$17.88M</td><td class="num">+$610,000</td><td><span class="pill ok">Verified</span></td></tr>
        <tr><td>B3 · Naive All-Crash (Over-accelerated)</td><td class="num">119.5 wd</td><td class="num">80.2%</td><td class="num">10.7%</td><td class="num">$17.15M</td><td class="num">-$120,000</td><td><span class="pill warn">Destroys V</span></td></tr>
      </tbody>
    </table>
  </div>
  <div class="grid2">
    <div class="panel new" data-feature="SDV05">
      <span class="newtag">NEW · SDV05 · 6-BAR ADDITIVE ΔV WATERFALL (B1 VS B0)</span>
      <div class="ptitle"><span>Exact Additive Decomposition (Sum == +$1,154,000)</span><span>Creation vs Cost</span></div>
      <svg class="viz" viewBox="0 0 460 150" role="img" aria-label="6-Bar Value Waterfall">
        <rect x="20" y="34" width="56" height="74" fill="#166534" rx="3"/><text x="22" y="28" font-size="10" font-weight="700" fill="#166534">+$780k COD</text>
        <rect x="92" y="52" width="56" height="56" fill="#166534" rx="3"/><text x="94" y="46" font-size="10" font-weight="700" fill="#166534">+$200k Ind</text>
        <rect x="164" y="72" width="56" height="36" fill="#166534" rx="3"/><text x="166" y="66" font-size="10" font-weight="700" fill="#166534">+$48k Idle</text>
        <rect x="236" y="108" width="56" height="22" fill="#B91C1C" rx="3"/><text x="236" y="142" font-size="10" font-weight="700" fill="#B91C1C">-$96k Crash</text>
        <rect x="308" y="62" width="56" height="46" fill="#166534" rx="3"/><text x="306" y="56" font-size="10" font-weight="700" fill="#166534">+$222k LD/Risk</text>
        <rect x="384" y="24" width="60" height="84" fill="#1B2A4A" rx="3"/><text x="378" y="18" font-size="10" font-weight="700" fill="#1B2A4A">=+$1,154k</text>
        <line x1="14" y1="108" x2="450" y2="108" stroke="#525252" stroke-width="1"/>
      </svg>
    </div>
    <div class="panel new" data-feature="SDV17">
      <span class="newtag">NEW · SDV17 · WHY ΔV? TOP ACTIVITY DRIVERS</span>
      <div class="ptitle"><span>Causal Activity Attribution (B1 vs B0)</span><span>pDRAG Reduction</span></div>
      <table class="tbl">
        <thead><tr><th style="width:68px">Act</th><th>Driver Change</th><th style="width:82px">ΔpDRAG</th><th style="width:94px">Net ΔVi</th></tr></thead>
        <tbody>
          <tr class="hi"><td class="mono">ACT-A</td><td>Crashed 10d→7d (-$96k)</td><td class="num">-2.80 d</td><td class="num">+$604,000</td></tr>
          <tr><td class="mono">A14</td><td>RL priority shift frees STL</td><td class="num">-1.60 d</td><td class="num">+$400,000</td></tr>
          <tr><td class="mono">A25</td><td>MEP idle gap eliminated</td><td class="num">-0.60 d</td><td class="num">+$150,000</td></tr>
        </tbody>
      </table>
    </div>
  </div>
</div>`,
      },
      {
        id: 'pareto',
        label: 'F192 Value-Prob Pareto',
        entry: 'Click Tools > Optimize (F192) > set X = SDPM Success Prob (%) and Y = Expected Value E[V]',
        data: 'F192 solution pool (36 audited plans)',
        bodyHtml: `<div class="w-hdr">
  <div class="w-ttl"><span class="w-code">F192</span>Optimize Scatter · Expected Value E[V] vs SDPM Success Probability (%)</div>
  <div class="w-acts">
    <button type="button" class="btn pri" data-does="Switch F192 axes to E[V] vs SDPM Success Probability" data-feature="SDV16">Axes: P(Target) vs E[V]</button>
  </div>
</div>
<div class="pad">
  <div class="panel part" data-feature="SDV16">
    <span class="parttag">PARTIAL · SDV16 · F192 VALUE-CONFIDENCE PARETO FRONTIER</span>
    <div class="ptitle"><span>36 Audited Solutions · Teal Ring = Pareto Frontier</span><span>Color = Total pDRAG (d)</span></div>
    <svg class="viz" viewBox="0 0 920 210" role="img" aria-label="Value vs Success Probability Pareto Scatter">
      <line x1="60" y1="20" x2="60" y2="178" stroke="#525252"/><line x1="60" y1="178" x2="880" y2="178" stroke="#525252"/>
      <polyline fill="none" stroke="#0A7473" stroke-width="2.5" stroke-dasharray="5 3" points="210,118 390,74 580,44 740,36"/>
      <circle cx="210" cy="118" r="6" fill="#0A7473"/><circle cx="390" cy="74" r="6" fill="#0A7473"/>
      <circle cx="580" cy="44" r="8" fill="#166534" stroke="#1B2A4A" stroke-width="2"/>
      <circle cx="740" cy="36" r="6" fill="#0A7473"/>
      <circle cx="310" cy="136" r="5" fill="#525252"/><circle cx="480" cy="112" r="5" fill="#525252"/><circle cx="670" cy="96" r="5" fill="#B91C1C"/>
      <text x="594" y="42" font-size="11" font-weight="700" fill="#171717">B1 Optimal ($18.42M, P=78.4%)</text>
      <text x="682" y="99" font-size="11" fill="#B91C1C">B3 Over-Crashed ($17.15M)</text>
      <text x="380" y="198" font-size="11" fill="#525252">X: SDPM Success Probability P(T ≤ T*, C ≤ C*) (%)</text>
    </svg>
  </div>
</div>`,
      },
      {
        id: 'rl_opt',
        label: 'RL Value Search',
        entry: 'Click Tools > Optimize (F192) > choose Engine: rcpsp-rl (Value Policy) > click Run',
        data: 'level-60.json & PSPLIB j301_1',
        bodyHtml: `<div class="w-hdr">
  <div class="w-ttl"><span class="w-code">F192</span>Option-Gated RL Policy Search (rcpsp-rl: GRPO + DAPO + 1-Step Rollout + FBI)</div>
  <div class="w-acts">
    <button type="button" class="btn pri" data-does="Run option-gated rcpsp-rl solver certified by verify()" data-feature="SDV05">Run Certified rcpsp-rl</button>
  </div>
</div>
<div class="pad">
  <div class="panel new" data-feature="SDV05">
    <span class="newtag">NEW · SDV05 · CERTIFIED RUST/WASM &amp; JS RCPSP-RL POLICY ADAPTER</span>
    <div class="ptitle"><span>Benchmark Proof (ADR 0003 Compliant: Default AIRL Untouched)</span><span>100% verify() Certified</span></div>
    <table class="tbl">
      <thead><tr><th>Fixture</th><th style="width:90px">CP / RC LB</th><th style="width:105px">AIRL Default</th><th style="width:115px">rcpsp-rl (GRPO)</th><th style="width:115px">Value Gain ΔV</th><th style="width:95px">Certificate</th></tr></thead>
      <tbody>
        <tr class="hi"><td>PSPLIB j301_1</td><td class="num">38d / 43d</td><td class="num">47 d (LST)</td><td class="num"><b>43 d (Optimal)</b></td><td class="num">+$1,000,000</td><td><span class="pill ok">verify() OK</span></td></tr>
        <tr><td>Solvarium level-60</td><td class="num">35d / 83d</td><td class="num">87 d (Multi)</td><td class="num"><b>84 d (+1.2% LB)</b></td><td class="num">+$750,000</td><td><span class="pill ok">verify() OK</span></td></tr>
        <tr><td>Solvarium level-200</td><td class="num">98d / 197d</td><td class="num">210 d (Multi)</td><td class="num"><b>208 d (-2 d)</b></td><td class="num">+$500,000</td><td><span class="pill ok">verify() OK</span></td></tr>
      </tbody>
    </table>
  </div>
</div>`,
      },
    ],
    stories: [
      { id: 'SDV05', src: 'VS-4', status: 'new', summary: 'Option-gated Value Optimizer (optimizeValue + rcpsp-rl) maximizing E[V] with strict auditSchedule certificate.', location: 'solvarium-rcpsp/src/rl.rs, engine/rcpspRl.js, optimize/objective.js', does: 'Search priority orders and crash options for max E[V] without touching default AIRL', accept: 'audit.ok === true on all outputs; test:airl-clash 100% green.' },
      { id: 'SDV15', src: 'VS-4', status: 'partial', summary: 'E[V], ΔV, P(Target), and 6-bar Value Creation/Destruction waterfall in F80 & F208.', exists: 'F80 and F208 compare finish dates, float, and raw cost', missing: 'Unified E[V] & P(Target) columns and 6-bar additive ΔV waterfall', location: 'F80Window.jsx, F208Window.jsx, SimpleCompare.jsx', does: 'Display exact value delta and 6-term waterfall across scenarios', accept: '6 waterfall bars sum identically to ΔV.' },
      { id: 'SDV16', src: 'VS-4', status: 'partial', summary: 'Add Expected Project Value E[V], SDPM Success Prob (%), and pDRAG axes to F192 Optimize scatter.', exists: 'F192 plots duration, cost, crew peak, and idle days', missing: 'E[V], SDPM Success Prob (%), and pDRAG axes with Value-Confidence Pareto highlight', location: 'app/src/workspace/windows/F192Window.jsx', does: 'Plot and highlight Pareto-optimal value-vs-confidence solutions', accept: 'Selecting E[V] & P(Target) axes renders with 0 pageerrors.' },
      { id: 'SDV17', src: 'VS-4', status: 'new', summary: 'Counterfactual "Why ΔV?" top-5 causal activity attribution table between any two branches.', location: 'valueFunction.js + F80Window.jsx', does: 'Attribute branch ΔV to per-activity ΔpDRAG, LD shift, and crash cost', accept: 'Top drivers match diffProjectValue deterministically.' },
    ],
  },
  {
    code: 'S03',
    file: 'S03-p6bp-inspector-pdrag-strip.dc.html',
    screenId: 'S03',
    surfaceLabel: 'P6BP / U04 Inspector',
    waveClass: 'wc',
    waveLabel: 'SLICE VS-6',
    eyebrow: 'CLOSED-BY-DEFAULT DOCKED VALUE TAB · LIVE GANTT SELECTION pDRAG × Vd · -1D ACCELERATION PREVIEW',
    title: 'Docked P6BP Value & pDRAG Strip + U04 Right-Inspector Activity Value Card',
    extendsText: 'P6BP Bottom Panel Switcher, U04 Right Context Inspector & GanttTab Selection',
    livesIn: 'app/src/workspace/p6bp/, app/src/workspace/shell/RightInspector.jsx',
    menuActive: 'View',
    beforeImg: 'b-gantt.png',
    beforeCaption: 'Current Gantt & P6BP show Details, Trace Logic, and Resource Usage without per-activity Probabilistic Drag (pDRAG = CI × DRAG) or dollar Value Impact (ΔVi = pDRAG × Vd).',
    height: 1860,
    mustShow: [
      '[SDV18] Closed-by-default P6BP "Value & pDRAG" bottom tab synced live to Gantt row clicks, showing DRAG, CI, pDRAG, Vd, ΔVi, and SDPM activity buffer hours.',
      '[SDV19] U04 Right-Inspector VBP quick card with 1-click "Propose -1d Acceleration" staging a non-mutating What-If preview.',
    ],
    motion: [
      ['Row Selection', 'Clicking a Gantt bar updates P6BP pDRAG × Vd metrics in <16ms with zero layout jump.'],
      ['Closed Default', 'Bottom pane stays closed on initial workspace load per panes-closed-by-default.md.'],
    ],
    where: [
      ['Bottom Panel', 'app/src/workspace/p6bp/ (new Value & pDRAG tab, closed by default)'],
      ['Right Inspector', 'app/src/workspace/shell/ (U04 VBP activity card)'],
    ],
    notesHtml: `<div class="note"><b>Click Any Activity on Gantt:</b> Immediately shows how much value is at stake on that activity (ΔVi = CI × DRAG × Vd) and its net 1-day acceleration ROI.</div>
<div class="note pn"><b>Exists:</b> P6BP bottom switcher (Details, Trace Logic, Usage, Table, Gantt) and U04 inspector. <b>Missing:</b> Per-activity pDRAG × Vd value-impact tab and 1-click -1d acceleration dry-run card.</div>`,
    states: [
      {
        id: 'before',
        label: 'Before (Closed Default)',
        entry: 'Open main Activity Gantt view (bottom pane closed by default)',
        data: 'Riverside Depot (buildConstruction)',
      },
      {
        id: 'after',
        label: 'After · P6BP Value & pDRAG',
        entry: 'Click View > Bottom Panel > select Value & pDRAG tab > click activity ACT-A on Gantt',
        data: 'Solar VBP Golden / Riverside Depot',
        bodyHtml: `<div class="w-hdr">
  <div class="w-ttl"><span class="w-code">P6BP</span>Gantt + Bottom Docked Value &amp; pDRAG Tab <span class="pill acc">Selected: ACT-A · ΔVi = $1,750,000</span></div>
  <div class="w-acts">
    <button type="button" class="btn" data-does="Toggle P6BP Value and pDRAG bottom pane" data-feature="SDV18">Toggle P6BP Value Tab</button>
    <button type="button" class="btn pri" data-does="Preview 1-day acceleration What-If on selected activity" data-feature="SDV19">Propose -1d Acceleration (+$218k Net)</button>
  </div>
</div>
<div class="tabs">
  <span class="tab">Details</span><span class="tab">Trace Logic</span><span class="tab">Usage Profile</span><span class="tab act">Value &amp; pDRAG (VBP)</span>
</div>
<div class="pad">
  <div class="panel part" data-feature="SDV18">
    <span class="parttag">PARTIAL · SDV18 · P6BP DOCKED ACTIVITY VALUE &amp; BUFFER STRIP</span>
    <div class="ptitle"><span>Selected Activity: ACT-A (Main Inverter &amp; Grid Tie-In)</span><span>Critical Value Path #1</span></div>
    <div class="grid4">
      <div class="kpi"><span>1. Deterministic DRAG</span><b>10.0 wd</b><small>solveCPM / AIRL drag</small></div>
      <div class="kpi"><span>2. Criticality Index (CI)</span><b>0.70 (70%)</b><small>Monte Carlo / 3-Scen</small></div>
      <div class="kpi"><span>3. Probabilistic pDRAG</span><b>7.00 wd</b><small>CI × DRAG expected delay</small></div>
      <div class="kpi"><span>5. Value Impact (ΔVi)</span><b>$1,750,000</b><small>pDRAG × $250,000/d</small></div>
    </div>
  </div>
</div>`,
      },
      {
        id: 'inspector',
        label: 'U04 Right Inspector Card',
        entry: 'Click U04 Right Inspector icon > click activity ACT-A on Gantt',
        data: 'Solar VBP Golden / Riverside Depot',
        bodyHtml: `<div class="w-hdr">
  <div class="w-ttl"><span class="w-code">U04</span>Right Context Inspector · VBP &amp; SDPM Buffer Card</div>
  <div class="w-acts">
    <button type="button" class="btn pri" data-does="Fork -1d crash preview into Skedy / F80 without mutating schedule" data-feature="SDV19">Test -1d Crash What-If</button>
  </div>
</div>
<div class="pad">
  <div class="panel part" data-feature="SDV19">
    <span class="parttag">PARTIAL · SDV19 · U04 INSPECTOR VBP &amp; ACCELERATION ROI CARD</span>
    <div class="ptitle"><span>ACT-A · Marginal Value vs Crash Cost</span><span>ROI: 6.8x</span></div>
    <div class="where">
      <span><b>Expected Value Gain per Day Saved:</b> 0.70 CI × $250,000/d = <b>+$175,000 / wd</b> (expected) · <b>+$250,000 / wd</b> (on critical realization).</span>
      <span><b>Direct Crash Cost:</b> -$32,000 / wd (max cut 3 wd) &#8594; <b>Net Expected Payoff = +$143,000 / wd</b>.</span>
      <span><b>SDPM Activity Buffer:</b> 16.0 h remaining (Target Finish 14-Oct-27 · Critical Schedule LF).</span>
    </div>
  </div>
</div>`,
      },
    ],
    stories: [
      { id: 'SDV18', src: 'VS-6', status: 'partial', summary: 'Optional Value & pDRAG tab inside P6BP bottom switcher (closed by default).', exists: 'P6BP hosts Details, Trace Logic, Usage, Activity Table, and Gantt tabs', missing: 'Dedicated Value & pDRAG tab showing DRAG, CI, pDRAG, Vd, ΔVi, and SDPM buffer share', location: 'app/src/workspace/p6bp/', does: 'Show live activity VBP metrics when opened by user while staying closed on boot', accept: 'Closed on boot; updates live on Gantt selection with 0 pageerrors.' },
      { id: 'SDV19', src: 'VS-6', status: 'partial', summary: 'U04 Right-Inspector VBP quick card with 1-click -1d Acceleration dry-run preview.', exists: 'U04 inspects basic activity dates, float, and predecessors', missing: 'pDRAG × Vd value card and non-mutating -1d crash What-If trigger', location: 'app/src/workspace/shell/', does: 'Compute marginal value payoff and fork preview card on click', accept: 'Clicking Test -1d Crash stages preview without mutating api.project().' },
    ],
  },
  {
    code: 'S04',
    file: 'S04-skedy-value-copilot-mcp.dc.html',
    screenId: 'S04',
    surfaceLabel: 'Skedy / Simple / F173',
    waveClass: 'wd',
    waveLabel: 'SLICE VS-7',
    eyebrow: 'VALUE-DELTA PROPOSAL CARDS · FORK AS WHAT-IF · 6 SDPM_VALUE_PLAYBOOKS · SOLV.VALUE.* MCP',
    title: 'Skedy Value Copilot, 6-Stage SDPM Playbooks & Deterministic MCP Tools',
    extendsText: 'AgentTab, SimpleChatPane, simplePlaybooks.js (keeping SIMPLE_PLAYBOOKS=6), F173 MCP & tools/rl (144 RLVR tasks)',
    livesIn: 'app/src/views/AgentTab.jsx, views/simple/SimpleChatPane.jsx, agent/simplePlaybooks.js, server/bridge/',
    menuActive: 'Solvarium',
    beforeImg: 'b-f173.png',
    beforeCaption: 'Current Skedy T1 proposal cards display activity count and finish delta (wd) without engine-computed ΔE[V], ΔP(Target), Fork-as-What-If button, or solv.value.* MCP tools.',
    height: 2020,
    mustShow: [
      '[SDV20] Deterministic Value Impact Strip on every Skedy T1 proposal card (ΔFinish, ΔE[V], ΔP(Target), ΔBuffer %, Value Creation badge) computed by engine, never guessed by LLM (ADR 0004).',
      '[SDV21] One-click "Fork as What-If" button on every proposal card saving to F80 / F222 without altering the active schedule.',
      '[SDV22] 6 deterministic SDPM_VALUE_PLAYBOOKS exported alongside untouched SIMPLE_PLAYBOOKS (length === 6).',
      '[SDV23][SDV24] solv.value.{evaluate,pdrag,whatif_rank} & solv.sdpm.fever_status MCP/CLI tools + full Solvarium ratchet gate compliance.',
    ],
    motion: [
      ['Proposal Strip', 'Engine value verification badge resolves in <40ms before card renders Accept / Fork buttons.'],
      ['Fork Toast', 'Clicking Fork as What-If shows confirmation pill (160ms) with deep link to F80 / F222 Stage 4.'],
    ],
    where: [
      ['Chat Surfaces', 'app/src/views/AgentTab.jsx & app/src/views/simple/SimpleChatPane.jsx'],
      ['Playbooks', 'app/src/agent/simplePlaybooks.js (SDPM_VALUE_PLAYBOOKS; SIMPLE_PLAYBOOKS stays 6)'],
      ['MCP & RLVR', 'server/bridge/ + tools/rl/rlvr_dataset.jsonl (144 deterministic tasks verified)'],
    ],
    notesHtml: `<div class="note"><b>Click Fork as What-If on Any Skedy Card:</b> Saves the proposed edit batch into F80 Scenarios with its full 6-bar ΔV waterfall while keeping the live baseline untouched.</div>
<div class="note pn"><b>Exists:</b> Skedy T1 proposal cards (Accept/Reject + finish wd delta), 6 SIMPLE_PLAYBOOKS, and P6 CRUD MCP tools. <b>Missing:</b> Deterministic ΔE[V] &amp; ΔP(Target) strip on proposal cards, Fork-as-What-If action, 6 lifecycle SDPM_VALUE_PLAYBOOKS, and solv.value.* MCP tools.</div>`,
    states: [
      {
        id: 'before',
        label: 'Before',
        entry: 'Click Solvarium > Agents & MCP (F173) or open Skedy chat pane',
        data: 'server/bridge/p6CrudTools.mjs',
      },
      {
        id: 'after',
        label: 'After · Skedy Value Card',
        entry: 'Open Skedy Chat > run Maximize Value What-If > inspect T1 Proposal Value Strip',
        data: 'Riverside Depot & Solar VBP Golden',
        bodyHtml: `<div class="w-hdr">
  <div class="w-ttl"><span class="w-code">SKEDY</span>Value-Grounded AI Copilot · Deterministic Engine Proposal (ADR 0004)</div>
  <div class="w-acts">
    <button type="button" class="btn" data-does="Fork Skedy proposal into F80 Scenarios without mutating live project" data-feature="SDV21">Fork as What-If</button>
    <button type="button" class="btn" data-does="Reject proposal leaving schedule unchanged" data-feature="SDV20">Reject</button>
    <button type="button" class="btn pri" data-does="Accept proposal atomically with 1-step Undo" data-feature="SDV20">Accept Proposal (+$1.15M)</button>
  </div>
</div>
<div class="pad">
  <div class="panel part" data-feature="SDV20">
    <span class="parttag">PARTIAL · SDV20 · DETERMINISTIC VALUE IMPACT STRIP ON SKEDY T1 CARDS</span>
    <div class="ptitle"><span>Proposal #P-04 · Compress ACT-A (-3 wd) &amp; Re-level via rcpsp-rl</span><span><span class="pill ok">VALUE CREATION</span></span></div>
    <div class="grid4">
      <div class="kpi"><span>Δ Finish (Engine)</span><b>-5.7 wd</b><small>126.7 wd → 121.0 wd</small></div>
      <div class="kpi"><span>Δ Expected Value E[V]</span><b>+$1,154,000</b><small>$17.27M → $18.42M</small></div>
      <div class="kpi"><span>Δ SDPM P(Meet Target)</span><b>+20.2 pts</b><small>58.2% → 78.4% (P75 met)</small></div>
      <div class="kpi"><span>Δ Buffer Consumed</span><b>-40.7 pts</b><small>62.1% Watch → 21.4% OK</small></div>
    </div>
    <div class="where">
      <span><b>Why it creates value (Engine Verified):</b> Eliminates 2.80 d of pDRAG on ACT-A (+$700k) and 1.82 d via RL crew leveling (+$550k) for -$96k direct crash cost.</span>
    </div>
  </div>
  <div class="panel new" data-feature="SDV21">
    <span class="newtag">NEW · SDV21 · NON-MUTATING FORK TO F80 / F222 WHAT-IF</span>
    <div class="ptitle"><span>Safe Counterfactual Exploration</span><span>1-Click Undo Guaranteed</span></div>
    <div class="where"><span><b>Zero Hallucination Contract:</b> Skedy proposes edits via resolveEditIntent; engine.js + valueFunction.js compute every metric on the card.</span></div>
  </div>
</div>`,
      },
      {
        id: 'playbooks',
        label: '6 SDPM Value Playbooks',
        entry: 'Open Simple Mode or Skedy Chat > click Lifecycle Value Playbooks drawer',
        data: 'app/src/agent/simplePlaybooks.js (SDPM_VALUE_PLAYBOOKS)',
        bodyHtml: `<div class="w-hdr">
  <div class="w-ttl"><span class="w-code">PLAYBOOKS</span>6 Full-Lifecycle SDPM &amp; VBP Playbooks (Offline Deterministic Ready)</div>
  <div class="w-acts">
    <button type="button" class="btn pri" data-does="Run selected deterministic SDPM Value Playbook" data-feature="SDV22">Run Lifecycle Playbook</button>
  </div>
</div>
<div class="pad">
  <div class="panel new" data-feature="SDV22">
    <span class="newtag">NEW · SDV22 · SDPM_VALUE_PLAYBOOKS (KEEPING SIMPLE_PLAYBOOKS === 6)</span>
    <div class="ptitle"><span>Guided Tendering-to-Handover Copilot Workflows</span><span>Works With or Without LLM Key</span></div>
    <table class="tbl">
      <thead><tr><th style="width:76px">Stage</th><th>Playbook Title</th><th>Deterministic Engine Output</th></tr></thead>
      <tbody>
        <tr><td class="mono">Stage 1</td><td><b>Tender VBP Bid &amp; Reserve Pricer</b></td><td>Computes 3-scenario P75 time/cost reserves, Vd, Client NPV &amp; Builder Margin</td></tr>
        <tr><td class="mono">Stage 2</td><td><b>Lock SDPM Targets &amp; Critical Schedule</b></td><td>Runs fixTargets + backward criticalSchedule and stamps baseline</td></tr>
        <tr><td class="mono">Stage 3</td><td><b>Fever-Chart &amp; Value Needle Audit</b></td><td>Scores buffer burn %, P(Target) drift, and Value Creation/Destruction</td></tr>
        <tr class="hi"><td class="mono">Stage 4</td><td><b>Rank Top pDRAG × Vd Risks &amp; Recover</b></td><td>Ranks ΔVi = CI × DRAG × Vd and proposes top net-ΔE[V] recovery</td></tr>
        <tr><td class="mono">Stage 5</td><td><b>COD / RFSU Subsystem Gate Check</b></td><td>Lists driving pDRAG blockers to RFSU/COD and capped LD exposure</td></tr>
        <tr><td class="mono">Stage 6</td><td><b>Cited Handover &amp; Entitlement Dossier</b></td><td>Generates [1]..[n] cited close-out report via handoverDraft + valueFunction</td></tr>
      </tbody>
    </table>
  </div>
</div>`,
      },
      {
        id: 'mcp',
        label: 'MCP & Ratchet Gates',
        entry: 'Click Solvarium > Agents & MCP (F173) > inspect solv.value.* & Ratchet Suite',
        data: 'server/bridge/ + tools/rl/rlvr_dataset.jsonl',
        bodyHtml: `<div class="w-hdr">
  <div class="w-ttl"><span class="w-code">F173</span>Deterministic solv.value.* &amp; solv.sdpm.* MCP Tools + Repo Ratchets</div>
  <div class="w-acts">
    <button type="button" class="btn" data-does="Execute solv.value.pdrag MCP dry-run check" data-feature="SDV23">Test solv.value.pdrag</button>
    <button type="button" class="btn pri" data-does="Verify all Solvarium code and UI ratchet gates" data-feature="SDV24">Run Ratchet Gate Suite</button>
  </div>
</div>
<div class="pad">
  <div class="grid2">
    <div class="panel new" data-feature="SDV23">
      <span class="newtag">NEW · SDV23 · SOLV.VALUE.* &amp; SOLV.SDPM.* MCP/CLI</span>
      <div class="ptitle"><span>4 New Deterministic Agent Tools</span><span>Dry-Run Safe</span></div>
      <div class="where">
        <span><b>solv.value.evaluate:</b> Client/Contractor/Joint V(π), E[V], P50/P80 NPV.</span>
        <span><b>solv.value.pdrag:</b> Full DRAG, CI, pDRAG, Vd, ΔVi table.</span>
        <span><b>solv.value.whatif_rank:</b> Ranks candidate branches by ΔE[V].</span>
        <span><b>solv.sdpm.fever_status:</b> Fixed-target buffer zone &amp; gate verdict.</span>
      </div>
    </div>
    <div class="panel new" data-feature="SDV24">
      <span class="newtag">NEW · SDV24 · RATCHET &amp; RLVR TRAINING PARITY</span>
      <div class="ptitle"><span>Zero-Regression Guards</span><span>144/144 RLVR Tasks</span></div>
      <div class="where">
        <span><b>Ratchets:</b> 0 JSX literals · 0 raw CSS hex/px · 0 comment growth (&lt;=26091) · 0 bare catch · EN/ID locale parity · 0 client codes.</span>
        <span><b>Local LLM RLVR:</b> 144 tasks in tools/rl/rlvr_dataset.jsonl train Qwen on exact V(π) &amp; SDPM gates.</span>
      </div>
    </div>
  </div>
</div>`,
      },
    ],
    stories: [
      { id: 'SDV20', src: 'VS-7', status: 'partial', summary: 'Deterministic Value Impact Strip (ΔE[V], ΔP(Target), ΔBuffer %, Value Creation badge) on Skedy T1 cards.', exists: 'Skedy proposal cards show edit count and finish delta in working days', missing: 'Engine-computed ΔE[V], ΔP(Target), buffer delta, and Value Creation/Destruction badge', location: 'AgentTab.jsx, SimpleChatPane.jsx', does: 'Attach deterministic valueFunction deltas to every T1 proposal card', accept: 'All card figures come from engine; Accept/Undo atomic.' },
      { id: 'SDV21', src: 'VS-7', status: 'new', summary: 'One-click "Fork as What-If" action on Skedy proposal cards saving to F80 / F222.', location: 'AgentTab.jsx, SimpleChatPane.jsx, F80 store', does: 'Save proposed schedule branch without mutating active project', accept: 'Fork creates F80 scenario with identical E[V]; api.project() unchanged.' },
      { id: 'SDV22', src: 'VS-7', status: 'new', summary: 'Export 6 lifecycle SDPM_VALUE_PLAYBOOKS in simplePlaybooks.js keeping SIMPLE_PLAYBOOKS.length === 6.', location: 'app/src/agent/simplePlaybooks.js', does: 'Provide 1-click Tender-to-Handover VBP playbooks offline and online', accept: 'test-simple-workbench.mjs green (SIMPLE_PLAYBOOKS === 6).' },
      { id: 'SDV23', src: 'VS-7', status: 'new', summary: 'Expose solv.value.{evaluate,pdrag,whatif_rank} and solv.sdpm.fever_status MCP/CLI tools.', location: 'server/bridge/ + F173', does: 'Give external MCP agents and local Qwen4 exact VBP & SDPM tools', accept: 'test:mcp and test:bridge verify all 4 tools.' },
      { id: 'SDV24', src: 'VS-7', status: 'new', summary: 'Full Solvarium ratchet compliance (JSX literals, CSS tokens, comment cap, safe catch, i18n, privacy).', location: 'app/src/** + app/scripts/**', does: 'Keep every repo ratchet and AIRL baseline 100% green', accept: '0 new failures across gate.mjs, test:rules, test:jsx-literals, test:airl-clash.' },
    ],
  },
];
