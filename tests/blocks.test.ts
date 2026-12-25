// @vitest-environment happy-dom
// ブロックした人（@twig のアプリで共通の一覧）からの出席依頼は出さない（pattern.inbox）。
import { beforeEach, describe, expect, it } from 'vitest'
import { candidates, invitations, isBlocked, start, state } from '../src/lib/store'
import type { CalEvent } from '../src/lib/nip52'

const me = '1'.repeat(64)
const blocked = '2'.repeat(64)
const friend = '3'.repeat(64)
const hidden = '4'.repeat(64)

const event = (pubkey: string, d: string): CalEvent => ({
  coord: `31923:${pubkey}:${d}`, id: d, pubkey, kind: 31923, d, title: d, content: '', allDay: false,
  start: Date.now() / 1000 + 3600, participants: [{ pubkey: me }], links: [], attachments: [], created_at: 1, tags: [],
})

beforeEach(() => {
  // 前に開いた一覧。公開の人（open）も、自分だけに見える部分の人（hidden）も、同じように隠す
  localStorage.setItem(`calendar:blocks:${me}`, JSON.stringify({ id: 'x', at: 1, open: [blocked], sealed: 's', read: 's', hidden: [hidden] }))
  start(me)
  state.events.clear()
  state.rsvps.clear()
  for (const e of [event(blocked, 'a'), event(hidden, 'b'), event(friend, 'c')]) state.events.set(e.coord, e)
})

describe('ブロックした人', () => {
  it('出席依頼に出さない', () => {
    expect([isBlocked(blocked), isBlocked(hidden), isBlocked(friend)]).toEqual([true, true, false])
    expect(invitations().map((e) => e.title)).toEqual(['c'])
  })
  it('参加依頼を送る人の候補に出さない', () => {
    state.follows = [blocked, friend, hidden]
    expect(candidates()).toEqual([friend])
  })
})
