# The local server and vaults

> The one Node process, the token and `Host` gate, the store, and several vaults in one server.

## The local server

`server/`. One Node process, Hono, answering every route the page, the CLI
and MCP call, from one or more vaults on this machine, and the grammar is a function call in it
rather than a service on another port (`server/grammar.ts`, `server/handle.ts`).

| Where | Owns |
|---|---|
| `server/main.ts` | `anydag serve <folder>`: bind `127.0.0.1`, mint the token, write `server.json`, print the URL, and remove it on `SIGINT`, `SIGTERM` or `SIGHUP` |
| `server/app.ts` | the gate — the `Host`, then the token — which vault a request means, the routes, and the built page |
| `server/context.ts` | the `Session`: the open vaults, `?vault=<id>` through `AsyncLocalStorage`, so no route learned there is more than one |
| `server/vault.ts` | the store over a folder: every kind listed and foldered, names that are titles, ids in frontmatter, attachments, the watcher |
| `server/listing.ts` · `list-worker.ts` · `front-store.ts` | the listing as the disk gives it — the walk, every stat and frontmatter read — the worker it runs on, and what each frontmatter says, kept in `<home>/fronts.sqlite` |
| `server/core.ts` | the Rust core's binding found and loaded, or not, and `ANYDAG_CORE`: the walk and the listing's stats and reads run in Rust when it is there ([`core.md`](core.md)) |
| `server/kept.ts` | the listing kept between answers while the vault is watched, and the tree it makes, changed only where something moved |
| `server/home.ts` | the app's home — `ANYDAG_HOME`, else the platform's data folder — and its `node:sqlite` index |
| `server/calendars.ts` | the person's other calendars (#738): their addresses in `<home>/calendars.json`, the copy last read of each, and reading them under `server/fetch.ts`'s guard — see the gate below and *Other calendars* in [`tasks-projects-calendar.md`](tasks-projects-calendar.md) |
| `server/grammar.ts` · `grammar-worker.ts` | the grammar as function calls, its parse caches, and the worker the whole-vault parses run on: a process, ended when idle |
| `server/parsing.ts` · `pace.ts` | the texts of `/index` and `/corpus` read, parsed and kept where the grammar runs · a whole-vault loop in slices |
| `server/parse-farm.ts` | a big cold read's parsing spread over helper processes the worker starts, ended when the read is done (#657) |
| `server/parse-store.ts` · `searching.ts` | what the grammar parsed, kept in `<home>/parse.sqlite` · a vault's corpus and search, answered in the worker |
| `server/words.ts` · `upkeep.ts` | the corpus's words, an FTS5 index beside its rows in `parse.sqlite` · that index kept up to date as a watched vault changes |
| `server/routes/` | one module per family: documents, folders, files, meta, events, vaults, preferences |
| `server/schema/` · `server/openapi.ts` | each family's request bodies, answers and route rows, as zod · the table they make, and the OpenAPI document (*The local OpenAPI document*) |
| `server/mcp/` | the MCP server: `TOOLS`, each calling its route |
| `server/connect.ts` | how the CLI and MCP reach a server: `server.json`, or one in-process |

Nine things are load-bearing:

- **Nothing the app needs to be correct lives only outside the vault.** A document's id is `id:` in
  its frontmatter; an attachment's is `<vault>/.anydag/files/<id>.json`; a vault's own id and
  settings are in `<vault>/.anydag/`. The SQLite file in the app's home maps id → path, created,
  title and kind so the app, the CLI and MCP agree without walking the vault, and it is an index:
  delete it and the next open rebuilds it, losing practice records and each vault's saved tabs
  (`/api/tabs`, `sidebar.md`) and nothing else. Beside it,
  `parse.sqlite` is what the grammar made of each text, a cache by stat and sha1, and the search's FTS5
  index of their words (#267): delete it and the vault is parsed and indexed again, in the
  background once a watched vault opens, or by the next question. `fronts.sqlite` is what each text's
  frontmatter says against the stamp it was read at (#656): delete it and the next listing reads every
  text again. **SQLite is never in the vault**, because a sync tool copies
  a database while it is written.
- **Frontmatter wins.** Two files with one id — a copy made in a file manager — keep it for the
  older by created date, and the copy is given a new id, written into it. A file moved outside the
  app keeps its id and the index learns the new path from the watcher.
- **A folder that went says each document in it went.** A folder moved or removed by another program
  is one watcher event at the folder's own path and none at the files inside it, so the feed only
  said `dag:boards` and a page holding a document in it drew it as live while every edit answered
  404 (#403). `Vault.folderWent` names each document the watcher last knew under that path — the
  `present` map keeps each path's spelling on disk for this — and emits it gone, as a file rename
  does; the page draws its `missing` card, and a tab whose file carries an id follows it on the next
  listing. A board write answered 404 draws the same card on its own (`useBoard.ts`), for whatever
  the feed does not say.
- **The token and the `Host` are the whole security model**, and both are checked on every request
  to the API — see *Things that will bite*. `server.json` is written mode `0600`. The API answers
  twice: at the root it takes **only the header**, which the shell, the CLI, MCP and the Vite proxy
  send; under `/s/<secret>/` — a path `createApp` mints per launch and tells only the page that
  opened `/?token=…`, in the redirect's fragment — it takes `anydag serve`'s cookie too, whose `Path`
  is that prefix, because a cookie on `/` reaches every port of `127.0.0.1` and whoever listens there
  (#339). The prefix is taken off before routing, and is in no route, log, error or `server.json`.
  **The gate denies by default**: the routes answer only a request one of those two branches handed
  them after checking its credential, and refuse any other; the API spelled any way but the one the
  routes are written in (`/%61pi/…`, `//api/…`, `/API/…`, `/api%2F…`) is a `400` whatever it carries;
  and every other path goes to an app of its own that serves the built page's files and nothing
  else — a `404` with no page.
  A write that carries the token only as the cookie must also come from the page's own origin
  (#336). The page and its assets at `/` need no credential: they hold no data
  (`test/server/gate.test.ts`, `e2e/credential.spec.ts`).
  **What the gate does not cover: the one request the server makes on its own** (#738). Every other
  request this process makes leaves because the person or an agent asked for that one thing (a
  model, a sync server, a URL `file_upload` was handed). The other calendars are read on their own,
  when the calendar opens: `server/calendars.ts` fetches each address the person added in Settings
  through `server/fetch.ts`'s guard — `https:` only, every resolved address public and the connection
  pinned to it, checked again at each of at most five redirects, 5 MB and 15 s — so the server is
  never a way to reach this machine's own services or its network, a calendar on the person's own
  network included. **The address is a secret held like the token**: `<home>/calendars.json`, mode
  `0600`, never in a vault (so never synced), never in `settings.json` (which is the page's), never
  in an answer once saved — the routes and `calendar_list` know a calendar by id and name — never in
  a log, and never in an error, whose sentence is one of `PROBLEMS` and names nothing of it. Adding,
  reading again and removing are page-only (`docs/parity.json`), and a chat's guard refuses each
  write, as it refuses every route outside its list. The copy last read is `<home>/calendars/<id>.ics`,
  rebuildable; `test/server/calendars.test.ts` holds each refusal and each place the address must not be.
- **One server, several vaults.** Each vault has its own change feed, and `/__board/transfer` moves
  a document or a folder between two open vaults with its id and created date.
- **Nothing the store may do may block sync**: no single shared index file in
  the vault, `.git/ .stversions/ *.sync-conflict-* *.icloud .trash/` ignored, the sha1 base, the 409 and
  `merge3` kept, and opening never writes.
- **No request waits behind the listing** (#283). `Vault.tree()` — what `/__board/list`, `/index`,
  `/corpus` and every other whole-vault read start from — walks the folder and reads every text's
  frontmatter on a worker (`server/list-worker.ts`, which keeps each text's frontmatter against its
  stat, so a second listing reads only what changed — and keeps it in the app's home too, so the first
  listing of a server started again does, #656), sends it back in parts asked for one at a time,
  and brings the index into line in slices of 8 ms, each its own transaction, handing the thread back
  between them; `/__board/list` writes its 9 MB of JSON a key at a time the same way. On 50,000 files
  the first listing held every request for 5 s, the board the person opened included, and a warm one
  for 1.1 s; now none waits more than about 40 ms for either. Two things keep it correct now
  that it is no longer one step: **a listing asked for while one runs waits for it and runs once more
  for everyone who asked meanwhile**, so an answer is never older than its question; and **a move made
  here while one walks or reconciles makes it start again** (`moves`, see *Things that will bite*),
  three times and then on this thread. Where no worker is built beside the bundle (the unit suite) or
  `ANYDAG_LIST_INLINE=1`, the same code lists inline, still reconciling in slices. **Nor behind
  `/index` or `/corpus`** (#287): their texts are read on the grammar's worker, never on this
  thread, and only what changed comes back — see *Search*.
- **Nor behind opening a document the index has not seen** (#286). `/__board/get` answers with the
  document's id, and on an app home that has never listed the vault — a first launch, a deep link
  into an imported vault — a note with no `id:` used to have it found by a walk of the whole vault on
  the server's thread: 5.7 s on 50,000 files. `Vault.rowNow` gives it its row alone instead: a text
  with no id of its own has nothing to collide with, so it is minted the provisional id the walk would
  have minted it, and one whose id the index does not hold keeps it. Only what needs the walk —
  an attachment, whose id is a record that may name the path it was moved from, and a text whose id
  the index holds at another path — waits for a listing (`row`), off this thread; a rename or a trash
  that meets one walks here (`rowHere`), so the name it settled on cannot be taken in between. The id
  answered is the one the next listing gives the file — see `given` in *Things that will bite*.
- **A warm listing costs what changed, not what the vault holds** (#280). `anydag serve` — and so the
  desktop app — watches each vault from the moment it opens it (`Session.watchVaults`), and while the
  watcher runs `Vault` keeps its last listing (`server/kept.ts`): every document with its stat,
  frontmatter and row, every folder with its mtime, and the tree they make. The next listing does
  not walk. It reads every folder's mtime — a document made, renamed or deleted by anybody moves its
  folder's, so what a folder holds is never older than the question, and on 50,000 files in 991
  folders that is a millisecond — reads again each folder that moved and each path the watcher named
  since, settles those documents' rows the way the walk's reconcile would, and makes a new tree
  sharing every field nothing touched; while nothing moved it answers the same tree, and
  `/__board/list` the same JSON. **A text written in place moves no folder, so it is the watcher's
  to say**: it is in the listing once the watcher has reported it — the moment the change feed tells
  the page, and before the page asks — and not before. A row written outside a listing says so
  (`putRow`, `dropRow`), and it walks again whenever only a walk can say: more than 2,000 new or changed
  texts at once, a document taking an id another still holds, an attachment with no row, an attachment
  record somebody else wrote, the watcher reporting dropped events, a held duplicate fix released.
  `/__board/index` reads only texts whose stamp moved — the stamp goes with each name to the `Reader`
  on the grammar's worker (#287), which answers a text at the stamp it read it at without looking at
  the disk — and resolves links again only for documents whose parse moved while no name or title
  did. On 50,000 files a warm `/list` went from 1.1 s to about 25 ms and a warm `/index` from 2.9 s
  to about 50 ms. **Why not the watcher alone,
  or a stat-walk behind it every time**: the folder check costs a millisecond and makes every
  addition, rename and deletion exact at the question, where the watcher reports a change about 75 ms
  after it lands; a stat of every file would be 60–100 ms on every answer at 50k files to catch only an
  in-place write the watcher reports anyway. `ANYDAG_TEST_WATCH=1 npx vitest run test/server` runs the
  store's contracts with every vault watched, which CI does beside the fast tier;
  `test/server/kept.test.ts` compares the kept tree with a walk's after each kind of change.
  **A restart costs a stat per file, not a read** (#656): what the listing's worker keeps of each
  text's frontmatter is kept in `<home>/fronts.sqlite` too (`server/front-store.ts`), a row per text
  with the stamp — mtime, size, inode — it was read at, written in one transaction per listing on the
  worker's own connection. Its own file rather than a table in `anydag.sqlite`, so a cold listing's
  50,000 rows never hold the lock the server's thread writes the index under. The first listing of a
  server started again takes each stored front whose stamp still matches and reads the rest — on
  50,000 files 6.7 s became 1.5 s (`limits.md`) — and a row another build cut (the listing worker's
  bundle, hashed) is not trusted. `test/server/front-store.test.ts` holds `/__board/list` and
  `/__board/index` to what reading every text answers, after files changed every way a stamp can
  while the server was down.
- **On Linux a folder made with a folder already in it gets a watcher of its own** (#405). inotify
  watches one folder at a time, and `@parcel/watcher` starts watching a new folder when it hears it
  made, without looking inside: `mkdir -p a/b` left `a/b` unwatched for good, and a file written into
  a new folder before its watch began was never reported. So when the watcher reports a folder made,
  `Vault.inside` looks in it: a folder already in it means a second subscription rooted there
  (`Vault.cover`), whose own walk watches everything under it — inotify shares a folder's one watch
  between the two, and lets it go with the last — and every file found once it holds is said as made;
  files only (the folder itself is watched) are said as made at once. A cover lasts until its folder
  goes or the vault closes. **A subscription is begun again when a folder inside it went between the
  watcher's walk and its watch** (`subscribeAt`, #389): `@parcel/watcher` fails the whole of it with
  ENOENT (ENOTDIR when a file took its name), which left the vault unwatched and the rejection
  unhandled; the folder's going is its own event, so a second walk without it is all it takes —
  once the backend has let the failed walk go, which it does at once when nothing else is watched,
  and keeps by the folder's path while another vault's watcher or a cover holds it.
- **`/api/auth/me` answers the one local user, always.** The page's account context is a constant;
  there is no sign-in, no session and no share link. Logs are sent only once the person says yes —
  see *Logs*. Feedback leaves only when the person presses Send, through a relay that alone holds a
  GitHub token — see *Feedback*.
- **Generation is the person's key** (`plugins/generate/`): the prompt card's providers
  read it from the environment or `.env.local` in development and, in the desktop app, from the OS
  keychain through `safeStorage`.

`test/server/` is the store contract and the routes in vitest over a real folder and a real index.

## The local OpenAPI document

The server describes itself in **OpenAPI 3.1, generated from the code** (#531), through the builder
the sync api server's document goes through (*The OpenAPI document* in [`api.md`](api.md)):
`GET /api/openapi.json` answers it, behind the token and `Host` gate like every route, and
[`docs/api/local.openapi.json`](../api/local.openapi.json) is the committed copy, with its reference
beside it ([`docs/api/local.md`](../api/local.md)). It is what a client of the HTTP API reads instead
of the handlers — every route, its parameters and body, every answer with its status, and the
refusals the gate, the chat's guard and the vault scoping give any route without the route saying so.

| Where | Owns |
|---|---|
| `server/schema/fields.ts` | the registry; `field`, `kept`, `body`, `bodyThen` — how a body's field is read and described; the shared answers (`Refusal`, the 409's `Conflict`) |
| `server/schema/row.ts` | a route's row, and `route()`, which adds the answers the server around it gives: `401 token`, the guard's `403`s and the cookie's `origin`, `404 vault` on a scoped route, `409 no-turn`, `500` |
| `server/schema/{docs,folders,files,tags,vaults,meta,chat,cloud}.ts` · `shapes.ts` | each family's bodies, answers and rows · the answer shapes more than one family sends |
| `server/openapi.ts` | `ROUTES`, and `localDocument(features)`: the `cloud` rows only when that switch is on |
| `test/server/spec.ts` · `answers.setup.ts` · `openapi.test.ts` | an answer held to the document · that check on every app the unit suite makes · the contract |

Load-bearing:

- **A body is read through its schema** (`bodyAs` in `server/http.ts`), and **no route changed what
  it accepts or answers**: a field's check moved from its handler into the schema with the handler's
  own sentence and status (`field`'s `read`), declared in the order the handler checked, so the first
  refusal is the one it was. Only a check made before the route touched anything moved; one made
  after a read of the vault (a `404` first) stays after it, and its field is `kept` — described,
  handed over as it came. So is a field the handler only coerces (`/__board/delete` echoes `name` as
  sent). A body is an open object, as the handlers read it.
- **`base` and the `409` are what they were.** `base` is read by `baseFrom`, absent or `null` "I have
  not seen it", any other non-string a `400`; a stale one is still `{error, base, text}`, which every
  row that writes under a `base` declares (`conflict`, `ConflictOrRefusal`).
- **The table is held to the code three ways** (`test/server/openapi.test.ts`): every route `routes()`
  registers is a row and every row a route; the same against `docs/parity.json`'s `rest` columns and
  the source `scripts/parity.mjs` reads; and the document is valid OpenAPI 3.1 by the OpenAPI
  Initiative's schema, its refs land, and its bytes are the committed ones.
- **Every answer the unit suite records is held to the document.** `vitest.config.ts`'s
  `setupFiles` wraps `createApp`, so every answer an app a test makes gives goes through
  `test/server/spec.ts`: a status the row does not list, another media type, or a body its schema
  refuses — every object closed, so an unnamed field fails too — fails the test that met it. The
  gate's own answers (`401`, `421`, `400 path`) and the routes' `404` for a path no row has are held
  to the gate's shape, not a row's; a stream and bytes to their status and type. The routes no other
  test asks are asked in `openapi.test.ts`.
- **A switch that is off leaves its routes out**: `GET /api/openapi.json` on a server with `cloud`
  off has no sync, logs or feedback row, as those routes answer 404. The committed copy is `cloud` on.
- **`info.version` is the document's**, not the app's: a release that changes no route changes no byte.

Adding a route: a row in its family's `server/schema/` file (the body its handler reads through
`bodyAs`, its answers, and the refusals it makes itself), a line in `docs/parity.json` and
`npm run parity`, then `npm run openapi` and commit the two files in `docs/api/`. `check:openapi`
and the contract test fail until each is done.

## The development server

`npm run dev` is not this server: Vite serves the page and proxies `/__board` and `/api` to
`anydag serve` on `ANYDAG_API_PORT`, adding the run's token in the proxy (`vite.config.ts`). The
development vault and `.dev-home/` sit inside Vite's root, so the dev and preview servers bind
`127.0.0.1` — `ANYDAG_DEV_HOST` is the explicit opt-in for a listener beyond loopback — and
`server.fs.deny` refuses `.dev-home`, `.anydag`, `.git`, `.claude` and the other credential
dot-folders in every form (`?raw`, `%2E` and `/@fs`). The proxy still accepts only a loopback
`Host`, and refuses a request whose `Origin` is not the page's own or whose `Sec-Fetch-Site` is
`cross-site` or `same-site`, before it attaches the token. `scripts/dev.sh` mints a token per run; `server.json` is
where `scripts/session.mjs`, the CLI and the e2e suite read it.

## Feature switches

The features that talk to an AnyDag server somebody else runs — **sync, the anonymous logs, Send
feedback, and any later thing that needs one (accounts, say)** — are behind one
switch, `cloud`. The server decides it, and everything else asks the server: it is not a preference,
there is no second copy of the answer in the page bundle, in `localStorage`, or anywhere else.

| Where | Owns |
|---|---|
| `server/features.ts` | the read: the build default, the run-time override, the answer |
| `src/features.ts` | the page's half: one `GET /api/health` at boot, `useFeatures()` for everything gated |
| `server/routes/meta.ts` | `GET /api/health` now answers `features: { cloud }`, beside the version |

The switch is read as follows, from one function (`cloudOn`):

- **The build bakes it.** `server/build.mjs` and `cli/build.mjs` define `__ANYDAG_CLOUD__` from
  `ANYDAG_CLOUD_BUILD=on|off`. **Off unless a build says on.** The release workflow never says on, so
  no release carries the server-backed features; a checkout's own build (`npm run dev` via
  `scripts/dev.sh`) runs on without baking anything, because the override says on.
- **The run time overrides it.** `ANYDAG_CLOUD=on` (or `off`) beats the build in everything that
  reads the environment in this process: the server's routes, the CLI's own answer and help table,
  the test suite (which defaults to on — see `vitest.config.ts` and `scripts/checks.sh`).
- **The page asks.** `/api/health` answers it; `/api/sync/*`, `/api/telemetry*`, `/api/feedback` and each
  later route behind the switch are registered only when it is on, so off they are a plain 404. The sync
  links start no loop; `Telemetry` (`server/telemetry.ts`) records nothing and never reads an
  address baked in for logs; the MCP server — and a chat's tool list — leaves out `sync_status`, `sync_now` and `feedback` by asking the same `GET /api/health`
  (`listTools` in `server/mcp/tools.ts`); the CLI's `sync` group and `telemetry` command answer with
  one line — *Sync is not available in this build.* — and are out of `anydag --help` when the CLI's
  own build says off.

**One exception to #103's rule (#326): Settings → Privacy is drawn in every build.** Off, it is the
anonymous-logs toggle and one sentence saying logs are not sent from this version yet. The toggle
records the choice in the browser (`dag:telemetry-pending`), makes no request and sends nothing; the
first build whose switch is on carries that choice to the app's home (`PUT /api/telemetry`) before
it asks anything, so the choice made in an off build is the one an on build starts with. No other
server-backed surface follows it: Sync, Send feedback and the first-run logs question stay hidden.
This is the only component mount that ignores the switch.

Nothing is deleted when the switch is off. A vault that was linked keeps its `key` and `pair.json`
in the app's home, a consent answer keeps its place in `kv`, and turning the switch on
(`ANYDAG_CLOUD=on` on any build) resumes them: the loop starts at the next vault open, the next
page asks the question only if it was never answered. The gates live at the edges — route
registration, the loop start, the tool list, the component mount — and are guards around code that
stays built and tested.

`docs/parity.json` marks the gated rows `{"flag": "cloud"}`; `docs/PARITY.md` draws them with a
dagger. `skills/anydag/SKILL.md` says its sync and telemetry entries exist only when the switch is
on, and `scripts/check-skill.mjs` tolerates those names in a table that is drawn without them.

## Vaults

A **vault** is a folder — Obsidian's word and Obsidian's model. The sidebar's first row
names the open one and opens the switcher: the recent vaults, *Open folder…*, *Create vault* and
*Close vault*. Settings → This vault → General says where it is and closes it; its attachments
folder is on Files. The switcher draws each vault as a two-letter monogram on a tint of a
hue hashed from its id, with its name above the shortened path — so *vault* and *vault-two* are not
the same V, and a screen reader hears the name rather than the home directory first. *Close vault*
says which one it closes.

The first screen before there is a vault at all is `src/ui/Welcome.tsx`'s `NoVault`:
the recent list, *Open folder…* and *Create vault*, each opening a form that names itself —
**Open a vault** or **Create a vault** — with its labels above their fields and one filled primary
action. A refusal from the server is drawn under the form without moving its buttons.

| Route | Does |
|---|---|
| `GET /api/vaults` | the recent vaults, the open ones first |
| `POST /api/vaults/open` `{path}` · `/create` `{path}` · `/close` `{id}` | open a folder, make one and open it, close one — **never deleting it** |
| `POST /__board/transfer` `{name, kind, to}` · `{folder, to}` | a file, or a folder whole, to another open vault |

Eight things are load-bearing:

- **Closing never deletes, and nothing in the app removes a vault's folder.** A vault is a folder
  the person already owns; the file manager is where it is renamed or thrown away.
- **A vault's id belongs to its folder.** A folder whose `.anydag/vault.json` claims an id the home
  already maps to another folder that still exists and still claims it is a copy: it is given a
  fresh id, and the original's recent row and sync link are left alone.
- **Every path the store resolves stays in the vault's real path.** `Vault.abs` follows the root
  once and refuses an existing component that links out of it; a write checks again immediately
  before it lands.
- **A vault inside another is refused**, both ways: one file would be two documents with two
  owners, and the watchers would report every change twice.
- **An existing `.obsidian/` is never touched**, and every dot-folder is neither listed nor walked.
- **The page names its vault in its address**, `?vault=<id>`, pinned once at startup by
  `src/vault/current.ts` and carried on every request by a `fetch` wrapper, the `EventSource` and
  `<img src>`; a bare `/` resumes the vault opened last. **Switching is a page load**, so no
  subscription, cache or preference is left behind, and it happens once per page.
- **A vault's own preferences are `<vault>/.anydag/settings.json`** — the favourites, the
  attachments folder, the links switch and the settings card's vault half — so a vault opened on
  another machine works the same; the person's own are the app's home's, the theme and the AI choices
  among them since #191 (`settings.md`). `WORKSPACE_PREF_KEYS` is still the name of the split in `src/settings/`.
- **A file keeps its id across a transfer**, and a reference from a file left behind stops resolving
  there: an id resolves within its vault.

**Out, and why** (#267, each measured or read against the code first): **removing the local port**, or a
second transport between the page and the server — `anydag serve`, the CLI and MCP reach this server
over HTTP, the token and the `Host` are the whole security model, a second transport would double what
has to be guarded, and the forward through `anydag://` costs 0.7 ms a request (`limits.md`);
**SQLite indexes for what the Tasks, project and calendar views filter on** — those views filter the
listing, which is kept in memory and changed where something moved (#280), so there is no query to
index: every query the home does run is on a primary key or a unique index, every statement is
prepared once (`Home.sql`, `Shelf.sql`, `SyncState.sql`), and bulk writes are already transactions;
**caches in the vault** — a search index, graph positions — because opening a vault writes nothing
to it and everything rebuildable lives in the app's home.

**Out, and why:** collaborators and permissions (a vault is a folder; a person shares it the way they
share any folder); references across vaults; and sync, which is the folder's — Syncthing, iCloud,
git — and which nothing here may break.
