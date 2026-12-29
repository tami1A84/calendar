// 検索のシート。予定の名前・場所・メモから探す（端末にある予定だけ）。

import { button, h, replaceChildren } from '../lib/dom'
import { canDictate, dictate } from '../lib/dictate'
import { icon } from '../lib/icons'
import { visibleEvents } from '../lib/store'
import type { CalEvent } from '../lib/nip52'
import { dayStart } from '../lib/dates'
import { openSheet } from './common'
import { eventHref } from './day'
import { whenLines } from './event'

const startOf = (ev: CalEvent) => (ev.allDay ? dayStart(ev.startDate!) : ev.start!)
const norm = (s: string) => s.normalize('NFKC').toLowerCase()

export function openSearch() {
  const s = openSheet({ title: '検索' })
  const input = h('input', { class: 'field', type: 'search', placeholder: '検索', 'aria-label': '検索', enterkeyhint: 'search', autocomplete: 'off' }) as HTMLInputElement
  const list = h('ul', { class: 'results' })
  const paint = () => {
    const q = norm(input.value.trim())
    if (!q) return replaceChildren(list)
    const hits = visibleEvents()
      .filter((ev) => norm([ev.title, ev.location ?? '', ev.content].join(' ')).includes(q))
      .sort((a, b) => startOf(a) - startOf(b))
      .slice(0, 100)
    replaceChildren(
      list,
      hits.map((ev) => {
        const [l1, l2] = whenLines(ev)
        return h(
          'li',
          {},
          h(
            'a',
            { class: 'result', href: eventHref(ev), onclick: () => s.close() },
            h('span', { class: 'result-title' }, ev.title),
            h('span', { class: 'result-when' }, `${l1} ${l2}`),
          ),
        )
      }),
    )
  }
  input.addEventListener('input', paint)
  const mic = canDictate() ? button({ class: 'mic' }, icon('mic')) : null
  if (mic) dictate(input, mic, 'search')
  s.body.append(h('div', { class: 'search-bar' }, input, mic), list)
  requestAnimationFrame(() => input.focus())
}
