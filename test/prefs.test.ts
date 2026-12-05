import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  ACCOUNT_PREF_KEYS,
  CALENDAR_DAY_LAYOUT,
  CALENDAR_HIDE,
  CALENDAR_OUTSIDE_OFF,
  CALENDAR_VIEW,
  CALENDAR_WEEK_LAYOUT,
  FILE_LIST,
  PREF_KEYS,
  QUIZ_ABOUT,
  RECENT_FILES,
  SETTINGS_TAB,
  PLACES_AWAY,
  SIDEBAR_FOLDERS,
  SIDEBAR_HIDDEN,
  STAMP,
  SYNC,
  TASKS_OPEN,
  TASKS_PINS,
  TASK_PANEL,
  TASKS_VIEW,
  TELEMETRY_PENDING,
  WEEK_START,
  VAULT_PREF_KEYS,
  VAULT_STAMP,
  NOTIFY_ASKED,
  REMINDERS_SHOWN,
} from "@/settings/prefs";
import { LOCKED } from "@/settings/lock";
import { STORE } from "@/settings/store";
import { RECENT_KEY } from "@/ui/modelList";
import { SAVED_VIEW } from "@/ui/graph/saved";
import { SAVED_TABS, WINDOW_SEEN } from "@/ui/tabs/saved";
import { SECRET } from "@/vault/secret";
import { LAST } from "@/vault/current";

/**
 * The preference list, held closed.
 *
 * `PREF_KEYS` is what `sync.ts` sends to the account, so a sixth key added in a component and not
 * here is a preference that silently stops following anybody — it keeps working perfectly on the
 * machine it was set on, which is exactly why nobody would notice. That is the same failure mode
 * `check-skill.mjs` exists for one layer out, and the same answer: read the source for the set, and
 * fail on anything in it that the list does not name.
 *
 * The other three keys are deliberately *not* in `PREF_KEYS`, and each for its own reason:
 * `dag:settings` is the object `store.ts` validates and travels under its own name; `dag:prefs-at` is
 * when this browser last changed something, which is the sync's own bookkeeping; and `dag:sync` says
 * whether this browser syncs at all, which is a fact about the browser and would be absurd to
 * store against a person.
 */

const SRC = path.resolve(__dirname, "../src");

/** Every `dag:`-prefixed string literal in `src/`, which is every storage key and every event. */
function literals(): Set<string> {
  const found = new Set<string>();
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.tsx?$/.test(entry.name)) {
        for (const m of fs.readFileSync(full, "utf8").matchAll(/"(dag:[a-z0-9:-]+)"/g)) found.add(m[1]!);
      }
    }
  };
  walk(SRC);
  return found;
}

/**
 * The `dag:` names that are events rather than storage.
 *
 * They share the prefix because they share a namespace — which `docs/architecture/things-that-will-bite.md` records as a hazard that
 * has bitten three times — so telling them apart has to be done by hand. Each is dispatched on
 * `window` or `document` and none is ever written to `localStorage`.
 */
const EVENTS = new Set([
  /* The server's answer to which features this build carries landed (`src/features.ts`). */
  "dag:features",
  "dag:board",
  "dag:boards",
  /* A note changed: the change feed's event for the second kind of file. */
  "dag:note",
  /* And a quiz, the third. */
  "dag:quiz",
  /* And an attachment, the fourth. */
  "dag:file",
  /* A file dropped on the board was refused — too big, a type this server does not take. */
  "dag:upload-problem",
  /* And a table, the fifth. */
  "dag:table",
  /* An answer reached the server, or the threshold moved: everything that draws Mistakes
     asks again. A window event, because a practice record is not a file and the feed does not carry it. */
  "dag:practice",
  "dag:zoom",
  "dag:view",
  "dag:tidy",
  /* `dag:tidy`'s sibling: a script asking the page for the export the menu would save. */
  "dag:export",
  "dag:links-preview",
  "dag:link-bend",
  "dag:settings",
  "dag:prefs",
  /* A setting's write landed, and the row that owns it says Saved: `settings/saved.ts`. */
  "dag:settings-saved",
  /* The sidebar asking the page for a card it renders — search, settings or feedback.
     Not `dag:settings`, which is the settings-changed event above: one name meaning two things is
     the namespace hazard this list exists to keep visible. */
  "dag:chrome",
  /* A link or a search result pointed the page at one part of a document — the hash
     changed under `replaceState`, which fires no `hashchange` of its own. See `refs/target.ts`. */
  "dag:target",
  /* A share link's live channel: the document changed, or the link stopped opening it.
     Server-sent events on the visitor's own stream, never `dag:note`'s or `dag:board`'s feed. */
  /* A sidebar row let go over a board's canvas: the board page places that file's card. */
  "dag:place-file",
  /* A request was refused because this tab's vault is not there any more: the page goes home. */
  "dag:vault-gone",
  /* A second finger landed on the board: the viewport pinches, and an item a finger was moving lets go. */
  "dag:pinch",
  /* A link that navigates by hand asking the page to open a reference itself rather than load. */
  "dag:follow",
  /* This tab locked or unlocked; another tab hears the key's `storage` event instead. */
  "dag:lock",
  /* Something that writes was refused because the app is locked: the notice says so. */
  "dag:lock-refused",
  /* The trash changed: the change feed's event, and this tab's own after a delete, a
     restore or a delete for good — `onTrash`, `onBoards`' shape. */
  "dag:trash",
  /* Whether this install sends logs, heard or changed (`telemetry/client.ts`): the answer is the
     server's, never stored here. */
  "dag:telemetry",
  /* A sidebar change drawn before the server answers, made or let go: every list redraws. */
  "dag:guessed",
  /* A linked vault's sync status changed: the change feed's event, a `SyncStatus`. */
  "dag:vault-sync",
  /* The vault's tag list changed: the change feed's event, and this tab's own after it creates,
     recolours or deletes a tag — `onTags`, `onTrash`'s shape. */
  "dag:tags",
  /* A file was turned into another kind (#721): `Shell`'s notice says so and offers its Undo. */
  "dag:turned",
  /* The server no longer lets this page in — `anydag serve` restarted under it (#402): the page
     state that says so, and how to get back. */
  "dag:server-lost",
  /* The other calendars changed in Settings — one added, read again or removed — so a calendar
     that is open asks for their events again (#738). The addresses are the server's, never here. */
  "dag:calendars",
  /* This page asked for permission to notify, so Settings redraws the answer (#737). */
  "dag:notify",
  /* A reminder's notification was pressed: the calendar puts that event in front (#737). */
  "dag:reminder-focus",
]);

describe("the preference list", () => {
  it("names every stored key but the keys that are deliberately not preferences", () => {
    const stored = [...literals()].filter((k) => !EVENTS.has(k)).sort();
    const accounted = new Set<string>([
      ...PREF_KEYS,
      STORE,
      STAMP,
      SYNC,
      SIDEBAR_FOLDERS,
      SIDEBAR_HIDDEN,
      TASKS_VIEW,
      TASK_PANEL,
      QUIZ_ABOUT,
      SETTINGS_TAB,
      CALENDAR_VIEW,
      /* Whether a week and a day are lists or hours (#743): view state, like the range. */
      CALENDAR_WEEK_LAYOUT,
      CALENDAR_DAY_LAYOUT,
      LAST,
      VAULT_STAMP,
      FILE_LIST,
      RECENT_FILES,
      LOCKED,
      RECENT_KEY,
      /* The logs answer an off build holds for the first build that can carry it (#326). */
      TELEMETRY_PENDING,
      /* A window's tabs, kept here only when the settings do not sync (#264). */
      SAVED_TABS,
      /* How the Graph page was left, kept here only when the settings do not sync (#459). */
      SAVED_VIEW,
      /* Whether this window has had the app in it: a session's, so a bare address is Home in it. */
      WINDOW_SEEN,
      /* `anydag serve`'s secret path, this origin's alone and never a preference: syncing it would
         carry it to another machine, where it opens nothing, and out of the origin it guards (#339). */
      SECRET,
      /* The reminders this browser showed in a vault, so one is shown once (#737): bookkeeping. */
      REMINDERS_SHOWN,
      /* Whether this browser asked to notify, so it asks once (#737): this browser's alone. */
      NOTIFY_ASKED,
      /* The other calendars turned off in the calendar's Display (#741): which calendars this machine
         reads is already this machine's, so hiding one is too. */
      CALENDAR_OUTSIDE_OFF,
    ]);
    const loose = stored.filter((k) => !accounted.has(k));
    expect(loose, "a `dag:` key nothing accounts for — add it to PREF_KEYS, or to the note above").toEqual([]);
  });

  it("does not carry its own bookkeeping to the account", () => {
    /* `dag:prefs-at` travels as `at`, and `dag:sync` does not travel at all. In
       `PREF_KEYS` it would be adopted from the account like anything else — which means one
       browser could turn it off for every other browser, with no way back. */
    expect(PREF_KEYS as readonly string[]).not.toContain(STAMP);
    expect(PREF_KEYS as readonly string[]).not.toContain(SYNC);
    expect(PREF_KEYS as readonly string[]).not.toContain(STORE);
    /* Which folders are unfolded is this browser's view, like a scroll position. */
    expect(PREF_KEYS as readonly string[]).not.toContain(SIDEBAR_FOLDERS);
    /* Nor which kinds of file its tree hides — the same view state, for the same reason (#360). */
    expect(PREF_KEYS as readonly string[]).not.toContain(SIDEBAR_HIDDEN);
    /* Nor is whether the Tasks page is a list or a board. */
    expect(PREF_KEYS as readonly string[]).not.toContain(TASKS_VIEW);
    /* Nor whether a run's About panel is folded away. */
    expect(PREF_KEYS as readonly string[]).not.toContain(QUIZ_ABOUT);
    /* Nor which tab of the Settings modal was open last. */
    expect(PREF_KEYS as readonly string[]).not.toContain(SETTINGS_TAB);
    /* Nor which view the calendar opens on — but what it shows, and where a week starts, are the
       account's. */
    expect(PREF_KEYS as readonly string[]).not.toContain(CALENDAR_VIEW);
    expect(PREF_KEYS as readonly string[]).not.toContain(CALENDAR_WEEK_LAYOUT);
    expect(PREF_KEYS as readonly string[]).not.toContain(CALENDAR_DAY_LAYOUT);
    expect(ACCOUNT_PREF_KEYS as readonly string[]).toContain(CALENDAR_HIDE);
    expect(ACCOUNT_PREF_KEYS as readonly string[]).toContain(WEEK_START);
    /* Nor which vault this browser was in last, which is what a bare `/` resumes, nor the clock
       that dates a vault's bundle — it travels as that bundle's `at`. */
    expect(PREF_KEYS as readonly string[]).not.toContain(LAST);
    expect(PREF_KEYS as readonly string[]).not.toContain(VAULT_STAMP);
    /* Nor whether this browser is locked: a phone stays locked while the
       laptop edits, and a lock that followed the account would lock the laptop too. */
    expect(PREF_KEYS as readonly string[]).not.toContain(LOCKED);
    /* Nor the five models this browser picked last: a quick choice here need not become a list on
       every other machine, and the picker works without it. */
    expect(PREF_KEYS as readonly string[]).not.toContain(RECENT_KEY);
    /* Nor the logs answer an off build is holding for the first one that can carry it (#326): it is
       the install's answer in transit, not a preference that travels with the settings. */
    expect(PREF_KEYS as readonly string[]).not.toContain(TELEMETRY_PENDING);
    /* Nor which documents a window had open: that is the window's, kept in the app's home or, with
       sync off, here — never carried to another machine as a setting (#264). */
    expect(PREF_KEYS as readonly string[]).not.toContain(SAVED_TABS);
  });

  it("splits into the account's half and the vault's, with nothing in both or neither", () => {
    expect([...ACCOUNT_PREF_KEYS, ...VAULT_PREF_KEYS].sort()).toEqual([...PREF_KEYS].sort());
    expect(ACCOUNT_PREF_KEYS.filter((k) => (VAULT_PREF_KEYS as readonly string[]).includes(k))).toEqual([]);
    /* The favourites, the attachments folder and the links switch go with the vault; how the window
       is laid out, the theme and the AI choices are the person's (#191). */
    expect([...VAULT_PREF_KEYS].sort()).toEqual([
      "dag:attachments",
      "dag:favourites",
      "dag:tasks-folder",
      "dag:templates",
      "dag:update-links",
    ]);
    expect(ACCOUNT_PREF_KEYS as readonly string[]).toContain("dag:theme");
    expect(ACCOUNT_PREF_KEYS as readonly string[]).toContain("dag:ai");
    /* The side panel's width (Details or the Assistant) is how this person reads beside a page:
       it travels with them, and another vault does not have its own. */
    expect(ACCOUNT_PREF_KEYS as readonly string[]).toContain("dag:side-panel-w");
    expect(VAULT_PREF_KEYS as readonly string[]).not.toContain("dag:side-panel-w");
    /* How big this person reads their notes and the app is theirs too, in every vault (#325). */
    expect(ACCOUNT_PREF_KEYS as readonly string[]).toContain("dag:text-size");
    expect(VAULT_PREF_KEYS as readonly string[]).not.toContain("dag:text-size");
    /* Which places are put away is how this person's sidebar is arranged, in every vault (#674):
       the places are the app's, not a folder's. */
    expect(PREF_KEYS as readonly string[]).toContain(PLACES_AWAY);
    expect(ACCOUNT_PREF_KEYS as readonly string[]).toContain(PLACES_AWAY);
    expect(VAULT_PREF_KEYS as readonly string[]).not.toContain(PLACES_AWAY);
    /* Whether Tasks' places are unfolded, and which projects are pinned under it, are how this
       person's sidebar is arranged too (#724): the person's, in every vault. */
    expect(PREF_KEYS as readonly string[]).toContain(TASKS_OPEN);
    expect(ACCOUNT_PREF_KEYS as readonly string[]).toContain(TASKS_OPEN);
    expect(VAULT_PREF_KEYS as readonly string[]).not.toContain(TASKS_OPEN);
    expect(PREF_KEYS as readonly string[]).toContain(TASKS_PINS);
    expect(ACCOUNT_PREF_KEYS as readonly string[]).toContain(TASKS_PINS);
    expect(VAULT_PREF_KEYS as readonly string[]).not.toContain(TASKS_PINS);
  });

  it("has no duplicates, because a key adopted twice is a key written twice", () => {
    expect(new Set(PREF_KEYS).size).toBe(PREF_KEYS.length);
  });
});
