# 事業所向け匿名AI（管理者基盤）

## 概要

StudySphere にログインしない相手向けの匿名AIを、事業所ごとのHTTPSページから使えるようにするための **管理者向け基盤** である。  
本ドキュメントは実装済み仕様である。検討の経緯は `docs/202612作業/検討_匿名キッティングPCからのAI_assist.md`。

**現時点の範囲**:
- 事業所サイト（配布URL・サイトキー）の CRUD
- 子供用／学習用AIのシステムプロンプトとシラバスの編集
- サイトキーは平文をDBに保存しない（SHA-256）。作成・再発行の応答でのみ `siteKey` を返す

**まだ実装していないもの**:
- `POST /api/ai/kit-assist`（サイトキー検証・モデル呼び出し・会話保存）
- レート制限の実適用
- 会話テーブルの `user_id` NULL化と `kit_site_id`
- CORS の動的許可（`allowed_origins` を app の CORS に接続）
- 管理者画面UI（別リポジトリ）

関連する保存仕様: `docs/README_AI_CONVERSATION_STORAGE.md`

## アーキテクチャ

### 1. 役割分担

| 役割 | 実装 |
|---|---|
| 管理者設定 | `/api/ai-kit/admin/*`（JWT + ロール9以上） |
| 匿名質問応答 | 未実装（仮称 `POST /api/ai/kit-assist`） |
| 現行学習AI | `POST /api/ai/assist`（JWT必須。本機能では触らない） |

`OPENAI_API_KEY` が無くても管理者APIはマウントされる（設定編集だけ先に可能）。

### 2. 主な実装ファイル

- `scripts/aiKitAdminController.js` … サイト・プロフィールのCRUD
- `routes/aiKitAdminRoutes.js` … ルート定義と multer（シラバスupload）
- `app.js` … `/api/ai-kit` をマウント
- `db/migrations/create_ai_kit_admin_tables.sql` … 本番適用用
- `db/init.sql` … 新規環境用の同一定義と初期プロフィール

### 3. サイトキーの扱い

```
1. 管理者がサイトを作成する
   ↓
2. サーバが ssk_… 形式のキーを生成する
   ↓
3. SHA-256 を key_hash、先頭を key_prefix として保存する
   ↓
4. 平文 siteKey は作成／再発行の応答にだけ含める（以降は取得不可）
   ↓
5. 再発行すると旧キーは直ちに無効（hash が差し替わる）
```

## データベース構造

### ai_kit_sites（事業所サイト）

| 列 | 内容 |
|---|---|
| id | 主キー |
| name | 表示名（監査用。個人名ではない） |
| slug | 識別子（英小文字・数字・ハイフン、2〜63文字、UNIQUE） |
| public_url | 配布ページの HTTPS URL |
| allowed_origins | CORS 用オリジン配列（JSON） |
| allowed_sources | 使える source 配列（JSON） |
| key_prefix | キー表示用の先頭（例: `ssk_ab12cd34`） |
| key_hash | サイトキーの SHA-256（UNIQUE） |
| enabled | 有効フラグ |
| rate_limit_per_minute | キー単位の分あたり上限（kit-assist 実装時に使用） |
| rate_limit_per_day | キー単位の日あたり上限 |
| created_by / updated_by | 管理者の user_accounts.id |
| created_at / updated_at | 日時 |

### ai_assistant_profiles（プロンプト・シラバス）

| 列 | 内容 |
|---|---|
| id | 主キー |
| profile_key | `kids_consult` 等（UNIQUE） |
| display_name | 管理画面の表示名 |
| system_prompt | システムプロンプト本文 |
| syllabus_text | シラバス／参考テキスト本文 |
| syllabus_file_name | アップロード時のファイル名 |
| updated_by | 更新者 |
| created_at / updated_at | 日時 |

初期行（マイグレーション／init.sql）:

| profile_key | display_name |
|---|---|
| `kids_consult` | 子供向け学習相談 |
| `itpassport_term` | ITパスポート用語・学習支援 |
| `tech_basic_consult` | 基本的な技術学習相談 |

サイトの `allowed_sources` とプロフィールの `profile_key` は、当面この3つの allowlist に揃える。

## 管理者API

認証: `Authorization: Bearer <JWT>`  
権限: `requireAdmin`（ロール 9 以上）  
ベースパス: `/api/ai-kit`

### 事業所サイト

| 方法 | パス | 内容 |
|---|---|---|
| GET | `/admin/sites` | 一覧（キー平文は出さない） |
| POST | `/admin/sites` | 作成。応答にだけ `siteKey` |
| GET | `/admin/sites/:id` | 詳細 |
| PUT | `/admin/sites/:id` | 名称・URL・sources・有効・レート上限の更新（`slug` は変更不可） |
| POST | `/admin/sites/:id/regenerate-key` | キー再発行。旧キー無効。応答にだけ新 `siteKey` |

作成ボディ例:

```json
{
  "name": "〇〇事業所",
  "slug": "office-a",
  "publicUrl": "https://example.example/kit/office-a/",
  "allowedOrigins": ["https://example.example"],
  "allowedSources": ["kids_consult", "itpassport_term"],
  "enabled": true,
  "rateLimitPerMinute": 30,
  "rateLimitPerDay": 1000
}
```

制約:
- `publicUrl` は `https://` 必須
- `allowedSources` は allowlist 内で1つ以上
- `slug` 重複は 409

応答のサイトオブジェクト（camelCase）:

| フィールド | 内容 |
|---|---|
| id / name / slug | 識別 |
| publicUrl | HTTPS URL |
| allowedOrigins / allowedSources | 配列 |
| keyPrefix | キー先頭（平文全体ではない） |
| siteKey | 作成・再発行時のみ |
| enabled | boolean |
| rateLimitPerMinute / rateLimitPerDay | 数値 |
| createdBy / updatedBy / createdAt / updatedAt | 監査 |

### AIプロフィール（プロンプト・シラバス）

| 方法 | パス | 内容 |
|---|---|---|
| GET | `/admin/profiles` | 一覧 |
| GET | `/admin/profiles/:profileKey` | 詳細（プロンプト・シラバス本文含む） |
| PUT | `/admin/profiles/:profileKey` | 更新 |

`profileKey` は `kids_consult` / `itpassport_term` / `tech_basic_consult`。

更新は JSON または `multipart/form-data`。

| フィールド | 内容 |
|---|---|
| displayName | 表示名 |
| systemPrompt | システムプロンプト |
| syllabusText | シラバス本文（JSONで直接送る場合） |
| syllabusFileName | ファイル名（任意） |
| clearSyllabus | true のときシラバス本文とファイル名をクリア |
| syllabusFile | multipart 時のテキストファイル（最大 5MB） |

`syllabusFile` がある場合、その内容で `syllabus_text` を上書きする。

## マイグレーション（どれを流すか）

`db/migrations/` 配下は **自動では流れない**。手で適用する。  
空ボリュームの初回起動だけ、`docker-compose.yml` がマウントする `db/init.sql` が自動実行される。

| 状況 | やること |
|---|---|
| 新規サーバーで、空の `mysql_data` から起動する | **マイグレーションは不要。** 現行の `init.sql` にキット管理テーブルが入っている |
| すでに動いている本番・検証DB（今回の反映） | **マイグレーションを1回実行する**（下のコマンド） |
| 新規サーバーだが、キット管理追加より前のバックアップを復元する | 復元のあと、**マイグレーションを1回実行する** |
| マイグレーションを二重に実行した | `CREATE TABLE IF NOT EXISTS` と `INSERT ... ON DUPLICATE KEY UPDATE` のため、既存は壊れない |

確認:

```bash
cd /opt/studysphere
docker compose --env-file .env.production exec -T db sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" curriculum-portal -e "
SHOW TABLES LIKE \"ai_kit%\";
SHOW TABLES LIKE \"ai_assistant%\";
SELECT profile_key, display_name FROM ai_assistant_profiles;
"'
```

`ai_kit_sites` / `ai_assistant_profiles` とプロフィール3行が出ればよい。足りないときだけ次を実行する。

```bash
cd /opt/studysphere
docker compose --env-file .env.production exec -T db sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" curriculum-portal' < db/migrations/create_ai_kit_admin_tables.sql
```

コード反映後:

```bash
cd /opt/studysphere
docker compose --env-file .env.production up -d --build
```

## セキュリティ・運用上の注意

- サイトキー平文はDBに保存しない。作成・再発行時以外は再取得できない
- キー漏洩時は当該サイトを無効化するか、再発行する（事業所単位で止められる）
- 管理者APIはロール9以上のみ
- 個人名・利用者名・JWTは扱わない（この管理基盤の範囲）
- アプリケーションログにサイトキー平文を出さない

## 対象外（現時点）

- 匿名質問用エンドポイント本体
- 静的HTMLの配布ホスト選定（インフラ／フロント）
- 管理画面UI
- 既存 `POST /api/ai/assist` の仕様変更
