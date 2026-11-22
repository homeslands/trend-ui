import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AxiosError, type AxiosResponse } from 'axios'

import vi_ from '@/locales/vi/product.json'

const dict = (vi_ as unknown as { product: Record<string, string> }).product
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (k: string, o?: Record<string, unknown>) =>
      (dict[k.replace('product.', '')] ?? k).replace(/\{\{(\w+)\}\}/g, (_, n) =>
        String(o?.[n] ?? ''),
      ),
  }),
}))

const navigate = vi.fn()
vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router-dom')>()),
  useNavigate: () => navigate,
}))

const query = (result: unknown) => ({
  data: { result },
  isLoading: false,
  isError: false,
  refetch: vi.fn(),
})
const BRANCHES = query([
  { slug: 'b1', name: 'Chi nhánh 1' },
  { slug: 'b2', name: 'Chi nhánh 2' },
])
const CHEF_AREAS: Record<string, ReturnType<typeof query>> = {
  b1: query([{ slug: 'ca1', name: 'Bếp nước' }]),
  b2: query([{ slug: 'ca2', name: 'Bếp bar' }]),
}
vi.mock('@/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks')>()),
  useSize: () => ({
    data: { result: [{ slug: 'm', name: 'M', description: '' }] },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useBranch: () => BRANCHES,
  useGetChefAreas: (slug: string) => CHEF_AREAS[slug],
}))

vi.mock('@/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api')>()),
  createProduct: vi.fn(),
  createProductVariant: vi.fn(),
  addMultipleProductsToChefArea: vi.fn(),
  uploadProductImage: vi.fn(),
  uploadMultipleProductImages: vi.fn(),
  getProductBySlug: vi.fn(),
  deleteProduct: vi.fn(),
}))

vi.mock('@/utils/toast', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/toast')>()),
  showErrorToast: vi.fn(),
}))

vi.mock('@/components/app/select', () => ({
  CatalogSelect: ({
    value,
    onChange,
  }: {
    value?: string
    onChange: (v: string) => void
  }) => (
    <select
      aria-label="catalog"
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="" />
      <option value="cafe">Cà phê</option>
    </select>
  ),
}))

import * as api from '@/api'
import { showErrorToast } from '@/utils/toast'
import { useUserStore } from '@/stores'
import type { IUserInfo } from '@/types'
import CreateProductDialog from '@/components/app/dialog/create-product-dialog'
import { ProductListActions } from '@/app/system/products/components/product-list-toolbar'

const mocked = vi.mocked(api)

const axiosErr = (statusCode: number, message = 'fail') =>
  new AxiosError('fail', undefined, undefined, undefined, {
    data: { statusCode, message },
    status: 400,
    statusText: 'Bad Request',
    headers: {},
    config: {},
  } as AxiosResponse)

const setRole = (role: string) =>
  useUserStore.setState({
    userInfo: {
      role: { name: role },
      branch: { slug: 'b1' },
    } as unknown as IUserInfo,
  })

const created = { result: { slug: 'p1', name: 'Cà phê sữa đá' } }

// Đồng hồ giả: "Tạo món" chỉ nhận click sau một khoảng ngắn kể từ khi vào bước Xem lại
let now = 0

function setup() {
  const onOpenChange = vi.fn()
  const client = new QueryClient()
  client.setQueryData(['catalogs'], {
    result: [{ slug: 'cafe', name: 'Cà phê' }],
  })
  const invalidate = vi.spyOn(client, 'invalidateQueries')
  render(
    <QueryClientProvider client={client}>
      <CreateProductDialog isOpen onOpenChange={onOpenChange} />
    </QueryClientProvider>,
  )
  return { onOpenChange, invalidate }
}

const next = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }))

const branchCheckbox = (name: string) =>
  screen.getByRole('checkbox', { name: `Bán ở ${name}` })

// Thông tin → Giá → Khu bếp (chi nhánh người tạo đã tích sẵn)
async function goToChefArea() {
  fireEvent.change(screen.getByPlaceholderText(dict.wizardNamePlaceholder), {
    target: { value: 'Cà phê sữa đá' },
  })
  fireEvent.change(screen.getByLabelText('catalog'), {
    target: { value: 'cafe' },
  })
  next()
  await screen.findByText(/chọn sẵn/)
  fireEvent.change(screen.getByLabelText(/Giá bán/), {
    target: { value: '35000' },
  })
  next()
  await waitFor(() => expect(branchCheckbox('Chi nhánh 1')).toBeChecked())
}

async function goToReview(
  images: File[] = [],
  pickBranches: (() => void) | null = null,
) {
  await goToChefArea()
  pickBranches?.()
  // Không tích chi nhánh nào thì nút là "Bỏ qua"
  fireEvent.click(screen.getByRole('button', { name: /^(Tiếp tục|Bỏ qua)$/ }))
  await screen.findByText(dict.wizardImagesDrop)
  if (images.length) {
    fireEvent.change(screen.getByLabelText(dict.wizardImagesDrop), {
      target: { files: images },
    })
    await screen.findByRole('button', { name: 'Tiếp tục' })
    next()
  } else {
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ qua' }))
  }
  await screen.findByRole('region', { name: dict.wizardStepInfo })
  now += 1000
}

const clickCreate = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Tạo món' }), {
    detail: 1,
  })

describe('CreateProductWizard submission', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    let n = 0
    now = 1_000_000
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    URL.createObjectURL = vi.fn(() => `blob:preview-${++n}`)
    URL.revokeObjectURL = vi.fn()
    mocked.createProduct.mockResolvedValue(created as never)
    mocked.createProductVariant.mockResolvedValue({} as never)
    mocked.addMultipleProductsToChefArea.mockResolvedValue({} as never)
    mocked.uploadProductImage.mockResolvedValue({} as never)
    mocked.uploadMultipleProductImages.mockResolvedValue({} as never)
    mocked.deleteProduct.mockResolvedValue({} as never)
    setRole('MANAGER')
  })
  afterEach(() => vi.restoreAllMocks())

  it('creates once on a fast double click, shows the done screen and opens the item', async () => {
    const { onOpenChange, invalidate } = setup()
    await goToReview()
    clickCreate()
    clickCreate()

    expect(
      await screen.findByText('Đã tạo món Cà phê sữa đá'),
    ).toBeInTheDocument()
    expect(mocked.createProduct).toHaveBeenCalledTimes(1)
    expect(mocked.createProductVariant).toHaveBeenCalledTimes(1)
    expect(mocked.createProductVariant).toHaveBeenCalledWith({
      price: 35000,
      costPrice: undefined,
      size: 'm',
      product: 'p1',
    })
    expect(mocked.uploadProductImage).not.toHaveBeenCalled()
    expect(screen.getByText('Size M: 35,000 đ')).toBeInTheDocument()
    expect(
      screen.getByText(`${dict.wizardDoneChefAreas} Chi nhánh 1 – Bếp nước`),
    ).toBeInTheDocument()
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['products'] })

    fireEvent.click(screen.getByRole('button', { name: 'Xem món' }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(navigate).toHaveBeenCalledWith('/system/product/p1')
  })

  it('nothing entered yet: a click outside, Esc or Huỷ closes straight away', async () => {
    const { onOpenChange } = setup()
    // Radix gắn listener "bấm ra ngoài" sau một tick
    await new Promise((r) => setTimeout(r, 0))
    fireEvent.focusIn(document.body)
    expect(onOpenChange).not.toHaveBeenCalled()
    fireEvent.pointerDown(document.body)
    expect(onOpenChange).toHaveBeenCalledWith(false)
    onOpenChange.mockClear()
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(onOpenChange).toHaveBeenCalledWith(false)
    onOpenChange.mockClear()
    fireEvent.click(screen.getByRole('button', { name: 'Huỷ' }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(screen.queryByText(dict.wizardDiscardTitle)).not.toBeInTheDocument()
  })

  it('with input entered: a click outside asks to keep editing or discard', async () => {
    const { onOpenChange } = setup()
    await new Promise((r) => setTimeout(r, 0))
    fireEvent.change(screen.getByPlaceholderText(dict.wizardNamePlaceholder), {
      target: { value: 'Cà phê sữa đá' },
    })

    fireEvent.pointerDown(document.body)
    const confirm = await screen.findByRole('alertdialog')
    expect(within(confirm).getByText(dict.wizardDiscardTitle)).toBeInTheDocument()
    expect(onOpenChange).not.toHaveBeenCalled()

    // "Tiếp tục tạo món" → về wizard, dữ liệu còn nguyên
    fireEvent.click(
      within(confirm).getByRole('button', { name: dict.wizardDiscardContinue }),
    )
    await waitFor(() =>
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument(),
    )
    expect(onOpenChange).not.toHaveBeenCalled()
    expect(screen.getByPlaceholderText(dict.wizardNamePlaceholder)).toHaveValue(
      'Cà phê sữa đá',
    )

    // Esc và "Huỷ" cũng hỏi lại; "Huỷ bỏ" mới đóng
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument()
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: dict.wizardDiscardConfirm,
      }),
    )
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('"Huỷ" with input entered asks first', async () => {
    const { onOpenChange } = setup()
    fireEvent.change(screen.getByPlaceholderText(dict.wizardNamePlaceholder), {
      target: { value: 'Trà' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Huỷ' }))
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument()
    expect(onOpenChange).not.toHaveBeenCalled()
  })

  it('"Tạo món khác" resets the wizard to an empty step 1', async () => {
    setup()
    await goToReview()
    clickCreate()
    fireEvent.click(await screen.findByRole('button', { name: 'Tạo món khác' }))
    expect(screen.getByPlaceholderText(dict.wizardNamePlaceholder)).toHaveValue(
      '',
    )
    // Lần sau tới bước Khu bếp lại tích sẵn chi nhánh người tạo
    await goToChefArea()
    expect(branchCheckbox('Chi nhánh 2')).not.toBeChecked()
  })

  it('no branch selected: the done screen says no chef area was assigned', async () => {
    setup()
    await goToReview([], () => fireEvent.click(branchCheckbox('Chi nhánh 1')))
    clickCreate()
    expect(
      await screen.findByText('Đã tạo món Cà phê sữa đá'),
    ).toBeInTheDocument()
    expect(screen.getByText(dict.wizardReviewNoChefArea)).toBeInTheDocument()
    expect(mocked.addMultipleProductsToChefArea).not.toHaveBeenCalled()
  })

  it('a chef area failure keeps the dialog closable; retry only assigns the missing branch', async () => {
    mocked.addMultipleProductsToChefArea
      .mockResolvedValueOnce({} as never)
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValue({} as never)
    const { onOpenChange } = setup()
    await goToReview([], () => fireEvent.click(branchCheckbox('Chi nhánh 2')))
    clickCreate()

    const retry = await screen.findByRole('button', { name: 'Thử lại' })
    expect(screen.getByText('Gán khu bếp (2 chi nhánh)')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Món đã tạo và có giá nhưng chưa gán xong khu bếp',
    )
    expect(
      screen.queryByRole('button', { name: 'Xóa món vừa tạo' }),
    ).not.toBeInTheDocument()
    // Không chặn đóng: nút ✕ còn, Esc đóng được
    expect(screen.getByRole('dialog')).not.toHaveClass('[&>button]:hidden')
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument()
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(onOpenChange).toHaveBeenCalledWith(false)
    onOpenChange.mockClear()
    fireEvent.click(
      screen.getByRole('button', { name: 'Đóng, gán khu bếp sau' }),
    )
    expect(onOpenChange).toHaveBeenCalledWith(false)

    fireEvent.click(retry)
    expect(
      await screen.findByText('Đã tạo món Cà phê sữa đá'),
    ).toBeInTheDocument()
    expect(mocked.createProduct).toHaveBeenCalledTimes(1)
    expect(mocked.createProductVariant).toHaveBeenCalledTimes(1)
    expect(mocked.addMultipleProductsToChefArea).toHaveBeenCalledTimes(3)
    expect(
      mocked.addMultipleProductsToChefArea.mock.calls.map((c) => c[0]),
    ).toEqual([
      { chefArea: 'ca1', products: ['p1'] },
      { chefArea: 'ca2', products: ['p1'] },
      { chefArea: 'ca2', products: ['p1'] },
    ])
    expect(
      screen.getByText(
        `${dict.wizardDoneChefAreas} Chi nhánh 1 – Bếp nước, Chi nhánh 2 – Bếp bar`,
      ),
    ).toBeInTheDocument()
  })

  it('a chef area failure with images warns that closing drops the chosen images', async () => {
    mocked.addMultipleProductsToChefArea.mockRejectedValue(new Error('network'))
    setup()
    const png = new File(['x'], 'a.png', { type: 'image/png' })
    await goToReview([png])
    clickCreate()
    await screen.findByRole('button', { name: 'Thử lại' })
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('1 ảnh cũng chưa được tải lên')
    expect(alert).toHaveTextContent('ảnh đã chọn sẽ không được lưu')
    expect(mocked.uploadProductImage).not.toHaveBeenCalled()
  })

  it('a chef area failure without images keeps the original notice', async () => {
    mocked.addMultipleProductsToChefArea.mockRejectedValue(new Error('network'))
    setup()
    await goToReview()
    clickCreate()
    await screen.findByRole('button', { name: 'Thử lại' })
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent(dict.wizardChefAreasFailedNotice)
    expect(alert).not.toHaveTextContent('ảnh')
  })

  it('a duplicate name returns to step 1 with the error under the name field', async () => {
    mocked.createProduct.mockRejectedValue(axiosErr(115001))
    setup()
    await goToReview()
    clickCreate()

    expect(await screen.findByText('Tên món đã tồn tại')).toBeInTheDocument()
    expect(screen.getByPlaceholderText(dict.wizardNamePlaceholder)).toHaveValue(
      'Cà phê sữa đá',
    )
    expect(showErrorToast).not.toHaveBeenCalled()
    expect(mocked.createProductVariant).not.toHaveBeenCalled()
  })

  it('other product errors return to step 1 and toast by code', async () => {
    mocked.createProduct.mockRejectedValue(axiosErr(115002, 'bad catalog'))
    setup()
    await goToReview()
    clickCreate()

    await screen.findByPlaceholderText(dict.wizardNamePlaceholder)
    expect(showErrorToast).toHaveBeenCalledWith(115002, 'bad catalog')
  })

  it('a variant failure blocks closing; retry only re-creates the missing size', async () => {
    mocked.createProductVariant
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValue({} as never)
    const { onOpenChange } = setup()
    await goToReview()
    clickCreate()

    const retry = await screen.findByRole('button', { name: 'Thử lại' })
    expect(
      screen.getByRole('button', { name: 'Xóa món vừa tạo' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: dict.wizardClose }),
    ).not.toBeInTheDocument()
    expect(screen.getByRole('dialog')).toHaveClass('[&>button]:hidden')
    // Esc và nút ✕ mặc định đều không đóng được
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onOpenChange).not.toHaveBeenCalled()

    fireEvent.click(retry)
    expect(
      await screen.findByText('Đã tạo món Cà phê sữa đá'),
    ).toBeInTheDocument()
    expect(mocked.createProduct).toHaveBeenCalledTimes(1)
    expect(mocked.createProductVariant).toHaveBeenCalledTimes(2)
    expect(mocked.createProductVariant.mock.calls[1][0]).toMatchObject({
      size: 'm',
      product: 'p1',
    })
  })

  it('"Xóa món vừa tạo" deletes the item and returns to review with data kept', async () => {
    mocked.createProductVariant.mockRejectedValue(new Error('network'))
    setup()
    await goToReview()
    clickCreate()

    fireEvent.click(
      await screen.findByRole('button', { name: 'Xóa món vừa tạo' }),
    )
    await waitFor(() => expect(mocked.deleteProduct).toHaveBeenCalledWith('p1'))
    const info = await screen.findByRole('region', {
      name: dict.wizardStepInfo,
    })
    expect(info).toHaveTextContent('Cà phê sữa đá')
    expect(screen.getByRole('button', { name: 'Tạo món' })).toBeInTheDocument()
  })

  it('a failed delete warns about the missing price and allows closing', async () => {
    mocked.createProductVariant.mockRejectedValue(new Error('network'))
    mocked.deleteProduct.mockRejectedValue(new Error('network'))
    const { onOpenChange } = setup()
    await goToReview()
    clickCreate()

    fireEvent.click(
      await screen.findByRole('button', { name: 'Xóa món vừa tạo' }),
    )
    expect(
      await screen.findByText(
        'Món Cà phê sữa đá chưa có giá, cần thêm giá ở trang chi tiết món',
      ),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: dict.wizardClose }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('an image failure offers retry and "Đóng, thêm ảnh sau"', async () => {
    mocked.uploadProductImage.mockRejectedValue(new Error('network'))
    const { onOpenChange } = setup()
    await goToReview([new File(['x'], 'a.png', { type: 'image/png' })])
    clickCreate()

    expect(
      await screen.findByRole('button', { name: 'Thử lại' }),
    ).toBeInTheDocument()
    // Lỗi khi gửi: thanh bước dừng ở "Xem lại", không đánh dấu xong cả 5 bước
    expect(screen.getByText(dict.wizardStepReview).closest('li')).toHaveAttribute(
      'aria-current',
      'step',
    )
    fireEvent.click(screen.getByRole('button', { name: 'Đóng, thêm ảnh sau' }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('SUPER_ADMIN cannot add images on step 4 and no upload runs', async () => {
    setRole('SUPER_ADMIN')
    setup()
    fireEvent.change(screen.getByPlaceholderText(dict.wizardNamePlaceholder), {
      target: { value: 'Cà phê sữa đá' },
    })
    fireEvent.change(screen.getByLabelText('catalog'), {
      target: { value: 'cafe' },
    })
    next()
    await screen.findByText(/chọn sẵn/)
    fireEvent.change(screen.getByLabelText(/Giá bán/), {
      target: { value: '35000' },
    })
    next()
    await waitFor(() => expect(branchCheckbox('Chi nhánh 1')).toBeChecked())
    next()

    expect(await screen.findByText(dict.wizardImagesNotAllowed)).toBeInTheDocument()
    const input = screen.getByLabelText(dict.wizardImagesDrop)
    expect(input).toBeDisabled()
    fireEvent.change(input, {
      target: { files: [new File(['x'], 'a.png', { type: 'image/png' })] },
    })
    expect(
      screen.queryByRole('list', { name: dict.wizardStepImages }),
    ).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Bỏ qua' }))
    await screen.findByRole('region', { name: dict.wizardStepInfo })
    now += 1000
    clickCreate()
    expect(
      await screen.findByText('Đã tạo món Cà phê sữa đá'),
    ).toBeInTheDocument()
    expect(mocked.uploadProductImage).not.toHaveBeenCalled()
    expect(mocked.uploadMultipleProductImages).not.toHaveBeenCalled()
  })

  it('a 403 on images explains the permission and offers no retry', async () => {
    mocked.uploadProductImage.mockRejectedValue(
      new AxiosError('forbidden', undefined, undefined, undefined, {
        data: { message: 'Forbidden resource' },
        status: 403,
        statusText: 'Forbidden',
        headers: {},
        config: {},
      } as AxiosResponse),
    )
    const { onOpenChange } = setup()
    await goToReview([new File(['x'], 'a.png', { type: 'image/png' })])
    clickCreate()

    expect(await screen.findByText(dict.wizardImagesNotAllowed)).toBeInTheDocument()
    expect(screen.queryByText(dict.wizardJobFailed)).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Thử lại' }),
    ).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Đóng, thêm ảnh sau' }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })
})

describe('ProductListActions role gate (＋ Thêm món + Excel tools)', () => {
  const renderAs = (role: string) => {
    useUserStore.setState({
      userInfo: { role: { name: role } } as unknown as IUserInfo,
    })
    const onCreate = vi.fn()
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ProductListActions onCreate={onCreate} />
      </QueryClientProvider>,
    )
    return { onCreate }
  }
  const openTools = () =>
    fireEvent.keyDown(screen.getByRole('button', { name: dict.listExcelTools }), {
      key: 'Enter',
    })

  it('hides "＋ Thêm món" for STAFF but keeps the Excel tools', async () => {
    renderAs('STAFF')
    expect(
      screen.queryByRole('button', { name: dict.listCreate }),
    ).not.toBeInTheDocument()
    openTools()
    expect(
      await screen.findByRole('menuitem', { name: dict.importProducts }),
    ).toBeInTheDocument()
  })

  it.each(['MANAGER', 'ADMIN', 'STAFF', 'WAITER', 'CHEF'])(
    '%s: Excel menu has import, export all and the template',
    async (role) => {
      renderAs(role)
      openTools()
      expect(
        await screen.findByRole('menuitem', { name: dict.importProducts }),
      ).toBeInTheDocument()
      expect(
        screen.getByRole('menuitem', { name: dict.exportAllProducts }),
      ).toBeInTheDocument()
      expect(
        screen.getByRole('menuitem', { name: dict.exportProductImportTemplate }),
      ).toBeInTheDocument()
    },
  )

  it('SUPER_ADMIN: Excel menu only offers the template (BE rejects import / export all)', async () => {
    renderAs('SUPER_ADMIN')
    expect(screen.getByRole('button', { name: dict.listCreate })).toBeInTheDocument()
    openTools()
    expect(
      await screen.findByRole('menuitem', {
        name: dict.exportProductImportTemplate,
      }),
    ).toBeInTheDocument()
    expect(screen.getAllByRole('menuitem')).toHaveLength(1)
    expect(
      screen.queryByRole('menuitem', { name: dict.importProducts }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('menuitem', { name: dict.exportAllProducts }),
    ).not.toBeInTheDocument()
  })

  it('shows "＋ Thêm món" for MANAGER; the Excel menu has no create item', async () => {
    const { onCreate } = renderAs('MANAGER')
    fireEvent.click(screen.getByRole('button', { name: dict.listCreate }))
    expect(onCreate).toHaveBeenCalled()
    openTools()
    expect(
      await screen.findByRole('menuitem', { name: dict.importProducts }),
    ).toBeInTheDocument()
    expect(screen.getAllByRole('menuitem')).toHaveLength(3)
    expect(
      screen.queryByRole('menuitem', { name: dict.create }),
    ).not.toBeInTheDocument()
  })
})
