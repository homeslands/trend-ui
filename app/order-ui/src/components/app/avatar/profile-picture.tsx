import type { ReactNode } from 'react'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Pencil } from 'lucide-react'

interface ProfilePictureProps {
  height: number
  width: number
  /** Không có ảnh → hiện `fallback` */
  src?: string
  /** Hiện khi không có ảnh hoặc ảnh lỗi (vd. chữ viết tắt tên) */
  fallback?: ReactNode
  onUpload: (file: File) => void
}

export default function ProfilePicture({
  height,
  width,
  src,
  fallback,
  onUpload,
}: ProfilePictureProps) {
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      onUpload(file)
    }
  }

  return (
    <div className="relative" style={{ height, width }}>
      <Avatar
        style={{ height, width }}
        className="relative overflow-hidden border group"
      >
        <AvatarImage
          className="transition-all duration-300 ease-in-out rounded-full cursor-pointer group-hover:brightness-75"
          src={src}
          alt="Profile Picture"
          height={height}
          width={width}
        />
        {fallback !== undefined && (
          <AvatarFallback className="bg-primary/10 font-semibold text-primary">
            {fallback}
          </AvatarFallback>
        )}
      </Avatar>

      <label
        htmlFor="profile-picture-upload"
        // nằm ở góc ngoài ảnh, nhỏ gọn — không đè chữ viết tắt
        className="absolute -bottom-1 -right-1 grid h-6 w-6 cursor-pointer place-items-center rounded-full bg-primary text-primary-foreground ring-2 ring-background"
      >
        <Pencil size={12} />
      </label>
      <input
        id="profile-picture-upload"
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        className="hidden"
      />
    </div>
  )
}
