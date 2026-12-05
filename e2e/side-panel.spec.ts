import fs from "node:fs";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, test, type Page } from "./fixture";
import { lead } from "./keys";
import { openSidebar } from "./sidebar";
import { suiteVault } from "./vault";

/**
 * The side panel (#669, decisions 3.1 and 2.4): one column at the right of the window, under the
 * window row, holding one tenant at a time — Details or the Assistant — from the window row's two
 * buttons. Never two panels docked on the right, and at 1440px with the panel open the page keeps
 * 808px (272 of sidebar, 360 of panel).
 *
 * None of it runs a model: opening the Assistant writes nothing until a message is sent, so this needs
 * no scripted harness. The conversation kept across a swap is `assistant.spec.ts`'s, which has one.
 * Every file lives in a folder of this check's own, cleaned up by name (`window-row.spec.ts`).
 */

let folder = "";
const name = (file: string) => `${folder}/${file}`;

test.beforeEach(async ({ page }, info) => {
  folder = `e2e-sidepanel-${info.testId.toLowerCase().replace(/[^a-z0-9]+/g, "")}`;
  fs.mkdirSync(path.join(BOARDS, folder), { recursive: true });
  fs.writeFileSync(path.join(BOARDS, folder, "a.board.md"), "---\ntitle: A\n---\n\n```md {#a x=0 y=0 w=320}\nA\n```\n");
  fs.writeFileSync(
    path.join(BOARDS, folder, "job.note.md"),
    "---\ntitle: Ship it\nkind: task\nstate: todo\n---\nWhat it is about.\n",
  );
  const vault = await suiteVault(page.request);
  await expect
    .poll(
      async () => {
        const body = (await (await page.request.get("/__board/list", { params: { vault } })).json()) as {
          boards: string[];
          notes: string[];
        };
        return body.boards.includes(name("a")) && body.notes.includes(name("job"));
      },
      { timeout: 10_000 },
    )
    .toBe(true);
});
test.afterEach(() => {
  if (folder) fs.rmSync(path.join(BOARDS, folder), { recursive: true, force: true });
  folder = "";
});

const frame = (page: Page) => page.locator("[data-dag-sidepanel]");
const details = (page: Page) => page.locator("[data-dag-windowrow] [data-dag-details-toggle]");
const assistant = (page: Page) => page.locator("[data-dag-windowrow] [data-dag-assistant-toggle]");
const inspector = (page: Page) => page.locator(".dag-inspector");
const chat = (page: Page) => page.locator("[data-dag-assistant-panel]");

/** Every panel that has ever claimed the right edge, as it is drawn now: each one's box. */
async function rightPanels(page: Page): Promise<{ what: string; x: number; width: number }[]> {
  return page.evaluate(() =>
    ["[data-dag-details]", "[data-dag-assistant-panel]", "[data-dag-library]"].flatMap((what) =>
      Array.from(document.querySelectorAll(what))
        .map((el) => el.getBoundingClientRect())
        .filter((r) => r.width > 0 && r.height > 0)
        .map((r) => ({ what, x: Math.round(r.x), width: Math.round(r.width) })),
    ),
  );
}

const widthOf = async (page: Page, selector: string): Promise<number> =>
  Math.round((await page.locator(selector).boundingBox())!.width);

async function board(page: Page, docked = false): Promise<void> {
  await page.goto(`/?board=${name("a")}`);
  await expect(page.locator('[data-dag-item="a"]')).toBeVisible({ timeout: 10_000 });
  if (docked) await openSidebar(page);
  await page.locator('[data-dag-item="a"]').click();
  await expect(details(page)).toBeEnabled();
}

test("at 1440px with the panel open the page keeps 808px, whichever tenant holds it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  /* The sidebar docked at its 272px: the design's figure is 1440 − 272 − 360. */
  await board(page, true);
  await expect.poll(() => widthOf(page, '[data-dag-sidebar][data-mode="docked"]')).toBe(272);
  await expect(frame(page)).toBeHidden();

  await details(page).click();
  await expect(frame(page)).toHaveAttribute("data-dag-sidepanel", "details");
  await expect(inspector(page)).toBeVisible();
  await expect.poll(() => widthOf(page, "[data-dag-sidepanel]")).toBe(360);
  await expect.poll(() => widthOf(page, ".dag-docs__pages")).toBe(808);
  await expect.poll(() => widthOf(page, ".dag-viewport")).toBe(808);
  /* The panel is under the window row, which spans it: its two buttons sit over the panel. */
  const rowBox = (await page.locator("[data-dag-windowrow]").boundingBox())!;
  const panelBox = (await frame(page).boundingBox())!;
  expect(Math.round(rowBox.x + rowBox.width)).toBe(1440);
  expect(Math.round(panelBox.y)).toBeGreaterThanOrEqual(Math.round(rowBox.y + rowBox.height));

  await assistant(page).click();
  await expect(frame(page)).toHaveAttribute("data-dag-sidepanel", "assistant");
  await expect(chat(page)).toBeVisible();
  await expect.poll(() => widthOf(page, "[data-dag-sidepanel]")).toBe(360);
  await expect.poll(() => widthOf(page, ".dag-docs__pages")).toBe(808);
  expect((await rightPanels(page)).map((p) => p.what)).toEqual(["[data-dag-assistant-panel]"]);
});

test("opening the panel lays the page out once, and the panel moves over that one new width", async ({ page }) => {
  /*
   * Decisions 6.0 and 6.1: the page under a panel does not animate its own width. The panel's
   * entrance is a `transform` (and a fade), so the column takes its 360px in the layout in one
   * frame; the canvas beside it is measured once, not every frame. `--canvas-w` is the width `App`
   * publishes from its ResizeObserver — one write is one layout of the page's column, and a width
   * transition would write it on every frame. It guards against a regression rather than proving
   * #682: before this issue nothing animated the width either.
   */
  await page.setViewportSize({ width: 1440, height: 900 });
  await board(page, true);
  await page.evaluate(() => {
    const w = window as unknown as {
      canvasWidths: string[];
      restoreSetProperty?: typeof CSSStyleDeclaration.prototype.setProperty;
    };
    w.canvasWidths = [];
    const body = document.querySelector<HTMLElement>(".dag-body")!;
    const proto = CSSStyleDeclaration.prototype;
    w.restoreSetProperty = proto.setProperty;
    proto.setProperty = function (this: CSSStyleDeclaration, name: string, value: string, priority?: string) {
      if (name === "--canvas-w" && this === body.style) w.canvasWidths.push(value);
      return w.restoreSetProperty!.call(this, name, value, priority);
    };
  });

  await details(page).click();
  await expect(frame(page)).toHaveAttribute("data-dag-sidepanel", "details");
  /* Let the entrance finish, then a frame for the ResizeObserver's one answer. */
  await frame(page).evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

  const widths = await page.evaluate(() => {
    const w = window as unknown as {
      canvasWidths: string[];
      restoreSetProperty?: typeof CSSStyleDeclaration.prototype.setProperty;
    };
    CSSStyleDeclaration.prototype.setProperty = w.restoreSetProperty!;
    return w.canvasWidths;
  });
  expect(widths.length).toBeGreaterThan(0);
  /* One callback can carry the canvas and the body in the same frame; two is the ceiling. */
  expect(widths.length).toBeLessThanOrEqual(2);
  expect(new Set(widths).size).toBe(1);
});

test("a tab or a file row changes at once; only a hover fill fades", async ({ page }) => {
  /*
   * Decisions 6.0 and 6.1: the 120ms fill is under the pointer. The transition belongs to `:hover`,
   * so becoming the front tab or the current file row is instant, even while the pointer is on it;
   * only a row that is merely hovered reads the fast duration.
   */
  await page.setViewportSize({ width: 1440, height: 900 });
  await board(page, true);

  const current = page.locator(".dag-sidebar__row--on").first();
  await expect(current).toBeVisible();
  expect(await current.evaluate((el) => getComputedStyle(el).transitionDuration)).toBe("0s");

  /* A hover fill still moves, at the fast token; selecting that row makes it instant. */
  const other = page.locator('.dag-sidebar__row[data-dag-sidebar-file$="/job"]');
  await other.hover();
  expect(await other.evaluate((el) => getComputedStyle(el).transitionDuration)).toBe("0.12s");
  await other.click({ modifiers: ["Control"] });
  const selected = page.locator('.dag-sidebar__line[aria-selected="true"] > .dag-sidebar__row');
  await expect(selected).toHaveCount(1);
  expect(await selected.evaluate((el) => getComputedStyle(el).transitionDuration)).toBe("0s");

  /* A tab change: the new front tab is selected and still under the pointer. */
  await page.locator("[data-dag-doctab-new]").click();
  await expect(page.locator("[data-dag-welcome]")).toBeVisible();
  await page.locator("[data-dag-doctab]").first().click();
  await expect(page.locator('[data-dag-item="a"]')).toBeVisible({ timeout: 10_000 });
  const front = page.locator('[data-dag-doctab][aria-selected="true"]');
  await expect(front).toBeVisible();
  expect(await front.evaluate((el) => getComputedStyle(el).transitionDuration)).toBe("0s");
});

test("a tab brought forward with Details open does not play the arrival", async ({ page }) => {
  test.setTimeout(60_000);
  /*
   * A task's properties are its Details and are open by preference, so going Home and coming back
   * un-hides the frame. That is a page arriving, not a press: `Shell` sets `data-dag-arriving` only
   * when the tenant opens on the page already in front. Record every entrance the frame starts, so
   * a 160ms one cannot be missed.
   */
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/?note=${name("job")}`);
  await expect(page.locator(`[data-dag-note-view="${name("job")}"][data-dag-ready]`)).toBeVisible({
    timeout: 20_000,
  });
  await expect(frame(page)).toHaveAttribute("data-dag-sidepanel", "details");
  await expect(frame(page)).toBeVisible();
  await page.evaluate(() => {
    const w = window as unknown as { panelAnimations: string[] };
    w.panelAnimations = [];
    const el = document.querySelector(".dag-sidepanel")!;
    el.addEventListener("animationstart", (e) => {
      if (e.target === el) w.panelAnimations.push((e as AnimationEvent).animationName);
    });
  });

  /* Home in front shuts the panel; the task keeps its properties open on its tab. */
  await page.locator("[data-dag-doctab-new]").click();
  await expect(page.locator("[data-dag-welcome]")).toBeVisible();
  await expect(frame(page)).toBeHidden();

  /* Back on the task, the properties un-hide the panel and start nothing. */
  await page.locator("[data-dag-doctab]").first().click();
  await expect(page.locator(`[data-dag-note-view="${name("job")}"][data-dag-ready]`)).toBeVisible({
    timeout: 20_000,
  });
  await expect(frame(page)).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { panelAnimations: string[] }).panelAnimations)).toEqual([]);

  /* And the press on the page in front is still an arrival: the rule was narrowed, not removed. */
  await page.evaluate(() => {
    (window as unknown as { panelAnimations: string[] }).panelAnimations = [];
  });
  await details(page).click();
  await expect(frame(page)).toBeHidden();
  await details(page).click();
  await expect(frame(page)).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { panelAnimations: string[] }).panelAnimations))
    .toEqual(["dag-arrive-right"]);
});

test("one tenant at a time: the open one's button closes the panel, the other's swaps it", async ({ page }) => {
  await board(page);

  await details(page).click();
  await expect(inspector(page)).toBeVisible();
  await expect(details(page)).toHaveAttribute("aria-pressed", "true");

  /* The Assistant takes the column: Details is shut, not drawn beside it. */
  await assistant(page).click();
  await expect(chat(page)).toBeVisible();
  await expect(inspector(page)).toHaveCount(0);
  await expect(assistant(page)).toHaveAttribute("aria-pressed", "true");
  await expect(details(page)).toHaveAttribute("aria-pressed", "false");
  expect(await rightPanels(page)).toHaveLength(1);

  /* And Details takes it back, on the item still selected. */
  await details(page).click();
  await expect(inspector(page)).toBeVisible();
  await expect(chat(page)).toHaveCount(0);
  await expect(assistant(page)).toHaveAttribute("aria-pressed", "false");
  expect(await rightPanels(page)).toHaveLength(1);

  /* `space A` is the Assistant's button too, and swaps the same way. */
  await page.locator(".dag-viewport").focus();
  await lead(page, "a");
  await expect(chat(page)).toBeVisible();
  await expect(inspector(page)).toHaveCount(0);

  /* The open one's button closes the panel, and the page has the whole width back. */
  await assistant(page).click();
  await expect(chat(page)).toHaveCount(0);
  await expect(frame(page)).toBeHidden();
  expect(await rightPanels(page)).toHaveLength(0);
});

test("the two buttons are reached by the keyboard, show the ring, and swap the tenant with Enter", async ({ page }) => {
  await board(page);
  await details(page).focus();
  await page.keyboard.press("Enter");
  await expect(inspector(page)).toBeVisible();

  await details(page).focus();
  await page.keyboard.press("Tab");
  await expect(assistant(page)).toBeFocused();
  expect(await assistant(page).evaluate((el) => getComputedStyle(el).boxShadow)).not.toBe("none");
  await page.keyboard.press("Enter");
  await expect(chat(page)).toBeVisible();
  await expect(inspector(page)).toHaveCount(0);

  /* The panel's edge is a separator the keyboard reaches too. */
  const grip = page.locator("[data-dag-sidepanel-grip]");
  await expect(grip).toHaveAttribute("role", "separator");
  await grip.focus();
  await expect(grip).toBeFocused();
});

test("a task's properties are its Details: in the side panel, stepping aside while the Assistant holds it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/?note=${name("job")}`);
  await expect(page.locator(`[data-dag-note-view="${name("job")}"][data-dag-ready]`)).toBeVisible({ timeout: 10_000 });
  await openSidebar(page);
  const props = page.locator("[data-dag-details] [data-dag-taskbar]");
  const pills = page.locator(".dag-taskline-pills [data-dag-taskbar-status]");

  await expect(frame(page)).toHaveAttribute("data-dag-sidepanel", "details");
  await expect(frame(page).locator("[data-dag-details] [data-dag-taskbar]")).toBeVisible();
  await expect(details(page)).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => widthOf(page, ".dag-docs__pages")).toBe(808);

  /* The Assistant opens: the properties fold into the line above the text rather than sit beside it. */
  await assistant(page).click();
  await expect(chat(page)).toBeVisible();
  await expect(props).toHaveCount(0);
  await expect(pills).toBeVisible();
  await expect(details(page)).toHaveAttribute("aria-pressed", "false");

  /* Closed, they come back where they were: what this browser chose was never touched. */
  await assistant(page).click();
  await expect(frame(page).locator("[data-dag-details] [data-dag-taskbar]")).toBeVisible();

  /* And Details over the Assistant swaps them. */
  await assistant(page).click();
  await expect(props).toHaveCount(0);
  await details(page).click();
  await expect(chat(page)).toHaveCount(0);
  await expect(frame(page).locator("[data-dag-details] [data-dag-taskbar]")).toBeVisible();
  expect(await rightPanels(page)).toHaveLength(1);
});

test("on a phone the panel is a sheet over the window, and nothing is left under it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/?board=${name("a")}`);
  await expect(page.locator('[data-dag-item="a"]')).toBeVisible({ timeout: 10_000 });
  await assistant(page).click();
  await expect(chat(page)).toBeVisible();
  const box = (await frame(page).boundingBox())!;
  expect([Math.round(box.x), Math.round(box.y), Math.round(box.width), Math.round(box.height)]).toEqual([0, 0, 390, 844]);
  /* The topmost thing at the sheet's corners and middle is the sheet, never a bar drawn over it. */
  const tops = await page.evaluate(() =>
    [
      [8, 60],
      [382, 60],
      [195, 422],
      [8, 836],
      [382, 836],
    ].map(([x, y]) => Boolean(document.elementFromPoint(x!, y!)?.closest("[data-dag-sidepanel]"))),
  );
  expect(tops).toEqual([true, true, true, true, true]);
  await chat(page).locator("[data-dag-assistant-panel-close]").click();
  await expect(frame(page)).toBeHidden();
});

/*
 * What gives way when the window narrows (#671, decision 3.4): the page keeps 560px. The rule is
 * arithmetic, swept at every width in `test/give-way.test.ts`; these check that the shell draws its
 * answer and that nothing a person opened closes for good.
 */
const sidebarDocked = (page: Page) => page.locator('[data-dag-sidebar][data-mode="docked"]');

test("at 1024px the sidebar steps aside for the panel, still shows from its toggle, and comes back when the window widens", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await board(page, true);
  const kept = await page.evaluate(() => localStorage.getItem("dag:sidebar"));
  await details(page).click();
  await expect(frame(page)).toHaveAttribute("data-dag-sidepanel-at", "docked");
  await expect.poll(() => widthOf(page, ".dag-docs__pages")).toBe(808);

  /* Two panels on a 1024px window used to leave the canvas 96px. */
  await page.setViewportSize({ width: 1024, height: 800 });
  await expect(sidebarDocked(page)).toHaveCount(0);
  await expect(frame(page)).toHaveAttribute("data-dag-sidepanel-at", "docked");
  await expect.poll(() => widthOf(page, ".dag-docs__pages")).toBe(664);
  await expect.poll(() => widthOf(page, ".dag-viewport")).toBe(664);

  /* Stepped aside is not put away: its toggle shows it over the page, which keeps its width. */
  const toggle = page.locator("[data-dag-sidebar-toggle]");
  await expect(toggle).toHaveAttribute("aria-label", "Show the sidebar");
  await toggle.click();
  await expect(page.locator('[data-dag-sidebar][data-mode="overlay"]')).toBeVisible();
  expect(await widthOf(page, ".dag-docs__pages")).toBe(664);
  await expect(toggle).toHaveAttribute("aria-label", "Hide the sidebar");
  await toggle.click();
  await expect(page.locator("[data-dag-sidebar]")).toHaveCount(0);

  /* Closing the panel gives the sidebar its room back, and opening it again steps it aside again. */
  await details(page).click();
  await expect(frame(page)).toBeHidden();
  await expect(sidebarDocked(page)).toBeVisible();
  await details(page).click();
  await expect(sidebarDocked(page)).toHaveCount(0);

  /* Wider again, it docks by itself: the person's choice was never written. */
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(sidebarDocked(page)).toBeVisible();
  await expect.poll(() => widthOf(page, ".dag-docs__pages")).toBe(808);
  expect(await page.evaluate(() => localStorage.getItem("dag:sidebar"))).toBe(kept);
});

test("at 800px the panel is a drawer over the page, closed by Escape or a press on the page, and docks again wider", async ({
  page,
}) => {
  await page.setViewportSize({ width: 800, height: 800 });
  await board(page);
  await details(page).click();
  await expect(inspector(page)).toBeVisible();
  await expect(frame(page)).toHaveAttribute("data-dag-sidepanel-at", "drawer");
  /* The page keeps the whole window; the drawer lies over its right edge. */
  await expect.poll(() => widthOf(page, ".dag-docs__pages")).toBe(800);
  await expect.poll(() => widthOf(page, ".dag-viewport")).toBe(800);
  const box = (await frame(page).boundingBox())!;
  expect(Math.round(box.x + box.width)).toBe(800);
  expect(Math.round(box.width)).toBe(360);

  /* Escape from inside it closes it, and the focus goes back to the button that opens it. */
  await page.locator("[data-dag-sidepanel-grip]").focus();
  await page.keyboard.press("Escape");
  await expect(frame(page)).toBeHidden();
  await expect(details(page)).toBeFocused();

  /* A press on the page closes it too. */
  await page.locator('[data-dag-item="a"]').click();
  await details(page).click();
  await expect(frame(page)).toHaveAttribute("data-dag-sidepanel-at", "drawer");
  await page.mouse.click(60, 400);
  await expect(frame(page)).toBeHidden();

  /* Open when the window widens, it docks beside the page. */
  await page.locator('[data-dag-item="a"]').click();
  await details(page).click();
  await expect(frame(page)).toHaveAttribute("data-dag-sidepanel-at", "drawer");
  await page.setViewportSize({ width: 1200, height: 800 });
  await expect(frame(page)).toHaveAttribute("data-dag-sidepanel-at", "docked");
  await expect.poll(() => widthOf(page, ".dag-docs__pages")).toBe(840);
});

test("the panel's edge stops where the page keeps its floor beside the docked sidebar", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await board(page, true);
  await details(page).click();
  await expect.poll(() => widthOf(page, ".dag-docs__pages")).toBe(808);
  const grip = page.locator("[data-dag-sidepanel-grip]");
  const g = (await grip.boundingBox())!;
  await page.mouse.move(g.x + g.width / 2, g.y + 200);
  await page.mouse.down();
  await page.mouse.move(g.x - 600, g.y + 200, { steps: 6 });
  await page.mouse.up();
  /* 1440 − 272 − 560: the page keeps its floor and the sidebar stays docked. */
  await expect.poll(() => widthOf(page, "[data-dag-sidepanel]")).toBe(608);
  await expect(sidebarDocked(page)).toBeVisible();
  expect(await widthOf(page, ".dag-docs__pages")).toBe(560);
  await grip.dblclick();
  await expect.poll(() => widthOf(page, "[data-dag-sidepanel]")).toBe(360);
});
