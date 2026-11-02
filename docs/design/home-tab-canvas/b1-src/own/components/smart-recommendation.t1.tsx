// Smart Recommendation, template 1: affectUI's Smart Recommendation (clean style) with its site demo.
// The component in the site chunk matches the vendored file (same CSS, DOM and behavior), so it is re-exported.
import { SmartRecommendation, type Recommendation } from "../../affect/vendor/components/smart-recommendation-clean";

export * from "../../affect/vendor/components/smart-recommendation-clean";

const DEMO_CSS = `.recommendation-demo{grid-template-columns:minmax(0,440px);place-content:center;width:100%;display:grid}`;

const options: Recommendation[] = [
  {
    id: "incremental",
    label: "Incremental sync",
    reason: (
      <>
        Only 4% of rows changed since yesterday – switching to <strong>Incremental sync</strong> saves about 40 minutes.
      </>
    ),
    signal: 3,
  },
  {
    id: "full",
    label: "Full refresh",
    reason: (
      <>
        A <strong>Full refresh</strong> rebuilds every table. Safest after schema changes, but takes about 50 minutes.
      </>
    ),
    signal: 1,
  },
  {
    id: "skip",
    label: "Skip tonight",
    reason: (
      <>
        <strong>Skip tonight</strong> keeps yesterday's data. Fine if nobody needs fresh numbers tomorrow morning.
      </>
    ),
    signal: 0,
  },
];

export function Demo() {
  return (
    <>
      <style href="ui-smart-recommendation-clean-demo" precedence="default">{DEMO_CSS}</style>
      <div className="recommendation-demo">
        <SmartRecommendation options={options} />
      </div>
    </>
  );
}
