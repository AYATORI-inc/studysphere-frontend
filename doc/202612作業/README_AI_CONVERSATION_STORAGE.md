# AI利用状況・トーク保存機能

## 概要

AI呼び出しの利用状況（回数・トークン数）と、学習アシスタントの質問・回答をデータベースに保存する。管理者があとから、利用者別・画面別に確認できる。

検討の経緯は `docs/202612作業/検討_AIトークのDB保存.md`。本ドキュメントは実装後の仕様である。

**重要な特徴**:
- 利用状況は、モデルを呼ぶ機能ごとに1呼び出し1行で残す
- トーク本文を残すのは `POST /api/ai/assist` だけである
- 教材本文（レッスンのテキスト全文）は保存しない。`lesson_id` と文字数だけ残す
- 利用者の識別は `req.user.user_id` を使う。リクエストボディの `userId` は記録に使わない
- 画面の区別は固定コード `source` で行う

## アーキテクチャ

### 1. 保存の二段構成

| 段 | 対象 | 保存先 |
|---|---|---|
| 利用状況 | モデル呼び出し全般 | `ai_usage_logs` |
| トーク内容 | `POST /api/ai/assist` の質問と回答 | `ai_conversations` + `ai_conversation_messages` |

### 2. 主な実装ファイル

- `utils/aiConversationStore.js` … 保存・画面コードの正規化・拠点可視性
- `routes/ai.js` … assist の保存、suggest の利用ログ、管理者API
- `routes/weeklyEvaluationAIAssistRoutes.js` / `monthlyEvaluationAIAssistRoutes.js` … 利用ログのみ
- `routes/testRoutes.js` … フィードバックの利用ログのみ
- `db/migrations/create_ai_conversation_tables.sql` … 本番適用用
- `db/init.sql` … 新規環境用の同一定義

### 3. 処理フロー（学習アシスタント）

```
1. 利用者が POST /api/ai/assist に質問を送る（JWT必須）
   ↓
2. source を正規化する（空なら lesson_assist。不正なら 400）
   ↓
3. モデルで回答を生成し、必要なら要約を生成する
   ↓
4. 応答を返す（answer / summary / usage / conversationId）
   ↓
5. 応答後に DB へ保存する（失敗しても回答自体は返す）
```

## データベース構造

### ai_usage_logs（利用状況）

| 列 | 内容 |
|---|---|
| id | 主キー |
| user_id | 呼び出しユーザー（`req.user.user_id`） |
| feature | 機能識別 |
| source | 画面識別（トーク系）。書類作成系は NULL 可 |
| lesson_id | レッスンID（分かるときだけ） |
| model | その回の `AI_MODEL` |
| prompt_tokens / completion_tokens / total_tokens | 応答の usage。失敗時は NULL |
| success | 1 または 0 |
| error_message | 失敗時の短い文言（本文は入れない） |
| created_at | 呼び出し時刻 |

`feature` の値:

| feature | 内容 |
|---|---|
| `assist` | 学習アシスタント本体 |
| `assist_summary` | 回答要約（本体とは別行） |
| `suggest_work` / `suggest_support` / `suggest_advice` | 日報まわりの提案 |
| `weekly_eval` / `monthly_eval` | 週次・月次評価の文生成 |
| `test_feedback` | テスト誤答フィードバック |
| `test_generate` | （予約。現状は未記録） |

### ai_conversations（トークのまとまり）

| 列 | 内容 |
|---|---|
| id | 主キー。応答の `conversationId` |
| user_id | 利用者 |
| source | 画面識別。会話の途中では変えない |
| lesson_id | レッスン。無ければ NULL |
| custom_system_prompt | システムプロンプトを上書きしたときだけ |
| context_chars | 直近で渡した教材本文の文字数 |
| started_at / last_message_at | 開始と最終発言 |

### ai_conversation_messages（発言）

| 列 | 内容 |
|---|---|
| id | 主キー |
| conversation_id | 親会話 |
| role | `user` または `assistant` |
| content | 質問文、または回答本文（教材全文は入れない） |
| summary | assistant 行の短い要約 |
| usage_log_id | 対応する `ai_usage_logs.id`（user 行は NULL） |
| created_at | 発言時刻 |

成功時は user 行と assistant 行を1件ずつ書く。モデル失敗時は user 行だけ書き、`ai_usage_logs.success = 0` にする。

## 画面識別（source）

| source | 意味 |
|---|---|
| `lesson_assist` | レッスン受講画面のAIチャット（現行・既定） |
| `itpassport_term` | ITパスポート用語の説明（予定） |
| `kids_consult` | 子供向けの学習相談（予定） |
| `tech_basic_consult` | 基本的な技術学習の相談（予定） |

- リクエストの `source` が空なら `lesson_assist` にする
- 許可リストに無い値は 400
- `Referer` や画面URLの自由文字列は保存しない
- 会話の途中で `source` が変わったら別会話にする

## 会話の区切り

1. ボディに `conversationId` があり、本人の会話で `source` が一致する → その会話に足す
2. 無く、`conversationHistory` が空 → 新しい会話を作る
3. 無く、履歴がある → 同じ利用者・同じ `source`・同じ `lesson_id` で、最終発言が6時間以内の会話があればそこへ足す。無ければ新規

応答の JSON に `conversationId` を返す。既存の `answer` / `summary` / `usage` はそのまま。フロントが無視しても動作する。

## API エンドポイント

### 学習アシスタント（既存＋保存）

```http
POST /api/ai/assist
Authorization: Bearer [JWTトークン]
Content-Type: application/json

{
  "question": "質問内容",
  "lessonId": 1,
  "source": "lesson_assist",
  "conversationId": 12,
  "conversationHistory": [
    { "role": "user", "content": "前回の質問" },
    { "role": "assistant", "content": "前回の要約または回答" }
  ]
}
```

**レスポンス（成功）:**
```json
{
  "success": true,
  "answer": "回答本文",
  "summary": "会話履歴用の短い要約",
  "conversationId": 12,
  "usage": {
    "promptTokens": 500,
    "completionTokens": 200,
    "totalTokens": 700
  }
}
```

保存する質問はリクエストの `question` だけである。モデルへ渡している連結プロンプト（教材全文つき）は保存しない。

### 管理者: 利用状況

```http
GET /api/ai/admin/usage?from=&to=&userId=&feature=&source=
Authorization: Bearer [JWTトークン]
```

- 認証: ロール5以上
- 件数、成功数、トークン合計、利用者別・画面別の小計を返す

### 管理者: 会話一覧

```http
GET /api/ai/admin/conversations?userId=&lessonId=&source=&from=&to=&page=&per_page=
Authorization: Bearer [JWTトークン]
```

- 認証: ロール5以上
- 本文は返さない。利用者名、ログインコード、source、レッスン名、開始、最終発言、発言数、トークン合計

### 管理者: 会話詳細

```http
GET /api/ai/admin/conversations/:id
Authorization: Bearer [JWTトークン]
```

- 認証: ロール5以上
- 発言を時刻順に返す（`content` / `summary` を含む）

### 権限

| ロール | 閲覧範囲 |
|---|---|
| 9 / 10 | 全利用者 |
| 5 | 自拠点の利用者だけ（`satellite_ids` の重なり） |
| 4 以下 | 403 |

権限外の利用者を指定した場合は 404 とする。

## 利用ログのみの機能

次の機能は `ai_usage_logs` だけ書く。提案文・評価文の本文は保存しない（日報・体調などを含むため）。

- `POST /api/ai/suggest-work-content`
- `POST /api/ai/suggest-support-content`
- `POST /api/ai/suggest-advice`
- 週次・月次評価AI（`/api/weekly-evaluation-ai/*`、`/api/monthly-evaluation-ai/*`）
- `POST /api/test/learning/generate-feedback`

## マイグレーション

本番・既存DB:

```bash
# /opt/studysphere 上の例
docker compose --env-file .env.production exec -T db sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" curriculum-portal' < db/migrations/create_ai_conversation_tables.sql
```

新規環境は `db/init.sql` に同一定義がある。

## セキュリティ・運用上の注意

- 教材本文、APIキー、JWTは保存しない
- アプリケーションログに質問・回答の全文を出さない（文字数とトークン数のみ）
- 保存失敗しても利用者へのAI応答は返す
- 保存期間の日次削除（案: 1年）は未実装
- 管理画面のUIはこのリポジトリの対象外（APIのみ）

## 対象外

- クライアントが送った `conversationHistory` を正本として保存すること
- 指導員（ロール4）による担当利用者トークの閲覧
- 週次・月次・提案APIの生成本文の保存
- ITパスポートRAGやシラバス全文のプロンプト投入（別検討）
