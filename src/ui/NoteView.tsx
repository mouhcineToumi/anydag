import { AlertCircle, GitMerge, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from "react";

import { useBlockEditor, type NoteEditor } from "@/blocks";
import { concerns, onNote } from "@/board/events";
import { openDoc } from "@/board/prefetch";
import { logTask, mintTaskNumber, retitleFile, type LoadProblem } from "@/board/useBoard";
import { joinNote, pageTitle, splitNote } from "@/note/format";
import { blockAt, load, plan, saved, settle, type Loaded, type NoteBlock } from "@/note/markdown";
import { anchorsOf } from "@/note/anchors";
import { eventOf, withEvent, type EventChange, type NoteEvent } from "@/note/event";
import { clearTarget, useTarget } from "@/refs/target";
import { useTabActive } from "@/ui/tabs/keep";
import { merge3 } from "@/note/merge";
import {
  joinOf,
  joinProblem,
  memberOf,
  projectNames,
  projectOf,
  withJoin,
  withProject,
  type Joined,
  type Project,
  type ProjectChange,
} from "@/note/project";
import { taskChangeFor, taskOf, withTask, type Task, type TaskChange, type TaskFacts } from "@/note/task";
import { placeOf, projectLogWords, taskLogWords } from "@/note/tasklog";
import { tagsOf, withTags, type TagChange } from "@/note/tags";
import type { Hue } from "@/dsl/ir";
import { NoteMarkdown, resolverFor } from "@/view/NoteRead";
import { refComponents } from "@/refs/Ref";
import { useIndex } from "@/refs/useIndex";
import { BacklinksLine } from "@/refs/Backlinks";
import { drawnSettled } from "@/render/settled";
import { Said } from "@/files/Said";
import { uploadFiles } from "@/files/upload";
import { refuseLocked } from "@/settings/lock";
import { typing } from "@/edit/useEditor";
import { Button } from "@/ui/controls";

import { EventDetails, EventLine, EventWords } from "./EventBar";
import { FileLine } from "./FileLine";
import { PageLoading } from "./StateForm";
import { FileProblem } from "./FileProblem";
import { NoteTitle, NoteTitleRead, takeNaming } from "./NoteTitle";
import { registerPendingWrites } from "./pendingWrites";
import { ProjectDetails, ProjectLine, ProjectWords, type ProjectMembers } from "./ProjectBar";
import { DetailsColumn, PropLine, PropSection } from "./PropLine";
import { StatusButton, TaskLine } from "./TaskGlyph";
import type { ProjectChoice } from "./taskMenus";
import { DetailsSlot } from "./details";
import { TaskPanel, TaskWords, type ParentLine, type TaskProps } from "./TaskPanel";
import { Toast } from "./Toast";
import { TagLine } from "./tags/TagChip";
import { TagEditor } from "./tags/TagEditor";
import { TagWords } from "./tags/TagWords";
import { colorTag } from "./tags/tagStore";

/**
 * Whether a block editor has come up on this page before. The first one BlockNote builds in a page's
 * life costs several times what any later one does — measured in the packaged desktop app, about
 * 45 ms against under 10, and 165 ms at a quarter of the CPU — so the first note opened paints its
 * text read-only before the editor is mounted at all, rather than in the same commit (#120).
 */
let editorMountedBefore = false;

/** A quarter of a second after the last change, as the panel and the prompt card write theirs. */
const WRITE_AFTER_MS = 250;

/** What the server holds, as far as this page knows: the whole text, its sha1, and its frontmatter. */
interface Held {
  text: string;
  base: string;
  front: string;
}

interface Opened {
  blocks: NoteBlock[];
  loaded: Loaded;
  /** Bumped by every open, so "take theirs" remounts the editor rather than patching it. */
  seq: number;
}

type Status =
  | { kind: "loading" }
  /** The read that opens the note got no answer, or an answer that was not a note. The page draws
      `FileProblem`; a 5xx goes again on its own, and *Try again* asks at once. */
  | { kind: "problem"; problem: LoadProblem }
  | { kind: "ready" }
  | { kind: "deleted" }
  /** `retrying`: a timer is set and the same text will go again without anybody typing. `title`:
      what failed was naming the note, not a save of its text. */
  | { kind: "failed"; retrying: boolean; title?: boolean }
  /** Both writers changed the same lines. What the other one wrote, kept until the person decides. */
  | { kind: "conflict"; theirs: Held; mine: string };

/* What the note's toasts say: one line each, the whole of it in the title when the toast is narrow. */
const DELETED = "This note was deleted. What is on screen is not saved anywhere.";
const CONFLICT = "This note was changed somewhere else, where you were writing.";
function failedLine(status: Extract<Status, { kind: "failed" }>): string {
  if (status.title) return "The title could not be saved. The note keeps the name it had.";
  return status.retrying
    ? "Not saved yet: the server did not answer. Trying again in a moment."
    : "Your last change could not be saved. It is tried again with the next one.";
}

const q = (name: string) => `name=${encodeURIComponent(name)}&kind=note`;

/**
 * `opening` is the read that opens the note, which a prefetch may answer; every other is asked now.
 * A 404 is the server saying there is no such note. **A 5xx is not that answer**, and neither is a
 * `fetch` that rejected: taking either for "missing" is how a note page sat blank for good (#123).
 * `again` is whether the same read could succeed later without anybody doing anything.
 */
type NoteRead = { ok: true; text: string; base: string } | { ok: false; problem: LoadProblem; again: boolean };

async function fetchNote(name: string, opening = false): Promise<NoteRead> {
  const r = await (opening ? openDoc("note", name) : fetch(`/__board/get?${q(name)}`));
  if (r.status === 404) return { ok: false, problem: { reason: "missing" }, again: false };
  if (!r.ok) {
    let message = `the server answered ${r.status}`;
    try {
      const body = (await r.json()) as { error?: string };
      if (typeof body.error === "string" && body.error) message = body.error;
    } catch {
      /* A non-JSON refusal is still an answer; the status is the fact that was learned. */
    }
    return { ok: false, problem: { reason: "unreadable", message }, again: r.status >= 500 };
  }
  try {
    const got = (await r.json()) as { text: string; base: string };
    return { ok: true, text: got.text, base: got.base };
  } catch (e) {
    return {
      ok: false,
      problem: { reason: "unreadable", message: e instanceof Error ? e.message : String(e) },
      again: true,
    };
  }
}

/**
 * `retry` is whether the same request could succeed later without anybody doing anything: the
 * network, or a 5xx — which is what the dev proxy answers while the api restarts. A 4xx other than
 * a 409 is an answer about the request, and sending it again gets the same one.
 */
type Put = { ok: true; base: string } | { ok: false; conflict?: { text: string; base: string }; retry?: boolean };

/**
 * How long a save that failed waits before it goes again, doubling from the first to the last. The
 * first version waited for the next keystroke, so a save lost to an api restart stayed lost for as
 * long as the person had stopped typing — which, at the end of a note, is for good.
 */
const RETRY_FIRST_MS = 1_000;
const RETRY_LAST_MS = 15_000;

/**
 * The most a `keepalive` request may carry. Chromium refuses a larger one outright — the `fetch`
 * rejects before anything is sent — so a keepalive save of a big note is not a slower save, it is
 * no save at all. The first version sent every save that way, and every note over this size
 * silently stopped saving: the notice said so, above the fold of a page scrolled to where the
 * person was typing.
 */
const KEEPALIVE_MAX = 60_000;

async function putNote(name: string, text: string, base: string, leaving = false): Promise<Put> {
  try {
    const body = JSON.stringify({ text, base });
    const r = await fetch(`/__board/put?${q(name)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      /* A save fired as the page goes away has to outlive it, which is what `keepalive` is for —
         and only then, and only while it fits (see `KEEPALIVE_MAX`). A bigger one is sent as an
         ordinary request and may not arrive; the quarter-second debounce is what keeps that
         window small. */
      keepalive: leaving && new Blob([body]).size < KEEPALIVE_MAX,
    });
    if (r.status === 409) return { ok: false, conflict: (await r.json()) as { text: string; base: string } };
    if (!r.ok) return { ok: false, retry: r.status >= 500 };
    return { ok: true, base: ((await r.json()) as { base: string }).base };
  } catch {
    return { ok: false, retry: true };
  }
}

/** What the page around a note may ask of it — the Export menu, which saves the note. */
/**
 * How wide the page and the side panel together must be for a task's properties to sit beside its
 * text, in the side panel, rather than above it. Measured on the row the two share, never on the page
 * alone: the page narrows when the panel opens, and a page that measured itself would fold the panel
 * it had just made room for.
 */
const PANEL_ROOM = 900;

export interface NoteHandle {
  /**
   * The note's whole text, frontmatter and all, as it is on screen: anything waiting to be saved is
   * sent first, so the file and the export agree whenever the save can land, and the editor's blocks
   * are what is read, so a save that could not land still exports what the person was looking at.
   * `null` before the note has loaded.
   */
  text(): Promise<string | null>;
  /**
   * Make this note a task, change its state, priority or dates, or make it a note again — the
   * frontmatter's task lines, written through the note's own save rather than the route, so the page
   * is never an outside writer to itself. A task with no number is given one first.
   */
  task(change: TaskChange): void;
  /** The same for a project's two lines, `project:` and `hue:`. */
  project(change: ProjectChange): void;
  /** And for an event's, `start:` and `end:`. */
  event(change: EventChange): void;
}

/**
 * A note, full-window, in the block editor.
 *
 * **The file is the document, and there is exactly one way a byte of it changes here**: the editor's
 * blocks go through `save()` — which writes back the loaded bytes of every block nobody touched —
 * and the result is `put` against the sha1 this page last saw. Opening, reading, scrolling and
 * selecting write nothing, because a save that produces the text already held is not sent.
 *
 * Two writers, as on a board, and no lock:
 *
 * - **An outside write while nothing is pending** is adopted block by block (`plan()`): the blocks
 *   whose bytes did not change keep their identity, so the caret stays where it was while an agent
 *   rewrites some other paragraph. It goes in outside the undo history, so ctrl+Z never takes back
 *   what the other writer wrote.
 * - **A save that meets a text which has moved** is merged line by line against the text both
 *   started from (`merge3`), written, and adopted. Only when both changed the same lines does the
 *   page ask, and until it is answered it keeps the person's text on screen.
 *
 * Under `?snapshot=1` there is no editor at all: the note is drawn read-only through
 * `react-markdown`, the renderer every board's text already uses, so a picture of a note is a fact
 * about the file. The same drawing stands in for the editor on an ordinary open until the editor is
 * ready, so the text is on screen the moment the file has come back rather than once BlockNote has.
 */
export function NoteView({
  name,
  scheme,
  snapshot,
  locked = false,
  onTitle,
  onTask,
  onProject,
  onEvent,
  members,
  onRenamed,
  onProblem,
  onSearch,
  onTrash,
  onHome,
  handle,
  panel = "open",
  onPanelRoom,
  projects = [],
  facts,
  parent,
  noteId,
}: {
  name: string;
  scheme: "light" | "dark";
  snapshot: boolean;
  /**
   * The app is locked: the note is drawn in its editor, read-only — the same page, so the
   * place somebody was reading stays put when they lock or unlock — and every change refuses.
   */
  locked?: boolean;
  onTitle(title: string | undefined): void;
  /**
   * The title this page wrote moved the file: it is `to` now. The page holding it keeps
   * the editor it has — the text did not change but for one line — so whoever renders this must
   * not remount it on the new name. See `NoteApp`.
   */
  onRenamed?(from: string, to: string): void;
  /** Whether the note is a task, and what its status and due date are, whenever that changes. */
  onTask?(task: Task | undefined): void;
  /** Whether the note is a project, and its status and colour, whenever that changes. */
  onProject?(project: Project | undefined): void;
  /** Whether the note is an event, and when, whenever that changes. */
  onEvent?(event: NoteEvent | undefined): void;
  /** What the project holds, when the note is one — read off the listing by the page around it. */
  members?: ProjectMembers;
  /** Why the note has no text, so the page's toolbar can stop naming a file that is not open. */
  onProblem?(problem: LoadProblem | null): void;
  /** The ways forward the missing-note card offers. */
  onSearch?(): void;
  onTrash?(): void;
  onHome?(): void;
  handle?: MutableRefObject<NoteHandle | null>;
  /** A task's properties: beside the text, or folded into a line above it (the top bar's button). */
  panel?: "open" | "folded";
  /** Whether the window has room for the panel beside the text, whenever that changes. */
  onPanelRoom?(room: boolean): void;
  /** The projects a task can be moved into, from the listing. */
  projects?: readonly ProjectChoice[];
  /** What the listing knows of this task beside its frontmatter. */
  facts?: TaskFacts;
  /** The task this one is a sub-task of, as the listing resolves its `parent:` (#718). */
  parent?: ParentLine;
  noteId?: string | null;
}) {
  const [status, setStatus] = useState<Status>({ kind: "loading" });
  /* Bumped by *Try again*, so the read that opens the note can be asked for again at once. */
  const [attempt, setAttempt] = useState(0);
  /* Asked for as the page mounts, beside the note's own fetch — and never for a snapshot. */
  const BlockEditor = useBlockEditor(!snapshot);
  /* Whether the editor may mount yet: at once once one has come up on this page, and otherwise
     only after the note's text has been painted without it (`editorMountedBefore`). */
  const [mountEditor, setMountEditor] = useState(editorMountedBefore);
  /* Read by the writers below at the moment they would write: the bars are disabled while locked,
     and this is the floor under them — the top bar's `⋯` reaches the same writers. */
  const lockedRef = useRef(locked);
  lockedRef.current = locked;
  const [opened, setOpened] = useState<Opened | null>(null);
  const [body, setBody] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  /* What makes this note a task, read off the frontmatter the page holds — so it is what the file
     says, and it moves the moment the bar is pressed rather than a round trip later. */
  const [task, setTaskState] = useState<Task | undefined>(undefined);
  const onTaskRef = useRef(onTask);
  onTaskRef.current = onTask;
  const tell = useCallback((next: Task | undefined) => {
    setTaskState(next);
    onTaskRef.current?.(next);
  }, []);
  /* And what makes it a project, off the same frontmatter for the same reason. */
  const [project, setProjectState] = useState<Project | undefined>(undefined);
  const onProjectRef = useRef(onProject);
  onProjectRef.current = onProject;
  const tellProject = useCallback((next: Project | undefined) => {
    setProjectState(next);
    onProjectRef.current?.(next);
  }, []);
  /* And what makes it an event, off the same frontmatter for the same reason. */
  const [event, setEventState] = useState<NoteEvent | undefined>(undefined);
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;
  const tellEvent = useCallback((next: NoteEvent | undefined) => {
    setEventState(next);
    onEventRef.current?.(next);
  }, []);
  /* And its tags, off the same frontmatter for the same reason — the same list kept while they do not
     change, so the row is not drawn again for every keystroke's save. */
  const [tags, setTags] = useState<string[]>(NO_TAGS);
  /* And the project it says it is in (#719), read with the tags off every frontmatter the page holds. */
  const [join, setJoin] = useState<Joined | undefined>(undefined);
  const tellTags = useCallback((front: string) => {
    const next = tagsOf(front);
    setTags((was) => (was.length === next.length && was.every((t, i) => t === next[i]) ? was : next));
    const joined = joinOf(front);
    setJoin((was) => (was?.project === joined?.project && was?.milestone === joined?.milestone ? was : joined));
  }, []);
  /* The title the file has, for the field at the top of the page and for the toolbar. */
  const [title, setTitleState] = useState<string | undefined>(undefined);
  const onTitleRef = useRef(onTitle);
  onTitleRef.current = onTitle;
  const named = useCallback((next: string | undefined) => {
    setTitleState(next);
    onTitleRef.current(next);
  }, []);
  const onRenamedRef = useRef(onRenamed);
  onRenamedRef.current = onRenamed;

  /*
   * **The name the file has now**, which is the prop until this page renames it. Every
   * request reads this rather than the prop, because a title written here moves the file under an
   * editor that stays mounted: a save queued behind the rename, an image uploaded after it, and the
   * editor's own image resolver — handed to BlockNote once, when it was made — all have to reach
   * the file where it is, not where it was when the closure was made.
   */
  const nameRef = useRef(name);
  /* The name this page is moving the file away from, while it does: what the change feed says about
     that name is this page's own doing, and the file going from it is not the note being deleted. */
  const movingFrom = useRef<string | null>(null);
  const titleField = useRef<HTMLTextAreaElement | null>(null);

  const editor = useRef<NoteEditor | null>(null);
  const loaded = useRef<Loaded | null>(null);
  const held = useRef<Held | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const writing = useRef<Promise<void> | null>(null);
  /** The wait before the next retry of a failed save; back to the first on any save that lands. */
  const backoff = useRef(RETRY_FIRST_MS);
  /* Whether the last save that had something to write landed: a task's log line follows only a
     change the file took (#717). */
  const saveLanded = useRef(true);
  /** `flush` as of the last render, for the retry timer — a callback cannot name itself. */
  const again = useRef<(leaving?: boolean) => Promise<void>>(async () => {});
  const applying = useRef(false);
  const seq = useRef(0);

  const resolve = useCallback((src: string) => resolverFor(nameRef.current)(src), []);
  /* This note's permanent id, which the reference picker leaves out of its own list. */
  const self = useIndex().docs.find((d) => d.kind === "note" && d.name === name)?.id ?? null;

  /* Tell the page around the note when there is no note to name in the top bar. */
  const onProblemRef = useRef(onProblem);
  onProblemRef.current = onProblem;
  useEffect(() => {
    onProblemRef.current?.(status.kind === "problem" ? status.problem : null);
  }, [status]);

  /** Take a text as the one the editor opens with — a first open, or "take theirs". */
  const openText = useCallback(
    (text: string, base: string) => {
      const f = splitNote(text);
      const { blocks, loaded: l } = load(f.body);
      held.current = { text, base, front: f.front };
      loaded.current = l;
      editor.current = null;
      setReady(false);
      setBody(f.body);
      setOpened({ blocks, loaded: l, seq: ++seq.current });
      named(pageTitle(nameRef.current, f.title));
      tell(taskOf(f.front));
      tellProject(projectOf(f.front));
      tellEvent(eventOf(f.front));
      tellTags(f.front);
    },
    [named, tell, tellProject, tellEvent, tellTags],
  );

  useEffect(() => {
    /* This page renamed the file it holds, and already holds it under the new name: there is
       nothing to fetch, and opening it again would throw the editor — and the caret — away. */
    if (held.current && nameRef.current === name) return;
    nameRef.current = name;
    let live = true;
    let retry: ReturnType<typeof setTimeout> | null = null;
    setStatus({ kind: "loading" });
    setOpened(null);
    /* A read that got no answer goes again on its own, as a failed save does, and the page says so
       meanwhile rather than drawing nothing. */
    const read = (wait: number, opening: boolean) =>
      fetchNote(name, opening).then(
        (got) => {
          if (!live) return;
          if (!got.ok) {
            setStatus({ kind: "problem", problem: got.problem });
            /* A failure that could go away does, on the save's own backoff — the note page used to
               sit blank for ever when the api restarted under it (#123). */
            if (got.again && got.problem.reason !== "missing")
              retry = setTimeout(() => void read(Math.min(wait * 2, RETRY_LAST_MS), false), wait);
            return;
          }
          try {
            openText(got.text, got.base);
            setStatus({ kind: "ready" });
          } catch (e) {
            setStatus({
              kind: "problem",
              problem: {
                reason: "unreadable",
                message: e instanceof Error ? e.message : String(e),
                text: got.text,
              },
            });
          }
        },
        (e: Error) => {
          if (!live) return;
          setStatus({
            kind: "problem",
            problem: { reason: "unreachable", message: e.message },
          });
          retry = setTimeout(() => void read(Math.min(wait * 2, RETRY_LAST_MS), false), wait);
        },
      );
    void read(RETRY_FIRST_MS, true);
    return () => {
      live = false;
      if (retry) clearTimeout(retry);
    };
  }, [name, openText, attempt]);

  /** Put a text the other writer made into the open editor, block by block. */
  const adopt = useCallback(
    (text: string, base: string) => {
      const ed = editor.current;
      const l = loaded.current;
      if (!ed || !l) return;
      const f = splitNote(text);
      const next = plan(l, ed.document(), f.body);
      /* Held first, so a change event the edit itself raises finds nothing to save. */
      held.current = { text, base, front: f.front };
      applying.current = true;
      try {
        ed.apply(next.steps);
      } finally {
        applying.current = false;
      }
      loaded.current = settle(next.loaded, ed.document());
      setBody(f.body);
      named(pageTitle(nameRef.current, f.title));
      tell(taskOf(f.front));
      tellProject(projectOf(f.front));
      tellEvent(eventOf(f.front));
      tellTags(f.front);
    },
    [named, tell, tellProject, tellEvent, tellTags],
  );

  /* One write at a time: a second one against the base the first is about to move is a 409 by construction. */
  const serial = useCallback((run: () => Promise<void>): Promise<void> => {
    const next = (writing.current ?? Promise.resolve()).then(run);
    /* Cleared by the promise it was set to, or the outside-write listener would see a save in
       flight for ever and never adopt anything again. */
    const tracked: Promise<void> = next.finally(() => {
      if (writing.current === tracked) writing.current = null;
    });
    writing.current = tracked;
    return next;
  }, []);

  const flush = useCallback(
    (leaving = false): Promise<void> => {
      if (timer.current) {
        clearTimeout(timer.current);
        timer.current = null;
      }
      const run = async () => {
        const ed = editor.current;
        const l = loaded.current;
        const h = held.current;
        /* Read when the save runs, not when it was asked for: a title written in between moved the file. */
        const name = nameRef.current;
        if (!ed || !l || !h) return;
        const next = saved(l, ed.document());
        const text = joinNote(h.front, next.body);
        if (text === h.text) return;
        /* A save that failed with nothing wrong with it goes again on its own, on the same timer a
         keystroke sets — so typing in the meantime simply brings it forward, and the outside-write
         listener, which holds off while that timer is set, holds off for a retry too. Not while
         leaving: the page is gone, and whatever `keepalive` could carry has been sent. */
        const failed = (p: Put) => {
          const retry = !p.ok && p.retry === true && !leaving;
          setStatus({ kind: "failed", retrying: retry });
          if (!retry || timer.current) return;
          const wait = backoff.current;
          backoff.current = Math.min(wait * 2, RETRY_LAST_MS);
          timer.current = setTimeout(() => void again.current(false), wait);
        };
        const put = await putNote(name, text, h.base, leaving);
        saveLanded.current = put.ok;
        if (put.ok) {
          backoff.current = RETRY_FIRST_MS;
          /* The frontmatter the page holds *now*, not the one this save started from: a bar pressed
           while the save was out rewrote `held.front` and queued a save of its own, and putting the
           old front back here made that save find nothing to write — the second of two quick changes
           to an event's time was dropped, and so was a task's. */
          held.current = { ...h, text, base: put.base, front: held.current?.front ?? h.front };
          /* What was just written is the file now, so it is what the next save and the next outside
           write are measured against — unless the person has typed since, in which case the map
           of this save still describes the blocks that were saved and the next save rewrites the
           rest. */
          loaded.current = next.loaded;
          /* A save that lands takes back the notice an earlier failure left. */
          setStatus((st) => (st.kind === "failed" ? { kind: "ready" } : st));
          return;
        }
        if (!put.conflict) return failed(put);
        const theirs = put.conflict;
        /* The editor holds ours, and this map describes ours: measured against it, the blocks the
         person wrote are unchanged in the merge and keep their place, and the caret with them. */
        loaded.current = next.loaded;
        const merged = merge3(h.text, text, theirs.text);
        if (merged === null) {
          setStatus({ kind: "conflict", theirs: { ...theirs, front: splitNote(theirs.text).front }, mine: text });
          return;
        }
        const second = await putNote(name, merged, theirs.base);
        saveLanded.current = second.ok;
        /* Retried from the top: `held` still names the base before theirs, so the next attempt meets
         the same 409 and merges again, against whatever the file holds by then. */
        if (!second.ok) return failed(second);
        backoff.current = RETRY_FIRST_MS;
        adopt(merged, second.base);
      };
      return serial(run);
    },
    [serial, adopt],
  );
  again.current = flush;

  /**
   * Name the note: `/retitle` with `follow`, the sidebar's own call, so the `title:` line
   * is written and the file's name follows it in one store step. The page makes it rather than the
   * field calling the route, because the page holds the text the route rewrites — anything waiting
   * to be saved goes first, the rename waits its turn behind any save in flight, and what it wrote
   * is held here, so the next save is measured against it rather than meeting it as a 409.
   *
   * The editor stays up across it: the body is untouched and the caret with it. Something typed
   * while the call is out stays pending, and is saved into the renamed file once the rename has
   * landed. Only a body somebody *else* changed in the meantime goes the long way — adopted, or met
   * as a 409 and merged, like any other outside write.
   */
  const retitle = useCallback(
    async (next: string): Promise<boolean> => {
      if (lockedRef.current) return refuseLocked();
      await flush(false);
      let ok = false;
      await serial(async () => {
        const from = nameRef.current;
        if (!held.current) return;
        movingFrom.current = from;
        try {
          const to = await retitleFile(from, next, "note", true);
          if (!to) return;
          nameRef.current = to;
          const got = await fetchNote(to).catch(() => null);
          const h = held.current;
          const f = got?.ok ? splitNote(got.text) : null;
          if (got?.ok && f && h && f.body === h.text.slice(h.front.length)) {
            /* Only the frontmatter moved, which the editor never holds: the text is taken as it
               is, and the span map still describes the body, so a save pending from typing in the
               meantime is written against the renamed file rather than meeting it as a 409. That
               matters most on a note that had no frontmatter — the block the rename adds sits right
               against the first line, and a line merge cannot tell that from somebody typing there. */
            held.current = { text: got.text, base: got.base, front: f.front };
            named(pageTitle(nameRef.current, f.title));
            tell(taskOf(f.front));
            tellProject(projectOf(f.front));
            tellEvent(eventOf(f.front));
            tellTags(f.front);
          } else if (got?.ok && !timer.current && editor.current) adopt(got.text, got.base);
          else named(next);
          ok = true;
          if (to !== from) onRenamedRef.current?.(from, to);
        } finally {
          movingFrom.current = null;
        }
      });
      setStatus((st) =>
        ok ? (st.kind === "failed" && st.title ? { kind: "ready" } : st) : { kind: "failed", retrying: false, title: true },
      );
      return ok;
    },
    [flush, serial, adopt, named, tell, tellProject, tellEvent, tellTags],
  );

  /*
   * The task's project (#719): the project its `project:` line names, among those the listing has, and
   * what is wrong with that line, in words. Choosing another writes the line, through the note's own
   * save as every other property does — the file stays where it is.
   */
  const projectIndex = useMemo(() => {
    const kinds = Object.fromEntries(projects.map((p) => [p.name, p.project]));
    const titles = Object.fromEntries(projects.map((p) => [p.name, p.title]));
    return { kinds, titles, names: projectNames(kinds, titles) };
  }, [projects]);
  const current = task ? memberOf(join, projectIndex.names) : undefined;
  const projectProblem = task ? joinProblem(join, projectIndex.names, projectIndex.kinds) : undefined;
  const changeJoin = useCallback(
    (to: string | null) => {
      if (lockedRef.current) return void refuseLocked();
      const h = held.current;
      if (!h) return;
      const title = to ? projects.find((p) => p.name === to)?.title : undefined;
      if (to && !title) return;
      /* Another project's milestones are not this one's: a milestone goes with the project it was of. */
      const front = withJoin(h.front, title ? { project: title, milestone: null } : { project: null });
      if (front === h.front) return;
      /* The log's line for the move (#717), as `changeTask` adds its own once the change is in the file. */
      const { names, titles } = projectIndex;
      const words = taskOf(front)
        ? projectLogWords(placeOf(joinOf(h.front), names, titles), placeOf(joinOf(front), names, titles))
        : undefined;
      held.current = { ...h, front };
      tellTags(front);
      void flush(false).then(async () => {
        if (words && saveLanded.current) await logTask(nameRef.current, words);
      });
    },
    [flush, projects, projectIndex, tellTags],
  );

  /* Whether there is room for the panel beside the text: a narrow window folds it by itself. */
  const view = useRef<HTMLElement>(null);
  const [room, setRoom] = useState(true);
  const onRoomRef = useRef(onPanelRoom);
  onRoomRef.current = onPanelRoom;
  useEffect(() => {
    const el = view.current?.closest<HTMLElement>(".dag-docs__under") ?? view.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(([entry]) => {
      const next = (entry?.contentRect.width ?? 0) >= PANEL_ROOM;
      setRoom(next);
      onRoomRef.current?.(next);
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, [opened !== null]);

  /**
   * The task's lines changed from this page: the frontmatter the page holds is rewritten and the note
   * saved at once, through the one path a byte of it changes by here. A write that meets a moved text
   * is merged by `flush` like any other — these are lines of the frontmatter, and a person typing is
   * typing in the body.
   */
  const changeTask = useCallback(
    (change: TaskChange) => {
      if (lockedRef.current) return void refuseLocked();
      const apply = (asked: TaskChange) => {
        const h = held.current;
        if (!h) return;
        const front = withTask(h.front, taskChangeFor(h.front, asked));
        if (front === h.front) return;
        const words = taskLogWords(taskOf(h.front), taskOf(front));
        held.current = { ...h, front };
        tell(taskOf(front));
        /* A note made a task is no event, so an event's bar gives way to the task's. */
        tellEvent(eventOf(front));
        /* The log's line for a change of state or owner (#717) once the change is in the file: the
           server appends it, an outside write this page adopts like any other, and the line is never
           in the editor's way — the frontmatter this page writes is not where it goes. */
        void flush(false).then(async () => {
          if (!saveLanded.current) return;
          for (const w of words) await logTask(nameRef.current, w);
        });
      };
      const h = held.current;
      if (!h) return;
      /* A task with no number is given the vault's next one in the same save (#716): the server counts
         it, so it is never one another writer has. Refused, the change still lands, unnumbered. */
      const after = taskOf(withTask(h.front, taskChangeFor(h.front, change)));
      if (after && after.number === undefined) {
        void mintTaskNumber().then((number) => apply(number ? { ...change, number } : change));
        return;
      }
      apply(change);
    },
    [flush, tell, tellEvent],
  );

  /** A project's lines changed from this page: `changeTask`'s path, for `kind:`, `state:`, `target:` and `milestones:`. */
  const changeProject = useCallback(
    (change: ProjectChange) => {
      if (lockedRef.current) return void refuseLocked();
      const h = held.current;
      if (!h) return;
      const front = withProject(h.front, change);
      if (front === h.front) return;
      held.current = { ...h, front };
      tellProject(projectOf(front));
      void flush(false);
    },
    [flush, tellProject],
  );

  /** An event's lines changed from this page: `changeTask`'s path, for `start:` and `end:`. */
  const changeEvent = useCallback(
    (change: EventChange) => {
      if (lockedRef.current) return void refuseLocked();
      const h = held.current;
      if (!h) return;
      const front = withEvent(h.front, change);
      if (front === h.front) return;
      held.current = { ...h, front };
      tellEvent(eventOf(front));
      void flush(false);
    },
    [flush, tellEvent],
  );

  /**
   * The tags changed from the Tags row: `changeTask`'s path, for `tags:` — so a tag change and typing
   * are one write. A tag the row made is registered with the colour chosen, at once.
   */
  const changeTags = useCallback(
    (change: TagChange, created?: { name: string; hue: Hue }): Promise<void> | undefined => {
      if (lockedRef.current) return void refuseLocked();
      const h = held.current;
      if (!h) return;
      const front = withTags(h.front, change);
      if (front === h.front) return;
      held.current = { ...h, front };
      tellTags(front);
      if (created) void colorTag(created.name, created.hue);
      return flush(false);
    },
    [flush, tellTags],
  );

  useEffect(() => {
    if (!handle) return;
    handle.current = {
      task: changeTask,
      project: changeProject,
      event: changeEvent,
      text: async () => {
        await flush(false);
        const h = held.current;
        const ed = editor.current;
        const l = loaded.current;
        if (!h) return null;
        return ed && l ? joinNote(h.front, saved(l, ed.document()).body) : h.text;
      },
    };
    return () => {
      handle.current = null;
    };
  }, [handle, flush, changeTask, changeProject, changeEvent]);

  const onChange = useCallback(() => {
    if (applying.current) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(false), WRITE_AFTER_MS);
  }, [flush]);

  /* Whatever is pending goes when the page does, or when another note is opened in its place. */
  useEffect(() => {
    const away = () => void flush(true);
    addEventListener("pagehide", away);
    return () => {
      removeEventListener("pagehide", away);
      void flush(true);
    };
  }, [flush]);

  /* And when the app is about to restart into an update (`src/ui/pendingWrites.ts`). */
  useEffect(() => registerPendingWrites(() => flush(false)), [flush]);

  /* The other writer. Its own echo is dropped by sha1, as `useBoard` drops a board's. */
  useEffect(() => {
    if (snapshot) return;
    return onNote((change) => {
      if (!concerns(change, nameRef.current) || change.name === movingFrom.current) return;
      if (change.sha1 === null) return setStatus({ kind: "deleted" });
      if (change.sha1 === held.current?.base) return;
      /* A save is on its way; it will meet this change as a 409 and merge it. */
      if (timer.current || writing.current) return;
      void fetchNote(nameRef.current)
        .then((got) => {
          if (!got.ok || got.base === held.current?.base) return;
          if (timer.current || writing.current) return;
          adopt(got.text, got.base);
        })
        /* The next change asks again; the page keeps the text it has. */
        .catch(() => undefined);
    });
  }, [name, snapshot, adopt]);

  /* Two frames: the first is the one the text is drawn in, and the editor is mounted once it is on
     screen. A tab in the background draws no frames, so a timer stands behind them. */
  useEffect(() => {
    if (mountEditor || !opened) return;
    const go = () => setMountEditor(true);
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(go);
    });
    const late = setTimeout(go, 250);
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
      clearTimeout(late);
    };
  }, [mountEditor, opened]);

  const onReady = useCallback((ed: NoteEditor) => {
    editorMountedBefore = true;
    editor.current = ed;
    if (loaded.current) loaded.current = settle(loaded.current, ed.document());
    setReady(true);
  }, []);

  const upload = useCallback(async (file: File): Promise<string> => {
    const dataUrl = await new Promise<string>((ok, fail) => {
      const reader = new FileReader();
      reader.onload = () => ok(String(reader.result));
      reader.onerror = () => fail(reader.error);
      reader.readAsDataURL(file);
    });
    const r = await fetch(`/__board/upload?${q(nameRef.current)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ dataUrl }),
    });
    if (!r.ok) throw new Error(`the image was refused (${r.status})`);
    return ((await r.json()) as { src: string }).src;
  }, []);

  /*
   * Typing at a locked note. The editor is read-only, so it takes no caret and the keys go
   * to the page; a letter, Backspace, Delete or Enter aimed at the note is somebody trying to write,
   * and is answered with the notice rather than with nothing. Looked at after every listener has had
   * the key, so `space O` — which the page's own keys take — is not mistaken for typing.
   */
  /* A note kept mounted behind the tab in front (`ui/tabs/keep.ts`) hears no key, reads no part from
     the address and says nothing about being ready: those are the front page's. */
  const active = useTabActive();
  useEffect(() => {
    if (!locked || snapshot || !active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
      if (e.key.length !== 1 && e.key !== "Backspace" && e.key !== "Delete" && e.key !== "Enter") return;
      if (e.target instanceof Element && e.target.closest("[data-dag-settings],[role='dialog'],[data-dag-sidebar]")) return;
      setTimeout(() => {
        if (!e.defaultPrevented) refuseLocked();
      });
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [locked, snapshot, active]);
  /* A file dropped on a locked note is not kept, and not opened by the browser in place of the app. */
  const refuseFiles = useCallback(async () => {
    refuseLocked();
    return [];
  }, []);

  /* What an upload was refused with, said above the note until the next one. */
  const [attachProblems, setAttachProblems] = useState<string[]>([]);
  /* Files dropped on the note, or picked from its slash menu, kept as attachments in the note's own
     folder — so a note and what it embeds move together when the folder does. */
  const attach = useCallback(async (files: readonly File[]) => {
    const name = nameRef.current;
    const folder = name.includes("/") ? name.slice(0, name.lastIndexOf("/")) : "";
    const { done, errors } = await uploadFiles(files, folder);
    setAttachProblems(errors);
    return [...done.map((f) => ({ id: f.id, title: f.title ?? f.name })), ...errors.map((error) => ({ error }))];
  }, []);

  const keepMine = useCallback(async () => {
    if (status.kind !== "conflict") return;
    const put = await putNote(nameRef.current, status.mine, status.theirs.base);
    if (!put.ok) return setStatus({ kind: "failed", retrying: false });
    /* Reopened on what was just written, so the span map and the next save start from the file as it now is. */
    openText(status.mine, put.base);
    setStatus({ kind: "ready" });
  }, [status, openText]);

  const takeTheirs = useCallback(() => {
    if (status.kind !== "conflict") return;
    openText(status.theirs.text, status.theirs.base);
    setStatus({ kind: "ready" });
  }, [status, openText]);

  const done = snapshot ? body !== null : ready;
  /* A note that is not there, or not readable, is as finished as it will get: the card is the page,
     and a snapshot or a check waiting for `data-dag-ready` must not wait for a file that is gone. */
  const problem = status.kind === "problem" ? status.problem : null;
  const settled = done || problem !== null;

  /* The note's properties: in Details (#670) when there is room and it is open, the bars and the
     line of pills under the title otherwise. Never both, so each control is on the page once. */
  const sidePanel = !snapshot && opened !== null && panel === "open" && room;
  const taskProps: TaskProps | null = task
    ? {
        task,
        editable: !locked && ready && status.kind !== "conflict",
        onChange: changeTask,
        projects,
        project: current ?? null,
        onProject: changeJoin,
        problem: projectProblem,
        facts,
        id: noteId,
        parent,
      }
    : null;

  /* A note just made from the sidebar or the welcome card is named here, in its own title, rather
     than in its sidebar row — once, when it opens. */
  useEffect(() => {
    if (!opened || snapshot) return;
    if (takeNaming(nameRef.current)) titleField.current?.focus();
  }, [opened, snapshot]);

  /*
   * A link to one block — a search result, or a reference to a `^anchor` — opens the note
   * with the caret on that block, once the editor holds it. An anchor is found where it is written
   * now, since blocks move; a line (`L12`, the file's, frontmatter counted) is what a result names a
   * block nothing has anchored yet by, and the corpus it came from is at most one change old.
   */
  const target = useTarget();
  useEffect(() => {
    if (!ready || !target || snapshot || !active) return;
    const ed = editor.current;
    const l = loaded.current;
    const h = held.current;
    if (ed && l && h && body !== null) {
      const lead = h.front.split("\n").length - 1;
      const line = target.startsWith("^")
        ? anchorsOf(body).find((a) => a.id === target.slice(1))?.line
        : /^L\d+$/.test(target)
          ? Number(target.slice(1)) - lead
          : undefined;
      const id = line !== undefined ? blockAt(l, Math.max(1, line)) : null;
      if (id) ed.reveal(id);
    }
    clearTarget();
  }, [ready, target, snapshot, body, active]);

  /* The same signal a board raises when it is finished, on the same element, so `snapshot.mjs` and
     the suite wait for a note exactly as they wait for a board: the text loaded and the editor up. */
  useEffect(() => {
    if (!settled || !active) return;
    /* And its equations drawn by KaTeX, in the editor as on the read-only page. */
    let live = true;
    void drawnSettled().then(() => {
      if (live) document.documentElement.dataset.dagReady = "1";
    });
    return () => {
      live = false;
      delete document.documentElement.dataset.dagReady;
    };
  }, [settled, active]);

  /* Nothing to draw and nothing coming: one card, the same every kind draws. A note that was opened
     before and then failed a later read keeps what it has — this only takes the page when there is
     no text behind it. */
  if (problem && body === null && opened === null) {
    return (
      <main className="dag-note-view dag-note-view--problem" data-dag-note-view={name} data-dag-ready="">
        <FileProblem
          kind="note"
          name={name}
          problem={problem}
          onSearch={snapshot ? undefined : onSearch}
          onTrash={snapshot ? undefined : onTrash}
          onHome={snapshot ? undefined : onHome}
          onRetry={snapshot || problem.reason !== "unreachable" ? undefined : () => setAttempt((n) => n + 1)}
        />
      </main>
    );
  }

  /* The Tags line in Details, the last of the note's properties (#327): its chips and *Add tag*. Read
     only, with no tags, there is no line. */
  const tagsEditable = !locked && ready && status.kind !== "conflict" && status.kind !== "deleted";
  const tagEditor: ReactNode =
    locked && !tags.length ? null : <TagEditor tags={tags} editable={tagsEditable} variant="row" onChange={changeTags} />;
  const ableToWrite = !locked && ready && status.kind !== "conflict";

  return (
    <main ref={view} className="dag-note-view" data-dag-note-view={name} data-dag-ready={settled ? "" : undefined}>
      {/* The note's states that last, in the app's one toast stack (#208): each stays for as long
          as it is true, and the conflict until it is answered. */}
      {status.kind === "deleted" ? (
        <Toast icon={Trash2} data-dag-note-deleted="" title={DELETED}>
          {DELETED}
        </Toast>
      ) : null}
      {status.kind === "failed" ? (
        <Toast icon={AlertCircle} tone="danger" role="alert" data-dag-note-failed="" title={failedLine(status)}>
          {failedLine(status)}
        </Toast>
      ) : null}
      {attachProblems.map((problem) => (
        <Toast
          key={problem}
          icon={AlertCircle}
          tone="danger"
          role="alert"
          data-dag-note-upload-problem=""
          title={problem}
          onDismiss={() => setAttachProblems((had) => had.filter((p) => p !== problem))}
        >
          <Said text={problem} />
        </Toast>
      ))}
      {status.kind === "conflict" ? (
        <Toast
          icon={GitMerge}
          tone="accent"
          role="alert"
          data-dag-note-conflict=""
          title={CONFLICT}
          actions={
            <>
              <Button data-dag-note-keep="" onClick={() => void keepMine()}>
                Keep mine
              </Button>
              <Button data-dag-note-theirs="" onClick={takeTheirs}>
                Use theirs
              </Button>
            </>
          }
        >
          {CONFLICT}
        </Toast>
      ) : null}

      {/* The page is the note's frame; its body is blank for the beat, then one quiet line says
          what is being read (#665, decision 5.4). */}
      <NoteLoading status={status} opened={opened} name={name} />

      {snapshot ? (
        body !== null ? (
          <>
            <NoteTitleRead title={title} />
            {project ? <ProjectLine project={project} /> : null}
            {task ? <TaskLine task={task} /> : null}
            {event ? <EventLine event={event} /> : null}
            <TagLine tags={tags} />
            <NoteMarkdown name={name} body={body} components={refComponents()} />
          </>
        ) : null
      ) : opened ? (
        <div className="dag-note-view__page dag-note-view__page--write">
          {task ? (
            <span className="dag-note-view__mark">
              <StatusButton
                state={task.state}
                size={18}
                label={title || "This task"}
                onState={!locked && ready && status.kind !== "conflict" ? (next) => changeTask({ state: next }) : undefined}
              />
            </span>
          ) : null}
          <NoteTitle
            title={title}
            editable={!locked && status.kind !== "conflict" && status.kind !== "deleted"}
            locked={locked}
            field={titleField}
            onCommit={retitle}
            onNext={(newLine) => editor.current?.focusStart(newLine)}
          />
          <UnderTitle
            project={project}
            event={event}
            members={members}
            taskProps={taskProps}
            tags={tags}
            tagsEditable={tagsEditable}
            locked={locked}
            onTags={changeTags}
            editable={ableToWrite}
            onProject={changeProject}
            onEvent={changeEvent}
          />
          {/* The text first, read-only, while the editor's chunk loads and BlockNote builds itself:
              on a first open, about 120 ms on a fast machine and 450 at a quarter of its CPU (#120). The editor
              mounts hidden under it and the two change places in the one render `onReady` causes,
              so the page never shows both, nor neither. */}
          {!ready && body !== null ? (
            <div className="dag-note-view__first" data-dag-note-first="">
              <NoteMarkdown name={name} body={body} components={refComponents()} />
            </div>
          ) : null}
          <div className="dag-note-view__editor" hidden={!ready}>
            {BlockEditor && mountEditor ? (
              <BlockEditor
                key={opened.seq}
                initial={opened.blocks}
                onReady={onReady}
                onChange={onChange}
                upload={upload}
                attach={locked ? refuseFiles : attach}
                resolve={resolve}
                scheme={scheme}
                label={title || name}
                self={self}
                editable={!locked && status.kind !== "conflict"}
              />
            ) : null}
            {/* The strip the page has below the last block, filling what is left of the window: a
                press in it is the gesture a note ending in a picture, a table or a code block has no
                other way to make, and it writes the empty paragraph the editor holds until something
                is typed in it — no bytes at all. Read-only, the page keeps its blank. */}
            {ready ? (
              <div
                className="dag-note-view__tail"
                data-dag-note-tail=""
                onMouseDown={(e) => {
                  if (e.button !== 0 || lockedRef.current || status.kind === "conflict") return;
                  e.preventDefault();
                  editor.current?.afterLast();
                }}
              />
            ) : null}
          </div>
        </div>
      ) : null}
      {/* The note's Details (#670): drawn in the side panel, the window's one column at the right,
          which it shares with the Assistant (#669). What the note is first — a task, a project, an
          event — then the file's own: its tags and what links here. */}
      {sidePanel ? (
        <DetailsSlot>
          <NoteDetails
            heading={title || leafOf(name)}
            task={taskProps}
            project={project}
            event={event}
            members={members}
            editable={ableToWrite}
            onProject={changeProject}
            onEvent={changeEvent}
            tags={tagEditor}
            id={noteId}
          />
        </DetailsSlot>
      ) : null}
    </main>
  );
}

/** The note's page while it is read: blank for the beat, then one quiet line (#665). */
function NoteLoading({ status, opened, name }: { status: Status; opened: Opened | null; name: string }) {
  return status.kind === "loading" && !opened ? <PageLoading label={`Reading “${name}”…`} /> : null;
}

const NO_TAGS: string[] = [];

/**
 * The property line under a note's title (#679, decisions 4.2 and 5.3): what the note is — a task's,
 * a project's or an event's key properties as words — then its tags, each word a control. Drawn
 * whether Details is open or not: Details holds every property, this the few that say what the file
 * is. A plain note's line is its tags alone, and read only with none it draws nothing.
 */
function UnderTitle({
  project,
  event,
  members,
  taskProps,
  tags,
  tagsEditable,
  locked,
  onTags,
  editable,
  onProject,
  onEvent,
}: {
  project?: Project;
  event?: NoteEvent;
  members?: ProjectMembers;
  taskProps: TaskProps | null;
  tags: readonly string[];
  tagsEditable: boolean;
  locked: boolean;
  onTags(change: TagChange, created?: { name: string; hue: Hue }): Promise<void> | undefined;
  editable: boolean;
  onProject(change: ProjectChange): void;
  onEvent(change: EventChange): void;
}) {
  if (!taskProps && !project && !event && !tags.length && locked) return null;
  const hook = taskProps ? "task" : project ? "project" : event ? "event" : "note";
  return (
    <FileLine hook={hook}>
      {taskProps ? <TaskWords {...taskProps} /> : null}
      {project ? <ProjectWords project={project} members={members} onChange={onProject} editable={editable} /> : null}
      {event ? <EventWords event={event} onChange={onEvent} editable={editable} /> : null}
      <TagWords tags={tags} editable={tagsEditable} locked={locked} onChange={onTags} />
    </FileLine>
  );
}

/**
 * A note's Details (#670), in the side panel: what the note is first — a task, a project, an event —
 * each a section of property lines, then the file's own under its title: its tags and what links here.
 * Every value writes through the page's one save, with the file's `base`, as the bars under the title do.
 */
function NoteDetails({
  heading,
  task,
  project,
  event,
  members,
  editable,
  onProject,
  onEvent,
  tags,
  id,
}: {
  heading: string;
  task: TaskProps | null;
  project?: Project;
  event?: NoteEvent;
  members?: ProjectMembers;
  editable: boolean;
  onProject(change: ProjectChange): void;
  onEvent(change: EventChange): void;
  tags: ReactNode;
  id?: string | null;
}) {
  return (
    <DetailsColumn label="Details" hook="note">
      {task ? <TaskPanel {...task} /> : null}
      {project ? <ProjectDetails project={project} members={members} onChange={onProject} editable={editable} /> : null}
      {event ? <EventDetails event={event} onChange={onEvent} editable={editable} /> : null}
      <PropSection label={heading} hook="file">
        {tags ? (
          <PropLine name="Tags" hook="tags">
            <span data-dag-note-tags="">{tags}</span>
          </PropLine>
        ) : null}
        <BacklinksLine id={id} />
      </PropSection>
    </DetailsColumn>
  );
}

/** A file's name without its folders, for the label over its properties while it has no title. */
const leafOf = (name: string): string => name.slice(name.lastIndexOf("/") + 1);
