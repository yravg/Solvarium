import { tr } from '../i18n/index.js';
import { moneyAbbrev } from '../util/money.ts';
import { canEdit, useRole } from '../projects/role.ts';

export interface ProposalValueMeta {
  zone?: string;
  deltaFinishWd: number;
  deltaEV: number;
  deltaPTarget: number;
  deltaBufferPct: number;
  topPDrag?: string;
}

export interface ProposalValueItem {
  t: any;
  expired?: boolean;
  forkedScenarioName?: string;
  valueMeta?: ProposalValueMeta | null;
}

export interface ProposalValueStripProps {
  p?: ProposalValueItem | null;
  onForkWhatIf?: (t: any) => void;
  flat?: boolean;
  bare?: boolean;
}

const mono = 'var(--font-mono)';

// MONEY-01: strip figures render through the canonical money module (util/money.ts); the
// chip look keeps the m/k abbreviation rule, and chat strips carry no currency of their own.
function fmtMoney(n: unknown): string {
  return moneyAbbrev(n == null ? 0 : +n, '');
}

function fmtSignedMoney(n: unknown): string {
  const v = Number(n) || 0;
  return (v > 0 ? '+' : '') + fmtMoney(v);
}

function fmtSignedNum(n: unknown, suffix = ''): string {
  const v = Number(n) || 0;
  return `${v > 0 ? '+' : ''}${v}${suffix}`;
}

export default function ProposalValueStrip({ p, onForkWhatIf, flat, bare }: ProposalValueStripProps) {
  const role = useRole();
  const viewOnly = !canEdit(role);
  if (!p || !p.valueMeta) return null;
  const vm = p.valueMeta;
  const zone = vm.zone === 'creation' || vm.zone === 'destruction' ? vm.zone : 'neutral';
  const zoneInk = zone === 'creation' ? 'var(--ok-ink)' : (zone === 'destruction' ? 'var(--bad-ink)' : 'var(--muted)');
  const finColor = vm.deltaFinishWd < 0 ? 'var(--ok-ink)' : (vm.deltaFinishWd > 0 ? 'var(--bad-ink)' : 'var(--text)');
  const evColor = vm.deltaEV > 0 ? 'var(--ok-ink)' : (vm.deltaEV < 0 ? 'var(--bad-ink)' : 'var(--text)');
  const ptColor = vm.deltaPTarget > 0 ? 'var(--ok-ink)' : (vm.deltaPTarget < 0 ? 'var(--bad-ink)' : 'var(--text)');
  const bufColor = vm.deltaBufferPct < 0 ? 'var(--ok-ink)' : (vm.deltaBufferPct > 0 ? 'var(--bad-ink)' : 'var(--text)');
  const canFork = Boolean(!viewOnly && !p.expired && typeof onForkWhatIf === 'function');

  return (
    <div
      data-testid="agent-value-strip"
      data-feature="SDV20"
      style={{
        borderTop: '1px solid var(--line)',
        background: 'var(--surface)',
        padding: flat ? '6px 10px' : '5px 8px',
        display: 'flex',
        flexDirection: 'column',
        gap: 5,
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        <span style={{ fontFamily: mono, fontSize: 9.5, fontWeight: 700, letterSpacing: '.06em', color: 'var(--muted)' }}>
          {tr('ws.vbp.strip_title')}
        </span>
        <span
          data-testid="agent-value-zone"
          style={{
            fontFamily: mono,
            fontSize: 9.5,
            fontWeight: 700,
            padding: '1px 6px',
            borderRadius: 10,
            border: '1px solid var(--line)',
            background: 'var(--card)',
            color: zoneInk,
          }}
        >
          {tr('ws.vbp.dir_' + zone)}
        </span>
        <span style={{ flex: 1 }} />
        {p.forkedScenarioName ? (
          <span
            data-testid="agent-forked-tag"
            style={{ fontFamily: mono, fontSize: 10, fontWeight: 600, color: 'var(--accent)' }}
          >
            {tr('ws.vbp.strip_forked', { name: p.forkedScenarioName })}
          </span>
        ) : null}
        {canFork ? (
          <button
            type="button"
            className={flat ? 'btn sm' : (bare ? 'dk-btn sm' : 'btn sm ghost')}
            data-testid="agent-fork-whatif"
            data-feature="SDV21"
            title={tr('ws.vbp.fork_whatif_tip')}
            onClick={() => onForkWhatIf?.(p.t)}
          >
            {tr('ws.vbp.fork_whatif_btn')}
          </button>
        ) : null}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(88px, 1fr))', gap: 6 }}>
        <div style={{ padding: '2px 4px', background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 4 }}>
          <div style={{ fontFamily: mono, fontSize: 8.5, color: 'var(--muted)' }}>{tr('ws.vbp.strip_dfin')}</div>
          <div data-testid="agent-value-delta-fin" style={{ fontFamily: mono, fontSize: 11, fontWeight: 700, color: finColor }}>
            {fmtSignedNum(vm.deltaFinishWd, 'd')}
          </div>
        </div>
        <div style={{ padding: '2px 4px', background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 4 }}>
          <div style={{ fontFamily: mono, fontSize: 8.5, color: 'var(--muted)' }}>{tr('ws.vbp.strip_dev')}</div>
          <div data-testid="agent-value-delta-ev" style={{ fontFamily: mono, fontSize: 11, fontWeight: 700, color: evColor }}>
            {fmtSignedMoney(vm.deltaEV)}
          </div>
        </div>
        <div style={{ padding: '2px 4px', background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 4 }}>
          <div style={{ fontFamily: mono, fontSize: 8.5, color: 'var(--muted)' }}>{tr('ws.vbp.strip_dptgt')}</div>
          <div data-testid="agent-value-delta-ptgt" style={{ fontFamily: mono, fontSize: 11, fontWeight: 700, color: ptColor }}>
            {fmtSignedNum(vm.deltaPTarget, '%')}
          </div>
        </div>
        <div style={{ padding: '2px 4px', background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 4 }}>
          <div style={{ fontFamily: mono, fontSize: 8.5, color: 'var(--muted)' }}>{tr('ws.vbp.strip_dbuf')}</div>
          <div data-testid="agent-value-delta-buf" style={{ fontFamily: mono, fontSize: 11, fontWeight: 700, color: bufColor }}>
            {fmtSignedNum(vm.deltaBufferPct, '%')}
          </div>
        </div>
        <div style={{ padding: '2px 4px', background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 4 }}>
          <div style={{ fontFamily: mono, fontSize: 8.5, color: 'var(--muted)' }}>{tr('ws.vbp.strip_top_pdrag')}</div>
          <div data-testid="agent-value-top-pdrag" style={{ fontFamily: mono, fontSize: 10.5, fontWeight: 600, color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {vm.topPDrag || '—'}
          </div>
        </div>
      </div>
    </div>
  );
}
