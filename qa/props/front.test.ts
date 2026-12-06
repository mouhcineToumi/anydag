/**
 * J-NOTES — where a note's frontmatter ends (`src/note/front.ts`). Obsidian leaves `---\n---` at the
 * top of a note whose properties were all removed; the note's first `---` rule further down must not
 * turn the text between into frontmatter.
 */
import { describe, expect, it } from "vitest";

import { leadingFront, readFront } from "../../src/note/front";

const OBSIDIAN = "---\n---\n# Meeting\nAgenda: budget\n\n---\n\nMore\n";

describe("findings", () => {
  it("F-05 (#816) an empty frontmatter block is a block, and the body under it stays body", () => {
    /* Fixed: the block stops at the second `---`, so the heading and the line are body, not YAML. */
    expect(readFront(OBSIDIAN).data).toBeUndefined();
    expect(leadingFront(OBSIDIAN).front).toBe("---\n---\n");
    expect(leadingFront(OBSIDIAN).start).toBe("---\n---\n".length);
  });
});
