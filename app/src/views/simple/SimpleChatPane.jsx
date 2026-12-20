import React, { useState } from 'react';
import { SIMPLE_PLAYBOOKS, CADENCE_PLAYBOOKS } from '../../agent/simplePlaybooks.js';
import { L } from './simpleLabels.js';

const fmtSignedVal = (n, suffix = '') => {
  const v = Number(n) || 0;
  const rounded = Math.round(v * 100) / 100;
  return `${rounded > 0 ? '+' : ''}${rounded}${suffix}`;
};

const fmtSignedUsd = (n) => {
  const v = Math.round(Number(n) || 0);
  const sign = v > 0 ? '+' : (v < 0 ? '-' : '');
  return `${sign}$${Math.abs(v).toLocaleString('en-US')}`;
};

export default function SimpleChatPane({
  width, collapsed, onToggleCollapse, onResizeStart,
  messages, busy, holdAgent, onTakeOver, onHandBack,
  onRunPlaybook, onRunCadence, onSendQuestion, onApplyProposal, onUndoProposal,
  onForkWhatIf, onPreviewDiff, onOpenSources,
}) {
  const [input, setInput] = useState('');

  if (collapsed) {
    return (
      <aside className="smw-chat collapsed" data-screen="S06" data-testid="smw-chat-collapsed" data-feature="SMW34">
        <button type="button" className="smw-btn sm" data-testid="smw-chat-expand" title={L.expandChat} onClick={onToggleCollapse}>»</button>
      </aside>
    );
  }

  const submit = () => {
    const q = input.trim();
    if (!q || busy) return;
    setInput('');
    onSendQuestion(q);
  };

  return (
    <>
      <aside className="smw-chat" style={{ width }} data-screen="S06" data-testid="smw-chat-pane">
        <div className="smw-chat-hd">
          <span>{L.skedyTitle}</span>
          <span className="smw-pill ok" data-testid="smw-local-engine-pill" data-feature="SMW33">{L.localEng}</span>
          <button type="button" className="smw-btn sm" style={{ marginLeft: 'auto' }} data-testid="smw-chat-collapse" data-feature="SMW34" title={L.collapseChat} onClick={onToggleCollapse}>«</button>
        </div>

        <div className="smw-chat-pb" data-testid="smw-playbooks" data-feature="SMW31">
          {SIMPLE_PLAYBOOKS.map((pb) => (
            <button
              key={pb.id}
              type="button"
              className="smw-pb-btn"
              data-testid={'smw-' + pb.id}
              disabled={busy}
              onClick={() => onRunPlaybook(pb.id)}
            >
              <span>{pb.label}</span>
              <small>{pb.desc}</small>
            </button>
          ))}
        </div>
        {onRunCadence ? (
          <div className="smw-chat-pb" data-testid="smw-cadence-playbooks" data-feature="SMW31">
            <small style={{ gridColumn: '1 / -1', fontWeight: 600, opacity: 0.78 }}>{L.skedyCadenceHead}</small>
            {CADENCE_PLAYBOOKS.map((cb) => (
              <button
                key={cb.id}
                type="button"
                className="smw-pb-btn"
                data-testid={'smw-' + cb.id}
                disabled={busy}
                onClick={() => onRunCadence(cb.id)}
              >
                <span>{cb.label}</span>
                <small>{cb.desc}</small>
              </button>
            ))}
          </div>
        ) : null}

        <div className="smw-chat-log" data-testid="smw-chat-log">
          {!messages.length ? <div className="smw-msg">{L.chatEmpty}</div> : null}
          {messages.map((m) => (
            <div key={m.id} className={'smw-msg' + (m.role === 'user' ? ' user' : '')} data-testid={'smw-msg-' + m.id}>
              <div>{m.title ? <b>{`${m.title}: `}</b> : null}{m.text}</div>
              {m.proposal ? (
                <div className="smw-prop" data-testid="smw-proposal-card" data-feature="SMW32">
                  {m.proposal.metrics ? (
                    <div className="smw-prop-row">
                      <span>{L.lblFinish} <b>{m.proposal.metrics.finishBefore}</b> → <b>{m.proposal.metrics.finishAfter}</b></span>
                      <span>{L.lblOver} <b>{`${m.proposal.metrics.overBefore} → ${m.proposal.metrics.overAfter}`}</b></span>
                      <span>{L.lblAff} <b>{m.proposal.metrics.affected}</b></span>
                    </div>
                  ) : null}
                  {m.proposal.valueMeta ? (
                    <div className="smw-prop-row" data-testid="smw-value-strip" data-feature="SDV20">
                      <span data-testid="smw-val-dfinish">{L.lblDeltaFin} <b>{fmtSignedVal(m.proposal.valueMeta.deltaFinishWd, ' wd')}</b></span>
                      <span data-testid="smw-val-dev">{L.lblDeltaEV} <b>{fmtSignedUsd(m.proposal.valueMeta.deltaEV ?? m.proposal.valueMeta.deltaV)}</b></span>
                      <span data-testid="smw-val-dptarget">{L.lblDeltaPTgt} <b>{fmtSignedVal(m.proposal.valueMeta.deltaPTarget, '%')}</b></span>
                      <span data-testid="smw-val-dbuffer">{L.lblDeltaBuf} <b>{fmtSignedVal(m.proposal.valueMeta.deltaBufferPct, '%')}</b></span>
                      <span>{L.lblPDrag} <b>{m.proposal.valueMeta.topPDrag}</b></span>
                      <span className={'smw-pill ' + (m.proposal.valueMeta.zone === 'creation' ? 'ok' : 'acc')}>{m.proposal.valueMeta.zone}</span>
                    </div>
                  ) : null}
                  {m.proposal.changes && m.proposal.changes.length > 0 ? (
                    <ul className="smw-prop-list">
                      {m.proposal.changes.slice(0, 5).map((c, idx) => (
                        <li key={idx}><b>{c.actId}</b> {`${c.name}: ${c.change}`}</li>
                      ))}
                    </ul>
                  ) : null}
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {m.proposal.applyPlan && m.proposal.applyPlan.kind === 'level' ? (
                      <button type="button" className="smw-btn sm" data-testid="smw-prop-preview" onClick={() => onPreviewDiff(m.proposal.applyPlan)}>{L.prevDiff}</button>
                    ) : null}
                    {m.proposal.applyPlan && onForkWhatIf ? (
                      <button type="button" className="smw-btn sm" data-testid="smw-prop-fork" data-feature="SDV21" onClick={() => onForkWhatIf(m.id, m.proposal)}>{L.forkWhatIf}</button>
                    ) : null}
                    {m.proposal.applyPlan && m.status !== 'applied' ? (
                      <button type="button" className="smw-btn pri sm" data-testid="smw-prop-apply" onClick={() => onApplyProposal(m.id, m.proposal.applyPlan)}>{L.apply}</button>
                    ) : null}
                    {m.status === 'applied' ? (
                      <>
                        <span className="smw-pill ok">{L.applied}</span>
                        <button type="button" className="smw-btn sm" data-testid="smw-prop-undo" onClick={() => onUndoProposal(m.id)}>{L.undo}</button>
                      </>
                    ) : null}
                  </div>
                </div>
              ) : null}
              {m.sources && m.sources.length > 0 ? (
                <div style={{ marginTop: 6, display: 'flex', gap: 5, flexWrap: 'wrap' }} data-feature="SMW35">
                  <button type="button" className="smw-btn sm" data-testid="smw-source-chip" onClick={() => onOpenSources(m.sources, m.title || L.sources)}>
                    {`${L.sources} (${m.sources.length})`}
                  </button>
                  {holdAgent ? (
                    <button type="button" className="smw-btn sm" onClick={onTakeOver}>{L.takeOver}</button>
                  ) : (
                    <button type="button" className="smw-btn sm" onClick={onHandBack}>{L.handBack}</button>
                  )}
                </div>
              ) : null}
            </div>
          ))}
        </div>

        <div className="smw-chat-foot">
          <textarea
            className="smw-chat-in"
            aria-label={L.askAria}
            placeholder={L.askPh}
            data-testid="smw-chat-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } }}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="smw-pill acc">{L.askBefore}</span>
            <button type="button" className="smw-btn pri sm" data-testid="smw-chat-send" disabled={busy || !input.trim()} onClick={submit}>{L.send}</button>
          </div>
        </div>
      </aside>
      <div className="smw-splitter" data-testid="smw-chat-splitter" data-feature="SMW34" onMouseDown={onResizeStart} title={L.resizeTip} />
    </>
  );
}
