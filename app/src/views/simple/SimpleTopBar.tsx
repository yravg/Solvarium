import { useEffect, useRef, useState } from 'react';
import type { MouseEvent } from 'react';
import { tr, useLocale } from '../../i18n/index.js';
import { SIMPLE_DEMOS } from '../../data/demoEpciTi.ts';
import { SIMPLE_BLUEPRINTS, SIMPLE_WORKFLOWS } from '../../data/simpleBlueprints.js';
import { L } from './simpleLabels.ts';
import { openHelp } from '../../help/open.js';
import { openGlossaryDrawer } from '../../help/plannerGlossaryCore.js';
import { GUIDED_TOURS, tourTitle, tourSubtitle } from '../../onboarding/guidedTours.ts';
import { reopenPlannerWelcome, setChecklistOpen, startGuidedTour } from '../../onboarding/plannerOnboarding.js';
import { useUnseen } from '../../onboarding/UpdatesTour.jsx';
import OfficialUpdatesShowcase from '../OfficialUpdatesShowcase.tsx';
import { ProjectHeaderActions } from '../ProjectSwitcher.jsx';
import { activeProjectId, isPartHidden, useMemberHidden } from '../../workspace/logic/memberHidden.js';
import CollabPresenceBar from './CollabPresenceBar.tsx';

export interface SimpleTopBarProps {
  app: any;
  pv: any;
  kpis: any;
  projectName: string;
  engineLabel: string;
  snapshots: any[];
  onLoadDemo: (key: string) => void;
  onImportFile: (file: File) => void;
  onNewProject: () => void;
  onRenameProject: (name: string) => void;
  onSaveSnapshot: () => void;
  onRestoreSnapshot: (snap: any) => void;
  onSetBaseline: () => void;
  onClearBaseline: () => void;
  onUndo: () => void;
  onRedo: () => void;
  undoCount: number;
  redoCount: number;
  onToast: (msg: string) => void;
  onWorkflowJump?: (id: string) => void;
  onOpenHome?: () => void;
  collab?: any;
}

type PopKind = 'proj' | 'wf' | 'bl' | 'wn' | 'help' | null;

export default function SimpleTopBar({
  app, pv, kpis, projectName, engineLabel, snapshots,
  onLoadDemo, onImportFile, onNewProject, onRenameProject,
  onSaveSnapshot, onRestoreSnapshot, onSetBaseline, onClearBaseline,
  onUndo, onRedo, undoCount, redoCount, onToast, onWorkflowJump, onOpenHome, collab,
}: SimpleTopBarProps) {
  useLocale();
  const unseen = useUnseen();
  const hidden = useMemberHidden();
  const hideExport = isPartHidden('export', activeProjectId(app) as any, hidden);
  const [pop, setPop] = useState<PopKind>(null);
  const [popPos, setPopPos] = useState({ top: 46, left: 12 });
  const [renaming, setRenaming] = useState(false);
  const [renameVal, setRenameVal] = useState(projectName);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!pop) return undefined;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setPop(null); };
    const onDown = (e: globalThis.MouseEvent) => { const tgt = e.target as Element | null; if (!tgt || !tgt.closest || !tgt.closest('.smw-pop, .smw-top')) setPop(null); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', onDown); };
  }, [pop]);

  const togglePop = (name: Exclude<PopKind, null>, e: MouseEvent<HTMLButtonElement>) => {
    if (pop === name) { setPop(null); return; }
    const r = e.currentTarget.getBoundingClientRect();
    setPopPos({ top: Math.min(window.innerHeight - 360, r.bottom + 4), left: Math.min(window.innerWidth - 340, Math.max(8, r.left)) });
    setPop(name);
  };

  const commitRename = () => {
    const t = String(renameVal || '').trim();
    if (t) onRenameProject(t);
    setRenaming(false);
  };

  return (
    <div data-screen="S01">
      <div className="smw-top">
        <span className="smw-brand"><span className="smw-logo">S</span>{L.brand}</span>

        <button
          type="button"
          className={'smw-btn' + (pop === 'proj' ? ' on' : '')}
          data-testid="smw-project-btn"
          data-feature="SMW01"
          onClick={(e) => togglePop('proj', e)}
        >
          {`${projectName} · DD ${kpis.ddISO} ▾`}
        </button>

        <ProjectHeaderActions pv={pv} hideExport={hideExport} compact />

        <div className="smw-seg" role="group" aria-label={L.modeAria} data-testid="simple-switch">
          <button type="button" className="on" data-testid="simple-switch-simple" data-feature="SMW36" aria-pressed="true" onClick={() => app.simpleSet(true)}>{L.simple}</button>
          <button type="button" data-testid="simple-switch-full" data-feature="SMW36" aria-pressed="false" onClick={() => app.simpleSet(false)}>{L.full}</button>
        </div>

        <button
          type="button"
          className={'smw-btn' + (pop === 'wf' ? ' on' : '')}
          data-testid="smw-workflows-menu"
          data-feature="SMW43"
          onClick={(e) => togglePop('wf', e)}
        >
          {L.wfBtn}
        </button>

        <input
          ref={fileRef}
          type="file"
          accept=".slv,.yrm,.sprj,.xer,.xml,.p6xml,.xlsx,.xls,.csv,.ifc"
          style={{ display: 'none' }}
          data-testid="smw-import-input"
          onChange={(e) => {
            const f = e.target.files && e.target.files[0];
            if (f) onImportFile(f);
            e.target.value = '';
          }}
        />
        <button type="button" className="smw-btn" data-testid="smw-import-btn" data-feature="SMW03" onClick={() => fileRef.current && fileRef.current.click()}>
          {L.imp}
        </button>
        <button type="button" className="smw-btn" data-testid="smw-new-btn" data-feature="SMW04" onClick={onNewProject}>
          {L.newProj}
        </button>
        <button type="button" className="smw-btn" data-testid="smw-snapshot-btn" data-feature="SMW04" onClick={onSaveSnapshot}>
          {`${L.snap} (${snapshots.length})`}
        </button>
        <button
          type="button"
          className={'smw-btn' + (pop === 'bl' ? ' on' : '')}
          data-testid="smw-baseline-btn"
          data-feature="SMW05"
          onClick={(e) => togglePop('bl', e)}
        >
          {`${L.bl} ${kpis.blFinishISO !== '—' ? L.blActive : ''} ▾`}
        </button>

        <CollabPresenceBar collab={collab} compact />

        <span style={{ marginLeft: 'auto', display: 'inline-flex', gap: 4 }}>
          <button type="button" className="smw-btn" data-testid="smw-undo-btn" data-feature="SMW06" disabled={undoCount <= 0} onClick={onUndo} title={L.undoTip}>
            {undoCount > 0 ? `${L.undo} (${undoCount})` : L.undo}
          </button>
          <button type="button" className="smw-btn" data-testid="smw-redo-btn" data-feature="SMW06" disabled={redoCount <= 0} onClick={onRedo} title={L.redoTip}>
            {redoCount > 0 ? `${L.redo} (${redoCount})` : L.redo}
          </button>
          <button
            type="button"
            className={'smw-btn' + (pop === 'wn' ? ' on' : '') + (unseen > 0 ? ' pri' : '')}
            data-testid="smw-whatsnew-btn"
            title={unseen > 0 ? tr('ws.wn.hdr_btn_tip', { n: unseen }) : tr('ws.wn.hdr_btn_tip_clean')}
            aria-expanded={pop === 'wn' ? 'true' : 'false'}
            onClick={(e) => togglePop('wn', e)}
          >
            {unseen > 0 ? `${L.whatsNewBtn} (${unseen})` : L.whatsNewBtn}
          </button>
          <button
            type="button"
            className={'smw-btn' + (pop === 'help' ? ' on' : '')}
            data-testid="planner-help-trigger"
            title={tr('ws.ph.menu_help_btn_tip')}
            aria-label={tr('ws.ph.menu_help_btn_aria')}
            aria-haspopup="menu"
            aria-expanded={pop === 'help' ? 'true' : 'false'}
            onClick={(e) => togglePop('help', e)}
          >
            {tr('ws.ph.menu_help_btn')}
          </button>
        </span>
      </div>

      <div className="smw-health" data-testid="smw-health-strip" data-feature="SMW06">
        <span>{L.finish} <b data-testid="smw-health-finish">{kpis.finishISO}</b>{kpis.varianceDays != null ? ` (${kpis.varianceDays > 0 ? '+' : ''}${kpis.varianceDays}d vs BL)` : ` (${kpis.makespanWd} wd)`}</span>
        <span>{L.critical} <b data-testid="smw-health-crit">{kpis.critical}</b> / {kpis.total}</span>
        <span>{L.overloads} <span className={'smw-pill ' + (kpis.overloads > 0 ? 'bad' : 'ok')} data-testid="smw-health-over">{kpis.overloads}</span></span>
        <span>{L.dd} <b>{kpis.ddISO}</b></span>
        <span className="smw-pill ok" data-testid="smw-engine-badge">{engineLabel}</span>
      </div>

      {pop === 'proj' ? (
        <div className="smw-pop" style={{ top: popPos.top, left: popPos.left }} data-testid="smw-project-pop" data-feature="SMW01">
          <div className="smw-pop-title">{L.switchTitle}</div>
          {SIMPLE_BLUEPRINTS.map((bp: any) => (
            <button
              key={bp.key}
              type="button"
              className="smw-pop-item"
              data-testid={'smw-demo-' + bp.key}
              data-feature="SMW38"
              onClick={() => { setPop(null); onLoadDemo(bp.key); }}
            >
              <span><b>{bp.name}</b> · <span className="smw-pill acc">{bp.tag}</span></span>
              <small>{bp.desc}</small>
            </button>
          ))}
          {SIMPLE_DEMOS.filter((d: any) => !SIMPLE_BLUEPRINTS.some((b: any) => b.key === d.key)).map((d: any) => (
            <button
              key={d.key}
              type="button"
              className="smw-pop-item"
              data-testid={'smw-demo-' + d.key}
              data-feature="SMW02"
              onClick={() => { setPop(null); onLoadDemo(d.key); }}
            >
              <span><b>{d.name}</b> · <span className="smw-pill acc">{d.tag}</span></span>
              <small>{d.desc}</small>
            </button>
          ))}
          <button type="button" className="smw-pop-item" data-testid="smw-demo-sample" onClick={() => { setPop(null); app.simpleSampleOpen(); }}>
            <span><b>{L.sampleName}</b> · <span className="smw-pill acc">{L.sampleTag}</span></span>
            <small>{L.sampleDesc}</small>
          </button>

          {snapshots.length > 0 ? (
            <>
              <div className="smw-pop-title">{L.savedSnaps}</div>
              {snapshots.slice(0, 4).map((sn, idx) => (
                <button
                  key={sn.id}
                  type="button"
                  className="smw-pop-item"
                  data-testid={'smw-pop-snap-' + idx}
                  data-feature="SMW42"
                  onClick={() => { setPop(null); onRestoreSnapshot(sn); }}
                >
                  <span><b>{sn.label}</b></span>
                  <small>{`${sn.when} · ${sn.acts} ${L.actsWord}`}</small>
                </button>
              ))}
            </>
          ) : null}

          <div style={{ display: 'flex', gap: 6, paddingTop: 4, borderTop: '1px solid var(--line)' }}>
            {renaming ? (
              <>
                <input className="smw-input" style={{ flex: 1 }} value={renameVal} aria-label={L.renameAria} onChange={(e) => setRenameVal(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') commitRename(); }} />
                <button type="button" className="smw-btn pri sm" onClick={commitRename}>{L.save}</button>
              </>
            ) : (
              <>
                <button type="button" className="smw-btn sm" data-testid="smw-rename-btn" data-feature="SMW04" onClick={() => { setRenameVal(projectName); setRenaming(true); }}>{L.rename}</button>
                <button type="button" className="smw-btn sm" onClick={() => { setPop(null); app.simpleProjects(); }}>{L.yourProj}</button>
                <button type="button" className="smw-btn sm" style={{ marginLeft: 'auto' }} onClick={() => setPop(null)}>{L.close}</button>
              </>
            )}
          </div>
        </div>
      ) : null}

      {pop === 'wf' ? (
        <div className="smw-pop" style={{ top: popPos.top, left: popPos.left }} data-testid="smw-workflows-pop" data-feature="SMW43">
          <div className="smw-pop-title">{L.wfMenuTitle}</div>
          {SIMPLE_WORKFLOWS.map((w: any) => (
            <button
              key={w.id}
              type="button"
              className="smw-pop-item"
              data-testid={'smw-wf-jump-' + w.id}
              data-feature="SMW43"
              onClick={() => { setPop(null); if (onWorkflowJump) onWorkflowJump(w.id); }}
            >
              <span><b>{w.title}</b> · <span className="smw-pill acc">{w.badge}</span></span>
              <small>{w.sub}</small>
            </button>
          ))}
          <div style={{ display: 'flex', gap: 6, paddingTop: 4, borderTop: '1px solid var(--line)' }}>
            <button type="button" className="smw-btn pri sm" data-testid="smw-wf-open-home" onClick={() => { setPop(null); if (onOpenHome) onOpenHome(); }}>{L.wfOpenHome}</button>
            <button type="button" className="smw-btn sm" style={{ marginLeft: 'auto' }} onClick={() => setPop(null)}>{L.close}</button>
          </div>
        </div>
      ) : null}

      {pop === 'bl' ? (
        <div className="smw-pop" style={{ top: popPos.top, left: popPos.left }} data-testid="smw-baseline-pop" data-feature="SMW05">
          <div className="smw-pop-title">{L.blCompTitle}</div>
          <div style={{ fontSize: 'var(--fs-s)', color: 'var(--text-2)' }}>
            {L.blActiveFin} <b>{kpis.blFinishISO}</b> {kpis.varianceDays != null ? `(${kpis.varianceDays > 0 ? '+' : ''}${kpis.varianceDays}d)` : L.blNotSet}
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="smw-btn pri sm" data-testid="smw-set-bl-btn" onClick={() => { onSetBaseline(); setPop(null); onToast(L.blSavedMsg); }}>{L.setBl}</button>
            <button type="button" className="smw-btn sm" onClick={() => { onClearBaseline(); setPop(null); onToast(L.blClearedMsg); }}>{L.clear}</button>
            <button type="button" className="smw-btn sm" style={{ marginLeft: 'auto' }} onClick={() => setPop(null)}>{L.close}</button>
          </div>
        </div>
      ) : null}

      {pop === 'wn' ? (
        <div
          className="smw-pop"
          style={{ top: popPos.top, left: Math.max(8, Math.min(window.innerWidth - 436, popPos.left)), width: 420, maxWidth: 'calc(100vw - 24px)', maxHeight: 'calc(100vh - 76px)', overflowY: 'auto' }}
          data-testid="smw-whatsnew-pop"
        >
          <OfficialUpdatesShowcase app={app} variant="popover" onAskSkedy={null} onDone={() => setPop(null)} />
        </div>
      ) : null}

      {pop === 'help' ? (
        <div className="smw-pop" style={{ top: popPos.top, left: popPos.left }} data-testid="planner-help-pop">
          <div className="smw-pop-title">{tr('ws.ph.menu_pop_title')}</div>
          {app && app.wsOpen ? (
            <>
              <button type="button" className="smw-pop-item" data-testid="planner-help-f220" onClick={() => { setPop(null); app.wsOpen('F220'); }}>
                <span><b>{tr('ws.ph.menu_howto_center')}</b></span>
                <small>{tr('ws.ph.whelp_browse_guides_tip')}</small>
              </button>
              <button type="button" className="smw-pop-item" data-testid="planner-help-f221" onClick={() => { setPop(null); app.wsOpen('F221'); }}>
                <span><b>{tr('learn.btn_practice_lessons')}</b></span>
                <small>{tr('learn.menu_label')}</small>
              </button>
            </>
          ) : null}
          <button type="button" className="smw-pop-item" data-testid="planner-help-glossary" onClick={() => { setPop(null); openGlossaryDrawer(); }}>
            <span><b>{tr('ws.ph.menu_glossary_item')}</b></span>
            <small>{tr('ws.ph.menu_glossary_sub')}</small>
          </button>
          <button type="button" className="smw-pop-item" data-testid="planner-help-checklist" onClick={() => { setPop(null); setChecklistOpen(true); }}>
            <span><b>{tr('ws.ph.onb_checklist_aria')}</b></span>
            <small>{tr('ws.ph.menu_checklist_sub')}</small>
          </button>
          <button type="button" className="smw-pop-item" data-testid="planner-help-welcome" onClick={() => { setPop(null); reopenPlannerWelcome(); }}>
            <span><b>{tr('ws.ph.menu_welcome_role')}</b></span>
            <small>{tr('ws.ph.menu_welcome_sub')}</small>
          </button>
          {GUIDED_TOURS.map((t: any) => (
            <button key={t.id} type="button" className="smw-pop-item" data-testid={'planner-help-tour-' + t.id} onClick={() => { setPop(null); startGuidedTour(t.id, 0); }}>
              <span><b>{tr('ws.ph.menu_tour_prefix', { title: tourTitle(t) })}</b></span>
              <small>{tourSubtitle(t)}</small>
            </button>
          ))}
          <div style={{ display: 'flex', gap: 6, paddingTop: 4, borderTop: '1px solid var(--line)' }}>
            <button type="button" className="smw-btn pri sm" onClick={() => { setPop(null); openHelp('help'); }}>{tr('ws.ph.menu_help_centre')}</button>
            <button type="button" className="smw-btn sm" style={{ marginLeft: 'auto' }} onClick={() => setPop(null)}>{L.close}</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
