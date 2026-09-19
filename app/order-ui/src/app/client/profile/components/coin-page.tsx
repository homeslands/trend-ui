import { PointQrScanButton } from '@/components/app/button'
import { CustomerCoinTabsContent } from '@/components/app/tabscontent'

export default function CoinPage() {
  return (
    <div className="flex flex-col gap-4">
      <PointQrScanButton variant="full" />
      <CustomerCoinTabsContent />
    </div>
  )
}
