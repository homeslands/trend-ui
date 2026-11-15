import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

vi.mock('@/utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils')>()),
  showToast: vi.fn(),
}))

const api = vi.hoisted(() => ({
  callCustomerToGetOrder: vi.fn(),
}))

vi.mock('@/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api')>()),
  callCustomerToGetOrder: api.callCustomerToGetOrder,
}))

const { default: CallCustomerToGetOrderButton } = await import(
  '../call-customer-to-get-order-button'
)

function renderRows(slugs: string[], onSuccess?: () => void) {
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  })
  render(
    <QueryClientProvider client={queryClient}>
      {slugs.map((slug) => (
        <div key={slug} data-testid={`row-${slug}`}>
          <CallCustomerToGetOrderButton
            orderSlug={slug}
            label={`call-${slug}`}
            onSuccess={onSuccess}
          />
        </div>
      ))}
    </QueryClientProvider>,
  )
}

describe('CallCustomerToGetOrderButton', () => {
  beforeEach(() => {
    api.callCustomerToGetOrder.mockReset()
  })

  it('chỉ khoá và quay loading đúng nút của dòng đang gọi, các dòng khác vẫn bấm được', async () => {
    // Request treo — giữ nút ở trạng thái đang gọi
    api.callCustomerToGetOrder.mockReturnValue(new Promise(() => {}))
    renderRows(['order-a', 'order-b'])

    await userEvent.click(screen.getByRole('button', { name: 'call-order-a' }))

    expect(api.callCustomerToGetOrder).toHaveBeenCalledWith('order-a')
    expect(screen.getByRole('button', { name: 'call-order-a' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'call-order-b' })).toBeEnabled()
  })

  it('hai dòng gọi song song thì cả hai cùng khoá, không dòng nào bị nhả sớm', async () => {
    api.callCustomerToGetOrder.mockReturnValue(new Promise(() => {}))
    renderRows(['order-a', 'order-b'])

    await userEvent.click(screen.getByRole('button', { name: 'call-order-a' }))
    await userEvent.click(screen.getByRole('button', { name: 'call-order-b' }))

    expect(screen.getByRole('button', { name: 'call-order-a' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'call-order-b' })).toBeDisabled()
  })

  it('gọi xong thì mở khoá nút và báo onSuccess', async () => {
    api.callCustomerToGetOrder.mockResolvedValue(undefined)
    const onSuccess = vi.fn()
    renderRows(['order-a'], onSuccess)

    await userEvent.click(screen.getByRole('button', { name: 'call-order-a' }))

    expect(await screen.findByRole('button', { name: 'call-order-a' })).toBeEnabled()
    expect(onSuccess).toHaveBeenCalledTimes(1)
  })

  it('chế độ chỉ icon vẫn có tên đọc được, không hiện chữ, và vẫn khoá riêng từng dòng', async () => {
    api.callCustomerToGetOrder.mockReturnValue(new Promise(() => {}))
    const queryClient = new QueryClient()
    render(
      <QueryClientProvider client={queryClient}>
        <CallCustomerToGetOrderButton orderSlug="order-a" label="call-a" iconOnly />
        <CallCustomerToGetOrderButton orderSlug="order-b" label="call-b" iconOnly />
      </QueryClientProvider>,
    )

    const buttonA = screen.getByRole('button', { name: 'call-a' })
    expect(buttonA).not.toHaveTextContent('call-a')

    await userEvent.click(buttonA)

    expect(buttonA).toBeDisabled()
    expect(screen.getByRole('button', { name: 'call-b' })).toBeEnabled()
  })

  it('không làm bấm xuyên lên dòng của bảng', async () => {
    api.callCustomerToGetOrder.mockResolvedValue(undefined)
    const onRowClick = vi.fn()
    const queryClient = new QueryClient()
    render(
      <QueryClientProvider client={queryClient}>
        <div onClick={onRowClick}>
          <CallCustomerToGetOrderButton orderSlug="order-a" label="call" />
        </div>
      </QueryClientProvider>,
    )

    await userEvent.click(screen.getByRole('button', { name: 'call' }))

    expect(onRowClick).not.toHaveBeenCalled()
  })
})
