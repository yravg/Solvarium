// F75 "PBS table" tab (E-04): the programme's PBS as an editable table. Toolbar (new node, new child, indent, outdent, up, down, assign project, delete), expand to level,
// the table with the roll-ups of the projects below each node, and the pane of the selected node (code is checked live, Apply stays off until it is valid).
// All edits are pure (logic/pbsEdit.js) and go through the window's one `save`, so each is one undo step. A viewer sees the table and no edit control.
import React from 'react';
import * as B from '../logic/pbsEdit.js';
import * as PF from '../logic/portfolio.js';
import { Chip, Btn, Sec, Row, Lab } from './c11kit.jsx';
import { G } from '../shell/glyphs.jsx';
import { keyActivate } from '../../util/keyActivate.js';

const fmt = (n) => Math.round(n).toLocaleString('en-US');
const errText = (t, r) => t('e_' + r.code, { code: r.dupCode, other: r.other, n: B.MAX_CODE }) || r.error;
const blank = { code: '', name: '', parent: '', manager: '', priority: '' };

const KEYS = { new: 'Alt+Ins', child: 'Ctrl+Alt+Ins' }; // key names are not translated
export default function F75Pbs({ api, prog, facts, save, canEdit, retry, onOpen }) {
  const t = React.useCallback((k, v) => api.t('ws.pbs.' + k, v), [api]);
  const [sel, setSel] = React.useState(null); // { kind: 'node' | 'project', id }
  const [collapsed, setCollapsed] = React.useState(() => new Set());
  const [level, setLevel] = React.useState(null);
  const [draft, setDraft] = React.useState(blank);
  const [msg, setMsg] = React.useState(null);
  const [confirm, setConfirm] = React.useState(null); // delete info
  const [assign, setAssign] = React.useState(null); // { project } while the assign form is open
  const [drag, setDrag] = React.useState(null);
  const codeRef = React.useRef(null);

  const rows = React.useMemo(() => B.tableRows(prog, facts, collapsed), [prog, facts, collapsed]);
  const node = sel && sel.kind === 'node' ? prog.pbs.find(n => n.id === sel.id) || null : null;
  const project = sel && sel.kind === 'project' ? prog.members.find(m => m.id === sel.id) || null : null;
  const top = Math.min(B.maxLevel(prog), 8), cnt = B.counts(prog, facts);
  const reason = canEdit ? undefined : t('viewer');
  const shown = level != null ? level : collapsed.size ? null : top; // all open = the deepest level

  // the pane follows the selected node (and what is stored for it)
  const stored = node ? [node.id, node.code, node.name, node.parent, node.manager, node.priority].join('|') : '';
  React.useEffect(() => { setDraft(node ? { code: B.codeOf(node), name: node.name, parent: node.parent || '', manager: node.manager || '', priority: node.priority == null ? '' : String(node.priority) } : blank); setConfirm(null); }, [stored]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = !!node && (draft.code !== B.codeOf(node) || draft.name !== node.name || draft.parent !== (node.parent || '') || draft.manager !== (node.manager || '') || draft.priority !== (node.priority == null ? '' : String(node.priority)));
  const codeCheck = node ? B.checkCode(prog, draft.code, node.id) : { ok: true };
  const bad = node && dirty ? (!codeCheck.ok ? codeCheck : !draft.name.trim() ? { code: 'name' } : null) : null;

  // one edit: refused with its reason in the chip, or saved (one undo step) under the label key 'l_add' | 'l_edit' | 'l_move' | 'l_delete' | 'l_assign'
  const go = (r, key, after) => {
    if (!r.ok) { setMsg({ ok: false, text: errText(t, r) }); return false; }
    save(r.prog, t(key)); setMsg({ ok: true, text: t(key) }); if (after) after(r); return true;
  };
  const addNode = (parent) => go(B.newNode(prog, { parent }), 'l_add', (r) => { setSel({ kind: 'node', id: r.id }); setCollapsed(c => { const n = new Set(c); if (parent) n.delete(parent); return n; }); setTimeout(() => codeRef.current && codeRef.current.focus(), 0); });
  const newSibling = () => addNode(node ? node.parent || null : null);
  const newChild = () => addNode(node ? node.id : null);
  const apply = () => { if (!node || bad) return; go(B.updateNode(prog, node.id, { code: draft.code, name: draft.name, manager: draft.manager, priority: draft.priority, parent: draft.parent || null }), 'l_edit'); };
  const askDelete = () => { if (node) setConfirm(B.deleteInfo(prog, node.id)); };
  const doDelete = () => { const id = confirm.id; setConfirm(null); go(B.deleteNode(prog, id), 'l_delete', () => setSel(null)); };
  const doAssign = () => {
    if (!node) { setMsg({ ok: false, text: t('assign_pick') }); return; }
    const pid = assign.project || (prog.members[0] || {}).id; if (!pid) return;
    if (go(PF.assignMember(prog, pid, node.id), 'l_assign')) setAssign(null);
  };
  const setLvl = (L) => { setLevel(L); setCollapsed(B.collapsedAt(prog, L)); };
  const toggle = (id) => { setLevel(null); setCollapsed(c => { const n = new Set(c); if (n.has(id)) n.delete(id); else n.add(id); return n; }); };
  const onEnter = (e) => { if (e.key === 'Enter') { e.preventDefault(); apply(); } };
  const onKey = (e) => {
    if (!canEdit || !e.altKey || e.key !== 'Insert') return;
    e.preventDefault(); if (e.ctrlKey) newChild(); else newSibling();
  };

  const btn = (key, label, fn, off, extra = {}) => <Btn onClick={fn} disabled={!canEdit || off} title={reason} testid={'pbs-' + key} {...extra}>{label}</Btn>;
  const del = confirm;

  return (
    <div data-testid="pbs-table-tab" onKeyDown={onKey}>
      {!canEdit ? <Row><Chip kind="info" testid="pbs-viewer">{t('viewer')}</Chip><span className="c11-note" data-testid="pbs-role-note">{t('role_note')}</span></Row> : null}
      {msg ? <Row><Chip kind={msg.ok ? 'good' : 'bad'} testid="pbs-msg">{msg.text}</Chip></Row> : null}
      {!prog.pbs.length ? (
        <Sec title={t('empty')} testid="pbs-empty"><div className="c11-note">{t('empty_note')}</div>{canEdit ? <Row><Btn kind="primary" onClick={() => addNode(null)} testid="pbs-add-first">{t('add_first')}</Btn></Row> : null}</Sec>) : null}
      <div role="toolbar" aria-label={t('toolbar')} className="c11-row" data-testid="pbs-toolbar">
        {btn('new', <><G n="plus" s={12} /> {t('new_node')} <kbd>{KEYS.new}</kbd></>, newSibling, false)}
        {btn('child', <>{t('new_child')} <kbd>{KEYS.child}</kbd></>, newChild, !node)}
        <span className="pbs-sep" aria-hidden="true" />
        {btn('indent', t('indent'), () => go(B.indent(prog, node.id), 'l_move'), !node)}
        {btn('outdent', t('outdent'), () => go(B.outdent(prog, node.id), 'l_move'), !node)}
        {btn('up', t('up'), () => go(B.moveUp(prog, node.id), 'l_move'), !node)}
        {btn('down', t('down'), () => go(B.moveDown(prog, node.id), 'l_move'), !node)}
        <span className="pbs-sep" aria-hidden="true" />
        {btn('assign', <>{canEdit ? <G n="folder" s={12} /> : <G n="lock" s={12} />} {t('assign')}</>, () => setAssign(a => (a ? null : { project: '' })), !prog.members.length)}
        {!canEdit ? <span className="c11-note" data-testid="pbs-reason">{t('reason')}</span> : null}
        <Btn kind="danger" onClick={askDelete} disabled={!canEdit || !node} title={reason} testid="pbs-delete"><G n="trash" s={12} /> {t('delete')}</Btn>
      </div>
      <Row>
        <span className="c11-note" id="pbs-lvl-l">{t('expand')}</span>
        <span role="group" aria-labelledby="pbs-lvl-l" className="c11-row pbs-seg">
          {Array.from({ length: top }, (_, i) => i + 1).map(L => <Chip key={L} kind={shown === L ? 'info' : undefined} pressed={shown === L} onClick={() => setLvl(L)} testid={'pbs-level-' + L}>{L}</Chip>)}
        </span>
      </Row>

      {assign ? (
        <Sec title={t('assign_h')} testid="pbs-assign-form">
          {node ? <Row>
            <Lab label={t('assign_p')}><select value={assign.project || prog.members[0].id} onChange={e => setAssign({ project: e.target.value })} data-testid="pbs-assign-project">{prog.members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></Lab>
            <Btn kind="primary" onClick={doAssign} testid="pbs-assign-do">{t('assign_do')}</Btn><Btn onClick={() => setAssign(null)}>{t('cancel')}</Btn></Row>
            : <div className="c11-note" role="status">{t('assign_pick')}</div>}
        </Sec>) : null}

      {del ? (
        <Sec kind="warn" title={t('del_h', { code: del.code })} testid="pbs-confirm">
          <div role="alertdialog" aria-label={t('del_h', { code: del.code })}>
            <p style={{ margin: '0 0 6px' }}><G n="alert" s={14} cls="pbs-warn-ico" />{del.projects || del.nodes ? [del.projects ? t('del_p', { code: del.code, n: del.projects }) : '', del.nodes ? t('del_c', { n: del.nodes }) : '', t('del_up', { to: del.parent ? del.parent.code : t('del_top') })].filter(Boolean).join(' ') : t('del_plain', { code: del.code })}</p>
            <Row><Btn onClick={() => setConfirm(null)} testid="pbs-confirm-cancel">{t('cancel')}</Btn><Btn kind="danger" onClick={doDelete} testid="pbs-confirm-yes">{t('del_yes')}</Btn></Row>
          </div>
        </Sec>) : null}

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 280px', gap: 12, alignItems: 'start' }} className="pbs-grid">
        <div style={{ overflowX: 'auto' }}>
          <table className="c11-tbl pbs-tbl" aria-label={t('table')} data-testid="pbs-table">
            <thead><tr><th className="pbs-grip-h" aria-hidden="true" /><th>{t('c_code')}</th><th>{t('c_node')}</th><th>{t('c_mgr')}</th><th title={t('c_pri')}>{t('c_pri')}</th><th>{t('c_start')}</th><th>{t('c_finish')}</th><th>{t('c_cost')}</th></tr></thead>
            <tbody>
              {rows.map(r => {
                const on = sel && sel.kind === r.kind && sel.id === r.id, isNode = r.kind === 'node', edit = on && isNode && canEdit && !!node; // the selected node's code and name are the pane's draft, edited in the row
                const lazy = isNode ? r.pending > 0 && r.roll.members - r.roll.failed === 0 : r.status === 'unread', sk = <span className="pbs-skel" data-testid="pbs-skel" aria-label={t('reading')} />;
                return (
                  <tr key={r.kind + r.id} className={'pbs-row' + (on ? ' sel' : '')} aria-selected={on} tabIndex={0} data-testid={'pbs-row-' + r.id} data-kind={r.kind} data-depth={r.depth}
                    draggable={canEdit && isNode && !edit} onDragStart={() => isNode && setDrag(r.id)} onDragOver={e => { if (canEdit && isNode && drag) e.preventDefault(); }}
                    onDrop={e => { e.preventDefault(); if (drag && isNode) go(B.moveBefore(prog, drag, r.id), 'l_move'); setDrag(null); }} onDragEnd={() => setDrag(null)}
                    onClick={() => setSel({ kind: r.kind, id: r.id })} onKeyDown={e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); setSel({ kind: r.kind, id: r.id }); } }}>
                    <td className="pbs-grip" aria-hidden="true">{isNode && canEdit ? '⋮⋮' : ''}</td>
                    <td className="c11-mono">{edit ? <input type="text" className="pbs-in pbs-in-code" value={draft.code} aria-label={t('f_code')} aria-invalid={!!(dirty && !codeCheck.ok)} onChange={e => setDraft({ ...draft, code: e.target.value })} onKeyDown={onEnter} data-testid="pbs-in-code" /> : isNode ? r.code : ''}</td>
                    <td style={{ paddingLeft: 8 + r.depth * 16 }}>
                      {isNode && r.kids ? <button type="button" className="pbs-chev" aria-expanded={r.open} aria-label={t(r.open ? 'collapse' : 'expand_n', { n: r.name })} data-testid={'pbs-toggle-' + r.id} onClick={e => { e.stopPropagation(); toggle(r.id); }}>{r.open ? '▾' : '▸'}</button> : <span className="pbs-chev" aria-hidden="true" />}
                      {edit ? <input type="text" className="pbs-in" value={draft.name} aria-label={t('f_name')} onChange={e => setDraft({ ...draft, name: e.target.value })} onKeyDown={onEnter} data-testid="pbs-in-name" /> : isNode ? <b>{r.name}</b> : <><G n="doc" s={11} /> {r.name}</>}
                      {isNode ? <div>{r.depth === 0 ? <span className="pbs-tag">{t('programme')}</span> : null}<Chip kind={r.roll.failed ? 'warn' : r.roll.members ? 'good' : undefined}>{r.roll.members ? (r.roll.failed ? t('roll', { n: r.roll.members - r.roll.failed, m: r.roll.members, f: r.roll.failed }) : t('roll_ok', { m: r.roll.members })) : t('roll_none')}</Chip></div>
                        : <div><Chip kind={r.status === 'ok' ? 'good' : r.status === 'failed' ? 'bad' : undefined} testid={'pbs-status-' + r.id}>{t('st_' + r.status)}</Chip>{r.status === 'failed' ? <> <Btn kind="link" onClick={e => { e.stopPropagation(); retry && retry(); }} testid={'pbs-retry-' + r.id}>{t('retry')}</Btn></> : null}</div>}
                    </td>
                    <td>{isNode ? r.manager : ''}</td>
                    <td className="c11-mono">{r.priority == null ? '-' : r.priority}</td>
                    <td className="c11-mono">{lazy ? sk : isNode ? (r.roll.start || '-') : (r.start || '-')}</td>
                    <td className="c11-mono">{lazy ? sk : isNode ? (r.roll.finish || '-') : (r.finish || '-')}</td>
                    <td className="c11-mono" style={{ textAlign: 'right' }}>{lazy ? sk : isNode ? (r.roll.members - r.roll.failed ? fmt(r.roll.cost) : '-') : (r.cost == null ? '-' : fmt(r.cost))}</td>
                  </tr>);
              })}
            </tbody>
          </table>
          <div className="c11-note">{t('rollnote')} {canEdit ? t('drag') : ''}</div>
        </div>

        <aside aria-label={t('pane', { c: node ? B.codeOf(node) : '' })} data-testid="pbs-pane" className="c11-sec" style={{ padding: 10 }}>
          {node ? (
            <>
              <h4 style={{ margin: '0 0 8px' }}>{t('pane', { c: B.codeOf(node) })} <span className="pbs-edit">({t('pane_edit')})</span></h4>
              <Lab label={t('f_code')}><input ref={codeRef} type="text" value={draft.code} disabled={!canEdit} aria-invalid={!!(dirty && !codeCheck.ok)} aria-describedby="pbs-code-err" onChange={e => setDraft({ ...draft, code: e.target.value })} data-testid="pbs-f-code" /></Lab>
              <div id="pbs-code-err" role="alert" data-testid="pbs-code-err" className="c11-note" style={{ color: 'var(--bad-ink, #B4451F)', minHeight: 14 }}>{dirty && !codeCheck.ok ? <><G n="close" s={11} /> {errText(t, codeCheck)}</> : ''}</div>
              <Lab label={t('f_name')}><input type="text" value={draft.name} disabled={!canEdit} onChange={e => setDraft({ ...draft, name: e.target.value })} data-testid="pbs-f-name" /></Lab>
              <Lab label={t('f_parent')}><select value={draft.parent} disabled={!canEdit} onChange={e => setDraft({ ...draft, parent: e.target.value })} data-testid="pbs-f-parent"><option value="">{t('top')}</option>{prog.pbs.filter(n => n.id !== node.id).map(n => <option key={n.id} value={n.id}>{B.codeOf(n) + ': ' + n.name}</option>)}</select></Lab>
              <Row><Lab label={t('f_mgr')}><input type="text" value={draft.manager} placeholder={t('none')} disabled={!canEdit} onChange={e => setDraft({ ...draft, manager: e.target.value })} data-testid="pbs-f-manager" /></Lab>
                <Lab label={t('f_pri')}><input type="number" min="1" max="999" value={draft.priority} disabled={!canEdit} style={{ width: 70 }} onChange={e => setDraft({ ...draft, priority: e.target.value })} data-testid="pbs-f-priority" /></Lab></Row>
              <div className="c11-note">{t('holds', { n: prog.members.filter(m => m.node === node.id).length })}</div>
              <Row><Btn onClick={() => setDraft({ code: B.codeOf(node), name: node.name, parent: node.parent || '', manager: node.manager || '', priority: node.priority == null ? '' : String(node.priority) })} disabled={!dirty} testid="pbs-cancel">{t('cancel')}</Btn>
                <Btn kind="primary" onClick={apply} disabled={!canEdit || !dirty || !!bad} title={!canEdit ? reason : bad ? t('apply_off') : !dirty ? t('nochange') : undefined} testid="pbs-apply">{!canEdit || !dirty || bad ? <G n="lock" s={12} /> : null} {t('apply')}</Btn></Row>
              {dirty && !codeCheck.ok ? <div className="c11-note" data-testid="pbs-apply-off">{t('apply_off')}</div> : null}
            </>
          ) : project ? <div className="c11-note" data-testid="pbs-pane-project">{t('pane_project', { n: project.name })}{onOpen ? <> <Btn kind="link" onClick={() => onOpen(project)}>{project.name}</Btn></> : null}</div>
            : <div className="c11-note" data-testid="pbs-pane-none">{t('pane_none')}</div>}
        </aside>
      </div>
      <div className="pbs-bar" role="status" data-testid="pbs-status"><span>{t('status', cnt)}</span><span>{t('undo_note')}</span></div>
    </div>
  );
}
