// @ts-nocheck
// Indicator tiles coloured by signals (F52): finish date, cost, SPI, CPI, success probability, buffer used. A dumb renderer of the tiles from
// workspace/logic/indicators.js; used by the Dashboard and by the F52 window. A tile whose input does not exist says why instead of showing zero.
import React from 'react';
import { tr } from '../i18n/index.js';
import { KpiBand, KpiTile } from '../design/ui';

// hero: the key of the one tile drawn large.
export default function IndicatorTiles({ tiles, testid = 'indicator-tiles', columns = 6, hero }: Record<string, any>) {
  if (!tiles || !tiles.length) return null;
  return (
    <KpiBand cols={columns} testid={testid} label={tr('ws.f52.indicators')}>
      {tiles.map(t => {
        const off = t.state === 'unavailable', noteId = 'ind-note-' + t.key;
        const signal = t.hit ? <span><span aria-hidden="true" style={{ color: t.hit.color }}>{t.hit.glyph}</span> {tr('ws.f52.sig_' + t.signal)} · {t.hit.code}</span>
          : off ? null : <span data-testid={noteId}>{tr('ws.f52.sig_' + t.signal)} · {tr('ws.f52.tile_no_signal')}</span>;
        return (
          <KpiTile key={t.key} className={'ind ind-' + t.key} testid={'ind-' + t.key} data-state={t.state} data-signal={t.hit ? t.hit.code : ''} title={t.title} hero={hero === t.key}
            label={t.label} signal={signal} value={<span data-testid={'ind-value-' + t.key}>{t.value}</span>}
            note={off ? <>{t.sub} · <span data-testid={noteId}>{tr('ws.f52.tile_off')}</span></> : t.sub} />
        );
      })}
    </KpiBand>
  );
}
