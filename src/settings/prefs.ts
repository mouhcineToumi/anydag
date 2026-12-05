/**
 * The one place a *preference* touches `localStorage`.
 *
 * Five keys had grown up in five files — the board list's open state in `App`, the library's beside
 * it, the panel's mode in `useEditor`, its width in `Inspector`, the theme in `useTheme` — each
 * with its own `try`/`catch` and its own idea of what a blocked accessor means. That was fine while
 * a preference was a fact about this window. It stopped being fine the moment they had to follow
 * the person: something has to be able to say *what the whole set is*, and five scattered call sites
 * cannot. The board list's became a dialog and left the set; the sidebar's docking and width came
 * back, and its favourites joined — which makes seven.
 *
 * So this is the list and the accessor, `sync.ts` is what mirrors them to the app's home so they
 * follow the person, and `store.ts` — which owns the `dag:settings` object — is left exactly as it
 * was. Two files
 * rather than one because the settings object is validated (`normalise`) and these are single
 * scalars a component already knows how to read.
 *
 * **Under `?snapshot=1` nothing here is read and nothing is written.** A picture of a board must be
 * a fact about the board, not about whoever last opened it on this machine — the rule `store.ts`
 * states, now holding for the other keys too, which it did not before: a persistent browser
 * profile pointed at `snapshot.mjs` got its own sidebar state in the picture.
 */

import { scopedKey } from "@/vault/current";

import { markSaved } from "./saved";

/**
 * Where the reader's own choice of theme lives. **The person's, in every vault** (#191): it was the
 * vault's until then, so opening another vault changed how the app looked. A vault's old value is
 * carried over once by `migrate.ts`.
 */
export const THEME = "dag:theme";
/**
 * How big the words a person reads are: `"small"`, `"large"`, or absent for the default step (#325).
 * **The person's, in every vault**, {@link THEME}'s reason: how somebody reads their notes and the
 * app around them is theirs, and opening another vault should not change it. `src/ui/textSize.ts`
 * owns the three steps and the root attribute; a board's diagram is not affected — its sizes are the
 * theme's `type` and `metric`, and the canvas has its own zoom.
 */
export const TEXT_SIZE = "dag:text-size";
/**
 * Which model each AI feature uses: the `llm` and `assistant` sections of the settings object, as one
 * JSON string. **The person's, in every vault** (#191), beside the keys and sign-ins, which were
 * always this computer's: a second vault no longer starts the Assistant on another provider.
 * `store.ts` reads and writes it with the rest of the settings object, so nothing that reads a
 * setting changed; `migrate.ts` carries a vault's old choice over once.
 */
export const AI = "dag:ai";
/** Where the library remembers whether it was open. */
export const LIBRARY = "dag:library";
/**
 * Whether the sidebar is docked, and how wide somebody dragged it.
 *
 * **`dag:sidebar` is back, and the reason it went is still true.** It left this list
 * with the permanent 232px column it remembered, because a board list consulted for two seconds
 * should not cost canvas on every board, and a dialog nobody wants reopening itself is not a
 * preference. The sidebar is not that list: it is the app's navigation and the
 * settings, and it puts itself away with one key. Whether somebody keeps it is exactly a
 * preference — a fact about how this person works, which should follow them to another browser —
 * so it is back in the set that travels. `"0"` is put away; absent is open.
 */
export const SIDEBAR = "dag:sidebar";
export const SIDEBAR_WIDTH = "dag:sidebar-w";
/**
 * The sidebar's favourites: a JSON list of `kind:name`. **In `PREF_KEYS`, so they follow the
 * person** — which files somebody keeps at hand is theirs, not this browser's, unlike which
 * folders happen to be unfolded. A name is the identity, so `tree.follow` keeps the list in step
 * with renames and moves made here; one made elsewhere leaves a favourite naming nothing, which is
 * left undrawn rather than drawn broken.
 */
export const FAVOURITES = "dag:favourites";
/**
 * Which of the sidebar's five places are put away — a comma list of what is away, so a place added
 * later is shown by default (#674). **The person's, in every vault, and in `PREF_KEYS`**: the
 * places are the app's rather than a folder's, so putting Tasks away on the laptop puts it away on
 * the phone too. `src/ui/places.ts` owns the list and the reading; a snapshot reads none of it.
 */
export const PLACES_AWAY = "dag:sidebar-places";
/**
 * Whether the Tasks row in the sidebar is unfolded to its places (#724, decision T4.1). `"0"` is
 * closed; absent is open, so the week and its count are in view for a person who has never touched
 * it. **The person's, in every vault, and in `PREF_KEYS`**, `PLACES_AWAY`'s reason: the row's shape
 * is how this person works, and it is the same in every vault. A snapshot reads none of it.
 * `src/ui/taskPlaces.ts` owns what the rows are; the column reads this one.
 */
export const TASKS_OPEN = "dag:tasks-open";
/**
 * The projects pinned under Tasks (#724, decision T4.1): a JSON list of `{kind, id}`, stored by the
 * project note's permanent id so a rename or a move keeps the row. **The person's, in every vault,
 * and in `PREF_KEYS`**, `PLACES_AWAY`'s reason — which shortcuts somebody keeps is theirs. A kept
 * view (#731) joins the same list with its own kind.
 */
export const TASKS_PINS = "dag:tasks-pins";
/**
 * Which folders in the sidebar are open — **this browser's, and deliberately not in `PREF_KEYS`.**
 *
 * View state, like a scroll position: a laptop and a phone have no reason to agree on which
 * folders are unfolded, and syncing it would make every click on a chevron a write that travels.
 * Written with {@link writeLocal}, which is why a click here does not wake the sync either.
 */
export const SIDEBAR_FOLDERS = "dag:sidebar-open";
/**
 * Which kinds of file the Files tree hides — a JSON list of the hidden kinds (#360). The choice is
 * view state, **this browser's and this vault's, and deliberately not in `PREF_KEYS`**, for
 * {@link SIDEBAR_FOLDERS}'s reason: a laptop and a phone have no reason to agree on which rows
 * somebody wants to see, and it is written with {@link writeLocal}, which wakes no sync. It is a
 * list of what is hidden rather than what is shown, so a kind added later is shown by default.
 */
export const SIDEBAR_HIDDEN = "dag:sidebar-hidden";
/**
 * The list of files as this browser last fetched it, per vault — a cache, never a
 * preference, and never in `PREF_KEYS`: the sidebar draws it the moment the page loads and the
 * fetch replaces it, so a refresh does not show an empty tree for as long as the listing takes. It
 * carries the vault it was fetched for, and nothing is drawn from it for any other.
 */
export const FILE_LIST = "dag:file-list";
/**
 * The files Home remembers opening, per vault: the last five, newest first. A cache of this
 * browser's, never a preference and never in `PREF_KEYS` — the folder does not know what somebody
 * looked at, and opening a vault still writes no byte of it. `src/ui/recents.ts` owns the shape.
 */
export const RECENT_FILES = "dag:recent-files";
/**
 * Whether the Tasks page is a list or a board — this browser's for `SIDEBAR_FOLDERS`'s
 * reason: which way somebody looks at their tasks is view state, and not something to write to the
 * settings that travel every time they switch.
 */
export const TASKS_VIEW = "dag:tasks-view";
/**
 * How the Tasks page's list is ordered, grouped and drawn — the Order and Display menus (#311), one
 * JSON object read by `displayOf` in `src/ui/taskView.ts`. **The person's, in every vault**, for
 * `CALENDAR_HIDE`'s reason: how somebody likes their tasks laid out is theirs, not one folder's, and
 * it is never written to a vault file. Absent is the default: grouped by status, by due date.
 */
export const TASKS_DISPLAY = "dag:tasks-display";
/** Whether a task's properties are beside its text or folded into a line above it (#311): this browser's view. */
export const TASK_PANEL = "dag:task-panel";

/**
 * Whether a run's *About this quiz* panel is folded away, `"0"` when it is. The Tasks
 * page's layout's reason: view state, this browser's, not in `PREF_KEYS`.
 */
export const QUIZ_ABOUT = "dag:quiz-about";
/**
 * Which tab of the Settings modal was open last, so the next ctrl+, lands where the last
 * one left off. The Tasks page's layout's reason: view state, this browser's, not in `PREF_KEYS` —
 * a tab somebody glanced at is not a thing to write to the settings that travel.
 */
export const SETTINGS_TAB = "dag:settings-tab";
/**
 * Which of tasks, events and notes the calendar shows: a comma list of what is **off**,
 * so a kind added later is shown to everybody who has not said otherwise. **In `PREF_KEYS`, in the
 * half that follows the person**: a person's view of their own time is the same in every vault.
 */
export const CALENDAR_HIDE = "dag:calendar-hide";
/**
 * The day a calendar week starts on, `0` for Sunday to `6` for Saturday — Monday, `1`, when nobody
 * has said. **The person's, in every vault**: the one line in
 * the Settings card that does not switch with the vault, which the card says beside it.
 */
export const WEEK_START = "dag:week-start";
/**
 * The time zone a person reads and writes times in, an IANA name — absent, the browser's
 * own. **The person's, in every vault**, `WEEK_START`'s reason, and in `PREF_KEYS` for a second
 * one: the server reads it out of the app's bundle, so an agent that writes `09:00` with no
 * offset gets the zone its person meant (`server/frontmatter.ts`'s `placed`).
 */
export const TIME_ZONE = "dag:time-zone";
/**
 * The zone the browser this person used last was in, written by the page whenever it differs
 * (`watchZone`). Nobody chooses it — it is how "the default is theirs" reaches the server, which has
 * no browser to ask, when {@link TIME_ZONE} is absent. Two browsers in two zones take turns, and the
 * one used last is the better guess.
 */
export const TIME_ZONE_SEEN = "dag:time-zone-seen";
/**
 * Which range a bare `?calendar=1` opens — Day, Week or Month, as `{"view": …}` — this browser's,
 * for `TASKS_VIEW`'s reason: which way somebody looks at their time is view state. An older app
 * wrote *Rows* or *Days* with a count here; both open the week now (`viewOf`).
 */
export const CALENDAR_VIEW = "dag:calendar-view";
/**
 * How a week and a day are drawn (#743, decision C3.2), each remembered on its own: `hours` once
 * somebody chooses *Hours* in Display, absent for *List*. **This browser's, not in `PREF_KEYS`**, for
 * {@link CALENDAR_VIEW}'s reason: which way somebody looks at their time is view state. Written with
 * {@link writeLocal}.
 */
export const CALENDAR_WEEK_LAYOUT = "dag:calendar-week-layout";
export const CALENDAR_DAY_LAYOUT = "dag:calendar-day-layout";
/**
 * The other calendars the calendar is not showing (#741): a JSON list of their ids. **This
 * browser's, not in `PREF_KEYS`**: the calendars themselves are this computer's (#738), kept in the
 * app's home and never synced, so which of them are drawn cannot follow the person either. Written
 * with {@link writeLocal}. A list of what is off, so a calendar added later is shown.
 */
export const CALENDAR_OUTSIDE_OFF = "dag:calendar-outside-off";
/**
 * The reminders this browser has shown in this vault (#737), as `{id: moment}`: what keeps a reload in
 * the same minute, or a second tab, from showing one again. **Not a preference** and kept per vault,
 * since an id names one of its notes; written with {@link writeLocal}, so it never travels.
 */
export const REMINDERS_SHOWN = "dag:reminders-shown";

/**
 * Whether this browser has asked for permission to notify (#737): `"1"` once it has. **Not a
 * preference**, and this browser's alone: the page asks once, at the first event with a reminder, and
 * never again on a load, whatever the answer — a refusal is the browser's to remember and Settings
 * says it.
 */
export const NOTIFY_ASKED = "dag:notify-asked";
/**
 * The folder a vault puts new attachments in, relative to its root (`attachments` when unset). The
 * vault's: it travels in the vault's bundle, `<vault>/.anydag/settings.json`, which the server reads
 * when the vault opens and again whenever that bundle is written.
 */
export const ATTACHMENTS = "dag:attachments";
/**
 * The folder a vault's note templates are in, relative to its root. Unset, it is `Templates` **when
 * that folder exists** — nothing here ever creates it. The vault's, for `ATTACHMENTS`'s reason: the
 * server reads it out of the vault's bundle, because a template that carries a `status:` must be left
 * out of the task and calendar lists the server answers, and an agent reads the same file.
 */
export const TEMPLATES = "dag:templates";
/**
 * The folder a vault's new tasks are made in, relative to its root (#716). Unset, it is `Tasks`,
 * which the first task made creates — never opening the vault. The vault's, for `TEMPLATES`'s reason:
 * the server reads it out of the vault's bundle, because an agent's `task_create` files a task there
 * too. A task's folder means nothing: moving the file changes nothing about the task.
 */
export const TASKS_FOLDER = "dag:tasks-folder";
/**
 * Whether renaming or moving a document rewrites the `[[wikilinks]]` that name it, Obsidian's
 * *Automatically update internal links*: `"0"` for off, anything else — absent included — on. The
 * vault's, for `ATTACHMENTS`'s reason: the server reads it out of the vault's bundle on every rename
 * (`server/relink.ts`), and a CLI or an agent renaming with the app closed reads the same file.
 */
export const UPDATE_LINKS = "dag:update-links";
/**
 * How wide somebody dragged the side panel, Details or the Assistant (#669): one width for both
 * tenants, so switching between them never moves the page. The person's, in every vault: it says
 * how this person reads beside a page, not what the vault holds. `src/ui/sidePanelWidth.ts` owns the
 * bounds and the accessor. It replaced two keys, `dag:inspector-w` (the board's editor panel) and
 * `dag:assistant-w` (the Assistant's), when the two became one panel; a value left behind in a
 * browser or a home is read by nothing. The editor panel had a sibling before that,
 * `dag:inspector-mode`, retired with the Source tab (#145).
 */
export const SIDE_PANEL_WIDTH = "dag:side-panel-w";

/**
 * Every preference that is not the settings object.
 *
 * A closed set, and the reason it is one: `sync.ts` sends *this list* to the app's home, so a fifth
 * key added in a component and not here is a preference that silently stops following anybody.
 * `test/prefs.test.ts` holds it against the keys the app actually reads.
 */
export const PREF_KEYS = [
  THEME,
  TEXT_SIZE,
  AI,
  LIBRARY,
  SIDE_PANEL_WIDTH,
  SIDEBAR,
  SIDEBAR_WIDTH,
  PLACES_AWAY,
  TASKS_OPEN,
  TASKS_PINS,
  FAVOURITES,
  CALENDAR_HIDE,
  TASKS_DISPLAY,
  WEEK_START,
  TIME_ZONE,
  TIME_ZONE_SEEN,
  ATTACHMENTS,
  TEMPLATES,
  TASKS_FOLDER,
  UPDATE_LINKS,
] as const;

/**
 * **The half of `PREF_KEYS` that switches with the vault**: the favourites — which name files, and a
 * vault's files are its own — the attachments folder and the links switch, which the server reads
 * out of the vault's bundle. Everything else in `PREF_KEYS` is the person's, the same in every vault:
 * how the window is laid out, the theme and the AI choices (#191).
 */
export const VAULT_PREF_KEYS = [FAVOURITES, ATTACHMENTS, TEMPLATES, TASKS_FOLDER, UPDATE_LINKS] as const;
export const ACCOUNT_PREF_KEYS = PREF_KEYS.filter((k) => !(VAULT_PREF_KEYS as readonly string[]).includes(k));

/**
 * When this browser last changed a preference **of this vault's** — `STAMP`'s counterpart for
 * the vault's bundle, kept per vault like the preferences it dates.
 */
export const VAULT_STAMP = "dag:vault-prefs-at";

/**
 * Every key this browser keeps a copy of **per vault**: the vault's preferences, the settings
 * object (`store.ts`'s `dag:settings`), which folders are open and which kinds its tree hides — they
 * are the vault's folders and files — the cached file list, Home's recent files, and the clock that
 * dates them. They are stored as `key@slug`, so two tabs in two vaults never read each other's
 * favourites (`vault/current.ts`).
 */
const PER_VAULT = new Set<string>([
  ...VAULT_PREF_KEYS,
  "dag:settings",
  SIDEBAR_FOLDERS,
  SIDEBAR_HIDDEN,
  VAULT_STAMP,
  FILE_LIST,
  RECENT_FILES,
  REMINDERS_SHOWN,
]);

/** Where `key` is kept in `localStorage` for this tab: scoped to the vault when it is a vault's. */
export function storageKey(key: string): string {
  return PER_VAULT.has(key) ? scopedKey(key) : key;
}

function keysOf(half?: Half): readonly string[] {
  return half === "account" ? ACCOUNT_PREF_KEYS : half === "vault" ? VAULT_PREF_KEYS : PREF_KEYS;
}

/** Dispatched on `window` after any preference changes, so `sync.ts` can push it up. */
export const CHANGED = "dag:prefs";

/**
 * When this browser last changed a preference, in milliseconds.
 *
 * What makes the sync last-write-wins rather than server-always-wins. Without it, a person who
 * toggles the board list and reloads inside the push debounce gets the *older saved copy*
 * adopted over the change they just made — a switch that flips back on its own, which is the
 * worst kind of preference bug because it looks like the click never registered.
 */
export const STAMP = "dag:prefs-at";

/**
 * Whether this browser syncs preferences to the app's home at all.
 *
 * `"off"` is the Playwright suite, seeded through `storageState` — see `e2e/global-setup.ts`. Eight
 * workers share one set of preferences through the server, so worker A
 * opening the library changed what worker B's next page load started with: twenty checks failed on
 * a chord that toggled the library *closed*, an export at somebody else's scale, and a board list
 * that was open when the check had just hidden it (that last one's key is
 * gone; the other two are live). The suite needs the isolation a browser context
 * used to give it for nothing, and saying so in one key is honester than making two hundred URLs
 * carry a flag. `settings.spec.ts` turns it back on for the one check that is about the sync.
 */
export const SYNC = "dag:sync";

/**
 * The anonymous-logs answer given in a build whose `cloud` switch is off (#326).
 *
 * **Not a preference, and deliberately not in `PREF_KEYS`.** It is the install's answer waiting for
 * the first build that can send it (`src/telemetry/client.ts`), held here because a build with the
 * switch off makes no telemetry request at all — so the app's home is not reachable — and Settings →
 * Privacy still has to record the person's choice. The first build whose switch is on PUTs it to
 * `/api/telemetry` and clears it, which is what makes the choice carry over.
 */
export const TELEMETRY_PENDING = "dag:telemetry-pending";

function snapshot(): boolean {
  try {
    return new URLSearchParams(location.search).get("snapshot") === "1";
  } catch {
    return false;
  }
}

/**
 * A preference, or the fallback — for a snapshot, for blocked site data, and for an absent key.
 *
 * `key` is a `string` rather than one of `PREF_KEYS` because `STAMP` and `SYNC` are read through
 * here too and are deliberately *not* in that array: it is what travels with the person, and neither
 * of those is a preference anybody chose. Keeping them out of it is what stops the sync from
 * syncing its own bookkeeping.
 */
export function readPref(key: string, fallback: string | null = null): string | null {
  if (snapshot()) return fallback;
  try {
    return localStorage.getItem(storageKey(key)) ?? fallback;
  } catch {
    /* A browser with site data blocked throws on the accessor itself. */
    return fallback;
  }
}

/** The same, for the one that is a boolean. Anything that is not `"0"` counts as on. */
export function readFlag(key: string, fallback: boolean): boolean {
  const raw = readPref(key);
  return raw === null ? fallback : raw !== "0";
}

/**
 * Write one, and tell the window — which is how it reaches the sync.
 *
 * `savedAs` names the row a tick belongs to when several rows share one storage key — the calendar's
 * kinds are one comma list but three switches; without it, toggling one would tick all three.
 */
export function writePref(key: string, value: string | null, savedAs: string = key): void {
  if (snapshot()) return;
  try {
    if (value === null) localStorage.removeItem(storageKey(key));
    else localStorage.setItem(storageKey(key), value);
  } catch {
    /* Remembering is the nicety; honouring it for this session is the point. */
  }
  announce(PER_VAULT.has(key) ? "vault" : "account");
  markSaved(savedAs);
}

export function writeFlag(key: string, value: boolean, savedAs?: string): void {
  writePref(key, value ? "1" : "0", savedAs);
}

/** The values of `keys` that exist now — what a reset will change, and what its Undo puts back. */
function snapshotPrefs(keys: readonly string[]): Record<string, string | null> {
  const snapshot: Record<string, string | null> = {};
  for (const key of keys) {
    const value = readPref(key);
    if (value !== null) snapshot[key] = value;
  }
  return snapshot;
}

/** Put a snapshot back through {@link writePref}, so each one announces and reaches the sync. */
function restorePrefs(snapshot: Record<string, string | null>): void {
  for (const [key, value] of Object.entries(snapshot)) writePref(key, value);
}

/**
 * Remove every key that is set, which is the default for these preferences — the calendar's zone,
 * its week start and its hidden kinds are all absent until somebody chooses — and hand back the
 * Undo.
 *
 * The snapshot is taken before the reset and holds only the keys that exist, so Undo puts back every
 * value the reset changed and touches nothing chosen afterwards. Undo writes it through the same
 * accessor the controls use, so a value that was there comes back exactly as it was.
 */
export function resetPrefs(keys: readonly string[]): () => void {
  const before = snapshotPrefs(keys);
  for (const key of keys) if (readPref(key) !== null) writePref(key, null);
  return () => restorePrefs(before);
}

/**
 * Write a key this browser keeps to itself: no announcement, so nothing is pushed to the app's
 * home
 * and the sync's clock does not move. For view state such as {@link SIDEBAR_FOLDERS}, which is not
 * in `PREF_KEYS` and would otherwise make every click on a folder a round trip for nothing.
 */
export function writeLocal(key: string, value: string | null): void {
  if (snapshot()) return;
  try {
    if (value === null) localStorage.removeItem(storageKey(key));
    else localStorage.setItem(storageKey(key), value);
  } catch {
    /* Blocked site data: the folder is open for this session, which is the point. */
  }
}

/** Which of the two bundles a change belongs to: the person's, or this vault's. */
export type Half = "account" | "vault";

function announce(half: Half = "account"): void {
  touch(half);
  try {
    dispatchEvent(new CustomEvent(CHANGED, { detail: half }));
  } catch {
    /* No `window`. Nothing is listening either. */
  }
}

/** Record that this browser has just changed something in one half. */
export function touch(half: Half = "account"): void {
  if (snapshot()) return;
  try {
    localStorage.setItem(storageKey(half === "vault" ? VAULT_STAMP : STAMP), String(Date.now()));
  } catch {
    /* Site data blocked, so there is nothing to be newer *than* either. */
  }
}

/** When this browser last changed a preference in one half. `0` for one that never has. */
export function stamp(half: Half = "account"): number {
  const n = Number(readPref(half === "vault" ? VAULT_STAMP : STAMP, "0"));
  return Number.isFinite(n) ? n : 0;
}

/** Whether preferences follow the person between browsers. Off for a snapshot and for the e2e suite. */
export function syncs(): boolean {
  if (snapshot()) return false;
  try {
    return localStorage.getItem(SYNC) !== "off";
  } catch {
    return false;
  }
}

/**
 * Every preference this browser holds, as one object — what goes up to the app's home. With a `half`,
 * only that half's: the person's bundle and each vault's are written separately.
 */
export function readAll(half?: Half): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of keysOf(half)) {
    const value = readPref(key);
    if (value !== null) out[key] = value;
  }
  return out;
}

/**
 * Take the app's saved copy, replacing what this browser holds.
 *
 * **Called before the app mounts**, never after. Every one of these is read once into React state
 * by the component that owns it, so adopting them afterwards would mean a subscription per key and
 * as many components learning where the saved copy lives. Doing it in the gate — before `<App/>` —
 * costs one round trip and keeps every one of those files as it was.
 *
 * A key the saved copy does not carry is *removed*, not left: a browser that has never
 * chosen a theme should show the default, not whatever the last person on this machine picked.
 */
export function adoptAll(values: Record<string, unknown>, half?: Half): void {
  if (snapshot()) return;
  for (const key of keysOf(half)) {
    const value = values[key];
    try {
      if (typeof value === "string") localStorage.setItem(storageKey(key), value);
      else localStorage.removeItem(storageKey(key));
    } catch {
      /* Site data blocked. The session still honours whatever the defaults are. */
    }
  }
}
