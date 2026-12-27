// 「カレンダー」のシート（pattern.calendars）。照会カレンダーの追加、自分の Nostr ID、鍵の操作。

import { button, h, saveFile } from '../lib/dom'
import { npub, shortNpub } from '../lib/format'
import { icon } from '../lib/icons'
import { feedUrls } from '../lib/ics'
import { backupCurrent } from '../lib/keys'
import { state } from '../lib/store'
import { avatar, copyNear, errorSheet, nameOf, openSheet } from './common'

export function openCalendars(onSignOut: () => void) {
  const me = state.me
  if (!me) return
  const s = openSheet({ title: 'カレンダー' })
  const id = npub(me)
  const urls = feedUrls(id, location.origin)

  const urlRow = button({ class: 'copy-row', 'aria-label': '照会のURLをコピー' }, h('span', { class: 'mono url' }, urls.https), icon('copy'))
  urlRow.addEventListener('click', () => void copyNear(urlRow, urls.https))
  const idRow = button({ class: 'copy-row', 'aria-label': 'Nostr IDをコピー' }, avatar(me), h('span', { class: 'me' }, h('span', { class: 'me-name' }, nameOf(me)), h('span', { class: 'mono' }, shortNpub(me))), icon('copy'))
  idRow.addEventListener('click', () => void copyNear(idRow, id))

  const backup = button({ class: 'secondary' }, 'バックアップを保存')
  backup.addEventListener('click', () => {
    const info = backupCurrent()
    if (!info) return errorSheet('保存できませんでした。もう一度お試しください。')
    const name = `calendar-backup-${shortNpub(info.pubkey).replace('…', '-')}.json`
    const blob = new Blob([JSON.stringify(info, null, 2)], { type: 'application/json' })
    const file = new File([blob], name, { type: 'application/json' })
    try {
      saveFile(file)
    } catch {
      errorSheet('保存できませんでした。もう一度お試しください。')
    }
  })

  s.body.append(
    h('a', { class: 'primary', href: urls.webcal }, 'iPhoneのカレンダーに追加'),
    urlRow,
    h('div', { class: 'group' }, idRow),
    // 隠した入り口から入っているときは、この端末に鍵がない
    ...(backupCurrent() ? [backup] : []),
    button({ class: 'secondary', onclick: () => (s.close(), onSignOut()) }, 'サインアウト'),
  )
}
