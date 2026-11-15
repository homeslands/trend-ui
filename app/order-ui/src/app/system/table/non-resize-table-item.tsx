import { ITable } from '@/types'
import { TableStatus } from '@/constants'

interface TableItemProps {
  table: ITable
  isSelected?: boolean
  defaultValue?: string
  onClick?: (e: React.MouseEvent) => void
  containerBounds?: DOMRect
}

export default function NonResizableTableItem({
  table,
  isSelected,
  defaultValue,
  onClick,
}: TableItemProps) {
  const getStatusColor = () => {
    switch (table.status) {
      case TableStatus.AVAILABLE:
        return 'bg-muted-foreground/10'
      case TableStatus.RESERVED:
        return 'bg-yellow-500'
      default:
        return 'border-gray-500'
    }
  }

  return (
    <div
      className="mt-4"
      onClick={onClick}
    >
      <div
        className={`rounded-md bg-transparent p-1 transition-all duration-200 ${isSelected || defaultValue === table.slug
          ? 'z-10 scale-110 border-primary bg-primary/10 ring-2 ring-green-500'
          : 'bg-background hover:scale-105 hover:ring-2 hover:ring-primary/50'
          } `}
      >
        {/* Bàn vuông 4 ghế: ghế trái/phải cạnh mặt bàn, ghế trên/dưới trong cột giữa */}
        <div className="flex gap-2 justify-center items-center">
          <div className={`w-2 h-8 sm:h-12 rounded-full ${getStatusColor()}`} />
          <div className="flex flex-col gap-2 items-center">
            <div className={`w-2/3 h-2 rounded-full ${getStatusColor()}`} />
            <div
              className={`flex justify-center items-center rounded-md cursor-pointer w-12 h-12 sm:w-20 sm:h-20 ${getStatusColor()}`}
            >
              {/* Số bàn ngay trên mặt bàn: chữ trắng trên bàn đã đặt (nền vàng), chữ đậm trên
                  bàn trống (nền xám nhạt, chữ trắng sẽ chìm). Tên dài (vd "VIP 1") thì cắt bớt. */}
              <span
                className={`px-1 max-w-full text-sm font-bold truncate sm:text-lg ${table.status === TableStatus.RESERVED ? 'text-white' : 'text-foreground'}`}
              >
                {table.name}
              </span>
            </div>
            <div className={`w-2/3 h-2 rounded-full ${getStatusColor()}`} />
          </div>
          <div className={`w-2 h-8 sm:h-12 rounded-full ${getStatusColor()}`} />
        </div>
      </div>
    </div>
  )
}
