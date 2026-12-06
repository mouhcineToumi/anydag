//! Whether a text opens with a frontmatter *block* — the pattern `src/note/front.ts` looks for
//! before it asks YAML whether what is inside is a mapping:
//!
//! ```text
//! /^﻿?---\r?\n([\s\S]*?)(?<=\n)---[ \t]*(?:\r?\n|$)/
//! ```
//!
//! The closing `---` sits at the start of a line, and the lazy group ends just before it; an empty
//! block — `---\n---`, which Obsidian writes when every property of a note is removed — therefore
//! matches with an empty group (#816). A text the pattern does not match has no frontmatter to any
//! reader (`frontBlock` is `null`), so every field the listing reports of it is the field of `""`.
//! Whether a block that *does* match is a frontmatter is YAML's question, and stays the TypeScript's.

/// Whether `text` matches the pattern above.
pub fn opens_with_block(text: &str) -> bool {
    let s = text.strip_prefix('\u{FEFF}').unwrap_or(text);
    let Some(s) = s.strip_prefix("---") else { return false };
    let Some(inner) = s.strip_prefix("\r\n").or_else(|| s.strip_prefix('\n')) else {
        return false;
    };
    // The closing line may be the line directly under the opening one — an empty block, which
    // Obsidian writes when every property of a note is removed (#816).
    closes(inner)
        // The lazy group ends at the first `\n` (a `\r` before it is the pattern's `\r?`, either
        // way) that is followed by `---`, any spaces and tabs, and a line end or the end of the text.
        || inner.match_indices('\n').any(|(at, _)| closes(&inner[at + 1..]))
}

fn closes(rest: &str) -> bool {
    let Some(rest) = rest.strip_prefix("---") else { return false };
    let rest = rest.trim_start_matches([' ', '\t']);
    rest.is_empty() || rest.starts_with('\n') || rest.starts_with("\r\n")
}

#[cfg(test)]
mod tests {
    use super::opens_with_block;

    #[test]
    fn matches_what_the_pattern_matches() {
        for yes in [
            "---\ntitle: a\n---\nbody",
            "---\ntitle: a\n---",
            "---\r\ntitle: a\r\n---\r\nbody",
            "\u{FEFF}---\ntitle: a\n---\n",
            "---\n\n---\n",
            "---\n---\n",
            "---\n---",
            "---\r\n---\r\nbody",
            "\u{FEFF}---\n---\nbody",
            "---\n--- \t\nb",
            "---\na\n--- \t\nb",
            "---\na\r\n---",
        ] {
            assert!(opens_with_block(yes), "{yes:?}");
        }
        for no in [
            "",
            "no frontmatter",
            "---\ntitle: a\n",
            " ---\na\n---\n",
            "---\na\n---x\n",
            "---\na\n--- \r",
            "\u{FEFF}\u{FEFF}---\na\n---\n",
            "--- \na\n---\n",
        ] {
            assert!(!opens_with_block(no), "{no:?}");
        }
    }
}
