/**
 * The side panel's one rule (#669, decisions 3.1 and 2.4): **one tenant at a time**, Details or the
 * Assistant, in one column at the right of the window. Never two panels docked on the right.
 *
 * Each tenant keeps its own open state where it already lived — the Assistant's in
 * `assistant/panelState.ts`, above the panel, so its conversation outlives a close; Details' with the
 * page in front (`ui/details.ts`) — and this decides, when a change has put both in, which one gives
 * the panel up. Pure, so the rule is tested without a window (`test/side-panel.test.ts`); `Shell`
 * applies it before the frame is painted.
 */

export type Tenant = "details" | "assistant";

/** What the side panel saw at one render: who wanted it, and which page said what Details is. */
export interface Wants {
  details: boolean;
  assistant: boolean;
  /** The page whose Details this is (`detailsOwner()`), so a page arriving is not a press. */
  page: object | null;
}

/** Who holds the panel: the Assistant over Details, for the one render before {@link yieldOf} settles it. */
export function tenantOf(now: Wants): Tenant | null {
  if (now.assistant) return "assistant";
  return now.details ? "details" : null;
}

/**
 * Whether the panel's entrance plays on this render (#682): only when a tenant opens on the page
 * already in front. A tab brought forward with its Details open, or a page with no Details at all,
 * changes `page`; that is a page arriving, not a press, and it un-hides the frame without moving
 * it. The Assistant has no page of its own, so its own false-to-true is a press.
 */
export function isArrival(was: Wants, now: Wants): boolean {
  if (tenantOf(now) === null || tenantOf(was) !== null) return false;
  if (now.assistant && !was.assistant) return true;
  return now.details && !was.details && now.page !== null && now.page === was.page;
}

/**
 * Which tenant gives the panel up, when both want it now — `null` while only one does.
 *
 * The one that just asked wins, as pressing the other button swaps the tenant:
 * - the Assistant opening (its button, `space A`, find and run) shuts Details;
 * - Details opening **on the page already in front** (its button, a double-click on an item, a
 *   problem's *Show*) shuts the Assistant;
 * - a page arriving with its Details open — a tab brought to the front, a link followed — finds the
 *   Assistant holding the panel and leaves it there: moving between documents is not asking for
 *   Details, and the conversation beside them is what the person had open.
 */
export function yieldOf(was: Wants, now: Wants): Tenant | null {
  if (!now.details || !now.assistant) return null;
  if (!was.assistant) return "details";
  if (!was.details && now.page !== null && now.page === was.page) return "assistant";
  return "details";
}
