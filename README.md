# codex-companion

Makes Codex a little easier to use in VS Code!

- Click **+** to name a new conversation before you start. (This also skips the tutorial.)
- New conversations and conversations you select from the list always open in a new split on the far right.
- Give all editors equal width with one click.
- Search, pin, rename, and archive conversations.
- Check your remaining usage allowance and reset times in the sidebar.

![Sidebar showing the usage allowance and conversation list](./image.png)

## Work Board

Open **codex-companion** in Explorer or drag its view to the bottom panel. **Conversations** shows your Codex chats. **Work Board** shows the tasks, repository branches, and progress recorded for each conversation. Renaming a conversation in Codex updates its board heading. The session ID appears when a name is unavailable.

### Where the board stores data

The board reads local files under `.codex-companion/sessions/<session-id>/` in the workspace folder. Every task in the same conversation shares a column definition file.

| File or directory inside the session | Contents |
| --- | --- |
| `columns.json` | Column names and instructions for updating each one |
| `tasks/<task-id>/state.json` | Current column values for one task |
| `tasks/<task-id>/task.json` | Task title, repositories, branches, and worktree paths |
| `tasks/<task-id>/worktrees/` | Git working copies for this task |

To add a column, ask Codex in the conversation or edit `columns.json` directly. For example, add `"Merge Status": "Set to Merged once the target branch contains the task commit."` to the definitions. A task's `state.json` can then contain `{"Merge Status":"Merged"}`. The board picks up saved changes. It also reads boards created by earlier versions in VS Code's workspace storage under `rmsc.codex-companion/sessions/`.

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
````

</details>
