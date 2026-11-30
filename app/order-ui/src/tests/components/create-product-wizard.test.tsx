import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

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

vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router-dom')>()),
  useNavigate: () => vi.fn(),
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
vi.mock('@/hooks', () => ({
  useSize: () => ({
    data: { result: [{ slug: 'm', name: 'M', description: '' }] },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useBranch: () => BRANCHES,
  useGetChefAreas: (slug: string) => CHEF_AREAS[slug],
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

// Dialog thêm vào thực đơn: thay bằng bản giả hiện props (dialog thật có test riêng)
vi.mock('@/components/app/dialog/product-menus-dialog', () => ({
  default: (props: {
    product: { slug: string; name: string; isLimit: boolean }
    mode: string
    branchSlug: string
    open?: boolean
  }) =>
    props.open ? (
      <div data-testid="product-menus-dialog">
        {[
          props.mode,
          props.branchSlug,
          props.product.slug,
          props.product.name,
          String(props.product.isLimit),
        ].join('|')}
      </div>
    ) : null,
}))

import * as api from '@/api'
import { useUserStore } from '@/stores'
import type { IUserInfo } from '@/types'
import CreateProductWizard from '@/components/app/form/create-product-wizard/create-product-wizard'

const mocked = vi.mocked(api)

const img = (name: string) => new File(['x'], name, { type: 'image/png' })

function setup() {
  const onClose = vi.fn()
  const client = new QueryClient()
  client.setQueryData(['catalogs'], {
    result: [{ slug: 'cafe', name: 'Cà phê' }],
  })
  const utils = render(
    <QueryClientProvider client={client}>
      <CreateProductWizard onClose={onClose} />
    </QueryClientProvider>,
  )
  return { ...utils, onClose }
}

const next = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }))
const fileInput = () =>
  screen.getByLabelText(dict.wizardImagesDrop) as HTMLInputElement
const thumbNames = () =>
  within(screen.getByRole('list', { name: dict.wizardStepImages }))
    .getAllByRole('img')
    .map((el) => el.getAttribute('alt'))

async function fillInfo() {
  fireEvent.change(screen.getByPlaceholderText(dict.wizardNamePlaceholder), {
    target: { value: 'Cà phê sữa đá' },
  })
  fireEvent.change(screen.getByLabelText('catalog'), {
    target: { value: 'cafe' },
  })
  next()
  await screen.findByText(/chọn sẵn/)
}

const branchCheckbox = (name: string) =>
  screen.getByRole('checkbox', { name: `Bán ở ${name}` })

// Giá → bước Khu bếp
async function fillPrice() {
  fireEvent.change(screen.getByLabelText(/Giá bán/), {
    target: { value: '35000' },
  })
  next()
  await screen.findByRole('checkbox', { name: 'Bán ở Chi nhánh 1' })
}

// Khu bếp (giữ chi nhánh tích sẵn) → bước Ảnh
async function passChefArea() {
  await waitFor(() => expect(branchCheckbox('Chi nhánh 1')).toBeChecked())
  next()
  await screen.findByText(dict.wizardImagesDrop)
}

const currentStep = () => document.querySelector('[aria-current="step"]')

// Đồng hồ giả: "Tạo món" chỉ nhận click sau một khoảng ngắn kể từ khi vào bước Xem lại
let now = 0
const wait = (ms: number) => {
  now += ms
}

describe('CreateProductWizard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    let n = 0
    now = 1_000_000
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    URL.createObjectURL = vi.fn(() => `blob:preview-${++n}`)
    URL.revokeObjectURL = vi.fn()
    mocked.createProduct.mockResolvedValue({
      result: { slug: 'p1' },
    } as never)
    mocked.createProductVariant.mockResolvedValue({} as never)
    mocked.addMultipleProductsToChefArea.mockResolvedValue({} as never)
    mocked.uploadProductImage.mockResolvedValue({} as never)
    mocked.uploadMultipleProductImages.mockResolvedValue({} as never)
    useUserStore.setState({
      userInfo: {
        role: { name: 'MANAGER' },
        branch: { slug: 'b1' },
      } as unknown as IUserInfo,
    })
  })
  afterEach(() => vi.restoreAllMocks())

  it('stays on step 1 and shows errors when the name is empty', async () => {
    setup()
    next()
    expect(await screen.findByText(dict.wizardNameRequired)).toBeInTheDocument()
    expect(
      screen.getByPlaceholderText(dict.wizardNamePlaceholder),
    ).toBeInTheDocument()
  })

  it('only lets the user jump back to steps already passed', async () => {
    setup()
    expect(
      screen.queryByRole('button', { name: /Quay về bước/ }),
    ).not.toBeInTheDocument()
    await fillInfo()
    expect(
      screen.getByRole('button', { name: 'Quay về bước Thông tin' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Quay về bước Ảnh' }),
    ).not.toBeInTheDocument()
  })

  it('walks all steps, keeps data when jumping back and submits the input', async () => {
    setup()
    await fillInfo()
    await fillPrice()
    await passChefArea()

    // Bước 4: chưa có ảnh → "Bỏ qua"
    expect(screen.getByRole('button', { name: 'Bỏ qua' })).toBeInTheDocument()
    expect(screen.getByText(dict.wizardImagesEmpty)).toBeInTheDocument()
    const a = img('a.png')
    const b = img('b.png')
    fireEvent.change(fileInput(), { target: { files: [a, b] } })
    expect(
      await screen.findByRole('button', { name: 'Tiếp tục' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Bỏ qua' }),
    ).not.toBeInTheDocument()
    expect(thumbNames()).toEqual(['a.png', 'b.png'])

    fireEvent.click(
      screen.getByRole('button', { name: 'Làm đại diện: ảnh b.png' }),
    )
    expect(thumbNames()).toEqual(['b.png', 'a.png'])
    const first = within(
      screen.getByRole('list', { name: dict.wizardStepImages }),
    ).getAllByRole('listitem')[0]
    expect(within(first).getByText('Đại diện')).toBeInTheDocument()

    // Quay về bước 1 bằng thanh bước, dữ liệu còn nguyên
    fireEvent.click(
      screen.getByRole('button', { name: 'Quay về bước Thông tin' }),
    )
    expect(screen.getByPlaceholderText(dict.wizardNamePlaceholder)).toHaveValue(
      'Cà phê sữa đá',
    )
    next()
    await screen.findByText(/chọn sẵn/)
    expect(screen.getByLabelText(/Giá bán/)).toHaveValue('35,000')
    next()
    await passChefArea()
    expect(thumbNames()).toEqual(['b.png', 'a.png'])
    next()

    // Bước 5: xem lại
    const info = await screen.findByRole('region', {
      name: dict.wizardStepInfo,
    })
    expect(within(info).getByText('Cà phê sữa đá')).toBeInTheDocument()
    expect(within(info).getByText('Cà phê')).toBeInTheDocument()
    // 1 size: giá nằm ngay trong phần xem trước, không có phần "Giá" riêng
    expect(within(info).getByText(/35,000/)).toBeInTheDocument()
    expect(
      screen.queryByRole('region', { name: dict.wizardStepPrice }),
    ).not.toBeInTheDocument()
    // Ảnh đại diện đứng đầu phần xem trước
    expect(within(info).getByRole('img')).toHaveAttribute('alt', 'b.png')
    const images = screen.getByRole('region', { name: 'Ảnh (2)' })
    expect(
      within(images)
        .getAllByRole('img')
        .map((el) => el.getAttribute('alt')),
    ).toEqual(['b.png', 'a.png'])

    // "Sửa" ở thẻ Ảnh → về bước Ảnh
    fireEvent.click(within(images).getByRole('button', { name: /Sửa/ }))
    expect(await screen.findByText(dict.wizardImagesDrop)).toBeInTheDocument()
    next()

    // Bút cạnh giá (1 size) → về bước 2
    fireEvent.click(
      within(
        await screen.findByRole('region', { name: dict.wizardStepInfo }),
      ).getByRole('button', { name: `Sửa phần ${dict.wizardStepPrice}` }),
    )
    expect(await screen.findByText(/chọn sẵn/)).toBeInTheDocument()
    next()
    await passChefArea()
    next()
    await screen.findByRole('region', { name: dict.wizardStepInfo })

    wait(1000)
    fireEvent.click(screen.getByRole('button', { name: 'Tạo món' }))
    await waitFor(() => expect(mocked.createProduct).toHaveBeenCalledTimes(1))
    expect(mocked.createProduct.mock.calls[0][0]).toEqual({
      name: 'Cà phê sữa đá',
      catalog: 'cafe',
      description: undefined,
      isLimit: false,
      isTopSell: false,
      isNew: false,
      isCombo: false,
      isGift: false,
      isCustomPrice: false,
    })
    await waitFor(() =>
      expect(mocked.uploadMultipleProductImages).toHaveBeenCalledTimes(1),
    )
    expect(mocked.createProductVariant).toHaveBeenCalledWith({
      price: 35000,
      costPrice: undefined,
      size: 'm',
      product: 'p1',
    })
    // Ảnh đại diện (b) đi /upload, phần còn lại đi /uploads
    expect(mocked.uploadProductImage.mock.calls[0][0]).toBe('p1')
    expect(mocked.uploadProductImage.mock.calls[0][1]).toBe(b)
    const gallery = mocked.uploadMultipleProductImages.mock.calls[0][1]
    expect(gallery).toHaveLength(1)
    expect(gallery[0]).toBe(a)
  })

  it('reports rejected files and revokes previews on removal', async () => {
    setup()
    await fillInfo()
    await fillPrice()
    await passChefArea()
    const txt = new File(['x'], 'note.txt', { type: 'text/plain' })
    fireEvent.change(fileInput(), { target: { files: [img('a.png'), txt] } })
    expect(
      await screen.findByText('note.txt: không phải tệp ảnh'),
    ).toBeInTheDocument()
    expect(thumbNames()).toEqual(['a.png'])

    fireEvent.click(screen.getByRole('button', { name: 'Xóa ảnh a.png' }))
    expect(
      screen.queryByRole('list', { name: dict.wizardStepImages }),
    ).not.toBeInTheDocument()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview-1')
    expect(screen.getByRole('button', { name: 'Bỏ qua' })).toBeInTheDocument()
  })

  it('remove is an icon button with a tooltip; a full dropzone does not highlight on drag', async () => {
    setup()
    await fillInfo()
    await fillPrice()
    await passChefArea()
    fireEvent.change(fileInput(), {
      target: { files: Array.from({ length: 21 }, (_, i) => img(`${i}.png`)) },
    })
    const remove = await screen.findByRole('button', { name: 'Xóa ảnh 0.png' })
    expect(remove).toHaveAttribute('title', dict.wizardImageRemove)
    expect(remove).not.toHaveTextContent(dict.wizardImageRemove)

    const zone = fileInput().closest('label') as HTMLElement
    fireEvent.dragOver(zone)
    expect(zone).not.toHaveClass('border-primary')
  })

  it('cancel on step 1 calls onClose; back returns to the previous step', async () => {
    const { onClose } = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Huỷ' }))
    expect(onClose).toHaveBeenCalled()
    await fillInfo()
    fireEvent.click(screen.getByRole('button', { name: 'Quay lại' }))
    expect(screen.getByPlaceholderText(dict.wizardNamePlaceholder)).toHaveValue(
      'Cà phê sữa đá',
    )
  })

  it('a double-click on "Bỏ qua" does not create the item', async () => {
    setup()
    await fillInfo()
    await fillPrice()
    await passChefArea()
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ qua' }), {
      detail: 1,
    })
    // Click thứ 2 của double-click rơi đúng vào chỗ nút "Tạo món"
    wait(1000)
    fireEvent.click(screen.getByRole('button', { name: 'Tạo món' }), {
      detail: 2,
    })
    await new Promise((r) => setTimeout(r, 0))
    expect(mocked.createProduct).not.toHaveBeenCalled()
  })

  it('ignores a fast second single click right after entering review', async () => {
    setup()
    await fillInfo()
    await fillPrice()
    await passChefArea()
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ qua' }), {
      detail: 1,
    })
    wait(100)
    fireEvent.click(screen.getByRole('button', { name: 'Tạo món' }), {
      detail: 1,
    })
    await new Promise((r) => setTimeout(r, 0))
    expect(mocked.createProduct).not.toHaveBeenCalled()

    // Sau khoảng chờ, click thật thì tạo món
    wait(1000)
    fireEvent.click(screen.getByRole('button', { name: 'Tạo món' }), {
      detail: 1,
    })
    await waitFor(() => expect(mocked.createProduct).toHaveBeenCalledTimes(1))
  })

  it('keyboard activation (detail 0) still creates once armed', async () => {
    setup()
    await fillInfo()
    await fillPrice()
    await passChefArea()
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ qua' }))
    wait(1000)
    fireEvent.click(screen.getByRole('button', { name: 'Tạo món' }), {
      detail: 0,
    })
    await waitFor(() => expect(mocked.createProduct).toHaveBeenCalledTimes(1))
  })

  it('has a chef area step 3 that pre-checks the creator branch and is shown on review', async () => {
    setup()
    await fillInfo()
    await fillPrice()

    // Thanh bước: "Khu bếp" ở vị trí 3
    expect(currentStep()).toHaveTextContent('3' + dict.wizardStepChefArea)
    await waitFor(() => expect(branchCheckbox('Chi nhánh 1')).toBeChecked())
    expect(branchCheckbox('Chi nhánh 2')).not.toBeChecked()
    expect(screen.getByRole('button', { name: 'Tiếp tục' })).toBeInTheDocument()

    next()
    await screen.findByText(dict.wizardImagesDrop)
    expect(currentStep()).toHaveTextContent('4' + dict.wizardStepImages)
    const a = img('a.png')
    fireEvent.change(fileInput(), { target: { files: [a] } })
    await screen.findByRole('button', { name: 'Tiếp tục' })
    next()

    const chef = await screen.findByRole('region', {
      name: dict.wizardStepChefArea,
    })
    expect(within(chef).getByText('Chi nhánh 1')).toBeInTheDocument()
    expect(within(chef).getByText('Bếp nước')).toBeInTheDocument()
    expect(within(chef).queryByText('Chi nhánh 2')).not.toBeInTheDocument()
    // Tên chi nhánh dài được xuống dòng; khu bếp là nhãn được xuống dòng, không bị ép về 0px
    expect(within(chef).getByText('Chi nhánh 1')).toHaveClass('min-w-0', 'break-words')
    expect(within(chef).getByText('Bếp nước')).toHaveClass('max-w-full', 'break-words')
    // 1 size, 1 ảnh: chỉ còn phần xem trước và phần Khu bếp (giá, ảnh đã ở phần xem trước)
    const titles = screen
      .getAllByRole('region')
      .map(
        (r) =>
          r.getAttribute('aria-label') ??
          document.getElementById(r.getAttribute('aria-labelledby') ?? '')
            ?.textContent,
      )
    expect(titles).toEqual([dict.wizardStepInfo, dict.wizardStepChefArea])

    // "Sửa" ở thẻ Khu bếp → về bước Khu bếp, lựa chọn còn nguyên
    fireEvent.click(within(chef).getByRole('button', { name: /Sửa/ }))
    await screen.findByRole('checkbox', { name: 'Bán ở Chi nhánh 1' })
    expect(currentStep()).toHaveTextContent('3' + dict.wizardStepChefArea)
    expect(branchCheckbox('Chi nhánh 1')).toBeChecked()
    expect(branchCheckbox('Chi nhánh 2')).not.toBeChecked()
    next()
    await screen.findByText(dict.wizardImagesDrop)
    next()
    await screen.findByRole('region', { name: dict.wizardStepChefArea })

    wait(1000)
    fireEvent.click(screen.getByRole('button', { name: 'Tạo món' }))
    await waitFor(() =>
      expect(mocked.uploadProductImage).toHaveBeenCalledTimes(1),
    )
    expect(mocked.addMultipleProductsToChefArea).toHaveBeenCalledTimes(1)
    expect(mocked.addMultipleProductsToChefArea).toHaveBeenCalledWith({
      chefArea: 'ca1',
      products: ['p1'],
    })
    // Thứ tự: lưu giá → gán khu bếp → tải ảnh
    const order = (fn: { mock: { invocationCallOrder: number[] } }) =>
      fn.mock.invocationCallOrder[0]
    expect(order(mocked.createProductVariant)).toBeLessThan(
      order(mocked.addMultipleProductsToChefArea),
    )
    expect(order(mocked.addMultipleProductsToChefArea)).toBeLessThan(
      order(mocked.uploadProductImage),
    )
  })

  it('unchecking every branch turns "Tiếp tục" into "Bỏ qua" and skips the assignment', async () => {
    setup()
    await fillInfo()
    await fillPrice()
    await waitFor(() => expect(branchCheckbox('Chi nhánh 1')).toBeChecked())
    fireEvent.click(branchCheckbox('Chi nhánh 1'))
    const skip = await screen.findByRole('button', { name: 'Bỏ qua' })
    expect(
      screen.queryByRole('button', { name: 'Tiếp tục' }),
    ).not.toBeInTheDocument()

    fireEvent.click(skip)
    await screen.findByText(dict.wizardImagesDrop)
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ qua' }))
    const chef = await screen.findByRole('region', {
      name: dict.wizardStepChefArea,
    })
    expect(
      within(chef).getByText(dict.wizardReviewNoChefArea),
    ).toBeInTheDocument()

    wait(1000)
    fireEvent.click(screen.getByRole('button', { name: 'Tạo món' }))
    await waitFor(() =>
      expect(mocked.createProductVariant).toHaveBeenCalledTimes(1),
    )
    await new Promise((r) => setTimeout(r, 0))
    expect(mocked.addMultipleProductsToChefArea).not.toHaveBeenCalled()
  })

  it('done screen: "Thêm vào thực đơn" opens the add-to-menus dialog for the created item', async () => {
    setup()
    await fillInfo()
    await fillPrice()
    await passChefArea()
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ qua' }))
    await screen.findByRole('region', { name: dict.wizardStepInfo })
    wait(1000)
    fireEvent.click(screen.getByRole('button', { name: 'Tạo món' }))

    const addToMenus = await screen.findByRole('button', {
      name: 'menu.productMenusAddButton',
    })
    expect(screen.queryByTestId('product-menus-dialog')).toBeNull()
    fireEvent.click(addToMenus)
    expect(screen.getByTestId('product-menus-dialog')).toHaveTextContent(
      'add|b1|p1|Cà phê sữa đá|false',
    )
  })
})
