# The sidebar and choosing a board

> The shell, the file tree and its operations, selection, Search, folders, the page foot and the document tabs.

## The sidebar

`src/ui/Shell.tsx` and `src/ui/Sidebar.tsx`. A column the full height
of the window: the lockup beside the toggle — which goes home, one press from any page back to the
Home — then **four kinds, in this
order**. **Places** — Home, Tasks, Calendar, Quizzes, Graph — are named rows under their own label.
**Files** are the favourites and the tree, under theirs. **Tools** are find and run (the
*Search* row, which opens its field: *Find and run* in [`search.md`](search.md), #676) and New — one row whose menu makes every kind — under
theirs. The Assistant has no row (#669, decision 2.4): it is a tool beside the page, opened from the
window row's *Assistant* into the side panel (*The side panel*, below), and its full page from that
panel's *Open in Assistant* or find and run. **Housekeeping** is at the foot: the vault switcher's menu, Trash, Sync, Send feedback and
Settings. Each label is the `dag-voice-label` (#663), and the space above it divides one kind from
the next: there is no rule between them (decision 5.2). A place can be put away from its own menu
and brought back from Settings → Appearance; it is `dag:sidebar-places`, a preference of the
person's in `PREF_KEYS`, and find and run still reaches it. Opening a vault still writes no byte of
it. The sidebar is "in Notion
style", the place people "find their way to most of what the app has to offer"; Notion is the
model for the tree and the peek.

**A place is put away, not deleted.** The five places are `PLACES` in `src/ui/places.ts`, one list
for the column and for find and run. A place's `⋯` (`data-dag-sidebar-place-more`), a right-click or
`shift+F10` opens one menu whose entry is *Put away*; the preference is `dag:sidebar-places` in
`PREF_KEYS` — a comma list of what is away, so a place added later is drawn by default, read with
`readPref` so a snapshot reads none of it and synced with the person's other browsers. Settings →
Appearance → *Places in the sidebar* draws one switch per place (`data-dag-setting-place`) and puts
it back; find and run still lists it. The vault switcher moved to the foot with the rest of
housekeeping, and its menu opens upward there. **Opening the vault is still a read**: the
preference is the browser's and the app's home's, never a file in the folder.

**Tasks has places inside it (#724, decision T4.1).** Its row opens the module, and its twisty
(`data-dag-sidebar-tasks-twisty`) folds the places under it: Inbox, This week, All tasks and
Projects, then the projects and kept views the person pinned. The order and what each is called are
`src/ui/taskPlaces.ts`'s; **the list is typed, so a place that has no page is not drawn** (all four
have theirs), and the row of the place that is open is the current one
(`data-dag-sidebar-task-place`), while the Tasks row is current only once its places are
folded. Whether they are folded is `dag:tasks-open` in `PREF_KEYS`, the person's and open when
absent; the write is `writePref` so a snapshot writes none of it. The counts beside Inbox and This
week (`data-dag-sidebar-task-count`) are read off the listing the column already holds — the Inbox
state's tasks and the week's open work (`taskPlaceCount`) — so a task caught or made updates them without a
reload. **A project is pinned from its own row's menu** (*Pin under Tasks*,
`data-dag-sidebar-menu-item="pin-tasks"`) and stored by the project note's id in `dag:tasks-pins`
(`PREF_KEYS`, the person's), so a rename or a move keeps the row; the pinned row
(`data-dag-sidebar-task-pin`) opens the note in one press and its `⋯` unpins it. A pinned kept view
(#731, `data-dag-sidebar-view-pin`) opens the view's place and its `⋯` renames, unpins and removes
it; the column asks for the vault's views only when a pin or the page in front needs one. A pin whose
project or view is gone is left undrawn rather than drawn broken, as a favourite is.

**It reverses the earlier call on its own terms.** The board list's permanent 232px column had been
taken away because a list consulted for two seconds had no business costing canvas on every board.
This is the app's navigation, and it costs
canvas only for somebody who chose to keep it: `ctrl+\` (Notion's chord) or the toggle puts it away
and `dag:sidebar` remembers, with the person's preferences; while it is away a hover on the toggle floats it over
the page; and a window under 720px never docks it — a phone, where it is a sheet over the whole
window, which a tap on the toggle brings up. The sheet carries a **Home** row at the top,
because the page header has no logo and the sheet's head has no mark:
without it, a file open on a phone had no way back to Home. From 720px it docks when the page
keeps its floor of 560px beside it (*What gives way*, below), and its
default width of 272px gives way to a quarter of the window, never under 232px, which is what a
929px laptop window had room for and could not keep. A width somebody dragged is theirs up to half
the window and 640px: under the quarter rule the grip on that same window moved nothing at all, and
raising the default moves nobody's column — a width already saved is read as it was.
`data-sidebar-sized` on `.dag-shell` (React's) and `data-sidebar-dragging` (the grip's, for the length
of a drag) are what switch `--sidebar-cap`. The grip is a 7px strip that stays invisible until the
pointer reaches it, and then draws the edge it moves as an accent hairline. It is open by default,
because a new person has not learned the key yet. **The toggle is one button in the window's
top-left corner that never moves** (Claude.ai's arrangement): `Shell` draws it above the
column and the page, and the docked header or the window row keeps a slot for it. The docked header
is the window row's height (`ui.row.bar`, 40px), so the two read as one row across the window.

Fifteen things are load-bearing:

- **The shell is above both pages, which is the whole reason it exists.** `App` renders a `NoteApp`
  or a `BoardApp` and never both, so a sidebar inside either would be torn down and rebuilt on every
  board-to-note switch: the scroll gone, the list fetched again, a flash of nothing. `useBoardList`
  moved up with it, so there is one subscription to the list for the window. `?snapshot=1` renders
  no shell at all — not even the wrapper — so the 45 baselines see the `.dag-app` they always have.
- **The pages still draw the cards.** Settings, find and run and Search are rendered by the
  page, because the page knows the theme (`useTheme` holds it in state and hears nobody else's write)
  and the board. The sidebar asks with a document event, `dag:chrome` — **not** `dag:settings`, which
  is the settings-changed event, and one name meaning two things is the hazard recorded above. The
  note page gained both cards, and `ctrl+,`, which it had no way to reach before.
- **The dock is this board, and the sidebar is the app.** Settings left the dock's `⋯` for the
  sidebar's foot, and a dock with nothing to edit now draws
  nothing at all rather than a menu of nothing.
- **The foot's Update button (#268).** When the desktop app has a new version, **Update** sits
  in the foot's Settings row, to the right of *Settings* (`.dag-sidebar__setrow`; Settings' label is
  what gives way, so it never wraps). It is a `Button` (`secondary`, `sm`; `md`, so 44px, in the phone's
  sheet) with the version in its tooltip, and it is there in two states only: **`ready`**, *Update*,
  which restarts into the downloaded version, and **`manual`**, *Download update* with an
  external-link glyph, which opens the release page on a build that cannot install it (an unsigned
  Mac, an AppImage it cannot write to). While the shell is checking or downloading, and when there
  is nothing newer, **nothing is drawn**: the foot never changes under a person's pointer for
  something they did not ask for. With no desktop bridge — `anydag serve`, `npm run dev`, any
  browser — `useUpdates()` is `null` and the button is never rendered. The state is the shell's
  (`desktop/updates.ts`, [`desktop.md`](desktop.md) *Updates*) and arrives through
  `window.anydagDesktop.updates`; `src/ui/updates.ts` is the page's hook and the click's action.
  `data-dag-update="ready|manual"` is the e2e hook.
  **Pending writes.** A restart must not lose text still on its debounce, so a writer that can hold
  some registers with `src/ui/pendingWrites.ts` (`registerPendingWrites`) — the note editor
  (`NoteView`), a quiz's and a table's file (`useDocFile`), and the practice answers
  (`practice.ts`) — and `installUpdate` awaits `flushPending()` before it asks the shell to quit. A
  board's own edits commit when the gesture ends, and a card being typed in commits when the click
  on the button takes its focus. A click flushes, then calls `install()`, and the button says
  *Restarting…* and cannot be pressed twice. The tabs come back from where they are kept (*Where the
  tabs are kept, and their files*) and the documents from the vault's own files. `pagehide` is still
  the net under all of it: each of those writers also sends what it holds as the window goes.
- **The tree is flat rows with a depth**, `rows()` in `src/ui/tree.ts`, rather than nested
  elements: `aria-level`, `aria-setsize` and `aria-posinset` are said on each row, the keyboard walks
  the rows in order (the WAI tree pattern: arrows, Home, End, → into a folder, ← to its parent, F2 to
  rename, `shift+F10` for the menu), and every row carries the folder a drop onto it means. Which
  folders are open is `dag:sidebar-open`, this browser's and deliberately not synced — view state,
  like a scroll position — written with `writeLocal`, which does not wake the preference sync.
  **A row's `⋯` and a folder's `+` live inside its `role="treeitem"`**, because they act on that
  row; the tree owns only treeitems and groups. The loading line, *Nothing here yet* and a refused
  create sit beside it rather than in it, so the tree is never a tree with a paragraph in it.
- **Only the rows in view, and a margin, are in the DOM** (#281). A folder of 5,000 files was 5,000 rows,
  90,000 elements and 6.7 s to draw (`limits.md`); it is a window of about forty rows now, so what it
  costs is the tree's height, not the folder's size. `src/ui/virtual.ts` is the window with no DOM in it
  (`offsetsOf`, `windowFor`, `scrollFor`, `drawn`; `test/virtual.test.ts`), and it is hand-written rather
  than `@tanstack/react-virtual` because the tree's other code has to ask *where is row i* and *which
  rows are drawn*, and a library keeps both behind its own element: the rows have two heights, both
  known from the list, so a prefix sum is all the library would have added. Five things hold it up:
  - **Every line is `position: absolute` at its offset** inside a `role="tree"` as tall as the whole list,
    so a row's place never depends on the rows before it being drawn, which is what lets a pinned row stay
    put while the rows around it come and go. A row's height is the stylesheet's — `--sidebar-row` on
    `.dag-sidebar` (the sidebar row, `--chrome-row-sidebar`: 30px at the Default text size, the sheet's
    `--dag-ui-control-touch` 44px), so the tree and the favourites above it draw the same row, and
    `--sidebar-empty` on `.dag-sidebar__tree` — **read from the computed style, not repeated
    in the component**, so the phone's rows are CSS's to say. The row scales with the person's Text
    size (#663), so it is a `calc()`, which an unregistered custom property hands to `getComputedStyle`
    as its text and `parseFloat` reads as nothing: `--sidebar-row` is registered with `@property` as a
    `<length>` for that, and the component reads it again when the step changes (`useTextSize`). A line with its box open is nominally a row's
    height (`.dag-sidebar__line--ask` has no vertical padding on the sheet, for that); a mistake of a few
    pixels moves where the *next* window starts, never what is drawn.
  - **Nothing asks the page for a row.** The arrows, Home, End, shift-and-arrow, a shift-click's range,
    ←'s parent and the reveal all work from `lines`, `order` and `rowIndex` (key → index) and then
    `focusRow(key)`: scroll it into view (`reveal`), and focus it when it is in the DOM — straight away, or
    on the commit that draws it (`wanted`, honoured once and only within a second, so a row that never
    comes cannot take the focus later). `querySelector` on a row is only for a row somebody pressed.
  - **Two rows are drawn whatever the window says**: the tab stop (`stopKey`, which is what Tab reaches
    and where the focus is while it is in the tree) and the one a question is open on, which holds a rename
    box with half a name in it. Both keep their offset, so scrolling away from either leaves it where it was.
  - **A drag is painted, and the rows it fades are read at render.** `data-dag-sidebar-lifted` is put on the
    rows that are in the DOM when it lifts, and `liftedKeys` is read by every row that is drawn afterwards,
    so one the glide scrolls into view is as faded as the rest; the drop mark (`data-dag-sidebar-over`) is
    on whichever row is under the pointer, and `OVERSCAN` (12 rows, 360px) is what makes that row exist
    when the glide has scrolled the list under a still pointer: the scroll event that draws more rows is a
    frame later than `aim()`. `GLIDE_SPEED` is 16px a frame.
  - **`aria-setsize` and `aria-posinset` were already said on every row**, which is the half of a
    virtual tree that a nested one gets from its markup; nothing about what a screen reader is told
    changed.

  A spec that needs a row far down the list cannot `scrollIntoViewIfNeeded` it — it is not in the page.
  `e2e/sidebar-virtual.spec.ts` shows the three ways round that: a key that walks to it, a scroll
  measured from a row that is drawn, and the end of the list. (The first draw of a large vault was also
  half a second of `localeCompare(b, undefined, { numeric: true })`, which builds its collator on every
  call; `tree.ts` keeps one.)
- **Every file operation lives here and only here.** A row's `⋯`, a right-click and `shift+F10` open
  one menu; a folder's `+` makes things in it, and that row menu's **New in “<folder>”…** opens the
  New menu scoped to that folder — the way a folder is filled on a phone, where the `+` is hidden
  and a finger has no hover. The tree's own empty space — below the last row,
  down to the foot — right-clicked opens the `+` menu at the pointer, which is the only control beside
  Files and the only way a top-level file was made before #121. The open file's row keeps its `⋯` up
  without a hover, and a favourite keeps its star beside it, so a first-time reader sees that a file
  has actions; every other row keeps the hover reveal and every tool is `tabIndex=-1`, so the tree is
  still one tab stop and `shift+F10` is the keyboard's way to the menu. That menu's `here` is carried in the
  state that opens it: the `+` says the open file's folder, the tree's space says the top level, and
  where there is no file to be in the head says *New at the top level* and offers no toggle. The menu
  opens when the vault is locked — as a row's does — with every entry `aria-disabled` and in the
  chrome's blocked style, a press answered by the lock's notice; the `+` still refuses before its menu
  opens. The search dialog carried the same four operations on
  hover icons, and a control in two places is two places to keep in step, so it lost them.
  `Delete` is deliberately not a key: undo is a version of a board's *text* and never reaches the
  file.
- **New note from template is a row of the New menu, and of a folder's menu** — *Note from template…* /
  *New note from template…* — which makes nothing itself: it opens the dialog that asks for a title and a
  template (`openTemplates({ folder })`, a store like the Assistant's, drawn by `Shell`). See *Note
  templates* in [`notes.md`](notes.md).
- **Make, then name — and the name is the title**. The New menu, a folder's `+`, a
  duplicate and Home's Start all make a file under `untitled` (numbered if taken) carrying
  `title: Untitled` (`blankBoardText`, `blankNoteText`), open it, and name it **where its title is
  drawn**: a board, a quiz or a table in a box that opens in the top bar with the title
  selected (`nameInBar`, given the title the file was made with — the board page stays up across a
  board switch, and until the new file is read it holds the last one's), a note or a task in the
  title at the top of its page (`nameWhenOpened`). Escape keeps *Untitled*; leaving the box
  keeps what was typed. The New menu makes the file **in the open file's folder**, says which, and
  offers *Top level*; the creation flow it answers is one that put the next file far from the
  work and said nothing. Enter is `/retitle` with `follow`:
  the title line is written and the file moves to the title, verbatim (`titleName` in
  `server/names.ts`), in the same step, so what
  an agent or Obsidian reads on disk says exactly what the person typed. A `/` in a title is a character,
  never a folder — moving is Move to… and a drag. A row says its title, or its name's last part for
  a file nobody titled, and the rows sort by what they say; a name the column cuts short is whole in
  the row's tooltip. With the column put away, it floats
  over the page to ask. **The menu is the only control beside Files**, with its title naming every
  kind it makes; the folder-with-plus that made a top-level folder at once is gone, because beside
  the `+` it read as a second kind of New. **Folder** is the menu's own row, made where the menu says
  — the open file's folder or the top level — still as `Untitled`, numbered when taken, with the
  row's rename box open.
- **Shell owns the operations, because it knows what is open.** A renamed or moved file stays open
  under the name the server settled on, a folder move carries the open file and the open folders
  with it (`rebase`), and a deleted one leaves nothing open. `fileActions` in `App` went with the
  dialog's file half.
- **A folder moves whole, through `/mvdir`.** A name already taken, or a folder into its own
  subtree, is said in the row as it is typed and never sent; the server refuses both anyway, with a
  409 rather than a number, because merging two folders is not a rename. See *Folders* below for
  the rest of what a folder is.
- **Favourites are names, so they have to be told.** `follow()` in `tree.ts` carries them through
  every rename, move, folder move and delete made here; one renamed somewhere else — an agent over
  MCP, a file moved on disk — names nothing and is left undrawn rather than drawn broken.
  `dag:favourites` is in `PREF_KEYS`: which files somebody keeps at hand follows them.
- **The drawing does not move when the column does.** `Viewport` offsets its pan by however far its
  own left edge moved on a resize, so opening, closing or widening the docked sidebar leaves every
  item where it was on the glass. A view nobody has touched still refits, as it always did.
- **A finger scrolls the list, and only a held row drags**. A row is
  `touch-action: pan-y`, so the browser scrolls a swipe; `startDrag(e, h, HOLD)` arms a touch drag
  only after 450 ms held still, ends the gesture quietly if the finger moves first, and lets
  `holdStill` cancel the `touchmove`s once it is held — a non-passive listener on the tree itself,
  because one on the document is passive and its `preventDefault` does nothing. The hold is the selection's
  long press: `onHold` begins the selection with the row in it, and a move from there carries that
  selection, so there is one timer and one meaning. A finger that lands on a list still gliding from
  a swipe is the browser's: it goes on scrolling and cancels the pointer, so nothing is picked — the
  safe way round.
- **A row asks for its file before the click**. Resting on it 80 ms with a mouse, or
  pressing it with anything, calls `prefetchDoc`; the page's opening read is `openDoc`, which takes
  that answer if it is under ten seconds old and the feed has not reported the file changed. A taken
  answer stays a second, because a page mounted twice in a row — StrictMode — would otherwise open on
  a second request. Every other read of a document still goes to the server.
- **The list is drawn from what this browser kept, and then from the server**.
  `useBoardList` starts from `dag:file-list` — the last list fetched in this workspace, kept with the
  uid it was fetched for and through `readPref`, so a snapshot reads none of it — and the fetch
  replaces it. `BoardTree.loaded` says there is an answer at all, which is what tells *Loading your
  files…* from a vault that really holds nothing; `fresh` says the server has answered on this page
  load, and only a
  fresh list resolves an id to a name, because a kept one may name a file that has moved since.
  **A listing that cannot be asked for is a third state, not a longer wait.** `useBoardList` returns
  `{ tree, failed, retry }`: a 500 or a refused connection sets `failed`, the column draws
  *Can't reach your files*, one line saying nothing saved is lost, and **Try again**, as **the one
  state form** (`StateForm`, an `h2` in the alert role at the column's width, `dag-panel__state`; #851,
  not a card of the sidebar's own) — and the
  `refresher` under it keeps asking by itself on a growing delay (1 s doubling to 30 s). A list this
  browser already had stays below the message, dimmed (`data-dag-sidebar-stale`), so a server that
  went quiet does not take the rows away; the first answer clears `failed` and the message goes
  without a reload.
  **An empty vault draws no line under the tree at all**: Home says *This vault is empty*, and a
  second set of instructions in the column was the thing that said it twice.
- **A drag carries a chip, and the tree scrolls under it**. On the first move a
  `.dag-sidebar-ghost` — the row's mark and name, or *N items* — is put on `<body>` and moved by a
  painted transform, `pointer-events: none` so `elementFromPoint` still finds the row; the rows it
  lifted wear `data-dag-sidebar-lifted` and fade. A pointer within `GLIDE_EDGE` of the tree's top or
  bottom scrolls it on a frame loop, faster the closer, and aims again after every frame that moved,
  since what is under a still pointer changed. A folder move says *Moving “name”…* under the tree
  while it runs and the server's reason there when it is refused.
- **The open file's row is brought into view once per open file, not on every change in the list.**
  The effect that shows it (`reveal(i, "center")`, and only when it is out of view) depends on `rowIndex` so
  that it can find the row when the list arrives after the file does, and `rowIndex` changes with
  every file or folder anyone makes or removes anywhere in the vault. Run on each of those it pulled
  the list back to the open row whenever a person had scrolled away from it — and undid a drag's
  glide a few pixels a frame as fast as another writer added a row. `shownKey` remembers which file
  it has shown. `e2e/folders.spec.ts` holds it (*a file somebody else makes does not bring the list
  back to the open board*), and the glide's own check passed under load only after it.

**The tree can be filtered by kind (#360).** *Files* carries a filter button to the left of its `+`,
and the menu it opens — *Show in Files* — is one row per kind the tree already tells apart by its
mark: Notes, Tasks, Projects, Events, Boards, Quizzes, Tables and Attachments, each with that mark
and the count in the vault, with *Show everything* last. **Events have a row of their own** rather
than counting as notes, because a row already wears a calendar clock for one and a *Notes* row would
then hide a file wearing a mark the row does not carry. The note-shaped kinds are read in
`FileIcon`'s order — project, then task, then event, then a note — so the row that hides a file is
the row whose mark it wears, and the same order is `shownKind` in `src/ui/filter.ts`. Any number of
kinds may be hidden at once.

While anything is hidden the button is drawn in the accent and the heading says what, *Files · tasks
hidden* (or *notes and boards hidden*, or *3 kinds hidden*), so a filtered tree is never mistaken
for an empty vault. **A folder stays even when everything in it is hidden**, so the tree keeps its
shape, and *Empty* is still read off the vault's own tree rather than the filtered one — a folder
holding only hidden tasks is not empty. **The open file's row stays** whatever its kind, so the
column never hides where somebody is. The rule is `filterByKind` in `src/ui/filter.ts`, with no DOM
in it (`test/filter.test.ts`); the sidebar draws its rows from the filtered tree, so `rows()` — and
with it the virtual window, the keyboard walk, rename and every drop target — sees exactly what is
on screen. Search, links, backlinks, the Tasks page and the calendar read the list, not this, and are
unaffected.

The choice is view state, **this browser's and this vault's**: `dag:sidebar-hidden` is a JSON list of
the hidden kinds, written with `writeLocal` and in `PER_VAULT` the way `dag:sidebar-open` keeps the
folders. It is not in `PREF_KEYS`, so it travels nowhere, and opening a vault still writes no byte of
it. Storing what is hidden rather than what is shown is what makes a kind added later visible by
default.

**A phone's shell is finger-sized.** Under 720px the sheet's acts, its rows, the Settings row and each
row's `⋯` are 44×44; the `⋯` keeps its 14px glyph inside a 44px box, because a phone has no
right-click and that button is the only way to rename, move or delete. The page foot's words and
*Add page*, and find and run's field and rows and the Search page's, follow the same floor. At
every width nothing in the shell, the search, a quiz's answer ticks or a table's strip is under
24×24 — `e2e/touch-targets.spec.ts` holds both floors, at 390×844 and 1440×900.

Names claimed, grepped first: `dag-shell`, `dag-sidebar*`, `data-dag-sidebar*`, `data-dag-crumb`,
`dag-toolbar__crumb*`, `data-dag-sidebar-sheet-home`, the storage keys
`dag:sidebar`, `dag:sidebar-w`, `dag:sidebar-open`, `dag:sidebar-hidden`, `dag:sidebar-places`,
`dag:tasks-open`, `dag:tasks-pins` and `dag:favourites`, the find-and-run and Settings hooks
`data-dag-search-place` and `data-dag-setting-place`, and the event `dag:chrome` — and for Tasks'
places `data-dag-sidebar-task-place`, `data-dag-sidebar-task-count`, `data-dag-sidebar-task-pin`,
`data-dag-sidebar-task-pin-more`, `data-dag-sidebar-task-pin-menu`, `data-dag-sidebar-task-unpin`,
`data-dag-sidebar-view-*` (a pinned kept view, #731),
`data-dag-sidebar-tasks-twisty`, `dag-sidebar__taskplaces`, `dag-sidebar__act--sub` and
`dag-sidebar__twisty` — and for the folder-delete modal `dag-purge*`, `data-dag-purge*`
and `data-dag-sidebar-dialog` — and for the drag ghost and the cached list `dag-sidebar-ghost`, `data-dag-sidebar-ghost`,
`data-dag-sidebar-lifted`, `data-dag-sidebar-loading`, `dag-sidebar__failed`,
`data-dag-sidebar-retry`, `data-dag-sidebar-failed`, `data-dag-sidebar-stale`, the storage keys `dag:file-list` and
`dag:recent-files` and the event `dag:follow`. Home's own names — `dag-home*`, `data-dag-home`, `data-dag-home-section`,
`data-dag-home-date`, `data-dag-home-recent-item`, `data-dag-home-recent-kind`, `data-dag-home-new-item`,
`data-dag-home-new-kind`, `data-dag-home-due-item`, `data-dag-home-event-item`,
`data-dag-home-practise-item`, `data-dag-home-template`, `data-dag-home-open-folder`, `data-dag-home-agent`,
`data-dag-welcome-empty` and `data-dag-welcome-start` — and the reading column's `--chrome-column` were grepped too; the diagram owns none of them. The retired `dag-sidebar__*` of the old board-list column
survives only in a comment in `chrome.css`. The sidebar's rows are deliberately **not**
`data-dag-board`: the Search page keeps that hook for a file that matched by name.

**A create that fails says why under the tree.** `/create` and `/mkdir` answer the server's own
sentence now — `boardCall` carries `{ok: true, data}` or `{ok: false, error}` rather than a bare
`null`, and `createFolder` returns `{folder}` or `{error}` — and `Shell` hands it back to the column.
The row the list guessed at is taken back, the list stays as it was, and the sentence is drawn where
a row would have appeared (`data-dag-sidebar-create-problem`). While locked, the New control refuses
before its menu opens and the lock's notice says so, with **Unlock**: the same notice every other
refusal uses, not a second one here.

**Deleting asks nothing.** A row's Delete — a file, or a folder with everything in it
— and a selection's go straight to the trash through `Shell`'s `trash`, which lets go of what went the
way a delete always has (the open file, a favourite, a folder shown open, read off what the server
says went) and raises `TrashNotice`, whose Undo puts it all back. The modal that counted what a
folder held, the one that said where an attachment was used and the row's
*Delete x?* were each there because nothing could bring anything back, and went with that reason. A
delete the server refused is said under the tree, as a refused move is. See *The trash*.

**A selection** is several rows acted on at once. Ctrl or ⌘ and a click picks a row or lets
it go, shift and a click picks every row from the anchor — the last one clicked, else the open file —
to this one, and shift and an arrow grows it from the keyboard; a plain click still opens, and lets
the selection go. **On a phone a finger held still on a row begins it** (`HOLD`, 450 ms, or the
context menu Android sends for a long press), and until it is empty again a tap picks or lets go
rather than opening; the row's `⋯` is still its menu. What can be done to it is deliberately short:
**move to a folder, move to another vault, delete**, from a bar under the tree, from the menu of
any picked row (the right-click, the `⋯`, `shift+F10`), or — moving — by dragging any picked row onto a
folder. Six things about it:

- **Anything inside a picked folder goes with the folder**, never on its own as well (`picked` in
  `tree.ts`) — doing it twice is doing it the second time to something no longer there. Folders and
  files mix freely.
- **Each thing goes the way it would alone**, one request at a time, in order: the single
  operations already carry the open file, the favourites and the open folders with them, so a bulk
  action is a loop over them and owns nothing of that. `trash`, `move` and `moveFolder` resolve
  what landed, which is all the loop needed from `Shell`.
- **What could not be done stays selected**, and is said under the tree: a folder whose name is taken
  where it is going is not merged — the single move's rule — and a vault's refusal is its own.
- **The delete is one trip to the trash**: every
  thing picked, each folder with everything in it, and one notice whose Undo takes all of it back.
- **A drag of a selection onto a board places a card for every file in it**, in one write and one
  undo entry, side by side from where it was let go and selected (`placeAll` in `useEditor`): a row,
  because a card's height is the page's to measure and a row cannot overlap itself. The folders in it
  have no card, and the open board is not placed on itself. `dag:place-file` carries the list of
  files it places.
  Onto a folder it refuses one of its own, or one everything picked is already in.
  Over *Inbox*, *This week* or a project pinned under Tasks the drag is Tasks': the chip says what
  a drop would do, or why not (*The keys and the drags*, `tasks-projects-calendar.md`).
- **The bar is under the tree**: appearing above it would move every
  row under a pointer in the middle of picking them. A selection is kept by whether its rows exist,
  not by whether they are drawn, so a picked row in a folder somebody shut stays picked; one deleted
  elsewhere is let go.
- **The bar says what its actions do.** Each action is its mark and its word — *Move*, *To vault*,
  *Trash* — so none of them is a guess until hovered; a narrow column wraps them onto the line under
  the count, the trash wears the danger colour, and the `×` beside the count lets the selection go as
  Escape does.

Names claimed, grepped first: `dag-sidebar__bulk*`, `data-dag-sidebar-bulk*`, `data-dag-sidebar-picked`
(and `data-dag-bulk-delete*`, gone with its modal) — and the filter's `dag-sidebar__filter*`,
`dag-sidebar__filtered` and `data-dag-sidebar-filter*`; the diagram owns none of them either.

**The suite runs with it put away.** `e2e/global-setup.ts` seeds `dag:sidebar=0`, because a column
open by default would move the canvas under every check that measures `.dag-viewport`, for a reason
none of them is about. `sidebar.spec.ts` clears the key and checks what a person sees, and
`e2e/sidebar.ts` docks it for a check that needs a row.

**Out, and why:** a manual order within a folder (nothing stores one); pages
inside pages; titles instead of names (`/list` carries names alone); and Recent, which is Home's
(`src/ui/recents.ts`) rather than a second list in the column.

**What gives way when the column is short** (#854). The column is a flex column with a fixed order of
giving way, so that Settings is always inside the window and the files always show rows. The head, the
section labels, the tools and the foot keep their height. `.dag-sidebar__places` is `flex: 0 1 auto`
with `overflow-y: auto` and a floor of two rows, so it is what shrinks, and scrolls on its own, when
Tasks is folded open and the window is short (1024 × 700). `.dag-sidebar__tree` is `flex: 1 1 0` with a
floor of `--sidebar-tree-rows` rows (four; three on the sheet, whose rows are 44px), read from
`--sidebar-row`, so the Text size moves it. Where even those floors do not fit (a phone on its side)
the sheet itself scrolls and its foot is `position: sticky` at the glass. A place's `⋯` menu hangs
inside the places' scroll box, so the last row's menu can scroll that box a little: it is the same
reach the tree's own menus have. `sidebar-room.spec.ts` measures Settings, the foot and the rows of
the tree in view at 390 × 844, 1024 × 700 and 1440 × 900.

## Choosing a board

**Find and run is the picker** (#676, decision 2.2): the sidebar's *Search* row and `space O` open
the field (`src/ui/FindRun.tsx`, *Find and run* in [`search.md`](search.md)). It matches files and
places by their words — every token, in any order, a path included — and lists commands and the
first passages under their own labels. **Its last row opens Search**, the page in a tab (#677,
*Search, a page in a tab*), with what was typed; the page stays beside the file and Back returns to
it. The page header's name opens the same page directly, as the old card did. A file is still opened from the field, and a name that matched nothing is made from
the page's miss.

**The tree is this column's.** The dialog the app had (the retired board browser) drew the folders as
a second tree and listed every name with nothing typed; it is gone. The sidebar's rows are the tree,
the field is the name search, and Search is the text. The reasoning that made the column replace the
`<select>` still holds for the column itself: thirty boards in a dropdown is one visible line, no
search, and no way to see the `reference/` set as a set.

**`dag:sidebar` is gone from `PREF_KEYS`.** Whether a dialog was open is not a preference, and a key
removed from that array simply stops being saved with the preferences; nothing has to migrate.

**`?snapshot=1` shows neither this nor the toolbar**, which is what keeps the visual baselines
independent of the chrome.

### Home

**Home is a page** (#675, decisions 2.1, 4.1 and 4.4 of the design refresh): what an address that
names no page draws, a tab and the sidebar's Home place. `TabPage` in `App` routes it to `HomeApp`,
a page without a canvas, for the Tasks page's reason, with the page header saying *Home* the way a
listing page does; `?snapshot=1` with no board stays the board page's empty paper, since a picture
of nothing is no picture. **The app used to open a board nobody asked for** (`boardName` was
`?board=` *or `boards[0]`*); no `?board=` is honestly no board, and Home is what stands there.

**Home is current only while it is what is open.** The Search page (`?search=`, #858) and the Assistant
page (`?chat=`) are pages and not places, and have no row, so under either no place row is current:
`App` passes `searchOpen` and `assistantOpen` down and `homeOpen` in `Sidebar` is false under both
(`e2e/sidebar-current.spec.ts`). The attachment page and a failed file's page name a `?file=` /
`?board=` and keep Home away the same way.

**One reading column**, `--chrome-column` (650px), centred and the same at 1440, 1024 and 390px,
**headed by the date** — the day in the vault's time zone (`dayOf`, *The time zone* in
`tasks-projects-calendar.md`), in the person's locale. Then four sections, **each drawn only when it
has a row**, so a vault of boards and nothing else is Continue and Start:

| Section | What is in it | Read from |
|---|---|---|
| **Today** | every task not finished whose `due:` is today or before, the oldest first and an overdue one said in words (*Overdue, Tue 1 Dec*), then today's events in the calendar's order — a repeating one by its occurrence | `list.tasks`, and `itemsOf` over `list.events` (the calendar's own) |
| **Continue** | the five files this browser opened last, newest first; while there are fewer, the files made most recently, newest first, leaving out a template and a file Today already shows | `recents.ts`, then `list.created` |
| **Practise** | the quizzes with questions in Mistakes, the most first; a row starts that quiz's run | `/api/practice`'s counts (`usePractice`), by quiz id |
| **Start** | Note, Board, Task, Table, Quiz as buttons, and *From a template* when the vault has templates | the sidebar's `create`, and `openTemplates` |

What each section holds is worked out in `src/ui/homeLists.ts`, a module with no React in it
(`test/home.test.ts`); `src/ui/Home.tsx` draws it with `ListRow`, whose name is a button covering
the row (`dag-home__open`). **#720's *picked for today* joins Today in `todayOf`**: a task's `day:`
is a third source read off the same listing.

**Nothing on Home is a request of its own or a write.** The lists are the sidebar's `/__board/list`
answer, which the change feed keeps current, so **a file another program writes into the folder
appears on Home without a reload** — Continue's second half is there for exactly that, since a file
an agent wrote has been opened by nobody. The recent list is `kind` + `name` in `localStorage` under
`dag:recent-files`, scoped to the vault, written by the page when a file's address comes up in
`App`: the folder never learns what somebody looked at, and a name the list no longer holds is
filtered out rather than drawn as a row that opens nothing. Practise reads the practice record,
which is the app home's, never the vault's.

**An empty vault is Home with Start grown** (decision 4.4): no date, the state form's heading (*This
vault is empty*) and one sentence, then every kind of file as a row with one line on what it is
for, then *Open another folder* and *Let an agent write here* (Settings → Agent access). **Nothing is
written until the person makes something**: no example files and no checklist, and
`e2e/home.spec.ts` compares the folder byte for byte before and after the page opens it. *Empty*
means the server answered and the vault holds no files and no folders: before that answer Home draws
only its date, so a listing on its way is never mistaken for an empty vault.

**The app opens where it was left, not on Home**: a new window on a bare address is the tab that was
in front (*Where the tabs are kept, and their files*, below). Home is one press away — the sidebar's
Home place, the lockup, the sheet's Home row, a new tab. **On a phone Home is the page too**: the
sheet no longer pins itself over it whenever nothing is open, which made the sheet's own Home row
lead back to the sheet.

**Locked, Start says so and offers Unlock in place**; its controls stay, wearing the lock's disabled
style and the hover that names the chord, and a press says why rather than doing nothing. The tiles
have **no bare-letter keys**: a single-key shortcut is WCAG 2.1.4's failure, and the app moved every
command off bare letters after a typed letter landed in a board file (*The leader key*, `editing.md`).

**`contentBounds` answers `1 × 1` when nothing is placed**, and fitting a 1px box is the maximum
zoom, so an empty board's first resize used to read **400%**; the ResizeObserver guards on `w <= 1`
as the fit-on-new-content effect does. Deleting the open file goes to Home rather than to the first
survivor — the same arbitrary pick the `boards[0]` fallback made.

### Folders

**A folder is a directory, and a board's name carries the one it is in.** `reference/erd` *is* the
board in `reference/`, which is why the list draws folders as sections and why
**moving a board between them is `/rename` and nothing else** — the route already carried the
board's `.assets/` with it, already made the directory, and already confined the name to the vault.
No move endpoint was written because there was nothing for one to do.

What a name cannot express is a folder with **nothing in it yet**, and that is the whole of what
was added: `POST /mkdir` and `POST /rmdir` (`server/routes/folders.ts`), and a folder listing that reports the folders it walks rather than leaving them to be derived from
the board names. Without it a person presses "new folder", the directory appears on disk, and the
sidebar shows exactly nothing — which is the state anybody is in for the moment between making a
folder and filling it.

Six things are load-bearing:

- **`server/names.ts` exists so the rules about a name can be tested** (`test/server/names.test.ts`).
  `folderFrom`, `folderMove`, `unique` and `cleanSegment` are the rules; it is plain Node with no
  `@/` aliases. A name is any portable file name, not a slug: spaces and capitals stay, what
  Windows cannot store is replaced, and two names that differ only by case are one.
- **`/rename` to the name a board already has moved it to `draft-2`.** `unique` numbers any
  stem whose file exists and cannot tell "taken by somebody else" from "taken by the board being
  renamed"; the guard above it has to run *before* the numbering (a case-only rename is let through
  as itself in `server/vault.ts`). It never showed while the only caller was the rename row, which
  refuses an unchanged name — and then a drop onto the folder a board is already in became exactly
  that call.
- **`folderFrom` reads its refusals off the raw string, before the character filter.** A
  dot-folder or a `.assets` folder is refused rather than made into an ordinary-looking name: by the
  time the segment is cleaned, `book.assets` has become `book assets`, no longer refusable, and one
  character from a board's legacy image store. `components` at the top is the saved-component
  directory, which the listing deliberately does not look in.
- **The whole `<section>` is the drop target, not the folder heading.** The root has no heading,
  so a heading-based target would give the top level nowhere to be dropped; `data-dag-folder-drop`
  carries `""` for the root, which is why every read of it tests `=== undefined` rather than
  truthiness. An empty folder draws an "empty" line partly to say so and partly to be a target
  taller than four pixels.
- **A folder with anything in it is deleted only after a modal that says what goes**.
  Until then it could not be deleted at all — `/rmdir` refused, and a button the server would refuse
  is a lie, so none was drawn — because one click that takes N boards and their assets with them is
  how somebody loses work they cannot get back. The click is a question now: *Delete folder…* counts
  the boards, notes and folders inside, and only its answer sends `recursive: true`. Without the
  flag `/rmdir` is exactly what it was, a 409 for anything not empty — which is what the MCP tool
  still sends, having nobody to ask.
- **A directory appearing is not a board changing, so it has its own event.** `dag:board` carries a
  board's text and a `base`; a directory appearing or going carries neither, so the watcher
  (`@parcel/watcher`, `server/routes/events.ts`) pushes `dag:boards`
  and `useBoardList` refetches. `createFolder`/`deleteFolder` also dispatch it on the window: a
  directory created and populated in one burst is precisely the case a watcher can miss, and a
  folder that does not appear until the next reload reads as a button that did nothing.

`renameBoard` is what `moveBoard` calls, so **the open board follows itself into a folder** exactly
as it follows a rename. The gesture is a drag, and the keyboard's way in — and the pointer's second
— is Move to… in a row's menu, a `<select>` of every folder plus "(top level)", asked in the row
like every other question. Both live in the sidebar, where a drop target is a row's
`data-dag-sidebar-drop` rather than a section, and a folder moves too — see *The sidebar*.

## The page foot

`src/ui/PageFoot.tsx`, along the bottom of the page, rendered by `App` as the **last child of
`.dag-app`** — a sibling of `.dag-body`, so the foot spans the page under the inspector. It stops
at the sidebar, which runs the full height of the window beside `.dag-app`: the pages are the
document's, and the column is the app's. That is where a spreadsheet puts its sheets and where
Excalidraw puts its scenes, and it is not only convention: in the toolbar the pages shared a row
with the tools, so a page called "What the office actually produces" came out **wrapped onto three
lines inside a box no one could read**. Wrapping the viewport instead was rejected — that puts an
element between `.dag-body` and `.dag-viewport`, whose `flex: 1; min-width: 0` contract every
selector in `canvas.css` is written against, for a cosmetic gain.

**It is a 32px foot of plain words** (#672, decision 3.3 of the design refresh). The current page
is the heavy one with a 2px rule under it, the others are regular and quiet, and *Add page* is a
word at the end. Nothing around a word — no box, border or fill — because the window row's tabs are
boxes and a second strip of boxes read as the same thing (the audit's F4). Weight and the rule
carry the mark in greyscale. `DESIGN.md`, *A document's pages, at the foot*, is the rule; the
classes are `dag-pagefoot`, `dag-pagefoot__word`, `--on` for the current one, `__flag` for a page's
problem count and `__add` for *Add page*.

**It is drawn only once a document has two pages**: one word says nothing and costs 32px of canvas
or grid on every document, so a one-page board makes its second page from the page header's `⋯` —
*Add a page*, wearing the foot's own `data-dag-page-add` — a one-tab table makes its second tab
from *Add a tab* there, and once there are two the foot's own *Add page* does it. Removing the
second takes the foot away and the canvas or grid gains the height.

**A page is renamed and removed from its own menu** — `data-dag-page-menu`, opened by a
right-click, Shift+F10 or the context-menu key on its word — so no `×` sits in the foot. The menu's
rows are `data-dag-page-menu-item="rename"` (F2 also starts it in place, and a double-click) and
`data-dag-page-remove`; a table's menu says its rows go with the tab. A document's pages are its
parts; ways of looking at it are the header's switch, never the foot.

Four things about the gestures:

- **A word has a minimum width, a maximum, and one line.** Truncated with an ellipsis, the whole
  name in the `title`; the foot scrolls sideways rather than letting the words shrink, because a
  squeezed page is what the complaint was. The current one is heavy with the rule under it — never
  a fill, which is what made the old strip read as the window's tabs.
- **A reorder is one `MetaOp` and one undo entry.** `reorderPages` in `src/board/pages.ts` is the
  meaning with no pointer in it, and it returns **the same array** when the drop asks for the
  order the board already has, so `pages.reorder` skips the write rather than landing an undo
  entry that undoes nothing. No item is touched: an item names its page by id, and the ids do not
  move. `test/pages.test.ts` freezes the case that would break if they did — a frontmatter that
  declared its pages as bare strings, whose ids `parseBoard` assigns *positionally*.
- **`src/ui/pointerDrag.ts` is the gesture skeleton both new drags share** — arm on `DRAG_SLOP`,
  mark the document, listen on the window, tear down however it ended. Pointer events, never HTML
  drag-and-drop, for the reason the library's drag already gives.
- **Shift and an arrow reorder from the keyboard**, and a plain arrow roves the tablist. That is
  the WAI pattern, and the only way this is reachable without a pointer. F2 renames;
  Shift+F10 opens the menu. Under 720px each word and *Add page* is 44px.

## The window row and the page header

Two rows above every page, **40px each** (`ui.row.bar`), at any number of tabs (#667, decisions 3.0,
3.2 and 5.0 of the design refresh, `docs/design-refresh/DECISIONS.md`). Before, a page had one, two
or three rows above it depending on the page, and one more from the second tab.

- **The window row** (`src/ui/tabs/WindowRow.tsx`, drawn once by `App` above the tab frames) holds
  only the window's things: Back and Forward (*Back and forward*, `getting-around.md`), the tabs,
  then at its end *Details* and *Assistant*, which never move. While the sidebar is away it is the
  window's top-left corner and keeps the toggle's slot (`data-dag-windowrow-edge`); on macOS it is
  the title bar, dragged by its empty room (`desktop.md`).
- **Details opens the panel the page in front has today** (`src/ui/details.ts`): on a board, the
  item selected and then the board's own properties, or the board's alone when nothing or several
  are selected (#670); on a note, task, project or event, its properties and then the file's (a
  task's wears `data-dag-taskpanel-toggle`, the bar button it replaced); elsewhere it is drawn
  refused. What it holds is *Details* in `DESIGN.md`. A page says what its panel is with
  `useDetailsPanel` while it is the tab in front; a note kept mounted behind it says nothing. It draws
  into the side panel (below). *Assistant* is the sparkle that was in the top bar, not drawn while the
  Assistant is off.
- **The page header** is `Toolbar` (`src/ui/Toolbar.tsx`; the class stays `dag-toolbar`, which
  `pages.spec.ts` measures): where you are, the page's views (`views`), the page's own controls
  (`children`), Display, the main action (`action`, with its verb) and More. Every page draws it, and
  **no page has anything else above it** (#668). Tasks, the Calendar, the Graph, Quizzes and the
  Trash, whose controls live in their own state, are handed a `PageHeader` (`usePageHeader` in
  `App.tsx`) and call it with their parts; while a page's chunk is still coming, `part` in
  `src/ui/chunks.tsx` draws the bare header in its place, so the row is there from the first frame. A
  project's properties stay a line under its title (decision 4.2): they are a file's, not a page's
  controls. A page whose place is not a name hands `where` (a label and what to
  draw) instead of the title: the Calendar's range, its arrows and Today (#741), in
  `dag-toolbar__place`, measured as the title is.
- **Display is the one name for view options** (decisions 3.0 and 4.0). `DisplayPopover` and Tasks'
  `FilterPopover` are `HeaderPopover` (`src/ui/HeaderPopover.tsx`): a quiet button with its word and
  a number for the options held back, over a non-modal dialog that holds any control. It shuts on
  Escape (once a control inside has not taken the key) and on a press outside, but not on a press in
  a menu opened from inside it. `folded` is where the header's other view controls land at its second
  fold step. Tasks' Display is its `TasksMenu`. Under 720px a popover keeps its mark and number and
  drops its word.
- **A header never wraps; it folds.** `foldHeader` (`src/ui/headerFold.ts`, tested in
  `test/header-fold.test.ts`) takes the widths of the header's parts and returns how many of three
  steps it needs, in order: the main action shortens to its verb, the other view controls move into
  Display, the folders drop. The header measures each part where it is drawn, once per change of
  size (a `ResizeObserver`), remembers a folded part's width from when it was last drawn whole, and
  asks again; it never redraws itself to see whether a step worked. A new path or action clears what
  it remembers and draws whole once before paint. It says how far it folded as `data-dag-fold`.
  Under 720px every step is taken, the views take a row of their own, and Export folds into the `⋯`.

### The side panel

**One column at the right of the window, one tenant at a time** (#669, decisions 3.1 and 2.4):
Details or the Assistant. Before, a board's editor panel, a task's properties and the Assistant were
each a column of their own, added side by side: with all of them open a 1440px window left the page
116px. Now `Shell` lays the window out as the sidebar, then `.dag-docs` — the window row over
`.dag-docs__under`, which is the pages (`.dag-docs__pages`, every tab's frame) beside the side panel
(`src/ui/SidePanel.tsx`). The window row spans both, so the two buttons sit over the panel they open.

- **Where each right-hand panel went.** The board's editor panel (`Inspector`) is the top of the
  board's Details, drawn in the side panel, with the board's own properties under it since #670; a
  task's properties (`TaskPanel`) are a task's Details, drawn there too (folded into the line above the text when there is no room, as before); the Assistant's panel is
  the other tenant. The library was already a tray over the canvas (`dag-library`), and the Graph's
  panel a card over its stage: neither is docked, so neither is a tenant.
- **Details is the page's state, drawn by the window.** A page says what Details is with
  `useDetailsPanel` and draws it with `DetailsSlot` (`src/ui/details.ts`), a portal into the panel's
  Details half, so the inspector keeps its React tree, its editor and its draft. The half is always
  mounted, so a page that opens Details paints into it in the same frame; a snapshot renders no
  window and draws no Details. Only the page in front draws: a note kept mounted behind it is silent.
- **The rule is one pure function** (`src/ui/sidePanelRule.ts`, `test/side-panel.test.ts`), applied by
  `Shell` in a layout effect, before the frame is painted: when a change puts both tenants in, the one
  that just asked keeps the column. The Assistant opening (its button, `space A`, find and run) calls
  the page's Details `close` (the board's editor closes, flushing its draft); Details opening on the
  page already in front (its button, a double-click, a problem's *Show*) closes the Assistant; a page
  that *arrives* with its Details open — a tab brought forward — leaves the Assistant where it was. A
  task's properties have no `close`: while the Assistant holds the panel they step into the line above
  the text, without touching the folded-or-open preference, and come back when it closes.
- **One width** (`dag:side-panel-w`, `src/ui/sidePanelWidth.ts`): 360px by default, dragged at the
  frame's left edge or moved by the arrow keys on it, for both tenants. It replaced the inspector's
  and the Assistant's own widths (`dag:inspector-w`, `dag:assistant-w`, read by nothing now).
- **It arrives at the base duration and takes its width at once** (#682): the panel enters from the
  window's right edge (from the foot when it is the phone's sheet) on `--dag-ui-motion-base`, and
  only its `transform` and opacity move. The page under it is redrawn once at its new width, never
  frame by frame; `e2e/side-panel.spec.ts` counts the canvas's published width. Switching tenants
  moves nothing: the frame stays where it is. **A page arriving is not a press**: a tab brought
  forward with its Details open un-hides the frame without the entrance; `Shell` sets
  `data-dag-arriving` only when the tenant is opened on the page already in front.
- **A task's room** for its properties beside the text is measured on `.dag-docs__under` (the page and
  the panel together), never on the page alone, which narrows when the panel opens and would fold the
  panel it had just made room for.
- **Under 720px** the panel is a sheet over the window, as the Assistant's was, and Escape closes it;
  between there and the width that docks it, it is a drawer over the page (*What gives way*, below).
  **Docked, Escape never closes it** (#681): its button, `Ctrl/⌘+Shift+\` (Details) or `Ctrl/⌘+J`
  (the Assistant) does (*The keys every page shares* in `getting-around.md`).

### What gives way

**The page has a floor of 560px** (#671, decision 3.4). Before it, the shell had one breakpoint at
720px, and between there and a laptop the page took what was left: two panels on a 1024px window
left the canvas 96px. Now the regions give way in a fixed order and come back in the reverse order:

1. **The sidebar steps aside** (under 1192px with the panel open at the working sizes, under 792px
   alone). It is drawn as a column put away is: the toggle and a hover show it over the page, and the
   window row keeps the toggle's slot. A press on the toggle pins it there or puts it back; it never
   docks it, which would take the page under its floor.
2. **The side panel becomes a drawer** (under 920px): the same frame, `data-dag-sidepanel-at="drawer"`,
   positioned over the right of `.dag-docs__under`, so the page keeps the whole width. Escape from
   inside it, or a press on the page (a `click` in `.dag-docs__pages`, captured), gives the panel up the way its tenant's button would — `closeAssistant()`, or Details'
   `close` (its `toggle` on a task, which has none) — and Escape hands the focus to that button.
   The press is the `click` and not the `pointerdown` because the drawer going moves the floating
   bars: shut on the way down, the dock's control moved from under the pointer and the press never
   landed (`dock.spec.ts` found it). `App` takes the drawer's overlap off `--canvas-w`, so the dock,
   the zoom cluster and the rest stand in the part of the canvas the drawer leaves in view; the
   canvas and the board's layout keep the whole width.
3. **Under 720px both are sheets**, as before.

Load-bearing:

- **The rule is one pure function**, `giveWay` in `src/ui/giveWay.ts`: from the window's width, whether
  the sidebar is wanted docked and how wide it is, and whether the panel is open and how wide it is,
  to where each is and how wide the page is. `test/give-way.test.ts` sweeps every width from 320 to
  1920px with every combination and asserts the floor, the order and that nothing closes. The widths
  are the regions' **as drawn** — `sidebarDrawn` mirrors `.dag-sidebar`'s `--sidebar-cap`, `panelDrawn`
  the panel's `max-width: 50vw` — so a dragged width moves the steps. Change one, change the other.
- **`Shell` reads the answer and nothing else asks the width.** `useRoom` subscribes to `resize` with
  the answer's steps as the store's value, so dragging a window re-renders the shell once per step, not
  once per frame; the page follows the window through the flex row as it always did, and a board's
  `--canvas-w` moves once when a region steps aside or comes back. `check:design` refuses a
  `matchMedia` in the shell and a width media query other than the phone's.
- **Stepping aside writes nothing.** `dag:sidebar` stays as the person left it, and the panel's
  tenant is not touched: a column that stepped aside docks again by itself when the window widens or
  the panel shuts. A float pinned while it was aside is dropped when it docks.
- **The panel's width moved up into `Shell`** (`storedWidth` at mount, `rememberWidth` on settle),
  because the rule is measured with it; `SidePanel` draws the width it is handed.
- **A grip stops at the floor.** The sidebar's drag, and the docked panel's drag and arrow keys, stop
  where the page keeps 560px beside the other docked region (`dragRoom`), so letting go never makes
  something step aside. A drawer's edge is over the page and keeps only the half-window cap.

Names claimed, grepped first: `data-dag-sidepanel-at`.

Names claimed, grepped first: `dag-windowrow*`, `data-dag-windowrow*`, `data-dag-details-toggle`,
`data-dag-doctabs-fold*`, `data-dag-doctabs-alone`, `data-dag-pageheader`, `data-dag-fold`,
`data-dag-part`, `data-dag-action-verb`, `dag-toolbar__views`, `dag-toolbar__others`, `dag-toolbar__own`,
`dag-toolbar__display`, `dag-toolbar__action` and `dag-toolbar__more`, and for #668 `dag-headerpop*`,
`data-dag-display`, `data-dag-tasks-filters*`, `data-dag-graph-display` and `data-dag-calendar-make`;
the diagram owns none of them.

## The document tabs

`src/ui/tabs/`, across the top of the page: the window's documents, as a browser's tabs are (#264).
Every kind of document has one — board, note, quiz, table, attachment — and so do Tasks, the
Calendar, the Graph, Quizzes, the Trash, the Assistant, Search (#677) and Home, which is what a new
tab shows. Which page a tab is, its
label and its mark are each a `switch` ending in `assertNever` (`kindOf`, `tabLabel`, `identity` in
`model.ts`). The Tasks module has four places, so four tabs: *This week* (`?tasks=week`), which the
sidebar's Tasks row and find and run open (#726), all of the tasks (`?tasks=1`), *Inbox*
(`?tasks=inbox`, #725) and *Projects* (`?tasks=projects`, #728), each a row inside Tasks in the
sidebar; see *This week*, *Inbox* and *Projects and a project's page* in
[`tasks-projects-calendar.md`](tasks-projects-calendar.md).

**Not the page foot.** A board's pages are `PageFoot` along the bottom and own `dag-pagefoot*` and
`data-dag-page*`. These are `dag-doctabs*`, `data-dag-doctab*` and `dag-docs` (the column the strip
and the page share), grepped first; the diagram owns none of them.

**The tab list is the app's, and the address is always the tab in front's.** A tab is an id and a
*place* — the page half of the query (`PAGE_KEYS` and `ref`, in one order); the window's own keys
(`vault`, `theme`, `snapshot`, `view`, `ws`) stay in the address and belong to no tab. So a deep
link, a reload, `?view=1` and `?snapshot=1` read the address as they always did, and a snapshot is
one page with no strip and reads no preference. Each history entry's `dagHistory` state carries the
tab it was made in (`src/ui/history.ts`):

- **Switching tabs is a `pushState`** of the tab's place, so Back after a switch is the tab you came
  from. That is the one rule a browser does not have — its Back is per tab — and it is the reason
  this design was chosen over a history per tab: the window has one history, the desktop's
  Alt+Left and mouse buttons drive it, and a second one beside it would be a second Back that only
  the page could see.
- **Popping to an entry brings its tab to the front** with that place (`adopt`). An entry whose tab
  has been closed, or one made before there were tabs, goes to the tab in front: **Back never
  makes a tab.**
- **Closing the tab in front is a `replaceState`** to its neighbour, because the closed tab is not
  somewhere Back should go.

**One tab per document or page.** Opening something another tab already holds goes to that tab
rather than opening it twice (`holding`); a board's tab is the board on any of its pages, a calendar's
on any date. Home is the exception: two Home tabs are two places to start from.

**How one opens.** A middle click, or Ctrl/⌘ and a click, on anything that opens a document — a
search hit, a row on Home, a calendar item, a link in a note — opens it **behind** the tab
in front, as a browser opens a link; Shift as well opens it in front. Successive tabs opened behind
one tab line up after it in the order they were opened. None of those places was written to pass a
modifier along, so `intent.ts` notes the press in the capture phase and `visit` in `App` asks while
the same event is dispatched; a middle click is an `auxclick`, which each opener answers with
`onAuxClick={middle(…)}`. **The sidebar and the Tasks page keep Ctrl/⌘-click for their multi-row
selection**, so a row there opens a tab by a middle click — or, in the sidebar, its menu's *Open in
a new tab*; the calendar's item menu says the same and does the same. The strip's `+` opens Home in front.

**It is drawn from one tab**, in the window row (*The window row and the page header* above). It
used to wait for a second tab, so the whole page moved down a row the moment one opened; the window
row is there on every page anyway, so nothing moves now. Closing the last tab is not possible, so
the one tab has no `×` (`data-dag-doctabs-alone`). **Under 720px the strip folds** into the title of
the tab in front and a count, *Launch plan 3 tabs* (`data-dag-doctabs-fold`): a press lists the tabs
in a menu, the one in front ticked, with *New tab* under them (`data-dag-doctabs-fold-item`). The
strip keeps the tab in front in view as the window row narrows, not only when it changes.

### The tabs' keys, their order and their menu

`src/ui/tabs/keys.ts` (`tabKey` is the pure part, tested in `test/doctabs.test.ts`):

| Keys | Does |
|---|---|
| Ctrl/⌘+T · Ctrl/⌘+W | a new tab on Home, in front · close the tab in front |
| Ctrl/⌘+Shift+T | open the last closed tab again, where it was, in front |
| Ctrl+Tab · Ctrl+Shift+Tab, Ctrl+PageDown · Ctrl+PageUp | the next tab · the one before, round the ends (Ctrl on a Mac too, as in its browsers) |
| Ctrl/⌘+1 … 8 · 9 | the tab at that place · the last |

**They are the desktop app's.** A browser keeps every one of these chords for its own tabs and never
lets the page hear them, so in `anydag serve` they do what the browser does. The page listens anyway,
in the capture phase ahead of a board's and a note's own keys, and has them wherever a browser lets
one through. In the desktop app the window menu Electron gives every window holds Ctrl/⌘+W for
*close the window*, and a menu accelerator wins over the page: the shell takes the chord in
`before-input-event` and sends `tabs:close` instead (`desktop.md`). A window of one Home tab has
nothing to close, and the chord does nothing there; the window closes from its title bar or the
app menu. The letter is read off the key a person typed, as a browser reads it — Ctrl+Y on a Dvorak
board is redo, though its key is where T is on QWERTY — and off the key's place only when it typed no
Latin letter. Nothing else in the app binds these: the editors' chords with a digit carry Alt or
Shift. The list of keyboard shortcuts has them under *Document tabs*.

**Reordering** is the page strip's: a drag along the strip (`startDrag`, the tab under the pointer,
a bar where it would land, no click after the drop) or Shift and an arrow on the focused tab, which
keeps the focus. **A tab's menu** — a right click, or Shift+F10 or the menu key on the focused tab —
is `TasksMenu`: *Close*, *Close others* and *Reopen closed tab*. Closing others is a `replaceState`
to the kept tab when it was not in front; each tab it closed comes back with Ctrl/⌘+Shift+T, the last
closed first. Twenty closed tabs are remembered (`CLOSED_LIMIT`); a closed Home is not one of them.

**A tablist holds only tabs**, so a tab's `×` is the pointer's alone: `aria-hidden` and out of the
Tab order, beside the tab rather than in it. From the keyboard **Delete on the focused tab closes
it**, the WAI pattern's key for a tab that can be closed, and the focus goes to the tab that takes
its place; Ctrl/⌘+W and the menu's *Close* do the same. axe holds this wherever two tabs are open.

### What a tab keeps while another is in front

`src/ui/tabs/keep.ts`, and `TabFrame` in `App`. **Two ways, by what the page costs to build again.**

- **A note stays mounted.** Its editor holds what no file says — the caret, the selection,
  ProseMirror's own undo — and is the dearest page to build. The `LIVE_NOTES` (3) notes most recently
  in front stay in the DOM behind the page in front: `data-dag-docs-away`, laid out where the page is
  (so their width, scroll and measures hold) but `visibility: hidden` and `inert`. A note pushed out
  of the few is unmounted like any page — its pending write flushes as it goes — and comes back from
  the file with its scroll, **but not its editor undo**, which lived in the editor.
- **Every other page is unmounted**, and what it would lose is kept in memory by tab: a board's
  undo and selection (`useEditor`'s `keep`; undo is versions of the file, so plain data), its view
  per page (`Viewport`'s `keep`, put back only when somebody had placed it — an automatic fit is made
  again), and any page's scroll, found again by the path of classes from the frame and put back as
  the page fills in, until the person scrolls or presses something.

**A page kept mounted behind is told so** (`TabFrameContext`, `useTabActive`). Whatever it listens
for on the window or the document asks first, so only the page in front hears a key, a `dag:chrome`
or `dag:export` request, the part named in the address, or raises `data-dag-ready`:
`usePageKeys`, `useChromeRequests`, the note's `dag:export`, and in `NoteView` the locked-key
refusal, `useTarget` and the ready signal. Its address is its own place (`useBehindTabs`): what it
sets goes to its tab, never to the window.

**Switching tabs writes nothing**, of a file or of the app home: no page is told to save by it. A
note kept behind still writes what it was holding when its debounce is up, on the version it read,
and still adopts a change made to its file while it is behind (`onNote`), so it shows the change on
return with no 409 to answer. `e2e/doctabs-state.spec.ts` holds all of this.

**Memory.** `e2e/doctabs-memory.spec.ts` opens ten notes of forty paragraphs in tabs, each brought
to the front once, and compares the renderer's JS heap after a forced collection with one note's:
22.2 MB → 25.3 MB, ×1.14, held at ×1.5. The DOM's node count goes ×2.5 (892 → 2236), the three
editors kept behind. Closing a tab forgets what it kept.

### Where the tabs are kept, and their files

`src/ui/tabs/saved.ts`, the routes in `server/routes/meta.ts`, and `useTabFiles` in `App`.

**In the app's home, never in the vault.** `GET`/`PUT /api/tabs` keep a vault's tabs in the home's
`kv` as `tabs:<vault id>` (a 64 KB cap; `null` forgets them), and `rekeyVault` carries them when a
copied folder is given a new id. The vault holds the person's documents and goes wherever a sync
takes it; which of them one window had open is not one of them. **With the settings' sync off**
(`dag:sync`) the page keeps nothing of its own in the home, and the tabs are kept in its own storage
under the vault's key (`scopedKey("dag:tabs")`), as every preference is then — which is also why
each e2e context starts with none. A snapshot and `?view=1` neither read nor keep them. The write is
half a second after the last change and the same set is not written twice; `pagehide` sends what is
waiting. **Switching tabs is a write to the home, never to a file.**

**Opening the window.** `main.tsx` awaits `openSavedTabs()` before the history is installed and the
first render, so the first page drawn is the one that was in front:

- a reload is the tab that was in front, whose place the address already is;
- a bare address in a **new window** — a launch, a new browser tab — is the tab that was in front,
  and takes its place: the app carries on where it was left;
- a bare address in a window the app is already in is **Home**, as it always was — the Home tab the
  set has, or a new one beside the tab that was in front. A window is told apart by a mark in its
  `sessionStorage` (`dag:tabs-window`), which a reload and a link keep and a new window has not;
- a link to a document a tab holds brings that tab to the front;
- a link to any other is a new tab beside the one that was in front, the rest kept.

**A tab knows its file by id.** What is saved of a tab is its place and, when the listing gave one,
its file's id (`TabFiles`; the index gives every listed file an id without writing it). On each
fresh listing `reconcile` looks at every tab whose name the listing no longer has:

| The listing has | The tab |
|---|---|
| its id, under another name of the same kind | **follows it**: the tab in front by `replaceState`, one behind by its place |
| neither, and the tab was restored | is **dropped without a word** — it was never drawn this run |
| neither, and the tab is behind | is **closed and says why**: a toast that names it, with *View trash* when the trash has it (`data-dag-doctabs-closed="trash"`) and *its file is gone* when not |
| neither, and it is the tab in front | is left to its page, which already says the file is gone or trashed and offers the way back (`file-problem`) |

The tab the address named is never dropped quietly, for the same reason: a link to a file that is
gone draws the page that says so, not some other tab. No request is made to ask about a missing
file, so a listing a round trip behind costs nothing; a tab whose file was never seen by id (one
made a moment ago) is left alone until it has been. `e2e/doctabs-restore.spec.ts` holds this.
