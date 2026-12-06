# Attachments

> Any file kept in the vault: ids, previews, what the server serves inline, the zip export.

## Attachments

An **attachment** is any file a person keeps: `<vault>/<name>.<ext>`,
by default in the vault's one `attachments/` folder. It is listed,
foldered, moved, favourited, searched and carried between vaults as a note is, with a permanent id
(`<vault>/.anydag/files/<id>.json` holds `{path, title}`, since a PDF has no frontmatter), and it is
opened at `?file=<name>`.

| Where | What it does with one |
|---|---|
| the sidebar | Upload (the actions, or a folder's `+`) and files dropped from the computer onto a folder; a row wears an icon for its sort — PDF, picture, sheet, slides, document, audio, video, archive, text |
| its own page, `?file=` | its title at the top, which renames it; the file drawn — a picture, a PDF through pdf.js, audio and video in the browser's players, text as text — or a card with its type, size and Download; all of it in the reading column under the page header, whose More holds the file's rows, and a file that has gone says so in the state form (#680) |
| a note | `/` *Upload file*, or a file dropped from the computer: kept beside the note and embedded at the caret; `![Title](dag:<id>)` draws a picture inline and anything else as a card that previews in place |
| a board | a file dropped on the canvas, Import, or a sidebar row let go over it: a picture is an `image` fence with `src="dag:<id>"`, anything else the placed card every document is |
| `?view=1` | the page read-only; a note or board draws the files it names |
| Export | a board or a note that names an attachment or a pasted picture saves as `<name>.zip` |
| Settings → Export | the largest file and the types this server takes, read-only |

Nine things are load-bearing:

- **A pasted image is an attachment too.** It is kept in
  the vault's attachments folder like any upload (`storePasted` in `server/routes/files.ts`), so one
  picture pasted into two notes is two references to one file — a screenshot belongs to the vault
  rather than to the document it was pasted into. `<name>.assets/` is read, so every
  existing document still draws, and never written again. Its route, `/__board/assets/*`, sends
  the headers `/__board/file` does (`fileHeaders`: the sandbox CSP and `nosniff`, or an SVG opened
  as a page runs script on the app's origin), and checks the `.assets` folder only after the path
  is normalised, since it decodes an `%2F` the router left alone (#10, `test/server/legacy-assets.test.ts`).
- **The name keeps its extension and nothing else's does.** `specs/Q3 report.pdf`: a portable stem
  (`cleanSegment` in `server/names.ts`), then an extension of `[a-z0-9]{1,12}` the vault lists —
  `md` and `assets` refused, so no attachment is ever a document or a picture folder. A move keeps
  the extension whatever `to` says (`fileTarget`): renaming a PDF does not change what it is.
- **A `.anydag/files/<id>.json` is read as untrusted.** It syncs, and a record whose `path` no vault
  name can be (`../../x.pdf`, refused by `refusal()`) is dropped like one that does not parse, and a
  path `abs()` refuses is never an orphan: such a record once made the whole listing a 400 (#9).
- **The title is the index's**, because a PDF has no frontmatter: its `.anydag/files/<id>.json`.
  It starts as what the file was called on the uploader's disk, and
  `/retitle` with `follow` moves the name to the title's stem, extension kept.
- **The server decides what a file is, off the extension** (`server/uploads.ts`), and ignores the
  `Content-Type` the browser sent. It serves inline only what a browser draws safely — a picture, a
  PDF, audio, video, plain text — and everything else as a download; always `nosniff`, and a
  `sandbox` CSP on everything but a PDF, which Chrome will not draw under one. An `.html` uploaded
  here is a download and never a page on the app's origin; an `.svg` is drawn only as an `<img>`.
- **The bytes are the request body**, `POST /__board/file?name=&folder=&title=`: twenty-five
  megabytes are thirty-three as base64, and a multipart form wants a dependency the server does not
  need. **The bytes are streamed, never held whole** (#278): the body goes to a temp file beside its
  target (`.<leaf>.<pid>.<random>.tmp`, which the watcher ignores), hashed — the index's sha1 and the
  answer's `sha256` — and checked against the limit as it passes, and is renamed into place once the
  last byte is down; the name is settled only then, so two uploads of one name at once are two
  files. An oversized file is refused at its first chunk over; one that stops half-way — the
  connection dropped, or fewer bytes than its `Content-Length` — is a `400` and leaves no file, temp
  or otherwise (`putFile` in `server/vault.ts`, which a move between vaults streams through too). A
  500 MB upload raises the server's memory by about 80 MB, the same as a 100 MB one
  (`limits.md`). The page checks the same two limits before it sends anything (`refusal` in
  `src/files/upload.ts`, the server's sentences word for word), and a board says a refused drop in
  `UploadNotice` — a toast a refusal, in the app's one stack (#208) — off the `dag:upload-problem` document event, which a board write the server never
  received raises as well (`useBoard`, *Editing*). The event carries a string, or an `UploadProblem` (`src/files/problem.ts`):
  a sentence with its next step — *Try again*, *Keep mine*, *Copy my text* — which is a toast that stays until it is answered (#846).
- **A reference is an id**, as to anything: a rename or a move changes no file that names it, and one
  stored file serves every note and board that does. `attachmentOf` in `src/render/assets.ts` is how
  an image fence's `src` becomes `/__board/file?id=`; `ownAssets` is the one place a page decides
  where a picture is.
- **Deleting one moves it to the trash**. `anydag file rm` and `file_delete` still read
  the references index and name the documents that use it; the embeds in them draw as missing until
  it is restored, under the same id, and then draw it again.
- **The zip is the page's and the CLI's one function**, `src/export/bundle.ts`, pure and DOM-free:
  every `dag:` naming an attachment rewritten to its path in the zip (a board or a note stays a
  `dag:`), the files beside the Markdown, a pasted picture at the path its text already gives it. A
  document that names nothing still exports as the `.md` it was.

**An attachment is a file of a type this server knows** (the vault's `types`: `DEFAULT_TYPES` and
whatever `ANYDAG_UPLOAD_TYPES` adds), so a page or a script somebody
left in a folder is not listed or served. Both file routes answer a
`Range` with a 206 (`byteRange` in `server/uploads.ts`): a `<video>` will not seek without one, and
Safari will not play one at all. **A read is a file stream** (`fileStream`), and a range reads only its
range — a PDF viewer asks for one per page, and a 1 KB range of a 500 MB file answers in 5 ms rather
than the 180 it took to read the whole file each time. The watcher's sha1 of an attachment changed on
disk is read as a stream too, once per burst of events rather than once per event, and said on the
feed when it is done. The size limit is `ANYDAG_UPLOAD_MAX_MB`, 512 by default.

**The PDF viewer is a chunk of its own**, with pdf.js behind it, imported the first time a PDF is
drawn (`preloadPdfViewer` in `src/files/Preview.tsx`) and kept once it has come — **not
`React.lazy`**, whose first render suspends even for a loaded module and is then held back by
React's 300 ms reveal throttle. That throttle was most of the first PDF of a session taking 430 ms
to draw in the packaged desktop app, with the page up in 10 (#129; the same as a note's editor in
#120). Measured there now, on a one-page PDF: the chunk is in about 30 ms after the click, pdf.js
opens the document in about 85 more — a worker started for each document, the file fetched and
parsed — and draws the page in about 16; 160 ms in all, and 335 at a quarter of the CPU.

The change feed says `dag:file` for an attachment, carrying its title, so a row is redrawn in place;
`useFiles` keeps the page's list of them, and the file's page draws nothing until that list says the
file exists — an `<img>` pointed at a missing file is a 404 on the console, which fails the suite.

Names claimed, grepped first: `dag-file*`, `dag-pdf*`, `dag-embed--file`, `dag-embed--picture`,
`dag-embed__filerow`, `dag-embed__preview`, `dag-embed__title`, `dag-embed__chev--open`,
`dag-blocks-drop`, `dag-sidebar-files`, `data-dag-file*`, `data-dag-pdf*`,
`data-dag-embed-download`, `data-dag-embed-kind`, `data-dag-embed-picture`, `data-dag-embed-preview`,
`data-dag-embed-previewing`, `data-dag-note-drop`, `data-dag-note-upload-problem`,
`data-dag-sidebar-upload*`, `data-dag-sidebar-uploading`, `data-dag-unlink*`,
`data-dag-upload-problem`, `data-dag-ref-kind`, `data-dag-setting-upload-max`,
`data-dag-setting-upload-types`, the events `dag:file` and `dag:upload-problem` (in
`test/prefs.test.ts`'s list), and the query key `file`.

**Out, and why:** text search inside a PDF, annotation, OCR, link previews;
importing an exported zip back; a new version of a file under its old id (an upload is a new file,
and replacing one is a decision about what every reference then means); and a thumbnail of a PDF's first page on its card, which would load
pdf.js on every page that shows one, for a picture of a page the preview is one click from.
