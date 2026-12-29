import React, { useMemo, useState } from 'react';
import {
  listCodeTypes,
  listResponsibles,
  type ActivityFilterCriteria,
  type ProjectWithCodes,
  type QuickFilterPreset,
} from '../../analysis/codes/activityCodes.ts';
import type {
  DataGroupMode,
  DataSortDir,
  DataSortKey,
  SavedDataViewLayout,
} from '../../analysis/table/savedViewLayouts.ts';

export interface DataGroupingBarProps {
  project: ProjectWithCodes | null | undefined;
  groupBy: DataGroupMode;
  onGroupByChange: (next: DataGroupMode) => void;
  sortKey: DataSortKey;
  sortDir: DataSortDir;
  onSortChange: (key: DataSortKey, dir: DataSortDir) => void;
  filter: ActivityFilterCriteria;
  onFilterChange: (patch: Partial<ActivityFilterCriteria>) => void;
  onClearFilter: () => void;
  savedLayouts: SavedDataViewLayout[];
  activeLayoutId: string;
  onSelectLayout: (id: string) => void;
  onSaveLayout: (name: string) => void;
  onDeleteLayout: (id: string) => void;
  onExpandAll: () => void;
  onCollapseAll: () => void;
  onOpenCodes: () => void;
  onOpenGlobalChange?: () => void;
  matchedCount: number;
  totalCount: number;
}

export default function DataGroupingBar({
  project,
  groupBy,
  onGroupByChange,
  sortKey,
  sortDir,
  onSortChange,
  filter,
  onFilterChange,
  onClearFilter,
  savedLayouts,
  activeLayoutId,
  onSelectLayout,
  onSaveLayout,
  onDeleteLayout,
  onExpandAll,
  onCollapseAll,
  onOpenCodes,
  onOpenGlobalChange,
  matchedCount,
  totalCount,
}: DataGroupingBarProps) {
  const [saving, setSaving] = useState(false);
  const [layoutName, setLayoutName] = useState('');

  const codeTypes = useMemo(() => listCodeTypes(project), [project]);
  const responsibles = useMemo(() => listResponsibles(project), [project]);
  const activeCodeTypeDef = useMemo(
    () => codeTypes.find((t) => t.name === filter.codeType) || null,
    [codeTypes, filter.codeType],
  );

  const hasFilter =
    filter.preset !== 'all' ||
    Boolean(filter.wbsPrefix) ||
    Boolean(filter.codeType && filter.codeValue) ||
    Boolean(filter.responsible);

  const submitSave = () => {
    const trimmed = layoutName.trim();
    if (!trimmed) return;
    onSaveLayout(trimmed);
    setLayoutName('');
    setSaving(false);
  };

  return (
    <div className="dta-orgbar" data-testid="data-org-bar" role="toolbar" aria-label="Group, filter, sort and saved layouts">
      <label className="dta-org-ctl">
        <span>Group</span>
        <select
          className="dta-org-sel"
          data-testid="data-group-select"
          aria-label="Group activities by"
          value={groupBy}
          onChange={(e) => onGroupByChange(e.target.value as DataGroupMode)}
        >
          <option value="wbs">WBS Summary</option>
          <option value="none">Flat</option>
          <option value="responsible">Responsible</option>
          {codeTypes.map((ct) => (
            <option key={ct.name} value={`code:${ct.name}`}>
              {`Code: ${ct.name}`}
            </option>
          ))}
        </select>
      </label>

      {groupBy !== 'none' ? (
        <span className="dta-org-grp">
          <button
            type="button"
            className="btn sm ghost"
            data-testid="data-expand-all"
            title="Expand all groups"
            onClick={onExpandAll}
          >
            Expand
          </button>
          <button
            type="button"
            className="btn sm ghost"
            data-testid="data-collapse-all"
            title="Collapse all groups"
            onClick={onCollapseAll}
          >
            Collapse
          </button>
        </span>
      ) : null}

      <label className="dta-org-ctl">
        <span>Filter</span>
        <select
          className="dta-org-sel"
          data-testid="data-filter-preset"
          aria-label="Quick activity filter"
          value={filter.preset}
          onChange={(e) => onFilterChange({ preset: e.target.value as QuickFilterPreset })}
        >
          <option value="all">All activities</option>
          <option value="critical">Critical (TF ≤ 0)</option>
          <option value="near-critical">Near-Critical</option>
          <option value="lookahead-3w">3-Week Look-Ahead</option>
          <option value="incomplete">Incomplete</option>
        </select>
      </label>

      {filter.preset === 'near-critical' ? (
        <label className="dta-org-ctl">
          <span>TF ≤</span>
          <input
            type="number"
            min={0}
            max={365}
            className="dta-org-num"
            data-testid="data-near-crit-days"
            aria-label="Near-critical float threshold in days"
            value={filter.nearCriticalDays}
            onChange={(e) => onFilterChange({ nearCriticalDays: Math.max(0, Number(e.target.value) || 0) })}
          />
          <span>d</span>
        </label>
      ) : null}

      {codeTypes.length > 0 ? (
        <span className="dta-org-grp">
          <select
            className="dta-org-sel"
            data-testid="data-filter-code-type"
            aria-label="Filter by Activity Code Type"
            value={filter.codeType}
            onChange={(e) => onFilterChange({ codeType: e.target.value, codeValue: '' })}
          >
            <option value="">Code: Any</option>
            {codeTypes.map((ct) => (
              <option key={ct.name} value={ct.name}>
                {ct.name}
              </option>
            ))}
          </select>
          {activeCodeTypeDef ? (
            <select
              className="dta-org-sel"
              data-testid="data-filter-code-val"
              aria-label="Filter by Activity Code Value"
              value={filter.codeValue}
              onChange={(e) => onFilterChange({ codeValue: e.target.value })}
            >
              <option value="">All values</option>
              {activeCodeTypeDef.values.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          ) : null}
        </span>
      ) : null}

      {responsibles.length > 0 ? (
        <label className="dta-org-ctl">
          <span>Owner</span>
          <select
            className="dta-org-sel"
            data-testid="data-filter-responsible"
            aria-label="Filter by Responsible or Contractor"
            value={filter.responsible}
            onChange={(e) => onFilterChange({ responsible: e.target.value })}
          >
            <option value="">Any</option>
            {responsibles.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      <label className="dta-org-ctl">
        <span>Sort</span>
        <select
          className="dta-org-sel"
          data-testid="data-sort-key"
          aria-label="Sort activities by"
          value={sortKey}
          onChange={(e) => onSortChange(e.target.value as DataSortKey, sortDir)}
        >
          <option value="">Default</option>
          <option value="id">ID</option>
          <option value="name">Name</option>
          <option value="dur">Duration</option>
          <option value="start">Start</option>
          <option value="finish">Finish</option>
          <option value="tf">Total Float</option>
          <option value="pct">% Complete</option>
        </select>
        {sortKey ? (
          <button
            type="button"
            className="btn sm ghost"
            data-testid="data-sort-dir"
            aria-label="Toggle sort direction"
            onClick={() => onSortChange(sortKey, sortDir === 'asc' ? 'desc' : 'asc')}
          >
            {sortDir === 'asc' ? '↑' : '↓'}
          </button>
        ) : null}
      </label>

      {hasFilter ? (
        <button
          type="button"
          className="btn sm ghost"
          data-testid="data-filter-clear"
          onClick={onClearFilter}
        >
          {`Clear (${matchedCount}/${totalCount})`}
        </button>
      ) : null}

      <span className="dta-org-sep" aria-hidden="true" />

      <label className="dta-org-ctl">
        <span>Layout</span>
        <select
          className="dta-org-sel"
          data-testid="data-layout-select"
          aria-label="Saved table layout"
          value={activeLayoutId}
          onChange={(e) => onSelectLayout(e.target.value)}
        >
          <option value="">(Current view)</option>
          {savedLayouts.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
      </label>

      {saving ? (
        <span className="dta-org-grp">
          <input
            type="text"
            className="dta-org-in"
            placeholder="Layout name"
            aria-label="New layout name"
            data-testid="data-layout-name"
            value={layoutName}
            autoFocus
            onChange={(e) => setLayoutName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submitSave();
              else if (e.key === 'Escape') setSaving(false);
            }}
          />
          <button
            type="button"
            className="btn sm primary"
            data-testid="data-layout-save-confirm"
            disabled={!layoutName.trim()}
            onClick={submitSave}
          >
            Save
          </button>
          <button type="button" className="btn sm ghost" onClick={() => setSaving(false)}>
            Cancel
          </button>
        </span>
      ) : (
        <span className="dta-org-grp">
          <button
            type="button"
            className="btn sm"
            data-testid="data-layout-save"
            onClick={() => setSaving(true)}
          >
            Save Layout
          </button>
          {activeLayoutId ? (
            <button
              type="button"
              className="btn sm ghost"
              data-testid="data-layout-delete"
              onClick={() => onDeleteLayout(activeLayoutId)}
            >
              Delete
            </button>
          ) : null}
        </span>
      )}

      <span className="sp" />

      <button
        type="button"
        className="btn sm"
        data-testid="data-open-codes"
        onClick={onOpenCodes}
      >
        Activity Codes
      </button>

      {onOpenGlobalChange ? (
        <button
          type="button"
          className="btn sm"
          data-testid="data-open-global-change"
          onClick={onOpenGlobalChange}
        >
          Global Change
        </button>
      ) : null}
    </div>
  );
}
