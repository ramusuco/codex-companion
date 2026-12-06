# Changelog

## 0.11.3

- The skill setup prompt asks whether to use the Work Board manually, in the current project, or across projects before configuring automatic use.

## 0.11.2

- Match the skill setup prompt to the VS Code display language, with English as the fallback.

## 0.11.1

- Copy a user skill setup prompt from the empty Work Board or the Command Palette and send it to Codex.

## 0.11.0

- Choose an external directory for board records and worktrees in User Settings. Each workspace folder gets its own board.
- Bundle the optional Work Board skill and document user-wide installation and invocation.

## 0.10.0

- View conversations and the Work Board in one panel. Board headings follow conversation renames.
- Configure board columns in VS Code settings and open their JSON definition from the Work Board.
- Open the first conversation in the current editor group when the window has no tabs. Subsequent conversations open in a new split on the far right.

## 0.9.0

- Name a conversation before opening it and return to it before sending a message.
- Open new and selected conversations in a fresh split at the far right.
- Equalize editor widths from the Companion toolbar.
- Shorten the README and fix the screenshot link in the packaged extension.

## 0.8.0

- Pin conversations to the top of the loaded list, remembered per workspace.
- Search titles inline with Enter to open and Escape to clear.
- Focus existing conversation tabs instead of creating another split on click.

## 0.7.3

- Preserve the bundled README screenshot link in local VSIX builds instead of rewriting it to a private GitHub URL.

## 0.7.2

- Open conversations in a split editor by default when clicking the conversation list.

## 0.7.1

- Compact account allowance to the remaining percentage, progress bar, and reset time.
- Remove the allowance heading and routine refresh footer; retain labels only for multiple limits.
- Keep automatic refresh and unavailable/stale indicators.

## 0.7.0

- Combine allowance cards and conversations in one codex-companion panel.
- Keep the list scrollable while allowance cards remain above it.
- Put conversation actions in a compact menu with no hover popup.
- Replace the archive modal with inline Confirm and Cancel controls.
- Update data without rebuilding the panel or closing open action menus.

## 0.6.0

- Move account allowance to a dedicated Codex Usage view with percentage cards and progress bars.
- Keep Codex Sessions flat, remove detailed hover popups, and show only muted context estimates next to titles.
- Use English for companion commands, settings, notifications, and documentation.
- Preserve status icons and expose their labels to screen readers.

## 0.5.0

- Show account-wide remaining allowance and reset times above the session list.
- Refresh account limits about once per minute while visible, with explicit stale/error states.
- Distinguish estimated response activity, completed records, interrupted records, and unknown state with colors and icons.
- Retain per-session context estimates and label them separately from account allowance.

## 0.4.0

- Display recorded session lifecycle and estimated remaining context in the session list.
- Show token counts, context limit, and record timestamps on hover.
- Refresh log metrics every 10 seconds while the view is visible, with bounded reads and caching.
- Explicitly label unavailable metrics and recorded (not live) state.

## 0.3.0

- Rename the project to `codex-companion` and use publisher `rmsc`.
- Include session tabs, split editors, search, rename, archive, unarchive,
  and manual restoration of saved conversation tabs.
- Package with the official VS Code `vsce` tool.
- Add license, publishing instructions, and cross-platform CI.

## 0.2.0 (local prototype)

- Add persistent conversation renaming and archive management through Codex app-server.

## 0.1.0 (local prototype)

- Initial local Codex Tabs prototype.
