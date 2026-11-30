import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import {
  MemoryRouter,
  Route,
  Routes,
  unstable_HistoryRouter as HistoryRouter,
  useLocation,
} from 'react-router-dom'
import { createMemoryHistory } from '@remix-run/router'

import type { IProduct, IUserInfo } from '@/types'

vi.mock('react-i18next', () => {
  const t = (key: string) => key
  return { useTranslation: () => ({ t, i18n: { language: 'vi' } }) }
})

const { useProductBySlugMock } = vi.hoisted(() => ({
  useProductBySlugMock: vi.fn(),
}))
vi.mock('@/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks')>()),
  useProductBySlug: (...args: unknown[]) => useProductBySlugMock(...args),
}))

// Dialog thật có test riêng: stub chỉ hiện nút mở (và nút giả lập "đã xoá xong")
vi.mock('@/components/app/dialog', () => ({
  EditProductDialog: (props: { trigger?: React.ReactNode; initialStep: string }) => (
    <div data-testid="edit-dialog" data-step={props.initialStep}>
      {props.trigger}
    </div>
  ),
  ProductMenusDialog: (props: { trigger?: React.ReactNode; mode: string }) => (
    <div data-testid="product-menus" data-mode={props.mode}>
      {props.trigger}
    </div>
  ),
  DeleteProductDialog: (props: {
    trigger?: React.ReactNode
    onDeleted?: () => void
  }) => (
    <div data-testid="delete-dialog">
      {props.trigger}
      <button type="button" onClick={() => props.onDeleted?.()}>
        simulate-deleted
      </button>
    </div>
  ),
}))

vi.mock('@/app/system/products', () => ({
  ProductImageCarousel: () => null,
  ProductRating: () => null,
}))
vi.mock('@/app/system/products/DataTable/columns', () => ({
  useProductVariantColumns: () => [],
}))
vi.mock('@/app/system/products/DataTable/actions', () => ({
  ProductVariantActionOptions: () => null,
}))

import ProductDetailPage from '@/app/system/products/product-detail'
import { useBranchStore, useUserStore } from '@/stores'
import { rememberProductListQuery } from '@/utils'

const PRODUCT = {
  slug: 'p1',
  name: 'Trà vải',
  description: 'Thơm mát',
  image: 'a.png',
  images: [],
  variants: [],
  rating: 0,
} as unknown as IProduct

const Loc = () => {
  const { pathname, search } = useLocation()
  return <div data-testid="loc">{pathname + search}</div>
}

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={['/system/product/p1']}>
      <Loc />
      <Routes>
        <Route path="/system/product/:slug" element={<ProductDetailPage />} />
        <Route path="*" element={null} />
      </Routes>
    </MemoryRouter>,
  )

const setUser = (role: string) =>
  useUserStore.setState({
    userInfo: { role: { name: role }, branch: { slug: 'b' } } as unknown as IUserInfo,
  })

// Chỉ các nút ở đầu trang (bảng biến thể bên dưới cũng có nút phân trang)
const headerLabels = () =>
  within(
    screen
      .getByRole('button', { name: 'menu.productMenusAddAction' })
      .closest('.flex-wrap') as HTMLElement,
  )
    .getAllByRole('button')
    .map((b) => b.textContent)
    .filter((x) => x !== 'simulate-deleted')

describe('Product detail page', () => {
  beforeEach(() => {
    useBranchStore.setState({ branch: undefined } as never)
    useProductBySlugMock.mockReturnValue({
      data: { result: PRODUCT },
      isLoading: false,
    })
  })
  afterEach(() => sessionStorage.clear())

  it('MANAGER: Sửa · Sửa ảnh · Thêm vào thực đơn… · Gỡ khỏi thực đơn… · Xóa món (last, destructive)', () => {
    setUser('MANAGER')
    renderPage()
    expect(headerLabels()).toEqual([
      'product.listEdit',
      'product.listEditImages',
      'menu.productMenusAddAction',
      'menu.productMenusRemoveAction',
      'product.delete',
    ])
    expect(
      screen.getAllByTestId('edit-dialog').map((d) => d.dataset.step),
    ).toEqual(['info', 'images'])
    expect(screen.getByRole('button', { name: 'product.delete' })).toHaveClass(
      'text-destructive',
    )
  })

  it('SUPER_ADMIN: no "Sửa ảnh" (BE does not allow uploads)', () => {
    setUser('SUPER_ADMIN')
    renderPage()
    expect(headerLabels()).toEqual([
      'product.listEdit',
      'menu.productMenusAddAction',
      'menu.productMenusRemoveAction',
      'product.delete',
    ])
  })

  it.each(['STAFF', 'CHEF', 'WAITER'])(
    '%s: only "Sửa ảnh" and the menu actions; no Sửa / Xóa món',
    (role) => {
      setUser(role)
      renderPage()
      expect(headerLabels()).toEqual([
        'product.listEditImages',
        'menu.productMenusAddAction',
        'menu.productMenusRemoveAction',
      ])
      expect(screen.getByTestId('edit-dialog').dataset.step).toBe('images')
      expect(screen.queryByTestId('delete-dialog')).toBeNull()
    },
  )

  it('after deleting, replaces the entry with the list (remembered search / filters); Back skips the deleted dish', () => {
    setUser('ADMIN')
    rememberProductListQuery('productSearch=tra&productSort=az')
    const history = createMemoryHistory({
      initialEntries: ['/somewhere', '/system/product/p1'],
      initialIndex: 1,
    })
    render(
      <HistoryRouter history={history as never}>
        <Routes>
          <Route path="/system/product/:slug" element={<ProductDetailPage />} />
          <Route path="*" element={null} />
        </Routes>
      </HistoryRouter>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'simulate-deleted' }))
    expect(history.location.pathname + history.location.search).toBe(
      '/system/menu-and-product-management?tab=product&productSearch=tra&productSort=az',
    )
    expect(history.index).toBe(1)
    act(() => history.go(-1))
    expect(history.location.pathname).toBe('/somewhere')
  })

  it.each([
    ['network error (no response)', { isAxiosError: true, response: undefined }],
    ['5xx', { isAxiosError: true, response: { status: 500, data: {} } }],
  ])('%s: load error with "Thử lại" (refetch), not "not found"', (_, error) => {
    setUser('MANAGER')
    const refetch = vi.fn()
    useProductBySlugMock.mockReturnValue({
      data: undefined,
      isLoading: false,
      isFetching: false,
      error,
      refetch,
    })
    const { rerender } = renderPage()
    expect(screen.getByText('product.detailLoadError')).toBeInTheDocument()
    expect(screen.queryByText('product.detailNotFound')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'product.listRetry' }))
    expect(refetch).toHaveBeenCalledTimes(1)

    // Đang tải lại: khoá nút, hiện vòng quay
    useProductBySlugMock.mockReturnValue({
      data: undefined,
      isLoading: false,
      isFetching: true,
      error,
      refetch,
    })
    rerender(
      <MemoryRouter initialEntries={['/system/product/p1']}>
        <Routes>
          <Route path="/system/product/:slug" element={<ProductDetailPage />} />
        </Routes>
      </MemoryRouter>,
    )
    const retry = screen.getByRole('button', { name: 'product.listRetry' })
    expect(retry).toBeDisabled()
    expect(retry.querySelector('svg.animate-spin')).not.toBeNull()
  })

  it.each([
    ['404', 404],
    ['400 PRODUCT_NOT_FOUND', 400],
  ])('%s: shows "not found", not the load error', (_, status) => {
    setUser('MANAGER')
    useProductBySlugMock.mockReturnValue({
      data: undefined,
      isLoading: false,
      isFetching: false,
      error: { isAxiosError: true, response: { status, data: {} } },
      refetch: vi.fn(),
    })
    renderPage()
    expect(screen.getByText('product.detailNotFound')).toBeInTheDocument()
    expect(screen.queryByText('product.detailLoadError')).toBeNull()
  })

  it('product not found: short message and a link back to the list', () => {
    setUser('MANAGER')
    rememberProductListQuery('productCatalog=tra')
    useProductBySlugMock.mockReturnValue({ data: undefined, isLoading: false })
    renderPage()
    expect(screen.getByText('product.detailNotFound')).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'product.detailBackToList' }),
    ).toHaveAttribute(
      'href',
      '/system/menu-and-product-management?tab=product&productCatalog=tra',
    )
    expect(screen.queryByTestId('edit-dialog')).toBeNull()
  })
})
