import { useState } from 'react';
import type { CSSProperties, ReactElement } from 'react';
import { CATEGORIES } from '../../../analysis/reports/portfolio.js';
import { tr } from '../../../i18n/index.js';

export interface GateHardStop {
  check: string;
  label: string;
}

export interface GateRules {
  name: string;
  minScore: number;
  hardStops: GateHardStop[];
  categoryMin: Record<string, number>;
}

export interface GateEditorProps {
  gates: GateRules;
  onSave: (rules: GateRules) => string | null;
  onCancel: () => void;
}

// Gate rules editor (T-57-02): scheme name, minimum score, hard-stop checkboxes per DCMA check and a minimum per category.
// onSave(rules) → null when stored, or the problem in plain words (shown under the form, nothing stored).
const label = (id: string): string => id.replace(/^dcma-/, '').replace(/-/g, ' ');
const field: CSSProperties = { height: 24, fontSize: 11.5, padding: '0 6px', border: '1px solid var(--line-2)', borderRadius: 5, boxSizing: 'border-box' };

export default function GateEditor({ gates, onSave, onCancel }: GateEditorProps): ReactElement {
  const [g, setG] = useState<{ name: string; minScore: number | string; hardStops: GateHardStop[]; categoryMin: Record<string, number> }>(() => ({
    ...gates, hardStops: [...gates.hardStops], categoryMin: { ...gates.categoryMin },
  }));
  const [err, setErr] = useState<string | null>(null);
  const hard = new Set(g.hardStops.map(h => h.check));
  const toggle = (id: string): void => setG({ ...g, hardStops: hard.has(id) ? g.hardStops.filter(h => h.check !== id) : [...g.hardStops, { check: id, label: label(id) }] });
  const setMin = (k: string, v: string): void => { const m = { ...g.categoryMin }; if (v === '') delete m[k]; else m[k] = Number(v); setG({ ...g, categoryMin: m }); };
  const save = (): void => { const e = onSave({ ...g, minScore: Number(g.minScore) }); setErr(e || null); };
  return (
    <div data-testid="gate-editor" style={{ border: '1px solid var(--line-2)', borderRadius: 8, padding: '8px 12px', display: 'flex', flexDirection: 'column', gap: 8, fontSize: 11.5 }}>
      <div style={{ display: 'grid', gridTemplateColumns: '96px minmax(0, 1fr)', gap: '6px 10px', alignItems: 'center' }}>
        <span className="lbl">{tr('projects.gate_scheme')}</span><input style={field} value={g.name} onChange={e => setG({ ...g, name: e.target.value })} aria-label={tr('projects.gate_scheme')} />
        <span className="lbl">{tr('projects.minimum_score')}</span><input style={{ ...field, width: 70 }} type="number" min="0" max="100" value={g.minScore} onChange={e => setG({ ...g, minScore: e.target.value })} aria-label={tr('projects.minimum_score')} />
      </div>
      <div className="lbl">{tr('projects.hard_stops_fail_returns')}</div>
      {(Object.entries(CATEGORIES) as Array<[string, string[]]>).map(([cat, ids]) => (
        <div key={cat} style={{ display: 'grid', gridTemplateColumns: '96px minmax(0, 1fr) 64px', gap: 10, alignItems: 'start' }}>
          <span className="mono" style={{ fontSize: 10.5, color: 'var(--muted)' }}>{cat}</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '2px 10px' }}>
            {ids.map(id => <label key={id} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}><input type="checkbox" checked={hard.has(id)} onChange={() => toggle(id)} />{label(id)}</label>)}
          </div>
          <input style={{ ...field, width: 64 }} type="number" min="0" max="100" placeholder={tr('projects.category_min_none')} value={g.categoryMin[cat] ?? ''} onChange={e => setMin(cat, e.target.value)} aria-label={tr('projects.category_min_for', { cat })} />
        </div>
      ))}
      {err ? <div role="alert" style={{ color: 'var(--bad-ink)' }}>{err}</div> : null}
      <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
        <button className="btn ghost sm" type="button" onClick={onCancel}>{tr('projects.cancel')}</button>
        <button className="btn primary sm" type="button" onClick={save}>{tr('projects.save_gates')}</button>
      </div>
    </div>
  );
}
