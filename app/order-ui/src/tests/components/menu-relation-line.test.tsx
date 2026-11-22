import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'

import viMenu from '@/locales/vi/menu.json'
import viCommon from '@/locales/vi/common.json'
import { MenuRelationLine } from '@/app/system/menu-detail-management/components/menu-relation-line'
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

const { useBranchMenusMock } = vi.hoisted(() => ({
  useBranchMenusMock: vi.fn(),
}))
vi.mock('@/hooks', async () => ({
  useBranchMenus: (slug: string | undefined) => useBranchMenusMock(slug),
  // đồng hồ thật (giờ server, múi giờ VN) theo Date đã giả
  useMenuClock: (
    await vi.importActual<typeof import('@/hooks/use-menu-clock')>(
      '@/hooks/use-menu-clock',
    )
  ).useMenuClock,
}))

vi.mock('@/components/app/dialog', () => ({
  ApplyMenuItemsDialog: ({
    open,
    sourceSlug,
    sourceLabel,
    changes,
    initialTargets,
  }: {
    open: boolean
    sourceSlug: string
    sourceLabel: string
    changes?: unknown[]
    initialTargets?: string[]
  }) =>
    open ? (
      <div role="dialog" data-testid="apply-dialog">
        {JSON.stringify({ sourceSlug, sourceLabel, changes, initialTargets })}
      </div>
    ) : null,
}))

const item = (name: string) => ({
  slug: `mi-${name}`,
  product: { slug: `p-${name}`, name },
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

const branchMenus = (
  templates: IMenu[],
  datedMenus: IMenu[],
  over: Record<string, unknown> = {},
) => ({
  templates,
  datedMenus,
  allMenus: [...templates, ...datedMenus],
  isLoading: false,
  isError: false,
  refetch: vi.fn(),
  ...over,
})

const line = () => screen.getByTestId('menu-relation-line')

describe('MenuRelationLine', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    // Thứ bảy 21/11/2026, 10:00
    vi.setSystemTime(new Date(2026, 10, 21, 10, 0, 0))
    navigate.mockReset()
    useBranchMenusMock.mockReset()
  })
  afterEach(() => {
    vi.useRealTimers()
    resetServerClock()
  })

  describe('template', () => {
    const tplMon = template(0, ['A', 'B'])

    it('lists at most 3 upcoming same-weekday days with the right labels', () => {
      useBranchMenusMock.mockReturnValue(
        branchMenus(
          [tplMon],
          [
            dated('2026-11-23', ['A', 'B']), // giống
            dated('2026-11-30', ['A', 'B', 'C']), // khác 1
            // 07/12 chưa có
            dated('2026-12-14', ['A']), // ngoài 3 ngày
            dated('2026-11-24', ['A']), // khác thứ
          ],
        ),
      )
      render(<MenuRelationLine menu={tplMon} canSync />)

      expect(useBranchMenusMock).toHaveBeenCalledWith('b1')
      expect(within(line()).getByText('Các ngày dùng mẫu này:')).toBeInTheDocument()
      const chips = within(line()).getAllByTestId('relation-chip')
      expect(chips.map((c) => c.textContent)).toEqual([
        '23/11 · giống mẫu',
        '30/11 · khác mẫu 1 món',
        '07/12 · chưa tạo — tự tạo 1:00 sáng 07/12',
      ])
      expect(chips.map((c) => c.getAttribute('data-state'))).toEqual([
        'same',
        'diff',
        'pending',
      ])
      expect(screen.queryByText(/14\/12/)).not.toBeInTheDocument()
      // không có nút lấy lại ở trang mẫu
      expect(
        screen.queryByRole('button', { name: 'Lấy lại món theo mẫu' }),
      ).not.toBeInTheDocument()
    })

    it('opens a dated menu on click; a not-yet-created day is not clickable', () => {
      useBranchMenusMock.mockReturnValue(
        branchMenus([tplMon], [dated('2026-11-30', ['A'])]),
      )
      render(<MenuRelationLine menu={tplMon} canSync />)

      expect(within(line()).getAllByRole('button')).toHaveLength(1)
      fireEvent.click(
        within(line()).getByRole('button', { name: /30\/11 · khác mẫu 1 món/ }),
      )
      expect(navigate).toHaveBeenCalledWith(
        `${ROUTE.STAFF_MENU_AND_PRODUCT_MANAGEMENT}/menu-2026-11-30`,
      )
      const pending = within(line()).getByText(
        '23/11 · chưa tạo — tự tạo 1:00 sáng 23/11',
      )
      expect(pending.closest('button')).toBeNull()
    })

    it('uses the current (detail) template items for the comparison', () => {
      useBranchMenusMock.mockReturnValue(
        branchMenus(
          // bản trong danh sách có thể cũ
          [template(0, ['A'])],
          [dated('2026-11-23', ['A', 'B'])],
        ),
      )
      render(<MenuRelationLine menu={tplMon} canSync />)
      expect(
        within(line()).getByRole('button', { name: /23\/11 · giống mẫu/ }),
      ).toBeInTheDocument()
    })

    it('today with no menu after 1:00 → warning wording, not "auto-created at 1:00"', () => {
      const tplSat = template(5, ['A'])
      useBranchMenusMock.mockReturnValue(branchMenus([tplSat], []))
      render(<MenuRelationLine menu={tplSat} canSync />)

      const chips = within(line()).getAllByTestId('relation-chip')
      expect(chips[0]).toHaveTextContent('21/11 · chưa được tạo tự động')
      expect(chips[0]).toHaveAttribute('data-warning', 'true')
      expect(chips[0].closest('button')).toBeNull()
      // ngày sau vẫn câu thường
      expect(chips[1]).toHaveTextContent(
        '28/11 · chưa tạo — tự tạo 1:00 sáng 28/11',
      )
      expect(chips[1]).not.toHaveAttribute('data-warning')
    })

    it("the template's own date → self chip, not clickable; dated menu on that date wins", () => {
      // mẫu T7 mang ngày hôm nay 21/11 — BE dùng chính mẫu cho ngày đó
      const ownSat = { ...template(5, ['A']), date: '2026-11-21' } as IMenu
      useBranchMenusMock.mockReturnValue(branchMenus([ownSat], []))
      const { unmount } = render(<MenuRelationLine menu={ownSat} canSync />)

      const chips = within(line()).getAllByTestId('relation-chip')
      expect(chips[0]).toHaveTextContent(/^21\/11 · dùng chính mẫu này$/)
      expect(chips[0]).toHaveAttribute('data-state', 'template')
      // chấm vòng rỗng, khác chấm cam "khác mẫu"
      const dot = chips[0].querySelector('[data-dot]')!
      expect(dot).toHaveAttribute('data-dot', 'template')
      expect(dot.className).toMatch(/\bborder-2\b/)
      expect(dot.className).toMatch(/\bborder-primary\b/)
      expect(dot.className).toMatch(/\bbg-transparent\b/)
      expect(dot.className).not.toMatch(/\bbg-primary\b/)
      expect(chips[0]).not.toHaveAttribute('data-warning')
      expect(chips[0].closest('button')).toBeNull()
      expect(within(line()).queryByRole('button')).not.toBeInTheDocument()
      expect(chips[1]).toHaveTextContent(
        '28/11 · chưa tạo — tự tạo 1:00 sáng 28/11',
      )
      unmount()

      useBranchMenusMock.mockReturnValue(
        branchMenus([ownSat], [dated('2026-11-21', ['A'])]),
      )
      render(<MenuRelationLine menu={ownSat} canSync />)
      expect(
        within(line()).getByRole('button', { name: /21\/11 · giống mẫu/ }),
      ).toBeInTheDocument()
    })

    it('a dated menu with deleted-product items is "diff", not "giống mẫu"', () => {
      const withDeleted = {
        ...dated('2026-11-23', ['A', 'B']),
        menuItems: [
          ...dated('2026-11-23', ['A', 'B']).menuItems,
          { slug: 'mi-gone', product: null },
        ],
      } as unknown as IMenu
      useBranchMenusMock.mockReturnValue(branchMenus([tplMon], [withDeleted]))
      render(<MenuRelationLine menu={tplMon} canSync />)
      const chip = within(line()).getAllByTestId('relation-chip')[0]
      expect(chip).toHaveAttribute('data-state', 'diff')
      expect(chip).toHaveTextContent('23/11 · khác mẫu 1 món')
      expect(chip.querySelector('[data-dot]')).toHaveAttribute('data-dot', 'diff')
    })

    it('uses server time (VN), not the device clock, for today', () => {
      // máy 21/11 10:00; server đã sang thứ hai 23/11
      recordServerTime(new Date(2026, 10, 23, 10, 0, 0).toISOString(), Date.now())
      useBranchMenusMock.mockReturnValue(branchMenus([tplMon], []))
      render(<MenuRelationLine menu={tplMon} canSync />)
      const chips = within(line()).getAllByTestId('relation-chip')
      // hôm nay (theo server) là ngày của mẫu, đã qua 1:00 → cảnh báo
      expect(chips[0]).toHaveTextContent('23/11 · chưa được tạo tự động')
      expect(chips[0]).toHaveAttribute('data-warning', 'true')
    })

    it('today with no menu before 1:00 → spec wording', () => {
      vi.setSystemTime(new Date(2026, 10, 21, 0, 30, 0))
      const tplSat = template(5, ['A'])
      useBranchMenusMock.mockReturnValue(branchMenus([tplSat], []))
      render(<MenuRelationLine menu={tplSat} canSync />)

      const chips = within(line()).getAllByTestId('relation-chip')
      expect(chips[0]).toHaveTextContent(
        '21/11 · chưa tạo — tự tạo 1:00 sáng 21/11',
      )
      expect(chips[0]).not.toHaveAttribute('data-warning')
    })
  })

  describe('dated', () => {
    const tplMon = template(0, ['A', 'B'])

    it('same as template → "giống mẫu" opens the template, no reapply button', () => {
      useBranchMenusMock.mockReturnValue(branchMenus([tplMon], []))
      render(
        <MenuRelationLine menu={dated('2026-11-23', ['B', 'A'])} canSync />,
      )

      expect(within(line()).getByText('So với mẫu Thứ hai:')).toBeInTheDocument()
      const chip = within(line()).getByRole('button', { name: /giống mẫu/ })
      expect(chip).toHaveAttribute('data-state', 'same')
      fireEvent.click(chip)
      expect(navigate).toHaveBeenCalledWith(
        `${ROUTE.STAFF_MENU_AND_PRODUCT_MANAGEMENT}/tpl-0`,
      )
      expect(
        screen.queryByRole('button', { name: 'Lấy lại món theo mẫu' }),
      ).not.toBeInTheDocument()
    })

    it('different → count + up to 3 names per kind with "+n"', () => {
      useBranchMenusMock.mockReturnValue(
        branchMenus([template(0, ['A', 'B', 'C', 'D', 'E'])], []),
      )
      render(
        <MenuRelationLine
          menu={dated('2026-11-23', ['E', 'F', 'G', 'H', 'I', 'J'])}
          canSync
        />,
      )

      const chip = within(line()).getByTestId('relation-chip')
      expect(chip).toHaveAttribute('data-state', 'diff')
      expect(chip).toHaveTextContent(
        'khác 9 món · thêm F, G, H +2, bỏ A, B, C +1',
      )
      fireEvent.click(chip)
      expect(navigate).toHaveBeenCalledWith(
        `${ROUTE.STAFF_MENU_AND_PRODUCT_MANAGEMENT}/tpl-0`,
      )
    })

    it('deleted-product items → "diff" with a deleted-items segment after the names', () => {
      useBranchMenusMock.mockReturnValue(branchMenus([tplMon], []))
      const withDeleted = (names: string[], deleted: number) =>
        ({
          ...dated('2026-11-23', names),
          menuItems: [
            ...dated('2026-11-23', names).menuItems,
            ...Array.from({ length: deleted }, (_, i) => ({
              slug: `mi-gone-${i}`,
              product: null,
            })),
          ],
        }) as unknown as IMenu
      const { unmount } = render(
        <MenuRelationLine menu={withDeleted(['A', 'B'], 2)} canSync />,
      )
      const chip = within(line()).getByTestId('relation-chip')
      expect(chip).toHaveAttribute('data-state', 'diff')
      expect(chip).toHaveTextContent(/^khác 2 món · 2 món đã xoá sản phẩm$/)
      // còn khác → nút lấy lại hiện
      expect(
        within(line()).getByRole('button', { name: 'Lấy lại món theo mẫu' }),
      ).toBeInTheDocument()
      unmount()

      render(<MenuRelationLine menu={withDeleted(['A', 'C'], 1)} canSync />)
      expect(within(line()).getByTestId('relation-chip')).toHaveTextContent(
        /^khác 3 món · thêm C, bỏ B, 1 món đã xoá sản phẩm$/,
      )
    })

    it('deleted-product items in the template are ignored', () => {
      const tplWithDeleted = {
        ...tplMon,
        menuItems: [...tplMon.menuItems, { slug: 'mi-gone', product: null }],
      } as unknown as IMenu
      useBranchMenusMock.mockReturnValue(branchMenus([tplWithDeleted], []))
      render(<MenuRelationLine menu={dated('2026-11-23', ['A', 'B'])} canSync />)
      expect(within(line()).getByTestId('relation-chip')).toHaveAttribute(
        'data-state',
        'same',
      )
    })

    it('only added / only removed → just that part', () => {
      useBranchMenusMock.mockReturnValue(branchMenus([tplMon], []))
      const { unmount } = render(
        <MenuRelationLine menu={dated('2026-11-23', ['A', 'B', 'C'])} canSync />,
      )
      expect(within(line()).getByTestId('relation-chip')).toHaveTextContent(
        /^khác 1 món · thêm C$/,
      )
      unmount()
      render(<MenuRelationLine menu={dated('2026-11-23', ['A'])} canSync />)
      expect(within(line()).getByTestId('relation-chip')).toHaveTextContent(
        /^khác 1 món · bỏ B$/,
      )
    })

    it('different + future + permission → "Lấy lại món theo mẫu" opens apply dialog from the template', () => {
      useBranchMenusMock.mockReturnValue(branchMenus([tplMon], []))
      const menu = dated('2026-11-23', ['A'])
      render(<MenuRelationLine menu={menu} canSync />)

      expect(screen.queryByTestId('apply-dialog')).not.toBeInTheDocument()
      fireEvent.click(
        within(line()).getByRole('button', { name: 'Lấy lại món theo mẫu' }),
      )
      const dialog = screen.getByTestId('apply-dialog')
      expect(JSON.parse(dialog.textContent!)).toEqual({
        sourceSlug: 'tpl-0',
        sourceLabel: 'Thứ hai',
        initialTargets: ['menu-2026-11-23'],
      })
    })

    it('different + today → reapply button shown', () => {
      const tplSat = template(5, ['A'])
      useBranchMenusMock.mockReturnValue(branchMenus([tplSat], []))
      render(<MenuRelationLine menu={dated('2026-11-21', ['B'])} canSync />)
      expect(
        within(line()).getByRole('button', { name: 'Lấy lại món theo mẫu' }),
      ).toBeInTheDocument()
    })

    it('different + past date → no reapply button (Review Focus 3)', () => {
      const tplFri = template(4, ['A'])
      useBranchMenusMock.mockReturnValue(branchMenus([tplFri], []))
      render(<MenuRelationLine menu={dated('2026-11-20', ['B'])} canSync />)

      expect(within(line()).getByTestId('relation-chip')).toHaveAttribute(
        'data-state',
        'diff',
      )
      expect(
        screen.queryByRole('button', { name: 'Lấy lại món theo mẫu' }),
      ).not.toBeInTheDocument()
    })

    it('different without permission → no reapply button', () => {
      useBranchMenusMock.mockReturnValue(branchMenus([tplMon], []))
      render(
        <MenuRelationLine menu={dated('2026-11-23', ['A'])} canSync={false} />,
      )
      expect(within(line()).getByTestId('relation-chip')).toHaveAttribute(
        'data-state',
        'diff',
      )
      expect(
        screen.queryByRole('button', { name: 'Lấy lại món theo mẫu' }),
      ).not.toBeInTheDocument()
    })

    it('no template for that weekday → "Thứ x chưa có thực đơn mẫu"', () => {
      useBranchMenusMock.mockReturnValue(branchMenus([tplMon], []))
      render(<MenuRelationLine menu={dated('2026-11-22', ['A'])} canSync />)

      expect(line()).toHaveTextContent('Chủ nhật chưa có thực đơn mẫu')
      expect(within(line()).queryByRole('button')).not.toBeInTheDocument()
      expect(screen.queryByText(/So với mẫu/)).not.toBeInTheDocument()
    })
  })

  describe('hidden', () => {
    it('while branch menus load', () => {
      useBranchMenusMock.mockReturnValue(
        branchMenus([], [], { isLoading: true }),
      )
      render(<MenuRelationLine menu={dated('2026-11-23', ['A'])} canSync />)
      expect(screen.queryByTestId('menu-relation-line')).not.toBeInTheDocument()
    })

    it('when branch menus fail (no error row here)', () => {
      useBranchMenusMock.mockReturnValue(
        branchMenus([], [], { isError: true }),
      )
      render(<MenuRelationLine menu={dated('2026-11-23', ['A'])} canSync />)
      expect(screen.queryByTestId('menu-relation-line')).not.toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('when the menu has no branch', () => {
      useBranchMenusMock.mockReturnValue(branchMenus([], []))
      const menu = { ...dated('2026-11-23', ['A']), branch: undefined }
      render(
        <MenuRelationLine menu={menu as unknown as IMenu} canSync />,
      )
      expect(useBranchMenusMock).toHaveBeenCalledWith(undefined)
      expect(screen.queryByTestId('menu-relation-line')).not.toBeInTheDocument()
    })
  })
})
