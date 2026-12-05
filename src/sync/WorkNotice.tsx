import { Cloud, CloudAlert } from "lucide-react";
import { useEffect } from "react";

import { Button } from "@/ui/controls";
import { askPage } from "@/ui/chrome";
import { Toast } from "@/ui/Toast";

import { CODE_LOST, endedWords } from "./status";
import { useSyncStatus } from "./useSyncStatus";
import { neverBegan, restoreWork, seenWork, useSyncWork, watched, type SyncWork } from "./work";

/** How long a link that finished cleanly says so. One with something left to do stays. */
const SHOWN_MS = 8000;
/** How long a watched link may leave the vault unlinked before it is said not to have started. */
const BEGIN_MS = 30_000;

/**
 * How a long link ended, said in a toast when Settings was not there to show it (#678): a failure
 * leads with what did not happen and stays; a recovery code that is owed stays and opens the pane
 * that shows it. Drawn by `Shell`, so it is on every page, and above a dialog.
 */
export function SyncWorkNotice() {
  const work = useSyncWork();
  useEffect(restoreWork, []);
  return (
    <>
      {work?.watching ? <Watch /> : null}
      {work?.unsaid ? <Ending work={work} /> : null}
    </>
  );
}

/** A link a page load carried here: its end is read off this vault's status. */
function Watch() {
  const status = useSyncStatus();
  const unlinked = status?.state === "unlinked";
  useEffect(() => {
    if (status) watched(status);
  }, [status]);
  useEffect(() => {
    if (!unlinked) return;
    const timer = setTimeout(neverBegan, BEGIN_MS);
    return () => clearTimeout(timer);
  }, [unlinked]);
  return null;
}

function Ending({ work }: { work: SyncWork }) {
  const owesCode = work.recovery !== null;
  const words =
    work.phase === "lost"
      ? CODE_LOST
      : endedWords({ mode: work.mode, linked: work.linked, problem: work.problem, owesCode, conflicts: work.conflicts });
  const failed = work.phase !== "done";
  const clean = !failed && !owesCode && work.conflicts === 0;
  return (
    <Toast
      icon={failed ? CloudAlert : Cloud}
      tone={failed ? "danger" : "plain"}
      role={failed ? "alert" : "status"}
      data-dag-sync-ended={work.phase}
      title={words}
      {...(clean ? { timeout: SHOWN_MS, onTimeout: seenWork } : {})}
      onDismiss={seenWork}
      actions={
        clean ? undefined : (
          <Button data-dag-sync-ended-open="" onClick={() => askPage("settings", "sync")}>
            {owesCode ? "Show the code" : "Open Sync"}
          </Button>
        )
      }
    >
      {words}
    </Toast>
  );
}
