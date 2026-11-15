import { useEffect, type ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import moment from 'moment'
import { useTranslation } from 'react-i18next'
import { ChevronRight, Copy, CreditCard, DownloadIcon, Loader2, NotebookPen, SquarePen } from 'lucide-react'

import {
  useExportOrderInvoice,
  useOrderBySlug,
  useReprintFailedInvoicePrinterJobs,
} from '@/hooks'
import { IOrder, OrderStatus, OrderTypeEnum } from '@/types'
import {
  Button,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui'
import {
  calculateOrderItemDisplay,
  calculatePlacedOrderTotals,
  canCompleteOrder,
  capitalizeFirstLetter,
  formatCurrency,
  formatPhoneNumber,
  isWalkInCustomer,
  loadDataToPrinter,
  showToast,
} from '@/utils'
import { OrderPrintStatusBadge, OrderStatusBadge, PaymentStatusBadge } from '../badge'
import CallCustomerToGetOrderButton from '../button/call-customer-to-get-order-button'
import CompleteOrderDialog from '../dialog/complete-order-dialog'
import { PointPaymentPayer } from '../payment'
import { PaymentMethod, paymentStatus, PrinterJobStatus, ROUTE, VOUCHER_TYPE } from '@/constants'
import { useUserStore } from '@/stores'

interface IOrderHistoryDetailSheetProps {
  order: IOrder | null
  isOpen: boolean
  onClose: () => void
}

interface IInfoRowProps {
  label: string
  children: ReactNode
}

// Một dòng nhãn – giá trị: nhãn cột trái, giá trị cột phải
function InfoRow({ label, children }: IInfoRowProps) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="flex flex-col gap-0.5 min-w-0">{children}</dd>
    </>
  )
}

interface ITotalRowProps {
  label: string
  value: string
  className?: string
}

function TotalRow({ label, value, className }: ITotalRowProps) {
  return (
    <div className={`flex gap-4 justify-between ${className ?? 'text-muted-foreground'}`}>
      <span>{label}</span>
      <span className="whitespace-nowrap">{value}</span>
    </div>
  )
}

export default function OrderHistoryDetailSheet({
  order,
  isOpen,
  onClose,
}: IOrderHistoryDetailSheetProps) {
  const { t: tCommon } = useTranslation(['common'])
  const { t } = useTranslation(['menu'])
  const { t: tToast } = useTranslation('toast')
  const { userInfo } = useUserStore()
  const { mutate: exportOrderInvoice, isPending: isExporting } = useExportOrderInvoice()
  const { mutate: reprintOrderInvoice, isPending: isReprinting } = useReprintFailedInvoicePrinterJobs()

  const { data, isLoading, refetch } = useOrderBySlug(order?.slug as string)
  const orderDetail = data?.result

  const orderItems = orderDetail?.orderItems || []
  const voucher = orderDetail?.voucher || null
  const deliveryFee = orderDetail?.deliveryFee || 0
  const accumulatedPointsToUse = orderDetail?.accumulatedPointsToUse || 0

  const hasCustomPriceItems = orderItems.some((i) => i.variant?.product?.isCustomPrice)
  const customPriceTotal = hasCustomPriceItems
    ? orderItems.reduce((sum, i) => sum + (i.customPrice ?? 0) * i.quantity, 0)
    : 0

  const displayItems = calculateOrderItemDisplay(orderItems, voucher)
  const cartTotals = calculatePlacedOrderTotals(displayItems, voucher, deliveryFee, accumulatedPointsToUse)

  // Làm mới chi tiết đơn mỗi 3 giây khi sheet đang mở
  useEffect(() => {
    if (!orderDetail) return
    const interval = setInterval(async () => {
      try {
        await refetch()
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
      } catch (error) {
        /* empty */
      }
    }, 3000)

    return () => clearInterval(interval)
  }, [orderDetail, refetch])

  const handleExportOrderInvoice = (slug: string) => {
    exportOrderInvoice(slug, {
      onSuccess: (data: Blob) => {
        showToast(tToast('toast.exportInvoiceSuccess'))
        loadDataToPrinter(data)
      },
    })
  }

  const handleReprint = (slug: string) => {
    reprintOrderInvoice(slug, {
      onSuccess: () => {
        showToast(tToast('toast.reprintFailedOrderPrinterJobsSuccess'))
        refetch()
      },
    })
  }

  const handleCopy = async (text: string, successToastKey: string) => {
    try {
      await navigator.clipboard.writeText(text)
      showToast(tToast(successToastKey))
    } catch {
      /* trình duyệt chặn clipboard: bỏ qua */
    }
  }

  const getPaymentMethodLabel = (method: string | undefined) => {
    switch (method) {
      case PaymentMethod.CASH:
        return t('order.cash')
      case PaymentMethod.BANK_TRANSFER:
        return t('order.bankTransfer')
      case PaymentMethod.CREDIT_CARD:
        return t('order.creditCard')
      case PaymentMethod.POINT:
        return t('order.point')
      default:
        return t('order.paymentNotSelected')
    }
  }

  const renderOrderType = (detail: IOrder) => {
    if (detail.type === OrderTypeEnum.AT_TABLE) {
      return (
        <span className="font-medium">
          {`${t('order.dineIn')} · ${t('order.at-table')} ${detail.table?.name ?? ''}`.trim()}
        </span>
      )
    }
    if (detail.type === OrderTypeEnum.TAKE_OUT) {
      const pickupTime = detail.timeLeftTakeOut
      return (
        <>
          <span className="font-medium">{t('order.take-out')}</span>
          {pickupTime === 0 && (
            <span className="text-[13px] text-green-600">{t('menu.immediately')}</span>
          )}
          {!!pickupTime && (
            <span className="text-[13px] text-destructive">
              {`${t('menu.waiting')} ${pickupTime} ${t('menu.minutes')}`}
            </span>
          )}
        </>
      )
    }
    const recipient = [
      detail.deliveryTo?.formattedAddress,
      detail.deliveryPhone ? `${t('order.recipient')}: ${detail.deliveryPhone}` : '',
    ].filter(Boolean).join(' · ')
    return (
      <>
        <span className="font-medium">{t('order.delivery')}</span>
        {recipient && <span className="text-[13px] text-muted-foreground">{recipient}</span>}
      </>
    )
  }

  const renderBody = (detail: IOrder) => {
    const cashier = detail.approvalBy
      ? `${detail.approvalBy.firstName ?? ''} ${detail.approvalBy.lastName ?? ''}`.trim()
      : ''
    const isWalkIn = isWalkInCustomer(detail.owner)
    const ownerName = `${detail.owner?.firstName ?? ''} ${detail.owner?.lastName ?? ''}`.trim()
    const ownerPhone = isWalkIn ? '' : detail.owner?.phonenumber ?? ''
    const hasFailedPrintJobs = detail.printerInvoices?.some(
      (job) => job.status === PrinterJobStatus.FAILED,
    )

    return {
      cashier,
      content: (
        <div className="flex flex-col gap-6">
          {/* Thông tin chung: lưới nhãn – giá trị */}
          <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-4 gap-y-3.5 text-sm">
            <InfoRow label={t('order.customer')}>
              {isWalkIn ? (
                <span className="font-medium">{t('order.walkInCustomer')}</span>
              ) : (
                // Mở trang khách hàng: lịch sử đơn, điểm tích lũy, voucher
                <NavLink
                  to={`${ROUTE.STAFF_CUSTOMER_MANAGEMENT}/${detail.owner.slug}`}
                  className="inline-flex gap-0.5 items-center font-medium w-fit hover:text-primary hover:underline"
                >
                  {ownerName || '—'}
                  <ChevronRight className="w-4 h-4 text-muted-foreground" />
                </NavLink>
              )}
              {ownerPhone && (
                <span className="flex gap-1 items-center text-[13px] text-muted-foreground">
                  <a href={`tel:${ownerPhone.replace(/\s/g, '')}`} className="hover:text-primary hover:underline">
                    {formatPhoneNumber(ownerPhone)}
                  </a>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="w-7 h-7"
                    aria-label={tCommon('common.copy')}
                    onClick={() => handleCopy(ownerPhone, 'toast.copyPhonenumberSuccess')}
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </Button>
                </span>
              )}
            </InfoRow>

            <InfoRow label={t('order.orderTypeColumn')}>{renderOrderType(detail)}</InfoRow>

            <InfoRow label={t('order.paymentColumn')}>
              <span className="font-medium">{getPaymentMethodLabel(detail.payment?.paymentMethod)}</span>
              {detail.payment?.paymentMethod === PaymentMethod.CREDIT_CARD && detail.payment?.transactionId && (
                <span className="text-[13px] text-muted-foreground">
                  {t('order.transactionId')}: {detail.payment.transactionId}
                </span>
              )}
              {detail.payment?.paymentMethod === PaymentMethod.POINT && (
                <PointPaymentPayer payment={detail.payment} ownerSlug={detail.owner?.slug} />
              )}
            </InfoRow>

            <InfoRow label={t('order.invoicePrintColumn')}>
              <div className="flex gap-2 items-center">
                <OrderPrintStatusBadge jobs={detail.printerInvoices} emptyLabel={t('order.notPrinted')} />
                {hasFailedPrintJobs && detail.status !== OrderStatus.PENDING && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={isReprinting}
                    onClick={() => handleReprint(detail.slug)}
                  >
                    {isReprinting && <Loader2 className="w-4 h-4 animate-spin" />}
                    {t('order.reprint')}
                  </Button>
                )}
              </div>
            </InfoRow>

            {detail.description && (
              <InfoRow label={t('order.note')}>
                <span className="px-2.5 py-2 text-orange-900 bg-orange-50 rounded-md dark:bg-orange-950 dark:text-orange-100">
                  {detail.description}
                </span>
              </InfoRow>
            )}
          </dl>

          {/* Món + tổng tiền: cùng một khung */}
          <div className="overflow-hidden rounded-lg border bg-background">
            <h3 className="px-4 py-2.5 font-semibold border-b bg-muted/50">
              {t('order.itemsCount', { n: detail.orderItems?.length ?? 0 })}
            </h3>
            {detail.orderItems?.map((item) => {
              const displayItem = displayItems.find((di) => di.slug === item.slug)
              const original = item.variant?.price || 0
              const priceAfterPromotion = displayItem?.priceAfterPromotion || 0
              const finalPrice = displayItem?.finalPrice || 0

              const isSamePriceVoucher =
                voucher?.type === VOUCHER_TYPE.SAME_PRICE_PRODUCT &&
                voucher?.voucherProducts?.some((vp) => vp.product?.slug === item.variant?.product.slug)
              const hasPromotionDiscount = (displayItem?.promotionDiscount || 0) > 0
              const isCustomPrice = item.variant?.product?.isCustomPrice === true

              const unitPrice = isCustomPrice
                ? item.customPrice ?? 0
                : isSamePriceVoucher
                  ? finalPrice
                  : hasPromotionDiscount
                    ? priceAfterPromotion
                    : original
              const showOriginal =
                !isCustomPrice && (isSamePriceVoucher || hasPromotionDiscount) && original !== unitPrice
              const lineTotal = item.isCustomPrice ? (item.customPrice ?? 0) : item.subtotal
              const size = capitalizeFirstLetter(item.variant?.size?.name || '')
              // Số lượng 1 thì đơn giá = thành tiền, không lặp lại dòng đơn giá
              const showUnitPrice = item.quantity > 1

              return (
                // Màn rộng: tên | ghi chú | giá (ghi chú thẳng cột, dễ quét dọc).
                // Điện thoại: tên | giá, ghi chú xuống dòng dưới chiếm cả hàng.
                <div
                  key={item.slug}
                  className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5 items-start px-4 py-3 border-b sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto]"
                >
                  <div className="flex flex-col col-start-1 row-start-1 gap-0.5 min-w-0">
                    <span className="font-semibold">
                      {/* Số lượng đứng trước tên; > 1 thì tô màu để không bị bỏ sót */}
                      <span className={`tabular-nums ${item.quantity > 1 ? 'text-primary' : 'text-muted-foreground'}`}>
                        {`${item.quantity} ×`}
                      </span>{' '}
                      {item.variant?.product.name}
                    </span>
                    {size && <span className="text-[13px] text-muted-foreground">{size}</span>}
                  </div>
                  {/* Ghi chú món là yêu cầu của khách: nhãn nền cam nhạt để nổi hơn size.
                      Không có ghi chú thì để trống ô, không ghi "Không có ghi chú". */}
                  {item.note && (
                    <span className="inline-flex col-span-2 gap-1 items-start px-2 py-1 font-medium text-orange-800 bg-orange-50 rounded-md text-[13px] w-fit max-w-full sm:col-span-1 sm:col-start-2 sm:row-start-1 dark:bg-orange-950 dark:text-orange-200">
                      <NotebookPen className="mt-0.5 w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span className="break-words min-w-0">{item.note}</span>
                    </span>
                  )}
                  <div className="flex flex-col col-start-2 row-start-1 gap-0.5 items-end tabular-nums sm:col-start-3">
                    <span className="font-semibold">{formatCurrency(lineTotal)}</span>
                    {(showUnitPrice || showOriginal) && (
                      <span className="text-[13px] text-muted-foreground">
                        {showOriginal && (
                          <span className="mr-1 line-through">{formatCurrency(original)}</span>
                        )}
                        {showUnitPrice && `${formatCurrency(unitPrice)} ${t('order.perUnit')}`}
                      </span>
                    )}
                  </div>
                </div>
              )
            })}

            {/* Tổng tiền: chỉ hiện các dòng giảm/phụ phí khác 0 */}
            <div className="flex flex-col gap-2 px-4 py-3 text-sm tabular-nums bg-muted/30">
              {!hasCustomPriceItems && (
                <>
                  <TotalRow
                    label={t('order.tempTotal')}
                    value={formatCurrency(cartTotals?.subTotalBeforeDiscount || 0)}
                  />
                  {(cartTotals?.promotionDiscount || 0) > 0 && (
                    <TotalRow
                      label={t('order.promotionDiscount')}
                      value={`− ${formatCurrency(cartTotals?.promotionDiscount || 0)}`}
                      className="text-green-700"
                    />
                  )}
                  {voucher && (cartTotals?.voucherDiscount || 0) > 0 && (
                    <TotalRow
                      label={`${t('order.voucher')} (${voucher.title})`}
                      value={`− ${formatCurrency(cartTotals?.voucherDiscount || 0)}`}
                      className="text-green-700"
                    />
                  )}
                  {accumulatedPointsToUse > 0 && (
                    <TotalRow
                      label={t('order.loyaltyPoint')}
                      value={`− ${formatCurrency(accumulatedPointsToUse)}`}
                      className="text-green-700"
                    />
                  )}
                  {detail.type === OrderTypeEnum.DELIVERY && (
                    <TotalRow label={t('order.deliveryFee')} value={formatCurrency(deliveryFee)} />
                  )}
                  {detail.loss > 0 && (
                    <TotalRow
                      label={t('order.invoiceAutoDiscountUnderThreshold')}
                      value={`− ${formatCurrency(detail.loss)}`}
                      className="text-green-700"
                    />
                  )}
                </>
              )}
              <div className="flex gap-4 justify-between items-baseline pt-2.5 border-t">
                <span className="text-base font-bold">{t('order.grandTotalPayment')}</span>
                <span className="text-2xl font-bold text-primary">
                  {formatCurrency(hasCustomPriceItems ? customPriceTotal : (detail.subtotal || 0))}
                </span>
              </div>
            </div>
          </div>
        </div>
      ),
    }
  }

  const body = orderDetail ? renderBody(orderDetail) : null
  const createdAt = orderDetail?.createdAt ? moment(orderDetail.createdAt) : null
  const isPending = orderDetail?.status === OrderStatus.PENDING
  const canUpdatePayment =
    isPending && (!orderDetail?.payment?.statusCode || orderDetail.payment.statusCode === paymentStatus.PENDING)
  const showComplete = canCompleteOrder(orderDetail, userInfo?.role?.name)

  return (
    <Sheet open={isOpen} onOpenChange={onClose}>
      <SheetContent className="flex flex-col gap-0 p-0 w-full">
        <SheetHeader className="px-6 pt-5 pb-4 pr-14 space-y-1.5 text-left border-b">
          <SheetTitle className="flex flex-wrap gap-2 items-center text-xl">
            <span>{t('order.orderColumn')}</span>
            <span>{orderDetail?.referenceNumber ? `#${orderDetail.referenceNumber}` : '—'}</span>
            {orderDetail && (
              <>
                <OrderStatusBadge order={orderDetail} className="min-w-0 text-xs font-semibold" />
                {/* Đơn "Đã thanh toán"/"Chờ thanh toán" đã tự nói trạng thái thanh toán —
                    chỉ thêm badge thanh toán khi trạng thái đơn không nói điều đó */}
                {orderDetail.payment?.statusCode &&
                  orderDetail.status !== OrderStatus.PAID &&
                  orderDetail.status !== OrderStatus.PENDING && (
                  <PaymentStatusBadge status={orderDetail.payment.statusCode as paymentStatus} />
                )}
              </>
            )}
          </SheetTitle>
          <SheetDescription asChild>
            <div className="flex flex-col gap-1">
              {createdAt && (
                <span className="text-sm text-muted-foreground">
                  {createdAt.format('HH:mm · DD/MM/YYYY')}
                  {body?.cashier && ` · ${t('order.cashier')} ${body.cashier}`}
                </span>
              )}
              {orderDetail?.slug && (
                <span className="flex gap-1 items-center text-xs text-muted-foreground">
                  {t('order.systemCode')}: {orderDetail.slug}
                  <Button
                    variant="ghost"
                    size="icon"
                    className="w-7 h-7"
                    aria-label={tCommon('common.copy')}
                    onClick={() => handleCopy(orderDetail.slug, 'toast.copyCodeSuccess')}
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </Button>
                </span>
              )}
            </div>
          </SheetDescription>
        </SheetHeader>

        <div className="overflow-y-auto flex-1 px-6 py-5 min-h-0">
          {body ? (
            body.content
          ) : isLoading ? (
            <div className="flex min-h-[12rem] items-center justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-primary" />
            </div>
          ) : (
            <p className="flex min-h-[12rem] items-center justify-center text-muted-foreground">
              {tCommon('common.noData')}
            </p>
          )}
        </div>

        {orderDetail && (
          <SheetFooter className="flex flex-row flex-wrap gap-2 px-6 py-4 border-t sm:space-x-0">
            {showComplete && (
              <CompleteOrderDialog
                order={orderDetail}
                triggerVariant="default"
                triggerClassName="flex-1 h-12 text-sm xl:text-base"
              />
            )}
            {canUpdatePayment && (
              <>
                <NavLink to={`${ROUTE.STAFF_ORDER_PAYMENT}?order=${orderDetail.slug}`} className="flex-1">
                  <Button className="w-full h-12">
                    <CreditCard className="w-4 h-4" />
                    {t('order.updatePayment')}
                  </Button>
                </NavLink>
                <NavLink to={`${ROUTE.STAFF_ORDER_MANAGEMENT}/${orderDetail.slug}/update`}>
                  <Button variant="outline" className="h-12">
                    <SquarePen className="w-4 h-4" />
                    {t('order.editOrder')}
                  </Button>
                </NavLink>
              </>
            )}
            {!isPending && (
              <Button
                variant="outline"
                className={showComplete ? 'h-12' : 'flex-1 h-12'}
                onClick={() => handleExportOrderInvoice(orderDetail.slug)}
                disabled={isExporting}
              >
                {isExporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <DownloadIcon />}
                {t('order.exportInvoice')}
              </Button>
            )}
            <CallCustomerToGetOrderButton
              orderSlug={orderDetail.slug}
              label={t('order.callCustomerToGetOrder')}
              iconOnly
              className="w-12 h-12 shrink-0"
            />
          </SheetFooter>
        )}
      </SheetContent>
    </Sheet>
  )
}
