import { PrivateDemos } from './PrivateDemos.tsx';
import React, { useEffect, useRef, useState } from 'react';
import { tr } from '../i18n/index.js';
import { CATALOG, fmtDate } from '../projects/store.ts';
import { openDemoProject } from '../projects/demo.ts';
import { isDev } from '../projects/devFolder.ts';
import { groupSwitcherProjects, projectKindOf, buildNewTabUrl, openUrlInNewTab } from '../workspace/logic/projectSwitcher.ts';
import { compareTargetForProject, openBeside } from '../workspace/logic/compareVersion.ts';
import { getDocTabs } from '../workspace/logic/docTabs.js';
import { useViewOnly, viewOnlyTitle } from '../workspace/shell/ViewerBanner.jsx';
import { G } from '../workspace/shell/glyphs.jsx';
import { ImportTemplatesMenu } from './ImportPanel.tsx';

const sortVersions = (cs) => [...(cs || [])].sort((a, b) => String(b.cutoff_date || '').localeCompare(String(a.cutoff_date || '')) || (b.ver || 0) - (a.ver || 0));

function KindIcon({ kind }) {
  if (kind === 'demo') {
    return (
      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M6 2h4M7 2v4l-3.5 6.2A1.2 1.2 0 0 0 4.5 14h7a1.2 1.2 0 0 0 1-1.8L9 6V2" />
        <path d="M5.2 10.5h5.6" />
      </svg>
    );
  }
  return <G n="folder" s={13} />;
}

function NewTabIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9.5 2.5h4v4M13.5 2.5L7.5 8.5M12 9.5v3a1 1 0 0 1-1 1h-7.5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h3" />
    </svg>
  );
}

function GridIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <rect x="2" y="2" width="4.5" height="4.5" rx="1" />
      <rect x="9.5" y="2" width="4.5" height="4.5" rx="1" />
      <rect x="2" y="9.5" width="4.5" height="4.5" rx="1" />
      <rect x="9.5" y="9.5" width="4.5" height="4.5" rx="1" />
    </svg>
  );
}

function popNewTab(projectCode, versionLabel, tab = 'gantt') {
  if (typeof window === 'undefined') return false;
  const url = buildNewTabUrl(window.location.href, { project: projectCode, version: versionLabel || null, tab });
  return openUrlInNewTab(url, window);
}

export function ProjectHeaderActions({ pv, hideExport, compact }) {
  const ro = useViewOnly();
  const p = pv?.activeProject, c = pv?.activeCutoff;
  if (!p || !c) return null;
  const propsLabel = tr('ws.pj.pill_props'), saveLabel = tr('ws.pj.save_in_place'), exportLabel = tr('export.p6_title');
  const cls = compact ? 'smw-btn cps-action' : 'btn icon cps-action';
  return (
    <span className="cps-project-actions" data-testid="project-header-actions">
      <button type="button" className={cls} data-testid="project-header-props" aria-label={propsLabel} title={propsLabel} onClick={() => pv.setProps(true)}><G n="note" s={14} /></button>
      <button type="button" className={cls} data-testid="project-header-save" aria-label={saveLabel} title={viewOnlyTitle(ro, 'save-version') || saveLabel} disabled={ro} onClick={() => pv.saveVersion(c.id)}><G n="save" s={14} /></button>
      {hideExport ? null : <button type="button" className={cls} data-testid="project-header-export" aria-label={exportLabel} title={exportLabel} onClick={() => pv.exportXer(c.id, p.id)}><G n="dl" s={14} /></button>}
    </span>
  );
}

export function VersionDropdown({ pv, app }) {
  const ro = useViewOnly();
  const [open, setOpen] = useState(false);
  const btnRef = useRef(null);
  const p = pv && pv.activeProject;
  const c = pv && pv.activeCutoff;

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        if (btnRef.current) btnRef.current.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!p || !c) return null;
  const versions = sortVersions(p.cutoffs);
  const oldest = versions.length ? versions[versions.length - 1] : null;
  const dt = getDocTabs(app && app.wsUser ? app.wsUser() : 'local');
  const cmpTarget = compareTargetForProject(p, c.id, dt.baselineOf(p.id, c.id));
  const curTab = (app && app.state && app.state.tab && app.state.tab !== 'projects' && app.state.tab !== 'home') ? app.state.tab : 'gantt';
  const saveWhy = viewOnlyTitle(ro, 'save-version') || tr('ws.pj.save_version');

  const onPickVersion = (e, ver) => {
    if (e.metaKey || e.ctrlKey || e.button === 1) {
      e.preventDefault();
      popNewTab(p.code, ver.label, curTab);
      setOpen(false);
      return;
    }
    setOpen(false);
    if (ver.id !== c.id) pv.open(p, ver.id);
  };

  return (
    <div className="cps-ver-wrap" data-testid="version-picker" data-feature="CPS04">
      <button
        ref={btnRef}
        type="button"
        className={'cps-ver-btn' + (open ? ' open' : '')}
        aria-haspopup="menu"
        aria-expanded={open ? 'true' : 'false'}
        aria-label={tr('ws.cps.version_menu_aria') + ': ' + c.label}
        title={p.code + ' · ' + c.label + ' · ' + fmtDate(c.cutoff_date)}
        data-testid="version-picker-btn"
        onClick={() => setOpen(o => !o)}
      >
        <span className="cps-ver-lbl">{c.label}</span>
        <G n="chevd" s={11} />
      </button>
      {open ? (
        <>
          <div className="menu-backdrop" onClick={() => setOpen(false)} />
          <div className="cps-drop cps-drop-ver" role="menu" aria-label={tr('ws.cps.version_menu_aria')} data-testid="version-menu">
            <div className="cps-group-hd">
              <span className="cps-dot real" aria-hidden="true" />
              <span>{p.code} · {tr('ws.cps.version_menu_aria')}</span>
            </div>
            {versions.map(ver => {
              const isCur = ver.id === c.id;
              const isBase = oldest && ver.id === oldest.id;
              return (
                <div key={ver.id} className={'cps-row' + (isCur ? ' active' : '')} data-testid={'ver-row-' + ver.id}>
                  <button
                    type="button"
                    role="menuitem"
                    className="cps-row-main"
                    data-testid={'ver-pick-' + ver.id}
                    onClick={(e) => onPickVersion(e, ver)}
                    onAuxClick={(e) => { if (e.button === 1) onPickVersion(e, ver); }}
                  >
                    <span className="cps-chk" aria-hidden="true">{isCur ? '✓' : ''}</span>
                    <span className="cps-row-txt">
                      <span className="cps-row-name">{ver.label}</span>
                      <span className="cps-row-sub">{fmtDate(ver.cutoff_date)}</span>
                    </span>
                    {isBase ? <span className="cps-tag real">{tr('ws.cps.version_baseline')}</span> : null}
                  </button>
                  <button
                    type="button"
                    className="cps-row-newtab"
                    title={tr('ws.cps.open_ver_new_tab')}
                    aria-label={tr('ws.cps.open_ver_new_tab') + ' ' + ver.label}
                    data-testid={'ver-newtab-' + ver.id}
                    data-feature="CPS05"
                    onClick={(e) => { e.stopPropagation(); popNewTab(p.code, ver.label, curTab); setOpen(false); }}
                  >
                    <NewTabIcon />
                  </button>
                </div>
              );
            })}
            <div className="cps-drop-sep" />
            {cmpTarget != null ? (
              <button
                type="button"
                role="menuitem"
                className="cps-foot-btn"
                data-testid="ver-compare-u08"
                onClick={() => { setOpen(false); openBeside(app, '$cur', cmpTarget); }}
              >
                <span>{tr('ws.cps.compare_baseline')}</span>
              </button>
            ) : null}
            <button
              type="button"
              role="menuitem"
              className="cps-foot-btn"
              disabled={ro}
              title={saveWhy}
              data-testid="picker-save-version"
              onClick={() => { setOpen(false); pv.saveVersion(c.id); }}
            >
              <G n="save" s={12} />
              <span>{tr('ws.pj.save_version')}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="cps-foot-btn"
              disabled={ro}
              title={viewOnlyTitle(ro, 'save-version') || tr('ws.pj.new_update')}
              data-testid="picker-new-update"
              onClick={() => { setOpen(false); pv.askNewUpdate(p, c); }}
            >
              <G n="plus" s={12} />
              <span>{tr('ws.pj.new_update')}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="cps-foot-btn"
              data-testid="picker-props"
              onClick={() => { setOpen(false); pv.setProps(true); }}
            >
              <G n="note" s={12} />
              <span>{tr('ws.pj.pill_props')}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="cps-foot-btn"
              data-testid="picker-export-xer"
              onClick={() => { setOpen(false); pv.exportXer(c.id, p.id); }}
            >
              <G n="dl" s={12} />
              <span>{tr('export.p6_title')}</span>
            </button>
          </div>
        </>
      ) : null}
    </div>
  );
}

export default function ProjectSwitcher({ v, pv, app, pillLabel }) {
  const [ctxOpen, setCtxOpen] = useState(false);
  const [ctxVerOpen, setCtxVerOpen] = useState(false);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);

  const act = app && app.projActive ? app.projActive() : null;
  const activeProject = act ? act.project : null;
  const activeCutoff = act ? act.cutoff : null;
  const kind = activeProject ? projectKindOf(activeProject) : (app && app.state && app.state.datasetKey !== 'custom' ? 'demo' : 'real');

  const projRows = (app && app.state && app.state.projRows) || [];
  const groups = groupSwitcherProjects(projRows, CATALOG, {
    activeProjectId: activeProject ? activeProject.id : null,
    activeCode: activeProject ? activeProject.code : null,
    isDevFn: isDev,
  });

  useEffect(() => {
    if (!ctxOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setCtxOpen(false);
        setCtxVerOpen(false);
        if (triggerRef.current) triggerRef.current.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ctxOpen]);

  useEffect(() => {
    if (!v.switchOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        v.onMenusClose();
        if (triggerRef.current) triggerRef.current.focus();
      } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && menuRef.current) {
        const items = [...menuRef.current.querySelectorAll('button.cps-row-main, button.cps-foot-btn')];
        if (!items.length) return;
        e.preventDefault();
        const cur = items.indexOf(document.activeElement);
        const next = e.key === 'ArrowDown'
          ? (cur < 0 ? 0 : (cur + 1) % items.length)
          : (cur <= 0 ? items.length - 1 : cur - 1);
        items[next].focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [v.switchOpen]);

  const closeAll = () => {
    v.onMenusClose();
    setCtxOpen(false);
    setCtxVerOpen(false);
  };

  const onSelectItem = (e, item) => {
    if (e.metaKey || e.ctrlKey || e.button === 1) {
      e.preventDefault();
      popNewTab(item.code, item.latestLabel || null, 'gantt');
      closeAll();
      return;
    }
    closeAll();
    if (item.row) {
      if (app && app.projRequestOpen) app.projRequestOpen(item.row);
    } else if (item.catalogEntry) {
      if (item.catalogEntry.shelf === 'demos') openDemoProject(app, { key: item.catalogEntry.key });
      else if (app && app.projCreateFrom) app.projCreateFrom(item.catalogEntry.key);
    }
  };

  const renderGroup = (list, groupKind, titleKey, testid) => {
    if (!list.length) return null;
    const badgeKey = groupKind === 'demo' ? 'ws.cps.badge_demo' : 'ws.cps.badge_real';
    return (
      <div className="cps-group" data-testid={testid} data-feature="CPS02">
        <div className="cps-group-hd">
          <span className={'cps-dot ' + groupKind} aria-hidden="true" />
          <span>{tr(titleKey)}</span>
        </div>
        {list.map(item => (
          <div key={item.key} className={'cps-row' + (item.active ? ' active' : '')} data-testid={'switch-row-' + item.code}>
            <button
              type="button"
              role="menuitem"
              className="cps-row-main"
              data-testid={'switch-' + item.key}
              onClick={(e) => onSelectItem(e, item)}
              onAuxClick={(e) => { if (e.button === 1) onSelectItem(e, item); }}
            >
              <span className={'cps-ico ' + item.kind}><KindIcon kind={item.kind} /></span>
              <span className="cps-row-txt">
                <span className="cps-row-name">{item.name}</span>
                <span className="cps-row-sub">{item.code}{item.latestLabel ? ' · ' + item.latestLabel : ''}</span>
              </span>
              <span className={'cps-tag ' + item.kind}>{tr(badgeKey)}</span>
              <span className="cps-chk" aria-hidden="true">{item.active ? '✓' : ''}</span>
            </button>
            <button
              type="button"
              className="cps-row-newtab"
              title={tr('ws.cps.open_new_tab')}
              aria-label={tr('ws.cps.open_new_tab') + ' ' + item.code}
              data-testid={'switch-newtab-' + item.code}
              data-feature="CPS03"
              onClick={(e) => { e.stopPropagation(); popNewTab(item.code, item.latestLabel || null, 'gantt'); closeAll(); }}
            >
              <NewTabIcon />
            </button>
          </div>
        ))}
      </div>
    );
  };

  const versions = activeProject ? sortVersions(activeProject.cutoffs) : [];
  const showVersionPicker = !!pv?.activeCutoff;
  const projectLabel = (showVersionPicker && activeProject?.code) || pillLabel;
  const dt = getDocTabs(app && app.wsUser ? app.wsUser() : 'local');
  const cmpTarget = activeProject && activeCutoff ? compareTargetForProject(activeProject, activeCutoff.id, dt.baselineOf(activeProject.id, activeCutoff.id)) : null;

  return (
    <div className="switcher-box cps-switcher-box" data-screen="S01">
      <button
        ref={triggerRef}
        type="button"
        onClick={v.onSwitchToggle}
        className={'pill on switcher' + (v.switchOpen ? ' open' : '')}
        data-project-kind={kind}
        data-feature="CPS01"
        aria-haspopup="menu"
        aria-expanded={v.switchOpen ? 'true' : 'false'}
        title={tr('ws.hdr.switch_tip') + ': ' + pillLabel}
        aria-label={tr('ws.hdr.switch_tip') + ': ' + pillLabel}
        onContextMenu={(e) => {
          if (!pv) return;
          e.preventDefault();
          setCtxVerOpen(false);
          setCtxOpen(true);
        }}
        data-testid="switcher"
      >
        <span className={'cps-pill-ico ' + kind}><KindIcon kind={kind} /></span>
        <span className="hdr-proj" data-testid="switcher-name">{projectLabel}</span>
        {kind === 'demo' ? <span className="cps-pill-tag demo" data-testid="switcher-kind-badge">{tr('ws.cps.badge_demo')}</span> : null}
        <G n="chevd" s={12} />
      </button>

      {showVersionPicker ? <VersionDropdown pv={pv} app={app} /> : null}

      {ctxOpen && pv ? (
        <>
          <div className="menu-backdrop" onClick={() => setCtxOpen(false)} onContextMenu={(e) => { e.preventDefault(); setCtxOpen(false); }} />
          <div
            className="cps-drop cps-drop-ctx"
            role="menu"
            data-testid="switcher-context"
            data-feature="CPS05"
            onKeyDown={(e) => { if (e.key === 'Escape') { setCtxOpen(false); if (triggerRef.current) triggerRef.current.focus(); } }}
          >
            {activeProject && versions.length ? (
              <>
                <button type="button" role="menuitem" className="cps-foot-btn" data-testid="pill-switch-version" onClick={() => setCtxVerOpen(o => !o)}>
                  <span>{tr('ws.cps.switch_version')}</span>
                  <span className="cps-sp" />
                  <G n="chevd" s={11} />
                </button>
                {ctxVerOpen ? (
                  <div className="cps-ctx-vers" data-testid="pill-version-list">
                    {versions.map(ver => (
                      <div key={ver.id} className={'cps-row' + (activeCutoff && ver.id === activeCutoff.id ? ' active' : '')}>
                        <button type="button" role="menuitem" className="cps-row-main" onClick={() => { setCtxOpen(false); if (!activeCutoff || ver.id !== activeCutoff.id) pv.open(activeProject, ver.id); }}>
                          <span className="cps-chk">{activeCutoff && ver.id === activeCutoff.id ? '✓' : ''}</span>
                          <span className="cps-row-name">{ver.label}</span>
                        </button>
                        <button type="button" className="cps-row-newtab" title={tr('ws.cps.open_ver_new_tab')} aria-label={tr('ws.cps.open_ver_new_tab')} onClick={() => { popNewTab(activeProject.code, ver.label, 'gantt'); setCtxOpen(false); }}>
                          <NewTabIcon />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : null}
                <button
                  type="button"
                  role="menuitem"
                  className="cps-foot-btn"
                  data-testid="pill-open-ver-newtab"
                  onClick={() => { popNewTab(activeProject.code, activeCutoff ? activeCutoff.label : null, 'gantt'); setCtxOpen(false); }}
                >
                  <NewTabIcon />
                  <span>{tr('ws.cps.open_ver_new_tab')}</span>
                </button>
              </>
            ) : null}
            {cmpTarget != null ? (
              <button type="button" role="menuitem" className="cps-foot-btn" data-testid="pill-compare-u08" onClick={() => { setCtxOpen(false); openBeside(app, '$cur', cmpTarget); }}>
                <span>{tr('ws.cps.compare_baseline')}</span>
              </button>
            ) : null}
            <button type="button" role="menuitem" className="cps-foot-btn" disabled={!pv.activeCutoff} onClick={() => { setCtxOpen(false); pv.saveVersion(pv.activeCutoff.id); }} data-testid="pill-save-version">
              <span>{tr('ws.pj.save_version')}</span>
            </button>
            <button type="button" role="menuitem" className="cps-foot-btn" onClick={() => { setCtxOpen(false); pv.setNav(true); }} data-testid="pill-open-nav">
              <span>{tr('ws.pj.navigator')}</span>
            </button>
            <button type="button" role="menuitem" className="cps-foot-btn" disabled={!pv.activeCutoff} onClick={() => { setCtxOpen(false); pv.setProps(true); }} data-testid="pill-props">
              <span>{tr('ws.pj.pill_props')}</span>
            </button>
          </div>
        </>
      ) : null}

      {v.switchOpen ? (
        <div ref={menuRef} className="cps-drop cps-drop-projects" role="menu" data-testid="switch-menu">
          {renderGroup(groups.real, 'real', 'ws.cps.real_projects', 'switch-group-real')}
          {renderGroup(groups.demo, 'demo', 'ws.cps.demo_projects', 'switch-group-demo')}
          <PrivateDemos app={app} close={closeAll} />
          <div className="cps-drop-sep" />
          <div className="cps-row">
            <button
              type="button"
              role="menuitem"
              className="cps-row-main cps-view-all"
              data-testid="switch-home"
              data-feature="CPS08"
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.button === 1) {
                  e.preventDefault();
                  popNewTab(null, null, 'projects');
                  closeAll();
                  return;
                }
                closeAll();
                if (app && app.setState) app.setState({ tab: 'projects', tour: -1 });
              }}
              onAuxClick={(e) => { if (e.button === 1) { e.preventDefault(); popNewTab(null, null, 'projects'); closeAll(); } }}
            >
              <span className="cps-ico real"><GridIcon /></span>
              <span className="cps-row-name">{tr('ws.cps.view_all_projects')}</span>
            </button>
            <button
              type="button"
              className="cps-row-newtab"
              title={tr('ws.cps.open_new_tab')}
              aria-label={tr('ws.cps.open_new_tab') + ' ' + tr('ws.cps.view_all_projects')}
              data-testid="switch-home-newtab"
              onClick={(e) => { e.stopPropagation(); popNewTab(null, null, 'projects'); closeAll(); }}
            >
              <NewTabIcon />
            </button>
          </div>
          <div className="cps-drop-sep" />
          <div className="cps-group-hd"><span>{tr('import.tpl_menu')}</span></div>
          <div className="cps-tpl-wrap" data-testid="switch-import-templates">
            <ImportTemplatesMenu project={v.importTplProject || null} />
          </div>
        </div>
      ) : null}
    </div>
  );
}
