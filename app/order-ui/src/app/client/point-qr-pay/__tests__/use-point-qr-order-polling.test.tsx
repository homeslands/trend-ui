import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'

import { getOrderBySlug } from '@/api'
import { POINT_QR_ORDER_POLLING_INTERVAL_MS, POINT_QR_ORDER_POLLING_TIMEOUT_MS } from '@/constants'
import { IApiResponse, IOrder, OrderStatus } from '@/types'

vi.mock('@/api', () => ({
  getOrderBySlug: vi.fn(),
}))

const mockGetOrderBySlug = vi.mocked(getOrderBySlug)

const { usePointQrOrderPolling } = await import('../use-point-qr-order-polling')

function orderResponse(status: OrderStatus): IApiResponse<IOrder> {
  return { result: { status } } as unknown as IApiResponse<IOrder>
}

/** Lỗi axios thật: `getHttpStatus` (dùng `axios.isAxiosError`) chỉ nhận diện khi có `isAxiosError: true`. */
function axiosError(status: number) {
  return Object.assign(new Error('request failed'), {
    isAxiosError: true,
    response: { status },
  })
}

function createWrapper() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>
  }
}

describe('usePointQrOrderPolling', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('enabled=false → waiting, không gọi API', () => {
    const { result } = renderHook(() => usePointQrOrderPolling('order-a', false), {
      wrapper: createWrapper(),
    })

    expect(result.current.outcome).toBe('waiting')
    expect(mockGetOrderBySlug).not.toHaveBeenCalled()
  })

  it('không có orderSlug → waiting, không gọi API dù enabled', () => {
    const { result } = renderHook(() => usePointQrOrderPolling('', true), {
      wrapper: createWrapper(),
    })

    expect(result.current.outcome).toBe('waiting')
    expect(mockGetOrderBySlug).not.toHaveBeenCalled()
  })

  it('đơn lên PAID → paid', async () => {
    mockGetOrderBySlug.mockResolvedValue(orderResponse(OrderStatus.PAID))

    const { result } = renderHook(() => usePointQrOrderPolling('order-a', true), {
      wrapper: createWrapper(),
    })

    await waitFor(() => expect(result.current.outcome).toBe('paid'))
  })

  it.each([403, 404])(
    'không đọc được đơn (lỗi %i khi GET) → unconfirmed ngay, không chờ hết 30s',
    async (status) => {
      mockGetOrderBySlug.mockRejectedValue(axiosError(status))

      const { result } = renderHook(() => usePointQrOrderPolling('order-a', true), {
        wrapper: createWrapper(),
      })

      await waitFor(() => expect(result.current.outcome).toBe('unconfirmed'))
    },
  )

  it('lỗi 500 (không phải 403/404) → vẫn waiting, tiếp tục poll tới khi thành công PAID', async () => {
    vi.useFakeTimers()
    mockGetOrderBySlug
      .mockRejectedValueOnce(axiosError(500))
      .mockResolvedValue(orderResponse(OrderStatus.PAID))

    const { result } = renderHook(() => usePointQrOrderPolling('order-a', true), {
      wrapper: createWrapper(),
    })

    // Lần gọi đầu tiên lỗi 500: không phải 403/404 nên KHÔNG được kết luận unconfirmed.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(result.current.outcome).toBe('waiting')

    // `refetchInterval` vẫn bắn tiếp dù query đang ở trạng thái lỗi (hành vi TanStack v5) —
    // đây là phần chịu lực của test: không polling tiếp thì không bao giờ thấy PAID.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(POINT_QR_ORDER_POLLING_INTERVAL_MS * 2)
    })

    expect(result.current.outcome).toBe('paid')
    expect(mockGetOrderBySlug.mock.calls.length).toBeGreaterThanOrEqual(2)
  })

  it('lỗi 500 liên tục, không tự nhận unconfirmed cho tới khi hết 30s', async () => {
    vi.useFakeTimers()
    mockGetOrderBySlug.mockRejectedValue(axiosError(500))

    const { result } = renderHook(() => usePointQrOrderPolling('order-a', true), {
      wrapper: createWrapper(),
    })

    await act(async () => {
      await vi.advanceTimersByTimeAsync(
        POINT_QR_ORDER_POLLING_TIMEOUT_MS - POINT_QR_ORDER_POLLING_INTERVAL_MS,
      )
    })
    expect(result.current.outcome).toBe('waiting')

    await act(async () => {
      await vi.advanceTimersByTimeAsync(POINT_QR_ORDER_POLLING_INTERVAL_MS)
    })
    expect(result.current.outcome).toBe('unconfirmed')
  })

  it('đơn còn pending quá 30s → unconfirmed dù chưa từng lỗi', async () => {
    vi.useFakeTimers()
    mockGetOrderBySlug.mockResolvedValue(orderResponse(OrderStatus.PENDING))

    const { result } = renderHook(() => usePointQrOrderPolling('order-a', true), {
      wrapper: createWrapper(),
    })

    await act(async () => {
      await vi.advanceTimersByTimeAsync(POINT_QR_ORDER_POLLING_TIMEOUT_MS)
    })

    expect(result.current.outcome).toBe('unconfirmed')
  })

  it('sau khi hết 30s thì ngừng gọi API tiếp (enabled: active && !isTimedOut)', async () => {
    vi.useFakeTimers()
    mockGetOrderBySlug.mockResolvedValue(orderResponse(OrderStatus.PENDING))

    const { result } = renderHook(() => usePointQrOrderPolling('order-a', true), {
      wrapper: createWrapper(),
    })

    await act(async () => {
      await vi.advanceTimersByTimeAsync(POINT_QR_ORDER_POLLING_TIMEOUT_MS)
    })
    expect(result.current.outcome).toBe('unconfirmed')
    const callsAtTimeout = mockGetOrderBySlug.mock.calls.length

    await act(async () => {
      await vi.advanceTimersByTimeAsync(POINT_QR_ORDER_POLLING_INTERVAL_MS * 3)
    })

    expect(mockGetOrderBySlug.mock.calls.length).toBe(callsAtTimeout)
  })

  it('đơn còn pending thì poll lại sau mỗi POINT_QR_ORDER_POLLING_INTERVAL_MS', async () => {
    vi.useFakeTimers()
    mockGetOrderBySlug.mockResolvedValue(orderResponse(OrderStatus.PENDING))

    renderHook(() => usePointQrOrderPolling('order-a', true), { wrapper: createWrapper() })

    // Lần gọi đầu tiên xảy ra ngay khi query được bật (không cần chờ timer).
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(mockGetOrderBySlug.mock.calls.length).toBeGreaterThanOrEqual(1)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(POINT_QR_ORDER_POLLING_INTERVAL_MS)
    })

    expect(mockGetOrderBySlug.mock.calls.length).toBeGreaterThanOrEqual(2)
  })

  it('refetchInterval dừng lại khi đơn đã PAID (không gọi thêm lần nữa)', async () => {
    vi.useFakeTimers()
    mockGetOrderBySlug.mockResolvedValue(orderResponse(OrderStatus.PAID))

    const { result } = renderHook(() => usePointQrOrderPolling('order-a', true), {
      wrapper: createWrapper(),
    })

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(result.current.outcome).toBe('paid')
    const callsAfterPaid = mockGetOrderBySlug.mock.calls.length

    await act(async () => {
      await vi.advanceTimersByTimeAsync(POINT_QR_ORDER_POLLING_INTERVAL_MS * 5)
    })

    expect(mockGetOrderBySlug.mock.calls.length).toBe(callsAfterPaid)
  })

  it('bật lại (active đổi từ false sang true) thì reset mốc timeout, không unconfirmed ngay', async () => {
    vi.useFakeTimers()
    mockGetOrderBySlug.mockResolvedValue(orderResponse(OrderStatus.PENDING))

    const { result, rerender } = renderHook(
      ({ enabled }: { enabled: boolean }) => usePointQrOrderPolling('order-a', enabled),
      { wrapper: createWrapper(), initialProps: { enabled: false } },
    )

    expect(result.current.outcome).toBe('waiting')

    rerender({ enabled: true })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })

    // Vừa mới bật lại nên chưa thể đã hết 30s.
    expect(result.current.outcome).toBe('waiting')
  })
})
