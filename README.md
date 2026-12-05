# codex-companion

Makes Codex a little easier to use in VS Code!

- Click **+** to name a new conversation before you start. (This also skips the tutorial.)
- New conversations and conversations you select from the list always open in a new split on the far right.
- Give all editors equal width with one click.
- Search, pin, rename, and archive conversations.
- Check your remaining usage allowance and reset times in the sidebar.

![Sidebar showing the usage allowance and conversation list](./image.png)

## 作業ボード（任意）

エクスプローラーの `codex-companion` には「会話」と「作業ボード」のタブがあります。「作業ボード」では、Codex が記録したタスク、リポジトリごとのブランチ、進捗を確認できます。使いたいプロジェクトで、次の2つを自分で設定します。

1. 下の「SKILL.md を表示してコピー」を開き、内容を確認して、ワークスペースフォルダーの `.agents/skills/codex-work-board/SKILL.md` に保存します。フロントエンドとバックエンドをまとめて扱う場合は、両方を含むフォルダーを起点にできます。[ファイルとして開く](./docs/codex-work-board/SKILL.md)
2. 同じフォルダーの `AGENTS.md` に、Skill を使う条件を追記します。

```markdown
実装・修正を依頼されたときと、その作業を再開するときは `$codex-work-board` を使う。
雑談や相談には普段どおり会話で答える。
```

設定後は、いつもの Codex の会話で作業を依頼します。Codex が対象のリポジトリを調べ、`.codex-companion/sessions/<セッションID>/` にタスクと Git worktree を作ると、「作業ボード」タブに表示されます。同じ会話で「続きを進めて」と頼むと、記録済みのタスクと worktree を使って再開します。

会話名はフォルダーのセッション ID を使って Codex と同期します。Codex で改名すると、開いているボードの見出しも更新されます。会話名を取得できない間は、その ID が見出しになります。

カラムはセッション直下の `columns.json` で定義します。たとえば「マージ状況」には「対象のブランチに取り込まれたことを確認したら更新する」と指定できます。各タスクの値は `tasks/<タスク名>/state.json` に記録されます。

<details>
<summary>SKILL.md を表示してコピー</summary>

````markdown
---
name: codex-work-board
description: Codex Companion の作業ボードを使うよう依頼されたか、AGENTS.md にそう定められた開発作業を開始・再開するときに、タスク、Git worktree、進捗を記録する。
---

# Codex 作業ボード

雑談や相談には会話で答える。作業を依頼されたら、この Skill の使用を指定した `AGENTS.md` があるワークスペースフォルダーを起点にする。直接 Skill を指定された場合は、依頼の対象のワークスペースフォルダーを使う。

会話の作業フォルダーは `.codex-companion/sessions/<セッションID>/`。現在の会話の UUID はシェルの `CODEX_THREAD_ID`（PowerShell では `$env:CODEX_THREAD_ID`）から取得する。取得できなければ、書き込む前にこの会話の ID を確認する。再開時は同じフォルダーの記録を読み、すでにその配下の worktree にいるときも元の作業フォルダーを使う。

## worktree を用意する

- 依頼とワークスペースのソースから対象リポジトリを特定し、独立して進められる機能をタスクに分ける。1タスクに複数リポジトリを使える。別タスクで同じリポジトリを使う場合は、タスクごとに worktree を作る。
- コードを編集する場所は、対象タスクの `tasks/<task-id>/worktrees/<repo-name>` に作った Git worktree。`<task-id>` と `<repo-name>` には短い識別しやすいフォルダ名を使う。既存の登録と worktree を確認し、同じ作業なら再利用する。
- 新しく作るときは、依頼と各リポジトリのブランチ規約に沿って `git worktree add` を使う。指定された既存ブランチは再利用し、新規ブランチには規約上の分岐元を使う。規約や指定がなければ、対象リポジトリの現在のコミットを分岐元にする。
- 作成後に worktree の場所とブランチを Git で確認する。タスクのコード変更とテストは該当する worktree で行い、適用される `AGENTS.md` を確認する。

## ボードのファイルを更新する

フォルダと JSON を作業に必要な分だけ作る。すでにある定義と他のタスクの値を保ち、有効な UTF-8 の JSON として保存する。

- 会話の参照にはフォルダー名のセッション ID だけを使う。会話名の取得と改名の反映は拡張機能が行う。AI が保存する題名は各タスクの `task.json` にある `title` に限る。
- `columns.json` にカラム名と、その意味や更新条件を書く。たとえば `{"次の一手":"未完了の作業を区切るとき、再開時に最初に行うことを書く。完了したら空にする。"}`。
- 各タスクの `tasks/<task-id>/task.json` にタスク名と作成を確認した worktree を記録する。`repo` は元リポジトリの絶対パス、`directory` は `task.json` からの相対パス。

```json
{
  "title": "お気に入り機能開発",
  "worktrees": [
    { "repo": "C:/projects/frontend", "branch": "feat/favorites", "directory": "worktrees/frontend" },
    { "repo": "C:/projects/backend", "branch": "feat/favorites", "directory": "worktrees/backend" }
  ]
}
```

- 同じタスクフォルダの `state.json` に、`columns.json` の定義と更新条件に沿って各カラムの現在値を書く。マージ状況を記録するときは対象ブランチや PR で結果を確認する。
- 以前の形式の `session.json` に `repo` と `branch` があり、直下に `worktree/` がある場合は既存の作業として扱う。以前の `tasks/<task-id>/repositories/*.json` も既存の登録。追加する worktree は該当タスクの `task.json` に記録する。

作業を再開するときは、会話の直近の依頼とタスクの現在値から続きを決め、登録済みの worktree とブランチを確認して作業する。
````

</details>
