// @ts-nocheck
// SolvaMods on Home (home-hub PRD 5.4, canvas board HM18): the band strip at the top of the Home page column, the status-bar items, the
// From mods group of a Home menu tab and the slash list of the Home and Assist composers. Loaded with React.lazy only once a mod is installed
// (boot.js sets app._xModsAny), so a Home with no mod loads none of this. Every point runs in the mod worker (plugins/modHost.js runMod) as
// the caller 'mod' (T1: a proposal at most); a crash or a run past its budget shows in that point only, with Disable mod (MOD-006).
import React from 'react';
import { tr, addStrings, useLocale } from '../../i18n/index.js';
import strings from '../../i18n/ws/mods.json' with { type: 'json' };
import { modPoints, readSafe, slashList, parseSlash, menuItemsOf, panelId, BUILTINS } from '../../plugins/modsCore.js';
import { runMod, onMods, modErrors, proposeMod } from '../../plugins/modHost.js';
import { viewText } from '../../plugins/viewTree.js';
import { PRESETS } from '../../agent/presets.js';
import ModView from './ModView.tsx';
import './mods.css';

addStrings(strings);

const store = () => { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } };
const userOf = (app) => (app.wsUser ? app.wsUser() : 'local');
/** the points of the started mods (none in Safe mode); re-renders on a mod error or event */
export function useModPoints(app) {
  useLocale();
  const [, force] = React.useReducer(x => x + 1, 0);
  React.useEffect(() => onMods(force), []);
  const records = app._xMods ? [...app._xMods.values()] : [];
  return modPoints(records, { safe: readSafe(store(), userOf(app)) });
}
const recOf = (app, key) => (app._xMods ? app._xMods.get(key) : null);
export const disableMod = (app, key, name) => import('../../plugins/extBoot.js').then(m => m.sharedRegistry().setEnabled(key, false)).then(() => { if (app.wsToast) app.wsToast(tr('ws.mods.disabled_done', { name })); });
const projKey = (app) => { const a = app.projActive ? app.projActive() : null; return (a && a.project && a.project.id) || (app.project && app.project.name) || ''; };

/** one point that runs on mount, when the open project changes and on its hook events (`on`) */
function usePointRun(app, p, point) {
  const [res, setRes] = React.useState(null);
  const run = React.useCallback(() => {
    const rec = recOf(app, p.key);
    if (rec) runMod(app, rec, p.command, { point }).then(setRes);
  }, [app, p.key, p.command, point]);
  const pk = projKey(app);
  React.useEffect(run, [run, pk]);
  const on = (p.on || []).join();
  React.useEffect(() => onMods(ev => { if (ev.type === 'event' && on.split(',').includes(ev.point)) run(); }), [run, on]);
  return res;
}

function Stopped({ app, p, error }) {
  return (
    <div className="smod-band bad" role="alert" data-testid={'smod-band-err-' + p.key}>
      <span className="smod-tag">{tr('ws.mods.tag')}</span>
      <p><b>{p.mod}</b> <b>{tr('ws.mods.stopped')}</b> {error} {tr('ws.mods.kept')}</p>
      <button type="button" className="smod-lnk" data-testid={'smod-disable-' + p.key} onClick={() => disableMod(app, p.key, p.mod)}>{tr('ws.mods.disable')}</button>
    </div>
  );
}

function Band({ app, p }) {
  const res = usePointRun(app, p, 'band'), [hidden, setHidden] = React.useState(null);
  if (!res || res === hidden || res.kind === 'empty' || res.kind === 'proposal') return null;
  if (res.kind === 'error') return <Stopped app={app} p={p} error={res.error} />;
  return (
    <div className="smod-band" role="status" data-testid={'smod-band-' + p.key + '-' + p.id}>
      <span className="smod-tag">{tr('ws.mods.tag')}</span>
      <div className="smod-band-b"><b>{p.mod}:</b> {res.kind === 'text' ? res.text : <ModView view={res.view} compact onPropose={(cs) => { const r = recOf(app, p.key); if (r) proposeMod(app, r, cs); }} />}</div>
      <button type="button" className="smod-x" aria-label={tr('ws.mods.dismiss')} title={tr('ws.mods.dismiss')} onClick={() => setHidden(res)}>×</button>
    </div>
  );
}

/** HomeTab: the strip of bands at the top of the page column */
export default function ModBands({ app }: Record<string, any>) {
  const pts = useModPoints(app);
  if (!pts.bands.length) return null;
  return <div className="smod-bands" aria-label={tr('ws.mods.bands')} data-testid="smod-bands">{pts.bands.map(b => <Band key={b.key + ':' + b.id} app={app} p={b} />)}</div>;
}

function StatusItem({ app, p }) {
  const res = usePointRun(app, p, 'statusItem');
  if (!res || res.kind === 'empty' || res.kind === 'proposal') return null;
  const bad = res.kind === 'error', text = bad ? p.mod + ': ' + tr('ws.mods.stopped') : res.kind === 'text' ? res.text : viewText(res.view).split('\n')[0];
  const go = () => app.wsOpen(bad ? 'F184' : p.opens && p.opens.startsWith('homePanel:') ? panelId(p.key, p.opens.slice(10)) : 'F184');
  return <button type="button" className={'it smod-sti' + (bad ? ' bad' : '')} data-testid={'smod-status-' + p.key + '-' + p.id} title={bad ? res.error : tr('ws.mods.status_label', { name: p.mod })} onClick={go}>{text.slice(0, 80)}</button>;
}

/** the status bar (workspace/ShellChrome.jsx StatusBar) */
export function ModStatus({ app }) {
  const pts = useModPoints(app);
  return <>{pts.status.map(s => <StatusItem key={s.key + ':' + s.id} app={app} p={s} />)}</>;
}

/** run a mod's slash command: the typed command and the answer go in the Assist thread (text, the view as text, or the proposal card) */
export async function runSlashMod(app, item) {
  const rec = recOf(app, item.key);
  if (!rec) return null;
  if (app.agentPush) app.agentPush({ role: 'user', text: '/' + item.name });
  const r = await runMod(app, rec, item.command, { point: 'slashCommand', args: { command: item.name } });
  const text = r.kind === 'text' ? r.text : r.kind === 'view' ? viewText(r.view) : r.kind === 'error' ? tr('ws.mods.stopped') + ' ' + r.error : r.kind === 'empty' ? tr('ws.mods.empty') : null;
  if (text && app.agentPush) app.agentPush({ role: 'agent', text: item.mod + ': ' + text, mode: 'mod:' + item.key });
  return r;
}
const presetText = (b) => (PRESETS.find(p => p.id === b.preset) || { text: '' }).text;

/** the / list of a composer. ctl.current = { key(e) -> handled, run(text) -> handled }: the composer asks it before its own Enter. onBuiltin(text) sends the
 *  preset's text through the composer's normal send (the agent path); a mod command runs in its worker (onRan(result)). */
export function ModSlash({ app, text, ctl, onBuiltin, onRan }) {
  const pts = useModPoints(app);
  const items = slashList(text, pts.slash), [act, setAct] = React.useState(0);
  const sig = items.map(i => i.name).join();
  React.useEffect(() => setAct(0), [sig]);
  const pick = (it) => { if (it.source === 'builtin') onBuiltin(presetText(it)); else runSlashMod(app, it).then(r => onRan && onRan(r)); };
  React.useEffect(() => {
    if (!ctl) return undefined;
    ctl.current = {
      key(e) {
        if (!items.length) return false;
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAct(i => (i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length); return true; }
        if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') { e.preventDefault(); pick(items[Math.min(act, items.length - 1)]); return true; }
        return false;
      },
      run(t) {
        const s = parseSlash(t); if (!s) return false;
        const b = BUILTINS.find(x => x.name === s.name), m = pts.slash.find(x => x.name === s.name);
        if (b) { onBuiltin(presetText(b)); return true; }
        if (m) { runSlashMod(app, m).then(r => onRan && onRan(r)); return true; }
        return false;
      },
    };
    return () => { ctl.current = null; };
  });
  if (!items.length) return null;
  const row = (it, i) => (
    <button key={it.source + ':' + it.name} type="button" role="option" aria-selected={i === act} className="smod-slr" data-testid={'smod-slash-' + it.name}
      onMouseDown={e => e.preventDefault()} onClick={() => pick(it)}>
      <code>/{it.name}</code><span>{it.source === 'builtin' ? tr(it.label) : it.description}</span>{it.source === 'mod' ? <span className="smod-tag">{tr('ws.mods.tag')}</span> : null}
    </button>);
  const b = items.filter(i => i.source === 'builtin'), m = items.filter(i => i.source === 'mod');
  return (
    <div className="smod-slash" role="listbox" aria-label={tr('ws.mods.slash_label')} data-testid="smod-slash">
      {b.length ? <span className="smod-gh">{tr('ws.mods.builtin')}</span> : null}{b.map((it, i) => row(it, i))}
      {m.length ? <span className="smod-gh">{tr('ws.mods.from_mods')}</span> : null}{m.map((it, i) => row(it, b.length + i))}
    </div>
  );
}

/** HomeTab menu bar: the From mods group of one tab (the Skedy tab always has it, with Mods) */
export function ModMenuGroup({ app, tab }) {
  const pts = useModPoints(app), items = menuItemsOf(pts.menu, tab);
  if (!items.length && tab !== 'skedy') return null;
  const go = (it) => {
    const [kind, id] = it.opens.split(':');
    if (kind === 'homePanel') { app.wsOpen(panelId(it.key, id)); return; }
    const s = pts.slash.find(x => x.key === it.key && x.name === id);
    if (s) runSlashMod(app, s);
  };
  return (
    <div className="home-grp" data-testid={'home-grp-mods-' + tab}>
      <div className="home-items">
        {items.map(it => <button key={it.key + ':' + it.label} type="button" className="home-mi" data-testid={'home-mi-mod-' + it.key + '-' + it.opens.replace(':', '-')} onClick={() => go(it)}><span>{it.label}</span></button>)}
        <button type="button" className="home-mi" data-testid="home-mi-mods" onClick={() => app.wsOpen('F184')}><span>{tr('ws.mods.mods')}</span></button>
      </div>
      <span className="home-gl">{tr('ws.mods.from_mods')}</span>
    </div>
  );
}
