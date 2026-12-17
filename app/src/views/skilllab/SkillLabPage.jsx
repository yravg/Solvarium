// Settings › AI capabilities › Skill Lab (board CH15, rows CHS-300..305): the skill list with search and filters, New skill (from a preset,
// blank, or from a chat with consent), duplicate and delete, the agent-wide eval sets; a row opens the editor (SkillEditor, CH16).
// The Training agent and Memory tabs are CH17 (SkillTraining.jsx). Logic: agent/skillLab.js.
import React, { useMemo, useState } from 'react';
import { Page, Card, Row, Pill, Btn, Select, Input, Table, Bar, Tabs, Empty, fmtTime, lsStore } from './kit.jsx';
import { useLab, useT } from './state.js';
import { allSkills, skillRow, filterRows, newFromPreset, newBlank, newFromChat, chatUse, duplicateSkill, deleteSkill } from '../../agent/skillLab.js';
import { PRESETS } from '../../agent/presets.js';
import { createSessions } from '../../agent/sessions.js';
import { evalSetRows } from '../../analysis/quality/pages.js';
import ratchet from '../../agent/versions/ratchet.json';
import { SkillEditor } from './SkillEditor.jsx';
import { TrainingTab, MemoryTab } from './SkillTraining.jsx';
import { STATUS_PILL } from './statusPill.js';
import { MULTI_FORMAT_SKILLS } from './multiFormatSkills.js';

export function SkillLabPage({ api, onOpen, tab: tab0 = 'skills', skillId: id0 = null }) {
  const t = useT(api, 'skilllab');
  const [doc, update] = useLab();
  const [tab, setTab] = useState(tab0);
  const [open, setOpen] = useState(id0);
  const [mode, setMode] = useState('list');
  const body = tab === 'training' ? <TrainingTab api={api} doc={doc} update={update} />
    : tab === 'memory' ? <MemoryTab api={api} doc={doc} update={update} />
      : open ? <SkillEditor api={api} skillId={open} onBack={() => setOpen(null)} onOpen={onOpen} lab={[doc, update]} />
        : mode === 'new' ? <NewSkill t={t} doc={doc} update={update} onDone={(id) => { setMode('list'); setOpen(id); }} onCancel={() => setMode('list')} />
          : <SkillList t={t} doc={doc} update={update} onOpenSkill={setOpen} onNew={() => setMode('new')} />;
  return (
    <Page title={t('title')} desc={t('desc')} wide={!!open || tab !== 'skills'} testid="skilllab-page">
      <Tabs label={t('title')} value={tab} onChange={(v) => { setTab(v); setOpen(null); setMode('list'); }} items={[['skills', t('tab_skills')], ['training', t('tab_training')], ['memory', t('tab_memory')]]} />
      {body}
    </Page>
  );
}

function SkillList({ t, doc, update, onOpenSkill, onNew }) {
  const [f, setF] = useState({ q: '', status: 'all', kind: 'all' });
  const [confirm, setConfirm] = useState(null);
  const rows = useMemo(() => allSkills(doc).map(skillRow), [doc]);
  const shown = filterRows(rows, f);
  const statusOpts = [['all', t('f_all_status')], ['production', t('st_production')], ['draft', t('st_draft')], ['needs-eval', t('st_needs-eval')]];
  const kindOpts = [['all', t('f_all_kind')], ['builtin', t('kind_builtin')], ['custom', t('kind_custom')]];
  const sets = evalSetRows(ratchet);
  return (
    <>
      <div className="lq-bar">
        <Input grow value={f.q} onChange={(q) => setF({ ...f, q })} label={t('search')} placeholder={t('search')} testid="skilllab-search" />
        <Select value={f.status} onChange={(status) => setF({ ...f, status })} options={statusOpts} label={t('f_status')} width={150} />
        <Select value={f.kind} onChange={(kind) => setF({ ...f, kind })} options={kindOpts} label={t('f_kind')} width={130} />
        <Btn k="pri" onClick={onNew} testid="skilllab-new">{t('new_skill')}</Btn>
      </div>
      <Card title={t('skills')} desc={t('skills_desc')} testid="skilllab-list">
        <Table label={t('skills')} heads={[t('h_skill'), t('h_kind'), t('h_status'), t('h_version'), t('h_pass'), t('h_trained'), '']} widths={[190, 80, 100, 90, 130, 100, 150]}
          rows={shown.map(r => ({ key: r.id, cells: [
            <b key="n" title={r.purpose}>{r.name}</b>, t('kind_' + r.kind), <Pill key="s" k={STATUS_PILL[r.status]}>{t('st_' + r.status)}</Pill>,
            r.version.n == null ? '-' : t(r.version.draft ? 'ver_draft' : 'ver', { n: r.version.n }),
            r.pct == null ? <span key="p" className="lq-mu">{t('no_eval')}</span> : <Bar key="p" pct={r.pct} k={r.pct < 90 ? 'warn' : ''} />,
            r.trained ? fmtTime(r.trained) : t('never'),
            <span key="a" style={{ display: 'inline-flex', gap: 4 }}>
              <Btn k="sm" onClick={() => onOpenSkill(r.id)} testid={'skilllab-open-' + r.id} label={t('open_named', { name: r.name })}>{t('open')}</Btn>
              <Btn k="sm" onClick={() => update(d => duplicateSkill(d, r.id).doc)} label={t('duplicate_named', { name: r.name })}>{t('duplicate')}</Btn>
              {r.kind === 'custom' ? <Btn k="sm bad" onClick={() => setConfirm(r)} label={t('delete_named', { name: r.name })}>{t('delete')}</Btn> : null}
            </span>,
          ] }))} />
        {confirm ? <div className="lq-confirm" role="alertdialog" aria-label={t('delete_q', { name: confirm.name })}>{t('delete_q', { name: confirm.name })}<span className="lq-sp" />
          <Btn k="sm bad" onClick={() => { update(d => deleteSkill(d, confirm.id)); setConfirm(null); }} testid="skilllab-delete-yes">{t('delete')}</Btn><Btn k="sm" onClick={() => setConfirm(null)}>{t('cancel')}</Btn></div> : null}
        <div className="lq-r"><div className="lq-rt"><span>{t('shown', { n: shown.length, total: rows.length })}</span></div>
          <div className="lq-rc"><Btn k="sm" onClick={() => setF({ q: '', status: 'all', kind: 'all' })}>{t('show_all')}</Btn></div></div>
      </Card>
      <Card title="Multi-format scheduling skills (.slv / .sprj / .xer / XML / XLSX)" desc="Clean-room skill recipes for format-universal interchange, multi-baseline EVM, enterprise dictionaries, EPS controls, and atomic solvarium-changes/1 batches." testid="skilllab-multiformat">
        <Table label="Multi-format scheduling skills" heads={[t('h_skill'), 'Formats', 'Tools', '']} widths={[220, 170, 220, 100]}
          rows={MULTI_FORMAT_SKILLS.map(s => ({ key: s.id, cells: [
            <b key="n" title={s.description}>{s.name}</b>,
            s.formats.join(', '),
            s.tools.slice(0, 3).join(', '),
            <Btn key="a" k="sm" testid={'skilllab-install-' + s.id} onClick={() => update(d => newBlank(d, { name: s.name, purpose: s.description }).doc)}>Add draft</Btn>,
          ] }))} />
      </Card>
      <Card title={t('gates')} desc={t('gates_desc')} testid="skilllab-gates">
        <Table label={t('gates')} heads={[t('h_set'), t('h_cases'), t('h_passed'), t('h_pending')]} widths={[300, 100, 100, 100]} num={[1, 2, 3]}
          rows={sets.map(r => ({ key: r.id, cells: [t('set_' + r.id), r.total, r.pass, r.pending] }))} />
      </Card>
    </>
  );
}

function NewSkill({ t, doc, update, onDone, onCancel }) {
  const [preset, setPreset] = useState(PRESETS[0].id);
  const [name, setName] = useState('');
  const [purpose, setPurpose] = useState('');
  const [chat, setChat] = useState('');
  const [review, setReview] = useState(false);
  const [consent, setConsent] = useState(false);
  const [err, setErr] = useState('');
  const sessions = useMemo(() => { try { const s = lsStore(); return s ? createSessions(s).list().filter(x => (x.turns || []).some(y => y.role === 'user')) : []; } catch { return []; } }, []);
  const session = sessions.find(s => s.id === chat) || null;
  const use = session ? chatUse(session) : null;
  const make = (fn) => { let id = null; const e = update(d => { const r = fn(d); id = r.skill.id; return r.doc; }); if (e) setErr(t('err_' + (e.message === 'consent' || e.message === 'name' ? e.message : 'other'))); else if (id) onDone(id); };
  return (
    <>
      <Card title={t('new_skill')} desc={t('new_desc')} testid="skilllab-new-card">
        <Row title={t('from_preset')} desc={t('from_preset_d')}>
          <Select value={preset} onChange={setPreset} options={PRESETS.map(p => [p.id, p.label])} label={t('from_preset')} width={220} />
          <Btn k="pri" onClick={() => make(d => newFromPreset(d, preset, { name: name.trim() || undefined, purpose: purpose.trim() || undefined }))} testid="skilllab-create-preset">{t('create_draft')}</Btn>
        </Row>
        <Row title={t('blank')} desc={t('blank_d')}><Btn onClick={() => make(d => newBlank(d, { name, purpose }))} testid="skilllab-create-blank">{t('create_blank')}</Btn></Row>
        <Row title={t('from_chat')} desc={t('from_chat_d')}>
          <Select value={chat} onChange={(v) => { setChat(v); setReview(false); setConsent(false); }} options={[['', t('pick_chat')], ...sessions.map(s => [s.id, s.title || s.id])]} label={t('from_chat')} width={220} />
          <Btn disabled={!session} onClick={() => setReview(true)}>{t('review_use')}</Btn>
        </Row>
        {review && use ? <div className="lq-res" data-testid="skilllab-chat-review"><small>{t('chat_will_use', { n: use.messages.length })}</small>
          <ol style={{ margin: '4px 0 8px', paddingLeft: 18 }}>{use.messages.map((m, i) => <li key={i}>{m}</li>)}</ol>
          <span className="lq-mu">{t('chat_not_used')}</span>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 8 }}>
            <label className="lq-check"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} data-testid="skilllab-consent" />{t('consent')}</label>
            <span className="lq-sp" /><Btn k="pri" disabled={!consent} onClick={() => make(d => newFromChat(d, session, { consent, name: name.trim() || undefined }))} testid="skilllab-create-chat">{t('create_draft')}</Btn>
          </div></div> : null}
        {!sessions.length ? <Empty>{t('no_chats')}</Empty> : null}
      </Card>
      <Card title={t('name_purpose')}>
        <Row title={t('name')} desc={t('name_d')}><Input value={name} onChange={setName} label={t('name')} width={260} testid="skilllab-name" /></Row>
        <Row title={t('purpose')} desc={t('purpose_d')}><Input value={purpose} onChange={setPurpose} label={t('purpose')} width={320} /></Row>
      </Card>
      {err ? <div className="lq-bn bad" role="alert">{err}</div> : null}
      <div className="lq-bar"><Btn onClick={onCancel}>{t('back_list')}</Btn></div>
    </>
  );
}
