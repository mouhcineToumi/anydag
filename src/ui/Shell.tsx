import { PanelLeft } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from "react";

import {
  FILE_KINDS,
  assertNever,
  blankBoardText,
  blankEventText,
  blankNoteText,
  blankQuizText,
  blankTableText,
  blankTaskText,
  createFile,
  createFolder,
  createNote,
  deleteBoard,
  deleteFolder,
  duplicateBoard,
  everyFile,
  moveBoard,
  moveFolder,
  retitleFile,
  setEvent,
  projectCall,
  setTask,
  type FileKind,
  type TextKind,
  type TrashEntry,
  UNTITLED,
} from "@/board/useBoard";
import { filedIn, guess } from "@/board/guess";
import { uploadFiles } from "@/files/upload";
import { nextHourEvent, type NoteEvent } from "@/note/event";
import type { Project } from "@/note/project";
import { TASKS_FOLDER_DEFAULT, type Task } from "@/note/task";
import {
  FAVOURITES,
  SIDEBAR,
  SIDEBAR_FOLDERS,
  SIDEBAR_WIDTH,
  readFlag,
  readPref,
  writeFlag,
  writeLocal,
  writePref,
} from "@/settings/prefs";
import type { QuizzesRun } from "@/ui/quiz/Gallery";
import { usePractice } from "@/ui/quiz/practice";
import { openVault, transferFile, transferFolder, vaultsNow } from "@/vault/api";
import { GONE } from "@/vault/current";

import { isLocked, refuseLocked } from "@/settings/lock";
import { useAi } from "@/settings/useAi";
import { KeptViewLayers } from "./KeptViews";
import { useLockKey, useLockedRoot } from "./Lock";
import { nameWhenOpened } from "./NoteTitle";
import { nameInBar } from "./Toolbar";
import { TemplatePicker } from "./TemplatePicker";
import { closeTemplates, createFromTemplate, useTemplatePicker } from "./templates";
import { IconButton } from "@/ui/controls";
import { closeAssistant, setPanelDocument, usePanel } from "@/assistant/panelState";
import { AssistantPanel } from "./chunks";
import { chordName } from "./appKeys";
import { detailsOwner, useDetails, type DetailsPanel } from "./details";
import { giveWay, type Asked, type Room } from "./giveWay";
import { SidePanel } from "./SidePanel";
import { isArrival, tenantOf, yieldOf, type Tenant, type Wants } from "./sidePanelRule";
import { storedWidth } from "./sidePanelWidth";
import { useAppKeys } from "./useAppKeys";
import { useFeatures } from "@/features";
import { SIDEBAR_MAX, SIDEBAR_MIN, SIDEBAR_W, Sidebar, folderKey, type SidebarFiles, type Thing } from "./Sidebar";
import type { PlaceId } from "./places";
import { useCapture } from "./capture";
import { keptPlace, type KeptPlace, type TaskPlaceId, type TasksPlace } from "./taskPlaces";
import { TrashNotice, type Gone } from "./TrashNotice";
import { TurnNotice } from "./turn";
import { useShellCommands } from "./shellCommands";
import { TagPopover, type Tagging } from "./tags/TagPopover";
import { ToastHost } from "./Toast";
import { TelemetryPrompt } from "@/telemetry/Prompt";
import { leaveGoneVault } from "@/sync/work";
import { SyncWorkNotice } from "@/sync/WorkNotice";
import { SettingsUnread } from "./SettingsUnread";
import type { NewTab } from "./tabs/intent";
import { ancestors, follow, freeName, keyOf, leaf, parentOf, rebase, type Change } from "./tree";

/**
 * What the sidebar is doing, for the one other place that has to know: the toolbar, which keeps
 * the toggle's place and carries the lockup while the sidebar is not there to carry them.
 */
export interface SidebarControl {
  /** Docked beside the page, taking its width. False while it is put away, peeking, stepped aside or narrow. */
  docked: boolean;
  /** Show this folder: open it and everything above it, and bring the column up if it is away. */
  reveal(folder: string): void;
  /**
   * Make a board, a note, a task or a quiz, open it, and name it where it is drawn — what New board
   * does, and what the welcome card's two buttons do, so there is one way a file begins.
   * A task is a note that starts with a status, an event one that starts with a start
   *; a quiz is a kind of its own.
   *
   * **A `title` makes it under those words instead**: what the search does from a miss, so the file
   * opens already called what somebody typed and no second question is asked.
   */
  create(kind: TextKind | "task" | "event", folder?: string, title?: string): void;
  /**
   * A task made in Inbox out of `title`, **opening nothing** (#730, T6.1): find and run's *New task*
   * and `Ctrl/⌘+Enter`. A notice says its number, with *Open* (`capture.tsx`).
   */
  capture(title: string): void;
  /**
   * An event made out of words, **opening nothing** (#746): find and run's *New event*. A time typed
   * first is its time, and it lands on the day in hand on the Calendar, or today.
   */
  captureEvent(words: string): void;
  /**
   * A page renamed the file it has open — a note's own title, written where it is drawn.
   * What the sidebar remembers by name follows it, as it follows a rename made in a row.
   */
  renamed(kind: FileKind, from: string, to: string): void;
  /**
   * Call the open file something, from the top bar: the sidebar's own rename, so what is
   * open, the favourites and the folders all follow it the way they follow a row's.
   */
  retitle(kind: FileKind, name: string, title: string): void;
  /** A listed file's permanent id, which a link to it carries. */
  idOf(name: string): string | undefined;
  /**
   * A copy of a file beside it, opening nothing — a page's menu (the calendar's) asking for the
   * copy the sidebar makes, without the sidebar's follow-up: there, the next thing anybody does to
   * a copy is name it, and it opens; here the person asked for a copy, not to go there.
   */
  duplicate(kind: FileKind, name: string): void;
  /**
   * A file into the trash, with the notice whose Undo puts it back — the sidebar's Delete, asked
   * for from a page that has a file but no row: the calendar's menu.
   */
  trash(kind: FileKind, name: string): void;
  /**
   * Home: nothing open, the welcome card, as a new history entry so Back comes back here. What
   * the AnyDag logo does — the column's own while it is docked, the toolbar's while it is away.
   */
  home(): void;
  /**
   * Open one of the five places by id — what find and run does when a place is picked, the same
   * page its sidebar row opens. A place put away has no row, and this is still the way to it.
   */
  openPlace(id: PlaceId): void;
  /** Open a kept view of the tasks by its id (#731): find and run's row, pinned under Tasks or not. */
  openView(id: string): void;
  /**
   * *Tags…*: a document's tags in a card under `anchor` — the top bar's `⋯` on a board, a quiz or a
   * table, and a sidebar row's menu on any text (#327). One card for the window, drawn here.
   */
  editTags(kind: TextKind, name: string, anchor: HTMLElement | null): void;
}

export const SidebarContext = createContext<SidebarControl | null>(null);

const NO_TAGS: readonly string[] = [];

/** The sidebar's control, or `null` where there is none — a snapshot draws no sidebar. */
export function useSidebar(): SidebarControl | null {
  return useContext(SidebarContext);
}

/** How long the pointer may be off the peeking column before it goes, so a diagonal exit does not flicker. */
const PEEK_GRACE = 300;

const onResize = (cb: () => void) => {
  addEventListener("resize", cb);
  return () => removeEventListener("resize", cb);
};

/**
 * What gives way on this window (#671, `ui/giveWay.ts`): the rule's answer for the window's width now,
 * with everything else the shell knows.
 *
 * The store's value is the answer's *steps* — what docks, what is aside, what is a drawer — and not
 * the page's width, so a window being dragged wider re-renders the shell once per step rather than on
 * every frame: the page itself follows the window through the flex row, as it always did, and a
 * board's canvas box moves once when a region steps aside or comes back.
 *
 * Under 720px is a phone, whatever is open: the stylesheet's `(max-width: 719px)` and `innerWidth`
 * agree, as both are the viewport's width.
 */
function useRoom(asked: Omit<Asked, "windowW">): Room {
  const answer = () => giveWay({ ...asked, windowW: innerWidth });
  /* Subscribed for the steps alone; the widths in the answer are read with them, at this render. */
  useSyncExternalStore(onResize, () => {
    const r = answer();
    return `${r.phone ? "phone" : "wide"} ${r.sidebar} ${r.panel}`;
  });
  return answer();
}

/** How wide each region is docked, 0 when it is not: what the other's grip leaves the page's floor beside. */
const dockedWidths = (room: Room) => ({
  sidebar: room.sidebar === "docked" ? room.sidebarW : 0,
  panel: room.panel === "docked" ? room.panelW : 0,
});

/**
 * Give the side panel up, as its tenant's own button would: what a drawer's Escape and a press on the
 * page do (#671). A task's properties have no `close`, and their button's toggle shuts them.
 */
function useClosePanel(tenant: Tenant | null, details: DetailsPanel | null): () => void {
  const closeDetails = details?.close ?? details?.toggle;
  return useCallback(() => {
    if (tenant === "assistant") closeAssistant();
    else if (tenant === "details") closeDetails?.();
  }, [tenant, closeDetails]);
}

const clampWidth = (w: number) => Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, Math.round(w)));

/* `kind:name`, for a kind there is. Read off `FILE_KINDS` rather than spelled out: spelled
   `(board|note)`, a favourite quiz was dropped the next time the page loaded. */
const FAVOURITE_KEY = new RegExp(`^(${FILE_KINDS.join("|")}):.`);

/** What a new file of each kind starts as, under the title it is given. Keyed on the kind, so a
    sixth kind is a type error here. An attachment is uploaded rather than made, so it has no blank. */
const BLANK: Readonly<Record<TextKind, (title: string) => string>> = {
  board: blankBoardText,
  note: blankNoteText,
  quiz: blankQuizText,
  table: blankTableText,
};

/* The pages the logs toast waits for — a file somebody is working on. Home, the listing pages, an
   attachment and an empty vault are not one. */
const LOGS_PAGES = ["board", "note", "quiz", "table"] as const satisfies readonly FileKind[];

function readFavourites(): string[] {
  try {
    const raw = JSON.parse(readPref(FAVOURITES) ?? "[]") as unknown;
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string" && FAVOURITE_KEY.test(x)) : [];
  } catch {
    return [];
  }
}

function readFolders(): Set<string> {
  try {
    const raw = JSON.parse(readPref(SIDEBAR_FOLDERS) ?? "[]") as unknown;
    return new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

/**
 * **A preference is written after the commit, never from a state updater.**
 *
 * React runs an updater again while it renders, as soon as a second update is waiting on the
 * component — so a `writePref` inside one fires during `Shell`'s render. That wakes every listener
 * of `dag:prefs`, and the sidebar's `useAttachmentsFolder` answers by setting its own state, which
 * React reports as *Cannot update a component (`Sidebar`) while rendering a different component
 * (`Shell`)* (#352). The value is remembered, so a render that changed nothing writes nothing —
 * including the first one, which read what is already stored.
 */
function usePersisted<T>(value: T, write: (value: T) => void): void {
  const written = useRef(value);
  useEffect(() => {
    if (Object.is(written.current, value)) return;
    written.current = value;
    write(value);
  }, [value, write]);
}

/**
 * The window: the sidebar down the left, and the page — a board or a note — beside it.
 *
 * **Above both pages, which is the whole reason it exists.** `App` renders a `NoteApp` or a
 * `BoardApp` and never both, so a sidebar inside either would be unmounted and rebuilt every time
 * somebody went from a board to a note: the scroll gone, the list fetched again, a flash of nothing
 * where the files were. Here it stays exactly where it was, and so does the one subscription to the
 * list — `useBoardList` used to be called once per page.
 *
 * **It never renders under `?snapshot=1`.** `App` does not wrap a snapshot at all, so the 45 visual
 * baselines see the same `.dag-app` at the same place they always have.
 *
 * Three states, and only one of them costs canvas. *Docked* is a flex child beside the page, and
 * is what the preference remembers. *Peeking* is the same column slid in over the page while the
 * pointer is on the toggle, and costs nothing. *Narrow* is a window too small to spare the width,
 * where a click on the toggle brings it over the page until something is opened, the pointer
 * presses elsewhere, or Escape.
 *
 * **One toggle, in one place, whatever the column is doing.** It used to be two buttons
 * that took turns: the header's, at the column's top *right* while it was docked, and the
 * toolbar's, at the window's top *left* while it was away — so the control jumped the width of the
 * sidebar every time it was pressed, and the next press had to go and find it. A peek drew both at
 * once, the toolbar's and a third, "keep it open", in the floating column's header. Claude.ai's is
 * the model: one button at the top left that never moves. So it is drawn
 * here, once, above both the column and the page, and each of those keeps an empty slot where it
 * sits (`.dag-sidebar-toggle-slot`) — the sidebar's header while it is docked, the toolbar while it
 * is not. Being one element is also what keeps the keyboard's place: a button that unmounted under
 * the Enter that pressed it dropped the focus on `<body>`.
 */
/**
 * The folder a new file asked for in `folder` is made in: there, except a task asked for at the top,
 * which goes in the vault's tasks folder (#716) — one asked for in a folder, a project's, stays in it.
 */
const homeOf = (kind: string, folder: string | null | undefined, taskFolder: string): string | null | undefined =>
  kind === "task" && !folder ? taskFolder : folder;

/** Which document or page is up, as the Assistant's panel keys a chat: the file, else the first page open, else Home. */
function placeKey(
  opened: Readonly<Record<(typeof FILE_KINDS)[number], string | null>>,
  pages: readonly (readonly [string, boolean])[],
): string {
  const file = FILE_KINDS.find((kind) => opened[kind]);
  return file ? `${file}:${opened[file]}` : (pages.find(([, open]) => open)?.[0] ?? "home");
}

export function Shell({
  boards,
  notes,
  folders,
  titles,
  ids,
  tasks,
  taskFolder = TASKS_FOLDER_DEFAULT,
  projects,
  events,
  tags,
  quizzes,
  questions,
  tables,
  attachments,
  sizes,
  loading = false,
  listFailed = false,
  onRetryList,
  board,
  note,
  quiz,
  table,
  file,
  tasksOpen,
  taskPlace,
  openTasks,
  calendarOpen,
  openCalendar,
  graphOpen,
  openGraph,
  quizzesOpen,
  openQuizzes,
  trashOpen,
  openTrash,
  assistantOpen,
  searchOpen,
  openAssistant,
  openHome,
  open,
  row,
  children,
}: {
  boards: string[];
  notes: string[];
  folders: string[];
  /** What anyone with a link can view, by name, which the sidebar marks and lists. */
  /** What each file is called, by name — what every row draws. */
  titles: Readonly<Record<string, string>>;
  /** Every listed file's permanent id, by name — what *Copy link* puts on the clipboard. */
  ids: Readonly<Record<string, string>>;
  /** Which notes are tasks, and their status — what a row's glyph and the Tasks count draw. */
  tasks: Readonly<Record<string, Task>>;
  /** The folder a new task is made in, when it is made in no folder of its own (#716). */
  taskFolder?: string;
  /** Which notes are projects, and their state — what marks a folder as one. */
  projects: Readonly<Record<string, Project>>;
  /** Which notes are events, and when — what a row's glyph and its menu say. */
  events: Readonly<Record<string, NoteEvent>>;
  /** Each text's tags, by name — what *Tags…* draws. */
  tags: Readonly<Record<string, readonly string[]>>;
  /** Every quiz, the third kind of file, and how many questions each asks. */
  quizzes: string[];
  questions: Readonly<Record<string, number>>;
  /** Every table, a fourth kind with a text. */
  tables: string[];
  /** Every attachment, and how big each is. */
  attachments: string[];
  sizes: Readonly<Record<string, number>>;
  /** The list has not answered and this browser kept none: the sidebar says it is loading. */
  loading?: boolean;
  /** The last ask for the list failed: the sidebar says so, over the rows it already has. */
  listFailed?: boolean;
  /** Ask for the list again now, from the failed state's Try again. */
  onRetryList?(): void;
  /** What is open, which the sidebar marks and reveals. At most one of the four is set. */
  board: string | null;
  note: string | null;
  quiz: string | null;
  table: string | null;
  file: string | null;
  /** Whether the Tasks page is open, and the way to it — a page, not a file, so not `open`. */
  tasksOpen: boolean;
  /** The place inside Tasks that is open, when the page is one; `null` on every other page. */
  taskPlace: TasksPlace | null;
  openTasks(place?: TaskPlaceId | KeptPlace): void;
  /** The same for the Calendar page. */
  calendarOpen: boolean;
  openCalendar(): void;
  /** The same for the Graph page. */
  graphOpen: boolean;
  openGraph(): void;
  /** The same for the Quizzes page; with `"mistakes"`, the Mistakes run it starts, and with
      `folder:<path>` every quiz in a folder as one run. */
  quizzesOpen: boolean;
  openQuizzes(run?: QuizzesRun): void;
  /** The same for the Trash page. */
  trashOpen: boolean;
  openTrash(): void;
  /** The Assistant page (`?chat=`), and the way to it — on a chat, or `1` for the newest. */
  assistantOpen: boolean;
  /** The Search page (`?search=`) is open: a page and not a place, so no place row is current. */
  searchOpen: boolean;
  openAssistant(chat?: string | null): void;
  /** Home: nothing open, the welcome card, as a new history entry — what the AnyDag logo does. */
  openHome(): void;
  /** A document from a row or the search: a new history entry. `replace` is what a rename, a move
      or a delete of the file already open does — the same place under another name, or none. */
  open(kind: FileKind, name: string | null, options?: { replace?: boolean; tab?: NewTab }): void;
  /** The window row (`ui/tabs/WindowRow.tsx`): over the page and the side panel both. */
  row: ReactNode;
  /** The pages, one per tab kept, and what floats over them. */
  children: ReactNode;
}) {
  /* The Assistant's panel, down the right of whatever page is open (`space A`). Turning the
     Assistant off (#296) shuts it as well as hiding it, so turning it back on does not bring back
     a panel nobody asked for. */
  const panel = usePanel();
  const assistantOn = useAi().assistant;
  useEffect(() => {
    if (!assistantOn) closeAssistant();
  }, [assistantOn]);
  /* The side panel's one tenant (#669, `ui/sidePanelRule.ts`): the Assistant here — never on its own page,
     which is the same chat full width — or the page in front's Details. When a change has put both
     in, the one that did not just ask gives the column up, before the frame is painted, so two
     panels are never drawn side by side even for a frame. */
  const details = useDetails();
  const wants: Wants = {
    details: details?.open ?? false,
    assistant: panel.open && assistantOn && !assistantOpen,
    assistantPage: assistantOpen,
    page: detailsOwner(),
  };
  const seen = useRef<Wants>(wants);
  const tenant = tenantOf(wants);
  /* Only a press on the page already in front is an arrival; a tab brought forward is not (#682). */
  const arriving = isArrival(seen.current, wants);
  useLayoutEffect(() => {
    const was = seen.current;
    seen.current = wants;
    switch (yieldOf(was, wants)) {
      case "details":
        return details?.close?.();
      case "assistant":
        return closeAssistant();
      case null:
        return;
    }
  });
  const [docked, setDocked] = useState(() => readFlag(SIDEBAR, true));
  /* Over the page, for a hover or for a narrow window's click. Two flags rather than one, because
     they end differently: a peek goes when the pointer leaves, a click stays until it is answered. */
  const [peeking, setPeeking] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [width, setWidth] = useState(() => {
    const n = Number(readPref(SIDEBAR_WIDTH));
    return Number.isFinite(n) && n > 0 ? clampWidth(n) : SIDEBAR_W;
  });
  /* The side panel's one width (`ui/sidePanelWidth.ts`), kept here rather than in the frame because
     what gives way is measured with it. */
  const [panelW, setPanelW] = useState(() => storedWidth(innerWidth));
  /* What gives way on this window (#671, decision 3.4): the page keeps 560px, the sidebar steps aside
     first, then the panel becomes a drawer, and under 720px both are sheets. The person's own choices
     — `docked`, the panel's tenant — are read, never written: whatever steps aside for the page comes
     back by itself when the window has room for it again. */
  const room = useRoom({
    sidebar: docked,
    sidebarW: width,
    sidebarSized: width !== SIDEBAR_W,
    panel: tenant !== null,
    panelW,
  });
  /* A phone: the sidebar never docks and is a sheet over the window, whatever the preference says. */
  const narrow = room.phone;
  const docks = dockedWidths(room);
  /* Wanted docked, and stepped aside for the page: shown over it from the toggle or a hover, as a
     column put away is, and docked again by itself — the preference was never touched. */
  const aside = room.sidebar === "aside" && !narrow;
  const [openFolders, setOpenFolders] = useState<Set<string>>(readFolders);
  /* A folder somebody asked to see from outside the column — the toolbar's breadcrumb — which the
     sidebar focuses and scrolls to once. A counter beside it, so asking twice for one folder is two
     asks. */
  const [shown, setShown] = useState<{ folder: string; n: number } | null>(null);
  /* Something just made, whose name is asked for next where its row is drawn. A counter beside
     the key, so a second request for one row is a second request. */
  const [naming, setNaming] = useState<{ key: string; n: number } | null>(null);
  const [favourites, setFavourites] = useState<string[]>(readFavourites);
  const saveFavourites = useCallback((next: (had: string[]) => string[]) => {
    setFavourites((had) => {
      const out = next(had);
      return out.length === had.length && out.every((k, i) => k === had[i]) ? had : out;
    });
  }, []);
  const rememberFavourites = useCallback(
    (kept: string[]) => writePref(FAVOURITES, kept.length ? JSON.stringify(kept) : null),
    [],
  );
  usePersisted(favourites, rememberFavourites);
  /** Keep the favourites in step with what just happened to a file or a folder here. */
  const moved = useCallback((change: Change) => saveFavourites((had) => follow(had, change)), [saveFavourites]);
  const nameNext = useCallback((key: string) => setNaming((was) => ({ key, n: (was?.n ?? 0) + 1 })), []);
  /* What the last delete moved to the trash, which the notice offers to put back. A counter
     beside it, so a second delete is a second notice with its own time to read it. */
  const [trashed, setTrashed] = useState<{ gone: Gone[]; n: number } | null>(null);

  /* What the server says this build may show of itself — sync, the logs question, Send feedback.
     One answer at boot (`src/features.ts`); a build without it draws nothing of those, and here is
     where the question's absence is decided once, not in the prompt's own component. */
  const features = useFeatures();
  const cloud = features?.cloud === true;

  const mode: "docked" | "overlay" | null = room.sidebar === "docked" ? "docked" : peeking || pinned ? "overlay" : null;
  /* Docked again, by a press or by the room coming back: a float kept from before has nothing to float over. */
  useEffect(() => {
    if (room.sidebar !== "docked") return;
    setPinned(false);
    setPeeking(false);
  }, [room.sidebar]);

  /* On a phone the sidebar used to be the home screen, brought up over the page whenever nothing
     was open, because the card that stood there said little. Home is a page now (#675, decision
     4.1: one layout at 390px as at 1440), so a phone shows it, and the sheet is the toggle away. */

  const setFolders = useCallback((next: (had: Set<string>) => Set<string>) => setOpenFolders(next), []);
  const rememberFolders = useCallback((kept: Set<string>) => writeLocal(SIDEBAR_FOLDERS, JSON.stringify([...kept].sort())), []);
  usePersisted(openFolders, rememberFolders);
  const rememberDock = useCallback((on: boolean) => writeFlag(SIDEBAR, on), []);
  usePersisted(docked, rememberDock);

  /* What is open, by kind — a `Record`, so every question below asks all five and a sixth kind is
     a type error rather than a table taken for a board. */
  const opened = useMemo<Readonly<Record<FileKind, string | null>>>(
    () => ({ board, note, quiz, table, file }),
    [board, note, quiz, table, file],
  );

  /* What the Assistant's panel calls the document it is beside (#321). A chat belongs to one:
     closing the panel and opening it again on the same page keeps the chat it had, and any other
     page — another file, a list, Home — starts a new one. The Assistant's own page is not a move:
     the panel is not drawn there, and going back to the file it was opened from should keep it. */
  const place = placeKey(opened, [
    ["tasks", tasksOpen],
    ["calendar", calendarOpen],
    ["graph", graphOpen],
    ["quizzes", quizzesOpen],
    ["trash", trashOpen],
  ]);
  useEffect(() => {
    if (assistantOpen) return;
    setPanelDocument(place);
  }, [assistantOpen, place]);
  /* The same document as the panel's chip shows it: a chat started beside it works on it (#323). */
  const panelKind = FILE_KINDS.find((kind) => opened[kind] !== null);
  const panelName = panelKind ? opened[panelKind] : null;
  const panelTitle = panelName ? (titles[panelName] ?? leaf(panelName)) : "";
  const panelDocument = useMemo(
    () => (panelKind && panelName ? { kind: panelKind, name: panelName, title: panelTitle } : null),
    [panelKind, panelName, panelTitle],
  );

  /* How many questions are in Mistakes, for the count beside Quizzes. Asked here rather
     than in the column, which mounts again on every peek: this is up for as long as the window is. */
  const mistakes = usePractice()?.pool.length ?? 0;

  /* What is open is always visible: its folders are opened whenever it changes. Opened, never shut
     — the rest of the tree stays as the person left it. */
  const current = board ?? note ?? quiz ?? table ?? file;
  /* The logs question asks once a file somebody is working on has been open for a moment — never on
     Home, a listing page, an attachment or an empty vault. `kind:name` so moving between two files
     of one name, or between kinds, starts the wait again. */
  const asking = LOGS_PAGES.map((kind) => (opened[kind] ? `${kind}:${opened[kind]}` : null)).find((key) => key !== null) ?? null;
  useEffect(() => {
    if (!current) return;
    const up = ancestors(current);
    if (up.length === 0) return;
    setFolders((had) => (up.every((f) => had.has(f)) ? had : new Set([...had, ...up])));
  }, [current, setFolders]);

  const leave = useRef<number | undefined>(undefined);
  const cancelLeave = () => window.clearTimeout(leave.current);

  const toggle = useCallback(() => {
    cancelLeave();
    setPeeking(false);
    /* A phone's sheet, or a column stepped aside for the page: a press shows it over the page or puts
       it back. Docking it there would take the page under its floor, so the preference is left be. */
    if (narrow || aside) {
      setPinned((v) => !v);
      return;
    }
    setPinned(false);
    setDocked((v) => !v);
  }, [narrow, aside]);

  const peek = useCallback(() => {
    cancelLeave();
    setPeeking(true);
  }, []);
  const unpeek = useCallback(() => {
    cancelLeave();
    leave.current = window.setTimeout(() => setPeeking(false), PEEK_GRACE);
  }, []);
  useEffect(() => cancelLeave, []);

  const reveal = useCallback(
    (folder: string) => {
      setFolders((had) => {
        const want = [...ancestors(folder), folder];
        return want.every((f) => had.has(f)) ? had : new Set([...had, ...want]);
      });
      setShown((was) => ({ folder, n: (was?.n ?? 0) + 1 }));
      if (narrow || aside || !docked) setPinned(true);
    },
    [narrow, aside, docked, setFolders],
  );

  const dismiss = useCallback(() => {
    cancelLeave();
    setPeeking(false);
    setPinned(false);
  }, []);

  /*
   * `ctrl+\` — Notion's own chord — here rather than in `useEditor`, so it works on a note as well
   * as a board, and while the caret is in a note's text: a modifier chord is not a character, which
   * is why this toggle is a modifier and not a leader binding. BlockNote binds nothing to it (checked
   * against its keymap, where `Mod+K` is the link and `Mod-\` is nobody's).
   *
   * `e.code` as well as `e.key`, because the backslash key moves between layouts and what a hand
   * learns is the key beside Enter.
   */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      if (e.key !== "\\" && e.code !== "Backslash") return;
      e.preventDefault();
      toggle();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [toggle]);

  /* The keys every page shares (#681): find and run, Details, the Assistant, the regions, and Escape
     on a drawer. */
  useAppKeys({ assistant: assistantOn, assistantPage: assistantOpen });

  /* The lock: its key and the root's attribute, here because this is on every page but a
     snapshot, which is read-only anyway. */
  useLockKey();
  useLockedRoot();

  /* The vault this tab is in was closed — in another tab, or from the terminal — and every request
     is now refused with a 404 that says so. Going home (another open vault, or the picker) is the
     one answer that does not leave somebody typing into a page whose writes all fail. A download or a
     merge started here closes it too, to reopen it under the remote's id: the page follows (#678). */
  useEffect(() => {
    const home = () => void leaveGoneVault();
    addEventListener(GONE, home);
    return () => removeEventListener(GONE, home);
  }, []);

  /* A pinned overlay goes when the pointer presses anywhere that is not it — or the toggle that
     summoned it, which toggles it itself. */
  const shell = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!pinned) return;
    const down = (e: PointerEvent) => {
      const at = e.target as Element | null;
      /* The delete-folder modal is in a portal on `<body>`, and a question the column asked is
         still the column: answering it must not put the column away with the question in it. */
      if (at?.closest("[data-dag-sidebar],[data-dag-sidebar-toggle],[data-dag-sidebar-dialog]")) return;
      setPinned(false);
    };
    /* Capture, because the canvas takes the press it starts a gesture with and it would never
       bubble this far — and a press on the canvas is exactly the "somewhere else" that means it. */
    document.addEventListener("pointerdown", down, true);
    return () => document.removeEventListener("pointerdown", down, true);
  }, [pinned]);

  const onOpen = useCallback(
    (kind: FileKind, name: string, tab?: NewTab) => {
      open(kind, name, tab ? { tab } : undefined);
      dismiss();
    },
    [open, dismiss],
  );

  /*
   * Everything the sidebar does to a file, and the two things only this layer knows how to do
   * about it: **what is open follows** — a rename or a move of the open file opens it under its new
   * name, a folder move carries it along, a delete leaves nothing open rather than the first
   * survivor — and **what was just made is named next**, where it is drawn: a board or a quiz in
   * its row, a note in the title at the top of its page. Every call opens or names what
   * the server settled on, never what was asked for: it keeps names unique by numbering.
   */
  const bring = useCallback(
    (kind: FileKind, made: string, title: string = UNTITLED) => {
      /* Named where its title is drawn, the top bar — never in a row of the column, which
         had to be brought over the page for it and asked the question a second place the page's own
         title then asked again. */
      nameInBar(made, title);
      onOpen(kind, made);
    },
    [onOpen],
  );

  const files = useMemo<SidebarFiles>(() => {
    const isOpen = (kind: FileKind, name: string) => opened[kind] === name;
    /* The one file that is open, with its kind — or none. */
    const openKind = FILE_KINDS.find((k) => opened[k] !== null);
    const raw: SidebarFiles = {
      newFile(kind, folder, title) {
        /* What it is called. Usually `Untitled`, and named from the title that opens with it; a
           search passes the words somebody typed, and those are the file's name as well as its title. */
        const named = title?.trim() || undefined;
        /* The free name is found here, as a new folder's is, so the row can be drawn before the server
           answers. Names are titles: `Untitled`, `Untitled 2`, which is the rule the server files by
           too (`freeName`). */
        const ask = freeName(
          homeOf(kind, folder, taskFolder),
          named ?? UNTITLED,
          everyFile({ boards, notes, quizzes, tables, files: attachments }).map((f) => f.name),
        );
        /* A task is a note that starts with a status, and an event one that starts at the next whole
           hour; every other kind starts as its own blank. */
        const as: TextKind = kind === "task" || kind === "event" ? "note" : kind;
        const next = nextHourEvent();
        const done = guess({ op: "add", kind: as, name: ask, title: named ?? UNTITLED });
        const text =
          kind === "task"
            ? blankTaskText(undefined, named)
            : kind === "event"
              ? blankEventText(next.start, next.end, named)
              : BLANK[kind](named ?? UNTITLED);
        const making = kind === "task" || kind === "event" ? createNote(ask, text) : createFile(kind, ask, text);
        return making.then((made) => {
          if ("error" in made) {
            done(false);
            return made.error;
          }
          done(true);
          /* Given its title already, it opens as it is: there is no question left to ask. */
          if (named) {
            onOpen(as, made.name);
            return null;
          }
          if (as !== "note") {
            bring(as, made.name);
            return null;
          }
          /* A note — or a task, which is one — is named in its own title at the top of its page
, Notion's way: the row would be a second box asking the same question. */
          nameWhenOpened(made.name);
          onOpen("note", made.name);
          return null;
        });
      },
      async upload(list, folder, onProgress) {
        /* Into the folder asked for, which is opened so the rows appear where they were dropped
. Nothing is opened for them: an upload is filing something away, and the page
           somebody is working on stays theirs. */
        const { done, errors } = await uploadFiles(list, folder, onProgress);
        if (done.length && folder) setFolders((had) => (had.has(folder) ? had : new Set([...had, ...ancestors(`${folder}/x`)])));
        return errors;
      },
      task(name, change) {
        /* The list hears it through the change feed like any other write, and redraws the row. */
        void setTask(name, change);
      },
      event(name, change) {
        void setEvent(name, change);
      },
      project(name, change) {
        /* A refusal is said under the tree: a note made a project whose name another project has (#719). */
        return projectCall(name, change);
      },
      newFolder(parent) {
        /* `/mkdir` is idempotent — `Untitled` asked for twice is one folder — so the number is found
           here, against every folder there is, Obsidian's way: `Untitled`, `Untitled 2`. */
        const known = new Set(folders);
        for (const { name } of everyFile({ boards, notes, quizzes, tables, files: attachments }))
          for (const a of ancestors(name)) known.add(a);
        const base = parent ? `${parent}/Untitled` : "Untitled";
        const lower = new Set([...known].map((k) => k.toLowerCase()));
        let path = base;
        for (let i = 2; lower.has(path.toLowerCase()); i++) path = `${base} ${i}`;
        const done = guess({ op: "folder-add", path });
        return createFolder(path).then((made) => {
          if ("error" in made) {
            done(false);
            return made.error;
          }
          done(true);
          if (parent) setFolders((had) => (had.has(parent) ? had : new Set([...had, parent])));
          nameNext(folderKey(made.folder));
          return null;
        });
      },
      retitle(kind, name, title) {
        /* The title is written, and the name follows it where the store settles it — so what is
           open follows too, and a favourite, exactly as a rename always has. */
        const done = guess({ op: "title", kind, name, title });
        void retitleFile(name, title, kind).then((made) => {
          done(made !== null);
          if (!made || made === name) return;
          moved({ kind: "file", file: kind, from: name, to: made });
          if (isOpen(kind, name)) open(kind, made, { replace: true });
        });
      },
      duplicate(kind, name) {
        /* A copy is opened and named next, because the next thing anybody does to one is name it. */
        void duplicateBoard(name, undefined, kind).then((made) => {
          /* A copy carries its original's title, which is where naming it starts from. */
          if (made) bring(kind, made, titles[name] ?? leaf(name));
        });
      },
      async trash(things: readonly Thing[]) {
        /* Into the trash, each the way it would go alone, in order — and what was open, a
           favourite or a folder shown open lets go of it, as a delete always has: what is left open
           is nothing rather than the first survivor. What it all was is kept for the
           notice's Undo, which puts each back where it was. */
        const left: Thing[] = [];
        const gone: Gone[] = [];
        const was = openKind ? opened[openKind] : null;
        /* Every row goes at once, and comes back if the server refuses it. */
        const guesses = things.map((t) =>
          guess("folder" in t ? { op: "folder-remove", path: t.folder } : { op: "remove", kind: t.kind, name: t.name }),
        );
        for (const [i, t] of things.entries()) {
          if ("folder" in t) {
            const path = t.folder;
            const went = await deleteFolder(path, true);
            guesses[i](Boolean(went?.trash));
            if (!went?.trash) {
              left.push(t);
              continue;
            }
            const under = (f: string) => f === path || f.startsWith(`${path}/`);
            const favs = favourites.filter((k) => under(k.slice(k.indexOf(":") + 1)));
            moved({ kind: "folder", from: path, to: null });
            setFolders((had) => ([...had].some(under) ? new Set([...had].filter((f) => !under(f))) : had));
            const byKind: Record<FileKind, readonly string[]> = {
              board: went.boards,
              note: went.notes,
              quiz: went.quizzes ?? [],
              table: went.tables ?? [],
              file: went.files ?? [],
            };
            const wasOpen = openKind && was !== null && byKind[openKind].includes(was) ? { kind: openKind, name: was } : null;
            if (wasOpen) open(wasOpen.kind, null, { replace: true });
            gone.push({ entry: went.trash, favourites: favs, open: wasOpen });
          } else {
            const entry = await deleteBoard(t.name, t.kind);
            guesses[i](entry !== null);
            if (!entry) {
              left.push(t);
              continue;
            }
            const key = keyOf(t);
            moved({ kind: "file", file: t.kind, from: t.name, to: null });
            const wasOpen = isOpen(t.kind, t.name) ? { kind: t.kind, name: t.name } : null;
            if (wasOpen) open(t.kind, null, { replace: true });
            gone.push({ entry, favourites: favourites.includes(key) ? [key] : [], open: wasOpen });
          }
        }
        if (gone.length) setTrashed((had) => ({ gone, n: (had?.n ?? 0) + 1 }));
        return left;
      },
      move(kind, name, folder) {
        const done = guess({ op: "move", kind, from: name, to: filedIn(name, folder) });
        return moveBoard(name, folder, kind).then((made) => {
          done(made !== null);
          if (!made) return false;
          moved({ kind: "file", file: kind, from: name, to: made });
          if (folder) setFolders((had) => (had.has(folder) ? had : new Set([...had, ...ancestors(`${folder}/x`)])));
          if (isOpen(kind, name)) open(kind, made, { replace: true });
          return true;
        });
      },
      moveFolder(path, to) {
        const done = guess({ op: "folder-move", from: path, to });
        /* Shown open where it is going, at once, if it was open where it was — beside the old path,
           which is kept, so a refusal leaves it open where it stays. */
        setFolders((had) => {
          const into = [...had].filter((f) => f === path || f.startsWith(`${path}/`)).map((f) => rebase(f, path, to));
          return into.length ? new Set([...had, ...into]) : had;
        });
        return moveFolder(path, to).then((got) => {
          done(!("error" in got));
          /* Refused: what the server said, which the sidebar says under the tree. */
          if ("error" in got) return got.error;
          const made = got.folder;
          moved({ kind: "folder", from: path, to: made });
          /* Everything remembered about what was under it moves with it: which of its folders were
             open, and the file that is open, if it was in there. */
          setFolders((had) => {
            const next = new Set([...had].map((f) => rebase(f, path, made)));
            for (const a of ancestors(`${made}/x`)) next.add(a);
            next.delete(made);
            if (had.has(path)) next.add(made);
            /* Numbered by the server: what was shown open under the asked-for path is not a folder. */
            if (made !== to) for (const f of had) if (f === to || f.startsWith(`${to}/`)) next.delete(f);
            return next;
          });
          const was = openKind ? opened[openKind] : null;
          if (openKind && was && rebase(was, path, made) !== was) open(openKind, rebase(was, path, made), { replace: true });
          return null;
        });
      },
      async transfer(what, to) {
        /* Gone from this vault, whichever way it went: its favourite, the folders shown open under
           it, and the page, when it was the file open here — the delete's rules, read off what the
           server says moved. It is opened in its new vault by going there, never here. */
        const done = guess(
          "folder" in what ? { op: "folder-remove", path: what.folder } : { op: "remove", kind: what.kind, name: what.name },
        );
        try {
          /* A vault on the recent list that is not being served is opened first. */
          const target = vaultsNow()?.find((v) => v.id === to);
          if (target && !target.open) await openVault(target.path);
          if ("folder" in what) {
            const gone = await transferFolder(what.folder, to);
            const path = what.folder;
            moved({ kind: "folder", from: path, to: null });
            const under = (f: string) => f === path || f.startsWith(`${path}/`);
            setFolders((had) => ([...had].some(under) ? new Set([...had].filter((f) => !under(f))) : had));
            const went: Record<FileKind, readonly string[]> = {
              board: gone.boards,
              note: gone.notes,
              quiz: gone.quizzes,
              table: gone.tables ?? [],
              file: gone.files ?? [],
            };
            const was = openKind ? opened[openKind] : null;
            if (openKind && was !== null && went[openKind].includes(was)) open(openKind, null, { replace: true });
          } else {
            await transferFile(what.kind, what.name, to);
            moved({ kind: "file", file: what.kind, from: what.name, to: null });
            if (isOpen(what.kind, what.name)) open(what.kind, null, { replace: true });
          }
          done(true);
          dispatchEvent(new CustomEvent("dag:boards"));
          return null;
        } catch (error) {
          done(false);
          return error instanceof Error ? error.message : "It could not be moved. Try again.";
        }
      },
      favourite(kind, name, on) {
        const key = keyOf({ kind, name });
        /* A write is also where a favourite naming nothing is let go: by now the list is loaded, so
           "not there" means gone rather than not fetched yet. */
        const present = new Set(everyFile({ boards, notes, quizzes, tables, files: attachments }).map(keyOf));
        saveFavourites((had) => {
          const kept = had.filter((k) => k !== key && present.has(k));
          return on ? [...kept, key] : kept;
        });
      },
    };
    /*
     * The lock's floor under the sidebar: the column does not offer these while locked, and
     * whatever reaches one anyway — a key, a drag that slipped through, the welcome card — is refused
     * here and says so. A favourite is the person's preference rather than a file, and stays.
     */
    const held =
      <A extends unknown[], R>(f: (...a: A) => R, refused: (...a: A) => R) =>
      (...a: A): R =>
        isLocked() ? (refuseLocked(), refused(...a)) : f(...a);
    const no = () => Promise.resolve(false);
    /* A locked create says why through the lock's own notice and `Unlock`, so it does not also
       put a second sentence under the tree. */
    const refusedCreate = () => Promise.resolve<string | null>(null);
    return {
      ...raw,
      newFile: held(raw.newFile, refusedCreate),
      upload: held(raw.upload, () => Promise.resolve([])),
      task: held(raw.task, () => undefined),
      event: held(raw.event, () => undefined),
      project: held(raw.project, refusedCreate),
      newFolder: held(raw.newFolder, refusedCreate),
      retitle: held(raw.retitle, () => undefined),
      duplicate: held(raw.duplicate, () => undefined),
      /* Nothing went, so everything asked for is what is left — and stays selected. */
      trash: held(raw.trash, (things) => Promise.resolve([...things])),
      move: held(raw.move, no),
      moveFolder: held(raw.moveFolder, () => Promise.resolve("Read only: unlock to move it.")),
      transfer: held(raw.transfer, () => Promise.resolve("Read only: unlock to move it.")),
    };
  }, [
    opened,
    boards,
    notes,
    quizzes,
    tables,
    attachments,
    folders,
    titles,
    favourites,
    open,
    onOpen,
    bring,
    nameNext,
    setFolders,
    moved,
    saveFavourites,
    taskFolder,
  ]);

  const create = useCallback(
    (kind: TextKind | "task" | "event", folder = "", title?: string) => void files.newFile(kind, folder, title),
    [files],
  );

  /* A task caught from find and run (#730), or an event (#746): made, and left unopened. */
  const caught = useCapture({
    folder: taskFolder,
    taken: () => everyFile({ boards, notes, quizzes, tables, files: attachments }).map((f) => f.name),
    open: (name) => onOpen("note", name),
  });

  const renamed = useCallback(
    (kind: FileKind, from: string, to: string) => moved({ kind: "file", file: kind, from, to }),
    [moved],
  );

  const retitle = useCallback((kind: FileKind, name: string, title: string) => files.retitle(kind, name, title), [files]);

  /* A note made from a template, by the title typed over it — opened the way every New opens its note. A
     note asked for with no title starts *Untitled* and is named on its own page, as New note is; one the
     template titled itself, or the person did, is open as it is, with no question left to ask. */
  const picker = useTemplatePicker();
  const makeFromTemplate = useCallback(
    async (template: string, folder: string, title: string) => {
      const made = await createFromTemplate(template, folder, title);
      if ("error" in made) return made.error;
      closeTemplates();
      if (!title && /^Untitled( \d+)?$/.test(leaf(made.name))) nameWhenOpened(made.name);
      onOpen("note", made.name);
      return null;
    },
    [onOpen],
  );

  const idOf = useCallback((name: string) => ids[name], [ids]);
  /* *Tags…*, asked from the top bar or a row. A narrow window's sheet goes, so the card is not under it. */
  const [tagging, setTagging] = useState<Tagging | null>(null);
  const editTags = useCallback(
    (kind: TextKind, name: string, anchor: HTMLElement | null) => {
      if (narrow) dismiss();
      setTagging({ kind, name, anchor });
    },
    [narrow, dismiss],
  );
  const stopTagging = useCallback(() => setTagging(null), []);
  const ctl = useMemo<SidebarControl>(
    () => ({
      docked: mode === "docked",
      reveal,
      create,
      capture: caught.capture,
      captureEvent: caught.captureEvent,
      renamed,
      retitle,
      idOf,
      duplicate: (kind, name) => void duplicateBoard(name, undefined, kind),
      trash: (kind, name) => void files.trash([{ kind, name }]),
      home: openHome,
      openPlace: (id) => {
        switch (id) {
          case "home":
            return openHome();
          case "tasks":
            return openTasks();
          case "calendar":
            return openCalendar();
          case "quizzes":
            return openQuizzes();
          case "graph":
            return openGraph();
          default:
            return assertNever(id);
        }
      },
      openView: (id) => openTasks(keptPlace(id)),
      editTags,
    }),
    [
      mode,
      reveal,
      create,
      caught.capture,
      caught.captureEvent,
      renamed,
      retitle,
      idOf,
      files,
      openHome,
      openTasks,
      openCalendar,
      openQuizzes,
      openGraph,
      editTags,
    ],
  );

  /* Find and run lists what works on every page (#676): the controls' own callbacks. */
  useShellCommands({
    current,
    shown: mode !== null,
    feedback: cloud,
    assistant: assistantOn,
    create,
    toggleSidebar: toggle,
    openTrash,
    openAssistant,
  });

  /* What Undo did with what came back: a favourite is a favourite again, under the name it has now,
     and the file that was open when it went is open again. */
  const restored = useCallback(
    (g: Gone, back: TrashEntry) => {
      const at = (name: string) => (g.entry.kind === "folder" ? rebase(name, g.entry.name, back.name) : back.name);
      if (g.favourites.length) {
        const keys = g.favourites.map((k) => `${k.slice(0, k.indexOf(":"))}:${at(k.slice(k.indexOf(":") + 1))}`);
        saveFavourites((had) => [...had, ...keys.filter((k) => !had.includes(k))]);
      }
      if (g.open) open(g.open.kind, at(g.open.name), { replace: true });
    },
    [open, saveFavourites],
  );

  /* What a press does from here, which is what the button says. A narrow window's overlay is the
     column showing, and pressing puts it away; a peek on a wide one is not yet kept, and pressing
     keeps it — docks it, which is what reaching for the column while it floats means. */
  const shut = mode === "docked" || ((narrow || aside) && pinned);

  const closePanel = useClosePanel(tenant, details);

  const onWidth = useCallback((w: number) => {
    const settled = clampWidth(w);
    setWidth(settled);
    writePref(SIDEBAR_WIDTH, String(settled));
  }, []);

  return (
    <div
      className="dag-shell"
      ref={shell}
      style={{ "--sidebar-w": `${width}px` } as CSSProperties}
      data-sidebar-sized={width === SIDEBAR_W ? undefined : ""}
    >
      <SidebarContext.Provider value={ctl}>
        <ToastHost>
          {/* First in the DOM, so first in the tab order, which is where it is drawn. */}
          <IconButton
            className="dag-sidebar-toggle"
            data-dag-sidebar-toggle={mode ?? "away"}
            aria-label={shut ? "Hide the sidebar" : "Show the sidebar"}
            title={`${shut ? "Hide the sidebar" : "Show the sidebar"} (${chordName("sidebar")})`}
            onClick={toggle}
            /* A press does not take the focus, so it stays on the board: a focused button eats the
             canvas's keys — `typing()` counts one — and the `space` that opens a chord would press
             it again. The dock gives the focus back after a press; this has no board to give it
             to, so it never takes it. Tab and Enter still reach it, and keep it: it is one element,
             so the focus has nowhere to fall. */
            onMouseDown={(e) => e.preventDefault()}
            /* The peek is for a column that is away: over a docked one there is nothing to slide in. */
            onPointerEnter={mode === "docked" || narrow ? undefined : peek}
            onPointerLeave={mode === "docked" || narrow ? undefined : unpeek}
          >
            {/* One glyph for both states, as Claude.ai's is, and not only for the look. Swapping the
              icon replaces the node under a pointer that has not moved, and React reads the new
              node's `pointerover` as the pointer *entering* the button: a click that put the column
              away peeked it straight back. The label and the tooltip say which way it goes. */}
            <PanelLeft size={16} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" />
          </IconButton>
          {mode ? (
            <Sidebar
              mode={mode}
              boards={boards}
              notes={notes}
              folders={folders}
              titles={titles}
              ids={ids}
              tasks={tasks}
              projects={projects}
              events={events}
              quizzes={quizzes}
              questions={questions}
              tables={tables}
              attachments={attachments}
              sizes={sizes}
              loading={loading}
              failed={listFailed}
              onRetry={onRetryList}
              board={board}
              note={note}
              quiz={quiz}
              table={table}
              file={file}
              tasksOpen={tasksOpen}
              taskPlace={taskPlace}
              onTasks={() => {
                openTasks();
                dismiss();
              }}
              onTaskPlace={(place) => {
                openTasks(place);
                dismiss();
              }}
              calendarOpen={calendarOpen}
              onCalendar={() => {
                openCalendar();
                dismiss();
              }}
              graphOpen={graphOpen}
              onGraph={() => {
                openGraph();
                dismiss();
              }}
              quizzesOpen={quizzesOpen}
              mistakes={mistakes}
              onQuizzes={() => {
                openQuizzes();
                dismiss();
              }}
              onPracticeFolder={(folder) => {
                openQuizzes(`folder:${folder}`);
                dismiss();
              }}
              assistantOpen={assistantOpen}
              searchOpen={searchOpen}
              trashOpen={trashOpen}
              onTrash={() => {
                openTrash();
                dismiss();
              }}
              onHome={openHome}
              openFolders={openFolders}
              onFolder={(path, isOpen) =>
                setFolders((had) => {
                  if (had.has(path) === isOpen) return had;
                  const next = new Set(had);
                  if (isOpen) next.add(path);
                  else next.delete(path);
                  return next;
                })
              }
              shown={shown}
              naming={naming}
              favourites={favourites}
              files={files}
              onOpen={onOpen}
              onWidth={onWidth}
              beside={docks.panel}
              onPointerEnter={mode === "overlay" && peeking ? cancelLeave : undefined}
              onPointerLeave={mode === "overlay" && peeking && !pinned ? unpeek : undefined}
              onDismiss={dismiss}
              onTags={editTags}
              sheet={narrow}
            />
          ) : null}
          {/* The page's column: the window row over the page and the side panel (#669). The pages
              are a column of their own so a note kept mounted behind the one in front lies where the
              page is, and never under the panel. */}
          <div className="dag-docs">
            {row}
            <div className="dag-docs__under">
              <div className="dag-docs__pages">{children}</div>
              <SidePanel
                tenant={tenant}
                arriving={arriving}
                assistant={<AssistantPanel onOpen={open} onPage={openAssistant} beside={panelDocument} />}
                at={room.panel}
                width={panelW}
                onWidth={setPanelW}
                beside={docks.sidebar}
                onClose={closePanel}
              />
            </div>
          </div>
          {picker.open ? (
            <TemplatePicker
              folder={picker.folder ?? parentOf(board ?? note ?? quiz ?? table ?? file ?? "")}
              title={picker.title}
              onMake={makeFromTemplate}
              onClose={closeTemplates}
            />
          ) : null}
          {trashed ? (
            <TrashNotice
              key={trashed.n}
              gone={trashed.gone}
              titles={titles}
              onRestored={restored}
              onTrash={openTrash}
              onClose={() => setTrashed(null)}
            />
          ) : null}
          {/* *Turn into*'s notice and its Undo (#721), from any place that turns a file. */}
          <TurnNotice titles={titles} />
          {/* What find and run's *New task* made (#730). */}
          {caught.notices}
          <KeptViewLayers
            onRemoved={(id) => {
              if (taskPlace === keptPlace(id)) openTasks("all");
            }}
          />
          {tagging ? <TagPopover what={tagging} tags={tags[tagging.name] ?? NO_TAGS} onClose={stopTagging} /> : null}
          {/* How a link that outlived Settings ended (#678). */}
          {cloud ? <SyncWorkNotice /> : null}
          {/* The saved settings that could not be read before the app mounted (#851). */}
          <SettingsUnread />
          {cloud ? <TelemetryPrompt page={asking} /> : null}
        </ToastHost>
      </SidebarContext.Provider>
    </div>
  );
}
