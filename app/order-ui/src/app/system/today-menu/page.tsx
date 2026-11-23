import { useTranslation } from 'react-i18next'
import moment from 'moment'

import { useHasAuthorityState } from '@/hooks'
import { useUserStore } from '@/stores'
import { TODAY_MENU_AUTHORITY } from '@/constants/sidebar-permission'
import { MenuDetailSkeleton } from '@/app/system/menu-detail-management/components/menu-detail-skeleton'
import { MenuDetailView } from '@/app/system/menu-detail-management/menu-detail-view'

export default function TodayMenuPage() {
  const { t } = useTranslation(['menu'])
  const { userInfo } = useUserStore()
  const { hasAuthority, isLoading } = useHasAuthorityState(TODAY_MENU_AUTHORITY)

  if (isLoading) {
    return <MenuDetailSkeleton />
  }

  if (!hasAuthority) {
    return (
      <div className="flex justify-center items-center h-[calc(100vh-200px)]">
        <p className="text-gray-500">{t('menu.noTodayMenuPermission')}</p>
      </div>
    )
  }

  const branch = userInfo?.branch?.slug
  if (!branch) {
    return (
      <div className="flex justify-center items-center h-[calc(100vh-200px)]">
        <p className="text-gray-500">{t('menu.noTodayMenu')}</p>
      </div>
    )
  }

  return (
    <MenuDetailView
      query={{ date: moment().format('YYYY-MM-DD'), branch }}
      variant="today"
    />
  )
}
