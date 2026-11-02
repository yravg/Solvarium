// Thinking Loader, template 1: affectUI's Thinking Loader (clean style) with its site demo.
// The component in the site chunk matches the vendored file (same CSS, DOM and behavior), so it is re-exported.
import { useEffect, useState } from "react";
import { ThinkingLoader } from "../../affect/vendor/components/thinking-loader-clean";

export * from "../../affect/vendor/components/thinking-loader-clean";

const DEMO_CSS = `.tl-demo{grid-template-columns:minmax(0,420px);place-content:center;width:100%;font-family:Inter,ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;display:grid}.tl-demo__chat{justify-items:start;gap:18px;min-width:0;display:grid}.tl-demo__you{color:#171717;background:#f0f0f0;border-radius:18px 18px 6px;justify-self:end;max-width:88%;margin:0;padding:10px 14px;font-size:14px;line-height:1.45}:where(.dark,[data-theme=dark]) .tl-demo__you{color:#ededed;background:#262628}.tl-demo--clean .tl-demo__you{color:#000000e0;background:#0000000a;border-radius:10px 10px 4px;padding:8px 12px;font-size:13px;line-height:20px}:where(.dark,[data-theme=dark]) .tl-demo--clean .tl-demo__you{color:#ffffffe6;background:#ffffff14}`;

const PHASES = ["Thinking", "Searching the web", "Reading 12 sources", "Comparing pricing", "Writing response"];
const INTERVAL = 2000;
const HOLD = 2600;

export function Demo() {
  // Each run walks the phases, holds "Thought for …", then remounts the loader to start over
  const [run, setRun] = useState(0);
  const [done, setDone] = useState(false);
  useEffect(() => {
    const finish = window.setTimeout(() => setDone(true), PHASES.length * INTERVAL);
    const restart = window.setTimeout(() => {
      setDone(false);
      setRun((r) => r + 1);
    }, PHASES.length * INTERVAL + HOLD);
    return () => {
      window.clearTimeout(finish);
      window.clearTimeout(restart);
    };
  }, [run]);

  return (
    <>
      <style href="ui-thinking-loader-clean-demo" precedence="default">{DEMO_CSS}</style>
      <div className="tl-demo tl-demo--clean">
        <div className="tl-demo__chat">
          <p className="tl-demo__you">Which CRM fits a 10-person sales team best?</p>
          <ThinkingLoader key={run} phases={PHASES} interval={INTERVAL} done={done} />
        </div>
      </div>
    </>
  );
}
