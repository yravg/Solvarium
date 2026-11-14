export const title = "Fill Down on the Edit menu";

export const state = (v) => {
  if (v.cell === "none") return "No cell";
  if (v.command === "on") return "Fill Down is on";
  return "Cell ready, Fill Down off";
};

export const step = (action) => {
  if (action === "YouClickACell") return "you click a Gantt cell";
  return null;
};

export const group = (v) => (v.cell === "ready" && v.command !== "on" ? "bad" : "ok");

export const colors = { ok: "teal", bad: "orange" };
