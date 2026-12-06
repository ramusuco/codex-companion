# codex-companion

Makes Codex a little easier to use in VS Code!

- Click **+** to name a new conversation before you start. (This also skips the tutorial.)
- New conversations and conversations you select from the list open in the current group when there are no editor tabs. Once a tab is open, each conversation opens in a new split on the far right.
- Give all editors equal width with one click.
- Search, pin, rename, and archive conversations.
- Check your remaining usage allowance and reset times in the sidebar.

![Sidebar showing the usage allowance and conversation list](./image.png)

## Work Board

Open **codex-companion** in Explorer or drag its view to the bottom panel. **Conversations** shows your Codex chats. **Work Board** shows the tasks, repository branches, and progress recorded for each conversation. Renaming a conversation in Codex updates its board heading. The session ID appears when a name is unavailable.

### Configure columns in Settings

In the **Work Board** tab, select **Column Settings** to open the JSON file that defines your columns. The editor jumps to `codexCompanion.workBoard.columns` when the setting exists. With the built-in defaults, the button opens workspace settings, or user settings in a window without a workspace. If several folders use different settings files, choose the file you want to edit. Every conversation and task in that scope uses the same ordered list.

```json
{
  "codexCompanion.workBoard.columns": [
    { "name": "Progress", "instruction": "Record the current stage of the task." },
    { "name": "Review", "instruction": "Record the outcome of the pull request review." }
  ]
}
```

Use a unique `name` for each column. Its `instruction` appears on hover and tells Codex when to update the value. Saving the setting updates the open board. The built-in list is **Progress**, **Test Results**, and **Merge Status**. A configured list replaces it in full. Use `[]` to show only the task's repositories and branches.

### Where the board stores data

The board reads local files under `.codex-companion/sessions/<session-id>/` in the workspace folder.

| File or directory inside the session | Contents |
| --- | --- |
| `tasks/<task-id>/state.json` | Current column values for one task |
| `tasks/<task-id>/task.json` | Task title, repositories, branches, and worktree paths |
| `tasks/<task-id>/worktrees/` | Git working copies for this task |

Task titles and notes follow the language of the request. For a task requested in Japanese, `state.json` might contain `{"Progress":"完了","Review":"承認済み"}` under the column names configured above.

To carry forward an older session's `columns.json`, copy each key into `name` and its rule into `instruction` in Settings. Saved task values appear whenever their exact names are configured. The board also reads older tasks in VS Code's workspace storage under `rmsc.codex-companion/sessions/`.

### Set up the optional skill

1. Expand **View and copy SKILL.md** below, review the contents, and save them in your workspace as `.agents/skills/codex-work-board/SKILL.md`. For a project with separate frontend and backend repositories, use the folder that contains both. [Open the skill file](./docs/codex-work-board/SKILL.md)
2. In the same folder, add a rule like this one to `AGENTS.md`.

```markdown
Use $codex-work-board when implementing, fixing, or resuming development work.
Answer casual conversation and advice requests normally.
```

Ask Codex to do the work in your usual conversation. It identifies the repositories, records tasks, and creates their Git worktrees. To resume, ask Codex to continue in the same conversation.

<details>
<summary>View and copy SKILL.md</summary>

````markdown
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
````

</details>
