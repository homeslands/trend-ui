import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, unstable_HistoryRouter as HistoryRouter, useLocation } from 'react-router-dom'
import { createMemoryHistory } from '@remix-run/router'

import type { IProduct, IUserInfo } from '@/types'

vi.mock('react-i18next', () => {
  const t = (key: string) => key
  return { useTranslation: () => ({ t, i18n: { language: 'vi' } }) }
})

// Dialog thật có test riêng. Stub dùng Dialog thật của UI để nội dung đi qua portal
// (sự kiện nổi bọt theo cây React) giống dialog thật.
vi.mock('@/components/app/dialog', async () => {
  const ui = await import('@/components/ui')
  return {
    EditProductDialog: (props: { trigger?: React.ReactNode; initialStep: string }) => (
      <ui.Dialog>
        <ui.DialogTrigger asChild>{props.trigger}</ui.DialogTrigger>
        <ui.DialogContent>
          <ui.DialogTitle>edit-dialog-{props.initialStep}</ui.DialogTitle>
          <button type="button">inside-dialog</button>
        </ui.DialogContent>
      </ui.Dialog>
    ),
    DeleteProductDialog: (props: { trigger?: React.ReactNode }) => (
      <div data-testid="delete-dialog">{props.trigger}</div>
    ),
    ProductMenusDialog: (props: {
      trigger?: React.ReactNode
      mode: string
      branchSlug: string
      product: IProduct
    }) => (
      <div
        data-testid="product-menus"
        data-mode={props.mode}
        data-branch={props.branchSlug}
        data-product={props.product.slug}
      >
        {props.trigger}
      </div>
    ),
  }
})

import { ProductListRow } from '@/app/system/products/components/product-list-row'
import { useBranchStore, useUserStore } from '@/stores'

const mk = (over: Partial<IProduct> = {}): IProduct =>
  ({
    slug: 'p1',
    name: 'Trà vải',
    description: 'Thơm mát',
    image: 'a.png',
    catalog: { name: 'Trà' },
    variants: [],
    ...over,
  }) as unknown as IProduct

const Loc = () => <div data-testid="loc">{useLocation().pathname}</div>

const renderRow = (product: IProduct, search = '') =>
  render(
    <MemoryRouter initialEntries={['/list']}>
      <Loc />
      <Routes>
        <Route path="/list" element={<ProductListRow product={product} search={search} />} />
        <Route path="*" element={null} />
      </Routes>
    </MemoryRouter>,
  )

const setUser = (role: string) =>
  useUserStore.setState({
    userInfo: { role: { name: role }, branch: { slug: 'user-b' } } as unknown as IUserInfo,
  })

const openMenu = () =>
  fireEvent.keyDown(screen.getByRole('button', { name: 'product.listMoreActions' }), {
    key: 'Enter',
  })

describe('ProductListRow', () => {
  beforeEach(() => {
    useBranchStore.setState({ branch: undefined } as never)
  })

  it('shows variant prices sorted ascending', () => {
    setUser('STAFF')
    renderRow(
      mk({
        variants: [
          { slug: 'b', price: 40000, size: { name: 'L' } },
          { slug: 'a', price: 30000, size: { name: 'M' } },
        ] as never,
      }),
    )
    const m = screen.getByText(/^M\s/)
    const l = screen.getByText(/^L\s/)
    expect(m.compareDocumentPosition(l) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(m.textContent).toContain('30')
  })

  it('no variants -> missing price badge; no image -> placeholder', () => {
    setUser('STAFF')
    renderRow(mk({ image: '' }))
    expect(screen.getByText('product.noPrice')).toBeInTheDocument()
    expect(screen.getByText('product.listNoImage')).toBeInTheDocument()
    expect(document.querySelector('img')).toBeNull()
  })

  it('hides the missing price badge when it has variants; image is lazy', () => {
    setUser('STAFF')
    renderRow(mk({ variants: [{ slug: 'v', price: 1000, size: { name: 'S' } }] as never }))
    expect(screen.queryByText('product.noPrice')).toBeNull()
    expect(document.querySelector('img')).toHaveAttribute('loading', 'lazy')
  })

  it('narrow layout: actions stay on row 1, prices span columns 2–3 on row 2', () => {
    setUser('MANAGER')
    renderRow(mk({ variants: [{ slug: 'v', price: 1000, size: { name: 'S' } }] as never }))
    const actions = screen.getByRole('button', { name: 'product.listEdit' }).parentElement!
    expect(actions).toHaveClass('col-start-3', 'row-start-1')
    expect(actions).not.toHaveClass('row-span-2')
    const price = screen.getByText(/^S\s/).closest('.col-start-2')
    expect(price).toHaveClass('col-span-2', 'row-start-2', 'md:col-span-1')
    expect(screen.getByRole('button', { name: 'product.listEdit' })).toHaveClass('h-8', 'w-8', 'md:w-auto')
  })

  it('renders only the matching tags, or a dash when none', () => {
    setUser('STAFF')
    const { unmount } = renderRow(mk({ isLimit: true, isCombo: true, isCustomPrice: true }))
    // Cùng khoá với chip lọc → nhãn ở dòng và ở bộ lọc luôn giống nhau
    expect(screen.getByText('product.listFlagIsLimit')).toBeInTheDocument()
    expect(screen.getByText('product.listFlagIsCombo')).toBeInTheDocument()
    expect(screen.getByText('product.listFlagIsCustomPrice')).toBeInTheDocument()
    expect(screen.queryByText('product.listFlagIsNew')).toBeNull()
    unmount()
    renderRow(mk())
    expect(screen.getByText('—')).toBeInTheDocument()
  })

  it('long names wrap; null catalog and empty description do not crash', () => {
    setUser('STAFF')
    renderRow(mk({ catalog: null as never, description: null as never }))
    expect(screen.getByText('Trà vải').closest('a')).toHaveClass('break-words')
  })

  it('highlights the search term in name and description', () => {
    setUser('STAFF')
    renderRow(mk({ name: 'Trà vải', description: 'Vị vải thơm' }), 'vai')
    const marks = document.querySelectorAll('mark')
    expect(marks.length).toBe(2)
    expect(marks[0].textContent).toBe('vải')
  })

  it('clicking Sửa opens the edit dialog without navigating', () => {
    setUser('MANAGER')
    renderRow(mk())
    fireEvent.click(screen.getByRole('button', { name: 'product.listEdit' }))
    expect(screen.getByText('edit-dialog-info')).toBeInTheDocument()
    expect(screen.getByTestId('loc')).toHaveTextContent('/list')
  })

  it('clicking inside the open dialog does not navigate', () => {
    setUser('MANAGER')
    renderRow(mk())
    fireEvent.click(screen.getByRole('button', { name: 'product.listEdit' }))
    fireEvent.click(screen.getByText('inside-dialog'))
    fireEvent.click(screen.getByText('edit-dialog-info'))
    fireEvent.keyDown(screen.getByText('inside-dialog'), { key: 'Enter' })
    expect(screen.getByTestId('loc')).toHaveTextContent('/list')
  })

  it('clicking the row navigates to the detail page; name link points there too', () => {
    setUser('STAFF')
    renderRow(mk())
    expect(screen.getByRole('link', { name: /Trà vải/ })).toHaveAttribute('href', '/system/product/p1')
    fireEvent.click(screen.getByText('Thơm mát'))
    expect(screen.getByTestId('loc')).toHaveTextContent('/system/product/p1')
  })

  it('"…" menu has edit images, add / remove menus with the chosen branch', () => {
    setUser('MANAGER')
    useBranchStore.setState({ branch: { slug: 'chosen-b' } } as never)
    renderRow(mk())
    openMenu()
    expect(screen.getByRole('button', { name: 'product.listEditImages' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'menu.productMenusAddAction' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'menu.productMenusRemoveAction' })).toBeInTheDocument()
    const dialogs = screen.getAllByTestId('product-menus')
    expect(dialogs.map((d) => d.dataset.mode)).toEqual(['add', 'remove'])
    expect(dialogs.every((d) => d.dataset.branch === 'chosen-b')).toBe(true)
    expect(dialogs.every((d) => d.dataset.product === 'p1')).toBe(true)
  })

  it('falls back to the user branch when none is chosen', () => {
    setUser('STAFF')
    useBranchStore.setState({ branch: undefined } as never)
    renderRow(mk())
    openMenu()
    expect(screen.getAllByTestId('product-menus').every((d) => d.dataset.branch === 'user-b')).toBe(true)
  })

  it('clicking inside a dialog opened from the "…" menu does not navigate', () => {
    setUser('MANAGER')
    renderRow(mk())
    openMenu()
    fireEvent.click(screen.getByRole('button', { name: 'product.listEditImages' }))
    fireEvent.click(screen.getByText('inside-dialog'))
    expect(screen.getByTestId('loc')).toHaveTextContent('/list')
  })

  it('clicking the name link pushes exactly one history entry (Back returns to the list)', () => {
    setUser('STAFF')
    const history = createMemoryHistory({ initialEntries: ['/list'] })
    render(
      <HistoryRouter history={history as never}>
        <Routes>
          <Route path="/list" element={<ProductListRow product={mk()} search="" />} />
          <Route path="*" element={<div>detail</div>} />
        </Routes>
      </HistoryRouter>,
    )
    fireEvent.click(screen.getByRole('link', { name: /Trà vải/ }))
    expect(history.location.pathname).toBe('/system/product/p1')
    // Một lần bấm = đúng một mục lịch sử: lùi một bước là về lại danh sách
    expect(history.index).toBe(1)
    act(() => history.go(-1))
    expect(history.location.pathname).toBe('/list')
  })

  it.each([['ctrlKey'], ['metaKey'], ['shiftKey']])(
    '%s-click on the row does not navigate',
    (key) => {
      setUser('STAFF')
      renderRow(mk())
      fireEvent.click(screen.getByText('Thơm mát'), { [key]: true })
      expect(screen.getByTestId('loc')).toHaveTextContent('/list')
    },
  )

  it.each([
    ['ADMIN', true],
    ['MANAGER', true],
    ['SUPER_ADMIN', true],
    ['STAFF', false],
  ])('delete is %s -> %s', (role, shown) => {
    setUser(role)
    renderRow(mk())
    openMenu()
    const menu = screen.getByRole('menu')
    expect(within(menu).queryByRole('button', { name: 'product.delete' }) !== null).toBe(shown)
  })

  it.each([
    ['MANAGER', 'product.listEdit', 'info', true],
    ['ADMIN', 'product.listEdit', 'info', true],
    // Super Admin: sửa được thông tin nhưng BE không cho tải ảnh
    ['SUPER_ADMIN', 'product.listEdit', 'info', false],
    // Chỉ được tải ảnh: nút chính thành "Sửa ảnh", "…" không lặp lại
    ['STAFF', 'product.listEditImages', 'images', false],
    ['CHEF', 'product.listEditImages', 'images', false],
    ['WAITER', 'product.listEditImages', 'images', false],
  ])('%s: inline button "%s" opens at %s; "Sửa ảnh" in "…" = %s', (role, label, step, inMenu) => {
    setUser(role)
    renderRow(mk())
    const actions = screen.getByRole('button', { name: 'product.listMoreActions' }).parentElement!
    const inline = within(actions).getAllByRole('button')
    // nút chính + nút "…"
    expect(inline).toHaveLength(2)
    expect(inline[0]).toHaveAccessibleName(label)
    if (role === 'STAFF') expect(screen.queryByRole('button', { name: 'product.listEdit' })).toBeNull()
    openMenu()
    const menu = screen.getByRole('menu')
    expect(within(menu).queryByRole('button', { name: 'product.listEditImages' }) !== null).toBe(inMenu)
    fireEvent.keyDown(menu, { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: label }))
    expect(screen.getByText(`edit-dialog-${step}`)).toBeInTheDocument()
  })

  it('a role with neither right gets no inline edit button', () => {
    setUser('CUSTOMER')
    renderRow(mk())
    expect(screen.queryByRole('button', { name: 'product.listEdit' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'product.listEditImages' })).toBeNull()
    openMenu()
    expect(screen.queryByRole('button', { name: 'product.listEditImages' })).toBeNull()
  })

  it('delete in "…" is a ghost item like the others, in destructive text with an icon, after a separator', () => {
    setUser('MANAGER')
    renderRow(mk())
    openMenu()
    const menu = screen.getByRole('menu')
    const del = within(menu).getByRole('button', { name: 'product.delete' })
    const add = within(menu).getByRole('button', { name: 'menu.productMenusAddAction' })
    const shared = ['flex', 'justify-start', 'w-full', 'gap-1', 'px-2', 'text-sm']
    expect(add).toHaveClass(...shared)
    expect(del).toHaveClass(...shared, 'text-destructive')
    expect(del).not.toHaveClass('bg-destructive/15')
    expect(del.querySelector('svg')).not.toBeNull()
    expect(within(menu).getByRole('separator')).toBeInTheDocument()
    const sep = within(menu).getByRole('separator')
    expect(sep.compareDocumentPosition(del) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})
