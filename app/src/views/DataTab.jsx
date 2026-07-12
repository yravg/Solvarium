import React from 'react';
import sx from '../util/sx.js';

const mono = "'IBM Plex Mono',monospace";
const card = { background: '#FBF7EE', border: '1px solid #E0D6C2', borderRadius: 8 };
const secLbl = { fontFamily: mono, fontSize: 10, fontWeight: 600, letterSpacing: '.13em', color: '#5C6B60' };
const headCell = { fontFamily: mono, fontSize: 9, letterSpacing: '.1em', color: '#8A8264' };
const cellInput = { fontSize: 11, padding: '4px 7px', borderRadius: 5, border: '1px solid #E4DAC4', background: '#FFFDF6', color: '#16261F' };

export default function DataTab({ v }) {
  return (
    <div style={{ height: '100%', display: 'grid', gridTemplateColumns: '330px 1fr', gap: 12, padding: '12px 18px', minHeight: 0 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minHeight: 0, overflowY: 'auto' }}>
        <div style={card}>
          <div style={{ padding: '10px 12px 7px', borderBottom: '1px solid #EAE0CC' }}><span style={secLbl}>PROJECT</span></div>
          <div style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
            {v.dProjFields.map(f => (
              <label key={f.key} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, fontSize: 12, color: '#3E4B41' }}>
                {f.label}
                <input key={f.key} defaultValue={f.value} onBlur={f.onBlur} style={{ width: 130, fontSize: 12, padding: '5px 8px', borderRadius: 5, border: '1px solid #D8CDB8', background: '#FFFDF6', color: '#16261F', textAlign: 'right' }} />
              </label>
            ))}
          </div>
        </div>
        <div style={card}>
          <div style={{ padding: '10px 12px 7px', borderBottom: '1px solid #EAE0CC' }}><span style={secLbl}>RESOURCES</span></div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 64px 74px', gap: '4px 8px', padding: '8px 12px 4px', fontFamily: mono, fontSize: 9, letterSpacing: '.1em', color: '#8A8264' }}>
            <span>NAME</span><span style={{ textAlign: 'right' }}>CAP</span><span style={{ textAlign: 'right' }}>RATE/D</span>
          </div>
          <div style={{ padding: '0 12px 10px', display: 'flex', flexDirection: 'column', gap: 4 }}>
            {v.dRes.map(r => (
              <div key={r.key} style={{ display: 'grid', gridTemplateColumns: '1fr 64px 74px', gap: 8, alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#16261F' }}><span style={{ width: 9, height: 9, borderRadius: 2, background: r.color }} />{r.name}</div>
                <input key={r.capKey} defaultValue={r.cap} onBlur={r.onCap} style={{ fontSize: 11.5, padding: '4px 6px', borderRadius: 5, border: '1px solid #D8CDB8', background: '#FFFDF6', textAlign: 'right', color: '#16261F' }} />
                <input key={r.rateKey} defaultValue={r.rate} onBlur={r.onRate} style={{ fontSize: 11.5, padding: '4px 6px', borderRadius: 5, border: '1px solid #D8CDB8', background: '#FFFDF6', textAlign: 'right', color: '#16261F' }} />
              </div>
            ))}
          </div>
        </div>
        <div style={{ ...card, padding: 12 }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={v.onApply} className="hv-flame" style={{ flex: 1, fontSize: 13, fontWeight: 700, padding: '9px 0', borderRadius: 6, border: 'none', background: '#D9482B', color: '#FFF3E8', cursor: 'pointer' }}>Apply & re-solve</button>
            <button onClick={v.onRevert} className="hv-paper" style={{ fontSize: 13, fontWeight: 600, padding: '9px 14px', borderRadius: 6, border: '1px solid #C9BCA2', background: 'transparent', color: '#5C6B60', cursor: 'pointer' }}>Revert</button>
          </div>
          {v.dHasErrors ? (
            <div style={{ marginTop: 10, borderRadius: 6, background: '#F7E3DC', border: '1px solid #E4B4A4', padding: '8px 10px' }}>
              {v.dErrors.map(e => (
                <div key={e.key} style={{ fontFamily: mono, fontSize: 10.5, color: '#B4451F', padding: '1px 0' }}>{e.msg}</div>
              ))}
            </div>
          ) : null}
          <div style={{ marginTop: 10, fontSize: 11, lineHeight: 1.55, color: '#8A8264' }}>{v.dNote}</div>
        </div>
      </div>

      <div style={{ ...card, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <div style={{ padding: '10px 14px 7px', display: 'flex', alignItems: 'center', gap: 12, borderBottom: '1px solid #EAE0CC' }}>
          <span style={secLbl}>ACTIVITIES</span>
          <span style={{ fontSize: 11.5, color: '#8A8264' }}>{v.dActsCaption}</span>
          <div style={{ flex: 1 }} />
          {v.dEditable ? (
            <button onClick={v.onAddAct} className="hv-sand" style={{ fontSize: 11.5, fontWeight: 600, padding: '5px 12px', borderRadius: 6, border: '1px solid #14332C', background: 'transparent', color: '#14332C', cursor: 'pointer' }}>+ Add activity</button>
          ) : null}
        </div>
        <div style={sx(v.dHeadGrid)}>
          <span style={headCell}>ID</span>
          <span style={headCell}>NAME</span>
          <span style={{ ...headCell, textAlign: 'right' }}>DUR</span>
          <span style={headCell}>START DATE</span>
          <span style={headCell}>FINISH DATE</span>
          <span style={headCell}>CAL</span>
          <span style={headCell}>PREDECESSORS (id·type·lag)</span>
          {v.dResHead.map(h => (
            <span key={h.key} style={{ fontFamily: mono, fontSize: 9, letterSpacing: '.1em', color: h.color, textAlign: 'right' }}>{h.label}</span>
          ))}
        </div>
        <div style={{ flex: 1, overflowY: 'auto' }}>
          {v.dEditable ? v.dActs.map(a => (
            <div key={a.id} style={sx(a.grid)}>
              <span style={{ fontFamily: mono, fontSize: 11, fontWeight: 600, color: '#5C6B60' }}>{a.id}</span>
              <input key={a.nameKey} defaultValue={a.name} onBlur={a.onName} style={{ fontFamily: "'Space Grotesk',sans-serif", fontSize: 12, padding: '4px 7px', borderRadius: 5, border: '1px solid #E4DAC4', background: '#FFFDF6', color: '#16261F' }} />
              <input key={a.durKey} defaultValue={a.dur} onBlur={a.onDur} style={{ ...cellInput, fontSize: 11.5, padding: '4px 6px', textAlign: 'right' }} />
              <span style={{ fontFamily: mono, fontSize: 10, color: '#3E4B41', whiteSpace: 'nowrap' }}>{a.sd}</span>
              <span style={{ fontFamily: mono, fontSize: 10, color: '#3E4B41', whiteSpace: 'nowrap' }}>{a.fd}</span>
              <select key={a.calKey} defaultValue={a.cal} onChange={a.onCal} style={{ fontSize: 10.5, padding: '4px 3px', borderRadius: 5, border: '1px solid #E4DAC4', background: '#FFFDF6', color: '#16261F' }}>
                <option value="wd5">5-day</option>
                <option value="all7">24/7</option>
              </select>
              <input key={a.predsKey} defaultValue={a.preds} onBlur={a.onPreds} style={cellInput} />
              {a.reqCells.map(c => (
                <input key={c.key} defaultValue={c.val} onBlur={c.onBlur} style={{ ...cellInput, padding: '4px 5px', textAlign: 'right' }} />
              ))}
            </div>
          )) : null}
          {v.dReadonly ? (
            <>
              <div style={{ padding: 14, fontSize: 12, lineHeight: 1.6, color: '#5C6B60' }}>{v.dReadonlyNote}</div>
              {v.dActsRo.map(a => (
                <div key={a.id} style={sx(a.grid)}>
                  <span style={{ fontFamily: mono, fontSize: 10.5, fontWeight: 600, color: '#5C6B60' }}>{a.id}</span>
                  <span style={{ fontSize: 11.5, color: '#16261F' }}>{a.name}</span>
                  <span style={{ fontFamily: mono, fontSize: 10.5, textAlign: 'right', color: '#3E4B41' }}>{a.dur}</span>
                  <span style={{ fontFamily: mono, fontSize: 10.5, color: '#16261F', whiteSpace: 'nowrap' }}>{a.sd}</span>
                  <span style={{ fontFamily: mono, fontSize: 10.5, color: '#16261F', whiteSpace: 'nowrap' }}>{a.fd}</span>
                  <span style={{ fontFamily: mono, fontSize: 10.5, color: '#8A8264' }}>{a.cal}</span>
                  <span style={{ fontFamily: mono, fontSize: 10.5, color: '#3E4B41', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{a.preds}</span>
                  <span style={{ fontFamily: mono, fontSize: 10.5, color: '#3E4B41', gridColumn: 'span ' + v.dResSpan, textAlign: 'right' }}>{a.req}</span>
                </div>
              ))}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
