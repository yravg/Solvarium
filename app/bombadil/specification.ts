// Bombadil specification for the scheduling app. The top-level file exports only properties and action generators.
import { always, eventually, next, now } from "@antithesishq/bombadil";
import { CharSet } from "@antithesishq/bombadil/actions";
import { actions, extract, registerCustomAction } from "@antithesishq/bombadil/browser";
import { fillDown, focusDuration, hostOf, pasteGrid, pressRedo, pressUndo } from "./grid.ts";

export {
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
  noConsoleErrors,
} from "@antithesishq/bombadil/browser/defaults/properties";
export { defaultActions } from "@antithesishq/bombadil/browser/defaults";

const shellUp = extract((state) => {
  const shells = state.document.querySelectorAll('.gtop, [data-screen="S01"] .smw-top [data-testid="smw-project-btn"], [data-testid="simple-sample"]');
  return Array.from(shells).some((shell) => {
    const rect = shell.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  });
});

export const shellReturns = always(
  now(() => !shellUp.current).implies(eventually(() => shellUp.current).within(15, "seconds")),
);

const badDurations = extract((state) => {
  const host = hostOf(state.window);
  if (!host || !host.project || !host.project.activities) return [];
  return host.project.activities
    .filter((a) => typeof a.dur !== "number" || !Number.isInteger(a.dur) || (a.dur as number) < 0)
    .map((a) => a.id);
});

export const durationsStayNumeric = always(() => badDurations.current.length === 0);

const schedule = extract((state) => {
  const host = hostOf(state.window);
  if (!host || !host.project || !host.project.activities) return null;
  return {
    key: String(host.project.key || ""),
    name: String(host.project.name || ""),
    ids: host.project.activities.map((a) => a.id),
    steps: host._hist ? host._hist.seq + "." + host._hist.cursor : "",
  };
});

// An activity leaves only through the undo timeline: a new step (a delete), an Undo or a Redo moves seq.cursor. A drop with the timeline still is a silent loss.
export const noActivityLoss = always(
  now(() => {
    const old = schedule.current;
    return next(() => {
      const cur = schedule.current;
      if (!old || !cur || old.key !== cur.key || old.name !== cur.name || old.steps !== cur.steps) return true;
      return old.ids.every((id) => cur.ids.includes(id));
    });
  }),
);

const focusTrapped = extract((state) => {
  const dlgs = state.document.querySelectorAll("[aria-modal='true']");
  const dlg = dlgs.length ? dlgs[dlgs.length - 1] : null;
  if (!dlg) return true;
  const active = state.document.activeElement;
  return active === dlg || (!!active && dlg.contains(active));
});

const modalOpen = extract((state) => state.document.querySelector("[aria-modal='true']") != null);

export const dialogFocusTrap = always(() => focusTrapped.current);

const taskSeconds = extract((state) => state.resources.task_duration || 0);

// task_duration is the page's main-thread time since it loaded (it only grows; a Reload starts it again), so the 15 s budget is per step, not per run
export const staysResponsive = always(
  now(() => {
    const t = taskSeconds.current;
    return next(() => taskSeconds.current - t < 15);
  }),
);

const undoCheck = extract((state) => {
  const flag = (state.window as Window & { __undoCheck?: boolean | null }).__undoCheck;
  return flag === undefined ? null : flag;
});

export const undoRestores = always(() => undoCheck.current !== false);

const clickId = registerCustomAction("clickId", async (document, _window, id: string) => {
  const el = document.querySelector("[data-testid='" + id + "']");
  if (el instanceof HTMLElement) el.click();
});

const importMalformed = registerCustomAction("importMalformed", async (document) => {
  const input = document.querySelector("[data-testid='import-input']");
  if (!(input instanceof HTMLInputElement)) return;
  const file = new File(["ERMHDR\tnot-a-version\n%T\tTASK\n"], "malformed.xer", { type: "text/plain" });
  const data = new DataTransfer();
  data.items.add(file);
  input.files = data.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
});

const zoom = registerCustomAction("zoomGantt", async (document) => {
  const out = document.querySelector("[data-testid='gantt-zoom-out']");
  const inn = document.querySelector("[data-testid='gantt-zoom-in']");
  const btn = out instanceof HTMLButtonElement && !out.disabled ? out : inn;
  if (btn instanceof HTMLButtonElement && !btn.disabled) btn.click();
});

const bar = extract((state) => {
  const el = state.document.querySelector("[data-testid='gantt-scroll']");
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width < 20 || r.height < 20) return null;
  return { x: r.left + 12, y: r.top + 40, x2: r.left + Math.min(140, r.width - 8), y2: r.top + 70 };
});

const menuIds = extract((state) =>
  ["planner-welcome-dismiss", "export-toggle", "hdr-group-plan", "hdr-group-schedule", "more-toggle", "hdr-mode"].filter(
    (id) => !!state.document.querySelector("[data-testid='" + id + "']"),
  ),
);

const unicode = CharSet.union(CharSet.fromRange(0x20, 0x7e), CharSet.fromLiterals("é", "日", "—"));
const LONG = "x".repeat(4000);

export const gridActions = actions(() => [
  focusDuration(),
  { TypeText: { text: { Text: [1, 240] } } },
  { TypeText: { text: { CharSet: unicode } } },
  pasteGrid(LONG),
  pasteGrid("durée 12"),
  pasteGrid("1"),
  fillDown(),
  pressUndo(),
  pressRedo(),
]);

export const ganttActions = actions(() => {
  const b = bar.current;
  const drag = b
    ? [{ MouseDrag: { from: { x: b.x, y: b.y }, to: { x: b.x2, y: b.y2 }, steps: 4, delayMillis: 0 } }]
    : [];
  return [zoom(), ...drag];
});

export const menuActions = actions(() => menuIds.current.map((id) => clickId(id)));

export const projectActions = actions(() => {
  const open = [
    clickId("catalog-card-DEMO-J30"),
    clickId("catalog-card-DEMO-RIV"),
  ];
  if (!modalOpen.current) open.push(importMalformed());
  return open;
});
