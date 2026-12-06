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
| A raised surface: a card, a menu, a dialog, a toast, an input | `--dag-color-card` | White in the light themes. The current row on a strip comes forward to it. |
| A recessed strip: the sidebar, a settings nav, a hover fill | `--dag-color-paper100` | The surface container: the sidebar's rows sit on it, and a row under the pointer on the page wears it. |
| A pressed or selected fill one step deeper; hover on `paper100` | `--dag-color-paper200` | `dag-icon--on`, a row under the pointer on a strip, and the chosen view of a segmented switch (`dag-tasks__layout-choice`). |
| Text you must read | `--dag-color-ink` | Titles, values, a selected row. |
| Secondary text, and every icon at rest | `--dag-color-slate` | Hints, descriptions, a button's glyph, quiet buttons. |
| Never text: a disabled control, a separator, a decorative glyph | `--dag-color-muted` | **Below 4.5:1 everywhere**, see below. `check:literals` refuses it as text in `chrome.css`; what keeps it is listed with its reason in `scripts/chrome-muted-allowlist.json` (#202). |
| Borders of controls and surfaces | `--dag-color-outline` | A secondary button, a field, a card. |
| Dividers inside a surface | `--dag-color-outlineSoft` | Between rows and sections. |
| A border on hover | `--dag-color-mutedBorder` | A field or secondary button under the pointer. |
| The one accent: the primary action, the focus ring, a selection, a drop target, a link | `--dag-color-accent` | Text, a fill, a focus ring, a selected row's outline and tick. |
| The accent's tint: a selected row, a drop target | `--dag-color-accentSoft` | **Never put `accent` text on it.** Put `ink` on it. |
| Danger: a destructive action, a failure | `--dag-color-dangerText` (words), `--dag-color-danger` (fill), `--dag-color-dangerSoft` (ground), `--dag-color-dangerBorder` | `dag-button--danger`, a toast with `tone="danger"`. |
| Warning | `--dag-color-warningText`, `--dag-color-warning`, `--dag-color-warningSoft` | |
| Success | `--dag-color-successText`, `--dag-color-success`, `--dag-color-successSoft`, `--dag-color-successBorder` | |
| Elevation | `--dag-color-shadow` | Translucent: 18% in Paper and Neutral, 50% black in Paper Dark and 65% in Neutral Dark. |
| The scrim a dialog dims the page with | `--dag-color-scrim` | A role of its own (#684), so a theme can tune its shadows without moving its scrim. Translucent, and today the same value as `shadow` in every theme. |

Rules that follow from these roles:

- **Words in a role colour use its `…Text` token**, not the bare one: `dangerText`, not `danger`.
  The bare token is for fills, borders and glyphs.
- **The accent has one job: what can be acted on and what the keyboard is on** (#683, decisions 7.0
  and 7.1). It is on the primary action, the focus ring, a selected row's outline, tick and tint, a
  drop target and a link, and nowhere else. **Where you are is grey and weight**: the current row on
  a strip is `card` with the heavy weight, the current tab is `paper` so it joins the page, and the
  chosen view of a segmented switch is `paper200`. **Current is grey and weight; selected is
  accent.** The map from
  each surface to its role is [below](#the-map-from-each-surface-to-its-role).
- **`accent` on `accentSoft` is forbidden.** It measured 4.0:1 in Paper before #204. It clears the
  floor since #684 (4.83 in Paper, 5.27 in Paper Dark, 14.50 in Neutral and 12.04 in Neutral Dark),
  and the rule stands: a selected row is `ink` on `accentSoft` (`.dag-listrow[data-selected]`,
  `.dag-sidebar__line[aria-selected="true"] > .dag-sidebar__row`). In the two Neutrals the accent is
  ink, so the pair is ink on a grey and passes; the rule is kept rather than relied on.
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

### The map from each surface to its role

The four surfaces #683 names, and what each of their states wears. A hue is added to a state's
words, weight, outline or tick and never replaces them, so every one still reads in greyscale and
Neutral reads as Paper.

| Surface | Current | Under the pointer | Selected |
|---|---|---|---|
| A list row on the page (`dag-listrow`) | `paper200` and the heavy weight on its name | `paper100` | `accentSoft`, a 1px `accent` outline inside the row, and an `accent` tick in its gutter |
| A row on a strip, the sidebar (`dag-sidebar__row`, a place's `dag-sidebar__act`) | `card` and the heavy weight | `paper200` | `accentSoft` with a 1px `accent` hairline (`.dag-sidebar__line`) |
| A tab on the window row (`dag-doctabs__tab`) | `paper`, joined to the page, and the heavy weight | `paper200` | — |
| The chosen view in a segmented switch (`dag-tasks__layout-choice`) | `paper200` and `ink` words | — | — |

`npm run check:design` holds the map: no rule for a current row, a current tab or a segmented
switch's choice reads `--dag-color-accent`, a row under the pointer on a strip is `paper200` and on
the page `paper100`, and a selected list row draws its outline and its tick in the accent. A
`dag-switch` toggle is a setting, not this segmented choice: its on track keeps #666's accent fill.

### The task screens

What each task surface wears (#734, decisions T7.0 to T7.2 of the design refresh; drawn in
`docs/design-refresh/tasks/07-colour/colour.html`). No role is added and no theme value changed.
**Only what is overdue has a hue** beside the accent, and **a project is its name and has no
colour**, so the page reads the same in the two Neutrals, state for state.

| On the task screens | Role | Drawn by |
|---|---|---|
| The page | `paper` | `dag-tasks`, `dag-week` |
| A card on a board, and a field | `card` | `dag-tasks__card`, `dag-tasks__find`, a set `dag-tasks-pill` |
| A band, a board's column, the sidebar | `paper100` | `dag-tasks__head`, `dag-week__todo-head`, `dag-tasks__column`, `dag-sidebar` |
| The row open beside the list | `paper200`, and heavy | a current `dag-listrow` |
| A row under the pointer | `paper100` | `dag-listrow` |
| A selected row or card; a column or a target a task is dragged onto | `accentSoft` with an `accent` outline, and on the row and the card the tick | a selected `dag-listrow`, a `dag-tasks__card` with `data-selected`, `data-dag-tasks-over`, `data-dag-taskdrop` |
| A target that would refuse a drag | a dashed `slate` outline, and the reason in words | `data-dag-taskdrop`, `dag-taskghost` |
| The row the keys are on | the `accent` ring | `dag-listrow__main` |
| *New task* | `accent` with `card` text, the one strong shape | `dag-button--primary` |
| The seven state marks, the priority's bars, the week's bar and the check items' | `slate`: shape and length only | `dag-task-glyph`, `dag-task-priority`, `dag-tasks__bar-fill` |
| A title | `ink` | `dag-tasks__title`, `dag-tasks__card-title` |
| A fact, a number, a date, a project's name, the app's lines in a log | `slate` | `dag-voice-fact`, `dag-tasks__num`, `dag-task-due`, `dag-project-chip` |
| *Overdue* | `dangerText`, heavy, first in its band | `data-overdue`, `data-late`, `data-dag-fileline-due` |
| *Waiting for you*, *Blocked by* | `ink`, heavy: it needs you, and nothing failed | `dag-tasks__waiting`, `dag-tasks__blocked` |
| A finished row or card | `slate` words, a row's mark filled | `dag-tasks__row`, `dag-tasks__card`, `data-done` |

- **No state, priority, project or bar has a hue**: done is not green and urgent is not red. Each is
  told by a mark's shape, a count of bars, a word or a length.
- **The accent appears on a task screen only** on *New task*, a focus ring, a selection (a row, a card,
  a menu's tick), a drop target and a link. A filter's field in use (`dag-tasks__chip`) is a choice,
  not a selection, so it is `paper200`; a task just made is marked in `paper200` too, and fades.
- **`dangerText` is *Overdue***, and besides it only the words of a write that failed
  (`dag-tasks__add-problem`, `dag-taskpick__problem`), which is danger's own job above.
- **A tag keeps its dot** (`dag-tag__dot`): the hue is the tag's, chosen for it (#327), and says
  nothing about a state or a project.
- `npm run check:design` holds this: no rule for a part of a task screen reads a theme colour with a
  hue other than the accent and `dangerText`, nor a tag's own hue or a tint; the accent is on
  a focus ring, a drop target, a menu's tick or a selected card; `dangerText` is on an overdue date or a failure; and
  each surface above reads its role. The calendar's task marks are slate by the same rules; the rest
  of its colour is in [The calendar's surfaces](#the-calendars-surfaces), below.

### The calendar's surfaces

What each surface of the calendar wears (#748, decisions C6.0 and C6.1 of the design refresh; drawn
in `docs/design-refresh/calendar/06-colour/colour.html`). No role is added and no theme value
changed. **Only what is overdue has a hue** beside the accent: today, now, an event and the calendar
it came from are ink, slate and shape, so the page reads the same in the two Neutrals, state for
state.

| On the calendar | Role | Drawn by |
|---|---|---|
| The page | `paper` | `dag-calendar` |
| The plan's side, a week's cell in a month, today's column in a week | `paper100`; on them, a row under the pointer is `paper200` | `dag-calside`, `dag-cal-week__cell`, `dag-cal-list__day` |
| An event of the vault, in Hours | `paper200` with a `slate` edge, `ink` words | `dag-cal-hrs__column` |
| An event that is over | `paper100` where it has a fill, and `slate` words | `dag-calendar__item`, `dag-cal-row` |
| An event from another calendar | `paper` with a dashed `outline`, `slate` words | `dag-calendar__item`, `dag-cal-row` |
| A mark: a deadline, a milestone, a target | an `outline` border and `ink` | `dag-calendar__item`, `data-dag-cal-mark`, `dag-cal-row__word` |
| An event of a day or more, in a month and in Hours | a `paper200` band; over, `paper100` | `dag-calendar__item` |
| *Overdue* | `dangerText`, heavy | `dag-cal-row__fact`, `dag-cal-hrs__word`, `dag-cal-month__word` |
| Today's disc, and the line of now | `ink` with `paper` figures: where you are is grey and weight (7.1) | `dag-cal-day__num`, `dag-cal-list__n`, `dag-cal-hrs__n`, `dag-cal-dots__num`, `dag-cal-hrs__now` |
| The month to jump to: today, and the days of the range | a ring of `ink`; `paper200` | `dag-cal-jump__day` |
| The thing whose card is open | `paper200` and heavy | nothing yet: the card is #745's |
| A menu, and the jump month's card | `card` with an `outline` border and a menu's shadow (`ui.elevation.overlay`) | `dag-cal-menu`, `dag-cal-jump__card` |
| The row the keys are on | the `accent` ring | `--focus-ring-inset` |
| A row being typed: an event made as a row | its field on `card` with an `accent` border and the ring; in Hours the row is the drop target's `accentSoft`, and the hours a drag draws are `accentSoft` with an `accent` outline; what it reads back is `slate`, and a problem in it `dangerText` (#746) | `dag-cal-add__words`, `dag-cal-add__reads`, `dag-cal-hrs__drawing` |
| A day a thing is dragged onto, or a range drawn over days | `accentSoft` with an `accent` outline (T7.0) | `data-dag-cal-picked`; a week's cell takes no drop until #747 |
| The block a drag in Hours would land as | `accentSoft` with a dashed `accent` outline: a drop target drawn where it would land (#811) | `dag-cal-hrs__ghost` |
| *New event* | `accent` with `card` text: the one strong shape | `dag-calendar__make` |
| A task's state mark, the week's bar | `slate`: shape and length only (T7.0) | `dag-task-glyph`, `dag-cal-going__fill` |
| A kind ticked in Display | `ink` with a `card` tick | `dag-calendar__tick` |

- **No event, calendar, state mark or bar has a hue.** A kind is told by its mark, a mark by its
  outline and its word, an event from another calendar by its dashed edge, one that is over by its
  quieter fill and words.
- **The accent appears on the calendar only** on *New event*, a focus ring,
  a row being typed, a drop target and a link.
- **`dangerText` is *Overdue***, and besides it only danger's own job: a menu's *Move to trash*
  under the pointer, and the notice of a write that was refused, which is what a row being typed says
  when its words cannot be made an event.
- `npm run check:design` holds this: no rule for a part of the calendar reads a theme colour with a
  hue other than the accent and `dangerText`, nor a tag's own hue or a tint; the accent is on a
  focus ring, a day a drag marks, the block a drag in Hours would land as, a row being typed, the one strong button and a link; `dangerText` is on *Overdue* or a destructive
  row; and each surface above that is drawn reads its role.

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
| `accentSoft` (a selected row's tint) | 1.2 | 1.0 | 1.3 | 1.2 |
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

**A short window shrinks the places, never the foot or the tree** (#854, decisions 3.4 and 5.2). The column
is a flex column and its parts give way in one order: `dag-sidebar__places` is `flex: 0 1 auto` with its
own scroll (the label above it stays; never under two rows), the tools and the foot keep their height,
and `dag-sidebar__tree` takes what is left but never less than four rows (`--sidebar-tree-rows`, three
of the sheet's 44px rows on a phone). Settings is therefore always inside the window and the files always
show their rows; with Tasks folded open at 1024 × 700 the places scroll. A window too short even for those
minimums (a phone on its side) makes the sheet scroll as one column with the foot sticky at the glass.
`e2e/sidebar-room.spec.ts` measures it at 390 × 844, 1024 × 700 and 1440 × 900.

**A place can be put away from its own menu**, the `⋯` on its row (`data-dag-sidebar-place-more`,
also `shift+F10` and a right-click), whose one entry is *Put away*. It is remembered as the
preference `dag:sidebar-places` in `PREF_KEYS`, the person's and the same in every vault, as a comma
list of what is away so a place added later is drawn by default. Settings → Appearance → *Places in
the sidebar* draws one switch per place (`data-dag-setting-place`) and puts it back. **A place put
away still opens from find and run**, and **opening a vault still writes no byte of it**: the
preference is the browser's and the app's home's, never a file in the folder.

**One place has places inside it.** Tasks is the only row of the five that opens like a folder
(#724, decision T4.1): Inbox, This week, All tasks and Projects, then whatever the person pinned —
a project or a kept view (#731) — in the order `src/ui/taskPlaces.ts` keeps. Each is a row
of the sidebar's height under Tasks, with no mark and indented, so the indent is what says it is
inside one; the row of the place that is open is the current row (`data-dag-sidebar-task-place`),
and the Tasks row is current only while they are folded. **The fold is a preference**,
`dag:tasks-open` in `PREF_KEYS`, the person's and open when absent; its control is the row's twisty
(`data-dag-sidebar-tasks-twisty`), not a second menu. **A place with no page is not drawn**: the list
is typed, and all four have theirs. **A project is pinned from its row's menu** and stored by its note's id in
`dag:tasks-pins`, so a rename keeps the row; the pinned row's own `⋯` unpins it. A pinned kept view
is a row of the same shape, whose `⋯` renames, unpins and removes it (*Kept views*). **The places are
the pages, so there is no *Week*, *Open*, *Done*, *All* switch**: Inbox, This week, All tasks and
Projects each draw the page header, and the module opens on This week.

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
| Selected, as one of several | `selected` (`data-selected`) | An `accentSoft` fill, a 1px `accent` outline inside the row, and an `accent` tick (`data-dag-listrow-tick`) in the row's gutter |
| Focus | the row's main control, `dag-listrow__main`, has `:focus-visible` | The one ring (`--focus-ring-inset`), on the row, inside it; the row's other controls keep their own |
| Needs you | `needs` (`data-needs`) | **Said in words** at the end, and those words heavy: *Overdue, Tue 1 Dec* (`DueLabel` with `said`), *Waiting for you*. The name stays regular |
| Done | `done` (`data-done`) | The mark filled and the name quiet (`slate`). **No line through it** |
| Refused | `refused="…"` (`data-refused`) | The mark, name and facts at half strength, and the reason in words (`data-dag-listrow-refused`, *Read only*) at full strength |

- **Heavy in a row means current or needs you**, as *Type* says. Done and refused are quiet, never
  heavy. In a list of tasks it is narrower still (#723, T5.0): **only *Overdue*, *Waiting for you*
  and *Blocked by* are heavy** (#734, T7.0) — not a title, not a date that has not passed, not a
  count, not a folded heading.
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
  (`data-needs`, `data-overdue`, `dag-tasks__blocked`). What each part wears is *The task screens*,
  under *Colour roles*.

### A list drawn as a board

A list of tasks is a list or a board, by *List* and *Board* at the top of Display (#732, decisions
T4.3, T4.4 and T5.0 of the design refresh), in `TaskBoard` (`src/ui/TaskBoard.tsx`). All tasks, a
project's tasks — on its page — and a kept view offer both, and each remembers which it was (All tasks
and a kept view in their view, a project's page in its own); Inbox and This week are only lists.
Changing from one to the other keeps the Filter, and the task that had the focus has it again.

- **The columns are the seven states**, in the order the marks fill and the keys `1` to `7` pick
  them: Inbox, Backlog, Todo, In progress, In review, Done, Cancelled. A column is a band
  (`dag-tasks__column`) under its mark, its name, how many it holds and a `+`, as tall as the page
  and scrolling on its own, so its heading stays where a card is dropped. Inside a column the tasks
  are in Display's Order, the overdue one first.
- **A column with nothing in it folds** to its mark, its count and its name written down a strip
  (`data-folded`), the whole strip one button; **Inbox and Cancelled start folded** whatever they
  hold. A heading folds its column by hand, a strip opens it, and the place remembers the choice.
- **A long column ends with how many more it holds**: it draws `COLUMN_CAP` cards, then *150 more*,
  which draws the next of them.
- **A card is a task** (`dag-tasks__card`): its number, its title and **one line of facts**
  (`dag-tasks__card-facts`) — what needs the person first (*Overdue, Tue 1 Dec*, *Waiting for you*),
  then the project, the priority, the date (*Due Sat 12 Dec*, said in full where no column says what
  it is), the sub-tasks, *Blocked by #29*, the check items and a tag. A fact with no room is left out
  whole, and the project's name gives way first. **No state mark**: the column says the state.
- **A card is moved by dragging it to a column, or by `S` and a number** with no drag; the arrows
  walk the cards and cross the columns, and the focus goes with a card the keys moved. A drop offers
  Undo, and so does `S` and a number on one card. **A drop the server refuses says why**, at the
  foot and in the server's own words, and the card is back in its column. A column that would take the card says so with the accent's tint, a heavier outline and a
  tick (`data-dag-tasks-over`), never a tint alone.
- **A card keeps a row's states by its own means**: selected is a fill, an outline and a tick; the
  focus is the one ring around the whole card; and, as in a row, **only *Overdue*, *Waiting for you*
  and *Blocked by* are heavy**.
- **Under 720px of page the columns stay side by side** and the board scrolls sideways, a column
  nearly filling the page with the next one's edge in sight; every target grows to 44px.
- **On a project's page the board stands where the rows stood**, under the goal and in the reading
  column, scrolling sideways, no taller than most of the window; its cards name no project, and
  milestones, their *Add milestone* and the *New task* row are the list's.
- `npm run check:design` holds three parts of this: each of a card's states and a column taking a
  card is drawn by a rule that sets more than a `color`, no part of a card is heavy unless it needs
  the person, and a card's title is never struck through.

### Inbox

Inbox is a place of its own (#725, decisions T4.0 and T5.0), not a band on the Tasks page: the tasks
in state Inbox, the one changed last first, with the page header's title *Inbox*, its count (*2 to
decide*) and *New task* — and no views switch, Filter or Display.

- **The row in hand offers four answers** — *This week*, *Todo*, *Backlog* and *Cancel* — where the
  project and priority slots are, the date giving way when they show, under the pointer or the
  keyboard (`dag-tasks__answers`, `data-dag-task-answers`, each a quiet `Button` with
  `data-dag-task-answer`). Under 720px of page they show always, on a second line and a finger's
  height, since a finger has no hover. No hue, no weight, and the keyboard's ring is the control's.
- **An answer is one click, or the row's own key**: `W` is *This week* (*The keys and the drags*); `S` opens the state menu,
  whose `2`, `3` and `7` are *Backlog*, *Todo* and *Cancelled*. Inbox adds no keys of its own
  (T6.0). A state picked there that is not one of the four (*In progress*, *In review*, *Done*) keeps
  the week.
- **An answer is one write**: the state and the week go through `POST /__board/task/plan` together,
  and the log takes one line for the click. The row stays where it was until its toast goes, and the
  toast's Undo puts the state and the week back in one write; a refused write puts the row back.
- **Empty, it is the one form for an empty state** (#665): a heading, one sentence, one action —
  *Inbox is empty*, *A task caught from anywhere waits here until you decide what it is.*, *New
  task* (`data-dag-inbox-empty`, `data-dag-inbox-new`), a secondary action under the header's one
  filled *New task*.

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
  puts it back, and brings a row of Todo into the week; `T` and `W` do the same, and a row dragged
  between *Today* and *Left this week* does `T` (*The keys and the drags*).
- **A week with nothing in it says so** in the one state form (*States*), with *Pull from Todo* as
  its action.
- `npm run check:design` holds three parts of this: the four bands and their order, the three answers
  and theirs, and a count whose bar is a `progressbar` that says its value.

### A task beside the list, and its page

**A task opens beside the list, and the page splits** (#727, decisions T4.2, T5.0 and T5.2 of the
design refresh): every page that lists tasks — Tasks, This week and Inbox — draws its list inside
`TaskSplit` (`src/ui/TaskBeside.tsx`, `dag-tasks-split`). The split is inside the page, so the side
panel stays Details or the Assistant.

- **The list narrows to the mark, the number and the title** (`data-dag-tasks-split`): its facts, its
  three slots, its `⋯` and the New task row's pills go, and the task open is the row's `current`
  state; Inbox's four answers go with the facts, and the task's status word answers instead. The
  task takes the rest of the page (`TaskBeside`, `dag-tasks-split__task`) at the reading
  column, with two buttons at its corner (`dag-tasks-split__acts`): *Open as a page*
  (`data-dag-taskbeside-page`) and *Close* (`data-dag-taskbeside-close`).
- **J and K walk the list and the task follows**, the focus staying in the list: they are the list's
  own keys, and the split hears the focus land on a row. **Enter opens it as a page in its own tab**;
  **Escape closes it**, after a selection (*The keys every page shares*) and before the filter, and
  the focus stays on the row.
- **On a page narrower than `TASK_BESIDE_MIN` (760px) a task opens as its page**, as it does from a
  board of tasks. The page is measured, not the window: at a 1024px window the docked sidebar leaves
  the page 768px, which still splits. The number is written once, there.
- **A task is one column, in the file's order, beside the list and as a page alike**: the title with
  its number after it, mono and `slate` (`dag-note-view__number`), drawn once; the property line
  (*The property line*); the description in the note's editor; the sub-tasks as list rows
  (`dag-tasksec`, `data-dag-subtask`) with a field to add one (`data-dag-subtask-add`); then the log
  (`dag-tasklog`), the day then the words, a line the app wrote in `slate` and one a person or an
  agent wrote in `ink`, with a field to add a line (`data-dag-tasklog-add`). A section's heading is
  its name in `ink`, strong, what it holds quiet after it.
- **The log is never the editor's**: the page cuts the file in three (`logParts`, `src/note/log.ts`)
  and hands the editor the description alone, so typing never rewrites the frontmatter or the log. A
  line is added by the server's one append (`POST /__board/task/log`), and lands as the file's last.
- **A field is the one outlined control, with the focus ring on the field** while its input has the
  focus; under 720px it and a sub-task's row are 44px tall.
- `npm run check:design` holds four parts of this: every page that lists tasks draws the split; the
  narrow list hides its facts and its end; the width is one number, the one named here; and
  the task's page hands the editor the cut and adds a log line through the route, never by writing
  the log itself.

### A task handed to an agent

**A task is handed over from where it is drawn, and the file says the rest** (#733, decisions T1.2
and T6.2 of the design refresh; `src/ui/TaskHand.tsx`). There is no screen of agents: a task handed
over is a task with a `who:`, and every page that draws it reads that.

- ***Hand to* is the property line's *who* word** (`HandWord`, `data-dag-fileline-who`), quiet while
  nobody holds the task, and the same rows are at the foot of a row's `⋯` menu
  (`data-dag-task-menu-hand`): *Hand to the Assistant*; *Send back…* on a task In review; and on a
  task an agent holds, *Open the chat* (the Assistant's) and *Take back from …*. The word opens a
  `TasksMenu` (`data-dag-hand-menu`).
- **While an agent works a task, its mark turns** (`data-dag-task-glyph-turning`): In progress and
  a `who:`, the one rule (`worked`, `src/note/handoff.ts`) on the row, the board's card (which has no
  other state mark: its column says the state) and the task's page.
  It is the one thing on a task screen that loops, slower than a spinner (`--motion-turn`, 2.4s),
  because that work takes minutes; it has no colour of its own, and reduced motion stops it, which
  leaves the half-filled mark and the words *With the Assistant* to say it.
- **When it comes back it is In review and says *Waiting for you***, heavy, as any task In review
  does (*A task's row*); the property line says *Back from the Assistant*, and the log holds what was
  done, the agent's line in `ink` and the app's in `slate`. However it comes back — finished,
  stopped, failed, taken back, or the app closed under it — it comes back the same way, so the
  person always has a state to read and a task to take back.
- ***Send back…* is a dialog with one line** (`dag-sendback`, in the settings card's frame): what to
  change, written first in the log, and the task goes back to whoever it came back from, In
  progress. Enter sends; what the server refused is said under the field, and the words stay.
- **With no model set up, *Hand to* says what is missing and writes nothing**: the menu's foot says
  it (`data-dag-hand-missing`) and the row's hint is *Not set up*; a refusal from the server is a
  toast (`data-dag-hand-notice`).
- **The page never writes a hand-over**: it asks the server (`POST /__board/task/hand`, `/take`,
  `/back`), which writes the `who:`, the state and the log's lines in one write, as it does for an
  agent outside the app.
- `npm run check:design` holds it: the mark turns by `worked` on every page that draws it, at
  `--motion-turn`, with no colour, stopped by reduced motion; the property line draws *Hand to*; and
  the page hands a task over through the three routes and never writes one itself.

### The keys and the drags

A task is moved by keys and by drags that mean the same (#729, decision T6.0 of the design refresh).
**The keys are bare, while a task's row or card holds the focus, and answered only when nothing is
typed into**: not in a field, not in the editor, not in find and run, a dialog or a menu, and not
after `space`, which is the board's leader. **With a selection every key acts on all of it.** They are
one table, `TASK_KEYS` (`src/ui/taskKeys.ts`), which the shortcuts sheet, the tooltips, the menus'
hints and find and run print.

| Key | What it does |
|---|---|
| `J` `K` | The task after or before, as the arrows do; with `Shift`, selecting as they go |
| `←` `→` | On a board, the card in the next column that has one |
| `Enter` | Opens it beside the list; pressed again, as a page in its own tab |
| `Ctrl+Enter` | Finishes it, or reopens it (`⌘` on macOS) |
| `S` | Its state, then `1` to `7` |
| `W` | Into this week; when every one in hand is in it, out of it |
| `T` | Picked for today; when every one in hand is, put back |
| `P`, `D` | Its priority, its due date |
| `M` | Its project: a line in the file, which stays where it is |
| `L` | A line for its log, typed over the list (`dag-logline`) |
| `X` | Selects it |
| `N`, `C` | A new task in this place — on a board, typed into the column the keys are in; a new task with a description |
| `Esc` | Lets go of the selection, then of the filter; then closes the task beside the list |

- **The bar at the foot says how many are selected**, on every list.
- **A move of several tasks is one Undo**: `W` on five rows brings five into the week, one toast says
  so and its *Undo* puts all five back. A task that cannot go says why — *is done: reopen it first* —
  and when none can, nothing is written.
- **Every key that does something is a row in find and run**, for the selection, else the task that last had the focus,
  else the one beside the list; a row that cannot run says why.
- **A drag, with a mouse or a pen** (a finger scrolls): a row onto *This week* in the sidebar, onto a
  project pinned under Tasks, onto another task to be its sub-task, and on *This week* between
  *Today* and *Left this week*; a card of the board of columns onto the sidebar; a note of the files
  onto *Inbox* or *This week*, which makes it a task, and a task note onto a project. A selected row
  carries the selection. A list keeps the order its Order says: nothing is ordered by hand.
- **While it is held, the chip by the pointer says what letting go would do** (`dag-taskghost`), and
  the target is marked (`data-dag-taskdrop`): a target that would take it, `accentSoft` inside a solid
  `accent` outline; one that would not, a dashed `slate` outline, and the chip says why in words.
  Nothing is told by hue alone. `Escape` puts it down.
- **Every drag has a key or a menu that does the same**: `W` for *This week*, `M` for a project, `T`
  for *Today* and back, find and run's *Make … a sub-task of…* (or the state menu's) for a sub-task,
  and *Turn into* in a note's menu, then `W`, for a note of the files.
- `npm run check:design` holds this: the section names every key of `TASK_KEYS`; no task page answers
  `W`, `T` or `L` for itself; the two drop marks read their roles, told apart by line; and no task
  drag is the browser's own drag and drop.

### Kept views

**Every place remembers its own Filter, Order and Display, and a view is kept by name, in the
vault** (#731, decision T4.3). All tasks, This week and each kept view open as they were left.

- **What a place remembers is this device's** (`src/ui/viewMemory.ts`, the preference
  `dag:tasks-places`, in neither the account's list nor the vault's settings): remembering writes
  nothing to the vault. **Only *Keep view* writes**, into `.anydag/views.json` beside the tags, so a
  kept view syncs and an agent reads it.
- **Keep view is a quiet act, never the header's filled button**: a quiet `sm` `Button` in the
  Filter card (`data-dag-kept-keep-here`) and a row of the page's `⋯` (`data-dag-kept-keep`), so
  find and run lists it. It asks for one thing, a name, in a `Dialog` with *Pin under Tasks* ticked.
  A name another view has is refused under the field, in words, with the words still in it.
- **A kept view is a place**: its own page and tab, found in find and run among *Files and places*,
  and pinned under Tasks if the person likes. Its header says the name and, quietly, *a kept view of
  All tasks*; under 720px the name alone.
- **Changed, it says so in words**: a line over the list, *Changed from the kept view*, with *Keep
  changes* and *Reset* (`data-dag-kept-changed`). No dot, no hue and no weight on the name. The
  change is remembered on this device until it is kept or reset.
- **Rename and Remove are on the pinned row's `⋯` and the page's**, so the keyboard reaches both.
  Remove acts at once and says so in a toast with *Undo* (`data-dag-kept-undo`); no task is touched,
  so nothing is asked first.
- **A project a view names that no note is called is still said**, *(no such project)* after its
  name, and matches nothing: a filter that silently widened would show somebody the wrong list.

`npm run check:design` holds that what a place remembers is stored on this device alone and never
sends a request, that find and run lists kept views with the places, and that a changed view says so
in those words.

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
- **Two things are `sm` on a desktop and a finger's on a phone, by their place and not by the
  page** (#857): the page header's main action (`dag-toolbar__action`: *New*, *New row*,
  *Practice*, *New chat*) and the capture row's pills (`dag-tasks-pill`: *Status*, *Priority*,
  *Project*, *Due date*). Under 720px each is `touch` (44px) whatever size its page drew it in, so a
  new page's action has the size without remembering it. Search's kind switches
  (`dag-search__kind`) and a table with no column's *Add a column* (`dag-grid__add`) follow. A
  keycap on one of them (*C* on New, *N* on the capture row) is not drawn under 720px or where
  there is no hover (`(hover: none)`): a phone has no keyboard to tell. `e2e/phone-controls.spec.ts`
  measures each at 390 and 1440px.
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
| A switch **on** | A filled `accent` track with the knob at the right, in the `card` colour. The input's box stays 32×18: off and on differ in fill and in the knob's place, so either survives greyscale, colour blindness and a printer. |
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
  dialog like a popover: the range's days marked in `paper200`, today ringed in `ink`, the arrow keys
  walk the days and Enter takes the page there. There is no small month anywhere else.
- **How the week is going** comes after the switch (`dag-cal-going`): *5 of 9 done* in words, and a
  bar that only repeats them. The count is `weekPlan`'s, the one *This week* in Tasks counts, so the
  two never disagree. It is the header's `others` part, so it folds into Display before New event goes.
- **The plan's side** (`dag-calside`, 240px, at the left of a day or a week, none beside a month): this
  week's tasks with a week and no day yet, then *Pull from Todo* with how many wait, then **next week**
  at its foot, with its count of tasks and what is fixed in it, which opens next week. It is a
  `paper100` strip, a row under the pointer on it `paper200`, and its rows take the focus ring inside
  their edge.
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

### A week and a day, as lists

**A day is a list, and a week is seven of them** (#742, decisions C3.1, C4.0 and C4.1;
`src/ui/CalendarList.tsx`, `dag-cal-list`, a row `dag-cal-row`). What a row says is worked out in
`src/calendar/list.ts` from the range answer, never from the files again.

- **A week is seven columns, and a row takes the lines its name needs**: no name is cut. Where a
  column would be narrower than 120px (`WEEK_COLUMN_MIN`, a working number, measured by `weekShape`
  in the room the week has, not the window's) **the week is its days down the page**, full-width
  bands, **opening at today** with the earlier days above. That is near a 1100px window, and every
  phone. **A day is one reading column** (`--chrome-column`): a row is one line of time, name, and one
  fact at the right.
- **A day's order is fixed**: its marks, its events by time, a hairline, its tasks, and last the
  notes' count (*3 notes made*), which unfolds them. A day with nothing says *Nothing yet*, or
  *Nothing* once it has gone.
- **A row is told by its shape, never by a hue** but *Overdue*'s. It leads with its time or its state mark. **A mark
  is outlined** — the whole row in a column, its word (*Due*, *Starts*, *Milestone*, *Target*,
  *All day*) in a line. **Another calendar's event is dashed and quiet**, a rule down its side, a
  mark of its own in a dashed outline; it is no link. **A task carries its state mark.** **Overdue is
  the only heavy word**, in `dangerText`. These borders are `outline` (C6.0).
- **Today is a filled disc on its number**, `paper` on `ink`, its day on a `paper100` tint.
- **The past goes quiet**: an event over at its end moment, a finished task, a mark whose day is
  gone, and a past day's heading, in `slate`. A past day keeps its column and its width. **Nothing is
  struck through**: done is said by the state mark, in these lists and in every other layout.
- **A day's heading opens the day**, a button over its column or beside its band.
- A row is `--chrome-row-sidebar` high in a column and `--chrome-row-list` in a line, 44px under
  720px; every row, heading and count takes the focus ring inside its edge.

`npm run check:design` holds the closed parts: the Calendar draws `CalendarList`, the week turns at
`WEEK_COLUMN_MIN`, the day reads the reading column, today's number is a filled disc, a mark is
outlined and another calendar's row dashed, no rule of the calendar strikes a line through, and no
part of a row but *Overdue* is heavy.

### The card where a thing was pressed

**A press on a thing of the calendar opens a card beside it, never over it** (#745, decisions C4.0,
C5.0, C5.1 and C6.0; `src/ui/CalendarCard.tsx`, `dag-calcard`, placed by `placeCard` in
`src/calendar/card.ts`). It is for an event, a task, another calendar's event and a project's
milestone or target; a note has no card and opens. The row is in hand — **the thing whose card is open
is `paper200` and heavy** (`data-dag-card-open`), two marks that are no hue — and **the week keeps its
seven columns**: the card is a popover on `--dag-ui-layer-popover` beside the row, never a split and
never a sheet of details.

- **What it holds, top to bottom**: the title, the thing's property line as it would read on its page
  (the same quiet words, each a control), the start of its text (four lines), and *Open*. Nothing else.
  A task's is its status, priority, project and due; a mark's its day; an event's its when, where,
  repeat and reminder: *Fri 4 Dec, 16:30 to 17:15 · 12 Rue Tarik Ibn Ziad · Reminder 30 min before*.
- **Beside it, in this order**: right of the thing, else left, else below, else above; a card that
  fits nowhere scrolls inside the room it has. It is `card` with an `outline` border and the menu's
  shadow (`--dag-ui-elevation-overlay`), 340px at most and 8px short of the window.
- **Keys**: a press or Enter on the row opens it and takes the focus to *Open*; **Enter again opens
  the thing as a page in a tab of its own**, Ctrl or ⌘ behind the current one; **Escape closes the
  card and the row is still in hand** (focused, `paper200`); Tab stays in it. A press outside shuts it.
  A menu or month it opens takes Escape first.
- **Another calendar's event** has its calendar's name, its when and where, its text, and *Keep in the
  vault*. Nothing that changes it: *It cannot be moved or renamed here.*
- **A repeating event** says how it repeats on its line (*Fridays, 17:30 to 18:00 · Every week until
  26 Mar 2027 · Not on 25 Dec*). **Changing its time, place or reminder asks *this one* or *all***, in
  a menu under the word that was changed, the question naming the day (*This one, Fri 4 Dec*). Its
  rule and the day it stops are every occurrence's, and ask nothing.

**An event's page** is a note's page: its title, then one line of quiet words, each a control (*when*,
*where*, *repeat*, *reminder*), then its text (decision C4.0, `EventWords` in `src/ui/EventBar.tsx`,
the property line below). *More* in Details holds *Turn into*. **An event's menu** (a right press or
the key) is *Open*, *Open in a new tab*, *Duplicate*, *Turn into*, *Copy the link* and *Move to trash*.

**One clock everywhere** (C5.0). A day is a word that opens the app's own date menu — *Today*,
*Tomorrow*, *In a week*, *Pick a date…*, which opens a month under it — and **a time is typed in the
calendar's 24-hour clock** (`16:30`; 9, 930 and 9h30 are read as times, 5pm is not and is put back
with what a time looks like), in the time zone Settings chose, and written when the field is left or
Enter is pressed (`DatePick` and `TimeField`, `src/ui/DateTime.tsx`). **No event or calendar surface
draws a browser date or time field**: a browser draws its own clock, in its own locale, in the corner
of ours. A changed *when* writes the file with its sha1 `base` and the row moves.

`npm run check:design` holds the closed parts: the Calendar draws the card, the card is on the popover
layer with `card` and `outline`, the open thing is `paper200` and heavy, no source of the event page,
the card or the calendar draws `type="date"` or `type="time"`, and the card never
reaches for a placement but `placeCard`.

### Hours

The other layout of a week and a day (#743, decisions C3.2, C4.0, C4.1 and C4.2), drawn by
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
- **Told by shape and weight, never a hue** but *Overdue*'s: a mark is outlined and says its kind in
  a word, *Overdue* the one heavy word, in `dangerText`; a task keeps its state mark; an event of the
  vault is a `paper200` block with a `slate` edge, **one that is over is quiet** (`paper100`, an
  outline edge, `slate` words), **one of a day or more is a `paper200` band** in the strip, and **one
  from another calendar is dashed and quiet**.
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
- **Told by shape and weight, never by a hue** but *Overdue*'s: a timed event is its time and its title; an event that
  is all day is a `paper200` band; a **mark** — a deadline, a start, a milestone, a target — is
  outlined (`data-mark`), a task's date saying *Due*, *Overdue* or *Starts* before its title
  (`dag-cal-month__word`), a project's saying the project; another calendar's is dashed and quiet. *Overdue*
  is the only heavy word, and the one hue (`dangerText`). An event that is over is quiet (`data-over`).
- **Today is a filled disc on its number** (`dag-cal-day__num`): `ink` with `paper` figures.
- **Under 720px a day is its number and a sign for each thing it holds, three at most: a dot an event,
  a square a mark** (`data-sign`). Under the grid is the chosen day: its heading, which opens it; its
  list, where every name wraps and is read in full; how many notes were made on it, which opens their
  list; and **its week in one line** (`dag-cal-dots__week`), which opens the week.

`npm run check:design` holds the closed parts: a day's lines are three, a month draws no task on the
day it is picked for, the Calendar draws the week's cell and the phone's month, and today's number and
the two signs are styled as above.

### Making an event

**An event is made as a row to type in** (#746, decision C5.2): there is no card of fields.
`EventRow` (`dag-cal-add`) is the one row, and every drawing of the calendar puts it where the event
will stand.

- **`N`, a press on the empty part of a day, or *New event*** opens it in that day: at the foot of a
  list's events, in a month's week (across the days of a drag), on a phone at the end of the chosen
  day's list, and in Hours in the strip. `N` and *New event* take **the day in hand**: the day of what
  has the focus, else the day last pressed, else today, else the day the range is around, and always
  one that is drawn. The made event is on the project and tag the page is showing.
- **A drag over empty hours opens it in that column at those hours**, to the quarter, its time
  already typed; a press, or a finger's tap, at the quarter pressed. While the drag is on, the hours
  it has drawn are said inside it (`dag-cal-hrs__drawing`), and Escape leaves nothing.
- **A time typed first is its time** (`src/calendar/typed.ts`): *16:30 Dentist* is timed and *3
  things to buy* is a name; with no time the event is all day. **A time needs a colon**, on the
  24-hour clock, and may say its end after a dash (*14:00-15:30*).
- **Under the field, what Enter would make is said in words** (`dag-cal-add__reads`): *All day*, or
  the hours. A create that did not land says why there, and the words stay.
- **`Enter` makes it, `Escape` leaves nothing**, and **a row left with no name closes and makes no
  file**. One row at a time; its name goes with it to another day pressed.
- **The event made is in hand**: its item takes the focus, so `Enter` opens it. Nothing else opens.
- **From find and run** (`data-dag-find-new-event`), *New event: …* is made at once on the day in hand
  on the Calendar, or today, and says so in a toast with *Open*, as *New task* does.
- **Told by shape and words**: the field has the accent's border and its focus ring, the hours drawn
  are the drop target's tint inside an accent edge, and the time is read back as text.
- **Locked, no row opens**: the lock's notice answers, and the header's button wears the read-only
  look.

`npm run check:design` holds it: no card of fields is left, the list, the hours
and the month each draw `EventRow`, a leading time needs a colon, the field wears the accent's border,
and the Calendar publishes the `app:new-event` command.

### The calendar's keys and drags

**The calendar is walked and moved from the keyboard, and everything a drag does a key or a menu
does** (#747, decision C5.0 of the design refresh). The keys are one table, `CAL_KEYS`
(`src/ui/calendarKeys.ts`), which the shortcuts sheet and find and run print. **They are bare, answered
only when nothing is typed into**: not in a field, not in find and run, a dialog or a menu, and not
after `space`, the board's leader. A day and a row are *in hand* by holding the focus; a key acts on
what is in hand.

| Key | What it does |
|---|---|
| `←` `→` | The day before or after; past the edge of the range, the range follows |
| `↑` `↓`, `J` `K` | A day's rows |
| `Enter` | Opens what is in hand; on a day's heading, the day |
| `Shift+←` `→` | Moves what is in hand a day earlier or later |
| `Shift+↑` `↓` | In Hours, an event a quarter of an hour earlier or later |
| `Alt+Shift+↑` `↓` | In Hours, its end a quarter of an hour earlier or later |
| `1` `2` `3` | Day, Week, Month |
| `H` | List or Hours |
| `[` `]` | The range before or after |
| `.` | Today |
| `Ctrl+Z` | Takes the last move back (`⌘` on macOS) |
| `Esc` | Closes what is open, then lets go of what is in hand |

- **On a task, every key of `TASK_KEYS` means what it means in Tasks** (*The keys and the drags*): `W`
  and `T` plan it, `S` `P` `D` `M` open its menus, `L` takes a log line, `Ctrl+Enter` finishes it. They
  are the same functions, so they are not said again here — which is why the ranges are digits and
  today is `.`. `Shift` with an arrow selects in Tasks and moves here, where nothing is selected, and
  `Shift+↑` `↓` do nothing on a task, which has no hour.
- **Every key that does something is a row of find and run** (`calendar:…`), for the thing that last
  had the focus; a row that cannot run says why — *is from another calendar*, *is a note*, *Read only*.
- **What is moved is told by a drag and by a key in the same words**, from one file with no pointer in
  it (`src/ui/calendarMoves.ts`): an event to another day or hour, to the quarter, its lower edge
  changing its end; a task from the side to a day, between days, back to the side, onto *Next week* or
  onto a month's week cell, which plans it for that week; a deadline, which changes the due date; a
  milestone or a target, which changes the project's file and nothing else; a task dropped on an hour
  takes the day only. A repeating event asks *this one* or *all*. **An event from another calendar,
  a note and a kept event whose outside event is there do not move**, by drag or by key.
- **The twins**: `Shift+←` `→` are the drag along the days; `Shift+↑` `↓` the drag in an hour;
  `Alt+Shift+↑` `↓` the drag of a block's lower edge; `W` and `T` the drop on this week and on today;
  a task's menu has *Put back with no day* and *Plan for next week*, the drop on the side and on
  *Next week*; and a task's state mark finishes it where it is drawn.
- **A move is one Undo**: the toast says what moved and its *Undo*, or `Ctrl+Z`, puts the file back as
  it was. Every write carries the sha1 it was read with; a file changed in between is refused with the
  store's own sentence, and nothing is written.
- **While it is held, the chip by the pointer says what letting go would do**, and the target wears
  the mark of a task's drag (`data-dag-taskdrop`): `accentSoft` inside a solid `accent` outline where
  it would land, a dashed `slate` outline where it would not, and the chip says why. In Hours the
  block it would become is drawn dashed in `accent` (`dag-cal-hrs__ghost`). Nothing is told by hue
  alone. A mouse or a pen only: a finger scrolls. `Escape` puts it down.
- **No key was changed from the issue's table**: none is answered by the page, the browser or the
  desktop, and the chords of the app (`Ctrl/⌘` with `K`, `J`, `\`, `,`, `T`, `W`, `1`–`9`, `Tab`, `F6`) all
  carry a modifier this table never takes.

`npm run check:design` holds this: the section names every key of `CAL_KEYS`; the calendar page
answers none of Tasks' keys for itself; no calendar drag is the browser's own drag and drop; and the
two drop marks and the block's ghost are told apart by line.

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
  field's `aria-describedby`. **What does not fit the line goes under it, never wraps a control
  onto a second line** (#856): a task's *Due* line is the date and the way to take it off, with
  *1 day left* said under it on the value's side; a date's picker mark is the field's right edge, so
  the × sits beside it, not over it. `e2e/details.spec.ts` measures the task's and the event's
  date lines at 360px and at the panel's 320px floor.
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
  tag*, a task's *Hand to*), so it can be set from the line. **A property that needs the person is heavy** (`data-needs`):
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

## Settings

**Settings is one door** (#678, decisions 2.3, 4.3 and 5.0): one dialog, `Settings` in
`src/settings/Settings.tsx`, in the `Dialog` frame (*Dialog* below). The sidebar's row, `ctrl+,`,
find and run, the vault's menu and a board's `space ?` all open it. It is 900×680, the window less
24px a side where that is narrower, and the whole window under 720px, where the list of tabs and one
tab take turns.

- **Three groups, by where a setting is kept**, and nothing outside them: *You* — Appearance, AI,
  Calendar, Quizzes, Keyboard shortcuts; *This computer* — Providers, Other calendars, Privacy,
  About; *This vault* — General, Files, Tags, Export, Sync, Agent access. The order is `GROUPS` in
  `src/settings/tabs.ts`, and each pane's badge says its group.
- **The vault's menu opens it at *This vault*** (*Vault settings…*, on General).
- **The keyboard shortcuts exist once.** `ShortcutList` in `src/edit/Shortcuts.tsx` is drawn by the
  *Keyboard shortcuts* tab and nowhere else; whatever else offers them opens that tab. There is no
  sheet of them over a board.
- **No document's properties** (*Details* above).
- **A moment of work holds the dialog.** Saving a key, pairing a device, *Sync now*, revoking one:
  the pane that asked stays, and its button says what it is doing.
- **Long work lets go of it.** Linking a vault — upload, download, merge — belongs to
  `src/sync/work.ts`, not to the Sync pane, so closing Settings does not stop it. While the pane is
  open it shows the steps in words with a count and a bar (`data-dag-sync-working`), and says that
  Settings can be closed; the sidebar's sync row says the same count (`data-dag-sync-row`); and when
  it ends or fails with no pane watching, a toast says so (`data-dag-sync-ended`), a failure in the
  danger tone, with a way back to the pane. Work that may outlast a person's patience is built this
  way: its state outside the dialog, a place that shows it, a notice at its end.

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
  An overdue task is the *needs you* state, said in words (*Overdue, Tue 1 Dec*) **as a task list says it**:
  the words at the row's end are heavy and `dangerText` (`dag-task-due[data-overdue]`), not the fact
  voice, whose regular slate would take the row's heavy end back (#855); *Due today* beside it stays the
  quiet fact.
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

## Projects

**Projects is a list of rows, and a project's page is its note with its tasks under the goal** (#728,
decisions T4.0 and T5.3 of the design refresh).

- **No project wears a colour** (T7.2). A project is told by its name; its state by a mark's shape and
  a word (`ProjectStateMark`); how far along it is by words, *3 of 8 done*, beside a bar told by its
  length (`dag-project-bar`, `slate` on paper). A target date or a milestone's date that has passed
  says *Overdue* and is heavy.
- **Projects** (`dag-projects`, `src/ui/Projects.tsx`) is the last of the places inside *Tasks* in
  the sidebar (*The sidebar's four kinds*). Its rows are the list row: the state's mark, the name,
  then the state, the target date and the progress, each at a width of its own so they start together.
  Active first, then Planned, Paused, Done and Cancelled. Narrow, the state's word and the bar go,
  and under 540px of page the date and the count take a second line. *New project* is the header's
  action (`C`).
- **A project's page is the reading column** (*A note's page*): the title, the property line with its
  state, target date and progress, each opening its menu, and the goal, which is the note's own text
  in the editor. Under it, and **no part of the file**, the tasks that name the project
  (`dag-projectpage`, `src/ui/ProjectTasks.tsx`), each the task's row without the project slot: under
  the milestones in the file's order, then *No milestone*. The editor takes its own height there, and
  the page has the one scroll.
- **A milestone's heading is its twisty**: its name, its date, and *1 of 3*; its `⋯` renames it, sets
  its date or removes it. One whose every task is finished **folds and says how many it holds**
  (*2 tasks*), unless Display's *Fold finished milestones* is off.
- **A title typed under the rows lands in the project's Backlog.** *Display* draws the same tasks as
  a board instead (*A list drawn as a board*), where `N` types a task into a column.
- `npm run check:design` holds the colour: no rule for a part of a project reads a theme colour that
  is not ink, slate, paper, card or an outline.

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

Two surfaces predate the frame. The flashcards dialog has its own scrim, painted in
`color.scrim`. The rewrite dialog (`data-dag-rewrite-dialog`) lays a sheet that takes the press
outside and dims nothing.

### Find and run

**One field finds and runs** (#676, decision 2.2): `FindRun` in `src/ui/FindRun.tsx`, a `Dialog`
(`dag-find`, `data-dag-find`). It is the only surface the sidebar's *Search* row, `Ctrl/⌘+K` and `space O` open.

- **Three groups, in this order, each under a label in the label voice** (`dag-voice-label`): *Files
  and places*, *Commands*, *In the text*. A kept view is a place, listed after the app's own
  (`data-dag-find-view`). A group with nothing in it is not drawn; a label is never a
  heading with nothing under it.
- **Its last row opens Search** (`data-dag-find-search`), with what was typed, below a hairline in
  `outlineSoft`: the one door to everything the field does not show.
- **A task is made from anywhere in this field** (#730, decision T6.1): `Ctrl/⌘+K`, its title,
  `Ctrl/⌘+Enter`. There is no field and no dialog of its own. With words typed, *New task: …*
  (`data-dag-find-new-task`) is a row just above Search, its chord as keycaps; locked, it is
  `refused`. **The field does two jobs, told apart by the key that ends it**: `Enter` opens what is
  listed and never takes that row, so nothing is made by it.
- **The task lands in Inbox and nothing is opened** (`src/ui/capture.tsx`): one write, the count
  beside Inbox moving at once, the focus back where the chord was pressed, and a toast with the
  task's number and *Open* (`data-dag-caught`, `data-dag-caught-open`). One that was not made says
  why and keeps the title, with *Try again*.
- **An event is made the same way** (#746): *New event: …* is the row above *New task* wherever what
  is typed holds a name, locked it is `refused`, and `Enter` in the field never takes it (*Making an
  event*, above).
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
field draws its rows with `ListRow` and no other row class; and, for the task made from it, that
*New event* and *New task* sit in the last group above Search, that `Enter` in the field takes
neither, that the task's chord is `APP_CHORDS`' and that it lands by `landingOf`.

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

**A menu a dialog opens stands on the dialog's layer** (a pill of *New task* or *New project*): it is
portalled to `<body>` after the dialog, and `.dag-dialog ~ .dag-tasks-menu` puts it on
`--dag-ui-layer-modal`. On the popover layer it is drawn under the card, where only the keyboard
reaches it.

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
- **One Escape, one thing**: the dock's `⋯` or Settings; then the words in the search; then the
  tray; then what is selected on the board — the window's one order (*The keys every page shares*).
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
| `Ctrl/⌘+Enter` | **In find and run only**: a task in Inbox from what is typed (*Find and run*). Elsewhere it keeps what it does there: a task's row finishes, a board's source is left |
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

- **Two durations and one easing.** `--dag-ui-motion-fast` (120ms) is a fill under the pointer, a
  fade, a menu or a tooltip appearing. `--dag-ui-motion-base` (160ms) is something arriving from
  outside the page: the side panel (`dag-sidepanel`), a drawer, a sheet, the dock's tray
  (`dag-library`) and a toast (`dag-toast`). `--dag-ui-motion-ease` (`cubic-bezier(0.2, 0, 0, 1)`)
  is the one easing. **An arrival leaves at once**: the frame hides and the tray and toast unmount
  with their state in the same frame, so this refresh has no exit motion; animated exits are a
  follow-up, not a third duration.
- **What the person did to their own content is instant.** Changing tab, page or view, selecting,
  typing, and a list after a sort have no transition. The motion says something arrived; nothing
  stands between a press and its result. A fill under the pointer fades at the fast duration, but
  the transition belongs to the hover state and never to the element, so becoming the front tab,
  the current page or a selected row is instant both ways.
- **The page under a panel is redrawn once at its new width, never animated.** The panel takes its
  width in the layout at once and only its `transform` and opacity move, so a board is laid out once
  when the side panel opens and not on every frame (`e2e/side-panel.spec.ts` counts the canvas's
  published width). **A page arriving is not a press**: a tab brought forward with its Details open
  un-hides the panel without the entrance, which is only for the tenant being opened on the page
  already in front.
- **A loading line waits one beat.** `LOADING_BEAT_MS` (400ms, `src/ui/tooltipPlace.ts`) is the only
  delay: the frame draws at once, and only a wait that outlasts the beat says a line. It is the
  tooltip's delay too, so a fast local read shows nothing at all.
- **Nothing loops except work in flight.** The three spinners, a task's mark while an agent works
  it (`--motion-turn`, *A task handed to an agent*) and the *Saved* tick's fade have a period rather
  than an arrival duration; the refusal's shake (`dag-readonly__pill--shake`) and a new task row's
  highlight (`dag-tasks__row`, and a card's on the board) are one answer each. Those six values are the chrome-local
  `--motion-*` names in `24-motion.css`, so **every transition and animation reads a name and no
  rule types a time**; `check:literals` fails a seventh.
- **Reduced motion turns movement off.** One `prefers-reduced-motion` block, the last rule in
  `chrome.css`, zeroes both duration tokens and stops the three spinners (#206) and the turning
  mark (#733), so everything that reads them is still. `e2e/motion.spec.ts` reads the computed durations of the new arrivals both
  ways.

## Icons

- **The chrome's glyphs are Lucide** (`lucide-react`), stroke width 2 with round caps and joins:
  - 14px inside a button, a row or a toast's action;
  - 16px in the dock, the top bar, and as a toast's or dialog's mark;
  - 12px inside a chip.
- A glyph is `aria-hidden`. Its name is on the control (`IconButton`'s `aria-label`), never on the
  `<svg>`.
- At rest a glyph is `slate`. It takes `ink` on hover, `accent` when it marks an action the person
  can take (`dag-icon--accent`: the dock's sparkle, Generate, Rewrite), and `dangerText` in a
  danger control.
- **An icon-only control is an `IconButton`**, so it has a name and a tooltip. A control that has to
  be understood at first sight gets words (a `Button` with an icon before them).
- **A task's state is one mark of seven** (`TaskGlyph`, #716, drawn by #723), the same everywhere a
  task is drawn — a row, a card, an embed, the sidebar, the calendar, a menu — and **told apart by
  shape alone**: a ring **dotted** for Inbox, **dashed** for Backlog, **open** for Todo, filled
  **half** for In progress, **three quarters** for In review, **full** for Done, and **struck**
  through for Cancelled. It is one inline SVG in `currentColor`, not a Lucide glyph, and nothing in
  it has a hue of its own (`test/task-marks.test.ts`; `e2e/tasks.spec.ts` tells the seven apart in
  greyscale, in one ink). All seven are `slate` (#734, T7.1): no state is told by a colour. Never a
  word in its place where a row has room only for the mark: the state's name is its tooltip and its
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
