// AI schedule builder chat (T-61-12..14). Logic lives in agent/scheduleBuilder.js; this screen only
// renders the questions, the summary and the preview. `b` (from App, may be empty):
//   chat(system, messages) → Promise<{ text, toolArgs }> | null   the configured model, null = none set up
//   modelName, templates: [{ key, label, onClick }], canVersion, onOpen(result, mode, lang) → Promise
import React, { useState, lazy, Suspense } from 'react';
import * as E from '../engine/engine.js';
import { scheduleApi } from '../agent/scheduleApi.js';
import { STEPS, DETAILS, startBuilder, stepKey, atSummary, answerStep, skipStep, editStep, summaryRows, columnsFor, generate, problemText, changeCount, trIn } from '../agent/scheduleBuilder.js';

const mono = "var(--font-mono)";
const bubble = (me) => ({ alignSelf: me ? 'flex-end' : 'flex-start', maxWidth: '80%', padding: '7px 11px', borderRadius: 10, fontSize: 12.5, lineHeight: 1.45, background: me ? 'var(--ok)' : 'var(--surface)', color: me ? 'var(--on-ink)' : 'var(--text)', border: me ? 'none' : '1px solid var(--line)' });
const btn = { fontSize: 12, padding: '5px 12px', borderRadius: 6, border: '1px solid var(--line-2)', background: 'var(--surface)', color: 'var(--text)', cursor: 'pointer' };
const primary = { ...btn, background: 'var(--ok)', borderColor: 'var(--ok)', color: 'var(--on-ink)', fontWeight: 600 };
const link = { border: 'none', background: 'none', color: 'var(--ok-ink)', textDecoration: 'underline', cursor: 'pointer', fontSize: 11.5, padding: 0 };
const th = { textAlign: 'left', padding: '4px 8px', fontFamily: mono, fontSize: 10, letterSpacing: '.06em', color: 'var(--muted)', borderBottom: '1px solid var(--line)' };
const td = { padding: '4px 8px', borderBottom: '1px solid var(--line)', fontSize: 12, verticalAlign: 'top' };
const savedLang = () => { try { return localStorage.getItem('schedmate_locale') === 'id' ? 'id' : 'en'; } catch { return 'en'; } };
const today = () => new Date().toISOString().slice(0, 10);
const list = (xs, f) => (xs || []).map(f).join(', ');
const TemplatePicker = lazy(() => import('./TemplatePicker.jsx')); // GEN-006: loaded when the planner asks for a template

export default function ScheduleBuilder({ b = {}, onClose, describe = '' }) {
  const [st, setSt] = useState(() => (describe ? answerStep(startBuilder(savedLang()), describe) : startBuilder(savedLang()))); // from chat: the request is the description
  const [draft, setDraft] = useState('');
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [sample, setSample] = useState(false);
  const [tpl, setTpl] = useState(false);
  const t = (k, v) => trIn(st.lang, k, v);
  const key = stepKey(st);
  const answered = STEPS.slice(0, st.editing ? STEPS.length : st.step).filter(k => k in st.answers);

  const send = (val) => { setSt(s => answerStep(s, val)); setDraft(''); setRes(null); };
  const skip = () => { setSt(skipStep); setDraft(''); setRes(null); };
  const edit = (k) => { setSt(s => editStep(s, k)); setDraft(k === 'detail' ? '' : st.answers[k] || ''); setRes(null); };
  const run = async (useSample) => {
    setBusy(true); setErr(''); setSample(!!useSample);
    try { setRes(await generate({ schedule: scheduleApi({ E }), answers: st.answers, lang: st.lang, chat: useSample ? null : b.chat, modelId: b.modelName || '', today: today() })); }
    catch (e) { setErr(t('builder.error', { msg: e.message })); }
    finally { setBusy(false); }
  };
  const pickPdf = async (e) => { // GEN-001: the PDF's text becomes the description; the reader loads now, not with the app
    const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return;
    try { const { pdfToText } = await import('../io/pdfText.js'); const r = await pdfToText(await f.arrayBuffer()); send(r.text); }
    catch (er) { setErr(t('builder.pdf_error', { msg: er.message })); }
  };
  const open = async (mode) => { setBusy(true); try { await b.onOpen(res, mode, st.lang); onClose(); } catch (e) { setErr(e.message); setBusy(false); } };

  return (
    <div data-testid="schedule-builder" style={{ position: 'absolute', inset: 0, zIndex: 60, background: 'var(--card)', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', borderBottom: '1px solid var(--line)', flex: 'none' }}>
        <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--text)' }}>{t('builder.title')}</span>
        <div style={{ flex: 1 }} />
        <button type="button" style={btn} onClick={() => { setTpl(x => !x); setRes(null); setErr(''); }} data-testid="builder-template">{t(tpl ? 'builder.template_back' : 'builder.template')}</button>
        <button type="button" style={btn} onClick={onClose} data-testid="builder-close">{t('builder.close')}</button>
      </div>
      <div style={{ flex: 1, overflowY: 'auto', padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 8 }}>
        {tpl ? <Suspense fallback={null}><TemplatePicker t={t} lang={st.lang} onResult={setRes} /></Suspense> : null}
        {!tpl && answered.map(k => (
          <React.Fragment key={k}>
            <div style={bubble(false)}>{t('builder.q_' + k)}</div>
            <div style={bubble(true)}>{summaryRows(st).find(r => r.key === k).value}</div>
          </React.Fragment>
        ))}
        {tpl ? null : !atSummary(st) ? (
          <div style={bubble(false)} data-testid={'builder-q-' + key}>{t('builder.q_' + key)}</div>
        ) : (
          <div style={{ ...bubble(false), maxWidth: '100%', width: '100%' }} data-testid="builder-summary">
            <div style={{ fontWeight: 700, marginBottom: 4 }}>{t('builder.summary')}</div>
            <div style={{ fontSize: 11.5, color: 'var(--muted)', marginBottom: 6 }}>{t('builder.summary_hint')}</div>
            <table style={{ borderCollapse: 'collapse', width: '100%' }}><tbody>
              {summaryRows(st).map(r => (
                <tr key={r.key}>
                  <td style={{ ...td, color: 'var(--muted)', width: 140 }}>{r.label}</td>
                  <td style={{ ...td, color: r.given ? 'var(--text)' : 'var(--muted)', fontStyle: r.given ? 'normal' : 'italic' }}>{r.value}</td>
                  <td style={{ ...td, width: 50 }}><button type="button" style={link} onClick={() => edit(r.edit)} data-testid={'builder-edit-' + r.key}>{t('builder.edit')}</button></td>
                </tr>
              ))}
            </tbody></table>
            <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap', alignItems: 'center' }}>
              {b.chat ? <button type="button" style={primary} disabled={busy} onClick={() => run(false)} data-testid="builder-generate">{res && !sample ? t('builder.regenerate') : t('builder.generate')}</button> : null}
              <button type="button" style={b.chat ? btn : primary} disabled={busy} onClick={() => run(true)} data-testid="builder-sample">{t('builder.sample')}</button>
              {busy && !sample ? <span style={{ fontSize: 11.5, color: 'var(--muted)' }} data-testid="builder-progress">{t('builder.generating', { model: b.modelName || '' })}</span> : null}
            </div>
            {!b.chat ? (
              <div style={{ marginTop: 10, fontSize: 12 }} data-testid="builder-no-model">
                {t('builder.no_model')}
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                  {(b.templates || []).map(x => <button key={x.key} type="button" style={btn} onClick={x.onClick}>{x.label}</button>)}
                </div>
              </div>
            ) : null}
          </div>
        )}
        {err ? <div style={{ ...bubble(false), borderColor: 'var(--bad)', color: '#A83A22' }}>{err}</div> : null}
        {res ? <Preview res={res} detail={st.answers.detail} t={t} lang={st.lang} b={b} busy={busy} open={open} modelName={sample ? '' : b.modelName} /> : null}
      </div>
      {!tpl && !atSummary(st) ? (
        <div style={{ borderTop: '1px solid var(--line)', padding: '10px 14px', display: 'flex', gap: 8, alignItems: 'center', flex: 'none', flexWrap: 'wrap' }}>
          {key === 'detail' ? DETAILS.map(d => (
            <button key={d} type="button" style={st.answers.detail === d ? primary : btn} onClick={() => send(d)} data-testid={'builder-detail-' + d}>{t('builder.detail_' + d)}</button>
          )) : (
            <>
              <input value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && draft.trim()) send(draft); }}
                type={key === 'start' ? 'date' : 'text'} aria-label={t('builder.label_' + key)} data-testid="builder-input"
                style={{ flex: 1, minWidth: 160, fontSize: 13, padding: '6px 10px', borderRadius: 6, border: '1px solid var(--line-2)', background: 'var(--surface)' }} />
              <button type="button" style={primary} disabled={!draft.trim()} onClick={() => send(draft)} data-testid="builder-send">{t('builder.send')}</button>
              {key !== 'describe' ? <button type="button" style={btn} onClick={skip} data-testid="builder-skip">{t('builder.skip')}</button> : <label style={btn} data-testid="builder-pdf-label">{t('builder.pdf')}<input type="file" hidden accept=".pdf,application/pdf" onChange={pickPdf} data-testid="builder-pdf" /></label>}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}

function Preview({ res, detail, t, lang, b, busy, open, modelName }) {
  if (!res.spec) return <Problems res={res} t={t} lang={lang} />;
  const cols = columnsFor(detail), acts = res.spec.activities;
  const wbs = [...new Set(acts.map(a => a.wbs || '—'))];
  const cell = {
    id: a => a.id, name: a => a.name, dur: a => a.dur, preds: a => (a.preds || []).map(p => p.id || p).join(', '),
    resources: a => list(a.resources, r => r.name + ' ×' + r.qty), materials: a => list(a.materials, m => m.name + ' ' + m.qty + ' ' + (m.unit || '')),
    cost: a => (a.cost != null ? Number(a.cost).toLocaleString('en-US') : ''),
  };
  const ok = !res.problems.length;
  return (
    <div style={{ ...bubble(false), maxWidth: '100%', width: '100%' }} data-testid="builder-preview">
      <div style={{ display: 'flex', gap: 10, alignItems: 'baseline', flexWrap: 'wrap' }}>
        <b>{t('builder.preview')}</b><span>{res.spec.name}</span>{res.project ? <b data-testid="builder-edits">{t('builder.edits', { n: changeCount(res.project) })}</b> : null}
        <span style={{ fontSize: 11, color: '#636363' }}>{res.source === 'template' ? t('builder.source_template') : modelName ? t('builder.source_model', { model: modelName }) : t('builder.source_sample')}</span>
        <div style={{ flex: 1 }} />
        {res.finish ? <span data-testid="builder-finish" style={{ fontFamily: mono, fontSize: 11.5 }}>{t('builder.planned_finish', { date: res.finish })}</span> : null}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(140px,200px) 1fr', gap: 12, marginTop: 8 }}>
        <div data-testid="builder-wbs">
          <div style={th}>{t('builder.wbs_tree')}</div>
          <ul style={{ margin: '4px 0', paddingLeft: 16, fontSize: 12 }}>
            {wbs.map(w => <li key={w}>{w}<ul style={{ paddingLeft: 14, color: '#636363' }}>{acts.filter(a => (a.wbs || '—') === w).map(a => <li key={a.id}>{a.id} {a.name}</li>)}</ul></li>)}
          </ul>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ borderCollapse: 'collapse', width: '100%' }} data-testid="builder-table">
            <thead><tr>{cols.map(c => <th key={c} style={th} data-col={c}>{t('builder.col_' + c)}</th>)}</tr></thead>
            <tbody>{acts.map(a => <tr key={a.id}>{cols.map(c => <td key={c} style={td}>{cell[c](a)}</td>)}</tr>)}</tbody>
          </table>
        </div>
      </div>
      <Problems res={res} t={t} lang={lang} />
      {res.diffText ? <pre data-testid="builder-diffs" style={{ margin: '8px 0 0', fontSize: 12, whiteSpace: 'pre-wrap', fontFamily: mono }}>{res.diffText}</pre> : null}
      {b.onOpen ? (
        <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
          <button type="button" style={ok ? primary : btn} disabled={!ok || busy} onClick={() => open('new')} data-testid="builder-open-new">{t('builder.open_new')}</button>
          {b.canVersion ? <button type="button" style={btn} disabled={!ok || busy} onClick={() => open('version')} data-testid="builder-open-version">{t('builder.open_version')}</button> : null}
        </div>
      ) : null}
    </div>
  );
}

function Problems({ res, t, lang }) {
  if (!res.problems.length) return null;
  return (
    <div data-testid="builder-problems" style={{ marginTop: 8, padding: '8px 10px', borderRadius: 6, background: 'var(--bad-soft)', border: '1px solid #E8B4A6', color: '#A83A22', fontSize: 12 }}>
      <div style={{ fontWeight: 600 }}>{t('builder.problems')}</div>
      <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{res.problems.map((p, i) => <li key={i}>{problemText(lang, p)}</li>)}</ul>
    </div>
  );
}
