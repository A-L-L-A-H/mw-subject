import { describe, expect, it } from "vite-plus/test";

import { parseTasks, setTaskDone } from "./tasks.md";

const SAMPLE = [
  "# Tasks",
  "",
  "- [ ] buy milk",
  "- [x] ship it",
  "some notes",
  "  * [X] indented star item",
  "- not a task",
  "- [ ]call the bank",
  "",
].join("\n");

describe("parseTasks", () => {
  it("parses checkbox lines and ignores everything else", () => {
    expect(parseTasks(SAMPLE)).toEqual([
      { text: "buy milk", done: false },
      { text: "ship it", done: true },
      { text: "indented star item", done: true },
    ]);
  });

  it("returns no items for text without tasks", () => {
    expect(parseTasks("# Notes\n\nplain text\n")).toEqual([]);
  });
});

describe("setTaskDone", () => {
  it("checks the indexed task and leaves other lines untouched", () => {
    expect(setTaskDone(SAMPLE, 0, true)).toBe(
      [
        "# Tasks",
        "",
        "- [x] buy milk",
        "- [x] ship it",
        "some notes",
        "  * [X] indented star item",
        "- not a task",
        "- [ ]call the bank",
        "",
      ].join("\n"),
    );
  });

  it("unchecks a task", () => {
    expect(parseTasks(setTaskDone(SAMPLE, 1, false))[1]).toEqual({
      text: "ship it",
      done: false,
    });
  });

  it("round-trips: toggling twice restores the original text", () => {
    expect(setTaskDone(setTaskDone(SAMPLE, 0, true), 0, false)).toBe(SAMPLE);
    expect(setTaskDone(setTaskDone(SAMPLE, 2, false), 2, true)).toBe(
      SAMPLE.replace("* [X] indented", "* [x] indented"),
    );
  });

  it("leaves the text unchanged for an out-of-range index", () => {
    expect(setTaskDone(SAMPLE, 99, true)).toBe(SAMPLE);
  });
});
