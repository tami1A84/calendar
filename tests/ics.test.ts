import { describe, expect, it } from 'vitest'
import { finalizeEvent, generateSecretKey, getPublicKey } from 'nostr-tools/pure'
import { buildIcs, escapeText, feedUrls, fold } from '../src/lib/ics'
import { parseCalendarEvent } from '../src/lib/nip52'
import { loadPersonFeed, type Query } from '../src/lib/feed'
import { isPublicRelay } from '../src/lib/public-relay'
import { buildRsvp } from '../src/lib/nip52'

const enc = new TextEncoder()

describe('iCalendar', () => {
  it('文字を逃がす', () => {
    expect(escapeText('a,b;c\\d\ne')).toBe('a\\,b\\;c\\\\d\\ne')
  })

  it('75オクテットで、文字の途中では切らずに折り返す', () => {
    const line = 'SUMMARY:' + 'あ'.repeat(60)
    const out = fold(line).split('\r\n')
    for (const l of out) expect(enc.encode(l).length).toBeLessThanOrEqual(75)
    expect(out.map((l, i) => (i ? l.slice(1) : l)).join('')).toBe(line)
  })

  it('UID は版が変わっても同じ。時刻は UTC、終日は DATE', async () => {
    const sk = generateSecretKey()
    const mk = (title: string, at: number) =>
      parseCalendarEvent(finalizeEvent({ kind: 31923, created_at: at, content: '', tags: [['d', 'x'], ['title', title], ['start', '1766566800'], ['end', '1766574000']] }, sk))!
    const a = await buildIcs([mk('a', 1)], { name: 'n', now: 0 })
    const b = await buildIcs([mk('b', 2)], { name: 'n', now: 0 })
    const uid = (s: string) => s.match(/UID:(.*)\r\n/)![1]
    expect(uid(a)).toBe(uid(b))
    expect(a).toContain('DTSTART:20251224T090000Z')
    const ad = parseCalendarEvent(finalizeEvent({ kind: 31922, created_at: 1, content: '', tags: [['d', 'y'], ['title', '休み'], ['start', '2026-12-24']] }, sk))!
    const c = await buildIcs([ad], { name: 'n', now: 0 })
    expect(c).toContain('DTSTART;VALUE=DATE:20261224')
    expect(c).toContain('DTEND;VALUE=DATE:20261225')
    expect(c.endsWith('END:VCALENDAR\r\n')).toBe(true)
  })

  it('照会の URL は webcal', () => {
    expect(feedUrls('npub1x').webcal).toBe('webcal://calendar.atwig.xyz/ics/npub1x.ics')
  })
})

describe('照会カレンダーを読むリレー', () => {
  it('外から見えるリレーの wss:// だけにつなぐ', () => {
    for (const url of ['wss://yabu.me', 'wss://relay.example/', 'wss://relay.example/room?x=1']) expect(isPublicRelay(url)).toBe(true)
    for (const url of ['ws://relay.example', 'wss://relay.example:8080', 'wss://localhost', 'wss://localhost.', 'wss://10.0.0.1', 'wss://[::1]', 'wss://2130706433', 'wss://printer.local', 'wss://a.internal.', 'x'])
      expect(isPublicRelay(url)).toBe(false)
  })
})

describe('照会カレンダーの中身', () => {
  it('自分の予定と、参加・未定と答えた予定だけ。署名の壊れたものは入れない', async () => {
    const me = generateSecretKey()
    const mePk = getPublicKey(me)
    const other = generateSecretKey()
    const otherPk = getPublicKey(other)
    const mine = finalizeEvent({ kind: 31922, created_at: 1, content: '', tags: [['d', 'm'], ['title', '自分'], ['start', '2026-12-24']] }, me)
    const forged = { ...finalizeEvent({ kind: 31922, created_at: 1, content: '', tags: [['d', 'f'], ['title', '偽'], ['start', '2026-12-24']] }, me), content: 'x' }
    const mk = (d: string) => finalizeEvent({ kind: 31923, created_at: 1, content: '', tags: [['d', d], ['title', d], ['start', '100']] }, other)
    const yes = mk('yes'), maybe = mk('maybe'), no = mk('no')
    const rs = await Promise.all([
      buildRsvp(parseCalendarEvent(yes)!, 'accepted'),
      buildRsvp(parseCalendarEvent(maybe)!, 'tentative'),
      buildRsvp(parseCalendarEvent(no)!, 'declined'),
    ])
    const rsvps = rs.map((t) => finalizeEvent(t, me))
    const all = [mine, forged, yes, maybe, no, ...rsvps]
    const query: Query = async (_relays, filters) =>
      all.filter((e) =>
        filters.some(
          (f) =>
            (!f.kinds || f.kinds.includes(e.kind)) &&
            (!f.authors || f.authors.includes(e.pubkey)) &&
            (!f['#d'] || f['#d'].includes(e.tags.find((t) => t[0] === 'd')?.[1] ?? '')),
        ),
      )
    const feed = await loadPersonFeed(mePk, query)
    expect(feed.events.map((e) => e.title).sort()).toEqual(['maybe', 'yes', '自分'])
    expect(feed.tentative.has(`31923:${otherPk}:maybe`)).toBe(true)
  })
})
