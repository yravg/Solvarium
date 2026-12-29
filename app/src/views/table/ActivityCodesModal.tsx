import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  listCodeTypes,
  createCodeType,
  renameCodeType,
  deleteCodeType,
  upsertCodeValue,
  removeCodeValue,
  assignActivityCode,
  getActivityCodeValue,
  type ActivityCodeScope,
  type ProjectWithCodes,
} from '../../analysis/codes/activityCodes.ts';

export interface ActivityCodesModalProps {
  project: ProjectWithCodes;
  selectedActIds?: string[];
  readOnly?: boolean;
  onCommit: (nextProject: ProjectWithCodes, label: string) => void;
  onClose: () => void;
}

export default function ActivityCodesModal({
  project,
  selectedActIds = [],
  readOnly = false,
  onCommit,
  onClose,
}: ActivityCodesModalProps) {
  const codeTypes = useMemo(() => listCodeTypes(project), [project]);
  const [activeType, setActiveType] = useState<string>(() => codeTypes[0]?.name || '');
  const current = codeTypes.find((t) => t.name === activeType) || codeTypes[0] || null;

  const [newTypeName, setNewTypeName] = useState('');
  const [newTypeScope, setNewTypeScope] = useState<ActivityCodeScope>('project');
  const [renameVal, setRenameVal] = useState('');
  const [newCodeVal, setNewCodeVal] = useState('');
  const [newCodeDesc, setNewCodeDesc] = useState('');
  const [assignActId, setAssignActId] = useState<string>(
    () => selectedActIds[0] || project.activities?.[0]?.id || '',
  );
  const [assignVal, setAssignVal] = useState<string>('');
  const [msg, setMsg] = useState<string>('');

  const acts = project.activities || [];
  const effectiveActId = acts.some((a) => a.id === assignActId) ? assignActId : acts[0]?.id || '';
  const currentAssignedVal = useMemo(() => {
    if (!current || !effectiveActId) return '';
    const a = acts.find((x) => x.id === effectiveActId);
    return getActivityCodeValue(project, a, current.name);
  }, [project, acts, current, effectiveActId]);

  const handleCreateType = () => {
    if (readOnly) return;
    const res = createCodeType(project, { name: newTypeName, scope: newTypeScope });
    if (!res.ok) {
      setMsg(res.error);
      return;
    }
    onCommit(res.project, `Create Activity Code Type: ${res.codeType.name}`);
    setActiveType(res.codeType.name);
    setNewTypeName('');
    setMsg(`Created code type "${res.codeType.name}"`);
  };

  const handleRenameType = () => {
    if (readOnly || !current) return;
    const res = renameCodeType(project, current.name, renameVal);
    if (!res.ok) {
      setMsg(res.error);
      return;
    }
    const nextName = renameVal.trim();
    onCommit(res.project, `Rename Activity Code Type: ${current.name} -> ${nextName}`);
    setActiveType(nextName);
    setRenameVal('');
    setMsg(`Renamed to "${nextName}"`);
  };

  const handleDeleteType = () => {
    if (readOnly || !current) return;
    const next = deleteCodeType(project, current.name);
    onCommit(next, `Delete Activity Code Type: ${current.name}`);
    const rest = codeTypes.filter((t) => t.name !== current.name);
    setActiveType(rest[0]?.name || '');
    setMsg(`Deleted code type "${current.name}"`);
  };

  const handleAddValue = () => {
    if (readOnly || !current) return;
    const res = upsertCodeValue(project, current.name, newCodeVal, newCodeDesc);
    if (!res.ok) {
      setMsg(res.error);
      return;
    }
    onCommit(res.project, `Add Code Value: ${current.name} = ${newCodeVal.trim()}`);
    setAssignVal(newCodeVal.trim());
    setNewCodeVal('');
    setNewCodeDesc('');
    setMsg(`Added value "${newCodeVal.trim()}" to ${current.name}`);
  };

  const handleRemoveValue = (val: string) => {
    if (readOnly || !current) return;
    const next = removeCodeValue(project, current.name, val);
    onCommit(next, `Remove Code Value: ${current.name} = ${val}`);
    setMsg(`Removed "${val}"`);
  };

  const handleAssign = () => {
    if (readOnly || !current || !effectiveActId) return;
    const val = assignVal || current.values[0] || '';
    const next = assignActivityCode(project, [effectiveActId], current.name, val);
    onCommit(next, `Assign Code ${current.name}=${val || '(clear)'} to ${effectiveActId}`);
    setMsg(`Assigned ${current.name} = ${val || '(none)'} to ${effectiveActId}`);
  };

  return createPortal(
    <div
      className="dta-acm-backdrop"
      data-testid="activity-codes-modal"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="dta-acm-dialog" role="dialog" aria-modal="true" aria-label="Activity Codes">
        <div className="dta-acm-head">
          <b>Activity Codes</b>
          <span className="dta-acm-sub">{`${codeTypes.length} code type(s)`}</span>
          <span className="sp" />
          <button
            type="button"
            className="btn sm ghost"
            data-testid="acm-close"
            aria-label="Close Activity Codes"
            onClick={onClose}
          >
            ✕
          </button>
        </div>

        {msg ? (
          <div className="dta-acm-banner" role="status" data-testid="acm-banner">
            {msg}
          </div>
        ) : null}

        <div className="dta-acm-body">
          <div className="dta-acm-col">
            <div className="dta-acm-label">Code Types</div>
            <div className="dta-acm-list" role="listbox" aria-label="Activity code types">
              {codeTypes.length === 0 ? (
                <div className="dta-acm-empty">No code types yet. Create one below.</div>
              ) : (
                codeTypes.map((t) => (
                  <button
                    key={t.name}
                    type="button"
                    role="option"
                    aria-selected={current?.name === t.name}
                    className={`dta-acm-item${current?.name === t.name ? ' on' : ''}`}
                    data-testid={`acm-type-${t.name}`}
                    onClick={() => {
                      setActiveType(t.name);
                      setRenameVal(t.name);
                    }}
                  >
                    <span>{t.name}</span>
                    <small>{`${t.scope} · ${t.values.length}`}</small>
                  </button>
                ))
              )}
            </div>

            <div className="dta-acm-form">
              <input
                type="text"
                className="dta-acm-in"
                placeholder="New code type (e.g. Discipline)"
                aria-label="New activity code type name"
                data-testid="acm-new-type-name"
                value={newTypeName}
                disabled={readOnly}
                onChange={(e) => setNewTypeName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleCreateType();
                }}
              />
              <select
                className="dta-acm-in"
                aria-label="Code type scope"
                data-testid="acm-new-type-scope"
                value={newTypeScope}
                disabled={readOnly}
                onChange={(e) => setNewTypeScope(e.target.value as ActivityCodeScope)}
              >
                <option value="project">Project</option>
                <option value="global">Global</option>
                <option value="eps">EPS</option>
              </select>
              <button
                type="button"
                className="btn sm primary"
                data-testid="acm-create-type"
                disabled={readOnly || !newTypeName.trim()}
                onClick={handleCreateType}
              >
                + Add Type
              </button>
            </div>
          </div>

          <div className="dta-acm-col">
            {current ? (
              <>
                <div className="dta-acm-row-head">
                  <div className="dta-acm-label">{`Values · ${current.name}`}</div>
                  <div className="dta-acm-inline">
                    <input
                      type="text"
                      className="dta-acm-in"
                      placeholder="Rename type"
                      aria-label="Rename selected code type"
                      data-testid="acm-rename-type-input"
                      value={renameVal}
                      disabled={readOnly}
                      onChange={(e) => setRenameVal(e.target.value)}
                    />
                    <button
                      type="button"
                      className="btn sm"
                      data-testid="acm-rename-type-btn"
                      disabled={readOnly || !renameVal.trim() || renameVal.trim() === current.name}
                      onClick={handleRenameType}
                    >
                      Rename
                    </button>
                    <button
                      type="button"
                      className="btn sm ghost"
                      data-testid="acm-delete-type-btn"
                      disabled={readOnly}
                      onClick={handleDeleteType}
                    >
                      Delete
                    </button>
                  </div>
                </div>

                <div className="dta-acm-values" data-testid="acm-values-list">
                  {current.values.length === 0 ? (
                    <div className="dta-acm-empty">No values defined for this type.</div>
                  ) : (
                    current.values.map((v) => (
                      <div key={v} className="dta-acm-val-row" data-testid={`acm-val-${v}`}>
                        <b>{v}</b>
                        <span className="dta-acm-sub">{current.desc[v] || ''}</span>
                        <span className="sp" />
                        <button
                          type="button"
                          className="btn sm ghost"
                          disabled={readOnly}
                          aria-label={`Remove ${v}`}
                          onClick={() => handleRemoveValue(v)}
                        >
                          ×
                        </button>
                      </div>
                    ))
                  )}
                </div>

                <div className="dta-acm-form">
                  <input
                    type="text"
                    className="dta-acm-in"
                    placeholder="Value (e.g. MEP)"
                    aria-label="New code value"
                    data-testid="acm-new-val"
                    value={newCodeVal}
                    disabled={readOnly}
                    onChange={(e) => setNewCodeVal(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleAddValue();
                    }}
                  />
                  <input
                    type="text"
                    className="dta-acm-in"
                    placeholder="Description (optional)"
                    aria-label="Code value description"
                    data-testid="acm-new-val-desc"
                    value={newCodeDesc}
                    disabled={readOnly}
                    onChange={(e) => setNewCodeDesc(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn sm"
                    data-testid="acm-add-val"
                    disabled={readOnly || !newCodeVal.trim()}
                    onClick={handleAddValue}
                  >
                    + Add Value
                  </button>
                </div>

                <div className="dta-acm-assign">
                  <div className="dta-acm-label">Assign to Activity</div>
                  <div className="dta-acm-inline">
                    <select
                      className="dta-acm-in"
                      aria-label="Activity to assign code"
                      data-testid="acm-assign-act"
                      value={effectiveActId}
                      onChange={(e) => setAssignActId(e.target.value)}
                    >
                      {acts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {`${a.id} · ${a.name || a.id}`}
                        </option>
                      ))}
                    </select>
                    <select
                      className="dta-acm-in"
                      aria-label="Code value to assign"
                      data-testid="acm-assign-val"
                      value={assignVal || currentAssignedVal}
                      onChange={(e) => setAssignVal(e.target.value)}
                    >
                      <option value="">(Clear code)</option>
                      {current.values.map((v) => (
                        <option key={v} value={v}>
                          {v}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="btn sm primary"
                      data-testid="acm-assign-btn"
                      disabled={readOnly || !effectiveActId}
                      onClick={handleAssign}
                    >
                      Assign
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div className="dta-acm-empty">Select or create an Activity Code Type to manage values and assignments.</div>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
