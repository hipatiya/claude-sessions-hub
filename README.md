# Claude Sessions Hub

See **every Claude Code session across all your workspaces in one panel**, preview it, and **jump back in** — open the right workspace in a new window and run `claude --resume` for you.

If you work across many companies and projects, you've hit the question *"which session was that again, and which workspace was it in?"* Claude Sessions Hub answers it: it reads your local Claude Code history (`~/.claude/projects`), groups it by company and project, and lets you search, tag, and resume — all without leaving VS Code.

> 🔒 **100% local.** No network calls, no telemetry. It only reads `~/.claude/projects` on your machine.

<!-- Add a screenshot/GIF here, e.g. media/overview.png -->
<!-- ![Claude Sessions Hub](media/overview.png) -->

## Features

- 🗂️ **Company → Project → Session tree.** Sessions are grouped by the company folder they live under (configurable), then by project, with session counts and last-active times.
- 🏷️ **Tag workspaces and filter by tag.** Tag any project (e.g. `⭐ my-company`, `client`, `active`); the Filter panel shows clickable chips to focus the tree on one tag.
- 🔎 **Live search.** A search box filters sessions as you type — across project name, session title, company, and tags.
- 🧭 **Discover CLAUDE.md projects.** Projects that contain a `CLAUDE.md` but have no sessions yet are surfaced as *“no sessions yet”*, so you can open them and start one.
- 👁️ **Session preview.** Click a session to see its title, first prompt, files it touched, and message count.
- 🚀 **Open in New Window & Resume.** Opens the project in a new VS Code window and runs `claude --resume <id>` in a terminal.
- ℹ️ **Clear empty states.** Instead of a blank panel, it tells you *why* it’s empty (no sessions yet, folder unreadable, or no matches for the current filter).

## Requirements

- **VS Code ≥ 1.90**
- The **`claude` CLI** on your `PATH` — required for the *Resume* action. Get it from the [Claude Code docs](https://docs.claude.com/en/docs/claude-code).

## Install

### From a `.vsix`

1. Download or build `claude-sessions-hub-<version>.vsix` (see *Build from source*).
2. In VS Code: **Extensions** view → `…` menu → **Install from VSIX…**, or:
   ```bash
   code --install-extension claude-sessions-hub-<version>.vsix
   ```
3. Reload the window. The **Claude Sessions** icon appears in the Activity Bar.

### Build from source

```bash
npm install
npm run compile
npx @vscode/vsce package --no-dependencies   # produces the .vsix
```

## Usage

1. Click the **Claude Sessions** icon in the Activity Bar.
2. The **Sessions** panel lists your workspaces grouped by company → project → session.
3. Use the **Search** box to filter sessions live; use the **Filter** chips to focus on a tag.
4. **Tag** a project from its 🏷 action (inline or right-click) to organize by company, client, status — anything.
5. Click a session to **preview** it, or use **Open in New Window & Resume** to continue it.

## Configuration

| Setting | Default | Description |
|---|---|---|
| `claudeSessionsHub.groupBy` | `company` | `company` groups by the folder beneath a root; `none` lists workspaces flat. |
| `claudeSessionsHub.workspaceRoots` | `["~/Workspaces"]` | Roots whose immediate subfolder names the company/group. Sessions outside every root fall under **Other**. |
| `claudeSessionsHub.tags` | `{}` | Per-workspace tags, keyed by absolute path. Usually managed via the **Tag Workspace** action. |
| `claudeSessionsHub.discoverProjects` | `true` | Also list `CLAUDE.md` projects under the roots that have no sessions yet. |
| `claudeSessionsHub.discoverDepth` | `4` | How many directory levels below each root to scan for `CLAUDE.md`. |

Set the `CLAUDE_CONFIG_DIR` environment variable if your Claude config lives somewhere other than `~/.claude`.

## How it works

The extension reads the JSONL transcripts under `~/.claude/projects` (one folder per workspace). For each it derives the real working directory, a title (the session summary, or the first real prompt), the files it touched, and the message count — lazily, reading as little as possible. The company a workspace belongs to is the first path segment beneath a configured `workspaceRoots` entry.

## Development

```bash
npm install
npm run compile      # or: npm run watch
# Press F5 to launch the Extension Development Host
npm test             # @vscode/test-cli + mocha
```

### Project structure

| File | Responsibility |
|------|----------------|
| `src/extension.ts` | Activation, commands, cross-window resume |
| `src/sessionReader.ts` | Scan `~/.claude/projects`, parse JSONL, company grouping, CLAUDE.md discovery |
| `src/sessionTree.ts` | Sessions `TreeDataProvider` (company → project → session) + caching |
| `src/filterView.ts` | Filter (tag chips) and Search webview panels |
| `src/tags.ts` | Tag storage and pure tag helpers |
| `src/search.ts` | Query matching helper |
| `src/detailView.ts` | Session preview webview |

## Docs

Design docs live under [`docs/`](docs/): [BRD](docs/BRD.md) · [SDD](docs/SDD.md) · [TDD](docs/TDD.md) · [TASKS](docs/TASKS.md).

## License

[MIT](LICENSE)
