import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  act,
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from '@testing-library/react'
import { useState } from 'react'
import {
  QueryClient,
  QueryClientProvider,
  useQueryClient,
} from '@tanstack/react-query'

import viProduct from '@/locales/vi/product.json'
import viToast from '@/locales/vi/toast.json'
import viCommon from '@/locales/vi/common.json'

const dict = (viProduct as unknown as { product: Record<string, string> })
  .product

// t thật theo file dịch vi (product + toast + common) để test đọc như giao diện
const translate = (key: string, opts?: Record<string, unknown>) => {
  const sources = [viProduct, viToast, viCommon] as Record<string, unknown>[]
  for (const src of sources) {
    const text = key
      .split('.')
      .reduce<unknown>(
        (obj, k) => (obj as Record<string, unknown> | undefined)?.[k],
        src,
      )
    if (typeof text === 'string')
      return text.replace(/\{\{(\w+)\}\}/g, (_, n) => String(opts?.[n] ?? ''))
  }
  return key
}

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: translate, i18n: { language: 'vi' } }),
}))

vi.mock('@/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api')>()),
  updateProduct: vi.fn(),
  deleteProductImage: vi.fn(),
  uploadProductImage: vi.fn(),
  uploadMultipleProductImages: vi.fn(),
}))

// getCatalog nằm ở file riêng: hook useCatalogs nạp vòng qua '@/api' nên mock ở đây mới ăn
vi.mock('@/api/catalog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/catalog')>()),
  getCatalog: vi.fn(),
}))

vi.mock('@/utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils')>()),
  showToast: vi.fn(),
}))

vi.mock('@/components/app/select', () => ({
  CatalogSelect: function MockCatalogSelect({
    value,
    onChange,
  }: {
    value?: string
    onChange: (v: string) => void
  }) {
    // Như CatalogSelect thật: chỉ đọc cache ['catalogs'] lúc mount
    const client = useQueryClient()
    const [cached] = useState(
      () =>
        client.getQueryData<{ result: unknown[] }>(['catalogs'])?.result
          .length ?? 0,
    )
    return (
    <select
      aria-label="catalog"
      data-cached={cached}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="" />
      <option value="do-uong">Đồ uống</option>
      <option value="banh">Bánh</option>
    </select>
    )
  },
}))

import * as api from '@/api'
import * as utils from '@/utils'
import { QUERYKEY } from '@/constants'
import { useUserStore } from '@/stores'
import type { IProduct, IUserInfo } from '@/types'
import EditProductWizard from '@/components/app/form/edit-product-wizard/edit-product-wizard'
import { EditProductDialog } from '@/components/app/dialog'

const mocked = vi.mocked(api)

const PRODUCT = {
  slug: 'cps',
  name: 'Cà phê sữa',
  description: 'Cà phê phin',
  isActive: false,
  isLimit: false,
  isTopSell: true,
  isNew: false,
  isCombo: false,
  isGift: false,
  isCustomPrice: false,
  image: 'main.jpg',
  images: ['g1.jpg', 'g2.jpg'],
  catalog: { slug: 'do-uong', name: 'Đồ uống' },
  variants: [],
} as unknown as IProduct

const img = (name: string) => new File(['x'], name, { type: 'image/png' })

const apiError = (statusCode: number, status = 400) => ({
  isAxiosError: true,
  response: { status, data: { statusCode, message: 'err' } },
})

// Đồng hồ giả: "Lưu thay đổi" chỉ nhận click sau một khoảng ngắn kể từ khi vào bước Xem lại
let now = 0
const wait = (ms: number) => {
  now += ms
}

const CATALOGS = {
  result: [
    { slug: 'do-uong', name: 'Đồ uống' },
    { slug: 'banh', name: 'Bánh' },
  ],
}

function setup(
  allProps: Partial<React.ComponentProps<typeof EditProductWizard>> & {
    skipCatalogSeed?: boolean
  } = {},
) {
  const { skipCatalogSeed, ...props } = allProps
  const propsSkip = { skipCatalogSeed }
  const onClose = vi.fn()
  const onDone = vi.fn()
  const onDirtyChange = vi.fn()
  const onBusyChange = vi.fn()
  const client = new QueryClient()
  if (!propsSkip.skipCatalogSeed) client.setQueryData(['catalogs'], CATALOGS)
  const invalidate = vi.spyOn(client, 'invalidateQueries')
  const utilsR = render(
    <QueryClientProvider client={client}>
      <EditProductWizard
        product={PRODUCT}
        initialStep="info"
        onClose={onClose}
        onDone={onDone}
        onDirtyChange={onDirtyChange}
        onBusyChange={onBusyChange}
        {...props}
      />
    </QueryClientProvider>,
  )
  return { ...utilsR, onClose, onDone, onDirtyChange, onBusyChange, invalidate }
}

const nextBtn = () => screen.getByRole('button', { name: 'Tiếp tục' })
const next = () => fireEvent.click(nextBtn())
const back = () => fireEvent.click(screen.getByRole('button', { name: /Quay lại/ }))
const nameInput = () =>
  screen.getByPlaceholderText(dict.wizardNamePlaceholder) as HTMLInputElement
const saveBtn = () => screen.getByRole('button', { name: dict.editSave })
const currentStep = () =>
  document.querySelector('[aria-current="step"]')?.textContent
const fileInput = () =>
  screen.getByLabelText(dict.wizardImagesDrop) as HTMLInputElement

const toReview = async () => {
  next()
  await screen.findByText(dict.wizardImagesDrop)
  next()
  await screen.findByText(dict.editReviewTitle)
  wait(1000)
}

const openMoreOptions = () =>
  fireEvent.click(screen.getByRole('button', { name: /Tùy chọn thêm/ }))
const limitSwitch = () =>
  screen.getByRole('switch', { name: /Giới hạn số lượng/ })

describe('EditProductWizard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    let n = 0
    now = 1_000_000
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    URL.createObjectURL = vi.fn(() => `blob:preview-${++n}`)
    URL.revokeObjectURL = vi.fn()
    Element.prototype.hasPointerCapture ??= () => false
    Element.prototype.releasePointerCapture ??= () => {}
    Element.prototype.scrollIntoView ??= () => {}
    mocked.getCatalog.mockResolvedValue(CATALOGS as never)
    mocked.updateProduct.mockResolvedValue({} as never)
    mocked.deleteProductImage.mockResolvedValue({} as never)
    mocked.uploadProductImage.mockResolvedValue({} as never)
    mocked.uploadMultipleProductImages.mockResolvedValue({} as never)
    useUserStore.setState({
      userInfo: { role: { name: 'MANAGER' } } as unknown as IUserInfo,
    })
  })
  afterEach(() => vi.restoreAllMocks())

  it('opened at Ảnh: Thông tin is done and jumpable; "Quay lại" shows the prefilled info; review says "Không đổi"', async () => {
    setup({ initialStep: 'images' })
    expect(currentStep()).toContain(dict.wizardStepImages)
    expect(
      screen.getByRole('button', { name: 'Quay về bước Thông tin' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Quay về bước Xem lại' }),
    ).not.toBeInTheDocument()

    back()
    expect(currentStep()).toContain(dict.wizardStepInfo)
    expect(nameInput()).toHaveValue('Cà phê sữa')
    expect(screen.getByLabelText('catalog')).toHaveValue('do-uong')
    expect(screen.getByPlaceholderText(dict.wizardDescriptionPlaceholder)).toHaveValue(
      'Cà phê phin',
    )
    // Bước đầu tiên: nút trái là "Huỷ"
    expect(screen.getByRole('button', { name: 'Huỷ' })).toBeInTheDocument()

    await toReview()
    expect(screen.getAllByText(dict.editReviewUnchanged)).toHaveLength(2)
    expect(screen.getByText(dict.editReviewNoChanges)).toBeInTheDocument()
    expect(saveBtn()).toBeDisabled()
  })

  it('locks "Tiếp tục" when the name is cleared; the stepper never jumps forward', async () => {
    setup()
    expect(
      screen.queryByRole('button', { name: /Quay về bước/ }),
    ).not.toBeInTheDocument()
    fireEvent.change(nameInput(), { target: { value: '   ' } })
    expect(nextBtn()).toBeDisabled()
    fireEvent.change(nameInput(), { target: { value: 'Bạc xỉu' } })
    expect(nextBtn()).toBeEnabled()
    next()
    await screen.findByText(dict.wizardImagesDrop)
    expect(
      screen.queryByRole('button', { name: 'Quay về bước Xem lại' }),
    ).not.toBeInTheDocument()
  })

  it('turning "Giới hạn số lượng" on requires a default quantity ≥ 1 and sends it', async () => {
    setup()
    openMoreOptions()
    expect(
      screen.queryByLabelText(/Số lượng mặc định/),
    ).not.toBeInTheDocument()
    fireEvent.click(limitSwitch())
    const qty = screen.getByLabelText(/Số lượng mặc định/)
    expect(screen.getByText(dict.editDefaultQuantityHint)).toBeInTheDocument()

    next()
    expect(
      await screen.findByText(dict.editDefaultQuantityRequired),
    ).toBeInTheDocument()
    expect(currentStep()).toContain(dict.wizardStepInfo)

    fireEvent.change(qty, { target: { value: '0' } })
    next()
    await waitFor(() =>
      expect(screen.getByText(dict.editDefaultQuantityRequired)).toBeInTheDocument(),
    )
    expect(currentStep()).toContain(dict.wizardStepInfo)

    fireEvent.change(qty, { target: { value: '5' } })
    next()
    await screen.findByText(dict.wizardImagesDrop)

    // Quay lại: ô số lượng vẫn hiện, phần "Tùy chọn thêm" mở sẵn
    back()
    expect(screen.getByLabelText(/Số lượng mặc định/)).toHaveValue(5)

    await toReview()
    fireEvent.click(saveBtn())
    await waitFor(() => expect(mocked.updateProduct).toHaveBeenCalledTimes(1))
    expect(mocked.updateProduct.mock.calls[0][0]).toEqual(
      expect.objectContaining({ isLimit: true, defaultQuantity: 5 }),
    )
  })

  it('turning "Giới hạn số lượng" on then off again drops the requirement and the field', async () => {
    setup()
    fireEvent.change(nameInput(), { target: { value: 'Bạc xỉu' } })
    openMoreOptions()
    fireEvent.click(limitSwitch())
    next()
    expect(
      await screen.findByText(dict.editDefaultQuantityRequired),
    ).toBeInTheDocument()
    fireEvent.click(limitSwitch())
    expect(
      screen.queryByLabelText(/Số lượng mặc định/),
    ).not.toBeInTheDocument()

    await toReview()
    fireEvent.click(saveBtn())
    await waitFor(() => expect(mocked.updateProduct).toHaveBeenCalledTimes(1))
    const payload = mocked.updateProduct.mock.calls[0][0]
    expect(payload).not.toHaveProperty('defaultQuantity')
    expect(payload).toEqual(expect.objectContaining({ isLimit: false }))
  })

  it('no changes → "Lưu thay đổi" locked; removing then undoing an image keeps it locked', async () => {
    setup()
    next()
    await screen.findByText(dict.wizardImagesDrop)
    fireEvent.click(screen.getByRole('button', { name: 'Xóa ảnh g1.jpg' }))
    fireEvent.click(screen.getByRole('button', { name: 'Hoàn tác xóa ảnh g1.jpg' }))
    next()
    await screen.findByText(dict.editReviewTitle)
    expect(screen.getAllByText(dict.editReviewUnchanged)).toHaveLength(2)
    expect(saveBtn()).toBeDisabled()
    expect(mocked.deleteProductImage).not.toHaveBeenCalled()
  })

  it('saving only a new name calls updateProduct with every field, then toasts, invalidates and finishes', async () => {
    const { onDone, invalidate } = setup()
    fireEvent.change(nameInput(), { target: { value: '  Bạc xỉu  ' } })
    await toReview()
    fireEvent.click(saveBtn())

    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    expect(mocked.updateProduct).toHaveBeenCalledTimes(1)
    expect(mocked.updateProduct.mock.calls[0][0]).toEqual({
      slug: 'cps',
      name: 'Bạc xỉu',
      description: 'Cà phê phin',
      catalog: 'do-uong',
      isLimit: false,
      isTopSell: true,
      isNew: false,
      isCombo: false,
      isGift: false,
      isCustomPrice: false,
      // giữ nguyên trạng thái món (form cũ gửi nhầm `isActive || true`)
      isActive: false,
    })
    expect(mocked.deleteProductImage).not.toHaveBeenCalled()
    expect(mocked.uploadProductImage).not.toHaveBeenCalled()
    expect(mocked.uploadMultipleProductImages).not.toHaveBeenCalled()
    expect(utils.showToast).toHaveBeenCalledWith(dict.editSaveSuccess)
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['products'] })
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: [QUERYKEY.specificProduct, 'cps'],
    })
  })

  it('name + remove 1 image + add 2 (one as main) runs update → delete → upload main → upload rest', async () => {
    const { onDone } = setup()
    fireEvent.change(nameInput(), { target: { value: 'Bạc xỉu' } })
    next()
    await screen.findByText(dict.wizardImagesDrop)
    const a = img('a.png')
    const b = img('b.png')
    fireEvent.change(fileInput(), { target: { files: [a, b] } })
    fireEvent.click(
      await screen.findByRole('button', { name: 'Làm đại diện: ảnh b.png' }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Xóa ảnh g1.jpg' }))
    next()
    await screen.findByText(dict.editReviewTitle)
    wait(1000)
    fireEvent.click(saveBtn())

    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    expect(mocked.deleteProductImage).toHaveBeenCalledTimes(1)
    expect(mocked.deleteProductImage.mock.calls[0][0]).toBe('cps')
    expect(mocked.deleteProductImage.mock.calls[0][1]).toBe('g1.jpg')
    expect(mocked.uploadProductImage).toHaveBeenCalledWith('cps', b)
    expect(mocked.uploadMultipleProductImages).toHaveBeenCalledWith('cps', [a])
    const order = [
      mocked.updateProduct.mock.invocationCallOrder[0],
      mocked.deleteProductImage.mock.invocationCallOrder[0],
      mocked.uploadProductImage.mock.invocationCallOrder[0],
      mocked.uploadMultipleProductImages.mock.invocationCallOrder[0],
    ]
    expect([...order].sort((x, y) => x - y)).toEqual(order)
  })

  it('a failed upload stops on the progress screen; "Thử lại" only reruns that job; "Đóng" finishes', async () => {
    const { onDone, onClose, invalidate } = setup()
    mocked.uploadMultipleProductImages.mockRejectedValueOnce(apiError(500, 500))
    fireEvent.change(nameInput(), { target: { value: 'Bạc xỉu' } })
    next()
    await screen.findByText(dict.wizardImagesDrop)
    fireEvent.change(fileInput(), { target: { files: [img('a.png')] } })
    next()
    await screen.findByText(dict.editReviewTitle)
    wait(1000)
    fireEvent.click(saveBtn())

    expect(await screen.findByText(dict.editSaveFailed)).toBeInTheDocument()
    expect(mocked.updateProduct).toHaveBeenCalledTimes(1)
    // Phần đã lưu → danh sách món làm mới ngay
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['products'] })

    fireEvent.click(screen.getByRole('button', { name: dict.wizardRetry }))
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    expect(mocked.updateProduct).toHaveBeenCalledTimes(1)
    expect(mocked.uploadMultipleProductImages).toHaveBeenCalledTimes(2)
    expect(onClose).not.toHaveBeenCalled()
  })

  it('"Đóng" on the failure screen finishes without asking', async () => {
    const { onDone, onClose } = setup()
    mocked.uploadMultipleProductImages.mockRejectedValue(apiError(500, 500))
    fireEvent.change(nameInput(), { target: { value: 'Bạc xỉu' } })
    next()
    await screen.findByText(dict.wizardImagesDrop)
    fireEvent.change(fileInput(), { target: { files: [img('a.png')] } })
    next()
    await screen.findByText(dict.editReviewTitle)
    wait(1000)
    fireEvent.click(saveBtn())
    await screen.findByText(dict.editSaveFailed)
    fireEvent.click(screen.getByRole('button', { name: dict.wizardClose }))
    expect(onDone).toHaveBeenCalledTimes(1)
    expect(onClose).not.toHaveBeenCalled()
  })

  it('115001 on updateProduct shows the reason by code and never calls the image APIs', async () => {
    setup()
    mocked.updateProduct.mockRejectedValueOnce(apiError(115001))
    fireEvent.change(nameInput(), { target: { value: 'Trùng tên' } })
    next()
    await screen.findByText(dict.wizardImagesDrop)
    fireEvent.change(fileInput(), { target: { files: [img('a.png')] } })
    next()
    await screen.findByText(dict.editReviewTitle)
    wait(1000)
    fireEvent.click(saveBtn())

    expect(
      await screen.findByText(translate('toast.productNameExist')),
    ).toBeInTheDocument()
    expect(mocked.uploadProductImage).not.toHaveBeenCalled()
    expect(mocked.uploadMultipleProductImages).not.toHaveBeenCalled()

    // Chưa lưu được gì: quay lại sửa, dữ liệu còn nguyên, tên báo trùng
    back()
    expect(currentStep()).toContain(dict.wizardStepInfo)
    expect(nameInput()).toHaveValue('Trùng tên')
    expect(await screen.findByText(dict.wizardNameExists)).toBeInTheDocument()
  })

  it('403 on an image job shows the not-allowed reason without "Thử lại"', async () => {
    setup()
    mocked.uploadProductImage.mockRejectedValueOnce(apiError(403, 403))
    next()
    await screen.findByText(dict.wizardImagesDrop)
    fireEvent.change(fileInput(), { target: { files: [img('a.png')] } })
    fireEvent.click(
      await screen.findByRole('button', { name: 'Làm đại diện: ảnh a.png' }),
    )
    next()
    await screen.findByText(dict.editReviewTitle)
    wait(1000)
    fireEvent.click(saveBtn())
    expect(
      await screen.findByText(dict.editImagesNotAllowed),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: dict.wizardRetry }),
    ).not.toBeInTheDocument()
  })

  it('opened without a catalogs cache (product detail page): fetches them and the select/review get names', async () => {
    setup({ skipCatalogSeed: true })
    expect(screen.getByLabelText('catalog')).toHaveAttribute('data-cached', '0')
    await waitFor(() =>
      expect(screen.getByLabelText('catalog')).toHaveAttribute(
        'data-cached',
        '2',
      ),
    )
    expect(mocked.getCatalog).toHaveBeenCalled()
    expect(screen.getByLabelText('catalog')).toHaveValue('do-uong')
    fireEvent.change(screen.getByLabelText('catalog'), {
      target: { value: 'banh' },
    })
    await toReview()
    expect(screen.getByText('Bánh')).toBeInTheDocument()
  })

  it('deleting an image with a special name sends the encoded name', async () => {
    const product = {
      ...PRODUCT,
      images: ['ảnh 1.jpg'],
    } as unknown as IProduct
    setup({ product, initialStep: 'images' })
    fireEvent.click(screen.getByRole('button', { name: 'Xóa ảnh ảnh 1.jpg' }))
    next()
    await screen.findByText(dict.editReviewTitle)
    wait(1000)
    fireEvent.click(saveBtn())
    await waitFor(() =>
      expect(mocked.deleteProductImage).toHaveBeenCalledWith(
        'cps',
        encodeURIComponent('ảnh 1.jpg'),
      ),
    )
  })

  it('product without a catalog: opening is not a change (not dirty, nothing in review)', async () => {
    const product = { ...PRODUCT, catalog: undefined } as unknown as IProduct
    const { onDirtyChange } = setup({ product })
    await waitFor(() => expect(onDirtyChange).toHaveBeenCalled())
    expect(onDirtyChange).toHaveBeenLastCalledWith(false)
    expect(onDirtyChange).not.toHaveBeenCalledWith(true)
    // Mở rồi đóng ngay: không có thay đổi nào ở Thông tin
    fireEvent.click(screen.getByRole('button', { name: 'Huỷ' }))
    expect(onDirtyChange).not.toHaveBeenCalledWith(true)
  })

  it('403 on an image job with nothing saved offers no retry and no retry hint', async () => {
    setup()
    mocked.deleteProductImage.mockRejectedValueOnce(apiError(0, 403))
    next()
    await screen.findByText(dict.wizardImagesDrop)
    fireEvent.click(screen.getByRole('button', { name: 'Xóa ảnh g1.jpg' }))
    next()
    await screen.findByText(dict.editReviewTitle)
    wait(1000)
    fireEvent.click(saveBtn())
    await screen.findByText(dict.editImagesNotAllowed)
    expect(screen.queryByText(dict.editSaveFailedHint)).not.toBeInTheDocument()
    expect(
      screen.queryByText(dict.editSaveFailedNothingSavedHint),
    ).not.toBeInTheDocument()
  })

  it('info job failed with nothing saved: hint says nothing was saved', async () => {
    setup()
    mocked.updateProduct.mockRejectedValueOnce(apiError(500, 500))
    fireEvent.change(nameInput(), { target: { value: 'Bạc xỉu' } })
    await toReview()
    fireEvent.click(saveBtn())
    expect(
      await screen.findByText(dict.editSaveFailedNothingSavedHint),
    ).toBeInTheDocument()
    expect(screen.queryByText(dict.editSaveFailedHint)).not.toBeInTheDocument()
  })

  it('reports dirty when the name changes or an image is added', async () => {
    const { onDirtyChange } = setup()
    expect(onDirtyChange).toHaveBeenLastCalledWith(false)
    fireEvent.change(nameInput(), { target: { value: 'Bạc xỉu' } })
    await waitFor(() => expect(onDirtyChange).toHaveBeenLastCalledWith(true))
    fireEvent.change(nameInput(), { target: { value: 'Cà phê sữa' } })
    await waitFor(() => expect(onDirtyChange).toHaveBeenLastCalledWith(false))
    next()
    await screen.findByText(dict.wizardImagesDrop)
    fireEvent.change(fileInput(), { target: { files: [img('a.png')] } })
    await waitFor(() => expect(onDirtyChange).toHaveBeenLastCalledWith(true))
  })

  it('Super Admin cannot edit images', () => {
    useUserStore.setState({
      userInfo: { role: { name: 'SUPER_ADMIN' } } as unknown as IUserInfo,
    })
    setup({ initialStep: 'images' })
    expect(screen.getByText(dict.editImagesNotAllowed)).toBeInTheDocument()
    expect(screen.queryByText(dict.wizardImagesDrop)).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Xóa ảnh g1.jpg' }),
    ).not.toBeInTheDocument()
  })
})

describe('EditProductWizard for roles that can only edit images (no PATCH /products/:slug)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    let n = 0
    now = 1_000_000
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    URL.createObjectURL = vi.fn(() => `blob:preview-${++n}`)
    URL.revokeObjectURL = vi.fn()
    Element.prototype.hasPointerCapture ??= () => false
    Element.prototype.releasePointerCapture ??= () => {}
    Element.prototype.scrollIntoView ??= () => {}
    mocked.getCatalog.mockResolvedValue(CATALOGS as never)
    mocked.updateProduct.mockResolvedValue({} as never)
    mocked.uploadProductImage.mockResolvedValue({} as never)
    mocked.uploadMultipleProductImages.mockResolvedValue({} as never)
    useUserStore.setState({
      userInfo: { role: { name: 'STAFF' } } as unknown as IUserInfo,
    })
  })
  afterEach(() => vi.restoreAllMocks())

  const stepLabels = () =>
    Array.from(document.querySelectorAll('ol > li[class*="shrink-0"]')).map(
      (li) => li.textContent?.replace(/^\d/, ''),
    )

  it.each(['images', 'info'] as const)(
    'opened at %s: only Ảnh → Xem lại, no way back to Thông tin',
    (initialStep) => {
      const { onClose } = setup({ initialStep })
      expect(currentStep()).toContain(dict.wizardStepImages)
      expect(stepLabels()).toEqual([dict.wizardStepImages, dict.wizardStepReview])
      expect(screen.queryByPlaceholderText(dict.wizardNamePlaceholder)).not.toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: 'Quay về bước Thông tin' }),
      ).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Quay lại/ })).not.toBeInTheDocument()
      // Bước đầu tiên của luồng này là Ảnh: nút trái là "Huỷ"
      fireEvent.click(screen.getByRole('button', { name: 'Huỷ' }))
      expect(onClose).toHaveBeenCalledTimes(1)
    },
  )

  it('review has no Thông tin row; "Quay lại" / stepper go back to Ảnh only', async () => {
    setup({ initialStep: 'images' })
    next()
    await screen.findByText(dict.editReviewTitle)
    expect(
      screen.queryByRole('heading', { name: dict.editReviewInfo }),
    ).not.toBeInTheDocument()
    expect(screen.getAllByText(dict.editReviewUnchanged)).toHaveLength(1)
    expect(
      screen.getByRole('button', { name: 'Quay về bước Ảnh' }),
    ).toBeInTheDocument()
    back()
    expect(currentStep()).toContain(dict.wizardStepImages)
    expect(screen.getByRole('button', { name: 'Huỷ' })).toBeInTheDocument()
  })

  it('saving images never calls updateProduct, even when the info would not validate', async () => {
    // Món không có danh mục: form Thông tin không hợp lệ nhưng không được chặn việc lưu ảnh
    const { onDone } = setup({
      initialStep: 'images',
      product: { ...PRODUCT, catalog: null } as unknown as IProduct,
    })
    const a = img('a.png')
    fireEvent.change(fileInput(), { target: { files: [a] } })
    next()
    await screen.findByText(dict.editReviewTitle)
    wait(1000)
    fireEvent.click(saveBtn())

    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    expect(mocked.updateProduct).not.toHaveBeenCalled()
    expect(mocked.uploadMultipleProductImages).toHaveBeenCalledWith('cps', [a])
  })

  it('the mode is fixed when opened: a role change mid-dialog keeps a manager\'s info edits', async () => {
    useUserStore.setState({
      userInfo: { role: { name: 'MANAGER' } } as unknown as IUserInfo,
    })
    setup({ initialStep: 'info' })
    fireEvent.change(nameInput(), { target: { value: 'Bạc xỉu' } })
    act(() =>
      useUserStore.setState({
        userInfo: { role: { name: 'STAFF' } } as unknown as IUserInfo,
      }),
    )
    expect(stepLabels()).toHaveLength(3)
    expect(nameInput()).toHaveValue('Bạc xỉu')
    next()
    await screen.findByText(dict.wizardImagesDrop)
    next()
    await screen.findByText(dict.editReviewTitle)
    expect(
      screen.getByRole('heading', { name: dict.editReviewInfo }),
    ).toBeInTheDocument()
  })

  it('MANAGER keeps the three steps', () => {
    useUserStore.setState({
      userInfo: { role: { name: 'MANAGER' } } as unknown as IUserInfo,
    })
    setup({ initialStep: 'info' })
    expect(stepLabels()).toEqual([
      dict.wizardStepInfo,
      dict.wizardStepImages,
      dict.wizardStepReview,
    ])
    expect(currentStep()).toContain(dict.wizardStepInfo)
  })
})

describe('EditProductDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    now = 1_000_000
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    URL.createObjectURL = vi.fn(() => 'blob:preview')
    URL.revokeObjectURL = vi.fn()
    Element.prototype.hasPointerCapture ??= () => false
    Element.prototype.releasePointerCapture ??= () => {}
    Element.prototype.scrollIntoView ??= () => {}
    mocked.getCatalog.mockResolvedValue(CATALOGS as never)
    mocked.updateProduct.mockResolvedValue({} as never)
    mocked.uploadMultipleProductImages.mockResolvedValue({} as never)
    useUserStore.setState({
      userInfo: { role: { name: 'MANAGER' } } as unknown as IUserInfo,
    })
  })
  afterEach(() => vi.restoreAllMocks())

  const seededClient = () => {
    const c = new QueryClient()
    c.setQueryData(['catalogs'], CATALOGS)
    return c
  }
  const open = (initialStep: 'info' | 'images' = 'info') => {
    render(
      <QueryClientProvider client={seededClient()}>
        <EditProductDialog
          product={PRODUCT}
          initialStep={initialStep}
          trigger={<button type="button">Mở</button>}
        />
      </QueryClientProvider>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Mở' }))
    return screen.getByRole('dialog')
  }
  const alert = () => screen.queryByRole('alertdialog')

  it('shows the title and "{name} · {catalog}"', () => {
    const dialog = open()
    expect(within(dialog).getByText(dict.editTitle)).toBeInTheDocument()
    expect(
      within(dialog).getByText('Cà phê sữa · Đồ uống'),
    ).toBeInTheDocument()
  })

  it('roles that can only edit images get the title "Sửa ảnh món"', () => {
    useUserStore.setState({
      userInfo: { role: { name: 'STAFF' } } as unknown as IUserInfo,
    })
    const dialog = open('images')
    expect(within(dialog).getByText(dict.editImagesTitle)).toBeInTheDocument()
    expect(within(dialog).queryByText(dict.editTitle)).not.toBeInTheDocument()
  })

  it('opens at the requested step', () => {
    open('images')
    expect(currentStep()).toContain(dict.wizardStepImages)
  })

  it('nothing changed → Esc closes without asking', () => {
    const dialog = open()
    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(alert()).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('edited → Esc / ✕ ask "Bỏ thay đổi?"; "Tiếp tục sửa" keeps, "Huỷ bỏ" closes', async () => {
    const dialog = open()
    fireEvent.change(within(dialog).getByPlaceholderText(dict.wizardNamePlaceholder), {
      target: { value: 'Bạc xỉu' },
    })
    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(within(alert()!).getByText(dict.updateDiscardTitle)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: dict.updateDiscardContinue }))
    expect(alert()).not.toBeInTheDocument()
    expect(
      within(screen.getByRole('dialog')).getByPlaceholderText(dict.wizardNamePlaceholder),
    ).toHaveValue('Bạc xỉu')

    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }))
    expect(within(alert()!).getByText(dict.updateDiscardTitle)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: dict.wizardDiscardConfirm }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    // Mở lại: dữ liệu về như ban đầu
    fireEvent.click(screen.getByRole('button', { name: 'Mở' }))
    expect(
      within(screen.getByRole('dialog')).getByPlaceholderText(dict.wizardNamePlaceholder),
    ).toHaveValue('Cà phê sữa')
  })

  it('info job failed with nothing saved: Esc still asks "Bỏ thay đổi?"', async () => {
    mocked.updateProduct.mockRejectedValueOnce(apiError(500, 500))
    const dialog = open()
    fireEvent.change(within(dialog).getByPlaceholderText(dict.wizardNamePlaceholder), {
      target: { value: 'Bạc xỉu' },
    })
    next()
    await screen.findByText(dict.wizardImagesDrop)
    next()
    await screen.findByText(dict.editReviewTitle)
    wait(1000)
    fireEvent.click(saveBtn())
    await screen.findByText(dict.editSaveFailed)
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(within(alert()!).getByText(dict.updateDiscardTitle)).toBeInTheDocument()
  })

  it('while saving the dialog cannot be closed', async () => {
    mocked.updateProduct.mockReturnValue(new Promise(() => {}) as never)
    const dialog = open()
    fireEvent.change(within(dialog).getByPlaceholderText(dict.wizardNamePlaceholder), {
      target: { value: 'Bạc xỉu' },
    })
    await toReview()
    fireEvent.click(saveBtn())
    await screen.findByText(dict.editSaving)
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(alert()).not.toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('"Đóng" after a failed upload closes without asking', async () => {
    mocked.uploadMultipleProductImages.mockRejectedValue(apiError(500, 500))
    const dialog = open()
    fireEvent.change(within(dialog).getByPlaceholderText(dict.wizardNamePlaceholder), {
      target: { value: 'Bạc xỉu' },
    })
    next()
    await screen.findByText(dict.wizardImagesDrop)
    fireEvent.change(fileInput(), { target: { files: [img('a.png')] } })
    next()
    await screen.findByText(dict.editReviewTitle)
    wait(1000)
    fireEvent.click(saveBtn())
    await screen.findByText(dict.editSaveFailed)
    fireEvent.click(screen.getByRole('button', { name: dict.wizardClose }))
    expect(alert()).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('saving successfully closes the dialog', async () => {
    const dialog = open()
    fireEvent.change(within(dialog).getByPlaceholderText(dict.wizardNamePlaceholder), {
      target: { value: 'Bạc xỉu' },
    })
    await toReview()
    fireEvent.click(saveBtn())
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    expect(alert()).not.toBeInTheDocument()
  })
})
