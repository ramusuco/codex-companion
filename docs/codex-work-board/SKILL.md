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

Create directories and UTF-8 JSON files as needed. Preserve existing definitions and other tasks' values. Use English for new board text unless the user specifies another language.

- Identify the conversation by the session ID in the directory name. The extension retrieves the conversation name from Codex and follows renames. Save task titles in each task's `task.json`.
- Define columns once per conversation in `columns.json`. Each key is a column name and its value explains when and how to update it. For example, `{"Next Step":"When pausing unfinished work, record the first action to take on resume. Clear it when the task is done."}`.
- Record each task title and its verified worktrees in `tasks/<task-id>/task.json`. Use an absolute path for the source repository in `repo` and a path relative to `task.json` in `directory`.

```json
{
  "title": "Develop favorites",
  "worktrees": [
    { "repo": "C:/projects/frontend", "branch": "feat/favorites", "directory": "worktrees/frontend" },
    { "repo": "C:/projects/backend", "branch": "feat/favorites", "directory": "worktrees/backend" }
  ]
}
```

- Record current values in `tasks/<task-id>/state.json` using the exact keys from `columns.json`. Follow each column's update rule. Check the target branch or pull request before recording a merge.
- A legacy `session.json` with a `repo`, a `branch`, and a sibling `worktree/` represents existing work. Also recognize prior registrations in `tasks/<task-id>/repositories/*.json`. Record additional worktrees in that task's `task.json`.

When resuming, use the latest request in the conversation and the task's recorded state to decide what to do next. Verify the registered worktrees and branches before continuing.
