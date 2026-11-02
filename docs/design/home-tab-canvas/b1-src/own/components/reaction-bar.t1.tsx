// Reaction Bar, template 1: affectUI's site demo (clean style). The component matches the vendored file, so it is re-exported.
import { ReactionBar } from "../../affect/vendor/components/reaction-bar-clean";

export * from "../../affect/vendor/components/reaction-bar-clean";

const DEMO_CSS = `.reaction-demo{grid-template-columns:minmax(0,1fr);place-items:center;width:100%;display:grid}`;

function DemoBody() {
  return (
    <>
      <style href="reaction-bar-t1-demo" precedence="default">{DEMO_CSS}</style>
      <div className="reaction-demo">
        <ReactionBar reactions={{ like: { count: 128 }, comment: { count: 24 }, repost: { count: 9 }, share: { count: 0 } }} />
      </div>
    </>
  );
}

// affectUI's item-page stage rules for this demo; the preview's <html> carries class "stage" there too.
const STAGE_CSS_SITE = `.stage .reaction-demo .ui-rbc{zoom:1.3}`;

export function Demo() {
  return (
    <>
      <style href="t1-stage-reaction-bar" precedence="default">{STAGE_CSS_SITE}</style>
      <DemoBody />
    </>
  );
}
