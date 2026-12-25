// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { visibleMonth } from '../src/ui/month'

const box = (top: number, height: number) => {
  const el = document.createElement('section')
  el.getBoundingClientRect = () => ({ top, bottom: top + height, left: 0, right: 0, width: 0, height, x: 0, y: top, toJSON() {} }) as DOMRect
  return el
}

describe('上部の月の名前', () => {
  it('画面の上から3割あたりにかかっている月（描いた直後に合わせる）', () => {
    const a = box(-800, 600) // 上に送られた月
    const b = box(-200, 600) // 帯（300〜350）にかかる月
    const c = box(300 + 300, 600)
    expect(visibleMonth([a, b, c], 1000)).toBe(b)
    expect(visibleMonth([a], 1000)).toBeNull()
  })
})
