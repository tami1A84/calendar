// 月の画面（pattern.month）。月を縦に続けて並べる。起動したときの画面。

import { h } from '../lib/dom'
import { addMonths, daysInMonth, key, monthKey, todayKey, weekday, WEEKDAYS } from '../lib/dates'
import { visibleEvents, statusOf } from '../lib/store'
import { addButton, topbar } from './bars'
import { indexByDay } from './layout'
import type { CalEvent } from '../lib/nip52'

const BEFORE = 12
const AFTER = 24
const CHIPS = 3

export function monthScreen(focus: { y: number; m: number }, onAdd: (dateKey?: string) => void): HTMLElement {
  const today = todayKey()
  const byDay = indexByDay(visibleEvents())
  const now = new Date()
  const back = h('a', { class: 'back', href: `#/y/${focus.y}` }, h('span', { class: 'back-label' }, `${focus.y}年`))
  const bar = topbar({ right: [addButton(() => onAdd())] })
  bar.firstElementChild!.replaceWith(back)

  const months: HTMLElement[] = []
  for (let i = -BEFORE; i <= AFTER; i++) {
    const { y, m } = addMonths(focus.y, focus.m, i)
    months.push(month(y, m, today, byDay, y === now.getFullYear() && m === now.getMonth() + 1))
  }

  // 見えている月の年を、上部の左に出す
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue
        const y = (e.target as HTMLElement).dataset.year!
        back.textContent = `${y}年`
        back.setAttribute('href', `#/y/${y}`)
      }
    },
    { rootMargin: '-20% 0px -75% 0px' },
  )
  for (const m of months) io.observe(m)

  return h(
    'div',
    { class: 'screen month-screen' },
    bar,
    h('div', { class: 'weekdays', 'aria-hidden': 'true' }, WEEKDAYS.map((w, i) => h('span', { class: i === 0 || i === 6 ? 'weekend' : '' }, w))),
    h('main', { class: 'months' }, months),
  )
}

function month(y: number, m: number, today: string, byDay: Map<string, CalEvent[]>, current: boolean): HTMLElement {
  const first = weekday(`${y}-${String(m).padStart(2, '0')}-01`)
  const days: HTMLElement[] = []
  for (let i = 0; i < first; i++) days.push(h('li', { class: 'day empty', 'aria-hidden': 'true' }))
  const n = daysInMonth(y, m)
  for (let d = 1; d <= n; d++) {
    const k = key({ y, m, d })
    const evs = byDay.get(k) ?? []
    const wd = (first + d - 1) % 7
    const label = `${m}月${d}日${evs.length ? `、予定${evs.length}件` : ''}`
    days.push(
      h(
        'li',
        { class: `day${k === today ? ' today' : ''}${wd === 0 || wd === 6 ? ' weekend' : ''}` },
        h(
          'a',
          { href: `#/d/${k}`, 'aria-label': label, 'data-day': k },
          h('span', { class: 'num' }, String(d)),
          evs.slice(0, CHIPS).map((ev) =>
            h('span', { class: `chip${statusOf(ev.coord) === 'tentative' ? ' tentative' : ''}${ev.allDay ? ' all-day' : ''}` }, ev.title),
          ),
          evs.length > CHIPS ? h('span', { class: 'more' }, `ほか${evs.length - CHIPS}件`) : null,
          evs.length ? h('span', { class: 'dot', 'aria-hidden': 'true' }) : null,
        ),
      ),
    )
  }
  return h(
    'section',
    { class: 'month', id: `m-${monthKey(y, m)}`, 'data-year': String(y), 'aria-label': `${y}年${m}月` },
    h('h2', { class: `month-title${current ? ' current' : ''}` }, m === 1 ? h('span', { class: 'month-year' }, `${y}年`) : null, `${m}月`),
    h('ol', { class: 'month-grid' }, days),
  )
}

/** 月の頭へ移る（アニメーションなし）。 */
export function scrollToMonth(y: number, m: number) {
  document.getElementById(`m-${monthKey(y, m)}`)?.scrollIntoView({ block: 'start' })
}
