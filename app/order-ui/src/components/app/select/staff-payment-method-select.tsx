import type { ReactNode } from 'react'
import { CircleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { StaffPaymentMethodRadioGroup } from '@/components/app/radio'
import { Label } from '@/components/ui'
import { formatCurrency } from '@/utils'
import { PaymentMethod, PointPaymentType } from '@/constants'
import { IOrder } from '@/types'

interface PaymentMethodSelectProps {
  order?: IOrder
  paymentMethod: PaymentMethod[]
  defaultMethod: PaymentMethod | null
  disabledMethods: PaymentMethod[]
  disabledReasons?: Record<PaymentMethod, string>
  qrCode?: string
  total?: number
  onSubmit?: (
    paymentMethod: PaymentMethod,
    transactionId?: string,
    qrToken?: string,
    pointPaymentType?: PointPaymentType,
  ) => void
  initialQrToken?: string
  pointPaymentType?: PointPaymentType
  /**
   * Nội dung cột phải cho phương thức đang chọn (vd. ô tiền khách đưa khi trả tiền mặt).
   * Được ưu tiên hơn mã QR: `qrCode` có thể vẫn còn từ lần tạo QR trước dù đã đổi phương thức.
   */
  sidePanel?: ReactNode
  /** Loại QR trang đã quyết định hiện (`resolveStaffQrDisplay`). `null` = không hiện. */
  qrVariant?: 'bank-transfer' | 'point' | null
}

export default function StaffPaymentMethodSelect({
  order,
  defaultMethod,
  disabledMethods,
  disabledReasons,
  qrCode,
  total,
  onSubmit,
  initialQrToken,
  pointPaymentType,
  sidePanel,
  qrVariant,
}: PaymentMethodSelectProps) {
  const { t } = useTranslation('menu')
  const showQr = !!qrCode && !!qrVariant

  // Một phần trong khung thanh toán liền ở cột phải (~26rem) của trang thanh toán nhân viên:
  // không viền riêng; QR / ô tiền khách đưa xếp xuống dưới các ô phương thức.
  // Không hiện câu lưu ý "vui lòng đến quầy" — đó là lời dặn cho khách, không phải nhân viên.
  return (
    <div className="flex flex-col w-full">
      <div className="px-5 pt-4 pb-1">
        <Label className="text-sm font-semibold">{t('paymentMethod.title')}</Label>
      </div>
      <div className="grid grid-cols-1">
        <div className="flex flex-col col-span-1">
          <div className="px-5 py-3">
            <StaffPaymentMethodRadioGroup
              order={order}
              defaultValue={defaultMethod}
              disabledMethods={disabledMethods}
              disabledReasons={disabledReasons}
              onSubmit={onSubmit}
              initialQrToken={initialQrToken}
              pointPaymentType={pointPaymentType}
            />
          </div>
          <div className="flex gap-1 items-center px-5 pb-4 text-xs text-muted-foreground">
            <CircleAlert size={12} className="text-blue-500" />
            {t('paymentMethod.bankTransferProcessing')}
          </div>
        </div>
        {sidePanel ? (
          <div className="col-span-1 px-5 py-4 border-t">
            {sidePanel}
          </div>
        ) : (
          showQr && (
            // QR bên trái, số tiền + hướng dẫn bên phải — gọn ngang, không để QR trôi giữa
            // khoảng trống. Các nút Tải / Xuất / In QR nằm ngay dưới (ở trang thanh toán).
            <div className="col-span-1 px-5 pb-4">
              <div className="flex gap-4 items-center p-3 rounded-lg border bg-muted/30">
                <img src={qrCode} alt="QR Code" className="w-32 h-32 bg-white rounded-md shrink-0" />
                <div className="flex flex-col gap-1.5 min-w-0">
                  <span className="text-xs text-muted-foreground">
                    {qrVariant === 'point' ? t('paymentMethod.pointQrTotal') : t('paymentMethod.total')}
                  </span>
                  <span className="text-xl font-bold tabular-nums">
                    {qrVariant === 'point' ? formatCurrency(total || 0, '') : formatCurrency(total || 0)}
                  </span>
                  <span className="flex gap-1 items-start text-xs text-muted-foreground">
                    <CircleAlert size={12} className="mt-0.5 text-blue-500 shrink-0" />
                    {qrVariant === 'point' ? t('paymentMethod.pointQrScanHint') : t('paymentMethod.paymentNote')}
                  </span>
                </div>
              </div>
            </div>
          )
        )}
      </div>
    </div>
  )
}
