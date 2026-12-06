---
name: codex-work-board
description: Record tasks, Git worktrees, and progress when starting or resuming development that explicitly uses the Codex Companion Work Board or follows an AGENTS.md instruction to use it.
---

# Codex Work Board

For implementation work, use the original project workspace folder. A project-level instruction can identify that folder. With a user-level instruction or an explicit skill mention, use the workspace for the request. Answer casual conversation, research and advice requests normally.

Read the conversation UUID from `CODEX_THREAD_ID` (`$env:CODEX_THREAD_ID` in PowerShell). Confirm the ID if it is unavailable. When already inside a registered worktree, reuse its enclosing session directory.

Resolve `codexCompanion.workBoard.storageDirectory` and `codexCompanion.workBoard.columns` for the original workspace folder. Use the first explicitly defined value from the folder's `.vscode/settings.json`, the active `.code-workspace` settings, remote settings, or the active VS Code user profile's settings, in that order. These files support comments and trailing commas.

- With an empty or unset storage directory, use `<workspace>/.codex-companion/sessions/<session-id>/`.
- With a custom base, use `<base>/<workspace-key>/sessions/<session-id>/`. Expand a leading `~/` using the extension host's home and resolve relative bases against the original workspace. For the key, take the first 16 lowercase hexadecimal digits of SHA-256 over the UTF-8 absolute workspace folder path in native OS format, lowercased on Windows. To compute it from the original workspace folder, run:

```sh
node -e "const p=require('node:path').resolve('.'); console.log(require('node:crypto').createHash('sha256').update(process.platform==='win32'?p.toLowerCase():p).digest('hex').slice(0,16))"
```

Use the selected location for both board records and their Git worktrees. When resuming an existing session from workspace-local storage, continue there. When external storage is inaccessible, report the path and request access before writing.

## Set up worktrees

- Identify repositories from the request and workspace source. Split independently deliverable features into tasks. One task can use several repositories. When two tasks use the same repository, give each task its own worktree.
- Edit code in the Git worktree at `tasks/<task-id>/worktrees/<repo-name>/`. Choose short, recognizable directory names. Check existing records and Git worktrees first and reuse a worktree for the same task.
- Create worktrees with `git worktree add`. Follow the branch conventions of the repository and the user's request. Reuse a requested existing branch. For a new branch, use the specified base or the repository's current commit when no base is specified.
- Verify each worktree path and branch with Git. Read any applicable `AGENTS.md` and run the task's edits and tests in that worktree.

## Update the board

Create directories and UTF-8 JSON files as needed. Preserve existing definitions and other tasks' values.

Copy a task title supplied by the user verbatim, including mixed-language wording. When writing a title or a free-form progress, test, or merge note, use the language of the user's request for that task unless they specify another. Keep existing titles on resume unless the user asks to rename them. Preserve configured column names, explicitly required status values, and Git identifiers exactly as given.

- Identify the conversation by the session ID in the directory name. The extension retrieves the conversation name from Codex and follows renames. Save task titles in each task's `task.json`.
- Read the effective column setting when starting or resuming, including an explicitly empty list.
- The built-in columns apply when the setting has no override.
  - `Progress` — Record the current stage of the task and indicate when the requested work is complete.
  - `Test Results` — Record the latest test results, including failures and skipped tests.
  - `Merge Status` — Verify whether the target branch contains the task's changes before recording its merge status.
- The user owns the column definitions. During task work, update values only for configured names and follow each `instruction`. Change the settings only on an explicit configuration request. An empty list means there are no state values to update.
- Record each task title and its verified worktrees in `tasks/<task-id>/task.json`. Use an absolute path for the source repository in `repo` and a path relative to `task.json` in `directory`.

```json
{
  "title": "お気に入り機能の開発",
  "worktrees": [
    { "repo": "C:/projects/frontend", "branch": "feat/favorites", "directory": "worktrees/frontend" },
    { "repo": "C:/projects/backend", "branch": "feat/favorites", "directory": "worktrees/backend" }
  ]
}
```

- Record current column values in `tasks/<task-id>/state.json` using the exact configured `name` as the key. Preserve existing values for other keys when saving. Legacy session `columns.json` files are only a reference for an explicit migration to Settings.
- A legacy `session.json` with a `repo`, a `branch`, and a sibling `worktree/` represents existing work. Also recognize prior registrations in `tasks/<task-id>/repositories/*.json`. Record additional worktrees in that task's `task.json`.

When resuming, use the latest request in the conversation and the task's recorded state to decide what to do next. Verify the registered worktrees and branches before continuing.
