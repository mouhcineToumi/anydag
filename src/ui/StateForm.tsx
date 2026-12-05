import { useEffect, useId, useState, type ReactNode } from "react";

import { Button, type ButtonVariant } from "@/ui/controls";
import { LOADING_BEAT_MS } from "@/ui/tooltipPlace";

/** A `data-*` attribute, as every notice and control carries for the suite. */
type Data = Record<`data-${string}`, string | number | undefined>;

/**
 * The one action a state may offer. **Two is the ceiling** (decision 5.0): a heading, one sentence
 * and at most two ways on, so a dead end never turns into a menu.
 */
export interface StateAction {
  label: string;
  onClick(): void;
  /** The first action is the filled one unless a caller says otherwise. */
  variant?: ButtonVariant;
  data?: Data;
  /** Set while a panel the action opens is open — *Open as text*, and nothing else today. */
  expanded?: boolean;
}

/**
 * The one form for empty, failed and refused pages (#665, decision 5.0).
 *
 * **A heading that says the state, one sentence, and at most two actions**, at the top of the
 * page's reading column where its content would begin. No picture, no centred card, and no
 * spinner: the state is said in the same place and the same words wherever it is met. The heading
 * is the title voice (#663); the sentence is ordinary body text in `slate`; the actions are the
 * chrome's `Button`, so the keyboard and the one focus ring come with them.
 *
 * The reading column is the 650 px one decision 4.0 agreed for text pages. A page that has a column
 * of its own (a note, a table) can lay this one inside it; a state page is this column and nothing
 * else.
 */
export function StateForm({
  title,
  sentence,
  actions = [],
  heading = "h1",
  id,
  role,
  data,
  className,
  children,
}: {
  title: ReactNode;
  sentence: ReactNode;
  actions?: readonly StateAction[];
  /** A page's state is its `h1`; a section inside a page that already has one is an `h2`. */
  heading?: "h1" | "h2";
  id?: string;
  role?: "alert" | "status";
  data?: Data;
  className?: string;
  /** What a state needs below its actions: a failed file's text, its details, a page's own list. */
  children?: ReactNode;
}) {
  const made = useId();
  const titleId = id ?? `dag-state-${made.replace(/:/g, "")}`;
  const shown = actions.slice(0, 2);
  const Heading = heading;
  return (
    <section className={`dag-state${className ? ` ${className}` : ""}`} aria-labelledby={titleId} role={role} {...data}>
      <Heading className="dag-state__title dag-voice-title" id={titleId}>
        {title}
      </Heading>
      <p className="dag-state__sentence dag-voice-row">{sentence}</p>
      {shown.length ? (
        <div className="dag-state__acts">
          {shown.map((action, i) => (
            <Button
              key={`${action.label}-${i}`}
              variant={action.variant ?? (i === 0 ? "primary" : "secondary")}
              aria-expanded={action.expanded}
              onClick={action.onClick}
              {...action.data}
            >
              <span>{action.label}</span>
            </Button>
          ))}
        </div>
      ) : null}
      {children}
    </section>
  );
}

/**
 * A page that is still loading: **the frame draws at once, the body stays blank for the beat, and
 * only a wait that outlasts it says one quiet line** (#665, decision 5.4). On a fast disk the line
 * never draws, which is the point: a local file is read before a placeholder could be read.
 *
 * The beat is `LOADING_BEAT_MS`, beside the tooltip's delay in `tooltipPlace.ts`, because the two
 * are the same promise: long enough that a fast answer does not flash. Depth 6 (#682) settled it at
 * 400 ms.
 */
export function LoadingLine({ label, className, data }: { label: ReactNode; className?: string; data?: Data }) {
  const shown = useAfterBeat();
  if (!shown) return null;
  return (
    <p className={`dag-state__loading${className ? ` ${className}` : ""}`} role="status" data-dag-loading="" {...data}>
      {label}
    </p>
  );
}

/** A whole page that is loading: the same quiet line, at the top of the reading column. */
export function PageLoading({ label, className, data }: { label: ReactNode; className?: string; data?: Data }) {
  return (
    <div className={`dag-state dag-state--loading${className ? ` ${className}` : ""}`} data-dag-loading-page="">
      <LoadingLine label={label} data={data} />
    </div>
  );
}

/** True once the beat has passed since the component mounted. */
function useAfterBeat(): boolean {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setShown(true), LOADING_BEAT_MS);
    return () => clearTimeout(timer);
  }, []);
  return shown;
}

/**
 * Work with a length: a count and a bar, where it was asked for (decision 5.4). The count is a
 * fact beside the label, so it lives in the fact voice; the bar is decoration for the eye and is
 * `aria-hidden`, with the same numbers in words.
 */
export function Progress({
  label,
  done,
  total,
  className,
  data,
}: {
  label: ReactNode;
  done: number;
  total: number;
  className?: string;
  data?: Data;
}) {
  const share = total > 0 ? Math.min(100, Math.max(0, (done / total) * 100)) : 0;
  return (
    <div className={`dag-progress${className ? ` ${className}` : ""}`} role="status" data-dag-progress="" {...data}>
      <span className="dag-progress__label">{label}</span>
      <span className="dag-progress__count dag-voice-fact">
        {done} of {total}
      </span>
      <span className="dag-progress__bar" aria-hidden="true">
        <span className="dag-progress__fill" style={{ width: `${share}%` }} />
      </span>
    </div>
  );
}
