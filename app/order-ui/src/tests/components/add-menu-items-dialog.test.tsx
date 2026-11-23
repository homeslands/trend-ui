import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen, fireEvent, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import viMenu from '@/locales/vi/menu.json'
import AddMenuItemsDialog from '@/components/app/dialog/add-menu-items-dialog'
import { IProduct } from '@/types'
import { ROUTE } from '@/constants'
import { formatCurrency } from '@/utils'

// t thật theo file dịch vi để test đọc được như giao diện
const translate = (key: string, opts?: Record<string, unknown>) => {
  const text = key
    .split('.')
    .reduce<unknown>(
      (obj, k) => (obj as Record<string, unknown> | undefined)?.[k],
      viMenu,
    )
  if (typeof text !== 'string') return key
  return text.replace(/\{\{(\w+)\}\}/g, (_, name) => String(opts?.[name] ?? ''))
}

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: translate, i18n: { language: 'vi' } }),
}))

const { useProducts, addState, showToast, navigate } = vi.hoisted(() => ({
  useProducts: vi.fn(),
  addState: { mutate: vi.fn(), isPending: false },
  showToast: vi.fn(),
  navigate: vi.fn(),
}))

vi.mock('@/hooks', () => ({
  useProducts: (...args: unknown[]) => useProducts(...args),
  useCatalogs: () => ({
    data: {
      result: [
        { slug: 'c-drink', name: 'Đồ uống' },
        { slug: 'c-food', name: 'Đồ ăn' },
      ],
    },
  }),
  useAddMenuItems: () => addState,
}))

vi.mock('@/utils', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils')>()
  return { ...actual, showToast }
})

vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router-dom')>()
  return { ...actual, useNavigate: () => navigate }
})

const product = (
  slug: string,
  name: string,
  isLimit: boolean,
  catalog: string,
  prices: number[] = [30000],
): IProduct =>
  ({
    slug,
    name,
    isLimit,
    image: '',
    catalog: { slug: catalog, name: catalog },
    variants: prices.map((price) => ({ price })),
  }) as unknown as IProduct

const PRODUCTS = [
  product('p-cafe', 'Cà phê sữa', true, 'c-drink', [35000, 25000]),
  product('p-tra', 'Trà đào', false, 'c-drink'),
  product('p-banh', 'Bánh mì', true, 'c-food'),
  product('p-xoi', 'Xôi gà', false, 'c-food'),
]

const onAdded = vi.fn()

const renderDialog = (existingProductSlugs?: string[]) => {
  const client = new QueryClient()
  render(
    <QueryClientProvider client={client}>
      <AddMenuItemsDialog
        branchSlug="b1"
        menuSlug="m1"
        onAdded={onAdded}
        existingProductSlugs={existingProductSlugs}
      />
    </QueryClientProvider>,
  )
  fireEvent.click(screen.getByRole('button', { name: /Thêm món/ }))
}

const row = (name: string) => screen.getByRole('option', { name: new RegExp(name) })
const selectedPanel = () => screen.getByTestId('add-items-selected')
const submitButton = () =>
  screen.getByRole('button', { name: /^(Thêm \d+ món|Chọn món để thêm)$/ })

describe('AddMenuItemsDialog', () => {
  beforeEach(() => {
    useProducts.mockReset()
    useProducts.mockReturnValue({
      data: { result: { items: PRODUCTS } },
      isLoading: false,
    })
    addState.mutate = vi.fn()
    addState.isPending = false
    showToast.mockReset()
    navigate.mockReset()
    onAdded.mockReset()
  })

  it('loads products not yet in the menu that can be added for the branch', () => {
    renderDialog()
    expect(useProducts).toHaveBeenLastCalledWith(
      {
        branch: 'b1',
        menu: 'm1',
        inMenu: false,
        isPossibleCreateMenuItemForBranch: true,
        hasPaging: false,
      },
      true,
    )
    expect(screen.getAllByRole('option')).toHaveLength(4)
    // giá thấp nhất + nhãn giới hạn
    expect(within(row('Cà phê sữa')).getByText(formatCurrency(25000))).toBeInTheDocument()
    expect(within(row('Cà phê sữa')).getByText('Giới hạn')).toBeInTheDocument()
    expect(within(row('Trà đào')).queryByText('Giới hạn')).not.toBeInTheDocument()
  })

  it('searches ignoring case and Vietnamese marks, and filters by catalog', () => {
    renderDialog()
    fireEvent.change(screen.getByPlaceholderText('Tìm món để thêm'), {
      target: { value: 'CA PHE' },
    })
    expect(screen.getAllByRole('option')).toHaveLength(1)
    expect(row('Cà phê sữa')).toBeInTheDocument()

    fireEvent.change(screen.getByPlaceholderText('Tìm món để thêm'), {
      target: { value: '' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Đồ ăn/ }))
    const names = screen.getAllByRole('option').map((o) => o.textContent)
    expect(names).toHaveLength(2)
    expect(names.join()).toContain('Bánh mì')
    expect(names.join()).toContain('Xôi gà')
    expect(screen.getByRole('button', { name: /Đồ ăn/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('selects by clicking a row or pressing Space, in click order, with default stock 20', () => {
    renderDialog()
    fireEvent.click(row('Trà đào'))
    fireEvent.keyDown(row('Cà phê sữa'), { key: ' ' })

    expect(row('Trà đào')).toHaveAttribute('aria-selected', 'true')
    expect(row('Cà phê sữa')).toHaveAttribute('aria-selected', 'true')

    const panel = selectedPanel()
    expect(within(panel).getByText('Đã chọn (2)')).toBeInTheDocument()
    const text = panel.textContent ?? ''
    expect(text.indexOf('Trà đào')).toBeLessThan(text.indexOf('Cà phê sữa'))
    expect(
      within(panel).getByLabelText('Số lượng mỗi ngày của Cà phê sữa'),
    ).toHaveValue('20')
    expect(within(panel).getByText('Không giới hạn')).toBeInTheDocument()
    expect(submitButton()).toHaveTextContent('Thêm 2 món')
    expect(screen.getByText('2 món · 1 món có giới hạn')).toBeInTheDocument()

    // bấm lại → bỏ chọn
    fireEvent.click(row('Trà đào'))
    expect(row('Trà đào')).toHaveAttribute('aria-selected', 'false')
    expect(within(selectedPanel()).getByText('Đã chọn (1)')).toBeInTheDocument()
  })

  it('removes with ✕ and clears all', () => {
    renderDialog()
    fireEvent.click(row('Trà đào'))
    fireEvent.click(row('Xôi gà'))
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ Trà đào' }))
    expect(within(selectedPanel()).getByText('Đã chọn (1)')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ chọn hết' }))
    expect(screen.getByText('Chưa chọn món nào.')).toBeInTheDocument()
    expect(submitButton()).toHaveTextContent('Chọn món để thêm')
    expect(submitButton()).toBeDisabled()
  })

  it('"Chọn tất cả" selects every visible product (keeps earlier picks first), then turns into "Bỏ chọn"', () => {
    renderDialog()
    fireEvent.click(row('Xôi gà'))
    fireEvent.click(screen.getByRole('button', { name: 'Chọn tất cả 4 món' }))

    for (const name of ['Cà phê sữa', 'Trà đào', 'Bánh mì', 'Xôi gà']) {
      expect(row(name)).toHaveAttribute('aria-selected', 'true')
    }
    const panel = selectedPanel()
    expect(within(panel).getByText('Đã chọn (4)')).toBeInTheDocument()
    const text = panel.textContent ?? ''
    // món chọn trước giữ chỗ đầu, phần còn lại theo thứ tự danh sách
    expect(text.indexOf('Xôi gà')).toBeLessThan(text.indexOf('Cà phê sữa'))
    expect(text.indexOf('Cà phê sữa')).toBeLessThan(text.indexOf('Bánh mì'))
    // món có giới hạn nhận số lượng mặc định
    expect(within(panel).getByLabelText('Số lượng mỗi ngày của Bánh mì')).toHaveValue('20')
    expect(submitButton()).toHaveTextContent('Thêm 4 món')

    fireEvent.click(screen.getByRole('button', { name: 'Bỏ chọn 4 món' }))
    expect(screen.getByText('Chưa chọn món nào.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Chọn tất cả 4 món' })).toBeInTheDocument()
  })

  it('"Chọn tất cả" only affects the filtered list (catalog / search)', () => {
    renderDialog()
    fireEvent.click(row('Trà đào'))
    fireEvent.click(screen.getByRole('button', { name: /Đồ ăn/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Chọn tất cả 2 món' }))
    expect(within(selectedPanel()).getByText('Đã chọn (3)')).toBeInTheDocument()

    // bỏ chọn chỉ gỡ các món đang hiện, giữ Trà đào
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ chọn 2 món' }))
    const panel = selectedPanel()
    expect(within(panel).getByText('Đã chọn (1)')).toBeInTheDocument()
    expect(panel.textContent).toContain('Trà đào')

    // tìm không ra món nào → không có nút
    fireEvent.change(screen.getByPlaceholderText('Tìm món để thêm'), {
      target: { value: 'pizza' },
    })
    expect(screen.queryByRole('button', { name: /^Chọn tất cả/ })).not.toBeInTheDocument()
  })

  it('"Chọn tất cả" is disabled while showing placeholder data of another menu', () => {
    useProducts.mockReturnValue({
      data: { result: { items: PRODUCTS } },
      isLoading: false,
      isFetching: true,
      isPlaceholderData: true,
    })
    renderDialog()
    expect(screen.getByRole('button', { name: 'Chọn tất cả 4 món' })).toBeDisabled()
  })

  it('offers "apply same number" only with ≥ 2 limited items', () => {
    renderDialog()
    fireEvent.click(row('Cà phê sữa'))
    fireEvent.click(row('Trà đào'))
    expect(screen.queryByText('Đặt 2 món giới hạn cùng số')).not.toBeInTheDocument()

    fireEvent.click(row('Bánh mì'))
    expect(screen.getByText('Đặt 2 món giới hạn cùng số')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Đặt 2 món giới hạn cùng số'), {
      target: { value: '35' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Áp dụng' }))
    expect(screen.getByLabelText('Số lượng mỗi ngày của Cà phê sữa')).toHaveValue('35')
    expect(screen.getByLabelText('Số lượng mỗi ngày của Bánh mì')).toHaveValue('35')
  })

  it('disables submit while a stock input is invalid', () => {
    renderDialog()
    fireEvent.click(row('Cà phê sữa'))
    const input = screen.getByLabelText('Số lượng mỗi ngày của Cà phê sữa')

    fireEvent.change(input, { target: { value: '' } })
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(submitButton()).toBeDisabled()

    fireEvent.change(input, { target: { value: '0' } })
    expect(submitButton()).toBeDisabled()

    fireEvent.change(input, { target: { value: '15' } })
    expect(input).toHaveAttribute('aria-invalid', 'false')
    expect(submitButton()).toBeEnabled()
  })

  it('submits isLimit per product (limited → entered number, unlimited → 0), then toasts, closes and calls onAdded', () => {
    renderDialog()
    fireEvent.click(row('Cà phê sữa'))
    fireEvent.click(row('Trà đào'))
    fireEvent.change(screen.getByLabelText('Số lượng mỗi ngày của Cà phê sữa'), {
      target: { value: '12' },
    })
    fireEvent.click(submitButton())

    expect(addState.mutate).toHaveBeenCalledTimes(1)
    const [payload, opts] = addState.mutate.mock.calls[0]
    expect(payload).toEqual([
      {
        menuSlug: 'm1',
        productSlug: 'p-cafe',
        productName: 'Cà phê sữa',
        defaultStock: 12,
        isLimit: true,
      },
      {
        menuSlug: 'm1',
        productSlug: 'p-tra',
        productName: 'Trà đào',
        defaultStock: 0,
        isLimit: false,
      },
    ])

    act(() => opts.onSuccess())
    expect(showToast).toHaveBeenCalledWith('Đã thêm 2 món vào thực đơn')
    expect(onAdded).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('Thêm món vào thực đơn')).not.toBeInTheDocument()

    // mở lại → lựa chọn đã xoá
    fireEvent.click(screen.getByRole('button', { name: /Thêm món/ }))
    expect(screen.getByText('Chưa chọn món nào.')).toBeInTheDocument()
  })

  it('asks before closing when items are selected', () => {
    renderDialog()
    fireEvent.click(screen.getByRole('button', { name: 'Huỷ' }))
    // chưa chọn → đóng ngay
    expect(screen.queryByText('Thêm món vào thực đơn')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Thêm món/ }))
    fireEvent.click(row('Trà đào'))
    fireEvent.click(screen.getByRole('button', { name: 'Huỷ' }))
    expect(screen.getByText('Bỏ các món đã chọn?')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục chọn' }))
    expect(screen.queryByText('Bỏ các món đã chọn?')).not.toBeInTheDocument()
    expect(within(selectedPanel()).getByText('Đã chọn (1)')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Huỷ' }))
    fireEvent.click(screen.getByRole('button', { name: 'Huỷ bỏ' }))
    expect(screen.queryByText('Thêm món vào thực đơn')).not.toBeInTheDocument()
  })

  it('"Mở trang khu bếp →" closes and navigates to the chef area page', () => {
    renderDialog()
    fireEvent.click(row('Trà đào'))
    fireEvent.click(screen.getByRole('button', { name: 'Mở trang khu bếp →' }))
    expect(navigate).toHaveBeenCalledWith(ROUTE.STAFF_CHEF_AREA_MANAGEMENT)
    expect(screen.queryByText('Thêm món vào thực đơn')).not.toBeInTheDocument()
    expect(screen.queryByText('Bỏ các món đã chọn?')).not.toBeInTheDocument()
  })

  it('hides products already in the menu (list and catalog counts)', () => {
    renderDialog(['p-tra'])
    const names = screen.getAllByRole('option').map((o) => o.textContent ?? '')
    expect(names).toHaveLength(3)
    expect(names.join()).not.toContain('Trà đào')
    expect(screen.getByRole('button', { name: /^Tất cả/ })).toHaveTextContent('3')
    expect(screen.getByRole('button', { name: /^Đồ uống/ })).toHaveTextContent('1')
  })

  it('blocks selection while showing placeholder data of another menu', () => {
    useProducts.mockReturnValue({
      data: { result: { items: PRODUCTS } },
      isLoading: false,
      isFetching: true,
      isPlaceholderData: true,
    })
    renderDialog()
    expect(screen.getByRole('listbox')).toHaveAttribute('aria-busy', 'true')
    expect(row('Trà đào')).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(row('Trà đào'))
    fireEvent.keyDown(row('Cà phê sữa'), { key: ' ' })
    expect(screen.getByText('Chưa chọn món nào.')).toBeInTheDocument()
  })

  it('shows a loading label (not "…") while products load', () => {
    useProducts.mockReturnValue({ data: undefined, isLoading: true })
    renderDialog()
    const status = within(screen.getByRole('listbox')).getByRole('status')
    expect(status).toHaveTextContent('common.loading')
    expect(screen.queryByText('…')).not.toBeInTheDocument()
  })

  it('marks invalid stock inputs (row and bulk) and links them to the footer error', () => {
    renderDialog()
    fireEvent.click(row('Cà phê sữa'))
    fireEvent.click(row('Bánh mì'))
    const rowInput = screen.getByLabelText('Số lượng mỗi ngày của Cà phê sữa')
    expect(rowInput).not.toHaveAttribute('aria-describedby')

    fireEvent.change(rowInput, { target: { value: '' } })
    expect(rowInput).toHaveAccessibleDescription('Nhập số từ 1 trở lên.')

    fireEvent.change(rowInput, { target: { value: '5' } })
    const bulk = screen.getByLabelText('Đặt 2 món giới hạn cùng số')
    fireEvent.change(bulk, { target: { value: '' } })
    expect(bulk).toHaveAttribute('aria-invalid', 'true')
    expect(bulk.className).toMatch(/border-destructive/)
    expect(bulk).toHaveAccessibleDescription('Nhập số từ 1 trở lên.')
  })

  it('keeps the dialog and selection when adding fails', () => {
    addState.mutate = vi.fn((_payload, opts?: { onError?: (e: Error) => void }) =>
      opts?.onError?.(new Error('fail')),
    )
    renderDialog()
    fireEvent.click(row('Trà đào'))
    fireEvent.click(submitButton())
    expect(addState.mutate).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Thêm món vào thực đơn')).toBeInTheDocument()
    expect(within(selectedPanel()).getByText('Đã chọn (1)')).toBeInTheDocument()
    expect(onAdded).not.toHaveBeenCalled()
    expect(showToast).not.toHaveBeenCalled()
  })

  it('cannot be closed while adding (Huỷ disabled, Esc ignored)', () => {
    renderDialog()
    fireEvent.click(row('Trà đào'))
    addState.isPending = true
    // render lại với isPending mới
    fireEvent.click(row('Xôi gà'))
    expect(screen.getByRole('button', { name: 'Huỷ' })).toBeDisabled()
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(screen.getByText('Thêm món vào thực đơn')).toBeInTheDocument()
    expect(screen.queryByText('Bỏ các món đã chọn?')).not.toBeInTheDocument()
  })
})
