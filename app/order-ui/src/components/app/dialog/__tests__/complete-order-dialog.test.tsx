import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import { IOrder } from '@/types'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

vi.mock('@/utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils')>()),
  showToast: vi.fn(),
}))

const api = vi.hoisted(() => ({
  completeOrder: vi.fn(),
}))

vi.mock('@/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api')>()),
  completeOrder: api.completeOrder,
}))

const { default: CompleteOrderDialog } = await import('../complete-order-dialog')

const order = { slug: 'order-a', referenceNumber: 12 } as unknown as IOrder

function renderDialog() {
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  })
  const invalidateQueries = vi.spyOn(queryClient, 'invalidateQueries')
  render(
    <QueryClientProvider client={queryClient}>
      <CompleteOrderDialog order={order} />
    </QueryClientProvider>,
  )
  return { invalidateQueries }
}

async function openAndConfirm() {
  await userEvent.click(screen.getByRole('button', { name: 'order.completeOrder' }))
  const dialog = await screen.findByRole('dialog')
  const confirm = Array.from(dialog.querySelectorAll('button')).find(
    (b) => b.textContent === 'order.completeOrder',
  )!
  await userEvent.click(confirm)
  return { dialog, confirm }
}

describe('CompleteOrderDialog', () => {
  beforeEach(() => {
    api.completeOrder.mockReset()
  })

  it('chưa xác nhận thì không gọi API', async () => {
    renderDialog()

    await userEvent.click(screen.getByRole('button', { name: 'order.completeOrder' }))

    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    expect(api.completeOrder).not.toHaveBeenCalled()
  })

  it('xác nhận thì gọi API đúng đơn, xong thì đóng dialog và làm mới danh sách đơn', async () => {
    api.completeOrder.mockResolvedValue({ result: order })
    const { invalidateQueries } = renderDialog()

    await openAndConfirm()

    expect(api.completeOrder).toHaveBeenCalledWith('order-a')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['orders'] })
  })

  it('đang gửi thì khoá nút xác nhận để không bấm hai lần', async () => {
    api.completeOrder.mockReturnValue(new Promise(() => {}))
    renderDialog()

    const { confirm } = await openAndConfirm()

    expect(confirm).toBeDisabled()
    expect(api.completeOrder).toHaveBeenCalledTimes(1)
  })

  it('API lỗi thì giữ dialog mở', async () => {
    api.completeOrder.mockRejectedValue(new Error('1010039'))
    renderDialog()

    await openAndConfirm()

    await waitFor(() => expect(api.completeOrder).toHaveBeenCalled())
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })
})
