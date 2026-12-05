import { Circle, CircleAlert, CircleCheck, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type FocusEvent, type KeyboardEvent, type RefObject } from "react";

import { deleteBoard, planTask, setTask, setTaskRelation, type BoardTree, type TrashEntry } from "@/board/useBoard";
import type { Spot } from "@/calendar/menu";
import { planChangeFor, type PlanChange } from "@/note/plan";
import { folderOf, memberOf, type Project } from "@/note/project";
import { relationFacts, type Relation, type RelationFacts } from "@/note/relations";
import {
  finished,
  STATE_LABEL,
  today,
  toggledState,
  type Priority,
  type Task,
  type TaskChange,
  type TaskState,
} from "@/note/task";
import { weekHolding } from "@/note/week";
import { refuseLocked } from "@/settings/lock";

import { Button } from "./controls";
import { NewTaskDialog, type NewTaskDraft } from "./NewTask";
import { tagMatches, type TagFilter } from "./tagFilter";
import { dueRows, priorityRows, projectRows, relationRows, showDatePicker, statusRows, turnRows, useProjects } from "./taskMenus";
import { TaskPicker } from "./TaskPicker";
import { usePlanNow } from "./TaskPlan";
import { turnFile } from "./turn";
import { BulkBar } from "./TasksBar";
import { TasksMenu, under, type MenuRow } from "./TasksMenu";
import type { ViewRow } from "./taskView";
import { Toast, ToastName, ToastWords } from "./Toast";
import { restoreFromTrash } from "./trashApi";

/**
 * What the two places of the Tasks module share (#726) — *This week* (`ThisWeek.tsx`) and the whole
 * list (`Tasks.tsx`): the rows, the writes and what is shown while one is on its way, the selection,
 * the list's keys, the menus a row's properties open and what stands over the page. What a place
 * reads and how it is laid out is its own.
 */

/** How long a row that was just checked stays where it was, and its toast with it. */
const SETTLE_MS = 5000;

/** A key a task page answers is bare, and never one typed into a field. */
export const isTyping = (t: EventTarget | null): boolean =>
  t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

/** The New task row's folder, and the moment a task just made is tinted where it landed. */
export function useNewTaskDraft(
  folder: string | undefined,
  setDraft: (update: (draft: NewTaskDraft) => NewTaskDraft) => void,
  fresh: string | null,
  setFresh: (value: string | null) => void,
): void {
  useEffect(() => setDraft((d) => ({ ...d, folder })), [folder, setDraft]);
  useEffect(() => {
    if (!fresh) return;
    const t = setTimeout(() => setFresh(null), 1600);
    return () => clearTimeout(t);
  }, [fresh, setFresh]);
}

/** A row's `⋯` or a key: the one-task menu a place opens at `at`. Read only, it is refused. */
export function openRowMenu(
  locked: boolean,
  open: (menu: PropertyMenu) => void,
): (row: Row, at: Spot, of?: "status" | "priority") => void {
  return (row, at, of = "status") => {
    if (!locked) open({ of, rows: [row], at });
  };
}

export const leaf = (name: string) => name.slice(name.lastIndexOf("/") + 1);

export interface Row {
  name: string;
  task: Task;
  /** Where the row is placed: the task as it was before a check whose toast is still up. */
  place: Task;
  title: string;
  /** The folder it is in, which is what tells two tasks with one title apart. */
  folder: string;
  /** The project it is in, innermost first: its note's name, status and title. */
  project?: { name: string; project: Project; title: string };
  /** Its frontmatter's tags, drawn as chips. */
  tags: readonly string[];
  /** What the other tasks say of it (#718): its sub-tasks' count, the task it waits on. Never in its file. */
  related: RelationFacts;
}

const NO_RELATIONS: RelationFacts = {};
const NO_TAGS: readonly string[] = [];

/** A row as the order, the groups and the filter read it: where it is placed, not where it is going. */
export type Placed = ViewRow & { row: Row };
export const placed = (r: Row): Placed => ({ name: r.name, title: r.title, project: r.project, task: r.place, row: r });

/* ---- writes ---- */

/** Whether the list says what the page asked for, in the fields the page writes. */
const same = (a: Task | undefined, b: Task) =>
  a?.state === b.state &&
  a.due === b.due &&
  a.priority === b.priority &&
  a.week === b.week &&
  a.day === b.day &&
  a.parent === b.parent &&
  a.blockedBy === b.blockedBy;

/** The listing's tasks with what this page has asked for and the list does not say yet. */
function withPending(tasks: Readonly<Record<string, Task>>, pending: Readonly<Record<string, Task>>): Record<string, Task> {
  const now: Record<string, Task> = { ...tasks };
  for (const [name, task] of Object.entries(pending)) if (now[name]) now[name] = task;
  return now;
}

/**
 * The task as a change will leave it, shown until the list says so. A `null` takes the field out, so
 * it compares equal to the list's; finishing a task says it was finished on `day`, as its log will.
 */
export function changedTask(was: Task, change: TaskChange, day: string): Task {
  const out: Record<string, unknown> = { ...was };
  for (const key of ["state", "due", "priority", "week", "day"] as const) {
    const value = change[key];
    if (value === null) delete out[key];
    else if (value !== undefined) out[key] = value;
  }
  if (change.state && change.state !== was.state) {
    if (change.state === "done") out.doneOn = day;
    else delete out.doneOn;
  }
  return out as unknown as Task;
}

/** A row that was just checked: where it was, until its toast goes. */
interface Settling {
  name: string;
  title: string;
  was: Task;
  to: TaskState;
  /** What the toast says it became: *This week* for a task sent there, else the state's name. */
  said?: string;
  /** The answer wrote the state and the week in one plan write, so its Undo puts both back in one. */
  planned?: true;
}

/** A message at the foot of the window: what a change did, and its Undo. */
interface Notice {
  text: string;
  /** What was done was a move to the trash, which draws the bin. */
  trash?: boolean;
  undo?: () => void;
}

/**
 * Every change these pages make: shown at once, let go of when the list agrees, put back if the write
 * was refused. A check also holds its row where it was, with an Undo, until its toast goes.
 */
export function useTaskWrites(list: BoardTree) {
  /* What this page has asked for and the list does not say yet, by name. */
  const [pending, setPending] = useState<Record<string, Task>>({});
  const [settling, setSettling] = useState<Settling | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const { weekStart } = usePlanNow();

  useEffect(() => {
    setPending((had) => {
      const left = Object.entries(had).filter(([name, task]) => !same(list.tasks[name], task));
      return left.length === Object.keys(had).length ? had : Object.fromEntries(left);
    });
  }, [list.tasks]);

  const send = useCallback(async (name: string, want: Task, write: () => Promise<Task | null | undefined>) => {
    setPending((had) => ({ ...had, [name]: want }));
    const got = await write();
    setPending((had) => {
      const out = { ...had };
      /* Refused: what the list says is what is true. Accepted: what the server wrote, until the list says so too. */
      if (got) out[name] = got;
      else delete out[name];
      return out;
    });
    return got;
  }, []);
  const change = useCallback(
    (row: Row, next: TaskChange) => send(row.name, changedTask(row.task, next, today()), () => setTask(row.name, next)),
    [send],
  );
  /* The columns and the groups take a handler that returns nothing; the answer arrives through `pending`. */
  const onChange = useCallback(
    (row: Row, next: TaskChange) => {
      void change(row, next);
    },
    [change],
  );
  /* A week and a day (#720), shown by the rules the server writes them by. */
  const plan = useCallback(
    (row: Row, next: PlanChange) =>
      send(row.name, changedTask(row.task, planChangeFor(row.task, next, weekStart), today()), () => planTask(row.name, next)),
    [send, weekStart],
  );
  /* Out of its week and into Backlog, in one write (#726). */
  const toBacklog = useCallback(
    (row: Row) => {
      const next: TaskChange = { state: "backlog", week: null, day: null };
      return send(row.name, changedTask(row.task, next, today()), () => planTask(row.name, { state: "backlog", week: null }));
    },
    [send],
  );
  /* The Undo of that: the state, the week and the day it had, in one write. */
  const replan = useCallback(
    (name: string, was: Task) =>
      send(name, was, () => {
        const day = was.day && (!was.week || weekHolding(was.day, weekStart) === was.week) ? was.day : undefined;
        /* A day written by hand with no week is its own week: sent alone, it brings both back. */
        const week = was.week ?? (day ? undefined : null);
        return planTask(name, { state: was.state, ...(week === undefined ? {} : { week }), ...(day ? { day } : {}) });
      }),
    [send, weekStart],
  );

  /**
   * One of Inbox's four answers (#725): the state and the week in a single plan write, and a row
   * that stays where it was until its toast goes. *This week* sets the week; the other three clear it.
   */
  const answer = useCallback(
    (row: Row, to: TaskState, week: string | null, said?: string) => {
      const next = changedTask(row.task, { state: to, week }, today());
      setSettling({ name: row.name, title: row.title, was: row.task, to, planned: true, ...(said ? { said } : {}) });
      return send(row.name, next, () => planTask(row.name, { state: to, week })).then((got) => {
        if (!got) setSettling((had) => (had?.name === row.name ? null : had));
        return got;
      });
    },
    [send],
  );
  /* A click on the mark: done, or to do again — and the row stays put until the toast goes. */
  const onCheck = useCallback(
    (row: Row, to: TaskState) => {
      setSettling((had) => ({ name: row.name, title: row.title, was: had?.name === row.name ? had.was : row.task, to }));
      void change(row, { state: to }).then((got) => {
        /* Refused: there is nothing to undo, and the row goes back by itself. */
        if (got === undefined) setSettling((had) => (had?.name === row.name ? null : had));
      });
    },
    [change],
  );

  /* One change to several tasks: a write each, and a word at the foot for the ones refused. */
  const changeAll = useCallback(
    async (targets: Row[], next: TaskChange) => {
      if (targets.length === 1) return void change(targets[0]!, next);
      const got = await Promise.all(targets.map((r) => change(r, next)));
      const refused = got.filter((g) => !g).length;
      if (refused) setNotice({ text: `${refused} of ${targets.length} tasks could not be changed. Try again.` });
    },
    [change],
  );
  /* A project is a line (#719): putting tasks in one writes each one's `project:` line, and no file moves. */
  const moveAll = useCallback(
    async (targets: Row[], project: string | null) => {
      const called = project ? (list.titles[project] ?? leaf(project)) : null;
      const moving = targets.filter((r) => (r.project?.name ?? null) !== project);
      const got = await Promise.all(moving.map((r) => setTask(r.name, { project: called, milestone: null })));
      const refused = got.filter((g) => g === undefined).length;
      if (refused) setNotice({ text: `${refused} of ${moving.length} tasks could not be changed. Try again.` });
    },
    [list.titles],
  );
  const trashAll = useCallback(async (targets: Row[], after: () => void) => {
    const got = await Promise.all(targets.map((r) => deleteBoard(r.name, "note")));
    const gone = got.filter((g): g is TrashEntry => !!g);
    after();
    setNotice({
      text:
        gone.length === targets.length
          ? `Moved ${gone.length === 1 ? "1 task" : `${gone.length} tasks`} to the trash`
          : `Moved ${gone.length} of ${targets.length} tasks to the trash; the rest were refused`,
      trash: true,
      undo: gone.length ? () => void Promise.all(gone.map((e) => restoreFromTrash(e.id))) : undefined,
    });
  }, []);
  const landed = useCallback((name: string, task: Task) => setPending((had) => ({ ...had, [name]: task })), []);

  return {
    pending,
    settling,
    setSettling,
    notice,
    setNotice,
    change,
    onChange,
    plan,
    toBacklog,
    replan,
    answer,
    onCheck,
    changeAll,
    moveAll,
    trashAll,
    landed,
  };
}

export type TaskWrites = ReturnType<typeof useTaskWrites>;

/* ---- rows ---- */

/** Every task the page lists and the tag filter keeps, as a row: the listing's, with what is on its way. */
export function useTaskRows(list: BoardTree, writes: TaskWrites, tagFilter: TagFilter) {
  const { pending, settling } = writes;
  /* Every project, and what each is called — the filter's values and the rows' chips. A task is in the
     one its `project:` line names, wherever its file is (#719). */
  const { owners, choices: projects } = useProjects(list.projects, list.titles);
  /* The parents' counts and the blocked rows, from every task as this page has it — what it asked
     for included — whatever the filters show. */
  const related = useMemo(() => relationFacts(withPending(list.tasks, pending)), [list.tasks, pending]);
  const allRows = useMemo(() => {
    const listed = new Set(list.notes);
    return Object.entries(withPending(list.tasks, pending))
      .filter(([name]) => listed.has(name) && tagMatches(tagFilter, list.tags[name]))
      .map(([name, task]): Row => {
        const owner = memberOf(list.joins[name], owners);
        const project =
          owner && list.projects[owner]
            ? { name: owner, project: list.projects[owner]!, title: list.titles[owner] ?? leaf(owner) }
            : undefined;
        const place = settling?.name === name ? settling.was : task;
        const tags = list.tags[name] ?? NO_TAGS;
        const title = list.titles[name] ?? leaf(name);
        return { name, task, place, title, folder: folderOf(name), project, tags, related: related.get(name) ?? NO_RELATIONS };
      });
  }, [list.notes, list.tasks, list.titles, list.projects, list.joins, list.tags, owners, tagFilter, pending, settling, related]);
  const byName = useMemo(() => new Map(allRows.map((r) => [r.name, r])), [allRows]);
  return { allRows, byName, projects };
}

/* ---- the selection ---- */

/** The selected tasks among `rows`, and what a key or the bar acts on. `walk` is the order the rows are drawn in. */
export function useRowSelection(
  rows: readonly Row[],
  walk: readonly string[],
  byName: ReadonlyMap<string, Row>,
  locked: boolean,
) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  /* The one a Shift-click runs from. */
  const anchor = useRef<string | null>(null);
  /* A task that left the list leaves the selection. */
  useEffect(() => {
    setSelected((had) => {
      const left = [...had].filter((n) => rows.some((r) => r.name === n));
      return left.length === had.size ? had : new Set(left);
    });
  }, [rows]);
  /* What a key or the bar acts on: the selection, or else the row that has the focus. */
  const targetsFor = useCallback(
    (at: string | null): Row[] => {
      const names = selected.size ? [...selected] : at ? [at] : [];
      return names.map((n) => byName.get(n)).filter((r): r is Row => !!r);
    },
    [selected, byName],
  );
  /* Ctrl/Cmd-click adds a row to the selection or takes it out; Shift-click selects the run from the last one. */
  const pick = useCallback(
    (name: string, range: boolean) => {
      if (locked) return;
      setSelected((had) => {
        const next = new Set(had);
        const from = anchor.current ? walk.indexOf(anchor.current) : -1;
        const to = walk.indexOf(name);
        if (range && from >= 0 && to >= 0) {
          for (const n of walk.slice(Math.min(from, to), Math.max(from, to) + 1)) next.add(n);
        } else if (next.has(name)) next.delete(name);
        else next.add(name);
        return next;
      });
      if (!range) anchor.current = name;
    },
    [locked, walk],
  );
  const clear = useCallback(() => setSelected(new Set()), []);
  return { selected, setSelected, anchor, targetsFor, pick, clear };
}

export type RowSelection = ReturnType<typeof useRowSelection>;

/* ---- the focus ---- */

/** A drawn list of rows: its `data-dag-tasks-rows` key and its rows' names, in order. */
export interface RowList {
  key: string;
  names: readonly string[];
}

/**
 * Where the focus is among the rows of a page whose long lists draw only what is in view: the row it
 * is on, kept drawn wherever the list is scrolled; one asked for before it was drawn; and a row's
 * height, measured off one that is.
 */
export function useRowFocus() {
  const [focused, setFocused] = useState<string | null>(null);
  const want = useRef<string | null>(null);
  const [height, setHeight] = useState(36);
  const within = {
    onFocus: (e: FocusEvent) => setFocused(e.target.closest("[data-dag-task-row]")?.getAttribute("data-dag-task-row") ?? null),
    onBlur: () => setFocused(null),
  };
  /** Focus a row, drawn or not: one a long list has not drawn is scrolled to, and focused once it is. */
  const focusRow = (name: string | undefined, lists: readonly RowList[]) => {
    if (!name) return;
    const el = document.querySelector<HTMLElement>(`[data-dag-task-open="${CSS.escape(name)}"]`);
    if (el) return el.focus();
    const list = lists.find((l) => l.names.includes(name));
    const box = list && document.querySelector<HTMLElement>(`[data-dag-tasks-rows="${CSS.escape(list.key)}"]`);
    const scroller = box?.closest<HTMLElement>("[data-dag-tasks-scroller]");
    if (!list || !box || !scroller) return;
    want.current = name;
    const row = box.getBoundingClientRect().top - scroller.getBoundingClientRect().top + list.names.indexOf(name) * height;
    scroller.scrollTop += row - scroller.clientHeight / 2;
  };
  return { focused, want, height, setHeight, within, focusRow };
}

/* ---- the keys ---- */

interface ListKeys {
  /** The rows the keys walk, in the order they are drawn. */
  walk: readonly string[];
  locked: boolean;
  selection: RowSelection;
  writes: TaskWrites;
  focus(name: string | undefined): void;
  /** Escape: lets go of what is held; says whether there was anything. */
  letGo(): boolean;
  menuFor(of: PropertyMenu["of"], targets: Row[], el: Element | null): void;
}

/** Space is the leader's: nothing here hears it or the key after it. */
function leaderTakes(key: string, leader: { current: boolean }): boolean {
  if (key === " ") {
    leader.current = !leader.current;
    return true;
  }
  const was = leader.current;
  leader.current = false;
  return was;
}

const STEP: Readonly<Record<string, 1 | -1>> = { ArrowDown: 1, j: 1, ArrowUp: -1, k: -1 };
const MENU_KEY: Readonly<Record<string, PropertyMenu["of"]>> = { s: "status", p: "priority", d: "due", m: "project" };

/** J, K and the arrows walk the rows; with Shift they select as they go. */
function walkBy(k: ListKeys, at: string | null, step: 1 | -1, extend: boolean) {
  const i = at ? k.walk.indexOf(at) : -1;
  const next = k.walk[i < 0 ? (step > 0 ? 0 : k.walk.length - 1) : Math.max(0, Math.min(k.walk.length - 1, i + step))];
  if (extend && next && !k.locked)
    k.selection.setSelected((had) => {
      const out = new Set(had);
      if (at) out.add(at);
      out.add(next);
      return out;
    });
  if (!extend) k.selection.anchor.current = next ?? null;
  k.focus(next);
}

/** Ctrl+Enter: one task is checked, with its Undo; several are all finished, or all reopened. */
function check(k: ListKeys, at: string | null) {
  if (k.locked) return void refuseLocked();
  const targets = k.selection.targetsFor(at);
  if (targets.length === 1) k.writes.onCheck(targets[0]!, toggledState(targets[0]!.task.state));
  else if (targets.length)
    void k.writes.changeAll(targets, { state: targets.every((r) => finished(r.task.state)) ? "todo" : "done" });
}

/** Escape, S, P, D, M and X, bare. */
function bareKey(k: ListKeys, e: KeyboardEvent, key: string, at: string | null) {
  if (key === "Escape") {
    if (k.letGo()) e.preventDefault();
    return;
  }
  const of = MENU_KEY[key];
  if (of) {
    e.preventDefault();
    const row = at ? document.querySelector(`[data-dag-task-row="${CSS.escape(at)}"]`) : null;
    const el = row?.querySelector(of === "priority" ? "[data-dag-task-priority]" : "[data-dag-task-open]") ?? row;
    k.menuFor(of, k.selection.targetsFor(at), el);
  } else if (key === "x" && at) {
    e.preventDefault();
    k.selection.pick(at, false);
  }
}

/**
 * The list's keys, while one of its rows holds the focus: J/K or the arrows walk it (with Shift,
 * selecting as they go), X selects, Ctrl+Enter checks, S, P, D and M open the row's status,
 * priority, date and project menus — whose own keys (`1`–`3`, `1`–`4` and `0`) pick — and Escape
 * lets go. Enter is the title's own: it opens. Space is the leader's.
 */
export function useListKeys(k: ListKeys) {
  const leader = useRef(false);
  return (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.altKey || e.metaKey || isTyping(e.target) || leaderTakes(e.key, leader)) return;
    const at = (e.target as Element).closest?.("[data-dag-task-row]")?.getAttribute("data-dag-task-row") ?? null;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const step = STEP[key];
    if (step && !e.ctrlKey) {
      e.preventDefault();
      walkBy(k, at, step, e.shiftKey);
    } else if (key === "Enter" && e.ctrlKey) {
      e.preventDefault();
      check(k, at);
    } else if (!(e.ctrlKey || e.shiftKey || e.repeat)) bareKey(k, e, key, at);
  };
}

interface PageKeys {
  /** The New task row's field, where there is one to type into: `N` goes there. */
  field?: RefObject<HTMLInputElement | null>;
  /** `C`, and `N` with no row: the New task dialog. */
  ask(): void;
  /** J or K from nowhere in particular. Absent on a page with no list to walk. */
  first?(): void;
  letGo(): boolean;
}

/** Keys that are not for the page: typed into a field, or aimed at a menu or a dialog. */
const elsewhere = (e: globalThis.KeyboardEvent): boolean =>
  e.defaultPrevented || isTyping(e.target) || !!(e.target as Element | null)?.closest?.("[role=menu], [data-dag-dialog]");

function pageKey(p: PageKeys, e: globalThis.KeyboardEvent) {
  const key = e.key.toLowerCase();
  const loose = e.target === document.body || e.target === document.documentElement;
  if (key === "n" && p.field) {
    e.preventDefault();
    p.field.current?.focus();
  } else if (key === "c" || key === "n") {
    e.preventDefault();
    p.ask();
  } else if (loose && (key === "j" || key === "k") && p.first) {
    e.preventDefault();
    p.first();
  } else if (loose && key === "escape" && p.letGo()) {
    e.preventDefault();
  }
}

/**
 * The page's keys, from anywhere on it: `N` puts the caret in the New task row, `C` opens the dialog,
 * J or K goes to the first row and Escape lets go — bare keys, never one typed into a field, aimed at
 * a menu or a dialog, or after the leader.
 */
export function usePageKeys(p: PageKeys) {
  const now = useRef(p);
  now.current = p;
  useEffect(() => {
    const leader = { current: false };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (elsewhere(e)) leader.current = false;
      else if (!leaderTakes(e.key, leader) && !(e.ctrlKey || e.metaKey || e.altKey || e.repeat)) pageKey(now.current, e);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);
}

/* ---- menus ---- */

/** A menu over one property of some tasks. */
export interface PropertyMenu {
  of: "status" | "priority" | "due" | "project";
  rows: Row[];
  at: Spot;
}

interface PropertyContext {
  writes: TaskWrites;
  projects: ReturnType<typeof useProjects>["choices"];
  /** *Make a sub-task of…* or *Blocked by…* (#718). */
  relate(r: { relation: Relation; row: Row }): void;
  /** *Pick a date…*: the browser's own picker. */
  pickDate(rows: Row[]): void;
  /** What a state picked does, where the place has more to say than the write. */
  setState?(rows: Row[], state: TaskState): void;
}

function stateRows(rows: Row[], c: PropertyContext): MenuRow[] {
  const one = rows.length === 1 ? rows[0]! : null;
  const states = statusRows(one?.task.state ?? null, (state) => {
    const targets = rows.filter((r) => r.task.state !== state);
    if (!targets.length) return;
    if (c.setState) c.setState(targets, state);
    else void c.writes.changeAll(targets, { state });
  });
  /* One task's menu also says how it stands to the others (#718). */
  if (!one) return states;
  /* *Turn into* (#721), under the relations of one task's menu. */
  return [
    ...states,
    ...relationRows((relation) => c.relate({ relation, row: one })),
    ...turnRows((to) => void turnFile(one.name, to)),
  ];
}

export function propertyRows(m: PropertyMenu, c: PropertyContext): MenuRow[] {
  const one = m.rows.length === 1 ? m.rows[0]! : null;
  switch (m.of) {
    case "status":
      return stateRows(m.rows, c);
    case "priority":
      return priorityRows(one ? (one.task.priority ?? null) : ("\u0000" as Priority), (priority) => {
        const targets = m.rows.filter((r) => (r.task.priority ?? null) !== priority);
        if (targets.length) void c.writes.changeAll(targets, { priority });
      });
    case "due":
      return dueRows(
        one?.task.due ?? null,
        (due) => void c.writes.changeAll(m.rows, { due }),
        () => c.pickDate(m.rows),
      );
    case "project":
      return projectRows(c.projects, one ? (one.project?.name ?? null) : "\u0000", (name) => void c.writes.moveAll(m.rows, name));
  }
}

const PROPERTY_WORD: Readonly<Record<PropertyMenu["of"], string>> = {
  status: "status",
  priority: "priority",
  due: "due date",
  project: "project",
};

export const propertyLabel = (m: PropertyMenu): string =>
  m.rows.length === 1 ? `${m.rows[0]!.title}: ${PROPERTY_WORD[m.of]}` : `${m.rows.length} tasks: ${PROPERTY_WORD[m.of]}`;

/** *Make a sub-task of…* or *Blocked by…* for one row: the picker, and its write (#718). */
function RelationPicker({
  relating: { relation, row },
  list,
  onTask,
  onClose,
}: {
  relating: { relation: Relation; row: Row };
  list: BoardTree;
  onTask(name: string, task: Task): void;
  onClose(): void;
}) {
  const choices = useMemo(
    () => Object.entries(list.tasks).map(([name, task]) => ({ name, task, title: list.titles[name] ?? leaf(name) })),
    [list.tasks, list.titles],
  );
  return (
    <TaskPicker
      relation={relation}
      of={row}
      now={row.task[relation] ?? null}
      choices={choices}
      onPick={async (other) => {
        const got = await setTaskRelation(row.name, relation, other);
        if ("error" in got) return got.error;
        onTask(row.name, got.task);
        return null;
      }}
      onClose={onClose}
    />
  );
}

/** The toast at the foot: a check with its Undo, else what the last change to several tasks did. */
function TaskToasts({ writes, byName }: { writes: TaskWrites; byName: ReadonlyMap<string, Row> }) {
  const { settling, setSettling, notice, setNotice } = writes;
  const undo = () => {
    if (!settling) return;
    const row = byName.get(settling.name);
    setSettling(null);
    if (!row) return;
    if (settling.planned) void writes.replan(settling.name, settling.was);
    else writes.onChange(row, { state: settling.was.state });
  };
  if (settling)
    return (
      <Toast
        icon={settling.to === "done" ? CircleCheck : Circle}
        timeout={SETTLE_MS}
        renew={settling}
        onTimeout={() => setSettling(null)}
        onDismiss={() => setSettling(null)}
        title={`${settling.said ?? STATE_LABEL[settling.to]}: ${settling.title}`}
        data-dag-task-toast={settling.name}
        actions={
          <Button size="sm" data-dag-task-undo="" onClick={undo}>
            Undo
          </Button>
        }
      >
        <ToastWords>{`${settling.said ?? STATE_LABEL[settling.to]}: `}</ToastWords>
        <ToastName text={settling.title} />
      </Toast>
    );
  if (!notice) return null;
  return (
    <Toast
      icon={notice.trash ? Trash2 : notice.undo ? CircleCheck : CircleAlert}
      timeout={SETTLE_MS}
      renew={notice}
      onTimeout={() => setNotice(null)}
      onDismiss={() => setNotice(null)}
      title={notice.text}
      data-dag-tasks-notice=""
      actions={
        notice.undo ? (
          <Button
            size="sm"
            data-dag-tasks-notice-undo=""
            onClick={() => {
              notice.undo?.();
              setNotice(null);
            }}
          >
            Undo
          </Button>
        ) : undefined
      }
    >
      <ToastWords>{notice.text}</ToastWords>
    </Toast>
  );
}

/** The date picker and the relation picker a task menu leads to, and what opens each. */
export function useTaskPickers(writes: TaskWrites) {
  const date = useRef<HTMLInputElement>(null);
  const [dating, setDating] = useState<Row[]>([]);
  const [relating, setRelating] = useState<{ relation: Relation; row: Row } | null>(null);
  const pickDate = (rows: Row[]) => {
    setDating(rows);
    showDatePicker(date.current);
  };
  const dated = (due: string) => {
    if (due && dating.length) void writes.changeAll(dating, { due });
    setDating([]);
  };
  return { date, dated, pickDate, relating, relate: setRelating };
}

/** A menu a task page holds up: where it is, and — over a task's property — the rows it is for. */
interface UpMenu {
  of: string;
  at: Spot;
  rows?: readonly Row[];
  from?: HTMLElement;
}

/** What stands over a task page: the selection's bar, the menu that is up, the pickers, the New task dialog and the toast. */
export function TaskLayers<M extends UpMenu>({
  list,
  writes,
  byName,
  projects,
  selection,
  bulk,
  menu,
  menuRows,
  menuLabel,
  onMenuClose,
  pickers,
  menuFor,
  dialog,
  onMade,
}: {
  list: BoardTree;
  writes: TaskWrites;
  byName: ReadonlyMap<string, Row>;
  projects: ReturnType<typeof useProjects>["choices"];
  selection: RowSelection;
  /** Whether the selection's bar may be drawn: a list, not read only. */
  bulk: boolean;
  /** The menu that is up, as the page holds it, and how it is drawn. */
  menu: M | null;
  menuRows(m: M): MenuRow[];
  menuLabel(m: M): string;
  onMenuClose(): void;
  pickers: ReturnType<typeof useTaskPickers>;
  menuFor: ListKeys["menuFor"];
  /** The New task dialog, while it is up. */
  dialog: { draft: NewTaskDraft; onClose(): void } | null;
  onMade(name: string, open: boolean): void;
}) {
  return (
    <>
      {selection.selected.size && bulk ? (
        <BulkBar
          count={selection.selected.size}
          onClear={selection.clear}
          onAction={(a, el) => {
            const targets = selection.targetsFor(null);
            if (a === "trash") void writes.trashAll(targets, selection.clear);
            else menuFor(a, targets, el);
          }}
        />
      ) : null}
      {menu ? (
        <TasksMenu
          at={menu.at}
          label={menuLabel(menu)}
          data={{ "data-dag-task-menu": menu.rows?.length === 1 ? menu.rows[0]!.name : menu.of }}
          onClose={onMenuClose}
          opener={menu.from}
          rows={menuRows(menu)}
        />
      ) : null}
      {pickers.relating ? (
        <RelationPicker relating={pickers.relating} list={list} onTask={writes.landed} onClose={() => pickers.relate(null)} />
      ) : null}
      <input
        ref={pickers.date}
        type="date"
        className="dag-tasks-pills__date"
        tabIndex={-1}
        aria-hidden="true"
        value=""
        onChange={(e) => pickers.dated(e.target.value)}
      />
      {dialog ? (
        <NewTaskDialog initial={{ ...dialog.draft, title: "" }} projects={projects} onClose={dialog.onClose} onMade={onMade} />
      ) : null}
      <TaskToasts writes={writes} byName={byName} />
    </>
  );
}

/** The menu a property's key or bar button opens, anchored under what asked. Read only: said, not opened. */
export const propertyMenus =
  (locked: boolean, open: (m: PropertyMenu) => void): ListKeys["menuFor"] =>
  (of, targets, el) => {
    if (locked) return void refuseLocked();
    if (targets.length && el) open({ of, rows: targets, at: under(el) });
  };
