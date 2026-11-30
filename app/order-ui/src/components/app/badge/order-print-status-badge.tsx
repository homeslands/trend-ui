import { Check, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { PrinterJobStatus } from '@/constants'
import { IOrderPrinterInvoices } from '@/types'

interface IOrderPrintStatusBadgeProps {
  jobs: IOrderPrinterInvoices[] | undefined
  // Chữ khi đơn chưa có lệnh in nào (bảng: "—", sheet: "Chưa in")
  emptyLabel?: string
}

/**
 * Tóm tắt các lệnh in hóa đơn của một đơn thành MỘT trạng thái, theo thứ tự ưu tiên:
 * lỗi in → đang in → chờ in → đã in hết → chưa có lệnh in.
 * Thay cho 4 dòng đếm luôn hiện cả số 0 ở bảng danh sách đơn.
 */
export default function OrderPrintStatusBadge({ jobs = [], emptyLabel = '—' }: IOrderPrintStatusBadgeProps) {
  const { t } = useTranslation(['menu'])

  const count = (status: PrinterJobStatus) =>
    jobs.filter((job) => job.status === status).length
  const failed = count(PrinterJobStatus.FAILED)
  const printing = count(PrinterJobStatus.PRINTING)
  const pending = count(PrinterJobStatus.PENDING)

  const badgeClassName =
    'inline-flex gap-1 items-center px-2.5 py-0.5 text-xs font-semibold text-white whitespace-nowrap rounded-full'

  if (failed > 0) {
    return (
      <span className={`${badgeClassName} bg-red-500`}>
        <TriangleAlert className="w-3.5 h-3.5" />
        {t('order.printFailedCount', { n: failed })}
      </span>
    )
  }
  if (printing > 0) {
    return (
      <span className={`${badgeClassName} bg-blue-500`}>
        {t('order.printingCount', { n: printing })}
      </span>
    )
  }
  if (pending > 0) {
    return (
      <span className={`${badgeClassName} bg-gray-500`}>
        {t('order.printPendingCount', { n: pending })}
      </span>
    )
  }
  if (jobs.length > 0) {
    return (
      <span className="inline-flex gap-1 items-center text-xs font-medium text-green-700 whitespace-nowrap">
        <Check className="w-4 h-4" />
        {t('order.printed')}
      </span>
    )
  }
  return <span className="text-sm text-muted-foreground">{emptyLabel}</span>
}
