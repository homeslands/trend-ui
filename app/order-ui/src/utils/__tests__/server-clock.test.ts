import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { recordServerTime, resetServerClock, serverNow } from '../server-clock'

describe('server-clock', () => {
  beforeEach(() => {
    resetServerClock()
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-19T10:00:00.000Z'))
  })
  afterEach(() => vi.useRealTimers())

  it('chưa đo được độ lệch → serverNow() = giờ máy', () => {
    expect(serverNow()).toBe(Date.parse('2026-11-19T10:00:00.000Z'))
  })

  it('máy nhanh 5 phút → serverNow() lùi 5 phút', () => {
    recordServerTime('2026-11-19T09:55:00.000Z')
    expect(serverNow()).toBe(Date.parse('2026-11-19T09:55:00.000Z'))
  })

  it('bỏ qua timestamp không hợp lệ (undefined, số, chuỗi rác)', () => {
    recordServerTime('2026-11-19T09:55:00.000Z')
    recordServerTime(undefined)
    recordServerTime(123)
    recordServerTime('rác')
    expect(serverNow()).toBe(Date.parse('2026-11-19T09:55:00.000Z'))
  })

  it('độ lệch được lưu, mở lại app (module nạp lại) vẫn dùng được', async () => {
    recordServerTime('2026-11-19T09:55:00.000Z')
    vi.resetModules()
    const fresh = await import('../server-clock')
    expect(fresh.serverNow()).toBe(Date.parse('2026-11-19T09:55:00.000Z'))
  })
})
