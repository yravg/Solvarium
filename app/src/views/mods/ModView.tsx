// @ts-nocheck
// MOD-002: the renderer of a SolvaMod's view tree (plugins/viewTree.js normalizeView). Every value is a React text child, so markup in a view
// ("<script>") shows as text; nothing here sets HTML. A button can only ask for a proposal (onPropose(changeSet), MOD-003).
import React from 'react';
import './mods.css';

const Badge = ({ n }) => <span className={'smod-badge' + (n.tone ? ' ' + n.tone : '')}>{n.text}</span>;
const Inline = ({ n }) => (n.type === 'badge' ? <Badge n={n} /> : <span className={n.tone ? 'smod-' + n.tone : undefined}>{n.text}</span>);

export default function ModView({ view, onPropose, busy = false, compact = false }: Record<string, any>) {
  return (
    <div className={'smod-view' + (compact ? ' compact' : '')}>
      {(view || []).map((n, i) => {
        if (n.type === 'text') return compact ? <span key={i} className={n.tone ? 'smod-' + n.tone : undefined}>{n.text} </span> : <p key={i} className={n.tone ? 'smod-' + n.tone : undefined}>{n.text}</p>;
        if (n.type === 'badge') return <Badge key={i} n={n} />;
        if (n.type === 'list') {
          const L = n.ordered ? 'ol' : 'ul';
          return <L key={i} className="smod-list">{n.items.map((x, j) => <li key={j}><Inline n={x} /></li>)}</L>;
        }
        if (n.type === 'table') return (
          <table key={i} className="smod-table">
            <thead><tr>{n.columns.map((c, j) => <th key={j} scope="col">{c}</th>)}</tr></thead>
            <tbody>{n.rows.map((r, j) => <tr key={j}>{r.map((c, k) => <td key={k}><Inline n={c} /></td>)}</tr>)}</tbody>
          </table>);
        if (n.type === 'button') return <button key={i} type="button" className="smod-btn" disabled={busy || !onPropose} data-testid="smod-propose" onClick={() => onPropose(n.propose)}>{n.label}</button>;
        return null;
      })}
    </div>
  );
}
