// 上部のバーと下部のバー（foundation.layout）。浮いて操作するものだけガラス。

import { button, h } from '../lib/dom'
import { icon } from '../lib/icons'
import { invitations } from '../lib/store'

export function topbar(opts: { back?: { href: string; label: string }; title?: string; right?: (HTMLElement | null)[] }) {
  return h(
    'header',
    { class: 'topbar glass' },
    opts.back
      ? h('a', { class: 'back', href: opts.back.href }, icon('back'), h('span', { class: 'back-label' }, opts.back.label))
      : h('span'),
    opts.title ? h('h1', { class: 'title' }, opts.title) : h('span'),
    h('div', { class: 'topbar-right' }, ...(opts.right ?? [])),
  )
}

export function addButton(onclick: () => void) {
  return button({ class: 'round tint', 'aria-label': '新規予定', onclick }, icon('plus'))
}

export function dock(handlers: { today: () => void; calendars: () => void; inbox: () => void }) {
  const count = invitations().length
  return h(
    'nav',
    { class: 'dock glass', 'aria-label': 'カレンダーの操作' },
    button({ class: 'dock-item', onclick: handlers.today }, '今日'),
    button({ class: 'dock-item', onclick: handlers.calendars }, 'カレンダー'),
    button(
      { class: 'dock-item', onclick: handlers.inbox, 'aria-label': count ? `出席依頼 ${count}件` : '出席依頼' },
      '出席依頼',
      count ? h('span', { class: 'count', 'aria-hidden': 'true' }, String(count)) : null,
    ),
  )
}
