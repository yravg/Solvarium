// GEN-006 template picker: pick a corporate template, fill its parameters, build.
import { useState } from 'react';
import type { ChangeEvent, CSSProperties } from 'react';
import * as E from '../engine/engine.js';
import { listTemplates, readTemplate, saveTemplate, buildTemplate } from '../workspace/logic/templateLib.js';

export interface TemplateParam {
  key: string;
  label?: string;
  type?: string;
  min?: number;
  max?: number;
  default?: string | number;
}

export interface TemplateSpec {
  name: string;
  params?: TemplateParam[];
  [key: string]: any;
}

export interface TemplatePickerProps {
  t: (key: string, params?: Record<string, unknown>) => string;
  lang: string;
  onResult: (result: any) => void;
}

const field: CSSProperties = { fontSize: 13, padding: '6px 10px', borderRadius: 6, border: '1px solid var(--line-2)', background: 'var(--surface)', color: 'var(--text)' };
const lab: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11.5, color: 'var(--muted)' };
const store = () => { try { return localStorage; } catch { return { getItem: () => null, setItem() {} }; } };
const today = () => new Date().toISOString().slice(0, 10);

export default function TemplatePicker({ t, lang, onResult }: TemplatePickerProps) {
  const [list, setList] = useState<TemplateSpec[]>(() => listTemplates(store()));
  const [i, setI] = useState(0);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [start, setStart] = useState(today());
  const [err, setErr] = useState('');
  const tpl = list[i] || list[0];
  const pick = (n: number) => { setI(n); setVals({}); onResult(null); };
  const load = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    const r = f.size > 2e6 ? { error: 'The file is larger than 2 MB.' } : readTemplate(await f.text());
    if (r.error || !('template' in r) || !r.template) return setErr(f.name + ': ' + (r.error || 'Invalid template'));
    setErr('');
    try { saveTemplate(store(), r.template); } catch { /* storage full or blocked */ }
    const next = [...list.filter((x) => x.name !== r.template.name), r.template];
    setList(next); pick(next.length - 1);
  };
  return (
    <div data-testid="builder-tpl" style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '10px 12px', borderRadius: 10, background: 'var(--surface)', border: '1px solid var(--line)' }}>
      <div style={{ fontSize: 12, color: 'var(--muted)' }}>{t('builder.tpl_hint')}</div>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <label style={lab}>{t('builder.tpl_pick')}
          <select value={i} onChange={(e) => pick(+e.target.value)} style={field} data-testid="tpl-select">
            {list.map((x, n) => <option key={n} value={n}>{x.name.replace(/\{(\w+)\}/g, '…')}</option>)}
          </select>
        </label>
        <label style={lab}>{t('builder.tpl_file')}
          <input type="file" accept=".json,application/json" onChange={load} data-testid="tpl-file" style={{ fontSize: 12 }} />
        </label>
      </div>
      {err ? <div role="alert" data-testid="tpl-error" style={{ fontSize: 12, color: '#A83A22' }}>{err}</div> : null}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        {(tpl.params || []).map((p) => (
          <label key={p.key} style={lab}>{p.label || p.key}
            <input type={p.type === 'number' ? 'number' : 'text'} min={p.min} max={p.max} value={vals[p.key] ?? p.default ?? ''} aria-label={p.label || p.key}
              onChange={(e) => setVals((v) => ({ ...v, [p.key]: e.target.value }))} data-testid={'tpl-param-' + p.key} style={{ ...field, width: p.type === 'number' ? 120 : 180 }} />
          </label>
        ))}
        <label style={lab}>{t('builder.label_start')}
          <input type="date" value={start} onChange={(e) => setStart(e.target.value)} aria-label={t('builder.label_start')} data-testid="tpl-start" style={field} />
        </label>
        <button type="button" data-testid="tpl-build" onClick={() => onResult(buildTemplate(E, tpl, vals, { start, lang }, today()))}
          style={{ ...field, background: 'var(--ok)', borderColor: 'var(--ok)', color: 'var(--on-ink)', fontWeight: 600, cursor: 'pointer' }}>{t('builder.tpl_build')}</button>
      </div>
    </div>
  );
}
