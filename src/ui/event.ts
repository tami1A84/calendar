// 予定の詳細（pattern.event）。名前、場所、日時、メモ、リンク、添付ファイル、参加依頼受信者、出欠、カレンダーに追加、共有、編集、削除。

import { button, h } from '../lib/dom'
import { dateWithWeekday, keyOf, localTimeZone, addDaysUTC, shortDate } from '../lib/dates'
import { icon } from '../lib/icons'
import { appleMapsUrl, geoOf } from '../lib/place'
import { eventUrl, APP_ORIGIN } from '../lib/ics'
import type { CalEvent, RsvpStatus } from '../lib/nip52'
import { naddrEncode } from 'nostr-tools/nip19'
import { answer, deleteEvent, isBlocked, state, statusOf } from '../lib/store'
import { topbar } from './bars'
import { avatar, confirmSheet, errorSheet, isUserCancel, nameOf } from './common'
import { timeRange } from './day'
import { sizeText } from '../lib/format'

export const ANSWERS: { status: RsvpStatus; label: string }[] = [
  { status: 'accepted', label: '参加' },
  { status: 'tentative', label: '未定' },
  { status: 'declined', label: '不参加' },
]

/** 1行目と2行目（foundation.time）。 */
export function whenLines(ev: CalEvent): [string, string] {
  if (ev.allDay) {
    const last = addDaysUTC(ev.endDate!, -1)
    return last === ev.startDate
      ? [dateWithWeekday(ev.startDate!), '終日']
      : [`${dateWithWeekday(ev.startDate!)}〜${shortDate(last)}`, '終日']
  }
  const sk = keyOf(ev.start!)
  const ek = ev.end ? keyOf(ev.end - 1) : sk
  if (sk !== ek) return [`${dateWithWeekday(sk)}〜${shortDate(ek)}`, timeRange(ev)]
  return [dateWithWeekday(sk), timeRange(ev)]
}

export function rsvpControl(ev: CalEvent, after?: () => void): HTMLElement {
  const current = statusOf(ev.coord)
  const error = h('p', { class: 'field-error', role: 'alert' })
  const group = h(
    'div',
    { class: 'segmented', role: 'group', 'aria-label': '出欠' },
    ANSWERS.map((a) => {
      const b = button({ class: `segment${current === a.status ? ' on' : ''}`, 'aria-pressed': String(current === a.status) }, a.label)
      b.addEventListener('click', async () => {
        error.textContent = ''
        for (const x of group.querySelectorAll('button')) x.disabled = true
        try {
          await answer(ev, a.status)
          after?.()
        } catch (e) {
          if (!isUserCancel(e)) error.textContent = '送れませんでした。もう一度お試しください。'
        } finally {
          for (const x of group.querySelectorAll('button')) x.disabled = false
        }
      })
      return b
    }),
  )
  return h('div', { class: 'rsvp' }, group, error)
}

export function eventScreen(
  ev: CalEvent | null,
  opts: { onEdit: (ev: CalEvent) => void; backHref: string; /** 戻る（一覧から開いたときは履歴を1つ戻る） */ onBack?: () => void },
): HTMLElement {
  if (!ev) {
    return h('div', { class: 'screen event-screen' }, topbar({ back: { href: opts.backHref, label: '戻る', onClick: opts.onBack } }), h('main', { class: 'event' }))
  }
  const mine = ev.pubkey === state.me
  // 自分の予定なら、だれを呼んだか分かるように全員を出す
  const people = ev.participants.filter((p) => mine || !isBlocked(p.pubkey))
  const [line1, line2] = whenLines(ev)
  const tz = !ev.allDay && ev.tzid && ev.tzid !== localTimeZone() ? ev.tzid : null
  const status = statusOf(ev.coord)

  const share = button({ class: 'row-button' }, icon('share'), '共有')
  share.addEventListener('click', async () => {
    const url = eventUrl(ev).replace(APP_ORIGIN, location.origin)
    try {
      if (navigator.share) await navigator.share({ title: ev.title, url })
      else await navigator.clipboard.writeText(url)
    } catch {
      /* 共有シートを閉じたときは何もしない */
    }
  })
  const naddr = naddrEncode({ kind: ev.kind, pubkey: ev.pubkey, identifier: ev.d })

  const main = h(
    'main',
    { class: 'event' },
    h('h1', { class: 'event-title' }, ev.title),
    // 場所を押すと Apple マップ（iPhone では「マップ」が開く）
    ev.location
      ? h('p', { class: 'event-place' }, h('a', { href: appleMapsUrl(ev.location, geoOf(ev)), target: '_blank', rel: 'noopener noreferrer' }, icon('pin'), ev.location))
      : null,
    h('p', { class: 'event-when' }, line1, h('br'), line2, tz ? h('span', { class: 'event-tz' }, tz) : null),
    status === 'tentative' ? h('p', { class: 'event-note' }, '未定') : null,
    !mine ? h('p', { class: 'event-by' }, avatar(ev.pubkey), nameOf(ev.pubkey)) : null,
    ev.summary || ev.content
      ? h('section', { class: 'event-section' }, h('h2', { class: 'section-label' }, 'メモ'), h('p', { class: 'event-notes' }, [ev.summary, ev.content].filter(Boolean).join('\n\n')))
      : null,
    ev.links.length
      ? h(
          'section',
          { class: 'event-section' },
          h('h2', { class: 'section-label' }, 'リンク'),
          h('ul', { class: 'links' }, ev.links.map((u) => h('li', {}, h('a', { href: u, target: '_blank', rel: 'noopener noreferrer' }, icon('link'), new URL(u).host + new URL(u).pathname.replace(/\/$/, ''))))),
        )
      : null,
    ev.attachments.length
      ? h(
          'section',
          { class: 'event-section' },
          h('h2', { class: 'section-label' }, '添付ファイル'),
          h(
            'ul',
            { class: 'links' },
            ev.attachments.map((a) =>
              h('li', {}, h('a', { href: a.url, target: '_blank', rel: 'noopener noreferrer' }, icon('attach'), h('span', { class: 'person-name' }, a.name), a.size ? h('span', { class: 'person-role' }, sizeText(a.size)) : null)),
            ),
          ),
        )
      : null,
    people.length
      ? h(
          'section',
          { class: 'event-section' },
          h('h2', { class: 'section-label' }, `参加依頼受信者 ${people.length}人`),
          h('ul', { class: 'people' }, people.map((p) => h('li', {}, avatar(p.pubkey), h('span', { class: 'person-name' }, nameOf(p.pubkey)), p.role ? h('span', { class: 'person-role' }, p.role) : null))),
        )
      : null,
    !mine ? h('section', { class: 'event-section' }, h('h2', { class: 'section-label' }, '出欠'), rsvpControl(ev)) : null,
    h(
      'div',
      { class: 'event-actions' },
      h('a', { class: 'row-button', href: `/ics/${naddr}.ics` }, icon('calendar'), 'カレンダーに追加'),
      share,
    ),
    mine ? deleteButton(ev, opts.backHref, opts.onBack) : null,
  )
  return h(
    'div',
    { class: 'screen event-screen' },
    topbar({
      back: { href: opts.backHref, label: shortBack(ev), onClick: opts.onBack },
      right: [mine ? button({ class: 'glass-button capsule', onclick: () => opts.onEdit(ev) }, h('span', {}, '編集')) : null],
    }),
    main,
  )
}

function shortBack(ev: CalEvent): string {
  const k = ev.allDay ? ev.startDate! : keyOf(ev.start!)
  const [, m, d] = k.split('-').map(Number)
  return `${m}月${d}日`
}

function deleteButton(ev: CalEvent, backHref: string, onBack?: () => void) {
  const b = button({ class: 'secondary destructive' }, '予定を削除')
  b.addEventListener('click', async () => {
    const ok = await confirmSheet('リレーに削除を依頼します。すでに読んだ人の手元からは消えないことがあります。', '削除を依頼', true)
    if (!ok) return
    b.disabled = true
    try {
      await deleteEvent(ev)
      if (onBack) onBack()
      else location.hash = backHref
    } catch (e) {
      if (!isUserCancel(e)) errorSheet('削除を依頼できませんでした。もう一度お試しください。')
    } finally {
      b.disabled = false
    }
  })
  return b
}
