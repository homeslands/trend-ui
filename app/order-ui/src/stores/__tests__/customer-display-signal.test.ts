import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

import {
  useCustomerDisplaySignalStore,
  REVEAL_DURATION_MS,
  PAID_OVERLAY_MS,
} from '@/stores'

describe('useCustomerDisplaySignalStore', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    useCustomerDisplaySignalStore.getState().hide()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('lưu mốc kết thúc chứ không lưu cờ bật/tắt', () => {
    vi.setSystemTime(new Date('2026-08-26T10:00:00Z'))

    useCustomerDisplaySignalStore.getState().reveal()

    expect(useCustomerDisplaySignalStore.getState().revealUntil).toBe(
      Date.now() + REVEAL_DURATION_MS,
    )
  })

  it('mốc đã qua thì coi như hết hé, không cần ai dọn', () => {
    vi.setSystemTime(new Date('2026-08-26T10:00:00Z'))
    useCustomerDisplaySignalStore.getState().reveal()
    const revealUntil = useCustomerDisplaySignalStore.getState().revealUntil!

    // Cửa sổ thu ngân đóng ngay sau khi bấm: không ai gọi `hide()`, nhưng mốc tự hết hạn.
    vi.advanceTimersByTime(REVEAL_DURATION_MS + 1)

    expect(Date.now()).toBeGreaterThan(revealUntil)
    expect(useCustomerDisplaySignalStore.getState().revealUntil).toBe(revealUntil)
  })

  it('signalPaid() lưu mốc kết thúc của màn cảm ơn', () => {
    vi.setSystemTime(new Date('2026-08-26T10:00:00Z'))

    useCustomerDisplaySignalStore.getState().signalPaid()

    expect(useCustomerDisplaySignalStore.getState().paidUntil).toBe(
      Date.now() + PAID_OVERLAY_MS,
    )
  })

  it('hide() dọn cả hai tín hiệu', () => {
    useCustomerDisplaySignalStore.getState().reveal()
    useCustomerDisplaySignalStore.getState().signalPaid()

    useCustomerDisplaySignalStore.getState().hide()

    expect(useCustomerDisplaySignalStore.getState().paidUntil).toBeNull()
  })

  it('hide() đưa về trạng thái che', () => {
    useCustomerDisplaySignalStore.getState().reveal()

    useCustomerDisplaySignalStore.getState().hide()

    expect(useCustomerDisplaySignalStore.getState().revealUntil).toBeNull()
  })
})
