import {
  useCallback,
  useEffect,
  useRef,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";

import { setDetailsHost } from "@/ui/details";
import { startDrag } from "@/ui/pointerDrag";
import { dragRoom, type PanelAt } from "@/ui/giveWay";
import type { Tenant } from "@/ui/sidePanelRule";
import { SIDE_PANEL_MAX, SIDE_PANEL_MIN, SIDE_PANEL_W, clampWidth, rememberWidth } from "@/ui/sidePanelWidth";

/** How far one arrow key moves the edge; Shift takes a longer step. */
const STEP = 16;
const BIG_STEP = 64;

/**
 * The side panel (#669, decisions 3.1 and 2.4): one column of the window at its right, under the
 * window row and beside the page, holding **one tenant at a time** — Details or the Assistant —
 * opened from the window row's two buttons that never move. This is its frame only: the width, the
 * edge that drags it, the border. What each tenant draws is its own (`Shell` passes the Assistant;
 * the page in front draws its Details into the half kept here, through `ui/details.ts`'s portal).
 *
 * **One width for both tenants**, so switching between them never moves the page beside it: 360px
 * by default, the one the person drags its left edge to, remembered across a reload
 * (`ui/sidePanelWidth.ts`). The page reflows from the flex row itself, and `App`'s ResizeObserver on
 * `.dag-viewport` moves a board's published canvas box with it.
 *
 * The frame is always mounted and hidden while nothing holds it, so the Details half a page draws
 * into is the same element from the first render: a page that opens Details paints into it at once.
 *
 * **Where it is drawn is `Shell`'s answer** (#671, `ui/giveWay.ts`), as `at`: docked beside the page;
 * a **drawer** over the page when docking it would leave the page under its 560px floor, closed by
 * Escape or a press on the page; a sheet over the window on a phone. The width is `Shell`'s too, since
 * what gives way is measured with it; a drag of a docked panel stops where the page keeps its floor
 * beside the docked sidebar (`beside`), so letting go never makes the sidebar step aside.
 */
export function SidePanel({
  tenant,
  arriving,
  assistant,
  at,
  width,
  onWidth,
  beside,
  onClose,
}: {
  tenant: Tenant | null;
  /** The tenant opened on the page already in front, so this is an arrival, not a tab change. */
  arriving: boolean;
  assistant: ReactNode;
  at: PanelAt;
  /** The settled width, and where a new one lands. */
  width: number;
  onWidth(w: number): void;
  /** How wide the docked sidebar is beside a docked panel, 0 with none. */
  beside: number;
  /** Give the panel up: what Escape and a press on the page do to a drawer. */
  onClose(): void;
}) {
  const frame = useRef<HTMLDivElement | null>(null);
  /* The last width settled, so a held arrow key takes every repeat rather than re-reading a render. */
  const settled = useRef(width);
  settled.current = width;

  /* One landing for the drag and the keys: the value the next reload reads is the value drawn. */
  const settle = useCallback(
    (w: number) => {
      settled.current = rememberWidth(w);
      onWidth(settled.current);
    },
    [onWidth],
  );
  /* The widest the edge may go on this window: half of it, and, docked, no further than leaves the
     page its floor beside the sidebar. A drawer is over the page and takes none of it. */
  const clamp = (w: number) => {
    const half = clampWidth(w, window.innerWidth);
    return at === "docked" ? Math.min(half, dragRoom(window.innerWidth, beside, SIDE_PANEL_MIN)) : half;
  };

  /*
   * A drawer goes on Escape and on a press on the page it covers — anything else, a menu the panel
   * opened in a portal, the sidebar, the window row whose button toggles it anyway, leaves it. Escape
   * counts only from inside the drawer and only when nothing in it answered the key first (a field's
   * own Escape, the `@` list's), and hands the focus to the window row's button that opens it again.
   */
  useEffect(() => {
    if (at !== "drawer" || tenant === null) return;
    const down = (e: MouseEvent) => {
      if ((e.target as Element | null)?.closest?.(".dag-docs__pages")) onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (!frame.current?.contains(document.activeElement)) return;
      e.preventDefault();
      onClose();
      document
        .querySelector<HTMLElement>(tenant === "details" ? "[data-dag-details-toggle]" : "[data-dag-assistant-toggle]")
        ?.focus();
    };
    /* The press is its `click`, not its `pointerdown`: the drawer going gives the floating bars the
       canvas's whole width back and moves them, so shutting it on the way down moved the dock's control
       from under the pointer and the press it began never landed. Captured, as the sidebar's float
       listens, because the canvas keeps the press it starts a gesture with. Bubble for the key, so the
       panel's own controls answer it first. */
    document.addEventListener("click", down, true);
    addEventListener("keydown", key);
    return () => {
      document.removeEventListener("click", down, true);
      removeEventListener("keydown", key);
    };
  }, [at, tenant, onClose]);

  /*
   * The left edge, pulled. `startDrag` arms on the slop so a press that never moves is a click and
   * the double-click below still arrives; for the length of the drag the width is painted straight
   * onto the frame, which is the sidebar's split — React state here would re-render the whole chat,
   * or the whole editor panel, on every move.
   */
  const onGripDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const el = frame.current;
    if (!el || e.button !== 0) return;
    const startX = e.clientX;
    const startW = el.getBoundingClientRect().width;
    let w = startW;
    let moved = false;
    let dropped = false;
    const paint = (ev: PointerEvent) => {
      w = clamp(startW - (ev.clientX - startX));
      el.style.setProperty("--sidepanel-w", `${w}px`);
    };
    startDrag(e, {
      onMove(ev, first) {
        /* `startDrag` marks the document grabbing; a column edge is the one drag that is not. */
        if (first) document.documentElement.dataset.dagSidepanelSizing = "";
        moved = true;
        paint(ev);
      },
      onDrop(ev) {
        dropped = true;
        paint(ev);
        settle(w);
      },
      onEnd() {
        delete document.documentElement.dataset.dagSidepanelSizing;
        /* A cancelled drag — a system gesture taking the pointer — paints nothing anybody asked for,
           so the panel goes back to the width it had. */
        if (moved && !dropped) el.style.setProperty("--sidepanel-w", `${settled.current}px`);
      },
    });
  };

  /*
   * The keyboard half of the same edge. Left is wider because the panel is on the right, and the
   * step is the same at every zoom because this is the window rather than the board. The key is
   * stopped here: a focused separator is not somebody typing, so `useEditor`'s window handler would
   * otherwise nudge a selected item with the same arrow (it names this grip's attribute to leave).
   */
  const onGripKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    e.stopPropagation();
    const step = e.shiftKey ? BIG_STEP : STEP;
    settle(clamp(settled.current + (e.key === "ArrowLeft" ? step : -step)));
  };

  return (
    /* A frame, not a landmark: each tenant is its own (`aside`), and a region round a region would
       be read twice. */
    <div
      ref={frame}
      className="dag-sidepanel"
      data-dag-sidepanel={tenant ?? undefined}
      data-dag-sidepanel-at={tenant === null ? undefined : at}
      data-dag-arriving={arriving ? "" : undefined}
      hidden={tenant === null}
      style={{ "--sidepanel-w": `${width}px` } as CSSProperties}
    >
      <div
        className="dag-sidepanel__grip"
        data-dag-sidepanel-grip=""
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize the side panel"
        aria-valuemin={SIDE_PANEL_MIN}
        aria-valuemax={SIDE_PANEL_MAX}
        aria-valuenow={width}
        aria-valuetext={`${width} pixels wide`}
        tabIndex={tenant === null ? -1 : 0}
        title="Drag to resize. Double-click to reset."
        onPointerDown={onGripDown}
        onKeyDown={onGripKey}
        onDoubleClick={() => settle(clamp(SIDE_PANEL_W))}
      />
      <div ref={setDetailsHost} className="dag-sidepanel__details" data-dag-sidepanel-details="" hidden={tenant !== "details"} />
      {tenant === "assistant" ? assistant : null}
    </div>
  );
}
