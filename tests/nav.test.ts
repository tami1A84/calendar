import { describe, expect, it, vi } from 'vitest'
import { goBack, listScrollFor, noteRoute, type NavState } from '../src/lib/nav'

const fakeWin = (length: number) => {
  const back = vi.fn()
  const replace = vi.fn()
  return { win: { history: { length, back }, location: { replace } } as unknown as Window, back, replace }
}
const fresh = (): NavState => ({ fromList: false, listKey: null, listScroll: null })

describe('一覧と予定の行き来', () => {
  it('一覧から開いた予定の戻るは、履歴を1つ戻る（作ってすぐ開いたときも同じ）', () => {
    const s = fresh()
    noteRoute({ name: 'month', key: '#/' }, 'event', 640, false, s)
    const { win, back, replace } = fakeWin(3)
    goBack('#/', win, s)
    expect(back).toHaveBeenCalledOnce()
    expect(replace).not.toHaveBeenCalled()
  })

  it('リンクから直接開いた予定の戻るは、一覧に置き換える（履歴を積まない）', () => {
    const s = fresh()
    noteRoute(null, 'event', 0, true, s)
    const { win, back, replace } = fakeWin(2)
    goBack('#/d/2026-12-25', win, s)
    expect(back).not.toHaveBeenCalled()
    expect(replace).toHaveBeenCalledWith('#/d/2026-12-25')
  })

  it('離れたその一覧に戻ったときだけ、離れたときの位置に戻す', () => {
    const s = fresh()
    noteRoute({ name: 'day', key: '#/d/2026-12-25' }, 'event', 900, false, s)
    expect(listScrollFor('event', '#/d/2026-12-25', s)).toBe(900)
    noteRoute({ name: 'month', key: '#/' }, 'event', 300, false, s)
    expect(listScrollFor('event', '#/y/2026', s)).toBeNull()
    expect(listScrollFor('month', '#/', s)).toBeNull()
  })
})
