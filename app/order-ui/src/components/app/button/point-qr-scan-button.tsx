import { useState } from 'react'
import { ScanLine } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui'
import { PointQrScannerDialog } from '@/components/app/dialog'
import { Role } from '@/constants'
import { useAuthStore, useUserStore } from '@/stores'
import { cn } from '@/lib'

interface PointQrScanButtonProps {
  className?: string
  /** mở máy quét ngay khi hiển thị (vd. "Quét lại" từ trang trả bằng QR) */
  autoOpen?: boolean
}

/** Nút quét QR xu ở trang Xu (TRE-481). Lối vào còn lại nằm trong menu avatar ở header. */
export default function PointQrScanButton({ className, autoOpen = false }: PointQrScanButtonProps) {
  const { t } = useTranslation('pointQrPay')
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  const userInfo = useUserStore((state) => state.userInfo)
  const [isOpen, setIsOpen] = useState(autoOpen)

  if (!isAuthenticated() || userInfo?.role?.name !== Role.CUSTOMER) return null

  return (
    <>
      <Button className={cn('w-full', className)} onClick={() => setIsOpen(true)}>
        <ScanLine className="w-4 h-4" />
        {t('pointQrPay.scanButton')}
      </Button>
      <PointQrScannerDialog isOpen={isOpen} onOpenChange={setIsOpen} />
    </>
  )
}
