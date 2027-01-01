import React from 'react';
import {
  getEpccRulebook,
  sourceLabelOf,
  recalcProjectNormDurations,
  applyWbsTemplateToProject,
  createProjectFromWbsTemplate,
  loadRuleBookIntoProject,
  type RulebookBookDef,
  type RulebookFragnetDef,
  type RiskTemplateDef,
  type RiskDurationRangeDef,
  type RiskEventDef,
} from '../logic/rulebookEngine.ts';
import * as ST from '../logic/structures.ts';
import * as NB from '../logic/normBooks.ts';
import { rulesOf, withCreditRule, type CreditStep } from '../../analysis/progress/credit.ts';
import { Btn, Chip, Txt } from './c12kit.tsx';
import './F48RuleBookPanels.css';

export interface ParsedCreditRow {
  key: string;
  creditKey: string;
  name: string;
  steps: CreditStep[];
  totalWeight: number;
  valid: boolean;
  sourceKind: string;
  sourceNote: string;
}

export function normalizeSourceKind(kind: unknown): 'benchmark' | 'benchmark_assumption' | 'default' {
  if (kind === 'benchmark' || kind === 'benchmark_assumption' || kind === 'default') return kind;
  return 'default';
}

export function SourceBadge({
  sourceKind,
  sourceNote,
  showNote = false,
  testid,
}: {
  sourceKind?: string | null;
  sourceNote?: string | null;
  showNote?: boolean;
  testid?: string;
}) {
  const kind = normalizeSourceKind(sourceKind);
  const label = sourceLabelOf(kind);
  const cls =
    kind === 'benchmark'
      ? 'f48-src-badge is-benchmark'
      : kind === 'benchmark_assumption'
        ? 'f48-src-badge is-assumption'
        : 'f48-src-badge is-default';
  const note = sourceNote ? String(sourceNote) : '';
  return (
    <div>
      <span
        className={cls}
        title={note || label}
        data-testid={testid || 'f48-source-badge'}
        data-source-kind={kind}
      >
        {label}
      </span>
      {showNote && note ? <span className="f48-src-note">{note}</span> : null}
    </div>
  );
}

export function normalizeRulebookBooks(
  rawBooks: Array<Record<string, any>>,
  projectName?: string,
): Array<Record<string, any>> {
  return (rawBooks || []).map((b) => {
    const code = String(b.code || '').trim();
    const version = Number(b.version) || 1;
    const id = b.id || `${code.toLowerCase()}@${version}`;
    const prevAttached: string[] = Array.isArray(b.attached) ? b.attached : [];
    const attached =
      projectName && !prevAttached.includes(projectName)
        ? [...prevAttached, projectName]
        : prevAttached;
    return {
      ...b,
      id,
      code,
      name: b.name || code,
      kind: b.kind || 'productivity',
      version,
      organisation: b.organisation || 'EPCC Rule Book',
      attached,
      rows: Array.isArray(b.rows) ? b.rows : [],
      sourceKind: normalizeSourceKind(b.sourceKind),
      sourceNote: b.sourceNote || '',
    };
  });
}

export function normalizeRulebookFragnets(
  rawFragnets: Array<Record<string, any>>,
): Array<Record<string, any>> {
  return (rawFragnets || []).map((f) => {
    const items = Array.isArray(f.items) ? f.items : [];
    return {
      ...f,
      id: String(f.id || '').trim(),
      name: String(f.name || f.id || '').trim(),
      version: Number(f.version) || 1,
      count: typeof f.count === 'number' ? f.count : items.length,
      dropped: typeof f.dropped === 'number' ? f.dropped : 0,
      from: f.from || 'EPCC Rule Book',
      at: f.at || '',
      phase: f.phase || '',
      items,
      resources: Array.isArray(f.resources) ? f.resources : [],
      sourceKind: normalizeSourceKind(f.sourceKind),
      durationSourceKind: normalizeSourceKind(f.durationSourceKind || f.sourceKind),
      sourceNote: f.sourceNote || '',
    };
  });
}

export function parseCreditStepsFromValue(val: string): CreditStep[] {
  const out: CreditStep[] = [];
  for (const part of String(val || '').split(/[,;]+/)) {
    const m = part.trim().match(/^(.+?)\s+(\d+(?:\.\d+)?)\s*%?$/);
    if (m) out.push({ name: m[1].trim(), w: Number(m[2]) });
  }
  return out;
}

export function extractCreditRulesFromBook(book: Record<string, any>): ParsedCreditRow[] {
  const rows: Array<Record<string, any>> = Array.isArray(book?.rows) ? book.rows : [];
  return rows.map((r) => {
    const steps: CreditStep[] =
      Array.isArray(r.steps) && r.steps.length
        ? r.steps.map((s: any) => ({ name: String(s.name || ''), w: Number(s.w) || 0 }))
        : parseCreditStepsFromValue(String(r.value || ''));
    const totalWeight = Math.round(steps.reduce((s, x) => s + (Number(x.w) || 0), 0) * 100) / 100;
    const key = String(r.key || '').trim();
    const creditKey = String(r.creditKey || key).trim().toLowerCase();
    return {
      key,
      creditKey,
      name: String(r.note || r.name || key),
      steps,
      totalWeight,
      valid: steps.length > 0 && Math.abs(totalWeight - 100) < 0.01,
      sourceKind: normalizeSourceKind(r.sourceKind || book.sourceKind),
      sourceNote: String(r.sourceNote || book.sourceNote || ''),
    };
  });
}

export function applyCreditBookToProject<T extends Record<string, any>>(
  project: T,
  book: Record<string, any>,
): { project: T; appliedCount: number; skippedCount: number } {
  const parsed = extractCreditRulesFromBook(book);
  let next: Record<string, any> = project;
  let appliedCount = 0;
  let skippedCount = 0;
  for (const row of parsed) {
    if (!row.valid || !row.creditKey) {
      skippedCount += 1;
      continue;
    }
    next = withCreditRule(next, row.creditKey, row.steps);
    appliedCount += 1;
  }
  return { project: next as T, appliedCount, skippedCount };
}

export function extractRiskTemplateFromBook(
  book: Record<string, any> | null | undefined,
  fallback?: RiskTemplateDef | null,
): RiskTemplateDef {
  const rows: Array<Record<string, any>> = Array.isArray(book?.rows) ? book.rows : [];
  const durationRanges: RiskDurationRangeDef[] = [];
  const riskEvents: RiskEventDef[] = [];
  for (const r of rows) {
    if (r.riskType === 'duration_range' || (r.minPct != null && r.maxPct != null)) {
      durationRanges.push({
        bucket: String(r.bucket || r.key || ''),
        wbs: String(r.wbs || ''),
        minPct: Number(r.minPct) || 0,
        maxPct: Number(r.maxPct) || 0,
        sourceKind: normalizeSourceKind(r.sourceKind || book?.sourceKind),
        sourceNote: String(r.sourceNote || ''),
      });
    } else if (r.riskType === 'risk_event' || r.probabilityPct != null) {
      const impactMinWd = Number(r.impactMinWd) || 0;
      const impactMaxWd = Number(r.impactMaxWd) || impactMinWd;
      riskEvents.push({
        id: String(r.key || r.id || ''),
        name: String(r.eventName || r.note || r.value || r.key || ''),
        probabilityPct: Number(r.probabilityPct) || 0,
        impactMinWd,
        impactMlWd:
          r.impactMlWd != null
            ? Number(r.impactMlWd)
            : Math.round((impactMinWd + impactMaxWd) / 2),
        impactMaxWd,
        wbs: r.wbs ? String(r.wbs) : undefined,
        sourceKind: normalizeSourceKind(r.sourceKind || book?.sourceKind),
        sourceNote: String(r.sourceNote || ''),
      });
    }
  }
  if (!durationRanges.length && !riskEvents.length && fallback) {
    return fallback;
  }
  return {
    iterations: fallback?.iterations || 3000,
    distribution: fallback?.distribution || 'tri',
    sourceKind: normalizeSourceKind(book?.sourceKind || fallback?.sourceKind || 'benchmark_assumption'),
    sourceNote: String(book?.sourceNote || fallback?.sourceNote || ''),
    durationRanges,
    riskEvents,
  };
}

function wbsMatchesPattern(wbs: string, pattern: string, bucket: string): boolean {
  const w = String(wbs || '').toLowerCase();
  const p = String(pattern || '').toLowerCase().replace(/\*+$/g, '').replace(/\.$/, '');
  if (p && w.includes(p)) return true;
  const b = String(bucket || '').toLowerCase().split(/[\s/]+/)[0];
  return Boolean(b && b.length >= 4 && w.includes(b));
}

export function buildF66PatchFromRiskTemplate(
  project: Record<string, any>,
  rt: RiskTemplateDef,
): Record<string, any> {
  const f66 = ((project.ext || {}).F66 || {}) as Record<string, any>;
  const acts: Array<Record<string, any>> = Array.isArray(project.activities) ? project.activities : [];
  const existingEvents: Array<Record<string, any>> = Array.isArray(f66.events) ? f66.events : [];
  const byEvId = new Map<string, Record<string, any>>(existingEvents.map((e) => [String(e.id), e]));

  for (const ev of rt.riskEvents || []) {
    const prev = byEvId.get(ev.id) || {};
    const matchedActs =
      Array.isArray(prev.acts) && prev.acts.length
        ? prev.acts
        : acts
            .filter((a) => ev.wbs && wbsMatchesPattern(String(a.wbs || ''), ev.wbs, ev.name))
            .slice(0, 6)
            .map((a) => String(a.id));
    byEvId.set(ev.id, {
      ...prev,
      id: ev.id,
      name: ev.name,
      type: prev.type || ev.name,
      prob: ev.probabilityPct,
      o: ev.impactMinWd,
      ml: ev.impactMlWd ?? Math.round((ev.impactMinWd + ev.impactMaxWd) / 2),
      p: ev.impactMaxWd,
      cost: prev.cost ?? 0,
      acts: matchedActs,
      sourceKind: normalizeSourceKind(ev.sourceKind || 'benchmark_assumption'),
      sourceNote: ev.sourceNote || '',
    });
  }

  const inputs: Record<string, { o: number; ml: number; p: number; dist: string; basis: string }> = {
    ...(f66.inputs || {}),
  };
  let matchedRanges = 0;
  for (const a of acts) {
    const ml = Math.max(0, Number(a.status === 'Active' ? (a.remain ?? a.dur) : a.dur) || 0);
    if (ml <= 0 || a.status === 'Complete' || a.kind === 'LOE') continue;
    const hit = (rt.durationRanges || []).find((rng) =>
      wbsMatchesPattern(String(a.wbs || ''), rng.wbs, rng.bucket),
    );
    if (!hit) continue;
    const o = Math.max(0.1, Math.round(ml * (1 + hit.minPct / 100) * 10) / 10);
    const p = Math.max(ml, Math.round(ml * (1 + hit.maxPct / 100) * 10) / 10);
    inputs[String(a.id)] = { o, ml, p, dist: 'tri', basis: hit.bucket };
    matchedRanges += 1;
  }

  const base = matchedRanges > 0 ? 'manual' : f66.base || 'template';
  return {
    ...f66,
    base,
    tpl: f66.tpl || { lo: 0.9, hi: 1.3, minDur: 1 },
    iterations: rt.iterations || f66.iterations || 3000,
    dist: rt.distribution || f66.dist || 'tri',
    inputs,
    events: [...byEvId.values()],
    rulebookRiskTemplate: rt,
  };
}

export function findWbsTemplateMeta(bookCode: string): Record<string, any> | null {
  const rb = getEpccRulebook();
  const list = Array.isArray(rb.wbsTemplates) ? rb.wbsTemplates : [];
  return list.find((t: any) => String(t.id || '').toUpperCase() === String(bookCode || '').toUpperCase()) || null;
}

// ---------------------------------------------------------------- Productivity Norms Panel
export function ProductivityNormsPanel({
  api,
  ro,
  cur,
  upd,
  say,
}: {
  api: any;
  ro: boolean;
  cur: Record<string, any>;
  upd: (fn: (b: any) => any) => void;
  say: (text: string, bad?: boolean) => void;
}) {
  const project = api.project();
  const [recalcSummary, setRecalcSummary] = React.useState<{
    updatedCount: number;
    openNormCount: number;
    skippedCount: number;
  } | null>(null);

  const updateRow = (idx: number, patch: Record<string, any>) => {
    upd((b: any) => ({
      ...b,
      rows: b.rows.map((r: any, j: number) => (j === idx ? { ...r, ...patch } : r)),
    }));
  };

  const setDailyRate = (idx: number, row: Record<string, any>, raw: string) => {
    const trimmed = raw.trim();
    const hpd = Number(row.hoursPerDay) > 0 ? Number(row.hoursPerDay) : 8;
    if (trimmed === '') {
      updateRow(idx, { ratePerDay: null, value: null });
      return;
    }
    const n = Number(trimmed);
    if (!Number.isFinite(n) || n < 0) return;
    updateRow(idx, {
      ratePerDay: n,
      value: n > 0 ? Math.round((n / hpd) * 10000) / 10000 : null,
    });
  };

  const onRecalc = () => {
    try {
      const res = recalcProjectNormDurations(project, cur as RulebookBookDef);
      setRecalcSummary({
        updatedCount: res.updatedCount,
        openNormCount: res.openNormCount,
        skippedCount: res.skippedCount,
      });
      if (res.updatedCount > 0) {
        const c = api.commit(res.project, `Recalculate quantity durations (${cur.code})`);
        if (c && c.ok === false) {
          say(String(c.error || 'Could not commit recalculated durations.'), true);
          return;
        }
      }
      say(
        `Quantity durations recalculated: ${res.updatedCount} updated, ${res.openNormCount} skipped (open norm), ${res.skippedCount} unchanged/unmatched.`,
      );
    } catch (e: any) {
      say(String((e && e.message) || e), true);
    }
  };

  const rows: Array<Record<string, any>> = Array.isArray(cur.rows) ? cur.rows : [];
  const openCount = rows.filter((r) => NB.isOpenNormRow(r)).length;
  const readyCount = rows.length - openCount;

  return (
    <div data-testid="f48-prod-panel">
      <div className="f48-rb-bar">
        <div className="f48-rb-actions">
          <Chip kind="good" testid="f48-prod-ready-count">{readyCount} active norms</Chip>
          <Chip kind={openCount ? 'warn' : 'good'} testid="f48-prod-open-count">{openCount} open slots</Chip>
        </div>
        <span className="c4-grow" />
        <Btn
          kind="primary"
          onClick={onRecalc}
          disabled={ro}
          data-testid="f48-recalc-qty"
        >
          Recalculate Quantity Durations
        </Btn>
      </div>

      {recalcSummary ? (
        <div
          className="f48-rb-banner"
          style={{ margin: '0 0 10px' }}
          role="status"
          data-testid="f48-recalc-result"
        >
          <span>
            Recalculated quantity durations (ceil(qty / (rate × crews))):{' '}
            <b>{recalcSummary.updatedCount} updated</b>,{' '}
            <b>{recalcSummary.openNormCount} skipped (open norm)</b>,{' '}
            <b>{recalcSummary.skippedCount} other</b>.
          </span>
        </div>
      ) : null}

      <div className="f48-rb-scroll">
        <table className="c4-tbl" data-testid="f48-rows">
          <thead>
            <tr>
              <th>Key</th>
              <th className="n">Rate / day</th>
              <th>Unit</th>
              <th className="n">Crews</th>
              <th className="n">h/day</th>
              <th>Source</th>
              <th>Note</th>
              <th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const isOpen = NB.isOpenNormRow(r);
              const dailyVal =
                r.ratePerDay != null
                  ? String(r.ratePerDay)
                  : r.value != null && r.value !== ''
                    ? String(Math.round(Number(r.value) * (Number(r.hoursPerDay) || 8) * 1000) / 1000)
                    : '';
              return (
                <tr key={r.key + '-' + i} data-testid={'f48-norm-row-' + r.key} data-open={isOpen ? '1' : '0'}>
                  <td>
                    <Txt
                      value={String(r.key || '')}
                      onChange={(v: string) => updateRow(i, { key: v.toUpperCase() })}
                      width={96}
                      testid={'f48-key-' + i}
                    />
                  </td>
                  <td className="n">
                    <input
                      type="number"
                      min="0"
                      step="any"
                      className={'f48-rb-input' + (isOpen ? ' is-open' : '')}
                      style={{ width: 132 }}
                      value={dailyVal}
                      disabled={ro}
                      placeholder="Open — enter rate"
                      aria-label={`Rate per day for ${r.key}`}
                      data-testid={'f48-rate-' + r.key}
                      onChange={(e) => setDailyRate(i, r, e.target.value)}
                    />
                  </td>
                  <td>
                    <Txt
                      value={String(r.unit || '')}
                      onChange={(v: string) => updateRow(i, { unit: v })}
                      width={78}
                      testid={'f48-unit-' + i}
                    />
                  </td>
                  <td className="n">
                    <input
                      type="number"
                      min="1"
                      step="1"
                      className="f48-rb-input"
                      style={{ width: 52 }}
                      value={r.crews != null ? String(r.crews) : ''}
                      disabled={ro}
                      aria-label={`Crews for ${r.key}`}
                      onChange={(e) => updateRow(i, { crews: e.target.value === '' ? null : Number(e.target.value) })}
                    />
                  </td>
                  <td className="n">
                    <input
                      type="number"
                      min="1"
                      max="24"
                      step="0.5"
                      className="f48-rb-input"
                      style={{ width: 54 }}
                      value={r.hoursPerDay != null ? String(r.hoursPerDay) : ''}
                      disabled={ro}
                      aria-label={`Hours per day for ${r.key}`}
                      onChange={(e) => updateRow(i, { hoursPerDay: e.target.value === '' ? null : Number(e.target.value) })}
                    />
                  </td>
                  <td>
                    <SourceBadge
                      sourceKind={r.sourceKind || cur.sourceKind}
                      sourceNote={r.sourceNote}
                      testid={'f48-norm-src-' + r.key}
                    />
                  </td>
                  <td>
                    <Txt
                      value={String(r.note || '')}
                      onChange={(v: string) => updateRow(i, { note: v })}
                      width={170}
                      testid={'f48-note-' + i}
                    />
                  </td>
                  <td>
                    <Btn
                      kind="link"
                      onClick={() => upd((b: any) => ({ ...b, rows: b.rows.filter((_: any, j: number) => j !== i) }))}
                      disabled={ro}
                      data-testid={'f48-row-del-' + i}
                    >
                      Remove
                    </Btn>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div style={{ marginTop: 8 }}>
        <Btn
          onClick={() =>
            upd((b: any) => ({
              ...b,
              rows: [
                ...b.rows,
                {
                  key: '',
                  ratePerDay: null,
                  value: null,
                  unit: '',
                  crews: 1,
                  hoursPerDay: 8,
                  note: '',
                  sourceKind: 'default',
                  sourceNote: 'User-entered norm slot.',
                },
              ],
            }))
          }
          disabled={ro}
          data-testid="f48-row-add"
        >
          Add row
        </Btn>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- WBS Template Panel
export function WbsTemplatePanel({
  api,
  ro,
  cur,
  upd,
  say,
}: {
  api: any;
  ro: boolean;
  cur: Record<string, any>;
  upd: (fn: (b: any) => any) => void;
  say: (text: string, bad?: boolean) => void;
}) {
  const project = api.project();
  const meta = React.useMemo(() => findWbsTemplateMeta(cur.code), [cur.code]);
  const existingNodes = React.useMemo(() => ST.mainTree(project).nodes || [], [project]);
  const [parentCode, setParentCode] = React.useState('');
  const [codePrefix, setCodePrefix] = React.useState('');
  const [projName, setProjName] = React.useState('');
  const [filter, setFilter] = React.useState('');
  const [showAll, setShowAll] = React.useState(false);
  const canEditRows = !ro && !meta;

  React.useEffect(() => {
    setProjName(String(cur.name || cur.code || 'Rule Book WBS Project'));
    setFilter('');
    setShowAll(false);
  }, [cur.code, cur.name]);

  const rows: Array<Record<string, any>> = Array.isArray(cur.rows) ? cur.rows : [];
  const filteredRows = React.useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => {
      const c = r.cells || r;
      return (
        String(c.CODE ?? r.key ?? '').toLowerCase().includes(q) ||
        String(c.NAME ?? '').toLowerCase().includes(q) ||
        String(c.PARENT ?? '').toLowerCase().includes(q)
      );
    });
  }, [rows, filter]);
  const visibleRows = showAll ? filteredRows : filteredRows.slice(0, 60);

  const onInsertBranch = () => {
    const res = applyWbsTemplateToProject(project, cur as RulebookBookDef, {
      mode: 'branch',
      parentCode: parentCode || null,
      codePrefix: codePrefix.trim() || null,
    });
    if (!res.ok) {
      say(res.errors.join('; ') || 'Could not insert WBS branch.', true);
      return;
    }
    const c = api.commit(res.project, `Insert WBS branch ${cur.code}`);
    if (c && c.ok === false) {
      say(String(c.error || 'Could not commit WBS branch.'), true);
      return;
    }
    const sampleCodes = Object.values(res.codeMap).slice(0, 3).join(', ');
    say(
      `Inserted ${res.addedCount} WBS nodes from ${cur.code} (${sampleCodes}${res.addedCount > 3 ? ', ...' : ''}).`,
    );
  };

  const onCreateProject = async () => {
    if (!api.app || !api.app.projApi || !api.app.projApi.createProject) {
      say('Project store is unavailable in this session.', true);
      return;
    }
    const name = projName.trim() || cur.name || cur.code;
    const startDate = (api.app.state && api.app.state.startDate) || '2027-01-04';
    const created = createProjectFromWbsTemplate(cur as RulebookBookDef, { name, startDate });
    if (!created.ok) {
      say(created.errors.join('; ') || 'Could not create project from template.', true);
      return;
    }
    const withRb = loadRuleBookIntoProject(created.project, getEpccRulebook());
    const finalProj = withRb.ok ? withRb.project : created.project;
    try {
      const p = await api.app.projApi.createProject({
        project: finalProj,
        name,
        startDate,
        cutoff_date: startDate,
      });
      if (api.app.projLoad) await api.app.projLoad();
      say(
        `Created project "${name}"${p && p.code ? ` (${p.code})` : ''} with ${created.addedCount} preserved WBS codes and loaded the EPCC Rule Book.`,
      );
    } catch (e: any) {
      say(String((e && e.message) || e), true);
    }
  };

  const levelQuestions = meta && meta.levelQuestions ? Object.entries(meta.levelQuestions) : [];

  return (
    <div data-testid="f48-wbs-panel">
      {meta ? (
        <div className="f48-rb-meta" data-testid="f48-wbs-meta">
          <div className="f48-rb-meta-card">
            <b>Template</b>
            <span>{meta.name}</span>
          </div>
          <div className="f48-rb-meta-card">
            <b>Depth</b>
            <span>{meta.depthShown || 'L1-L4'}{meta.depthFull ? ` · Full: ${meta.depthFull}` : ''}</span>
          </div>
          <div className="f48-rb-meta-card">
            <b>Provenance</b>
            <SourceBadge sourceKind={meta.sourceKind} sourceNote={meta.sourceNote} />
          </div>
          {levelQuestions.length ? (
            <div className="f48-rb-meta-card">
              <b>Level questions</b>
              <span>{levelQuestions.map(([lvl, q]) => `${lvl}: ${q}`).join(' · ')}</span>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="f48-rb-bar" data-testid="f48-wbs-actions">
        <label className="f48-rb-field">
          Parent WBS (optional)
          <select
            className="f48-rb-input"
            value={parentCode}
            disabled={ro}
            data-testid="f48-wbs-parent"
            onChange={(e) => setParentCode(e.target.value)}
          >
            <option value="">Root level</option>
            {existingNodes.map((n: any) => (
              <option key={n.code} value={n.code}>
                {n.code} — {n.name}
              </option>
            ))}
          </select>
        </label>
        <label className="f48-rb-field">
          Code prefix (collision-safe)
          <input
            type="text"
            className="f48-rb-input"
            style={{ width: 120 }}
            value={codePrefix}
            disabled={ro}
            placeholder="Optional"
            data-testid="f48-wbs-prefix"
            onChange={(e) => setCodePrefix(e.target.value)}
          />
        </label>
        <Btn
          kind="primary"
          onClick={onInsertBranch}
          disabled={ro || !rows.length}
          data-testid="f48-wbs-insert-branch"
        >
          Insert WBS Branch
        </Btn>
      </div>

      <div className="f48-rb-bar">
        <label className="f48-rb-field">
          New project name
          <input
            type="text"
            className="f48-rb-input"
            style={{ width: 220 }}
            value={projName}
            disabled={ro}
            data-testid="f48-wbs-proj-name"
            onChange={(e) => setProjName(e.target.value)}
          />
        </label>
        <Btn
          onClick={onCreateProject}
          disabled={ro || !rows.length}
          data-testid="f48-wbs-create-project"
        >
          Create Project from Template
        </Btn>
        {!meta ? (
          <Btn
            onClick={() => api.open('F103', { source: 'book:' + cur.code, table: cur.kind })}
            disabled={ro || !rows.length}
            data-testid="f48-typed-transfer"
          >
            {api.t('ws.dt.b_transfer')}
          </Btn>
        ) : null}
        <span className="c4-grow" />
        <label className="f48-rb-field">
          Filter WBS codes
          <input
            type="text"
            className="f48-rb-input"
            style={{ width: 160 }}
            value={filter}
            placeholder="Code or name"
            data-testid="f48-wbs-filter"
            onChange={(e) => setFilter(e.target.value)}
          />
        </label>
      </div>

      <div className="f48-rb-scroll">
        <table className="c4-tbl" data-testid="f48-typed-rows">
          <thead>
            <tr>
              <th>Code</th>
              <th>Name</th>
              <th>Parent</th>
              <th>Source</th>
              <th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((r, i) => {
              const cells = r.cells || r;
              const code = String(cells.CODE ?? r.key ?? '');
              const name = String(cells.NAME ?? '');
              const parent = String(cells.PARENT ?? '');
              const edit = (field: string, value: string) => (
                <Txt value={value} onChange={(next) => upd((book) => NB.setCell(book, r.key, field, next))}
                  width={field === 'NAME' ? 160 : 80} testid={'f48-cell-' + rows.indexOf(r) + '-' + field} />
              );
              return (
                <tr key={code + '-' + i} data-testid={'f48-typed-row-' + i}>
                  <td className="c4-mono">{canEditRows ? edit('CODE', code) : <b>{code}</b>}</td>
                  <td>{canEditRows ? edit('NAME', name) : name}</td>
                  <td className="c4-mono c4-muted">{canEditRows ? edit('PARENT', parent) : (parent || '—')}</td>
                  <td>
                    <SourceBadge
                      sourceKind={r.sourceKind || cur.sourceKind}
                      sourceNote={r.sourceNote || cur.sourceNote}
                    />
                  </td>
                  <td>
                    <Btn
                      kind="link"
                      onClick={() => upd((b: any) => NB.removeRow(b, r.key))}
                      disabled={ro}
                      data-testid={'f48-typed-del-' + i}
                    >
                      Remove
                    </Btn>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {filteredRows.length > 60 && !showAll ? (
        <div style={{ marginTop: 8 }}>
          <Btn onClick={() => setShowAll(true)} data-testid="f48-wbs-show-all">
            Show all {filteredRows.length} WBS nodes
          </Btn>
        </div>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- Rules of Credit Panel
export function CreditBookPanel({
  api,
  ro,
  cur,
  say,
}: {
  api: any;
  ro: boolean;
  cur: Record<string, any>;
  say: (text: string, bad?: boolean) => void;
}) {
  const project = api.project();
  const parsed = React.useMemo(() => extractCreditRulesFromBook(cur), [cur]);
  const activeRules = React.useMemo(() => rulesOf(project), [project]);
  const activeCount = parsed.filter((r) => Boolean(activeRules[r.creditKey])).length;

  const onApply = () => {
    const res = applyCreditBookToProject(project, cur);
    if (!res.appliedCount) {
      say('No valid rules of credit (summing to 100%) to apply.', true);
      return;
    }
    const c = api.commit(res.project, `Apply rules of credit (${cur.code})`);
    if (c && c.ok === false) {
      say(String(c.error || 'Could not commit rules of credit.'), true);
      return;
    }
    say(
      `Applied ${res.appliedCount} rules of credit to project.ext.credit${res.skippedCount ? ` (${res.skippedCount} skipped)` : ''}.`,
    );
  };

  return (
    <div data-testid="f48-credit-panel">
      <div className="f48-rb-bar">
        <div className="f48-rb-actions">
          <Chip kind="good" testid="f48-credit-count">{parsed.length} rules</Chip>
          <Chip kind={activeCount > 0 ? 'good' : 'warn'} testid="f48-credit-active">
            {activeCount} active in project
          </Chip>
        </div>
        <span className="c4-grow" />
        <Btn
          kind="primary"
          onClick={onApply}
          disabled={ro || !parsed.length}
          data-testid="f48-credit-apply"
        >
          Apply to Project
        </Btn>
      </div>

      <div className="f48-rb-scroll">
        <table className="c4-tbl" data-testid="f48-credit-rows">
          <thead>
            <tr>
              <th>Rule</th>
              <th>Weighted steps</th>
              <th className="n">Total</th>
              <th>Project</th>
              <th>Source</th>
            </tr>
          </thead>
          <tbody>
            {parsed.map((r) => {
              const isActive = Boolean(activeRules[r.creditKey]);
              return (
                <tr key={r.key} data-testid={'f48-credit-row-' + r.key}>
                  <td>
                    <div className="c4-mono"><b>{r.key}</b></div>
                    <div className="c4-muted">{r.name}</div>
                  </td>
                  <td>
                    <div className="f48-rb-steps">
                      {r.steps.map((s, idx) => (
                        <span key={idx} className="f48-rb-step-pill">
                          {s.name} <b>{s.w}%</b>
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="n">
                    <Chip kind={r.valid ? 'good' : 'bad'}>{r.totalWeight}%</Chip>
                  </td>
                  <td>
                    <Chip kind={isActive ? 'good' : 'na'}>{isActive ? 'Applied' : 'Not applied'}</Chip>
                  </td>
                  <td>
                    <SourceBadge sourceKind={r.sourceKind} sourceNote={r.sourceNote} showNote />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Risk Template Panel
export function RiskBookPanel({
  api,
  ro,
  cur,
  say,
}: {
  api: any;
  ro: boolean;
  cur: Record<string, any>;
  say: (text: string, bad?: boolean) => void;
}) {
  const project = api.project();
  const fallback = React.useMemo(() => {
    const f66 = ((project.ext || {}).F66 || {}) as Record<string, any>;
    return (f66.rulebookRiskTemplate as RiskTemplateDef | null) || getEpccRulebook().riskTemplate || null;
  }, [project]);
  const rt = React.useMemo(() => extractRiskTemplateFromBook(cur, fallback), [cur, fallback]);
  const f66 = ((project.ext || {}).F66 || {}) as Record<string, any>;
  const appliedEvents = Array.isArray(f66.events) ? f66.events.length : 0;

  const onApplyRisk = () => {
    const patch = buildF66PatchFromRiskTemplate(project, rt);
    const c = api.setExt('F66', patch, `Apply risk template (${cur.code})`);
    if (c && c.ok === false) {
      say(String(c.error || 'Could not apply risk template.'), true);
      return;
    }
    say(
      `Applied risk template to F66 Monte Carlo: ${rt.durationRanges.length} duration ranges and ${rt.riskEvents.length} risk events (${patch.iterations} iterations, ${patch.dist}).`,
    );
  };

  return (
    <div data-testid="f48-risk-panel">
      <div className="f48-rb-bar">
        <div className="f48-rb-actions">
          <Chip kind="good" testid="f48-risk-ranges-count">{rt.durationRanges.length} duration ranges</Chip>
          <Chip kind="good" testid="f48-risk-events-count">{rt.riskEvents.length} risk events</Chip>
          <Chip kind={appliedEvents > 0 ? 'good' : 'na'}>{appliedEvents} events in F66</Chip>
        </div>
        <span className="c4-grow" />
        <Btn
          kind="primary"
          onClick={onApplyRisk}
          disabled={ro}
          data-testid="f48-risk-apply"
        >
          Apply to Risk Simulation
        </Btn>
        <Btn
          onClick={() => api.open('F66', { tab: 'risks' })}
          data-testid="f48-risk-open-f66"
        >
          Open Risk Analysis (F66)
        </Btn>
      </div>

      <div className="f48-rb-subhead">Phase Duration Uncertainty Ranges (Triangular)</div>
      <div className="f48-rb-scroll">
        <table className="c4-tbl" data-testid="f48-risk-ranges">
          <thead>
            <tr>
              <th>Phase / Bucket</th>
              <th>WBS Scope</th>
              <th className="n">Min %</th>
              <th className="n">Max %</th>
              <th>Source</th>
            </tr>
          </thead>
          <tbody>
            {rt.durationRanges.map((rng, i) => (
              <tr key={rng.bucket + '-' + i} data-testid={'f48-risk-range-' + i}>
                <td><b>{rng.bucket}</b></td>
                <td className="c4-mono">{rng.wbs}</td>
                <td className="n">{rng.minPct > 0 ? `+${rng.minPct}%` : `${rng.minPct}%`}</td>
                <td className="n">{rng.maxPct > 0 ? `+${rng.maxPct}%` : `${rng.maxPct}%`}</td>
                <td>
                  <SourceBadge sourceKind={rng.sourceKind} sourceNote={rng.sourceNote} showNote />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="f48-rb-subhead">Discrete Risk Events</div>
      <div className="f48-rb-scroll">
        <table className="c4-tbl" data-testid="f48-risk-events">
          <thead>
            <tr>
              <th>ID</th>
              <th>Risk Event</th>
              <th className="n">Prob %</th>
              <th className="n">O / ML / P (wd)</th>
              <th>Source</th>
            </tr>
          </thead>
          <tbody>
            {rt.riskEvents.map((ev) => (
              <tr key={ev.id} data-testid={'f48-risk-event-' + ev.id}>
                <td className="c4-mono"><b>{ev.id}</b></td>
                <td>{ev.name}</td>
                <td className="n">{ev.probabilityPct}%</td>
                <td className="n">
                  {ev.impactMinWd} / {ev.impactMlWd ?? Math.round((ev.impactMinWd + ev.impactMaxWd) / 2)} / {ev.impactMaxWd}
                </td>
                <td>
                  <SourceBadge sourceKind={ev.sourceKind} sourceNote={ev.sourceNote} showNote />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export type { RulebookBookDef, RulebookFragnetDef };
