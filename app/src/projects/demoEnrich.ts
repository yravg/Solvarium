// Clean-room demo enrichment helper: attaches full Spider-Project / MeuPredio engineering depth
// (F32 costs & formulas, F58 cost centres, F59 materials & stock, F64 financing tranches, F49 UDFs/enums,
// F72 Time x Location / LOB chart, F21 OBS/MBS/RBS, F213 enterprise dictionaries, F214 EPS, TIA fragnet & 3-point risk)
// without modifying engine.js or altering CPM durations / logic / benchmark makespans.
import { seedModel } from '../workspace/logic/costModel.js';
import { emptyMaterials } from '../workspace/logic/materials.js';
import { emptyFunding } from '../workspace/logic/finance.ts';
import { deriveChart, toF72, addChart } from '../analysis/tlchart/derive.ts';
import { makeCalendar } from '../engine/engine.js';

export interface DomainMaterialSpec {
  code: string;
  name: string;
  unit: string;
  price: number;
}

export interface EnrichDemoOptions {
  stepSpan?: number;
  locUnit?: string;
  chartName?: string;
  epsPath?: string[];
}

const DOMAIN_MATERIALS: Record<string, readonly DomainMaterialSpec[]> = {
  riverside: [
    { code: 'CONC35', name: 'Ready-mix concrete C35/45', unit: 'm3', price: 148 },
    { code: 'REBAR', name: 'Reinforcing steel B500B', unit: 't', price: 960 },
    { code: 'STEEL', name: 'Structural steelwork S355', unit: 't', price: 2450 },
    { code: 'ASPH', name: 'Yard surfacing asphalt', unit: 't', price: 118 },
    { code: 'DSL', name: 'Site plant diesel fuel', unit: 'l', price: 1.55 },
  ],
  offshore: [
    { code: 'GROUT', name: 'Subsea pile grout', unit: 't', price: 420 },
    { code: 'PIPE24', name: '24-inch coated linepipe', unit: 'm', price: 680 },
    { code: 'ANODE', name: 'Sacrificial Al-Zn anodes', unit: 'pcs', price: 310 },
    { code: 'MGO', name: 'Marine gas oil (MGO)', unit: 'l', price: 1.35 },
  ],
  fpso: [
    { code: 'DH36', name: 'AH36/DH36 Marine Hull Steel Plate', unit: 't', price: 1420 },
    { code: 'S355', name: 'S355G10+M Primary Module Structural Steel', unit: 't', price: 2380 },
    { code: 'SDSS', name: 'UNS S32750 Super-Duplex Process Piping', unit: 'm', price: 940 },
    { code: 'FLEX', name: '10-Inch Sour-Service Lazy-Wave Flexible Riser', unit: 'm', price: 2650 },
    { code: 'MGO', name: 'Low-Sulphur Marine Gas Oil (ISO 8217 DMA)', unit: 'l', price: 1.32 },
  ],
  refinery: [
    { code: 'TUBE', name: 'Alloy radiant furnace tubes', unit: 'm', price: 890 },
    { code: 'GASK', name: 'Spiral-wound flange gaskets', unit: 'pcs', price: 75 },
    { code: 'REFR', name: 'Castable refractory lining', unit: 't', price: 1250 },
    { code: 'INSUL', name: 'Mineral wool pipe insulation', unit: 'm2', price: 64 },
  ],
  road: [
    { code: 'AGG', name: 'Crushed granite sub-base', unit: 'm3', price: 42 },
    { code: 'ASPH', name: 'Polymer-modified asphalt', unit: 't', price: 115 },
    { code: 'CONC40', name: 'Bridge deck concrete C40/50', unit: 'm3', price: 162 },
    { code: 'DSL', name: 'Heavy plant diesel', unit: 'l', price: 1.48 },
  ],
  tower: [
    { code: 'CONC50', name: 'High-strength concrete C50/60', unit: 'm3', price: 175 },
    { code: 'REBAR', name: 'Deformed rebar B500', unit: 't', price: 980 },
    { code: 'CURT', name: 'Unitised facade curtainwall', unit: 'm2', price: 640 },
    { code: 'GYP', name: 'Fire-rated partition board', unit: 'm2', price: 28 },
  ],
  hospital: [
    { code: 'MEDGAS', name: 'Medical copper gas piping', unit: 'm', price: 145 },
    { code: 'HEPA', name: 'Clinical HEPA ceiling units', unit: 'pcs', price: 1850 },
    { code: 'VINYL', name: 'Antimicrobial clinical flooring', unit: 'm2', price: 92 },
    { code: 'PART', name: 'Lead-lined & acoustic partitions', unit: 'm2', price: 135 },
  ],
  datacentre: [
    { code: 'BUSWAY', name: '4000A copper busway', unit: 'm', price: 920 },
    { code: 'FIBER', name: 'OM4 trunk fibre cabling', unit: 'm', price: 38 },
    { code: 'RAISED', name: 'Heavy-duty raised floor tiles', unit: 'm2', price: 165 },
    { code: 'CHW', name: 'Insulated chilled-water pipe', unit: 'm', price: 210 },
  ],
  software: [
    { code: 'CLOUD', name: 'Cloud compute & staging units', unit: 'k-hr', price: 420 },
    { code: 'LIC', name: 'Security & QA toolchain seats', unit: 'seat', price: 280 },
    { code: 'API', name: 'Partner sandbox API credits', unit: 'pack', price: 650 },
  ],
  harbour: [
    { code: 'BEARING', name: 'Elastomeric bridge bearings', unit: 'pcs', price: 4800 },
    { code: 'MORTAR', name: 'High-strength repair mortar', unit: 't', price: 680 },
    { code: 'CONC45', name: 'Viaduct deck concrete C45/55', unit: 'm3', price: 168 },
    { code: 'REBAR', name: 'Epoxy-coated rebar', unit: 't', price: 1120 },
  ],
};

function floorFromName(name: unknown): number | null {
  const s = String(name || '');
  const pav = /PAV[_\s-]*(\d+)/i.exec(s);
  if (pav) return Number(pav[1]);
  const fl = /Floor\s*(\d+)/i.exec(s);
  if (fl) return Number(fl[1]);
  const zn = /Zone\s*(\d+)/i.exec(s);
  if (zn) return Number(zn[1]);
  const sg = /Segment\s*(\d+)/i.exec(s);
  if (sg) return Number(sg[1]);
  const hl = /Hall\s*(\d+)/i.exec(s);
  if (hl) return Number(hl[1]);
  const pl = /platform\s*(\d+)/i.exec(s);
  if (pl) return Number(pl[1]);
  if (/COBERTURA|ROOF|TOP/i.test(s)) return 6;
  if (/TERREO|GROUND|SUBSTRUCTURE|FOUNDATION|SITE/i.test(s)) return 0;
  return null;
}

/** Ensures a project carries complete Time x Location (F72 + TLC), F32/F58/F59/F64, F49 UDFs, F21 structures,
 *  F213 enterprise dictionaries, F214 EPS path, and multi-calendar exceptions — preserving any existing Spider ext data. */
export function enrichDemoProject<T extends Record<string, any>>(project: T, kind = 'riverside', opts: EnrichDemoOptions = {}): T {
  if (!project || !Array.isArray(project.activities)) return project;
  const acts: Record<string, any>[] = project.activities;
  const res: Record<string, any>[] = project.resources || [];
  const ext: Record<string, any> = { ...(project.ext || {}) };

  // 1. Secondary calendar + public holiday exceptions (without changing defaultCal or activity cal assignments)
  if (project.calendars && Object.keys(project.calendars).length < 2) {
    const H = project.horizon || 365;
    const baseCal = project.calendars[project.defaultCal] || (Object.values(project.calendars)[0] as Record<string, any>);
    const day0 = baseCal ? baseCal.day0 : 0;
    (project as Record<string, any>).calendars = {
      ...project.calendars,
      wd6_ext: makeCalendar('wd6_ext', '6-day Extended Shift (with holidays)', [1, 1, 1, 1, 1, 1, 0], day0, H, { nonWorkDays: [21, 63, 105] }),
      all7_weather: makeCalendar('all7_weather', '7-day Continuous (weather window)', [1, 1, 1, 1, 1, 1, 1], day0, H, { nonWorkDays: [45, 46, 90, 91] }),
    };
  }

  // 2. Location coordinates (TC_START / TC_FINISH) & F49 UDFs
  const wbsList: string[] = [...new Set(acts.map(a => a.wbs || a.phase || 'General'))];
  const wbsIdx = new Map<string, number>(wbsList.map((w, i) => [w, i]));
  const stepSpan = opts.stepSpan || (kind === 'meupredio' ? 1 : 100);
  const locValues: Record<string, Record<string, any>> = {};
  acts.forEach((a, idx) => {
    if (kind === 'harbour' && !a.uf) {
      const disc = a.wbs || a.phase || 'General';
      const riskCls = (a.dur || 0) >= 12 ? 'HIGH' : (a.dur || 0) >= 6 ? 'MED' : 'LOW';
      const boqRef = `BOQ-HAR-${String(idx + 1).padStart(3, '0')}`;
      if (!a.notes) a.notes = `${disc} · ${boqRef} (${riskCls} risk)`;
      locValues[String(a.id)] = { DISC: disc, RISK_CLS: riskCls, BOQ_REF: boqRef };
      return;
    }
    const existingUf = a.uf || {};
    let s = existingUf.TC_START, f = existingUf.TC_FINISH;
    if (s == null || f == null) {
      const fl = floorFromName(a.name) ?? floorFromName(a.wbs || a.phase);
      if (fl != null) {
        s = fl * stepSpan;
        f = (fl + 1) * stepSpan;
      } else {
        const wi = wbsIdx.get(a.wbs || a.phase || 'General') || 0;
        s = wi * stepSpan;
        f = (wi + 1) * stepSpan;
      }
    }
    const riskCls = a.dur >= 10 ? 'High' : a.dur >= 5 ? 'Medium' : 'Low';
    const disc = a.wbs || a.phase || 'General';
    const boqRef = `BOQ-${String(kind).slice(0, 3).toUpperCase()}-${String(idx + 1).padStart(3, '0')}`;
    a.uf = { ...existingUf, TC_START: s, TC_FINISH: f, DISC: disc, RISK_CLS: riskCls, BOQ_REF: boqRef };
    if (!a.notes) a.notes = `${disc} · ${boqRef} (${riskCls} risk)`;
    locValues[String(a.id)] = { TC_START: s, TC_FINISH: f, DISC: disc, RISK_CLS: riskCls, BOQ_REF: boqRef };
  });

  // Merge F49 user fields (preserve existing MeuPredio/Spider fields)
  const f49: Record<string, any> = ext.F49 ? {
    fields: [...(ext.F49.fields || [])],
    values: { ...(ext.F49.values || {}) },
    renames: { ...(ext.F49.renames || {}) },
    ...(ext.F49.enums ? { enums: { ...ext.F49.enums } } : {}),
  } : { fields: [], values: {}, renames: {} };
  const haveField = new Set<string>(f49.fields.map((f: Record<string, any>) => f.code));
  const addField = (def: Record<string, any>) => { if (!haveField.has(def.code)) { f49.fields.push(def); haveField.add(def.code); } };
  addField({ code: 'TC_START', name: opts.locUnit === 'floor' ? 'Floor Start' : 'Location Start', type: 'number', options: [], byFormula: false, formula: '', sumToPhase: '', signal: false, monteCarlo: false, useInRisk: false, useInComparison: true, changeInTables: true, role: '' });
  addField({ code: 'TC_FINISH', name: opts.locUnit === 'floor' ? 'Floor Finish' : 'Location Finish', type: 'number', options: [], byFormula: false, formula: '', sumToPhase: '', signal: false, monteCarlo: false, useInRisk: false, useInComparison: true, changeInTables: true, role: '' });
  addField({ code: 'DISC', name: 'Discipline / WBS Area', type: 'enum', options: wbsList.map(w => ({ value: w, label: w })), byFormula: false, formula: '', sumToPhase: '', signal: false, monteCarlo: false, useInRisk: false, useInComparison: true, changeInTables: true, role: '' });
  addField({ code: 'RISK_CLS', name: 'Risk Class', type: 'enum', options: ['Low', 'Medium', 'High'].map(v => ({ value: v, label: v })), byFormula: false, formula: '', sumToPhase: '', signal: false, monteCarlo: true, useInRisk: true, useInComparison: true, changeInTables: true, role: '' });
  addField({ code: 'BOQ_REF', name: 'Contract BOQ Ref', type: 'text', options: [], byFormula: false, formula: '', sumToPhase: '', signal: false, monteCarlo: false, useInRisk: false, useInComparison: false, changeInTables: true, role: '' });
  for (const [id, vals] of Object.entries(locValues)) {
    f49.values[id] = { ...(f49.values[id] || {}), ...vals };
  }
  ext.F49 = f49;

  // 3. Time x Location (F72 + TLC) — derive chart from TC_START/TC_FINISH while keeping any spiderLayouts
  if (!ext.TLC || !ext.F72 || !ext.F72.series) {
    try {
      const chartName = opts.chartName || `${project.name || kind} — Time x Location`;
      const chart = deriveChart(project, { name: chartName, keys: { start: 'TC_START', finish: 'TC_FINISH' } });
      if (chart) {
        const spiderLayouts = ext.F72 && ext.F72.spiderLayouts ? ext.F72.spiderLayouts : [{ code: 'TL01', name: chartName }];
        ext.F72 = { ...toF72(chart), series: 'res', seriesStyle: {}, spiderLayouts };
        ext.TLC = addChart(ext.TLC || { charts: [] }, chart).lib;
      }
    } catch { /* non-fatal if a project has zero duration activities */ }
  }

  // 4. F32 Cost Components & Entries (only if not already populated by Spider/MeuPredio)
  if (!ext.F32 || !(ext.F32.components || []).length) {
    const m: Record<string, any> = seedModel(project);
    const addComp = (id: string, code: string, name: string, extra: Record<string, any> = {}) => m.components.push({
      id, code, name, basis: 'fixed', unitCost: 1, sched: true, risk: true, calcOvertime: true, doMC: true, system: null,
      discount: 0, npvRate: 0.08, capital: false, quantity: 0, formula: '', funding: false, currency: project.currency || 'USD', ...extra,
    });
    addComp('sp_sbc', 'sbc', 'Subcontract & lump sum');
    addComp('sp_inc', 'inc', 'Indirect overhead (8%)', { formula: "('Cost:lbc' + 'Cost:mcc') * 8%", spiderByFormula: true });
    addComp('sp_cnc', 'cnc', 'Contract value (112%)', { formula: "('Cost:lbc' + 'Cost:mcc' + 'Cost:mtc' + 'Cost:sbc' + 'Cost:inc') * 112%", spiderByFormula: true });
    addComp('sp_fin', 'fin', 'Project financing tranches', { unitCost: -1, funding: true, capital: true });
    const worked = acts.filter(a => a.dur > 0);
    worked.slice(0, 12).forEach((a, i) => {
      m.seq += 1;
      m.entries.push({ id: 'E' + m.seq, comp: 'sp_sbc', kind: 'activity', obj: String(a.id), fix: Math.round((a.dur * 1400 + (i + 1) * 500)), hour: null, vol: null, volume: null, fact: null });
    });
    ext.F32 = m;
  }

  // 5. F59 Materials & Stock (only if not already populated)
  if (!ext.F59 || !(ext.F59.materials || []).length) {
    const M: Record<string, any> = emptyMaterials();
    const list = DOMAIN_MATERIALS[kind] || DOMAIN_MATERIALS.riverside;
    list.forEach((mat, i) => {
      M.materials.push({ id: 'sp_' + mat.code, code: mat.code, name: mat.name, unit: mat.unit, type: 'consumable', price: mat.price, opening: Math.round(50 + i * 25), flag: '', costCode: 'mtc' });
    });
    const worked = acts.filter(a => a.dur > 0);
    // Initial stock supply (negative qty) on first activity + consumption across worked activities
    if (worked.length) {
      list.forEach((mat) => {
        M.seq += 1;
        M.entries.push({ id: 'N' + M.seq, mat: 'sp_' + mat.code, kind: 'activity', obj: String(worked[0].id), mode: 'fixed', qty: -250, rate: 0, timing: 'start', atStart: -250, atFinish: 0, volume: null });
      });
      worked.slice(0, 16).forEach((a, i) => {
        const mat = list[i % list.length];
        M.seq += 1;
        M.entries.push({ id: 'N' + M.seq, mat: 'sp_' + mat.code, kind: 'activity', obj: String(a.id), mode: 'fixed', qty: Math.round(a.dur * 14 + 20), rate: 0, timing: 'even', atStart: 0, atFinish: 0, volume: null });
      });
    }
    ext.F59 = M;
  }

  // 6. F58 Cost Centres (only if not already populated)
  if (!ext.F58 || !(ext.F58.centres || []).length) {
    const matIds = (ext.F59?.materials || []).map((m: Record<string, any>) => ({ type: 'material', id: m.id }));
    const compIds = (ext.F32?.components || []).filter((c: Record<string, any>) => !c.funding && c.code !== 'cnc').map((c: Record<string, any>) => ({ type: 'component', id: c.id }));
    const cncComp = (ext.F32?.components || []).find((c: Record<string, any>) => c.code === 'cnc');
    ext.F58 = {
      v: 1,
      seq: 2,
      centres: [
        { id: 'G1', code: 'E', name: 'Direct & Indirect Expenses', short: 'EXP', incSpend: true, incProfit: false, derived: null, ignoreUnitCost: false, members: [...compIds, ...matIds] },
        { id: 'G2', code: 'C', name: 'Contract Revenue & Financing', short: 'REV', incSpend: false, incProfit: true, derived: null, ignoreUnitCost: false, members: cncComp ? [{ type: 'component', id: cncComp.id }] : [] },
      ],
    };
  }

  // 7. F64 Financing / Funding Tranches (only if not already populated — preserves MeuPredio's 8 tranches!)
  if (!ext.F64 || !(ext.F64.tranches || []).length) {
    const anchors = acts.filter((a, i) => a.dur === 0 || i % Math.max(1, Math.floor(acts.length / 5)) === 0).slice(0, 5);
    const baseAmt = Math.max(50000, Math.round((project.dayCost || 10000) * 18));
    const tranches = anchors.map((a, i) => ({
      id: 'T' + (i + 1),
      name: `Funding Tranche ${i + 1} (${a.name.slice(0, 28)})`,
      act: String(a.id),
      date: '',
      amount: baseAmt,
    }));
    ext.F64 = { ...emptyFunding(), tranches, seq: tranches.length };
  }

  // 8. F21 Structures (OBS / MBS / RBS) if not already populated
  if (!ext.F21 || !(ext.F21.structures || []).length) {
    const mats: Record<string, any>[] = ext.F59?.materials || [];
    ext.F21 = {
      structures: [
        { code: 'struct_obs', name: 'Organisation (OBS)', type: 'OBS', kind: 'manual', nodes: [
          { code: 'OBS-ROOT', name: `${project.name || kind} Delivery Team`, parent: null, objs: [] },
          { code: 'OBS-OPS', name: 'Site Operations & Crews', parent: 'OBS-ROOT', objs: res.map(r => String(r.id)) },
        ] },
        { code: 'struct_mbs', name: 'Materials (MBS)', type: 'MBS', kind: 'manual', nodes: [
          { code: 'MBS-ROOT', name: 'All Project Materials', parent: null, objs: mats.map(m => m.code) },
        ] },
        { code: 'struct_rbs', name: 'Risk Breakdown (RBS)', type: 'RBS', kind: 'manual', nodes: [
          { code: 'RBS-ROOT', name: 'Project Risk Register', parent: null, objs: [] },
          { code: 'RBS-DUR', name: 'Duration & Productivity Risk', parent: 'RBS-ROOT', objs: acts.filter(a => a.dur >= 8).slice(0, 6).map(a => String(a.id)) },
          { code: 'RBS-SUP', name: 'Supply & Resource Risk', parent: 'RBS-ROOT', objs: acts.filter(a => a.dur > 0 && a.dur < 8).slice(0, 6).map(a => String(a.id)) },
        ] },
      ],
    };
  }

  // 9. F213 Enterprise Dictionaries & F214 EPS metadata + 3-point distribution metadata + TIA fragnet seed
  const dictionaries = {
    ...(project.dictionaries || {}),
    roles: (project.dictionaries?.roles?.length ? project.dictionaries.roles : res.map(r => ({ id: 'ROLE_' + r.id, code: r.id, name: r.name, rate: r.rate || 0 }))),
    shifts: project.dictionaries?.shifts?.length ? project.dictionaries.shifts : [
      { id: 'SH-DAY', name: 'Day Shift (08:00-17:00)', hours: 8 },
      { id: 'SH-EXT', name: 'Extended Shift (07:00-18:00)', hours: 10 },
      { id: 'SH-NIGHT', name: 'Night Window (20:00-04:00)', hours: 8 },
    ],
    costAccounts: project.dictionaries?.costAccounts?.length ? project.dictionaries.costAccounts : [
      { id: 'CA-DIR', code: 'CA-01', name: 'Direct Construction & Labour' },
      { id: 'CA-EQP', code: 'CA-02', name: 'Plant, Marine & Equipment' },
      { id: 'CA-MAT', code: 'CA-03', name: 'Bulk Materials & Supply' },
      { id: 'CA-SUB', code: 'CA-04', name: 'Subcontracts & Indirects' },
    ],
    epsPath: opts.epsPath || ['Solvarium Enterprise Portfolio', kind === 'meupredio' ? 'Training & Reference' : 'Clean-Room Industry Demos'],
  };

  const worked = acts.filter(a => a.dur > 0);
  const distributions = ['PERT', 'Triangular', 'Uniform', 'Lognormal'];
  const risk = {
    ...(project.risk || {}),
    threePoint: Object.fromEntries(worked.slice(0, 15).map((a, i) => [
      String(a.id),
      { o: Math.max(1, Math.round(a.dur * 0.85)), ml: a.dur, p: Math.max(a.dur + 1, Math.round(a.dur * 1.35)), dist: distributions[i % distributions.length] },
    ])),
  };
  const forensics = {
    ...(project.forensics || {}),
    tiaFragnets: project.forensics?.tiaFragnets?.length ? project.forensics.tiaFragnets : (worked.length >= 2 ? [{
      id: 'TIA-01',
      title: 'Employer instruction / long-lead variation fragnet',
      impactedActivity: String(worked[Math.min(2, worked.length - 1)].id),
      delayDays: 6,
      entitlement: 'Excusable & Compensable (demo)',
    }] : []),
  };

  return {
    ...project,
    ext,
    dictionaries,
    risk,
    forensics,
  };
}
