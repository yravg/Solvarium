import type { CSSProperties, ReactElement, ReactNode } from 'react';
import { Tag } from '../reports/bits.jsx';
import { tr } from '../../../i18n/index.js';

export interface DeficiencyItem {
  check: string;
  status?: string;
  threshold?: string | number | null;
  value?: string | number | null;
  ids?: string[];
  more?: number;
  hardStop?: boolean;
}

export interface DeficienciesResult {
  categories?: Record<string, number | null>;
  deficiencies?: DeficiencyItem[];
}

const TagBadge = Tag as (props: { kind?: string; style?: CSSProperties; children?: ReactNode }) => ReactElement;

// Scored submittal (T-57-01): a score per category, then the deficiency list grouped hard stops → fails → warnings.
// res = scoreSubmission() output (categories, deficiencies with check, threshold, value, ids, more, hardStop).
const GROUPS: Array<[string, (d: DeficiencyItem) => boolean]> = [
  ['hard', d => !!d.hardStop],
  ['fail', d => !d.hardStop && d.status === 'fail'],
  ['warn', d => !d.hardStop && d.status !== 'fail'],
];

export default function Deficiencies({ res }: { res: DeficienciesResult }): ReactElement {
  const cats = Object.entries(res.categories || {}).filter(([, v]) => v != null);
  return (
    <div data-testid="deficiencies" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {cats.map(([k, v]) => <span key={k} className="mono" data-testid="category-score" style={{ fontSize: 10.5, padding: '1px 6px', borderRadius: 4, background: 'var(--card)' }}>{k} {v}</span>)}
      </div>
      {GROUPS.map(([g, pick]) => {
        const rows = (res.deficiencies || []).filter(pick);
        if (!rows.length) return null;
        return (
          <div key={g} data-testid={'deficiency-group-' + g}>
            <div className="lbl" style={{ marginBottom: 2 }}>{tr('projects.def_group_' + g, { n: rows.length })}</div>
            {rows.map((d, i) => (
              <div key={i} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', gap: 8, padding: '3px 0', borderBottom: '1px solid var(--line)', fontSize: 11 }}>
                <span style={{ minWidth: 0 }}>{d.hardStop ? <TagBadge kind="bad" style={{ height: 16, fontSize: 9, marginRight: 4 }}>{tr('projects.hard_stop_tag')}</TagBadge> : null}<b>{d.check}</b>
                  <span className="mono" style={{ display: 'block', fontSize: 9.5, color: 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{(d.ids || []).join(' ')}{d.more ? ' +' + d.more : ''}</span></span>
                <span className="mono" style={{ fontSize: 10, color: 'var(--muted)', whiteSpace: 'nowrap' }}>{tr('projects.def_threshold_measured', { t: d.threshold ?? '—', v: d.value ?? '—' })}</span>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}
