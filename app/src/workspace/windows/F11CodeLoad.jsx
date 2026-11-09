// W04 (G45): load resources by activity code. Pick a code type, give each value a resource and units, apply: one undo step.
// Core: ../logic/codeLoad.js. Shown under the Add row of the Assignments window (F11); hidden when the schedule has no activity codes.
import React from 'react';
import { codeTypes } from '../logic/codeLoad.js';
import { S, Btn, Sel } from './c05ui.jsx';

export default function CodeLoad({ p, t, onApply }) {
  const types = React.useMemo(() => codeTypes(p), [p]);
  const [type, setType] = React.useState(''), [picks, setPicks] = React.useState({});
  if (!types.length) return null;
  const cur = types.find(x => x.type === type), set = (v, patch) => setPicks({ ...picks, [v]: { rid: '', units: '', ...picks[v], ...patch } });
  const ready = !!cur && cur.values.some(v => picks[v.value] && picks[v.value].rid);
  return (
    <div style={{ borderTop: '1px solid var(--line)', padding: '6px 10px', display: 'flex', flexDirection: 'column', gap: 6 }} data-testid="f11-codeload">
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
        <span style={S.lbl}>{t('ws.f11.cl_title')}</span>
        <Sel value={type} onChange={v => { setType(v); setPicks({}); }} width={170} title={t('ws.f11.cl_type')} testid="f11-cl-type"
          options={[{ value: '', label: t('ws.f11.cl_type') }, ...types.map(x => ({ value: x.type, label: x.type }))]} />
        <Btn kind="primary" disabled={!ready} onClick={() => { if (onApply(type, picks)) setPicks({}); }} testid="f11-cl-go">{t('ws.f11.cl_go')}</Btn>
      </div>
      {cur ? cur.values.map(v => (
        <div key={v.value} style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }} data-testid={'f11-cl-row-' + v.value}>
          <span style={{ ...S.td, width: 170 }}><b>{v.value}</b> <span style={{ color: 'var(--muted)' }}>{t('ws.f11.cl_count', { n: v.ids.length })}</span></span>
          <Sel value={(picks[v.value] || {}).rid || ''} onChange={rid => set(v.value, { rid })} width={130} title={t('ws.f11.add_res')} testid={'f11-cl-res-' + v.value}
            options={[{ value: '', label: t('ws.f11.cl_skip') }, ...p.resources.map(r => ({ value: r.id, label: r.id + ' ' + r.name }))]} />
          <input value={(picks[v.value] || {}).units || ''} onChange={e => set(v.value, { units: e.target.value.replace(',', '.') })} title={t('ws.tipfix.number')}
            data-testid={'f11-cl-units-' + v.value} style={{ ...S.input, ...S.num, width: 52 }} />
        </div>
      )) : <span style={{ color: 'var(--muted)', fontSize: 11 }}>{t('ws.f11.cl_hint')}</span>}
    </div>
  );
}
