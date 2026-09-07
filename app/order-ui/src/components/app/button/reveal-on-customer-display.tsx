import { Eye } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui'
import { useCustomerDisplaySignalStore, REVEAL_DURATION_MS } from '@/stores'
import { showToast } from '@/utils'

/**
 * Màn hình phụ che SĐT và rút gọn địa chỉ ở MỌI bước vì nó quay ra quầy và người xếp
 * hàng phía sau đọc được. Che và soát loại trừ nhau trên cùng một màn hình cùng một lúc,
 * nên lối ra là tách theo thời gian: nút này hé đúng một nhịp ngắn rồi màn phụ tự che lại.
 *
 * Nút phải có mặt ở CẢ BA màn thu ngân (đặt món, thanh toán, cập nhật đơn). Thiếu ở màn
 * nào thì ở màn đó khách không còn cách nào soát lại số nhà và số điện thoại của mình —
 * mà gõ sai hai thứ đó là lỗi hỏng đơn giao hay gặp nhất (TRE-478).
 */
export default function RevealOnCustomerDisplayButton() {
  const { t } = useTranslation(['menu'])
  const { t: tToast } = useTranslation('toast')
  const { reveal } = useCustomerDisplaySignalStore()

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={() => {
        reveal()
        showToast(
          tToast('toast.revealedOnCustomerDisplay', {
            seconds: REVEAL_DURATION_MS / 1000,
          }),
        )
      }}
    >
      <Eye className="mr-1.5 w-4 h-4" />
      {t('order.revealOnCustomerDisplay')}
    </Button>
  )
}
