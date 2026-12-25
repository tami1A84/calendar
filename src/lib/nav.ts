// 一覧（月・年・日）と予定の詳細のあいだの行き来（foundation.motion）。DOM の履歴だけを使う。共通部品：招待状の src/lib/nav.ts と同じ考え方。
// 一覧から開いた予定の「戻る」は、履歴を1つ戻る（新しい履歴を積まない）。
// リンクから直接開いたときは、一覧に置き換える（Safari の戻るで予定に戻らないように）。
// 一覧に戻ったら、離れたときのスクロール位置に戻す（月の頭や8時に跳ばない）。

export interface NavState {
  /** このアプリの中で、一覧から開いた予定か */
  fromList: boolean
  /** 離れた一覧の hash と、そのときのスクロール位置 */
  listKey: string | null
  listScroll: number | null
}

export const nav: NavState = { fromList: false, listKey: null, listScroll: null }

const isList = (name: string | null) => name === 'month' || name === 'year' || name === 'day'

/** 画面が変わったときに呼ぶ。first は起動して最初の描画。 */
export function noteRoute(
  prev: { name: string; key: string } | null,
  next: string,
  scrollY: number,
  first: boolean,
  state: NavState = nav,
) {
  if (next !== 'event') {
    state.fromList = false
    return
  }
  if (prev && isList(prev.name) && !first) {
    state.fromList = true
    state.listKey = prev.key
    state.listScroll = scrollY
  }
}

/** 一覧に戻ったときのスクロール位置。予定から、離れたその一覧に戻ったときだけ。ほかは null（画面の決まりどおり）。 */
export function listScrollFor(prevName: string | null, key: string, state: NavState = nav): number | null {
  const y = prevName === 'event' && state.listKey === key ? state.listScroll : null
  if (prevName === 'event') {
    state.listKey = null
    state.listScroll = null
  }
  return y
}

/** 予定の「戻る」と、削除のあと。fallback は直接開いたときの行き先。 */
export function goBack(fallback: string, win: Window = window, state: NavState = nav) {
  if (state.fromList && win.history.length > 1) win.history.back()
  else win.location.replace(fallback)
}
