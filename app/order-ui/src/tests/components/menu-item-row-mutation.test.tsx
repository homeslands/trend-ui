import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen, fireEvent, within, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'

import viMenu from '@/locales/vi/menu.json'
import { MenuItemRow } from '@/app/system/menu-detail-management/components/menu-item-row'
import { updateMenuItem } from '@/api'
import { IMenuItem } from '@/types'

// Dùng useUpdateMenuItem thật, chỉ mock tầng API: kiểm tra công tắc khoá và
// khung sửa tồn kho dùng chung một request và không ghi đè giá trị của nhau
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

vi.mock('@/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api')>()
  return { ...actual, updateMenuItem: vi.fn() }
})

vi.mock('@/utils', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils')>()
  return { ...actual, showToast: vi.fn() }
})

const ITEM = {
  slug: 'mi1',
  currentStock: 8,
  defaultStock: 30,
  isLocked: false,
  promotion: null,
  product: {
    slug: 'p1',
    name: 'Cà phê sữa',
    isLimit: true,
    image: '',
    variants: [{ price: 25000 }],
  },
} as unknown as IMenuItem

const KEY = ['specific-menu', { slug: 'm1', hasPaging: false }]

const menuPage = (menuItems: IMenuItem[]) => ({
  result: { items: [{ slug: 'm1', menuItems }] },
})

// Như MenuDetailView: món lấy từ cache ['specific-menu']; onChanged không refetch
function Harness({ onChanged }: { onChanged: () => void }) {
  const { data } = useQuery({
    queryKey: KEY,
    queryFn: () => new Promise<never>(() => {}),
    enabled: false,
  })
  const item = (data as unknown as ReturnType<typeof menuPage>).result.items[0]
    .menuItems[0]
  return <MenuItemRow item={item} menuSlug="m1" onChanged={onChanged} />
}

const deferred = () => {
  let resolve!: (v: unknown) => void
  const promise = new Promise((r) => {
    resolve = r
  })
  return { promise, resolve }
}

const renderRow = () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  client.setQueryData(KEY, menuPage([ITEM]))
  const onChanged = vi.fn()
  render(
    <QueryClientProvider client={client}>
      <Harness onChanged={onChanged} />
    </QueryClientProvider>,
  )
  return { client, onChanged }
}

const lockSwitch = () => screen.getByRole('switch', { name: 'Khoá bán Cà phê sữa' })
const openPopover = () => {
  fireEvent.click(screen.getByRole('button', { name: /^Sửa tồn kho Cà phê sữa/ }))
  return screen.getByRole('dialog')
}

describe('MenuItemRow — khoá bán và sửa tồn kho dùng chung request', () => {
  beforeEach(() => {
    vi.mocked(updateMenuItem).mockReset()
  })

  it('đang gửi khoá → nút "Lưu" trong khung tồn kho bị khoá', async () => {
    const req = deferred()
    vi.mocked(updateMenuItem).mockReturnValue(req.promise as never)
    renderRow()

    fireEvent.click(lockSwitch())
    await waitFor(() => expect(lockSwitch()).toBeDisabled())

    const pop = openPopover()
    expect(within(pop).getByRole('button', { name: 'Lưu' })).toBeDisabled()
    await act(async () => req.resolve({ result: { ...ITEM, isLocked: true } }))
  })

  it('đang lưu tồn kho → công tắc khoá bị khoá', async () => {
    const req = deferred()
    vi.mocked(updateMenuItem).mockReturnValue(req.promise as never)
    renderRow()

    const pop = openPopover()
    fireEvent.change(within(pop).getByLabelText('Số lượng mỗi ngày'), {
      target: { value: '40' },
    })
    fireEvent.click(within(pop).getByRole('button', { name: 'Lưu' }))
    await waitFor(() => expect(lockSwitch()).toBeDisabled())
    await act(async () =>
      req.resolve({ result: { ...ITEM, defaultStock: 40, currentStock: 18 } }),
    )
  })

  it('khoá xong (chưa refetch) rồi lưu tồn kho → request sau mang isLocked mới, công tắc không nhảy lại', async () => {
    // BE trả món đã cập nhật, product không có variants/catalog
    vi.mocked(updateMenuItem).mockResolvedValueOnce({
      result: {
        ...ITEM,
        isLocked: true,
        product: { slug: 'p1', name: 'Cà phê sữa', isLimit: true },
      },
    } as never)
    const { client, onChanged } = renderRow()

    fireEvent.click(lockSwitch())
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1))
    expect(lockSwitch()).toBeChecked()
    expect(lockSwitch()).toBeEnabled()
    // giữ product cũ (variants) khi ghi vào cache
    const cached = (client.getQueryData(KEY) as ReturnType<typeof menuPage>)
      .result.items[0].menuItems[0]
    expect(cached.isLocked).toBe(true)
    expect(cached.product.variants).toEqual([{ price: 25000 }])

    vi.mocked(updateMenuItem).mockResolvedValueOnce({
      result: { ...ITEM, isLocked: true, defaultStock: 40, currentStock: 18 },
    } as never)
    const pop = openPopover()
    fireEvent.change(within(pop).getByLabelText('Số lượng mỗi ngày'), {
      target: { value: '40' },
    })
    fireEvent.click(within(pop).getByRole('button', { name: 'Lưu' }))
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(2))

    expect(vi.mocked(updateMenuItem).mock.calls[1][0]).toMatchObject({
      defaultStock: 40,
      isLocked: true,
      isResetCurrentStock: false,
    })
    expect(
      screen.getByRole('button', { name: /^Sửa tồn kho Cà phê sữa/ }),
    ).toHaveAccessibleName('Sửa tồn kho Cà phê sữa: còn 18 trên 40')
  })
})
