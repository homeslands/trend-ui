import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { User } from 'lucide-react'

import { ProfilePicture } from '@/components/app/avatar'
import { getProfile } from '@/api'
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
      onSuccess: () => {
        showToast(t('toast.uploadProfilePictureSuccess', { ns: 'toast' }))
        // Bước 9.7 (6.14): response tải ảnh là hồ sơ của shared-user (không có
        // chi nhánh, vai trò của shared-user); store giữ hồ sơ của trend nên
        // đọc lại hồ sơ thay vì ghi response vào store.
        getProfile().then((profile) => {
          setUserInfo(profile.result)
        })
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
