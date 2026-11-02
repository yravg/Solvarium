// Comment Thread, template 1: affectUI's Comment Thread (clean style). The component is the vendored MIT file
// unchanged; the demo is affectUI's site demo: an /edit request that Atlas completed, and replies that mention
// @Atlas get an answer after a short thinking state.
import { AssistantMark, CommentThread, type ThreadAuthor, type ThreadMessage } from "../../affect/vendor/components/comment-thread-clean";

export * from "../../affect/vendor/components/comment-thread-clean";

const DEMO_CSS = `.thread-demo{grid-template-columns:minmax(0,420px);place-content:center;width:100%;display:grid}.thread-demo .ui-ctc{--ui-ctc-min-height:290px;--ui-ctc-max-height:340px}@media (width<=760px){.thread-demo .ui-ctc{--ui-ctc-min-height:250px;--ui-ctc-max-height:280px}}`;

const ATLAS: ThreadAuthor = { name: "Atlas", avatar: <AssistantMark />, assistant: true };
const minutesAgo = (n: number) => Date.now() - n * 60_000;
const MESSAGES: ThreadMessage[] = [
  {
    id: "1",
    author: { name: "Lena Lindqvist", avatar: "https://www.affectui.com/avatars/lena.jpg" },
    createdAt: minutesAgo(3),
    text: "/edit Rename every “customers” to “members” on the pricing page.",
  },
  {
    id: "2",
    author: ATLAS,
    createdAt: minutesAgo(1),
    text: "",
    status: "Edit completed",
    details: ["Renamed 12 mentions in 3 sections", "Kept “customer support” as it is", "Left the legal pages untouched"],
  },
];
const REPLIES = ["Done – I also updated the meta description.", "Good catch. I'll leave a note for the copy review.", "On it. You'll see the change in a minute."];
let next = 0;

export function Demo() {
  return (
    <div className="thread-demo">
      <style href="thread-demo-t1" precedence="default">
        {DEMO_CSS}
      </style>
      <CommentThread
        messages={MESSAGES}
        currentUser={{ name: "Sofia Marin", avatar: "https://www.affectui.com/avatars/sofia.jpg" }}
        assistant={ATLAS}
        onClose={() => {}}
        onReply={(text) => {
          if (!/@atlas/i.test(text)) return;
          const reply = REPLIES[next++ % REPLIES.length];
          return new Promise((resolve) => setTimeout(() => resolve({ id: `a-${Date.now()}`, author: ATLAS, createdAt: Date.now(), text: reply }), 1400));
        }}
      />
    </div>
  );
}
