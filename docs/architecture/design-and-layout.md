# Design rules and layout

> Design rules, the three ELK knobs and the six layouts that are not ELK's, what `data-dag-ready` means, and what was refused.

## Design rules

The diagram types share a handful of **design** rules, and some are enforced in code rather than
left to the author: a group's hue is inherited by what is in it, an edge takes its hue from its
source's group, and an edge into a `stop` node is drawn in the danger colour. See `finalize()` in
`src/dsl/common.ts`.

**There is no author-chosen accent.** "One blue thing per diagram: the subject" described `focus`,
an accent ring the author set, and it is gone — the accent now marks the card under the pointer and
nothing else. It was the one status that said something about the author rather than about the
system, it meant "the subject" in eight dialects and "where a record sits" in `state`, and one mark
cannot carry two meanings. `focus` and `current` still parse, warn `W_RETIRED_FLAG`, and are
ignored, so an old board draws. The properties view offers "Update it" for them — on the card that
wears one, and for the whole diagram in the item view — which takes the flag off (*Controls on the canvas*,
`editing.md`).

**A theme is the reader's, not the board's.** Every board draws in the theme chosen in Settings →
This vault → General (Appearance), or the one a `?theme=` URL names; a `theme:` in a board's frontmatter
changes nothing on screen. The line is ordinary frontmatter and stays in the file untouched — opening
a vault never writes a byte — so a board written before this decision keeps its text and simply draws
in the reader's theme. **It is not a diagnostic either**: a person has no action for a frontmatter
line that changes nothing, and the rule here is that a person only sees problems they can act on —
a one-click removal needs a control to sit in, and the Layout tab holds only the flow's two numbers,
so there is none. Snapshots and the
CLI's exports open `?snapshot=1`, which reads no preference, so they use the app's default theme
unless the URL names one. This is the same refusal as the accent one layer out: a document may not
decide how its reader sees it, and one vault must look the same board to board.

**Four themes ship, and the two Neutrals are monochrome** (#708, decisions 8.0 to 8.2 of the design
refresh). Paper (`paper`, *Light*) and Paper Dark (`paper-dark`, *Dark*) keep their warm greys and
Inter; Neutral (`neutral`) and Neutral Dark (`neutral-dark`) keep the system's typeface and are black,
white and the greys between. In the Neutrals the accent is ink: the primary action is the darkest
shape in light and the lightest in dark, with `card` text, and the focus ring, a selected row's
outline and tick and a link's underline are ink. Danger, warning and success keep their colours and
are the only hues in the window; the ten diagram hues are greys, so a kind is told by shade, size and
label. `check-theme` holds every theme to the same roles, and a PDF printed from either dark theme
opens in the light default, since a dark theme's ink would print as pale text on white
(`paperTheme()` in `src/theme/useTheme.ts`).

**The chrome has its own scale, apart from the diagram's** (#205). `theme.ui` holds the app's font
sizes and line heights, two weights, corners, three elevations, five layers, two durations and an
easing, control heights, the focus ring and spacing; `applyTheme()` writes them as
`--dag-ui-<group>-<step>`, with the group's unit (`UI_UNITS`), and `check:theme` proves every theme
has every group. They exist so the chrome stops typing its own numbers and stops borrowing the
diagram's: before, `--dag-metric-radius-chip` was every button's corner, so a theme could not round
a chip without rounding the app. `check-literals.mjs` counts the rules in `chrome.css` that still
type a font size, corner, shadow, layer or duration, against `scripts/chrome-literals.json`, and the
count may only fall. Every step is the value the chrome already used most, so a rule that moves onto
a token draws the same. **Motion moved first** (#206): every transition and entrance reads `fast` (120 ms) or
`base` (160 ms) and the one easing, and a single `prefers-reduced-motion` block — the last rule in
`chrome.css`, so it outranks a spinner's own `animation` — zeroes both durations with `!important`
(the theme writes them on `<html>`'s own style) and stops the three spinners. After #682 the
arrivals are one rule too: the side panel, a drawer, a sheet, the dock's tray and a toast arrive at
`base`; a menu, a tooltip and a fill under the pointer at `fast`; a tab, page or view change,
selecting, typing and a sorted list stay instant. The fill's transition lives on `:hover`, so a
state change is instant even while the pointer is on it. The panel takes its width in the layout at once
and moves with `transform`, so the page under it is redrawn once, never per frame. The periods that
are not arrivals — the three spinners, the *Saved* tick's fade, the lock pill's shake (#216) and a
new task row's highlight — are chrome-local `--motion-*` names, so every transition and animation
reads a name and `check-literals` fails a rule that types a time. `e2e/motion.spec.ts` reads the
computed durations both ways. **Elevation and layers moved second**
(#206): `chrome.css` has three shadows (`raised` for a lift, `overlay` for a menu, popover or floating
panel, `modal` for a dialog) and five layers (`chrome`, `popover`, `modal`, `toast`, `tooltip`); the
local `--elevation` is gone. A `z-index` of 1–9 orders siblings inside one component and is not a
layer; a shadow with no blur (a ring, an accent bar), an inset one and `--focus-ring*` are not
elevation, and `check-literals.mjs` does not count them. Both counts are zero. A popover portalled to
`<body>` out of a dialog (the model picker) is `modal + 1`. `e2e/layers.spec.ts` reads the computed
layers and shadows.
**Corners moved third** (#206): the chrome no longer reads `--dag-metric-radius-*`. A corner is chosen
by role: `control` (9) for buttons, fields, rows and tabs, `surface` (12) for cards, menus, popovers
and docks, `dialog` (16), `pill` (999). What stays literal is a box too small for 9px (a checkbox, a key,
swatch, inline code, a progress bar), the diagram's selection ring, and the `50%` circles.
**Type moved last** (#206): every font size reads `--chrome-text-*`, the theme's `--dag-ui-text-*`
steps (11, 12, 13, 14, 16, 20, 26 px; 12.5 became 13, 11.5 became 12, 10.5 became 11, 15 is 14 or,
on a title, 16) at the person's **Text size** (#325, `--text-scale`), a leading that goes with one
reads `-leading-*`, and a weight is `regular` or `strong` (500 and 700 became 600).
`button { font: inherit }` is in `base.css` once. What stays typed is not chrome type: the diagram's
`--dag-type-*` on the pending, error and broken cards and a card's markdown, the lockup's `calc`,
an `em`. `e2e/type.spec.ts` reads one size for `.dag-more__item` in three menus.
**A row became a size, and type four voices** (#663, decisions 5.1 and 5.2 of the design refresh,
#652). `ui.row.list` (36) is a line of a page's list and `ui.row.sidebar` (30) a row of the sidebar
or a menu, and `ui.row.prop` (32, #670) one property line in Details; the chrome reads them as `--chrome-row-*`, at the person's Text size like the words, and
under 720px a row is `--dag-ui-control-touch`. `check-literals.mjs` lists every list the chrome draws
and fails on a row height typed as a number — a task had been 39px and a Home file 30, with nothing
saying either. The voices are four classes in `chrome/01-base.css` (`dag-voice-title`, `-label`,
`-row`, `-fact`), told apart by weight and tone; heavy weight inside a list is the current row or
what needs the person, and nothing else. `e2e/text-size.spec.ts` measures the rows at all three
steps, and that the sidebar's virtual tree places its rows at the scaled height.
Which of these a screen should use for what — colour roles with their measured contrast, the type
scale, the controls, the layers, focus, motion, icons and the voice — is [`DESIGN.md`](../../DESIGN.md)
at the root, held to the code by `check:design`.

**One toast and one dialog frame** (#208). Every notice the app raises is a `Toast`
(`src/ui/Toast.tsx`): an icon, **one line** of message, its actions, a ×, in one stack at the bottom
centre of the page — right of a docked sidebar, above a board's dock — on `--dag-ui-layer-toast`.
Three at most are drawn; an older one waits under them. A name in the line is a `ToastName`, which
gives way in its middle (`Quarterly planning for…data teams`) with the whole name its title, so a
sixty-character file name is still one line. A toast is declarative: the component that owns the
state draws one where it drew its notice and it is portalled into `ToastHost`'s stack in `Shell`,
so the trash notice, the problems dock, a refused upload, the note's states and the logs question
kept their own logic and lost their own boxes. A toast with a `timeout` is held while the pointer
or the focus is on it; one without stays for as long as what it says is true. Every dialog is a
`Dialog` (`src/ui/Dialog.tsx`), the Settings modal's frame lifted out: a portal on the body on
`--dag-ui-layer-modal`, one scrim, Tab kept inside, Escape and a press outside to close, every key
stopped at its edge, and **the rest of the document `inert`** while it is up — all but the dialog
and the toast stack, which sits above it. Settings, Feedback, Search and the logs question's *What's
sent* use it. The read-only lock has no notice to move: #231 made it one pill in the top bar.

**Empty, failed and loading are one form** (#665, decisions 5.0 and 5.4 of the design refresh). A
state is a heading that says it, one sentence and at most two actions, at the top of the page's
reading column where its content would begin — `StateForm` in `src/ui/StateForm.tsx`, with the
title voice, `slate` body text and the chrome's buttons. No picture, no centred card and no spinner.
A file that could not be read is a page that keeps its tab; the lost server takes the page; a list
with nothing in it says so where its rows would begin. **Loading waits for a beat**: the page's
frame draws at once, its body stays blank for `LOADING_BEAT_MS` (400 ms, beside the tooltip's delay
in `src/ui/tooltipPlace.ts`) and then one quiet line says what is being read (`LoadingLine`, or
`PageLoading` for the body). A fast local read shows nothing at all. Work with a length shows a
count and a bar (`Progress`); a working control says what it is doing in its own words and holds
its width. The state's column is the 650 px one decision 4.0 agreed; the beat is depth 6's one
number (#682), `LOADING_BEAT_MS`, read by every page's loading line.

**The scrim is `color.scrim`** (#684), a role of its own in every theme, translucent and dark: a
theme can tune its shadows (`color.shadow`) without moving what its dialogs dim the page with. The
two began as one value, so the split changed nothing on screen. The mixes of `ink` the frame
replaced (10% for Settings, 14% for Feedback, none for Search) *lightened* the page in Paper Dark,
whose ink is near white. The frame (`.dag-dialog`) and the flashcards dialog paint it;
`check-theme.mjs` refuses an opaque one, and `e2e/layers.spec.ts` holds that both read the role and
not the shadow. **Paper's accent is #235EDF** for the same issue: `accent` is text, and it reads at
4.5:1 on every ground in every theme (`test/accent-contrast.test.ts`; the ratios are in
`DESIGN.md`).

**The chrome's buttons are two components** (#207), `Button` and `IconButton` in
`src/ui/controls.tsx`, beside `Switch`, `Check` and `TextField`. The shell had 42 mixes of height,
corner, size, weight, fill and border, 16 to 37 px tall, and four kinds of primary — white with an
accent border, pale, solid and round. Now there are four variants — `primary` (solid accent: the one
action a card asks for), `secondary` (bordered, the default), `quiet` (no box) and `danger` — and
three sizes, `sm` 24, `md` 30 and `touch` 44, from `--dag-ui-control-*`, with the corner
`--dag-ui-radius-control` and the words `--chrome-text-*`. **Under 720px `md` is `touch` by
itself**, in the stylesheet, so no screen has to remember to grow its buttons on a phone; `sm` was a
choice and stays small. The classes are `dag-button--<variant>`, `dag-button--<size>`,
`dag-icon--<size>` and `dag-icon--danger`; a bare `.dag-button` is still the secondary at `md`, for
the screens that have not moved yet. `IconButton` is square and quiet, **needs an `aria-label`**,
and its tooltip is the drawn one (`Tooltip`) saying that label — or `tip` where the accessible name
carries more, with `shortcut` for the chord. A `title` passed to it is kept as the one tooltip and
none is drawn: that is how a control says a sentence rather than a name (*New*'s list of kinds, the
lock's hint). Without a label it renders nothing in development and says why on the console; a build
renders it anyway, since a missing control is worse than an unnamed one. `test/controls-button.test.ts`
holds the classes, the pass-through of every `data-dag-*` and the refusal.

**A control says its state without a hue** (#666, decision 5.0). A switch was a grey fill off and
an accent fill on, so in greyscale only the knob's position told them apart; it is now a 1.5px
outline off (knob left, slate) and a filled accent track on (knob right, card), in the same 32×18
box. A check was already an outline against a filled tick and stays so; only its off state became
transparent inside the outline. A field with focus used the accent ring; it is now a 2px ink border
whose padding gives back the pixel, so the 30px box does not move. A refused field wears the same
border and its reason under it (`problem=` on `TextField`), `aria-invalid` and `aria-describedby`
pointing at the sentence, which is `role="alert"`. `Button` grew `busy` and `busyLabel`: both labels
sit in one grid cell, so the box is as wide as the longer one before the press and does not jump;
while busy it is `aria-busy` and disabled. Danger stays its words plus a question before it acts;
its hue is depth 7. `e2e/controls.spec.ts` reads the computed fill, border and knob; the refused
field is held in `e2e/board-settings.spec.ts` and `test/controls-textfield.test.ts`; the busy
width in `e2e/feedback.spec.ts`.

The shell is on them: the sidebar's square tools, its close, the top bar's sidebar toggle,
Assistant and `⋯`, the home card's *Unlock* and the no-vault card, the dock, the zoom bar, the vault menu's forms and
*Remove from the list*, the lock's *Unlock*, and every toast's actions and × — the `Toast` takes
`Button`s as its `actions` and draws its own × as an `IconButton`, so a notice has no button family
of its own. What stays a `<button>` says why where it is: a row of the sidebar or a list (full width,
an ellipsis, the column's hover), a menu item (moved by the arrow keys), the vault switcher (a
picker's trigger), the wordmark, the folders and the title in the top bar (words that go somewhere),
the home card's and the empty board's tiles (a key under each name), Home's *Recent* and *Due
soon* rows, the selection bar's labelled *Move*, *To vault* and *Trash* (#215: words in the bar's own
tool box), and the dock's *Locked* chip (a word and a glyph in
the dock's own rhythm). Out of scope: the
buttons inside the diagram, Settings (#186), the page foot and the problems dock; the other local
families (`dag-prompt__btn`, `dag-run__button`, `dag-chat-send`…) fold in one screen at a time.

## Layout, per diagram type

Three knobs in `theme.metric.elk`, and each exists because a board looked wrong without it:

- **`aspect`** — the shape to aim for. Without it an architecture diagram is one 2400px row (the
  delivery chain beside the cloud). ELK folds a long chain into rows to hit the target.
  **`aspect: 0` turns wrapping off**, which is what `state`, `flow` and `activity` want: a funnel
  that wraps stops reading as a funnel, and ELK reorders the states to fit the target rather than
  leaving them in the order they were written. A `mindmap` is `0` too: it was `1.2` until 0.4.0,
  and ELK folded any map wider than that into rows, drawing grandchildren under the root, left of
  the topic they hang from. Big maps are tall and never tripped it; the small map a person grows
  from the keyboard always did (`e2e/mindmap.spec.ts`, *a small map is never folded*). **A board can override it on the fence** — an
  `arch` item opened `{#pipeline aspect=0}` — **and a diagram's two side handles now write it**,
  which is what a person pulling a diagram wider is actually asking for — because the theme's figure
  is a house default for the type, not a fact about every diagram of it: a pipeline drawn as `arch` really is one chain, and the fold that
  saves the average architecture diagram is what destroys that one. Anything but a number ≥ 0 is
  `EB_BAD_ASPECT`. The item view's *Wrapping* select writes all three states — off the line, `0`, a
  ratio — and the problems dock's repair for `EB_BAD_ASPECT` takes the bad value off (`editing.md`,
  *Settings that had no source-free way in*).
  A wrapped chain's back edges are ELK's least trustworthy routes: the one that closes a cycle is
  laid out for the sides of the wrap, and it is drawn only while it misses every card once our
  anchors are on it — otherwise the curve is, and the item grows to hold it (#408).
- **`hierarchy`** — `separate` lays each group out on its own and then arranges the boxes; `include`
  is one global pass. `separate` is what makes the ERD look hand-drawn: domains side by side,
  entities stacked, every group hugging its content. Under `include` one direction serves both axes
  and groups come out hundreds of pixels taller than what is in them. `include` still wins where the
  diagram really is one flow.
- **`colGap` / `rowGap`** — ordinary spacing.

A fourth knob is the *author's* rather than the theme's: **`col=` on a node** switches on
`elk.partitioning.activate` and pins how far along the flow that card sits, while ELK still chooses
where in the layer it goes. It is a rank rather than an index and the option is absent when nobody
wrote one — see *Dragging a card* for both, and `docs/dsl/common.md` for the grammar.

**Cross-boundary edges are hoisted** to the nearest sibling ancestors before ELK sees them
(`hoist()` in `elk.ts`): ELK ignores an edge whose endpoints are not siblings, and without the hoist
the groups look unconnected and stack in a column. The router still anchors the real endpoints, so
the drawn edge starts on the entity it belongs to.

That applies to **every** type, not just the `separate` ones, and it did not until a data pipeline
was drawn as `arch`. `SEPARATE_CHILDREN` is ELK's default and nothing here sets `hierarchyHandling`,
so an `include` diagram is in the same mode — `include` decides only whether a group gets its own
direction and spacing. Hoisting was gated on it anyway, so an `arch` whose flow *ran through* its
groups had every one of those edges dropped from layout: the sources group was placed below the
cloud it fed, Power BI above it, and no amount of rewriting the board could move them, because as
far as ELK could see nothing connected them.

**Six layouts are ours, not ELK's**, each because the diagram has an axis ELK has no concept of —
or, in the last two's case, because it has no axis at all and because its axes are numbers:

- `layout/lanes.ts` — `flow` and `activity`. A swimlane has two axes: the column is how far along
  the flow you are, the band is who does it. ELK's `partitioning` orders layers *along* the flow,
  not bands across it. The bands are sized from the cards and the lines are routed after, so the
  bands are then grown to hold what was routed: a loop back to the first column bows over the top
  band and a self-loop stands above its card, and a box taken from the bands alone cut both off with
  their labels (#407). `routeReach` and `labelReach`, grown from the bands' box, say how far past it
  anything reaches; room above or to the left moves every card and routes again, room below or to
  the right only grows the outer band. A diagram whose lines already fit moves by nothing.
- `layout/sequence.ts` — columns across, a clock down. One pass over the event list; the order in
  the file is the order on the page, which is the only property a reader relies on.
- `layout/timeline.ts` — x is real time (linear in days, not one column per entry), y is a packing
  problem.
- `layout/gitgraph.ts` — a column per commit, a lane per branch. Both ordinal, and ELK would
  reorder the commits to reduce crossings, destroying the only ordering the diagram has.
- `layout/sketch.ts` — `sketch`, and any fence opened `layout=fixed`. The coordinates are the
  author's, so there is nothing to compute; see *The free canvas*. Its branch is **first** in
  `layoutGraph`, and has to be: `layout=fixed` on a `flow` fence means the bands stop placing
  things, and a check made after the lane branch would never be reached.
- `layout/chart.ts` — `chart`. Nothing here is a *thing being placed*: a bar is a value on a scale
  and where it goes is arithmetic, so this is a scale, a run of rectangles and an arc rather than a
  packing problem. It never reaches `layoutGraph` at all — `client.ts` branches on
  `model.kind === "chart"` before ELK, synchronously, as it does for `sequence`. See *Charts*.

`sequence` and `chart` are the two dialects whose **model is not a `Graph`** — `dsl/sequence.ts` →
`SequenceModel`, `dsl/chart.ts` → `ChartModel`. Two messages between the same pair are two moments,
not one relationship drawn twice; and a series is not a group. `OWN_MODEL_TYPES` in `ir.ts` is the
list and `hasGraph()` in `parse.ts` the predicate every guard that means "not a `Graph`" now calls.
`Layout` in `layout/types.ts` is the union; `DiagramItem` branches on `kind`.

## `data-dag-ready` means *finished*

The snapshot script and the Playwright gate both wait on it, and the bar is higher than it looks:
**every item has reported its own measured size**, which for a diagram happens only once its layout
comes back. The earlier version waited on "every item has a position", which is true the moment a
board is parsed — items get a placeholder box — so a snapshot could catch a board of empty frames.
Two related rules follow:

- **`main.tsx` waits for `document.fonts.ready` before the first render.** Sizing measures text, so
  a layout computed against the fallback face is a *different layout*. Measuring twice and
  re-laying out is worse: the diagram visibly resizes after paint and a screenshot catches neither
  state.
- **`npm run e2e` fails on any console output.** The dev-only size assertion in `DiagramItem`
  reports through `console.error` when a card renders at a different size than it was laid out at —
  a check no screenshot comparison would catch, because a uniformly-too-tall diagram looks fine
  until two cards touch.

## Deliberately out

Each of these was *refused* rather than deferred:

- **A coordinate inside an automatically laid out diagram.** A `sketch` or a `layout=fixed` fence is
  where one belongs and Detach is how a diagram becomes one; there is no half-way, because ELK's
  `INTERACTIVE` strategies take a coordinate as a hint and hand back a card somewhere near it, and a
  file that claims a position the drawing does not have is worse than no position at all.
- **Dissolving a group.** Delete on a picked group takes its children with it, which is what
  `removeNode` documents and `restate.test.ts` freezes. Re-parenting one level up is what *ungroup*
  means, and it wants a `dissolveGroup` writer and a button of its own — see the end of *Controls on
  the canvas*.
- **A coordinate for a `gitgraph` commit, or dragging a `sequence` message.** A commit's column and
  a branch's lane are both ordinal and both the file's, so a drag there is a merge or a swap, never
  a position; a message is not draggable by construction, since only a participant header carries
  `data-dag-node`. See *Dragging a card*.
- **A custom colour.** Ten hues, and `check-literals.mjs` is why: a hex typed into a board is a
  colour the theme does not own, and the swatches are `HUE_ORDER`. A chart is where that costs the
  most and it still holds: `color.chartHues` is seven *names*, and past the seventh a series draws
  muted with a `W_CHART_MANY` rather than taking a generated eighth.
- **A sequential or diverging scale.** No theme has a ramp — a hue is one colour plus a runtime
  `color-mix` tint, by design — so "light to dark in one hue" has nothing to be made of, and the two
  places that want one (a heatmap, a choropleth) are not among the four forms. Categorical is the
  only encoding a chart has, and the doctrine's own rule about it (fixed order, never cycled) is
  what `chartHues` implements.
- **Darker chart-only hue steps for `paper-dark`.** Every one of the ten hues fails the
  doctrine's dark lightness band — they sit at OKLCH L 0.68–0.73 against a 0.67 ceiling, because
  they were tuned to read as *text* on a dark ground rather than as marks — and no subset or reorder
  fixes a per-swatch check. A second set of steps is the fix and it is a **design-system** decision,
  not a chart's: the theme's hue set is one colour per hue on purpose, and the first thing to add a
  second should not be the fourteenth diagram type.
- **`tabular-nums` on the ticks**, which the doctrine explicitly asks for. Canvas `measureText` does
  not apply the feature, so the rendered width would stop matching the measured one — and the left
  margin *is* the widest measured tick, and "no two labels overlap" is an invariant of the layout
  rather than a hope. A typographic improvement that silently breaks the two things holding the
  drawing together is not one.
- **An icon on a series or a slice.** `icon=` parses, is checked against the icon vocabulary, and
  draws nothing: a chart's key is a swatch, which is the identity the marks already carry, and a
  brand mark may not be tinted — the vendor packs' licence rule — so it would name a series
  in a colour that is not that series'. The value is read rather than dropped, so a board that
  carries one keeps it.
- **A second `data-dag-node` for the legend row.** A legend row names a series that already has one,
  and two elements answering for one id is exactly the namespace hazard this file has now recorded
  three times: `nodeUnder` would find whichever came first in document order. `data-dag-title-of` on
  the label is what makes a legend row pick and rename instead, which is one hook rather than a
  second identity.
- **Un-hiding from the canvas.** `hidden` has a checkbox and a key, and both are one-way: a hidden
  item leaves `selected`, so nothing on the board can reach it to turn it back on. The file can, and
  that is the only route today.
- **The candidates-and-cost label placement**, which `src/quality/` already measures.
