/**
 * What a drop onto the board was refused with: a file past this deployment's size limit,
 * a type it does not take, a network that gave out. A drop has no dialog to answer in, so the board
 * says so in the toast stack, for a few seconds or until it is put away — one toast a refusal, so
 * three files refused at once are three lines rather than one card three lines tall.
 *
 * A document event, `dag:upload-problem`, carrying the sentence — `useEditor` raises it and knows
 * nothing about how it is shown.
 *
 * **A board write that did not land carries its next step** (#846, `UploadProblem`): *Try again* for a
 * server that did not answer, *Keep mine* and *Copy my text* for an edit that met another writer's.
 * That toast stays until it is answered or put away, as the note's conflict does, rather than going
 * after a few seconds with the person's text still on the screen and nothing to do about it.
 */
import { useEffect, useState } from "react";
import { AlertCircle } from "lucide-react";

import { Button } from "@/ui/controls";
import { Toast } from "@/ui/Toast";

import { Said } from "./Said";
import type { UploadProblem } from "./problem";

/** How long a refusal stays up when nobody puts it away. */
const SHOWN_FOR = 8000;

/** Puts text on the clipboard: the async API, or the old way where a page may not use it. */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const box = document.createElement("textarea");
    box.value = text;
    box.setAttribute("readonly", "");
    box.style.position = "fixed";
    box.style.opacity = "0";
    document.body.append(box);
    box.select();
    try {
      return document.execCommand("copy");
    } catch {
      return false;
    } finally {
      box.remove();
    }
  }
}

/** *Copy my text*: says it did, or that it could not, in the button itself. */
function CopyMine({ text }: { text: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  return (
    <Button
      size="sm"
      data-dag-upload-copy=""
      onClick={() => void copyText(text).then((ok) => setState(ok ? "copied" : "failed"))}
    >
      {state === "copied" ? "Copied" : state === "failed" ? "Could not copy" : "Copy my text"}
    </Button>
  );
}

export function UploadNotice() {
  /* Each line with a count of how many times it was said, so the same refusal again starts its
     wait again rather than being a second toast saying the same thing. */
  const [said, setSaid] = useState<{ problem: Exclude<UploadProblem, string>; n: number }[]>([]);
  useEffect(() => {
    const on = (e: Event) => {
      const detail = (e as CustomEvent<UploadProblem>).detail;
      const problem = typeof detail === "string" ? { line: detail } : detail;
      if (typeof problem?.line !== "string") return;
      setSaid((was) => {
        const had = was.find((s) => s.problem.line === problem.line);
        return had ? was.map((s) => (s === had ? { problem, n: s.n + 1 } : s)) : [...was, { problem, n: 0 }];
      });
    };
    document.addEventListener("dag:upload-problem", on);
    return () => document.removeEventListener("dag:upload-problem", on);
  }, []);
  const drop = (line: string) => setSaid((was) => was.filter((s) => s.problem.line !== line));
  return (
    <>
      {said.map(({ problem, n }) => {
        const { line, again, keep, copy } = problem;
        const next = Boolean(again || keep || copy);
        return (
          <Toast
            key={line}
            icon={AlertCircle}
            tone="danger"
            role="alert"
            data-dag-upload-problem=""
            title={line}
            /* A refusal with a next step waits to be answered; one with none goes by itself. */
            timeout={next ? undefined : SHOWN_FOR}
            renew={n}
            onTimeout={() => drop(line)}
            onDismiss={() => drop(line)}
            actions={
              next ? (
                <>
                  {again ? (
                    <Button
                      size="sm"
                      data-dag-upload-again=""
                      onClick={() => {
                        drop(line);
                        again();
                      }}
                    >
                      Try again
                    </Button>
                  ) : null}
                  {keep ? (
                    <Button
                      size="sm"
                      data-dag-upload-keep=""
                      onClick={() => {
                        drop(line);
                        keep();
                      }}
                    >
                      Keep mine
                    </Button>
                  ) : null}
                  {copy ? <CopyMine text={copy} /> : null}
                </>
              ) : undefined
            }
          >
            <Said text={line} />
          </Toast>
        );
      })}
    </>
  );
}
