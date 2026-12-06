import { TriangleAlert } from "lucide-react";
import { useState, useSyncExternalStore } from "react";

import { onSettingsUnread, readSettingsAgain, settingsUnread, settingsUnreadSeen } from "@/settings/sync";
import { Button } from "@/ui/controls";
import { Toast } from "@/ui/Toast";

const WORDS = "Settings not read. Using this browser's copy.";

/**
 * **A failed first read of the saved settings, said once** (#851). `pull()` runs before the app
 * mounts, so it cannot say anything itself: it leaves the answer in `src/settings/sync.ts`, and this
 * toast, drawn by `Shell`, says it as soon as the app is up — what happened and what the app is
 * doing about it in one line, and *Try again*, which reads the saved copies once more and loads the
 * page again with them when they answer. A write's problem is a toast in the alert role (`DESIGN.md`,
 * *Toast*); this is the read's, told once and kept until it is answered or dismissed.
 */
export function SettingsUnread() {
  const unread = useSyncExternalStore(onSettingsUnread, settingsUnread, () => false);
  const [asking, setAsking] = useState(false);
  /* The ask that failed again renews the toast, so a press that changes nothing still shows it was heard. */
  const [tries, setTries] = useState(0);
  if (!unread) return null;
  const again = () => {
    setAsking(true);
    void readSettingsAgain().then((read) => {
      if (read) return;
      setAsking(false);
      setTries((n) => n + 1);
    });
  };
  return (
    <Toast
      icon={TriangleAlert}
      tone="danger"
      role="alert"
      data-dag-settings-unread=""
      title={WORDS}
      renew={tries}
      onDismiss={settingsUnreadSeen}
      actions={
        <Button data-dag-settings-unread-retry="" busy={asking} busyLabel="Reading…" onClick={again}>
          Try again
        </Button>
      }
    >
      {WORDS}
    </Toast>
  );
}
