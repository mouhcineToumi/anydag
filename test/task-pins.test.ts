import { describe, expect, it } from "vitest";

import type { Project } from "@/note/project";
import { isPinned, pinnedProjects, pinValue, pinsOf, withPin, type TaskPin } from "@/ui/taskPins";

/**
 * The projects pinned under Tasks (#724, decision T4.1): what is stored, how it is read, and which
 * of the listing's projects a pin names now.
 */

const pin = (id: string): TaskPin => ({ kind: "project", id });
const project = { state: "active" } as Project;

describe("the pins", () => {
  it("reads a JSON list of project ids, and drops anything it does not know", () => {
    expect(pinsOf('[{"kind":"project","id":"abc"},{"kind":"view","id":"v"},{"kind":"project"}]')).toEqual([pin("abc")]);
    expect(pinsOf("")).toEqual([]);
    expect(pinsOf(null)).toEqual([]);
    expect(pinsOf("not json")).toEqual([]);
    expect(pinsOf('{"kind":"project","id":"abc"}')).toEqual([]);
  });

  it("stores nothing when the list is empty, so an unpinned person is the default's", () => {
    expect(pinValue([])).toBeNull();
    expect(pinValue([pin("abc")])).toBe('[{"kind":"project","id":"abc"}]');
  });

  it("adds in order and takes one out without moving the rest", () => {
    const pins = withPin(withPin([], pin("a"), true), pin("b"), true);
    expect(pins).toEqual([pin("a"), pin("b")]);
    expect(withPin(pins, pin("a"), false)).toEqual([pin("b")]);
    expect(withPin(pins, pin("a"), true)).toEqual([pin("b"), pin("a")]);
  });

  it("knows whether one is pinned, by kind and id", () => {
    expect(isPinned([pin("a")], pin("a"))).toBe(true);
    expect(isPinned([pin("a")], pin("b"))).toBe(false);
  });

  it("names the projects the listing has now, in pin order, and leaves a pin that names none undrawn", () => {
    const ids = { "work/launch": "id-launch", "work/site": "id-site", "work/gone": "" };
    const projects = { "work/launch": project, "work/site": project };
    expect(pinnedProjects([pin("id-site"), pin("id-gone"), pin("id-launch")], ids, projects)).toEqual([
      "work/site",
      "work/launch",
    ]);
  });
});
