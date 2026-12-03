---
sources:
  - core/src/types/index.ts
  - core/src/libs/list.ts
  - core/src/libs/sort.ts
  - web/src/app/api/users/route.ts
sources_hash: 1d632123c2672b5e82504b9d5a4b00d9601c60edf88e3cbff177f19772ec85d1
---

# 個人リスト

利用者本人だけが見られる ToDo のリスト。ほかの人には共有されない。

## 説明

- リストは、リスト ID、持ち主の利用者 ID、名前、デフォルトかどうか (`isDefault`) を持つ。名前は 1〜100 文字 (前後の空白を除く)
- 初めてサービスを使うとき、「デフォルトリスト」が自動で 1 つ作られ、利用者の `defaultListId` に結び付く ([ユーザー API](../api/users.md))。デフォルトのリストは削除できない
- 1 人が持てるのは 100 件まで (デフォルトを含む)。超えると 409 `PERSONAL_LIST_LIMIT_EXCEEDED`
- 一覧は、デフォルトを先頭に、残りを作成の古い順に並べる。同じ時刻なら ID の文字列順
- リストを削除すると、その ToDo も先に消える
- ToDo は、タイトル (1〜200 文字、前後の空白を除く)、完了したか、作った人、完了した人 (完了にした人の ID。未完了に戻すと消える) を持つ。作成の古い順に返す
