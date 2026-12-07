---
name: exploratory-test
description: Share Together の探索的テストの、サービスに固有の部分。探索的テストの Issue を進めるとき、Share Together をローカルで起動してブラウザで探索するとき、探索担当のサブエージェントに Share Together の起動の手順と勘所を渡すときに使う。探索担当に渡すパスと、起動の手順と勘所を持つ。
---

# 探索的テスト (Share Together)

進め方の指針 (準備、探索担当の回し方、後片付け、起票の進め方、探索担当への共通の指示) は、nagiyu-platform の [`exploratory-test`](https://github.com/nagiyu/nagiyu-platform/blob/develop/.claude/skills/exploratory-test/SKILL.md) スキルにある。nagiyu-platform を `add_repo` で足し (読み取りだけでよい)、develop ブランチのそのスキルを読んで進める。このスキルは、指針の言う「サービスのスキル」にあたる。

記号の意味は次のとおり。

- `<ROOT>`: リポジトリルート
- `<W>`: web に割り当てたポート

## 探索担当に渡すパス

| 記号 | 値 |
|---|---|
| `<web ディレクトリ>` | `<ROOT>/web` |
| `<docs ディレクトリ>` | `<ROOT>/docs` |
| `<CI ワークフロー>` | `<ROOT>/.github/workflows/check.yml` |

## 起動の手順

起動の形は、指針の共通の指示の「起動手順」の手順 3 を基本にし、ここでは「事前のビルド」と「`.env.test` に足す環境変数」だけを書く。足した環境変数は `.env.test` の値より優先される。

事前のビルド: `npm run build --workspace=@nagiyu/share-together-core`

`.env.test` のまま動く (インメモリの DB を使う)。足す環境変数は無い。

## 勘所

- `public/sw.js` の Service Worker が制御を取ると、2 回目以降の fetch が Service Worker を通り、`page.route` のモックが効かない。`browser.newContext({ serviceWorkers: 'block' })` で context を作る (`@nagiyu/playwright-config` も同じ設定)。
- 別ユーザーとしてログインする仕組みは無い。`TEST_USER_ID` は起動時の環境変数で固定。このサービスはロールを使わないので、`x-test-user-roles` で変わるものは無い。オーナーかメンバーかは、seed のデータで決まる。
- `POST /api/test/reset` に seed (users / groups / memberships / lists / todos。形は `tests/e2e/helpers` の `ResetSeedData`) を渡すと、他ユーザーのデータを作れる。招待する側とされる側、メンバーと非メンバーの状況を作れる。
- reset はユーザーを作り直さない。同じタブで reset すると、sessionStorage の登録済みフラグのせいでデフォルトリストが無いままになる。毎回新しい browser context を使う。
- `/api/auth/session` はテスト時に null を返す (ヘッダにアカウントメニューが出ないだけ)。
- reset の seed に `test-user-id` の users と既定の個人リストを自分で入れると、sessionStorage の登録済みフラグを気にせずに使える。
- seed の招待 (PENDING のメンバーシップ) の `expiresAt` はエポックミリ秒で入れる。秒で入れると期限切れの扱いになり、招待一覧に出ない。
- 承認時の人数上限 (409 の `MEMBER_LIMIT_EXCEEDED`) は、seed で ACCEPTED のメンバーを 5 名入れ、自分を PENDING にすると作れる。
- `getByRole('button', { name: '編集' })` は、サイドバーの「デフォルトリストを編集」にも一致する。`exact: true` を付ける。

### 勘所の足し方

探索担当が返す「このサービスを探索するときの勘所」のうち、次回の手戻りを減らすものを、この節に足す。コードや既存の E2E を読めば分かることは足さない。足すときは、探索的テストの Issue の対応として、このファイルを変える Draft の PR を出す。
