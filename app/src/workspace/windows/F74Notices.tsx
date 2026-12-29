// F74 pieces for W-66 / W-67: an editable users-table field and the start / finish notice rules with their pending list. Logic: logic/access.js.
import React, { useState } from 'react';
import type { ReactElement } from 'react';
import * as AC from '../logic/access.js';
import { Chip as RawChip, Btn as RawBtn, Sec as RawSec, Row as RawRow, Lab as RawLab } from './c11kit.tsx';

type JsxComp = (props: Record<string, unknown>) => ReactElement | null;
const Chip = RawChip as unknown as JsxComp;
const Btn = RawBtn as unknown as JsxComp;
const Sec = RawSec as unknown as JsxComp;
const Row = RawRow as unknown as JsxComp;
const Lab = RawLab as unknown as JsxComp;

export interface FldProps {
  value?: string | null;
  commit: (next: string) => boolean | void;
  disabled?: boolean;
  label?: string;
  testid?: string;
  width?: number;
  placeholder?: string;
}

export interface NoticeRule {
  id: string;
  on: string;
  within: number;
  to: 'all' | string[];
}

export interface NoticeItem {
  key: string;
  status: string;
  to: string[];
  [key: string]: unknown;
}

export interface NoticesProps {
  api: { cpm: () => unknown };
  org: { noticeRules?: NoticeRule[]; notices?: NoticeItem[]; [key: string]: unknown };
  project: { dataDate?: number; [key: string]: unknown };
  actorId: string;
  save: (res: unknown, label: string) => boolean;
  t: (key: string, params?: Record<string, unknown>) => string;
  fmtDay: (day: number) => string;
}

/** a text field that commits on blur (one version / audit row per edit, not per key); a refused value goes back to the stored one */
export function Fld({ value, commit, disabled, label, testid, width = 110, placeholder = '-' }: FldProps) {
  return (
    <input
      type="text"
      key={value ?? ''}
      defaultValue={value || ''}
      placeholder={placeholder}
      disabled={disabled}
      aria-label={label}
      style={{ width }}
      data-testid={testid}
      onBlur={(e) => {
        if (e.target.value.trim() !== (value || '') && commit(e.target.value) === false) e.target.value = value || '';
      }}
    />
  );
}

export function Notices({ api, org, project, actorId, save, t, fmtDay }: NoticesProps) {
  const [on, setOn] = useState('both');
  const [within, setWithin] = useState('3');
  const [ran, setRan] = useState<number | null>(null);
  const rules = org.noticeRules || [];
  const list = org.notices || [];
  const day = (project.dataDate || 0) | 0;
  const cpm = api.cpm();
  const addRule = () => save(AC.setNoticeRule(org, { id: 'R' + (rules.length + 1), on, within: Number(within), to: 'all' }, actorId), t('ws.w66.l_rule'));
  const run = () => {
    if (!cpm) return;
    const r = AC.runNoticeRules(org, project, cpm, day, actorId) as { created: unknown[] };
    if (save(r, t('ws.w66.l_run'))) setRan(r.created.length);
  };
  return (
    <Sec title={t('ws.w66.title')} testid="f74-notice-rules">
      <div className="c11-note">{t('ws.w66.note')}</div>
      <Row>
        <Lab label={t('ws.w66.on')}><select value={on} onChange={(e) => setOn(e.target.value)} data-testid="f74-rule-on">{(AC.NOTICE_ON as string[]).map((o) => <option key={o} value={o}>{t('ws.w66.on_' + o)}</option>)}</select></Lab>
        <Lab label={t('ws.w66.within')}><input type="number" min="0" step="1" value={within} onChange={(e) => setWithin(e.target.value)} style={{ width: 70 }} data-testid="f74-rule-within" /></Lab>
        <Btn onClick={addRule} testid="f74-rule-add">{t('ws.w66.add')}</Btn>
      </Row>
      <ul className="c11-list" data-testid="f74-rule-list">
        {rules.map((r) => (
          <li key={r.id} data-testid={'f74-rule-' + r.id}>
            <b>{r.id}</b> {t('ws.w66.rule', { on: t('ws.w66.on_' + r.on), n: r.within, to: r.to === 'all' ? t('ws.w66.to_all') : r.to.length })}
          </li>
        ))}
      </ul>
      <Row>
        <Btn kind="primary" onClick={run} disabled={!rules.length || !cpm} testid="f74-rule-run">{t('ws.w66.run', { d: fmtDay(day) })}</Btn>
        {ran != null ? <Chip kind="info" testid="f74-rule-ran">{t('ws.w66.ran', { n: ran })}</Chip> : null}
      </Row>
      <h4>{t('ws.w66.pending')}</h4>
      {list.length ? (
        <table className="c11-tbl" data-testid="f74-notice-table">
          <tbody>
            {list.map((n) => (
              <tr key={n.key} data-testid={'f74-notice-' + n.key} data-status={n.status}>
                <td>{AC.noticeText(n, fmtDay)}</td>
                <td>{t('ws.w66.to_n', { n: n.to.length })}</td>
                <td>
                  {n.status === 'sent' ? (
                    <Chip kind="good">{t('ws.w66.sent')}</Chip>
                  ) : (
                    <>
                      <Chip kind="warn">{t('ws.w66.pend')}</Chip>{' '}
                      <Btn onClick={() => save(AC.markNoticeSent(org, n.key, actorId), t('ws.w66.l_mark'))} testid={'f74-notice-mark-' + n.key}>{t('ws.w66.mark')}</Btn>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : <div className="c11-note" data-testid="f74-notice-none">{t('ws.w66.none')}</div>}
    </Sec>
  );
}
