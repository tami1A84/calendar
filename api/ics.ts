// 照会カレンダーの配信（flow.subscribe）。/ics/<npub>.ics と /ics/<naddr>.ics（vercel.json で書き換え）。
// 鍵を持たず、リレーから読むだけ（REQ と CLOSE）。Node 22 以降の組み込みの WebSocket を使う。

import type { Event, Filter } from 'nostr-tools'
import { decode } from 'nostr-tools/nip19'
import { buildIcs } from '../src/lib/ics.js'
import { isPublicRelay } from '../src/lib/public-relay.js'
import { loadAddrFeed, loadPersonFeed, type Query } from '../src/lib/feed.js'

/** 1つのリレーに REQ を送り、EOSE か時間切れまで集めて CLOSE する。 */
function queryOne(url: string, filters: Filter[], timeoutMs: number): Promise<Event[]> {
  return new Promise((resolve) => {
    const out: Event[] = []
    const sub = 'ics' + Math.random().toString(36).slice(2, 8)
    let ws: WebSocket
    let done = false
    const finish = () => {
      if (done) return
      done = true
      clearTimeout(timer)
      try {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(['CLOSE', sub]))
        ws.close()
      } catch {
        /* 閉じられなくても結果は返す */
      }
      resolve(out)
    }
    const timer = setTimeout(finish, timeoutMs)
    try {
      ws = new WebSocket(url)
    } catch {
      return finish()
    }
    ws.onopen = () => ws.send(JSON.stringify(['REQ', sub, ...filters]))
    ws.onmessage = (m) => {
      try {
        const msg = JSON.parse(String(m.data))
        if (msg[0] === 'EVENT' && msg[1] === sub && out.length < 2000) out.push(msg[2])
        else if ((msg[0] === 'EOSE' || msg[0] === 'CLOSED') && msg[1] === sub) finish()
      } catch {
        /* 壊れたメッセージは捨てる */
      }
    }
    ws.onerror = finish
    ws.onclose = finish
  })
}

/** 1回に読むリレーの数と、naddr に書いてあるリレーのうち使う数 */
const MAX_RELAYS = 16
const MAX_HINTS = 3

const query: Query = async (relays, filters, timeoutMs) => {
  const results = await Promise.all(relays.filter(isPublicRelay).slice(0, MAX_RELAYS).map((r) => queryOne(r, filters, timeoutMs)))
  const seen = new Set<string>()
  return results.flat().filter((e) => e && typeof e.id === 'string' && !seen.has(e.id) && seen.add(e.id))
}

const HEADERS = {
  'Content-Type': 'text/calendar; charset=utf-8',
  'Cache-Control': 'public, max-age=300, s-maxage=300, stale-while-revalidate=3600',
  'X-Content-Type-Options': 'nosniff',
  'Access-Control-Allow-Origin': '*',
}

function notFound() {
  return new Response('Not Found\n', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url)
  const raw = (url.searchParams.get('id') ?? url.pathname.split('/').pop() ?? '').replace(/\.ics$/, '')
  if (!/^(npub|naddr)1[02-9ac-hj-np-z]+$/.test(raw) || raw.length > 1000) return notFound()
  let decoded
  try {
    decoded = decode(raw)
  } catch {
    return notFound()
  }
  const feed =
    decoded.type === 'npub'
      ? await loadPersonFeed(decoded.data, query)
      : decoded.type === 'naddr'
        ? await loadAddrFeed({ ...decoded.data, relays: decoded.data.relays?.filter(isPublicRelay).slice(0, MAX_HINTS) }, query)
        : null
  if (!feed) return notFound()
  const body = await buildIcs(feed.events, { name: feed.name, tentative: feed.tentative })
  const filename = decoded.type === 'npub' ? 'calendar.ics' : 'event.ics'
  return new Response(body, {
    headers: { ...HEADERS, 'Content-Disposition': `inline; filename="${filename}"` },
  })
}
