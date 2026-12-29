// @vitest-environment happy-dom
// 画面の組み立てが壊れていないかを、見本の予定で確かめる（見た目は実機で確かめる）。
import { beforeAll, describe, expect, it } from 'vitest'
import { finalizeEvent, generateSecretKey, getPublicKey } from 'nostr-tools/pure'
import { key } from '../src/lib/dates'
import { npubEncode } from 'nostr-tools/nip19'

const me = generateSecretKey()
const pk = getPublicKey(me)
const friend = generateSecretKey()
const now = new Date()
const at = (d: number, h: number) => String(Math.floor(new Date(now.getFullYear(), now.getMonth(), now.getDate() + d, h).getTime() / 1000))
const today = key(now)

beforeAll(async () => {
  const evs = [
    finalizeEvent({ kind: 31923, created_at: 1, content: '<img src=x onerror=alert(1)>', tags: [['d', 'a'], ['title', '会議<b>'], ['start', at(0, 10)], ['end', at(0, 11)]] }, me),
    finalizeEvent({ kind: 31923, created_at: 1, content: '', tags: [['d', 'b'], ['title', '重なり'], ['start', at(0, 10)], ['end', at(0, 12)]] }, me),
    finalizeEvent({ kind: 31922, created_at: 1, content: '', tags: [['d', 'c'], ['title', '休み'], ['start', today]] }, me),
    finalizeEvent({ kind: 31923, created_at: 1, content: '', tags: [['d', 'g'], ['title', '新年会'], ['start', at(5, 18)], ['p', pk]] }, friend),
  ]
  localStorage.setItem('calendar:view', 'detail')
  localStorage.setItem('nosskey_keyinfo', JSON.stringify({ credentialId: '00', pubkey: pk, salt: '6e6f7374722d70776b' }))
  localStorage.setItem(`calendar:cache:${pk}`, JSON.stringify(evs))
  document.body.innerHTML = '<div id="app"></div>'
  ;(globalThis as { IntersectionObserver?: unknown }).IntersectionObserver ??= class {
    observe() {}
    disconnect() {}
  }
  ;(HTMLDialogElement.prototype as { showModal?: () => void }).showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }
  Element.prototype.scrollIntoView ??= () => {}
  await import('../src/main')
  await new Promise((r) => setTimeout(r, 50))
})

const app = () => document.getElementById('app')!
const go = async (hash: string) => {
  location.hash = hash
  window.dispatchEvent(new HashChangeEvent('hashchange'))
  await new Promise((r) => setTimeout(r, 30))
}

describe('画面', () => {
  it('月の画面：今日の円、予定の名前、出席依頼の数', () => {
    expect(app().querySelector('.day.today .num')).not.toBeNull()
    const chips = [...app().querySelectorAll('.day.today .chip')].map((c) => c.textContent)
    expect(chips).toEqual(['休み', '重なり', '会議<b>'])
    expect(app().querySelector('.dock .count')?.textContent).toBe('1')
    expect(app().querySelector('b')).toBeNull()
  })

  it('日の画面：終日の帯、重なりは2列', async () => {
    await go(`#/d/${today}`)
    expect(app().querySelector('.band')?.textContent).toBe('休み')
    const cols = [...app().querySelectorAll<HTMLElement>('.block')].map((b) => b.style.getPropertyValue('--cols'))
    expect(cols).toEqual(['2', '2'])
    expect(app().querySelector('.now')).not.toBeNull()
  })

  it('予定の詳細：メモはテキストのまま、自分の予定には編集と削除', async () => {
    const a = [...app().querySelectorAll<HTMLAnchorElement>('.block')].find((b) => b.textContent?.startsWith('会議'))!
    await go(a.getAttribute('href')!)
    expect(app().querySelector('.event-notes')?.textContent).toContain('<img')
    expect(app().querySelector('img')).toBeNull()
    expect(app().querySelector('.destructive')?.textContent).toBe('予定を削除')
  })

  it('月の名前は1日の列に置き、下に今日・カレンダー・出席依頼・検索・＋', async () => {
    await go('#/')
    const label = app().querySelector<HTMLElement>('.month-label')!
    const day1 = label.nextElementSibling as HTMLElement
    expect(label.style.gridColumnStart).toBe(day1.style.gridColumnStart)
    const labels = [...app().querySelectorAll('.dock button')].map((b) => b.getAttribute('aria-label'))
    expect(labels).toEqual(['今日', 'カレンダー', '出席依頼 1件', '検索', '新規予定'])
  })

  it('年の画面', async () => {
    await go(`#/y/${now.getFullYear()}`)
    expect(app().querySelectorAll('.mini').length).toBe(12)
  })

  it('新規予定：参加依頼受信者（npub で足して外せる）、添付ファイル、URL', async () => {
    await go('#/')
    ;[...app().querySelectorAll<HTMLButtonElement>('.dock button')].find((b) => b.getAttribute('aria-label') === '新規予定')!.click()
    const sheet = document.querySelector<HTMLDialogElement>('dialog.editor')!
    expect([...sheet.querySelectorAll('.group-label')].map((x) => x.textContent)).toEqual(['参加依頼受信者', '詳細'])
    const who = sheet.querySelector<HTMLInputElement>('input[aria-label="参加依頼受信者を追加"]')!
    who.value = npubEncode(getPublicKey(friend))
    who.dispatchEvent(new Event('input'))
    sheet.querySelector<HTMLButtonElement>('.suggestion')!.click()
    expect(sheet.querySelectorAll('.chosen .person').length).toBe(1)
    who.value = npubEncode(pk)
    who.dispatchEvent(new Event('input'))
    sheet.querySelector<HTMLButtonElement>('.suggestion')!.click()
    expect(sheet.querySelectorAll('.chosen .person').length).toBe(1)
    sheet.querySelector<HTMLButtonElement>('.chosen .remove')!.click()
    expect(sheet.querySelector<HTMLElement>('.chosen')!.hidden).toBe(true)
    expect(sheet.querySelector('.add-file')?.textContent).toBe('添付ファイルを追加…')
    expect(sheet.querySelector('input[type="file"]')).not.toBeNull()
    expect(sheet.querySelector('input[type="url"]')).not.toBeNull()
    const place = sheet.querySelector<HTMLInputElement>('input[aria-label="場所"]')!
    expect(sheet.querySelector<HTMLElement>('.place-map')!.hidden).toBe(true)
    place.value = 'https://maps.apple.com/?q=%E6%97%A6%E9%81%8E%E5%B8%82%E5%A0%B4&ll=33.8835,130.8814'
    place.dispatchEvent(new Event('input'))
    expect(place.value).toBe('旦過市場')
    expect(sheet.querySelector('.place-map a')?.textContent).toBe('Apple マップで見る')
    sheet.querySelector<HTMLButtonElement>('.place-map button')!.click()
    expect(sheet.querySelector('.place-map a')?.textContent).toBe('Apple マップで探す')
    sheet.close()
  })

  it('アバター：フォローしている人の写真は出し、知らない人は頭文字。npub の候補は追加の前から名前', async () => {
    const { state } = await import('../src/lib/store')
    const { avatar } = await import('../src/ui/common')
    const friendPk = getPublicKey(friend)
    const stranger = getPublicKey(generateSecretKey())
    state.names.set(friendPk, { display_name: 'もの', picture: 'https://img.example/mono.png' })
    state.names.set(stranger, { display_name: '空', picture: 'https://img.example/sora.png' })
    state.follows = [friendPk]
    expect(avatar(friendPk).querySelector('img')?.getAttribute('src')).toBe('https://img.example/mono.png')
    expect(avatar(friendPk).querySelector('img')?.getAttribute('referrerpolicy')).toBe('no-referrer')
    expect(avatar(stranger).querySelector('img')).toBeNull()
    expect(avatar(stranger).textContent).toBe('空')

    await go('#/')
    ;[...app().querySelectorAll<HTMLButtonElement>('.dock button')].find((b) => b.getAttribute('aria-label') === '新規予定')!.click()
    const sheet = document.querySelector<HTMLDialogElement>('dialog.editor')!
    const who = sheet.querySelector<HTMLInputElement>('input[aria-label="参加依頼受信者を追加"]')!
    who.value = npubEncode(friendPk)
    who.dispatchEvent(new Event('input'))
    const row = sheet.querySelector('.suggestion')!
    expect(row.querySelector('.person-name')?.textContent).toBe('もの')
    expect(row.querySelector('img')).not.toBeNull()
    sheet.close()
    state.follows = []
  })
})
