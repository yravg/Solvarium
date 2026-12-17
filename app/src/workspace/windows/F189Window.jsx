// F189 Contract (header tab "Contract" and workspace window). Six sections, each a lazy file under windows/contract/; the record is
// project.ext.F189 (CT01, analysis/contract/model.js). Nothing here edits the schedule.
import React from 'react';
import { Tabs } from '../../design/ui';
import { addStrings } from '../../i18n/index.js';
import S from '../../i18n/ws/contract.json' with { type: 'json' };
import { makeCtx } from './contract/useCt01.js';
import { bestEffort } from '../../util/safe.js';
import './contract/contract.css';
addStrings(S);

export const SECTIONS = ['agreement', 'milestones', 'exhibitA', 'exhibitC', 'exposure', 'notices'];
const LOAD = {
  agreement: React.lazy(() => import('./contract/Agreement.jsx')),
  milestones: React.lazy(() => import('./contract/Milestones.jsx')),
  exhibitA: React.lazy(() => import('./contract/ExhibitA.jsx')),
  exhibitC: React.lazy(() => import('./contract/ExhibitC.jsx')),
  exposure: React.lazy(() => import('./contract/Exposure.jsx')),
  notices: React.lazy(() => import('./contract/Notices.jsx')),
};

export default function F189Window({ api, props }) {
  const t = api.t, [sec, setSec] = React.useState(() => { try { return localStorage.getItem('ct.sec') || 'agreement'; } catch { return 'agreement'; } });
  const pick = (v) => { setSec(v); try { localStorage.setItem('ct.sec', v); } catch (e) { bestEffort('contract tab: storage blocked')(e); } };
  const ctx = makeCtx(api, pick), Sec = LOAD[sec] || LOAD.agreement;
  return (
    <div data-testid="f189" data-help="F189" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12, padding: props && props.page ? 16 : 12 }}>
      <div><h2 style={{ margin: 0 }}>{t('ws.ct.title')}</h2><div className="c4-note">{t('ws.ct.intro')}</div><details data-testid="ct-howto" style={{ marginTop: 6 }}><summary className="c4-note" style={{ cursor: "pointer" }}>{t('ws.ct.howto')}</summary><div className="c4-note">{t('ws.ct.howto_body')}</div></details></div>
      <div style={{ overflowX: "auto", minWidth: 0 }}><Tabs label={t('ws.ct.sections')} testid="f189-sections" value={sec} onChange={pick} items={SECTIONS.map(k => ({ value: k, label: t('ws.ct.s.' + k) }))} /></div>
      <div style={{ minWidth: 0 }}><React.Suspense fallback={<div className="ws-loading">{t('shell.tab_loading')}</div>}><Sec ctx={ctx} /></React.Suspense></div>
    </div>
  );
}
