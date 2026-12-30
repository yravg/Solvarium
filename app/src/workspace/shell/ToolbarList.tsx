// The Toolbars checklist (which toolbars of the ribbon show, Style Ribbon | Icons, reset).
import React from 'react';
import { tr } from '../../i18n/index.ts';
import { setRibbon } from '../logic/ribbonPref.js';
import { STYLES, tbOn } from '../logic/styleBars.ts';
import { maintainOn } from '../logic/ribbon.ts';

export interface ToolbarBarEntry {
  id: string;
  gid: string;
  style: string;
  c: { label: string; items: any[] };
}

export interface ToolbarListProps {
  bars: ToolbarBarEntry[];
  rp: { icons?: boolean; hidden: string[]; [k: string]: any };
  withStyle?: boolean;
  withMaintain?: boolean;
  onDone?: () => void;
}

const flip = (list: string[], k: string): string[] => (list.includes(k) ? list.filter((x) => x !== k) : [...list, k]);

export default function ToolbarList({ bars, rp, withStyle, withMaintain = true, onDone }: ToolbarListProps) {
  const mt = maintainOn(rp);
  const slug = (id: string): string => id.replace(/[^a-z0-9]+/gi, '-');
  return (
    <div className="rb-tb-pop" data-testid="rb-toolbars">
      {withStyle ? (
        <>
          <div className="menu-hd">{tr('ws.rb.style')}</div>
          {([['ribbon', false], ['icons', true]] as const).map(([k, ic]) => (
            <button type="button" role="menuitemradio" aria-checked={rp.icons === ic ? 'true' : 'false'} key={k} className="export-item rb-tb-row" data-testid={'rb-tbstyle-' + k} title={tr('ws.rb.mode_' + k + '_tip')} onClick={() => { setRibbon(ic ? { icons: true, collapsed: false, maintain: true } : { icons: false, maintain: false }); if (onDone) onDone(); }}>
              <span className="ck">{rp.icons === ic ? '✓' : ''}</span><span>{tr('ws.rb.style_' + k)}</span>
            </button>
          ))}
        </>
      ) : null}
      {withMaintain ? (
        <button type="button" role="menuitemcheckbox" aria-checked={mt ? 'true' : 'false'} className="export-item rb-tb-row" data-testid="rb-tb-maintain" title={tr('ws.hdr.maintain_tip')} onClick={() => setRibbon({ maintain: !mt })}>
          <span className="ck">{mt ? '✓' : ''}</span><span>{tr('ws.hdr.maintain')}</span>
        </button>
      ) : null}
      <div className="menu-hd">{tr('ws.rb.tb_list')} · {mt ? tr('ws.rb.tb_scope_all') : tr('ws.rb.tb_scope_one')}</div>
      {(STYLES as Array<{ id: string; label: string; tip: string }>).map((st) => {
        const list = bars.filter((b) => b.style === st.id), allOn = list.every((b) => !rp.hidden.includes(b.id));
        return list.length ? (
          <React.Fragment key={st.id}>
            <div className="rb-tb-group-hd" data-style={st.id}>
              <span className="rb-tb-group-lbl"><b>{st.label}</b>{' '}<span className="rt">({list.length})</span></span>
              <button type="button" className="rb-tb-group-btn" data-testid={'rb-tb-style-' + st.id} title={st.tip} onClick={() => setRibbon({ hidden: allOn ? [...new Set([...rp.hidden, ...list.map((b) => b.id)])] : rp.hidden.filter((x) => !list.some((b) => b.id === x)) })}>{allOn ? tr('ws.rb.tb_hide_all') : tr('ws.rb.tb_show_all')}</button>
            </div>
            {list.map((b) => (
              <button type="button" role="menuitemcheckbox" aria-checked={rp.hidden.includes(b.id) ? 'false' : 'true'} key={b.id} className="export-item rb-tb-row" data-testid={'rb-tb-item-' + slug(b.id)} onClick={() => setRibbon({ hidden: flip(rp.hidden, b.id) })}>
                <span className="ck">{rp.hidden.includes(b.id) ? '' : '✓'}</span>{' '}<span>{b.c.label}</span>{' '}<span className="rt">{tr('ws.hdr.g_' + b.gid)} · {b.c.items.filter(it => tbOn(rp, b.id, it)).length}</span>
              </button>
            ))}
          </React.Fragment>
        ) : null;
      })}
      <div className="msep" />
      <button type="button" role="menuitem" className="export-item rb-tb-row" data-testid="rb-tb-reset-all" onClick={() => { setRibbon({ order: [], hidden: [], off: [], edges: {} }); if (onDone) onDone(); }}><span className="ck" /><span>{tr('ws.rb.tb_reset_all')}</span></button>
    </div>
  );
}
