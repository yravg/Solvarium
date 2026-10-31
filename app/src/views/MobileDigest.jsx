// FEAT-10 phone view (/#tab=mobile): a read-only, one-column digest of the open schedule for the owner on a phone. No editing, no desktop shell.
// KPI tiles, next milestones with their move against the project baseline (when one is set and stored), critical path, open alerts.
import React from 'react';
import { digestModel, baselineDays } from '../workspace/logic/digest.js';
import { baselineOf } from '../workspace/logic/versions.js';
import { tr } from '../i18n/index.js';

const box = { background: '#fff', border: '1px solid var(--line)', borderRadius: 8, padding: '8px 10px' };
export default function MobileDigest({ app }) {
  const p = app.project, cpm = app.baseline, st = app.state;
  const [bl, setBl] = React.useState(null);
  const ref = p ? baselineOf(p) : null;
  React.useEffect(() => {
    let dead = false; setBl(null);
    const store = app.projApi; if (!ref || !store || !store.loadVersion) return undefined;
    (async () => {
      try {
        const rows = await store.projects(), pr = rows.find(x => x.code === (ref.code || (app._custom && app._custom.proj && app._custom.proj.code))), c = pr && pr.cutoffs.find(x => String(x.ver) === ref.version);
        if (c) { const v = await store.loadVersion(c.id); if (!dead) setBl(baselineDays(app.E, v.project)); }
      } catch { /* no baseline column */ }
    })();
    return () => { dead = true; };
  }, [p, ref && ref.code, ref && ref.version]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!st.ready || !p || !cpm) return <div style={{ padding: 16 }} data-testid="mobile-loading">{tr('mobile.loading')}</div>;
  const dg = digestModel({ project: p, cpm, res: app.leveled, startISO: st.startDate, baseline: bl });
  const H = ({ children }) => <h2 style={{ fontSize: 15, margin: '16px 0 6px' }}>{children}</h2>;
  const Row = ({ l, r, testid }) => <li data-testid={testid} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '6px 0', borderBottom: '1px solid var(--line)' }}><b style={{ fontWeight: 600 }}>{l}</b><span style={{ color: 'var(--muted)', fontSize: 12, whiteSpace: 'nowrap' }}>{r}</span></li>;
  return (
    <div data-testid="mobile-digest" style={{ minHeight: '100vh', background: 'var(--panel)', color: 'var(--text)', fontFamily: 'system-ui, sans-serif', fontSize: 14, padding: '12px 12px 24px', maxWidth: 560, margin: '0 auto', boxSizing: 'border-box' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
        <h1 style={{ fontSize: 17, margin: 0 }}>{p.name || st.customName || 'Schedule'}</h1>
        <a href="#tab=dash" style={{ fontSize: 12, color: '#1F6F5C' }} data-testid="mobile-full">{tr('mobile.full')}</a>
      </header>
      <div style={{ color: 'var(--muted)', fontSize: 12, margin: '2px 0 10px' }}>{tr('mobile.readonly')}</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
        {dg.kpis.map(k => <div key={k.key} style={box} data-testid={'mobile-kpi-' + k.key}><b style={{ display: 'block', fontSize: 18, color: k.tone === 'bad' ? '#D9482B' : k.tone === 'good' ? '#1F6F5C' : undefined }}>{k.value}</b><span style={{ color: '#5C6B60', fontSize: 12 }}>{tr('mobile.k_' + k.key)}</span></div>)}
      </div>
      <H>{tr('mobile.milestones')}</H>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>{dg.milestones.length ? dg.milestones.map(m => <Row key={m.id} testid={'mobile-ms-' + m.id} l={m.id + ' ' + m.name} r={m.date + (m.delta != null ? ' ' + m.arrow + ' ' + (m.delta > 0 ? '+' : '') + m.delta + ' d' : '')} />) : <Row l={tr('mobile.none')} r="" />}</ul>
      <H>{tr('mobile.critical')}</H>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>{dg.critical.length ? dg.critical.map(c => <Row key={c.id} testid={'mobile-crit-' + c.id} l={c.id + ' ' + c.name} r={c.start + ' → ' + c.finish} />) : <Row l={tr('mobile.none')} r="" />}</ul>
      <H>{tr('mobile.alerts')}</H>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>{dg.alerts.length ? dg.alerts.map((a, i) => <Row key={i} l={a.title} r={a.status.replace('_', ' ')} />) : <Row l={tr('mobile.no_alerts')} r="" />}</ul>
    </div>
  );
}
