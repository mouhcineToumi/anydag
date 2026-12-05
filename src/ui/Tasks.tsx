import {
  ChevronDown,
  CornerDownRight,
  FileText,
  List,
  ListChecks,
  MoreHorizontal,
  Plus,
  Search,
  SquareKanban,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type HTMLAttributes,
  type KeyboardEvent,
  type MutableRefObject,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from "react";

import { createNote, type BoardTree } from "@/board/useBoard";
import type { Spot } from "@/calendar/menu";
import { withJoin } from "@/note/project";
import {
  numberText,
  overdue,
  PRIORITY_LABEL,
  STATE_LABEL,
  STATES,
  TASKS_FOLDER_DEFAULT,
  withTask,
  titleStem,
  today,
  finished,
  type Priority,
  type Task,
  type TaskChange,
  type TaskState,
} from "@/note/task";
import type { RelationFacts } from "@/note/relations";
import { withTags } from "@/note/tags";
import { LOCK_HINT, refuseLocked } from "@/settings/lock";
import { TASKS_DISPLAY, writePref } from "@/settings/prefs";
import { usePref } from "@/settings/usePref";

import { Button, IconButton } from "./controls";
import { FilterPopover } from "./HeaderPopover";
import { ListRow } from "./ListRow";
import { startDrag } from "./pointerDrag";
import { PageLoading, StateForm } from "./StateForm";
import type { ProjectFilter } from "./projectFilter";
import { ProjectChip } from "./ProjectBar";
import type { TagFilter } from "./tagFilter";
import { TagChips, TagSelect } from "./tags/TagFilter";
import {
  displayRows,
  filterFieldRows,
  filterValueRows,
  FilterChip,
  LineButton,
  orderRow,
  orderRows,
  filterValue,
} from "./TasksBar";
import { DueLabel, PriorityMark, StatusButton, TaskGlyph } from "./TaskGlyph";
import { PlanMark, usePlanNow } from "./TaskPlan";
import { countLine, needsYou, onTab, rememberOrder, TAB_LABEL, TABS, waitingOn, type Counted, type TaskTab } from "./taskModel";
import {
  leaf,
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
  type Placed,
  type PropertyMenu,
  type Row,
} from "./taskList";
import {
  compareRows,
  displayOf,
  displayText,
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
import { drawn, offsetsOf, windowFor, type Window } from "./virtual";

/**
 * The Tasks page's whole list: every note that is a task, as a list or as a board. *This week*, the
 * module's first place, is `ThisWeek.tsx` (#726); what the two share is `taskList.tsx`.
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

export type TasksLayout = "list" | "board";

/** How long a task just made is tinted where it landed. */
const FRESH_MS = 1600;

const ALL_TAGS: TagFilter = { kind: "all" };

/** Where a task typed into the page goes: the vault's tasks folder, with the project and the tag shown. */
interface Into {
  folder: string;
  tag?: string;
  /** What the project the page is showing is called: the task's `project:` line. */
  project?: string;
}

/**
 * List or Board, at the top of the Display menu (#668): one choice of two, so two radio rows. It was a
 * switch at the end of the header, which is the place of the page's views (Open, Done, All).
 */
const layoutRows = (layout: TasksLayout, onLayout: (next: TasksLayout) => void): MenuRow[] => [
  { kind: "heading", key: "h-layout", label: "Layout" },
  ...[
    { value: "list" as const, label: "List", Icon: List },
    { value: "board" as const, label: "Board", Icon: SquareKanban },
  ].map(
    ({ value, label, Icon }): MenuRow => ({
      key: `layout-${value}`,
      label,
      icon: <Icon size={14} strokeWidth={2} aria-hidden="true" />,
      checked: layout === value,
      data: { "data-dag-tasks-layout": value },
      onPick: () => onLayout(value),
      stay: true,
    }),
  ),
];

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
 * How many tasks each tab holds, off every task the vault lists — the tabs say how many there are,
 * whatever the filter line narrows the list to, so a filter never makes the tabs look emptier.
 */
function tabCounts(list: BoardTree): Record<TaskTab, number> {
  const listed = new Set(list.notes);
  const out: Record<TaskTab, number> = { open: 0, done: 0, all: 0 };
  for (const [name, task] of Object.entries(list.tasks)) {
    if (!listed.has(name)) continue;
    out.all++;
    out[finished(task.state) ? "done" : "open"]++;
  }
  return out;
}

/** *New task* on the header of both places: the dialog, or — read only — the lock's word. */
export const newTaskAction = (locked: boolean, onAsk?: (open: boolean) => void) => ({
  label: "New task",
  verb: "New",
  render: (words: ReactNode) => (
    <Button
      variant="primary"
      size="sm"
      className="dag-tasks__new"
      data-dag-tasks-new=""
      title={locked ? undefined : "New task (C)"}
      onClick={() => (locked ? refuseLocked() : onAsk?.(true))}
    >
      <Plus size={14} strokeWidth={2} aria-hidden="true" />
      {words}
      <kbd className="dag-tasks-kbd" aria-hidden="true">
        C
      </kbd>
    </Button>
  ),
});

/** Display on the header of both places: the button that opens that place's menu. */
export const displayPart = (menu: { of: string } | null, open: (el: HTMLElement) => void) => () => (
  <LineButton kind="display" label="Display" expanded={menu?.of === "display" || menu?.of === "order"} onOpen={open} />
);

/**
 * Week, Open, Done and All, in the top bar after the page's title, on both places of the module:
 * *Week* is This week (#726) and the others the whole list on that tab, each with how many it holds.
 * The board shows every status in its columns, so there none is pressed and a press goes back to the
 * list on that tab.
 */
export function TaskTabs({
  tab,
  list,
  board = false,
  onTab: choose,
  onWeek,
}: {
  /** The list's tab in force; `null` on This week, where *Week* is the one pressed. */
  tab: TaskTab | null;
  list: BoardTree;
  board?: boolean;
  onTab(next: TaskTab): void;
  onWeek?(): void;
}) {
  const counts = useMemo(() => tabCounts(list), [list]);
  return (
    <div className="dag-tasks__tabs" role="tablist" aria-label="Which tasks">
      <button
        type="button"
        role="tab"
        aria-selected={tab === null}
        className="dag-tasks__tab"
        data-dag-tasks-tab="week"
        onClick={onWeek}
      >
        Week
      </button>
      {TABS.map((t) => (
        <button
          key={t}
          type="button"
          role="tab"
          aria-selected={!board && tab === t}
          className="dag-tasks__tab"
          data-dag-tasks-tab={t}
          onClick={() => choose(t)}
        >
          <span>{TAB_LABEL[t]}</span>
          {t === "all" ? null : <span className="dag-tasks__tab-n">{counts[t]}</span>}
        </button>
      ))}
    </div>
  );
}

/**
 * A task's text when it is typed into the Tasks page: its title, the column it was typed into, and
 * the tag the page is showing, if it shows one — a task typed in there stays in view.
 */
/** Where a task typed in goes (#719): the vault's tasks folder, with the tag and the project the page shows. */
function intoOf(project: string | null | undefined, list: BoardTree, tag: string | undefined): Into {
  const called = project ? (list.titles[project] ?? leaf(project)) : undefined;
  return { folder: list.taskFolder ?? TASKS_FOLDER_DEFAULT, tag, project: called };
}

const taskText = (title: string, state: TaskState, tag?: string, project?: string): string => {
  let text = withTask(`---\ntitle: ${JSON.stringify(title)}\n---\n`, { kind: "task", state });
  /* In the project the page is showing, by its name: a line, the file in the tasks folder (#719). */
  if (project) text = withJoin(text, { project });
  return tag ? withTags(text, { add: [tag] }) : text;
};

/** What a menu on the page is for: one property of some tasks, the filter, or how the list is drawn. */
type MenuFor =
  | PropertyMenu
  | { of: "filter"; at: Spot }
  | { of: "filter-values"; field: FilterField; at: Spot }
  | { of: "order" | "display"; at: Spot; from?: HTMLElement };

/** The project filter a URL's `project=` asks for, and the URL a project filter is. */
const projectsOf = (scope: ProjectFilter): string[] =>
  scope.kind === "project" ? [scope.name] : scope.kind === "none" ? [""] : [];
const scopeOf = (projects: readonly string[]): ProjectFilter =>
  projects.length !== 1 ? { kind: "all" } : projects[0] ? { kind: "project", name: projects[0] } : { kind: "none" };
const sameScope = (a: ProjectFilter, b: ProjectFilter) =>
  a.kind === b.kind && (a.kind !== "project" || (b.kind === "project" && a.name === b.name));

export function TasksView({
  header,
  list,
  layout,
  onLayout,
  onOpen,
  scope = { kind: "all" },
  onScope,
  tagFilter = ALL_TAGS,
  onTagFilter,
  onWeek,
  locked = false,
  tab = "open",
  onTab: chooseTab,
  asking = false,
  onAsk,
}: {
  /** The page header, which this page hands its tabs, its Filter, its Display and New task (#668). */
  header: PageHeader;
  list: BoardTree;
  layout: TasksLayout;
  onLayout(next: TasksLayout): void;
  onOpen(name: string): void;
  /** Read only: a status is shown and not pressed, a card is opened and not dragged, and no task is made here. */
  locked?: boolean;
  /** Which project's tasks to show — the URL's `project=`, resolved to a name by the page. */
  scope?: ProjectFilter;
  onScope?(next: ProjectFilter): void;
  /** Which tab of the top bar is pressed: the list's statuses. */
  tab?: TaskTab;
  onTab?(next: TaskTab): void;
  /** Whether the New task dialog is up — the top bar's button opens it, and `C` here. */
  asking?: boolean;
  onAsk?(open: boolean): void;
  /** Which tag's tasks to show — the URL's `tag=`. */
  tagFilter?: TagFilter;
  onTagFilter?(next: TagFilter): void;
  /** To *This week*, the module's first place (#726). */
  onWeek?(): void;
}) {
  const writes = useTaskWrites(list);
  const [words_, setWords] = useState("");
  const [filters, setFilters] = useState<TaskFilters>(() => ({ ...NO_FILTERS, project: projectsOf(scope) }));
  const [menu, setMenu] = useState<MenuFor | null>(null);
  /* Which groups are folded against their default: Done and Cancelled start shut, the rest open. */
  const [flipped, setFlipped] = useState<ReadonlySet<string>>(() => new Set());
  /* The task the New task row is making, and the one just made, tinted where it landed. */
  const [draft, setDraft] = useState<NewTaskDraft>(() => blankDraft(scope.kind === "project" ? scope.name : null));
  const [fresh, setFresh] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  /* The page's scroller, which a long list draws the rows in view of (`TaskRows`). */
  const page = useRef<HTMLElement>(null);
  const focus = useRowFocus();
  const pickers = useTaskPickers(writes);
  const display = displayOf(usePref(TASKS_DISPLAY));
  const setDisplay = useCallback((next: TaskDisplay) => writePref(TASKS_DISPLAY, displayText(next)), []);

  /* A link to one project's tasks is a project filter; a filter on one project is a link to it. */
  useEffect(() => {
    setFilters((f) => (scope.kind === "all" || sameScope(scopeOf(f.project), scope) ? f : { ...f, project: projectsOf(scope) }));
  }, [scope]);
  const changeFilters = useCallback(
    (next: TaskFilters) => {
      setFilters(next);
      const s = scopeOf(next.project);
      if (!sameScope(s, scope)) onScope?.(s);
    },
    [scope, onScope],
  );
  /* A project filter on one project is where a new task goes, until the person picks another. */
  const scopedProject = filters.project.length === 1 && filters.project[0] ? filters.project[0] : null;
  useEffect(() => setDraft((d) => ({ ...d, project: scopedProject })), [scopedProject]);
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

  /* Every task the tag filter keeps, before the tab, the filter and the words: what the counts count from. */
  const { allRows, byName, projects } = useTaskRows(list, writes, tagFilter);
  const taskNames = useMemo(() => Object.keys(list.tasks), [list.tasks]);

  const words = useMemo(() => words_.trim().toLowerCase().split(/\s+/).filter(Boolean), [words_]);
  const matches = useCallback(
    (r: Row) => words.every((w) => `${r.title} ${r.folder} ${r.project?.title ?? ""}`.toLowerCase().includes(w)),
    [words],
  );
  /* The board shows every status; the list, the tab's. A row just checked keeps the tab it was on. */
  const tabbed = useMemo(
    () => (layout === "board" ? allRows : allRows.filter((r) => onTab(r.place.state, tab))),
    [allRows, layout, tab],
  );
  const now = today();
  const rows = useMemo(
    () => tabbed.filter((r) => matches(r) && passes(filters, placed(r), now)),
    [tabbed, matches, filters, now],
  );
  const inUse = filtersInUse(filters);
  const filtered = words.length > 0 || inUse.length > 0;

  /* The list's order and its headings: the Done tab keeps its own order, most recently finished first. */
  const doneOrder = layout === "list" && tab === "done";
  const order = doneOrder ? display.done : display.order;
  const then = doneOrder ? display.doneTie : display.tie;
  const groups = useMemo(() => {
    const all = groupRows(rows.map(placed), display.group, compareRows(order, then), now);
    const onIt = display.group === "status" ? all.filter((g) => onTab(g.key as TaskState, tab)) : all;
    /* An empty group is where its `+` is, so it stays — unless the filter on the same field leaves it out. */
    const field = display.group === "status" || display.group === "priority" ? display.group : null;
    const kept = field ? (filters[field] as string[]) : [];
    return kept.length ? onIt.filter((g) => kept.includes(g.key)) : onIt;
  }, [rows, display.group, order, then, now, tab, filters]);
  /* One group with nothing to tell it from another — no grouping, or the Done tab by status — has no heading. */
  const flat = display.group === "none" || (display.group === "status" && tab === "done");
  const groupId = (key: string) => `${display.group}:${key}`;
  /* All tasks folds the finished two to a heading that says how many they hold (#723, T5.0). */
  const foldsFirst = (key: string) => display.group === "status" && !flat && FOLDED_STATES.includes(key as TaskState);
  const isOpen = (key: string) => foldsFirst(key) === flipped.has(groupId(key));
  /* The rows the keys walk: the open groups', in the order they are drawn. */
  const walk = useMemo(
    () => groups.filter((g) => flat || isOpen(g.key)).flatMap((g) => g.rows.map((p) => p.row.name)),
    [groups, flat, flipped, display.group],
  );
  const selection = useRowSelection(rows, walk, byName, locked);
  const { selected, pick } = selection;
  const openMenu = useCallback(
    (row: Row, at: Spot, of: "status" | "priority" = "status") => {
      if (!locked) setMenu({ of, rows: [row], at });
    },
    [locked],
  );
  const menuFor = propertyMenus(locked, setMenu);

  const counted = useMemo(() => {
    const shown = rows;
    return { all: tabbed.length, shown: shown.length, late: shown.filter((r) => overdue(r.task)).length };
  }, [rows, tabbed]);
  const total = Object.keys(list.tasks).length;
  /* A board column is in the Order button's order, as a group of the list is (#311). */
  const boardOrder = compareRows(order, then);
  const by = (state: TaskState) =>
    rows
      .filter((r) => r.place.state === state)
      .map(placed)
      .sort(boardOrder)
      .map((p) => p.row);
  /* The order the rows are drawn in, which a task's page steps through ("2 of 13"). */
  useEffect(() => {
    const drawn =
      layout === "board" ? STATES.flatMap((s) => by(s).map((r) => r.name)) : groups.flatMap((g) => g.rows.map((p) => p.row.name));
    rememberOrder(drawn);
  }, [rows, groups, layout]);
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
  const newRow = layout === "list" && tab !== "done";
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
  const focusRow = (name: string | undefined) => focus.focusRow(name, lists());
  /* Escape: the selection first, then the filter and the words. */
  const letGo = (): boolean => {
    if (selected.size) {
      selection.clear();
      return true;
    }
    if (filtered) {
      setWords("");
      changeFilters(NO_FILTERS);
      return true;
    }
    return false;
  };
  const onListKey = useListKeys({ walk, locked, selection, writes, focus: focusRow, letGo, menuFor });
  usePageKeys({
    field: newRow ? field : undefined,
    ask,
    first: layout === "list" ? () => focusRow(walk[0]) : undefined,
    letGo,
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
          valueCounts(tabbed.filter(matches).map(placed), filters, m.field, now),
          projects,
          (v) => changeFilters(toggleFilter(filters, m.field, v)),
        );
      case "order":
        return orderRows(order, then, (o, t) =>
          setDisplay(doneOrder ? { ...display, done: o, doneTie: t } : { ...display, order: o, tie: t }),
        );
      case "display":
        return displayMenuRows(
          layout,
          onLayout,
          order,
          () => setMenu({ of: "order", at: { ...m.at }, from: m.from }),
          display,
          setDisplay,
        );
      default:
        return propertyRows(m, { writes, projects, relate: pickers.relate, pickDate: pickers.pickDate });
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
      fresh={fresh === r.name}
    />
  );
  const hidden = Object.fromEntries(display.hidden.map((c) => [`data-hide-${c}`, ""]));
  const taskRows = useTaskLists(focus, fresh);
  const rowsOf = (key: string, rows: readonly Row[], attrs: ListAttrs) => taskRows(key, rows, drawRow, page, attrs);

  /* Filters in force, said on the Filter button: the field, the chips and the tag are inside it. */
  const held = inUse.length + (words.length ? 1 : 0) + (tagFilter.kind === "all" ? 0 : 1);
  return (
    <>
      {header({
        views: <TaskTabs tab={tab} list={list} board={layout === "board"} onTab={(t) => chooseTab?.(t)} onWeek={onWeek} />,
        children: (
          <>
            <span className="dag-tasks__count" data-dag-tasks-count="" aria-live="polite">
              {tasksCount(list.loaded, total, layout, tab, counted, filtered)}
            </span>
            <FilterPopover held={held} hook={{ button: "data-dag-tasks-filters", card: "data-dag-tasks-filters-card" }}>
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
              </div>
              <TagSelect
                list={list}
                names={taskNames}
                filter={tagFilter}
                onFilter={(next) => onTagFilter?.(next)}
                label="Show the tasks tagged"
                hook={{ "data-dag-tasks-tag": "" }}
              />
            </FilterPopover>
          </>
        ),
        display: displayPart(menu, (el) => setMenu({ of: "display", at: at(el), from: el })),
        action: newTaskAction(locked, onAsk),
      })}
      <main
        ref={page}
        className="dag-tasks"
        data-dag-tasks={layout}
        data-dag-tasks-showing={layout === "list" ? tab : undefined}
        data-dag-tasks-grouped={layout === "list" ? display.group : undefined}
        data-dag-tasks-scroller=""
        {...hidden}
      >
        {newRow ? (
          <NewTaskRow draft={draft} onDraft={setDraft} projects={projects} locked={locked} field={field} onMade={onMade} />
        ) : null}
        <TasksEmpty loaded={list.loaded} total={total} />
        {layout === "board" ? (
          <Columns
            by={by}
            onOpen={onOpen}
            onChange={locked ? undefined : writes.onChange}
            onCheck={live}
            chip={chip}
            into={into}
            locked={locked}
          />
        ) : total > 0 && rows.length === 0 && tabbed.length > 0 ? (
          <NoMatch
            words={words_}
            tab={tab}
            onClear={() => {
              setWords("");
              changeFilters(NO_FILTERS);
            }}
            onAll={tab === "open" ? () => chooseTab?.("all") : undefined}
          />
        ) : (
          <div className="dag-tasks__groups" onKeyDown={onListKey} {...focus.within}>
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
                      onToggle={() =>
                        setFlipped((had) => {
                          const out = new Set(had);
                          if (out.has(groupId(g.key))) out.delete(groupId(g.key));
                          else out.add(groupId(g.key));
                          return out;
                        })
                      }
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
          list={list}
          writes={writes}
          byName={byName}
          projects={projects}
          selection={selection}
          bulk={layout === "list" && !locked}
          menu={menu}
          menuRows={menuRows}
          menuLabel={menuLabel}
          onMenuClose={() => setMenu(null)}
          pickers={pickers}
          menuFor={menuFor}
          dialog={asking ? { draft, onClose: () => onAsk?.(false) } : null}
          onMade={onMade}
        />
      </main>
    </>
  );
}

/** A filter that matches nothing: what it searched, and the two ways out. */
/** The bar's count: nothing while the list is read, then the line the tabs and filters make. */
function tasksCount(
  loaded: boolean,
  total: number,
  layout: TasksLayout,
  tab: TaskTab,
  counted: Counted,
  filtered: boolean,
): string | null {
  if (!loaded) return null;
  if (total === 0) return "0 tasks";
  return countLine(layout === "board" ? "all" : tab, counted, filtered);
}

/** A vault with no task yet, or a list still being read (#665). */
export function TasksEmpty({ loaded, total }: { loaded: boolean; total: number }) {
  if (!loaded) return <PageLoading label="Reading the tasks…" className="dag-tasks__loading" />;
  if (total !== 0) return null;
  return (
    <StateForm
      title="No tasks yet"
      sentence={
        <>
          A task is a note with a status: type a title above and press Enter, or press <kbd className="dag-tasks-kbd">C</kbd> for
          one with a description; any note becomes one with Turn into a task on its own page.
        </>
      }
      data={{ "data-dag-tasks-empty": "" }}
    />
  );
}

function NoMatch({ words, tab, onClear, onAll }: { words: string; tab: TaskTab; onClear(): void; onAll?(): void }) {
  const what = tab === "open" ? "open task" : tab === "done" ? "done task" : "task";
  const actions = [
    { label: "Clear the filter", onClick: onClear, data: { "data-dag-tasks-clear-filter": "" } },
    ...(onAll ? [{ label: "Look in Done too", onClick: onAll, data: { "data-dag-tasks-look-done": "" } }] : []),
  ];
  return (
    <StateForm
      heading="h2"
      title={words.trim() ? `No ${what} matches “${words.trim()}”` : `No ${what} matches the filter`}
      sentence={<>The filter reads titles, folders and projects.{tab === "open" ? " Done tasks are on their own tab." : ""}</>}
      actions={actions}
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
          title={words ? `Priority: ${words}` : "Set a priority"}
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
      needs={needsYou(r.task)}
      done={finished(r.task.state)}
      onClickCapture={(e: ReactMouseEvent) => {
        if (!onPick || !(e.ctrlKey || e.metaKey || e.shiftKey)) return;
        e.preventDefault();
        e.stopPropagation();
        onPick(r.name, e.shiftKey);
      }}
      onContextMenu={(e: ReactMouseEvent) => {
        if (!onCheck) return;
        e.preventDefault();
        onMenu(r, { x: e.clientX, y: e.clientY });
      }}
      mark={
        <>
          <StatusButton state={r.task.state} label={r.title} onState={onCheck ? (next) => onCheck(r, next) : undefined} />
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

/**
 * What the other tasks say of a row (#718), in words: a parent's count of its sub-tasks — done of
 * all, a cancelled one counted in neither — and *Blocked by #29* while #29 is not finished. Both
 * worked out from the listing (`relationFacts`), never written to this task's file.
 */
function RelationWords({ related }: { related: RelationFacts }) {
  const { subtasks, blockedBy } = related;
  return (
    <>
      {subtasks ? (
        <span
          className="dag-tasks__subtasks dag-voice-fact"
          data-dag-task-subtasks={`${subtasks.done}/${subtasks.total}`}
          title={`${subtasks.done} of ${subtasks.total} sub-tasks done`}
        >
          <CornerDownRight size={12} strokeWidth={2} aria-hidden="true" />
          {subtasks.done} of {subtasks.total}
        </span>
      ) : null}
      {blockedBy !== undefined ? (
        <span className="dag-tasks__blocked dag-voice-fact" data-dag-task-blocked={blockedBy}>
          Blocked by {numberText(blockedBy)}
        </span>
      ) : null}
    </>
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

/** What the New task box asks for, in the placeholder and to a screen reader. */
const NEW_TASK_HINT = "New task — type a title and press Enter";

/** What the New task box holds after one Enter, and what it has to say about it. */
export interface QuickAddState {
  title: string;
  problem: string | null;
}

/** How one Enter ended: made, refused with a reason, or refused because the app is read only. */
export type QuickAddAnswer = { name: string } | { error: string } | { locked: true };

/**
 * One attempt's effect on the box: a success empties it, and a refusal keeps what was typed so it
 * can be tried again. The lock's refusal is answered by the top bar's *Read only* pill shaking, so
 * nothing is repeated here; a server's refusal is said in the box.
 */
export function afterQuickAdd(state: QuickAddState, answer: QuickAddAnswer): QuickAddState {
  if ("name" in answer) return { title: "", problem: null };
  if ("locked" in answer) return { title: state.title, problem: null };
  return { title: state.title, problem: answer.error };
}

/**
 * A title typed where the task belongs, and Enter makes it: a note named after the title, in that
 * status, in the vault's tasks folder — and in the project the page is showing, by its `project:`
 * line (#719). The page
 * stays where it is — typing five tasks in a row is the point.
 *
 * The whole row is a `<label>`, so the `+` and the space around the box focus it; the placeholder
 * says what Enter does. A create that did not land keeps the title and says why — the server's own
 * words, or the top bar's *Read only* pill shaking when the app is locked.
 */
export function QuickAdd({ status, into, locked }: { status: TaskState; into: Into; locked: boolean }) {
  const [state, setState] = useState<QuickAddState>({ title: "", problem: null });
  const [busy, setBusy] = useState(false);
  const make = async () => {
    const t = state.title.trim();
    if (!t || busy) return;
    if (locked) {
      refuseLocked();
      setState((had) => afterQuickAdd(had, { locked: true }));
      return;
    }
    setBusy(true);
    setState((had) => ({ ...had, problem: null }));
    const stem = titleStem(t) || "untitled";
    const made = await createNote(into.folder ? `${into.folder}/${stem}` : stem, taskText(t, status, into.tag, into.project));
    setBusy(false);
    setState((had) => afterQuickAdd(had, made));
  };
  return (
    <div className="dag-tasks__add">
      <label
        className="dag-tasks__add-row"
        data-dag-task-add-row={status}
        /* Read only: the row looks unavailable and says why on hover, but the box still takes a
           title, and Enter shakes the top bar's pill rather than doing nothing. */
        data-dag-readonly-blocked={locked ? "" : undefined}
        title={locked ? LOCK_HINT : undefined}
      >
        <Plus size={14} strokeWidth={2} aria-hidden="true" />
        <input
          type="text"
          placeholder={NEW_TASK_HINT}
          aria-label={`New task in ${STATE_LABEL[status]} — type a title and press Enter`}
          value={state.title}
          disabled={busy}
          data-dag-task-add={status}
          onChange={(e) => setState((had) => ({ ...had, title: e.target.value }))}
          onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void make();
            } else if (e.key === "Escape") {
              e.preventDefault();
              setState({ title: "", problem: null });
            }
          }}
        />
      </label>
      {state.problem ? (
        <p className="dag-tasks__add-problem" role="alert" data-dag-task-add-problem={status}>
          {state.problem}
        </p>
      ) : null}
    </div>
  );
}

/**
 * The board: a column per status, and a card dragged into another column takes that status.
 *
 * The card is the ghost, moved by `translate` and made `pointer-events: none` for the length of the
 * drag, so `elementFromPoint` finds the column under it rather than the card in the hand — the rule
 * `docs/architecture/things-that-will-bite.md` records for the page foot. A press that never moves far enough is a click, and opens.
 */
function Columns({
  by,
  onOpen,
  onChange,
  onCheck,
  chip,
  into,
  locked,
}: {
  by(status: TaskState): Row[];
  onOpen(name: string): void;
  /** Absent while the app is locked. */
  onChange?(row: Row, next: TaskChange): void;
  onCheck?(row: Row, to: TaskState): void;
  chip(row: Row): Row["project"];
  into: Into;
  locked: boolean;
}) {
  const board = useRef<HTMLDivElement>(null);
  const now = usePlanNow();

  const onPress = (row: Row) => (e: ReactPointerEvent<HTMLDivElement>) => {
    const card = e.currentTarget;
    const sx = e.clientX;
    const sy = e.clientY;
    let to: TaskState | null = null;
    const clear = () => {
      for (const el of board.current?.querySelectorAll<HTMLElement>("[data-dag-tasks-over]") ?? [])
        delete el.dataset.dagTasksOver;
    };
    startDrag(e, {
      onMove(ev, first) {
        if (first) card.dataset.dagTaskDragging = "";
        card.style.translate = `${ev.clientX - sx}px ${ev.clientY - sy}px`;
        clear();
        const col = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>("[data-dag-tasks-column]");
        const state = col?.dataset.dagTasksColumn as TaskState | undefined;
        to = state && state !== row.task.state ? state : null;
        if (to && col) col.dataset.dagTasksOver = "";
      },
      onDrop() {
        if (to) onChange?.(row, { state: to });
      },
      onClick() {
        onOpen(row.name);
      },
      onEnd() {
        clear();
        card.style.translate = "";
        delete card.dataset.dagTaskDragging;
      },
    });
  };

  return (
    <div className="dag-tasks__columns" ref={board}>
      {STATES.map((status) => {
        const rows = by(status);
        return (
          <section key={status} className="dag-tasks__column" data-dag-tasks-column={status} aria-label={STATE_LABEL[status]}>
            <h2 className="dag-tasks__head">
              <TaskGlyph state={status} />
              <span>{STATE_LABEL[status]}</span>
              <span className="dag-tasks__n">{rows.length}</span>
            </h2>
            <div className="dag-tasks__cards" role="list">
              {rows.map((r) => (
                <div
                  key={r.name}
                  className="dag-tasks__card"
                  role="listitem"
                  tabIndex={0}
                  data-dag-task-card={r.name}
                  onPointerDown={onChange ? onPress(r) : undefined}
                  onClick={onChange ? undefined : () => onOpen(r.name)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onOpen(r.name);
                    }
                  }}
                >
                  <div className="dag-tasks__card-top">
                    <StatusButton
                      state={r.task.state}
                      label={r.title}
                      onState={onCheck ? (next) => onCheck(r, next) : undefined}
                    />
                    <span className="dag-tasks__card-title">{r.title}</span>
                  </div>
                  {r.task.due || r.task.priority || r.task.items || chip(r) || r.tags.length ? (
                    <div className="dag-tasks__card-meta">
                      {r.task.priority ? (
                        <span
                          className="dag-task-pri"
                          data-dag-task-priority={r.task.priority}
                          title={`Priority: ${PRIORITY_LABEL[r.task.priority]}`}
                        >
                          <PriorityMark priority={r.task.priority} />
                        </span>
                      ) : null}
                      <TagChips tags={r.tags} />
                      {chip(r) ? <ProjectChip project={chip(r)!.project} title={chip(r)!.title} /> : null}
                      {r.task.items ? (
                        <span
                          className="dag-tasks__items dag-voice-fact"
                          data-dag-task-items={`${r.task.items.done}/${r.task.items.total}`}
                          title={`${r.task.items.done} of ${r.task.items.total} check items ticked`}
                        >
                          <ListChecks size={12} strokeWidth={2} aria-hidden="true" />
                          {r.task.items.done}/{r.task.items.total}
                        </span>
                      ) : null}
                      <PlanMark task={r.task} now={now} />
                      <span className="dag-tasks__card-due">
                        <DueLabel task={r.task} />
                      </span>
                    </div>
                  ) : null}
                </div>
              ))}
              <QuickAdd status={status} into={into} locked={locked} />
            </div>
          </section>
        );
      })}
    </div>
  );
}
