import type { ReactElement } from 'react';
import { tr, addStrings, useLocale } from '../i18n/index.js';
import { useUnseen } from '../onboarding/UpdatesTour.jsx';
import { G as RawG } from '../workspace/shell/glyphs.jsx';

const G = RawG as (props: Record<string, any>) => ReactElement | null;

export interface WhatsNewHeaderButtonProps {
  app: { wsOpen?: (id: string) => void } | null | undefined;
  compact?: boolean;
}

addStrings({
  en: {
    'ws.wn.hdr_btn': "What's New",
    'ws.wn.hdr_btn_tip': "Official updates & feature showcases ({n} new on main)",
    'ws.wn.hdr_btn_tip_clean': 'Official updates & feature showcases (F102)',
  },
  id: {
    'ws.wn.hdr_btn': 'Yang Baru',
    'ws.wn.hdr_btn_tip': 'Pembaruan resmi & showcase fitur ({n} baru di main)',
    'ws.wn.hdr_btn_tip_clean': 'Pembaruan resmi & showcase fitur (F102)',
  },
});

export function WhatsNewHeaderButton({ app, compact }: WhatsNewHeaderButtonProps) {
  useLocale();
  const unseen = useUnseen();
  if (!app || !app.wsOpen) return null;
  const tip = unseen > 0 ? tr('ws.wn.hdr_btn_tip', { n: unseen }) : tr('ws.wn.hdr_btn_tip_clean');
  return (
    <button
      type="button"
      onClick={() => app.wsOpen?.('F102')}
      className={(compact ? 'btn hdr-help-btn' : 'btn ghost') + (unseen > 0 ? ' next' : '')}
      data-testid="hdr-whatsnew-btn"
      title={tip}
      aria-label={tip}
      style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
    >
      <G n="bell" s={13} />
      <span className="hdr-lbl">{tr('ws.wn.hdr_btn')}</span>
      {unseen > 0 ? (
        <span
          data-testid="hdr-whatsnew-badge"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            minWidth: 17,
            height: 16,
            paddingInline: 4,
            borderRadius: 'var(--sv-hdr-inner-r, 4px)',
            background: 'var(--accent)',
            color: 'var(--on-accent, var(--panel))',
            fontFamily: 'var(--font-mono)',
            fontSize: 'var(--fs-xs)',
            fontWeight: 700,
            lineHeight: 1,
          }}
        >
          {unseen}
        </span>
      ) : null}
    </button>
  );
}
