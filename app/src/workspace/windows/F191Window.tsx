// G37 batch logic review. One button is one api.commit. Show driving path uses the Gantt focus filter (showInGantt); Show all clears it.
import React, { useState } from 'react';
import type { CSSProperties, ReactElement, ReactNode } from 'react';
import '../logic/logicStrings.js';
import { reviewLinks, removeLinks, addChain, setSoft, drivingPath, suggestSoftLinks } from '../logic/logicReview.js';
import { clearFilter } from '../logic/appOps.js';
import { Root as RawRoot, Strip as RawStrip, Panel as RawPanel, Btn as RawBtn, Note as RawNote, Check as RawCheck } from './c02ui.tsx';

const Root = RawRoot as (props: { testid?: string; children?: ReactNode }) => ReactElement | null;
const Strip = RawStrip as (props: { title?: ReactNode; sub?: ReactNode }) => ReactElement | null;
const Panel = RawPanel as (props: { testid?: string; title?: ReactNode; sub?: ReactNode; right?: ReactNode; bodyStyle?: CSSProperties; children?: ReactNode }) => ReactElement | null;
const Btn = RawBtn as (props: { testid?: string; kind?: string; disabled?: boolean; title?: string; onClick?: () => void; children?: ReactNode }) => ReactElement | null;
const Note = RawNote as (props: { kind?: string; testid?: string; children?: ReactNode }) => ReactElement | null;
const Check = RawCheck as (props: { testid?: string; checked?: boolean; disabled?: boolean; onChange?: (v: boolean) => void; children?: ReactNode }) => ReactElement | null;

const rowStyle: CSSProperties = { display: 'flex', gap: 8, alignItems: 'center', padding: '3px 6px', color: 'var(--text)' };
const softStyle: CSSProperties = { ...rowStyle, borderLeft: '3px solid var(--warn)', background: 'var(--warn-soft)', color: 'var(--warn-ink)' };

interface ReviewLink {
  pred: string;
  succ: string;
  type: string;
  soft?: boolean;
  off?: boolean;
}

interface ReviewResult {
  contained: ReviewLink[];
  uncontained: ReviewLink[];
}

interface EditOutcome {
  error?: string;
  path?: string[];
  changed?: number | boolean;
  project?: unknown;
}

export interface F191WindowProps {
  api: {
    t: (key: string, params?: Record<string, unknown>) => string;
    project: () => unknown;
    selection: () => string[];
    role: () => string;
    cpm: () => unknown;
    commit: (project: unknown, label?: string) => { ok?: boolean; error?: string } | null | undefined;
    goTab: (tab: string) => void;
    app?: { showInGantt?: (path: unknown, title: string) => void };
  };
}

export default function F191Window({ api }: F191WindowProps) {
  const t = (k: string, v?: Record<string, unknown>) => api.t('ws.lr.' + k, v);
  const project = api.project();
  const [succ, setSucc] = useState(false);
  const [msg, setMsg] = useState<{ kind: string; text: string } | null>(null);
  const [sugOn, setSugOn] = useState(false);
  if (!project) return <Root testid="f191"><div style={{ padding: 16 }}>{t('none')}</div></Root>;
  const ids = api.selection();
  const rev = reviewLinks(project, ids) as ReviewResult;
  const listed = [...rev.contained, ...rev.uncontained];
  const viewer = api.role() === 'viewer';
  const block = viewer ? t('viewer') : !ids.length ? t('none') : '';
  const say = (kind: string, text: string) => setMsg({ kind, text });
  const commit = (r: EditOutcome | null | undefined, label: string, okKey = 'done') => {
    if (!r || r.error) {
      const text = !r ? t('none') : r.error === 'loop' ? t('loop', { path: (r.path || []).join(t('arr')) }) : r.error === 'none' ? t('none_add') : r.error === 'need-two' ? t('need_two') : t('none');
      say('bad', text);
      return;
    }
    if (!r.changed) { say('info', t('none_add')); return; }
    const c = api.commit(r.project, label);
    if (!c || !c.ok) { say('bad', (c && c.error) || t('viewer')); return; }
    say('ok', t(okKey));
  };
  const line = (l: ReviewLink) => (
    <div key={l.pred + '>' + l.succ + ':' + l.type + (l.off ? ':off' : '')} data-soft={l.soft ? '1' : '0'} style={l.soft ? softStyle : rowStyle}>
      <b>{l.pred}</b>{t('arr')}<b>{l.succ}</b>
      <span>{l.type}</span>
      <Check testid={'f191-soft-' + l.pred + '-' + l.succ} checked={l.soft} disabled={!!block} onChange={(v) => commit(setSoft(project, [l], v) as EditOutcome, t(v ? 'make_soft' : 'make_hard'))}>{l.soft ? t('soft') : t('hard')}</Check>
      {l.off ? <span>{t('off')}</span> : null}
    </div>
  );
  const cpm = sugOn ? api.cpm() : null;
  const sug = (sugOn && cpm ? suggestSoftLinks(project, cpm) : []) as ReviewLink[];
  const sugLine = (l: ReviewLink) => (
    <div key={l.pred + '>' + l.succ} data-testid={'f191-sug-' + l.pred + '-' + l.succ} style={{ ...rowStyle, flexWrap: 'wrap' }}>
      <b>{l.pred}</b>{t('arr')}<b>{l.succ}</b>
      <span>{l.type}</span>
      <span style={{ flex: '1 1 160px', color: 'var(--muted)' }}>{t('sug_reason', { succ: l.succ })}</span>
      <Btn testid={'f191-accept-' + l.pred + '-' + l.succ} disabled={!!block} title={block} onClick={() => commit(setSoft(project, [l], true) as EditOutcome, t('make_soft'), 'accepted')}>{t('accept')}</Btn>
    </div>
  );
  const showPath = () => {
    if (ids.length !== 1) return;
    const path = drivingPath(project, ids[0], api.cpm(), { successors: succ });
    if (api.app && api.app.showInGantt) api.app.showInGantt(path, t('driving'));
    else api.goTab('gantt');
  };
  return (
    <Root testid="f191">
      <Strip title={t('title')} sub={t('sub')} />
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 10, display: 'flex', flexDirection: 'column', gap: 10 }}>
        {sugOn ? (
          <Panel testid="f191-sug" title={t('sug_title')} sub={cpm ? String(sug.length) : ''} bodyStyle={{ maxHeight: 220, overflow: 'auto' }}
            right={sug.length > 1 ? <Btn testid="f191-accept-all" kind="primary" disabled={!!block} title={block} onClick={() => commit(setSoft(project, sug, true) as EditOutcome, t('make_soft'), 'accepted')}>{t('accept_all', { n: sug.length })}</Btn> : null}>
            {!cpm ? <Note kind="bad" testid="f191-sug-err">{t('sug_err')}</Note>
              : sug.length ? sug.map(sugLine) : <Note testid="f191-sug-none">{t('sug_none')}</Note>}
            <div style={{ color: 'var(--muted)', fontSize: 11, padding: '6px 6px 0' }}>{t('sug_note')}</div>
          </Panel>
        ) : null}
        {ids.length === 1 ? <Note testid="f191-one">{t('one')}</Note> : null}
        {!ids.length ? <Note testid="f191-none">{t('none')}</Note> : null}
        <Panel testid="f191-in" title={t('contained')} sub={String(rev.contained.length)}>
          {rev.contained.length ? rev.contained.map(line) : <span>{t('empty')}</span>}
        </Panel>
        <Panel testid="f191-out" title={t('uncontained')} sub={String(rev.uncontained.length)}>
          {rev.uncontained.length ? rev.uncontained.map(line) : <span>{t('empty')}</span>}
        </Panel>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <Btn testid="f191-remove-in" disabled={!!block || !rev.contained.length} title={block || (!rev.contained.length ? t('no_in') : '')} onClick={() => commit(removeLinks(project, rev.contained) as EditOutcome, t('remove_in'))}>{t('remove_in')}</Btn>
          <Btn testid="f191-remove-out" disabled={!!block || !rev.uncontained.length} title={block || (!rev.uncontained.length ? t('no_out') : '')} onClick={() => commit(removeLinks(project, rev.uncontained) as EditOutcome, t('remove_out'))}>{t('remove_out')}</Btn>
          <Btn testid="f191-chain" kind="primary" disabled={!!block || ids.length < 2} title={block || (ids.length < 2 ? t('need_two') : '')} onClick={() => commit(addChain(project, ids) as EditOutcome, t('chain'))}>{t('chain')}</Btn>
          <Btn testid="f191-soft" disabled={!!block || !listed.length} title={block || (!listed.length ? t('no_links') : '')} onClick={() => commit(setSoft(project, listed, true) as EditOutcome, t('make_soft'))}>{t('make_soft')}</Btn>
          <Btn testid="f191-hard" disabled={!!block || !listed.length} title={block || (!listed.length ? t('no_links') : '')} onClick={() => commit(setSoft(project, listed, false) as EditOutcome, t('make_hard'))}>{t('make_hard')}</Btn>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <Btn testid="f191-suggest" onClick={() => setSugOn((v) => !v)}>{sugOn ? t('hide') : t('suggest')}</Btn>
          <Btn testid="f191-path" disabled={ids.length !== 1} title={ids.length === 1 ? t('driving') : t('need_one')} onClick={showPath}>{t('driving')}</Btn>
          <Btn testid="f191-all" onClick={() => { if (api.app) clearFilter(api.app); }}>{t('show_all')}</Btn>
          <Check testid="f191-succ" checked={succ} onChange={setSucc}>{t('succ')}</Check>
        </div>
        {msg ? <Note kind={msg.kind} testid="f191-msg">{msg.text}</Note> : null}
      </div>
    </Root>
  );
}
