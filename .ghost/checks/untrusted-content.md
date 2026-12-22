---
name: untrusted-content
description: 予定の名前・場所・メモ・プロフィールを、HTMLとしてではなくテキストとして描画している。
severity: high
references:
  - foundation.family
  - pattern.event
---

予定のタグ、本文、kind:0 の名前を画面に出す箇所をすべて確認する。
`innerHTML`、`insertAdjacentHTML`、`outerHTML`、テンプレート文字列でHTMLを組み立てて差し込んでいれば指摘する。
リンクと添付ファイル（`imeta` の url、Blossom の返事の url）が `https:` 以外のスキームを通していれば指摘する。知らない人の写真を自動で読み込んでいれば指摘する。
