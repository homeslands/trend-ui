import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen, fireEvent, within, waitFor } from '@testing-library/react'
import { AxiosError, AxiosHeaders } from 'axios'

import { MenuDetailView } from '@/app/system/menu-detail-management/menu-detail-view'

// t giả: nối các giá trị nội suy (trừ ns) để kiểm tra tham số
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => {
      const vals = opts
        ? Object.entries(opts)
            .filter(([k]) => k !== 'ns')
            .map(([, v]) => String(v))
        : []
      return vals.length ? `${key}(${vals.join('|')})` : key
    },
  }),
}))

const {
  mutationState,
  menuItems,
  invalidateQueries,
  catalogs,
  useSpecificMenu,
  updateMenuItemApi,
  showToastMock,
  bulkLockApi,
  authorities,
} = vi.hoisted(() => ({
  mutationState: vi.fn(),
  menuItems: vi.fn(),
  invalidateQueries: vi.fn(),
  catalogs: vi.fn(),
  useSpecificMenu: vi.fn(),
  updateMenuItemApi: vi.fn(),
  showToastMock: vi.fn(),
  bulkLockApi: vi.fn(),
  // quyền con của tài khoản (mặc định có cả khoá nhiều + xoá nhiều)
  authorities: { codes: new Set(['BULK_LOCK_MENU_ITEM', 'BULK_DELETE_MENU_ITEM']) },
}))

vi.mock('@/api', () => ({
  updateMenuItem: (...args: unknown[]) => updateMenuItemApi(...args),
}))

vi.mock('@/utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils')>()),
  showToast: (...args: unknown[]) => showToastMock(...args),
}))

vi.mock('@tanstack/react-query', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@tanstack/react-query')>()
  return {
    ...actual,
    useMutationState: () => mutationState(),
    useQueryClient: () => ({ invalidateQueries }),
  }
})

const isLoadingMenu = vi.fn(() => false)

vi.mock('@/hooks', () => ({
  MENU_ITEM_MUTATION_KEY: ['menu-item-mutation'],
  // catalogs() trả undefined = danh mục chưa tải xong
  useCatalogs: () => {
    const result = catalogs()
    return { data: result === undefined ? undefined : { result } }
  },
  useMenuSyncTargets: () => ({ differentCount: 2 }),
  useHasAuthority: (code: string) => authorities.codes.has(code),
  useBulkLockMenuItems: () => ({
    mutateAsync: (req: unknown) => bulkLockApi(req),
  }),
  useSpecificMenu: (...args: unknown[]) => {
    useSpecificMenu(...args)
    const loading = isLoadingMenu()
    return {
      data: loading ? undefined : { result: { items: menuItems() } },
      isLoading: loading,
      refetch: vi.fn(),
      error: null,
    }
  },
}))

vi.mock('@/stores', () => ({
  useUserStore: () => ({ userInfo: { slug: 'u1', role: { name: 'MANAGER' } } }),
}))

vi.mock('@/app/system/menu-detail-management/components', () => ({
  MenuItemRow: ({
    item,
    onChanged,
    selectable,
    selected,
    onSelectedChange,
  }: {
    // product null = sản phẩm đã xoá (dữ liệu cũ)
    item: { slug: string; product: { name: string } | null }
    onChanged: () => void
    selectable?: boolean
    selected?: boolean
    onSelectedChange?: (v: boolean) => void
  }) => (
    <div
      data-testid="menu-item-row"
      data-selectable={selectable ? 'true' : undefined}
    >
      {item.product ? item.product.name : `deleted:${item.slug}`}
      <button
        type="button"
        data-testid={`changed-${item.slug}`}
        onClick={onChanged}
        hidden
      />
      {selectable && (
        <button
          type="button"
          role="checkbox"
          aria-checked={!!selected}
          aria-label={`select ${item.product ? item.product.name : `deleted:${item.slug}`}`}
          onClick={() => onSelectedChange?.(!selected)}
        />
      )}
    </div>
  ),
  MenuSyncBanner: () => <div data-testid="sync-banner" />,
  MenuRelationLine: ({
    menu,
    canSync,
  }: {
    menu: { slug: string }
    canSync: boolean
  }) => (
    <div
      data-testid="relation-line"
      data-menu={menu.slug}
      data-can-sync={String(canSync)}
    />
  ),
}))

vi.mock('@/components/app/dialog', () => ({
  // giả lập dialog xoá nhiều: liệt kê tên, nút báo xong hết / lỗi món đầu
  BulkDeleteMenuItemsDialog: ({
    open,
    menuSlug,
    items,
    onOpenChange,
    onFinished,
  }: {
    open: boolean
    menuSlug: string
    items: { slug: string; name: string }[]
    onOpenChange: (v: boolean) => void
    onFinished: (r: { deleted: string[]; failed: string[] }) => void
  }) =>
    open ? (
      <div role="dialog" data-testid="bulk-dialog" data-menu-slug={menuSlug}>
        <span data-testid="bulk-names">
          {items.map((i) => i.name).join(',')}
        </span>
        <button
          type="button"
          onClick={() => {
            onFinished({ deleted: items.map((i) => i.slug), failed: [] })
            onOpenChange(false)
          }}
        >
          finish-all
        </button>
        <button
          type="button"
          onClick={() => {
            const [first, ...rest] = items
            onFinished({
              deleted: rest.map((i) => i.slug),
              failed: [first.slug],
            })
            onOpenChange(false)
          }}
        >
          finish-first-failed
        </button>
      </div>
    ) : null,
  ApplyMenuItemsDialog: ({
    sourceLabel,
    changes,
    onApplied,
  }: {
    sourceLabel: string
    changes?: { id: string }[]
    onApplied?: () => void
  }) => (
    <div
      data-testid="apply-dialog"
      data-changes={(changes ?? []).map((c) => c.id).join(',')}
    >
      {sourceLabel}
      <button
        type="button"
        data-testid="apply-done"
        onClick={() => onApplied?.()}
        hidden
      />
    </div>
  ),
  AddMenuItemsDialog: ({
    onAdded,
    existingProductSlugs,
  }: {
    onAdded: () => void
    existingProductSlugs?: string[]
  }) => (
    <button
      type="button"
      data-testid="add-items"
      data-existing={(existingProductSlugs ?? []).join(',')}
      onClick={onAdded}
    >
      menu.addMenuItem
    </button>
  ),
}))

let seq = 0
const item = (name: string, over: Record<string, unknown> = {}) => {
  const {
    catalog = 'c1',
    isLimit = false,
    ...rest
  } = over as {
    catalog?: string | null
    isLimit?: boolean
  }
  seq += 1
  return {
    slug: `mi-${seq}`,
    currentStock: null,
    defaultStock: null,
    isLocked: false,
    product: {
      slug: `p-${seq}`,
      name,
      isLimit,
      catalog: catalog ? { slug: catalog } : null,
    },
    ...rest,
  }
}

const menu = (over = {}) => ({
  slug: 'm1',
  date: '2026-11-23', // Thứ 2
  dayIndex: null,
  isTemplate: false,
  branch: { slug: 'b1', name: 'Chi nhánh Quận 1' },
  menuItems: [] as unknown[],
  ...over,
})

const renderView = (variant: 'manage' | 'today' = 'manage') =>
  render(
    <MenuDetailView
      query={
        variant === 'today'
          ? { date: '2026-11-22', branch: 'b1' }
          : { slug: 'm1' }
      }
      variant={variant}
    />,
  )

const rowNames = () =>
  screen.queryAllByTestId('menu-item-row').map((el) => el.textContent)

describe('MenuDetailView', () => {
  beforeEach(() => {
    mutationState.mockReset()
    mutationState.mockReturnValue([])
    invalidateQueries.mockReset()
    useSpecificMenu.mockReset()
    catalogs.mockReturnValue([
      { slug: 'c1', name: 'Đồ uống' },
      { slug: 'c2', name: 'Bánh ngọt' },
    ])
    menuItems.mockReturnValue([menu()])
  })

  it('keeps the sync banner after the edit mutation is garbage-collected', () => {
    mutationState.mockReturnValue([Date.now() + 1000])
    const { rerender } = renderView()
    expect(screen.getByTestId('sync-banner')).toBeInTheDocument()

    // mutation bị gc (sau gcTime) → useMutationState trả rỗng
    mutationState.mockReturnValue([])
    rerender(<MenuDetailView query={{ slug: 'm1' }} variant="manage" />)
    expect(screen.getByTestId('sync-banner')).toBeInTheDocument()
  })

  it("stays hidden after applying even when the dialog's own key-tagged mutations are reported late; a later edit shows it again", () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1000)
    try {
      mutationState.mockReturnValue([2000])
      const { rerender } = renderView()
      // phần tử mới mỗi lần: cùng một phần tử thì React bỏ qua render lại
      const view = () => (
        <MenuDetailView query={{ slug: 'm1' }} variant="manage" />
      )
      expect(screen.getByTestId('sync-banner')).toBeInTheDocument()

      // dialog gửi mutation (cùng MENU_ITEM_MUTATION_KEY) lúc 3000, xong → onApplied lúc 3500
      now.mockReturnValue(3500)
      fireEvent.click(screen.getByTestId('apply-done'))
      expect(screen.queryByTestId('sync-banner')).not.toBeInTheDocument()
      // thông báo thành công của mutation đó tới useMutationState sau onApplied
      mutationState.mockReturnValue([2000, 3000])
      rerender(view())
      expect(screen.queryByTestId('sync-banner')).not.toBeInTheDocument()

      // người dùng sửa món tiếp → hiện lại
      mutationState.mockReturnValue([2000, 3000, 4000])
      rerender(view())
      expect(screen.getByTestId('sync-banner')).toBeInTheDocument()
    } finally {
      now.mockRestore()
    }
  })

  it('labels a legacy template (dayIndex null) by the weekday of its date', () => {
    menuItems.mockReturnValue([menu({ isTemplate: true, dayIndex: null })])
    renderView()
    expect(screen.getByTestId('apply-dialog').textContent).toBe('dayOfWeek.0')
  })

  describe('header', () => {
    it('titles a dated menu by weekday + date and shows the branch name', () => {
      renderView()
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
        'menu.detailTitleDated(dayOfWeek.0|23/11/2026)',
      )
      expect(screen.getByText('Chi nhánh Quận 1')).toBeInTheDocument()
    })

    it('titles a template menu by its weekday', () => {
      menuItems.mockReturnValue([menu({ isTemplate: true, dayIndex: 2 })])
      renderView()
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
        'menu.detailTitleTemplate(dayOfWeek.2)',
      )
    })

    it('keeps the "today menu" title for the today variant', () => {
      menuItems.mockReturnValue([menu({ date: '2026-11-22' })])
      renderView('today')
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
        'menu.todayMenuTitle - 22/11/2026',
      )
    })

    it('shows low / locked stats only when > 0', () => {
      menuItems.mockReturnValue([
        menu({
          menuItems: [
            item('A'),
            item('B', { isLimit: true, defaultStock: 20, currentStock: 10 }),
          ],
        }),
      ])
      const { unmount } = renderView()
      expect(screen.getByText('menu.detailItemCount(2)')).toBeInTheDocument()
      expect(screen.getByText('menu.detailLimitedCount(1)')).toBeInTheDocument()
      expect(screen.queryByText(/menu\.detailLowCount/)).not.toBeInTheDocument()
      expect(
        screen.queryByText(/menu\.detailLockedCount/),
      ).not.toBeInTheDocument()
      unmount()

      menuItems.mockReturnValue([
        menu({
          menuItems: [
            item('A', { isLocked: true }),
            item('B', { isLimit: true, defaultStock: 20, currentStock: 0 }),
          ],
        }),
      ])
      renderView()
      expect(screen.getByText('menu.detailLowCount(1)')).toBeInTheDocument()
      expect(screen.getByText('menu.detailLockedCount(1)')).toBeInTheDocument()
    })

    it('puts "Add items" and "Apply to other menus" in the header, not fixed', () => {
      renderView()
      const header = screen
        .getByRole('heading', { level: 1 })
        .closest('section')!
      const add = within(header).getByTestId('add-items')
      expect(add.closest('.fixed')).toBeNull()
      expect(
        within(header).getByRole('button', { name: 'menu.applyToOtherMenus' }),
      ).toBeInTheDocument()
    })

    it('shows the template ↔ dated relation line inside the header card', () => {
      renderView()
      const header = screen
        .getByRole('heading', { level: 1 })
        .closest('section')!
      const relation = within(header).getByTestId('relation-line')
      expect(relation).toHaveAttribute('data-menu', 'm1')
      expect(relation).toHaveAttribute('data-can-sync', 'true')
    })

    it('shows the relation line on the today page too', () => {
      menuItems.mockReturnValue([menu({ date: '2026-11-22' })])
      renderView('today')
      const header = screen
        .getByRole('heading', { level: 1 })
        .closest('section')!
      expect(within(header).getByTestId('relation-line')).toBeInTheDocument()
    })

    it('refreshes the detail query after items are added', () => {
      renderView()
      fireEvent.click(screen.getByTestId('add-items'))
      expect(invalidateQueries).toHaveBeenCalledWith({
        queryKey: ['specific-menu'],
      })
    })

    // dòng "So với mẫu", dialog áp dụng, xem theo tuần đọc món của các thực đơn từ ['menus']
    it('also refreshes the branch menus cache (menus) and infinite lists after a change', () => {
      renderView()
      fireEvent.click(screen.getByTestId('add-items'))
      expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['menus'] })
      expect(invalidateQueries).toHaveBeenCalledWith({
        queryKey: ['specific-menu-infinite'],
      })
    })
  })

  it('shows the menu detail skeleton (not the product one) while the menu loads', () => {
    isLoadingMenu.mockReturnValueOnce(true)
    renderView()
    const skeleton = screen.getByTestId('menu-detail-skeleton')
    expect(skeleton).toHaveAttribute('role', 'status')
    expect(skeleton).toHaveAttribute('aria-busy', 'true')
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument()
  })

  describe('query', () => {
    it('manage: loads every item at once (hasPaging: false), default error handling', () => {
      renderView()
      expect(useSpecificMenu).toHaveBeenLastCalledWith(
        { slug: 'm1', hasPaging: false },
        true,
        undefined,
      )
    })

    it('today: no global toast, no retry when there is no menu today (117002)', () => {
      renderView('today')
      const [query, enabled, options] = useSpecificMenu.mock.lastCall as [
        unknown,
        boolean,
        { meta: unknown; retry: (n: number, err: unknown) => boolean },
      ]
      expect(query).toEqual({
        date: '2026-11-22',
        branch: 'b1',
        hasPaging: false,
      })
      expect(enabled).toBe(true)
      expect(options.meta).toEqual({ ignoreGlobalError: true })

      const apiError = (statusCode: number) =>
        new AxiosError('x', 'ERR', undefined, undefined, {
          status: 400,
          statusText: '',
          headers: {},
          config: { headers: new AxiosHeaders() },
          data: { statusCode, message: 'x' },
        })
      expect(options.retry(0, apiError(117002))).toBe(false)
      expect(options.retry(0, apiError(500))).toBe(true)
      expect(options.retry(3, apiError(500))).toBe(false)
    })
  })

  it('passes the product slugs already in the menu to the add dialog', () => {
    menuItems.mockReturnValue([
      menu({ menuItems: [item('A'), item('B', { isLocked: true })] }),
    ])
    renderView()
    const slugs = screen.getByTestId('add-items').getAttribute('data-existing')
    expect(slugs?.split(',')).toHaveLength(2)
    expect(slugs).toMatch(/^p-\d+,p-\d+$/)
  })

  it("refreshes the detail query after a row's onChanged (edit / lock / delete)", () => {
    menuItems.mockReturnValue([menu({ menuItems: [item('A')] })])
    renderView()
    const row = screen.getByTestId('menu-item-row')
    fireEvent.click(within(row).getByTestId(/^changed-/))
    expect(invalidateQueries).toHaveBeenCalledWith({
      queryKey: ['specific-menu'],
    })
  })

  it('does not put every item into "Other" while catalogs are still loading', () => {
    catalogs.mockReturnValue(undefined)
    menuItems.mockReturnValue([
      menu({
        menuItems: [item('Cà phê sữa'), item('Bánh flan', { catalog: 'c2' })],
      }),
    ])
    renderView()
    expect(screen.queryByText('menu.detailGroupOther')).not.toBeInTheDocument()
    expect(screen.queryAllByRole('heading', { level: 2 })).toHaveLength(0)
    expect(rowNames()).toEqual(['Cà phê sữa', 'Bánh flan'])
  })

  describe('search, filters and groups', () => {
    beforeEach(() => {
      menuItems.mockReturnValue([
        menu({
          menuItems: [
            item('Cà phê sữa'),
            item('Bánh flan', { catalog: 'c2', isLocked: true }),
            item('Cold brew', {
              isLimit: true,
              defaultStock: 30,
              currentStock: 5,
            }),
            item('Món lạ', { catalog: 'gone' }),
            item('Món trống', { catalog: null }),
          ],
        }),
      ])
    })

    it('groups by catalog order with an "Other" group last', () => {
      renderView()
      const headings = screen
        .getAllByRole('heading', { level: 2 })
        .map((h) => h.textContent)
      expect(headings).toEqual([
        'Đồ uốngmenu.detailGroupCount(2)',
        'Bánh ngọtmenu.detailGroupCount(1)',
        'menu.detailGroupOthermenu.detailGroupCount(2)',
      ])
      expect(rowNames()).toEqual([
        'Cà phê sữa',
        'Cold brew',
        'Bánh flan',
        'Món lạ',
        'Món trống',
      ])
    })

    it('shows counts on filter chips and filters by chip', () => {
      renderView()
      const chip = (label: string) =>
        screen.getByRole('button', { name: new RegExp(`^${label}`) })
      expect(chip('menu.detailFilterAll').textContent).toBe(
        'menu.detailFilterAll5',
      )
      expect(chip('menu.detailFilterLow').textContent).toBe(
        'menu.detailFilterLow1',
      )
      expect(chip('menu.detailFilterLimited').textContent).toBe(
        'menu.detailFilterLimited1',
      )
      expect(chip('menu.detailFilterLocked').textContent).toBe(
        'menu.detailFilterLocked1',
      )

      fireEvent.click(chip('menu.detailFilterLocked'))
      expect(chip('menu.detailFilterLocked')).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      expect(rowNames()).toEqual(['Bánh flan'])

      fireEvent.click(chip('menu.detailFilterLow'))
      expect(rowNames()).toEqual(['Cold brew'])
    })

    it('searches by name ignoring case and accents', () => {
      renderView()
      fireEvent.change(
        screen.getByPlaceholderText('menu.detailSearchPlaceholder'),
        {
          target: { value: 'CA PHE' },
        },
      )
      expect(rowNames()).toEqual(['Cà phê sữa'])
    })

    it('shows the no-match state when nothing matches', () => {
      renderView()
      fireEvent.change(
        screen.getByPlaceholderText('menu.detailSearchPlaceholder'),
        {
          target: { value: 'zzz' },
        },
      )
      expect(rowNames()).toEqual([])
      expect(screen.getByText('menu.detailNoMatch')).toBeInTheDocument()
    })
  })

  describe('multi-select mode', () => {
    // slug món theo tên (slug sinh tuần tự nên lấy lại từ dữ liệu vừa dựng)
    let slugOf: Record<string, string> = {}
    const setup = () => {
      const items = [
        item('Cà phê sữa'),
        item('Bánh flan', { catalog: 'c2', isLocked: true }),
        item('Cold brew', {
          isLimit: true,
          defaultStock: 30,
          currentStock: 5,
        }),
      ]
      slugOf = Object.fromEntries(items.map((i) => [i.product.name, i.slug]))
      menuItems.mockReturnValue([menu({ menuItems: items })])
      return renderView()
    }
    const toggle = () =>
      screen.getByRole('button', { name: 'menu.bulkSelectMode' })
    const bar = () =>
      screen.getByRole('region', { name: 'menu.bulkSelectMode' })
    const rowBox = (name: string) =>
      screen.getByRole('checkbox', { name: `select ${name}` })
    const groupBox = (name: string) =>
      screen.getByRole('checkbox', {
        name: `menu.bulkSelectGroupAria(${name})`,
      })
    const deleteBtn = () =>
      within(bar()).getByRole('button', { name: /^menu\.bulkDeleteButton/ })

    const lockBtn = () =>
      within(bar()).getByRole('button', { name: /^menu\.bulkLockButton/ })
    const unlockBtn = () =>
      within(bar()).getByRole('button', { name: /^menu\.bulkUnlockButton/ })

    it('lock / unlock buttons count only the items they would change, disabled at 0', () => {
      setup()
      fireEvent.click(toggle())
      expect(lockBtn()).toHaveTextContent('menu.bulkLockButton(0)')
      expect(lockBtn()).toBeDisabled()
      expect(unlockBtn()).toBeDisabled()
      fireEvent.click(rowBox('Cà phê sữa'))
      fireEvent.click(rowBox('Bánh flan'))
      fireEvent.click(rowBox('Cold brew'))
      expect(lockBtn()).toHaveTextContent('menu.bulkLockButton(2)')
      expect(unlockBtn()).toHaveTextContent('menu.bulkUnlockButton(1)')
      expect(lockBtn()).toBeEnabled()
      expect(unlockBtn()).toBeEnabled()
    })

    it('"Khoá" sends one bulk request with the on-sale selected items, toasts, refreshes and leaves selection mode', async () => {
      bulkLockApi.mockReset().mockResolvedValue({ result: [] })
      showToastMock.mockReset()
      invalidateQueries.mockReset()
      setup()
      fireEvent.click(toggle())
      fireEvent.click(rowBox('Cà phê sữa'))
      fireEvent.click(rowBox('Bánh flan'))
      fireEvent.click(rowBox('Cold brew'))
      fireEvent.click(lockBtn())

      await waitFor(() =>
        expect(
          screen.queryByRole('region', { name: 'menu.bulkSelectMode' }),
        ).not.toBeInTheDocument(),
      )
      expect(bulkLockApi).toHaveBeenCalledTimes(1)
      expect(bulkLockApi).toHaveBeenCalledWith({
        menuSlug: 'm1',
        // món đang khoá (Bánh flan) không gửi
        menuItemSlugs: [slugOf['Cà phê sữa'], slugOf['Cold brew']],
        isLocked: true,
      })
      expect(updateMenuItemApi).not.toHaveBeenCalled()
      expect(showToastMock).toHaveBeenCalledWith('menu.bulkLockDone(2)')
      expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['menus'] })
    })

    it('shows "Đang khoá N món…" on the button while the request runs', async () => {
      let resolve!: () => void
      bulkLockApi.mockReset().mockReturnValue(
        new Promise<void>((r) => {
          resolve = r
        }),
      )
      setup()
      fireEvent.click(toggle())
      fireEvent.click(rowBox('Cà phê sữa'))
      fireEvent.click(rowBox('Cold brew'))
      fireEvent.click(lockBtn())

      const busy = await within(bar()).findByRole('button', {
        name: 'menu.bulkLockRunning(2)',
      })
      expect(busy).toBeDisabled()
      expect(busy).toHaveAttribute('aria-busy', 'true')
      expect(deleteBtn()).toBeDisabled()
      await act(async () => resolve())
    })

    it('"Mở bán" failing keeps selection mode and the whole selection (BE changes nothing), and refreshes', async () => {
      bulkLockApi.mockReset().mockRejectedValue(new Error('x'))
      showToastMock.mockReset()
      invalidateQueries.mockReset()
      setup()
      fireEvent.click(toggle())
      fireEvent.click(rowBox('Bánh flan'))
      fireEvent.click(rowBox('Cà phê sữa'))
      fireEvent.click(unlockBtn())

      await waitFor(() =>
        expect(invalidateQueries).toHaveBeenCalledWith({
          queryKey: ['specific-menu'],
        }),
      )
      expect(bulkLockApi).toHaveBeenCalledWith({
        menuSlug: 'm1',
        menuItemSlugs: [slugOf['Bánh flan']],
        isLocked: false,
      })
      // lỗi đã có toast chung (MutationCache); không có toast thành công / một phần
      expect(showToastMock).not.toHaveBeenCalled()
      expect(bar()).toBeInTheDocument()
      expect(rowBox('Bánh flan')).toBeChecked()
      expect(rowBox('Cà phê sữa')).toBeChecked()
      expect(unlockBtn()).toBeEnabled()
    })

    describe('authorities', () => {
      const ALL = ['BULK_LOCK_MENU_ITEM', 'BULK_DELETE_MENU_ITEM']
      afterEach(() => {
        authorities.codes = new Set(ALL)
      })

      it('without BULK_LOCK_MENU_ITEM: no lock / unlock buttons, delete still there', () => {
        authorities.codes = new Set(['BULK_DELETE_MENU_ITEM'])
        setup()
        fireEvent.click(toggle())
        expect(
          within(bar()).queryByRole('button', { name: /^menu\.bulkLockButton/ }),
        ).not.toBeInTheDocument()
        expect(
          within(bar()).queryByRole('button', { name: /^menu\.bulkUnlockButton/ }),
        ).not.toBeInTheDocument()
        expect(deleteBtn()).toBeInTheDocument()
      })

      it('without BULK_DELETE_MENU_ITEM: no delete button, lock / unlock still there', () => {
        authorities.codes = new Set(['BULK_LOCK_MENU_ITEM'])
        setup()
        fireEvent.click(toggle())
        expect(
          within(bar()).queryByRole('button', { name: /^menu\.bulkDeleteButton/ }),
        ).not.toBeInTheDocument()
        expect(lockBtn()).toBeInTheDocument()
      })

      it('with neither: no "Chọn nhiều" toggle at all', () => {
        authorities.codes = new Set()
        setup()
        expect(
          screen.queryByRole('button', { name: 'menu.bulkSelectMode' }),
        ).not.toBeInTheDocument()
        expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
      })
    })

    it('is off by default; the toggle turns it on and "Done" turns it off', () => {
      setup()
      expect(toggle()).toHaveAttribute('aria-pressed', 'false')
      expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
      expect(
        screen.queryByRole('region', { name: 'menu.bulkSelectMode' }),
      ).not.toBeInTheDocument()

      fireEvent.click(toggle())
      expect(toggle()).toHaveAttribute('aria-pressed', 'true')
      screen
        .getAllByTestId('menu-item-row')
        .forEach((r) => expect(r).toHaveAttribute('data-selectable', 'true'))
      expect(
        within(bar()).getByText('menu.bulkSelectedCount(0)'),
      ).toBeInTheDocument()
      expect(deleteBtn()).toHaveTextContent('menu.bulkDeleteButton(0)')
      expect(deleteBtn()).toBeDisabled()

      fireEvent.click(rowBox('Cà phê sữa'))
      fireEvent.click(
        within(bar()).getByRole('button', { name: 'menu.bulkSelectDone' }),
      )
      expect(
        screen.queryByRole('region', { name: 'menu.bulkSelectMode' }),
      ).not.toBeInTheDocument()
      expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()

      // bật lại: lựa chọn cũ đã bỏ
      fireEvent.click(toggle())
      expect(
        within(bar()).getByText('menu.bulkSelectedCount(0)'),
      ).toBeInTheDocument()
    })

    it('hides the toggle when the menu has no items', () => {
      renderView()
      expect(
        screen.queryByRole('button', { name: 'menu.bulkSelectMode' }),
      ).not.toBeInTheDocument()
    })

    it('the action bar sticks to the bottom and leaves room for the safe area', () => {
      setup()
      fireEvent.click(toggle())
      expect(bar().className).toMatch(/\bsticky\b/)
      expect(bar().className).toMatch(/\bbottom-0\b/)
      expect(bar().className).toMatch(/env\(safe-area-inset-bottom\)/)
      expect(
        within(bar()).getByText('menu.bulkSelectedCount(0)'),
      ).toHaveAttribute('aria-live', 'polite')
    })

    it('ticks rows; the group checkbox is tri-state over the group', () => {
      setup()
      fireEvent.click(toggle())
      // Đồ uống: Cà phê sữa + Cold brew
      expect(groupBox('Đồ uống')).toHaveAttribute('aria-checked', 'false')

      fireEvent.click(rowBox('Cà phê sữa'))
      expect(rowBox('Cà phê sữa')).toHaveAttribute('aria-checked', 'true')
      expect(groupBox('Đồ uống')).toHaveAttribute('aria-checked', 'mixed')
      expect(
        within(bar()).getByText('menu.bulkSelectedCount(1)'),
      ).toBeInTheDocument()
      expect(deleteBtn()).toBeEnabled()

      fireEvent.click(rowBox('Cold brew'))
      expect(groupBox('Đồ uống')).toHaveAttribute('aria-checked', 'true')

      // tất cả → bỏ cả nhóm
      fireEvent.click(groupBox('Đồ uống'))
      expect(rowBox('Cà phê sữa')).toHaveAttribute('aria-checked', 'false')
      expect(rowBox('Cold brew')).toHaveAttribute('aria-checked', 'false')

      // một phần → chọn cả nhóm, không đụng nhóm khác
      fireEvent.click(rowBox('Cold brew'))
      fireEvent.click(groupBox('Đồ uống'))
      expect(rowBox('Cà phê sữa')).toHaveAttribute('aria-checked', 'true')
      expect(rowBox('Cold brew')).toHaveAttribute('aria-checked', 'true')
      expect(rowBox('Bánh flan')).toHaveAttribute('aria-checked', 'false')
      expect(
        within(bar()).getByText('menu.bulkSelectedCount(2)'),
      ).toBeInTheDocument()
    })

    it('"select all shown" picks only the items of the current filter; filter changes keep the selection', () => {
      setup()
      fireEvent.click(toggle())
      fireEvent.click(
        screen.getByRole('button', { name: /^menu\.detailFilterLow/ }),
      )
      fireEvent.click(
        within(bar()).getByRole('button', {
          name: 'menu.bulkSelectAllVisible(1)',
        }),
      )
      expect(
        within(bar()).getByText('menu.bulkSelectedCount(1)'),
      ).toBeInTheDocument()
      // đã chọn hết món đang hiện → ẩn nút
      expect(
        within(bar()).queryByRole('button', {
          name: /^menu\.bulkSelectAllVisible/,
        }),
      ).not.toBeInTheDocument()

      fireEvent.click(
        screen.getByRole('button', { name: /^menu\.detailFilterAll/ }),
      )
      expect(rowBox('Cold brew')).toHaveAttribute('aria-checked', 'true')
      expect(rowBox('Cà phê sữa')).toHaveAttribute('aria-checked', 'false')
      expect(
        within(bar()).getByText('menu.bulkSelectedCount(1)'),
      ).toBeInTheDocument()

      fireEvent.click(
        within(bar()).getByRole('button', {
          name: 'menu.bulkSelectAllVisible(3)',
        }),
      )
      expect(
        within(bar()).getByText('menu.bulkSelectedCount(3)'),
      ).toBeInTheDocument()

      fireEvent.click(
        within(bar()).getByRole('button', { name: 'menu.bulkClearSelection' }),
      )
      expect(
        within(bar()).getByText('menu.bulkSelectedCount(0)'),
      ).toBeInTheDocument()
    })

    it('Esc exits selection mode, but not while a dialog is open', () => {
      setup()
      fireEvent.click(toggle())
      fireEvent.click(rowBox('Cà phê sữa'))
      fireEvent.click(deleteBtn())
      expect(screen.getByTestId('bulk-dialog')).toBeInTheDocument()
      // dialog biết thực đơn để gửi DELETE /menu-item/bulk
      expect(screen.getByTestId('bulk-dialog')).toHaveAttribute('data-menu-slug', 'm1')

      fireEvent.keyDown(document, { key: 'Escape' })
      expect(bar()).toBeInTheDocument()
      expect(
        within(bar()).getByText('menu.bulkSelectedCount(1)'),
      ).toBeInTheDocument()

      fireEvent.click(
        screen.getByRole('button', { name: 'finish-first-failed' }),
      )
      fireEvent.keyDown(document, { key: 'Escape' })
      expect(
        screen.queryByRole('region', { name: 'menu.bulkSelectMode' }),
      ).not.toBeInTheDocument()
    })

    it('Esc while typing in the search box does not exit selection mode', () => {
      setup()
      fireEvent.click(toggle())
      const search = screen.getByPlaceholderText('menu.detailSearchPlaceholder')
      search.focus()
      fireEvent.keyDown(search, { key: 'Escape' })
      expect(bar()).toBeInTheDocument()

      const editable = document.createElement('div')
      editable.setAttribute('contenteditable', 'true')
      document.body.appendChild(editable)
      fireEvent.keyDown(editable, { key: 'Escape' })
      expect(bar()).toBeInTheDocument()
      editable.remove()
    })

    it('returns focus to the "Chọn nhiều" chip when selection mode ends', () => {
      setup()
      // Xong
      fireEvent.click(toggle())
      const done = within(bar()).getByRole('button', {
        name: 'menu.bulkSelectDone',
      })
      done.focus()
      fireEvent.click(done)
      expect(document.activeElement).toBe(toggle())

      // Esc
      fireEvent.click(toggle())
      rowBox('Cà phê sữa').focus()
      fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
      expect(
        screen.queryByRole('region', { name: 'menu.bulkSelectMode' }),
      ).not.toBeInTheDocument()
      expect(document.activeElement).toBe(toggle())

      // xoá xong hết
      fireEvent.click(toggle())
      fireEvent.click(rowBox('Cà phê sữa'))
      fireEvent.click(deleteBtn())
      fireEvent.click(screen.getByRole('button', { name: 'finish-all' }))
      expect(document.activeElement).toBe(toggle())
    })

    it('resets selection mode when another menu is shown on the same route', () => {
      const { rerender } = setup()
      fireEvent.click(toggle())
      fireEvent.click(rowBox('Cà phê sữa'))
      expect(
        within(bar()).getByText('menu.bulkSelectedCount(1)'),
      ).toBeInTheDocument()

      menuItems.mockReturnValue([
        menu({ slug: 'm2', menuItems: [item('Trà đào'), item('Bạc xỉu')] }),
      ])
      rerender(<MenuDetailView query={{ slug: 'm2' }} variant="manage" />)
      expect(
        screen.queryByRole('region', { name: 'menu.bulkSelectMode' }),
      ).not.toBeInTheDocument()
      expect(toggle()).toHaveAttribute('aria-pressed', 'false')
      expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()

      fireEvent.click(toggle())
      expect(
        within(bar()).getByText('menu.bulkSelectedCount(0)'),
      ).toBeInTheDocument()
    })

    it('passes the selected items to the delete dialog in display order', () => {
      setup()
      fireEvent.click(toggle())
      fireEvent.click(rowBox('Bánh flan'))
      fireEvent.click(rowBox('Cà phê sữa'))
      fireEvent.click(deleteBtn())
      expect(screen.getByTestId('bulk-names').textContent).toBe(
        'Cà phê sữa,Bánh flan',
      )
    })

    it('all deleted → leaves selection mode', () => {
      setup()
      fireEvent.click(toggle())
      fireEvent.click(rowBox('Cà phê sữa'))
      fireEvent.click(rowBox('Cold brew'))
      fireEvent.click(deleteBtn())
      fireEvent.click(screen.getByRole('button', { name: 'finish-all' }))
      expect(screen.queryByTestId('bulk-dialog')).not.toBeInTheDocument()
      // xoá xong → dữ liệu các thực đơn (so sánh / áp dụng) không còn món cũ
      expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['menus'] })
      expect(
        screen.queryByRole('region', { name: 'menu.bulkSelectMode' }),
      ).not.toBeInTheDocument()
      expect(toggle()).toHaveAttribute('aria-pressed', 'false')
    })

    it('some failed → stays in selection mode with exactly the failed items selected', () => {
      setup()
      fireEvent.click(toggle())
      fireEvent.click(rowBox('Cà phê sữa'))
      fireEvent.click(rowBox('Cold brew'))
      fireEvent.click(deleteBtn())
      // món đầu (Cà phê sữa) lỗi
      fireEvent.click(
        screen.getByRole('button', { name: 'finish-first-failed' }),
      )
      expect(
        within(bar()).getByText('menu.bulkSelectedCount(1)'),
      ).toBeInTheDocument()
      expect(rowBox('Cà phê sữa')).toHaveAttribute('aria-checked', 'true')
      expect(rowBox('Cold brew')).toHaveAttribute('aria-checked', 'false')
    })

    it('drops items that are no longer in the menu after a refresh', () => {
      const { rerender } = setup()
      fireEvent.click(toggle())
      fireEvent.click(rowBox('Cà phê sữa'))
      fireEvent.click(rowBox('Bánh flan'))
      expect(
        within(bar()).getByText('menu.bulkSelectedCount(2)'),
      ).toBeInTheDocument()

      const [, flan, brew] = (menuItems() as { menuItems: unknown[] }[])[0]
        .menuItems
      menuItems.mockReturnValue([menu({ menuItems: [flan, brew] })])
      rerender(<MenuDetailView query={{ slug: 'm1' }} variant="manage" />)

      expect(
        within(bar()).getByText('menu.bulkSelectedCount(1)'),
      ).toBeInTheDocument()
      fireEvent.click(deleteBtn())
      expect(screen.getByTestId('bulk-names').textContent).toBe('Bánh flan')
    })
  })

  describe('session changes (snapshot of the first load per menu)', () => {
    const changesAttr = () =>
      screen.getByTestId('apply-dialog').getAttribute('data-changes')

    it('passes the add / remove / stock changes since the first load to the apply dialog', () => {
      const tra = item('Trà đào', { isLimit: true, defaultStock: 30 })
      const flan = item('Bánh flan')
      menuItems.mockReturnValue([menu({ menuItems: [tra, flan] })])
      const { rerender } = renderView()
      expect(changesAttr()).toBe('')

      const cold = item('Cold brew', { isLimit: true, defaultStock: 20 })
      menuItems.mockReturnValue([
        menu({
          // khoá bán không tính là thay đổi
          menuItems: [{ ...tra, defaultStock: 40, isLocked: true }, cold],
        }),
      ])
      rerender(<MenuDetailView query={{ slug: 'm1' }} variant="manage" />)
      expect(changesAttr()?.split(',')).toEqual([
        `add:${cold.product.slug}`,
        `remove:${flan.product.slug}`,
        `stock:${tra.product.slug}`,
      ])
    })

    it('keeps one snapshot per menu slug while the view stays mounted', () => {
      const a = item('Trà đào')
      menuItems.mockReturnValue([menu({ menuItems: [a] })])
      const { rerender } = renderView()

      const b = item('Bạc xỉu')
      menuItems.mockReturnValue([menu({ slug: 'm2', menuItems: [b] })])
      rerender(<MenuDetailView query={{ slug: 'm2' }} variant="manage" />)
      expect(changesAttr()).toBe('')

      // quay lại m1 đã bỏ món a → so với ảnh chụp đầu của m1
      menuItems.mockReturnValue([menu({ menuItems: [] })])
      rerender(<MenuDetailView query={{ slug: 'm1' }} variant="manage" />)
      expect(changesAttr()).toBe(`remove:${a.product.slug}`)
    })
  })

  describe('items whose product is null (deleted product)', () => {
    const gone = (slug: string, over: Record<string, unknown> = {}) => ({
      slug,
      product: null,
      defaultStock: null,
      currentStock: null,
      isLocked: false,
      ...over,
    })
    const setup = () => {
      menuItems.mockReturnValue([
        menu({
          menuItems: [
            gone('g1', { isLocked: true }),
            item('Cà phê sữa'),
            item('Món lạ', { catalog: 'gone' }),
            gone('g2'),
            item('Bánh flan', { catalog: 'c2' }),
          ],
        }),
      ])
      return renderView()
    }
    const chip = (label: string) =>
      screen.getByRole('button', { name: new RegExp(`^${label}`) })

    it('renders them in their own group, last, with a count', () => {
      setup()
      const headings = screen
        .getAllByRole('heading', { level: 2 })
        .map((h) => h.textContent)
      expect(headings).toEqual([
        'Đồ uốngmenu.detailGroupCount(1)',
        'Bánh ngọtmenu.detailGroupCount(1)',
        'menu.detailGroupOthermenu.detailGroupCount(1)',
        'menu.deletedProductGroupmenu.detailGroupCount(2)',
      ])
      expect(rowNames()).toEqual([
        'Cà phê sữa',
        'Bánh flan',
        'Món lạ',
        'deleted:g1',
        'deleted:g2',
      ])
      expect(
        screen.getByRole('region', { name: 'menu.deletedProductGroup' }),
      ).toBeInTheDocument()
    })

    it('puts them last while catalogs are still loading', () => {
      catalogs.mockReturnValue(undefined)
      setup()
      expect(rowNames()).toEqual([
        'Cà phê sữa',
        'Món lạ',
        'Bánh flan',
        'deleted:g1',
        'deleted:g2',
      ])
    })

    it('"Tất cả" and the header count them; other chips never include them', () => {
      setup()
      expect(screen.getByText('menu.detailItemCount(5)')).toBeInTheDocument()
      expect(chip('menu.detailFilterAll').textContent).toBe(
        'menu.detailFilterAll5',
      )
      expect(chip('menu.detailFilterLocked').textContent).toBe(
        'menu.detailFilterLocked0',
      )
      expect(chip('menu.detailFilterLimited').textContent).toBe(
        'menu.detailFilterLimited0',
      )
      expect(chip('menu.detailFilterLow').textContent).toBe(
        'menu.detailFilterLow0',
      )
      expect(
        screen.queryByText(/menu\.detailLockedCount/),
      ).not.toBeInTheDocument()
      fireEvent.click(chip('menu.detailFilterLocked'))
      expect(rowNames()).toEqual([])
    })

    it('a non-empty search never matches them', () => {
      setup()
      fireEvent.change(
        screen.getByPlaceholderText('menu.detailSearchPlaceholder'),
        { target: { value: 'a' } },
      )
      expect(rowNames()).toEqual(['Cà phê sữa', 'Bánh flan', 'Món lạ'])
      expect(
        screen.queryByRole('region', { name: 'menu.deletedProductGroup' }),
      ).not.toBeInTheDocument()
    })

    it('can be bulk-selected; the delete dialog lists them as "deleted product"', () => {
      setup()
      fireEvent.click(
        screen.getByRole('button', { name: 'menu.bulkSelectMode' }),
      )
      fireEvent.click(
        screen.getByRole('checkbox', {
          name: 'menu.bulkSelectGroupAria(menu.deletedProductGroup)',
        }),
      )
      fireEvent.click(
        screen.getByRole('checkbox', { name: 'select Cà phê sữa' }),
      )
      fireEvent.click(
        screen.getByRole('button', { name: /^menu\.bulkDeleteButton/ }),
      )
      expect(screen.getByTestId('bulk-names').textContent).toBe(
        'Cà phê sữa,menu.deletedProductName,menu.deletedProductName',
      )
    })

    it('leaves them out of the product slugs passed to the add dialog', () => {
      setup()
      const slugs = screen
        .getByTestId('add-items')
        .getAttribute('data-existing')
      expect(slugs?.split(',')).toHaveLength(3)
      expect(slugs).toMatch(/^p-\d+,p-\d+,p-\d+$/)
    })

    it('ignores them in the session changes for the apply dialog', () => {
      const tra = item('Trà đào')
      menuItems.mockReturnValue([menu({ menuItems: [tra, gone('g1')] })])
      const { rerender } = renderView()
      menuItems.mockReturnValue([menu({ menuItems: [tra, gone('g2')] })])
      rerender(<MenuDetailView query={{ slug: 'm1' }} variant="manage" />)
      expect(
        screen.getByTestId('apply-dialog').getAttribute('data-changes'),
      ).toBe('')
    })
  })

  it('shows the empty state for a menu without items', () => {
    renderView()
    expect(screen.getByText('menu.detailEmpty')).toBeInTheDocument()
    expect(screen.queryByText('menu.detailNoMatch')).not.toBeInTheDocument()
  })

  it('keeps the "no menu today" message for the today variant', () => {
    menuItems.mockReturnValue([])
    renderView('today')
    expect(screen.getByText('menu.noTodayMenu')).toBeInTheDocument()
    expect(
      screen.queryByPlaceholderText('menu.detailSearchPlaceholder'),
    ).not.toBeInTheDocument()
    expect(screen.queryByTestId('add-items')).not.toBeInTheDocument()
  })
})
