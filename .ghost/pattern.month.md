---
for: 月の画面（起動したときの画面）。月を縦に続けたます目、今日の円、予定の名前と点、下部のバー。
materials:
  - src/ui/month.ts
---

## Usage

起動すると今月が出る。月は縦に続いていて、上へ払えば先の月、下へ払えば前の月。
日を押すとその日の画面へ。上部の「‹ 2026年」で年の画面へ。

## Rules

- 上部のバー：左「‹ 2026年」（見えている月の年）、右に＋（新規予定）。
- 曜日の行は上部のバーのすぐ下に張り付く。
- 月ごとに、見出し「12月」（今月は `--tint`）と、7列のます目。1日は、その曜日の列から始める。
- 日付の数字は、ます目の上の中央。今日は朱の円。
- ます目には、その日の予定の名前を上から（終日を先に、次に時刻の順）。入りきらない分は「ほか2件」。名前を出せない狭い幅では点だけ。
- 読み込んだ範囲は、前の12か月と先の24か月。端まで来たら足す。
- 下部のバー：「今日」（今月の頭へ戻る）、「カレンダー」（照会カレンダーと鍵のシート）、「出席依頼」（答えていない数）。

## Skeleton

```html
<header class="topbar glass"><a class="back">‹ 2026年</a><span></span><button class="round">＋</button></header>
<div class="weekdays">日 月 火 水 木 金 土</div>
<section class="month" id="m-2026-12">
  <h2 class="month-title">12月</h2>
  <ol class="month-grid"><li class="day today"><a><span class="num">22</span><span class="chip">会議</span></a></li></ol>
</section>
<nav class="dock glass">今日 / カレンダー / 出席依頼</nav>
```
