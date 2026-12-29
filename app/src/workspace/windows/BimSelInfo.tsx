// F187 right dock Selection Info (IFC / BIM 3D stage B2, board BM17; matrix BIM-163): how many elements are selected and how the
// selection splits by family, storey, selection set and system; Select Structure on a group selects the whole group in every view.
// Worksets: IFC carries none (as the Building Explorer says); materials come with the Materials tab (B3).
import React, { useMemo } from 'react';
import { tr } from '../../i18n/index.js';
import { levelsOf } from '../../bim/links.ts';
import { setTree } from '../../bim/sets.ts';

export interface BimSystemRef {
  id: number | string;
  name?: string;
}

export interface BimElementEntry {
  id: number;
  cls: string;
  family?: string;
  systems?: BimSystemRef[];
}

export interface SelectionGroupRow {
  name: string;
  ids: number[];
  hit: number;
}

export interface BimSelInfoProps {
  data: {
    index: BimElementEntry[];
    spatial: unknown;
  };
  sets: unknown;
  selected: number[];
  onSelect: (ids: number[]) => void;
}

interface SetTreeNode {
  kind: string;
  label: string;
  ids: number[];
  children: SetTreeNode[];
}

const familyOf = (e: BimElementEntry): string => String(e.family || '').split(':')[0].trim() || e.cls.replace(/^Ifc/, '');

/** groups: [[title, [{ name, ids (whole group), hit (selected in it) }]]] for the selected ids */
export function selectionGroups(
  index: BimElementEntry[],
  spatial: unknown,
  sets: unknown,
  selected: number[],
): Array<[string, SelectionGroupRow[]]> {
  const sel = new Set(selected);
  const add = (m: Map<string, number[]>, k: string, id: number) => {
    const arr = m.get(k);
    if (arr) arr.push(id);
    else m.set(k, [id]);
  };
  const fam = new Map<string, number[]>();
  const lvl = new Map<string, number[]>();
  const sys = new Map<string, number[]>();
  const levels = levelsOf(spatial) as Map<number, string>;
  for (const e of index) {
    add(fam, familyOf(e), e.id);
    add(lvl, levels.get(e.id) || tr('ws.bim.si_no_level'), e.id);
    for (const s of e.systems || []) add(sys, s.name || 'System #' + s.id, e.id);
  }
  const setGroups: Array<[string, number[]]> = [];
  const walk = (n: SetTreeNode) => {
    if (n.kind === 'set') setGroups.push([n.label, n.ids]);
    n.children.forEach(walk);
  };
  walk(setTree(sets, index, '') as SetTreeNode);
  const pick = (entries: Array<[string, number[]]>): SelectionGroupRow[] =>
    entries
      .map(([name, ids]) => ({ name, ids, hit: ids.filter((id) => sel.has(id)).length }))
      .filter((g) => g.hit)
      .sort((a, b) => b.hit - a.hit || a.name.localeCompare(b.name, undefined, { numeric: true }));
  return [
    ['By family', pick([...fam])],
    ['By spatial', pick([...lvl])],
    ['By selection set', pick(setGroups)],
    ['By system', pick([...sys])],
  ];
}

export default function BimSelInfo({ data, sets, selected, onSelect }: BimSelInfoProps) {
  const groups = useMemo(() => (selected.length ? selectionGroups(data.index, data.spatial, sets, selected) : []), [data, sets, selected]);
  return (
    <div className="bim-props" data-testid="bim-si">
      <p className="bim-se-sum" role="status" data-testid="bim-si-n">{tr('ws.bim.si_n', { n: selected.length })}</p>
      <div className="bim-props-b">
        {!selected.length ? <p className="bim-note">{tr('ws.bim.props_none')}</p> : (
          <>
            <p className="bim-note">{tr('ws.bim.si_help')}</p>
            {groups.map(([title, rows]) => (
              <table className="bim-kv" key={title} data-testid={'bim-si-' + (title.split(' ').pop() || '').toLowerCase()}>
                <caption>{title}</caption>
                <tbody>
                  {rows.length ? rows.map((g) => (
                    <tr key={g.name}>
                      <th scope="row">
                        <button type="button" className="bim-link" title={tr('ws.bim.si_pick', { g: g.name, n: g.ids.length })} onClick={() => onSelect(g.ids)}>{g.name}</button>
                      </th>
                      <td className="n">{g.hit === g.ids.length ? g.hit : g.hit + ' / ' + g.ids.length}</td>
                    </tr>
                  )) : <tr><td colSpan={2} className="bim-note">{tr('ws.bim.si_none')}</td></tr>}
                </tbody>
              </table>
            ))}
            <p className="bim-note">{tr('ws.bim.si_more')}</p>
          </>
        )}
      </div>
    </div>
  );
}
