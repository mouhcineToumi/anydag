import {
  AlertCircle,
  ArrowUpRight,
  CalendarClock,
  Copy,
  ExternalLink,
  FileDown,
  FileText,
  Lock,
  Plus,
  Repeat,
  Sun,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type DragEvent as ReactDragEvent,
  type ReactNode,
  type RefObject,
} from "react";

import { assertNever, blankEventText, createNote, setEvent, setOccurrence, setTask, type BoardTree } from "@/board/useBoard";
import {
  CAL_KINDS,
  DAY_MINUTES,
  addDays,
  blocks,
  calendarDate,
  clock,
  clockOf,
  daysBetween,
  daysFrom,
  fieldsOf,
  lanes,
  minutesAt,
  momentAt,
  momentWords,
  placeEvent,
  rangeOf,
  rangeWords,
  asAllDay,
  asTimed,
  placeTask,
  shiftEvent,
  shiftTask,
  snapMinute,
  taskEdge,
  withEdge,
  withAllDay,
  withEnd,
  withStart,
  repeatWords,
  whenWords,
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
import { menuKey, menuWithin } from "@/calendar/menu";
import { useLayouts, useOutsideOff, useZone } from "@/calendar/usePrefs";
import { dayOf, momentOf, timeOf, type NoteEvent } from "@/note/event";
import type { PlanNow } from "@/note/plan";
import { seriesMoved } from "@/note/series";
import { currentZone, wallOf, zoneName } from "@/note/zone";
import { folderOf, memberOf, withJoin } from "@/note/project";
import { finished, titleStem, type Task, type TaskChange } from "@/note/task";
import { LOCK_HINT, refuseLocked, setLocked } from "@/settings/lock";
import { withVault } from "@/vault/current";

import { startDrag } from "./pointerDrag";
import { TaskGlyph } from "./TaskGlyph";
import { Button, Switch } from "./controls";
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
import { DisplayPopover } from "./HeaderPopover";
import type { PageHeader } from "./Toolbar";
import type { ProjectFilter } from "./projectFilter";
import { tagMatches, type TagFilter } from "./tagFilter";
import { useProjects } from "./taskMenus";
import { middle, type NewTab } from "./tabs/intent";
import { Toast } from "./Toast";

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
 * **A drag on empty time makes an event**: in the hour grid a time, snapped to a quarter of an hour;
 * in the all-day row or a month's cell, days. The drag paints a ghost and nothing else, and a card
 * at the pointer then asks for its details — title, start and end, all day, description — with the
 * title ready to type, so Enter makes it.
 *
 * **A drag on an event or a task moves it**, keeping how long it is: by days in a month and
 * the all-day row, by quarter hours and days in the hour grid. A press that does not move is still a
 * click that opens it. A note does not move — its day is the store's, the day it was made, and no
 * line of its file says it. Escape during the drag puts it back; a finger scrolls, as it always did.
 *
 * **The frame is `CalendarFrame.tsx`'s** (#741): the range in the header with its arrows and Today,
 * how the week is going, Day, Week and Month, Display, and the plan's side beside a day or a week.
 *
 * **A week and a day are drawn in the layout Display says** (#743): *Hours* is `CalendarHours.tsx`'s,
 * the hours the range needs fitted to the window; *List* is, until #742 draws it, the all-day row over
 * an hour grid of the whole day below, with its drags.
 *
 * **The month is `CalendarMonth.tsx`'s** (#744): days hold what is fixed and each week begins with what
 * it holds; this file hands it its links, menu and drags (`Month`).
 */

/** How many lanes a week's all-day row shows before it says how many more. */
const ALLDAY_LANES = 3;
/** A drag in the hour grid lands on quarters of an hour; a click makes an hour on the half hour. */
const SNAP = 15;
const CLICK = 30;
/** Under this many minutes a block has room for one line, so its time and title share it. */
const SHORT_BLOCK = 45;
/** Where the hour grid opens, scrolled to: a working morning rather than midnight. */
const FIRST_HOUR = 7.5;

/* Days are calendar squares (`calendarDate`), read in UTC whatever zone the page shows times in. */
const WEEKDAY = new Intl.DateTimeFormat("en", { weekday: "short", timeZone: "UTC" });

/** Where a click on an item goes: its note, in this tab's workspace, as a link a modifier can open in a tab. */
const hrefOf = (name: string) => withVault(`?note=${encodeURIComponent(name)}`);

/** What an item moved by this page is now, until the list says so too. */
interface Moved {
  task?: Task;
  event?: NoteEvent;
}
const sameTask = (a: Task | undefined, b: Task): boolean => !!a && a.state === b.state && a.due === b.due && a.start === b.start;
/** A task that is done or cancelled: drawn struck through. */
const isFinished = (task: Task | undefined): boolean => task !== undefined && finished(task.state);
const sameEvent = (a: NoteEvent | undefined, b: NoteEvent | undefined): boolean =>
  !!a && !!b && a.start === b.start && a.end === b.end;

/**
 * Whether an item moves when it is dragged: an event or a task's dates — never a note, whose day is
 * the store's, nor an event from another calendar, which is not this app's to change, nor a task's
 * pick for a day (#720), which is set where it is planned.
 */
const movable = (item: CalItem): boolean =>
  (item.kind === "event" && !item.outside && !tiedHere(item)) || (item.kind === "task" && item.as !== "day");

/**
 * Whether an item is a kept file whose outside event is there (#739): its time is that calendar's, so
 * it is not dragged here — when that event moves, the row offers to follow it instead.
 */
const tiedHere = (item: CalItem): boolean => item.kept !== undefined && item.kept.state !== "gone";

/** Which end of a bar or a block a press was on: its start (left, or top) or its end (right, or bottom). */
type Edge = "start" | "end";

/**
 * How a bar or a block is picked up: the press, what to call once it has become a drag — so the
 * click the release would send does not also open what was only being moved — and, when the press
 * was on one of its ends, which. `axis` says which way that end runs, so the cursor during a pull
 * follows the item rather than the cell it sits in.
 */
type Grab = (item: CalItem, e: ReactPointerEvent<HTMLElement>, dragged: () => void, edge?: Edge, axis?: "x" | "y") => void;

/** Open an item's menu at a point on the glass, having been asked by that item. */
type AskMenu = (item: CalItem, at: { x: number; y: number }, source: HTMLElement) => void;

/** What a right-click on a calendar item offers. */
type MenuAction = "open" | "new-tab" | "duplicate" | "trash" | "keep" | "follow";

/** An item's menu, open at the point it was asked for. */
interface OpenMenu {
  item: CalItem;
  at: { x: number; y: number };
}

/** What a drag writes: an event's two lines, or a task's dates. */
type Write = { event: { start: string; end: string | null } } | { task: Pick<TaskChange, "start" | "due"> };

/** A point on the glass. */
type At = { x: number; y: number };

/** What a drop hands the page: the item, what it becomes, and where it was let go. */
type OnWrite = (item: CalItem, next: Write, at?: At) => void;

/** The two answers a moved occurrence of a series is asked for (#736). */
type Scope = "this" | "all";

/** An occurrence dropped somewhere else, waiting for *this one* or *all*. */
interface Asking {
  item: CalItem;
  next: { start: string; end: string | null };
  at: At;
}

/**
 * What tells one occurrence of a series from another, where both are drawn: its date — and a task on
 * its day from the same task on its due date (#720).
 */
const itemKey = (item: CalItem): string =>
  `${item.kind}:${item.name}${item.occurrence ? `@${item.occurrence}` : ""}${item.as === "day" ? ":day" : ""}`;

/** A bar's or a block's item, and whether it is cut at either end of what is drawn. */
const cutOf = ({ item, before, after }: { item: CalItem; before: boolean; after: boolean }) => ({ item, before, after });

/** An event's lines as the list holds them: an absent end is no key. */
const asEvent = (e: { start: string; end: string | null }): NoteEvent => ({ start: e.start, ...(e.end ? { end: e.end } : {}) });

/** A task with a change applied, as the list will hold it: `null` takes a date away. */
function applied(task: Task, change: Pick<TaskChange, "start" | "due">): Task {
  const out: Task = { ...task };
  for (const k of ["start", "due"] as const) {
    if (!(k in change)) continue;
    const v = change[k];
    if (v) out[k] = v;
    else delete out[k];
  }
  return out;
}

/** Whether a write would change nothing — a drop back where it was picked up from. */
function idle(item: CalItem, next: Write): boolean {
  if ("event" in next)
    return !!item.event && next.event.start === item.event.start && (next.event.end ?? undefined) === item.event.end;
  return !!item.task && sameTask(applied(item.task, next.task), item.task);
}

/** A range somebody drew, waiting for its details. */
interface Making {
  start: string;
  end: string | null;
  /** Where the card goes, on the glass. */
  x: number;
  y: number;
}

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

/** The question a moved occurrence asks, while it is asked, and a refusal of its answer, while it is said. */
function ScopeAsk({ question }: { question: ReturnType<typeof useScope> }) {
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
 * The question a moved occurrence of a series asks (#736), and its answer. *All* moves the series'
 * one file as the occurrence was moved, and every occurrence follows — shown at once through
 * `settle`, as any move is; *this one* makes the occurrence a file of its own and skips its date in
 * the series: two writes the server makes, taking the first back if the second is refused. A refusal
 * is said in words (`refused`).
 */
function useScope(settle: (name: string, got: Moved | null) => void) {
  const [asking, setAsking] = useState<Asking | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const ask = useCallback((item: CalItem, next: Asking["next"], at?: At) => {
    setAsking({ item, next, at: at ?? { x: innerWidth / 2, y: innerHeight / 2 } });
  }, []);
  const answer = useCallback(
    async (scope: Scope) => {
      const a = asking;
      setAsking(null);
      if (!a?.item.series || !a.item.occurrence) return;
      const { item, next } = a;
      if (scope === "this") {
        const got = await setOccurrence(item.name, a.item.occurrence, next);
        if ("error" in got) setRefused(got.error);
        return;
      }
      const lines = seriesMoved(a.item.series, a.item.occurrence, next, currentZone());
      const { end, ...rest } = { ...a.item.series, ...lines };
      settle(item.name, { event: end ? { ...rest, end } : rest });
      const got = await setEvent(item.name, lines);
      settle(item.name, got ? { event: got } : null);
      if (!got) setRefused(`${item.title} could not be moved. Try again.`);
    },
    [asking, settle],
  );
  const cancel = useCallback(() => setAsking(null), []);
  const unsay = useCallback(() => setRefused(null), []);
  return { asking, ask, answer, cancel, refused, unsay };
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
  const today = useToday();
  const phone = usePhone();
  const [layouts, onLayout] = useLayouts();
  /* Every moment is placed in the account's zone, so a change of zone places them again. */
  const [zone] = useZone();
  const { first, last } = rangeOf(view, day, weekStart);
  const [making, setMaking] = useState<Making | null>(null);

  /* The project filter is the Tasks page's: everything, one project, or no project — what a note's
     `project:` line names, a task's, an event's or a plain note's, wherever its file is (#719). */
  const { owners, choices: projects } = useProjects(list.projects, list.titles);
  const scoped = scope.kind === "project" ? scope.name : scope.kind === "none" ? null : undefined;
  const inScope = useCallback(
    (name: string) =>
      (scoped === undefined ? true : (memberOf(list.joins[name], owners) ?? null) === scoped) &&
      tagMatches(tagFilter, list.tags[name]),
    [scoped, owners, tagFilter, list.tags, list.joins],
  );

  /* What this page has moved and the list does not say yet, by name — the Tasks page's
     `pending`: the change feed is a wait behind the write, and an item that sat where it was dragged
     from for most of a second would read as a drop that did not land. */
  const [pending, setPending] = useState<Readonly<Record<string, Moved>>>({});
  useEffect(() => {
    setPending((had) => {
      const left = Object.entries(had).filter(([name, m]) =>
        m.task ? !sameTask(list.tasks[name], m.task) : !sameEvent(list.events[name], m.event),
      );
      return left.length === Object.keys(had).length ? had : Object.fromEntries(left);
    });
  }, [list.tasks, list.events]);
  const listing = useMemo(() => {
    const names = Object.keys(pending);
    if (!names.length) return list;
    const tasks = { ...list.tasks };
    const events = { ...list.events };
    for (const name of names) {
      const m = pending[name]!;
      if (m.task) tasks[name] = m.task;
      if (m.event) events[name] = m.event;
    }
    return { ...list, tasks, events };
  }, [list, pending]);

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

  /* What this page has moved, until the list says so too — or, `null`, what the list says. */
  const settle = useCallback(
    (name: string, got: Moved | null) =>
      setPending((had) => {
        const out = { ...had };
        if (got) out[name] = got;
        else delete out[name];
        return out;
      }),
    [],
  );
  /* An occurrence of a series dropped somewhere else, waiting for its answer, and a refusal to say. */
  const question = useScope(settle);
  const askScope = question.ask;

  /* An item dropped somewhere else, or with an edge pulled: what it becomes is shown at once, and
     what the server wrote — or what the list says, when it refused — once it answers. An occurrence
     of a series first asks *this one* or *all*, where it was let go. */
  const write = useCallback(
    async (item: CalItem, next: Write, at?: At) => {
      if ("event" in next && item.occurrence && item.series) return askScope(item, next.event, at);
      const settle1 = (got: Moved | null) => settle(item.name, got);
      if ("event" in next && item.event) {
        settle1({ event: asEvent(next.event) });
        const got = await setEvent(item.name, next.event);
        settle1(got ? { event: got } : null);
      } else if ("task" in next && item.task) {
        settle1({ task: applied(item.task, next.task) });
        const got = await setTask(item.name, next.task);
        settle1(got ? { task: got } : null);
      }
    },
    [settle, askScope],
  );

  /* The page hands the grid a handler that returns nothing: what a drop writes is the page's to
     settle, and a refused one is already told through `pending`. */
  const onWrite = useCallback(
    (item: CalItem, next: Write) => {
      void write(item, next);
    },
    [write],
  );

  /* A new event is made in the project the page is showing — its `project:` line (#719) — and its file
     beside the project's note, where the person was looking. The card hands over the event it settled
     on — its times already written in the viewer's zone — and the words typed under them. */
  const { into, called } = eventHome(scoped, list.titles);
  const make = useCallback(
    async (title: string, when: NoteEvent, description: string) => {
      if (locked) return void refuseLocked();
      const t = title.trim() || "Untitled";
      const stem = titleStem(t) || "untitled";
      const body = description.trim();
      const text = blankEventText(when.start, when.end, t, body ? `${body}\n` : "");
      await createNote(into ? `${into}/${stem}` : stem, called ? withJoin(text, { project: called }) : text);
    },
    [into, called, locked],
  );

  const ask = useCallback((start: string, end: string | null, x: number, y: number) => setMaking({ start, end, x, y }), []);
  const open = useCallback((name: string) => onOpen(name), [onOpen]);

  /* The item menu: where the pointer or the keyboard asked for it, and what it is about. The
     element that asked keeps the focus to come back to — a keyboard's menu that closed onto nothing
     would leave the page's next Tab starting from the top. */
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const askedBy = useRef<HTMLElement | null>(null);
  const openMenu = useCallback<AskMenu>((item, at, source) => {
    askedBy.current = source;
    setMenu({ item, at });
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
  const pick = useCallback(
    (what: MenuAction) => {
      if (!menu) return;
      const name = menu.item.name;
      /* The menu shuts before the action runs, as every menu here does — and only Duplicate leaves
         the item it was asked about on the glass to put the focus back on. */
      closeMenu(what === "duplicate");
      if (what === "open") onOpen(name);
      /* Behind this page, as a document tab (#264): the calendar stays where it was. */ else if (what === "new-tab")
        onOpen(name, "behind");
      else if (what === "duplicate") onDuplicate(name);
      else if (what === "keep") void keep(menu.item);
      else if (what === "follow") void follow(name);
      else onTrash(name);
    },
    [menu, closeMenu, onOpen, onDuplicate, onTrash, keep, follow],
  );

  const held = heldBack(hidden, outside.calendars.filter((c) => outsideOff.has(c.id)).length, scope, tagFilter);
  const now = { today, weekStart };
  const layout = layoutDrawn(view, layouts);
  const hours = hoursOf(layout, { view, phone, day, first, last }, answer, keptOf(shown, inScope, scoped, tagFilter, list));
  const planProps =
    plan?.week && plan.next
      ? { side: plan.week, next: plan.next, now, inScope, onOpen: open, onGo, onTasks, picked: hours?.picked }
      : null;
  /* *New event*: the card a click on an empty day opens, for today when it is in view, else the day the view is on. */
  const newEvent = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    ask(inRange(today, first, last) ? today : day, null, r.left, r.bottom);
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
              onClick={(e) => newEvent(e.currentTarget)}
            >
              <Plus size={14} strokeWidth={2} aria-hidden="true" />
              {words}
            </Button>
          ),
        },
      })}
      <main
        className="dag-calendar"
        data-dag-calendar={view}
        data-dag-calendar-first={first}
        data-dag-calendar-last={last}
        data-dag-calendar-drawn={layout}
        onDragOver={dropped.onDragOver}
        onDrop={dropped.onDrop}
      >
        <Stale calendars={outside.calendars} />
        <Dropped said={dropped.said} />
        {view === "month" ? (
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
            onWrite={locked ? undefined : onWrite}
            onGo={onGo}
          />
        ) : (
          <WeekOrDay
            side={phone ? null : planProps}
            hours={hours}
            days={daysFrom(first, last)}
            today={today}
            items={items}
            onOpen={open}
            onMenu={openMenu}
            onAsk={ask}
            onWrite={locked ? undefined : onWrite}
            onGo={onGo}
          />
        )}
        {making ? <NewEvent making={making} locked={locked} onMake={make} onClose={() => setMaking(null)} /> : null}
        {menu ? <ItemMenu menu={menu} locked={locked} onPick={pick} onClose={() => closeMenu(true)} /> : null}
        <ScopeAsk question={question} />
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
    </>
  );
}

const inRange = (day: string, first: string, last: string): boolean => day >= first && day <= last;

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

/**
 * A week or a day, with the plan at its side — on a phone the side is a sheet from the header: in
 * Hours when its layout says so (#743), and else as `Columns` draws it.
 */
function WeekOrDay({
  side,
  hours,
  days,
  onGo,
  ...grid
}: Grid & {
  side: Parameters<typeof PlanSide>[0] | null;
  hours: HoursRange | null;
  days: string[];
  onGo(next: { view?: CalView; day: string }): void;
}) {
  return (
    <div className="dag-calendar__body">
      {side ? <PlanSide {...side} /> : null}
      {hours ? (
        <CalendarHours
          days={hours.days}
          pick={hours.pick ? { days: hours.pick, onShow: (d) => onGo({ day: d }) } : undefined}
          today={grid.today}
          holds={hours.holds}
          items={grid.items}
          kept={hours.kept}
          draw={(p: HoursItem) => <ItemLink {...p} onOpen={grid.onOpen} onMenu={grid.onMenu} />}
          onOpen={grid.onOpen}
          onDay={(d) => onGo({ view: "day", day: d })}
        />
      ) : (
        <Columns days={days} {...grid} />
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

/** Today here, which moves at midnight while the page is open — and the minute, for the line that marks now. */
function useToday(): string {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  return dayOf(now);
}

/** Each kind's mark: a clock for an event, a page for a note, and a task's own status. */
function KindMark({ kind, item }: { kind: CalKind; item?: CalItem }) {
  if (kind === "task") return <TaskGlyph state={item?.task?.state ?? "todo"} size={12} />;
  const Icon = kind === "event" ? CalendarClock : FileText;
  return <Icon size={12} strokeWidth={2} aria-hidden="true" className="dag-calendar__mark" />;
}

/**
 * What an item's tooltip says after its title: when it is — a task's day it is picked for, or its
 * dates, *Due* for its deadline (#720) — and, an event, where (#735).
 */
function itemWords(item: CalItem): string {
  if (!item.event) {
    if (!item.task) return "Made that day";
    if (item.as === "day") return `Picked for ${item.first}`;
    const days = item.first === item.last ? item.last : `${item.first} – ${item.last}`;
    return item.as === "deadline" ? `Due ${days}` : days;
  }
  const words = whenWords(item.event);
  const placed = item.event.where ? `${words} · ${item.event.where}` : words;
  /* An occurrence says its series repeats, and how (#736). */
  const said = item.series?.repeat ? `${placed} · ${repeatWords(item.series)}` : placed;
  return item.kept ? `${said} · ${keptWords(item.kept)}` : said;
}

/** What a kept event's row says of the outside event it was kept from (#739), in words. */
function keptWords(kept: NonNullable<CalItem["kept"]>): string {
  switch (kept.state) {
    case "same":
      return `Kept from ${kept.calendar}`;
    case "moved":
      return `Moved in ${kept.calendar}: the note still holds its old time — its menu updates it`;
    case "gone":
      return `Gone from ${kept.calendar}: the note stays`;
    default:
      return assertNever(kept);
  }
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

/** What every item on the calendar is drawn with. */
interface ItemProps {
  item: CalItem;
  style?: CSSProperties;
  before?: boolean;
  after?: boolean;
  /** A block in the hour grid too short for its title under its time: both go on one line, and its place is left out. */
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
  /** Where it can be moved from: absent on a phone's list, and for a note. */
  grab?: Grab;
  /** Which way its ends run, so they can be pulled: across for a bar, down for a block in the grid. */
  axis?: "x" | "y";
  onOpen(name: string): void;
  /** The item's menu, at the pointer or under it. Absent where there is none to offer. */
  onMenu?: AskMenu;
}

/** How an item is drawn, said on it for the stylesheet: a file's and another calendar's alike. */
const drawnAs = ({ item, before, after, short, over, mark, lines }: ItemProps) => ({
  "data-before": before ? "" : undefined,
  "data-after": after ? "" : undefined,
  "data-short": short ? "" : undefined,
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
 */
function FileLink(props: ItemProps) {
  const { item, style, before, after, short, lead, lines, bare, grab, axis, onOpen, onMenu } = props;
  /* Set when the press became a drag, and cleared when the next press starts — never in `onClick`,
     which a drop that ends somewhere else never sends (the sidebar's lesson). */
  const moved = useRef(false);
  const canMove = !!grab && movable(item);
  const time = item.at && !item.allDay ? clock(item.at.start) : null;
  const said = itemWords(item);
  return (
    <a
      href={hrefOf(item.name)}
      className="dag-calendar__item"
      data-dag-cal-item={item.name}
      data-dag-cal-occurrence={item.occurrence}
      data-kind={item.kind}
      data-dag-cal-as={item.as}
      data-dag-cal-kept={item.kept?.state}
      data-done={isFinished(item.task) ? "" : undefined}
      {...drawnAs(props)}
      data-movable={canMove ? "" : undefined}
      style={style}
      title={canMove ? `${item.title} — ${said}. Drag to move it, or pull an end.` : `${item.title} — ${said}`}
      /* A link the browser would otherwise drag as a URL, which ends the pointer's gesture. */
      draggable={canMove ? false : undefined}
      onPointerDown={(e) => {
        e.stopPropagation();
        moved.current = false;
        /* A finger scrolls the calendar, as it did before anything here could move. */
        if (!canMove || e.button !== 0 || e.pointerType === "touch") return;
        const edge = (e.target as HTMLElement).closest<HTMLElement>("[data-dag-cal-edge]")?.dataset.dagCalEdge as
          | Edge
          | undefined;
        grab!(item, e, () => (moved.current = true), edge, axis);
      }}
      onClick={(e: ReactMouseEvent) => {
        if (moved.current) {
          e.preventDefault();
          moved.current = false;
          return;
        }
        /* Shift alone is the browser's new window; Ctrl/⌘ is a tab of this window, which `open`
           hears from the press itself (`tabs/intent.ts`). */
        if ((e.shiftKey && !(e.metaKey || e.ctrlKey)) || e.button !== 0) return;
        e.preventDefault();
        onOpen(item.name);
      }}
      onAuxClick={middle(() => onOpen(item.name))}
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
      {/* Its ends, to pull — not an end that is off the page or cut at midnight, which is
          not where it ends. */}
      {canMove && axis && !before ? (
        <span className="dag-calendar__edge" data-dag-cal-edge="start" data-axis={axis} aria-hidden="true" />
      ) : null}
      {canMove && axis && !after ? (
        <span className="dag-calendar__edge" data-dag-cal-edge="end" data-axis={axis} aria-hidden="true" />
      ) : null}
    </a>
  );
}

/**
 * How an item asks for its menu: the browser's own menu off it, and ours in its place, and `shift+F10`
 * or the context-menu key on its focus, under it. On empty time neither the calendar nor this answers
 * one, so a right-drag there is still nothing at all.
 */
function menuAsked(item: CalItem, onMenu: AskMenu | undefined) {
  return {
    onContextMenu: (e: ReactMouseEvent<HTMLElement>) => {
      if (!onMenu) return;
      e.preventDefault();
      e.stopPropagation();
      onMenu(item, { x: e.clientX, y: e.clientY }, e.currentTarget);
    },
    onKeyDown: (e: ReactKeyboardEvent<HTMLElement>) => {
      if (!onMenu || !menuKey(e.key, e.shiftKey)) return;
      e.preventDefault();
      const r = e.currentTarget.getBoundingClientRect();
      /* Under the item rather than at an imaginary pointer: the keyboard has none, and the item
         is where the person is looking. */
      onMenu(item, { x: r.left, y: r.bottom }, e.currentTarget);
    },
  };
}

/**
 * An event from another calendar (#738): drawn where a vault event would be, told apart by its shape —
 * a dashed outline, slate words, no fill (C6.0). It is not a link, because it is no file; it is not
 * picked up, because it is not this app's to move. Its menu has one row, *Keep in the vault* (#739),
 * which makes it a note of its own drawn in its place. Its words say which calendar it is from and
 * when that was read. **Everything it says is text**: the title and the place are a stranger's, and
 * React draws them as text, nothing more.
 */
function OutsideLink(props: ItemProps & { from: NonNullable<CalItem["outside"]> }) {
  const { item, from, style, short, lead, lines, bare, onMenu } = props;
  const time = item.at && !item.allDay ? clock(item.at.start) : null;
  const words = `${item.title} — ${itemWords(item)}. From ${from.calendar}${from.read ? `, read ${momentWords(from.read)}` : ""}`;
  return (
    <span
      className="dag-calendar__item"
      data-dag-cal-item={item.name}
      data-kind="event"
      data-outside=""
      {...drawnAs(props)}
      style={style}
      title={words}
      aria-label={words}
      role="note"
      /* A keyboard reaches it, to hear what it is and which calendar it is from. */
      tabIndex={0}
      /* Never the start of a range somebody meant to draw, nor of a drag. */
      onPointerDown={(e) => e.stopPropagation()}
      {...menuAsked(item, onMenu)}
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

/**
 * The rows an item's menu offers (#739): an outside event's one, *Keep in the vault*; a kept event's
 * offer to follow its outside event when that moved, before the rest; every other item's, the rest.
 */
function rowsFor(item: CalItem): typeof MENU_ROWS {
  if (item.outside) return [{ what: "keep", label: "Keep in the vault", icon: FileDown, changes: true }];
  if (item.kept?.state === "moved")
    return [{ what: "follow", label: "Move to its new time", icon: CalendarClock, changes: true }, ...MENU_ROWS];
  return MENU_ROWS;
}

const ICON = { size: 16, strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** `onClose` on a press anywhere outside `ref`'s element — a menu's or a card's way of being left. */
function usePressOutside(ref: RefObject<HTMLElement | null>, onClose: () => void): void {
  useEffect(() => {
    const away = (e: PointerEvent) => void (ref.current?.contains(e.target as Node) || onClose());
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
  onPick,
  onClose,
}: {
  menu: OpenMenu;
  /** Read only: what only reads a file is left, and the menu says why the rest is not. */
  locked?: boolean;
  onPick(what: MenuAction): void;
  onClose(): void;
}) {
  return (
    <MenuCard at={menu.at} label={`${menu.item.title}: actions`} hook="data-dag-cal-menu" onClose={onClose}>
      {rowsFor(menu.item).map(({ what, label, icon: Icon, changes, danger }) =>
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
function ScopeMenu({ asking, onPick, onClose }: { asking: Asking; onPick(scope: Scope): void; onClose(): void }) {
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
  onAsk?(start: string, end: string | null, x: number, y: number): void;
  onWrite?: OnWrite;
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
  if (!phone) return <Month {...shared} onMenu={p.onMenu} onAsk={p.onAsk} onWrite={p.onWrite} />;
  return (
    <DotMonth
      {...shared}
      around={p.day}
      notes={p.items.filter((i) => i.kind === "note")}
      draw={(d: MonthItem) => <ItemLink {...d} bare={d.item.kind !== "note"} onOpen={p.onOpen} onMenu={p.onMenu} />}
    />
  );
}

/** The month's grid with the drags that make an event over its days, move a thing and pull its ends. */
function Month({
  onMenu,
  onAsk,
  onWrite,
  ...p
}: Omit<Parameters<typeof MonthGrid>[0], "gridRef" | "onPointerDown" | "draw"> & Pick<Grid, "onMenu" | "onAsk" | "onWrite">) {
  const grid = useRef<HTMLDivElement>(null);
  const drawRange = useDayRange(grid, (from, to, x, y) => onAsk?.(from, to === from ? null : to, x, y));
  const grab = useGrab(grid, (item, next, at) => onWrite?.(item, next, at));
  return (
    <MonthGrid
      {...p}
      gridRef={grid}
      onPointerDown={onAsk ? drawRange : undefined}
      draw={(d) => <ItemLink {...d} bare grab={onWrite ? grab : undefined} axis="x" onOpen={p.onOpen} onMenu={onMenu} />}
    />
  );
}

/**
 * A drag across days — a month's cells, or a week's all-day row — that asks for an all-day event
 * over them. The cells under the pointer are read out of the DOM (`data-dag-cal-day`), the way a
 * drop target is everywhere on this app, and marked while the drag lasts; a click is one day.
 */
function useDayRange(host: RefObject<HTMLElement | null>, ask: (from: string, to: string, x: number, y: number) => void) {
  return useCallback(
    (e: ReactPointerEvent) => {
      const at = (x: number, y: number) =>
        document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-dag-cal-day]")?.dataset.dagCalDay;
      const from = at(e.clientX, e.clientY);
      if (!from || e.button !== 0) return;
      e.preventDefault();
      let to = from;
      const paint = () => {
        const [a, b] = from <= to ? [from, to] : [to, from];
        for (const cell of host.current?.querySelectorAll<HTMLElement>("[data-dag-cal-day]") ?? []) {
          const d = cell.dataset.dagCalDay!;
          if (d >= a && d <= b) cell.dataset.dagCalPicked = "";
          else delete cell.dataset.dagCalPicked;
        }
      };
      paint();
      let x = e.clientX;
      let y = e.clientY;
      const done = () => {
        const [a, b] = from <= to ? [from, to] : [to, from];
        ask(a, b, x, y);
      };
      startDrag(e, {
        onMove(ev) {
          x = ev.clientX;
          y = ev.clientY;
          const d = at(ev.clientX, ev.clientY);
          if (d && d !== to) {
            to = d;
            paint();
          }
        },
        onDrop: done,
        onClick: done,
        onEnd() {
          for (const cell of host.current?.querySelectorAll<HTMLElement>("[data-dag-cal-picked]") ?? [])
            delete cell.dataset.dagCalPicked;
        },
      });
    },
    [host, ask],
  );
}

/** Where the pointer is on a calendar: a day's cell — a month's, or the all-day row's — or a minute of a day in the hour grid. */
interface Spot {
  day: string;
  minute?: number;
  /** Which way the hour track the minute was read from runs (down); absent on a day cell, whose ends run across. */
  axis?: "y";
}

/**
 * The spot under a point on the page, in `host` — read through whatever is drawn on top, a bar or a
 * block included, because the cells and the columns are under them. A day's column runs its hours
 * down; `minutesAt` reads them.
 */
function spotAt(host: HTMLElement | null, x: number, y: number): Spot | undefined {
  for (const el of document.elementsFromPoint(x, y)) {
    if (!(el instanceof HTMLElement) || !host?.contains(el)) continue;
    if (el.dataset.dagCalDay) return { day: el.dataset.dagCalDay };
    const column = el.dataset.dagCalColumn;
    if (column) return { day: column, minute: minutesAt(el.getBoundingClientRect(), { x, y }, "y"), axis: "y" };
  }
  return undefined;
}

/** A grid minute as the clock says it, snapped to the quarter hour below. */
const quarter = (minute: number): string => clockOf(snapMinute(minute, SNAP));

/** Minutes since midnight of a `HH:MM`. */
const minutesOf = (hhmm: string): number => {
  const [h, m] = hhmm.split(":").map(Number) as [number, number];
  return h * 60 + m;
};

/**
 * An event or a task picked up — the whole of what a drag on one can mean, with no pointer
 * arithmetic past where the pointer is:
 *
 * - **Moved** along the days in a month and the all-day row, and along the clock by quarter hours and
 *   across the columns in the hour grid, measured from where it was pressed, so it keeps its place
 *   under the pointer.
 * - **Across the two**, in a week or a run of days: a timed event let go on the all-day row is all day
 *   there, over the days it touched (`asAllDay`); an all-day event let go in the grid is an hour at
 *   that time (`asTimed`). A task is dates, and only follows the day.
 * - **An end pulled**: its start or its end, the other kept (`withEdge`, `taskEdge`).
 *
 * What it would become is drawn while it is held — the days marked, the way drawing a range marks
 * them, or a ghost in the hour grid — and that is exactly what is written when it is let go. The item
 * it was picked up from is dimmed. Escape puts it back.
 */
function useGrab(host: RefObject<HTMLElement | null>, onWrite: OnWrite, onGhost?: (g: Ghost | null) => void): Grab {
  return useCallback(
    (item, e, dragged, edge, axis) => {
      const from = spotAt(host.current, e.clientX, e.clientY);
      if (!from) return;
      const el = e.currentTarget;
      e.preventDefault();
      const inGrid = from.minute !== undefined;
      let next: Write | null = null;
      let off = false;
      /* Where it is let go: a series' occurrence asks its question there (#736). */
      let last: At = { x: e.clientX, y: e.clientY };

      const at = (s: Spot): Write | null => {
        const ev = item.event;
        const task = item.task;
        if (task) return { task: edge ? taskEdge(task, edge, s.day) : shiftTask(task, daysBetween(from.day, s.day)) };
        if (!ev) return null;
        if (edge) {
          /* A block's end follows the clock, and only while the pointer is in the grid; a bar's, the day. */
          if (!inGrid) return { event: withEdge(ev, edge, s.day) };
          return s.minute === undefined ? next : { event: withEdge(ev, edge, s.day, quarter(s.minute + SNAP / 2), SNAP) };
        }
        if (s.minute !== undefined)
          return {
            event: inGrid
              ? shiftEvent(ev, daysBetween(from.day, s.day), s.minute - from.minute!, SNAP)
              : asTimed(ev, s.day, quarter(s.minute)),
          };
        return { event: inGrid ? asAllDay(ev, s.day) : shiftEvent(ev, daysBetween(from.day, s.day)) };
      };

      const clearDays = () => {
        for (const cell of host.current?.querySelectorAll<HTMLElement>("[data-dag-cal-picked]") ?? [])
          delete cell.dataset.dagCalPicked;
      };
      const paintDays = (a: string, b: string) => {
        for (const cell of host.current?.querySelectorAll<HTMLElement>("[data-dag-cal-day]") ?? []) {
          const d = cell.dataset.dagCalDay!;
          if (d >= a && d <= b) cell.dataset.dagCalPicked = "";
          else delete cell.dataset.dagCalPicked;
        }
      };
      /* A timed event under a day long is drawn where the grid would draw it; everything else as the days it covers. */
      const show = (w: Write) => {
        if ("task" in w) {
          const span = item.task ? placeTask(applied(item.task, w.task)) : undefined;
          onGhost?.(null);
          return span ? paintDays(span.first, span.last) : clearDays();
        }
        const placed = placeEvent(asEvent(w.event));
        if (onGhost && !placed.allDay && placed.at) {
          clearDays();
          const f = fieldsOf(asEvent(w.event));
          const top = minutesOf(f.startTime);
          const long = (placed.at.end - placed.at.start) / 60_000;
          return onGhost({
            day: f.startDay,
            top,
            len: Math.max(SNAP, Math.min(long, DAY_MINUTES - top)),
            label: f.startTime,
            end: f.endTime,
            title: item.title,
          });
        }
        onGhost?.(null);
        paintDays(placed.first, placed.last);
      };
      const stop = () => {
        clearDays();
        onGhost?.(null);
        delete el.dataset.dagCalMoving;
        delete document.documentElement.dataset.dagCalPulling;
      };
      const esc = (ev: KeyboardEvent) => {
        if (ev.key !== "Escape") return;
        ev.preventDefault();
        ev.stopPropagation();
        off = true;
        stop();
      };
      startDrag(e, {
        onMove(ev, first) {
          if (first) {
            dragged();
            el.dataset.dagCalMoving = edge ?? "";
            /* The resize cursor for as long as an end is held, wherever the pointer goes: the
               item's own axis, which is the days of a bar and the clock of a block on either grid. */
            if (edge) document.documentElement.dataset.dagCalPulling = (axis ?? from.axis) === "y" ? "y" : "x";
            addEventListener("keydown", esc, true);
          }
          if (off) return;
          last = { x: ev.clientX, y: ev.clientY };
          const s = spotAt(host.current, ev.clientX, ev.clientY);
          if (!s) return;
          next = at(s);
          if (next) show(next);
        },
        onDrop() {
          if (!off && next && !idle(item, next)) onWrite(item, next, last);
        },
        onEnd() {
          stop();
          removeEventListener("keydown", esc, true);
        },
      });
    },
    [host, onWrite, onGhost],
  );
}

/* -- a week, or a run of days --------------------------------------------------------------- */

function Columns({ days, today, items, onOpen, onMenu, onAsk, onWrite }: Grid & { days: string[] }) {
  const bars = lanes(
    items.filter((i) => i.allDay),
    days,
  );
  /* Three lanes, then how many more each day holds, which unfolds the row: a week with a
     trip, two tasks and four notes on a Monday pushed the hours below the fold, and a row that
     scrolled on its own hid them from anyone who did not think to scroll it. */
  const [unfolded, setUnfolded] = useState(false);
  const deep = Math.max(1, ...bars.map((b) => b.lane + 1));
  const folded = !unfolded && deep > ALLDAY_LANES;
  const kept = folded ? bars.filter((b) => b.lane < ALLDAY_LANES) : bars;
  const more = folded
    ? days.map((_, i) => bars.filter((b) => b.lane >= ALLDAY_LANES && b.col <= i && i < b.col + b.span).length)
    : [];
  const count = folded ? ALLDAY_LANES + 1 : deep;
  const top = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const drawDays = useDayRange(top, (from, to, x, y) => onAsk?.(from, to === from ? null : to, x, y));
  /* Where a block being moved would land: the day, its top and length in the grid's minutes, and the
     time it would start — drawn as a ghost in that day's column while the pointer is held. One
     gesture for the all-day row and the grid, so a thing can be taken from one to the other. */
  const [moving, setMoving] = useState<Ghost | null>(null);
  const cols = useRef<HTMLDivElement>(null);
  const grab = useGrab(cols, (item, next, at) => onWrite?.(item, next, at), setMoving);

  /* Opened on the working day rather than on midnight — once, when the grid first has a height. */
  useLayoutEffect(() => {
    const el = scroller.current;
    const grid = el?.querySelector<HTMLElement>(".dag-cal-grid");
    if (el && grid) el.scrollTop = (grid.scrollHeight * FIRST_HOUR) / 24;
  }, []);

  return (
    <div className="dag-cal-cols" ref={cols} style={{ "--days": days.length } as CSSProperties}>
      <div className="dag-cal-cols__head" role="row">
        <span className="dag-cal-gutter" aria-hidden="true" />
        {days.map((d) => (
          <div key={d} role="columnheader" className="dag-cal-cols__day" data-today={d === today ? "" : undefined}>
            <span className="dag-cal-cols__weekday">{WEEKDAY.format(calendarDate(d))}</span>
            <span className="dag-cal-cols__n">{Number(d.slice(8, 10))}</span>
          </div>
        ))}
      </div>
      <div
        className="dag-cal-allday"
        ref={top}
        style={{ "--lanes": count } as CSSProperties}
        onPointerDown={onAsk ? drawDays : undefined}
        data-dag-cal-allday=""
      >
        <span className="dag-cal-gutter dag-cal-allday__label">
          All day
          {unfolded && deep > ALLDAY_LANES ? (
            <button
              type="button"
              className="dag-cal-more dag-cal-allday__less"
              data-dag-cal-allday-less=""
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => setUnfolded(false)}
            >
              Less
            </button>
          ) : null}
        </span>
        {days.map((d, i) => (
          <div key={d} className="dag-cal-allday__cell" data-dag-cal-day={d} style={{ gridColumn: i + 2 }} />
        ))}
        {more.map((n, i) =>
          n ? (
            <button
              key={`more-${days[i]}`}
              type="button"
              className="dag-cal-more"
              data-dag-cal-allday-more={days[i]}
              style={{ gridColumn: i + 2, gridRow: ALLDAY_LANES + 1 }}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => setUnfolded(true)}
            >
              {n} more
            </button>
          ) : null,
        )}
        {kept.map((b) => (
          <ItemLink
            key={itemKey(b.item)}
            {...cutOf(b)}
            style={{ gridColumn: `${b.col + 2} / span ${b.span}`, gridRow: b.lane + 1 }}
            grab={onWrite ? grab : undefined}
            axis="x"
            onOpen={onOpen}
            onMenu={onMenu}
          />
        ))}
      </div>
      <div className="dag-cal-scroll" ref={scroller}>
        <div className="dag-cal-grid">
          <div className="dag-cal-hours" aria-hidden="true">
            {Array.from({ length: 24 }, (_, h) => (
              <span key={h} className="dag-cal-hours__h" style={{ "--at": h * 60 } as CSSProperties}>
                {h === 0 ? "" : `${String(h).padStart(2, "0")}:00`}
              </span>
            ))}
          </div>
          {days.map((d) => (
            <DayColumn
              key={d}
              day={d}
              today={d === today}
              items={items}
              moving={moving?.day === d ? moving : null}
              grab={onWrite ? grab : undefined}
              onOpen={onOpen}
              onMenu={onMenu}
              onAsk={onAsk}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

/** Where a block being moved or pulled would land, in one day's column of the hour grid. */
interface Ghost {
  day: string;
  top: number;
  len: number;
  /** The time it would start, and end. */
  label: string;
  end: string;
  title: string;
}

/** A range a drag on empty time is drawing, in minutes from the day's midnight. */
interface Range {
  from: number;
  to: number;
}

/** What a drag on empty time paints on a day's hour track. */
function RangeGhost({ range }: { range: Range | null }) {
  return range ? (
    <div className="dag-cal-ghost" style={{ "--at": range.from, "--len": range.to - range.from } as CSSProperties} />
  ) : null;
}

/** The ghost of an item being moved or pulled, saying the time it would start and end. */
function MovingGhost({ moving }: { moving: Ghost | null }) {
  return moving ? (
    <div
      className="dag-cal-ghost dag-cal-ghost--move"
      data-dag-cal-moving-to={moving.label}
      data-dag-cal-moving-end={moving.end}
      style={{ "--at": moving.top, "--len": moving.len } as CSSProperties}
    >
      <span className="dag-calendar__time">
        {moving.label} – {moving.end}
      </span>{" "}
      <span className="dag-calendar__name">{moving.title}</span>
    </div>
  ) : null;
}

/**
 * The press that draws a new event down one day's hour column. **The arithmetic is the model's**
 * (`minutesAt`, `snapMinute`, `clockOf`): a drag lands on a quarter hour, and a click makes an hour on
 * the half hour.
 */
function useTimeDraw(day: string, onAsk?: (start: string, end: string | null, x: number, y: number) => void) {
  const [range, setRange] = useState<Range | null>(null);
  const onPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 || !onAsk) return;
      const box = e.currentTarget.getBoundingClientRect();
      const minute = (x: number, y: number) => minutesAt(box, { x, y }, "y");
      const from = snapMinute(minute(e.clientX, e.clientY), SNAP);
      let span: Range = { from, to: from + SNAP };
      let x = e.clientX;
      let y = e.clientY;
      /* A grid minute is a wall-clock reading here, so the drag writes the time its label says. */
      const at = (m: number) => timeOf(momentAt(day, clockOf(m)));
      e.preventDefault();
      startDrag(e, {
        onMove(ev) {
          x = ev.clientX;
          y = ev.clientY;
          const m = snapMinute(minute(ev.clientX, ev.clientY), SNAP);
          span = { from: Math.min(from, m), to: Math.max(from, m) + SNAP };
          setRange(span);
        },
        onDrop() {
          onAsk(at(span.from), at(Math.min(DAY_MINUTES, span.to)), x, y);
        },
        onClick() {
          const start = snapMinute(minute(x, y), CLICK);
          const to = Math.min(DAY_MINUTES, start + 60);
          setRange({ from: start, to });
          onAsk(at(start), at(to), x, y);
        },
        onEnd() {
          /* Held for a moment after a click so the hour it made is seen, then let go. */
          setTimeout(() => setRange(null), 150);
        },
      });
    },
    [day, onAsk],
  );
  return { range, onPointerDown: onAsk ? onPointerDown : undefined };
}

/**
 * One day's hour grid: its timed events side by side where they overlap, the line that marks now,
 * and the drag that draws a new one — snapped to a quarter of an hour, and an hour on the half hour
 * for a click.
 */

function DayColumn({
  day,
  today,
  items,
  moving,
  grab,
  onOpen,
  onMenu,
  onAsk,
}: {
  day: string;
  today: boolean;
  items: CalItem[];
  moving: Ghost | null;
  grab?: Grab;
  onOpen(name: string): void;
  onMenu: AskMenu;
  onAsk?(start: string, end: string | null, x: number, y: number): void;
}) {
  const placed = useMemo(() => blocks(items, day), [items, day]);
  const { range, onPointerDown } = useTimeDraw(day, onAsk);
  const now = today
    ? (() => {
        const at = wallOf(Date.now());
        return at.hour * 60 + at.minute;
      })()
    : null;

  return (
    <div className="dag-cal-column" data-dag-cal-column={day} data-today={today ? "" : undefined} onPointerDown={onPointerDown}>
      <RangeGhost range={range} />
      {placed.map((b) => (
        <ItemLink
          key={itemKey(b.item)}
          {...cutOf(b)}
          style={{ "--at": b.top, "--len": b.length, "--col": b.col, "--of": b.of } as CSSProperties}
          short={b.length < SHORT_BLOCK}
          grab={grab}
          axis="y"
          onOpen={onOpen}
          onMenu={onMenu}
        />
      ))}
      <MovingGhost moving={moving} />
      {now !== null ? <div className="dag-cal-now" style={{ "--at": now } as CSSProperties} aria-hidden="true" /> : null}
    </div>
  );
}

/* -- the card that sets up what was drawn ----------------------------------------------------- */

/**
 * What a drawn range becomes: a title, its start and end, whether it is all day, and an optional
 * description. Enter still makes the event at once, so the quick path is the one it was; Escape
 * leaves nothing.
 *
 * The fields are an event's own page's (`useEventControls` in `EventBar.tsx`): the same writers, so a time is shown and written in
 * the viewer's zone, a start changed keeps how long it is (`withStart`), an end that would come
 * before the start is moved an hour on (`withEnd`), and the switch takes the event to the all-day
 * row and back (`withAllDay`). The title alone keeps its own field, focused, above them.
 *
 * Placed where the drag ended and nudged back inside the window. It owns its own Escape and stops
 * it, the settings card's rule, so the window's handlers never see a key meant for it.
 */
function NewEvent({
  making,
  locked = false,
  onMake,
  onClose,
}: {
  making: Making;
  /** The app is read-only: the card opens to say why, and nothing it offers can write. */
  locked?: boolean;
  onMake(title: string, when: NoteEvent, description: string): Promise<void>;
  onClose(): void;
}) {
  const ref = useRef<HTMLFormElement>(null);
  const titleField = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [draft, setDraft] = useState<NoteEvent>(() =>
    making.end ? { start: making.start, end: making.end } : { start: making.start },
  );
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [pos, setPos] = useState({ x: making.x, y: making.y });
  /* The zone is read below (`zoneName`), so a change of it draws the card again. */
  useZone();
  const f = fieldsOf(draft);
  const zone = f.allDay ? "" : zoneName(momentOf(draft.start));
  const id = useId();
  const allDayId = `${id}all-day`;
  const startDayId = `${id}start-day`;
  const startTimeId = `${id}start-time`;
  const endDayId = `${id}end-day`;
  const endTimeId = `${id}end-time`;
  const off = locked || busy;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setPos({
      x: Math.max(8, Math.min(making.x + 8, innerWidth - r.width - 8)),
      y: Math.max(8, Math.min(making.y + 8, innerHeight - r.height - 8)),
    });
    titleField.current?.focus();
  }, [making]);
  usePressOutside(ref, onClose);

  /* The event bar's writers: an end nobody has stays no line, not an empty one (`asEvent`). */
  const setAllDay = (on: boolean) => setDraft((d) => asEvent(withAllDay(d, on)));
  const setStart = (day: string, time?: string) => setDraft((d) => asEvent(withStart(d, day, time)));
  const setEnd = (day: string, time?: string) => setDraft((d) => asEvent(withEnd(d, day, time)));

  const submit = async () => {
    if (locked) return void refuseLocked();
    if (busy) return;
    setBusy(true);
    await onMake(title, draft, description);
    onClose();
  };
  return (
    <form
      ref={ref}
      className="dag-calendar__new"
      data-dag-calendar-new=""
      style={{ left: pos.x, top: pos.y }}
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      onKeyDown={(e: ReactKeyboardEvent) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <input
        ref={titleField}
        type="text"
        className="dag-calendar__new-field dag-calendar__new-title"
        placeholder="New event"
        aria-label="The event's title"
        value={title}
        disabled={busy}
        readOnly={locked}
        aria-disabled={locked || undefined}
        title={locked ? LOCK_HINT : undefined}
        data-dag-calendar-new-title=""
        data-dag-readonly-blocked={locked ? "" : undefined}
        onChange={(e) => setTitle(e.target.value)}
      />
      <p className="dag-calendar__new-when" data-dag-calendar-new-when="">
        <CalendarClock size={14} strokeWidth={2} aria-hidden="true" />
        <span>{whenWords(draft)}</span>
        {zone ? (
          <span
            className="dag-calendar__new-zone"
            title={`Shown in ${currentZone().replace(/_/g, " ")}, and written with its offset. Settings → Calendar changes the time zone.`}
          >
            {zone}
          </span>
        ) : null}
      </p>
      {locked ? (
        <p className="dag-calendar__new-locked" data-dag-calendar-new-locked="" title={LOCK_HINT}>
          <Lock size={14} strokeWidth={2} aria-hidden="true" />
          <span>Read only — unlock to make an event.</span>
          <button
            type="button"
            className="dag-calendar__new-cancel"
            data-dag-calendar-new-unlock=""
            onClick={() => setLocked(false)}
          >
            Unlock
          </button>
        </p>
      ) : null}
      <div className="dag-calendar__new-allday">
        <label htmlFor={allDayId} className="dag-calendar__new-label">
          <Sun size={14} strokeWidth={2} aria-hidden="true" />
          All day
        </label>
        <Switch
          id={allDayId}
          checked={f.allDay}
          disabled={off}
          data-dag-calendar-new-allday=""
          onChange={(e) => setAllDay(e.target.checked)}
        />
      </div>
      <div className="dag-calendar__new-times">
        <label htmlFor={startDayId}>Starts</label>
        <input
          id={startDayId}
          type="date"
          className="dag-calendar__new-field"
          value={f.startDay}
          disabled={off}
          data-dag-calendar-new-start-day=""
          onChange={(e) => e.target.value && setStart(e.target.value)}
        />
        {f.allDay ? (
          <span aria-hidden="true" />
        ) : (
          <input
            id={startTimeId}
            type="time"
            step={900}
            className="dag-calendar__new-field"
            value={f.startTime}
            disabled={off}
            aria-label="Start time"
            data-dag-calendar-new-start-time=""
            onChange={(e) => e.target.value && setStart(f.startDay, e.target.value)}
          />
        )}
        <label htmlFor={endDayId}>Ends</label>
        <input
          id={endDayId}
          type="date"
          className="dag-calendar__new-field"
          value={f.endDay}
          min={f.startDay}
          disabled={off}
          data-dag-calendar-new-end-day=""
          onChange={(e) => e.target.value && setEnd(e.target.value)}
        />
        {f.allDay ? (
          <span aria-hidden="true" />
        ) : (
          <input
            id={endTimeId}
            type="time"
            step={900}
            className="dag-calendar__new-field"
            value={f.endTime}
            disabled={off}
            aria-label="End time"
            data-dag-calendar-new-end-time=""
            onChange={(e) => e.target.value && setEnd(f.endDay, e.target.value)}
          />
        )}
      </div>
      <textarea
        className="dag-calendar__new-field dag-calendar__new-description"
        placeholder="Description (optional)"
        aria-label="The event's description"
        rows={2}
        value={description}
        disabled={off}
        data-dag-calendar-new-description=""
        onChange={(e) => setDescription(e.target.value)}
      />
      <div className="dag-calendar__new-acts">
        <button type="button" className="dag-calendar__new-cancel" onClick={onClose}>
          Cancel
        </button>
        <button
          type="submit"
          className="dag-calendar__new-make"
          data-dag-calendar-new-make=""
          aria-disabled={locked || undefined}
          title={locked ? LOCK_HINT : undefined}
          disabled={busy}
        >
          Make it
        </button>
      </div>
    </form>
  );
}
