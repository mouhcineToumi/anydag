import { createContext, useContext, type ReactNode } from "react";

import { StateForm } from "@/ui/StateForm";

/**
 * Whether the listing (`/__board/list`) could not be read, and how to ask for it again (#851).
 *
 * `useBoardList` holds the answer for the whole window and `App` provides it here, so a page that is
 * drawn from the listing — All tasks, the Calendar — can say a first read that failed without the
 * flag being threaded through every page between. The default is a listing that is fine: a page
 * drawn outside the app (a read-only view, a test) never says a problem it was not told.
 */
export interface ListProblem {
  /** The last ask for the listing did not answer. */
  failed: boolean;
  /** Ask again now: the form's *Try again*. */
  retry(): void;
}

const Problem = createContext<ListProblem>({ failed: false, retry: () => undefined });

/** `App`'s: the window's one listing, as it is being read. */
export function ListProblemProvider({ value, children }: { value: ListProblem; children: ReactNode }) {
  return <Problem.Provider value={value}>{children}</Problem.Provider>;
}

export const useListProblem = (): ListProblem => useContext(Problem);

/** The one sentence a listing that did not answer is said in, wherever it is met. */
export const LIST_NOT_READ = "AnyDag's server isn't answering. Nothing you saved is lost.";

/**
 * A page's first read of the listing failed and there is no kept copy to draw: **the state form, in
 * the page's reading column, with its way on** (#851, #665). Not a loading line that never ends and
 * not an empty page that reads as an empty vault.
 */
export function ListNotRead({
  title,
  heading,
  className,
  data,
}: {
  /** What could not be read: *Can't read your tasks*. */
  title: string;
  heading?: "h1" | "h2";
  className?: string;
  data?: Record<`data-${string}`, string | undefined>;
}) {
  const { retry } = useListProblem();
  return (
    <StateForm
      title={title}
      sentence={LIST_NOT_READ}
      role="alert"
      heading={heading}
      className={className}
      actions={[{ label: "Try again", onClick: retry, data: { "data-dag-list-retry": "" } }]}
      data={{ "data-dag-list-failed": "", ...data }}
    />
  );
}
