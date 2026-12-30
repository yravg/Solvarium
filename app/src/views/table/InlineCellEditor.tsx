import type { ChangeEvent, KeyboardEvent, ReactElement } from 'react';
import { useLayoutEffect, useRef, useState } from 'react';
import {
  resolveGridKeyDown,
  type GridColumnKind,
  type GridCoord,
  type GridFieldKey,
} from './gridKeyboard.ts';
import './inline-grid.css';

export interface InlineCellEditorProps {
  row: number;
  col: number;
  rowCount: number;
  colCount: number;
  activityId: string;
  field: GridFieldKey;
  kind: GridColumnKind;
  value: string;
  align?: 'left' | 'right';
  ariaLabel: string;
  title?: string;
  placeholder?: string;
  testid?: string;
  bad?: boolean;
  disabled?: boolean;
  isActive: boolean;
  isEditing: boolean;
  initialChar?: string | null;
  onActivate: (coord: GridCoord) => void;
  onStartEdit: (coord: GridCoord, initialChar?: string) => void;
  onCancelEdit: (coord: GridCoord) => void;
  onCommitEdit: (coord: GridCoord, nextValue: string, moveNext: GridCoord | null) => void;
  onDraftChange?: (nextValue: string) => void;
  onMove: (nextCoord: GridCoord) => void;
  registerRef?: (row: number, col: number, el: HTMLInputElement | null) => void;
}

export default function InlineCellEditor({
  row,
  col,
  rowCount,
  colCount,
  activityId,
  field,
  kind,
  value,
  align = 'left',
  ariaLabel,
  title,
  placeholder,
  testid,
  bad = false,
  disabled = false,
  isActive,
  isEditing,
  initialChar = null,
  onActivate,
  onStartEdit,
  onCancelEdit,
  onCommitEdit,
  onDraftChange,
  onMove,
  registerRef,
}: InlineCellEditorProps): ReactElement {
  const [localVal, setLocalVal] = useState(value);
  const snapshotRef = useRef(value);
  const wasEditingRef = useRef(false);
  const editingSyncRef = useRef(isEditing);
  const cancelledRef = useRef(false);
  const committedRef = useRef(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useLayoutEffect(() => {
    editingSyncRef.current = isEditing;
    if (!isEditing) {
      if (localVal !== value) setLocalVal(value);
      snapshotRef.current = value;
    }
  }, [value, isEditing]);

  useLayoutEffect(() => {
    if (isEditing && !wasEditingRef.current) {
      cancelledRef.current = false;
      committedRef.current = false;
      const el = inputRef.current;
      if (initialChar != null && initialChar !== '') {
        setLocalVal((prev) => (prev.startsWith(initialChar) ? prev : initialChar));
        if (el) {
          el.focus();
          const end = el.value.length;
          try {
            el.setSelectionRange(end, end);
          } catch {
            void 0;
          }
        }
      } else {
        snapshotRef.current = value;
        setLocalVal(value);
        if (el) {
          el.focus();
          try {
            el.select();
          } catch {
            void 0;
          }
        }
      }
    }
    wasEditingRef.current = isEditing;
  }, [isEditing, initialChar, value]);

  const setElRef = (el: HTMLInputElement | null) => {
    inputRef.current = el;
    if (registerRef) registerRef(row, col, el);
  };

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const next = e.target.value;
    setLocalVal(next);
    if (!isEditing && !editingSyncRef.current && onDraftChange) onDraftChange(next);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    const currentlyEditing = isEditing || editingSyncRef.current;
    const action = resolveGridKeyDown(
      {
        coord: { row, col },
        editing: currentlyEditing,
        rowCount,
        colCount,
        canEdit: !disabled,
      },
      {
        key: e.key,
        shiftKey: e.shiftKey,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        altKey: Boolean((e as unknown as { altKey?: boolean }).altKey),
      },
    );

    if (currentlyEditing) {
      e.stopPropagation();
      if (action.type === 'cancel-edit') {
        e.preventDefault();
        editingSyncRef.current = false;
        cancelledRef.current = true;
        setLocalVal(snapshotRef.current);
        onCancelEdit({ row, col });
        return;
      }
      if (action.type === 'commit-edit') {
        e.preventDefault();
        editingSyncRef.current = false;
        committedRef.current = true;
        const commitVal = inputRef.current ? inputRef.current.value : localVal;
        onCommitEdit({ row, col }, commitVal, action.moveNext);
        return;
      }
      return;
    }

    if (action.type === 'move') {
      e.preventDefault();
      e.stopPropagation();
      onMove(action.coord);
      return;
    }
    if (action.type === 'start-edit') {
      e.preventDefault();
      e.stopPropagation();
      editingSyncRef.current = true;
      snapshotRef.current = value;
      if (action.initialChar) {
        setLocalVal(action.initialChar);
        if (inputRef.current) {
          inputRef.current.value = action.initialChar;
          try {
            inputRef.current.setSelectionRange(action.initialChar.length, action.initialChar.length);
          } catch {
            void 0;
          }
        }
      }
      onStartEdit({ row, col }, action.initialChar);
      return;
    }
  };

  const handleBlur = () => {
    if (cancelledRef.current) {
      cancelledRef.current = false;
      return;
    }
    if (committedRef.current) {
      committedRef.current = false;
      return;
    }
    if (isEditing) {
      if (localVal !== snapshotRef.current) {
        onCommitEdit({ row, col }, localVal, null);
      } else {
        onCancelEdit({ row, col });
      }
    } else if (localVal !== snapshotRef.current && onDraftChange) {
      onDraftChange(localVal);
    }
  };

  return (
    <td
      className="grid-cell-td"
      data-grid-cell={`${row}:${col}`}
      data-grid-field={field}
      data-grid-act={activityId}
    >
      <input
        ref={setElRef}
        type="text"
        inputMode={kind === 'number' || kind === 'percent' ? 'decimal' : undefined}
        className={`grid-cell-input${align === 'right' ? ' align-right' : ''}`}
        aria-label={ariaLabel}
        title={title ?? localVal}
        placeholder={placeholder}
        value={localVal}
        disabled={disabled}
        data-testid={testid}
        data-grid-input={`${activityId}-${field}`}
        data-active={isActive ? 'true' : undefined}
        data-editing={isEditing ? 'true' : 'false'}
        data-bad={bad ? '1' : undefined}
        onFocus={() => onActivate({ row, col })}
        onClick={() => onActivate({ row, col })}
        onDoubleClick={() => {
          if (!disabled && !isEditing) onStartEdit({ row, col });
        }}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        onBlur={handleBlur}
      />
    </td>
  );
}
