import React, { useState } from 'react';
import type { ReactElement } from 'react';
import {
  CONTINGENCY_PLEVELS,
  activityCriticalityRows,
  applyContingencyBuffer,
  applyMitigationToRegister,
  scheduleContingency,
} from '../../../analysis/risk/contingency.ts';
import type { ContingencyApplyMode, ContingencyPLevel } from '../../../analysis/risk/contingency.ts';
import { saveRegister } from '../../../analysis/risk/runState.ts';
import { ciColor } from '../../../analysis/risk/sensitivity.ts';
import { tr } from '../../../i18n/index.js';
import { KpiBand, KpiTile, Meter, Section, Segmented, StatusPill, Table, Th } from '../../../design/ui';
import { fmtFinish, pctS } from './common.tsx';
import type { RiskContext, RiskStateData } from './common.tsx';

export interface ContingencyPanelProps {
  ctx: RiskContext;
  st: RiskStateData;
  res: Record<string, any> | null;
  onPickActivity?: (id: string) => void;
}

export function ContingencyPanel({ ctx, st, res, onPickActivity }: ContingencyPanelProps): ReactElement | null {
  const [pLevel, setPLevel] = useState<ContingencyPLevel>(80);
  const [mode, setMode] = useState<ContingencyApplyMode>('buffer');
  const [lastApplied, setLastApplied] = useState<{ kind: 'schedule' | 'mitigation'; label: string; prevReg?: Array<Record<string, any>> } | null>(null);

  if (!res) return null;
  const cont = scheduleContingency(res, pLevel, st.resultPost);
  if (!cont) return null;

  const canMitigate = st.register.some(
    (r) => r.status === 'accepted' && r.enabled !== false && r.postProb != null && +r.postProb !== +r.prob,
  );

  const handleApplyContingency = (): void => {
    if (!ctx.project || !ctx.commit) return;
    const applied = applyContingencyBuffer(ctx.project, {
      bufferWd: cont.bufferWd,
      pLevel,
      mode,
      inputs: st.inputs,
    });
    if (!applied.changed) {
      ctx.toast(tr('ws.rk.applied_contingency_none', { p: pLevel }));
      return;
    }
    const r = ctx.commit(applied.project, applied.label);
    if (r && r.ok === false) {
      ctx.toast(String(r.error || 'Could not apply contingency'));
      return;
    }
    setLastApplied({ kind: 'schedule', label: applied.label });
    ctx.toast(tr('ws.rk.applied_contingency', { p: pLevel, wd: applied.bufferWd }));
  };

  const handleApplyMitigation = (): void => {
    const prevReg = st.register.map((r) => ({ ...r }));
    const { register, affected } = applyMitigationToRegister(st.register);
    if (!affected) return;
    saveRegister(ctx, register, { mode: 'post' });
    setLastApplied({ kind: 'mitigation', label: tr('ws.rk.applied_mitigation', { n: affected }), prevReg });
    ctx.toast(tr('ws.rk.applied_mitigation', { n: affected }));
  };

  const handleUndo = (): void => {
    if (lastApplied?.kind === 'mitigation' && lastApplied.prevReg) {
      saveRegister(ctx, lastApplied.prevReg, { mode: 'pre' });
      setLastApplied(null);
      ctx.toast(tr('ws.rk.undone'));
      return;
    }
    if (ctx.undo) {
      ctx.undo();
      setLastApplied(null);
      ctx.toast(tr('ws.rk.undone'));
    }
  };

  const ciRows = activityCriticalityRows(res, 15);
  const showUndo = !!(lastApplied || ctx.canUndo);

  return (
    <div className="rk-band rk-cont-band" data-testid="risk-contingency-band">
      <Section
        testid="risk-schedule-contingency"
        title={tr('ws.rk.contingency_title')}
        meta={tr('ws.rk.contingency_meta', { p: pLevel })}
        actions={
          <Segmented
            testid="risk-contingency-plevel"
            label={tr('ws.rk.contingency_title')}
            value={pLevel}
            onChange={(v: number) => setPLevel(v as ContingencyPLevel)}
            items={CONTINGENCY_PLEVELS.map((q) => ({ value: q, label: `P${q}` }))}
          />
        }
      >
        <div className="rk-kpis">
          <KpiBand cols={cont.mitigationSavedWd != null ? 4 : 3} label={tr('ws.rk.contingency_title')}>
            <KpiTile
              testid="risk-contingency-det"
              label={tr('ws.rk.contingency_det')}
              value={fmtFinish(ctx.startDate, cont.detDay, 'd')}
              note={`${cont.detWd} wd`}
            />
            <KpiTile
              testid="risk-contingency-target"
              label={tr('ws.rk.contingency_target', { p: pLevel })}
              value={fmtFinish(ctx.startDate, cont.targetDay, 'd')}
              note={`${cont.targetWd} wd`}
            />
            <KpiTile
              hero
              testid="risk-contingency-buffer"
              label={tr('ws.rk.contingency_buffer', { p: pLevel })}
              value={`${cont.signedBufferWd >= 0 ? '+' : '−'}${Math.abs(cont.signedBufferWd)} wd`}
              note={tr('ws.rk.contingency_meta', { p: pLevel })}
            />
            {cont.mitigationSavedWd != null ? (
              <KpiTile
                testid="risk-contingency-mit-saved"
                label={tr('ws.rk.contingency_mit_saved')}
                value={`${cont.mitigationSavedWd >= 0 ? '−' : '+'}${Math.abs(cont.mitigationSavedWd)} wd`}
                note={`Post P${pLevel}: +${cont.postBufferWd ?? 0} wd`}
              />
            ) : null}
          </KpiBand>
        </div>
        <div className="rk-bar thin" data-testid="risk-contingency-actions">
          <Segmented
            testid="risk-contingency-mode"
            label={tr('ws.rk.contingency_title')}
            value={mode}
            onChange={(v: string) => setMode(v as ContingencyApplyMode)}
            items={[
              { value: 'buffer', label: tr('ws.rk.contingency_mode_buffer') },
              { value: 'percentile', label: tr('ws.rk.contingency_mode_pct') },
            ]}
          />
          <button
            type="button"
            className="btn ink sm"
            data-testid="risk-apply-contingency"
            disabled={!ctx.project || !ctx.commit || (mode === 'buffer' && cont.bufferWd <= 0)}
            onClick={handleApplyContingency}
          >
            {tr('ws.rk.apply_contingency', { p: pLevel })}
          </button>
          {canMitigate ? (
            <button
              type="button"
              className="btn cream sm"
              data-testid="risk-apply-mitigation"
              onClick={handleApplyMitigation}
            >
              {tr('ws.rk.apply_mitigation')}
            </button>
          ) : null}
          {showUndo ? (
            <button
              type="button"
              className="btn cream sm"
              data-testid="risk-contingency-undo"
              onClick={handleUndo}
            >
              {tr('ws.rk.undo_apply')}
            </button>
          ) : null}
          {lastApplied ? (
            <StatusPill tone="ok" testid="risk-contingency-status">
              {lastApplied.label}
            </StatusPill>
          ) : null}
        </div>
      </Section>

      <Section
        testid="risk-ci-table"
        title={tr('ws.rk.ci_table_title')}
        meta={tr('ws.rk.ci_table_meta', { n: ciRows.length })}
      >
        <div className="rk-ci-scroll">
          <Table label={tr('ws.rk.ci_table_title')} className="rk-small">
            <colgroup>
              <col style={{ width: 64 }} />
              <col />
              <col style={{ width: 48 }} />
              <col style={{ width: 112 }} />
            </colgroup>
            <thead>
              <tr>
                <Th>ID</Th>
                <Th>{tr('risk.activity')}</Th>
                <Th num>TF</Th>
                <Th>{tr('risk.criticality_index')}</Th>
              </tr>
            </thead>
            <tbody>
              {ciRows.map((row) => (
                <tr
                  key={row.id}
                  data-testid={'risk-ci-row-' + row.id}
                  className={onPickActivity ? 'click' : undefined}
                  onClick={onPickActivity ? () => onPickActivity(row.id) : undefined}
                >
                  <td><b>{row.id}</b></td>
                  <td title={row.name}>{row.name}</td>
                  <td className="num">{row.tf > 0 ? `+${row.tf}` : row.tf}</td>
                  <td>
                    <span className="rk-ci-cell">
                      <span className="rk-grow">
                        <Meter
                          value={row.ci * 100}
                          label={`${row.id} CI`}
                          tone={row.ci >= 0.7 ? 'bad' : row.ci >= 0.3 ? 'warn' : 'ok'}
                        />
                      </span>
                      <span className="mono rk-ci-pct" style={{ color: ciColor(row.ci) }}>
                        {pctS(row.ci)}
                      </span>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      </Section>
    </div>
  );
}
