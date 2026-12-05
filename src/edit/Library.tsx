import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type MutableRefObject,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  ArrowBigRight,
  BarChart3,
  Box,
  Cylinder,
  Diamond,
  Egg,
  Hexagon,
  MessageCircle,
  Octagon,
  Pentagon,
  Pill,
  Shapes,
  Star,
  Triangle,
  Boxes,
  Braces,
  Brain,
  CalendarRange,
  ChevronRight,
  Circle,
  CircleDot,
  Cloud,
  Container,
  Database,
  Donut,
  Dot,
  FileText,
  GraduationCap,
  Flag,
  GitBranch,
  GitCommitHorizontal,
  GitFork,
  Globe,
  Group,
  Heading1,
  Image,
  KeyRound,
  Layers,
  LayoutTemplate,
  LineChart,
  ListChecks,
  ListTree,
  Merge,
  MessagesSquare,
  Milestone,
  Monitor,
  MoveRight,
  Package,
  PieChart,
  Quote,
  Radio,
  RectangleHorizontal,
  Repeat,
  Route,
  Rows3,
  Minus,
  Search,
  Server,
  Smartphone,
  Split,
  Square,
  SquareCheckBig,
  Sparkles,
  StickyNote,
  Table,
  Table2,
  TextCursorInput,
  Type,
  UserRound,
  Users,
  Workflow,
  X,
  type LucideIcon,
  type LucideProps,
} from "lucide-react";

import {
  BROWSABLE,
  CATEGORIES,
  categoryOf,
  isFragment,
  madeOf,
  matches,
  noteCard,
  SHELVES,
  type Component,
} from "@/board/library";
import { isItemType, itemName } from "@/board/types";
import type { Theme } from "@/theme/contract";
import { Icon, iconFor } from "@/render/Icon";
import { useIndex } from "@/refs/useIndex";
import { useAi } from "@/settings/useAi";

import { bindingFor, LEADER_CODE } from "./bindings";
import { Parallelogram, Trapezoid } from "./glyphs";
import { followPress } from "./trayDrag";
import { useAppliedTheme } from "./IconPicker";
import type { Editor } from "./useEditor";

/**
 * The library: a tray of ready-made components that rises from the board's dock (decision 3.0 of the
 * design refresh, #673), to click or to drag onto the board. It floats over the canvas and takes no
 * width from it, and it closes as soon as a component has landed, or on Escape.
 *
 * A click puts the component in the middle of the view; a drag puts it where the pointer lets go.
 * A *part* — a fragment of one dialect — dropped onto a diagram of its type is appended to that
 * diagram's source, which is the one thing here that is not "make a new item": it is how a person
 * adds a service to an architecture without writing the line.
 *
 * The drag is pointer events, not HTML drag-and-drop: the canvas already sets `touch-action: none`
 * and listens for pointers, and the native API would hand it a `dragover` storm and a ghost image
 * it cannot style. The ghost here is a painted chip that follows the pointer, and the drop target
 * under it is marked with a painted attribute — neither reaches React until the drop. The tray lies
 * over the canvas, so once the pointer has left it the tray steps aside for the rest of the drag:
 * the paper and the diagrams under it are places to drop too. The gesture is `trayDrag.ts`.
 *
 * Icons are named in the data and resolved here, from an explicit map rather than the whole of
 * Lucide: importing the namespace would put twelve hundred glyphs in the bundle for thirty.
 */
const ICONS: Record<string, LucideIcon | ComponentType<LucideProps>> = {
  BarChart3,
  Box,
  Boxes,
  Braces,
  Brain,
  CalendarRange,
  Circle,
  CircleDot,
  Cloud,
  Container,
  Database,
  Donut,
  Dot,
  FileText,
  Flag,
  GraduationCap,
  GitBranch,
  GitCommitHorizontal,
  GitFork,
  Globe,
  Group,
  Heading1,
  Image,
  KeyRound,
  Layers,
  LayoutTemplate,
  LineChart,
  ListChecks,
  ListTree,
  Merge,
  MessagesSquare,
  Milestone,
  Monitor,
  MoveRight,
  Minus,
  Package,
  PieChart,
  Quote,
  Radio,
  RectangleHorizontal,
  Repeat,
  Route,
  Rows3,
  Server,
  Smartphone,
  Sparkles,
  Split,
  Square,
  SquareCheckBig,
  StickyNote,
  Table,
  Table2,
  TextCursorInput,
  Type,
  UserRound,
  Users,
  Workflow,
  /* The geometric shapes. */
  ArrowBigRight,
  Cylinder,
  Diamond,
  Egg,
  Hexagon,
  MessageCircle,
  Octagon,
  Pentagon,
  Pill,
  Shapes,
  Star,
  Triangle,
  Parallelogram,
  Trapezoid,
};

/** Lucide at one size and weight, stated once. */
const ICON = { size: 16, strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/**
 * One row: the glyph, the name, what it is for.
 *
 * An **inner** atom — a port row, a class member — is a row that cannot be dropped anywhere,
 * because it is grammatical only inside the braces of the thing above it. It appears here so a
 * person expanding "Service with ports" can see what a service with ports is made of, and it is
 * deliberately not a button: there is nothing to click.
 */
/**
 * A blueprint's description starts with its dialect ("sketch · a plain rectangle.") so a listing
 * read without its sections still says what grammar each part is; on the panel the section already
 * says it, so the prefix goes and the sentence starts with a capital.
 */
function plainDescription(d: string): string {
  const m = /^([a-z0-9]+) · (.*)$/s.exec(d);
  if (!m || !isItemType(m[1]!)) return d;
  return m[2]!.charAt(0).toUpperCase() + m[2]!.slice(1);
}

/** What a button that holds a component does: a press that may become a drag, and a key's click. */
interface Take {
  press(c: Component): (e: ReactPointerEvent<HTMLButtonElement>) => void;
  key(c: Component): (e: ReactMouseEvent<HTMLButtonElement>) => void;
}

/** What a part's tooltip says a click, a drag and the keys do with it. */
const partTitle = (c: Component) =>
  `Drag onto a ${c.type} diagram, or click to start one. Shift+Enter adds it to the selected one`;

function entry(c: Component, take: Take) {
  const Glyph = ICONS[c.icon] ?? Box;
  const inside = (
    <>
      <span className="dag-component__icon">
        <Glyph {...ICON} aria-hidden="true" />
      </span>
      <span className="dag-component__text">
        <span className="dag-component__name">{isItemType(c.name) ? itemName(c.name) : c.name}</span>
        <span className="dag-component__desc">{plainDescription(c.description)}</span>
      </span>
    </>
  );
  if (c.inner)
    return (
      <span
        key={c.id}
        className="dag-component dag-component--inner"
        data-dag-component={c.id}
        title="Only inside the thing above it"
      >
        {inside}
      </span>
    );
  return (
    <button
      key={c.id}
      type="button"
      className="dag-component"
      data-dag-component={c.id}
      title={isFragment(c) ? partTitle(c) : "Click to add, or drag onto the board"}
      onPointerDown={take.press(c)}
      onClick={take.key(c)}
    >
      {inside}
    </button>
  );
}

/**
 * One picture on an Objects shelf: the picture itself, with its name under it.
 *
 * A tile rather than a row because the picture *is* the entry — a row of fifteen hundred Lucide
 * `Image` glyphs beside the words "Man technologist" would be the bare-text icon field this
 * library's picker already replaced. It is drawn by the card's own resolver and `Icon`, so what the
 * tile shows is what lands; an emoji's art is fetched the first time a tile needs it.
 */
function tile(c: Component, take: Take, theme: Theme) {
  const icon = iconFor("figure", theme, c.picture || undefined);
  return (
    <button
      key={c.id}
      type="button"
      className="dag-object"
      data-dag-component={c.id}
      aria-label={c.name}
      title={`${c.name} — click to add, or drag onto the board`}
      onPointerDown={take.press(c)}
      onClick={take.key(c)}
    >
      <span className="dag-object__pic" data-dag-object-art={icon.mode}>
        <Icon icon={icon} size={30} stroke={1.75} />
      </span>
      <span className="dag-object__name">{c.name}</span>
    </button>
  );
}

/**
 * A shape on the Shapes shelf: its outline, with its name under it — the picture is what tells a
 * hexagon from an octagon, and a sentence about each was the list reading itself aloud. The
 * sentence is still the tooltip.
 */
function shapeTile(c: Component, take: Take) {
  const Glyph = ICONS[c.icon] ?? Box;
  return (
    <button
      key={c.id}
      type="button"
      className="dag-object"
      data-dag-component={c.id}
      aria-label={c.name}
      title={`${plainDescription(c.description)} Click to add, or drag onto the board.`}
      onPointerDown={take.press(c)}
      onClick={take.key(c)}
    >
      <span className="dag-object__pic">
        <Glyph size={24} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" />
      </span>
      <span className="dag-object__name">{c.name}</span>
    </button>
  );
}

/**
 * How many tiles a shelf shows before "Show all": enough to see what it holds, few enough that the
 * tray opens on something other than fifteen hundred pictures. The two picked shelves show more,
 * and a search shows more again, because by then the list is short for a reason.
 */
const shelfCap = (shelf: string, query: boolean): number => (query ? 48 : shelf === "Drawn" || shelf === "Essentials" ? 16 : 8);

/** The board's Escape, offered to the tray first. True when the tray took it. */
export type TrayEscape = MutableRefObject<(() => boolean) | null>;

export function Library({
  editor,
  saved,
  focusSearch,
  arriving,
  escapeRef,
  onClose,
  onPlaced,
}: {
  editor: Editor;
  saved: Component[];
  /** Set when a person asked for the tray just now, so its search takes the caret. Read once. */
  focusSearch: MutableRefObject<boolean>;
  /** A person opened it, not a remembered flag or a save: only then does it rise (#682). */
  arriving: boolean;
  escapeRef: TrayEscape;
  onClose(): void;
  /** A component landed: the tray goes and the board takes the focus. */
  onPlaced(): void;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  /* Which Objects shelves are showing everything. Plain state, like `open`: how far somebody
     scrolled into the emoji is not a preference worth a key. */
  const [shelvesOpen, setShelvesOpen] = useState<Set<string>>(() => new Set());
  const tray = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const ghost = useRef<HTMLDivElement>(null);
  const theme = useAppliedTheme();
  /* A drag in flight, as the way to give it up. */
  const dragging = useRef<(() => void) | null>(null);
  /* Space pressed in an empty search: the leader, so `space L` still shuts what it opened. */
  const leader = useRef(false);
  /* What had the focus before the tray did, which is where it goes back to; and whether a person
     asked for this tray. Both read as it mounts, so an effect run twice sees the same answers. */
  const [opener] = useState(() => document.activeElement as HTMLElement | null);
  const [asked] = useState(() => focusSearch.current);

  /* Before the tray's nodes leave, so the focus is still somewhere inside it to be seen. */
  useLayoutEffect(() => {
    const el = tray.current;
    focusSearch.current = false;
    /* A finger has no caret to place, and focusing a field raises a keyboard over the tray. */
    if (asked && !matchMedia("(pointer: coarse)").matches) search.current?.focus({ preventScroll: true });
    return () => {
      if (!el?.contains(document.activeElement)) return;
      const back = opener?.isConnected && opener !== document.body ? opener : null;
      (back ?? document.querySelector<HTMLElement>(".dag-viewport"))?.focus({ preventScroll: true });
    };
  }, [asked, focusSearch, opener]);

  /* One Escape, one thing: a drag in flight first, then the tray. The board's key chain calls this
     for a key it owns; the listener below is for a focused button elsewhere (the dock's, the zoom
     cluster's), which that chain leaves alone. */
  useEffect(() => {
    const leave = () => {
      if (dragging.current) dragging.current();
      else onClose();
      return true;
    };
    escapeRef.current = leave;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (!(e.target instanceof HTMLButtonElement) || tray.current?.contains(e.target)) return;
      if (e.target.closest("[role='dialog'], [role='menu'], [data-dag-toast]")) return;
      e.preventDefault();
      leave();
    };
    addEventListener("keydown", onKey);
    return () => {
      removeEventListener("keydown", onKey);
      if (escapeRef.current === leave) escapeRef.current = null;
    };
  }, [escapeRef, onClose]);

  /* A drag outliving the tray (a lock, a board switched away) takes its listeners with it. */
  useEffect(() => () => dragging.current?.(), []);

  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  /* The account's notes, as cards to place. Read here rather than in `App`, so the index
     refreshing re-renders an open library and never the canvas. */
  const docs = useIndex().docs;
  /* With prompt cards turned off (#296), the *Generate* section and any kept prompt go with them. */
  const prompts = useAi().prompts;
  const all = useMemo(
    () =>
      [
        ...saved,
        ...docs.filter((d) => d.kind === "note" || d.kind === "quiz" || d.kind === "table").map(noteCard),
        ...BROWSABLE,
      ].filter((c) => prompts || c.type !== "prompt"),
    [saved, docs, prompts],
  );

  const shown = useMemo(() => {
    const q = query.trim();
    return CATEGORIES.map((category) => ({
      category,
      items: all.filter((c) => categoryOf(c) === category && (!q || matches(c, q))),
    })).filter((g) => g.items.length > 0);
  }, [all, query]);

  /* What each entry is composed of, deduped and computed once: the tray is where the layers stop
     being an implementation detail and become something a person can reach into. */
  const made = useMemo(() => {
    const out = new Map<string, Component[]>();
    for (const c of all) {
      const seen = new Set<string>();
      const parts = madeOf(c).filter((p) => !seen.has(p.id) && seen.add(p.id));
      if (parts.length) out.set(c.id, parts);
    }
    return out;
  }, [all]);

  /* In the middle of the view: what a click does. */
  const add = (component: Component) => {
    editor.place(component);
    onPlaced();
  };

  const drop = (component: Component, over: HTMLElement | null, paper: boolean, at: PointerEvent) => {
    if (over && editor.dropPart(component, over.dataset.dagItem ?? "")) return onPlaced();
    if (!paper) return;
    editor.place(component, editor.toBoard(at.clientX, at.clientY));
    onPlaced();
  };

  const onPointerDown = (component: Component) => (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    followPress(e, {
      tray: tray.current,
      ghost: ghost.current,
      label: component.name,
      part: isFragment(component) ? component.type : undefined,
      click: () => add(component),
      drop: (over, paper, at) => drop(component, over, paper, at),
      running: (cancel) => (dragging.current = cancel),
    });
  };

  /* Enter or Space on a focused entry: a click the pointer never made (`detail` 0). With shift, a
     part joins the one selected diagram of its type, which is what dragging it onto one does. */
  const onKeyClick = (component: Component) => (e: ReactMouseEvent<HTMLButtonElement>) => {
    if (e.detail !== 0) return;
    const [only, ...more] = [...editor.selected];
    if (e.shiftKey && only && more.length === 0 && editor.dropPart(component, only)) return onPlaced();
    add(component);
  };

  const take: Take = { press: onPointerDown, key: onKeyClick };

  const onSearchKey = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      if (query) setQuery("");
      else onClose();
      return;
    }
    if (e.key === "Shift") return;
    /* A search never starts with a space, so one typed into an empty box is free to be the leader. */
    const armed = leader.current;
    leader.current = query === "" && e.code === LEADER_CODE && !e.ctrlKey && !e.metaKey && !e.altKey;
    if (leader.current) e.preventDefault();
    else if (armed && query === "" && bindingFor(e.key)?.command === "library") {
      e.preventDefault();
      onClose();
    }
  };

  return (
    <>
      <div
        ref={tray}
        className="dag-library"
        data-dag-library=""
        data-dag-arriving={arriving ? "" : undefined}
        role="dialog"
        aria-label="Component library"
        onKeyDown={(e) => {
          /* The search has its own Escape, which empties the box first. */
          if (e.key !== "Escape" || e.defaultPrevented) return;
          e.preventDefault();
          onClose();
        }}
      >
        <header className="dag-panel__search dag-library__head">
          <h2 className="dag-library__title">Library</h2>
          <label className="dag-library__find">
            <Search {...ICON} aria-hidden="true" />
            <input
              ref={search}
              className="dag-panel__input"
              data-dag-library-search=""
              placeholder="Find a component or a picture"
              aria-label="Find a component or a picture"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onSearchKey}
            />
          </label>
          <button type="button" className="dag-panel__clear" aria-label="Close the library (Esc)" onClick={onClose}>
            <X {...ICON} aria-hidden="true" />
          </button>
        </header>

        <div className="dag-library__list">
          {shown.length === 0 ? <p className="dag-panel__empty">Nothing matches.</p> : null}
          {shown.map(({ category, items }) =>
            category === "Objects" ? (
              <section key={category} className="dag-panel__group" data-dag-objects="">
                <h3 className="dag-panel__folder">{category}</h3>
                {/* Searching, the shelves are one grid in shelf order: four hits on four shelves were
                    four headings and four mostly empty rows, and which shelf a truck is on is not what
                    somebody who typed "truck" is asking. Browsing, each shelf is its own. */}
                {(query.trim() ? (["Results"] as const) : SHELVES).map((shelf) => {
                  const on =
                    shelf === "Results"
                      ? SHELVES.flatMap((s) => items.filter((c) => c.shelf === s))
                      : items.filter((c) => c.shelf === shelf);
                  if (on.length === 0) return null;
                  const all = shelvesOpen.has(shelf);
                  const cap = all ? on.length : shelfCap(shelf, query.trim() !== "");
                  return (
                    <div key={shelf} className="dag-shelf" data-dag-shelf={shelf}>
                      <p className="dag-shelf__head">
                        <span>{shelf}</span>
                        <span className="dag-shelf__count">{on.length}</span>
                      </p>
                      <div className="dag-shelf__grid">{on.slice(0, cap).map((c) => tile(c, take, theme))}</div>
                      {on.length > cap || all ? (
                        <button
                          type="button"
                          className="dag-shelf__more"
                          data-dag-shelf-more={shelf}
                          aria-expanded={all}
                          onClick={() =>
                            setShelvesOpen((prev) => {
                              const next = new Set(prev);
                              if (!next.delete(shelf)) next.add(shelf);
                              return next;
                            })
                          }
                        >
                          {all ? "Show fewer" : `Show all ${on.length}`}
                        </button>
                      ) : null}
                    </div>
                  );
                })}
              </section>
            ) : (
              <section key={category} className="dag-panel__group">
                <h3 className="dag-panel__folder">{category}</h3>
                {category === "Shapes" && items.some((c) => !made.has(c.id)) ? (
                  <div className="dag-shelf__grid dag-shapes__grid" data-dag-shapes="">
                    {items.filter((c) => !made.has(c.id)).map((c) => shapeTile(c, take))}
                  </div>
                ) : null}
                {(category === "Shapes" ? items.filter((c) => made.has(c.id)) : items).map((c) => {
                  const parts = made.get(c.id) ?? [];
                  return (
                    <div key={c.id} className="dag-component__block">
                      <div className="dag-component__row">
                        {entry(c, take)}
                        {parts.length > 0 ? (
                          <button
                            type="button"
                            className="dag-component__toggle"
                            data-dag-expand={c.id}
                            aria-expanded={open.has(c.id)}
                            aria-label={`What ${c.name} is made of`}
                            title={`What ${c.name} is made of`}
                            onClick={() => toggle(c.id)}
                          >
                            <ChevronRight {...ICON} aria-hidden="true" />
                          </button>
                        ) : null}
                      </div>
                      {open.has(c.id) ? (
                        <div className="dag-component__parts" data-dag-parts={c.id}>
                          {parts.map((p) => entry(p, take))}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </section>
            ),
          )}
        </div>

        <p className="dag-panel__count">Click to add, or drag onto the board</p>
      </div>
      {/* Beside the tray rather than in it: the tray steps aside during a drag, and this must not. */}
      <div ref={ghost} className="dag-ghost" hidden aria-hidden="true" />
    </>
  );
}
