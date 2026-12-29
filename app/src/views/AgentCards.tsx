// Question card (AST-009) and key outputs (AST-010) of an agent reply. Loaded with the first agent reply (AgentTab lazy), not with the app.
import type { CSSProperties } from 'react';
import React, { useState } from 'react';
import { tr, addStrings } from '../i18n/index.js';
import hub from '../i18n/ws/hub.json' with { type: 'json' };
import { keyOutputs } from '../agent/keyOutputs.js';
import OverlayBars from './analysis/forensics/OverlayBars.tsx';
import { dm } from '../analysis/forensics/rev.ts';

interface CardOption {
  id: string;
  label: string;
  recommended?: boolean;
}

interface AgentQuestionCard {
  id: string;
  question: string;
  selected?: string | null;
  answered?: string | null;
  options: CardOption[];
}

interface AgentOutputItem {
  kind: string;
  label: string;
  open?: unknown;
  download?: { name: string; text: string; mime: string };
}

interface OpenChipItem {
  feature: string;
  name?: string;
  props?: Record<string, unknown>;
}

interface ImpactVisualData {
  ev: unknown;
  evIso: string;
  more: number;
  [k: string]: unknown;
}

export interface AgentCardsView {
  onAgentOpenOutput?: (target: unknown) => void;
  onAgentDownload?: (name: string, text: string, mime: string) => void;
  onAgentCard?: (t: unknown, optId: string) => void;
}

export interface AgentCardsMessage {
  t?: unknown;
  card?: AgentQuestionCard | null;
  proposal?: { edits?: unknown[]; [k: string]: unknown } | null;
  raw?: { visual?: ImpactVisualData | null; opens?: OpenChipItem[]; [k: string]: unknown } | null;
}

export interface AgentCardsProps {
  m: AgentCardsMessage;
  v: AgentCardsView;
}

// Radio options with the recommended one preselected; Send answers once and locks the card.
function QuestionCard({ card, onSend }: { card: AgentQuestionCard; onSend: (optId: string) => void }) {
  const [pick, setPick] = useState<string | null>(card.selected ?? null);
  const done = card.answered != null;
  return (
    <fieldset data-testid="agent-card" disabled={done} style={{ marginTop: 8, border: '1px solid var(--line)', borderRadius: 8, padding: '6px 10px' }}>
      <legend style={{ fontSize: 12, fontWeight: 600 }}>{card.question}</legend>
      {card.options.map(o => (
        <label key={o.id} style={{ display: 'block', fontSize: 12, padding: '2px 0' }}>
          <input type="radio" name={'card-' + card.id} checked={(done ? card.answered : pick) === o.id} onChange={() => setPick(o.id)} /> {o.label}{o.recommended ? ' (' + tr('agenttab.recommended') + ')' : ''}
        </label>
      ))}
      {!done ? <button type="button" disabled={pick == null} onClick={() => pick != null && onSend(pick)} data-testid="agent-card-send" style={{ marginTop: 4, fontSize: 12, padding: '3px 10px', borderRadius: 4, border: '1px solid var(--ok)', background: 'var(--ok)', color: '#fff' }}>{tr('agenttab.card_send')}</button> : null}
    </fieldset>
  );
}

// What the reply produced: edits, views, project sources, documents; each with Open and Download.
function KeyOutputs({ outputs, v }: { outputs: AgentOutputItem[]; v: AgentCardsView }) {
  if (!outputs.length) return null;
  return (
    <div data-testid="agent-outputs" style={{ marginTop: 8, fontSize: 12 }}>
      <div style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('agenttab.outputs')}</div>
      {outputs.map((o, i) => (
        <div key={o.kind + i} style={{ display: 'flex', gap: 6, alignItems: 'center', padding: '2px 0' }}>
          <span style={{ flex: 1 }}>{o.label}</span>
          {o.open ? <button type="button" className="ref-chip" onClick={() => v.onAgentOpenOutput?.(o.open)}>{tr('agenttab.open')}</button> : null}
          {o.download ? <button type="button" className="ref-chip" onClick={() => v.onAgentDownload?.(o.download!.name, o.download!.text, o.download!.mime)}>{tr('agenttab.download')}</button> : null}
        </div>
      ))}
    </div>
  );
}

addStrings(hub);
// home-hub HUB-024 in Assist: the features the reply names (its opens) as Open chips; off Home wsOpen opens them as a float (the kbChat path)
function OpenChips({ opens, v }: { opens?: OpenChipItem[]; v: AgentCardsView }) {
  if (!opens || !opens.length || !v.onAgentOpenOutput) return null;
  return (
    <div className="ref-chips" role="group" aria-label={tr('ws.hub.opens_label')} data-testid="agent-opens" style={{ marginTop: 7, display: 'flex', flexWrap: 'wrap', gap: 4 }}>
      {opens.map(o => (
        <button key={o.feature} type="button" className="ref-chip" data-testid={'agent-open-' + o.feature} onClick={() => v.onAgentOpenOutput && v.onAgentOpenOutput({ feature: o.feature, props: o.props })}>
          {tr('ws.hub.open_chip', { name: o.name || o.feature })}
        </button>))}
    </div>
  );
}

// TIA-004 · the impact of a fragnet answer as split bars: unimpacted outline over the impacted bar, the fragnet in its own colour
function ImpactVisual({ o }: { o: ImpactVisualData }) {
  const key: Array<[string, CSSProperties]> = [['forensics.unimpacted', { border: '1px solid var(--line-2)' }], ['forensics.impacted', { background: 'var(--bad)' }], ['forensics.fragnet', { background: '#E0A43A' }]];
  return (
    <div data-testid="agent-visual" style={{ marginTop: 8, border: '1px solid var(--line)', borderRadius: 8, overflow: 'hidden', background: 'var(--surface)' }}>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', fontSize: 10.5, color: 'var(--text-2)', padding: '4px 8px' }}><b>{tr('forensics.overlay_title')}</b>{key.map(([k, s]) => <span key={k}><i style={{ display: 'inline-block', width: 12, height: 6, marginRight: 4, ...s }} />{tr(k)}</span>)}</div>
      <OverlayBars o={o as never} ev={o.ev as never} label={tr('forensics.overlay_title')} evText={tr('forensics.event_line', { date: dm(o.evIso) })} W={440} />
      {o.more > 0 ? <div style={{ fontSize: 10.5, color: 'var(--muted)', padding: '2px 8px 4px' }}>{tr('forensics.overlay_more', { n: o.more })}</div> : null}
    </div>);
}

export default function AgentCards({ m, v }: AgentCardsProps) {
  const outputs = keyOutputs({ ...m.raw, proposal: m.proposal ? { ...m.proposal, rows: m.proposal.edits } : null }) as AgentOutputItem[]; // the proposal as the card shows it (before / after text)
  return <>{m.raw && m.raw.visual ? <ImpactVisual o={m.raw.visual} /> : null}{m.card ? <QuestionCard card={m.card} onSend={(optId) => v.onAgentCard?.(m.t, optId)} /> : null}<KeyOutputs outputs={outputs} v={v} /><OpenChips opens={m.raw && m.raw.opens ? m.raw.opens : undefined} v={v} /></>;
}
