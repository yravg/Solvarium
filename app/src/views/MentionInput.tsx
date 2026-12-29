import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, MutableRefObject } from 'react';
import { pillText, parseSegments, trailingQuery, applyPick, pillLabels, pillLabel, atQuery, atCandidates, applyAtPick, splitAtMentions, atText } from '../agent/mentions.js';
import { richAtQuery, applyRichAtPick, splitRichAtMentions } from './simple/richContextPills.ts';
import { tr } from '../i18n/index.js';

export { pillText, parseSegments, trailingQuery };

export interface MentionEntity {
  key: string;
  kind: string;
  label: string;
  insert: string;
  title?: string;
  detail?: string;
}

export interface MentionHashCol {
  key: string;
  title: string;
}

export interface MentionAtItem {
  id: string;
  name?: string;
  domain?: string;
  badge?: string;
  pillKind?: string;
}

export interface MentionInputProps {
  value: string;
  onChange: (next: string) => void;
  onSubmit: () => void;
  disabled?: boolean;
  placeholder?: string;
  groups?: Record<string, MentionEntity[]>;
  compact?: boolean;
  inputRef?: MutableRefObject<any> | null;
  pickerBottom?: number | string | null;
  dock?: boolean;
  testId?: string;
  ariaLabel?: string;
  hashCols?: MentionHashCol[];
  richAt?: boolean;
  extraAtItems?: MentionAtItem[] | null;
  classifyHash?: ((val: string) => string) | null;
}

const KIND_COLORS: Record<string, string> = { wbs: '#7D5BA6', resource: '#3E7CB1', activity: '#2F6B4F', name: '#C88A2D', code: '#8B5E3C' };
const mono = 'var(--font-mono)';

function serialize(root: Node): string {
  let out = '';
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) { out += node.textContent || ''; return; }
    if (!(node instanceof HTMLElement)) return;
    if (node.dataset && node.dataset.mention != null) { out += pillText(node.dataset.mention); return; }
    if (node.dataset && node.dataset.agent != null) { out += atText(node.dataset.agent); return; }
    if (node.tagName === 'BR') { out += '\n'; return; }
    if (node.tagName === 'DIV' && out && !out.endsWith('\n')) out += '\n';
    for (const c of Array.from(node.childNodes)) walk(c);
  };
  walk(root);
  return out.replace(/\u00a0/g, ' ');
}

function renderInto(el: HTMLElement, value: string, labels: any, opts: { richAt?: boolean; extraAtIds?: string[]; classifyHash?: ((v: string) => string) | null } = {}) {
  const { richAt = false, extraAtIds = [], classifyHash = null } = opts;
  el.innerHTML = '';
  for (const seg of parseSegments(value)) {
    if (seg.type === 'mention') {
      const pill = document.createElement('span');
      pill.className = 'mention-pill';
      pill.contentEditable = 'false';
      pill.dataset.mention = seg.value;
      if (typeof classifyHash === 'function') pill.dataset.pillKind = classifyHash(seg.value);
      const shown = pillLabel(seg.value, labels);
      pill.textContent = '#' + shown;
      if (shown !== seg.value) pill.title = seg.value;
      el.appendChild(pill);
    } else {
      const parts = richAt ? splitRichAtMentions(seg.value, extraAtIds) : splitAtMentions(seg.value);
      for (const part of parts) {
        if (part.type === 'agent') {
          const pill = document.createElement('span');
          pill.className = 'mention-pill agent-pill';
          pill.contentEditable = 'false';
          pill.dataset.agent = part.value;
          pill.dataset.pillKind = part.pillKind || 'specialist';
          pill.textContent = '@' + part.value;
          el.appendChild(pill);
          continue;
        }
        part.value.split('\n').forEach((line: string, idx: number) => {
          if (idx > 0) el.appendChild(document.createElement('br'));
          if (line) el.appendChild(document.createTextNode(line));
        });
      }
    }
  }
}

function caretToEnd(el: HTMLElement): void {
  const range = document.createRange();
  const sel = window.getSelection();
  range.selectNodeContents(el);
  range.collapse(false);
  if (sel) { sel.removeAllRanges(); sel.addRange(range); }
}

function KindIcon({ kind }: { kind: string }) {
  const c = KIND_COLORS[kind] || '#636363';
  if (kind === 'activity') return <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden><path d="M3 2.2v7.6L10 6 3 2.2z" fill={c} /></svg>;
  if (kind === 'wbs') return <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden><path d="M1.5 3.5h3l1 1.2H10.5v5.3H1.5V3.5zm0-1.5h2.6l.7.8H1.5V2z" fill={c} /></svg>;
  return <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden><path d="M6.8 1.5 10.5 5.2 5.8 9.9H2.1V6.2L6.8 1.5zm-3.9 6.2h1.5v1.5H2.9V7.7z" fill={c} /></svg>;
}

const COLS: MentionHashCol[] = [
  { key: 'activity', title: 'Activity' },
  { key: 'wbs', title: 'Wbs' },
  { key: 'code', title: 'Activity-Code' },
];
const PER_COL = 8;

export function HashPicker({ groups, frag, active, onPick, onHover, bottom = 58, cols = COLS }: { groups: Record<string, MentionEntity[]>; frag: string; active: number; onPick: (en: MentionEntity) => void; onHover?: (idx: number) => void; bottom?: number | string; cols?: MentionHashCol[] }) {
  const f = (frag || '').toLowerCase().trim();
  const activeCols = cols && cols.length ? cols : COLS;
  let flatIdx = 0;
  return (
    <div role="listbox" className="mention-popup" data-testid="agent-hash-picker" style={{ position: 'absolute', left: 8, right: 8, bottom, display: 'grid', gridTemplateColumns: `repeat(${activeCols.length}, minmax(0, 1fr))`, background: 'var(--surface)', border: '1px solid var(--line-2)', borderRadius: 8, boxShadow: '0 12px 40px rgba(20,40,32,.22)', zIndex: 30, maxHeight: 280, overflow: 'hidden', minWidth: 0 }}>
      {activeCols.map((col, colIdx) => {
        const list = (groups[col.key] || []).filter((en) => !f || en.label.toLowerCase().includes(f) || en.insert.toLowerCase().includes(f)).slice(0, PER_COL);
        return (
          <div key={col.key} style={{ borderRight: colIdx < activeCols.length - 1 ? '1px solid var(--line)' : 'none', minHeight: 120, maxHeight: 280, overflowY: 'auto' }}>
            <div style={{ padding: '8px 10px', fontFamily: mono, fontSize: 10, fontWeight: 700, letterSpacing: '.08em', color: 'var(--muted)', borderBottom: '1px solid var(--line)', display: 'flex', alignItems: 'center', gap: 6 }}><KindIcon kind={col.key} />{col.title}</div>
            {list.length === 0 ? <div style={{ padding: 10, fontSize: 11, color: '#A3A3A3' }}>No matches</div> : list.map((en) => {
              const idx = flatIdx++;
              const on = idx === active;
              return (
                <button key={en.key} type="button" role="option" aria-selected={on} data-idx={idx} data-hash-kind={en.kind}
                  onMouseDown={(e) => { e.preventDefault(); onPick(en); }}
                  onMouseEnter={() => onHover && onHover(idx)}
                  style={{ display: 'block', width: '100%', textAlign: 'left', padding: '6px 10px', border: 'none', background: on ? 'var(--card)' : 'transparent', cursor: 'pointer', fontSize: 12, color: 'var(--text)' }}>
                  <span style={{ color: KIND_COLORS[en.kind] || 'var(--muted)', fontWeight: 600 }}>{en.title || en.insert}</span>
                  {en.detail ? <span style={{ display: 'block', fontSize: 10, color: 'var(--muted)', marginTop: 1 }}>{en.detail}</span> : null}
                </button>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

export function AtPicker({ list, active, onPick, onHover, bottom = 58 }: { list: MentionAtItem[]; active: number; onPick: (a: MentionAtItem) => void; onHover?: (idx: number) => void; bottom?: number | string }) {
  return (
    <div role="listbox" className="mention-popup at-popup" data-testid="agent-at-picker" style={{ position: 'absolute', left: 8, right: 8, bottom, background: 'var(--surface)', border: '1px solid var(--line-2)', borderRadius: 8, boxShadow: '0 12px 40px rgba(20,40,32,.22)', zIndex: 30, maxHeight: 280, overflowY: 'auto', minWidth: 0 }}>
      <div style={{ padding: '8px 10px', fontFamily: mono, fontSize: 10, fontWeight: 700, letterSpacing: '.08em', color: 'var(--muted)', borderBottom: '1px solid var(--line)' }}>{tr('roster.picker_title')}</div>
      {list.length === 0 ? <div style={{ padding: 10, fontSize: 11, color: 'var(--muted)' }}>{tr('roster.no_match')}</div> : list.map((a, idx) => (
        <button key={a.id} type="button" role="option" aria-selected={idx === active} data-idx={idx} data-handle={a.id} data-pill-kind={a.pillKind || 'specialist'}
          onMouseDown={(e) => { e.preventDefault(); onPick(a); }} onMouseEnter={() => onHover && onHover(idx)}
          style={{ display: 'block', width: '100%', textAlign: 'left', padding: '6px 10px', border: 'none', background: idx === active ? 'var(--card)' : 'transparent', cursor: 'pointer', fontSize: 12, color: 'var(--text)' }}>
          <span style={{ color: 'var(--accent-ink)', fontWeight: 600 }}>@{a.id}</span> <span style={{ color: 'var(--muted)' }}>{a.name}</span>
          <span style={{ display: 'block', fontSize: 10, color: 'var(--muted)', marginTop: 1 }}>{a.domain}{' · '}{a.badge || tr('roster.in_app')}</span>
        </button>
      ))}
    </div>
  );
}

export function pickerList(groups: Record<string, MentionEntity[]>, frag: string, cols: MentionHashCol[] = COLS): MentionEntity[] {
  const f = (frag || '').toLowerCase().trim();
  const activeCols = cols && cols.length ? cols : COLS;
  const out: MentionEntity[] = [];
  for (const col of activeCols) {
    for (const en of (groups[col.key] || []).filter((en) => !f || en.label.toLowerCase().includes(f) || en.insert.toLowerCase().includes(f)).slice(0, PER_COL)) out.push(en);
  }
  return out;
}

export default function MentionInput({
  value, onChange, onSubmit, disabled, placeholder, groups, compact, inputRef, pickerBottom, dock,
  testId = 'agent-input', ariaLabel, hashCols, richAt = false, extraAtItems = null, classifyHash = null,
}: MentionInputProps) {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const composing = useRef(false);
  const [frag, setFrag] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const [atFrag, setAtFrag] = useState<string | null>(null);
  const [atActive, setAtActive] = useState(0);
  const labelId = useId();
  const extraIdsKey = Array.isArray(extraAtItems) ? extraAtItems.map((x) => x.id).join('|') : '';

  useLayoutEffect(() => {
    const el = editorRef.current;
    if (!el || composing.current) return;
    if (serialize(el) === value) return;
    const focused = document.activeElement === el;
    const extraAtIds = Array.isArray(extraAtItems) ? extraAtItems.map((x) => x.id) : [];
    renderInto(el, value || '', pillLabels(groups && groups.wbs), { richAt, extraAtIds, classifyHash });
    if (focused) caretToEnd(el);
  }, [value, richAt, extraIdsKey]);

  useEffect(() => {
    if (inputRef) {
      inputRef.current = {
        focus: () => { editorRef.current?.focus(); if (editorRef.current) caretToEnd(editorRef.current); },
        el: () => editorRef.current,
      };
    }
  }, [inputRef]);

  useLayoutEffect(() => {
    const q = trailingQuery(value);
    if (q !== frag) setFrag(q);
    if (active) setActive(0);
  }, [value]);

  useLayoutEffect(() => {
    const q = richAt ? richAtQuery(value) : atQuery(value);
    if (q !== atFrag) setAtFrag(q);
    if (!atActive) return;
    setAtActive(0);
  }, [value, richAt]);

  const emit = () => { const el = editorRef.current; if (el) onChange(serialize(el)); };
  const list = frag != null ? pickerList(groups || {}, frag, hashCols) : [];
  const open = frag != null && (list.length > 0 || frag === '');

  const pick = (en: MentionEntity) => {
    const cur = editorRef.current ? serialize(editorRef.current) : value;
    const next = applyPick(cur, en.insert);
    onChange(next);
    setFrag(null);
    requestAnimationFrame(() => { const el = editorRef.current; if (el) { el.focus(); caretToEnd(el); } });
  };

  const atList: MentionAtItem[] = atFrag != null
    ? (richAt && Array.isArray(extraAtItems)
      ? [
          ...atCandidates(atFrag),
          ...extraAtItems.filter((it) => {
            const f = String(atFrag || '').toLowerCase().trim();
            return !f || it.id.toLowerCase().includes(f) || String(it.name || '').toLowerCase().includes(f) || String(it.domain || '').toLowerCase().includes(f);
          }),
        ]
      : atCandidates(atFrag))
    : [];
  const atOpen = atFrag != null;
  const pickAt = (a: MentionAtItem) => {
    const cur = editorRef.current ? serialize(editorRef.current) : value;
    onChange(richAt ? applyRichAtPick(cur, a.id) : applyAtPick(cur, a.id));
    setAtFrag(null);
    requestAnimationFrame(() => { const el = editorRef.current; if (el) { el.focus(); caretToEnd(el); } });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (atOpen) {
      if (atList.length && e.key === 'ArrowDown') { e.preventDefault(); setAtActive((a) => (a + 1) % atList.length); return; }
      if (atList.length && e.key === 'ArrowUp') { e.preventDefault(); setAtActive((a) => (a - 1 + atList.length) % atList.length); return; }
      if (atList.length && ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab')) { e.preventDefault(); pickAt(atList[Math.min(atActive, atList.length - 1)]); return; }
      if (e.key === 'Escape') { e.preventDefault(); setAtFrag(null); return; }
    }
    if (open && list.length) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => (a + 1) % list.length); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => (a - 1 + list.length) % list.length); return; }
      if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') { e.preventDefault(); pick(list[Math.min(active, list.length - 1)]); return; }
      if (e.key === 'Escape') { e.preventDefault(); setFrag(null); return; }
    }
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); onSubmit(); }
  };

  return (
    <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
      {atOpen && !open ? <AtPicker list={atList} active={atActive} onPick={pickAt} onHover={setAtActive} bottom={pickerBottom != null ? pickerBottom : '100%'} /> : null}
      {open ? <HashPicker groups={groups || {}} frag={frag} active={active} onPick={pick} onHover={setActive} bottom={pickerBottom != null ? pickerBottom : '100%'} cols={hashCols} /> : null}
      {!value ? <div className="mention-placeholder" style={{ position: 'absolute', left: compact ? 10 : 12, top: compact ? (dock ? 7 : 6) : 9, right: compact ? 10 : 12, fontSize: 12, color: 'var(--muted)', pointerEvents: 'none', lineHeight: 1.35, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>{placeholder}</div> : null}
      <label id={labelId} className="sr-only">{ariaLabel || tr('ws.dk.ag_label')}</label>
      <div
        ref={editorRef}
        className={'mention-editor' + (disabled ? ' disabled' : '')}
        data-testid={testId}
        contentEditable={!disabled}
        role="textbox"
        aria-multiline="true"
        aria-labelledby={labelId}
        aria-placeholder={placeholder}
        aria-disabled={disabled ? 'true' : undefined}
        suppressContentEditableWarning
        onInput={emit}
        onKeyDown={onKeyDown}
        onCompositionStart={() => { composing.current = true; }}
        onCompositionEnd={() => { composing.current = false; emit(); }}
        onPaste={(ev: any) => { ev.preventDefault(); document.execCommand('insertText', false, ev.clipboardData.getData('text/plain')); }}
        style={{ minHeight: compact ? 30 : 46, maxHeight: 140, overflowY: 'auto', fontSize: 12, lineHeight: 1.35, padding: compact ? (dock ? '6px 9px' : '5px 9px') : '9px 12px', borderRadius: compact ? 9 : 8, border: '1px solid var(--line-2)', background: 'var(--surface)', color: 'var(--text)', outline: 'none', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}
      />
    </div>
  );
}
