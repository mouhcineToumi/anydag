import fs from "node:fs";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, test, type Page } from "./fixture";
import { openSidebar } from "./sidebar";
import { suiteVault } from "./vault";

/**
 * Details is the one home for properties (#670, decisions 3.0, 2.3 and 5.0): the selected item's,
 * then the file's, in the side panel. A property is one line, its name quiet on the left and its
 * value on the right, pressed to change — on a board (item, then file), a note, a task, a project
 * and an event. Every value writes through the writer it had before, with the file's `base`, so a
 * write over another writer's change meets the 409 and keeps both.
 *
 * Every file lives in a folder of this check's own, cleaned up by name (`side-panel.spec.ts`).
 */

let folder = "";
const name = (file: string) => `${folder}/${file}`;
const at = (file: string) => path.join(BOARDS, folder, file);
const read = (file: string) => fs.readFileSync(at(file), "utf8");

const BOARD = "---\ntitle: Launch plan\n---\n\n```md {#why x=0 y=0 w=320}\nWhy now.\n```\n";
const NOTE = "---\ntitle: Field notes\ntags: [research]\n---\nWhat we heard.\n";
const PROJECT = "---\ntitle: Launch\nkind: project\nstate: active\n---\nThe launch.\n";
const EVENT = "---\ntitle: Review\nstart: 2026-12-10T14:00:00Z\nend: 2026-12-10T15:00:00Z\n---\nGo through it.\n";
const TASK = "---\ntitle: Write the copy\nkind: task\nstate: todo\n---\nThe landing page.\n\nThe release note.\n";

test.beforeEach(async ({ page }, info) => {
  folder = `e2e-details-${info.testId.toLowerCase().replace(/[^a-z0-9]+/g, "")}`;
  fs.mkdirSync(path.join(BOARDS, folder), { recursive: true });
  fs.writeFileSync(at("plan.board.md"), BOARD);
  fs.writeFileSync(at("notes.note.md"), NOTE);
  fs.writeFileSync(at("launch.note.md"), PROJECT);
  fs.writeFileSync(at("review.note.md"), EVENT);
  fs.writeFileSync(at("copy.note.md"), TASK);
  const vault = await suiteVault(page.request);
  await expect
    .poll(
      async () => {
        const body = (await (await page.request.get("/__board/list", { params: { vault } })).json()) as {
          boards: string[];
          notes: string[];
        };
        return (
          body.boards.includes(name("plan")) && ["notes", "launch", "review", "copy"].every((n) => body.notes.includes(name(n)))
        );
      },
      { timeout: 10_000 },
    )
    .toBe(true);
});
test.afterEach(() => {
  if (folder) fs.rmSync(path.join(BOARDS, folder), { recursive: true, force: true });
  folder = "";
});

const details = (page: Page) => page.locator("[data-dag-windowrow] [data-dag-details-toggle]");
const column = (page: Page) => page.locator("[data-dag-sidepanel] [data-dag-details]");
const section = (page: Page, which: string) => column(page).locator(`[data-dag-details-section="${which}"]`);

async function note(page: Page, file: string) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/?note=${name(file)}`);
  await expect(page.locator(`[data-dag-note-view="${name(file)}"][data-dag-ready]`)).toBeVisible({ timeout: 10_000 });
}

/** Another writer changes the file while the page cannot hear about it: the next write's `base` is stale. */
async function external(page: Page, file: string, text: string): Promise<() => Promise<void>> {
  const asked: Promise<void>[] = [];
  let release = () => {};
  const held = new Promise<void>((r) => {
    release = r;
  });
  await page.route("**/__board/get*", (route) => {
    const sent = held.then(() => route.continue());
    asked.push(sent);
    return sent;
  });
  fs.writeFileSync(at(file), text);
  await expect.poll(() => asked.length, { timeout: 10_000 }).toBeGreaterThan(0);
  return async () => {
    release();
    await Promise.all(asked);
    await page.unroute("**/__board/get*");
  };
}

test("a board's Details: the item selected first, then the board's own, following the selection", { tag: "@smoke" }, async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/?board=${name("plan")}`);
  const card = page.locator('[data-dag-item="why"]');
  await expect(card).toBeVisible({ timeout: 10_000 });

  /* Nothing selected: the board's properties alone, under its title. */
  await details(page).click();
  await expect(column(page)).toHaveAttribute("data-dag-details", "board");
  await expect(section(page, "file").locator(".dag-details__label")).toHaveText("Launch plan");
  await expect(section(page, "file").locator('[data-dag-propline="flow-width"]')).toBeVisible();
  await expect(section(page, "file").locator('[data-dag-propline="backlinks"]')).toContainText("None");
  await expect(column(page).locator(".dag-inspector")).toHaveCount(0);

  /* An item picked while it is open is shown above the board's. */
  await card.click();
  const inspector = column(page).locator(".dag-inspector");
  await expect(inspector).toBeVisible();
  const above = await inspector.boundingBox();
  const below = await section(page, "file").boundingBox();
  expect(above!.y + above!.height).toBeLessThanOrEqual(below!.y + 1);

  /* The paper clicked: the selection is gone, and the board's properties stay. */
  await page.locator(".dag-viewport").click({ position: { x: 900, y: 600 } });
  await expect(inspector).toHaveCount(0);
  await expect(section(page, "file")).toBeVisible();

  /* Each line is 32px at the default text size: its name quiet on the left, its value on the right. */
  const line = section(page, "file").locator('[data-dag-propline="flow-gap"]');
  expect(Math.round((await line.boundingBox())!.height)).toBe(32);
  const label = await line.locator(".dag-propline__name").boundingBox();
  const value = await line.locator("[data-dag-board-flow-gap]").boundingBox();
  expect(label!.x).toBeLessThan(value!.x);

  /* The keyboard reaches a value, and the ring shows on it. */
  await page.locator("[data-dag-board-flow-width]").focus();
  await page.keyboard.press("Tab");
  await expect(page.locator("[data-dag-board-flow-gap]")).toBeFocused();
  expect(await page.locator("[data-dag-board-flow-gap]").evaluate((el) => getComputedStyle(el).boxShadow)).not.toBe("none");
});

test("a note's Details are its tags and what links here, and the property line stays under the title", async ({ page }) => {
  await note(page, "notes");
  await openSidebar(page);
  /* Shut by default: the tags are words on the line under the title (#679). */
  await expect(column(page)).toHaveCount(0);
  const word = page.locator('.dag-note-view [data-dag-fileline-tag="research"]');
  await expect(word).toBeVisible();

  await details(page).click();
  await expect(details(page)).toHaveAttribute("aria-pressed", "true");
  await expect(section(page, "file").locator(".dag-details__label")).toHaveText("Field notes");
  await expect(section(page, "file").locator('[data-dag-propline="tags"]')).toContainText("research");
  await expect(section(page, "file").locator('[data-dag-propline="backlinks"]')).toBeVisible();
  /* The line holds the key few and stays; Details holds them all, the tags' editor once. */
  await expect(word).toBeVisible();
  await expect(page.locator("[data-dag-note-tags]")).toHaveCount(1);

  /* A tag added in Details is written to the note. */
  const row = section(page, "file").locator("[data-dag-note-tags]");
  await row.locator("[data-dag-tag-add]").click();
  await row.locator("[data-dag-tag-input]").fill("launch");
  await page.keyboard.press("Enter");
  await expect.poll(() => read("notes.note.md"), { timeout: 5_000 }).toMatch(/tags: \[research, launch\]/);
});

test("a project's state is pressed to change it in Details, from the pointer and the keyboard", async ({ page }) => {
  await note(page, "launch");
  await openSidebar(page);
  await details(page).click();
  const state = section(page, "project").locator("[data-dag-projectbar-state-pick]");
  await expect(state).toHaveText(/Active/);
  await expect(page.locator('.dag-note-view [data-dag-fileline-project-state="active"]')).toBeVisible();

  await state.click();
  await page.locator('[data-dag-projectbar-menu] [data-dag-projectbar-state="paused"]').click();
  await expect.poll(() => read("launch.note.md"), { timeout: 5_000 }).toContain("\nstate: paused\n");
  await expect(state).toHaveText(/Paused/);
  /* The line under the title says the same, from the same file. */
  await expect(page.locator('.dag-note-view [data-dag-fileline-project-state="paused"]')).toBeVisible();

  /* A key pressed first makes the next focus the keyboard's, which is when the ring shows. */
  await page.keyboard.press("Shift");
  await state.focus();
  expect(await state.evaluate((el) => getComputedStyle(el).boxShadow)).not.toBe("none");
  await page.keyboard.press("Enter");
  await expect(page.locator("[data-dag-projectbar-menu]")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-dag-projectbar-menu]")).toHaveCount(0);
});

test("an event's place is written from its line in Details", async ({ page }) => {
  await note(page, "review");
  await openSidebar(page);
  await details(page).click();
  await expect(page.locator(".dag-note-view [data-dag-fileline-when]")).toBeVisible();
  const where = section(page, "event").locator("[data-dag-eventbar-where]");
  await where.click();
  await where.fill("Room 4");
  await page.keyboard.press("Enter");
  await expect.poll(() => read("review.note.md"), { timeout: 5_000 }).toContain("\nwhere: Room 4\n");
  await expect(page.locator(".dag-note-view [data-dag-fileline-where]")).toHaveText("Room 4");
  await expect(section(page, "event").locator("[data-dag-eventbar-start-day]")).toHaveValue("2026-12-10");
});

test("a task's field written from Details over another writer's change meets the 409 and keeps both", async ({ page }) => {
  await note(page, "copy");
  await openSidebar(page);
  /* A task's Details is open until it is folded. */
  await expect(section(page, "task")).toBeVisible();
  let refused = 0;
  page.on("response", (r) => {
    if (r.url().includes("/__board/put") && r.status() === 409) refused += 1;
  });

  const done = await external(page, "copy.note.md", TASK.replace("The release note.", "The release note, theirs."));
  await section(page, "task").locator("[data-dag-taskbar-priority]").click();
  await page.locator('[data-dag-task-menu-priority="high"]').click();
  await expect.poll(() => read("copy.note.md"), { timeout: 5_000 }).toContain("\npriority: high\n");
  expect(refused).toBeGreaterThan(0);
  expect(read("copy.note.md")).toContain("The release note, theirs.");
  await expect(page.locator("[data-dag-note-conflict]")).toHaveCount(0);
  await done();
});
