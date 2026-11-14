export const title = "Paste an activity into another phase";

export const state = (v) => {
  if (v.phase === "cut") return "Cut, still in the source phase";
  if (v.rowWbs === "target") return "Pasted into the target phase";
  return "Pasted, WBS still the source phase";
};

export const step = (action) => {
  if (action === "YouPaste") return "you paste after a row in the other phase";
  return null;
};

export const group = (v) => (v.phase === "pasted" && v.rowWbs !== "target" ? "bad" : "ok");

export const colors = { ok: "teal", bad: "orange" };
