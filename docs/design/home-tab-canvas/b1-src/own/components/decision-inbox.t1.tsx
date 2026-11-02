// Decision Inbox, template 1: affectUI's Decision Inbox (clean style). The component is the vendored MIT file
// unchanged; the demo is affectUI's site demo: two decisions, and once both are answered the inbox refills.
import { useState } from "react";
import { DecisionInbox, type Decision } from "../../affect/vendor/components/decision-inbox-clean";

export * from "../../affect/vendor/components/decision-inbox-clean";

const DEMO_CSS = `.decision-demo{grid-template-columns:minmax(0,440px);place-content:center;width:100%;display:grid}`;

const DECISIONS: Decision[] = [
  {
    id: "rollout",
    title: "Roll out the new onboarding to everyone?",
    detail: "Test won with +8% activation · 2 weeks of data",
    primary: "Roll out",
    secondary: "Keep testing",
  },
  {
    id: "renewal",
    title: "Renew Figma for the design team?",
    detail: "12 seats · $1,800 per year · renews in 5 days",
    primary: "Renew",
    secondary: "Change seats",
  },
];

export function Demo() {
  const [round, setRound] = useState(0);
  const [left, setLeft] = useState(DECISIONS.length);
  return (
    <div className="decision-demo">
      <style href="decision-demo-t1" precedence="default">
        {DEMO_CSS}
      </style>
      <DecisionInbox
        key={round}
        decisions={DECISIONS}
        onDecide={() => {
          if (left > 1) return setLeft(left - 1);
          // The last answer: after a pause the inbox starts over with both decisions
          window.setTimeout(() => {
            setLeft(DECISIONS.length);
            setRound((r) => r + 1);
          }, 3200);
        }}
      />
    </div>
  );
}
