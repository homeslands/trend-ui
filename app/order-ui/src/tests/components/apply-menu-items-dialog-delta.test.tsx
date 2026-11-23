import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  render,
  screen,
  waitFor,
  fireEvent,
  within,
} from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AxiosError } from 'axios'

import { ApplyMenuItemsDialog } from '@/components/app/dialog'
import {
  addMenuItems,
  bulkDeleteMenuItems,
  getSpecificMenu,
  updateMenuItem,
} from '@/api'
import { showToast } from '@/utils'
import { ROUTE } from '@/constants'
import type { MenuDeltaChange } from '@/utils'
import viMenu from '@/locales/vi/menu.json'
import enMenu from '@/locales/en/menu.json'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts
        ? `${key} ${Object.entries(opts)
            .filter(([k]) => k !== 'ns')
            .map(([, v]) => String(v))
            .join('/')}`.trim()
        : key,
  }),
}))

const navigate = vi.fn()
vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router-dom')>()),
  useNavigate: () => navigate,
}))

const copyMenuItems = vi.fn()
const targets = vi.fn()

vi.mock('@/hooks', () => ({
  MENU_ITEM_MUTATION_KEY: ['menu-item-mutation'],
  useMenuSyncTargets: () => targets(),
  useCopyMenuItems: () => ({ mutateAsync: copyMenuItems }),
}))

vi.mock('@/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api')>()
  return {
    ...actual,
    getSpecificMenu: vi.fn(),
    addMenuItems: vi.fn(),
    bulkDeleteMenuItems: vi.fn(),
    updateMenuItem: vi.fn(),
  }
})

vi.mock('@/utils', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils')>()
  return { ...actual, showToast: vi.fn() }
})

const product = (slug: string, name: string, isLimit = true) => ({
  slug,
  name,
  isLimit,
})
const TRA = product('p-tra', 'Trà vải')
const FLAN = product('p-flan', 'Bánh flan')
const COLD = product('p-cold', 'Cold brew')

const CHANGES = [
  {
    id: 'add:p-tra',
    type: 'add',
    product: TRA,
    isLimit: true,
    defaultStock: 20,
  },
  { id: 'remove:p-flan', type: 'remove', product: FLAN },
  { id: 'stock:p-cold', type: 'stock', product: COLD, from: 30, to: 40 },
] as unknown as MenuDeltaChange[]

const mi = (
  menuSlug: string,
  p: ReturnType<typeof product>,
  defaultStock: number | null = null,
  currentStock: number | null = defaultStock,
) => ({
  slug: `${menuSlug}-${p.slug}`,
  defaultStock,
  currentStock,
  isLocked: false,
  product: p,
})

const menuOf = (
  slug: string,
  items: ReturnType<typeof mi>[],
  isTemplate = true,
  dayIndex = 1,
) => ({
  slug,
  dayIndex,
  date: '2026-11-22',
  isTemplate,
  menuItems: items,
})

// t3: đã có trà; bỏ flan + tồn kho cold; t4: đã giống; t6: chỉ tồn kho cold
// today: thêm trà, bỏ flan, tồn kho cold bị bỏ qua (đang còn 45)
const makeMenus = () => ({
  t3: menuOf(
    't3',
    [mi('t3', TRA, 20), mi('t3', FLAN), mi('t3', COLD, 30)],
    true,
    2,
  ),
  t4: menuOf('t4', [mi('t4', TRA, 20), mi('t4', COLD, 40)], true, 3),
  t6: menuOf('t6', [mi('t6', TRA, 20), mi('t6', COLD, 30)], true, 5),
  today: menuOf(
    'today',
    [mi('today', FLAN), mi('today', COLD, 30, 45)],
    false,
    6,
  ),
})
let menus: Record<string, ReturnType<typeof menuOf>> = makeMenus()

const row = (m: ReturnType<typeof menuOf>, isToday = false) => ({
  menu: m,
  diff: { added: 1, removed: 1, stockReset: 1, isSame: false },
  isToday,
})

const makeTargets = () => ({
  source: { slug: 'src' },
  templateRows: [row(menus.t3), row(menus.t4), row(menus.t6)],
  datedRows: [row(menus.today, true)],
  differentCount: 4,
  isLoading: false,
})

const renderDialog = (props = {}) => {
  const qc = new QueryClient()
  const invalidate = vi.spyOn(qc, 'invalidateQueries')
  const utils = render(
    <QueryClientProvider client={qc}>
      <ApplyMenuItemsDialog
        sourceSlug="src"
        sourceLabel="Mẫu Thứ 2"
        open
        onOpenChange={vi.fn()}
        changes={CHANGES}
        {...props}
      />
    </QueryClientProvider>,
  )
  return { ...utils, invalidate }
}

const deltaCard = () =>
  screen.getByRole('radio', { name: /menu\.deltaModeDeltaTitle/ })
const copyCard = () =>
  screen.getByRole('radio', { name: /menu\.deltaModeCopyTitle/ })
const applyButton = () =>
  screen.getByRole('button', {
    name: /menu\.(applyToCount|applying|retryCount)/,
  })
const rowEl = (slug: string) =>
  document.querySelector(`[data-target="${slug}"]`) as HTMLElement
const rowBox = (slug: string) => within(rowEl(slug)).getByRole('checkbox')
const changeBox = (id: string) =>
  document.querySelector(`[data-change="${id}"]`) as HTMLElement
const axiosError = (statusCode: number, message?: string) =>
  new AxiosError('x', undefined, undefined, undefined, {
    status: statusCode === 500 ? 500 : 400,
    data: { statusCode, message },
  } as never)

describe('ApplyMenuItemsDialog — "Chỉ phần vừa sửa"', () => {
  beforeEach(() => {
    vi.mocked(getSpecificMenu).mockReset()
    vi.mocked(addMenuItems).mockReset()
    vi.mocked(bulkDeleteMenuItems).mockReset()
    vi.mocked(updateMenuItem).mockReset()
    vi.mocked(showToast).mockReset()
    copyMenuItems.mockReset()
    menus = makeMenus()
    targets.mockReset()
    targets.mockImplementation(makeTargets)
    // dữ liệu mới nhất của từng đích (đọc lại `menus` mỗi lần gọi)
    vi.mocked(getSpecificMenu).mockImplementation(
      async (q) =>
        ({
          result: { items: [menus[q.slug as string]] },
        }) as never,
    )
    vi.mocked(addMenuItems).mockResolvedValue({} as never)
    vi.mocked(bulkDeleteMenuItems).mockResolvedValue({} as never)
    vi.mocked(updateMenuItem).mockResolvedValue({} as never)
  })

  it('defaults to delta mode with every change ticked when there are changes', () => {
    renderDialog()
    expect(deltaCard()).toHaveAttribute('aria-checked', 'true')
    expect(copyCard()).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByText('menu.deltaChangesTitle')).toBeInTheDocument()
    expect(
      screen.getByText('menu.deltaChangeAdd Trà vải/20'),
    ).toBeInTheDocument()
    expect(
      screen.getByText('menu.deltaChangeRemove Bánh flan'),
    ).toBeInTheDocument()
    expect(
      screen.getByText('menu.deltaChangeStock Cold brew/30/40'),
    ).toBeInTheDocument()
    for (const c of CHANGES) {
      expect(within(changeBox(c.id)).getByRole('checkbox')).toHaveAttribute(
        'data-state',
        'checked',
      )
    }
    // chế độ mới không chọn sẵn đích
    expect(applyButton()).toBeDisabled()
  })

  it('labels an unlimited added item as "không giới hạn"', () => {
    renderDialog({
      changes: [
        {
          id: 'add:p-x',
          type: 'add',
          product: product('p-x', 'Cà phê', false),
          isLimit: false,
          defaultStock: null,
        },
      ],
    })
    expect(
      screen.getByText('menu.deltaChangeAddUnlimited Cà phê'),
    ).toBeInTheDocument()
  })

  it('no changes → delta card is disabled with a reason and copy-all is pre-selected (Review Focus 5)', () => {
    renderDialog({ changes: [] })
    expect(deltaCard()).toBeDisabled()
    expect(deltaCard()).toHaveTextContent('menu.deltaNoChanges')
    expect(copyCard()).toHaveAttribute('aria-checked', 'true')
    expect(screen.queryByText('menu.deltaChangesTitle')).not.toBeInTheDocument()
    // chế độ chép toàn bộ chọn sẵn như cũ (mọi dòng đang khác)
    expect(applyButton().textContent).toContain('4')
  })

  it('shows the effect of each target and disables targets with nothing to change', () => {
    renderDialog()
    const t3 = within(rowEl('t3'))
    expect(t3.getByText('menu.deltaEffectRemove Bánh flan')).toBeInTheDocument()
    expect(t3.getByText('menu.deltaEffectStock Cold brew')).toBeInTheDocument()
    expect(t3.queryByText(/deltaEffectAdd/)).not.toBeInTheDocument()

    // nhiều thay đổi → nhãn chung "đã đúng như phần vừa sửa" (không nói "đã giống")
    expect(
      within(rowEl('t4')).getByText('menu.deltaAlreadyApplied'),
    ).toBeInTheDocument()
    expect(rowBox('t4')).toBeDisabled()

    const today = within(rowEl('today'))
    expect(today.getByText('menu.deltaEffectAdd Trà vải')).toBeInTheDocument()
    expect(
      today.getByText('menu.deltaEffectRemove Bánh flan'),
    ).toBeInTheDocument()
    expect(
      today.queryByText('menu.deltaEffectStock Cold brew'),
    ).not.toBeInTheDocument()
    expect(
      today.getByText('menu.deltaSkippedStock Cold brew/45'),
    ).toBeInTheDocument()
  })

  it('one ticked change → the disabled label names it ("Không có X" / "Đã có X")', () => {
    renderDialog()
    // chỉ còn "bỏ Bánh flan": t4 vốn không có flan
    fireEvent.click(within(changeBox('add:p-tra')).getByRole('checkbox'))
    fireEvent.click(within(changeBox('stock:p-cold')).getByRole('checkbox'))
    expect(
      within(rowEl('t4')).getByText('menu.deltaAlreadyNoItem Bánh flan'),
    ).toBeInTheDocument()
    expect(rowBox('t4')).toBeDisabled()

    // chỉ còn "thêm Trà vải": t3, t4, t6 đã có trà
    fireEvent.click(within(changeBox('remove:p-flan')).getByRole('checkbox'))
    fireEvent.click(within(changeBox('add:p-tra')).getByRole('checkbox'))
    expect(
      within(rowEl('t4')).getByText('menu.deltaAlreadyHasItem Trà vải'),
    ).toBeInTheDocument()
  })

  it('targets blocked in delta mode but still different → hint that switches to copy-all', () => {
    renderDialog()
    const hint = screen.getByTestId('delta-copy-hint')
    expect(hint).toHaveTextContent('menu.deltaCopyHint Mẫu Thứ 2')
    fireEvent.click(
      within(hint).getByRole('button', { name: 'menu.deltaCopyHintAction' }),
    )
    expect(copyCard()).toHaveAttribute('aria-checked', 'true')
    // chép toàn bộ: t4 (đang khác) chọn được và được chọn sẵn
    expect(rowBox('t4')).toBeEnabled()
    expect(rowBox('t4')).toHaveAttribute('data-state', 'checked')
    expect(screen.queryByTestId('delta-copy-hint')).not.toBeInTheDocument()
  })

  it('no hint when every blocked target is already identical to the source', () => {
    targets.mockImplementation(() => {
      const base = makeTargets()
      return {
        ...base,
        templateRows: base.templateRows.map((r) =>
          r.menu.slug === 't4'
            ? { ...r, diff: { ...r.diff, isSame: true } }
            : r,
        ),
      }
    })
    renderDialog()
    expect(rowBox('t4')).toBeDisabled()
    expect(screen.queryByTestId('delta-copy-hint')).not.toBeInTheDocument()
  })

  it('"select all templates / dated" pick only targets with an effect', () => {
    renderDialog()
    fireEvent.click(
      screen.getByRole('button', { name: 'menu.deltaSelectAllTemplates' }),
    )
    expect(rowBox('t3')).toHaveAttribute('data-state', 'checked')
    expect(rowBox('t6')).toHaveAttribute('data-state', 'checked')
    expect(rowBox('t4')).not.toHaveAttribute('data-state', 'checked')
    expect(rowBox('today')).not.toHaveAttribute('data-state', 'checked')
    fireEvent.click(
      screen.getByRole('button', { name: 'menu.deltaSelectAllDated' }),
    )
    expect(rowBox('today')).toHaveAttribute('data-state', 'checked')
    expect(applyButton().textContent).toContain('3')
  })

  it('unticking a change drops selected targets that no longer have an effect', () => {
    renderDialog()
    fireEvent.click(
      screen.getByRole('button', { name: 'menu.deltaSelectAllTemplates' }),
    )
    // t6 chỉ có tồn kho cold → bỏ tick đổi tồn kho thì t6 hết tác động
    fireEvent.click(within(changeBox('stock:p-cold')).getByRole('checkbox'))
    expect(rowBox('t6')).not.toHaveAttribute('data-state', 'checked')
    expect(rowBox('t6')).toBeDisabled()
    expect(rowBox('t3')).toHaveAttribute('data-state', 'checked')
    expect(applyButton().textContent).toContain('1')
  })

  it('switching to delta drops copy-mode selections without a delta effect', () => {
    renderDialog()
    fireEvent.click(copyCard())
    fireEvent.click(screen.getByRole('button', { name: 'menu.selectAll' }))
    expect(applyButton().textContent).toContain('4')
    fireEvent.click(deltaCard())
    expect(rowBox('t4')).not.toHaveAttribute('data-state', 'checked')
    expect(applyButton().textContent).toContain('3')
  })

  it('switching to copy-all pre-selects the differing rows like before', () => {
    targets.mockImplementation(() => {
      const base = makeTargets()
      return {
        ...base,
        templateRows: base.templateRows.map((r) =>
          r.menu.slug === 't4'
            ? { ...r, diff: { ...r.diff, isSame: true } }
            : r,
        ),
      }
    })
    renderDialog()
    fireEvent.click(rowBox('t3'))
    fireEvent.click(copyCard())
    for (const slug of ['t3', 't6', 'today']) {
      expect(rowBox(slug)).toHaveAttribute('data-state', 'checked')
    }
    expect(rowBox('t4')).not.toHaveAttribute('data-state', 'checked')
    expect(applyButton().textContent).toContain('3')
  })

  it('runs each target from fresh data: bulk add → delete → patch, skipping stock that is below the current count (Review Focus 2)', async () => {
    const onOpenChange = vi.fn()
    const onApplied = vi.fn()
    const { invalidate } = renderDialog({ onOpenChange, onApplied })
    fireEvent.click(rowBox('t3'))
    fireEvent.click(rowBox('today'))
    fireEvent.click(applyButton())

    await waitFor(() =>
      expect(
        screen.getByText(/menu\.applyResultDone 2\/2/),
      ).toBeInTheDocument(),
    )
    expect(vi.mocked(getSpecificMenu).mock.calls.map((c) => c[0])).toEqual([
      { slug: 't3', hasPaging: false },
      { slug: 'today', hasPaging: false },
    ])
    expect(copyMenuItems).not.toHaveBeenCalled()
    // t3: không thêm; bỏ flan; sửa cold 30 → 40, giữ khoá, không đặt lại số đang còn
    // today: thêm trà một lần bulk, bỏ flan, bỏ qua tồn kho cold
    expect(vi.mocked(addMenuItems).mock.calls).toEqual([
      [
        [
          {
            menuSlug: 'today',
            productSlug: 'p-tra',
            productName: 'Trà vải',
            isLimit: true,
            defaultStock: 20,
          },
        ],
      ],
    ])
    // mỗi thực đơn một request gỡ nhiều món
    expect(vi.mocked(bulkDeleteMenuItems).mock.calls.map((c) => c[0])).toEqual([
      { menuSlug: 't3', menuItemSlugs: ['t3-p-flan'] },
      { menuSlug: 'today', menuItemSlugs: ['today-p-flan'] },
    ])
    expect(vi.mocked(updateMenuItem).mock.calls.map((c) => c[0])).toEqual([
      {
        slug: 't3-p-cold',
        menuSlug: 't3',
        productSlug: 'p-cold',
        productName: 'Cold brew',
        defaultStock: 40,
        isLocked: false,
        isResetCurrentStock: false,
      },
    ])

    // dòng kết quả: tóm tắt việc đã làm + lý do bỏ qua tồn kho
    const t3 = within(rowEl('t3'))
    expect(
      t3.getByText(
        /menu\.deltaEffectRemove Bánh flan · menu\.deltaEffectStock Cold brew/,
      ),
    ).toBeInTheDocument()
    const today = within(rowEl('today'))
    expect(
      today.getByText(
        /menu\.deltaEffectAdd Trà vải · menu\.deltaEffectRemove Bánh flan/,
      ),
    ).toBeInTheDocument()
    expect(
      today.getByText('menu.deltaSkippedStock Cold brew/45'),
    ).toBeInTheDocument()

    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['menus'] })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['specific-menu'] })
    expect(showToast).toHaveBeenCalledWith('menu.applySuccess 2')
    expect(onApplied).toHaveBeenCalled()
    // có ghi chú bỏ qua → giữ dialog để đọc kết quả, nút "Xong" đóng
    expect(onOpenChange).not.toHaveBeenCalledWith(false)
    fireEvent.click(screen.getByRole('button', { name: 'menu.deltaClose' }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('closes like copy-all when every target succeeds without notes', async () => {
    const onOpenChange = vi.fn()
    const onApplied = vi.fn()
    renderDialog({ onOpenChange, onApplied })
    fireEvent.click(rowBox('t3'))
    fireEvent.click(applyButton())
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(onApplied).toHaveBeenCalled()
    expect(showToast).toHaveBeenCalledWith('menu.applySuccess 1')
  })

  it('a failing target does not block the next one; retry re-plans only the failed target (Review Focus 3)', async () => {
    const onOpenChange = vi.fn()
    vi.mocked(bulkDeleteMenuItems).mockImplementation(async (req) => {
      if (req.menuSlug === 'today') throw axiosError(500, 'Lỗi máy chủ')
      return {} as never
    })
    renderDialog({ onOpenChange })
    fireEvent.click(rowBox('t3'))
    fireEvent.click(rowBox('today'))
    fireEvent.click(rowBox('t6'))
    fireEvent.click(applyButton())

    await waitFor(() =>
      expect(
        screen.getByText(/menu\.applyResultDone 2\/3/),
      ).toBeInTheDocument(),
    )
    // thứ tự: t3, t6 (mẫu) rồi today; today lỗi nhưng không chặn ai
    expect(vi.mocked(getSpecificMenu).mock.calls.map((c) => c[0].slug)).toEqual(
      ['t3', 't6', 'today'],
    )
    expect(within(rowEl('today')).getByText('Lỗi máy chủ')).toBeInTheDocument()
    expect(onOpenChange).not.toHaveBeenCalledWith(false)
    expect(applyButton().textContent).toContain('menu.retryCount 1')

    // BE đã thêm trà ở lượt trước → tính lại kế hoạch: chỉ còn bỏ flan
    menus.today = menuOf(
      'today',
      [mi('today', TRA, 20), mi('today', FLAN), mi('today', COLD, 30, 45)],
      false,
      6,
    )
    vi.mocked(getSpecificMenu).mockClear()
    vi.mocked(addMenuItems).mockClear()
    vi.mocked(bulkDeleteMenuItems).mockReset()
    vi.mocked(bulkDeleteMenuItems).mockResolvedValue({} as never)
    vi.mocked(updateMenuItem).mockClear()

    fireEvent.click(applyButton())
    await waitFor(() =>
      expect(vi.mocked(bulkDeleteMenuItems)).toHaveBeenCalledWith({
        menuSlug: 'today',
        menuItemSlugs: ['today-p-flan'],
      }),
    )
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'menu.deltaClose' }),
      ).toBeInTheDocument(),
    )
    expect(vi.mocked(getSpecificMenu).mock.calls.map((c) => c[0].slug)).toEqual(
      ['today'],
    )
    expect(addMenuItems).not.toHaveBeenCalled()
    expect(updateMenuItem).not.toHaveBeenCalled()
  })

  it('shows a translated error for a known code', async () => {
    vi.mocked(addMenuItems).mockRejectedValue(axiosError(113004))
    renderDialog()
    fireEvent.click(rowBox('today'))
    fireEvent.click(applyButton())
    await waitFor(() =>
      expect(
        within(rowEl('today')).getByText('toast.menuItemIsLocked'),
      ).toBeInTheDocument(),
    )
  })

  it('113006 on a target → same kitchen-area message + link as the per-item dialog; link closes and navigates', async () => {
    navigate.mockReset()
    vi.mocked(addMenuItems).mockRejectedValue(axiosError(113006))
    const onOpenChange = vi.fn()
    renderDialog({ onOpenChange })
    fireEvent.click(rowBox('today'))
    fireEvent.click(applyButton())
    const link = await within(rowEl('today')).findByRole('button', {
      name: 'menu.productMenusOpenChefArea',
    })
    expect(
      within(rowEl('today')).getByText('menu.productMenusChefAreaError'),
    ).toBeInTheDocument()
    fireEvent.click(link)
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(navigate).toHaveBeenCalledWith(ROUTE.STAFF_CHEF_AREA_MANAGEMENT)
  })

  it('cancel button uses "menu.stockEditCancel" like the other menu dialogs', () => {
    renderDialog()
    expect(
      screen.getByRole('button', { name: 'menu.stockEditCancel' }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'menu.cancel' })).toBeNull()
  })

  it('targets with items whose product is null (deleted product): plans, runs and leaves those items untouched', async () => {
    const gone = (slug: string) =>
      ({
        slug,
        product: null,
        defaultStock: null,
        currentStock: null,
        isLocked: false,
      }) as unknown as ReturnType<typeof mi>
    menus.t3.menuItems.push(gone('t3-gone'))
    menus.today.menuItems.unshift(gone('today-gone'))
    const onOpenChange = vi.fn()
    renderDialog({ onOpenChange })
    fireEvent.click(rowBox('t3'))
    fireEvent.click(applyButton())
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(vi.mocked(bulkDeleteMenuItems).mock.calls.map((c) => c[0])).toEqual([
      { menuSlug: 't3', menuItemSlugs: ['t3-p-flan'] },
    ])
    expect(vi.mocked(updateMenuItem).mock.calls.map((c) => c[0].slug)).toEqual([
      't3-p-cold',
    ])
  })

  it('copy-all mode still copies the whole list', async () => {
    renderDialog()
    fireEvent.click(copyCard())
    fireEvent.click(screen.getByRole('button', { name: 'menu.selectAll' }))
    copyMenuItems.mockResolvedValue({})
    fireEvent.click(applyButton())
    await waitFor(() => expect(copyMenuItems).toHaveBeenCalledTimes(4))
    expect(getSpecificMenu).not.toHaveBeenCalled()
    expect(bulkDeleteMenuItems).not.toHaveBeenCalled()
  })

  it('initialTargets in delta mode selects only given targets with an effect', () => {
    renderDialog({ initialTargets: ['t4', 't6'] })
    // t4 đã giống → không tác động → không chọn; t6 có tồn kho cold
    expect(rowBox('t4')).toHaveAttribute('data-state', 'unchecked')
    expect(rowBox('t6')).toHaveAttribute('data-state', 'checked')
    expect(rowBox('t3')).toHaveAttribute('data-state', 'unchecked')
    expect(applyButton().textContent).toContain('1')
  })

  it('initialTargets: switching to copy-all selects the given targets, not every differing row', () => {
    renderDialog({ initialTargets: ['t4', 't6'] })
    fireEvent.click(copyCard())
    expect(rowBox('t4')).toHaveAttribute('data-state', 'checked')
    expect(rowBox('t6')).toHaveAttribute('data-state', 'checked')
    expect(rowBox('t3')).toHaveAttribute('data-state', 'unchecked')
    expect(rowBox('today')).toHaveAttribute('data-state', 'unchecked')
  })
})

describe('delta locale keys', () => {
  const keys = [
    'deltaModeAria',
    'deltaModeDeltaTitle',
    'deltaModeDeltaDescription',
    'deltaModeCopyTitle',
    'deltaModeCopyDescription',
    'deltaNoChanges',
    'deltaChangesTitle',
    'deltaChangeAdd',
    'deltaChangeAddUnlimited',
    'deltaChangeRemove',
    'deltaChangeStock',
    'deltaEffectAdd',
    'deltaEffectRemove',
    'deltaEffectStock',
    'deltaAlreadyApplied',
    'deltaAlreadyNoItem',
    'deltaAlreadyHasItem',
    'deltaCopyHint',
    'deltaCopyHintAction',
    'deltaSkippedStock',
    'deltaSelectAllTemplates',
    'deltaSelectAllDated',
    'deltaNote',
    'deltaResultNothing',
    'deltaClose',
  ]
  it.each([
    ['vi', viMenu],
    ['en', enMenu],
  ])('has all keys (%s)', (_l, json) => {
    for (const k of keys) {
      expect(
        (json.menu as unknown as Record<string, string>)[k],
        k,
      ).toBeTruthy()
    }
  })
  it('uses the spec copy (vi)', () => {
    const m = viMenu.menu as unknown as Record<string, string>
    expect(m.deltaModeDeltaTitle).toBe('Chỉ phần vừa sửa')
    expect(m.deltaModeCopyTitle).toBe('Chép toàn bộ danh sách món')
    expect(m.deltaNoChanges).toBe('Chưa có thay đổi trong lần sửa này')
    expect(m.deltaAlreadyApplied).toBe('Đã đúng như phần vừa sửa')
    expect(m.deltaAlreadyNoItem).toBe('Không có {{name}}')
    expect(m.deltaAlreadyHasItem).toBe('Đã có {{name}}')
    expect(m.deltaCopyHint).toBe('Muốn các thực đơn này giống hệt “{{name}}”?')
    expect(m.deltaCopyHintAction).toBe('Chọn “Chép toàn bộ danh sách món”')
    expect(m.deltaSame).toBeUndefined()
    expect(m.deltaSkippedStock).toBe(
      'Bỏ qua tồn kho {{name}} (đang còn {{current}})',
    )
  })
})
