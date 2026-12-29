// FEAT-10 phone view (/#tab=mobile): a read-only, one-column digest of the open schedule for the owner on a phone.
import React from 'react';
import type { CSSProperties, FormEvent, ReactNode } from 'react';
import { digestModel, baselineDays } from '../workspace/logic/digest.js';
import { baselineOf } from '../workspace/logic/versions.js';
import { tr } from '../i18n/index.js';
import { bestEffort } from '../util/safe.js';

export interface MobileDigestProps {
  app: any;
}

interface DigestKpi {
  key: string;
  value: string | number;
  tone?: string;
}

interface DigestMilestone {
  id: string;
  name: string;
  date: string;
  delta?: number | null;
  arrow?: string;
}

interface DigestCritical {
  id: string;
  name: string;
  start: string;
  finish: string;
}

interface DigestAlert {
  title: string;
  status: string;
}

interface DigestModelResult {
  kpis: DigestKpi[];
  milestones: DigestMilestone[];
  critical: DigestCritical[];
  alerts: DigestAlert[];
}

const box: CSSProperties = { background: '#fff', border: '1px solid var(--line)', borderRadius: 8, padding: '8px 10px' };
const plain = (t: unknown): string => String(t || '').replace(/\*\*/g, '').replace(/^#+\s*/gm, '');

export default function MobileDigest({ app }: MobileDigestProps) {
  const p = app.project, cpm = app.baseline, st = app.state;
  const [bl, setBl] = React.useState<any>(null);
  const [q, setQ] = React.useState('');
  const [from, setFrom] = React.useState<number | null>(null);
  const ref = p ? baselineOf(p) : null;
  React.useEffect(() => {
    let dead = false; setBl(null);
    const store = app.projApi; if (!ref || !store || !store.loadVersion) return undefined;
    (async () => {
      try {
        const rows = await store.projects();
        const pr = rows.find((x: any) => x.code === (ref.code || (app._custom && app._custom.proj && app._custom.proj.code)));
        const c = pr && pr.cutoffs.find((x: any) => String(x.ver) === ref.version);
        if (c) { const v = await store.loadVersion(c.id); if (!dead) setBl(baselineDays(app.E, v.project)); }
      } catch { /* no baseline column */ }
    })();
    return () => { dead = true; };
  }, [p, ref && ref.code, ref && ref.version]);
  if (!st.ready || !p || !cpm) return <div style={{ padding: 16 }} data-testid="mobile-loading">{tr('mobile.loading')}</div>;
  const dg: DigestModelResult = digestModel({ project: p, cpm, res: app.leveled, startISO: st.startDate, baseline: bl });
  const msgs: any[] = (st.agent && st.agent.msgs) || [];
  const busy = !!(st.agent && st.agent.busy);
  const reply = from == null ? null : msgs.slice(from).find((m: any) => m.role === 'agent');
  const ask = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const t = q.trim();
    if (!t || busy) return;
    setFrom(msgs.length);
    setQ('');
    Promise.resolve(app.agentSend(t)).catch(bestEffort('phone ask: a turn that threw shows no reply'));
  };
  const H = ({ children }: { children: ReactNode }) => <h2 style={{ fontSize: 15, margin: '16px 0 6px' }}>{children}</h2>;
  const Row = ({ l, r, testid }: { l: string; r: string; testid?: string }) => (
    <li data-testid={testid} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '6px 0', borderBottom: '1px solid var(--line)' }}>
      <b style={{ fontWeight: 600 }}>{l}</b><span style={{ color: 'var(--muted)', fontSize: 12, whiteSpace: 'nowrap' }}>{r}</span>
    </li>
  );
  return (
    <div data-testid="mobile-digest" style={{ minHeight: '100vh', background: 'var(--panel)', color: 'var(--text)', fontFamily: 'system-ui, sans-serif', fontSize: 14, padding: '12px 12px 24px', maxWidth: 560, margin: '0 auto', boxSizing: 'border-box' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
        <h1 style={{ fontSize: 17, margin: 0 }}>{p.name || st.customName || 'Schedule'}</h1>
        <a href="#tab=dash" style={{ fontSize: 12, color: '#1F6F5C' }} data-testid="mobile-full">{tr('mobile.full')}</a>
      </header>
      <div style={{ color: 'var(--muted)', fontSize: 12, margin: '2px 0 10px' }}>{tr('mobile.readonly')}</div>
      <form onSubmit={ask} style={{ display: 'flex', gap: 8, margin: '0 0 10px' }} data-testid="mobile-ask">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr('mobile.ask_ph')} aria-label={tr('mobile.ask')} data-testid="mobile-ask-text" enterKeyHint="send"
          style={{ flex: 1, minWidth: 0, font: 'inherit', padding: '8px 10px', border: '1px solid var(--line-2)', borderRadius: 8, background: 'var(--surface)', color: 'inherit' }} />
        <button type="submit" disabled={busy || !q.trim()} data-testid="mobile-ask-send" style={{ font: 'inherit', fontWeight: 600, padding: '8px 14px', borderRadius: 8, border: 0, background: 'var(--accent)', color: 'var(--on-accent)', opacity: busy || !q.trim() ? 0.55 : 1 }}>{tr('mobile.ask_btn')}</button>
      </form>
      {from != null ? <div role="status" aria-live="polite" data-testid="mobile-ask-reply" style={{ ...box, whiteSpace: 'pre-wrap', fontSize: 13, lineHeight: 1.5, marginBottom: 10 }}>
        {reply ? plain(reply.text) + (reply.proposal ? '\n\n' + tr('mobile.ask_proposal') : '') : tr('mobile.asking')}</div> : null}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
        {dg.kpis.map((k) => <div key={k.key} style={box} data-testid={'mobile-kpi-' + k.key}><b style={{ display: 'block', fontSize: 18, color: k.tone === 'bad' ? '#C2410C' : k.tone === 'good' ? '#1F6F5C' : undefined }}>{k.value}</b><span style={{ color: '#636363', fontSize: 12 }}>{tr('mobile.k_' + k.key)}</span></div>)}
      </div>
      <H>{tr('mobile.milestones')}</H>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>{dg.milestones.length ? dg.milestones.map((m) => <Row key={m.id} testid={'mobile-ms-' + m.id} l={m.id + ' ' + m.name} r={m.date + (m.delta != null ? ' ' + m.arrow + ' ' + (m.delta > 0 ? '+' : '') + m.delta + ' d' : '')} />) : <Row l={tr('mobile.none')} r="" />}</ul>
      <H>{tr('mobile.critical')}</H>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>{dg.critical.length ? dg.critical.map((c) => <Row key={c.id} testid={'mobile-crit-' + c.id} l={c.id + ' ' + c.name} r={c.start + ' → ' + c.finish} />) : <Row l={tr('mobile.none')} r="" />}</ul>
      <H>{tr('mobile.alerts')}</H>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>{dg.alerts.length ? dg.alerts.map((a, i) => <Row key={i} l={a.title} r={a.status.replace('_', ' ')} />) : <Row l={tr('mobile.no_alerts')} r="" />}</ul>
    </div>
  );
}
