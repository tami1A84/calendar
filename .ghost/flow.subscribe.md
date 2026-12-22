---
for: 照会カレンダー（iPhoneの「カレンダー」に購読として追加するURL）と、1つの予定をiPhoneのカレンダーに追加するファイル。中身、URL、配信、更新の間隔。
materials:
  - api/ics.ts
  - src/lib/ics.ts
  - vercel.json
  - https://www.rfc-editor.org/rfc/rfc5545
---

## Usage

照会カレンダーは、iPhoneの「カレンダー」に、Nostrの予定をそのまま並べるための読み取り専用のURL。
`webcal://calendar.atwig.xyz/ics/<npub>.ics` を開くと、iOSが「照会カレンダーを追加」を出す。サーバーはそのたびにリレーから読み、iCalendar で返す。

## Rules

- 中身は、その Nostr ID の人が作った予定と、その人が「参加」「未定」と答えた他人の予定。不参加、出席依頼のまま答えていないもの、削除された予定は入れない。
- 1つの予定のファイル（`/ics/<naddr>.ics`）は、その予定だけ。カレンダー（kind:31924）の naddr なら、そこに並ぶ予定。
- サーバーは鍵を持たない。読むだけ（REQ と CLOSE）。署名を確かめてから入れる。
- `UID` は予定の座標から作り、版が変わっても同じにする。`SEQUENCE` と `LAST-MODIFIED` は `created_at`。
- 時刻つきは UTC（`…Z`）、終日は `VALUE=DATE`（終わりは含まない）。
- 文字は RFC 5545 のとおり逃がし（`\\`・`;`・`,`・改行）、75オクテットで折り返す。人が書いた文字から制御文字を除く。
- 更新の間隔は1時間（`REFRESH-INTERVAL`・`X-PUBLISHED-TTL`）。CDN のキャッシュは5分、古いものを出しながら1時間まで取り直す。
- アプリでは「カレンダー」のシートに、主ボタン「iPhoneのカレンダーに追加」（webcal のリンク）と、URL とコピーを置く。予定の詳細には「カレンダーに追加」。

## Never

- 非公開のように見せない。代わりに、URL は Nostr ID から誰でも作れる公開の中身だと分かる形（npub が見える）のままにする。
- 照会カレンダーから書き込めるように見せない。代わりに、書くのはアプリだけ。
