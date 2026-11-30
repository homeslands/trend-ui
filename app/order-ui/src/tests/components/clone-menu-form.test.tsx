import { Fragment, StrictMode } from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  render,
  screen,
  waitFor,
  fireEvent,
  within,
  cleanup,
} from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { AxiosError } from 'axios'

import moment from 'moment'

import viMenu from '@/locales/vi/menu.json'
import enMenu from '@/locales/en/menu.json'
import viCommon from '@/locales/vi/common.json'
import viToast from '@/locales/vi/toast.json'
import { CloneMenuForm, CloneMenuInitialSelection } from '@/components/app/form'
import { CreateMenuDialog } from '@/components/app/dialog'
import { Role } from '@/constants'
import { useUserStore } from '@/stores'
import { IMenu, IUserInfo } from '@/types'
import { showErrorToast, showToast } from '@/utils'
import { recordServerTime, resetServerClock } from '@/utils/server-clock'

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

const mutateAsync = vi.fn()
const createMenuAsync = vi.fn()
const branchMenus = vi.fn()

vi.mock('@/hooks', async () => ({
  useBranchMenus: () => branchMenus(),
  useCloneMenu: () => ({ mutateAsync }),
  useCreateBlankMenu: () => ({ mutateAsync: createMenuAsync }),
  useBranch: () => ({ data: undefined }),
  // đồng hồ thật (giờ server, múi giờ VN) theo Date đã giả
  useMenuClock: (
    await vi.importActual<typeof import('@/hooks/use-menu-clock')>(
      '@/hooks/use-menu-clock',
    )
  ).useMenuClock,
}))

vi.mock('@/utils', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils')>()
  return { ...actual, showToast: vi.fn(), showErrorToast: vi.fn() }
})

const items = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, i) => ({
    slug: `${prefix}-item-${i}`,
    product: {
      slug: `${prefix}-p${i}`,
      name: `${prefix} ${i + 1}`,
      image: i === 0 ? '' : `${prefix}-${i}.png`,
      variants: [{ price: 30000 + i * 1000 }],
    },
  }))

const menu = (
  slug: string,
  date: string,
  isTemplate = false,
  dayIndex: number | null = null,
  itemCount = 0,
): IMenu =>
  ({
    slug,
    date,
    isTemplate,
    dayIndex,
    branch: { slug: 'b1' },
    createdAt: '2026-11-01T00:00:00Z',
    menuItems: items(slug, itemCount),
  }) as unknown as IMenu

// Hôm nay 20/11/2026 (Thứ 6)
const todayMenu = menu('today-menu', '2026-11-20', false, null, 8)
const sundayMenu = menu('sun-menu', '2026-11-22', false, null, 2)
const mondayTemplate = menu('mon-template', '2026-11-23', true, 0, 2)
const templates = [mondayTemplate]
const datedMenus = [todayMenu, sundayMenu]

const useMenus = (tpls: IMenu[], dated: IMenu[]) =>
  branchMenus.mockReturnValue({
    templates: tpls,
    datedMenus: dated,
    allMenus: [...tpls, ...dated],
    isLoading: false,
  })

const axios117008 = (message: string) =>
  new AxiosError('x', undefined, undefined, undefined, {
    data: { statusCode: 117008, message },
  } as never)

const axiosCode = (statusCode: number, message = 'x') =>
  new AxiosError('x', undefined, undefined, undefined, {
    data: { statusCode, message },
  } as never)

// Promise điều khiển được: kiểm tra từng lần gọi chạy tuần tự
const deferred = () => {
  let resolve!: (v: unknown) => void
  let reject!: (e: unknown) => void
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const renderForm = (
  onDone = vi.fn(),
  lockedSource?: IMenu,
  extra: {
    canCopy?: boolean
    onNavigate?: (path: string) => void
    onBusyChange?: (busy: boolean) => void
    onDirtyChange?: (dirty: boolean) => void
    onCancel?: () => void
    branchSlug?: string
    strict?: boolean
    initialSelection?: CloneMenuInitialSelection
  } = {},
) => {
  const qc = new QueryClient()
  const invalidate = vi.spyOn(qc, 'invalidateQueries')
  const onNavigate = extra.onNavigate ?? vi.fn()
  const Wrap = extra.strict ? StrictMode : Fragment
  render(
    <Wrap>
    <MemoryRouter>
      <QueryClientProvider client={qc}>
        <CloneMenuForm
          branchSlug={extra.branchSlug ?? 'b1'}
          lockedSource={lockedSource}
          canCopy={extra.canCopy ?? true}
          onDone={onDone}
          onCancel={extra.onCancel}
          onNavigate={onNavigate}
          onBusyChange={extra.onBusyChange}
          onDirtyChange={extra.onDirtyChange}
          initialSelection={extra.initialSelection}
        />
      </QueryClientProvider>
    </MemoryRouter>
    </Wrap>,
  )
  return { onDone, invalidate, onNavigate }
}

const submitButton = () =>
  screen.getByRole('button', { name: /^(Tạo|Nhân bản) \d/ })
const dayCell = (day: number) =>
  screen.getByRole('gridcell', { name: String(day) })
const radio = (title: string) =>
  screen.getByRole('radio', { name: new RegExp(`^${title}`) })
const pickTemplateType = () => fireEvent.click(radio('Thực đơn mẫu hằng tuần'))
const pickBlank = () => fireEvent.click(radio('Bắt đầu trống'))
const TODAY_STOCK_WARNING =
  'Thực đơn hôm nay đang bán: tồn kho sẽ đặt lại theo thực đơn nguồn.'

// ----- wizard -----
const NEXT = 'Tiếp tục'
const BACK = 'Quay lại'
const nextButton = () => screen.getByRole('button', { name: NEXT })
const next = () => fireEvent.click(nextButton())
const back = () => fireEvent.click(screen.getByRole('button', { name: BACK }))
const stepName = (li: Element) => (li.textContent ?? '').replace(/^\d+/, '')
const currentStepItem = () =>
  screen.getByRole('listitem', { current: 'step' })
const currentStep = () => stepName(currentStepItem())
const stepNames = () =>
  Array.from(
    currentStepItem().closest('ol')?.querySelectorAll('li:not([aria-hidden])') ??
      [],
  ).map(stepName)
// Bấm "Tiếp tục" tới khi thanh bước ở bước `name`
const goToStep = (name: string) => {
  for (let i = 0; i < 4 && currentStep() !== name; i++) next()
  expect(currentStep()).toBe(name)
}
const jumpTo = (name: string) =>
  fireEvent.click(screen.getByRole('button', { name: `Quay về bước ${name}` }))
const editButtons = () => screen.getAllByRole('button', { name: 'Sửa' })

describe('CloneMenuForm', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-20T09:00:00+07:00'))
    mutateAsync.mockReset()
    createMenuAsync.mockReset()
    vi.mocked(showToast).mockClear()
    vi.mocked(showErrorToast).mockClear()
    useMenus(templates, datedMenus)
    Element.prototype.hasPointerCapture ??= () => false
    Element.prototype.releasePointerCapture ??= () => {}
    Element.prototype.scrollIntoView ??= () => {}
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  describe('wizard steps', () => {
    it('manager creating gets Loại → Món → Ngày → Xác nhận, starting on Loại', () => {
      renderForm()
      expect(stepNames()).toEqual(['Loại', 'Món', 'Ngày', 'Xác nhận'])
      expect(currentStep()).toBe('Loại')
      expect(
        screen.getByRole('heading', {
          name: 'Bạn muốn tạo loại thực đơn nào?',
        }),
      ).toBeInTheDocument()
      expect(
        screen.getByText('Chọn một loại rồi bấm Tiếp tục.'),
      ).toBeInTheDocument()
      expect(radio('Thực đơn theo ngày')).toHaveAttribute('aria-checked', 'true')
      expect(radio('Thực đơn theo ngày')).toHaveAccessibleName(
        /Ví dụ: thực đơn cho tuần sau, ngày lễ\.$/,
      )
      expect(radio('Thực đơn mẫu hằng tuần')).toHaveAccessibleName(
        /Ví dụ: mẫu Thứ năm dùng lặp lại mỗi tuần\.$/,
      )
      expect(screen.getByRole('button', { name: 'Hủy' })).toBeEnabled()
      expect(
        screen.queryByRole('button', { name: BACK }),
      ).not.toBeInTheDocument()

      next()
      expect(currentStep()).toBe('Món')
      // nút vừa bấm có thể biến mất → focus về tiêu đề bước mới
      expect(
        screen.getByRole('heading', { name: 'Thực đơn mới có những món gì?' }),
      ).toHaveFocus()
      expect(
        screen.getByText(
          'Chép từ thực đơn có sẵn cho nhanh, hoặc tạo trống rồi thêm món sau.',
        ),
      ).toBeInTheDocument()
      expect(radio('Chép từ thực đơn có sẵn')).toHaveAttribute(
        'aria-checked',
        'true',
      )

      next()
      expect(currentStep()).toBe('Ngày')
      expect(
        screen.getByRole('heading', { name: 'Áp dụng cho những ngày nào?' }),
      ).toBeInTheDocument()
      expect(screen.getByText('Tối đa 31 ngày')).toBeInTheDocument()
      expect(
        screen.getByText(
          'Chép từ Thứ sáu 20/11/2026 (hôm nay). Ngày đã có thực đơn sẽ được thay danh sách món.',
        ),
      ).toBeInTheDocument()
    })

    it('duplicate and roles that cannot copy skip the Món step', () => {
      renderForm(vi.fn(), mondayTemplate)
      expect(stepNames()).toEqual(['Loại', 'Ngày', 'Xác nhận'])
      cleanup()
      renderForm(vi.fn(), undefined, { canCopy: false })
      expect(stepNames()).toEqual(['Loại', 'Ngày', 'Xác nhận'])
      next()
      expect(
        screen.getByText('Thực đơn trống. Ngày đã có thực đơn không chọn được.'),
      ).toBeInTheDocument()
    })

    it('the third step is called "Thứ" for weekly templates', () => {
      renderForm()
      pickTemplateType()
      expect(stepNames()).toEqual(['Loại', 'Món', 'Thứ', 'Xác nhận'])
      goToStep('Thứ')
      expect(
        screen.getByRole('heading', { name: 'Tạo mẫu cho những thứ nào?' }),
      ).toBeInTheDocument()
      expect(
        screen.getByText(
          'Chép từ Thứ sáu 20/11/2026 (hôm nay). Thứ đã có mẫu thì sửa trong trang mẫu đó.',
        ),
      ).toBeInTheDocument()
    })

    it('"Hủy" on the first step calls onCancel, falling back to onDone', () => {
      const onCancel = vi.fn()
      const { onDone } = renderForm(vi.fn(), undefined, { onCancel })
      fireEvent.click(screen.getByRole('button', { name: 'Hủy' }))
      expect(onCancel).toHaveBeenCalledTimes(1)
      expect(onDone).not.toHaveBeenCalled()
      cleanup()
      const second = renderForm()
      fireEvent.click(screen.getByRole('button', { name: 'Hủy' }))
      expect(second.onDone).toHaveBeenCalledTimes(1)
    })

    it('the dates step blocks "Tiếp tục" until a date is picked; summary only on Ngày and Xác nhận', () => {
      renderForm()
      goToStep('Ngày')
      expect(
        screen.getByText(
          'Chưa chọn ngày nào. Chọn trên lịch hoặc dùng nút chọn nhanh.',
        ),
      ).toBeInTheDocument()
      expect(screen.getByText('Đã chọn (0)')).toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: 'Chọn ngày để tiếp tục' }),
      ).toBeDisabled()
      expect(
        screen.queryByRole('button', { name: NEXT }),
      ).not.toBeInTheDocument()

      fireEvent.click(dayCell(24))
      expect(nextButton()).toBeEnabled()
      expect(screen.getByText('1 tạo mới')).toBeInTheDocument()

      back()
      expect(currentStep()).toBe('Món')
      expect(screen.queryByText('1 tạo mới')).not.toBeInTheDocument()
      jumpTo('Loại')
      expect(screen.queryByText('1 tạo mới')).not.toBeInTheDocument()

      goToStep('Xác nhận')
      expect(screen.getByText('1 tạo mới')).toBeInTheDocument()
    })

    it('going back keeps the selection', () => {
      renderForm()
      goToStep('Ngày')
      fireEvent.click(dayCell(24))
      back()
      next()
      expect(currentStep()).toBe('Ngày')
      expect(screen.getByText('Đã chọn (1)')).toBeInTheDocument()
      expect(dayCell(24)).toHaveAttribute('aria-selected', 'true')
    })

    it('Review Focus 1: switching to "Bắt đầu trống" drops 22/11 and says so', () => {
      renderForm()
      goToStep('Ngày')
      fireEvent.click(dayCell(22))
      fireEvent.click(dayCell(24))
      expect(screen.getByText('1 tạo mới · 1 thay món')).toBeInTheDocument()

      jumpTo('Món')
      pickBlank()
      expect(radio('Bắt đầu trống')).toHaveAttribute('aria-checked', 'true')
      expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
      expect(
        screen.getByText(
          'Các thực đơn được tạo sẽ chưa có món; thêm món sau ở trang chi tiết. Ngày đã có thực đơn không chọn được ở chế độ này. Chọn nhiều ngày thì hệ thống tạo lần lượt từng thực đơn và hiện tiến trình.',
        ),
      ).toBeInTheDocument()
      next()

      expect(currentStep()).toBe('Ngày')
      expect(screen.getByText('Đã chọn (1)')).toBeInTheDocument()
      expect(screen.queryByText('Chủ nhật, 22/11')).not.toBeInTheDocument()
      expect(dayCell(22)).not.toHaveAttribute('aria-selected', 'true')
      const notice = screen.getByText(
        'Đã bỏ 22/11 khỏi lựa chọn vì không dùng được với lựa chọn món mới.',
      )
      expect(notice.closest('[role="status"]')).not.toBeNull()

      fireEvent.click(screen.getByRole('button', { name: 'Đóng thông báo' }))
      expect(
        screen.queryByText(/^Đã bỏ 22\/11/),
      ).not.toBeInTheDocument()

      next()
      expect(submitButton().textContent).toBe('Tạo 1 thực đơn trống')
    })

    it('the dropped-dates notice goes away once the dates step is left', () => {
      renderForm()
      goToStep('Ngày')
      fireEvent.click(dayCell(22))
      fireEvent.click(dayCell(24))
      jumpTo('Món')
      pickBlank()
      next()
      expect(screen.getByText(/^Đã bỏ 22\/11/)).toBeInTheDocument()
      next()
      back()
      expect(currentStep()).toBe('Ngày')
      expect(screen.queryByText(/^Đã bỏ 22\/11/)).not.toBeInTheDocument()
    })

    it('Review Focus 2: changing the type clears the selection with a notice; not changing it keeps it', () => {
      renderForm()
      goToStep('Ngày')
      fireEvent.click(dayCell(24))

      // quay lại Loại mà không đổi → giữ ngày, không có thông báo
      jumpTo('Loại')
      goToStep('Ngày')
      expect(screen.getByText('Đã chọn (1)')).toBeInTheDocument()
      expect(
        screen.queryByText('Đã bỏ các ngày / thứ đã chọn vì đổi loại thực đơn.'),
      ).not.toBeInTheDocument()

      // đổi loại → xoá lựa chọn + thông báo ở bước Thứ
      jumpTo('Loại')
      pickTemplateType()
      goToStep('Thứ')
      expect(screen.queryByRole('grid')).not.toBeInTheDocument()
      expect(screen.queryAllByRole('button', { pressed: true })).toHaveLength(0)
      expect(screen.getByText('Đã chọn (0)')).toBeInTheDocument()
      expect(
        screen.getByText('Đã bỏ các ngày / thứ đã chọn vì đổi loại thực đơn.'),
      ).toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: /^Thứ ba/ }))
      expect(screen.getByText('Đã chọn (1)')).toBeInTheDocument()
      jumpTo('Loại')
      fireEvent.click(radio('Thực đơn theo ngày'))
      goToStep('Ngày')
      expect(screen.getByRole('grid')).toBeInTheDocument()
      expect(screen.getByText('Đã chọn (0)')).toBeInTheDocument()
    })

    it('Review Focus 3: "Chép" without a source (load error / loading) blocks "Tiếp tục"', () => {
      branchMenus.mockReturnValue({
        templates: [],
        datedMenus: [],
        allMenus: [],
        isLoading: false,
        isError: true,
        refetch: vi.fn(),
      })
      renderForm()
      next()
      expect(currentStep()).toBe('Món')
      expect(radio('Chép từ thực đơn có sẵn')).toHaveAttribute(
        'aria-checked',
        'true',
      )
      expect(nextButton()).toBeDisabled()
      pickBlank()
      expect(nextButton()).toBeEnabled()
      cleanup()

      branchMenus.mockReturnValue({
        templates: [],
        datedMenus: [],
        allMenus: [],
        isLoading: true,
      })
      renderForm()
      next()
      expect(nextButton()).toBeDisabled()
    })

    it('Review Focus 5: replacing today\'s items warns about stock on the confirm step', () => {
      renderForm(vi.fn(), sundayMenu)
      goToStep('Ngày')
      fireEvent.click(dayCell(20))
      expect(screen.getByText('Thay danh sách món (1)')).toBeInTheDocument()
      expect(screen.queryByText(TODAY_STOCK_WARNING)).not.toBeInTheDocument()
      next()
      expect(currentStep()).toBe('Xác nhận')
      expect(screen.getByText(TODAY_STOCK_WARNING)).toBeInTheDocument()
      expect(
        screen.getByText('Thứ sáu, 20/11 — đang có 8 món → 2 món'),
      ).toBeInTheDocument()
    })

    it('keeps the calendar month across steps and via "Sửa"', () => {
      renderForm()
      goToStep('Ngày')
      const caption = () => document.querySelector('.capitalize')?.textContent
      const first = caption()
      fireEvent.click(screen.getByRole('button', { name: /next month/i }))
      const nextMonth = caption()
      expect(nextMonth).not.toBe(first)
      fireEvent.click(dayCell(10))
      next()
      back()
      expect(caption()).toBe(nextMonth)
      next()
      fireEvent.click(editButtons()[2])
      expect(caption()).toBe(nextMonth)
    })

    it('StrictMode: no heading focus on mount, but a step change focuses it', () => {
      renderForm(vi.fn(), undefined, { strict: true })
      expect(
        screen.getByRole('heading', { name: 'Bạn muốn tạo loại thực đơn nào?' }),
      ).not.toHaveFocus()
      next()
      expect(document.activeElement?.tagName).toBe('H3')
    })

    it('"Sửa" on the dates row goes back to the dates step with the selection kept', () => {
      renderForm()
      goToStep('Ngày')
      fireEvent.click(dayCell(24))
      next()
      expect(
        screen.getByRole('heading', { name: 'Kiểm tra lại trước khi tạo' }),
      ).toBeInTheDocument()
      // Loại · Món · Ngày
      expect(editButtons()).toHaveLength(3)
      fireEvent.click(editButtons()[2])
      expect(currentStep()).toBe('Ngày')
      expect(
        screen.getByRole('heading', { name: 'Áp dụng cho những ngày nào?' }),
      ).toHaveFocus()
      expect(screen.getByText('Đã chọn (1)')).toBeInTheDocument()
      next()
      fireEvent.click(editButtons()[1])
      expect(currentStep()).toBe('Món')
      next()
      next()
      fireEvent.click(editButtons()[0])
      expect(currentStep()).toBe('Loại')
    })

    it('onDirtyChange: true once a date is picked, false when none is left', () => {
      const onDirtyChange = vi.fn()
      renderForm(vi.fn(), undefined, { onDirtyChange })
      goToStep('Ngày')
      expect(onDirtyChange).not.toHaveBeenCalledWith(true)
      fireEvent.click(dayCell(24))
      expect(onDirtyChange).toHaveBeenLastCalledWith(true)
      fireEvent.click(dayCell(25))
      expect(onDirtyChange).toHaveBeenLastCalledWith(true)
      fireEvent.click(screen.getByRole('button', { name: 'Bỏ chọn' }))
      expect(onDirtyChange).toHaveBeenLastCalledWith(false)
    })

    it('onDirtyChange: true as soon as the type is changed, like the create-product wizard', () => {
      const onDirtyChange = vi.fn()
      renderForm(vi.fn(), undefined, { onDirtyChange })
      expect(onDirtyChange).not.toHaveBeenCalledWith(true)
      fireEvent.click(
        screen.getByRole('radio', { name: /^Thực đơn mẫu hằng tuần/ }),
      )
      expect(onDirtyChange).toHaveBeenLastCalledWith(true)
    })

    it('onDirtyChange: true as soon as the items choice is changed', () => {
      const onDirtyChange = vi.fn()
      renderForm(vi.fn(), undefined, { onDirtyChange })
      goToStep('Món')
      expect(onDirtyChange).not.toHaveBeenCalledWith(true)
      fireEvent.click(screen.getByRole('radio', { name: /^Bắt đầu trống/ }))
      expect(onDirtyChange).toHaveBeenLastCalledWith(true)
    })
  })

  describe('initialSelection (mở sẵn từ tuần / dòng liên hệ)', () => {
    const selectedCells = () =>
      screen
        .getAllByRole('gridcell')
        .filter((c) => c.getAttribute('aria-selected') === 'true')
        .map((c) => c.textContent)

    it('dated: type "theo ngày" + the date pre-selected, still starting on Loại', () => {
      const onDirtyChange = vi.fn()
      renderForm(vi.fn(), undefined, {
        onDirtyChange,
        initialSelection: { type: 'dated', date: '2026-11-24' },
      })
      expect(currentStep()).toBe('Loại')
      expect(radio('Thực đơn theo ngày')).toHaveAttribute('aria-checked', 'true')
      goToStep('Ngày')
      expect(screen.getByText('Đã chọn (1)')).toBeInTheDocument()
      expect(dayCell(24)).toHaveAttribute('aria-selected', 'true')
      expect(screen.getByText('1 tạo mới')).toBeInTheDocument()
      // chọn sẵn không tính là đã sửa → đóng không cần hỏi lại
      expect(onDirtyChange).not.toHaveBeenCalledWith(true)
    })

    it('dated: a later user change still counts as an edit', () => {
      const onDirtyChange = vi.fn()
      renderForm(vi.fn(), undefined, {
        onDirtyChange,
        initialSelection: { type: 'dated', date: '2026-11-24' },
      })
      goToStep('Ngày')
      fireEvent.click(dayCell(24))
      expect(screen.getByText('Đã chọn (0)')).toBeInTheDocument()
      expect(onDirtyChange).toHaveBeenLastCalledWith(true)
    })

    it('dated: a date in the next month opens the calendar on that month', () => {
      renderForm(vi.fn(), undefined, {
        initialSelection: { type: 'dated', date: '2026-12-02' },
      })
      goToStep('Ngày')
      expect(screen.getByText('Đã chọn (1)')).toBeInTheDocument()
      expect(selectedCells()).toEqual(['2'])
    })

    it.each([
      ['a past date', '2026-11-19'],
      ["a template's date", '2026-11-23'],
    ])('dated: %s is blocked and not pre-selected', (_n, date) => {
      renderForm(vi.fn(), undefined, {
        initialSelection: { type: 'dated', date },
      })
      expect(radio('Thực đơn theo ngày')).toHaveAttribute('aria-checked', 'true')
      goToStep('Ngày')
      expect(screen.getByText('Đã chọn (0)')).toBeInTheDocument()
    })

    it('dated blank (cannot copy): a date that already has a menu is not pre-selected', () => {
      renderForm(vi.fn(), undefined, {
        canCopy: false,
        initialSelection: { type: 'dated', date: '2026-11-22' },
      })
      goToStep('Ngày')
      expect(screen.getByText('Đã chọn (0)')).toBeInTheDocument()
      cleanup()
      renderForm(vi.fn(), undefined, {
        canCopy: false,
        initialSelection: { type: 'dated', date: '2026-11-24' },
      })
      goToStep('Ngày')
      expect(screen.getByText('Đã chọn (1)')).toBeInTheDocument()
    })

    it.each([
      // chép: chưa có nguồn khi đang tải → không được coi là "bị khoá" luôn
      ['copy, a free date', true, '2026-11-24', 1],
      // trống: danh sách rỗng khi đang tải → không được coi là "chọn được"
      ['blank, a template date', false, '2026-11-23', 0],
    ])(
      'dated: waits for the menu list before pre-selecting (%s)',
      (_n, canCopy, date, count) => {
        branchMenus.mockReturnValue({
          templates: [],
          datedMenus: [],
          allMenus: [],
          isLoading: true,
        })
        const qc = new QueryClient()
        const ui = () => (
          <MemoryRouter>
            <QueryClientProvider client={qc}>
              <CloneMenuForm
                branchSlug="b1"
                canCopy={canCopy}
                onDone={vi.fn()}
                onNavigate={vi.fn()}
                initialSelection={{ type: 'dated', date }}
              />
            </QueryClientProvider>
          </MemoryRouter>
        )
        const { rerender } = render(ui())
        useMenus(templates, datedMenus)
        rerender(ui())
        goToStep('Ngày')
        expect(screen.getByText(`Đã chọn (${count})`)).toBeInTheDocument()
      },
    )

    it('template: type "mẫu" + the weekday pre-selected, still starting on Loại', () => {
      const onDirtyChange = vi.fn()
      renderForm(vi.fn(), undefined, {
        onDirtyChange,
        initialSelection: { type: 'template', dayIndex: 1 },
      })
      expect(currentStep()).toBe('Loại')
      expect(radio('Thực đơn mẫu hằng tuần')).toHaveAttribute(
        'aria-checked',
        'true',
      )
      expect(stepNames()).toEqual(['Loại', 'Món', 'Thứ', 'Xác nhận'])
      goToStep('Thứ')
      expect(screen.getByRole('button', { name: /^Thứ ba/ })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      expect(screen.getByText('Thứ ba · 24/11')).toBeInTheDocument()
      expect(onDirtyChange).not.toHaveBeenCalledWith(true)
    })

    it('template: a weekday that already has a template is not pre-selected', () => {
      renderForm(vi.fn(), undefined, {
        initialSelection: { type: 'template', dayIndex: 0 },
      })
      expect(radio('Thực đơn mẫu hằng tuần')).toHaveAttribute(
        'aria-checked',
        'true',
      )
      goToStep('Thứ')
      expect(
        screen.getByRole('button', { name: 'Chọn thứ để tiếp tục' }),
      ).toBeDisabled()
    })

    describe('dated + sourceSlug (mở từ ô "Chưa tạo" có mẫu)', () => {
      const sourceCombobox = () =>
        screen.getByRole('combobox', { name: 'Lấy món từ' })
      const DEFAULT_SOURCE = 'Thứ sáu 20/11/2026 (hôm nay) — 8 món'

      it('pre-selects "copy from" that template, keeps the date, still starts on Loại', () => {
        const onDirtyChange = vi.fn()
        renderForm(vi.fn(), undefined, {
          onDirtyChange,
          initialSelection: {
            type: 'dated',
            date: '2026-11-30',
            sourceSlug: 'mon-template',
          },
        })
        expect(currentStep()).toBe('Loại')
        goToStep('Món')
        expect(radio('Chép từ thực đơn có sẵn')).toHaveAttribute(
          'aria-checked',
          'true',
        )
        expect(sourceCombobox().textContent).not.toBe(DEFAULT_SOURCE)
        expect(sourceCombobox().textContent).toMatch(/Thứ hai.*2 món/)
        goToStep('Ngày')
        expect(screen.getByText('Đã chọn (1)')).toBeInTheDocument()
        expect(dayCell(30)).toHaveAttribute('aria-selected', 'true')
        // chọn sẵn không tính là đã sửa
        expect(onDirtyChange).not.toHaveBeenCalledWith(true)
      })

      it('the source can still be changed by hand', () => {
        renderForm(vi.fn(), undefined, {
          initialSelection: {
            type: 'dated',
            date: '2026-11-30',
            sourceSlug: 'mon-template',
          },
        })
        goToStep('Món')
        fireEvent.keyDown(sourceCombobox(), { key: 'Enter' })
        fireEvent.click(
          within(screen.getByRole('listbox')).getByRole('option', {
            name: DEFAULT_SOURCE,
          }),
        )
        expect(sourceCombobox().textContent).toBe(DEFAULT_SOURCE)
        pickBlank()
        expect(radio('Bắt đầu trống')).toHaveAttribute('aria-checked', 'true')
      })

      it('an unknown sourceSlug falls back to the default source', () => {
        renderForm(vi.fn(), undefined, {
          initialSelection: {
            type: 'dated',
            date: '2026-11-30',
            sourceSlug: 'no-such-menu',
          },
        })
        goToStep('Món')
        expect(sourceCombobox().textContent).toBe(DEFAULT_SOURCE)
        goToStep('Ngày')
        expect(screen.getByText('Đã chọn (1)')).toBeInTheDocument()
      })

      it('without sourceSlug keeps the default source', () => {
        renderForm(vi.fn(), undefined, {
          initialSelection: { type: 'dated', date: '2026-11-30' },
        })
        goToStep('Món')
        expect(sourceCombobox().textContent).toBe(DEFAULT_SOURCE)
      })

      it('cannot copy → blank as before, the date still pre-selected', () => {
        renderForm(vi.fn(), undefined, {
          canCopy: false,
          initialSelection: {
            type: 'dated',
            date: '2026-11-24',
            sourceSlug: 'mon-template',
          },
        })
        expect(stepNames()).toEqual(['Loại', 'Ngày', 'Xác nhận'])
        goToStep('Ngày')
        expect(screen.getByText('Đã chọn (1)')).toBeInTheDocument()
        next()
        expect(screen.getByText('Bắt đầu trống')).toBeInTheDocument()
      })
    })

    it('changing the type clears the pre-selection like any selection', () => {
      renderForm(vi.fn(), undefined, {
        initialSelection: { type: 'template', dayIndex: 1 },
      })
      fireEvent.click(radio('Thực đơn theo ngày'))
      goToStep('Ngày')
      expect(screen.getByText('Đã chọn (0)')).toBeInTheDocument()
    })
  })

  it('"7 ngày tới" skips blocked dates and lists create / replace-items dates', () => {
    renderForm()
    goToStep('Ngày')
    fireEvent.click(screen.getByRole('button', { name: '7 ngày tới' }))
    expect(screen.getByText('4 tạo mới · 1 thay món')).toBeInTheDocument()
    expect(screen.getByText('Đã chọn (5)')).toBeInTheDocument()
    expect(screen.getByText('Thay danh sách món (1)')).toBeInTheDocument()
    expect(screen.getByText('Chủ nhật, 22/11')).toBeInTheDocument()
    next()
    expect(screen.getByText('4 tạo mới · 1 thay món')).toBeInTheDocument()
    expect(screen.getByText('Tạo mới (4)')).toBeInTheDocument()
    expect(
      screen.getByText('Chủ nhật, 22/11 — đang có 2 món → 8 món'),
    ).toBeInTheDocument()
    expect(submitButton().textContent).toBe('Tạo 5 thực đơn')
  })

  it('removes a date from the panel and clears all with "Bỏ chọn"', () => {
    renderForm()
    goToStep('Ngày')
    fireEvent.click(screen.getByRole('button', { name: '7 ngày tới' }))
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ Chủ nhật, 22/11' }))
    expect(screen.getByText('4 tạo mới')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ chọn' }))
    expect(screen.getByText('Đã chọn (0)')).toBeInTheDocument()
  })

  it('explains blocked days and ignores clicks on them', () => {
    renderForm()
    goToStep('Ngày')
    // 23/11 là ngày của menu mẫu Thứ hai → không chọn được
    const blocked = dayCell(23)
    expect(blocked.querySelector('[title]')?.getAttribute('title')).toBe(
      'Ngày của thực đơn mẫu Thứ hai',
    )
    fireEvent.click(blocked)
    expect(screen.getByText('Đã chọn (0)')).toBeInTheDocument()
    // 22/11 đã có thực đơn → chọn được, có gợi ý thay danh sách món
    const hasMenu = dayCell(22)
    expect(hasMenu.querySelector('[title]')?.getAttribute('title')).toBe(
      'Đã có thực đơn — chọn để thay danh sách món',
    )
    fireEvent.click(hasMenu)
    expect(screen.getByText('Thay danh sách món (1)')).toBeInTheDocument()
    expect(
      screen.getByText('Đã có thực đơn — chọn để thay món'),
    ).toBeInTheDocument()
    // 22/11 không phải hôm nay → không cảnh báo tồn kho
    next()
    expect(screen.queryByText(TODAY_STOCK_WARNING)).not.toBeInTheDocument()
  })

  it('sends the selected dates with overwrite and closes on success', async () => {
    mutateAsync.mockResolvedValue({})
    const { onDone, invalidate } = renderForm()
    goToStep('Ngày')
    fireEvent.click(screen.getByRole('button', { name: '7 ngày tới' }))
    goToStep('Xác nhận')
    fireEvent.click(submitButton())
    await waitFor(() => expect(onDone).toHaveBeenCalled())
    expect(mutateAsync).toHaveBeenCalledWith({
      slug: 'today-menu',
      dates: [
        '2026-11-21',
        '2026-11-22',
        '2026-11-24',
        '2026-11-25',
        '2026-11-26',
      ],
      isTemplate: false,
      overwrite: true,
    })
    expect(showToast).toHaveBeenCalledWith(
      'Đã tạo 4 thực đơn, thay danh sách món 1 thực đơn',
    )
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['menus'] })
  })

  it('asks to replace items on 117008 and retries with overwrite: true', async () => {
    mutateAsync
      .mockRejectedValueOnce(axios117008('Menu exists: 2026-11-24'))
      .mockResolvedValueOnce({})
    const { onDone } = renderForm()
    goToStep('Ngày')
    // Tuần sau 23→29: 23 là ngày của menu mẫu → khoá; 24..29 tạo mới
    fireEvent.click(screen.getByRole('button', { name: 'Tuần sau' }))
    expect(screen.getByText('6 tạo mới')).toBeInTheDocument()
    goToStep('Xác nhận')
    fireEvent.click(submitButton())

    expect(
      await screen.findByText(
        'Ngày 24/11 đã có thực đơn. Thay danh sách món của thực đơn đó?',
      ),
    ).toBeInTheDocument()
    expect(mutateAsync.mock.calls[0][0].overwrite).toBe(false)
    expect(onDone).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Thay danh sách món' }))
    await waitFor(() => expect(onDone).toHaveBeenCalled())
    expect(mutateAsync).toHaveBeenCalledTimes(2)
    expect(mutateAsync.mock.calls[1][0]).toEqual({
      ...mutateAsync.mock.calls[0][0],
      overwrite: true,
    })
    expect(showToast).toHaveBeenCalledWith(
      'Đã tạo 5 thực đơn, thay danh sách món 1 thực đơn',
    )
  })

  it('a copy that only creates menus toasts "Đã tạo N thực đơn" (no "thay … 0")', async () => {
    mutateAsync.mockResolvedValue({})
    const { onDone } = renderForm()
    goToStep('Ngày')
    fireEvent.click(dayCell(24))
    goToStep('Xác nhận')
    fireEvent.click(submitButton())
    await waitFor(() => expect(onDone).toHaveBeenCalled())
    expect(showToast).toHaveBeenCalledWith('Đã tạo 1 thực đơn')
  })

  it('without a branch shows a notice and keeps submit disabled', () => {
    renderForm(vi.fn(), undefined, { branchSlug: '' })
    expect(
      screen.getByText('Chưa xác định chi nhánh. Chọn chi nhánh rồi mở lại.'),
    ).toBeInTheDocument()
    goToStep('Ngày')
    fireEvent.click(dayCell(24))
    expect(screen.getByText('1 tạo mới')).toBeInTheDocument()
    goToStep('Xác nhận')
    expect(
      screen.getByText('Chưa xác định chi nhánh. Chọn chi nhánh rồi mở lại.'),
    ).toBeInTheDocument()
    expect(submitButton()).toBeDisabled()
    fireEvent.click(submitButton())
    expect(mutateAsync).not.toHaveBeenCalled()
  })

  it('menu list load error: shows "Thử lại" instead of disabling the copy card', () => {
    const refetch = vi.fn()
    branchMenus.mockReturnValue({
      templates: [],
      datedMenus: [],
      allMenus: [],
      isLoading: false,
      isError: true,
      refetch,
    })
    renderForm()
    expect(
      screen.getByText('Không tải được danh sách thực đơn.'),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }))
    expect(refetch).toHaveBeenCalledTimes(1)
    next()
    expect(radio('Chép từ thực đơn có sẵn')).not.toBeDisabled()
    expect(
      screen.queryByText('Chi nhánh chưa có thực đơn nào để chép.'),
    ).not.toBeInTheDocument()
  })

  it('shows other errors with showErrorToast', async () => {
    mutateAsync.mockRejectedValueOnce(
      new AxiosError('x', undefined, undefined, undefined, {
        data: { statusCode: 117012, message: 'boom' },
      } as never),
    )
    const { onDone } = renderForm()
    goToStep('Ngày')
    fireEvent.click(screen.getByRole('button', { name: 'Tuần sau' }))
    goToStep('Xác nhận')
    fireEvent.click(submitButton())
    await waitFor(() =>
      expect(showErrorToast).toHaveBeenCalledWith(117012, 'boom'),
    )
    expect(onDone).not.toHaveBeenCalled()
  })

  describe('items step (Món)', () => {
    const chooseSource = (option: string) => {
      const trigger = screen.getByRole('combobox', { name: 'Lấy món từ' })
      fireEvent.keyDown(trigger, { key: 'Enter' })
      const listbox = screen.getByRole('listbox')
      fireEvent.click(within(listbox).getByRole('option', { name: option }))
    }

    it('labels each source with its item count and previews the items', () => {
      renderForm()
      goToStep('Món')
      expect(
        screen.getByRole('combobox', { name: 'Lấy món từ' }).textContent,
      ).toBe('Thứ sáu 20/11/2026 (hôm nay) — 8 món')
      // 8 món: 6 ảnh + "+2"
      expect(screen.getAllByRole('img')).toHaveLength(6)
      expect(screen.getByText('+2')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Xem tất cả 8 món' }))
      expect(screen.getAllByRole('listitem').length).toBeGreaterThanOrEqual(8)
      expect(screen.getByText('today-menu 8')).toBeInTheDocument()
    })

    it('changing the source drops only dates that became blocked and updates the preview', () => {
      renderForm()
      goToStep('Ngày')
      fireEvent.click(screen.getByRole('button', { name: '7 ngày tới' }))
      expect(screen.getByText('Đã chọn (5)')).toBeInTheDocument()

      back()
      fireEvent.click(screen.getByRole('button', { name: 'Xem tất cả 8 món' }))
      chooseSource('Chủ nhật 22/11/2026 — 2 món')
      // xem trước theo nguồn mới, danh sách đầy đủ thu gọn lại
      expect(screen.getAllByRole('img')).toHaveLength(2)
      expect(
        screen.getByRole('button', { name: 'Xem tất cả 2 món' }),
      ).toBeInTheDocument()

      next()
      // 22/11 giờ là thực đơn nguồn → bị bỏ; các ngày khác giữ nguyên
      expect(screen.getByText('Đã chọn (4)')).toBeInTheDocument()
      expect(screen.queryByText('Chủ nhật, 22/11')).not.toBeInTheDocument()
      expect(screen.getByText('4 tạo mới')).toBeInTheDocument()
      expect(
        screen.getByText(
          'Đã bỏ 22/11 khỏi lựa chọn vì không dùng được với lựa chọn món mới.',
        ),
      ).toBeInTheDocument()
    })

    it('a change that drops nothing shows no notice', () => {
      renderForm()
      goToStep('Ngày')
      fireEvent.click(dayCell(24))
      back()
      pickBlank()
      next()
      expect(screen.getByText('Đã chọn (1)')).toBeInTheDocument()
      expect(screen.queryByText(/^Đã bỏ/)).not.toBeInTheDocument()
    })

    it('with nothing to copy, the copy card is disabled with a reason and blank is preselected', () => {
      useMenus([], [])
      renderForm()
      goToStep('Món')
      const copy = radio('Chép từ thực đơn có sẵn')
      expect(copy).toBeDisabled()
      expect(copy).toHaveAccessibleName(
        /Chi nhánh chưa có thực đơn nào để chép/,
      )
      expect(radio('Bắt đầu trống')).toHaveAttribute('aria-checked', 'true')
      expect(nextButton()).toBeEnabled()
    })

    it('canCopy false has no copy card anywhere', () => {
      renderForm(vi.fn(), undefined, { canCopy: false })
      goToStep('Ngày')
      expect(
        screen.queryByRole('radio', { name: /^Chép từ thực đơn có sẵn/ }),
      ).not.toBeInTheDocument()
      fireEvent.click(dayCell(24))
      next()
      expect(screen.getByText('Bắt đầu trống')).toBeInTheDocument()
      // Loại · Ngày (không có "Sửa" cho Món)
      expect(editButtons()).toHaveLength(2)
    })
  })

  describe('template mode', () => {
    it('locks weekdays that already have a template and links to its page', () => {
      const onDone = vi.fn()
      const onNavigate = vi.fn()
      renderForm(onDone, undefined, { onNavigate })
      pickTemplateType()
      goToStep('Thứ')
      expect(
        screen.getByText('Mỗi thứ chỉ có một thực đơn mẫu'),
      ).toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: /^Thứ hai/ }),
      ).not.toBeInTheDocument()
      expect(screen.getByText('Đã có mẫu (2 món)')).toBeInTheDocument()

      const link = screen.getByRole('button', {
        name: 'Sửa trong trang mẫu Thứ hai →',
      })
      expect(link.parentElement).toHaveAttribute('aria-disabled', 'true')
      fireEvent.click(link)
      expect(onDone).toHaveBeenCalledTimes(1)
      expect(onNavigate).toHaveBeenCalledWith(
        '/system/menu-and-product-management/mon-template',
      )
      expect(onDone.mock.invocationCallOrder[0]).toBeLessThan(
        onNavigate.mock.invocationCallOrder[0],
      )
    })

    it('creates a template for a free weekday with overwrite: false', async () => {
      mutateAsync.mockResolvedValue({})
      renderForm()
      pickTemplateType()
      goToStep('Thứ')
      expect(
        screen.getByRole('button', { name: 'Chọn thứ để tiếp tục' }),
      ).toBeDisabled()
      const tuesday = screen.getByRole('button', { name: /^Thứ ba/ })
      expect(tuesday.textContent).toContain('Tạo mới · bắt đầu từ 24/11')
      fireEvent.click(tuesday)
      expect(tuesday).toHaveAttribute('aria-pressed', 'true')
      expect(screen.getByText('Thứ ba · 24/11')).toBeInTheDocument()
      expect(screen.getByText('1 tạo mới')).toBeInTheDocument()
      goToStep('Xác nhận')
      fireEvent.click(submitButton())
      await waitFor(() => expect(mutateAsync).toHaveBeenCalled())
      expect(mutateAsync).toHaveBeenCalledWith({
        slug: 'today-menu',
        dates: ['2026-11-24'],
        isTemplate: true,
        overwrite: false,
      })
    })

    it('a 117008 in template mode shows an error toast, never the replace-items dialog', async () => {
      mutateAsync.mockRejectedValueOnce(axios117008('Menu exists: 2026-11-24'))
      const { onDone } = renderForm()
      pickTemplateType()
      goToStep('Thứ')
      fireEvent.click(screen.getByRole('button', { name: /^Thứ ba/ }))
      goToStep('Xác nhận')
      fireEvent.click(submitButton())
      await waitFor(() =>
        expect(showErrorToast).toHaveBeenCalledWith(
          117008,
          'Menu exists: 2026-11-24',
        ),
      )
      expect(screen.queryByText('Thay danh sách món?')).not.toBeInTheDocument()
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
      expect(mutateAsync).toHaveBeenCalledTimes(1)
      expect(onDone).not.toHaveBeenCalled()
    })

    it('when all 7 weekdays have a template, shows a notice and keeps "Tiếp tục" disabled', () => {
      useMenus(
        Array.from({ length: 7 }, (_, d) =>
          menu(`tpl-${d}`, `2026-11-${16 + d}`, true, d, 1),
        ),
        datedMenus,
      )
      renderForm()
      pickTemplateType()
      goToStep('Thứ')
      expect(
        screen.getByText(
          'Cả 7 thứ đã có thực đơn mẫu. Muốn đổi món của mẫu, mở mẫu đó rồi dùng “Áp dụng cho thực đơn khác”.',
        ),
      ).toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: /^Thứ ba/ }),
      ).not.toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: 'Chọn thứ để tiếp tục' }),
      ).toBeDisabled()
    })

    it('never warns about today stock (templates are only created)', () => {
      // Hôm nay (Thứ 6) trống → mẫu Thứ 6 mới mang ngày hôm nay, nhưng chỉ tạo mới
      useMenus([mondayTemplate], [sundayMenu])
      renderForm(vi.fn(), sundayMenu)
      pickTemplateType()
      goToStep('Thứ')
      fireEvent.click(screen.getByRole('button', { name: /^Thứ sáu/ }))
      expect(screen.getByText('1 tạo mới')).toBeInTheDocument()
      next()
      expect(screen.queryByText(TODAY_STOCK_WARNING)).not.toBeInTheDocument()
    })
  })

  describe('duplicate (locked source)', () => {
    it('has no Món step, confirms the fixed source with a preview and a duplicate verb', () => {
      renderForm(vi.fn(), mondayTemplate)
      expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
      expect(
        screen.queryByRole('radio', { name: /^Bắt đầu trống/ }),
      ).not.toBeInTheDocument()
      goToStep('Ngày')
      expect(
        screen.getByText(
          'Chép từ Thực đơn mẫu Thứ hai. Ngày đã có thực đơn sẽ được thay danh sách món.',
        ),
      ).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: '7 ngày tới' }))
      next()
      expect(
        screen.getByText('Chép từ Thực đơn mẫu Thứ hai · 2 món'),
      ).toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: 'Xem tất cả 2 món' }),
      ).toBeInTheDocument()
      expect(editButtons()).toHaveLength(2)
      expect(submitButton().textContent).toMatch(/^Nhân bản \d+ thực đơn$/)
    })

    it('dialog subtitle reads "Từ {nguồn} · N món"', () => {
      useUserStore.setState({
        userInfo: {
          role: { name: Role.MANAGER },
          branch: { slug: 'b1' },
        } as unknown as IUserInfo,
      })
      render(
        <MemoryRouter>
          <QueryClientProvider client={new QueryClient()}>
            <CreateMenuDialog
              sourceMenu={mondayTemplate}
              trigger={<button type="button">open</button>}
            />
          </QueryClientProvider>
        </MemoryRouter>,
      )
      fireEvent.click(screen.getByRole('button', { name: 'open' }))
      const dialog = screen.getByRole('dialog')
      expect(
        within(dialog).getByRole('heading', { name: 'Nhân bản thực đơn' }),
      ).toBeInTheDocument()
      expect(
        within(dialog).getByText('Từ Thực đơn mẫu Thứ hai · 2 món'),
      ).toBeInTheDocument()
    })
  })

  describe('"today" = server date in VN, not the device clock', () => {
    // máy ở New York: 21/11 21:00 giờ máy = 22/11 09:00 giờ VN
    const setDeviceInNewYork = () => {
      process.env.TZ = 'America/New_York'
      vi.setSystemTime(new Date('2026-11-22T09:00:00+07:00'))
      expect(new Date().getTimezoneOffset()).toBe(300)
      expect(moment().format('YYYY-MM-DD')).toBe('2026-11-21')
    }
    afterEach(() => {
      process.env.TZ = 'Asia/Ho_Chi_Minh'
      resetServerClock()
    })

    it('labels the 22/11 menu "(hôm nay)" and uses it as the default source', () => {
      setDeviceInNewYork()
      const sun22 = menu('sun22', '2026-11-22', false, null, 3)
      useMenus([mondayTemplate], [sun22])
      renderForm()
      goToStep('Món')
      expect(
        screen.getByRole('combobox', { name: 'Lấy món từ' }).textContent,
      ).toBe('Chủ nhật 22/11/2026 (hôm nay) — 3 món')
      goToStep('Ngày')
      fireEvent.click(dayCell(24))
      next()
      expect(
        screen.getByText('Chép từ Chủ nhật 22/11/2026 (hôm nay) · 3 món'),
      ).toBeInTheDocument()
    })

    it('22/11 is selectable and marked today; 21/11 is past', () => {
      setDeviceInNewYork()
      useMenus([mondayTemplate], [])
      renderForm(vi.fn(), undefined, { canCopy: false })
      goToStep('Ngày')
      expect(dayCell(21)).toBeDisabled()
      expect(dayCell(22)).toBeEnabled()
      expect(dayCell(22).className).toMatch(/underline/)
      expect(dayCell(21).className).not.toMatch(/underline/)
      fireEvent.click(dayCell(22))
      expect(screen.getByText('Đã chọn (1)')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Bỏ chọn' }))
      // "7 ngày tới" bắt đầu từ hôm nay 22/11 (23/11 là ngày của mẫu → bỏ)
      fireEvent.click(screen.getByRole('button', { name: '7 ngày tới' }))
      expect(screen.getByText('Đã chọn (6)')).toBeInTheDocument()
      expect(dayCell(22)).toHaveAttribute('aria-selected', 'true')
      expect(dayCell(28)).toHaveAttribute('aria-selected', 'true')
      expect(dayCell(29)).not.toHaveAttribute('aria-selected', 'true')
    })

    it('device clock a day ahead (New York): 22/11 is still today, not past', () => {
      process.env.TZ = 'America/New_York'
      // máy: 23/11 10:00 giờ New York; server: 22/11 09:00 giờ VN
      vi.setSystemTime(new Date('2026-11-23T10:00:00-05:00'))
      recordServerTime('2026-11-22T02:00:00Z', Date.now())
      expect(new Date().getTimezoneOffset()).toBe(300)
      expect(moment().format('YYYY-MM-DD')).toBe('2026-11-23')
      useMenus([mondayTemplate], [])
      renderForm(vi.fn(), undefined, {
        canCopy: false,
        initialSelection: { type: 'dated', date: '2026-11-22' },
      })
      goToStep('Ngày')
      expect(screen.getByText('Đã chọn (1)')).toBeInTheDocument()
      expect(dayCell(22)).toHaveAttribute('aria-selected', 'true')
      expect(dayCell(22)).toBeEnabled()
      expect(dayCell(21)).toBeDisabled()
    })

    it('duplicate dialog subtitle labels the 22/11 source "(hôm nay)"', () => {
      setDeviceInNewYork()
      const sun22 = menu('sun22', '2026-11-22', false, null, 3)
      useMenus([mondayTemplate], [sun22])
      useUserStore.setState({
        userInfo: {
          role: { name: Role.MANAGER },
          branch: { slug: 'b1' },
        } as unknown as IUserInfo,
      })
      render(
        <MemoryRouter>
          <QueryClientProvider client={new QueryClient()}>
            <CreateMenuDialog
              sourceMenu={sun22}
              trigger={<button type="button">open</button>}
            />
          </QueryClientProvider>
        </MemoryRouter>,
      )
      fireEvent.click(screen.getByRole('button', { name: 'open' }))
      expect(
        within(screen.getByRole('dialog')).getByText(
          'Từ Chủ nhật 22/11/2026 (hôm nay) · 3 món',
        ),
      ).toBeInTheDocument()
    })
  })

  describe('while busy', () => {
    it('a copy in flight locks the stepper, "Sửa" and the footer', async () => {
      const pending = deferred()
      mutateAsync.mockReturnValueOnce(pending.promise)
      const onBusyChange = vi.fn()
      renderForm(vi.fn(), undefined, { onBusyChange })
      goToStep('Ngày')
      fireEvent.click(dayCell(24))
      goToStep('Xác nhận')
      expect(
        screen.getByRole('button', { name: 'Quay về bước Loại' }),
      ).toBeInTheDocument()
      fireEvent.click(submitButton())
      await waitFor(() => expect(onBusyChange).toHaveBeenLastCalledWith(true))
      expect(
        screen.queryByRole('button', { name: /^Quay về bước/ }),
      ).not.toBeInTheDocument()
      for (const edit of editButtons()) expect(edit).toBeDisabled()
      fireEvent.click(editButtons()[2])
      expect(currentStep()).toBe('Xác nhận')
      expect(screen.getByRole('button', { name: 'Hủy' })).toBeDisabled()
      expect(submitButton()).toBeDisabled()
      pending.resolve({})
      await waitFor(() => expect(onBusyChange).toHaveBeenLastCalledWith(false))
    })
  })

  describe('blank mode (Bắt đầu trống)', () => {
    const BLANK_HAS_MENU = 'Đã có thực đơn — thực đơn trống không thay được món'
    const pickThreeDates = () => {
      fireEvent.click(dayCell(21))
      fireEvent.click(dayCell(24))
      fireEvent.click(dayCell(25))
    }
    // Món → Bắt đầu trống → Ngày
    const toBlankDates = () => {
      goToStep('Món')
      pickBlank()
      goToStep('Ngày')
    }
    const submitThreeDates = () => {
      toBlankDates()
      pickThreeDates()
      goToStep('Xác nhận')
      fireEvent.click(submitButton())
    }
    const blankPayload = (date: string, isTemplate = false) => ({
      date,
      branchSlug: 'b1',
      isTemplate,
    })

    it('locks dates that have a menu or belong to a template and explains why', () => {
      renderForm()
      toBlankDates()
      expect(
        screen.getByText('Thực đơn trống. Ngày đã có thực đơn không chọn được.'),
      ).toBeInTheDocument()
      expect(dayCell(22).querySelector('[title]')?.getAttribute('title')).toBe(
        BLANK_HAS_MENU,
      )
      expect(dayCell(23).querySelector('[title]')?.getAttribute('title')).toBe(
        'Ngày của thực đơn mẫu Thứ hai',
      )
      fireEvent.click(dayCell(22))
      fireEvent.click(dayCell(23))
      expect(screen.getByText('Đã chọn (0)')).toBeInTheDocument()
      // legend không còn "chọn để thay món" (trống không thay món được)
      expect(
        screen.queryByText('Đã có thực đơn — chọn để thay món'),
      ).not.toBeInTheDocument()
      pickThreeDates()
      expect(screen.getByText('3 tạo mới')).toBeInTheDocument()
      next()
      expect(
        screen.getByText('Thêm món sau ở trang chi tiết của từng thực đơn.'),
      ).toBeInTheDocument()
      expect(submitButton().textContent).toBe('Tạo 3 thực đơn trống')
    })

    it('creates one menu per date, in order, and ignores a double click', async () => {
      const calls = [deferred(), deferred(), deferred()]
      createMenuAsync
        .mockReturnValueOnce(calls[0].promise)
        .mockReturnValueOnce(calls[1].promise)
        .mockReturnValueOnce(calls[2].promise)
      const onBusyChange = vi.fn()
      const { onDone, invalidate } = renderForm(vi.fn(), undefined, {
        onBusyChange,
      })
      toBlankDates()
      pickThreeDates()
      goToStep('Xác nhận')
      const submit = submitButton()
      fireEvent.click(submit)
      fireEvent.click(submit)

      // thân bước Xác nhận thành danh sách tiến trình
      expect(
        await screen.findByText('Đang tạo 0/3 thực đơn…'),
      ).toBeInTheDocument()
      expect(
        screen.queryByRole('heading', { name: 'Kiểm tra lại trước khi tạo' }),
      ).not.toBeInTheDocument()
      expect(screen.getByText('Thứ bảy, 21/11')).toBeInTheDocument()
      // thanh bước chỉ để xem
      expect(currentStep()).toBe('Xác nhận')
      expect(
        screen.queryByRole('button', { name: /^Quay về bước/ }),
      ).not.toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: BACK }),
      ).not.toBeInTheDocument()
      await waitFor(() => expect(onBusyChange).toHaveBeenLastCalledWith(true))
      expect(createMenuAsync).toHaveBeenCalledTimes(1)
      expect(createMenuAsync).toHaveBeenLastCalledWith(
        blankPayload('2026-11-21'),
      )
      expect(screen.getByRole('button', { name: 'Hủy' })).toBeDisabled()

      calls[0].resolve({})
      await waitFor(() => expect(createMenuAsync).toHaveBeenCalledTimes(2))
      expect(createMenuAsync).toHaveBeenLastCalledWith(
        blankPayload('2026-11-24'),
      )
      expect(screen.getByText('Đang tạo 1/3 thực đơn…')).toBeInTheDocument()

      calls[1].resolve({})
      await waitFor(() => expect(createMenuAsync).toHaveBeenCalledTimes(3))
      expect(createMenuAsync).toHaveBeenLastCalledWith(
        blankPayload('2026-11-25'),
      )
      expect(onDone).not.toHaveBeenCalled()

      calls[2].resolve({})
      await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
      expect(createMenuAsync).toHaveBeenCalledTimes(3)
      expect(showToast).toHaveBeenCalledWith('Đã tạo 3 thực đơn')
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ['menus'] })
      expect(onBusyChange).toHaveBeenLastCalledWith(false)
    })

    it('117007 on one date: shows the reason, no retry, then "Đóng"', async () => {
      createMenuAsync
        .mockResolvedValueOnce({})
        .mockRejectedValueOnce(axiosCode(117007, 'Menu date exists'))
        .mockResolvedValueOnce({})
      const { onDone, invalidate } = renderForm()
      submitThreeDates()

      expect(
        await screen.findByText(/^Đã tạo 2\/3 thực đơn/),
      ).toBeInTheDocument()
      expect(screen.getByText('1 lỗi')).toBeInTheDocument()
      expect(screen.getByText('Ngày này đã có thực đơn')).toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: /^Thử lại/ }),
      ).not.toBeInTheDocument()
      // kết quả: thanh bước vẫn chỉ để xem
      expect(
        screen.queryByRole('button', { name: /^Quay về bước/ }),
      ).not.toBeInTheDocument()
      expect(showToast).not.toHaveBeenCalled()
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ['menus'] })
      expect(onDone).not.toHaveBeenCalled()

      fireEvent.click(screen.getByRole('button', { name: 'Đóng' }))
      expect(onDone).toHaveBeenCalledTimes(1)
      expect(createMenuAsync).toHaveBeenCalledTimes(3)
    })

    it('a retryable error offers "Thử lại 1 thực đơn" that only re-runs that date', async () => {
      createMenuAsync
        .mockResolvedValueOnce({})
        .mockRejectedValueOnce(axiosCode(500, 'Internal server error'))
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({})
      const { onDone } = renderForm()
      submitThreeDates()

      const retry = await screen.findByRole('button', {
        name: 'Thử lại 1 thực đơn',
      })
      expect(screen.getByText(/^Đã tạo 2\/3 thực đơn/)).toBeInTheDocument()
      expect(screen.getByText('Internal server error')).toBeInTheDocument()
      fireEvent.click(retry)

      await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
      expect(createMenuAsync).toHaveBeenCalledTimes(4)
      expect(createMenuAsync).toHaveBeenLastCalledWith(
        blankPayload('2026-11-24'),
      )
      expect(showToast).toHaveBeenCalledWith('Đã tạo 3 thực đơn')
    })

    it('retry skips dates that cannot be retried', async () => {
      createMenuAsync
        .mockRejectedValueOnce(axiosCode(117007))
        .mockRejectedValueOnce(axiosCode(500, 'boom'))
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({})
      const { onDone } = renderForm()
      submitThreeDates()

      expect(
        await screen.findByText(/^Đã tạo 1\/3 thực đơn/),
      ).toBeInTheDocument()
      expect(screen.getByText('2 lỗi')).toBeInTheDocument()
      fireEvent.click(
        screen.getByRole('button', { name: 'Thử lại 1 thực đơn' }),
      )

      expect(
        await screen.findByText(/^Đã tạo 2\/3 thực đơn/),
      ).toBeInTheDocument()
      // lượt đầu 3 lần, lượt thử lại chỉ 24/11 (21/11 lỗi 117007 bị bỏ)
      expect(createMenuAsync).toHaveBeenCalledTimes(4)
      expect(createMenuAsync).toHaveBeenLastCalledWith(
        blankPayload('2026-11-24'),
      )
      expect(
        screen.queryByRole('button', { name: /^Thử lại/ }),
      ).not.toBeInTheDocument()
      expect(onDone).not.toHaveBeenCalled()
      fireEvent.click(screen.getByRole('button', { name: 'Đóng' }))
      expect(onDone).toHaveBeenCalledTimes(1)
    })

    it("blank templates send isTemplate: true with the weekday's free date", async () => {
      createMenuAsync.mockResolvedValue({})
      const { onDone } = renderForm()
      pickTemplateType()
      goToStep('Món')
      pickBlank()
      goToStep('Thứ')
      expect(screen.getByText('Đã có mẫu (2 món)')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: /^Thứ ba/ }))
      fireEvent.click(screen.getByRole('button', { name: /^Thứ tư/ }))
      goToStep('Xác nhận')
      expect(submitButton().textContent).toBe('Tạo 2 thực đơn trống')
      fireEvent.click(submitButton())
      await waitFor(() => expect(onDone).toHaveBeenCalled())
      expect(createMenuAsync.mock.calls.map((c) => c[0])).toEqual([
        blankPayload('2026-11-24', true),
        blankPayload('2026-11-25', true),
      ])
      expect(mutateAsync).not.toHaveBeenCalled()
      expect(showToast).toHaveBeenCalledWith('Đã tạo 2 thực đơn')
    })

    it('roles that cannot copy still create blank menus', async () => {
      createMenuAsync.mockResolvedValue({})
      const { onDone } = renderForm(vi.fn(), undefined, { canCopy: false })
      goToStep('Ngày')
      fireEvent.click(dayCell(24))
      goToStep('Xác nhận')
      fireEvent.click(submitButton())
      await waitFor(() => expect(onDone).toHaveBeenCalled())
      expect(createMenuAsync).toHaveBeenCalledWith(blankPayload('2026-11-24'))
    })
  })

  it('unused clone keys were removed from vi and en', () => {
    const removed = [
      'cloneSourceBlank',
      'cloneWeekdayOverwrite',
      'cloneWeekdaySource',
      'cloneTemplateDateNote',
      'cloneFrom',
      'cloneItemCount',
      'cloneType',
      'cloneStepType',
      'cloneStepDates',
      'cloneStepWeekdays',
      'cloneStepItems',
      'cloneFixedSource',
      'cloneFixedSourceDetail',
    ]
    for (const locale of [viMenu, enMenu]) {
      const dict = locale.menu as Record<string, unknown>
      for (const key of removed) expect(dict[key], key).toBeUndefined()
    }
  })

  it('new locale keys exist in vi and en', () => {
    const keys = [
      'cloneStepDatesHint',
      'cloneStepWeekdaysHint',
      'cloneTypeDatedDescription',
      'cloneTypeTemplateDescription',
      'cloneContentCopy',
      'cloneContentCopyDescription',
      'cloneContentCopyUnavailable',
      'cloneContentBlank',
      'cloneContentBlankDescription',
      'cloneSourceOption',
      'cloneDuplicateDescription',
      'cloneWeekdayLocked',
      'cloneWeekdayEditTemplate',
      'cloneAllWeekdaysTaken',
      'cloneSummaryOverwriteOnly',
      'cloneBlankInfo',
      'cloneBlockedBlankHasMenu',
      'cloneSubmitCreateBlank',
      'cloneBlankSuccess',
      'cloneNoBranch',
      'cloneMenusLoadError',
      'cloneMenusLoadRetry',
      'wizardStepType',
      'wizardStepItems',
      'wizardStepDates',
      'wizardStepWeekdays',
      'wizardStepConfirm',
      'wizardTypeTitle',
      'wizardTypeHint',
      'wizardTypeDatedExample',
      'wizardTypeTemplateExample',
      'wizardItemsTitle',
      'wizardItemsHint',
      'wizardDatesTitle',
      'wizardWeekdaysTitle',
      'wizardDatesCopyFrom',
      'wizardDatesBlank',
      'wizardDatesOverwriteNote',
      'wizardDatesBlankNote',
      'wizardWeekdaysNote',
      'wizardNoticeDropped',
      'wizardNoticeTypeChanged',
      'wizardNoticeDismiss',
      'wizardBack',
      'wizardNext',
    ]
    for (const locale of [viMenu, enMenu]) {
      const dict = locale.menu as Record<string, unknown>
      for (const key of keys) expect(typeof dict[key], key).toBe('string')
    }
  })
})
