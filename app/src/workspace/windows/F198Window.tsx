// F198 Drafts (WF-T06): the nine hand-in drafts of the open schedule (analysis/drafts), editable, with Copy, Export (Word / Excel / PowerPoint /
// PDF through the repo's own writers) and Insert into chat. The text in the editor is what every export writes. Nothing is ever sent from here.
// props.kind opens one draft (the chat reply's Open chip passes it); props.eventId picks the delay event of the EoT letter; props.text (WF-T12: the
// response to the comments attached in chat, which the window cannot read again) opens as the edited text of that draft.
import React, { useState, useEffect, useMemo } from 'react';
import type { CSSProperties } from 'react';
import { useAppRev, Btn, downloadBytes, printHtml, copyToClipboard } from './c08kit.tsx';
import { toModel } from '../../analysis/drafts/drafts.js';
import { ALL_KINDS as KINDS, anyKindOf as kindOf } from '../../analysis/drafts/reviewDrafts.ts';
import { draftInputs, buildDraft } from '../../agent/draftChat.js';
import { build, toHtml } from '../logic/reportFormats.js';
import { toPptx, PPTX_MIME } from '../../io/pptxWrite.ts';
import { logExport } from '../../util/download.ts';
import { reportFailure } from '../../util/safe.js';
import { addStrings } from '../../i18n/index.js';
import strings from '../../i18n/ws/drafts.json' with { type: 'json' };
addStrings(strings);

interface DraftKindMeta {
  id: string;
  title: string;
  formats: string[];
}

interface DraftEventItem {
  id: string;
  title?: string;
}

interface DraftInputsData {
  revisions: unknown[];
  contract: unknown[];
  events: DraftEventItem[];
  [k: string]: unknown;
}

interface BuiltDraftResult {
  ok: boolean;
  error?: string;
  value?: {
    text: string;
    sources: unknown[];
    eventId?: string | null;
    facts: { name: string };
  };
}

export interface F198Api {
  t: (k: string, v?: Record<string, unknown>) => string;
  project: () => unknown;
  app: {
    histProjectKey?: () => string | null;
    agentPush?: (msg: { role: string; mode: string; template: string; chips: unknown[]; text: string }) => void;
    [k: string]: unknown;
  };
  [k: string]: unknown;
}

export interface F198WindowProps {
  api: F198Api;
  props?: {
    kind?: string;
    eventId?: string | null;
    text?: string;
  };
}

const MUTED: CSSProperties = { fontSize: 11, color: 'var(--muted)' };
const item = (on: boolean): CSSProperties => ({ textAlign: 'left', padding: '6px 8px', border: '1px solid ' + (on ? 'var(--ink)' : 'var(--line-2)'), borderRadius: 6, background: on ? 'var(--card)' : 'var(--panel)', cursor: 'pointer', fontSize: 12, color: 'inherit', fontFamily: 'inherit' });
const fileBase = (k: string, name: string): string => (String(name || 'project') + ' ' + k).replace(/[^\w.-]+/g, '_'); // one safe name for every format

export default function F198Window({ api, props: given }: F198WindowProps) {
  const props = given || {}, t = api.t, app = api.app, rev = useAppRev(api);
  const allKinds = KINDS as DraftKindMeta[];
  const [kind, setKind] = useState<string>(props.kind && kindOf(props.kind) ? props.kind : allKinds[0].id);
  const [eventId, setEventId] = useState<string | null>(props.eventId || null);
  const [inputs, setInputs] = useState<DraftInputsData | null>(null);
  const [edits, setEdits] = useState<Record<string, string>>(() => (props.text && props.kind && kindOf(props.kind) ? { [props.kind + ':']: props.text } : {}));
  const [view, setView] = useState<'edit' | 'preview'>('edit');
  const [msg, setMsg] = useState<string>('');
  useEffect(() => { if (props.kind && kindOf(props.kind)) setKind(props.kind); if (props.eventId) setEventId(props.eventId); if (props.text && props.kind && kindOf(props.kind)) setEdits(s => ({ ...s, [props.kind + ':']: props.text as string })); }, [props.kind, props.eventId, props.text]);
  useEffect(() => { // the saved versions, contract dates and delay events of the open project; a new schedule state reads them again
    let dead = false; setInputs(null);
    if (!api.project()) return undefined;
    draftInputs(app).then((i: DraftInputsData) => { if (!dead) setInputs(i); }, (e: unknown) => { if (!dead) { reportFailure(app, t('ws.drafts.load_failed'), e); setInputs({ revisions: [], contract: [], events: [] }); } });
    return () => { dead = true; };
  }, [rev]); // eslint-disable-line react-hooks/exhaustive-deps
  const res = useMemo<BuiltDraftResult | null>(() => (inputs ? buildDraft(kind, inputs, { eventId: eventId as never }) as BuiltDraftResult : null), [inputs, kind, eventId]);
  const k = kindOf(kind) as DraftKindMeta;
  const made = res && res.ok ? res.value || null : null, key = kind + ':' + (eventId || '');
  const text = edits[key] != null ? edits[key] : made ? made.text : '';
  const say = (s: string) => setMsg(s);
  const pick = (id: string) => { setKind(id); setMsg(''); };
  const name = made ? made.facts.name : '';

  const save = (fmt: string) => {
    const base = fileBase(k.title, name), file = base;
    if (fmt === 'pptx') { downloadBytes(api, file + '.pptx', toPptx(toModel(text, 'pptx', k.title) as never), PPTX_MIME); return say(t('ws.drafts.saved', { name: file + '.pptx' })); }
    if (fmt === 'pdf') { const html = toHtml(toModel(text, 'doc', k.title)); printHtml(html); logExport(file + '.pdf', html.length, { project: app.histProjectKey ? app.histProjectKey() : null }); return say(t('ws.drafts.saved', { name: file + '.pdf' })); }
    const f = build(toModel(text, fmt === 'xlsx' ? 'xlsx' : 'doc', k.title), fmt, base);
    downloadBytes(api, f.name, f.bytes || new Uint8Array(), f.mime); say(t('ws.drafts.saved', { name: f.name }));
  };
  const copy = async () => say(t((await copyToClipboard(text)) ? 'ws.drafts.copied' : 'ws.drafts.copy_failed'));
  const insert = () => { if (app.agentPush) app.agentPush({ role: 'agent', mode: 'rules', template: 'draft', chips: [], text }); say(t('ws.drafts.inserted')); };
  const cites = made ? made.sources.length : 0, fill = (text.match(/\[to fill:/g) || []).length;

  const body = !api.project() ? <div role="alert" data-testid="f198-noproject">{t('ws.drafts.no_project')}</div>
    : !inputs ? <div role="status" style={MUTED} data-testid="f198-loading">{t('ws.drafts.loading')}</div>
    : !made ? <div role="alert" data-testid="f198-error">{res && res.error}</div>
    : view === 'edit'
      ? <textarea value={text} onChange={(e) => { const v = e.target.value; setEdits(s => ({ ...s, [key]: v })); }} aria-label={t('ws.drafts.text')} spellCheck data-testid="f198-text"
        style={{ width: '100%', height: '100%', minHeight: 320, resize: 'none', boxSizing: 'border-box', padding: '10px 12px', border: '1px solid var(--line-2)', borderRadius: 6, font: '12px/1.55 var(--font-mono, ui-monospace, monospace)', color: 'var(--text)', background: 'var(--panel)', tabSize: 2 }} />
      : <iframe title={t('ws.drafts.preview')} srcDoc={toHtml(toModel(text, 'doc', k.title))} data-testid="f198-preview" className="solv-keep-colours" style={{ width: '100%', height: '100%', minHeight: 320, border: '1px solid var(--line-2)', borderRadius: 6, background: 'Canvas', colorScheme: 'light' }} />; // the printed page stays paper-white in a dark theme

  return (
    <div className="c4" data-testid="f198" data-help="F198" data-kind={kind} style={{ display: 'flex', flexDirection: 'row', flexWrap: 'wrap', gap: 12, height: '100%', minHeight: 0 }}>
      <nav aria-label={t('ws.drafts.list')} style={{ flex: '1 1 200px', maxWidth: 250, display: 'grid', gap: 4, alignContent: 'start', overflow: 'auto', maxHeight: '100%' }}>
        {allKinds.map(x => (
          <button key={x.id} type="button" aria-current={kind === x.id ? 'true' : undefined} onClick={() => pick(x.id)} data-testid={'f198-kind-' + x.id} style={item(kind === x.id)}>
            <b style={{ display: 'block' }}>{t('ws.drafts.t_' + x.id)}</b>
            <span style={MUTED}>{t('ws.drafts.d_' + x.id)}</span>
          </button>))}
      </nav>
      <section aria-label={t('ws.drafts.t_' + kind)} style={{ flex: '3 1 360px', display: 'grid', gridTemplateRows: 'auto auto 1fr auto', gap: 8, minHeight: 0, minWidth: 0 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <h3 style={{ margin: 0, fontSize: 15 }}>{t('ws.drafts.t_' + kind)}</h3>
          {made ? <span style={MUTED} data-testid="f198-status">{t('ws.drafts.status', { cites, fill })}{edits[key] != null ? ' · ' + t('ws.drafts.edited') : ''}</span> : null}
          <span style={{ flex: 1 }} />
          <div role="tablist" aria-label={t('ws.drafts.views')} style={{ display: 'flex', gap: 4 }}>
            {(['edit', 'preview'] as const).map(v => <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => setView(v)} data-testid={'f198-view-' + v} style={item(view === v)}>{t('ws.drafts.' + v)}</button>)}
          </div>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
          {kind === 'eot-letter' && inputs ? (
            <label style={{ fontSize: 12, display: 'inline-flex', gap: 6, alignItems: 'center' }}>{t('ws.drafts.event')}
              <select value={(made && made.eventId) || ''} onChange={(e) => setEventId(e.target.value || null)} disabled={!inputs.events.length} data-testid="f198-event">
                {inputs.events.length ? inputs.events.map(e => <option key={e.id} value={e.id}>{e.id + (e.title ? ' ' + e.title : '')}</option>) : <option value="">{t('ws.drafts.no_event')}</option>}
              </select>
            </label>) : null}
          <Btn kind="primary" onClick={copy} disabled={!made} data-testid="f198-copy">{t('ws.drafts.copy')}</Btn>
          {k.formats.map(f => <Btn key={f} onClick={() => save(f)} disabled={!made} data-testid={'f198-save-' + f} title={t('ws.drafts.export') + ' ' + t('ws.drafts.f_' + f)}>{t('ws.drafts.f_' + f)}</Btn>)}
          <Btn onClick={insert} disabled={!made || !app.agentPush} data-testid="f198-insert">{t('ws.drafts.insert')}</Btn>
          <Btn kind="link" onClick={() => setEdits(s => { const n = { ...s }; delete n[key]; return n; })} disabled={edits[key] == null} title={t('ws.drafts.reset_tip')} data-testid="f198-reset">{t('ws.drafts.reset')}</Btn>
          {msg ? <span role="status" data-testid="f198-msg" style={{ fontSize: 11 }}>{msg}</span> : null}
        </div>
        <div style={{ minHeight: 0 }}>{body}</div>
        <p style={{ ...MUTED, margin: 0 }}>{t('ws.drafts.never_sent')}</p>
      </section>
    </div>
  );
}
