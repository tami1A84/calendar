// 上部のバーと、下に浮かぶ操作（foundation.layout）。ガラスは浮いて押せるものだけ（丸いボタンとカプセル）。

import { button, h } from '../lib/dom'
import { icon } from '../lib/icons'
import { tip } from '../lib/desk'
import { invitations } from '../lib/store'
import { WEEKDAYS, todayKey, weekday } from '../lib/dates'

/** 左は丸い戻る（ラベルがあればカプセル）、中央にタイトル、右に操作。 */
export function topbar(opts: {
  back?: { href: string; label?: string; aria?: string; onClick?: () => void }
  title?: HTMLElement | string
  right?: (HTMLElement | null)[]
}) {
  return h(
    'header',
    { class: 'topbar' },
    opts.back ? backLink(opts.back) : h('span'),
    typeof opts.title === 'string' ? h('h1', { class: 'title' }, opts.title) : opts.title ?? h('span'),
    h('div', { class: 'topbar-right' }, ...(opts.right ?? [])),
  )
}

/** 戻る：href はそのまま（長押し・読み上げのため）。onClick があれば、押したときはそちら（履歴を積まない）。 */
function backLink(back: { href: string; label?: string; aria?: string; onClick?: () => void }): HTMLElement {
  const a = h(
    'a',
    { class: `glass-button${back.label ? ' capsule' : ''}`, href: back.href, 'aria-label': back.aria ?? back.label ?? '戻る' },
    icon('back'),
    back.label ? h('span', {}, back.label) : null,
  )
  if (back.onClick) {
    const go = back.onClick
    a.addEventListener('click', (e) => {
      e.preventDefault()
      go()
    })
  }
  return a
}

/** 月の画面の中央：「2026年」は薄く、「12月」は太く。 */
export function monthTitle(y: number, m: number): HTMLElement {
  return h('h1', { class: 'title month-heading' }, h('span', { class: 'title-year' }, `${y}年`), h('span', {}, `${m}月`))
}

export interface DockHandlers {
  today: () => void
  calendars: () => void
  inbox: () => void
  search: () => void
  add: () => void
}

/** 下に浮かぶ操作：左に今日、中央のカプセルにカレンダー・出席依頼・検索、右に＋。 */
export function dock(handlers: DockHandlers) {
  const count = invitations().length
  const t = todayKey()
  return h(
    'nav',
    { class: 'dock', 'aria-label': 'カレンダーの操作' },
    button(
      { class: 'glass-button dock-today', onclick: handlers.today, 'aria-label': '今日', title: '今日' },
      h('span', { class: 'dock-wd' }, WEEKDAYS[weekday(t)]!),
      h('span', { class: 'dock-num' }, String(Number(t.slice(8)))),
    ),
    h(
      'div',
      { class: 'glass-capsule dock-group' },
      button({ class: 'dock-icon', onclick: handlers.calendars, 'aria-label': 'カレンダー', title: 'カレンダー' }, icon('calendars')),
      button(
        { class: 'dock-icon', title: '出席依頼', onclick: handlers.inbox, 'aria-label': count ? `出席依頼 ${count}件` : '出席依頼' },
        icon('inbox'),
        count ? h('span', { class: 'count', 'aria-hidden': 'true' }, String(count)) : null,
      ),
      button({ class: 'dock-icon', onclick: handlers.search, 'aria-label': '検索', title: tip('検索', '/') }, icon('search')),
    ),
    button({ class: 'glass-button dock-add', onclick: handlers.add, 'aria-label': '新規予定', title: tip('新規予定', 'N') }, icon('plus')),
  )
}
