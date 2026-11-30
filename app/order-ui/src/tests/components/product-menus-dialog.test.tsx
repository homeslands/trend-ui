import { useState } from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AxiosError } from 'axios'
import moment from 'moment'

import viMenu from '@/locales/vi/menu.json'
import viCommon from '@/locales/vi/common.json'
import viToast from '@/locales/vi/toast.json'
import enMenu from '@/locales/en/menu.json'
import { ProductMenusDialog } from '@/components/app/dialog'
import { addMenuItems, deleteMenuItem } from '@/api'
import { ROUTE } from '@/constants'
import { MENU_ITEM_MUTATION_KEY } from '@/hooks'
import { showToast } from '@/utils'
import type { IProduct } from '@/types'

// t thật theo file dịch vi để test đọc được như giao diện
const translate = (key: string, opts?: Record<string, unknown>) => {
  const sources = [viMenu, viCommon, viToast] as Record<string, unknown>[]
  let text: unknown
  for (const src of sources) {
    text = key
      .split('.')
      .reduce<unknown>(
        (obj, k) => (obj as Record<string, unknown> | undefined)?.[k],
        src,
      )
    if (typeof text === 'string') break
  }
  if (typeof text !== 'string') return key
  return text.replace(/\{\{(\w+)\}\}/g, (_, name) => String(opts?.[name] ?? ''))
}

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: translate, i18n: { language: 'vi' } }),
}))

const navigate = vi.fn()
vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router-dom')>()),
  useNavigate: () => navigate,
}))

const branchMenus = vi.fn()
vi.mock('@/hooks', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks')>()
  return {
    ...actual,
    useBranchMenus: (slug: string | undefined) => branchMenus(slug),
  }
})

vi.mock('@/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api')>()
  return { ...actual, addMenuItems: vi.fn(), deleteMenuItem: vi.fn() }
})

vi.mock('@/utils', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils')>()
  return { ...actual, showToast: vi.fn() }
})

const add = vi.mocked(addMenuItems)
const remove = vi.mocked(deleteMenuItem)

const axiosErr = (statusCode: number, message?: string) =>
  new AxiosError(
    `Request failed with status code ${statusCode}`,
    undefined,
    undefined,
    undefined,
    {
      data: message === undefined ? { statusCode } : { statusCode, message },
    } as never,
  )

const deferred = () => {
  let resolve!: () => void
  const promise = new Promise<void>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

const day = (offset: number) => moment().add(offset, 'day')
const TODAY = day(0)
const TOMORROW = day(1)

const TRA = {
  slug: 'p-tra',
  name: 'Trà vải',
  isLimit: true,
  catalog: { slug: 'tra', name: 'Trà' },
} as unknown as IProduct
const CAFE = {
  slug: 'p-cafe',
  name: 'Cà phê sữa',
  isLimit: false,
  catalog: { slug: 'cafe', name: 'Cà phê' },
} as unknown as IProduct

const item = (menuSlug: string, product: IProduct) => ({
  slug: `${menuSlug}-${product.slug}`,
  defaultStock: 20,
  currentStock: 20,
  isLocked: false,
  product,
})

const template = (slug: string, dayIndex: number, products: IProduct[]) => ({
  slug,
  dayIndex,
  date: '2026-01-05',
  isTemplate: true,
  menuItems: products.map((p) => item(slug, p)),
})

const dated = (slug: string, date: moment.Moment, products: IProduct[]) => ({
  slug,
  dayIndex: date.isoWeekday() - 1,
  date: date.format('YYYY-MM-DD'),
  isTemplate: false,
  menuItems: products.map((p) => item(slug, p)),
})

// Thứ hai: đã có trà · Thứ ba, Thứ tư: chưa có · hôm nay: có trà · mai: chưa có · hôm qua: bỏ
const makeMenus = () => ({
  templates: [
    template('t-wed', 2, []),
    template('t-mon', 0, [TRA]),
    template('t-tue', 1, []),
  ],
  datedMenus: [
    dated('d-yesterday', day(-1), []),
    dated('d-tomorrow', TOMORROW, []),
    dated('d-today', TODAY, [TRA]),
  ],
  isLoading: false,
  isError: false,
  refetch: vi.fn(),
})

const label = (m: moment.Moment) =>
  `${viCommon.dayOfWeek[String(m.isoWeekday() - 1) as '0']} ${m.format('DD/MM')}`

function Harness({
  product,
  mode,
  queryClient,
}: {
  product: IProduct
  mode: 'add' | 'remove'
  queryClient: QueryClient
}) {
  const [open, setOpen] = useState(true)
  return (
    <QueryClientProvider client={queryClient}>
      <ProductMenusDialog
        product={product}
        mode={mode}
        branchSlug="b1"
        open={open}
        onOpenChange={setOpen}
      />
    </QueryClientProvider>
  )
}

const renderDialog = (mode: 'add' | 'remove', product: IProduct = TRA) => {
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  })
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
  render(<Harness product={product} mode={mode} queryClient={queryClient} />)
  return { queryClient, invalidate, dialog: screen.getByRole('dialog') }
}

const rowOf = (dialog: HTMLElement, text: string) =>
  within(dialog).getByText(text).closest('[data-target]') as HTMLElement
const boxOf = (dialog: HTMLElement, text: string) =>
  within(rowOf(dialog, text)).getByRole('checkbox')

describe('ProductMenusDialog — add', () => {
  beforeEach(() => {
    add.mockReset()
    remove.mockReset()
    navigate.mockReset()
    vi.mocked(showToast).mockReset()
    branchMenus.mockReset()
    branchMenus.mockImplementation(() => makeMenus())
  })

  it('header, groups ordered Mon → Sun then dated from today; menus that already have the item are disabled', () => {
    const { dialog } = renderDialog('add')
    expect(branchMenus).toHaveBeenCalledWith('b1')
    expect(
      within(dialog).getByRole('heading', {
        name: 'Thêm “Trà vải” vào thực đơn',
      }),
    ).toBeInTheDocument()
    expect(
      within(dialog).getByText('Trà · có giới hạn số lượng'),
    ).toBeInTheDocument()
    expect(within(dialog).getByText('Thực đơn mẫu')).toBeInTheDocument()
    expect(
      within(dialog).getByText('Thực đơn theo ngày (sắp tới)'),
    ).toBeInTheDocument()

    const order = Array.from(dialog.querySelectorAll('[data-target]')).map(
      (el) => el.getAttribute('data-target'),
    )
    expect(order).toEqual(['t-mon', 't-tue', 't-wed', 'd-today', 'd-tomorrow'])

    expect(boxOf(dialog, 'Thứ hai')).toBeDisabled()
    expect(within(rowOf(dialog, 'Thứ hai')).getByText('Đã có món')).toBeInTheDocument()
    expect(boxOf(dialog, label(TODAY))).toBeDisabled()
    expect(boxOf(dialog, 'Thứ ba')).toBeEnabled()
    expect(boxOf(dialog, label(TOMORROW))).toBeEnabled()
    expect(
      within(dialog).getByText(
        'Món cần được gắn khu bếp của chi nhánh. Thực đơn đã có món này không chọn được.',
      ),
    ).toBeInTheDocument()
    // chưa chọn → nút chính khoá
    expect(
      within(dialog).getByRole('button', { name: 'Chọn thực đơn' }),
    ).toBeDisabled()
  })

  it('"Chọn cả tuần" / "Chọn tất cả ngày" tick only menus without the item; footer counts', () => {
    const { dialog } = renderDialog('add')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Chọn cả tuần' }))
    expect(boxOf(dialog, 'Thứ ba')).toBeChecked()
    expect(boxOf(dialog, 'Thứ tư')).toBeChecked()
    expect(boxOf(dialog, 'Thứ hai')).not.toBeChecked()
    expect(within(dialog).getByText('2 thực đơn')).toBeInTheDocument()

    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Chọn tất cả ngày' }),
    )
    expect(boxOf(dialog, label(TOMORROW))).toBeChecked()
    expect(boxOf(dialog, label(TODAY))).not.toBeChecked()
    expect(
      within(dialog).getByRole('button', { name: 'Thêm vào 3 thực đơn' }),
    ).toBeEnabled()
  })

  it('daily quantity defaults to 20; must be an integer ≥ 1', () => {
    const { dialog } = renderDialog('add')
    const input = within(dialog).getByLabelText('Số lượng mỗi ngày')
    expect(input).toHaveValue('20')
    expect(
      within(dialog).getByText('áp dụng cho mọi thực đơn được chọn'),
    ).toBeInTheDocument()
    fireEvent.click(boxOf(dialog, 'Thứ ba'))

    fireEvent.change(input, { target: { value: '0' } })
    expect(
      within(dialog).getByRole('button', { name: 'Thêm vào 1 thực đơn' }),
    ).toBeDisabled()
    expect(
      within(dialog).getByText('Nhập số nguyên từ 1 trở lên'),
    ).toBeInTheDocument()

    fireEvent.change(input, { target: { value: '' } })
    expect(
      within(dialog).getByRole('button', { name: 'Thêm vào 1 thực đơn' }),
    ).toBeDisabled()

    // chỉ nhận chữ số
    fireEvent.change(input, { target: { value: '3a5' } })
    expect(input).toHaveValue('35')
    expect(
      within(dialog).getByRole('button', { name: 'Thêm vào 1 thực đơn' }),
    ).toBeEnabled()
  })

  it('Review Focus 4: one POST /menu-item/bulk with one row per selected menu → toast, invalidate, close', async () => {
    add.mockResolvedValue({} as never)
    const { dialog, invalidate } = renderDialog('add')
    fireEvent.change(within(dialog).getByLabelText('Số lượng mỗi ngày'), {
      target: { value: '35' },
    })
    fireEvent.click(boxOf(dialog, 'Thứ ba'))
    fireEvent.click(boxOf(dialog, label(TOMORROW)))
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Thêm vào 2 thực đơn' }),
    )

    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    expect(add).toHaveBeenCalledTimes(1)
    expect(add).toHaveBeenCalledWith([
      {
        menuSlug: 't-tue',
        productSlug: 'p-tra',
        productName: 'Trà vải',
        isLimit: true,
        defaultStock: 35,
      },
      {
        menuSlug: 'd-tomorrow',
        productSlug: 'p-tra',
        productName: 'Trà vải',
        isLimit: true,
        defaultStock: 35,
      },
    ])
    expect(remove).not.toHaveBeenCalled()
    expect(showToast).toHaveBeenCalledWith('Đã thêm Trà vải vào 2 thực đơn')
    const keys = invalidate.mock.calls.map((c) => c[0]?.queryKey)
    expect(keys).toEqual(
      expect.arrayContaining([['menus'], ['specific-menu'], ['products']]),
    )
  })

  it('unlimited item: no quantity input, payload isLimit false / defaultStock 0', async () => {
    add.mockResolvedValue({} as never)
    const { dialog } = renderDialog('add', CAFE)
    expect(
      within(dialog).getByText('Món không giới hạn số lượng.'),
    ).toBeInTheDocument()
    expect(within(dialog).queryByLabelText('Số lượng mỗi ngày')).toBeNull()
    expect(within(dialog).getByText('Cà phê')).toBeInTheDocument()
    fireEvent.click(boxOf(dialog, 'Thứ hai'))
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Thêm vào 1 thực đơn' }),
    )
    await waitFor(() => expect(add).toHaveBeenCalledTimes(1))
    expect(add).toHaveBeenCalledWith([
      {
        menuSlug: 't-mon',
        productSlug: 'p-cafe',
        productName: 'Cà phê sữa',
        isLimit: false,
        defaultStock: 0,
      },
    ])
  })

  it('Review Focus 4: 113006 → kitchen-area message + link, selection kept; link closes and navigates', async () => {
    add.mockRejectedValue(axiosErr(113006, 'Product not belong to chef area'))
    const { dialog } = renderDialog('add')
    fireEvent.click(boxOf(dialog, 'Thứ ba'))
    fireEvent.click(boxOf(dialog, 'Thứ tư'))
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Thêm vào 2 thực đơn' }),
    )

    const alert = await within(dialog).findByRole('alert')
    expect(
      within(alert).getByText('Món chưa được gắn khu bếp của chi nhánh'),
    ).toBeInTheDocument()
    expect(showToast).not.toHaveBeenCalled()
    // giữ lựa chọn để thử lại
    expect(boxOf(dialog, 'Thứ ba')).toBeChecked()
    expect(boxOf(dialog, 'Thứ tư')).toBeChecked()
    expect(
      within(dialog).getByRole('button', { name: 'Thêm vào 2 thực đơn' }),
    ).toBeEnabled()

    fireEvent.click(
      within(alert).getByRole('button', { name: 'Mở trang khu bếp →' }),
    )
    expect(navigate).toHaveBeenCalledWith(ROUTE.STAFF_CHEF_AREA_MANAGEMENT)
    // đóng thẳng, không hỏi bỏ lựa chọn
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('the add error clears when the user changes a tick, quick-selects or edits the quantity', async () => {
    add.mockRejectedValue(axiosErr(113006))
    const { dialog } = renderDialog('add')
    const submit = async () => {
      fireEvent.click(
        within(dialog).getByRole('button', { name: /^Thêm vào \d+ thực đơn$/ }),
      )
      await within(dialog).findByRole('alert')
    }
    fireEvent.click(boxOf(dialog, 'Thứ ba'))
    await submit()
    fireEvent.click(boxOf(dialog, 'Thứ tư'))
    expect(within(dialog).queryByRole('alert')).toBeNull()

    await submit()
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Chọn tất cả ngày' }),
    )
    expect(within(dialog).queryByRole('alert')).toBeNull()

    await submit()
    fireEvent.change(within(dialog).getByLabelText('Số lượng mỗi ngày'), {
      target: { value: '25' },
    })
    expect(within(dialog).queryByRole('alert')).toBeNull()
  })

  it('other errors: BE message, else generic; never the axios JS message; no link', async () => {
    add.mockRejectedValueOnce(axiosErr(500, 'Máy chủ lỗi'))
    const { dialog } = renderDialog('add')
    fireEvent.click(boxOf(dialog, 'Thứ ba'))
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Thêm vào 1 thực đơn' }),
    )
    const alert = await within(dialog).findByRole('alert')
    expect(within(alert).getByText('Máy chủ lỗi')).toBeInTheDocument()
    expect(within(alert).queryByRole('button')).toBeNull()

    add.mockRejectedValueOnce(axiosErr(500))
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Thêm vào 1 thực đơn' }),
    )
    expect(
      await within(dialog).findByText(viToast.toast.requestFailed),
    ).toBeInTheDocument()
    expect(within(dialog).queryByText(/Request failed/)).toBeNull()
    expect(add).toHaveBeenCalledTimes(2)
  })

  it('runs under MENU_ITEM_MUTATION_KEY with global error toast off; cannot close while running', async () => {
    const pending = deferred()
    add.mockImplementation(() => pending.promise as never)
    const { dialog, queryClient } = renderDialog('add')
    fireEvent.click(boxOf(dialog, 'Thứ ba'))
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Thêm vào 1 thực đơn' }),
    )
    await waitFor(() => expect(add).toHaveBeenCalledTimes(1))
    const mutations = queryClient
      .getMutationCache()
      .findAll({ mutationKey: [...MENU_ITEM_MUTATION_KEY] })
    expect(mutations).toHaveLength(1)
    expect(mutations[0].options.meta).toEqual({ ignoreGlobalError: true })

    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Huỷ' })).toBeDisabled()
    expect(boxOf(dialog, 'Thứ tư')).toBeDisabled()

    await act(async () => pending.resolve())
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
  })

  it('closing with ticks asks (DiscardChangesDialog); "Tiếp tục chọn" keeps, "Huỷ bỏ" closes', async () => {
    const { dialog } = renderDialog('add')
    fireEvent.click(boxOf(dialog, 'Thứ ba'))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Huỷ' }))

    const ask = await screen.findByRole('alertdialog')
    expect(within(ask).getByText('Bỏ lựa chọn?')).toBeInTheDocument()
    expect(
      within(ask).getByText('Các thực đơn đã chọn chưa được cập nhật.'),
    ).toBeInTheDocument()
    fireEvent.click(within(ask).getByRole('button', { name: 'Tiếp tục chọn' }))
    await waitFor(() =>
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument(),
    )
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(boxOf(screen.getByRole('dialog'), 'Thứ ba')).toBeChecked()

    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    const ask2 = await screen.findByRole('alertdialog')
    fireEvent.click(within(ask2).getByRole('button', { name: 'Huỷ bỏ' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    expect(add).not.toHaveBeenCalled()
  })

  it('closing with nothing ticked closes right away', () => {
    const { dialog } = renderDialog('add')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Huỷ' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('loading / load error / no menus', () => {
    branchMenus.mockReturnValue({
      ...makeMenus(),
      templates: [],
      datedMenus: [],
      isLoading: true,
    })
    const { dialog } = renderDialog('add')
    expect(within(dialog).getByText('Đang tải...')).toBeInTheDocument()
  })

  it('load error offers reload', () => {
    const refetch = vi.fn()
    branchMenus.mockReturnValue({
      templates: [],
      datedMenus: [],
      isLoading: false,
      isError: true,
      refetch,
    })
    const { dialog } = renderDialog('add')
    expect(
      within(dialog).getByText('Không tải được danh sách thực đơn.'),
    ).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tải lại' }))
    expect(refetch).toHaveBeenCalled()
  })

  it('branch without menus', () => {
    branchMenus.mockReturnValue({
      templates: [],
      datedMenus: [],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    })
    const { dialog } = renderDialog('add')
    expect(
      within(dialog).getByText('Chi nhánh chưa có thực đơn nào.'),
    ).toBeInTheDocument()
  })
})

describe('ProductMenusDialog — remove', () => {
  beforeEach(() => {
    add.mockReset()
    remove.mockReset()
    navigate.mockReset()
    vi.mocked(showToast).mockReset()
    branchMenus.mockReset()
    branchMenus.mockImplementation(() => ({
      ...makeMenus(),
      // Thứ hai + Thứ tư + hôm nay có trà; Thứ ba + mai không có
      templates: [
        template('t-wed', 2, [TRA]),
        template('t-mon', 0, [TRA]),
        template('t-tue', 1, []),
      ],
    }))
  })

  it('menus without the item are disabled; today on sale shows the warning', () => {
    const { dialog } = renderDialog('remove')
    expect(
      within(dialog).getByRole('heading', {
        name: 'Gỡ “Trà vải” khỏi thực đơn',
      }),
    ).toBeInTheDocument()
    expect(within(dialog).queryByLabelText('Số lượng mỗi ngày')).toBeNull()
    expect(boxOf(dialog, 'Thứ ba')).toBeDisabled()
    expect(within(rowOf(dialog, 'Thứ ba')).getByText('Không có món')).toBeInTheDocument()
    expect(boxOf(dialog, label(TOMORROW))).toBeDisabled()
    expect(boxOf(dialog, 'Thứ hai')).toBeEnabled()
    expect(
      within(rowOf(dialog, label(TODAY))).getByText(
        'Đang bán hôm nay — món biến mất ngay',
      ),
    ).toBeInTheDocument()
    expect(
      within(rowOf(dialog, 'Thứ hai')).queryByText(
        'Đang bán hôm nay — món biến mất ngay',
      ),
    ).toBeNull()
    expect(
      within(dialog).getByText(
        'Gỡ khỏi mẫu thì các ngày tạo từ mẫu sau này sẽ không có món. Thực đơn hôm nay đang bán: món biến mất khỏi màn bán ngay.',
      ),
    ).toBeInTheDocument()
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Chọn tất cả mẫu' }),
    )
    expect(boxOf(dialog, 'Thứ hai')).toBeChecked()
    expect(boxOf(dialog, 'Thứ tư')).toBeChecked()
    expect(boxOf(dialog, 'Thứ ba')).not.toBeChecked()
    expect(
      within(dialog).getByRole('button', { name: 'Gỡ khỏi 2 thực đơn' }),
    ).toBeEnabled()
  })

  it('deletes one menu item at a time in list order; all ok → toast, invalidate, close', async () => {
    const pending = [deferred(), deferred(), deferred()]
    let call = 0
    remove.mockImplementation(() => pending[call++].promise as never)
    const { dialog, invalidate, queryClient } = renderDialog('remove')
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Chọn tất cả mẫu' }),
    )
    fireEvent.click(boxOf(dialog, label(TODAY)))
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Gỡ khỏi 3 thực đơn' }),
    )

    await waitFor(() => expect(remove).toHaveBeenCalledTimes(1))
    expect(
      within(dialog).getByText('Đang gỡ khỏi 0/3 thực đơn…'),
    ).toBeInTheDocument()
    expect(
      queryClient
        .getMutationCache()
        .findAll({ mutationKey: [...MENU_ITEM_MUTATION_KEY] })[0].options.meta,
    ).toEqual({ ignoreGlobalError: true })
    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(screen.getByRole('dialog')).toBeInTheDocument()

    await act(async () => pending[0].resolve())
    await waitFor(() => expect(remove).toHaveBeenCalledTimes(2))
    await act(async () => pending[1].resolve())
    await waitFor(() => expect(remove).toHaveBeenCalledTimes(3))
    await act(async () => pending[2].resolve())

    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    expect(remove.mock.calls.map((c) => c[0])).toEqual([
      't-mon-p-tra',
      't-wed-p-tra',
      'd-today-p-tra',
    ])
    expect(add).not.toHaveBeenCalled()
    expect(showToast).toHaveBeenCalledWith('Đã gỡ Trà vải khỏi 3 thực đơn')
    const keys = invalidate.mock.calls.map((c) => c[0]?.queryKey)
    expect(keys).toEqual(
      expect.arrayContaining([['menus'], ['specific-menu'], ['products']]),
    )
  })

  it('one fails (500), one already gone (113000) → result with error; retry only the failed one', async () => {
    remove.mockImplementation(async (slug: string) => {
      if (slug === 't-wed-p-tra') throw axiosErr(500, 'Máy chủ lỗi')
      if (slug === 'd-today-p-tra') throw axiosErr(113000)
      return {} as never
    })
    const { dialog, invalidate } = renderDialog('remove')
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Chọn tất cả mẫu' }),
    )
    fireEvent.click(boxOf(dialog, label(TODAY)))
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Gỡ khỏi 3 thực đơn' }),
    )

    expect(
      await within(dialog).findByText(/Đã gỡ khỏi 2\/3 thực đơn/),
    ).toBeInTheDocument()
    expect(within(dialog).getByText('Máy chủ lỗi')).toBeInTheDocument()
    expect(showToast).not.toHaveBeenCalled()
    expect(
      Array.from(dialog.querySelectorAll('[data-status]')).map((el) =>
        el.getAttribute('data-status'),
      ),
    ).toEqual(['done', 'failed', 'done'])

    remove.mockReset()
    remove.mockResolvedValue({} as never)
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Thử lại 1 thực đơn' }),
    )
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    expect(remove.mock.calls.map((c) => c[0])).toEqual(['t-wed-p-tra'])
    expect(showToast).toHaveBeenCalledWith('Đã gỡ Trà vải khỏi 3 thực đơn')
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['menus'] })
  })

  it('closing the result screen (still failing) refreshes lists without asking', async () => {
    remove.mockRejectedValue(axiosErr(500))
    const { dialog, invalidate } = renderDialog('remove')
    fireEvent.click(boxOf(dialog, 'Thứ hai'))
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Gỡ khỏi 1 thực đơn' }),
    )
    expect(
      await within(dialog).findByText(viToast.toast.requestFailed),
    ).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Đóng' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['menus'] })
  })
})

describe('ProductMenusDialog — uncontrolled with trigger', () => {
  const renderUncontrolled = () =>
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ProductMenusDialog
          product={TRA}
          mode="add"
          branchSlug="b1"
          trigger={<button type="button">mở</button>}
        />
      </QueryClientProvider>,
    )

  beforeEach(() => {
    branchMenus.mockReset()
    branchMenus.mockImplementation(() => makeMenus())
  })

  it('does not query menus before the first open', () => {
    renderUncontrolled()
    expect(branchMenus).not.toHaveBeenCalledWith('b1')
    fireEvent.click(screen.getByRole('button', { name: 'mở' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(branchMenus).toHaveBeenCalledWith('b1')
  })

  it('keeps the menus query while closing (no empty "no menus" flash during fade-out)', () => {
    renderUncontrolled()
    fireEvent.click(screen.getByRole('button', { name: 'mở' }))
    const openedAt = branchMenus.mock.calls.length
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Huỷ' }),
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    const afterOpen = branchMenus.mock.calls.slice(openedAt - 1).map((c) => c[0])
    expect(afterOpen.length).toBeGreaterThan(1)
    expect(afterOpen.every((slug) => slug === 'b1')).toBe(true)
  })

  it('reopening starts fresh: no ticks, quantity back to 20', async () => {
    renderUncontrolled()
    fireEvent.click(screen.getByRole('button', { name: 'mở' }))
    let dialog = screen.getByRole('dialog')
    fireEvent.click(boxOf(dialog, 'Thứ ba'))
    fireEvent.change(within(dialog).getByLabelText('Số lượng mỗi ngày'), {
      target: { value: '7' },
    })
    fireEvent.keyDown(dialog, { key: 'Escape' })
    const ask = await screen.findByRole('alertdialog')
    fireEvent.click(within(ask).getByRole('button', { name: 'Huỷ bỏ' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )

    fireEvent.click(screen.getByRole('button', { name: 'mở' }))
    dialog = screen.getByRole('dialog')
    expect(boxOf(dialog, 'Thứ ba')).not.toBeChecked()
    expect(within(dialog).getByLabelText('Số lượng mỗi ngày')).toHaveValue('20')
    expect(within(dialog).queryByText(/^\d+ thực đơn$/)).toBeNull()
  })
})

describe('productMenus* locale keys', () => {
  it('every vi key exists in en; en has _one for count keys', () => {
    const vi = viMenu.menu as unknown as Record<string, string>
    const en = enMenu.menu as unknown as Record<string, string>
    const keys = Object.keys(vi).filter((k) => k.startsWith('productMenus'))
    expect(keys.length).toBeGreaterThan(0)
    for (const k of keys) {
      expect(en[k], k).toBeTruthy()
      if (vi[k].includes('{{count}}')) expect(en[`${k}_one`], k).toBeTruthy()
    }
  })
})
