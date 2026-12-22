// 新規予定・予定を編集のシート（pattern.editor）。日付と時刻は Safari の入力欄（OSのホイール）。

import { button, h } from '../lib/dom'
import { addDaysUTC, dayStart, fromLocalInput, keyOf, localTimeZone, parseKey, todayKey, toLocalInput } from '../lib/dates'
import type { CalEvent, Draft } from '../lib/nip52'
import { saveEvent } from '../lib/store'
import { isUserCancel, openSheet } from './common'

export function openEditor(opts: { dateKey?: string; prev?: CalEvent; onSaved: (ev: CalEvent) => void }) {
  const prev = opts.prev
  const day = opts.dateKey && parseKey(opts.dateKey) ? opts.dateKey : todayKey()
  // 開始の初期値：その日の次の正時（今日でなければ9時）。終了は1時間後
  const nextHour = day === todayKey() ? Math.ceil(Date.now() / 3600000) * 3600 : dayStart(day) + 9 * 3600
  let start = prev && !prev.allDay ? prev.start! : nextHour
  let end = prev && !prev.allDay ? (prev.end ?? prev.start! + 3600) : start + 3600

  const cancel = button({ class: 'text-button' }, 'キャンセル')
  const save = button({ class: 'text-button strong', disabled: !prev }, prev ? '完了' : '追加')
  const head = h('div', { class: 'sheet-head editor-head' }, cancel, h('span', { class: 'title' }, prev ? '予定を編集' : '新規予定'), save)
  const s = openSheet({ head, label: prev ? '予定を編集' : '新規予定', class: 'editor' })
  cancel.addEventListener('click', () => s.close())

  const field = (attrs: Record<string, string>) => h('input', { class: 'field', autocomplete: 'off', ...attrs }) as HTMLInputElement
  const title = field({ placeholder: 'タイトル', 'aria-label': 'タイトル', enterkeyhint: 'next' })
  const place = field({ placeholder: '場所', 'aria-label': '場所', enterkeyhint: 'done' })
  title.value = prev?.title ?? ''
  place.value = prev?.location ?? ''

  const allDay = h('input', { type: 'checkbox', role: 'switch', class: 'switch', 'aria-label': '終日' }) as HTMLInputElement
  allDay.checked = prev?.allDay ?? false
  const startIn = h('input', { class: 'when', 'aria-label': '開始' }) as HTMLInputElement
  const endIn = h('input', { class: 'when', 'aria-label': '終了' }) as HTMLInputElement
  const endError = h('p', { class: 'field-error', role: 'alert' })
  const notes = h('textarea', { class: 'field notes', placeholder: 'メモ', 'aria-label': 'メモ', rows: '3' }) as HTMLTextAreaElement
  notes.value = prev?.content ?? ''
  const error = h('p', { class: 'sheet-error', role: 'alert' })

  let startDate = prev?.allDay ? prev.startDate! : keyOf(start)
  let endDate = prev?.allDay ? addDaysUTC(prev.endDate!, -1) : keyOf(end - 1)

  const paint = () => {
    if (allDay.checked) {
      startIn.type = endIn.type = 'date'
      startIn.value = startDate
      endIn.value = endDate
    } else {
      startIn.type = endIn.type = 'datetime-local'
      startIn.value = toLocalInput(start)
      endIn.value = toLocalInput(end)
    }
    check()
  }
  const valid = () => (allDay.checked ? endDate >= startDate : end >= start)
  const check = () => {
    endError.textContent = valid() ? '' : '終了は開始のあとにしてください。'
    save.disabled = !title.value.trim() || !valid()
  }
  allDay.addEventListener('change', () => {
    if (allDay.checked) {
      startDate = keyOf(start)
      endDate = keyOf(Math.max(start, end - 1))
    } else {
      start = dayStart(startDate) + (nextHour - dayStart(keyOf(nextHour)))
      end = Math.max(start + 3600, dayStart(endDate) + (nextHour - dayStart(keyOf(nextHour))) + 3600)
    }
    paint()
  })
  startIn.addEventListener('change', () => {
    if (allDay.checked) {
      if (!parseKey(startIn.value)) return paint()
      const span = Math.round((dayStart(endDate) - dayStart(startDate)) / 86400)
      startDate = startIn.value
      endDate = addDaysUTC(startDate, Math.max(0, span))
    } else {
      const v = fromLocalInput(startIn.value)
      if (v === null) return paint()
      const len = end - start
      start = v
      end = v + Math.max(0, len) // 長さを保って終了も動かす
    }
    paint()
  })
  endIn.addEventListener('change', () => {
    if (allDay.checked) {
      if (parseKey(endIn.value)) endDate = endIn.value
    } else {
      const v = fromLocalInput(endIn.value)
      if (v !== null) end = v
    }
    paint()
  })
  title.addEventListener('input', check)
  title.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') (e.preventDefault(), place.focus())
  })

  save.addEventListener('click', async () => {
    error.textContent = ''
    if (save.disabled) return
    const draft: Draft = {
      title: title.value,
      location: place.value,
      content: notes.value,
      allDay: allDay.checked,
      ...(allDay.checked
        ? { startDate, endDate: addDaysUTC(endDate, 1) }
        : { start, end: end > start ? end : undefined, tzid: localTimeZone() }),
    }
    save.disabled = true
    try {
      const ev = await saveEvent(draft, prev)
      s.close()
      opts.onSaved(ev)
    } catch (e) {
      if (!isUserCancel(e)) error.textContent = '保存できませんでした。もう一度お試しください。'
      check()
    }
  })

  s.body.append(
    error,
    h('div', { class: 'group' }, title, place),
    h(
      'div',
      { class: 'group' },
      h('label', { class: 'row' }, h('span', {}, '終日'), allDay),
      h('label', { class: 'row' }, h('span', {}, '開始'), startIn),
      h('label', { class: 'row' }, h('span', {}, '終了'), endIn),
      endError,
    ),
    h('div', { class: 'group' }, notes),
    h('p', { class: 'footnote' }, '予定は公開されます。'),
  )
  paint()
  if (!prev) requestAnimationFrame(() => title.focus())
}
