// F121 DSV registers and book health (XLG-50..59): the Spools register linked to the Gantt by spool ID (status live, gasket rule, computed
// tie-in counts, removals with their events, name variants, the chain per sealine and the lift check), the Punch List (close with evidence,
// certificates), the Mech. Connector repair as a fragnet, the workbook health check with Fix / Ignore per finding, what is written and the
// Solvarium Report sheet, the template import report, and the leftover deliverables register or archive.
// Numbers: workspace/logic/dsvStore.js regModel / healthModel over analysis/xlg/dsvRegisters.js and bookHealth.js.
import React, { useState, useMemo } from 'react';
import { Sec, Kpi, Chip, Btn, Tabs, Radio } from './c04kit.tsx';
import { useDsv, BookBar, DsvEmpty, Msg, SrcNote, Tbl, WriteBtn, fm, hh, n1 } from './dsvkit.tsx';
import { regModel, healthModel } from '../logic/dsvStore.js';
import { writeXlsx, download } from '../../analysis/quality/xlsx.ts';
import { useHostView } from '../logic/hostView.ts';

interface DsvState {
  swl?: number;
  archived?: boolean;
  health?: Record<string, { ignore?: string; fixed?: boolean }>;
  punch?: Record<string, { evidence: string; by: string; at: number }>;
  [k: string]: unknown;
}

interface SpoolRow {
  id: string;
  sealine: string;
  name: string;
  from: string;
  to: string;
  up: string;
  gskUp?: string;
  down: string;
  gskDown?: string;
  dry: number | null;
  style: string;
  status: string;
  pct: number;
  date: number;
}

interface RemovalRow {
  id: string;
  weightTbc?: boolean;
  events: { at: number; text: string; forecast?: boolean }[];
}

interface PunchRow {
  no: string;
  topic: string;
  related: string;
  action: string;
  owner: string;
  due: number;
  status: string;
  evidence?: string;
}

interface FindingRow {
  id: string;
  severity: string;
  title: string;
  where: string;
  count: number;
  writes: string;
  action: string;
}

interface HealthOp {
  op: string;
  sheet?: string;
  ref?: string;
  range?: string;
  name?: string;
  target?: string;
  f?: string;
  v?: string;
  list?: string;
  formula?: string;
}

interface DelivRow {
  item: string;
  format: string;
  scope: string;
  due: number;
  received?: number;
  state: string;
}

export interface F121Api {
  t: (k: string, v?: Record<string, unknown>) => string;
  prefs: (id: string) => {
    get: <T>(k: string, def?: T) => T;
    set: (k: string, v: unknown) => void;
  };
  [k: string]: unknown;
}

export interface F121WindowProps {
  api: F121Api;
  props?: Record<string, unknown>;
}

const SEV: Record<string, string | undefined> = { error: 'bad', warning: 'warn', info: undefined };
const VIEWS = ['spools', 'punch', 'fragnet', 'health', 'leftovers'] as const;

export default function F121Window({ api, props }: F121WindowProps) {
  const t = api.t, pf = api.prefs('F121');
  const [st, save, held] = useDsv(api as never) as [DsvState | null, (next: unknown, label: string) => void, unknown];
  const [tab, setTab] = useHostView(props, VIEWS, () => pf.get('tab', 'spools')) as [string, (v: string) => void];
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [line, setLine] = useState<string | null>(null);
  const [why, setWhy] = useState<Record<string, string>>({});
  const [ev, setEv] = useState<{ evidence: string; by: string }>({ evidence: '', by: '' });
  const r = useMemo(() => (st ? regModel(st, held) : null), [st, held]);
  const h = useMemo(() => (st && tab === 'health' ? healthModel(st, held) : null), [st, held, tab]);
  if (!st || !r) return <DsvEmpty t={t} save={save as never} testid="f121" />;
  const go = (v: string) => { pf.set('tab', v); setTab(v); setMsg(null); };
  const set = (patch: Record<string, unknown>, label: string) => save({ ...st, ...patch }, label);
  const dec = st.health || {};
  const setDec = (id: string, v: { ignore?: string; fixed?: boolean } | null, label: string) => { const n = { ...dec }; if (v) n[id] = v; else delete n[id]; set({ health: n }, label); };
  const ignore = (f: FindingRow) => { const reason = (why[f.id] || '').trim(); if (!reason) { setMsg({ ok: false, text: t('ws.xlgdsv.ignore_needs', { f: f.title }) }); return; } setDec(f.id, { ignore: reason }, t('ws.xlgdsv.ignore')); setMsg(null); };
  const close = (p: PunchRow) => {
    if (!ev.evidence.trim() || !ev.by.trim()) { setMsg({ ok: false, text: t('ws.xlgdsv.close_needs') }); return; }
    set({ punch: { ...(st.punch || {}), [p.no]: { evidence: ev.evidence.trim(), by: ev.by.trim(), at: Math.floor(Date.now() / 60000) } } }, t('ws.xlgdsv.close_item'));
    setMsg({ ok: true, text: t('ws.xlgdsv.closed', { no: p.no }) });
  };
  const xlsx = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const exportReport = () => {
    if (!h) return;
    try { download('Solvarium Report.xlsx', writeXlsx([{ name: 'Solvarium Report', rows: h.report() }]), xlsx); setMsg({ ok: true, text: t('ws.xlgdsv.report_saved') }); }
    catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
  };
  const chains = r.chains as { sealine: string; error?: string; chain?: { from: string; id: string; to: string }[] }[];
  const ch = chains.find((c) => c.sealine === (line || (chains[0] && chains[0].sealine)));

  return (
    <div className="c4" data-testid="f121">
      <BookBar t={t} api={api as never} title={t('ws.xlgdsv.f121')} testid="f121" save={save as never} held={held as never} setMsg={setMsg} />
      <Tabs value={tab} onChange={go} tabs={VIEWS.map((v) => ({ v, label: t('ws.xlgdsv.tab_' + v) }))} />
      <div className="c4-body">
        <Msg msg={msg} testid="f121-msg" />
        {tab === 'spools' ? (<>
          <SrcNote t={t} src={r.src.spools} held={held as never} testid="f121-spools-src" />
          <div className="c4-kpis">
            <Kpi label={t('ws.xlgdsv.tieins')} value={r.counts.total} sub={t('ws.xlgdsv.tieins_sub', { n: r.counts.newFlanges, e: r.counts.existing })} testid="f121-tieins" />
            <Kpi label={t('ws.xlgdsv.gaskets')} value={`R70 ${r.counts.R70} · R71 ${r.counts.R71}`} sub={r.counts.CHECK ? t('ws.xlgdsv.gasket_check', { n: r.counts.CHECK }) : t('ws.xlgdsv.gasket_rule')} testid="f121-gaskets" />
            <Kpi label={t('ws.xlgdsv.installed')} value={`${r.reg.total.done} / ${r.reg.total.scope}`} sub={t('ws.xlgdsv.pct_n', { n: r.reg.total.pct })} testid="f121-installed" />
            <Kpi label={t('ws.xlgdsv.heaviest')} value={r.lift.heaviest ? `${r.lift.heaviest} ${n1(r.lift.dry)} t` : '—'} sub={t('ws.xlgdsv.swl_pct', { pct: r.lift.pct, swl: st.swl || 50 })} testid="f121-lift" />
          </div>
          <Sec title={t('ws.xlgdsv.register_title', { n: r.reg.rows.length })} testid="f121-register" right={
            <label className="c4-field">{t('ws.xlgdsv.swl')}<input type="number" min="1" step="1" value={st.swl || 50} data-testid="f121-swl" title={t('ws.xlgdsv.swl_tip')}
              onChange={(e) => { const v = Math.round(+e.target.value); if (v > 0) set({ swl: v }, t('ws.xlgdsv.swl')); }} /></label>}>
            {r.lift.tbc.length ? <div className="c4-note" data-testid="f121-tbc">{t('ws.xlgdsv.weight_tbc', { list: r.lift.tbc.join(', ') })}</div> : null}
            <Tbl testid="f121-reg-tbl" rows={r.reg.rows as never} rowKey={(s) => (s as unknown as SpoolRow).id} rowClass={(s) => ((s as unknown as SpoolRow).style === 'removal' ? 'c4-alt' : undefined)} cols={[
              { k: 'id', label: t('ws.xlgdsv.id') }, { k: 'sealine', label: t('ws.xlgdsv.sealine') }, { k: 'name', label: t('ws.xlgdsv.name') }, { k: 'from', label: t('ws.xlgdsv.from') }, { k: 'to', label: t('ws.xlgdsv.to') },
              { k: 'up', label: t('ws.xlgdsv.up'), f: (s) => { const row = s as unknown as SpoolRow; return `${row.up}${row.gskUp ? ' · ' + row.gskUp : ''}`; } },
              { k: 'down', label: t('ws.xlgdsv.down'), f: (s) => { const row = s as unknown as SpoolRow; return `${row.down}${row.gskDown ? ' · ' + row.gskDown : ''}`; } },
              { k: 'dry', label: t('ws.xlgdsv.dry_t'), num: true, f: (s) => { const row = s as unknown as SpoolRow; return row.dry == null ? t('ws.xlgdsv.tbc') : n1(row.dry); } },
              { k: 'style', label: t('ws.xlgdsv.style'), f: (s) => t('ws.xlgdsv.st_' + (s as unknown as SpoolRow).style) },
              { k: 'status', label: t('ws.xlgdsv.status'), f: (s) => { const row = s as unknown as SpoolRow; return <Chip kind={row.status === 'installed' || row.status === 'recovered' ? 'good' : row.status === 'no step' ? 'warn' : undefined}>{row.status}</Chip>; } },
              { k: 'pct', label: t('ws.xlgdsv.pct'), num: true }, { k: 'date', label: t('ws.xlgdsv.date'), f: (s) => fm((s as unknown as SpoolRow).date) }]} />
          </Sec>
          <Sec title={t('ws.xlgdsv.chain_title')} testid="f121-chain" right={<Radio value={(ch && ch.sealine) || ''} onChange={setLine} testid="f121-line" options={chains.map((c) => ({ v: c.sealine, label: c.sealine }))} />}>
            {ch && ch.error ? <div className="c4-note c4-bad" role="alert">{ch.error}</div> : null}
            {ch && ch.chain ? <div className="c4-note" data-testid="f121-chain-text">{ch.chain.map((c) => `${c.from} > ${c.id}`).join(' > ') + (ch.chain.length ? ' > ' + ch.chain[ch.chain.length - 1].to : '')}</div> : null}
          </Sec>
          <Sec title={t('ws.xlgdsv.removals_title', { n: r.removals.length })} testid="f121-removals">
            <Tbl testid="f121-removals-tbl" rows={r.removals as never} rowKey={(x) => (x as unknown as RemovalRow).id} cols={[{ k: 'id', label: t('ws.xlgdsv.id') }, { k: 'w', label: t('ws.xlgdsv.dry_t'), f: (x) => ((x as unknown as RemovalRow).weightTbc ? t('ws.xlgdsv.tbc') : '') },
              { k: 'ev', label: t('ws.xlgdsv.events'), f: (x) => (x as unknown as RemovalRow).events.map((e) => `${fm(e.at)} ${e.text}${e.forecast ? ' (fc)' : ''}`).join('; ') }]} />
          </Sec>
          {r.variants ? <Sec title={t('ws.xlgdsv.variants_title', { n: r.variants.bySpool.size })} testid="f121-variants">
            <Tbl testid="f121-variants-tbl" rows={[...r.variants.bySpool.entries()] as never} rowKey={(v) => (v as unknown as [string, unknown])[0]} cols={[{ k: 'id', label: t('ws.xlgdsv.id'), f: (v) => (v as unknown as [string, unknown])[0] },
              { k: 's', label: t('ws.xlgdsv.spellings'), f: (v) => (v as unknown as [string, { spellings: { text: string; sheet: string; rows: number }[] }])[1].spellings.map((s) => `${s.text} (${s.sheet}, ${s.rows})`).join('; ') },
              { k: 'n', label: t('ws.xlgdsv.rows'), num: true, f: (v) => (v as unknown as [string, { rows: number }])[1].rows }]} />
          </Sec> : null}
        </>) : null}
        {tab === 'punch' ? (<>
          <SrcNote t={t} src={r.src.punch} held={held as never} testid="f121-punch-src" />
          <div className="c4-kpis">
            <Kpi label={t('ws.xlgdsv.open')} value={r.punchSum.open} testid="f121-open" />
            <Kpi label={t('ws.xlgdsv.closed_n')} value={r.punchSum.closed} testid="f121-closed" />
            <Kpi label={t('ws.xlgdsv.due_by')} value={r.punchSum.dueBy.length} sub={r.punchSum.dueBy.join(', ')} testid="f121-due" />
          </div>
          <Sec title={t('ws.xlgdsv.punch_title')} testid="f121-punch" right={<>
            <label className="c4-field">{t('ws.xlgdsv.evidence')}<input value={ev.evidence} onChange={(e) => setEv({ ...ev, evidence: e.target.value })} data-testid="f121-evidence" title={t('ws.xlgdsv.evidence_tip')} /></label>
            <label className="c4-field">{t('ws.xlgdsv.by')}<input value={ev.by} onChange={(e) => setEv({ ...ev, by: e.target.value })} data-testid="f121-by" title={t('ws.xlgdsv.by_tip')} /></label></>}>
            <Tbl testid="f121-punch-tbl" rows={r.punch as never} rowKey={(p) => (p as unknown as PunchRow).no} cols={[{ k: 'no', label: t('ws.xlgdsv.no') }, { k: 'topic', label: t('ws.xlgdsv.topic') }, { k: 'related', label: t('ws.xlgdsv.related') },
              { k: 'action', label: t('ws.xlgdsv.action') }, { k: 'owner', label: t('ws.xlgdsv.owner') }, { k: 'due', label: t('ws.xlgdsv.due'), f: (p) => fm((p as unknown as PunchRow).due, { time: false }) },
              { k: 'status', label: t('ws.xlgdsv.status'), f: (p) => { const row = p as unknown as PunchRow; return <Chip kind={row.status === 'CLOSED' ? 'good' : 'warn'}>{row.status}</Chip>; } },
              { k: 'x', label: t('ws.xlgdsv.close_item'), f: (p) => { const row = p as unknown as PunchRow; return row.status === 'CLOSED' ? (row.evidence || '') : <Btn onClick={() => close(row)} data-testid={'f121-close-' + row.no} title={t('ws.xlgdsv.close_tip')}>{t('ws.xlgdsv.close_item')}</Btn>; } }]} />
          </Sec>
          <Sec title={t('ws.xlgdsv.certs_title')} testid="f121-certs">
            <Tbl testid="f121-certs-tbl" rows={r.certs as never} rowKey={(c) => (c as { sealine: string }).sealine} cols={[{ k: 'sealine', label: t('ws.xlgdsv.sealine') }, { k: 'state', label: t('ws.xlgdsv.status') }, { k: 'carries', label: t('ws.xlgdsv.carries'), f: (c) => (c as { carries: string[] }).carries.join(', ') }]} />
          </Sec>
        </>) : null}
        {tab === 'fragnet' ? (
          <Sec title={t('ws.xlgdsv.fragnet_title', { h: r.fragnet.summary.hours, from: fm(r.fragnet.summary.start), to: fm(r.fragnet.summary.finish) })} testid="f121-fragnet">
            <div className="c4-note">{t('ws.xlgdsv.fragnet_note')}</div>
            <Tbl testid="f121-fragnet-tbl" rows={r.fragnet.steps as never} rowKey={(s) => (s as { no: number }).no} cols={[{ k: 'no', label: t('ws.xlgdsv.no'), num: true }, { k: 'text', label: t('ws.xlgdsv.step') },
              { k: 's', label: t('ws.xlgdsv.start'), f: (s) => fm((s as { start: number }).start) }, { k: 'f', label: t('ws.xlgdsv.finish'), f: (s) => fm((s as { finish: number }).finish) },
              { k: 'd', label: t('ws.xlgdsv.dur_h'), num: true, f: (s) => { const stp = s as { start: number; finish: number }; return hh(stp.finish - stp.start); } },
              { k: 'fl', label: t('ws.xlgdsv.float_h'), num: true, f: (s) => hh((s as { float: number }).float) }]} />
          </Sec>) : null}
        {tab === 'health' && h ? (<>
          <div className="c4-kpis">
            {['error', 'warning', 'info'].map((s) => <Kpi key={s} label={t('ws.xlgdsv.sev_' + s)} value={(h.F as FindingRow[]).filter((f) => f.severity === s).length} testid={'f121-sev-' + s} />)}
            <Kpi label={t('ws.xlgdsv.ops')} value={h.ops.length} sub={t('ws.xlgdsv.ops_sub')} testid="f121-ops-n" />
          </div>
          <Sec title={t('ws.xlgdsv.health_title', { name: h.name || t('ws.xlgdsv.sample') })} testid="f121-health" right={<Btn kind="primary" onClick={exportReport} title={t('ws.xlgdsv.report_tip')} data-help={t('ws.xlgdsv.report_tip')} data-testid="f121-report">{t('ws.xlgdsv.report')}</Btn>}>
            <Tbl testid="f121-findings" rows={h.F as never} rowKey={(f) => (f as unknown as FindingRow).id} cols={[
              { k: 'sev', label: t('ws.xlgdsv.severity'), f: (f) => { const row = f as unknown as FindingRow; return <Chip kind={SEV[row.severity]}>{t('ws.xlgdsv.sev_' + row.severity)}</Chip>; } }, { k: 'title', label: t('ws.xlgdsv.finding') },
              { k: 'where', label: t('ws.xlgdsv.where') }, { k: 'count', label: t('ws.xlgdsv.count'), num: true }, { k: 'writes', label: t('ws.xlgdsv.writes') },
              { k: 'd', label: t('ws.xlgdsv.decision'), f: (f) => {
                const row = f as unknown as FindingRow, d = dec[row.id];
                if (d && d.ignore != null) return <>{t('ws.xlgdsv.ignored', { why: d.ignore })} <Btn onClick={() => setDec(row.id, null, t('ws.xlgdsv.undo_decision'))} data-testid={'f121-undo-' + row.id} title={t('ws.xlgdsv.undo_decision')}>{t('ws.xlgdsv.undo_decision')}</Btn></>;
                return <>
                  {row.action === 'fix' ? <label className="c4-check"><input type="checkbox" checked={!!(d && d.fixed)} onChange={(e) => setDec(row.id, e.target.checked ? { fixed: true } : null, t('ws.xlgdsv.fix'))} data-testid={'f121-fix-' + row.id} /><span>{t('ws.xlgdsv.fix')}</span></label> : <Chip>{t('ws.xlgdsv.a_' + row.action)}</Chip>}
                  <input value={why[row.id] || ''} onChange={(e) => setWhy({ ...why, [row.id]: e.target.value })} placeholder={t('ws.xlgdsv.reason')} aria-label={t('ws.xlgdsv.reason')} data-testid={'f121-why-' + row.id} style={{ width: 120 }} />
                  <Btn onClick={() => ignore(row)} data-testid={'f121-ignore-' + row.id} title={t('ws.xlgdsv.ignore_tip')}>{t('ws.xlgdsv.ignore')}</Btn></>;
              } }]} />
          </Sec>
          <Sec title={t('ws.xlgdsv.ops_title', { n: h.ops.length })} testid="f121-ops" right={h.ops.length ? <WriteBtn t={t} api={api as never} setMsg={setMsg} ops={h.ops} testid="f121-write-fix" tip={t('ws.xlgdsv.write_fix_tip')} /> : null}>
            <div className="c4-note">{t('ws.xlgdsv.ops_note')}</div>
            <Tbl testid="f121-ops-tbl" rows={(h.ops as HealthOp[]).slice(0, 60) as never} cols={[{ k: 'op', label: t('ws.xlgdsv.op') }, { k: 'w', label: t('ws.xlgdsv.where'), f: (o) => { const op = o as unknown as HealthOp; return [op.sheet, op.ref || op.range || op.name || op.target].filter(Boolean).join(' '); } },
              { k: 'v', label: t('ws.xlgdsv.value'), f: (o) => { const op = o as unknown as HealthOp; return op.f || op.v || op.list || op.formula || ''; } }]} />
            {h.ops.length > 60 ? <div className="c4-note">{t('ws.xlgdsv.more', { n: h.ops.length - 60 })}</div> : null}
          </Sec>
          <Sec title={t('ws.xlgdsv.import_title')} testid="f121-import">
            <Tbl testid="f121-import-tbl" rows={[
              ['activities', h.read.activities && t('ws.xlgdsv.found_rows', { sheet: h.read.activities.sheet, n: h.read.activities.rows.length })],
              ['log', h.read.log && t('ws.xlgdsv.found_rows', { sheet: h.read.log.sheet, n: h.read.log.rows.length })],
              ['types', h.read.types && t('ws.xlgdsv.found_rows', { sheet: h.read.types.sheet, n: h.read.types.rows.length })],
              ['spools', h.read.spools && t('ws.xlgdsv.found_rows', { sheet: h.read.spools.sheet, n: h.read.spools.rows.length })],
              ['punch', h.read.punch && t('ws.xlgdsv.found_rows', { sheet: h.read.punch.sheet, n: h.read.punch.rows.length })],
              ['shutdowns', t('ws.xlgdsv.found_n', { n: h.read.shutdowns.length })], ['dashBlocks', t('ws.xlgdsv.found_n', { n: h.read.dashBlocks.length })]] as never} rowKey={(x) => (x as unknown as [string, unknown])[0]}
              cols={[{ k: 't', label: t('ws.xlgdsv.table'), f: (x) => t('ws.xlgdsv.tb_' + (x as unknown as [string, unknown])[0].toLowerCase()) }, { k: 'f', label: t('ws.xlgdsv.found'), f: (x) => (x as unknown as [string, string | null])[1] || <Chip kind="bad">{t('ws.xlgdsv.not_found')}</Chip> }]} />
            {h.read.missing.length ? <div className="c4-note c4-bad" role="alert" data-testid="f121-missing">{h.read.missing.join('; ')}</div> : null}
          </Sec>
        </>) : null}
        {tab === 'leftovers' ? (
          <Sec title={t('ws.xlgdsv.deliv_title', { n: r.deliv.rows.length, rec: r.deliv.received })} testid="f121-deliv" right={
            st.archived ? <><Chip kind="good" testid="f121-archived">{t('ws.xlgdsv.archived')}</Chip><WriteBtn t={t} api={api as never} setMsg={setMsg} ops={r.archive} testid="f121-write-archive" tip={t('ws.xlgdsv.write_archive_tip')} /></>
              : <Btn onClick={() => set({ archived: true }, t('ws.xlgdsv.archive'))} title={t('ws.xlgdsv.archive_tip')} data-help={t('ws.xlgdsv.archive_tip')} data-testid="f121-archive">{t('ws.xlgdsv.archive')}</Btn>}>
            {st.archived ? <div className="c4-note" data-testid="f121-archive-ops">{t('ws.xlgdsv.archive_ops', { list: (r.archive as { op: string; sheet: string }[]).map((o) => `${o.op} ${o.sheet}`).join('; ') })}</div> : null}
            <Tbl testid="f121-deliv-tbl" rows={r.deliv.rows as never} cols={[{ k: 'item', label: t('ws.xlgdsv.item') }, { k: 'format', label: t('ws.xlgdsv.format') }, { k: 'scope', label: t('ws.xlgdsv.scope') },
              { k: 'due', label: t('ws.xlgdsv.due'), f: (d) => fm((d as unknown as DelivRow).due, { time: false, year: true }) },
              { k: 'rec', label: t('ws.xlgdsv.received'), f: (d) => { const row = d as unknown as DelivRow; return row.received ? fm(row.received, { time: false, year: true }) : ''; } },
              { k: 'state', label: t('ws.xlgdsv.status'), f: (d) => { const row = d as unknown as DelivRow; return <Chip kind={row.state === 'received' ? 'good' : undefined}>{row.state}</Chip>; } }]} />
          </Sec>) : null}
      </div>
    </div>
  );
}
