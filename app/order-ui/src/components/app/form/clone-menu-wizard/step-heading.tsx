import { ReactNode } from 'react'

interface ICloneStepHeadingProps {
  id: string
  title: string
  description?: ReactNode
  /** Ghi chú ngắn bên phải tiêu đề (vd. "Tối đa 31 ngày") */
  aside?: string
  /** id của phần tử mô tả thêm (vd. thông báo) */
  describedBy?: string
}

/** Đầu mỗi bước: câu hỏi + mô tả (cùng kiểu với bước Xác nhận). */
export function CloneStepHeading({
  id,
  title,
  description,
  aside,
  describedBy,
}: ICloneStepHeadingProps) {
  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
        {/* tabIndex -1: đổi bước thì đưa focus về đây (nút vừa bấm đã mất) */}
        <h3
          id={id}
          tabIndex={-1}
          aria-describedby={describedBy}
          className="text-base font-semibold outline-none"
        >
          {title}
        </h3>
        {aside && (
          <span className="text-[13px] text-muted-foreground sm:ml-auto">
            {aside}
          </span>
        )}
      </div>
      {description && (
        <p className="text-sm text-muted-foreground">{description}</p>
      )}
    </div>
  )
}
