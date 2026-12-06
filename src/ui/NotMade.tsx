import type { LucideIcon } from "lucide-react";

import { Button } from "@/ui/controls";

import { Toast, ToastName, ToastWords } from "./Toast";

/**
 * What a create that did not land says, wherever it was typed (#665, #208): a toast in the alert
 * role, *Not made: <title>. <why>*, with *Try again* and a ×. The quick capture (`capture.tsx`) and
 * the New task row of All tasks (`NewTask.tsx`) draw this one, so a refusal reads the same from
 * both and the suite finds it by one hook, `data-dag-caught-refused`.
 *
 * `title` is what was typed, shown as the capture's names are (it gives way in the middle). `why` is
 * `boardCall`'s sentence: the server's own for a refusal, the app's for a server that did not answer.
 */
export function NotMadeToast({
  icon,
  title,
  why,
  onRetry,
  onDismiss,
}: {
  icon: LucideIcon;
  title: string;
  why: string;
  /** *Try again*: the caller drops the toast and makes it again. */
  onRetry(): void;
  onDismiss(): void;
}) {
  return (
    <Toast
      icon={icon}
      tone="danger"
      role="alert"
      data-dag-caught-refused=""
      title={`Not made: ${title}. ${why}`}
      onDismiss={onDismiss}
      actions={
        <Button size="sm" data-dag-caught-retry="" onClick={onRetry}>
          Try again
        </Button>
      }
    >
      <ToastWords>Not made: </ToastWords>
      <ToastName text={title} />
      <ToastWords>{`. ${why}`}</ToastWords>
    </Toast>
  );
}
