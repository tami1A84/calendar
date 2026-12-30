// 起動と画面の切り替え。画面は hash で開ける（#/、#/m/2026-12、#/y/2026、#/d/2026-12-24、#/e/naddr…）。

import './app.css'
import './desktop.css'
import { decode } from 'nostr-tools/nip19'
import { h, replaceChildren } from './lib/dom'
import { parseKey, todayKey } from './lib/dates'
import { currentPubkey, signOut } from './lib/keys'
import { watchOtherTabs } from './lib/other-tab'
import { deskMode, onDeskChange } from './lib/desk'
import { startShortcuts } from './lib/shortcuts'
import { followKeyboard } from './lib/keyboard'
import { goBack, listScrollFor, noteRoute } from './lib/nav'
import { fetchOne, forget, invitations, load, refreshIfStale, start, state, subscribe } from './lib/store'
import { dock } from './ui/bars'
import { openCalendars } from './ui/calendars'
import { confirmSheet, homeScreenNotice, transition } from './ui/common'
import { dayScreen, eventHref } from './ui/day'
import { openEditor } from './ui/editor'
import { eventScreen } from './ui/event'
import { openInbox } from './ui/inbox'
import { monthScreen, scrollToMonth, syncMonthTitle } from './ui/month'
import { openSearch } from './ui/search'
import { followSigner } from './ui/other-signin'
import { signinScreen } from './ui/signin'
import { yearScreen } from './ui/year'

const app = document.getElementById('app')!

type Route =
  | { name: 'month'; y: number; m: number; explicit: boolean }
  | { name: 'year'; y: number }
  | { name: 'day'; k: string }
  | { name: 'event'; coord: string; relays: string[] }

function route(): Route {
  const hash = location.hash.replace(/^#/, '') || '/'
  const now = new Date()
  let m: RegExpExecArray | null
  if ((m = /^\/m\/(\d{4})-(\d{2})$/.exec(hash)) && Number(m[2]) >= 1 && Number(m[2]) <= 12)
    return { name: 'month', y: Number(m[1]), m: Number(m[2]), explicit: true }
  if ((m = /^\/y\/(\d{4})$/.exec(hash))) return { name: 'year', y: Number(m[1]) }
  if ((m = /^\/d\/(\d{4}-\d{2}-\d{2})$/.exec(hash)) && parseKey(m[1]!)) return { name: 'day', k: m[1]! }
  if ((m = /^\/e\/(naddr1[02-9ac-hj-np-z]+)$/.exec(hash))) {
    try {
      const d = decode(m[1]!)
      if (d.type === 'naddr') return { name: 'event', coord: `${d.data.kind}:${d.data.pubkey}:${d.data.identifier}`, relays: d.data.relays ?? [] }
    } catch {
      /* 壊れたリンクは今月へ */
    }
  }
  return { name: 'month', y: now.getFullYear(), m: now.getMonth() + 1, explicit: false }
}

let lastRouteKey = ''
let lastRouteName: string | null = null
let backHref = '#/'
const fetching = new Set<string>()

function addFor(dateKey?: string) {
  openEditor({ dateKey, onSaved: (ev) => (location.hash = eventHref(ev)) })
}

// ── パソコンの広い画面（foundation.desktop）：左に月（か年・リスト）、右に日（か予定）を並べる ──
// 左は .pane--list の中で、右は文書でスクロールする。それより狭い画面は、iPhone と同じに1枚ずつ替える
const leftPane = h('div', { class: 'pane pane--list' })
const rightPane = h('div', { class: 'pane pane--read' })
let left: Route | null = null // 左に出している月か年
let leftKey = ''
let day = '' // 右に出している日（予定を開いているあいだも、戻る先として覚える）

const dockHandlers = (r: Route) => ({
  today: () => goToday(r),
  calendars: () => openCalendars(onSignOut),
  inbox: () => openInbox(),
  search: () => openSearch(),
  add: () => addFor(r.name === 'day' ? r.k : wide() ? day : undefined),
})
const wide = () => deskMode() === 'three'

/** パソコンでは、下に浮かぶ操作を、上のバーの右に入れる。 */
function placeDock(screen: HTMLElement, r: Route) {
  screen.querySelector('.topbar-right')?.prepend(dock(dockHandlers(r)))
}

function eventView(r: Route & { name: 'event' }): HTMLElement {
  const ev = state.events.get(r.coord) ?? null
  if (!ev && !fetching.has(r.coord)) {
    fetching.add(r.coord)
    void fetchOne(r.coord, r.relays).finally(() => render())
  }
  return eventScreen(ev, { backHref, onBack: () => goBack(backHref), onEdit: (prev) => openEditor({ prev, onSaved: () => render() }) })
}

function dayView(k: string, autoScroll: boolean): HTMLElement {
  return dayScreen(
    k,
    (next) =>
      transition(() => {
        history.replaceState(null, '', `#/d/${next}`)
        backHref = `#/d/${next}`
        render({ fresh: true })
      }),
    autoScroll,
  )
}

/** 左の月で、右に開いている日（リストでは予定）に印を付ける。 */
function markLeft(r: Route, moved: boolean) {
  const href = r.name === 'event' && leftPane.querySelector('.agenda') ? location.hash : `#/d/${day}`
  for (const a of leftPane.querySelectorAll('[aria-current]')) a.removeAttribute('aria-current')
  const link = leftPane.querySelector<HTMLElement>(`main a[href="${href}"]`)
  link?.setAttribute('aria-current', 'true')
  if (moved) link?.scrollIntoView({ block: 'nearest' })
  return !!link
}

function renderWide(r: Route, moved: boolean) {
  if (rightPane.parentNode !== app) {
    replaceChildren(app, leftPane, rightPane)
    leftKey = ''
    day ||= todayKey()
  }
  if (r.name === 'day') day = r.k
  else if (r.name === 'month' && !r.explicit && moved) day = todayKey()
  if (r.name === 'month' || r.name === 'year') left = r
  const own = r.name === 'month' || r.name === 'year'
  const drawLeft = () => {
    const l = left as Route & { name: 'month' | 'year' }
    const key = l.name === 'year' ? `y${l.y}` : `m${l.y}-${l.m}`
    const same = key === leftKey
    const y = leftPane.firstElementChild?.scrollTop ?? 0
    leftKey = key
    const screen = l.name === 'year' ? yearScreen(l.y) : monthScreen({ y: l.y, m: l.m }, () => render({ fresh: true }))
    placeDock(screen, r)
    replaceChildren(leftPane, screen)
    if (same && !(own && moved)) screen.scrollTop = y
    else if (l.name === 'month') scrollToMonth(l.y, l.m)
    if (l.name === 'month') syncMonthTitle()
  }
  if (!left) {
    const d = parseKey(day)!
    left = { name: 'month', y: d.y, m: d.m, explicit: true }
  }
  // 日や予定を開いただけなら、左は作り直さない（スクロールの位置を動かさない）
  if (own || !moved || !leftKey) drawLeft()
  // 左にない月の日を開いたら（検索・出席依頼から）、その月へ
  if (!markLeft(r, moved && r.name === 'day') && moved && r.name === 'day' && !leftPane.querySelector('.agenda')) {
    const d = parseKey(r.k)!
    left = { name: 'month', y: d.y, m: d.m, explicit: true }
    drawLeft()
    markLeft(r, false)
  }

  const y = window.scrollY
  const shown = rightPane.dataset.key
  rightPane.dataset.key = r.name === 'event' ? location.hash : day
  rightPane.dataset.screen = r.name === 'event' ? 'event' : 'day'
  const same = shown === rightPane.dataset.key
  replaceChildren(rightPane, r.name === 'event' ? eventView(r) : dayView(day, !same))
  if (same) window.scrollTo(0, y)
  else if (r.name === 'event') window.scrollTo(0, 0)
}

function render(opts: { fresh?: boolean } = {}) {
  if (!state.me) return
  if (document.querySelector('dialog[open]')) return void (pendingRender = true)
  const r = route()
  const routeKey = location.hash || '#/'
  const moved = routeKey !== lastRouteKey
  const fresh = opts.fresh || moved
  const y = window.scrollY
  const prev = lastRouteName ? { name: lastRouteName, key: lastRouteKey } : null
  if (fresh && routeKey !== lastRouteKey) noteRoute(prev, r.name, y, lastRouteKey === '')
  // 予定から、離れたその一覧に戻ったときは、離れたときの位置に（月の頭や8時に跳ばない）
  const restore = fresh && routeKey !== lastRouteKey ? listScrollFor(prev?.name ?? null, routeKey) : null
  lastRouteKey = routeKey
  lastRouteName = r.name
  document.body.dataset.screen = r.name
  const mode = deskMode()
  if (mode === 'one') delete document.documentElement.dataset.desk
  else document.documentElement.dataset.desk = mode
  if (mode === 'three') {
    renderWide(r, moved)
    showBadge()
    return
  }

  let screen: HTMLElement
  if (r.name === 'year') screen = yearScreen(r.y)
  else if (r.name === 'day')
    screen = dayView(r.k, fresh && restore === null)
  else if (r.name === 'event') screen = eventView(r)
  else screen = monthScreen({ y: r.y, m: r.m }, () => render({ fresh: true }))

  const withDock = r.name !== 'event'
  if (withDock && mode === 'two') placeDock(screen, r)
  replaceChildren(
    app,
    screen,
    r.name === 'month' ? homeScreenNotice() : null,
    withDock && mode === 'one' ? dock(dockHandlers(r)) : null,
  )
  if (restore !== null) window.scrollTo(0, restore)
  else if (r.name === 'month') {
    if (fresh) scrollToMonth(r.y, r.m)
    else window.scrollTo(0, y)
  } else if (!fresh) window.scrollTo(0, y)
  else if (r.name !== 'day') window.scrollTo(0, 0)
  if (r.name === 'month') syncMonthTitle()
  showBadge()
}

function showBadge() {
  // 答えていない出席依頼の数をアプリのバッジに
  const n = invitations().length
  const nav = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> }
  void (n ? nav.setAppBadge?.(n) : nav.clearAppBadge?.())?.catch(() => {})
}

function goToday(r: Route) {
  const now = new Date()
  if (wide()) {
    if (location.hash === '' || location.hash === '#/') {
      day = todayKey()
      leftKey = '' // 今月まで戻す
      return render({ fresh: true })
    }
    return void (location.hash = '#/')
  }
  if (r.name === 'day') return transition(() => (location.hash = `#/d/${todayKey()}`))
  if (location.hash === '' || location.hash === '#/') return scrollToMonth(now.getFullYear(), now.getMonth() + 1)
  location.hash = '#/'
}

let pendingRender = false
document.addEventListener(
  'close',
  () => {
    if (!pendingRender) return
    pendingRender = false
    requestAnimationFrame(() => render())
  },
  true,
)

async function onSignOut() {
  if (!(await confirmSheet(null, 'サインアウト'))) return
  const me = state.me
  signOut()
  if (me) forget(me)
  delete document.documentElement.dataset.desk
  left = null
  day = ''
  location.hash = '#/'
  signinScreen(begin)
}

function begin(pubkey: string) {
  start(pubkey)
  lastRouteKey = ''
  render({ fresh: true })
  void load()
}

// 戻る・進むは popstate で、その場で描く。hashchange を待つと、そのあいだに前の画面（予定の詳細）の上部が一瞬見え、
// 上部の戻るボタンと週の帯がチラついて見える（オーナーの指摘、2026-12-25）。同じ hash を2回描かない
// Safari のスワイプで戻ったときは、Safari が動きを付けるので、こちらの動きは重ねない（招待状と同じ）
let pendingKey: string | null = null
function navigate(uaTransition: boolean) {
  const key = location.hash || '#/'
  if (key === lastRouteKey || key === pendingKey) return
  const r = route()
  if (r.name !== 'event') backHref = key
  const update = () => {
    pendingKey = null
    render()
  }
  // 月 → 日、年 → 月 のときだけ、View Transitions で場所を伝える。予定から戻るときは付けない（一覧が元の位置に戻るだけ）
  if (!uaTransition && !wide() && lastRouteName !== 'event' && (r.name === 'day' || r.name === 'month')) {
    pendingKey = key
    transition(update)
  } else update()
}
window.addEventListener('popstate', (e) => navigate(!!(e as PopStateEvent & { hasUAVisualTransition?: boolean }).hasUAVisualTransition))
window.addEventListener('hashchange', () => navigate(false))

// スクロールの位置は自分で戻す（ブラウザが先に動かすと、描く前の画面がずれて見える）
if ('scrollRestoration' in history) history.scrollRestoration = 'manual'

subscribe(() => render())

const wake = () => {
  if (document.visibilityState === 'visible') refreshIfStale()
}
document.addEventListener('visibilitychange', wake)
window.addEventListener('pageshow', wake)

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  void navigator.serviceWorker.register('/sw.js')
}

followKeyboard()
followSigner()
watchOtherTabs(currentPubkey)

onDeskChange(() => render({ fresh: true }))
// 並べて見ているあいだに左で別の日や予定を選んだら、置き換える（一日ずつ履歴に残すと、戻るのに何度も押すことになるため）
leftPane.addEventListener('click', (e) => {
  const href = (e.target as Element).closest('a')?.getAttribute('href')
  if (!href || !/^#\/[de]\//.test(href) || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return
  if (lastRouteName !== 'day' && lastRouteName !== 'event') return
  e.preventDefault()
  location.replace(href)
})
startShortcuts({
  list: () => {
    const area = wide() ? leftPane : app
    const rows = wide() ? '.day a, .agenda-item' : '.day a, .agenda-item, .band, .block'
    return area.querySelector(rows) ? { area, rows } : null
  },
  opens: wide,
  back: () => app.querySelector<HTMLElement>(wide() ? '.event-screen .topbar > a' : '.event-screen .topbar > a, .day-screen .topbar > a'),
  search: () => app.querySelector<HTMLElement>('.dock [aria-label="検索"]'),
  create: () => app.querySelector<HTMLElement>('.dock-add'),
})

const me = currentPubkey()
if (me) begin(me)
else {
  replaceChildren(app, h('div'))
  signinScreen(begin)
}
