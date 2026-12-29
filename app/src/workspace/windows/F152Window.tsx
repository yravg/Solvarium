import RawDelivery from '../../views/whatif/Delivery.jsx';
import { savedPlans } from '../../views/whatif/deliverySources.js';
// F152 Scenarios from chat (XLG-234, board 12): the add-in's chat task pane for what-ifs. A request ("Compare: A vs B", "what if ...") goes
// through the chat skills (logic/chatWire.js chatWire: one scenario per what-if, the comparison table, a question when a name does not resolve);
// the thread keeps the replies with their time. Scenarios in this book lists every scenario with a box: Compare selected opens F153, Write
// selected books them as the last what-if and opens the F154 scenario book. New chat clears the thread; Copy puts a reply on the clipboard.
import React, { useState } from 'react';
import type { ChangeEvent, FormEvent, KeyboardEvent as ReactKeyboardEvent, ReactElement } from 'react';
import { Markdown as RawMarkdown } from '../../views/AgentBits.jsx';
import { useAppRev, Sec as RawSec, Btn as RawBtn, copyToClipboard, hhmm } from './c08kit.tsx';
import { addStrings } from '../../i18n/index.js';
import strings from '../../i18n/ws/xlgvessel.json' with { type: 'json' };
addStrings(strings);

const Delivery = RawDelivery as unknown as (props: { test: string; count: number; disabled?: boolean; make: () => unknown }) => ReactElement | null;
const Markdown = RawMarkdown as unknown as (props: { text: string }) => ReactElement | null;
const Sec = RawSec as unknown as (props: Record<string, unknown>) => ReactElement | null;
const Btn = RawBtn as unknown as (props: Record<string, unknown>) => ReactElement | null;

interface ScenarioEntry {
  id: string;
  name: string;
  creator?: string;
}

interface ThreadEntry {
  who: 'me' | 'sol';
  text: string;
  at: number;
  warn?: boolean;
  ms?: number;
  made?: unknown[];
}

export interface F152WindowProps {
  api: {
    t: (key: string, vars?: Record<string, unknown>) => string;
    project: () => unknown;
    open: (id: string, props?: Record<string, unknown>) => void;
    app: {
      scenarios?: ScenarioEntry[];
      project?: unknown;
      _lastWhatIf?: { project: unknown; ids: string[] };
      [key: string]: unknown;
    };
  };
}

export default function F152Window({ api }: F152WindowProps) {
  useAppRev(api);
  const t = api.t;
  const app = api.app;
  const project = api.project();
  const [msg, setMsg] = useState<string>('');
  const [thread, setThread] = useState<ThreadEntry[]>([]);
  const [busy, setBusy] = useState<boolean>(false);
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const list = app.scenarios || [];
  const send = () => {
    const text = msg.trim();
    if (!text || busy) return;
    const t0 = Date.now();
    setBusy(true);
    setThread((l) => [...l, { who: 'me', text, at: t0 }]);
    setMsg('');
    import('../logic/chatWire.js').then((m) => Promise.resolve(m.chatWire(app, text) as unknown)).then((raw: unknown) => {
      const r = raw as { text?: string; warn?: boolean; scenarios?: unknown[] } | null;
      const reply = r && r.text ? r : { text: t('ws.xlgvessel.chat_hint'), warn: true };
      setThread((l) => [...l, { who: 'sol', text: reply.text || '', warn: !!reply.warn, at: Date.now(), ms: Date.now() - t0, made: reply.scenarios || [] }]);
    }).catch((e: unknown) => setThread((l) => [...l, { who: 'sol', text: e instanceof Error ? e.message : String(e), warn: true, at: Date.now(), ms: Date.now() - t0, made: [] }]))
      .finally(() => setBusy(false));
  };
  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const ids = list.filter((s) => picked.has(s.id)).map((s) => s.id);
  const write = () => { app._lastWhatIf = { project: app.project, ids }; api.open('F154', { cmd: 'book' }); };
  if (!project) return <div className="c4" data-testid="f152"><div className="c4-body"><div className="c4-note" role="status">{t('ws.xlgvessel.no_project')}</div></div></div>;
  return (
    <div className="c4" data-testid="f152" data-help="F152" style={{ display: 'grid', gridTemplateRows: 'auto 1fr auto', height: '100%', minHeight: 0 }}>
      <div className="c4-head"><span className="c4-title">{t('ws.xlgvessel.chat_title')}</span><span className="c4-grow" />
        <Btn kind="link" disabled={!thread.length} onClick={() => setThread([])} data-testid="f152-new">{t('ws.xlgvessel.new_chat_btn')}</Btn></div>
      <div className="c4-body" style={{ overflow: 'auto', minHeight: 0 }}>
        <div role="log" aria-live="polite" aria-label={t('ws.xlgvessel.chat_title')} data-testid="f152-thread">
          {!thread.length ? <div className="c4-note" data-testid="f152-hint">{t('ws.xlgvessel.chat_hint')}</div> : null}
          {thread.map((m, i) => (
            <div key={i} data-testid={m.who === 'me' ? 'f152-me' : 'f152-reply'} style={{ margin: '6px 0', padding: 8, borderRadius: 6, background: m.who === 'me' ? '#EEF3F8' : m.warn ? '#FBF1E1' : '#F5F2EA' }}>
              <div className="c4-note">{m.who === 'me' ? t('ws.xlgvessel.you') : 'Solvarium'} · {hhmm(m.at)}{m.ms != null ? ' · ' + (m.ms / 1000).toFixed(1) + ' s' : ''}</div>
              {m.who === 'me' ? <div>{m.text}</div> : <Markdown text={m.text} />}
              {m.who === 'sol' ? <div className="c4-row" style={{ flexWrap: 'wrap' }}>
                <Btn kind="link" onClick={() => copyToClipboard(m.text)} data-testid="f152-copy">{t('ws.xlgvessel.copy')}</Btn>
                {m.made && m.made.length ? <Btn kind="link" onClick={() => api.open('F153', { cmd: 'compare' })} data-testid="f152-compare-made">{t('ws.xlgvessel.compare_side')}</Btn> : null}
              </div> : null}
            </div>))}
          {busy ? <div className="c4-note" role="status" data-testid="f152-busy">{t('ws.xlgvessel.thinking')}</div> : null}
        </div>
        <Sec title={t('ws.xlgvessel.in_book')} testid="f152-scenarios">
          {!list.length ? <div className="c4-note">{t('ws.xlgvessel.compare_none')}</div> : list.map((s) => (
            <label key={s.id} style={{ display: 'flex', gap: 6, alignItems: 'baseline' }}><input type="checkbox" checked={picked.has(s.id)} onChange={() => toggle(s.id)} data-testid="f152-pick" />
              <span>{s.name}<span className="c4-note"> · {s.creator === 'agent' ? t('ws.xlgvessel.from_chat') : t('ws.xlgvessel.by_hand')}</span></span></label>))}
          <div className="c4-row" style={{ flexWrap: 'wrap' }}>
            <Btn disabled={!list.length} onClick={() => api.open('F153', { cmd: 'compare' })} data-testid="f152-compare">{t('ws.xlgvessel.compare_sel', { n: ids.length || list.length })}</Btn>
            <Delivery test="f152-present" count={ids.length || list.length} disabled={!list.length || busy} make={() => savedPlans(app, ids.length ? list.filter((s) => picked.has(s.id)) : list)} />
            <Btn disabled={!ids.length} onClick={write} data-testid="f152-write">{t('ws.xlgvessel.write_sel', { n: ids.length })}</Btn>
          </div>
        </Sec>
      </div>
      <form onSubmit={(e: FormEvent<HTMLFormElement>) => { e.preventDefault(); send(); }} style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 6, padding: 8, borderTop: '1px solid rgba(0,0,0,.08)' }}>
        <label className="sr-only" htmlFor="f152-msg">{t('ws.xlgvessel.message')}</label>
        <textarea id="f152-msg" rows={2} value={msg} onChange={(e: ChangeEvent<HTMLTextAreaElement>) => setMsg(e.target.value)} onKeyDown={(e: ReactKeyboardEvent<HTMLTextAreaElement>) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} placeholder={t('ws.xlgvessel.placeholder')} data-testid="f152-input" style={{ width: '100%', resize: 'vertical' }} />
        <Btn kind="primary" type="submit" disabled={busy || !msg.trim()} data-testid="f152-send">{t('ws.xlgvessel.send')}</Btn>
      </form>
    </div>
  );
}
