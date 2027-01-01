import { useEffect, useMemo, useState } from 'react';
import {
  SIMPLE_BLUEPRINTS,
  SIMPLE_CALENDAR_PRESETS,
  SIMPLE_WORKFLOWS,
  blueprintStartDate,
  buildBlueprint,
  createPlanFromWizard,
} from '../../data/simpleBlueprints.js';
import { L } from './simpleLabels.ts';
import OfficialUpdatesShowcase from '../OfficialUpdatesShowcase.tsx';

export interface SimpleHomeTabProps {
  app: any;
  schedule: any;
  snapshots: any[];
  initialWizardBlueprint?: string | null;
  onOpenBlueprint: (key: string) => void;
  onApplyWizard: (preview: any) => void;
  onWorkflowJump: (wfId: string) => void;
  onSaveSnapshot: () => void;
  onRestoreSnapshot: (snap: any) => void;
  onAskSkedy: (...args: any[]) => void;
}

export default function SimpleHomeTab({
  app,
  schedule,
  snapshots,
  initialWizardBlueprint,
  onOpenBlueprint,
  onApplyWizard,
  onWorkflowJump,
  onSaveSnapshot,
  onRestoreSnapshot,
  onAskSkedy,
}: SimpleHomeTabProps) {
  const [wizOpen, setWizOpen] = useState(!!initialWizardBlueprint);
  const [bpKey, setBpKey] = useState(initialWizardBlueprint || 'meupredio-fitout');
  const [projName, setProjName] = useState('');
  const [startISO, setStartISO] = useState(() => blueprintStartDate(initialWizardBlueprint || 'meupredio-fitout'));
  const [targetISO, setTargetISO] = useState('');
  const [defaultCal, setDefaultCal] = useState('wd5');
  const [phaseCals, setPhaseCals] = useState<Record<string, string>>({});
  const [crewCaps, setCrewCaps] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!initialWizardBlueprint) return;
    setWizOpen(true);
    setBpKey(initialWizardBlueprint);
    setStartISO(blueprintStartDate(initialWizardBlueprint));
    setProjName('');
    setPhaseCals({});
    setCrewCaps({});
  }, [initialWizardBlueprint]);

  const baseBlueprint = useMemo(() => buildBlueprint(bpKey), [bpKey]);
  const phases = useMemo<string[]>(
    () => [...new Set<string>((baseBlueprint.activities || []).map((a: any) => String(a.wbs || 'General')))],
    [baseBlueprint],
  );

  const preview = useMemo(() => {
    if (!wizOpen) return null;
    return (createPlanFromWizard as (opts: Record<string, any>) => any)({
      blueprintKey: bpKey,
      name: projName || baseBlueprint.name,
      code: baseBlueprint.code,
      startISO,
      targetFinishISO: targetISO,
      defaultCal,
      phaseCalOverrides: phaseCals,
      crewCaps,
      lockBaseline: true,
      schedule,
    });
  }, [wizOpen, bpKey, projName, baseBlueprint, startISO, targetISO, defaultCal, phaseCals, crewCaps, schedule]);

  const openWizardFor = (key: string) => {
    setBpKey(key);
    setStartISO(blueprintStartDate(key));
    setProjName('');
    setDefaultCal(key === 'plant-turnaround' ? 'all7' : 'wd5');
    setPhaseCals({});
    setCrewCaps({});
    setWizOpen(true);
  };

  return (
    <div className="smw-scroll" data-screen="S07" data-testid="smw-home-tab" data-feature="SMW37">
      <OfficialUpdatesShowcase app={app} variant="simple" onAskSkedy={onAskSkedy} onDone={null} />
      <div className="smw-card" data-feature="SMW37">
        <div className="smw-home-hd">
          <div>
            <b>{L.homeHeroTitle}</b>
            <p className="smw-home-sub">{L.homeHeroSub}</p>
          </div>
          <span className="smw-wiz-chip-row">
            <button
              type="button"
              className="smw-btn sm"
              data-testid="smw-home-ask-skedy"
              onClick={onAskSkedy}
            >
              {L.askSkedyQuick}
            </button>
            <button
              type="button"
              className="smw-btn pri sm"
              data-testid="smw-launch-wizard"
              data-feature="SMW39"
              onClick={() => openWizardFor('meupredio-fitout')}
            >
              {L.planFromScratch}
            </button>
          </span>
        </div>

        <div className="smw-grid3">
          {SIMPLE_WORKFLOWS.map((wf: any) => (
            <button
              key={wf.id}
              type="button"
              className="smw-wf-card"
              data-testid={'smw-wf-' + wf.id}
              data-feature="SMW37"
              onClick={() => {
                if (wf.id === 'wf-plan') openWizardFor('meupredio-fitout');
                else onWorkflowJump(wf.id);
              }}
            >
              <span className="smw-wf-top">
                <b>{wf.title}</b>
                <span className="smw-pill acc">{wf.badge}</span>
              </span>
              <small>{wf.sub}</small>
            </button>
          ))}
        </div>
      </div>

      {wizOpen && preview ? (
        <div className="smw-wiz-box" data-testid="smw-plan-wizard" data-feature="SMW39">
          <div className="smw-home-hd">
            <b>{L.wizTitle}</b>
            <button type="button" className="smw-btn sm" onClick={() => setWizOpen(false)}>{L.wizClose}</button>
          </div>

          <div className="smw-grid4">
            <div className="smw-wiz-field">
              <label htmlFor="smw-wiz-bp">{L.wizSource}</label>
              <select
                id="smw-wiz-bp"
                className="smw-input"
                data-testid="smw-wiz-source"
                value={bpKey}
                onChange={(e) => openWizardFor(e.target.value)}
              >
                {SIMPLE_BLUEPRINTS.map((bp: any) => (
                  <option key={bp.key} value={bp.key}>{bp.name}</option>
                ))}
                <option value="scratch">{L.wizScratchOpt}</option>
              </select>
            </div>

            <div className="smw-wiz-field">
              <label htmlFor="smw-wiz-name">{L.wizProjName}</label>
              <input
                id="smw-wiz-name"
                className="smw-input"
                data-testid="smw-wiz-name"
                value={projName}
                placeholder={baseBlueprint.name}
                onChange={(e) => setProjName(e.target.value)}
              />
            </div>

            <div className="smw-wiz-field">
              <label htmlFor="smw-wiz-start">{L.wizStart}</label>
              <input
                id="smw-wiz-start"
                type="date"
                className="smw-input"
                data-testid="smw-wiz-start"
                value={startISO}
                onChange={(e) => setStartISO(e.target.value)}
              />
            </div>

            <div className="smw-wiz-field">
              <label htmlFor="smw-wiz-target">{L.wizTarget}</label>
              <input
                id="smw-wiz-target"
                type="date"
                className="smw-input"
                data-testid="smw-wiz-target"
                value={targetISO}
                onChange={(e) => setTargetISO(e.target.value)}
              />
            </div>
          </div>

          <div className="smw-grid3">
            <div className="smw-card">
              <span className="smw-kpi-l">{L.wizDefaultCal}</span>
              <select
                className="smw-input"
                aria-label={L.calAria}
                data-testid="smw-cal-picker"
                data-feature="SMW40"
                value={defaultCal}
                onChange={(e) => setDefaultCal(e.target.value)}
              >
                {SIMPLE_CALENDAR_PRESETS.map((c: any) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
              <small className="smw-home-sub">{L.wizCalHint}</small>
            </div>

            <div className="smw-card">
              <span className="smw-kpi-l">{L.wizCrewCaps}</span>
              <div className="smw-wiz-chip-row">
                {(baseBlueprint.resources || []).map((r: any) => {
                  const val = crewCaps[r.id] != null ? crewCaps[r.id] : r.cap;
                  return (
                    <label key={r.id} className="smw-wiz-chip-row" style={{ fontSize: 'var(--fs-xs)' }}>
                      <span>{r.id}</span>
                      <input
                        type="number"
                        min={1}
                        max={99}
                        className="smw-input"
                        style={{ width: 54 }}
                        aria-label={r.name}
                        value={val}
                        onChange={(e) => setCrewCaps((prev) => ({ ...prev, [r.id]: Math.max(1, Number(e.target.value) || 1) }))}
                      />
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="smw-card" data-testid="smw-wiz-cpm-preview" data-feature="SMW41">
              <span className="smw-kpi-l">{L.wizPreview}</span>
              <div className="smw-kpi-v" data-testid="smw-wiz-finish">{preview.finishISO}</div>
              <div className="smw-wiz-chip-row">
                <span className={'smw-pill ' + (preview.deltaVsTarget != null && preview.deltaVsTarget > 0 ? 'warn' : 'ok')}>
                  {preview.deltaVsTarget != null
                    ? `${preview.deltaVsTarget > 0 ? '+' : ''}${preview.deltaVsTarget}d`
                    : L.wizOnTarget}
                </span>
                <span className="smw-pill acc">{`${preview.criticalCount} ${L.wizCritLbl}`}</span>
                <span className={'smw-pill ' + (preview.overloadCount > 0 ? 'bad' : 'ok')}>
                  {`${preview.overloadCount} ${L.wizOverLbl}`}
                </span>
              </div>
            </div>
          </div>

          <div className="smw-wiz-row">
            <div className="smw-wiz-chip-row">
              <span className="smw-kpi-l">{L.wizPhaseCals}</span>
              {phases.map((ph) => {
                const cur = phaseCals[ph] || defaultCal;
                const next = cur === 'wd5' ? 'wd6' : cur === 'wd6' ? 'all7' : 'wd5';
                const shortLbl = SIMPLE_CALENDAR_PRESETS.find((c: any) => c.id === cur)?.short || cur;
                return (
                  <button
                    key={ph}
                    type="button"
                    className={'smw-btn sm' + (phaseCals[ph] ? ' on' : '')}
                    data-feature="SMW40"
                    onClick={() => setPhaseCals((prev) => ({ ...prev, [ph]: next }))}
                  >
                    {`${ph}: ${shortLbl}`}
                  </button>
                );
              })}
            </div>
            <span className="smw-wiz-chip-row">
              <button type="button" className="smw-btn sm" onClick={() => setWizOpen(false)}>{L.wizCancel}</button>
              <button
                type="button"
                className="smw-btn pri sm"
                data-testid="smw-wizard-lock-bl"
                data-feature="SMW41"
                onClick={() => {
                  onApplyWizard(preview);
                  setWizOpen(false);
                }}
              >
                {L.wizVerifyLock}
              </button>
            </span>
          </div>
        </div>
      ) : null}

      <div className="smw-card" data-testid="smw-blueprint-grid" data-feature="SMW38">
        <div className="smw-home-hd">
          <b>{L.bpSectionTitle}</b>
          <span className="smw-pill ok">{L.bpCleanBadge}</span>
        </div>

        <div className="smw-grid2">
          {SIMPLE_BLUEPRINTS.map((bp: any) => {
            // the four cards otherwise announce two shared bare names; compose the card
            // title into the announced name and tooltip, visible labels stay plain
            const wizName = `${L.bpCustomize}: ${bp.name}`;
            const openName = `${L.bpOpen}: ${bp.name}`;
            return (
            <div key={bp.key} className="smw-bp-card" data-testid={'smw-bp-card-' + bp.key}>
              <div className="smw-wf-top">
                <b>{bp.name}</b>
                <span className="smw-pill acc">{bp.tag}</span>
              </div>
              <div className="smw-bp-meta">{`${bp.acts} ${L.actsWord} · ${bp.phases} ${L.bpPhasesWord} · ${bp.calendarsLabel}`}</div>
              <div className="smw-bp-risk">
                <b>{L.bpChallenge}</b> {bp.bottleneck}
              </div>
              <div className="smw-bp-foot">
                <button
                  type="button"
                  className="smw-btn sm"
                  data-testid={'smw-bp-wiz-' + bp.key}
                  data-feature="SMW39"
                  title={wizName}
                  aria-label={wizName}
                  onClick={() => openWizardFor(bp.key)}
                >
                  {L.bpCustomize}
                </button>
                <button
                  type="button"
                  className="smw-btn pri sm"
                  data-testid={'smw-bp-open-' + bp.key}
                  data-feature="SMW38"
                  title={openName}
                  aria-label={openName}
                  onClick={() => onOpenBlueprint(bp.key)}
                >
                  {L.bpOpen}
                </button>
              </div>
            </div>
            );
          })}
        </div>
      </div>

      <div className="smw-card" data-feature="SMW42">
        <div className="smw-home-hd">
          <b>{L.snapTitle}</b>
          <button type="button" className="smw-btn sm" data-testid="smw-home-save-snap" onClick={onSaveSnapshot}>
            {L.snapSaveNow}
          </button>
        </div>
        {!snapshots.length ? (
          <p className="smw-home-sub">{L.snapEmpty}</p>
        ) : (
          snapshots.slice(0, 4).map((sn, idx) => (
            <div key={sn.id} className="smw-snap-row">
              <span>
                <b>{sn.label}</b> · <small className="smw-home-sub">{`${sn.when} · ${sn.acts} ${L.actsWord}`}</small>
              </span>
              <button
                type="button"
                className="smw-btn sm"
                data-testid={idx === 0 ? 'smw-snapshot-restore' : 'smw-snapshot-restore-' + idx}
                data-feature="SMW42"
                onClick={() => onRestoreSnapshot(sn)}
              >
                {L.snapRestore}
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
