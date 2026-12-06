import { expect, type Locator, test } from "./fixture";

/**
 * **A first read that fails is said in the one form, with its way on, and Try again gets out of it** (#851).
 *
 * The matrix of `failure-states.spec.ts` checks that each page says the problem and offers a next step;
 * this checks that the step works. Each page's read is answered 500 until the check lets it through,
 * and then *Try again* is pressed: the page that was a problem is the page, and nothing says otherwise.
 */

/**
 * Presses *Try again* until the form is gone. The listing's own retry (a second, doubling) may get there
 * first, which is the same answer arriving without the press — so a button that went is not an error.
 */
async function goneAfterTryAgain(failed: Locator): Promise<void> {
  await expect(async () => {
    const again = failed.getByRole("button", { name: "Try again" });
    if (await again.count()) await again.click({ timeout: 1_000 });
    await expect(failed).toHaveCount(0, { timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
}

const unreadable = { status: 500, contentType: "application/json", body: JSON.stringify({ error: "e2e: unreadable" }) };

test("All tasks says its listing could not be read, and Try again brings the page", async ({ page }) => {
  let reading = false;
  await page.route(
    (url) => url.pathname === "/__board/list",
    (route) => (reading ? route.fallback() : route.fulfill(unreadable)),
  );
  await page.goto("/?tasks=1");
  const failed = page.locator("[data-dag-tasks-failed]");
  await expect(failed).toBeVisible({ timeout: 15_000 });
  await expect(failed).toHaveAttribute("role", "alert");
  await expect(failed).toContainText("Can't read your tasks");
  await expect(failed.getByRole("button", { name: "Try again" })).toBeVisible();
  /* Not a loading line that never ends, and not an empty vault. */
  await expect(page.locator("[data-dag-loading-page]")).toHaveCount(0);
  await expect(page.locator("[data-dag-tasks-empty]")).toHaveCount(0);

  reading = true;
  await goneAfterTryAgain(failed);
  await expect(page.locator('[data-dag-task-add="inbox"]')).toBeVisible();
});

test("the Calendar says its listing could not be read instead of drawing empty days", async ({ page }) => {
  let reading = false;
  await page.route(
    (url) => url.pathname === "/__board/list",
    (route) => (reading ? route.fallback() : route.fulfill(unreadable)),
  );
  await page.goto("/?calendar=week&date=2031-03-12");
  const failed = page.locator("[data-dag-calendar-failed]");
  await expect(failed).toBeVisible({ timeout: 15_000 });
  await expect(failed).toContainText("Can't read your calendar");
  await expect(page.getByText("Nothing yet")).toHaveCount(0);

  reading = true;
  await goneAfterTryAgain(failed);
  await expect(page.locator("[data-dag-calendar]")).toBeVisible();
});

test("the sidebar's Files say the listing could not be read in the state form, and Try again brings the rows", async ({
  page,
}) => {
  let reading = false;
  await page.route(
    (url) => url.pathname === "/__board/list",
    (route) => (reading ? route.fallback() : route.fulfill(unreadable)),
  );
  await page.goto("/?tasks=1");
  await page.locator("[data-dag-sidebar-toggle]").click();
  const failed = page.locator("[data-dag-sidebar-failed]");
  await expect(failed).toBeVisible({ timeout: 15_000 });
  await expect(failed).toHaveClass(/dag-state/);
  await expect(failed).toHaveAttribute("role", "alert");
  await expect(failed.getByRole("button", { name: "Try again" })).toBeVisible();

  reading = true;
  await goneAfterTryAgain(failed);
});

test("Settings says once that the saved copy could not be read, and Try again loads the page with it", async ({ page }) => {
  let reading = false;
  await page.route(
    (url) => url.pathname === "/api/settings",
    (route) => (reading ? route.fallback() : route.fulfill(unreadable)),
  );
  /* The suite switches the settings' sync off for every page; a person's browser has it on. */
  await page.addInitScript(() => localStorage.removeItem("dag:sync"));
  await page.goto("/?tasks=1");
  const toast = page.locator("[data-dag-settings-unread]");
  await expect(toast).toBeVisible({ timeout: 15_000 });
  await expect(toast).toHaveAttribute("role", "alert");
  await expect(toast).toContainText("Settings not read. Using this browser's copy.");
  /* Said once: pressed while the server still does not answer, it stays and there is still one. */
  await toast.getByRole("button", { name: "Try again" }).click();
  await expect(toast.getByRole("button", { name: "Try again" })).toBeVisible();
  await expect(toast).toHaveCount(1);

  reading = true;
  const loaded = page.waitForEvent("load");
  await toast.getByRole("button", { name: "Try again" }).click();
  await loaded;
  await expect(page.locator("[data-dag-tasks]")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("[data-dag-settings-unread]")).toHaveCount(0);
});

test("the × of the Settings notice puts it away", async ({ page }) => {
  await page.route(
    (url) => url.pathname === "/api/settings",
    (route) => route.fulfill(unreadable),
  );
  await page.addInitScript(() => localStorage.removeItem("dag:sync"));
  await page.goto("/?tasks=1");
  const toast = page.locator("[data-dag-settings-unread]");
  await expect(toast).toBeVisible({ timeout: 15_000 });
  await toast.locator("[data-dag-toast-dismiss]").click();
  await expect(toast).toHaveCount(0);
});
