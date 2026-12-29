// F51 Crews, skill pools and teams. Crews (multi-resources) bundle members x quantities x load and expand to demand when assigned; skill pools (By Quantity /
// By Productivity) list members by priority and resolve to the first that fits; teams are independent assignment sets of one activity with a start lag, a share
// rule and a priority. A change list shows every activity a crew edit touches before it is applied, "Update participants" can leave started activities on the old
// crew, an assignment hierarchy (team > multi-resource > skill > resource) and where-used lists complete it. Logic and numbers: workspace/logic/crews.js.
import React from 'react';
import { tr } from '../../i18n/index.js';
import { askFirst } from '../../util/userPrefs.ts';
import * as RM from '../logic/resModel.js';
import * as CR from '../logic/crews.js';
import { planContext } from '../logic/plan.js';
import { S, mono, useLive, Btn, Pill, Tabs, NumCell, TextCell, Check, Sel, n0, n1, n2, saveProject } from './c05ui.tsx';
import { keyActivate } from '../../util/keyActivate.ts';
import type { WinWindowProps } from './winApi.ts';

export default function F51Window({ api, props }: WinWindowProps) {
  const bump: any = useLive(api);
  const t: any = api.t, p: any = api.project();
  const embedded: any = !!(props && props.embedded); // shown inside F17 instead of as its own floating window: no title bar then
  const [tab, setTab] = React.useState((props && props.tab) || 'crews');
  React.useEffect(() => { if (props && props.tab) setTab(props.tab); }, [props && props.tab]); // an embedding host that switches sub-views: follow it
  const [msg, setMsg] = React.useState<any>(null);
  const crews: any = React.useMemo(() => CR.readCrews(p), [p]);
  const skills: any = React.useMemo(() => CR.readSkills(p), [p]);
  const participants: any = skills.reduce((s: any, k: any) => s + k.members.length, 0);
  const teamActs: any = p.activities.filter((a: any) => RM.readAssignments(p).rows.some((r: any) => r.act === a.id && r.team)).length;
  const items: any = [
    { id: 'crews', label: t('ws.f51.tab_crews'), count: crews.length }, { id: 'skills', label: t('ws.f51.tab_skills'), count: skills.length },
    { id: 'teams', label: t('ws.f51.tab_teams') }, { id: 'tree', label: t('ws.f51.tab_tree') },
  ];
  const save: any = (project: any, label: any) => { const r = saveProject(api, api.project(), project, label); bump(); if (r && r.ok === false) { setMsg({ tone: 'bad', text: r.error || t('ws.f51.err_commit') }); return false; } setMsg(null); return true; };
  const err: any = (e: any) => setMsg({ tone: 'bad', text: t('ws.f51.err_' + String(e).replace(/[A-Z]/g, (c: any) => '_' + c.toLowerCase()).replace(/-/g, '_')) });
  const ctx: any = { api, p, t, crews, skills, save, err, bump, setMsg };
  return (
    <div style={S.root} data-testid="f51-root" data-embedded={embedded ? '1' : undefined}>
      {!embedded ? (
        <div style={S.bar}>
          <span style={S.title}>{t('ws.f51.title')}</span>
          <span style={S.sub} data-testid="f51-counts">{t('ws.f51.counts', { c: crews.length, s: skills.length, m: participants, t: teamActs })}</span>
          <span style={{ flex: 1 }} />
          <Pill tone={RM.srcOf(p) ? 'ok' : undefined} title={RM.srcOf(p) ? t('ws.f51.src_spider_tip') : t('ws.f51.src_day_tip')} testid="f51-source">{RM.srcOf(p) ? t('ws.f51.src_spider') : t('ws.f51.src_day')}</Pill>
        </div>
      ) : null}
      <div style={{ ...S.bar, padding: '5px 14px' }}><Tabs items={items} value={tab} onChange={setTab} testid="f51-tab" /></div>
      {msg ? <div style={{ ...(msg.tone === 'bad' ? S.bad : S.warn), margin: '8px 14px 0' }} data-testid="f51-msg">{msg.text}</div> : null}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', padding: '10px 14px', gap: 12 }}>
        {tab === 'crews' ? <Crews {...ctx} initial={props && props.id} /> : null}
        {tab === 'skills' ? <Skills {...ctx} initial={props && props.id} /> : null}
        {tab === 'teams' ? <Teams {...ctx} initial={props && props.act} /> : null}
        {tab === 'tree' ? <Tree {...ctx} initial={props && props.act} /> : null}
      </div>
    </div>
  );
}

const WhereUsed: any = ({ t, api, list }: any) => (
  <div style={{ ...S.card, padding: 10 }} data-testid="f51-where">
    <div style={S.lbl}>{t('ws.f51.where')}</div>
    {list.length === 0 ? <div style={S.sub}>{t('ws.f51.where_none')}</div> : (
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
        <thead><tr><th style={{ ...S.th, textAlign: 'left' }}>{t('ws.f51.w_act')}</th><th style={{ ...S.th, textAlign: 'left' }}>{t('ws.f51.w_name')}</th><th style={{ ...S.th, textAlign: 'right' }}>{t('ws.f51.w_wd')}</th><th style={{ ...S.th, textAlign: 'left' }}>{t('ws.f51.w_via')}</th></tr></thead>
        <tbody>{list.map((w: any) => (
          <tr key={w.act + w.via + (w.crew || '')} onClick={() => { api.select([w.act]); api.goTab('gantt'); }} data-testid={'f51-where-' + w.act} style={{ cursor: 'pointer', borderTop: '1px solid var(--track)' }} title={t('ws.f51.where_open')} tabIndex={0} onKeyDown={keyActivate(() => { api.select([w.act]); api.goTab('gantt'); })}>
            <td style={{ ...S.td, fontFamily: mono, fontWeight: 700 }}>{w.act}</td><td style={S.td}>{w.name}</td><td style={{ ...S.td, ...S.num }}>{w.wd}</td>
            <td style={S.td}>{t('ws.f51.via_' + w.via)}{w.crew && w.via !== 'crew' ? ' ' + w.crew : ''}{w.team ? ' · ' + t('ws.f51.team') + ' ' + w.team : ''}</td>
          </tr>))}</tbody>
      </table>
    )}
  </div>
);

function Crews({ api, p, t, crews, skills, save, err, bump, setMsg, initial }: any) {
  const [sel, setSel] = React.useState(initial || (crews[0] && crews[0].code) || null);
  const crew: any = crews.find((c: any) => c.code === sel) || null;
  const res: any = React.useMemo(() => RM.readResources(p), [p]);
  const mk: any = (c: any) => ({ name: c.name, members: c.members.map((m: any) => ({ kind: m.kind, code: m.code, units: String(m.units), load: String(m.load) })), future: true });
  const [d, setD] = React.useState(() => (crew ? mk(crew) : null));
  const [assign, setAssign] = React.useState('');
  React.useEffect(() => { setD(crew ? mk(crew) : null); }, [sel, p]);
  const started: any = new Set(p.activities.filter((a: any) => a.status === 'Active' || a.status === 'Complete').map((a: any) => a.id));
  const parsed: any = d ? d.members.map((m: any) => ({ kind: m.kind, code: m.code, units: parseFloat(String(m.units).replace(',', '.')), load: parseFloat(String(m.load).replace(',', '.')) })) : [];
  const changed: any = d && crew && JSON.stringify(parsed.map((m: any) => [m.kind, m.code, m.units, m.load])) !== JSON.stringify(crew.members.map((m: any) => [m.kind, m.code, m.units, m.load]));
  const cl: any = d && crew && changed ? CR.crewChangeList(p, crew.code, parsed, ((d.future as any) ? { only: new Set(crew.usedBy.filter((a: any) => !started.has(a))) } : {}) as any) : null;
  const frozen: any = d && crew && d.future ? crew.usedBy.filter((a: any) => started.has(a)) : [];
  const costNow: any = crew ? crew.costDay : 0, hpd: any = RM.hoursPerDay(p, p.defaultCal);
  const costNew: any = d ? parsed.reduce((s: any, m: any) => { const r = m.kind === 'P' ? res.find((x: any) => x.id === ((skills.find((k: any) => k.code === m.code) || {}).resolves || [])[0]) : res.find((x: any) => x.id === m.code); return s + (Number.isFinite(m.units) ? m.units : 0) * (Number.isFinite(m.load) ? m.load : 0) / 100 * (r ? r.perHour : 0) * hpd; }, 0) : 0;
  const cur: any = p.currency || '';
  const apply: any = () => {
    const r: any = CR.setCrew(api.project(), crew.code, { name: d.name, members: parsed }, { futureOnly: d.future, started });
    if (r.error) return err(r.error);
    if (save(r.project, t('ws.f51.crew_label', { name: d.name }))) setMsg(null);
  };
  const create: any = () => {
    let k: any = 1; while (crews.some((c: any) => c.code === 'CREW' + k)) k++;
    const first: any = res[0]; if (!first) return;
    const r: any = CR.addCrew(api.project(), { code: 'CREW' + k, name: t('ws.f51.new_crew') + ' ' + k, members: [{ code: first.id, units: 1 }] });
    if (r.error) return err(r.error);
    if (save(r.project, t('ws.f51.crew_added'))) setSel('CREW' + k);
  };
  const remove: any = async () => {
    const r: any = CR.removeCrew(api.project(), crew.code);
    if (r.error === 'in-use') { if (!(await askFirst('warnUsed', true, t('ws.f51.remove_confirm', { n: r.n }), { title: t('ws.f51.remove'), confirmLabel: t('ws.f51.remove'), tone: 'danger', testid: 'f51-remove-crew' }))) return; const y = CR.removeCrew(api.project(), crew.code, { withAssignments: true }); save(y.project, t('ws.f51.crew_removed')); setSel(null); return; }
    if (r.error) return err(r.error);
    save(r.project, t('ws.f51.crew_removed')); setSel(null);
  };
  const doAssign: any = () => { const r = CR.assignCrew(api.project(), assign, crew.code); if (r.error) return err(r.error); if (save(r.project, t('ws.f51.assigned_label', { act: assign }))) setAssign(''); };
  const setM: any = (i: any, patch: any) => setD((x: any) => ({ ...x, members: x.members.map((m: any, j: any) => (j === i ? { ...m, ...patch } : m)) }));
  const skillOpts: any = skills.map((s: any) => ({ value: 'P:' + s.code, label: s.name + ' (' + t('ws.f51.kind_skill') + ')' }));
  const resOpts: any = res.map((r: any) => ({ value: 'R:' + r.id, label: r.name + ' (' + r.id + ')' }));
  return (
    <>
      <div style={{ ...S.card, width: 300, flexShrink: 0, padding: 10, display: 'flex', flexDirection: 'column', gap: 6, overflow: 'auto' }} data-testid="f51-crews">
        <div style={{ display: 'flex', alignItems: 'center' }}><span style={S.lbl}>{t('ws.f51.crews')}</span><span style={{ flex: 1 }} /><Btn onClick={create} testid="f51-crew-new">{t('ws.f51.crew_new')}</Btn></div>
        {crews.length === 0 ? <div style={S.sub} data-testid="f51-crews-none">{t('ws.f51.crews_none')}</div> : null}
        {crews.map((c: any) => (
          <button key={c.code} type="button" onClick={() => setSel(c.code)} data-testid={'f51-crew-' + c.code} style={{ textAlign: 'left', font: 'inherit', color: 'var(--text)', border: '1px solid ' + (sel === c.code ? 'var(--accent)' : 'var(--line)'), background: sel === c.code ? 'var(--accent-soft)' : 'transparent', borderRadius: 7, padding: '6px 9px', cursor: 'pointer' }}>
            <b>{c.name}</b> <span style={{ color: 'var(--muted)', fontFamily: mono, fontSize: 10.5 }}>{c.code}</span>
            <div style={{ color: 'var(--muted)', fontSize: 11.5 }}>{c.members.map((m: any) => n2(m.units) + ' ' + m.code).join(' + ')}</div>
            <div style={{ fontFamily: mono, fontSize: 11 }}>{cur}{n0(c.costDay)} / {t('ws.f51.day')} · {t('ws.f51.used', { n: c.usedBy.length })}</div>
          </button>
        ))}
      </div>
      <div style={{ flex: 1, minWidth: 0, overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
        {crew && d ? (
          <>
            <div style={{ ...S.card, padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }} data-testid="f51-crew-editor">
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <label style={S.sub}>{t('ws.f51.crew_name')} <input value={d.name} onChange={(e: any) => setD({ ...d, name: e.target.value })} data-testid="f51-crew-name" style={{ ...S.input, width: 220 }} /></label>
                <Pill>{crew.code}</Pill>{crew.imported ? <Pill tone="ok" title={t('ws.f51.imported_tip')} testid={'f51-imported-' + crew.code}>{t('ws.f51.imported')}</Pill> : null}{crew.store === 'ext' ? <Pill title={t('ws.f51.src_day_tip')}>{t('ws.f51.expands')}</Pill> : null}
              </div>
              <table style={{ borderCollapse: 'collapse', fontSize: 12 }}>
                <thead><tr><th style={{ ...S.th, textAlign: 'left' }}>{t('ws.f51.member')}</th><th style={{ ...S.th, textAlign: 'right' }}>{t('ws.f51.qty')}</th><th style={{ ...S.th, textAlign: 'right' }}>{t('ws.f51.load')}</th><th style={{ ...S.th, textAlign: 'right' }}>{t('ws.f51.rate')}</th><th style={{ ...S.th, textAlign: 'right' }}>{t('ws.f51.cost_day')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
                <tbody>
                  {d.members.map((m: any, i: any) => {
                    const r: any = m.kind === 'P' ? res.find((x: any) => x.id === ((skills.find((k: any) => k.code === m.code) || {}).resolves || [])[0]) : res.find((x: any) => x.id === m.code);
                    const u: any = parseFloat(String(m.units).replace(',', '.')), l: any = parseFloat(String(m.load).replace(',', '.'));
                    const was: any = crew.members[i], wasQ: any = was && was.kind === m.kind && was.code === m.code ? was.units : null;
                    return (
                      <tr key={i} data-testid={'f51-member-' + i} style={{ borderTop: '1px solid var(--track)' }}>
                        <td style={S.td}><Sel value={m.kind + ':' + m.code} onChange={(v: any) => setM(i, { kind: v[0], code: v.slice(2) })} width={210} testid={'f51-member-sel-' + i} options={[...resOpts, ...skillOpts]} /></td>
                        <td style={{ ...S.td, ...S.num }}><input value={m.units} onChange={(e: any) => setM(i, { units: e.target.value })} data-testid={'f51-member-qty-' + i} style={{ ...S.input, ...S.num, width: 56 }} />{wasQ != null && wasQ !== u && Number.isFinite(u) ? <div style={{ fontSize: 10, color: 'var(--muted)' }}>{t('ws.f51.was', { n: n2(wasQ) })}</div> : null}</td>
                        <td style={{ ...S.td, ...S.num }}><input value={m.load} onChange={(e: any) => setM(i, { load: e.target.value })} data-testid={'f51-member-load-' + i} style={{ ...S.input, ...S.num, width: 52 }} /> %</td>
                        <td style={{ ...S.td, ...S.num, color: 'var(--muted)' }}>{r ? n2(r.perHour * hpd) : '—'}</td>
                        <td style={{ ...S.td, ...S.num }}>{r && Number.isFinite(u) && Number.isFinite(l) ? n0(u * l / 100 * r.perHour * hpd) : '—'}</td>
                        <td><button type="button" onClick={() => setD((x: any) => ({ ...x, members: x.members.filter((_: any, j: any) => j !== i) }))} data-testid={'f51-member-del-' + i} style={{ border: 0, background: 'transparent', color: 'var(--muted)', cursor: 'pointer' }}>{'×'}</button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <Btn onClick={() => setD((x: any) => ({ ...x, members: [...x.members, { kind: 'R', code: (res.find((r: any) => !x.members.some((m: any) => m.kind === 'R' && m.code === r.id)) || res[0]).id, units: '1', load: '100' }] }))} testid="f51-member-add">{t('ws.f51.member_add')}</Btn>
                <span style={{ fontFamily: mono, fontSize: 12 }} data-testid="f51-crew-cost">{t('ws.f51.crew_cost', { cur, a: n0(costNow), b: n0(costNew) })}{changed ? <b style={{ color: costNew > costNow ? 'var(--bad-ink)' : 'var(--ok-ink)' }}> ({costNew >= costNow ? '+' : '-'}{n0(Math.abs(costNew - costNow))})</b> : null}</span>
                <span style={{ flex: 1 }} />
                <label style={{ display: 'flex', gap: 5, alignItems: 'center', fontSize: 12 }}><Check checked={d.future} onChange={(v: any) => setD({ ...d, future: v })} testid="f51-future" />{t('ws.f51.future_only')}</label>
              </div>
              <div style={S.sub} data-testid="f51-update-note">{t('ws.f51.update_note', { n: crew.usedBy.length, s: frozen.length })}</div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <Btn kind="primary" disabled={!changed && d.name === crew.name} onClick={apply} testid="f51-crew-apply">{t('ws.f51.update')}</Btn>
                <Btn disabled={!changed && d.name === crew.name} onClick={() => setD(mk(crew))} testid="f51-crew-cancel">{t('ws.f51.cancel')}</Btn>
                <span style={{ flex: 1 }} />
                <Btn onClick={remove} testid="f51-crew-remove">{t('ws.f51.remove')}</Btn>
              </div>
            </div>
            {cl && cl.rows.length ? (
              <div style={{ ...S.card, padding: 10 }} data-testid="f51-changes">
                <div style={S.lbl}>{t('ws.f51.changes')}</div>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                  <thead><tr><th style={{ ...S.th, textAlign: 'left' }}>{t('ws.f51.w_act')}</th><th style={{ ...S.th, textAlign: 'left' }}>{t('ws.f51.w_name')}</th><th style={{ ...S.th, textAlign: 'right' }}>{t('ws.f51.w_wd')}</th><th style={{ ...S.th, textAlign: 'left' }}>{t('ws.f51.demand')}</th><th style={{ ...S.th, textAlign: 'right' }}>{t('ws.f51.cost')}</th></tr></thead>
                  <tbody>{cl.rows.map((r: any) => {
                    const ids: any = [...new Set([...Object.keys(r.before), ...Object.keys(r.after)])].filter((k: any) => (r.before[k] || 0) !== (r.after[k] || 0));
                    return <tr key={r.act} data-testid={'f51-change-' + r.act} style={{ borderTop: '1px solid var(--track)' }}><td style={{ ...S.td, fontFamily: mono, fontWeight: 700 }}>{r.act}</td><td style={S.td}>{r.name}</td><td style={{ ...S.td, ...S.num }}>{r.wd}</td><td style={{ ...S.td, fontFamily: mono, fontSize: 11 }}>{ids.map((k: any) => k + ' ' + n2(r.before[k] || 0) + ' → ' + n2(r.after[k] || 0)).join(', ')}</td><td style={{ ...S.td, ...S.num }}>{r.costAfter - r.costBefore >= 0 ? '+' : '-'}{cur}{n0(Math.abs(r.costAfter - r.costBefore))}</td></tr>;
                  })}</tbody>
                </table>
                <div style={{ ...S.sub, marginTop: 6 }} data-testid="f51-changes-total">{t('ws.f51.changes_total', { n: cl.rows.length, cost: (cl.total >= 0 ? '+' : '-') + cur + n0(Math.abs(cl.total)) })}</div>
              </div>
            ) : null}
            <div style={{ ...S.card, padding: 10, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }} data-testid="f51-assign">
              <span style={S.lbl}>{t('ws.f51.assign')}</span>
              <Sel value={assign} onChange={setAssign} width={220} testid="f51-assign-act" options={[{ value: '', label: t('ws.f51.assign_pick') }, ...p.activities.filter((a: any) => a.dur > 0 && !crew.usedBy.includes(a.id)).map((a: any) => ({ value: a.id, label: a.id + ' ' + a.name }))]} />
              <Btn disabled={!assign} onClick={doAssign} testid="f51-assign-go">{t('ws.f51.assign_go')}</Btn>
            </div>
            <WhereUsed t={t} api={api} list={CR.whereUsed(p, 'crew', crew.code)} />
          </>
        ) : <div style={{ color: 'var(--muted)', padding: 12 }}>{t('ws.f51.crew_pick')}</div>}
      </div>
    </>
  );
}

function Skills({ api, p, t, skills, crews, save, err, setMsg, initial }: any) {
  const [sel, setSel] = React.useState(initial || (skills[0] && skills[0].code) || null);
  const sk: any = skills.find((s: any) => s.code === sel) || null;
  const res: any = React.useMemo(() => RM.readResources(p), [p]);
  const mk: any = (s: any) => (s ? { name: s.name, type: s.type, members: s.members.map((m: any) => ({ res: m.res, priority: String(m.priority), load: String(m.load), prod: m.prod == null ? '' : String(m.prod) })) } : null);
  const [d, setD] = React.useState(() => mk(sk));
  React.useEffect(() => { setD(mk(sk)); }, [sel, p]);
  const setM: any = (i: any, patch: any) => setD((x: any) => ({ ...x, members: x.members.map((m: any, j: any) => (j === i ? { ...m, ...patch } : m)) }));
  const members: any = d ? d.members.map((m: any) => ({ res: m.res, priority: parseFloat(m.priority), load: parseFloat(m.load), prod: m.prod === '' ? null : parseFloat(m.prod) })) : [];
  const preview: any = d && !CR.setSkill(p, { code: sk.code, name: d.name || 'x', type: d.type, members }).error ? CR.readSkills(CR.setSkill(p, { code: sk.code, name: d.name || 'x', type: d.type, members }).project).find((s: any) => s.code === sk.code) : null;
  const dirty: any = d && sk && (d.name !== sk.name || d.type !== sk.type || JSON.stringify(d.members) !== JSON.stringify(mk(sk).members));
  const apply: any = () => { const r = CR.setSkill(api.project(), { code: sk.code, name: d.name, type: d.type, members }); if (r.error) return err(r.error); save(r.project, t('ws.f51.skill_label', { name: d.name })); };
  const create: any = () => {
    let k: any = 1; while (skills.some((s: any) => s.code === 'SKILL' + k)) k++;
    const r: any = CR.setSkill(api.project(), { code: 'SKILL' + k, name: t('ws.f51.new_skill') + ' ' + k, type: 'quantity', members: [{ res: res[0].id, priority: 1, load: 100 }] });
    if (r.error) return err(r.error);
    if (save(r.project, t('ws.f51.skill_added'))) setSel('SKILL' + k);
  };
  const remove: any = () => { const r = CR.removeSkill(api.project(), sk.code); if (r.error) return err(r.error); save(r.project, t('ws.f51.skill_removed')); setSel(null); };
  const cur: any = p.currency || '';
  // the priority order by a field and the skill fixing by WBS (project rules)
  const ord: any = CR.skillOrder(p), fixed: any = CR.skillFixing(p), pc: any = planContext(api.app);
  const [lvl, setLvl] = React.useState(fixed ? String(fixed.level) : '');
  React.useEffect(() => { setLvl(fixed ? String(fixed.level) : ''); }, [p]);
  const lvlN: any = lvl.trim() !== '' && Number.isInteger(+lvl) && +lvl >= 0 ? +lvl : undefined;
  const opts: any = { level: lvlN, starts: pc.run ? new Map([...pc.run.rows].map(([c, r]: any) => [c, r.S])) : undefined };
  const fixPlan: any = pc.run && p.spiderSource ? CR.fixSkillsPlan(p, pc.assigned, opts) : null;
  const setOrd: any = (patch: any) => { const r = CR.setSkillOrder(api.project(), { ...ord, ...patch }); if (r.error) return err(r.error); save(r.project, t('ws.f51.order_label')); };
  const saveLvl: any = () => { const r = CR.setSkillFixing(api.project(), lvl.trim() === '' ? null : lvl); if (r.error) return err(r.error); save(r.project, t('ws.f51.fix_label')); };
  const doFix: any = () => { const r = CR.fixSkills(api.project(), pc.assigned, opts); if (r.error) return err(r.error); save(r.project, t('ws.f51.fix_done', { n: r.fixed })); };
  return (
    <>
      <div style={{ ...S.card, width: 300, flexShrink: 0, padding: 10, display: 'flex', flexDirection: 'column', gap: 6, overflow: 'auto' }} data-testid="f51-skills">
        <div style={{ display: 'flex', alignItems: 'center' }}><span style={S.lbl}>{t('ws.f51.skills')}</span><span style={{ flex: 1 }} /><Btn onClick={create} testid="f51-skill-new" disabled={!res.length}>{t('ws.f51.skill_new')}</Btn></div>
        {skills.length === 0 ? <div style={S.sub} data-testid="f51-skills-none">{t('ws.f51.skills_none')}</div> : null}
        {skills.map((s: any) => (
          <button key={s.code} type="button" onClick={() => setSel(s.code)} data-testid={'f51-skill-' + s.code} style={{ textAlign: 'left', font: 'inherit', color: 'var(--text)', border: '1px solid ' + (sel === s.code ? 'var(--accent)' : 'var(--line)'), background: sel === s.code ? 'var(--accent-soft)' : 'transparent', borderRadius: 7, padding: '6px 9px', cursor: 'pointer' }}>
            <b>{s.name}</b> <span style={{ color: 'var(--muted)', fontFamily: mono, fontSize: 10.5 }}>{s.code}</span>
            <div style={{ color: 'var(--muted)', fontSize: 11.5 }}>{t('ws.f51.type_' + s.type)} · {s.members.length} {t('ws.f51.members')}</div>
            <div style={{ fontFamily: mono, fontSize: 11 }}>{t('ws.f51.resolves')} {s.resolves.join(', ')}</div>
          </button>
        ))}
      </div>
      <div style={{ flex: 1, minWidth: 0, overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ ...S.card, padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }} data-testid="f51-skill-rules">
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={S.lbl}>{t('ws.f51.order_title')}</span>
            <label style={{ fontSize: 12 }}><Check checked={ord.use} onChange={(v: any) => setOrd({ use: v })} testid="f51-order-use" /> {t('ws.f51.order_use')}</label>
            <Sel value={ord.field} onChange={(v: any) => setOrd({ field: v })} width={150} testid="f51-order-field" options={[{ value: 'code', label: t('ws.f51.order_code') }, { value: 'name', label: t('ws.f51.order_name') }]} />
            <Sel value={ord.asc ? 'asc' : 'desc'} onChange={(v: any) => setOrd({ asc: v === 'asc' })} width={120} testid="f51-order-dir" options={[{ value: 'asc', label: t('ws.f51.order_asc') }, { value: 'desc', label: t('ws.f51.order_desc') }]} />
          </div>
          <div style={S.sub}>{t('ws.f51.order_note')}</div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={S.lbl}>{t('ws.f51.fix_title')}</span>
            <label style={S.sub}>{t('ws.f51.fix_level')} <input value={lvl} onChange={(e: any) => setLvl(e.target.value)} data-testid="f51-fix-level" style={{ ...S.input, ...S.num, width: 48 }} /></label>
            <Btn disabled={lvl === (fixed ? String(fixed.level) : '')} onClick={saveLvl} testid="f51-fix-save">{t('ws.f51.fix_save')}</Btn>
            <Btn kind="primary" disabled={!fixPlan || !fixPlan.rows.length} onClick={doFix} testid="f51-fix-run">{t('ws.f51.fix_run')}</Btn>
          </div>
          {fixPlan ? (fixPlan.rows.length ? (
            <>
              <div style={S.sub} data-testid="f51-fix-preview">{t('ws.f51.fix_preview', { n: fixPlan.rows.length, c: fixPlan.rows.filter((r: any) => r.changed).length })}</div>
              {fixPlan.phases.length ? (
                <table style={{ borderCollapse: 'collapse', fontSize: 12 }} data-testid="f51-fix-phases">
                  <thead><tr>{['phase', 'skill', 'res', 'acts', 'changed'].map((k: any, i: any) => <th key={k} style={{ ...S.th, textAlign: i > 2 ? 'right' : 'left' }}>{t('ws.f51.fix_th_' + k)}</th>)}</tr></thead>
                  <tbody>{fixPlan.phases.map((g: any) => <tr key={g.phase + '|' + g.pool} style={{ borderTop: '1px solid var(--track)' }}><td style={S.td}>{g.phase}</td><td style={S.td}>{g.pool}</td><td style={S.td}>{g.res}</td><td style={{ ...S.td, ...S.num }}>{g.acts.length}</td><td style={{ ...S.td, ...S.num }}>{g.changed}</td></tr>)}</tbody>
                </table>) : null}
            </>) : <div style={S.sub}>{t('ws.f51.fix_nothing')}</div>) : <div style={S.sub} data-testid="f51-fix-none">{t('ws.f51.fix_none')}</div>}
          <div style={S.sub}>{t('ws.f51.fix_assumed')}</div>
        </div>
        {sk && d ? (
          <>
            <div style={{ ...S.card, padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }} data-testid="f51-skill-editor">
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <label style={S.sub}>{t('ws.f51.skill_name')} <input value={d.name} onChange={(e: any) => setD({ ...d, name: e.target.value })} data-testid="f51-skill-name" style={{ ...S.input, width: 220 }} /></label>
                <Sel value={d.type} onChange={(v: any) => setD({ ...d, type: v })} width={160} testid="f51-skill-type" options={[{ value: 'quantity', label: t('ws.f51.type_quantity') }, { value: 'productivity', label: t('ws.f51.type_productivity') }]} />
                <Pill>{sk.code}</Pill>
              </div>
              <table style={{ borderCollapse: 'collapse', fontSize: 12 }}>
                <thead><tr><th style={{ ...S.th, textAlign: 'right' }}>{t('ws.f51.priority')}</th><th style={{ ...S.th, textAlign: 'left' }}>{t('ws.f51.member')}</th><th style={{ ...S.th, textAlign: 'right' }} title={t('ws.f51.prod_tip')}>{t('ws.f51.prod')}</th><th style={{ ...S.th, textAlign: 'right' }}>{t('ws.f51.load')}</th><th style={{ ...S.th, textAlign: 'right' }}>{t('ws.f51.cost_hour')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
                <tbody>{d.members.map((m: any, i: any) => { const r = res.find((x: any) => x.id === m.res); return (
                  <tr key={i} data-testid={'f51-smember-' + i} style={{ borderTop: '1px solid var(--track)' }}>
                    <td style={{ ...S.td, ...S.num }}><input value={m.priority} onChange={(e: any) => setM(i, { priority: e.target.value })} data-testid={'f51-smember-prio-' + i} style={{ ...S.input, ...S.num, width: 42 }} /></td>
                    <td style={S.td}><Sel value={m.res} onChange={(v: any) => setM(i, { res: v })} width={210} testid={'f51-smember-sel-' + i} options={res.map((x: any) => ({ value: x.id, label: x.name + ' (' + x.id + ', ' + t('ws.f51.cap') + ' ' + n1(x.cap) + ')' }))} /></td>
                    <td style={{ ...S.td, ...S.num }}><input value={m.prod} onChange={(e: any) => setM(i, { prod: e.target.value })} data-testid={'f51-smember-prod-' + i} style={{ ...S.input, ...S.num, width: 60 }} placeholder="—" /></td>
                    <td style={{ ...S.td, ...S.num }}><input value={m.load} onChange={(e: any) => setM(i, { load: e.target.value })} style={{ ...S.input, ...S.num, width: 52 }} /> %</td>
                    <td style={{ ...S.td, ...S.num, color: 'var(--muted)' }}>{r ? cur + n2(r.perHour) : '—'}</td>
                    <td><button type="button" onClick={() => setD((x: any) => ({ ...x, members: x.members.filter((_: any, j: any) => j !== i) }))} style={{ border: 0, background: 'transparent', color: 'var(--muted)', cursor: 'pointer' }}>{'×'}</button></td>
                  </tr>); })}</tbody>
              </table>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <Btn onClick={() => setD((x: any) => ({ ...x, members: [...x.members, { res: (res.find((r: any) => !x.members.some((m: any) => m.res === r.id)) || res[0]).id, priority: String(x.members.length + 1), load: '100', prod: '' }] }))} testid="f51-smember-add">{t('ws.f51.member_add')}</Btn>
                <span style={{ fontFamily: mono, fontSize: 12 }} data-testid="f51-resolves">{t('ws.f51.resolves_to')} {preview ? preview.resolves.join(', ' + t('ws.f51.then') + ' ') : '—'}</span>
              </div>
              <div style={S.sub} data-testid="f51-resolution-note">{t('ws.f51.resolution_note')}</div>
              {d.type === 'productivity' ? <div style={S.sub}>{t('ws.f51.byprod_note')}</div> : null}
              <div style={{ display: 'flex', gap: 6 }}>
                <Btn kind="primary" disabled={!dirty} onClick={apply} testid="f51-skill-apply">{t('ws.f51.update')}</Btn>
                <Btn disabled={!dirty} onClick={() => setD(mk(sk))}>{t('ws.f51.cancel')}</Btn>
                <span style={{ flex: 1 }} />
                <Btn onClick={remove} testid="f51-skill-remove">{t('ws.f51.remove')}</Btn>
              </div>
            </div>
            <WhereUsed t={t} api={api} list={CR.whereUsed(p, 'skill', sk.code)} />
          </>
        ) : <div style={{ color: 'var(--muted)', padding: 12 }}>{t('ws.f51.skill_pick')}</div>}
      </div>
    </>
  );
}

function Teams({ api, p, t, save, err, bump, setMsg, initial }: any) {
  const A: any = React.useMemo(() => RM.readAssignments(p), [p]);
  const withTeams: any = [...new Set(A.rows.filter((r: any) => r.team).map((r: any) => r.act))];
  const [act, setAct] = React.useState(initial || withTeams[0] || '');
  const a: any = p.activities.find((x: any) => x.id === act);
  const teams: any = act ? CR.readTeams(p, act) : [], rule: any = act ? CR.teamRule(p, act) : null, model: any = act ? CR.teamModel(p, act) : null;
  const vol: any = act ? RM.volumeOf(p, act) : null;
  const cals: any = Object.values(p.calendars || {}).map((c: any) => ({ value: c.id, label: c.name || c.id }));
  const setT: any = (id: any, patch: any) => { const r = CR.setTeam(api.project(), act, id, patch); if (r.error) return err(r.error); save(r.project, t('ws.f51.team_label', { act })); };
  const setR: any = (patch: any) => { const r = CR.setTeamRule(api.project(), act, patch); if (r.error) return err(r.error); save(r.project, t('ws.f51.team_label', { act })); };
  const apply: any = () => { if (!model || !model.ok) return; const r = RM.setActivityHours(api.project(), act, model.hours); if (r.error) return err('hours'); if (save(r.project, t('ws.f51.team_duration_label', { act }))) setMsg(r.rounded ? { tone: 'warn', text: t('ws.f51.rounded', { d: r.dur }) } : null); };
  const modelOf: any = (id: any) => (model && model.teams ? model.teams.find((x: any) => x.id === id) : null);
  const run: any = api.app && api.app.spiderRunOf ? api.app.spiderRunOf(api.app.leveled) : null, lev: any = act ? CR.levelledTeams(run, act) : null; // what the Spider leveller gave the teams (ASG-003)
  const when: any = (v: any) => (v == null ? '—' : new Date(v).toISOString().slice(0, 16).replace('T', ' '));
  return (
    <div style={{ flex: 1, minWidth: 0, overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }} data-testid="f51-teams">
      <div style={{ ...S.card, padding: 10, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <span style={S.lbl}>{t('ws.f51.activity')}</span>
        <Sel value={act} onChange={setAct} width={260} testid="f51-team-act" options={[{ value: '', label: t('ws.f51.pick_act') }, ...p.activities.filter((x: any) => x.dur > 0).map((x: any) => ({ value: x.id, label: x.id + ' ' + x.name + (withTeams.includes(x.id) ? '  ●' : '') }))]} />
        {a && vol ? <span style={{ fontFamily: mono, fontSize: 12 }} data-testid="f51-team-vol">{t('ws.f51.volume')} {n0(vol.vol)} {vol.unit} · {a.dur} {t('ws.f51.wd')}</span> : null}
        <span style={{ flex: 1 }} />
        <Btn onClick={() => api.open('F11', { view: 'team' })} testid="f51-team-open-f11">{t('ws.f51.open_assign')}</Btn>
      </div>
      {!act ? <div style={{ color: 'var(--muted)', padding: 12 }}>{t('ws.f51.team_pick')}</div> : teams.length === 0 ? <div style={S.warn} data-testid="f51-team-none">{t('ws.f51.team_none')}</div> : (
        <>
          <div style={S.card}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead><tr>{['team', 'assign', 'lag', 'share', 'prio', 'calendar', 'check'].map((k: any, i: any) => <th key={k} style={{ ...S.th, textAlign: [2, 3, 4].includes(i) ? 'right' : 'left' }}>{t('ws.f51.th_' + k)}</th>)}</tr></thead>
              <tbody>{teams.map((tm: any) => {
                const m: any = modelOf(tm.id), ov: any = m && m.overlap ? m.overlap : null;
                return (
                  <tr key={tm.id} data-testid={'f51-team-' + tm.id} style={{ borderTop: '1px solid var(--track)', opacity: m && m.used === false ? 0.5 : 1 }}>
                    <td style={{ ...S.td, fontWeight: 700 }}>{tm.id}</td>
                    <td style={S.td}>{tm.rows.map((r: any) => r.code + ' x ' + n2(r.number) + (r.prod != null ? ' @ ' + n2(r.prod) : '')).join(' + ')}</td>
                    <td style={{ ...S.td, ...S.num }}><NumCell value={tm.lagValue} onCommit={(v: any) => setT(tm.id, { lag: v == null ? 0 : v })} width={52} testid={'f51-team-lag-' + tm.id} blankOk={false} title={t('ws.f51.lag_tip')} /> <Sel value={tm.lagUnit} onChange={(v: any) => setT(tm.id, { lagUnit: v })} width={64} testid={'f51-team-lagunit-' + tm.id} options={['h', 'd', 'units', 'percent'].map((u: any) => ({ value: u, label: t('ws.f51.lagu_' + u) }))} /></td>
                    <td style={{ ...S.td, ...S.num }}>{rule.share === 'manual' ? <><NumCell value={tm.share} onCommit={(v: any) => setT(tm.id, { share: v })} width={46} testid={'f51-team-share-' + tm.id} /> %</> : <span data-testid={'f51-team-sharev-' + tm.id}>{m && m.used ? n0(m.vol) + ' · ' + n0(m.share) + ' %' : '—'}</span>}</td>
                    <td style={{ ...S.td, ...S.num }}><NumCell value={tm.prio} onCommit={(v: any) => setT(tm.id, { prio: v == null ? 1 : v })} width={40} testid={'f51-team-prio-' + tm.id} blankOk={false} /></td>
                    <td style={S.td}><Sel value={tm.calendar} onChange={(v: any) => setT(tm.id, { calendar: v })} width={110} testid={'f51-team-cal-' + tm.id} options={[{ value: '', label: t('ws.f51.cal_inherit') }, ...cals]} />{ov ? <span style={{ ...S.sub, marginLeft: 6 }}>{n0(ov.pct)} %</span> : null}</td>
                    <td style={S.td}><span data-testid={'f51-team-check-' + tm.id} style={{ color: m && m.overlap && m.overlap.days === 0 ? 'var(--bad-ink)' : m && m.used === false ? 'var(--muted)' : 'var(--ok-ink)', fontWeight: 600 }}>{m && m.overlap && m.overlap.days === 0 ? t('ws.f51.abort') : m && m.used === false ? t('ws.f51.not_used') : t('ws.f51.ok')}</span></td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
          <div style={{ ...S.card, padding: 10, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }} data-testid="f51-team-rule">
            <span style={S.lbl}>{t('ws.f51.share_rule')}</span>
            <Sel value={rule.share} onChange={(v: any) => setR({ share: v })} width={170} testid="f51-team-rule-share" options={[{ value: 'productivity', label: t('ws.f51.share_prod') }, { value: 'manual', label: t('ws.f51.share_manual') }]} />
            <label style={S.sub}>{t('ws.f51.max_teams')} <NumCell value={rule.maxTeams} onCommit={(v: any) => setR({ maxTeams: v })} width={44} testid="f51-team-max" placeholder="—" /></label>
            <span style={S.sub}>{t('ws.f51.cap_note')}</span>
          </div>
          <div style={S.card} data-testid="f51-team-levelled">
            <div style={{ ...S.lbl, padding: '8px 10px 0' }}>{t('ws.f51.lev_title')}</div>
            {lev ? (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead><tr>{['team', 'from', 'to', 'volume', 'pct'].map((k: any, i: any) => <th key={k} style={{ ...S.th, textAlign: i > 2 ? 'right' : 'left' }}>{t('ws.f51.lev_th_' + k)}</th>)}</tr></thead>
                <tbody>{lev.map((r: any) => (
                  <tr key={r.id} data-testid={'f51-lev-' + r.id} style={{ borderTop: '1px solid var(--track)' }}>
                    <td style={{ ...S.td, fontWeight: 700 }}>{r.id}</td>
                    <td style={{ ...S.td, fontFamily: mono }}>{when(r.start)}</td>
                    <td style={{ ...S.td, fontFamily: mono }}>{r.start == null ? '—' : when(r.finish)}</td>
                    <td style={{ ...S.td, ...S.num }} data-testid={'f51-lev-share-' + r.id}>{r.share == null ? '—' : n1(r.share) + (vol ? ' ' + vol.unit : '')}</td>
                    <td style={{ ...S.td, ...S.num }} data-testid={'f51-lev-pct-' + r.id}>{r.pct == null ? '—' : n1(r.pct) + ' %'}</td>
                  </tr>))}</tbody>
              </table>
            ) : <div style={{ ...S.sub, padding: 10 }} data-testid="f51-lev-none">{t('ws.f51.lev_none')}</div>}
            <div style={{ ...S.sub, padding: '4px 10px 8px' }}>{t('ws.f51.lev_note')}</div>
          </div>
          {model && !model.ok ? <div style={S.bad} data-testid="f51-team-error">{t('ws.f51.terr_' + model.error.replace(/-/g, '_'), { team: model.team || '', cal: model.calendar || '', act, total: model.total != null ? n1(model.total) : '' })}</div> : null}
          {model && model.ok ? (
            <div style={{ ...S.card, padding: 10, display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }} data-testid="f51-team-result">
              <span style={S.lbl}>{t('ws.f51.result')}</span>
              <span style={{ fontFamily: mono, fontSize: 12 }} data-testid="f51-team-hours">{t('ws.f51.result_hours', { h: n2(model.hours), d: n2(model.hours / RM.hoursPerDay(p, a.cal || p.defaultCal)) })}</span>
              <span style={{ fontFamily: mono, fontSize: 12 }} data-testid="f51-team-cost">{t('ws.f51.result_cost', { cur: p.currency || '', n: n0(model.cost) })}</span>
              <span style={{ flex: 1 }} />
              <Btn kind="primary" onClick={apply} testid="f51-team-apply">{t('ws.f51.apply_duration')}</Btn>
            </div>
          ) : null}
          <div style={S.sub}>{t('ws.f51.team_note')}</div>
        </>
      )}
    </div>
  );
}

function Tree({ api, p, t, initial }: any) {
  const A: any = React.useMemo(() => RM.readAssignments(p), [p]);
  const acts: any = [...new Set(A.rows.map((r: any) => r.act))];
  const [act, setAct] = React.useState(initial || acts.find((a: any) => A.rows.some((r: any) => r.act === a && r.kind !== 'res')) || acts[0] || '');
  const a: any = p.activities.find((x: any) => x.id === act), tree: any = act ? CR.hierarchy(p, act) : [];
  const cur: any = p.currency || '';
  const row: any = (depth: any, kind: any, label: any, extra: any, key: any) => (
    <div key={key} style={{ display: 'flex', gap: 8, alignItems: 'baseline', padding: '3px 0 3px ' + depth * 22 + 'px', fontSize: 12.5 }} data-testid={'f51-tree-' + key}>
      <span style={{ ...S.lbl, minWidth: 74 }}>{t('ws.f51.tk_' + kind)}</span><b>{label}</b><span style={{ color: 'var(--muted)', fontFamily: mono, fontSize: 11 }}>{extra}</span>
    </div>
  );
  return (
    <div style={{ flex: 1, minWidth: 0, overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }} data-testid="f51-tree">
      <div style={{ ...S.card, padding: 10, display: 'flex', gap: 10, alignItems: 'center' }}>
        <span style={S.lbl}>{t('ws.f51.activity')}</span>
        <Sel value={act} onChange={setAct} width={280} testid="f51-tree-act" options={acts.map((id: any) => { const x = p.activities.find((y: any) => y.id === id); return { value: id, label: id + ' ' + (x ? x.name : '') }; })} />
      </div>
      <div style={{ ...S.card, padding: 12 }} data-testid="f51-tree-body">
        {a ? row(0, 'act', act + ' ' + a.name, a.dur + ' ' + t('ws.f51.wd'), 'act') : null}
        {tree.map((tm: any, i: any) => (
          <React.Fragment key={i}>
            {row(1, 'team', tm.team || t('ws.f51.no_team'), t('ws.f51.start_lag', { h: n1(tm.lag) }), 'team-' + (tm.team || '_'))}
            {tm.crews.map((c: any) => (
              <React.Fragment key={c.code}>
                {row(2, 'crew', c.name, c.code, 'crew-' + c.code)}
                {c.skills.map((s: any) => (
                  <React.Fragment key={s.code}>
                    {row(3, 'skill', s.name, t('ws.f51.type_' + s.type) + ' · ' + t('ws.f51.prio_first', { res: s.priority || '—' }), 'skill-' + s.code)}
                    {s.member ? row(4, 'res', s.member.name + ' x ' + n2(s.member.units), cur + n0(s.member.costDay) + ' / ' + t('ws.f51.day'), 'res-' + s.code + '-' + s.member.res) : null}
                  </React.Fragment>
                ))}
                {c.resources.map((r: any) => row(3, 'res', r.name + ' x ' + n2(r.units), cur + n0(r.costDay) + ' / ' + t('ws.f51.day'), 'res-' + c.code + '-' + r.res))}
              </React.Fragment>
            ))}
            {tm.resources.map((r: any) => row(2, 'res', r.name + ' x ' + n2(r.units) + (r.load < 100 ? ' @ ' + n0(r.load) + ' %' : ''), cur + n0(r.costDay) + ' / ' + t('ws.f51.day'), 'direct-' + r.res))}
          </React.Fragment>
        ))}
        {tree.length === 0 ? <div style={S.sub}>{t('ws.f51.tree_none')}</div> : <div style={{ ...S.sub, marginTop: 8 }}>{t('ws.f51.tree_note')}</div>}
      </div>
    </div>
  );
}
