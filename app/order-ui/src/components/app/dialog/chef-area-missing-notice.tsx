import { useTranslation } from 'react-i18next'

interface IChefAreaMissingNoticeProps {
  /** Đóng dialog đang mở rồi chuyển sang trang khu bếp */
  onOpenChefArea: () => void
}

/**
 * Lỗi 113006 (món chưa được gắn khu bếp của chi nhánh) — cùng câu + link ở dialog
 * thêm / gỡ món theo thực đơn và dialog áp dụng cho thực đơn khác.
 */
export default function ChefAreaMissingNotice({
  onOpenChefArea,
}: IChefAreaMissingNoticeProps) {
  const { t } = useTranslation(['menu'])
  return (
    <>
      <span>{t('menu.productMenusChefAreaError')}</span>{' '}
      <button
        type="button"
        className="font-medium text-primary hover:underline"
        onClick={onOpenChefArea}
      >
        {t('menu.productMenusOpenChefArea')}
      </button>
    </>
  )
}
