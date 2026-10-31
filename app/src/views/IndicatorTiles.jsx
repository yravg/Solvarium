// Indicator tiles coloured by signals (F52): finish date, cost, SPI, CPI, success probability, buffer used. A dumb renderer of the tiles from
// workspace/logic/indicators.js; used by the Dashboard and by the F52 window. A tile whose input does not exist says why instead of showing zero.
import React from 'react';
import { tr } from '../i18n/index.js';

const mono = "var(--font-mono)";
const TONE = { '#D9482B': ['#FBEDE8', '#B4451F'], '#E0A02D': ['#FBF1DF', '#7A5314'], '#2F6B4F': ['#E6EFE7', '#2F6B4F'] };

export default function IndicatorTiles({ tiles, testid = 'indicator-tiles', columns = 6 }) {
  if (!tiles || !tiles.length) return null;
  return (
    <div data-testid={testid} style={{ display: 'grid', gridTemplateColumns: 'repeat(' + columns + ', minmax(0, 1fr))', gap: 10 }}>
      {tiles.map(t => {
        const off = t.state === 'unavailable', color = t.hit ? t.hit.color : '#B3A88C';
        return (
          <div key={t.key} data-testid={'ind-' + t.key} data-state={t.state} data-signal={t.hit ? t.hit.code : ''} title={t.title}
            style={{ position: 'relative', background: 'var(--panel)', border: '1px solid var(--line)', borderLeft: '4px solid ' + color, borderRadius: 8, padding: '9px 12px 8px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <div style={{ fontFamily: mono, fontSize: 9.5, letterSpacing: '.12em', textTransform: 'uppercase', color: 'var(--muted)' }}>{t.label}</div>
            <div data-testid={'ind-value-' + t.key} style={{ fontSize: off ? 17 : 22, fontWeight: 700, color: off ? 'var(--dim)' : 'var(--text)', lineHeight: 1.15 }}>{t.value}</div>
            <div style={{ fontSize: 11, color: off ? 'var(--muted)' : 'var(--muted)', minHeight: 15, overflowWrap: 'anywhere' }}>{t.sub}</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 3, fontFamily: mono, fontSize: 9.5, color: 'var(--muted)' }}>
              {t.hit ? <><span aria-hidden="true" style={{ color: t.hit.color, fontSize: 13, lineHeight: '10px' }}>{t.hit.glyph}</span><span>{tr('ws.f52.sig_' + t.signal)} · {t.hit.code}</span></>
                : <span data-testid={'ind-note-' + t.key} style={{ color: 'var(--muted)' }}>{off ? tr('ws.f52.tile_off') : tr('ws.f52.sig_' + t.signal) + ' · ' + tr('ws.f52.tile_no_signal')}</span>}
            </div>
          </div>
        );
      })}
    </div>
  );
}
