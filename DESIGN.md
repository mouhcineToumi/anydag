# DESIGN.md

The design system of AnyDag's **app chrome**: the sidebar, the top bar, the dock, menus, dialogs,
notices and Settings. It is written from the code as it ships, not from intentions. Where the code
does not yet follow a rule, this file says so rather than pretending.

**Out of scope: the diagram surface.** How a diagram is sized, laid out, coloured and drawn is in
[`docs/architecture/design-and-layout.md`](docs/architecture/design-and-layout.md). The two share
the theme files and nothing else on purpose: the diagram reads `type` and `metric`, the chrome reads
`ui`, and both read `color`.

`npm run check:design` (`scripts/check-design.mjs`, part of `npm run checks`) holds this file to the
code. Every `--dag-*` variable, theme token (`ui.layer.toast`), class (`dag-toast`), data attribute
and repository path named here in backticks has to exist, or the check fails.

## Where the values live

- **`themes/<name>/theme.json`** holds every value. `applyTheme()` (`src/theme/applyTheme.ts`) writes
  each leaf onto `<html>` as `--dag-<path>`: `color.ink` becomes `--dag-color-ink`, and `ui.text.md`
  becomes `--dag-ui-text-md`. The contract, with a comment on every key, is
  `src/theme/contract.ts`.
- **There are four themes**: Paper (`paper`, labelled *Light* in Settings), Paper Dark
  (`paper-dark`, *Dark*), Neutral (`neutral`) and Neutral Dark (`neutral-dark`). They differ in
  `color` and `fonts`; the two Neutrals are monochrome and keep the system's typeface. The `ui` block
  is identical in all four.
- **The chrome's CSS is `src/styles/chrome.css`**, the one stylesheet exempt from the no-literal
  rule. It is an index: one file per area of the app under `src/styles/chrome/` (`03-sidebar.css`,
  `11-notes.css`, …), imported in the order that is the cascade (#492). A rule goes in its area's
  file; a new area is a new numbered file, imported in its place. It
  may type a length. It may not type a colour: every colour is `var(--dag-color-…)`. **Every font
  size reads a `--chrome-text-*` step**, the theme's `ui.text.*` multiplied by `--text-scale` — the
  person's **Text size** in Settings → Appearance (#325) — and a note's Markdown reads
  `--chrome-note-*`, the theme's `type.md*` at the same scale. The diagram surface is not in that;
  it reads `type` and `metric` directly.
- **The `ui` family is new (#205) and the chrome is moving onto it one screen at a time.**
  `scripts/check-literals.mjs` counts the rules in `chrome.css` that still type their own
  `font-size`, `border-radius`, `box-shadow`, `z-index` or `transition`, checks the count against
  `scripts/chrome-literals.json`, and fails if any count goes up. When this file was written (#218)
  the counts were 431, 223, 52, 22 and 20; the JSON has the current ones (the font sizes have since moved: what is left types the diagram's own `--dag-type-*`, a `calc` or an `em`, each with a comment). **A new rule reads a
  token.** An old rule that is touched should move onto one, and the commit that moves it lowers
  the count.

## Colour roles

Every colour is a role, never a hue. Pick the role for the job, then check the pair below if the
text sits somewhere new.

| Job | Token | Notes |
|---|---|---|
| The page behind everything | `--dag-color-paper` | The board's ground, and the chrome's ground too. |
| A raised surface: a card, a menu, a dialog, a toast, an input | `--dag-color-card` | White in the light themes. |
| A recessed strip: the sidebar, a settings nav, a hover fill | `--dag-color-paper100` | The surface container: the sidebar's rows sit on it. |
| A pressed or selected fill one step deeper; hover on `paper100` | `--dag-color-paper200` | `dag-icon--on` and a sidebar row's hover. |
| Text you must read | `--dag-color-ink` | Titles, values, a selected row. |
| Secondary text, and every icon at rest | `--dag-color-slate` | Hints, descriptions, a button's glyph, quiet buttons. |
| Never text: a disabled control, a separator, a decorative glyph | `--dag-color-muted` | **Below 4.5:1 everywhere**, see below. `check:literals` refuses it as text in `chrome.css`; what keeps it is listed with its reason in `scripts/chrome-muted-allowlist.json` (#202). |
| Borders of controls and surfaces | `--dag-color-outline` | A secondary button, a field, a card. |
| Dividers inside a surface | `--dag-color-outlineSoft` | Between rows and sections. |
| A border on hover | `--dag-color-mutedBorder` | A field or secondary button under the pointer. |
| The one accent: primary action, focus, current item, a link | `--dag-color-accent` | Text, a fill, a focus ring, a selected border. |
| The accent's tint: the current row, a drop target | `--dag-color-accentSoft` | **Never put `accent` text on it.** Put `ink` on it. |
| Danger: a destructive action, a failure | `--dag-color-dangerText` (words), `--dag-color-danger` (fill), `--dag-color-dangerSoft` (ground), `--dag-color-dangerBorder` | `dag-button--danger`, a toast with `tone="danger"`. |
| Warning | `--dag-color-warningText`, `--dag-color-warning`, `--dag-color-warningSoft` | |
| Success | `--dag-color-successText`, `--dag-color-success`, `--dag-color-successSoft`, `--dag-color-successBorder` | |
| Elevation | `--dag-color-shadow` | Translucent: 18% in Paper and Neutral, 50% black in Paper Dark and 65% in Neutral Dark. |
| The scrim a dialog dims the page with | `--dag-color-scrim` | A role of its own (#684), so a theme can tune its shadows without moving its scrim. Translucent, and today the same value as `shadow` in every theme. |

Rules that follow from these roles:

- **Words in a role colour use its `…Text` token**, not the bare one: `dangerText`, not `danger`.
  The bare token is for fills, borders and glyphs.
- **`accent` on `accentSoft` is forbidden.** It measured 4.0:1 in Paper before #204. It clears the
  floor since #684 (4.83 in Paper, 5.27 in Paper Dark, 14.50 in Neutral and 12.04 in Neutral Dark),
  and the rule stands: the current sidebar row is `ink` on `accentSoft` (`.dag-sidebar__row--on`).
  In the two Neutrals the accent is ink, so the pair is ink on a grey and passes; the rule is kept
  rather than relied on.
- **`muted` is never used for text in the chrome** (#202). Counts, timestamps, hints and
  placeholders are `slate`; Settings paints its placeholders and units in `slate` too (`[data-dag-settings] .dag-textfield`), and
  `e2e/settings-contrast.spec.ts` measures every text node in every Settings tab in every theme
  against 4.5:1.
- **Where a thing comes from is a shape, not a hue** (#738, decision C6.1). An event from another
  calendar is `paper` with a dashed `outline` border and `slate` words, in every layout of the
  calendar (`.dag-calendar__item[data-outside]`): it is told from the vault's own events by its edge,
  and no calendar is given a colour of its own.
- **A fill in the accent or danger colour carries `card` text.** `dag-button--primary` moved from
  `paper` to `card` with #204, like `dag-purge__go` and the other filled controls.
- **In the two Neutrals the accent is ink, the ten hues are greys, and status is the only hue**
  (#708, decisions 8.0 to 8.2). The primary action is the darkest shape in light and the lightest in
  dark, with `card` text; the focus ring, a selected row's outline and tick, and a link's underline
  are ink. Danger, warning and success keep their colours and are the only hues in the window, and a
  diagram's kind is told by shade, size and label rather than by colour.

### Contrast, measured

WCAG 2 contrast ratios, computed from the `theme.json` values. A translucent colour is composited
over the background first. 4.5:1 is the floor for text under 18.66px bold or 24px; 3:1 is the floor
for large text and for the parts of a control that identify it. **Bold** marks a pair under 4.5:1.
The `accent` pairs are given to two decimals, since several sit close to the floor.

| Text on background | Paper | Paper Dark | Neutral | Neutral Dark |
|---|---|---|---|---|
| `ink` on `paper` | 14.7 | 12.9 | 18.1 | 15.7 |
| `ink` on `card` | 15.6 | 11.2 | 18.1 | 14.4 |
| `ink` on `paper100` | 13.7 | 13.8 | 16.4 | 16.5 |
| `ink` on `paper200` | 12.5 | 14.5 | 15.0 | 17.1 |
| `ink` on `accentSoft` | 13.4 | 11.5 | 14.5 | 12.0 |
| `slate` on `paper` | 5.6 | 7.1 | 6.6 | 7.7 |
| `slate` on `card` | 6.0 | 6.1 | 6.6 | 7.0 |
| `slate` on `paper100` | 5.3 | 7.6 | 6.0 | 8.0 |
| `slate` on `paper200` | 4.8 | 8.0 | 5.5 | 8.3 |
| `slate` on `accentSoft` | 5.1 | 6.3 | 5.3 | 5.9 |
| `muted` on `paper` | **2.5** | **3.5** | **2.8** | **3.6** |
| `muted` on `card` | **2.6** | **3.0** | **2.8** | **3.3** |
| `muted` on `paper100` | **2.3** | **3.7** | **2.5** | **3.7** |
| `muted` on `paper200` | **2.1** | **3.9** | **2.3** | **3.9** |
| `accent` on `card` | 5.62 | 5.10 | 18.07 | 14.37 |
| `accent` on `paper` | 5.30 | 5.89 | 18.07 | 15.73 |
| `accent` on `paper100` | 4.95 | 6.30 | 16.44 | 16.48 |
| `accent` on `paper200` | 4.52 | 6.63 | 15.03 | 17.10 |
| `accent` on `accentSoft` (forbidden) | 4.83 | 5.27 | 14.50 | 12.04 |
| `card` on `accent` (primary button) | 5.62 | 5.10 | 18.07 | 14.37 |
| `card` on `danger` | 4.6 | 5.0 | 5.1 | 6.1 |
| `dangerText` on `card` | 6.1 | 7.3 | 7.8 | 8.9 |
| `dangerText` on `paper` | 5.7 | 8.4 | 7.8 | 9.7 |
| `dangerText` on `dangerSoft` | 5.1 | 7.9 | 6.7 | 7.9 |
| `warningText` on `card` | 5.1 | 9.6 | 6.2 | 11.7 |
| `warningText` on `warningSoft` | 4.5 | 9.6 | 5.5 | 9.6 |
| `successText` on `card` | 6.5 | 9.1 | 6.9 | 11.0 |
| `successText` on `successSoft` | 5.7 | 9.1 | 6.1 | 9.1 |

| Non-text on `card` | Paper | Paper Dark | Neutral | Neutral Dark |
|---|---|---|---|---|
| `accent` (focus ring, selected border) | 5.62 | 5.10 | 18.07 | 14.37 |
| `danger` (a destructive glyph) | 4.6 | 5.0 | 5.1 | 6.1 |
| `dangerBorder` | 1.8 | 1.8 | 1.8 | 2.2 |
| `outline` (a control's border) | 1.4 | 1.4 | 1.4 | 1.4 |
| `mutedBorder` | 1.4 | 1.3 | 1.4 | 1.6 |
| `accentSoft` (the current row's tint) | 1.2 | 1.0 | 1.3 | 1.2 |
| `paper100` (a recessed strip) | 1.1 | 1.2 | 1.1 | 1.2 |

What the numbers say:

- `ink` and `slate` pass everywhere, in all four themes. `slate` is the lowest colour to use for
  text a person must read.
- `muted` fails the 4.5 floor everywhere, which is why the chrome never uses it for text.
- **`accent` passes as text on every ground it is drawn on, in every theme** (#684): `card`, `paper`,
  `paper100`, `paper200` and `accentSoft`. The lowest are Paper's on `paper200` (4.52) and Paper
  Dark's on `accentSoft` (5.27); the two Neutrals are ink, so theirs are 12:1 or more.
  `test/accent-contrast.test.ts` holds all of them, so a new accent or a deeper ground that drops a
  pair under 4.5 fails.
- The `outline` border of a field or a secondary button is 1.4:1. That is acceptable only because
  the label and the fill identify the control. A control whose only edge is its border would need
  something more.
- `accentSoft` is invisible on `card` on its own, which is why it is a tint behind `ink` and never a
  focus ring (see *Focus*).

## Type

**Fonts.** `--dag-font-sans` is Inter in Paper and Paper Dark, and the system UI face in Neutral and
Neutral Dark. `--dag-font-mono` is Fira Code in Paper and Paper Dark, and the system monospace in
Neutral and Neutral Dark. `main.tsx` loads every face by name before the first layout. **Mono is for a
string a person would type**: an id, a path, a key, a chord in `kbd`, a code. **Sans is for words
someone wrote**: a file's title is sans even though it is also a file name.

**The scale.** These are `ui.text.*` with their `ui.leading.*`, in px. The px are the *Default*
step: **Text size** (#325) multiplies every step on `<html>` — Small 0.9, Default 1, Large 1.15 —
and line-heights that are set in px stay where they are, so a control's box does not grow with its
words. A note's Markdown ramp is the same choice through `--chrome-note-*`.

| Step | Size | Line | For |
|---|---|---|---|
| `xs` | 11 | 16 | Captions, a badge, a count |
| `sm` | 12 | 16 | Hints, a toast's action, a `sm` button, a menu's secondary line |
| `md` | 13 | 20 | **The default**: a row, a menu item, a button, a toast's line |
| `lg` | 14 | 22 | A row on a sheet, a lead paragraph |
| `xl` | 16 | 24 | A pane's heading |
| `title` | 20 | 28 | A dialog's title |
| `display` | 26 | 32 | A note's title |

**Four voices** (#663, decision 5.2 of the design refresh). Type is told apart by weight and tone,
not by more sizes: each voice has one job, from the steps above, and is a class in
`src/styles/chrome/01-base.css`. A part's own rule may lay a voice out (a margin, an ellipsis) but
does not restate its size, weight or tone.

| Voice | Class | Size | Weight and tone | For |
|---|---|---|---|---|
| Title | `dag-voice-title` | `title` (20) | heavy, `ink` | Once per page: the place's name |
| A file's title | `dag-voice-title--file` | `display` (26) | heavy, `ink` | A file's own title, over its text |
| Label | `dag-voice-label` | `xs` (11) | heavy, `slate` | A section's label, with 12px (`--dag-ui-space-3`) above it: it divides a list with space, not a rule |
| Row | `dag-voice-row` | `md` (13) | regular | A row of any list or menu |
| Fact | `dag-voice-fact` | `sm` (12) | regular, `slate` | A fact beside a row: a date, a count, a kind |

**Heavy weight inside a list means one thing**: the current row (`dag-sidebar__row--on`,
`dag-board--on`, the checked vault), or something that needs the person. Nothing else in a list is
heavy: not a count, not a match, not a name in the sidebar's foot. A section's label is heavy
because it is not a row. That is the discipline the voices cost: a new heavy thing in a list is a
second meaning for the one signal.

**Two weights**: `ui.weight.regular` (400) and `ui.weight.strong` (600). At #218 the chrome also
typed 500 in 33 rules (the button's label among them) and 700 in 7. Those are existing values to
move onto the two tokens, not further steps to copy.

**What ships.** The scale is newer than most of the CSS: at #218, 431 rules still typed a
`font-size`, mostly 12px (155), 13px (96) and 11px (41). In-between sizes (12.5px, 11.5px, 13.5px)
are legacy. A new rule reads `--chrome-text-*`. **Under 720px** rows, menu items and filter fields
go up to 15px, read at arm's length on a phone.

**No capitals**: nothing is set in all-caps except a badge, and a label is the label voice, not
capitals. This is not fully true today. These headings still use `text-transform: uppercase`: the model picker's group heads, the prompt card's
head, Settings' prompt section, the calendar's day names, and the Assistant's day, tool and change
labels.

## The sidebar's four kinds

The sidebar (#674, decisions 2.0, 2.1 and 5.2) holds four kinds, in this order, and each is told by
its form rather than by a rule between them:

| Kind | What is in it | How it is drawn |
|---|---|---|
| Places | Home, Tasks, Calendar, Quizzes, Graph | a named row in `dag-sidebar__places`, under the label voice; each opens in a tab |
| Files | the tree | the label, then the favourites (which are files) and the tree |
| Tools | find and run, New, the Assistant | a control in `dag-sidebar__acts`, never a row of places |
| Housekeeping | the vault switcher's menu, Settings, Trash, Send feedback, sync | at the foot, set off by space |

**The label and the space are the divider.** Each section opens with `dag-voice-label` — 11px,
heavy, `slate`, sentence case — and the 12px above it is the whole of the separation; there is no
border between sections and no rule under the tools. The label is heavy because it is not a row;
inside a list, heavy still means current or needs you. **Housekeeping carries no visible label**:
it is the foot, and its own words name what it holds.

**A place can be put away from its own menu**, the `⋯` on its row (`data-dag-sidebar-place-more`,
also `shift+F10` and a right-click), whose one entry is *Put away*. It is remembered as the
preference `dag:sidebar-places` in `PREF_KEYS`, the person's and the same in every vault, as a comma
list of what is away so a place added later is drawn by default. Settings → Appearance → *Places in
the sidebar* draws one switch per place (`data-dag-setting-place`) and puts it back. **A place put
away still opens from find and run**, and **opening a vault still writes no byte of it**: the
preference is the browser's and the app's home's, never a file in the folder.

## Space, corners and elevation

- **Space**: `ui.space.*` is 4, 8, 12, 16 and 24 px (`--dag-ui-space-1` to `--dag-ui-space-5`), on
  the grid the diagram snaps to (`metric.grid`).
- **A row is a size** (#663, decision 5.1). Two rows carry most of the app, both at the row voice's
  13px:
  - **The list row**, `ui.row.list`, 36px: a line of a page's list — a task, a result, a file on
    Home, a line in the Trash. Its rule, where it has one, is inside its height.
  - **The sidebar row**, `ui.row.sidebar`, 30px: a row of the sidebar, and a menu's row, which is
    the same row on a raised card (`dag-more__item`, the tag picker's, the calendar's *Display*).
  - **The property line**, `ui.row.prop`, 32px: one property in Details (below), its name and its
    value on one line.

  The chrome reads them as `--chrome-row-list`, `--chrome-row-sidebar` and `--chrome-row-prop`, the tokens multiplied by
  the person's **Text size** exactly as `--chrome-text-*` are, so a row at *Large* is as roomy
  around its words as one at *Default*. The sidebar's own `--sidebar-row` is the second, registered
  as a length so `Sidebar.tsx` reads it in px to place the rows it has not drawn. **Under 720px** a
  row is `--dag-ui-control-touch` (44px), not scaled, as a finger is the same size whatever the
  words are. There is no density setting: with three text sizes it would be nine combinations. A
  row whose words take two lines (a search result, a line in the Trash) is the list row's height
  at least, and its words' beyond that.

  **A row's height reads one of these, never a number.** `scripts/check-literals.mjs` lists every
  list the chrome draws today and fails when a rule for one of their rows types a `height` or
  `min-height`. A new list adds its row to that list.
- **Corners**: `--dag-ui-radius-control` (9) for a button or field, `--dag-ui-radius-surface` (12)
  for a card, a menu or a toast, `--dag-ui-radius-dialog` (16) for a dialog, and
  `--dag-ui-radius-pill` (999) for a pill. The chrome no longer reads the diagram's
  `--dag-metric-radius-*` (#206): a chip's corner and a button's are now separate numbers. The few
  literal corners left are on boxes too small for 9px (checkboxes, swatches, inline code).
- **Elevation**: `--dag-ui-elevation-raised` for a bar on the page, `--dag-ui-elevation-overlay` for
  a menu, popover or toast, and `--dag-ui-elevation-modal` for a dialog. All three are drawn in
  `color.shadow`, so a dark theme gets depth instead of a halo.

## A list row

**One row draws every list of a page's things** (#664, decisions 4.0 and 5.0 of the design refresh):
`ListRow` in `src/ui/ListRow.tsx`, drawn by `dag-listrow` in `src/styles/chrome/04-file-lists.css`.
A task (`dag-tasks__row`), a line in the Trash (`dag-trash__row`), a row on Home (`dag-home__row`)
and a quiz on the Quizzes page (`dag-quizzes__row`) are one today, and **a search result is one since #677** (`dag-search__row`). It has four slots, left to right: a **mark**
(`dag-listrow__mark`: a status, a kind), the **name** (`dag-listrow__name`, which grows and
ellipsises), quiet **facts** (`dag-listrow__facts`, the fact voice), and at the **end** a date or a
state (`dag-listrow__end`). A list's own stylesheet lays its slots out (its padding, its columns) and
draws none of the states.

**A state is never told by hue alone.** Each has its own means, so two can show at once, and every
one can be told from every other with the colour taken out (`filter: grayscale(1)` on the page). The
hue a state had before stays on top (the accent's tint on a selected row, the danger text on an
overdue date); none of them depends on it.

| State | How it is set | Its means |
|---|---|---|
| Under the pointer | `:hover` | The lightest fill, `paper100` |
| Current | `current`, which is `data-current` and `aria-current` | A darker fill, `paper200`, and the heavy weight |
| Selected, as one of several | `selected` (`data-selected`) | A fill, a 1px outline inside the row, and a tick (`data-dag-listrow-tick`) in the row's gutter |
| Focus | the row's main control, `dag-listrow__main`, has `:focus-visible` | The one ring (`--focus-ring-inset`), on the row, inside it; the row's other controls keep their own |
| Needs you | `needs` (`data-needs`) | **Said in words** at the end, and those words heavy: *Overdue, Tue 1 Dec* (`DueLabel` with `said`), *Waiting for you*. The name stays regular |
| Done | `done` (`data-done`) | The mark filled and the name quiet (`slate`). **No line through it** |
| Refused | `refused="…"` (`data-refused`) | The mark, name and facts at half strength, and the reason in words (`data-dag-listrow-refused`, *Read only*) at full strength |

- **Heavy in a row means current or needs you**, as *Type* says. Done and refused are quiet, never
  heavy. In a list of tasks it is narrower still (#723, T5.0): **only *Overdue* and *Waiting for
  you* are heavy** — not a title, not a date that has not passed, not a count, not a folded heading.
- **A list whose rows can be selected leaves a gutter at the start** for the tick, 20px.
- `npm run check:design` holds two parts of this: every state is drawn in `src/styles/chrome/` by a
  rule that sets more than a `color`, and no rule for a list row (`dag-listrow`, `dag-tasks__row`,
  `dag-trash__row`) sets a `line-through`. A list row's height is the row size (*Space*).

### A task's row

A task is the list row with its slots set out once (#723, decisions T5.0 and T5.1 of the design
refresh), in `TaskRow` (`src/ui/Tasks.tsx`):

- **The mark, the number, the title**: the state mark (`TaskGlyph`, the control that finishes the
  task), its number in mono and `slate` at a width of its own (`dag-tasks__num`), then the title, and
  after it what the other tasks say of it — a parent's count of its sub-tasks (*1 of 2*,
  `dag-tasks__subtasks`) and *Blocked by #29* (`dag-tasks__blocked`), from #718 — then its check
  items (`dag-tasks__sub`).
- **Three slots at the right that keep their place, filled or empty**: project, priority, date
  (`dag-tasks__slot--project`, `dag-tasks__slot--priority`, `dag-tasks__slot--date`, each a fixed
  width, `data-dag-task-slot`). Every date starts at the same x down a list, and an empty slot keeps
  its room. The row's `⋯` has a place of its own after them. Never a run of words, never two lines.
- **Under 720px of page** (a container query on `.dag-tasks`) a row keeps its mark, number, title and
  date; the project and priority slots go, and the check items and page mark after the title (the
  tags stay, folded to their *+n*).
- Display switching a slot off takes it from **every** row, so the dates still line up.
- A list of tasks grouped by state reads **what needs the person first**: In review, In progress,
  Todo (the overdue task first), Inbox, Backlog, then Done and Cancelled **folded to a quiet heading**
  that says how many it holds (`data-dag-tasks-folded`, regular and `slate`, no band), opened and
  folded by its twisty from the pointer or the keyboard.
- `npm run check:design` holds two parts of this: each of the three slots has a fixed width of its
  own, and no rule for a part of a task's row sets the strong weight unless it is a needs-you one
  (`data-needs`, `data-overdue`).

### This week

Where the Tasks module opens (#726, decisions T3.x, T5.0, T5.4 and T6.3 of the design refresh), in
`ThisWeekView` (`src/ui/ThisWeek.tsx`). It is always a list: no board, no grouping to choose, and no
strip of days.

- **Four bands, in this order** (`BANDS`, `src/ui/weekModel.ts`): *Carried over*, only when there is
  any; *Today*; *Left this week*; *Done this week*. Each is a heading with how many it holds
  (`data-dag-week-band`), and none folds.
- **The header says *5 of 9 done* beside a bar** (`data-dag-week-count`), after the days of the week.
  The bar is a `progressbar` told by its length, filled in `slate`; the words carry the count, and
  under 720px they are *5 of 9* alone. A week with nothing planned says *Nothing planned*, as the
  calendar does (`goingWords`), with no bar. A header short of room drops the days before it cuts its title.
- **A carried row asks, where its project and priority are**: *Keep*, *Backlog*, *Cancel*
  (`data-dag-week-answer`), always shown, never only under the pointer, and on a narrow list on a line
  of their own. How long it has been carried is said after its title.
- **A finished row says the day it was finished** in its date slot: the weekday, or the date for a
  day before this week.
- ***Pull from Todo* is the last row of *Left this week*** (`data-dag-week-pull`), a list row saying
  how many wait. It opens Todo beside the week (`data-dag-week-todo`), under 720px of page in the
  week's place; Escape or its close button shuts it, and the focus goes back to the row.
- **Planning is in place, with no mode**: no sheet and no step. A row's menu picks it for today and
  puts it back, and brings a row of Todo into the week.
- **A week with nothing in it says so** in the one state form (*States*), with *Pull from Todo* as
  its action.
- `npm run check:design` holds three parts of this: the four bands and their order, the three answers
  and theirs, and a count whose bar is a `progressbar` that says its value.

## Controls

All of these are in `src/ui/controls.tsx`. They are the browser's own elements underneath (a
`<button>`, an `<input type=checkbox>`), so the keyboard, a screen reader and Playwright already know
them. **Every attribute passes through**: `data-dag-*`, `aria-*`, `title`, `disabled`. The e2e suite
finds controls by those attributes.

### Sizes

`ui.control.*`: `sm` 24, `md` 30 and `touch` 44 px.

- `md` is the default, and **under 720px `md` becomes `touch` by itself** (`dag-button--md` and
  `dag-icon--md` in the 719px media query). A screen does not have to remember to make its buttons
  finger-sized on a phone.
- `sm` is a choice and stays small: use it inside a row or a dense bar. A row's own tools are
  `IconButton size="sm"` (`.dag-sidebar__tool`).
- `touch` is for a control that is always under a finger.

### `Button`

A button with words, and an icon before them if it has one. It has four variants (`variant=`):

| Variant | Looks | Use for |
|---|---|---|
| `primary` | Solid `accent`, `paper` text | **The one action a card or dialog is asking for**: Send, Save. At most one per surface. |
| `secondary` (default) | `card` fill, `outline` border | An ordinary action: Undo, No, Keep mine, Show. |
| `quiet` | No box, `slate` text, fill on hover | A second action beside a louder one, or words in a row where a box would shout: View trash, What's sent. |
| `danger` | `dangerText` words, `dangerBorder` | An action that destroys. Its **label names the act** (`Empty trash`, `Remove`), and it is only shown **behind a question** — in place or in an alert dialog — before it acts. Never a browser `confirm()`. |

Classes: `dag-button`, `dag-button--<variant>` and `dag-button--<size>`. A bare `dag-button` is
still drawn as the secondary at `md`, for the screens that have not moved to the component yet.
`type` is `button` unless the caller says `submit`. When disabled, a button drops to half opacity,
except `primary`, which keeps its shape on an `accentSoft` tint so it reads as *not yet*.

**Busy holds its width and says what it is doing** (#666, decision 5.0). Pass `busy` and the words
it says while it works, `busyLabel="Sending…"`; pass `busyLabel` whether or not it is busy. Both
labels sit in one cell (`dag-button--holds`), the hidden one still laid out, so the box is already
as wide as the longer label before the press and does not jump when the work starts or ends. While
busy it says `busyLabel` instead of its label, is `aria-busy`, and is disabled: a second press
cannot send the same thing twice. The hue of `danger` is depth 7; what tells it now is its words
and the question before it acts.

### `IconButton`

A square button that is only a glyph. It is `quiet` (or `danger`) and **is named by its
`aria-label`**, which is also what its drawn `Tooltip` says. `tip=` replaces the tooltip's words where
the accessible name carries more, and `shortcut=` adds the chord. A `title=` replaces the drawn
tooltip with the native one: use that when a control has to say a sentence rather than a name.
**Without an `aria-label` it renders nothing in development** and says why on the console. Classes:
`dag-icon`, `dag-icon--<size>`, `dag-icon--danger`, and `dag-icon--on` for a pressed toggle.

### `Switch`, `Check`, `TextField`

- **`Switch`** (`dag-switch`): an on/off **setting** that takes effect at once. It is a checkbox with
  `role="switch"`, drawn as a track and a knob.
- **`Check`** (`dag-check`): a box ticked **in a list**, such as the calendar's kinds or a quiz's
  right answers, where a row of switches would be loud.
- **`TextField`** (`dag-textfield`): a text or number field. Its unit goes **inside** the box
  (`suffix=`, "32 px"), where it reads as part of the value. `wide` makes it 240px. `ScaledNumber`
  is a `TextField` that stores one unit and shows another.
- A choice from a list is a native `<select>` drawn as `dag-select`.

**A control says its state without a hue** (#666, decision 5.0):

| State | Its means |
|---|---|
| A switch **off** | An outline track (`dag-switch`) with the knob at the left, in slate. |
| A switch **on** | A filled track with the knob at the right, in the `card` colour. The input's box stays 32×18: off and on differ in fill and in the knob's place, so either survives greyscale, colour blindness and a printer. |
| A check **off** | An outline box. |
| A check **on** | A filled box with a tick. |
| A field with **focus** | A **heavier border**, 2px of `ink`, in place of the ring — the field is the thing typed in, and the padding gives back the pixel the border takes so the 30px box and its words do not move. |
| A field **refused** | The same heavy border, and the reason **under** it in heavy `ink` (`dag-textfield__problem`), in the words the hint would have used. The input carries `aria-invalid` and `aria-describedby` pointing at that sentence, and the sentence is `role="alert"`, so a screen reader hears why. Pass it as `problem=`; `TextField` draws the wrapper and the id. |
| A select with **focus** | The one focus ring, like every other control that is pressed rather than typed into. |

In Settings, under 720px, the switch and the tick box keep their drawn size inside a 44×44 hit area.
No control's size changes: `sm` is 24, `md` 30, `touch` 44, the switch 32×18 and the check 16×16.

### What stays a plain `<button>`

These keep a plain `<button>`, and the code says why at each one:

- a row of a list or the sidebar (full width, an ellipsis, the column's hover);
- a menu item (`dag-more__item`, moved by the arrow keys, with its chord at the end);
- the vault switcher (a picker's trigger);
- the wordmark, and the folders and title in the page header (words that go somewhere), and the
  window row's folded tabs on a phone (a picker's trigger);
- the empty board's tiles, which have a key under each name;
- the selection bar's *Move*, *To vault* and *Trash*, which carry their word (#215);
- the dock's *Locked* chip.

The buttons inside the diagram belong to the diagram. Local families such as `dag-prompt__btn` and
`dag-run__button` fold into `Button` one screen at a time.

## The two rows above every page

Every page has exactly two rows above it, **40px each** (`ui.row.bar`, `--dag-ui-row-bar`), at any
number of tabs (#667, decisions 3.2 and 5.0). The height is not scaled with the Text size: the macOS
window's traffic lights are centred on it.

- **The window row** (`dag-windowrow`, `src/ui/tabs/WindowRow.tsx`) holds only the window's things,
  in this order: Back and Forward, the tabs (`dag-doctabs`, drawn from one tab), then at its end the
  two side-panel buttons, *Details* (`data-dag-details-toggle`) and *Assistant*
  (`data-dag-assistant-toggle`), which never move and open the side panel (below). Each is a quiet `sm` `Button` with its words;
  pressed is a fill and `ink` (`aria-pressed`), never a hue. On macOS it is the title bar: the window
  drags by it and every control in it is cut out of the drag region.
- **The page header** (`dag-toolbar`, `data-dag-pageheader`, `src/ui/Toolbar.tsx`) holds only the
  page's things, always in one order: where you are (the folders and the title), the page's views,
  then the page's own controls, Display, the main action (the one filled button) and More.
- **A header never wraps.** It gives things up in a fixed order: the main action shortens to its
  verb, the page's other view controls move into Display, a file's folders drop from its path, and
  only then does the title run out in an ellipsis. The order is `foldHeader` in
  `src/ui/headerFold.ts`, pure arithmetic tested on its own; the header measures each part once and
  says how far it folded as `data-dag-fold` (0 to 3). **A new header part says which step gives it
  up**, or it is one of the controls that never fold above 720px.
- **Under 720px** both rows are 52px and their controls 44px. The tabs fold into the title of the
  tab in front and a count (`data-dag-doctabs-fold`, a menu of the tabs), the panel buttons keep
  their marks and drop their words, the page's views take a row of their own, and the rest of the
  header folds into More.

### Every place on the page header

No page draws a bar of its own under the header (#668 and #680, decisions 3.0, 4.0 and 5.0). Tasks,
the Calendar, the Graph, Quizzes, a practice run and the Trash hand their controls to the one header
through `PageHeader`
(`src/ui/Toolbar.tsx`): the page is given a function and calls it with its parts, so its controls
keep living in its own state and are still drawn in the one row.

- **Display is the one name for view options, on every page.** No page names them *Show*, *Colour*
  or a bare mark. Display is a quiet `sm` `Button` with its mark and its word (`data-dag-display`,
  `DisplayPopover` in `src/ui/HeaderPopover.tsx`), and a card under it holds the options of any kind:
  a switch, a select, a slider. Tasks' Display is its menu (`TasksMenu`), whose rows are all choices;
  Escape there gives the focus back to Display too.
- **Options held back are said on the button, as a number** (`dag-headerpop__held`): what the card
  holds is out of sight, so the button says it is doing something. A number and the `ink` word, never
  a hue or a dot.
- **A popover is a non-modal dialog** (`dag-headerpop__card`, `role="dialog"`): opening it puts the
  focus on its first control, Escape shuts it and gives the focus back to its button once nothing
  inside has taken the key, and a press outside shuts it. A menu opened from inside the card does not.
  It hangs from its button, right-aligned; under 720px it hangs from the whole header inside the
  16px gutters, since a button in the middle of a phone's line would put half of it off the screen.
- **A field the page filters by is the header's own control** (the Graph's *Find a file*, the
  Trash's and Quizzes' filters), except on Tasks, where the field, the tag and the fields in use are
  behind **Filter** (`FilterPopover`, `data-dag-tasks-filters`): decision 3.2's accepted cost.
- **A page's other actions keep their place in the order**, before Display: the Calendar's range,
  its two steps and Today (in the title's place, *The Calendar's frame*); the Trash's *Empty trash*; a run's count, *About* and way out.

`npm run check:design` holds the names: no control in `src/` is worded *Show*, *Colour by* or
*Colour and filter*, every page above passes its header a `PageHeader`, none of them (a quiz's form
among them) draws the bar it had, and every run in the app is handed the header.

### The Calendar's frame

The Calendar is the one page whose title is not a name but **the range it shows** (#741, decisions
C3.0, C4.0 and C4.3). Its frame is the header, the plan's side and Display; what a day, a week or a
month draws inside it is each range's own.

- **Three ranges, Day, Week and Month, and nothing else** (`VIEWS` in `src/calendar/model.ts`). There
  is no row view and no count of days. The calendar opens on this week; the range last used is this
  browser's, and an older Rows or Days it remembered opens the week (`viewOf`).
- **The range stands where a page's name stands**: the Calendar hands the header `where`, not a
  title, and the words are the range (*Fri 4 Dec*, *30 Nov to 6 Dec*, *December 2026*, the year said
  only when it is not this one), then its two arrows and Today (`RangePlace` in
  `src/ui/CalendarFrame.tsx`). The words open **a month to jump to** (`dag-cal-jump`), a non-modal
  dialog like a popover: the range's days marked, today ringed, the arrow keys walk the days and Enter
  takes the page there. There is no small month anywhere else.
- **How the week is going** comes after the switch (`dag-cal-going`): *5 of 9 done* in words, and a
  bar that only repeats them. The count is `weekPlan`'s, the one *This week* in Tasks counts, so the
  two never disagree. It is the header's `others` part, so it folds into Display before New event goes.
- **The plan's side** (`dag-calside`, 240px, at the left of a day or a week, none beside a month): this
  week's tasks with a week and no day yet, then *Pull from Todo* with how many wait, then **next week**
  at its foot, with its count of tasks and what is fixed in it, which opens next week. Its rows are
  `paper` and take the focus ring inside their edge.
- **Display holds each range's layout and what is shown**: for a week and for a day a switch, *List*
  or *Hours* (`data-dag-calendar-layout-choice`, the segmented control the range switch is), each range
  remembering its own in this browser; then the kinds, **each other calendar by name with when it was
  last read**, the project and the tag, and *Add a calendar…*. Turning an other calendar off hides its
  events and nothing else, and is this browser's choice. A month has one layout.
- **Under 720px the range is a menu** (`dag-calendar__range`, a `select`) and **the side is a sheet**
  opened from the header's *Plan* button (`dag-calside--sheet`); every control there is 44px.

`npm run check:design` holds the closed parts: the ranges are exactly Day, Week and Month, the
Calendar hands the header `where` and draws the side and its sheet, and no small month is left in
`src/`.

### Hours

The second layout of a week and a day (#743, decisions C3.2, C4.0, C4.1 and C4.2), drawn by
`CalendarHours` (`dag-cal-hrs`) and placed by `src/calendar/hours.ts`.

- **The hours drawn are the hours the range needs**: from its first event to its last, in whole hours
  and **never less than 09:00 to 18:00** (`HOURS_AT_LEAST`), **fitted to the window. The grid does
  not scroll and has no setting**: an hour is as tall as its share of what the window leaves.
- **A strip above** holds each day's marks and picked tasks, in lines, a mark over several days one
  bar across them; past `STRIP_LINES` lines a day says how many more it holds, which opens it. In a
  day the strip is the marks alone, and none is no strip.
- **Two events that overlap are drawn one over the other, the later one set in**
  (`--depth`, `--inset`), so both names stay readable. Where two start closer than one line of a name,
  they stand side by side instead. A block's words run over as many lines as nothing covers. A block
  too narrow for its hour and its name on one line gives the line to the name — where it stands says
  when — and the hour is still read to a screen reader and said in the tooltip.
- **The line of now is on today only** (`dag-cal-hrs__now`), in `ink`, and only while the clock is
  inside the hours drawn.
- **Told by shape and weight, never a hue** (C6.0's colours are the calendar's colour issue): a mark
  is outlined and says its kind in a word, *Overdue* the one heavy word; a task keeps its state mark;
  an event of the vault is a grey block with a `slate` edge, **one that is over is quiet** (a lighter
  block, an outline edge, `slate` words), and **one from another calendar is dashed and quiet**.
- **Today is a filled disc** on its number, a past day's heading is quiet, and **a heading opens its
  day**.
- **In a day, the side adds what was picked for it** above the week's: the tasks, a finished one
  keeping its row and losing its weight, and how many notes were made, a press that lists them. So the
  page is only time, and **an event shows its place** after its name when it has the room.
- **Under 720px a week in hours is one day in hours**: the week's seven days stand above, 52px tall,
  the shown one tinted with a bar under it, and a press shows another.

`npm run check:design` holds it: a week and a day offer *List* and *Hours*, the hours are never less
than 09:00 to 18:00, the Calendar draws `CalendarHours`, and no rule of `dag-cal-hrs`'s grid
scrolls.

### The month

**In a month, days hold what is fixed and a week says what it holds** (#744, decisions C3.3 and
C4.0). Drawn by `src/ui/CalendarMonth.tsx` and placed by `src/calendar/month.ts`.

- **A day holds its marks and its events, three lines (`MONTH_LINES`) and then *N more*** (`dag-cal-more`),
  which opens that day; so does the day's number. **No task is drawn on the day it is picked for**: it
  is in its week's count. No note is a line of a day.
- **Each week's row begins with the week itself** (`dag-cal-weekof`): *This week* or its days, then how
  it is going — the bar and *5 of 9 done* for this week and the past, *4 tasks* or *No tasks yet* for
  one to come. The count is `weekPlan`'s, over the whole vault, as the header's is. The whole cell is
  one button, which opens the week; its background is `paper100`.
- **A thing that covers more than one day is one band**, and one that crosses a week's end goes on in
  the next row, square where it is cut.
- **Told by shape and weight, never by a hue**: a timed event is its time and its title; an event that
  is all day is a `paper200` band; a **mark** — a deadline, a start, a milestone, a target — is
  outlined (`data-mark`), a task's date saying *Due*, *Overdue* or *Starts* before its title
  (`dag-cal-month__word`), a project's saying the project; another calendar's is dashed and quiet. *Overdue*
  is the only heavy word. An event that is over is quiet (`data-over`).
- **Today is a filled disc on its number** (`dag-cal-day__num`): `ink` with `paper` figures.
- **Under 720px a day is its number and a sign for each thing it holds, three at most: a dot an event,
  a square a mark** (`data-sign`). Under the grid is the chosen day: its heading, which opens it; its
  list, where every name wraps and is read in full; how many notes were made on it, which opens their
  list; and **its week in one line** (`dag-cal-dots__week`), which opens the week.

`npm run check:design` holds the closed parts: a day's lines are three, a month draws no task on the
day it is picked for, the Calendar draws the week's cell and the phone's month, and today's number and
the two signs are styled as above.

## The side panel

**One side panel, one tenant at a time** (#669, decisions 3.1 and 2.4): `dag-sidepanel`
(`data-dag-sidepanel`, `src/ui/SidePanel.tsx`) is the window's one column at the right, under the
window row and beside the page, holding **Details or the Assistant**, never both. **Never more than
one panel is docked on the right**: a new right-hand column is a tenant of this one, not a sibling of
it, and anything else that floats over a page (the library, a card) is not docked.

- **Each tenant is opened by its button at the end of the window row**, which never moves. Pressing
  the open one's button closes the panel; pressing the other swaps the tenant. Any other way in — a
  double-click on an item, `space A`, `Ctrl/⌘+Shift+\` or `Ctrl/⌘+J` — swaps the same way; the rule is one function,
  `src/ui/sidePanelRule.ts`.
- **One width for both, 360px** by default (`--sidepanel-w`, `src/ui/sidePanelWidth.ts`, 320 to
  720 and never more than half the window): switching tenants never moves the page, and at 1440px
  with the sidebar at 272 the page keeps 808. The frame owns the width, the left edge that drags it
  (`data-dag-sidepanel-grip`, a focusable separator) and the `outline` border; a tenant only fills
  it, on `paper`.
- **Details is the page's, drawn by the window** (what it holds is *Details*, below): a page draws its Details into the panel through
  `DetailsSlot` (`src/ui/details.ts`), a portal, and says whether it is open with `useDetailsPanel`.
- **The Assistant's conversation lives above the panel** (`src/assistant/panelState.ts`), so closing
  it, or Details taking the column, never loses the chat. It has no row in the sidebar; its full page
  is the panel's *Open in Assistant*.
- **Where it is drawn is *What gives way*'s** (below): docked beside the page, a drawer over it, or
  under 720px a sheet over the whole window, closed from its own head or by Escape. A drag of its edge
  stops where the page keeps its floor beside the docked sidebar. **Docked, Escape never closes it**;
  its button, `Ctrl/⌘+Shift+\` or `Ctrl/⌘+J` does (*The keys every page shares*).

## What gives way

**The page has a floor of 560px** (#671, decision 3.4). When the window cannot give it that beside
what is open, the regions give way in a fixed order and come back in the reverse order when there is
room, by themselves:

| Step | When (at the working sizes) | What happens |
|---|---|---|
| Everything docks | the page keeps 560px beside the sidebar and the panel (1192px and up) | the sidebar, the page and the side panel side by side |
| **The sidebar steps aside** | under 1192px with the panel open, under 792px alone | the column leaves; its toggle and a hover still show it over the page, and the window row keeps the toggle's slot |
| **The panel becomes a drawer** | under 920px | the same column over the page's right edge (`data-dag-sidepanel-at`), lifted on `--dag-ui-elevation-overlay`; Escape from inside it, or a press on the page, closes it |
| **Both are sheets** | under 720px | each is a sheet over the whole window, the tabs fold into the title and a count, and controls grow to 44px |

- **The steps are measured, not fixed**: each is the floor plus the regions' widths as they are drawn,
  so a sidebar or a panel somebody dragged wider moves them. The rule is one pure function,
  `giveWay` in `src/ui/giveWay.ts`, tested at every width from 320 to 1920px; `Shell` reads its answer
  and nothing else asks the window's width. The one breakpoint a stylesheet may ask about is the
  phone's, `(max-width: 719px)`.
- **Stepping aside is not closing.** The sidebar's preference and the panel's tenant are never
  written by the rule: a column that stepped aside docks again when the window widens or the panel
  shuts. A grip stops where the page keeps its floor, so letting go never makes the other region step
  aside.
- **The canvas moves once per step**: a drawer and a column shown over the page take none of its
  width, so a board's canvas box changes when a region steps aside or comes back, not while one is
  dragged over it. The floating bars (the dock, the zoom cluster) stand in the part a drawer leaves
  in view: `--canvas-w` is the canvas less the drawer's overlap.

## Details

**Details is the one home for properties** (#670, decisions 3.0, 2.3 and 5.0). Whatever a thing
says about itself that a person can change — a task's status, a project's state, an event's times,
a note's tags, a board's layout, a selected item's label — is changed in Details, and only there or
on the thing itself. **Settings holds no document's properties**: it says how the app behaves, and
has no tab for one file (the board's *Layout* left it for here).

- **The selected thing first, then the file.** On a board, the item picked is on top (the item's
  panel, `dag-inspector`), and the board's own properties under it, under the board's title. On a
  note, its kind's section — *Task*, *Project* or *Event* — is on top, and the file's (tags, what
  links here) under it. Details follows the selection while it is open; with nothing selected it
  shows the file alone.
- **A property is one line**, `PropLine` (`src/ui/PropLine.tsx`, `dag-propline`), **32px**
  (`--chrome-row-prop`), its words' height beyond that: the name quiet on the left
  (`dag-propline__name`, in `dag-voice-fact`), the value on the right (`dag-propline__value`). A
  value is changed where it is: a menu's value is pressed (`PropPress`, `dag-propline__press`, with
  its chevron), a typed one is a field that is quiet until hovered or focused
  (`dag-propline__field`), and a value that is not set says so (`dag-propline__none`). Why a value
  was refused, or what it needs, is said under the line (`dag-propline__said`), pointed at by the
  field's `aria-describedby`.
- **The same parts everywhere**: the column is `DetailsColumn` (`dag-details`), each part a
  `PropSection` (`dag-details__section`) under its label (`dag-details__label`, in
  `dag-voice-label`). A part of Details does not draw a grid of labels of its own.
- **No new way to write.** Every value writes through the writer it had before: a board through
  `Editor.setMeta` and the panel's ops (`/__board/patch`), a note through its one save
  (`/__board/put`). Each write carries the file's sha1 `base`, and a 409 is answered as that writer
  answers it — the board's ops are put on the new text, a note's change is merged with `merge3` —
  so another writer's change is kept.
- **Details holds every property; the property line under a note's title holds the key few**, and
  stays while Details is open (*The property line*, below): the two open the same menus and write
  through the same writer.

`scripts/check-design.mjs` holds it: every part of Details is drawn as `PropLine`s, the line reads
`--chrome-row-prop`, and Settings has no tab for one document's properties.

## The property line

**A file's key properties are one line of quiet words under its title** (#679, decisions 4.2 and
5.3), so the page says what it is at a glance, at every width: `FileLine` in `src/ui/FileLine.tsx`,
`dag-fileline`. A task's line is its status with the state mark in front, its priority, its project
and its due date; a project's its state, its target date and how far along it is; an event's when,
where and how it repeats; then the file's tags, each a word. *To do · High · Launch · Due Fri 4 Dec
· writing*. Details holds the rest, and the line is drawn whether Details is open or not.

- **Words at 12px, a dot between them** (`dag-fileline__item`; the dot is the style's `::after`, only
  between two words, so a wrapped line ends on a dot and the next begins with a word). It is one line
  in the reading column and **wraps like a sentence** where there is less room. No chips and no
  label-and-value table (both rejected at 5.3): a pill means a tag elsewhere, and a table repeats
  Details.
- **Each word is a control** (`LineWord`, `dag-fileline__word`, a `<button>`): `ink`, the lightest
  fill under the pointer and while its menu is open, the one focus ring, and Enter or Space opens it.
  A property chosen from a list opens the menu Details opens for it (`TasksMenu`, from
  `src/ui/taskMenus.tsx`); one that is typed — an event's time and place, a file's tags — opens a
  card under its word (`LineCard`, `dag-fileline__card`) holding the very controls Details draws.
  Escape gives the focus back to the word, and so does a pick made from the keyboard.
- **A property not set is its name, quiet** (`data-unset`, `slate`: *Priority*, *Due date*, *Add
  tag*), so it can be set from the line. **A property that needs the person is heavy** (`data-needs`):
  *Overdue, Tue 1 Dec*, *Waiting for you*. Nothing else on the line is. A word nothing on the page
  changes is a fact (`dag-fileline__fact`: how an event repeats).
- **Under 720px every word is 44px tall** (`--dag-ui-control-touch`), and a card is the column's
  width.
- **No new way to write**: a word hands its change to the note's one save — the frontmatter's line for
  that property, through the one-span writer Details uses, with the file's sha1 `base` and the merge a
  409 gets. Nothing else in the file changes (`test/file-line.test.ts`, a CRLF file too).

`npm run check:design` holds it: a note's page draws a `FileLine` whatever Details does, and none of
the bars or the line of pills it had; a word has a fill under the pointer and the focus ring, no
border, and the strong weight only where it needs the person; the dot is the style's; and under
720px a word is 44px.

## A document's pages, at the foot

A document's own pages — a board's pages, a table's tabs — are a **32px foot** at the bottom of the
page (#672, decision 3.3 of the design refresh): `dag-pagefoot`, `src/ui/PageFoot.tsx`. They are
**plain words, never tabs**: the current page is the heavy one with a 2px rule under it, the others
are regular and quiet (`slate`), and *Add page* is a word at the end. Nothing around a word — no
box, no border, no fill — because the window row's tabs are boxes, and a second strip of boxes read
as the same thing (F4). Weight and the rule carry the mark with the colour taken out; that is the
test, not the hue.

**A document with one page draws no foot**, and its canvas or grid gains the 32px. Its second page
is made from the page header's More — *Add a page*, or a table's *Add a tab* — and once there are
two the foot's own *Add page* does it. **Parts of a document are at the foot; ways of looking at
one are a switch in the header** (Open, Done, All; Month, Week), never the foot.

**A page is renamed and removed from its own menu** — a right-click, Shift+F10 or the context-menu
key on its word — so no `×` sits in the foot. Double-click or F2 starts its name in place, and a
drag or Shift and an arrow reorders the pages, one write and one undo entry. Under 720px the foot is
45px: 44 for a finger's target plus its rule. The page's problem count stays a badge beside its
name, the one filled mark in the foot.

## A table, an attachment and the Assistant page

**The same parts, nothing new** (#680, decisions 2.4 and 5.0): the page header, the state form, the
list row and the side panel. None of the three draws a bar of its own under the header.

- **A table** (`dag-tablepage`, `src/ui/table/TablePage.tsx`) is the grid, full width, with its tabs
  at the foot. The header holds the backlinks, Export, **Display** and **New row**, its main action,
  which adds the row the grid's own button adds. Display holds the tab's sort and its filter, each
  under a label in the label voice (`dag-tablepage__option`), and their number is said on the button.
  *Undo*, *Redo* and *Import CSV* are rows of More. How many rows show, and either why a write was
  refused or how many problems the file has, are words above the grid in the fact voice
  (`dag-tablepage__facts`): no rule under them and no fill, because they are not a bar. A table with
  no tab says so in the state form, and a locked one draws no *New row*.
- **An attachment** (`dag-file`) is its name, what it is and the file, in the reading column
  (`dag-file__head`, `dag-file__body`). Its header holds the backlinks and More. A file that has gone
  says so in the state form. A PDF keeps its viewer's page and zoom controls (`dag-pdf__bar`) over its
  pages, inside the column: they are the file's, not the page's.
- **The Assistant as a page** (`dag-assistant`, `src/assistant/Page.tsx`) is the conversation in the
  reading column with the field at its foot. The header says the conversation's name, which is renamed
  there (a double-click, or *Rename* in More; a chat is no file of the vault, so the lock leaves it),
  then **Chats** and **New chat**, its main action. Chats is a popover (`ListPopover`,
  `data-dag-chat-chats`) of the past ones, a day at a time, as `ListRow`s (`dag-assistant__row`);
  picking one shuts it. *Delete the chat* is in More and asks first, in a dialog (`dag-chat-sure`).
  With no chat yet the column is one sentence in the state form over the same field.
- **What a chat changed is that page's Details** (`dag-chat-changes`, `src/assistant/Changes.tsx`), in
  the side panel: open by itself over 1100px, and from the window row's button below that. The
  Assistant panel beside other pages is as it was.

`npm run check:design` holds that the table and the Assistant page draw the one header and neither of
the bars they had, and that the attachment and the conversation read the reading column.

## States

**One form says every state** (#665, decisions 5.0 and 5.4): a heading that says the state, one
sentence, and at most two actions, at the top of the page's reading column where its content would
begin. No picture and no centred card. It is `StateForm` in `src/ui/StateForm.tsx`: `dag-state`,
`dag-state__title` (the `dag-voice-title` voice), `dag-state__sentence` (body text in `slate`) and
`dag-state__acts` (the chrome's `Button`s, the first filled). A failed file is a page that keeps its
tab; a lost server takes the page; a list with nothing in it says so where its rows would begin. A
state's own `h1` is the page's one title; a state inside a page that already has one is an `h2`.

**Loading is quiet, then a line.** The page's frame draws at once and its body stays blank for
`LOADING_BEAT_MS` (400 ms, beside `TOOLTIP_DELAY_MS` in `src/ui/tooltipPlace.ts`), then one quiet
line says what is being read (`LoadingLine` in a page, `PageLoading` for the whole body, class
`dag-state__loading`). On a fast disk nothing draws at all. There is no spinner in the middle of a
page and no skeleton row. Work with a length shows a count and a bar (`Progress`, `dag-progress`,
`dag-progress__bar`, `dag-progress__fill`); a working control says what it is doing in its own words
and holds its width. `prefers-reduced-motion` stops anything that moves, as it does everywhere.

## Home

**Home is one reading column** (#675, decisions 2.1, 4.1 and 4.4 of the design refresh): `Home` in
`src/ui/Home.tsx`, what it shows worked out in `src/ui/homeLists.ts`, drawn by `dag-home` in
`src/styles/chrome/05-empty-and-errors.css`. The column is the one every text page shares,
`--chrome-column` (650px), centred and the same at 1440, 1024 and 390px; there is no second layout
for a narrow window and no second column for a wide one.

- **Headed by the date** (`dag-home__date`, the title voice), the day in the vault's time zone, said
  in the person's locale. The page header says *Home* and nothing more.
- **Four sections, in this order, each drawn only when it has a row**: Today (what is overdue and
  due, and today's events), Continue (what this browser opened last, then what was made since),
  Practise (the quizzes with questions in Mistakes) and Start. A section is a label in the label
  voice (`dag-home__label`) over `ListRow`s (`dag-home__row`). **An empty section is never drawn**,
  not even as a heading with a line under it: a vault of boards and nothing else is Continue and
  Start.
- **A row's name is its one control and covers the row** (`dag-home__open`, which is also the row's
  `dag-listrow__main`), so a press anywhere opens it and the keyboard's focus draws the row's ring.
  An overdue task is the *needs you* state, said in words (*Overdue, Tue 1 Dec*).
- **Start is buttons**, the chrome's `Button` (`dag-home__starts`), and *From a template* when the
  vault has templates. **In an empty vault Start grows**: under the state form's heading (*This vault
  is empty*), every kind of file is a row with one line on what it is for, then the two ways a vault
  fills without the app writing anything — another folder, and an agent. There are no example files
  and no checklist, and nothing is written until the person makes something.
- `npm run check:design` holds the column: no rule in the chrome types `650px` but `--chrome-column`'s
  own, and every page named here, under *Quizzes, a quiz and a practice run* and under *A note's
  page* reads it.

## A note's page

**A note, a task, a project and an event read the reading column** (#679, decision 4.0): they are one
page, a note's (`NoteView`), and its column is `dag-note-view__page`, `--chrome-column` wide and
centred in what the page has, at 1440, 1024 and 390px alike. **The column is the text's measure**:
the title, the property line and the words of the text start and end on its edges. The gutter the
editor keeps beside its blocks for their handles (54px, 20px under 720px, `--chrome-note-gutter`) is
outside it, as the page's padding, so the page's box is `content-box`. The read-only page (`?view=1`,
`?snapshot=1`) is the same column: its title and its lines (`dag-note-title--read`,
`dag-taskbar--read`) and the article under them. None of them sets a text width of its own.

## Quizzes, a quiz and a practice run

**Each is the page header over a list or a text in the reading column** (#680, decision 5.0): nothing
new, the parts above put together.

- **Quizzes** (`dag-quizzes`, `src/ui/quiz/Gallery.tsx`): the header holds the filter field and *New
  quiz*, its main action, which asks the title in a dialog (`NewQuizDialog`) and writes nothing until
  there is one. The folder is a view option, so it is in **Display**. The body is `ListRow`s
  (`dag-quizzes__row`) in the column (`dag-quizzes__column`): Mistakes first, the chosen folder's run
  under it, then each quiz, its title the row's one control and covering it (`dag-quizzes__open`),
  its folder and counts the facts, *Practice* a quiet `Button` at its end. A vault with no quiz says
  *No quizzes yet* in the state form, with *New quiz*.
- **A quiz**: *Practice* is the page's main action, and the form, a question a block, is in the
  column. A quiz with no question says *No questions yet* in the state form, over the four kinds as
  tiles; choosing one writes the first question, its prompt ready to type.
- **A practice run** (`dag-run--page`) is one question in the column and nothing else. The header
  holds where it is (*Question 2 of 5*, `dag-run__where`), **About** (`AboutPopover`, the quiz's
  description) and the one way out (`dag-run__leave`); the quiz's exports are in More, not on a button.
  A question from one of several quizzes, and a
  flashcard, are said above it in the fact voice (`dag-run__source`). A read-only page (`?view=1`)
  has no app header and keeps the run's own head and the description beside the question.

## Overlays and layers

Every layer above the page is a `ui.layer.*` token. A component's own stacking (1 to 9: a selected
item over its siblings, a grip over its column) stays local and literal.

| Layer | Token | Value | What is on it |
|---|---|---|---|
| Chrome | `--dag-ui-layer-chrome` | 10 | Bars and docks over the canvas |
| Popover | `--dag-ui-layer-popover` | 20 | Menus and popovers |
| Modal | `--dag-ui-layer-modal` | 30 | Every `Dialog` and its scrim (`color.scrim`); the sidebar sheet; the flashcards scrim |
| Toast | `--dag-ui-layer-toast` | 40 | The toast stack, **above a dialog** |
| Tooltip | `--dag-ui-layer-tooltip` | 50 | Tooltips, above everything |

**What ships.** Every menu and popover, the leader-key overlay, the floating sidebar and the
drag chip are on `popover`; every dialog, scrim and sheet on `modal`; the toast stack on `toast`; a
tooltip and the sidebar's drag ghost on `tooltip`; the dock, zoom cluster and selection bar on
`chrome`. `check-literals.mjs` counts `z-index` and `box-shadow` literals in `chrome.css` at zero.
Four spots are written as an offset on purpose: the model picker's popover is portalled to
`<body>` from inside Settings, so it is `modal + 1`; the welcome and file-problem layers cover the
dock and sit under the floating sidebar, so they are `chrome + 1`; the library's tray opens from
the dock and from the welcome, so it is `chrome + 2`. A new overlay reads its layer and never types
a number.

### Toast

`Toast` in `src/ui/Toast.tsx` is the app's one notice. It shows an icon, **one line** of message,
its actions (`Button`s) and a × (`IconButton`, `data-dag-toast-dismiss`). The stack (`dag-toasts`,
`ToastHost` in `Shell`) sits at the bottom centre of the page, right of a docked sidebar and above a
board's dock. It draws at most three toasts; a fourth waits under them.

- `tone`: plain (`slate` mark), `accent` (a question), `danger` (a failure: `role="alert"`).
- The line never wraps. A name in it is a `ToastName`, which shortens in its **middle** so the
  extension stays visible, with the whole name as its title.
- With a `timeout`, a toast leaves on its own, but **never while the pointer or the focus is on
  it**. Without one it stays for as long as what it says is still true: a failure, a question.
- A toast is told, not asked: it never takes the focus. Settings' reset toast is drawn `inline`
  inside the modal, where the focus trap can reach it.
- Under 720px it spans the window, and its actions take their own row.

### Dialog

`Dialog` in `src/ui/Dialog.tsx` is the one modal frame. Settings, Feedback, find and run and the logs
question's *What's sent* use it. It is a portal on `<body>` on `--dag-ui-layer-modal` with one
scrim, painted in `--dag-color-scrim`. **A surface that dims the page reads that role**, never
`color.shadow` or a mix of `ink`. Tab and Shift+Tab stay inside it. Escape and a press on the scrim
close it, unless the caller is busy. Every key aimed at it stops at its edge. **Everything behind it is `inert`**, except the
toast stack. A dialog's corner is `--dag-ui-radius-dialog` and its shadow
`--dag-ui-elevation-modal`. Its head has an `IconButton` to close or go back, and its foot has
`Button`s with at most one `primary`. Feedback and the logs question are built this way. Settings
still draws its own head buttons with a bare `dag-icon` (#186).

Three surfaces predate the frame. The flashcards dialog has its own scrim, painted in
`color.scrim`. The shortcuts sheet (`dag-shortcuts__scrim`) and the rewrite dialog
(`data-dag-rewrite-dialog`) each lay a sheet that takes the press outside and dims nothing.

### Find and run

**One field finds and runs** (#676, decision 2.2): `FindRun` in `src/ui/FindRun.tsx`, a `Dialog`
(`dag-find`, `data-dag-find`). It is the only surface the sidebar's *Search* row, `Ctrl/⌘+K` and `space O` open.

- **Three groups, in this order, each under a label in the label voice** (`dag-voice-label`): *Files
  and places*, *Commands*, *In the text*. A group with nothing in it is not drawn; a label is never a
  heading with nothing under it.
- **Its last row opens Search** (`data-dag-find-search`), with what was typed, below a hairline in
  `outlineSoft`: the one door to everything the field does not show.
- **Nothing typed shows the recent files** (*Recent*), never the vault as a tree: the tree is the
  sidebar's.
- **Every row is a list row** (`ListRow`, *A list row* above), its name the button
  (`dag-listrow__main`), so a row's states and **its one ring** are the list row's and nothing in the
  field draws its own. A command's chord is a keycap at the row's end; a command that cannot run is
  `refused`, in words.
- **It sits near the top of the window, not in its middle**: the card grows and shrinks with every
  key, and the field being typed into must not move.
- **Every command is one the app already has**, published by where it lives (`src/ui/commands.ts`):
  a page's `⋯`, a board's leader, the shell. A new command is added there, never to the field.

`npm run check:design` holds the order of the three labels, the last row after them, and that the
field draws its rows with `ListRow` and no other row class.

### Search, a page

**Search is a page in a tab** (#677, decisions 2.2 and 4.0): `SearchPage` in
`src/ui/SearchPage.tsx`, opened by find and run's last row with the words carried over
(`?search=`). It is not a dialog: no scrim, no ceiling, and it stays in its tab beside a file.

- **Its header is the page header's** (`Toolbar`): where you are (*Search*), then the query in a
  field, then the switch by kind. The switch hides rows of one kind and **never re-ranks** them;
  the server matches and ranks (`GET /__board/search`), and the page draws its order.
- **Its results are one list, grouped by the file**: the file is a group heading with its name in
  the label voice (`dag-voice-label`), and each passage is a `ListRow` (`dag-search__row`) whose
  name is the button, so the one ring is the row's. A file that matched by name and in its text is
  its passage group, listed once; a file that matched by name only is under *Names* at the end.
- **A result opens its file at the passage** — the item on a board, the block in a note — as a
  search result always did. The tab says the query (*Search: export*); typing replaces the entry,
  and opening a result makes one, so Back returns to the page with its query.

`npm run check:design` holds that the page's results are `ListRow`s, that a file's group heading is
in the label voice, that the page is not a `Dialog`, and that the tab model names the search place
and says its query.

### Popover and menu

A popover opens from a control, stays attached to it, and closes on a press outside or on Escape.
The dock's `⋯` takes Escape in the capture phase and stops it, so the innermost thing closes
first; a new popover does the same. Menus are
`role="menu"` and their rows are moved by the arrow keys. A popover is a `card` surface with an
`outline` border, `--dag-ui-radius-surface` corners and `--dag-ui-elevation-overlay`.

### The dock's tray

The component library (`src/edit/Library.tsx`, `.dag-library`) is a tray that rises from the
board's dock (#673). It is not a side panel and not a popover:

- **It floats over the canvas and takes no width from it.** A `card` surface with an `outline`
  border, `--dag-ui-radius-surface` corners and `--dag-ui-elevation-overlay`, centred on the drawing,
  never wider than the canvas, with a body that scrolls.
- **It stands clear of the bars.** Its foot is measured from the higher of the dock and the zoom
  cluster (`src/ui/bottomBars.ts`), so it covers neither.
- **It closes when its job is done**: a component placed, Escape, its ×, the dock's button or
  `space L`. A press on the board does not close it.
- **It steps aside for a drag that leaves it** (`data-dag-library-aside`), so what lies under it
  takes the drop.
- **One Escape, one thing**: the dock's `⋯`, Settings or the shortcut sheet; then the words in the
  search; then the tray; then what is selected on the board — the window's one order
  (*The keys every page shares*).
- **Focus**: a tray a person asked for puts the caret in its search, except under a coarse pointer;
  one remembered from the last visit, or shown by a save, takes nothing. Closing it gives the focus
  back to what opened it, and a placement gives it to the board.

### Tooltip

`Tooltip` in `src/ui/Tooltip.tsx` is drawn rather than native, because the native `title` does not
appear reliably in the desktop app on macOS. It shows after 400ms on hover or focus
(`TOOLTIP_DELAY_MS`), hides on press, blur or Escape — any Escape, wherever the focus is, and that
press does nothing else — and only one is shown at a time. It says the
control's name, then the chord in parentheses. It is a `card` bubble with `ink` text, on
`--dag-ui-layer-tooltip`: above a dialog, a sheet, a toast and the board.

## Focus

- **Only `:focus-visible` draws a ring.** A mouse press does not show one.
- **There is one ring** (#199): a gap of `ui.focus.offset` (2px) in `card`, then
  `ui.focus.width` (2px) of `accent`, drawn as a `box-shadow` from `--focus-ring` so it never
  changes a control's size and is never clipped by an `overflow`. `--focus-ring-inset` is the same
  band inside the box, for a row, a tab or a menu item, whose neighbours would cover the outer half.
  Both are composed in `chrome.css` from the theme's `ui.focus` tokens.
- **A field's border also turns `accent`** under the ring (`dag-select`, `dag-textfield`,
  `dag-button`), so the box and the ring say the same thing.
- **A control added to the shell gets the ring without asking**: one `:where()` rule at no
  specificity gives every button, link and field in the toolbar, sidebar, page foot, dock, zoom bar
  and the dock's tray the ring, so none arrives wearing the browser's own outline. `e2e/focus-ring.spec.ts` tabs
  through the shell and fails on a stop with no ring.
- **Shell toggles do not take the focus on a press** (`onMouseDown` is `preventDefault`), so the
  board keeps its keys. This applies to the sidebar toggle, Unlock and the dock. Tab and Enter
  still reach them.
- **A dialog traps the focus. A toast never takes it.** The frame does not put the focus back when
  a dialog closes; the caller does, where it matters.
- A control blocked by the read-only lock keeps its press and the same ring, over its dimmed face
  (`data-dag-readonly-blocked`).

## The keys every page shares

**The board keeps its leader; the app's keys are chords** (#681, decisions 6.0, 6.2 and 6.3). `space`
then a letter is the board's vocabulary for making and arranging, unchanged, and `space O` still
opens find and run there. Everything that is the app's has a chord with a modifier, which works on
every page and while the caret is in a note. **One table holds them**, `APP_CHORDS` in
`src/ui/appKeys.ts`: the window's handler (`src/ui/useAppKeys.ts`) matches it, and every place that
prints one reads it — the sidebar's field, find and run's commands, the tooltips and the shortcuts
sheet. A chord is never typed into a label.

| Chord | What it does |
|---|---|
| `Ctrl/⌘+K` | Find and run. **In a note with text selected it makes the selection a link**; with nothing selected it opens the field |
| `Ctrl/⌘+Shift+\` | Shows or hides Details |
| `Ctrl/⌘+J` | Shows or hides the Assistant |
| `Ctrl/⌘+\` | The sidebar, as before |
| `Ctrl/⌘+,` | Settings, as before; the tab keys stay as they are |
| `F6`, `Shift+F6` | The next region of the window, and the one before |

- **The page takes the chord from the browser** where it has the focus (`preventDefault`, in the
  capture phase): `Ctrl+K` is Firefox's search bar, `Ctrl+J` Chrome's downloads, `F6` the address
  bar. While a dialog is up the chords do nothing, and `F6` is the browser's again.
- **`F6` walks the regions in reading order**: sidebar, window row, page header, page, side panel
  (`REGIONS` in `src/ui/regions.ts`). It lands on the region's current thing — the open file's row,
  the tab in front, the board, the note's text, the Assistant's field — or its first control, and
  the focus ring shows where. A closed region is skipped; a sheet over the window is the only region
  while it is up.
- **Escape closes one thing at a time, innermost first** (`ESCAPE_ORDER` in `src/ui/escape.ts`): a
  menu, popover or tooltip; find and run or a dialog; the dock's tray; the side panel when it is a
  drawer; then what is selected. **A docked side panel is not closed by Escape.** A sheet over the
  window closes from wherever the focus is; the drawer over the page's edge (*What gives way*) only
  from inside it, since the page beside it is in view. Each thing still closes itself; a handler for a layer further out asks `escapeLayer` which layer the press is for,
  and lets it go by unless the answer is its own.

`npm run check:design` holds this table to `APP_CHORDS`, and the two orders here to `REGIONS` and
`ESCAPE_ORDER`; `test/app-keys.test.ts` holds the orders themselves.

## Motion

- **Durations**: `--dag-ui-motion-fast` (120ms) for a hover, a fade or a small move;
  `--dag-ui-motion-base` (160ms) for something arriving, such as a toast rising or a panel opening.
  There is one easing, `--dag-ui-motion-ease` (`cubic-bezier(0.2, 0, 0, 1)`).
- Motion says that something **arrived or answered**: a toast rises, the sidebar slides in, the
  *Read only* pill shakes once when a write is refused. Nothing loops except a spinner while work is
  in flight.
- **Reduced motion turns movement off.** One `prefers-reduced-motion` block, the last rule in
  `chrome.css`, zeroes both duration tokens and stops the three spinners (#206), so everything that
  reads the tokens stops with it; the toast's rise, the shake and the saved tick keep their own rule.
  `e2e/motion.spec.ts` reads the computed durations both ways.
- **What ships.** Every `transition` reads the tokens since #206's motion step. Five rules still
  type a time, each a period rather than a duration: the three spinners (0.9 to 1.2s), the saved
  tick's fade (1.5s) and the *Read only* pill's shake (0.32s).

## Icons

- **The chrome's glyphs are Lucide** (`lucide-react`), stroke width 2 with round caps and joins:
  - 14px inside a button, a row or a toast's action;
  - 16px in the dock, the top bar, and as a toast's or dialog's mark;
  - 12px inside a chip.
- A glyph is `aria-hidden`. Its name is on the control (`IconButton`'s `aria-label`), never on the
  `<svg>`.
- At rest a glyph is `slate`. It takes `ink` on hover, `accent` when it marks the current or
  promoted thing (`dag-icon--accent`), and `dangerText` in a danger control.
- **An icon-only control is an `IconButton`**, so it has a name and a tooltip. A control that has to
  be understood at first sight gets words (a `Button` with an icon before them).
- **A task's state is one mark of seven** (`TaskGlyph`, #716, drawn by #723), the same everywhere a
  task is drawn — a row, a card, an embed, the sidebar, the calendar, a menu — and **told apart by
  shape alone**: a ring **dotted** for Inbox, **dashed** for Backlog, **open** for Todo, filled
  **half** for In progress, **three quarters** for In review, **full** for Done, and **struck**
  through for Cancelled. It is one inline SVG in `currentColor`, not a Lucide glyph, and nothing in
  it has a hue of its own (`test/task-marks.test.ts`; `e2e/tasks.spec.ts` tells the seven apart in
  greyscale, in one ink). The colour only sorts them: `slate` for the waiting three and Cancelled,
  `warningText` for the two under way, `successText` for Done. Never a colour alone, and never a word
  in its place where a row has room only for the mark: the state's name is its tooltip and its
  label. The mark is the task's checkbox; a finished task's row is quiet, never struck through.
- The diagram's technology icons (brands, Simple Icons, the concept glyphs on nodes) are a different
  system with their own rules: [`icons/README.md`](icons/README.md).

## Voice

There is no `VOICE.md` or `PRODUCT.md`. These rules are what the shipped copy does consistently.

- **Sentence case** for everything: "View trash", "Keep mine", "Send feedback", "Hide the sidebar".
- **A button says what happens** in a verb or two: Undo, Unlock, Send, Show, "Use theirs". Avoid
  "OK" and "Submit". Cancel is used only where a form is backed out of.
- **Full forms over contractions**: "did not", "could not", "cannot" (26 to 2 in the UI's strings).
- **Work in flight ends in an ellipsis character**, not three dots: "Sending…", "Putting it back…",
  "Asking the model for one word…".
- **A failure says what did not happen, then what to do**: "That did not save. Try again in a
  moment." "The model's answer held no flashcard. Nothing was added." There is no "Error:", no
  "Oops", no "Sorry", no "please" and no exclamation mark.
- **A refusal says why, in the words of the thing that refused**: "This vault refuses new boards."
  "Read only: unlock to change this."
- **Show only what a person can act on.** A problem nobody can fix from the UI is prevented or
  stays quiet, not shown (`shown()` in `src/ui/problemList.ts`, see
  [`diagnostics.md`](docs/architecture/diagnostics.md)).
- **A question says what it costs**: "Send anonymous logs to help fix crashes? Never your files or
  names."
- **A tooltip is a name, then what it does**: "Pen: draw a freehand stroke; it becomes an item",
  followed by the chord. Keys are written `Ctrl+Shift+L`, and a leader chord is written `space T`.
- **British spelling**: colour, favourites.
- **Plain words over product words**: "the trash", "read only", "a vault", "a board". The app calls
  itself AnyDag.

## Open decisions for the owner

None is open. The last four were closed with #684 and #708, which build decisions of the design
refresh (#652), recorded in `docs/design-refresh/DECISIONS.md`:

- **Paper's `accent` is `#235EDF`** (decision 7.2). It moved one step from `#2A63E0`, which measured
  4.27 on `paper200`, so that the accent passes on every ground (*Contrast, measured*). Rejected:
  forbidding the pair, which would have made a link under the pointer change colour.
- **The scrim is its own role, `color.scrim`** (decision 7.3), in every theme at the value its
  `color.shadow` had, so nothing changed on screen. Rejected: a deeper scrim, and borrowing the
  shadow still.
- **The tooltip is on its own token, `ui.layer.tooltip`** (decision 7.4 filed it with #684). The
  bubble once sat at 60, above a token of 50; since #206 it reads the token, which is the highest
  layer, and `e2e/layers.spec.ts` holds both.
- **Neutral is monochrome and gained a dark twin** (#708, decisions 8.0 to 8.2): its accent is ink,
  its ten hues are greys, and danger, warning and success are the only hues in the window. Rejected:
  a new `mono` pair beside the themes, and an indigo accent.
