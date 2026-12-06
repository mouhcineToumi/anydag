import { FilePlus2, SlidersHorizontal, Play, ChevronUp, ChevronDown, Trash2, X } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  createContext,
  useContext,
  type ReactNode,
} from "react";

import { contentBounds, placeItems } from "@/board/flow";
import { isDiagramType, isLinkType, type Board, type BoardItem } from "@/board/types";
import { fileCard, noteCard, toBlueprint, type Component } from "@/board/library";
import type { Draft, DraftDiagnostic } from "@/edit/generate";
import {
  blankBoardText,
  blankNoteText,
  createBoard,
  createNote,
  createQuiz,
  retitleFile,
  useBoard,
  everyFile,
  useBoardList,
  useSavedComponents,
  FILE_KINDS,
  type BoardTree,
  type FileKind,
  type LoadProblem,
} from "@/board/useBoard";
import { Viewport, type Tool, type ViewKeep, type ViewportHandle } from "@/canvas/Viewport";
import { BoardEdges } from "@/render/BoardEdges";
import { growable } from "@/edit/build";
import { Inspector } from "@/edit/Inspector";
import { Library, type TrayEscape } from "@/edit/Library";
import { GitLanes } from "@/edit/GitLanes";
import { NodeHandles } from "@/edit/NodeHandles";
import { topicHandles } from "@/edit/pick";
import { CardText } from "@/edit/CardText";
import { Rename } from "@/edit/Rename";
import { RewriteDialog } from "@/edit/RewriteDialog";
import { proposedItem } from "@/edit/rewrite";
import { SelectionBar, type RewriteRun } from "@/edit/SelectionBar";
import { WhichKey } from "@/edit/WhichKey";
import { useSettingsOpen } from "@/settings/open";
import type { LlmReason } from "@/settings/llmReason";
import {
  historyAt,
  historyCanForward,
  historyPlace,
  historyTab,
  installHistory,
  markHistoryPlace,
  markHistoryTab,
  pushHistory,
  replaceHistory,
  resolvePlace,
  resolvePlaceId,
  type HistoryPlace,
  type PlaceAnswer,
} from "@/ui/history";
import { WindowRow } from "@/ui/tabs/WindowRow";
import { DetailsSlot, useDetailsPanel, type DetailsPanel } from "@/ui/details";
import { BoardDetails } from "@/ui/BoardDetails";
import { DetailsColumn } from "@/ui/PropLine";
import { installTabIntent, newTabWanted, type NewTab } from "@/ui/tabs/intent";
import {
  forgetTab,
  keptFor,
  LIVE_NOTES,
  restoreScroll,
  saveScroll,
  TabFrameContext,
  useTabActive,
  useTabKeep,
  type KeptScroll,
} from "@/ui/tabs/keep";
import { useTabKeys } from "@/ui/tabs/keys";
import { flushTabs, noteFiles, reconcile, restoredTabs, saveTabs, tabFiles } from "@/ui/tabs/saved";
import { TaskFileDrop } from "@/ui/TaskFileDrop";
import { Toast, ToastWords } from "@/ui/Toast";
import { focusEvent, useReminderFocus, useReminders } from "@/ui/useReminders";
import { readTrash } from "@/ui/trashApi";
import {
  PAGE_KEYS,
  addressOf,
  adopt,
  closeOthers,
  closeTab,
  fileOf,
  holding,
  moveTab,
  nth,
  reopen,
  stepFrom,
  identity,
  newTabId,
  openTab,
  placeOf,
  setPlace,
  tabById,
  kindOf,
  type Tab,
  type Tabs,
} from "@/ui/tabs/model";
import { useKeptList } from "@/ui/keptStore";
import {
  TASK_HOME,
  keptIdOf,
  taskPageOf,
  taskPlaceLabel,
  tasksPlaceOf,
  type KeptPlace,
  type TaskPlaceId,
  type TasksPlace,
} from "@/ui/taskPlaces";
import { changeTabs, tabsNow, useTabs } from "@/ui/tabs/store";
import { useSettings } from "@/settings/useSettings";
import { typing, useEditor, type Editor, type EditorKeep } from "@/edit/useEditor";
import { Item } from "@/render/Item";
import { DEFAULT_THEME, THEMES, THEME_NAMES, paperTheme, useTheme } from "@/theme/useTheme";
import { ExportButton, NOTE_EXPORTS, QUIZ_EXPORTS, boardExports, exportRows } from "@/ui/Export";
import { FileProblem } from "@/ui/FileProblem";
import { ServerLostPage, useServerLost } from "@/ui/ServerLost";
import { ListProblemProvider } from "@/ui/ListProblem";
import { PageLoading, StateForm } from "@/ui/StateForm";
import { Button, IconButton } from "@/ui/controls";
import { stepOrder } from "@/ui/taskModel";
import { Shell, useSidebar } from "@/ui/Shell";
import { useLeaderCommands } from "@/ui/commands";
import {
  AssistantView,
  FindRun,
  CalendarView,
  FeedbackCard,
  GraphPage,
  QuizEditor,
  QuizzesView,
  SearchPage,
  Settings,
  TablePage,
  InboxView,
  PlaceTasks,
  ProjectsView,
  ProjectTasks,
  ThisWeekView,
  TrashView,
} from "@/ui/chunks";
import { preloadChunks } from "@/ui/chunk";
import type { SettingsTab } from "@/settings/tabs";
import type { ChromeAsk } from "@/ui/chrome";
import type { PlaceFile } from "@/ui/Sidebar";
import { NoteView, useNoteKey, type NoteHandle } from "@/ui/NoteView";
import type { ProjectMembers } from "@/ui/ProjectBar";
import type { ProjectTasksHandle } from "@/ui/ProjectTasks";
import { displayPart, newTaskAction } from "@/ui/taskHeader";
import { under } from "@/ui/TasksMenu";
import type { Spot } from "@/calendar/menu";
import { nameWhenOpened } from "@/ui/NoteTitle";
import { useParentLine, useSubtasks } from "@/ui/TaskSections";
import { TaskBeside, useBesideRoom } from "@/ui/TaskBeside";
import { NO_PROJECT, type ProjectFilter } from "@/ui/projectFilter";
import { tagFilterOf, tagParam, type TagFilter } from "@/ui/tagFilter";
import { EmptyBoard } from "@/ui/Welcome";
import { Home, type StartKind } from "@/ui/Home";
import { rememberOpened } from "@/ui/recents";
import { CALENDAR_VIEW, LIBRARY, TASK_PANEL, readFlag, readPref, writeFlag, writeLocal } from "@/settings/prefs";
import { type CalView, viewOf } from "@/calendar/model";
import { useCalendarHidden, useWeekStart } from "@/calendar/usePrefs";
import { dayOf, eventOf, momentOf, type NoteEvent } from "@/note/event";
import { Dock } from "@/ui/Dock";
import { PageFoot } from "@/ui/PageFoot";
import { ZoomBar } from "@/ui/ZoomBar";
import { useBottomBars } from "@/ui/bottomBars";
import { planRepair, type Fix, type Repair } from "@/edit/repair";
import { listProblems, type Problem } from "@/ui/problemList";
import { Problems } from "@/ui/Problems";
import { Toolbar, type PageHeader, type PageHeaderParts } from "@/ui/Toolbar";
import type { MoreItem } from "@/ui/PageMore";
import { useGroups, useMeasures, usePublishReady, useSolo } from "@/view/drawing";
import { usePublishDrawn } from "@/view/drawn";
import { Backlinks } from "@/refs/Backlinks";
import { fileStem, saveFile } from "@/export/save";
import { printAs } from "@/export/print";
import { splitNote } from "@/note/format";
import {
  memberOf,
  progressOf,
  projectNames,
  projectOf,
  projectProblems,
  type Joined,
  type Project,
  type ProjectChange,
} from "@/note/project";
import { compareTasks, finished, taskOf, titleStem, type Task, type TaskState } from "@/note/task";
import { tagsOf } from "@/note/tags";
import { folderLabel, folderOfRun, folderQuizzes } from "@/quiz/folder";
import { askable, parseQuiz, type Question } from "@/quiz/parse";
import { stampIds } from "@/quiz/write";
import { sealId } from "@/board/envelope";
import type { QuizzesRun } from "@/ui/quiz/Gallery";
import { closeAssistant, toggleAssistant, usePanel } from "@/assistant/panelState";
import { answer, flush as flushAnswers, readPractice, usePractice } from "@/ui/quiz/practice";
import { Runner, Sheet, type RunQuestion } from "@/ui/quiz/Runner";
import { useQuizFile } from "@/ui/quiz/useQuizFile";
import { NotePrint } from "@/view/NotePrint";
import { leaf } from "@/ui/tree";
import { hrefFor, useIndex } from "@/refs/useIndex";
import { clearTarget, setTarget, useTarget } from "@/refs/target";
import { FOLLOW, follow as followRef } from "@/refs/follow";
import { useAccount } from "@/auth/useAuth";
import { FileView } from "@/files/FileView";
import { fileUrl } from "@/files/upload";
import { useFiles } from "@/files/useFiles";
import { isPicture } from "@/files/types";
import { UploadNotice } from "@/files/UploadNotice";
import { saveWithFiles } from "@/files/exportBundle";
import { placedWidth } from "@/edit/image";
import { readSettings } from "@/settings/store";
import { aiOn } from "@/settings/aiSwitch";
import { useAi } from "@/settings/useAi";
import { isLocked, refuseLocked, useLocked } from "@/settings/lock";
import { openTemplates } from "@/ui/templates";
import { projectChoices as choicesOf } from "@/ui/taskMenus";
import { TURN_LABEL, type TurnKind } from "@/note/turn";
import { TURN_ICON, turnFile, turnLabel, turnsFrom } from "@/ui/turn";
import { track } from "@/telemetry/client";

/* The library's open state lives in `settings/prefs.ts`, which is the one place that knows what
   the whole set of preferences is — because since accounts, the whole set is what follows a person
   to another browser. The board list's used to be beside it and is not a preference any more: it
   is a dialog now, and nothing remembers whether a dialog was open. */

/**
 * `?board=` picks the file, `?page=` the page, `?theme=` the look, `?snapshot=1` strips the chrome —
 * and `?note=` picks a note instead of a board, which is a different page altogether.
 *
 * **Opening something is a new history entry; changing the thing it is on is not.** A file or a
 * page from the sidebar, the search or a reference is a `pushState`, so Back and Forward walk the
 * documents this window visited (`ui/history.ts`); a theme, a tab, a run or a rename of the open
 * file is a `replaceState`, because it is the same place under a new coat.
 *
 * **A history entry names a file, and carries its id.** The address has the name a person can
 * read; the state has the id, so an entry whose file was renamed is followed to the name it has
 * now, and one whose file was trashed is skipped — before the page renders a 404 for it.
 */
function useQuery(list: BoardTree) {
  /* The address, and the document tab its history entry was made in — read together, so a pop
     that moves to another tab is never drawn as one tab holding the other's page for a render. */
  const [at, setAt] = useState(() => ({ q: new URLSearchParams(location.search), tab: historyTab() }));
  const setQ = useCallback((q: URLSearchParams) => setAt({ q, tab: historyTab() }), []);
  /* The listing the pop handler reads: the app's own list is fetched above this, and a rename the
     server has told it about is the whole answer a stale entry needs. */
  const listing = useRef(list);
  listing.current = list;
  /* Where the window was at the last press, so a pop knows which way it went. */
  const seen = useRef<number | null>(null);
  /* A pop whose file cannot be checked until the listing lands; settled by the effect below. */
  const waiting = useRef<{ next: URLSearchParams; place: HistoryPlace; direction: 1 | -1 } | null>(null);
  /* A pop that is asking the server about a missing id; a second press must win over it. */
  const asked = useRef(0);

  /* Home, as a replacement: the entry was a file that is gone, so Back and Forward keep their
     places and no new entry is made to say so. */
  const settleHome = useCallback(() => {
    const next = new URLSearchParams(location.search);
    for (const k of PAGE_KEYS) next.delete(k);
    next.delete("ref");
    replaceHistory(`${location.pathname}?${next}`, null);
    setQ(next);
  }, [setQ]);

  /* A dead entry is walked past in the direction the window was already going. At the end of the
     history there is nowhere left to walk, and home is the one page that is never broken. */
  const skip = useCallback(
    (direction: 1 | -1) => {
      if (direction < 0 && historyAt() > 0) history.back();
      else if (direction > 0 && historyCanForward()) history.forward();
      else settleHome();
    },
    [settleHome],
  );

  /* The entry's file under the name it has now, in the entry it is on: a rename is followed. */
  const follow = useCallback(
    (next: URLSearchParams, place: HistoryPlace) => {
      const fixed = new URLSearchParams(next);
      for (const kind of FILE_KINDS) fixed.delete(kind);
      fixed.set(place.kind, place.name);
      replaceHistory(`${location.pathname}?${fixed}${location.hash}`, place);
      setQ(fixed);
    },
    [setQ],
  );

  const settle = useCallback(
    (next: URLSearchParams, place: HistoryPlace, direction: 1 | -1) => {
      const run = ++asked.current;
      const answer: PlaceAnswer = resolvePlace(place, listing.current);
      if (answer.state === "wait") {
        waiting.current = { next, place, direction };
        return;
      }
      if (answer.state === "same") {
        setQ(new URLSearchParams(next));
        return;
      }
      if (answer.state === "moved") {
        follow(next, answer.place);
        return;
      }
      /* The listing says the file is gone. Ask the server by id before believing a list that may
         be one round trip behind a rename made a moment ago; a 404 is the answer that skips. */
      void (async () => {
        if (place.id) {
          try {
            const found = await resolvePlaceId(place.id);
            if (run !== asked.current) return;
            if (found) return follow(next, { ...found, id: place.id });
          } catch {
            /* Not an answer about the file: show the page and let it say what the server said. */
            if (run !== asked.current) return;
            return void setQ(new URLSearchParams(next));
          }
        }
        if (run !== asked.current) return;
        skip(direction);
      })();
    },
    [follow, skip, setQ],
  );

  /* A pop arrives with the correct address; the page only adopts it once the file it names is
     known to be there, so a dead entry is walked past without drawing a broken page first. */
  useEffect(() => {
    installHistory();
    seen.current = historyAt();
    const onPop = () => {
      const now = historyAt();
      const was = seen.current;
      seen.current = now;
      asked.current += 1;
      waiting.current = null;
      const direction: 1 | -1 | 0 = was === null || now === was ? 0 : now > was ? 1 : -1;
      const next = new URLSearchParams(location.search);
      const place = historyPlace();
      if (!place || direction === 0) {
        setQ(next);
        return;
      }
      settle(next, place, direction);
    };
    addEventListener("popstate", onPop);
    return () => removeEventListener("popstate", onPop);
  }, [settle, setQ]);

  /* The listing arrived: the pop held for it can be decided now. */
  useEffect(() => {
    const held = waiting.current;
    if (!held || !list.fresh) return;
    waiting.current = null;
    settle(held.next, held.place, held.direction);
  }, [list.fresh, settle]);

  /* One key, or several in one go. Several matters: opening a board sets `board` and clears
     `page` together, and two `replaceState` calls would leave the URL holding the new board
     beside the old board's page for a render — which is exactly the state this is here to avoid. */
  const set = useCallback(
    (key: string | Record<string, string | null>, value?: string | null) => {
      const next = new URLSearchParams(location.search);
      const pairs = typeof key === "string" ? { [key]: value ?? null } : key;
      for (const [k, v] of Object.entries(pairs)) {
        if (v === null) next.delete(k);
        else next.set(k, v);
      }
      /* The hash survives: it is the block or the item a reference named (`dag:<id>#^para`). */
      replaceHistory(`${location.pathname}?${next}${location.hash}`);
      setQ(next);
    },
    [setQ],
  );
  /* A new place to be, as a new entry in the history: what opening a document or a page is, and
     what following a reference is, so Back returns to what was left. In one go, and with the hash
     of a part a reference named. The entry belongs to the document tab the window is on, unless
     `tab` says which — a tab brought to the front, or a new one. */
  const go = useCallback(
    (next: URLSearchParams, place: HistoryPlace | null = null, tab?: { id: string; hash?: string }) => {
      const hash = tab?.hash ?? location.hash;
      const entry = pushHistory(`${location.pathname}?${next}${hash}`, place, tab?.id ?? historyTab() ?? undefined);
      seen.current = entry;
      setQ(new URLSearchParams(next));
    },
    [setQ],
  );
  /* The address of another document tab, in place of the entry the window is on: what closing the
     tab in front is, since the tab it named is not somewhere Back should return to. */
  const swap = useCallback(
    (next: URLSearchParams, place: HistoryPlace | null, tab: string) => {
      replaceHistory(`${location.pathname}?${next}`, place, tab);
      setQ(new URLSearchParams(next));
    },
    [setQ],
  );
  return [at.q, set, go, swap, at.tab] as const;
}

/**
 * The part a search hit opens at, into the address — unless the hit opens in a tab behind this one:
 * the address is the tab in front's, which would go looking for a part it does not have, and the tab
 * behind opens at its top.
 */
const aimAt = (part: string | null | undefined): void => {
  if (newTabWanted() !== "behind") setTarget(part ?? null);
};

/** The pairs one or several keys make, as `set` and `goSet` take them. */
const pairsOf = (key: string | Record<string, string | null>, value?: string | null): Record<string, string | null> =>
  typeof key === "string" ? { [key]: value ?? null } : key;

/** The address with `pairs` written over it. */
function withPairs(address: string, pairs: Record<string, string | null>): URLSearchParams {
  const next = new URLSearchParams(address);
  for (const [k, v] of Object.entries(pairs)) {
    if (v === null) next.delete(k);
    else next.set(k, v);
  }
  return next;
}

/** Which file an id is, off the list — only a list the server has answered since the page loaded. */
function whose(list: BoardTree, id: string): { kind: FileKind; name: string } | null {
  if (!list.fresh) return null;
  for (const { kind, name } of everyFile(list)) if (list.ids[name] === id) return { kind, name };
  return null;
}

/**
 * Follow a reference here rather than by loading the page again: a plain click on a link
 * to `?ref=<id>` in this workspace, or `follow()` asked by a link that navigates by hand. The target
 * is opened straight off the list when the list knows the id, and through `?ref=` — resolved by the
 * effect in `App` — when it does not; either way as a new history entry. Ctrl/⌘ and a click, or a
 * middle click, follows it into a new document tab, as a browser opens a link in a new tab. Shift
 * or Alt, a link to another workspace or to the read-only view, is left to the browser.
 */
function useFollowing(list: BoardTree, visit: (pairs: Record<string, string | null>) => void) {
  const held = useRef(list);
  held.current = list;
  useEffect(() => {
    const take = (href: string): boolean => {
      let url: URL;
      try {
        url = new URL(href, location.href);
      } catch {
        return false;
      }
      const id = url.searchParams.get("ref");
      if (!id || url.origin !== location.origin || url.pathname !== location.pathname) return false;
      if (url.searchParams.get("view") === "1") return false;
      const here = new URLSearchParams(location.search);
      if ((url.searchParams.get("ws") ?? "") !== (here.get("ws") ?? "")) return false;
      const hit = whose(held.current, id);
      visit({ ...pageQuery(hit?.kind ?? "board", hit?.name ?? null), ref: hit ? null : id });
      /* The part it names — a block, an item — is the hash, which whoever opens the document reads. */
      const part = url.hash.slice(1);
      setTarget(part ? decodeURIComponent(part) : null);
      return true;
    };
    /* A plain click, or Ctrl/⌘ and a click — the new tab is `visit`'s to see (`tabs/intent.ts`). */
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.altKey || (e.shiftKey && !e.ctrlKey && !e.metaKey)) return;
      const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      if (take(a.href)) e.preventDefault();
    };
    /* A middle click is an `auxclick`, and its default — the browser's own new tab — is stopped here. */
    const onAux = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 1) return;
      const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!a || a.hasAttribute("download")) return;
      if (take(a.href)) e.preventDefault();
    };
    const onFollow = (e: Event) => {
      if (take((e as CustomEvent<string>).detail)) e.preventDefault();
    };
    document.addEventListener("click", onClick);
    document.addEventListener("auxclick", onAux);
    document.addEventListener(FOLLOW, onFollow);
    return () => {
      document.removeEventListener("click", onClick);
      document.removeEventListener("auxclick", onAux);
      document.removeEventListener(FOLLOW, onFollow);
    };
  }, [visit]);
}

/** The eight on a group's dashed box — the same compass `Item` hands its own. */
const GROUP_HANDLES = ["n", "s", "e", "w", "ne", "nw", "se", "sw"] as const;
/** The four sides a link can be pulled from, in the order `Item` draws them. */
const CONNECT_SIDES = ["n", "s", "e", "w"] as const;

type SetQuery = ReturnType<typeof useQuery>[1];
/** One key, or several, as a new history entry — a listing page, a board's own page. */
type GoPage = (key: string | Record<string, string | null>, value?: string | null) => void;
/**
 * Open one file of any kind: in the tab in front, or in a tab of its own — `tab: "behind"`, as a
 * click that asks for a new tab opens one, or `"front"`.
 */
type OpenFile = (kind: FileKind, name: string | null, options?: { replace?: boolean; tab?: NewTab }) => void;

/**
 * The query that opens one file of any kind: its own key set, and every other page's cleared.
 *
 * One function where there were five copies of `kind === "note" ? {note} : {board}` — and a third
 * kind sent through any of them would have opened a quiz as a board. The keys it clears
 * are every page this app has: a board, a note, a quiz, and the two pages that list them.
 */
function pageQuery(kind: FileKind, target: string | null): Record<string, string | null> {
  return { ...Object.fromEntries(PAGE_KEYS.map((k) => [k, null])), [kind]: target };
}

/** Which page an address draws: a listing page first, then a file, by the order the app always read it. */
function pagesOf(query: URLSearchParams, assistantOn: boolean) {
  /* `?tasks=` is the Tasks module — Inbox, This week or All tasks (`tasksPlaceOf`) — the third page, and
     `?quizzes=1` and `?quiz=` the fourth and fifth: each exclusive with the others, as the first two
     are with each other. */
  const tasks = tasksPlaceOf(query) !== null;
  /* `?calendar=` is the Calendar page — `day`, `week`, `month`, or `1` for the range this
     browser used last — exclusive with the rest as they are with each other. */
  const calendar = !tasks && !!query.get("calendar");
  /* `?graph=1` is the Graph page: the vault drawn as dots and lines (#459), exclusive with the rest. */
  const graph = !tasks && !calendar && query.get("graph") === "1";
  const quizzes = !tasks && !calendar && !graph && query.get("quizzes") === "1";
  /* `?trash=1` is the Trash page, exclusive with the rest. */
  const trash = !tasks && !calendar && !graph && !quizzes && query.get("trash") === "1";
  /* `?chat=` is the Assistant page: a chat's id, `new`, or `1` for the newest — a page with no
     canvas, exclusive with the rest as they are with each other. With the Assistant turned off
     (#296) the address names no page, and home is drawn. */
  const assistant = assistantOn && !tasks && !calendar && !graph && !quizzes && !trash && !!query.get("chat");
  /* `?search=` is the Search page (#677): its value is the query, empty for a page waiting for one.
     A listing page, exclusive with the rest, and one tab whatever the words are. */
  const search = !tasks && !calendar && !graph && !quizzes && !trash && !assistant && query.has("search");
  const listing = tasks || calendar || graph || quizzes || trash || assistant || search;
  const quiz = listing ? null : query.get("quiz");
  /* `?table=` is a table's page, `&tab=` the tab it shows. */
  const table = listing || quiz ? null : query.get("table");
  /* `?file=` is an attachment's own page, exclusive with the rest. */
  const file = listing || quiz || table ? null : query.get("file");
  const note = listing || quiz || table || file ? null : query.get("note");
  const board = listing || quiz || table || file || note ? null : query.get("board");
  return { tasks, calendar, graph, quizzes, trash, assistant, search, quiz, table, file, note, board };
}

/**
 * The window: the sidebar, the document tabs, and the page in front.
 *
 * **The address is the tab in front** (`src/ui/tabs/`). Each tab keeps the page half of an address
 * — `?board=`, `?note=`, `?tasks=1&project=…` — and the window's address is always the front tab's,
 * so a reload, a deep link, `?view=1` and `?snapshot=1` read it as they always did. **Back and
 * Forward are the window's**: every history entry names the tab it was made in, so Back retraces the
 * places this window was — bringing the tab that was in front then back to the front — and an entry
 * whose tab has since closed is drawn in the tab in front. Bringing a tab to the front is a new entry;
 * closing the front tab is not, since the tab it named is not somewhere Back should return to.
 */
export function App() {
  /* One subscription to the list for the whole window, not one per page — the sidebar lives above
     both pages and reads the same answer the search and the feedback card do. **Before the query**,
     because a pop back to a renamed file is answered by the list. */
  const { tree: list, failed: listFailed, retry: retryList } = useBoardList(useAccount()?.uid ?? null);
  const problem = useMemo(() => ({ failed: listFailed, retry: retryList }), [listFailed, retryList]);
  const [query, setQuery, go, swap, entryTab] = useQuery(list);
  const snapshot = query.get("snapshot") === "1";
  const ai = useAi();
  const shown = pagesOf(query, ai.assistant);
  const { tasks, calendar, graph, quizzes, trash, assistant, search, quiz, table, file, note, board } = shown;

  /* The document tabs. The first set is the address this page loaded on; the tab in front is the
     one the history entry names while the window still has it. */
  tabsNow(placeOf(query));
  const tabs = useTabs();
  const active = tabById(tabs, entryTab)?.id ?? tabs.active;
  const activeRef = useRef(active);
  activeRef.current = active;
  /* The tab in front takes the address, whatever moved it — a press, a pop, a page's own key — and
     an entry made before it knew which tab it was in learns. */
  useLayoutEffect(() => {
    if (snapshot) return;
    changeTabs((t) => adopt(t, active, placeOf(query)));
    if (historyTab() !== active) markHistoryTab(active);
  }, [query, active, snapshot]);
  useEffect(() => {
    if (!snapshot) installTabIntent();
  }, [snapshot]);

  /* The history entry's file and its id, for a place a tab is on. */
  const ids = useRef(list.ids);
  ids.current = list.ids;
  const placeFor = useCallback((place: string): HistoryPlace | null => {
    const f = fileOf(place);
    if (!f) return null;
    const id = ids.current[f.name];
    return id ? { ...f, id } : f;
  }, []);

  /* The tab a click last opened behind the one in front, so the next opens after it. */
  const behind = useRef<{ from: string; id: string } | null>(null);
  /*
   * Somewhere to go: a document, a listing page, a board's own page — as a new history entry, in the
   * tab in front. Two things change that. **A middle click, or Ctrl/⌘ and a click, opens a new tab**
   * (`tabs/intent.ts`): behind the tab in front, as a browser opens a link, so the page it was asked
   * from stays where it was — or in front with Shift as well. Not for the place the front tab is
   * already on, a board's own page say, which stays where it is. **A document or page already open
   * in another tab goes to that tab** rather than opening twice.
   */
  const visit = useCallback(
    (pairs: Record<string, string | null>, options: { replace?: boolean; tab?: NewTab } = {}) => {
      const next = withPairs(location.search, pairs);
      const place = placeOf(next);
      const now = tabsNow();
      const here = activeRef.current;
      const mine = identity(tabById(now, here)?.place ?? "");
      const fresh = identity(place);
      const wanted = options.tab ?? newTabWanted();
      const asked = wanted !== null && (fresh === null || fresh !== mine) ? wanted : null;
      const other = holding(now, place, here);
      if (other) {
        changeTabs((t) => setPlace(t, other.id, place));
        if (asked !== "behind") go(next, placeFor(place), { id: other.id });
        return;
      }
      if (asked) {
        const id = newTabId();
        if (asked === "front") {
          changeTabs((t) => openTab(t, place, id));
          go(next, placeFor(place), { id });
          return;
        }
        const after = behind.current?.from === here ? behind.current.id : undefined;
        changeTabs((t) => openTab(t, place, id, false, after));
        behind.current = { from: here, id };
        return;
      }
      if (options.replace) setQuery(pairs);
      else go(next, placeFor(place));
    },
    [go, setQuery, placeFor],
  );
  const goSet = useCallback<GoPage>((key, value) => visit(pairsOf(key, value)), [visit]);
  useFollowing(list, visit);
  /* The pages and cards this one did not need (`ui/chunks.tsx`), fetched once it is drawn. */
  useEffect(() => {
    preloadChunks();
  }, []);
  /*
   * A document from the sidebar, the search or a reference. A new history entry, except for the
   * file that is already open — a row pressed twice is not somewhere new — and for the operations
   * that follow a rename or a delete of it, which are the same place under another name.
   */
  const open = useCallback<OpenFile>(
    (kind, target, options) => {
      const pairs = pageQuery(kind, target);
      const same = target !== null && query.get(kind) === target && FILE_KINDS.every((k) => k === kind || !query.get(k));
      if (options?.replace || same) {
        setQuery(pairs);
        return;
      }
      visit(pairs, { tab: options?.tab });
    },
    [setQuery, visit, query],
  );
  /* The Tasks module opens on This week (#726, T4.0). */
  const openTasks = useCallback(
    (place: TaskPlaceId | KeptPlace = TASK_HOME) => visit({ ...pageQuery("board", null), tasks: taskPageOf(place) }),
    [visit],
  );
  const openCalendar = useCallback(() => visit({ ...pageQuery("board", null), calendar: "1" }), [visit]);
  /* An event's reminder, while the app is open (#737): its notification opens the calendar on the
     occurrence's day, and the event there takes the focus. */
  const events = useRef(list.events);
  events.current = list.events;
  const openReminder = useCallback(
    (name: string, start?: string) => {
      const at = start ?? events.current[name]?.start;
      focusEvent(name);
      visit({ ...pageQuery("board", null), calendar: "1", ...(at ? { date: dayOf(momentOf(at)) } : {}) });
    },
    [visit],
  );
  useReminders(list, openReminder, snapshot);
  const openGraph = useCallback(() => visit({ ...pageQuery("board", null), graph: "1" }), [visit]);
  const openTrash = useCallback(() => visit({ ...pageQuery("board", null), trash: "1" }), [visit]);
  /* The Search page (#677), with the words the field's last row carried. Empty is a page waiting for
     a query; it is still the one Search tab. */
  const openSearch = useCallback((query: string) => visit({ ...pageQuery("board", null), search: query }), [visit]);
  /* The Assistant page, on a chat; `1` is the newest one the vault has. */
  const openAssistantPage = useCallback(
    (chat?: string | null) => visit({ ...pageQuery("board", null), chat: chat ?? "1" }),
    [visit],
  );
  /* The Quizzes page, or — with `run: "mistakes"` — the Mistakes run it starts, or with `folder:<path>`
     every quiz in a folder as one run. */
  const openQuizzes = useCallback(
    (run?: QuizzesRun) => visit({ ...pageQuery("board", null), quizzes: "1", run: run ?? null }),
    [visit],
  );
  /* Home: no page open, so `Welcome` renders. Every page's key cleared — the vault, the theme and
     the rest of the address kept — as a new history entry, so Back returns to the page that was
     left. What the AnyDag logo does, wherever it is drawn. */
  const goHome = useCallback(() => visit({ ...pageQuery("board", null), ref: null }), [visit]);
  const ref = query.get("ref");

  /* Another tab to the front, as a new history entry: Back brings back the one that was. The hash
     was the last tab's part, and is not this one's. */
  const switchTab = useCallback(
    (id: string) => {
      const t = tabById(tabsNow(), id);
      if (!t || id === activeRef.current) return;
      go(addressOf(t.place, location.search), placeFor(t.place), { id, hash: "" });
    },
    [go, placeFor],
  );
  /* A tab closed. The front one gives the window to its neighbour in place of its own entry. */
  const closeDocTab = useCallback(
    (id: string) => {
      const next = changeTabs((t: Tabs) => closeTab(t, id));
      forgetTab(id);
      if (id !== activeRef.current) return;
      const front = tabById(next, next.active);
      if (front) swap(addressOf(front.place, location.search), placeFor(front.place), front.id);
    },
    [swap, placeFor],
  );
  /* A new tab, on Home. */
  const newDocTab = useCallback(() => {
    const id = newTabId();
    changeTabs((t) => openTab(t, "", id));
    go(addressOf("", location.search), null, { id, hash: "" });
  }, [go]);
  /* Every tab but one. The ones closed can each come back, the last closed first. */
  const closeOtherTabs = useCallback(
    (id: string) => {
      const before = tabsNow();
      if (!tabById(before, id)) return;
      changeTabs((t) => closeOthers(t, id));
      for (const t of before.list) if (t.id !== id) forgetTab(t.id);
      const kept = tabById(tabsNow(), id)!;
      if (id !== activeRef.current) swap(addressOf(kept.place, location.search), placeFor(kept.place), id);
    },
    [swap, placeFor],
  );
  /* The last tab closed, back where it was and in front — as a new entry, as any switch is. */
  const reopenTab = useCallback(() => {
    const next = changeTabs(reopen);
    const front = tabById(next, next.active);
    if (front && front.id !== activeRef.current)
      go(addressOf(front.place, location.search), placeFor(front.place), { id: front.id, hash: "" });
  }, [go, placeFor]);
  const moveDocTab = useCallback((id: string, to: number) => void changeTabs((t) => moveTab(t, id, to)), []);
  useTabKeys(!snapshot, {
    newTab: newDocTab,
    /* A window of one Home tab has nothing to close: the shell's own close is in its title bar. */
    closeTab: () => {
      const now = tabsNow();
      if (now.list.length === 1 && now.list[0]!.place === "") return;
      closeDocTab(activeRef.current);
    },
    reopen: reopenTab,
    step: (dir) => switchTab(stepFrom({ ...tabsNow(), active: activeRef.current }, dir).id),
    nth: (n) => {
      const t = nth(tabsNow(), n);
      if (t) switchTab(t.id);
    },
  });

  /* The tabs kept for the next run, and the files they are on followed as they move
     (`ui/tabs/saved.ts`). */
  const closedTabs = useTabFiles({ tabs, list, snapshot, active: activeRef, swap, placeFor, closeDocTab });

  /* Home's recent list: the page that opened a file is what knows it did, and this is the one place
     every way of opening one passes through — a sidebar row, a reference, a link, a cold load. The
     name is written to this browser's storage for this vault and nowhere else; `recents.ts` owns the
     key and the shape. Opening a page is read-only as far as the folder is concerned. */
  const opened = useMemo<Readonly<Record<FileKind, string | null>>>(
    () => ({ board, note, quiz, table, file }),
    [board, note, quiz, table, file],
  );
  useEffect(() => {
    const kind = FILE_KINDS.find((k) => opened[k] !== null);
    const name = kind ? opened[kind] : null;
    if (kind && name) rememberOpened(kind, name);
  }, [opened]);

  /* The entry the window is on learns the file's id, and keeps up with its name: a cold address
     has no id until the listing answers, and a file renamed while it is open is the same entry
     under a new name. `resolvePlace` on a later pop is what reads it. */
  useEffect(() => {
    if (snapshot) return;
    const kind = FILE_KINDS.find((k) => query.get(k) !== null);
    const name = kind ? query.get(kind) : null;
    /* A page that names no file — home, a listing — is no filed entry any more: a delete of the
       open file replaces its entry with home, and that entry must not still point at the file. */
    if (!kind || !name) {
      markHistoryPlace(null);
      return;
    }
    const id = list.ids[name];
    markHistoryPlace(id ? { kind, name, id } : { kind, name });
  }, [query, list.ids, snapshot]);

  /* `?ref=<id>` is how a reference is followed: an id, never a name, so a link survives
     the target being renamed or moved. It is resolved once and replaced by the name it stands for
     now, which is what every other part of the page already reads. */
  useEffect(() => {
    if (!ref) return;
    let live = true;
    /* The list already knows most ids — but a list kept from an earlier visit may name a file that has
       moved since, so only one the server has answered on this page load is asked. */
    const known = whose(list, ref);
    if (known) {
      setQuery({ ref: null, ...pageQuery(known.kind, known.name) });
      return;
    }
    void fetch(`/__board/resolve?id=${encodeURIComponent(ref)}`)
      .then(async (r) => (r.ok ? ((await r.json()) as { name: string; kind: FileKind }) : null))
      .catch(() => null)
      .then((got) => {
        if (!live) return;
        setQuery(got ? { ref: null, ...pageQuery(got.kind, got.name) } : { ref: null });
      });
    return () => {
      live = false;
    };
    /* Once per `ref`, off the list as it was then: a list arriving later does not ask again. */
  }, [ref, setQuery]);

  /* While a reference is being resolved the page draws nothing — but the sidebar stays, where the
     whole window used to go blank for the round trip. Keyed by its tab, so a tab brought to the
     front draws its own page rather than taking over the last tab's. */
  const common = { goSet, list, open, openQuizzes, openTasks, openTrash, openSearch, goHome };
  const page = ref ? null : <TabPage shown={shown} query={query} setQuery={setQuery} {...common} />;
  /* The notes kept mounted behind it (`ui/tabs/keep.ts`): the most recently in front, up to
     `LIVE_NOTES`. Each is drawn from its own place, and what it sets goes to its tab, not the address. */
  const recency = useRef<string[]>([]);
  recency.current = [active, ...recency.current.filter((id) => id !== active && tabById(tabs, id))];
  const live = new Set(
    recency.current.filter((id) => id !== active && kindOf(tabById(tabs, id)!.place) === "note").slice(0, LIVE_NOTES),
  );
  const behindTabs = useBehindTabs();
  const frames = tabs.list
    .filter((t) => t.id === active || live.has(t.id))
    .map((t) => (
      <TabFrame key={t.id} id={t.id} active={t.id === active}>
        {t.id === active ? (
          page
        ) : (
          <TabPage
            shown={pagesOf(behindTabs.query(t), ai.assistant)}
            query={behindTabs.query(t)}
            setQuery={behindTabs.setter(t.id)}
            {...common}
          />
        )}
      </TabFrame>
    ));
  if (snapshot) return <SearchDoor value={openSearch}>{page}</SearchDoor>;
  return (
    <SearchDoor value={openSearch}>
      <ListProblemProvider value={problem}>
        <Shell
          boards={list.boards}
          notes={list.notes}
          folders={list.folders}
          titles={list.titles}
          ids={list.ids}
          tasks={list.tasks}
          taskFolder={list.taskFolder}
          projects={list.projects}
          events={list.events}
          tags={list.tags}
          quizzes={list.quizzes}
          questions={list.questions}
          tables={list.tables}
          attachments={list.files}
          sizes={list.sizes}
          loading={!list.loaded}
          listFailed={listFailed}
          onRetryList={retryList}
          board={board}
          note={note}
          quiz={quiz}
          table={table}
          file={file}
          tasksOpen={tasks}
          taskPlace={tasksPlaceOf(query)}
          openTasks={openTasks}
          calendarOpen={calendar}
          openCalendar={openCalendar}
          graphOpen={graph}
          openGraph={openGraph}
          quizzesOpen={quizzes}
          openQuizzes={openQuizzes}
          trashOpen={trash}
          openTrash={openTrash}
          assistantOpen={assistant}
          searchOpen={search}
          openAssistant={openAssistantPage}
          openHome={goHome}
          open={open}
          row={
            <WindowRow
              tabs={tabs}
              active={active}
              titles={list.titles}
              onSwitch={switchTab}
              onClose={closeDocTab}
              onCloseOthers={closeOtherTabs}
              onReopen={reopenTab}
              onMove={moveDocTab}
              onNew={newDocTab}
            />
          }
        >
          {frames}
          <TaskFileDrop list={list} />
          {closedTabs.note ? (
            <Toast
              icon={closedTabs.note.trashed ? Trash2 : X}
              data-dag-doctabs-closed={closedTabs.note.trashed ? "trash" : "gone"}
              title={closedTabs.note.text}
              timeout={10_000}
              onTimeout={closedTabs.dismiss}
              onDismiss={closedTabs.dismiss}
              actions={
                closedTabs.note.trashed ? (
                  <Button
                    data-dag-doctabs-closed-trash=""
                    onClick={() => {
                      closedTabs.dismiss();
                      openTrash();
                    }}
                  >
                    View trash
                  </Button>
                ) : undefined
              }
            >
              <ToastWords>{closedTabs.note.text}</ToastWords>
            </Toast>
          ) : null}
        </Shell>
      </ListProblemProvider>
    </SearchDoor>
  );
}

/**
 * Keep the tabs for the next run, and keep each one on its file as the listing changes: a file
 * renamed or moved takes its tabs with it; a tab behind the one in front whose file went to the
 * trash, or is gone, is closed and says so; a tab restored on a file that is gone is dropped without
 * a word. The tab in front is left to its page, which already says what became of its file — the
 * sidebar's Undo, or the page's card.
 */
/** How long the page in front has to follow a rename of its own file before its tab is moved for it. */
const FRONT_FOLLOW_MS = 1000;

function useTabFiles({
  tabs,
  list,
  snapshot,
  active,
  swap,
  placeFor,
  closeDocTab,
}: {
  tabs: Tabs;
  list: BoardTree;
  snapshot: boolean;
  active: { readonly current: string };
  swap(next: URLSearchParams, place: HistoryPlace | null, tab: string): void;
  placeFor(place: string): HistoryPlace | null;
  closeDocTab(id: string): void;
}): { note: { text: string; trashed: boolean } | null; dismiss(): void } {
  const [note, setNote] = useState<{ text: string; trashed: boolean } | null>(null);
  const closed = useRef<string[]>([]);
  const dismiss = useCallback(() => {
    closed.current = [];
    setNote(null);
  }, []);
  /* What each file was called, kept past the listing that no longer has it. */
  const titles = useRef<Record<string, string>>({});
  titles.current = { ...titles.current, ...list.titles };

  useEffect(() => {
    if (snapshot) return;
    if (list.fresh) noteFiles(tabs, tabFiles, list.ids);
    saveTabs(tabs, tabFiles);
  }, [tabs, list, snapshot]);
  useEffect(() => {
    if (snapshot) return;
    addEventListener("pagehide", flushTabs);
    return () => removeEventListener("pagehide", flushTabs);
  }, [snapshot]);

  const moveTo = useCallback(
    (id: string, place: string) => {
      if (id === active.current) swap(addressOf(place, location.search), placeFor(place), id);
      else changeTabs((t) => setPlace(t, id, place));
    },
    [active, swap, placeFor],
  );

  const checking = useRef(new Set<string>());
  useEffect(() => {
    if (snapshot || !list.fresh) return;
    const restored = new Set(restoredTabs);
    restoredTabs.clear();
    const { follow, missing } = reconcile(tabsNow(), tabFiles, list, restored);
    for (const f of follow) {
      if (f.id !== active.current) {
        moveTo(f.id, f.place);
        continue;
      }
      /* The tab in front is first its page's to follow: a note renamed by its own title follows
         itself, keeping its editor, and the listing can land before that answer does. Only an
         address still on the old name a moment later — a rename made elsewhere — is moved here. */
      const was = tabById(tabsNow(), f.id)?.place;
      setTimeout(() => {
        const now = tabById(tabsNow(), f.id);
        if (now && now.place === was && active.current === f.id && placeOf(location.search) === was) moveTo(f.id, f.place);
      }, FRONT_FOLLOW_MS);
    }
    for (const m of missing) {
      const quiet = restored.has(m.id);
      /* The tab in front is its page's to explain, unless nobody has seen it yet. */
      if ((m.id === active.current && !quiet) || checking.current.has(m.id)) continue;
      checking.current.add(m.id);
      /* A fresh listing without the file under its name or its id: it is not in the vault. Whether
         it is in the trash is the trash's to say. */
      void (async () => {
        const trashed = m.doc && !quiet ? !!(await readTrash())?.entries.some((e) => e.doc === m.doc) : false;
        const tab = tabById(tabsNow(), m.id);
        const file = tab ? fileOf(tab.place) : null;
        if (tab && file && file.name === m.name) {
          tabFiles.delete(m.id);
          closeDocTab(m.id);
          if (!quiet) {
            closed.current = [...closed.current, titles.current[m.name] ?? leaf(m.name)];
            const names = closed.current;
            setNote({
              trashed,
              text:
                names.length === 1
                  ? `${names[0]} was closed: ${trashed ? "it was moved to the trash" : "its file is gone"}.`
                  : `${names.length} tabs were closed: ${trashed ? "their files were moved to the trash" : "their files are gone"}.`,
            });
          }
        }
        checking.current.delete(m.id);
      })();
    }
  }, [list, snapshot, moveTo, active, closeDocTab]);

  return { note, dismiss };
}

/**
 * One tab's page in the column: the tab in front, or a note kept mounted behind it — hidden, inert,
 * and told so through `TabFrameContext`, so nothing it listens for on the window hears the page in
 * front's keys. A page that goes leaves its scroll with its tab, and has it back when it is drawn
 * again (`ui/tabs/keep.ts`).
 */
function TabFrame({ id, active, children }: { id: string; active: boolean; children: ReactNode }) {
  const el = useRef<HTMLDivElement>(null);
  const info = useMemo(() => ({ id, active }), [id, active]);
  useLayoutEffect(() => {
    const root = el.current;
    if (!root) return;
    const kept = keptFor<{ scroll?: KeptScroll[] }>(id, "frame", () => ({}));
    const stop = kept.scroll ? restoreScroll(root, kept.scroll) : undefined;
    return () => {
      stop?.();
      kept.scroll = saveScroll(root);
    };
  }, [id]);
  return (
    <TabFrameContext value={info}>
      <div
        ref={el}
        className="dag-docs__page"
        data-dag-docs-page={id}
        data-dag-docs-away={active ? undefined : ""}
        inert={!active}
      >
        {children}
      </div>
    </TabFrameContext>
  );
}

/**
 * A tab behind the one in front reads its own place rather than the address, and what it sets goes
 * to that place. The same objects across renders, so a page kept mounted is not drawn again for
 * nothing.
 */
function useBehindTabs(): { query(tab: Tab): URLSearchParams; setter(id: string): SetQuery } {
  const queries = useRef(new Map<string, URLSearchParams>());
  const setters = useRef(new Map<string, SetQuery>());
  return useMemo(
    () => ({
      query(tab: Tab) {
        const key = `${tab.id} ${tab.place}`;
        let q = queries.current.get(key);
        if (!q) {
          for (const k of queries.current.keys()) if (k.startsWith(`${tab.id} `)) queries.current.delete(k);
          q = addressOf(tab.place, location.search);
          queries.current.set(key, q);
        }
        return q;
      },
      setter(id: string) {
        let f = setters.current.get(id);
        if (!f) {
          f = (key, value) =>
            changeTabs((t) => {
              const tab = tabById(t, id);
              return tab ? setPlace(t, id, placeOf(withPairs(addressOf(tab.place, "").toString(), pairsOf(key, value)))) : t;
            });
          setters.current.set(id, f);
        }
        return f;
      },
    }),
    [],
  );
}

/**
 * One tab's page: a board or a note, and never both on one screen.
 *
 * **A note is a second page, not a mode of this one**. The board page is a
 * canvas: a viewport, an editor that owns every key on the window, a page strip, a dock. A note has
 * none of those, and nothing crosses between the two — so the note page is
 * its own component tree and the canvas does not learn a note exists. In particular `useEditor`'s
 * window key handler and paste listener are simply not mounted under a note, which is what keeps
 * `Delete`, `space` and ctrl+V inside the text a person is typing.
 *
 * `?note=` and `?board=` are exclusive: opening either clears the other.
 */
type TabPageProps = {
  shown: ReturnType<typeof pagesOf>;
  query: URLSearchParams;
  setQuery: SetQuery;
  goSet: GoPage;
  list: BoardTree;
  open: OpenFile;
  openQuizzes(run?: QuizzesRun): void;
  openTasks(place?: TaskPlaceId | KeptPlace): void;
  openTrash(): void;
  goHome(): void;
};

function TabPage(props: TabPageProps) {
  return (
    <PageUnlessLost>
      <PageInFront {...props} />
    </PageUnlessLost>
  );
}

/**
 * Which page the address draws, as a sequence of early returns: a listing page first — Tasks, the
 * Calendar, the Graph, Quizzes, the Trash, the Assistant, Search — then a file, by the order `App`
 * has always read it. One `if` a page keeps the branch shallow enough to read, where the nested
 * ternary it replaced grew one level per page.
 */
function PageInFront({
  shown,
  query,
  setQuery,
  goSet,
  list,
  open,
  openQuizzes,
  openTasks,
  openTrash,
  goHome,
}: TabPageProps): ReactNode {
  if (shown.tasks) return <TasksApp query={query} setQuery={setQuery} list={list} open={open} openTasks={openTasks} />;
  if (shown.calendar) return <CalendarApp query={query} setQuery={setQuery} list={list} open={open} openTasks={openTasks} />;
  if (shown.graph) return <GraphApp query={query} setQuery={setQuery} list={list} open={open} />;
  if (shown.quizzes) return <QuizzesApp query={query} setQuery={setQuery} list={list} open={open} openQuizzes={openQuizzes} />;
  if (shown.trash) return <TrashApp query={query} setQuery={setQuery} list={list} open={open} />;
  if (shown.assistant) return <AssistantApp query={query} setQuery={setQuery} list={list} open={open} />;
  if (shown.search) return <SearchApp query={query} setQuery={setQuery} list={list} open={open} />;
  if (shown.quiz)
    return (
      <QuizApp
        name={shown.quiz}
        query={query}
        setQuery={setQuery}
        list={list}
        open={open}
        openQuizzes={openQuizzes}
        openTrash={openTrash}
        goHome={goHome}
      />
    );
  if (shown.table)
    return (
      <TableApp
        name={shown.table}
        query={query}
        setQuery={setQuery}
        list={list}
        open={open}
        openTrash={openTrash}
        goHome={goHome}
      />
    );
  if (shown.file) return <FileApp name={shown.file} query={query} setQuery={setQuery} list={list} open={open} />;
  if (shown.note)
    return (
      <NoteApp
        name={shown.note}
        query={query}
        setQuery={setQuery}
        goSet={goSet}
        list={list}
        open={open}
        openTrash={openTrash}
        goHome={goHome}
      />
    );
  return (
    <BoardOrHome query={query} setQuery={setQuery} goSet={goSet} list={list} open={open} openTrash={openTrash} goHome={goHome} />
  );
}

/**
 * The lost server is the one state that takes the whole page (#402, #665). The tab and the shell
 * stay, so a person can still reach their other tabs; the page they were reading is not the page
 * any more until the server lets them back in. A tiny wrapper so the page chooser above keeps one
 * `return` and one ternary chain.
 */
function PageUnlessLost({ children }: { children: ReactNode }) {
  const lost = useServerLost();
  return lost ? <ServerLostPage /> : <>{children}</>;
}

/**
 * The sidebar asking this page for a card it draws — the search, Settings or Send feedback.
 *
 * The cards stay rendered by the page because the page is what knows the theme and the board; the
 * sidebar is above both pages and knows neither. So it asks with a document event, the way
 * `dag:tidy` reaches the page from a script. `dag:chrome` and not `dag:settings`, which is the
 * settings-changed event: one name meaning two things is the hazard `docs/architecture/things-that-will-bite.md` records.
 */
function useChromeRequests(on: { search(): void; settings(tab?: SettingsTab): void; feedback(): void }) {
  const ref = useRef(on);
  ref.current = on;
  /* A page kept mounted behind the tab in front is asked nothing: the cards are the front page's. */
  const active = useTabActive();
  useEffect(() => {
    if (!active) return;
    const listen = (e: Event) => {
      const ask = (e as CustomEvent<ChromeAsk>).detail;
      if (ask?.what === "settings") ref.current.settings(ask.tab);
      else if (ask?.what === "search") ref.current.search();
      else if (ask?.what === "feedback") ref.current.feedback();
    };
    document.addEventListener("dag:chrome", listen);
    return () => document.removeEventListener("dag:chrome", listen);
  }, [active]);
}

/**
 * **Find and run** open on a page (#676): the sidebar's *Search* and `space O` — which the same
 * chord puts away again on a board — open it. Search itself is a page now (#677), so nothing here
 * is a second door: the field's last row is the way to it. Plain state: a dialog open for the
 * moment it takes is no preference.
 */
function useFinding() {
  const [field, setField] = useState(false);
  return {
    field,
    openField: useCallback(() => setField(true), []),
    closeField: useCallback(() => setField(false), []),
    toggleField: useCallback(() => setField((v) => !v), []),
  };
}

/**
 * The cards a page without a canvas draws when the chrome asks — find and run, Settings and Send
 * feedback — and the two keys it answers (`usePageKeys`). A board has its own keys (`useEditor`).
 */
function usePageDoors(snapshot: boolean) {
  const finding = useFinding();
  const settings = useSettingsOpen();
  const feedback = useFeedbackOpen();
  useChromeRequests({ search: finding.openField, settings: settings.show, feedback: feedback.show });
  usePageKeys(snapshot, { settings: settings.toggle, search: finding.openField });
  return { ...finding, settings, feedback };
}

/**
 * Whether the feedback card is up. The draft is the card's own and outlives it
 * (`feedback/FeedbackCard.tsx`); this is only open or shut.
 */
function useFeedbackOpen(): { open: boolean; show(): void; close(): void } {
  const [open, setOpen] = useState(false);
  const show = useCallback(() => setOpen(true), []);
  const close = useCallback(() => setOpen(false), []);
  return { open, show, close };
}

/**
 * The keys a page with no canvas answers — a note, the Tasks page: `ctrl+,` for Settings, and
 * `space O` for the search while the caret is not in a text, where a space is a space. `useEditor`
 * owns every key on a board and is not mounted on these pages, so this is the whole of what they
 * hear. It was the note page's own until the Tasks page needed the same two.
 */
/**
 * A key typed into a field, or one something else took, is not the page's: a quiz field opening
 * keeps the letters typed before its editor is there (`RichField`), and a space among them is a
 * space, not `space A`.
 */
function notThePages(e: KeyboardEvent): boolean {
  return typing(e.target) || e.defaultPrevented;
}

function usePageKeys(snapshot: boolean, on: { settings(): void; search(): void }) {
  const ref = useRef(on);
  ref.current = on;
  const active = useTabActive();
  useEffect(() => {
    if (snapshot || !active) return;
    let leader = false;
    const onKey = (e: KeyboardEvent) => {
      /* `ctrl+,` before the typing test: a modifier chord is not a character, and Settings is what
         every editor binds it to — here, while the caret is in the note, as on a board. */
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key === ",") {
        e.preventDefault();
        ref.current.settings();
        return;
      }
      if (notThePages(e)) {
        leader = false;
        return;
      }
      if (e.key === " " && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        leader = !leader;
        return;
      }
      if (leader && e.key.toLowerCase() === "o") {
        e.preventDefault();
        ref.current.search();
      } else if (leader && e.key.toLowerCase() === "a" && aiOn(readSettings(), "assistant")) {
        /* `space A` is the Assistant's, and goes with it when it is turned off (#296). */
        e.preventDefault();
        toggleAssistant();
      } else if (leader && e.key.toLowerCase() === "m") {
        e.preventDefault();
        /* It makes a file, which a locked app refuses, as the board's chord does. */
        if (isLocked()) refuseLocked();
        else openTemplates();
      }
      leader = false;
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [snapshot, active]);
}

/**
 * The one way a page opens Search (#677): `App`'s own visit, so the page is the front tab's, a new
 * history entry, and Back returns to it with the words in its box. A context rather than a prop on
 * every page: it is the same door, and a page that draws a field only has to hand it on.
 */
const SearchDoor = createContext<(query: string) => void>(() => undefined);

/**
 * What every page without a canvas carries: the cards the chrome asks a page for — find and run,
 * Settings and Send feedback — and the two keys such a page answers. The Tasks page's first, then
 * the two quiz pages'; one copy, where a third page would otherwise have made three.
 */
function usePageChrome({
  query,
  setQuery,
  list,
  open,
  quiz = null,
  table = null,
  file = null,
}: {
  query: URLSearchParams;
  setQuery: SetQuery;
  list: BoardTree;
  open: OpenFile;
  /** The quiz or the table that is open, which the search marks as where you are. */
  quiz?: string | null;
  table?: string | null;
  /** And the attachment. */
  file?: string | null;
}): { themeName: string; scheme: "light" | "dark"; openField(): void; openBrowser(): void; cards: ReactNode } {
  const snapshot = query.get("snapshot") === "1";
  const { theme, name: themeName, setName: setTheme } = useTheme(query.get("theme") ?? undefined, snapshot);
  const { field, openField, closeField, settings, feedback } = usePageDoors(snapshot);
  const openSearch = useContext(SearchDoor);
  const openBrowser = useCallback(() => openSearch(""), [openSearch]);
  const chooseTheme = useCallback(
    (n: string) => {
      setTheme(n);
      if (query.get("theme")) setQuery("theme", null);
    },
    [setTheme, query, setQuery],
  );
  const cards = snapshot ? null : (
    <>
      {field ? (
        <FindRun
          boards={list.boards}
          notes={list.notes}
          quizzes={list.quizzes}
          tables={list.tables}
          files={list.files}
          titles={list.titles}
          tasks={list.tasks}
          events={list.events}
          board={null}
          note={null}
          quiz={quiz}
          table={table}
          file={file}
          onOpen={open}
          onOpenAt={(kind, target, part) => {
            aimAt(part);
            open(kind, target);
          }}
          onSearch={openSearch}
          onClose={closeField}
        />
      ) : null}
      {settings.open ? (
        <Settings
          themes={THEME_NAMES}
          themeName={themeName}
          onTheme={chooseTheme}
          boardName={null}
          list={list}
          tab={settings.open.tab}
          onClose={settings.close}
        />
      ) : null}
      {feedback.open ? <FeedbackCard document={null} onClose={feedback.close} /> : null}
    </>
  );
  return { themeName, scheme: theme.color.scheme === "dark" ? "dark" : "light", openField, openBrowser, cards };
}

/** The props every listing page takes: its address, the listing, and the window's own way of opening a file. */
type ListingProps = {
  query: URLSearchParams;
  setQuery: SetQuery;
  list: BoardTree;
  open: OpenFile;
};

/**
 * The Search page (#677, decision 2.2): the field's last row opens it in a tab of its own, with the
 * words in its header. It stays open beside a file, a result opens its file at the passage, and
 * Back returns to it because it is an entry in the window's history as every page is.
 */
function SearchApp({ query, setQuery, list, open }: ListingProps) {
  const snapshot = query.get("snapshot") === "1";
  const { openField, cards } = usePageChrome({ query, setQuery, list, open });
  return (
    <div className="dag-app dag-app--search" data-snapshot={snapshot ? "1" : undefined}>
      <SearchPage
        query={query.get("search") ?? ""}
        list={list}
        snapshot={snapshot}
        onQuery={(next) => setQuery("search", next)}
        onOpen={open}
        onOpenAt={(kind, target, part) => {
          aimAt(part);
          open(kind, target);
        }}
        onField={openField}
      />
      {cards}
    </div>
  );
}

/**
 * The page header of a page that hands it its own controls (#668): Tasks, the Calendar, the Graph,
 * Quizzes and the Trash. The page calls it with its parts; a snapshot draws none.
 */
function usePageHeader(snapshot: boolean, title: string, onBoards: () => void): PageHeader {
  return useCallback(
    (parts: PageHeaderParts) => (snapshot ? null : <Toolbar boardName={null} title={title} onBoards={onBoards} {...parts} />),
    [snapshot, title, onBoards],
  );
}

/** What every page of the app is handed. */
interface PageProps {
  query: URLSearchParams;
  setQuery: SetQuery;
  list: BoardTree;
  open: OpenFile;
}

/** A page with nothing but its header and the cards every page carries: the Graph, the Trash. */
function useHeaderPage(props: PageProps, title: string) {
  const snapshot = props.query.get("snapshot") === "1";
  const chrome = usePageChrome(props);
  return { snapshot, header: usePageHeader(snapshot, title, chrome.openBrowser), ...chrome };
}

/**
 * The Tasks module: *This week* (`?tasks=week`, where it opens, #726), *Inbox*, every note that is a
 * task as a list or a board (`?tasks=1`), and each kept view (`?tasks=kept-<id>`, #731).
 *
 * A third page beside the note and the board, for the note page's reason: nothing on it is a
 * canvas, so `useEditor` is not mounted and owns no key here. It carries the cards the sidebar asks
 * a page for — the search, Settings, Send feedback — as the note page does, and opening a task from
 * it is opening that note.
 */
function TasksApp({
  query,
  setQuery,
  list,
  open,
  openTasks,
}: {
  query: URLSearchParams;
  setQuery: SetQuery;
  list: BoardTree;
  open: OpenFile;
  openTasks(place: "all" | KeptPlace): void;
}) {
  const place: TasksPlace = tasksPlaceOf(query) ?? "all";
  const snapshot = query.get("snapshot") === "1";
  const locked = useLocked() && !snapshot;
  const { openBrowser, cards, scheme } = usePageChrome({ query, setQuery, list, open });
  /* A kept view's page is named by the view. */
  const views = useKeptList(keptIdOf(place) !== null)?.views;
  const header = usePageHeader(snapshot, taskPlaceLabel(place, views), openBrowser);
  /* The New task dialog: the top bar's button, and `C` on the page. */
  const [asking, setAsking] = useState(false);
  /* Whether All tasks or a kept view is drawn as a board, which nothing opens beside. */
  const [board, setBoard] = useState(false);

  /* Projects lists no tasks and a board's columns are the page, so neither has a split. */
  const split = useTaskSplit(list, locked, scheme, open, place === "projects" || board);
  const both = { header, list, locked, asking, onAsk: setAsking, ...split.props };

  return (
    <div
      ref={split.page}
      className="dag-app dag-app--tasks"
      data-snapshot={snapshot ? "1" : undefined}
      data-dag-tasks-place={place}
    >
      {place === "projects" ? (
        <ProjectsView header={header} list={list} locked={locked} onOpen={(name) => open("note", name)} />
      ) : place === "week" ? (
        <ThisWeekView {...both} />
      ) : place === "inbox" ? (
        <InboxView {...both} />
      ) : (
        <PlaceTasks
          key={place}
          {...both}
          place={place}
          query={query}
          setQuery={setQuery}
          onOpenPlace={openTasks}
          onSearch={openBrowser}
          onBoard={setBoard}
        />
      )}
      {cards}
    </div>
  );
}

/**
 * A task beside the list (#727, T4.2): which task the Tasks page has open beside its list, and what
 * opening one does — beside the list when the page has room for both (`TASK_BESIDE_MIN`) and the list
 * is a list, as its page otherwise, and in a tab of its own when the press asked for one. While a task
 * is beside the list the window row's *Details* opens its properties in the side panel; the split is
 * inside the page, so the side panel stays Details or the Assistant.
 */
function useTaskSplit(list: BoardTree, locked: boolean, scheme: "light" | "dark", open: OpenFile, whole: boolean) {
  const page = useRef<HTMLDivElement>(null);
  const room = useBesideRoom(page);
  const [beside, setBeside] = useState<string | null>(null);
  const shown = room && !whole ? beside : null;
  /* A task gone from the vault — trashed, or turned into something else — leaves the split. Gone
     means listed once and then not: a task just made (*Create and open*) is not listed yet. */
  const listed = useRef<string | null>(null);
  if (beside !== null && list.tasks[beside]) listed.current = beside;
  const gone = beside !== null && listed.current === beside && !list.tasks[beside];
  useEffect(() => {
    if (gone) setBeside(null);
  }, [gone]);
  const onOpen = useCallback(
    (name: string) => {
      if (newTabWanted() || !room || whole) return open("note", name);
      setBeside(name);
    },
    [open, room, whole],
  );
  const asPage = useCallback((name: string) => open("note", name, { tab: "front" }), [open]);
  const close = useCallback(() => {
    const was = beside;
    setBeside(null);
    if (was)
      requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-dag-task-open="${CSS.escape(was)}"]`)?.focus());
  }, [beside]);
  const renamed = useCallback((from: string, to: string) => setBeside((b) => (b === from ? to : b)), []);

  /* The task's Details, folded until asked for: the list and the task already share the page. */
  const [panel, setPanel] = useState<"open" | "folded">("folded");
  const [panelRoom, setPanelRoom] = useState(true);
  const assistantHolds = usePanel().open;
  const showPanel = panel === "open" && panelRoom && !assistantHolds;
  const toggle = useCallback(() => {
    if (assistantHolds) {
      closeAssistant();
      return setPanel("open");
    }
    setPanel((was) => (was === "open" ? "folded" : "open"));
  }, [assistantHolds]);
  const details = useMemo<DetailsPanel | null>(
    () =>
      shown
        ? {
            open: showPanel,
            toggle: panelRoom ? toggle : undefined,
            why: panelRoom ? undefined : "The window is too narrow for the properties beside the text",
          }
        : null,
    [shown, showPanel, panelRoom, toggle],
  );
  useDetailsPanel(details);

  const pane = shown ? (
    <TaskBeside
      name={shown}
      list={list}
      locked={locked}
      scheme={scheme}
      panel={assistantHolds ? "folded" : panel}
      onPanelRoom={setPanelRoom}
      onPage={asPage}
      onClose={close}
      onOpenTask={setBeside}
      onRenamed={renamed}
    />
  ) : null;
  return {
    page,
    props: {
      onOpen,
      split: { beside: shown, pane, onFollow: setBeside, onPage: asPage, onClose: close },
    },
  };
}

/**
 * The page an address draws when it names no other: a board's, or — naming no board either — Home.
 * A snapshot with no board stays the board page's empty paper: a picture of Home is no picture.
 */
function BoardOrHome(props: {
  query: URLSearchParams;
  setQuery: SetQuery;
  goSet: GoPage;
  list: BoardTree;
  open: OpenFile;
  openTrash(): void;
  goHome(): void;
}) {
  const { query } = props;
  if (!query.get("board") && query.get("snapshot") !== "1") return <HomeApp {...props} />;
  return <BoardApp {...props} />;
}

/**
 * Home: the page an address that names no page draws (#675) — one reading column headed by the date,
 * with Today, Continue, Practise and Start, each only when it has something (`src/ui/Home.tsx`). A
 * page without a canvas, for the Tasks page's reason. It is never a snapshot's: a picture of a board
 * that is not there is no picture, so `?snapshot=1` with no board stays the board page's empty paper.
 */
function HomeApp({
  query,
  setQuery,
  goSet,
  list,
  open,
}: {
  query: URLSearchParams;
  setQuery: SetQuery;
  goSet: GoPage;
  list: BoardTree;
  open: OpenFile;
}) {
  const sidebar = useSidebar();
  const locked = useLocked();
  const { openBrowser, cards } = usePageChrome({ query, setQuery, list, open });
  const openBoard = useCallback((name: string) => open("board", name), [open]);
  const openNote = useCallback((name: string) => open("note", name), [open]);
  /* Home's ways to start: the sidebar's own flow when there is a shell (it makes, opens and names
     the file where it is drawn), and the two this page can make by itself if it is drawn without
     one — which only a test does. */
  const start = useCallback(
    (kind: StartKind) => {
      if (locked) return refuseLocked();
      if (sidebar) return sidebar.create(kind);
      switch (kind) {
        case "board":
          void createBoard("untitled", blankBoardText()).then((made) => "name" in made && openBoard(made.name));
          return;
        case "note":
          void createNote("untitled", blankNoteText()).then((made) => {
            if ("error" in made) return;
            /* Named in its own title, as one made from the sidebar is. */
            nameWhenOpened(made.name);
            openNote(made.name);
          });
          return;
        case "task":
        case "event":
        case "quiz":
        case "table":
          /* A task, an event, a quiz and a table are the sidebar's to make; without one there is no
             page to make them on, and no path here in the app. */
          return;
      }
    },
    [locked, sidebar, openBoard, openNote],
  );
  return (
    <div className="dag-app dag-app--home">
      <Toolbar boardName={null} title="Home" onBoards={openBrowser} />
      <Home
        list={list}
        locked={locked}
        onStart={start}
        onOpenFile={open}
        onPractise={(name) => goSet({ ...pageQuery("quiz", name), run: "1" })}
      />
      {cards}
    </div>
  );
}

/**
 * The Graph page: the vault as dots and lines, coloured, filtered and grouped by any field —
 * `?graph=1` (#459). A page without a canvas of the board's kind, for the Tasks page's reason:
 * `useEditor` is not mounted, so the wheel, `F`, `+` and `-` are the graph's. Its code is a chunk of
 * its own (`ui/chunks.tsx`), and so is its worker, made only while it is open. A file is opened by
 * following its id (`follow`), as a reference is, so Back comes back here with the graph as it was.
 */
function GraphApp(props: PageProps) {
  const { snapshot, themeName, header, cards } = useHeaderPage(props, "Graph");
  const theme = THEMES[themeName] ?? THEMES[DEFAULT_THEME]!;
  const onOpen = useCallback((id: string) => followRef(hrefFor(id)), []);
  return (
    <div className="dag-app dag-app--graph" data-snapshot={snapshot ? "1" : undefined}>
      <GraphPage header={header} theme={theme} onOpen={onOpen} />
      {cards}
    </div>
  );
}

/**
 * The Trash page: everything deleted, until it is deleted for good — `?trash=1`. A page
 * without a canvas, for the Tasks page's reason; restoring a file puts it back in the sidebar, and
 * "Open it" opens it.
 */
function TrashApp(props: PageProps) {
  const { snapshot, header, cards } = useHeaderPage(props, "Trash");
  return (
    <div className="dag-app dag-app--trash" data-snapshot={snapshot ? "1" : undefined}>
      <TrashView header={header} onOpen={props.open} />
      {cards}
    </div>
  );
}

/**
 * The Assistant page: the chat with the person's own AI, its past chats and the
 * changes it made — `?chat=<id>`. A page without a canvas, for the Tasks page's reason: `useEditor`
 * is not mounted and owns no key here, so the composer's Enter and Escape are the composer's.
 */
function AssistantApp({ query, setQuery, list, open }: ListingProps) {
  const snapshot = query.get("snapshot") === "1";
  const { openBrowser, cards } = usePageChrome({ query, setQuery, list, open });
  return (
    <div className="dag-app dag-app--assistant" data-snapshot={snapshot ? "1" : undefined}>
      {/* A snapshot is a picture of a board; there is no chat in it, and no header of one. */}
      {!snapshot && (
        <AssistantView
          raw={query.get("chat")}
          onChat={(id) => setQuery("chat", id ?? "new")}
          onOpen={open}
          onBoards={openBrowser}
        />
      )}
      {cards}
    </div>
  );
}

/**
 * The project and the tag a page is narrowed to, from its address — the Tasks page's and the
 * Calendar's. `project=` is the id of the project's note, so a link to a project's tasks survives the
 * project being renamed or moved; the page turns it into the name it is listed under now. `tag=` is
 * the tag's name: a tag has no id, and a rename rewrites every document anyway.
 */
function useScopeAndTag(query: URLSearchParams, setQuery: SetQuery, list: BoardTree) {
  const wanted = query.get("project");
  const scope = useMemo<ProjectFilter>(() => {
    if (!wanted) return { kind: "all" };
    if (wanted === NO_PROJECT) return { kind: "none" };
    const name = Object.keys(list.ids).find((n) => list.ids[n] === wanted);
    return name ? { kind: "project", name } : { kind: "all" };
  }, [wanted, list.ids]);
  const chooseScope = useCallback(
    (next: ProjectFilter) =>
      setQuery("project", next.kind === "all" ? null : next.kind === "none" ? NO_PROJECT : (list.ids[next.name] ?? null)),
    [setQuery, list.ids],
  );
  const tagFilter = useMemo(() => tagFilterOf(query.get("tag")), [query]);
  const chooseTag = useCallback((next: TagFilter) => setQuery("tag", tagParam(next)), [setQuery]);
  return { scope, chooseScope, tagFilter, chooseTag };
}

/**
 * Which range a bare `?calendar=1` opens — this browser's last (`CALENDAR_VIEW`), the week when it
 * has none. What an older app wrote, `{view, days}` with *Rows* or a run of days, opens the week.
 */
function readCalendarView(): CalView {
  try {
    return viewOf((JSON.parse(readPref(CALENDAR_VIEW) ?? "{}") as { view?: unknown }).view);
  } catch {
    return "week";
  }
}

/**
 * The Calendar page: tasks, events and notes on one timeline — `?calendar=`, whose value is
 * the range (`day`, `week`, `month`; `1` is this browser's last, and an old `rows` or `days` the
 * week), with the day beside it (`date=`) so a reload and a link land where they were, and `project=`
 * the Tasks page's filter, by the project note's id. **Not `view=`**, which is the read-only page's
 * key: one name meaning two things is the hazard `docs/architecture/things-that-will-bite.md` records.
 *
 * A page without a canvas, for the Tasks page's reason. **What it shows and where a week starts are
 * the account's** (`CALENDAR_HIDE`, `WEEK_START`), read through `usePref` so the
 * Settings card moving one redraws the page under it.
 */
function CalendarApp({
  query,
  setQuery,
  list,
  open,
  openTasks,
}: {
  query: URLSearchParams;
  setQuery: SetQuery;
  list: BoardTree;
  open: OpenFile;
  /** *Pull from Todo*, on the plan's side: the Tasks page, where Todo is. */
  openTasks(): void;
}) {
  const snapshot = query.get("snapshot") === "1";
  const locked = useLocked() && !snapshot;
  const sidebar = useSidebar();
  const { openBrowser, cards } = usePageChrome({ query, setQuery, list, open });
  const header = usePageHeader(snapshot, "Calendar", openBrowser);
  const [last] = useState(readCalendarView);
  const rawView = query.get("calendar");
  const view: CalView = rawView === "1" || !rawView ? last : viewOf(rawView);
  const rawDate = query.get("date");
  const day = rawDate && /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : dayOf(new Date());

  const [weekStart] = useWeekStart();
  const [hidden, onHidden] = useCalendarHidden();
  useReminderFocus();

  const onGo = useCallback(
    (next: { view?: CalView; day?: string | null }) => {
      const v = next.view ?? view;
      writeLocal(CALENDAR_VIEW, JSON.stringify({ view: v }));
      /* `days=` was a run of days' count: an address that still carries one loses it here. */
      setQuery({ calendar: v, days: null, ...(next.day !== undefined ? { date: next.day } : {}) });
    },
    [view, setQuery],
  );

  const { scope, chooseScope, tagFilter, chooseTag } = useScopeAndTag(query, setQuery, list);

  return (
    <div className="dag-app dag-app--calendar" data-snapshot={snapshot ? "1" : undefined}>
      <CalendarView
        header={header}
        list={list}
        view={view}
        day={day}
        weekStart={weekStart}
        hidden={hidden}
        onHidden={onHidden}
        scope={scope}
        onScope={chooseScope}
        tagFilter={tagFilter}
        onTagFilter={chooseTag}
        onGo={onGo}
        onOpen={(name, tab) => open("note", name, { tab })}
        onDuplicate={(name) => sidebar?.duplicate("note", name)}
        onTrash={(name) => sidebar?.trash("note", name)}
        onTasks={openTasks}
        locked={locked}
      />
      {cards}
    </div>
  );
}

/** A quiz's text when it is typed into the Quizzes page: its title and nothing else yet. */
const quizText = (title: string): string => `---\ntitle: ${JSON.stringify(title)}\n---\n`;

/**
 * The Quizzes page: every quiz as a list row with Mistakes first — `?quizzes=1` — and the
 * runs it starts, `?quizzes=1&run=mistakes` and `run=folder:<path>`.
 */
function QuizzesApp({
  query,
  setQuery,
  list,
  open,
  openQuizzes,
}: {
  query: URLSearchParams;
  setQuery: SetQuery;
  list: BoardTree;
  open: OpenFile;
  openQuizzes(run?: QuizzesRun): void;
}) {
  const snapshot = query.get("snapshot") === "1";
  const running = query.get("run") === "mistakes";
  const folder = folderOfRun(query.get("run"));
  const { openBrowser, cards } = usePageChrome({ query, setQuery, list, open });
  const header = usePageHeader(snapshot, running ? "Mistakes" : folder !== null ? folderLabel(folder) : "Quizzes", openBrowser);
  const practice = usePractice(!snapshot);
  const locked = useLocked() && !snapshot;
  const create = useCallback(
    async (title: string) => {
      const made = await createQuiz(titleStem(title), quizText(title));
      if ("name" in made) open("quiz", made.name);
    },
    [open],
  );
  return (
    <div className="dag-app dag-app--quizzes" data-snapshot={snapshot ? "1" : undefined}>
      {running ? (
        <MistakesRun header={header} list={list} onExit={() => openQuizzes()} />
      ) : folder !== null ? (
        <FolderRun
          key={folder}
          header={header}
          folder={folder}
          list={list}
          locked={locked}
          onExit={() => openQuizzes()}
          onMistakes={() => openQuizzes("mistakes")}
        />
      ) : (
        <QuizzesView
          header={header}
          list={list}
          practice={practice}
          onOpen={(name) => open("quiz", name)}
          onPractice={(name) => setQuery({ ...pageQuery("quiz", name), run: "1" })}
          onMistakes={() => openQuizzes("mistakes")}
          onPracticeFolder={(f) => openQuizzes(`folder:${f}`)}
          onCreate={locked ? undefined : (title) => void create(title)}
        />
      )}
      {cards}
    </div>
  );
}

/** A run whose questions are being read: its header bare, and the quiet line (#665). */
function RunLoading({ header }: { header: PageHeader }) {
  return (
    <>
      {header({})}
      <PageLoading label="Reading the questions…" className="dag-run dag-run--loading" data={{ "data-dag-run": "loading" }} />
    </>
  );
}

/**
 * The Mistakes run: every question in Mistakes, from every quiz, in the order the server asks them
 * (streak, then longest since last seen).
 *
 * **Read once when the run starts, and again only on Again.** The pool moves under every answer —
 * that is what practising does to it — and a run that followed it would restart itself after each
 * one. What the run asks is fetched here: the pool names quizzes by id, the list turns ids into
 * names, and only the quizzes the pool names are read.
 */
function MistakesRun({ header, list, onExit }: { header: PageHeader; list: BoardTree; onExit(): void }) {
  const [questions, setQuestions] = useState<RunQuestion[] | null>(null);
  const [graduate, setGraduateState] = useState(2);
  const ids = useRef(list.ids);
  ids.current = list.ids;
  const titles = useRef(list.titles);
  titles.current = list.titles;
  const loading = useRef(false);

  const load = useCallback(async () => {
    if (loading.current) return;
    loading.current = true;
    try {
      await flushAnswers();
      const p = await readPractice();
      if (!p) return setQuestions([]);
      setGraduateState(p.graduate);
      if (p.pool.length === 0) return setQuestions([]);
      const byId = Object.fromEntries(Object.entries(ids.current).map(([name, id]) => [id, name]));
      /* The list not in yet: wait for it, rather than decide every question's quiz has gone. */
      if (Object.keys(byId).length === 0) return;
      const wanted = [...new Set(p.pool.map((e) => e.quiz))].filter((id) => byId[id]);
      const quizzes = new Map<
        string,
        { name: string; description: string; shuffle: boolean; questions: Map<string, Question> }
      >();
      await Promise.all(
        wanted.map(async (id) => {
          const name = byId[id]!;
          const r = await fetch(`/__board/get?name=${encodeURIComponent(name)}&kind=quiz`).catch(() => null);
          if (!r?.ok) return;
          const { text } = (await r.json()) as { text: string };
          const parsed = parseQuiz(text);
          quizzes.set(id, {
            name,
            description: parsed.description,
            shuffle: parsed.shuffle,
            questions: new Map(parsed.questions.flatMap((q) => (q.id ? [[q.id, q] as const] : []))),
          });
        }),
      );
      setQuestions(
        p.pool.flatMap((e) => {
          const quiz = quizzes.get(e.quiz);
          const question = quiz?.questions.get(e.question);
          if (!quiz || !question || !askable(question)) return [];
          return [
            {
              quiz: {
                name: quiz.name,
                title: titles.current[quiz.name],
                id: e.quiz,
                description: quiz.description,
                shuffle: quiz.shuffle,
              },
              question,
            },
          ];
        }),
      );
    } finally {
      loading.current = false;
    }
  }, []);

  /* Until the first answer, every time the list changes: the list arrives after the page does. */
  useEffect(() => {
    if (questions === null) void load();
  }, [list.ids, questions, load]);

  if (questions === null) return <RunLoading header={header} />;
  return (
    <Runner
      header={header}
      questions={questions}
      title="Mistakes"
      showSource
      record={(q, correct) =>
        q.quiz.id && q.question.id && answer({ quiz: q.quiz.id, question: q.question.id, correct, run: "mistakes" })
      }
      /* Back to loading first, so the last run's score is not what shows while the pool is asked again. */
      onAgain={() => setQuestions(null)}
      onExit={onExit}
      exitLabel="Back to the quizzes"
      empty={`Nothing in Mistakes. A question you get wrong comes here, and leaves once you get it right ${graduate} ${
        graduate === 1 ? "time" : "times in a row"
      } here.`}
      after={(wrong, right) =>
        wrong
          ? `${right} right and ${wrong} still to practice.`
          : `All ${right} right. Each one leaves Mistakes once it has been right ${graduate} ${graduate === 1 ? "time" : "times in a row"}.`
      }
    />
  );
}

/**
 * Every quiz in a folder as one run: `?quizzes=1&run=folder:<path>`, the quizzes under it in
 * the sidebar's order (`folderQuizzes`) and each one's questions in its own order, every answer
 * recorded against its own quiz as an ordinary run — so Mistakes and each quiz's count stay right.
 *
 * **Read once when the run starts**, as the Mistakes run is; Again asks the same questions with the
 * options drawn afresh. A quiz whose questions have no id yet is stamped first, a write per quiz, as
 * Practice does before a quiz's own run — and not while the app is locked, when the
 * questions that have none are still asked and not recorded.
 */
function FolderRun({
  header,
  folder,
  list,
  locked,
  onExit,
  onMistakes,
}: {
  header: PageHeader;
  folder: string;
  list: BoardTree;
  locked: boolean;
  onExit(): void;
  onMistakes(): void;
}) {
  const [questions, setQuestions] = useState<RunQuestion[] | null>(null);
  const names = folderQuizzes(list.quizzes, list.titles, folder);
  const key = names.join("\n");
  const latest = useRef(list);
  latest.current = list;

  useEffect(() => {
    /* The server's list not in yet: wait for it rather than read a kept one, whose names may have
       moved, or decide the folder is empty. Read once: `key` is what the folder held then. */
    if (questions !== null || !latest.current.fresh) return;
    let live = true;
    void (async () => {
      const { titles, ids } = latest.current;
      const read = await Promise.all(
        names.map(async (name) => {
          const r = await fetch(`/__board/get?name=${encodeURIComponent(name)}&kind=quiz`).catch(() => null);
          if (!r?.ok) return null;
          let { text, base } = (await r.json()) as { text: string; base: string };
          if (!locked && parseQuiz(text).questions.some((q) => askable(q) && q.id === undefined)) {
            const stamped = stampIds(text).text;
            const put = await fetch(`/__board/put?name=${encodeURIComponent(name)}&kind=quiz`, {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ text: stamped, base }),
            }).catch(() => null);
            if (put?.ok) text = stamped;
          }
          const quiz = parseQuiz(text);
          return quiz.questions.filter(askable).map((question) => ({
            quiz: { name, title: titles[name], id: ids[name], description: quiz.description, shuffle: quiz.shuffle },
            question,
          }));
        }),
      );
      if (live) setQuestions(read.flatMap((q) => q ?? []));
    })();
    return () => {
      live = false;
    };
  }, [key, list.fresh, questions, locked]);

  if (questions === null) return <RunLoading header={header} />;
  return (
    <Runner
      header={header}
      questions={questions}
      title={folderLabel(folder)}
      showSource
      record={(q, correct) =>
        q.quiz.id && q.question.id && answer({ quiz: q.quiz.id, question: q.question.id, correct, run: "quiz" })
      }
      onMistakes={() => void flushAnswers().then(onMistakes)}
      onExit={onExit}
      exitLabel="Back to the quizzes"
      empty={
        names.length
          ? "No quiz in this folder has a question that can be asked yet. Each needs a prompt and options, one of them ticked, or a model answer."
          : "There is no quiz in this folder."
      }
      after={(wrong) =>
        wrong ? `${wrong} ${wrong === 1 ? "question" : "questions"} went into Mistakes.` : "Nothing went into Mistakes."
      }
    />
  );
}

/** The question of two writers on a quiz, under the page header: the same questions, changed twice. */
function QuizConflict({ onKeep, onTheirs }: { onKeep(): void; onTheirs(): void }) {
  return (
    <div className="dag-quiz__conflict" role="alert" data-dag-quiz-conflict="">
      <span>Somebody changed the same questions while you were editing.</span>
      <button type="button" data-dag-quiz-keep="" onClick={onKeep}>
        Keep mine
      </button>
      <button type="button" data-dag-quiz-theirs="" onClick={onTheirs}>
        Use theirs
      </button>
    </div>
  );
}

/**
 * A quiz's own page: the form that edits it, and the run that practises it — `?quiz=`,
 * and `&run=1` for the run. A snapshot is the sheet, every question with its answers.
 */
function QuizApp({
  name,
  query,
  setQuery,
  list,
  open,
  openQuizzes,
  openTrash,
  goHome,
}: {
  name: string;
  query: URLSearchParams;
  setQuery: SetQuery;
  list: BoardTree;
  open: OpenFile;
  openQuizzes(run?: QuizzesRun): void;
  openTrash(): void;
  goHome(): void;
}) {
  const snapshot = query.get("snapshot") === "1";
  const running = !snapshot && query.get("run") === "1";
  const locked = useLocked() && !snapshot;
  const { openBrowser, cards, scheme } = usePageChrome({ query, setQuery, list, open, quiz: name });
  const file = useQuizFile(name);
  const quiz = useMemo(() => parseQuiz(file.text), [file.text]);
  /* A snapshot is ready once the sheet is drawn, boards embedded in it included. */
  const sheet = useRef<HTMLDivElement>(null);
  usePublishDrawn(sheet, file.text, { enabled: snapshot && file.state.status === "ready" });
  const target = useTarget();
  const title = list.titles[name] ?? splitNote(file.text).title ?? leaf(name);
  const id = list.ids[name];
  const askableCount = quiz.questions.filter(askable).length;

  /* What a run asks is what the quiz said when it started: another writer's edit mid-run must not
     move the question somebody is answering. Started again, it reads the file again. */
  const [runFrom, setRunFrom] = useState<string | null>(null);
  useEffect(() => {
    if (!running) setRunFrom(null);
    else if (runFrom === null && file.state.status === "ready") setRunFrom(file.text);
  }, [running, runFrom, file.state.status, file.text]);
  const runQuestions = useMemo<RunQuestion[]>(() => {
    if (runFrom === null) return [];
    const { description, questions, shuffle } = parseQuiz(runFrom);
    return questions.filter(askable).map((question) => ({ quiz: { name, title, id, description, shuffle }, question }));
  }, [runFrom, name, title, id]);

  /* A run records against every question's id, so a question with none gets one first — in one
     write, before the first answer. */
  const practise = useCallback(async () => {
    /* Locked, the stamp is a write and is skipped: the run still asks every question, and
       records the ones that already have an id — practising changes no file. */
    if (!locked && quiz.questions.some((q) => askable(q) && q.id === undefined)) {
      file.change(stampIds(file.text).text);
      await file.flush();
    }
    setQuery("run", "1");
  }, [quiz, file, setQuery, locked]);

  const exportQuiz = useCallback(
    async (_kind: "md") => {
      await file.flush();
      saveFile(`${fileStem(name)}.quiz.md`, id ? sealId(file.text, id) : file.text, "text/markdown");
    },
    [file, name, id],
  );

  const problem = file.state.status === "problem" ? file.state.problem : null;
  /* A run that has its questions draws the header itself, with the count and its way out. */
  const asking = running && !problem && file.state.status !== "loading" && runFrom !== null;
  /* What the header says the page is, which a file with a problem cannot. */
  const where = problem ? { boardName: null } : { boardName: name, title, kind: "quiz" as const };
  /* A run's header is the count and a way out; the exports stay in More. */
  const exportMenu = id && !asking ? <ExportButton key={name} what="quiz" options={QUIZ_EXPORTS} onExport={exportQuiz} /> : null;
  /* The header, and under it the question of two writers: the form's, and a run's own parts (#680). */
  const pageHeader: PageHeader = (parts) => (
    <>
      {snapshot ? null : (
        <Toolbar
          {...where}
          onBoards={openBrowser}
          more={!problem && id ? exportRows(QUIZ_EXPORTS, exportQuiz) : []}
          action={parts.action}
        >
          {parts.children}
          <Backlinks id={id} />
          {exportMenu}
        </Toolbar>
      )}
      {file.state.status === "conflict" ? <QuizConflict onKeep={file.keepMine} onTheirs={file.useTheirs} /> : null}
    </>
  );
  /* *Practice* is the page's main action while the quiz is not being run. */
  const practiceAction: PageHeaderParts["action"] =
    file.state.status === "ready" && !running
      ? {
          label: "Practice",
          verb: "Practice",
          render: (words) => (
            <Button
              variant="primary"
              size="sm"
              data-dag-quiz-practice=""
              disabled={askableCount === 0}
              title={
                askableCount === 0
                  ? "Add a question with a prompt and a correct option first"
                  : "Answer the questions, one at a time"
              }
              onClick={() => void practise()}
            >
              <Play size={14} strokeWidth={2} aria-hidden="true" />
              {words}
            </Button>
          ),
        }
      : undefined;
  let body: ReactNode;
  if (file.state.status === "loading")
    body = <PageLoading label={`Reading “${title}”…`} className="dag-quiz dag-quiz--loading" />;
  else if (problem)
    body = (
      <FileProblem
        kind="quiz"
        name={name}
        problem={problem}
        onSearch={snapshot ? undefined : openBrowser}
        onTrash={snapshot ? undefined : openTrash}
        onHome={snapshot ? undefined : goHome}
        onRetry={snapshot || problem.reason !== "unreachable" ? undefined : file.retry}
      />
    );
  else if (snapshot)
    body = (
      <div className="dag-quiz-page" ref={sheet}>
        <Sheet name={name} title={title} description={quiz.description} questions={quiz.questions} />
      </div>
    );
  else if (locked && !running)
    /* Locked: the sheet a snapshot draws — every question with its answer marked — rather
       than a form of fields that would each refuse. Practice is still there. */
    body = (
      <div className="dag-quiz-page" data-dag-quiz-locked="">
        <Sheet name={name} title={title} description={quiz.description} questions={quiz.questions} />
      </div>
    );
  else if (running)
    body =
      runFrom === null ? (
        <PageLoading label="Reading the questions…" className="dag-run dag-run--loading" data={{ "data-dag-run": "loading" }} />
      ) : (
        <Runner
          header={pageHeader}
          questions={runQuestions}
          title={title}
          record={(q, correct) => id && q.question.id && answer({ quiz: id, question: q.question.id, correct, run: "quiz" })}
          onMistakes={() => void flushAnswers().then(() => openQuizzes("mistakes"))}
          onExit={() => setQuery("run", null)}
          empty="This quiz has no question that can be asked yet. Each needs a prompt and at least two options, one of them ticked."
          after={(wrong) =>
            wrong ? `${wrong} ${wrong === 1 ? "question" : "questions"} went into Mistakes.` : "Nothing went into Mistakes."
          }
        />
      );
  else
    body = (
      <QuizEditor name={name} scheme={scheme} text={file.text} onChange={file.change} target={target} onTargetShown={clearTarget}>
        <span
          className="dag-quiz__status"
          data-dag-quiz-saving={file.state.status === "ready" && file.state.saving ? "" : undefined}
        >
          {/* What is unfinished is the form's to say, under the description, with a way to it (#257). */}
          {file.state.status === "ready" && file.state.failed ? "Not saved yet. Trying again." : ""}
        </span>
      </QuizEditor>
    );

  return (
    <div className="dag-app dag-app--quiz" data-snapshot={snapshot ? "1" : undefined}>
      {asking ? null : pageHeader({ action: practiceAction })}
      {body}
      {cards}
    </div>
  );
}

/**
 * An attachment's own page, `?file=<name>`: its title, which is where it is renamed, and
 * the file drawn — a picture, a PDF through pdf.js, audio, video, text, or a card to save it from.
 * The toolbar carries where it is used (its backlinks), Download and Share.
 *
 * It knows the file exists before it draws a byte of it, off `/__board/files`: a picture or a
 * player pointed at a name that has gone is a 404 on the console.
 */
function FileApp({
  name,
  query,
  setQuery,
  list,
  open,
}: {
  name: string;
  query: URLSearchParams;
  setQuery: SetQuery;
  list: BoardTree;
  open: OpenFile;
}) {
  const snapshot = query.get("snapshot") === "1";
  const locked = useLocked() && !snapshot;
  const { openBrowser, cards } = usePageChrome({ query, setQuery, list, open, file: name });
  const files = useFiles();
  const sidebar = useSidebar();
  const found = files.files.find((f) => f.name === name);
  const title = found?.title ?? list.titles[name] ?? leaf(name);
  const id = found?.id ?? list.ids[name];
  /* A new title moves the file to the title's stem, extension kept — and this page with it. */
  const retitle = useCallback(
    async (next: string) => {
      const made = await retitleFile(name, next, "file");
      if (!made) return false;
      if (made !== name) {
        sidebar?.renamed("file", name, made);
        setQuery({ file: made });
      }
      return true;
    },
    [name, sidebar, setQuery],
  );
  return (
    <div className="dag-app dag-app--file" data-snapshot={snapshot ? "1" : undefined}>
      {!snapshot && (
        <Toolbar boardName={name} title={title} kind="file" onBoards={openBrowser}>
          <Backlinks id={id} />
        </Toolbar>
      )}
      {!files.loaded ? (
        <main className="dag-file" data-dag-file-view="loading">
          <PageLoading label={`Reading “${title}”…`} />
        </main>
      ) : found ? (
        <FileView
          key={name}
          name={name}
          title={title}
          bytes={found.bytes}
          url={fileUrl({ name })}
          download={fileUrl({ name }, true)}
          /* Renaming is a change to the file, so a locked page draws its title as text. */
          onRetitle={snapshot || locked ? undefined : retitle}
        />
      ) : (
        <main className="dag-file" data-dag-file-missing="" data-dag-ready="">
          <StateForm
            title="This file is not here any more"
            sentence="It may have been deleted, moved or renamed outside this page."
          />
        </main>
      )}
      {cards}
    </div>
  );
}

/**
 * A table's own page: the grid over one tab, and the tabs along the bottom — `?table=`,
 * and `&tab=` for the tab. A snapshot is every tab, one after another. The page itself is
 * `src/ui/table/TablePage.tsx`; this is where it meets the address and the cards every page carries.
 */
function TableApp({
  name,
  query,
  setQuery,
  list,
  open,
  openTrash,
  goHome,
}: {
  name: string;
  query: URLSearchParams;
  setQuery: SetQuery;
  list: BoardTree;
  open: OpenFile;
  openTrash(): void;
  goHome(): void;
}) {
  const snapshot = query.get("snapshot") === "1";
  const { openBrowser, cards } = usePageChrome({ query, setQuery, list, open, table: name });
  const onTab = useCallback((tab: string | null) => setQuery("tab", tab), [setQuery]);
  return (
    <TablePage
      key={name}
      name={name}
      list={list}
      tab={query.get("tab")}
      onTab={onTab}
      onBrowse={openBrowser}
      onTrash={openTrash}
      onHome={goHome}
      snapshot={snapshot}
    >
      {cards}
    </TablePage>
  );
}

/**
 * What the window row's *Details* opens on a board (#667, #670): the selected item's properties, then
 * the board's own. With nothing selected it opens on the board's alone, so it is never refused on a
 * board that is drawn; the lock takes the item's panel with everything else that writes, and leaves
 * the board's properties to read.
 *
 * Opened from its button it **follows the selection**: picking one item shows that item's above the
 * board's, and clicking the paper leaves the board's. Opened by a double-click on an item, it is that
 * item's panel as it always was, and closes when the selection moves off it.
 */
function useBoardDetails({
  snapshot,
  board,
  editingItem,
  locked,
  selected,
  editor,
}: {
  snapshot: boolean;
  board: unknown;
  editingItem: unknown;
  locked: boolean;
  selected: ReadonlySet<string>;
  editor: Pick<Editor, "close" | "ctl">;
}): { fileOpen: boolean; openFile(): void; shut(): void } {
  const sole = selected.size === 1 ? ([...selected][0] ?? null) : null;
  const { close, ctl } = editor;
  const shown = !snapshot && Boolean(board);
  const editing = Boolean(editingItem);
  /* Details asked for on the board itself, from its button or its More: open until it is shut. */
  const [fileOpen, setFileOpen] = useState(false);
  const shut = useCallback(() => {
    setFileOpen(false);
    close();
  }, [close]);
  const openFile = useCallback(() => {
    setFileOpen(true);
    if (sole && !locked) ctl.open(sole);
  }, [sole, locked, ctl]);
  /* Following the selection: an item picked while Details is open on the board is shown above it. */
  const editingRef = useRef(editing);
  editingRef.current = editing;
  useEffect(() => {
    if (fileOpen && sole && !locked && !editingRef.current) ctl.open(sole);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the selection moving is the trigger, not the panel opening
  }, [sole]);
  const details = useMemo<DetailsPanel | null>(() => {
    if (!shown) return null;
    if (editing || fileOpen) return { open: true, toggle: shut, close: shut };
    return { open: false, toggle: openFile };
  }, [shown, editing, fileOpen, shut, openFile]);
  useDetailsPanel(details);
  return { fileOpen: shown && fileOpen, openFile, shut };
}

/**
 * A board's Details (#670), in the side panel: the panel on the item being edited first, then the
 * board's own properties — its layout and what links here. Drawn while either is open.
 */
function BoardDetailsPanel({
  item,
  fileOpen,
  onShut,
  board,
  editor,
  problems,
  repairOf,
  onRepair,
  editable,
  docId,
}: {
  item: BoardItem | null;
  fileOpen: boolean;
  onShut(): void;
  board: Board;
  editor: Editor;
  problems: readonly Problem[];
  repairOf(p: Problem): Repair | null;
  onRepair?(fix: Fix): Promise<string | null>;
  editable: boolean;
  docId: string | null | undefined;
}) {
  if (!item && !fileOpen) return null;
  return (
    <DetailsSlot>
      {/* The item's panel has its own way out on a phone; the board's alone needs the column's. */}
      <DetailsColumn label="Details" hook="board" className="dag-details--board" onClose={item ? undefined : onShut}>
        {item ? (
          <Inspector
            item={item}
            editor={editor}
            boardName={board.name}
            pages={board.pages}
            boardLinks={board.links}
            boardItems={board.items}
            problems={problems}
            repairOf={repairOf}
            onRepair={onRepair}
          />
        ) : null}
        <BoardDetails board={board} editable={editable} docId={docId} onMeta={editor.setMeta} />
      </DetailsColumn>
    </DetailsSlot>
  );
}

/**
 * The hooks *Turn into*'s rows on a note's page keep from the rows they were (#721): a check that
 * pressed *Make it a task* or *Not an event* presses the row that does it now.
 */
const TURN_HOOKS: Readonly<Record<string, string>> = {
  "note>task": "data-dag-note-make-task",
  "note>event": "data-dag-note-make-event",
  "task>note": "data-dag-taskbar-untask",
  "event>note": "data-dag-eventbar-unevent",
  "project>note": "data-dag-projectbar-unproject",
};
/**
 * What a project's page puts on its header (#728): *Display* and its menu, and whether its New task
 * dialog is up. `null` on any other note. Another note, and both are shut.
 */
function useProjectPage(name: string, project: Project | undefined) {
  const [menu, setMenu] = useState<{ at: Spot; opener: HTMLElement } | null>(null);
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    setMenu(null);
    setAsking(false);
  }, [name]);
  if (!project) return null;
  return {
    menu,
    asking,
    onAsk: setAsking,
    closeMenu: () => setMenu(null),
    display: displayPart(menu ? { of: "display" } : null, (el) => setMenu((had) => (had ? null : { at: under(el), opener: el }))),
  };
}

/**
 * The note page: the toolbar, the note, and the board list.
 *
 * `space O` opens the list here too — while the caret is not in the text, where a space is a space.
 * It is the one chord a note page has, because it is the one thing a person on a note needs from
 * the board page's vocabulary: somewhere else to go.
 */
function NoteApp({
  name,
  query,
  setQuery,
  goSet,
  list,
  open,
  openTrash,
  goHome,
}: {
  name: string;
  query: URLSearchParams;
  setQuery: SetQuery;
  /** The Tasks and Calendar pages, from a project's bar: pages somebody went to, so entries. */
  goSet: GoPage;
  list: BoardTree;
  open: OpenFile;
  openTrash(): void;
  goHome(): void;
}) {
  const snapshot = query.get("snapshot") === "1";
  /* Why the note has no page, when it has none — what the top bar stops naming. */
  const [problem, setProblem] = useState<LoadProblem | null>(null);
  const { theme, name: themeName, setName: setTheme } = useTheme(query.get("theme") ?? undefined, snapshot);
  const { boards, notes } = list;
  const [title, setTitle] = useState<string | undefined>(undefined);
  /* Whether the note is a task, as the page holds it — `undefined` for a plain note. */
  const [task, setTaskState] = useState<Task | undefined>(undefined);
  /* And whether it is a project, which is what the bar under the title counts for. */
  const [project, setProjectState] = useState<Project | undefined>(undefined);
  /* And whether it is an event, which the top bar's *Turn into* rows read the kind from. */
  const [event, setEventState] = useState<NoteEvent | undefined>(undefined);
  const noteId = useIndex().docs.find((d) => d.kind === "note" && d.name === name)?.id;
  /* A note's properties (#670): in Details, beside the text, or under its title — and whether the
     window has room for them beside it at all. A task's is this browser's choice, open until it is
     folded (#311); any other note's is shut until it is asked for, as decision 4.2 drew it. */
  const [taskPanel, setTaskPanel] = useState<"open" | "folded">(() => (readPref(TASK_PANEL) === "folded" ? "folded" : "open"));
  const [notePanel, setNotePanel] = useState<"open" | "folded">("folded");
  const [panelRoom, setPanelRoom] = useState(true);
  const isTask = Boolean(task);
  const panel = isTask ? taskPanel : notePanel;
  const togglePanel = useCallback(() => {
    if (!isTask) return setNotePanel((was) => (was === "open" ? "folded" : "open"));
    setTaskPanel((was) => {
      const next = was === "open" ? "folded" : "open";
      writeLocal(TASK_PANEL, next);
      return next;
    });
  }, [isTask]);
  /* What the window row's *Details* opens here (#667): the note's properties, in the side panel beside
     its text (#669). On a task the button carries the attribute the bar's toggle had, with the state
     it says. While the Assistant holds the side panel the properties step aside under the title —
     the one tenant rule — without touching what was chosen, so they come back when the Assistant is
     closed; pressing *Details* then is asking for them, and swaps the tenant. */
  const hasPage = !problem;
  const assistantHolds = usePanel().open;
  const showPanel = panel === "open" && panelRoom && !assistantHolds;
  const detailsToggle = useCallback(() => {
    if (!assistantHolds) return togglePanel();
    closeAssistant();
    if (panel !== "open") togglePanel();
  }, [assistantHolds, panel, togglePanel]);
  const details = useMemo<DetailsPanel | null>(
    () =>
      hasPage
        ? {
            open: showPanel,
            toggle: panelRoom ? detailsToggle : undefined,
            why: panelRoom ? undefined : "The window is too narrow for the properties beside the text",
            hook: isTask ? { "data-dag-taskpanel-toggle": showPanel ? "open" : "folded" } : undefined,
          }
        : null,
    [hasPage, isTask, showPanel, panelRoom, detailsToggle],
  );
  useDetailsPanel(details);
  /* The projects a task can be in — every one, a finished one last — and what the listing knows of this one. */
  const projectChoices = useMemo(() => choicesOf(list.projects, list.titles), [list.projects, list.titles]);
  /* The task before and after this one, in the order the Tasks page last drew — or, opened from
     anywhere else, the open tasks in the page's default order. */
  const steps = useMemo(() => {
    if (!task) return [];
    return stepOrder(name, () => {
      const rows = Object.entries(list.tasks).map(([n, t]) => ({ name: n, task: t, title: list.titles[n] ?? leaf(n) }));
      const open = rows.filter((r) => !finished(r.task.state));
      return (open.some((r) => r.name === name) ? open : rows).sort(compareTasks).map((r) => r.name);
    });
  }, [task, name, list.tasks, list.titles]);
  const stepAt = steps.indexOf(name);
  /* The task this one is a sub-task of (#718), resolved off the listing: gone when none carries its number. */
  const parentLine = useParentLine(list, task?.parent);
  /* And its own sub-tasks, drawn as rows under its description (#727). */
  const subtasks = useSubtasks(list, name, task?.number);
  /*
   * What the project holds, off the listing: every task whose `project:` line names it, wherever its
   * file is (#719) — counted by state, its progress with a cancelled task left out, and what is wrong
   * with it in words. The listing is one round trip behind the page, so a note made a project a moment
   * ago may not be in `projects` yet; it is counted as itself until it is.
   */
  const projectTasks = useRef<ProjectTasksHandle | null>(null);
  const members = useMemo<ProjectMembers | undefined>(() => {
    if (!project) return undefined;
    const projects = list.projects[name] ? list.projects : { ...list.projects, [name]: project };
    const names = projectNames(projects, list.titles);
    const states: TaskState[] = [];
    const joins: Record<string, Joined> = {};
    for (const [n, t] of Object.entries(list.tasks)) {
      const join = list.joins[n];
      if (!join || memberOf(join, names) !== name) continue;
      joins[n] = join;
      states.push(t.state);
    }
    const { counts, done, total } = progressOf(states);
    const id = list.ids[name];
    return {
      counts,
      done,
      total,
      problems: projectProblems(name, names, projects, list.titles, joins),
      onTasks: id ? () => goSet({ ...pageQuery("board", null), tasks: "1", project: id }) : undefined,
      onCalendar: id ? () => goSet({ ...pageQuery("board", null), calendar: "1", project: id }) : undefined,
      onMilestone: (milestone) => projectTasks.current?.editMilestone(milestone),
      onRemoveMilestone: (milestone) => projectTasks.current?.removeMilestone(milestone),
    };
  }, [project, name, list.projects, list.titles, list.tasks, list.joins, list.ids, goSet]);
  const sidebar = useSidebar();

  /* A title written on the page moves the file, and the page stays up (`useNoteKey`). */
  const mounted = useNoteKey(name);
  const { moved } = mounted;
  const renamed = useCallback(
    (from: string, to: string) => {
      /* The favourites follow, as they do for a rename made in the sidebar. */
      sidebar?.renamed("note", from, to);
      /* Read off the address, not a closure: a note left before its rename answered is not followed. */
      if (new URLSearchParams(location.search).get("note") !== from) return;
      moved(to);
      setQuery({ note: to });
    },
    [sidebar, setQuery, moved],
  );
  /* Find and run, Settings and Send feedback, which a note could not reach until the sidebar:
     the note page has no dock, and the dock's `⋯` was the only door to either. Search itself is a
     page (#677), so the field's last row is the only way to it. */
  const { field, closeField, settings, feedback } = usePageDoors(snapshot);
  const openSearch = useContext(SearchDoor);
  const openBrowser = useCallback(() => openSearch(""), [openSearch]);

  /*
   * Export. The note's text comes from the page showing it, which knows what is
   * on screen and what is still waiting to be saved; a PDF is that text set out for paper by
   * `NotePrint` and printed once everything in it has arrived. `ready` is what to do then: print, on
   * this page; hand the page back to whoever asked, for `dag:export` below.
   */
  const noteHandle = useRef<NoteHandle | null>(null);
  const writeProject = useCallback((change: ProjectChange) => noteHandle.current?.project(change), []);
  const [printing, setPrinting] = useState<{
    title?: string;
    task?: Task;
    project?: Project;
    event?: NoteEvent;
    tags: string[];
    body: string;
    ready(): void;
  } | null>(null);
  const noteText = useCallback(async () => {
    const text = await noteHandle.current?.text();
    if (text == null) throw new Error("the note has not loaded yet");
    return text;
  }, []);
  /* *Turn into* (#721): what is waiting to be saved goes first, then the route turns the file, and the
     page adopts the new kind as it adopts any outside write. The notice's Undo is `Shell`'s. */
  const turnHere = useCallback(
    async (to: TurnKind) => {
      await noteHandle.current?.text();
      await turnFile(name, to);
    },
    [name],
  );
  const exportNote = useCallback(
    async (kind: "pdf" | "md") => {
      const text = await noteText();
      /* With the attachments and pictures it names beside it, in a zip, when it names any. */
      if (kind === "md") return saveWithFiles(name, `${fileStem(name)}.note.md`, text);
      const { title: heading, body } = splitNote(text);
      await new Promise<void>((resolve) =>
        setPrinting({
          title: heading,
          task: taskOf(text),
          project: projectOf(text),
          event: eventOf(text),
          tags: tagsOf(text),
          body,
          ready: () => {
            printAs(heading ?? leaf(name));
            setPrinting(null);
            resolve();
          },
        }),
      );
    },
    [name, noteText],
  );

  /* Another note opened while a sheet was waiting to be drawn takes the sheet away: it is the old
     note's text, and printing it under the new one's name would be a PDF of the wrong file. The
     button is keyed on the name for the same reason, so it does not stay "Exporting…" for ever. */
  useEffect(() => () => setPrinting(null), [name]);

  /* `dag:export` with `kind: "pdf"` sets the note out for paper and answers with its title once it is
     drawn, leaving it up — the board page's event, and for its reason: `anydag note export --format
     pdf` drives this page under `?snapshot=1`, where there is no menu, and prints it itself. A note
     kept behind the tab in front is not the one asked for. */
  const active = useTabActive();
  useEffect(() => {
    if (!active) return;
    const onExport = (e: Event) => {
      const d = (e as CustomEvent<{ kind?: string; reply?: (v: string) => void; fail?: (why: string) => void } | null>).detail;
      if (!d?.reply || d.kind !== "pdf") return;
      const { reply, fail } = d;
      noteText().then(
        (text) => {
          const { title: heading, body } = splitNote(text);
          setPrinting({
            title: heading,
            task: taskOf(text),
            project: projectOf(text),
            event: eventOf(text),
            tags: tagsOf(text),
            body,
            ready: () => reply(heading ?? leaf(name)),
          });
        },
        (why: unknown) => fail?.(why instanceof Error ? why.message : String(why)),
      );
    };
    document.addEventListener("dag:export", onExport);
    return () => document.removeEventListener("dag:export", onExport);
  }, [name, noteText, active]);

  const chooseTheme = useCallback(
    (n: string) => {
      setTheme(n);
      if (query.get("theme")) setQuery("theme", null);
    },
    [setTheme, query, setQuery],
  );

  const locked = useLocked() && !snapshot;
  /* A project's page (#728) makes tasks and has a Display, both from the header; its rows are
     `ProjectTasks`, under the note's text. */
  const projectPage = useProjectPage(name, project && !problem ? project : undefined);
  /* A row that changes the file is greyed while locked, rather than gone: the menu still
     says what unlocking gives back. */
  const writes = (row: MoreItem): MoreItem => (locked ? { ...row, disabled: true } : row);

  return (
    <div className="dag-app dag-app--note" data-snapshot={snapshot ? "1" : undefined}>
      {!snapshot && (
        <Toolbar
          boardName={problem ? null : name}
          title={problem ? undefined : title}
          kind={problem ? undefined : "note"}
          onBoards={openBrowser}
          display={projectPage?.display}
          action={projectPage ? newTaskAction(locked, projectPage.onAsk) : undefined}
          more={
            /* Once the index has it, which is when it is known to exist. A plain note becomes a task
               or an event here — the `⋯`, where two labelled buttons would take the room the
               note's own title needs. */
            !problem && noteId
              ? [
                  /* *Turn into* (#721): one step from what it is to each of the other three. These rows
                     were *Make it a task*, *Make it an event* and each kind's way back, and keep their hooks. */
                  ...turnsFrom(task ? "task" : project ? "project" : event ? "event" : "note").map((to, i) =>
                    writes({
                      key: `turn-${to}`,
                      label: turnLabel(to),
                      icon: TURN_ICON[to],
                      hook: TURN_HOOKS[`${task ? "task" : project ? "project" : event ? "event" : "note"}>${to}`],
                      split: i === 0,
                      title: `Turn this into ${TURN_LABEL[to]}: only its kind changes, and turning it back restores it`,
                      onSelect: () => void turnHere(to),
                    }),
                  ),
                  ...exportRows(NOTE_EXPORTS, exportNote),
                ]
              : []
          }
        >
          {task && !problem && stepAt >= 0 && steps.length > 1 ? (
            <span className="dag-taskstep" data-dag-taskstep="">
              <span className="dag-taskstep__at" data-dag-taskstep-at="">
                {stepAt + 1} of {steps.length}
              </span>
              <IconButton
                aria-label="Previous task"
                data-dag-taskstep-prev=""
                disabled={stepAt === 0}
                onClick={() => open("note", steps[stepAt - 1]!)}
              >
                <ChevronUp size={16} strokeWidth={2} aria-hidden="true" />
              </IconButton>
              <IconButton
                aria-label="Next task"
                data-dag-taskstep-next=""
                disabled={stepAt === steps.length - 1}
                onClick={() => open("note", steps[stepAt + 1]!)}
              >
                <ChevronDown size={16} strokeWidth={2} aria-hidden="true" />
              </IconButton>
            </span>
          ) : null}
          <Backlinks id={noteId} />
          {noteId ? <ExportButton key={name} what="note" options={NOTE_EXPORTS} onExport={exportNote} /> : null}
        </Toolbar>
      )}
      <NoteView
        key={mounted.key}
        name={name}
        scheme={theme.color.scheme === "dark" ? "dark" : "light"}
        snapshot={snapshot}
        locked={locked}
        onTitle={setTitle}
        onTask={setTaskState}
        onProject={setProjectState}
        onEvent={setEventState}
        members={members}
        below={(held) => (
          <ProjectTasks
            name={name}
            project={held}
            list={list}
            locked={locked}
            asking={projectPage?.asking ?? false}
            onAsk={(asking) => projectPage?.onAsk(asking)}
            onOpen={(task) => open("note", task)}
            onWrite={writeProject}
            problems={members?.problems ?? []}
            handle={projectTasks}
            display={projectPage?.menu ?? null}
            onDisplayClose={() => projectPage?.closeMenu()}
          />
        )}
        onRenamed={renamed}
        panel={assistantHolds ? "folded" : panel}
        onPanelRoom={setPanelRoom}
        projects={projectChoices}
        facts={list.tasks[name]}
        parent={parentLine}
        noteId={noteId}
        subtasks={subtasks}
        onOpenTask={(n) => open("note", n)}
        onOpenNote={(n) => open("note", n)}
        taskFolder={list.taskFolder}
        onProblem={setProblem}
        onSearch={openBrowser}
        onTrash={openTrash}
        onHome={goHome}
        handle={noteHandle}
      />
      {printing ? (
        <NotePrint
          name={name}
          title={printing.title}
          task={printing.task}
          project={printing.project}
          event={printing.event}
          tags={printing.tags}
          body={printing.body}
          theme={paperTheme(theme)}
          onReady={printing.ready}
        />
      ) : null}
      {field && !snapshot ? (
        <FindRun
          boards={boards}
          notes={notes}
          titles={list.titles}
          tasks={list.tasks}
          events={list.events}
          board={null}
          note={name}
          quizzes={list.quizzes}
          files={list.files}
          onOpen={open}
          onOpenAt={(kind, target, part) => {
            /* The part goes into the hash first, so the page that opens finds it there — and the
               note already open, which does not reopen, hears it through `dag:target`. */
            aimAt(part);
            if (kind !== "note" || target !== name) open(kind, target);
          }}
          onSearch={openSearch}
          onClose={closeField}
        />
      ) : null}
      {settings.open && !snapshot ? (
        <Settings
          themes={THEME_NAMES}
          themeName={themeName}
          onTheme={chooseTheme}
          boardName={null}
          list={list}
          tab={settings.open.tab}
          onClose={settings.close}
        />
      ) : null}
      {feedback.open && !snapshot ? <FeedbackCard document={{ kind: "note", name }} onClose={feedback.close} /> : null}
    </div>
  );
}

/** The board's body while its file is read: blank for the beat, then one quiet line (#665). */
function BoardLoading({ name, board, problem }: { name: string | null; board: unknown; problem: unknown }) {
  return name && !board && !problem ? <PageLoading label={`Reading “${name}”…`} className="dag-board-loading" /> : null;
}

function BoardApp({
  query,
  setQuery,
  goSet,
  list,
  open,
  openTrash,
  goHome,
}: {
  query: URLSearchParams;
  setQuery: SetQuery;
  /** A board's own page, as a new history entry: the strip's tabs are pages somebody visits. */
  goSet: GoPage;
  list: BoardTree;
  open: OpenFile;
  openTrash(): void;
  goHome(): void;
}) {
  const { boards, notes } = list;
  const saved = useSavedComponents();
  const savedComponents = useMemo(() => saved.map(toBlueprint), [saved]);

  /*
   * No `?board=` is no board.
   *
   * It used to fall back to `boards[0]` — so a cold load opened whichever file sorted first,
   * usually somebody's reference fixture, and the only clue that this was an accident rather than
   * a choice was not recognising it. `Welcome` is what stands here now: an empty board, and the
   * two ways on. Every link, script and Playwright check already carries `?board=`, so nothing
   * that meant to open something is affected.
   */
  const boardName = query.get("board");
  const handle = useBoard(boardName);
  const { board, problem } = handle;

  /* A board opened, for the logs when somebody said yes: its size and how many of each diagram it
     holds — counts, never a name. Once per board per page load; `track` does nothing on a snapshot. */
  const counted = useRef<string | null>(null);
  useEffect(() => {
    if (!board || !boardName || counted.current === boardName) return;
    counted.current = boardName;
    const kinds: Record<string, number> = {};
    let diagrams = 0;
    for (const it of board.items) {
      if (!isDiagramType(it.type)) continue;
      diagrams++;
      kinds[it.type] = (kinds[it.type] ?? 0) + 1;
    }
    track("board.open", { items: board.items.length, diagrams, pages: board.pages.length, ...kinds });
  }, [board, boardName]);

  /* What an import just made, of whatever kind its name said (`importKind`). */
  const openImported = useCallback((made: string, kind: FileKind = "board") => open(kind, made), [open]);

  /* Declared before the theme, which now needs it: a snapshot reads no stored preference. */
  const snapshot = query.get("snapshot") === "1";
  /* Read only: the selection, the keys that read and a pan stay; everything that writes is
     not drawn, and `useEditor` refuses it underneath. A snapshot is read-only already. */
  const locked = useLocked() && !snapshot;
  const { theme, name: themeName, setName: setTheme } = useTheme(query.get("theme") ?? undefined, snapshot);

  /* Whether find and run is up. Plain state and nothing more: a field somebody opened for the two
     seconds it takes to switch files is not a preference, which is exactly what `SIDEBAR` was and
     why that key went with the column it remembered. */
  const { field, openField, closeField, toggleField } = useFinding();
  const openSearch = useContext(SearchDoor);
  const openBrowser = useCallback(() => openSearch(""), [openSearch]);

  /* The library too. Closed until asked for: a board is read more often than it is built. A tray a
     person asks for takes the caret into its search; one remembered from the last visit, or shown by
     a save, leaves the focus where it was. */
  const [library, setLibrary] = useState(() => readFlag(LIBRARY, false));
  const libraryAsked = useRef(false);
  const trayEscape: TrayEscape = useRef(null);
  const showLibrary = useCallback((open: boolean) => {
    setLibrary(open);
    writeFlag(LIBRARY, open);
  }, []);
  const askLibrary = useCallback(
    (open: boolean) => {
      libraryAsked.current = open;
      showLibrary(open);
    },
    [showLibrary],
  );
  const closeLibrary = useCallback(() => {
    libraryAsked.current = false;
    showLibrary(false);
  }, [showLibrary]);
  const toggleLibrary = useCallback(() => setLibrary((v) => ((libraryAsked.current = !v), writeFlag(LIBRARY, !v), !v)), []);

  /* What the app does, as opposed to what a board says. Not in the query string: a preference is
     not part of what a shared `?board=…` link means, which is the same argument the theme makes. */
  const settings = useSettingsOpen();
  /* The keys have one home (#678): `space ?` and the dock's *Shortcuts* are a way to it. */
  const showSettings = settings.show;
  const showShortcuts = useCallback(() => showSettings("shortcuts"), [showSettings]);

  /* Sending feedback. Plain state beside Settings, for the same reason. The draft is not a
     preference and not part of a board: the card holds it in memory, past a close or a failed send. */
  const feedback = useFeedbackOpen();
  useChromeRequests({ search: openField, settings: settings.show, feedback: feedback.show });

  /* Choosing a theme now is choosing: a `?theme=` in the URL outranks the stored preference, so a
     pick made while one is present would be recorded and then ignored. */
  const chooseTheme = useCallback(
    (n: string) => {
      setTheme(n);
      if (query.get("theme")) setQuery("theme", null);
    },
    [setTheme, query, setQuery],
  );

  /* A `?page=` the board does not have is not a page. `open` clears the key on every switch,
     but it cannot answer for a link somebody shared — `?board=x&page=page-9` — or for the round
     trip where the query has moved on and `board` is still the previous file. Falling back to the
     first page is what both of those want, and it is what the tabs already draw as selected. */
  const asked = query.get("page");
  const page = asked && board?.pages.some((p) => p.id === asked) ? asked : (board?.pages[0]?.id ?? "page-1");
  const viewport = useRef<ViewportHandle>(null);
  const body = useRef<HTMLDivElement>(null);

  /* Items that size themselves report back here, and diagrams where their nodes sit — see
     `src/view/drawing.ts`, which the read-only view shares. */
  const { sizes, nodeBoxes, onMeasure } = useMeasures();

  const laidOut = useMemo(() => (board ? placeItems(board, page, sizes) : new Map()), [board, page, sizes]);

  /* What this board's tab keeps while another is in front (`ui/tabs/keep.ts`): its undo and
     selection, and the view of each page. */
  const editorKeep = useTabKeep<EditorKeep>("editor", () => ({}));
  const viewKeep = useTabKeep<ViewKeep>(`view:${boardName ?? ""}\u0000${page}`, () => ({}));
  /* Selection, gestures, the clipboard, undo: everything a person does to the items. `places` is
     the flow's answer with the gesture in progress on top, until the file agrees. */
  const editor = useEditor({
    board,
    page,
    laidOut,
    handle,
    viewport,
    grid: theme.metric.grid,
    barePad: theme.metric.frame.barePad,
    enabled: !snapshot,
    locked,
    onLibrary: toggleLibrary,
    onLibraryOpen: () => showLibrary(true),
    onTrayEscape: () => trayEscape.current?.() ?? false,
    onHelp: showShortcuts,
    onBoards: toggleField,
    onSettings: settings.toggle,
    onOpenBoard: openImported,
    onOpenPage: (p) => goSet("page", p),
    keep: editorKeep,
  });
  const { places, selected, editing, ctl } = editor;

  /*
   * A sidebar row let go over this canvas: its card, placed where the pointer was — the
   * same card the library's *Your notes* places, through the same `place`, so a task lands as its
   * status and a note as its text. Read off the list for the id and the title the card is made of;
   * a file the list does not know yet has no id to point at, and nothing is placed.
   */
  const listRef = useRef(list);
  listRef.current = list;
  const editorRef = useRef(editor);
  editorRef.current = editor;
  const gridOf = useRef(theme.metric.grid);
  gridOf.current = theme.metric.grid;
  useEffect(() => {
    if (snapshot) return;
    const onPlace = (e: Event) => {
      const d = (e as CustomEvent<PlaceFile>).detail;
      if (!d) return;
      if (locked) return void refuseLocked();
      const known = listRef.current;
      const ed = editorRef.current;
      const at = ed.toBoard(d.x, d.y);
      /* An attachment lands as a picture drawn from it, at the width the placement rule gives its
         pixels, or as the card anything else is. The picture is measured first; one that
         will not load lands at the card's width rather than not at all. */
      const card = async (f: { kind: FileKind; name: string }): Promise<Component | null> => {
        const id = known.ids[f.name];
        if (!id || (f.kind === "board" && f.name === boardName)) return null;
        if (f.kind !== "file")
          return noteCard({ id, name: f.name, title: known.titles[f.name], task: known.tasks[f.name], kind: f.kind });
        const land = (w?: number) => fileCard({ id, name: f.name, title: known.titles[f.name] }, w);
        if (!isPicture(f.name)) return land();
        const img = new Image();
        img.src = fileUrl({ id });
        return img
          .decode()
          .then(() => land(placedWidth(img.naturalWidth, devicePixelRatio, readSettings().paste, gridOf.current)))
          .catch(() => land());
      };
      /* Several — a selection let go here — go down together in one write, in a row. */
      void Promise.all(d.files.map(card)).then((made) => {
        const all = made.filter((c): c is Component => c !== null);
        if (all.length === 1) ed.place(all[0]!, at);
        else ed.placeAll(all, at);
      });
    };
    document.addEventListener("dag:place-file", onPlace);
    return () => document.removeEventListener("dag:place-file", onPlace);
  }, [snapshot, boardName, locked]);

  const bounds = useMemo(() => contentBounds(places), [places]);

  /*
   * The rewrite preview, and the request that produced it.
   *
   * Nothing about a rewrite is editor state: the gesture is a call to `ctl.rewrite`, and nothing
   * touches the file before the answer is accepted. So the answer is held
   * here, and the preview is *the substitution below* — the item the canvas draws is a shallow
   * copy with the draft's body, and the parse, the ELK layout and the render run on it exactly as
   * they run on anything else. A discarded or aborted rewrite leaves the file as it was, because
   * the file was never part of the mechanism.
   */
  const [pending, setPending] = useState(false);
  const [preview, setPreview] = useState<{ id: string; draft: Draft; lost: string[]; unparsed: boolean } | null>(null);
  const [refusal, setRefusal] = useState<{ message: string; reason?: LlmReason; detail?: DraftDiagnostic[] } | null>(null);
  /* The item a request or a refusal is about, so the toolbar can stand beside it after the
     selection has moved on. */
  const [runFor, setRunFor] = useState<string | null>(null);
  /* The dialog a change is described in, which item it is about, and what has been typed into it.
     The text outlives the dialog so "Try again" reopens it as it was left; it belongs to one item,
     and opening the dialog on another starts empty. */
  const [asking, setAsking] = useState(false);
  /* Which AI features this board draws (#296): one that is off leaves no control behind. */
  const ai = useAi();
  /* The leader's chords are this board's commands in find and run (#676), while it is the tab in front. */
  useLeaderCommands(ai, editor.run, editor.enabled, snapshot);
  const [askFor, setAskFor] = useState<string | null>(null);
  const [askText, setAskText] = useState("");
  const rewriteCtl = useRef<AbortController | null>(null);
  /* Nothing of a rewrite is committed until Accept, so the request and its answer go with the page. */
  useEffect(() => () => rewriteCtl.current?.abort(), []);

  const onRewrite = useCallback(
    (ids: string[], text: string) => {
      if (ids.length === 0) return;
      /* A second submit cancels the first: the server cancels the model call when the client goes
         away (`res.on("close")`), and only one answer can stand on an item. */
      rewriteCtl.current?.abort();
      const cancel = new AbortController();
      rewriteCtl.current = cancel;
      setPreview(null);
      setRefusal(null);
      setRunFor(ids[0]!);
      setPending(true);
      editor.ctl
        .rewrite(ids, text, cancel.signal)
        .then((out) => {
          if (cancel.signal.aborted) return;
          if (out.reason === "multi")
            return setRefusal({ message: "A rewrite takes one diagram at a time. Select just the one to change." });
          if (out.reason === "not-diagram")
            return setRefusal({ message: "This item has no diagram DSL to rewrite: notes, images and links are not diagrams." });
          if (out.reason === "missing")
            return setRefusal({
              message: "That item is gone. It was deleted, or the board changed while the model was thinking.",
            });
          if (!out.ok || !out.draft) {
            return setRefusal({
              message: out.error ?? "The model's answer still has problems.",
              detail: out.diagnostics.length ? out.diagnostics : undefined,
            });
          }
          setPreview({ id: ids[0]!, draft: out.draft, lost: out.lost, unparsed: out.unparsed });
        })
        .catch((e: Error) => {
          if (cancel.signal.aborted) return;
          setRefusal({ message: e.message, reason: (e as { reason?: LlmReason }).reason });
        })
        .finally(() => {
          if (rewriteCtl.current === cancel) {
            rewriteCtl.current = null;
            setPending(false);
          }
        });
    },
    [editor.ctl],
  );

  /* Accept can be refused, and the proposal has to survive that. `applyRewrite` answers `false`
     when the item has gone or the write was refused against a version that moved — the same case
     `generateFor` degrades for a prompt card rather than leaving it sitting on "Drawing…".
     Clearing the preview on the way out would take the answer with it and say nothing: the person
     presses Accept, watches the drawing revert to what it was, and has no way back to a draft that
     took seconds and a paid call to get. So the proposal stands, the refusal is shown beside it,
     and Accept is still there to try again. */
  const onAccept = useCallback(() => {
    if (!preview) return;
    void editor.ctl.applyRewrite(preview.id, preview.draft).then((done) => {
      if (done) {
        /* Both, or a refusal from the attempt before would outlive the proposal it was about and
           the bar would fall back to showing it over a rewrite that has just landed. */
        setPreview(null);
        setRefusal(null);
        /* What was asked for has landed; the next change starts from nothing. */
        setAskText("");
      } else setRefusal({ message: "The board changed while the model was answering, so the change was not saved. Try again." });
    });
  }, [preview, editor.ctl]);

  const onDiscard = useCallback(() => {
    rewriteCtl.current?.abort();
    setPreview(null);
    setRefusal(null);
    setPending(false);
  }, []);

  /* The toolbar's ✨, and "Try again" after a refusal: the dialog opens on the one diagram the run
     was about, or else the one selected, with the text left in it if it is the same item. */
  const onAsk = useCallback(() => {
    const target = refusal ? runFor : selected.size === 1 ? [...selected][0]! : null;
    if (!target) return;
    setRefusal(null);
    if (target !== askFor) {
      setAskFor(target);
      setAskText("");
    }
    setAsking(true);
  }, [refusal, runFor, selected, askFor]);

  const onSendAsk = useCallback(() => {
    if (!askFor || !askText.trim()) return;
    setAsking(false);
    onRewrite([askFor], askText.trim());
  }, [askFor, askText, onRewrite]);

  /* A reason's "Try again" (or another provider after switching to it): send the same change again
     without reopening the dialog, so checking after a sign-in is one press and not a retype. */
  const onRetry = useCallback(() => {
    const target = runFor ?? askFor;
    if (!target || !askText.trim()) return;
    onRewrite([target], askText.trim());
  }, [runFor, askFor, askText, onRewrite]);

  /* *Change with AI* turned off (#296) takes a rewrite with it: the request is cancelled, a
     proposal is thrown away unwritten, and the dialog shuts — nothing of it was in the file yet. */
  useEffect(() => {
    if (ai.rewrite) return;
    onDiscard();
    setAsking(false);
  }, [ai.rewrite, onDiscard]);

  /* Escape lets go of the rewrite wherever focus is. The bar owns its own Escape — the settings
     card's idiom, and the one that works while a person is typing in the field, because the
     editor's key chain leaves a focused INPUT alone — but it only sees keys that pass through it.
     Focus may be anywhere: on the paper after a click away, on a chip, on the viewport. So a
     window listener stands beside it while anything is held. The editor's own chain is registered
     first and keeps its slice (it cannot be preempted, only accompanied), so a press with the
     focus on the body clears what the chain says plus the rewrite; in the field, only the rewrite.
     `onDiscard` is idempotent, so the two handlers overlapping costs nothing. */
  useEffect(() => {
    /* The dialog's Escape is the dialog's: it closes the card and must not reach a run as well. */
    if ((!preview && !refusal && !pending) || asking) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      onDiscard();
    };
    addEventListener("keydown", onKey, true);
    return () => removeEventListener("keydown", onKey, true);
  }, [preview, refusal, pending, asking, onDiscard]);

  /* What the bar shows: a standing proposal first, then a refusal, then a request in flight. */
  const barRun: RewriteRun = preview
    ? { phase: "preview", ...preview, failed: refusal?.message }
    : refusal
      ? { phase: "refused", id: runFor ?? undefined, message: refusal.message, reason: refusal.reason, detail: refusal.detail }
      : pending
        ? { phase: "running", id: runFor ?? undefined }
        : { phase: "idle" };

  /*
   * What is on the paper — which is not everything in the file.
   *
   * An `edges` fence is an item so that the panel, the patcher, undo and the clipboard can all
   * reach it, and it draws nothing. Leaving it in here would be quietly fatal rather than merely
   * wrong: `ready` below waits for every one of these to report a measured size, and an item that
   * never renders never reports one, so `data-dag-ready` would never fire — hanging every Playwright
   * check and `snapshot.mjs` on any board that holds a link.
   *
   * **The preview's item is substituted here.** A shallow copy with the draft's body, and its type
   * when the person asked for another kind of diagram — `proposedItem` in `src/edit/rewrite.ts`,
   * beside `rewriteOps`, so the preview and what Accept writes are one rule. The model's own fence
   * attributes are overlaid only at Accept. Everything downstream — `DiagramItem`'s parse,
   * the ELK layout, the render — runs on it exactly as it runs on anything else, because `Item`
   * takes a `BoardItem` and the copy is one; that is the whole mechanism, and no component knows
   * it is drawing a proposal. It is **not a commit**: `board` is untouched, the file is untouched,
   * and Accept is the only thing that writes.
   *
   * Not under `?snapshot=1`: a screenshot is a fact about the file, and the proposal is not in it.
   * `hash` is rebuilt over the body, the same recipe `parseBoard` uses, so the layout cache misses
   * rather than handing back the old drawing's answer.
   */
  const items = useMemo(() => {
    if (!board) return [];
    const shown = preview && !snapshot ? preview : null;
    return board.items
      .filter((it) => it.page === page && !it.hidden && !isLinkType(it.type))
      .map((it) => {
        if (!shown || shown.id !== it.id || !isDiagramType(it.type)) return it;
        return proposedItem(it, shown.draft);
      });
  }, [board, page, preview, snapshot]);

  /*
   * `data-dag-ready` means *finished*, and the bar is higher than it looks.
   *
   * An item gets a placeholder box the moment it is parsed, so "every item has a position" is true
   * long before any diagram has been through ELK — a snapshot taken then catches a board of empty
   * frames. The real signal is that every item has reported its own measured size, which for a
   * diagram happens only once its layout comes back.
   */
  /* `board !== null` is what says the file has loaded; the sizes are what say it has been drawn.
     An empty *page* is legitimately finished the moment it is parsed — there is nothing on it to
     wait for — and requiring an item meant a page a person had just added never became ready and
     `snapshot.mjs` sat on it until it timed out. */
  const ready = board !== null && items.every((it) => sizes.has(it.id));
  usePublishReady(true, ready, sizes, bounds);

  /*
   * A link to one item — a search result, or a reference written `dag:<id>#<item>` —
   * opens the board **on that item**: its page, the view framed on it, and it selected, which is
   * the one highlight the canvas already has. Waits for `ready`, because a box measured before the
   * diagram has been through ELK is a placeholder, and framing a placeholder frames the wrong place.
   *
   * `board.name` is checked against the query because the board is one round trip stale across a
   * switch: for a render it is still the previous file, and an item id like `md-1` is on most of
   * them. The part is let go once shown, or if this board has no such item — see `refs/target.ts`.
   */
  const target = useTarget();
  const selectItems = editor.select;
  useEffect(() => {
    if (!target || snapshot) return;
    /* A board that is not there has no item to show, and a part left waiting would be found by
       whichever board is opened next. */
    if (!boardName || problem) return clearTarget();
    if (!board || board.name !== boardName) return;
    const it = board.items.find((x) => x.id === target);
    if (!it || it.hidden || isLinkType(it.type)) return clearTarget();
    if (it.page !== page) return setQuery("page", it.page);
    const box = ready ? places.get(it.id) : undefined;
    if (!box) return;
    viewport.current?.show(box);
    selectItems([it.id]);
    clearTarget();
  }, [target, snapshot, board, boardName, problem, page, ready, places, selectItems, setQuery]);

  /*
   * The standing rewrite proposal is marked on the item it would replace — painted, not rendered.
   *
   * `Item` is memoised and `data-dag-item` is the only hook on its box; threading the mark down as
   * a prop would re-render every diagram on the board whenever a model's answer landed, the exact
   * thing the memo exists to prevent. The same paint-not-render split as the pick ring, and the
   * same ref trick: re-applying an attribute the element already carries is a no-op on the DOM.
   *
   * The effect has **no dependency list**, for the same reason the pick ring's repaint does not:
   * the draft's diagram reaches the DOM only once its parse and its layout have come back, several
   * renders after the preview state changed, with nothing about the preview in a dependency to
   * name that moment. One `querySelector` per render is cheaper than inventing a signal from
   * inside a memoised, asynchronously laid out subtree. A snapshot never carries the attribute:
   * a picture of a board is a fact about the file, and the proposal is not in it.
   */
  const proposed = useRef<Element | null>(null);
  useEffect(() => {
    const el = !snapshot && preview ? document.querySelector(`[data-dag-item="${CSS.escape(preview.id)}"]`) : null;
    if (proposed.current === el) return;
    proposed.current?.removeAttribute("data-dag-proposed");
    proposed.current = el;
    el?.setAttribute("data-dag-proposed", "");
  });
  useEffect(() => {
    /* A preview outlives the board it was asked on: switching boards drops it, the way undo's
       stack does — an answer to a question nobody is asking any more is not worth a card. */
    proposed.current?.removeAttribute("data-dag-proposed");
    proposed.current = null;
    setPreview(null);
    setRefusal(null);
    setPending(false);
  }, [board?.name]);

  /*
   * Where the canvas actually is, painted onto `.dag-body` as `--canvas-x` and `--canvas-w`.
   *
   * The dock, the selection bar, the problems dock, the which-key strip and the zoom cluster are
   * all absolutely positioned inside `.dag-body` — which is right, because it keeps them out of the
   * flex tree and leaves `.dag-viewport`'s `flex: 1; min-width: 0` contract alone. What was wrong
   * is what they were positioned *against*: `.dag-body` spans the board list and the panels too, so
   * `left: 50%` centred them on the window rather than on the drawing, and `right: 12px` put the
   * zoom cluster **on top of** the library whenever it was open. With the list open on a 1600px
   * screen the dock sat 116px left of the board's middle, and the selection bar — which grew a
   * rewrite field and never shrinks — reached 944px, ran off both ends of a narrower
   * window and covered the board list's search box.
   *
   * So the two numbers are published and the five rules read them. Painted rather than rendered,
   * the way `data-zoom` and `data-pan` are: a ResizeObserver touches one element's style, where
   * React state would re-render every child of `App` — and `Item` is memoised precisely so that
   * does not happen. The names carry no `--dag-` prefix on purpose: that prefix is a *theme token*
   * and `check-theme.mjs` reads it literally, so this would demand a key in every theme for
   * something no theme has an opinion about. `--sidepanel-w` is the same argument, already made.
   *
   * **The width is the part in view** (#671): where the side panel is a drawer over the page, it
   * covers the canvas's right edge without narrowing it, so the drawer's overlap is taken off and the
   * five rules stand clear of it. The drawer is watched with the rest: it appearing, going and being
   * dragged are each a resize of its frame. The canvas itself, and the board's layout, keep the whole
   * width — a drawer moves the floating bars, never the drawing.
   */
  useEffect(() => {
    const el = body.current;
    const canvas = el?.querySelector<HTMLElement>(".dag-viewport");
    if (!el || !canvas) return;
    const panel = document.querySelector<HTMLElement>(".dag-sidepanel");
    const paint = () => {
      const drawer = panel?.getAttribute("data-dag-sidepanel-at") === "drawer" && !panel.hidden;
      const over = drawer ? Math.max(0, canvas.getBoundingClientRect().right - panel.getBoundingClientRect().left) : 0;
      el.style.setProperty("--canvas-x", `${canvas.offsetLeft}px`);
      el.style.setProperty("--canvas-w", `${Math.max(0, canvas.offsetWidth - over)}px`);
    };
    paint();
    const ro = new ResizeObserver(paint);
    ro.observe(canvas);
    ro.observe(el);
    if (panel) ro.observe(panel);
    return () => ro.disconnect();
  }, [snapshot]);

  /* The two floating bars at the canvas's foot are positioned from those numbers, and neither rule
     can see the other's box — so at a narrow canvas the zoom cluster was drawn over the dock's last
     controls (#395). `useBottomBars` measures them and lifts the cluster clear; `src/ui/bottomBars.ts`
     says why it is measured rather than asked of a media query. */
  useBottomBars(body);

  /* Toolbar actions hand focus back to the board, so the shortcut typed next reaches it rather
     than the button that was just clicked. */
  const focusBoard = () => viewport.current?.focus();
  const onTool = (t: Tool) => (editor.setTool(t), focusBoard());
  const onUndo = () => (editor.undo(), focusBoard());
  const onRedo = () => (editor.redo(), focusBoard());
  const onTidy = () => (void editor.tidy(), focusBoard());
  const onKeep = () => (void editor.saveAsComponent(), focusBoard());
  /* A prompt card is made from the chrome, so there is no pointer position to honour: `editor.add`
     puts its centre in the middle of the view. Not `focusBoard()` after: a fresh prompt card takes
     the caret, and pulling focus back to the board would take it straight off the thing the press
     just made. */
  const onPrompt = ai.prompts ? () => editor.add("prompt") : undefined;

  /* The panel is an editor, so the lock takes it with everything else that writes. */
  const editingItem = editing && !snapshot && !locked ? (board?.items.find((it) => it.id === editing) ?? null) : null;
  const writingItem =
    editor.writing && !snapshot && !locked ? (board?.items.find((it) => it.id === editor.writing) ?? null) : null;

  const boardDetails = useBoardDetails({ snapshot, board, editingItem, locked, selected, editor });

  /*
   * What is wrong with the board that a person can act on, for the dock at the bottom, the panel
   * beside it and the mark on a diagram's frame — and nothing else (`listProblems`).
   *
   * Not on the canvas as words. The board's own errors used to be a red card hung above the content
   * and a diagram's replaced the diagram, and neither could be put away. Nothing is computed under
   * `?snapshot=1`, where there is no chrome to show it in — an agent reads every diagnostic from
   * `/__board/diagnostics`, which asks `diagnoseBoard` too.
   */
  const problems = useMemo(() => (board && !snapshot ? listProblems(board) : []), [board, snapshot]);
  /* The text the board was read from: a repair for an unknown fence names a word that is in the text
     and in no field of the board. Read with the board, so the two are one version of the file. */
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const repairText = useMemo(() => (board ? (handle.current()?.text ?? null) : null), [board]);
  const {
    problems: { show: problemsShow },
    export: { scale: exportScale },
  } = useSettings();
  const editingProblems = useMemo(
    () => (editingItem ? problems.filter((p) => p.item === editingItem.id) : []),
    [problems, editingItem],
  );

  /*
   * "Show me" on a problem that lives on another page.
   *
   * The page has to change first and the panel open second: selecting an item that is not on the
   * page being shown is undone by the effect that keeps `selected` naming things on the paper. So
   * the request waits here until the page it names is the page drawn, and is then handed over.
   */
  const [showing, setShowing] = useState<Problem | null>(null);
  const showProblem = useCallback(
    (p: Problem) => {
      if (!p.item) return;
      if (p.page && p.page !== page) setQuery("page", p.page);
      setShowing(p);
    },
    [page, setQuery],
  );
  const { openOn } = editor;
  useEffect(() => {
    if (!showing || !board) return;
    if (showing.page && showing.page !== page) return;
    const it = board.items.find((x) => x.id === showing.item);
    setShowing(null);
    if (!it) return;
    /* The thing the problem is about, picked: the panel then shows the control that answers it. */
    openOn(it.id, showing.target);
  }, [showing, page, board, openOn]);

  /*
   * A diagram with a problem a person can act on wears a quiet mark: its frame in the problem colour
   * and a count by its title (#145). The words and the fix are in the panel, not on the canvas.
   *
   * Painted rather than rendered, for the reason `data-dag-proposed` is: `Item` is memoised, and a
   * per-item prop would re-render every diagram whenever any count changed. No dependency list,
   * because the item may reach the DOM only after its layout comes back. Chrome: `problems` is empty
   * under `?snapshot=1`, so a picture of a board never carries it. Styled in chrome.css.
   */
  const problemCounts = useMemo(() => {
    const n = new Map<string, number>();
    for (const p of problems) if (p.item) n.set(p.item, (n.get(p.item) ?? 0) + 1);
    return n;
  }, [problems]);
  useEffect(() => {
    for (const el of document.querySelectorAll("[data-dag-item][data-dag-problem-count]"))
      if (!problemCounts.has(el.getAttribute("data-dag-item") ?? "")) el.removeAttribute("data-dag-problem-count");
    for (const [id, n] of problemCounts) {
      const el = document.querySelector(`[data-dag-item="${CSS.escape(id)}"]`);
      if (el && el.getAttribute("data-dag-problem-count") !== String(n)) el.setAttribute("data-dag-problem-count", String(n));
    }
  });

  const selectedItems = useMemo(() => items.filter((it) => selected.has(it.id)), [items, selected]);

  /*
   * The picked card's box, in board coordinates.
   *
   * `nodeBoxes` is already here — a board link needs it to end on a card rather than on the frame —
   * and it is in the item's own coordinates, so adding the item's placement is the whole
   * conversion. This is what lets the connect and `+` handles be positioned over one card inside a
   * diagram without `Item` (memoised, and deliberately ignorant of layouts) having to know
   * anything: the same argument, and the same place, as the dashed box around a selected group.
   */
  const pickedNode = editor.pickedNode;
  const pickedBox = useMemo(() => {
    if (!pickedNode) return null;
    const place = places.get(pickedNode.item);
    const inner = nodeBoxes.get(pickedNode.item)?.[pickedNode.node];
    if (!place || !inner) return null;
    return { x: place.x + inner.x, y: place.y + inner.y, w: inner.w, h: inner.h };
  }, [pickedNode, places, nodeBoxes]);

  /* Whether the pick *takes over* the item's own handles, which is `growable()`: a picked card
     wears four dots and four plusses in exactly the dialects that have an edge to write, and a
     picked series has none — so a chart keeps the item's, or a picked series would leave the chart
     with no way to be resized or linked without letting go of the pick first. */
  /* The items that are one node and nothing else, so a link naming one lands on the node. */
  const solo = useSolo(items, nodeBoxes);

  const pickedType = pickedNode ? (items.find((it) => it.id === pickedNode.item)?.type ?? "") : "";
  /* A topic's two `+`: which side each is on depends on where the layout put the topic relative to
     the root, which only the boxes know. */
  const pickedTopic = useMemo(() => {
    if (!pickedNode || pickedType !== "mindmap") return undefined;
    const it = items.find((x) => x.id === pickedNode.item);
    const boxes = nodeBoxes.get(pickedNode.item);
    return it && boxes ? topicHandles(it.body, pickedNode.node, boxes) : undefined;
  }, [pickedNode, pickedType, items, nodeBoxes]);
  const handedOver = pickedNode !== null && growable(pickedType);

  /* Every group on the page and the items in it — what a link may name. */
  const groups = useGroups(items);

  /* One dashed box per group in the selection, around every member. Derived from the selection,
     which is state, so this is a render rather than a paint — and it is one div per group. */
  const groupBoxes = useMemo(() => {
    const out: { id: string; x: number; y: number; w: number; h: number }[] = [];
    const seen = new Set<string>();
    for (const it of selectedItems) {
      if (!it.group || seen.has(it.group)) continue;
      seen.add(it.group);
      let x0 = Infinity;
      let y0 = Infinity;
      let x1 = -Infinity;
      let y1 = -Infinity;
      for (const m of items) {
        if (m.group !== it.group) continue;
        const p = places.get(m.id);
        if (!p) continue;
        x0 = Math.min(x0, p.x);
        y0 = Math.min(y0, p.y);
        x1 = Math.max(x1, p.x + p.w);
        y1 = Math.max(y1, p.y + p.h);
      }
      if (x0 < Infinity) out.push({ id: it.group, x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    }
    return out;
  }, [selectedItems, items, places]);

  /*
   * The one group whose handles are up: exactly one group in the selection, and nothing selected
   * that is not in it.
   *
   * `solo` for an item is `selected.size === 1`; the same idea has to be spelled differently here
   * because a group is never one item. A mixed selection gets no handles rather than the group's,
   * since a link drawn from it would silently leave the loose items out — the same refusal
   * `Item` makes by showing nothing while several things are selected.
   */
  const soloGroup = useMemo(() => {
    if (groupBoxes.length !== 1 || pickedNode) return null;
    const only = groupBoxes[0]!.id;
    return selectedItems.every((it) => it.group === only) ? only : null;
  }, [groupBoxes, selectedItems, pickedNode]);

  /*
   * And the group whose box can be pulled to resize it: that same one group, with **every
   * member of it selected** and more than one of them. The connect handles are up for a member picked
   * out of its group too — a link from there still names the group — but a resize there would be
   * two sets of eight squares, the member's and the group's, with nothing to say which is which.
   */
  const resizableGroup = useMemo(() => {
    if (!soloGroup) return null;
    const members = groups.get(soloGroup) ?? [];
    return members.length > 1 && members.every((id) => selected.has(id)) ? soloGroup : null;
  }, [soloGroup, groups, selected]);

  return (
    <main className="dag-app" data-snapshot={snapshot ? "1" : undefined}>
      {!snapshot && (
        <Toolbar
          boardName={problem ? null : boardName}
          title={board?.title}
          kind={!problem && boardName ? "board" : undefined}
          onBoards={openBrowser}
          more={
            !problem && boardName && board
              ? [
                  /* A one-page board draws no tab strip, so a second page is made from here; once
                     there are two, the strip's own `+` does it. */
                  ...(board.pages.length === 1 && editor.enabled && !locked
                    ? [
                        {
                          key: "add-page",
                          label: "Add a page",
                          icon: FilePlus2,
                          hook: "data-dag-page-add",
                          onSelect: () => editor.pages.add(),
                        },
                      ]
                    : []),
                  /* The board's layout, which left Settings for the board's Details (#670): this row
                     opens Details on the board, where it is with the board's other properties. */
                  {
                    key: "board-layout",
                    label: "Layout",
                    icon: SlidersHorizontal,
                    hook: "data-dag-board-layout-open",
                    onSelect: boardDetails.openFile,
                  },
                  ...exportRows(boardExports(exportScale), async (kind) => {
                    await editor.exportAs(kind);
                    focusBoard();
                  }),
                ]
              : []
          }
        >
          <Backlinks id={handle.docId} />
          {boardName && board ? (
            <ExportButton
              what="board"
              options={boardExports(exportScale)}
              onExport={async (kind) => {
                await editor.exportAs(kind);
                focusBoard();
              }}
            />
          ) : null}
        </Toolbar>
      )}
      <div className="dag-body" ref={body}>
        {/* The board's frame is the top bar; its body is blank for the beat, then one quiet line
            says what is being read (#665, decision 5.4). A fast local read never shows it. */}
        <BoardLoading name={boardName} board={board} problem={problem} />
        <Viewport
          content={bounds}
          handleRef={viewport}
          keep={viewKeep}
          /* The zoom figure goes out as an event rather than into state here: as `App` state it
             would re-render every child on every wheel step, which is the cost `data-zoom` was
             painted rather than rendered to avoid. Only `ZoomBar` listens. */
          onZoom={(z) => document.dispatchEvent(new CustomEvent("dag:zoom", { detail: z }))}
          tool={snapshot ? "hand" : locked && editor.tool === "pen" ? "select" : editor.tool}
          onMarquee={snapshot ? undefined : editor.onMarquee}
          onInk={snapshot || locked ? undefined : editor.onInk}
          onPaperClick={snapshot ? undefined : editor.onPaperClick}
          /* A double-click on the paper is how a note begins, so a locked one says why it did not. */
          onPaperDoubleClick={snapshot ? undefined : locked ? () => refuseLocked() : editor.onPaperDoubleClick}
        >
          {groupBoxes.map((g) => (
            <div
              key={g.id}
              className="dag-groupbox"
              data-dag-groupbox={g.id}
              style={{ transform: `translate(${g.x - 8}px, ${g.y - 8}px)`, width: g.w + 16, height: g.h + 16 }}
            >
              {/* Handles on the group, the half a person actually presses.
                  An item's own are gated on `solo` — `selected.size === 1` — and `withGroups`
                  guarantees a grouped item is never the sole selection, so before this no member
                  of a group could ever show one: there was no way to start a link from a drawing
                  somebody had just grouped, at all.

                  The box handed to `connect` is the bare union rather than this padded box, so
                  the line starts where the routed link will end up. An item's handles sit 30px
                  outside their box in the same way and for the same reason. */}
              {ctl && !locked && resizableGroup === g.id
                ? GROUP_HANDLES.map((dir) => (
                    <div
                      key={dir}
                      className="dag-handle"
                      data-dag-group-handle={dir}
                      title="Drag to resize everything in the group together"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        ctl.resizeGroup(g.id, e, e.currentTarget.parentElement as HTMLElement, dir);
                      }}
                    />
                  ))
                : null}
              {ctl && !locked && soloGroup === g.id
                ? CONNECT_SIDES.map((side) => (
                    <div
                      key={side}
                      className="dag-connect-handle"
                      data-dag-connect={side}
                      data-dag-group-connect={g.id}
                      title="Drag to link this group to something"
                      onPointerDown={(e) => {
                        const el = e.currentTarget as HTMLElement;
                        ctl.connect(g.id, e, el, side, { group: true, box: { x: g.x, y: g.y, w: g.w, h: g.h } });
                      }}
                    />
                  ))
                : null}
            </div>
          ))}

          {items.map((it) => {
            const place = places.get(it.id);
            if (!place) return null;
            return (
              <Item
                key={it.id}
                item={it}
                place={place}
                boardName={board!.name}
                theme={theme}
                onMeasure={onMeasure}
                ctl={snapshot ? undefined : ctl}
                locked={locked}
                selected={selected.has(it.id)}
                solo={selected.size === 1 && selected.has(it.id)}
                picked={handedOver && pickedNode?.item === it.id}
              />
            );
          })}

          {/* The standing rewrite proposal is marked on the item it would replace. Painted after
              the render, like the pick ring: `Item` is memoised and renders `data-dag-item` alone,
              and a per-item prop would re-render every diagram on the board when an answer lands.
              The effect has no dependency list, for the same reason the pick ring's does not — the
              item carrying the attribute may itself only reach the DOM several renders later, once
              the draft's layout has come back. Styled in chrome.css off `data-dag-proposed`. */}

          {/* The handles on a picked card, and the box you type a new name into. Both live here
              rather than inside `Item` because both need a *layout's* answer — where one card sits
              inside its diagram — and `Item` is memoised and knows nothing about layouts. In the
              layer, so they pan and zoom with the board without arithmetic of their own. */}
          {!snapshot && !locked && pickedNode && pickedBox ? (
            <NodeHandles
              ctl={ctl}
              item={pickedNode.item}
              type={pickedType}
              node={pickedNode.node}
              box={pickedBox}
              topic={pickedTopic}
            />
          ) : null}
          {/* A selected git graph's lanes as controls — a chip on each name, a `+` past each tip,
              + New branch under the last. Before the rename box, which opens over a chip. */}
          {!snapshot && !locked && selectedItems.length === 1 && selectedItems[0]!.type === "gitgraph" ? (
            <GitLanes
              editor={editor}
              item={selectedItems[0]!.id}
              body={selectedItems[0]!.body}
              picked={pickedNode?.item === selectedItems[0]!.id ? pickedNode.node : null}
            />
          ) : null}
          {!snapshot && editor.renaming ? (
            <Rename
              key={`${editor.renaming.item}:${editor.renaming.id}`}
              renaming={editor.renaming}
              shown={board?.items.find((it) => it.id === editor.renaming?.item)?.body}
              toBoard={editor.toBoard}
              onCommit={editor.commitRename}
              onCancel={editor.cancelRename}
            />
          ) : null}
          {writingItem && board ? (
            <CardText
              key={writingItem.id}
              item={writingItem}
              boardName={board.name}
              scheme={theme.color.scheme === "dark" ? "dark" : "light"}
              toBoard={editor.toBoard}
              onChange={editor.setBody}
              onDone={editor.stopWriting}
            />
          ) : null}

          {/*
           * Above the items, not under them, which is the opposite of how a diagram stacks its own
           * edges. A frame paints an opaque `paper` background, so a link that ends on a card
           * *inside* one was drawn and then covered — it appeared to stop dead at an edge nobody
           * can see. Over the top is safe here in a way it would not be inside a diagram: the board
           * router already has every item as an obstacle, so a link never crosses a card it has no
           * business with, and the only thing it draws over is the empty padding of the frame it
           * was asked to enter.
           */}
          {board && board.links.length > 0 ? (
            <BoardEdges
              links={board.links}
              boxes={places}
              nodeBoxes={nodeBoxes}
              solo={solo}
              groups={groups}
              theme={theme}
              onPick={snapshot ? undefined : editor.pickLink}
              picked={editor.pickedLink}
              onBend={snapshot || locked || !ctl ? undefined : ctl.bendLink}
              onStraighten={snapshot || locked || !ctl ? undefined : ctl.straightenLink}
              onLoose={snapshot || locked || !ctl ? undefined : ctl.looseLink}
            />
          ) : null}
        </Viewport>

        {/* The board's own failure, over a canvas with nothing on it. The same card a note, quiz or
            table draws, so a file that cannot be opened reads the same wherever it is opened. */}
        {problem ? (
          <div className="dag-file-problem__layer" data-dag-file-problem-layer="">
            <FileProblem
              kind="board"
              name={boardName ?? "board"}
              problem={problem}
              onSearch={snapshot ? undefined : openBrowser}
              onTrash={snapshot ? undefined : openTrash}
              onHome={snapshot ? undefined : goHome}
              onRetry={snapshot || problem.reason !== "unreachable" ? undefined : handle.reload}
            />
          </div>
        ) : null}

        {/* Locked, the bar is one item's Export: a count over several things it can do nothing to is noise. */}
        {!snapshot && ((locked ? selectedItems.length === 1 : selectedItems.length >= 1) || barRun.phase !== "idle") ? (
          <SelectionBar
            editor={editor}
            items={selectedItems}
            boardName={board?.name ?? ""}
            run={barRun}
            locked={locked}
            onAsk={ai.rewrite ? onAsk : undefined}
            onRetry={onRetry}
            onAccept={onAccept}
            onDiscard={onDiscard}
          />
        ) : null}
        {asking && askFor && ai.rewrite && !snapshot && !locked ? (
          <RewriteDialog
            subject={board?.items.find((it) => it.id === askFor)?.title}
            text={askText}
            onText={setAskText}
            onSend={onSendAsk}
            onClose={() => setAsking(false)}
          />
        ) : null}
        {/* The library is a tray of the dock: over the canvas, above the bars, and no sibling the
            drawing has to give width to. Just before the dock, so Tab runs from one to the other. */}
        {library && board && !snapshot && !locked ? (
          <Library
            editor={editor}
            saved={savedComponents}
            focusSearch={libraryAsked}
            escapeRef={trayEscape}
            onClose={closeLibrary}
            onPlaced={() => (focusBoard(), closeLibrary())}
          />
        ) : null}
        {/* The chrome that used to be the toolbar. Siblings of the viewport rather than anything
            wrapping it, which is what keeps `.dag-viewport`'s `flex: 1; min-width: 0` contract —
            and what `SelectionBar` above does too. Both are inside `.dag-body`, so the
            foot underneath it is cleared without either of them knowing PageFoot exists. */}
        {!snapshot && (
          <Dock
            locked={locked}
            edit={
              /* Locked, the dock stays and its writing controls are greyed; the select and hand
                 tools still read, and its Locked chip unlocks in place. */
              board
                ? {
                    tool: editor.tool,
                    onTool,
                    canUndo: editor.canUndo,
                    canRedo: editor.canRedo,
                    onUndo,
                    onRedo,
                    library,
                    onLibrary: askLibrary,
                    onPrompt,
                    onLinks: () => {
                      focusBoard();
                      editor.links();
                    },
                    onTidy,
                    onKeep,
                    onHelp: showShortcuts,
                    onImport: (files) => {
                      focusBoard();
                      void editor.importFiles(files);
                    },
                  }
                : undefined
            }
          />
        )}
        {!snapshot && boardName && !problem && (
          <ZoomBar
            onZoom={(d) => viewport.current?.zoomBy(d)}
            onFit={() => viewport.current?.fit()}
            onActual={() => viewport.current?.actual()}
          />
        )}
        {!snapshot ? <UploadNotice /> : null}
        {/* Keyed on the board, so what it has already shown somebody starts over with the file. */}
        {!snapshot && board ? (
          <Problems
            key={board.name}
            problems={problems}
            show={problemsShow}
            editing={editing}
            pageName={(id) => (board.pages.length > 1 ? board.pages.find((p) => p.id === id)?.name : undefined)}
            /* "Show" opens the item's source in the panel, which is an editor. */
            onShow={locked ? () => refuseLocked() : showProblem}
            repairOf={(p) => (repairText === null ? null : planRepair(repairText, board, p))}
            onRepair={locked || !editor.enabled ? undefined : editor.repair}
          />
        ) : null}
        {editor.chord && !snapshot ? <WhichKey /> : null}
        {field && !snapshot ? (
          <FindRun
            boards={boards}
            notes={notes}
            titles={list.titles}
            tasks={list.tasks}
            events={list.events}
            board={boardName}
            quizzes={list.quizzes}
            files={list.files}
            onOpen={open}
            onOpenAt={(kind, target, part) => {
              /* The part goes into the hash first, so the page that opens finds it there — and the
                 board already open, which does not reopen, hears it through `dag:target`. */
              aimAt(part);
              if (kind !== "board" || target !== boardName) open(kind, target);
            }}
            onSearch={openSearch}
            onClose={closeField}
          />
        ) : null}
        {/* A page with nothing on it yet — a new board, or a page just added — and the three
            ways one begins, where the board is. Gone the moment anything lands. Locked, it stays
            and says read only, with Unlock in place: hiding it explained the empty page with
            nothing at all. */}
        {!snapshot && boardName && board && items.length === 0 && !library ? (
          <EmptyBoard
            locked={locked}
            onNote={() => editor.add("md", viewport.current?.center())}
            onLibrary={() => askLibrary(true)}
            onPrompt={onPrompt}
          />
        ) : null}
        {/* Never under `?snapshot=1`: a picture of a board is a fact about the board, and this is
            a dialog that would be in it. The same rule the settings card and the dock follow. */}
        {settings.open && !snapshot ? (
          <Settings
            themes={THEME_NAMES}
            themeName={themeName}
            onTheme={chooseTheme}
            boardName={board?.name ?? null}
            list={list}
            tab={settings.open.tab}
            onClose={settings.close}
          />
        ) : null}
        {feedback.open && !snapshot ? (
          <FeedbackCard document={board ? { kind: "board", name: board.name } : null} onClose={feedback.close} />
        ) : null}

        {/* The board's Details (#670): the panel on the item being edited, then the board's own
            properties, in the side panel, the window's one column at the right (#669), which it
            shares with the Assistant. */}
        {board ? (
          <BoardDetailsPanel
            item={editingItem}
            fileOpen={boardDetails.fileOpen}
            onShut={boardDetails.shut}
            board={board}
            editor={editor}
            problems={editingProblems}
            repairOf={(p) => (repairText === null ? null : planRepair(repairText, board, p))}
            onRepair={locked || !editor.enabled ? undefined : editor.repair}
            editable={editor.enabled && !locked}
            docId={handle.docId}
          />
        ) : null}
      </div>

      {/* Under the whole body — beside the side panel (#669), not under it — the way a spreadsheet
          puts its sheets. Only once there are two: a foot of one word says nothing, and a one-page
          board makes its second page from the page header's `⋯`. */}
      {!snapshot && board && board.pages.length > 1 ? (
        <PageFoot
          pages={board.pages}
          page={page}
          onPage={(p) => setQuery("page", p)}
          edit={editor.enabled && !locked ? editor.pages : undefined}
        />
      ) : null}
    </main>
  );
}
