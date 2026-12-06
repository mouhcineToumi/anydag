import { CalendarDays } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";

import { createProject, type BoardTree } from "@/board/useBoard";
import type { Spot } from "@/calendar/menu";
import { PROJECT_STATE_LABEL, projectOver, type ProjectState } from "@/note/project";
import { refuseLocked } from "@/settings/lock";

import { Button } from "./controls";
import { Dialog } from "./Dialog";
import { ListRow } from "./ListRow";
import { TaskDialogHead } from "./NewTask";
import { ProjectProgressBar, ProjectStateMark, projectStateRows, targetWords } from "./ProjectBar";
import { listedProjects, progressWords, type ListedProject } from "./projectModel";
import { PageLoading, StateForm } from "./StateForm";
import { usePageKeys } from "./taskList";
import { useTabActive } from "./tabs/keep";
import { dueText } from "./TaskGlyph";
import { dueRows, showDatePicker } from "./taskMenus";
import { TasksMenu, under } from "./TasksMenu";
import type { PageHeader } from "./Toolbar";

/**
 * Projects (#728, decision T4.0 of the design refresh): every note that says `kind: project`, each a
 * shared list row (#664) with its state in a mark and a word, its target date in words and how far
 * along it is — *3 of 8 done*, with a bar told by its length — and each opening its note, which is
 * the project's page.
 *
 * The order is the work's: Active, Planned, Paused, then the two a project is over in, and by target
 * date inside each (`listedProjects`). *New project* (`C`) asks a name, a state and a target date and
 * makes the note through `/__board/project/create`.
 */
export function ProjectsView({
  header,
  list,
  locked,
  onOpen,
}: {
  header: PageHeader;
  list: BoardTree;
  locked: boolean;
  onOpen(name: string): void;
}) {
  const active = useTabActive();
  const projects = useMemo(
    () => listedProjects(list.projects, list.titles, list.tasks, list.joins),
    [list.projects, list.titles, list.tasks, list.joins],
  );
  const [asking, setAsking] = useState(false);
  const ask = useCallback(() => (locked ? refuseLocked() : setAsking(true)), [locked]);
  const rows = useRef<HTMLUListElement>(null);

  const names = () => [...(rows.current?.querySelectorAll<HTMLButtonElement>(".dag-listrow__main") ?? [])];
  const focusAt = (at: number) => {
    const all = names();
    all[Math.max(0, Math.min(all.length - 1, at))]?.focus();
  };
  usePageKeys({ ask, makes: "project", first: () => focusAt(0), letGo: () => false, off: !active });
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    const step = e.key === "j" || e.key === "ArrowDown" ? 1 : e.key === "k" || e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    focusAt(names().indexOf(e.target as HTMLButtonElement) + step);
  };

  return (
    <>
      {header({
        views:
          list.loaded && projects.length ? (
            <span className="dag-tasks__count" data-dag-projects-count={projects.length} aria-live="polite">
              {projects.length === 1 ? "1 project" : `${projects.length} projects`}
            </span>
          ) : undefined,
        action: {
          label: "New project",
          verb: "New",
          render: (words) => (
            <Button
              variant="primary"
              size="sm"
              data-dag-projects-new=""
              title={locked ? undefined : "New project (C)"}
              onClick={ask}
            >
              {words}
              <kbd className="dag-tasks-kbd" aria-hidden="true">
                C
              </kbd>
            </Button>
          ),
        },
      })}
      <main className="dag-projects" data-dag-projects="">
        {!list.loaded ? (
          <PageLoading label="Reading the projects…" />
        ) : projects.length === 0 ? (
          <StateForm
            title="No projects yet"
            sentence="A project is a note with a goal and the tasks that name it."
            actions={[{ label: "New project", onClick: ask, data: { "data-dag-projects-first": "" } }]}
            data={{ "data-dag-projects-empty": "" }}
          />
        ) : (
          <ul ref={rows} className="dag-projects__list" aria-label="Projects" onKeyDown={onKeyDown}>
            {projects.map((p) => (
              <Row key={p.name} listed={p} onOpen={onOpen} />
            ))}
          </ul>
        )}
      </main>
      {asking && !locked ? <NewProjectDialog onClose={() => setAsking(false)} onMade={onOpen} /> : null}
    </>
  );
}

/** One project: its mark, its name, its state and target in words, and how far along it is. */
function Row({ listed: p, onOpen }: { listed: ListedProject; onOpen(name: string): void }) {
  const target = targetWords(p.project);
  return (
    <ListRow
      as="li"
      className="dag-projects__row"
      data-dag-project-row={p.name}
      data-dag-project-state={p.project.state}
      done={projectOver(p.project.state)}
      mark={<ProjectStateMark state={p.project.state} />}
      name={
        <button type="button" className="dag-listrow__main dag-projects__name" onClick={() => onOpen(p.name)}>
          {p.title}
        </button>
      }
      facts={
        <>
          <span className="dag-projects__state">{PROJECT_STATE_LABEL[p.project.state]}</span>
          <span
            /* *Overdue* is drawn as a task list draws it: `.dag-task-due[data-overdue]`, heavy and `dangerText`. */
            className={target?.late ? "dag-projects__target dag-task-due" : "dag-projects__target"}
            data-dag-project-target={p.project.target ?? ""}
            data-overdue={target?.late ? "" : undefined}
            data-late={target?.late ? "" : undefined}
          >
            {target?.words ?? "No target date"}
          </span>
        </>
      }
      end={
        <span className="dag-projects__progress">
          <ProjectProgressBar done={p.progress.done} total={p.progress.total} />
          <span className="dag-projects__words" data-dag-project-progress={`${p.progress.done}/${p.progress.total}`}>
            {progressWords(p.progress)}
          </span>
        </span>
      }
    />
  );
}

/** A new project: its name, the state it starts in and its target date. Enter in the name makes it. */
function NewProjectDialog({ onClose, onMade }: { onClose(): void; onMade(name: string): void }) {
  const [title, setTitle] = useState("");
  const [state, setState] = useState<ProjectState>("planned");
  const [target, setTarget] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ of: "state" | "target"; at: Spot; opener: HTMLElement } | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const date = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.focus(), []);

  const make = async () => {
    if (!title.trim() || busy) return;
    setBusy(true);
    setProblem(null);
    const made = await createProject(title.trim(), { state, ...(target ? { target } : {}) });
    setBusy(false);
    if ("error" in made) return setProblem(made.error);
    onClose();
    onMade(made.name);
  };

  return (
    <Dialog
      scrim={{ "data-dag-project-dialog": "" }}
      onClose={busy ? undefined : onClose}
      className="dag-settings dag-task-dialog"
      aria-label="New project"
      aria-busy={busy || undefined}
    >
      <TaskDialogHead title="New project" busy={busy} onClose={onClose} />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void make();
        }}
      >
        <div className="dag-task-dialog__body">
          <input
            ref={field}
            type="text"
            className="dag-task-dialog__title"
            placeholder="Project name"
            aria-label="Name"
            value={title}
            data-dag-project-dialog-title=""
            onChange={(e) => setTitle(e.target.value)}
          />
          <span className="dag-tasks-pills">
            <button
              type="button"
              className="dag-tasks-pill"
              data-set=""
              data-dag-project-dialog-state={state}
              aria-haspopup="menu"
              aria-label={`State: ${PROJECT_STATE_LABEL[state]}`}
              onClick={(e) => setMenu({ of: "state", at: under(e.currentTarget), opener: e.currentTarget })}
            >
              <ProjectStateMark state={state} />
              <span>{PROJECT_STATE_LABEL[state]}</span>
            </button>
            <button
              type="button"
              className="dag-tasks-pill"
              data-set={target ? "" : undefined}
              data-dag-project-dialog-target={target ?? ""}
              aria-haspopup="menu"
              aria-label={`Target date: ${target ?? "none"}`}
              onClick={(e) => setMenu({ of: "target", at: under(e.currentTarget), opener: e.currentTarget })}
            >
              <CalendarDays size={14} strokeWidth={2} aria-hidden="true" />
              <span>{target ? dueText(target) : "Target date"}</span>
            </button>
            <input
              ref={date}
              type="date"
              className="dag-tasks-pills__date"
              tabIndex={-1}
              aria-hidden="true"
              value={target ?? ""}
              data-dag-project-dialog-day=""
              onChange={(e) => setTarget(e.target.value || null)}
            />
          </span>
          {problem ? (
            <p className="dag-tasks__add-problem" role="alert" data-dag-project-dialog-problem="">
              {problem}
            </p>
          ) : null}
        </div>
        <footer className="dag-settings__foot dag-task-dialog__foot">
          <span className="dag-toolbar__spacer" />
          <Button type="submit" variant="primary" data-dag-project-dialog-create="" disabled={busy || !title.trim()}>
            Create project <kbd className="dag-tasks-kbd">Enter</kbd>
          </Button>
        </footer>
      </form>
      {menu ? (
        <TasksMenu
          at={menu.at}
          opener={menu.opener}
          label={menu.of === "state" ? "State" : "Target date"}
          data={{ "data-dag-project-dialog-menu": menu.of }}
          onClose={() => setMenu(null)}
          rows={
            menu.of === "state"
              ? projectStateRows(state, setState)
              : dueRows(target, setTarget, () => showDatePicker(date.current))
          }
        />
      ) : null}
    </Dialog>
  );
}
