import { X } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";

import type { Spot } from "@/calendar/menu";
import { numberText, PRIORITY_LABEL, STATE_LABEL, overdue, type Task, type TaskChange, type TaskFacts } from "@/note/task";

import { LineItem, LineWord, shutMenu } from "./FileLine";
import { ProjectChip } from "./ProjectBar";
import { PropLine, PropNone, PropPress, PropSection } from "./PropLine";
import { dueText, overdueText, PriorityMark, TaskGlyph } from "./TaskGlyph";
import { dueRows, priorityRows, projectRows, showDatePicker, statusRows, type ProjectChoice } from "./taskMenus";
import { TasksMenu, under, type MenuRow } from "./TasksMenu";
import { changedWords, dueDistance, waitingOn } from "./taskModel";
import { dayRows, PlanMark, usePlanNow, weekRows, weekSpan, weekWords } from "./TaskPlan";
import { planChangeFor, type PlanChange, type PlanNow } from "@/note/plan";

/**
 * A task's properties on its own page (#311), two ways: **in Details** (#670), one property line
 * each — status, priority, project, the plan, the two dates, then what the listing knows (check
 * items, when it changed) — and **the key few as words on the property line under its title** (#679),
 * whether Details is open or not. Both open the same menus and write through the note's own save
 * (`changeTask` in `NoteView`), the project too: choosing one writes the task's `project:` line, and
 * the file stays where it is (#719).
 */

export interface TaskProps {
  task: Task;
  editable: boolean;
  onChange(change: TaskChange): void;
  /** The projects a task can be in, and the one it is in now, by its note's name. */
  projects: readonly ProjectChoice[];
  project: string | null;
  onProject(name: string | null): void;
  /** What is wrong with the task's project line, in words: no project by that name, or a milestone it lacks. */
  problem?: string;
  /** What the listing knows beside the frontmatter: check items, when the file changed. */
  facts?: TaskFacts;
  /** The note's id, for what links here. */
  id?: string | null;
  /** The task it is a sub-task of (#718), from the listing: its title, or `null` when it is gone. */
  parent?: ParentLine;
}

/** A sub-task's parent as its page names it: the number its `parent:` line says, and that task's title — `null` once it is gone. */
export interface ParentLine {
  number: number;
  title: string | null;
}

/**
 * A sub-task's parent, in words (#718): *#31 Ship the pricing page*, or — when no task in the vault
 * carries that number any more, trashed or never there — a sentence saying so. Not an error: the
 * sub-task is a task of its own, and the line stays in its file until someone changes it.
 */
function ParentWords({ parent }: { parent: ParentLine }) {
  if (parent.title === null)
    return (
      <span className="dag-taskpanel__muted" data-dag-taskbar-parent="gone">
        Its parent, {numberText(parent.number)}, is gone: it was moved to the trash or is not in this vault.
      </span>
    );
  return (
    <span data-dag-taskbar-parent={parent.number}>
      Sub-task of {numberText(parent.number)} {parent.title}
    </span>
  );
}

type Field = "status" | "priority" | "project" | "due" | "start" | "week" | "day";

/** The menu a property opens, and the date inputs *Pick a date…* opens the browser's picker on. */
function useMenus({ task, onChange, projects, project, onProject }: TaskProps) {
  const [menu, setMenu] = useState<{ field: Field; at: Spot; opener: HTMLElement } | null>(null);
  const now = usePlanNow();
  /* A week and a day are written together, under the rule that keeps the day inside its week (#720). */
  const plan = (change: PlanChange) => onChange(planChangeFor(task, change, now.weekStart));
  const dates = { due: useRef<HTMLInputElement>(null), start: useRef<HTMLInputElement>(null) };
  const rows = (field: Field): MenuRow[] => {
    switch (field) {
      case "status":
        return statusRows(task.state, (state) => state !== task.state && onChange({ state }));
      case "priority":
        return priorityRows(task.priority ?? null, (priority) => priority !== (task.priority ?? null) && onChange({ priority }));
      case "project":
        return projectRows(projects, project, (name) => name !== project && onProject(name));
      case "due":
        return dueRows(
          task.due ?? null,
          (due) => onChange({ due }),
          () => showDatePicker(dates.due.current),
        );
      case "start":
        return dueRows(
          task.start ?? null,
          (start) => onChange({ start }),
          () => showDatePicker(dates.start.current),
        );
      case "week":
        return weekRows(task, now, plan);
      case "day":
        return dayRows(task, now, plan);
    }
  };
  const open = (field: Field) => (e: { currentTarget: HTMLElement }) =>
    setMenu({ field, at: under(e.currentTarget), opener: e.currentTarget });
  const element = menu ? (
    <TasksMenu
      at={menu.at}
      label={
        {
          status: "Status",
          priority: "Priority",
          project: "Project",
          due: "Due date",
          start: "Start date",
          week: "Week",
          day: "Day",
        }[menu.field]
      }
      data={{ "data-dag-taskbar-menu": menu.field }}
      opener={menu.opener}
      onClose={() => shutMenu(menu.opener, () => setMenu(null))}
      rows={rows(menu.field)}
    />
  ) : null;
  /* Out of sight, and there for *Pick a date…* to open the browser's own picker on. */
  const pickers = (["due", "start"] as const).map((f) => (
    <input
      key={f}
      ref={dates[f]}
      type="date"
      className="dag-tasks-pills__date"
      tabIndex={-1}
      aria-hidden="true"
      value={task[f] ?? ""}
      onChange={(e) => onChange({ [f]: e.target.value || null })}
    />
  ));
  return { open, element, pickers, now, showing: menu?.field };
}

/**
 * A task's properties in Details (#670): one property line each, in the task model's order (T2 and
 * T3) — its number and parent, status, priority, project, who, week and day, the two dates, its tags,
 * then what the listing knows (check items, when it changed). Every value is pressed to change it and
 * writes through the note's own save, as the line of pills above the text does.
 */
export function TaskPanel(props: TaskProps) {
  const { task, editable, onChange, projects, project, facts, parent } = props;
  const { open, element, now } = useMenus(props);
  const chosen = project ? projects.find((p) => p.name === project) : undefined;
  const pick = (field: Field, value: string, children: ReactNode, label: string) => (
    <PropPress {...{ [`data-dag-taskbar-${field}`]: value }} aria-label={label} disabled={!editable} onClick={open(field)}>
      {children}
    </PropPress>
  );
  return (
    <PropSection label="Task" hook="task" data={{ "data-dag-taskbar": task.state }}>
      {task.number ? (
        <PropLine name="Number" hook="number">
          <span data-dag-taskbar-number={task.number}>{numberText(task.number)}</span>
        </PropLine>
      ) : null}
      {parent ? (
        <PropLine name="Parent" hook="parent">
          <ParentWords parent={parent} />
        </PropLine>
      ) : null}
      <PropLine name="Status" hook="status">
        {pick(
          "status",
          task.state,
          <>
            <TaskGlyph state={task.state} />
            {STATE_LABEL[task.state]}
          </>,
          `Status: ${STATE_LABEL[task.state]}`,
        )}
      </PropLine>
      <PropLine name="Priority" hook="priority">
        {pick(
          "priority",
          task.priority ?? "none",
          <>
            <PriorityMark priority={task.priority} size={14} />
            {task.priority ? PRIORITY_LABEL[task.priority] : <PropNone />}
          </>,
          `Priority: ${task.priority ? PRIORITY_LABEL[task.priority] : "none"}`,
        )}
      </PropLine>
      <PropLine
        name="Project"
        hook="project"
        said={props.problem ? <span data-dag-taskbar-project-problem="">{props.problem}</span> : undefined}
      >
        {pick(
          "project",
          project ?? "",
          chosen ? <ProjectChip project={chosen.project} title={chosen.title} /> : <PropNone />,
          `Project: ${chosen ? chosen.title : "none"}`,
        )}
      </PropLine>
      {task.who ? (
        <PropLine name="Who" hook="who">
          <span data-dag-taskbar-who={task.who}>{task.who}</span>
        </PropLine>
      ) : null}
      <PlanRows task={task} now={now} pick={pick} />
      <PropLine name="Starts" hook="start" htmlFor={`${props.id ?? "task"}-start`}>
        <DateField
          id={`${props.id ?? "task"}-start`}
          value={task.start}
          max={task.due}
          editable={editable}
          hook="data-dag-taskbar-start"
          label="Start date"
          onChange={(start) => onChange({ start })}
        />
      </PropLine>
      <DueLine task={task} editable={editable} id={`${props.id ?? "task"}-due`} onChange={onChange} />
      <ItemsLine facts={facts} />
      <PropLine name="Changed" hook="changed">
        <span className="dag-propline__none">
          {facts?.changed ? (
            <span title={new Date(facts.changed).toLocaleString()}>{changedWords(facts.changed)}</span>
          ) : (
            "just now"
          )}
        </span>
      </PropLine>
      {element}
    </PropSection>
  );
}

/**
 * A task's words on the property line under its title (#679, decisions 4.2 and 5.3): its status with
 * the state mark in front, its priority, its project and its due date, each pressed to open the menu
 * Details opens for it, writing through the same `onChange`. A property not set is its name, quiet,
 * so it can be set from here. *Overdue, Tue 1 Dec* and *Waiting for you* are heavy: they need the
 * person. The rest — the plan, the start, who, the parent — is in Details. Items of a {@link FileLine},
 * which the page draws round these and the file's tags.
 */
export function TaskWords(props: TaskProps) {
  const { task, editable, projects, project } = props;
  const { open, element, pickers, showing } = useMenus(props);
  const chosen = project ? projects.find((p) => p.name === project) : undefined;
  const late = overdue(task);
  const waiting = waitingOn(task);
  const word = (
    field: Field,
    value: string,
    children: ReactNode,
    label: string,
    how: { needs?: boolean; unset?: boolean } = {},
  ) => (
    <LineWord
      {...{ [`data-dag-fileline-${field}`]: value }}
      aria-label={label}
      aria-expanded={showing === field}
      disabled={!editable}
      needs={how.needs}
      unset={how.unset}
      onClick={open(field)}
    >
      {children}
    </LineWord>
  );
  return (
    <>
      <LineItem hook="status">
        {word(
          "status",
          task.state,
          <>
            <TaskGlyph state={task.state} />
            {waiting ? "Waiting for you" : STATE_LABEL[task.state]}
          </>,
          `Status: ${STATE_LABEL[task.state]}${waiting ? ", waiting for you" : ""}`,
          { needs: waiting },
        )}
      </LineItem>
      <LineItem hook="priority">
        {word(
          "priority",
          task.priority ?? "none",
          task.priority ? PRIORITY_LABEL[task.priority] : "Priority",
          `Priority: ${task.priority ? PRIORITY_LABEL[task.priority] : "none"}`,
          { unset: !task.priority },
        )}
      </LineItem>
      <LineItem hook="project">
        {word("project", project ?? "", chosen ? chosen.title : "Project", `Project: ${chosen ? chosen.title : "none"}`, {
          unset: !chosen,
        })}
      </LineItem>
      <LineItem hook="due">
        {word(
          "due",
          task.due ?? "",
          task.due ? (late ? overdueText(task.due) : `Due ${dueWords(task.due)}`) : "Due date",
          `Due date: ${task.due ?? "none"}${late ? ", overdue" : ""}`,
          { needs: late, unset: !task.due },
        )}
        {pickers}
        {element}
      </LineItem>
    </>
  );
}

/** A due date after the word *Due*: *Due today*, *Due Fri 4 Dec* — a day's name keeps its capital. */
const dueWords = (due: string): string => {
  const text = dueText(due);
  return text === "Today" || text === "Tomorrow" || text === "Yesterday" ? text.toLowerCase() : text;
};

type PickFn = (field: Field, value: string, children: ReactNode, label: string) => ReactNode;

/** The *Due* line: how far off it is, the date, and the way to take it off. */
function DueLine({
  task,
  editable,
  id,
  onChange,
}: {
  task: Task;
  editable: boolean;
  id: string;
  onChange(change: TaskChange): void;
}) {
  const late = overdue(task);
  return (
    <PropLine name="Due" hook="due" htmlFor={id}>
      {task.due ? (
        <span className="dag-taskpanel__distance" data-late={late ? "" : undefined} data-dag-taskbar-distance="">
          {dueDistance(task.due, task.state)}
        </span>
      ) : null}
      <DateField
        id={id}
        value={task.due}
        min={task.start}
        editable={editable}
        hook="data-dag-taskbar-due"
        label="Due date"
        late={late}
        onChange={(due) => onChange({ due })}
      />
      {task.due ? (
        <button
          type="button"
          className="dag-taskbar__clear"
          data-dag-taskbar-clear-due=""
          aria-label="Take the due date off"
          disabled={!editable}
          onClick={() => onChange({ due: null })}
        >
          <X size={14} strokeWidth={2} aria-hidden="true" />
        </button>
      ) : null}
    </PropLine>
  );
}

/** The *Check items* line: how many of the note's check items are ticked, as a bar and in words. */
function ItemsLine({ facts }: { facts?: TaskFacts }) {
  return (
    <PropLine name="Check items" hook="items">
      <span data-dag-taskbar-items={facts?.items ? `${facts.items.done}/${facts.items.total}` : ""}>
        {facts?.items ? (
          <>
            <span className="dag-tasks__bar-track" aria-hidden="true">
              <span className="dag-tasks__bar-fill" style={{ width: `${(facts.items.done / facts.items.total) * 100}%` }} />
            </span>
            {facts.items.done} of {facts.items.total}
          </>
        ) : (
          <PropNone />
        )}
      </span>
    </PropLine>
  );
}

/** The *Week* and *Day* lines (#720), and what the plan says today beside the week. */
function PlanRows({ task, now, pick }: { task: Task; now: PlanNow; pick: PickFn }) {
  const week = task.week ? (
    <span title={`${task.week}, ${weekSpan(task.week, now.weekStart)}`}>{weekWords(task.week, now)}</span>
  ) : (
    <PropNone />
  );
  const day = task.day ? <span>{dueText(task.day, now.today)}</span> : <PropNone />;
  return (
    <>
      <PropLine name="Week" hook="week">
        <PlanMark task={task} now={now} hook="data-dag-taskbar-plan" />
        {pick("week", task.week ?? "", week, `Week: ${task.week ?? "none"}`)}
      </PropLine>
      <PropLine name="Day" hook="day">
        {pick("day", task.day ?? "", day, `Day: ${task.day ?? "none"}`)}
      </PropLine>
    </>
  );
}

/**
 * A date in a properties list: the browser's own date input, which knows the person's locale
 * and keyboard — but an empty one says *Empty*, as Notion's does, rather than `mm/dd/yyyy` in the
 * colour of a value. An overdue one is marked in the input itself.
 */
function DateField({
  id,
  value,
  max,
  min,
  editable,
  hook,
  label,
  late,
  onChange,
}: {
  id?: string;
  value?: string | null;
  max?: string;
  min?: string;
  editable: boolean;
  hook: string;
  label: string;
  late?: boolean;
  onChange(next: string | null): void;
}) {
  return (
    <span className={value ? "dag-facts__date" : "dag-facts__date dag-facts__date--empty"} data-late={late ? "" : undefined}>
      <input
        id={id}
        type="date"
        className="dag-propline__field"
        value={value ?? ""}
        max={max}
        min={min}
        disabled={!editable}
        aria-label={label}
        title={late ? "Overdue" : undefined}
        {...{ [hook]: "" }}
        onChange={(e) => onChange(e.target.value || null)}
      />
      {value ? null : (
        <span className="dag-facts__empty" aria-hidden="true">
          Empty
        </span>
      )}
    </span>
  );
}
