// F-04: the "NPV cash-flow fields" dialog of F73 (PROJSETNPV). Draft state lives here; Apply hands the chosen COST codes back. Logic: logic/npvFields.js.
import React from 'react';
import * as NF from '../logic/npvFields.js';
import { Btn, Check, Chip, Err, money0 } from './c06kit.jsx';

export default function F73Fields({ t, components, settings, onApply, onClose, onCopy }) {
  // F-04 "Apply all field types" (settings.applyTypes): on, the fields are any {code, type}; off, the draft is the COST codes as it always was
  const [all, setAll] = React.useState(settings.applyTypes === true), [type, setType] = React.useState('COST');
  const [fields, setFields] = React.useState(() => settings.npv || []);
  const sel = fields.filter(f => f.type === 'COST').map(f => f.code), chosen = all ? fields : sel.map(code => ({ code, type: 'COST' }));
  const box = React.useRef(null);
  React.useEffect(() => { const el = box.current; if (el) el.focus(); }, []);
  const mode = all ? type : 'COST', cands = NF.candidates(components, mode);
  const draft = all ? { ...settings, npv: fields, applyTypes: true } : NF.withPicked(settings, sel);
  const pv = all ? NF.previewFields(components, draft, fields) : NF.preview(components, settings, sel), bad = NF.unknown(components, draft);
  const lines = all ? NF.fieldLines(fields) : NF.commandLines(sel);
  const toggle = (code, on) => setFields(list => NF.toggleField(list, mode, code, on));
  const stale = chosen.filter(f => f.type === mode && !cands.some(c => c.code === f.code)).map(f => f.code);
  return (
    <div className="c6-over" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="c6-dlg wide" role="dialog" aria-modal="true" aria-labelledby="f73-nf-title" tabIndex={-1} ref={box} data-testid="f73-nf"
        onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
        <div className="c6-head"><span className="c6-title" id="f73-nf-title">{t('ws.inv.nf_title')}</span><span className="c6-sub c6-mono">{'PROJSETNPV'}</span><span className="c6-grow" />
          <button type="button" className="c6-x" aria-label={t('ws.inv.nf_close')} onClick={onClose} data-testid="f73-nf-x">{'×'}</button></div>
        <div className="c6-dlg-body">
          <section className="c6-sec" aria-labelledby="f73-nf-h1"><h4 id="f73-nf-h1">{t('ws.inv.nf_type')}</h4>
            <ul className="c6-types" data-testid="f73-nf-types">
              {NF.fieldTypes(all).map(x => (
                <li key={x.type}><label className={'c6-ty' + (x.applied ? ' on' : ' off')} title={x.applied ? undefined : t('ws.inv.nf_off_tip', { type: x.type })}>
                  <input type="radio" name="f73-nf-type" checked={all ? x.type === type : x.applied} disabled={!x.applied} readOnly={!all} onChange={() => all && setType(x.type)} data-testid={'f73-nf-type-' + x.type} />
                  <span className="c6-mono tc">{x.type}</span><span className="tn">{t('ws.inv.nf_t_' + x.type.toLowerCase())}</span>
                  <Chip kind={x.applied ? 'good' : 'warn'}>{t(x.applied ? 'ws.inv.nf_applied' : 'ws.inv.nf_not_applied')}</Chip></label></li>))}
            </ul>
            <div role="group" aria-label={t('ws.inv.nf_all_label')} data-testid="f73-nf-all-box"><Check checked={all} onChange={setAll} label={t('ws.inv.nf_all_label')} testid="f73-nf-all" />
              <p className="c6-note">{t('ws.inv.nf_all_help')}</p></div>
            <p className="c6-note">{t(all ? 'ws.inv.nf_all_note' : 'ws.inv.nf_type_note')}</p></section>
          <section className="c6-sec" aria-labelledby="f73-nf-h2"><h4 id="f73-nf-h2">{t(all ? 'ws.inv.nf_fields' : 'ws.inv.nf_comps')}<span className="c6-sub">{all ? t('ws.inv.nf_comps_type', { type: mode }) : t('ws.inv.nf_comps_sub')}</span></h4>
            <table className="c6-tbl" data-testid="f73-nf-comps"><thead><tr><th><span className="sr-only">{t('ws.inv.nf_use')}</span></th><th>{t('ws.fin.code')}</th><th>{t('ws.inv.nf_name')}</th><th className="n">{t('ws.inv.nf_rate')}</th></tr></thead><tbody>
              {cands.map(c => (
                <tr key={c.code}><td><input type="checkbox" checked={NF.isOn(chosen, mode, c.code)} onChange={e => toggle(c.code, e.target.checked)} aria-label={t('ws.inv.nf_include', { name: c.all ? t('ws.inv.nf_every') : c.name })} data-testid={'f73-nf-pick-' + (mode === 'COST' ? '' : mode + '-') + c.code} /></td>
                  <td className="c6-mono"><b>{c.code}</b></td><td>{c.all ? t('ws.inv.nf_every') : c.name}</td><td className="n">{c.all ? '–' : (+c.rate || 0).toFixed(1)}</td></tr>))}
              {stale.map(code => (
                <tr key={code} className="err"><td><input type="checkbox" checked onChange={() => toggle(code, false)} aria-label={t('ws.inv.nf_include', { name: code })} data-testid={'f73-nf-pick-' + (mode === 'COST' ? '' : mode + '-') + code} /></td><td className="c6-mono"><b>{code}</b></td><td colSpan={2} className="c6-bad">{'–'}</td></tr>))}
            </tbody></table>
            {all && !cands.length ? <p className="c6-note" data-testid="f73-nf-notype">{t('ws.inv.nf_no_type', { type: mode })}</p> : null}
            <p className="c6-note" role="status" data-testid="f73-nf-none">{t(chosen.length ? 'ws.inv.nf_none' : 'ws.inv.nf_empty')}</p>
            <Err text={bad} testid="f73-nf-err" /></section>
          <section className="c6-sec" aria-labelledby="f73-nf-h3"><h4 id="f73-nf-h3">{t('ws.inv.nf_cmds')}</h4>
            <pre className="c6-code" tabIndex={0} data-testid="f73-nf-cmds">{lines.length ? lines.join('\n') : t('ws.inv.nf_empty')}</pre>
            <p className="c6-note">{t('ws.inv.nf_cmds_note')}</p></section>
          <section className="c6-sec" aria-labelledby="f73-nf-h4"><h4 id="f73-nf-h4">{t('ws.inv.nf_preview')}</h4>
            <table className="c6-tbl" data-testid="f73-nf-preview"><tbody>
              <tr><th scope="row">{t('ws.inv.nf_chosen', { n: pv.chosen.n })}</th><td className="n"><b data-testid="f73-nf-pv-chosen">{money0(pv.chosen.npv)}</b></td></tr>
              <tr><th scope="row">{t('ws.inv.nf_all', { n: pv.all.n })}</th><td className="n" data-testid="f73-nf-pv-all">{money0(pv.all.npv)}</td></tr>
              <tr className="sub"><th scope="row">{t('ws.inv.nf_opts')}</th><td className="c6-note">{pv.optionText}</td></tr></tbody></table></section>
        </div>
        <div className="c6-dlg-ft"><Btn kind="sm" onClick={() => onCopy(lines.join('\n'))} testid="f73-nf-copy">{t('ws.inv.copy')}</Btn><span className="c6-grow" />
          <Btn onClick={onClose} testid="f73-nf-cancel">{t('ws.inv.nf_cancel')}</Btn><Btn kind="primary" onClick={() => onApply(NF.withFields(settings, fields, all))} disabled={!!bad} testid="f73-nf-apply">{t('ws.inv.nf_apply')}</Btn></div>
      </div>
    </div>
  );
}
