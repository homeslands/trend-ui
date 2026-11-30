import { useState } from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'

import viMenu from '@/locales/vi/menu.json'
import viCommon from '@/locales/vi/common.json'
import { MenuWeekView } from '@/app/system/menu-management/menu-week-view'
import { ROUTE } from '@/constants'
import { IMenu } from '@/types'
import { recordServerTime, resetServerClock } from '@/utils/server-clock'

// t thật theo file dịch vi để test đọc được như giao diện
const translate = (key: string, opts?: Record<string, unknown>) => {
  const sources = [viMenu, viCommon] as Record<string, unknown>[]
  let text: unknown
  for (const src of sources) {
    text = key
      .split('.')
      .reduce<unknown>(
        (obj, k) => (obj as Record<string, unknown> | undefined)?.[k],
        src,
      )
    if (typeof text === 'string') break
  }
  if (typeof text !== 'string') return key
  return text.replace(/\{\{(\w+)\}\}/g, (_, name) => String(opts?.[name] ?? ''))
}

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: translate, i18n: { language: 'vi' } }),
}))

const navigate = vi.fn()
vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router-dom')>()),
  useNavigate: () => navigate,
}))

type BranchMenusResult = {
  templates: IMenu[]
  datedMenus: IMenu[]
  isLoading: boolean
  isError: boolean
  isTemplatesLoading: boolean
  isDatedLoading: boolean
  isTemplatesError: boolean
  isDatedError: boolean
  refetch: () => void
}
const { useBranchMenusMock, useUpcomingMock } = vi.hoisted(() => ({
  useBranchMenusMock: vi.fn(),
  useUpcomingMock: vi.fn(),
}))
vi.mock('@/hooks', async () => ({
  useBranchMenus: (slug: string | undefined, options?: unknown) =>
    useBranchMenusMock(slug, options),
  // Phần ngày lấy từ cùng kết quả giả (datedMenus / isDatedLoading / isDatedError)
  useUpcomingBranchMenus: (slug: string | undefined, fromDate: string) => {
    useUpcomingMock(slug, fromDate)
    const r = useBranchMenusMock(slug, { includeDated: false })
    return {
      data: r.datedMenus,
      isLoading: r.isDatedLoading,
      isError: r.isDatedError,
      refetch: r.refetch,
    }
  },
  // đồng hồ thật (giờ server, múi giờ VN) theo Date đã giả
  useMenuClock: (
    await vi.importActual<typeof import('@/hooks/use-menu-clock')>(
      '@/hooks/use-menu-clock',
    )
  ).useMenuClock,
}))

// Giống dialog thật: nội dung chỉ dựng khi mở, form giữ lựa chọn ban đầu lúc dựng
function FakeWizard({
  initialSelection,
  onClose,
}: {
  initialSelection?: unknown
  onClose: () => void
}) {
  const [initial] = useState(initialSelection)
  return (
    <div role="dialog">
      <span data-testid="initial-selection">{JSON.stringify(initial)}</span>
      <button onClick={onClose}>close-wizard</button>
    </div>
  )
}
vi.mock('@/components/app/dialog', () => ({
  CreateMenuDialog: ({
    open,
    onOpenChange,
    initialSelection,
  }: {
    open?: boolean
    onOpenChange?: (o: boolean) => void
    initialSelection?: unknown
  }) =>
    open ? (
      <FakeWizard
        initialSelection={initialSelection}
        onClose={() => onOpenChange?.(false)}
      />
    ) : null,
}))

const item = (slug: string) => ({
  slug: `mi-${slug}`,
  product: { slug, name: slug },
})

const template = (dayIndex: number, products: string[]): IMenu =>
  ({
    slug: `tpl-${dayIndex}`,
    date: '2026-01-01',
    dayIndex,
    isTemplate: true,
    branch: { slug: 'b1' },
    menuItems: products.map(item),
  }) as unknown as IMenu

const dated = (date: string, products: string[]): IMenu =>
  ({
    slug: `menu-${date}`,
    date,
    dayIndex: null,
    isTemplate: false,
    branch: { slug: 'b1' },
    menuItems: products.map(item),
  }) as unknown as IMenu

// Thứ hai → Thứ bảy có mẫu 2 món; Chủ nhật không có mẫu
const templates = [0, 1, 2, 3, 4, 5].map((d) => template(d, ['a', 'b']))
const datedMenus = [
  dated('2026-11-21', ['a', 'b']), // T7, hôm nay — giống mẫu
  dated('2026-11-22', ['a', 'b', 'c']), // CN — không có mẫu
  dated('2026-11-23', ['a', 'b', 'c']), // T2 — khác mẫu 1
]

const result = (over: Partial<BranchMenusResult> = {}): BranchMenusResult => ({
  templates,
  datedMenus,
  isLoading: false,
  isError: false,
  isTemplatesLoading: false,
  isDatedLoading: false,
  isTemplatesError: false,
  isDatedError: false,
  refetch: vi.fn(),
  ...over,
})

const templatesRegion = () =>
  screen.getByRole('region', { name: 'Thực đơn mẫu hằng tuần' })
const daysRegion = () => screen.getByRole('region', { name: '14 ngày tới' })
const dayCard = (ddmm: string) =>
  within(daysRegion()).getByRole('button', { name: new RegExp(ddmm) })

describe('MenuWeekView', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    // Thứ bảy 21/11/2026
    vi.setSystemTime(new Date(2026, 10, 21, 10, 0, 0))
    navigate.mockReset()
    useBranchMenusMock.mockReset()
    useUpcomingMock.mockReset()
    useBranchMenusMock.mockReturnValue(result())
  })
  afterEach(() => {
    vi.useRealTimers()
    resetServerClock()
  })

  it('renders 7 template cards Monday → Sunday with item counts or empty slot', () => {
    render(<MenuWeekView branchSlug="b1" />)
    const cards = within(templatesRegion()).getAllByRole('button')
    expect(cards).toHaveLength(7)
    expect(cards[0]).toHaveAccessibleName(/Thứ hai/)
    expect(cards[0]).toHaveTextContent('2 món')
    expect(cards[6]).toHaveAccessibleName(/Chủ nhật/)
    expect(cards[6]).toHaveTextContent('Chưa có mẫu')
    expect(cards[6]).toHaveTextContent('＋ Tạo mẫu')
    expect(
      screen.getByText('Mỗi đêm tạo thực đơn ngày từ mẫu của thứ đó'),
    ).toBeInTheDocument()
  })

  it('opens the template detail when a template card is clicked', () => {
    render(<MenuWeekView branchSlug="b1" />)
    fireEvent.click(within(templatesRegion()).getAllByRole('button')[0])
    expect(navigate).toHaveBeenCalledWith(
      `${ROUTE.STAFF_MENU_AND_PRODUCT_MANAGEMENT}/tpl-0`,
    )
  })

  it('"＋ Tạo mẫu" opens the wizard with template type and that weekday', () => {
    render(<MenuWeekView branchSlug="b1" />)
    fireEvent.click(within(templatesRegion()).getAllByRole('button')[6])
    expect(navigate).not.toHaveBeenCalled()
    expect(screen.getByTestId('initial-selection')).toHaveTextContent(
      JSON.stringify({ type: 'template', dayIndex: 6 }),
    )
  })

  it('renders 14 days from today with today highlighted', () => {
    render(<MenuWeekView branchSlug="b1" />)
    const cards = within(daysRegion()).getAllByRole('button')
    expect(cards).toHaveLength(14)
    expect(cards[0]).toHaveAccessibleName(/21\/11/)
    expect(cards[13]).toHaveAccessibleName(/04\/12/)
    expect(cards[0]).toHaveAttribute('aria-current', 'date')
    expect(cards[0]).toHaveTextContent('Hôm nay')
    expect(cards[0]).toHaveAccessibleName(/Hôm nay/)
    expect(
      cards.filter((c) => c.getAttribute('aria-current') === 'date'),
    ).toHaveLength(1)
  })

  it('shows every day state with weekday and status in the accessible name', () => {
    render(<MenuWeekView branchSlug="b1" />)
    // có mẫu, giống mẫu
    expect(dayCard('21/11')).toHaveAccessibleName(/Thứ bảy.*2 món · giống mẫu/)
    expect(dayCard('21/11')).toHaveTextContent('T7')
    // có thực đơn nhưng Chủ nhật không có mẫu (Review Focus 1)
    expect(dayCard('22/11')).toHaveTextContent('3 món · không có mẫu')
    expect(dayCard('22/11')).not.toHaveTextContent('giống mẫu')
    expect(dayCard('22/11')).not.toHaveTextContent('khác mẫu')
    // khác mẫu 1 món
    expect(dayCard('23/11')).toHaveAccessibleName(/Thứ hai.*3 món · khác mẫu 1/)
    // chưa có, có mẫu → tự tạo
    expect(dayCard('24/11')).toHaveTextContent('Chưa tạo')
    expect(dayCard('24/11')).toHaveTextContent('Tự tạo 1:00 sáng từ mẫu T3')
    // chưa có, không có mẫu → cảnh báo (Review Focus 2)
    expect(dayCard('29/11')).toHaveTextContent('⚠Chưa có thực đơn')
    expect(dayCard('29/11')).toHaveTextContent('Không có mẫu CN — bấm để tạo')
    expect(dayCard('29/11')).toHaveAccessibleName(/Chủ nhật.*Chưa có thực đơn/)
    expect(dayCard('29/11')).toHaveAttribute('data-state', 'missing')
  })

  it('today without a menu after 1:00 AM warns that it was not auto-created', () => {
    // 10:00 hôm nay (T7 có mẫu), chưa có thực đơn → đã quá giờ tự tạo
    useBranchMenusMock.mockReturnValue(
      result({ datedMenus: datedMenus.filter((m) => m.date !== '2026-11-21') }),
    )
    render(<MenuWeekView branchSlug="b1" />)
    const card = dayCard('21/11')
    expect(card).toHaveTextContent('Chưa tạo')
    expect(card).toHaveTextContent('Chưa được tạo tự động — bấm để tạo')
    expect(card).not.toHaveTextContent('Tự tạo 1:00 sáng')
    expect(card).toHaveAttribute('data-warning', 'true')
    expect(card).toHaveAccessibleName(/Chưa được tạo tự động — bấm để tạo/)
    // ngày sau vẫn chờ tự tạo
    expect(dayCard('24/11')).toHaveTextContent('Tự tạo 1:00 sáng từ mẫu T3')
    expect(dayCard('24/11')).not.toHaveAttribute('data-warning')
    // bấm vẫn mở wizard theo ngày
    fireEvent.click(card)
    expect(screen.getByTestId('initial-selection')).toHaveTextContent(
      JSON.stringify({ type: 'dated', date: '2026-11-21', sourceSlug: 'tpl-5' }),
    )
  })

  it('today without a menu before 1:00 AM still says it will be auto-created', () => {
    vi.setSystemTime(new Date(2026, 10, 21, 0, 30, 0))
    useBranchMenusMock.mockReturnValue(
      result({ datedMenus: datedMenus.filter((m) => m.date !== '2026-11-21') }),
    )
    render(<MenuWeekView branchSlug="b1" />)
    const card = dayCard('21/11')
    expect(card).toHaveTextContent('Tự tạo 1:00 sáng từ mẫu T7')
    expect(card).not.toHaveTextContent('Chưa được tạo tự động')
    expect(card).not.toHaveAttribute('data-warning')
  })

  it("a template's own date shows the template itself, solid, and opens the template", () => {
    // mẫu T3 mang ngày 24/11 (trong 14 ngày) — BE dùng chính mẫu cho ngày đó
    const ownTue = { ...template(1, ['a', 'b', 'c']), date: '2026-11-24' } as IMenu
    useBranchMenusMock.mockReturnValue(
      result({ templates: templates.map((m) => (m.slug === 'tpl-1' ? ownTue : m)) }),
    )
    render(<MenuWeekView branchSlug="b1" />)
    const card = dayCard('24/11')
    expect(card).toHaveAttribute('data-state', 'template')
    expect(card).toHaveTextContent('3 món · dùng chính mẫu')
    expect(card).toHaveAccessibleName(/Thứ ba.*3 món · dùng chính mẫu/)
    expect(card).toHaveTextContent('Sửa ở đây là sửa mẫu T3')
    expect(card).toHaveAccessibleName(/Sửa ở đây là sửa mẫu T3/)
    expect(card).not.toHaveTextContent('Chưa tạo')
    expect(card).not.toHaveTextContent('Tự tạo 1:00 sáng')
    expect(card.className).not.toMatch(/border-dashed/)
    // giữ tông nhạt của ô
    expect(card.className).toMatch(/bg-primary\/5/)
    // tuần sau cùng thứ vẫn chờ tự tạo
    expect(dayCard('01/12')).toHaveAttribute('data-state', 'pending')
    fireEvent.click(card)
    expect(navigate).toHaveBeenCalledWith(
      `${ROUTE.STAFF_MENU_AND_PRODUCT_MANAGEMENT}/tpl-1`,
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it("today being the template's own date → no 'not auto-created' warning", () => {
    const ownSat = { ...template(5, ['a', 'b']), date: '2026-11-21' } as IMenu
    useBranchMenusMock.mockReturnValue(
      result({
        templates: templates.map((m) => (m.slug === 'tpl-5' ? ownSat : m)),
        datedMenus: datedMenus.filter((m) => m.date !== '2026-11-21'),
      }),
    )
    render(<MenuWeekView branchSlug="b1" />)
    const card = dayCard('21/11')
    expect(card).toHaveAttribute('data-state', 'template')
    expect(card).toHaveTextContent('2 món · dùng chính mẫu')
    expect(card).not.toHaveAttribute('data-warning')
    expect(card).not.toHaveTextContent('Chưa được tạo tự động')
    fireEvent.click(card)
    expect(navigate).toHaveBeenCalledWith(
      `${ROUTE.STAFF_MENU_AND_PRODUCT_MANAGEMENT}/tpl-5`,
    )
  })

  it('accessible names have no decorative symbols', () => {
    render(<MenuWeekView branchSlug="b1" />)
    const cards = [
      ...within(templatesRegion()).getAllByRole('button'),
      ...within(daysRegion()).getAllByRole('button'),
    ]
    for (const card of cards) {
      expect(card.getAttribute('aria-label') ?? '').not.toMatch(/[＋⚠]/)
    }
    expect(within(templatesRegion()).getAllByRole('button')[6]).toHaveAccessibleName(
      /Tạo mẫu/,
    )
    expect(dayCard('29/11')).toHaveAccessibleName(/Chưa có thực đơn/)
  })

  it('shows the legend', () => {
    render(<MenuWeekView branchSlug="b1" />)
    const region = daysRegion()
    const texts = [
      'Giống mẫu',
      'Khác mẫu (đã sửa riêng)',
      'Dùng chính mẫu',
      'Chưa tạo — sẽ tự tạo từ mẫu',
      'Không có thực đơn',
    ]
    for (const text of texts) {
      expect(within(region).getByText(text)).toBeInTheDocument()
    }
    // "Dùng chính mẫu" ngay sau "Khác mẫu", cùng chấm vòng như ô
    const legend = within(region).getByText('Dùng chính mẫu').parentElement!
    expect(legend.textContent).toMatch(
      /Khác mẫu \(đã sửa riêng\)Dùng chính mẫuChưa tạo/,
    )
    expect(
      within(region).getByText('Dùng chính mẫu').querySelector('[data-dot]'),
    ).toHaveAttribute('data-dot', 'template')
  })

  it("the 'template' dot is a hollow ring, unlike the filled amber 'diff' dot", () => {
    const ownTue = { ...template(1, ['a', 'b']), date: '2026-11-24' } as IMenu
    useBranchMenusMock.mockReturnValue(
      result({ templates: templates.map((m) => (m.slug === 'tpl-1' ? ownTue : m)) }),
    )
    render(<MenuWeekView branchSlug="b1" />)
    const tplDot = dayCard('24/11').querySelector('[data-dot]')!
    const diffDot = dayCard('23/11').querySelector('[data-dot]')!
    expect(tplDot).toHaveAttribute('data-dot', 'template')
    expect(diffDot).toHaveAttribute('data-dot', 'diff')
    expect(tplDot.className).toMatch(/\bborder-2\b/)
    expect(tplDot.className).toMatch(/\bborder-primary\b/)
    expect(tplDot.className).toMatch(/\bbg-transparent\b/)
    expect(tplDot.className).not.toMatch(/\bbg-primary\b/)
    expect(diffDot.className).toMatch(/\bbg-amber-500\b/)
    expect(diffDot.className).not.toMatch(/\bborder-2\b/)
  })

  it('uses server time (VN), not the device clock, for today', () => {
    // máy 21/11 10:00, server nhanh hơn 1 ngày → hôm nay là 22/11
    recordServerTime(new Date(2026, 10, 22, 10, 0, 0).toISOString(), Date.now())
    render(<MenuWeekView branchSlug="b1" />)
    const cards = within(daysRegion()).getAllByRole('button')
    expect(cards[0]).toHaveAccessibleName(/22\/11/)
    expect(cards[0]).toHaveAttribute('aria-current', 'date')
  })

  it('opens the dated menu detail when a day with a menu is clicked', () => {
    render(<MenuWeekView branchSlug="b1" />)
    fireEvent.click(dayCard('23/11'))
    expect(navigate).toHaveBeenCalledWith(
      `${ROUTE.STAFF_MENU_AND_PRODUCT_MANAGEMENT}/menu-2026-11-23`,
    )
  })

  it('empty days open the wizard with dated type and that date, each time (Review Focus 4)', () => {
    render(<MenuWeekView branchSlug="b1" />)
    fireEvent.click(dayCard('24/11'))
    expect(navigate).not.toHaveBeenCalled()
    // "Chưa tạo" (có mẫu T3) → chép sẵn từ mẫu của thứ đó
    expect(screen.getByTestId('initial-selection')).toHaveTextContent(
      JSON.stringify({ type: 'dated', date: '2026-11-24', sourceSlug: 'tpl-1' }),
    )
    fireEvent.click(screen.getByText('close-wizard'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    // "Chưa có thực đơn" (CN không có mẫu) → không có nguồn chọn sẵn
    fireEvent.click(dayCard('29/11'))
    expect(screen.getByTestId('initial-selection')).toHaveTextContent(
      JSON.stringify({ type: 'dated', date: '2026-11-29' }),
    )
    fireEvent.click(screen.getByText('close-wizard'))

    // xen kẽ với "＋ Tạo mẫu" vẫn đúng lựa chọn
    fireEvent.click(within(templatesRegion()).getAllByRole('button')[6])
    expect(screen.getByTestId('initial-selection')).toHaveTextContent(
      JSON.stringify({ type: 'template', dayIndex: 6 }),
    )
  })

  it('updates the week when the branch changes (Review Focus 5)', () => {
    const b2Templates = [template(0, ['a', 'b', 'c', 'd', 'e'])]
    useBranchMenusMock.mockImplementation((slug: string) =>
      slug === 'b2'
        ? result({ templates: b2Templates, datedMenus: [] })
        : result(),
    )
    const { rerender } = render(<MenuWeekView branchSlug="b1" />)
    expect(within(templatesRegion()).getAllByRole('button')[0]).toHaveTextContent(
      '2 món',
    )
    rerender(<MenuWeekView branchSlug="b2" />)
    expect(useBranchMenusMock).toHaveBeenLastCalledWith('b2', { includeDated: false })
    expect(useUpcomingMock).toHaveBeenLastCalledWith('b2', '2026-11-21')
    const cards = within(templatesRegion()).getAllByRole('button')
    expect(cards[0]).toHaveTextContent('5 món')
    expect(cards[1]).toHaveTextContent('Chưa có mẫu')
    expect(dayCard('21/11')).toHaveTextContent('Chưa có thực đơn')
  })

  it('loads only templates + upcoming dated menus (not the 100 latest)', () => {
    render(<MenuWeekView branchSlug="b1" />)
    expect(useBranchMenusMock).toHaveBeenCalledWith('b1', { includeDated: false })
    // từ hôm nay (giờ server, VN)
    expect(useUpcomingMock).toHaveBeenCalledWith('b1', '2026-11-21')
  })

  it('shows a skeleton while the templates are loading', () => {
    useBranchMenusMock.mockReturnValue(
      result({ isLoading: true, isTemplatesLoading: true, isDatedLoading: true }),
    )
    render(<MenuWeekView branchSlug="b1" />)
    expect(screen.getByTestId('menu-week-skeleton')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: '14 ngày tới' })).not.toBeInTheDocument()
  })

  it('shows the templates while the dated menus are still loading', () => {
    useBranchMenusMock.mockReturnValue(
      result({ isLoading: true, isDatedLoading: true, datedMenus: [] }),
    )
    render(<MenuWeekView branchSlug="b1" />)
    expect(screen.queryByTestId('menu-week-skeleton')).not.toBeInTheDocument()
    expect(within(templatesRegion()).getAllByRole('button')[0]).toHaveTextContent(
      '2 món',
    )
    // Tiêu đề phần ngày hiện sẵn, lưới ngày là khung chờ — không hiện "Chưa tạo" giả
    const days = daysRegion()
    expect(within(days).getByTestId('menu-week-days-skeleton')).toHaveAttribute(
      'aria-busy',
      'true',
    )
    expect(within(days).queryAllByRole('button')).toHaveLength(0)
    expect(screen.queryByText('Chưa có thực đơn')).not.toBeInTheDocument()
  })

  it('keeps the templates and shows a retry inside the days section when only dated menus fail', () => {
    const refetch = vi.fn()
    useBranchMenusMock.mockReturnValue(
      result({ isError: true, isDatedError: true, datedMenus: [], refetch }),
    )
    render(<MenuWeekView branchSlug="b1" />)
    expect(within(templatesRegion()).getAllByRole('button')[0]).toHaveTextContent(
      '2 món',
    )
    const days = daysRegion()
    expect(within(days).getByRole('alert')).toHaveTextContent(viMenu.menu.weekLoadError)
    expect(screen.queryByText('Chưa có thực đơn')).not.toBeInTheDocument()
    fireEvent.click(within(days).getByRole('button', { name: 'Thử lại' }))
    expect(refetch).toHaveBeenCalledTimes(1)
  })

  it('shows a skeleton while no branch is selected yet', () => {
    useBranchMenusMock.mockReturnValue(result({ templates: [], datedMenus: [] }))
    render(<MenuWeekView branchSlug={undefined} />)
    expect(screen.getByTestId('menu-week-skeleton')).toBeInTheDocument()
    expect(screen.queryByText('Chưa có thực đơn')).not.toBeInTheDocument()
  })

  it('shows an error line with retry when the templates fail to load', () => {
    const refetch = vi.fn()
    useBranchMenusMock.mockReturnValue(
      result({
        isError: true,
        isTemplatesError: true,
        templates: [],
        datedMenus: [],
        refetch,
      }),
    )
    render(<MenuWeekView branchSlug="b1" />)
    expect(screen.getByText(viMenu.menu.weekLoadError)).toBeInTheDocument()
    expect(screen.queryByText('Chưa có thực đơn')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }))
    expect(refetch).toHaveBeenCalledTimes(1)
  })
})
