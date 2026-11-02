// Progress Tracker, template 1: affectUI's site demo (clean style). The component matches the vendored file, so it is re-exported.
import { ProgressTracker, type ProgressStep } from "../../affect/vendor/components/progress-tracker-clean";

export * from "../../affect/vendor/components/progress-tracker-clean";

const DEMO_CSS = `.progress-demo{grid-template-columns:minmax(0,1fr);place-items:center;width:100%;display:grid}`;

const STEPS: ProgressStep[] = [
  { id: "tools", label: "Connect your tools" },
  { id: "notify", label: "Turn on notifications" },
  { id: "updates", label: "Catch up on blockers" },
  { id: "priorities", label: "Summarize priorities" },
  { id: "project", label: "Create a project", done: true },
];

function DemoBody() {
  return (
    <>
      <style href="progress-tracker-t1-demo" precedence="default">{DEMO_CSS}</style>
      <div className="progress-demo">
        <ProgressTracker steps={STEPS} autoPlay />
      </div>
    </>
  );
}

// affectUI's item-page stage rules for this demo; the preview's <html> carries class "stage" there too.
const STAGE_CSS_SITE = `.stage .progress-demo .ui-progressc{zoom:1.12}@media (width<=760px){.stage .progress-demo:has(.ui-progressc){margin-top:64px}}`;

export function Demo() {
  return (
    <>
      <style href="t1-stage-progress-tracker" precedence="default">{STAGE_CSS_SITE}</style>
      <DemoBody />
    </>
  );
}
