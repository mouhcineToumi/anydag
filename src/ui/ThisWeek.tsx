import { CalendarCheck, CalendarMinus, CalendarPlus, CalendarX, Plus, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";

import type { BoardTree } from "@/board/useBoard";
import type { Spot } from "@/calendar/menu";
import { planOf, type PlanNow } from "@/note/plan";
import { finished, type TaskState } from "@/note/task";
import { weekHolding } from "@/note/week";
import { refuseLocked } from "@/settings/lock";
import { TASKS_DISPLAY, writePref } from "@/settings/prefs";
import { usePref } from "@/settings/usePref";

import { Button, IconButton } from "./controls";
import { ListRow } from "./ListRow";
import { blankDraft, NewTaskRow, type NewTaskDraft } from "./NewTask";
import { StateForm } from "./StateForm";
import {
  placed,
  propertyLabel,
  propertyMenus,
  propertyRows,
  TaskLayers,
  useListKeys,
  usePageKeys,
  useRowFocus,
  useRowSelection,
  useTaskPickers,
  useTaskRows,
  useTaskWrites,
  type PropertyMenu,
  type Row,
  type TaskWrites,
} from "./taskList";
import { rememberOrder, type TaskTab } from "./taskModel";
import { usePlanNow, weekSpan } from "./TaskPlan";
import { displayPart, newTaskAction, TaskRow, TasksEmpty, TaskTabs, useTaskLists } from "./Tasks";
import { columnRows, orderRow, orderRows } from "./TasksBar";
import { under, type MenuRow } from "./TasksMenu";
import { compareRows, displayOf, displayText, type TaskColumn, type TaskDisplay } from "./taskView";
import type { PageHeader } from "./Toolbar";
import { BAND_LABEL, BANDS, finishedWords, goingWords, todoWaiting, weekBands, weekDone, type Band } from "./weekModel";

/**
 * *This week* (#726, decisions T3.x, T5.0, T5.4 and T6.3 of the design refresh): the first place of
 * the Tasks module, and always a list. Four bands — **Carried over**, only when there is any;
 * **Today**; **Left this week**, whose last row is *Pull from Todo* with how many wait; and **Done
 * this week**, each row saying the day it was finished — under a header that says *5 of 9 done*
 * beside a bar.
 *
 * **Planning is in place, with no mode.** A carried row offers its three answers where its project
 * and priority are, and each writes a line in the task's log; *Pull from Todo* opens Todo beside the
 * week; picking a row for today and putting it back are in the row's menu. Which band a task is in is
 * worked out from its `week:` and `day:` lines and today (`weekModel.ts`), never written.
 */

const ALL_TAGS = { kind: "all" } as const;
/** How long a task just made is tinted where it landed. */
const FRESH_MS = 1600;

type WeekMenu = PropertyMenu | { of: "order"; at: Spot; from?: HTMLElement } | { of: "display"; at: Spot; from?: HTMLElement };

type Answer = "keep" | "backlog" | "cancel";

const ANSWERS: readonly { answer: Answer; label: string }[] = [
  { answer: "keep", label: "Keep" },
  { answer: "backlog", label: "Backlog" },
  { answer: "cancel", label: "Cancel" },
];

/** A band drawn by `TaskRows`: all but *Carried over*, whose rows can take a second line. */
const rowsKey = (band: Band) => `week-${band}`;
const TODO_KEY = "week-todo";

const names = (rows: readonly Row[]) => rows.map((r) => r.name);

/** The week as the page reads it: its bands, what waits in Todo and how much is done. */
function useWeek(list: BoardTree, allRows: readonly Row[], now: PlanNow, display: TaskDisplay) {
  const { today, weekStart } = now;
  const templates = list.templates;
  return useMemo(() => {
    const at = { today, weekStart };
    const compare = compareRows(display.order, display.tie);
    const order = (a: Row, b: Row) => compare(placed(a), placed(b));
    const bands = weekBands(allRows, at, templates, order);
    return {
      week: weekHolding(today, weekStart),
      bands,
      inWeek: BANDS.flatMap((b) => bands[b]),
      waiting: todoWaiting(allRows, at, templates, order),
      /* The header counts the tasks as they are now: a row just checked counts before it moves. */
      count: weekDone(Object.fromEntries(allRows.map((r) => [r.name, r.task])), at, templates),
    };
  }, [allRows, today, weekStart, templates, display.order, display.tie]);
}

type Week = ReturnType<typeof useWeek>;

/** What the row's menu says of its week (T3.1): picked for today or put back, and in or out of the week. */
function planRows(row: Row, week: string, now: PlanNow, plan: TaskWrites["plan"]): MenuRow[] {
  if (finished(row.task.state)) return [];
  const item = (key: string, label: string, Icon: typeof CalendarCheck, change: Parameters<TaskWrites["plan"]>[1]): MenuRow => ({
    key: `week-${key}`,
    label,
    icon: <Icon size={14} strokeWidth={2} aria-hidden="true" />,
    data: { "data-dag-week-menu": key },
    onPick: () => void plan(row, change),
  });
  const today =
    row.task.day === now.today
      ? item("putback", "Put back", CalendarMinus, { day: null })
      : item("today", "Pick for today", CalendarCheck, { day: now.today });
  /* A carried row is kept by its own answer; a pick keeps it too. */
  const planned = !!(row.task.week || row.task.day);
  const inOut = planOf(row.task, now).carried
    ? []
    : [
        planned
          ? item("out", "Out of this week", CalendarX, { week: null })
          : item("bring", "Bring into this week", CalendarPlus, { week }),
      ];
  return [...inOut, today, { kind: "rule", key: "week-rule" }];
}

/** A carried row's three answers (T3.2), where its project and priority are. */
function Answers({ row, onAnswer }: { row: Row; onAnswer(row: Row, answer: Answer): void }) {
  return (
    <span className="dag-week__answers" data-dag-week-answers={row.name}>
      {ANSWERS.map(({ answer, label }) => (
        <Button
          key={answer}
          size="sm"
          aria-label={`${label}: ${row.title}`}
          data-dag-week-answer={answer}
          onClick={() => onAnswer(row, answer)}
        >
          {label}
        </Button>
      ))}
    </span>
  );
}

/** The day a finished row was finished, where its date was. A task whose log says none says none. */
function FinishedSlot({ row, now }: { row: Row; now: PlanNow }) {
  const day = row.place.doneOn;
  const words = day ? finishedWords(day, now) : null;
  return (
    <span className="dag-tasks__slot dag-tasks__slot--date" data-dag-task-slot="date" data-dag-week-finished={day ?? ""}>
      {words ? (
        <span className="dag-task-due" title={words.long}>
          {words.short}
        </span>
      ) : null}
    </span>
  );
}

/** *Pull from Todo*, the last row of *Left this week*, with how many wait. */
function PullRow({ waiting, open, onPull }: { waiting: number; open: boolean; onPull(): void }) {
  return (
    <ListRow
      className="dag-tasks__row dag-week__pull"
      mark={
        <span className="dag-week__pull-mark">
          <Plus size={14} strokeWidth={2} aria-hidden="true" />
        </span>
      }
      name={
        <button
          type="button"
          className="dag-tasks__title dag-listrow__main"
          aria-expanded={open}
          data-dag-week-pull=""
          onClick={onPull}
        >
          Pull from Todo
        </button>
      }
      end={
        <span className="dag-week__waiting dag-voice-fact" data-dag-week-waiting={waiting}>
          {waiting ? `${waiting} waiting` : "None waiting"}
        </span>
      }
    />
  );
}

/** What an empty band says. *Left this week* says nothing: *Pull from Todo* is there. */
const NOTHING: Readonly<Partial<Record<Band, string>>> = {
  today: "Nothing picked for today. A row’s menu picks one.",
  done: "Nothing finished yet.",
};

function BandSection({ band, count, children }: { band: Band; count: number; children: React.ReactNode }) {
  return (
    <section className="dag-tasks__group dag-week__band" data-dag-week-band={band} aria-labelledby={`dag-week-${band}`}>
      <h2 className="dag-tasks__head dag-week__head" id={`dag-week-${band}`}>
        <span>{BAND_LABEL[band]}</span>
        <span className="dag-tasks__n">{count}</span>
      </h2>
      {children}
      {count === 0 && NOTHING[band] ? <p className="dag-week__none dag-voice-fact">{NOTHING[band]}</p> : null}
    </section>
  );
}

/** *5 of 9 done* beside a bar, told by its length; a week with nothing planned says so, with no bar. */
function WeekCount({ done, planned }: { done: number; planned: number }) {
  const words = goingWords({ done, planned });
  return (
    <span className="dag-week__count" data-dag-week-count={`${done}/${planned}`}>
      {planned ? (
        <span
          className="dag-tasks__bar-track dag-week__bar"
          role="progressbar"
          aria-label="Done this week"
          aria-valuemin={0}
          aria-valuemax={planned}
          aria-valuenow={done}
          aria-valuetext={words.count + words.done}
        >
          <span className="dag-tasks__bar-fill" style={{ width: `${(done / planned) * 100}%` }} />
        </span>
      ) : null}
      <span aria-live="polite">
        {words.count}
        <span className="dag-week__done-word">{words.done}</span>
      </span>
    </span>
  );
}

/** Todo beside the week, opened and shut by *Pull from Todo*: the focus goes in, and back to the row. */
function usePull() {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLElement>(null);
  const was = useRef(false);
  useEffect(() => {
    if (open === was.current) return;
    was.current = open;
    const el = open
      ? (box.current?.querySelector<HTMLElement>("[data-dag-task-open]") ??
        box.current?.querySelector<HTMLElement>("[data-dag-week-todo-close]"))
      : document.querySelector<HTMLElement>("[data-dag-week-pull]");
    el?.focus();
  }, [open]);
  return { open, box, toggle: useCallback(() => setOpen((o) => !o), []), close: useCallback(() => setOpen(false), []) };
}

/** Todo beside the week: what is in Todo and planned for no week, the overdue first. */
function TodoColumn({
  box,
  count,
  onClose,
  hidden,
  children,
}: {
  box: RefObject<HTMLElement | null>;
  count: number;
  onClose(): void;
  hidden: Record<string, string>;
  children: React.ReactNode;
}) {
  return (
    <aside
      ref={box}
      className="dag-tasks dag-week__todo"
      aria-label="Todo"
      data-dag-week-todo=""
      data-dag-tasks-scroller=""
      {...hidden}
    >
      <div className="dag-week__todo-head">
        <h2 className="dag-week__todo-title">
          Todo <span className="dag-tasks__n">{count}</span>
        </h2>
        <IconButton size="sm" aria-label="Close Todo" data-dag-week-todo-close="" onClick={onClose}>
          <X size={14} strokeWidth={2} aria-hidden="true" />
        </IconButton>
      </div>
      <p className="dag-week__none dag-voice-fact">
        {count ? "A row’s menu brings it into this week." : "Nothing waits in Todo."}
      </p>
      {count ? <div className="dag-tasks__groups">{children}</div> : null}
    </aside>
  );
}

/** The three answers' writes, and what is said after the two that take a task out of the week. */
function useAnswers(writes: TaskWrites, week: string, then: (row: Row) => void) {
  return (row: Row, answer: Answer) => {
    then(row);
    writes.setSettling(null);
    if (answer === "keep") return void writes.plan(row, { week });
    const wrote = answer === "backlog" ? writes.toBacklog(row) : writes.change(row, { state: "cancelled" });
    const undo =
      answer === "backlog" ? () => void writes.replan(row.name, row.task) : () => writes.onChange(row, { state: row.task.state });
    void wrote.then((got) => {
      if (got) writes.setNotice({ text: `${answer === "backlog" ? "Sent to Backlog" : "Cancelled"}: ${row.title}`, undo });
    });
  };
}

/** Display on *This week*: the order and the columns. The week has no other layout and no other grouping. */
function useWeekDisplay() {
  const raw = usePref(TASKS_DISPLAY);
  const display = useMemo(() => displayOf(raw), [raw]);
  const set = useCallback((next: TaskDisplay) => writePref(TASKS_DISPLAY, displayText(next)), []);
  const column = (c: TaskColumn) =>
    set({ ...display, hidden: display.hidden.includes(c) ? display.hidden.filter((h) => h !== c) : [...display.hidden, c] });
  const rows = (openOrder: () => void): MenuRow[] => [
    orderRow(display.order, openOrder),
    { kind: "rule", key: "r" },
    ...columnRows(display, column),
  ];
  const order = (): MenuRow[] => orderRows(display.order, display.tie, (o, tie) => set({ ...display, order: o, tie }));
  const hidden: Record<string, string> = Object.fromEntries(display.hidden.map((c) => [`data-hide-${c}`, ""]));
  return { display, rows, order, hidden };
}

export function ThisWeekView({
  header,
  list,
  onOpen,
  onTab,
  locked = false,
  asking = false,
  onAsk,
}: {
  /** The page header, which this page hands the module's views, its count, its Display and New task. */
  header: PageHeader;
  list: BoardTree;
  onOpen(name: string): void;
  /** To the whole list, on that tab. */
  onTab(tab: TaskTab): void;
  locked?: boolean;
  /** Whether the New task dialog is up — the header's button opens it, and `C` here. */
  asking?: boolean;
  onAsk(open: boolean): void;
}) {
  const writes = useTaskWrites(list);
  const { allRows, byName, projects } = useTaskRows(list, writes, ALL_TAGS);
  const now = usePlanNow();
  const view = useWeekDisplay();
  const shape: Week = useWeek(list, allRows, now, view.display);
  const { week, bands, waiting, count } = shape;
  const pull = usePull();
  const [menu, setMenu] = useState<WeekMenu | null>(null);
  const page = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const focus = useRowFocus();
  const pickers = useTaskPickers(writes);

  /* A task made here lands in Todo and in this week. */
  const [draft, setDraft] = useState<NewTaskDraft>(() => blankDraft(null, "todo", week));
  const making = { ...draft, folder: list.taskFolder };
  const [fresh, setFresh] = useState<string | null>(null);
  useEffect(() => {
    if (!fresh) return;
    const t = setTimeout(() => setFresh(null), FRESH_MS);
    return () => clearTimeout(t);
  }, [fresh]);
  const onMade = (name: string, open: boolean) => (open ? onOpen(name) : setFresh(name));
  const ask = () => (locked ? refuseLocked() : onAsk(true));

  const shown = useMemo(() => (pull.open ? [...shape.inWeek, ...waiting] : shape.inWeek), [shape.inWeek, waiting, pull.open]);
  const walk = useMemo(() => names(shown), [shown]);
  const selection = useRowSelection(shown, walk, byName, locked);
  const lists = () => [
    ...BANDS.map((b) => ({ key: rowsKey(b), names: names(bands[b]) })),
    { key: TODO_KEY, names: names(waiting) },
  ];
  const focusRow = (name: string | undefined) => focus.focusRow(name, lists());
  /* A row that moved to another band, or left, is a new element: the focus follows it, or what came after it. */
  const [follow, setFollow] = useState<string | null>(null);
  useEffect(() => {
    if (!follow) return;
    focusRow(follow);
    setFollow(null);
  }, [follow]);
  /* Escape: the selection first, then Todo. */
  const letGo = (): boolean => {
    if (selection.selected.size) selection.clear();
    else if (pull.open) pull.close();
    else return false;
    return true;
  };
  const menuFor = propertyMenus(locked, setMenu);
  const onListKey = useListKeys({ walk, locked, selection, writes, focus: focusRow, letGo, menuFor });
  usePageKeys({ field, ask, first: () => focusRow(walk[0]), letGo });
  const total = Object.keys(list.tasks).length;
  /* A vault with no task yet: the caret is where the first one is typed. */
  useEffect(() => {
    if (list.loaded && total === 0 && !locked) field.current?.focus();
  }, [list.loaded, total === 0, locked]);
  /* The order the rows are drawn in, which a task's page steps through ("2 of 13"). */
  useEffect(() => rememberOrder(names(shape.inWeek)), [shape.inWeek]);

  const answer = useAnswers(writes, week, (row) => {
    const i = walk.indexOf(row.name);
    setFollow(walk[i + 1] ?? walk[i - 1] ?? null);
  });
  /* A carried task sent to Backlog by its status menu leaves its week as its own answer does. */
  const setState = (targets: Row[], state: TaskState) => {
    const leaving = state === "backlog" ? targets.filter((r) => planOf(r.task, now).carried) : [];
    for (const r of leaving) void writes.toBacklog(r);
    const rest = targets.filter((r) => !leaving.includes(r));
    if (rest.length) void writes.changeAll(rest, { state });
  };

  const openMenu = (row: Row, at: Spot, of: "status" | "priority" = "status") => {
    if (!locked) setMenu({ of, rows: [row], at });
  };
  const menuRows = (m: WeekMenu): MenuRow[] => {
    if (m.of === "order") return view.order();
    if (m.of === "display") return view.rows(() => setMenu({ of: "order", at: { ...m.at }, from: m.from }));
    const own = propertyRows(m, { writes, projects, relate: pickers.relate, pickDate: pickers.pickDate, setState });
    const one = m.of === "status" && m.rows.length === 1 ? m.rows[0]! : null;
    if (!one) return own;
    /* A pick moves the row between bands, and the focus goes with it. */
    const plan: TaskWrites["plan"] = (row, change) => {
      setFollow(row.name);
      return writes.plan(row, change);
    };
    return [...planRows(one, week, now, plan), ...own];
  };
  const menuLabel = (m: WeekMenu): string => (m.of === "order" ? "Order" : m.of === "display" ? "Display" : propertyLabel(m));

  const draw = (r: Row, band: Band | "todo", style?: CSSProperties) => (
    <TaskRow
      key={r.name}
      style={style}
      row={r}
      chip={r.project}
      onOpen={onOpen}
      onCheck={locked ? undefined : writes.onCheck}
      onMenu={openMenu}
      onPick={locked ? undefined : selection.pick}
      selected={selection.selected.has(r.name)}
      fresh={fresh === r.name}
      planMark={band === "carried"}
      moreTip="More"
      facts={band === "carried" && !locked && !finished(r.task.state) ? <Answers row={r} onAnswer={answer} /> : undefined}
      date={band === "done" ? <FinishedSlot row={r} now={now} /> : undefined}
    />
  );
  const taskRows = useTaskLists(focus, fresh);
  const rowsOf = (key: string, band: Band | "todo", rows: readonly Row[], scroller: RefObject<HTMLElement | null>) =>
    taskRows(key, rows, (r, style) => draw(r, band, style), scroller, {
      "aria-label": band === "todo" ? "Todo" : BAND_LABEL[band],
    });
  const bandRows = (band: Band) =>
    band === "carried" ? (
      <div className="dag-tasks__rows" role="list" aria-label={BAND_LABEL.carried} data-dag-tasks-rows={rowsKey(band)}>
        {bands.carried.map((r) => draw(r, band))}
      </div>
    ) : (
      rowsOf(rowsKey(band), band, bands[band], page)
    );
  const nothing = list.loaded && total > 0 && shape.inWeek.length === 0;

  return (
    <>
      {header({
        views: <TaskTabs tab={null} list={list} onTab={onTab} />,
        /* The week's days are the part that gives way: a header short of room drops them at its second
           fold step (this page's Display holds no folded part), before its title is cut short. */
        others: (
          <span className="dag-week__span dag-voice-fact" data-dag-week-span={week}>
            {weekSpan(week, now.weekStart, " to ")}
          </span>
        ),
        children: list.loaded ? <WeekCount done={count.done} planned={count.planned} /> : null,
        display: displayPart(menu, (el) => setMenu({ of: "display", at: under(el), from: el })),
        action: newTaskAction(locked, onAsk),
      })}
      <main className="dag-week" data-dag-tasks="week" data-dag-week-pulling={pull.open ? "" : undefined}>
        <div className="dag-week__columns" onKeyDown={onListKey} {...focus.within}>
          <div ref={page} className="dag-tasks dag-week__main" data-dag-tasks-scroller="" {...view.hidden}>
            <NewTaskRow draft={making} onDraft={setDraft} projects={projects} locked={locked} field={field} onMade={onMade} />
            <TasksEmpty loaded={list.loaded} total={total} />
            {nothing ? (
              <StateForm
                heading="h2"
                title="Nothing planned this week"
                sentence="Pull a task from Todo, or type one above: it lands in Todo and in this week."
                actions={[{ label: "Pull from Todo", onClick: pull.toggle, data: { "data-dag-week-pull": "" } }]}
                data={{ "data-dag-week-empty": "" }}
                className="dag-tasks__none"
              />
            ) : list.loaded && total > 0 ? (
              <div className="dag-tasks__groups">
                {BANDS.filter((b) => b !== "carried" || bands.carried.length).map((b) => (
                  <BandSection key={b} band={b} count={bands[b].length}>
                    {bandRows(b)}
                    {b === "left" ? <PullRow waiting={waiting.length} open={pull.open} onPull={pull.toggle} /> : null}
                  </BandSection>
                ))}
              </div>
            ) : null}
          </div>
          {pull.open ? (
            <TodoColumn box={pull.box} count={waiting.length} onClose={pull.close} hidden={view.hidden}>
              {rowsOf(TODO_KEY, "todo", waiting, pull.box)}
            </TodoColumn>
          ) : null}
        </div>
        <TaskLayers
          list={list}
          writes={writes}
          byName={byName}
          projects={projects}
          selection={selection}
          bulk={!locked}
          menu={menu}
          menuRows={menuRows}
          menuLabel={menuLabel}
          onMenuClose={() => setMenu(null)}
          pickers={pickers}
          menuFor={menuFor}
          dialog={asking ? { draft: making, onClose: () => onAsk(false) } : null}
          onMade={onMade}
        />
      </main>
    </>
  );
}
