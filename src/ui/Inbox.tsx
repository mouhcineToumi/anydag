import { useCallback, useMemo, useRef, useState, type CSSProperties } from "react";

import { STATE_LABEL, type TaskState } from "@/note/task";
import { weekHolding } from "@/note/week";
import { refuseLocked } from "@/settings/lock";

import { Button } from "./controls";
import { blankDraft, NewTaskRow, type NewTaskDraft } from "./NewTask";
import { ListNotRead, useListProblem } from "./ListProblem";
import { PageLoading, StateForm } from "./StateForm";
import {
  openRowMenu,
  propertyLabel,
  propertyMenus,
  propertyRows,
  TaskLayers,
  useListKeys,
  useNewTaskDraft,
  usePageKeys,
  useRowFocus,
  useRowSelection,
  useTaskPickers,
  useTaskRows,
  useTaskWrites,
  type PropertyMenu,
  type Row,
} from "./taskList";
import { withKey } from "./taskKeys";
import { compareRecent } from "./taskModel";
import { newTaskAction } from "./taskHeader";
import type { Verdict } from "./taskMoves";
import { placeProps, TaskSplit, type TaskPlaceProps } from "./TaskBeside";
import type { PageHeader } from "./Toolbar";
import { TaskRow, useTaskLists } from "./Tasks";
import { usePlanNow } from "./TaskPlan";

/**
 * **Inbox** (#725, decisions T4.0 and T5.0): the Tasks module's captured tasks, the place that is
 * meant to be empty. A row in hand offers four answers — *This week*, *Todo*, *Backlog*, *Cancel* —
 * each one plan write of a state and a week, with its Undo one write too. Empty, it is the one form
 * for an empty state (#665): what it is, one sentence, one action.
 */

const ALL_TAGS = { kind: "all" } as const;

/** Inbox's four answers, in the order the row offers them. */
type InboxAnswer = "this-week" | "todo" | "backlog" | "cancel";
const INBOX_ANSWERS: readonly { key: InboxAnswer; label: string }[] = [
  { key: "this-week", label: "This week" },
  { key: "todo", label: "Todo" },
  { key: "backlog", label: "Backlog" },
  { key: "cancel", label: "Cancel" },
];

interface InboxProps extends TaskPlaceProps {
  /** The page header, which this page hands its count, its Display and New task. */
  header: PageHeader;
}

export function InboxView(props: InboxProps) {
  const { header, list, onOpen, locked, asking, onAsk, split } = placeProps(props);
  const writes = useTaskWrites(list);
  const { allRows, byName, projects } = useTaskRows(list, writes, ALL_TAGS);
  const rows = useMemo(() => allRows.filter((r) => r.place.state === "inbox").sort(compareRecent), [allRows]);
  const walk = useMemo(() => rows.map((r) => r.name), [rows]);
  const [draft, setDraft] = useState<NewTaskDraft>(() => blankDraft());
  const [fresh, setFresh] = useState<string | null>(null);
  const [menu, setMenu] = useState<PropertyMenu | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const page = useRef<HTMLElement>(null);
  const focus = useRowFocus();
  const pickers = useTaskPickers(writes);
  const selection = useRowSelection(rows, walk, byName, locked);
  const now = usePlanNow();
  const week = weekHolding(now.today, now.weekStart);

  useNewTaskDraft(list.taskFolder, setDraft, fresh, setFresh);

  const ask = useCallback(() => {
    if (locked) return void refuseLocked();
    onAsk?.(true);
  }, [locked, onAsk]);
  const onMade = useCallback(
    (name: string, open: boolean) => {
      if (open) return onOpen(name);
      setFresh(name);
    },
    [onOpen],
  );
  const letGo = useCallback(() => {
    if (!selection.selected.size) return false;
    selection.clear();
    return true;
  }, [selection]);
  const menuFor = propertyMenus(locked, setMenu);
  const listKeys = useListKeys({
    walk,
    locked,
    selection,
    writes,
    focus: (name) => focus.focusRow(name, [{ key: "inbox", names: walk }]),
    letGo,
    menuFor,
  });
  usePageKeys({
    field,
    ask,
    first: () => focus.focusRow(rows[0]?.name, [{ key: "inbox", names: walk }]),
    letGo,
  });

  const answer = useCallback(
    (row: Row, which: InboxAnswer) => {
      const to: TaskState = which === "cancel" ? "cancelled" : which === "backlog" ? "backlog" : "todo";
      void writes.answer(row, to, which === "this-week" ? week : null, which === "this-week" ? "This week" : undefined);
    },
    [writes, week],
  );
  /* A state from the row's menu: the three that unplan take the week off; the others keep it. */
  const setState = useCallback(
    (targets: Row[], state: TaskState) => {
      const unplans = state === "todo" || state === "backlog" || state === "cancelled";
      /* Several answered at once are one Undo (#729). */
      if (unplans && targets.length > 1) return void writes.move(allAnswered(targets, state), targets);
      for (const row of targets) {
        if (unplans) void writes.answer(row, state, null);
        else writes.onCheck(row, state);
      }
    },
    [writes],
  );
  const openMenu = openRowMenu(locked, setMenu);
  const menuRows = (m: PropertyMenu) =>
    propertyRows(m, { writes, projects, relate: pickers.relate, pickDate: pickers.pickDate, setState, hand: pickers.handing });
  const drawRow = (r: Row, style?: CSSProperties) => (
    <TaskRow
      key={r.name}
      style={style}
      row={r}
      chip={undefined}
      onOpen={onOpen}
      onCheck={locked ? undefined : writes.onCheck}
      onMenu={openMenu}
      onPick={selection.pick}
      selected={selection.selected.has(r.name)}
      current={split.beside === r.name}
      fresh={fresh === r.name}
      facts={locked ? undefined : <InboxAnswers row={r} onAnswer={answer} />}
    />
  );
  const taskRows = useTaskLists(focus, fresh);
  /* A row that was just answered keeps its place for its Undo, but it is no longer to decide. */
  const toDecide = rows.filter((r) => r.task.state === "inbox").length;
  const count =
    list.loaded && toDecide ? (
      <span className="dag-tasks__count dag-tasks__count--inbox" data-dag-tasks-count="" aria-live="polite">
        {`${toDecide} to decide`}
      </span>
    ) : null;

  return (
    <>
      {header({ children: count, action: newTaskAction(locked, onAsk) })}
      <TaskSplit {...split}>
        <main ref={page} className="dag-tasks" data-dag-tasks="inbox" data-dag-tasks-scroller="">
          <NewTaskRow
            draft={{ ...draft, folder: list.taskFolder }}
            onDraft={setDraft}
            projects={projects}
            locked={locked}
            field={field}
            onMade={onMade}
          />
          <InboxEmpty loaded={list.loaded} empty={rows.length === 0} locked={locked} onNew={ask} />
          {rows.length ? (
            <div className="dag-tasks__groups" onKeyDown={listKeys} {...focus.within}>
              {taskRows("inbox", rows, drawRow, page, { "aria-label": "Inbox" })}
            </div>
          ) : null}
          <TaskLayers
            {...{ list, writes, byName, projects, selection, pickers, menuFor }}
            bulk={!locked}
            menu={menu}
            menuRows={menuRows}
            menuLabel={propertyLabel}
            onMenuClose={() => setMenu(null)}
            dialog={asking ? { draft: { ...draft, folder: list.taskFolder }, onClose: () => onAsk?.(false) } : null}
            onMade={onMade}
            split={split}
          />
        </main>
      </TaskSplit>
    </>
  );
}

/** One of the three unplanning states picked for several tasks: each one's plan write, and what is said. */
const allAnswered = (targets: readonly Row[], state: TaskState): Verdict => ({
  writes: targets.map((r) => ({ kind: "plan", name: r.name, change: { state, week: null } })),
  hint: STATE_LABEL[state],
  said: `${targets.length} tasks: ${STATE_LABEL[state]}`,
});

/** The row in hand's four answers: one click each, and the keyboard reaches the same four. */
function InboxAnswers({ row, onAnswer }: { row: Row; onAnswer(row: Row, which: InboxAnswer): void }) {
  return (
    <span className="dag-tasks__answers" data-dag-task-answers="">
      {INBOX_ANSWERS.map((a) => (
        <Button
          key={a.key}
          variant="quiet"
          size="sm"
          className="dag-tasks__answer"
          data-dag-task-answer={a.key}
          aria-label={`${row.title}: ${a.label.toLowerCase()}`}
          title={a.key === "this-week" ? withKey("This week", "week") : undefined}
          onClick={() => onAnswer(row, a.key)}
        >
          {a.label}
        </Button>
      ))}
    </span>
  );
}

/** The empty place: what it is, one sentence, one action — the one form for an empty state (#665). */
function InboxEmpty({ loaded, empty, locked, onNew }: { loaded: boolean; empty: boolean; locked: boolean; onNew(): void }) {
  const { failed } = useListProblem();
  if (!loaded && failed) return <ListNotRead title="Can't read your tasks" data={{ "data-dag-tasks-failed": "" }} />;
  if (!loaded) return <PageLoading label="Reading the tasks…" className="dag-tasks__loading" />;
  if (!empty) return null;
  return (
    <StateForm
      title="Inbox is empty"
      sentence="A task caught from anywhere waits here until you decide what it is."
      actions={[
        {
          label: "New task",
          variant: "secondary",
          onClick: () => (locked ? refuseLocked() : onNew()),
          data: { "data-dag-inbox-new": "" },
        },
      ]}
      data={{ "data-dag-inbox-empty": "" }}
    />
  );
}
