import React from 'react'; // F206 Skills (port of Clausarium F306 / C110 Skills health): every skill the assistant can use (presets and the user's own), which ones Auto may pick, last used dates, and what needs a look: same-name copies, alike pairs, own skills unused for 90 days, groups that name missing skills. Data: views/chat/skillStore.js (GET / PUT /api/skills when signed in, this device otherwise); rules: logic/skillGroups.js. Nothing is pushed anywhere: Export saves a .md file on this computer.
import { addStrings } from '../../i18n/index.js';
import strings from '../../i18n/ws/skills.json' with { type: 'json' };
import { Table, Th, EmptyState, Section, StatusPill } from '../../design/ui/index.jsx';
import * as S from '../logic/skillGroups.js';
import * as store from '../../views/chat/skillStore.js';
import { useSkillStore, exportOwn } from '../../views/chat/SkillMenu.jsx';
addStrings(strings);

const day = (iso) => (iso ? String(iso).slice(0, 10) : '');
const preset = (t, id) => t('ws.ag.p_' + id.replace(/-/g, '_'));

export default function F206Window({ api: wapi }) {
  const t = wapi.t;
  const st = useSkillStore();
  const [err, setErr] = React.useState(null);
  const all = store.allOf(st);
  const nameOf = (id) => { const s = all.find(x => x.id === id); return !s ? id : s.own ? s.name : preset(t, id); };
  const h = S.healthReport(all, st.prefs, Date.now());
  const put = (patch) => store.savePrefs({ ...st.prefs, ...patch }).then(() => setErr(null)).catch(e => setErr(t('ws.sk.error', { msg: e.message })));
  const switchOff = (id) => put({ off: st.prefs.off.includes(id) ? st.prefs.off : [...st.prefs.off, id] });
  const toggle = (id) => put({ off: st.prefs.off.includes(id) ? st.prefs.off.filter(x => x !== id) : [...st.prefs.off, id] });
  const fixGroup = (name) => {
    const known = new Set(all.map(s => s.id));
    put({ groups: st.prefs.groups.map(g => (g.name === name ? { ...g, ids: g.ids.filter(id => known.has(id)) } : g)).filter(g => g.ids.length) });
  };
  const del = (id) => store.removeSkill(id).then(() => setErr(null)).catch(e => setErr(t('ws.sk.error', { msg: e.message })));
  const btn = (label, onClick, testid) => <button type="button" className="btn sm" onClick={onClick} data-testid={testid}>{label}</button>;
  const block = (title, rows, testid) => (rows.length ? (
    <Section title={title} meta={String(rows.length)} testid={testid}>
      <ul className="f206-list">{rows}</ul>
    </Section>
  ) : null);
  return (
    <div className="f206" style={{ display: 'grid', gap: 12, padding: 12, minWidth: 0 }} data-testid="f206">
      <div style={{ color: 'var(--muted)' }}>{t('ws.sk.lead')}</div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <StatusPill tone={h.issues ? 'warn' : 'ok'} testid="f206-issues">{h.issues ? t('ws.sk.issues', { n: h.issues }) : t('ws.sk.no_issues')}</StatusPill>
        {st.remote || !st.ready ? null : <span style={{ color: 'var(--muted)' }} data-testid="f206-local">{t('ws.sk.local')}</span>}
        {st.own.length ? btn(t('ws.sk.export'), () => exportOwn(st.own), 'f206-export') : null}
      </div>
      {err ? <div role="alert" style={{ color: 'var(--bad-ink)' }} data-testid="f206-err">{err}</div> : null}
      {block(t('ws.sk.same_name'), h.sameName.map(r => <li key={r.ids.join()} data-testid="f206-same">{r.name}: {r.ids.join(', ')}</li>), 'f206-same-name')}
      {block(t('ws.sk.alike'), h.alike.map(r => (
        <li key={r.a + '|' + r.b} data-testid={'f206-alike-' + r.b}>
          <span>{nameOf(r.a)} · {nameOf(r.b)} <span style={{ color: 'var(--muted)' }}>({t('ws.sk.alike_pct', { pct: Math.round(r.score * 100) })})</span></span>
          {all.find(s => s.id === r.b && s.own) && !st.prefs.off.includes(r.b) ? btn(t('ws.sk.switch_off'), () => switchOff(r.b), 'f206-off-' + r.b) : null}
        </li>)), 'f206-alike')}
      {block(t('ws.sk.stale'), h.stale.map(r => (
        <li key={r.id} data-testid={'f206-stale-' + r.id}>
          <span>{r.name} <span style={{ color: 'var(--muted)' }}>· {r.at ? t('ws.sk.used_on', { date: day(r.at) }) : t('ws.sk.never')}</span></span>
          {btn(t('ws.sk.delete'), () => del(r.id), 'f206-del-' + r.id)}
        </li>)), 'f206-stale')}
      {block(t('ws.sk.broken'), h.broken.map(r => (
        <li key={r.group} data-testid="f206-broken">
          <span>{r.group}: {r.ids.join(', ')}</span>{btn(t('ws.sk.fix_group'), () => fixGroup(r.group), 'f206-fix-' + r.group)}
        </li>)), 'f206-broken')}
      <Section title={t('ws.sk.all_list', { n: all.length })} testid="f206-all">
        {all.length ? (
          <div style={{ overflowX: 'auto' }}>
            <Table label={t('ws.sk.title')} dense testid="f206-table">
              <thead><tr><Th>{t('ws.sk.c_skill')}</Th><Th>{t('ws.sk.c_kind')}</Th><Th>{t('ws.sk.c_used')}</Th><Th>{t('ws.sk.in_auto')}</Th></tr></thead>
              <tbody>
                {S.sortSkills(all, st.prefs.used, 'recent').map(s => {
                  const on = !st.prefs.off.includes(s.id), at = S.usedAt(st.prefs.used, s.id);
                  return (
                    <tr key={s.id} data-testid={'f206-row-' + s.id}>
                      <td><b>{s.own ? s.name : preset(t, s.id)}</b><div style={{ color: 'var(--muted)' }}>{s.description}</div></td>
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
