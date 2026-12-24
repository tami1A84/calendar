import { describe, expect, it } from 'vitest'
import { finalizeEvent, generateSecretKey } from 'nostr-tools/pure'
import { buildEvent, parseCalendarEvent, type Draft } from '../src/lib/nip52'
import { buildIcs } from '../src/lib/ics'
import { appleMapsUrl, geoOf, geohashDecode, geohashEncode, parseAppleMapsLink } from '../src/lib/place'

const sk = generateSecretKey()
const base: Draft = { title: 'お昼', location: '旦過市場', content: '', allDay: false, start: 1766566800, end: 1766570400 }
const tanga = { lat: 33.8835, lng: 130.8814 }
const g = (t: { tags: string[][] }) => t.tags.filter((x) => x[0] === 'g')

describe('場所と Apple マップ（招待状と同じ）', () => {
  it('geohash は行って戻ってほぼ同じ位置', () => {
    const back = geohashDecode(geohashEncode(tanga))!
    expect(Math.abs(back.lat - tanga.lat)).toBeLessThan(0.0001)
    expect(Math.abs(back.lng - tanga.lng)).toBeLessThan(0.0001)
    expect(geohashDecode('abc!')).toBeNull()
  })

  it('Apple マップの共有リンクから名前と位置を読む。ほかのリンクは読まない', () => {
    expect(parseAppleMapsLink('https://maps.apple.com/?q=%E6%97%A6%E9%81%8E%E5%B8%82%E5%A0%B4&ll=33.8835,130.8814')).toEqual({ name: '旦過市場', geo: tanga })
    expect(parseAppleMapsLink('https://maps.apple.com/?address=Kokura,Kitakyushu')).toEqual({ name: 'Kokura,Kitakyushu', geo: null })
    expect(parseAppleMapsLink('https://example.com/?ll=1,2&q=x')).toBeNull()
    expect(parseAppleMapsLink('旦過市場')).toBeNull()
  })

  it('g タグを書き、編集で残し、外せる。場所の名前を消したら位置も外す', () => {
    const t = buildEvent({ ...base, geo: tanga }, undefined, 10)
    expect(g(t).map((x) => x[1]!.length)).toEqual([9, 7, 5])
    const prev = parseCalendarEvent(finalizeEvent(t, sk))!
    expect(Math.abs(geoOf(prev)!.lat - tanga.lat)).toBeLessThan(0.0001)
    expect(g(buildEvent(base, prev, 11)).length).toBe(3)
    expect(g(buildEvent({ ...base, location: '' }, prev, 12)).length).toBe(0)
    expect(g(buildEvent({ ...base, geo: null }, prev, 13)).length).toBe(0)
  })

  it('予定の場所は maps.apple.com のリンク。照会カレンダーには GEO', async () => {
    expect(appleMapsUrl('旦過市場', tanga)).toBe('https://maps.apple.com/?q=%E6%97%A6%E9%81%8E%E5%B8%82%E5%A0%B4&ll=33.883500%2C130.881400')
    const ev = parseCalendarEvent(finalizeEvent(buildEvent({ ...base, geo: tanga }, undefined, 1), sk))!
    const ics = await buildIcs([ev], { name: 'n', now: 0 })
    expect(ics).toMatch(/GEO:33\.883\d+;130\.881\d+\r\n/)
  })
})
