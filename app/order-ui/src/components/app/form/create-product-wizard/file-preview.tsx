import { useEffect, useState } from 'react'

import { cn } from '@/lib/utils'

interface IFilePreviewImageProps {
  file: File
  className?: string
}

// Tạo object URL một lần cho mỗi File khi mount, thu hồi khi bỏ ảnh / unmount
export default function FilePreviewImage({
  file,
  className,
}: IFilePreviewImageProps) {
  const [url, setUrl] = useState<string>()

  useEffect(() => {
    const objectUrl = URL.createObjectURL(file)
    setUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [file])

  if (!url)
    return <div className={cn('bg-muted', className)} aria-hidden="true" />
  return (
    <img
      src={url}
      alt={file.name}
      className={cn('bg-muted object-cover', className)}
    />
  )
}
