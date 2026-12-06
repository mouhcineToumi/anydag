import { expect, test, type Locator, type Page } from "./fixture";

/**
 * The composer's model picker says which model the next message goes to, at the side panel's own width
 * (#863). At 360px the row holds the vault chip, the model, the effort, the expand toggle and Send, and
 * the model's button once cut itself down to its first letter — *S* for *Sonnet 5.5* — while the effort
 * beside it kept all the room.
 *
 * The models are the route's answer, mocked here: the check is about the words the button draws, not
 * about which harnesses this machine has, and it runs no model. **What is asserted is what is
 * drawn**, not what the DOM holds: an ellipsis keeps every letter in `textContent` and shows one, so
 * the check measures each word's box against the button's.
 */

interface Model {
  id: string;
  label: string;
}

async function mockModels(page: Page, provider: string, label: string, models: Model[]): Promise<void> {
  await page.route("**/__board/chat/models*", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        fake: true,
        providers: [
          { provider, label, available: true, default: models[0]!.id, models, efforts: ["", "low", "medium", "high", "max"] },
        ],
      }),
    }),
  );
}

/** The words of the model's name that are drawn whole inside the button, in order. */
async function drawn(button: Locator): Promise<string> {
  return button.evaluate((el) => {
    const current = el.querySelector(".dag-modelpicker__current");
    if (!current) return "";
    const clip = current.getBoundingClientRect();
    const words = [
      ...current.querySelectorAll<HTMLElement>(".dag-modelpicker__head, .dag-modelpicker__tail > span:not([aria-hidden])"),
    ];
    return words
      .filter((w) => {
        const r = w.getBoundingClientRect();
        /* Inside the box the words are clipped to, and on its first line. */
        return (
          r.width > 0 &&
          r.left >= clip.left - 0.5 &&
          r.right <= clip.right + 0.5 &&
          r.top >= clip.top - 0.5 &&
          r.bottom <= clip.bottom + 0.5
        );
      })
      .map((w) => w.textContent)
      .join(" ");
  });
}

/** Nothing on the composer's row is pushed past the composer, and Send is still inside it. */
async function rowFits(page: Page, root: Locator): Promise<void> {
  const row = root.locator(".dag-chat-composer__row");
  const overflow = await row.evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  const composer = (await root.locator("[data-dag-chat-composer]").boundingBox())!;
  const send = (await root.locator("[data-dag-chat-send]").boundingBox())!;
  expect(send.x + send.width).toBeLessThanOrEqual(composer.x + composer.width);
  /* One row: the vault chip and Send share a line. */
  const scope = (await root.locator("[data-dag-chat-scope]").boundingBox())!;
  expect(Math.abs(send.y - scope.y)).toBeLessThan(8);
  void page;
}

async function openPanel(page: Page, width: number): Promise<Locator> {
  await page.setViewportSize({ width, height: 900 });
  await page.goto("/?tasks=1");
  await page.locator("[data-dag-assistant-toggle]").click();
  const panel = page.locator("[data-dag-assistant-panel]");
  await expect(panel.locator("[data-dag-chat-input]")).toBeVisible({ timeout: 15_000 });
  return panel;
}

for (const width of [1440, 1024]) {
  test(`the panel's model picker names the model at ${width}px, and the long names lose their ends`, async ({ page }) => {
    await mockModels(page, "claude", "Claude Code", [{ id: "claude-sonnet-5-5", label: "Sonnet 5.5" }]);
    const panel = await openPanel(page, width);
    const picker = panel.locator("button[data-dag-chat-model]");
    await expect(picker).toContainText("Sonnet 5.5");
    expect(await page.locator("[data-dag-sidepanel]").evaluate((el) => Math.round(el.getBoundingClientRect().width))).toBe(360);

    /* The name, not a letter of it: the first word is drawn whole, and in this panel so is the version. */
    expect(await drawn(picker)).toBe("Sonnet 5.5");
    /* The tooltip and the label say all of it, and the provider the name does not. */
    await expect(picker).toHaveAttribute("aria-label", "Model: Sonnet 5.5");
    await expect(picker).toHaveAttribute("title", /Sonnet 5\.5 · Claude Code \(claude-sonnet-5-5\)/);
    await rowFits(page, panel);
    if (width === 1440) await expect(panel.locator("[data-dag-chat-composer]")).toHaveScreenshot("assistant-composer-panel.png");

    /* A longer name gives up its end a word at a time, never its first word and never half of one. */
    await page.unrouteAll();
    await mockModels(page, "opencode", "OpenCode", [{ id: "opencode-go/deepseek-v4.1-flash", label: "DeepSeek V4.1 Flash" }]);
    await page.reload();
    await page.locator("[data-dag-assistant-toggle]").click();
    await expect(panel.locator("[data-dag-chat-input]")).toBeVisible({ timeout: 15_000 });
    const long = panel.locator("button[data-dag-chat-model]");
    await expect(long).toContainText("DeepSeek V4.1 Flash");
    const shown = await drawn(long);
    expect("DeepSeek V4.1 Flash".startsWith(shown)).toBe(true);
    expect(shown.split(" ")[0]).toBe("DeepSeek");
    await expect(long).toHaveAttribute("aria-label", "Model: DeepSeek V4.1 Flash");
    await rowFits(page, panel);
    /* The effort is still its own control, with all of its options. */
    await expect(panel.locator("select[data-dag-chat-effort] option")).toHaveCount(5);
  });
}

test("the Assistant page's model picker shows the whole name", async ({ page }) => {
  await mockModels(page, "opencode", "OpenCode", [{ id: "opencode-go/deepseek-v4.1-flash", label: "DeepSeek V4.1 Flash" }]);
  for (const width of [1440, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/?chat=new");
    const root = page.locator("[data-dag-assistant-page]");
    const picker = root.locator("button[data-dag-chat-model]");
    await expect(picker).toContainText("DeepSeek V4.1 Flash");
    expect(await drawn(picker)).toBe("DeepSeek V4.1 Flash");
    await rowFits(page, root);
  }
});
