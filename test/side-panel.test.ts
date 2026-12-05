import { describe, expect, it } from "vitest";

import { isArrival, tenantOf, yieldOf, type Wants } from "@/ui/sidePanelRule";

/**
 * The side panel's one rule (#669): one tenant at a time, Details or the Assistant, and the one that
 * just asked for the column is the one that keeps it.
 */
const board = {};
const note = {};
const at = (details: boolean, assistant: boolean, page: object | null = board): Wants => ({ details, assistant, page });

describe("the side panel's tenant", () => {
  it("is whoever wants it, and nobody when neither does", () => {
    expect(tenantOf(at(false, false))).toBeNull();
    expect(tenantOf(at(true, false))).toBe("details");
    expect(tenantOf(at(false, true))).toBe("assistant");
  });

  it("never asks anybody to give way while only one wants it", () => {
    expect(yieldOf(at(false, false), at(true, false))).toBeNull();
    expect(yieldOf(at(false, false), at(false, true))).toBeNull();
    expect(yieldOf(at(true, false), at(false, true))).toBeNull();
    expect(yieldOf(at(false, true), at(false, false))).toBeNull();
  });

  it("shuts Details when the Assistant opens over it", () => {
    expect(yieldOf(at(true, false), at(true, true))).toBe("details");
  });

  it("shuts the Assistant when Details opens on the page in front", () => {
    expect(yieldOf(at(false, true), at(true, true))).toBe("assistant");
  });

  it("leaves the Assistant where it is when a page arrives with its Details open", () => {
    expect(yieldOf(at(false, true, board), at(true, true, note))).toBe("details");
    expect(yieldOf(at(false, true, null), at(true, true, note))).toBe("details");
  });

  it("settles on one even when both were somehow in already", () => {
    expect(yieldOf(at(true, true), at(true, true))).toBe("details");
  });
});

describe("the side panel's arrival", () => {
  it("plays when a tenant opens on the page already in front", () => {
    expect(isArrival(at(false, false), at(true, false))).toBe(true);
    expect(isArrival(at(false, false), at(false, true))).toBe(true);
  });

  it("does not play when a page arrives with its Details open", () => {
    expect(isArrival(at(false, false, board), at(true, false, note))).toBe(false);
    expect(isArrival(at(false, false, null), at(true, false, note))).toBe(false);
  });

  it("does not play on a tenant swap, or when the panel was already held", () => {
    expect(isArrival(at(true, false), at(false, true))).toBe(false);
    expect(isArrival(at(false, true), at(true, true))).toBe(false);
    expect(isArrival(at(true, false), at(true, false))).toBe(false);
  });
});
