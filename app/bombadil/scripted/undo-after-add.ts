// Scripted regression of the 2026-11-15 run: Undo after a step that added an activity, then the reported grid actions. One action per state, in a fixed order.
import { eventually } from "@antithesishq/bombadil";
import { actions, extract, registerCustomAction } from "@antithesishq/bombadil/browser";
import { hostOf, run } from "../grid.ts";

export { noActivityLoss, undoRestores } from "../specification.ts";

type Scripted = Window & { __step?: number; __undoCheck?: boolean | null };

const LONG = "x".repeat(4000);
// a Data tab button; until it is there the step asks for the tab again (the start screen can still take the hash back)
const press = (document: Document, pick: (b: HTMLButtonElement) => boolean): boolean => {
  const btn = Array.from(document.querySelectorAll("button")).find(pick);
  if (!btn || btn.disabled) { location.hash = "#tab=data"; return false; }
  btn.click();
  return true;
};

const STEPS: Array<(document: Document, win: Window) => Promise<boolean>> = [
  async (document) => press(document, (b) => (b.textContent || "").trim() === "+ Add activity"),
  async (document) => press(document, (b) => b.dataset.testid === "data-apply"),
  async (document) => { await run.fillDown(document); return true; },
  async (document, win) => { await run.pasteGrid(document, win, "1"); return true; },
  async (document, win) => { await run.pasteGrid(document, win, LONG); return true; },
  async (document, win) => { await run.pressUndo(document, win); return true; },
];

const scriptStep = registerCustomAction("scriptStep", async (document, win) => {
  const w = win as Scripted;
  const welcome = document.querySelector('[data-testid="planner-welcome-dismiss"]');
  if (welcome instanceof HTMLButtonElement) { welcome.click(); return; }
  const k = w.__step || 0;
  if (k >= STEPS.length || !hostOf(win)) return;
  if (await STEPS[k](document, win)) w.__step = k + 1;
});

export const script = actions(() => [scriptStep()]);

const undoPassed = extract((state) => (state.window as Scripted).__undoCheck === true);

export const scriptReachesUndo = eventually(() => undoPassed.current).within(40, "seconds");
