// F137 Standards library (XLG-187..190, 204..206; boards 66 and 70). Library: every standard of this tenant and the shipped packs, the
// inheritance chain of the one picked (inherited / overridden / own), its overrides, rights, and the .solstd sharing file (export, import as a
// copy). Pins: each project version keeps the standard version it pinned; a newer version shows its diff (rules, CDs, checks) and moves only on
// Upgrade. Packs: what each pack binds on the core, the client overrides and the release gate per build. Logic: analysis/xlg/rulesStd.js,
// rulesApply.js, workspace/logic/xlgRules.js and xlgRulesStore.js.
import React, { useState, useEffect, Fragment } from 'react';
import { Tabs, Sec, Kpi, Btn, Chip } from './c04kit.tsx';
import { useRules, keyOf, labelOf, UserPick, Table, muted } from './F137kit.tsx';
import { effectiveRules, effectiveBindings, sectionCounts, SECTIONS, overridesOf, removeOverride, canEdit, newerOf, rulesChanged, upgradePin, findStd, validate } from '../../analysis/xlg/rulesStd.js';
import { bindsRow, releaseGate, resolveBindings, diffStates, fmtDay, BIND_COLUMNS } from '../../analysis/xlg/rulesApply.js';
import { stateUnder } from '../logic/xlgRules.js';
import { withStd, solstdZip, solstdName, readSolstd, TENANT } from '../logic/xlgRulesStore.js';
import { BUILDS, TARGETS, SOURCES, FACTS, SCOPE_KM } from '../../analysis/xlg/rulesDemo.js';
import { PFCC } from '../../analysis/xlg/contractDemo.js';
import { downloadFile } from '../../util/download.js';

type TFunc = (k: string, v?: Record<string, unknown>) => string;

interface StdRecord {
  id: string;
  name: string;
  version: string;
  level: string;
  parent?: { id: string; version: string } | null;
  effective?: string;
  pins?: string;
  state?: string;
  owner?: string;
  sources?: string[];
  rights?: { editors?: string[]; viewers?: string[] };
  tests?: unknown[];
}

interface PinRecord {
  project: string;
  version: string;
  std: string;
  pinned: string;
  since?: string;
  closed?: boolean;
}

interface OverrideItem {
  id: string;
  label: string;
  value: unknown;
  effect?: string;
  parent?: { value: unknown; name: string; version: string } | null;
}

interface RuleDiffItem {
  id: string;
  from?: { value: unknown; round?: string; clause?: string } | null;
  to?: { value: unknown; round?: string; clause?: string } | null;
}

interface StateDiff {
  cds: Array<{ key: string; now: string; after: string; delta: number }>;
  fail: Array<{ id: string; label: string; result: string }>;
  pass: Array<{ id: string; label: string; result: string }>;
}

interface RulesHook {
  lib: StdRecord[];
  listed: { rows: StdRecord[]; hidden: number };
  state: { user: string; pins: PinRecord[]; [k: string]: unknown };
  core: { version: string; [k: string]: unknown };
  viewer: boolean;
  save: (next: unknown) => void;
}

interface F137Api {
  t: TFunc;
  toast: (msg: string) => void;
  prefs: (id: string) => { get: <T>(k: string, fb: T) => T; set: (k: string, v: unknown) => void };
  role: () => string;
  [k: string]: unknown;
}

const LEVELS = ['company', 'shipped', 'client', 'project'];
const ctxFor = (rules: RulesHook, pin: PinRecord) => {
  const tg = (Object.values(TARGETS) as Array<{ project: string; phases: unknown }>).find((x) => x.project === pin.project);
  return tg ? { contract: PFCC, phases: tg.phases, sources: SOURCES, facts: FACTS, core: rules.core, km: SCOPE_KM } : null;
};

function Library({ api, t, rules }: { api: F137Api; t: TFunc; rules: RulesHook }) {
  const { lib, listed, state } = rules;
  const [sel, setSel] = useState('pfcc-contract@1.2.0');
  const [err, setErr] = useState('');
  const std = listed.rows.find((s) => keyOf(s) === sel) || listed.rows[0];
  const eff = effectiveRules(lib, std), val = validate(eff.rules), mine = canEdit(std, state.user) && !rules.viewer;
  const ovr: OverrideItem[] = overridesOf(lib, std), secs: Record<string, number> = sectionCounts(eff.rules);
  const rights = (s: StdRecord) => (canEdit(s, state.user) ? t('ws.xlgrules.editor') : t('ws.xlgrules.viewer'));
  const pinned = (s: StdRecord) => s.pins || state.pins.filter((p) => p.std === s.id && p.pinned === s.version).map((p) => p.project).join(', ') || t('ws.xlgrules.none');
  const exp = () => downloadFile(solstdName(std), solstdZip(lib, std), 'application/zip', { stamp: false });
  const imp = async (file: File) => {
    setErr('');
    try {
      const s = readSolstd(new Uint8Array(await file.arrayBuffer()), TENANT, state.user) as StdRecord;
      if (lib.some((x) => keyOf(x) === keyOf(s))) throw new Error(t('ws.xlgrules.import_exists', { s: labelOf(s) }));
      rules.save(withStd(state, s)); setSel(keyOf(s)); api.toast(t('ws.xlgrules.imported', { s: labelOf(s) }));
    } catch (e: unknown) { setErr(e instanceof Error ? e.message : String(e)); }
  };
  const drop = (id: string) => { rules.save(withStd(state, removeOverride(std, id))); api.toast(t('ws.xlgrules.override_removed', { id })); };
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 400px), 1fr))', gap: 10, minHeight: 0, overflow: 'auto' }} data-testid="f137-library">
      <div style={{ display: 'grid', gap: 6, alignContent: 'start', minWidth: 0, overflowX: 'auto' }}>
        {LEVELS.map((lv) => {
          const rows = listed.rows.filter((s) => s.level === lv);
          return rows.length ? (
            <Table key={lv} testid={'f137-level-' + lv} caption={t('ws.xlgrules.level_' + lv)} sel={rows.findIndex((s) => keyOf(s) === keyOf(std))} onRow={(s) => setSel(keyOf(s as unknown as StdRecord))}
              cols={[['name', t('ws.xlgrules.standard')], ['parent', t('ws.xlgrules.inherits')], ['version', t('ws.xlgrules.version')], ['eff', t('ws.xlgrules.effective')], ['pins', t('ws.xlgrules.pinned_by')], ['rights', t('ws.xlgrules.rights')], ['state', t('ws.xlgrules.state')]]}
              rows={rows.map((s) => ({ ...s, parent: s.parent ? `${((findStd(lib, s.parent.id, s.parent.version) as StdRecord | null) || {}).name || s.parent.id} ${s.parent.version}` : '-', eff: fmtDay(s.effective), pins: pinned(s), rights: rights(s), state: s.state || (validate(effectiveRules(lib, s).rules).draft ? t('ws.xlgrules.n_draft', { n: validate(effectiveRules(lib, s).rules).draft }) : t('ws.xlgrules.confirmed')) }))} />) : null;
        })}
        <div style={muted} data-testid="f137-hidden">{t('ws.xlgrules.hidden', { n: listed.hidden })}</div>
      </div>
      <div style={{ display: 'grid', gap: 8, alignContent: 'start', minWidth: 0, overflowX: 'auto' }}>
        <Sec title={t('ws.xlgrules.chain_of', { s: labelOf(std) })} testid="f137-chain">
          <div className="c4-row" style={{ gap: 6, flexWrap: 'wrap' }} data-testid="f137-chain-steps">{(eff.chain as StdRecord[]).map((c, i) => <Fragment key={c.id}>{i ? <span aria-hidden="true">{'>'}</span> : null}<Chip>{c.name} {c.version}</Chip></Fragment>)}</div>
          <div className="c4-kpis">
            <Kpi label={t('ws.xlgrules.in_effect')} value={eff.counts.total} testid="f137-total" />
            <Kpi label={t('ws.xlgrules.inherited')} value={eff.counts.inherited} testid="f137-inherited" />
            <Kpi label={t('ws.xlgrules.overridden')} value={eff.counts.overridden} testid="f137-overridden" />
            <Kpi label={t('ws.xlgrules.own')} value={eff.counts.own} testid="f137-own" />
          </div>
          <div style={muted} data-testid="f137-sections">{(SECTIONS as string[]).map((s) => t('ws.xlgrules.sec_' + s) + ' ' + secs[s]).join(' · ')}</div>
          <div style={muted}>{t('ws.xlgrules.validation', { c: val.confirmed, d: val.draft, o: val.out })}</div>
          <div style={muted}>{t('ws.xlgrules.owner_line', { o: std.owner || '-', e: fmtDay(std.effective), s: (std.sources || []).join(' · ') || '-' })}</div>
        </Sec>
        <Sec title={t('ws.xlgrules.overrides_here', { n: ovr.length })} testid="f137-overrides">
          <Table testid="f137-ovr" empty={t('ws.xlgrules.no_overrides')} cols={[['id', t('ws.xlgrules.id')], ['label', t('ws.xlgrules.rule')], ['was', t('ws.xlgrules.parent_value')], ['value', t('ws.xlgrules.value')]]}
            rows={ovr.map((o) => ({ ...o, was: o.parent ? `${o.parent.value} (${o.parent.name} ${o.parent.version})` : '-', value: String(o.value) }))} />
          {mine && ovr.length ? <div className="c4-row" style={{ gap: 4, flexWrap: 'wrap' }}>{ovr.map((o) => <Btn key={o.id} onClick={() => drop(o.id)} title={t('ws.xlgrules.remove_override_tip', { id: o.id })} data-testid={'f137-drop-' + o.id}>{t('ws.xlgrules.remove_override', { id: o.id })}</Btn>)}</div> : null}
        </Sec>
        <Sec title={t('ws.xlgrules.share')} testid="f137-share">
          <div style={muted}>{t('ws.xlgrules.share_note', { f: solstdName(std) })}</div>
          <div className="c4-row" style={{ gap: 6, alignItems: 'center' }}>
            <Btn onClick={exp} title={t('ws.xlgrules.export_tip')} data-testid="f137-export">{t('ws.xlgrules.export')}</Btn>
            <label className="c4-btn" title={t('ws.xlgrules.import_tip')}>{t('ws.xlgrules.import')}
              <input type="file" accept=".solstd,.zip" style={{ display: 'none' }} disabled={rules.viewer} onChange={(e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) imp(f); }} data-testid="f137-import" /></label>
          </div>
          {err ? <div className="c4-note c4-bad" role="alert" data-testid="f137-error">{err}</div> : null}
        </Sec>
        <Sec title={t('ws.xlgrules.rights_on', { s: std.name })} testid="f137-rights">
          <div style={muted}>{t('ws.xlgrules.editors', { n: (std.rights && std.rights.editors || []).length, u: (std.rights && std.rights.editors || []).join(', ') || '-' })}</div>
          <div style={muted}>{t('ws.xlgrules.viewers', { n: (std.rights && std.rights.viewers || []).length, u: (std.rights && std.rights.viewers || []).join(', ') || '-' })}</div>
          <div style={muted} data-testid="f137-you">{t('ws.xlgrules.you_are', { u: state.user, r: rights(std) })}</div>
        </Sec>
      </div>
    </div>
  );
}

function Pins({ api, t, rules }: { api: F137Api; t: TFunc; rules: RulesHook }) {
  const { lib, state } = rules;
  const [open, setOpen] = useState<string | null>(null);
  const rows = state.pins.map((p) => {
    const cur = findStd(lib, p.std, p.pinned) as StdRecord | null;
    const nx = !p.closed && cur ? (newerOf(lib, p.std, p.pinned) as StdRecord | null) : null;
    const ctx = nx && ctxFor(rules, p);
    const d: StateDiff | null = ctx && cur ? diffStates(stateUnder(lib, cur, ctx).state, stateUnder(lib, nx, ctx).state) : null;
    return { ...p, cur, nx, d, newer: nx ? nx.version : p.closed ? t('ws.xlgrules.kept') : '-', move: d ? t('ws.xlgrules.would_move', { c: d.cds.length, k: d.fail.length + d.pass.length }) : p.closed ? t('ws.xlgrules.closed_stays') : '-', since: fmtDay(p.since) };
  });
  const pick = rows.find((r) => r.project === open && r.nx);
  const upgrade = (projects: string[]) => {
    if (!pick || !pick.nx) return;
    let pins = state.pins;
    for (const p of projects) pins = upgradePin(pins, p, pick.nx.version);
    rules.save({ ...state, pins }); setOpen(null); api.toast(t('ws.xlgrules.upgraded', { p: projects.join(', '), v: pick.nx.version }));
  };
  const same = pick ? rows.filter((r) => r.nx && r.std === pick.std && r.pinned === pick.pinned).map((r) => r.project) : [];
  return (
    <div style={{ display: 'grid', gap: 8, alignContent: 'start', overflow: 'auto' }} data-testid="f137-pins">
      <div style={muted}>{t('ws.xlgrules.pins_note')}</div>
      <Table testid="f137-pin" cols={[['project', t('ws.xlgrules.project')], ['version', t('ws.xlgrules.version')], ['pinned', t('ws.xlgrules.pinned')], ['since', t('ws.xlgrules.since')], ['newer', t('ws.xlgrules.newer')], ['move', t('ws.xlgrules.move')]]}
        rows={rows} onRow={(r: (typeof rows)[number]) => setOpen(r.nx ? r.project : null)} sel={rows.findIndex((r) => r.project === open)} />
      {pick && pick.cur && pick.nx && pick.d ? (
        <Sec title={t('ws.xlgrules.upgrade_title', { s: pick.cur.name, a: pick.pinned, b: pick.nx.version, p: pick.project, v: pick.version })} testid="f137-diff">
          {(() => {
            const ch = rulesChanged(lib, pick.cur, pick.nx) as RuleDiffItem[];
            const pd = pick.d;
            const nxVer = pick.nx.version;
            return (<>
              <div className="c4-kpis">
                <Kpi label={t('ws.xlgrules.rules_changed')} value={ch.length} testid="f137-diff-rules" />
                <Kpi label={t('ws.xlgrules.cds_move')} value={pd.cds.length} testid="f137-diff-cds" />
                <Kpi label={t('ws.xlgrules.newly_failing')} value={pd.fail.length} testid="f137-diff-fail" />
              </div>
              <Table testid="f137-diff-rule" cols={[['id', t('ws.xlgrules.rule')], ['a', pick.pinned], ['b', nxVer], ['src', t('ws.xlgrules.source')]]}
                rows={ch.map((c) => ({ id: c.id, a: c.from ? `${c.from.value}${c.from.round ? ' · ' + c.from.round : ''}` : '-', b: c.to ? `${c.to.value}${c.to.round ? ' · ' + c.to.round : ''}` : '-', src: (c.to || c.from)?.clause || '' }))} />
              <Table testid="f137-diff-cd" empty={t('ws.xlgrules.no_cd_moves')} cols={[['key', t('ws.xlgrules.cd')], ['a', pick.pinned], ['b', nxVer], ['delta', t('ws.xlgrules.delta')]]}
                rows={pd.cds.map((c) => ({ key: c.key, a: fmtDay(c.now), b: fmtDay(c.after), delta: (c.delta > 0 ? '+' : '') + c.delta + ' d' }))} />
              <Table testid="f137-diff-chk" empty={t('ws.xlgrules.no_check_moves')} cols={[['id', t('ws.xlgrules.check')], ['label', t('ws.xlgrules.rule')], ['res', t('ws.xlgrules.result')]]}
                rows={[...pd.fail, ...pd.pass].map((c) => ({ id: c.id, label: c.label, res: c.result }))} />
              <div className="c4-row" style={{ gap: 6 }}>
                <Btn onClick={() => setOpen(null)} data-testid="f137-stay">{t('ws.xlgrules.stay', { v: pick.pinned })}</Btn>
                {same.length > 1 ? <Btn disabled={rules.viewer} onClick={() => upgrade(same)} data-testid="f137-upgrade-all">{t('ws.xlgrules.upgrade_all', { p: same.join(', ') })}</Btn> : null}
                <Btn kind="primary" disabled={rules.viewer} onClick={() => upgrade([pick.project])} data-testid="f137-upgrade">{t('ws.xlgrules.upgrade_one', { p: pick.project })}</Btn>
              </div>
            </>);
          })()}
        </Sec>
      ) : null}
    </div>
  );
}

const MARK: Record<string, string> = { bound: '●', draft: '◐' };
function Packs({ t, rules }: { t: TFunc; rules: RulesHook }) {
  const { lib, listed, core } = rules;
  const packs = listed.rows.filter((s) => s.state !== 'superseded');
  const rowOf = (s: StdRecord): Record<string, string | null> => bindsRow(resolveBindings(effectiveBindings(lib, s), effectiveRules(lib, s).rules, core).rows);
  const client = findStd(lib, 'opb-client', '2.0.0') as StdRecord | null;
  const bindKeys = Object.keys(BIND_COLUMNS);
  return (
    <div style={{ display: 'grid', gap: 8, alignContent: 'start', overflow: 'auto' }} data-testid="f137-packs">
      <Table testid="f137-binds" caption={t('ws.xlgrules.binds_caption', { c: core.version })}
        cols={[['name', t('ws.xlgrules.pack')], ['version', t('ws.xlgrules.version')], ['level', t('ws.xlgrules.level')], ...bindKeys.map((k): [string, string] => [k, t('ws.xlgrules.col_' + k)]), ['tests', t('ws.xlgrules.tests')]]}
        rows={packs.map((s) => { const b = rowOf(s); return { name: s.name, version: s.version, level: t('ws.xlgrules.level_' + s.level), ...Object.fromEntries(bindKeys.map((k) => [k, (b[k] && MARK[b[k]!]) || '-'])), tests: (s.tests || []).length }; })} />
      <div style={muted}>{t('ws.xlgrules.binds_legend')}</div>
      {client ? <Table testid="f137-client-ovr" caption={t('ws.xlgrules.client_overrides', { n: (overridesOf(lib, client) as OverrideItem[]).length })}
        cols={[['id', t('ws.xlgrules.rule')], ['co', t('ws.xlgrules.company_value')], ['cl', t('ws.xlgrules.client_value')], ['effect', t('ws.xlgrules.effect')]]}
        rows={(overridesOf(lib, client) as OverrideItem[]).map((o) => ({ id: o.id + ' ' + o.label, co: o.parent ? String(o.parent.value) : '-', cl: String(o.value), effect: o.effect || '-' }))} /> : null}
      {(BUILDS as Array<{ id: string; name: string; storage: string; ribbon: string[] }>).map((b) => {
        const g = releaseGate(lib, b, core) as { ok: boolean; packs: Array<{ name: string; version: string }>; vectors: { pass: number; total: number }; bindings: { unresolved: string[] }; foreign: string[] };
        return (
          <Sec key={b.id} title={t('ws.xlgrules.build', { n: b.name })} testid={'f137-build-' + b.id} right={<Chip kind={g.ok ? 'good' : 'bad'} testid={'f137-gate-' + b.id}>{g.ok ? t('ws.xlgrules.gate_pass') : t('ws.xlgrules.gate_fail')}</Chip>}>
            <div style={muted}>{t('ws.xlgrules.build_packs', { p: g.packs.map((p) => p.name + ' ' + p.version).join(' · ') })}</div>
            <div style={muted}>{t('ws.xlgrules.build_storage', { s: b.storage, r: b.ribbon.join(', ') })}</div>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12 }}>
              <li data-testid={'f137-gate-vectors-' + b.id}>{t('ws.xlgrules.gate_vectors', { p: g.vectors.pass, n: g.vectors.total })}</li>
              <li data-testid={'f137-gate-bindings-' + b.id}>{g.bindings.unresolved.length ? t('ws.xlgrules.gate_unresolved', { ids: g.bindings.unresolved.join(', '), c: core.version }) : t('ws.xlgrules.gate_bindings', { c: core.version })}</li>
              <li>{g.foreign.length ? t('ws.xlgrules.gate_foreign', { s: g.foreign.join(', ') }) : t('ws.xlgrules.gate_no_foreign')}</li>
            </ul>
          </Sec>
        );
      })}
    </div>
  );
}

const TABS = ['library', 'pins', 'packs'];
// props.cmd (ribbon Library menu): 'library' | 'packs'; 'pins' too
const tabOf = (cmd?: string) => (cmd && TABS.includes(cmd) ? cmd : 'library');
export default function F137Window({ api, props }: { api: F137Api; props?: { cmd?: string } }) {
  const cmd = props && props.cmd, t = api.t, rules = useRules(api as never) as unknown as RulesHook;
  const [tab, setTab] = useState(() => tabOf(cmd));
  useEffect(() => { if (cmd) setTab(tabOf(cmd)); }, [cmd]);
  return (
    <div className="c4" data-testid="f137" data-help="F137">
      <div className="c4-head">
        <span className="c4-title">{t('ws.xlgrules.lib_title')}</span>
        <span className="c4-grow" />
        <UserPick t={t} rules={rules} testid="f137-user" />
      </div>
      <Tabs tabs={TABS.map((v) => ({ v, label: t('ws.xlgrules.tab_' + v) }))} value={tab} onChange={setTab} />
      <div className="c4-body">
        {tab === 'library' ? <Library api={api} t={t} rules={rules} /> : tab === 'pins' ? <Pins api={api} t={t} rules={rules} /> : <Packs t={t} rules={rules} />}
      </div>
    </div>
  );
}
