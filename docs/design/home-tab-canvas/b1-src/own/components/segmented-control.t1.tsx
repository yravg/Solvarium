// Segmented Control, template 1: affectUI's site demo (clean style). The component matches the vendored file, so it is re-exported.
// Three controls on one card: buttons, tray with icons, underline with a badge. The first one walks through its options until someone interacts.
import { useEffect, useId, useRef, useState } from "react";
import { SegmentedControl, type SegmentOption } from "../../affect/vendor/components/segmented-control-clean";

export * from "../../affect/vendor/components/segmented-control-clean";

const DEMO_CSS = `.seg-demo{grid-template-columns:minmax(0,440px);place-content:center;width:100%;display:grid}.seg-demo__card{background:#fff;border-radius:16px;min-width:0;padding:4px 20px;font-family:Inter,ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;display:grid;box-shadow:0 0 0 1px #ececec,0 1px 2px #0000000a}.seg-demo__row{justify-items:start;gap:10px;min-width:0;padding:18px 0;display:grid}.seg-demo__row+.seg-demo__row{border-top:1px solid #ececec}.seg-demo__label{color:#8f8f8f;font-size:12px;font-weight:500}:where(.dark,[data-theme=dark]) .seg-demo__card{background:#19191b;box-shadow:0 0 0 1px #2a2a2e}:where(.dark,[data-theme=dark]) .seg-demo__row+.seg-demo__row{border-color:#2a2a2e}@media (width<=760px){.seg-demo__card{padding:4px 16px}}.seg-demo--clean .seg-demo__card{border-radius:10px;font-family:Inter,InterVariable,ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;box-shadow:0 0 0 .5px #0000000f,0 1px 1px -1px #0000001a,0 1px 2px #0000000d}.seg-demo--clean .seg-demo__row{gap:8px;padding:16px 0}.seg-demo--clean .seg-demo__row+.seg-demo__row{border-top:.5px solid #0000000f}.seg-demo--clean .seg-demo__label{color:#00000073;font-size:12px;line-height:16px}:where(.dark,[data-theme=dark]) .seg-demo--clean .seg-demo__card{background:#1c1c1e;box-shadow:0 0 0 .5px #ffffff1a,0 1px 2px #0006}:where(.dark,[data-theme=dark]) .seg-demo--clean .seg-demo__row+.seg-demo__row{border-color:#ffffff14}:where(.dark,[data-theme=dark]) .seg-demo--clean .seg-demo__label{color:#ffffff75}`;

const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);

const SECTIONS: SegmentOption[] = [
  { value: "overview", label: "Overview" },
  { value: "analytics", label: "Analytics" },
  { value: "reports", label: "Reports" },
  { value: "notifications", label: "Notifications", count: 3 },
];

const VIEWS: SegmentOption[] = [
  { value: "list", label: "List", icon: <Icon d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" /> },
  { value: "board", label: "Board", icon: <Icon d="M5 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM15 4h4a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z" /> },
  { value: "calendar", label: "Calendar", icon: <Icon d="M8 3v3M16 3v3M4 9.5h16M6 5h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" /> },
];

const BILLING: SegmentOption[] = [
  { value: "monthly", label: "Monthly" },
  { value: "yearly", label: "Yearly", badge: "Save 20%" },
];

// The first control walks through these on its own
const TOUR = ["analytics", "reports", "notifications", "overview"];

export function Demo() {
  const [section, setSection] = useState("overview");
  const [view, setView] = useState("board");
  const [billing, setBilling] = useState("yearly");
  const timers = useRef<number[]>([]);
  const id = useId();
  const stop = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };
  useEffect(() => {
    timers.current = TOUR.map((v, i) => window.setTimeout(() => setSection(v), 1000 + i * 1400));
    return stop;
  }, []);
  return (
    <>
      <style href="segmented-control-t1-demo" precedence="default">{DEMO_CSS}</style>
      <div className="seg-demo seg-demo--clean" onPointerDownCapture={stop} onKeyDownCapture={stop}>
        <div className="seg-demo__card">
          <div className="seg-demo__row">
            <span className="seg-demo__label" id={`${id}-section`}>Dashboard</span>
            <SegmentedControl options={SECTIONS} value={section} onChange={setSection} aria-labelledby={`${id}-section`} />
          </div>
          <div className="seg-demo__row">
            <span className="seg-demo__label" id={`${id}-view`}>Layout</span>
            <SegmentedControl options={VIEWS} value={view} onChange={setView} size="sm" variant="tray" aria-labelledby={`${id}-view`} />
          </div>
          <div className="seg-demo__row">
            <span className="seg-demo__label" id={`${id}-billing`}>Billing</span>
            <SegmentedControl options={BILLING} value={billing} onChange={setBilling} variant="underline" aria-labelledby={`${id}-billing`} />
          </div>
        </div>
      </div>
    </>
  );
}
