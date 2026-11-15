import _ from 'lodash'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Loader2, NotebookPen, ShoppingCart } from 'lucide-react'

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui'

import { ICreateOrderRequest, OrderTypeEnum } from '@/types'
import { useCreateOrder, useCreateOrderWithoutLogin } from '@/hooks'
import {
  buildDisplayItemMap,
  calculateCartItemDisplay,
  calculateCartTotals,
  capitalizeFirstLetter,
  formatCurrency,
  formatPhoneNumber,
  showErrorToast,
  showToast,
} from '@/utils'
import { Role, ROUTE, PHONE_NUMBER_REGEX } from '@/constants'
import { useUserStore, useBranchStore, useUpdateOrderStore, useOrderFlowStore, IOrderingData } from '@/stores'

interface IPlaceOrderDialogProps {
  onSuccess?: () => void
  disabled?: boolean | undefined
  disabledText?: string
  onSuccessfulOrder?: () => void
  totalAmount: number
  deliveryFee: number
}

export default function PlaceOrderDialog({ disabled, disabledText, onSuccessfulOrder, onSuccess, totalAmount, deliveryFee }: IPlaceOrderDialogProps) {
  const navigate = useNavigate()
  const { t } = useTranslation(['menu'])
  const { t: tCommon } = useTranslation('common')
  const { t: tToast } = useTranslation('toast')
  const { orderingData, transitionToPayment } = useOrderFlowStore()
  const { clearStore: clearUpdateOrderStore } = useUpdateOrderStore()
  const { mutate: createOrder, isPending } = useCreateOrder()
  const { mutate: createOrderWithoutLogin, isPending: isPendingWithoutLogin } = useCreateOrderWithoutLogin()
  const [isOpen, setIsOpen] = useState(false)
  const { getUserInfo, userInfo } = useUserStore()
  const { branch } = useBranchStore()

  const order = orderingData

  const displayItems = calculateCartItemDisplay(
    order,
    order?.voucher || null
  )
  const displayMap = useMemo(() => buildDisplayItemMap(displayItems), [displayItems])

  // check if userInfo is not exist or userInfo.role.name === Role.CUSTOMER, then use branch?.slug, otherwise use userInfo?.branch?.slug
  const branchSlug =
    !userInfo || userInfo.role.name === Role.CUSTOMER
      ? branch?.slug
      : userInfo.branch?.slug;

  const cartTotals = calculateCartTotals(displayItems, order?.voucher || null)

  // Loại đơn gộp với bàn: "Tại quán · Bàn 9" / "Mang đi" / "Giao hàng"
  const orderTypeLine =
    order?.type === OrderTypeEnum.AT_TABLE
      ? [t('menu.dineIn'), order.tableName ? t('menu.tableLabel', { name: order.tableName }) : '']
        .filter(Boolean)
        .join(' · ')
      : order?.type === OrderTypeEnum.DELIVERY
        ? t('menu.delivery')
        : t('menu.takeAway')
  const deliveryLine = [
    order?.deliveryAddress,
    order?.deliveryPhone ? `${t('order.recipient')}: ${formatPhoneNumber(order.deliveryPhone)}` : '',
  ].filter(Boolean).join(' · ')

  // Chủ đơn là khách hàng thật → hiện tên + SĐT. Nhân viên đặt đơn mà chưa chọn khách thì giỏ
  // gán chủ đơn là chính nhân viên → ghi "Khách lẻ" thay vì tên nhân viên. Khách tự đặt
  // (không đăng nhập) thì không có dòng khách.
  const hasCustomerOwner = !!order?.ownerFullName && order?.ownerRole === Role.CUSTOMER
  const isStaffOrdering = !!userInfo && userInfo.role.name !== Role.CUSTOMER

  // Chỉ hiện tạm tính khi có dòng giảm giá / phí làm tổng khác tạm tính
  const hasBreakdown =
    cartTotals.promotionDiscount > 0 ||
    cartTotals.voucherDiscount > 0 ||
    order?.type === OrderTypeEnum.DELIVERY

  const handleSubmit = (order: IOrderingData) => {
    if (!order) return

    if (!branchSlug) {
      showErrorToast(11000)
      return
    }

    // Validate delivery case
    if (order.type === OrderTypeEnum.DELIVERY) {
      const phoneOk = !!order.deliveryPhone && PHONE_NUMBER_REGEX.test(order.deliveryPhone)
      if (!order.deliveryAddress || !phoneOk) {
        showErrorToast(119000)
        return
      }
    }

    const createOrderRequest: ICreateOrderRequest = {
      type: order.type,
      timeLeftTakeOut: order.timeLeftTakeOut || 0,
      deliveryTo: order.deliveryPlaceId || '',
      deliveryPhone: order.deliveryPhone || '',
      table: order.table || '',
      branch: branchSlug,
      owner: order.owner || getUserInfo()?.slug || '',
      approvalBy: getUserInfo()?.slug || '',
      orderItems: order.orderItems.map((orderItem) => ({
        quantity: orderItem.quantity,
        variant: orderItem.variant?.slug,
        promotion: orderItem.isCustomPrice ? null : (orderItem.promotion ? orderItem.promotion.slug : null),
        note: orderItem.note || '',
        ...(orderItem.isCustomPrice && orderItem.customPrice !== undefined
          ? { customPrice: orderItem.customPrice }
          : {}),
      })),
      voucher: order.voucher?.slug || null,
      description: order.description || '',
    }

    // Call API to create order
    if (userInfo) {
      createOrder(createOrderRequest, {
        onSuccess: (data) => {
          const orderPath =
            userInfo?.role.name === Role.CUSTOMER
              ? `${ROUTE.CLIENT_PAYMENT}?order=${data.result.slug}`
              : `${ROUTE.STAFF_ORDER_PAYMENT}?order=${data.result.slug}`

          onSuccess?.()

          // ✅ Chuyển sang payment phase với order slug
          transitionToPayment(data.result.slug)

          navigate(orderPath)
          setIsOpen(false)
          onSuccessfulOrder?.()
          clearUpdateOrderStore()
          showToast(tToast('toast.createOrderSuccess'))
        },
      })
    } else {
      createOrderWithoutLogin(createOrderRequest, {
        onSuccess: (data) => {
          onSuccess?.()

          // ✅ Chuyển sang payment phase với order slug
          transitionToPayment(data.result.slug)

          navigate(`${ROUTE.CLIENT_PAYMENT}?order=${data.result.slug}`)
          setIsOpen(false)
          onSuccessfulOrder?.()
          clearUpdateOrderStore()
          showToast(tToast('toast.createOrderSuccess'))
        },
      })
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Button
          disabled={disabled || isPending || isPendingWithoutLogin}
          className="flex items-center w-full text-sm rounded-full"
          onClick={() => setIsOpen(true)}
        >
          {(isPending || isPendingWithoutLogin) && <Loader2 className="w-4 h-4 animate-spin" />}
          <span className="min-w-0 truncate">
            {(() => {
              if (disabled && disabledText) return disabledText
              if (order?.type === OrderTypeEnum.AT_TABLE) {
                return order?.table ? t('order.create') : t('menu.noSelectedTable')
              }
              if (order?.type === OrderTypeEnum.DELIVERY) {
                const phoneOk = !!order.deliveryPhone && PHONE_NUMBER_REGEX.test(order.deliveryPhone)
                return order?.deliveryAddress && phoneOk ? t('order.create') : t('menu.deliveryInfoMissing')
              }
              return t('order.create')
            })()}
          </span>
        </Button>
      </DialogTrigger>

      {/* Đầu và chân cố định, chỉ phần giữa cuộn — trước đây danh sách món nằm trong một
          vùng cuộn lồng có chiều cao cố định, đơn nhiều món chỉ thấy 1–2 món */}
      <DialogContent className="flex flex-col gap-0 p-0 rounded-md max-w-[22rem] sm:max-w-[40rem] max-h-[calc(100vh-4rem)]">
        <DialogHeader className="px-5 pt-5 pb-3 space-y-1 text-left border-b">
          <DialogTitle className="flex gap-2 items-center">
            <span className="flex justify-center items-center w-8 h-8 rounded-lg bg-primary/20 text-primary">
              <ShoppingCart className="w-4 h-4" />
            </span>
            {t('order.create')}
          </DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground">
            {t('order.confirmOrder')}
          </DialogDescription>
        </DialogHeader>

        <div className="flex overflow-y-auto flex-col flex-1 gap-5 px-5 py-4 min-h-0">
          {/* Thông tin đơn: lưới nhãn – giá trị (cùng kiểu sheet chi tiết đơn) */}
          <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-4 gap-y-3 text-sm">
            <dt className="text-muted-foreground">{t('order.orderTypeColumn')}</dt>
            <dd className="flex flex-col gap-0.5 min-w-0">
              <span className="font-medium">{orderTypeLine}</span>
              {order?.type === OrderTypeEnum.TAKE_OUT && order.timeLeftTakeOut !== undefined && (
                <span className={order.timeLeftTakeOut === 0 ? 'text-[13px] text-green-600' : 'text-[13px] text-destructive'}>
                  {order.timeLeftTakeOut === 0
                    ? t('menu.immediately')
                    : `${order.timeLeftTakeOut} ${t('menu.minutes')}`}
                </span>
              )}
              {order?.type === OrderTypeEnum.DELIVERY && deliveryLine && (
                <span className="text-[13px] text-muted-foreground break-words">{deliveryLine}</span>
              )}
            </dd>

            {(hasCustomerOwner || isStaffOrdering) && (
              <>
                <dt className="text-muted-foreground">{t('order.customer')}</dt>
                <dd className="flex flex-col gap-0.5 min-w-0">
                  {hasCustomerOwner ? (
                    <>
                      <span className="font-medium">{order?.ownerFullName}</span>
                      {order?.ownerPhoneNumber && (
                        <span className="text-[13px] text-muted-foreground">
                          {formatPhoneNumber(order.ownerPhoneNumber)}
                        </span>
                      )}
                    </>
                  ) : (
                    // Nhân viên chưa chọn khách: giỏ gán chủ đơn là chính nhân viên — không phải khách
                    <span className="font-medium">{t('order.walkInCustomer')}</span>
                  )}
                </dd>
              </>
            )}

            {order?.description && (
              <>
                <dt className="text-muted-foreground">{t('order.note')}</dt>
                <dd className="min-w-0">
                  <span className="block px-2.5 py-2 text-orange-900 bg-orange-50 rounded-md dark:bg-orange-950 dark:text-orange-100">
                    {order.description}
                  </span>
                </dd>
              </>
            )}
          </dl>

          {/* Món: số lượng trước tên, size chữ thường, ghi chú món hiện thành nhãn cam */}
          <div className="overflow-hidden rounded-lg border">
            <h3 className="px-4 py-2.5 text-sm font-semibold border-b bg-muted/50">
              {t('order.itemsCount', { n: order?.orderItems.length ?? 0 })}
            </h3>
            {order?.orderItems.map((item) => {
              const unitPrice = displayMap.get(item.id)?.finalPrice ?? 0
              const lineTotal = unitPrice * item.quantity
              const original = (item.originalPrice ?? 0) * item.quantity
              const hasDiscount = original > lineTotal
              return (
                <div key={item.id} className="flex gap-4 items-start px-4 py-3 border-b last:border-b-0">
                  <div className="flex flex-col flex-1 gap-0.5 min-w-0">
                    <span className="text-sm font-semibold">
                      <span className={`tabular-nums ${item.quantity > 1 ? 'text-primary' : 'text-muted-foreground'}`}>
                        {`${item.quantity} ×`}
                      </span>{' '}
                      {item.name}
                    </span>
                    {item.size && (
                      <span className="text-xs text-muted-foreground">{capitalizeFirstLetter(item.size)}</span>
                    )}
                    {item.note && (
                      <span className="inline-flex gap-1 items-start self-start px-2 py-1 mt-1 max-w-full text-[13px] font-medium text-orange-800 bg-orange-50 rounded-md dark:bg-orange-950 dark:text-orange-200">
                        <NotebookPen className="mt-0.5 w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span className="break-words min-w-0">{item.note}</span>
                      </span>
                    )}
                  </div>
                  <div className="flex flex-col gap-0.5 items-end text-sm tabular-nums shrink-0">
                    <span className="font-semibold">{formatCurrency(lineTotal)}</span>
                    {hasDiscount && (
                      <span className="text-xs line-through text-muted-foreground">{formatCurrency(original)}</span>
                    )}
                    {item.quantity > 1 && (
                      <span className="text-xs text-muted-foreground">
                        {`${formatCurrency(unitPrice)} ${t('order.perUnit')}`}
                      </span>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        <DialogFooter className="flex flex-col gap-3 px-5 py-4 border-t sm:flex-col sm:space-x-0">
          {/* Tổng: tạm tính và các dòng giảm giá / phí chỉ hiện khi có (không còn "Mã giảm giá: -0 đ") */}
          <div className="flex flex-col gap-1 w-full text-sm tabular-nums">
            {hasBreakdown && (
              <>
                <div className="flex justify-between text-muted-foreground">
                  <span>{t('order.tempTotal')}</span>
                  <span>{formatCurrency(cartTotals.subTotalBeforeDiscount)}</span>
                </div>
                {cartTotals.promotionDiscount > 0 && (
                  <div className="flex justify-between text-green-700">
                    <span>{t('order.promotionDiscount')}</span>
                    <span>−{formatCurrency(cartTotals.promotionDiscount)}</span>
                  </div>
                )}
                {cartTotals.voucherDiscount > 0 && (
                  <div className="flex justify-between text-green-700">
                    <span>{t('order.voucher')}{order?.voucher?.title ? ` (${order.voucher.title})` : ''}</span>
                    <span>−{formatCurrency(cartTotals.voucherDiscount)}</span>
                  </div>
                )}
                {order?.type === OrderTypeEnum.DELIVERY && (
                  <div className="flex justify-between text-muted-foreground">
                    <span>{t('order.deliveryFee')}</span>
                    <span>{formatCurrency(deliveryFee)}</span>
                  </div>
                )}
              </>
            )}
            <div className={`flex justify-between items-baseline ${hasBreakdown ? 'pt-2 mt-1 border-t' : ''}`}>
              <span className="text-base font-semibold">{t('order.grandTotalPayment')}</span>
              <span className="text-2xl font-extrabold text-primary">{formatCurrency(totalAmount)}</span>
            </div>
          </div>

          <div className="flex flex-row gap-2 justify-end w-full">
            <Button
              variant="outline"
              onClick={() => setIsOpen(false)}
              className="border border-gray-300 min-w-24"
              disabled={isPending || isPendingWithoutLogin}
            >
              {tCommon('common.cancel')}
            </Button>
            {(() => {
              const isDelivery = order?.type === OrderTypeEnum.DELIVERY
              const phoneOk = !!order?.deliveryPhone && PHONE_NUMBER_REGEX.test(order.deliveryPhone || '')
              const createDisabled = (isPending || isPendingWithoutLogin) || (isDelivery && (!order?.deliveryAddress || !phoneOk))
              return (
                <Button onClick={() => {
                  if (order) {
                    handleSubmit(order)
                  }
                }} disabled={createDisabled}>
                  {(isPending || isPendingWithoutLogin) && <Loader2 className="w-4 h-4 animate-spin" />}
                  {t('order.create')}
                </Button>
              )
            })()}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
