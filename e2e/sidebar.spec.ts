import fs from "node:fs";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, test, type Page } from "./fixture";
import { clickOnHover } from "./hover";
import { vaultKey } from "./vault";

/**
 * The sidebar: the files as a tree, the account, and the way to the settings.
 *
 * **The rest of the suite runs with it put away** — `global-setup.ts` seeds `dag:sidebar=0` — so
 * these are the checks that clear that key and see what a person sees: a column open by default,
 * which puts itself away in one key and stays away.
 *
 * Each test owns a folder of its own, because the suite runs eight wide over one `boards/`.
 */

const BOARD = (title: string) => `---\ntitle: ${title}\n---\n\n\`\`\`md {#a x=0 y=0 w=320}\nhi\n\`\`\`\n`;

let id = "";
let folder = "";
const board = () => `${folder}/inner/plan`;
const other = () => `${folder}/other`;
const note = () => `${folder}/idea`;
/** A note the empty space's menu made at the top level — outside the folder this file owns. */
let made = "";

test.beforeEach(({}, info) => {
  id = info.testId.toLowerCase().replace(/[^a-z0-9]+/g, "");
  folder = `e2e-sb-${id}`;
  fs.mkdirSync(path.join(BOARDS, folder, "inner"), { recursive: true });
  fs.writeFileSync(path.join(BOARDS, `${board()}.board.md`), BOARD("Plan"));
  fs.writeFileSync(path.join(BOARDS, `${other()}.board.md`), BOARD("Other"));
  fs.writeFileSync(path.join(BOARDS, `${note()}.note.md`), "# Idea\n\nA paragraph.\n");
});
test.afterEach(() => {
  fs.rmSync(path.join(BOARDS, folder), { recursive: true, force: true });
  /* Only what this spec made, and only when it knows the name: the top-level note is outside the
     folder the beforeEach made. `rmSync` with `force` takes its `.assets` if there is one. */
  if (made) {
    fs.rmSync(path.join(BOARDS, `${made}.md`), { force: true });
    fs.rmSync(path.join(BOARDS, `${made}.assets`), { recursive: true, force: true });
    made = "";
  }
});

const sidebar = (page: Page) => page.locator("[data-dag-sidebar]");
const toggle = (page: Page) => page.locator("[data-dag-sidebar-toggle]");
const docked = (page: Page) => page.locator('[data-dag-sidebar][data-mode="docked"]');
const fileRow = (page: Page, name: string) => page.locator(`[data-dag-sidebar-file="${name}"]`);
const folderRow = (page: Page, name: string) => page.locator(`[data-dag-sidebar-folder="${name}"]`);

async function ready(page: Page): Promise<void> {
  await page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });
}

/*
 * The suite's own session, less the one key `global-setup.ts` seeds to put the sidebar away — so a
 * check here starts as a person would, in **one navigation**. It used to be a load, an edit and a
 * reload, and a reload under the Vite dev server with the suite running wide is what crashes the
 * Chromium renderer: 7 to 10 of these fourteen died with "Target crashed" at four workers or more,
 * and none at one. Read lazily, because the file only exists once `global-setup.ts` has run.
 */
test.use({
  storageState: async ({}, use) => {
    const seeded = JSON.parse(fs.readFileSync(path.resolve("e2e/.auth/state.json"), "utf8"));
    for (const o of seeded.origins) o.localStorage = o.localStorage.filter((e: { name: string }) => e.name !== "dag:sidebar");
    await use(seeded);
  },
});

/** Open a board as a person would find it: with no remembered choice about the sidebar. */
async function fresh(page: Page, url = `/?board=${board()}`): Promise<void> {
  await page.goto(url);
  if (url.includes("board=")) await ready(page);
}

test("it is open by default, and one key puts it away and remembers", { tag: "@smoke" }, async ({ page }) => {
  await fresh(page);
  await expect(docked(page)).toBeVisible();
  /* The mark is in the sidebar's header, and nowhere else: the rows above the page are the window's
     and the page's, and neither carries it (#667). */
  await expect(page.locator("[data-dag-sidebar] .dag-sidebar__logo")).toHaveCount(1);
  await expect(page.locator(".dag-toolbar__logo")).toHaveCount(0);

  await page.keyboard.press("Control+Backslash");
  await expect(sidebar(page)).toHaveCount(0);
  await expect(toggle(page)).toBeVisible();
  await expect(page.locator(".dag-toolbar__logo")).toHaveCount(0);

  await page.reload();
  await ready(page);
  await expect(sidebar(page)).toHaveCount(0);

  await page.keyboard.press("Control+Backslash");
  await expect(docked(page)).toBeVisible();
  await toggle(page).click();
  await expect(sidebar(page)).toHaveCount(0);
});

test("the toggle stays where it is, docked, away and peeking", async ({ page }) => {
  /* The toggle used to be two buttons taking turns — the header's at the column's right edge, the
     toolbar's at the window's left one — so it jumped 200px every time it was pressed, and a peek
     drew a third. It is one button now, in the corner, and this holds it there. */
  await fresh(page);
  await expect(docked(page)).toBeVisible();
  const box = async () => {
    const b = (await toggle(page).boundingBox())!;
    return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) };
  };
  const docked0 = await box();
  /* In the top-left corner, where Claude.ai's is, and in the slot the header keeps for it. */
  expect(docked0.x).toBeLessThan(40);
  expect(docked0.y).toBeLessThan(20);
  const slot = (await page.locator("[data-dag-sidebar] .dag-sidebar-toggle-slot").boundingBox())!;
  expect(Math.round(slot.x)).toBe(docked0.x);

  /* A press leaves the focus on the board, where the canvas's keys are: on the button, the `space`
     that opens a chord would press it again. */
  await page.locator(".dag-viewport").focus();
  await toggle(page).click();
  await expect(sidebar(page)).toHaveCount(0);
  expect(await box()).toEqual(docked0);
  /* The mark is the column's alone: away, no row above the page draws it (#667). */
  await expect(page.locator(".dag-lockup .dag-logo")).toHaveCount(0);
  /* And the window row's slot is under the toggle, as the column's head was. */
  const away = (await page.locator("[data-dag-windowrow] .dag-sidebar-toggle-slot").boundingBox())!;
  expect(Math.round(away.x)).toBe(docked0.x);
  await expect(page.locator(".dag-viewport")).toBeFocused();
  await expect(toggle(page)).toHaveAttribute("aria-label", "Show the sidebar");

  /* Peeking, it is still the one toggle, at the same place: the floating column has no header,
     and so no second button to keep it open. */
  await page.mouse.move(600, 500);
  await toggle(page).hover();
  await expect(page.locator('[data-dag-sidebar][data-mode="overlay"]')).toBeVisible();
  expect(await box()).toEqual(docked0);
  await expect(page.locator('[data-dag-sidebar] button[aria-label*="sidebar" i]')).toHaveCount(0);
  await expect(page.locator(".dag-sidebar__head")).toHaveCount(0);
  await expect(toggle(page)).toHaveCount(1);

  /* And Enter on it docks the column and puts it away again, without moving it or losing the focus
     — the header's button used to unmount under the key that pressed it, dropping it on `<body>`. */
  await toggle(page).focus();
  await page.keyboard.press("Enter");
  await expect(docked(page)).toBeVisible();
  expect(await box()).toEqual(docked0);
  await expect(toggle(page)).toBeFocused();
  await expect(toggle(page)).toHaveAttribute("aria-label", "Hide the sidebar");
  await page.keyboard.press("Enter");
  await expect(sidebar(page)).toHaveCount(0);
  await expect(toggle(page)).toBeFocused();
});

test("in the macOS desktop app the top row clears the traffic lights, and full screen gives the room back", async ({ page }) => {
  /* The window there has no title bar (`desktop/main.ts`, #78). The bridge is `desktop/preload.ts`'s
     shape: the platform, whether the window is in full screen, and a listener for the change — which
     the main process calls on `enter-full-screen` and `leave-full-screen`. */
  await page.addInitScript(() => {
    const w = window as unknown as { anydagDesktop: unknown; fullScreen: (full: boolean) => void };
    const listeners: ((full: boolean) => void)[] = [];
    w.fullScreen = (full) => {
      for (const l of listeners) l(full);
    };
    w.anydagDesktop = {
      platform: "darwin",
      isFullScreen: () => false,
      onFullScreen: (l: (full: boolean) => void) => {
        listeners.push(l);
        return () => listeners.splice(listeners.indexOf(l), 1);
      },
    };
  });
  await fresh(page);
  await expect(docked(page)).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-dag-window", "inset");
  const x = async (sel: string) => Math.round((await page.locator(sel).first().boundingBox())!.x);
  const style = (sel: string, prop: string) =>
    page
      .locator(sel)
      .first()
      .evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop);

  /* 16px of the rows' own padding plus the lights' 64: the toggle and its slot move together. */
  expect(await x("[data-dag-sidebar-toggle]")).toBe(80);
  expect(await x("[data-dag-sidebar] .dag-sidebar-toggle-slot")).toBe(80);
  /* Docked, the window row starts at the column's edge, far from the lights, and keeps its padding. */
  await expect(page.locator("[data-dag-windowrow]")).not.toHaveAttribute("data-dag-windowrow-edge");
  expect(await style("[data-dag-windowrow]", "padding-left")).toBe("8px");
  /* The top row is the window row, 40px, level with the sidebar's head (#667); the toggle is centred in both. */
  const box = async (sel: string) => (await page.locator(sel).first().boundingBox())!;
  expect(Math.round((await box("[data-dag-windowrow]")).height)).toBe(40);
  expect(Math.round((await box(".dag-sidebar__head")).height)).toBe(40);
  expect(Math.round((await box("[data-dag-sidebar-toggle]")).y)).toBe(5);
  /* The window row drags the window; the controls in it, and the toggle drawn over it, do not. The
     page header under it is the page's and does not drag. */
  expect(await style("[data-dag-windowrow]", "app-region")).toBe("drag");
  expect(await style(".dag-sidebar__head", "app-region")).toBe("drag");
  expect(await style("[data-dag-sidebar-toggle]", "app-region")).toBe("no-drag");
  expect(await style("[data-dag-history-back]", "app-region")).toBe("no-drag");
  expect(await style("[data-dag-doctab]", "app-region")).toBe("no-drag");
  expect(await style("[data-dag-details-toggle]", "app-region")).toBe("no-drag");
  expect(await style(".dag-toolbar", "app-region")).not.toBe("drag");

  /* Away, the window row is at the window's edge and keeps the toggle's slot under the toggle. */
  await page.keyboard.press("Control+Backslash");
  await expect(sidebar(page)).toHaveCount(0);
  await expect(page.locator("[data-dag-windowrow]")).toHaveAttribute("data-dag-windowrow-edge", "");
  expect(await x("[data-dag-sidebar-toggle]")).toBe(80);
  expect(await x("[data-dag-windowrow] .dag-sidebar-toggle-slot")).toBe(80);

  /* Full screen draws no lights, so the corner is the page's again. */
  await page.evaluate(() => (window as unknown as { fullScreen: (full: boolean) => void }).fullScreen(true));
  await expect(page.locator("html")).not.toHaveAttribute("data-dag-window");
  expect(await x("[data-dag-sidebar-toggle]")).toBe(16);
  expect(await x("[data-dag-windowrow] .dag-sidebar-toggle-slot")).toBe(16);
  expect(await style("[data-dag-windowrow]", "app-region")).not.toBe("drag");
  await page.evaluate(() => (window as unknown as { fullScreen: (full: boolean) => void }).fullScreen(false));
  await expect(page.locator("html")).toHaveAttribute("data-dag-window", "inset");
  expect(await x("[data-dag-sidebar-toggle]")).toBe(80);
});

test("what is open is marked, and the folders above it are opened to show it", async ({ page }) => {
  await fresh(page);
  await expect(fileRow(page, board())).toHaveAttribute("aria-current", "page");
  await expect(folderRow(page, folder)).toHaveAttribute("aria-expanded", "true");
  await expect(folderRow(page, `${folder}/inner`)).toHaveAttribute("aria-expanded", "true");
  /* The breadcrumb names the same two folders, and the title rather than the file name. */
  await expect(page.locator(`[data-dag-crumb="${folder}/inner"]`)).toHaveText("inner");
  await expect(page.locator("[data-dag-open-boards]")).toContainText("Plan");
});

test("a folder opens and shuts, and the tree walks on the keyboard", async ({ page }) => {
  await fresh(page);
  const inner = folderRow(page, `${folder}/inner`);
  await inner.click();
  await expect(inner).toHaveAttribute("aria-expanded", "false");
  await expect(fileRow(page, board())).toHaveCount(0);

  /* → opens a shut folder, a second → steps into it, ← from a file goes to its folder, and ← on
     an open folder shuts it. The WAI tree pattern, over real buttons. */
  await inner.focus();
  await page.keyboard.press("ArrowRight");
  await expect(inner).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("ArrowRight");
  await expect(fileRow(page, board())).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(inner).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(inner).toHaveAttribute("aria-expanded", "false");
  await page.keyboard.press("ArrowDown");
  await expect(fileRow(page, note())).toBeFocused();

  /* Which folders are open is remembered in this browser. */
  await page.reload();
  await ready(page);
  await expect(folderRow(page, `${folder}/inner`)).toHaveAttribute("aria-expanded", "true");
});

test("a kind hidden from the tree says so, keeps the folder and the open file, and is remembered", async ({ page }) => {
  /* Not `@smoke`: the tier is the few checks that must never be red, and this is a feature's own
     check. Everything the issue asks of the filter is here — the menu, several kinds at once, the
     folder that stays, the open file that stays, the heading and the accent, and a reload. */
  await fresh(page);
  const heading = page.locator("#dag-sidebar-files");
  const filter = page.locator("[data-dag-sidebar-filter]");
  await expect(heading).toHaveText("Files");
  await expect(fileRow(page, note())).toBeVisible();

  await filter.click();
  const menu = page.locator("[data-dag-sidebar-filter-menu]");
  await expect(menu).toBeVisible();
  await expect(menu).toContainText("Show in Files");
  /* One row per kind the tree tells apart, events included. */
  await expect(menu.locator("[data-dag-sidebar-filter-kind]")).toHaveCount(8);
  const notes = menu.locator('[data-dag-sidebar-filter-kind="note"]');
  await expect(notes).toHaveAttribute("aria-checked", "true");
  await expect(notes).toContainText("Notes");
  /* The count is the vault's, and the suite shares one, so it is a number rather than a figure. */
  await expect(notes).toHaveAttribute("aria-label", /^Notes, \d+ notes?$/);

  await notes.click();
  await expect(notes).toHaveAttribute("aria-checked", "false");
  await expect(menu).toBeVisible();
  await expect(fileRow(page, note())).toHaveCount(0);
  /* The folder stays, so the tree keeps its shape; the heading and the button say what is hidden. */
  await expect(folderRow(page, folder)).toBeVisible();
  await expect(heading).toHaveText("Files · notes hidden");
  await expect(filter).toHaveAttribute("data-dag-sidebar-filtered", "");
  const colour = await filter.evaluate((el) => {
    const probe = document.createElement("span");
    probe.style.color = "var(--dag-color-accent)";
    document.body.append(probe);
    const accent = getComputedStyle(probe).color;
    probe.remove();
    return { accent, got: getComputedStyle(el).color };
  });
  expect(colour.got).toBe(colour.accent);

  /* A second kind, and the open board stays while the other one goes. */
  await menu.locator('[data-dag-sidebar-filter-kind="board"]').click();
  await expect(menu).toBeVisible();
  await expect(fileRow(page, board())).toBeVisible();
  await expect(fileRow(page, other())).toHaveCount(0);
  await expect(heading).toHaveText("Files · notes and boards hidden");

  /* The keyboard walks the filtered rows — the hidden ones are not steps — and F2 still asks for a
     name on one of them. Escape closes the menu first and puts the focus back on the button. */
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(filter).toBeFocused();
  await folderRow(page, folder).focus();
  await page.keyboard.press("ArrowDown");
  await expect(folderRow(page, `${folder}/inner`)).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(fileRow(page, board())).toBeFocused();
  await page.keyboard.press("F2");
  await expect(page.locator("[data-dag-sidebar-name]")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-dag-sidebar-name]")).toHaveCount(0);

  /* The choice is this browser's and this vault's, and survives a reload. */
  const kept = await vaultKey(page, "dag:sidebar-hidden");
  expect(JSON.parse((await page.evaluate((k) => localStorage.getItem(k), kept)) ?? "[]")).toEqual(["note", "board"]);
  await page.reload();
  await ready(page);
  await expect(heading).toHaveText("Files · notes and boards hidden");
  await expect(fileRow(page, note())).toHaveCount(0);
  await expect(fileRow(page, board())).toBeVisible();

  /* Show everything ticks them all, and the key goes with nothing left to say. */
  await filter.click();
  await expect(menu).toBeVisible();
  await menu.locator("[data-dag-sidebar-filter-all]").click();
  await expect(fileRow(page, note())).toBeVisible();
  await expect(fileRow(page, other())).toBeVisible();
  await expect(heading).toHaveText("Files");
  await expect(filter).not.toHaveAttribute("data-dag-sidebar-filtered");
  expect(await page.evaluate((k) => localStorage.getItem(k), kept)).toBeNull();
});

test("opening a board or a note keeps the sidebar exactly where it was", async ({ page }) => {
  await fresh(page);
  /* A mark on the element itself. If opening a file rebuilt the column, this would be gone. */
  await sidebar(page).evaluate((el) => el.setAttribute("data-e2e-kept", ""));

  await fileRow(page, other()).click();
  await expect(page).toHaveURL(new RegExp(`board=${encodeURIComponent(other()).replace(/%2F/g, "(%2F|/)")}`));
  await ready(page);
  await expect(fileRow(page, other())).toHaveAttribute("aria-current", "page");

  await fileRow(page, note()).click();
  await expect(page.locator("[data-dag-note-view]")).toBeVisible();
  await expect(fileRow(page, note())).toHaveAttribute("aria-current", "page");
  await expect(page.locator("[data-e2e-kept]")).toHaveCount(1);
});

test("put away, a hover on its toggle slides it over the page without taking any canvas", async ({ page }) => {
  await fresh(page);
  await page.keyboard.press("Control+Backslash");
  await expect(sidebar(page)).toHaveCount(0);
  const before = await page.locator(".dag-viewport").boundingBox();

  await toggle(page).hover();
  await expect(page.locator('[data-dag-sidebar][data-mode="overlay"]')).toBeVisible();
  expect(await page.locator(".dag-viewport").boundingBox()).toEqual(before);

  /* Leaving it lets it go, after a grace long enough for a diagonal exit not to flicker. */
  await page.mouse.move(before!.x + before!.width / 2, before!.y + before!.height / 2);
  await expect(sidebar(page)).toHaveCount(0);
});

test("while it peeks, the toggle is still there to press, and pressing it keeps the sidebar", async ({ page }) => {
  /* The peek once slid in over the very toggle that summoned it, so a click meant to dock it landed
     on the sidebar's own logo. It floats below the toolbar now, which this holds. */
  await fresh(page);
  await page.keyboard.press("Control+Backslash");
  await toggle(page).hover();
  await expect(page.locator('[data-dag-sidebar][data-mode="overlay"]')).toBeVisible();
  await toggle(page).click({ timeout: 2_000 });
  await expect(docked(page)).toBeVisible();
});

test("the drawing does not move when the column opens or closes", async ({ page }) => {
  await fresh(page);
  const viewport = page.locator(".dag-viewport");
  const pct = page.locator("[data-dag-zoom-actual]");
  const item = page.locator('[data-dag-item="a"]');
  const x = async () => Math.round((await item.boundingBox())!.x);
  const close = async () => {
    await page.keyboard.press("Control+Backslash");
    await expect(sidebar(page)).toHaveCount(0);
  };
  const reopen = async () => {
    await page.keyboard.press("Control+Backslash");
    await expect(docked(page)).toBeVisible();
  };

  /*
   * Take the view over with `0`: a view nobody has touched is refitted on a resize, as it always
   * was, and `0` is a choice like the zoom bar's 100% — the ResizeObserver a sidebar toggle fires
   * must leave both the zoom and the drawing where it put them. `data-zoom` alone would miss a
   * refit that kept the zoom and moved the paper; the item's place on the glass and the zoom bar's
   * own readout are read as well.
   */
  await viewport.focus();
  await page.keyboard.press("0");
  await expect(viewport).toHaveAttribute("data-zoom", "1");
  await expect(pct).toHaveText("100%");
  const x0 = await x();

  await close();
  await expect.poll(x).toBe(x0);
  await expect(viewport).toHaveAttribute("data-zoom", "1");
  await expect(pct).toHaveText("100%");

  await reopen();
  await expect.poll(x).toBe(x0);
  await expect(viewport).toHaveAttribute("data-zoom", "1");
  await expect(pct).toHaveText("100%");

  /* The button is the same choice from the same place: `f` hands the view back to the fit, then
     the zoom bar's 100% claims it exactly as the key did. The fit may magnify where the opening
     view did not, and 100% keeps the corner it was given, so the drawing's place is read again. */
  await viewport.focus();
  await page.keyboard.press("f");
  await pct.click();
  await expect(viewport).toHaveAttribute("data-zoom", "1");
  await expect(pct).toHaveText("100%");
  const x1 = await x();

  await close();
  await expect.poll(x).toBe(x1);
  await expect(viewport).toHaveAttribute("data-zoom", "1");
  await expect(pct).toHaveText("100%");

  await reopen();
  await expect.poll(x).toBe(x1);
  await expect(viewport).toHaveAttribute("data-zoom", "1");
  await expect(pct).toHaveText("100%");
});

test("a laptop window keeps it docked, narrower, and a phone's is a sheet over the whole window", async ({ page }) => {
  /* The report's own window: 929px wide, where it used to be impossible to keep open. */
  await page.setViewportSize({ width: 929, height: 800 });
  await fresh(page);
  await expect(docked(page)).toBeVisible();
  expect(Math.round((await sidebar(page).boundingBox())!.width)).toBe(232);

  /* A phone: never docked, whatever the preference says — the board open takes the window. */
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(sidebar(page)).toHaveCount(0);
  await toggle(page).click();
  const sheet = page.locator("[data-dag-sidebar][data-sheet]");
  await expect(sheet).toBeVisible();
  expect(Math.round((await sheet.boundingBox())!.width)).toBe(390);
  /* It stays until it is answered — here by its own close button, as it covers the toggle. */
  await page.waitForTimeout(400);
  await expect(sidebar(page)).toHaveCount(1);
  await page.locator("[data-dag-sidebar-close]").click();
  await expect(sidebar(page)).toHaveCount(0);
});

test("on a phone with nothing open, Home is the page and the sheet is the toggle away", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await fresh(page, "/");
  /* Home is a page with one layout at every width (#675, decision 4.1), so a phone shows it rather
     than the sheet over it. */
  await expect(page.locator("[data-dag-home-section='start']")).toBeVisible();
  await expect(sidebar(page)).toHaveCount(0);
  await page.locator("[data-dag-sidebar-toggle]").click();
  await expect(page.locator("[data-dag-sidebar][data-sheet]")).toBeVisible();
  /* Opening anything puts it away, and the page has the window. */
  await page.locator("[data-dag-sidebar-tasks]").click();
  await expect(sidebar(page)).toHaveCount(0);
  await expect(page).toHaveURL(/tasks=week/);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("the sheet's Home row goes home from a board", async ({ page }) => {
    /* The toolbar hides the mark at this width, and the sheet's head has no logo: the row is the
       only way back to the welcome card once a file is open. */
    await page.goto(`/?board=${board()}`);
    await ready(page);
    await expect(page.locator('[data-dag-item="a"]')).toBeVisible();

    await page.locator("[data-dag-sidebar-toggle]").tap();
    const sheet = page.locator("[data-dag-sidebar][data-sheet]");
    await expect(sheet).toBeVisible();
    const home = sheet.locator("[data-dag-sidebar-sheet-home]");
    await expect(home).toBeVisible();
    await expect(home).toHaveText("Home");

    /* At the top of the sheet's navigation, above Search — where the logo is on a desktop. */
    const top = async (sel: string) => (await page.locator(sel).boundingBox())!.y;
    expect(await top("[data-dag-sidebar-sheet-home]")).toBeLessThan(await top("[data-dag-sidebar-search]"));

    await home.tap();
    await expect(page.locator("[data-dag-welcome]")).toBeVisible();
    /* Home is the page, not under the sheet (#675). */
    await expect(page.locator("[data-dag-sidebar][data-sheet]")).toHaveCount(0);
    /* No page key is left: the address names the vault, as Home always does. */
    expect(new URL(page.url()).searchParams.get("board")).toBe(null);
  });

  test("a folder's ⋯ makes a note in that folder", async ({ page }) => {
    /* The folder's `+` is hidden here and a finger has no hover, so this menu item is the way a
       phone fills a folder. */
    await page.goto(`/?board=${board()}`);
    await ready(page);
    await page.locator("[data-dag-sidebar-toggle]").tap();
    await expect(page.locator("[data-dag-sidebar][data-sheet]")).toBeVisible();

    await page.locator(`[data-dag-sidebar-more="${folder}"]`).tap();
    const newIn = page.locator('[data-dag-sidebar-menu-item="new-in"]');
    await expect(newIn).toHaveText(`New in “${folder}”…`);
    await newIn.tap();

    /* The same New menu the `+` opens, scoped to this folder. */
    const menu = page.locator("[data-dag-sidebar-new-menu]");
    await expect(menu).toBeVisible();
    await expect(page.locator("[data-dag-sidebar-new-where]")).toHaveAttribute("data-dag-sidebar-new-where", folder);
    await expect(page.locator("[data-dag-sidebar-new-where]")).toContainText("New in");

    await menu.locator('[data-dag-sidebar-new-kind="note"]').tap();
    await expect.poll(() => new URL(page.url()).searchParams.get("note"), { timeout: 10_000 }).toBe(`${folder}/Untitled`);
    expect(fs.existsSync(path.join(BOARDS, `${folder}/Untitled.md`))).toBe(true);
    await expect(page.locator("[data-dag-note-view]")).toBeVisible();

    /* And it is in that folder's branch of the tree, not at the top level. */
    await page.locator("[data-dag-sidebar-toggle]").tap();
    await expect(fileRow(page, `${folder}/Untitled`)).toBeVisible();
    await expect(fileRow(page, `${folder}/Untitled`)).toHaveAttribute("data-dag-kind", "note");
  });
});

test("a folder in the breadcrumb is shown in the sidebar", async ({ page }) => {
  await fresh(page);
  await page.keyboard.press("Control+Backslash");
  await folderRow(page, `${folder}/inner`).count();
  await page.locator(`[data-dag-crumb="${folder}"]`).click();
  await expect(page.locator('[data-dag-sidebar][data-mode="overlay"]')).toBeVisible();
  await expect(folderRow(page, folder)).toBeFocused();
});

test("the sidebar has four kinds, in this order, divided by labels and space", async ({ page }) => {
  await fresh(page);
  /* Places, then the files, then the tools, and housekeeping at the foot: decision 2.0's four
     kinds and 2.1's two lists. The labels are the divider, not a rule (5.2). */
  const placesLabel = page.locator("#dag-sidebar-places");
  const filesLabel = page.locator("#dag-sidebar-files");
  const toolsLabel = page.locator("#dag-sidebar-tools");
  await expect(placesLabel).toHaveText("Places");
  await expect(filesLabel).toHaveText("Files");
  await expect(toolsLabel).toHaveText("Tools");

  const top = async (sel: string) => (await page.locator(sel).boundingBox())!.y;
  expect(await top("#dag-sidebar-places")).toBeLessThan(await top("#dag-sidebar-files"));
  expect(await top("#dag-sidebar-files")).toBeLessThan(await top("#dag-sidebar-tools"));
  expect(await top("#dag-sidebar-tools")).toBeLessThan(await top(".dag-sidebar__foot"));

  /* The five places, in the order the app opens them — Home on a desktop too. */
  const places = await page
    .locator("[data-dag-sidebar-place]")
    .evaluateAll((els) => els.map((el) => el.getAttribute("data-dag-sidebar-place")));
  expect(places).toEqual(["home", "tasks", "calendar", "quizzes", "graph"]);

  /* Each label is the label voice: 11px, heavy, quiet — and no capitals. */
  const label = await placesLabel.evaluate((el) => {
    const s = getComputedStyle(el);
    return { size: s.fontSize, weight: s.fontWeight, transform: s.textTransform };
  });
  expect(label).toEqual({ size: "11px", weight: "600", transform: "none" });

  /* The foot is housekeeping, set off by space: the line that used to divide it is gone. */
  const foot = page.locator(".dag-sidebar__foot");
  expect(await foot.evaluate((el) => getComputedStyle(el).borderTopWidth)).toBe("0px");
  await expect(foot.locator("[data-dag-vault-switcher]")).toBeVisible();
  await expect(foot.locator("[data-dag-sidebar-trash]")).toBeVisible();
  await expect(foot.locator("[data-dag-settings-toggle]")).toBeVisible();

  /* Tools are the two controls, not rows of places: find and run (still Search, #676) and New. */
  const tools = page.locator(".dag-sidebar__acts");
  await expect(tools).toHaveAttribute("aria-labelledby", "dag-sidebar-tools");
  await expect(tools.locator("[data-dag-sidebar-search]")).toBeVisible();
  await expect(tools.locator("[data-dag-sidebar-new]")).toBeVisible();
});

test("the Tasks row opens its places, and the row of the place that is open is current", async ({ page }) => {
  await fresh(page);
  const week = page.locator('[data-dag-sidebar-task-place="week"]');
  const all = page.locator('[data-dag-sidebar-task-place="all"]');
  const tasks = page.locator('[data-dag-sidebar-place="tasks"]');

  /* The places are unfolded for a person who has not said otherwise: This week and All tasks, and
     nothing that has no page yet. */
  await expect(week).toBeVisible();
  await expect(week).toContainText("This week");
  await expect(all).toBeVisible();
  await expect(all).toContainText("All tasks");
  expect(
    await page
      .locator("[data-dag-sidebar-task-place]")
      .evaluateAll((els) => els.map((e) => e.getAttribute("data-dag-sidebar-task-place"))),
  ).toEqual(["week", "all"]);

  /* A row is a place: one press opens its page, and it is the current one. */
  await all.click();
  await expect(page).toHaveURL(/tasks=1/);
  await expect(page.locator("[data-dag-tasks]")).toBeVisible();
  await expect(all).toHaveAttribute("aria-current", "page");
  await expect(tasks).not.toHaveAttribute("aria-current", /.+/);
  await week.click();
  await expect(page).toHaveURL(/tasks=week/);
  await expect(week).toHaveAttribute("aria-current", "page");
  await expect(tasks).not.toHaveAttribute("aria-current", /.+/);

  /* The twisty folds them, and the Tasks row says where the person is while they are away. It is
     the person's preference, so it is remembered. */
  await page.locator("[data-dag-sidebar-tasks-twisty]").click();
  await expect(week).toHaveCount(0);
  await expect(all).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("dag:tasks-open"))).toBe("0");
  await expect(tasks).toHaveAttribute("aria-current", "page");
  await page.reload();
  await expect(page.locator("[data-dag-tasks]")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('[data-dag-sidebar-task-place="week"]')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("dag:tasks-open"))).toBe("0");

  /* And it opens again, with no value stored when it is the default. */
  await page.locator("[data-dag-sidebar-tasks-twisty]").click();
  await expect(page.locator('[data-dag-sidebar-task-place="week"]')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("dag:tasks-open"))).toBeNull();
});

test("a project is pinned under Tasks from its menu, and unpinned from the row it makes", async ({ page }) => {
  const project = `${folder}/Launch`;
  fs.writeFileSync(
    path.join(BOARDS, `${project}.md`),
    "---\ntitle: Launch\nkind: project\nstate: active\n---\n\nThe spring release.\n",
  );
  await fresh(page);
  /* The project is a row in Files; open its folder to find it (the open board's own folder may
     already be open). */
  const folderButton = folderRow(page, folder);
  if ((await folderButton.getAttribute("aria-expanded")) !== "true") await folderButton.click();
  const row = fileRow(page, project);
  await expect(row).toBeVisible();

  /* Its menu pins it under Tasks. */
  await row.click({ button: "right" });
  await page.locator('[data-dag-sidebar-menu-item="pin-tasks"]').click();
  const pinned = page.locator(`[data-dag-sidebar-task-pin="${project}"]`);
  await expect(pinned).toBeVisible();
  await expect(pinned).toHaveText("Launch");
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("dag:tasks-pins") ?? "[]"));
  expect(saved).toEqual([{ kind: "project", id: expect.any(String) }]);

  /* The row is a place: one press opens the project's note, and it is current while it is open. */
  await pinned.click();
  await expect(page.locator("[data-dag-note-view]")).toBeVisible();
  expect(new URL(page.url()).searchParams.get("note")).toBe(project);
  await expect(pinned).toHaveAttribute("aria-current", "page");

  /* It survives a reload. */
  await page.reload();
  await expect(page.locator(`[data-dag-sidebar-task-pin="${project}"]`)).toBeVisible();

  /* Its own ⋯ unpins it, and nothing is stored once the list is empty. */
  await clickOnHover(page, `[data-dag-sidebar-task-pin="${project}"]`, `[data-dag-sidebar-task-pin-more="${project}"]`);
  await page.locator(`[data-dag-sidebar-task-unpin="${project}"]`).click();
  await expect(page.locator(`[data-dag-sidebar-task-pin="${project}"]`)).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("dag:tasks-pins"))).toBeNull();
});

test("a place is put away from its menu, still opens from find and run, and Settings brings it back", async ({ page }) => {
  await fresh(page);
  const tasks = page.locator('[data-dag-sidebar-place="tasks"]');
  const folderFiles = () => fs.readdirSync(path.join(BOARDS, folder), { recursive: true }).map(String).sort();
  const before = folderFiles();
  await expect(tasks).toBeVisible();

  /* Its own ⋯ opens one menu, Put away. */
  await clickOnHover(page, '[data-dag-sidebar-place="tasks"]', '[data-dag-sidebar-place-more="tasks"]');
  const menu = page.locator('[data-dag-sidebar-place-menu="tasks"]');
  await expect(menu).toBeVisible();
  const away = page.locator('[data-dag-sidebar-place-away="tasks"]');
  await expect(away).toBeFocused();
  await away.click();
  await expect(tasks).toHaveCount(0);

  /* A preference, not a deletion: the key follows the person, and the vault is byte for byte
     what it was — opening it wrote nothing. */
  expect(await page.evaluate(() => localStorage.getItem("dag:sidebar-places"))).toBe("tasks");
  expect(folderFiles()).toEqual(before);

  /* It is remembered across a reload. */
  await page.reload();
  await ready(page);
  await expect(page.locator('[data-dag-sidebar-place="tasks"]')).toHaveCount(0);

  /* Find and run still reaches it: the field names the place, and Enter opens its page. */
  await page.locator("[data-dag-sidebar-search]").click();
  const input = page.locator("[data-dag-find-input]");
  await expect(input).toBeFocused();
  await input.fill("tasks");
  const place = page.locator('[data-dag-find-place="tasks"]');
  await expect(place).toBeVisible();
  await input.press("Enter");
  await expect(page).toHaveURL(/tasks=week/);
  await expect(page.locator("[data-dag-tasks]")).toBeVisible();

  /* Settings → Appearance → Places brings it back. */
  await page.locator("[data-dag-settings-toggle]").click();
  await expect(page.locator("[data-dag-settings]")).toBeVisible();
  await page.locator('[data-dag-settings-tab-button="appearance"]').click();
  const sw = page.locator('[data-dag-setting-place="tasks"]');
  await expect(sw).not.toBeChecked();
  await sw.check();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-dag-settings]")).toHaveCount(0);
  await expect(page.locator('[data-dag-sidebar-place="tasks"]')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("dag:sidebar-places"))).toBeNull();
});

test("a place's menu is the keyboard's, and putting one away moves the focus on", async ({ page }) => {
  await fresh(page);
  const tasks = page.locator('[data-dag-sidebar-place="tasks"]');
  await tasks.focus();
  await page.keyboard.press("Shift+F10");
  const away = page.locator('[data-dag-sidebar-place-away="tasks"]');
  await expect(away).toBeFocused();

  /* Escape puts the focus back on the ⋯, which is a Tab stop — not the tree's hidden tools. */
  await page.keyboard.press("Escape");
  const more = page.locator('[data-dag-sidebar-place-more="tasks"]');
  await expect(more).toBeFocused();
  await expect(more).toHaveCSS("box-shadow", /rgb/);

  /* A press of the ⋯ opens it again, and the entry puts the place away; the next place takes the
     focus rather than dropping it on `<body>`. */
  await page.keyboard.press("Enter");
  await expect(away).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(tasks).toHaveCount(0);
  await expect(page.locator('[data-dag-sidebar-place="calendar"]')).toBeFocused();
});

test("Settings is reached from a note, which had no way to", async ({ page }) => {
  await fresh(page, `/?note=${note()}`);
  await expect(page.locator("[data-dag-note-view]")).toBeVisible();
  await page.locator("[data-dag-settings-toggle]").click();
  await expect(page.locator("[data-dag-settings]")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-dag-settings]")).toHaveCount(0);
});

test("its width is dragged, remembered, and put back by a double-click", async ({ page }) => {
  await fresh(page);
  const nav = docked(page);
  const grip = page.locator("[data-dag-sidebar-grip]");
  /* The grip draws the edge it moves on hover, rather than staying a transparent 7px strip. */
  const edge = () => grip.evaluate((el) => getComputedStyle(el, "::after").backgroundColor);
  const idle = await edge();
  await grip.hover();
  await expect.poll(edge).not.toBe(idle);
  const box = (await grip.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 200);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 80, box.y + 200, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => Math.round((await nav.boundingBox())!.width)).toBe(352);

  await page.reload();
  await ready(page);
  await expect.poll(async () => Math.round((await docked(page).boundingBox())!.width)).toBe(352);

  await page.locator("[data-dag-sidebar-grip]").dblclick();
  await expect.poll(async () => Math.round((await docked(page).boundingBox())!.width)).toBe(272);
});

test("a width saved before the default grew is respected — only the default changed", async ({ page }) => {
  await fresh(page);
  await page.evaluate(() => localStorage.setItem("dag:sidebar-w", "248"));
  await page.reload();
  await ready(page);
  await expect.poll(async () => Math.round((await docked(page).boundingBox())!.width)).toBe(248);
});

test("on a laptop window the grip widens it past the quarter the default keeps to", async ({ page }) => {
  /* The report's window. The default gives way to 232px here; a drag used to change nothing at all. */
  await page.setViewportSize({ width: 926, height: 800 });
  await fresh(page);
  const nav = docked(page);
  await expect.poll(async () => Math.round((await nav.boundingBox())!.width)).toBe(232);
  const box = (await page.locator("[data-dag-sidebar-grip]").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 200);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 100, box.y + 200, { steps: 4 });
  /* It follows the pointer while it is held, not only once it is let go. */
  await expect.poll(async () => Math.round((await nav.boundingBox())!.width)).toBe(332);
  /* And stops where the page keeps its floor of 560px (#671), however far the pointer goes: 926 − 560.
     Letting go there never makes the column step aside. */
  await page.mouse.move(box.x + 700, box.y + 200, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => Math.round((await nav.boundingBox())!.width)).toBe(366);
  await expect(docked(page)).toBeVisible();

  await page.reload();
  await ready(page);
  await expect.poll(async () => Math.round((await docked(page).boundingBox())!.width)).toBe(366);
  await page.locator("[data-dag-sidebar-grip]").dblclick();
  await expect.poll(async () => Math.round((await docked(page).boundingBox())!.width)).toBe(232);
});

test("Settings is one gear at the foot, and opens on the tab this browser had open last", async ({ page }) => {
  await fresh(page);
  const gear = page.locator("[data-dag-settings-toggle]");
  await expect(gear).toHaveCount(1);
  await gear.click();
  await page.locator('[data-dag-settings-tab-button="shortcuts"]').click();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-dag-settings]")).toHaveCount(0);
  await gear.click();
  await expect(page.locator('[data-dag-settings-pane="shortcuts"]')).toBeVisible();
});

test("a favourite is kept above the files, opens, follows a rename, and comes out again", async ({ page }) => {
  await fresh(page);
  const more = async (name: string, item: string) => {
    await clickOnHover(page, `[data-dag-sidebar-file="${name}"]`, `[data-dag-sidebar-more="${name}"]`);
    await page.locator(`[data-dag-sidebar-menu-item="${item}"]`).click();
  };
  await more(other(), "favourite");
  const fav = (name: string) => page.locator(`[data-dag-sidebar-favourite="${name}"]`);
  await expect(fav(other())).toBeVisible();
  /* It is the account's, so it is written where preferences are. */
  const favourites = await vaultKey(page, "dag:favourites");
  expect(await page.evaluate((k) => localStorage.getItem(k), favourites)).toContain(`board:${other()}`);

  await fav(other()).click();
  await expect(page).toHaveURL(/board=/);
  await ready(page);
  await expect(fav(other())).toHaveAttribute("aria-current", "page");

  /* A rename made here carries it along; the name is the identity, so it has to be told. */
  await more(other(), "rename");
  await page.locator("[data-dag-sidebar-name]").fill("other-renamed");
  await page.keyboard.press("Enter");
  await expect(fav(`${folder}/other-renamed`)).toBeVisible();
  await expect(fav(other())).toHaveCount(0);

  await more(`${folder}/other-renamed`, "unfavourite");
  await expect(page.locator("[data-dag-sidebar-favourite]")).toHaveCount(0);
});

test("a favourite's row is a row, and one, two or five of them leave the section unscrolled", async ({ page }) => {
  /* Five files to favourite: the three this file makes, and two more in the same folder. */
  const extra = [`${folder}/four`, `${folder}/five`];
  for (const name of extra) fs.writeFileSync(path.join(BOARDS, `${name}.board.md`), BOARD(name));
  await fresh(page);

  const favourite = (name: string) => page.locator(`[data-dag-sidebar-favourite="${name}"]`);
  const all = page.locator("[data-dag-sidebar-favourite]");
  const section = page.locator(".dag-sidebar__favs");

  const mark = async (name: string) => {
    await clickOnHover(page, `[data-dag-sidebar-file="${name}"]`, `[data-dag-sidebar-more="${name}"]`);
    await page.locator('[data-dag-sidebar-menu-item="favourite"]').click();
    await expect(favourite(name)).toHaveCount(1);
  };
  const unmark = async (name: string) => {
    await clickOnHover(page, `[data-dag-sidebar-favourite="${name}"]`, `[data-dag-sidebar-unfavourite="${name}"]`);
    await expect(favourite(name)).toHaveCount(0);
  };

  for (const name of [board(), other(), note(), ...extra]) await mark(name);
  await expect(all).toHaveCount(5);

  /*
   * A row is 30px wherever the column draws one — the tree's row, and a favourite's. It is measured
   * with the pointer on it, because the 24px remove button that lives in it is what used to hang
   * below a 16px line and turn `.dag-sidebar__favs` into a scroll container (#319). One, two and
   * five favourites all leave that section with no overflow.
   */
  const check = async (count: number) => {
    await expect(all).toHaveCount(count);
    await fileRow(page, board()).scrollIntoViewIfNeeded({ timeout: 1_000 });
    const tree = (await fileRow(page, board()).boundingBox())!.height;

    /* Away from the column, then on the row with a real move, so its own controls are up as a
       person would see them — and the row is the same height in both states. */
    await page.mouse.move(900, 600);
    expect((await favourite(board()).boundingBox())!.height).toBe(tree);
    const at = (await favourite(board()).boundingBox())!;
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
    await expect(page.locator(`[data-dag-sidebar-unfavourite="${board()}"]`)).toBeVisible();
    expect((await favourite(board()).boundingBox())!.height).toBe(tree);
    const { clientHeight, scrollHeight } = await section.evaluate((el) => ({
      clientHeight: el.clientHeight,
      scrollHeight: el.scrollHeight,
    }));
    expect(scrollHeight).toBe(clientHeight);
  };

  await check(5);
  for (const name of [note(), ...extra]) await unmark(name);
  await check(2);
  await unmark(other());
  await check(1);
});

test("the open file's row keeps its actions, and a favourite its star, without a hover", async ({ page }) => {
  await fresh(page);
  const more = (name: string) => page.locator(`[data-dag-sidebar-more="${name}"]`);
  const star = (name: string) => page.locator(`[data-dag-sidebar-star="${name}"]`);

  /* No pointer has crossed the column: the open board's `⋯` is up anyway. */
  await page.mouse.move(900, 600);
  await expect(more(board())).toBeVisible();
  await expect(more(board())).toHaveAttribute("tabindex", "-1");

  /* Another row keeps the hover reveal. */
  await expect(more(other())).toBeHidden();
  await expect(async () => {
    await fileRow(page, other()).scrollIntoViewIfNeeded({ timeout: 1_000 });
    const box = (await fileRow(page, other()).boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await expect(more(other())).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 10_000 });

  /* Favourited, the open row also keeps the star that takes it out again. */
  await clickOnHover(page, `[data-dag-sidebar-file="${board()}"]`, `[data-dag-sidebar-more="${board()}"]`);
  await page.locator('[data-dag-sidebar-menu-item="favourite"]').click();
  await expect(star(board())).toBeVisible();
  await expect(star(board())).toHaveAttribute("tabindex", "-1");
  await expect(page.locator("[data-dag-sidebar-favourite]")).toHaveCount(1);
  await star(board()).click();
  await expect(star(board())).toHaveCount(0);
  await expect(page.locator("[data-dag-sidebar-favourite]")).toHaveCount(0);

  /* One tab stop for the whole tree, whatever its rows are wearing. */
  await expect(page.locator('[data-dag-sidebar-row][tabindex="0"]')).toHaveCount(1);
});

test("a name too long for the column is whole in its tooltip", async ({ page }) => {
  const long = "A board whose name is much longer than the sidebar is wide";
  fs.writeFileSync(path.join(BOARDS, `${folder}/long-titled.board.md`), BOARD(long));
  await fresh(page);
  const name = fileRow(page, `${folder}/long-titled`).locator(".dag-sidebar__name");
  await expect(name).toHaveText(long);
  /* Cut short by the column... */
  expect(await name.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  /* ... and whole in the tooltip. The row's own title names the file; this one names what is drawn. */
  await expect(name).toHaveAttribute("title", long);
});

test("a file is called its title — Untitled until somebody names it — and its name follows out of sight", async ({ page }) => {
  await fresh(page);
  /* A row says what the file is called, and only a file nobody titled says its name. */
  await expect(fileRow(page, board())).toHaveText("Plan");
  await expect(fileRow(page, other())).toHaveText("Other");
  await expect(fileRow(page, note())).toHaveText("idea");

  /* Made in a folder, it is called Untitled: the box that asks — in the top bar, where the title is
     drawn — holds the title, never `untitled`. */
  await clickOnHover(page, `[data-dag-sidebar-folder="${folder}"]`, `[data-dag-sidebar-add="${folder}"]`);
  await page.locator('[data-dag-sidebar-menu-item="new-board"]').click();
  const asked = page.locator("[data-dag-toolbar-name]");
  await expect(asked).toBeFocused();
  await expect(asked).toHaveValue("Untitled");
  await expect.poll(() => new URL(page.url()).searchParams.get("board"), { timeout: 10_000 }).toBe(`${folder}/Untitled`);
  await asked.press("Escape");
  const box = page.locator("[data-dag-sidebar-name]");
  await expect(fileRow(page, `${folder}/Untitled`)).toHaveText("Untitled");
  /* The name says the title, so the file does not say it twice. */
  expect(fs.readFileSync(path.join(BOARDS, folder, "Untitled.board.md"), "utf8")).not.toMatch(/^title:/m);
  await expect(page.locator(".dag-toolbar__title")).toHaveText("Untitled");

  /* Named, the title is what changes — and the file's name follows it, so what an agent and a URL
     read still says roughly the same thing. The row, the toolbar and the open board all follow. */
  await clickOnHover(page, `[data-dag-sidebar-file="${folder}/Untitled"]`, `[data-dag-sidebar-more="${folder}/Untitled"]`);
  await page.locator('[data-dag-sidebar-menu-item="rename"]').click();
  await expect(box).toHaveValue("Untitled");
  await box.fill("Q3: the plan");
  await box.press("Enter");
  const named = `${folder}/Q3 the plan`; // the colon is not a file-name character; the title keeps it
  await expect.poll(() => new URL(page.url()).searchParams.get("board"), { timeout: 10_000 }).toBe(named);
  await expect(fileRow(page, named)).toHaveText("Q3: the plan");
  expect(fs.existsSync(path.join(BOARDS, folder, "Untitled.board.md"))).toBe(false);
  expect(fs.readFileSync(path.join(BOARDS, `${named}.board.md`), "utf8")).toMatch(
    /^---\ntitle: "Q3: the plan"\n(id: [0-9a-z]{10}\n)?---\n/,
  );
  await expect(page.locator(".dag-toolbar__title")).toHaveText("Q3: the plan");
  /* Rows go by what they say: idea, Other, then the plan — not by the names under them. */
  const titles = await page
    .locator(`[data-dag-sidebar-file^="${folder}/"]:not([data-dag-sidebar-file^="${folder}/inner/"]) .dag-sidebar__name`)
    .allTextContents();
  expect(titles).toEqual(["idea", "Other", "Q3: the plan"]);
});

test("one New control names every kind, and a refused create says why under the tree", async ({ page }) => {
  await fresh(page);
  const newControl = page.locator("[data-dag-sidebar-new]");
  await expect(newControl).toHaveCount(1);
  await expect(newControl).toHaveAttribute("aria-label", "New");
  await expect(newControl).toHaveAttribute("title", /new board, note, task, event, quiz, table or folder, or upload files/i);
  /* The folder-with-plus beside it is gone: Folder is a row of the one menu, not a second New. */
  await expect(page.locator("[data-dag-sidebar-new-folder]")).toHaveCount(0);

  await newControl.click();
  const menu = page.locator("[data-dag-sidebar-new-menu]");
  await expect(menu).toBeVisible();
  await expect(menu.locator("[role=menuitem]")).toHaveText([
    "Board",
    "Note",
    "Note from template…",
    "Task",
    "Event",
    "Quiz",
    "Table",
    "Folder",
    "Upload files…",
  ]);
  for (const kind of ["board", "note", "template", "task", "event", "quiz", "table", "folder", "upload"])
    await expect(menu.locator(`[data-dag-sidebar-new-kind="${kind}"] svg`)).toHaveCount(1);

  /* Folder makes `Untitled` in the open file's folder and starts the inline rename, from the one
     menu — the control that used to make a top-level folder at once. */
  await menu.locator('[data-dag-sidebar-new-kind="folder"]').click();
  await expect.poll(() => fs.existsSync(path.join(BOARDS, folder, "inner", "Untitled")), { timeout: 5_000 }).toBe(true);
  const box = page.locator("[data-dag-sidebar-name]");
  await expect(box).toBeFocused();
  await expect(box).toHaveValue("Untitled");
  await box.press("Escape");
  await expect(folderRow(page, `${folder}/inner/Untitled`)).toHaveCount(1);

  /* A create the server refuses says its own sentence under the tree, and the list it guessed at
     is unchanged: no row, and no file. */
  await page.route("**/__board/create*", (route) =>
    route.fulfill({
      status: 400,
      contentType: "application/json",
      body: JSON.stringify({ error: "This vault refuses new boards." }),
    }),
  );
  const filesBefore = await page.locator("[data-dag-sidebar-file]").count();
  await newControl.click();
  await menu.locator('[data-dag-sidebar-new-kind="board"]').click();
  await expect(page.locator("[data-dag-sidebar-create-problem]")).toHaveText("This vault refuses new boards.");
  await expect(page.locator("[data-dag-sidebar-file]")).toHaveCount(filesBefore);
  expect(fs.readdirSync(path.join(BOARDS, folder, "inner")).filter((f) => f.endsWith(".board.md"))).toEqual(["plan.board.md"]);
});

test("a snapshot draws no sidebar and no shell around the page", async ({ page }) => {
  await page.goto(`/?board=${board()}`);
  await page.evaluate(() => localStorage.removeItem("dag:sidebar"));
  await page.goto(`/?board=${board()}&snapshot=1`);
  await ready(page);
  await expect(page.locator("[data-dag-sidebar]")).toHaveCount(0);
  await expect(page.locator(".dag-shell")).toHaveCount(0);
});

test("a list not heard yet is said to be loading, and the next page draws the one this browser kept", async ({
  page,
  context,
}) => {
  /* The listing held back, as one of nine hundred notes on the document store was: the column says
     it is on its way, never that the account is empty. */
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  await page.route("**/__board/list*", async (route) => {
    await held;
    await route.continue();
  });
  await fresh(page);
  await expect(page.locator("[data-dag-sidebar-loading]")).toHaveText("Loading your files…");
  await expect(page.getByText("Nothing here yet")).toHaveCount(0);
  release();
  await expect(folderRow(page, folder)).toBeVisible();
  await expect(page.locator("[data-dag-sidebar-loading]")).toHaveCount(0);
  await expect
    .poll(
      () =>
        page.evaluate(() =>
          Object.keys(localStorage)
            .filter((k) => k === "dag:file-list" || k.startsWith("dag:file-list@"))
            .map((k) => localStorage.getItem(k))
            .join(""),
        ),
      { timeout: 5_000 },
    )
    .toContain(folder);

  /* A second page in this browser draws what the first one kept, while its own listing is held. */
  const later = await context.newPage();
  let again!: () => void;
  const stillHeld = new Promise<void>((r) => (again = r));
  await later.route("**/__board/list*", async (route) => {
    await stillHeld;
    await route.continue();
  });
  await later.goto(`/?board=${board()}`);
  await expect(folderRow(later, folder)).toBeVisible();
  await expect(later.locator("[data-dag-sidebar-loading]")).toHaveCount(0);
  again();
  await later.close();
});

/*
 * The tree's empty slot has three states, and this is the third: a listing that could not be
 * asked for says so, with the way back, rather than waiting for ever on *Loading your files…*.
 */
test("a listing that fails says so at once, and Try again brings the list back", async ({ page }) => {
  /* The route stays broken until the check lets it answer, so the state the assertion sees is the
     failure and not a retry that happened to land first. */
  let broken = true;
  await page.route("**/__board/list*", async (route) => {
    if (!broken) return route.continue();
    await route.fulfill({
      status: 500,
      contentType: "application/json",
      body: JSON.stringify({ error: "The server is not answering." }),
    });
  });
  /* Not `fresh`, which waits for the board: the point is what the column says while the list is
     failing. The column first, so the two seconds below are about the failure and not about Vite
     having to compile the page on a cold dev server. */
  await page.goto(`/?board=${board()}`);
  await expect(page.locator("[data-dag-sidebar]")).toBeVisible({ timeout: 15_000 });
  const failed = page.locator("[data-dag-sidebar-failed]");
  await expect(failed).toBeVisible({ timeout: 2_000 });
  await expect(failed).toContainText("Can't reach your files");
  await expect(failed).toContainText("AnyDag's server isn't answering. Nothing you saved is lost.");
  await expect(page.locator("[data-dag-sidebar-retry]")).toHaveText("Try again");
  await expect(page.locator("[data-dag-sidebar-loading]")).toHaveCount(0);
  await expect(page.getByText("Nothing here yet")).toHaveCount(0);
  await ready(page);

  /* Unrouting and pressing Try again is the way back — and the tree's own retry may get there
     first, which is the same answer arriving without a reload. */
  broken = false;
  await expect(async () => {
    const again = page.locator("[data-dag-sidebar-retry]");
    if (await again.count()) await again.click({ timeout: 1_000 });
    await expect(failed).toHaveCount(0);
    await expect(fileRow(page, board())).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
});

test("a failure after the list loaded keeps the rows, dimmed", async ({ page }) => {
  await fresh(page);
  await expect(fileRow(page, board())).toBeVisible();

  await page.route("**/__board/list*", (route) =>
    route.fulfill({
      status: 500,
      contentType: "application/json",
      body: JSON.stringify({ error: "The server is not answering." }),
    }),
  );
  /* Something changed in the vault, which asks the list again — a folder an agent made, said here
     as the event that carries it. */
  await page.evaluate(() => dispatchEvent(new Event("dag:boards")));

  await expect(page.locator("[data-dag-sidebar-failed]")).toBeVisible({ timeout: 2_000 });
  /* The rows this browser had are still there, and dimmed to say they are the kept list. */
  await expect(fileRow(page, board())).toBeVisible();
  await expect(fileRow(page, board()).locator("..")).toHaveCSS("opacity", "0.55");
});

/**
 * A point in the tree's own space, below its rows: read off the tree, which is always there, rather
 * than off its last row (#493). Every worker's vault is a folder at the top level, so rows come and go
 * there while a test runs, and a row read the moment it was taken away has no box. The point is three
 * rows' height under the tree, so a folder another worker makes in between still leaves it empty.
 */
async function belowTheRows(page: Page): Promise<{ x: number; y: number }> {
  const tree = page.locator('.dag-sidebar__tree > [role="tree"]');
  await expect(page.locator("[data-dag-sidebar-row]").first()).toBeVisible();
  const box = (await tree.boundingBox())!;
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height + 96) };
}

/*
 * The two checks for the tree's own space run one after the other, never beside each other: both
 * make — or refuse to make — a file **at the top level of the vault**, which every worker's vault is
 * one directory of, and a compare of what is at the top level would read the other's make.
 */
test.describe("the tree's empty space", () => {
  test.describe.configure({ mode: "serial" });

  test("right-clicking the tree's empty space opens the + menu at the pointer, for the top level", async ({ page }) => {
    /* The browser's own menu is kept off the empty area: the tree answers the context menu event
     it is aimed at, and this records whether it did — on the way *out*, after the page's
     handlers have had their say. */
    await page.addInitScript(() => {
      const w = window as unknown as { cmPrevented: boolean[] };
      w.cmPrevented = [];
      addEventListener("contextmenu", (e) => w.cmPrevented.push(e.defaultPrevented));
    });
    /* Tall enough that the menu fits under the pointer, where the empty space is low in the window:
     the nudge back inside the window (NewMenu) would otherwise move it off the pointer. */
    await page.setViewportSize({ width: 1200, height: 1500 });
    await fresh(page, `/?board=${board()}`);

    /* Below the rows: the point is read off the tree, so the check does not guess where the rows end. */
    const at = await belowTheRows(page);
    await page.mouse.click(at.x, at.y, { button: "right" });
    const menu = page.locator("[data-dag-sidebar-new-menu]");
    await expect(menu).toBeVisible();
    const shown = (await menu.boundingBox())!;
    expect(Math.round(shown.x)).toBe(at.x);
    expect(Math.round(shown.y)).toBe(at.y);
    expect(await page.evaluate(() => (window as unknown as { cmPrevented: boolean[] }).cmPrevented)).toEqual([true]);

    /* The head names the top level, and that is what its rows make — though the open file is
     folders-deep, the tree's own space is no file's folder. */
    await expect(page.locator("[data-dag-sidebar-new-where]")).toHaveAttribute("data-dag-sidebar-new-where", "");
    await expect(page.locator("[data-dag-sidebar-new-where]")).toHaveText("New at the top level");

    /* Picking Note makes `untitled` (numbered if taken) at the top level of the vault and opens it.
     The poll waits for the URL to carry a note at all — before the page navigates, it carries none,
     and an empty value would be a pass about nothing. */
    await menu.locator('[data-dag-sidebar-new-kind="note"]').click();
    await expect.poll(() => new URL(page.url()).searchParams.get("note"), { timeout: 10_000 }).toMatch(/^[^/]+$/);
    made = String(new URL(page.url()).searchParams.get("note"));
    expect(fs.existsSync(path.join(BOARDS, `${made}.md`))).toBe(true);
    await expect(page.locator("[data-dag-note-view]")).toBeVisible();

    /* And a row is still its own menu: right-clicking one opens the row's, never the New menu. */
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await fileRow(page, note()).click({ button: "right" });
    await expect(page.locator("[data-dag-sidebar-menu]")).toBeVisible();
    await expect(menu).toHaveCount(0);
  });

  test("locked, the empty space's menu is offered with its entries blocked, and makes nothing", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("dag:locked", "1"));
    await page.setViewportSize({ width: 1200, height: 1500 });
    await fresh(page, `/?board=${board()}`);
    /* Nothing was made, wherever it would have gone: the top level has no new note, and the URL
     no note. Any `.md` that is not a board, a quiz or a table is a note. */
    const topNotes = () =>
      fs
        .readdirSync(BOARDS)
        .filter(
          (f) =>
            f.endsWith(".md") &&
            !f.endsWith(".board.md") &&
            !f.endsWith(".quiz.md") &&
            !f.endsWith(".table.md") &&
            !f.startsWith("e2e-"),
        )
        .sort()
        .join();
    const was = topNotes();
    const at = await belowTheRows(page);
    await page.mouse.click(at.x, at.y, { button: "right" });
    const menu = page.locator("[data-dag-sidebar-new-menu]");
    await expect(menu).toBeVisible();
    /* Every entry is offered, carries the lock's style, and a press on one is answered. */
    for (const kind of ["board", "note", "task", "event", "quiz", "table", "folder", "upload"])
      await expect(menu.locator(`[data-dag-sidebar-new-kind="${kind}"]`)).toHaveAttribute("data-dag-readonly-blocked", "");
    await expect(menu.locator("[data-dag-sidebar-menu-locked]")).toHaveText("Read only: unlock to make anything.");

    /* The press is kept — `aria-disabled`, never the attribute that deadens a button — so the
     top bar's pill shakes. Playwright refuses an `aria-disabled` target of its own accord, hence
     `force`. */
    await menu.locator('[data-dag-sidebar-new-kind="note"]').click({ force: true });
    await expect(page.locator("[data-dag-readonly-pill]")).toHaveAttribute("data-dag-readonly-shake", "");
    await expect.poll(() => new URL(page.url()).searchParams.get("note")).toBe(null);
    await page.waitForTimeout(200);
    expect(topNotes()).toBe(was);
  });
});
