// 起動と画面の切り替え。画面は hash で開ける（#/、#/m/2026-12、#/y/2026、#/d/2026-12-24、#/e/naddr…）。

import './app.css'
import { decode } from 'nostr-tools/nip19'
import { h, replaceChildren } from './lib/dom'
import { parseKey, todayKey } from './lib/dates'
import { currentPubkey, signOut } from './lib/keys'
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

function render(opts: { fresh?: boolean } = {}) {
  if (!state.me) return
  if (document.querySelector('dialog[open]')) return void (pendingRender = true)
  const r = route()
  const routeKey = location.hash || '#/'
  const fresh = opts.fresh || routeKey !== lastRouteKey
  const y = window.scrollY
  const prev = lastRouteName ? { name: lastRouteName, key: lastRouteKey } : null
  if (fresh && routeKey !== lastRouteKey) noteRoute(prev, r.name, y, lastRouteKey === '')
  // 予定から、離れたその一覧に戻ったときは、離れたときの位置に（月の頭や8時に跳ばない）
  const restore = fresh && routeKey !== lastRouteKey ? listScrollFor(prev?.name ?? null, routeKey) : null
  lastRouteKey = routeKey
  lastRouteName = r.name
  document.body.dataset.screen = r.name

  let screen: HTMLElement
  if (r.name === 'year') screen = yearScreen(r.y)
  else if (r.name === 'day')
    screen = dayScreen(
      r.k,
      (k) =>
        transition(() => {
          history.replaceState(null, '', `#/d/${k}`)
          backHref = `#/d/${k}`
          render({ fresh: true })
        }),
      fresh && restore === null,
    )
  else if (r.name === 'event') {
    const ev = state.events.get(r.coord) ?? null
    if (!ev && !fetching.has(r.coord)) {
      fetching.add(r.coord)
      void fetchOne(r.coord, r.relays).finally(() => render())
    }
    screen = eventScreen(ev, { backHref, onBack: () => goBack(backHref), onEdit: (prev) => openEditor({ prev, onSaved: () => render() }) })
  } else screen = monthScreen({ y: r.y, m: r.m }, () => render({ fresh: true }))

  const withDock = r.name !== 'event'
  replaceChildren(
    app,
    screen,
    r.name === 'month' ? homeScreenNotice() : null,
    withDock
      ? dock({
          today: () => goToday(r),
          calendars: () => openCalendars(onSignOut),
          inbox: () => openInbox(),
          search: () => openSearch(),
          add: () => addFor(r.name === 'day' ? r.k : undefined),
        })
      : null,
  )
  if (restore !== null) window.scrollTo(0, restore)
  else if (r.name === 'month') {
    if (fresh) scrollToMonth(r.y, r.m)
    else window.scrollTo(0, y)
  } else if (!fresh) window.scrollTo(0, y)
  else if (r.name !== 'day') window.scrollTo(0, 0)
  if (r.name === 'month') syncMonthTitle()

  // 答えていない出席依頼の数をアプリのバッジに
  const n = invitations().length
  const nav = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> }
  void (n ? nav.setAppBadge?.(n) : nav.clearAppBadge?.())?.catch(() => {})
}

function goToday(r: Route) {
  const now = new Date()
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
  if (!uaTransition && lastRouteName !== 'event' && (r.name === 'day' || r.name === 'month')) {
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

const me = currentPubkey()
if (me) begin(me)
else {
  replaceChildren(app, h('div'))
  signinScreen(begin)
}
