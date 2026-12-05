import { expect, test, type Page } from "./fixture";

/**
 * The chrome's motion comes from one place (#206, #682).
 *
 * Every transition and arrival reads `--dag-ui-motion-fast` or `--dag-ui-motion-base` (the five
 * periods that are not arrivals are chrome-local `--motion-*` names), and one
 * `prefers-reduced-motion` block in `chrome.css` sets both durations to 0. Before, eight blocks
 * each turned one rule off, and a rule added later had to remember to bring its own. This reads
 * what the browser computed rather than the stylesheet, on controls the page draws for itself, so
 * a duration typed past the tokens shows up here as a number that does not go to zero. The new
 * shell's arrivals (#682) are read the same way: the side panel, a drawer, a sheet, the dock's
 * tray, a toast, a menu, a tooltip and a fill under the pointer, both with and without the
 * person's reduced-motion preference.
 */

async function home(page: Page): Promise<void> {
  await page.goto("/");
  /* Home draws no board, so it never says `data-dag-ready`; the welcome card is its whole page. */
  await expect(page.locator("[data-dag-welcome]")).toBeVisible({ timeout: 20_000 });
}

/** The computed transition and animation durations of one element of each motion family. */
async function durations(page: Page) {
  return page.evaluate(() => {
    /* Drawn here rather than found: each is a class the chrome styles, so what is read is the
       stylesheet's rule and not whichever page happens to be open. Taken away again after. */
    const made: HTMLElement[] = [];
    const make = (tag: string, className: string, parent: HTMLElement = document.body) => {
      const el = document.createElement(tag);
      el.className = className;
      parent.append(el);
      made.push(el);
      return el;
    };
    const sw = make("input", "dag-switch");
    const chev = make("span", "dag-sidebar__chev");
    const bar = make("span", "dag-run__progress-bar");
    const spin = make("span", "dag-prompt__spin");
    /* The new shell's arrivals (#682): what comes from outside the page at the base duration, and
       what opens under the pointer at the fast one. Each is a class the chrome styles, drawn here
       rather than found, so the rule is read even when no such surface is open. */
    const panel = make("div", "dag-sidepanel");
    panel.dataset.dagArriving = "";
    const tray = make("div", "dag-library");
    tray.dataset.dagArriving = "";
    const menu = make("div", "");
    menu.setAttribute("role", "menu");
    const tip = make("span", "dag-tip__bubble");
    const toast = make("div", "dag-toast");
    const drawer = make("div", "dag-sidebar");
    drawer.dataset.mode = "overlay";
    const sheet = make("div", "dag-sidebar");
    sheet.dataset.sheet = "";
    const css = (el: HTMLElement, pseudo?: string) => getComputedStyle(el, pseudo);
    const out = {
      fast: getComputedStyle(document.documentElement).getPropertyValue("--dag-ui-motion-fast").trim(),
      base: getComputedStyle(document.documentElement).getPropertyValue("--dag-ui-motion-base").trim(),
      switch: css(sw).transitionDuration,
      knob: css(sw, "::before").transitionDuration,
      chev: css(chev).transitionDuration,
      bar: css(bar).transitionDuration,
      spin: css(spin).animationName,
      panel: css(panel).animationDuration,
      tray: css(tray).animationDuration,
      menu: css(menu).animationDuration,
      tip: css(tip).animationDuration,
      toast: css(toast).animationDuration,
      drawer: css(drawer).animationDuration,
      sheet: css(sheet).animationDuration,
    };
    for (const el of made) el.remove();
    return out;
  });
}

/**
 * A fill is a transition only while the pointer is on it (#682): the transition belongs to `:hover`,
 * so a selected or current control is instant. Draw a probe, hover it, read it, take it away.
 */
async function hoverFill(page: Page): Promise<string> {
  await page.evaluate(() => {
    const el = document.createElement("button");
    el.className = "dag-button dag-motion-probe";
    el.textContent = "probe";
    Object.assign(el.style, { position: "fixed", top: "0", left: "0", zIndex: "9999" });
    document.body.append(el);
  });
  await page.locator(".dag-motion-probe").hover();
  const value = await page.locator(".dag-motion-probe").evaluate((el) => getComputedStyle(el).transitionDuration);
  await page.evaluate(() => document.querySelector(".dag-motion-probe")?.remove());
  return value.split(",")[0]!.trim();
}

test("transitions read the theme's two durations", async ({ page }) => {
  await home(page);
  const d = await durations(page);
  expect(d.fast).toBe("120ms");
  expect(d.base).toBe("160ms");
  expect(d.switch).toBe("0.16s");
  expect(d.knob).toBe("0.16s");
  expect(d.chev).toBe("0.12s");
  expect(d.bar).toBe("0.16s");
  expect(d.spin).toBe("dag-prompt-spin");
  /* A fill under the pointer, a menu and a tooltip are the fast duration; the arrivals are base. */
  expect(await hoverFill(page)).toBe("0.12s");
  expect(d.menu).toBe("0.12s");
  expect(d.tip).toBe("0.12s");
  expect(d.panel).toBe("0.16s");
  expect(d.drawer).toBe("0.16s");
  expect(d.sheet).toBe("0.16s");
  expect(d.tray).toBe("0.16s");
  expect(d.toast).toBe("0.16s");
});

test("asking for less motion stops every one of them from one block", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await home(page);
  const d = await durations(page);
  expect(d.fast).toBe("0ms");
  expect(d.base).toBe("0ms");
  expect(d.switch).toBe("0s");
  expect(d.knob).toBe("0s");
  expect(d.chev).toBe("0s");
  expect(d.bar).toBe("0s");
  /* Every arrival and every fill is still named, but asks for no time at all. */
  expect(await hoverFill(page)).toBe("0s");
  expect(d.panel).toBe("0s");
  expect(d.drawer).toBe("0s");
  expect(d.sheet).toBe("0s");
  expect(d.tray).toBe("0s");
  expect(d.menu).toBe("0s");
  expect(d.tip).toBe("0s");
  expect(d.toast).toBe("0s");
  /* A spinner has a period rather than a duration, so it stops instead. */
  expect(d.spin).toBe("none");
});
