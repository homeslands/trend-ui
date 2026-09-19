import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

import { ROUTE } from '@/constants'
import { isPointPaymentQrData } from '@/utils'
import VoucherQrScannerDialog, { type ScanRejection } from './voucher-qr-scanner-dialog'

interface PointQrScannerDialogProps {
  isOpen: boolean
  onOpenChange: (open: boolean) => void
}

/** Camera quét QR xu do thu ngân tạo; quét đúng thì chuyển sang trang xem trước/trả (TRE-481). */
export default function PointQrScannerDialog({ isOpen, onOpenChange }: PointQrScannerDialogProps) {
  const { t } = useTranslation('pointQrPay')
  const navigate = useNavigate()

  const handleScanned = (raw: string): ScanRejection | void => {
    if (!isPointPaymentQrData(raw)) {
      return { message: t('pointQrPay.notPointQr'), hint: t('pointQrPay.notPointQrHint'), permanent: false }
    }
    onOpenChange(false)
    navigate(`${ROUTE.CLIENT_POINT_QR_PAY}?qrData=${encodeURIComponent(raw.trim())}`)
  }

  return (
    <VoucherQrScannerDialog
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      onScanned={handleScanned}
      labels={{
        title: t('pointQrPay.scannerTitle'),
        hint: t('pointQrPay.scannerHint'),
        source: t('pointQrPay.scannerSource'),
        close: t('pointQrPay.scannerClose'),
      }}
    />
  )
}
