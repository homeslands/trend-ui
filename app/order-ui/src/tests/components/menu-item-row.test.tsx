import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen, fireEvent, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import userEvent from '@testing-library/user-event'

import viMenu from '@/locales/vi/menu.json'
import { MenuItemRow } from '@/app/system/menu-detail-management/components/menu-item-row'
import { IMenuItem } from '@/types'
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

const { updateState, deleteState, showToast } = vi.hoisted(() => ({
  updateState: { mutate: vi.fn(), isPending: false },
  deleteState: { mutate: vi.fn(), isPending: false },
  showToast: vi.fn(),
}))

vi.mock('@/hooks', () => ({
  useUpdateMenuItem: () => updateState,
  useDeleteMenuItem: () => deleteState,
}))

vi.mock('@/utils', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils')>()
  return { ...actual, showToast }
})

const makeItem = (over: Partial<IMenuItem> = {}, isLimit = true): IMenuItem =>
  ({
    slug: 'mi1',
    currentStock: 8,
    defaultStock: 30,
    isLocked: false,
    promotion: null,
    product: {
      slug: 'p1',
      name: 'Cà phê sữa',
      isLimit,
      image: '',
      variants: [{ price: 25000 }, { price: 35000 }],
    },
    ...over,
  }) as unknown as IMenuItem

const renderRow = (item: IMenuItem, onChanged = vi.fn()) => {
  const client = new QueryClient()
  return renderWith(client, item, onChanged)
}

const renderWith = (
  client: QueryClient,
  item: IMenuItem,
  onChanged: ReturnType<typeof vi.fn>,
) => {
  rendered = render(
    <QueryClientProvider client={client}>
      <MenuItemRow item={item} menuSlug="m1" onChanged={onChanged} />
    </QueryClientProvider>,
  )
  return onChanged
}

let rendered: ReturnType<typeof render>

const stockButton = () =>
  screen.getByRole('button', { name: /^Sửa tồn kho Cà phê sữa/ })

const openPopover = () => {
  fireEvent.click(stockButton())
  return screen.getByRole('dialog')
}

const lastMutation = () => {
  const calls = updateState.mutate.mock.calls
  return calls[calls.length - 1] as [
    Record<string, unknown>,
    { onSuccess?: () => void },
  ]
}

describe('MenuItemRow', () => {
  beforeEach(() => {
    updateState.mutate = vi.fn()
    updateState.isPending = false
    deleteState.mutate = vi.fn()
    deleteState.isPending = false
    showToast.mockReset()
  })

  it('hiện tên, khoảng giá và ô tồn kho "Còn 8 / 30"', () => {
    renderRow(makeItem())
    expect(screen.getByText('Cà phê sữa')).toBeInTheDocument()
    expect(
      screen.getByText(`${formatCurrency(25000)} - ${formatCurrency(35000)}`),
    ).toBeInTheDocument()
    const btn = stockButton()
    expect(btn).toHaveAccessibleName('Sửa tồn kho Cà phê sữa: còn 8 trên 30')
    expect(within(btn).getByText('Còn 8 / 30')).toBeInTheDocument()
    expect(within(btn).getByText('Sửa')).toBeInTheDocument()
    expect(within(btn).getByTestId('stock-meter')).toHaveAttribute(
      'data-state',
      'ok',
    )
    expect(screen.queryByText('Đang khoá')).not.toBeInTheDocument()
    expect(screen.getByText('Đang bán')).toBeInTheDocument()
  })

  it('hết hàng → "Hết / 20" và thanh trạng thái out', () => {
    renderRow(makeItem({ currentStock: 0, defaultStock: 20 }))
    const btn = stockButton()
    expect(within(btn).getByText('Hết / 20')).toBeInTheDocument()
    expect(within(btn).getByTestId('stock-meter')).toHaveAttribute(
      'data-state',
      'out',
    )
  })

  it('còn ≤ 25% → thanh trạng thái low', () => {
    renderRow(makeItem({ currentStock: 5, defaultStock: 20 }))
    expect(within(stockButton()).getByTestId('stock-meter')).toHaveAttribute(
      'data-state',
      'low',
    )
  })

  it('món không giới hạn → "Không giới hạn", không có nút sửa tồn kho', () => {
    renderRow(
      makeItem({ currentStock: null, defaultStock: null } as never, false),
    )
    expect(screen.getByText('Không giới hạn')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /^Sửa tồn kho/ }),
    ).not.toBeInTheDocument()
  })

  it('món đang khoá → nhãn "Đang khoá" và chữ "Khoá"', () => {
    renderRow(makeItem({ isLocked: true }))
    expect(screen.getByText('Đang khoá')).toBeInTheDocument()
    expect(screen.getByText('Khoá')).toBeInTheDocument()
    expect(
      screen.getByRole('switch', { name: 'Khoá bán Cà phê sữa' }),
    ).toBeChecked()
  })

  describe('khung sửa tồn kho', () => {
    it('mở từ ô tồn kho, hiện tóm tắt và xem trước', () => {
      renderRow(makeItem())
      const pop = openPopover()
      expect(within(pop).getByText('Cà phê sữa')).toBeInTheDocument()
      expect(
        within(pop).getByText('Đang còn 8 / 30 · đã bán 22'),
      ).toBeInTheDocument()
      expect(within(pop).getByLabelText('Số lượng mỗi ngày')).toHaveValue('30')
      expect(
        within(pop).getByText('Sau khi lưu: còn 8 / 30.'),
      ).toBeInTheDocument()
    })

    it('nhập 20 không đặt lại (đã bán 22) → chặn với câu lỗi; tick đặt lại thì cho', () => {
      renderRow(makeItem())
      const pop = openPopover()
      fireEvent.change(within(pop).getByLabelText('Số lượng mỗi ngày'), {
        target: { value: '20' },
      })
      const input = within(pop).getByLabelText('Số lượng mỗi ngày')
      expect(input).toHaveAccessibleDescription(
        'Số mỗi ngày phải từ 22 trở lên (đang còn 8, đã bán 22), hoặc tick “Đặt lại”.',
      )
      expect(within(pop).queryByRole('alert')).not.toBeInTheDocument()
      expect(within(pop).getByRole('button', { name: 'Lưu' })).toBeDisabled()

      fireEvent.click(
        within(pop).getByRole('checkbox', {
          name: 'Đặt lại số đang còn bằng số mỗi ngày (bắt đầu bán lại từ đầu)',
        }),
      )
      expect(input).toHaveAccessibleDescription('Sau khi lưu: còn 20 / 20.')
      expect(within(pop).getByRole('button', { name: 'Lưu' })).toBeEnabled()
    })

    it('còn 25 / 30, nhập 10 không đặt lại → chặn vì thấp hơn số đang còn', () => {
      renderRow(makeItem({ currentStock: 25, defaultStock: 30 }))
      const pop = openPopover()
      fireEvent.change(within(pop).getByLabelText('Số lượng mỗi ngày'), {
        target: { value: '10' },
      })
      expect(
        within(pop).getByLabelText('Số lượng mỗi ngày'),
      ).toHaveAccessibleDescription(
        'Số mỗi ngày phải từ 25 trở lên (đang còn 25, đã bán 5), hoặc tick “Đặt lại”.',
      )
      expect(within(pop).getByRole('button', { name: 'Lưu' })).toBeDisabled()
    })

    it.each(['', '0', '2.5', 'abc'])('nhập "%s" → "Nhập số từ 1 trở lên."', (value) => {
      renderRow(makeItem())
      const pop = openPopover()
      fireEvent.change(within(pop).getByLabelText('Số lượng mỗi ngày'), {
        target: { value },
      })
      expect(
        within(pop).getByLabelText('Số lượng mỗi ngày'),
      ).toHaveAccessibleDescription('Nhập số từ 1 trở lên.')
      expect(within(pop).getByRole('button', { name: 'Lưu' })).toBeDisabled()
    })

    it('số nhanh và nút tăng / giảm đổi giá trị', () => {
      renderRow(makeItem())
      const pop = openPopover()
      const input = within(pop).getByLabelText('Số lượng mỗi ngày')
      fireEvent.click(within(pop).getByRole('button', { name: '50' }))
      expect(input).toHaveValue('50')
      expect(
        within(pop).getByText('Sau khi lưu: còn 28 / 50.'),
      ).toBeInTheDocument()
      fireEvent.click(within(pop).getByRole('button', { name: 'Tăng' }))
      expect(input).toHaveValue('51')
      fireEvent.click(within(pop).getByRole('button', { name: 'Giảm' }))
      fireEvent.click(within(pop).getByRole('button', { name: 'Giảm' }))
      expect(input).toHaveValue('49')
    })

    it('lưu gửi payload đúng rồi báo, đóng khung và gọi onChanged', () => {
      const onChanged = renderRow(makeItem())
      const pop = openPopover()
      fireEvent.change(within(pop).getByLabelText('Số lượng mỗi ngày'), {
        target: { value: '40' },
      })
      fireEvent.click(within(pop).getByRole('button', { name: 'Lưu' }))

      const [payload, options] = lastMutation()
      expect(payload).toEqual({
        slug: 'mi1',
        menuSlug: 'm1',
        productSlug: 'p1',
        productName: 'Cà phê sữa',
        defaultStock: 40,
        isLocked: false,
        isResetCurrentStock: false,
      })
      expect(onChanged).not.toHaveBeenCalled()

      act(() => options.onSuccess?.())
      expect(showToast).toHaveBeenCalledWith('Đã lưu tồn kho Cà phê sữa')
      expect(onChanged).toHaveBeenCalledTimes(1)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('ô nhập mô tả bằng câu xem trước; lỗi nằm trong vùng aria-live="polite"', () => {
      renderRow(makeItem())
      const pop = openPopover()
      const input = within(pop).getByLabelText('Số lượng mỗi ngày')
      expect(input).toHaveAccessibleDescription('Sau khi lưu: còn 8 / 30.')
      fireEvent.change(input, { target: { value: '0' } })
      const error = within(pop).getByText('Nhập số từ 1 trở lên.')
      expect(error.closest('[aria-live="polite"]')).not.toBeNull()
    })

    it('Enter trong ô nhập → lưu', async () => {
      renderRow(makeItem())
      const pop = openPopover()
      const input = within(pop).getByLabelText('Số lượng mỗi ngày')
      await userEvent.clear(input)
      await userEvent.type(input, '45{Enter}')
      expect(updateState.mutate).toHaveBeenCalledTimes(1)
      expect(lastMutation()[0]).toMatchObject({ defaultStock: 45 })
    })

    it('Enter khi giá trị không hợp lệ → không gửi', async () => {
      renderRow(makeItem())
      const pop = openPopover()
      const input = within(pop).getByLabelText('Số lượng mỗi ngày')
      await userEvent.clear(input)
      await userEvent.type(input, '5{Enter}')
      expect(updateState.mutate).not.toHaveBeenCalled()
    })

    it('lưu khi tick đặt lại gửi isResetCurrentStock: true', () => {
      renderRow(makeItem())
      const pop = openPopover()
      fireEvent.change(within(pop).getByLabelText('Số lượng mỗi ngày'), {
        target: { value: '20' },
      })
      fireEvent.click(within(pop).getByRole('checkbox'))
      fireEvent.click(within(pop).getByRole('button', { name: 'Lưu' }))
      expect(lastMutation()[0]).toMatchObject({
        defaultStock: 20,
        isResetCurrentStock: true,
      })
    })

    it('đang gửi → nút Lưu bị khoá', () => {
      updateState.isPending = true
      renderRow(makeItem())
      const pop = openPopover()
      expect(within(pop).getByRole('button', { name: 'Lưu' })).toBeDisabled()
    })

    it('Huỷ đóng khung, không gửi', () => {
      renderRow(makeItem())
      const pop = openPopover()
      fireEvent.click(within(pop).getByRole('button', { name: 'Huỷ' }))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(updateState.mutate).not.toHaveBeenCalled()
    })
  })

  describe('công tắc khoá bán', () => {
    it('gạt khoá gửi isLocked đảo, giữ defaultStock, isResetCurrentStock: false', () => {
      const onChanged = renderRow(makeItem())
      fireEvent.click(screen.getByRole('switch', { name: 'Khoá bán Cà phê sữa' }))
      const [payload, options] = lastMutation()
      expect(payload).toEqual({
        slug: 'mi1',
        menuSlug: 'm1',
        productSlug: 'p1',
        productName: 'Cà phê sữa',
        defaultStock: 30,
        isLocked: true,
        isResetCurrentStock: false,
      })
      act(() => options.onSuccess?.())
      expect(showToast).toHaveBeenCalledWith('Đã khoá Cà phê sữa')
      expect(onChanged).toHaveBeenCalledTimes(1)
    })

    it('mở khoá món đang khoá → isLocked: false, báo "Đã mở bán"', () => {
      renderRow(makeItem({ isLocked: true }))
      fireEvent.click(screen.getByRole('switch'))
      const [payload, options] = lastMutation()
      expect(payload).toMatchObject({ isLocked: false })
      act(() => options.onSuccess?.())
      expect(showToast).toHaveBeenCalledWith('Đã mở bán Cà phê sữa')
    })

    it('món không giới hạn (defaultStock null) gửi defaultStock 0', () => {
      renderRow(
        makeItem({ currentStock: null, defaultStock: null } as never, false),
      )
      fireEvent.click(screen.getByRole('switch'))
      expect(lastMutation()[0]).toMatchObject({
        defaultStock: 0,
        isLocked: true,
        isResetCurrentStock: false,
      })
    })

    it('đang gửi → công tắc bị khoá, không gửi đúp', () => {
      updateState.isPending = true
      renderRow(makeItem())
      const sw = screen.getByRole('switch')
      expect(sw).toBeDisabled()
      fireEvent.click(sw)
      expect(updateState.mutate).not.toHaveBeenCalled()
    })
  })

  it('ảnh món có alt rỗng (tên đã nằm ngay cạnh)', () => {
    renderRow(makeItem())
    expect(rendered.container.querySelector('img')).toHaveAttribute('alt', '')
  })

  it('thứ tự Tab: ô tồn kho → công tắc khoá → nút xoá (nút xoá cuối DOM)', () => {
    renderRow(makeItem())
    const focusables = Array.from(
      rendered.container.querySelectorAll('button'),
    ).map((el) => el.getAttribute('aria-label'))
    expect(focusables).toEqual([
      'Sửa tồn kho Cà phê sữa: còn 8 trên 30',
      'Khoá bán Cà phê sữa',
      'Xoá Cà phê sữa khỏi thực đơn',
    ])
    // màn hẹp đặt nút xoá lên hàng 1 bằng lưới, không dùng order
    const del = screen.getByRole('button', { name: 'Xoá Cà phê sữa khỏi thực đơn' })
    expect(rendered.container.innerHTML).not.toMatch(/\border-/)
    expect(del.parentElement?.className).toMatch(/row-start-1/)
  })

  it('nút xoá mở xác nhận xoá hiện có', () => {
    renderRow(makeItem())
    fireEvent.click(
      screen.getByRole('button', { name: 'Xoá Cà phê sữa khỏi thực đơn' }),
    )
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('Xóa thực đơn')).toBeInTheDocument()
    expect(dialog).toHaveTextContent(
      'Bạn có chắc muốn xóa món Cà phê sữa khỏi thực đơn không?',
    )
  })

  describe('chế độ chọn (selectable)', () => {
    const renderSelectable = (
      item: IMenuItem,
      selected = false,
      onSelectedChange = vi.fn(),
    ) => {
      rendered = render(
        <QueryClientProvider client={new QueryClient()}>
          <MenuItemRow
            item={item}
            menuSlug="m1"
            onChanged={vi.fn()}
            selectable
            selected={selected}
            onSelectedChange={onSelectedChange}
          />
        </QueryClientProvider>,
      )
      return onSelectedChange
    }

    it('có ô tick đầu dòng; ẩn công tắc khoá, nút xoá và nút sửa tồn kho', () => {
      renderSelectable(makeItem())
      const box = screen.getByRole('checkbox', { name: 'Chọn Cà phê sữa' })
      expect(box).toHaveAttribute('aria-checked', 'false')
      expect(screen.queryByRole('switch')).not.toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: /^Xoá Cà phê sữa/ }),
      ).not.toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: /^Sửa tồn kho/ }),
      ).not.toBeInTheDocument()
      // ô tồn kho chỉ còn chữ + thanh, không có "Sửa"
      expect(screen.getByText('Còn 8 / 30')).toBeInTheDocument()
      expect(screen.getByTestId('stock-meter')).toBeInTheDocument()
      expect(screen.queryByText('Sửa')).not.toBeInTheDocument()
      // ô tick là phần tử tương tác duy nhất của dòng
      expect(rendered.container.querySelectorAll('button')).toHaveLength(1)
    })

    it('ô tick có scroll-margin đáy để Tab tới không bị thanh dính đáy che', () => {
      renderSelectable(makeItem())
      expect(
        screen.getByRole('checkbox', { name: 'Chọn Cà phê sữa' }).className,
      ).toMatch(/\bscroll-mb-32\b/)
    })

    it('bấm vào dòng (tên) → tick', () => {
      const onSelectedChange = renderSelectable(makeItem())
      fireEvent.click(screen.getByText('Cà phê sữa'))
      expect(onSelectedChange).toHaveBeenCalledTimes(1)
      expect(onSelectedChange).toHaveBeenCalledWith(true)
    })

    it('bấm ô tồn kho → tick dòng, không mở khung sửa tồn kho', () => {
      const onSelectedChange = renderSelectable(makeItem())
      fireEvent.click(screen.getByText('Còn 8 / 30'))
      expect(onSelectedChange).toHaveBeenCalledWith(true)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('bấm ô tick → đổi đúng một lần (không cộng thêm lần bấm dòng)', () => {
      const onSelectedChange = renderSelectable(makeItem(), true)
      const box = screen.getByRole('checkbox', { name: 'Chọn Cà phê sữa' })
      expect(box).toHaveAttribute('aria-checked', 'true')
      fireEvent.click(box)
      expect(onSelectedChange).toHaveBeenCalledTimes(1)
      expect(onSelectedChange).toHaveBeenCalledWith(false)
    })

    it('Space trên ô tick → tick (bàn phím)', async () => {
      const user = userEvent.setup()
      const onSelectedChange = renderSelectable(makeItem())
      screen.getByRole('checkbox', { name: 'Chọn Cà phê sữa' }).focus()
      await user.keyboard(' ')
      expect(onSelectedChange).toHaveBeenCalledTimes(1)
      expect(onSelectedChange).toHaveBeenCalledWith(true)
    })

    it('món không giới hạn → vẫn hiện "Không giới hạn"', () => {
      renderSelectable(
        makeItem({ currentStock: null, defaultStock: null } as never, false),
      )
      expect(screen.getByText('Không giới hạn')).toBeInTheDocument()
    })

    it('ngoài chế độ chọn không có ô tick', () => {
      renderRow(makeItem())
      expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    })
  })

  // Dữ liệu cũ: sản phẩm đã bị xoá mềm → BE trả product null
  describe('sản phẩm đã bị xoá (product null)', () => {
    const deletedItem = () =>
      ({
        slug: 'b',
        product: null,
        defaultStock: null,
        currentStock: null,
        isLocked: false,
      }) as unknown as IMenuItem

    it('hiện ảnh mặc định, tên "Sản phẩm đã bị xoá" và lời nhắc; mờ đi', () => {
      renderRow(deletedItem())
      const name = screen.getByText('Sản phẩm đã bị xoá')
      expect(
        screen.getByText('Không còn bán được — nên gỡ khỏi thực đơn'),
      ).toBeInTheDocument()
      const img = rendered.container.querySelector('img')!
      expect(img.getAttribute('src')).toMatch(/default-product-image/)
      expect(img).toHaveAttribute('alt', '')
      expect(name.closest('[data-deleted-product]')).not.toBeNull()
      expect(
        rendered.container.querySelector('[data-deleted-product]')!.className,
      ).toMatch(/text-muted-foreground/)
    })

    it('không có ô tồn kho, công tắc khoá; có nút xoá', () => {
      renderRow(deletedItem())
      expect(screen.queryByRole('switch')).not.toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: /^Sửa tồn kho/ }),
      ).not.toBeInTheDocument()
      expect(screen.queryByText('Không giới hạn')).not.toBeInTheDocument()
      expect(screen.queryByText('Đang bán')).not.toBeInTheDocument()
      expect(rendered.container.querySelectorAll('button')).toHaveLength(1)
      expect(
        screen.getByRole('button', {
          name: 'Xoá Sản phẩm đã bị xoá khỏi thực đơn',
        }),
      ).toBeInTheDocument()
    })

    it('nút xoá mở xác nhận có tên "Sản phẩm đã bị xoá" và xoá theo slug món', () => {
      const onChanged = renderRow(deletedItem())
      fireEvent.click(
        screen.getByRole('button', {
          name: 'Xoá Sản phẩm đã bị xoá khỏi thực đơn',
        }),
      )
      const dialog = screen.getByRole('dialog')
      expect(dialog).toHaveTextContent(
        'Bạn có chắc muốn xóa món Sản phẩm đã bị xoá khỏi thực đơn không?',
      )
      fireEvent.click(
        within(dialog).getByRole('button', { name: 'common.confirmDelete' }),
      )
      expect(deleteState.mutate).toHaveBeenCalledTimes(1)
      const [slug, opts] = deleteState.mutate.mock.calls[0] as [
        string,
        { onSuccess: () => void },
      ]
      expect(slug).toBe('b')
      act(() => opts.onSuccess())
      expect(onChanged).toHaveBeenCalled()
    })

    it('chế độ chọn: chỉ có ô tick (chọn được), không có nút xoá', () => {
      const onSelectedChange = vi.fn()
      rendered = render(
        <QueryClientProvider client={new QueryClient()}>
          <MenuItemRow
            item={deletedItem()}
            menuSlug="m1"
            onChanged={vi.fn()}
            selectable
            onSelectedChange={onSelectedChange}
          />
        </QueryClientProvider>,
      )
      const box = screen.getByRole('checkbox', {
        name: 'Chọn Sản phẩm đã bị xoá',
      })
      expect(rendered.container.querySelectorAll('button')).toHaveLength(1)
      expect(screen.queryByRole('switch')).not.toBeInTheDocument()
      fireEvent.click(screen.getByText('Sản phẩm đã bị xoá'))
      expect(onSelectedChange).toHaveBeenCalledWith(true)
      fireEvent.click(box)
      expect(onSelectedChange).toHaveBeenCalledTimes(2)
    })
  })

  it('đang xoá → nút xác nhận xoá bị khoá, bấm không gửi lần hai', () => {
    deleteState.isPending = true
    renderRow(makeItem())
    fireEvent.click(
      screen.getByRole('button', { name: 'Xoá Cà phê sữa khỏi thực đơn' }),
    )
    const confirm = within(screen.getByRole('dialog')).getByRole('button', {
      name: 'common.confirmDelete',
    })
    expect(confirm).toBeDisabled()
    fireEvent.click(confirm)
    expect(deleteState.mutate).not.toHaveBeenCalled()
  })
})
