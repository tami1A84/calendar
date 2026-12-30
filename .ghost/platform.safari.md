---
for: HTMLのhead、マニフェスト、アプリアイコン、ビューポート、スクロール、入力欄、ストレージ、オフライン、バッジ、共有、View Transitions、配信の設定。
materials:
  - .ghost/materials/app-icon-source.jpg
  - index.html
  - public/manifest.webmanifest
  - public/sw.js
  - vercel.json
  - scripts/build-icons.py
---

## Usage

前提は **iOS 18以降のSafariで、ホーム画面に追加したWebアプリ**。タブで開いても動くが、基準はホーム画面から起動した状態。
ネイティブらしさは、OSの仕組みにそのまま乗ることで作る：文書のスクロール、システムフォント、日付と時刻の入力欄のOSのホイール、
`<dialog>` と popover、View Transitions、共有シート、アプリのバッジ、webcal の照会カレンダー。

## Rules

### head とマニフェスト

- ビューポートは `width=device-width, initial-scale=1, viewport-fit=cover`。拡大を禁止しない（Obligation）。
- `theme-color` はライトとダークで2つ（値は `--bg-paper`）。`color-scheme` は `light dark`。`format-detection` で電話番号の自動リンクを止める。
- `manifest.webmanifest`：`"display": "standalone"`、`"lang": "ja"`、`"name"`・`"short_name"` は「カレンダー」、`id` と `start_url` は `/#/`。

### アプリアイコン

- 元の絵は `.ghost/materials/app-icon-source.jpg`（1024×1024、粘土のカレンダー）。描き直さず、色も変えない。アプリの中の画面で見せる絵（`art-*`）は、元の絵を縮めるだけ。
- ホーム画面とタブのアイコンは、白い地を残さず、粘土の色を端まで（オーナーの依頼、2026-12-23）。元の絵の粘土の地を端まで延ばした
  `.ghost/materials/app-icon-square.jpg` と、引きにして被写体を安全な円に収めた `app-icon-maskable.jpg` から書き出す。被写体は描き直さない。
- `scripts/build-icons.py` で書き出す：`apple-touch-icon` 180px、32px、192px・512px（`any`）、512px の maskable。
- 角丸は付けない（OSが付ける）。地は透過にしない。

### 画面とスクロール

- 高さは `100dvh` と `env(safe-area-inset-*)`。`100vh` は使わない。
- スクロールするのは文書（`body`）。ステータスバーのタップで先頭へ。月の画面を開いたら、その月の頭へ1回だけ移す（アニメーションなし）。
- 画面の外の月は `content-visibility: auto` と `contain-intrinsic-size`。
- 日の画面は横に払って日を送る（縦の動きが大きいときは送らない）。`touch-action: pan-y`。
- 押せる要素は `-webkit-tap-highlight-color: transparent` と `touch-action: manipulation`。
- 日付と時刻は `<input type="date">`・`<input type="datetime-local">`。OSのホイールを使い、自前のピッカーを作らない。
- シートとキーボード：シートの下端はキーボードのすぐ上、高さは `visualViewport` の高さに収める。見出し（「キャンセル」「追加」）はシートの上に張り付けて残す。
  見えている場所とスクロールの直しは、共通部品 `src/lib/keyboard.ts`（`foundation.family`）。
- グループの中の入力欄のフォーカスの輪は、グループと同じ角丸で内側に描く。四角い `outline` を角丸のグループに重ねない。

### データ

- 端末の保存は、表示を速くするためだけ（`localStorage`、鍵ごと）。書き込みの元にしない。サインアウトで消す。
- リレーから読むのは、前に読んだところより新しい分だけ（共通部品 `src/lib/since.ts`。写真・招待状と同じ）。リレーと読むものの組ごとに「どこまで読んだか」を、予定と一緒に端末に残し、2日分は重ねる。
  初めて読むリレーと、自分のものは1週間に一度、ほかの人のもの（招待とその削除）は1日に一度、まるごと読む。リレーが最後まで返事をしたときだけ進める（オーナーの依頼、2026-12-30）。
- Service Worker がキャッシュするのは骨組みだけ。`/ics/` とリレーとの通信は入れない。
- 答えていない出席依頼の数を `navigator.setAppBadge()` で出す（使えるときだけ）。

### 配信

- 置き場所は `calendar.atwig.xyz`（Vercel）。`/ics/:id.ics` は `api/ics.ts`（Node のサーバー関数）へ。
- `api/ics.ts` は Node 22 以降の組み込みの WebSocket でリレーに問い合わせる。

### 検索のマイク（オーナーの依頼、2026-12-29）

- 検索欄の右端にマイクを置く。iPhone だけ。パソコンと、聞き取り（`SpeechRecognition`）のない iPhone には出さない。検索のほかの入力欄には置かず、iOSのキーボードのマイクに任せる。
- 押すと iPhone の聞き取りで、話した言葉を欄に入れ、打ったときと同じに絞り込む。2秒とだえたら終わる。もう一度押しても終わる。入れるだけで、確定や送信はしない。
- 聞いているあいだは、マイクの円を `--tint` で塗り、欄の薄い字を「聞いています」にする。何も聞こえなければ「聞き取れません」、許可がなければ「使えません」と出し、前の言葉に戻す。
- iOS 27 には、2回目から黙る不具合がある（WebKit 326069・321436・331739）。黙ったあとは、マイクを押すと欄を開き、キーボードのマイクで話せるようにする。アプリを開き直すと、また聞き取りから試す。
- 声は、iPhone の中で聞き取れないとき、Apple に送られることがある。@twig には届かない。
- 部品は `src/lib/dictate.ts`。検索のある5つのアプリ（連絡先・メッセージ・ポスト・カレンダー・リレー）で同じ中身にする。

## Never

- `user-scalable=no` や `maximum-scale` を使わない。
- `alert`・`confirm`・`prompt` を使わない。代わりにシート。
- 外のサイトのフォント、画像、計測のスクリプトを読み込まない。
- CSP の `connect-src` は `'self' wss: https:`。https は、添付ファイルの送り先（ご自身の Blossom サーバー）と、アドレス（NIP-05）の確認のため。
- CSP の `img-src` は `'self' data: blob: https:`。https: は、自分とフォローしている人のプロフィールの写真のため（読み込む人はアプリが決める）。blob: は、添付の写真を送る前に描き直す（EXIF を消す）ために、選んだ写真を `<img>` で読むため。これがないと写真が読めず、添付できない（2026-12-24 に直した）。
- 添付ファイルは `<input type="file" multiple>`（見えないもの）を、ボタンから開く。iPhone では写真・カメラ・ファイルから選べる。
