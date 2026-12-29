// 新規予定・予定を編集のシート（pattern.editor）。日付と時刻は Safari の入力欄（OSのホイール）。
// 参加依頼受信者はフォローから名前で探す（npub・アドレスでも）。添付ファイルは保存を押したときに Blossom へ送る。

import { button, h, replaceChildren } from '../lib/dom'
import { addDaysUTC, dayStart, fromLocalInput, keyOf, localTimeZone, parseKey, todayKey, toLocalInput } from '../lib/dates'
import { shortNpub, sizeText, urlFromField } from '../lib/format'
import { icon } from '../lib/icons'
import { appleMapsUrl, geoOf, parseAppleMapsLink, type Geo } from '../lib/place'
import { sign } from '../lib/keys'
import type { Attachment, CalEvent, Draft } from '../lib/nip52'
import { parseAddress, pubkeyFromText, resolveAddress, searchPeople } from '../lib/people'
import { candidates, fetchNames, loadPeople, saveEvent, serverList, state, subscribe } from '../lib/store'
import { authorize, prepareFile, putFile, uploadErrorText, type PreparedFile } from '../lib/upload'
import { avatar, isUserCancel, nameOf, openSheet } from './common'

/** 添付ファイルの1件：送り済み（url がある）か、選んだだけ（file がある）。 */
type Item = { att?: Attachment; file?: PreparedFile }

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
  // 場所：Apple マップで「共有」→「コピー」したリンクを貼ると、名前と地図の位置が入る。位置は×か、欄を空にすると外れる（招待状と同じ）
  let geo: Geo | null = prev ? geoOf(prev) : null
  const prevGeo = geo
  const mapAnchor = h('a', { target: '_blank', rel: 'noopener noreferrer' }) as HTMLAnchorElement
  const unpin = button({ class: 'round quiet', 'aria-label': '地図の位置を外す', onclick: () => ((geo = null), paintPlace()) }, icon('close'))
  const mapLink = h('div', { class: 'place-map' }, mapAnchor, unpin)
  const paintPlace = () => {
    const name = place.value.trim()
    mapAnchor.href = appleMapsUrl(name, geo)
    mapLink.hidden = !name && !geo
    unpin.hidden = !geo
    replaceChildren(mapAnchor, icon('pin'), geo ? 'Apple マップで見る' : 'Apple マップで探す')
  }
  place.addEventListener('input', () => {
    const got = parseAppleMapsLink(place.value)
    if (got) {
      geo = got.geo
      place.value = got.name
    } else if (!place.value.trim()) geo = null
    paintPlace()
  })
  paintPlace()

  const allDay = h('input', { type: 'checkbox', role: 'switch', class: 'switch', 'aria-label': '終日' }) as HTMLInputElement
  allDay.checked = prev?.allDay ?? false
  const startIn = h('input', { class: 'when', 'aria-label': '開始' }) as HTMLInputElement
  const endIn = h('input', { class: 'when', 'aria-label': '終了' }) as HTMLInputElement
  const endError = h('p', { class: 'field-error', role: 'alert' })
  const notes = h('textarea', { class: 'field notes', placeholder: 'メモ', 'aria-label': 'メモ', rows: '3' }) as HTMLTextAreaElement
  notes.value = prev?.content ?? ''
  const error = h('p', { class: 'sheet-error', role: 'alert' })
  const status = h('p', { class: 'footnote', role: 'status' })

  // ── 参加依頼受信者 ──
  const people: string[] = (prev?.participants ?? []).map((p) => p.pubkey)
  const chosen = h('ul', { class: 'chosen', 'aria-label': '参加依頼受信者' })
  const who = h('input', {
    class: 'field',
    placeholder: '参加依頼受信者',
    'aria-label': '参加依頼受信者を追加',
    autocomplete: 'off',
    autocapitalize: 'off',
    spellcheck: 'false',
    enterkeyhint: 'done',
  }) as HTMLInputElement
  const suggestions = h('ul', { class: 'suggestions', role: 'listbox', 'aria-label': '候補' })
  const whoError = h('p', { class: 'field-error', role: 'alert' })
  let lookup = 0

  const addPerson = (pk: string) => {
    whoError.textContent = ''
    if (pk === state.me) {
      whoError.textContent = 'ご自身は入れられません。'
      return
    }
    if (!people.includes(pk)) people.push(pk)
    void fetchNames([pk])
    who.value = ''
    paintPeople()
    who.focus()
  }
  const suggestionRow = (label: Element[], onPick: () => void) => {
    const b = button({ class: 'suggestion', role: 'option' }, ...label)
    // フォーカスを入力欄に残したまま選ぶ（キーボードが閉じて開くのを防ぐ）
    b.addEventListener('pointerdown', (e) => e.preventDefault())
    b.addEventListener('click', onPick)
    return h('li', {}, b)
  }
  // 貼った npub やアドレスの人の名前と写真は、候補に出した時点で読む（追加する前から名前が出るように。1人1回）
  const looked = new Set<string>()
  const lookUp = (pk: string) => {
    if (looked.has(pk)) return
    looked.add(pk)
    void fetchNames([pk])
  }
  const personRow = (pk: string, sub: string) =>
    suggestionRow([avatar(pk), h('span', { class: 'person-name' }, nameOf(pk)), h('span', { class: 'person-role' }, sub)], () => addPerson(pk))
  // アドレス（NIP-05）は、打ち終わって少ししてから引き、見つかった人を候補に出す
  let resolved: { q: string; pk: string | null } | null = null
  let resolveTimer = 0
  let pendingQ = ''
  const resolveSoon = (q: string) => {
    if (pendingQ === q) return
    pendingQ = q
    clearTimeout(resolveTimer)
    resolveTimer = window.setTimeout(async () => {
      const n = ++lookup
      const pk = await resolveAddress(q)
      if (pendingQ === q) pendingQ = ''
      if (n !== lookup || who.value.trim() !== q) return
      resolved = { q, pk }
      if (pk) lookUp(pk)
      paintSuggestions()
    }, 400)
  }
  const paintSuggestions = () => {
    const q = who.value.trim()
    const rows: HTMLElement[] = []
    const direct = pubkeyFromText(q)
    if (direct) {
      lookUp(direct)
      rows.push(personRow(direct, shortNpub(direct)))
    } else if (parseAddress(q)) {
      if (resolved?.q === q) {
        if (resolved.pk) rows.push(personRow(resolved.pk, q.replace(/^_@/, '')))
        else whoError.textContent = 'このアドレスの人は見つかりませんでした。'
      } else {
        rows.push(suggestionRow([icon('search'), h('span', { class: 'person-name' }, `${q} を探しています…`)], () => resolveSoon(q)))
        resolveSoon(q)
      }
    } else {
      for (const pk of searchPeople(q, candidates(), state.names, new Set(people))) {
        const addr = state.names.get(pk)?.nip05
        rows.push(
          suggestionRow(
            [avatar(pk), h('span', { class: 'person-name' }, nameOf(pk)), h('span', { class: 'person-role' }, addr ? addr.replace(/^_@/, '') : shortNpub(pk))],
            () => addPerson(pk),
          ),
        )
      }
    }
    replaceChildren(suggestions, rows)
    suggestions.hidden = !rows.length
  }
  const paintPeople = () => {
    replaceChildren(
      chosen,
      people.map((pk) => {
        const remove = button({ class: 'round quiet remove', 'aria-label': `${nameOf(pk)}を外す` }, icon('close'))
        remove.addEventListener('click', () => {
          people.splice(people.indexOf(pk), 1)
          paintPeople()
        })
        return h('li', { class: 'person' }, avatar(pk), h('span', { class: 'person-name' }, nameOf(pk)), remove)
      }),
    )
    chosen.hidden = !people.length
    paintSuggestions()
  }
  who.addEventListener('focus', () => void loadPeople().then(paintSuggestions))
  who.addEventListener('input', () => {
    whoError.textContent = ''
    paintSuggestions()
  })
  who.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing) return
    e.preventDefault()
    ;(suggestions.querySelector('button') as HTMLButtonElement | null)?.click()
  })
  const off = subscribe(paintPeople)
  void s.closed.then(() => off())

  // ── 添付ファイル・URL ──
  const items: Item[] = (prev?.attachments ?? []).map((att) => ({ att }))
  const files = h('ul', { class: 'files', 'aria-label': '添付ファイル' })
  const picker = h('input', { type: 'file', multiple: true, class: 'visually-hidden', tabindex: '-1', 'aria-hidden': 'true' }) as HTMLInputElement
  const addFile = button({ class: 'field-row add-file' }, icon('attach'), h('span', {}, '添付ファイルを追加…'))
  addFile.addEventListener('click', () => picker.click())
  const fileError = h('p', { class: 'field-error', role: 'alert' })
  const paintFiles = () => {
    replaceChildren(
      files,
      items.map((it) => {
        const name = it.att?.name ?? it.file!.name
        const remove = button({ class: 'round quiet remove', 'aria-label': `${name}を外す` }, icon('close'))
        remove.addEventListener('click', () => {
          items.splice(items.indexOf(it), 1)
          paintFiles()
        })
        return h(
          'li',
          { class: 'file' },
          icon('attach'),
          h('span', { class: 'person-name' }, name),
          h('span', { class: 'person-role' }, sizeText(it.att?.size ?? it.file?.size)),
          remove,
        )
      }),
    )
    files.hidden = !items.length
  }
  picker.addEventListener('change', async () => {
    fileError.textContent = ''
    const chosenFiles = [...(picker.files ?? [])]
    picker.value = ''
    for (const f of chosenFiles.slice(0, Math.max(0, 20 - items.length))) {
      try {
        items.push({ file: await prepareFile(f) })
      } catch (e) {
        fileError.textContent = uploadErrorText(e)
      }
      paintFiles()
    }
  })
  const url = h('input', {
    class: 'field',
    type: 'url',
    inputmode: 'url',
    placeholder: 'URL',
    'aria-label': 'URL',
    autocomplete: 'off',
    autocapitalize: 'off',
    spellcheck: 'false',
    enterkeyhint: 'done',
  }) as HTMLInputElement
  url.value = prev?.links[0] ?? ''
  const urlError = h('p', { class: 'field-error', role: 'alert' })
  url.addEventListener('input', () => (urlError.textContent = ''))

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
    const link = urlFromField(url.value)
    if (link === null) {
      urlError.textContent = 'https で始まる URL にしてください。'
      return
    }
    save.disabled = true
    try {
      // 添付ファイル：署名を先に（押した処理の中で Face ID が出る）、それから送る。送れたものは覚え、やり直しで送り直さない
      const pending = items.filter((it) => !it.att)
      if (pending.length) {
        status.textContent = '添付ファイルを送っています…'
        const auths: string[] = []
        for (const it of pending) auths.push(await authorize(it.file!, { sign }))
        for (const [i, it] of pending.entries()) {
          try {
            it.att = await putFile(it.file!, auths[i]!, { sign, serverList })
            it.file = undefined
          } catch (e) {
            throw Object.assign(new Error('upload'), { upload: e })
          }
        }
        paintFiles()
      }
      status.textContent = ''
      const draft: Draft = {
        title: title.value,
        location: place.value,
        content: notes.value,
        allDay: allDay.checked,
        ...(allDay.checked
          ? { startDate, endDate: addDaysUTC(endDate, 1) }
          : { start, end: end > start ? end : undefined, tzid: localTimeZone() }),
        participants: people,
        url: link,
        attachments: items.map((it) => it.att!),
        geo: prev && geo === prevGeo ? undefined : geo,
      }
      const ev = await saveEvent(draft, prev)
      s.close()
      opts.onSaved(ev)
    } catch (e) {
      status.textContent = ''
      const up = (e as { upload?: unknown }).upload
      if (up) error.textContent = uploadErrorText(up)
      else if (!isUserCancel(e)) error.textContent = '保存できませんでした。もう一度お試しください。'
      check()
    }
  })

  s.body.append(
    error,
    h('div', { class: 'group' }, title, place, mapLink),
    h(
      'div',
      { class: 'group' },
      h('label', { class: 'row' }, h('span', {}, '終日'), allDay),
      h('label', { class: 'row' }, h('span', {}, '開始'), startIn),
      h('label', { class: 'row' }, h('span', {}, '終了'), endIn),
      endError,
    ),
    h('h2', { class: 'section-label group-label' }, '参加依頼受信者'),
    h('div', { class: 'group' }, chosen, h('div', { class: 'field-row' }, icon('people'), who), suggestions, whoError),
    h('h2', { class: 'section-label group-label' }, '詳細'),
    h('div', { class: 'group' }, notes, files, addFile, fileError, h('div', { class: 'field-row' }, icon('link'), url), urlError),
    picker,
    status,
    h('p', { class: 'footnote' }, '予定と添付ファイルは公開されます。参加依頼受信者には、出席依頼として届きます。'),
  )
  paintPeople()
  paintFiles()
  paint()
  if (!prev) requestAnimationFrame(() => title.focus())
}
