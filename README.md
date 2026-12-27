# カレンダー

iPhone の Safari（ホーム画面の Web アプリ）向けの、Nostr のカレンダー（NIP-52）です。@twig の家族のアプリです。
画面・コピー・挙動は `.ghost/` のブランドガイドに従います（AGENTS.md を参照）。

## 場所

- 本番：https://calendar.atwig.xyz （パスキーの rpId は `atwig.xyz`、@twig の家族で共通）
- 照会カレンダー：`webcal://calendar.atwig.xyz/ics/<npub>.ics`（1つの予定は `/ics/<naddr>.ics`）

## 動かす

```sh
npm install
npm run dev      # http://localhost:5173 （パスキーは localhost で作れます）
npm test         # NIP-52 の読み書き、iCalendar、照会カレンダーの中身、画面の組み立て
npm run build    # dist/ に書き出し
python3 scripts/build-icons.py  # アイコンを書き出し直す（Pillow が必要）
```

照会カレンダーは Vercel のサーバー関数（`api/ics.ts`、Node 22 以降）で、`vercel.json` が `/ics/*` をそこへ書き換えます。

## 構成

- `src/lib/nip52.ts` — 予定（31922・31923）、出欠（31925）、削除（kind:5）の読み書き。署名と形を確かめてから使う。
- `src/lib/ics.ts` — iCalendar（RFC 5545）を組み立てる。アプリとサーバーで共通。
- `src/lib/feed.ts` — 照会カレンダーの中身（自分の予定と、参加・未定と答えた予定）。
- `src/lib/keys.ts` — Nosskey（パスキー）。署名はすべて `NosskeyManager` を通す。
- `src/lib/signer.ts` — 隠した入り口（Nostr Login と NIP-07 の拡張機能）。署名・暗号化・復号を、そちらに頼む。
- `src/lib/store.ts` — 状態、読み込み、保存・出欠・削除の依頼。
- `src/lib/people.ts` — 参加依頼受信者を選ぶ（フォローから探す、npub・アドレス）。
- `src/lib/upload.ts` — 添付ファイルを Blossom へ送る（ポストの `app/upload.js` と同じ送り方）。
- `src/lib/video.ts` — 動画から場所・日時・機種の情報を消す（ポストの `app/video.js` と同じ消し方）。
- `src/ui/` — 月・年・日・予定の詳細、予定の編集、出席依頼、カレンダー（照会と鍵）、初回の画面。
- `api/ics.ts` — 照会カレンダーの配信。
- `public/icons/` — `.ghost/materials/app-icon-square.jpg`・`app-icon-maskable.jpg` から `python3 scripts/build-icons.py` で書き出したアイコン（`art-*.png` はアプリの中で見せる元の絵）。

## ライセンス

[The Unlicense](LICENSE)（パブリックドメイン）
