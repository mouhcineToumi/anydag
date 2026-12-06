//! The file-format spec's conformance cases (`spec/conformance/`), run against what the core decides
//! about a vault (#703): which path is which kind of document (`vault/paths.json`), which name a
//! vault refuses (`vault/names.json`), and whether a text opens with a frontmatter block (every note,
//! quiz and table read case). The spec was written to be run by a second implementation, and this is
//! the first. `core-listing.test.ts` holds the core equal to the TypeScript over its own fixtures;
//! this holds it to the format.

use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

use anydag_core::front::opens_with_block;
use anydag_core::names::{classify, refused};
use serde_json::{Value, json};

fn spec() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../spec/conformance")
}

fn read_json(path: &Path) -> Value {
    let text = fs::read_to_string(path).unwrap_or_else(|e| panic!("{}: {e}", path.display()));
    serde_json::from_str(&text).unwrap_or_else(|e| panic!("{}: {e}", path.display()))
}

fn cases(doc: &Value) -> &Vec<Value> {
    doc["cases"].as_array().expect("a `cases` list")
}

fn about(case: &Value) -> &str {
    case["about"].as_str().unwrap_or("")
}

#[test]
fn classifies_paths() {
    let doc = read_json(&spec().join("vault/paths.json"));
    let types: HashSet<String> =
        doc["types"].as_array().expect("a `types` list").iter().map(|t| t.as_str().expect("an extension").to_string()).collect();
    for case in cases(&doc) {
        let path = case["path"].as_str().expect("a `path`");
        /* The suffix is ASCII, so its UTF-16 length is its length in bytes. */
        let got = classify(path, &types)
            .map(|c| json!({ "kind": c.kind.as_str(), "name": &path[..path.len() - c.suffix] }))
            .unwrap_or(Value::Null);
        assert_eq!(got, case["expected"], "{path:?}: {}", about(case));
    }
}

#[test]
fn refuses_names() {
    let doc = read_json(&spec().join("vault/names.json"));
    for case in cases(&doc) {
        let name = case["name"].as_str().expect("a `name`");
        assert_eq!(Value::Bool(refused(name)), case["expected"], "{name:?}: {}", about(case));
    }
}

/// The core hands the listing `""` for a text that does not open with a frontmatter block, so a
/// block it missed would lose the document's title, task and tags. Wherever the spec reads a
/// frontmatter, the core must see the block — an empty block (`"frontmatter": ""`) included, which
/// is `---\n---` and still a block to every reader (#816).
#[test]
fn sees_every_frontmatter_the_spec_reads() {
    let mut seen = 0;
    for kind in ["note", "quiz", "table"] {
        let dir = spec().join(kind).join("read");
        let mut names: Vec<_> = fs::read_dir(&dir).unwrap().map(|e| e.unwrap().path()).collect();
        names.sort();
        for case in names {
            let expected = read_json(&case.join("expected.json"));
            /* An empty frontmatter is `""` and is still a block the core must see (#816); `null`
            is the only answer that says the case has none. */
            let Some(front) = expected["frontmatter"].as_str() else {
                continue;
            };
            let input = fs::read_dir(&case)
                .unwrap()
                .map(|e| e.unwrap().path())
                .find(|p| p.file_name().unwrap().to_string_lossy().starts_with("input"))
                .expect("an input file");
            let text = fs::read_to_string(&input).unwrap();
            assert!(opens_with_block(&text), "{}: the spec reads the frontmatter {front:?}", case.display());
            seen += 1;
        }
    }
    assert!(seen > 10, "only {seen} cases with a frontmatter: is the suite where this test looks?");
}
