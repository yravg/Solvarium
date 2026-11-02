// Conflict Radar, template 1: affectUI's Conflict Radar (clean style), ported one to one.
// Files down the side, one column per agent: a bar where an agent changed a file, linked bars where two
// agents touched the same lines. Pick whose change to keep per conflict; Merge opens once all are settled.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

export type RadarAgent = { id: string; name: string; model?: string; avatar?: ReactNode; status?: "running" | "done" };
export type RadarEdit = { agentId: string; lines: [number, number]; summary?: string; active?: boolean };
export type RadarFile = { path: string; edits: RadarEdit[] };
export type ConflictRadarProps = {
  agents: RadarAgent[];
  files: RadarFile[];
  title?: string;
  resolved?: Record<string, string>;
  onResolve?: (path: string, agentId: string) => void;
  onMerge?: () => void;
  className?: string;
};

type Role = "edit" | "conflict" | "kept" | "lost" | "none";

/** Agents whose edits of one file overlap, and the line range they share. */
const overlap = (file: RadarFile) => {
  const agents = new Set<string>();
  let from = Infinity;
  let to = -Infinity;
  file.edits.forEach((a, i) =>
    file.edits.slice(i + 1).forEach((b) => {
      if (a.agentId === b.agentId || a.lines[0] > b.lines[1] || b.lines[0] > a.lines[1]) return;
      agents.add(a.agentId).add(b.agentId);
      from = Math.min(from, a.lines[0], b.lines[0]);
      to = Math.max(to, a.lines[1], b.lines[1]);
    }),
  );
  return agents.size ? { agents: [...agents], from, to } : null;
};
const SUFFIX = /^(jr|sr|ii|iii|iv)\.?$/i;
const initials = (name: string) => {
  const words = name.trim().split(/\s+/).filter((w) => /^\p{L}/u.test(w) && !SUFFIX.test(w));
  return (
    (words.length > 1 ? [words[0], words[words.length - 1]] : words).map((w) => Array.from(w)[0]).join("").toUpperCase() ||
    Array.from(name.trim())[0] ||
    "?"
  );
};
const ROLE_LABEL: Record<string, string> = { edit: "Changed", conflict: "Conflict", kept: "Kept", lost: "Left out" };
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const splitPath = (path: string) => {
  const cut = path.lastIndexOf("/") + 1;
  return [path.slice(0, cut), path.slice(cut)];
};

const RadarIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <circle cx="8" cy="8" r="6.4" stroke="currentColor" strokeWidth="1.3" opacity="0.45" />
    <circle cx="8" cy="8" r="3.3" stroke="currentColor" strokeWidth="1.3" opacity="0.7" />
    <path d="M8 8 12.6 3.4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    <circle cx="11.2" cy="10.6" r="1.3" fill="currentColor" />
  </svg>
);
const CheckIcon = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
    <path d="m2.8 6.3 2.1 2.1 4.3-4.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const Legend = ({ place }: { place: "head" | "foot" }) => (
  <span className="ui-crc__legend" data-place={place} aria-hidden="true">
    {[
      ["edit", "Changed"],
      ["conflict", "Conflict"],
      ["kept", "Kept"],
    ].map(([role, label]) => (
      <span key={role}>
        <span className="ui-crc__bar-s" data-role={role} data-key="" />
        {label}
      </span>
    ))}
  </span>
);
const Avatar = ({ agent }: { agent?: RadarAgent }) => (
  <span className="ui-crc__avatar" data-logo={agent?.avatar ? "" : undefined}>
    {agent?.avatar ?? initials(agent?.name ?? "?")}
  </span>
);

export function ConflictRadar({ agents, files, title = "Parallel work", resolved, onResolve, onMerge, className }: ConflictRadarProps) {
  const [ownResolved, setOwnResolved] = useState<Record<string, string>>({});
  const picks = resolved ?? ownResolved;
  const [focus, setFocus] = useState<string | null>(null);
  const focusTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(focusTimer.current), []);

  const rows = files.map((file) => {
    const conflict = overlap(file);
    const pick = conflict && conflict.agents.includes(picks[file.path]) ? picks[file.path] : undefined;
    return { file, conflict, pick, state: conflict ? (pick ? "settled" : "conflict") : "clean" };
  });
  const open = rows.filter((r) => r.state === "conflict");
  const withConflict = rows.filter((r) => r.conflict);
  // The panel shows the clicked conflict, else the first open one, else the last settled one.
  const shown = rows.find((r) => r.conflict && r.file.path === focus) ?? open[0] ?? withConflict[withConflict.length - 1];
  const agentOf = (id: string) => agents.find((a) => a.id === id);
  const running = agents.filter((a) => (a.status ?? "running") === "running").length;
  const branches = agents.filter((a) => files.some((f) => f.edits.some((e) => e.agentId === a.id))).length;
  const ready = open.length === 0 && running === 0 && branches > 0;
  const resolve = (path: string, agentId: string) => {
    if (resolved === undefined) setOwnResolved((r) => ({ ...r, [path]: agentId }));
    onResolve?.(path, agentId);
    setFocus(path);
    window.clearTimeout(focusTimer.current);
    focusTimer.current = window.setTimeout(() => setFocus(null), 700);
  };

  return (
    <div className={["ui-crc", className].filter(Boolean).join(" ")}>
      <style href="ui-conflict-radar-clean" precedence="default">{CSS}</style>
      <div className="ui-crc__card" style={{ "--ui-crc-n": agents.length } as CSSProperties}>
        <header className="ui-crc__bar">
          <span className="ui-crc__radar">
            <RadarIcon />
          </span>
          <span className="ui-crc__title">{title}</span>
          <button type="button" className="ui-crc__merge" data-ready={ready || undefined} disabled={!ready} onClick={onMerge}>
            <span key={ready ? "ready" : open.length ? `open${open.length}` : "wait"}>
              {open.length
                ? `${plural(open.length, "conflict")} to settle`
                : running
                  ? `Waiting for ${plural(running, "agent")}`
                  : branches
                    ? `Merge ${plural(branches, "branch", "branches")}`
                    : "Nothing to merge"}
            </span>
          </button>
        </header>
        <div className="ui-crc__grid" role="table" aria-label="Files by agent">
          <div className="ui-crc__row" data-head="" role="row">
            <span className="ui-crc__file" role="columnheader">
              <span className="ui-crc__sr">File</span>
              <Legend place="head" />
            </span>
            <span className="ui-crc__cells">
              {agents.map((agent, n) => {
                const working = (agent.status ?? "running") === "running";
                const mine = rows.filter((r) => r.file.edits.some((e) => e.agentId === agent.id));
                const kpis: [string, number][] = [
                  ["files", mine.length],
                  ["conflicts", mine.filter((r) => r.state === "conflict" && r.conflict!.agents.includes(agent.id)).length],
                  ["kept", mine.filter((r) => r.pick === agent.id).length],
                ];
                const words: Record<string, [string, string]> = { files: ["File", "Files"], conflicts: ["Conflict", "Conflicts"], kept: ["Kept", "Kept"] };
                return (
                  <span key={agent.id} className="ui-crc__head" role="columnheader" data-status={working ? "running" : "done"} data-last={n === agents.length - 1 || undefined}>
                    <Avatar agent={agent} />
                    <span className="ui-crc__hname" title={agent.name}>{agent.name}</span>
                    <span className="ui-crc__sr">{working ? ", working" : ", done"}</span>
                    <span className="ui-crc__kpi" aria-hidden="true">
                      <span className="ui-crc__kpitop">
                        <Avatar agent={agent} />
                        <b>{agent.name}</b>
                        <span className="ui-crc__kpistate">{working ? "Working" : "Done"}</span>
                      </span>
                      {agent.model && <span className="ui-crc__kpimodel">{agent.model}</span>}
                      <span className="ui-crc__kpis">
                        {kpis.map(([key, value]) => (
                          <span key={key} data-kpi={key} data-zero={value === 0 || undefined}>
                            <b>{value}</b>
                            {words[key][value === 1 ? 0 : 1]}
                          </span>
                        ))}
                      </span>
                    </span>
                  </span>
                );
              })}
            </span>
          </div>
          {rows.map(({ file, conflict, pick, state }, i) => {
            const [dir, name] = splitPath(file.path);
            const columns = conflict ? conflict.agents.map((id) => agents.findIndex((a) => a.id === id)).filter((c) => c >= 0) : [];
            const cells = (
              <>
                <span className="ui-crc__file" role="cell">
                  <span className="ui-crc__dot" data-state={state} aria-hidden="true" />
                  <span className="ui-crc__sr">{state === "conflict" ? "Conflict: " : state === "settled" ? "Settled: " : ""}</span>
                  <span className="ui-crc__path" title={file.path}>
                    <span className="ui-crc__dir">{dir}</span>
                    <span className="ui-crc__fname">{name}</span>
                  </span>
                </span>
                <span className="ui-crc__cells">
                  {columns.length > 1 && (
                    <span key={conflict!.agents.join()} className="ui-crc__link" style={{ "--a": Math.min(...columns), "--b": Math.max(...columns) } as CSSProperties} aria-hidden="true" />
                  )}
                  {agents.map((agent, n) => {
                    const edit = file.edits.find((e) => e.agentId === agent.id);
                    const involved = conflict?.agents.includes(agent.id);
                    const role: Role = edit ? (pick && involved ? (pick === agent.id ? "kept" : "lost") : involved ? "conflict" : "edit") : "none";
                    const active = edit?.active && !pick;
                    const others = involved && !pick ? conflict!.agents.filter((id) => id !== agent.id).map((id) => agentOf(id)?.name ?? id) : [];
                    return (
                      <span key={agent.id} className="ui-crc__cell" role="cell" data-last={n === agents.length - 1 || undefined}>
                        <span className="ui-crc__bar-s" data-role={role} data-active={active || undefined} />
                        {edit && (
                          <span className="ui-crc__tip" data-role={role}>
                            <span className="ui-crc__tiptop">
                              <b>{agent.name}</b>
                              <span className="ui-crc__tipstate">{active ? "Writing…" : ROLE_LABEL[role]}</span>
                            </span>
                            <span className="ui-crc__tipmeta">
                              {"Lines "}
                              {edit.lines[0]}
                              {"–"}
                              {edit.lines[1]}
                              {others.length > 0 && ` · overlaps ${others.join(", ")}`}
                            </span>
                          </span>
                        )}
                      </span>
                    );
                  })}
                </span>
              </>
            );
            return conflict ? (
              <button
                key={file.path}
                type="button"
                role="row"
                className="ui-crc__row"
                data-state={state}
                data-alt={i % 2 == 1 || undefined}
                aria-pressed={shown?.file.path === file.path}
                onClick={() => setFocus(file.path)}
              >
                {cells}
              </button>
            ) : (
              <div key={file.path} role="row" className="ui-crc__row" data-state={state} data-alt={i % 2 == 1 || undefined}>
                {cells}
              </div>
            );
          })}
          <Legend place="foot" />
        </div>
        <section className="ui-crc__pick" aria-live="polite">
          {shown?.conflict ? (
            <>
              <div key={shown.file.path} className="ui-crc__phead">
                <span className="ui-crc__ptitle">{shown.state === "settled" ? "Settled" : "Pick a way"}</span>
                <span className="ui-crc__where">
                  {splitPath(shown.file.path)[1]}
                  {" · lines "}
                  {shown.conflict.from}
                  {"–"}
                  {shown.conflict.to}
                </span>
              </div>
              <div key={`${shown.file.path}-ways`} className="ui-crc__ways" role="radiogroup" aria-label={`Ways to settle ${shown.file.path}`}>
                {shown.conflict.agents.map((id) => {
                  const agent = agentOf(id);
                  const edit = shown.file.edits.find((e) => e.agentId === id);
                  const kept = shown.pick === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      role="radio"
                      aria-checked={kept}
                      className="ui-crc__way"
                      data-lost={(shown.pick && !kept) || undefined}
                      onClick={() => resolve(shown.file.path, id)}
                    >
                      <span className="ui-crc__wtop">
                        <Avatar agent={agent} />
                        <span className="ui-crc__wname" title={agent?.name ?? id}>{agent?.name ?? id}</span>
                        {kept && (
                          <span className="ui-crc__kept">
                            <CheckIcon />
                            {" Kept"}
                          </span>
                        )}
                      </span>
                      <span className="ui-crc__summary">{edit?.summary ?? (edit ? `Changes lines ${edit.lines[0]}–${edit.lines[1]}` : "")}</span>
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="ui-crc__calm">
              {running ? `Watching ${plural(running, "agent")} for overlaps` : branches ? "No overlaps – the branches merge cleanly" : "No changes yet"}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

const CSS = `
.ui-crc{--ui-crc-card: #ffffff;--ui-crc-strong: #000000;--ui-crc-ink: rgba(0, 0, 0, 0.88);--ui-crc-text: rgba(0, 0, 0, 0.61);--ui-crc-muted: rgba(0, 0, 0, 0.45);--ui-crc-faint: rgba(0, 0, 0, 0.27);--ui-crc-line: rgba(0, 0, 0, 0.06);--ui-crc-fill: rgba(0, 0, 0, 0.06);--ui-crc-hover: rgba(0, 0, 0, 0.025);--ui-crc-select: rgba(0, 0, 0, 0.04);--ui-crc-zebra: rgba(0, 0, 0, 0.011);--ui-crc-pressed: rgba(0, 0, 0, 0.055);--ui-crc-edit-bg: rgba(0, 96, 226, 0.12);--ui-crc-edit-edge: rgba(0, 96, 226, 0.32);--ui-crc-hit-bg: rgba(204, 78, 0, 0.22);--ui-crc-hit-edge: rgba(204, 78, 0, 0.6);--ui-crc-hit: #cc4e00;--ui-crc-hit-row: rgba(204, 78, 0, 0.06);--ui-crc-ok-bg: rgba(31, 138, 76, 0.2);--ui-crc-ok-edge: rgba(31, 138, 76, 0.4);--ui-crc-ok: #1f8a4c;--ui-crc-ok-tag: #2ea866;--ui-crc-ok-tag-bg: rgba(46, 168, 102, 0.1);--ui-crc-focus: rgba(0, 96, 226, 0.35);--ui-crc-chip: rgba(0, 0, 0, 0.88);--ui-crc-chip-ink: #fcfcfc;--ui-crc-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.06), 0 1px 1px -1px rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.05);--ui-crc-pop: 0 0 0 0.5px rgba(0, 0, 0, 0.08), 0 4px 12px -2px rgba(0, 0, 0, 0.12), 0 1px 3px rgba(0, 0, 0, 0.06);--ui-crc-edit-ink: rgba(0, 72, 170, 0.9);--ui-crc-ease: cubic-bezier(0.22, 1, 0.36, 1);position: relative;box-sizing: border-box;width: 100%;max-width: 560px;container: ui-crc / inline-size;font-family: "Inter", "InterVariable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;font-size: 13px;font-weight: 400;line-height: 20px;color: var(--ui-crc-text);text-align: left;-webkit-font-smoothing: antialiased}
.ui-crc *, .ui-crc *::before, .ui-crc *::after{box-sizing: border-box}
:where(.ui-crc) button{margin: 0;padding: 0;border: 0;background: none;font: inherit;color: inherit;text-align: inherit;cursor: pointer;-webkit-tap-highlight-color: transparent}
.ui-crc button:focus-visible{outline: 2px solid var(--ui-crc-focus);outline-offset: -2px}
.ui-crc svg{display: block;flex: none}
.ui-crc__sr{position: absolute;width: 1px;height: 1px;overflow: hidden;clip-path: inset(50%);white-space: nowrap}
.ui-crc__card{--ui-crc-col: 104px;--ui-crc-file: 216px;border-radius: 10px;background: var(--ui-crc-card);box-shadow: var(--ui-crc-shadow);overflow: hidden}
.ui-crc__bar{display: flex;align-items: center;gap: 10px;min-width: 0;height: 52px;padding: 0 12px 0 16px;border-bottom: 0.5px solid var(--ui-crc-line)}
.ui-crc__radar{display: grid;flex: none;place-items: center;width: 16px;color: rgba(0, 96, 226, 0.765)}
.ui-crc__title{flex: 1;min-width: 0;overflow: hidden;font-weight: 500;color: var(--ui-crc-strong);white-space: nowrap;text-overflow: ellipsis}
.ui-crc__merge{flex: none;height: 24px;padding: 0 8px;border-radius: 6px;font-size: 12px;line-height: 16px;background: var(--ui-crc-card);box-shadow: var(--ui-crc-shadow);font-weight: 500;color: var(--ui-crc-muted);white-space: nowrap;transition: background-color 240ms ease, color 240ms ease, box-shadow 240ms ease}
.ui-crc__merge > span{display: block;animation: ui-crc-swap 320ms var(--ui-crc-ease)}
.ui-crc__merge:disabled{cursor: default}
.ui-crc__merge[data-ready]{background: var(--ui-crc-chip);box-shadow: none;color: var(--ui-crc-chip-ink)}
.ui-crc__merge[data-ready]:hover{opacity: 0.9}
.ui-crc__grid{display: grid}
.ui-crc__row{display: grid;grid-template-columns: minmax(var(--ui-crc-file), 1fr) minmax(0, calc(var(--ui-crc-n) * var(--ui-crc-col)));align-items: center;width: 100%;height: 36px;border-top: 0.5px solid var(--ui-crc-line);transition: background-color 160ms ease}
.ui-crc__row[data-head]{height: 32px;border-top: 0}
.ui-crc__row[data-alt]{background: var(--ui-crc-zebra)}
button.ui-crc__row:hover{background: var(--ui-crc-select)}
button.ui-crc__row[aria-pressed="true"]{background: var(--ui-crc-pressed)}
button.ui-crc__row[aria-pressed="true"][data-state="conflict"]{background: var(--ui-crc-hit-row)}
.ui-crc__file{display: flex;align-items: center;gap: 10px;min-width: 0;height: 100%;padding: 0 12px 0 16px}
.ui-crc__dot{flex: none;width: 6px;height: 6px;border-radius: 50%;background: var(--ui-crc-fill);transition: background-color 300ms ease}
.ui-crc__dot[data-state="conflict"]{background: var(--ui-crc-hit)}
.ui-crc__dot[data-state="settled"]{background: var(--ui-crc-ok)}
.ui-crc__path{display: flex;min-width: 0;color: var(--ui-crc-ink);white-space: nowrap}
.ui-crc__dir, .ui-crc__fname{min-width: 0;overflow: hidden;text-overflow: ellipsis}
.ui-crc__dir{flex: 0 1000 auto}
.ui-crc__fname{flex: 0 1 auto}
.ui-crc__dir{color: var(--ui-crc-faint)}
.ui-crc__row[data-state="clean"] .ui-crc__path{color: var(--ui-crc-text)}
.ui-crc__cells{position: relative;display: grid;grid-template-columns: repeat(var(--ui-crc-n), minmax(0, 1fr));align-items: center;height: 100%}
.ui-crc__cells > :is(.ui-crc__head, .ui-crc__cell){height: 100%;border-left: 0.5px solid var(--ui-crc-line)}
.ui-crc__head{display: flex;align-items: center;justify-content: center;gap: 6px;min-width: 0;padding: 0 12px}
.ui-crc__hname{min-width: 0;overflow: hidden;font-size: 12px;line-height: 16px;color: var(--ui-crc-muted);white-space: nowrap;text-overflow: ellipsis}
.ui-crc__head{position: relative;cursor: default}
.ui-crc__row[data-head] .ui-crc__head{container: ui-crc-head / inline-size}
@container ui-crc-head (max-width: 72px){.ui-crc__hname{display: none}}
.ui-crc__head:hover{z-index: 4}
.ui-crc__kpi{position: absolute;top: calc(100% - 2px);left: 50%;display: grid;gap: 2px;width: 232px;padding: 10px 12px 12px;border-radius: 10px;background: var(--ui-crc-card);box-shadow: var(--ui-crc-pop);text-align: left;opacity: 0;transform: translate(-50%, -3px);pointer-events: none;transition: opacity 140ms ease, transform 180ms var(--ui-crc-ease)}
.ui-crc__head[data-last] .ui-crc__kpi{left: auto;right: 6px;transform: translateY(-3px)}
.ui-crc__head:hover .ui-crc__kpi{opacity: 1;transform: translate(-50%, 0);transition-delay: 80ms}
.ui-crc__head[data-last]:hover .ui-crc__kpi{transform: none}
.ui-crc__kpitop{display: flex;align-items: flex-start;gap: 8px;min-width: 0;font-size: 13px;line-height: 20px;color: var(--ui-crc-ink);white-space: nowrap}
.ui-crc__kpitop b{flex: 1;min-width: 0;font-weight: 500;white-space: normal}
.ui-crc__kpistate{flex: none;height: 18px;padding: 0 6px;border-radius: 5px;background: var(--ui-crc-edit-bg);font-size: 11px;font-weight: 500;line-height: 18px;color: var(--ui-crc-edit-ink)}
.ui-crc__head[data-status="done"] .ui-crc__kpistate{background: var(--ui-crc-fill);color: var(--ui-crc-text)}
.ui-crc__kpimodel{overflow: hidden;padding-left: 26px;font-size: 11px;line-height: 16px;color: var(--ui-crc-muted);white-space: nowrap;text-overflow: ellipsis}
.ui-crc__kpis{display: flex;gap: 6px;margin-top: 8px}
.ui-crc__kpis > span{display: flex;flex: 1 1 auto;align-items: baseline;justify-content: center;gap: 4px;height: 24px;padding: 0 6px;border-radius: 6px;background: var(--ui-crc-hover);box-shadow: inset 0 0 0 0.5px var(--ui-crc-line);font-size: 11px;line-height: 24px;color: var(--ui-crc-muted);white-space: nowrap}
.ui-crc__kpis b{font-size: 12px;font-weight: 500;color: var(--ui-crc-ink);font-variant-numeric: tabular-nums}
.ui-crc__kpis [data-kpi="conflicts"]:not([data-zero]) b{color: var(--ui-crc-hit)}
.ui-crc__kpis [data-kpi="kept"]:not([data-zero]) b{color: var(--ui-crc-ok-tag)}
.ui-crc__head[data-status="running"] > .ui-crc__avatar{animation: ui-crc-breathe 1400ms ease-in-out infinite alternate}
.ui-crc__avatar{display: grid;flex: none;place-items: center;width: 18px;height: 18px;overflow: hidden;border-radius: 5px;background: var(--ui-crc-fill);font-size: 9px;font-weight: 500;letter-spacing: 0.3px;color: var(--ui-crc-text)}
.ui-crc__avatar[data-logo]{background: var(--ui-crc-card);box-shadow: var(--ui-crc-shadow)}
.ui-crc__avatar > svg{width: 11px;height: 11px}
.ui-crc__cell{position: relative;z-index: 1;display: grid;place-items: center;height: 100%}
.ui-crc__bar-s{position: relative;width: 32px;height: 8px;overflow: hidden;border-radius: 4px;background: linear-gradient(var(--ui-crc-tint), var(--ui-crc-tint)) var(--ui-crc-card);box-shadow: inset 0 0 0 0.5px var(--ui-crc-edge);--ui-crc-tint: var(--ui-crc-edit-bg);--ui-crc-edge: var(--ui-crc-edit-edge);animation: ui-crc-grow 520ms var(--ui-crc-ease) both;transition: box-shadow 300ms ease, width 300ms var(--ui-crc-ease)}
.ui-crc__bar-s[data-role="none"]{width: 4px;height: 4px;border-radius: 50%;--ui-crc-tint: var(--ui-crc-fill);--ui-crc-edge: transparent;animation: none}
.ui-crc__bar-s[data-role="conflict"]{--ui-crc-tint: var(--ui-crc-hit-bg);--ui-crc-edge: var(--ui-crc-hit-edge)}
.ui-crc__bar-s[data-role="kept"]{--ui-crc-tint: var(--ui-crc-ok-bg);--ui-crc-edge: var(--ui-crc-ok-edge)}
.ui-crc__bar-s[data-role="lost"]{width: 12px;--ui-crc-tint: var(--ui-crc-fill);--ui-crc-edge: transparent}
.ui-crc__bar-s[data-active]::after{content: "";position: absolute;inset: 0 auto 0 0;width: 14px;background: linear-gradient(90deg, transparent, var(--ui-crc-card), transparent);opacity: 0.8;animation: ui-crc-sheen 1300ms linear infinite}
.ui-crc__cell:hover{z-index: 3}
.ui-crc__tip{position: absolute;bottom: calc(50% + 10px);left: 50%;display: grid;gap: 3px;width: max-content;max-width: 240px;padding: 7px 10px 8px;border-radius: 8px;background: var(--ui-crc-card);box-shadow: var(--ui-crc-pop);text-align: left;opacity: 0;transform: translate(-50%, 3px);pointer-events: none;transition: opacity 140ms ease, transform 180ms var(--ui-crc-ease)}
.ui-crc__cell[data-last] .ui-crc__tip{left: auto;right: 8px;transform: translateY(3px)}
.ui-crc__cell:hover .ui-crc__tip{opacity: 1;transform: translate(-50%, 0);transition-delay: 80ms}
.ui-crc__cell[data-last]:hover .ui-crc__tip{transform: none}
.ui-crc__tiptop{display: flex;align-items: center;gap: 8px;font-size: 12px;line-height: 16px;color: var(--ui-crc-ink);white-space: nowrap}
.ui-crc__tiptop b{min-width: 0;overflow: hidden;font-weight: 500;text-overflow: ellipsis}
.ui-crc__tipstate{flex: none}
.ui-crc__tipstate{height: 18px;margin-right: -3px;padding: 0 6px;border-radius: 5px;background: var(--ui-crc-edit-bg);font-size: 11px;font-weight: 500;line-height: 18px;color: var(--ui-crc-edit-ink)}
.ui-crc__tip[data-role="conflict"] .ui-crc__tipstate{background: var(--ui-crc-hit-bg);color: var(--ui-crc-hit)}
.ui-crc__tip[data-role="kept"] .ui-crc__tipstate{background: var(--ui-crc-ok-tag-bg);color: var(--ui-crc-ok-tag)}
.ui-crc__tip[data-role="lost"] .ui-crc__tipstate{background: var(--ui-crc-fill);color: var(--ui-crc-text)}
.ui-crc__tipmeta{font-size: 11px;line-height: 16px;color: var(--ui-crc-muted)}
.ui-crc__legend{display: flex;align-items: center;gap: 12px;min-width: 0;overflow: hidden;font-size: 11px;line-height: 16px;color: var(--ui-crc-muted);white-space: nowrap}
.ui-crc__legend > span{display: inline-flex;align-items: center;gap: 5px}
.ui-crc__bar-s[data-key]{width: 12px;height: 6px;border-radius: 3px;animation: none}
.ui-crc__legend[data-place="foot"]{display: none}
.ui-crc__link{position: absolute;top: 50%;left: calc((var(--a) + 0.5) * 100% / var(--ui-crc-n));width: calc((var(--b) - var(--a)) * 100% / var(--ui-crc-n));height: 1.5px;margin-top: -0.75px;overflow: hidden;background: var(--ui-crc-hit-edge);animation: ui-crc-draw 560ms var(--ui-crc-ease) both;transition: opacity 300ms ease}
.ui-crc__link::after{content: "";position: absolute;inset: 0 auto 0 0;width: 32px;background: linear-gradient(90deg, transparent, var(--ui-crc-hit), transparent);animation: ui-crc-run 1600ms ease-in-out infinite alternate}
.ui-crc__row[data-state="settled"] .ui-crc__link{opacity: 0}
.ui-crc__pick{height: 164px;border-top: 0.5px solid var(--ui-crc-line)}
.ui-crc__phead{display: flex;align-items: baseline;gap: 8px;min-width: 0;padding: 14px 16px 8px;animation: ui-crc-swap 320ms var(--ui-crc-ease)}
.ui-crc__ptitle{flex: none;font-weight: 500;color: var(--ui-crc-ink)}
.ui-crc__where{min-width: 0;overflow: hidden;font-size: 12px;line-height: 16px;color: var(--ui-crc-muted);white-space: nowrap;text-overflow: ellipsis}
.ui-crc__pick{display: flex;flex-direction: column}
.ui-crc__ways{display: grid;flex: 1;grid-auto-columns: minmax(120px, 1fr);grid-auto-flow: column;gap: 8px;min-height: 0;padding: 2px 12px 12px;overflow: auto;scrollbar-width: thin;animation: ui-crc-swap 360ms var(--ui-crc-ease)}
.ui-crc__way{display: flex;flex-direction: column;gap: 8px;min-width: 0;height: 104px;padding: 12px;border-radius: 8px;background: linear-gradient(var(--ui-crc-hover), var(--ui-crc-hover)) var(--ui-crc-card);box-shadow: var(--ui-crc-shadow);transition: box-shadow 200ms ease, opacity 300ms ease, background-color 160ms ease}
.ui-crc__way:hover{background: linear-gradient(var(--ui-crc-select), var(--ui-crc-select)) var(--ui-crc-card)}
.ui-crc__way[aria-checked="true"]{background: var(--ui-crc-card);cursor: default}
.ui-crc__way[data-lost]{opacity: 0.5}
.ui-crc__way[data-lost]:hover{opacity: 0.8}
.ui-crc__wtop{display: flex;align-items: center;gap: 8px;min-width: 0}
.ui-crc__wname{flex: 1;min-width: 0;overflow: hidden;font-weight: 500;color: var(--ui-crc-ink);white-space: nowrap;text-overflow: ellipsis}
.ui-crc__summary{display: -webkit-box;overflow: hidden;font-size: 12px;line-height: 18px;color: var(--ui-crc-text);-webkit-box-orient: vertical;-webkit-line-clamp: 3}
.ui-crc__kept{display: inline-flex;flex: none;align-items: center;gap: 3px;height: 18px;margin-right: -3px;padding: 0 6px 0 4px;border-radius: 5px;background: var(--ui-crc-ok-tag-bg);font-size: 11px;font-weight: 500;line-height: 18px;color: var(--ui-crc-ok-tag);animation: ui-crc-rise 380ms var(--ui-crc-ease) both}
.ui-crc__calm{display: grid;place-items: center;height: 100%;font-size: 12px;color: var(--ui-crc-muted);animation: ui-crc-swap 320ms var(--ui-crc-ease)}
@keyframes ui-crc-grow{from{clip-path: inset(0 100% 0 0 round 4px)}to{clip-path: inset(0 0 0 0 round 4px)}}
@keyframes ui-crc-draw{from{clip-path: inset(0 50% 0 50%)}to{clip-path: inset(0 0 0 0)}}
@keyframes ui-crc-run{from{transform: translateX(-32px)}to{transform: translateX(calc(var(--ui-crc-col) * 2))}}
@keyframes ui-crc-sheen{from{transform: translateX(-14px)}to{transform: translateX(40px)}}
@keyframes ui-crc-breathe{from{opacity: 0.5}to{opacity: 1}}
@keyframes ui-crc-swap{from{opacity: 0;transform: translateY(3px)}}
@keyframes ui-crc-rise{from{opacity: 0;transform: translateY(6px)}}
@container ui-crc (max-width: 440px){.ui-crc__card{--ui-crc-col: 44px;--ui-crc-file: 96px}.ui-crc__head{padding: 0 4px}.ui-crc__hname, .ui-crc__dir, .ui-crc__legend[data-place="head"]{display: none}.ui-crc__legend[data-place="foot"]{display: flex;height: 32px;padding: 0 16px;border-top: 0.5px solid var(--ui-crc-line)}.ui-crc__bar-s{width: 22px}.ui-crc__pick{height: 238px}.ui-crc__ways{grid-template-columns: minmax(0, 1fr);grid-auto-columns: auto;grid-auto-flow: row;gap: 6px}.ui-crc__way{flex: none}.ui-crc__way{gap: 2px;height: 56px;padding: 10px 12px}.ui-crc__summary{margin-left: 26px;overflow: hidden;white-space: nowrap;text-overflow: ellipsis;-webkit-line-clamp: 1;line-height: 16px;display: block}}
@media (prefers-reduced-motion: reduce){.ui-crc *, .ui-crc *::before, .ui-crc *::after{animation: none !important;transition: none !important}}
:where([data-reduce="1"]) .ui-crc *, :where([data-reduce="1"]) .ui-crc *::before, :where([data-reduce="1"]) .ui-crc *::after{animation: none !important;transition: none !important}
:where(.dark, [data-theme="dark"]) .ui-crc{--ui-crc-card: #1c1c1f;--ui-crc-strong: #ffffff;--ui-crc-ink: rgba(255, 255, 255, 0.9);--ui-crc-text: rgba(255, 255, 255, 0.62);--ui-crc-muted: rgba(255, 255, 255, 0.45);--ui-crc-faint: rgba(255, 255, 255, 0.28);--ui-crc-line: rgba(255, 255, 255, 0.08);--ui-crc-fill: rgba(255, 255, 255, 0.1);--ui-crc-hover: rgba(255, 255, 255, 0.04);--ui-crc-select: rgba(255, 255, 255, 0.06);--ui-crc-zebra: rgba(255, 255, 255, 0.016);--ui-crc-pressed: rgba(255, 255, 255, 0.08);--ui-crc-edit-bg: rgba(112, 184, 255, 0.2);--ui-crc-edit-edge: rgba(112, 184, 255, 0.5);--ui-crc-hit-bg: rgba(255, 160, 87, 0.2);--ui-crc-hit-edge: rgba(255, 160, 87, 0.55);--ui-crc-hit: #ffa057;--ui-crc-hit-row: rgba(255, 160, 87, 0.08);--ui-crc-ok-bg: rgba(84, 214, 140, 0.18);--ui-crc-ok-edge: rgba(84, 214, 140, 0.5);--ui-crc-ok: #3fbf74;--ui-crc-ok-tag: #7beaa9;--ui-crc-ok-tag-bg: rgba(84, 214, 140, 0.12);--ui-crc-focus: rgba(91, 154, 255, 0.45);--ui-crc-chip: rgba(255, 255, 255, 0.92);--ui-crc-chip-ink: #111113;--ui-crc-shadow: 0 0 0 0.5px rgba(255, 255, 255, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.4);--ui-crc-pop: 0 0 0 0.5px rgba(255, 255, 255, 0.12), 0 6px 16px -2px rgba(0, 0, 0, 0.55);--ui-crc-edit-ink: #9ccbff}
:where(.dark, [data-theme="dark"]) .ui-crc__radar{color: #70b8ff}
:where(.dark, [data-theme="dark"]) .ui-crc__bar-s[data-active]::after{background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.2), transparent)}
`;

/* Demo: three agents write their branches over 14s; two conflicts come up and get settled, then it loops. */

const ClaudeIcon = () => <svg viewBox="0 0 1200 1200" aria-hidden="true"><path fill="#D97757" d="M 233.959793 800.214905 L 468.644287 668.536987 L 472.590637 657.100647 L 468.644287 650.738403 L 457.208069 650.738403 L 417.986633 648.322144 L 283.892639 644.69812 L 167.597321 639.865845 L 54.926208 633.825623 L 26.577238 627.785339 L 3.3e-05 592.751709 L 2.73832 575.27533 L 26.577238 559.248352 L 60.724873 562.228149 L 136.187973 567.382629 L 249.422867 575.194763 L 331.570496 580.026978 L 453.261841 592.671082 L 472.590637 592.671082 L 475.328857 584.859009 L 468.724915 580.026978 L 463.570557 575.194763 L 346.389313 495.785217 L 219.543671 411.865906 L 153.100723 363.543762 L 117.181267 339.060425 L 99.060455 316.107361 L 91.248367 266.01355 L 123.865784 230.093994 L 167.677887 233.073853 L 178.872513 236.053772 L 223.248367 270.201477 L 318.040283 343.570496 L 441.825592 434.738342 L 459.946411 449.798706 L 467.194672 444.64447 L 468.080597 441.020203 L 459.946411 427.409485 L 392.617493 305.718323 L 320.778564 181.932983 L 288.80542 130.630859 L 280.348999 99.865845 C 277.369171 87.221436 275.194641 76.590698 275.194641 63.624268 L 312.322174 13.20813 L 332.8591 6.604126 L 382.389313 13.20813 L 403.248352 31.328979 L 434.013519 101.71814 L 483.865753 212.537048 L 561.181274 363.221497 L 583.812134 407.919434 L 595.892639 449.315491 L 600.40271 461.959839 L 608.214783 461.959839 L 608.214783 454.711609 L 614.577271 369.825623 L 626.335632 265.61084 L 637.771851 131.516846 L 641.718201 93.745117 L 660.402832 48.483276 L 697.530334 24.000122 L 726.52356 37.852417 L 750.362549 72 L 747.060486 94.067139 L 732.886047 186.201416 L 705.100708 330.52356 L 686.979919 427.167847 L 697.530334 427.167847 L 709.61084 415.087341 L 758.496704 350.174561 L 840.644348 247.490051 L 876.885925 206.738342 L 919.167847 161.71814 L 946.308838 140.29541 L 997.61084 140.29541 L 1035.38269 196.429626 L 1018.469849 254.416199 L 965.637634 321.422852 L 921.825562 378.201538 L 859.006714 462.765259 L 819.785278 530.41626 L 823.409424 535.812073 L 832.75177 534.92627 L 974.657776 504.724915 L 1051.328979 490.872559 L 1142.818848 475.167786 L 1184.214844 494.496582 L 1188.724854 514.147644 L 1172.456421 554.335693 L 1074.604126 578.496765 L 959.838989 601.449829 L 788.939636 641.879272 L 786.845764 643.409485 L 789.261841 646.389343 L 866.255127 653.637634 L 899.194702 655.409424 L 979.812134 655.409424 L 1129.932861 666.604187 L 1169.154419 692.537109 L 1192.671265 724.268677 L 1188.724854 748.429688 L 1128.322144 779.194641 L 1046.818848 759.865845 L 856.590759 714.604126 L 791.355774 698.335754 L 782.335693 698.335754 L 782.335693 703.731567 L 836.69812 756.885986 L 936.322205 846.845581 L 1061.073975 962.81897 L 1067.436279 991.490112 L 1051.409424 1014.120911 L 1034.496704 1011.704712 L 924.885986 929.234924 L 882.604126 892.107544 L 786.845764 811.48999 L 780.483276 811.48999 L 780.483276 819.946289 L 802.550415 852.241699 L 919.087341 1027.409424 L 925.127625 1081.127686 L 916.671204 1098.604126 L 886.469849 1109.154419 L 853.288696 1103.114136 L 785.073914 1007.355835 L 714.684631 899.516785 L 657.906067 802.872498 L 650.979858 806.81897 L 617.476624 1167.704834 L 601.771851 1186.147705 L 565.530212 1200 L 535.328857 1177.046997 L 519.302124 1139.919556 L 535.328857 1066.550537 L 554.657776 970.792053 L 570.362488 894.68457 L 584.536926 800.134277 L 592.993347 768.724976 L 592.429626 766.630859 L 585.503479 767.516968 L 514.22821 865.369263 L 405.825531 1011.865906 L 320.053711 1103.677979 L 299.516815 1111.812256 L 263.919525 1093.369263 L 267.221497 1060.429688 L 287.114136 1031.114136 L 405.825531 880.107361 L 477.422913 786.52356 L 523.651062 732.483276 L 523.328918 724.671265 L 520.590698 724.671265 L 205.288605 929.395935 L 149.154434 936.644409 L 124.993355 914.01355 L 127.973183 876.885986 L 139.409409 864.80542 L 234.201385 799.570435 L 233.879227 799.8927 Z" /></svg>;
const OpenAIIcon = () => <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ color: `var(--ui-crc-strong, #000)` }}><path d="M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z" /></svg>;
const GrokIcon = () => <svg viewBox="0 0 33.4 32" fill="currentColor" aria-hidden="true" style={{ color: `var(--ui-crc-strong, #000)` }}><path d="M12.8734 20.5407L23.9549 12.3506C24.4982 11.9491 25.2747 12.1057 25.5336 12.7294C26.896 16.0185 26.2873 19.9712 23.5766 22.6851C20.866 25.3989 17.0944 25.9941 13.6471 24.6386L9.88123 26.3843C15.2826 30.0806 21.8416 29.1665 25.9403 25.0601C29.1914 21.8051 30.1983 17.3683 29.2568 13.3673L29.2653 13.3758C27.9 7.49809 29.601 5.14871 33.0853 0.344576C33.1677 0.230667 33.2502 0.116757 33.3327 0L28.7476 4.59055V4.57631L12.8706 20.5436" /><path d="M10.5867 22.5312C6.70979 18.8234 7.37821 13.0852 10.6862 9.77618C13.1323 7.3271 17.14 6.32755 20.6385 7.79698L24.3959 6.05986C23.719 5.57005 22.8514 5.04322 21.8559 4.67301C17.3562 2.81914 11.969 3.7418 8.31115 7.40114C4.79271 10.9238 3.68626 16.3402 5.58628 20.9621C7.0056 24.4164 4.67893 26.8597 2.3352 29.3259C1.50465 30.2001 0.67126 31.0744 0 31.9999L10.5838 22.534" /></svg>;
const LOOP_S = 26;
const EDITS = [{ path: `src/lib/stripe.ts`, agentId: `stripe`, lines: [1, 120], from: 0.6, to: 5 }, { path: `src/checkout/receipt.tsx`, agentId: `fix`, lines: [12, 30], from: 1, to: 3.5 }, { path: `src/lib/retry.ts`, agentId: `retry`, lines: [1, 48], from: 1.5, to: 6 }, { path: `package.json`, agentId: `stripe`, lines: [18, 18], from: 2, to: 2.8 }, { path: `src/checkout/payment.ts`, agentId: `fix`, lines: [40, 68], from: 3, to: 7, summary: `Waits for the charge to settle before the receipt renders` }, { path: `src/checkout/payment.ts`, agentId: `stripe`, lines: [52, 80], from: 5.5, to: 11, summary: `Moves to PaymentIntents.confirm with an idempotency key` }, { path: `tests/checkout.spec.ts`, agentId: `fix`, lines: [20, 44], from: 6.5, to: 10, summary: `Waits for the payment before it looks for the receipt` }, { path: `src/checkout/payment.ts`, agentId: `retry`, lines: [44, 58], from: 7.5, to: 12, summary: `Wraps the charge in three retries with backoff` }, { path: `tests/checkout.spec.ts`, agentId: `retry`, lines: [30, 52], from: 9, to: 13, summary: `Adds a case where the first two charges fail` }, { path: `src/checkout/receipt.tsx`, agentId: `retry`, lines: [90, 104], from: 12, to: 13.5 }];
const PATHS = [`src/checkout/payment.ts`, `src/checkout/receipt.tsx`, `tests/checkout.spec.ts`, `src/lib/stripe.ts`, `src/lib/retry.ts`, `package.json`];
const DONE_AT: Record<string, number> = { fix: 10.5, stripe: 11.5, retry: 14 };
const PICKS: [number, string, string][] = [[16.5, `src/checkout/payment.ts`, `stripe`], [19.5, `tests/checkout.spec.ts`, `retry`]];
const AGENTS = [{ id: `fix`, name: `Checkout`, model: `Opus 5.5 · fix/flaky-checkout`, Logo: ClaudeIcon }, { id: `stripe`, name: `Stripe v2`, model: `GPT-5 · chore/stripe-v2`, Logo: OpenAIIcon }, { id: `retry`, name: `Retries`, model: `Grok 4 · feat/payment-retry`, Logo: GrokIcon }];

export function Demo() {
  const [start, setStart] = useState(() => Date.now());
  const [now, setNow] = useState(start);
  const [picked, setPicked] = useState<Record<string, string> | null>(null);
  useEffect(() => {
    const t = window.setInterval(() => {
      const n = Date.now();
      if ((n - start) / 1e3 > LOOP_S) {
        setStart(n);
        setPicked(null);
      }
      setNow(n);
    }, 200);
    return () => window.clearInterval(t);
  }, [start]);
  const t = Math.max(0, (now - start) / 1e3);
  const agents: RadarAgent[] = AGENTS.map(({ Logo, ...agent }) => ({ ...agent, avatar: <Logo />, status: t >= DONE_AT[agent.id] ? "done" : "running" }));
  const files: RadarFile[] = PATHS.map((path) => ({
    path,
    edits: EDITS.filter((e) => e.path === path && t >= e.from).map(({ path: _path, from: _from, to, ...edit }) => ({ ...edit, active: t < to })),
  }));
  const auto = Object.fromEntries(PICKS.filter(([at]) => t >= at).map(([, path, id]) => [path, id]));
  return (
    <div className="crc-demo" style={{ gridTemplateColumns: "minmax(0, 560px)", justifyContent: "center", width: "100%", display: "grid" }}>
      <ConflictRadar title="Parallel work" agents={agents} files={files} resolved={picked ?? auto} onResolve={(path, id) => setPicked((p) => ({ ...(p ?? auto), [path]: id }))} />
    </div>
  );
}
