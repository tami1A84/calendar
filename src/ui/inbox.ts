// 出席依頼のシート（pattern.inbox）。答えていない、これからの他人の予定。

import { h, replaceChildren } from '../lib/dom'
import { invitations, subscribe } from '../lib/store'
import { openSheet, nameOf } from './common'
import { eventHref } from './day'
import { rsvpControl, whenLines } from './event'

export function openInbox() {
  const s = openSheet({ title: '出席依頼' })
  const list = h('ul', { class: 'inbox' })
  const paint = () => {
    replaceChildren(
      list,
      invitations().map((ev) => {
        const [l1, l2] = whenLines(ev)
        return h(
          'li',
          { class: 'invite' },
          h(
            'a',
            { class: 'invite-main', href: eventHref(ev), onclick: () => s.close() },
            h('span', { class: 'invite-title' }, ev.title),
            h('span', { class: 'invite-when' }, `${l1} ${l2}`),
            h('span', { class: 'invite-by' }, nameOf(ev.pubkey)),
          ),
          rsvpControl(ev),
        )
      }),
    )
  }
  paint()
  const off = subscribe(paint)
  void s.closed.then(() => off())
  s.body.append(list)
}
