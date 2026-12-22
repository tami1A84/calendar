---
for: 画面の切り替え、シート、日送りの動き。
materials:
  - .ghost/materials/tokens.css
---

## Usage

動きは場所を伝えるためだけ。月から日へ、年から月へは、View Transitions（Safari 18）で、押した日付がそのまま次の画面の日付になるように見せる。

## Rules

- 時間は `--dur-fast`・`--dur-normal`、イージングは `--ease` だけ。
- View Transitions は `document.startViewTransition` があるときだけ。ないときは切り替えるだけ。
- シートは下から出る（`@starting-style`）。
- ガラスのボタンは押したときだけ少し縮む。
- 動きを減らす設定では、View Transitions を使わない。

## Never

- アイコンや日付を揺らす・弾ませる・回すアニメーションをしない。
- 読み込み中にスケルトンのきらめきを出さない。代わりに、空のます目のまま待つ。
