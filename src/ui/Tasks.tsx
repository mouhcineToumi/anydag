import { ChevronDown, FileText, MoreHorizontal, Plus, Search } from "lucide-react";
import { worked } from "@/note/handoff";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type HTMLAttributes,
  type MutableRefObject,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type RefObject,
} from "react";

import type { BoardTree } from "@/board/useBoard";
import type { Spot } from "@/calendar/menu";
import {
  numberText,
  overdue,
  PRIORITY_LABEL,
  TASKS_FOLDER_DEFAULT,
  today,
  finished,
  landingOf,
  type Priority,
  type Task,
  type TaskState,
} from "@/note/task";
import { hasWords, missingProject, wordsOf } from "@/note/keptview";
import { refuseLocked } from "@/settings/lock";

import { Button, IconButton } from "./controls";
import { FilterPopover } from "./HeaderPopover";
import { ListRow } from "./ListRow";
import { ListNotRead, useListProblem } from "./ListProblem";
import { PageLoading, StateForm } from "./StateForm";
import { ProjectChip } from "./ProjectBar";
import { TagChips, TagSelect } from "./tags/TagFilter";
import {
  displayRows,
  filterFieldRows,
  filterValueRows,
  FilterChip,
  layoutRows,
  orderRow,
  orderRows,
  filterValue,
} from "./TasksBar";
import { TaskBoard, type Into } from "./TaskBoard";
import type { ColumnFolds } from "./taskColumns";
import { pickOnClick, RelationWords } from "./taskFacts";
import { DueLabel, PriorityMark, StatusButton } from "./TaskGlyph";
import { PlanMark, usePlanNow } from "./TaskPlan";
import { displayPart, LineButton, newTaskAction } from "./taskHeader";
import { NO_SPLIT, TaskSplit, type Split } from "./TaskBeside";
import { countLine, needsYou, waitingOn, type Counted } from "./taskModel";
import type { TasksLayout } from "./taskLayout";
import { useTaskBoard, type FollowedMenu } from "./useTaskBoard";
import {
  leaf,
  placed,
  propertyLabel,
  propertyRows,
  TaskLayers,
  usePageKeys,
  useRowFocus,
  useTaskPickers,
  useTaskRows,
  useTaskWrites,
  type Placed,
  type Row,
} from "./taskList";
import { withKey } from "./taskKeys";
import {
  compareRows,
  FILTER_LABEL,
  FOLDED_STATES,
  filtersInUse,
  groupRows,
  NO_FILTERS,
  passes,
  toggleFilter,
  valueCounts,
  type FilterField,
  type OrderSpec,
  type RowGroup,
  type TaskColumn,
  type TaskDisplay,
  type TaskFilters,
} from "./taskView";
import { under, type MenuRow } from "./TasksMenu";
import type { PageHeader } from "./Toolbar";
import { blankDraft, NewTaskRow, type NewTaskDraft } from "./NewTask";
import { middle } from "./tabs/intent";
import type { PlaceView } from "./viewMemory";
import { drawn, offsetsOf, windowFor, type Window } from "./virtual";

/**
 * The Tasks page's whole list: every note that is a task, as a list or as a board. *This week*, the
 * module's first place, is `ThisWeek.tsx` (#726); what the two share is `taskList.tsx`.
 *
 * **The board is the same tasks in the other layout** (#732, `TaskBoard.tsx`): the same Filter, the
 * same writes, the same keys on a card as on a row, and a card dropped on a column is the state
 * change the menu makes, with an Undo.
 *
 * A task is a note whose frontmatter has a `status:`, so nothing here is a copy of anything: the
 * rows are `/__board/list`'s `tasks` and `titles`, kept current by the change feed, and every change
 * made here is one `POST /__board/task` — the status and due lines of that file and nothing else.
 * A change shows at once and is let go of when the list agrees, or put back if the write was
 * refused; the file is the truth and this page is one round trip behind it, like the sidebar.
 *
 * **The status mark is the row's checkbox** (#311): one click marks a task done, or a done one to do
 * again, and the row stays where it was — done, its name quiet — until the toast that says so goes, so a
 * mis-click is undone where it happened. The three statuses are in the row's menu.
 */

/** How long a task just made is tinted where it landed. */
const FRESH_MS = 1600;

const NO_FOLDS: ColumnFolds = {};

/** The one project a filter shows, which is where a new task goes; not one a kept view names and no note is (#731). */
function oneProject({ project }: TaskFilters): string | null {
  const [one, ...more] = project;
  return one && !more.length && missingProject(one) === undefined ? one : null;
}

/**
 * The Display menu (#668): List or Board, the order, and on the list the groups and the columns. The
 * board has no grouping: its columns are its grouping.
 */
function displayMenuRows(
  layout: TasksLayout,
  onLayout: (next: TasksLayout) => void,
  order: OrderSpec,
  openOrder: () => void,
  display: TaskDisplay,
  setDisplay: (next: TaskDisplay) => void,
): MenuRow[] {
  const head: MenuRow[] = [...layoutRows(layout, onLayout), { kind: "rule", key: "r-order" }, orderRow(order, openOrder)];
  if (layout !== "list") return head;
  const column = (c: TaskColumn) =>
    setDisplay({
      ...display,
      hidden: display.hidden.includes(c) ? display.hidden.filter((h) => h !== c) : [...display.hidden, c],
    });
  return [
    ...head,
    { kind: "rule", key: "r-display" },
    ...displayRows(display, (group) => setDisplay({ ...display, group }), column),
  ];
}

/**
/** Where a task typed in goes (#719): the vault's tasks folder, with the tag and the project the page shows. */
function intoOf(project: string | null | undefined, list: BoardTree, tag: string | undefined): Into {
  const called = project ? (list.titles[project] ?? leaf(project)) : undefined;
  return { folder: list.taskFolder ?? TASKS_FOLDER_DEFAULT, tag, project: called };
}

/** What a menu on the page is for: one property of some tasks, the filter, or how the list is drawn. */
type MenuFor =
  | FollowedMenu
  | { of: "filter"; at: Spot }
  | { of: "filter-values"; field: FilterField; at: Spot }
  | { of: "order" | "display"; at: Spot; from?: HTMLElement };

export function TasksView({
  header,
  list,
  view,
  folds = NO_FOLDS,
  onFolds = () => {},
  onOpen,
  locked = false,
  asking = false,
  onAsk,
  split = NO_SPLIT,
  filterAct,
  notice,
}: {
  /** The page header, which this page hands its Filter, its Display and New task (#668). */
  header: PageHeader;
  /** The task open beside the list (#727), and what the split does with the list's keys. */
  split?: Split;
  list: BoardTree;
  /** What the place shows and how (`viewMemory.ts`): its own, remembered, or a kept view's (#731). */
  view: PlaceView;
  /** The board's columns folded or opened by hand in this place (#732). */
  folds?: ColumnFolds;
  onFolds?(next: ColumnFolds): void;
  onOpen(name: string): void;
  /** Read only: a status is shown and not pressed, a card is opened and not dragged, and no task is made here. */
  locked?: boolean;
  /** Whether the New task dialog is up — the top bar's button opens it, and `C` here. */
  asking?: boolean;
  onAsk?(open: boolean): void;
  /** One more button in the Filter card: *Keep view…* (#731). */
  filterAct?: ReactNode;
  /** A line over the list: what a kept view says once it is changed. */
  notice?: ReactNode;
}) {
  const writes = useTaskWrites(list);
  const { words: words_, setWords, filters, setFilters: changeFilters, display, setDisplay } = view;
  const { layout, setLayout: onLayout, tag: tagFilter, setTag: onTagFilter } = view;
  const [menu, setMenu] = useState<MenuFor | null>(null);
  /* Which groups are folded against their default: Done and Cancelled start shut, the rest open. */
  const [flipped, setFlipped] = useState<ReadonlySet<string>>(() => new Set());
  /* The task the New task row is making, and the one just made, tinted where it landed. */
  const [draft, setDraft] = useState<NewTaskDraft>(() => blankDraft(oneProject(filters)));
  const [fresh, setFresh] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  /* The page's scroller, which a long list draws the rows in view of (`TaskRows`). */
  const page = useRef<HTMLElement>(null);
  const focus = useRowFocus();
  const pickers = useTaskPickers(writes);
  /* A project filter on one project is where a new task goes, until the person picks another. */
  const scopedProject = oneProject(filters);
  useEffect(
    () =>
      setDraft((d) => ({
        ...d,
        project: scopedProject,
        state: landingOf(scopedProject ? { project: scopedProject } : {}).state,
      })),
    [scopedProject],
  );
  /* So is a tag filter: a task made while one tag is showing carries it, and stays in view. */
  const shownTag = tagFilter.kind === "tag" ? tagFilter.name : null;
  useEffect(() => setDraft((d) => ({ ...d, tags: shownTag ? [shownTag] : undefined })), [shownTag]);
  /* Made in the vault's tasks folder when it is in no project (#716). */
  useEffect(() => setDraft((d) => ({ ...d, folder: list.taskFolder })), [list.taskFolder]);
  useEffect(() => {
    if (!fresh) return;
    const t = setTimeout(() => setFresh(null), FRESH_MS);
    return () => clearTimeout(t);
  }, [fresh]);

  /* Every task the tag filter keeps, before the filter and the words: what the count counts from. */
  const { allRows, byName, projects } = useTaskRows(list, writes, tagFilter);
  const taskNames = useMemo(() => Object.keys(list.tasks), [list.tasks]);

  const words = useMemo(() => wordsOf(words_), [words_]);
  const matches = useCallback((r: Row) => hasWords(words, r), [words]);
  const now = today();
  const rows = useMemo(
    () => allRows.filter((r) => matches(r) && passes(filters, placed(r), now)),
    [allRows, matches, filters, now],
  );
  const inUse = filtersInUse(filters);
  const filtered = words.length > 0 || inUse.length > 0;

  /* All tasks' order and its headings: Done and Cancelled fold under a heading that says their count. */
  const order = display.order;
  const then = display.tie;
  const groups = useMemo(() => {
    const all = groupRows(rows.map(placed), display.group, compareRows(order, then), now);
    /* An empty group is where its `+` is, so it stays — unless the filter on the same field leaves it out. */
    const field = display.group === "status" || display.group === "priority" ? display.group : null;
    const kept = field ? (filters[field] as string[]) : [];
    return kept.length ? all.filter((g) => kept.includes(g.key)) : all;
  }, [rows, display.group, order, then, now, filters]);
  /* One group with nothing to tell it from another — no grouping — has no heading. */
  const flat = display.group === "none";
  const groupId = (key: string) => `${display.group}:${key}`;
  /* All tasks folds the finished two to a heading that says how many they hold (#723, T5.0). */
  const foldsFirst = (key: string) => display.group === "status" && !flat && FOLDED_STATES.includes(key as TaskState);
  const isOpen = (key: string) => foldsFirst(key) === flipped.has(groupId(key));
  const toggleGroup = (key: string) =>
    setFlipped((had) => {
      const out = new Set(had);
      if (out.has(groupId(key))) out.delete(groupId(key));
      else out.add(groupId(key));
      return out;
    });
  const openMenu = useCallback(
    (row: Row, at: Spot, of: "status" | "priority" = "status") => {
      if (!locked) setMenu({ of, rows: [row], at });
    },
    [locked],
  );
  const counted = useMemo(() => {
    const shown = rows;
    return { all: allRows.length, shown: shown.length, late: shown.filter((r) => overdue(r.task)).length };
  }, [rows, allRows]);
  const total = Object.keys(list.tasks).length;
  const into = intoOf(scopedProject, list, shownTag ?? undefined);
  /* A row names its project, unless the page is already showing only that project's. */
  const chip = (r: Row) => (r.project && scopedProject !== r.project.name ? r.project : undefined);
  const live = locked ? undefined : writes.onCheck;

  const onMade = useCallback(
    (name: string, open: boolean) => {
      if (open) return onOpen(name);
      setFresh(name);
    },
    [onOpen],
  );
  /* The New task row is the list's, on the tabs a new task lands on. */
  const newRow = layout === "list";
  /* A group's `+`: the New task row, with that group's value already chosen. */
  const addTo = useCallback((preset: Partial<NewTaskDraft>) => {
    setDraft((d) => ({ ...d, ...preset }));
    requestAnimationFrame(() => field.current?.focus());
  }, []);
  const ask = useCallback(() => {
    if (locked) return void refuseLocked();
    onAsk?.(true);
  }, [locked, onAsk]);

  /* The lists as they are drawn, for a row asked for before it is. */
  const lists = () =>
    flat
      ? [{ key: "all", names: groups.flatMap((g) => g.rows.map((p) => p.row.name)) }]
      : groups.map((g) => ({ key: g.key || "none", names: g.rows.map((p) => p.row.name) }));
  /* Escape with nothing selected: the filter and the words. A task beside the list is let go next,
     by the split: a filter — a kept view's, say — outlives it. */
  const letGoOfFilter = (): boolean => {
    if (!filtered || split.beside) return false;
    setWords("");
    changeFilters(NO_FILTERS);
    return true;
  };
  /* The rows the keys walk: the open groups', in the order they are drawn. */
  const listWalk = useMemo(
    () => groups.filter((g) => flat || isOpen(g.key)).flatMap((g) => g.rows.map((p) => p.row.name)),
    [groups, flat, flipped, display.group],
  );
  const listOrder = useMemo(() => groups.flatMap((g) => g.rows.map((p) => p.row.name)), [groups]);
  /* The list and the board, which share the selection, the keys and the focus (`useTaskBoard.ts`). */
  const board = useTaskBoard({
    layout,
    onLayout,
    folds,
    onFolds,
    locked,
    rows,
    listRows: rows,
    listWalk,
    listOrder,
    byName,
    order,
    tie: then,
    writes,
    focus,
    lists,
    unfold: (name) => {
      const group = groups.find((g) => g.rows.some((p) => p.row.name === name));
      if (!group || flat || isOpen(group.key)) return false;
      toggleGroup(group.key);
      return true;
    },
    letGoOf: letGoOfFilter,
    project: scopedProject,
    into,
    fresh,
    onOpen,
    openMenu,
    showMenu: setMenu,
    shutMenu: () => setMenu(null),
  });
  const { selection, menuFor } = board;
  const { selected, pick } = selection;
  usePageKeys({
    field: newRow ? field : undefined,
    ask,
    add: board.add,
    first: () => board.focusRow(board.walk()[0]),
    letGo: board.letGo,
  });
  /* A vault with no task yet: the caret is where the first one is typed. */
  useEffect(() => {
    if (total === 0 && newRow && !locked) field.current?.focus();
  }, [total === 0, newRow, locked]);

  const at = (el: HTMLElement): Spot => under(el);
  const menuRows = (m: MenuFor): MenuRow[] => {
    switch (m.of) {
      case "filter":
        return filterFieldRows(filters, (f) => setMenu({ of: "filter-values", field: f, at: { ...m.at } }));
      case "filter-values":
        return filterValueRows(
          m.field,
          filters,
          valueCounts(allRows.filter(matches).map(placed), filters, m.field, now),
          projects,
          (v) => changeFilters(toggleFilter(filters, m.field, v)),
        );
      case "order":
        return orderRows(order, then, (o, t) => setDisplay({ ...display, order: o, tie: t }));
      case "display":
        return displayMenuRows(
          layout,
          (next) => board.switchLayout(next, m.from),
          order,
          () => setMenu({ of: "order", at: { ...m.at }, from: m.from }),
          display,
          setDisplay,
        );
      default:
        return propertyRows(m, {
          writes,
          projects,
          relate: pickers.relate,
          pickDate: pickers.pickDate,
          hand: pickers.handing,
          setState: board.setState,
          picked: () => board.follow(m.follow),
        });
    }
  };
  const menuLabel = (m: MenuFor): string => {
    switch (m.of) {
      case "filter":
        return "Filter by";
      case "filter-values":
        return `Filter: ${FILTER_LABEL[m.field]}`;
      case "order":
        return "Order";
      case "display":
        return "Display";
      default:
        return propertyLabel(m);
    }
  };
  /* What a group's `+` makes: a task with that group's value. A group with no single value has none. */
  const preset = (g: RowGroup<Placed>): Partial<NewTaskDraft> | null => {
    switch (g.by) {
      case "status":
        return { state: g.key as TaskState };
      case "priority":
        return { priority: g.key === "none" ? null : (g.key as Priority) };
      case "project":
        return { project: g.key || null };
      case "due":
        return g.key === "today" ? { due: now } : null;
      case "none":
        return null;
    }
  };
  const drawRow = (r: Row, style?: CSSProperties) => (
    <TaskRow
      key={r.name}
      style={style}
      row={r}
      chip={chip(r)}
      onOpen={onOpen}
      onCheck={live}
      onMenu={openMenu}
      onPick={locked ? undefined : pick}
      selected={selected.has(r.name)}
      current={split.beside === r.name}
      fresh={fresh === r.name}
    />
  );
  const hidden = Object.fromEntries(display.hidden.map((c) => [`data-hide-${c}`, ""]));
  const taskRows = useTaskLists(focus, fresh);
  const rowsOf = (key: string, rows: readonly Row[], attrs: ListAttrs) => taskRows(key, rows, drawRow, page, attrs);

  /* What stands over the page acts on the same tasks in either layout. */
  const held = { list, writes, byName, projects, selection, pickers, menuFor, onMade };
  /* Filters in force, said on the Filter button: the field, the chips and the tag are inside it. */
  const narrowing = inUse.length + (words.length ? 1 : 0) + (tagFilter.kind === "all" ? 0 : 1);
  return (
    <>
      {header({
        children: (
          <>
            <span className="dag-tasks__count" data-dag-tasks-count="" aria-live="polite">
              {tasksCount(list.loaded, total, counted, filtered)}
            </span>
            <FilterPopover held={narrowing} hook={{ button: "data-dag-tasks-filters", card: "data-dag-tasks-filters-card" }}>
              <label className="dag-tasks__find">
                <Search size={14} strokeWidth={2} aria-hidden="true" />
                <input
                  className="dag-tasks__filter"
                  type="search"
                  placeholder="Filter tasks"
                  aria-label="Filter tasks"
                  value={words_}
                  data-dag-tasks-filter=""
                  onChange={(e) => setWords(e.target.value)}
                  onKeyDown={(e) => {
                    /* Words first: Escape empties the field, and the next one shuts the card. */
                    if (e.key === "Escape" && words_) {
                      e.preventDefault();
                      e.stopPropagation();
                      setWords("");
                    }
                  }}
                />
              </label>
              {inUse.length ? (
                <div className="dag-tasks__chips">
                  {inUse.map((f) => (
                    <FilterChip
                      key={f}
                      field={f}
                      filters={filters}
                      projects={projects}
                      onOpen={(el) => setMenu({ of: "filter-values", field: f, at: at(el) })}
                      onClear={() => changeFilters({ ...filters, [f]: [] })}
                    />
                  ))}
                </div>
              ) : null}
              <div className="dag-tasks__filter-acts">
                <LineButton
                  kind="filter"
                  label="Add a filter"
                  expanded={menu?.of === "filter"}
                  onOpen={(el) => setMenu({ of: "filter", at: at(el) })}
                />
                {inUse.length >= 2 ? (
                  <Button variant="quiet" size="sm" data-dag-tasks-clear-all="" onClick={() => changeFilters(NO_FILTERS)}>
                    Clear all
                  </Button>
                ) : null}
                {filterAct}
              </div>
              <TagSelect
                list={list}
                names={taskNames}
                filter={tagFilter}
                onFilter={onTagFilter}
                label="Show the tasks tagged"
                hook={{ "data-dag-tasks-tag": "" }}
              />
            </FilterPopover>
          </>
        ),
        display: displayPart(menu, (el) => setMenu({ of: "display", at: at(el), from: el })),
        action: newTaskAction(locked, onAsk),
      })}
      <TaskSplit {...split}>
        <main
          ref={page}
          className="dag-tasks"
          data-dag-tasks={layout}
          data-dag-tasks-grouped={layout === "list" ? display.group : undefined}
          data-dag-tasks-scroller=""
          {...hidden}
        >
          {notice}
          {newRow ? (
            <NewTaskRow draft={draft} onDraft={setDraft} projects={projects} locked={locked} field={field} onMade={onMade} />
          ) : null}
          <TasksEmpty loaded={list.loaded} total={total} layout={layout} />
          {layout === "board" ? (
            <TaskBoard {...board.boardProps} chip={chip} />
          ) : total > 0 && rows.length === 0 && allRows.length > 0 ? (
            <NoMatch
              words={words_}
              onClear={() => {
                setWords("");
                changeFilters(NO_FILTERS);
              }}
            />
          ) : (
            <div className="dag-tasks__groups" {...board.listProps}>
              {flat
                ? rowsOf(
                    "all",
                    groups.flatMap((g) => g.rows.map((p) => p.row)),
                    { "aria-label": groups[0]?.label ?? "Tasks", "data-dag-tasks-group": groups[0]?.key || "none" },
                  )
                : groups.map((g) => {
                    const p = locked ? null : preset(g);
                    const { mark } = g.by === "none" ? { mark: null } : filterValue(g.by, g.key, projects);
                    return (
                      <Group
                        key={g.key || "none"}
                        id={g.key || "none"}
                        label={g.label}
                        mark={mark}
                        count={g.rows.length}
                        open={isOpen(g.key)}
                        onToggle={() => toggleGroup(g.key)}
                        onAdd={p ? () => addTo(p) : undefined}
                      >
                        {rowsOf(
                          g.key || "none",
                          g.rows.map((x) => x.row),
                          {},
                        )}
                      </Group>
                    );
                  })}
            </div>
          )}
          <TaskLayers
            {...held}
            /* The selection's bar is the board's too (#732). */
            bulk={!locked}
            menu={menu}
            menuRows={menuRows}
            menuLabel={menuLabel}
            onMenuClose={() => setMenu(null)}
            dialog={asking ? { draft, onClose: () => onAsk?.(false) } : null}
            onMade={onMade}
            split={split}
          />
        </main>
      </TaskSplit>
    </>
  );
}

/** The bar's count: nothing while the list is read, then the line the filter makes. */
function tasksCount(loaded: boolean, total: number, counted: Counted, filtered: boolean): string | null {
  if (!loaded) return null;
  if (total === 0) return "0 tasks";
  return countLine(counted, filtered);
}

/** A vault with no task yet, a list still being read (#665), or one that could not be read (#851). */
export function TasksEmpty({ loaded, total, layout = "list" }: { loaded: boolean; total: number; layout?: TasksLayout }) {
  const { failed } = useListProblem();
  if (!loaded && failed) return <ListNotRead title="Can't read your tasks" data={{ "data-dag-tasks-failed": "" }} />;
  if (!loaded) return <PageLoading label="Reading the tasks…" className="dag-tasks__loading" />;
  if (total !== 0) return null;
  return (
    <StateForm
      title="No tasks yet"
      sentence={
        <>
          A task is a note with a status:{" "}
          {layout === "board" ? (
            <>
              press <kbd className="dag-tasks-kbd">N</kbd> to type a title
            </>
          ) : (
            "type a title above and press Enter"
          )}
          , or press <kbd className="dag-tasks-kbd">C</kbd> for one with a description; any note becomes one with Turn into a task
          on its own page.
        </>
      }
      data={{ "data-dag-tasks-empty": "" }}
    />
  );
}

function NoMatch({ words, onClear }: { words: string; onClear(): void }) {
  return (
    <StateForm
      heading="h2"
      title={words.trim() ? `No task matches “${words.trim()}”` : "No task matches the filter"}
      sentence={<>The filter reads titles, folders and projects. Done and cancelled tasks are folded under their headings.</>}
      actions={[{ label: "Clear the filter", onClick: onClear, data: { "data-dag-tasks-clear-filter": "" } }]}
      data={{ "data-dag-tasks-none": "" }}
      className="dag-tasks__none"
    />
  );
}

/** The date slot: *Waiting for you* for work that came back, else the date, *Overdue* in words once late. */
function DateSlot({ task }: { task: Task }) {
  return (
    <span className="dag-tasks__slot dag-tasks__slot--date" data-dag-task-slot="date">
      {waitingOn(task) ? (
        <span className="dag-tasks__waiting" data-dag-task-waiting="">
          Waiting for you
        </span>
      ) : (
        <DueLabel task={task} said />
      )}
    </span>
  );
}

/**
 * The priority slot: the priority's menu, its four bars and its word, or the empty bars only under
 * the pointer when it has none; read-only while the app is locked (`onMenu` absent).
 */
function PrioritySlot({ row: r, onMenu }: { row: Row; onMenu?(row: Row, at: Spot, of?: "status" | "priority"): void }) {
  const priority = r.task.priority;
  const words = priority ? PRIORITY_LABEL[priority] : null;
  return (
    <span className="dag-tasks__slot dag-tasks__slot--priority" data-dag-task-slot="priority">
      {onMenu ? (
        <button
          type="button"
          className="dag-tasks__pri"
          data-dag-task-priority={priority ?? "none"}
          aria-label={`${r.title}: priority, ${words ? words.toLowerCase() : "none"}`}
          aria-haspopup="menu"
          title={withKey(words ? `Priority: ${words}` : "Set a priority", "priority")}
          onClick={(e) => onMenu(r, under(e.currentTarget), "priority")}
        >
          <PriorityMark priority={priority} size={14} />
          {words ? <span>{words}</span> : null}
        </button>
      ) : priority ? (
        <span className="dag-tasks__pri" data-dag-task-priority={priority} title={`Priority: ${words}`}>
          <PriorityMark priority={priority} size={14} />
          <span>{words}</span>
        </span>
      ) : null}
    </span>
  );
}

/**
 * One task on the list (#723, decisions T5.0 and T5.1 of the design refresh): its **state mark** (the
 * control that finishes it), its **number**, its **title** (which opens it) with what it holds after
 * it — a parent's count of its sub-tasks and *Blocked by #29* (#718), the check items ticked, its tags
 * and what its week and day say (#720) — then
 * **three slots at the right that keep their place, filled or empty**: project, priority, date. Each
 * slot is a fixed width, so every date starts at the same x down the list, and an empty one leaves
 * its room. Under 720px a row keeps its mark, number, title and date (`chrome/12-tasks.css`, the
 * container query on `.dag-tasks`); Display can switch the project and priority slots off, which
 * takes the slot from every row.
 *
 * **Heavy means needs you**: an overdue task says *Overdue, Tue 1 Dec*, and a task In review says
 * *Waiting for you*, in its date slot, and nothing else in the row is heavy (`needs`, which weighs
 * the row's end and not its name).
 */
export function TaskRow({
  style,
  row: r,
  chip,
  onOpen,
  onCheck,
  onMenu,
  onPick,
  selected = false,
  current = false,
  fresh = false,
  planMark = true,
  facts,
  date,
  moreTip = "Status",
}: {
  /** Where a long list places it (`TaskRows`). */
  style?: CSSProperties;
  row: Row;
  chip: Row["project"];
  onOpen(name: string): void;
  /** Absent while the app is locked. */
  onCheck?(row: Row, to: TaskState): void;
  onMenu(row: Row, at: Spot, of?: "status" | "priority"): void;
  /** Ctrl/Cmd- or Shift-click: into the selection or out of it. Absent while the app is locked. */
  onPick?(name: string, range: boolean): void;
  selected?: boolean;
  /** The task open beside the list (#727): the row says so, with `aria-current`. */
  current?: boolean;
  /** Just made here: tinted for a moment, and brought into view. */
  fresh?: boolean;
  /** Whether the row says what its week and day say (#720); not where its band says it (#726). */
  planMark?: boolean;
  /** Drawn where the project and priority slots are: a carried row's answers (#726). */
  facts?: ReactNode;
  /** Drawn where the date slot is: the day a finished row was finished (#726). */
  date?: ReactNode;
  /** What the row's `⋯` opens, in a word. */
  moreTip?: string;
}) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (fresh) ref.current?.scrollIntoView({ block: "nearest" });
  }, [fresh]);
  const items = r.task.items;
  const now = usePlanNow();
  return (
    <ListRow
      rowRef={ref}
      style={style}
      className="dag-tasks__row"
      role="listitem"
      data-dag-task-row={r.name}
      data-fresh={fresh ? "" : undefined}
      selected={selected}
      current={current}
      needs={needsYou(r.task)}
      done={finished(r.task.state)}
      onClickCapture={pickOnClick(r.name, onPick)}
      onContextMenu={(e: ReactMouseEvent) => {
        if (!onCheck) return;
        e.preventDefault();
        onMenu(r, { x: e.clientX, y: e.clientY });
      }}
      mark={
        <>
          <StatusButton
            state={r.task.state}
            label={r.title}
            turning={worked(r.task)}
            onState={onCheck ? (next) => onCheck(r, next) : undefined}
          />
          {/* The number has its own width, filled or not, so the titles start together. */}
          <span className="dag-tasks__num" data-dag-task-number={r.task.number ?? ""}>
            {r.task.number ? numberText(r.task.number) : null}
          </span>
        </>
      }
      name={
        <>
          <button
            type="button"
            className="dag-tasks__title dag-listrow__main"
            data-dag-task-open={r.name}
            title={r.name}
            onClick={() => onOpen(r.name)}
            onAuxClick={middle(() => onOpen(r.name))}
          >
            {r.title}
          </button>
          {/* What the other tasks say of it, right after its title (#718): a parent's count of its
              sub-tasks (*1 of 2*) and *Blocked by #29*; then its check items ticked of all. */}
          <RelationWords related={r.related} />
          {items ? (
            <span
              className="dag-tasks__sub dag-tasks__items dag-voice-fact"
              data-dag-task-items={`${items.done}/${items.total}`}
              title={`${items.done} of ${items.total} check items ticked`}
            >
              {items.done}/{items.total}
            </span>
          ) : null}
          {r.task.body ? (
            <span className="dag-tasks__page" data-dag-task-page="" title="Has a description">
              <FileText size={14} strokeWidth={2} aria-hidden="true" />
            </span>
          ) : null}
          <TagChips tags={r.tags} />
          {planMark ? <PlanMark task={r.task} now={now} /> : null}
        </>
      }
      facts={
        facts ?? (
          <>
            <span className="dag-tasks__slot dag-tasks__slot--project" data-dag-task-slot="project">
              {chip ? <ProjectChip project={chip.project} title={chip.title} /> : null}
            </span>
            <PrioritySlot row={r} onMenu={onCheck ? onMenu : undefined} />
          </>
        )
      }
      end={
        <>
          {date ?? <DateSlot task={r.task} />}
          <span className="dag-tasks__more">
            {onCheck ? (
              <IconButton
                size="sm"
                aria-label={`${r.title}: more`}
                tip={moreTip}
                data-dag-task-more={r.name}
                onClick={(e) => onMenu(r, under(e.currentTarget))}
              >
                <MoreHorizontal size={14} strokeWidth={2} aria-hidden="true" />
              </IconButton>
            ) : null}
          </span>
        </>
      }
    />
  );
}

/** Above this many rows a list draws only those in view and a margin (#267); up to it, every one. */
const DRAW_ALL = 100;

/**
 * A list of task rows — a group's, or the whole list's when it is not grouped. **A long one draws
 * only the rows in view of the page's scroller, and a margin** (`virtual.ts`, as the sidebar and the
 * search do): two thousand tasks were 73,000 elements and nearly a second before the first row
 * showed. Every row is one height, measured off a drawn one, and placed by its offset, so a row
 * kept drawn out of view — the one the focus is on, one just made — stays where it is. The keys
 * walk the rows by name and scroll to one that is not drawn (`focusRow`), which is focused here once
 * it is.
 */
function TaskRows({
  rows,
  draw,
  scroller,
  height,
  onHeight,
  keep,
  want,
  ...attrs
}: {
  rows: readonly Row[];
  draw(r: Row, style?: CSSProperties): ReactNode;
  scroller: RefObject<HTMLElement | null>;
  height: number;
  onHeight(h: number): void;
  keep: ReadonlySet<string>;
  want: MutableRefObject<string | null>;
} & HTMLAttributes<HTMLDivElement>) {
  const box = useRef<HTMLDivElement>(null);
  const many = rows.length > DRAW_ALL;
  const offsets = useMemo(
    () => (many ? offsetsOf(new Array<number>(rows.length).fill(height)) : null),
    [many, rows.length, height],
  );
  const [view, setView] = useState<Window | null>(null);
  const sync = useCallback(() => {
    const page = scroller.current;
    const list = box.current;
    if (!page || !list || !offsets) return;
    const top = page.getBoundingClientRect().top - list.getBoundingClientRect().top;
    setView((prev) => windowFor(offsets, top, page.clientHeight, prev));
  }, [scroller, offsets]);
  useLayoutEffect(sync, [sync]);
  useEffect(() => {
    const page = scroller.current;
    if (!page || !many) return;
    page.addEventListener("scroll", sync, { passive: true });
    const watch = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(sync);
    watch?.observe(page);
    return () => {
      page.removeEventListener("scroll", sync);
      watch?.disconnect();
    };
  }, [scroller, sync, many]);
  useLayoutEffect(() => {
    const list = box.current;
    if (!list) return;
    const h = list.querySelector("[data-dag-task-row]")?.getBoundingClientRect().height;
    if (h && h !== height) onHeight(h);
    const name = want.current;
    const el = name ? list.querySelector<HTMLElement>(`[data-dag-task-open="${CSS.escape(name)}"]`) : null;
    if (el) {
      want.current = null;
      el.focus({ preventScroll: true });
    }
  });
  if (!offsets)
    return (
      <div ref={box} className="dag-tasks__rows" role="list" {...attrs}>
        {rows.map((r) => draw(r))}
      </div>
    );
  const pins = rows.flatMap((r, i) => (keep.has(r.name) ? [i] : []));
  const shown = drawn(view ?? windowFor(offsets, 0, window.innerHeight), rows.length, pins);
  return (
    <div
      ref={box}
      className="dag-tasks__rows"
      role="list"
      style={{ position: "relative", height: offsets[rows.length] }}
      {...attrs}
    >
      {shown.map((i) => draw(rows[i]!, { position: "absolute", top: offsets[i], left: 0, right: 0 }))}
    </div>
  );
}

/** What a list of rows is given besides its rows: its role's name and its hooks. */
type ListAttrs = HTMLAttributes<HTMLDivElement> & Record<`data-${string}`, string>;

/**
 * A page's lists of task rows, each drawn by `TaskRows` with the one row height and focus the page
 * keeps (`useRowFocus`). A long list draws these wherever it is scrolled: the focused row, and one
 * just made, which is scrolled to.
 */
export function useTaskLists(focus: ReturnType<typeof useRowFocus>, fresh: string | null) {
  const keep = useMemo(() => new Set([focus.focused, fresh].filter((n): n is string => !!n)), [focus.focused, fresh]);
  return (
    key: string,
    rows: readonly Row[],
    draw: (r: Row, style?: CSSProperties) => ReactNode,
    scroller: RefObject<HTMLElement | null>,
    attrs?: HTMLAttributes<HTMLDivElement>,
  ) => (
    <TaskRows
      rows={rows}
      draw={draw}
      scroller={scroller}
      height={focus.height}
      onHeight={focus.setHeight}
      keep={keep}
      want={focus.want}
      data-dag-tasks-rows={key}
      {...attrs}
    />
  );
}

/**
 * One group of the list, under a heading of what it is grouped by: a status, a priority, a due
 * date, a project. Done and Cancelled start shut (#723) — they only grow, and they are what nobody is
 * looking for — folded to a quiet heading that says how many they hold, and opened or folded by
 * its twisty, a button, so by the pointer and the keyboard alike. A heading's `+` makes a task with
 * the group's value, where the group has one.
 */
function Group({
  id,
  label,
  mark,
  count,
  open,
  onToggle,
  onAdd,
  children,
}: {
  id: string;
  label: string;
  mark: ReactNode;
  count: number;
  open: boolean;
  onToggle(): void;
  /** The heading's `+`. Absent while the app is locked, and for a group with no one value. */
  onAdd?(): void;
  children: ReactNode;
}) {
  return (
    <section className="dag-tasks__group" data-dag-tasks-group={id} data-dag-tasks-folded={open ? undefined : ""}>
      <h2 className="dag-tasks__head">
        <button type="button" className="dag-tasks__twisty" aria-expanded={open} onClick={onToggle} data-dag-tasks-twisty={id}>
          <ChevronDown size={14} strokeWidth={2} aria-hidden="true" />
          {mark}
          <span>{label}</span>
          <span className="dag-tasks__n">{count}</span>
        </button>
        {onAdd ? (
          <IconButton
            size="sm"
            className="dag-tasks__head-add"
            aria-label={`New task in ${label}`}
            data-dag-tasks-group-add={id}
            onClick={onAdd}
          >
            <Plus size={14} strokeWidth={2} aria-hidden="true" />
          </IconButton>
        ) : null}
      </h2>
      {open ? children : null}
    </section>
  );
}
