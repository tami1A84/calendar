// 並べるための計算：日ごとの予定、時間割の列（pattern.day）。

import { addDaysUTC, dayStart, keyOf } from '../lib/dates'
import { compareEvents, occursOn, type CalEvent } from '../lib/nip52'

/** 日（'YYYY-MM-DD'）ごとの予定。かかる日すべてに入れる（多くても62日）。 */
export function indexByDay(events: CalEvent[]): Map<string, CalEvent[]> {
  const out = new Map<string, CalEvent[]>()
  for (const ev of events) {
    let k = ev.allDay ? ev.startDate! : keyOf(ev.start!)
    for (let i = 0; i < 62; i++) {
      const s = dayStart(k)
      const next = dayStart(addDaysUTC(k, 1))
      if (!occursOn(ev, k, s, next)) break
      const list = out.get(k) ?? []
      list.push(ev)
      out.set(k, list)
      k = addDaysUTC(k, 1)
    }
  }
  for (const list of out.values()) list.sort(compareEvents)
  return out
}

export interface Placed {
  ev: CalEvent
  top: number // 分
  height: number // 分
  col: number
  cols: number
}

/** 時間割に置く。重なる予定は列に分ける。 */
export function placeTimed(events: CalEvent[], dayStartSec: number): Placed[] {
  const items = events
    .filter((e) => !e.allDay)
    .map((ev) => {
      const s = Math.max(ev.start!, dayStartSec)
      const e = Math.min(ev.end ?? ev.start! + 1800, dayStartSec + 86400)
      const top = (s - dayStartSec) / 60
      return { ev, top, height: Math.max(20, (e - s) / 60), col: 0, cols: 1 }
    })
    .sort((a, b) => a.top - b.top || b.height - a.height)
  let group: typeof items = []
  let groupEnd = -1
  const flush = () => {
    const ends: number[] = []
    for (const it of group) {
      let c = ends.findIndex((end) => end <= it.top)
      if (c < 0) c = ends.length
      ends[c] = it.top + it.height
      it.col = c
    }
    for (const it of group) it.cols = ends.length
    group = []
  }
  for (const it of items) {
    if (group.length && it.top >= groupEnd) flush()
    group.push(it)
    groupEnd = Math.max(groupEnd, it.top + it.height)
  }
  flush()
  return items
}
