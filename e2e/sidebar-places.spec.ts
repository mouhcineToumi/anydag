import fs from "node:fs";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, test, type Page } from "./fixture";

/**
 * The sidebar's place rows take the whole width of the column (#841).
 *
 * A place is a `button.dag-sidebar__act` in a `.dag-sidebar__line`, and a file is a
 * `button.dag-sidebar__row` in one: a `<button>` is shrink-to-fit unless a rule says otherwise, so a
 * place that does not say it draws its hover, current and focus grounds only as wide as its label.
 * These measure the box a person sees, at the three widths the app is drawn at, with and without
 * Tasks' twisty — never a rule's text.
 */

const folder = "e2e-sbplaces";
const BOARD = "---\ntitle: Plan\n---\n\n```md {#a x=0 y=0 w=320}\nhi\n```\n";

test.beforeEach(() => {
  fs.mkdirSync(path.join(BOARDS, folder), { recursive: true });
  fs.writeFileSync(path.join(BOARDS, folder, "plan.board.md"), BOARD);
});
test.afterEach(() => {
  fs.rmSync(path.join(BOARDS, folder), { recursive: true, force: true });
});

/* Start as a person would, with the sidebar's preference unset (`global-setup.ts` puts it away). */
test.use({
  storageState: async ({}, use) => {
    const seeded = JSON.parse(fs.readFileSync(path.resolve("e2e/.auth/state.json"), "utf8"));
    for (const o of seeded.origins) o.localStorage = o.localStorage.filter((e: { name: string }) => e.name !== "dag:sidebar");
    await use(seeded);
  },
});

interface Edges {
  left: number;
  right: number;
}

/** A box's edges, rounded to the pixel: a layout fact, not a sub-pixel one. */
async function edges(page: Page, selector: string): Promise<Edges> {
  const box = await page.locator(selector).first().boundingBox();
  if (!box) throw new Error(`${selector} has no box`);
  return { left: Math.round(box.x), right: Math.round(box.x + box.width) };
}

/** The sidebar, open: docked on a laptop, the sheet on a phone. */
async function openColumn(page: Page, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 900 });
  /* Home, not a board: nothing here is measured on a canvas, and a board's `data-dag-ready` waits on
     its layout and fonts — slow on a loaded runner, and never set by a page that is not a board
     (the flake of #876). The sidebar and its rows are what this needs, so those are what it waits for. */
  await page.goto("/");
  await expect(page.locator("[data-dag-sidebar-toggle]")).toBeVisible();
  if (width < 600) await page.locator("[data-dag-sidebar-toggle]").click();
  await expect(page.locator("[data-dag-sidebar]")).toBeVisible();
  /* The sheet rises into place: measure it where it stays. */
  await page.waitForTimeout(400);
}

const FILE = ".dag-sidebar__tree .dag-sidebar__row";

for (const width of [1440, 1024, 390]) {
  test(`at ${width}px a place's button spans its line, as a file row's does`, { tag: "@smoke" }, async ({ page }) => {
    await openColumn(page, width);
    await expect(page.locator(FILE).first()).toBeVisible();
    const file = await edges(page, FILE);

    /* Every place row, with Tasks' twisty (it has one) and without (the rest). */
    const places = await page
      .locator("[data-dag-sidebar-place]")
      .evaluateAll((els) => els.map((el) => el.getAttribute("data-dag-sidebar-place")));
    expect(places).toEqual(["home", "tasks", "calendar", "quizzes", "graph"]);
    for (const id of places) {
      const sel = `[data-dag-sidebar-place="${id}"]`;
      const line = await edges(page, `.dag-sidebar__line:has(> ${sel})`);
      const button = await edges(page, sel);
      expect(button, `${id}: the button fills its line`).toEqual(line);
      expect(button, `${id}: the line is a file row's width`).toEqual(file);
    }
    await expect(page.locator(".dag-sidebar__line--twisty")).toHaveCount(1);

    /* The places inside Tasks are the same rows, a step in. */
    const sub = page.locator("[data-dag-sidebar-task-place]");
    expect(await sub.count()).toBeGreaterThan(0);
    for (const el of await sub.all()) {
      const box = (await el.boundingBox())!;
      expect({ left: Math.round(box.x), right: Math.round(box.x + box.width) }, "a task place").toEqual(file);
    }
  });

  test(`at ${width}px the current place's ground, its ⋯ and its twisty reach the same edges`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/?tasks=week");
    /* The Tasks page is not a board, so there is no `data-dag-ready`: the row is what to wait for. */
    await expect(page.locator("[data-dag-sidebar-toggle]")).toBeVisible();
    if (width < 600) await page.locator("[data-dag-sidebar-toggle]").click();
    await expect(page.locator("[data-dag-sidebar]")).toBeVisible();
    await page.waitForTimeout(400);
    const file = await edges(page, FILE);

    /* Current: the card ground, drawn the whole width — a file row's ground is the same colour. */
    const week = page.locator('[data-dag-sidebar-task-place="week"]');
    await expect(week).toHaveAttribute("aria-current", "page");
    expect(await edges(page, '[data-dag-sidebar-task-place="week"]')).toEqual(file);
    const ground = await week.evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(ground).not.toBe("rgba(0, 0, 0, 0)");

    /* Hover a place and its tools are drawn (always, on a phone): inside the row's end, not clipped. */
    const home = page.locator('.dag-sidebar__line:has(> [data-dag-sidebar-place="home"])');
    if (width >= 600) await home.hover();
    const button = (await home.locator("> .dag-sidebar__act").boundingBox())!;
    const more = (await home.locator("[data-dag-sidebar-place-more]").boundingBox())!;
    expect(more.x).toBeGreaterThanOrEqual(button.x + button.width / 2);
    expect(more.x + more.width).toBeLessThanOrEqual(button.x + button.width);

    /* The twisty sits left of the ⋯, inside the row, and the two do not overlap. */
    const line = page.locator(".dag-sidebar__line--twisty");
    await line.hover();
    const tasksBox = (await line.locator("> .dag-sidebar__act").boundingBox())!;
    const twisty = (await line.locator(".dag-sidebar__twisty").boundingBox())!;
    const dots = (await line.locator("[data-dag-sidebar-place-more]").boundingBox())!;
    expect(twisty.x + twisty.width).toBeLessThanOrEqual(dots.x);
    expect(dots.x + dots.width).toBeLessThanOrEqual(tasksBox.x + tasksBox.width);

    /* Hover: a place's ground is a file row's hover ground. */
    const hoverGround = await page
      .locator('[data-dag-sidebar-place="calendar"]')
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    await page.locator('[data-dag-sidebar-place="calendar"]').hover();
    const hovered = await page
      .locator('[data-dag-sidebar-place="calendar"]')
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    if (width >= 600) expect(hovered).not.toBe(hoverGround);
  });
}
