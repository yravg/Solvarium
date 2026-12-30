import React from 'react';
import { tr } from '../i18n/index.js';
import ParityBadge from '../projects/ParityBadge.tsx';
import DcmaDrill from './DcmaDrill.tsx';
import TranslationCoverage from './TranslationCoverage.tsx';
import Benchmark from './analysis/quality/Benchmark.tsx';
import RawHelpDot from '../help/HelpDot.tsx';
import { openGlossaryDrawer } from '../help/plannerGlossaryCore.js';
import RawTermPopover from '../help/TermPopover.tsx';
import { SpiderParityCard } from './SpiderBits.tsx';
import AskButton from '../community/AskButton.tsx';
import RailRow from './RailRow.tsx';
import { KpiBand, KpiTile, Meter, Select, Skeleton, StatusPill, Table, Th } from '../design/ui';
import { dcmaCounts, scoreTone } from '../agent/dcma.js';
import './validation.css';
import './analysis/quality/resourceLevelStrings.ts';

const HelpDot = RawHelpDot as (props: Record<string, any>) => React.ReactElement | null;
const TermPopover = RawTermPopover as (props: Record<string, any>) => React.ReactElement | null;

export interface ValidationTabProps {
  v: any;
  ctx?: any;
}

const TONE: Record<string, string> = { PASS: 'ok', WARN: 'warn', FAIL: 'bad' };
const word = (mark: string): string => (mark === 'N/A' ? mark : mark[0] + mark.slice(1).toLowerCase());
const pctTone = (n: number): string => (n >= 90 ? 'ok' : n >= 60 ? 'warn' : 'bad');

const GUARD_TONE: Record<string, string> = { Pass: 'ok', Warning: 'warn', Blocked: 'bad' };
function ActLink({ id, name, v }: { id: string; name?: string; v: any }) {
  return <button type="button" className="vld-link" onClick={() => v.onGuardPick(id)} title={tr('validation.open_in_gantt', { id })} data-act={id}>{name ? id + ' ' + name : id}</button>;
}

function LogicIntegrity({ v }: { v: any }) {
  const lp: any[] | null = v.vLoop;
  const worst = v.vGuards.find((r: any) => r.status === 'Blocked') ? 'Blocked' : v.vGuards.find((r: any) => r.status === 'Warning') ? 'Warning' : 'Pass';
  const n = v.vGuards.filter((r: any) => r.status === worst).length;
  return (
    <RailRow open testid="logic-integrity" title={tr('ws.rvux.valid_logic')} status={<StatusPill tone={GUARD_TONE[worst]}>{worst === 'Pass' ? tr('validation.status_Pass') : n + ' ' + tr('validation.status_' + worst)}</StatusPill>}>
      {lp ? <div className="vld-band bad" data-testid="loop-banner">
        <b>{tr('validation.loop_banner')}</b>{' '}
        {[...lp, lp[0]].map((a: any, i: number) => <React.Fragment key={i}>{i ? ' → ' : ''}<ActLink id={a.id} name={a.name} v={v} /></React.Fragment>)}
      </div> : null}
      <Table dense label={tr('ws.rvux.valid_logic')}>
        <thead><tr><Th>{tr('ws.rvux.valid_guard')}</Th><Th num>{tr('forensics.scurve_count')}</Th><Th>{tr('ws.rvux.valid_status')}</Th><Th>{tr('quality.activities')}</Th></tr></thead>
        <tbody>
          {v.vGuards.map((r: any) => (
            <tr key={r.guard} data-testid={'guard-' + r.guard}>
              <td>{tr('validation.guard_' + r.guard)}</td>
              <td className="num"><b>{r.n}</b></td>
              <td><span data-status={r.status}><StatusPill tone={GUARD_TONE[r.status]}>{tr('validation.status_' + r.status)}</StatusPill></span></td>
              <td className="vld-ids">{r.ids.slice(0, 8).map((id: string, i: number) => <React.Fragment key={id}>{i ? ', ' : ''}<ActLink id={id} v={v} /></React.Fragment>)}{r.ids.length > 8 ? ' +' + (r.ids.length - 8) : ''}</td>
            </tr>
          ))}
        </tbody>
      </Table>
    </RailRow>
  );
}

function CheckCells({ r }: { r: any }) {
  const at = r.message.indexOf(' — '), count = at < 0 ? '' : r.message.slice(0, at), rule = at < 0 ? r.message : r.message.slice(at + 3);
  return <>
    <span><StatusPill tone={TONE[r.mark]}>{word(r.mark)}</StatusPill></span>
    <b title={tr('validation.dcma_rule_tip', { title: r.title, metric: r.metric ?? '—', threshold: r.threshold ?? '—', mark: r.mark })} data-testid="dcma-rule">{r.title}</b>
    <span className="vld-num" title={count}>{count}</span>
    <span className="vld-rule" title={rule}>{rule}</span>
    <span className="vld-ids" style={{ color: r.color }}>{r.ids}</span>
  </>;
}

function Defs({ rows }: { rows: any[] }) {
  return <dl className="vld-defs">{rows.map((r) => <div key={r.key}><dt>{r.label}</dt><dd style={{ color: r.color, fontWeight: r.weight || 600 }}>{r.value}</dd></div>)}</dl>;
}

export default function ValidationTab({ v, ctx }: ValidationTabProps) {
  const score = v.vDcmaScore, clean = String(v.vAuditMark).includes('CLEAN');
  const c = dcmaCounts(v.vDcmaRows);
  const dcmaGroups: Array<[string | null, any[]]> = ([null, 'dcma', 'extras', 'ext'] as Array<string | null>)
    .map((g): [string | null, any[]] => [g, v.vDcmaRows.filter((r: any) => (r.group || null) === g)])
    .filter(([, rs]) => rs.length > 0);
  return (
    <div className="vld" data-testid="valid-health">
      <div className="vld-head">
        <h2 title="SolvaHealth (F85): automated schedule quality audit checking DCMA 14-point rules, missing logic, high float, constraints, and leads.">{tr('ws.rvux.valid_health')}</h2>
        <HelpDot to="dcma#score" />
        <TermPopover term="dcma" testid="solvahealth-help-link">
          <button type="button" className="btn sm ghost" data-testid="solvahealth-help-link" onClick={() => openGlossaryDrawer({ query: 'DCMA' })}>What is SolvaHealth?</button>
        </TermPopover>
        {v.vDcmaSet ? <span className="vld-cap" data-testid="health-set">{tr('validation.health_set', { name: v.vDcmaSet })}</span> : null}
        {v.vDcmaHas ? <StatusPill tone={scoreTone(score) || (/ [1-9]\d* fail/.test(v.vDcmaSummary) ? 'bad' : / [1-9]\d* warn/.test(v.vDcmaSummary) ? 'warn' : 'ok')}>{v.vDcmaSummary}</StatusPill> : <span className="vld-cap">{v.vDcmaSummary}</span>}
        <div className="vld-grow" />
        {v.vDcmaHas ? <AskButton from="dcma" info={{ score: v.vDcmaScore, summary: v.vDcmaSummary }} /> : null}
        {v.vDcmaHas && v.onExportHealthReport ? <button type="button" onClick={v.onExportHealthReport} className="btn sm ghost" data-testid="dcma-report-md">↓ Report .md</button> : null}
        {v.vDcmaHas && v.onExportHealthCsv ? <button type="button" onClick={v.onExportHealthCsv} className="btn sm ghost" data-testid="dcma-items-csv">{tr('validation.dcma_items_csv')}</button> : null}
        {v.onOpenScorecard ? <button type="button" onClick={v.onOpenScorecard} data-testid="validation-open-scorecard" className="btn sm ghost">{tr('import.open_scorecard')}</button> : null}
        <button type="button" onClick={v.onRunDcma} className="btn sm ink">{v.vDcmaHas ? 'Re-run' : 'Run checks'}</button>
      </div>

      <div className="vld-kpis">
        {score != null ? (
          <KpiBand cols={3} label={tr('ws.rvux.valid_health')}>
            <KpiTile testid="valid-score" label={tr('ws.rvux.valid_score')} value={score} tone={scoreTone(score)} note={tr(score >= 80 ? 'ws.rvux.valid_good' : score >= 50 ? 'ws.rvux.valid_fair' : 'ws.rvux.valid_poor')} />
            <KpiTile label={tr('parity.parity')} value={v.parityBadge ? <ParityBadge {...v.parityBadge} testid="dcma-parity" /> : tr('ws.rvux.valid_not_applicable')} />
            <KpiTile label={tr('ws.rvux.valid_checks')} value={v.vDcmaRows.length} note={[c.pass + ' pass', c.warn + ' warn', c.fail + ' fail', ...(c.info ? [c.info + ' info'] : []), tr('validation.na_count', { n: c.na })].join(' · ')} />
          </KpiBand>
        ) : null}
        <div className="vld-note">
          {score != null ? <div>{tr('validation.health_formula')}</div> : null}
          <div data-testid="valid-lead">{tr('ws.rvux.valid_dcma')}</div>
        </div>
      </div>

      {v.vResLevel ? (
        <div className="vld-note" data-testid="resource-level">
          <b>{tr('quality.res_level_title')}</b>{' '}
          <span data-testid="resource-level-value">{tr('quality.res_level_value', { level: v.vResLevel.level, l1: v.vResLevel.counts.L1, l2: v.vResLevel.counts.L2, l3: v.vResLevel.counts.L3, l4: v.vResLevel.counts.L4 })}</span>
          <div data-testid="resource-level-hint">{tr('quality.res_level_hint_' + v.vResLevel.level)}</div>
        </div>
      ) : null}

      <div className="vld-body">
        <div className="vld-main">
          {v.vLoop ? (
            <div className="vld-band bad" data-testid="dcma-not-scored"><b>{tr('validation.not_scored_loop')}</b></div>
          ) : v.vDcmaHas ? (
            <div className="vld-table">
              <div className="vld-tr vld-th"><span>{tr('quality.result')}</span><span>{tr('quality.check')}</span><span>{tr('forensics.scurve_count')}</span><span>{tr('quality.rule')}</span><span>{tr('quality.activities')}</span><span /></div>
              {dcmaGroups.map(([g, rs]) => [
                g ? <div key={'g-' + g} className="vld-group" data-testid={'dcma-group-' + g}>{g === 'ext' ? tr('ws.plgr.group_ext') : tr('validation.group_' + g)}</div> : null,
                ...rs.map((r) => (
                  <DcmaDrill key={r.key} row={r} open={v.vDcmaOpen === r.key} onToggle={v.onDcmaToggle || (() => {})} onAct={v.onDcmaAct || (() => {})}>
                    <CheckCells r={r} />
                  </DcmaDrill>
                ))])}
            </div>
          ) : (
            <div className="vld-empty">{tr('validation.health_empty', { name: v.vDcmaSet || '' })}</div>
          )}
        </div>

        <aside className="vld-rail" aria-label={tr('ws.rvux.valid_rail')}>
          {v.vGuards ? <LogicIntegrity v={v} /> : null}
          {v.spiderParity ? <SpiderParityCard p={v.spiderParity} /> : null}
          {v.vParity ? (
            <RailRow open testid="parity-card" title={tr('ws.rvux.valid_source_parity')} status={v.vParity.n + ' activities compared'}>
              <div className="vld-cap vld-pad">{v.vParity.label}</div>
              <KpiBand cols={2} label={tr('ws.rvux.valid_source_parity')}>
                <KpiTile label={tr('ws.rvux.valid_mk_source')} value={v.vParity.srcMk + ' d'} note="from file dates" />
                <KpiTile label={tr('ws.rvux.valid_mk_ours')} value={v.vParity.ourMk + ' d'} tone={v.vParity.mkDelta === 0 ? 'ok' : 'bad'} note={(v.vParity.mkDelta >= 0 ? '+' : '') + v.vParity.mkDelta + ' d vs source'} />
                <KpiTile label={tr('ws.rvux.valid_es1')} value={v.vParity.pct1 + '%'} tone={pctTone(v.vParity.pct1)} note={'mean |Δ| ' + v.vParity.meanAbs + ' d'} />
                <KpiTile label={tr('ws.rvux.valid_es3')} value={v.vParity.pct3 + '%'} tone={pctTone(v.vParity.pct3)} note="early start vs ours" />
              </KpiBand>
              {v.vParity.reasons.length ? <div className="vld-tags">{v.vParity.reasons.map(([k, n]: [string, number]) => <span key={k} className="tag" style={{ color: 'var(--warn-ink)' }}>{k} · {n}</span>)}</div> : null}
              <Table dense label={tr('ws.rvux.valid_top_dev')}>
                <thead><tr><Th>ID</Th><Th>Name</Th><Th>Source</Th><Th>Ours</Th><Th num>Δ</Th></tr></thead>
                <tbody>
                  {v.vParity.top.map((d: any) => (
                    <tr key={d.id}><td>{d.id}</td><td className="vld-clip" title={d.name}>{d.name}</td><td>{d.srcLabel}</td><td>{d.oursLabel}</td><td className="num" style={{ fontWeight: 600, color: d.delta === 0 ? 'var(--ok-ink)' : 'var(--bad-ink)' }}>{d.deltaLabel}</td></tr>
                  ))}
                </tbody>
              </Table>
              <div className="vld-cap vld-pad">Read-only. Deviations are expected where the source applied constraints, actuals, calendar exceptions or non-modelled lag types; the engine schedules pure logic from day 0.</div>
            </RailRow>
          ) : null}
          <RailRow title={tr('ws.rvux.valid_feasibility')} status={<StatusPill tone={clean ? 'ok' : 'bad'}>{v.vAuditRows[0].value} {v.vAuditMark}</StatusPill>}>
            <Defs rows={v.vAuditRows} />
          </RailRow>
          <RailRow testid="valid-selftests" title={tr('ws.rvux.valid_selftests')} status={<StatusPill tone={v.vTests.length && v.vTests.every((t: any) => t.mark === 'PASS') ? 'ok' : 'warn'}>{v.vTestSummary}</StatusPill>}>
            <div className="vld-acts"><button type="button" onClick={v.onRerunTests} className="btn sm ink">Re-run</button></div>
            {v.vTests.map((t: any) => (
              <div key={t.key} className="vld-test" style={{ background: t.mark === 'FAIL' ? 'var(--bad-soft)' : undefined }}>
                <StatusPill tone={TONE[t.mark]}>{word(t.mark)}</StatusPill>
                <div>
                  <b>{t.name}</b>
                  <div className="vld-cap">expected: {t.expected}</div>
                  <div className="vld-cap" style={{ color: t.gotColor }}>got: {t.got}</div>
                </div>
                <span className="vld-cap">{t.ms}</span>
              </div>
            ))}
          </RailRow>
          <RailRow title={tr('ws.rvux.valid_method')}>
            <div className="vld-notes">{v.vMethod.map((m: any) => <p key={m.key}><strong>{m.head}</strong> {m.body}</p>)}</div>
          </RailRow>
          <RailRow title={tr('ws.rvux.valid_algorithm')} status={tr('ws.rvux.valid_this_build')}>
            <div className="vld-notes">{v.vChanges.map((m: any) => <p key={m.key}><strong>{m.head}</strong> {m.body}</p>)}</div>
            <KpiBand cols={v.vChangeStats.length} label={tr('ws.rvux.valid_algorithm')}>
              {v.vChangeStats.map((s: any) => <KpiTile key={s.key} label={s.label} value={<span style={{ color: s.color }}>{s.value}</span>} note={s.sub} />)}
            </KpiBand>
          </RailRow>
          {v.vBenches.map((b: any) => {
            const pending = b.rows.length === 1, best = b.rows.find((r: any) => r.label === 'AIRL + ordering search');
            return (
              <RailRow key={b.key} title={b.title} status={b.running ? b.progressPct + '%' : pending ? b.rows[0].value : best.value}>
                <div className="vld-acts"><button type="button" onClick={b.onRun} disabled={b.running} className="btn sm ink">{b.btnLabel}</button></div>
                {b.running ? <div className="vld-pad"><Meter value={b.progressPct} label={b.title} /></div> : null}
                {b.running && pending ? <div className="vld-pad"><Skeleton lines={3} label={b.btnLabel} /></div> : <Defs rows={b.rows} />}
                <div className="vld-cap vld-pad">{b.note}</div>
              </RailRow>
            );
          })}
          {v.vSpiderCmp ? (
            <RailRow title={tr('ws.rvux.valid_tools')} status={v.vSpiderCmp.rows[0].makespan}>
              <Table dense label={tr('ws.rvux.valid_tools')}>
                <thead><tr><Th>Tool</Th><Th>Instance</Th><Th num>Makespan</Th><Th>Source</Th></tr></thead>
                <tbody>
                  {v.vSpiderCmp.rows.map((r: any) => (
                    <tr key={r.key}><td style={{ fontWeight: r.weight, color: r.color }}>{r.tool}</td><td>{r.instance}</td><td className="num" style={{ fontWeight: r.weight, color: r.color }}>{r.makespan}</td><td>{r.source}</td></tr>
                  ))}
                </tbody>
              </Table>
            </RailRow>
          ) : null}
          {v.vJ120Picker ? (
            <RailRow title={tr('ws.rvux.valid_j120')} status={v.vJ120Picker.count + ' instances'}>
              <div className="vld-acts">
                <Select aria-label={tr('ws.rvux.valid_j120')} value={v.vJ120Picker.selected} onChange={(e: any) => v.vJ120Picker.onPick(e.target.value)}>
                  {v.vJ120Picker.keys.map((k: string) => <option key={k} value={k}>{k}</option>)}
                </Select>
                <span className="vld-cap">loads as custom dataset → switch to custom chip</span>
              </div>
            </RailRow>
          ) : null}
          {ctx ? <Benchmark ctx={ctx} compact /> : null}
          <TranslationCoverage />
        </aside>
      </div>
    </div>
  );
}
