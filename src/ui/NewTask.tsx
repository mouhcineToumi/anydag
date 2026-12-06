import { CalendarDays, Folder, Plus, SquareCheckBig, X } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";

import { createNote, type Made } from "@/board/useBoard";
import type { Spot } from "@/calendar/menu";
import { withJoin } from "@/note/project";
import { withTags } from "@/note/tags";
import {
  landingOf,
  PRIORITY_LABEL,
  STATE_LABEL,
  TASKS_FOLDER_DEFAULT,
  titleStem,
  withTask,
  type Priority,
  type TaskState,
} from "@/note/task";
import { LOCK_HINT, refuseLocked } from "@/settings/lock";

import { Button, IconButton } from "./controls";
import { Dialog } from "./Dialog";
import { NotMadeToast } from "./NotMade";
import { ProjectGlyph } from "./ProjectBar";
import { dueRows, priorityRows, projectRows, showDatePicker, statusRows, type ProjectChoice } from "./taskMenus";
import { dueText, PriorityMark, TaskGlyph } from "./TaskGlyph";
import { TasksMenu, under, type MenuRow } from "./TasksMenu";

/**
 * Making a task (#311), two ways that write the same file: the **New task row** at the top of the
 * list, for the quick one typed between two others, and the **New task dialog** (`C`, or the top
 * bar's button), for the one with a description. Both carry the same pills — status, priority,
 * project, due date — and both make one `POST /__board/create` with every line already in the
 * frontmatter, so a task is never written twice to be made.
 *
 * A project is a line, not a place: choosing one writes the task's `project:` line, and the file goes
 * in the vault's tasks folder whatever the project (#719, `docs/architecture/tasks-projects-calendar.md`,
 * *Projects*).
 */

/** What a task being made says so far. `project` is the project's note, by name; `null` is none. */
export interface NewTaskDraft {
  title: string;
  state: TaskState;
  /** The folder it is made in: the vault's tasks folder (#716), whatever its project. */
  folder?: string;
  priority: Priority | null;
  project: string | null;
  due: string | null;
  /** The week it is made into: a task made on *This week* lands in it (#726), unless its state is Inbox or Backlog. */
  week?: string;
  /** The tags it is made with: the one the Tasks page is showing, so a task made there stays in view. */
  tags?: readonly string[];
}

/**
 * A task being made in `project` (its note's name, else none), with an explicit `state` — a group's
 * `+` or This week's Todo — and in `week` when the place is This week. **Where it is made is where it
 * lands** (T4.0): in This week Todo and in that week, in a project its Backlog, and anywhere else
 * Inbox (`landingOf`). A week is written only for a state that is planned (not Inbox or Backlog).
 */
export const blankDraft = (project: string | null = null, state?: TaskState, week?: string): NewTaskDraft => {
  const landing = landingOf({ ...(project ? { project } : {}), ...(week ? { week } : {}) });
  return {
    title: "",
    state: state ?? landing.state,
    priority: null,
    project,
    due: null,
    ...(landing.week ? { week: landing.week } : {}),
  };
};

/**
 * The text a new task's file starts as: its title, its lines, and the description under them. The
 * title is written as the frontmatter's, which is what the server names the file after. `called` is
 * what its project is called — the name its `project:` line says (#719).
 */
export function newTaskText(d: NewTaskDraft, description = "", called?: string): string {
  const body = description.trim() ? `${description.trim()}\n` : "";
  let text = withTask(`---\ntitle: ${JSON.stringify(d.title.trim())}\n---\n${body}`, {
    kind: "task",
    state: d.state,
    ...(d.priority ? { priority: d.priority } : {}),
    ...(d.due ? { due: d.due } : {}),
    ...(d.week && d.state !== "inbox" && d.state !== "backlog" ? { week: d.week } : {}),
  });
  if (d.project && called) text = withJoin(text, { project: called });
  return d.tags?.length ? withTags(text, { add: d.tags }) : text;
}

/**
 * Where a new task's file goes: named after its title, in the vault's tasks folder (`Tasks` unless
 * Settings names another, #716) — in a project or not, since a project is a line (#719). The server
 * gives it its number.
 */
export function newTaskName(d: NewTaskDraft): string {
  const stem = titleStem(d.title) || "untitled";
  const folder = d.folder ?? TASKS_FOLDER_DEFAULT;
  return folder ? `${folder}/${stem}` : stem;
}

const makeTask = (d: NewTaskDraft, projects: readonly ProjectChoice[], description = ""): Promise<Made> =>
  createNote(newTaskName(d), newTaskText(d, description, projects.find((p) => p.name === d.project)?.title));

type Field = "status" | "priority" | "project" | "due";

/**
 * The four pills a task being made carries. An unset one is dashed and says what it is (*Priority*,
 * *No project*, *Due date*); a set one is solid and says its value. Each opens the same menu its
 * column does on a row, with the same icons. `status` is drawn only where it is asked for: the
 * dialog always, the row only when a group's `+` set one other than To do.
 */
function TaskPills({
  draft,
  onDraft,
  projects,
  hook,
  status = true,
  fixedProject = false,
}: {
  draft: NewTaskDraft;
  onDraft(next: NewTaskDraft): void;
  projects: readonly ProjectChoice[];
  /** The attribute prefix the suite finds the pills by: `data-dag-task-<hook>-priority`. */
  hook: "new" | "dialog";
  status?: boolean;
  /** The project is the page's, so it has no pill: a project's page (#728). */
  fixedProject?: boolean;
}) {
  const [menu, setMenu] = useState<{ field: Field; at: Spot } | null>(null);
  const date = useRef<HTMLInputElement>(null);
  const project = draft.project ? projects.find((p) => p.name === draft.project) : undefined;
  const open = (field: Field) => (e: { currentTarget: Element }) => setMenu({ field, at: under(e.currentTarget) });
  const set = (change: Partial<NewTaskDraft>) => onDraft({ ...draft, ...change });

  const rows = (field: Field): MenuRow[] => {
    switch (field) {
      case "status":
        return statusRows(draft.state, (state) => set({ state }));
      case "priority":
        return priorityRows(draft.priority, (priority) => set({ priority }));
      case "project":
        return projectRows(projects, draft.project, (project) => set({ project }));
      case "due":
        return dueRows(
          draft.due,
          (due) => set({ due }),
          () => showDatePicker(date.current),
        );
    }
  };

  const pill = (field: Field, isSet: boolean, icon: ReactNode, label: string, name: string) => (
    <button
      type="button"
      className="dag-tasks-pill"
      data-set={isSet ? "" : undefined}
      {...{ [`data-dag-task-${hook}-${field}`]: pillValue(field) }}
      aria-haspopup="menu"
      aria-label={name}
      onClick={open(field)}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
  const pillValue = (field: Field): string => {
    switch (field) {
      case "status":
        return draft.state;
      case "priority":
        return draft.priority ?? "none";
      case "project":
        return draft.project ?? "";
      case "due":
        return draft.due ?? "";
    }
  };

  return (
    <span className="dag-tasks-pills">
      {status
        ? pill("status", true, <TaskGlyph state={draft.state} />, STATE_LABEL[draft.state], `Status: ${STATE_LABEL[draft.state]}`)
        : null}
      {pill(
        "priority",
        draft.priority !== null,
        <PriorityMark priority={draft.priority ?? undefined} size={14} />,
        draft.priority ? PRIORITY_LABEL[draft.priority] : "Priority",
        `Priority: ${draft.priority ? PRIORITY_LABEL[draft.priority] : "none"}`,
      )}
      {fixedProject
        ? null
        : pill(
            "project",
            project !== undefined,
            project ? <ProjectGlyph project={project.project} /> : <Folder size={14} strokeWidth={2} aria-hidden="true" />,
            project ? project.title : "No project",
            `Project: ${project ? project.title : "none"}`,
          )}
      {pill(
        "due",
        draft.due !== null,
        <CalendarDays size={14} strokeWidth={2} aria-hidden="true" />,
        draft.due ? dueText(draft.due) : "Due date",
        `Due date: ${draft.due ?? "none"}`,
      )}
      <input
        ref={date}
        type="date"
        className="dag-tasks-pills__date"
        tabIndex={-1}
        aria-hidden="true"
        value={draft.due ?? ""}
        onChange={(e) => set({ due: e.target.value || null })}
      />
      {menu ? (
        <TasksMenu
          at={menu.at}
          label={menu.field === "due" ? "Due date" : menu.field[0]!.toUpperCase() + menu.field.slice(1)}
          data={{ [`data-dag-task-${hook}-menu`]: menu.field }}
          onClose={() => setMenu(null)}
          rows={rows(menu.field)}
        />
      ) : null}
    </span>
  );
}

/**
 * The New task row: the first line of the list. `N` puts the caret in it; Enter adds the task and
 * keeps the row open for the next, with the pills as they were; shift+Enter adds it and opens its
 * page; Tab walks to the pills; Escape clears the title and leaves. A create that did not land keeps
 * the title and says so as the quick capture does (#850): the toast *Not made: <title>. <why>* with
 * *Try again* (`NotMade.tsx`) — or, while read only, the top bar's *Read only* pill shaking.
 */
export function NewTaskRow({
  draft,
  onDraft,
  projects,
  locked,
  field,
  onMade,
  placeholder = "New task",
  fixedProject = false,
}: {
  draft: NewTaskDraft;
  onDraft(next: NewTaskDraft): void;
  projects: readonly ProjectChoice[];
  locked: boolean;
  field: RefObject<HTMLInputElement | null>;
  /** A task was made: by name, and whether to open it. */
  onMade(name: string, open: boolean): void;
  placeholder?: string;
  /** Every task typed here is one project's, which no pill changes. */
  fixedProject?: boolean;
}) {
  /** The create that did not land: what was typed, and why. The title itself stays in the row. */
  const [problem, setProblem] = useState<{ title: string; why: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const status = draft.state;
  /* The box is disabled while a create is in flight, which takes the caret out of it: it goes back
     once the box is enabled again, in an effect, since a frame scheduled at the answer can run before
     React has drawn the box enabled, and an input that is disabled takes no focus. */
  const refocus = useRef(false);
  useEffect(() => {
    if (busy || !refocus.current) return;
    refocus.current = false;
    field.current?.focus();
  }, [busy, field]);

  const make = async (open: boolean) => {
    if (!draft.title.trim() || busy) return;
    if (locked) {
      refuseLocked();
      setProblem(null);
      return;
    }
    setBusy(true);
    setProblem(null);
    const made = await makeTask(draft, projects);
    refocus.current = true;
    setBusy(false);
    if ("error" in made) return setProblem({ title: draft.title.trim(), why: made.error });
    onDraft({ ...draft, title: "" });
    onMade(made.name, open);
  };

  return (
    <div className="dag-tasks-new" data-dag-task-new="">
      <div
        className="dag-tasks-new__row"
        data-dag-readonly-blocked={locked ? "" : undefined}
        title={locked ? LOCK_HINT : undefined}
      >
        <label className="dag-tasks-new__label" data-dag-task-add-row={status}>
          <Plus size={14} strokeWidth={2} aria-hidden="true" />
          <input
            ref={field}
            type="text"
            className="dag-tasks-new__title"
            placeholder={placeholder}
            aria-label={`New task${status === "todo" ? "" : ` in ${STATE_LABEL[status]}`}: type a title and press Enter`}
            value={draft.title}
            disabled={busy}
            data-dag-task-add={status}
            onChange={(e) => onDraft({ ...draft, title: e.target.value })}
            onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void make(e.shiftKey);
              } else if (e.key === "Escape") {
                e.preventDefault();
                onDraft({ ...draft, title: "" });
                setProblem(null);
                e.currentTarget.blur();
              }
            }}
          />
        </label>
        <TaskPills
          draft={draft}
          onDraft={onDraft}
          projects={projects}
          hook="new"
          status={status !== "todo" && !fixedProject}
          fixedProject={fixedProject}
        />
        <kbd className="dag-tasks-kbd dag-tasks-new__key" aria-hidden="true">
          N
        </kbd>
      </div>
      <p className="dag-tasks-new__hint" aria-hidden="true">
        <span>
          <kbd className="dag-tasks-kbd">Enter</kbd> adds it and keeps the row open
        </span>
        <span>
          <kbd className="dag-tasks-kbd">Shift</kbd> <kbd className="dag-tasks-kbd">Enter</kbd> adds it and opens its page
        </span>
        <span>
          <kbd className="dag-tasks-kbd">Tab</kbd> {fixedProject ? "priority, due date" : "priority, project, due date"}
        </span>
        <span>
          <kbd className="dag-tasks-kbd">Esc</kbd> leaves
        </span>
      </p>
      {problem ? (
        <NotMadeToast
          icon={SquareCheckBig}
          title={problem.title}
          why={problem.why}
          onDismiss={() => setProblem(null)}
          onRetry={() => void make(false)}
        />
      ) : null}
    </div>
  );
}

/** The head of a short dialog of the module: what it is, and its way out. */
export function TaskDialogHead({
  title,
  busy,
  onClose,
  ...close
}: {
  title: string;
  /** A write is in flight: it stays until it lands. */
  busy?: boolean;
  onClose(): void;
} & Record<`data-${string}`, string>) {
  return (
    <header className="dag-task-dialog__head">
      <span>{title}</span>
      <span className="dag-toolbar__spacer" />
      <IconButton aria-label="Close" shortcut="Escape" size="sm" disabled={busy} onClick={onClose} {...close}>
        <X size={14} strokeWidth={2} aria-hidden="true" />
      </IconButton>
    </header>
  );
}

/**
 * The New task dialog: a title, a description, the four pills, and *Keep this open for the next
 * one*. Enter in the title makes it (ctrl+Enter anywhere), *Create and open* opens it as a press on
 * its row does — beside the list where there is room (#727). The description is the note's body,
 * written as it is typed — Markdown, the note's own.
 */
export function NewTaskDialog({
  initial,
  projects,
  onClose,
  onMade,
}: {
  initial: NewTaskDraft;
  projects: readonly ProjectChoice[];
  onClose(): void;
  onMade(name: string, open: boolean): void;
}) {
  const [draft, setDraft] = useState<NewTaskDraft>(initial);
  const [description, setDescription] = useState("");
  const [keep, setKeep] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const title = useRef<HTMLInputElement>(null);

  useEffect(() => title.current?.focus(), []);

  const make = async (open: boolean) => {
    if (!draft.title.trim() || busy) return;
    setBusy(true);
    setProblem(null);
    const made = await makeTask(draft, projects, description);
    setBusy(false);
    if ("error" in made) return setProblem(made.error);
    onMade(made.name, open);
    if (open || !keep) return onClose();
    /* The next one: a clean title and description, and the pills as they were. */
    setDraft((d) => ({ ...d, title: "" }));
    setDescription("");
    requestAnimationFrame(() => title.current?.focus());
  };

  return (
    <Dialog
      scrim={{ "data-dag-task-dialog": "" }}
      onClose={busy ? undefined : onClose}
      className="dag-settings dag-task-dialog"
      aria-label="New task"
      aria-busy={busy || undefined}
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          void make(false);
        }
      }}
    >
      <TaskDialogHead title="New task" busy={busy} onClose={onClose} data-dag-task-dialog-close="" />
      <div className="dag-task-dialog__body">
        <input
          ref={title}
          type="text"
          className="dag-task-dialog__title"
          placeholder="Task title"
          aria-label="Title"
          value={draft.title}
          data-dag-task-dialog-title=""
          onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) {
              e.preventDefault();
              void make(e.shiftKey);
            }
          }}
        />
        <textarea
          className="dag-task-dialog__description"
          placeholder="Add a description, or leave it empty for a quick task."
          aria-label="Description"
          rows={3}
          value={description}
          data-dag-task-dialog-description=""
          onChange={(e) => setDescription(e.target.value)}
        />
        <TaskPills draft={draft} onDraft={setDraft} projects={projects} hook="dialog" />
        {problem ? (
          <p className="dag-tasks__add-problem" role="alert" data-dag-task-dialog-problem="">
            {problem}
          </p>
        ) : null}
      </div>
      <footer className="dag-settings__foot dag-task-dialog__foot">
        <label className="dag-task-dialog__keep">
          <input type="checkbox" checked={keep} data-dag-task-dialog-keep="" onChange={(e) => setKeep(e.target.checked)} />
          Keep this open for the next one
        </label>
        <span className="dag-toolbar__spacer" />
        <Button data-dag-task-dialog-open="" disabled={busy || !draft.title.trim()} onClick={() => void make(true)}>
          Create and open
        </Button>
        <Button
          variant="primary"
          data-dag-task-dialog-create=""
          disabled={busy || !draft.title.trim()}
          onClick={() => void make(false)}
        >
          Create task <kbd className="dag-tasks-kbd">Enter</kbd>
        </Button>
      </footer>
    </Dialog>
  );
}
