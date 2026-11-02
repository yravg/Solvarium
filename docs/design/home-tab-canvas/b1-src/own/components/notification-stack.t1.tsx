// Notification Stack, template 1: affectUI's Notification Stack (clean style) with the site's demo.
// The component matches the vendored one, so it is re-exported; Demo is the site's preview: three notices,
// and the stack comes back a moment after the last one is dismissed.
import { useState } from "react";
import { NotificationStack, type Notice } from "../../affect/vendor/components/notification-stack-clean";

export * from "../../affect/vendor/components/notification-stack-clean";

const DEMO_CSS = `.notice-demo{grid-template-columns:minmax(0,380px);place-content:center;width:100%;display:grid}`;

const NOTICES: Notice[] = [
  {
    id: "dark-mode",
    badge: "New",
    title: "Dark mode is here",
    text: "Every screen now follows your system theme – or pick one yourself in settings.",
    action: { label: "Try it" },
    pattern: "orbit",
  },
  {
    id: "maintenance",
    badge: "Notice",
    title: "Scheduled maintenance",
    text: "We'll be offline on Sunday from 02:00 to 03:00 UTC. Your data stays safe.",
    action: { label: "View status", href: "#", external: true },
    pattern: "grid",
  },
  {
    id: "invite",
    badge: "Invite",
    title: "Mara invited you to Design Ops",
    text: "Join the workspace to see shared projects, files and comments.",
    action: { label: "Accept invite" },
    pattern: "rays",
  },
];

export function Demo() {
  const [round, setRound] = useState(0);
  const [left, setLeft] = useState(NOTICES.length);
  const onDismiss = () => {
    if (left > 1) return setLeft(left - 1);
    window.setTimeout(() => {
      setLeft(NOTICES.length);
      setRound((r) => r + 1);
    }, 1200);
  };
  return (
    <div className="notice-demo">
      <style href="notification-stack-t1-demo" precedence="default">
        {DEMO_CSS}
      </style>
      <NotificationStack key={round} notices={NOTICES} onDismiss={onDismiss} />
    </div>
  );
}
