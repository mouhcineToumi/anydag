import fs from "node:fs";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, test, type Page } from "./fixture";
import { suiteVault } from "./vault";

/**
 * The controls pressed most, on a phone (#857, J-SHELL, decisions 3.4 and 5.1 of the design refresh):
 * under 720px the page header's main action — *New*, *New row*, *Practice*, *New chat* — and the
 * capture row of the task pages (*Status*, *Priority*, *Project*, *Due date*), and Search's kind
 * switches, are 44px tall, a finger's. They were 24px, `sm` in a header and in a row nobody lifted.
 * At 1440px they stay the size they were: `sm` is a choice, and a desktop header is 40px.
 *
 * One list of places and what each draws; the checks measure the controls where they are drawn, so a
 * page that gains a main action without the size is a failure here and not a thing somebody finds by
 * pressing it.
 */

let folder = "";
const name = (file: string) => `${folder}/${file}`;

test.beforeEach(async ({ page }, info) => {
  folder = `e2e-phonecontrols-${info.testId.toLowerCase().replace(/[^a-z0-9]+/g, "")}`;
  fs.mkdirSync(path.join(BOARDS, folder), { recursive: true });
  fs.writeFileSync(
    path.join(BOARDS, folder, "stock.table.md"),
    "---\ntitle: Stock\n---\n\n## Stock {#stock}\n\n| Item {#item} |\n| --- |\n| Nails {#r1aaaa} |\n",
  );
  fs.writeFileSync(path.join(BOARDS, folder, "bare.table.md"), "---\ntitle: Bare\n---\n\n## Bare {#bare}\n");
  fs.writeFileSync(
    path.join(BOARDS, folder, "drill.quiz.md"),
    "---\ntitle: Drill\n---\n\n## Which is the default? {#qdef}\n\n- [x] Read committed\n- [ ] Serializable\n",
  );
  fs.writeFileSync(path.join(BOARDS, folder, "a task.md"), "---\ntitle: A task\nstatus: todo\n---\n");
  const vault = await suiteVault(page.request);
  await expect
    .poll(
      async () => {
        const body = (await (await page.request.get("/__board/list", { params: { vault } })).json()) as {
          tables: string[];
        };
        return body.tables.includes(name("stock"));
      },
      { timeout: 10_000 },
    )
    .toBe(true);
});
test.afterEach(() => {
  if (folder) fs.rmSync(path.join(BOARDS, folder), { recursive: true, force: true });
  folder = "";
});

interface Place {
  what: string;
  url: () => string;
  /** Drawn once the page is ready. */
  here: string;
  /** What the page needs done before it draws them. */
  before?: (page: Page) => Promise<void>;
  /** The controls this place draws that are a finger's, as selectors. */
  controls: string[];
}

/** The page header's main action, whatever the page: the header measures it as the part `action`. */
const ACTION = '[data-dag-pageheader] [data-dag-part="action"] button';
/** The capture row of the task pages: each pill in it. */
const CAPTURE = "[data-dag-task-new] button.dag-tasks-pill";

const PLACES: Place[] = [
  { what: "This week", url: () => "/?tasks=week", here: '[data-dag-tasks="week"]', controls: [ACTION, CAPTURE] },
  { what: "All tasks", url: () => "/?tasks=1", here: "[data-dag-tasks]", controls: [ACTION, CAPTURE] },
  { what: "Projects", url: () => "/?tasks=projects", here: "[data-dag-projects]", controls: [ACTION] },
  { what: "Inbox", url: () => "/?tasks=inbox", here: "[data-dag-tasks]", controls: [ACTION, CAPTURE] },
  { what: "the Calendar", url: () => "/?calendar=month", here: "[data-dag-calendar]", controls: [ACTION] },
  { what: "a table", url: () => `/?table=${name("stock")}`, here: "[data-dag-grid-wrap]", controls: [ACTION] },
  {
    what: "a table with no column",
    url: () => `/?table=${name("bare")}`,
    here: ".dag-grid-wrap--empty",
    controls: [ACTION, ".dag-grid__add"],
  },
  { what: "a quiz", url: () => `/?quiz=${name("drill")}`, here: "[data-dag-quiz-editor]", controls: [ACTION] },
  { what: "Quizzes", url: () => "/?quizzes=1", here: "[data-dag-quizzes]", controls: [ACTION] },
  {
    what: "Search",
    url: () => "/?search=",
    here: "[data-dag-search-page]",
    /* The kind switches are drawn once there is something to switch between. */
    before: async (page) => {
      await page.locator("[data-dag-search-input]").fill("a");
      await expect(page.locator("[data-dag-search-kind]").first()).toBeVisible({ timeout: 20_000 });
    },
    controls: ["[data-dag-search-kind]"],
  },
  { what: "the Assistant", url: () => "/?chat=new", here: "[data-dag-chat-welcome]", controls: [ACTION] },
];

/** The visible controls matching `selector`, as a name and a height. */
async function heights(page: Page, selector: string): Promise<{ name: string; height: number }[]> {
  return page.evaluate((sel) => {
    return Array.from(document.querySelectorAll<HTMLElement>(sel))
      .filter((el) => el.offsetParent !== null)
      .map((el) => ({
        name: (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 40) || el.className,
        height: Math.round(el.getBoundingClientRect().height * 100) / 100,
      }));
  }, selector);
}

for (const place of PLACES) {
  test(`${place.what}: the main action and the capture row are 44px at 390px, and the size they were at 1440px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto(place.url());
    await expect(page.locator(place.here).first()).toBeVisible({ timeout: 20_000 });
    await place.before?.(page);

    const phone: { name: string; height: number }[] = [];
    for (const selector of place.controls) phone.push(...(await heights(page, selector)));
    /* Something was measured: a page that stops drawing its action must not pass by drawing none. */
    expect(phone.length, `${place.what} draws its controls`).toBeGreaterThan(0);
    expect(
      phone.filter((c) => c.height < 44),
      `${place.what} at 390px: controls under 44px`,
    ).toEqual([]);

    /* The same controls on a desktop: `sm` is a choice there, and a header is 40px. */
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(page.locator(place.here).first()).toBeVisible();
    const desktop: { name: string; height: number }[] = [];
    for (const selector of place.controls) desktop.push(...(await heights(page, selector)));
    expect(desktop.length, `${place.what} draws its controls at 1440px`).toBeGreaterThan(0);
    for (const c of desktop) expect(c.height, `${place.what} at 1440px: ${c.name}`).toBeLessThan(32);
  });
}

/* The keys' hints are for a keyboard: a phone has none, so *C* on New and *N* on the capture row are not drawn there. */
test("the keys' hints on New and on the capture row are drawn at 1440px and not at 390px", async ({ page }) => {
  const hints = "[data-dag-pageheader] .dag-tasks-kbd, [data-dag-task-new] .dag-tasks-new__key";
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?tasks=inbox");
  await expect(page.locator("[data-dag-tasks]").first()).toBeVisible({ timeout: 20_000 });
  expect((await heights(page, hints)).length, "hints at 1440px").toBe(2);
  await page.setViewportSize({ width: 390, height: 800 });
  await expect.poll(() => heights(page, hints), { message: "hints at 390px" }).toEqual([]);
  await page.goto("/?tasks=projects");
  await expect(page.locator("[data-dag-projects]")).toBeVisible({ timeout: 20_000 });
  expect(await heights(page, hints), "Projects' New at 390px").toEqual([]);
});
