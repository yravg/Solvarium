import React, { useRef, useState } from 'react';
import type { ChangeEvent, ReactElement } from 'react';
import { Input } from '../../../design/ui';
import { dmy } from '../../../analysis/forensics/rev.ts';
import { tr } from '../../../i18n/index.js';

export interface DateInputProps {
  value?: string;
  onChange: (iso: string) => void;
  disabled?: boolean;
  invalid?: boolean;
  testid?: string;
  className?: string;
  title?: string;
  'aria-label'?: string;
  [key: string]: unknown;
}

// DD/MM/YYYY or YYYY-MM-DD to ISO; '' clears; null when it is no calendar date.
export function parseDate(text: string): string | null {
  const t = text.trim();
  if (!t) return '';
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(t), iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  const [y, mo, d] = m ? [m[3], m[2].padStart(2, '0'), m[1].padStart(2, '0')] : iso ? iso.slice(1) : [];
  const out = y + '-' + mo + '-' + d, day = new Date(out + 'T00:00:00Z');
  return y && !isNaN(day.getTime()) && day.toISOString().slice(0, 10) === out ? out : null;
}

// Reads and types DD/MM/YYYY whatever the browser locale; stored values stay ISO. The hidden native input keeps the calendar popup.
export default function DateInput({ value, onChange, disabled, invalid, testid, className, ...rest }: DateInputProps): ReactElement {
  const [draft, setDraft] = useState<string | null>(null), pick = useRef<HTMLInputElement | null>(null);
  const bad = draft != null && parseDate(draft) == null;
  const type = (t: string): void => { setDraft(t); const d = parseDate(t); if (d != null && d !== (value || '')) onChange(d); };
  return (
    <span className={'fx-date' + (className ? ' ' + className : '')}>
      <Input {...rest} data-testid={testid} placeholder={tr('forensics.date_format')} inputMode="numeric" value={draft ?? (value ? dmy(value) : '')} disabled={disabled} invalid={invalid || bad}
        title={bad ? tr('forensics.date_invalid') : rest.title} onChange={(e: ChangeEvent<HTMLInputElement>) => type(e.target.value)} onBlur={() => { if (!bad) setDraft(null); }} />
      <input ref={pick} type="date" tabIndex={-1} aria-hidden="true" value={value || ''} disabled={disabled} onChange={e => { setDraft(null); onChange(e.target.value); }} />
      <button type="button" aria-label={tr('forensics.date_pick', { field: rest['aria-label'] || '' })} disabled={disabled} onClick={() => pick.current && pick.current.showPicker()} />
    </span>
  );
}
