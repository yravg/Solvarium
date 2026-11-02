// Message Actions, template 1: affectUI's Message Actions (clean style) with the site's demo.
// The component matches the vendored one, so it is re-exported; Demo is the site's preview: a chat answer whose
// action bar plays itself (copy, thumbs down with a reason, regenerate, step through versions) until you touch it.
import { useEffect, useRef, useState } from "react";
import { MessageActions, MessageText } from "../../affect/vendor/components/message-actions-clean";

export * from "../../affect/vendor/components/message-actions-clean";

const DEMO_CSS = `.ma-demo{grid-template-columns:min(400px,100%);place-content:start center;width:100%;height:330px;font-family:Inter,ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;display:grid}@keyframes ma-demo-writing{50%{opacity:.4}}@media (width<=760px){.ma-demo{height:auto;min-height:340px}}.mac-demo__card{color:#000000e0;background:#fff;border-radius:10px;font-size:13px;line-height:20px;box-shadow:0 0 0 .5px #0000000f,0 1px 1px -1px #0000001a,0 1px 2px #0000000d}.mac-demo__body{padding:16px 16px 14px}.mac-demo__ask{color:#000000e0;background:#00000008;border-radius:8px;width:fit-content;max-width:85%;margin:0 0 14px auto;padding:6px 10px;box-shadow:inset 0 0 0 .5px #0000000f}.mac-demo__who{color:#00000073;align-items:center;gap:6px;margin-bottom:4px;font-size:12px;line-height:16px;display:flex}.mac-demo__dot{background:#d97757;border-radius:2px;width:8px;height:8px}.mac-demo__answer{color:#000000e0;transition:opacity .3s}.mac-demo__answer[data-writing]{animation:1s ease-in-out infinite ma-demo-writing}.mac-demo__foot{border-top:.5px solid #0000000f;padding:8px}:where(.dark,[data-theme=dark]) .mac-demo__card{color:#ffffffe6;background:#1c1c1e;box-shadow:0 0 0 .5px #ffffff1a,0 1px 2px #0006}:where(.dark,[data-theme=dark]) .mac-demo__ask{color:#ffffffe6;background:#ffffff0a;box-shadow:inset 0 0 0 .5px #ffffff14}:where(.dark,[data-theme=dark]) .mac-demo__who{color:#ffffff75}:where(.dark,[data-theme=dark]) .mac-demo__answer{color:#ffffffe6}:where(.dark,[data-theme=dark]) .mac-demo__foot{border-top-color:#ffffff14}@media (prefers-reduced-motion:reduce){.mac-demo__answer[data-writing]{opacity:.5;animation:none}}:where([data-reduce="1"]) .mac-demo__answer[data-writing]{opacity:.5;animation:none}`;

const ANSWERS = [
  "Version 2.4 adds shared workspaces, cuts sync time in half and fixes the export bug on Windows.",
  "Shared workspaces arrive in 2.4, sync is twice as fast, and exports on Windows work again.",
  "In short: teams can now share a workspace, syncing takes half as long and Windows exports are fixed.",
];

export function Demo() {
  const root = useRef<HTMLDivElement>(null);
  const [run, setRun] = useState(0);
  const [versions, setVersions] = useState(1);
  const [version, setVersion] = useState(0);
  const [writing, setWriting] = useState(false);
  const [touched, setTouched] = useState(false);
  const stopped = useRef(false);
  const regenerate = () => {
    if (writing) return;
    setWriting(true);
    window.setTimeout(() => {
      setWriting(false);
      setVersions((n) => Math.min(ANSWERS.length, n + 1));
    }, 1000);
  };
  useEffect(() => setVersion(versions - 1), [versions]);

  // The bar plays itself until the first touch
  useEffect(() => {
    const click = (sel: string) => () => root.current?.querySelector<HTMLElement>(sel)?.click();
    const steps: [number, () => void][] = [
      [700, click(".ui-mac__btn--copy")],
      [1000, click(".ui-mac__btn--down")],
      [700, click(".ui-mac__chip:nth-child(2)")],
      [900, click(".ui-mac__send")],
      [2600, click(".ui-mac__btn--regenerate")],
      [2800, click(".ui-mac__step[data-dir='prev']")],
      [2000, click(".ui-mac__step[data-dir='next']")],
      [
        3000,
        () => {
          setVersions(1);
          setVersion(0);
          setRun((r) => r + 1);
        },
      ],
    ];
    let i = 0;
    let timer = 0;
    const next = () => {
      if (stopped.current || i >= steps.length) return;
      timer = window.setTimeout(() => {
        if (stopped.current) return;
        steps[i][1]();
        i++;
        next();
      }, steps[i][0]);
    };
    next();
    return () => window.clearTimeout(timer);
  }, [run]);

  const stop = () => {
    stopped.current = true;
    setTouched(true);
  };
  const text = ANSWERS[version];

  return (
    <div ref={root} className="ma-demo ma-demo--clean" onPointerEnter={stop} onPointerDownCapture={stop} onKeyDownCapture={stop} onFocusCapture={stop}>
      <style href="message-actions-t1-demo" precedence="default">
        {DEMO_CSS}
      </style>
      <div className="mac-demo__card" data-ui-message="">
        <div className="mac-demo__body">
          <p className="mac-demo__ask">Summarize the 2.4 release notes in one sentence.</p>
          <div className="mac-demo__who">
            <span className="mac-demo__dot" aria-hidden="true" />
            Sonnet 5.5
          </div>
          <div className="mac-demo__answer" data-writing={writing ? "" : undefined}>
            <MessageText version={version}>{text}</MessageText>
          </div>
        </div>
        <div className="mac-demo__foot">
          {/* No text while it plays itself, so the autoplayed copy leaves the clipboard alone */}
          <MessageActions key={run} text={touched ? text : undefined} versions={versions} version={version} onVersionChange={setVersion} onRegenerate={regenerate} regenerating={writing} />
        </div>
      </div>
    </div>
  );
}
