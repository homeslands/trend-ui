import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent, act } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AxiosError } from 'axios'

import { ApplyMenuItemsDialog } from '@/components/app/dialog'
import viMenu from '@/locales/vi/menu.json'
import enMenu from '@/locales/en/menu.json'

// Dialog dùng useNavigate (link trang khu bếp khi lỗi 113006)
vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router-dom')>()),
  useNavigate: () => vi.fn(),
}))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts
        ? `${key} ${Object.entries(opts)
            .filter(([k]) => k !== 'ns')
            .map(([, v]) => String(v))
            .join('/')}`.trim()
        : key,
  }),
}))

const mutateAsync = vi.fn()
const targets = vi.fn()

vi.mock('@/hooks', () => ({
  MENU_ITEM_MUTATION_KEY: ['menu-item-mutation'],
  useMenuSyncTargets: () => targets(),
  useCopyMenuItems: () => ({ mutateAsync }),
}))

vi.mock('@/utils', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils')>()
  return { ...actual, showToast: vi.fn() }
})

const diff = (over = {}) => ({
  added: 2,
  removed: 1,
  stockReset: 0,
  isSame: false,
  ...over,
})
const row = (slug: string, dayIndex: number, d = diff(), isToday = false) => ({
  menu: { slug, dayIndex, date: '2026-11-21', isTemplate: !isToday },
  diff: d,
  isToday,
})

const makeTargets = () => ({
  source: { slug: 'src' },
  templateRows: [
    row('t3', 2),
    row('t4', 3),
    row('t5', 4, diff({ added: 0, removed: 0, isSame: true })),
  ],
  datedRows: [row('today', 4, diff({ stockReset: 3 }), true)],
  differentCount: 3,
  isLoading: false,
})

const renderDialog = (props = {}) => {
  const qc = new QueryClient()
  return render(
    <QueryClientProvider client={qc}>
      <ApplyMenuItemsDialog
        sourceSlug="src"
        sourceLabel="Mẫu Thứ 2"
        open
        onOpenChange={vi.fn()}
        {...props}
      />
    </QueryClientProvider>,
  )
}

const applyButton = () =>
  screen.getByRole('button', { name: /menu\.(applyToCount|applying|retryCount)/ })

describe('ApplyMenuItemsDialog', () => {
  beforeEach(() => {
    mutateAsync.mockReset()
    targets.mockReset()
    targets.mockReturnValue(makeTargets())
  })

  it('pre-selects differing rows and not the identical one', () => {
    renderDialog()
    const boxes = screen.getAllByRole('checkbox')
    // 4 rows (+ select-all not counted as a row checkbox)
    const rowBoxes = boxes.filter((b) => b.getAttribute('data-row'))
    expect(rowBoxes).toHaveLength(4)
    expect(rowBoxes.filter((b) => b.getAttribute('data-state') === 'checked'))
      .toHaveLength(3)
    expect(applyButton().textContent).toContain('3')
  })

  it('applies sequentially and ignores a second click while running', async () => {
    const resolvers: (() => void)[] = []
    mutateAsync.mockImplementation(
      () => new Promise<void>((res) => resolvers.push(res)),
    )
    renderDialog()
    fireEvent.click(applyButton())
    fireEvent.click(applyButton())
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1))
    for (let i = 0; i < 3; i++) {
      await act(async () => {
        resolvers[i]?.()
      })
      await waitFor(() =>
        expect(mutateAsync).toHaveBeenCalledTimes(Math.min(i + 2, 3)),
      )
    }
    expect(mutateAsync.mock.calls.map((c) => c[0].slug)).toEqual([
      't3',
      't4',
      'today',
    ])
  })

  it('keeps the dialog open and shows the error message on partial failure', async () => {
    const onOpenChange = vi.fn()
    mutateAsync.mockImplementation(async ({ slug }: { slug: string }) => {
      if (slug === 't4') {
        throw new AxiosError('x', undefined, undefined, undefined, {
          data: { statusCode: 117012 },
        } as never)
      }
    })
    renderDialog({ onOpenChange })
    fireEvent.click(applyButton())
    await waitFor(() =>
      expect(screen.getByText(/toast\.menuNotSameBranch/)).toBeInTheDocument(),
    )
    expect(onOpenChange).not.toHaveBeenCalledWith(false)
    expect(applyButton().textContent).toContain('1')
    expect(applyButton().textContent).toContain('menu.retryCount')
  })

  it('shows live progress: bar text and a status per row (pending → running → done)', async () => {
    const resolvers: (() => void)[] = []
    mutateAsync.mockImplementation(
      () => new Promise<void>((res) => resolvers.push(res)),
    )
    const { container } = renderDialog()
    fireEvent.click(applyButton())
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1))
    const statusOf = (slug: string) => {
      const idx = ['t3', 't4', 't5', 'today'].indexOf(slug)
      const rowEl = container.ownerDocument.querySelectorAll('[data-row]')[idx]
        ?.closest('label')
      return rowEl?.querySelector('[data-status]')?.getAttribute('data-status')
    }
    // Đang chạy dòng 1, dòng 2 và hôm nay đang chờ; dòng giống (t5) không gửi
    expect(screen.getByText('menu.applyProgress 0/3')).toBeInTheDocument()
    expect(screen.getByRole('progressbar')).toBeInTheDocument()
    expect(statusOf('t3')).toBe('running')
    expect(statusOf('t4')).toBe('pending')
    expect(statusOf('today')).toBe('pending')
    expect(statusOf('t5')).toBeUndefined()

    await act(async () => resolvers[0]())
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(2))
    expect(screen.getByText('menu.applyProgress 1/3')).toBeInTheDocument()
    expect(statusOf('t3')).toBe('done')
    expect(statusOf('t4')).toBe('running')
  })

  it('after a partial failure keeps the result line with done / failed counts and row statuses', async () => {
    mutateAsync.mockImplementation(async ({ slug }: { slug: string }) => {
      if (slug === 't4') {
        throw new AxiosError('x', undefined, undefined, undefined, {
          data: { statusCode: 117012 },
        } as never)
      }
    })
    const { container } = renderDialog()
    fireEvent.click(applyButton())
    expect(
      await screen.findByText(/menu\.applyResultDone 2\/3/),
    ).toBeInTheDocument()
    // Phần lỗi tô đỏ riêng; thanh tiến trình theo tỷ lệ thành công (2/3 ≈ 67%)
    expect(screen.getByText('menu.applyResultFailed 1')).toHaveClass('text-destructive')
    expect(screen.getByText('67%')).toBeInTheDocument()
    const statuses = Array.from(
      container.ownerDocument.querySelectorAll('[data-status]'),
    ).map((el) => el.getAttribute('data-status'))
    expect(statuses).toEqual(['done', 'failed', 'done'])
  })

  describe('initialTargets', () => {
    const checkedRows = () =>
      screen
        .getAllByRole('checkbox')
        .filter((b) => b.getAttribute('data-row'))
        .filter((b) => b.getAttribute('data-state') === 'checked')
        .map((b) => b.closest('[data-target]')?.getAttribute('data-target'))

    it('selects only the given targets that are listed and differ (copy mode)', () => {
      renderDialog({ initialTargets: ['t4', 't5', 'missing'] })
      expect(checkedRows()).toEqual(['t4'])
      expect(applyButton().textContent).toContain('1')
    })

    it('an empty list selects nothing; without the prop the old pre-selection stays', () => {
      renderDialog({ initialTargets: [] })
      expect(checkedRows()).toEqual([])
      expect(applyButton()).toBeDisabled()
    })

    it('is applied again on every open', () => {
      const qc = new QueryClient()
      const ui = (open: boolean) => (
        <QueryClientProvider client={qc}>
          <ApplyMenuItemsDialog
            sourceSlug="src"
            sourceLabel="Mẫu Thứ 2"
            open={open}
            onOpenChange={vi.fn()}
            initialTargets={['today']}
          />
        </QueryClientProvider>
      )
      const { rerender } = render(ui(true))
      expect(checkedRows()).toEqual(['today'])
      fireEvent.click(
        screen
          .getAllByRole('checkbox')
          .find(
            (b) => b.closest('[data-target]')?.getAttribute('data-target') === 't3',
          )!,
      )
      expect(checkedRows()).toEqual(['t3', 'today'])
      rerender(ui(false))
      rerender(ui(true))
      expect(checkedRows()).toEqual(['today'])
    })
  })

  it('shows the all-same message and disables apply when nothing differs', () => {
    targets.mockReturnValue({
      ...makeTargets(),
      templateRows: [],
      datedRows: [],
      differentCount: 0,
    })
    renderDialog()
    expect(screen.getByText('menu.allMenusSame')).toBeInTheDocument()
    expect(applyButton()).toBeDisabled()
  })
})

describe('menu locale keys', () => {
  const keys = [
    'applyToOtherMenus', 'applyMenuItemsTitle', 'templateMenus', 'datedMenus',
    'itemsAdded', 'itemsRemoved', 'alreadySame', 'stockResetWarning', 'today',
    'selectAll', 'applyToCount', 'applying', 'retryCount', 'allMenusSame',
    'applySuccess', 'syncBannerText', 'syncBannerApply', 'syncBannerDismiss',
    'applyProgress', 'applyResultDone', 'applyResultFailed', 'applyStatusPending', 'applyStatusRunning',
    'applyStatusDone', 'applyStatusFailed',
  ]
  it.each([['vi', viMenu], ['en', enMenu]])(
    'has all sync keys under "menu" (%s)',
    (_lang, json) => {
      for (const k of keys) {
        expect((json.menu as unknown as Record<string, string>)[k], k).toBeTruthy()
      }
    },
  )
})
