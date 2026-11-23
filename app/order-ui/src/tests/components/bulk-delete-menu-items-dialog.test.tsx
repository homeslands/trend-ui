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
import { bulkDeleteMenuItems } from '@/api'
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
  return { ...actual, bulkDeleteMenuItems: vi.fn() }
})

vi.mock('@/utils', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils')>()
  return { ...actual, showToast: vi.fn() }
})

const remove = vi.mocked(bulkDeleteMenuItems)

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
        menuSlug="m1"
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

  it('sends one DELETE /menu-item/bulk with every slug, under MENU_ITEM_MUTATION_KEY', async () => {
    const pending = deferred()
    remove.mockReturnValueOnce(pending.promise as never)
    const { dialog, queryClient } = renderDialog()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xoá 3 món' }))

    await waitFor(() => expect(remove).toHaveBeenCalledTimes(1))
    expect(remove).toHaveBeenCalledWith({
      menuSlug: 'm1',
      menuItemSlugs: ['a', 'b', 'c'],
    })
    expect(queryClient.isMutating({ mutationKey: MENU_ITEM_MUTATION_KEY })).toBe(1)
    const busy = within(dialog).getByRole('button', { name: 'Đang xoá 3 món…' })
    expect(busy).toBeDisabled()
    expect(busy).toHaveAttribute('aria-busy', 'true')
    expect(within(dialog).getByRole('button', { name: 'Huỷ' })).toBeDisabled()

    await act(async () => pending.resolve())
  })

  it('success → toast, onFinished with every slug, refreshes the menu and closes', async () => {
    remove.mockResolvedValue({} as never)
    const { dialog, onFinished, queryClient } = renderDialog()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xoá 3 món' }))

    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    expect(showToast).toHaveBeenCalledWith('Đã xoá 3 món')
    expect(onFinished).toHaveBeenCalledWith({
      deleted: ['a', 'b', 'c'],
      failed: [],
    })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['specific-menu'] })
  })

  it('error → stays open with the BE message and a retry; nothing reported until it works', async () => {
    remove.mockRejectedValueOnce(axiosErr(500, 'Lỗi máy chủ'))
    remove.mockResolvedValueOnce({} as never)
    const { dialog, onFinished } = renderDialog()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xoá 3 món' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Lỗi máy chủ',
    )
    expect(onFinished).not.toHaveBeenCalled()
    expect(showToast).not.toHaveBeenCalled()
    // vẫn đủ danh sách (BE không xoá món nào)
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(3)

    fireEvent.click(within(dialog).getByRole('button', { name: 'Thử lại 3 món' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    expect(remove).toHaveBeenCalledTimes(2)
    expect(onFinished).toHaveBeenCalledWith({
      deleted: ['a', 'b', 'c'],
      failed: [],
    })
  })

  it('113010 (an item is no longer in the menu) → translated message and the menu is reloaded', async () => {
    remove.mockRejectedValueOnce(axiosErr(113010, 'Menu items not found in this menu: b'))
    const { dialog, queryClient } = renderDialog()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xoá 3 món' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      viToast.toast.menuItemsNotInMenu,
    )
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['specific-menu'] })
  })

  it('no translated code and no BE message → generic "Yêu cầu thất bại" (never the axios JS message)', async () => {
    remove.mockRejectedValueOnce(axiosErr(500))
    const { dialog } = renderDialog()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xoá 3 món' }))
    const alert = await within(dialog).findByRole('alert')
    expect(alert).toHaveTextContent(viToast.toast.requestFailed)
    expect(alert).not.toHaveTextContent('status code')
  })

  it('over 200 items: chunks of 200; a failed later chunk keeps only the rest, "Đóng" reports both', async () => {
    remove.mockResolvedValueOnce({} as never)
    remove.mockRejectedValueOnce(axiosErr(500, 'Lỗi máy chủ'))
    const items = many(250)
    const { dialog, onFinished } = renderDialog(items)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xoá 250 món' }))

    const alert = await within(dialog).findByRole('alert')
    expect(alert).toHaveTextContent('Đã xoá 200/250 món')
    expect(remove.mock.calls.map(([req]) => req.menuItemSlugs.length)).toEqual([200, 50])
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(50)
    expect(within(dialog).getByRole('button', { name: 'Thử lại 50 món' })).toBeEnabled()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Đóng' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(onFinished).toHaveBeenCalledWith({
      deleted: items.slice(0, 200).map((i) => i.slug),
      failed: items.slice(200).map((i) => i.slug),
    })
  })

  it('cannot be closed with Esc, ✕ or an outside click while deleting', async () => {
    const pending = deferred()
    remove.mockReturnValueOnce(pending.promise as never)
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
    'bulkDeleteNote', 'bulkDeleteRunning', 'bulkDeleteResultDone',
    'bulkDeleteRetry', 'bulkDeleteSuccess', 'bulkLockButton',
    'bulkUnlockButton', 'bulkLockRunning', 'bulkUnlockRunning',
    'bulkLockDone', 'bulkUnlockDone', 'bulkLockPartial', 'bulkUnlockPartial',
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
  it('toast has a message for every new bulk error code (vi + en)', async () => {
    const enToast = (await import('@/locales/en/toast.json')).default
    for (const k of [
      'menuSlugInvalid', 'menuItemSlugsInvalid', 'menuItemLockStatusInvalid',
      'menuItemsNotInMenu', 'lockMenuItemsFailed', 'deleteMenuItemsFailed',
    ]) {
      expect((viToast.toast as Record<string, string>)[k], k).toBeTruthy()
      expect((enToast.toast as Record<string, string>)[k], k).toBeTruthy()
    }
  })
})
