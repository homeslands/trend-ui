import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AxiosError, AxiosHeaders } from 'axios'

import { PointPaymentQrStatus, Role, ROUTE } from '@/constants'
import { useUserStore } from '@/stores'
import { IUserInfo } from '@/types'
import { getErrorMessageKey } from '@/utils/toast'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  Trans: ({ i18nKey }: { i18nKey: string }) => i18nKey,
}))

const previewState = vi.hoisted(() => ({ current: {} as Record<string, unknown> }))
const payMock = vi.hoisted(() => ({ mutate: vi.fn(), isPending: false }))
const refetchBalance = vi.hoisted(() => vi.fn())
const balanceState = vi.hoisted(() => ({ points: 100000 as number | undefined, isFetching: false }))
const pollingState = vi.hoisted(() => ({
  outcome: 'waiting' as 'waiting' | 'paid' | 'unreadable' | 'timeout',
  order: undefined as undefined | { owner?: { slug: string } },
}))
const showErrorToastMock = vi.hoisted(() => vi.fn())

vi.mock('@/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks')>()),
  useGetPointPaymentQr: () => previewState.current,
  usePayPointPaymentQr: () => payMock,
  useGetUserBalance: () => ({
    data: balanceState.points == null ? undefined : { result: { points: balanceState.points } },
    refetch: refetchBalance,
    isFetching: balanceState.isFetching,
  }),
}))

vi.mock('../use-point-qr-order-polling', () => ({
  usePointQrOrderPolling: () => ({ outcome: pollingState.outcome, order: pollingState.order }),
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

/** Giả lập quét QR mới từ menu avatar khi đang đứng trên trang, và hiện URL hiện tại. */
function PageHarness() {
  const location = useLocation()
  const navigate = useNavigate()
  return (
    <>
      <PointQrPayPage />
      <div data-testid="location">{location.pathname + location.search}</div>
      <button onClick={() => navigate('/point-qr-pay?qrData=0002NEW.POINT')}>scan-new-qr</button>
    </>
  )
}

function renderPage(search = '?qrData=0002ORDER.POINT') {
  const client = new QueryClient()
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/point-qr-pay${search}`]}>
        <Routes>
          <Route path="/point-qr-pay" element={<PageHarness />} />
          <Route path={ROUTE.CLIENT_PROFILE_COIN} element={<div>coin-page</div>} />
          <Route path={ROUTE.CLIENT_ORDER_HISTORY} element={<div>order-history</div>} />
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
    pollingState.order = undefined
    balanceState.points = 100000
    balanceState.isFetching = false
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

  it('màn xác nhận: tiêu đề, ví xu kèm số dư, cảnh báo lừa đảo và ghi chú điểm tích lũy', () => {
    renderPage()

    expect(screen.getByRole('heading', { name: 'pointQrPay.confirmTitle' })).toBeInTheDocument()
    expect(screen.getByText('pointQrPay.storeName')).toBeInTheDocument()
    expect(screen.getByText('pointQrPay.coinWallet')).toBeInTheDocument()
    expect(screen.getByText('pointQrPay.balance 100,000 pointQrPay.coinUnit')).toBeInTheDocument()
    expect(screen.getByText('pointQrPay.antiScamWarning')).toBeInTheDocument()
    expect(screen.getByText('pointQrPay.loyaltyNote')).toBeInTheDocument()
  })

  it('số dư sau khi trả âm → cảnh báo không đủ số dư và khoá nút thanh toán', () => {
    previewState.current = { data: { result: { ...QR, amount: 150000 } }, isPending: false, isError: false, error: null }
    renderPage()

    expect(screen.getByTestId('point-qr-remaining')).toHaveTextContent('-50,000')
    expect(screen.getByText('pointQrPay.insufficientWarning')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'pointQrPay.confirmPay' })).toBeDisabled()
  })

  it('đủ số dư → nút thanh toán bấm được, không có cảnh báo', () => {
    renderPage()
    expect(screen.queryByText('pointQrPay.insufficientWarning')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'pointQrPay.confirmPay' })).toBeEnabled()
  })

  it('nút quay lại → về trang Xu', async () => {
    renderPage()
    await userEvent.click(screen.getByRole('button', { name: 'pointQrPay.back' }))
    expect(screen.getByText('coin-page')).toBeInTheDocument()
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

  it('cả response trả tiền lẫn bước xem trước đều thiếu orderSlug → đi thẳng màn "đang xử lý", không treo màn hình', async () => {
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

    expect(screen.getByText('pointQrPay.processingNote')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'pointQrPay.viewOrder' })).not.toBeInTheDocument()
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['userBalance'] })
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['pointTransactions'] })
  })

  it('PAID và mình là chủ đơn → màn thành công có nút xem đơn, làm mới số dư và lịch sử xu', async () => {
    payMock.mutate.mockImplementation((_body, { onSuccess }) =>
      onSuccess({ result: { ...QR, status: PointPaymentQrStatus.COMPLETED, paidAt: '2026-09-19T03:00:00Z' } }),
    )
    pollingState.outcome = 'paid'
    pollingState.order = { owner: { slug: 'user-b' } }
    const client = renderPage()
    const invalidateSpy = vi.spyOn(client, 'invalidateQueries')

    await userEvent.click(screen.getByRole('button', { name: 'pointQrPay.confirmPay' }))

    expect(await screen.findByText('pointQrPay.successTitle')).toBeInTheDocument()
    expect(screen.getByTestId('point-qr-paid-amount')).toHaveTextContent('44,000')
    expect(screen.getByText('pointQrPay.ownOrderNote')).toBeInTheDocument()
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['userBalance'] })
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['pointTransactions'] })

    await userEvent.click(screen.getByRole('button', { name: 'pointQrPay.viewOrder' }))
    expect(screen.getByText('order-history')).toBeInTheDocument()
  })

  it('PAID nhưng đơn của người khác → màn trả hộ, không có nút xem đơn', async () => {
    payMock.mutate.mockImplementation((_body, { onSuccess }) => onSuccess({ result: QR }))
    pollingState.outcome = 'paid'
    pollingState.order = { owner: { slug: 'user-a' } }
    renderPage()

    await userEvent.click(screen.getByRole('button', { name: 'pointQrPay.confirmPay' }))

    expect(await screen.findByText('pointQrPay.paidForOtherNote')).toBeInTheDocument()
    expect(screen.getByText('pointQrPay.successTitle')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'pointQrPay.viewOrder' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'pointQrPay.viewCoinHistory' })).toBeInTheDocument()
  })

  it('không đọc được đơn (403/404 — trả hộ) → màn trả hộ, vẫn làm mới số dư và lịch sử xu', async () => {
    payMock.mutate.mockImplementation((_body, { onSuccess }) => onSuccess({ result: QR }))
    pollingState.outcome = 'unreadable'
    const client = renderPage()
    const invalidateSpy = vi.spyOn(client, 'invalidateQueries')

    await userEvent.click(screen.getByRole('button', { name: 'pointQrPay.confirmPay' }))

    expect(await screen.findByText('pointQrPay.paidForOtherNote')).toBeInTheDocument()
    expect(screen.getByText('order-a')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'pointQrPay.viewOrder' })).not.toBeInTheDocument()
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['userBalance'] })
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['pointTransactions'] })
  })

  it('quá 30s chưa xác nhận được đơn → màn "đang xử lý", không có nút xem đơn', async () => {
    payMock.mutate.mockImplementation((_body, { onSuccess }) => onSuccess({ result: QR }))
    pollingState.outcome = 'timeout'
    renderPage()

    await userEvent.click(screen.getByRole('button', { name: 'pointQrPay.confirmPay' }))

    expect(await screen.findByText('pointQrPay.processingTitle')).toBeInTheDocument()
    expect(screen.getByText('pointQrPay.processingNote')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'pointQrPay.viewOrder' })).not.toBeInTheDocument()
  })

  it('158205 không đủ số dư → ở lại màn xem trước, báo lỗi đúng mã và tải lại số dư', async () => {
    payMock.mutate.mockImplementation((_body, { onError }) => onError(axiosError(158205)))
    renderPage()

    await userEvent.click(screen.getByRole('button', { name: 'pointQrPay.confirmPay' }))

    expect(showErrorToastMock).toHaveBeenCalledWith(158205)
    expect(refetchBalance).toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'pointQrPay.confirmPay' })).toBeInTheDocument()
  })

  it.each([160206, 160207, 160208, 160209, 160213])('lỗi %i khi trả → màn lỗi đúng thông báo', async (code) => {
    payMock.mutate.mockImplementation((_body, { onError }) => onError(axiosError(code)))
    renderPage()

    await userEvent.click(screen.getByRole('button', { name: 'pointQrPay.confirmPay' }))

    expect(screen.getByTestId('point-qr-error')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'pointQrPay.rescan' })).toBeInTheDocument()

    const expectedKey = getErrorMessageKey(code)
    expect(expectedKey).toBeDefined()
    expect(screen.getByText(expectedKey!)).toBeInTheDocument()
  })

  it('số dư vừa đủ (còn lại 0) → vẫn trả được, không cảnh báo', () => {
    balanceState.points = QR.amount
    renderPage()

    expect(screen.getByTestId('point-qr-remaining')).toHaveTextContent('0')
    expect(screen.queryByText('pointQrPay.insufficientWarning')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'pointQrPay.confirmPay' })).toBeEnabled()
  })

  it('chưa lấy được số dư → ẩn dòng số dư, vẫn cho trả (BE tự kiểm tra)', () => {
    balanceState.points = undefined
    renderPage()

    expect(screen.queryByTestId('point-qr-remaining')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'pointQrPay.confirmPay' })).toBeEnabled()
  })

  it('mất mạng khi trả (không có mã lỗi) → báo chưa rõ kết quả, mời xem lịch sử xu, làm mới số dư', async () => {
    payMock.mutate.mockImplementation((_body, { onError }) => onError(new AxiosError('Network Error', 'ERR_NETWORK')))
    const client = renderPage()
    const invalidateSpy = vi.spyOn(client, 'invalidateQueries')

    await userEvent.click(screen.getByRole('button', { name: 'pointQrPay.confirmPay' }))

    expect(screen.getByText('pointQrPay.unknownPayResult')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'pointQrPay.rescan' })).toBeInTheDocument()
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['userBalance'] })
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['pointTransactions'] })

    await userEvent.click(screen.getByRole('button', { name: 'pointQrPay.viewCoinHistory' }))
    expect(screen.getByText('coin-page')).toBeInTheDocument()
  })

  it('trả xong → gỡ qrData khỏi URL, vẫn ở màn thành công (tải lại không mở lại QR đã trả)', async () => {
    payMock.mutate.mockImplementation((_body, { onSuccess }) => onSuccess({ result: QR }))
    pollingState.outcome = 'unreadable'
    renderPage()

    await userEvent.click(screen.getByRole('button', { name: 'pointQrPay.confirmPay' }))

    expect(await screen.findByTestId('point-qr-success')).toBeInTheDocument()
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/point-qr-pay$/)
  })

  it('màn thành công khi số dư đang tải lại → ẩn số dư cũ (đã sai sau khi trừ xu)', async () => {
    payMock.mutate.mockImplementation((_body, { onSuccess }) => onSuccess({ result: QR }))
    pollingState.outcome = 'unreadable'
    balanceState.isFetching = true
    renderPage()

    await userEvent.click(screen.getByRole('button', { name: 'pointQrPay.confirmPay' }))

    expect(await screen.findByTestId('point-qr-success')).toBeInTheDocument()
    expect(screen.queryByTestId('point-qr-balance-after')).not.toBeInTheDocument()
  })

  it('đang ở màn thành công mà quét QR mới từ menu → về màn xem trước của QR mới', async () => {
    payMock.mutate.mockImplementation((_body, { onSuccess }) => onSuccess({ result: QR }))
    pollingState.outcome = 'unreadable'
    renderPage()
    await userEvent.click(screen.getByRole('button', { name: 'pointQrPay.confirmPay' }))
    expect(await screen.findByTestId('point-qr-success')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'scan-new-qr' }))

    expect(screen.queryByTestId('point-qr-success')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'pointQrPay.confirmPay' })).toBeInTheDocument()
  })

  it('đang ở màn lỗi mà quét QR mới từ menu → xoá lỗi cũ, về màn xem trước', async () => {
    payMock.mutate.mockImplementation((_body, { onError }) => onError(axiosError(160208)))
    renderPage()
    await userEvent.click(screen.getByRole('button', { name: 'pointQrPay.confirmPay' }))
    expect(screen.getByTestId('point-qr-error')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'scan-new-qr' }))

    expect(screen.queryByTestId('point-qr-error')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'pointQrPay.confirmPay' })).toBeInTheDocument()
  })

  it('lỗi khi xem trước (160212) → màn lỗi', () => {
    previewState.current = { data: undefined, isPending: false, isError: true, error: axiosError(160212) }
    renderPage()
    expect(screen.getByTestId('point-qr-error')).toBeInTheDocument()
  })
})
