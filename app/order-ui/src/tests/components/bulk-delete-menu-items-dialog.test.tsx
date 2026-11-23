import { useState } from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  act,
  render,
  screen,
  waitFor,
  fireEvent,
  within,
} from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AxiosError } from 'axios'

import viMenu from '@/locales/vi/menu.json'
import viCommon from '@/locales/vi/common.json'
import viToast from '@/locales/vi/toast.json'
import enMenu from '@/locales/en/menu.json'
import { BulkDeleteMenuItemsDialog } from '@/components/app/dialog'
import { deleteMenuItem } from '@/api'
import { MENU_ITEM_MUTATION_KEY } from '@/hooks'
import { showToast } from '@/utils'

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

vi.mock('@/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api')>()
  return { ...actual, deleteMenuItem: vi.fn() }
})

vi.mock('@/utils', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils')>()
  return { ...actual, showToast: vi.fn() }
})

const remove = vi.mocked(deleteMenuItem)

// giống axios thật: message JS khác câu của BE; BE có thể không gửi message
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

const ITEMS = [
  { slug: 'a', name: 'Cà phê sữa' },
  { slug: 'b', name: 'Trà đào' },
  { slug: 'c', name: 'Bạc xỉu' },
]

const many = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ slug: `s${i}`, name: `Món ${i + 1}` }))

function Harness({
  items,
  onFinished,
  queryClient,
}: {
  items: { slug: string; name: string }[]
  onFinished: (r: { deleted: string[]; failed: string[] }) => void
  queryClient: QueryClient
}) {
  const [open, setOpen] = useState(true)
  return (
    <QueryClientProvider client={queryClient}>
      <BulkDeleteMenuItemsDialog
        open={open}
        onOpenChange={setOpen}
        items={items}
        onFinished={onFinished}
      />
    </QueryClientProvider>
  )
}

const renderDialog = (items = ITEMS) => {
  const onFinished = vi.fn()
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  })
  render(
    <Harness items={items} onFinished={onFinished} queryClient={queryClient} />,
  )
  return { onFinished, queryClient, dialog: screen.getByRole('dialog') }
}

// DismissableLayer của Radix gắn listener pointerdown sau một tick
const clickOutside = async () => {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0))
  })
  fireEvent.pointerDown(document.body)
}

const statuses = () =>
  Array.from(document.querySelectorAll('[data-status]')).map((el) =>
    el.getAttribute('data-status'),
  )

describe('BulkDeleteMenuItemsDialog', () => {
  beforeEach(() => {
    remove.mockReset()
    vi.mocked(showToast).mockReset()
  })

  it('confirm screen lists every name in order inside a scroll area (no "… và k món khác")', () => {
    const { dialog } = renderDialog(many(7))
    expect(
      within(dialog).getByRole('heading', {
        name: 'Xoá 7 món khỏi thực đơn?',
      }),
    ).toBeInTheDocument()
    const items = within(dialog).getAllByRole('listitem')
    expect(items.map((li) => li.textContent)).toEqual([
      'Món 1', 'Món 2', 'Món 3', 'Món 4', 'Món 5', 'Món 6', 'Món 7',
    ])
    // danh sách dài cuộn được: nằm trong viewport của ScrollArea (giới hạn cao ở viewport)
    expect(
      items[0].closest('[data-radix-scroll-area-viewport]'),
    ).not.toBeNull()
    expect(within(dialog).queryByText(/món khác/)).not.toBeInTheDocument()
    expect(
      within(dialog).getByText(
        'Món đã xoá không khôi phục được; muốn bán lại thì thêm lại món.',
      ),
    ).toBeInTheDocument()
    expect(
      within(dialog).getByRole('button', { name: 'Xoá 7 món' }),
    ).toBeEnabled()
    expect(remove).not.toHaveBeenCalled()
  })

  it('shows every name for a short selection', () => {
    const { dialog } = renderDialog()
    expect(
      within(dialog)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Cà phê sữa', 'Trà đào', 'Bạc xỉu'])
    expect(within(dialog).queryByText(/món khác/)).not.toBeInTheDocument()
  })

  it('"Huỷ" closes without deleting or reporting', () => {
    const { dialog, onFinished } = renderDialog()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Huỷ' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(remove).not.toHaveBeenCalled()
    expect(onFinished).not.toHaveBeenCalled()
  })

  it('deletes one by one in order with live progress, under MENU_ITEM_MUTATION_KEY', async () => {
    const pending = [deferred(), deferred(), deferred()]
    let call = 0
    remove.mockImplementation(() => pending[call++].promise as never)
    const { dialog, queryClient } = renderDialog()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xoá 3 món' }))

    await waitFor(() => expect(remove).toHaveBeenCalledTimes(1))
    // rời bước xác nhận → tiêu đề trung tính, không còn câu hỏi
    expect(
      within(dialog).getByRole('heading', { name: 'Xoá 3 món' }),
    ).toBeInTheDocument()
    expect(
      within(dialog).queryByRole('heading', { name: 'Xoá 3 món khỏi thực đơn?' }),
    ).not.toBeInTheDocument()
    expect(within(dialog).getByText('Đang xoá 0/3 món…')).toBeInTheDocument()
    expect(within(dialog).getByRole('progressbar')).toBeInTheDocument()
    expect(statuses()).toEqual(['running', 'pending', 'pending'])
    expect(
      queryClient
        .getMutationCache()
        .findAll({ mutationKey: [...MENU_ITEM_MUTATION_KEY] }),
    ).toHaveLength(1)

    await act(async () => pending[0].resolve())
    await waitFor(() => expect(remove).toHaveBeenCalledTimes(2))
    expect(within(dialog).getByText('Đang xoá 1/3 món…')).toBeInTheDocument()
    expect(statuses()).toEqual(['done', 'running', 'pending'])

    await act(async () => pending[1].resolve())
    await waitFor(() => expect(remove).toHaveBeenCalledTimes(3))
    await act(async () => pending[2].resolve())
    expect(remove.mock.calls.map((c) => c[0])).toEqual(['a', 'b', 'c'])
  })

  it('all succeed → toast, onFinished with every slug, closes', async () => {
    remove.mockResolvedValue({} as never)
    const { dialog, onFinished } = renderDialog()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xoá 3 món' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    expect(showToast).toHaveBeenCalledWith('Đã xoá 3 món')
    expect(onFinished).toHaveBeenCalledTimes(1)
    expect(onFinished).toHaveBeenCalledWith({
      deleted: ['a', 'b', 'c'],
      failed: [],
    })
  })

  it('item 2 fails (500), item 3 is already gone (113000) → "Đã xoá 2/3 món · 1 lỗi"; retry re-runs only item 2', async () => {
    remove.mockImplementation(async (slug: string) => {
      if (slug === 'b') throw axiosErr(500, 'Máy chủ lỗi')
      if (slug === 'c') throw axiosErr(113000)
      return {} as never
    })
    const { dialog, onFinished } = renderDialog()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xoá 3 món' }))

    expect(await within(dialog).findByText(/Đã xoá 2\/3 món/)).toBeInTheDocument()
    expect(within(dialog).getByText('1 lỗi')).toHaveClass('text-destructive')
    expect(within(dialog).getByText('Máy chủ lỗi')).toBeInTheDocument()
    expect(statuses()).toEqual(['done', 'failed', 'done'])
    expect(onFinished).not.toHaveBeenCalled()
    expect(showToast).not.toHaveBeenCalled()

    remove.mockReset()
    remove.mockResolvedValue({} as never)
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Thử lại 1 món' }),
    )
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    expect(remove.mock.calls.map((c) => c[0])).toEqual(['b'])
    expect(showToast).toHaveBeenCalledWith('Đã xoá 3 món')
    expect(onFinished).toHaveBeenCalledWith({
      deleted: ['a', 'b', 'c'],
      failed: [],
    })
  })

  it('row error: no translated code and no BE message → generic "Yêu cầu thất bại" (never the axios JS message)', async () => {
    remove.mockImplementation(async (slug: string) => {
      if (slug === 'a') throw axiosErr(500)
      if (slug === 'b') throw new Error('Request failed with status code 502')
      return {} as never
    })
    const { dialog } = renderDialog()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xoá 3 món' }))
    await within(dialog).findByRole('button', { name: 'Thử lại 2 món' })
    expect(within(dialog).getAllByText('Yêu cầu thất bại')).toHaveLength(2)
    expect(
      within(dialog).queryByText(/Request failed with status code/),
    ).not.toBeInTheDocument()
  })

  it('"Đóng" on the result screen reports deleted + failed and closes', async () => {
    remove.mockImplementation(async (slug: string) => {
      if (slug === 'b') throw axiosErr(500, 'Lỗi từ máy chủ')
      return {} as never
    })
    const { dialog, onFinished } = renderDialog()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xoá 3 món' }))
    await within(dialog).findByRole('button', { name: 'Thử lại 1 món' })
    // Không có mã dịch riêng → dùng message của BE, không phải message JS của axios
    expect(within(dialog).getByText('Lỗi từ máy chủ')).toBeInTheDocument()
    expect(
      within(dialog).queryByText(/Request failed with status code/),
    ).not.toBeInTheDocument()

    fireEvent.click(within(dialog).getAllByRole('button', { name: 'Đóng' })[0])
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(onFinished).toHaveBeenCalledWith({
      deleted: ['a', 'c'],
      failed: ['b'],
    })
    expect(showToast).not.toHaveBeenCalled()
  })

  it('cannot be closed with Esc, ✕ or an outside click while deleting', async () => {
    const pending = deferred()
    remove.mockReturnValueOnce(pending.promise as never)
    remove.mockResolvedValue({} as never)
    const { dialog, onFinished } = renderDialog()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xoá 3 món' }))
    await waitFor(() => expect(remove).toHaveBeenCalledTimes(1))

    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    await clickOutside()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(onFinished).not.toHaveBeenCalled()

    await act(async () => pending.resolve())
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    expect(onFinished).toHaveBeenCalledWith({
      deleted: ['a', 'b', 'c'],
      failed: [],
    })
  })
})

describe('bulk delete locale keys', () => {
  const keys = [
    'bulkSelectMode', 'bulkSelectDone', 'bulkSelectedCount',
    'bulkSelectAllVisible', 'bulkClearSelection', 'bulkDeleteButton',
    'bulkSelectGroupAria', 'bulkSelectItemAria', 'bulkDeleteTitle',
    'bulkDeleteNote', 'bulkDeleteRunning',
    'bulkDeleteResultDone', 'bulkDeleteResultFailed', 'bulkDeleteRetry',
    'bulkDeleteSuccess', 'bulkDeleteStatusRunning',
  ]
  it.each([['vi', viMenu], ['en', enMenu]])(
    'has every key under "menu" (%s)',
    (_lang, json) => {
      for (const k of keys) {
        expect((json.menu as unknown as Record<string, string>)[k], k).toBeTruthy()
      }
    },
  )
  it('en has a _one form for every key with a count', () => {
    const en = enMenu.menu as unknown as Record<string, string>
    for (const k of keys.filter((k) => en[k].includes('{{count}}'))) {
      expect(en[`${k}_one`], `${k}_one`).toBeTruthy()
    }
  })
})
