// Small controls of the Skill Lab and Quality pages, on the boards' look (lab.css lq- classes). Text comes in as props, already translated.
import React from 'react';
import './lab.css';

export const Page = ({ title, desc, wide, children, testid }) => (
  <div className="lq" data-testid={testid}><div className={'lq-col' + (wide ? ' wide' : '')}>
    {title ? <h1 className="lq-h">{title}</h1> : null}{desc ? <p className="lq-d">{desc}</p> : null}{children}
  </div></div>
);
export const Card = ({ title, desc, right, children, testid, cls = '' }) => (
  <section className={'lq-card ' + cls} data-testid={testid} aria-label={typeof title === 'string' ? title : undefined}>
    {title || right ? <div className="lq-ch">{title}<span className="lq-sp" />{right}</div> : null}
    {desc ? <div className="lq-cd">{desc}</div> : null}{children}
  </section>
);
export const Row = ({ title, desc, lock, children }) => (
  <div className={'lq-r' + (lock ? ' lk' : '')}><div className="lq-rt"><b>{title}</b>{desc ? <span>{desc}</span> : null}{lock ? <span className="lq-why">{lock}</span> : null}</div>
    <div className="lq-rc">{children}</div></div>
);
export const Pill = ({ k = '', children, title }) => <span className={'lq-pl ' + k} title={title}>{children}</span>;
export const Btn = ({ k = '', children, onClick, disabled, label, testid, title }) => (
  <button type="button" className={'lq-bt ' + k} onClick={onClick} disabled={disabled} aria-label={label} title={title} data-testid={testid}>{children}</button>
);
export const Toggle = ({ on, onChange, disabled, label, testid }) => (
  <button type="button" role="switch" aria-checked={!!on} aria-label={label} className={'lq-tg' + (on ? ' on' : '') + (disabled ? ' dis' : '')} disabled={disabled}
    onClick={() => onChange && onChange(!on)} data-testid={testid}><i /></button>
);
export const Seg = ({ items, value, onChange, label }) => (
  <span className="lq-sg" role="group" aria-label={label}>{items.map(([v, t]) => <button type="button" key={v} aria-pressed={v === value} onClick={() => onChange(v)}>{t}</button>)}</span>
);
export const Select = ({ value, onChange, options, label, width, testid }) => (
  <select className="lq-sl" value={value} aria-label={label} style={width ? { minWidth: width } : undefined} onChange={(e) => onChange(e.target.value)} data-testid={testid}>
    {options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
  </select>
);
export const Input = ({ value, onChange, label, placeholder, width, testid, grow }) => (
  <input className={'lq-in' + (grow ? ' w' : '')} value={value} aria-label={label} placeholder={placeholder} style={width ? { minWidth: width } : undefined}
    onChange={(e) => onChange(e.target.value)} data-testid={testid} />
);
export const Tabs = ({ items, value, onChange, label }) => (
  <div className="lq-tabs" role="tablist" aria-label={label}>{items.map(([v, t]) => <button type="button" role="tab" key={v} aria-selected={v === value} onClick={() => onChange(v)} data-testid={'tab-' + v}>{t}</button>)}</div>
);
export const Table = ({ heads, widths = [], rows, num = [], label }) => (
  <table className="lq-t" aria-label={label}><colgroup>{heads.map((_, i) => <col key={i} style={widths[i] ? { width: widths[i] } : undefined} />)}</colgroup>
    <thead><tr>{heads.map((h, i) => <th key={i} className={num.includes(i) ? 'num' : undefined} scope="col">{h}</th>)}</tr></thead>
    <tbody>{rows.map((r, j) => <tr key={r.key || j}>{r.cells.map((c, i) => <td key={i} className={num.includes(i) ? 'num' : undefined}>{c}</td>)}</tr>)}</tbody></table>
);
/** Pass-rate bar (sk-bar), value 0..100. */
export const Bar = ({ pct, k = '' }) => <><span className={'sk-bar ' + k} aria-hidden="true"><i style={{ width: pct + '%' }} /></span>{pct}%</>;
export const Banner = ({ k = '', children }) => <div className={'lq-bn ' + k} role={k === 'bad' ? 'alert' : 'status'}>{children}</div>;
export const Empty = ({ children }) => <div className="lq-empty">{children}</div>;
/** One numbered step row (sk-step). */
export const Step = ({ n, title, detail, right }) => <div className="sk-step"><span className="n">{n}</span><b>{title}</b><span className="lq-mu">{detail}</span><span className="lq-sp" />{right}</div>;
/** Line diff (sk-diff): rows { op, text }. */
export const Diff = ({ rows, label }) => (
  <div className="sk-diff" role="group" aria-label={label}>{rows.map((d, i) => <div key={i} className={d.op === '+' ? 'a' : d.op === '-' ? 'd' : undefined}>{(d.op === ' ' ? '  ' : d.op + ' ') + d.text}</div>)}</div>
);
export const fmtTime = (ms) => (ms == null ? '' : new Date(ms).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }));
export const lsStore = () => { try { return globalThis.localStorage || null; } catch { return null; } };
