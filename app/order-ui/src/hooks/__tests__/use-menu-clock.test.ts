import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'

import { recordServerTime, resetServerClock } from '@/utils/server-clock'
import { useMenuClock } from '../use-menu-clock'

const setVisibility = (state: DocumentVisibilityState) =>
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => state,
  })

describe('useMenuClock', () => {
  beforeEach(() => {
    resetServerClock()
    setVisibility('visible')
  })
  afterEach(() => {
    vi.useRealTimers()
    resetServerClock()
    process.env.TZ = 'Asia/Ho_Chi_Minh'
  })

  it('qua nửa đêm (giờ VN) → today đổi; qua 1:00 → autoCreatePassed bật', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-21T23:59:30+07:00'))
    const { result } = renderHook(() => useMenuClock())
    expect(result.current).toEqual({
      today: '2026-11-21',
      autoCreatePassed: true,
    })

    act(() => {
      vi.advanceTimersByTime(60_000) // 00:00:30 ngày 22
    })
    expect(result.current).toEqual({
      today: '2026-11-22',
      autoCreatePassed: false,
    })

    act(() => {
      vi.advanceTimersByTime(59 * 60_000) // 00:59:30
    })
    expect(result.current.autoCreatePassed).toBe(false)

    act(() => {
      vi.advanceTimersByTime(60_000) // 01:00:30
    })
    expect(result.current).toEqual({
      today: '2026-11-22',
      autoCreatePassed: true,
    })
  })

  it('không render lại mỗi phút khi giá trị không đổi', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-21T10:00:00+07:00'))
    let renders = 0
    const { result } = renderHook(() => {
      renders++
      return useMenuClock()
    })
    const first = result.current
    const before = renders
    act(() => {
      vi.advanceTimersByTime(10 * 60_000)
    })
    expect(renders).toBe(before)
    expect(result.current).toBe(first)
  })

  it('visibilitychange sang visible → tính lại; ẩn thì không', () => {
    // chỉ giả Date: interval không chạy, chỉ sự kiện mới tính lại
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-21T23:30:00+07:00'))
    const { result } = renderHook(() => useMenuClock())
    expect(result.current.today).toBe('2026-11-21')

    vi.setSystemTime(new Date('2026-11-22T08:00:00+07:00'))
    setVisibility('hidden')
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(result.current.today).toBe('2026-11-21')

    setVisibility('visible')
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(result.current).toEqual({
      today: '2026-11-22',
      autoCreatePassed: true,
    })
  })

  it('window focus → tính lại', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-22T00:30:00+07:00'))
    const { result } = renderHook(() => useMenuClock())
    expect(result.current.autoCreatePassed).toBe(false)

    vi.setSystemTime(new Date('2026-11-22T01:05:00+07:00'))
    act(() => {
      window.dispatchEvent(new Event('focus'))
    })
    expect(result.current.autoCreatePassed).toBe(true)
  })

  it('gỡ interval và listener khi unmount', () => {
    vi.useFakeTimers()
    const removeDoc = vi.spyOn(document, 'removeEventListener')
    const removeWin = vi.spyOn(window, 'removeEventListener')
    const { unmount } = renderHook(() => useMenuClock())
    expect(vi.getTimerCount()).toBe(1)
    unmount()
    expect(vi.getTimerCount()).toBe(0)
    expect(removeDoc).toHaveBeenCalledWith(
      'visibilitychange',
      expect.any(Function),
    )
    expect(removeWin).toHaveBeenCalledWith('focus', expect.any(Function))
    removeDoc.mockRestore()
    removeWin.mockRestore()
  })

  it('đồng hồ máy lệch 2 giờ → dùng giờ server đã ghi nhận', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    // máy: 21/11 23:30 giờ VN; server nhanh hơn 2 giờ → 22/11 01:30 giờ VN
    vi.setSystemTime(new Date('2026-11-21T16:30:00Z'))
    recordServerTime('2026-11-21T18:30:00Z', Date.now())
    const { result } = renderHook(() => useMenuClock())
    expect(result.current).toEqual({
      today: '2026-11-22',
      autoCreatePassed: true,
    })
  })

  it.each([
    // giờ server (UTC) → giờ VN
    ['2026-11-21T17:30:00Z', '2026-11-22', false], // 00:30 ngày 22
    ['2026-11-21T18:30:00Z', '2026-11-22', true], // 01:30 ngày 22
    ['2026-11-21T16:59:00Z', '2026-11-21', true], // 23:59 ngày 21
  ])(
    'múi giờ máy khác UTC+7 vẫn ra ngày VN (server %s → %s, qua 1:00 = %s)',
    (serverIso, today, autoCreatePassed) => {
      process.env.TZ = 'America/New_York'
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date(serverIso))
      // máy đang ở New York: ngày / giờ địa phương khác hẳn giờ VN
      expect(new Date().getTimezoneOffset()).toBe(300)
      const { result } = renderHook(() => useMenuClock())
      expect(result.current).toEqual({ today, autoCreatePassed })
    },
  )
})
