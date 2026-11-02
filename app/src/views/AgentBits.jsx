import React, { useContext, useEffect, useRef, useState } from 'react';
import { splitHashPills } from '../agent/agent.js';
import { formatElapsed } from '../agent/steps.js';
import { pillLabel } from '../agent/mentions.js';
import { rosterById } from '../agent/roster.js';
import { tr } from '../i18n/index.js';
import { G } from '../workspace/shell/glyphs.jsx';

// Small PlanLab-style pieces shared by AgentTab and the drawer: the spark
// avatar, the progressive processing log, collapsible match rows and the
// tiny markdown renderer (bold, lists, #pills).

const mono = "var(--font-mono)";
const pillStyle = { display: 'inline-block', background: 'var(--card-2)', borderRadius: 4, padding: '0 5px', margin: '0 1px', fontWeight: 600 };

// AGT-010: a number of a reply that agent/sources.js traced to the schedule is a link; the tooltip names the value, a click opens it.
// nums = [{ at, len, tip, id?, to? }] with offsets into the whole reply; base = where this piece starts in it.
const numStyle = { font: 'inherit', color: 'inherit', background: 'none', border: 0, borderBottom: '1px dotted var(--line-2)', padding: 0, cursor: 'pointer' };
function linkNums(s, from, nums, onNum) {
  const out = []; let last = 0;
  for (const n of nums) {
    const a = n.at - from;
    if (a < last || a + n.len > s.length) continue;
    const t = s.slice(a, a + n.len);
    out.push(s.slice(last, a), <button key={n.at} type="button" className="num-src" style={numStyle} title={n.tip} aria-label={t + ' · ' + n.tip} onClick={() => onNum && onNum(n)}>{t}</button>);
    last = a + n.len;
  }
  return last ? [...out, s.slice(last)] : s;
}

// PillLabels: () => Map (mentions.js pillLabels), read only when a pill shows. A P6 WBS mentioned by its code path reads as its name, the path is the tooltip.
export const PillLabels = React.createContext(null);
export function InlineHashes({ text, nums, base = 0, onNum }) {
  const get = useContext(PillLabels);
  if (!text) return null;
  const parts = splitHashPills(text), labels = get && parts.some(p => p.type === 'pill') ? get() : null;
  let at = base;
  return (
    <>
      {parts.map((p, i) => {
        const from = at; at += p.len || p.value.length;
        const shown = labels && p.type === 'pill' ? '#' + pillLabel(p.value.slice(1), labels) : p.value;
        return p.type === 'pill'
          ? <span key={'h' + i} style={pillStyle} className="inline-pill" title={shown !== p.value ? p.value : undefined}>{shown}</span>
          : <span key={'t' + i}>{nums ? linkNums(p.value, from, nums, onNum) : p.value}</span>;
      })}
    </>
  );
}

export function AgentAvatar({ size = 22 }) {
  return (
    <span aria-hidden style={{ width: size, height: size, borderRadius: '50%', background: 'var(--ink)', color: 'var(--on-ink)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
      <svg viewBox="0 0 24 24" width={size * 0.58} height={size * 0.58}>
        <path fill="currentColor" d="M12 2.5l1.6 6.1L20 10l-6.4 1.4L12 17.5l-1.6-6.1L4 10l6.4-1.4L12 2.5zm6.5 11.2l.9 3.4 3.4.9-3.4.9-.9 3.4-.9-3.4-3.4-.9 3.4-.9.9-3.4zM5.2 15.8l.55 2.05 2.05.55-2.05.55-.55 2.05-.55-2.05-2.05-.55 2.05-.55.55-2.05z" />
      </svg>
    </span>
  );
}

// x = { nums, onNum, base }: the number links of the reply and the offset of `text` in it
function inline(text, keyPrefix, x = {}) {
  const parts = [], base = x.base || 0;
  const re = /\*\*(.+?)\*\*/g;
  let last = 0, m, i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(<InlineHashes key={keyPrefix + 't' + i} text={text.slice(last, m.index)} {...x} base={base + last} />);
    parts.push(<strong key={keyPrefix + 'b' + i}><InlineHashes text={m[1]} {...x} base={base + m.index + 2} /></strong>);
    last = m.index + m[0].length; i++;
  }
  if (last < text.length) parts.push(<InlineHashes key={keyPrefix + 'e'} text={text.slice(last)} {...x} base={base + last} />);
  return parts;
}

/** **bold**, "- " / "1. " lists, blank-line paragraphs, #pills; `nums` turns the traced numbers into links. */
export function Markdown({ text, nums, onNum }) {
  const lines = String(text || '').split('\n');
  const blocks = [];
  let list = null;
  let k = 0, at = 0;
  const flush = () => {
    if (!list) return;
    const Tag = list.ordered ? 'ol' : 'ul';
    blocks.push(<Tag key={'l' + k++} style={{ margin: '4px 0 4px 18px', padding: 0 }}>{list.items.map((n, i) => <li key={i} style={{ margin: '1px 0' }}>{n}</li>)}</Tag>);
    list = null;
  };
  for (const line of lines) {
    const ul = line.match(/^\s*[-*•]\s+(.*)$/);
    const ol = line.match(/^\s*(\d+)[.)]\s+(.*)$/);
    const x = nums ? { nums, onNum, base: at } : undefined; at += line.length + 1;
    if (ul || ol) {
      const ordered = !!ol;
      const body = ul ? ul[1] : ol[2];
      const content = inline(body, 'i' + k++, x && { ...x, base: x.base + line.length - body.length });
      if (!list || list.ordered !== ordered) { flush(); list = { ordered, items: [content] }; }
      else list.items.push(content);
      continue;
    }
    flush();
    if (line.trim() === '') { blocks.push(<div key={'s' + k++} style={{ height: 6 }} />); continue; }
    blocks.push(<div key={'p' + k++}>{inline(line, 'p' + k, x)}</div>);
  }
  flush();
  return <>{blocks}</>;
}

/**
 * Progressive processing log. While `active`, steps reveal one by one and the
 * last one shows a live timer; when done, all steps show with their elapsed
 * time, greyed and indented like PlanLab's "thinking" log.
 */
export function ProcessingSteps({ steps, active = false, compact = false }) {
  const [visible, setVisible] = useState(active ? 0 : (steps || []).length);
  const [now, setNow] = useState(() => Date.now());
  const start = useRef(Date.now());

  useEffect(() => {
    start.current = Date.now();
    setVisible(active ? 0 : (steps || []).length);
  }, [steps, active]);

  useEffect(() => {
    if (!active) return;
    const n = (steps || []).length;
    if (visible >= n) return;
    const t = setTimeout(() => setVisible(v => Math.min(n, v + 1)), 240 + (visible % 3) * 90);
    return () => clearTimeout(t);
  }, [active, steps, visible]);

  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(id);
  }, [active]);

  const shown = (steps || []).slice(0, active ? Math.max(1, visible) : (steps || []).length);
  if (!shown.length) return null;
  return (
    <div aria-live="polite" style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: compact ? 10.5 : 11, color: 'var(--muted)', lineHeight: 1.5, marginBottom: active || !compact ? 0 : 8 }}>
      {shown.map((s, i) => {
        const isLast = active && i === shown.length - 1 && visible < (steps || []).length;
        const ms = isLast ? now - start.current : s.elapsedMs;
        return (
          <div key={s.id} style={{ display: 'flex', gap: 8, alignItems: 'baseline', paddingLeft: Math.min(i, 4) * 10, opacity: isLast ? 1 : 0.8 }}>
            <span style={{ flex: 1, minWidth: 0, fontFamily: s.mono ? mono : undefined, fontSize: s.mono ? (compact ? 10 : 11) : undefined }}>
              {isLast ? <span style={{ animation: 'blinkDot 1s infinite', marginRight: 4 }}>●</span> : <span style={{ color: 'var(--dim)', marginRight: 4 }}>✓</span>}
              {s.team ? tr('ws.asst.team_worked', { name: rosterById(s.team).name }) : s.merge ? tr('ws.asst.merge') : s.label}
              {s.detail ? <span style={{ color: 'var(--dim)' }}> · <InlineHashes text={s.detail} /></span> : null}
            </span>
            <span style={{ fontFamily: mono, fontSize: compact ? 9.5 : 11, color: 'var(--dim)', flex: 'none' }}>{formatElapsed(ms)}</span>
          </div>
        );
      })}
    </div>
  );
}

/** The Agent page's fold over a finished reply's steps: "7 steps · 1.7s". They stay listed until it is pressed, as before it. */
export function StepsFold({ steps }) {
  const [open, setOpen] = useState(true);
  if (!(steps || []).length) return null;
  const team = steps.find(s => s.team), work = steps.filter(s => !s.team && !s.merge);
  return <>
    <button type="button" className="btn ghost ag-tiny" aria-expanded={open} onClick={() => setOpen(o => !o)}><G n="check" s={13} />{tr('ws.asst.steps', { n: work.length, time: formatElapsed(steps[steps.length - 1].elapsedMs) })}{team ? ' · ' + rosterById(team.team).name : ''}<G n={open ? 'chevu' : 'chevd'} s={12} /></button>
    {open ? <ProcessingSteps steps={steps} /> : null}
  </>;
}

/** "✓ N items matching "x" ▾" rows; expand to the activities, click to focus the Gantt. flat: sizes of the Agent page. */
export function MatchRows({ groups, onFocus, flat }) {
  const [open, setOpen] = useState({});
  if (!groups || !groups.length) return null;
  return (
    <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 3 }}>
      {groups.map(g => {
        const isOpen = !!open[g.key];
        const canOpen = g.items && g.items.length > 0;
        return (
          <div key={g.key} style={{ background: 'var(--card)', borderRadius: 5, overflow: 'hidden' }}>
            <button type="button" onClick={() => canOpen && setOpen(o => ({ ...o, [g.key]: !isOpen }))} aria-expanded={isOpen}
              style={{ display: 'flex', width: '100%', alignItems: 'center', gap: 6, padding: '4px 8px', border: 'none', background: 'transparent', cursor: canOpen ? 'pointer' : 'default', fontFamily: mono, fontSize: flat ? 11 : 10.5, color: 'var(--muted)', textAlign: 'left' }}>
              <span style={{ color: 'var(--ok-ink)' }}>✓</span>
              <span style={{ flex: 1 }}>{tr(g.count === 1 ? 'agentbits.item_matching' : 'agentbits.items_matching', { count: g.count, label: g.label })}</span>
              {canOpen ? <span style={{ transform: isOpen ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }}>▾</span> : null}
            </button>
            {isOpen ? (
              <div style={{ padding: '2px 8px 6px', display: 'flex', flexDirection: 'column', gap: 2, maxHeight: 160, overflowY: 'auto' }}>
                {g.items.map(it => (
                  <button key={it.id} type="button" onClick={() => onFocus && onFocus(it.id)} title={tr('agentbits.show_on_gantt')}
                    style={{ display: 'flex', gap: 8, alignItems: 'baseline', padding: '2px 4px', border: 'none', background: 'transparent', cursor: onFocus ? 'pointer' : 'default', textAlign: 'left', fontSize: flat ? 12 : 11.5, color: 'var(--text)', borderRadius: 4 }}
                    className="hv-paper">
                    <span className="inline-pill" style={pillStyle}>#{it.id}</span>
                    <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.label.replace(/^\S+\s/, '')}</span>
                    {it.detail ? <span style={{ fontFamily: mono, fontSize: flat ? 11 : 9.5, color: 'var(--muted)', flex: 'none' }}>{it.detail}</span> : null}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
