import { BrandMark } from '../views/BrandMark.tsx';
import React, { useEffect, useRef, useState } from 'react';
import * as Engine from '../engine/engine.js';
import { tr, useLocale } from '../i18n/index.ts';
import { createDemo, gapPct, type DemoRunner } from './demo.ts';

export interface LandingProps {
  E?: any;
  autoRun?: boolean;
}

export interface LandingSnapshot {
  cpm: number;
  first: number;
  best: number;
  iter: number;
  total: number;
  done: boolean;
  name: string;
  unit: string;
  activities: number;
  resources: number;
}

// Landing page (T-15-01): open to visitors, no sign-in. Levels the small Riverside Depot sample live in the
// browser (the engine's own sample; the demo and benchmark project, 1km road #5, opens from the link beside Open app) and shows the finish moving towards the CPM bound. Opened at /welcome or ?landing (main.jsx).
const snap = (d: DemoRunner): LandingSnapshot => ({ cpm: d.cpm, first: d.first, best: d.best, iter: d.iter, total: d.total, done: d.done, name: d.name, unit: d.unit, activities: d.activities, resources: d.resources });

export default function Landing({ E = Engine, autoRun = true }: LandingProps) {
  useLocale();
  const demo = useRef<DemoRunner | null>(null);
  const [s, setS] = useState<LandingSnapshot>(() => snap(demo.current = createDemo(E)));
  const [run, setRun] = useState(0);
  useEffect(() => {
    if (!autoRun && !run) return undefined;
    const d = demo.current = createDemo(E);
    setS(snap(d));
    let t: ReturnType<typeof setTimeout> | null = null;
    const tick = () => { d.step(20); setS(snap(d)); if (!d.done) t = setTimeout(tick, 30); };
    t = setTimeout(tick, 400);
    return () => { if (t != null) clearTimeout(t); };
  }, [run]); // eslint-disable-line react-hooks/exhaustive-deps
  const scale = (v: number) => (v / (s.first * 1.08)) * 100 + '%';
  const bar = (label: string, v: number, color: string, id: string) => (
    <div style={{ display: 'grid', gridTemplateColumns: '150px minmax(0, 1fr) 90px', gap: 10, alignItems: 'center' }}>
      <span className="lbl">{label}</span>
      <div style={{ position: 'relative', height: 18, background: 'var(--card-2, #EFE7D6)', borderRadius: 4 }}>
        <i style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: scale(v), background: color, borderRadius: 4, transition: 'width .25s' }} />
        <i style={{ position: 'absolute', left: scale(s.cpm), top: -4, bottom: -4, borderLeft: '2px dashed #0f172a' }} />
      </div>
      <b className="mono" data-testid={id}>{v} {s.unit}</b>
    </div>
  );
  return (
    <div className="an" data-testid="landing" style={{ minHeight: '100vh', background: 'var(--bg, #F2F2F2)', display: 'flex', justifyContent: 'center', padding: '48px 16px', boxSizing: 'border-box' }}>
      <div style={{ width: 'min(880px, 100%)', display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 9 }} title="Solvarium · Scheduling & Planning Intelligence"><BrandMark size={30} id="sv-g-landing" /><b style={{ fontSize: 18 }}>Solvarium</b><span className="cap">Scheduling &amp; Planning Intelligence</span></span><div style={{ flexGrow: 1 }} />
          <a className="btn sm" href="./?demo" data-testid="landing-demo" style={{ textDecoration: 'none' }}>{tr('landing.open_demo')}</a>
          <a className="btn sm" href="./" data-testid="landing-open" style={{ textDecoration: 'none' }}>{tr('landing.open_app')}</a>
          <a className="btn primary sm" href="./?signup" data-testid="landing-signup" style={{ textDecoration: 'none' }}>{tr('auth.start_trial')}</a>
        </div>
        <h1 style={{ margin: 0, fontSize: 30, lineHeight: 1.2 }}>{tr('landing.headline')}</h1>
        <p style={{ margin: 0, fontSize: 15, maxWidth: 640 }}>{tr('landing.sub')}</p>
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '14px 16px' }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
            <b>{s.name}</b><span className="cap">{tr('landing.sample', { a: s.activities, r: s.resources })}</span>
            <div style={{ flexGrow: 1 }} />
            <span className="cap mono" data-testid="landing-iter">{tr('landing.iterations', { n: s.iter, total: s.total })}</span>
          </div>
          {bar(tr('landing.cpm_bound'), s.cpm, '#99d9d8', 'landing-cpm')}
          {bar(tr('landing.first_pass'), s.first, '#a5b4fc', 'landing-first')}
          {bar(tr('landing.airl_best'), s.best, '#0f172a', 'landing-best')}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span data-testid="landing-gap" style={{ fontSize: 13 }}>{tr('landing.gap', { gap: gapPct(s.best, s.cpm), saved: s.first - s.best, unit: s.unit })}</span>
            <div style={{ flexGrow: 1 }} />
            <button className="btn sm" type="button" disabled={!s.done} onClick={() => setRun(r => r + 1)} data-testid="landing-rerun">{tr('landing.run_again')}</button>
          </div>
          <span className="cap">{tr('landing.note')}</span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
          {['import', 'level', 'check'].map(k => (
            <div key={k} className="card" style={{ padding: '10px 12px' }}><b>{tr('landing.f_' + k)}</b><span className="cap" style={{ display: 'block' }}>{tr('landing.f_' + k + '_sub')}</span></div>
          ))}
        </div>
        <p className="cap" data-testid="landing-marks" style={{ margin: 0 }}>{tr('landing.marks')}</p>
      </div>
    </div>
  );
}
