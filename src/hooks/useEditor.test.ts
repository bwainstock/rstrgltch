import { describe, expect, it } from "vitest";
import { DEFAULT_EDIT } from "../core/edit";
import { historyReducer, type History } from "./useEditor";

const start: History = {
  past: [],
  present: DEFAULT_EDIT,
  future: [],
  lastControl: null,
  lastTime: 0,
};

function setSeed(state: History, seed: number, time: number, control = "seed"): History {
  return historyReducer(state, {
    type: "change",
    control,
    time,
    update: (edit) => ({ ...edit, seed }),
  });
}

describe("undo history", () => {
  it("undoes one whole slider drag at a time", () => {
    let state = setSeed(start, 1, 1000);
    state = setSeed(state, 2, 1100);
    state = setSeed(state, 3, 1200);
    expect(state.past).toHaveLength(1);
    expect(historyReducer(state, { type: "undo" }).present).toBe(DEFAULT_EDIT);
  });

  it("keeps separate steps for different controls and for pauses", () => {
    let state = setSeed(start, 1, 1000);
    state = setSeed(state, 2, 1100, "other");
    state = setSeed(state, 3, 5000, "other");
    expect(state.past).toHaveLength(3);
  });

  it("redoes what was undone, until something new changes", () => {
    const changed = setSeed(start, 7, 1000);
    const undone = historyReducer(changed, { type: "undo" });
    expect(historyReducer(undone, { type: "redo" }).present.seed).toBe(7);
    expect(setSeed(undone, 9, 2000).future).toEqual([]);
  });
});
