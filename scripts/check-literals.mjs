#!/usr/bin/env node
/**
 * No hardcoded style values on the diagram surface.
 *
 * `check-theme.mjs` proves every `--dag-*` the code reads exists in every theme. That is only half
 * the layer rule: it says nothing about a value written straight into the stylesheet, which is
 * invisible to a theme by construction. `docs/architecture/layers.md` claimed this file's job
 * was already being done — it was not, and 99 px literals had accumulated on the diagram surface,
 * including two font sizes bypassing the type ramp entirely and a legend drawing the wrong stroke
 * under `neutral`.
 *
 * What counts as the diagram surface: the stylesheets a board draws with, and the components that
 * render one. The app chrome — toolbar, board picker, error and pending cards, the viewport itself
 * — is deliberately exempt. It is not themed, it is never exported, and nothing about a diagram's
 * look depends on it.
 *
 * What this does NOT check: arithmetic in `src/layout/`. A `+ 7` in `size.ts` is a geometric
 * relationship between a box and its contents, not a style value, and forcing those through the
 * theme would put the sizing algorithm's structure in a JSON file. The line is: a number that
 * decides how something *looks* belongs to the theme; a number that decides how a shape is
 * *computed* belongs to the code.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Diagram-surface stylesheets. Chrome lives in `chrome.css` and is not listed. */
const STYLES = ["src/styles/nodes.css", "src/styles/markdown.css", "src/styles/items.css"];

/** Components that draw a diagram. `src/ui/` and `src/canvas/` are chrome. */
const RENDER_DIRS = ["src/render"];

/** Every source file, for the colour rule, which admits no exceptions anywhere. */
const ALL_DIRS = ["src"];

/**
 * Strip comments before matching.
 *
 * Several doc comments legitimately discuss px — `route.ts` explains why a 10px chip was pulled —
 * and a checker that cannot tell prose from code would push those explanations out of the codebase,
 * which is the opposite of what it is for.
 */
function strip(text, ext) {
  let out = text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
  if (ext !== ".css") out = out.replace(/(^|[^:])\/\/[^\n]*/g, (_m, p) => p + " ");
  return out;
}

function walk(dir, test, acc = []) {
  for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const rel = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(rel, test, acc);
    else if (test(entry.name)) acc.push(rel);
  }
  return acc;
}

const findings = [];
const report = (file, text, re, what) => {
  for (const m of text.matchAll(re)) {
    const line = text.slice(0, m.index).split("\n").length;
    findings.push({ file, line, what, text: m[0].trim() });
  }
};

/* 1. A colour is never written in a source file. Ten hues plus a paper and an ink are a theme's
      whole identity; one hex in a component is a colour a theme cannot reach. */
for (const file of ALL_DIRS.flatMap((d) => walk(d, (n) => /\.(css|tsx?)$/.test(n)))) {
  const text = strip(fs.readFileSync(path.join(root, file), "utf8"), path.extname(file));
  report(file, text, /#[0-9a-fA-F]{3,8}\b(?![\w-])/g, "a colour");
  report(file, text, /\b(?:rgba?|hsla?)\s*\(/g, "a colour");
}

/* 2. A length on the diagram surface comes from `theme.metric`, a font size from `theme.type`. */
for (const file of STYLES) {
  const text = strip(fs.readFileSync(path.join(root, file), "utf8"), ".css");
  report(file, text, /(?<![\w-])\d+(?:\.\d+)?px/g, "a length");
}

/* 3. SVG presentation attributes are style, and a diagram is mostly SVG. An `opacity="0.72"` in a
      component is the same failure as one in a stylesheet — it is how `Legend.tsx` came to draw a
      line that does not match the edges it explains. Expressions are fine; literals are not. */
const SVG_ATTR =
  /\b(strokeWidth|strokeDasharray|strokeOpacity|fillOpacity|opacity|r|rx|ry|cx|cy|x1|x2|y1|y2|width|height)=(?:"[^"]*"|\{\s*-?\d+(?:\.\d+)?\s*\})/g;
for (const file of RENDER_DIRS.flatMap((d) => walk(d, (n) => /\.tsx?$/.test(n)))) {
  const text = strip(fs.readFileSync(path.join(root, file), "utf8"), ".tsx");
  for (const m of text.matchAll(SVG_ATTR)) {
    /* `strokeWidth={m.edge.stroke}` and `width="100%"` are both fine; a bare number is not. */
    const value = m[0].slice(m[0].indexOf("=") + 1);
    if (!/^(?:"-?\d+(?:\.\d+)?(?:\s+-?\d+(?:\.\d+)?)*"|\{\s*-?\d+(?:\.\d+)?\s*\})$/.test(value)) continue;
    /* Zero is structural, not stylistic: an origin, or a stroke explicitly turned off. No theme
       would ever want to change it, and routing one through a variable only obscures the shape. */
    if (/^["{]?\s*0\s*[}"]?$/.test(value)) continue;
    const line = text.slice(0, m.index).split("\n").length;
    findings.push({ file, line, what: "an svg style value", text: m[0] });
  }
}

/* 4. The chrome's scale (#205). In the chrome's CSS (`chrome.css` and its parts), a font size, a corner, a shadow, a layer or a
      duration reads `--dag-ui-*`. A font size reads `--chrome-text-*` instead: the theme's
      `ui.text.*` steps at the person's text size (#325), composed in `chrome/01-base.css`'s head. The chrome
      had none of these and typed its own (26 font sizes, 28 shadows, 19 z-indexes) or borrowed the
      diagram's (`--dag-metric-radius-chip` as every button's corner, which counts as a literal
      here: it is the diagram's number, not the chrome's). The rules that still type one are counted
      per property against `scripts/chrome-literals.json`, and the count may only go down: a new
      literal fails, and a migration that removes some lowers the file in the same commit. */
const CHROME = "src/styles/chrome.css";
const CHROME_ALLOW = "scripts/chrome-literals.json";
/* `chrome.css` is an index of `@import`s, one part per area of the app under `chrome/` (#492), and
   its order is the cascade. Every part is imported and every import is a part, or a rule would be
   written that nothing loads (or loaded from nowhere); then the parts are read in that order. */
const CHROME_PARTS = (() => {
  const index = fs.readFileSync(path.join(root, CHROME), "utf8");
  const imported = [...strip(index, ".css").matchAll(/@import\s+"\.\/(chrome\/[^"]+\.css)"\s*;/g)].map(
    (m) => `src/styles/${m[1]}`,
  );
  const onDisk = fs
    .readdirSync(path.join(root, "src/styles/chrome"))
    .filter((f) => f.endsWith(".css"))
    .map((f) => `src/styles/chrome/${f}`)
    .sort();
  for (const f of onDisk.filter((f) => !imported.includes(f)))
    findings.push({
      file: CHROME,
      line: 0,
      what: "not imported",
      text: `${f} is under chrome/ but chrome.css does not import it`,
    });
  for (const f of imported.filter((f) => !onDisk.includes(f)))
    findings.push({ file: CHROME, line: 0, what: "no such part", text: `chrome.css imports ${f}, which is not there` });
  if (imported.join() !== [...imported].sort().join())
    findings.push({ file: CHROME, line: 0, what: "out of order", text: "the parts are imported in their numbered order" });
  return imported.filter((f) => onDisk.includes(f));
})();
const STRUCTURAL = {
  "font-size": /^(?:inherit|initial|unset|1em|100%)$/,
  "border-radius": /^(?:0|inherit|initial|unset|50%)$/,
  "box-shadow": /^(?:none|inherit|initial|unset)$/, // and see `isRing` below
  "z-index": /^(?:auto|-?\d)$/,
  transition: /^(?:none|inherit|initial|unset)$/,
};
/* A transition and an animation read a movement name, never a number typed beside one: the two
   arrival durations are `--dag-ui-motion-fast`/`-base`, the one easing is `-ease`, and the periods
   that are not arrivals are the five chrome-local names in `23-motion.css` (#682). Only those are
   allowed — a `var(--motion-…)` is not a licence to add a third duration under another name — and
   the declaration itself is checked against its value. */
const MOTION_PART = "src/styles/chrome/23-motion.css";
const PERIODS = {
  "--motion-spin": "0.9s",
  "--motion-spin-sync": "1.2s",
  "--motion-saved": "1.5s",
  "--motion-shake": "0.32s",
  "--motion-fresh": "1.6s",
};
const MOTION = new Set([
  "var(--dag-ui-motion-fast)",
  "var(--dag-ui-motion-base)",
  "var(--dag-ui-motion-ease)",
  ...Object.keys(PERIODS).map((name) => `var(${name})`),
]);
const MOTION_REF = /var\(--[a-z0-9-]+\)/gi;
const TYPES_TIME = /\b\d*\.?\d+m?s\b/;
const MOTION_DECL = /(--motion-[a-z0-9-]+)\s*:\s*([^;{}]+)/g;
const MOTION_PROPS =
  /(?<![\w-])(transition|transition-duration|transition-delay|animation|animation-duration|animation-delay)\s*:\s*([^;{}]+)/g;

/* A declared `--motion-*` is one of the five, in `23-motion.css`, with the value the chrome already
   used. Anything else is a third duration under a new name, the hole the old check left open. The
   scan covers every stylesheet under `src/styles`, not only the chrome's: the diagram surface may
   not declare one either. */
for (const file of walk("src/styles", (name) => name.endsWith(".css"))) {
  const text = strip(fs.readFileSync(path.join(root, file), "utf8"), ".css");
  for (const m of text.matchAll(MOTION_DECL)) {
    const name = m[1];
    const value = m[2].trim().replace(/\s*!important$/, "");
    const line = text.slice(0, m.index).split("\n").length;
    if (!(name in PERIODS)) {
      findings.push({ file, line, what: "a motion name", text: `${name} is not one of the five periods` });
    } else if (file !== MOTION_PART) {
      findings.push({ file, line, what: "a motion name", text: `${name} is declared outside ${MOTION_PART}` });
    } else if (value !== PERIODS[name]) {
      findings.push({ file, line, what: "a motion name", text: `${name} is ${PERIODS[name]} — got ${value}` });
    }
  }
}

/* Every time-bearing declaration reads one of those names and types no time. The longhands are read
   too: a scan of the shorthands alone never saw `transition-duration: 300ms`. */
for (const file of CHROME_PARTS) {
  const text = strip(fs.readFileSync(path.join(root, file), "utf8"), ".css");
  for (const m of text.matchAll(MOTION_PROPS)) {
    const value = m[2].trim().replace(/\s*!important$/, "");
    if (STRUCTURAL.transition.test(value)) continue;
    const line = text.slice(0, m.index).split("\n").length;
    const refs = [...value.matchAll(MOTION_REF)].map((ref) => ref[0]);
    const unknown = refs.filter((ref) => !MOTION.has(ref));
    if (unknown.length) {
      findings.push({
        file,
        line,
        what: "a motion value",
        text: `${m[1]}: ${value} — ${unknown.join(", ")} is not a motion name`,
      });
    } else if (TYPES_TIME.test(value)) {
      findings.push({ file, line, what: "a motion value", text: `${m[1]}: ${value} — types a time` });
    } else if (refs.length === 0) {
      findings.push({ file, line, what: "a motion value", text: `${m[1]}: ${value} — reads no motion name` });
    }
  }
}
/* A shadow part that is not elevation: the focus rings (`--focus-ring*` are built from `--dag-ui-focus-*`),
   an inset shadow, and a ring or a bar, which has no blur (`0 0 0 2px accentSoft`, `0 2px 0 accent`). */
const isRing = (v) => {
  const parts = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i <= v.length; i++) {
    const c = v[i];
    if (c === "(") depth++;
    else if (c === ")") depth--;
    else if ((c === "," && depth === 0) || i === v.length) {
      parts.push(v.slice(from, i).trim());
      from = i + 1;
    }
  }
  return parts.every(
    (p) =>
      /^inset\b/.test(p) ||
      /^var\(--focus-ring(?:-inset)?\)$/.test(p) ||
      /^-?[\d.]+(?:px)?\s+-?[\d.]+(?:px)?\s+0(?:px)?\s/.test(p),
  );
};
const chromeCounts = Object.fromEntries(Object.keys(STRUCTURAL).map((k) => [k, 0]));
const chromeText = CHROME_PARTS.map((f) => strip(fs.readFileSync(path.join(root, f), "utf8"), ".css")).join("\n");
for (const m of chromeText.matchAll(/(?<![\w-])(font-size|border-radius|box-shadow|z-index)\s*:\s*([^;{}]+)/g)) {
  const value = m[2].trim().replace(/\s*!important$/, "");
  if (value.includes("var(--dag-ui-") || value.includes("var(--chrome-")) continue;
  if (STRUCTURAL[m[1]].test(value)) continue;
  if (m[1] === "box-shadow" && isRing(value)) continue;
  chromeCounts[m[1]] += 1;
}
const chromeAllowed = JSON.parse(fs.readFileSync(path.join(root, CHROME_ALLOW), "utf8"));
const lowered = [];
for (const [prop, count] of Object.entries(chromeCounts)) {
  const allowed = chromeAllowed[prop] ?? 0;
  if (count > allowed) {
    findings.push({
      file: CHROME,
      line: 0,
      what: `a ${prop} literal`,
      text: `${count} rules type their own ${prop}; ${allowed} allowed — read a --dag-ui-* variable instead`,
    });
  } else if (count < allowed) lowered.push(`${prop} ${allowed} → ${count}`);
}

if (findings.length) {
  console.error(`${findings.length} hardcoded style value(s) — every one of these belongs in a theme:\n`);
  let last = "";
  for (const f of findings.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line)) {
    if (f.file !== last) console.error(`  ${f.file}`), (last = f.file);
    console.error(`    ${String(f.line).padStart(4)}  ${f.what.padEnd(18)} ${f.text}`);
  }
  process.exit(1);
}

if (lowered.length) {
  console.log(
    `note: chrome.css types fewer literals than ${CHROME_ALLOW} allows (${lowered.join(", ")}); lower it in this commit`,
  );
}

/* 5. Text in the app chrome never uses `muted`. It is 2.46:1 on Paper's page and 2.29:1 on its
      sidebar, so a rule that colours words with it is text a person cannot read. `slate` is the
      second text tone the themes already carry. What may keep `muted` is listed, selector by
      selector and with its reason, in `chrome-muted-allowlist.json`: disabled controls,
      separators and decorative glyphs, none of which is text. */
const MUTED_ALLOWLIST = "scripts/chrome-muted-allowlist.json";

/** The selector and declarations of every rule in a stylesheet, at-rules included. */
function cssRules(text) {
  const clean = strip(text, ".css");
  const rules = [];
  const stack = [];
  const lineAt = (index) => clean.slice(0, index).split("\n").length;
  let start = 0;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (ch === "{") {
      const raw = clean.slice(start, i);
      const lead = raw.search(/\S/);
      const selector = raw.trim().replace(/\s+/g, " ");
      if (stack.length) stack[stack.length - 1].decls += clean.slice(stack[stack.length - 1].declStart, i);
      stack.push({ selector, line: lineAt(lead < 0 ? start : start + lead), declStart: i + 1, decls: "" });
      start = i + 1;
    } else if (ch === "}") {
      const block = stack.pop();
      if (!block) continue;
      block.decls += clean.slice(block.declStart, i);
      rules.push(block);
      if (stack.length) stack[stack.length - 1].declStart = i + 1;
      start = i + 1;
    } else if (ch === ";" && stack.length === 0) {
      start = i + 1;
    }
  }
  return rules;
}

const mutedAllow = new Map(Object.entries(JSON.parse(fs.readFileSync(path.join(root, MUTED_ALLOWLIST), "utf8"))));
const muted = /color\s*:\s*var\(--dag-color-muted\)/;
const mutedSeen = new Set();
const mutedFindings = [];

for (const part of CHROME_PARTS) {
  for (const rule of cssRules(fs.readFileSync(path.join(root, part), "utf8"))) {
    if (rule.selector.startsWith("@") || !muted.test(rule.decls)) continue;
    if (mutedAllow.has(rule.selector)) mutedSeen.add(rule.selector);
    else mutedFindings.push({ file: part, line: rule.line, what: "muted text", text: rule.selector });
  }
}

for (const [selector, reason] of mutedAllow) {
  if (typeof reason !== "string" || !reason.trim()) {
    mutedFindings.push({ file: MUTED_ALLOWLIST, line: 0, what: "no reason", text: selector });
  } else if (!mutedSeen.has(selector)) {
    mutedFindings.push({ file: MUTED_ALLOWLIST, line: 0, what: "stale entry", text: selector });
  }
}

if (mutedFindings.length) {
  console.error(`${mutedFindings.length} muted text finding(s) in the chrome:\n`);
  let last = "";
  for (const f of mutedFindings.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line)) {
    if (f.file !== last) console.error(`  ${f.file}`), (last = f.file);
    console.error(`    ${String(f.line).padStart(4)}  ${f.what.padEnd(18)} ${f.text}`);
  }
  console.error("\nReadable text is `slate`; `muted` is only for disabled controls, separators and decorative glyphs.");
  process.exit(1);
}

/* 6. A row is a size (#663). The lists below are every list the chrome draws today, and a row's
      height in any of them reads `--chrome-row-list` or `--chrome-row-sidebar` (the theme's
      `ui.row.*` at the person's Text size), the sidebar's `--sidebar-row`, which is the second, or
      `--dag-ui-control-touch` under 720px: never a number, which is how a task came to be 39px and
      the sidebar 30 with nothing saying either. A row is named by its class, or by its class in a
      context when the class alone is also something else (the calendar's kind is a chip on the
      page and a row in its menu). A new list adds its row here. */
const CHROME_ROWS = [
  /* Sidebar rows, and a menu's, which are the same row on a raised card. */
  ".dag-sidebar__row",
  ".dag-sidebar__act",
  ".dag-sidebar__line--ask",
  ".dag-sidebar__filter-row",
  ".dag-sidebar__filter-all",
  ".dag-sidebar__account",
  ".dag-vault__item",
  ".dag-more__item",
  ".dag-tagedit__opt",
  ".dag-calendar__display .dag-calendar__kind",
  ".dag-modelpicker__option",
  ".dag-board",
  /* List rows: a task, a result, a file on Home, a line in the Trash, and the one they are (#664). */
  ".dag-listrow",
  ".dag-tasks__row",
  ".dag-tasks-new__row",
  ".dag-home__row",
  ".dag-trash__row",
  ".dag-quizzes__row",
  /* Find and run's rows (#676): list rows, laid out by the field. */
  ".dag-find__row",
  /* A property line in Details (#670): `--chrome-row-prop`. */
  ".dag-propline",
];
/** A selector with its attribute and pseudo-class parts taken off, which do not change which box it is. */
const bare = (selector) =>
  selector
    .replace(/\[[^\]]*\]/g, "")
    .replace(/::?[a-z-]+(?:\((?:[^()]|\([^()]*\))*\))?/g, "")
    .replace(/\s*([>+~])\s*/g, " ")
    .replace(/\s+/g, " ")
    .trim();
/** True when one selector of a list draws one of the rows: its last compound carries the row's class. */
const drawsRow = (selector, row) => {
  /* A pseudo-element is a box of its own (a rule drawn above a row), not the row. */
  if (/::|:(?:before|after)\b/.test(selector)) return false;
  const words = bare(selector).split(" ");
  const subject = words.at(-1)?.match(/\.[\w-]+/g) ?? [];
  const need = row.split(" ");
  if (!subject.includes(need.at(-1))) return false;
  /* A row named in a context: each word before it is somewhere before the subject, in order. */
  let at = 0;
  for (const word of need.slice(0, -1)) {
    const found = words.slice(at, -1).findIndex((w) => (w.match(/\.[\w-]+/g) ?? []).includes(word));
    if (found === -1) return false;
    at += found + 1;
  }
  return true;
};
/** A length typed into a value, once every `var(…)` in it (nested or not) is taken out. */
const typesLength = (value) => {
  let v = value;
  for (let last = ""; last !== v; ) {
    last = v;
    v = v.replace(/var\([^()]*\)/g, "");
  }
  return /(?<![\w-])\d*\.?\d+(?:px|r?em|vh|%)/.test(v);
};
const rowFindings = [];
const rowSeen = new Set();
for (const part of CHROME_PARTS) {
  for (const rule of cssRules(fs.readFileSync(path.join(root, part), "utf8"))) {
    if (rule.selector.startsWith("@")) continue;
    const rows = CHROME_ROWS.filter((row) => rule.selector.split(",").some((s) => drawsRow(s, row)));
    if (!rows.length) continue;
    for (const row of rows) rowSeen.add(row);
    for (const m of rule.decls.matchAll(/(?<![\w-])((?:min-)?height)\s*:\s*([^;]+)/g)) {
      if (typesLength(m[2]))
        rowFindings.push({
          file: part,
          line: rule.line,
          what: `a row's ${m[1]}`,
          text: `${rule.selector} { ${m[1]}: ${m[2].trim()} }`,
        });
    }
  }
}
for (const row of CHROME_ROWS.filter((r) => !rowSeen.has(r)))
  rowFindings.push({
    file: "scripts/check-literals.mjs",
    line: 0,
    what: "stale row",
    text: `${row} is drawn by no rule in chrome/`,
  });
if (rowFindings.length) {
  console.error(`${rowFindings.length} row height(s) typed in the chrome:\n`);
  let last = "";
  for (const f of rowFindings.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line)) {
    if (f.file !== last) console.error(`  ${f.file}`), (last = f.file);
    console.error(`    ${String(f.line).padStart(4)}  ${f.what.padEnd(18)} ${f.text}`);
  }
  console.error(
    "\nA row is var(--chrome-row-list) or var(--chrome-row-sidebar), and var(--dag-ui-control-touch) under 720px (DESIGN.md, *Space*).",
  );
  process.exit(1);
}

console.log("ok: no hardcoded colours, lengths or svg style values on the diagram surface");
console.log("ok: no muted text in the chrome outside the allowlist");
console.log(`ok: the ${CHROME_ROWS.length} rows of the chrome's lists read a row size`);
