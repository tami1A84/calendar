---
for: 文字の大きさ、太さ、書体、数字の見せ方。
materials:
  - .ghost/materials/tokens.css
---

## Usage

基準はDynamic Type（`font: -apple-system-body`）。日付の数字だけ `ui-rounded` にして、粘土の丸みを数字に移す。

## Rules

- 文字はすべて `--text-*` のトークンで指定する。`px` で文字の大きさを書かない。
- 月の名前（「12月」）、年（「2026年」）、予定の詳細の名前は `--text-large`。
- 日付の数字は `--text-day`（`--font-numeral`）。時刻と日付の数字は `font-variant-numeric: tabular-nums`。
- 月の中の予定の名前は `--text-chip` で1行、はみ出したら切る。日の中の予定の名前は `--text-event`。
- 入力欄の文字は16px以上（Safariに拡大させない）。

## Never

- 日付の数字を太字の角ばった書体にしない。代わりに `--font-numeral`。
- 予定の名前を大文字にしたり字間を広げたりしない。
