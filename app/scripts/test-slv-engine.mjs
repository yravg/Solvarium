import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { deepStrictEqual } from 'node:assert/strict';
import { engineApi } from '../src/engine/engineApi.js';

const here = dirname(fileURLToPath(import.meta.url));
const pkg = join(here, '..', 'src', 'engine', 'wasm', 'pkg');
if (!existsSync(join(pkg, 'solvarium_wasm_bg.wasm'))) {
  console.log('FAIL  WASM package not built; run node scripts/build-engine-wasm.mjs');
  process.exit(1);
}
const mod = await import(pathToFileURL(join(pkg, 'solvarium_wasm.js')).href);
mod.initSync({ module: readFileSync(join(pkg, 'solvarium_wasm_bg.wasm')) });
engineApi.flag = true;
await engineApi.load(mod);

let passed = 0, failed = 0;
const check = (cond, msg) => {
  if (cond) { passed++; }
  else { failed++; console.log('FAIL  ' + msg); }
};

const richDoc = {
  manifest: {
    format: 'SLV1',
    schema_version: 1,
    created_by: 'test-slv-engine',
    origin_format: 'slv',
    sha256_ir: '',
    has_source_envelope: false,
  },
  project: {
    header: {
      id: 'EPCI-01',
      code: 'EPCI-JACKET',
      name: 'Offshore Platform EPCI Master Schedule',
      eps_node_id: 'EPS-OFFSHORE',
      data_date_min: 0,
      plan_start_min: 0,
      must_finish_by_min: 200000,
      currency: 'USD',
      hours_per_day: 8.0,
      sched_options: {
        progress_mode: 'Retained logic',
        lag_cal_mode: 'rcal_Predecessor',
        float_type: 'FT_FF',
        critical_type: 'CT_TotFloat',
        critical_threshold_min: 0,
        use_expected_finish: true,
        use_must_finish_by: false,
        open_ends_critical: false,
        outer_depend: 'SD_None',
        ignore_other_projects: false,
        level_within_float: true,
        direction: 'ASAP',
      },
      access_meta: { owner: 'EPC-Team', classification: 'internal' },
    },
    wbs_structures: [
      {
        id: 'primary',
        name: 'Primary WBS',
        is_primary: true,
        nodes: [
          { id: 'W1', code: '1.0', name: 'Engineering', parent_id: null, structure_id: 'primary', sort_order: 1, obs_id: 'OBS1' },
          { id: 'W2', code: '2.0', name: 'Fabrication & Offshore T&I', parent_id: null, structure_id: 'primary', sort_order: 2, obs_id: 'OBS2' },
        ],
      },
      {
        id: 'cbs_wbs',
        name: 'Cost Breakdown WBS',
        is_primary: false,
        nodes: [{ id: 'CW1', code: 'C1', name: 'Marine Spread', parent_id: null, structure_id: 'cbs_wbs', sort_order: 1, obs_id: null }],
      },
    ],
    calendars: [
      {
        id: 'cal_5d',
        name: '5-Day 8h',
        base_id: null,
        is_default: true,
        hours_per_day: 8.0,
        week_shifts: [[], [{ start_min: 480, end_min: 960 }], [{ start_min: 480, end_min: 960 }], [{ start_min: 480, end_min: 960 }], [{ start_min: 480, end_min: 960 }], [{ start_min: 480, end_min: 960 }], []],
        exceptions: {},
      },
    ],
    activities: [
      {
        id: 'A1', code: 'ENG-100', name: 'Detailed Engineering', kind: 'duration', status: 'NotStart',
        duration_type: 'fixed_dur_units', pct_type: 'physical', direction: 'ASAP',
        wbs_id: 'W1', extra_wbs_ids: { cbs_wbs: 'CW1' }, calendar_id: 'cal_5d', resource_calendar_id: null,
        orig_dur_min: 2400, rem_dur_min: 2400, act_dur_min: 0, phys_pct: 0,
        priority: 1, splittable: false, splits: [],
        volume: null, location_from: 0.0, location_to: 100.0, chainage_unit: 'm', bim_zone_refs: ['ZONE-A'],
        uncertainty: { opt_min: 1920, ml_min: 2400, pess_min: 3360, distribution: 'PERT' },
        crash_modes: [{ mode_id: 'FAST', dur_min: 1920, direct_cost: 45000, resource_reqs: { R1: 2 } }],
        hammock_members: [], steps: [{ id: 'ST1', name: 'IFC Issue', weight: 1.0, complete: false, pct_complete: 0, order: 1 }],
        notebooks: [{ topic_id: 'NB1', topic_name: 'Basis', text: 'Design basis rev A' }],
        codes: { DISC: 'STR' }, udfs: { area: 'Topsides' }, formulas: { score: 'dur * 2' },
      },
      {
        id: 'A2', code: 'FAB-200', name: 'Jacket Welding (Volume)', kind: 'productivity', status: 'NotStart',
        duration_type: 'fixed_dur_units', pct_type: 'physical', direction: 'ASAP',
        wbs_id: 'W2', extra_wbs_ids: {}, calendar_id: 'cal_5d', resource_calendar_id: null,
        orig_dur_min: 4800, rem_dur_min: 4800, act_dur_min: 0, phys_pct: 25,
        priority: 2, splittable: true, splits: [],
        volume: { plan: 160.0, fact: 40.0, unit: 'mt', prod_per_hr: 2.0 },
        location_from: 100.0, location_to: 350.0, chainage_unit: 'm', bim_zone_refs: ['ZONE-B'],
        uncertainty: { opt_min: 3600, ml_min: 4800, pess_min: 6200, distribution: 'Triangular' },
        crash_modes: [], hammock_members: [], steps: [], notebooks: [], codes: {}, udfs: {}, formulas: {},
      },
      {
        id: 'A3', code: 'TI-300', name: 'Offshore Heavy Lift', kind: 'duration', status: 'NotStart',
        duration_type: 'fixed_dur_units', pct_type: 'duration', direction: 'ASAP',
        wbs_id: 'W2', extra_wbs_ids: {}, calendar_id: 'cal_5d', resource_calendar_id: null,
        orig_dur_min: 1920, rem_dur_min: 1920, act_dur_min: 0, phys_pct: 0,
        priority: 1, splittable: false, splits: [],
        volume: null, location_from: 350.0, location_to: 500.0, chainage_unit: 'm', bim_zone_refs: ['ZONE-C'],
        uncertainty: null, crash_modes: [], hammock_members: [], steps: [], notebooks: [], codes: {}, udfs: {}, formulas: {},
      },
    ],
    relationships: [
      { id: 'L1', pred_id: 'A1', succ_id: 'A2', link_type: 'FS', lag_kind: 'time_min', lag_value: 0, lag_min: 0, use_in_sched: true },
      { id: 'L2', pred_id: 'A2', succ_id: 'A3', link_type: 'SS', lag_kind: 'vol_pct', lag_value: 50.0, lag_min: 0, use_in_sched: true },
    ],
    resources: [
      {
        id: 'R1', code: 'WELD-CREW', name: 'Structural Welding Crew', kind: 'Crew', max_units: 4.0,
        crew_members: ['W1', 'W2'], skill_tags: ['6G'],
        rate_tiers: [{ effective_from_min: 0, prices: [85, 95, 110, 125, 150], overtime_factor: 1.5, cost_per_use: 500, max_units_per_hr: 4 }],
        cost_components: [{ id: 'CC1', name: 'Labor', kind: 'direct', unit_cost: 85, fixed_cost: 0, currency: 'USD' }],
      },
    ],
    roles: [{ id: 'RL1', code: 'LEAD', name: 'Lead Engineer', rate_tiers: [{ effective_from_min: 0, prices: [120, 135, 150, 165, 180], overtime_factor: 1.5, cost_per_use: 0, max_units_per_hr: 1 }] }],
    assignments: [
      { id: 'AS1', activity_id: 'A1', resource_id: 'R1', role_id: 'RL1', target_units: 40, actual_units: 10, remaining_units: 30, target_cost: 0, actual_cost: 0, remaining_cost: 0, rate_tier: 1, rate_source: 'resource', lag_min: 0, overtime_factor: 1.0, curve_id: 'C_BELL', manual_period_units: {} },
      { id: 'AS2', activity_id: 'A2', resource_id: 'R1', target_units: 80, actual_units: 20, remaining_units: 60, target_cost: 0, actual_cost: 0, remaining_cost: 0, rate_tier: 0, rate_source: 'resource', lag_min: 0, overtime_factor: 1.0, curve_id: null, manual_period_units: {} },
    ],
    expenses: [{ id: 'EX1', activity_id: 'A3', cost_account_id: 'CA1', name: 'Crane Barge Mob', accrual_type: 'Start', budgeted_cost: 250000, actual_cost: 50000, remaining_cost: 200000, auto_compute: false }],
    curves: [{ id: 'C_BELL', name: 'Bell Shaped', points: [0, 1, 2, 3, 5, 7, 8, 9, 10, 10, 10, 9, 8, 7, 5, 3, 2, 1, 0, 0, 0] }],
    financial_periods: [{ id: 'FP1', name: '2026-Q1', start_min: 0, end_min: 129600, locked: false }],
    step_templates: [{ id: 'STPL1', name: 'IFC Gate', steps: [{ id: 'S1', name: 'IDC', weight: 0.4, complete: false, pct_complete: 0, order: 1 }, { id: 'S2', name: 'IFC', weight: 0.6, complete: false, pct_complete: 0, order: 2 }] }],
    cost_accounts: [{ id: 'CA1', code: '5000', name: 'Offshore Marine', parent_id: null, description: 'Heavy lift vessels' }],
    code_types: [{ id: 'CT1', scope: 'activity', name: 'Discipline', values: [{ id: 'CV1', code: 'STR', name: 'Structural', parent_id: null, color: '#2563eb' }] }],
    udf_defs: [{ id: 'UDF1', scope: 'activity', name: 'Area', data_type: 'text', formula: null }],
    formulas: { risk_index: 'dur / 480' },
    registers: { issues: [{ id: 'ISS-1', title: 'Permit delay' }] },
    global_change_rules: [{ name: 'Tag Critical', ifAll: [], thenOps: [] }],
  },
  baselines: {
    project_slot: 'BL0',
    primary_slot: 'BL1',
    secondary_slot: null,
    tertiary_slot: null,
    snapshots: [{ id: 'BL0', name: 'Contract Baseline Rev 0', slot: 'project', data_date_min: 0, created_at_iso: '2026-12-17T00:00:00Z', activities: [{ id: 'A1', es_min: 0, ef_min: 2400 }], summary: { makespan_min: 8000 } }],
    evm_configs: { method: 'earned_value' },
  },
  risk: {
    distributions: [{ activity_id: 'A1', dist_type: 'PERT', opt_min: 1920, ml_min: 2400, pess_min: 3360, correlation_group_id: 'CG1' }],
    risk_register: [{ id: 'RSK1', code: 'R-01', title: 'Weather standby', kind: 'threat', probability: 0.4, impact_min: 2400, impact_cost: 120000, post_mitigation_prob: 0.2, post_mitigation_impact_min: 960, linked_activity_ids: ['A3'], status: 'open' }],
    correlation_groups: [{ id: 'CG1', name: 'Steel Supply', coefficient: 0.65, activity_ids: ['A1', 'A2'] }],
    weather_windows: [{ id: 'WW1', name: 'Monsoon', month_probabilities: [0.3, 0.2, 0.1, 0.05, 0.05, 0.1, 0.15, 0.15, 0.2, 0.25, 0.35, 0.4], activity_ids: ['A3'] }],
    mc_settings: { iterations: 2000, seed: 77, include_risk_register: true, include_weather: true, percentiles: [10, 50, 80, 90] },
    cached_outputs: { p50_min: 9600, p80_min: 11520 },
  },
  optimization: {
    airl_config: { mode: 'fast', seed: 42 },
    rcpsp_config: { multiMode: true },
    nsga2_config: { popSize: 40, gens: 50 },
    crashing_curves: [{ activity_id: 'A1', normal_dur_min: 2400, crash_dur_min: 1920, normal_cost: 30000, crash_cost: 45000 }],
    priority_rules: [{ id: 'PR1', name: 'Work First', kind: 'wasm', expression: '-(dur * units)' }],
    leveling_config: { withinFloat: true },
    pareto_scenarios: [{ id: 'PS1', label: 'Balanced', makespan_min: 8640, total_cost: 280000, peak_overload: 0, order: ['A1', 'A2', 'A3'], metrics: { hv: 0.84 } }],
  },
  forensics: {
    delay_events: [{ id: 'DE1', code: 'DE-001', title: 'Late AFC Steel Drawings', liability: 'employer', start_min: 480, duration_min: 1440, impacted_activity_ids: ['A2'], clause_ref: 'Clause 8.4' }],
    fragnets: [{ id: 'FG1', delay_event_id: 'DE1', name: 'AFC Delay Fragnet', activities: [], relationships: [] }],
    tia_windows: [{ id: 'W01', name: 'Window 1', start_min: 0, end_min: 14400, baseline_id: 'BL0', update_id: 'UPD1', critical_delay_min: 1440 }],
    analyses: [{ id: 'FA1', method: 'TIA', name: 'TIA Windows Rev 1', results: { eot_days: 3 } }],
    eot_claims: [{ id: 'EOT1', ref_no: 'EOT-01', title: 'AFC Steel Delay', claimed_days: 3.0, approved_days: 0.0, status: 'submitted', delay_event_ids: ['DE1'] }],
    contract_terms: { exhibit_c_cap_pct: 10 },
    ld_milestones: [{ id: 'LD1', name: 'Mechanical Completion', activity_id: 'A3', contract_date_min: 15000, daily_rate: 50000, cap_amount: 5000000 }],
    notices: [{ id: 'N1', ref: 'NOT-001', status: 'issued' }],
    claim_packs: [{ id: 'CP1', title: 'Claim Pack 01' }],
  },
  generative: {
    bim_ifc_refs: [{ id: 'BIM1', ifc_guid: '2O2Fr$t4X7Zf8NOew3FLOH', element_name: 'Jacket Leg A1', model_uri: 'models/jacket.ifc', activity_ids: ['A2'] }],
    spatial_zones: [{ id: 'ZONE-A', name: 'Yard Bay 1', max_crews: 3, adjacent_zone_ids: ['ZONE-B'] }],
    recipes: [{ id: 'REC1', name: 'Jacket Assembly', steps: [{ op: 'fitup' }, { op: 'weld' }] }],
    boq_items: [{ id: 'BOQ1', code: 'ST-01', description: 'Primary Steel', quantity: 160, unit: 'mt', unit_rate: 4200, activity_ids: ['A2'] }],
    crew_catalog: [{ id: 'CREW-1', size: 6 }],
    material_catalog: [{ id: 'MAT-1', name: 'S355 Steel' }],
    skedy_runs: [{ id: 'SK1', prompt: 'Accelerate welding by 15%' }],
    time_location: { axis_unit: 'm', min_station: 0, max_station: 500, time_buffer_min: 480, space_buffer: 25, zones: [] },
    xlg_graph: { nodes: ['A1', 'A2', 'A3'], edges: [['A1', 'A2']] },
  },
  quality_and_field: {
    dcma_thresholds: { missing_logic_max_pct: 5.0, high_float_max_pct: 5.0 },
    fuse_snapshots: [{ date: '2026-12-17', score: 94 }],
    global_change_rules: [{ id: 'GC1', name: 'Mark Heavy Lift' }],
    saved_filters: [{ id: 'FLT1', name: 'Critical Offshore' }],
    custom_reports: [{ id: 'RPT1', name: 'Weekly Client Progress' }],
    field_logs: [{ id: 'FL1', date: '2026-12-16', note: 'Crane certified' }],
    daily_records: [{ id: 'DR1', workers: 42 }],
    review_drafts: [{ id: 'RD1', status: 'open' }],
    provenance_log: [{ batch_id: 'B1', schema: 'solvarium-changes/1', actor: 'slv-wave-a', timestamp_iso: '2026-12-17T00:00:00Z', summary: 'Initial seed', op_count: 3 }],
  },
  views: {
    layouts: [{ id: 'LAY1', name: 'P6 Classic', columns: ['code', 'name', 'orig_dur'] }],
    gantt_overlays: { progressLine: true, curtains: [{ label: 'Monsoon', start: 1000, end: 3000 }] },
    workspace_state: { activeTab: 'gantt', splitMode: 'horizontal' },
  },
  extensions: {
    namespaces: {
      F200: { schema_version: 1, payload: { signoffs: [{ id: 'S1', role: 'PCM', approved: true }] } },
      F213: { schema_version: 1, payload: { lastTab: 'rates' } },
      F999: { schema_version: 2, payload: { futurePlugin: true, tags: ['alpha', 'beta'] } },
    },
  },
  dictionaries: {
    schema_version: 3,
    calendars: [], resources: [], roles: [], cost_accounts: [], step_templates: [], curves: [], financial_periods: [], code_types: [], udf_defs: [],
    usage_index: { 'calendar:cal_5d': [{ project_id: 'EPCI-01', entity_count: 3 }] },
  },
  envelope: null,
};

const enc = engineApi.slvEncode(richDoc);
check(enc.ok && enc.byteLength > 200, `slvEncode richDoc ok (${enc.byteLength} bytes)`);
const slvBytes = Uint8Array.from(Buffer.from(enc.base64, 'base64'));

const det = engineApi.slvDetectFormat(slvBytes);
check(det.ok && det.detected.format === 'slv', `slvDetectFormat -> ${det.detected && det.detected.format}`);

const val = engineApi.slvValidate(slvBytes);
check(val.ok && val.report.valid && val.report.checksums_verified >= 10, `slvValidate ok (${val.report && val.report.checksums_verified} checksums)`);

const dec = engineApi.slvDecode(slvBytes);
check(dec.ok, 'slvDecode richDoc ok');
const enc2 = engineApi.slvEncode(dec.document);
check(enc2.ok && enc2.base64 === enc.base64, 'SLV1 re-encode is byte-identical');
const dec2 = engineApi.slvDecode(Uint8Array.from(Buffer.from(enc2.base64, 'base64')));
check(dec2.ok, 'slvDecode 2nd pass ok');
for (const domain of ['project', 'baselines', 'risk', 'optimization', 'forensics', 'generative', 'quality_and_field', 'views', 'extensions', 'dictionaries']) {
  let eq = true;
  try {
    if (domain === 'project') {
      deepStrictEqual(dec2.document.project, dec.document.project);
      if (dec.document.project.activities.length !== 3 || dec.document.project.activities[1].volume.plan !== 160) eq = false;
      if (dec.document.project.wbs_structures.length !== 2 || dec.document.project.curves.length !== 1) eq = false;
    } else {
      deepStrictEqual(dec.document[domain], richDoc[domain]);
    }
  } catch { eq = false; }
  check(eq, `0 lost fields in domain "${domain}"`);
}

const cpmRes = engineApi.slvSolveCpm(dec.document);
check(cpmRes.ok && cpmRes.result.makespan_min > 0, `slvSolveCpm ok (makespan=${cpmRes.result && cpmRes.result.makespan_min} min)`);

const lvlRes = engineApi.slvLevel(dec.document, { levelWithinFloat: true });
check(lvlRes.ok, 'slvLevel ok');

const costRes = engineApi.slvCostRollup(dec.document, 0);
check(costRes.ok && costRes.rollup.bac > 250000, `slvCostRollup ok (BAC=${costRes.rollup && costRes.rollup.bac})`);

for (const eng of ['cpm', 'p6_cpm', 'airl', 'opt', 'rcpsp', 'fuse', 'fields']) {
  const ad = engineApi.slvRunAdapter(dec.document, eng);
  check(ad.ok, `slvRunAdapter(${eng}) ok`);
}

const xerOut = engineApi.slvExportForeign(dec.document, 'xer_multi_baseline');
check(xerOut.ok && xerOut.text.includes('Contract Baseline Rev 0'), 'export xer_multi_baseline ok');
const xerBack = engineApi.slvImportForeign('xer', new TextEncoder().encode(xerOut.text), 'roundtrip.xer');
check(xerBack.ok && xerBack.document.project.activities.length === 3, 'import xer round-trip ok');

const p6Out = engineApi.slvExportForeign(dec.document, 'p6xml_multi_baseline');
check(p6Out.ok && p6Out.text.includes('<BaselineProject>'), 'export p6xml_multi_baseline ok');
const p6Back = engineApi.slvImportForeign('p6xml', new TextEncoder().encode(p6Out.text), 'roundtrip.xml');
check(p6Back.ok && p6Back.document.project.activities.length === 3, 'import p6xml round-trip ok');

const mspOut = engineApi.slvExportForeign(dec.document, 'mspdi');
check(mspOut.ok && mspOut.text.includes('<Project'), 'export mspdi ok');
const mspBack = engineApi.slvImportForeign('mspdi', new TextEncoder().encode(mspOut.text), 'roundtrip_msp.xml');
check(mspBack.ok && mspBack.document.project.activities.length === 3, 'import mspdi round-trip ok');

const xlsxOut = engineApi.slvExportForeign(dec.document, 'xlsx');
check(xlsxOut.ok && xlsxOut.workbook.sheets.TASK.rows.length === 3, 'export multi-sheet xlsx ok');
const wb2 = structuredClone(xlsxOut.workbook);
wb2.sheets.TASK.rows[0][2] = 'Detailed Engineering Rev B';
const diffOut = engineApi.slvDiffXlsx(xlsxOut.workbook, wb2);
check(diffOut.ok && diffOut.diffs.length === 1 && diffOut.diffs[0].field === 'task_name', 'slvDiffXlsx detects field diff');

const mergeRes = engineApi.slvMergeApply(dec.document, xerBack.document, { mode: 'merge_update', default_action: 'keep', per_dict: { calendar: 'copy' } });
check(mergeRes.ok && mergeRes.result.rollback_snapshot.project.activities.length === 3, 'slvMergeApply + rollback snapshot ok');

const jsProj = engineApi.slvToJsProject(dec.document);
check(jsProj.ok && jsProj.project.activities.length === 3 && jsProj.project.ext.F999.futurePlugin === true, 'slvToJsProject preserves activities & ext');
const fromJs = engineApi.slvFromJsProject(jsProj.project);
check(fromJs.ok && fromJs.document.project.activities.length === 3 && fromJs.document.extensions.namespaces.F999.payload.futurePlugin === true, 'slvFromJsProject round-trip ok');

const win1251 = new Uint8Array([0xC0, 0xC1, 0xC2, 0xC3, 0xC4, 0xC5]);
const det1251 = engineApi.slvDetectFormat(win1251);
check(det1251.ok && det1251.detected.encoding === 'windows-1251', `encoding sniff windows-1251 (${det1251.detected && det1251.detected.encoding})`);

console.log(`slv-engine: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
