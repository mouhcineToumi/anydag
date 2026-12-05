/**
 * The Settings modal's tabs: which there are, in which order, under which heading, and
 * which one was open last. No React and no icons, so the order the arrow keys walk and the tab a
 * stored value falls back to are unit tests rather than a browser.
 *
 * **Three groups, and the line between them is where a setting is kept** (#678, decisions 2.3 and
 * 4.3). *You* is the person's, the same in every vault: the theme, which model each AI feature uses
 * (#191), the calendar's zone and week start, the quiz practice threshold, which is kept with the
 * practice records in the app's home, and the keyboard shortcuts, whose one home this is. *This
 * computer* is this machine's alone: the API keys the desktop app keeps in the system keyring, the
 * addresses of the person's other calendars, kept in the app's home (#738), whether this install
 * sends logs, and what is installed here. *This vault* is stored with the vault and switches when it
 * does: its name and facts, the vault's half of the settings object (problems, pasted images,
 * export) and its sync link. A document's own properties are not here at all (#670): a board's
 * layout is a fact about one file, so it is in that file's Details, with the rest of its properties.
 *
 * Every setting the app has is in exactly one of these, each where it is stored today. Moving one to
 * another scope is a storage change and its own issue.
 */

import { SETTINGS_TAB, readPref, writeLocal } from "./prefs";

export type SettingsTab =
  | "appearance"
  | "ai"
  | "calendar"
  | "quizzes"
  | "providers"
  | "calendars"
  | "vault-general"
  | "vault-files"
  | "tags"
  | "export"
  | "sync"
  | "agent-access"
  | "privacy"
  | "shortcuts"
  | "about";

/** What a setting belongs to, and the one thing each pane's badge says. */
export type SettingsGroup = "you" | "computer" | "vault";

export interface TabGroup {
  group: SettingsGroup;
  tabs: readonly SettingsTab[];
}

/** The tabs in the order they are drawn, which is also the order the arrow keys walk. */
export const GROUPS: readonly TabGroup[] = [
  { group: "you", tabs: ["appearance", "ai", "calendar", "quizzes", "shortcuts"] },
  { group: "computer", tabs: ["providers", "calendars", "privacy", "about"] },
  { group: "vault", tabs: ["vault-general", "vault-files", "tags", "export", "sync", "agent-access"] },
];

export const TABS: readonly SettingsTab[] = GROUPS.flatMap((g) => g.tabs);

/** What each pane's badge says, and the word a group's heading uses. */
export const SCOPE_LABEL: Readonly<Record<SettingsGroup, string>> = {
  you: "You",
  computer: "This computer",
  vault: "This vault",
};

/** What each tab belongs to: the group it is listed under, which its pane's badge repeats. */
export function scopeOf(tab: SettingsTab): SettingsGroup {
  return GROUPS.find((g) => g.tabs.includes(tab))!.group;
}

/**
 * The tabs that exist only when the build's `cloud` switch is on (`server/features.ts`): Sync.
 * Privacy is drawn in every build (#326) — with the switch off it is the logs toggle and the one
 * sentence saying logs are not sent from this version yet — so a person can always see the setting
 * and say no in advance. Sync and Send feedback stay hidden (#103).
 */
export const CLOUD_TABS: readonly SettingsTab[] = ["sync"];

/** The groups, with the tabs `drop` names left out, and a group with none left gone with them. */
function without(groups: readonly TabGroup[], drop: readonly SettingsTab[]): readonly TabGroup[] {
  return groups.map((g) => ({ group: g.group, tabs: g.tabs.filter((t) => !drop.includes(t)) })).filter((g) => g.tabs.length > 0);
}

/** The groups, with the switch's out when it is off. */
export function withoutCloudTabs(groups: readonly TabGroup[], cloud: boolean): readonly TabGroup[] {
  return cloud ? groups : without(groups, CLOUD_TABS);
}

/**
 * The tabs that only set up AI features, drawn while at least one of them is on (#296). The AI tab
 * itself is not one: it holds the switches, so it stays to turn them back on.
 */
const AI_TABS: readonly SettingsTab[] = ["providers"];

/** The groups a page draws: each switch's tabs out when it is off. `ai` defaults to on. */
export function drawnGroups({ cloud, ai = true }: { cloud: boolean; ai?: boolean }): readonly TabGroup[] {
  const shown = withoutCloudTabs(GROUPS, cloud);
  return ai ? shown : without(shown, AI_TABS);
}

export const TAB_LABEL: Readonly<Record<SettingsTab, string>> = {
  appearance: "Appearance",
  ai: "AI",
  calendar: "Calendar",
  quizzes: "Quizzes",
  providers: "Providers",
  calendars: "Other calendars",
  "vault-general": "General",
  "vault-files": "Files",
  tags: "Tags",
  export: "Export",
  sync: "Sync",
  "agent-access": "Agent access",
  privacy: "Privacy",
  shortcuts: "Keyboard shortcuts",
  about: "About",
};

/**
 * The ids a version before the scopes used, and the tab each one means now. A `dag:settings-tab`
 * left in a browser — or in a home the preference sync carried — opens the nearest new tab rather
 * than an empty pane. Preferences was split, so both of its old halves land on General.
 */
const LEGACY_TABS: Readonly<Record<string, SettingsTab>> = {
  preferences: "vault-general",
  vault: "vault-general",
  agents: "ai",
  /* The AI tab was the vault's until its choices became the person's (#191). */
  "vault-ai": "ai",
};

export function isTab(value: unknown): value is SettingsTab {
  return typeof value === "string" && (TABS as readonly string[]).includes(value);
}

/**
 * The tab to open on when nobody asked for one: the last one this browser had open, or the first.
 * A stored value that is not a tab — one a later version renamed, or anything typed into the
 * console — is the first tab rather than an empty pane, except for the ids the scopes renamed, which
 * open the tab that took their place. A board's `board-layout`, which left for the board's Details
 * (#670), is one of those unknown ids now.
 */
export function lastTab(): SettingsTab {
  const stored = readPref(SETTINGS_TAB);
  if (isTab(stored)) return stored;
  /* Own keys only: a stored `toString` is not a tab from an older version, it is the object
     prototype showing through. */
  if (stored && Object.prototype.hasOwnProperty.call(LEGACY_TABS, stored)) return LEGACY_TABS[stored]!;
  return TABS[0]!;
}

/** Remember the tab for the next opening. This browser's alone: see `SETTINGS_TAB`. */
export function rememberTab(tab: SettingsTab): void {
  writeLocal(SETTINGS_TAB, tab);
}

/**
 * Where a key moves the selection in the tab list — the WAI vertical tablist: up and down step and
 * wrap, Home and End go to either end, and anything else is not the list's. The list is the one this
 * modal drew: with the `cloud` switch off its gated tabs are out of it, and so out of the walk.
 */
export function stepTab(from: SettingsTab, key: string, tabs: readonly SettingsTab[] = TABS): SettingsTab | null {
  const i = tabs.indexOf(from);
  switch (key) {
    case "ArrowDown":
      return tabs[(i + 1) % tabs.length]!;
    case "ArrowUp":
      return tabs[(i - 1 + tabs.length) % tabs.length]!;
    case "Home":
      return tabs[0]!;
    case "End":
      return tabs[tabs.length - 1]!;
    default:
      return null;
  }
}
