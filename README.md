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

By default, the board reads records and worktrees under `.codex-companion/sessions/<session-id>/` in the workspace folder. To keep projects free of board files, set this in VS Code **User Settings (JSON)**:

```json
{
  "codexCompanion.workBoard.storageDirectory": "~/CodexBoards"
}
```

New sessions go under `~/CodexBoards/<workspace-key>/sessions/<session-id>/`, including their Git worktrees. Each workspace folder has its own key, even when folder names match. Absolute paths and paths relative to the workspace folder also work. In a remote window, choose a directory on the remote host. Changing the setting switches the external directory the board reads and watches. Existing workspace-local sessions remain visible and can be resumed in place. To revisit a previous external directory, select it again.

| File or directory inside the session | Contents |
| --- | --- |
| `tasks/<task-id>/state.json` | Current column values for one task |
| `tasks/<task-id>/task.json` | Task title, repositories, branches, and worktree paths |
| `tasks/<task-id>/worktrees/` | Git working copies for this task |

Task titles and notes follow the language of the request. For a task requested in Japanese, `state.json` might contain `{"Progress":"完了","Review":"承認済み"}` under the column names configured above.

To carry forward an older session's `columns.json`, copy each key into `name` and its rule into `instruction` in Settings. Saved task values appear whenever their exact names are configured. The board also reads older tasks in VS Code's workspace storage under `rmsc.codex-companion/sessions/`.

### Set up the optional skill

1. Open **Work Board** and click **Copy Skill Setup Prompt** on the empty board. You can also run **codex-companion: Copy Work Board Skill Setup Prompt** from the Command Palette at any time.
2. Paste the prompt into a Codex chat in the same environment, review it, and send it. Codex can then install the bundled skill for your user. The prompt uses your VS Code display language when a translation is available and English otherwise. It includes the path from your installed extension and asks before replacing a different copy.
3. Answer Codex's setup question, even if the skill is already installed. Choose **Manual** to invoke `$codex-work-board` yourself, **This project** for the original workspace's `AGENTS.md`, or **All projects** for the `AGENTS.md` in your Codex home. Codex waits for your answer before editing instructions.
4. Start a new chat for your next development task. Automatic use covers implementation, fixes, tests, and resuming that work. Chat, advice, and research alone continue as usual.

#### Manual installation and automatic use

Choose one installation scope for this project-provided skill. Copy the contents of **View and copy SKILL.md** below, or use **Extensions: Open Extensions Folder** in the VS Code Command Palette and copy `docs/codex-work-board/SKILL.md` from the installed `rmsc.codex-companion` extension.

- **User** — Save it as `~/.codex/skills/codex-work-board/SKILL.md` on the machine running Codex. If you set `CODEX_HOME`, use `$CODEX_HOME/skills/codex-work-board/SKILL.md`. This makes the skill available across projects. Codex also documents `~/.agents/skills/` as a user skill location. [Codex skill locations](https://learn.chatgpt.com/docs/build-skills#where-to-save-skills)
- **Workspace** — Save it as `.agents/skills/codex-work-board/SKILL.md` in the workspace folder. For related repositories, use their shared project folder.

If configuring this by hand, mention `$codex-work-board` on demand or add this rule to the chosen personal or workspace `AGENTS.md`.

```markdown
Use $codex-work-board when starting or resuming implementation, fixes, or tests.
Answer casual conversation, advice, and research-only requests normally.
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
````

</details>
