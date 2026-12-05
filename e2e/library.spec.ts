import fs from "node:fs";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, test, type Page } from "./fixture";
import { lead } from "./keys";

/**
 * The component library: click to add, drag to place, a part onto its diagram.
 *
 * As in `select.spec.ts`, every check ends in the board file. What is specific here is the drop:
 * a part let go over a diagram of its type is appended to that diagram's source and nowhere else,
 * and the same part let go over the paper starts a diagram of its own.
 *
 * The library is a tray of the dock (#673): opened from there, over the canvas, and gone as soon as
 * a component lands or on Escape.
 */

const DIR = BOARDS;

const BOARD = `---
title: Build me
---

\`\`\`md {#one x=0 y=0}
The first item.
\`\`\`

\`\`\`arch {#infra x=0 y=200 title="Infra"}
service api "API"
\`\`\`
`;

let name = "";
let file = "";
test.beforeEach(({}, info) => {
  name = `e2e-scratch-${info.testId}`;
  file = path.join(DIR, `${name}.board.md`);
  fs.writeFileSync(file, BOARD);
});
test.afterEach(() => fs.rmSync(file, { force: true }));

const read = () => fs.readFileSync(file, "utf8");

async function open(page: Page) {
  await page.goto(`/?board=${name}`);
  await page.evaluate(() => localStorage.setItem("dag:library", "0"));
  await page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });
}

async function dragTo(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 20, from.y + 20, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 8 });
}

const card = (page: Page, id: string) => page.locator(`[data-dag-component="${id}"]`);
const tray = (page: Page) => page.locator("[data-dag-library]");
const toggle = (page: Page) => page.locator("[data-dag-library-toggle]");
const search = (page: Page) => page.locator("[data-dag-library-search]");

/** The tray, from the dock's own button. */
async function openTray(page: Page) {
  await toggle(page).click();
  await expect(tray(page)).toBeVisible();
}

const width = async (page: Page) => (await page.locator(".dag-viewport").boundingBox())!.width;

/** Where to press on a card: the list scrolls, and a part is below the fold of a 1200px window. */
async function cardAt(page: Page, id: string) {
  const c = card(page, id);
  await c.scrollIntoViewIfNeeded();
  const b = (await c.boundingBox())!;
  return { x: b.x + 30, y: b.y + 15 };
}

test("a remembered tray comes back without rising; opening it does rise", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("dag:library", "1"));
  await page.goto(`/?board=${name}`);
  await expect(tray(page)).toBeVisible({ timeout: 20_000 });
  /* A flag brought it back, not a press: no entrance. */
  await expect(tray(page)).not.toHaveAttribute("data-dag-arriving", "");

  await toggle(page).click();
  await expect(tray(page)).toHaveCount(0);
  await openTray(page);
  await expect(tray(page)).toHaveAttribute("data-dag-arriving", "");
});

test("the pointer opens the tray from the dock, searches it and closes it", async ({ page }) => {
  await open(page);
  await expect(tray(page)).toHaveCount(0);
  const before = await width(page);
  await openTray(page);
  /* Over the canvas, not beside it: the drawing is as wide as it was. */
  expect(await width(page)).toBe(before);
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "true");
  await expect(search(page)).toBeFocused();
  await expect(card(page, "note")).toBeVisible();
  await expect(card(page, "part-arch-service")).toBeVisible();

  await search(page).fill("erd table");
  await expect(card(page, "part-erd-entity")).toBeVisible();
  await expect(card(page, "note")).toHaveCount(0);

  /* Above the dock, which it neither covers nor takes a press from. */
  const box = (await tray(page).boundingBox())!;
  const dock = (await page.locator("[data-dag-dock]").boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(dock.y);

  await toggle(page).click();
  await expect(tray(page)).toHaveCount(0);
  await openTray(page);
  await page.locator("[data-dag-library] .dag-panel__clear").click();
  await expect(tray(page)).toHaveCount(0);

  /* Remembered. */
  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });
  await expect(tray(page)).toHaveCount(0);
});

test("the keyboard opens the tray, closes it with Escape and gets the focus back", async ({ page }) => {
  await open(page);
  /* From the dock's button, which gets the focus back. */
  await toggle(page).focus();
  await page.keyboard.press("Enter");
  await expect(search(page)).toBeFocused();
  /* Escape empties a search first, then closes. */
  await page.keyboard.type("truck");
  await page.keyboard.press("Escape");
  await expect(search(page)).toHaveValue("");
  await page.keyboard.press("Escape");
  await expect(tray(page)).toHaveCount(0);
  await expect(toggle(page)).toBeFocused();

  /* From the board, by the leader, and the leader closes it from the empty search. */
  await page.locator(".dag-viewport").focus();
  await lead(page, "l");
  await expect(search(page)).toBeFocused();
  await lead(page, "l");
  await expect(tray(page)).toHaveCount(0);
  await expect(page.locator(".dag-viewport")).toBeFocused();
  expect(read()).toBe(BOARD);

  /* Escape from the tray's own buttons, and from the board with the tray still open. */
  await lead(page, "l");
  await page.keyboard.press("Tab");
  await expect(page.locator("[data-dag-library] .dag-panel__clear")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(tray(page)).toHaveCount(0);
});

test("Escape lets go of the tray before what is selected under it", async ({ page }) => {
  await open(page);
  await page.locator('[data-dag-item="one"]').click();
  await openTray(page);
  await page.locator(".dag-viewport").focus();
  await page.keyboard.press("Escape");
  await expect(tray(page)).toHaveCount(0);
  await expect(page.locator("[data-dag-selected]")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-dag-selected]")).toHaveCount(0);
});

test("the keyboard places a component, and Shift+Enter appends a part to the selected diagram", async ({ page }) => {
  await open(page);
  await openTray(page);
  await search(page).fill("hexagon");
  await card(page, "part-sketch-hexagon").focus();
  await page.keyboard.press("Enter");
  await expect(tray(page)).toHaveCount(0);
  await expect(page.locator(".dag-viewport")).toBeFocused();
  await expect.poll(read, { timeout: 5_000 }).toMatch(/```sketch \{#sketch-[a-z0-9]{4}[^}]*\}\nhexagon hexagon1/);

  /* Drawn and selected, so the click below is not undone by the new item arriving after it: the page
     is a round trip behind the file. */
  await expect(page.locator('[data-dag-type="sketch"][data-dag-selected]')).toBeVisible();

  /* The one selected item is the arch diagram: a part of its type joins its source. */
  const infra = (await page.locator('[data-dag-item="infra"]').boundingBox())!;
  await page.mouse.click(infra.x + 8, infra.y + 8);
  await expect(page.locator('[data-dag-item="infra"][data-dag-selected]')).toHaveCount(1);
  await openTray(page);
  await card(page, "part-arch-store").focus();
  await page.keyboard.press("Shift+Enter");
  await expect(tray(page)).toHaveCount(0);
  await expect.poll(read, { timeout: 5_000 }).toContain('service api "API"\n\nstore db1 "Store" icon=database\n```');
  expect((read().match(/```arch/g) ?? []).length).toBe(1);
});

test("a click adds the component in the middle of the view and opens it for editing", { tag: "@smoke" }, async ({ page }) => {
  await open(page);
  await openTray(page);
  await card(page, "table").click();
  /* Placed, so the tray has done its work. */
  await expect(tray(page)).toHaveCount(0);
  await expect
    .poll(read, { timeout: 5_000 })
    .toMatch(/```md \{#md-[a-z0-9]{4} w=520 x=-?\d+ y=-?\d+\}\n\| name \| type \| note \|/);
  /* Its text opens on the card, as rich text: a table to type into, not its Markdown (#145).
     The editor is a chunk fetched the first time a card is opened, and a loaded suite can take
     longer than an assertion's 5 s to fetch and build BlockNote — the note's own checks wait
     15–30 s for it. Wait for the editor itself, then for the caret it takes when it is ready. */
  const text = page.locator('[data-dag-card-text] [contenteditable="true"]');
  await expect(text).toBeAttached({ timeout: 20_000 });
  await expect(text).toBeFocused();
  await expect(page.locator("[data-dag-card-text] table")).toHaveCount(1);
  await expect(page.locator("[data-dag-inspector]")).toHaveCount(0);
  await expect(page.locator('[data-dag-type="md"] table')).toHaveCount(1);
});

test("a diagram starter draws, which is the only route to one now", async ({ page }) => {
  /*
   * The toolbar's Diagram dropdown is gone: `TEMPLATES[type]` is `render(TEMPLATE_BY_TYPE.get(t))`
   * — byte for byte the library entry this clicks — so the two controls emitted the same text and
   * this one names the type, describes it and can be dropped where you want it. What the deleted
   * test proved is worth keeping though: a starter is a *drawing*, not an error card.
   */
  await open(page);
  await openTray(page);
  const starter = card(page, "diagram-state");
  await starter.scrollIntoViewIfNeeded();
  await starter.click();
  await expect.poll(read, { timeout: 5_000 }).toMatch(/```state \{#state-[a-z0-9]{4}[^}]*\}\nstate draft "Draft"/);
  await expect(page.locator('[data-dag-type="state"] .dag-frame')).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('[data-dag-type="state"] .dag-error')).toHaveCount(0);
});

test("a drag places the component where it is let go", async ({ page }) => {
  await open(page);
  await openTray(page);
  const from = await cardAt(page, "note");
  const vp = (await page.locator(".dag-viewport").boundingBox())!;
  const to = { x: vp.x + 120, y: vp.y + vp.height - 120 };
  await dragTo(page, from, to);
  await expect(page.locator(".dag-ghost")).toBeVisible();
  /* Read the view before the drop: new content refits it, and the drop was computed against the
     view as it was. */
  const want = await page.evaluate(
    ([x, y]) => {
      const box = document.querySelector(".dag-viewport")!.getBoundingClientRect();
      const m = new DOMMatrix(getComputedStyle(document.querySelector(".dag-layer")!).transform);
      return { x: (x - box.left - m.e) / m.a, y: (y - box.top - m.f) / m.a };
    },
    [to.x, to.y],
  );
  await page.mouse.up();
  await expect(tray(page)).toHaveCount(0);

  await expect.poll(read, { timeout: 5_000 }).toMatch(/```md \{#md-[a-z0-9]{4} note w=320 x=-?\d+ y=-?\d+\}\nA note\.\n```/);
  /* Where the pointer was, on the grid: the new item's top-left corner is within a grid step. */
  const got = /note w=320 x=(-?\d+) y=(-?\d+)/.exec(read())!;
  expect(Math.abs(Number(got[1]) - want.x)).toBeLessThanOrEqual(8);
  expect(Math.abs(Number(got[2]) - want.y)).toBeLessThanOrEqual(8);
});

test("a drag that never leaves the tray places nothing, and Escape gives one up", async ({ page }) => {
  await open(page);
  await openTray(page);
  const from = await cardAt(page, "note");
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 30, from.y + 30, { steps: 4 });
  await page.mouse.up();
  await expect(tray(page)).toBeVisible();

  const vp = (await page.locator(".dag-viewport").boundingBox())!;
  await dragTo(page, from, { x: vp.x + 80, y: vp.y + 80 });
  await expect(tray(page)).toHaveAttribute("data-dag-library-aside", "");
  await page.keyboard.press("Escape");
  await expect(page.locator(".dag-ghost")).toBeHidden();
  await expect(tray(page)).not.toHaveAttribute("data-dag-library-aside", "");
  await page.mouse.up();
  await expect(tray(page)).toBeVisible();
  expect(read()).toBe(BOARD);
});

test("the tray steps aside for a drag, so the paper under it is a place to drop", async ({ page }) => {
  await open(page);
  await openTray(page);
  const box = (await tray(page).boundingBox())!;
  const from = await cardAt(page, "note");
  await dragTo(page, from, { x: box.x - 40, y: box.y - 40 });
  await expect(tray(page)).toHaveAttribute("data-dag-library-aside", "");
  /* Back over where the tray was, and let go. */
  await page.mouse.move(box.x + box.width - 80, box.y + box.height - 80, { steps: 8 });
  await page.mouse.up();
  await expect(tray(page)).toHaveCount(0);
  await expect.poll(read, { timeout: 5_000 }).toMatch(/```md \{#md-[a-z0-9]{4} note w=320/);
});

for (const [w, h] of [
  [1440, 900],
  [1024, 768],
  [800, 700],
  [390, 844],
] as const) {
  test(`at ${w}x${h} the tray fits the window and covers no bar`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await open(page);
    /* On a phone the dock has no library button; the leader is the way in with a keyboard. */
    if (w < 720) {
      await page.locator(".dag-viewport").focus();
      await lead(page, "l");
    } else await openTray(page);
    await expect(tray(page)).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(() => {
          const box = (sel: string) => document.querySelector(sel)!.getBoundingClientRect();
          const tray = box("[data-dag-library]");
          const over = ["[data-dag-dock]", "[data-dag-zoombar]"].filter((sel) => {
            const bar = box(sel);
            return !(tray.bottom <= bar.top || tray.right <= bar.left || bar.right <= tray.left);
          });
          const unreachable = Array.from(
            document.querySelectorAll<HTMLElement>(
              "[data-dag-dock] button, [data-dag-zoombar] button, .dag-library__head input, .dag-library__head button",
            ),
          ).filter((el) => {
            const r = el.getBoundingClientRect();
            if (!r.width) return false;
            const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
            return !hit || !el.contains(hit);
          });
          return {
            over,
            unreachable: unreachable.map((el) => el.getAttribute("aria-label")),
            inside: tray.left >= 0 && tray.right <= innerWidth && tray.top >= 0,
          };
        }),
      )
      .toEqual({ over: [], unreachable: [], inside: true });
  });
}

test("a part dropped on a diagram of its type is appended to its source", async ({ page }) => {
  await open(page);
  await openTray(page);
  const from = await cardAt(page, "part-arch-store");
  const infra = (await page.locator('[data-dag-item="infra"]').boundingBox())!;
  await dragTo(page, from, { x: infra.x + infra.width / 2, y: infra.y + 40 });
  /* The diagram under the pointer is marked as the drop target. */
  await expect(page.locator('[data-dag-item="infra"]')).toHaveAttribute("data-dag-drop", "");
  await page.mouse.up();

  await expect.poll(read, { timeout: 5_000 }).toContain('service api "API"\n\nstore db1 "Store" icon=database\n```');
  /* Nothing else changed, and the diagram is open for naming. */
  expect((read().match(/```arch/g) ?? []).length).toBe(1);
  await expect(page.locator(".dag-inspector__type")).toHaveAttribute("data-dag-inspector-type", "arch");
  await expect(page.locator('[data-dag-item="infra"] [data-dag-node="db1"]')).toBeVisible({ timeout: 10_000 });
});

test("a part dropped on the paper starts a diagram of its own, and never lands on the wrong type", async ({ page }) => {
  await open(page);
  await openTray(page);
  const from = await cardAt(page, "part-erd-entity");
  /* Over the arch diagram — the wrong type — so it is not a drop target. */
  const infra = (await page.locator('[data-dag-item="infra"]').boundingBox())!;
  await dragTo(page, from, { x: infra.x + infra.width / 2, y: infra.y + 40 });
  await expect(page.locator('[data-dag-item="infra"]')).not.toHaveAttribute("data-dag-drop", "");
  await page.mouse.up();

  await expect
    .poll(read, { timeout: 5_000 })
    .toMatch(
      /```erd \{#erd-[a-z0-9]{4} x=-?\d+ y=-?\d+\}\nentity table1 \{ id uuid pk; name text; created_at timestamptz \}\n```/,
    );
  expect(read()).toContain('service api "API"\n```');
});
