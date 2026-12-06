import { AlertCircle, GitMerge } from "lucide-react";

import type { DocFile, DocFileKind } from "./docFile";
import { Button } from "./controls";
import { Toast } from "./Toast";

/**
 * What a table or a quiz says of a save that did not land (#849): the note's two toasts, in the
 * alert role and the app's one stack (#208), where each used to have a line or a box of its own.
 *
 * - **The server did not answer**: *Not saved yet*, which says the page tries again by itself, as
 *   the note's does. It stays for as long as it is true. What was typed stays on the screen.
 * - **Both writers changed the same lines**: *Keep mine* or *Use theirs*, and nothing is written
 *   until one is chosen.
 *
 * A note's own are in `NoteView.tsx` (its editor holds blocks, so its state is its own); the words
 * and the hooks here are the same, with the kind of file in the sentence.
 */

const NOUN: Record<DocFileKind, string> = { quiz: "quiz", table: "table" };

const docFailedLine = "Not saved yet: the server did not answer. Trying again in a moment.";
const docConflictLine = (kind: DocFileKind): string => `This ${NOUN[kind]} was changed somewhere else, where you were writing.`;

export function DocSaveToasts({ kind, file }: { kind: DocFileKind; file: DocFile }) {
  const state = file.state;
  if (state.status === "ready" && state.failed) {
    return (
      <Toast icon={AlertCircle} tone="danger" role="alert" data-dag-doc-failed="" title={docFailedLine}>
        {docFailedLine}
      </Toast>
    );
  }
  if (state.status === "conflict") {
    const line = docConflictLine(kind);
    return (
      <Toast
        icon={GitMerge}
        tone="accent"
        role="alert"
        data-dag-doc-conflict=""
        title={line}
        actions={
          <>
            <Button data-dag-doc-keep="" onClick={file.keepMine}>
              Keep mine
            </Button>
            <Button data-dag-doc-theirs="" onClick={file.useTheirs}>
              Use theirs
            </Button>
          </>
        }
      >
        {line}
      </Toast>
    );
  }
  return null;
}
