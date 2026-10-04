// Question card (AST-009) and key outputs (AST-010) of an agent reply. Loaded with the first agent reply (AgentTab lazy), not with the app.
import React, { useState } from 'react';
import { tr } from '../i18n/index.js';
import { keyOutputs } from '../agent/keyOutputs.js';

// Radio options with the recommended one preselected; Send answers once and locks the card.
function QuestionCard({ card, onSend }) {
  const [pick, setPick] = useState(card.selected ?? null);
  const done = card.answered != null;
  return (
    <fieldset data-testid="agent-card" disabled={done} style={{ marginTop: 8, border: '1px solid #E4DAC4', borderRadius: 8, padding: '6px 10px' }}>
      <legend style={{ fontSize: 12, fontWeight: 600 }}>{card.question}</legend>
      {card.options.map(o => (
        <label key={o.id} style={{ display: 'block', fontSize: 12, padding: '2px 0' }}>
          <input type="radio" name={'card-' + card.id} checked={(done ? card.answered : pick) === o.id} onChange={() => setPick(o.id)} /> {o.label}{o.recommended ? ' (' + tr('agenttab.recommended') + ')' : ''}
        </label>
      ))}
      {!done ? <button type="button" disabled={pick == null} onClick={() => onSend(pick)} data-testid="agent-card-send" style={{ marginTop: 4, fontSize: 12, padding: '3px 10px', borderRadius: 4, border: '1px solid #2F6B4F', background: '#2F6B4F', color: '#fff' }}>{tr('agenttab.card_send')}</button> : null}
    </fieldset>
  );
}

// What the reply produced: edits, views, project sources, documents; each with Open and Download.
function KeyOutputs({ outputs, v }) {
  if (!outputs.length) return null;
  return (
    <div data-testid="agent-outputs" style={{ marginTop: 8, fontSize: 12 }}>
      <div style={{ fontSize: 11, color: '#8A8264' }}>{tr('agenttab.outputs')}</div>
      {outputs.map((o, i) => (
        <div key={o.kind + i} style={{ display: 'flex', gap: 6, alignItems: 'center', padding: '2px 0' }}>
          <span style={{ flex: 1 }}>{o.label}</span>
          {o.open ? <button type="button" className="ref-chip" onClick={() => v.onAgentOpenOutput(o.open)}>{tr('agenttab.open')}</button> : null}
          {o.download ? <button type="button" className="ref-chip" onClick={() => v.onAgentDownload(o.download.name, o.download.text, o.download.mime)}>{tr('agenttab.download')}</button> : null}
        </div>
      ))}
    </div>
  );
}

export default function AgentCards({ m, v }) {
  const outputs = keyOutputs({ ...m.raw, proposal: m.proposal ? { ...m.proposal, rows: m.proposal.edits } : null }); // the proposal as the card shows it (before / after text)
  return <>{m.card ? <QuestionCard card={m.card} onSend={(optId) => v.onAgentCard(m.t, optId)} /> : null}<KeyOutputs outputs={outputs} v={v} /></>;
}
