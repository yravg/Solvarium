// E-01: the screen a window shows when the edition on this device leaves it out.
import React from 'react';
import { tr } from '../../i18n/index.ts';
import { readEdition } from '../logic/editions.js';
import { EDITION_MATRIX } from '../logic/plansView.js';
import { G as RawG } from './glyphs.jsx';

const G = RawG as unknown as (props: { n: string; s?: number; cls?: string; style?: any }) => React.ReactElement | null;

export interface EditionLockedProps {
  feature: { id: string; name: string };
  lock: { flag: string; inc: string[] };
  api: { open: (id: string) => void; goTab: (tab: string) => void };
  close: () => void;
}

const COLS: ReadonlyArray<readonly [string, number]> = [['pro', 0], ['standard', 1], ['lite', 3]];

export default function EditionLocked({ feature, lock, api, close }: EditionLockedProps) {
  const cur = readEdition(typeof localStorage !== 'undefined' ? localStorage : null).edition;
  const ed = tr('ws.ed.tag_' + cur), inc = lock.inc.map((e) => tr('ws.ed.tag_' + e)).join(', ');
  const sub = tr('ws.ed.lk_sub', { ed: '\u0001', inc: '\u0002' }).split(/([\u0001\u0002])/).map((p, i) => (p === '\u0001' ? <b key={i}>{ed}</b> : p === '\u0002' ? <b key={i}>{inc}</b> : p));
  return (
    <div className="ws-lk" data-testid="ws-edition-locked" data-flag={lock.flag}>
      <section className="ws-lk-main" aria-labelledby={'lk-h-' + feature.id}>
        <div className="ws-lk-head">
          <span className="ws-lk-ico"><G n="lock" s={24} /></span>
          <div>
            <h3 id={'lk-h-' + feature.id}>{tr('ws.ed.lk_title', { f: feature.name })}</h3>
            <div className="ws-lk-sub">{sub}</div>
          </div>
        </div>
        <p>{tr('ws.ed.lk_body')}</p>
        <div className="ws-lk-note" role="note"><G n="info" s={14} /><span>{tr('ws.ed.lk_note')}</span></div>
        <div className="ws-lk-act">
          <button type="button" className="btn primary" data-testid="lk-compare" onClick={() => api.open('F37')}><G n="doc" s={13} />{tr('ws.ed.lk_compare')}</button>
          <button type="button" className="btn" data-testid="lk-key" onClick={() => api.open('F97')}><G n="key" s={13} />{tr('ws.ed.lk_key')}</button>
          <button type="button" className="btn ghost" data-testid="lk-back" onClick={() => { api.goTab('gantt'); close(); }}>{tr('ws.ed.lk_back')}</button>
        </div>
        <dl className="ws-lk-kv"><dt>{tr('ws.ed.lk_switch')}</dt><dd>{tr('ws.ed.lk_flag', { flag: lock.flag })}</dd><dt>{tr('ws.ed.lk_reads')}</dt><dd>{`featureOn(edition, '${lock.flag}') = false`}</dd></dl>
      </section>
      <section className="ws-lk-mx">
        <h4>{tr('ws.ed.lk_matrix')}</h4>
        <table aria-label={tr('ws.ed.lk_matrix_l')}>
          <thead><tr><th scope="col">{tr('ws.ed.lk_feature')}</th>
            {COLS.map(([e]) => <th scope="col" key={e} className={e === cur ? 'me' : ''}>{tr('ws.ed.tag_' + e)}{e === cur ? <><br /><span className="ws-lk-chip">{tr('ws.ed.lk_yours')}</span></> : null}</th>)}
          </tr></thead>
          <tbody>
            {(EDITION_MATRIX as Array<{ id: string; flags: boolean[] }>).map((r) => (
              <tr key={r.id} className={r.id === lock.flag ? 'sel' : ''}>
                <th scope="row">{tr('ws.ed.row_' + r.id)}</th>
                {COLS.map(([e, c]) => <td key={e} className={e === cur ? 'me' : ''}>{r.flags[c] ? tr('ws.ed.lk_yes') : <b>{tr('ws.ed.lk_no')}</b>}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
        <p>{tr('ws.ed.lk_mnote')}</p>
      </section>
    </div>
  );
}
