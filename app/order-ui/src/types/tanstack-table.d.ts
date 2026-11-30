import '@tanstack/react-table'
import type { RowData } from '@tanstack/react-table'

declare module '@tanstack/react-table' {
  // Cho phép từng cột tự đặt class cho <th>/<td> (ví dụ `w-px whitespace-nowrap`
  // để cột co theo nội dung). DataTable đọc `columnDef.meta.className`.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData extends RowData, TValue> {
    className?: string
  }
}
