// F145 Sequence (XLG-233, design boards 3-4): props.cmd 'rules' | 'resolve'.
// Rules: the standard sequence as before -> after steps with a min gap in days, exceptions per platform (step skipped or another gap, with a
// reason), the cross-vessel link rules (vessel step -> vessel step, type, lag, Applies to, Bars: xlgSync.setCrossRule expands a rule to its bar
// links and commits rule and links at once through api.commit), the linked bars one by one (type, lag, remove, Add link: setLink / linkAfter),
// and Check now (breaks and the result by platform). Save rules keeps them on the
// project (api.setExt F145), F114 reads them. Resolve: one break at a time, three ways out with their consequence previewed by a CPM solve:
// link the later bar after the earlier one (FS, lag = the rule's gap), keep the overlap with a note (F114 keeps it), or pull the earlier bar
// back, its row with it or the bar alone (refused when nothing is there to pull: its incoming lag is 0). Apply commits like a push (undo in F114).
import React from 'react';
import { Btn, Sec } from './c08kit.jsx';
import { useLinked, gate, useView, Tabs, signed, RippleMode } from './xlgbookkit.jsx';
import { vesselRows, pushBar, linkAfter, setLink, LINK_TYPES, sequenceOf, platformsOf, breakKey, crossPairs, setCrossRule } from '../logic/xlgSync.js';
import { rippleOf } from '../logic/xlgBook.js';
import { PHASES, DEFAULT_RULES } from '../../analysis/xlg/sequence.js';

const VIEWS = ['rules', 'resolve'];
const sel = { padding: '2px 4px', border: '1px solid var(--line-2)', borderRadius: 5, background: '#fff', font: 'inherit' };

export default function F145Window({ api, props }) {
  const L = useLinked(api), t = L.t;
  const [view, setView] = useView(props, VIEWS);
  const saved = api.ext('F145') || {};
  const [draft, setDraft] = React.useState(() => ({ rules: saved.rules || DEFAULT_RULES.map(r => ({ ...r, gap: 0 })), exceptions: saved.exceptions || [] }));
  const [pick, setPick] = React.useState(props && props.brk ? props.brk : null), [how, setHow] = React.useState('link'), [note, setNote] = React.useState(''), [msg, setMsg] = React.useState('');
  const [alone, setAlone] = React.useState(false), [nl, setNl] = React.useState({ before: '', after: '', type: 'FS', lag: '0' }), [lmsg, setLmsg] = React.useState('');
  const [nr, setNr] = React.useState({ bv: '', bs: '*', av: '', as: '*', type: 'FS', lag: '0', applies: 'all' });
  const [add, setAdd] = React.useState({ before: 'JKT', after: 'TS' }), [exc, setExc] = React.useState({ platform: '', step: 0, skip: true, gap: '1', reason: '' });
  const g = gate(api, L, 'F145', false);
  if (g) return g;
  const { project, cpm, book } = L, meta = book.meta, E = api.engine();
  const platforms = platformsOf(meta);
  const phase = (k) => t('ws.xlgbook.ph_' + k);
  let check;
  try { check = sequenceOf(project, cpm, meta, draft.rules, draft.exceptions); } catch (e) { check = { error: e.message || String(e) }; }
  const label = (id) => (project.activities.find(a => a.id === id) || {}).name || id;
  const setRule = (i, patch) => setDraft(d => ({ ...d, rules: d.rules.map((r, j) => (j === i ? { ...r, ...patch } : r)) }));
  const gapOf = (v) => { const n = Number(v); return Number.isInteger(n) && n >= 0 ? n : v; }; // a bad gap stays as typed so the check says so

  const rulesView = () => {
    const rows = vesselRows(project, cpm, meta), vesselOf = new Map(rows.flatMap(r => r.bars.map(b => [b.id, r.name])));
    const cross = project.activities.flatMap(a => (a.preds || []).filter(p => vesselOf.has(p.id) && vesselOf.has(a.id) && vesselOf.get(p.id) !== vesselOf.get(a.id))
      .map(p => ({ before: p.id, after: a.id, type: p.type || 'FS', lag: p.lag || 0 })));
    const bars = rows.flatMap(r => r.bars.map(b => ({ id: b.id, text: r.name + ' · ' + b.label, vessel: r.name })));
    const linkCommit = (r, key, x) => {
      if (r.error) { setLmsg(t('ws.xlgbook.link_err_' + r.error)); return; }
      const text = t('ws.xlgbook.' + key, { before: label(x.before), after: label(x.after) }), out = api.commit(r.project, text);
      setLmsg(out && out.ok === false ? out.error || '' : text);
    };
    const lagOf = (v) => { const n = Number(v); return v !== '' && Number.isInteger(n) ? n : NaN; };
    const addLink = () => {
      if (!nl.before || !nl.after) { setLmsg(t('ws.xlgbook.link_err_missing')); return; }
      const lag = lagOf(nl.lag);
      if (Number.isNaN(lag)) { setLmsg(t('ws.xlgbook.link_err_lag')); return; }
      linkCommit(linkAfter(project, nl.before, nl.after, lag, nl.type), 'link_added', nl);
    };
    const vname = (id) => (rows.find(r => r.id === id) || {}).name || id, xrules = saved.cross || [];
    const side = (s) => vname(s.vessel) + ' · ' + (s.step === '*' ? t('ws.xlgbook.any_step') : phase(s.step));
    const appliesOf = (v) => {
      const s = String(v).trim(); if (!s || /^all$/i.test(s)) return 'all';
      const codes = s.split(/[\s,]+/).filter(Boolean), bad = codes.find(c => !platforms.some(p => p.code === c));
      return bad ? { bad } : codes;
    };
    const ruleCommit = (rule, id, key) => {
      const r = setCrossRule(project, cpm, meta, rule, id);
      if (r.error) { setLmsg(t('ws.xlgbook.xrule_err_' + r.error)); return; }
      const x = rule || xrules.find(q => q.id === id), text = t('ws.xlgbook.' + key + (r.pairs.length === 1 && key !== 'xrule_removed' ? '_one' : ''), { before: side(x.before), after: side(x.after), n: r.pairs.length }), out = api.commit(r.project, text);
      setLmsg(out && out.ok === false ? out.error || '' : text);
    };
    const editApplies = (x, v) => {
      const applies = appliesOf(v);
      if (applies.bad) { setLmsg(t('ws.xlgbook.xrule_err_platform', { code: applies.bad })); return; }
      if (JSON.stringify(applies) !== JSON.stringify(x.applies)) ruleCommit({ ...x, applies }, x.id, 'xrule_set');
    };
    const addXrule = () => {
      const lag = lagOf(nr.lag), applies = appliesOf(nr.applies);
      if (Number.isNaN(lag)) { setLmsg(t('ws.xlgbook.xrule_err_lag')); return; }
      if (applies.bad) { setLmsg(t('ws.xlgbook.xrule_err_platform', { code: applies.bad })); return; }
      const id = 'x' + (1 + Math.max(0, ...xrules.map(q => Number(String(q.id).slice(1)) || 0)));
      ruleCommit({ id, before: { vessel: nr.bv, step: nr.bs }, after: { vessel: nr.av, step: nr.as }, type: nr.type, lag, applies }, id, 'xrule_added');
    };
    const pick = (k, label, opts) => (
      <select style={sel} value={nr[k]} aria-label={label} onChange={e => { const v = e.target.value; setNr(x => ({ ...x, [k]: v })); }} data-testid={'f145-xr-' + k}>{opts}</select>
    );
    const vesselOpts = (label) => [<option key="" value="">{label}</option>, ...rows.map(r => <option key={r.id} value={r.id}>{r.name}</option>)];
    const stepOpts = [<option key="*" value="*">{t('ws.xlgbook.any_step')}</option>, ...PHASES.map(p => <option key={p} value={p}>{phase(p)}</option>)];
    const byPf = platforms.map(p => ({ code: p.code, breaks: check.violations ? check.violations.filter(v => v.platform === p.code).length : 0 }));
    const saveRules = () => { const r = api.setExt('F145', { ...saved, ...draft }, t('ws.xlgbook.rules_saved')); setMsg(r && r.ok === false ? r.error || '' : t('ws.xlgbook.rules_saved')); };
    const addExc = () => {
      const r = draft.rules[exc.step]; if (!r || !exc.platform) return;
      const x = { platform: exc.platform, before: r.before, after: r.after, ...(exc.skip ? { skip: true } : { gap: gapOf(exc.gap) }), reason: exc.reason.trim(), set: new Date().toISOString().slice(0, 10) };
      setDraft(d => ({ ...d, exceptions: [...d.exceptions, x] }));
    };
    return (
      <>
        <Sec title={t('ws.xlgbook.chain')} testid="f145-chain">
          <p className="c4-muted" style={{ margin: 0 }}>{t('ws.xlgbook.chain_sub')}</p>
          <table className="c4-tbl"><thead><tr><th>{t('ws.xlgbook.before')}</th><th>{t('ws.xlgbook.after')}</th><th className="n">{t('ws.xlgbook.min_gap')}</th><th /></tr></thead>
            <tbody>{draft.rules.map((r, i) => (
              <tr key={r.before + r.after + i} data-testid="f145-rule">
                <td>{phase(r.before)}</td><td>{phase(r.after)}</td>
                <td className="n"><input type="number" min="0" step="1" value={r.gap ?? 0} aria-label={t('ws.xlgbook.min_gap') + ' ' + phase(r.before) + ' ' + phase(r.after)} onChange={e => setRule(i, { gap: gapOf(e.target.value) })} style={{ width: 52 }} data-testid={'f145-gap-' + i} /></td>
                <td><Btn onClick={() => setDraft(d => ({ ...d, rules: d.rules.filter((_, j) => j !== i) }))} data-testid={'f145-del-' + i}>{t('ws.xlgbook.remove')}</Btn></td>
              </tr>
            ))}</tbody>
          </table>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            {['before', 'after'].map(k => <select key={k} style={sel} value={add[k]} aria-label={t('ws.xlgbook.' + k)} onChange={e => setAdd(a => ({ ...a, [k]: e.target.value }))} data-testid={'f145-add-' + k}>{PHASES.map(p => <option key={p} value={p}>{phase(p)}</option>)}</select>)}
            <Btn onClick={() => add.before !== add.after && setDraft(d => ({ ...d, rules: [...d.rules, { ...add, gap: 0 }] }))} data-testid="f145-add">{t('ws.xlgbook.add_rule')}</Btn>
            <Btn onClick={() => setDraft({ rules: DEFAULT_RULES.map(r => ({ ...r, gap: 0 })), exceptions: [] })} data-testid="f145-reset">{t('ws.xlgbook.reset')}</Btn>
          </div>
          <span className="c4-muted">{t('ws.xlgbook.applies', { list: platforms.map(p => p.code).join(', ') || '-' })}</span>
        </Sec>
        <Sec title={t('ws.xlgbook.exceptions')} testid="f145-exc">
          {draft.exceptions.length ? (
            <table className="c4-tbl"><thead><tr><th>{t('ws.xlgbook.platform')}</th><th>{t('ws.xlgbook.step')}</th><th>{t('ws.xlgbook.change')}</th><th>{t('ws.xlgbook.reason')}</th><th /></tr></thead>
              <tbody>{draft.exceptions.map((x, i) => (
                <tr key={i} data-testid="f145-exc-row">
                  <td>{x.platform}</td><td>{phase(x.before)} {'->'} {phase(x.after)}</td><td>{x.skip ? t('ws.xlgbook.skipped') : t('ws.xlgbook.gap_d', { n: x.gap })}</td><td>{x.reason}{x.set ? <span className="c4-muted"> ({x.set})</span> : null}</td>
                  <td><Btn onClick={() => setDraft(d => ({ ...d, exceptions: d.exceptions.filter((_, j) => j !== i) }))}>{t('ws.xlgbook.remove')}</Btn></td>
                </tr>
              ))}</tbody>
            </table>
          ) : <span className="c4-muted">{t('ws.xlgbook.no_exc')}</span>}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <select style={sel} value={exc.platform} aria-label={t('ws.xlgbook.platform')} onChange={e => setExc(x => ({ ...x, platform: e.target.value }))} data-testid="f145-exc-pf"><option value="">{t('ws.xlgbook.platform')}</option>{platforms.map(p => <option key={p.code} value={p.code}>{p.code}</option>)}</select>
            <select style={sel} value={exc.step} aria-label={t('ws.xlgbook.step')} onChange={e => setExc(x => ({ ...x, step: +e.target.value }))} data-testid="f145-exc-step">{draft.rules.map((r, i) => <option key={i} value={i}>{phase(r.before)} {'->'} {phase(r.after)}</option>)}</select>
            <label style={{ display: 'flex', gap: 4, alignItems: 'center' }}><input type="checkbox" checked={exc.skip} onChange={e => setExc(x => ({ ...x, skip: e.target.checked }))} data-testid="f145-exc-skip" />{t('ws.xlgbook.skip')}</label>
            {!exc.skip ? <input type="number" min="0" step="1" value={exc.gap} aria-label={t('ws.xlgbook.min_gap')} onChange={e => setExc(x => ({ ...x, gap: e.target.value }))} style={{ width: 52 }} data-testid="f145-exc-gap" /> : null}
            <input value={exc.reason} placeholder={t('ws.xlgbook.reason')} aria-label={t('ws.xlgbook.reason')} onChange={e => setExc(x => ({ ...x, reason: e.target.value }))} style={{ flex: '1 1 140px' }} data-testid="f145-exc-reason" />
            <Btn onClick={addExc} disabled={!exc.platform} data-testid="f145-exc-add">{t('ws.xlgbook.add_exc')}</Btn>
          </div>
        </Sec>
        <Sec title={t('ws.xlgbook.cross')} testid="f145-cross">
          <p className="c4-muted" style={{ margin: 0 }}>{t('ws.xlgbook.cross_sub')}</p>
          <strong>{t('ws.xlgbook.xrules')}</strong>
          <span className="c4-muted">{t('ws.xlgbook.xrules_sub')}</span>
          {xrules.length ? (
            <table className="c4-tbl"><thead><tr><th>{t('ws.xlgbook.before')}</th><th>{t('ws.xlgbook.after')}</th><th>{t('ws.xlgbook.type')}</th><th className="n">{t('ws.xlgbook.lag')}</th><th>{t('ws.xlgbook.applies_to')}</th><th className="n">{t('ws.xlgbook.bars')}</th><th /></tr></thead>
              <tbody>{xrules.map(x => {
                const name = side(x.before) + ' ' + side(x.after), applied = x.applies === 'all' ? 'all' : x.applies.join(', ');
                return (
                  <tr key={x.id} data-testid="f145-xrule">
                    <td>{side(x.before)}</td><td>{side(x.after)}</td>
                    <td><select style={sel} value={x.type} aria-label={t('ws.xlgbook.type') + ' ' + name} onChange={e => ruleCommit({ ...x, type: e.target.value }, x.id, 'xrule_set')} data-testid="f145-xrule-type">
                      {LINK_TYPES.map(k => <option key={k} value={k}>{k}</option>)}</select></td>
                    <td className="n"><input key={x.lag} type="number" step="1" defaultValue={x.lag} aria-label={t('ws.xlgbook.lag') + ' ' + name} style={{ width: 52 }} data-testid="f145-xrule-lag"
                      onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                      onBlur={e => { if (lagOf(e.target.value) !== x.lag) ruleCommit({ ...x, lag: lagOf(e.target.value) }, x.id, 'xrule_set'); }} /></td>
                    <td><input key={applied} defaultValue={applied} title={x.applies === 'all' ? t('ws.xlgbook.all_platforms') : applied} aria-label={t('ws.xlgbook.applies_to') + ' ' + name} placeholder={t('ws.xlgbook.applies_hint')} style={{ width: 110 }} data-testid="f145-xrule-applies"
                      onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} onBlur={e => editApplies(x, e.target.value)} /></td>
                    <td className="n" data-testid="f145-xrule-bars">{crossPairs(project, cpm, meta, x).length}</td>
                    <td><Btn onClick={() => ruleCommit(null, x.id, 'xrule_removed')} data-testid="f145-xrule-del">{t('ws.xlgbook.remove')}</Btn></td>
                  </tr>
                );
              })}</tbody>
            </table>
          ) : <span className="c4-muted">{t('ws.xlgbook.no_xrules')}</span>}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            {pick('bv', t('ws.xlgbook.before') + ' ' + t('ws.xlgbook.vessel'), vesselOpts(t('ws.xlgbook.before') + ' ' + t('ws.xlgbook.vessel')))}
            {pick('bs', t('ws.xlgbook.before') + ' ' + t('ws.xlgbook.step'), stepOpts)}
            {pick('av', t('ws.xlgbook.after') + ' ' + t('ws.xlgbook.vessel'), vesselOpts(t('ws.xlgbook.after') + ' ' + t('ws.xlgbook.vessel')))}
            {pick('as', t('ws.xlgbook.after') + ' ' + t('ws.xlgbook.step'), stepOpts)}
            {pick('type', t('ws.xlgbook.type'), LINK_TYPES.map(k => <option key={k} value={k}>{k}</option>))}
            <input type="number" step="1" value={nr.lag} aria-label={t('ws.xlgbook.lag')} onChange={e => { const v = e.target.value; setNr(x => ({ ...x, lag: v })); }} style={{ width: 52 }} data-testid="f145-xr-lag" />
            <input value={nr.applies} aria-label={t('ws.xlgbook.applies_to')} placeholder={t('ws.xlgbook.applies_hint')} onChange={e => { const v = e.target.value; setNr(x => ({ ...x, applies: v })); }} style={{ width: 110 }} data-testid="f145-xr-applies" />
            <Btn onClick={addXrule} disabled={!nr.bv || !nr.av} data-testid="f145-xr-add">{t('ws.xlgbook.add_xrule')}</Btn>
          </div>
          <strong>{t('ws.xlgbook.linked_bars')}</strong>
          {cross.length ? (
            <table className="c4-tbl"><thead><tr><th>{t('ws.xlgbook.before')}</th><th>{t('ws.xlgbook.after')}</th><th>{t('ws.xlgbook.type')}</th><th className="n">{t('ws.xlgbook.lag')}</th><th /></tr></thead>
              <tbody>{cross.map(x => {
                const name = label(x.before) + ' ' + label(x.after);
                return (
                  <tr key={x.before + '>' + x.after} data-testid="f145-xlink">
                    <td>{vesselOf.get(x.before)} · {label(x.before)}</td><td>{vesselOf.get(x.after)} · {label(x.after)}</td>
                    <td><select style={sel} value={x.type} aria-label={t('ws.xlgbook.type') + ' ' + name} onChange={e => linkCommit(setLink(project, x.before, x.after, { type: e.target.value }), 'link_set', x)} data-testid="f145-xlink-type">
                      {LINK_TYPES.map(k => <option key={k} value={k}>{k}</option>)}</select></td>
                    <td className="n"><input key={x.lag} type="number" step="1" defaultValue={x.lag} aria-label={t('ws.xlgbook.lag') + ' ' + name} style={{ width: 52 }} data-testid="f145-xlink-lag"
                      onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                      onBlur={e => { if (lagOf(e.target.value) !== x.lag) linkCommit(setLink(project, x.before, x.after, { lag: lagOf(e.target.value) }), 'link_set', x); }} /></td>
                    <td><Btn onClick={() => linkCommit(setLink(project, x.before, x.after, null), 'link_removed', x)} data-testid="f145-xlink-del">{t('ws.xlgbook.remove')}</Btn></td>
                  </tr>
                );
              })}</tbody>
            </table>
          ) : <span className="c4-muted">{t('ws.xlgbook.no_cross')}</span>}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <select style={sel} value={nl.before} aria-label={t('ws.xlgbook.before')} onChange={e => setNl(x => ({ ...x, before: e.target.value, after: '' }))} data-testid="f145-xl-before">
              <option value="">{t('ws.xlgbook.before')}</option>{bars.map(b => <option key={b.id} value={b.id}>{b.text}</option>)}</select>
            <select style={sel} value={nl.after} aria-label={t('ws.xlgbook.after')} onChange={e => setNl(x => ({ ...x, after: e.target.value }))} data-testid="f145-xl-after">
              <option value="">{t('ws.xlgbook.after')}</option>{bars.filter(b => b.vessel !== vesselOf.get(nl.before)).map(b => <option key={b.id} value={b.id}>{b.text}</option>)}</select>
            <select style={sel} value={nl.type} aria-label={t('ws.xlgbook.type')} onChange={e => setNl(x => ({ ...x, type: e.target.value }))} data-testid="f145-xl-type">
              {LINK_TYPES.map(k => <option key={k} value={k}>{k}</option>)}</select>
            <input type="number" step="1" value={nl.lag} aria-label={t('ws.xlgbook.lag')} onChange={e => setNl(x => ({ ...x, lag: e.target.value }))} style={{ width: 52 }} data-testid="f145-xl-lag" />
            <Btn onClick={addLink} disabled={!nl.before || !nl.after} data-testid="f145-xl-add">{t('ws.xlgbook.add_link')}</Btn>
          </div>
          {lmsg ? <span role="status" data-testid="f145-xl-msg">{lmsg}</span> : null}
        </Sec>
        <Sec title={t('ws.xlgbook.test')} testid="f145-test">
          {check.error ? <span role="alert" className="c4-bad">{check.error}</span> : (
            <>
              <b role="status" data-testid="f145-result">{check.violations.length ? t('ws.xlgbook.breaks_n', { n: check.violations.length }) : t('ws.xlgsync.seq_ok')}</b>
              {check.violations.map(v => (
                <div key={breakKey(v)} data-testid="f145-break" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', border: '1px solid var(--warn-line)', background: 'var(--card)', color: '#7A5410', borderRadius: 6, padding: '4px 8px' }}>
                  <span>{t('ws.xlgbook.break_row', { platform: v.platform, after: label(v.after.id), before: label(v.before.id), overlap: v.overlap, gap: v.gap })}</span>
                  <Btn onClick={() => { setPick(breakKey(v)); setView('resolve'); }} data-testid="f145-to-resolve">{t('ws.xlgbook.resolve')}</Btn>
                </div>
              ))}
              <table className="c4-tbl" data-testid="f145-bypf"><thead><tr><th>{t('ws.xlgbook.platform')}</th><th>{t('ws.xlgbook.result')}</th></tr></thead>
                <tbody>{byPf.map(p => <tr key={p.code}><td>{p.code}</td><td className={p.breaks ? 'c4-bad' : 'c4-good'}>{p.breaks ? t('ws.xlgbook.breaks_n', { n: p.breaks }) : t('ws.xlgbook.ok')}</td></tr>)}</tbody>
              </table>
              <span className="c4-muted">{t('ws.xlgbook.warning_only')}</span>
            </>
          )}
        </Sec>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <Btn kind="primary" onClick={saveRules} disabled={!!check.error} data-testid="f145-save">{t('ws.xlgbook.save_rules')}</Btn>
          {msg ? <span role="status" data-testid="f145-msg">{msg}</span> : null}
        </div>
      </>
    );
  };

  const resolveView = () => {
    if (check.error) return <span role="alert" className="c4-bad">{check.error}</span>;
    const list = check.violations;
    if (!list.length) return <span role="status" data-testid="f145-none">{t('ws.xlgsync.seq_ok')}</span>;
    const i = Math.max(0, list.findIndex(v => breakKey(v) === pick)), v = list[i], key = breakKey(v);
    const ext114 = api.ext('F114') || {}, kept = ext114.kept || [];
    const option = (kind) => {
      if (kind === 'keep') return { keep: true };
      const r = kind === 'link' ? linkAfter(project, v.before.id, v.after.id, v.gap) : pushBar(project, v.before.id, -v.overlap, alone);
      if (r.error) return { error: r.error };
      const rip = rippleOf(E, project, cpm, r.project, meta), after = E.solveCPM(r.project);
      return { project: r.project, rip, breaks: rip.error || !after.ok ? null : sequenceOf(r.project, after, meta, draft.rules, draft.exceptions).violations.length };
    };
    const opts = { link: option('link'), keep: option('keep'), pull: option('pull') };
    const cur = opts[how];
    const apply = () => {
      if (how === 'keep') { api.setExt('F114', { ...ext114, kept: kept.includes(key) ? kept : [...kept, key], notes: { ...(ext114.notes || {}), [key]: note.trim() } }, t('ws.xlgsync.keep')); setMsg(t('ws.xlgbook.kept_msg')); return; }
      if (cur.error) return;
      const text = how === 'link' ? t('ws.xlgsync.linked', { before: label(v.before.id), after: label(v.after.id) }) : t('ws.xlgbook.pulled', { label: label(v.before.id), days: v.overlap });
      const out = api.commit(cur.project, text); setMsg(out && out.ok === false ? out.error || '' : text);
    };
    const consequence = (o) => (o.error ? <span className="c4-bad">{t('ws.xlgbook.not_possible_' + o.error, { label: label(v.before.id) })}</span> : o.rip && !o.rip.error ? (
      <span style={{ display: 'grid', gap: 2 }}>
        {o.rip.moved.map(m => <span key={m.id}>{m.label}: {L.app.fmtDate(m.from)} {'->'} {L.app.fmtDate(m.start)} ({signed(m.delta)} d)</span>)}
        {o.rip.vessels.map(x => <span key={x.vessel} className="c4-muted">{t('ws.xlgbook.ripple_finish', { vessel: x.vessel, was: L.app.fmtDate(x.was - 1), finish: L.app.fmtDate(x.finish - 1), delta: signed(x.delta) })}</span>)}
        {o.breaks != null ? <span>{t('ws.xlgbook.breaks_change', { from: list.length, to: o.breaks })}</span> : null}
      </span>
    ) : <span className="c4-bad">{t('ws.xlgsync.unsolved')}</span>);
    return (
      <>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <b data-testid="f145-break-title">{t('ws.xlgbook.break_of', { i: i + 1, n: list.length })}</b>
          <Btn onClick={() => setPick(breakKey(list[(i + list.length - 1) % list.length]))} disabled={list.length < 2} data-testid="f145-prev">{t('ws.xlgbook.prev')}</Btn>
          <Btn onClick={() => setPick(breakKey(list[(i + 1) % list.length]))} disabled={list.length < 2} data-testid="f145-next">{t('ws.xlgbook.next')}</Btn>
          {kept.includes(key) ? <span className="c4-tag">{t('ws.xlgbook.kept_tag')}</span> : null}
        </div>
        <Sec testid="f145-the-break">
          <span role="alert">{t('ws.xlgbook.break_row', { platform: v.platform, after: label(v.after.id), before: label(v.before.id), overlap: v.overlap, gap: v.gap })}</span>
          <span className="c4-muted">{t('ws.xlgbook.break_dates', { before: label(v.before.id), end: L.app.fmtDate(v.before.end - 1), after: label(v.after.id), start: L.app.fmtDate(v.after.start) })}</span>
        </Sec>
        <div role="radiogroup" aria-label={t('ws.xlgbook.how')} style={{ display: 'grid', gap: 8 }}>
          {['link', 'keep', 'pull'].map(k => (
            <label key={k} data-testid={'f145-opt-' + k} style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: 8, border: '1px solid ' + (how === k ? '#3F76A6' : '#D4D4D4'), borderRadius: 6, padding: 8, background: '#FFFDF7', opacity: opts[k].error ? 0.75 : 1 }}>
              <input type="radio" checked={how === k} onChange={() => setHow(k)} disabled={!!opts[k].error} />
              <span style={{ display: 'grid', gap: 4 }}>
                <b>{t('ws.xlgbook.opt_' + k, { before: label(v.before.id), after: label(v.after.id), gap: v.gap, days: v.overlap })}{k === 'link' ? <> <span className="c4-tag good">{t('ws.xlgbook.recommended')}</span></> : null}</b>
                {k === 'keep' ? <span className="c4-muted">{t('ws.xlgbook.keep_sub')}</span> : consequence(opts[k])}
              </span>
            </label>
          ))}
        </div>
        {how === 'pull' ? <RippleMode t={t} alone={alone} setAlone={setAlone} testid="f145-mode" /> : null}
        {how === 'keep' ? <label style={{ display: 'grid', gap: 4 }}>{t('ws.xlgbook.note')}<textarea rows={3} value={note} onChange={e => setNote(e.target.value)} data-testid="f145-note" /></label> : null}
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <Btn kind="primary" onClick={apply} disabled={!!cur.error || (how === 'keep' && !note.trim())} data-testid="f145-apply">{t('ws.xlgbook.apply')}</Btn>
          <span className="c4-muted">{t('ws.xlgbook.apply_sub')}</span>
          {msg ? <span role="status" data-testid="f145-msg">{msg}</span> : null}
        </div>
      </>
    );
  };

  return (
    <div className="c4" data-testid="f145" data-help="F145">
      <Tabs t={t} views={VIEWS} view={view} setView={setView} testid="f145" />
      <div className="c4-body">{view === 'rules' ? rulesView() : resolveView()}</div>
    </div>
  );
}
