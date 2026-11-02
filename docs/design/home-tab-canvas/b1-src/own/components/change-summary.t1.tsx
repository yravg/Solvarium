// Change Summary, template 1: affectUI's Change Summary (clean style). The component is the vendored MIT file
// unchanged; the demo is affectUI's site demo: this week's four metric changes.
import { ChangeSummary, type MetricChange } from "../../affect/vendor/components/change-summary-clean";

export * from "../../affect/vendor/components/change-summary-clean";

const DEMO_CSS = `.change-demo{grid-template-columns:minmax(0,480px);place-content:center;width:100%;display:grid}`;

const CHANGES: MetricChange[] = [
  { label: "Active users", change: "Up 6.1% to 18.2K", tone: "good" },
  { label: "Activation", change: "Climbed to 41%, up 3 pts", tone: "good" },
  { label: "Churn", change: "Down to 2.1% from 2.6%", tone: "good", direction: "down" },
  { label: "Support tickets", change: "Up 14% to 312", tone: "bad", direction: "up" },
];

export function Demo() {
  return (
    <div className="change-demo">
      <style href="change-demo-t1" precedence="default">
        {DEMO_CSS}
      </style>
      <ChangeSummary period="This week" changes={CHANGES} />
    </div>
  );
}
