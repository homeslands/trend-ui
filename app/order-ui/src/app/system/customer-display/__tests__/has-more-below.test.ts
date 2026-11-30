import { describe, it, expect } from 'vitest'

import { hasMoreBelow } from '../utils'

describe('hasMoreBelow', () => {
  it('còn món bị khuất bên dưới vùng cuộn', () => {
    expect(hasMoreBelow(0, 400, 900)).toBe(true)
  })

  it('đã cuộn tới đáy thì không còn gì bên dưới', () => {
    expect(hasMoreBelow(500, 400, 900)).toBe(false)
  })

  it('nội dung ngắn hơn khung thì không có gì để cuộn', () => {
    expect(hasMoreBelow(0, 400, 300)).toBe(false)
  })

  it('bỏ qua sai số làm tròn subpixel ở sát đáy', () => {
    expect(hasMoreBelow(499.5, 400, 900)).toBe(false)
  })
})
