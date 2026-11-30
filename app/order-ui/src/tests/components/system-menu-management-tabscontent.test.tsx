import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'

import { SystemMenuAndProductManagementTabsContent } from '@/components/app/tabscontent'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'vi' } }),
}))

const { useAllMenusMock } = vi.hoisted(() => ({ useAllMenusMock: vi.fn() }))
vi.mock('@/hooks', () => ({
  useAllMenus: (q: unknown) => useAllMenusMock(q),
  usePagination: () => ({
    pagination: { pageIndex: 1, pageSize: 10 },
    handlePageChange: vi.fn(),
    handlePageSizeChange: vi.fn(),
  }),
}))

// tham chiếu ổn định như store thật (effect phụ thuộc `branch`)
const { branchState } = vi.hoisted(() => ({
  branchState: { branch: { slug: 'b1' } },
}))
vi.mock('@/stores', () => ({
  useBranchStore: () => branchState,
}))

vi.mock('@/components/ui', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/components/ui')>()),
  DataTable: () => <div data-testid="data-table" />,
}))

vi.mock('@/app/system/menu-management/DataTable/columns', () => ({
  useMenusColumns: () => [],
}))
vi.mock('@/app/system/menu-management/DataTable/actions', () => ({
  MenusActionOptions: () => null,
}))
vi.mock('@/app/system/menu-management/menu-week-view', () => ({
  MenuWeekView: ({ branchSlug }: { branchSlug?: string }) => (
    <div data-testid="week-view" data-branch={branchSlug} />
  ),
}))
vi.mock('@/components/app/dialog', () => ({
  CreateMenuDialog: () => <button>create-menu</button>,
}))
vi.mock('@/components/app/select', () => ({
  BranchSelect: () => <div data-testid="branch-select" />,
}))

function LocationProbe() {
  const location = useLocation()
  return <span data-testid="search">{location.search}</span>
}

const renderAt = (url: string) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <SystemMenuAndProductManagementTabsContent />
      <LocationProbe />
    </MemoryRouter>,
  )

const search = () =>
  new URLSearchParams(screen.getByTestId('search').textContent ?? '')

describe('SystemMenuAndProductManagementTabsContent — view toggle', () => {
  beforeEach(() => {
    useAllMenusMock.mockReset()
    useAllMenusMock.mockReturnValue({ data: undefined, isLoading: false })
  })

  it('defaults to the week view with branch select and one create button', () => {
    renderAt('/system/menu-and-product-management?tab=menu')
    expect(screen.getByTestId('week-view')).toHaveAttribute('data-branch', 'b1')
    expect(screen.queryByTestId('data-table')).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'menu.weekViewWeek' }),
    ).toHaveAttribute('aria-pressed', 'true')
    expect(
      screen.getByRole('button', { name: 'menu.weekViewTable' }),
    ).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getAllByText('create-menu')).toHaveLength(1)
    expect(screen.getByTestId('branch-select')).toBeInTheDocument()
    // bảng không tải khi đang xem theo tuần
    expect(useAllMenusMock).not.toHaveBeenCalled()
  })

  it('switches to the table and remembers it in the URL', () => {
    renderAt('/system/menu-and-product-management?tab=menu')
    fireEvent.click(screen.getByRole('button', { name: 'menu.weekViewTable' }))
    expect(search().get('menuView')).toBe('table')
    expect(screen.getByTestId('data-table')).toBeInTheDocument()
    expect(screen.queryByTestId('week-view')).not.toBeInTheDocument()
    // bảng đã có nút tạo + chi nhánh riêng (MenusActionOptions) → không lặp
    expect(screen.queryByText('create-menu')).not.toBeInTheDocument()
    expect(screen.queryByTestId('branch-select')).not.toBeInTheDocument()
    expect(useAllMenusMock).toHaveBeenLastCalledWith(
      expect.objectContaining({ branch: 'b1', isTemplate: true }),
    )

    fireEvent.click(screen.getByRole('button', { name: 'menu.weekViewWeek' }))
    expect(search().get('menuView')).toBe('week')
    expect(screen.getByTestId('week-view')).toBeInTheDocument()
  })

  it('opens the table directly from menuView=table in the URL', () => {
    renderAt('/system/menu-and-product-management?tab=menu&menuView=table')
    expect(screen.getByTestId('data-table')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'menu.weekViewTable' }),
    ).toHaveAttribute('aria-pressed', 'true')
  })

  it('keeps the template / dated filter in table mode', () => {
    renderAt(
      '/system/menu-and-product-management?tab=menu&menuView=table&menuTab=notTemplate',
    )
    expect(useAllMenusMock).toHaveBeenLastCalledWith(
      expect.objectContaining({ isTemplate: false }),
    )
    expect(search().get('menuTab')).toBe('notTemplate')
  })
})
