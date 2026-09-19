import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AxiosError, AxiosHeaders } from 'axios'

import { PointPaymentQrStatus, Role, ROUTE } from '@/constants'
import { useUserStore } from '@/stores'
import { IUserInfo } from '@/types'
import { getErrorMessageKey } from '@/utils/toast'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

const previewState = vi.hoisted(() => ({ current: {} as Record<string, unknown> }))
const payMock = vi.hoisted(() => ({ mutate: vi.fn(), isPending: false }))
const refetchBalance = vi.hoisted(() => vi.fn())
const pollingState = vi.hoisted(() => ({ outcome: 'waiting' as 'waiting' | 'paid' | 'unconfirmed' }))
const showErrorToastMock = vi.hoisted(() => vi.fn())

vi.mock('@/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks')>()),
  useGetPointPaymentQr: () => previewState.current,
  usePayPointPaymentQr: () => payMock,
  useGetUserBalance: () => ({ data: { result: { points: 100000 } }, refetch: refetchBalance }),
}))

vi.mock('../use-point-qr-order-polling', () => ({
  usePointQrOrderPolling: () => ({ outcome: pollingState.outcome }),
}))

// Chỉ thay `showErrorToast` để spy được lời gọi mã lỗi — mọi hàm khác (getApiErrorCode,
// getErrorMessageKey, formatCurrency...) vẫn dùng bản thật vì page/components phụ thuộc chúng.
vi.mock('@/utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils')>()),
  showErrorToast: showErrorToastMock,
}))

const { default: PointQrPayPage } = await import('../page')

const QR = {
  slug: 'qr-1',
  code: 'c',
  amount: 44000,
  status: PointPaymentQrStatus.INITIATE,
  orderSlug: 'order-a',
  branchName: 'Chi nhánh 1',
  createdAt: '2026-09-18T00:00:00Z',
}

function axiosError(statusCode: number) {
  return new AxiosError('fail', 'ERR_BAD_REQUEST', undefined, undefined, {
    status: 400,
    statusText: '',
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { statusCode },
  })
}

function renderPage(search = '?qrData=0002ORDER.POINT') {
  const client = new QueryClient()
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/point-qr-pay${search}`]}>
        <Routes>
          <Route path="/point-qr-pay" element={<PointQrPayPage />} />
          <Route path={ROUTE.CLIENT_PROFILE_COIN} element={<div>coin-page</div>} />
          <Route path={`${ROUTE.CLIENT_ORDER_SUCCESS}/:slug`} element={<div>order-success</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return client
}

describe('PointQrPayPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    payMock.isPending = false
    pollingState.outcome = 'waiting'
    previewState.current = { data: { result: QR }, isPending: false, isError: false, error: null }
    useUserStore.setState({ userInfo: { slug: 'user-b', role: { name: Role.CUSTOMER } } as unknown as IUserInfo })
  })

  it('hiện số xu, mã đơn, chi nhánh và số dư sau khi trả', () => {
    renderPage()

    expect(screen.getByTestId('point-qr-amount')).toHaveTextContent('44,000')
    expect(screen.getByText('order-a')).toBeInTheDocument()
    expect(screen.getByText('Chi nhánh 1')).toBeInTheDocument()
    expect(screen.getByTestId('point-qr-remaining')).toHaveTextContent('56,000')
  })

  it('thiếu qrData → về trang Xu', () => {
    renderPage('')
    expect(screen.getByText('coin-page')).toBeInTheDocument()
  })

  it('tài khoản nhân viên → màn chỉ dành cho khách, không có nút trả', () => {
    useUserStore.setState({ userInfo: { slug: 'staff', role: { name: Role.STAFF } } as unknown as IUserInfo })
    renderPage()

    expect(screen.getByText('pointQrPay.customerOnly')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'pointQrPay.confirmPay' })).not.toBeInTheDocument()
  })

  it.each([
    [PointPaymentQrStatus.COMPLETED, 'pointQrPay.statusCompleted'],
    [PointPaymentQrStatus.CANCELLED, 'pointQrPay.statusCancelled'],
  ])('QR ở trạng thái %s → ẩn nút trả', (status, message) => {
    previewState.current = { data: { result: { ...QR, status } }, isPending: false, isError: false, error: null }
    renderPage()

    expect(screen.getByText(message)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'pointQrPay.confirmPay' })).not.toBeInTheDocument()
  })

  it('bấm trả → gọi pay với qrData, thành công thì sang màn đang xác nhận', async () => {
    payMock.mutate.mockImplementation((_body, { onSuccess }) => onSuccess({ result: QR }))
    renderPage()

    await userEvent.click(screen.getByRole('button', { name: 'pointQrPay.confirmPay' }))

    expect(payMock.mutate).toHaveBeenCalledWith({ qrData: '0002ORDER.POINT' }, expect.any(Object))
    expect(screen.getByText('pointQrPay.confirming')).toBeInTheDocument()
  })

  it('đang gửi thì nút trả bị khoá', () => {
    payMock.isPending = true
    renderPage()
    expect(screen.getByRole('button', { name: 'pointQrPay.confirmPay' })).toBeDisabled()
  })

  it('response trả tiền thiếu orderSlug → dùng orderSlug của bước xem trước để vào màn đang xác nhận', async () => {
    payMock.mutate.mockImplementation((_body, { onSuccess }) => onSuccess({ result: { ...QR, orderSlug: '' } }))
    renderPage()

    await userEvent.click(screen.getByRole('button', { name: 'pointQrPay.confirmPay' }))

    // preview.data (QR) còn orderSlug 'order-a' nên vẫn polling được, không treo màn hình.
    expect(screen.getByText('pointQrPay.confirming')).toBeInTheDocument()
  })

  it('cả response trả tiền lẫn bước xem trước đều thiếu orderSlug → đi thẳng "đã ghi nhận", không treo màn hình', async () => {
    previewState.current = {
      data: { result: { ...QR, orderSlug: '' } },
      isPending: false,
      isError: false,
      error: null,
    }
    payMock.mutate.mockImplementation((_body, { onSuccess }) => onSuccess({ result: { ...QR, orderSlug: '' } }))
    const client = renderPage()
    const invalidateSpy = vi.spyOn(client, 'invalidateQueries')

    await userEvent.click(screen.getByRole('button', { name: 'pointQrPay.confirmPay' }))

    expect(screen.getByText('pointQrPay.recorded')).toBeInTheDocument()
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['userBalance'] })
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['pointTransactions'] })
  })

  it('polling báo PAID → chuyển sang order-success, làm mới số dư và lịch sử xu', async () => {
    payMock.mutate.mockImplementation((_body, { onSuccess }) => onSuccess({ result: QR }))
    pollingState.outcome = 'paid'
    const client = renderPage()
    const invalidateSpy = vi.spyOn(client, 'invalidateQueries')

    await userEvent.click(screen.getByRole('button', { name: 'pointQrPay.confirmPay' }))

    expect(await screen.findByText('order-success')).toBeInTheDocument()
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['userBalance'] })
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['pointTransactions'] })
  })

  it('polling không xác nhận được (403 / quá 30s) → màn đã ghi nhận, vẫn làm mới số dư và lịch sử xu', async () => {
    payMock.mutate.mockImplementation((_body, { onSuccess }) => onSuccess({ result: QR }))
    pollingState.outcome = 'unconfirmed'
    const client = renderPage()
    const invalidateSpy = vi.spyOn(client, 'invalidateQueries')

    await userEvent.click(screen.getByRole('button', { name: 'pointQrPay.confirmPay' }))

    expect(await screen.findByText('pointQrPay.recorded')).toBeInTheDocument()
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['userBalance'] })
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['pointTransactions'] })
  })

  it('158205 không đủ số dư → ở lại màn xem trước, báo lỗi đúng mã và tải lại số dư', async () => {
    payMock.mutate.mockImplementation((_body, { onError }) => onError(axiosError(158205)))
    renderPage()

    await userEvent.click(screen.getByRole('button', { name: 'pointQrPay.confirmPay' }))

    expect(showErrorToastMock).toHaveBeenCalledWith(158205)
    expect(refetchBalance).toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'pointQrPay.confirmPay' })).toBeInTheDocument()
  })

  it.each([160207, 160208, 160213])('lỗi %i khi trả → màn lỗi đúng thông báo', async (code) => {
    payMock.mutate.mockImplementation((_body, { onError }) => onError(axiosError(code)))
    renderPage()

    await userEvent.click(screen.getByRole('button', { name: 'pointQrPay.confirmPay' }))

    expect(screen.getByTestId('point-qr-error')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'pointQrPay.rescan' })).toBeInTheDocument()

    const expectedKey = getErrorMessageKey(code)
    expect(expectedKey).toBeDefined()
    expect(screen.getByText(expectedKey!)).toBeInTheDocument()
  })

  it('lỗi khi xem trước (160212) → màn lỗi', () => {
    previewState.current = { data: undefined, isPending: false, isError: true, error: axiosError(160212) }
    renderPage()
    expect(screen.getByTestId('point-qr-error')).toBeInTheDocument()
  })
})
