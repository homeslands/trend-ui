import { useState } from 'react'
import { ScanLine } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui'
import { VoucherQrScannerDialog } from '@/components/app/dialog'
import type { ScanRejection } from '@/components/app/dialog/voucher-qr-scanner-dialog'
import { Role, ROUTE } from '@/constants'
import { useAuthStore, useUserStore } from '@/stores'
import { cn } from '@/lib'
import { isPointPaymentQrData } from '@/utils'

interface PointQrScanButtonProps {
  /** `icon`: nút nhỏ trên header. `full`: nút có chữ ở trang Xu. */
  variant?: 'icon' | 'full'
  className?: string
}

/** Mở camera quét QR xu do thu ngân tạo, rồi chuyển sang trang xem trước/trả (TRE-481). */
export default function PointQrScanButton({ variant = 'icon', className }: PointQrScanButtonProps) {
  const { t } = useTranslation('pointQrPay')
  const navigate = useNavigate()
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  const userInfo = useUserStore((state) => state.userInfo)
  const [isOpen, setIsOpen] = useState(false)

  if (!isAuthenticated() || userInfo?.role?.name !== Role.CUSTOMER) return null

  const handleScanned = (raw: string): ScanRejection | void => {
    if (!isPointPaymentQrData(raw)) {
      return { message: t('pointQrPay.notPointQr'), hint: t('pointQrPay.notPointQrHint'), permanent: false }
    }
    setIsOpen(false)
    navigate(`${ROUTE.CLIENT_POINT_QR_PAY}?qrData=${encodeURIComponent(raw.trim())}`)
  }

  return (
    <>
      {variant === 'icon' ? (
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('pointQrPay.scanButton')}
          className={cn('text-muted-foreground hover:bg-primary/10 hover:text-primary', className)}
          onClick={() => setIsOpen(true)}
        >
          <ScanLine />
        </Button>
      ) : (
        <Button className={cn('w-full', className)} onClick={() => setIsOpen(true)}>
          <ScanLine className="w-4 h-4" />
          {t('pointQrPay.scanButton')}
        </Button>
      )}
      <VoucherQrScannerDialog
        isOpen={isOpen}
        onOpenChange={setIsOpen}
        onScanned={handleScanned}
        labels={{
          title: t('pointQrPay.scannerTitle'),
          hint: t('pointQrPay.scannerHint'),
          source: t('pointQrPay.scannerSource'),
          close: t('pointQrPay.scannerClose'),
        }}
      />
    </>
  )
}
