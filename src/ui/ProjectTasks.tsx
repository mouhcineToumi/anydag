import { ChevronDown, MoreHorizontal, Plus } from "lucide-react";
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MutableRefObject,
} from "react";

import { setTask, type BoardTree } from "@/board/useBoard";
import type { Spot } from "@/calendar/menu";
import { nameKey, type Milestone, type Project, type ProjectChange } from "@/note/project";
import { TASKS_FOLDER_DEFAULT, today } from "@/note/task";
import { refuseLocked } from "@/settings/lock";
import { PROJECT_FOLD, writePref } from "@/settings/prefs";
import { usePref } from "@/settings/usePref";

import { Button, IconButton } from "./controls";
import { Dialog } from "./Dialog";
import { blankDraft, NewTaskRow, TaskDialogHead, type NewTaskDraft } from "./NewTask";
import { milestoneRows } from "./ProjectBar";
import {
  atMilestone,
  foldedGroup,
  holdsWords,
  milestoneGroups,
  milestoneNameProblem,
  type MemberRow,
  type MilestoneGroup,
  withMilestone,
  withoutMilestone,
} from "./projectModel";
import {
  leaf,
  pageRow,
  placed,
  propertyLabel,
  propertyRows,
  rowMenu,
  TaskLayers,
  useMadeTask,
  usePageKeys,
  useRowFocus,
  useTaskPickers,
  useTaskRows,
  useTaskWrites,
  type Row,
  type TaskWrites,
} from "./taskList";
import { TaskBoard } from "./TaskBoard";
import { useListPlace, type TasksLayout } from "./taskLayout";
import { TaskRow, useTaskLists } from "./Tasks";
import { useTabActive } from "./tabs/keep";
import { dueText, overdueText } from "./TaskGlyph";
import { layoutRows } from "./TasksBar";
import { TasksMenu, under, type MenuRow } from "./TasksMenu";
import { DEFAULT_DISPLAY } from "./taskView";
import { useTaskBoard, type FollowedMenu } from "./useTaskBoard";

/**
 * A project's tasks on its page (#728, decision T5.3 of the design refresh): under the goal — the
 * note's own text in its editor, which these rows are no part of — the tasks that name the project,
 * under its milestones and then those that name none, each the shared list row (`TaskRow`), and a
 * *New task* row that makes one in the project's Backlog. *Display* draws them as a board instead
 * (#732): the same board All tasks has, with no project on its cards.
 *
 * **The rows are drawn from the listing and never written into the project's file.** Every change is a
 * write to a task's own file (`/__board/task`), and a change to the milestones is a line of the
 * project's frontmatter, through the page's own save with its `base` (`onWrite`). A milestone renamed
 * or taken out from here rewrites the `milestone:` line of each task that named it.
 */

/** What the page around the tasks may ask of them: the milestones, from the property line and Details. */
export interface ProjectTasksHandle {
  /** The milestone dialog: a new one (`null`), or the one called `name`. */
  editMilestone(name: string | null): void;
  removeMilestone(name: string): void;
}

const ALL_TAGS = { kind: "all" } as const;
/* No card names its project on that project's own page. */
const noChip = () => undefined;

const rowsKey = (key: string) => `milestone-${key}`;

type ProjectRow = MemberRow & { row: Row };

/** The heading of a group: the milestone's name, or what holds the tasks that name none. */
const headingOf = (group: MilestoneGroup<unknown>, milestones: number): string =>
  group.milestone?.name ?? (milestones ? "No milestone" : "Tasks");

export function ProjectTasks({
  name,
  project,
  list,
  locked,
  asking,
  onAsk,
  onOpen,
  onWrite,
  problems,
  handle,
  display,
  onDisplayClose,
}: {
  /** The project's note. */
  name: string;
  /** The project as the page holds it, which moves the moment a line of it is written. */
  project: Project;
  list: BoardTree;
  locked: boolean;
  /** Whether the New task dialog is up: the header's *New task*, and `C`. */
  asking: boolean;
  onAsk(open: boolean): void;
  onOpen(name: string): void;
  /** Write lines of the project's frontmatter: the page's own save. */
  onWrite(change: ProjectChange): void;
  /** What is wrong with the project, in words (`projectProblems`). */
  problems: readonly string[];
  handle: MutableRefObject<ProjectTasksHandle | null>;
  /** The header's *Display* while its menu is up: where it goes, and the button it came from. */
  display: { at: Spot; opener: HTMLElement } | null;
  onDisplayClose(): void;
}) {
  const active = useTabActive();
  const writes = useTaskWrites(list);
  const { allRows, byName, projects } = useTaskRows(list, writes, ALL_TAGS);
  const title = list.titles[name] ?? leaf(name);
  const members = useMemo(
    () =>
      allRows
        .filter((r) => r.project?.name === name)
        .map((r): ProjectRow => ({ ...placed(r), now: r.task, milestone: list.joins[r.name]?.milestone, row: r })),
    [allRows, name, list.joins],
  );
  const milestones = project.milestones ?? [];
  const groups = useMemo(() => milestoneGroups(project, members), [project, members]);

  /* Which milestones are folded: as Display says, until the person opens or folds one themselves. */
  const foldFinished = usePref(PROJECT_FOLD, "1") !== "0";
  const [chosen, setChosen] = useState<Readonly<Record<string, boolean>>>({});
  useEffect(() => setChosen({}), [foldFinished]);
  const isFolded = useCallback(
    (g: MilestoneGroup<ProjectRow>) => foldedGroup(g, foldFinished, chosen[g.key]),
    [foldFinished, chosen],
  );
  const shown = useMemo(() => groups.filter((g) => !isFolded(g)).flatMap((g) => g.rows.map((r) => r.row)), [groups, isFolded]);
  const walk = useMemo(() => shown.map((r) => r.name), [shown]);

  const focus = useRowFocus();
  const pickers = useTaskPickers(writes);
  const [menu, setMenu] = useState<FollowedMenu | null>(null);
  const [heading, setHeading] = useState<{ milestone: string; at: Spot; opener: HTMLElement } | null>(null);
  const [editing, setEditing] = useState<{ was: string | null } | null>(null);
  /* List or Board (#732), this project's own: All tasks narrowed to a project keeps the layout of All tasks. */
  const { layout, folds, chooseLayout, chooseFolds } = useListPlace({ kind: "project", id: list.ids[name] ?? name });
  const onList = layout === "list";

  /* The page's one scroll, which a long group draws only the rows in view of, and J and K scroll. */
  const scroller = useRef<HTMLElement | null>(null);
  const within = useCallback((el: HTMLElement | null) => {
    scroller.current = el?.closest<HTMLElement>("[data-dag-tasks-scroller]") ?? null;
  }, []);

  /* A task made here lands in the project's Backlog (T4.0). Its project is the page's, never a pill. */
  const [draft, setDraft] = useState<NewTaskDraft>(() => blankDraft(name));
  const making = { ...draft, folder: list.taskFolder, project: name };
  const field = useRef<HTMLInputElement>(null);
  const { fresh, onMade } = useMadeTask(onOpen);

  const openMenu = rowMenu(locked, setMenu);
  const cards = useMemo(() => members.map((m) => m.row), [members]);
  const board = useTaskBoard({
    layout,
    onLayout: chooseLayout,
    folds,
    onFolds: chooseFolds,
    locked,
    rows: cards,
    listRows: shown,
    listWalk: walk,
    listOrder: walk,
    byName,
    order: DEFAULT_DISPLAY.order,
    tie: DEFAULT_DISPLAY.tie,
    writes,
    focus,
    lists: () => groups.map((g) => ({ key: rowsKey(g.key), names: isFolded(g) ? [] : g.rows.map((r) => r.name) })),
    unfold: (task) => {
      const group = groups.find((g) => g.rows.some((r) => r.name === task));
      if (!group || !isFolded(group)) return false;
      setChosen((had) => ({ ...had, [group.key]: false }));
      return true;
    },
    project: name,
    into: { folder: list.taskFolder ?? TASKS_FOLDER_DEFAULT, project: title },
    fresh,
    onOpen,
    openMenu,
    showMenu: setMenu,
    shutMenu: onDisplayClose,
    hidden: !active,
  });
  const { selection, menuFor } = board;
  const ask = () => (locked ? refuseLocked() : onAsk(true));
  usePageKeys({
    field: onList ? field : undefined,
    ask,
    add: board.add,
    first: () => board.focusRow(board.walk()[0]),
    letGo: board.letGo,
    off: !active,
  });

  const edits = useMilestoneWrites(project, members, writes, locked, onWrite);
  useImperativeHandle(
    handle,
    () => ({
      editMilestone: (was) => (locked ? refuseLocked() : setEditing({ was })),
      removeMilestone: (milestone) => void edits.remove(milestone),
    }),
    [locked, edits],
  );

  const menuRows = (m: FollowedMenu): MenuRow[] => {
    const picked = () => board.follow(m.follow);
    const own = propertyRows(m, {
      writes,
      projects,
      relate: pickers.relate,
      pickDate: pickers.pickDate,
      setState: board.setState,
      picked,
    });
    const one = m.of === "status" && m.rows.length === 1 ? m.rows[0]! : null;
    return one ? [...own, ...assignRows(milestones, list.joins[one.name]?.milestone, (to) => void edits.assign(one, to))] : own;
  };

  const draw = (r: ProjectRow, style?: CSSProperties) => (
    <TaskRow
      key={r.name}
      {...pageRow(r.row, { locked, writes, selection, fresh, onOpen, onMenu: openMenu })}
      style={style}
      chip={undefined}
    />
  );
  const taskRows = useTaskLists(focus, fresh);
  const rowsOf = (g: MilestoneGroup<ProjectRow>) => {
    const by = new Map(g.rows.map((r) => [r.name, r]));
    return taskRows(
      rowsKey(g.key),
      g.rows.map((r) => r.row),
      (row, style) => draw(by.get(row.name)!, style),
      scroller,
      { "aria-label": headingOf(g, milestones.length) },
    );
  };

  const empty = members.length === 0 && !milestones.length;

  return (
    <section
      ref={within}
      className="dag-projectpage"
      data-dag-projectpage={name}
      aria-label="Tasks"
      {...(onList ? board.listProps : {})}
    >
      {problems.map((p) => (
        <p key={p} className="dag-projectpage__said dag-voice-fact" data-dag-projectpage-problem="" role="note">
          {p}
        </p>
      ))}
      {empty ? (
        <p className="dag-projectpage__none dag-voice-fact" data-dag-projectpage-empty="">
          No tasks yet. {onList ? "Type a title below" : "Press N to type a title and"} to add one to the Backlog.
        </p>
      ) : null}
      {onList ? (
        <>
          {empty
            ? null
            : groups.map((g) => (
                <Group
                  key={g.key}
                  group={g}
                  label={headingOf(g, milestones.length)}
                  folded={isFolded(g)}
                  onToggle={() => setChosen((had) => ({ ...had, [g.key]: !isFolded(g) }))}
                  onMore={
                    g.milestone && !locked
                      ? (opener) => setHeading({ milestone: g.milestone!.name, at: under(opener), opener })
                      : undefined
                  }
                >
                  {g.rows.length ? rowsOf(g) : null}
                </Group>
              ))}
          <NewTaskRow
            draft={making}
            onDraft={setDraft}
            projects={projects}
            locked={locked}
            field={field}
            onMade={onMade}
            placeholder={`New task in ${title}`}
            fixedProject
          />
          {locked ? null : (
            <Button
              variant="quiet"
              size="sm"
              className="dag-projectpage__add"
              data-dag-milestone-add=""
              onClick={() => setEditing({ was: null })}
            >
              <Plus size={14} strokeWidth={2} aria-hidden="true" />
              Add milestone
            </Button>
          )}
        </>
      ) : (
        <TaskBoard {...board.boardProps} chip={noChip} />
      )}
      <TaskLayers
        list={list}
        writes={writes}
        byName={byName}
        projects={projects}
        selection={selection}
        bulk={!locked}
        menu={menu}
        menuRows={menuRows}
        menuLabel={propertyLabel}
        onMenuClose={() => setMenu(null)}
        pickers={pickers}
        menuFor={menuFor}
        dialog={asking && !locked ? { draft: making, onClose: () => onAsk(false) } : null}
        onMade={onMade}
      />
      {display ? (
        <TasksMenu
          at={display.at}
          opener={display.opener}
          label="Display"
          data={{ "data-dag-project-display": "" }}
          onClose={onDisplayClose}
          rows={displayRows(layout, (next) => board.switchLayout(next, display.opener), foldFinished)}
        />
      ) : null}
      {heading ? (
        <TasksMenu
          at={heading.at}
          label={`Milestone ${heading.milestone}`}
          data={{ "data-dag-milestone-menu": heading.milestone }}
          opener={heading.opener}
          onClose={() => setHeading(null)}
          rows={milestoneRows(
            () => setEditing({ was: heading.milestone }),
            () => void edits.remove(heading.milestone),
          )}
        />
      ) : null}
      {editing ? (
        <MilestoneDialog
          milestones={milestones}
          was={editing.was}
          onClose={() => setEditing(null)}
          onSave={(next) => {
            setEditing(null);
            void edits.save(next, editing.was);
          }}
        />
      ) : null}
    </section>
  );
}

/** The page's Display: *List* or *Board*, and on the list whether a finished milestone folds. */
function displayRows(layout: TasksLayout, onLayout: (next: TasksLayout) => void, foldFinished: boolean): MenuRow[] {
  const rows = layoutRows(layout, onLayout);
  /* Milestones are the list's groups: a board has none to fold. */
  if (layout !== "list") return rows;
  return [
    ...rows,
    { kind: "rule", key: "fold-rule" },
    {
      key: "fold",
      label: "Fold finished milestones",
      box: true,
      checked: foldFinished,
      stay: true,
      data: { "data-dag-project-fold": "" },
      onPick: () => writePref(PROJECT_FOLD, foldFinished ? "0" : null),
    },
  ];
}

/** A task's milestone, in its menu on the project's page: the project's, ticked, and *No milestone*. */
function assignRows(
  milestones: readonly Milestone[],
  now: string | undefined,
  pick: (milestone: string | null) => void,
): MenuRow[] {
  if (!milestones.length) return [];
  const has = milestones.find((m) => now !== undefined && nameKey(m.name) === nameKey(now));
  const item = (key: string, label: string, value: string | null, checked: boolean): MenuRow => ({
    key: `milestone-${key}`,
    label,
    checked,
    data: { "data-dag-task-menu-milestone": value ?? "" },
    onPick: () => {
      if (!checked) pick(value);
    },
  });
  return [
    { kind: "rule", key: "milestone-rule" },
    { kind: "heading", key: "milestone-head", label: "Milestone" },
    item("none", "No milestone", null, now === undefined),
    ...milestones.map((m) => item(nameKey(m.name), m.name, m.name, m === has)),
  ];
}

/**
 * The changes this page makes to milestones: the project's `milestones:` through the page's save, and
 * each named task's `milestone:` through its own write, with a word at the foot for any refused.
 */
function useMilestoneWrites(
  project: Project,
  members: readonly ProjectRow[],
  writes: TaskWrites,
  locked: boolean,
  onWrite: (change: ProjectChange) => void,
) {
  /* The project and its tasks as of now, for an Undo pressed a while later. */
  const now = useRef({ project, members });
  now.current = { project, members };
  const { setNotice } = writes;
  return useMemo(() => {
    const lines = async (names: readonly string[], milestone: string | null) => {
      const got = await Promise.all(names.map((n) => setTask(n, { milestone })));
      const refused = got.filter((g) => g === undefined).length;
      if (refused) setNotice({ text: `${refused} of ${names.length} tasks could not be changed. Try again.` });
      return refused;
    };
    return {
      assign: async (row: Row, milestone: string | null) => {
        if (locked) return refuseLocked();
        await lines([row.name], milestone);
      },
      save: async (next: Milestone, was: string | null) => {
        if (locked) return refuseLocked();
        const { project: p, members: m } = now.current;
        onWrite({ milestones: withMilestone(p.milestones ?? [], next, was ?? undefined) });
        /* Only a name that compares differently leaves its tasks behind: case alone does not. */
        if (was !== null && nameKey(was) !== nameKey(next.name)) await lines(atMilestone(m, was), next.name.trim());
      },
      remove: async (milestone: string) => {
        if (locked) return refuseLocked();
        const { project: p, members: m } = now.current;
        const list = p.milestones ?? [];
        const at = list.findIndex((x) => nameKey(x.name) === nameKey(milestone));
        const gone = list[at];
        if (!gone) return;
        const named = atMilestone(m, milestone);
        onWrite({ milestones: withoutMilestone(list, milestone) });
        const refused = await lines(named, null);
        if (refused) return;
        const left = named.length ? `: ${named.length === 1 ? "1 task is" : `${named.length} tasks are`} in no milestone` : "";
        setNotice({
          text: `Removed the milestone ${gone.name}${left}`,
          undo: () => {
            const back = [...withoutMilestone(now.current.project.milestones ?? [], gone.name)];
            back.splice(at, 0, gone);
            onWrite({ milestones: back });
            void lines(named, gone.name);
          },
        });
      },
    };
  }, [locked, onWrite, setNotice]);
}

/**
 * One group of a project's page: a milestone under its name, its date and what it holds, or the tasks
 * that name none. The heading is the twisty — the pointer and the keyboard fold and open it — and a
 * milestone has its `⋯` beside it. A milestone's date that has passed with work left says so.
 */
function Group({
  group,
  label,
  folded,
  onToggle,
  onMore,
  children,
}: {
  group: MilestoneGroup<unknown>;
  label: string;
  folded: boolean;
  onToggle(): void;
  onMore?(opener: HTMLElement): void;
  children: React.ReactNode;
}) {
  const date = group.milestone?.date;
  const late = !!date && date < today() && !group.finished && group.rows.length > 0;
  const holds = holdsWords(group, folded);
  return (
    <section
      className="dag-projectpage__group"
      data-dag-milestone={group.milestone?.name ?? ""}
      data-dag-milestone-folded={folded ? "" : undefined}
    >
      <h2 className="dag-projectpage__head">
        <button
          type="button"
          className="dag-projectpage__twisty"
          aria-expanded={!folded}
          data-dag-milestone-twisty={group.milestone?.name ?? ""}
          onClick={onToggle}
        >
          <ChevronDown size={14} strokeWidth={2} aria-hidden="true" />
          <span className="dag-projectpage__name">{label}</span>
          {date ? (
            <span
              className={late ? "dag-projectpage__date dag-task-due" : "dag-projectpage__date"}
              data-dag-milestone-date={date}
              data-overdue={late ? "" : undefined}
              data-late={late ? "" : undefined}
            >
              {late ? overdueText(date) : dueText(date)}
            </span>
          ) : null}
          <span className="dag-projectpage__holds" data-dag-milestone-holds={`${group.done}/${group.total}`}>
            {holds}
          </span>
        </button>
        {onMore ? (
          <IconButton
            size="sm"
            className="dag-projectpage__more"
            aria-label={`${label}: more`}
            aria-haspopup="menu"
            data-dag-milestone-more={group.milestone?.name ?? ""}
            onClick={(e) => onMore(e.currentTarget)}
          >
            <MoreHorizontal size={14} strokeWidth={2} aria-hidden="true" />
          </IconButton>
        ) : (
          /* Where a milestone's ⋯ is, so every heading's count ends at the same x. */
          <span className="dag-projectpage__more" aria-hidden="true" />
        )}
      </h2>
      {folded ? null : children}
    </section>
  );
}

/** A milestone's name and date, new or changed. Enter saves; a name that cannot be kept says why. */
function MilestoneDialog({
  milestones,
  was,
  onClose,
  onSave,
}: {
  milestones: readonly Milestone[];
  was: string | null;
  onClose(): void;
  onSave(next: Milestone): void;
}) {
  const had = was === null ? undefined : milestones.find((m) => nameKey(m.name) === nameKey(was));
  const [name, setName] = useState(had?.name ?? "");
  const [date, setDate] = useState(had?.date ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.focus(), []);
  const heading = had ? `Milestone ${had.name}` : "New milestone";
  return (
    <Dialog
      scrim={{ "data-dag-milestone-dialog": "" }}
      onClose={onClose}
      className="dag-settings dag-task-dialog dag-milestone-dialog"
      aria-label={heading}
    >
      <TaskDialogHead title={heading} onClose={onClose} />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const wrong = milestoneNameProblem(name, milestones, had?.name);
          if (wrong) return setProblem(wrong);
          onSave(date ? { name: name.trim(), date } : { name: name.trim() });
        }}
      >
        <div className="dag-task-dialog__body">
          <input
            ref={field}
            type="text"
            className="dag-task-dialog__title"
            placeholder="Milestone name"
            aria-label="Name"
            value={name}
            data-dag-milestone-name=""
            onChange={(e) => {
              setName(e.target.value);
              setProblem(null);
            }}
          />
          <label className="dag-milestone-dialog__date">
            <span>Date</span>
            <input type="date" value={date} data-dag-milestone-day="" onChange={(e) => setDate(e.target.value)} />
          </label>
          {problem ? (
            <p className="dag-tasks__add-problem" role="alert" data-dag-milestone-problem="">
              {problem}
            </p>
          ) : null}
        </div>
        <footer className="dag-settings__foot dag-task-dialog__foot">
          <span className="dag-toolbar__spacer" />
          <Button type="submit" variant="primary" data-dag-milestone-save="">
            {had ? "Save" : "Add milestone"}
          </Button>
        </footer>
      </form>
    </Dialog>
  );
}
