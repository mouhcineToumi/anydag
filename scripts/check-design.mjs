#!/usr/bin/env node
/**
 * `DESIGN.md`'s names, checked against the code (#218).
 *
 * `DESIGN.md` says which token to reach for and which component to use, and it is only worth
 * reading while every name in it is real. A renamed token or a deleted class would leave it
 * confidently wrong, and nothing would fail. `check-skill.mjs` handles `SKILL.md` the same way: it
 * does not try to judge the prose, only the closed sets the prose names, and a list of names is
 * the part that goes stale.
 *
 * What is checked, wherever it appears in the file:
 *
 * - **Every `--dag-*` variable** is one every theme provides. The names come from the same walk
 *   over `theme.json` that `check-theme.mjs` does, which mirrors `src/theme/applyTheme.ts`.
 * - **Every theme path in backticks** (`color.shadow`, `ui.layer.toast`, `metric.radius.chip`)
 *   resolves in every theme.
 * - **Every class and data attribute in backticks** (`dag-toast`, `.dag-button--primary`,
 *   `data-dag-toast-dismiss`) appears somewhere under `src/`.
 * - **Every repository path in backticks** (`src/ui/Toast.tsx`) exists.
 *
 * A trailing `*` or `…`, or a `<placeholder>`, makes a name a prefix (`--dag-ui-text-*`,
 * `var(--dag-color-…)`, `dag-button--<variant>`): at least one real name has to start with it.
 *
 * `PROPOSED` lists the names `DESIGN.md` mentions because they do not exist yet: its open decisions.
 * Those names must stay missing. When one is added to the themes, this check fails until
 * `DESIGN.md` stops calling it an open question.
 */
import fs from "node:fs";
import path from "node:path";
import { root } from "./lib/change.mjs";

const at = (...p) => path.join(root, ...p);

/** Names `DESIGN.md` records as not existing, each an open decision for the owner. None is open. */
const PROPOSED = new Set();

const designPath = at("DESIGN.md");
if (!fs.existsSync(designPath)) {
  console.error("DESIGN.md is missing: it is the chrome's design system, and src/styles/chrome.css cites it");
  process.exit(1);
}
const design = fs.readFileSync(designPath, "utf8");

const themeNames = fs
  .readdirSync(at("themes"), { withFileTypes: true })
  .filter((e) => e.isDirectory())
  .map((e) => e.name)
  .sort();
const themes = themeNames.map((name) => ({ name, json: JSON.parse(fs.readFileSync(at("themes", name, "theme.json"), "utf8")) }));

/* ---- What exists ---- */

/** Every `--dag-*` a theme provides: the walk `check-theme.mjs` does, which mirrors `applyTheme.ts`. */
function provides(theme) {
  const out = new Set();
  const walk = (prefix, value) => {
    if (value === null || value === undefined) return;
    if (typeof value === "string" || typeof value === "number") out.add(prefix);
    else if (Array.isArray(value)) value.forEach((v, i) => walk(`${prefix}-${i}`, v));
    else for (const [k, v] of Object.entries(value)) walk(`${prefix}-${k}`, v);
  };
  walk("--dag-color", theme.color);
  walk("--dag-type", theme.type);
  walk("--dag-metric", theme.metric);
  walk("--dag-ui", theme.ui);
  out.add("--dag-font-sans");
  out.add("--dag-font-mono");
  for (const hue of Object.keys(theme.color.hues)) out.add(`--dag-tint-${hue}`);
  return out;
}
const vars = themes.map((t) => ({ name: t.name, has: provides(t.json) }));

/** Every leaf path of a theme, dotted: `color.shadow`, `ui.layer.toast`. Objects count too. */
function paths(theme) {
  const out = new Set();
  const walk = (prefix, value) => {
    out.add(prefix);
    if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) walk(`${prefix}.${k}`, v);
  };
  for (const [k, v] of Object.entries(theme)) walk(k, v);
  return out;
}
const tokens = themes.map((t) => ({ name: t.name, has: paths(t.json) }));

/** Every source file under `src/`, as one string, for the classes and attributes in it. */
function sourceText(dir) {
  let text = "";
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) text += sourceText(p);
    else if (/\.(css|tsx?)$/.test(e.name)) text += `\n${fs.readFileSync(p, "utf8")}`;
  }
  return text;
}
/* Whole names only: `dag-toast__act` is not there just because `dag-toast__acts` is. */
const classes = new Set(sourceText(at("src")).match(/(?:data-)?dag-[a-z0-9_-]*[a-z0-9]/g));

/* ---- What DESIGN.md names ---- */

const problems = [];
const note = (what, name) => problems.push(`${what}: ${name}`);

/** `--dag-ui-text-*`, `--dag-color-…` and `dag-button--<variant>` are prefixes; anything else is a whole name. */
const prefixOf = (name) => {
  const cut = name.search(/[*<…]/);
  return cut === -1 ? null : name.slice(0, cut);
};

const matches = (name, set) => {
  const prefix = prefixOf(name);
  if (prefix === null) return set.has(name);
  for (const n of set) if (n.startsWith(prefix)) return true;
  return false;
};

const spans = [...design.matchAll(/`([^`\n]+)`/g)].map((m) => m[1].trim());

/* Variables: anywhere in the file, in backticks or not. */
const named = new Set([...design.matchAll(/--dag-[A-Za-z0-9-]+(?:\*|…|<[a-z-]+>(?:-<[a-z-]+>)*)?/g)].map((m) => m[0]));
for (const name of named) {
  if (PROPOSED.has(name)) {
    for (const t of vars) if (t.has.has(name)) note(`DESIGN.md calls this an open decision, but ${t.name} has it now`, name);
    continue;
  }
  for (const t of vars) if (!matches(name, t.has)) note(`no such variable in ${t.name}`, name);
}

for (const span of spans) {
  /* Theme paths: `color.shadow`, `ui.layer.toast`, `ui.text.*`. */
  const token = /^(color|type|metric|ui|fonts|icons)\.[A-Za-z0-9.]+(?:\.\*|\.<[a-z-]+>)?$/.exec(span);
  if (token) {
    if (PROPOSED.has(span)) {
      for (const t of tokens) if (t.has.has(span)) note(`DESIGN.md calls this an open decision, but ${t.name} has it now`, span);
      continue;
    }
    const name = span.replace(/\.(\*|<[a-z-]+>)$/, ".*");
    for (const t of tokens) {
      const ok = name.endsWith(".*") ? [...t.has].some((p) => p.startsWith(name.slice(0, -1))) : t.has.has(name);
      if (!ok) note(`no such token in ${t.name}`, span);
    }
    continue;
  }

  /* Classes and data attributes: `dag-toast`, `.dag-button--primary`, `data-dag-toast-dismiss`. */
  const cls = /^\.?((?:data-)?dag-[a-z0-9_-]+(?:<[a-z-]+>|\*)?(?:[a-z0-9_-]*)?)(?:=.*)?$/.exec(span);
  if (cls) {
    if (!matches(cls[1], classes)) note("no such class or attribute under src/", span);
    continue;
  }

  /* Repository paths. */
  const file = /^((?:src|scripts|themes|docs|e2e|test|icons|desktop|server)\/[A-Za-z0-9_./-]+?)(?::\d+)?$/.exec(span);
  if (file && !file[1].includes("*") && !fs.existsSync(at(file[1]))) note("no such file", file[1]);
}

/* ---- A list row's states are not told by hue (#664) ---- */

/*
 * `ListRow` (`src/ui/ListRow.tsx`) draws seven states, and DESIGN.md's *A list row* says each has its
 * own means so that every one reads in greyscale. Two parts of that are closed enough to hold: every
 * state is drawn in the chrome by rules that set something besides a `color` (a fill, a weight, an
 * outline, a ring, an opacity), and no rule for a list row strikes a name through, which is how done
 * was told before and is a mark a second state (needs you) could not share.
 */
const LIST_ROW_STATES = [
  { name: "under the pointer", selector: /\.dag-listrow:hover/ },
  { name: "current", selector: /\.dag-listrow\[data-current\]/ },
  { name: "selected", selector: /\.dag-listrow\[data-selected\]/ },
  { name: "focus", selector: /\.dag-listrow:has\(\.dag-listrow__main:focus-visible\)/ },
  { name: "needs you", selector: /\.dag-listrow\[data-needs\]/ },
  { name: "done", selector: /\.dag-listrow\[data-done\]/ },
  { name: "refused", selector: /\.dag-listrow\[data-refused\]/ },
];
/** The rows that are list rows: `ListRow` itself and the lists that draw one. */
const LIST_ROWS = /\.dag-(?:listrow|tasks__row|trash__row|quizzes__row)\b/;

/** Every rule in the chrome's stylesheets, as a selector and its declarations, `@media` blocks opened. */
function chromeRules() {
  const dir = at("src", "styles", "chrome");
  const out = [];
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".css"))) {
    const css = fs.readFileSync(path.join(dir, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    let depth = 0;
    let start = 0;
    let selector = "";
    for (let i = 0; i < css.length; i++) {
      if (css[i] === "{") {
        selector = css.slice(start, i).trim().replace(/\s+/g, " ");
        depth++;
        start = i + 1;
      } else if (css[i] === "}") {
        if (!selector.startsWith("@")) out.push({ file, selector, decls: css.slice(start, i) });
        selector = "";
        depth = Math.max(0, depth - 1);
        start = i + 1;
      }
    }
  }
  return out;
}
const rowProblems = [];
const rowNote = (what, name) => rowProblems.push(`${what}: ${name}`);
const rules = chromeRules();
for (const state of LIST_ROW_STATES) {
  const props = new Set(
    rules.filter((r) => state.selector.test(r.selector)).flatMap((r) => [...r.decls.matchAll(/([a-z-]+)\s*:/g)].map((m) => m[1])),
  );
  if (!props.size) rowNote("a list row's state is drawn by no rule in src/styles/chrome/", state.name);
  else if ([...props].every((p) => p === "color"))
    rowNote("a list row's state is told by a colour alone, which greyscale loses", state.name);
}
for (const r of rules)
  if (LIST_ROWS.test(r.selector) && /line-through/.test(r.decls))
    rowNote(`a list row's name is struck through (${r.file}); done is a filled mark and a quiet name`, r.selector);

/* ---- Colour roles: the accent means act, current is grey and weight (#683) ---- */

/*
 * DESIGN.md's *Colour roles* and *The map from each surface to its role*: the accent has one job —
 * the primary action, the focus ring, a selection, a drop target and a link — and where you are is
 * grey and weight. The four surfaces the map names are closed here: a current row, the current tab
 * and the switch's choice do not read the accent (a focus ring may), a row under the pointer is
 * `paper200` on a strip and `paper100` on the page, and a selected list row draws its outline and
 * tick in the accent.
 */
const colourProblems = [];
const hasDeclaration = (match, declaration) => rules.some((r) => match(r.selector) && r.decls.includes(declaration));
/** A rule that spends the accent on something other than its focus ring. `accentSoft` is not the accent. */
const accentOutsideFocus = (r) => !/:focus/.test(r.selector) && /--dag-color-accent(?![\w-])/.test(r.decls);
for (const current of [
  {
    name: "the current sidebar row",
    match: (s) => /(^|[,\s])\.dag-sidebar__row--on(?![\w-])/.test(s),
    surface: "background: var(--dag-color-card)",
  },
  {
    name: "the current place in the sidebar",
    match: (s) => s.includes('.dag-sidebar__act[aria-current="page"]'),
    surface: "background: var(--dag-color-card)",
  },
  {
    name: "the current tab",
    match: (s) => s.includes(".dag-doctabs__wrap--on .dag-doctabs__tab"),
    surface: "background: var(--dag-color-paper)",
  },
]) {
  const own = rules.filter((r) => current.match(r.selector));
  if (!own.some((r) => r.decls.includes(current.surface)))
    colourProblems.push(
      `${current.name} is not drawn on ${current.surface.slice("background: ".length)}; where you are is grey and weight`,
    );
  if (!own.some((r) => r.decls.includes("font-weight: var(--dag-ui-weight-strong)")))
    colourProblems.push(`${current.name} is not heavy`);
  if (own.some(accentOutsideFocus)) colourProblems.push(`${current.name} reads the accent; the accent means act`);
}
if (!hasDeclaration((s) => /\.dag-switch:checked/.test(s), "background: var(--dag-color-paper200)"))
  colourProblems.push("the switch's choice is not drawn on --dag-color-paper200");
for (const r of rules)
  if (/\.dag-switch:checked/.test(r.selector) && accentOutsideFocus(r))
    colourProblems.push("the switch's choice reads the accent; it is where you are, not an act");
for (const hover of [
  {
    name: "a row under the pointer in the sidebar",
    match: (s) => s.includes(".dag-sidebar__row:hover"),
    fill: "--dag-color-paper200",
  },
  { name: "a tab under the pointer", match: (s) => s.includes(".dag-doctabs__tab:hover"), fill: "--dag-color-paper200" },
  { name: "a list row under the pointer", match: (s) => s.includes(".dag-listrow:hover"), fill: "--dag-color-paper100" },
])
  if (!hasDeclaration(hover.match, `background: var(${hover.fill})`))
    colourProblems.push(`${hover.name} is not drawn on ${hover.fill}`);
if (!hasDeclaration((s) => s.includes(".dag-listrow[data-current]"), "background: var(--dag-color-paper200)"))
  colourProblems.push("a current list row is not drawn on --dag-color-paper200");
if (!hasDeclaration((s) => s.includes(".dag-listrow[data-selected]"), "1px var(--dag-color-accent)"))
  colourProblems.push("a selected list row's outline is not the accent, so selection and current share a means");
if (!hasDeclaration((s) => s.includes(".dag-listrow__tick"), "color: var(--dag-color-accent)"))
  colourProblems.push("a selected list row's tick is not the accent");

/* ---- A task's row: three slots that keep their place, and heavy means needs you (#723) ---- */

/*
 * DESIGN.md's *A task's row*: project, priority and date each sit in a slot of a fixed width, so the
 * dates line up down a list and an empty slot keeps its room; and in a task's row only what needs the
 * person — *Overdue*, *Waiting for you* — is heavy. Both are closed enough to hold: each slot's own
 * rule sets a fixed `width` (a length, not `auto`), and no rule for a part of a task's row sets the strong weight unless its
 * selector is a needs-you one (`data-needs`, `data-overdue`).
 */
const TASK_SLOTS = ["project", "priority", "date"];
for (const slot of TASK_SLOTS) {
  const own = rules.filter((r) => r.selector === `.dag-tasks__slot--${slot}`);
  if (!own.some((r) => /(^|[;\s])width\s*:\s*\d/.test(r.decls)))
    rowNote("a task row's slot has no width of its own, so the slots do not keep their place", slot);
}
const TASK_ROW_PARTS = /\.dag-tasks__(?:row|title|num|sub|slot|pri|waiting|items|page)\b|\.dag-task-due\b/;
for (const r of rules)
  if (
    TASK_ROW_PARTS.test(r.selector) &&
    /font-weight\s*:\s*var\(--dag-ui-weight-strong\)/.test(r.decls) &&
    !/\[data-(?:needs|overdue)\]/.test(r.selector)
  )
    rowNote(`a part of a task's row is heavy and does not need the person (${r.file})`, r.selector);

/* ---- One reading column (#675, decision 4.0) ---- */

/*
 * Text pages share one column, 650px wide, the same at every width: DESIGN.md's *Home* and *States*.
 * The width is written once, as `--chrome-column` in `01-base.css`, so a page cannot drift to its own
 * 640 or 680 and still look like it follows the rule. Two parts are closed enough to hold: no rule in
 * the chrome types `650px` but that one, and the pages the rule names read the column.
 */
const COLUMN_READERS = [
  ".dag-home__column",
  ".dag-state",
  /* The pages of #680: the Quizzes list, a quiz's form and its sheet, a practice run, */
  ".dag-quizzes__column",
  ".dag-quiz > *",
  ".dag-quiz-sheet",
  ".dag-run--page > *",
  /* an attachment and the Assistant's turns. */
  ".dag-file__head, .dag-file__body",
  ".dag-assistant .dag-chat-turns",
];
const columnProblems = [];
for (const r of rules) {
  if (!/\b650px\b/.test(r.decls)) continue;
  if (r.selector === ":root" && /--chrome-column\s*:\s*650px/.test(r.decls)) continue;
  columnProblems.push(`${r.selector} (${r.file}) types the reading column's width; read var(--chrome-column)`);
}
if (!rules.some((r) => r.selector === ":root" && /--chrome-column\s*:/.test(r.decls)))
  columnProblems.push("--chrome-column is not declared in src/styles/chrome/");
for (const reader of COLUMN_READERS)
  if (!rules.some((r) => r.selector === reader && /max-width\s*:\s*var\(--chrome-column\)/.test(r.decls)))
    columnProblems.push(`${reader} does not read the reading column (max-width: var(--chrome-column))`);

/* ---- Every place on the page header, and Display the one name for view options (#668) ---- */

/*
 * DESIGN.md's *Every place on the page header*: no page draws a bar of its own under the header, and
 * view options are called Display everywhere. Three parts of that are closed enough to hold: each
 * page listed with `given` is handed a `PageHeader` and calls it; none of them draws the bar it had
 * (a quiz's form, whose header the app draws, is held by that alone); and no control in `src/` is
 * worded with the names the view options had before. A practice run is also asked of the app: every
 * `<Runner>` in `App.tsx` is handed the header, since a read-only page, with none, keeps the run's own
 * head.
 */
const HEADER_PAGES = [
  { page: "Tasks", file: "src/ui/Tasks.tsx", given: true, bar: "dag-tasks__bar" },
  { page: "This week", file: "src/ui/ThisWeek.tsx", given: true, bar: null },
  { page: "the Calendar", file: "src/ui/Calendar.tsx", given: true, bar: "dag-calendar__bar" },
  { page: "the Graph", file: "src/ui/graph/GraphPage.tsx", given: true, bar: "dag-graph__hint" },
  { page: "Quizzes", file: "src/ui/quiz/Gallery.tsx", given: true, bar: "dag-quizzes__bar" },
  { page: "a quiz", file: "src/ui/quiz/Editor.tsx", given: false, bar: "dag-quiz__bar" },
  { page: "a practice run", file: "src/ui/quiz/Runner.tsx", given: true, bar: null },
  { page: "the Trash", file: "src/ui/Trash.tsx", given: true, bar: "dag-trash__bar" },
];
/** The words a view option was called before Display, as a control's whole label. */
const OLD_NAMES = /(?:>\s*|aria-label="|label: ")(Show|Colour|Colour by|Colour and filter)\s*(?:<|")/;
const headerProblems = [];
for (const { page, file, given, bar } of HEADER_PAGES) {
  const text = fs.readFileSync(at(file), "utf8");
  if (given && (!/header\??: PageHeader/.test(text) || !/header\(\{/.test(text)))
    headerProblems.push(`${page} (${file}) does not hand its controls to the page header through a PageHeader`);
  if (bar && text.includes(`className="${bar}"`))
    headerProblems.push(`${page} (${file}) draws a bar of its own under the header: ${bar}`);
}
/* The two pages that own their header and had a strip under it (#680): each draws the one header. */
for (const { page, file, bar } of [
  { page: "a table", file: "src/ui/table/TablePage.tsx", bar: "dag-tablepage__bar" },
  { page: "the Assistant", file: "src/assistant/Page.tsx", bar: "dag-assistant__head" },
]) {
  const text = fs.readFileSync(at(file), "utf8");
  if (!/<Toolbar\b/.test(text)) headerProblems.push(`${page} (${file}) does not draw the page header`);
  if (text.includes(`className="${bar}"`))
    headerProblems.push(`${page} (${file}) draws a bar of its own under the header: ${bar}`);
}
for (const [element] of fs.readFileSync(at("src", "App.tsx"), "utf8").matchAll(/<Runner\b[^]*?\/>/g))
  if (!/\bheader=\{/.test(element))
    headerProblems.push("src/App.tsx draws a <Runner> without the page header, so the run draws a head of its own");
/** Every file under `dir` whose name passes `wanted`, handed to `visit` with its path. */
function eachSource(dir, wanted, visit) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) eachSource(p, wanted, visit);
    else if (wanted(e.name)) visit(p);
  }
}
eachSource(
  at("src"),
  (name) => name.endsWith(".tsx"),
  (p) => {
    const lines = fs.readFileSync(p, "utf8").split("\n");
    lines.forEach((line, i) => {
      const m = OLD_NAMES.exec(line);
      if (m)
        headerProblems.push(
          `${path.relative(root, p)}:${i + 1} names a view option "${m[1]}"; view options are Display on every page`,
        );
    });
  },
);

/* ---- The Calendar's frame (#741) ---- */

/*
 * DESIGN.md's *The Calendar's frame*: three ranges and nothing else, the range in the header's title
 * place, the plan's side and its sheet, and no small month. Read off the sources that write them.
 */
const calendarProblems = [];
{
  const model = fs.readFileSync(at("src", "calendar", "model.ts"), "utf8");
  const views = /export const VIEWS = \[([^\]]*)\] as const/.exec(model);
  const ranges = views
    ? views[1]
        .split(",")
        .map((v) => v.trim().replace(/"/g, ""))
        .filter(Boolean)
    : [];
  if (ranges.join(",") !== "day,week,month")
    calendarProblems.push(`the calendar's ranges are ${ranges.join(", ") || "not found"}; they are day, week and month`);
  const page = fs.readFileSync(at("src", "ui", "Calendar.tsx"), "utf8");
  if (!/\bwhere: \{/.test(page)) calendarProblems.push("the Calendar does not hand the header its range as `where`");
  for (const part of ["<PlanSide", "<PlanSheet", "<RangeSwitch", "<WeekGoing"])
    if (!page.includes(part)) calendarProblems.push(`the Calendar does not draw ${part.slice(1)}`);
  eachSource(
    at("src"),
    (name) => /\.(tsx?|css)$/.test(name),
    (p) => {
      if (/dag-cal-mini|MiniMonth/.test(fs.readFileSync(p, "utf8")))
        calendarProblems.push(`${path.relative(root, p)} still draws the small month; the range's words open the month`);
    },
  );
  /* *Hours* (#743): offered beside *List*, never less than 09:00 to 18:00, drawn, and never scrolled. */
  if (!/const CAL_LAYOUTS = \["list", "hours"\] as const/.test(model))
    calendarProblems.push("a week's and a day's layouts are not List and Hours");
  if (!/LAYOUTS: [^\n]*= \{ week: CAL_LAYOUTS, day: CAL_LAYOUTS \}/.test(model))
    calendarProblems.push("a week and a day do not each offer List and Hours");
  const hours = fs.readFileSync(at("src", "calendar", "hours.ts"), "utf8");
  if (!/HOURS_AT_LEAST = \{ from: 9, to: 18 \} as const/.test(hours))
    calendarProblems.push("the hours drawn are not never less than 09:00 to 18:00");
  if (!page.includes("<CalendarHours")) calendarProblems.push("the Calendar does not draw CalendarHours");
  const sheet = fs.readFileSync(at("src", "styles", "chrome", "14-calendar.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  for (const [, selector, body] of sheet.matchAll(/([^{}]+)\{([^{}]*)\}/g))
    if (
      /\.dag-cal-hrs(?:__body|__column|__gutter)?(?![\w-])/.test(selector) &&
      /overflow(?:-[xy])?:\s*(?:auto|scroll)/.test(body)
    )
      calendarProblems.push(`the Hours grid scrolls (${selector.trim()}); it is fitted to the window`);
}

/* ---- The month (#744) ---- */

/*
 * DESIGN.md's *The month*: three lines to a day, no task on the day it is picked for, the week's cell
 * and the phone's month drawn, today a filled disc on its number, and a phone's event a dot, a mark a
 * square. Read off the sources that write them.
 */
const monthProblems = [];
{
  const read = (...p) => fs.readFileSync(at(...p), "utf8");
  const month = read("src", "calendar", "month.ts");
  if (!/export const MONTH_LINES = 3;/.test(month)) monthProblems.push("a month's day is not three lines");
  if (!/item\.as !== "day"/.test(month)) monthProblems.push("a month draws a task on the day it is picked for");
  const drawing = read("src", "ui", "CalendarMonth.tsx");
  for (const part of ["dag-cal-weekof", "dag-cal-dots__week", "data-dag-cal-more", "dag-cal-day__num"])
    if (!drawing.includes(part)) monthProblems.push(`the month does not draw ${part}`);
  if (!read("src", "ui", "Calendar.tsx").includes("<DotMonth")) monthProblems.push("the Calendar has no month for a phone");
  const css = read("src", "styles", "chrome", "14-calendar.css");
  for (const [what, rule] of [
    [
      "today's number is not a disc filled with the ink",
      /\.dag-cal-day\[data-today\] \.dag-cal-day__num \{[^}]*background: var\(--dag-color-ink\)/,
    ],
    ["a phone's event is not a dot", /i\[data-sign="event"\] \{[^}]*border-radius: 50%/],
    ["a mark in a month is not outlined", /\.dag-cal-week > \.dag-calendar__item\[data-mark\] \{ border: 1px solid/],
  ])
    if (!rule.test(css)) monthProblems.push(what);
  if (/i\[data-sign="mark"\] \{[^}]*border-radius/.test(css)) monthProblems.push("a phone's mark is not a square");
}

/* ---- What gives way when the window narrows (#671, decision 3.4) ---- */

/*
 * DESIGN.md's *What gives way*: the page's floor and the phone's width are one file's numbers
 * (`src/ui/giveWay.ts`), DESIGN.md says the same two, and the shell reads that file's answer rather
 * than a breakpoint of its own — the only width a stylesheet asks about is the phone's.
 */
const giveWayProblems = [];
{
  const rule = fs.readFileSync(at("src", "ui", "giveWay.ts"), "utf8");
  const floor = /export const PAGE_FLOOR = (\d+);/.exec(rule)?.[1];
  const phone = /export const PHONE_UNDER = (\d+);/.exec(rule)?.[1];
  if (!floor || !phone) giveWayProblems.push("src/ui/giveWay.ts does not say PAGE_FLOOR and PHONE_UNDER");
  const section = /## What gives way\n([\s\S]*?)\n## /.exec(design)?.[1] ?? "";
  if (!section) giveWayProblems.push("DESIGN.md has no *What gives way* section");
  else {
    if (floor && !section.includes(`floor of ${floor}px`))
      giveWayProblems.push(`DESIGN.md's *What gives way* does not say the page's floor of ${floor}px`);
    if (phone && !section.includes(`under ${phone}px`))
      giveWayProblems.push(`DESIGN.md's *What gives way* does not say what happens under ${phone}px`);
  }
  const shell = fs.readFileSync(at("src", "ui", "Shell.tsx"), "utf8");
  if (!/\bgiveWay\(/.test(shell)) giveWayProblems.push("the shell does not read giveWay's answer");
  if (/\bmatchMedia\(/.test(shell)) giveWayProblems.push("the shell asks a media query of its own instead of giveWay");
  if (!fs.readFileSync(at("src", "ui", "SidePanel.tsx"), "utf8").includes("data-dag-sidepanel-at"))
    giveWayProblems.push("the side panel does not say where it is drawn (data-dag-sidepanel-at)");
  eachSource(
    at("src"),
    (name) => name.endsWith(".css"),
    (p) => {
      for (const [, px] of fs.readFileSync(p, "utf8").matchAll(/@media[^{]*\b(?:max|min)-width:\s*(\d+)px/g))
        if (phone && Number(px) !== Number(phone) - 1 && Number(px) !== Number(phone))
          giveWayProblems.push(`${path.relative(root, p)} asks about a ${px}px window; only the phone's width is a breakpoint`);
    },
  );
}

/* ---- Find and run is one field, in three groups (#676) ---- */

/*
 * DESIGN.md's *Find and run*: three groups under label-voice labels, in a fixed order, then the last
 * row that opens Search; and every row a `ListRow`, so the field draws no row of its own. Read off the
 * component's source, which is where the order is written.
 */
const findProblems = [];
{
  const file = at("src", "ui", "FindRun.tsx");
  const src = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  if (!src) findProblems.push("src/ui/FindRun.tsx is missing");
  else {
    const labels = ['"Files and places"', '"Commands"', '"In the text"'];
    const where = labels.map((l) => src.search(new RegExp(`section\\("[a-z]+", ${l}`)));
    if (where.some((i) => i < 0))
      findProblems.push(`a group's label is not drawn by section(): ${labels.filter((_, i) => where[i] < 0).join(", ")}`);
    else if (!where.every((i, k) => k === 0 || where[k - 1] < i))
      findProblems.push("the groups are not in the order Files and places, Commands, In the text");
    const last = src.indexOf('"data-dag-find-search"');
    if (last < 0 || last < Math.max(...where))
      findProblems.push("the last row (data-dag-find-search) is not drawn after the three groups");
    if (!/className="dag-find__label dag-voice-label"/.test(src))
      findProblems.push("a group's label is not in the label voice (dag-voice-label)");
    if (!/<ListRow\b/.test(src)) findProblems.push("the field's rows are not ListRow");
    for (const other of ["dag-board", "dag-hit", "dag-board-row"])
      if (new RegExp(`className=["{][^>]*\\b${other}\\b(?![-_])`).test(src))
        findProblems.push(`the field draws a row of its own: ${other}`);
  }
}

/* ---- Search is a page in a tab (#677) ---- */

/*
 * DESIGN.md's *Search, a page*: the page is not a dialog; its results are `ListRow`s grouped under
 * a file's label in the label voice, and the tab it opens in says the query. Read off the page and
 * the tab model, which is where the order and the name are written.
 */
const searchProblems = [];
{
  const file = at("src", "ui", "SearchPage.tsx");
  const src = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  if (!src) searchProblems.push("src/ui/SearchPage.tsx is missing");
  else {
    if (!/<ListRow\b/.test(src)) searchProblems.push("the page's results are not ListRow");
    if (!/className="dag-voice-label"/.test(src))
      searchProblems.push("a file's group heading is not in the label voice (dag-voice-label)");
    if (/data-dag-boards|BoardBrowser/.test(src)) searchProblems.push("the page still draws the search dialog");
    if (/from "\.\/Dialog"/.test(src)) searchProblems.push("Search is drawn as a Dialog, not a page");
  }
  const tabs = at("src", "ui", "tabs", "model.ts");
  const tabSrc = fs.existsSync(tabs) ? fs.readFileSync(tabs, "utf8") : "";
  if (!/q\.has\("search"\)/.test(tabSrc)) searchProblems.push("the address has no search place");
  if (!/`Search: \$\{query\}`/.test(tabSrc)) searchProblems.push("the tab does not say the query");
}

/* ---- The keys every page shares (#681) ---- */

/*
 * DESIGN.md's *The keys every page shares*: its table names each chord `APP_CHORDS` holds
 * (`src/ui/appKeys.ts`), written as the table writes them, and its two orders — the regions `F6`
 * walks and the layers Escape closes — are `REGIONS` and `ESCAPE_ORDER`, in the same order.
 */
const keyProblems = [];
{
  const read = (...p) => (fs.existsSync(at(...p)) ? fs.readFileSync(at(...p), "utf8") : "");
  const flat = (text) => text.replace(/\s+/g, " ");
  const section = flat(design.split("## The keys every page shares")[1]?.split("\n## ")[0] ?? "");
  if (!section) keyProblems.push("DESIGN.md has no section *The keys every page shares*");
  const keys = read("src", "ui", "appKeys.ts");
  const chords = [...keys.matchAll(/(\w+): \{\s*mod: (true|false),\s*shift: (true|false),[^]*?cap: ("(?:[^"\\]|\\.)*")/g)].map(
    (m) => ({
      name: m[1],
      written: `${m[2] === "true" ? "Ctrl/⌘+" : ""}${m[3] === "true" ? "Shift+" : ""}${JSON.parse(m[4])}`,
    }),
  );
  if (chords.length < 7)
    keyProblems.push(`src/ui/appKeys.ts: APP_CHORDS has ${chords.length} chord(s), not the seven the table lists`);
  for (const { name, written } of chords)
    if (!section.includes(`\`${written}\``)) keyProblems.push(`the table does not name ${name}'s chord, ${written}`);
  const order = (file, name) => {
    const m = read(...file).match(new RegExp(`export const ${name} = \\[([^\\]]*)\\]`));
    return m ? [...m[1].matchAll(/"([a-z]+)"/g)].map((x) => x[1]) : [];
  };
  const regions = order(["src", "ui", "regions.ts"], "REGIONS");
  const REGION_WORDS = { sidebar: "sidebar", window: "window row", header: "page header", page: "page", panel: "side panel" };
  const saidRegions = regions.map((r) => REGION_WORDS[r] ?? r).join(", ");
  if (regions.join() !== "sidebar,window,header,page,panel" || !section.includes(`reading order**: ${saidRegions} (`))
    keyProblems.push(`F6's regions are not walked in the order DESIGN.md says: ${regions.join(", ")}`);
  const layers = order(["src", "ui", "escape.ts"], "ESCAPE_ORDER");
  const LAYER_WORDS = {
    menu: "a menu, popover or tooltip",
    dialog: "find and run or a dialog",
    tray: "the dock's tray",
    drawer: "the side panel when it is a drawer",
    selection: "then what is selected",
  };
  if (
    layers.join() !== "menu,dialog,tray,drawer,selection" ||
    !section.includes(`: ${layers.map((l) => LAYER_WORDS[l]).join("; ")}.`)
  )
    keyProblems.push(`Escape does not close things in the order DESIGN.md says: ${layers.join(", ")}`);
  if (!section.includes("A docked side panel is not closed by Escape."))
    keyProblems.push("DESIGN.md no longer says a docked side panel is not closed by Escape");
  if (!/appChordOf/.test(read("src", "ui", "useAppKeys.ts"))) keyProblems.push("the window's handler does not match APP_CHORDS");
}

/* ---- This week: four bands, three answers, a count told by length (#726) ---- */

/*
 * DESIGN.md's *This week*: the bands come in one order under one name each, a carried row offers its
 * three answers in one order, and the header's bar is a `progressbar` that says its value, so the
 * count is never told by a hue. Read off the model and the page, which is where they are written.
 */
const WEEK_BANDS = ["Carried over", "Today", "Left this week", "Done this week"];
const WEEK_ANSWERS = ["Keep", "Backlog", "Cancel"];
const weekProblems = [];
{
  const read = (file) => (fs.existsSync(at(file)) ? fs.readFileSync(at(file), "utf8") : "");
  const model = read("src/ui/weekModel.ts");
  const page = read("src/ui/ThisWeek.tsx");
  const keys = [...(/BANDS = \[([^\]]*)\]/.exec(model)?.[1] ?? "").matchAll(/"([a-z]+)"/g)].map((m) => m[1]);
  const bands = keys.map((k) => new RegExp(`\\b${k}: "([^"]+)"`).exec(model)?.[1]);
  if (bands.join() !== WEEK_BANDS.join()) weekProblems.push(`the bands are ${bands.join(", ") || "not found"}`);
  const answers = [...(/const ANSWERS[^=]*= \[([\s\S]*?)\n\];/.exec(page)?.[1] ?? "").matchAll(/label: "([^"]+)"/g)].map(
    (m) => m[1],
  );
  if (answers.join() !== WEEK_ANSWERS.join())
    weekProblems.push(`a carried row's answers are ${answers.join(", ") || "not found"}`);
  if (!/role="progressbar"/.test(page) || !/aria-valuenow=/.test(page))
    weekProblems.push("the header's bar is not a progressbar that says its value");
}

if (problems.length) {
  console.error(`DESIGN.md names ${problems.length} thing(s) the code does not have:\n`);
  for (const p of problems) console.error(`  ${p}`);
  console.error("\nRename them in DESIGN.md to what the code calls them now, or add the name to PROPOSED in");
  console.error("scripts/check-design.mjs if DESIGN.md is proposing it.");
  process.exit(1);
}
if (keyProblems.length) {
  console.error(`the keys every page shares are not as DESIGN.md says (*The keys every page shares*):\n`);
  for (const p of keyProblems) console.error(`  ${p}`);
  process.exit(1);
}
if (findProblems.length) {
  console.error(`find and run is not drawn as DESIGN.md says (*Find and run*):\n`);
  for (const p of findProblems) console.error(`  ${p}`);
  process.exit(1);
}
if (searchProblems.length) {
  console.error(`Search is not drawn as DESIGN.md says (*Search, a page*):\n`);
  for (const p of searchProblems) console.error(`  ${p}`);
  process.exit(1);
}
if (colourProblems.length) {
  console.error(`${colourProblems.length} colour role problem(s):\n`);
  for (const p of colourProblems) console.error(`  ${p}`);
  console.error(
    "\nThe accent means act; current is grey and weight (DESIGN.md, *Colour roles* and *The map from each surface to its role*).",
  );
  process.exit(1);
}
if (rowProblems.length) {
  console.error(`${rowProblems.length} list row problem(s): a state told by hue, a name struck through, a slot or a weight:\n`);
  for (const p of rowProblems) console.error(`  ${p}`);
  console.error("\nEach of a list row's states has its own means besides a colour (DESIGN.md, *A list row*), and a");
  console.error("task's row keeps three fixed slots with only what needs the person heavy (*A task's row*).");
  process.exit(1);
}
if (weekProblems.length) {
  console.error(`This week is not drawn as DESIGN.md says (*This week*):\n`);
  for (const p of weekProblems) console.error(`  ${p}`);
  process.exit(1);
}
if (columnProblems.length) {
  console.error(`${columnProblems.length} reading column problem(s):\n`);
  for (const p of columnProblems) console.error(`  ${p}`);
  console.error("\nText pages share one column, written once as --chrome-column (DESIGN.md, *Home*).");
  process.exit(1);
}
/*
 * DESIGN.md's *Details*: the one home for a thing's properties (#670). Every part Details draws is made
 * of the one property line, so a page cannot grow a grid of labels of its own beside it; the line's
 * height is the row size; and Settings has no tab for one document's properties.
 */
const DETAILS_PARTS = [
  { what: "a board's own properties", file: "src/ui/BoardDetails.tsx" },
  { what: "a task's", file: "src/ui/TaskPanel.tsx" },
  { what: "a project's", file: "src/ui/ProjectBar.tsx" },
  { what: "an event's", file: "src/ui/EventBar.tsx" },
  { what: "a note's", file: "src/ui/NoteView.tsx" },
  { what: "what links here", file: "src/refs/Backlinks.tsx" },
  { what: "a board item's fields", file: "src/edit/Props.tsx" },
];
const detailsProblems = [];
for (const { what, file } of DETAILS_PARTS) {
  const text = fs.readFileSync(at(file), "utf8");
  if (!/<PropLine\b/.test(text)) detailsProblems.push(`${what} (${file}) is not drawn as property lines (PropLine)`);
  if (/dag-taskpanel__(?:grid|label|value)\b/.test(text))
    detailsProblems.push(`${what} (${file}) draws the old grid of labels instead of property lines`);
}
{
  const css = fs.readFileSync(at("src/styles/chrome/22-details.css"), "utf8");
  const rule = css.match(/\.dag-propline\s*\{([^}]*)\}/);
  if (!rule || !/min-height:\s*var\(--chrome-row-prop\)/.test(rule[1]))
    detailsProblems.push("a property line (.dag-propline) does not read the row size, --chrome-row-prop");
  const tabs = fs.readFileSync(at("src/settings/tabs.ts"), "utf8");
  if (/"board-layout"|board: "This board"/.test(tabs))
    detailsProblems.push("Settings has a tab for one document's properties (src/settings/tabs.ts): they are in its Details");
}

if (headerProblems.length) {
  console.error(`${headerProblems.length} page(s) not on the one page header, or a view option not called Display:\n`);
  for (const p of headerProblems) console.error(`  ${p}`);
  console.error(
    "\nEvery page hands its controls to the page header, and its view options are Display (DESIGN.md, *Every place on the page header*).",
  );
  process.exit(1);
}
if (detailsProblems.length) {
  console.error(`${detailsProblems.length} Details problem(s):\n`);
  for (const p of detailsProblems) console.error(`  ${p}`);
  console.error("\nDetails is the one home for properties, each one property line (DESIGN.md, *Details*).");
  process.exit(1);
}
if (giveWayProblems.length) {
  console.error(`${giveWayProblems.length} problem(s) with what gives way:\n`);
  for (const p of giveWayProblems) console.error(`  ${p}`);
  console.error(
    "\nThe page keeps its floor, and the steps are one pure function the shell reads (DESIGN.md, *What gives way*; src/ui/giveWay.ts).",
  );
  process.exit(1);
}
if (calendarProblems.length) {
  console.error(`${calendarProblems.length} calendar frame problem(s):\n`);
  for (const p of calendarProblems) console.error(`  ${p}`);
  console.error(
    "\nThe Calendar is Day, Week and Month, its range in the header, and the plan at the side; Hours is fitted to the window (DESIGN.md, *The Calendar's frame* and *Hours*).",
  );
  process.exit(1);
}
if (monthProblems.length) {
  console.error(`${monthProblems.length} calendar month problem(s):\n`);
  for (const p of monthProblems) console.error(`  ${p}`);
  console.error("\nIn a month, days hold what is fixed and a week says what it holds (DESIGN.md, *The month*).");
  process.exit(1);
}
console.log(
  `ok: DESIGN.md names ${named.size} variable(s) and ${spans.length} code span(s), all present in ${themeNames.length} theme(s) and the source; a list row's ${LIST_ROW_STATES.length} states are each more than a colour; the accent means act and the four surfaces' current, hover and selected states read their roles; find and run is three groups and a last row, in list rows; Search is a page whose results are list rows; ${HEADER_PAGES.length} pages are on the one header, and no view option is called anything but Display; ${COLUMN_READERS.length} pages read the one reading column; a task's row keeps its ${TASK_SLOTS.length} slots and is heavy only where it needs you; the calendar is Day, Week and Month with the plan at the side, its Hours are fitted to the window and never scroll, and a month holds what is fixed; This week keeps its ${WEEK_BANDS.length} bands, its ${WEEK_ANSWERS.length} answers and a count told by length; the page keeps its floor and the shell reads one rule for what gives way; ${DETAILS_PARTS.length} parts of Details are property lines, and Settings holds no document's properties; the keys every page shares, F6's regions and Escape's order are DESIGN.md's`,
);
