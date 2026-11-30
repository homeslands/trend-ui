import { useState } from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { FormProvider, useForm } from 'react-hook-form'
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

import CreateProductStepInfo from '@/components/app/form/create-product-wizard/step-info'
import {
  EditProductSaveProgress,
  EditProductStepImages,
  EditProductStepReview,
} from '@/components/app/form/edit-product-wizard'
import { CREATE_PRODUCT_WIZARD_DEFAULTS } from '@/schemas'
import type { IProduct } from '@/types'
import type { IEditProductImagesDraft } from '@/utils/edit-product-wizard'

const PRODUCT = {
  slug: 'cps',
  name: 'Cà phê sữa',
  description: 'Cà phê phin',
  isActive: true,
  isLimit: false,
  isTopSell: true,
  isNew: false,
  isCombo: false,
  isGift: false,
  isCustomPrice: false,
  image: 'main.jpg',
  images: ['g1.jpg', 'g2.jpg'],
  catalog: { slug: 'do-uong', name: 'Đồ uống' },
} as unknown as IProduct

const EMPTY_DRAFT: IEditProductImagesDraft = { removed: [], added: [], mainFileIndex: null }

const img = (name: string) => new File(['x'], name, { type: 'image/png' })

beforeEach(() => {
  let n = 0
  URL.createObjectURL = vi.fn(() => `blob:preview-${++n}`)
  URL.revokeObjectURL = vi.fn()
})

describe('CreateProductStepInfo slots', () => {
  function Wrapper(props: { limitSlot?: React.ReactNode; defaultOpen?: boolean }) {
    const form = useForm({ defaultValues: CREATE_PRODUCT_WIZARD_DEFAULTS })
    return (
      <QueryClientProvider client={new QueryClient()}>
        <FormProvider {...form}>
          <CreateProductStepInfo {...props} />
        </FormProvider>
      </QueryClientProvider>
    )
  }

  it('renders limitSlot right under the "Giới hạn số lượng" switch row', () => {
    render(<Wrapper limitSlot={<div data-testid="slot">slot</div>} defaultOpen />)
    // defaultOpen → mở sẵn
    expect(screen.getByText('Bán chạy')).toBeInTheDocument()
    const slot = screen.getByTestId('slot')
    const limitRow = screen.getByText('Giới hạn số lượng').closest('.space-y-0') as HTMLElement
    expect(limitRow.nextElementSibling).toContainElement(slot)
  })

  it('defaultOpen keeps the options open: the trigger cannot collapse it', () => {
    render(<Wrapper limitSlot={<div data-testid="slot">slot</div>} defaultOpen />)
    fireEvent.click(screen.getByRole('button', { name: /Tùy chọn thêm/ }))
    expect(screen.getByTestId('slot')).toBeVisible()
    expect(screen.getByText('Bán chạy')).toBeInTheDocument()
  })

  it('without the new props stays collapsed and renders no slot', () => {
    render(<Wrapper />)
    expect(screen.queryByText('Bán chạy')).not.toBeInTheDocument()
    expect(screen.queryByTestId('slot')).not.toBeInTheDocument()
  })
})

function ImagesHarness({
  product = PRODUCT,
  initial = EMPTY_DRAFT,
  canUpload = true,
  onDraft,
}: {
  product?: IProduct
  initial?: IEditProductImagesDraft
  canUpload?: boolean
  onDraft?: (d: IEditProductImagesDraft) => void
}) {
  const [draft, setDraft] = useState(initial)
  return (
    <EditProductStepImages
      product={product}
      draft={draft}
      canUpload={canUpload}
      onChange={(d) => {
        setDraft(d)
        onDraft?.(d)
      }}
    />
  )
}

describe('EditProductStepImages', () => {
  it('lists current main, then gallery, with the note and the drop zone', () => {
    render(<ImagesHarness />)
    expect(screen.getByText('Ảnh đại diện hiện tại')).toBeInTheDocument()
    expect(screen.getByText('Đại diện')).toBeInTheDocument()
    expect(screen.getByText(/^3\/21 ảnh\. Ảnh đại diện chỉ thay được/)).toBeInTheDocument()
    expect(screen.getByText('Kéo thả ảnh vào đây hoặc bấm để chọn')).toBeInTheDocument()
    const tiles = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(tiles).toHaveLength(3)
    expect(within(tiles[0]).getByRole('img')).toHaveAttribute('src', expect.stringMatching(/main\.jpg$/))
    expect(within(tiles[2]).getByRole('img')).toHaveAttribute('src', expect.stringMatching(/g2\.jpg$/))
  })

  it('remove a gallery image → "Sẽ xóa" + "Hoàn tác" restores it', () => {
    const onDraft = vi.fn()
    render(<ImagesHarness onDraft={onDraft} />)
    fireEvent.click(screen.getByRole('button', { name: 'Xóa ảnh g1.jpg' }))
    expect(onDraft).toHaveBeenLastCalledWith({ removed: ['g1.jpg'], added: [], mainFileIndex: null })
    expect(screen.getByText('Sẽ xóa')).toBeInTheDocument()
    expect(screen.getByText(/^2\/21 ảnh/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Hoàn tác xóa ảnh g1.jpg' }))
    expect(onDraft).toHaveBeenLastCalledWith({ removed: [], added: [], mainFileIndex: null })
    expect(screen.queryByText('Sẽ xóa')).not.toBeInTheDocument()
  })

  it('adds files, "Làm đại diện" marks the old main "Sẽ được thay", "Bỏ" removes the new one', () => {
    const onDraft = vi.fn()
    const { container } = render(<ImagesHarness onDraft={onDraft} />)
    const a = img('a.png')
    const b = img('b.png')
    fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [a, b] },
    })
    expect(onDraft).toHaveBeenLastCalledWith({ removed: [], added: [a, b], mainFileIndex: null })
    expect(screen.getAllByText('Mới')).toHaveLength(2)
    // thứ tự: đại diện hiện tại → ảnh mới → ảnh phụ
    const tiles = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(within(tiles[1]).getByRole('img')).toHaveAttribute('alt', 'a.png')
    expect(within(tiles[3]).getByRole('img')).toHaveAttribute('src', expect.stringMatching(/g1\.jpg$/))

    fireEvent.click(screen.getByRole('button', { name: 'Làm đại diện: ảnh b.png' }))
    expect(onDraft).toHaveBeenLastCalledWith({ removed: [], added: [a, b], mainFileIndex: 1 })
    expect(screen.getByText('Sẽ được thay')).toBeInTheDocument()
    expect(screen.queryByText('Ảnh đại diện hiện tại')).not.toBeInTheDocument()

    // Bỏ ảnh a (đứng trước ảnh đại diện mới) → chỉ số đại diện dời theo
    fireEvent.click(screen.getByRole('button', { name: 'Xóa ảnh a.png' }))
    expect(onDraft).toHaveBeenLastCalledWith({ removed: [], added: [b], mainFileIndex: 0 })
    // Bỏ ảnh đại diện mới → giữ ảnh cũ
    fireEvent.click(screen.getByRole('button', { name: 'Xóa ảnh b.png' }))
    expect(onDraft).toHaveBeenLastCalledWith({ removed: [], added: [], mainFileIndex: null })
    expect(screen.getByText('Ảnh đại diện hiện tại')).toBeInTheDocument()
  })

  it('product without a main image: first new image shows as the main', () => {
    const a = img('a.png')
    render(
      <ImagesHarness
        product={{ ...PRODUCT, image: '', images: [] } as IProduct}
        initial={{ removed: [], added: [a], mainFileIndex: null }}
      />,
    )
    expect(screen.getByText('Đại diện')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Làm đại diện: ảnh a.png' })).not.toBeInTheDocument()
  })

  it('canUpload=false → notice, no drop zone and no remove buttons', () => {
    const { container } = render(<ImagesHarness canUpload={false} />)
    expect(screen.getByText(dict.editImagesNotAllowed)).toBeInTheDocument()
    expect(container.querySelector('input[type="file"]')).toBeNull()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    const tiles = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(tiles).toHaveLength(3)
    // mọi ô đều có thanh dưới để cùng chiều cao
    tiles.forEach((tile) => expect(tile.querySelector('.border-t.min-h-9')).not.toBeNull())
  })

  it('"Hoàn tác" is disabled when restoring would go past 21', () => {
    const product = {
      ...PRODUCT,
      images: Array.from({ length: 20 }, (_, i) => `g${i}.jpg`),
    } as IProduct
    const onDraft = vi.fn()
    render(
      <ImagesHarness
        product={product}
        initial={{ removed: ['g1.jpg'], added: [img('a.png')], mainFileIndex: null }}
        onDraft={onDraft}
      />,
    )
    expect(screen.getByText(/^21\/21 ảnh/)).toBeInTheDocument()
    const undo = screen.getByRole('button', { name: 'Hoàn tác xóa ảnh g1.jpg' })
    expect(undo).toBeDisabled()
    expect(undo.parentElement).toHaveAttribute('title', 'Đã đủ 21 ảnh. Xóa bớt để thêm ảnh khác.')
    fireEvent.click(undo)
    expect(onDraft).not.toHaveBeenCalled()

    // bỏ ảnh mới → còn chỗ → hoàn tác được
    fireEvent.click(screen.getByRole('button', { name: 'Xóa ảnh a.png' }))
    const undoAgain = screen.getByRole('button', { name: 'Hoàn tác xóa ảnh g1.jpg' })
    expect(undoAgain).toBeEnabled()
    expect(undoAgain.parentElement).not.toHaveAttribute('title')
    fireEvent.click(undoAgain)
    expect(onDraft).toHaveBeenLastCalledWith({ removed: [], added: [], mainFileIndex: null })
    expect(screen.getByText(/^21\/21 ảnh/)).toBeInTheDocument()
  })

  it('full at 21 → drop zone disabled with the full hint, extra files rejected', () => {
    const product = {
      ...PRODUCT,
      images: Array.from({ length: 20 }, (_, i) => `g${i}.jpg`),
    } as IProduct
    const { container } = render(<ImagesHarness product={product} />)
    const input = container.querySelector('input[type="file"]') as HTMLInputElement
    expect(input).toBeDisabled()
    expect(screen.getByText('Đã đủ 21 ảnh. Xóa bớt để thêm ảnh khác.')).toBeInTheDocument()
  })

  it('rejects files over the remaining limit with the create wizard copy', () => {
    const product = {
      ...PRODUCT,
      images: Array.from({ length: 19 }, (_, i) => `g${i}.jpg`),
    } as IProduct
    const onDraft = vi.fn()
    const { container } = render(<ImagesHarness product={product} onDraft={onDraft} />)
    const a = img('a.png')
    fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [a, img('b.png')] },
    })
    expect(onDraft).toHaveBeenLastCalledWith({ removed: [], added: [a], mainFileIndex: null })
    expect(screen.getByRole('alert')).toHaveTextContent('b.png')
  })
})

describe('EditProductStepReview', () => {
  const setup = (
    props: Partial<React.ComponentProps<typeof EditProductStepReview>> = {},
  ) => {
    const onEdit = vi.fn()
    const client = new QueryClient()
    client.setQueryData(['catalogs'], { result: [{ slug: 'banh', name: 'Bánh ngọt' }] })
    render(
      <QueryClientProvider client={client}>
        <EditProductStepReview
          product={PRODUCT}
          infoChanges={[]}
          draft={EMPTY_DRAFT}
          onEdit={onEdit}
          {...props}
        />
      </QueryClientProvider>,
    )
    return { onEdit }
  }

  it('lists info changes as "Nhãn: cũ → mới" with switches as Bật / Tắt', () => {
    setup({
      infoChanges: [
        { field: 'name', from: 'Cà phê sữa', to: 'Cà phê sữa đá' },
        { field: 'catalog', from: 'do-uong', to: 'banh' },
        { field: 'description', from: 'Cà phê phin', to: '' },
        { field: 'isLimit', from: false, to: true },
        { field: 'defaultQuantity', from: null, to: 20 },
        { field: 'isTopSell', from: true, to: false },
      ],
    })
    const items = within(screen.getByRole('list', { name: 'Thông tin' })).getAllByRole('listitem')
    expect(items[0]).toHaveTextContent('Tên mónCà phê sữa → Cà phê sữa đá')
    expect(items[1]).toHaveTextContent('Danh mụcĐồ uống → Bánh ngọt')
    expect(items[2]).toHaveTextContent('Mô tảCà phê phin → (trống)')
    expect(items[3]).toHaveTextContent('Giới hạn số lượngTắt → Bật')
    expect(items[4]).toHaveTextContent('Số lượng mặc định20')
    expect(items[5]).toHaveTextContent('Bán chạyBật → Tắt')
    expect(within(items[0]).getByText('Cà phê sữa').tagName).toBe('S')
    expect(screen.getByText('Không đổi')).toBeInTheDocument() // phần ảnh
    expect(screen.queryByText(dict.editReviewNoChanges)).not.toBeInTheDocument()
  })

  it('summarises image changes and shows the final thumbnails, main first', () => {
    const a = img('a.png')
    const b = img('b.png')
    setup({ draft: { removed: ['g1.jpg'], added: [a, b], mainFileIndex: 1 } })
    expect(screen.getByText('Ảnh (3)')).toBeInTheDocument()
    expect(screen.getByText('đổi ảnh đại diện · thêm 1 ảnh · xóa 1 ảnh')).toBeInTheDocument()
    const thumbs = within(screen.getByRole('list', { name: 'Ảnh (3)' })).getAllByRole('img')
    expect(thumbs.map((t) => t.getAttribute('alt'))).toEqual(['b.png', 'a.png', 'g2.jpg'])
    expect(screen.getAllByText('Không đổi')).toHaveLength(1) // phần thông tin
  })

  it('"Sửa" buttons call onEdit with the step', () => {
    const { onEdit } = setup({ infoChanges: [{ field: 'name', from: 'A', to: 'B' }] })
    fireEvent.click(screen.getByRole('button', { name: 'Sửa phần Thông tin' }))
    expect(onEdit).toHaveBeenLastCalledWith('info')
    fireEvent.click(screen.getByRole('button', { name: 'Sửa phần Ảnh (3)' }))
    expect(onEdit).toHaveBeenLastCalledWith('images')
  })

  it('no changes at all → notice', () => {
    setup()
    expect(screen.getByText(dict.editReviewNoChanges)).toBeInTheDocument()
    expect(screen.getAllByText('Không đổi')).toHaveLength(2)
  })
})

describe('EditProductSaveProgress', () => {
  it('labels jobs with counts and shows the saving heading', () => {
    render(
      <EditProductSaveProgress
        jobs={['info', 'removeImages', 'replaceMain', 'addImages']}
        statuses={{ info: 'done', removeImages: 'running' }}
        counts={{ remove: 2, add: 3 }}
      />,
    )
    expect(screen.getByText(dict.editSaving)).toBeInTheDocument()
    const rows = screen.getAllByRole('listitem')
    expect(rows[0]).toHaveTextContent('Lưu thông tin món')
    expect(rows[1]).toHaveTextContent('Xóa 2 ảnh')
    expect(rows[2]).toHaveTextContent('Đổi ảnh đại diện')
    expect(rows[3]).toHaveTextContent('Tải 3 ảnh mới')
  })

  it('403 (no retry offered) hides the "Bấm Thử lại" hint', () => {
    render(
      <EditProductSaveProgress
        jobs={['addImages']}
        statuses={{ addImages: 'failed' }}
        counts={{ remove: 0, add: 1 }}
        canRetry={false}
      />,
    )
    expect(screen.getByText(dict.editSaveFailed)).toBeInTheDocument()
    expect(screen.queryByText(dict.editSaveFailedHint)).not.toBeInTheDocument()
    expect(screen.queryByText(dict.editSaveFailedNothingSavedHint)).not.toBeInTheDocument()
  })

  it('nothing saved → says so instead of "Các phần đã lưu vẫn giữ"', () => {
    render(
      <EditProductSaveProgress
        jobs={['info']}
        statuses={{ info: 'failed' }}
        counts={{ remove: 0, add: 0 }}
        nothingSaved
      />,
    )
    expect(screen.getByText(dict.editSaveFailedNothingSavedHint)).toBeInTheDocument()
    expect(screen.queryByText(dict.editSaveFailedHint)).not.toBeInTheDocument()
  })

  it('failed job shows failedMessage plus the failed heading and hint', () => {
    render(
      <EditProductSaveProgress
        jobs={['info', 'addImages']}
        statuses={{ info: 'done', addImages: 'failed' }}
        counts={{ remove: 0, add: 1 }}
        failedMessage="Mất kết nối"
      />,
    )
    expect(screen.getByText(dict.editSaveFailed)).toBeInTheDocument()
    expect(screen.getByText(dict.editSaveFailedHint)).toBeInTheDocument()
    const rows = screen.getAllByRole('listitem')
    expect(rows[1]).toHaveClass('border-destructive')
    expect(within(rows[1]).getByText('Mất kết nối')).toBeInTheDocument()
  })
})
