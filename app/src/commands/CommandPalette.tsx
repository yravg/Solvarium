import React, { useEffect, useMemo, useRef, useState } from 'react';
import './command-palette.css';
import { ALIASES } from '../workspace/logic/paletteAliases.ts';
import {
  COMMAND_CATEGORIES,
  COMMAND_REGISTRY,
  buildCommandContext,
  fuzzyScoreText,
  getRecentCommands,
  recordRecentCommand,
  searchCommands,
} from './registry.ts';
import type {
  CommandAppLike,
  CommandCategory,
  CommandDef,
  LegacyWorkspaceCommand,
} from './types.ts';

export interface CommandPaletteProps {
  app: CommandAppLike | null;
  mode?: 'full' | 'simple';
  cmds?: LegacyWorkspaceCommand[] | null;
  keymap?: unknown;
  platform?: string;
  stateOf?: (cmd: LegacyWorkspaceCommand, app: unknown) => { ok: boolean; reason?: string };
  effectiveKeys?: (cmd: LegacyWorkspaceCommand, keymap: unknown) => string[];
  formatCombo?: (combo: string, platform?: string) => string;
  searchLegacy?: (cmds: LegacyWorkspaceCommand[], q: string, platform?: string, project?: unknown) => Array<{ cmd: LegacyWorkspaceCommand; head?: string }>;
  onClose: () => void;
}

interface MergedRow {
  id: string;
  rowTestId: string;
  title: string;
  category: string;
  shortcut?: string;
  matchedAlias?: string;
  section?: string;
  ok: boolean;
  reason?: string;
  lock?: { tag: string; tip: string } | null;
  score: number;
  run: () => void;
}

const SUGGESTED_LEGACY_IDS = ['goto', 'find', 'cpm', 'level', 'save-version', 'hotkeys', 'focus-mode', 'undo'];
const SUGGESTED_TYPED_IDS = [
  'sched:cpm',
  'analysis:float-paths',
  'gantt:split-task',
  'sched:level',
  'analysis:dcma',
  'file:import',
  'scenarios:workbench',
  'screen:F209',
];

function HighlightText({ text, query }: { text: string; query: string }): React.ReactElement {
  const q = query.trim().toLowerCase().split(/\s+/)[0] || '';
  if (!q) return <>{text}</>;
  const idx = text.toLowerCase().indexOf(q);
  if (idx < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="cmdp-mark">{text.slice(idx, idx + q.length)}</mark>
      {text.slice(idx + q.length)}
    </>
  );
}

export default function CommandPalette({
  app,
  mode = 'full',
  cmds,
  keymap,
  platform = 'mac',
  stateOf,
  effectiveKeys,
  formatCombo,
  searchLegacy,
  onClose,
}: CommandPaletteProps): React.ReactElement {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<CommandCategory | 'All'>('All');
  const [activeIdx, setActiveIdx] = useState(0);
  const [flash, setFlash] = useState('');
  const [recentIds, setRecentIds] = useState<string[]>(() => getRecentCommands());
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const ctx = useMemo(() => buildCommandContext(app, mode), [app, mode]);
  const role = (app && typeof app.wsRole === 'function' ? app.wsRole() : 'planner') || 'planner';

  const typedByLegacyId = useMemo(() => {
    const map = new Map<string, CommandDef>();
    for (const c of COMMAND_REGISTRY) {
      if (c.legacyId) map.set(c.legacyId, c);
    }
    return map;
  }, []);

  const rows = useMemo<MergedRow[]>(() => {
    const q = query.trim();
    const legacyList = Array.isArray(cmds) ? cmds : [];
    const legacyById = new Map<string, LegacyWorkspaceCommand>();
    for (const lc of legacyList) legacyById.set(lc.id, lc);

    const makeTypedRow = (
      cmd: CommandDef,
      score: number,
      section?: string,
      matchedAlias?: string,
    ): MergedRow => {
      const linkedLegacy = cmd.legacyId ? legacyById.get(cmd.legacyId) : undefined;
      if (linkedLegacy) {
        const st = stateOf ? stateOf(linkedLegacy, app) : { ok: true };
        const keys = effectiveKeys ? effectiveKeys(linkedLegacy, keymap) : [];
        const sc = keys[0] ? (formatCombo ? formatCombo(keys[0], platform) : keys[0]) : cmd.shortcut;
        return {
          id: linkedLegacy.id,
          rowTestId: linkedLegacy.id,
          title: linkedLegacy.label || cmd.title,
          category: cmd.category,
          shortcut: sc,
          matchedAlias,
          section,
          ok: st.ok,
          reason: st.reason,
          lock: linkedLegacy.lock || null,
          score,
          run: () => {
            recordRecentCommand(cmd.id);
            setRecentIds(getRecentCommands());
            if (linkedLegacy.run) linkedLegacy.run(app);
            else cmd.execute(ctx);
          },
        };
      }
      const st = cmd.when ? cmd.when(ctx) : { ok: true };
      return {
        id: cmd.id,
        rowTestId: cmd.id,
        title: cmd.title,
        category: cmd.category,
        shortcut: cmd.shortcut,
        matchedAlias,
        section,
        ok: st.ok,
        reason: st.reason,
        score,
        run: () => {
          recordRecentCommand(cmd.id);
          setRecentIds(getRecentCommands());
          cmd.execute(ctx);
        },
      };
    };

    const makeLegacyRow = (lc: LegacyWorkspaceCommand, score: number, section?: string): MergedRow => {
      const enriched = typedByLegacyId.get(lc.id);
      const st = stateOf ? stateOf(lc, app) : { ok: true };
      const keys = effectiveKeys ? effectiveKeys(lc, keymap) : [];
      const sc = keys[0] ? (formatCombo ? formatCombo(keys[0], platform) : keys[0]) : enriched?.shortcut;
      return {
        id: lc.id,
        rowTestId: lc.id,
        title: lc.label,
        category: enriched ? enriched.category : lc.groupLabel || 'Workspace',
        shortcut: sc,
        section,
        ok: st.ok,
        reason: st.reason,
        lock: lc.lock || null,
        score,
        run: () => {
          recordRecentCommand(enriched ? enriched.id : lc.id);
          setRecentIds(getRecentCommands());
          if (lc.run) lc.run(app);
        },
      };
    };

    if (!q) {
      const out: MergedRow[] = [];
      const seen = new Set<string>();

      const pushUnique = (row: MergedRow) => {
        if (seen.has(row.id)) return;
        seen.add(row.id);
        out.push(row);
      };

      if (category === 'All') {
        for (const rid of recentIds) {
          const typed = COMMAND_REGISTRY.find((c) => c.id === rid || c.legacyId === rid);
          if (typed) {
            pushUnique(makeTypedRow(typed, 900, 'Recent'));
            continue;
          }
          const leg = legacyById.get(rid);
          if (leg) pushUnique(makeLegacyRow(leg, 900, 'Recent'));
        }
        const wsRecent = app && typeof app.wsRecent === 'function' ? app.wsRecent() : [];
        for (const fid of wsRecent.slice(0, 5)) {
          const leg = legacyById.get('open:' + fid);
          if (leg) pushUnique(makeLegacyRow(leg, 850, 'Recent'));
        }
        for (const tid of SUGGESTED_TYPED_IDS) {
          const typed = COMMAND_REGISTRY.find((c) => c.id === tid);
          if (typed) pushUnique(makeTypedRow(typed, 700, 'Suggested'));
        }
        for (const lid of SUGGESTED_LEGACY_IDS) {
          const leg = legacyById.get(lid);
          if (leg) pushUnique(makeLegacyRow(leg, 650, 'Suggested'));
        }
        return out.slice(0, 40);
      }

      const filtered = COMMAND_REGISTRY.filter((c) => c.category === category);
      for (const cmd of filtered) {
        pushUnique(makeTypedRow(cmd, 500, category));
      }
      return out.slice(0, 60);
    }

    const byId = new Map<string, MergedRow>();
    const typedHits = searchCommands(q, COMMAND_REGISTRY, category, 60);
    for (const hit of typedHits) {
      const row = makeTypedRow(hit.command, hit.score, undefined, hit.matchedAlias);
      const existing = byId.get(row.id);
      if (!existing || row.score > existing.score) {
        byId.set(row.id, row);
      }
    }

    if (legacyList.length > 0 && category === 'All') {
      const ql = q.toLowerCase();
      const plannerCommand = ALIASES.find(group => group.terms.includes(ql))?.ids.find(id => legacyById.has(id));
      const legMatches: Array<{ cmd: LegacyWorkspaceCommand; head?: string }> = searchLegacy
        ? searchLegacy(legacyList, q, platform, app?.project)
        : legacyList
            .map((lc) => ({ cmd: lc, sc: Math.max(fuzzyScoreText(lc.label, q), fuzzyScoreText(lc.id, q)) }))
            .filter((x) => x.sc > 0)
            .sort((a, b) => b.sc - a.sc)
            .slice(0, 50)
            .map((x) => ({ cmd: x.cmd, head: undefined }));

      legMatches.forEach((entry, rank) => {
        const lc = entry.cmd;
        const isExactOpenId = lc.id.toLowerCase() === 'open:' + ql || lc.id.toLowerCase() === ql;
        const legScore = isExactOpenId ? 10500 : lc.id === plannerCommand ? 1050 : Math.max(200, 950 - rank * 12);
        const existing = byId.get(lc.id);
        if (existing) {
          if (legScore > existing.score) existing.score = legScore;
        } else {
          byId.set(lc.id, makeLegacyRow(lc, legScore, entry.head));
        }
      });
    }

    return [...byId.values()]
      .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title))
      .slice(0, 60);
  }, [query, category, cmds, app, ctx, keymap, platform, stateOf, effectiveKeys, formatCombo, searchLegacy, recentIds, typedByLegacyId]);

  const resetSelection = () => {
    setActiveIdx(0);
    setFlash('');
  };

  useEffect(() => {
    const el = listRef.current?.querySelector('[data-at="1"]');
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIdx, rows]);

  const executeRow = (row: MergedRow | undefined) => {
    if (!row) return;
    if (!row.ok) {
      setFlash(row.reason || 'Command is currently unavailable');
      return;
    }
    onClose();
    setTimeout(() => {
      row.run();
    }, 0);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((i) => Math.min(Math.max(0, rows.length - 1), i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((i) => Math.max(0, i - 1));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActiveIdx(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setActiveIdx(Math.max(0, rows.length - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      executeRow(rows[activeIdx]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    }
  };

  const totalCount = Math.max(COMMAND_REGISTRY.length, Array.isArray(cmds) ? cmds.length : COMMAND_REGISTRY.length);
  let lastSection = '';

  return (
    <div
      className="wq-scrim cmdp-scrim"
      data-testid="wq-palette-scrim"
      data-cmd-palette="typed-v1"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="wq-pal cmdp-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Command Palette"
        data-testid="wq-palette"
        onKeyDown={onKeyDown}
      >
        <div className="wq-pal-top cmdp-top">
          <span className="wq-pal-ico cmdp-ico" aria-hidden="true">&#8984;</span>
          <input
            ref={inputRef}
            className="cmdp-input"
            value={query}
            onChange={(e) => { setQuery(e.target.value); resetSelection(); }}
            placeholder="Search commands, F-screens, or P6 / MS Project / Spider terms..."
            aria-label="Search commands"
            data-testid="wq-palette-input"
            role="combobox"
            aria-expanded="true"
            aria-controls="wq-pal-list"
            aria-activedescendant={rows[activeIdx] ? 'wq-pal-' + activeIdx : undefined}
          />
          <span className="wq-pal-role cmdp-role" data-testid="wq-palette-role">{role}</span>
          <kbd className="cmdp-kbd">Esc</kbd>
        </div>

        <div className="cmdp-cats" role="tablist" aria-label="Command categories" data-testid="cmd-palette-cats">
          {(['All', ...COMMAND_CATEGORIES] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={category === cat}
              data-testid={'cmd-cat-' + cat.toLowerCase()}
              className={'cmdp-cat' + (category === cat ? ' on' : '')}
              onClick={() => { if (cat !== category) { setCategory(cat); resetSelection(); } }}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="wq-pal-list cmdp-list" id="wq-pal-list" role="listbox" ref={listRef} data-testid="wq-palette-list">
          {rows.length === 0 ? (
            <div className="wq-pal-empty cmdp-empty" data-testid="wq-palette-none">
              No matching commands for &ldquo;{query}&rdquo;
            </div>
          ) : null}
          {rows.map((row, idx) => {
            const showHead = row.section && row.section !== lastSection ? row.section : null;
            if (row.section) lastSection = row.section;
            const active = idx === activeIdx;
            return (
              <React.Fragment key={row.id}>
                {showHead ? <div className="wq-pal-head cmdp-head">{showHead}</div> : null}
                <div
                  id={'wq-pal-' + idx}
                  role="option"
                  aria-selected={active ? 'true' : 'false'}
                  aria-disabled={row.ok ? undefined : 'true'}
                  data-at={active ? '1' : '0'}
                  data-testid={'wq-pal-row-' + row.rowTestId}
                  data-cmd-id={row.id}
                  className={'wq-pal-row cmdp-row' + (active ? ' at' : '') + (row.ok ? '' : ' off')}
                  onMouseMove={() => setActiveIdx(idx)}
                  onClick={() => executeRow(row)}
                >
                  <span className="nm cmdp-title">
                    <HighlightText text={row.title} query={query} />
                  </span>
                  {row.matchedAlias ? (
                    <span className="cmdp-alias" data-testid="cmd-pal-alias" title={'Matched alias: ' + row.matchedAlias}>
                      {row.matchedAlias}
                    </span>
                  ) : null}
                  <span className="path cmdp-path">{row.category}</span>
                  <span className="sp cmdp-sp" />
                  {row.lock ? (
                    <span className="lockw cmdp-lock" data-testid={'wq-pal-lock-' + row.rowTestId} title={row.lock.tip}>
                      {row.lock.tag}
                    </span>
                  ) : null}
                  {!row.ok ? (
                    <span className="why cmdp-why" data-testid={'wq-pal-why-' + row.rowTestId}>
                      {row.reason}
                    </span>
                  ) : null}
                  {row.shortcut ? <kbd className="cmdp-kbd">{row.shortcut}</kbd> : null}
                </div>
              </React.Fragment>
            );
          })}
        </div>

        <div className="wq-pal-foot cmdp-foot">
          <span><kbd className="cmdp-kbd">&#8593;</kbd><kbd className="cmdp-kbd">&#8595;</kbd> Move</span>
          <span><kbd className="cmdp-kbd">Enter</kbd> Run</span>
          <span><kbd className="cmdp-kbd">Esc</kbd> Close</span>
          <span className="sp cmdp-sp" />
          {flash ? <span className="flash cmdp-flash" role="status" data-testid="wq-palette-flash">{flash}</span> : null}
          <span data-testid="wq-palette-count">
            {query.trim() ? `${rows.length} of ${totalCount}` : `${totalCount} commands`}
          </span>
        </div>
      </div>
    </div>
  );
}
