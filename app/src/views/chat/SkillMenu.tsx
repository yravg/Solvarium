// @ts-nocheck
import React from 'react'; // CH02 Skill chip (CHS-007, 030; Decision 6) with the F206 skills list (port of Clausarium F306): the Auto / Manual mode switch, No skill, the five named presets, All skills… (presets and own skills, last used dates, which ones Auto may pick, sort), Groups… (starter templates, own groups on / off / Only this), New skill… (similar skills shown while typing, "Update this one instead" / "Make it anyway") and Skills health (screen F206). The choice is a skill id, never text in the box. Opens above the chip like the model picker; Up / Down move, Enter or Space picks, Esc steps back or closes and gives the focus back to the chip. Data: skillStore.js (GET / PUT /api/skills when signed in, this device otherwise); rules: workspace/logic/skillGroups.js.
import { tr, addStrings } from '../../i18n/index.js';
import strings from '../../i18n/ws/skills.json' with { type: 'json' };
import { G } from '../../workspace/shell/glyphs.jsx';
import { SKILL_SHORT, skillById } from '../../chat/homeChat.js';
import { openFeature } from '../../workspace/open.js';
import * as S from '../../workspace/logic/skillGroups.js';
import * as store from './skillStore.ts';
import { bestEffort } from '../../util/safe.ts';
import { useAbove } from './ModelPicker.tsx';
import './skills.css';
addStrings(strings);

const Star = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3l2.2 5.3L20 9l-4.2 3.8L17 18.5 12 15.6 7 18.5l1.2-5.7L4 9l5.8-.7L12 3z" /></svg>;
const presetLabel = (id) => tr('ws.ag.p_' + String(id).replace(/-/g, '_'));
const ownById = (id) => store.getSkills().own.find(s => s.id === id) || null;
export const skillLabel = (id) => { const o = ownById(id); return o ? o.name : presetLabel(id); };
const day = (iso) => (iso ? String(iso).slice(0, 10) : '');

const saveFailed = bestEffort('skills: a failed save shows in the menu (store error, sk-save-err)'); // the user sees it: skillStore sets error, the menu shows it
export function useSkillStore() { // the store as React state; loads once
  const [s, setS] = React.useState(store.getSkills());
  React.useEffect(() => { const off = store.subscribe(setS); store.loadSkills(); return off; }, []);
  return s;
}

function NewSkill({ all, edit, onDone }) {
  const [f, setF] = React.useState(edit ? { name: edit.name, description: edit.description, body: edit.body || '' } : { name: '', description: '', body: '' });
  const [err, setErr] = React.useState(null), [busy, setBusy] = React.useState(false), [forced, setForced] = React.useState(false);
  const alike = f.name.trim() || f.description.trim() ? S.alikeSkills({ id: edit ? edit.id : '', name: f.name, description: f.description }, all) : [];
  const blocked = !edit && alike.length > 0 && !forced;
  const save = async () => {
    setBusy(true); setErr(null);
    try { const row = edit ? await store.updateSkill(edit.id, f) : await store.createSkill(f); onDone(row); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const field = (k, label, area) => (
    <label className="sk-f">{label}
      {area ? <textarea rows={4} value={f[k]} maxLength={S.LIMITS.body} onChange={e => setF({ ...f, [k]: e.target.value })} data-testid={'sk-new-' + k} />
        : <input value={f[k]} maxLength={k === 'name' ? S.LIMITS.name : S.LIMITS.description} onChange={e => { setF({ ...f, [k]: e.target.value }); setForced(false); }} data-testid={'sk-new-' + k} />}
    </label>
  );
  return (
    <div className="sk-pane" data-testid="sk-new">
      {field('name', tr('ws.sk.f_name'))}
      {field('description', tr('ws.sk.f_desc'))}
      {field('body', tr('ws.sk.f_body'), true)}
      {!edit && alike.length ? (
        <div className="sk-alike" data-testid="sk-alike" role="status">
          <div className="hc-cap">{tr('ws.sk.alike_head')}</div>
          {alike.map(a => (
            <div key={a.id} className="sk-alike-row" data-testid={'sk-alike-' + a.id}>
              <span className="sk-grow">{a.name} <span className="hc-dim">· {tr('ws.sk.alike_pct', { pct: Math.round(a.score * 100) })}</span></span>
              {a.own ? <button type="button" className="btn sm" data-testid={'sk-update-' + a.id} onClick={() => onDone(null, a.id)}>{tr('ws.sk.update_this')}</button> : null}
            </div>
          ))}
          {forced ? null : <button type="button" className="btn sm" data-testid="sk-make-anyway" onClick={() => setForced(true)}>{tr('ws.sk.make_anyway')}</button>}
        </div>
      ) : null}
      {err ? <div className="sk-err" role="alert" data-testid="sk-new-err">{err}</div> : null}
      {store.getSkills().remote ? null : <div className="hc-dim sk-note" data-testid="sk-local-note">{tr('ws.sk.local')}</div>}
      <div className="sk-row"><button type="button" className="btn primary sm" disabled={busy || blocked || !f.name.trim() || !f.description.trim()} data-testid="sk-new-save" onClick={save}>{edit ? tr('ws.sk.save') : tr('ws.sk.create')}</button></div>
    </div>
  );
}

function Groups({ st, all }) {
  const prefs = st.prefs, off = prefs.off, allIds = all.map(s => s.id);
  const [name, setName] = React.useState(''), [note, setNote] = React.useState(null);
  const put = (patch) => store.savePrefs({ ...prefs, ...patch }).catch(e => setNote(tr('ws.sk.error', { msg: e.message })));
  const row = (g, key, mine) => {
    const state = S.groupState(g, off);
    return (
      <div key={key} className="sk-g" data-testid={'sk-group-' + key}>
        <button type="button" className={'sk-tri ' + state} role="switch" aria-checked={state === 'on' ? 'true' : state === 'off' ? 'false' : 'mixed'} data-testid={'sk-group-sw-' + key}
          onClick={() => put({ off: S.toggleGroup(off, g, state !== 'on') })} aria-label={g.name}><span /></button>
        <span className="sk-grow"><span className="hc-nm">{g.name}</span><span className="hc-sub">{tr('ws.sk.g_' + state)} · {tr('ws.sk.g_count', { n: g.ids.length })}</span></span>
        <button type="button" className="btn sm" title={tr('ws.sk.only_tip')} data-testid={'sk-only-' + key} onClick={() => put({ off: S.onlyGroup(allIds, g) })}>{tr('ws.sk.only')}</button>
        {mine ? <button type="button" className="btn sm" aria-label={tr('ws.sk.remove') + ' ' + g.name} data-testid={'sk-group-rm-' + key} onClick={() => put({ groups: S.removeGroup(prefs.groups, g.name) })}><G n="x" s={12} /></button> : null}
      </div>
    );
  };
  const saveOn = () => {
    const next = S.addGroup(prefs.groups, name, allIds.filter(id => !off.includes(id)));
    if (next === prefs.groups) { setNote(tr('ws.sk.name_taken')); return; }
    setName(''); setNote(null); put({ groups: next });
  };
  return (
    <div className="sk-pane" data-testid="sk-groups">
      <div className="hc-cap">{tr('ws.sk.starters')}</div>
      {S.STARTER_GROUPS.map(t => {
        const has = prefs.groups.some(g => g.template === t.key);
        return (
          <div key={t.key} className="sk-g" data-testid={'sk-tpl-' + t.key}>
            <span className="sk-grow"><span className="hc-nm">{tr('ws.sk.tpl_' + t.key)}</span><span className="hc-sub">{t.ids.map(presetLabel).join(', ')}</span></span>
            <button type="button" className="btn sm" disabled={has} data-testid={'sk-tpl-add-' + t.key} onClick={() => put({ groups: S.addTemplate(prefs.groups, t.key, tr('ws.sk.tpl_' + t.key)) })}>{has ? tr('ws.sk.added') : tr('ws.sk.add')}</button>
          </div>
        );
      })}
      <div className="hc-cap">{tr('ws.sk.mine')}</div>
      {prefs.groups.length ? prefs.groups.map((g, i) => row(g, 'g' + i, true)) : <div className="hc-dim sk-note">{tr('ws.sk.no_groups')}</div>}
      <div className="sk-row">
        <input value={name} maxLength={S.LIMITS.groupName} placeholder={tr('ws.sk.group_name')} aria-label={tr('ws.sk.group_name')} onChange={e => setName(e.target.value)} data-testid="sk-group-name" />
        <button type="button" className="btn sm" disabled={!name.trim()} title={tr('ws.sk.save_on')} data-testid="sk-group-save" onClick={saveOn}>{tr('ws.sk.save')}</button>
      </div>
      {note ? <div className="sk-err" role="status" data-testid="sk-groups-note">{note}</div> : null}
    </div>
  );
}

export default function SkillMenu({ skill, onSkill }: Record<string, any>) {
  const st = useSkillStore();
  const [open, setOpen] = React.useState(false), [view, setView] = React.useState('main'), [sort, setSort] = React.useState('list'), [edit, setEdit] = React.useState(null);
  const wrap = React.useRef(null), chip = React.useRef(null), menu = React.useRef(null);
  const all = store.allOf(st);
  const seen = React.useRef(false);
  React.useEffect(() => { if (st.ready && !seen.current) { seen.current = true; if (st.prefs.mode === 'manual' && skill === 'auto') onSkill(null); } }, [st.ready]); // eslint-disable-line react-hooks/exhaustive-deps
  const above = useAbove(open, chip, view === 'main' ? 300 : 340);
  const close = (focus = true) => { setOpen(false); setView('main'); setEdit(null); if (focus && chip.current) chip.current.focus(); };
  React.useEffect(() => {
    if (!open || !menu.current) return;
    const items = [...menu.current.querySelectorAll('[role^=menuitem]')];
    (items.find(x => x.getAttribute('aria-checked') === 'true') || items[0] || menu.current).focus();
  }, [open, view]);
  React.useEffect(() => {
    if (!open) return undefined;
    const out = (e) => { if (wrap.current && !wrap.current.contains(e.target)) close(false); };
    document.addEventListener('mousedown', out); return () => document.removeEventListener('mousedown', out);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (id) => { onSkill(id); if (id !== 'auto' && st.prefs.mode !== 'manual') store.savePrefs({ ...st.prefs, mode: 'manual' }).catch(saveFailed); close(); };
  const setMode = (m) => { store.savePrefs({ ...st.prefs, mode: m }).catch(saveFailed); onSkill(m === 'auto' ? 'auto' : null); };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); if (view !== 'main') { setView('main'); setEdit(null); } else close(); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    if (e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
    e.preventDefault();
    const items = [...menu.current.querySelectorAll('[role^=menuitem]')], i = items.indexOf(document.activeElement);
    const n = items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]; if (n) n.focus();
  };
  const item = (id, name, sub, extra = {}) => (
    <div key={id || 'none'} className={'hc-r' + (extra.checked ? ' sel' : '')} role={extra.role || 'menuitemradio'} aria-checked={extra.role ? undefined : !!extra.checked} tabIndex={-1}
      data-testid={'hc-sk-' + (id || 'none')} onClick={extra.onClick || (() => pick(id))} onKeyDown={e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); (extra.onClick || (() => pick(id)))(); } }}>
      {extra.role ? null : <span className={'hc-rad' + (extra.checked ? ' on' : '')} aria-hidden="true" />}
      <div className="hc-bd"><span className="hc-nm" style={extra.link ? { color: 'var(--accent-ink)' } : undefined}>{name}</span>{sub ? <span className="hc-sub">{sub}</span> : null}</div>
      {extra.tail || null}
      {extra.link ? <G n="chevr" s={14} /> : null}
    </div>
  );
  const isAuto = skill === 'auto';
  const on = skillById(skill) || ownById(skill) ? skill : null;
  const toggleAuto = (id) => store.savePrefs({ ...st.prefs, off: st.prefs.off.includes(id) ? st.prefs.off.filter(x => x !== id) : [...st.prefs.off, id] }).catch(saveFailed);
  const go = (v) => () => setView(v);
  const head = (title) => (
    <div className="hc-pkh"><button type="button" className="hc-back" aria-label={tr('ws.chat.sk_back')} data-testid="hc-sk-back" onClick={() => { setView(edit ? 'all' : 'main'); setEdit(null); }}><G n="chevl" s={14} /></button><span className="hc-cap">{title}</span></div>
  );
  const allRows = S.sortSkills(all, st.prefs.used, sort).map(s => {
    const at = S.usedAt(st.prefs.used, s.id), inAuto = !st.prefs.off.includes(s.id);
    const sub = <>{s.own ? <span className="sk-tag">{tr('ws.sk.own')}</span> : null}{at ? tr('ws.sk.used_on', { date: day(at) }) : tr('ws.sk.never')}</>;
    const tail = (
      <span className="sk-tail" onClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}>
        {s.own ? <button type="button" className="btn sm" data-testid={'sk-edit-' + s.id} onClick={() => { setEdit(s); setView('new'); }}>{tr('ws.sk.edit')}</button> : null}
        <button type="button" className={'sk-tri ' + (inAuto ? 'on' : 'off')} role="switch" aria-checked={inAuto} aria-label={tr('ws.sk.in_auto_tip', { name: s.name })} title={tr('ws.sk.in_auto')} data-testid={'sk-auto-' + s.id} onClick={() => toggleAuto(s.id)}><span /></button>
      </span>
    );
    return item(s.id, s.own ? s.name : presetLabel(s.id), sub, { checked: on === s.id, tail });
  });
  const title = view === 'all' ? tr('ws.chat.sk_all_title', { n: all.length }) : view === 'groups' ? tr('ws.sk.groups_title') : view === 'new' ? tr(edit ? 'ws.sk.edit_title' : 'ws.sk.new_title') : tr('ws.chat.sk_title');
  return (
    <span className="hc-anchor" ref={wrap}>
      <button type="button" ref={chip} className={'home-cmp-ch' + (on || isAuto ? ' on' : '')} aria-haspopup="menu" aria-expanded={open} data-testid="home-cmp-skill" onClick={() => (open ? close() : setOpen(true))}>
        <Star /><span className="home-cmp-nm">{on ? skillLabel(on) : isAuto ? tr('ws.chat.sk_chip_auto') : tr('ws.chat.sk_chip')}</span><G n="chevd" s={14} cls="home-cmp-cv" />
      </button>
      {open ? (
        <div ref={menu} className={'hc-menu2 sk-menu' + (view !== 'main' ? ' all' : '')} style={above ? { ...above, maxHeight: Math.min(above.maxHeight, view === 'main' ? 480 : 420) } : undefined} role="menu" tabIndex={-1} aria-label={title} data-testid="hc-skills" onKeyDown={onKey}>
          {st.error ? <div className="sk-err" role="alert" data-testid="sk-save-err">{tr('ws.sk.error', { msg: st.error })}</div> : null}
          {view === 'all' ? <>
            {head(title)}
            <div className="sk-row sk-sort" role="group" aria-label={tr('ws.sk.sort')}>
              {['list', 'recent', 'name'].map(k => <button key={k} type="button" className={'sk-seg' + (sort === k ? ' on' : '')} aria-pressed={sort === k} data-testid={'sk-sort-' + k} onClick={() => setSort(k)}>{tr('ws.sk.sort_' + k)}</button>)}
            </div>
            {allRows}
            {st.own.length ? <div className="sk-row"><button type="button" className="btn sm" data-testid="sk-export" onClick={() => exportOwn(st.own)}>{tr('ws.sk.export')}</button></div> : null}
          </> : view === 'groups' ? <>{head(title)}<Groups st={st} all={all} /></>
            : view === 'new' ? <>{head(title)}<NewSkill all={all} edit={edit} onDone={(row, updateId) => {
              if (updateId) { setEdit(all.find(s => s.id === updateId)); return; }
              setEdit(null); setView('all');
            }} /></>
              : <>
                <div className="hc-pkh"><span className="hc-cap">{tr('ws.chat.sk_title')}</span>
                  <span className="sk-mode" role="group" aria-label={tr('ws.sk.mode')} title={tr('ws.sk.mode_tip')}>
                    {['auto', 'manual'].map(m => <button key={m} type="button" className={'sk-seg' + ((m === 'auto') === isAuto ? ' on' : '')} aria-pressed={(m === 'auto') === isAuto} data-testid={'sk-mode-' + m} onClick={() => setMode(m)}>{tr('ws.sk.mode_' + m)}</button>)}
                  </span>
                </div>
                {item('auto', <>{tr('ws.chat.sk_auto')}<span className="hc-dim"> {tr('ws.chat.sk_default')}</span></>, tr('ws.chat.sk_auto_sub'), { checked: isAuto })}
                {item(null, tr('ws.chat.sk_none'), tr('ws.chat.sk_none_sub'), { checked: !on && !isAuto })}
                {SKILL_SHORT.map(id => item(id, presetLabel(id), tr('ws.chat.sk_h_' + id), { checked: on === id }))}
                {item('all', tr('ws.chat.sk_all'), tr('ws.chat.sk_all_sub'), { role: 'menuitem', link: true, onClick: go('all') })}
                {item('groups', tr('ws.sk.groups_link'), tr('ws.sk.groups_sub'), { role: 'menuitem', link: true, onClick: go('groups') })}
                {item('new', tr('ws.sk.new_link'), tr('ws.sk.new_sub'), { role: 'menuitem', link: true, onClick: go('new') })}
                {item('health', tr('ws.sk.health_link'), tr('ws.sk.health_sub'), { role: 'menuitem', link: true, onClick: () => { close(false); openFeature('F206'); } })}
              </>}
        </div>) : null}
    </span>
  );
}

export function exportOwn(own) { // own skills as one .md file, saved on this computer only
  const blob = new Blob([S.exportMarkdown(own, new Date().toISOString().slice(0, 10))], { type: 'text/markdown' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'solvarium-skills.md';
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
