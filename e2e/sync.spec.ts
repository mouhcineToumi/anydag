import { execFile, spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import { BOARDS } from "./boards";
import { expect, test, type Page } from "./fixture";
import { openSettings, openSidebar } from "./sidebar";

/**
 * Sync, the way a person meets it: pair this vault with a server in Settings → Sync,
 * upload it under a passphrase, write the recovery code down, and watch the status; then a second
 * device — the CLI in-process on its own home and folder — downloads it, edits a note, and the open
 * note here picks the edit up.
 *
 * **The second device is a second app home.** Linking adopts the remote's id, so a download into
 * another vault of the same app server would rekey it to an id already open there and be refused.
 *
 * **A link is caught half done through a door in front of the api server** (#678): a plain proxy that
 * can hold a vault's blobs after the first few, so Settings is closed while an upload or a download
 * really is on its way, and the end is waited for in the page.
 *
 * **The api server is this spec's own**: PGlite in a temp folder on a free port, with the account and
 * both pairing codes made through its admin CLI *before* it starts (PGlite is opened by one process
 * at a time). Everything lives in one temp folder, which is the only thing removed afterwards.
 *
 * The vault is made through the route and opened for the page; the suite's own is put back as the
 * default at once, for the checks that are about the default (`vaults.spec.ts` opts in to them).
 */

test.describe.configure({ mode: "serial" });

const run = promisify(execFile);
const HOME = fs.realpathSync(BOARDS);
const PASS = "correct horse battery";
const ROOT = process.cwd();
const SYNC_BIN = path.join(ROOT, "api", "dist", "anydag-api.mjs");

let tmp = "";
let server: ChildProcess | null = null;
let url = "";
let codes: string[] = [];
let vaultId = "";
let vaultDir = "";
/** The vaults the later tests make, closed and forgotten after. */
const others: string[] = [];
let door: Door;

const freePort = (): Promise<number> =>
  new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address() as net.AddressInfo;
      s.close(() => resolve(port));
    });
  });

interface Held {
  /** A blob request has arrived and is being held. */
  arrived: Promise<void>;
  /** Let everything held, and everything after it, through. */
  release(): void;
  /** Hang up on what is held, and on every blob request after it until `release`. */
  drop(): void;
}

interface Door {
  url: string;
  /** Pass `pass` blob requests of this method, then hold. */
  hold(method: "GET" | "PUT", pass: number): Held;
  close(): Promise<void>;
}

async function doorTo(upstream: string): Promise<Door> {
  let gate: { method: string; pass: number; dropping: boolean; waiting: [() => void, () => void][]; arrived(): void } | null =
    null;
  const proxy = http.createServer((req, res) => {
    const through = () => {
      const up = http.request(
        `${upstream}${req.url}`,
        { method: req.method, headers: { ...req.headers, host: new URL(upstream).host } },
        (got) => {
          res.writeHead(got.statusCode ?? 502, got.headers);
          got.pipe(res);
        },
      );
      up.on("error", () => res.destroy());
      res.on("close", () => up.destroy());
      req.pipe(up);
    };
    const hang = () => req.socket.destroy();
    if (!gate || req.method !== gate.method || !req.url?.includes("/blobs/") || gate.pass-- > 0) return through();
    gate.arrived();
    if (gate.dropping) return hang();
    gate.waiting.push([through, hang]);
  });
  const port = await freePort();
  await new Promise<void>((resolve) => proxy.listen(port, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${port}`,
    hold(method, pass) {
      let arrived = () => {};
      const first = new Promise<void>((resolve) => (arrived = resolve));
      const mine = { method, pass, dropping: false, waiting: [] as [() => void, () => void][], arrived };
      gate = mine;
      return {
        arrived: first,
        release() {
          if (gate === mine) gate = null;
          for (const [through] of mine.waiting.splice(0)) through();
        },
        drop() {
          mine.dropping = true;
          for (const [, hang] of mine.waiting.splice(0)) hang();
        },
      };
    },
    close() {
      proxy.closeAllConnections();
      return new Promise((resolve) => proxy.close(() => resolve()));
    },
  };
}

test.beforeAll(async () => {
  test.setTimeout(120_000);
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-e2e-sync-"));
  await run("node", [path.join(ROOT, "api", "build.mjs")], { cwd: ROOT });
  const port = await freePort();
  url = `http://127.0.0.1:${port}`;
  const env = {
    ...process.env,
    ANYDAG_API_DATA: path.join(tmp, "server"),
    ANYDAG_API_PORT: String(port),
    ANYDAG_API_HOST: "127.0.0.1",
    ANYDAG_API_PUBLIC_URL: url,
  };
  await run("node", [SYNC_BIN, "account", "add", "e2e"], { env });
  for (let i = 0; i < 7; i++) {
    const out = (await run("node", [SYNC_BIN, "pair", "e2e"], { env })).stdout;
    codes.push(/^code:\s+(\S+)/m.exec(out)![1]!);
  }
  server = spawn("node", [SYNC_BIN, "serve"], { env, stdio: "ignore" });
  const end = Date.now() + 30_000;
  for (;;) {
    try {
      if ((await fetch(`${url}/v1/health`)).ok) break;
    } catch {
      /* Not listening yet. */
    }
    if (Date.now() > end) throw new Error("the api server did not start");
    await new Promise((r) => setTimeout(r, 200));
  }
  door = await doorTo(url);
});

test.afterAll(async ({ request }) => {
  await request.post("/api/vaults/open", { data: { path: HOME } }).catch(() => undefined);
  for (const id of [vaultId, ...others]) {
    if (id) await request.post("/api/vaults/close", { data: { id, forget: true } }).catch(() => undefined);
  }
  await door?.close();
  if (server?.pid) server.kill();
  /* Only the folder this spec made — and only if it made one. */
  if (tmp && path.basename(tmp).startsWith("anydag-e2e-sync-")) fs.rmSync(tmp, { recursive: true, force: true });
});

/** The CLI as another device: its own home, its own folder, the app in this process. */
const deviceIn = (name: string, ...args: string[]) => {
  const dir = path.join(tmp, name);
  return run("node", [path.join(ROOT, "cli", "anydag.mjs"), "--vault", path.join(dir, "vault"), ...args], {
    env: { ...process.env, ANYDAG_HOME: path.join(dir, "home") },
    cwd: ROOT,
  });
};
const device = (...args: string[]) => deviceIn("second", ...args);

/** A vault of the page's own, holding `notes` notes; the suite's stays the default. */
async function ownVault(page: Page, name: string, notes: number): Promise<{ id: string; path: string }> {
  const parent = path.join(tmp, `browser-${name}`);
  fs.mkdirSync(parent);
  const made = await page.request.post("/api/vaults/create", { data: { parent, name } });
  expect(made.ok(), await made.text()).toBe(true);
  const v = ((await made.json()) as { vault: { id: string; path: string } }).vault;
  others.push(v.id);
  await page.request.post("/api/vaults/open", { data: { path: HOME } });
  for (let i = 1; i <= notes; i++) {
    fs.writeFileSync(path.join(v.path, `Note ${i}.md`), `---\ntitle: Note ${i}\n---\n\nnote number ${i} of ${name}\n`);
  }
  return v;
}

/** Pair a vault with the server through the door, by the route. */
async function pairThroughDoor(page: Page, vault: string, code: string): Promise<void> {
  const got = await page.request.post(`/api/sync/pair?vault=${vault}`, { data: { server: door.url, code, device: "page" } });
  expect(got.ok(), await got.text()).toBe(true);
}

async function upload(page: Page): Promise<void> {
  await page.locator('[data-dag-sync-choose="upload"]').click();
  await page.locator("[data-dag-sync-pass]").fill(PASS);
  await page.locator("[data-dag-sync-pass-again]").fill(PASS);
  await page.locator("[data-dag-sync-upload]").click();
}

const settingsDialog = (page: Page) => page.locator("[data-dag-settings]");
const syncRow = (page: Page) => page.locator("[data-dag-sync-row]");
const ended = (page: Page) => page.locator("[data-dag-sync-ended]");

test("pair, upload and watch the status in the browser; a second device downloads, edits, and the open note follows", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const heard: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning") heard.push(`${m.type()}: ${m.text()}`);
  });
  page.on("pageerror", (e) => heard.push(String(e)));

  // A vault of its own, holding one note.
  const parent = path.join(tmp, "browser");
  fs.mkdirSync(parent);
  const made = await page.request.post("/api/vaults/create", { data: { parent, name: "synced" } });
  expect(made.ok(), await made.text()).toBe(true);
  const v = ((await made.json()) as { vault: { id: string; path: string } }).vault;
  vaultId = v.id;
  vaultDir = v.path;
  await page.request.post("/api/vaults/open", { data: { path: HOME } });
  fs.writeFileSync(path.join(vaultDir, "Plan.md"), "---\ntitle: Plan\n---\n\nthe first line, written in the browser vault\n");

  await page.goto(`/?vault=${vaultId}&note=Plan`);
  await expect(page.locator(".bn-editor")).toContainText("the first line");

  // Settings → Sync: pair.
  await openSettings(page, "sync");
  await page.locator("[data-dag-sync-server-input]").fill(url);
  await page.locator("[data-dag-sync-code]").fill(codes[0]!);
  await page.locator("[data-dag-sync-device-input]").fill("browser");
  await page.locator("[data-dag-sync-pair]").click();

  // Upload: the passphrase twice, then the recovery code, written down and typed back.
  await page.locator('[data-dag-sync-choose="upload"]').click();
  await page.locator("[data-dag-sync-pass]").fill(PASS);
  await page.locator("[data-dag-sync-pass-again]").fill(PASS);
  await page.locator("[data-dag-sync-upload]").click();
  const recovery = ((await page.locator("[data-dag-sync-recovery]").textContent()) ?? "").trim();
  expect(recovery).toMatch(/^[0-9A-Z]{4}(-[0-9A-Z]{4}){5,}$/);
  await expect(page.locator("[data-dag-sync-recovery-done]")).toBeDisabled();
  await page.locator("[data-dag-sync-recovery-saved]").check();
  await page.locator("[data-dag-sync-recovery-typed]").fill(recovery);
  await page.locator("[data-dag-sync-recovery-done]").click();

  // The status: synced, nothing pending, and the sidebar's foot says so too.
  await expect(page.locator("[data-dag-sync-state]")).toHaveAttribute("data-dag-sync-state", "idle");
  await expect(page.locator("[data-dag-sync-pending]")).toHaveAttribute("data-dag-sync-pending", "0");
  await expect(page.locator("[data-dag-sync-server]").first()).toContainText(url);
  const status = (await (await page.request.get(`/api/sync?vault=${vaultId}`)).json()) as { remote: string; linked: boolean };
  expect(status.linked).toBe(true);
  /* Escape, on purpose: the recovery step's Close unmounts under the focus, and the dialog has to
     have taken it back or the modal never hears the key. */
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-dag-settings]")).toBeHidden();
  await openSidebar(page);
  await expect(page.locator("[data-dag-sync-row]")).toHaveAttribute("data-dag-sync-row", "idle");

  // Second device: pair, download, and the note is on its disk.
  const pass = path.join(tmp, "pass");
  fs.writeFileSync(pass, `${PASS}\n`);
  fs.mkdirSync(path.join(tmp, "second", "vault"), { recursive: true });
  fs.mkdirSync(path.join(tmp, "second", "home"), { recursive: true });
  await device("sync", "pair", url, codes[1]!, "--device", "second");
  await device("sync", "link", "--download", status.remote, "--passphrase-file", pass);
  const there = path.join(tmp, "second", "vault", "Plan.md");
  expect(fs.readFileSync(there, "utf8")).toContain("the first line, written in the browser vault");

  // It edits the note and syncs.
  fs.writeFileSync(there, fs.readFileSync(there, "utf8") + "\na line from the second device\n");
  await device("sync", "now");

  // Back here, with the note open: Sync now, and the editor shows the line. Waited on in the page.
  await page.request.post(`/api/sync/now?vault=${vaultId}`);
  await expect(page.locator(".bn-editor")).toContainText("a line from the second device", { timeout: 20_000 });
  expect(fs.readFileSync(path.join(vaultDir, "Plan.md"), "utf8")).toContain("a line from the second device");

  // Devices: the second one is listed, and revoking it signs it out.
  await openSettings(page, "sync");
  const row = page.locator("[data-dag-sync-device]").filter({ hasText: "second" });
  await expect(row).toBeVisible();
  await expect(page.locator("[data-dag-sync-me]")).toBeVisible();
  await row.locator("[data-dag-sync-revoke]").click();
  await row.locator("[data-dag-sync-revoke-yes]").click();
  await expect(row).toContainText("revoked");
  await expect(row.locator("[data-dag-sync-revoke]")).toHaveCount(0);

  expect(heard).toEqual([]);
});

test("closing Settings during a first upload does not stop it, and its end is reported", async ({ page }) => {
  test.setTimeout(90_000);
  const v = await ownVault(page, "closing", 6);
  await pairThroughDoor(page, v.id, codes[2]!);
  const held = door.hold("PUT", 2);
  await page.goto(`/?vault=${v.id}&note=Note%201`);
  await expect(page.locator(".bn-editor")).toContainText("note number 1");
  await openSettings(page, "sync");
  await upload(page);
  await held.arrived;

  // The pane says the steps in words, with the count, and that the dialog may be closed.
  const working = page.locator('[data-dag-sync-working="upload"]');
  await expect(working.locator("[data-dag-sync-step]")).toHaveText(/^Uploading… 2 of \d+$/);
  await expect(working.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "2");
  await expect(working.locator("[data-dag-sync-carries]")).toHaveText("You can close Settings. The upload carries on.");
  await expect(page.locator("[data-dag-sync-pass]")).toBeHidden();

  // Escape, from where the button that started it left the focus.
  await page.keyboard.press("Escape");
  await expect(settingsDialog(page)).toHaveCount(0);
  await openSidebar(page);
  await expect(syncRow(page)).toHaveText(/^Uploading… 2 of \d+$/);
  await expect(ended(page)).toHaveCount(0);

  // The row is the way back to it, and closing again changes nothing.
  await syncRow(page).click();
  await expect(working).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(settingsDialog(page)).toHaveCount(0);

  held.release();
  await expect(ended(page)).toHaveAttribute("data-dag-sync-ended", "done");
  await expect(ended(page)).toContainText("Upload finished. Save the recovery code.");
  await expect(syncRow(page)).toHaveText("Save the recovery code");
  const status = (await (await page.request.get(`/api/sync?vault=${v.id}`)).json()) as { linked: boolean; pending: number };
  expect(status).toMatchObject({ linked: true, pending: 0 });

  // The code was not lost with the dialog: the toast opens it, and typing it back ends the work.
  await page.locator("[data-dag-sync-ended-open]").click();
  await expect(ended(page)).toHaveCount(0);
  const recovery = ((await page.locator("[data-dag-sync-recovery]").textContent()) ?? "").trim();
  expect(recovery).toMatch(/^[0-9A-Z]{4}(-[0-9A-Z]{4}){5,}$/);
  await page.locator("[data-dag-sync-recovery-saved]").check();
  await page.locator("[data-dag-sync-recovery-typed]").fill(recovery);
  await page.locator("[data-dag-sync-recovery-done]").click();
  await expect(page.locator("[data-dag-sync-state]")).toHaveAttribute("data-dag-sync-state", "idle");
  await page.keyboard.press("Escape");
  await expect(syncRow(page)).toHaveText("Synced");
});

test("an upload the server stops answering part way is reported as not finished", async ({ page }) => {
  test.setTimeout(90_000);
  const v = await ownVault(page, "stopped", 4);
  await pairThroughDoor(page, v.id, codes[3]!);
  const held = door.hold("PUT", 1);
  await page.goto(`/?vault=${v.id}&note=Note%201`);
  await openSettings(page, "sync");
  await upload(page);
  await held.arrived;
  await page.keyboard.press("Escape");
  await expect(settingsDialog(page)).toHaveCount(0);

  held.drop();
  await expect(ended(page)).toHaveAttribute("data-dag-sync-ended", "failed", { timeout: 30_000 });
  await expect(page.getByRole("alert").filter({ has: page.locator("[data-dag-sync-ended-open]") })).toContainText(
    "Upload not finished: server unreachable.",
  );
  await page.locator("[data-dag-sync-ended-open]").click();
  await expect(page.locator("[data-dag-sync-recovery]")).toBeVisible();
  await expect(page.locator('[data-dag-settings-pane="sync"] [role="alert"]')).toContainText("Upload not finished");
  held.release();
  await page.request.post(`/api/sync/unlink?vault=${v.id}`, { data: {} });
});

test("a download takes the page to the vault's new id, carries on there, and its end is reported", async ({ page }) => {
  test.setTimeout(150_000);
  // Another device uploads a vault of its own.
  const pass = path.join(tmp, "pass-third");
  fs.writeFileSync(pass, `${PASS}\n`);
  const there = path.join(tmp, "third", "vault");
  fs.mkdirSync(there, { recursive: true });
  fs.mkdirSync(path.join(tmp, "third", "home"), { recursive: true });
  for (let i = 1; i <= 5; i++) fs.writeFileSync(path.join(there, `Far ${i}.md`), `---\ntitle: Far ${i}\n---\n\nfar ${i}\n`);
  await deviceIn("third", "sync", "pair", url, codes[4]!, "--device", "third");
  await deviceIn("third", "sync", "link", "--upload", "--passphrase-file", pass);
  const remote = (JSON.parse(fs.readFileSync(path.join(there, ".anydag", "vault.json"), "utf8")) as { id: string }).id;

  const v = await ownVault(page, "empty", 0);
  others.push(remote);
  await pairThroughDoor(page, v.id, codes[5]!);
  const held = door.hold("GET", 1);
  await page.goto(`/?vault=${v.id}`);
  await openSettings(page, "sync");
  await page.locator('[data-dag-sync-choose="download"]').click();
  await page.locator("[data-dag-sync-remote]").selectOption(remote);
  await page.locator("[data-dag-sync-secret]").fill(PASS);
  await page.locator('[data-dag-sync-join="download"]').click();
  await held.arrived;

  // The vault took the remote's id: the page follows it there rather than going home.
  await expect(page).toHaveURL(new RegExp(`vault=${remote}`), { timeout: 20_000 });
  await openSidebar(page);
  await expect(syncRow(page)).toHaveAttribute("data-dag-sync-work", "download");
  await expect(syncRow(page)).toHaveText(/^Downloading… 1 of \d+$/);
  await openSettings(page, "sync");
  await expect(page.locator('[data-dag-sync-working="download"]')).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(settingsDialog(page)).toHaveCount(0);

  held.release();
  await expect(ended(page)).toHaveAttribute("data-dag-sync-ended", "done", { timeout: 20_000 });
  await expect(ended(page)).toContainText("Download finished.");
  await expect(syncRow(page)).toHaveText("Synced");
  expect(fs.readFileSync(path.join(v.path, "Far 5.md"), "utf8")).toContain("far 5");
});

test("pairing is a moment of work: the dialog holds it, with no row and no notice", async ({ page }) => {
  const v = await ownVault(page, "moment", 1);
  let release = () => {};
  const open = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/sync/pair*", async (route) => {
    await open;
    await route.continue();
  });
  await page.goto(`/?vault=${v.id}&note=Note%201`);
  await openSettings(page, "sync");
  await page.locator("[data-dag-sync-server-input]").fill(door.url);
  await page.locator("[data-dag-sync-code]").fill(codes[6]!);
  const pair = page.locator("[data-dag-sync-pair]");
  await pair.click();
  await expect(pair).toHaveText("Pairing…");
  await expect(pair).toBeDisabled();
  await expect(page.locator("[data-dag-sync-working]")).toHaveCount(0);
  await expect(syncRow(page)).toHaveCount(0);
  await expect(ended(page)).toHaveCount(0);
  release();
  await expect(page.locator('[data-dag-sync-choose="upload"]')).toBeVisible();
  await expect(ended(page)).toHaveCount(0);
});
