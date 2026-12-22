---
for: 月の画面（起動したときの画面）。月を縦に続けたます目、月の名前の置き場所、今日の円、表示の切り替え（コンパクト・スタック・詳細・リスト）。
materials:
  - src/ui/month.ts
---

## Usage

起動すると今月が出る。月は縦に続いていて、上へ払えば先の月、下へ払えば前の月。
日を押すとその日の画面へ。左上の丸い戻るで年の画面へ。手本は iOS 26 の「カレンダー」（オーナーから受け取った画面、2026-12-22）。

## Rules

- 上部：左に丸いガラスの戻る（年の画面へ）、中央に「2026年 12月」（年は `--label-tertiary`、月は太く。見えている月に合わせて変わる）、右に丸いガラスの表示の切り替え。
- 曜日の行は上部のすぐ下に張り付く。
- 月ごとに、月の名前をその月の1日の列の上に置き、1日はその曜日の列から始める（前の月の最後の週と同じ行にしない）。今月の名前は `--tint`。1月の上だけ年を書く。
- 日付の数字は、ます目の上の中央。今日は朱の円。週末は `--label-secondary`。
- 表示の切り替え（メニュー、この端末に覚える）：
  - コンパクト（はじめ）：予定がある日に青灰の点1つ。
  - スタック：予定ごとに細い帯（4つまで）。
  - 詳細：予定の名前（3つまで、残りは「ほか2件」）。週の行が高くなる。
  - リスト：今日からの予定を日ごとに並べる（区切りの線のあと）。
- 読み込んだ範囲は、前の12か月と先の24か月。
- 下に浮かぶ操作は `foundation.layout` のとおり。

## Skeleton

```html
<header class="topbar"><a class="glass-button">‹</a><h1 class="month-heading"><span class="title-year">2026年</span>12月</h1><button class="glass-button">表示</button></header>
<div class="weekdays">日 月 火 水 木 金 土</div>
<section class="month"><ol class="month-grid">
  <li class="month-label" style="grid-column-start:3">12月</li>
  <li class="day" style="grid-column-start:3"><a><span class="num">1</span><span class="dot"></span></a></li>
</ol></section>
<nav class="dock">今日 / [カレンダー 出席依頼 検索] / ＋</nav>
```
