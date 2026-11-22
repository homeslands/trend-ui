import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ReactNode } from 'react'
import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import moment from 'moment'

import { useMenuSyncTargets } from '@/hooks/use-menu-sync-targets'
import { getAllMenus, getSpecificMenu } from '@/api'

vi.mock('@/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api')>()
  return { ...actual, getAllMenus: vi.fn(), getSpecificMenu: vi.fn() }
})

const page = (items: unknown[]) => ({
  result: {
    items,
    total: items.length,
    page: 1,
    pageSize: 100,
    totalPages: 1,
    hasNext: false,
    hasPrevios: false,
  },
})

const today = moment().format('YYYY-MM-DD')
const dayIndexOf = (date: string) => moment(date).isoWeekday() - 1
const nextWeek = moment().add(7, 'day').format('YYYY-MM-DD')

const source = {
  slug: 'src',
  date: nextWeek,
  dayIndex: null,
  isTemplate: false,
  branch: { slug: 'b1' },
  menuItems: [{ product: { slug: 'p1' }, defaultStock: null }],
}

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider
    client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
  >
    {children}
  </QueryClientProvider>
)

describe('useMenuSyncTargets', () => {
  beforeEach(() => {
    vi.mocked(getSpecificMenu).mockResolvedValue(page([source]) as never)
  })

  it('flags a template dated today as today (it is the live menu of today)', async () => {
    const todayTemplate = {
      slug: 'tpl-today',
      date: today,
      dayIndex: dayIndexOf(today),
      isTemplate: true,
      menuItems: [],
    }
    const tomorrow = moment().add(1, 'day').format('YYYY-MM-DD')
    const otherTemplate = {
      slug: 'tpl-other',
      date: tomorrow,
      dayIndex: dayIndexOf(tomorrow),
      isTemplate: true,
      menuItems: [],
    }
    vi.mocked(getAllMenus).mockImplementation(
      async (q) =>
        page(q.isTemplate ? [todayTemplate, otherTemplate] : [source]) as never,
    )

    const { result } = renderHook(() => useMenuSyncTargets('src'), { wrapper })
    await waitFor(() => expect(result.current.templateRows).toHaveLength(2))

    const bySlug = Object.fromEntries(
      result.current.templateRows.map((r) => [r.menu.slug, r.isToday]),
    )
    expect(bySlug).toEqual({ 'tpl-today': true, 'tpl-other': false })
  })

  it('flags a dated menu of today as today', async () => {
    const todayMenu = {
      slug: 'dated-today',
      date: today,
      dayIndex: null,
      isTemplate: false,
      menuItems: [],
    }
    vi.mocked(getAllMenus).mockImplementation(
      async (q) => page(q.isTemplate ? [] : [source, todayMenu]) as never,
    )

    const { result } = renderHook(() => useMenuSyncTargets('src'), { wrapper })
    await waitFor(() => expect(result.current.datedRows).toHaveLength(1))
    expect(result.current.datedRows[0].isToday).toBe(true)
  })

  it('loads every item of the source (hasPaging: false), not the first BE page of 10', async () => {
    // BE mặc định hasPaging = true, size 10 → chỉ trả 10 món đầu
    const items = Array.from({ length: 12 }, (_, i) => ({
      product: { slug: `p${i}` },
      defaultStock: null,
    }))
    const bigSource = { ...source, menuItems: items }
    vi.mocked(getSpecificMenu).mockImplementation(
      async (q) =>
        page([
          {
            ...bigSource,
            menuItems: q.hasPaging === false ? items : items.slice(0, 10),
          },
        ]) as never,
    )
    const target = {
      slug: 'same',
      date: nextWeek,
      dayIndex: null,
      isTemplate: false,
      menuItems: items,
    }
    vi.mocked(getAllMenus).mockImplementation(
      async (q) => page(q.isTemplate ? [] : [target]) as never,
    )

    const { result } = renderHook(() => useMenuSyncTargets('src'), { wrapper })
    await waitFor(() => expect(result.current.datedRows).toHaveLength(1))

    expect(getSpecificMenu).toHaveBeenCalledWith({ slug: 'src', hasPaging: false })
    expect(result.current.source?.menuItems).toHaveLength(12)
    expect(result.current.datedRows[0].diff.isSame).toBe(true)
    expect(result.current.differentCount).toBe(0)
  })
})
