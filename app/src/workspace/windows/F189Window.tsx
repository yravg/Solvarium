// F189 Contract (header tab "Contract" and workspace window). Six sections, each a lazy file under windows/contract/; the record is
// project.ext.F189 (CT01, analysis/contract/model.ts). Nothing here edits the schedule.
import React, { useState, lazy, Suspense } from 'react';
import type { ReactElement } from 'react';
import { Tabs } from '../../design/ui';
import { addStrings } from '../../i18n/index.js';
import S from '../../i18n/ws/contract.json' with { type: 'json' };
import { makeCtx } from './contract/useCt01.ts';
import type { Ct01ApiLike, Ct01Context } from './contract/useCt01.ts';
import { bestEffort } from '../../util/safe.js';
import './contract/contract.css';
addStrings(S);

export type ContractSectionKey = 'agreement' | 'milestones' | 'exhibitA' | 'exhibitC' | 'exposure' | 'notices';

export const SECTIONS: ContractSectionKey[] = ['agreement', 'milestones', 'exhibitA', 'exhibitC', 'exposure', 'notices'];

type SectionComp = (props: { ctx: Ct01Context }) => ReactElement | null;

const LOAD: Record<ContractSectionKey, SectionComp> = {
  agreement: lazy(() => import('./contract/Agreement.tsx') as Promise<{ default: SectionComp }>),
  milestones: lazy(() => import('./contract/Milestones.tsx') as Promise<{ default: SectionComp }>),
  exhibitA: lazy(() => import('./contract/ExhibitA.tsx') as Promise<{ default: SectionComp }>),
  exhibitC: lazy(() => import('./contract/ExhibitC.tsx') as Promise<{ default: SectionComp }>),
  exposure: lazy(() => import('./contract/Exposure.tsx') as Promise<{ default: SectionComp }>),
  notices: lazy(() => import('./contract/Notices.tsx') as Promise<{ default: SectionComp }>),
};

export interface F189WindowProps {
  api: Ct01ApiLike;
  props?: { page?: boolean };
}

export default function F189Window({ api, props }: F189WindowProps) {
  const t = api.t;
  const [sec, setSec] = useState<string>(() => { try { return localStorage.getItem('ct.sec') || 'agreement'; } catch { return 'agreement'; } });
  const pick = (v: string) => { setSec(v); try { localStorage.setItem('ct.sec', v); } catch (e) { bestEffort('contract tab: storage blocked')(e); } };
  const ctx = makeCtx(api, pick);
  const Sec = LOAD[sec as ContractSectionKey] || LOAD.agreement;
  return (
    <div data-testid="f189" data-help="F189" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12, padding: props && props.page ? 16 : 12 }}>
      <div><h2 style={{ margin: 0 }}>{t('ws.ct.title')}</h2><div className="c4-note">{t('ws.ct.intro')}</div><details data-testid="ct-howto" style={{ marginTop: 6 }}><summary className="c4-note" style={{ cursor: 'pointer' }}>{t('ws.ct.howto')}</summary><div className="c4-note">{t('ws.ct.howto_body')}</div></details></div>
      <div style={{ overflowX: 'auto', minWidth: 0 }}><Tabs label={t('ws.ct.sections')} testid="f189-sections" value={sec} onChange={pick} items={SECTIONS.map((k) => ({ value: k, label: t('ws.ct.s.' + k) }))} /></div>
      <div style={{ minWidth: 0 }}><Suspense fallback={<div className="ws-loading">{t('shell.tab_loading')}</div>}><Sec ctx={ctx} /></Suspense></div>
    </div>
  );
}
