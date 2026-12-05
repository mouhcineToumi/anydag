import type { ComponentType } from "react";

import { chunk, useChunk, type Chunk } from "./chunk";
import type { PageHeader } from "./Toolbar";

/**
 * The pages, cards and panels a board never draws, each a chunk of its own (`chunk.ts` says why, and why
 * not `React.lazy`). Each export takes the props of the component it stands for and draws it once
 * its chunk has come — nothing until then, which on a click is the few milliseconds a local server
 * takes, and usually nothing at all: every chunk is fetched once the first page is ready.
 *
 * `App.tsx` and `Shell.tsx` import these in place of the modules, so it names each module only here, behind an
 * `import()`. A component picked from a module is the module's own export, the same one on every
 * render, so a page under it never remounts.
 */
function part<M, P extends object>(of: Chunk<M>, pick: (m: M) => ComponentType<P>, name: string): ComponentType<P> {
  function Part(props: P) {
    const m = useChunk(of);
    /* A page that draws its own header (#668) has the bare one while its chunk comes, so the
       header's row is there from the first frame and nothing under it moves when the page arrives. */
    if (!m) return "header" in props && typeof props.header === "function" ? (props.header as PageHeader)({}) : null;
    const Drawn = pick(m);
    return <Drawn {...props} />;
  }
  Part.displayName = name;
  return Part;
}

const settings = chunk(() => import("@/settings/Settings"));
const feedback = chunk(() => import("@/feedback/FeedbackCard"));
/* Find and run is the one field the sidebar's *Search* opens (#676); Search is the page its last
   row opens (#677): two chunks, two surfaces. */
const find = chunk(() => import("./FindRun"));
const search = chunk(() => import("./SearchPage"));
const calendar = chunk(() => import("./Calendar"));
const tasks = chunk(() => import("./Tasks"));
const thisWeek = chunk(() => import("./ThisWeek"));
const inbox = chunk(() => import("./Inbox"));
const graph = chunk(() => import("./graph/GraphPage"));
const trash = chunk(() => import("./Trash"));
const assistant = chunk(() => import("@/assistant/Page"));
const assistantPanel = chunk(() => import("@/assistant/Panel"));
const table = chunk(() => import("./table/TablePage"));
const quizEditor = chunk(() => import("./quiz/Editor"));
const quizzes = chunk(() => import("./quiz/Gallery"));

export const Settings = part(settings, (m) => m.Settings, "Settings");
export const FeedbackCard = part(feedback, (m) => m.FeedbackCard, "FeedbackCard");
export const FindRun = part(find, (m) => m.FindRun, "FindRun");
export const SearchPage = part(search, (m) => m.SearchPage, "SearchPage");
export const CalendarView = part(calendar, (m) => m.CalendarView, "CalendarView");
export const TasksView = part(tasks, (m) => m.TasksView, "TasksView");
export const ThisWeekView = part(thisWeek, (m) => m.ThisWeekView, "ThisWeekView");
export const InboxView = part(inbox, (m) => m.InboxView, "InboxView");
export const GraphPage = part(graph, (m) => m.GraphPage, "GraphPage");
export const TrashView = part(trash, (m) => m.TrashView, "TrashView");
export const AssistantView = part(assistant, (m) => m.AssistantView, "AssistantView");
export const AssistantPanel = part(assistantPanel, (m) => m.AssistantPanel, "AssistantPanel");
export const TablePage = part(table, (m) => m.TablePage, "TablePage");
export const QuizEditor = part(quizEditor, (m) => m.QuizEditor, "QuizEditor");
export const QuizzesView = part(quizzes, (m) => m.QuizzesView, "QuizzesView");
