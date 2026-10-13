// F-04: the "NPV cash-flow fields" dialog of F73 (PROJSETNPV). Draft state lives here; Apply hands the chosen COST codes back. Logic: logic/npvFields.js.
import React from 'react';
import * as NF from '../logic/npvFields.js';
import { Btn, Chip, Err, money0 } from './c06kit.jsx';

export default function F73Fields({ t, components, settings, onApply, onClose, onCopy }) {
  const [sel, setSel] = React.useState(() => NF.picked(settings));
  const box = React.useRef(null);
  React.useEffect(() => { const el = box.current; if (el) el.focus(); }, []);
  const draft = NF.withPicked(settings, sel), pv = NF.preview(components, settings, sel), bad = NF.unknown(components, draft), lines = NF.commandLines(sel);
  const toggle = (code, on) => setSel(list => (on ? [...list, code] : list.filter(c => c !== code)));
  return (
    <div className="c6-over" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="c6-dlg" role="dialog" aria-modal="true" aria-labelledby="f73-nf-title" tabIndex={-1} ref={box} data-testid="f73-nf"
        onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
        <div className="c6-head"><span className="c6-title" id="f73-nf-title">{t('ws.inv.nf_title')}</span><span className="c6-sub c6-mono">{'PROJSETNPV'}</span><span className="c6-grow" />
          <button type="button" className="c6-x" aria-label={t('ws.inv.nf_close')} onClick={onClose} data-testid="f73-nf-x">{'×'}</button></div>
        <div className="c6-dlg-body">
          <section className="c6-sec" aria-labelledby="f73-nf-h1"><h4 id="f73-nf-h1">{t('ws.inv.nf_type')}</h4>
            <ul className="c6-types" data-testid="f73-nf-types">
              {NF.FIELD_TYPES.map(x => (
                <li key={x.type}><label className={'c6-ty' + (x.applied ? ' on' : ' off')} title={x.applied ? undefined : t('ws.inv.nf_off_tip', { type: x.type })}>
                  <input type="radio" name="f73-nf-type" checked={x.applied} disabled={!x.applied} readOnly onChange={() => {}} data-testid={'f73-nf-type-' + x.type} />
                  <span className="c6-mono tc">{x.type}</span><span className="tn">{t('ws.inv.nf_t_' + x.type.toLowerCase())}</span>
                  <Chip kind={x.applied ? 'good' : 'warn'}>{t(x.applied ? 'ws.inv.nf_applied' : 'ws.inv.nf_not_applied')}</Chip></label></li>))}
            </ul>
            <p className="c6-note">{t('ws.inv.nf_type_note')}</p></section>
          <section className="c6-sec" aria-labelledby="f73-nf-h2"><h4 id="f73-nf-h2">{t('ws.inv.nf_comps')}<span className="c6-sub">{t('ws.inv.nf_comps_sub')}</span></h4>
            <table className="c6-tbl" data-testid="f73-nf-comps"><thead><tr><th><span className="sr-only">{t('ws.inv.nf_use')}</span></th><th>{t('ws.fin.code')}</th><th>{t('ws.inv.nf_name')}</th><th className="n">{t('ws.inv.nf_rate')}</th></tr></thead><tbody>
              {components.map(c => (
                <tr key={c.code}><td><input type="checkbox" checked={sel.includes(c.code)} onChange={e => toggle(c.code, e.target.checked)} aria-label={t('ws.inv.nf_include', { name: c.name })} data-testid={'f73-nf-pick-' + c.code} /></td>
                  <td className="c6-mono"><b>{c.code}</b></td><td>{c.name}</td><td className="n">{(+c.rate || 0).toFixed(1)}</td></tr>))}
              {sel.filter(code => !components.some(c => c.code === code)).map(code => (
                <tr key={code} className="err"><td><input type="checkbox" checked onChange={() => toggle(code, false)} aria-label={t('ws.inv.nf_include', { name: code })} data-testid={'f73-nf-pick-' + code} /></td><td className="c6-mono"><b>{code}</b></td><td colSpan={2} className="c6-bad">{'–'}</td></tr>))}
            </tbody></table>
            <p className="c6-note" role="status" data-testid="f73-nf-none">{t(sel.length ? 'ws.inv.nf_none' : 'ws.inv.nf_empty')}</p>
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
          <Btn onClick={onClose} testid="f73-nf-cancel">{t('ws.inv.nf_cancel')}</Btn><Btn kind="primary" onClick={() => onApply(sel)} disabled={!!bad} testid="f73-nf-apply">{t('ws.inv.nf_apply')}</Btn></div>
      </div>
    </div>
  );
}
