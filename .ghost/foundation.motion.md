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
- Safari のスワイプで戻ったとき（`popstate` の `hasUAVisualTransition`）と、予定から一覧へ戻るときは、View Transitions を重ねない（Safari の動きに任せる）。
- 一覧（月・年・日）から開いた予定の「戻る」は、履歴を1つ戻る（`src/lib/nav.ts`）。新しい履歴を積まない。リンクから直接開いたときは、一覧に置き換える。
  一覧に戻ったら、離れたときのスクロール位置に戻す（月の頭や日の8時に跳ばない）。日の画面は、描き直しでは位置を動かさない（オーナーの指摘、2026-12-25、招待状と同じ）。
- シートは下から出る（`@starting-style`）。
- ガラスのボタンは押したときだけ少し縮む。
- 動きを減らす設定では、View Transitions を使わない。

## Never

- アイコンや日付を揺らす・弾ませる・回すアニメーションをしない。
- 読み込み中にスケルトンのきらめきを出さない。代わりに、空のます目のまま待つ。
