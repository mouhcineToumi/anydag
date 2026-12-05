<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="site/assets/wordmark-dark.svg">
    <img src="site/assets/wordmark-light.svg" alt="AnyDag" width="300">
  </picture>
</p>

<h1 align="center">Everything you learn and make,<br> in one folder.</h1>

<p align="center">
  AnyDag is a free desktop app for notes, diagrams, quizzes, tables and tasks. They are plain files on
  your computer, with no account.
</p>

<p align="center">
  <a href="https://anydag.com"><strong>anydag.com</strong></a> ·
  <a href="#download-anydag">Download</a> ·
  <a href="docs/guide/getting-started.md">Getting started</a> ·
  <a href="docs/guide/README.md">Guide</a>
</p>

<p align="center">
  <a href="https://github.com/mouhcineToumi/anydag/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/mouhcineToumi/anydag"></a>
  <a href="https://github.com/mouhcineToumi/anydag/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/mouhcineToumi/anydag/actions/workflows/ci.yml/badge.svg?branch=develop"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/github/license/mouhcineToumi/anydag"></a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="site/assets/pictures/window-paper-dark-desktop.webp">
    <img src="site/assets/pictures/window-paper-desktop.webp" alt="AnyDag open on the board Map of learning: a mind map of how to learn anything, a note card on why to draw a map and a study-plan timeline, with the vault's files in the sidebar." width="1200" height="760">
  </picture>
</p>

## Write notes that stay Markdown.

Headings, checklists, equations, pictures and PDFs, in a block editor. Every note is a .md file that
any other editor can open.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="site/assets/pictures/note-paper-dark-desktop.webp">
    <img src="site/assets/pictures/note-paper-desktop.webp" alt="The note How memory works in its reading column: the forgetting curve, its equation and a checklist, with Details open on the three files that link to it." width="1200" height="440">
  </picture>
</p>

## Connect them, and see every link.

Link notes with [[double brackets]]. A link survives a rename, every file shows what links back to
it, and the Graph draws the whole vault.

<p align="center">
  <img src="site/assets/pictures/graph-desktop.webp" alt="The Graph of the study vault: several hundred notes drawn as white dots joined by their links, gathered into clusters around a few large hubs." width="1920" height="620">
</p>

## Map it out in diagrams that lay themselves out.

Write what is in a diagram and AnyDag decides where everything goes. Fourteen types, from mind maps
and timelines to ERDs, sequence diagrams and C4.

```erd
entity workspace { id uuid pk; slug text }
entity app_user  { id uuid pk; workspace_id fk; email text }
entity document  { id uuid pk; workspace_id fk; name text }
entity candidate { id uuid pk; document_id fk; status text }

workspace ||--o{ app_user
workspace ||--o{ document
document  ||--o{ candidate
```

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="site/assets/pictures/erd-paper-dark-desktop.webp">
    <img src="site/assets/pictures/erd-paper-desktop.webp" alt="The diagram that text draws, Data model: the tables workspace, app_user, document and candidate with their columns, joined by their keys." width="776" height="728">
  </picture>
</p>

## Remember it with quizzes made from your notes.

Turn a note into a quiz and practise it. Mistakes brings back the questions you got wrong until they
stay.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="site/assets/pictures/quiz-paper-dark-desktop.webp">
    <img src="site/assets/pictures/quiz-paper-desktop.webp" alt="The quiz Memory basics on question 2, which practice makes a memory last longest: Spaced repetition is chosen and right, with the explanation under it." width="720" height="520">
  </picture>
</p>

## Plan the week from the same files.

A task is a note with a status, so it holds the material it needs. Group tasks into projects, and see
what is due on the calendar.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="site/assets/pictures/tasks-paper-dark-desktop.webp">
    <img src="site/assets/pictures/tasks-paper-desktop.webp" alt="A team's tasks as a board, one column per state from Inbox to Cancelled; Migrate the sessions table is due on Tuesday 10 November and Review the login flow today." width="1200" height="640">
  </picture>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="site/assets/pictures/week-paper-dark-desktop.webp">
    <img src="site/assets/pictures/week-paper-desktop.webp" alt="The week of 9 to 15 November 2026 on the calendar: a standup each morning, planning, a deploy and a sprint review, with the tasks due that week in the all-day row." width="900" height="640">
  </picture>
</p>

## It is a folder, and it is yours.

Open it in another editor, back it up, put it in git. Nothing leaves your computer unless you ask.

If AnyDag ever stops being free, the code you already have still is.

- **Licence:** MIT.
- **Account:** none.
- **Cloud:** none.
- **Paywall:** none planned.
- **Files:** Markdown, in your folder.

## Your agent can write it too.

Everything the app can do, an agent can do through the MCP server. AnyDag runs on the Claude Code,
OpenCode or Codex you already use, or an API key. Every AI feature can be turned off.

```bash
claude mcp add anydag -- anydag mcp --vault ~/Notes

> draw the login flow as a sequence diagram
```

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="site/assets/pictures/sequence-paper-dark-desktop.webp">
    <img src="site/assets/pictures/sequence-paper-desktop.webp" alt="The sequence diagram that came back, Sign-in: the browser posts to the API, the API asks Auth to verify the password, Auth reads the user from the database and returns a session token, and the API sets the cookie." width="1424" height="669">
  </picture>
</p>

## Download AnyDag.

Version 0.9.0, MIT licensed. Prefer the terminal? `anydag serve ~/Notes` opens the same workspace in
your browser.

| System | File |
|---|---|
| Linux (x64) | [`AnyDag.AppImage`](https://github.com/mouhcineToumi/anydag/releases/latest/download/AnyDag.AppImage) |
| Windows (x64) | [`AnyDag-Setup.exe`](https://github.com/mouhcineToumi/anydag/releases/latest/download/AnyDag-Setup.exe) |
| macOS, Apple Silicon | [`AnyDag-arm64.dmg`](https://github.com/mouhcineToumi/anydag/releases/latest/download/AnyDag-arm64.dmg) |
| macOS, Intel | [`AnyDag-x64.dmg`](https://github.com/mouhcineToumi/anydag/releases/latest/download/AnyDag-x64.dmg) |

The builds are not signed with a certificate yet, so Windows and macOS ask once before they open the
app. [Getting started](docs/guide/getting-started.md#install) has the steps for each system.

**Light or dark:** four themes, Paper, Paper Dark, Neutral and Neutral Dark.

## Build from source

AnyDag is TypeScript, React, Hono and Electron, in one repository. With Node 24.7 or later:

```bash
npm ci               # dependencies, and the git hooks
npm run dev          # the app on a development vault: http://localhost:3500/?board=demo
npm run desktop:dev  # the desktop app on the same code
npm run checks       # lint, typechecks, contracts and unit tests (what every commit runs)
```

[CONTRIBUTING.md](CONTRIBUTING.md) has the full workflow: setup, branches, the issue workflow and
what a pull request needs. [AGENTS.md](AGENTS.md) is the short version for AI coding agents.

## Learn more

- [The guide](docs/guide/README.md): using the app, one page per topic.
- [Architecture](docs/architecture/README.md): how the code is built, one file per area.
- [Diagram language](docs/dsl/): the grammar, one page per diagram type.
- [The file-format spec](spec/README.md): every format, with a conformance suite.
- [Releasing](docs/RELEASING.md): how releases and nightlies are cut.

## Contributing

Issues and pull requests are welcome. Open an issue first and wait for it to be marked
`status: ready`, then say you are on it. [CONTRIBUTING.md](CONTRIBUTING.md) has the rest,
[SECURITY.md](SECURITY.md) is for a vulnerability reported privately, and
[CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) says how we treat each other.

## Licence

[MIT](LICENSE). The bundled icon sets keep their own licences; see [icons/NOTICE](icons/NOTICE).
