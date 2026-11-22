import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import {
  MemoryRouter,
  unstable_HistoryRouter as HistoryRouter,
  useLocation,
} from 'react-router-dom'
import { createMemoryHistory } from '@remix-run/router'

import viProduct from '@/locales/vi/product.json'
import enProduct from '@/locales/en/product.json'
import viMenu from '@/locales/vi/menu.json'
import type { IProduct, IUserInfo } from '@/types'
import { hasNoPrice } from '@/utils/create-product-wizard'
import { getProductListQuery } from '@/utils'

// t thật theo file dịch vi (có dạng _one) để test đọc được như giao diện
const translate = (key: string, opts?: Record<string, unknown>) => {
  const lookup = (k: string) => {
    for (const src of [viProduct, viMenu] as Record<string, unknown>[]) {
      const text = k
        .split('.')
        .reduce<unknown>((obj, part) => (obj as Record<string, unknown> | undefined)?.[part], src)
      if (typeof text === 'string') return text
    }
    return undefined
  }
  const text =
    (opts?.count === 1 ? lookup(`${key}_one`) : undefined) ?? lookup(key) ?? key
  return text.replace(/\{\{(\w+)\}\}/g, (_, name) => String(opts?.[name] ?? ''))
}

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: translate, i18n: { language: 'vi' } }),
}))

const { useProductsMock } = vi.hoisted(() => ({ useProductsMock: vi.fn() }))
vi.mock('@/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks')>()),
  useProducts: (...args: unknown[]) => useProductsMock(...args),
}))

// Dialog thật có test riêng. Stub "Sửa" dùng Dialog thật của UI (portal) như dialog thật.
vi.mock('@/components/app/dialog', async () => {
  const ui = await import('@/components/ui')
  return {
    EditProductDialog: (props: { trigger?: React.ReactNode; initialStep: string; product: IProduct }) => (
      <ui.Dialog>
        <ui.DialogTrigger asChild>{props.trigger}</ui.DialogTrigger>
        <ui.DialogContent>
          <ui.DialogTitle>edit-dialog-{props.product.slug}</ui.DialogTitle>
        </ui.DialogContent>
      </ui.Dialog>
    ),
    DeleteProductDialog: () => <button type="button">delete-dialog</button>,
    ProductMenusDialog: (props: { trigger?: React.ReactNode }) => <div>{props.trigger}</div>,
    CreateProductDialog: ({ isOpen }: { isOpen: boolean }) =>
      isOpen ? <div data-testid="create-dialog">create-dialog</div> : null,
  }
})

vi.mock('@/components/app/dropdown', () => ({
  ProductToolDropdown: () => <button type="button">excel-tools</button>,
}))

// Trang con khác của tabscontent: chỉ cần biết đã đổi nội dung.
// Mock file lá bằng factory đồng bộ, KHÔNG mock barrel + `await import` trong factory:
// chuỗi import của product-tab có thể vòng về chính barrel đang mock (vd. trên main:
// dialog → form → voucher columns → sheet → tabscontent → products) → vitest treo khi nạp file.
vi.mock('@/app/system/products/catalog-tab', () => ({
  default: () => <div>catalog-tab-content</div>,
}))
vi.mock('@/app/system/products/size-tab', () => ({
  default: () => <div>size-tab-content</div>,
}))
vi.mock('@/components/app/tabscontent/system-menu-management.tabscontent', () => ({
  SystemMenuAndProductManagementTabsContent: () => <div>menu-tab-content</div>,
}))

import ProductTab from '@/app/system/products/product-tab'
import { SystemMenuAndProductManagementTabs } from '@/components/app/tabs/system-menu-and-product-management.tabs'
import { SystemProductManagementTabsContent } from '@/components/app/tabscontent/system-product-management.tabscontent'
import { useBranchStore, useUserStore } from '@/stores'

const p = (viProduct as unknown as { product: Record<string, string> }).product
const tab = (viProduct as unknown as { tab: Record<string, string> }).tab

let day = 0
const mk = (slug: string, over: Partial<IProduct> = {}): IProduct =>
  ({
    slug,
    name: slug,
    description: '',
    image: 'a.png',
    catalog: { slug: 'cafe', name: 'Cà phê' },
    variants: [{ slug: `${slug}-v`, price: 30000, size: { name: 'M' } }],
    createdAt: new Date(2026, 0, 28 - day++).toISOString(),
    saleQuantityHistory: 0,
    isLimit: false,
    isTopSell: false,
    isNew: false,
    isCombo: false,
    isGift: false,
    isCustomPrice: false,
    ...over,
  }) as unknown as IProduct

const CAFE = { slug: 'cafe', name: 'Cà phê' }
const TRA = { slug: 'tra', name: 'Trà' }
const BANH = { slug: 'banh', name: 'Bánh' }

const baseProducts = (): IProduct[] => {
  day = 0
  return [
    mk('cf1', { name: 'Cà phê sữa đá', catalog: CAFE, isTopSell: true, saleQuantityHistory: 50 } as never),
    mk('cf2', { name: 'Cà phê đen', catalog: CAFE, saleQuantityHistory: 80 } as never),
    mk('tra1', { name: 'Trà vải', catalog: TRA, isLimit: true, saleQuantityHistory: 10 } as never),
    mk('tra2', { name: 'Trà đào', catalog: TRA, variants: [] } as never),
    mk('bk1', { name: 'Bánh mì', catalog: BANH, image: '', description: 'Bánh mì kèm cà phê' } as never),
  ]
}

const refetch = vi.fn()
const ok = (items: IProduct[]) => ({
  data: { result: { items } },
  isPending: false,
  isError: false,
  isFetching: false,
  refetch,
})
const loading = () => ({ data: undefined, isPending: true, isError: false, isFetching: true, refetch })
const failed = (isFetching = false) => ({
  data: undefined,
  isPending: false,
  isError: true,
  isFetching,
  refetch,
})

const SORT_LABEL = { new: p.listSortNew, az: p.listSortAz, sold: p.listSortSold }
// Tên ô sắp xếp kèm giá trị đang chọn ("Sắp xếp: Mới thêm trước")
const sortBox = () => screen.getByRole('combobox', { name: new RegExp(`^${p.listSortLabel}:`) })
// Radix Select: mở bằng phím rồi bấm mục
const chooseSort = (value: keyof typeof SORT_LABEL) => {
  fireEvent.keyDown(sortBox(), { key: 'Enter' })
  const listbox = screen.getByRole('listbox')
  fireEvent.click(within(listbox).getByRole('option', { name: SORT_LABEL[value] }))
}

const Loc = () => {
  const { search } = useLocation()
  return <div data-testid="loc">{search}</div>
}

const ui = (entry = '/p', extra?: React.ReactNode) => (
  <MemoryRouter initialEntries={[entry]}>
    <Loc />
    {extra}
    <ProductTab />
  </MemoryRouter>
)
const renderTab = (entry?: string, extra?: React.ReactNode) => render(ui(entry, extra))

const params = () => new URLSearchParams(screen.getByTestId('loc').textContent ?? '')
const search = () => screen.getByRole('searchbox', { name: p.listSearchLabel })
const rowNames = () => screen.queryAllByRole('link').map((a) => a.textContent)
const catalogGroup = () => screen.getByRole('group', { name: p.listCatalogLabel })
const flagGroup = () => screen.getByRole('group', { name: p.listFilterAria })
const chip = (group: HTMLElement, label: string) =>
  within(group).getByRole('button', { name: new RegExp(`^${label}\\s`) })

const setRole = (role: string) =>
  useUserStore.setState({
    userInfo: { role: { name: role }, branch: { slug: 'user-b' } } as unknown as IUserInfo,
  })

beforeAll(() => {
  // Radix Select cần mấy API jsdom chưa có
  Element.prototype.hasPointerCapture ??= () => false
  Element.prototype.releasePointerCapture ??= () => {}
  Element.prototype.scrollIntoView ??= () => {}
})

describe('ProductTab (product list page)', () => {
  beforeEach(() => {
    refetch.mockReset()
    useProductsMock.mockReset()
    useProductsMock.mockReturnValue(ok(baseProducts()))
    useBranchStore.setState({ branch: undefined } as never)
    setRole('MANAGER')
  })

  it('loads every product at once, newest first, and does not write page / size', () => {
    renderTab('/p?page=2&size=10')
    expect(useProductsMock).toHaveBeenCalledWith({ hasPaging: false }, true)
    expect(rowNames()).toEqual(['Cà phê sữa đá', 'Cà phê đen', 'Trà vải', 'Trà đào', 'Bánh mì'])
    expect(screen.getByText('5 món')).toBeInTheDocument()
    expect(screen.getByText(p.listColName)).toBeInTheDocument()
    // không ghi thêm tham số phân trang nào
    expect(params().get('page')).toBe('2')
    expect(params().get('size')).toBe('10')
  })

  it('searching "ca phe" keeps matches (name or description) and shows "{k} / {n} món khớp"', () => {
    renderTab()
    fireEvent.change(search(), { target: { value: 'ca phe' } })
    expect(rowNames()).toEqual(['Cà phê sữa đá', 'Cà phê đen', 'Bánh mì'])
    expect(screen.getByText('3 / 5 món khớp')).toBeInTheDocument()
    expect(document.querySelectorAll('mark').length).toBeGreaterThanOrEqual(3)
    expect(params().get('productSearch')).toBe('ca phe')
  })

  it('catalog and flag chips filter with correct counts; zero-count flags are hidden', () => {
    renderTab()
    const cats = catalogGroup()
    expect(chip(cats, p.listCatalogAll)).toHaveAttribute('aria-pressed', 'true')
    expect(chip(cats, p.listCatalogAll)).toHaveTextContent('5')
    expect(chip(cats, 'Bánh')).toHaveTextContent('1')
    expect(chip(cats, 'Cà phê')).toHaveTextContent('2')
    expect(chip(cats, 'Trà')).toHaveTextContent('2')
    // xếp theo tên (vi)
    expect(
      within(cats).getAllByRole('button').map((b) => b.textContent?.replace(/\d+$/, '').trim()),
    ).toEqual([p.listCatalogAll, 'Bánh', 'Cà phê', 'Trà'])

    const flags = flagGroup()
    expect(chip(flags, p.listFlagNoPrice)).toHaveTextContent('1')
    expect(chip(flags, p.listFlagNoImage)).toHaveTextContent('1')
    expect(chip(flags, p.listFlagIsLimit)).toHaveTextContent('1')
    expect(chip(flags, p.listFlagIsTopSell)).toHaveTextContent('1')
    expect(within(flags).queryByRole('button', { name: new RegExp(`^${p.listFlagIsNew}`) })).toBeNull()
    expect(within(flags).queryByRole('button', { name: /^Combo/ })).toBeNull()

    fireEvent.click(chip(cats, 'Trà'))
    expect(rowNames()).toEqual(['Trà vải', 'Trà đào'])
    expect(chip(catalogGroup(), 'Trà')).toHaveAttribute('aria-pressed', 'true')
    expect(params().get('productCatalog')).toBe('tra')
    // trong "Trà" không có món thiếu ảnh / bán chạy → ẩn
    expect(within(flagGroup()).queryByRole('button', { name: new RegExp(`^${p.listFlagNoImage}`) })).toBeNull()

    fireEvent.click(chip(flagGroup(), p.listFlagNoPrice))
    expect(rowNames()).toEqual(['Trà đào'])
    expect(chip(flagGroup(), p.listFlagNoPrice)).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('1 / 5 món khớp')).toBeInTheDocument()
    expect(params().get('productFilters')).toBe('noPrice')
  })

  it('"Xóa bộ lọc" clears search, catalog and flags but keeps the sort', () => {
    renderTab('/p?productSort=az&productSearch=tra&productFilters=isLimit&productCatalog=tra&tab=product')
    expect(rowNames()).toEqual(['Trà vải'])
    fireEvent.click(screen.getByRole('button', { name: p.listClearFilters }))
    expect(search()).toHaveValue('')
    expect(rowNames()).toEqual(['Bánh mì', 'Cà phê đen', 'Cà phê sữa đá', 'Trà đào', 'Trà vải'])
    expect(screen.getByText('5 món')).toBeInTheDocument()
    const q = params()
    expect(q.get('productSort')).toBe('az')
    expect(q.get('tab')).toBe('product')
    expect(q.has('productSearch') || q.has('productFilters') || q.has('productCatalog')).toBe(false)
  })

  it('remembers only the product params of the URL for the detail page breadcrumb', () => {
    sessionStorage.clear()
    renderTab('/p?tab=product&subTab=product&productSort=az&productCatalog=tra')
    expect(getProductListQuery()).toBe('productCatalog=tra&productSort=az')
    fireEvent.change(search(), { target: { value: 'vai' } })
    expect(getProductListQuery()).toBe('productSearch=vai&productCatalog=tra&productSort=az')
    fireEvent.click(screen.getByRole('button', { name: p.listClearFilters }))
    expect(getProductListQuery()).toBe('productSort=az')
  })

  it('changes the sort order', () => {
    renderTab()
    expect(sortBox()).toHaveAccessibleName(`${p.listSortLabel}: ${p.listSortNew}`)
    expect(sortBox()).toHaveTextContent(p.listSortNew)
    chooseSort('az')
    expect(rowNames()).toEqual(['Bánh mì', 'Cà phê đen', 'Cà phê sữa đá', 'Trà đào', 'Trà vải'])
    expect(params().get('productSort')).toBe('az')
    expect(sortBox()).toHaveAccessibleName(`${p.listSortLabel}: ${p.listSortAz}`)
    chooseSort('sold')
    expect(rowNames().slice(0, 3)).toEqual(['Cà phê đen', 'Cà phê sữa đá', 'Trà vải'])
    chooseSort('new')
    expect(params().has('productSort')).toBe(false)
  })

  it('shows 30 rows, then "Hiện thêm 1 món (còn 1)"; limit resets when the state changes', () => {
    day = 0
    const many = Array.from({ length: 31 }, (_, i) => mk(`m${i}`, { name: `Món ${i}` } as never))
    useProductsMock.mockReturnValue(ok(many))
    renderTab()
    expect(rowNames()).toHaveLength(30)
    fireEvent.click(screen.getByRole('button', { name: 'Hiện thêm 1 món (còn 1)' }))
    expect(rowNames()).toHaveLength(31)
    expect(screen.queryByRole('button', { name: /Hiện thêm/ })).toBeNull()
    chooseSort('az')
    expect(rowNames()).toHaveLength(30)
  })

  it('empty with a query: title with the query, spelling hint, clear + create', () => {
    renderTab('/p?productSearch=xyz')
    expect(screen.getByText('Không có món nào khớp "xyz"')).toBeInTheDocument()
    expect(screen.getByText(p.listEmptyHintSpelling)).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: p.listClearFilters }).length).toBeGreaterThan(0)
    expect(screen.getAllByRole('button', { name: p.listCreate })).toHaveLength(2)
  })

  it('empty without a query but with filters: plain title, filters hint', () => {
    renderTab('/p?productFilters=isLimit,noPrice')
    expect(screen.getByText(p.listEmptyFiltered)).toBeInTheDocument()
    expect(screen.getByText(p.listEmptyHintFilters)).toBeInTheDocument()
  })

  it('no products at all: "Chưa có món nào" + create', () => {
    useProductsMock.mockReturnValue(ok([]))
    renderTab()
    expect(screen.getByText(p.listEmptyNone)).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: p.listCreate })).toHaveLength(2)
    expect(screen.queryByRole('button', { name: p.listClearFilters })).toBeNull()
  })

  it('shows 6 skeleton rows while loading', () => {
    useProductsMock.mockReturnValue(loading())
    renderTab()
    expect(screen.getAllByTestId('product-list-skeleton')).toHaveLength(6)
    expect(rowNames()).toHaveLength(0)
  })

  it('error: message + "Thử lại" calls refetch', () => {
    useProductsMock.mockReturnValue(failed())
    renderTab()
    expect(screen.getByText(p.listLoadError)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: p.listRetry }))
    expect(refetch).toHaveBeenCalled()
  })

  it('error: "Thử lại" is disabled while the retry is fetching', () => {
    useProductsMock.mockReturnValue(failed(true))
    renderTab()
    expect(screen.getByRole('button', { name: p.listRetry })).toBeDisabled()
    expect(screen.queryByText(p.listEmptyNone)).toBeNull()
  })

  it('a paused first fetch (pending, not loading) still shows skeletons, not "Chưa có món nào"', () => {
    useProductsMock.mockReturnValue({ ...loading(), isFetching: false, isLoading: false })
    renderTab()
    expect(screen.getAllByTestId('product-list-skeleton')).toHaveLength(6)
    expect(screen.queryByText(p.listEmptyNone)).toBeNull()
  })

  it('restores state from URL productSearch=tra&productFilters=isLimit', () => {
    renderTab('/p?productSearch=tra&productFilters=isLimit')
    expect(search()).toHaveValue('tra')
    expect(chip(flagGroup(), p.listFlagIsLimit)).toHaveAttribute('aria-pressed', 'true')
    expect(rowNames()).toEqual(['Trà vải'])
    expect(screen.getByText('1 / 5 món khớp')).toBeInTheDocument()
  })

  it('unknown productCatalog: no chip pressed, empty state with "Xóa bộ lọc"', () => {
    renderTab('/p?productCatalog=khong-co')
    const cats = catalogGroup()
    for (const b of within(cats).getAllByRole('button')) {
      expect(b).toHaveAttribute('aria-pressed', 'false')
    }
    expect(screen.getByText(p.listEmptyFiltered)).toBeInTheDocument()
    expect(screen.getByText('0 / 5 món khớp')).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: p.listClearFilters })[0])
    expect(rowNames()).toHaveLength(5)
    expect(params().has('productCatalog')).toBe(false)
  })

  it('"/" focuses the search unless typing in another field; Esc clears the query', () => {
    renderTab('/p', <input aria-label="other-field" />)
    const other = screen.getByRole('textbox', { name: 'other-field' })
    other.focus()
    const ev = fireEvent.keyDown(other, { key: '/' })
    expect(ev).toBe(true) // không chặn mặc định
    expect(other).toHaveFocus()

    other.blur()
    expect(fireEvent.keyDown(document.body, { key: '/' })).toBe(false)
    expect(search()).toHaveFocus()

    fireEvent.change(search(), { target: { value: 'tra' } })
    expect(rowNames()).toHaveLength(2)
    fireEvent.keyDown(search(), { key: 'Escape' })
    expect(search()).toHaveValue('')
    expect(rowNames()).toHaveLength(5)
  })

  it('"/" does nothing while a dialog is open', () => {
    renderTab()
    fireEvent.click(screen.getAllByRole('button', { name: p.listEdit })[0])
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    document.body.focus()
    expect(fireEvent.keyDown(document.body, { key: '/' })).toBe(true)
    // dialog modal ẩn phần còn lại khỏi cây a11y
    expect(screen.getByRole('searchbox', { hidden: true })).not.toHaveFocus()
  })

  it('the clear (×) button empties the search', () => {
    renderTab('/p?productSearch=tra')
    fireEvent.click(screen.getByRole('button', { name: p.listSearchClear }))
    expect(search()).toHaveValue('')
    expect(params().has('productSearch')).toBe(false)
  })

  it('"＋ Thêm món" only for roles that can create; it opens the create dialog', () => {
    renderTab()
    expect(screen.getByRole('button', { name: 'excel-tools' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: p.listCreate }))
    expect(screen.getByTestId('create-dialog')).toBeInTheDocument()
  })

  it('hides "＋ Thêm món" (toolbar and empty state) for STAFF', () => {
    setRole('STAFF')
    renderTab('/p?productSearch=xyz')
    expect(screen.queryByRole('button', { name: p.listCreate })).toBeNull()
    expect(screen.queryByTestId('create-dialog')).toBeNull()
  })

  it('keeps a row (and its open edit dialog) that stops matching after a refetch; drops it after a filter change', () => {
    const { rerender } = renderTab('/p?productFilters=noPrice')
    expect(rowNames()).toEqual(['Trà đào'])
    fireEvent.click(screen.getByRole('button', { name: p.listEdit }))
    expect(screen.getByText('edit-dialog-tra2')).toBeInTheDocument()

    // lưu giá xong → dữ liệu tải lại, món không còn "Chưa có giá"
    const next = baseProducts().map((x) =>
      x.slug === 'tra2'
        ? ({ ...x, variants: [{ slug: 'v', price: 1, size: { name: 'M' } }] } as IProduct)
        : x,
    )
    useProductsMock.mockReturnValue(ok(next))
    rerender(ui('/p?productFilters=noPrice'))
    expect(screen.getByText('edit-dialog-tra2')).toBeInTheDocument()
    expect(screen.getByText('0 / 5 món khớp')).toBeInTheDocument()

    // đóng dialog, đổi bộ lọc → món biến mất
    act(() => {
      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    })
    expect(screen.queryByText('edit-dialog-tra2')).toBeNull()
    expect(rowNames()).toEqual(['Trà đào'])
    chooseSort('az')
    expect(rowNames()).toEqual([])
    expect(screen.getByText(p.listEmptyFiltered)).toBeInTheDocument()
  })

  it('keeps a rendered row (and its dialog) even when a refetch sorts it past the 30 limit', () => {
    day = 0
    const many = (rename?: string) =>
      Array.from({ length: 31 }, (_, i) =>
        mk(`m${i}`, { name: i === 0 && rename ? rename : `Món ${String(i).padStart(2, '0')}` } as never),
      )
    useProductsMock.mockReturnValue(ok(many()))
    const { rerender } = renderTab('/p?productSort=az')
    expect(rowNames()).toHaveLength(30)
    expect(rowNames()[0]).toBe('Món 00')
    fireEvent.click(screen.getAllByRole('button', { name: p.listEdit })[0])
    expect(screen.getByText('edit-dialog-m0')).toBeInTheDocument()

    // đổi tên → dưới "Tên A → Z" món chạy xuống cuối (vị trí 31)
    day = 0
    useProductsMock.mockReturnValue(ok(many('Zzz')))
    rerender(ui('/p?productSort=az'))
    expect(screen.getByText('edit-dialog-m0')).toBeInTheDocument()
    const names = screen.getAllByRole('link', { hidden: true }).map((a) => a.textContent)
    expect(names).toHaveLength(31)
    expect(names[30]).toBe('Zzz')
  })

  it('pins the toolbar, search, catalog and flag rows in one sticky top-0 block; result line and list scroll', () => {
    renderTab()
    const stickyOf = (el: HTMLElement) =>
      el.closest<HTMLElement>('.sticky.top-0') as HTMLElement
    const block = stickyOf(search())
    expect(block).not.toBeNull()
    expect(stickyOf(catalogGroup())).toBe(block)
    expect(stickyOf(flagGroup())).toBe(block)
    expect(stickyOf(screen.getByRole('button', { name: 'excel-tools' }))).toBe(block)
    expect(stickyOf(screen.getByRole('button', { name: p.listCreate }))).toBe(block)
    expect(block.contains(screen.getByText('5 món'))).toBe(false)
    expect(block.contains(screen.getAllByRole('link')[0])).toBe(false)
  })

  it('"/" does nothing while a dropdown menu is open', () => {
    renderTab()
    fireEvent.keyDown(screen.getAllByRole('button', { name: p.listMoreActions })[0], { key: 'Enter' })
    expect(screen.getByRole('menu')).toBeInTheDocument()
    expect(fireEvent.keyDown(document.body, { key: '/' })).toBe(true)
    expect(screen.getByRole('searchbox', { hidden: true })).not.toHaveFocus()
  })

  it('a deleted product disappears and a new matching one appears after a refetch', () => {
    const { rerender } = renderTab('/p?productSearch=tra')
    expect(rowNames()).toEqual(['Trà vải', 'Trà đào'])
    const next = [
      ...baseProducts().filter((x) => x.slug !== 'tra1'),
      mk('tra3', { name: 'Trà sen', catalog: TRA, createdAt: '2027-01-01T00:00:00.000Z' } as never),
    ]
    useProductsMock.mockReturnValue(ok(next))
    rerender(ui('/p?productSearch=tra'))
    expect(rowNames()).toEqual(['Trà sen', 'Trà đào'])
  })
})

describe('SystemProductManagementTabsContent sub-tab group', () => {
  beforeEach(() => {
    useProductsMock.mockReset()
    useProductsMock.mockReturnValue(ok(baseProducts()))
    setRole('MANAGER')
  })

  const renderContent = (entry = '/m?tab=product') =>
    render(
      <MemoryRouter initialEntries={[entry]}>
        <Loc />
        <SystemProductManagementTabsContent />
      </MemoryRouter>,
    )

  it('switches content and keeps subTab in the URL; "Món ăn" shows the count', () => {
    renderContent()
    const group = screen.getByRole('group', { name: p.listSubTabs })
    const product = within(group).getByRole('button', { name: `${tab.product} 5` })
    expect(product).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('searchbox', { name: p.listSearchLabel })).toBeInTheDocument()

    fireEvent.click(within(group).getByRole('button', { name: tab.catalog }))
    expect(screen.getByText('catalog-tab-content')).toBeInTheDocument()
    expect(params().get('subTab')).toBe('catalog')
    expect(params().get('tab')).toBe('product')
    const group2 = screen.getByRole('group', { name: p.listSubTabs })
    expect(within(group2).getByRole('button', { name: tab.catalog })).toHaveAttribute('aria-pressed', 'true')
    expect(within(group2).getByRole('button', { name: tab.catalog })).toHaveFocus()

    fireEvent.click(within(group2).getByRole('button', { name: tab.size }))
    expect(screen.getByText('size-tab-content')).toBeInTheDocument()
    expect(params().get('subTab')).toBe('size')
  })

  it('reads subTab from the URL; no count while loading', () => {
    useProductsMock.mockReturnValue(loading())
    renderContent('/m?subTab=size')
    expect(screen.getByText('size-tab-content')).toBeInTheDocument()
    const group = screen.getByRole('group', { name: p.listSubTabs })
    expect(within(group).getByRole('button', { name: tab.product })).toHaveAttribute('aria-pressed', 'false')
  })
})

// Chuyển từ product-columns-missing-price.test.tsx (đã xoá)
describe('hasNoPrice', () => {
  it('true for empty / undefined variants, false with one variant', () => {
    expect(hasNoPrice({ variants: [] })).toBe(true)
    expect(hasNoPrice({ variants: undefined } as unknown as Pick<IProduct, 'variants'>)).toBe(true)
    expect(hasNoPrice({ variants: [{ slug: 'v' }] } as unknown as Pick<IProduct, 'variants'>)).toBe(false)
  })
})

describe('product list locale keys', () => {
  const pick = (j: unknown) =>
    Object.keys((j as { product: object }).product).filter((k) => k.startsWith('list')).sort()
  it('vi and en have the same list* keys, and noPrice', () => {
    expect(pick(viProduct)).toEqual(pick(enProduct))
    expect(p.noPrice).toBeTruthy()
    expect((enProduct as unknown as { product: Record<string, string> }).product.noPrice).toBeTruthy()
  })
  it('row tags and filter chips share one set of labels (listFlagIs*)', () => {
    const en = (enProduct as unknown as { product: Record<string, string> }).product
    const keys = ['IsLimit', 'IsTopSell', 'IsNew', 'IsCombo', 'IsGift', 'IsCustomPrice']
    expect(keys.map((k) => p[`listFlag${k}`])).toEqual([
      'Giới hạn',
      'Bán chạy',
      'Món mới',
      'Combo',
      'Quà tặng',
      'Giá tuỳ chỉnh',
    ])
    expect(keys.every((k) => !!en[`listFlag${k}`])).toBe(true)
    expect(pick(viProduct).some((k) => k.startsWith('listTag'))).toBe(false)
  })
  it('en result line has a singular form', () => {
    const en = (enProduct as unknown as { product: Record<string, string> }).product
    expect(en.listResultMatched_one).toMatch(/dish matches/)
    expect(en.listResultMatched).toMatch(/dishes match/)
  })
  it('every list* key with {{count}} has an _one form', () => {
    const en = (enProduct as unknown as { product: Record<string, string> }).product
    for (const k of pick(enProduct)) {
      if (!k.endsWith('_one') && en[k].includes('{{count}}')) expect(en[`${k}_one`], k).toBeTruthy()
    }
  })
})

describe('Thực đơn & món page: URL history', () => {
  beforeEach(() => {
    useProductsMock.mockReset()
    useProductsMock.mockReturnValue(ok(baseProducts()))
    setRole('MANAGER')
  })

  const renderPage = (entries: string[]) => {
    // v5Compat: báo cho router cả push / replace / go (như trình duyệt thật)
    const history = createMemoryHistory({
      initialEntries: entries,
      initialIndex: entries.length - 1,
      v5Compat: true,
    })
    render(
      <HistoryRouter history={history as never}>
        <Loc />
        <SystemMenuAndProductManagementTabs />
      </HistoryRouter>,
    )
    return history
  }

  it('typing in the search does not add history entries', () => {
    const history = renderPage(['/m?tab=product&subTab=product'])
    const start = history.index
    for (const v of ['t', 'tr', 'tra']) fireEvent.change(search(), { target: { value: v } })
    expect(history.index).toBe(start)
    expect(new URLSearchParams(history.location.search).get('productSearch')).toBe('tra')
    expect(rowNames()).toEqual(['Trà vải', 'Trà đào'])
  })

  it('Back to an entry with other product params re-syncs the search box and list', () => {
    const history = renderPage(['/m?tab=product&productSearch=tra', '/m?tab=product'])
    expect(search()).toHaveValue('')
    expect(rowNames()).toHaveLength(5)
    act(() => history.go(-1))
    expect(search()).toHaveValue('tra')
    expect(rowNames()).toEqual(['Trà vải', 'Trà đào'])
  })

  it('a navigation to the same path without params resets the search and list', () => {
    const history = renderPage(['/m?tab=product'])
    fireEvent.change(search(), { target: { value: 'tra' } })
    fireEvent.click(chip(flagGroup(), p.listFlagIsLimit))
    expect(rowNames()).toEqual(['Trà vải'])
    act(() => history.push('/m'))
    expect(search()).toHaveValue('')
    expect(rowNames()).toHaveLength(5)
    expect(new URLSearchParams(history.location.search).get('tab')).toBe('product')
  })
})
