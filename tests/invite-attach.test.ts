import { describe, expect, it } from 'vitest'
import { finalizeEvent, generateSecretKey, getPublicKey } from 'nostr-tools/pure'
import { npubEncode, nprofileEncode } from 'nostr-tools/nip19'
import { buildEvent, parseCalendarEvent, parseImeta, type Draft } from '../src/lib/nip52'
import { buildIcs } from '../src/lib/ics'
import { followsOf, parseAddress, pubkeyFromText, resolveAddress, searchPeople } from '../src/lib/people'
import { authorize, prepareFile, putFile, serversOf, urlOfDescriptor, authorizationOf, defaultServersFor, type PreparedFile } from '../src/lib/upload'
import { urlFromField, sizeText } from '../src/lib/format'

const sk = generateSecretKey()
const me = getPublicKey(sk)
const sign = (t: Parameters<typeof finalizeEvent>[0]) => finalizeEvent(t, sk)
const other = getPublicKey(generateSecretKey())
const third = getPublicKey(generateSecretKey())
const x = 'a'.repeat(64)

const base: Draft = { title: '会議', location: '', content: '', allDay: false, start: 1766566800, end: 1766570400 }

describe('参加依頼受信者・URL・添付ファイルを書く', () => {
  it('p・r・imeta を書き、読むと添付ファイルはリンクに混ざらない', () => {
    const t = buildEvent(
      { ...base, participants: [other, other, 'bad'], url: 'https://example.com/a', attachments: [{ url: 'https://cdn.example/' + x + '.pdf', name: '資料.pdf', mime: 'application/pdf', size: 2048, sha256: x }] },
      undefined,
      100,
    )
    expect(t.tags.filter((t) => t[0] === 'p')).toEqual([['p', other]])
    expect(t.tags.filter((t) => t[0] === 'r').map((t) => t[1])).toEqual(['https://example.com/a', 'https://cdn.example/' + x + '.pdf'])
    const ev = parseCalendarEvent(sign(t))!
    expect(ev.participants.map((p) => p.pubkey)).toEqual([other])
    expect(ev.links).toEqual(['https://example.com/a'])
    expect(ev.attachments).toEqual([{ url: 'https://cdn.example/' + x + '.pdf', name: '資料.pdf', mime: 'application/pdf', size: 2048, sha256: x }])
  })

  it('編集：残った人は元の p タグのまま、外した人は消える。URL の欄だけ変え、ほかのリンクは残す', () => {
    const prev = parseCalendarEvent(
      sign({
        kind: 31923,
        created_at: 10,
        content: '',
        tags: [['d', 'z'], ['title', 'a'], ['start', '100'], ['p', other, 'wss://r.example', 'speaker'], ['p', third], ['r', 'https://one.example/'], ['r', 'https://two.example/']],
      }),
    )!
    const t = buildEvent({ ...base, participants: [other], url: 'https://new.example/' }, prev, 5)
    expect(t.tags.filter((t) => t[0] === 'p')).toEqual([['p', other, 'wss://r.example', 'speaker']])
    expect(t.tags.filter((t) => t[0] === 'r').map((t) => t[1])).toEqual(['https://new.example/', 'https://two.example/'])
    const kept = buildEvent(base, prev, 5)
    expect(kept.tags.filter((t) => t[0] === 'p').length).toBe(2)
    const cleared = buildEvent({ ...base, url: '' }, prev, 5)
    expect(cleared.tags.filter((t) => t[0] === 'r').map((t) => t[1])).toEqual(['https://two.example/'])
  })

  it('imeta は https の url だけ。名前がなければ URL の最後', () => {
    expect(parseImeta(['imeta', 'url http://a.example/x.png'])).toBeNull()
    expect(parseImeta(['imeta', 'url https://a.example/p/%E8%B3%87%E6%96%99.pdf', 'm text/html"><x'])).toEqual({
      url: 'https://a.example/p/%E8%B3%87%E6%96%99.pdf',
      name: '資料.pdf',
      mime: undefined,
      size: undefined,
      sha256: undefined,
    })
  })

  it('照会カレンダー：URL は書かれたリンク、添付は ATTACH', async () => {
    const t = buildEvent({ ...base, url: 'https://example.com/a', attachments: [{ url: 'https://cdn.example/f.pdf', name: 'f.pdf', mime: 'application/pdf' }] }, undefined, 1)
    const ics = await buildIcs([parseCalendarEvent(sign(t))!], { name: 'n', now: 0 })
    expect(ics).toContain('URL:https://example.com/a\r\n')
    expect(ics).toContain('ATTACH;FMTTYPE=application/pdf:https://cdn.example/f.pdf\r\n')
    expect(ics.replace(/\r\n /g, '')).toContain('calendar.atwig.xyz/#/e/')
  })
})

describe('人を探す', () => {
  it('npub・nprofile・16進・nostr: を読む', () => {
    expect(pubkeyFromText(npubEncode(other))).toBe(other)
    expect(pubkeyFromText('nostr:' + nprofileEncode({ pubkey: other, relays: [] }))).toBe(other)
    expect(pubkeyFromText(other.toUpperCase())).toBe(other)
    expect(pubkeyFromText('npub1xyz')).toBeNull()
  })

  it('アドレスは name@domain だけ。nostr.json の名前と合えば公開鍵', async () => {
    expect(parseAddress('Bob@Example.com')).toEqual({ name: 'bob', domain: 'example.com' })
    expect(parseAddress('example.com')).toBeNull()
    const fake = (async (u: string) => {
      expect(u).toBe('https://example.com/.well-known/nostr.json?name=bob')
      return new Response(JSON.stringify({ names: { bob: other } }))
    }) as typeof fetch
    expect(await resolveAddress('bob@example.com', fake)).toBe(other)
    const none = (async () => new Response(JSON.stringify({ names: {} }))) as typeof fetch
    expect(await resolveAddress('bob@example.com', none)).toBeNull()
  })

  it('前方一致を先に、選んだ人は除く', () => {
    const names = new Map([
      [other, { display_name: 'Taro' }],
      [third, { name: 'じろう', nip05: 'mtaro@example.com' }],
    ])
    expect(searchPeople('ta', [third, other], names, new Set())).toEqual([other, third])
    expect(searchPeople('ＴＡ', [third, other], names, new Set([other]))).toEqual([third])
    expect(searchPeople(' ', [other], names, new Set())).toEqual([])
    expect(followsOf({ tags: [['p', other], ['p', other], ['p', 'x'], ['t', third]] })).toEqual([other])
  })
})

describe('添付ファイルを送る（Blossom）', () => {
  const file: PreparedFile = { name: 'a.pdf', blob: new Blob(['hi']), type: 'application/pdf', size: 2, sha256: x }

  it('写真でないファイルは、そのまま。ハッシュをとる', async () => {
    const f = new File(['hello'], 'memo.txt', { type: 'text/plain' })
    const p = await prepareFile(f, async () => {
      throw new Error('写真ではないので呼ばない')
    })
    expect(p.name).toBe('memo.txt')
    expect(p.sha256).toBe('2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824')
  })

  it('一覧は https だけ、並びのとおり。返事の sha256 が合う https の url だけ使う', () => {
    expect(serversOf({ tags: [['server', 'http://a.example'], ['server', 'https://b.example/'], ['server', 'https://b.example']] })).toEqual(['https://b.example'])
    expect(urlOfDescriptor({ sha256: x, url: 'https://b.example/' + x }, x)).toBe('https://b.example/' + x)
    expect(urlOfDescriptor({ sha256: 'b'.repeat(64), url: 'https://b.example/' }, x)).toBeNull()
    expect(urlOfDescriptor({ sha256: x, url: 'javascript:1' }, x)).toBeNull()
  })

  it('認証は kind:24242、受け付けられなければ次のサーバー、一覧がなければ規定のサーバー', async () => {
    const auth = await authorize(file, { sign: async (t) => sign(t), now: () => 1000 })
    const ev = JSON.parse(atob(auth.slice(6)))
    expect(ev.kind).toBe(24242)
    expect(ev.tags).toEqual([['t', 'upload'], ['x', x], ['expiration', '1600']])

    const tried: string[] = []
    const fetchFn = (async (u: string) => {
      tried.push(u)
      if (u.startsWith('https://a.example')) return new Response('', { status: 413 })
      return new Response(JSON.stringify({ sha256: x, url: 'https://b.example/' + x }))
    }) as typeof fetch
    const list = sign({ kind: 10063, created_at: 1, content: '', tags: [['server', 'https://a.example'], ['server', 'https://b.example']] })
    const att = await putFile(file, auth, { sign: async (t) => sign(t), serverList: async () => list, fetchFn })
    expect(tried).toEqual(['https://a.example/upload', 'https://b.example/upload'])
    expect(att).toEqual({ url: 'https://b.example/' + x, name: 'a.pdf', mime: 'application/pdf', size: 2, sha256: x })

    const used: string[] = []
    await putFile(file, auth, {
      sign: async (t) => sign(t),
      serverList: async () => null,
      fetchFn: (async (u: string) => (used.push(u), new Response(JSON.stringify({ sha256: x, url: 'https://d.example/f' })))) as typeof fetch,
    })
    // PDF は blossom.band が受け付けないので、はじめから予備へ
    expect(used).toEqual(['https://blossom.primal.net/upload'])
  })

  it('規定のサーバーは、先頭がつながらなくても、断っても、予備へ送る', async () => {
    const photo: PreparedFile = { ...file, name: 'a.jpg', type: 'image/jpeg' }
    for (const refuse of [() => Promise.reject(new TypeError('Failed to fetch')), async () => new Response('', { status: 401 })]) {
      const tried: string[] = []
      const fetchFn = (async (u: string) => {
        tried.push(u)
        return u.startsWith('https://blossom.band/') ? refuse() : new Response(JSON.stringify({ sha256: x, url: 'https://blossom.primal.net/a.jpg' }))
      }) as typeof fetch
      const att = await putFile(photo, 'Nostr x', { sign: async (t) => sign(t), serverList: async () => null, fetchFn })
      expect(tried).toEqual(['https://blossom.band/upload', 'https://blossom.primal.net/upload'])
      expect(att.url).toBe('https://blossom.primal.net/a.jpg')
    }
  })

  it('blossom.band へ送るのは、20 MiB までの写真・音声・動画だけ', () => {
    const MB = 1024 * 1024
    const both = ['https://blossom.band', 'https://blossom.primal.net']
    expect(defaultServersFor({ type: 'image/jpeg', size: 20 * MB })).toEqual(both)
    expect(defaultServersFor({ type: 'video/mp4', size: 20 * MB + 1 })).toEqual(both.slice(1))
    expect(defaultServersFor({ type: 'image/svg+xml', size: 1 })).toEqual(both.slice(1))
    expect(defaultServersFor({ type: 'application/pdf', size: 1 })).toEqual(both.slice(1))
  })

  it('Authorization は、base64 でも base64url でも同じ文字', () => {
    for (const content of ['Upload file', '写真を送る', 'a>b?c~d', 'x', 'xy']) {
      const token = authorizationOf({ content } as never).slice('Nostr '.length)
      expect(token).toMatch(/^[A-Za-z0-9]+$/)
      expect(JSON.parse(atob(token))).toEqual({ content })
    }
  })

  it('どこも受け付けなければ最後の理由', async () => {
    await expect(
      putFile(file, 'Nostr x', { sign: async (t) => sign(t), serverList: async () => null, fetchFn: (async () => new Response('', { status: 402 })) as typeof fetch }),
    ).rejects.toMatchObject({ code: 'payment' })
  })
})

describe('欄の読み方', () => {
  it('URL は https だけ。スキームがなければ補う', () => {
    expect(urlFromField('')).toBe('')
    expect(urlFromField('example.com/a')).toBe('https://example.com/a')
    expect(urlFromField('http://example.com')).toBeNull()
    expect(urlFromField('javascript:alert(1)')).toBeNull()
  })
  it('大きさ', () => {
    expect(sizeText(2048)).toBe('2 KB')
    expect(sizeText(3 * 1024 * 1024)).toBe('3.0 MB')
    expect(sizeText(undefined)).toBe('')
  })
})
void me
