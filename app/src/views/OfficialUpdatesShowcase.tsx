// @ts-nocheck
import React, { useMemo, useState } from 'react';
import { tr, addStrings, useLocale } from '../i18n/index.js';
import wnStrings from '../i18n/ws/whatsnew.json' with { type: 'json' };
import { APP_VERSION, APP_COMMIT } from '../version.js';
import { allReleases, readSeen } from '../workspace/logic/whatsNewLazy.ts';
import {
  RCPSP_RL_SHOWCASE_CASES,
  buildShowcaseDigest,
  readDismissedWave,
  runRcpspRlShowcase,
  writeDismissedWave,
} from '../workspace/logic/officialShowcases.ts';
import { markAllSeen, startTour, useTourRev } from '../onboarding/UpdatesTour.tsx';
import { G } from '../workspace/shell/glyphs.jsx';

addStrings(wnStrings);

export function RcpspRlLiveShowcase({ app }) {
  useLocale();
  const [caseId, setCaseId] = useState(RCPSP_RL_SHOWCASE_CASES[0].id);
  const [budget, setBudget] = useState(250);
  const [result, setResult] = useState(() => runRcpspRlShowcase(RCPSP_RL_SHOWCASE_CASES[0].id, { seed: 12, schedules: 250 }));

  const execute = (nextCase = caseId, nextBudget = budget) => {
    setResult(runRcpspRlShowcase(nextCase, { seed: 12, schedules: nextBudget }));
  };

  return (
    <div
      data-testid="wn-rl-showcase"
      style={{
        border: '1px solid var(--line)',
        borderRadius: 8,
        padding: '10px 12px',
        background: 'var(--panel)',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        <b style={{ fontSize: 'var(--fs-s)' }}>{tr('ws.wn.sc_rl_title')}</b>
        {result && result.ok ? (
          <span
            data-testid="wn-rl-verified"
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 'var(--fs-xs)',
              padding: '2px 7px',
              borderRadius: 999,
              border: '1px solid var(--line)',
              background: 'var(--bg)',
            }}
          >
            {`${result.backend} · ${tr('ws.wn.sc_rl_verified')}`}
          </span>
        ) : null}
        <span style={{ flex: 1 }} />
        {app && app.wsOpen ? (
          <button
            type="button"
            className="btn sm ghost"
            data-testid="wn-rl-open-f212"
            onClick={() => {
              if (app.simpleSet && app.state && app.state.simple && app.state.simple.on) app.simpleSet(false);
              app.wsOpen('F212');
            }}
          >
            {tr('ws.wn.sc_open_f212')}
          </button>
        ) : null}
      </div>

      <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-2, var(--ink-muted))', lineHeight: 1.4 }}>
        {tr('ws.wn.sc_rl_lead')}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 'var(--fs-xs)' }}>
          <span>{tr('ws.wn.sc_rl_case')}</span>
          <select
            data-testid="wn-rl-case"
            value={caseId}
            onChange={(e) => {
              const next = e.target.value;
              setCaseId(next);
              execute(next, budget);
            }}
            style={{ fontSize: 'var(--fs-xs)', padding: '3px 6px', borderRadius: 5, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--text)' }}
          >
            {RCPSP_RL_SHOWCASE_CASES.map((c) => (
              <option key={c.id} value={c.id}>{c.label}</option>
            ))}
          </select>
        </label>

        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 'var(--fs-xs)' }}>
          <span>{tr('ws.wn.sc_rl_budget')}</span>
          <select
            data-testid="wn-rl-budget"
            value={budget}
            onChange={(e) => {
              const next = Number(e.target.value) || 250;
              setBudget(next);
              execute(caseId, next);
            }}
            style={{ fontSize: 'var(--fs-xs)', padding: '3px 6px', borderRadius: 5, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--text)' }}
          >
            <option value={120}>120</option>
            <option value={250}>250</option>
            <option value={400}>400</option>
          </select>
        </label>

        <button
          type="button"
          className="btn sm primary"
          data-testid="wn-rl-run"
          onClick={() => execute(caseId, budget)}
        >
          {tr('ws.wn.sc_rl_run')}
        </button>
      </div>

      {result && result.ok ? (
        <>
          <div
            data-testid="wn-rl-metrics"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(112px, 1fr))',
              gap: 6,
            }}
          >
            <div style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid var(--line)', background: 'var(--bg)' }}>
              <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-2, var(--ink-muted))' }}>{tr('ws.wn.sc_rl_cpm')}</div>
              <b style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--fs-s)' }}>{`${result.cpmMakespan}d`}</b>
            </div>
            <div style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid var(--line)', background: 'var(--bg)' }}>
              <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-2, var(--ink-muted))' }}>{tr('ws.wn.sc_rl_lft')}</div>
              <b style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--fs-s)' }}>{`${result.lftMakespan}d`}</b>
            </div>
            <div style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid var(--line)', background: 'var(--bg)' }}>
              <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-2, var(--ink-muted))' }}>{tr('ws.wn.sc_rl_lst')}</div>
              <b style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--fs-s)' }}>{`${result.lstMakespan}d`}</b>
            </div>
            <div style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid var(--accent)', background: 'var(--bg)' }}>
              <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-2, var(--ink-muted))' }}>{tr('ws.wn.sc_rl_out')}</div>
              <b data-testid="wn-rl-makespan" style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--fs-s)', color: 'var(--accent)' }}>{`${result.rlMakespan}d`}</b>
            </div>
            <div style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid var(--line)', background: 'var(--bg)' }}>
              <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-2, var(--ink-muted))' }}>{tr('ws.wn.sc_rl_saved')}</div>
              <b data-testid="wn-rl-saved" style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--fs-s)' }}>{`-${result.savedDays}d (${result.savedPct}%)`}</b>
            </div>
          </div>

          <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-2, var(--ink-muted))', display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
            <span>{tr('ws.wn.sc_rl_shifts', { n: result.shiftedCount, evals: result.schedulesEvaluated, best: result.schedulesToBest })}</span>
            {result.shiftedActivities.map((s) => (
              <span
                key={s.id}
                style={{
                  fontFamily: 'var(--font-mono)',
                  padding: '1px 6px',
                  borderRadius: 4,
                  border: '1px solid var(--line)',
                  background: 'var(--bg)',
                }}
              >
                {`${s.id}: ${s.lftStart}d → ${s.rlStart}d`}
              </span>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}

export default function OfficialUpdatesShowcase({ app, variant = 'home', onAskSkedy, onDone }: Record<string, any>) {
  useLocale();
  const rev = useTourRev();
  const [dismissedSig, setDismissedSig] = useState(() => readDismissedWave());
  const [forceOpen, setForceOpen] = useState(variant === 'popover');
  const [showRlLab, setShowRlLab] = useState(false);

  const digest = useMemo(() => {
    const releases = allReleases();
    const seen = readSeen();
    return buildShowcaseDigest({
      releases,
      seen,
      dismissedSig,
      appVersion: APP_VERSION,
      appCommit: APP_COMMIT,
      limit: variant === 'popover' ? 5 : 4,
    });
  }, [rev, dismissedSig, variant]);

  if (!digest.ok || !digest.latestRelease) return null;

  const isVisible = variant === 'popover' || forceOpen || digest.visible;
  const testId = variant === 'simple'
    ? 'smw-official-updates-strip'
    : variant === 'popover'
      ? 'smw-official-updates-body'
      : 'official-updates-strip';

  const openEntryDirect = (card) => {
    markAllSeen([card.id]);
    if (card.hasLiveRlDemo) {
      setShowRlLab((v) => !v);
      return;
    }
    if (!app) return;
    if (app.simpleSet && app.state && app.state.simple && app.state.simple.on) {
      app.simpleSet(false);
    }
    const step = card.firstStep;
    if (step && step.open && app.wsOpen) {
      app.wsOpen(step.open, step.props);
    } else if (step && step.tab && app.setState) {
      app.setState({ tab: step.tab, menu: null });
    } else if (app.wsOpen) {
      app.wsOpen('F102');
    }
    if (onDone) onDone();
  };

  const launchTour = (entries) => {
    if (!app) return;
    if (app.simpleSet && app.state && app.state.simple && app.state.simple.on) {
      app.simpleSet(false);
    }
    startTour(app, entries);
    if (onDone) onDone();
  };

  const openAllF102 = () => {
    if (!app || !app.wsOpen) return;
    if (app.simpleSet && app.state && app.state.simple && app.state.simple.on) {
      app.simpleSet(false);
    }
    app.wsOpen('F102');
    if (onDone) onDone();
  };

  if (!isVisible) {
    return (
      <div
        data-testid={testId + '-collapsed'}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '6px 10px',
          marginBottom: 8,
          borderRadius: 8,
          border: '1px solid var(--line)',
          background: 'var(--panel)',
          fontSize: 'var(--fs-xs)',
        }}
      >
        <G n="bell" s={13} />
        <span style={{ fontWeight: 600 }}>{tr('ws.wn.sc_badge')}</span>
        <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-2, var(--ink-muted))' }}>
          {tr('ws.wn.sc_wave_meta', { date: digest.latestRelease.date, stamp: digest.versionStamp })}
        </span>
        {digest.unseenTotal > 0 ? (
          <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--accent)', fontWeight: 700 }}>
            {tr('ws.wn.unseen', { n: digest.unseenTotal })}
          </span>
        ) : null}
        <span style={{ flex: 1 }} />
        <button
          type="button"
          className="home-link"
          data-testid={testId + '-expand'}
          onClick={() => {
            writeDismissedWave('');
            setDismissedSig('');
            setForceOpen(true);
          }}
        >
          {tr('ws.wn.sc_show', { date: digest.latestRelease.date })}
        </button>
      </div>
    );
  }

  return (
    <section
      data-testid={testId}
      aria-label={tr('ws.wn.sc_badge')}
      style={{
        border: '1px solid var(--line)',
        borderRadius: 10,
        padding: '12px 14px',
        marginBottom: 12,
        background: 'var(--panel)',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            padding: '2px 8px',
            borderRadius: 999,
            background: 'var(--accent)',
            color: 'var(--on-accent, var(--panel))',
            fontSize: 'var(--fs-xs)',
            fontWeight: 700,
          }}
        >
          <G n="spark" s={12} />
          {tr('ws.wn.sc_badge')}
        </span>
        <b style={{ fontSize: 'var(--fs-s)' }}>{digest.latestRelease.title}</b>
        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--fs-xs)', color: 'var(--text-2, var(--ink-muted))' }}>
          {tr('ws.wn.sc_wave_meta', { date: digest.latestRelease.date, stamp: digest.versionStamp })}
        </span>
        {digest.unseenTotal > 0 ? (
          <span
            data-testid={testId + '-unseen'}
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 'var(--fs-xs)',
              padding: '2px 7px',
              borderRadius: 999,
              border: '1px solid var(--accent)',
              color: 'var(--accent)',
              fontWeight: 600,
            }}
          >
            {tr('ws.wn.unseen', { n: digest.unseenTotal })}
          </span>
        ) : null}
        <span style={{ flex: 1 }} />
        <button
          type="button"
          className="btn sm"
          data-testid={testId + '-live-rl'}
          onClick={() => setShowRlLab((v) => !v)}
        >
          {tr('ws.wn.sc_live_lab')}
        </button>
        <button
          type="button"
          className="btn sm primary"
          data-testid={testId + '-walk'}
          onClick={() => launchTour(digest.cards.map(c => c.entry))}
        >
          {tr('ws.wn.sc_walk_wave', { n: digest.cards.length })}
        </button>
        <button
          type="button"
          className="btn sm ghost"
          data-testid={testId + '-open-f102'}
          onClick={openAllF102}
        >
          {tr('ws.wn.sc_open_all')}
        </button>
        {variant !== 'popover' ? (
          <button
            type="button"
            className="btn sm ghost"
            data-testid={testId + '-dismiss'}
            onClick={() => {
              const saved = writeDismissedWave(digest.signature);
              setDismissedSig(saved);
              setForceOpen(false);
            }}
          >
            {tr('ws.wn.sc_dismiss')}
          </button>
        ) : null}
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: variant === 'popover' ? '1fr' : 'repeat(auto-fit, minmax(230px, 1fr))',
          gap: 8,
        }}
      >
        {digest.cards.map((card) => {
          // UX-012: the digest can show up to four cards on one screen, so a bare "Try showcase" / "Spotlight tour"
          // name would be announced identically from every seat. Each CTA now composes its own card title into the
          // accessible name and tooltip; the visible label stays plain.
          const tryName = (card.hasLiveRlDemo ? tr('ws.wn.sc_live_lab') : tr('ws.wn.sc_try')) + (card.title ? ': ' + card.title : '');
          const tourName = tr('ws.wn.sc_tour_one') + (card.title ? ': ' + card.title : '');
          return (
          <div
            key={card.id}
            data-testid={'showcase-card-' + card.id}
            style={{
              border: '1px solid var(--line)',
              borderRadius: 8,
              padding: '9px 11px',
              background: 'var(--bg)',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: 'var(--fs-xs)',
                  padding: '1px 6px',
                  borderRadius: 4,
                  border: '1px solid var(--line)',
                  fontWeight: 700,
                }}
              >
                {card.id}
              </span>
              <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--accent)', fontWeight: 600 }}>
                {tr('ws.wn.c_' + card.status)}
              </span>
              {card.unseen ? (
                <span
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: '50%',
                    background: 'var(--accent)',
                    display: 'inline-block',
                  }}
                  title={tr('ws.wn.dot')}
                />
              ) : null}
              <span style={{ marginLeft: 'auto', fontFamily: 'var(--font-mono)', fontSize: 'var(--fs-xs)', color: 'var(--text-2, var(--ink-muted))' }}>
                {card.date}
              </span>
            </div>
            <b style={{ fontSize: 'var(--fs-s)', lineHeight: 1.3 }}>{card.title}</b>
            <div
              style={{
                fontSize: 'var(--fs-xs)',
                color: 'var(--text-2, var(--ink-muted))',
                lineHeight: 1.4,
                display: '-webkit-box',
                WebkitLineClamp: 3,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden',
              }}
            >
              {card.summary}
            </div>
            <div style={{ display: 'flex', gap: 6, marginTop: 'auto', paddingTop: 4, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn sm primary"
                data-testid={'showcase-try-' + card.id}
                title={tryName}
                aria-label={tryName}
                onClick={() => openEntryDirect(card)}
              >
                {card.hasLiveRlDemo ? tr('ws.wn.sc_live_lab') : tr('ws.wn.sc_try')}
              </button>
              <button
                type="button"
                className="btn sm ghost"
                data-testid={'showcase-tour-' + card.id}
                title={tourName}
                aria-label={tourName}
                onClick={() => launchTour([card.entry])}
              >
                {tr('ws.wn.sc_tour_one')}
              </button>
            </div>
          </div>
          );
        })}
      </div>

      {showRlLab ? <RcpspRlLiveShowcase app={app} /> : null}

      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, paddingTop: 2 }}>
        <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-2, var(--ink-muted))', fontWeight: 600 }}>
          {tr('ws.wn.sc_vbp_title')}
        </span>
        {digest.vbpPlaybooks.map((pb) => (
          <button
            key={pb.id}
            type="button"
            className="btn sm ghost"
            data-testid={'showcase-vbp-' + pb.id}
            title={pb.desc}
            onClick={() => {
              if (onAskSkedy) {
                onAskSkedy(pb.label + ': ' + pb.desc);
                return;
              }
              if (app && app.wsOpen) {
                if (app.simpleSet && app.state && app.state.simple && app.state.simple.on) app.simpleSet(false);
                app.wsOpen('F222');
              }
              if (onDone) onDone();
            }}
          >
            {pb.label}
          </button>
        ))}
        {app && app.wsOpen ? (
          <button
            type="button"
            className="btn sm"
            data-testid="showcase-open-f222"
            onClick={() => {
              if (app.simpleSet && app.state && app.state.simple && app.state.simple.on) app.simpleSet(false);
              app.wsOpen('F222');
              if (onDone) onDone();
            }}
          >
            {tr('ws.wn.sc_open_f222')}
          </button>
        ) : null}
      </div>
    </section>
  );
}
