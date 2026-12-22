---
name: ics-feed
description: 照会カレンダーは署名を確かめた予定だけを、RFC 5545 のとおり逃がして返している。
severity: high
references:
  - flow.subscribe
---

`api/ics.ts` と `src/lib/ics.ts` の変更を見る。署名を確かめずに入れている、不参加や削除済みの予定を入れている、
文字の逃がし（`\\`・`;`・`,`・改行）や75オクテットの折り返しがない、`UID` が版ごとに変わる、のどれかがあれば指摘する。
