import { runAct } from '../shell/barActions.ts';
import { getQuick } from '../logic/quick.js';
import { reopenPlannerWelcome, setChecklistOpen, startGuidedTour } from '../../onboarding/plannerOnboarding.ts';
import type { OptionEAction, OptionEAppLike, OptionEViewLike } from './optionETypes.ts';

export interface OptionEActionCallbacks {
  onToggleRecentExports?: () => void;
  onOpenCustomize?: () => void;
}

export function runOptionEAction(
  app: OptionEAppLike | null | undefined,
  v: OptionEViewLike | null | undefined,
  act: OptionEAction,
  cb: OptionEActionCallbacks = {},
): unknown {
  if (!act || act.do === 'submenu') return null;
  if (act.do === 'title-bar') {
    const quick = getQuick();
    const { focusMode, chromeMin } = quick.get();
    if (focusMode) quick.focus(false);
    quick.chromeMin(!(focusMode || chromeMin));
    return null;
  }
  if (act.do === 'recent-exports') {
    if (cb.onToggleRecentExports) cb.onToggleRecentExports();
    return null;
  }
  if (act.do === 'customize-toolbar') {
    if (cb.onOpenCustomize) cb.onOpenCustomize();
    return null;
  }
  if (act.do === 'command-palette') {
    const pal = app && app.wsFeature ? app.wsFeature('F28') : null;
    if (pal) {
      getQuick().open('palette');
      return null;
    }
    return app && app.wsOpen ? app.wsOpen('U01') : null;
  }
  if (act.do === 'add-activity') {
    if (v && typeof v.onAddAct === 'function') {
      v.onAddAct();
      return null;
    }
    return app && app.wsOpen ? app.wsOpen('F01') : null;
  }
  if (act.do === 'critical-filter') {
    if (app && app.setState && app.state && app.state.tab !== 'gantt') {
      app.setState({ tab: 'gantt', menu: null });
    }
    const isCrit = !!(v && typeof v.gtLayoutId === 'string' && v.gtLayoutId.startsWith('b:critical'));
    if (isCrit && v && typeof v.gtLayoutReset === 'function') {
      v.gtLayoutReset();
      return null;
    }
    if (v && typeof v.gtLayoutPick === 'function') {
      v.gtLayoutPick('b:critical');
      return null;
    }
    return app && app.wsOpen ? app.wsOpen('F24') : null;
  }
  if (act.do === 'level') {
    if (v && typeof v.onLevel === 'function') {
      v.onLevel();
      return null;
    }
    return runAct(app, { do: 'calc', cmd: 'level' }, { tabs: v?.mainTabs || [] });
  }
  if (act.do === 'optimize') {
    if (v && typeof v.onOptimize === 'function') {
      v.onOptimize();
      return null;
    }
    return app && app.wsOpen ? app.wsOpen('F192') : null;
  }
  if (act.do === 'tour') {
    const tab = app && app.state ? app.state.tab : 'gantt';
    const tourId = tab === 'gantt' ? 'gantt' : tab === 'data' ? 'data' : 'home';
    startGuidedTour(tourId);
    return null;
  }
  if (act.do === 'welcome') {
    reopenPlannerWelcome();
    return null;
  }
  if (act.do === 'checklist') {
    setChecklistOpen(true);
    return null;
  }
  return runAct(app, act, { tabs: v?.mainTabs || [] });
}
