// F76 Alerts and recommendations (PlanLab section 16): describe a disruption in words (or receive it by e-mail), see its cost / days / start-days-change
// against the baseline, then a portfolio of recovery recommendations measured against do-nothing, ranked, tiered and named, with a cost / days chart.
// Everything computes in this window through src/alerts (pure logic on the trusted engine); Accept merges one change set as ONE undoable commit.
import React from 'react';
import { useAppRev, Chip, Btn, Sec, Tabs, Check } from './c09kit.jsx';
import { Num, Sel, Txt } from './c09kit.jsx';
import { auditUser, auditOrg } from '../../projects/auditLog.js';
import * as M from '../../alerts/metrics.js';
import * as S from '../../alerts/store.js';
import * as R from '../../alerts/recommend.js';
import * as Ru from '../../alerts/rules.js';
import * as C from '../../alerts/chart.js';
import * as I from '../../alerts/inbound.js';
import * as N from '../../alerts/notify.js';
import { KINDS } from '../../alerts/disruption.js';
import { offPageThen } from '../logic/offPage.js';
import F76Timeline from './F76Timeline.jsx';
import * as B from '../../alerts/board.js';
import { addStrings } from '../../i18n/index.js';
import boards from '../../i18n/ws/boards.json' with { type: 'json' };
import './F76Board.css';
import { keyActivate } from '../../util/keyActivate.js';

addStrings(boards);
const SEV_KIND = { high: 'bad', medium: 'warn', low: '' };

const uid = () => 'al' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const tone = (st) => (st === 'resolved' ? 'good' : st === 'needs_input' ? 'warn' : st === 'dismissed' ? 'na' : st === 'acknowledged' ? '' : 'bad');

/** the delta chip next to a number (ALR-003): red up, green down, nothing when it rounds to zero */
const DChip = ({ d, testid }) => { const c = M.chip(d, (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',')); return c ? <span className={'c4-chip ' + c.tone} data-testid={testid}>{c.text}</span> : null; };
const Rows = ({ m, d, cur, id }) => { const r = M.cardRows(m, d, cur); return ['cost', 'days', 'sdc'].map(k => <div key={k} className="c4-row" data-testid={id + '-' + k}><span>{r[k].text}</span>{r[k].chip ? <span className={'c4-chip ' + r[k].chip.tone}>{r[k].chip.text}</span> : null}</div>); };

function Chart({ model, hover, setHover, pick, sel, t }) {
  const { w, h, points } = model;
  if (!points || !points.length) return null;
  return (
    <svg viewBox={'0 0 ' + w + ' ' + h} width="100%" style={{ maxWidth: 520 }} role="img" aria-label={t('ws.alr.chart_title')} data-testid="f76-chart">
      <line x1={model.margin} y1={h - model.margin} x2={w - 8} y2={h - model.margin} stroke="var(--dim)" /><line x1={model.margin} y1={8} x2={model.margin} y2={h - model.margin} stroke="var(--dim)" />
      <text x={w / 2} y={h - 6} fontSize="10" textAnchor="middle" fill="var(--dim)">{t('ws.alr.axis_days')}</text>
      <text x={10} y={h / 2} fontSize="10" textAnchor="middle" fill="var(--dim)" transform={'rotate(-90 10 ' + h / 2 + ')'}>{t('ws.alr.axis_cost')}</text>
      <text x={model.margin} y={h - model.margin + 12} fontSize="9" fill="var(--dim)">{Math.round(model.xs[0])}</text><text x={w - 8} y={h - model.margin + 12} fontSize="9" textAnchor="end" fill="var(--dim)">{Math.round(model.xs[1])}</text>
      {points.map(p => {
        const on = hover === p.id || sel === p.id, fill = p.kind === 'baseline' ? '#2F6B4F' : p.kind === 'alert' ? '#B4451F' : p.colour;
        return <circle key={p.id} cx={p.x} cy={p.y} r={on ? 8 : 5.5} fill={fill} stroke={on ? '#111' : '#fff'} strokeWidth="1.5" tabIndex={p.kind === 'rec' ? 0 : -1} style={{ cursor: p.kind === 'rec' ? 'pointer' : 'default' }}
          data-testid={'f76-dot-' + p.id} aria-label={p.label}
          onMouseEnter={() => p.kind === 'rec' && setHover(p.id)} onMouseLeave={() => setHover(null)} onFocus={() => p.kind === 'rec' && setHover(p.id)} onBlur={() => setHover(null)}
          onClick={() => p.kind === 'rec' && pick(p.id)} onKeyDown={(e) => { if (e.key === 'Enter' && p.kind === 'rec') pick(p.id); }}><title>{p.label}</title></circle>;
      })}
    </svg>
  );
}

export default function F76Window({ api, props }) {
  const t = api.t, app = api.app, E = api.engine();
  useAppRev(api);
  const project = app.project, ro = api.role() === 'viewer', cur = project.currency || '$';
  const st = api.ext('F76') || S.emptyState(), alerts = st.alerts;
  const [tab, setTab] = React.useState(props && ['alerts', 'rules', 'inbox'].includes(props.tab) ? props.tab : 'alerts');
  const [selId, setSelId] = React.useState(props && props.alert ? props.alert : (alerts[0] && alerts[0].id) || null);
  const [text, setText] = React.useState(''), [msg, setMsg] = React.useState(''), [busy, setBusy] = React.useState(null);
  const [runs, setRuns] = React.useState({}), [hover, setHover] = React.useState(null), [recSel, setRecSel] = React.useState(null);
  const [answer, setAnswer] = React.useState(''), [title, setTitle] = React.useState(''), [review, setReview] = React.useState(null), [menu, setMenu] = React.useState(null);
  const [mail, setMail] = React.useState({ from: '', subject: '', text: '' }), [showDone, setShowDone] = React.useState(false), [cons, setCons] = React.useState({ act: '', type: 'finish_by', day: 0 });
  const [pane, setPane] = React.useState('recs');
  const stRef = React.useRef(st); stRef.current = st;
  const day0 = (app.state && app.state.startDate) || '2024-07-15';

  const save = (next, label) => api.setExt('F76', next, label || t('ws.alr.edit'));
  const putAlert = (a, label) => save(S.upsert(stRef.current, a), label);
  const alert = alerts.find(a => a.id === selId) || null;
  const live = alert ? S.withStale(project, alert) : null;
  const recs = alert ? (runs[alert.id] || alert.recs || []) : [];
  const who = () => auditUser();
  const dups = React.useMemo(() => S.findDuplicates(alerts), [alerts]);
  const rec = recs.find(r => r.id === recSel) || null;
  const shown = alerts.filter(a => showDone || S.OPEN.includes(a.status));

  const runFor = async (a, o = {}) => {
    if (busy) return;
    setBusy(a.id); setMsg('');
    try {
      const keep = o.keep || [];
      const out = await R.runRecommendations(E, project, a, { ...o, keep, onUpdate: (rs) => setRuns(r => ({ ...r, [a.id]: rs })) });
      const merged = o.only ? [...keep.filter(k => !out.some(x => x.id === k.id)), ...out] : out;
      const ready = R.finalise(merged, R.DEFAULT_TIER, M.costModelOn(project));
      setRuns(r => ({ ...r, [a.id]: ready }));
      putAlert({ ...S.withStale(project, a), stale: undefined, recs: ready.map(({ stale, ...x }) => x) }, t('ws.alr.computed'));
    } catch (e) { setMsg(String((e && e.message) || e)); } finally { setBusy(null); }
  };
  // NFR-003: every scoring of an alert (two levellings) is S[name](E, project, ...args) through here. Under 2,000 activities then() gets it at once,
  // as before; from there on it is made in a worker (logic/offPage.js) and then() runs when it answers, unless the schedule changed meanwhile.
  const scored = (name, args, then) => {
    const fp = M.fingerprint(project);
    // A dropped answer (the schedule changed while the worker scored) is said, not swallowed.
    let dropped = false;
    const later = offPageThen(project.activities.length, 'alert', [name, project, ...args], () => S[name](E, project, ...args), () => M.fingerprint(app.project) === fp, (r) => { then(r); }, () => { dropped = true; });
    if (!later) return;
    const wait = t('ws.alr.scoring', { n: project.activities.length }); setBusy('score'); setMsg(wait);
    later.then(() => setMsg(m => (dropped ? t('ws.alr.score_dropped') : m === wait ? '' : m)), (e) => setMsg(String((e && e.message) || e))).then(() => setBusy(null));
  };
  const autoRun = (a) => { if (a.status === 'open') setTimeout(() => runFor(a), 0); };
  const create = (txt, source, from, ttl, then) => scored('createAlert', [{ id: uid(), text: txt, source, from, by: who(), now: Date.now(), startDate: day0, title: ttl }], (a) => {
    save(S.upsert(stRef.current, a), t('ws.alr.created'));
    setSelId(a.id); setRecSel(null);
    then(a);
  });
  const compose = () => {
    if (!text.trim()) return;
    create(text, 'app', '', undefined, autoRun);
    setText('');
  };
  const onAnswer = () => {
    if (!alert || !answer.trim()) return;
    scored('answerAlert', [alert, answer, { by: who(), now: Date.now(), startDate: day0 }], (a) => { putAlert(a, t('ws.alr.answered')); autoRun(a); });
    setAnswer('');
  };
  const merge = (dup, first) => putAlert(S.setStatus(dup, 'dismiss', { by: who(), now: Date.now(), note: t('ws.alr.merged_note', { t: first.title }) }), t('ws.alr.status_dismissed'));
  const keepBoth = (a, b) => save([a, b].reduce((x, y) => S.upsert(x, { ...y, dupKept: true }), stRef.current), t('ws.alr.edit'));
  const act = (action) => putAlert(S.setStatus(alert, action, { by: who(), now: Date.now() }), t('ws.alr.status_' + action));
  const patchSpec = (patch) => scored('changeSpec', [alert, patch, { by: who(), now: Date.now() }], (r) => {
    if (!r.ok) return setMsg(r.error);
    setMsg(''); putAlert(r.alert, t('ws.alr.spec_edited')); setRuns(x => { const y = { ...x }; delete y[alert.id]; return y; });
  });
  const recompute = () => scored('scoreAlert', [{ ...alert, recs: [] }], (fresh) => {
    putAlert(fresh); setRuns(x => { const y = { ...x }; delete y[alert.id]; return y; });
    setTimeout(() => runFor(fresh), 0);
  });
  const retry = (r) => runFor(alert, { only: [r.candId], keep: recs.filter(x => x.id !== r.id), extra: r.candId.startsWith('title-') ? [r.strategy] : [] });
  const addTitle = () => {
    const r = R.strategyFromTitle(title, recs.length);
    if (!r.ok) return setMsg(r.question);
    setTitle(''); runFor(alert, { only: [r.cand.id], keep: recs, extra: [r.cand] });
  };
  const rename = (r, name) => putAlert({ ...alert, recs: recs.map(x => (x.id === r.id ? { ...x, name, nameEdited: true } : x)) }, t('ws.alr.renamed'));

  const asScenario = (r, name) => {
    const sc = R.scenarioOf(project, alert, r), id = 'sc' + Date.now() + Math.random().toString(36).slice(2, 6);
    app.scenarios = [...(app.scenarios || []), { id, name: name || r.name, project: app.cloneProject(sc.project), order: sc.order, orderRule: 'LST', changeBaseline: null, createdAt: Date.now(), base: null, parent: app.activeScenarioId || null, creator: 'alerts' }];
    app.saveScenarios(); app.setState(s => ({ scenRev: (s.scenRev || 0) + 1 }));
    return id;
  };
  const open = (r) => { const id = asScenario(r, t('ws.alr.scn_name', { n: r.name })); app.snapUndo(t('ws.alr.open'), 'alert'); app.restoreScenario(id); api.goTab('gantt'); setMenu(null); };
  const openTab = (r) => { const id = asScenario(r, t('ws.alr.scn_name', { n: r.name })); setMenu(null); window.open(app.viewShareUrl({ ...app.currentView(), tab: 'gantt', scenario: id }), '_blank', 'noopener'); };
  const copy = (r) => { asScenario(r); setMenu(null); api.toast(t('ws.alr.copied')); };
  const compare = (r) => { asScenario(r); setMenu(null); api.open('F80'); };
  const acceptStart = (r) => { const p = R.planAccept(project, alert, r); if (!p.ok) return setMsg(p.error === 'stale' ? t('ws.alr.blocked') : t('ws.alr.not_ready')); setReview({ rec: r, plan: p }); setMenu(null); };
  const acceptDo = () => {
    const { rec: r, plan } = review;
    const done = S.setStatus({ ...alert, recs: recs.map(x => (x.id === r.id ? { ...x, status: 'accepted' } : x)) }, 'resolve', { by: who(), now: Date.now(), recId: r.id, note: r.name });
    const edited = { ...plan.project, ext: { ...(plan.project.ext || {}), F76: S.upsert(stRef.current, done) } };
    const res = api.commit(edited, t('ws.alr.accept_label', { n: r.name }));
    if (!res.ok) return setMsg(res.error);
    app.order = plan.order.slice();
    setReview(null); setRuns({}); setMsg(t('ws.alr.accepted', { n: r.name }));
  };

  // ---- rules
  const snap = st.snapshot, settings = Ru.normalizeSettings(st.settings), findings = React.useMemo(() => Ru.routedTo(Ru.evaluateRules(E, project, snap, st.settings), api.role()), [project, snap, st.settings]); // eslint-disable-line react-hooks/exhaustive-deps
  const saveSettings = (patch) => save({ ...st, settings: Ru.normalizeSettings({ ...settings, ...patch }) }, t('ws.alr.settings'));
  const raise = (f) => { const a = S.raiseRuleAlert(stRef.current, f, { id: uid(), now: Date.now(), by: who() }); if (!a) return setMsg(t('ws.alr.already')); save(S.upsert(stRef.current, a), t('ws.alr.created')); setSelId(a.id); setTab('alerts'); };

  // ---- inbox
  const [inbox, setInbox] = React.useState(null);
  const org = auditOrg();
  const check = async () => {
    try { const r = await fetch('/api/orgs/' + org + '/alerts/inbox', { credentials: 'include' }); if (!r.ok) throw new Error('HTTP ' + r.status); setInbox(await r.json()); setMsg(''); } catch (e) { setMsg(String(e.message || e)); }
  };
  const fromMail = (m, taken) => create(I.alertTextOf(m), 'email', m.from, m.subject || undefined, async (a) => {
    if (taken) { try { await fetch('/api/orgs/' + org + '/alerts/inbox/take', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ids: [taken] }) }); setInbox(i => ({ ...i, mails: i.mails.filter(x => x.id !== taken) })); } catch { /* the mail stays in the inbox: a retry will not duplicate the alert until it is taken */ } }
    setTab('alerts'); autoRun(a);
  });

  // ---- channels (FEAT-11): Slack / Teams / Discord webhook URLs of this user and browser; never saved with the project
  const [hooks, setHooks] = React.useState(() => N.webhookConfig()), [sent, setSent] = React.useState(null);
  const saveHooks = () => { const r = N.saveWebhookConfig(hooks); setMsg(r.ok ? t('ws.alr.hooks_saved') : t('ws.alr.hooks_bad', { c: r.channel, e: r.error })); if (r.ok) setHooks(r.cfg); };
  const post = async (url, body) => { const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); if (!r.ok && r.status !== 429 && r.status < 500) throw new Error('HTTP ' + r.status); return r; };
  const sendAlert = async (a) => { setSent(null); const res = await N.deliver(a, N.webhookConfig(), { post, project: project.name || '' }); setSent({ id: a.id, res: res.filter(x => N.WEBHOOK_CHANNELS.includes(x.channel)) }); };

  const causes = B.causes(alerts), medianDays = B.medianDecisionDays(alerts), stratRows = B.strategyRows(recs), scopes = B.suggestScopes(project), acks = B.ackRows(alerts, Date.now());
  const costOn = M.costModelOn(project);
  const model = alert && alert.baseline ? C.chartModel({ baseline: alert.baseline, doNothing: alert.doNothing, recs }) : null;
  const badge = S.openCount(st);
  const tabs = [{ v: 'alerts', label: t('ws.alr.tab_alerts') + ' ' + badge }, { v: 'rules', label: t('ws.alr.tab_rules') }, { v: 'inbox', label: t('ws.alr.tab_inbox') }];
  const sortedRecs = [...recs].sort((a, b) => (a.status === 'ready' || a.status === 'accepted' ? 0 : 1) - (b.status === 'ready' || b.status === 'accepted' ? 0 : 1) || (a.tier && b.tier ? R.cardOrder(a, b) : 0));

  return (
    <div className="c4" data-testid="f76" data-help="F76">
      <div className="c4-head">
        <span className="c4-title">{t('ws.alr.title')}</span>
        <Chip kind={badge ? 'bad' : 'good'} testid="f76-badge">{t('ws.alr.open_n', { n: badge })}</Chip>
        <span className="c4-sub">{t('ws.alr.sub')}</span><span className="c4-grow" />
      </div>
      {msg ? <div className="c4-note" style={{ padding: '6px 14px 0' }} data-testid="f76-msg" role="status">{msg}</div> : null}
      <Tabs tabs={tabs} value={tab} onChange={setTab} />
      <div className="c4-body">
        {tab === 'alerts' ? (
          <div className="f76-board" data-testid="f76-board"><div className="f76-grid">
            <div className="f76-col" data-testid="f76-col-alerts">
              <Sec title={t('ws.alr.list_title', { n: shown.length })} right={<Check checked={showDone} onChange={setShowDone} label={t('ws.alr.show_done')} testid="f76-show-done" />} testid="f76-list">
                {!shown.length ? <div className="c4-muted" data-testid="f76-empty">{t('ws.alr.empty')}</div> : null}
                <div style={{ display: 'grid', gap: 6 }}>
                  {shown.map(a => {
                    const dup = !a.dupKept && dups.find(d => d.a === a.id || d.b === a.id), other = dup && alerts.find(x => x.id === (dup.a === a.id ? dup.b : dup.a));
                    const later = other && (a.createdAt > other.createdAt || (a.createdAt === other.createdAt && dup.b === a.id)), sev = B.severity(a);
                    return (
                      <div key={a.id}>
                        <div className="f76-card" onClick={() => { setSelId(a.id); setRecSel(null); }} data-testid={'f76-alert-' + a.id} role="button" tabIndex={0}
                          onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelId(a.id); setRecSel(null); } }} aria-pressed={a.id === selId}>
                          <div className="c4-row"><Chip kind={tone(a.status)}>{t('ws.alr.status_' + a.status)}</Chip>{sev ? <Chip kind={SEV_KIND[sev]} testid={'f76-card-' + a.id + '-sev'}>{t('ws.alr.sev_' + sev)}</Chip> : null}
                            {other ? <Chip kind="warn" title={t('ws.alr.dup_flag', { t: other.title })} testid={'f76-dup-' + a.id}>{t('ws.alr.dup')}</Chip> : null}</div>
                          <b>{a.title}</b><span className="c4-muted">{S.sourceLabel(a)}</span>
                          {a.status === 'needs_input' ? <span>{a.question}</span> : null}
                          {busy === a.id ? <span className="c4-muted">{t('ws.alr.computing_card')}</span> : null}
                          {a.doNothing ? <Rows m={a.doNothing} d={a.vsBaseline} cur={cur} id={'f76-card-' + a.id} /> : null}
                          {a.spec && a.spec.targets.length ? <span className="c4-muted" data-testid={'f76-card-' + a.id + '-hits'}>{t('ws.alr.hits', { n: a.spec.targets.length })} · {t('ws.alr.rec_count', { n: (runs[a.id] || a.recs || []).length })}</span> : null}
                        </div>
                        {other ? <div className="c4-row" style={{ marginTop: 3 }}>
                          {later ? <Btn onClick={() => merge(a, other)} disabled={ro} data-testid={'f76-merge-' + a.id}>{t('ws.alr.merge')}</Btn> : null}
                          <Btn onClick={() => keepBoth(a, other)} disabled={ro} data-testid={'f76-keep-' + a.id}>{t('ws.alr.keep')}</Btn>
                        </div> : null}
                      </div>
                    );
                  })}
                </div>
              </Sec>
              <Sec title={t('ws.alr.new_title')} testid="f76-new">
                <div className="c4-row">
                  <input type="text" value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') compose(); }} placeholder={t('ws.alr.composer_ph')} aria-label={t('ws.alr.composer_ph')} disabled={ro} style={{ flex: 1, minWidth: 240, padding: '4px 8px' }} data-testid="f76-text" {...api.tip(t('ws.alr.composer_tip'))} />
                  <Btn kind="primary" onClick={compose} disabled={ro || !text.trim() || !!busy} data-testid="f76-create" {...api.tip(t('ws.alr.create_tip'))}>{t('ws.alr.create')}</Btn>
                </div>
                <div className="c4-muted">{t('ws.alr.composer_help')}</div>
              </Sec>
              {S.recurring(alerts).length || causes.length ? (
                <Sec title={t('ws.alr.causes_title')} testid="f76-recurring">
                  {S.recurring(alerts).slice(0, 8).map(r => <div key={r.key} className="c4-row"><b>{r.key.replace(/^(activity|resource):/, '')}</b><Chip kind="warn">{t('ws.alr.times', { n: r.count })}</Chip></div>)}
                  <div data-testid="f76-causes">{causes.map(c => <div key={c.kind} className="c4-row"><span>{t('ws.alr.kind_' + c.kind)}</span><span className="c4-grow" /><b>{c.n}</b></div>)}</div>
                  {medianDays != null ? <div className="c4-muted" data-testid="f76-median">{t('ws.alr.median', { n: medianDays })}</div> : null}
                  <Btn onClick={() => api.goTab('risk')} data-testid="f76-to-risk" {...api.tip(t('ws.alr.risk_link_tip'))}>{t('ws.alr.risk_link')}</Btn>
                </Sec>
              ) : null}
            </div>
            <div className="f76-main">
              <div className="f76-seg" role="group" aria-label={t('ws.alr.pane_recs')}>
                {['recs', 'tl'].map(k => <Btn key={k} kind={pane === k ? 'primary' : undefined} aria-pressed={pane === k} onClick={() => setPane(k)} data-testid={'f76-pane-btn-' + k}>{t('ws.alr.pane_' + k)}</Btn>)}
              </div>
              <div className="f76-panes" data-pane={pane}>
                <div className="f76-col" data-testid="f76-pane-recs">
                  {!alert ? <div className="c4-muted" data-testid="f76-pick">{t('ws.alr.pick')}</div> : null}
                  {alert ? (<>
                    <Sec title={alert.title} right={<span>{alert.stale || (live && live.stale) ? <Chip kind="warn" testid="f76-stale">{t('ws.alr.stale')}</Chip> : null}</span>} testid="f76-detail">
                      <div className="c4-muted" data-testid="f76-source">{S.sourceLabel(alert)} · {new Date(alert.createdAt).toISOString().slice(0, 16).replace('T', ' ')}</div>
                      {alert.text && alert.source !== 'rule' ? <div className="c4-mono" style={{ margin: '4px 0' }}>{alert.text}</div> : null}
                      {alert.source === 'rule' ? <div>{alert.text}</div> : null}
                      {alert.status === 'needs_input' ? (
                        <div className="c4-sec warn" data-testid="f76-question">
                          <b>{t('ws.alr.agent_asks')}</b> {alert.question} <span className="c4-muted">{t('ws.alr.no_guess')}</span>
                          <div className="c4-row" style={{ marginTop: 6 }}>{scopes.map((w, i) => <Btn key={w} onClick={() => setAnswer('#' + w)} disabled={ro} data-testid={'f76-scope-' + i}>{w}</Btn>)}</div>
                          <div className="c4-row" style={{ marginTop: 6 }}>
                            <input type="text" value={answer} onChange={e => setAnswer(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') onAnswer(); }} placeholder={t('ws.alr.answer_ph')} aria-label={t('ws.alr.answer_ph')} style={{ flex: 1, padding: '4px 8px' }} data-testid="f76-answer" />
                            <Btn onClick={onAnswer} disabled={ro || !answer.trim()} data-testid="f76-answer-btn" {...api.tip(t('ws.alr.answer_tip'))}>{t('ws.alr.answer')}</Btn>
                          </div>
                        </div>
                      ) : null}
                      {alert.spec ? (
                        <div data-testid="f76-spec">
                          <div className="c4-row"><b>{t('ws.alr.spec_title')}</b><span data-testid="f76-spec-line">{alert.line}</span>{alert.spec.source === 'user' ? <Chip>{t('ws.alr.spec_user')}</Chip> : null}</div>
                          {!ro ? (
                            <table className="f76-spec" data-testid="f76-spec-table">
                              <thead><tr><th>{t('ws.alr.spec_type')}</th><th>{t('ws.alr.spec_applies')}</th><th>{t('ws.alr.spec_value')}</th></tr></thead>
                              <tbody><tr>
                                <td><Sel value={alert.spec.kind} options={KINDS.map(k => ({ v: k, label: t('ws.alr.kind_' + k) }))} onChange={v => patchSpec({ kind: v })} testid="f76-spec-kind" /></td>
                                <td><Txt value={alert.spec.targets.join(', ')} width={160} onChange={v => patchSpec({ targets: v.split(/[\s,]+/).filter(Boolean) })} testid="f76-spec-targets" /></td>
                                <td><Num value={alert.spec.value} onChange={v => patchSpec({ value: v })} testid="f76-spec-value" step="any" /></td>
                              </tr></tbody>
                            </table>
                          ) : null}
                          {alert.source === 'email' ? <div className="c4-muted">{t('ws.alr.mail_note')}</div> : null}
                        </div>
                      ) : null}
                      {alert.baseline ? (
                        <div className="c4-grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 10, marginTop: 8 }}>
                          <div className="c4-kpi" data-testid="f76-baseline"><span>{t('ws.alr.baseline')}</span><Rows m={alert.baseline} cur={cur} id="f76-bl" /></div>
                          <div className="c4-kpi" data-testid="f76-donothing"><span>{t('ws.alr.do_nothing')} · {t('ws.alr.vs_baseline')}</span><Rows m={alert.doNothing} d={alert.vsBaseline} cur={cur} id="f76-dn" /></div>
                        </div>
                      ) : null}
                      {!costOn && alert.baseline ? <div className="c4-muted">{t('ws.alr.no_cost')}</div> : null}
                      <div className="c4-row" style={{ marginTop: 8 }}>
                        {['acknowledge', 'dismiss', 'resolve', 'reopen'].filter(x => (x === 'reopen' ? !S.OPEN.includes(alert.status) : S.OPEN.includes(alert.status))).map(x => (
                          <Btn key={x} onClick={() => act(x)} disabled={ro} data-testid={'f76-' + x} {...api.tip(t('ws.alr.' + x + '_tip'))}>{t('ws.alr.' + x)}</Btn>
                        ))}
                        <Btn onClick={() => sendAlert(alert)} disabled={!Object.keys(N.webhookConfig()).length} data-testid="f76-send" {...api.tip(t('ws.alr.send_tip'))}>{t('ws.alr.send')}</Btn>
                        {sent && sent.id === alert.id ? <span data-testid="f76-sent">{sent.res.map(x => <Chip key={x.channel} kind={x.sent ? 'good' : x.reason === 'not set' ? 'na' : 'bad'} title={x.reason || ''}>{x.channel}</Chip>)}</span> : null}
                        {alert.acknowledgedBy ? <span className="c4-muted" data-testid="f76-ack">{t('ws.alr.ack_by', { n: alert.acknowledgedBy })}</span> : null}
                      </div>
                      <details style={{ marginTop: 6 }}><summary>{t('ws.alr.history', { n: (alert.history || []).length })}</summary>
                        <ul data-testid="f76-history" style={{ margin: '4px 0 0 16px' }}>{(alert.history || []).map((h, i) => <li key={i}>{new Date(h.at).toISOString().slice(0, 16).replace('T', ' ')} · {h.by} · {h.action}{h.note ? ' · ' + h.note : ''}</li>)}</ul>
                      </details>
                    </Sec>

                    {alert.spec ? (
                      <Sec title={t('ws.alr.recs_title', { n: recs.length })} testid="f76-recs"
                        right={<Btn onClick={recompute} disabled={ro || !!busy} data-testid="f76-recompute" {...api.tip(t('ws.alr.recompute_tip'))}>{t('ws.alr.recompute')}</Btn>}>
                        {(alert.stale || (live && live.stale)) && recs.length ? <div className="c4-note" data-testid="f76-stale-note">{t('ws.alr.stale_note')}</div> : null}
                        {!recs.length ? <Btn kind="primary" onClick={() => runFor(alert)} disabled={ro || !!busy} data-testid="f76-run">{t('ws.alr.run')}</Btn> : null}
                        {model ? <Chart model={model} hover={hover} setHover={setHover} sel={recSel} pick={setRecSel} t={t} /> : null}
                        <div className="c4-muted">{t('ws.alr.chart_legend')}</div>
                        {sortedRecs.map(r => {
                          const on = hover === r.id || recSel === r.id, ready = r.status === 'ready' || r.status === 'accepted' || r.status === 'opened';
                          return (
                            <div key={r.id} className="c4-sec" data-testid={'f76-rec-' + r.candId} onMouseEnter={() => setHover(r.id)} onMouseLeave={() => setHover(null)} onClick={() => setRecSel(r.id)}
                              style={{ borderLeft: '6px solid ' + r.colour, outline: on ? '2px solid ' + r.colour : 'none', margin: '6px 0' }} tabIndex={0} onKeyDown={keyActivate(() => setRecSel(r.id))}>
                              <div className="c4-row">
                                <span style={{ width: 10, height: 10, borderRadius: 5, background: r.colour, display: 'inline-block' }} aria-hidden="true" />
                                {ready ? <input key={r.name} aria-label={t('ws.alr.rename')} onBlur={e => e.target.value !== r.name && !ro && rename(r, e.target.value)} defaultValue={r.name} data-testid={'f76-rec-name-' + r.candId} style={{ fontWeight: 700, border: 'none', background: 'transparent', minWidth: 200 }} {...api.tip(t('ws.alr.rename_tip'))} /> : <b>{r.title}</b>}
                                {r.stale ? <Chip kind="warn">{t('ws.alr.stale')}</Chip> : null}
                                {r.status === 'accepted' ? <Chip kind="good">{t('ws.alr.accepted_chip')}</Chip> : null}
                                <span className="c4-grow" />
                                {ready ? (
                                  <span style={{ position: 'relative' }}>
                                    <Btn onClick={(e) => { e.stopPropagation(); open(r); }} data-testid={'f76-open-' + r.candId} {...api.tip(t('ws.alr.open_tip'))}>{t('ws.alr.open')}</Btn>
                                    <Btn onClick={(e) => { e.stopPropagation(); setMenu(menu === r.id ? null : r.id); }} aria-haspopup="menu" aria-expanded={menu === r.id} data-testid={'f76-menu-' + r.candId} aria-label={t('ws.alr.open_more')}>▾</Btn>
                                    {menu === r.id ? (
                                      <div role="menu" style={{ position: 'absolute', right: 0, top: '100%', zIndex: 5, background: '#fff', border: '1px solid var(--line-2)', borderRadius: 6, padding: 4, minWidth: 190 }} data-testid={'f76-menu-list-' + r.candId}>
                                        <Btn onClick={() => open(r)} role="menuitem">{t('ws.alr.open')}</Btn>
                                        <Btn onClick={() => openTab(r)} role="menuitem" data-testid={'f76-newtab-' + r.candId} {...api.tip(t('ws.alr.new_tab_tip'))}>{t('ws.alr.open_new_tab')}</Btn>
                                        <Btn onClick={() => compare(r)} role="menuitem" data-testid={'f76-compare-' + r.candId}>{t('ws.alr.compare')}</Btn>
                                        <Btn onClick={() => acceptStart(r)} disabled={ro || r.status === 'accepted'} role="menuitem" data-testid={'f76-accept-' + r.candId}>{t('ws.alr.accept')}</Btn>
                                        <Btn onClick={() => copy(r)} role="menuitem" data-testid={'f76-copy-' + r.candId}>{t('ws.alr.copy_scn')}</Btn>
                                      </div>
                                    ) : null}
                                  </span>
                                ) : null}
                              </div>
                              {r.status === 'computing' ? <div className="c4-muted" data-testid={'f76-computing-' + r.candId}>{t('ws.alr.computing')}</div> : null}
                              {r.status === 'failed' ? <div className="c4-row" data-testid={'f76-failed-' + r.candId}><Chip kind="bad">{t('ws.alr.failed', { e: r.error })}</Chip><Btn onClick={() => retry(r)} disabled={!!busy} data-testid={'f76-retry-' + r.candId}>{t('ws.alr.retry')}</Btn></div> : null}
                              {ready ? (<>
                                <div className="c4-muted" data-testid={'f76-line-' + r.candId}>{r.line}</div>
                                <Rows m={r.metrics} d={R.vsDoNothing(r, alert.doNothing)} cur={cur} id={'f76-r-' + r.candId} />
                                {r.duplicateOf ? <div className="c4-muted">{t('ws.alr.same_as', { n: (recs.find(x => x.id === r.duplicateOf) || {}).name })}</div> : null}
                                {r.edits && r.edits.length ? <div className="c4-muted">{t('ws.alr.crash_n', { n: r.edits.length })}</div> : null}
                              </>) : null}
                            </div>
                          );
                        })}
                        {stratRows.length ? (
                          <details data-testid="f76-strategies"><summary>{t('ws.alr.strategies', { n: stratRows.length })}</summary>
                            <table className="f76-spec"><thead><tr>{['st_cand', 'st_cost', 'st_days', 'st_change', 'st_tier'].map(k => <th key={k}>{t('ws.alr.' + k)}</th>)}</tr></thead>
                              <tbody>{stratRows.map(r => <tr key={r.id}><td>{r.name}</td><td>{r.cost}</td><td>{r.days}</td><td>{r.change}</td><td>{r.tier}</td></tr>)}</tbody></table>
                            <div className="c4-muted">{t('ws.alr.st_rule')}</div>
                          </details>
                        ) : null}
                        <div className="c4-row" style={{ marginTop: 6 }}>
                          <input type="text" value={title} onChange={e => setTitle(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') addTitle(); }} placeholder={t('ws.alr.add_ph')} aria-label={t('ws.alr.add_ph')} disabled={ro || !!busy} style={{ flex: 1, minWidth: 200, padding: '4px 8px' }} data-testid="f76-add-title" {...api.tip(t('ws.alr.add_tip'))} />
                          <Btn onClick={addTitle} disabled={ro || !!busy || !title.trim()} data-testid="f76-add">{t('ws.alr.add')}</Btn>
                        </div>
                      </Sec>
                    ) : null}
                  </>) : null}
                </div>
                <div className="f76-col" data-testid="f76-pane-tl">
                  {alert && alert.baseline ? (<>
                    <F76Timeline key={alert.id} api={api} project={project} alert={alert} rec={rec} recs={recs} day0={day0} />
                    <div className="c4-row"><Btn onClick={() => api.goTab('gantt')} data-testid="f76-to-gantt" {...api.tip(t('ws.alr.to_gantt_tip'))}>{t('ws.alr.to_gantt')}</Btn></div>
                  </>) : null}
                </div>
              </div>
            </div>
          </div></div>
        ) : null}

        {tab === 'rules' ? (
          <Sec title={t('ws.alr.rules_title')} testid="f76-rules">
            <div className="c4-row">
              <Btn onClick={() => save({ ...st, snapshot: Ru.snapshotOf(E, project) }, t('ws.alr.snapshot'))} disabled={ro} data-testid="f76-snapshot" {...api.tip(t('ws.alr.snapshot_tip'))}>{t('ws.alr.snapshot')}</Btn>
              <span className="c4-muted">{snap ? t('ws.alr.snapshot_have', { n: snap.critical.length }) : t('ws.alr.snapshot_none')}</span>
            </div>
            <div className="c4-row"><label>{t('ws.alr.threshold')} <Num value={settings.milestoneSlipDays} onChange={v => saveSettings({ milestoneSlipDays: v })} min={0} disabled={ro} testid="f76-threshold" /></label></div>
            {Ru.RULES.map(r => (
              <div key={r} className="c4-row">
                <Check checked={settings.rules[r]} onChange={v => saveSettings({ rules: { ...settings.rules, [r]: v } })} off={ro} label={t('ws.alr.rule_' + r)} testid={'f76-rule-' + r} />
                <label>{t('ws.alr.route')} <Txt value={settings.routing[r].join(', ')} width={170} onChange={v => saveSettings({ routing: { ...settings.routing, [r]: v.split(/[\s,]+/).filter(Boolean) } })} testid={'f76-route-' + r} /></label>
              </div>
            ))}
            <div className="c4-sec" data-testid="f76-acks">
              <b>{t('ws.alr.ack_title')}</b>
              {!acks.length ? <div className="c4-muted">{t('ws.alr.ack_none')}</div> : null}
              {acks.map(k => <div key={k.id} className="c4-row"><span>{k.title}</span><span className="c4-grow" /><span className="c4-muted">{k.by ? t('ws.alr.ack_read', { n: k.by }) : t('ws.alr.ack_wait', { n: k.waiting })}</span></div>)}
            </div>
            <div className="c4-sec" data-testid="f76-hooks">
              <b>{t('ws.alr.hooks_title')}</b> <span className="c4-muted">{t('ws.alr.hooks_note')}</span>
              {N.WEBHOOK_CHANNELS.map(c => <div key={c} className="c4-row"><label style={{ minWidth: 70 }}>{t('ws.alr.ch_' + c)}</label><input type="url" value={hooks[c] || ''} onChange={e => setHooks({ ...hooks, [c]: e.target.value })} placeholder="https://" aria-label={t('ws.alr.ch_' + c)} style={{ flex: 1, padding: '4px 8px' }} data-testid={'f76-hook-' + c} autoComplete="off" /></div>)}
              <div className="c4-row"><Btn onClick={saveHooks} data-testid="f76-hooks-save">{t('ws.alr.hooks_save')}</Btn></div>
            </div>
            {/* custom constraints (ALR-015). ponytail: one option per activity and a day number of the plan's grid; a search box and a date when a planner asks */}
            <div className="c4-row" data-testid="f76-cons">
              <Sel value={cons.act} options={[{ v: '', label: t('ws.alr.cons_act') }, ...project.activities.map(a => ({ v: a.id, label: a.id + ' · ' + a.name }))]} onChange={v => setCons({ ...cons, act: v })} testid="f76-cons-act" disabled={ro} />
              <Sel value={cons.type} options={Ru.CONSTRAINT_TYPES.map(k => ({ v: k, label: t('ws.alr.cons_' + k) }))} onChange={v => setCons({ ...cons, type: v })} testid="f76-cons-type" disabled={ro} />
              <label>{t('ws.alr.cons_day')} <Num value={cons.day} onChange={v => setCons({ ...cons, day: v })} min={0} disabled={ro} testid="f76-cons-day" /></label>
              <Btn onClick={() => { saveSettings({ constraints: [...settings.constraints, cons] }); setCons({ ...cons, act: '' }); }} disabled={ro || !cons.act} data-testid="f76-cons-add">{t('ws.alr.cons_add')}</Btn>
            </div>
            {settings.constraints.map((k, i) => (
              <div key={i} className="c4-row" data-testid={'f76-cons-' + i}><span>{k.act} · {t('ws.alr.cons_' + k.type)} · {t('ws.alr.cons_day')} {k.day}</span><span className="c4-grow" />
                <Btn onClick={() => saveSettings({ constraints: settings.constraints.filter((_, j) => j !== i) })} disabled={ro} data-testid={'f76-cons-del-' + i}>{t('ws.alr.cons_remove')}</Btn></div>
            ))}
            {!findings.length ? <div className="c4-muted" data-testid="f76-no-findings">{t('ws.alr.no_findings')}</div> : null}
            {findings.slice(0, 40).map(f => (
              <div key={f.key} className="c4-row" data-testid={'f76-finding-' + f.rule}>
                <Chip kind="warn">{t('ws.alr.rule_' + f.rule)}</Chip><b>{f.title}</b><span className="c4-muted">{f.detail}</span><span className="c4-grow" />
                <Btn onClick={() => raise(f)} disabled={ro} data-testid={'f76-raise-' + f.key} {...api.tip(t('ws.alr.raise_tip'))}>{t('ws.alr.raise')}</Btn>
              </div>
            ))}
          </Sec>
        ) : null}

        {tab === 'inbox' ? (
          <Sec title={t('ws.alr.inbox_title')} testid="f76-inbox">
            <div className="c4-muted">{org ? t('ws.alr.inbox_org') : t('ws.alr.inbox_local')}</div>
            {org ? <div className="c4-row"><Btn onClick={check} data-testid="f76-check" {...api.tip(t('ws.alr.check_tip'))}>{t('ws.alr.check')}</Btn>{inbox && inbox.address ? <span className="c4-mono" data-testid="f76-address">{inbox.address}</span> : null}</div> : null}
            {inbox && !inbox.mails.length ? <div className="c4-muted">{t('ws.alr.inbox_empty')}</div> : null}
            {inbox ? inbox.mails.map(m => {
              const route = I.routeMail(m, [{ id: project.name, name: project.name }]);
              return (
                <div key={m.id} className="c4-row" data-testid={'f76-mail-' + m.id}>
                  <b>{m.subject}</b><span className="c4-muted">{m.from}</span>{m.suspected ? <Chip kind="bad" title={t('ws.alr.suspected_tip')}>{t('ws.alr.suspected')}</Chip> : null}
                  {route.projectId ? null : <Chip kind="na">{t('ws.alr.no_schedule')}</Chip>}<span className="c4-grow" />
                  <Btn onClick={() => fromMail(m, m.id)} disabled={ro} data-testid={'f76-take-' + m.id}>{t('ws.alr.take')}</Btn>
                </div>
              );
            }) : null}
            <h4 style={{ margin: '10px 0 4px' }}>{t('ws.alr.paste_title')}</h4>
            <div className="c4-row"><input type="text" value={mail.from} onChange={e => setMail({ ...mail, from: e.target.value })} placeholder={t('ws.alr.mail_from')} aria-label={t('ws.alr.mail_from')} style={{ width: 200, padding: '4px 8px' }} data-testid="f76-mail-from" />
              <input type="text" value={mail.subject} onChange={e => setMail({ ...mail, subject: e.target.value })} placeholder={t('ws.alr.mail_subject')} aria-label={t('ws.alr.mail_subject')} style={{ flex: 1, padding: '4px 8px' }} data-testid="f76-mail-subject" /></div>
            <textarea value={mail.text} onChange={e => setMail({ ...mail, text: e.target.value })} rows={4} placeholder={t('ws.alr.mail_body')} aria-label={t('ws.alr.mail_body')} style={{ width: '100%', padding: '4px 8px', marginTop: 4 }} data-testid="f76-mail-body" />
            <Btn onClick={() => { fromMail(mail, null); setMail({ from: '', subject: '', text: '' }); }} disabled={ro || !(mail.subject || mail.text).trim()} data-testid="f76-mail-create" {...api.tip(t('ws.alr.mail_tip'))}>{t('ws.alr.mail_create')}</Btn>
          </Sec>
        ) : null}
      </div>

      {review ? (
        <div role="dialog" aria-modal="true" aria-label={t('ws.alr.review_title')} data-testid="f76-review" style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 20 }}>
          <div style={{ background: '#fff', borderRadius: 8, padding: 16, maxWidth: 560, maxHeight: '80%', overflow: 'auto' }}>
            <h3 style={{ marginTop: 0 }}>{t('ws.alr.review_title')} · {review.rec.name}</h3>
            <div className="c4-muted">{t('ws.alr.review_sub')}</div>
            <ul data-testid="f76-review-list">
              {review.plan.review.filter(x => x.group !== 'sequence').map((e, i) => <li key={i}><b>{t('ws.alr.grp_' + e.group)}</b> · {e.activityName || e.activityId} · {e.field}: {typeof e.before === 'object' ? JSON.stringify(e.before) : String(e.before)} → {typeof e.after === 'object' ? JSON.stringify(e.after) : String(e.after)}</li>)}
              {review.plan.review.filter(x => x.group === 'sequence').map((e, i) => <li key={'s' + i}><b>{t('ws.alr.grp_sequence')}</b> · {t('ws.alr.moves', { n: e.n })}</li>)}
            </ul>
            <div className="c4-row"><Btn kind="primary" onClick={acceptDo} data-testid="f76-accept-confirm" {...api.tip(t('ws.alr.confirm_tip'))}>{t('ws.alr.confirm')}</Btn><Btn onClick={() => setReview(null)} data-testid="f76-accept-cancel">{t('ws.alr.cancel')}</Btn></div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
