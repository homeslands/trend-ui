import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import ApplyMenuItemsDialog from '@/components/app/dialog/apply-menu-items-dialog'
import { getAllMenus, getSpecificMenu } from '@/api'

// Đếm số lần dialog render: quá ngưỡng thì ném lỗi để test FAIL thay vì treo
// (vòng lặp re-render vô hạn chặn event loop nên timeout không kịp chạy).
const RENDER_LIMIT = 50
let renders = 0

// Dialog dùng useNavigate (link trang khu bếp khi lỗi 113006)
vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router-dom')>()),
  useNavigate: () => vi.fn(),
}))

vi.mock('react-i18next', () => ({
  useTranslation: () => {
    renders += 1
    if (renders > RENDER_LIMIT) {
      throw new Error(`render loop: > ${RENDER_LIMIT} renders`)
    }
    return { t: (key: string) => key }
  },
}))

// Dùng hook thật (useMenuSyncTargets / useBranchMenus), chỉ mock tầng API
vi.mock('@/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api')>()
  return { ...actual, getAllMenus: vi.fn(), getSpecificMenu: vi.fn() }
})

const page = (items: unknown[]) => ({
  result: {
    items,
    total: items.length,
    page: 1,
    pageSize: 100,
    totalPages: 1,
    hasNext: false,
    hasPrevios: false,
  },
})

const source = {
  slug: 'src',
  dayIndex: 0,
  date: '2026-11-23',
  isTemplate: true,
  branch: { slug: 'b1' },
  menuItems: [{ product: { slug: 'p1' }, defaultStock: null }],
}

const makeClient = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false } } })

const renderDialog = (open: boolean, qc = makeClient()) => {
  const ui = (o: boolean) => (
    <QueryClientProvider client={qc}>
      <ApplyMenuItemsDialog
        sourceSlug="src"
        sourceLabel="Mẫu Thứ 2"
        open={o}
        onOpenChange={vi.fn()}
      />
    </QueryClientProvider>
  )
  const utils = render(ui(open))
  return { ...utils, rerenderOpen: (o: boolean) => utils.rerender(ui(o)) }
}

describe('ApplyMenuItemsDialog with real sync hooks', () => {
  beforeEach(() => {
    renders = 0
    vi.mocked(getSpecificMenu).mockReset()
    vi.mocked(getAllMenus).mockReset()
    vi.mocked(getSpecificMenu).mockResolvedValue(page([source]) as never)
    vi.mocked(getAllMenus).mockImplementation(
      async (q) =>
        page(
          q.isTemplate
            ? [
                source,
                {
                  slug: 't2',
                  dayIndex: 1,
                  date: '2026-11-24',
                  isTemplate: true,
                  menuItems: [],
                },
              ]
            : [],
        ) as never,
    )
  })

  it('renders closed without an endless re-render loop', async () => {
    renderDialog(false)
    // để các effect/queries kịp chạy
    await new Promise((r) => setTimeout(r, 50))
    expect(renders).toBeLessThan(10)
    expect(getSpecificMenu).not.toHaveBeenCalled()
  }, 5000)

  it('opens, loads rows, then closes without an endless re-render loop', async () => {
    const { rerenderOpen } = renderDialog(true)
    await waitFor(() => expect(screen.getByText('menu.templateMenus')).toBeInTheDocument())
    rerenderOpen(false)
    renders = 0
    await new Promise((r) => setTimeout(r, 50))
    expect(renders).toBeLessThan(10)
  }, 5000)
})
