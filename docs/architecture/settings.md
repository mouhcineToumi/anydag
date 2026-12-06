# Settings

> Preferences, the Settings modal, and why a snapshot reads none of them.

## Settings

What the *app* does, as opposed to what a board says. A board file is the document Claude reads and
every gesture on the canvas is a write to it; these are the other thing — preferences about this
window that no board should carry. `src/settings/store.ts` owns the keys, `Settings.tsx` the modal,
`tabs.ts` its tabs and `panes/` one file per tab. `saved.ts` is the one announcement a write makes and
`feedback.tsx` turns it into the tick beside a row, the modal's single polite live region, and the
toast a reset raises. The gear at the
sidebar's foot or `ctrl+,` opens it on the last tab this browser had open, the vault switcher's
*Vault settings…* on *This vault → General*, and a board's `space ?` (and the dock's `⋯`, and find
and run's *Keyboard shortcuts*) on *You → Keyboard shortcuts*. It is the one door to all of it
(*Settings* in `DESIGN.md`, which `check:design` holds).

**The tabs are grouped by where each setting is kept**, which is the line the group headings draw.
*You* is the person's, the same in every vault, kept in the app's home. *This computer* is this
machine's alone. *This vault* is stored with the vault and switches when it does. **There is no
group for one document** (#670): a board's layout, like a task's status or a note's tags, is a property
of that file, and is changed in its Details (*Details* in `DESIGN.md`). **There is nothing outside the
three groups** (#678): *Privacy*, *Keyboard shortcuts* and *About* were links at the foot, and are tabs
of the group each belongs to. The grouping itself moved nothing in storage; #191 moved two things to
*You*, below. The tab ids did not change with their places or labels, so a remembered tab and a
request that names one still land.

| Group | Tab | Holds |
|---|---|---|
| You | Appearance | the theme, the **text size** — the person's, in every vault (#191, #325) — and which of the sidebar's five places are shown (#674) |
| | AI | the AI features switches — a master switch and one per feature (#296, *Turning AI off* below) — then one searchable model picker and one effort scale, shared by the prompt cards, Rewrite, Generate flashcards, and what a new Assistant chat starts on — the person's, in every vault (#191) |
| | Calendar | the time zone times are shown and written in, where a week starts, and which kinds the calendar shows — the Calendar page's own switches, through one hook |
| | Quizzes | the quiz practice threshold, kept with the practice records in the app's home and written through `/api/practice` |
| | Keyboard shortcuts | every shortcut (`ShortcutList` in `src/edit/Shortcuts.tsx`), whose one home this is: there is no sheet of them over a board |
| This computer | Providers | every provider in its own row, with its logo, a status pill (Ready, Needs a key, Not signed in, Not installed, Needs an address…) and what it takes to set it up: in the desktop app a key field, and for OpenAI-compatible its address and model too; in a browser, the variable the server reads. *Save and test* stores, waits for the server, then makes one short call. *Check again* asks afresh. The tab carries a dot when a provider in use cannot answer |
| | Other calendars | the person's other calendars (#738): each by its name and how its last read went, with *Read again* and *Remove…*; under them a name and an address to add one, or *Choose a file…* to read a calendar file once. The address is a password field, sent once and never shown again: it is kept in the app's home on this machine (`<home>/calendars.json`), never in a vault, never synced, never in the settings bundle. See *Other calendars* in [`tasks-projects-calendar.md`](tasks-projects-calendar.md) |
| | Privacy | whether this install sends anonymous logs, where to, and what they hold — the server's answer, see *Logs*. **Drawn in every build**: with the `cloud` switch off it is the toggle and one line saying logs are not sent from this version yet, and the choice is kept for the first build that can send them (#326) |
| | About | the build's `VERSION` and the server's; in the desktop app, also **Updates**: what the check found, when it last got an answer, *Check for updates*, and, when a check failed, a sentence about what to do; and the **Update channel** — Stable, Beta, Nightly, the version's own by default — kept by the shell on this machine (`update-channel.json` in the app's home, never a vault's and never synced), with the confirmation a downgrade asks for (#525; `desktop/updates.ts`, [`desktop.md`](desktop.md)). Not drawn in a browser, or in a desktop run with nothing packaged |
| This vault | General | the vault's name, location and facts, "When a board has an error", the trash's retention, and Close vault — never deleting the folder |
| | Files | the attachments folder, the **templates folder** (`dag:templates`, empty is `Templates` when that exists — see *Note templates* in [`notes.md`](notes.md)), the **tasks folder** (`dag:tasks-folder`, empty is `Tasks`, made by the first task — *Tasks* in [`tasks-projects-calendar.md`](tasks-projects-calendar.md)), whether a rename updates the `[[wikilinks]]` to it, how a pasted image lands, and the open board's unused images |
| | Tags | the vault's tags (#327): each with its colour (the dot opens the swatches), its name, how many documents carry it or *Unused*, and a quiet `⋯` to rename — onto an existing tag, a merge — or delete. No *New tag*: a tag is created where it is used. Kept in `.anydag/tags.json`, written through the tag routes and never through `PUT /api/vault/settings`; see *Tags* in [`tasks-projects-calendar.md`](tasks-projects-calendar.md) |
| | Export | the export's PNG detail, paper and margin, where importing is, and the largest attachment and its types this server takes (read-only) |
| | Sync | the vault's link to a sync server — only when the build's `cloud` switch is on. Linking is long work (*A link outlives Settings* below) |
| | Agent access | the command that connects Claude Code, Claude Desktop or another MCP client to this vault, with a **Read only** switch that adds the server's own `--read-only` |

**Long work lets go of the dialog; a moment of work holds it** (#678, decision 5.0). Saving a key,
pairing a device, *Sync now* or revoking one stays in the pane that asked. Linking a vault does not:
see *A link outlives Settings* in [`sync.md`](sync.md).

**A saved copy that could not be read is said once (#851).** `pull()` runs before the app mounts, so
it cannot draw anything: when the two reads fail it leaves `settingsUnread()` set (`sync.ts`) and the
app opens on this browser's copy as it always did. `SettingsUnread` (`src/ui/SettingsUnread.tsx`,
drawn by `Shell`) then says it as a toast in the alert role — *Settings not read. Using this browser's
copy.* (one line, which the toast never wraps; its title holds the same words) — with **Try again**, which reads the saved copies once more
(`readSettingsAgain`) and, when they answer, adopts them and loads the page again, because every
component read its preference from this browser's copy as it mounted and nothing listens for a saved
one arriving. While they still do not answer the toast stays; its × says it is not wanted again on
this page. With the settings' sync switched off nothing is read, so nothing is said.

**The theme and the AI choices are the person's (#191).** Both used to be the vault's, so opening a
second vault changed how the app looked, and the Assistant could start on another provider. Now:

- **The theme** is `dag:theme` in the person's half of `PREF_KEYS`, not in `VAULT_PREF_KEYS`. It is
  stored bare, never as `dag:theme@<vault>`, and a new vault no longer copies one (`SEEDED`).
- **The AI choices** are the settings object's `llm` and `assistant`, kept under `dag:ai` (one JSON
  string in the person's bundle). `store.ts` still hands every reader one `Settings` and takes every
  write through `writeSettings`; only where a section is stored moved. `PERSON_SECTIONS` are read
  from and written to `dag:ai`, and the rest go to the vault's `dag:settings`. A write to one never
  rewrites the other. The vault's bundle carries `vaultPart` only.
- **The carry-over** is `migrate.ts`, run by `pull()` before the app mounts, with sync on or off. When
  the person has no theme or no `dag:ai` yet, the open vault's old value is taken once: from its
  bundle as the server holds it, else from this browser's `key@<vault>` copy. A value the person
  already has is never written over. The vault's own copy is left in place for an older app version,
  so nothing is lost. The first vault opened after the change is the one whose choice carries over.
- **The MCP `generate` tool** reads `dag:ai` from the app's settings, and the vault's old `llm` only
  when that is absent. The `settings` tool lists `dag:theme` and `dag:ai` at the `app` level.
- The old tab id `vault-ai` opens *AI* (`LEGACY_TABS`).

**The text size is the person's too, and it is one step for two places (#325).** `dag:text-size`
holds `small` or `large`, and an absent key is `default` — which is why the tab's reset removes the
key rather than storing the word. It is in the person's half of `PREF_KEYS`, the same in every vault,
and it follows them to another browser like the theme. `src/ui/textSize.ts` is the three steps, the
read and the write, and the one place that puts `data-dag-text-size` on `<html>`: once from
`main.tsx` after `pull()`, so the chrome never paints at the old step, and again whenever a
preference changes. `chrome.css` reads the attribute as `--text-scale` and multiplies two families
by it — the chrome's own steps (`--chrome-text-*`, the theme's `ui.text.*`, and with them the row
heights `--chrome-row-*`, the theme's `ui.row.*`, #663) and a note's Markdown
ramp (`--chrome-note-*`, the theme's `type.md*`, restated under `.dag-note-view`). **Nothing on the
diagram surface is in that list**: a board's `.dag-md`, its cards and its edges read `--dag-type-*`
and `--dag-metric-*` straight from the theme, and the canvas has its own zoom. Two surfaces added
after the setting are chrome and follow it like the rest: the calendar's month to jump to (#350, the
small month until #741) and the
Assistant's subject chip (#323). A snapshot reads no
preference, so its attribute is `default`; a printed note, and the PDF the print dialog makes, puts
the scale back to 1 with `data-dag-printing`, so what someone keeps is not a picture of this window.
`e2e/text-size.spec.ts` measures the three steps, the board that does not move, the reload, the
snapshot, the two fixed-width surfaces above, and that the sidebar, a menu and every Settings tab it
opens hold at *Large*.

**Which places the sidebar shows is the person's, in every vault (#674).** `dag:sidebar-places` is a
comma list of the five places that are away — Home, Tasks, Calendar, Quizzes, Graph — stored as what
is away so a place added later is drawn by default. The column's own `⋯` writes it, and Appearance's
*Places in the sidebar* draws one switch per place (`data-dag-setting-place`) to bring one back; both
read it through `usePref`, so the two cannot disagree. A place put away still opens from find and
run. It is in the person's half of `PREF_KEYS`, so it follows them to another browser, and it is
never written into the vault: opening a vault still writes no byte of it.

**Tasks' places and pins are the person's too (#724).** `dag:tasks-open` says whether the Tasks row
is unfolded to its places — `"0"` is closed, and absent is open, so the week and its count are in
view for a person who has never touched it. `dag:tasks-pins` is a JSON list of `{kind, id}`: a
pinned project, by its note's id as the listing reports it so a rename or a move keeps the row, or a
kept view (#731), by its id in the vault's views. Both are in the person's half of `PREF_KEYS`, the same in every
vault, and neither is ever written to the vault. `src/ui/taskPins.ts` owns the list and its reading;
the column's twisty, a project row's *Pin under Tasks* and a kept view write them. What each Tasks
place remembers of its Filter, Order and Display (`dag:tasks-places`) is neither: this device's
alone, and never in the account or the vault (*Kept views* in
[`tasks-projects-calendar.md`](tasks-projects-calendar.md)).

The headings and the words on the tabs are the scopes: *You*, *This computer* and *This vault*.
Each heading is ink, with one short line under it in slate saying what it means — under
the third, "Saved with <vault name>. Another vault has its own." Every pane repeats its scope in a small pill beside its title, so a tab read on its
own (a narrow window shows one at a time) still says where it belongs.

**Facts are not settings.** A row that only shows a value — the vault's name and location, a version,
the trash's "30 days", a path, a server's upload limit — is a quiet label and value list with no
control and no card around it (`Facts`/`Fact` in `panes/common.tsx`). An action about a fact, such as
*Show in folder*, stays a button.

**A model is chosen with one picker, and effort with one scale.** The *Diagrams and flashcards* row
and the Assistant's *Model* row both use `src/ui/ModelPicker.tsx`: a button opening a listbox with a
search field, models grouped under the provider's own name (`src/settings/providerNames.ts`) and
each group's readiness from the route its provider list already reads, the readable name over the
raw id, the five models last chosen in this browser (`dag:model-recent`, this browser's and not a
preference that travels), an *Automatic* entry for the provider's default, and a *Custom model id…*
entry for a list that has gone stale. Choosing a model of another provider writes that provider with
it. The *Thinking* row and the Assistant composer's effort control are the same `EffortPicker`,
whose scale is Automatic · Low · Medium · High · Max; `none` is still read from an older preference
but is no longer offered, and `src/settings/store.ts` is where the stored values and defaults live.
The provider's mark is its own logo; a provider with no mark in `icons/` falls back to its name.

Four things about the modal are load-bearing:

- **It is over everything, in the app's dialog frame** (`src/ui/Dialog.tsx`, #208): a portal on
  `<body>` on `--dag-ui-layer-modal`, the sidebar dimmed under it and `inert` with the rest of the
  page. The card it replaced sat inside the page and left the sidebar live beside it. Feedback,
  Search and the logs question's *What's sent* are the same frame; a dialog asked for from inside
  it is drawn after it, on the same layer, and so above it.
- **It owns every key aimed at it.** The frame handles Escape, keeps Tab inside and stops every
  other key at its edge; the modal adds `ctrl+,` and walks its tabs on the arrows (`stepTab`); and `useEditor`, whose
  window handler runs first in the capture phase, returns on any key whose target is inside
  `[data-dag-settings]`. Without the second half, a click on a blank part of a tab left the focus on
  the modal rather than on a control, and a Delete pressed there deleted the board's selection behind
  it — which the old card could do too.
- **Every control saves as it changes, on every tab, and says so.** The row that changed shows a
  small slate `✓ Saved` for about a second and a half — a select at once, a text field after roughly
  600 ms of no typing or when it is left. The tick itself is silent; one polite live region in the
  modal announces each save once, so a screen reader hears one word rather than one per row. Each
  tab's Reset names its scope in its own text ("Reset Export to defaults") and resets what that tab
  shows and nothing else. A tab that now holds part of an old section splits the reset with it:
  General's covers the settings object's `problems`, Appearance's the person's `THEME` and
  `TEXT_SIZE`, Files and
  images' covers `paste`, `ATTACHMENTS`, `TEMPLATES` and `UPDATE_LINKS`, and Quizzes' writes the practice
  threshold back to its default through `setGraduate`. Before it resets it snapshots the values it
  will change, then raises the modal's toast, `✓ <scope> reset · Undo`, for six seconds; Undo writes
  the snapshot back through the same setters. The attachments folder, the one text field that saves
  on Enter rather than as it is typed, keeps doing that; Escape with a change in it takes the change
  back, and the next closes.
- **The tab is this browser's** (`dag:settings-tab`, written with `writeLocal`, never synced) and a
  request that names one wins. `dag:chrome` carries `{ what, tab? }` (`src/ui/chrome.ts`), and a
  request made while the modal is open moves it — the AI tab's *Add a key* opens Providers. `lastTab` maps the ids a version before the scopes
  used: `preferences` and `vault` open General, `agents` opens AI, and anything else that is not a
  tab opens the first one — a remembered `board-layout`, the tab #670 moved to Details, among them.
  Under 720px the modal is the window:
  the tab list, then one tab with a back arrow.

**Under 720px every control is a finger's.** Each tab is one page with a back arrow to the list, and
every interactive element inside `[data-dag-settings]` is at least 44 × 44 CSS px: the back and
close buttons, the tab buttons, selects, switches, text fields, copy buttons, the model picker's
trigger, the providers' buttons and Reset. A switch and a check keep the 32 × 18 and 16 × 16 picture
they are drawn at, inside a 44 × 44 input, so the target is the element's own box rather than a hit
area borrowed from a pseudo-element. `e2e/settings-phone.spec.ts` measures every tab at 390 × 844 —
the AI tab's feature pages included — and holds every tab to no horizontal scroll, the providers'
key rows and Agent access's command among them.

**The AI tab is two rows on a phone.** *Diagrams and flashcards* and *Assistant* each read as one
summary row — the provider's mark, the feature's name, and `Claude Code · sonnet · Low` from
`modelChoiceText` plus the chosen effort — and a tap opens that feature's controls in the same pane,
with *All AI settings* as the way back. The modal's own back still leaves the tab for the list. Above
720px the tab is the two groups it was; the summary rows are not drawn.

**Settings look like AnyDag, not like any app (#186).** The AI tab's groups are `Group prompt`:
the heading is the prompt card's Sparkles in small accent capitals and the box its dashed accent
edge (`.dag-prompt`), so a person who has made a prompt card sees where its model comes from. Only
the edge and the heading change; the rows inside are every tab's rows. A status is a dot and a word,
never the word alone: the providers' pills, the model picker's *Ready* / *Not set up*, and Sync's
*State* (`data-dag-sync-tone`: the sidebar mark's `ok`, `busy`, `warn`, and `off` when nothing is
linked). `settings-ai-<theme>.png` holds the look in all four themes.

**The words name the control.** Every `Field` row gives its name and hint ids and puts them on the
control as `aria-labelledby`/`aria-describedby`, because a `plain` row is a `<div>` and the visible
words named nothing (#189). A refused field says why under it, in the words its hint already used,
through `TextField`'s `problem=`; the input carries `aria-invalid` and its `aria-describedby` gains
the reason's id, so the sentence a sighted person reads is the sentence a screen reader hears
(#666). The modal's head is a `<div>`, not a second `<header>`: the page already
has a banner. The Agent access command wraps in full rather than scrolling sideways where a keyboard
cannot reach it, and is plain selectable text; the Read only switch is the server's `--read-only`,
never a flag invented for the page.

**A board's layout left Settings for its Details (#670).** *This board → Layout* was the one tab that
wrote a document rather than a preference (it had replaced the floating board-settings card in #185).
It is now the board's own section of Details, `src/ui/BoardDetails.tsx`, opened by the window row's
*Details* with nothing selected or by the board's `⋯` → *Layout* (`data-dag-board-layout-open`); see
*The board's own properties* in [`editing.md`](editing.md). It writes as the tab did, through
`Editor.setMeta`. Settings holds no document's properties, and `check:design` holds that.

Everything below is from the image card's first version, and still holds of the tabs that carry it.

**It exists because of a defect with no setting behind it.** A pasted screenshot looked soft, and the
obvious explanation — compression — was not the cause and never had been: `onPaste` reads the
clipboard with `FileReader`, `/asset` decodes the base64 and writes those bytes, and no
decoder, no `sharp`, no `toDataURL` quality argument and no max dimension exists anywhere between the
two. What did exist was **a literal `w: 520` in both `onPaste` and `importFiles`**, and
`.dag-image img` is `width: 100%` — so a 1002-pixel capture was drawn into a 520-pixel box, 52% of its
pixels, and then resampled again by whatever the board's zoom was. A "quality" slider would have been
a control that changed nothing, which is the thing this codebase refuses most often. `src/edit/image.ts`
is the arithmetic that replaced the literal.

Six things are load-bearing:

- **`?snapshot=1` reads no preference at all** — not `dag:settings`, and not
  `dag:theme` either. `scripts/snapshot.mjs`, `scripts/tidy.mjs` and every Playwright check open a
  board that way, and a picture of a board must be a fact about the board rather than about whoever
  last opened it on this machine. The guarantee held **by accident** at first, because a fresh
  browser context has empty storage; a person pointing the snapshot script at a persistent profile
  got their own theme in the picture and nothing said so. `readSettings()` and `useTheme`'s second
  argument are the mechanism. A snapshot is therefore drawn in the app's default theme unless the
  URL names one with `?theme=`, which is the explicit instruction the snapshot tools pass. The board
  contributes nothing: a `theme:` in its frontmatter is not read (issue #162). The query is read
  *per call*, never cached at module load: `App` rewrites it with `replaceState` as boards and pages
  are opened.
- **A setting is read at the moment of the gesture, never threaded through `Item`.** `readSettings()`
  is a plain function called inside `onPaste`, `importFiles`, `exportAs` and the toolbar's per-item PNG.
  `useSettings()` — a `useSyncExternalStore` over a `dag:settings` window event — exists for the two
  places that *show* a value: the dialog, and the Export menu's caption, which has to say
  `Board as PNG (3×)` the moment the scale is three. `Item` is memoised, and a preference reaching it
  as a prop would re-render every item on the board when somebody changed the export scale. The hook
  caches its snapshot because `readSettings()` parses a string into a fresh object every call, and
  `useSyncExternalStore` compares by identity — uncached, it re-renders forever.
- **The placement rule is the setting; there is no compression to reduce.** `screen` (the default) is
  `naturalWidth / devicePixelRatio` — the size it was on the screen it came from; `pixels` is its own
  pixels, for someone who wants a 2× capture sharp at 50% zoom; `width` is one fixed number, which is
  what the app did before. The floor is one grid step, so a 1×1 tracking pixel does not become an item
  too small to select. The fence still carries an explicit `w=`, so the *file* says what the image is
  and `flow.ts` never learns a preference exists.
- **`paste.maxWidth` is the only thing here that can lose a pixel, and it is off.** Over it, the image
  is resampled once through `createImageBitmap(file, { resizeWidth, resizeQuality: "high" })` and
  re-encoded — **as PNG, always**, because what lands on this board is a screenshot with text in it.
  **An SVG and a GIF are never resampled**: a vector has no pixels to lose and a canvas would drop
  every frame but the first. **And only a paste is**: an image imported or dropped from the computer
  is an attachment, kept exactly as it was uploaded, and the placement rule decides only its `w=`.
- **The theme `<select>` became the gear** — net zero in a row that was thinned deliberately. The
  theme keeps its own `dag:theme` key and its two sources in the same order (`?theme=` beats the stored
  choice, then the default): it is the one preference with an explicit URL source and its own test,
  and folding it into the object would be a migration for a key that is not wrong. **A board is not a
  third source.** Its `theme:` was one until issue #162, which made a document able to override the
  person reading it and the same vault look different board to board; the line is still parsed as
  ordinary frontmatter and left in the file untouched, and nothing reads it or writes it.
  Choosing a theme while a `?theme=` is present clears the query key, because choosing now is choosing.
- **The modal takes focus and owns its own Escape.** `typing()` in `useEditor` counts a focused
  `BUTTON`, `SELECT` or `INPUT` as somebody typing and leaves the keys alone — correctly — so the
  moment a person touches a control in the dialog the window's Escape chain can no longer see the
  key. The modal handles it and stops it, which keeps the chain's order intact: the innermost thing
  held is the first thing let go. It opens with the focus on its open tab, so its handler hears the
  key from the start; the window handler's `[data-dag-settings]` branch is what closes it when the
  focus has somehow left.

**Storage — the unused-images row on Files — is the one thing in Settings that is not a preference, and it is scoped to a board.**
Deleting an image item removed its fence and left `paste-<sha1>.png` on disk; nothing swept, and only
deleting a whole board took its `.assets/` with it. `unused` in `server/routes/files.ts` is the rule —
`GET /__board/assets/unused?name=` counts, `POST /__board/assets/sweep?name=` removes — over the
board's legacy `<name>.assets/` folder (new pictures live in `attachments/`, which a sweep never
touches), and three things about it are load-bearing:

- **Never on delete, and never automatic.** Undo here is a *version of the file*, so a deleted image
  is one ctrl+Z from being drawn again and a cut one is one paste from it. Freeing the bytes when the
  fence goes would break both. A sweep somebody asks for, twice, is the only safe shape.
- **Scoped to the open board, never the vault** — the same refusal `/rmdir` makes by not being
  recursive. A vault-wide button is one click that reaches into thirty boards, and the first
  version of the e2e check for it caught exactly that: run from a Settings tab it would have
  deleted files out of every board in `boards/`, this repository's own included.
- **A file is kept if its *basename* appears in any board's text**, which is deliberately blunter
  than reading `src=` off a fence. A `src` is relative to the board's *directory*, so one board may
  legitimately name another's asset; a markdown item can embed one as `![](x.assets/y.png)`, which no
  fence attribute shows; and a saved component is a board too. A pasted name is `paste-<sha1:8>.png`
  and effectively unique, so the blunt test costs nothing and cannot delete something in use — which
  is the only error here worth being careful about. An empty `.assets/` directory is left where it
  is: a directory is not something anybody lost.

Names claimed, grepped first as this file has learned to: `dag-settings`, `dag-settings__*`,
`data-dag-settings`, `data-dag-settings-toggle`, `data-dag-setting-*`, and the storage key `dag:settings`
— and for the modal `dag-settings-modal*`, `data-dag-settings-tab`, `data-dag-settings-tab-button`,
`data-dag-settings-pane`, `data-dag-settings-group`, `data-dag-settings-view`, `data-dag-settings-back`,
`data-dag-settings-close`, `data-dag-vault-settings`, and the
storage key `dag:settings-tab`. The save tick added `dag-settings__saved` (`data-dag-setting-saved`),
the toast (`data-dag-setting-reset-toast`, `data-dag-setting-reset-undo` — the app's one `Toast`, drawn
`inline` at the card's foot so Tab can reach its Undo; `dag-settings__toast*` is retired), the
live region `dag-settings__said` (`data-dag-setting-said`), and the event `dag:settings-saved`.
The scopes added `dag-settings-modal__note` and `dag-settings-modal__scope`
(`data-dag-settings-scope`), the quiet facts `dag-settings__fact*` (`dag-settings__facts`), and Agent
access `dag-settings__client*` (`data-dag-agent-client`, `data-dag-agent-clients`,
`data-dag-setting-agent-readonly`). The Layout tab added `dag-settings__preview*`,
`dag-settings__defaults` and `data-dag-board-flow-*`; its two numbers are `--board-flow-width` and
`--board-flow-gap`, which are not theme tokens — no theme has an opinion about a board's flow — the
same argument `--sidepanel-w` makes.
The phone layout added `dag-settings__feature*` (`data-dag-setting-ai-feature`,
`data-dag-setting-ai-summary`, `data-dag-setting-ai-back`) and `dag-settings__featureBack`.
The text size added the control's hook `data-dag-setting-text-size`, the root attribute
`data-dag-text-size`, the storage key `dag:text-size`, and in `chrome.css` the scale `--text-scale`
and the two families it multiplies: `--chrome-text-*` for the chrome and `--chrome-note-*` for a
note. Those are not theme tokens, like `--board-flow-*` and `--sidepanel-w`: no theme has an opinion
about how big one person reads.
The places added one switch per place, `data-dag-setting-place`, over the storage key
`dag:sidebar-places` (#674).
`dag-settings__*` is also the vocabulary of other cards (the rewrite
dialog, the delete questions), so a change to one of its rules is a change to all of them.
The CSS is chrome and lives in `chrome.css`; beside the colours every card reads, it asks the theme for
`--dag-color-shadow`, the translucent elevation colour every dialog and floating card draws with —
because a shadow is a colour the theme owns while how wide a dialog is is not. In `paper-dark` and
`neutral-dark` it is black, so the card sits on a dark edge rather than glowing; in `paper` and
`neutral` it is a soft tint of ink. The geometry is `--dag-ui-elevation-modal`, and the Settings modal, the board browser
and the rewrite dialog all read it. What a dialog dims the page with is its own
role, `--dag-color-scrim` (#684).

**Contrast is a token choice, not a theme edit.** `muted` is 2.8:1 on Neutral's white card and 2.5:1
on its panel, so text a person must read inside `[data-dag-settings]` — headings, hints,
descriptions, placeholders and unit suffixes — takes `slate`, which every theme carries. The group
headings are the exception in the other direction: they are `ink`, because they are the scopes the
list is built on, and the one line under each is `slate`. Hints there are at least 12.5px, and prose
is capped at 68ch with `text-wrap: pretty`. `muted` remains for disabled controls and dividers. The
rest of the chrome followed the same rule in #202 — its keycaps, counts, hints and placeholders take
`slate`, and `check-literals.mjs` refuses a `muted` text colour there — while only a disabled control,
a separator or a decorative glyph may keep it. `e2e/settings-contrast.spec.ts` measures every tab, the
group headers and the Layout pane in all four themes against WCAG,
`::placeholder` included; the two Neutrals were recoloured in #708, and the ratios above are theirs.

**Deliberately out**: a lossy quality slider (there is nothing to compress, and the content is text);
a config file the server reads (it would put a person's preference into every visual baseline, and
`src/board/` could not read one anyway); a per-board preferences store (the board's own settings are
the file's — `flow:` and `w=` — and a theme is not one of them, it is the reader's, see *Settings*
above); un-embedding the fonts from an export (the layout was measured against the
theme's face, so a file without it is a different diagram); and the window keys — the library, the
inspector's width and the Assistant panel's — which each have a control where they act, so they are
not Settings rows. (There were five; the board list's went with the column.) The text size (#325) is
three steps and no more: a free slider and a custom font are out, and so is a size for a board's
diagram — the canvas has its own zoom, and a diagram's type is the theme's.

### *Turning AI off*

The AI tab opens with **AI features**: a master switch, *Use AI features*, and one switch per
feature under it — *Prompt cards*, *Change with AI*, *Generate flashcards* and *Assistant* (#296).
They are the settings object's `features` section, `{ai, prompts, rewrite, flashcards, assistant}`,
kept in `dag:ai` beside `llm` and `assistant`: the person's, the same in every vault, synced with
them. Every one defaults to on, so an install that never opens the tab sees nothing change, and a
missing or junk value reads as on.

- **One rule, one place.** `aiOn(settings, feature)` in `src/settings/aiSwitch.ts` is the master
  *and* the feature's own switch; `useAi()` is the hook over it, and a gesture that is not React — a
  leader chord — reads `aiOn(readSettings(), …)` at the press. The master off leaves each feature's
  switch as it was, drawn disabled, so turning it back on restores each one.
- **Off is gone, not greyed.** A feature that is off draws no button, no shortcut, no model chip and
  no page, and the layout closes up: the dock's prompt card button and *Describe a diagram* on an
  empty board; the library's *Generate* entry; the selection bar's sparkle and its model chip, and a
  rewrite in flight is cancelled and its dialog shut; the quiz editor's *Generate flashcards* and its
  panel; the window row's *Assistant* and the Assistant's tenancy of the side panel, which is shut, not
  only hidden (it has had no sidebar row since #669). `?chat=` with the Assistant off names no page, and home is drawn.
- **The chords go with their feature.** `AI_COMMAND` in `src/edit/bindings.ts` names the commands
  that belong to one (`prompt`, `assistant`); `bindingFor` answers nothing for them while it is off,
  and the which-key overlay and the list of shortcuts drop their rows.
- **Nothing in a vault is written.** A prompt card already in a board is drawn read-only, as a
  snapshot draws it — what was asked, with no model chip and no Generate — and asks the server for
  nothing. Turning a feature off or on changes the person's preference and no file.
- **The model groups follow the features that use them.** *Diagrams and flashcards* is drawn while
  prompt cards, Change with AI or Generate flashcards is on; *Assistant* while the Assistant is. With
  every feature off the tab is the switches alone, and **Providers** is not drawn
  (`drawnGroups`' `ai`), the way the cloud switch hides Sync. The AI tab itself always stays, since
  it is where the switches are. Reset AI puts the switches back to on with the model choices.
- **A snapshot reads none of it**, as it reads no preference: `?snapshot=1` draws every feature on,
  so a picture of a board with a prompt card is the same on every machine.

**Deliberately out**: the server refusing model calls when a feature is off — the switches are the
page's, and the MCP `generate` tool and the CLI are the person's own agent's (`docs/parity.json`);
Agent access, which connects that agent and runs no model of AnyDag's; and leaving the AI code out
of the bundle.

### *The provider list*

`panes/Providers.tsx` draws `GET /__board/llm`, so a row says Ready because the server could reach
the provider, not because a field holds something. The pill is `providerStatus` in
`src/settings/providerStatus.ts`, one word per reason code; the sentence under a row that is not
ready is `explainLlmReason`'s, as on every other AI surface. A stored `llm.provider` naming `gemini`
or `zai` reads as Automatic, and its model is dropped with it; a request or `ANYDAG_LLM_PROVIDER`
naming either is read as if no provider were named (`plugins/generate/providers.ts`, and the copy of
the list in `src/settings/providerNames.ts` because `src/` may not import `plugins/`).

- **Check again is `GET /__board/llm?fresh=1`**, which forgets the server's remembered readiness
  (a yes is kept a minute, a no three seconds). Every mounted surface hears the new list through
  `useProviders`' listeners, and "Checked N seconds ago" is when the page last got one.
- **Save and test** stores what changed — the key through `desktop.keys`, OpenAI-compatible's
  address and model through `desktop.providerEnv` — each of which restarts the server, then calls
  `POST /__board/llm/test`: one short answer, one attempt, thirty seconds. The row shows the model
  and how long it took, or the reason it could not, in the same words a prompt card would use.
- **A key never comes back to the page**; the address and the model do, because neither is a
  secret and the field has to show what is set.
- **The dot** on the Providers tab is `needsAttention`: the diagrams' provider (the server's
  default when none is chosen) and the Assistant's when one is chosen. A provider nobody uses is
  not a problem, however unready.
- **The logos** come from `icons/data/providers.json`, generated beside the brand bundle so opening
  Settings does not fetch 2.5 MB of diagram icons (`src/ui/ProviderMark.tsx`). A provider with no
  mark in either source keeps an empty column. Anthropic's, OpenCode's and OpenAI's marks come from
  the mono set (Codex draws OpenAI's) and draw in `currentColor`: their colour art is black, and a dark theme hid it.

