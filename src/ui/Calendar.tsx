import {
  AlertCircle,
  ArrowUpRight,
  CalendarClock,
  Copy,
  ExternalLink,
  FileDown,
  FileText,
  Link as LinkIcon,
  Plus,
  Repeat,
  Trash2,
  Undo2,
  CalendarArrowDown,
  type LucideIcon,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type DragEvent as ReactDragEvent,
  type ReactNode,
  type RefObject,
} from "react";

import { setEvent, setOccurrence, type BoardTree } from "@/board/useBoard";
import { allEdit, type EventEdit } from "@/calendar/eventEdit";
import {
  CAL_KINDS,
  addDays,
  clock,
  daysFrom,
  momentWords,
  rangeOf,
  rangeWords,
  type CalItem,
  type CalKind,
  type CalLayout,
  type CalView,
  type LayoutRange,
  type OutsideItem,
} from "@/calendar/model";
import { itemsOfDays } from "@/calendar/bridge";
import { monthThings } from "@/calendar/month";
import { type Kept, type Picked, pickedOn } from "@/calendar/hours";
import { calendarDays, calendarRange, type DaysAnswer } from "@/calendar/range";
import { PROBLEM_WORDS, addCalendar, type OutsideCalendar } from "@/calendar/outside";
import { followOutside, keepOutside, useTies } from "@/calendar/useKept";
import { useOutside } from "@/calendar/useOutside";
import type { ListAsk } from "@/calendar/list";
import { menuWithin } from "@/calendar/menu";
import { rememberOccurrence } from "@/calendar/openedOn";
import { useLayouts, useOutsideOff, useZone } from "@/calendar/usePrefs";
import { dayOf, type NoteEvent } from "@/note/event";
import type { PlanNow } from "@/note/plan";
import { currentZone } from "@/note/zone";
import { folderOf, memberOf, type Project } from "@/note/project";
import { finished, type Task } from "@/note/task";
import { weekHolding } from "@/note/week";
import { appLink } from "@/refs/link";
import { LOCK_HINT, refuseLocked } from "@/settings/lock";
import type { TurnKind } from "@/note/turn";

import { copyText } from "./clipboard";
import { cardButton, hrefOf, itemWords, menuAsked, openingClick, outsideWords, useDayRange, type AskMenu } from "./calendarItem";
import { useCalendarCard, type Answered } from "./CalendarCard";
import { CardPress, useCardOpener } from "./cardPress";
import { heldBy, itemHand } from "./calendarHand";
import { ListNotRead, useListProblem } from "./ListProblem";
import { calDrop, isMove, taskIn, type CalVerdict } from "./calendarMoves";
import type { Says } from "./calendarWrite";
import { useCalendarDrag } from "./useCalendarDrag";
import { useCalendarKeys } from "./useCalendarKeys";
import { CalendarSaid, useCalendarMoves, type Asking, type CalendarMoves } from "./useCalendarMoves";
import {
  finishOrReopen,
  propertyLabel,
  propertyMenus,
  propertyRows,
  TaskLayers,
  useRowSelection,
  useTaskPickers,
  useTaskRows,
  useTaskWrites,
  type PropertyMenu,
} from "./taskList";
import { TaskGlyph } from "./TaskGlyph";
import { Button } from "./controls";
import {
  CalendarDisplay,
  PlanSheet,
  PlanSide,
  RangePlace,
  RangeSwitch,
  TodayButton,
  WeekGoing,
  heldBack,
  usePhone,
} from "./CalendarFrame";
import { DotMonth, MonthGrid, type MonthItem } from "./CalendarMonth";
import { CalendarHours, type HoursItem } from "./CalendarHours";
import { CalendarList } from "./CalendarList";
import { EventRowsProvider, useEventRow } from "./EventRow";
import { DisplayPopover } from "./HeaderPopover";
import type { PageHeader } from "./Toolbar";
import type { ProjectFilter } from "./projectFilter";
import { tagMatches, type TagFilter } from "./tagFilter";
import { useProjects } from "./taskMenus";
import type { NewTab } from "./tabs/intent";
import { Toast } from "./Toast";
import { TURN_ICON, turnFile, turnLabel, turnsFrom } from "./turn";

/**
 * The Calendar page: tasks, events and notes on one timeline, as a day, a week or a month —
 * `?calendar=1`.
 *
 * Nothing here is a copy of anything. The items are `/__board/list`'s `tasks`, `events` and
 * `created`, kept current by the change feed, placed by `src/calendar/model.ts` in the viewer's zone;
 * a click on one opens its note; and the one thing the page writes is a new event, made the way the
 * Tasks page makes a task — a note named after what was typed, beside the project's note and with its
 * `project:` line when the page is showing one project (#719).
 *
 * **A drag across days makes an all-day event**: over a month's cells, or the days of a week's list.
 * The drag marks the days and nothing else, and a card at the pointer then asks for its details —
 * title, start and end, all day, description — with the title ready to type, so Enter makes it.
 *
 * **A drag on an event or a task in a month moves it by days**, keeping how long it is, and an end
 * pulled moves that end. A press that does not move is still a click that opens it. A note does not
 * move — its day is the store's, the day it was made, and no line of its file says it. Escape during
 * the drag puts it back; a finger scrolls, as it always did.
 *
 * **The frame is `CalendarFrame.tsx`'s** (#741): the range in the header with its arrows and Today,
 * how the week is going, Day, Week and Month, Display, and the plan's side beside a day or a week.
 *
 * **A week and a day are drawn in the layout Display says**: *List* is `CalendarList.tsx`'s, what each
 * day holds (#742); *Hours* is `CalendarHours.tsx`'s, the hours the range needs fitted to the window
 * (#743). Both are moved by drag and by key (#747): `useCalendarDrag.ts` and `useCalendarKeys.ts`.
 *
 * **The month is `CalendarMonth.tsx`'s** (#744): days hold what is fixed and each week begins with what
 * it holds; this file hands it its links, menu and drags (`Month`).
 */

const sameTask = (a: Task | undefined, b: Task): boolean =>
  !!a && a.state === b.state && a.due === b.due && a.start === b.start && a.week === b.week && a.day === b.day;
/** A task that is done or cancelled: drawn quiet, and its state mark says which. */
const isFinished = (task: Task | undefined): boolean => task !== undefined && finished(task.state);
const sameEvent = (a: NoteEvent | undefined, b: NoteEvent | undefined): boolean =>
  !!a &&
  !!b &&
  a.start === b.start &&
  a.end === b.end &&
  a.where === b.where &&
  a.remind === b.remind &&
  a.repeat === b.repeat &&
  a.until === b.until &&
  (a.skip ?? []).join() === (b.skip ?? []).join();
const sameProject = (a: Project | undefined, b: Project): boolean =>
  !!a && a.target === b.target && JSON.stringify(a.milestones ?? []) === JSON.stringify(b.milestones ?? []);

/** A task as the file says it now, laid over the task the list holds: every field the file does not say stays. */
function taskAs(was: Task | undefined, says: Task): Task {
  const out: Record<string, unknown> = { ...(was ?? {}) };
  for (const key of ["state", "due", "start", "week", "day", "priority"] as const) {
    if (says[key] === undefined) delete out[key];
    else out[key] = says[key];
  }
  return out as unknown as Task;
}

/**
 * Whether an item moves when it is dragged: an event or a task's dates, or a task's pick for a day —
 * never a note, whose day is the store's, nor an event from another calendar, which is not this app's
 * to change. What each does is `calendarMoves.ts`'s.
 */
const movable = (item: CalItem): boolean => (item.kind === "event" && !item.outside && !tiedHere(item)) || item.kind === "task";

/**
 * Whether an item is a kept file whose outside event is there (#739): its time is that calendar's, so
 * it is not dragged here — when that event moves, the row offers to follow it instead.
 */
const tiedHere = (item: CalItem): boolean => item.kept !== undefined && item.kept.state !== "gone";

/** What a right-click on a calendar item offers. */
type MenuAction =
  | "open"
  | "new-tab"
  | "duplicate"
  | "trash"
  | "keep"
  | "follow"
  | "noday"
  | "nextweek"
  | "copy-link"
  | `turn-${"note" | "task" | "project"}`;

/** An item's menu, open at the point it was asked for. */
interface OpenMenu {
  item: CalItem;
  at: { x: number; y: number };
  /** What it is on the page (`data-dag-cal-hand`), which is what a move of it is asked of. */
  hand: string;
}

/** A point on the glass. */
type At = { x: number; y: number };

/** The two answers a moved occurrence of a series is asked for (#736). */
type Scope = "this" | "all";

/** An occurrence changed — dropped somewhere else, or edited on its card (#745) — waiting for *this one* or *all*. */
interface CardAsking {
  item: CalItem;
  next: EventEdit;
  at: At;
  /** The sha1 the card read the file at, which *all* is written over. */
  base?: string;
  /** What the card does once it is answered. */
  done?(got: Answered): void;
}

/** A series with a change of its lines applied, as the list will hold it: `null` takes a line away. */
function appliedEvent(series: NoteEvent, change: EventEdit): NoteEvent {
  const out: Record<string, unknown> = { ...series };
  for (const [key, value] of Object.entries(change)) {
    if (key === "kind") continue;
    if (value === null || (Array.isArray(value) && !value.length)) delete out[key];
    else if (value !== undefined) out[key] = value;
  }
  return out as unknown as NoteEvent;
}

/** Every task, none selected: the calendar walks no list, and acts on what has the focus. */
const NO_WALK: readonly string[] = [];

/** Whether the list says what a move of this page asked for, in each file's fields. */
const agrees = (list: BoardTree, name: string, m: Says): boolean =>
  (!m.task || sameTask(list.tasks[name], m.task)) &&
  (!m.event || sameEvent(list.events[name], m.event)) &&
  (!m.project || sameProject(list.projects[name], m.project));

/**
 * Where a new event goes while the page shows one project (#719): beside the project's note, and
 * the name its `project:` line says. Anywhere else, the top level and no project.
 */
function eventHome(
  scoped: string | null | undefined,
  titles: Readonly<Record<string, string>>,
): { into: string; called?: string } {
  if (!scoped) return { into: "" };
  return { into: folderOf(scoped), called: titles[scoped] ?? scoped.slice(scoped.lastIndexOf("/") + 1) };
}

/** The question a card's or a page's change of an occurrence asks (#745), and a refusal of its answer, while it is said. */
function CardScopeAsk({ question }: { question: ReturnType<typeof useCardScope> }) {
  return (
    <>
      {question.asking ? (
        <ScopeMenu asking={question.asking} onPick={(answer) => void question.answer(answer)} onClose={question.cancel} />
      ) : null}
      {question.refused ? (
        <Toast
          icon={AlertCircle}
          tone="danger"
          role="alert"
          data-dag-calendar-refused=""
          title={question.refused}
          timeout={8000}
          onTimeout={question.unsay}
          onDismiss={question.unsay}
        >
          {question.refused}
        </Toast>
      ) : null}
    </>
  );
}

/**
 * The question a card's change to an occurrence of a series asks (#736, #745), and its answer — a drag's is `calendarMoves`'. *All* moves the series'
 * one file as the occurrence was moved, and every occurrence follows — shown at once through
 * `settle`, as any move is; *this one* makes the occurrence a file of its own and skips its date in
 * the series: two writes the server makes, taking the first back if the second is refused. A refusal
 * is said in words (`refused`).
 */
function useCardScope(settle: (name: string, got: Says | null) => void) {
  const [asking, setAsking] = useState<CardAsking | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const ask = useCallback((item: CalItem, next: CardAsking["next"], at?: At, how?: Pick<CardAsking, "base" | "done">) => {
    setAsking({ item, next, at: at ?? { x: innerWidth / 2, y: innerHeight / 2 }, ...how });
  }, []);
  const answer = useCallback(
    async (scope: Scope) => {
      const a = asking;
      setAsking(null);
      if (!a?.item.series || !a.item.occurrence) return;
      const { item, next } = a;
      if (scope === "this") {
        const got = await setOccurrence(item.name, a.item.occurrence, next, a.base);
        if ("error" in got) setRefused(got.error);
        else a.done?.(got);
        return;
      }
      const lines = allEdit(a.item.series, a.item.occurrence, next, currentZone());
      settle(item.name, { event: appliedEvent(a.item.series, lines) });
      const got = await setEvent(item.name, { ...lines, ...(a.base ? { base: a.base } : {}) });
      settle(item.name, got ? { event: got } : null);
      if (!got) setRefused(`${item.title} could not be ${"start" in next ? "moved" : "changed"}. Try again.`);
      else a.done?.({});
    },
    [asking, settle],
  );
  const cancel = useCallback(() => setAsking(null), []);
  const unsay = useCallback(() => setRefused(null), []);
  return { asking, ask, answer, cancel, refused, unsay };
}

/** The question a moved occurrence asks, while it is asked: its answer is `calendarMoves`' to write. */
function ScopeAsk({ moves }: { moves: CalendarMoves }) {
  return moves.asking ? <ScopeMenu asking={moves.asking} onPick={moves.answer} onClose={moves.cancel} /> : null;
}

export function CalendarView({
  header,
  list,
  view,
  day,
  weekStart,
  hidden,
  onHidden,
  scope,
  onScope,
  tagFilter = { kind: "all" },
  onTagFilter,
  onGo,
  onOpen,
  onDuplicate,
  onTrash,
  onTasks,
  locked = false,
}: {
  /** The page header, which this page hands its views, its range, Today, Display and New event (#668). */
  header: PageHeader;
  list: BoardTree;
  view: CalView;
  /** The day the range is around — the address's `date`, today when it has none. */
  day: string;
  /** The day a week starts on, `0` for Sunday — the account's (`WEEK_START`). */
  weekStart: number;
  /** The kinds switched off — the account's (`CALENDAR_HIDE`). */
  hidden: ReadonlySet<CalKind>;
  onHidden(kind: CalKind, hide: boolean): void;
  /** Which project's things to show — the address's `project=`, resolved to a name by the page. */
  scope: ProjectFilter;
  onScope(next: ProjectFilter): void;
  /** Which tag's things to show — the address's `tag=`, over tasks, events and notes alike. */
  tagFilter?: TagFilter;
  onTagFilter?(next: TagFilter): void;
  /** Go somewhere else: another range, another day. `day: null` is today. */
  onGo(next: { view?: CalView; day?: string | null }): void;
  /** Open a note — here, or in a new document tab (`tab`). */
  onOpen(name: string, tab?: NewTab): void;
  /** A copy of the item's file, beside it, opening nothing — `Shell`'s duplicate. */
  onDuplicate(name: string): void;
  /** Into the trash, with the notice whose Undo puts it back — `Shell`'s Delete. */
  onTrash(name: string): void;
  /** *Pull from Todo*, on the plan's side: the Tasks page. */
  onTasks(): void;
  /** Read only: nothing is made by a drag or a click on empty time, and nothing is moved. */
  locked?: boolean;
}) {
  const minute = useMinute();
  const { failed } = useListProblem();
  const today = dayOf(minute);
  const phone = usePhone();
  const [layouts, onLayout] = useLayouts();
  /* Every moment is placed in the account's zone, so a change of zone places them again. */
  const [zone] = useZone();
  const { first, last } = rangeOf(view, day, weekStart);

  /* The project filter is the Tasks page's: everything, one project, or no project — what a note's
     `project:` line names, a task's, an event's or a plain note's, wherever its file is (#719). */
  const projectSet = useProjects(list.projects, list.titles);
  const { owners, choices: projects } = projectSet;
  const scoped = scope.kind === "project" ? scope.name : scope.kind === "none" ? null : undefined;
  const inScope = useCallback(
    (name: string) =>
      (scoped === undefined ? true : (memberOf(list.joins[name], owners) ?? null) === scoped) &&
      tagMatches(tagFilter, list.tags[name]),
    [scoped, owners, tagFilter, list.tags, list.joins],
  );

  /* What this page has written and the list does not say yet, by name — what the file now says of
     its task, event or project (`Says`): the change feed is a wait behind the write, and an item that
     sat where it was dragged from for most of a second would read as a drop that did not land. A task
     the Tasks keys changed is `taskWrites.pending`'s, the same way. */
  const taskWrites = useTaskWrites(list);
  const [pending, setPending] = useState<Readonly<Record<string, Says>>>({});
  useEffect(() => {
    setPending((had) => {
      const left = Object.entries(had).filter(([name, m]) => !agrees(list, name, m));
      return left.length === Object.keys(had).length ? had : Object.fromEntries(left);
    });
  }, [list.tasks, list.events, list.projects]);
  const listing = useMemo(() => {
    const names = Object.keys(pending);
    const asked = Object.entries(taskWrites.pending);
    if (!names.length && !asked.length) return list;
    const tasks = { ...list.tasks };
    const events = { ...list.events };
    const projects = { ...list.projects };
    for (const [name, task] of asked) if (tasks[name]) tasks[name] = task;
    for (const name of names) {
      const m = pending[name]!;
      if (m.task && tasks[name]) tasks[name] = taskAs(tasks[name], m.task);
      if (m.event && events[name]) events[name] = m.event;
      if (m.project && projects[name]) projects[name] = m.project;
    }
    return { ...list, tasks, events, projects };
  }, [list, pending, taskWrites.pending]);

  /* The other calendars' events over these days (#738): read when the calendar opens, drawn among
     the vault's, and never a file. */
  const { last: weekLast } = rangeOf("week", day, weekStart);
  const outside = useOutside(first, view === "month" ? last : addDays(weekLast, 7));
  const [outsideOff, onOutside] = useOutsideOff();
  const dropped = useCalendarDrop();
  const outsideItems = useMemo(() => {
    const byId = new Map(outside.calendars.map((c) => [c.id, c]));
    return outside.events
      .filter((e) => !outsideOff.has(e.calendar))
      .map(
        (e): OutsideItem => ({
          id: e.calendar,
          uid: e.uid,
          title: e.title,
          calendar: byId.get(e.calendar)?.name ?? "Another calendar",
          read: byId.get(e.calendar)?.read ?? null,
          ...(e.where ? { where: e.where } : {}),
          event: { start: e.start, ...(e.end ? { end: e.end } : {}) },
        }),
      );
  }, [outside, outsideOff]);
  /* How the outside events the kept files name stand (#739): with them, `calendarDays` draws a kept
     file and the outside event it was kept from as one row, not two. A calendar turned off in Display
     hides its events, never a file kept from one. */
  const ties = useTies(list.events, outside);
  const withOutside = useMemo(() => ({ ...listing, outside: outsideItems, ties }), [listing, outsideItems, ties]);

  const shown = useMemo(() => new Set(CAL_KINDS.filter((k) => !hidden.has(k))), [hidden]);
  /* What these days hold is the range answer `GET /__board/calendar` gives (#740), worked out here by
     the same function over the listing this page already holds live — with what it has moved and not
     heard back about yet — and then drawn as these views have always drawn it (`itemsOfDays`). Every
     moment is placed in the zone the page shows, which is why `zone` is a dependency. */
  const answer = useMemo(
    () => calendarDays(withOutside, first, last, { today, weekStart, zone: currentZone() }),
    [withOutside, first, last, today, weekStart, zone],
  );
  const items = useMemo(() => itemsOfDays(answer, shown, first, last, inScope), [answer, shown, first, last, inScope]);
  /* A project's own marks (its milestones and target) are its note's: kept while the page shows that
     project, or every one, and the tag it is showing. */
  const keepProject = useCallback(
    (name: string) => (scoped === undefined || scoped === name) && tagMatches(tagFilter, list.tags[name]),
    [scoped, tagFilter, list.tags],
  );
  /* The plan beside a day or a week (#741): its week's side and what next week holds — the range
     answer's, from the same listing, so the header's count is `weekPlan`'s, as *This week* in Tasks is. */
  const plan = useMemo(
    () =>
      view === "month"
        ? null
        : calendarRange(withOutside, { range: "week", date: day }, { today, weekStart, zone: currentZone() }),
    [view, withOutside, day, today, weekStart, zone],
  );
  /* Everything on the page that can be in hand — an item, a project's date, a task of the side —
     by the word it wears in `data-dag-cal-hand`: what a drag and a key both read (#747). */
  const hands = useMemo(() => heldBy(items, answer.days, plan?.week ?? undefined), [items, answer, plan]);

  /* What a move has written, until the list says so too — or, `null`, what the list says. */
  const show = useCallback(
    (name: string, says: Says | null) =>
      setPending((had) => {
        const out = { ...had };
        if (says) out[name] = says;
        else delete out[name];
        return out;
      }),
    [],
  );
  /* Every move of an event, a task or a project: a key's and a drag's, one Undo each (#747). */
  const moves = useCalendarMoves({ weekStart, locked, show });
  /* A card's or a page's change of an occurrence asks the same question, and a refusal to say (#745). */
  const question = useCardScope(show);
  const askScope = question.ask;

  const open = useCallback((name: string) => onOpen(name), [onOpen]);

  /* The item menu: where the pointer or the keyboard asked for it, and what it is about. The
     element that asked keeps the focus to come back to — a keyboard's menu that closed onto nothing
     would leave the page's next Tab starting from the top. */
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const askedBy = useRef<HTMLElement | null>(null);
  const openMenu = useCallback<AskMenu>((item, at, source) => {
    askedBy.current = source;
    const hand = source?.closest<HTMLElement>("[data-dag-cal-hand]")?.dataset.dagCalHand ?? itemHand(item);
    setMenu({ item, at, hand });
  }, []);
  const closeMenu = useCallback((back: boolean) => {
    setMenu(null);
    const source = askedBy.current;
    askedBy.current = null;
    if (back && source?.isConnected) source.focus();
  }, []);
  /* Keeping an outside event, and following one that moved (#739): what was refused is said, in the
     server's words; what landed is drawn when the list says so. */
  const [keptSaid, setKeptSaid] = useState<string | null>(null);
  const keep = useCallback(async (item: CalItem) => {
    const from = item.outside;
    if (!from?.id || !from.uid || !item.event) return;
    const got = await keepOutside(from.id, from.uid, item.event.start);
    if ("error" in got) setKeptSaid(got.error);
  }, []);
  const follow = useCallback(
    async (name: string) => {
      const was = list.events[name];
      const refused = was ? await followOutside(name, was) : "The note is not an event any more.";
      if (refused) setKeptSaid(refused);
    },
    [list.events],
  );
  /* *Copy the link* (#745): the app's link to the file, by its id — the sidebar's row says the same. */
  const ids = list.ids;
  const copyLink = useCallback(
    async (name: string) => {
      const id = ids[name];
      if (!id || !(await copyText(appLink(id)))) setKeptSaid("The link could not be copied. Try again.");
    },
    [ids],
  );
  /* What a press on a thing opens (#745, C5.1): its card, beside it. */
  const cards = useCalendarCard(
    {
      list: listing,
      projects: projectSet,
      locked,
      onOpen,
      onKeep: (name) => void keep(name),
      onFollow: (name) => void follow(name),
      settle: show,
      ask: askScope,
      asking: question.asking !== null,
    },
    `${view}:${first}`,
  );
  /* A task's menu also says what its drags say (#747): *no day* and *next week*, each the answer the
     drag to that place gets, and offered only when it would move something. */
  const menuMoves = useMemo((): Partial<Record<"noday" | "nextweek", CalVerdict>> => {
    const held = menu ? hands.get(menu.hand) : undefined;
    if (!held || !taskIn(held)) return {};
    const ask = { now: { today, weekStart }, from: today };
    return {
      ...(held.is === "pick" && plan?.week ? { noday: calDrop(held, { at: "side", week: plan.week.week }, ask) } : {}),
      nextweek: calDrop(held, { at: "week", week: weekHolding(addDays(today, 7), weekStart) }, ask),
    };
  }, [menu, hands, plan, today, weekStart]);
  const pick = useCallback(
    (what: MenuAction) => {
      if (!menu) return;
      const name = menu.item.name;
      rememberOccurrence(name, menu.item.occurrence);
      /* The menu shuts before the action runs, as every menu here does — and only Duplicate leaves
         the item it was asked about on the glass to put the focus back on. */
      closeMenu(what === "duplicate");
      const moved = (to: "noday" | "nextweek") => {
        const verdict = menuMoves[to] ?? null;
        if (isMove(verdict)) moves.run(verdict, { at: menu.at });
      };
      const acts: Partial<Record<MenuAction, () => void>> = {
        open: () => onOpen(name),
        /* Behind this page, as a document tab (#264): the calendar stays where it was. */
        "new-tab": () => onOpen(name, "behind"),
        duplicate: () => onDuplicate(name),
        keep: () => void keep(menu.item),
        follow: () => void follow(name),
        "copy-link": () => void copyLink(name),
        noday: () => moved("noday"),
        nextweek: () => moved("nextweek"),
      };
      if (what.startsWith("turn-")) void turnFile(name, what.slice("turn-".length) as TurnKind);
      else (acts[what] ?? (() => onTrash(name)))();
    },
    [menu, closeMenu, onOpen, onDuplicate, onTrash, keep, follow, copyLink, menuMoves, moves],
  );

  const main = useRef<HTMLElement>(null);
  /* A new event is made as a row to type in (#746): in the project the page is showing — its `project:`
     line (#719) — beside the project's note, with the tag it is showing, so it stays in view. */
  const home = useMemo(
    () => ({ ...eventHome(scoped, list.titles), ...(tagFilter.kind === "tag" ? { tags: [tagFilter.name] } : {}) }),
    [scoped, list.titles, tagFilter],
  );
  const listed = useCallback((name: string) => name in list.events, [list.events]);
  const adding = useEventRow({ main, locked, today, anchor: day, first, last, view, home, listed });
  const { open: openRow } = adding.rows;
  const ask = useCallback((start: string, end: string | null) => openRow(start, end ?? start), [openRow]);

  /* What a month and a week or a day are all drawn with. */
  const drawn = {
    today,
    items,
    onOpen: open,
    onMenu: openMenu,
    onAsk: ask,
    onDay: (d: string) => onGo({ view: "day", day: d }),
  };
  const held = heldBack(hidden, outside.calendars.filter((c) => outsideOff.has(c.id)).length, scope, tagFilter);
  const now = useMemo(() => ({ today, weekStart }), [today, weekStart]);
  const layout = layoutDrawn(view, layouts);
  const kept = keptOf(shown, inScope, scoped, tagFilter, list);
  const hours = hoursOf(layout, { view, phone, day, first, last }, answer, kept);
  const projectOf = useProjectOf(list.joins, owners, projects);
  const planProps =
    plan?.week && plan.next
      ? { side: plan.week, next: plan.next, now, inScope, onOpen: open, onMenu: openMenu, onGo, onTasks, picked: hours?.picked }
      : null;
  /* What a task's keys act on (#747): its row as Tasks holds it, with Tasks' own writes and menus. */
  const { allRows, byName } = useTaskRows(listing, taskWrites, tagFilter);
  const selection = useRowSelection(allRows, NO_WALK, byName, locked);
  const pickers = useTaskPickers(taskWrites);
  const [taskMenu, setTaskMenu] = useState<PropertyMenu | null>(null);
  const menuFor = useMemo(() => propertyMenus(locked, setTaskMenu), [locked]);
  const sideNow = plan?.week ? { week: plan.week.week, first: plan.week.first } : undefined;
  useCalendarKeys({
    main,
    view,
    day,
    first,
    last,
    layout,
    now,
    held: hands,
    locked,
    side: sideNow,
    onGo,
    onLayout,
    moves,
    byName,
    writes: taskWrites,
    menuFor,
  });
  useCalendarDrag(main, {
    held: hands,
    now,
    locked,
    sideWeek: sideNow?.week,
    run: (_held, move, how) => moves.run(move, how),
  });
  /* A task's state mark finishes it where it is drawn, and opens nothing (#747). */
  const finishing = (e: ReactMouseEvent) => {
    const mark = (e.target as Element).closest("[data-dag-cal-finish]");
    if (!mark) return;
    e.preventDefault();
    e.stopPropagation();
    const hand = mark.closest<HTMLElement>("[data-dag-cal-hand]")?.dataset.dagCalHand;
    const held = hand ? hands.get(hand) : undefined;
    const row = held && taskIn(held) ? byName.get(taskIn(held)!.name) : undefined;
    if (!row) return;
    if (locked) return void refuseLocked();
    finishOrReopen(taskWrites, [row]);
  };

  return (
    <>
      {header({
        where: {
          label: rangeWords(view, day, first, last, today.slice(0, 4)),
          node: (
            <RangePlace
              view={view}
              day={day}
              first={first}
              last={last}
              today={today}
              weekStart={weekStart}
              phone={phone}
              onGo={onGo}
            />
          ),
        },
        views: phone ? (
          <span className="dag-calendar__phone-views">
            <RangeSwitch view={view} phone onGo={onGo} />
            <TodayButton onGo={onGo} />
            {planProps ? <PlanSheet {...planProps} /> : null}
          </span>
        ) : (
          <RangeSwitch view={view} phone={false} onGo={onGo} />
        ),
        /* How the week is going gives way first: into Display, the header's second step. */
        others: planProps && !phone ? <WeekGoing side={planProps.side} now={now} /> : undefined,
        display: (folded) => (
          <DisplayPopover
            folded={folded}
            held={held}
            hook={{ button: "data-dag-calendar-show", card: "data-dag-calendar-show-menu" }}
          >
            <CalendarDisplay
              layouts={layouts}
              onLayout={onLayout}
              hidden={hidden}
              onHidden={onHidden}
              calendars={outside.calendars}
              outsideOff={outsideOff}
              onOutside={onOutside}
              projects={projects}
              scope={scope}
              onScope={onScope}
              list={list}
              tagFilter={tagFilter}
              onTagFilter={(next) => onTagFilter?.(next)}
              kindMark={(k) => <KindMark kind={k} />}
            />
          </DisplayPopover>
        ),
        action: {
          label: "New event",
          verb: "New",
          render: (words) => (
            <Button
              variant="primary"
              size="sm"
              className="dag-calendar__make"
              data-dag-calendar-make=""
              data-dag-readonly-blocked={locked ? "" : undefined}
              title={locked ? LOCK_HINT : undefined}
              onClick={adding.openInHand}
            >
              <Plus size={14} strokeWidth={2} aria-hidden="true" />
              {words}
            </Button>
          ),
        },
      })}
      <CardPress.Provider value={cards.press}>
        <EventRowsProvider value={adding.rows}>
          <main
            ref={main}
            {...adding.held}
            className="dag-calendar"
            data-dag-calendar={view}
            data-dag-calendar-first={first}
            data-dag-calendar-last={last}
            data-dag-calendar-drawn={layout}
            onDragOver={dropped.onDragOver}
            onDrop={dropped.onDrop}
            onClickCapture={finishing}
          >
            <Stale calendars={outside.calendars} />
            <Dropped said={dropped.said} />
            {!list.loaded && failed ? (
              /* Days that say *Nothing yet* when the listing was never read read as an empty vault (#851). */
              <ListNotRead title="Can't read your calendar" data={{ "data-dag-calendar-failed": "" }} />
            ) : view === "month" ? (
              <MonthRange
                phone={phone}
                first={first}
                last={last}
                day={day}
                now={now}
                answer={answer}
                today={today}
                items={items}
                keepProject={keepProject}
                onOpen={open}
                onMenu={openMenu}
                onAsk={ask}
                pull={locked ? undefined : "ends"}
                onGo={onGo}
              />
            ) : (
              <WeekOrDay
                view={view}
                side={phone ? null : planProps}
                hours={hours}
                list={{ days: answer.days, ask: { ...kept, today, now: minute, projectOf } }}
                onShow={(d) => onGo({ day: d })}
                pull={locked ? undefined : "ends"}
                {...drawn}
              />
            )}
            {menu ? (
              <ItemMenu
                menu={menu}
                locked={locked}
                extra={(["noday", "nextweek"] as const).filter((w) => isMove(menuMoves[w] ?? null))}
                onPick={pick}
                onClose={() => closeMenu(true)}
              />
            ) : null}
            <TaskLayers
              quiet
              list={listing}
              writes={taskWrites}
              byName={byName}
              projects={projects}
              selection={selection}
              bulk={false}
              menu={taskMenu}
              menuRows={(m) =>
                propertyRows(m, { writes: taskWrites, projects, relate: pickers.relate, pickDate: pickers.pickDate })
              }
              menuLabel={propertyLabel}
              onMenuClose={() => setTaskMenu(null)}
              pickers={pickers}
              menuFor={menuFor}
              dialog={null}
              onMade={() => undefined}
            />
            <ScopeAsk moves={moves} />
            <CardScopeAsk question={question} />
            {cards.element}
            <CalendarSaid moves={moves} />
            {keptSaid ? (
              <Toast
                icon={AlertCircle}
                tone="danger"
                role="alert"
                data-dag-calendar-kept-refused=""
                title={keptSaid}
                timeout={8000}
                onTimeout={() => setKeptSaid(null)}
                onDismiss={() => setKeptSaid(null)}
              >
                {keptSaid}
              </Toast>
            ) : null}
          </main>
        </EventRowsProvider>
      </CardPress.Provider>
    </>
  );
}

/** What Hours' strip and a day's side keep of the answer: what Display shows, and its project and tag. */
function keptOf(
  shown: ReadonlySet<CalKind>,
  inScope: (name: string) => boolean,
  scoped: string | null | undefined,
  tagFilter: TagFilter,
  list: BoardTree,
): Kept {
  return {
    shown,
    inScope,
    /* A project's own marks are its note's: kept while the page shows that project, or every one. */
    project: (name) => (scoped === undefined || scoped === name) && tagMatches(tagFilter, list.tags[name]),
  };
}

/** What a range in Hours draws (#743). */
interface HoursRange {
  /** The days drawn: the range's — or, a week on a phone, the one being looked at, since seven columns of hours do not fit. */
  days: string[];
  /** A week on a phone: all its days, to pick which is drawn. */
  pick?: string[];
  holds: DaysAnswer["days"];
  kept: Kept;
  /** One day drawn: what its side adds, so the page is only time (C4.0). */
  picked?: Picked;
}

/** The layout a range is drawn in (#743): a month has the one, and none to say. */
const layoutDrawn = (view: CalView, layouts: Readonly<Record<LayoutRange, CalLayout>>): CalLayout | undefined =>
  view === "month" ? undefined : layouts[view];

/** What a range drawn in Hours draws; null for one drawn any other way. */
function hoursOf(
  layout: CalLayout | undefined,
  at: { view: CalView; phone: boolean; day: string; first: string; last: string },
  answer: DaysAnswer,
  kept: Kept,
): HoursRange | null {
  if (layout !== "hours") return null;
  const week = at.view === "week";
  const days = !week || at.phone ? [at.day] : daysFrom(at.first, at.last);
  const one = days.length === 1 ? answer.days.find((d) => d.day === days[0]) : undefined;
  return {
    days,
    ...(week && at.phone ? { pick: daysFrom(at.first, at.last) } : {}),
    holds: answer.days,
    kept,
    ...(one ? { picked: pickedOn(one, kept) } : {}),
  };
}

/** The title of the project a note is in, when it is in one: a list says it beside a task (#742). */
function useProjectOf(
  joins: BoardTree["joins"],
  owners: ReturnType<typeof useProjects>["owners"],
  projects: ReturnType<typeof useProjects>["choices"],
): ListAsk["projectOf"] {
  return useCallback(
    (name: string) => {
      const project = memberOf(joins[name], owners);
      return project ? projects.find((p) => p.name === project)?.title : undefined;
    },
    [joins, owners, projects],
  );
}

/**
 * A week or a day, with the plan at its side — on a phone the side is a sheet from the header — in the
 * layout it has: the hours (#743), or a list of what each day holds (#742).
 */
function WeekOrDay({
  view,
  side,
  hours,
  list,
  today,
  items,
  onOpen,
  onMenu,
  onAsk,
  onDay,
  onShow,
  pull,
}: Grid & {
  view: "week" | "day";
  side: Parameters<typeof PlanSide>[0] | null;
  hours: HoursRange | null;
  /** The days as the range answer holds them, and what they are listed against. */
  list: { days: DaysAnswer["days"]; ask: ListAsk };
  onAsk(start: string, end: string | null): void;
  onDay(day: string): void;
  /** Another day of a week in hours on a phone, which stays the week. */
  onShow(day: string): void;
}) {
  return (
    <div className="dag-calendar__body">
      {side ? <PlanSide {...side} /> : null}
      {hours ? (
        <CalendarHours
          days={hours.days}
          pick={hours.pick ? { days: hours.pick, onShow } : undefined}
          today={today}
          holds={hours.holds}
          items={items}
          kept={hours.kept}
          draw={(p: HoursItem) => <ItemLink {...p} pull={pull && (p.lines ? "foot" : "ends")} onOpen={onOpen} onMenu={onMenu} />}
          onOpen={onOpen}
          onDay={onDay}
        />
      ) : (
        <CalendarList
          key={view}
          view={view}
          days={list.days}
          ask={list.ask}
          onOpen={onOpen}
          onMenu={onMenu}
          onAsk={onAsk}
          onDay={onDay}
        />
      )}
    </div>
  );
}

/** Whether a dropped file is a calendar file, by its type or its name. */
const isCalendarFile = (f: File): boolean => f.type === "text/calendar" || /\.ics$/i.test(f.name);

/**
 * A calendar file dropped on the calendar is read the same way an address is, once (#738, C2.0): it
 * becomes another calendar, named what it calls itself or after the file, listed in Settings. Any
 * other drop is left alone. What it says is a line under the header, the server's words on a refusal.
 */
/** What a calendar file dropped on the calendar came to: added, or the server's refusal. */
function Dropped({ said }: { said: string | null }) {
  if (!said) return null;
  return (
    <p className="dag-calendar__stale dag-voice-fact" data-dag-cal-dropped="" role="status">
      {said}
    </p>
  );
}

function useCalendarDrop() {
  const [said, setSaid] = useState<string | null>(null);
  const onDragOver = useCallback((e: ReactDragEvent<HTMLElement>) => {
    if (e.dataTransfer.types.includes("Files")) e.preventDefault();
  }, []);
  const onDrop = useCallback((e: ReactDragEvent<HTMLElement>) => {
    const files = Array.from(e.dataTransfer.files).filter(isCalendarFile);
    if (!files.length) return;
    e.preventDefault();
    void (async () => {
      for (const f of files) {
        const text = await f.text();
        const name = /^X-WR-CALNAME:/im.test(text) ? "" : f.name.replace(/\.ics$/i, "");
        const got = await addCalendar({ name, text }).then(
          (c) => `Added ${c.name}, read once from the file. Settings lists it under Other calendars.`,
          (err: Error) => `${err.message} Nothing was added.`,
        );
        setSaid(got);
      }
    })();
  }, []);
  return { said, onDragOver, onDrop };
}

/**
 * A line for each other calendar whose last read failed: its last copy is what is drawn, and it says
 * when that was read (#738). Nothing when every calendar read.
 */
function Stale({ calendars }: { calendars: readonly OutsideCalendar[] }) {
  const stale = calendars.filter((c) => c.problem && c.read);
  if (!stale.length) return null;
  return (
    <p className="dag-calendar__stale dag-voice-fact" data-dag-cal-stale="" role="status">
      {stale.map((c) => (
        <span key={c.id} data-dag-cal-stale-calendar={c.id}>
          {c.name} could not be read just now ({PROBLEM_WORDS[c.problem!]}): showing the copy read {momentWords(c.read!)}.
        </span>
      ))}
    </p>
  );
}

/**
 * The time here, moved on each minute while the page is open: today turns at midnight, and an event
 * in a list goes quiet once it is over (#742).
 */
function useMinute(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

/** Each kind's mark: a clock for an event, a page for a note, and a task's own status. */
function KindMark({ kind, item }: { kind: CalKind; item?: CalItem }) {
  if (kind === "task") {
    const glyph = <TaskGlyph state={item?.task?.state ?? "todo"} size={12} />;
    /* On an item, the mark is the press that finishes the task (#747); `Ctrl/⌘ Enter` is its key. */
    return item ? (
      <span className="dag-calendar__finish" data-dag-cal-finish="" title={isFinished(item.task) ? "Reopen" : "Finish"}>
        {glyph}
      </span>
    ) : (
      glyph
    );
  }
  const Icon = kind === "event" ? CalendarClock : FileText;
  return <Icon size={12} strokeWidth={2} aria-hidden="true" className="dag-calendar__mark" />;
}

/** A kept event's mark after its title (#739): said when its outside event moved or is gone, and nothing when they agree. */
function KeptMark({ item }: { item: CalItem }) {
  const kept = item.kept;
  if (!kept || kept.state === "same") return null;
  return (
    <span className="dag-calendar__kept" data-dag-cal-kept-said="">
      {kept.state === "moved" ? "Moved" : `Gone from ${kept.calendar}`}
    </span>
  );
}

/**
 * Where an event is (#735), as written, after its title. The item is a link to its note, so a place
 * that is a link opens from the event's own page; here it is its words.
 */
function ItemPlace({ item }: { item: CalItem }) {
  const where = item.event?.where;
  return where ? (
    <span className="dag-calendar__place" data-dag-cal-place="">
      {where}
    </span>
  ) : null;
}

/** Which ends of an item a pointer pulls: both in a month, the foot of a block in Hours. */
type Pull = "ends" | "foot";

/** What every item on the calendar is drawn with. */
interface ItemProps {
  item: CalItem;
  style?: CSSProperties;
  before?: boolean;
  after?: boolean;
  /** A block of Hours in a week, whose column has no room for its place: it is left out. */
  short?: boolean;
  /** An event that is over, drawn quiet: in Hours (#743) and in a month (#744). */
  over?: boolean;
  /** A mark, drawn outlined: in Hours' strip, and a task's date in a month. */
  mark?: boolean;
  /** The word before its title, for a mark: what kind of mark it is. */
  lead?: ReactNode;
  /** A block in Hours: the lines nothing covers (`--lines`), over which its words run on as one text. */
  lines?: number;
  /** Without its kind's mark: a month tells a thing by its shape, its time and its word. */
  bare?: boolean;
  /**
   * Which ends it can be pulled by, when it can be moved at all: `ends` its start and its end, in a
   * month; `foot` its end, a block of Hours'. Absent while the page is read only (#747).
   */
  pull?: Pull;
  onOpen(name: string): void;
  /** The item's menu, at the pointer or under it. Absent where there is none to offer. */
  onMenu?: AskMenu;
}

/** How an item is drawn, said on it for the stylesheet: a file's and another calendar's alike. */
const drawnAs = ({ item, before, after, over, mark, lines }: ItemProps) => ({
  "data-before": before ? "" : undefined,
  "data-after": after ? "" : undefined,
  "data-over": over ? "" : undefined,
  "data-mark": mark ? "" : undefined,
  "data-all-day": item.kind === "event" && item.allDay ? "" : undefined,
  "data-one-line": lines === 1 ? "" : undefined,
});

/** One thing on the calendar: a file's, as a link to it, or another calendar's, which is no file. */
function ItemLink(props: ItemProps) {
  const { item } = props;
  if (item.outside) return <OutsideLink {...props} from={item.outside} />;
  return <FileLink {...props} />;
}

/**
 * One thing on the calendar that is a file, as a link to its note: its mark, a timed event's hour,
 * and its title. The press is stopped, so it is never the start of a range somebody meant to draw. A
 * right-click, and `shift+F10` or the context-menu key on its focus, ask the page for its menu.
 *
 * It says what it is in `data-dag-cal-hand`, which is all a drag (`useCalendarDrag.ts`) and a key
 * (`useCalendarKeys.ts`) need to find it; a task's state mark is its own `data-dag-cal-finish`, a
 * press that finishes it (#747). Its ends, to pull, are drawn only where the page can pull them.
 */
function FileLink(props: ItemProps) {
  const { item, style, before, after, short, lead, lines, bare, pull, onOpen, onMenu } = props;
  const canMove = !!pull && movable(item);
  /* A day's pick has no ends: it is on one day. */
  const ends = canMove && item.as !== "day";
  const time = item.at && !item.allDay ? clock(item.at.start) : null;
  const said = itemWords(item);
  const card = useCardOpener({ kind: "item", item });
  const opening = openingClick(item.name, onOpen, card.open);
  return (
    <a
      href={hrefOf(item.name)}
      className="dag-calendar__item"
      {...card.hooks}
      data-dag-cal-item={item.name}
      data-dag-cal-hand={itemHand(item)}
      data-dag-cal-first={item.first}
      data-dag-cal-last={item.last}
      data-dag-cal-occurrence={item.occurrence}
      data-kind={item.kind}
      data-dag-cal-as={item.as}
      data-dag-cal-kept={item.kept?.state}
      data-done={isFinished(item.task) ? "" : undefined}
      {...drawnAs(props)}
      data-movable={canMove ? "" : undefined}
      style={style}
      title={canMove ? `${item.title} — ${said}. Drag to move it${ends ? ", or pull an end" : ""}.` : `${item.title} — ${said}`}
      /* A link the browser would otherwise drag as a URL, which ends the pointer's gesture. */
      draggable={canMove ? false : undefined}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={opening.onClick}
      onAuxClick={opening.onAuxClick}
      {...menuAsked(item, onMenu)}
    >
      <Words lines={lines}>
        {bare ? null : <KindMark kind={item.kind} item={item} />}
        {lead}
        <ItemTime time={time} lines={lines} />
        <span className="dag-calendar__name">{item.title}</span>
        {item.occurrence ? <Repeat className="dag-calendar__repeat" size={12} strokeWidth={2} aria-hidden="true" /> : null}
        <KeptMark item={item} />
        {short ? null : <ItemPlace item={item} />}
      </Words>
      {/* Its ends, to pull — not an end that is off the page or cut at midnight, which is not where
          it ends; in Hours, the foot of the block, which is its end. */}
      {ends && pull === "ends" && !before ? (
        <span className="dag-calendar__edge" data-dag-cal-edge="start" aria-hidden="true" />
      ) : null}
      {ends && pull === "ends" && !after ? (
        <span className="dag-calendar__edge" data-dag-cal-edge="end" aria-hidden="true" />
      ) : null}
      {ends && pull === "foot" && !after ? (
        <span className="dag-calendar__foot" data-dag-cal-edge="end" aria-hidden="true" />
      ) : null}
    </a>
  );
}

/**
 * An event from another calendar (#738): drawn where a vault event would be, told apart by its shape —
 * a dashed outline, slate words, no fill (C6.0). It is not a link, because it is no file; it is not
 * picked up, because it is not this app's to move. A press opens its card (#745) and its menu has
 * one row, *Keep in the vault* (#739), which makes it a note of its own drawn in its place. Its words say which calendar it is from and
 * when that was read. **Everything it says is text**: the title and the place are a stranger's, and
 * React draws them as text, nothing more.
 */
function OutsideLink(props: ItemProps & { from: NonNullable<CalItem["outside"]> }) {
  const { item, from, style, short, lead, lines, bare, onMenu } = props;
  const time = item.at && !item.allDay ? clock(item.at.start) : null;
  const words = outsideWords(item, from);
  const card = useCardOpener({ kind: "item", item });
  return (
    <span
      className="dag-calendar__item"
      {...card.hooks}
      data-dag-cal-item={item.name}
      data-dag-cal-hand={itemHand(item)}
      data-dag-cal-first={item.first}
      data-dag-cal-last={item.last}
      data-kind="event"
      data-outside=""
      {...drawnAs(props)}
      style={style}
      title={words}
      aria-label={words}
      role="button"
      /* A keyboard reaches it, and `Enter` opens its card: which calendar it is from, and *Keep in the vault*. */
      tabIndex={0}
      /* Never the start of a range somebody meant to draw, nor of a drag. */
      onPointerDown={(e) => e.stopPropagation()}
      {...cardButton(card.open, menuAsked(item, onMenu))}
    >
      <Words lines={lines}>
        {bare ? null : <KindMark kind="event" item={item} />}
        {lead}
        <ItemTime time={time} lines={lines} />
        <span className="dag-calendar__name">{item.title}</span>
        {short ? null : <ItemPlace item={item} />}
      </Words>
    </span>
  );
}

/**
 * A timed item's hour. In a block of Hours a space follows it, so a name that does not fit beside it
 * goes to the next line whole.
 */
function ItemTime({ time, lines }: { time: string | null; lines?: number }) {
  if (!time) return null;
  return (
    <>
      <span className="dag-calendar__time">{time}</span>
      {lines ? " " : null}
    </>
  );
}

/** An item's words: as they are, or — in a block of Hours — as one text clamped to its lines. */
function Words({ lines, children }: { lines?: number; children: ReactNode }) {
  return lines ? <span className="dag-cal-hrs__words">{children}</span> : children;
}

/** What right-clicking a calendar item offers: open it here or in a tab, copy it, or trash it. */
const MENU_ROWS: { what: MenuAction; label: string; icon: LucideIcon; changes?: boolean; danger?: boolean }[] = [
  { what: "open", label: "Open", icon: ArrowUpRight },
  { what: "new-tab", label: "Open in new tab", icon: ExternalLink },
  { what: "duplicate", label: "Duplicate", icon: Copy, changes: true },
  { what: "trash", label: "Move to trash", icon: Trash2, changes: true, danger: true },
];

/** What a task's menu adds (#747): where a drag onto the side, or onto *Next week*, would put it. */
const TASK_ROWS: Record<"noday" | "nextweek", (typeof MENU_ROWS)[number]> = {
  noday: { what: "noday", label: "Put back with no day", icon: Undo2, changes: true },
  nextweek: { what: "nextweek", label: "Plan for next week", icon: CalendarArrowDown, changes: true },
};

/**
 * An event's menu (#745, C5.0): *Open*, *Open in a new tab*, *Duplicate*, *Turn into* a note, a task
 * or a project, *Copy the link* and *Move to trash*. A task's and a note's is the shorter one above:
 * a task's menu is its own (T6.0).
 */
const EVENT_ROWS: typeof MENU_ROWS = [
  { what: "open", label: "Open", icon: ArrowUpRight },
  { what: "new-tab", label: "Open in a new tab", icon: ExternalLink },
  { what: "duplicate", label: "Duplicate", icon: Copy, changes: true },
  ...turnsFrom("event").map((to) => ({
    what: `turn-${to}` as MenuAction,
    label: turnLabel(to),
    icon: TURN_ICON[to],
    changes: true,
  })),
  { what: "copy-link", label: "Copy the link", icon: LinkIcon },
  { what: "trash", label: "Move to trash", icon: Trash2, changes: true, danger: true },
];

/**
 * The rows an item's menu offers (#739): an outside event's one, *Keep in the vault*; a kept event's
 * offer to follow its outside event when that moved, before the rest; an event's, its own; every
 * other item's, the shorter.
 */
function rowsFor(item: CalItem): typeof MENU_ROWS {
  if (item.outside) return [{ what: "keep", label: "Keep in the vault", icon: FileDown, changes: true }];
  const rows = item.kind === "event" ? EVENT_ROWS : MENU_ROWS;
  if (item.kept?.state === "moved")
    return [{ what: "follow", label: "Move to its new time", icon: CalendarClock, changes: true }, ...rows];
  return rows;
}

const ICON = { size: 16, strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** `onClose` on a press anywhere outside `ref`'s element — a menu's or a card's way of being left. */
function usePressOutside(ref: RefObject<HTMLElement | null>, onClose: () => void): void {
  useEffect(() => {
    /* A press in a menu or a month opened from inside — both portalled to `<body>` — is inside. */
    const away = (e: PointerEvent) =>
      void (
        ref.current?.contains(e.target as Node) ||
        (e.target as Element).closest?.(".dag-tasks-menu, .dag-datepick") ||
        onClose()
      );
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [ref, onClose]);
}

/**
 * A calendar menu at a point on the glass: **the sidebar's menu control** — `role="menu"`, rows of
 * `dag-more__item` walked by the arrow keys, a `card` surface on the popover layer, a press
 * elsewhere, Escape or Tab shutting it. An item's menu and the question a moved occurrence asks are
 * both this, with their own rows.
 */
function MenuCard({
  at,
  label,
  hook,
  onClose,
  children,
}: {
  at: At;
  label: string;
  /** The data attribute the card wears: what it is, for the suite. */
  hook: string;
  onClose(): void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  /* Kept inside the window (`menuWithin`), its first row taking the focus. */
  const [pos, setPos] = useState(at);
  useLayoutEffect(() => {
    const box = ref.current?.getBoundingClientRect();
    if (box) setPos(menuWithin(at, box, { width: innerWidth, height: innerHeight }));
    ref.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
  }, [at]);
  usePressOutside(ref, onClose);

  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      return onClose();
    }
    /* Tab leaves the menu, as it does the column's row menu: a menu is entered and left by Escape,
       and Tab would otherwise land nowhere once its row is gone. */
    if (e.key === "Tab") {
      e.preventDefault();
      return onClose();
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const rows = Array.from(ref.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? []);
    const now = rows.indexOf(document.activeElement as HTMLElement);
    e.preventDefault();
    rows[(now + (e.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length]?.focus();
  };

  return (
    <div
      ref={ref}
      className="dag-cal-menu"
      {...{ [hook]: "" }}
      role="menu"
      aria-label={label}
      style={{ left: pos.x, top: pos.y }}
      onKeyDown={onKey}
    >
      {children}
    </div>
  );
}

/**
 * An item's menu — its right-click, the context-menu key or `shift+F10` — at the point that asked
 * for it, or under the item when the keyboard did. Read only, the two rows that change a file give
 * way to the lock's sentence, as a row's menu in the column does.
 */
function ItemMenu({
  menu,
  locked = false,
  extra = [],
  onPick,
  onClose,
}: {
  menu: OpenMenu;
  /** Read only: what only reads a file is left, and the menu says why the rest is not. */
  locked?: boolean;
  /** A task's rows for what its drags do (#747): offered only when they would move it. */
  extra?: readonly ("noday" | "nextweek")[];
  onPick(what: MenuAction): void;
  onClose(): void;
}) {
  return (
    <MenuCard at={menu.at} label={`${menu.item.title}: actions`} hook="data-dag-cal-menu" onClose={onClose}>
      {[...rowsFor(menu.item), ...extra.map((what) => TASK_ROWS[what])].map(({ what, label, icon: Icon, changes, danger }) =>
        locked && changes ? null : (
          <button
            key={what}
            type="button"
            role="menuitem"
            className={danger ? "dag-more__item dag-cal-menu__danger" : "dag-more__item"}
            data-dag-cal-menu-item={what}
            onClick={() => onPick(what)}
          >
            <Icon {...ICON} aria-hidden="true" />
            <span>{label}</span>
          </button>
        ),
      )}
      {locked ? <p className="dag-cal-menu__locked">Read only: unlock to change it.</p> : null}
    </MenuCard>
  );
}

/** The two answers, in the order a person reads them: the narrow one first. */
const SCOPE_ROWS: { what: Scope; label: string; icon: LucideIcon }[] = [
  { what: "this", label: "This one", icon: CalendarClock },
  { what: "all", label: "All", icon: Repeat },
];

/**
 * The question a moved occurrence of a series asks where it was let go (#736): *this one*, which
 * becomes a file of its own, or *all*, which moves the series. Escape, or a press elsewhere, puts it
 * back and writes nothing.
 */
function ScopeMenu({
  asking,
  onPick,
  onClose,
}: {
  asking: Pick<Asking, "item" | "at">;
  onPick(scope: Scope): void;
  onClose(): void;
}) {
  return (
    <MenuCard
      at={asking.at}
      label={`${asking.item.title} repeats: change this one or all?`}
      hook="data-dag-cal-scope"
      onClose={onClose}
    >
      <p className="dag-cal-menu__locked">{asking.item.title} repeats. Change:</p>
      {SCOPE_ROWS.map(({ what, label, icon: Icon }) => (
        <button
          key={what}
          type="button"
          role="menuitem"
          className="dag-more__item"
          data-dag-cal-scope-item={what}
          onClick={() => onPick(what)}
        >
          <Icon {...ICON} aria-hidden="true" />
          <span>{label}</span>
        </button>
      ))}
    </MenuCard>
  );
}

/**
 * What every grid of days is handed: today, the items, and what a click, a menu, a drawn range and a
 * drop do there.
 */
interface Grid {
  today: string;
  items: CalItem[];
  onOpen(name: string): void;
  onMenu: AskMenu;
  /** Absent while the app is locked, and with them the drags that make and move. */
  onAsk?(start: string, end: string | null): void;
  /** What an item can be pulled by, when the page is not read only: its two ends in a month. */
  pull?: Pull;
}

/* -- the month ------------------------------------------------------------------------------- */

/** What the Month range is handed: its days and the answer over them, the items, and what a press does. */
interface MonthRangeProps extends Grid {
  first: string;
  last: string;
  /** The day the range is around, whose month is the one drawn. */
  day: string;
  now: PlanNow;
  answer: DaysAnswer;
  /** Whether a project's own marks are in what Display shows. */
  keepProject(name: string): boolean;
  onGo(next: { view: CalView; day: string }): void;
}

/**
 * The Month range (#744): the grid, or on a phone the dots and the chosen day — `CalendarMonth.tsx`'s,
 * drawn from the range answer's weeks and what `monthThings` places, with this page's links.
 */
function MonthRange({ phone, ...p }: MonthRangeProps & { phone: boolean }) {
  const shared = {
    days: daysFrom(p.first, p.last),
    month: p.day.slice(0, 7),
    things: monthThings(p.items, p.answer.days, p.keepProject),
    weeks: p.answer.weeks,
    now: p.now,
    onOpen: p.onOpen,
    onDay: (day: string) => p.onGo({ view: "day", day }),
    onWeek: (day: string) => p.onGo({ view: "week", day }),
  };
  if (!phone) return <Month {...shared} onMenu={p.onMenu} onAsk={p.onAsk} pull={p.pull} />;
  return (
    <DotMonth
      {...shared}
      around={p.day}
      notes={p.items.filter((i) => i.kind === "note")}
      draw={(d: MonthItem) => <ItemLink {...d} bare={d.item.kind !== "note"} onOpen={p.onOpen} onMenu={p.onMenu} />}
    />
  );
}

/** The month's grid with the drag that makes an event over its days; what is moved is `useCalendarDrag`'s. */
function Month({
  onMenu,
  onAsk,
  pull,
  ...p
}: Omit<Parameters<typeof MonthGrid>[0], "gridRef" | "onPointerDown" | "draw"> & Pick<Grid, "onMenu" | "onAsk" | "pull">) {
  const grid = useRef<HTMLDivElement>(null);
  const drawRange = useDayRange(grid, (from, to) => onAsk?.(from, to === from ? null : to));
  return (
    <MonthGrid
      {...p}
      gridRef={grid}
      onPointerDown={onAsk ? drawRange : undefined}
      draw={(d) => <ItemLink {...d} bare pull={pull} onOpen={p.onOpen} onMenu={onMenu} />}
    />
  );
}
