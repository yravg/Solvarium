import { always, eventually } from "@antithesishq/bombadil";
import { actions, extract, registerCustomAction } from "@antithesishq/bombadil/browser";
import { hostOf, type Host } from "../grid.ts";

export {
  dialogFocusTrap, durationsStayNumeric, noActivityLoss, noConsoleErrors,
  noUnhandledPromiseRejections, noUncaughtExceptions, shellReturns, staysResponsive, undoRestores,
} from "../specification.ts";

const stepKey = "solvarium-property-navigation-step";
const activitiesKey = "solvarium-property-navigation-activities";
const notices = ["Replay notice A", "Replay notice B", "Replay notice C", "Replay notice D"];
const stepOf = (win: Window) => Number(win.sessionStorage.getItem(stepKey) || 0);
const activities = (host: Host) => JSON.stringify(host.project?.activities?.map(({ id, dur }) => [id, dur]));

const visible = (doc: Document, id: string) => {
  const element = doc.querySelector<HTMLElement>('[data-testid="' + id + '"]');
  return element?.getClientRects().length ? element : null;
};

const click = (doc: Document, id: string): boolean => {
  const element = visible(doc, id);
  if (!element || element.matches(":disabled")) return false;
  element.click();
  return true;
};

const run = registerCustomAction("advanceNotificationNavigation", async (doc, win) => {
  if (click(doc, "planner-welcome-dismiss")) return;
  const host = hostOf(win) as (Host & { toastUndo(message: string): void }) | null;
  if (!host) return;
  const step = stepOf(win);
  const advance = () => win.sessionStorage.setItem(stepKey, String(step + 1));
  const navigate = (tab: string, mode: string) => {
    const url = new URL(win.location.href);
    const params = new URLSearchParams(url.hash.slice(1));
    params.set("tab", tab);
    params.set("mode", mode);
    params.delete("r");
    url.hash = params.toString();
    url.searchParams.set("notification-replay", mode);
    advance();
    win.location.assign(url.href);
  };

  switch (step) {
    case 0:
      if (!visible(doc, "data-toolbar")) return;
      for (const notice of notices) host.toastUndo(notice);
      advance();
      break;
    case 1:
      if (click(doc, "toast-more")) advance();
      break;
    case 2:
      if (!visible(doc, "act-centre")?.textContent?.includes(notices[0]) || !click(doc, "act-close")) return;
      navigate("gantt", "simple");
      break;
    case 3:
      if (click(doc, "smw-tab-res")) advance();
      break;
    case 4:
      if (!visible(doc, "smw-res-cal-hist")) return;
      navigate("gantt", "solvarium");
      break;
    case 5:
      if (click(doc, "insp-tab-tags")) advance();
      break;
    case 6: {
      if (visible(doc, "insp-tab-tags")?.getAttribute("aria-selected") !== "true") return;
      const input = doc.querySelector<HTMLInputElement>('[data-testid="import-input"]');
      if (!input) return;
      win.sessionStorage.setItem(activitiesKey, activities(host));
      const files = new DataTransfer();
      files.items.add(new File(["ERMHDR\tnot-a-version\n%T\tTASK\n"], "malformed.xer"));
      input.files = files.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
      advance();
      break;
    }
    case 7:
      if (!visible(doc, "toast")?.textContent?.includes("Import failed: malformed.xer")) return;
      navigate("data", "solvarium");
      break;
    case 8:
      if (!visible(doc, "data-toolbar") || host.project?.activities?.length !== 30) return;
      advance();
      win.location.reload();
      break;
    case 9:
      if (visible(doc, "data-toolbar") && host.project?.activities?.length === 30) advance();
      break;
  }
});

export const script = actions(() => [run()]);
const completedSteps = extract(state => stepOf(state.window));
const unchanged = extract(state => {
  const host = hostOf(state.window);
  const saved = state.window.sessionStorage.getItem(activitiesKey);
  const step = stepOf(state.window);
  if (step !== 7 && step !== 10) return true;
  return !!host && !!saved && activities(host) === saved;
});

export const navigationCompletesAfterReload = eventually(() => completedSteps.current === 10).within(40, "seconds");
export const malformedImportKeepsSchedule = always(() => unchanged.current);
