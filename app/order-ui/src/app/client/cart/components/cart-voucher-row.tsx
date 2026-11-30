import { ChevronRight, TicketPercent } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { VoucherListSheet } from '@/components/app/sheet'
import { useOrderFlowStore } from '@/stores'

/** Dòng voucher đầu khung tổng tiền: bấm mở danh sách voucher; đã áp mã thì hiện mã đó. */
export default function CartVoucherRow() {
  const { t } = useTranslation('menu')
  const voucher = useOrderFlowStore((state) => state.orderingData?.voucher)

  return (
    <VoucherListSheet
      trigger={
        <button
          type="button"
          className="flex gap-3 items-center px-4 w-full text-left border-b transition-colors min-h-14 hover:bg-muted/40"
        >
          <TicketPercent className="w-5 h-5 shrink-0 text-primary" aria-hidden="true" />
          <span className="flex-1 py-2 min-w-0">
            <span className="block text-sm font-semibold truncate">
              {voucher?.code || t('menu.voucherRowTitle')}
            </span>
            <span className="block text-xs truncate text-muted-foreground">
              {voucher
                ? [t('menu.voucherApplied'), voucher.title].filter(Boolean).join(' · ')
                : t('menu.voucherRowHint')}
            </span>
          </span>
          <span className="flex items-center text-sm font-semibold shrink-0 text-primary">
            {voucher ? t('menu.voucherChange') : t('menu.voucherSelect')}
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </span>
        </button>
      }
    />
  )
}
