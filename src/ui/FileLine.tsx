import {
  forwardRef,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";

/**
 * **The property line** (#679, decisions 4.2 and 5.3 of the design refresh): a file's key properties
 * as one line of quiet words under its title, a dot between them and the status mark in front —
 * *To do · High · Launch · Due Fri 4 Dec · writing*. Details (`PropLine.tsx`) holds every property;
 * this holds the few that say what the file is at a glance, and is drawn whether Details is open or
 * not, at every width.
 *
 * **Each word is a control**: a `<button>`, so Enter and Space press it and Tab reaches it, that
 * takes the lightest fill under the pointer, shows the one focus ring, and opens that property's
 * menu — the menus Details already opens (`taskMenus.tsx`, `TasksMenu`), or for a value that is
 * typed rather than chosen (an event's time, its place, a file's tags) a {@link LineCard} holding the
 * very controls Details draws. Nothing here writes: every word hands its change to the writer the
 * page already has, the note's one save, with the file's sha1 `base`.
 *
 * **A word that needs the person is heavy** (`needs`): *Overdue, Tue 1 Dec*, *Waiting for you*.
 * Nothing else on the line is. A property that is not set is its name, quiet (`unset`), so it can
 * still be pressed to set it. The line wraps like a sentence where there is less room; under 720px
 * every word is 44px tall, a finger's target.
 */

/** The line: one `group` of words, each a {@link LineItem}, the dots between them drawn by the style. */
export function FileLine({ hook, children }: { hook: string; children: ReactNode }) {
  return (
    <div className="dag-fileline" role="group" aria-label="Properties" data-dag-fileline={hook}>
      {children}
    </div>
  );
}

/**
 * One place on the line: a word, and whatever hangs from it (its card, the date input a menu's
 * *Pick a date…* opens). The dot after it is the style's, so a line that wraps ends on a dot and the
 * next begins with a word, as a sentence does.
 */
export function LineItem({ hook, children }: { hook: string; children: ReactNode }) {
  return (
    <span className="dag-fileline__item" data-dag-fileline-item={hook}>
      {children}
    </span>
  );
}

/**
 * A word on the line, pressed to change it. `needs` makes it heavy; `unset` makes it quiet (the
 * property's name, standing for no value). Refused (`disabled`), it is the words alone.
 */
export const LineWord = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { needs?: boolean; unset?: boolean; popup?: "menu" | "dialog" | false }
>(function LineWord({ needs, unset, popup = "menu", className, children, ...rest }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      className={className ? `dag-fileline__word ${className}` : "dag-fileline__word"}
      aria-haspopup={popup || undefined}
      data-needs={needs ? "" : undefined}
      data-unset={unset ? "" : undefined}
      {...rest}
    >
      {children}
    </button>
  );
});

/** A word that is a fact nobody changes from here (how an event repeats): the same voice, no press. */
export function LineFact({ children, ...rest }: { children: ReactNode } & Record<`data-${string}`, string>) {
  return (
    <span className="dag-fileline__fact" {...rest}>
      {children}
    </span>
  );
}

/**
 * A card that hangs from a word, for a property that is typed rather than picked from a list — an
 * event's time and place, a file's tags. A non-modal dialog, as the page header's popovers are
 * (`HeaderPopover`): opening it puts the focus on its first control, Escape shuts it and hands the
 * focus back to the word, a press outside shuts it. A press in a menu or a colour card opened from
 * inside it (both portalled to `<body>`) does not.
 *
 * Placed under its word inside the line, kept inside the line's width so a word near the right edge
 * of a phone does not put half the card off the screen, and it scrolls with the page.
 */
export function LineCard({
  label,
  anchor,
  hook,
  focus,
  onClose,
  children,
}: {
  label: string;
  /** The word it hangs from, which takes the focus back when it shuts. */
  anchor: HTMLElement | null;
  hook: Readonly<Record<`data-${string}`, string>>;
  /** Which control takes the focus as it opens, when it is not the first: the tags' field. */
  focus?: string;
  onClose(): void;
  children: ReactNode;
}) {
  const card = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<CSSProperties | null>(null);
  const shut = useRef(onClose);
  shut.current = onClose;

  useLayoutEffect(() => {
    const el = card.current;
    const line = el?.closest<HTMLElement>(".dag-fileline");
    if (!el || !anchor || !line) return;
    const place = () => {
      const l = line.getBoundingClientRect();
      const a = anchor.getBoundingClientRect();
      const width = el.offsetWidth;
      const left = Math.max(0, Math.min(a.left - l.left, l.width - width));
      setAt({ left, top: a.bottom - l.top + 4 });
    };
    place();
    addEventListener("resize", place);
    return () => removeEventListener("resize", place);
  }, [anchor]);

  const placed = at !== null;
  useEffect(() => {
    if (!placed) return;
    card.current
      ?.querySelector<HTMLElement>(focus ?? "input:not([disabled]), select, button:not([disabled]), [tabindex='0']")
      ?.focus();
  }, [placed, focus]);

  useEffect(() => {
    const away = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (!t || card.current?.contains(t) || anchor?.contains(t)) return;
      if (t.closest?.("[role='menu'], [data-dag-tag-hues]")) return;
      shut.current();
    };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [anchor]);

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    shut.current();
    if (anchor?.isConnected) anchor.focus();
  };

  return (
    <div
      ref={card}
      className="dag-fileline__card"
      role="dialog"
      aria-label={label}
      style={at ?? { visibility: "hidden" }}
      onKeyDown={onKey}
      {...hook}
    >
      {children}
    </div>
  );
}

/**
 * What a menu opened from a word does as it shuts: a pick made from the keyboard gives the focus back
 * to the word, so the next Tab goes on along the line rather than from the top of the page. A press
 * elsewhere leaves the focus where that press put it.
 */
export function shutMenu(opener: HTMLElement, close: () => void): void {
  const fromMenu = document.activeElement?.closest("[role='menu']");
  close();
  if (fromMenu) requestAnimationFrame(() => opener.isConnected && opener.focus());
}

/** Which word's card is open, and the word, so the card hangs from it and gives it the focus back. */
export function useLineCard<K extends string>() {
  const [open, setOpen] = useState<{ key: K; anchor: HTMLElement } | null>(null);
  return {
    open,
    toggle: (key: K) => (e: { currentTarget: HTMLElement }) => {
      const anchor = e.currentTarget;
      setOpen((was) => (was?.key === key ? null : { key, anchor }));
    },
    close: () => setOpen(null),
  };
}
