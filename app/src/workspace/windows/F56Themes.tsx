// A-01 parts of the F56 window: the contrast default (original palette / AA for everyone / AA when the system asks), the before / after swatches, the one-time
// notice, and the colour theme picker (the IDE list of logic/themes.js). Presentational: F56Window owns the stored prefs.
import React, { useMemo } from 'react';
import type { HTMLAttributes, ReactNode } from 'react';
import * as AY from '../logic/a11y.js';
import * as TH from '../logic/themes.js';
import { Chip, Btn, Sec, Radio, Check } from './c12kit.tsx';

export type ContrastMode = 'original' | 'aa' | 'system';
export const CONTRAST_MODES: ContrastMode[] = ['original', 'aa', 'system'];

type TranslateFn = (key: string, vars?: Record<string, unknown>) => string;

// the sample rows of the before / after boxes: fixed swatches (not live tokens), so they read the same in light and dark
const SAMPLE: [string, string, string][] = [['name', 'text', 'panel'], ['dur', 'muted', 'card'], ['crit', 'accent', 'panel'], ['calc', 'dim', 'panel'], ['btn', 'onAccent', 'accent']];

interface BoxProps {
  id: string;
  title: string;
  tokens: Record<string, string>;
  t: TranslateFn;
  pass?: boolean;
}

function Box({ id, title, tokens, t, pass }: BoxProps) {
  const T = tokens, r = (f: string, b: string) => AY.ratio(T[f], T[b]) as number;
  return (
    <div style={{ background: T.panel, color: T.text, border: '1px solid ' + T.line, borderRadius: 8, padding: '8px 10px' }} data-testid={'f56-cd-' + id}>
      <div className="c4-key" style={{ color: T.muted, marginBottom: 4 }}>{title} <span style={{ fontWeight: 700 }}>({pass ? t('ws.uia.a1_passes') : t('ws.uia.a1_fails')})</span></div>
      {SAMPLE.map(([k, f, b]) => {
        const v = r(f, b), ok = v >= 4.5;
        const label = k === 'name' ? t('ws.uia.a1_s_name') : k === 'dur' ? t('ws.uia.a1_s_dur') : k === 'crit' ? t('ws.uia.a1_s_crit') : k === 'calc' ? t('ws.uia.a1_s_calc') : null;
        return (
          <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '2px 0' }}>
            {label ? <span style={{ color: T[f], fontWeight: k === 'crit' ? 700 : 400, flex: 1 }}>{label}</span> : <span style={{ background: T.accent, color: T.onAccent, borderRadius: 7, padding: '3px 10px', fontWeight: 700, fontSize: 12 }}>{t('ws.uia.a1_s_btn')}</span>}
            {label ? null : <span style={{ flex: 1 }} />}
            <span className="c4-mono" style={{ border: '1px solid ' + T.line, borderRadius: 4, padding: '0 5px', fontSize: 11, color: T.text }} data-testid={'f56-cd-' + id + '-' + k}>{v.toFixed(2)} : 1 {ok ? '✓' : '✕'}</span>
          </div>
        );
      })}
    </div>
  );
}

export interface ContrastDefaultProps {
  t: TranslateFn;
  mode: ContrastMode;
  setMode: (mode: ContrastMode) => void;
  aaOn: boolean;
  sums?: Record<string, unknown>;
  status: ReactNode;
  notice?: boolean;
  onNotice: (useOriginal: boolean) => void;
  tipAa?: HTMLAttributes<HTMLDivElement>;
  children?: ReactNode;
}

/** The contrast default: three choices, the switch row and the two sample boxes. mode = the effective choice (original | aa | system). */
export function ContrastDefault({ t, mode, setMode, aaOn, sums, status, notice, onNotice, tipAa, children }: ContrastDefaultProps) {
  const opt = (v: ContrastMode) => ({
    v, label: <span><b>{t('ws.uia.a1_opt_' + v)}</b><small style={{ display: 'block', fontWeight: 400 }}>{t('ws.uia.a1_opt_' + v + '_sub', sums)}</small></span>, title: t('ws.uia.a1_opt_' + v),
  });
  return (
    <Sec title={t('ws.uia.a1_default_title')} testid="f56-cd" right={children}>
      {notice ? (
        <div className="c4-sec warn" role="status" style={{ marginBottom: 8 }} data-testid="f56-cd-notice">
          <div>{t('ws.uia.a1_notice')}</div>
          <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
            <Btn data-testid="f56-cd-notice-ok" onClick={() => onNotice(false)}>{t('ws.uia.a1_notice_ok')}</Btn>
            <Btn data-testid="f56-cd-notice-orig" onClick={() => onNotice(true)}>{t('ws.uia.a1_use_original')}</Btn>
          </div>
        </div>
      ) : null}
      <Radio stack testid="f56-cdm" value={mode} onChange={(v) => setMode(v as ContrastMode)} options={CONTRAST_MODES.map(opt)} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', margin: '8px 0' }} {...(tipAa || {})}>
        <Check checked={aaOn} onChange={(on) => setMode(on ? 'aa' : 'original')} label={t('ws.c12.f56_aa')} testid="f56-aa" />
        <Chip kind={aaOn ? 'good' : 'na'} testid="f56-cd-state">{aaOn ? t('ws.uia.a1_on') : t('ws.uia.a1_off')}</Chip>
        {mode !== 'original' ? <Btn kind="link" data-testid="f56-cd-original" onClick={() => setMode('original')}>{t('ws.uia.a1_use_original')}</Btn> : <Btn kind="link" data-testid="f56-cd-aa" onClick={() => setMode('aa')}>{t('ws.uia.a1_use_aa')}</Btn>}
        <span className="c4-note">{t('ws.uia.a1_switch_note')}</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 10 }}>
        <Box id="before" title={t('ws.uia.a1_before')} tokens={AY.ORIGINAL_TOKENS as Record<string, string>} t={t} pass={false} />
        <Box id="after" title={t('ws.uia.a1_after')} tokens={AY.TOKENS as Record<string, string>} t={t} pass />
      </div>
      <div role="status" aria-live="polite" className="c4-sec good" style={{ marginTop: 6, padding: '6px 10px' }} data-testid="f56-cd-status">{'✓ '}{status}</div>
    </Sec>
  );
}

const KIND: Record<string, string> = { dark: 'a1_kind_dark', light: 'a1_kind_light', 'hc-dark': 'a1_kind_hc', 'hc-light': 'a1_kind_hc' };

interface ThemeEntry {
  id: string;
  name: string;
  kind: string;
  hc?: boolean;
  shown: Record<string, string>;
}

interface ThemeAuditRow {
  id: string;
  kind: string;
  ratio: number;
  need: number;
  pass: boolean;
}

export interface ThemePickerProps {
  t: TranslateFn;
  value: string;
  onPick: (id: string) => void;
  preview: (id: string) => ReactNode;
}

/** The IDE theme list as one radio group of cards; `value` = the stored theme (light | dark | system | a theme id). */
export function ThemePicker({ t, value, onPick, preview }: ThemePickerProps) {
  const named = TH.NAMED as readonly ThemeEntry[];
  const rows = useMemo<Record<string, ThemeAuditRow[]>>(() => Object.fromEntries(named.map(th => [th.id, TH.auditTheme(th.id) as ThemeAuditRow[]])), [named]);
  const cur = TH.byId(value) as ThemeEntry | null;
  const sys = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)').matches : false;
  const unfilter = TH.isDarkTheme(value, sys) ? (AY.FILTER as string) : undefined;   // a dark page inverts every inline colour; the swatches undo that so they show the theme that would be applied
  return (
    <Sec title={t('ws.uia.a1_themes_title')} testid="f56-ide" right={<Chip kind="good" testid="f56-ide-count">{t('ws.uia.a1_themes_ok', { n: named.filter(th => rows[th.id].every(r => r.pass)).length, m: named.length })}</Chip>}>
      <div className="c4-note" style={{ marginBottom: 6 }}>{t('ws.uia.a1_themes_note')}</div>
      <div role="radiogroup" aria-label={t('ws.uia.a1_themes_title')} data-testid="f56-ide-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: 8 }}>
        {named.map(th => {
          const s = th.shown, min = Math.min(...rows[th.id].filter(r => r.kind === 'text').map(r => r.ratio)), on = th.id === value;
          return (
            <button key={th.id} type="button" role="radio" aria-checked={on} className="c4-btn" data-testid={'f56-ide-' + th.id} data-theme-id={th.id} onClick={() => onPick(th.id)}
              style={{ display: 'block', textAlign: 'left', padding: 6, borderWidth: 2, borderColor: on ? 'var(--accent)' : undefined, height: 'auto' }}>
              <span style={{ display: 'flex', height: 26, borderRadius: 4, overflow: 'hidden', border: '1px solid #8886', filter: unfilter }} aria-hidden="true">
                {[s.ink, s.panel, s.card, s['card-2'], s.text, s.accent].map((c, i) => <span key={i} style={{ flex: 1, background: c }} />)}
              </span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 5, flexWrap: 'wrap' }}>
                <b>{th.name}</b>
                <Chip kind="na">{t('ws.uia.' + KIND[th.kind])}</Chip>
              </span>
              <span className="c4-mono" style={{ display: 'block', fontSize: 11, whiteSpace: 'normal', overflowWrap: 'anywhere' }} data-testid={'f56-ide-min-' + th.id}>{t('ws.uia.a1_min', { r: min.toFixed(2), need: th.hc ? 7 : 4.5 })} {'✓'}</span>
            </button>
          );
        })}
      </div>
      {cur ? <figure style={{ margin: '8px 0 0', padding: 6, border: '2px solid var(--accent)', borderRadius: 8, maxWidth: 320 }} data-testid="f56-ide-fig">{preview(cur.id)}<figcaption className="c4-note" style={{ marginTop: 4 }}>{cur.name}</figcaption></figure> : null}
      {cur ? (
        <table className="c4-tbl" style={{ marginTop: 8 }} data-testid="f56-ide-table">
          <thead><tr><th>{t('ws.c12.f56_con_item')}</th><th>{t('ws.c12.f56_con_need')}</th><th>{cur.name}</th></tr></thead>
          <tbody>
            {rows[cur.id].map(r => <tr key={r.id} data-testid={'f56-ide-row-' + r.id}><td>{t('ws.uia.a1_pair_' + r.id)}</td><td className="c4-mono">{r.need}:1</td><td><Chip kind={r.pass ? 'good' : 'bad'}>{r.ratio.toFixed(2)}:1 {r.pass ? '✓' : '✕'}</Chip></td></tr>)}
          </tbody>
        </table>
      ) : null}
    </Sec>
  );
}
