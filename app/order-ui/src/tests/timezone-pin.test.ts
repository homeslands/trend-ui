import { describe, it, expect } from 'vitest'

/** Chốt chặn cho việc ghim TZ ở `setup.ts`: gỡ ghim là test này đỏ ngay trên CI (UTC). */
describe('Múi giờ khi chạy test', () => {
  it('luôn là giờ Việt Nam (UTC+7) bất kể máy chạy ở đâu', () => {
    expect(process.env.TZ).toBe('Asia/Ho_Chi_Minh')
    expect(new Date().getTimezoneOffset()).toBe(-420)
  })

  it('mốc UTC của BE được đọc thành giờ Việt Nam', () => {
    expect(new Date('2026-09-21T03:50:05.000Z').getHours()).toBe(10)
  })
})
