// Tips Panel, template 1: affectUI's Tips Panel (clean style) with its site demo.
// The component in the site chunk matches the vendored file (same CSS, DOM and behavior), so it is re-exported.
import { useState } from "react";
import { Kbd, TipsPanel, type Tip } from "../../affect/vendor/components/tips-panel-clean";

export * from "../../affect/vendor/components/tips-panel-clean";

const DEMO_CSS = `.tips-demo{grid-template-columns:minmax(0,720px);place-content:center;width:100%;display:grid}.tips-demo .ui-tpc{transition:opacity .26s,transform .32s cubic-bezier(.22,1,.36,1)}.tips-demo[data-closing] .ui-tpc{opacity:0;transform:scale(.98)}.tips-demo .ui-tpc{--ui-tpc-max-height:330px}@media (width<=760px){.tips-demo .ui-tpc{--ui-tpc-max-height:256px}}`;

const tips: Tip[] = [
  { id: "invite", title: "Invite your team", description: "Work on projects together and keep feedback in one place.", action: "Invite", doneLabel: "Invite sent" },
  {
    id: "search",
    title: "Quick search",
    description: (
      <>
        Press <Kbd>⌘K</Kbd> to jump to any page, project or setting.
      </>
    ),
    action: "Try it",
    doneLabel: "Got it",
  },
  { id: "digest", title: "Weekly digest", description: "Get a short summary of what changed every Monday morning.", action: "Turn on", doneLabel: "Turned on" },
  { id: "slack", title: "Connect Slack", description: "Post an update to a channel when something needs your attention.", action: "Connect", doneLabel: "Connected" },
  { id: "mobile", title: "Mobile app", description: "Check activity and approve requests while you're on the go.", action: "Get the app", doneLabel: "Link sent" },
  { id: "pro", title: "Ready for Pro?", description: "Unlimited projects, priority support and advanced analytics.", action: "See plans", doneLabel: "Opened", primary: true },
  { id: "theme", title: "Dark mode", description: "Switch the theme or follow your system setting automatically.", action: "Switch", doneLabel: "Switched" },
  { id: "api", title: "API keys", description: "Automate your workflow and pull data into your own tools.", action: "Create key", doneLabel: "Key created" },
  { id: "export", title: "Export data", description: "Download every project as CSV whenever you need a copy.", action: "Export", doneLabel: "Export started" },
];

export function Demo() {
  // Close fades the panel out, then remounts it fresh
  const [run, setRun] = useState(0);
  const [closing, setClosing] = useState(false);
  return (
    <>
      <style href="ui-tips-panel-clean-demo" precedence="default">{DEMO_CSS}</style>
      <div className="tips-demo" data-closing={closing || undefined}>
        <TipsPanel
          key={run}
          tips={tips}
          onClose={() => {
            setClosing(true);
            window.setTimeout(() => {
              setRun((r) => r + 1);
              setClosing(false);
            }, 900);
          }}
        />
      </div>
    </>
  );
}
