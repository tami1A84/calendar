// 年の画面（pattern.year）。12か月の小さなます目。

import { h } from '../lib/dom'
import { daysInMonth, key, monthKey, todayKey, weekday } from '../lib/dates'
import { icon } from '../lib/icons'
import { topbar } from './bars'

export function yearScreen(y: number): HTMLElement {
  const today = todayKey()
  const thisYear = new Date().getFullYear()
  const months = []
  for (let m = 1; m <= 12; m++) {
    const first = weekday(`${monthKey(y, m)}-01`)
    const cells: HTMLElement[] = []
    for (let i = 0; i < first; i++) cells.push(h('span'))
    for (let d = 1; d <= daysInMonth(y, m); d++)
      cells.push(h('span', { class: key({ y, m, d }) === today ? 'today' : '' }, String(d)))
    months.push(
      h(
        'a',
        { class: 'mini', href: `#/m/${monthKey(y, m)}`, 'aria-label': `${y}年${m}月` },
        h('span', { class: `mini-title${y === thisYear && m === new Date().getMonth() + 1 ? ' current' : ''}` }, `${m}月`),
        h('span', { class: 'mini-grid', 'aria-hidden': 'true' }, cells),
      ),
    )
  }
  return h(
    'div',
    { class: 'screen year-screen' },
    topbar({
      back: { href: `#/y/${y - 1}`, label: `${y - 1}年` },
      right: [h('a', { class: 'glass-button capsule', href: `#/y/${y + 1}` }, h('span', {}, `${y + 1}年`), icon('chevron'))],
    }),
    h(
      'main',
      { class: 'year' },
      h('h2', { class: `year-title${y === thisYear ? ' current' : ''}` }, `${y}年`),
      h('div', { class: 'year-grid' }, months),
    ),
  )
}
