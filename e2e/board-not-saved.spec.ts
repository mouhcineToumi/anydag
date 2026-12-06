import fs from "node:fs";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, test, type Page } from "./fixture";

/**
 * A board write that did not land is told with its next step, and what was typed stays (#846).
 *
 * `UNREACHABLE` (the server did not answer) offers *Try again*; `COLLIDED` (the edit met another
 * writer's change to the same lines) offers *Keep mine* and *Copy my text*. Both stay until they are
 * answered or put away, and neither closes the card or resets the field the text was typed in. The
 * matrix of #833 (`failure-states.spec.ts`) checks that the form is shown; this reads what the
 * buttons do, in the file.
 *
 * One board per test: the suite runs in parallel and these write to disk.
 */

const BOARD = (card: string) => `---
title: Not saved
---

\`\`\`md {#card x=0 y=0 w=320}
${card}
\`\`\`
`;
const MINE = "The card being written.";
const THEIRS = "The card being written, by somebody else.";

let name = "";
let file = "";
test.beforeEach(({}, info) => {
  name = `e2e-not-saved-${info.testId}`;
  file = path.join(BOARDS, `${name}.board.md`);
  fs.writeFileSync(file, BOARD(MINE));
});
test.afterEach(() => fs.rmSync(file, { force: true }));

const read = () => fs.readFileSync(file, "utf8");
const notice = (page: Page) => page.locator("[data-dag-upload-problem]");
const editor = (page: Page) => page.locator('[data-dag-card-text="card"] [contenteditable="true"]');

async function open(page: Page) {
  await page.goto(`/?board=${name}`);
  await page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });
}

/** Opens the card where it is drawn and types after its text. */
async function typeInCard(page: Page, text: string) {
  await page.locator('[data-dag-item="card"]').dblclick();
  await expect(editor(page)).toBeFocused();
  await page.keyboard.press("Control+End");
  await page.keyboard.type(` ${text}`);
}

test("a card typed in while the server does not answer keeps its text, and Try again saves it", async ({ page }) => {
  await open(page);
  await page.route("**/__board/patch**", (route) => route.abort("connectionrefused"));
  await typeInCard(page, "kept");

  await expect(notice(page)).toContainText("did not answer");
  await expect(notice(page).getByRole("button", { name: "Try again" })).toBeVisible();
  /* The card is still open on what was typed, and the file is as it was. */
  await expect(editor(page)).toContainText("kept");
  expect(read()).toBe(BOARD(MINE));
  /* It waits to be answered rather than going by itself. */
  await page.waitForTimeout(9_000);
  await expect(notice(page)).toBeVisible();

  await page.unroute("**/__board/patch**");
  await notice(page).getByRole("button", { name: "Try again" }).click();
  await expect.poll(read, { timeout: 5_000 }).toContain(`${MINE} kept`);
  await expect(notice(page)).toHaveCount(0);
  await expect(editor(page)).toContainText("kept");
});

test("a move released while the server does not answer goes back, and Try again makes it", async ({ page }) => {
  await open(page);
  await page.route("**/__board/patch**", (route) => route.abort("connectionrefused"));
  const card = page.locator('[data-dag-item="card"]');
  const drawn = await card.getAttribute("style");

  const at = (await card.boundingBox())!;
  await page.mouse.move(at.x + 40, at.y + 12);
  await page.mouse.down();
  await page.mouse.move(at.x + 200, at.y + 112, { steps: 8 });
  await page.mouse.up();

  await expect(notice(page).getByRole("button", { name: "Try again" })).toBeVisible();
  await expect(card).toHaveAttribute("style", drawn!);
  expect(read()).toBe(BOARD(MINE));

  await page.unroute("**/__board/patch**");
  await notice(page).getByRole("button", { name: "Try again" }).click();
  await expect.poll(() => /\{#card x=(?!0 )/.test(read()), { timeout: 5_000 }).toBe(true);
  await expect(card).not.toHaveAttribute("style", drawn!);

  /* One entry in the history, as the move would have made: ctrl+Z puts the card back. */
  await page.keyboard.press("Control+z");
  await expect.poll(read, { timeout: 5_000 }).toBe(BOARD(MINE));
});

/** The first write that leaves the page finds the card rewritten in the same place by somebody else. */
async function collide(page: Page) {
  let once = false;
  await page.route("**/__board/patch**", (route) => {
    if (!once) {
      once = true;
      fs.writeFileSync(file, BOARD(THEIRS));
    }
    return route.fallback();
  });
}

test("a card that met another writer's text keeps what was typed, and Copy my text puts it on the clipboard", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page);
  await collide(page);
  await typeInCard(page, "mine");

  await expect(notice(page)).toContainText("changed in the same place");
  await expect(editor(page)).toContainText("mine");
  expect(read()).toBe(BOARD(THEIRS));

  await notice(page).getByRole("button", { name: "Copy my text" }).click();
  await expect(notice(page).getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${MINE} mine`);
  /* Copying is not choosing: the notice and the card stay. */
  await expect(notice(page)).toBeVisible();
  expect(read()).toBe(BOARD(THEIRS));
});

test("Keep mine writes what was typed over the other writer's,", async ({ page }) => {
  await open(page);
  await collide(page);
  await typeInCard(page, "mine");
  await expect(notice(page).getByRole("button", { name: "Keep mine" })).toBeVisible();

  await notice(page).getByRole("button", { name: "Keep mine" }).click();
  await expect.poll(read, { timeout: 5_000 }).toBe(BOARD(`${MINE} mine`));
  await expect(notice(page)).toHaveCount(0);
});

test("putting the notice away leaves the other writer's text as the file", async ({ page }) => {
  await open(page);
  await collide(page);
  await typeInCard(page, "mine");
  await expect(notice(page)).toBeVisible();

  await notice(page).locator("[data-dag-toast-dismiss]").click();
  await expect(notice(page)).toHaveCount(0);
  expect(read()).toBe(BOARD(THEIRS));
});
