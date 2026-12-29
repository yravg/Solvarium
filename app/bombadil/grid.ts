// The Data tab grid actions and the app handle, shared by specification.ts and the scripted specs (a top-level spec may export only properties and generators).
import { registerCustomAction } from "@antithesishq/bombadil/browser";

type Act = { id: string; dur: unknown };
export type Host = {
  project?: { key?: string; name?: string; activities?: Act[] };
  undo?: () => void;
  _hist?: { seq: number; cursor: number };
};
const frames = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(undefined))));

const modalOpen = (doc: Document) => !!doc.querySelector('[aria-modal="true"]');

export function hostOf(win: Window): Host | null {
  const app = (win as Window & { __wsApp?: Host }).__wsApp;
  return app && app.project ? app : null;
}

export const focusDuration = registerCustomAction("focusDuration", async (document) => {
  if (modalOpen(document)) return;
  const el = document.querySelector("[data-testid^='dur-']");
  if (!(el instanceof HTMLInputElement)) return;
  el.focus();
  if (document.activeElement !== el) return;
  el.select();
});

async function pasteGridRun(document: Document, _window: Window, text: string): Promise<void> {
  if (modalOpen(document)) return;
  const el = document.querySelector("[data-testid^='dur-']");
  if (!(el instanceof HTMLInputElement)) return;
  el.focus();
  if (document.activeElement !== el) return;
  el.setRangeText(text, 0, el.value.length, "end");
  el.dispatchEvent(new InputEvent("input", { bubbles: true, data: text }));
  el.blur(); // a real blur: React 18 listens to focusout, so a dispatched "blur" event never reached the cell's onBlur
}

async function fillDownRun(document: Document): Promise<void> {
  if (modalOpen(document)) return;
  const btn = document.querySelector("[data-testid='rb-fill-down']");
  if (!(btn instanceof HTMLButtonElement) || btn.disabled) return;
  btn.click();
}

// Edit one duration, Apply it (the Data tab holds edits in a draft until Apply), then Undo: the edit must land and Undo must give back the rows before it.
// Apply refused (a bad cell left in the draft, a viewer): no step of ours exists, so the check makes no claim (null) and nothing is undone.
async function pressUndoRun(document: Document, win: Window): Promise<void> {
  if (modalOpen(document)) return;
  const marked = win as Window & { __undoCheck?: boolean | null };
  const host = hostOf(win);
  if (!host || !host.project || !host.project.activities || !host.undo) return;
  const grid = () => [document.querySelector("[data-testid^='dur-']"), document.querySelector("[data-testid='data-apply']")];
  let [el, apply] = grid();
  for (let i = 0; i < 30 && !(el instanceof HTMLInputElement && apply instanceof HTMLButtonElement); i++) { // open the Data tab and wait for its grid (a project over 40 activities has none)
    location.hash = "#tab=data";
    await frames();
    if (modalOpen(document)) return;
    [el, apply] = grid();
  }
  if (!(el instanceof HTMLInputElement) || !(apply instanceof HTMLButtonElement)) return;
  const was = host.project, id = String(el.dataset.testid).slice(4);
  const rows = (acts: Act[]) => acts.map((a) => a.id + ":" + String(a.dur));
  const before = rows(was.activities || []), old = (was.activities || []).find((a) => a.id === id);
  const typed = (old && typeof old.dur === "number" ? old.dur : 0) + 1;
  el.focus();
  if (document.activeElement !== el) return;
  el.setRangeText(String(typed), 0, el.value.length, "end");
  el.dispatchEvent(new InputEvent("input", { bubbles: true, data: String(typed) }));
  el.blur();
  await frames();
  if (modalOpen(document) || !apply.isConnected) return;
  apply.click();
  await frames();
  if (host.project === was) { marked.__undoCheck = null; return; }
  const landed = ((host.project && host.project.activities) || []).some((a) => a.id === id && a.dur === typed);
  const btn = document.querySelector("[data-testid='bp-undo']");
  if (btn instanceof HTMLButtonElement && !btn.disabled) btn.click();
  else host.undo();
  await frames();
  const after = rows((host.project && host.project.activities) || []);
  marked.__undoCheck = landed && before.length === after.length && before.every((r, i) => r === after[i]);
}

export const pasteGrid = registerCustomAction("pasteGrid", pasteGridRun);
export const fillDown = registerCustomAction("fillDown", fillDownRun);
export const pressUndo = registerCustomAction("pressUndo", pressUndoRun);
export const run = { fillDown: fillDownRun, pasteGrid: pasteGridRun, pressUndo: pressUndoRun };

export const pressRedo = registerCustomAction("pressRedo", async (document) => {
  if (modalOpen(document)) return;
  const btn = document.querySelector("[data-testid='bp-redo']");
  if (!(btn instanceof HTMLButtonElement) || btn.disabled) return;
  btn.click();
});
