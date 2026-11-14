export const title = "Out-of-sequence view and Health";

export const state = (v) => {
  if (v.phase === "idle") return "Not checked";
  if (v.viewLinks === 0 && v.healthCount === 0) return "Both say none";
  if (v.viewLinks === v.healthCount) return "Both list the same links";
  return "View lists 9 links, Health says 0";
};

export const step = (action) => {
  if (action === "CheckClean") return "you check a schedule that is in sequence";
  if (action === "CheckEarly") return "successors started before the predecessor finished";
  return null;
};

export const group = (v) => (v.phase === "early" && v.viewLinks !== v.healthCount ? "bad" : "ok");

export const colors = { ok: "teal", bad: "orange" };
