import { useEffect, useState } from 'react'
import { Helmet } from 'react-helmet'
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import { INSUFFICIENT_BALANCE_ERROR, Role, ROUTE } from '@/constants'
import { useGetPointPaymentQr, useGetUserBalance, usePayPointPaymentQr } from '@/hooks'
import { useUserStore } from '@/stores'
import { getApiErrorCode, showErrorToast } from '@/utils'
import { PointQrErrorState, PointQrPreviewCard, PointQrStatusState } from './components'
import { usePointQrOrderPolling } from './use-point-qr-order-polling'

type Phase = 'preview' | 'confirming' | 'recorded'

/** Mã lỗi không xác định (lỗi mạng...) — vẫn phải vào màn lỗi. */
const UNKNOWN_ERROR = -1

export default function PointQrPayPage() {
  const { t } = useTranslation('pointQrPay')
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const userInfo = useUserStore((state) => state.userInfo)

  const qrData = searchParams.get('qrData')?.trim() ?? ''
  const isCustomer = userInfo?.role?.name === Role.CUSTOMER

  const [phase, setPhase] = useState<Phase>('preview')
  const [payErrorCode, setPayErrorCode] = useState<number | undefined>()
  const [paidOrderSlug, setPaidOrderSlug] = useState('')

  const preview = useGetPointPaymentQr(qrData, isCustomer)
  const { data: balanceData, refetch: refetchBalance } = useGetUserBalance(
    userInfo?.slug,
    isCustomer && !!userInfo?.slug,
  )
  const { mutate: pay, isPending: isPaying } = usePayPointPaymentQr()
  const { outcome } = usePointQrOrderPolling(paidOrderSlug, phase === 'confirming')

  useEffect(() => {
    if (phase !== 'confirming' || outcome === 'waiting') return
    // Xu đã trừ ở bước trả: làm mới số dư và lịch sử xu bất kể theo dõi đơn được hay không.
    queryClient.invalidateQueries({ queryKey: ['userBalance'] })
    queryClient.invalidateQueries({ queryKey: ['pointTransactions'] })
    if (outcome === 'paid') {
      navigate(`${ROUTE.CLIENT_ORDER_SUCCESS}/${paidOrderSlug}`, { replace: true })
    } else {
      setPhase('recorded')
    }
  }, [phase, outcome, paidOrderSlug, navigate, queryClient])

  const goRescan = () => navigate(ROUTE.CLIENT_PROFILE_COIN)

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
          if (orderSlug) {
            setPhase('confirming')
          } else {
            queryClient.invalidateQueries({ queryKey: ['userBalance'] })
            queryClient.invalidateQueries({ queryKey: ['pointTransactions'] })
            setPhase('recorded')
          }
        },
        onError: (error) => {
          const code = getApiErrorCode(error)
          if (code === INSUFFICIENT_BALANCE_ERROR) {
            showErrorToast(code)
            refetchBalance()
            return
          }
          setPayErrorCode(code ?? UNKNOWN_ERROR)
        },
      },
    )
  }

  if (!qrData) return <Navigate to={ROUTE.CLIENT_PROFILE_COIN} replace />

  const renderContent = () => {
    if (!isCustomer) return <PointQrErrorState messageKey="pointQrPay.customerOnly" />
    if (payErrorCode !== undefined) return <PointQrErrorState errorCode={payErrorCode} onRescan={goRescan} />
    if (phase === 'confirming') return <PointQrStatusState variant="confirming" />
    if (phase === 'recorded') return <PointQrStatusState variant="recorded" onBack={goRescan} />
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

  return (
    <div className="container py-6 max-w-md">
      <Helmet>
        <title>{t('pointQrPay.title')}</title>
      </Helmet>
      <h1 className="mb-4 text-xl font-semibold">{t('pointQrPay.title')}</h1>
      {renderContent()}
    </div>
  )
}
