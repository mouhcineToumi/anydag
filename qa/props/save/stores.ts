/**
 * The three editors SM-SAVE drives (#834), each behind the same small face, so one model run can
 * hold all three to the same properties.
 *
 * - **Quiz and table** are `DocFileController` (`src/ui/docFile.ts`), the controller both pages share,
 *   run as it is. Only the hook around it needs React; the controller is plain TypeScript, so it is
 *   the seam. What differs is the form in front of it, and that is what each adapter adds: the quiz
 *   editor builds every edit from the `text` the hook hands it (`src/ui/quiz/Editor.tsx`,
 *   `onChange(setDescription(text, md))`); the table page builds it from `latest`, a ref that runs
 *   ahead of `file.text` between a write and the render it causes, and is reset whenever `file.text`
 *   moves (`src/ui/table/TablePage.tsx`, `write`).
 * - **The note** has no such seam: its save loop lives in `NoteView` itself, in refs and callbacks
 *   around a BlockNote editor, and cannot run without a DOM. That is a finding of its own, F-17
 *   (#889). What runs here is `NoteLoop`, the loop transcribed line for line from
 *   `src/ui/NoteView.tsx` — `fetchNote`, `putNote`, `flush`, `adopt`, the `onNote` listener,
 *   `keepMine` and `takeTheirs` — with the editor as the text it holds. `plan()` turns the editor's
 *   document into the body it is handed, whatever the person had typed into it, so after `adopt` the
 *   editor holds exactly that text; that is what `adopt` does here. The test pins every line copied
 *   (`PINS` in the test file): a change to the loop in `NoteView.tsx` fails the pin until this is
 *   brought back in step.
 */
import type { Made } from "../../../src/board/useBoard";
import { type TypedEvent, typedEvent } from "../../../src/calendar/typed";
import { merge3 } from "../../../src/note/merge";
import { DocFileController, type DocFileKind, type DocFileState } from "../../../src/ui/docFile";

/** How a page stands, for the properties: the one word each state reduces to. */
export type Stand =
  /** Opening: nothing drawn yet. */
  | "loading"
  /** The file holds what is on screen, and the page says nothing. */
  | "saved"
  /** The page says a save is on its way. */
  | "saving"
  /** On screen and not in the file, and the page does not say so. */
  | "unsaid"
  /** One of the forms: a failed save said, a conflict asked, a file not there, a note deleted. */
  | "failed"
  | "conflict"
  | "problem"
  | "deleted";

export const FORMS: readonly Stand[] = ["failed", "conflict", "problem", "deleted"];

export interface Store {
  readonly kind: "quiz" | "table" | "note";
  /** The first read. */
  open(): void;
  /** Whether the form takes typing now. */
  canType(): boolean;
  /** A person's edit, built the way this kind's form builds one: `edit` from the text it starts from. */
  type(edit: (text: string) => string): void;
  /** The text on screen, or `null` when no text is drawn (loading, a problem card). */
  shown(): string | null;
  /** The conflict the page is asking about: the person's text and the other writer's. */
  asking(): { mine: string; theirs: string } | null;
  keepMine(): void;
  useTheirs(): void;
  /** *Try again* on the card of a file that could not be read. */
  retry(): void;
  /** The change feed's listener. */
  feed(sha1: string | null): void;
  stand(): Stand;
  /** The page's state, for a failure message. */
  describe(): string;
}

/* ------------------------------------------------------------------------------------------------ */
/* Quiz and table: the shared controller, run as it is                                               */

class DocFileStore implements Store {
  private state: DocFileState = { status: "loading" };
  private readonly c: DocFileController;
  /** The table page's `latest` and `seen` refs. */
  private latest = "";
  private seen = "";

  constructor(readonly kind: DocFileKind) {
    this.c = new DocFileController(kind, `QA/${kind}`, (s) => {
      this.state = s;
    });
  }

  open(): void {
    /* `load(false)`, the change feed's read: `load(true)` goes through the prefetch, which subscribes
       to the browser's event stream. The two differ only in where the `Response` comes from. */
    void this.c.load(false);
  }

  /** The hook's `text`: `state.text` while ready or in conflict, else `""` (`useDocFile`). */
  private text(): string {
    return this.state.status === "ready" || this.state.status === "conflict" ? this.state.text : "";
  }

  canType(): boolean {
    /* Both pages draw their form while ready and while the conflict bar is up (QuizPage, TablePage's `ready`). */
    return this.state.status === "ready" || this.state.status === "conflict";
  }

  type(edit: (text: string) => string): void {
    if (this.kind === "quiz") {
      this.c.change(edit(this.text()));
      return;
    }
    /* TablePage: a render since the last write resets `latest` to what the hook now hands it. */
    if (this.seen !== this.text()) this.seen = this.latest = this.text();
    const next = edit(this.latest);
    if (next === this.latest) return;
    this.latest = next;
    this.c.change(next);
  }

  shown(): string | null {
    return this.canType() ? this.text() : null;
  }

  asking() {
    return this.state.status === "conflict" ? { mine: this.state.text, theirs: this.state.theirs } : null;
  }

  keepMine(): void {
    this.c.keepMine();
  }

  useTheirs(): void {
    this.c.useTheirs();
  }

  retry(): void {
    this.c.retry();
  }

  feed(sha1: string | null): void {
    this.c.outside(sha1);
  }

  stand(): Stand {
    const s = this.state;
    switch (s.status) {
      case "loading":
        return "loading";
      case "problem":
        return "problem";
      case "conflict":
        return "conflict";
      case "ready":
        return s.failed ? "failed" : s.saving ? "saving" : "saved";
    }
  }

  describe(): string {
    const s = this.state;
    return s.status === "ready"
      ? `ready${s.saving ? " saving" : ""}${s.failed ? " failed" : ""}`
      : s.status === "problem"
        ? `problem ${s.problem.reason}`
        : s.status;
  }
}

/* ------------------------------------------------------------------------------------------------ */
/* The note: `NoteView`'s loop, transcribed                                                          */

/** `NoteView`'s `Status`, the kinds the save loop sets. */
type NoteStatus =
  | { kind: "loading" }
  | { kind: "problem"; reason: string }
  | { kind: "ready" }
  | { kind: "deleted" }
  | { kind: "failed"; retrying: boolean }
  | { kind: "conflict"; theirs: { text: string; base: string }; mine: string };

type NoteRead = { ok: true; text: string; base: string } | { ok: false; reason: string };
type Put = { ok: true; base: string } | { ok: false; conflict?: { text: string; base: string }; retry?: boolean };

const WRITE_AFTER_MS = 250;
const RETRY_FIRST_MS = 1_000;
const RETRY_LAST_MS = 15_000;

const q = (name: string) => `name=${encodeURIComponent(name)}&kind=note`;

/** `fetchNote`, not opening: no `try`, so a `fetch` that rejects rejects this. */
async function fetchNote(name: string): Promise<NoteRead> {
  const r = await fetch(`/__board/get?${q(name)}`);
  if (r.status === 404) return { ok: false, reason: "missing" };
  if (!r.ok) return { ok: false, reason: "unreadable" };
  const got = (await r.json()) as { text: string; base: string };
  return { ok: true, text: got.text, base: got.base };
}

/**
 * `putNote`: the same answers, read the same way — a 409 is a conflict with the text that won, any
 * other refusal retries only on a 5xx, and a `fetch` that rejects is retried. (Without `keepalive`:
 * the model never leaves the page.)
 */
async function putNote(name: string, text: string, base: string): Promise<Put> {
  const body = JSON.stringify({ text, base });
  const sent = fetch(`/__board/put?${q(name)}`, { method: "POST", headers: { "content-type": "application/json" }, body });
  const r = await sent.catch(() => null);
  if (r === null) return { ok: false, retry: true };
  if (r.status === 409) return { ok: false, conflict: (await r.json()) as { text: string; base: string } };
  return r.ok ? { ok: true, base: ((await r.json()) as { base: string }).base } : { ok: false, retry: r.status >= 500 };
}

/**
 * `NoteView`'s refs and the callbacks over them. A note with no frontmatter and no log, so `heldOf`'s
 * `text` and `body` are one string and `textOf(h, body)` is `body`; the editor is that string.
 */
class NoteLoop implements Store {
  readonly kind = "note" as const;
  private readonly name = "QA/note";
  status: NoteStatus = { kind: "loading" };
  /** `held.current`: the text and sha1 the page last knew the file by. */
  private held: { text: string; base: string } | null = null;
  /** The editor's document, as the body `saved()` would write; `null` before it opened. */
  private editor: string | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private writing: Promise<void> | null = null;
  private backoff = RETRY_FIRST_MS;
  private applying = false;

  open(): void {
    /* `read`, the opening fetch, answered: `openText`, then `ready`. */
    void fetchNote(this.name).then(
      (got) => {
        if (!got.ok) return void (this.status = { kind: "problem", reason: got.reason });
        this.openText(got.text, got.base);
        this.status = { kind: "ready" };
      },
      (e: Error) => void (this.status = { kind: "problem", reason: `unreachable ${e.message}` }),
    );
  }

  /** `openText`: the editor opened on a text — a first open, *Keep mine*, or *Use theirs*. */
  private openText(text: string, base: string): void {
    this.held = { text, base };
    this.editor = text;
  }

  /** `adopt`: the other writer's text put into the editor, block by block — `plan()` makes the editor hold exactly it. */
  private adopt(text: string, base: string): void {
    if (this.editor === null) return;
    this.held = { text, base };
    this.applying = true;
    try {
      this.editor = text;
    } finally {
      this.applying = false;
    }
  }

  /** `serial`. */
  private serial(run: () => Promise<void>): Promise<void> {
    const next = (this.writing ?? Promise.resolve()).then(run);
    const tracked: Promise<void> = next.finally(() => {
      if (this.writing === tracked) this.writing = null;
    });
    this.writing = tracked;
    return next;
  }

  /** `flush`. */
  flush(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    const run = async () => {
      const h = this.held;
      const text = this.editor;
      if (text === null || !h) return;
      if (text === h.text) return;
      const failed = (p: Put) => {
        const retry = !p.ok && p.retry === true;
        this.status = { kind: "failed", retrying: retry };
        if (!retry || this.timer) return;
        const wait = this.backoff;
        this.backoff = Math.min(wait * 2, RETRY_LAST_MS);
        this.timer = setTimeout(() => void this.flush(), wait);
      };
      const put = await putNote(this.name, text, h.base);
      if (put.ok) {
        this.backoff = RETRY_FIRST_MS;
        this.held = { text, base: put.base };
        if (this.status.kind === "failed") this.status = { kind: "ready" };
        return;
      }
      if (!put.conflict) return failed(put);
      const theirs = put.conflict;
      const merged = merge3(h.text, text, theirs.text);
      if (merged === null) {
        this.status = { kind: "conflict", theirs, mine: text };
        return;
      }
      const second = await putNote(this.name, merged, theirs.base);
      if (!second.ok) return failed(second);
      this.backoff = RETRY_FIRST_MS;
      this.adopt(merged, second.base);
    };
    return this.serial(run);
  }

  /** `onChange`, the editor's: a save a quarter of a second after the last change. */
  private onChange(): void {
    if (this.applying) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), WRITE_AFTER_MS);
  }

  canType(): boolean {
    /* The editor is drawn once opened, and `editable` while not in conflict and not deleted. */
    return (
      this.editor !== null &&
      this.status.kind !== "loading" &&
      this.status.kind !== "problem" &&
      this.status.kind !== "conflict" &&
      this.status.kind !== "deleted"
    );
  }

  type(edit: (text: string) => string): void {
    if (this.editor === null) return;
    const next = edit(this.editor);
    if (next === this.editor) return;
    this.editor = next;
    this.onChange();
  }

  shown(): string | null {
    return this.status.kind === "loading" || this.status.kind === "problem" ? null : this.editor;
  }

  asking() {
    return this.status.kind === "conflict" ? { mine: this.status.mine, theirs: this.status.theirs.text } : null;
  }

  /** `keepMine`. */
  keepMine(): void {
    const status = this.status;
    if (status.kind !== "conflict") return;
    void putNote(this.name, status.mine, status.theirs.base).then((put) => {
      if (!put.ok) return void (this.status = { kind: "failed", retrying: false });
      this.openText(status.mine, put.base);
      this.status = { kind: "ready" };
    });
  }

  /** `takeTheirs`. */
  useTheirs(): void {
    const status = this.status;
    if (status.kind !== "conflict") return;
    this.openText(status.theirs.text, status.theirs.base);
    this.status = { kind: "ready" };
  }

  /** *Try again*: `setAttempt`, which runs the opening read again. */
  retry(): void {
    if (this.status.kind === "problem") this.open();
  }

  /** The `onNote` listener. */
  feed(sha1: string | null): void {
    if (sha1 === null) return void (this.status = { kind: "deleted" });
    if (sha1 === this.held?.base) return;
    if (this.timer || this.writing) return;
    void fetchNote(this.name)
      .then((got) => {
        if (!got.ok || got.base === this.held?.base) return;
        if (this.timer || this.writing) return;
        this.adopt(got.text, got.base);
      })
      .catch(() => undefined);
  }

  stand(): Stand {
    switch (this.status.kind) {
      case "loading":
        return "loading";
      case "problem":
        return "problem";
      case "deleted":
        return "deleted";
      case "conflict":
        return "conflict";
      case "failed":
        return "failed";
      case "ready":
        /* The note page has no "saving" line: a change not yet in the file is said by nothing. */
        return this.editor === this.held?.text ? "saved" : this.timer || this.writing ? "saving" : "unsaid";
    }
  }

  describe(): string {
    return `${this.status.kind}${this.status.kind === "failed" ? (this.status.retrying ? " retrying" : " not retrying") : ""}${this.timer ? " +timer" : ""}${this.writing ? " +writing" : ""}`;
  }
}

export function storeOf(kind: "quiz" | "table" | "note"): Store {
  return kind === "note" ? new NoteLoop() : new DocFileStore(kind);
}

/* ------------------------------------------------------------------------------------------------ */
/* The event row: what replaced the New event card (#809)                                            */

/** `EventRow.tsx`'s `Row`, the fields its `make` reads and writes. */
interface Row {
  seq: number;
  day: string;
  last: string;
  words: string;
  busy: boolean;
  problem: string | null;
}

/**
 * The Calendar's event row (`src/ui/EventRow.tsx`, `useRow`), transcribed: `type`, `make` and
 * `cancel`, over `makeEvent` (`src/ui/eventMake.ts`), which runs as it is. `useRow` is a hook over
 * React state with no seam of its own, so, like the note, what runs here is a copy the test pins. A
 * row that made its event closes once the listing has it (`setComing`); here it closes when the
 * create lands.
 */
export class EventRowLoop {
  row: Row | null = { seq: 1, day: "2031-03-12", last: "2031-03-12", words: "", busy: false, problem: null };
  /** The name of the event the row made, once it has. */
  made: string | null = null;

  constructor(private readonly makeEvent: (event: TypedEvent) => Promise<Made>) {}

  /** The field is `readOnly` while the create is out. */
  canType(): boolean {
    return this.row !== null && !this.row.busy;
  }

  type(words: string): void {
    this.row = this.row && { ...this.row, words, problem: null };
  }

  /** `make`. */
  async make(): Promise<void> {
    const was = this.row;
    if (!was || was.busy) return;
    const event = typedEvent(was.words, was.day, was.last);
    if (!event) return;
    this.row = { ...was, busy: true, problem: null };
    const made = await this.makeEvent(event);
    if ("error" in made) {
      const r = this.row;
      this.row = r?.seq === was.seq ? { ...r, busy: false, problem: made.error } : r;
    } else {
      this.made = made.name;
      this.row = null;
    }
  }

  stand(): Stand {
    if (!this.row) return "saved";
    if (this.row.busy) return "saving";
    return this.row.problem ? "failed" : "saved";
  }

  describe(): string {
    return this.row
      ? `row "${this.row.words}"${this.row.busy ? " busy" : ""}${this.row.problem ? ` problem: ${this.row.problem}` : ""}`
      : `closed, made ${this.made}`;
  }
}
