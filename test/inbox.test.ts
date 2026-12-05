import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { BoardTree } from "@/board/useBoard";
import { InboxView } from "@/ui/Inbox";

/**
 * Inbox (T4.0, T5.0): the place of its own — the tasks in state Inbox, the four answers on the row
 * in hand, and the one form for an empty place (#665). The drawing is
 * `docs/design-refresh/tasks/05-screens/screens.html`, *Inbox and Projects*.
 */

const list = (tasks: BoardTree["tasks"], extra: Partial<BoardTree> = {}): BoardTree => ({
  loaded: true,
  fresh: true,
  boards: [],
  folders: [],
  notes: Object.keys(tasks),
  titles: Object.fromEntries(Object.keys(tasks).map((n) => [n, n.slice(n.lastIndexOf("/") + 1)])),
  tasks,
  projects: {},
  joins: {},
  events: {},
  tags: {},
  created: {},
  ids: {},
  quizzes: [],
  questions: {},
  tables: [],
  files: [],
  sizes: {},
  ...extra,
});

const render = (tree: BoardTree) =>
  renderToStaticMarkup(
    createElement(InboxView, {
      header: (parts) => createElement("header", null, parts.children),
      list: tree,
      onOpen: () => {},
    }),
  );

describe("Inbox", () => {
  it("says it is empty in the one form for an empty state: what it is, one sentence, one action", () => {
    const html = render(list({}));
    expect(html).toContain("data-dag-inbox-empty");
    expect(html).toContain("Inbox is empty");
    expect(html).toContain("A task caught from anywhere waits here until you decide what it is.");
    /* One action, and it makes a task. */
    const empty = html.slice(html.indexOf("data-dag-inbox-empty"));
    expect(empty.slice(0, empty.indexOf("</section>")).match(/<button/g)).toHaveLength(1);
    expect(html.match(/data-dag-inbox-new/g)).toHaveLength(1);
  });

  it("lists the tasks in state Inbox only, newest first, with the four answers on the row", () => {
    const html = render(
      list({
        "Tasks/Ask Sara": { state: "inbox", number: 39, changed: 1_000 },
        "Tasks/Call back": { state: "inbox", number: 40, changed: 2_000 },
        "Tasks/Ship it": { state: "todo", number: 41, changed: 3_000 },
      }),
    );
    expect(html).toContain('data-dag-tasks="inbox"');
    expect(html).toContain('data-dag-task-row="Tasks/Ask Sara"');
    expect(html).toContain('data-dag-task-row="Tasks/Call back"');
    expect(html).not.toContain('data-dag-task-row="Tasks/Ship it"');
    expect(html).toContain("2 to decide");
    expect(html.indexOf("Tasks/Call back")).toBeLessThan(html.indexOf("Tasks/Ask Sara"));
    /* The four answers, once each, in the drawing's order. */
    for (const answer of ["this-week", "todo", "backlog", "cancel"]) {
      expect(html).toContain(`data-dag-task-answer="${answer}"`);
    }
    expect(html.match(/data-dag-task-answers/g)).toHaveLength(2);
  });
});
