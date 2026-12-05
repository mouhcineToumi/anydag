import { useRef, useState } from "react";

import { CircleCheck, CircleDashed, CircleDot, CirclePause, CircleX, FolderKanban, type LucideIcon } from "lucide-react";

import { PROJECT_STATE_LABEL, PROJECT_STATES, type Project, type ProjectChange, type ProjectState } from "@/note/project";
import { STATE_LABEL, STATES, type TaskState } from "@/note/task";

import type { Spot } from "@/calendar/menu";

import { Button } from "./controls";
import { LineFact, LineItem, LineWord, shutMenu } from "./FileLine";
import { PropLine, PropNone, PropPress, PropSection } from "./PropLine";
import { dueText, TaskGlyph } from "./TaskGlyph";
import { dueRows, showDatePicker } from "./taskMenus";
import { TasksMenu, under, type MenuRow } from "./TasksMenu";

/**
 * A project's marks: its words on the property line of its own page, its Details, the line on a
 * read-only one, and the chip a task row names its project with.
 *
 * A project is a note that says `kind: project`, and a task is in it when its `project:` line names
 * it (#719) — so everything here reads a note's frontmatter or the listing, and nothing stores a
 * membership. A project has no colour (T7.2): it is told by its name. #728 replaces these with the
 * project's own page; until then they read the new model and nothing more.
 */

const STATE_ICON = {
  planned: CircleDashed,
  active: CircleDot,
  paused: CirclePause,
  done: CircleCheck,
  cancelled: CircleX,
} satisfies Record<ProjectState, LucideIcon>;

/** What a project holds, as far as the project's page needs to say: its tasks, counted by state. */
export interface ProjectMembers {
  /** How many tasks naming the project are in each state. */
  counts: Readonly<Record<TaskState, number>>;
  /** How far along it is: the done tasks of every one that is not cancelled. */
  done: number;
  total: number;
  /** What is wrong with it, in words: another project with its name, a milestone a task names that it lacks. */
  problems: readonly string[];
  /** Open the Tasks page filtered to this project. */
  onTasks?(): void;
  /** Open the calendar filtered to this project. */
  onCalendar?(): void;
}

/** A project's mark: the kanban folder, in the chrome's slate — a project has no colour (T7.2). */
export function ProjectGlyph({ size = 14 }: { project?: Project; size?: number }) {
  return <FolderKanban size={size} strokeWidth={2} className="dag-project-glyph" aria-hidden="true" />;
}

/** The five states as a menu's rows, the one in force ticked: Details' and the property line's. */
const stateRows = (project: Project, onChange: (change: ProjectChange) => void): MenuRow[] =>
  PROJECT_STATES.map((state) => {
    const RowIcon = STATE_ICON[state];
    return {
      key: state,
      label: PROJECT_STATE_LABEL[state],
      icon: <RowIcon size={14} strokeWidth={2} aria-hidden="true" />,
      checked: project.state === state,
      data: { "data-dag-projectbar-state": state },
      onPick: () => state !== project.state && onChange({ state }),
    };
  });

/**
 * A project's words on the property line under its title (#679, decision T5.3): its state with its
 * mark in front, pressed to choose one of the five; its target date, pressed for the due date's menu
 * (*Today*, *In a week*, *Pick a date…*); and how far along it is, pressed to open its tasks. The
 * same writer as Details: the note's one save. Items of a `FileLine`.
 */
export function ProjectWords({
  project,
  members,
  onChange,
  editable,
}: {
  project: Project;
  members?: ProjectMembers;
  onChange(change: ProjectChange): void;
  editable: boolean;
}) {
  const [menu, setMenu] = useState<{ of: "state" | "target"; at: Spot; opener: HTMLElement } | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const Icon = STATE_ICON[project.state];
  const open = (of: "state" | "target") => (e: { currentTarget: HTMLElement }) =>
    setMenu({ of, at: under(e.currentTarget), opener: e.currentTarget });
  const rows =
    menu?.of === "target"
      ? dueRows(
          project.target ?? null,
          (target) => target !== (project.target ?? null) && onChange({ target }),
          () => showDatePicker(picker.current),
        )
      : stateRows(project, onChange);
  return (
    <>
      <LineItem hook="project-state">
        <LineWord
          data-dag-fileline-project-state={project.state}
          aria-label={`State: ${PROJECT_STATE_LABEL[project.state]}`}
          aria-expanded={menu?.of === "state"}
          disabled={!editable}
          onClick={open("state")}
        >
          <Icon size={14} strokeWidth={2} aria-hidden="true" />
          {PROJECT_STATE_LABEL[project.state]}
        </LineWord>
      </LineItem>
      <LineItem hook="target">
        <LineWord
          data-dag-fileline-target={project.target ?? ""}
          aria-label={`Target date: ${project.target ?? "none"}`}
          aria-expanded={menu?.of === "target"}
          disabled={!editable}
          unset={!project.target}
          onClick={open("target")}
        >
          {project.target ? `Target ${dueText(project.target)}` : "Target date"}
        </LineWord>
        <input
          ref={picker}
          type="date"
          className="dag-tasks-pills__date"
          tabIndex={-1}
          aria-hidden="true"
          value={project.target ?? ""}
          onChange={(e) => onChange({ target: e.target.value || null })}
        />
      </LineItem>
      {members ? <ProgressWord members={members} /> : null}
      {menu ? (
        <TasksMenu
          at={menu.at}
          label={menu.of === "state" ? "Project state" : "Target date"}
          data={{ "data-dag-projectbar-menu": menu.of }}
          opener={menu.opener}
          onClose={() => shutMenu(menu.opener, () => setMenu(null))}
          rows={rows}
        />
      ) : null}
    </>
  );
}

/** How far along a project is, on its line: *1 of 2 done*, pressed to open its tasks where it can be. */
function ProgressWord({ members }: { members: ProjectMembers }) {
  const counted = STATES.reduce((n, s) => n + members.counts[s], 0);
  const words = counted === 0 ? "No tasks yet" : `${members.done} of ${members.total} done`;
  const hook = { "data-dag-fileline-progress": `${members.done}/${members.total}` };
  return (
    <LineItem hook="progress">
      {members.onTasks ? (
        <LineWord popup={false} aria-label={`${words}: open its tasks`} onClick={members.onTasks} {...hook}>
          {words}
        </LineWord>
      ) : (
        <LineFact {...hook}>{words}</LineFact>
      )}
    </LineItem>
  );
}

/** What a project holds and how far along it is: *3 of 5 done*, then a count per state. */
function ProjectCounts({ members }: { members: ProjectMembers }) {
  const counted = STATES.reduce((n, s) => n + members.counts[s], 0);
  return (
    <span
      className="dag-projectbar__counts"
      data-dag-projectbar-counts={counted}
      data-dag-projectbar-progress={`${members.done}/${members.total}`}
    >
      {counted === 0 ? (
        "No tasks in it yet"
      ) : (
        <>
          <span className="dag-projectbar__count">
            {members.done} of {members.total} done
          </span>
          {STATES.filter((s) => members.counts[s] > 0).map((s) => (
            <span key={s} className="dag-projectbar__count" data-dag-projectbar-count={s}>
              <TaskGlyph state={s} />
              {members.counts[s]} {STATE_LABEL[s].toLowerCase()}
            </span>
          ))}
        </>
      )}
    </span>
  );
}

/**
 * A project's properties in Details (#670): its state, pressed to choose one of the five; its target
 * date; what it holds and how far along it is, with the ways to its tasks and its calendar; and what
 * is wrong with it, in words. Writes through the same `onChange` as the bar: the note's one save.
 */
export function ProjectDetails({
  project,
  members,
  onChange,
  editable,
}: {
  project: Project;
  members?: ProjectMembers;
  onChange(change: ProjectChange): void;
  editable: boolean;
}) {
  const [menu, setMenu] = useState<Spot | null>(null);
  const Icon = STATE_ICON[project.state];
  return (
    <PropSection label="Project" hook="project" data={{ "data-dag-projectbar": project.state }}>
      <PropLine name="State" hook="state">
        <PropPress
          data-dag-projectbar-state-pick={project.state}
          aria-label={`State: ${PROJECT_STATE_LABEL[project.state]}`}
          disabled={!editable}
          onClick={(e) => setMenu(under(e.currentTarget))}
        >
          <Icon size={14} strokeWidth={2} aria-hidden="true" />
          {PROJECT_STATE_LABEL[project.state]}
        </PropPress>
      </PropLine>
      <PropLine name="Target" hook="target">
        {project.target ? <span data-dag-projectbar-target={project.target}>{project.target}</span> : <PropNone />}
      </PropLine>
      {members ? (
        <>
          <PropLine name="Tasks" hook="tasks">
            <ProjectCounts members={members} />
          </PropLine>
          {members.problems.map((p) => (
            <p key={p} className="dag-propline__said" data-dag-projectbar-problem="" role="note">
              {p}
            </p>
          ))}
          {members.onTasks || members.onCalendar ? (
            <div className="dag-details__acts">
              {members.onTasks ? (
                <Button size="sm" data-dag-projectbar-tasks="" onClick={members.onTasks}>
                  Open tasks
                </Button>
              ) : null}
              {members.onCalendar ? (
                <Button size="sm" data-dag-projectbar-calendar="" onClick={members.onCalendar}>
                  Open calendar
                </Button>
              ) : null}
            </div>
          ) : null}
        </>
      ) : null}
      {menu ? (
        <TasksMenu
          at={menu}
          label="Project state"
          data={{ "data-dag-projectbar-menu": "state" }}
          onClose={() => setMenu(null)}
          rows={stateRows(project, onChange)}
        />
      ) : null}
    </PropSection>
  );
}

/** A project's state on a page that cannot change it: `?view=1`, a share link, a snapshot, the PDF. */
export function ProjectLine({ project }: { project: Project }) {
  return (
    <p className="dag-taskbar dag-taskbar--read" data-dag-projectline={project.state}>
      <ProjectGlyph project={project} />
      <span>Project</span>
      <span aria-hidden="true">·</span>
      <span>{PROJECT_STATE_LABEL[project.state]}</span>
      {project.target ? (
        <>
          <span aria-hidden="true">·</span>
          <span>Target {project.target}</span>
        </>
      ) : null}
    </p>
  );
}

/** The project a task belongs to, on its row: the glyph and its name. */
export function ProjectChip({ title }: { project?: Project; title: string }) {
  return (
    <span className="dag-project-chip" data-dag-project-chip={title} title={`In the project ${title}`}>
      <ProjectGlyph size={12} />
      <span>{title}</span>
    </span>
  );
}
