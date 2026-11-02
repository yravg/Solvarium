// Button, template 1: affectUI's Button (clean style). The component is the vendored MIT file unchanged;
// the demo is affectUI's site demo: three showcase rows (styles, icons and sizes, feedback and states).
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "../../affect/vendor/components/button-clean";

export * from "../../affect/vendor/components/button-clean";

// --text-muted is affectUI's site token (light #737373, dark #8f8f8f); the fallback keeps it outside their site
const DEMO_CSS = `.button-demo{place-items:center;display:grid}.button-demo__row{flex-wrap:wrap;justify-content:center;align-items:center;gap:10px;display:flex}.button-demo__compact{display:none}.button-demo__showcase{text-align:center;gap:22px;display:grid}.button-demo__showcase section{gap:10px;display:grid}.button-demo__showcase h4{color:var(--text-muted,#737373);margin:0;font-size:13px;font-weight:400}.button-demo__status{min-height:1.4em;color:var(--text-muted,#737373);margin:4px 0 0;font-size:13px}.button-demo__slot{justify-content:center;display:inline-flex}.button-demo .ui-buttonc{zoom:1.15}`;

const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const ArrowUp = () => (
  <svg viewBox="0 0 24 24" {...stroke}>
    <path d="M12 5.5V19" />
    <path d="M18 11s-4.42-6-6-6-6 6-6 6" />
  </svg>
);
const ArrowRight = () => (
  <svg viewBox="0 0 24 24" {...stroke}>
    <path d="M18.5 12H5" />
    <path d="M13 18s6-4.42 6-6-6-6-6-6" />
  </svg>
);
const Plus = () => (
  <svg viewBox="0 0 24 24" {...stroke}>
    <path d="M12 4v16M20 12H4" />
  </svg>
);
const More = () => (
  <svg viewBox="0 0 24 24" {...stroke} strokeWidth={2.5}>
    <path d="M6 12h.01M12 12h.01M18 12h.01" />
  </svg>
);
const Copy = () => (
  <svg viewBox="0 0 24 24" {...stroke}>
    <path d="M7.5 14.5c0-3.3 0-4.95 1.03-5.97C9.55 7.5 11.2 7.5 14.5 7.5s4.95 0 5.97 1.03c1.03 1.02 1.03 2.67 1.03 5.97s0 4.95-1.03 5.97c-1.02 1.03-2.67 1.03-5.97 1.03s-4.95 0-5.97-1.03C7.5 19.45 7.5 17.8 7.5 14.5Z" />
    <path d="M7.5 16.5c-1.4 0-2.1 0-2.66-.2a3 3 0 0 1-2.14-2.14c-.2-.57-.2-1.27-.2-2.66v-2c0-3.3 0-4.95 1.03-5.97C4.55 2.5 6.2 2.5 9.5 2.5h2c1.4 0 2.1 0 2.66.2a3 3 0 0 1 2.14 2.14c.2.57.2 1.27.2 2.66" />
  </svg>
);
const Upload = () => (
  <svg viewBox="0 0 24 24" {...stroke}>
    <path d="M16.5 7.5S13.19 3 12 3 7.5 7.5 7.5 7.5M12 4v11" />
    <path d="M3 16.5v1.5A3 3 0 0 0 6 21h12a3 3 0 0 0 3-3v-1.5" />
  </svg>
);
const Trash = () => (
  <svg viewBox="0 0 24 24" {...stroke}>
    <path d="m19.5 5.5-.62 10.03c-.16 2.56-.24 3.84-.88 4.76a4 4 0 0 1-1.2 1.13C15.84 22 14.56 22 12 22s-3.86 0-4.82-.59a4 4 0 0 1-1.2-1.13c-.64-.92-.72-2.2-.88-4.76L4.5 5.5" />
    <path d="M3 5.5h18M16.06 5.5l-.69-1.41c-.45-.94-.68-1.4-1.07-1.7a2 2 0 0 0-.27-.17C13.6 2 13.07 2 12.03 2c-1.06 0-1.6 0-2.04.23a2 2 0 0 0-.27.18c-.4.3-.62.79-1.06 1.76L8.05 5.5M9.5 16.5v-6M14.5 16.5v-6" />
  </svg>
);
const Check = () => (
  <svg viewBox="0 0 24 24" {...stroke}>
    <path d="M5 14l3.5 3.5L19 6.5" />
  </svg>
);

/** true for a moment after flash() */
function useFlash(ms = 1600): [boolean, () => void] {
  const [on, setOn] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return [
    on,
    () => {
      clearTimeout(timer.current);
      setOn(true);
      timer.current = window.setTimeout(() => setOn(false), ms);
    },
  ];
}

/** Keeps the widest width its button has had, so neighbors do not shift when a label shrinks */
function Slot({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [min, setMin] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current?.firstElementChild;
    if (!el) return;
    const w = el.getBoundingClientRect().width;
    if (w > min) setMin(w);
  });
  return (
    <span ref={ref} className="button-demo__slot" style={{ minWidth: min || undefined }}>
      {children}
    </span>
  );
}

// The card-preview row; hidden on the stage by the demo css, kept so the DOM matches
function Compact() {
  const [state, setState] = useState<"idle" | "loading" | "done">("idle");
  useEffect(() => {
    if (state !== "loading") return;
    const t = window.setTimeout(() => setState("done"), 1600);
    return () => clearTimeout(t);
  }, [state]);
  return (
    <div className="button-demo__row button-demo__compact">
      <Slot>
        <Button variant="ghost" onClick={() => setState("idle")}>
          Cancel
        </Button>
      </Slot>
      <Slot>
        <Button
          variant="secondary"
          icon={state === "done" ? <Check /> : <Upload />}
          loading={state === "loading"}
          onClick={() => setState((s) => (s === "idle" ? "loading" : s))}
        >
          {state === "done" ? "Done" : "Upload"}
        </Button>
      </Slot>
      <Slot>
        <Button iconRight={<ArrowUp />}>Send</Button>
      </Slot>
    </div>
  );
}

function Showcase() {
  const [copied, copy] = useFlash();
  const [iconCopied, iconCopy] = useFlash();
  const [upload, setUpload] = useState<"idle" | "loading" | "done">("idle");
  useEffect(() => {
    if (upload !== "loading") return;
    const t = window.setTimeout(() => setUpload("done"), 1800);
    return () => clearTimeout(t);
  }, [upload]);
  return (
    <div className="button-demo__showcase">
      <section>
        <h4>Styles</h4>
        <div className="button-demo__row">
          <Slot>
            <Button>Save changes</Button>
          </Slot>
          <Slot>
            <Button variant="secondary">Secondary</Button>
          </Slot>
          <Slot>
            <Button variant="ghost">Ghost</Button>
          </Slot>
          <Slot>
            <Button variant="destructive" icon={<Trash />}>
              Delete
            </Button>
          </Slot>
        </div>
      </section>
      <section>
        <h4>Icons and sizes</h4>
        <div className="button-demo__row">
          <Slot>
            <Button variant="secondary" size="sm" icon={<Plus />}>
              Add item
            </Button>
          </Slot>
          <Slot>
            <Button iconRight={<ArrowRight />}>Continue</Button>
          </Slot>
          <Slot>
            <Button variant="ghost" icon={<More />} aria-label="More options" />
          </Slot>
          <Slot>
            <Button variant="secondary" size="lg">
              Large
            </Button>
          </Slot>
        </div>
      </section>
      <section>
        <h4>Feedback and states</h4>
        <div className="button-demo__row">
          <Slot>
            <Button variant="secondary" icon={copied ? <Check /> : <Copy />} onClick={copy}>
              {copied ? "Copied" : "Copy link"}
            </Button>
          </Slot>
          <Slot>
            <Button variant="secondary" icon={iconCopied ? <Check /> : <Copy />} aria-label={iconCopied ? "Copied" : "Copy"} onClick={iconCopy} />
          </Slot>
          <Slot>
            <Button
              variant="secondary"
              icon={upload === "done" ? <Check /> : <Upload />}
              loading={upload === "loading"}
              onClick={() => setUpload((s) => (s === "loading" ? s : "loading"))}
            >
              Upload file
            </Button>
          </Slot>
          <Slot>
            <Button variant="secondary" disabled>
              Disabled
            </Button>
          </Slot>
        </div>
        <p className="button-demo__status" aria-live="polite">
          {upload === "loading" ? "Uploading…" : upload === "done" ? "Upload complete" : " "}
        </p>
      </section>
    </div>
  );
}

export function Demo() {
  return (
    <div className="button-demo">
      <style href="button-demo-t1" precedence="default">
        {DEMO_CSS}
      </style>
      <Compact />
      <Showcase />
    </div>
  );
}
