import { useState } from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  act,
  render,
  screen,
  waitFor,
  fireEvent,
  within,
} from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { AxiosError } from 'axios'

import viMenu from '@/locales/vi/menu.json'
import viCommon from '@/locales/vi/common.json'
import viToast from '@/locales/vi/toast.json'
import { CreateMenuDialog } from '@/components/app/dialog'
import { Role } from '@/constants'
import { useUserStore } from '@/stores'
import { IMenu, IUserInfo } from '@/types'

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

const createMenuAsync = vi.fn()
const cloneMenuAsync = vi.fn()
// mẫu thêm cho từng test (mặc định không có)
const { branchTemplates } = vi.hoisted(() => ({
  branchTemplates: [] as unknown[],
}))

const menu = (slug: string, date: string, isTemplate = false): IMenu =>
  ({
    slug,
    date,
    isTemplate,
    dayIndex: null,
    branch: { slug: 'b1' },
    createdAt: '2026-11-01T00:00:00Z',
    menuItems: [],
  }) as unknown as IMenu

vi.mock('@/hooks', async () => ({
  useBranchMenus: () => ({
    templates: branchTemplates,
    datedMenus: [menu('today-menu', '2026-11-20')],
    isLoading: false,
  }),
  useCloneMenu: () => ({ mutateAsync: cloneMenuAsync }),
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

const setRole = (role: Role) =>
  useUserStore.setState({
    userInfo: {
      role: { name: role },
      branch: { slug: 'b1' },
    } as unknown as IUserInfo,
  })

const renderDialog = () => {
  render(
    <MemoryRouter>
      <QueryClientProvider client={new QueryClient()}>
        <CreateMenuDialog trigger={<button type="button">open</button>} />
      </QueryClientProvider>
    </MemoryRouter>,
  )
  fireEvent.click(screen.getByRole('button', { name: 'open' }))
  return screen.getByRole('dialog')
}

// Promise điều khiển được
const deferred = () => {
  let resolve!: (v: unknown) => void
  const promise = new Promise((res) => {
    resolve = res
  })
  return { promise, resolve }
}

// DismissableLayer của Radix gắn listener pointerdown sau một tick
const clickOutside = async () => {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0))
  })
  fireEvent.pointerDown(document.body)
}

const copyCard = () =>
  screen.queryByRole('radio', { name: /^Chép từ thực đơn có sẵn/ })

const next = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }))
const stepNames = () =>
  Array.from(
    screen
      .getByRole('listitem', { current: 'step' })
      .closest('ol')
      ?.querySelectorAll('li:not([aria-hidden])') ?? [],
  ).map((li) => (li.textContent ?? '').replace(/^\d+/, ''))
// STAFF: Loại → Ngày · MANAGER: Loại → Món → Ngày
const toDates = (role: Role) => {
  next()
  if (role === Role.MANAGER) next()
}
const pick24AndConfirm = (dialog: HTMLElement, role: Role) => {
  toDates(role)
  fireEvent.click(within(dialog).getByRole('gridcell', { name: '24' }))
  next()
}

describe('CreateMenuDialog', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-20T09:00:00+07:00'))
    createMenuAsync.mockReset()
    cloneMenuAsync.mockReset()
    Element.prototype.hasPointerCapture ??= () => false
    Element.prototype.releasePointerCapture ??= () => {}
    Element.prototype.scrollIntoView ??= () => {}
  })

  afterEach(() => {
    vi.useRealTimers()
    branchTemplates.length = 0
  })

  it('STAFF gets the wizard without the Món step (blank menus only)', () => {
    setRole(Role.STAFF)
    const dialog = renderDialog()
    expect(
      within(dialog).getByRole('heading', { name: 'Tạo thực đơn' }),
    ).toBeInTheDocument()
    expect(
      within(dialog).getByText(
        'Chọn loại thực đơn, món sẽ có trong đó và ngày áp dụng.',
      ),
    ).toBeInTheDocument()
    expect(
      within(dialog).getByRole('heading', {
        name: 'Bạn muốn tạo loại thực đơn nào?',
      }),
    ).toBeInTheDocument()
    expect(stepNames()).toEqual(['Loại', 'Ngày', 'Xác nhận'])
    next()
    expect(copyCard()).not.toBeInTheDocument()
    expect(
      within(dialog).getByText(
        'Thực đơn trống. Ngày đã có thực đơn không chọn được.',
      ),
    ).toBeInTheDocument()
  })

  it('MANAGER also gets the Món step with the "Chép từ thực đơn có sẵn" card', () => {
    setRole(Role.MANAGER)
    renderDialog()
    expect(stepNames()).toEqual(['Loại', 'Món', 'Ngày', 'Xác nhận'])
    next()
    expect(copyCard()).toBeInTheDocument()
    expect(copyCard()).toHaveAttribute('aria-checked', 'true')
  })

  it('has a fixed height on desktop and at most 90vh on phones', () => {
    setRole(Role.STAFF)
    const dialog = renderDialog()
    expect(dialog).toHaveClass('max-h-[90vh]', 'sm:h-[min(720px,90vh)]')
  })

  it('"Hủy" on the first step closes the dialog', () => {
    setRole(Role.STAFF)
    const dialog = renderDialog()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Hủy' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('cannot be closed with Esc or ✕ while blank menus are being created', async () => {
    setRole(Role.STAFF)
    let resolve!: (v: unknown) => void
    createMenuAsync.mockReturnValueOnce(
      new Promise((res) => {
        resolve = res
      }),
    )
    const dialog = renderDialog()
    pick24AndConfirm(dialog, Role.STAFF)
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Tạo 1 thực đơn trống' }),
    )
    expect(
      await within(dialog).findByText('Đang tạo 0/1 thực đơn…'),
    ).toBeInTheDocument()

    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()

    resolve({})
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
  })

  it('blocks an outside click while blank menus are being created', async () => {
    setRole(Role.STAFF)
    const pending = deferred()
    createMenuAsync.mockReturnValueOnce(pending.promise)
    const dialog = renderDialog()
    pick24AndConfirm(dialog, Role.STAFF)
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Tạo 1 thực đơn trống' }),
    )
    expect(
      await within(dialog).findByText('Đang tạo 0/1 thực đơn…'),
    ).toBeInTheDocument()

    await clickOutside()
    expect(screen.getByRole('dialog')).toBeInTheDocument()

    pending.resolve({})
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
  })

  it('closes on an outside click when idle', async () => {
    setRole(Role.STAFF)
    renderDialog()
    await clickOutside()
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
  })

  it('cannot be closed (Esc, ✕, outside click) while a copy request is in flight', async () => {
    setRole(Role.MANAGER)
    const pending = deferred()
    cloneMenuAsync.mockReturnValueOnce(pending.promise)
    const dialog = renderDialog()
    pick24AndConfirm(dialog, Role.MANAGER)
    const submit = within(dialog).getByRole('button', {
      name: 'Tạo 1 thực đơn',
    })
    fireEvent.click(submit)
    await waitFor(() => expect(submit).toBeDisabled())
    expect(cloneMenuAsync).toHaveBeenCalledTimes(1)

    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    await clickOutside()
    expect(screen.getByRole('dialog')).toBeInTheDocument()

    pending.resolve({})
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
  })

  it('reopens with a fresh form: no selection, no progress screen', async () => {
    setRole(Role.STAFF)
    let dialog = renderDialog()
    toDates(Role.STAFF)
    fireEvent.click(within(dialog).getByRole('gridcell', { name: '24' }))
    expect(within(dialog).getByText('Đã chọn (1)')).toBeInTheDocument()
    fireEvent.keyDown(dialog, { key: 'Escape' })
    fireEvent.click(await screen.findByRole('button', { name: 'Huỷ bỏ' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'open' }))
    dialog = screen.getByRole('dialog')
    expect(stepNames()).toEqual(['Loại', 'Ngày', 'Xác nhận'])
    expect(
      within(dialog).getByRole('heading', {
        name: 'Bạn muốn tạo loại thực đơn nào?',
      }),
    ).toBeInTheDocument()
    toDates(Role.STAFF)
    expect(within(dialog).getByText('Đã chọn (0)')).toBeInTheDocument()

    // lượt tạo có lỗi không thử lại được → màn tiến trình → "Đóng"
    createMenuAsync.mockRejectedValueOnce(
      new AxiosError('x', undefined, undefined, undefined, {
        data: { statusCode: 117007, message: 'Menu date exists' },
      } as never),
    )
    fireEvent.click(within(dialog).getByRole('gridcell', { name: '24' }))
    next()
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Tạo 1 thực đơn trống' }),
    )
    expect(
      await within(dialog).findByText(/^Đã tạo 0\/1 thực đơn/),
    ).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Đóng' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'open' }))
    dialog = screen.getByRole('dialog')
    expect(
      within(dialog).getByRole('heading', {
        name: 'Bạn muốn tạo loại thực đơn nào?',
      }),
    ).toBeInTheDocument()
    expect(
      within(dialog).getByRole('listitem', { current: 'step' }),
    ).toHaveTextContent('Loại')
    toDates(Role.STAFF)
    expect(within(dialog).getByText('Đã chọn (0)')).toBeInTheDocument()
    expect(
      within(dialog).queryByText(/^Đã tạo 0\/1 thực đơn/),
    ).not.toBeInTheDocument()
  })

  it('can be closed with Esc when idle', () => {
    setRole(Role.STAFF)
    const dialog = renderDialog()
    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  describe('discard confirmation', () => {
    const TITLE = 'Bỏ thực đơn đang tạo?'
    const pickDate = () => {
      setRole(Role.STAFF)
      const dialog = renderDialog()
      toDates(Role.STAFF)
      fireEvent.click(within(dialog).getByRole('gridcell', { name: '24' }))
      return dialog
    }
    const closers: [string, (d: HTMLElement) => unknown][] = [
      ['Esc', (d) => fireEvent.keyDown(d, { key: 'Escape' })],
      [
        '✕',
        (d) =>
          fireEvent.click(within(d).getByRole('button', { name: 'Close' })),
      ],
      ['outside click', () => clickOutside()],
    ]

    it.each(closers)(
      'asks before closing via %s; "Tiếp tục tạo" keeps the selection',
      async (_n, close) => {
        const dialog = pickDate()
        await close(dialog)
        expect(await screen.findByText(TITLE)).toBeInTheDocument()
        expect(
          screen.getByText('Thông tin đã chọn ở các bước sẽ không được lưu.'),
        ).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục tạo thực đơn' }))
        await waitFor(() =>
          expect(screen.queryByText(TITLE)).not.toBeInTheDocument(),
        )
        expect(screen.getByRole('dialog')).toBeInTheDocument()
        expect(within(dialog).getByText('Đã chọn (1)')).toBeInTheDocument()
      },
    )

    it('"Hủy" in the footer asks too, and "Bỏ" closes', async () => {
      // "Hủy" chỉ ở bước đầu; ngày chỉ chọn được ở bước sau → quay lại bước 1 vẫn còn dirty
      const dialog = pickDate()
      fireEvent.click(
        within(dialog).getByRole('button', { name: 'Quay lại' }),
      )
      fireEvent.click(within(dialog).getByRole('button', { name: 'Hủy' }))
      expect(await screen.findByText(TITLE)).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Huỷ bỏ' }))
      await waitFor(() =>
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
      )
    })

    it('closes immediately with nothing selected', () => {
      setRole(Role.STAFF)
      const dialog = renderDialog()
      fireEvent.keyDown(dialog, { key: 'Escape' })
      expect(screen.queryByText(TITLE)).not.toBeInTheDocument()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('does not ask when finishing (onDone) after creating', async () => {
      setRole(Role.STAFF)
      createMenuAsync.mockResolvedValueOnce({})
      const dialog = renderDialog()
      pick24AndConfirm(dialog, Role.STAFF)
      fireEvent.click(
        within(dialog).getByRole('button', { name: 'Tạo 1 thực đơn trống' }),
      )
      await waitFor(() =>
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
      )
      expect(screen.queryByText(TITLE)).not.toBeInTheDocument()
      // mở lại rồi đóng ngay → không hỏi (dirty đã reset)
      fireEvent.click(screen.getByRole('button', { name: 'open' }))
      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
      expect(screen.queryByText(TITLE)).not.toBeInTheDocument()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })

  describe('controlled (open / onOpenChange) + initialSelection', () => {
    const TITLE = 'Bỏ thực đơn đang tạo?'
    type Props = React.ComponentProps<typeof CreateMenuDialog>
    const onOpenChange = vi.fn()
    const Host = (props: Props) => {
      const [open, setOpen] = useState(true)
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            host open
          </button>
          <CreateMenuDialog
            {...props}
            open={open}
            onOpenChange={(o) => {
              onOpenChange(o)
              setOpen(o)
            }}
          />
        </>
      )
    }
    const renderControlled = (props: Props = {}) => {
      render(
        <MemoryRouter>
          <QueryClientProvider client={new QueryClient()}>
            <Host {...props} />
          </QueryClientProvider>
        </MemoryRouter>,
      )
      return screen.getByRole('dialog')
    }

    beforeEach(() => onOpenChange.mockReset())

    it('opens from the parent without a trigger button', () => {
      setRole(Role.STAFF)
      renderControlled()
      expect(screen.getByRole('dialog')).toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: 'Tạo thực đơn' }),
      ).not.toBeInTheDocument()
    })

    it('closing goes through onOpenChange(false); the parent can reopen it', () => {
      setRole(Role.STAFF)
      const dialog = renderControlled()
      fireEvent.keyDown(dialog, { key: 'Escape' })
      expect(onOpenChange).toHaveBeenLastCalledWith(false)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'host open' }))
      expect(screen.getByRole('dialog')).toBeInTheDocument()
    })

    it('a dated pre-selection opens on Loại with the date picked; closing does not ask', () => {
      setRole(Role.STAFF)
      const dialog = renderControlled({
        initialSelection: { type: 'dated', date: '2026-11-24' },
      })
      expect(
        within(dialog).getByRole('listitem', { current: 'step' }),
      ).toHaveTextContent('Loại')
      expect(
        within(dialog).getByRole('radio', { name: /^Thực đơn theo ngày/ }),
      ).toHaveAttribute('aria-checked', 'true')
      toDates(Role.STAFF)
      expect(within(dialog).getByText('Đã chọn (1)')).toBeInTheDocument()
      expect(
        within(dialog).getByRole('gridcell', { name: '24' }),
      ).toHaveAttribute('aria-selected', 'true')
      fireEvent.keyDown(dialog, { key: 'Escape' })
      expect(screen.queryByText(TITLE)).not.toBeInTheDocument()
      expect(onOpenChange).toHaveBeenLastCalledWith(false)
    })

    it('a template pre-selection opens on Loại with the weekday picked', () => {
      setRole(Role.MANAGER)
      const dialog = renderControlled({
        initialSelection: { type: 'template', dayIndex: 1 },
      })
      expect(
        within(dialog).getByRole('radio', { name: /^Thực đơn mẫu hằng tuần/ }),
      ).toHaveAttribute('aria-checked', 'true')
      toDates(Role.MANAGER)
      expect(
        within(dialog).getByRole('button', { name: /^Thứ ba/ }),
      ).toHaveAttribute('aria-pressed', 'true')
    })

    it('a dated pre-selection with sourceSlug pre-selects that template as the copy source', () => {
      setRole(Role.MANAGER)
      branchTemplates.push({
        slug: 'tue-template',
        date: '2026-11-17',
        isTemplate: true,
        dayIndex: 1,
        branch: { slug: 'b1' },
        createdAt: '2026-11-01T00:00:00Z',
        menuItems: [],
      })
      const dialog = renderControlled({
        initialSelection: {
          type: 'dated',
          date: '2026-11-24',
          sourceSlug: 'tue-template',
        },
      })
      expect(
        within(dialog).getByRole('listitem', { current: 'step' }),
      ).toHaveTextContent('Loại')
      next()
      expect(
        within(dialog).getByRole('radio', { name: /^Chép từ thực đơn có sẵn/ }),
      ).toHaveAttribute('aria-checked', 'true')
      expect(
        within(dialog).getByRole('combobox', { name: 'Lấy món từ' }),
      ).toHaveTextContent(/Thứ ba/)
    })

    it('after a user edit, closing asks first; "Huỷ bỏ" closes via onOpenChange(false)', async () => {
      setRole(Role.STAFF)
      const dialog = renderControlled({
        initialSelection: { type: 'dated', date: '2026-11-24' },
      })
      toDates(Role.STAFF)
      fireEvent.click(within(dialog).getByRole('gridcell', { name: '25' }))
      fireEvent.keyDown(dialog, { key: 'Escape' })
      expect(await screen.findByText(TITLE)).toBeInTheDocument()
      expect(onOpenChange).not.toHaveBeenCalled()
      fireEvent.click(screen.getByRole('button', { name: 'Huỷ bỏ' }))
      await waitFor(() =>
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
      )
      expect(onOpenChange).toHaveBeenLastCalledWith(false)
    })

    it('a custom trigger still works when controlled', () => {
      setRole(Role.STAFF)
      renderControlled({ trigger: <button type="button">custom</button> })
      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'custom' }))
      expect(onOpenChange).toHaveBeenLastCalledWith(true)
      expect(screen.getByRole('dialog')).toBeInTheDocument()
    })
  })
})
