export const title = "Levelling an ALAP activity";

export const state = (v) => {
  if (v.place === "unset") return "Not scheduled";
  if (v.place === "late") return "ALAP sits on its late start";
  return "ALAP moved earlier";
};

export const step = (action) => {
  if (action === "YouCalculate") return "you calculate";
  if (action === "YouLevel") return "you level, and the late day is free";
  return null;
};

export const group = (v) => (v.place === "early" ? "bad" : "ok");

export const colors = { ok: "teal", bad: "orange" };
