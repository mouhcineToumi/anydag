import { Plus, Redo2, Trash2, Undo2, Upload, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { sealId } from "@/board/envelope";
import type { BoardTree } from "@/board/useBoard";
import { History } from "@/edit/history";
import { typing } from "@/edit/useEditor";
import { fileStem, saveFile } from "@/export/save";
import { splitNote } from "@/note/format";
import { Backlinks } from "@/refs/Backlinks";
import { clearTarget, useTarget } from "@/refs/target";
import { csvTab, tabCsv } from "@/table/csv";
import { FILTER_OPS, parseTable, type FilterOp, type FilterRule, type SortKey, type Tab, type Table } from "@/table/parse";
import { viewRows } from "@/table/values";
import { TableError, addTab, moveTab, removeTab, setTab, stampTable } from "@/table/write";
import { Button } from "@/ui/controls";
import { ExportButton, TABLE_EXPORTS, exportRows } from "@/ui/Export";
import { FileProblem } from "@/ui/FileProblem";
import { DisplayPopover } from "@/ui/HeaderPopover";
import { PageFoot } from "@/ui/PageFoot";
import { PageLoading, StateForm } from "@/ui/StateForm";
import { refuseLocked, useLocked } from "@/settings/lock";
import { Toolbar, type PageHeaderParts } from "@/ui/Toolbar";
import type { MoreItem } from "@/ui/PageMore";
import { useDocFile } from "@/ui/docFile";
import { DocSaveToasts } from "@/ui/DocSaveToasts";
import { leaf } from "@/ui/tree";
import { TableFrame, keysOf, rowCount, tablePart } from "@/view/TableRead";

import { type FilterDraft, type FilterTest, draftOf, retest, rulesToWrite, sameRules } from "./filters";
import { Grid, type At, type Edit, type GridHandle } from "./Grid";
import { ProblemList } from "./ProblemList";
import { aboveGrid, countByTab, problemsOf, repair, tabOfProblem, type Fix, type Problem } from "./problems";

/**
 * A table's own page — `?table=<name>&tab=<id>`.
 *
 * **It is the page header over the grid, full width, with the document's tabs along the foot** (#680,
 * decision 5.0), and no bar of its own. The header has the title, the backlinks, Export, **Display** —
 * the tab's sort and filter — and **New row**, its main action; Undo, Redo and Import CSV are in More.
 * Above the grid, as words, how many rows show of how many and how many problems the file has.
 *
 * **There is no Source here.** The file's problems are said in words where they apply (`problems.ts`):
 * a tab's above its grid, a column's on its header, a row's — and its cells' — on its number, each with
 * the button that mends it, and the line above the grid says how many and takes you to the first.
 *
 * **Every change is a writer over the text**, applied to what the page holds after `stampTable` has
 * given everything without an id one: so the grid can address a row by its place on screen and the
 * write names it by id, and the other writer's edit to any other row survives the merge. The file
 * is kept by `useDocFile` — the quiz's controller: a `put` against the sha1 last seen, a 409 merged
 * line by line, and *Keep mine* or *Use theirs* when the two touched one line.
 *
 * **ctrl+Z is a version of the file**, the board's rule (`src/edit/history.ts`): each write keeps the
 * text before it and after it, and a stack whose top is not what the page now holds — another
 * writer's change adopted — is dropped rather than applied over it.
 */

const ICON = { size: 14, strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** The rows a filter says, as a person reads them; `=` with nothing after it is "is empty". */
const OP_LABEL: Readonly<Record<FilterOp, string>> = {
  "=": "is",
  "!=": "is not",
  "~": "contains",
  "!~": "does not contain",
  ">": ">",
  ">=": "≥",
  "<": "<",
  "<=": "≤",
};

/** A tab's id once `stampTable` has run, from its key in the strip — `#2` is the second tab. */
function tabIdIn(table: Table, key: string): string | undefined {
  const at = /^#(\d+)$/.exec(key);
  return at ? table.tabs[Number(at[1]) - 1]?.id : table.tabs.find((t) => t.id === key)?.id;
}

/** The tab a key names in a table, or by its place for a key made before it had an id. */
function tabFor(table: Table, key: string | null): Tab | undefined {
  if (key === null) return table.tabs[0];
  const i = keysOf(table.tabs).indexOf(key);
  if (i !== -1) return table.tabs[i];
  const at = /^#(\d+)$/.exec(key);
  return (at ? table.tabs[Number(at[1]) - 1] : undefined) ?? table.tabs[0];
}

/** An id a writer may address: one that names exactly one thing — two, and a write would land on the first. */
function only(id: string | undefined, all: readonly { id?: string }[], what: string): string {
  if (!id) throw new TableError(`that ${what} is not here any more`);
  if (all.filter((x) => x.id === id).length > 1)
    throw new TableError(`two ${what}s share the id \`${id}\`: give one its own first, from the problem marked on it`);
  return id;
}

export function TablePage({
  name,
  list,
  tab: tabParam,
  onTab,
  onBrowse,
  onTrash,
  onHome,
  snapshot,
  children,
}: {
  name: string;
  list: BoardTree;
  /** The tab in the address, or `null` for the first. */
  tab: string | null;
  onTab(tab: string | null): void;
  onBrowse(): void;
  onTrash(): void;
  onHome(): void;
  snapshot: boolean;
  /** The cards the sidebar asks a page for. */
  children?: ReactNode;
}) {
  const file = useDocFile("table", name);
  /* Read only: the grid takes no edit, and `write` below refuses as the floor under it. */
  const locked = useLocked() && !snapshot;
  const lockedRef = useRef(locked);
  lockedRef.current = locked;
  const table = useMemo(() => parseTable(file.text), [file.text]);
  const loadProblem = file.state.status === "problem" ? file.state.problem : null;
  const ready = file.state.status === "ready" || file.state.status === "conflict";
  const problems = useMemo(() => (ready ? problemsOf(file.text, table) : []), [ready, file.text, table]);
  const title = list.titles[name] ?? splitNote(file.text).title ?? leaf(name);
  const id = list.ids[name];
  const [problem, setProblem] = useState<string | null>(null);
  const history = useRef(new History());
  /* What the page holds now — ahead of `file.text` between a write and the render it causes, so two
     writes in one tick (a paste, then its selection) each start from the other's answer. */
  const latest = useRef(file.text);
  const seen = useRef(file.text);
  if (seen.current !== file.text) {
    seen.current = file.text;
    latest.current = file.text;
  }

  const tabKeys = useMemo(() => keysOf(table.tabs), [table]);
  /* The count on each tab in the strip, so a problem on a tab nobody is looking at shows. */
  const flags = useMemo(() => {
    const counts = countByTab(problems, table.tabs.length);
    return Object.fromEntries(tabKeys.map((k, i) => [k, counts[i]!]));
  }, [problems, table, tabKeys]);
  const current = ready ? tabFor(table, tabParam) : undefined;
  const currentKey = current ? tabKeys[table.tabs.indexOf(current)]! : null;

  /* A tab chosen before it had an id is named by its place; once a write has given it one, the
     address says the id, which survives the tabs being reordered. */
  useEffect(() => {
    if (current?.id && tabParam !== null && tabParam !== current.id) onTab(current.id);
  }, [current?.id, tabParam, onTab]);

  useEffect(() => {
    if (!problem) return;
    const t = setTimeout(() => setProblem(null), 6000);
    return () => clearTimeout(t);
  }, [problem]);

  /* Whatever scripts wait on: the page has its table. */
  useEffect(() => {
    if (!ready) return;
    document.documentElement.dataset.dagReady = "1";
    return () => {
      delete document.documentElement.dataset.dagReady;
    };
  }, [ready]);

  /** One change to the whole text, after every id is given. Refused writes say so, briefly. */
  const write = useCallback(
    (f: (text: string, stamped: Table) => string, key?: string) => {
      if (lockedRef.current) return void refuseLocked();
      const before = latest.current;
      const stamped = stampTable(before);
      let next: string;
      try {
        next = f(stamped, parseTable(stamped));
      } catch (e) {
        if (e instanceof TableError) {
          setProblem(`Not written: ${e.message}.`);
          return;
        }
        throw e;
      }
      if (next === before) return;
      history.current.push({ text: before, base: before }, { text: next, base: next }, key);
      latest.current = next;
      file.change(next);
    },
    [file],
  );

  /** The grid's writes: its positions in the tab it shows, turned into ids over the stamped text. */
  const edit = useCallback<Edit>(
    (f, key) => {
      if (currentKey === null) return;
      write((text, stamped) => {
        const tabId = only(tabIdIn(stamped, currentKey), stamped.tabs, "tab");
        const tab = stamped.tabs.find((t) => t.id === tabId)!;
        const at: At = {
          tab: tabId,
          row: (i) => only(tab.rows[i]?.id, tab.rows, "row"),
          col: (i) => only(tab.columns[i]?.id, tab.columns, "column"),
        };
        return f(text, at);
      }, key);
    },
    [currentKey, write],
  );

  /** One repair a problem offers, written like any other change — so it is one undo. */
  const fix = useCallback(
    (p: Problem, f: Fix) => {
      /* A refusal that sent the person to this button is answered by pressing it. */
      setProblem(null);
      write((text) => repair(text, p, f));
    },
    [write],
  );

  /* *Show*: the tab the first problem is on, then its mark brought into view. */
  const [revealing, setRevealing] = useState(false);
  const showProblems = () => {
    const here = current ? table.tabs.indexOf(current) : -1;
    const first = problems.find((p) => tabOfProblem(p) === here) ?? problems[0];
    if (!first) return;
    const t = tabOfProblem(first);
    if (t !== null && t !== here) onTab(tabKeys[t]!);
    setRevealing(true);
  };
  useEffect(() => {
    if (!revealing) return;
    setRevealing(false);
    const mark = document.querySelector<HTMLElement>("[data-dag-grid-flag]");
    mark?.scrollIntoView({ block: "center", inline: "center" });
    mark?.focus();
  }, [revealing, currentKey]);

  const restore = useCallback(
    (which: "undo" | "redo") => {
      if (lockedRef.current) return void refuseLocked();
      const back = which === "undo" ? history.current.undo(latest.current) : history.current.redo(latest.current);
      if (back === null) return;
      latest.current = back;
      file.change(back);
    },
    [file],
  );

  /* ctrl+Z and ctrl+shift+Z (or ctrl+Y), while the caret is in no field — a field's own undo is the field's. */
  useEffect(() => {
    if (snapshot) return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || typing(e.target)) return;
      const k = e.key.toLowerCase();
      if (k === "z") {
        e.preventDefault();
        restore(e.shiftKey ? "redo" : "undo");
      } else if (k === "y") {
        e.preventDefault();
        restore("redo");
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [snapshot, restore]);

  /* A reference or a search result naming a tab and a row: the tab opened, the row marked. */
  const target = useTarget();
  const [mark, setMark] = useState<{ tab: string; index: number } | null>(null);
  useEffect(() => {
    if (!target || !ready) return;
    const part = tablePart(target);
    const tab = part.tab
      ? table.tabs.find((t) => t.id === part.tab)
      : part.line !== undefined
        ? table.tabs.find((t) => t.rows.some((r) => r.line === part.line))
        : undefined;
    if (tab) {
      const key = tabKeys[table.tabs.indexOf(tab)]!;
      if (key !== currentKey) onTab(key);
      const index = tab.rows.findIndex((r) => (part.row ? r.id === part.row : r.line === part.line));
      if (index !== -1) setMark({ tab: key, index });
    }
    clearTarget();
  }, [target, ready, table, tabKeys, currentKey, onTab]);

  /* -- the tabs ---------------------------------------------------------------------------------- */

  const tabEdit = useMemo(
    () => ({
      add() {
        let made: string | null = null;
        write((text, stamped) => {
          const names = new Set(stamped.tabs.map((t) => t.name));
          let n = stamped.tabs.length + 1;
          while (names.has(`Tab ${n}`)) n++;
          const added = addTab(text, {
            name: `Tab ${n}`,
            columns: [{ name: "Name" }],
            rows: [{ cells: [""] }, { cells: [""] }, { cells: [""] }],
          });
          made = added.id;
          return added.text;
        });
        if (made) onTab(made);
      },
      rename(key: string, next: string) {
        write((text, stamped) => setTab(text, only(tabIdIn(stamped, key), stamped.tabs, "tab"), { name: next }));
      },
      remove(key: string) {
        write((text, stamped) => removeTab(text, only(tabIdIn(stamped, key), stamped.tabs, "tab")));
        if (key === currentKey) onTab(null);
      },
      reorder(key: string, before: string | null) {
        write((text, stamped) =>
          moveTab(
            text,
            only(tabIdIn(stamped, key), stamped.tabs, "tab"),
            before === null ? null : only(tabIdIn(stamped, before), stamped.tabs, "tab"),
          ),
        );
      },
    }),
    [write, onTab, currentKey],
  );

  /* -- CSV in and out ------------------------------------------------------------------------------ */

  /* The grid's own *New row*, for the header's: the one writer, and the new row selected. */
  const grid = useRef<GridHandle>(null);

  const picker = useRef<HTMLInputElement>(null);
  const importCsv = useCallback(
    async (f: File) => {
      const csv = await f.text();
      const { columns, rows } = csvTab(csv);
      if (columns.length === 0) {
        setProblem(`${f.name} has no header row to make columns of.`);
        return;
      }
      let made: string | null = null;
      write((text) => {
        const added = addTab(text, { name: f.name.replace(/\.(csv|tsv|txt)$/i, "") || "Imported", columns, rows });
        made = added.id;
        return added.text;
      });
      if (made) onTab(made);
    },
    [write, onTab],
  );

  const exportTable = useCallback(
    async (kind: "csv" | "md") => {
      await file.flush();
      if (kind === "md") {
        saveFile(`${fileStem(name)}.table.md`, id ? sealId(latest.current, id) : latest.current, "text/markdown");
        return;
      }
      if (!current) throw new Error("This table has no tab to export yet.");
      const stem = fileStem(name);
      const which = table.tabs.length > 1 ? `-${fileStem(current.name) || "tab"}` : "";
      saveFile(`${stem}${which}.csv`, tabCsv(current), "text/csv");
    },
    [file, name, id, current, table.tabs.length],
  );

  if (snapshot) {
    if (file.state.status === "loading") return null;
    if (loadProblem)
      return (
        <div className="dag-app dag-app--table">
          <FileProblem kind="table" name={name} problem={loadProblem} />
        </div>
      );
    return <TableFrame name={name} text={file.text} bar={null} />;
  }

  const here = current ? table.tabs.indexOf(current) : -1;
  const above = aboveGrid(problems, here);
  const shown = current ? viewRows(current).length : 0;

  let body: ReactNode;
  if (file.state.status === "loading")
    body = <PageLoading label={`Reading “${name}”…`} className="dag-tablepage dag-tablepage--loading" />;
  else if (loadProblem)
    body = (
      <FileProblem
        kind="table"
        name={name}
        problem={loadProblem}
        onSearch={onBrowse}
        onTrash={onTrash}
        onHome={onHome}
        onRetry={loadProblem.reason === "unreachable" ? file.retry : undefined}
      />
    );
  else if (!current)
    body = (
      <StateForm
        title="This table has no tabs yet"
        sentence="A tab is one sheet of rows, with its own columns and views."
        actions={locked ? [] : [{ label: "Add a tab", onClick: tabEdit.add, data: { "data-dag-tablepage-add-tab": "" } }]}
        data={{ "data-dag-tablepage-none": "" }}
        className="dag-tablepage__none"
      />
    );
  else
    body = (
      <div className="dag-tablepage__scroll">
        <Grid
          handle={grid}
          key={table.tabs.indexOf(current)}
          tab={current}
          edit={edit}
          readOnly={locked}
          onRefused={refuseLocked}
          mark={mark && mark.tab === currentKey ? mark.index : null}
          problems={{ list: problems, tab: here, onFix: fix }}
        />
      </div>
    );

  /* The header's *Display* and *New row* are the tab's, so a page with no tab to show has neither. */
  const tabParts: Pick<PageHeaderParts, "display" | "action"> = current
    ? {
        display: () => <TableDisplay tab={current} write={edit} />,
        action: locked ? undefined : newRow(() => grid.current?.addRow()),
      }
    : {};

  return (
    <div className="dag-app dag-app--table" data-dag-tablepage={name}>
      <Toolbar
        boardName={loadProblem ? null : name}
        title={loadProblem ? undefined : title}
        kind={loadProblem ? undefined : "table"}
        onBoards={onBrowse}
        more={[
          ...historyRows(ready, locked, history.current, restore),
          /* A tab from a CSV file, beside the exports it is the other half of. */
          ...(ready
            ? [
                {
                  key: "import-csv",
                  label: "Import CSV",
                  icon: Upload,
                  hook: "data-dag-tablepage-import",
                  title: "Add a tab from a CSV file",
                  onSelect: () => picker.current?.click(),
                  disabled: locked,
                  split: true,
                },
              ]
            : []),
          /* A one-tab table draws no foot, so a second tab is made from here, as a one-page board's
             second page is. Once there are two, the foot's own *Add tab* does it. */
          ...addTabRow(ready, table.tabs.length, locked, tabEdit.add),
          ...(id ? exportRows(TABLE_EXPORTS, exportTable) : []),
        ]}
        {...tabParts}
      >
        <Backlinks id={id} />
        {id ? <ExportButton key={name} what="table" options={TABLE_EXPORTS} onExport={exportTable} /> : null}
      </Toolbar>
      <DocSaveToasts kind="table" file={file} />
      {ready ? (
        <TableFacts
          count={current ? rowCount(shown, current.rows.length) : null}
          said={problem}
          problems={problems.length}
          onShow={showProblems}
        />
      ) : null}
      {above.length ? (
        <div className="dag-tablepage__issues" data-dag-tablepage-issues="">
          <ProblemList problems={above} disabled={locked} onFix={fix} />
        </div>
      ) : null}
      {table.description ? <p className="dag-tablepage__description">{table.description}</p> : null}
      {body}
      {ready && table.tabs.length > 1 && currentKey ? (
        <PageFoot
          pages={table.tabs.map((t, i) => ({ id: tabKeys[i]!, name: t.name }))}
          page={currentKey}
          onPage={onTab}
          edit={locked ? undefined : tabEdit}
          flags={flags}
          noun="tab"
        />
      ) : null}
      {/* Outside the toolbar, where it would sit between Import and Export and part their spacing. */}
      <input
        ref={picker}
        type="file"
        accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values"
        hidden
        data-dag-tablepage-import-file=""
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void importCsv(f);
        }}
      />
      {children}
    </div>
  );
}

/** The page header's *Add a tab*, drawn where the foot cannot be: a table of one tab. */
function addTabRow(ready: boolean, tabs: number, locked: boolean, add: () => void) {
  if (!ready || tabs !== 1 || locked) return [];
  return [
    {
      key: "add-tab",
      label: "Add a tab",
      icon: Plus,
      hook: "data-dag-tablepage-add-tab",
      onSelect: add,
    },
  ];
}

/* -- the header ---------------------------------------------------------------------------------- */

/** *New row*, the page's one filled button: the row at the end of the grid, written and selected. */
function newRow(add: () => void): PageHeaderParts["action"] {
  return {
    label: "New row",
    verb: "New",
    render: (words) => (
      <Button variant="primary" size="sm" data-dag-tablepage-new-row="" onClick={add}>
        <Plus {...ICON} aria-hidden="true" />
        {words}
      </Button>
    ),
  };
}

/** Undo and Redo, first in More: the keys' two halves, for a person without them. */
function historyRows(ready: boolean, locked: boolean, history: History, restore: (which: "undo" | "redo") => void): MoreItem[] {
  if (!ready) return [];
  return [
    {
      key: "undo",
      label: "Undo",
      icon: Undo2,
      hook: "data-dag-tablepage-undo",
      title: "Undo (Ctrl+Z)",
      disabled: locked || !history.canUndo,
      onSelect: () => restore("undo"),
    },
    {
      key: "redo",
      label: "Redo",
      icon: Redo2,
      hook: "data-dag-tablepage-redo",
      title: "Redo (Ctrl+Shift+Z)",
      disabled: locked || !history.canRedo,
      onSelect: () => restore("redo"),
    },
  ];
}

/**
 * What the table says of itself above its grid, as words: the rows that show, and either what a write
 * was refused for or how many problems the file has, which takes you to the first.
 */
function TableFacts({
  count,
  said,
  problems,
  onShow,
}: {
  count: string | null;
  said: string | null;
  problems: number;
  onShow(): void;
}) {
  return (
    <div className="dag-tablepage__facts dag-voice-fact">
      {count === null ? null : <span data-dag-tablepage-count="">{count}</span>}
      <span className="dag-tablepage__status" role="status" data-dag-tablepage-status="">
        {said ??
          (problems ? (
            <button type="button" className="dag-tablepage__show" data-dag-tablepage-show="" onClick={onShow}>
              {`${problems} ${problems === 1 ? "problem" : "problems"} in the file — show`}
            </button>
          ) : (
            ""
          ))}
      </span>
    </div>
  );
}

/* -- sort and filter, which are Display ---------------------------------------------------------- */

/** The tab's view options under the header's one name for them: its sort, then its filter. */
function TableDisplay({ tab, write }: { tab: Tab; write: Edit }) {
  return (
    <DisplayPopover held={tab.sort.length + tab.filter.length} hook={{ card: "data-dag-tablepage-display" }}>
      <section className="dag-tablepage__option" aria-label="Sort">
        <h2 className="dag-voice-label">Sort</h2>
        <SortRules tab={tab} write={write} />
      </section>
      <section className="dag-tablepage__option" aria-label="Filter">
        <h2 className="dag-voice-label">Filter</h2>
        {/* Keyed on the tab, whose drafts these are. */}
        <FilterRules key={tab.id ?? tab.name} tab={tab} write={write} />
      </section>
    </DisplayPopover>
  );
}

/** The tab's sort: one line per key — a column and a direction — written as the tab's `sort=`. */
function SortRules({ tab, write }: { tab: Tab; write: Edit }) {
  const save = (keys: SortKey[]) => write((t, a) => setTab(t, a.tab, { sort: keys.length ? keys : null }));
  const cols = tab.columns.filter((c) => c.id);
  const add = () => {
    const used = new Set(tab.sort.map((k) => k.column));
    const next = cols.find((c) => !used.has(c.id!)) ?? cols[0]!;
    save([...tab.sort, { column: next.id!, desc: false }]);
  };
  return (
    <div className="dag-tablepage__rules" data-dag-tablepage-sorts="">
      {tab.sort.length === 0 ? <p className="dag-tablepage__hint">Rows show in the order they are in the file.</p> : null}
      {tab.sort.map((k, i) => (
        <RuleLine
          key={i}
          at={i}
          cols={cols}
          column={k.column}
          onColumn={(column) => save(tab.sort.map((x, j) => (j === i ? { ...x, column } : x)))}
          remove="Remove this sort"
          onRemove={() => save(tab.sort.filter((_, j) => j !== i))}
        >
          <select
            aria-label="Direction"
            value={k.desc ? "desc" : "asc"}
            onChange={(e) => save(tab.sort.map((x, j) => (j === i ? { ...x, desc: e.target.value === "desc" } : x)))}
          >
            <option value="asc">Ascending</option>
            <option value="desc">Descending</option>
          </select>
        </RuleLine>
      ))}
      <RuleActions
        add="Add a sort"
        hook="data-dag-tablepage-sort"
        disabled={cols.length === 0}
        onAdd={add}
        onClear={tab.sort.length ? () => save([]) : undefined}
      />
    </div>
  );
}

/** One line of the sort or of the filter: its column, what is asked of it, and the button that takes the line out. */
function RuleLine({
  at,
  cols,
  column,
  onColumn,
  remove,
  onRemove,
  children,
}: {
  at: number;
  cols: Tab["columns"];
  column: string;
  onColumn(column: string): void;
  /** The remove button's name. */
  remove: string;
  onRemove(): void;
  children: ReactNode;
}) {
  return (
    <div className="dag-tablepage__rule" data-dag-tablepage-rule={at}>
      <select aria-label="Column" value={column} onChange={(e) => onColumn(e.target.value)}>
        {cols.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      {children}
      <button type="button" className="dag-icon" aria-label={remove} onClick={onRemove}>
        <X {...ICON} aria-hidden="true" />
      </button>
    </div>
  );
}

/** Under the lines: another one, and — while there are any — all of them gone. */
function RuleActions({
  add,
  hook,
  disabled,
  onAdd,
  onClear,
}: {
  add: string;
  /** The two buttons' attributes, before `-add` and `-clear`. */
  hook: `data-${string}`;
  disabled: boolean;
  onAdd(): void;
  onClear?(): void;
}) {
  return (
    <div className="dag-tablepage__rule-actions">
      <button type="button" className="dag-grid__menu-item" {...{ [`${hook}-add`]: "" }} disabled={disabled} onClick={onAdd}>
        <Plus {...ICON} aria-hidden="true" /> {add}
      </button>
      {onClear ? (
        <button type="button" className="dag-grid__menu-item" {...{ [`${hook}-clear`]: "" }} onClick={onClear}>
          <Trash2 {...ICON} aria-hidden="true" /> Clear
        </button>
      ) : null}
    </div>
  );
}

/**
 * The filter's lines. A rule is a draft here until the file can read it back (#404): an operator with
 * no value is "is empty" to the file, so "is" on a fresh line would come back "is empty" and lose
 * its value field. Only the complete drafts are written — which is also why **Add a filter** writes
 * no byte and hides no row until the rule says something.
 */
function FilterRules({ tab, write }: { tab: Tab; write: Edit }) {
  const cols = tab.columns.filter((c) => c.id);
  const [rules, setRules] = useState<FilterDraft[]>(() => tab.filter.map(draftOf));
  /* The filter these lines last wrote, so its own write does not replace its drafts and another
     writer's filter does. */
  const written = useRef<FilterRule[]>(tab.filter);

  useEffect(() => {
    if (sameRules(tab.filter, written.current)) return;
    written.current = tab.filter;
    setRules(tab.filter.map(draftOf));
  }, [tab.filter]);

  const save = (next: FilterDraft[]) => {
    setRules(next);
    const complete = rulesToWrite(next);
    written.current = complete;
    write((t, a) => setTab(t, a.tab, { filter: complete.length ? complete : null }));
  };
  const set = (i: number, change: Partial<FilterDraft>) => save(rules.map((r, j) => (j === i ? { ...r, ...change } : r)));

  return (
    <div className="dag-tablepage__rules" data-dag-tablepage-filters="">
      {rules.length === 0 ? <p className="dag-tablepage__hint">Every row shows.</p> : null}
      {rules.map((r, i) => (
        <RuleLine
          key={i}
          at={i}
          cols={cols}
          column={r.column}
          onColumn={(column) => set(i, { column })}
          remove="Remove this filter"
          onRemove={() => save(rules.filter((_, j) => j !== i))}
        >
          <select
            aria-label="Test"
            data-dag-tablepage-test=""
            value={r.test}
            onChange={(e) => save(rules.map((x, j) => (j === i ? retest(x, e.target.value as FilterTest) : x)))}
          >
            {FILTER_OPS.map((op) => (
              <option key={op} value={op}>
                {OP_LABEL[op]}
              </option>
            ))}
            <option value="empty">is empty</option>
            <option value="filled">is not empty</option>
          </select>
          {r.test === "empty" || r.test === "filled" ? null : (
            <RuleValue value={r.value} onCommit={(value) => set(i, { value })} />
          )}
        </RuleLine>
      ))}
      <RuleActions
        add="Add a filter"
        hook="data-dag-tablepage-filter"
        disabled={cols.length === 0}
        onAdd={() => save([...rules, { column: cols[0]!.id!, test: "=", value: "" }])}
        onClear={rules.length ? () => save([]) : undefined}
      />
    </div>
  );
}

/** A rule's value, written when it is left or Enter is pressed — a filter per keystroke would hide the row being typed about. */
function RuleValue({ value, onCommit }: { value: string; onCommit(v: string): void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  /* A `"` would close the attribute the filter is written in, and a `;` would start another rule. */
  const commit = () => {
    const v = draft.replace(/["\n;]/g, " ").trim();
    if (v !== value) onCommit(v);
  };
  return (
    <input
      aria-label="Value"
      data-dag-tablepage-value=""
      value={draft}
      placeholder="Value"
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit();
      }}
    />
  );
}
