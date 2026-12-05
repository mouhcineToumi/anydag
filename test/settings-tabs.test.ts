import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { SETTINGS_TAB } from "@/settings/prefs";
import {
  CLOUD_TABS,
  GROUPS,
  SCOPE_LABEL,
  TABS,
  TAB_LABEL,
  drawnGroups,
  isTab,
  lastTab,
  rememberTab,
  scopeOf,
  stepTab,
  withoutCloudTabs,
} from "@/settings/tabs";

/**
 * The Settings modal's tabs: the list, the groups they are drawn in, the order the arrow keys walk,
 * and the tab it opens on. `localStorage` and `location` are stubbed the way `settings.test.ts`
 * stubs them — the suite runs in Node, and both being absent is a case the module has to survive
 * anyway.
 */
function stub(store: Record<string, string> = {}) {
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => void (store[k] = v),
      removeItem: (k: string) => void delete store[k],
    },
  });
  return store;
}

function url(search: string) {
  Object.defineProperty(globalThis, "location", { configurable: true, value: { search } });
}

beforeEach(() => {
  stub();
  url("?board=demo");
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, "localStorage");
  Reflect.deleteProperty(globalThis, "location");
});

describe("the tab list", () => {
  it("puts every tab in exactly one group, in the order the groups draw them", () => {
    expect(new Set(TABS).size).toBe(TABS.length);
    expect(TABS).toEqual(GROUPS.flatMap((g) => g.tabs));
    for (const t of TABS) expect(GROUPS.filter((g) => g.tabs.includes(t))).toHaveLength(1);
  });

  it("names every tab", () => {
    expect(Object.keys(TAB_LABEL).sort()).toEqual([...TABS].sort());
  });

  it("is three groups, by where a setting is kept (#678)", () => {
    expect(GROUPS.map((g) => [SCOPE_LABEL[g.group], g.tabs.map((t) => TAB_LABEL[t])])).toEqual([
      ["You", ["Appearance", "AI", "Calendar", "Quizzes", "Keyboard shortcuts"]],
      ["This computer", ["Providers", "Other calendars", "Privacy", "About"]],
      ["This vault", ["General", "Files", "Tags", "Export", "Sync", "Agent access"]],
    ]);
    expect(Object.keys(SCOPE_LABEL)).toEqual(["you", "computer", "vault"]);
    for (const g of GROUPS) for (const t of g.tabs) expect(scopeOf(t), t).toBe(g.group);
  });

  it("has no tab for one document's properties: a board's layout is in its Details (#670)", () => {
    expect(isTab("board-layout")).toBe(false);
  });

  it("hides only the sync tab when the cloud switch is off", () => {
    expect(CLOUD_TABS).toEqual(["sync"]);
    const off = withoutCloudTabs(GROUPS, false);
    const drawn = off.flatMap((g) => g.tabs);
    expect(TABS.filter((t) => !drawn.includes(t))).toEqual(["sync"]);
    /* Privacy is every build's (#326): off, it is the logs toggle and its one sentence. */
    expect(drawn).toContain("privacy");
    expect(off.map((g) => g.group)).toEqual(["you", "computer", "vault"]);
    expect(withoutCloudTabs(GROUPS, true)).toEqual(GROUPS);
    expect(drawnGroups({ cloud: false })).toEqual(off);
    expect(drawnGroups({ cloud: true })).toEqual(GROUPS);
  });
});

describe("the arrow keys", () => {
  it("step down and up, wrapping at either end", () => {
    expect(stepTab(TABS[0]!, "ArrowDown")).toBe(TABS[1]);
    expect(stepTab(TABS[0]!, "ArrowUp")).toBe(TABS[TABS.length - 1]);
    expect(stepTab(TABS[TABS.length - 1]!, "ArrowDown")).toBe(TABS[0]);
  });

  it("cross from one group into the next as though the heading were not there", () => {
    const lastOfYou = GROUPS[0]!.tabs[GROUPS[0]!.tabs.length - 1]!;
    expect(stepTab(lastOfYou, "ArrowDown")).toBe(GROUPS[1]!.tabs[0]);
    const lastOfComputer = GROUPS[1]!.tabs[GROUPS[1]!.tabs.length - 1]!;
    expect(stepTab(lastOfComputer, "ArrowDown")).toBe(GROUPS[2]!.tabs[0]);
  });

  it("go to either end on Home and End, and leave every other key alone", () => {
    expect(stepTab("ai", "Home")).toBe(TABS[0]);
    expect(stepTab("ai", "End")).toBe(TABS[TABS.length - 1]);
    expect(stepTab("ai", "ArrowLeft")).toBeNull();
    expect(stepTab("ai", "a")).toBeNull();
  });
});

describe("the tab it opens on", () => {
  it("is the first tab when nothing is remembered", () => {
    expect(lastTab()).toBe(TABS[0]);
  });

  it("is the last one opened, in this browser", () => {
    const store = stub();
    rememberTab("ai");
    expect(store[SETTINGS_TAB]).toBe("ai");
    expect(lastTab()).toBe("ai");
  });

  it("opens the tab that took an old id's place", () => {
    stub({ [SETTINGS_TAB]: "preferences" });
    expect(lastTab()).toBe("vault-general");
    stub({ [SETTINGS_TAB]: "vault" });
    expect(lastTab()).toBe("vault-general");
    stub({ [SETTINGS_TAB]: "agents" });
    expect(lastTab()).toBe("ai");
    /* The AI tab was the vault's until its choices became the person's (#191). */
    stub({ [SETTINGS_TAB]: "vault-ai" });
    expect(lastTab()).toBe("ai");
    /* The ids that did not move stay theirs. */
    expect(isTab("export")).toBe(true);
    expect(isTab("sync")).toBe(true);
  });

  it("falls back to the first for a stored value that is not a tab", () => {
    stub({ [SETTINGS_TAB]: "language" });
    expect(isTab("language")).toBe(false);
    expect(lastTab()).toBe(TABS[0]);
    /* A name on the object's prototype is not a tab from an older version. */
    stub({ [SETTINGS_TAB]: "toString" });
    expect(lastTab()).toBe(TABS[0]);
  });

  it("falls back from the board's Layout, which left Settings for the board's Details (#670)", () => {
    stub({ [SETTINGS_TAB]: "board-layout" });
    expect(lastTab()).toBe(TABS[0]);
  });

  it("is not read or written under a snapshot", () => {
    const store = stub({ [SETTINGS_TAB]: "agents" });
    url("?board=demo&snapshot=1");
    expect(lastTab()).toBe(TABS[0]);
    rememberTab("export");
    expect(store[SETTINGS_TAB]).toBe("agents");
  });
});
