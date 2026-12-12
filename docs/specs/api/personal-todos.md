---
sources:
  - web/src/app/api/lists/[listId]/todos/route.ts
  - web/src/app/api/lists/[listId]/todos/[todoId]/route.ts
  - web/src/app/api/lists/[listId]/todos/completed/route.ts
  - core/src/libs/todo.ts
  - core/src/libs/list.ts
  - core/src/libs/sort.ts
sources_hash: fa39eb2453c596dd3696e030cc8b3fc77ab5c40d6ec7c7bbeb6f8bb5f983683c
---

# 個人 ToDo API

自分の[個人リスト](../term/personal-list.md)の中の ToDo の一覧、作成、変更、削除、完了済みの一括削除。

## エンドポイント

| メソッド | パス | 権限 |
|---|---|---|
| GET | `/api/lists/{listId}/todos` | リストの持ち主 |
| POST | `/api/lists/{listId}/todos` | リストの持ち主 |
| PUT | `/api/lists/{listId}/todos/{todoId}` | リストの持ち主 |
| DELETE | `/api/lists/{listId}/todos/{todoId}` | リストの持ち主 |
| DELETE | `/api/lists/{listId}/todos/completed` | リストの持ち主 |

## 入力と出力

- 一覧は `{ data: { todos: [...] } }`。作成の古い順 (同時刻は ID の順)。ToDo は `todoId`、`listId`、`title`、`isCompleted`、`createdBy`、`completedBy` (完了しているときだけ)、`createdAt`、`updatedAt`
- 作成の入力は `{ title }`。前後の空白を除いて 1〜200 文字。201 で ToDo を `{ data: ToDo }` で返す。`createdBy` は自分の ID
- 変更の入力は `{ title?, isCompleted? }`。どちらか 1 つ以上が必要で、`title` は文字列 (1〜200 文字)、`isCompleted` は真偽値。完了にすると完了した人 (`completedBy`) に自分の ID を入れ、未完了に戻すと消す
- 削除は 204 で本文はない
- 完了済みの一括削除は、そのとき完了している ToDo をすべて消し、200 で `{ data: { deletedCount } }` を返す。完了済みが 0 件でも 200 で、`deletedCount` は 0。完了者が誰でも消える
- どの操作も、リストが自分のものとして見つからなければ 404。個人リストは利用者ごとのキーで引くため、「自分のものでない」と「ない」は区別できない

## エラー

| 条件 | 状態 | `error` |
|---|---|---|
| 未ログイン | 401 | `UNAUTHORIZED` |
| 本文が不正、`title` が文字列でない・空白だけ・200 文字超 (作成)、変更の項目の型の誤りや、どちらもない | 400 | `VALIDATION_ERROR` |
| リストが自分のものとして見つからない | 404 | `NOT_FOUND` |
| ToDo がない (変更・削除。一括削除では起きない) | 404 | `NOT_FOUND` |

- 形は[API のエラー応答](../term/api-error.md)。

## つながり

```mermaid
flowchart TD
    S[リスト画面<br/>個人リスト] -->|一覧・追加・変更・削除・完了済みの一括削除| A[個人 ToDo API]
    A -->|持ち主の確認| L[(個人リスト)]
    A --> T[(ToDo)]
```
