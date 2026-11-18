import { useMemo } from 'react'
import { NavLink } from 'react-router-dom'
import { ColumnDef } from '@tanstack/react-table'
import {
  MoreHorizontal,
  CreditCard,
  DownloadIcon,
  SquarePen,
  Loader2,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import moment from 'moment'

import {
  Button,
  DataTableColumnHeader,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui'
import { IOrder, OrderStatus, OrderTypeEnum } from '@/types'
import { PaymentMethod, paymentStatus, PrinterJobStatus, ROUTE } from '@/constants'
import { useExportOrderInvoice, useExportPayment, useGetAuthorityGroup, usePermissions, useReprintFailedInvoicePrinterJobs } from '@/hooks'
import {
  canCompleteOrder,
  formatCurrency,
  formatPhoneNumber,
  hasPermissionInBoth,
  isWalkInCustomer,
  loadDataToPrinter,
  showToast,
} from '@/utils'
import { OrderPrintStatusBadge, OrderStatusBadge } from '@/components/app/badge'
import { CallCustomerToGetOrderButton } from '@/components/app/button'
import { CompleteOrderDialog, CreateChefOrderDialog, OutlineCancelOrderDialog } from '@/components/app/dialog'
import { useUserStore } from '@/stores'

// Cột co theo nội dung; phần rộng còn lại dồn cho Khách hàng / Loại đơn / Thanh toán
const SHRINK_TO_CONTENT = 'w-px whitespace-nowrap'

export const useOrderHistoryColumns = (): ColumnDef<IOrder>[] => {
  const { t } = useTranslation(['menu'])
  const { t: tToast } = useTranslation(['toast'])
  const { t: tCommon } = useTranslation(['common'])
  const { userInfo } = useUserStore()
  const userPermissionCodes = usePermissions()
  const { data: authorityData } = useGetAuthorityGroup({})

  const authorityGroup = authorityData?.result ?? [];
  const authorityGroupCodes = Array.isArray(authorityGroup)
    ? authorityGroup.flatMap(group =>
      Array.isArray(group.authorities)
        ? group.authorities
          .filter(auth => auth != null && typeof auth.code !== 'undefined')
          .map(auth => auth.code)
        : []
    )
    : [];

  const isDeletePermissionValid = hasPermissionInBoth("DELETE_ORDER", authorityGroupCodes, userPermissionCodes);
  const { mutate: exportPayment } = useExportPayment()
  const { mutate: exportOrderInvoice } = useExportOrderInvoice()
  const { mutate: reprintOrderInvoice, isPending: isReprinting } = useReprintFailedInvoicePrinterJobs()

  // Giữ nguyên mảng cột giữa các lần render: `cell` là hàm mới thì TanStack Table coi là component
  // khác, gỡ cả ô ra tạo lại → menu "..." / hộp thoại đang mở trong ô bị đóng (vd. mỗi lần polling đơn)
  return useMemo((): ColumnDef<IOrder>[] => {
    const handleExportPayment = (slug: string) => {
      exportPayment(slug, {
        onSuccess: (data: Blob) => {
          showToast(tToast('toast.exportPaymentSuccess'))
          // Load data to print
          loadDataToPrinter(data)
        },
      })
    }

    const handleExportOrderInvoice = async (order: IOrder | undefined) => {
      exportOrderInvoice(order?.slug || '', {
        onSuccess: (data: Blob) => {
          showToast(tToast('toast.exportInvoiceSuccess'))
          // Load data to print
          loadDataToPrinter(data)
        },
      })
    }

    const handleReprintFailedOrderPrinterJobs = (order: IOrder) => {
      reprintOrderInvoice(order.slug, {
        onSuccess: () => {
          showToast(tToast('toast.reprintFailedOrderPrinterJobsSuccess'))
        }
      })
    }

    const getPaymentMethodLabel = (order: IOrder) => {
      switch (order.payment?.paymentMethod) {
        case PaymentMethod.CASH:
          return t('order.cash')
        case PaymentMethod.BANK_TRANSFER:
          return t('order.bankTransfer')
        case PaymentMethod.POINT:
          return t('order.point')
        case PaymentMethod.CREDIT_CARD:
          return t('order.creditCard')
        default:
          return ''
      }
    }

    const getOrderTypeLabel = (order: IOrder) => {
      if (order.type === OrderTypeEnum.AT_TABLE) {
        return `${t('order.at-table')} ${order.table?.name ?? ''}`.trim()
      }
      if (order.type === OrderTypeEnum.TAKE_OUT) return t('order.take-out')
      return t('order.delivery')
    }

    return [
      {
        accessorKey: 'orderStatus',
        meta: { className: SHRINK_TO_CONTENT },
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('order.status')} />
        ),
        cell: ({ row }) => (
          <OrderStatusBadge order={row.original} className="min-w-0 font-semibold whitespace-nowrap" />
        ),
      },
      {
        // Mã đơn + giờ tạo: nhân viên tìm đơn theo mã trước tiên
        accessorKey: 'orderReferenceNumber',
        meta: { className: SHRINK_TO_CONTENT },
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('order.orderColumn')} />
        ),
        cell: ({ row }) => {
          const order = row.original
          const createdAt = order.createdAt ? moment(order.createdAt) : null
          return (
            <div className="flex flex-col gap-0.5 whitespace-nowrap">
              <span className="text-sm font-semibold">
                {order.referenceNumber ? `#${order.referenceNumber}` : '—'}
              </span>
              {createdAt && (
                <span className="text-xs text-muted-foreground">
                  {createdAt.format(createdAt.isSame(moment(), 'day') ? 'HH:mm' : 'HH:mm DD/MM/YYYY')}
                </span>
              )}
            </div>
          )
        },
      },
      {
        accessorKey: 'owner',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('order.customer')} />
        ),
        cell: ({ row }) => {
          const owner = row.original.owner
          if (isWalkInCustomer(owner)) {
            return <span className="text-sm">{t('order.walkInCustomer')}</span>
          }
          const name = `${owner?.firstName ?? ''} ${owner?.lastName ?? ''}`.trim()
          return (
            <div className="flex flex-col gap-0.5 min-w-0">
              <span className="text-sm truncate">{name || '—'}</span>
              {owner?.phonenumber && (
                <span className="text-xs text-muted-foreground">{formatPhoneNumber(owner.phonenumber)}</span>
              )}
            </div>
          )
        },
      },
      {
        // Gộp "Tên bàn" + "Thời gian lấy hàng": đơn mang đi trước đây hiện "Mang đi" ở cả hai cột
        accessorKey: 'table',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('order.orderTypeColumn')} />
        ),
        cell: ({ row }) => {
          const order = row.original
          const pickupTime = order.timeLeftTakeOut
          const isTakeOut = order.type === OrderTypeEnum.TAKE_OUT
          return (
            <div className="flex flex-col gap-0.5 whitespace-nowrap">
              <span className="text-sm">{getOrderTypeLabel(order)}</span>
              {isTakeOut && pickupTime === 0 && (
                <span className="text-xs text-green-600">{t('menu.immediately')}</span>
              )}
              {isTakeOut && !!pickupTime && (
                <span className="text-xs text-destructive">
                  {`${t('menu.waiting')} ${pickupTime} ${t('menu.minutes')}`}
                </span>
              )}
            </div>
          )
        },
      },
      {
        // Gộp "Phương thức" + "Mã giao dịch": mã giao dịch chỉ có ở đơn thanh toán thẻ
        accessorKey: 'paymentMethod',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('order.paymentColumn')} />
        ),
        cell: ({ row }) => {
          const order = row.original
          const transactionId = order.payment?.paymentMethod === PaymentMethod.CREDIT_CARD
            ? order.payment?.transactionId
            : ''
          return (
            <div className="flex flex-col gap-0.5 min-w-0">
              <span className="text-sm">{getPaymentMethodLabel(order) || '—'}</span>
              {transactionId && (
                <span className="text-xs truncate text-muted-foreground">{transactionId}</span>
              )}
            </div>
          )
        },
      },
      {
        accessorKey: 'subtotal',
        meta: { className: SHRINK_TO_CONTENT },
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('order.subtotal')} className="justify-end" />
        ),
        cell: ({ row }) => (
          <div className="text-sm font-semibold text-right whitespace-nowrap tabular-nums">
            {formatCurrency(row.original.subtotal || 0)}
          </div>
        ),
      },
      {
        // Chỉ hiện trạng thái đáng chú ý nhất thay vì 4 dòng đếm luôn hiện cả số 0
        accessorKey: 'printerOrders',
        meta: { className: SHRINK_TO_CONTENT },
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('order.invoicePrintColumn')} />
        ),
        cell: ({ row }) => <OrderPrintStatusBadge jobs={row.original.printerInvoices} />,
      },
      {
        id: 'actions',
        meta: { className: SHRINK_TO_CONTENT },
        header: () => <div className="text-right">{tCommon('common.action')}</div>,
        cell: ({ row }) => {
          const order = row.original
          const failedJobs = order.printerInvoices?.filter(job => job.status === PrinterJobStatus.FAILED) || []
          return (
            // Chặn click lan lên dòng (mở sheet chi tiết), kể cả từ dialog/menu render qua portal
            <div className="flex gap-1.5 justify-end items-center" onClick={(e) => e.stopPropagation()}>
              {canCompleteOrder(order, userInfo?.role?.name) && (
                <CompleteOrderDialog order={order} />
              )}
              <CallCustomerToGetOrderButton
                orderSlug={order.slug}
                label={t('order.callCustomerToGetOrder')}
                iconOnly
              />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" className="p-0 w-9 h-9">
                    <span className="sr-only">{tCommon('common.action')}</span>
                    <MoreHorizontal className="w-4 h-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuLabel>
                    {tCommon('common.action')}
                  </DropdownMenuLabel>

                  {/* Export invoice */}
                  {order.status !== OrderStatus.PENDING && (
                    <Button
                      variant="ghost"
                      className="flex gap-1 justify-start px-2 w-full text-sm"
                      onClick={() => handleExportOrderInvoice(order)}
                    >
                      <DownloadIcon />
                      {t('order.exportInvoice')}
                    </Button>
                  )}

                  {/* Update payment */}
                  {order?.slug &&
                    order?.status === OrderStatus.PENDING &&
                    (!order?.payment?.statusCode ||
                      order?.payment.statusCode === paymentStatus.PENDING) && (
                      <NavLink
                        to={`${ROUTE.STAFF_ORDER_PAYMENT}?order=${order.slug}`}
                        className="flex justify-start items-center w-full"
                      >
                        <Button
                          variant="ghost"
                          className="flex gap-1 justify-start px-2 w-full text-sm"
                        >
                          <CreditCard className="icon" />
                          {t('order.updatePayment')}
                        </Button>
                      </NavLink>
                    )
                  }

                  {/* Update order */}
                  {order?.slug &&
                    order?.status === OrderStatus.PENDING &&
                    (!order?.payment || order?.payment?.statusCode === paymentStatus.PENDING) && (
                      <NavLink
                        to={`${ROUTE.STAFF_ORDER_MANAGEMENT}/${order.slug}/update`}
                        className="flex justify-start items-center w-full"
                      >
                        <Button
                          variant="ghost"
                          className="flex gap-1 justify-start px-2 w-full text-sm"
                        >
                          <SquarePen className="icon" />
                          {t('order.updateOrder')}
                        </Button>
                      </NavLink>
                    )
                  }

                  {/* Create chef order */}
                  {order.chefOrders.length === 0 && (
                    <CreateChefOrderDialog order={order} />
                  )}

                  {/* Export payment */}
                  {order?.payment?.slug && order?.payment?.paymentMethod === PaymentMethod.BANK_TRANSFER && order?.payment?.statusCode === paymentStatus.PENDING && (
                    <Button
                      onClick={() => handleExportPayment(order.payment!.slug)}
                      variant="ghost"
                      className="flex gap-1 justify-start px-2 w-full"
                    >
                      <DownloadIcon />
                      {t('order.exportPayment')}
                    </Button>
                  )}

                  {/* Cancel order */}
                  {isDeletePermissionValid &&
                    !(
                      order &&
                      (order.status === OrderStatus.PAID || order.status === OrderStatus.COMPLETED) &&
                      order.payment?.statusCode === paymentStatus.COMPLETED
                    ) && (
                      <OutlineCancelOrderDialog order={order} />
                    )}
                  {order.status !== OrderStatus.PENDING && failedJobs.length > 0 ? (
                    <Button
                      disabled={isReprinting}
                      variant="ghost"
                      className="flex justify-start px-2 w-full text-xs xl:text-sm"
                      onClick={() => handleReprintFailedOrderPrinterJobs(order)}
                    >
                      {isReprinting && <Loader2 className="mr-2 animate-spin" />}
                      <DownloadIcon />
                      {t('order.reprintFailedOrderJobs')}
                    </Button>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          )
        },
      },
    ]
  }, [t, tToast, tCommon, userInfo?.role?.name, isDeletePermissionValid, isReprinting, exportPayment, exportOrderInvoice, reprintOrderInvoice])
}
