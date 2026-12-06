/**
 * What `dag:upload-problem` carries (`UploadNotice` draws it): a sentence, or a sentence with the
 * next step the person can take (#846).
 *
 * A board write that did not land is told with its way on — *Try again* for a server that did not
 * answer; *Keep mine* and *Copy my text* for an edit that met another writer's — the way the note's
 * save and the quick capture's refusal are (`data-dag-note-failed`, `data-dag-caught-refused`).
 * A bare string is a refusal with nothing to offer, and stays a toast that goes by itself.
 */
export type UploadProblem =
  | string
  | {
      line: string;
      /** Send the change again. */
      again?(): void;
      /** Put the person's change over the other writer's. */
      keep?(): void;
      /** What the person typed, for the clipboard. */
      copy?: string;
    };

/** Says a problem to the toast stack. */
export function sayProblem(problem: UploadProblem): void {
  document.dispatchEvent(new CustomEvent("dag:upload-problem", { detail: problem }));
}
