import type { ReactElement } from 'react';
import { Fold } from '../../../design/ui/index.jsx';
import { studioParts, studioPreset, type StudioDraft, type StudioPart, type StudioPreset, type StudioScope } from '../../../analysis/reports/studio.ts';

const presets: Array<[Exclude<StudioPreset, 'custom'>, string]> = [['executive', 'Executive'], ['analytical', 'Analytical'], ['full', 'Full']];
const metadata = [['title', 'Report title'], ['subtitle', 'Subtitle'], ['author', 'Author'], ['reference', 'Document reference']] as const;

export function ReportComposition({ report, draft, parts, update, stored }: {
  report: string;
  draft: StudioDraft;
  parts: StudioPart[];
  update: (patch: Partial<StudioDraft>) => void;
  stored: boolean;
}): ReactElement {
  const ordered = studioParts(parts, draft);
  const move = (i: number, offset: number) => {
    const ids = ordered.map(p => p.id);
    [ids[i], ids[i + offset]] = [ids[i + offset], ids[i]];
    update({ parts: ids, preset: 'custom' });
  };

  return (
    <div className="rp-compose" data-testid="report-composition">
      <Fold title="Compose report" defaultOpen={false} testid="studio-compose">
        {parts.length > 0 ? <>
          <div className="rp-studio-presets" role="group" aria-label="Composition presets">
            {presets.map(([key, label]) => <button type="button" key={key} className="rp-center-tab" data-testid={'studio-preset-' + key}
              aria-pressed={draft.preset === key} onClick={() => update(studioPreset(key, parts))}>{label}</button>)}
          </div>
          <ol className="rp-outline" aria-label="Report section and chart order">
            {ordered.map((p, i) => {
              const checked = !draft.excluded.includes(p.id);
              return <li key={p.id}>
                <label><input type="checkbox" checked={checked} disabled={p.required} onChange={e => update({ preset: 'custom', excluded: e.target.checked ? draft.excluded.filter(id => id !== p.id) : [...draft.excluded, p.id] })} />
                  <span>{p.title}<small>{p.kind === 'chart' ? 'Chart' : 'Section'}</small></span>
                </label>
                <button type="button" aria-label={'Move ' + p.title + ' up'} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                <button type="button" aria-label={'Move ' + p.title + ' down'} disabled={i === ordered.length - 1} onClick={() => move(i, 1)}>↓</button>
              </li>;
            })}
          </ol>
        </> : null}
        <div className="rp-studio-form">
          {metadata.map(([key, label]) => <label key={key}>{label}
            <input data-testid={'studio-meta-' + key} type="text" value={draft[key]} maxLength={key === 'subtitle' ? 200 : key === 'title' ? 150 : 120} onChange={e => update({ [key]: e.target.value })} />
          </label>)}
          <label>Abstract<textarea data-testid="studio-abstract" rows={3} value={draft.abstract} maxLength={4000} onChange={e => update({ abstract: e.target.value })} /></label>
          <label>Paper
            <select data-testid="studio-paper" value={draft.paper} onChange={e => update({ paper: e.target.value })}>
              <option value="">Template default</option>
              {['A4', 'A3', 'A2', 'A1'].flatMap(size => ['portrait', 'landscape'].map(orientation => {
                const value = size + ' ' + orientation;
                return <option key={value} value={value}>{value}</option>;
              }))}
            </select>
          </label>
          <p className="rp-small" role="status">{stored ? 'Drafts stay on this device.' : 'This browser could not save the draft.'}</p>
        </div>
      </Fold>
      {report === 'schedule' || report === 'lookahead' ? <Fold title="Scope and period" testid="studio-scope">
        <div className="rp-studio-form">
          {report === 'lookahead' ? <label>Look-ahead window
            <select data-testid="studio-lookahead-period" value={draft.period} onChange={e => update({ period: Number(e.target.value) as StudioDraft['period'] })}>
              <option value={14}>2 weeks</option><option value={21}>3 weeks</option><option value={42}>6 weeks</option>
            </select>
          </label> : <>
            <label>Activity filter<select data-testid="studio-filter" value={draft.scope} onChange={e => update({ scope: e.target.value as StudioScope })}>
              <option value="all">All activities</option><option value="critical">Critical activities</option><option value="milestones">Milestones</option><option value="incomplete">Incomplete activities</option>
            </select></label>
            <div className="rp-studio-period">
              <label>From<input type="date" value={draft.from} max={draft.to || undefined} data-testid="studio-from" onChange={e => update({ from: e.target.value })} /></label>
              <label>To<input type="date" value={draft.to} min={draft.from || undefined} data-testid="studio-to" onChange={e => update({ to: e.target.value })} /></label>
            </div>
            {draft.from && draft.to && draft.from > draft.to ? <p className="rp-bad" role="status">End date must be on or after the start date.</p> : null}
            <label className="rp-check"><input type="checkbox" data-testid="studio-baseline" checked={draft.baseline} onChange={e => update({ baseline: e.target.checked })} /> Show the loaded baseline</label>
          </>}
        </div>
      </Fold> : null}
    </div>
  );
}
