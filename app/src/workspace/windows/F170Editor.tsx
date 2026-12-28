// PLG-023: the code editor of Dev Tools (F170): the F71 editor (c11 editor classes: gutter, highlight layer under a textarea, completion pop)
// with the modes of plugins/devEditor.js: HTML, JS, CSS, Spider script and JSON by file name, `sol.` / `tx.` completion from the one schema
// (the rows sol.d.ts is generated from), and the lint (brackets, JSON, and the static scan that Create version would refuse) by line.
// Ctrl+S saves (the preview reloads on save); Tab / Enter takes a completion, Escape closes it.
import React, { useRef, useState, useMemo } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { modeOf, highlight, completeAt, lint } from '../../plugins/devEditor.js';

const LH = 17;

interface HighlightSpan {
  c?: string;
  x: string;
}

interface LintDiag {
  line: number;
  severity: 'error' | 'warning' | string;
  message: string;
}

interface CompletionItem {
  label: string;
  insert: string;
  detail?: string;
  desc?: string;
}

export interface F170EditorProps {
  t: (key: string, params?: Record<string, unknown>) => string;
  path: string;
  text: string;
  onChange: (next: string) => void;
  onSave: () => void;
  readOnly?: boolean;
}

export default function F170Editor({ t, path, text, onChange, onSave, readOnly }: F170EditorProps) {
  const ta = useRef<HTMLTextAreaElement | null>(null);
  const hl = useRef<HTMLPreElement | null>(null);
  const gut = useRef<HTMLDivElement | null>(null);
  const mode = modeOf(path) as string;
  const [caret, setCaret] = useState(0);
  const [pick, setPick] = useState(0);
  const [off, setOff] = useState(true);
  const lines = useMemo(() => highlight(text, mode) as HighlightSpan[][], [text, mode]);
  const diag = useMemo(() => lint(text, mode, path) as LintDiag[], [text, mode, path]);
  const sevOf: Record<number, string> = Object.fromEntries(diag.map((d) => [d.line, d.severity]));
  const comps: CompletionItem[] = off || readOnly ? [] : (completeAt(text, caret, mode) as CompletionItem[]);
  const sync = () => {
    if (hl.current && ta.current) {
      hl.current.scrollTop = ta.current.scrollTop;
      hl.current.scrollLeft = ta.current.scrollLeft;
    }
    if (gut.current && ta.current) gut.current.scrollTop = ta.current.scrollTop;
  };
  const put = (next: string, at: number) => {
    onChange(next);
    setCaret(at);
    requestAnimationFrame(() => {
      if (ta.current) { ta.current.selectionStart = ta.current.selectionEnd = at; }
    });
  };
  const accept = (c: CompletionItem) => {
    const at = caret + c.insert.length;
    put(text.slice(0, caret) + c.insert + text.slice(caret), at);
    setPick(0);
    setOff(!c.insert.endsWith('.'));
  };
  const onKey = (e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); onSave(); return; }
    if (comps.length) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setPick((p) => (p + 1) % comps.length); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); setPick((p) => (p - 1 + comps.length) % comps.length); return; }
      if (e.key === 'Tab' || e.key === 'Enter') { e.preventDefault(); accept(comps[Math.min(pick, comps.length - 1)]); return; }
      if (e.key === 'Escape') { e.preventDefault(); setOff(true); return; }
    } else if (e.key === 'Tab' && !readOnly) {
      e.preventDefault();
      const s = e.currentTarget.selectionStart;
      put(text.slice(0, s) + '  ' + text.slice(e.currentTarget.selectionEnd), s + 2);
    }
  };
  const onText = (v: string) => {
    onChange(v);
    const s = ta.current ? ta.current.selectionStart : v.length;
    setCaret(s);
    setPick(0);
    setOff(!/[\w$.]$/.test(v.slice(0, s)));
  };
  const goLine = (n: number) => {
    const i = text.split('\n').slice(0, n - 1).join('\n').length + (n > 1 ? 1 : 0);
    if (ta.current) {
      ta.current.focus();
      ta.current.selectionStart = ta.current.selectionEnd = i;
      ta.current.scrollTop = Math.max(0, (n - 4) * LH);
      sync();
    }
  };
  const pos = (() => {
    const ls = text.slice(0, caret).split('\n');
    return {
      top: 6 + ls.length * LH - (ta.current ? ta.current.scrollTop : 0),
      left: 42 + Math.min(ls[ls.length - 1].length, 70) * 6.9,
    };
  })();
  const cur = comps[Math.min(pick, comps.length - 1)];

  return (
    <div data-testid="f170-editor-box" data-mode={mode}>
      <div className="c11-edit" style={{ minHeight: 260, maxHeight: 360 }}>
        <div className="c11-gutter" ref={gut}>{lines.map((_, i) => <div key={i} className={sevOf[i + 1] === 'error' ? 'e' : sevOf[i + 1] === 'warning' ? 'w' : ''}>{i + 1}</div>)}</div>
        <div className="c11-ed-wrap">
          <pre className="c11-ed-hl" ref={hl} aria-hidden="true" data-testid="f170-hl">
            {lines.map((sp, i) => <div key={i} style={{ height: LH }}>{sp.map((s, j) => <span key={j} className={s.c || ''}>{s.x}</span>)}{sp.length ? null : ' '}</div>)}
            <div style={{ height: LH }}> </div>
          </pre>
          <textarea
            className="c11-ed-ta"
            ref={ta}
            value={text}
            readOnly={readOnly}
            spellCheck={false}
            aria-label={t('editor_of', { path })}
            data-testid="f170-editor"
            onChange={(e) => onText(e.target.value)}
            onScroll={sync}
            onKeyDown={onKey}
            onClick={(e) => { setCaret(e.currentTarget.selectionStart); setOff(true); }}
          />
          {comps.length && cur ? (
            <div className="c11-pop" role="listbox" style={{ left: Math.min(pos.left, 380), top: pos.top + 4 }} data-testid="f170-complete">
              {comps.map((c, i) => (
                <button type="button" key={c.label} role="option" aria-selected={i === pick} data-testid={'f170-comp-' + c.label} onMouseDown={(e) => { e.preventDefault(); accept(c); }}>{c.label}</button>
              ))}
              <div className="c11-note" style={{ padding: '4px 8px', borderTop: '1px solid var(--line, #E5DCC7)', whiteSpace: 'normal', maxWidth: 380 }} data-testid="f170-comp-detail">
                {cur.detail}{cur.desc ? <><br />{cur.desc}</> : null}
              </div>
            </div>
          ) : null}
        </div>
      </div>
      {diag.length ? (
        <ul className="c11-list" data-testid="f170-lint">
          {diag.slice(0, 30).map((d, i) => (
            <li key={i}>
              <button type="button" className="c11-chip" onClick={() => goLine(d.line)} data-testid={'f170-lint-' + d.line}>{t('line', { n: d.line })}</button>{' '}
              <span className="c11-note" style={{ color: d.severity === 'error' ? 'var(--bad, #B4451F)' : 'var(--warn, #8A5A00)' }}>{d.message}</span>
            </li>
          ))}
        </ul>
      ) : <div className="c11-note" data-testid="f170-nolint">{t('no_lint')}</div>}
    </div>
  );
}
