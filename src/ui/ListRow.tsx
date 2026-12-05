import { Check } from "lucide-react";
import type { HTMLAttributes, ReactNode, Ref } from "react";

/**
 * One list row (#664, decisions 4.0 and 5.0 of the design refresh): a line of a page's list — a
 * task, a line in the Trash, and later a file on Home and a search result. It has four slots, left
 * to right: a **mark** (a status, a kind), the **name** (which grows and ellipsises), quiet **facts**,
 * and at the **end** a date or a state.
 *
 * **Each state is told by its own means, never by hue alone**, so two can show at once and every one
 * reads in greyscale. `chrome/04-file-lists.css` draws them; a list's own stylesheet only lays its
 * slots out.
 *
 * | State | Prop | Means |
 * |---|---|---|
 * | under the pointer | (`:hover`) | the lightest fill |
 * | current | `current` | a darker fill and the heavy weight; `aria-current` |
 * | selected, as one of several | `selected` | the accent's tint, an accent outline and an accent tick |
 * | focus | (a `dag-listrow__main` control's `:focus-visible`) | the one ring, inside the row |
 * | needs you | `needs` | **the caller says it in words** at the end (*Overdue, Tue 1 Dec*), and those words are heavy; the name stays regular (#723) |
 * | done | `done` | the mark filled (the list's stylesheet fills its glyph) and the name quiet; no line through it |
 * | refused | `refused` | dimmed, and the reason in words at the end |
 *
 * The state attributes are the ones the e2e suite already reads (`data-selected`, `data-done`), on
 * the row's root, always scoped by `dag-listrow` in the CSS. Every other attribute passes through,
 * so a list keeps its own `data-dag-*` hooks and handlers on the row.
 */
export type ListRowProps = Omit<HTMLAttributes<HTMLElement>, "children"> & {
  /** `li` inside a `<ul>`; `div` (with `role="listitem"`) where a list is placed by offset. */
  as?: "div" | "li";
  rowRef?: Ref<HTMLElement>;
  mark?: ReactNode;
  name: ReactNode;
  facts?: ReactNode;
  end?: ReactNode;
  current?: boolean;
  selected?: boolean;
  needs?: boolean;
  done?: boolean;
  /** Why the row cannot be acted on, in words (*Read only*). The row dims and says it at its end. */
  refused?: string;
};

const on = (b: boolean | undefined) => (b ? "" : undefined);

export function ListRow({
  as = "div",
  rowRef,
  mark,
  name,
  facts,
  end,
  current,
  selected,
  needs,
  done,
  refused,
  className,
  ...rest
}: ListRowProps) {
  const Tag = as;
  return (
    <Tag
      ref={rowRef as Ref<HTMLDivElement & HTMLLIElement>}
      className={className ? `dag-listrow ${className}` : "dag-listrow"}
      aria-current={current ? "true" : undefined}
      data-current={on(current)}
      data-selected={on(selected)}
      data-needs={on(needs)}
      data-done={on(done)}
      data-refused={on(!!refused)}
      {...rest}
    >
      {selected ? (
        <span className="dag-listrow__tick" data-dag-listrow-tick="" aria-hidden="true">
          <Check size={12} strokeWidth={3} />
        </span>
      ) : null}
      {mark ? <span className="dag-listrow__mark">{mark}</span> : null}
      <span className="dag-listrow__name">{name}</span>
      {facts ? <span className="dag-listrow__facts dag-voice-fact">{facts}</span> : null}
      {refused ? (
        <span className="dag-listrow__reason dag-voice-fact" data-dag-listrow-refused="">
          {refused}
        </span>
      ) : null}
      {end ? <span className="dag-listrow__end">{end}</span> : null}
    </Tag>
  );
}
