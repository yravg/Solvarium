// Links window (Spider help 205): opens when a link is made between two activities that are already linked. Lists the links of the pair,
// Add (the first free link type) / Properties / Delete, and "Automatically close window".
import React, { useState } from 'react';
import type { ReactElement } from 'react';
import { Panel as RawPanel, Btn as RawBtn, Check as RawCheck, Note as RawNote, Table as RawTable, mono } from './c02ui.tsx';
import * as LK from '../logic/links.js';
import * as X from '../logic/linkExtras.js';
import { tr } from '../../i18n/index.js';

type JsxComp = (props: Record<string, unknown>) => ReactElement | null;
const Panel = RawPanel as unknown as JsxComp;
const Btn = RawBtn as unknown as JsxComp;
const Check = RawCheck as unknown as JsxComp;
const Note = RawNote as unknown as JsxComp;
const Table = RawTable as unknown as JsxComp;

interface PairLinkRow {
  key: string;
  pred: string;
  succ: string;
  type: string;
  lagVal: number;
  lagUnit: string;
  kind: string;
}

export interface F15PairProps {
  api: {
    prefs: (fid: string) => { get: <T>(k: string, d: T) => T; set: <T>(k: string, v: T) => void };
  };
  project: unknown;
  pair: { pred: string; succ: string };
  names: Map<string, string>;
  onClose: () => void;
  onSelect: (key: string) => void;
  onCommit: (res: unknown, label: string) => boolean;
}

export default function F15Pair({ api, project, pair, names, onClose, onSelect, onCommit }: F15PairProps) {
  const T = (k: string, v?: Record<string, unknown>) => tr('ws.e2.' + k, v);
  const prefs = api.prefs('F15');
  const [auto, setAuto] = useState<boolean>(() => prefs.get('pairAutoClose', false));
  const [sel, setSel] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'bad'; text: string } | null>(null);
  const links = X.pairLinks(project, pair.pred, pair.succ) as PairLinkRow[];
  const cur = links.find((l) => l.key === sel) || null;
  const done = () => { if (auto) onClose(); };
  const add = () => {
    const type = X.nextFreeType(project, pair.pred, pair.succ) as string | null;
    if (!type) { setMsg({ kind: 'bad', text: T('lw_full') }); return; }
    const r = (LK.addLink as unknown as (p: unknown, o: Record<string, unknown>) => { error?: string })(project, { pred: pair.pred, succ: pair.succ, type });
    if (r.error) { setMsg({ kind: 'bad', text: r.error }); return; }
    const key = LK.keyOf(pair.pred, pair.succ, type) as string;
    if (onCommit(r, T('lw_added', { link: pair.pred + ' → ' + pair.succ + ' ' + type }))) {
      setSel(key);
      onSelect(key);
      setMsg({ kind: 'ok', text: T('lw_added', { link: type }) });
      done();
    }
  };
  const props = () => {
    if (!cur) { setMsg({ kind: 'bad', text: T('lw_pick') }); return; }
    onSelect(cur.key);
    done();
  };
  const del = () => {
    if (!cur) { setMsg({ kind: 'bad', text: T('lw_pick') }); return; }
    const r = LK.removeLink(project, cur.key);
    if (onCommit(r, T('lw_label_del', { link: cur.pred + ' → ' + cur.succ + ' ' + cur.type }))) {
      setSel(null);
      setMsg({ kind: 'ok', text: T('lw_deleted', { link: cur.type }) });
      done();
    }
  };
  return (
    <Panel testid="f15-pair" title={T('lw_title')} sub={T('lw_sub')} right={<Btn testid="f15-pair-close" onClick={onClose}>{T('lw_close')}</Btn>}>
      <div style={{ fontSize: 12, display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '2px 8px', marginBottom: 6 }}>
        <span>{T('lw_pred')}</span><span><b style={mono}>{pair.pred}</b> {names.get(pair.pred)}</span>
        <span>{T('lw_succ')}</span><span><b style={mono}>{pair.succ}</b> {names.get(pair.succ)}</span>
      </div>
      <Table
        cols={[
          { k: 'type', label: tr('ws.links.type'), w: '40px', mono: true },
          { k: 'lag', label: tr('ws.links.lag'), w: '60px', mono: true, render: (r: PairLinkRow) => (r.lagVal > 0 ? '+' : '') + r.lagVal + ' ' + r.lagUnit },
          { k: 'kind', label: tr('ws.links.kind'), w: '1fr', render: (r: PairLinkRow) => tr('ws.links.k_' + String(r.kind).toLowerCase()) },
        ]}
        rows={links.map((l) => ({ ...l, id: l.key }))}
        selected={cur ? [cur.key] : []}
        onSelect={setSel}
        rowTestid={(r: PairLinkRow) => 'f15-pair-row-' + r.type}
        maxHeight={140}
        gap={7}
      />
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 8, flexWrap: 'wrap' }}>
        <Btn kind="primary" testid="f15-pair-add" onClick={add}>{T('lw_add')}</Btn>
        <Btn testid="f15-pair-props" onClick={props}>{T('lw_props')}</Btn>
        <Btn testid="f15-pair-del" onClick={del}>{T('lw_delete')}</Btn>
        <span style={{ flex: 1 }} />
        <Check testid="f15-pair-auto" checked={auto} onChange={(v: boolean) => { setAuto(v); prefs.set('pairAutoClose', v); }}>{T('lw_auto')}</Check>
      </div>
      {msg ? <div style={{ marginTop: 6 }}><Note kind={msg.kind} testid="f15-pair-msg">{msg.text}</Note></div> : null}
    </Panel>
  );
}
