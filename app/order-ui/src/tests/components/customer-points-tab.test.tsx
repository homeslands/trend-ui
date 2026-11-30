import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'

import { CustomerLoyaltyPointTabsContent } from '@/components/app/tabscontent'

const { historySpy, items } = vi.hoisted(() => ({
  historySpy: vi.fn(),
  items: { current: [] as unknown[] },
}))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => {
      const vals = opts ? Object.entries(opts).filter(([k]) => k !== 'ns').map(([, v]) => String(v)) : []
      return vals.length ? `${key}(${vals.join('|')})` : key
    },
    i18n: { language: 'vi' },
  }),
}))
vi.mock('@/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks')>()),
  useMediaQuery: () => true,
  useMyLoyaltyPoints: () => ({ data: { totalPoints: 340 }, isLoading: false }),
  useMyLoyaltyPointHistory: (q: unknown) => {
    historySpy(q)
    return { data: { items: items.current, totalPages: 1 }, isLoading: false }
  },
}))
vi.mock('@/stores', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/stores')>()),
  useUserStore: () => ({ userInfo: { slug: 'u1' } }),
}))
vi.mock('@/components/app/card', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/components/app/card')>()),
  PointConversionRule: () => <span>rule</span>,
}))
vi.mock('@/components/app/dialog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/components/app/dialog')>()),
  LoyaltyPointDetailHistoryDialog: ({ isOpen }: { isOpen: boolean }) => (isOpen ? <div role="dialog">detail</div> : null),
}))

function Probe() {
  return <output data-testid="search">{useLocation().search}</output>
}
const renderAt = (path = '/profile/loyalty-point') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <CustomerLoyaltyPointTabsContent />
      <Probe />
    </MemoryRouter>,
  )

const h = (id: string, type: string, points: number, date: string) => ({
  id, type, points, lastPoints: 340, orderSlug: 'ORD-1', date, createdAt: date, slug: id,
})

describe('loyalty points tab', () => {
  beforeEach(() => {
    localStorage.removeItem('profile-hide-balance')
    historySpy.mockReset()
    items.current = [h('1', 'add', 12, '2026-11-24T07:55:00'), h('2', 'use', 50, '2026-10-25T18:40:00')]
  })

  it('shows the current balance and no table or stray text', () => {
    renderAt()
    expect(screen.getByText('340')).toBeInTheDocument()
    expect(document.querySelector('table')).toBeNull()
    expect(document.body.textContent).not.toContain('haha')
  })

  it('requests the history once on entry', () => {
    renderAt()
    const ranges = new Set(historySpy.mock.calls.map(([q]) => `${q.fromDate}|${q.toDate}`))
    expect(ranges.size).toBe(1)
  })

  it('earned points show with a plus, used with a minus, grouped by month', () => {
    renderAt()
    expect(screen.getByText(/^\+profile\.account\.wallet\.pointCount\(12\|12\)$/)).toBeInTheDocument()
    expect(screen.getByText(/^−profile\.account\.wallet\.pointCount\(50\|50\)$/)).toBeInTheDocument()
    expect(screen.getByText('profile.account.month(11/2026)')).toBeInTheDocument()
    expect(screen.getByText('profile.account.month(10/2026)')).toBeInTheDocument()
  })

  it('"hide balance" also masks the points balance on this page', () => {
    localStorage.setItem('profile-hide-balance', 'true')
    renderAt()
    expect(screen.queryByText('340')).not.toBeInTheDocument()
    expect(screen.getByText('••••••')).toBeInTheDocument()
  })

  it('changing the period keeps the type filter', () => {
    renderAt('/profile/loyalty-point?type=use')
    fireEvent.click(screen.getByRole('button', { name: /^profile\.account\.period\.label/ }))
    fireEvent.click(screen.getByRole('button', { name: 'profile.account.period.90d' }))
    const search = screen.getByTestId('search').textContent ?? ''
    expect(search).toContain('type=use')
    expect(search).toContain('fromDate=')
  })

  it('clicking a row opens its detail', () => {
    renderAt()
    fireEvent.click(screen.getByText(/^\+profile\.account\.wallet\.pointCount\(12\|12\)$/))
    expect(screen.getByRole('dialog')).toHaveTextContent('detail')
  })

  it('empty history', () => {
    items.current = []
    renderAt()
    expect(screen.getByText('profile.account.points.empty')).toBeInTheDocument()
  })
})
