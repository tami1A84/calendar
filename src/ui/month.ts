// 月の画面（pattern.month）。月を縦に続けて並べる。起動したときの画面。
// 表示は「コンパクト」（点）「スタック」（帯）「詳細」（名前）「リスト」（これからの予定）の4つ。

import { button, h } from '../lib/dom'
import { addMonths, daysInMonth, key, monthKey, shortDate, todayKey, weekday, WEEKDAYS, dayStart } from '../lib/dates'
import { deskMode } from '../lib/desk'
import { icon } from '../lib/icons'
import { visibleEvents, statusOf } from '../lib/store'
import { monthTitle, topbar } from './bars'
import { eventHref, timeRange } from './day'
import { indexByDay } from './layout'
import { openMenu } from './menu'
import type { CalEvent } from '../lib/nip52'

const BEFORE = 12
const AFTER = 24

export type View = 'compact' | 'stack' | 'detail' | 'list'
const VIEW_KEY = 'calendar:view'
const VIEWS: { view: View; label: string; icon: string }[] = [
  { view: 'compact', label: 'コンパクト', icon: 'compact' },
  { view: 'stack', label: 'スタック', icon: 'stack' },
  { view: 'detail', label: '詳細', icon: 'detail' },
  { view: 'list', label: 'リスト', icon: 'list' },
]

export function currentView(): View {
  try {
    const v = localStorage.getItem(VIEW_KEY)
    if (v === 'compact' || v === 'stack' || v === 'detail' || v === 'list') return v
  } catch {
    /* 保存できない環境では、はじめの表示 */
  }
  // 選んでいないときは、iPhone ではコンパクト。パソコンの広い画面では、ます目に名前が入るので詳細
  return deskMode() === 'three' ? 'detail' : 'compact'
}

function setView(v: View) {
  try {
    localStorage.setItem(VIEW_KEY, v)
  } catch {
    /* その場だけ切り替わる */
  }
}

export function monthScreen(focus: { y: number; m: number }, onChange: () => void): HTMLElement {
  const view = currentView()
  const today = todayKey()
  const events = visibleEvents()
  const byDay = indexByDay(events)
  const now = new Date()

  const viewButton = button({ class: 'glass-button', 'aria-label': '表示', title: '表示' }, icon(VIEWS.find((x) => x.view === view)!.icon))
  viewButton.addEventListener('click', () =>
    openMenu(
      viewButton,
      VIEWS.map((x) => ({
        label: x.label,
        icon: x.icon,
        checked: x.view === view,
        separated: x.view === 'list',
        onSelect: () => {
          setView(x.view)
          onChange()
        },
      })),
    ),
  )
  let title = monthTitle(focus.y, focus.m)
  const back = { href: `#/y/${focus.y}`, aria: `${focus.y}年` }
  const bar = topbar({ back, title, right: [viewButton] })

  if (view === 'list') {
    syncTitle = () => {}
    return h(
      'div',
      { class: 'screen month-screen view-list' },
      bar,
      h('main', { class: 'agenda' }, agenda(events, today)),
    )
  }

  const months: HTMLElement[] = []
  for (let i = -BEFORE; i <= AFTER; i++) {
    const { y, m } = addMonths(focus.y, focus.m, i)
    months.push(month(y, m, today, byDay, view, y === now.getFullYear() && m === now.getMonth() + 1))
  }

  // 見えている月を、上部の中央と戻る先に出す。同じ月なら触らない（上部のバーがチラつかないように）
  let shown = `${focus.y}-${focus.m}`
  const show = (y: number, m: number) => {
    if (`${y}-${m}` === shown) return
    shown = `${y}-${m}`
    const next = monthTitle(y, m)
    title.replaceWith(next)
    title = next
    const a = bar.querySelector('a')
    a?.setAttribute('href', `#/y/${y}`)
    a?.setAttribute('aria-label', `${y}年`)
  }
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue
        const el = e.target as HTMLElement
        show(Number(el.dataset.year), Number(el.dataset.month))
      }
    },
    { rootMargin: `-${BAND_TOP * 100}% 0px -${(1 - BAND_BOTTOM) * 100}% 0px` },
  )
  for (const m of months) io.observe(m)
  syncTitle = () => {
    const el = visibleMonth(months, window.innerHeight)
    if (el) show(Number(el.dataset.year), Number(el.dataset.month))
  }

  return h(
    'div',
    { class: `screen month-screen view-${view}` },
    bar,
    h('div', { class: 'weekdays', 'aria-hidden': 'true' }, WEEKDAYS.map((w, i) => h('span', { class: i === 0 || i === 6 ? 'weekend' : '' }, w))),
    h('main', { class: 'months' }, months),
  )
}

function month(y: number, m: number, today: string, byDay: Map<string, CalEvent[]>, view: View, current: boolean): HTMLElement {
  const first = weekday(`${monthKey(y, m)}-01`)
  const cells: HTMLElement[] = [
    h('li', { class: `month-label${current ? ' current' : ''}`, style: `grid-column-start:${first + 1}`, 'aria-hidden': 'true' }, `${m}月`),
  ]
  const n = daysInMonth(y, m)
  for (let d = 1; d <= n; d++) {
    const k = key({ y, m, d })
    const evs = byDay.get(k) ?? []
    const wd = (first + d - 1) % 7
    const label = `${m}月${d}日${evs.length ? `、予定${evs.length}件` : ''}`
    cells.push(
      h(
        'li',
        { class: `day${k === today ? ' today' : ''}${wd === 0 || wd === 6 ? ' weekend' : ''}`, style: d === 1 ? `grid-column-start:${first + 1}` : null },
        h('a', { href: `#/d/${k}`, 'aria-label': label }, h('span', { class: 'num' }, String(d)), marks(evs, view)),
      ),
    )
  }
  return h(
    'section',
    { class: 'month', id: `m-${monthKey(y, m)}`, 'data-year': String(y), 'data-month': String(m), 'aria-label': `${y}年${m}月` },
    m === 1 ? h('p', { class: 'month-year' }, `${y}年`) : null,
    h('ol', { class: 'month-grid' }, cells),
  )
}

/** 日のます目の中の印。コンパクトは点1つ、スタックは帯、詳細は名前。 */
function marks(evs: CalEvent[], view: View): HTMLElement | HTMLElement[] | null {
  if (!evs.length) return null
  const cls = (ev: CalEvent) => (statusOf(ev.coord) === 'tentative' ? ' tentative' : '')
  if (view === 'compact') return h('span', { class: 'dot', 'aria-hidden': 'true' })
  if (view === 'stack')
    return h('span', { class: 'bars', 'aria-hidden': 'true' }, evs.slice(0, 4).map((ev) => h('span', { class: `bar${cls(ev)}` })))
  const shown = evs.slice(0, 3).map((ev) => h('span', { class: `chip${cls(ev)}` }, ev.title))
  if (evs.length > 3) shown.push(h('span', { class: 'more' }, `ほか${evs.length - 3}件`))
  return shown
}

/** リスト：今日からの予定を日ごとに。 */
function agenda(events: CalEvent[], today: string): HTMLElement[] {
  const byDay = indexByDay(events)
  const start = dayStart(today)
  const keys = [...byDay.keys()].filter((k) => dayStart(k) >= start).sort().slice(0, 120)
  return keys.map((k) =>
    h(
      'section',
      { class: 'agenda-day' },
      h('h2', { class: `agenda-date${k === today ? ' today' : ''}` }, k === today ? `今日 ${shortDate(k)}` : shortDate(k)),
      h(
        'ul',
        {},
        byDay.get(k)!.map((ev) =>
          h(
            'li',
            {},
            h(
              'a',
              { class: `agenda-item${statusOf(ev.coord) === 'tentative' ? ' tentative' : ''}`, href: eventHref(ev) },
              h('span', { class: 'agenda-time' }, ev.allDay ? '終日' : timeRange(ev).split('〜')[0]!),
              h('span', { class: 'agenda-title' }, ev.title, ev.location ? h('span', { class: 'agenda-place' }, ev.location) : null),
            ),
          ),
        ),
      ),
    ),
  )
}

/** 月の頭へ移る（アニメーションなし）。 */
/** 見えている月を決める帯（画面の高さの割合）。IntersectionObserver と、描いた直後の合わせ方で同じ */
const BAND_TOP = 0.3
const BAND_BOTTOM = 0.35

/** 帯にかかっている最初の月。 */
export function visibleMonth(months: HTMLElement[], viewport: number): HTMLElement | null {
  const top = viewport * BAND_TOP
  const bottom = viewport * BAND_BOTTOM
  for (const el of months) {
    const r = el.getBoundingClientRect()
    if (r.bottom > top && r.top < bottom) return el
  }
  return null
}

let syncTitle: () => void = () => {}

/**
 * スクロールの位置を決めた直後に呼ぶ。見えている月を、絵が出る前に上部へ出す
 * （月の頭や戻った位置へ動かしたあと、IntersectionObserver を待つと、上部の月の名前が一瞬だけ前の月になる）。
 */
export function syncMonthTitle() {
  syncTitle()
}

export function scrollToMonth(y: number, m: number) {
  document.getElementById(`m-${monthKey(y, m)}`)?.scrollIntoView({ block: 'start' })
}
