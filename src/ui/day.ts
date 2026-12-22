// 日の画面（pattern.day）。週の帯、日付の行、終日の予定、24時間の時間割、今の線。

import { h } from '../lib/dom'
import { addDaysUTC, dayLine, dayStart, hm, parseKey, todayKey, weekStart, WEEKDAYS } from '../lib/dates'
import { naddrEncode } from 'nostr-tools/nip19'
import { statusOf, visibleEvents } from '../lib/store'
import type { CalEvent } from '../lib/nip52'
import { addButton, topbar } from './bars'
import { indexByDay, placeTimed } from './layout'

export function eventHref(ev: CalEvent): string {
  return `#/e/${naddrEncode({ kind: ev.kind, pubkey: ev.pubkey, identifier: ev.d })}`
}

export function dayScreen(k: string, onAdd: (dateKey?: string) => void, go: (k: string) => void): HTMLElement {
  const p = parseKey(k)!
  const today = todayKey()
  const byDay = indexByDay(visibleEvents())
  const evs = byDay.get(k) ?? []
  const start = dayStart(k)

  const ws = weekStart(k)
  const strip = h(
    'ol',
    { class: 'week-strip' },
    [0, 1, 2, 3, 4, 5, 6].map((i) => {
      const d = addDaysUTC(ws, i)
      const dp = parseKey(d)!
      const cls = d === today ? 'today' : d === k ? 'selected' : ''
      return h(
        'li',
        {},
        h(
          'a',
          { href: `#/d/${d}`, class: cls, 'aria-current': d === k ? 'date' : null, 'aria-label': `${dp.m}月${dp.d}日` },
          h('span', { class: `wd${i === 0 || i === 6 ? ' weekend' : ''}` }, WEEKDAYS[i]!),
          h('span', { class: `num${d === k ? ' on' : ''}` }, String(dp.d)),
          (byDay.get(d)?.length ?? 0) > 0 ? h('span', { class: 'dot', 'aria-hidden': 'true' }) : null,
        ),
      )
    }),
  )

  const allDay = evs.filter((e) => e.allDay)
  const hours = []
  for (let hr = 0; hr < 24; hr++)
    hours.push(h('div', { class: 'hour', style: `--i:${hr}` }, h('span', { class: 'hour-label' }, hr === 0 ? '' : `${hr}:00`)))
  const placed = placeTimed(evs, start).map((pl) =>
    h(
      'a',
      {
        class: `block${statusOf(pl.ev.coord) === 'tentative' ? ' tentative' : ''}${pl.height < 40 ? ' short' : ''}`,
        href: eventHref(pl.ev),
        style: `--top:${pl.top / 60};--len:${pl.height / 60};--col:${pl.col};--cols:${pl.cols}`,
      },
      h('span', { class: 'block-title' }, pl.ev.title),
      pl.height >= 40 ? h('span', { class: 'block-time' }, timeRange(pl.ev)) : null,
      pl.height >= 60 && pl.ev.location ? h('span', { class: 'block-place' }, pl.ev.location) : null,
    ),
  )
  const nowSec = Date.now() / 1000
  const nowLine =
    k === today ? h('div', { class: 'now', style: `--top:${(nowSec - start) / 3600}`, 'aria-hidden': 'true' }) : null

  const timeline = h('div', { class: 'timeline' }, hours, h('div', { class: 'blocks' }, placed), nowLine)

  const main = h(
    'main',
    { class: 'day-main' },
    h('p', { class: 'day-line' }, dayLine(k)),
    allDay.length
      ? h(
          'ul',
          { class: 'all-day', 'aria-label': '終日' },
          allDay.map((ev) =>
            h('li', {}, h('a', { class: `band${statusOf(ev.coord) === 'tentative' ? ' tentative' : ''}`, href: eventHref(ev) }, ev.title)),
          ),
        )
      : null,
    timeline,
  )
  swipe(main, (dir) => go(addDaysUTC(k, dir)))

  const screen = h(
    'div',
    { class: 'screen day-screen' },
    topbar({ back: { href: `#/m/${p.y}-${String(p.m).padStart(2, '0')}`, label: `${p.m}月` }, right: [addButton(() => onAdd(k))] }),
    h('div', { class: 'week glass' }, strip),
    main,
  )
  // 開いたとき：今日なら今の1時間前、そうでなければ8時を上端にする
  requestAnimationFrame(() => {
    const hourPx = timeline.getBoundingClientRect().height / 24
    const target = k === today ? Math.max(0, (nowSec - start) / 3600 - 1) : 8
    const top = timeline.getBoundingClientRect().top + window.scrollY + hourPx * target
    const sticky = (screen.querySelector('.topbar')?.getBoundingClientRect().height ?? 0) + (screen.querySelector('.week')?.getBoundingClientRect().height ?? 0)
    window.scrollTo(0, Math.max(0, top - sticky))
  })
  return screen
}

export function timeRange(ev: CalEvent): string {
  if (ev.allDay) return '終日'
  return ev.end ? `${hm(ev.start!)}〜${hm(ev.end)}` : hm(ev.start!)
}

/** 横に払って日を送る。縦の動きが大きいときは送らない。 */
function swipe(el: HTMLElement, onSwipe: (dir: 1 | -1) => void) {
  let x0 = 0, y0 = 0, t0 = 0, tracking = false
  el.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return
    tracking = true
    x0 = e.touches[0]!.clientX
    y0 = e.touches[0]!.clientY
    t0 = Date.now()
  }, { passive: true })
  el.addEventListener('touchend', (e) => {
    if (!tracking) return
    tracking = false
    const t = e.changedTouches[0]!
    const dx = t.clientX - x0
    const dy = t.clientY - y0
    if (Date.now() - t0 > 600 || Math.abs(dx) < 60 || Math.abs(dy) > Math.abs(dx) * 0.6) return
    onSwipe(dx < 0 ? 1 : -1)
  }, { passive: true })
}
