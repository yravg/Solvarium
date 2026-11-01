// Shared B1 pieces for page content, ported from app/vendor/yravg-ui. How to use them: src/design/DESIGN.md "Shared pieces". Look: ui.css, loaded by main.jsx.
// Text comes in as props, so strings stay with the page's i18n; every piece passes a testid through.
import React, { forwardRef, useId, useState } from 'react';

const cx = (...c) => c.filter(Boolean).join(' ');

// Next enabled item for an arrow, Home or End key; null when the key does nothing.
export function nextItem(key, items, value, rtl) {
  const on = items.filter(i => !i.disabled), n = on.length, at = on.findIndex(i => i.value === value);
  const step = { ArrowRight: rtl ? -1 : 1, ArrowDown: 1, ArrowLeft: rtl ? 1 : -1, ArrowUp: -1 }[key];
  if (!n) return null;
  if (key === 'Home') return on[0];
  if (key === 'End') return on[n - 1];
  return step ? on[(at + step + n) % n] : null;
}

// One tab stop in a group; the arrows move it and choose the item, as a radio group and tabs do.
function rove(e, items, value, onChange) {
  const rtl = getComputedStyle(e.currentTarget).direction === 'rtl', next = nextItem(e.key, items, value, rtl);
  if (!next) return;
  e.preventDefault();
  onChange(next.value);
  e.currentTarget.parentElement.querySelectorAll('button')[items.indexOf(next)]?.focus();
}
const tabStop = (items, value, it) => it.value === value || (!items.some(i => i.value === value) && it === items.find(i => !i.disabled));

// The library select is a styled native select, so keyboard, mobile pickers and tests' selectOption stay right. Give it a Field or an aria-label.
export const Select = forwardRef(function Select({ options, quiet, className, children, ...rest }, ref) {
  return (
    <select ref={ref} {...rest} className={cx('ui-select', quiet && 'quiet', className)}>
      {options ? options.map(o => {
        const { value, label, disabled } = typeof o === 'object' ? o : { value: o, label: o };
        return <option key={value} value={value} disabled={disabled}>{label}</option>;
      }) : children}
    </select>
  );
});

export const Input = forwardRef(function Input({ invalid, className, type = 'text', ...rest }, ref) {
  return <input ref={ref} type={type} {...rest} aria-invalid={invalid ? 'true' : undefined} className={cx('ui-input', className)} />;
});

export function Field({ label, hint, error, testid, children }) {
  return (
    <label className="ui-field" data-testid={testid}>
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
      {error && <small className="ui-field-error" role="alert">{error}</small>}
    </label>
  );
}

// Reuses .seg and .pill, the skin of every segmented control in the app.
export function Segmented({ label, items, value, onChange, disabled, testid }) {
  return (
    <div className="seg ui-seg" role="radiogroup" aria-label={label} data-testid={testid}>
      {items.map(it => (
        <button key={it.value} type="button" role="radio" aria-checked={it.value === value} className={cx('pill', it.value === value && 'on')}
          tabIndex={tabStop(items, value, it) ? 0 : -1} disabled={disabled || it.disabled} title={it.title} data-testid={it.testid}
          onClick={() => onChange(it.value)} onKeyDown={e => rove(e, items, value, onChange)}>{it.label}</button>
      ))}
    </div>
  );
}

// Flat underlined tabs (DESIGN.md: sub-screens). The page renders the panel.
export function Tabs({ label, items, value, onChange, testid }) {
  return (
    <div className="ui-tabs" role="tablist" aria-label={label} data-testid={testid}>
      {items.map(it => (
        <button key={it.value} type="button" role="tab" aria-selected={it.value === value} className="ui-tab"
          tabIndex={tabStop(items, value, it) ? 0 : -1} disabled={it.disabled} title={it.title} data-testid={it.testid}
          onClick={() => onChange(it.value)} onKeyDown={e => rove(e, items, value, onChange)}>{it.label}{it.count != null && <small>{it.count}</small>}</button>
      ))}
    </div>
  );
}

export function FilterChips({ label, items, selected, onToggle, testid }) {
  return (
    <div className="ui-chips" role="toolbar" aria-label={label} data-testid={testid}>
      {items.map(it => (
        <button key={it.value} type="button" className="ui-chip" aria-pressed={selected.includes(it.value)} disabled={it.disabled} title={it.title}
          data-testid={it.testid} onClick={() => onToggle(it.value)}>{it.label}{it.count != null && <small>{it.count}</small>}</button>
      ))}
    </div>
  );
}

// Takes the page's own <thead> and <tbody>, so rows, testids and cell inputs stay as they are. Other props go on the <table>; widths go in a <colgroup>.
export function Table({ label, dense, sheet, testid, className, children, ...rest }) {
  return (
    <div className="ui-table-wrap" tabIndex={0} role="region" aria-label={label} data-testid={testid}>
      <table {...rest} className={cx('ui-table', dense && 'dense', sheet && 'sheet', className)}>{children}</table>
    </div>
  );
}

export function Th({ num, sort, onSort, className, children, ...rest }) {
  const aria = sort === 'asc' ? 'ascending' : sort === 'desc' ? 'descending' : onSort ? 'none' : undefined;
  return (
    <th scope="col" aria-sort={aria} {...rest} className={cx(num && 'num', className) || undefined}>
      {onSort ? <button type="button" className="ui-th-sort" onClick={onSort}>{children}</button> : children}
    </th>
  );
}

// A row with a fold button in its first cell. `cols` counts every cell of the row, the fold cell too.
export function ExpandRow({ open, onToggle, label, cols, panel, testid, children }) {
  return (
    <>
      <tr data-testid={testid}>
        <td className="ui-fold"><button type="button" aria-expanded={!!open} aria-label={label} onClick={onToggle} /></td>
        {children}
      </tr>
      {open && <tr className="ui-fold-panel"><td colSpan={cols}>{panel}</td></tr>}
    </>
  );
}

// One figure. `signal` sits at the right of the label line. In a KpiBand the cells share their rules.
export function KpiTile({ label, value, unit, note, tone, hero, signal, onClick, title, testid, className, ...rest }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag {...rest} type={onClick ? 'button' : undefined} className={cx('ui-kpi', hero && 'hero', className)} onClick={onClick} title={title} data-testid={testid}>
      <span className="ui-kpi-l"><span>{label}</span>{signal}</span>
      <span className={cx('ui-kpi-v', tone)}>{value}{unit != null && <small>{unit}</small>}</span>
      {note != null && <span className="ui-kpi-n">{note}</span>}
    </Tag>
  );
}

export function KpiBand({ cols, label, testid, children }) {
  return <div className="ui-kpis" role="group" aria-label={label} style={{ '--kpi-cols': cols }} data-testid={testid}>{children}</div>;
}

// tone: ok, warn, bad, or none for neutral. A neutral label with no state stays a .tag.
export function StatusPill({ tone, dot = true, title, testid, children }) {
  return <span className={cx('ui-pill', tone)} title={title} data-testid={testid}>{dot && <i className="ui-dot" aria-hidden="true" />}{children}</span>;
}

export function Meter({ value, max = 100, label, tone, testid }) {
  const pct = max > 0 && value > 0 ? Math.min(100, value / max * 100) : 0;
  return <div className={cx('ui-meter', tone)} role="meter" aria-valuenow={value || 0} aria-valuemin={0} aria-valuemax={max} aria-label={label} data-testid={testid}><i style={{ width: pct + '%' }} /></div>;
}

// A ruled surface, no box: a head row of title, meta and actions, then the body. `pad` for text; a Table sits flush.
export function Section({ title, meta, actions, pad, testid, children }) {
  const id = useId(), head = title != null || meta != null || actions != null;
  return (
    <section className="ui-section" aria-labelledby={title != null ? id : undefined} data-testid={testid}>
      {head && (
        <div className="ui-section-head">
          {title != null && <h3 id={id}>{title}</h3>}
          {meta != null && <span className="ui-section-meta">{meta}</span>}
          {actions != null && <span className="ui-section-actions">{actions}</span>}
        </div>
      )}
      <div className={cx('ui-section-body', pad && 'pad')}>{children}</div>
    </section>
  );
}

// A block of a rail that folds. The body stays mounted when closed, so drafts and testids inside it survive. `open` and `onToggle` take over when the page opens it itself.
export function Fold({ title, meta, actions, open, onToggle, defaultOpen = true, testid, children }) {
  const [own, setOwn] = useState(defaultOpen), on = open ?? own;
  return (
    <section className="ui-foldblock" data-testid={testid}>
      <div className="ui-foldblock-head">
        <button type="button" aria-expanded={on} onClick={() => (onToggle ? onToggle(!on) : setOwn(!on))}><i aria-hidden="true" />{title}</button>
        {meta != null && <span className="ui-section-meta">{meta}</span>}
        {actions != null && <span className="ui-section-actions">{actions}</span>}
      </div>
      <div className="ui-foldblock-body" hidden={!on}>{children}</div>
    </section>
  );
}

// Actions are children, usually one .btn. workspace/EmptyState.jsx adds the preset kinds on top of this piece.
export function EmptyState({ title, body, testid, children }) {
  return (
    <div className="empty ui-empty" role="status" data-testid={testid}>
      <b>{title}</b>
      <span>{body}</span>
      {children && <div>{children}</div>}
    </div>
  );
}

export function SourceNote({ title, testid, children }) {
  return <aside className="ui-source" data-testid={testid}>{title && <b>{title}</b>}<span>{children}</span></aside>;
}

export function Skeleton({ lines = 3, label, testid }) {
  return <div className="ui-skeleton" role="status" aria-label={label} data-testid={testid}>{Array.from({ length: lines }, (_, i) => <i key={i} />)}</div>;
}

// items: { value, label, icon, disabled, testid }, or { heading } for a group title.
export function SideNav({ label, items, value, onChange, testid }) {
  return (
    <nav className="ui-sidenav" aria-label={label} data-testid={testid}>
      {items.map(it => it.heading
        ? <h4 key={it.heading}>{it.heading}</h4>
        : <button key={it.value} type="button" aria-current={it.value === value ? 'true' : undefined} disabled={it.disabled} title={it.title} data-testid={it.testid}
            onClick={() => onChange(it.value)}>{it.icon}<span>{it.label}</span></button>)}
    </nav>
  );
}

export function Stepper({ label, steps, value, onChange, testid }) {
  return (
    <ol className="ui-steps" aria-label={label} data-testid={testid}>
      {steps.map(s => (
        <li key={s.value}>
          <button type="button" className={s.value === value ? 'on' : undefined} aria-current={s.value === value ? 'step' : undefined} disabled={s.disabled} title={s.title}
            data-testid={s.testid} onClick={() => onChange(s.value)}>{s.label}</button>
        </li>
      ))}
    </ol>
  );
}
