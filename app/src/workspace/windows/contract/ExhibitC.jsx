// Contract tab · Exhibit C schedule requirements and compliance checklist (CT-07). Requirements: ct01.scheduleReq (defaults per form from
// analysis/contract/scheduleReq.js). Checks: analysis/contract/exhibitCRun.js feeds the live schedule to analysis/xlg/excChecks.js.
// Evidence, ticks and submissions are kept on ct01.exhibitC. Nothing here edits the schedule.
import React from 'react';
import { EmptyState, Field, Input, KpiBand, KpiTile, Section, Select, StatusPill, Table, Th } from '../../../design/ui';
import { addStrings } from '../../../i18n/index.js';
import S from '../../../i18n/ws/contractExhibits.json' with { type: 'json' };
import { scheduleReqFor } from '../../../analysis/contract/scheduleReq.js';
import { FLOAT_OWNERS } from '../../../analysis/contract/model.js';
import { packFor } from '../../../analysis/contract/exhibitCRun.js';
import { autoChecks, manualChecks, attachEvidence, markPass, checkSummary, submissionCalendar } from '../../../analysis/xlg/excChecks.js';
import { isoAddDays } from '../../../util/dates.js';
addStrings(S);

const TONE = { pass: 'ok', warn: 'warn', fail: 'bad', open: undefined };
const SUBTONE = { approved: 'ok', submitted: 'ok', late: 'bad', due: undefined };
// [key, kind, options]
const FIELDS = [['baselineName', 'text'], ['baselineLevel', 'number'], ['baselineDueDays', 'number'], ['ownerReviewDays', 'number'], ['updateInterval', 'select', ['daily', 'weekly', 'monthly']],
  ['dataDateRule', 'text'], ['floatOwner', 'select', FLOAT_OWNERS], ['progressMethod', 'text'], ['recoveryTriggerDays', 'number'], ['software', 'text'], ['nativeFormat', 'select', ['xer', 'xml', 'mpp']]];
const WRAP = { whiteSpace: 'normal', overflow: 'visible', textOverflow: 'clip', overflowWrap: 'anywhere' }; // the table clips long text by default; requirements and findings must read in full
const today = () => new Date().toISOString().slice(0, 10);

export default function ExhibitC({ ctx }) {
  const { api, t, ct01, set, project } = ctx;
  const [err, setErr] = React.useState('');
  const readOnly = api.role() === 'viewer', form = ct01 && ct01.agreement && ct01.agreement.form;
  const defaults = form ? scheduleReqFor(form) : null;
  if (!ct01 || !form || !defaults) return (
    <EmptyState testid="ct-ec-noform" title={t('ws.ct.ec.no_form_t')} body={t('ws.ct.ec.no_form')}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
        <button type="button" className="btn primary sm" data-testid="ct-ec-goto-agreement" onClick={() => ctx.openSection('agreement')}>{t('ws.ct.cta_agreement')}</button>
        {!ct01 && !readOnly && <button type="button" className="btn sm" data-testid="ct-ec-load-sample" onClick={() => ctx.loadSample()}>{t('ws.ct.cta_sample')}</button>}
      </div>
    </EmptyState>
  );

  const app = api.app || {}, cpm = api.cpm();
  const day0 = app.day0ISO && app.day0ISO(), dataDate = day0 && project ? isoAddDays(day0, project.dataDate | 0) : '';
  const save = (path, value, label) => { const r = set(path, value, label); setErr(r && r.ok === false ? t('ws.ct.ec.save_err', { e: r.error || '' }) : ''); };
  const ex = ct01.exhibitC || {}, req = ct01.scheduleReq || {};
  const who = () => ({ by: (app.state && app.state.userName) || t('ws.ct.ec.planner'), at: today() });

  let m;
  try {
    const pack = packFor(ct01, project, cpm, dataDate);
    m = { auto: autoChecks(pack), man: manualChecks(pack), sub: dataDate && pack.submissions.length ? submissionCalendar(pack) : [], pack };
  } catch (e) { m = { error: (e && e.message) || String(e) }; }

  const attach = (id, file) => {
    const c = m.pack.manual.find((x) => x.id === id), added = attachEvidence(c, { name: file.name, ...who() }).evidence.pop();
    save('exhibitC.evidence', { ...(ex.evidence || {}), [id]: [...((ex.evidence || {})[id] || []), added] }, t('ws.ct.ec.attach'));
  };
  const tick = (id) => { try { save('exhibitC.ticks', { ...(ex.ticks || {}), [id]: markPass(m.man.find((x) => x.id === id), who()).ticked }, t('ws.ct.ec.pass')); } catch (e) { setErr((e && e.message) || String(e)); } };
  const submit = (id) => save('exhibitC.subs', { ...(ex.subs || {}), [id]: { submitted: today() } }, t('ws.ct.ec.submit'));
  const optLabel = (k, v) => (k === 'nativeFormat' ? v : t(k === 'updateInterval' ? 'ws.ct.ec.iv.' + v : 'ws.ct.ec.fo.' + v));
  const res = (r) => <StatusPill tone={TONE[r]} testid="ct-ec-res">{t('ws.ct.ec.res.' + r)}</StatusPill>;

  const field = ([k, kind, opts]) => {
    const own = req[k] != null && req[k] !== '', cur = own ? req[k] : defaults[k].value;
    const hint = `${t('ws.ct.ec.tag_' + defaults[k].tag)} · ${own ? t('ws.ct.ec.set') : t('ws.ct.ec.default', { v: String(defaults[k].value) })}`;
    const label = t('ws.ct.ec.f.' + k);
    return (
      <Field key={k} label={label} hint={hint} testid={'ct-ec-f-' + k}>
        {kind === 'select'
          ? <Select aria-label={label} title={label} disabled={readOnly} value={cur} data-testid={'ct-ec-in-' + k} onChange={(e) => save('scheduleReq.' + k, e.target.value, label)}
            options={[...new Set([...opts, cur])].map((v) => ({ value: v, label: optLabel(k, v) }))} />
          : <Input key={String(cur) + own} aria-label={label} title={label} disabled={readOnly} type={kind} min={kind === 'number' ? 0 : undefined} defaultValue={own ? req[k] : ''} placeholder={String(defaults[k].value)} data-testid={'ct-ec-in-' + k}
            onBlur={(e) => { const v = e.target.value.trim(); if (v !== (own ? String(req[k]) : '')) save('scheduleReq.' + k, kind === 'number' && v !== '' ? Number(v) : v, label); }} />}
      </Field>
    );
  };

  const sum = m.error ? null : checkSummary([...m.auto, ...m.man]);
  return (
    <div data-testid="ct-ec" style={{ display: 'grid', gap: 12 }}>
      <div><h3 style={{ margin: 0 }}>{t('ws.ct.ec.title')}</h3><div className="c4-note">{t('ws.ct.ec.intro')}</div></div>
      {readOnly ? <div className="c4-note" role="status" data-testid="ct-ec-viewer">{t('ws.ct.ec.viewer')}</div> : null}
      {err ? <div className="c4-note c4-bad" role="alert" data-testid="ct-ec-err">{err}</div> : null}
      <Section title={t('ws.ct.ec.req_title')} meta={t('ws.ct.ec.req_meta')} pad testid="ct-ec-req">
        <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))' }}>{FIELDS.map(field)}</div>
      </Section>
      {m.error ? <div className="c4-note c4-bad" role="alert" data-testid="ct-ec-runerr">{t('ws.ct.ec.run_err', { e: m.error })}</div> : (
        <>
          <KpiBand cols={5} label={t('ws.ct.ec.kpis')} testid="ct-ec-kpis">
            {['pass', 'warn', 'fail', 'open'].map((k) => <KpiTile key={k} label={t('ws.ct.ec.res.' + k)} value={sum[k]} unit={t('ws.ct.ec.of_n', { n: sum.total })} tone={TONE[k]} testid={'ct-ec-sum-' + k} />)}
            <KpiTile label={t('ws.ct.ec.k_late')} value={m.sub.filter((s) => s.status === 'late').length} tone={m.sub.some((s) => s.status === 'late') ? 'bad' : undefined} testid="ct-ec-late" />
          </KpiBand>
          {!cpm ? <div className="c4-note" role="status" data-testid="ct-ec-nocpm">{t('ws.ct.ec.no_cpm')}</div> : null}
          <Section title={t('ws.ct.ec.auto_title')} meta={t('ws.ct.ec.auto_meta')} testid="ct-ec-auto">
            <Table label={t('ws.ct.ec.t_auto')} dense>
              <thead><tr><Th>{t('ws.ct.ec.c_id')}</Th><Th>{t('ws.ct.ec.c_clause')}</Th><Th>{t('ws.ct.ec.c_req')}</Th><Th>{t('ws.ct.ec.c_result')}</Th><Th>{t('ws.ct.ec.c_value')}</Th></tr></thead>
              <tbody>{m.auto.map((c) => <tr key={c.id} data-testid={'ct-ec-c-' + c.id}><td className="mono">{c.id}</td><td style={WRAP}>{c.clause}</td><td style={WRAP}>{c.req}</td><td>{res(c.result)}</td><td style={WRAP}>{c.value}</td></tr>)}</tbody>
            </Table>
          </Section>
          <Section title={t('ws.ct.ec.man_title')} meta={t('ws.ct.ec.man_meta')} testid="ct-ec-man">
            <Table label={t('ws.ct.ec.t_man')} dense>
              <thead><tr><Th>{t('ws.ct.ec.c_id')}</Th><Th>{t('ws.ct.ec.c_clause')}</Th><Th>{t('ws.ct.ec.c_req')}</Th><Th>{t('ws.ct.ec.c_result')}</Th><Th>{t('ws.ct.ec.c_evidence')}</Th><Th>{t('ws.ct.ec.c_act')}</Th></tr></thead>
              <tbody>{m.man.map((c) => (
                <tr key={c.id} data-testid={'ct-ec-c-' + c.id}><td className="mono">{c.id}</td><td style={WRAP}>{c.clause}</td><td style={WRAP}>{c.req}</td><td>{res(c.result)}</td>
                  <td style={WRAP}>{c.value}{c.ticked ? <div className="c4-note">{t('ws.ct.ec.ticked_by', { by: c.ticked.by, at: c.ticked.at })}</div> : null}</td>
                  <td style={WRAP}><div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    <label className="btn sm" title={t('ws.ct.ec.attach_tip', { id: c.id })} aria-disabled={readOnly}>{t('ws.ct.ec.attach')}
                      <input type="file" disabled={readOnly} style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }} aria-label={t('ws.ct.ec.attach_tip', { id: c.id })} data-testid={'ct-ec-attach-' + c.id}
                        onChange={(e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) attach(c.id, f); }} /></label>
                    <button type="button" className="btn sm" disabled={readOnly || !!c.ticked || !c.evidence.length} title={c.evidence.length ? t('ws.ct.ec.pass_tip', { id: c.id }) : t('ws.ct.ec.pass_need', { id: c.id })} onClick={() => tick(c.id)} data-testid={'ct-ec-pass-' + c.id}>{t('ws.ct.ec.pass')}</button>
                  </div></td></tr>))}</tbody>
            </Table>
          </Section>
          <Section title={t('ws.ct.ec.sub_title')} meta={dataDate ? t('ws.ct.ec.sub_meta', { d: dataDate }) : undefined} testid="ct-ec-sub">
            {!m.sub.length ? <div className="c4-note" role="status" data-testid="ct-ec-subnone">{t('ws.ct.ec.sub_none')}</div> : (
              <Table label={t('ws.ct.ec.sub_title')} dense>
                <thead><tr><Th>{t('ws.ct.ec.s_item')}</Th><Th>{t('ws.ct.ec.s_basis')}</Th><Th>{t('ws.ct.ec.s_due')}</Th><Th>{t('ws.ct.ec.s_status')}</Th><Th>{t('ws.ct.ec.c_act')}</Th></tr></thead>
                <tbody>{m.sub.map((s) => (
                  <tr key={s.id} data-testid={'ct-ec-sub-' + s.id}><td style={WRAP}>{s.label}</td><td style={WRAP}>{s.basis}</td><td>{s.due}</td>
                    <td><StatusPill tone={SUBTONE[s.status]}>{t('ws.ct.ec.s.' + s.status, { n: s.days })}</StatusPill></td>
                    <td style={WRAP}><button type="button" className="btn sm" disabled={readOnly || s.status === 'submitted' || s.status === 'approved'} title={t('ws.ct.ec.submit_tip', { id: s.id })} onClick={() => submit(s.id)} data-testid={'ct-ec-submit-' + s.id}>{t('ws.ct.ec.submit')}</button></td></tr>))}</tbody>
              </Table>
            )}
            <div className="c4-note">{t('ws.ct.ec.la_note')}</div>
          </Section>
        </>
      )}
    </div>
  );
}
