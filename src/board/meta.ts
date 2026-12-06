import { parse as parseYaml, stringify as stringifyYaml } from "yaml";

import { eolAt, eolOf, withEol } from "./eol";

/**
 * A board's frontmatter op: keys merged into the YAML block, `null` removing one, and **only the
 * lines of the keys it sets changed** (#648).
 *
 * It used to parse the block and write it back whole with `yaml`'s `stringify`, so adding a page
 * dropped every comment and rewrote the quoting and list style of keys nobody touched. A note's
 * writers had always changed only their keys' lines; this is the same rule, for values that can be
 * a nested list (`pages:`), which is why a key's lines are found here rather than borrowed.
 *
 * A top-level key's lines are its own line at column 0 and every line after it up to the next line
 * at column 0 that is not a `-` item, blank lines at its end left out: what YAML's block style means
 * by a value. A block this cannot read that way — a flow mapping, a key it cannot find on its own
 * line — is written back whole, as before, rather than guessed at.
 *
 * Browser-free and no `@/` aliases: `src/board/`'s rule.
 */

interface Where {
  docStart: number;
  bodyStart: number;
  /** The text between the two `---` lines, or `null` for a file with no frontmatter. */
  frontmatter: string | null;
}

/** A top-level key and the lines its value takes, `[from, to)` in the block's lines. */
interface KeyLines {
  key: string;
  from: number;
  to: number;
}

const KEY_LINE = /^(?:"((?:[^"\\]|\\.)*)"|'((?:[^']|'')*)'|([^\s#"'\-?:,[\]{}&*!|>%@`][^#]*?))[ \t]*:(?=[ \t]|$)/;

/** The key a line at column 0 opens, or `null` when it opens none. */
function keyOf(line: string): string | null {
  const m = KEY_LINE.exec(line);
  if (!m) return null;
  if (m[1] !== undefined) return JSON.parse(`"${m[1]}"`) as string;
  if (m[2] !== undefined) return m[2].replace(/''/g, "'");
  return m[3]!;
}

const blank = (line: string): boolean => /^[ \t]*$/.test(line);
/** A line that belongs to the value above it: indented, blank, or a `-` item at column 0. */
const continues = (line: string): boolean => blank(line) || /^[ \t]/.test(line) || /^-(?:[ \t]|$)/.test(line);

/** Every top-level key's lines, or `null` when a line at column 0 is neither a key nor a comment. */
function keyLines(lines: readonly string[]): KeyLines[] | null {
  const out: KeyLines[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (continues(line) || line.startsWith("#")) continue;
    const key = keyOf(line);
    if (key === null) return null;
    let to = i + 1;
    while (to < lines.length && continues(lines[to]!)) to++;
    while (to > i + 1 && blank(lines[to - 1]!)) to--;
    out.push({ key, from: i, to });
  }
  return out;
}

/** `key: value` in YAML's block style, as lines with no breaks. */
const written = (key: string, value: unknown): string[] =>
  stringifyYaml({ [key]: value })
    .replace(/\n$/, "")
    .split("\n");

/**
 * The block's lines with `patch` applied, or `null` when its keys cannot be found line by line. A
 * key set keeps its place, a new key goes last, and a removed key takes its lines with it.
 */
function patchLines(lines: string[], have: Record<string, unknown>, patch: Record<string, unknown>): string[] | null {
  const found = keyLines(lines);
  if (!found || found.length !== Object.keys(have).length || new Set(found.map((k) => k.key)).size !== found.length) return null;
  const at = new Map(found.map((k) => [k.key, k]));
  const replace = new Map<number, string[]>();
  const tail: string[] = [];
  for (const [key, value] of Object.entries(patch)) {
    const k = at.get(key);
    if (k) replace.set(k.from, value === null ? [] : written(key, value));
    else if (value !== null) tail.push(...written(key, value));
  }
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const k = found.find((f) => f.from === i);
    if (k && replace.has(i)) {
      out.push(...replace.get(i)!);
      i = k.to - 1;
    } else out.push(lines[i]!);
  }
  return [...out, ...tail];
}

/** The keys there will be once `patch` is merged into `have`. */
function merged(have: Record<string, unknown>, patch: Record<string, unknown>): Record<string, unknown> {
  const meta = { ...have };
  for (const [k, v] of Object.entries(patch)) {
    if (v === null) delete meta[k];
    else meta[k] = v;
  }
  return meta;
}

/**
 * Merge keys into the document's frontmatter.
 *
 * `bodyStart` is the length of the block `locateItems` matched, so the slice before it is exactly
 * the frontmatter, including the one newline the pattern takes after the closing `---`. A file with
 * no frontmatter grows one, separated from the body by a blank line the way every board here is
 * written. Either way it goes behind a BOM (`docStart`), in the line endings of the block it
 * changes or, for a new one, of the file. When the last key goes, the block goes.
 */
export function withMeta(
  text: string,
  { docStart, bodyStart, frontmatter: yaml }: Where,
  patch: Record<string, unknown>,
): string {
  let have: Record<string, unknown> = {};
  if (yaml !== null) {
    try {
      const read: unknown = parseYaml(yaml) ?? {};
      /* A block that is not a mapping has no keys to merge into, and is not rewritten either. */
      if (typeof read !== "object" || Array.isArray(read)) return text;
      have = read as Record<string, unknown>;
    } catch {
      /* Unparseable frontmatter is already an `EB_FRONTMATTER` error on the board. Replacing it
         here would throw away whatever the author was in the middle of writing. */
      return text;
    }
  }
  const meta = merged(have, patch);
  const head = text.slice(0, docStart);
  const body = text.slice(bodyStart);
  if (Object.keys(meta).length === 0) return yaml === null ? text : head + body.replace(/^(?:\r?\n)+/, "");
  const eol = yaml === null ? eolOf(text) : eolAt(text, docStart);
  if (yaml === null) return `${head}${withEol(`---\n${stringifyYaml(meta)}---\n`, eol)}${eol}${body}`;

  const innerStart = docStart + (text.startsWith("---\r\n", docStart) ? 5 : 4);
  /* The lines are the block's without their breaks, joined again in the block's line ending: the
     pattern leaves the last line's break outside, with the closing `---`. An empty block holds no
     line at all, so the keys written go in with the break the block does not have (#816). */
  const lines = patchLines(yaml === "" ? [] : yaml.split(/\r?\n/), have, patch);
  if (lines === null) return head + withEol(`---\n${stringifyYaml(meta)}---\n`, eol) + body;
  const inner = yaml === "" && lines.length ? `${lines.join(eol)}${eol}` : lines.join(eol);
  return text.slice(0, innerStart) + inner + text.slice(innerStart + yaml.length);
}
