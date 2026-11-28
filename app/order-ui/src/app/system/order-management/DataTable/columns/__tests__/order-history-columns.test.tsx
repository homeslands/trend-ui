import { useState } from 'react'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { flexRender, getCoreRowModel, useReactTable } from '@tanstack/react-table'
import { describe, it, expect, vi } from 'vitest'

// `t` thật của react-i18next giữ nguyên giữa các lần render — bản giả cũng phải vậy
const t = (key: string) => key
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t }),
}))

// Các phần gọi API / mở dialog nặng: thay bằng bản giả, chỉ kiểm tra menu thao tác
vi.mock('@/components/app/dialog', () => ({
  CompleteOrderDialog: () => null,
  CreateChefOrderDialog: () => null,
  OutlineCancelOrderDialog: () => null,
}))
vi.mock('@/components/app/button', () => ({
  CallCustomerToGetOrderButton: () => null,
}))
const mutation = { mutate: vi.fn(), isPending: false }
const authorityGroup = { data: { result: [] } }
vi.mock('@/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks')>()),
  useGetAuthorityGroup: () => authorityGroup,
  // Bản tách: quyền đọc từ GET {trend}/auth/scope (usePermissions), không từ userInfo.role
  usePermissions: () => [],
  useExportPayment: () => mutation,
  useExportOrderInvoice: () => mutation,
  useReprintFailedInvoicePrinterJobs: () => mutation,
}))

import { IOrder, OrderStatus } from '@/types'
import { useOrderHistoryColumns } from '../order-history-columns'

const order = {
  slug: 'order-1',
  status: OrderStatus.PAID,
  chefOrders: [],
  printerInvoices: [],
} as unknown as IOrder

let rerenderPage!: () => void

// Giống trang Quản lý đơn hàng: gọi hook cột ngay trong lúc render, chỉ dựng cột thao tác
function OrderTable() {
  const [, setTick] = useState(0)
  rerenderPage = () => setTick((n) => n + 1)
  const columns = useOrderHistoryColumns()
  const table = useReactTable({
    data: [order],
    columns: columns.filter((column) => column.id === 'actions'),
    getCoreRowModel: getCoreRowModel(),
  })
  return (
    <div>
      {table.getRowModel().rows.flatMap((row) =>
        row.getVisibleCells().map((cell) => (
          <div key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</div>
        )),
      )}
    </div>
  )
}

describe('useOrderHistoryColumns', () => {
  it('menu thao tác vẫn mở khi trang render lại (vd. polling danh sách đơn)', async () => {
    render(
      <MemoryRouter>
        <OrderTable />
      </MemoryRouter>,
    )

    await userEvent.click(screen.getByRole('button', { name: 'common.action' }))
    expect(screen.getByText('order.exportInvoice')).toBeInTheDocument()

    act(() => rerenderPage())

    expect(screen.getByText('order.exportInvoice')).toBeInTheDocument()
  })
})
