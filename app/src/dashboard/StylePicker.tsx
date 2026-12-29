import React from 'react';
import { tr } from '../i18n/index.ts';
import { STYLES, SKINS, styleLabel, tokensOf } from './styles.js';

// DFS-020 (canvas F07): Style on the page toolbar. A disclosure like More (DashCompose.jsx PageBar): real buttons with aria-pressed, Tab walks
// in, the arrow keys move between the style swatches, Esc closes and gives the focus back to Style, a click outside closes. Each swatch is
// drawn in its own style (its tokens on the preview). look = { name, skin, mode }; onChange(patch). canStyle false (a viewer): style and skin
// are read only, Light / Dark still changes (the viewer's own view).
const SPARK = 'M2 22 L14 17 L26 19 L38 10 L50 12 L62 4';

export interface StyleLook {
  name: string;
  skin: string;
  mode: string;
}

export interface StylePickerProps {
  look: StyleLook;
  onChange: (patch: Partial<StyleLook>) => void;
  canStyle: boolean;
}

export default function StylePicker({ look, onChange, canStyle }: StylePickerProps) {
  const [open, setOpen] = React.useState(false), ref = React.useRef<HTMLSpanElement | null>(null);
  React.useEffect(() => {
    if (!open) return undefined;
    const off = (e: PointerEvent) => { if (ref.current && e.target instanceof Node && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('pointerdown', off); return () => document.removeEventListener('pointerdown', off);
  }, [open]);
  const skinName = (SKINS.find((s: any) => s[0] === look.skin) || SKINS[0])[1], modeName = tr(look.mode === 'dark' ? 'ws.wc.db_dark' : 'ws.wc.db_light');
  const arrows = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>)[e.key]; if (!step) return;
    const list = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('button')], i = list.indexOf(document.activeElement as HTMLButtonElement); if (i < 0) return;
    e.preventDefault(); list[(i + step + list.length) % list.length].focus();
  };
  const seg = (items: Array<[string, string]>, cur: string, key: keyof StyleLook, dis: boolean) => items.map(([id, label]) => (
    <button type="button" key={id} className={'btn sm' + (cur === id ? ' primary' : '')} aria-pressed={cur === id} disabled={dis} onClick={() => onChange({ [key]: id })} data-testid={'dash-style-' + key + '-' + id}>{label}</button>));
  return (
    <span ref={ref} className="dsh-more" onBlur={e => { if (open && e.relatedTarget instanceof Node && !e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}
      onKeyDown={e => { if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false); ref.current?.querySelector<HTMLButtonElement>('[data-testid="dash-style"]')?.focus(); } }}>
      <button type="button" className={'btn' + (open ? ' primary' : '')} aria-expanded={open} aria-controls="dsh-style-pop" data-testid="dash-style"
        aria-label={tr('ws.wc.db_style_label', { s: styleLabel(look.name), k: skinName, m: modeName })} onClick={() => setOpen(!open)}>
        {tr('ws.wc.db_style')}{look.name === 'classic' ? '' : ' · ' + look.name}{look.mode === 'dark' ? ' · ' + modeName : ''} ▾</button>
      <div id="dsh-style-pop" className="dsh-more-pop dsh-style-pop" role="group" aria-label={tr('ws.wc.db_style_title')} hidden={!open} data-testid="dash-style-pop">
        <p className="m">{canStyle ? tr('ws.wc.db_style_intro') : tr('ws.wc.db_style_ro')}</p>
        <div className="sws" role="group" aria-label={tr('ws.wc.db_style_title')} onKeyDown={arrows}>
          {STYLES.map((s: any) => (
            <button type="button" key={s.id} className="sw" aria-pressed={look.name === s.id} disabled={!canStyle} onClick={() => onChange({ name: s.id })} data-testid={'dash-style-name-' + s.id}>
              <span className="pv" aria-hidden="true" style={tokensOf({ ...look, name: s.id }) as React.CSSProperties}><span><i>SPI</i><em>0.94</em><svg width="64" height="24" viewBox="0 0 64 24"><path d={SPARK} /></svg></span></span>
              <b>{styleLabel(s.id)}</b><span>{s.file}</span>
            </button>))}
        </div>
        <div className="row" role="group" aria-label={tr('ws.wc.db_skin')}><b>{tr('ws.wc.db_skin')}</b>{seg(SKINS as Array<[string, string]>, look.skin, 'skin', !canStyle)}</div>
        <div className="row" role="group" aria-label={tr('ws.wc.db_mode')}><b>{tr('ws.wc.db_mode')}</b>{seg([['light', tr('ws.wc.db_light')], ['dark', tr('ws.wc.db_dark')]], look.mode, 'mode', false)}</div>
      </div>
    </span>);
}
