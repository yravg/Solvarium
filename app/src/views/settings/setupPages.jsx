// Settings › Set up and Account (CH07 General, CH08 Onboarding checklist, CH13 Integrations, Team & access, CH12 Billing & credits).
// Every row reuses what the app already has: the avatar menu's rows (Undo and saving through app.histPrefs / histSetPrefs, language,
// Sheet ask, Learned export, AccountSettings, Agent access F173, Team, Help), the onboarding steps (onboarding/checklist.js), the Google
// Drive window (F188), the Add-ins tab, the Pricing / Billing pages (openHelp) and the billing sheets of the chat shell (chat/billing seam).
import React from 'react';
import { tr, useLocale, setLocale } from '../../i18n/index.js';
import { LIMITS } from '../../workspace/logic/savePrefs.js';
import { getAskSheet, setAskSheet } from '../../io/importPrefs.js';
import { loadLearned, exportLearned } from '../../io/xlsxAiMap.js';
import { googleConfig } from '../../io/google/drive.js';
import { STEPS, ONBOARDING_EVENT, readOnboarding, tickOnboarding, skipOnboarding, restartOnboarding, onboardingProgress } from '../../onboarding/checklist.js';
import { openHelp } from '../../help/open.js';
import { confirmDialog } from '../../util/appDialog.js';
import { WalletSheet, PlansSheet } from '../chat/billing/index.js';
import AccountSettings from '../AccountSettings.jsx';
import UiModeToggle from '../../workspace/shell/UiModeToggle.jsx';
import { Banner, Card, Ic, Pill, Row, Seg, Toggle } from './parts.jsx';

const goTab = (app, tab) => app.setState({ tab, menu: null });

// ---------------------------------------------------------------- General (CH07, CHS-204..206)
function NumField({ app, k, label }) {
  const p = app.histPrefs(), [typed, setTyped] = React.useState(null); // what the owner is typing; the stored (clamped) value shows again on blur
  return <input type="number" className="s-in num" min={LIMITS[k][0]} max={LIMITS[k][1]} step="1" aria-label={label} data-testid={'settings-g-' + k} value={typed ?? p[k]}
    onChange={e => { setTyped(e.target.value); if (e.target.value !== '') app.histSetPrefs({ [k]: e.target.value }); }} onBlur={() => setTyped(null)} />;
}
export function GeneralPage({ app }) {
  const loc = useLocale(), [, bump] = React.useReducer(n => n + 1, 0);
  const [ask, setAsk] = React.useState(getAskSheet), [acct, setAcct] = React.useState(false);
  const learned = loadLearned().length;
  const download = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([exportLearned()], { type: 'application/json' })); a.download = 'learned-import-templates.json'; a.click(); };
  const num = (k, s, id) => <Row t={tr('ws.sv.' + s)} d={tr('ws.sv.' + s + '_t')} srow={id}><NumField app={app} k={k} label={tr('ws.sv.' + s)} /></Row>;
  const prefs = app.histPrefs ? app.histPrefs() : null;
  return <>
    <Card title={tr('shell.language')} testid="settings-g-language">
      <Row t={tr('ws.set.r_ge_lang')} d={tr('ws.set.rd_ge_lang')} srow='ge_lang'>
        <Seg label={tr('ws.set.r_ge_lang')} value={loc === 'id' ? 'id' : loc === 'en' ? 'en' : ''} onChange={setLocale} testid="settings-g-lang"
          items={[{ value: 'en', label: 'EN' }, { value: 'id', label: 'ID' }]} /></Row>
      <Row t={tr('ws.ui.toggle_aria')} d={tr('ws.ui.toggle_tip')} srow='ge_uimode'>
        <UiModeToggle app={app} /></Row>
    </Card>
    {prefs ? <Card title={tr('ws.sv.set_title')} desc={tr('ws.set.undo_d')} testid="settings-g-save">
      {num('undoSteps', 'set_undo', 'ge_undo')}
      <Row t={tr('ws.sv.set_auto')} d={tr('ws.sv.set_auto_t')} srow='ge_auto'>
        <Toggle on={prefs.autoSave} label={tr('ws.sv.set_auto')} testid="settings-g-autoSave" onChange={on => { app.histSetPrefs({ autoSave: on }); bump(); }} /></Row>
      {num('autoMax', 'set_max', 'ge_automax')}
      {num('autoSec', 'set_sec', 'ge_autosec')}
      {num('backupMax', 'set_bak', 'ge_backup')}
      {num('backSteps', 'set_back', 'ge_back')}
      <div className="s-res s-mu">{tr('ws.sv.set_note')}</div>
    </Card> : null}
    <Card title={tr('ws.set.c_import')} testid="settings-g-import">
      <Row t={tr('ws.set.r_ge_sheet')} d={tr('import.sheet_ask')} srow='ge_sheet'>
        <Toggle on={ask} label={tr('import.sheet_ask')} testid="settings-g-sheet-ask" onChange={on => { setAsk(on); setAskSheet(on); }} /></Row>
      <Row t={tr('ws.set.r_ge_learned')} d={tr('ws.set.rd_ge_learned')} srow='ge_learned'>
        <button type="button" className="s-bt" data-testid="settings-g-learned" disabled={!learned} onClick={download}>{tr('import.learned_export', { n: learned })}</button></Row>
    </Card>
    <Card title={tr('ws.set.c_account')} testid="settings-g-account">
      <Row t={tr('account.title')} d={tr('ws.set.rd_ge_account')} srow='ge_account'>
        <button type="button" className="s-bt" aria-expanded={acct ? 'true' : 'false'} data-testid="settings-g-account-open" onClick={() => setAcct(a => !a)}>{acct ? tr('ws.set.close') : tr('ws.set.open_account')}</button></Row>
      {acct ? <div className="s-res s-acct"><AccountSettings /></div> : null}
      <Row t={tr('ws.hdr.agent_access')} d={tr('ws.hdr.agent_access_tip')} srow='ge_access'>
        <button type="button" className="s-bt" data-testid="settings-g-agent-access" onClick={() => app.wsOpen('F173')}>{tr('ws.set.open_window')}</button></Row>
      <Row t={tr('team.open')} d={tr('team.open_tip')} srow='ge_team'>
        <button type="button" className="s-bt" data-testid="settings-g-team" onClick={() => goTab(app, 'team')}>{tr('ws.set.open_team')}</button></Row>
      <Row t={tr('ws.hdr.help_in_menu')} d={tr('ws.set.rd_ge_help')} srow='ge_help'>
        <button type="button" className="s-bt" data-testid="settings-g-help" onClick={() => openHelp('help')}>{tr('ws.set.open_help')}</button></Row>
    </Card>
  </>;
}

// ---------------------------------------------------------------- Onboarding checklist (CH08, CHS-210..216)
const STEP_GO = { import: 'home', level: 'gantt', optimize: 'gantt', agent: 'home' }; // where each step is done
export function OnboardPage({ app }) {
  const user = app.wsUser ? app.wsUser() : undefined;
  const [s, setS] = React.useState(() => readOnboarding(user)), [sel, setSel] = React.useState(null);
  React.useEffect(() => { const on = () => setS(readOnboarding(user)); window.addEventListener(ONBOARDING_EVENT, on); return () => window.removeEventListener(ONBOARDING_EVENT, on); }, [user]);
  const n = onboardingProgress(s), next = STEPS.find(k => !s.done[k]), cur = sel || next || STEPS[STEPS.length - 1];
  const label = (k) => tr('onb.step_' + k), when = (k) => (s.done[k] ? new Date(s.done[k]).toLocaleDateString([], { day: 'numeric', month: 'short' }) : null);
  const keyNav = (e, i) => { const d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0; if (!d) return; e.preventDefault(); const k = STEPS[(i + d + STEPS.length) % STEPS.length]; setSel(k); const b = e.currentTarget.parentNode.children[(i + d + STEPS.length) % STEPS.length]; if (b) b.focus(); };
  return <>
    {s.finishedAt ? <Banner tone="ok" icon="check" testid="settings-ob-allset"><span><b>{tr('ws.set.ob_allset_b')}</b> {tr('ws.set.ob_allset', { n: STEPS.length })}</span></Banner> : null}
    {s.skipped && !s.finishedAt ? <Banner tone="info" testid="settings-ob-hidden"><span>{tr('ws.set.ob_hidden')}</span></Banner> : null}
    <div className="s-ovw" role="progressbar" aria-valuemin={0} aria-valuemax={STEPS.length} aria-valuenow={n} aria-label={tr('ws.set.ob_progress')} data-testid="settings-ob-progress">
      <span className="s-seg-b">{STEPS.map((k, i) => <i key={k} className={i < n ? 'on' : ''} />)}</span><b>{tr('ws.set.ob_done', { n, m: STEPS.length })}</b>
      <span className="s-mu">{next ? tr('ws.set.ob_next', { step: label(next) }) : tr('ws.set.ob_all')}</span>
    </div>
    <div className="s-ob" data-srow="ob_list">
      <div className="s-obl">
        <div className="s-ckg" id="s-ob-setup"><span>{tr('ws.set.ob_setup')}</span><span>{n}/{STEPS.length}</span></div>
        <div role="listbox" aria-labelledby="s-ob-setup" data-testid="settings-ob-list">
          {STEPS.map((k, i) => (
            <button key={k} type="button" role="option" aria-selected={k === cur ? 'true' : 'false'} tabIndex={k === cur ? 0 : -1} className={'s-cki' + (k === cur ? ' on' : '')}
              data-testid={'settings-ob-' + k} data-done={s.done[k] ? '1' : '0'} onKeyDown={e => keyNav(e, i)} onClick={() => setSel(k)}>
              <span className={'s-cc' + (s.done[k] ? ' done' : '')} aria-hidden="true">{s.done[k] ? <Ic n="check" s={12} /> : null}</span>{label(k)}
              <span className="sr-only">{s.done[k] ? tr('ws.set.ob_is_done') : ''}</span>
            </button>
          ))}
        </div>
      </div>
      <section className="s-card s-obd" aria-live="polite" data-testid="settings-ob-detail">
        <h3>{label(cur)}{when(cur) ? <span className="s-dn"><Ic n="check" s={13} />{tr('ws.set.ob_done_on', { date: when(cur) })}</span> : null}</h3>
        <p>{tr('ws.set.ob_' + cur + '_d')}</p>
        <div className="s-acts">
          <button type="button" className="s-bt pri" data-testid="settings-ob-go" onClick={() => goTab(app, STEP_GO[cur] || 'home')}>{tr('ws.set.ob_' + cur + '_go')}</button>
          {!s.done[cur] && !s.skipped && !s.finishedAt ? <button type="button" className="s-lk" data-testid="settings-ob-mark" onClick={() => setS(tickOnboarding(cur, { user }))}>{tr('ws.set.ob_mark')}</button> : null}
        </div>
      </section>
    </div>
    <Card title={tr('ws.set.c_ob_show')} testid="settings-ob-show">
      <Row t={tr('ws.set.r_ob_reset')} d={tr('ws.set.rd_ob_reset')} srow='ob_reset'>
        {s.skipped || s.finishedAt ? <button type="button" className="s-bt" data-testid="settings-ob-restart" onClick={async () => { if (await confirmDialog({ title: tr('ws.set.ob_restart'), message: tr('ws.set.ob_restart_q'), confirmLabel: tr('ws.set.ob_restart'), tone: 'danger', testid: 'settings-ob-restart' })) setS(restartOnboarding({ user })); }}>{tr('ws.set.ob_restart')}</button>
          : <button type="button" className="s-bt" data-testid="settings-ob-hide" onClick={() => setS(skipOnboarding({ user }))}>{tr('ws.set.ob_hide')}</button>}
      </Row>
    </Card>
  </>;
}

// ---------------------------------------------------------------- Integrations (CH13, CHS-280..287)
const It = ({ icon, t, d, pill, children, srow, testid }) => (
  <div className="s-r" data-srow={srow} data-testid={testid}>
    <span className="s-tile" aria-hidden="true"><Ic n={icon} s={18} /></span><div className="s-rt"><b>{t}</b><span>{d}</span></div><div className="s-rc">{pill}{children}</div>
  </div>
);
export function IntegPage({ app }) {
  const g = googleConfig(), imp = <button type="button" className="s-bt sm" onClick={() => goTab(app, 'home')}>{tr('ws.set.open_import')}</button>;
  const built = <Pill tone="ok">{tr('ws.set.built_in')}</Pill>;
  return <>
    <Card title={tr('ws.set.c_files')} testid="settings-in-files">
      {['xer', 'xml', 'excel', 'spider'].map((k, i) => <It key={k} icon="file" t={tr('ws.set.in_' + k)} d={tr('ws.set.in_' + k + '_d')} pill={built} srow={i ? undefined : 'in_files'} testid={'settings-in-' + k}>{imp}</It>)}
    </Card>
    <Card title={tr('ws.set.c_cloud')} testid="settings-in-cloud">
      <It icon="drive" t={tr('ws.set.in_drive')} d={tr('ws.set.in_drive_d')} pill={<Pill tone={g.ready ? '' : 'warn'}>{tr(g.ready ? 'ws.set.in_drive_ready' : 'ws.set.in_drive_off')}</Pill>} srow="in_drive" testid="settings-in-drive">
        <button type="button" className="s-bt pri sm" data-testid="settings-in-drive-open" onClick={() => app.wsOpen('F188')}>{tr('ws.set.open')}</button></It>
      <It icon="drive" t={tr('ws.set.in_ms')} d={tr('ws.set.in_ms_d')} pill={<Pill>{tr('ws.set.next')}</Pill>} srow="in_ms" testid="settings-in-ms" />
      <It icon="drive" t={tr('ws.set.in_dropbox')} d={tr('ws.set.in_dropbox_d')} pill={<Pill>{tr('ws.set.later')}</Pill>} testid="settings-in-dropbox" />
    </Card>
    <Card title={tr('ws.set.c_connectors')} testid="settings-in-agents">
      <It icon="mcp" t={tr('ws.set.r_in_agent')} d={tr('ws.hdr.agent_access_tip')} srow="in_agent" testid="settings-in-access">
        <button type="button" className="s-bt sm" onClick={() => app.wsOpen('F173')}>{tr('ws.set.open_window')}</button></It>
      <It icon="plug" t={tr('ws.set.r_in_addins')} d={tr('ws.set.rd_in_addins')} srow="in_addins" testid="settings-in-addins">
        <button type="button" className="s-bt sm" onClick={() => goTab(app, 'addins')}>{tr('ws.set.manage')}</button></It>
    </Card>
  </>;
}

// ---------------------------------------------------------------- Team & access
export function TeamPage({ app }) {
  return <>
    <Card title={tr('ws.set.p_team')} testid="settings-team">
      <Row t={tr('team.open')} d={tr('team.open_tip')} srow='tm_team'>
        <button type="button" className="s-bt" data-testid="settings-team-open" onClick={() => goTab(app, 'team')}>{tr('ws.set.open_team')}</button></Row>
      <Row t={tr('ws.hdr.agent_access')} d={tr('ws.hdr.agent_access_tip')} srow='tm_access'>
        <button type="button" className="s-bt" onClick={() => app.wsOpen('F173')}>{tr('ws.set.open_window')}</button></Row>
    </Card>
    <Card title={tr('account.title')} testid="settings-team-account"><div className="s-res s-acct" data-srow="tm_account"><AccountSettings /></div></Card>
  </>;
}

// ---------------------------------------------------------------- Billing & credits (CH12): the chat shell's wallet and plan sheets (views/chat/billing,
// modal sheets that fetch GET /api/ai/shell/me themselves; signed out they say "Sign in to use Solvarium credits") and today's Pricing / Billing pages.
export function BillingPage({ api, go }) {
  const [sheet, setSheet] = React.useState(null); // 'wallet' | 'usage' | 'plans' | null
  const close = () => setSheet(null), btn = (v, k, tid) => <button type="button" className="s-bt" data-testid={tid} aria-haspopup="dialog" onClick={() => setSheet(v)}>{tr(k)}</button>;
  return <>
    <Card title={tr('ws.set.c_credits')} testid="settings-billing-credits">
      <Row t={tr('ws.set.r_bi_credits')} d={tr('ws.set.rd_bi_credits')} srow="bi_credits">{btn('wallet', 'ws.set.open_wallet', 'settings-bi-wallet')}{btn('usage', 'ws.set.usage', 'settings-bi-usage')}</Row>
      <Row t={tr('ws.set.r_bi_key')} d={tr('ws.set.rd_bi_key')} srow="bi_key">
        <button type="button" className="s-bt" data-testid="settings-bi-key" onClick={() => go('accounts')}>{tr('ws.set.open_accounts')}</button></Row>
    </Card>
    <Card title={tr('ws.set.c_plan')} testid="settings-billing">
      <Row t={tr('ws.set.r_bi_plans')} d={tr('ws.set.rd_bi_plans')} srow="bi_plans">{btn('plans', 'ws.set.compare_plans', 'settings-bi-plans')}
        <button type="button" className="s-bt gh" data-testid="settings-bi-pricing" onClick={() => openHelp('pricing')}>{tr('ws.set.pricing_page')}</button></Row>
      <Row t={tr('ws.set.r_bi_invoices')} d={tr('ws.set.rd_bi_invoices')} srow="bi_invoices">
        <button type="button" className="s-bt" data-testid="settings-bi-billing" onClick={() => openHelp('billing')}>{tr('ws.set.open')}</button></Row>
    </Card>
    {sheet === 'plans' ? <PlansSheet api={api} onClose={close} onUpgrade={() => { close(); openHelp('pricing'); }} />
      : sheet ? <WalletSheet api={api} view={sheet} onClose={close} onUpgrade={() => { close(); openHelp('pricing'); }} /> : null}
  </>;
}
