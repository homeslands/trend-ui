import { useCallback, useEffect, useState } from 'react'
import { Helmet } from 'react-helmet'
import { ChevronLeft } from 'lucide-react'
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import { INSUFFICIENT_BALANCE_ERROR, Role, ROUTE } from '@/constants'
import { useGetMyBalance, useGetPointPaymentQr, usePayPointPaymentQr } from '@/hooks'
import { useUserStore } from '@/stores'
import { Button } from '@/components/ui'
import { IPointPaymentQr } from '@/types'
import { getApiErrorCode, showErrorToast } from '@/utils'
import {
  PointQrErrorState,
  PointQrPreviewCard,
  PointQrStatusState,
  PointQrSuccessCard,
  type PointQrSuccessKind,
} from './components'
import { usePointQrOrderPolling } from './use-point-qr-order-polling'

type Phase = 'preview' | 'confirming' | 'done'

/** Mã lỗi không xác định (lỗi mạng...) — vẫn phải vào màn lỗi. */
const UNKNOWN_ERROR = -1
/** Lỗi không mã ở bước TRẢ: không biết xu đã bị trừ hay chưa. */
const UNKNOWN_PAY_RESULT = -2

export default function PointQrPayPage() {
  const { t } = useTranslation('pointQrPay')
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const userInfo = useUserStore((state) => state.userInfo)

  const urlQrData = searchParams.get('qrData')?.trim() ?? ''
  const isCustomer = userInfo?.role?.name === Role.CUSTOMER

  const [qrData, setQrData] = useState(urlQrData)
  const [phase, setPhase] = useState<Phase>('preview')
  const [payErrorCode, setPayErrorCode] = useState<number | undefined>()
  const [paidOrderSlug, setPaidOrderSlug] = useState('')
  const [paidQr, setPaidQr] = useState<IPointPaymentQr | undefined>()
  const [successKind, setSuccessKind] = useState<PointQrSuccessKind>('processing')

  // Menu avatar quét được ngay trên trang này: đổi `qrData` trên URL KHÔNG mount lại trang,
  // nên phải tự xoá kết quả/lỗi của QR trước. URL rỗng (bị gỡ sau khi trả xong) thì giữ nguyên.
  if (urlQrData && urlQrData !== qrData) {
    setQrData(urlQrData)
    setPhase('preview')
    setPayErrorCode(undefined)
    setPaidOrderSlug('')
    setPaidQr(undefined)
  }

  const preview = useGetPointPaymentQr(qrData, isCustomer)
  const {
    data: balanceData,
    refetch: refetchBalance,
    isFetching: isFetchingBalance,
  } = useGetMyBalance(isCustomer && !!userInfo?.slug)
  const { mutate: pay, isPending: isPaying } = usePayPointPaymentQr()
  const { outcome, order } = usePointQrOrderPolling(paidOrderSlug, phase === 'confirming')

  /** Xu đã trừ ở bước trả: làm mới số dư và lịch sử xu bất kể theo dõi đơn được hay không. */
  const finishPayment = useCallback(
    (kind: PointQrSuccessKind) => {
      queryClient.invalidateQueries({ queryKey: ['userBalance'] })
      queryClient.invalidateQueries({ queryKey: ['pointTransactions'] })
      setSuccessKind(kind)
      setPhase('done')
      // Gỡ qrData khỏi URL (thay entry lịch sử): tải lại hay bấm Back không mở lại màn xem
      // trước của QR vừa trả — màn đó chỉ báo "QR đã được thanh toán", làm người trả hoang mang.
      navigate(ROUTE.CLIENT_POINT_QR_PAY, { replace: true })
    },
    [queryClient, navigate],
  )

  useEffect(() => {
    if (phase !== 'confirming' || outcome === 'waiting') return
    // Không dùng trang order-success chung: nó ghi "đặt hàng thành công" và "Xem chi tiết"
    // mở lịch sử đơn của người đang đăng nhập — sai khi khách trả hộ đơn của người khác.
    if (outcome === 'paid') {
      finishPayment(order?.owner?.slug === userInfo?.slug ? 'own-order' : 'paid-for-other')
    } else if (outcome === 'unreadable') {
      finishPayment('paid-for-other')
    } else {
      finishPayment('processing')
    }
  }, [phase, outcome, order, userInfo?.slug, finishPayment])

  // quay về trang Xu và mở máy quét ngay
  const goRescan = () => navigate(`${ROUTE.CLIENT_PROFILE_COIN}?scan=1`)

  const handlePay = () => {
    if (isPaying) return
    setPayErrorCode(undefined)
    pay(
      { qrData },
      {
        onSuccess: (response) => {
          // BE thường trả `orderSlug` ngay trong response trả tiền; phòng khi nó rỗng, tự cứu
          // bằng slug đã có từ bước xem trước (cùng một QR nên cùng một đơn). Không polling
          // được (thiếu slug) không phải lỗi — khoản xu đã trừ xong — nên đi thẳng tới màn "đã
          // ghi nhận" thay vì treo ở "đang xác nhận" mãi mãi.
          const orderSlug = response.result?.orderSlug || preview.data?.result?.orderSlug || ''
          setPaidOrderSlug(orderSlug)
          setPaidQr({ ...preview.data?.result, ...response.result, orderSlug } as IPointPaymentQr)
          if (orderSlug) {
            setPhase('confirming')
          } else {
            finishPayment('processing')
          }
        },
        onError: (error) => {
          const code = getApiErrorCode(error)
          if (code === INSUFFICIENT_BALANCE_ERROR) {
            showErrorToast(code)
            refetchBalance()
            return
          }
          // Không có mã nghiệp vụ (mất mạng, timeout, 5xx): BE có thể đã trừ xu rồi mới rớt
          // response — màn lỗi phải nhắc kiểm tra lịch sử xu trước khi quét trả lại.
          setPayErrorCode(code ?? UNKNOWN_PAY_RESULT)
          if (code == null) {
            queryClient.invalidateQueries({ queryKey: ['userBalance'] })
            queryClient.invalidateQueries({ queryKey: ['pointTransactions'] })
          }
        },
      },
    )
  }

  if (!qrData) return <Navigate to={ROUTE.CLIENT_PROFILE_COIN} replace />

  const goCoinHistory = () => navigate(ROUTE.CLIENT_PROFILE_COIN)

  const renderContent = () => {
    if (!isCustomer) return <PointQrErrorState messageKey="pointQrPay.customerOnly" />
    if (payErrorCode === UNKNOWN_PAY_RESULT) {
      return (
        <PointQrErrorState
          messageKey="pointQrPay.unknownPayResult"
          onRescan={goRescan}
          onViewCoinHistory={goCoinHistory}
        />
      )
    }
    if (payErrorCode !== undefined) return <PointQrErrorState errorCode={payErrorCode} onRescan={goRescan} />
    if (phase === 'confirming') return <PointQrStatusState variant="confirming" />
    if (phase === 'done' && paidQr) {
      return (
        <PointQrSuccessCard
          kind={successKind}
          qr={paidQr}
          // Đang tải lại sau khi trừ xu thì số cũ là số SAI — thà ẩn dòng số dư
          balance={isFetchingBalance ? undefined : balanceData?.result?.points}
          onViewOrder={() => navigate(`${ROUTE.CLIENT_ORDER_HISTORY}?order=${paidOrderSlug}`)}
          onViewCoinHistory={goCoinHistory}
          onBackToMenu={() => navigate(ROUTE.CLIENT_MENU)}
        />
      )
    }
    if (preview.isError) {
      return <PointQrErrorState errorCode={getApiErrorCode(preview.error) ?? UNKNOWN_ERROR} onRescan={goRescan} />
    }
    if (preview.isPending || !preview.data?.result) return <PointQrStatusState variant="loading" />
    return (
      <PointQrPreviewCard
        qr={preview.data.result}
        balance={balanceData?.result?.points}
        isPaying={isPaying}
        onPay={handlePay}
        onRescan={goRescan}
      />
    )
  }

  const title = phase === 'preview' ? t('pointQrPay.confirmTitle') : t('pointQrPay.title')

  return (
    <div className="container flex flex-col py-4 max-w-md min-h-[calc(100dvh-8rem)]">
      <Helmet>
        <title>{title}</title>
      </Helmet>
      <div className="grid grid-cols-[2.75rem_1fr_2.75rem] items-center mb-4">
        {/* Đang xác nhận thì không cho rời trang: xu đã trừ, cần chờ kết quả */}
        {phase !== 'confirming' && (
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('pointQrPay.back')}
            className="w-11 h-11 rounded-full shadow-sm bg-background"
            onClick={goRescan}
          >
            <ChevronLeft className="w-5 h-5" />
          </Button>
        )}
        <h1 className="col-start-2 text-lg font-semibold text-center">{title}</h1>
      </div>
      {renderContent()}
    </div>
  )
}
