/**
 * Where a document's frontmatter is: the block between a `---` line at the very start of the text
 * and the next `---` line — **when what is between them is one**.
 *
 * Two `---` lines are also how Markdown draws two rules, so the pair alone says nothing: a note
 * whose body opens with a rule and has another one further down had everything between the two
 * read as frontmatter, out of the editor, the read-only page, search and its links (#397). A block
 * is a frontmatter when YAML reads it as a mapping, or when it holds nothing at all or nothing but
 * blank lines — Obsidian writes `---\n---` when every property of a note is removed (#816). A
 * block YAML cannot read at all is one when its first line is a `key:` line — a frontmatter
 * somebody broke is still carried byte for byte, not drawn as text. Anything else — a sentence, a
 * heading, a list, a comment — is the body's, and two rules with it in between.
 *
 * Every reader and writer of a note's frontmatter asks here, so that what the page draws as the
 * body is what `withTask`, `withTags` and `withTitle` leave alone: a writer that took a sentence
 * for a frontmatter would put a `status:` line into the person's text.
 *
 * No browser, no React, no `@/` aliases: `src/board/`'s rule, for the reason it gives.
 */
import { parse as parseYaml } from "yaml";

import { QUIET } from "./quiet";

/**
 * A pair of `---` lines at the start of a text, behind a byte-order mark when it opens with one
 * (`bom.ts`, #394): the whole block, the mark included, in `[0]`, and what is between in `[1]` —
 * `""` for an empty block, which the first branch matches when the closing line sits directly
 * under the opening one (#816).
 *
 * The empty block is its own branch rather than an optional lazy group: a group that may be empty
 * before the closing `---` would still prefer to run on to the next `---` rule in the body, which
 * is the bug this fixes. The branch is tried first, so the closing line under the opening one is
 * the block's own; ordinary blocks take the second, unchanged.
 */
const BLOCK = /^\uFEFF?---\r?\n(?:---[ \t]*(?:\r?\n|$)|([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$))/;

/** A line that opens a mapping's entry: a plain key, then a colon that ends it. */
const KEY_LINE = /^[\p{L}\p{N}_][\p{L}\p{N}_.-]*[ \t]*:(?:[ \t]|$)/u;

/**
 * What one block between the two `---` is: whether it is a frontmatter, and what YAML reads in it —
 * `undefined` when YAML cannot read it. Parsed once, here, for the test and every reader alike.
 */
interface Judged {
  inner: string;
  is: boolean;
  data: unknown;
}

/* The readers of one text ask in turn — the index reads a note's task, project, event, tags and
   title one after another — so the last block's answer is kept. */
let last: Judged | null = null;

/** Whether `inner`, the lines between the two `---`, is a frontmatter, and what YAML reads in it. */
function judge(inner: string): Judged {
  if (last?.inner === inner) return last;
  last = judged(inner);
  return last;
}

function judged(inner: string): Judged {
  /* Nothing at all between the lines, or nothing but blank space: an empty frontmatter, and YAML
     reads no key in it, so there is nothing to hand a reader. Obsidian writes `---\n---` after the
     last property of a note is removed (#816). */
  if (inner.trim() === "") return { inner, is: true, data: undefined };
  let data: unknown;
  try {
    data = parseYaml(inner, QUIET);
  } catch {
    const first = inner.split(/\r?\n/).find((l) => l.trim() !== "" && !/^\s*#/.test(l));
    return { inner, is: first !== undefined && KEY_LINE.test(first), data: undefined };
  }
  const is = data !== null && typeof data === "object" && !Array.isArray(data);
  return { inner, is, data };
}

/**
 * The frontmatter `text` opens with — the whole block, any byte-order mark in front of it, both
 * `---` lines and the line end after the second, in `[0]`, and the lines between in `[1]` — or
 * `null` when it opens with none. A writer works behind the mark (`underMark`), so the block it
 * edits starts with the `---`.
 */
export function frontBlock(text: string): RegExpExecArray | null {
  const m = BLOCK.exec(text);
  if (!m) return null;
  /* An empty block has no group for its inner text, since it is the first branch that matched:
     give it `""`, so every reader's `[1]` is what is between the two `---` lines. */
  if (m[1] === undefined) m[1] = "";
  return judge(m[1]).is ? m : null;
}

/** A text's frontmatter found and its YAML read, once, for every reader of it to share. */
export interface FrontRead {
  /** {@link frontBlock}'s answer. */
  block: RegExpExecArray | null;
  /**
   * What YAML reads in the block, with `QUIET` — `undefined` when there is no block, the block is
   * empty, or YAML cannot read it, which every reader answers as it answered a parse that threw:
   * with nothing. Shared by every reader of the text, so read it and never change it.
   */
  data: unknown;
}

/**
 * `text`'s frontmatter, found and parsed once. A listing of 50,000 files parsed each block five
 * times, once per reader — the id, the title, the task, the project, the event — and that was most
 * of a cold listing (#655); `frontOf` (`server/listing.ts`) and `indexTexts` read it here and hand
 * it to each reader's `…OfFront`, and each reader's `…Of(text)` is that over `readFront(text)`.
 */
export function readFront(text: string): FrontRead {
  const block = frontBlock(text);
  return { block, data: block ? judge(block[1]!).data : undefined };
}

/**
 * Where a document's frontmatter ends and the document starts, for a reader that reads the rest
 * line by line: past a byte-order mark, and past a frontmatter found by `frontBlock`. Quizzes and
 * tables ask here, so a `---` pair means the same in every kind of file (#643) and a mark hides no
 * frontmatter (#460). `front` is the block without the mark, both `---` lines and the break after
 * included, or `""`.
 */
export function leadingFront(text: string): { front: string; start: number } {
  const bom = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  const m = frontBlock(text);
  const front = m ? m[0].slice(bom) : "";
  return { front, start: bom + front.length };
}
