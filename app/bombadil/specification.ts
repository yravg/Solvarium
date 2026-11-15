// Bombadil specification for the scheduling app. The top-level file exports only properties and action generators.
import { always, eventually, next, now } from "@antithesishq/bombadil";
import { CharSet } from "@antithesishq/bombadil/actions";
import { actions, extract, registerCustomAction } from "@antithesishq/bombadil/browser";

export {
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
  noConsoleErrors,
} from "@antithesishq/bombadil/browser/defaults/properties";
export { defaultActions } from "@antithesishq/bombadil/browser/defaults";

type Act = { id: string; dur: unknown };
type Host = {
  project?: { key?: string; name?: string; activities?: Act[] };
  undo?: () => void;
};

function hostOf(win: Window): Host | null {
  const app = (win as Window & { __wsApp?: Host }).__wsApp;
  return app && app.project ? app : null;
}

const shellUp = extract((state) => {
  const el = state.document.querySelector(".gtop");
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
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
  };
});

export const noActivityLoss = always(
  now(() => {
    const old = schedule.current;
    return next(() => {
      const cur = schedule.current;
      if (!old || !cur || old.key !== cur.key || old.name !== cur.name) return true;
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

export const staysResponsive = always(() => taskSeconds.current < 15);

const undoCheck = extract((state) => {
  const flag = (state.window as Window & { __undoCheck?: boolean | null }).__undoCheck;
  return flag === undefined ? null : flag;
});

export const undoRestores = always(() => undoCheck.current !== false);

const focusDuration = registerCustomAction("focusDuration", async (document) => {
  const el = document.querySelector("[data-testid^='dur-']");
  if (!(el instanceof HTMLInputElement)) return;
  el.focus();
  el.select();
});

const pasteGrid = registerCustomAction("pasteGrid", async (document, _window, text: string) => {
  const el = document.querySelector("[data-testid^='dur-']");
  if (!(el instanceof HTMLInputElement)) return;
  el.focus();
  el.setRangeText(text, 0, el.value.length, "end");
  el.dispatchEvent(new InputEvent("input", { bubbles: true, data: text }));
  el.dispatchEvent(new Event("blur", { bubbles: true }));
});

const fillDown = registerCustomAction("fillDown", async (document) => {
  const btn = document.querySelector("[data-testid='rb-fill-down']");
  if (!(btn instanceof HTMLButtonElement) || btn.disabled) return;
  btn.click();
});

const pressUndo = registerCustomAction("pressUndo", async (document, win) => {
  const marked = win as Window & { __undoCheck?: boolean | null };
  const host = hostOf(win);
  if (!host || !host.project || !host.project.activities || !host.undo) return;
  const before = host.project.activities.map((a) => a.dur);
  const el = document.querySelector("[data-testid^='dur-']");
  if (!(el instanceof HTMLInputElement)) {
    location.hash = "#tab=data";
    return;
  }
  el.focus();
  el.value = String((typeof before[0] === "number" ? before[0] : 0) + 1);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("blur", { bubbles: true }));
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(undefined))));
  const btn = document.querySelector("[data-testid='bp-undo']");
  if (btn instanceof HTMLButtonElement && !btn.disabled) btn.click();
  else host.undo();
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(undefined))));
  const after = host.project.activities.map((a) => a.dur);
  marked.__undoCheck = before.length === after.length && before.every((d, i) => d === after[i]);
});

const pressRedo = registerCustomAction("pressRedo", async (document) => {
  const btn = document.querySelector("[data-testid='bp-redo']");
  if (!(btn instanceof HTMLButtonElement) || btn.disabled) return;
  btn.click();
});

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
  ["export-toggle", "hdr-group-plan", "hdr-group-schedule", "more-toggle", "hdr-mode"].filter(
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
