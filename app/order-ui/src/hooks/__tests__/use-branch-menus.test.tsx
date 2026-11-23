import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'

import { getAllMenus } from '@/api'
import { fetchUpcomingDatedMenus, useBranchMenus } from '../use-menu'

vi.mock('@/api')

const getAllMenusMock = vi.mocked(getAllMenus)

const page = (items: unknown[], hasNext = false) =>
  ({
    result: {
      items,
      total: items.length,
      page: 1,
      pageSize: 100,
      totalPages: 1,
      hasNext,
      hasPrevios: false,
    },
  }) as unknown as Awaited<ReturnType<typeof getAllMenus>>

const dated = (date: string) => ({ slug: `m-${date}`, date, isTemplate: false })
// Trang n (BE trả mới nhất trước): mỗi trang 20 ngày liên tiếp lùi dần từ 31/12/2026
const desc = (pageNo: number) =>
  Array.from({ length: 20 }, (_, i) => {
    const d = new Date(Date.UTC(2026, 11, 31 - (pageNo - 1) * 20 - i))
    return dated(d.toISOString().slice(0, 10))
  })

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider
    client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
  >
    {children}
  </QueryClientProvider>
)

describe('useBranchMenus — trạng thái riêng từng phần', () => {
  beforeEach(() => {
    getAllMenusMock.mockReset()
  })

  it('reports templates ready while dated menus are still loading', async () => {
    const template = { slug: 't1', isTemplate: true, dayIndex: 1, menuItems: [] }
    getAllMenusMock.mockImplementation((q) =>
      q.isTemplate ? Promise.resolve(page([template])) : new Promise(() => {}),
    )
    const { result } = renderHook(() => useBranchMenus('b1'), { wrapper })

    await waitFor(() => expect(result.current.isTemplatesLoading).toBe(false))
    expect(result.current.templates).toEqual([template])
    expect(result.current.isDatedLoading).toBe(true)
    expect(result.current.isLoading).toBe(true)
  })

  it('reports a dated-only error separately from the templates', async () => {
    getAllMenusMock.mockImplementation((q) =>
      q.isTemplate ? Promise.resolve(page([])) : Promise.reject(new Error('boom')),
    )
    const { result } = renderHook(() => useBranchMenus('b1'), { wrapper })

    await waitFor(() => expect(result.current.isDatedError).toBe(true))
    expect(result.current.isTemplatesError).toBe(false)
    expect(result.current.isError).toBe(true)
  })
})

describe('fetchUpcomingDatedMenus — chỉ tải thực đơn từ ngày cho trước', () => {
  beforeEach(() => {
    getAllMenusMock.mockReset()
  })

  it('stops after the first page once it already reaches a past date', async () => {
    getAllMenusMock.mockResolvedValueOnce(
      page([dated('2026-11-25'), dated('2026-11-23'), dated('2026-11-20')], true),
    )
    const menus = await fetchUpcomingDatedMenus('b1', '2026-11-23')

    expect(getAllMenusMock).toHaveBeenCalledTimes(1)
    expect(getAllMenusMock).toHaveBeenCalledWith({
      branch: 'b1',
      isTemplate: false,
      order: 'DESC',
      page: 1,
      size: 20,
    })
    // bỏ ngày đã qua
    expect(menus.map((m) => m.slug)).toEqual(['m-2026-11-25', 'm-2026-11-23'])
  })

  it('loads more pages while the whole page is still upcoming', async () => {
    getAllMenusMock
      .mockResolvedValueOnce(page(desc(1), true)) // 31/12 → 12/12
      .mockResolvedValueOnce(page(desc(2), true)) // 11/12 → 22/11
    const menus = await fetchUpcomingDatedMenus('b1', '2026-11-23')

    expect(getAllMenusMock).toHaveBeenCalledTimes(2)
    expect(getAllMenusMock.mock.calls[1][0]).toMatchObject({ page: 2, size: 20 })
    expect(menus).toHaveLength(39) // 31/12 → 23/11
  })

  it('stops when there is no next page', async () => {
    getAllMenusMock.mockResolvedValueOnce(page([dated('2026-11-30')], false))
    const menus = await fetchUpcomingDatedMenus('b1', '2026-11-23')
    expect(getAllMenusMock).toHaveBeenCalledTimes(1)
    expect(menus).toHaveLength(1)
  })

  it('stops after 10 pages at most', async () => {
    getAllMenusMock.mockImplementation(async () => page([dated('2027-06-01')], true))
    await fetchUpcomingDatedMenus('b1', '2026-11-23')
    expect(getAllMenusMock).toHaveBeenCalledTimes(10)
  })
})

describe('useBranchMenus — includeDated: false', () => {
  beforeEach(() => {
    getAllMenusMock.mockReset()
  })

  it('does not request the dated menus', async () => {
    getAllMenusMock.mockResolvedValue(page([]))
    const { result } = renderHook(
      () => useBranchMenus('b1', { includeDated: false }),
      { wrapper },
    )
    await waitFor(() => expect(result.current.isTemplatesLoading).toBe(false))
    expect(getAllMenusMock).toHaveBeenCalledTimes(1)
    expect(getAllMenusMock.mock.calls[0][0]).toMatchObject({ isTemplate: true })
    expect(result.current.isDatedLoading).toBe(false)
  })
})
