// @ts-nocheck
// MOD-009 Make a mod (canvas board HM18 "Make a mod (P1)"): the draft Skedy made from one sentence, shown at the top of the Mods screen (F184).
// The plan comes from the window props, so it is coerced again here (plugins/makeMod.js coercePlan). Flow, permissions, the checks and a
// preview read from the open schedule through the host's read methods; the draft's own code never runs here. Install for me packs it as a
// .solx and hands it to the Store consent (F171), the normal install path; Discard clears the draft.
import React from 'react';
import { tr, getLocale } from '../../i18n/index.js';
import { coercePlan, draftOf, checkDraft, previewOf, filesOf } from '../../plugins/makeMod.ts';
import { writeSolx } from '../../plugins/solx.ts';
import { createHost } from '../../plugins/host.ts';
import { scopeText } from '../../plugins/schema.ts';
import ModView from './ModView.tsx';
import './mods.css';

/** what the installed mod would read: activities.list and cpm.current of the open schedule (null with no open schedule or no CPM) */
function readData(app, manifest) {
  if (!app || !(app.projActive && app.projActive())) return null;
  try {
    const m = createHost(app, { key: manifest.key, manifest, files: {} }, {}).methods;
    return { acts: m['activities.list']({}), cpm: m['cpm.current']() };
  } catch { return null; }
}

export default function ModDraft({ api, plan }: Record<string, any>) {
  const [code, setCode] = React.useState(false);
  const c = React.useMemo(() => coercePlan(plan), [plan]);
  const draft = React.useMemo(() => (c.ok ? draftOf(c.plan) : null), [c]);
  const chk = React.useMemo(() => (draft ? checkDraft(draft) : c), [draft, c]);
  if (!draft) return <div className="smod-draft bad" role="alert" data-testid="f184-draft-bad"><p>{tr('ws.mods.mk_invalid')} {(c.errors || []).join('; ')}</p></div>;
  const pv = previewOf(draft, readData(api.app, draft.manifest)), lang = getLocale() === 'id' ? 'id' : 'en';
  const install = () => api.open('F171', { solx: writeSolx(draft.manifest, filesOf(draft)), nonce: Date.now() });
  return (
    <section className="smod-draft" aria-label={tr('ws.mods.mk_title')} data-testid="f184-draft">
      <span className="smod-dl">{tr('ws.mods.mk_label')}</span>
      <b className="smod-dt" data-testid="f184-draft-name">{draft.manifest.name}</b>
      <div className="smod-flow" aria-label={tr('ws.mods.mk_flow')} data-testid="f184-draft-flow">{draft.flow.map((f, i) => <span key={i} className={i === draft.flow.length - 1 ? 'a' : undefined}>{tr(f.key, f.vals)}</span>)}</div>
      <p className="smod-muted" data-testid="f184-draft-needs">{tr('ws.mods.mk_needs', { tier: tr('ws.mods.tier_' + draft.tier), points: draft.points.join(', ') })}</p>
      <ul className="smod-dperm">{scopeText(draft.manifest.scopes, lang).map(s => <li key={s.scope}><b>{s.tier}</b> {s.text}</li>)}</ul>
      <div className="smod-band smod-pv" data-testid="f184-draft-preview">
        <span className="smod-tag">{tr('ws.mods.mk_preview')}</span>
        <div className="smod-band-b"><p className="smod-muted">{tr(pv.note.key, pv.note.vals)}</p>{pv.view ? <ModView view={pv.view} /> : null}</div>
      </div>
      {chk.ok ? null : <p className="smod-err" role="alert" data-testid="f184-draft-errors">{tr('ws.mods.mk_invalid')} {chk.errors.join('; ')}</p>}
      <div className="smod-acts">
        <button type="button" className="smod-btn pri" disabled={!chk.ok} data-testid="f184-draft-install" onClick={install}>{tr('ws.mods.mk_install')}</button>
        <button type="button" className="smod-btn" aria-expanded={code} data-testid="f184-draft-code" onClick={() => setCode(x => !x)}>{tr(code ? 'ws.mods.mk_hide_code' : 'ws.mods.mk_code')}</button>
        <span className="smod-sp" />
        <button type="button" className="smod-btn" data-testid="f184-draft-discard" onClick={() => api.open('F184', { make: null })}>{tr('ws.mods.mk_discard')}</button>
      </div>
      {code ? <pre className="smod-code" data-testid="f184-draft-source">{JSON.stringify(draft.manifest, null, 2) + '\n\n' + draft.code['mod.js']}</pre> : null}
      <p className="smod-muted">{tr('ws.mods.mk_local')}</p>
    </section>
  );
}
