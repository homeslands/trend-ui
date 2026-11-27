import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'

import { getUserGiftCards } from '@/api'
import { useAccountWallet, useAvailableGiftCardCount, useHideBalance } from '../use-account-wallet'
import { ACCOUNT_SECTIONS, getAccountSection } from '@/app/client/profile/account-sections'

vi.mock('@/api')

const { balance, loyalty } = vi.hoisted(() => ({
  balance: { current: undefined as unknown },
  loyalty: { current: undefined as unknown },
}))
vi.mock('@/hooks/use-balance', () => ({ useGetUserBalance: () => ({ data: balance.current }) }))
vi.mock('@/hooks/use-loyalty-point', () => ({ useLoyaltyPoints: () => ({ data: loyalty.current }) }))

// một client cho mỗi test (tạo trong wrapper sẽ ra client mới mỗi lần render)
let client: QueryClient
beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
})
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
)

describe('useAvailableGiftCardCount', () => {
  beforeEach(() => {
    // không trả về giá trị: vitest coi hàm trả về là hàm dọn dẹp và sẽ gọi nó
    vi.mocked(getUserGiftCards).mockReset()
  })

  it('counts available gift cards from the list total', async () => {
    vi.mocked(getUserGiftCards).mockResolvedValue({ result: { total: 2, items: [] } } as never)
    const { result } = renderHook(() => useAvailableGiftCardCount('u1'), { wrapper })
    await waitFor(() => expect(result.current).toBe(2))
    expect(getUserGiftCards).toHaveBeenCalledWith({ customerSlug: 'u1', status: 'available', page: 1, size: 1 })
  })

  it('gift card count is undefined when the request fails', async () => {
    vi.mocked(getUserGiftCards).mockImplementation(() => Promise.reject(new Error('x')))
    const { result } = renderHook(() => useAvailableGiftCardCount('u1'), { wrapper })
    await waitFor(() =>
      expect(client.getQueryState(['userGiftCards', 'count', 'available', 'u1'])?.status).toBe('error'),
    )
    expect(result.current).toBeUndefined()
  })
})

describe('useAccountWallet', () => {
  it('wallet values are undefined while loading', () => {
    balance.current = undefined
    loyalty.current = undefined
    vi.mocked(getUserGiftCards).mockReturnValue(new Promise(() => {}))
    const { result } = renderHook(() => useAccountWallet('u1'), { wrapper })
    // chưa có dữ liệu: không hiện "0 xu / 0 điểm" giả
    expect(result.current).toEqual({ coin: undefined, points: undefined, giftCards: undefined })
  })

  it('reads coin and points', () => {
    balance.current = { result: { points: 120000 } }
    loyalty.current = { totalPoints: 340 }
    const { result } = renderHook(() => useAccountWallet('u1'), { wrapper })
    expect(result.current.coin).toBe(120000)
    expect(result.current.points).toBe(340)
  })
})

describe('useHideBalance', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('hide balance persists in localStorage', () => {
    const { result, unmount } = renderHook(() => useHideBalance())
    expect(result.current[0]).toBe(false)
    act(() => result.current[1]())
    expect(result.current[0]).toBe(true)
    expect(localStorage.getItem('profile-hide-balance')).toBe('true')
    unmount()
    const again = renderHook(() => useHideBalance())
    expect(again.result.current[0]).toBe(true)
  })

  it('hide balance still toggles when storage throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    const { result } = renderHook(() => useHideBalance())
    act(() => result.current[1]())
    expect(result.current[0]).toBe(true)
  })
})

describe('account sections', () => {
  it('has the six sections in order with their routes', () => {
    expect(ACCOUNT_SECTIONS.map((s) => s.route)).toEqual([
      '/profile/info',
      '/profile/history',
      '/profile/notifications',
      '/profile/loyalty-point',
      '/profile/coin',
      '/profile/gift-card',
    ])
  })
  it('finds the section of a path; the overview has none', () => {
    expect(getAccountSection('/profile/coin')?.id).toBe('coin')
    expect(getAccountSection('/profile')).toBeUndefined()
    expect(getAccountSection('/profile/')).toBeUndefined()
  })
})

describe('useHideBalance — shared', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('toggling in one place hides the balance everywhere on screen', () => {
    const a = renderHook(() => useHideBalance())
    const b = renderHook(() => useHideBalance())
    act(() => a.result.current[1]())
    expect(a.result.current[0]).toBe(true)
    expect(b.result.current[0]).toBe(true)
    act(() => b.result.current[1]())
    expect(a.result.current[0]).toBe(false)
  })
})
