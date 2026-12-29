import { useEffect, useMemo, useState } from 'react';
import type { ReactElement } from 'react';
import { createPortal } from 'react-dom';
import { tr, useLocale } from '../i18n/index.ts';
import { HELP_EVENT } from './open.js';
import { latestRelease, whatsNewDue } from './releases.js';
import { RELEASES } from './notes.ts';
import type { ReleaseEntry } from './notes.ts';
import ReleaseNotes from './ReleaseNotes.tsx';
import HelpTab from './HelpTab.tsx';
import type { HelpGuide } from './HelpTab.tsx';
import SupportForm from './SupportForm.tsx';
import { Pricing, Billing } from '../billing/BillingViews.jsx';
import LegalView from './LegalView.tsx';
import { loadLegal } from './legal.ts';
import type { LegalDocument } from './legal.ts';

interface PricingViewProps {
  legal?: readonly LegalDocument[];
  onLegal?: (id: string) => void;
  onBilling?: () => void;
}
const PricingView = Pricing as (props: PricingViewProps) => ReactElement | null;
const BillingView = Billing as () => ReactElement | null;
import legalSources from './legalSources.ts';
import { loadGuides, guideForTab } from './guides.js';
import guideSources from './guideSources.js';
import pkg from '../../package.json';
import './help-centre.css';

// Help overlay (M16): one modal for the help centre, release notes, support and legal pages.
// Opened with openHelp(view, section) from anywhere; bundled, so it works in the single-file build.
export const VERSION: string = pkg.version;

export type HelpViewKey = 'help' | 'notes' | 'support' | 'pricing' | 'billing' | 'legal';

interface HelpOpenState {
  view: HelpViewKey;
  section?: string | null;
}

interface HelpEventDetail {
  view?: string;
  section?: string | null;
}

export interface HelpHostProps {
  tab: string;
}

const VIEWS: ReadonlyArray<readonly [HelpViewKey, string]> = [
  ['help', 'help.help_centre'],
  ['notes', 'help.whats_new'],
  ['support', 'help.support'],
  ['pricing', 'billing.pricing'],
  ['billing', 'billing.billing'],
  ['legal', 'legal.legal'],
];

// 'import-xer#panel' → { guide, section }; no section → the guide of the current tab.
const helpTarget = (sec: string | null | undefined, tab: string): { guide?: string; section?: string } => {
  const [guide, section] = String(sec || '').split('#');
  return { guide: guide || (guideForTab(tab) as string | null) || undefined, section: section || undefined };
};

export default function HelpHost({ tab }: HelpHostProps): ReactElement {
  const locale = useLocale() as string;
  const guides = useMemo(() => loadGuides(guideSources, locale) as HelpGuide[], [locale]);
  const releases = RELEASES;
  const legal = useMemo(() => loadLegal(legalSources, locale), [locale]);
  const [open, setOpen] = useState<HelpOpenState | null>(null); // { view, section }
  const [notice, setNotice] = useState(false);
  useEffect(() => {
    const on = (e: Event): void => {
      const d = ((e as CustomEvent<HelpEventDetail>).detail) || {};
      const match = VIEWS.find(([k]) => k === d.view);
      setOpen({ view: match ? match[0] : VIEWS[0][0], section: d.section || null });
    };
    window.addEventListener(HELP_EVENT, on);
    if (whatsNewDue(VERSION)) setNotice(true);
    return () => window.removeEventListener(HELP_EVENT, on);
  }, []);
  useEffect(() => {
    if (!open) return undefined;
    const esc = (e: KeyboardEvent): void => { if (e.key === 'Escape') setOpen(null); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [!!open]);
  const latest = latestRelease(releases) as ReleaseEntry | null;
  const overlay = (
    <>
      {notice && !open ? (
        <div className="an" data-testid="whats-new" style={{ position: 'fixed', right: 18, bottom: 18, zIndex: 520, height: 'auto', width: 320, background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 10, boxShadow: 'var(--shadow-pop)', padding: '10px 14px', gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <b>{tr('help.whats_new_in', { version: VERSION })}</b>
            <div style={{ flexGrow: 1 }} />
            <button className="btn ghost sm" type="button" aria-label={tr('help.close')} onClick={() => setNotice(false)}>×</button>
          </div>
          <span className="cap">{latest && latest.sections[0] ? latest.sections[0].items.slice(0, 2).map((s) => s.replace(/`/g, '')).join(' · ').slice(0, 180) : ''}</span>
          <button className="btn sm" type="button" style={{ alignSelf: 'flex-start' }} onClick={() => { setNotice(false); setOpen({ view: 'notes' }); }}>{tr('help.read_release_notes')}</button>
        </div>
      ) : null}
      {open ? (
        <div data-testid="help-overlay" onClick={() => setOpen(null)} style={{ position: 'fixed', inset: 0, zIndex: 510, background: 'rgba(20,51,44,.45)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div className="an help-dialog" role="dialog" aria-modal="true" data-testid="help-dialog" onClick={(e) => e.stopPropagation()} style={{ width: 'min(920px, 94vw)', height: 'min(720px, 90vh)', background: 'var(--bg, #F2F2F2)', borderRadius: 12, border: '1px solid var(--line)', boxShadow: 'var(--shadow-pop)', overflow: 'hidden' }}>
            <div className="ph help-dialog-header">
              <b style={{ fontSize: 14 }}>Solvarium</b>
              <div className="seg">
                {VIEWS.map(([k, label]) => (
                  <button key={k} type="button" className={'pill' + (open.view === k ? ' on' : '')} onClick={() => setOpen({ view: k })} data-testid={'help-view-' + k}>{tr(label)}</button>
                ))}
              </div>
              <div style={{ flexGrow: 1 }} />
              <span className="mono cap">v{VERSION}</span>
              <button className="btn ghost sm" type="button" aria-label={tr('help.close')} onClick={() => setOpen(null)}>×</button>
            </div>
            <div className="an-body" style={{ padding: '12px 16px' }}>
              {open.view === 'help' ? <HelpTab guides={guides} {...helpTarget(open.section, tab)} /> : null}
              {open.view === 'support' ? <SupportForm version={VERSION} locale={locale} tab={tab} /> : null}
              {open.view === 'pricing' ? <PricingView legal={legal} onLegal={(id) => setOpen({ view: 'legal', section: id })} onBilling={() => setOpen({ view: 'billing' })} /> : null}
              {open.view === 'billing' ? <BillingView /> : null}
              {open.view === 'legal' ? <LegalView docs={legal} doc={open.section} onDoc={(id) => setOpen({ view: 'legal', section: id })} /> : null}
              {open.view === 'notes' ? <ReleaseNotes releases={releases} version={VERSION} /> : null}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
  return typeof document === 'undefined' ? overlay : createPortal(overlay, document.body);
}
