// 照会カレンダーと、1つの予定のファイル（flow.subscribe）。RFC 5545 の iCalendar を組み立てる。
// DOM に触れない：api/ics.ts（サーバー）とアプリの両方が使う。

import type { CalEvent } from './nip52.js'
import { naddrEncode } from 'nostr-tools/nip19'
import { geoOf } from './place.js'

export const APP_ORIGIN = 'https://calendar.atwig.xyz'

/** TEXT の逃がし：\\ ; , 改行。制御文字は除く。 */
export function escapeText(s: string): string {
  return s
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n')
}

/** 75オクテットで折り返す（UTF-8 の文字の途中では切らない）。 */
export function fold(line: string): string {
  const enc = new TextEncoder()
  const out: string[] = []
  let cur = ''
  let bytes = 0
  let limit = 75
  for (const ch of line) {
    const n = enc.encode(ch).length
    if (bytes + n > limit) {
      out.push(cur)
      cur = ''
      bytes = 0
      limit = 74 // 続きの行は先頭の空白1つぶん
    }
    cur += ch
    bytes += n
  }
  out.push(cur)
  return out.join('\r\n ')
}

/** URI の値：逃がしはしない（RFC 5545）。改行と制御文字、空白だけ除く。 */
export function uriValue(u: string): string {
  // eslint-disable-next-line no-control-regex
  return u.replace(/[\u0000-\u0020\u007f]/g, '')
}

const pad = (n: number) => String(n).padStart(2, '0')

export function utcStamp(sec: number): string {
  const d = new Date(sec * 1000)
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(
    d.getUTCMinutes(),
  )}${pad(d.getUTCSeconds())}Z`
}

const dateValue = (k: string) => k.replace(/-/g, '')

/** UID は座標から作る（版が変わっても同じ）。 */
export async function uidFor(coord: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(coord))
  const hex = [...new Uint8Array(digest)].map((x) => x.toString(16).padStart(2, '0')).join('')
  return `nostr-${hex.slice(0, 40)}@atwig.xyz`
}

export function eventUrl(ev: Pick<CalEvent, 'kind' | 'pubkey' | 'd'>): string {
  return `${APP_ORIGIN}/#/e/${naddrEncode({ kind: ev.kind, pubkey: ev.pubkey, identifier: ev.d })}`
}

export interface FeedOptions {
  name: string
  /** 予定ごとの出欠（照会カレンダーの持ち主の答え） */
  tentative?: Set<string>
  now?: number
}

export async function buildIcs(events: CalEvent[], opts: FeedOptions): Promise<string> {
  const now = opts.now ?? Math.floor(Date.now() / 1000)
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//@twig//Calendar//JA',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(opts.name)}`,
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
  ]
  for (const ev of events) {
    lines.push('BEGIN:VEVENT', `UID:${await uidFor(ev.coord)}`, `DTSTAMP:${utcStamp(now)}`)
    lines.push(`LAST-MODIFIED:${utcStamp(ev.created_at)}`, `SEQUENCE:${Math.max(0, ev.created_at)}`)
    if (ev.allDay) {
      lines.push(`DTSTART;VALUE=DATE:${dateValue(ev.startDate!)}`, `DTEND;VALUE=DATE:${dateValue(ev.endDate!)}`)
    } else {
      lines.push(`DTSTART:${utcStamp(ev.start!)}`)
      lines.push(ev.end ? `DTEND:${utcStamp(ev.end)}` : `DURATION:PT0S`)
    }
    lines.push(`SUMMARY:${escapeText(ev.title)}`)
    if (ev.location) lines.push(`LOCATION:${escapeText(ev.location)}`)
    const geo = ev.location ? geoOf(ev) : null
    if (geo) lines.push(`GEO:${geo.lat.toFixed(6)};${geo.lng.toFixed(6)}`)
    // URL：予定に書かれた最初のリンク。なければアプリの予定の画面。ほかのリンクとアプリの画面は説明の終わりに
    const [first, ...others] = ev.links
    const desc = [ev.summary, ev.content, ...others, first ? eventUrl(ev) : ''].filter(Boolean).join('\n\n')
    if (desc) lines.push(`DESCRIPTION:${escapeText(desc)}`)
    lines.push(`URL:${uriValue(first ?? eventUrl(ev))}`)
    for (const a of ev.attachments) {
      lines.push(`ATTACH${a.mime ? `;FMTTYPE=${a.mime}` : ''}:${uriValue(a.url)}`)
    }
    if (opts.tentative?.has(ev.coord)) lines.push('STATUS:TENTATIVE')
    lines.push('TRANSP:' + (ev.allDay ? 'TRANSPARENT' : 'OPAQUE'), 'END:VEVENT')
  }
  lines.push('END:VCALENDAR')
  return lines.map(fold).join('\r\n') + '\r\n'
}

/** 照会カレンダーの URL（webcal と https）。 */
export function feedUrls(npub: string, origin = APP_ORIGIN): { webcal: string; https: string } {
  const https = `${origin}/ics/${npub}.ics`
  return { https, webcal: https.replace(/^https?:/, 'webcal:') }
}
