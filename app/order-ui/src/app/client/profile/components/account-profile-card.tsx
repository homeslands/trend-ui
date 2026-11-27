import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { User } from 'lucide-react'

import { ProfilePicture } from '@/components/app/avatar'
import { publicFileURL } from '@/constants'
import { useUploadProfilePicture } from '@/hooks'
import { useUserStore } from '@/stores'
import { formatCustomerName, getNameInitials, showToast } from '@/utils'

/** Ảnh (bấm để đổi) + tên + SĐT; chưa có tên thì SĐT là dòng chính. `action` nằm bên phải. */
export function AccountProfileCard({ action }: { action?: ReactNode }) {
  const { t } = useTranslation(['profile', 'toast'])
  const { userInfo, setUserInfo } = useUserStore()
  const { mutate: uploadProfilePicture } = useUploadProfilePicture()
  const fullname = formatCustomerName(userInfo)

  const handleUpload = (file: File) => {
    uploadProfilePicture(file, {
      onSuccess: (data) => {
        showToast(t('toast.uploadProfilePictureSuccess', { ns: 'toast' }))
        setUserInfo(data.result)
      },
    })
  }

  return (
    <div className="flex items-center gap-3 p-4">
      <ProfilePicture
        height={56}
        width={56}
        src={userInfo?.image ? `${publicFileURL}/${userInfo.image}` : undefined}
        fallback={getNameInitials(userInfo) || <User className="h-6 w-6" />}
        onUpload={handleUpload}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="break-words font-semibold">{fullname || userInfo?.phonenumber}</span>
        {fullname && (
          <span className="text-sm tabular-nums text-muted-foreground">{userInfo?.phonenumber}</span>
        )}
      </div>
      {action}
    </div>
  )
}
