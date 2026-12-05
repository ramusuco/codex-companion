---
name: codex-work-board
description: Record tasks, Git worktrees, and progress when starting or resuming development that explicitly uses the Codex Companion Work Board or follows an AGENTS.md instruction to use it.
---

# Codex Work Board

For implementation work, use the workspace folder whose `AGENTS.md` requests this skill. When the user requests the skill directly, use the workspace folder for their task. Answer casual conversation and advice requests normally.

Store work for the conversation in `.codex-companion/sessions/<session-id>/`. Read the current conversation's UUID from the `CODEX_THREAD_ID` environment variable (`$env:CODEX_THREAD_ID` in PowerShell). If it is unavailable, confirm the ID for this conversation before writing. On resume, read the records in that same directory. If already inside one of its worktrees, use the original session directory.

## Set up worktrees

- Identify repositories from the request and workspace source. Split independently deliverable features into tasks. One task can use several repositories. When two tasks use the same repository, give each task its own worktree.
- Edit code in the Git worktree at `tasks/<task-id>/worktrees/<repo-name>/`. Choose short, recognizable directory names. Check existing records and Git worktrees first and reuse a worktree for the same task.
- Create worktrees with `git worktree add`. Follow the branch conventions of the repository and the user's request. Reuse a requested existing branch. For a new branch, use the specified base or the repository's current commit when no base is specified.
- Verify each worktree path and branch with Git. Read any applicable `AGENTS.md` and run the task's edits and tests in that worktree.

## Update the board

Create directories and UTF-8 JSON files as needed. Preserve existing definitions and other tasks' values.

Copy a task title supplied by the user verbatim, including mixed-language wording. When writing a title or a free-form progress, test, or merge note, use the language of the user's request for that task unless they specify another. Keep existing titles on resume unless the user asks to rename them. Preserve configured column names, explicitly required status values, and Git identifiers exactly as given.

- Identify the conversation by the session ID in the directory name. The extension retrieves the conversation name from Codex and follows renames. Save task titles in each task's `task.json`.
- Read the effective `codexCompanion.workBoard.columns` setting for the original workspace folder when starting or resuming. For JSON settings, check that folder's `.vscode/settings.json`, then the `settings` object in the active `.code-workspace` file, then the active remote and user profile settings as applicable. VS Code settings allow comments and trailing commas. Use the first explicitly configured list, including an empty list.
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
