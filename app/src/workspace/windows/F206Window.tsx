import React from 'react'; // F206 Skills Playbooks Manager (29 built-in + custom .md playbooks, AHR26-AHR28) + legacy skill health & Auto/Manual prefs.
import { addStrings, tr } from '../../i18n/index.js';
import strings from '../../i18n/ws/skills.json' with { type: 'json' };
import f217Strings from '../../i18n/ws/f217.json' with { type: 'json' };
import { Table, Th, EmptyState, Section, StatusPill } from '../../design/ui/index.jsx';
import * as S from '../logic/skillGroups.ts';
import * as store from '../../views/chat/skillStore.ts';
import { useSkillStore, exportOwn } from '../../views/chat/SkillMenu.tsx';
import { copyTextWithFallback, fetchJsonSafe, PLAYBOOKS_DIR } from './f215Model.ts';
import { FALLBACK_PLAYBOOKS } from './f217Model.ts';
import type { WinApi, WinWindowProps } from './winApi.ts';
addStrings(strings);
addStrings(f217Strings);

const day = (iso: any) => (iso ? String(iso).slice(0, 10) : '');
const preset = (t: any, id?: any) => t('ws.ag.p_' + id.replace(/-/g, '_'));

export default function F206Window({ api: wapi }: WinWindowProps) {
  const t = wapi.t;
  const st = useSkillStore();
  const [err, setErr] = React.useState<any>(null);
  const [playbooks, setPlaybooks] = React.useState(FALLBACK_PLAYBOOKS);
  const [playbooksDir, setPlaybooksDir] = React.useState(PLAYBOOKS_DIR);
  const [counts, setCounts] = React.useState({ builtinCount: 29, checkCount: 19, workflowCount: 10 });
  const [search, setSearch] = React.useState('');
  const [kindFilter, setKindFilter] = React.useState('All');
  const [sourceFilter, setSourceFilter] = React.useState('All');
  const [selectedId, setSelectedId] = React.useState('');
  const [editor, setEditor] = React.useState<any>(null);
  const [notice, setNotice] = React.useState('');

  const loadPlaybooks = React.useCallback(async () => {
    try {
      const d = await fetchJsonSafe('/api/skills/playbooks');
      if (d && Array.isArray(d.playbooks)) {
        setPlaybooks(d.playbooks);
        if (d.playbooksDir) setPlaybooksDir((d as any).playbooksDir);
        setCounts({
          builtinCount: Number(d.builtinCount) || d.playbooks.filter((p: any) => p.source === 'Built-in' || p.source === 'Customized').length,
          checkCount: Number(d.checkCount) || d.playbooks.filter((p: any) => p.kind === 'Check').length,
          workflowCount: Number(d.workflowCount) || d.playbooks.filter((p: any) => p.kind === 'Workflow').length,
        });
        setSelectedId((prev: any) => prev || ((d as any).playbooks[0] && (d as any).playbooks[0].id) || '');
      }
    } catch {
      setSelectedId((prev: any) => prev || (FALLBACK_PLAYBOOKS[0] && FALLBACK_PLAYBOOKS[0].id) || '');
    }
  }, []);

  React.useEffect(() => { loadPlaybooks(); }, [loadPlaybooks]);

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return playbooks.filter((p: any) => {
      if (kindFilter !== 'All' && p.kind !== kindFilter) return false;
      if (sourceFilter !== 'All' && p.source !== sourceFilter) return false;
      if (!q) return true;
      return String(p.name || '').toLowerCase().includes(q)
        || String(p.id || '').toLowerCase().includes(q)
        || String(p.description || '').toLowerCase().includes(q);
    });
  }, [playbooks, search, kindFilter, sourceFilter]);

  const selected = filtered.find((p: any) => p.id === selectedId) || filtered[0] || null;

  const toast = (msg: any) => {
    setNotice(msg);
    if (wapi && typeof wapi.toast === 'function') wapi.toast(msg);
  };

  const runInChat = (pb: any) => {
    if (!pb) return;
    const app = wapi && wapi.app;
    if (app && typeof app.setState === 'function') {
      app.setState((s: any) => ({ agent: { ...(s.agent || {}), drawerOpen: true } }));
    } else if (wapi && typeof wapi.open === 'function') {
      wapi.open('F217', { prompt: '/' + pb.id + ' ' + (pb.request || pb.name) });
    }
    window.setTimeout(() => {
      window.dispatchEvent(new CustomEvent('solv:chat-command', { detail: { type: 'run-playbook', playbook: pb } }));
    }, 60);
    toast('Loaded /' + pb.id + ' in Chat');
  };

  const copyRequest = async (pb: any) => {
    if (!pb) return;
    await copyTextWithFallback(pb.request || pb.body || pb.name);
    toast('Copied request for ' + pb.name);
  };

  const openFolder = async () => {
    await copyTextWithFallback(playbooksDir);
    toast('Playbooks folder copied: ' + playbooksDir);
  };

  const saveEditor = async (e: any) => {
    e.preventDefault();
    if (!editor) return;
    setErr(null);
    const payload = {
      name: editor.name,
      description: editor.description,
      body: editor.request,
      kind: editor.kind,
      useWhen: editor.useWhen,
      saveToFolder: !!editor.saveToFolder,
    };
    try {
      if (editor.mode === 'edit' && editor.id) {
        await fetchJsonSafe('/api/skills/playbooks/' + encodeURIComponent(editor.id), { method: 'PUT', body: JSON.stringify(payload) });
        toast('Updated ' + editor.name);
      } else {
        const created = await fetchJsonSafe('/api/skills/playbooks', { method: 'POST', body: JSON.stringify(payload) });
        if (created && created.id) setSelectedId((created as any).id);
        toast('Created ' + editor.name);
      }
      setEditor(null);
      await loadPlaybooks();
    } catch (ex) {
      setErr((ex as any).message || 'Could not save playbook.');
    }
  };

  const deletePlaybook = async (pb: any) => {
    if (!pb) return;
    setErr(null);
    try {
      await fetchJsonSafe('/api/skills/playbooks/' + encodeURIComponent(pb.id), { method: 'DELETE' });
      toast(pb.source === 'Customized' ? ('Reset ' + pb.name + ' to built-in') : ('Deleted ' + pb.name));
      await loadPlaybooks();
    } catch (ex) {
      setErr((ex as any).message || 'Built-in playbooks cannot be deleted.');
    }
  };

  const all = store.allOf(st);
  const nameOf = (id: any) => { const s = all.find((x: any) => x.id === id); return !s ? id : s.own ? s.name : preset(t, id); };
  const h = S.healthReport(all, st.prefs, Date.now());
  const put = (patch: any) => store.savePrefs({ ...st.prefs, ...patch }).then(() => setErr(null)).catch((e: any) => setErr(t('ws.sk.error', { msg: e.message })));
  const switchOff = (id: any) => put({ off: st.prefs.off.includes(id) ? st.prefs.off : [...st.prefs.off, id] });
  const toggle = (id: any) => put({ off: st.prefs.off.includes(id) ? st.prefs.off.filter((x: any) => x !== id) : [...st.prefs.off, id] });
  const fixGroup = (name: any) => {
    const known = new Set(all.map((s: any) => s.id));
    put({ groups: st.prefs.groups.map((g: any) => (g.name === name ? { ...g, ids: g.ids.filter((id: any) => known.has(id)) } : g)).filter((g: any) => g.ids.length) });
  };
  const del = (id: any) => store.removeSkill(id).then(() => setErr(null)).catch((e: any) => setErr(t('ws.sk.error', { msg: e.message })));
  const btn = (label: any, onClick?: any, testid?: any, disabled: any = false) => <button type="button" className="btn sm" disabled={disabled} onClick={onClick} data-testid={testid}>{label}</button>;
  const block = (title: any, rows?: any, testid?: any) => (rows.length ? (
    <Section title={title} meta={String(rows.length)} testid={testid}>
      <ul className="f206-list">{rows}</ul>
    </Section>
  ) : null);

  return (
    <div className="f206" style={{ display: 'grid', gap: 12, padding: 12, minWidth: 0 }} data-testid="f206" data-screen="S03" data-feature="AHR26">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div style={{ color: 'var(--muted)' }}>{t('ws.sk.lead')}</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <StatusPill tone="ok" testid="f206-playbook-counts">{tr('ws.ai.pb_counts', { b: counts.builtinCount, c: counts.checkCount, w: counts.workflowCount })}</StatusPill>
          <StatusPill tone={h.issues ? 'warn' : 'ok'} testid="f206-issues">{h.issues ? t('ws.sk.issues', { n: h.issues }) : t('ws.sk.no_issues')}</StatusPill>
        </div>
      </div>

      {notice ? <div role="status" style={{ color: 'var(--ok-ink, var(--ink))' }} data-testid="f206-notice">{notice}</div> : null}
      {err ? <div role="alert" style={{ color: 'var(--bad-ink)' }} data-testid="f206-err">{err}</div> : null}

      <Section title={tr('ws.ai.pb_sec', { n: filtered.length })} meta={playbooksDir} testid="f206-playbooks-sec">
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
          <input
            type="search"
            className="inp"
            aria-label={tr('ws.ai.pb_search')}
            placeholder={tr('ws.ai.pb_search')}
            value={search}
            onChange={(e: any) => setSearch(e.target.value)}
            data-testid="f206-search"
            style={{ flex: '1 1 180px' }}
          />
          <select className="inp" aria-label={tr('ws.ai.pb_kind_aria')} value={kindFilter} onChange={(e: any) => setKindFilter(e.target.value)} data-testid="f206-filter-kind">
            <option value="All">{tr('ws.ai.pb_all_kinds')}</option>
            <option value="Check">{tr('ws.ai.pb_check')}</option>
            <option value="Workflow">{tr('ws.ai.pb_workflow')}</option>
          </select>
          <select className="inp" aria-label={tr('ws.ai.pb_src_aria')} value={sourceFilter} onChange={(e: any) => setSourceFilter(e.target.value)} data-testid="f206-filter-source">
            <option value="All">{tr('ws.ai.pb_all_sources')}</option>
            <option value="Built-in">{tr('ws.ai.pb_builtin')}</option>
            <option value="Customized">{tr('ws.ai.pb_customized')}</option>
            <option value="User">{tr('ws.ai.pb_user')}</option>
          </select>
        </div>

        <div style={{ maxHeight: 260, overflow: 'auto', border: '1px solid var(--line)', borderRadius: 6 }}>
          <Table label={tr('ws.ai.pb_tbl_aria')} dense testid="f206-skills-table">
            <thead>
              <tr>
                <Th>{tr('ws.ai.pb_col_skill')}</Th>
                <Th>{tr('ws.ai.pb_col_cmd')}</Th>
                <Th>{tr('ws.ai.pb_col_kind')}</Th>
                <Th>{tr('ws.ai.pb_col_src')}</Th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((pb: any) => (
                <tr
                  key={pb.id}
                  tabIndex={0}
                  aria-selected={selected && selected.id === pb.id ? 'true' : 'false'}
                  data-testid={'f206-pb-' + pb.id}
                  onClick={() => setSelectedId(pb.id)}
                  onKeyDown={(e: any) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelectedId(pb.id); } }}
                  style={{ cursor: 'pointer', background: selected && selected.id === pb.id ? 'var(--accent-soft, var(--panel))' : undefined }}
                >
                  <td style={{ whiteSpace: 'normal', overflowWrap: 'anywhere' }}><b>{pb.name}</b><div style={{ color: 'var(--muted)' }}>{pb.description}</div></td>
                  <td style={{ whiteSpace: 'normal', overflowWrap: 'anywhere' }}><code>{pb.command || ('/' + pb.id)}</code></td>
                  <td>{pb.kind}</td>
                  <td>{pb.source}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>

        {selected ? (
          <div style={{ marginTop: 10, padding: 10, border: '1px solid var(--line)', borderRadius: 6, background: 'var(--panel)', display: 'grid', gap: 6 }} data-testid="f206-detail-pane" data-feature="AHR27">
            <div><b>{selected.name}</b> <code>{selected.command || ('/' + selected.id)}</code></div>
            {(selected as any).useWhen ? <div><b>{tr('ws.ai.pb_use_when')}</b> {(selected as any).useWhen}</div> : null}
            <div><b>{tr('ws.ai.pb_request')}</b> {selected.request || (selected as any).body}</div>
          </div>
        ) : null}

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }} data-testid="f206-skill-actions" data-feature="AHR27">
          <button type="button" className="btn sm pri" disabled={!selected} data-testid="f206-btn-run" onClick={() => runInChat(selected)}>{tr('ws.ai.pb_run_chat')}</button>
          {btn(tr('ws.ai.pb_new'), () => setEditor({ mode: 'new', id: '', name: '', description: '', kind: ['Check'][0], useWhen: '', request: '', saveToFolder: true }), 'f206-btn-new')}
          {btn(tr('ws.ai.pb_edit'), () => selected && setEditor({ mode: 'edit', id: selected.id, name: selected.name, description: selected.description, kind: selected.kind, useWhen: (selected as any).useWhen || '', request: selected.request || (selected as any).body || '', saveToFolder: false }), 'f206-btn-edit', !selected)}
          {btn(tr('ws.ai.pb_duplicate'), () => selected && setEditor({ mode: 'new', id: '', name: selected.name + ' Copy', description: selected.description, kind: selected.kind, useWhen: (selected as any).useWhen || '', request: selected.request || (selected as any).body || '', saveToFolder: true }), 'f206-btn-duplicate', !selected)}
          {btn(tr('ws.ai.pb_delete'), () => deletePlaybook(selected), 'f206-btn-delete', !selected || selected.source === 'Built-in')}
          {btn(tr('ws.ai.pb_copy_req'), () => copyRequest(selected), 'f206-btn-copy-req', !selected)}
          {btn(tr('ws.ai.pb_open_folder'), openFolder, 'f206-open-folder')}
          {btn(tr('ws.ai.pb_help'), () => toast(tr('ws.ai.pb_help_toast', { dir: playbooksDir })), 'f206-btn-help')}
        </div>

        {editor ? (
          <form onSubmit={saveEditor} style={{ marginTop: 10, padding: 10, border: '1px solid var(--accent)', borderRadius: 6, display: 'grid', gap: 8 }} data-testid="f206-editor-form">
            <b>{editor.mode === 'edit' ? tr('ws.ai.pb_ed_edit', { id: editor.id }) : tr('ws.ai.pb_ed_new')}</b>
            <input className="inp" required aria-label={tr('ws.ai.pb_ed_name')} placeholder={tr('ws.ai.pb_ed_name')} value={editor.name} onChange={(e: any) => setEditor({ ...editor, name: e.target.value })} data-testid="f206-ed-name" />
            <input className="inp" required aria-label={tr('ws.ai.pb_ed_desc')} placeholder={tr('ws.ai.pb_ed_desc')} value={editor.description} onChange={(e: any) => setEditor({ ...editor, description: e.target.value })} data-testid="f206-ed-desc" />
            <select className="inp" aria-label={tr('ws.ai.pb_kind_aria')} value={editor.kind} onChange={(e: any) => setEditor({ ...editor, kind: e.target.value })} data-testid="f206-ed-kind">
              <option value="Check">{tr('ws.ai.pb_check')}</option>
              <option value="Workflow">{tr('ws.ai.pb_workflow')}</option>
            </select>
            <textarea className="inp" rows={3} aria-label={tr('ws.ai.pb_ed_req')} placeholder={tr('ws.ai.pb_ed_req')} value={editor.request} onChange={(e: any) => setEditor({ ...editor, request: e.target.value })} data-testid="f206-ed-req" />
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="submit" className="btn sm pri" data-testid="f206-ed-save">{tr('ws.ai.pb_save')}</button>
              <button type="button" className="btn sm" onClick={() => setEditor(null)}>{tr('ws.ai.pb_cancel')}</button>
            </div>
          </form>
        ) : null}
      </Section>

      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        {st.remote || !st.ready ? null : <span style={{ color: 'var(--muted)' }} data-testid="f206-local">{t('ws.sk.local')}</span>}
        {st.own.length ? btn(t('ws.sk.export'), () => exportOwn(st.own), 'f206-export') : null}
      </div>
      {block(t('ws.sk.same_name'), h.sameName.map((r: any) => <li key={r.ids.join()} data-testid="f206-same">{r.name}: {r.ids.join(', ')}</li>), 'f206-same-name')}
      {block(t('ws.sk.alike'), h.alike.map((r: any) => (
        <li key={r.a + '|' + r.b} data-testid={'f206-alike-' + r.b}>
          <span>{nameOf(r.a)} · {nameOf(r.b)} <span style={{ color: 'var(--muted)' }}>({t('ws.sk.alike_pct', { pct: Math.round(r.score * 100) })})</span></span>
          {all.find((s: any) => s.id === r.b && s.own) && !st.prefs.off.includes(r.b) ? btn(t('ws.sk.switch_off'), () => switchOff(r.b), 'f206-off-' + r.b) : null}
        </li>)), 'f206-alike')}
      {block(t('ws.sk.stale'), h.stale.map((r: any) => (
        <li key={r.id} data-testid={'f206-stale-' + r.id}>
          <span>{r.name} <span style={{ color: 'var(--muted)' }}>· {r.at ? t('ws.sk.used_on', { date: day(r.at) }) : t('ws.sk.never')}</span></span>
          {btn(t('ws.sk.delete'), () => del(r.id), 'f206-del-' + r.id)}
        </li>)), 'f206-stale')}
      {block(t('ws.sk.broken'), h.broken.map((r: any) => (
        <li key={r.group} data-testid="f206-broken">
          <span>{r.group}: {r.ids.join(', ')}</span>{btn(t('ws.sk.fix_group'), () => fixGroup(r.group), 'f206-fix-' + r.group)}
        </li>)), 'f206-broken')}
      <Section title={t('ws.sk.all_list', { n: all.length })} testid="f206-all">
        {all.length ? (
          <div style={{ overflowX: 'auto' }}>
            <Table label={t('ws.sk.title')} dense testid="f206-table">
              <thead><tr><Th>{t('ws.sk.c_skill')}</Th><Th>{t('ws.sk.c_kind')}</Th><Th>{t('ws.sk.c_used')}</Th><Th>{t('ws.sk.in_auto')}</Th></tr></thead>
              <tbody>
                {S.sortSkills(all, st.prefs.used, 'recent').map((s: any) => {
                  const on = !st.prefs.off.includes(s.id), at = S.usedAt(st.prefs.used, s.id);
                  return (
                    <tr key={s.id} data-testid={'f206-row-' + s.id}>
                      <td style={{ whiteSpace: 'normal', overflowWrap: 'anywhere' }}><b>{s.own ? s.name : preset(t, s.id)}</b><div style={{ color: 'var(--muted)' }}>{s.description}</div></td>
                      <td>{s.own ? t('ws.sk.own') : t('ws.sk.builtin')}</td>
                      <td>{at ? day(at) : t('ws.sk.never')}</td>
                      <td><label style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={on} onChange={() => toggle(s.id)} data-testid={'f206-auto-' + s.id} aria-label={t('ws.sk.in_auto_tip', { name: s.own ? s.name : preset(t, s.id) })} />{on ? t('ws.sk.g_on') : t('ws.sk.g_off')}</label></td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          </div>
        ) : <EmptyState title={t('ws.sk.title')} body={t('ws.sk.lead')} testid="f206-empty" />}
      </Section>
    </div>
  );
}
