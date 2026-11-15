import _ from 'lodash'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Trash2, TriangleAlert, ShoppingCart } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
  Badge,
  Button,
  Input,
  ScrollArea,
} from '@/components/ui'
import { CustomerSearchInput } from '@/components/app/input'
import { IOrderingData, useOrderFlowStore, useUserStore } from '@/stores'
import { CreateCustomerDialog, CreateOrderDialog } from '@/components/app/dialog'
import { calculateCartItemDisplay, calculateCartTotals, formatCurrency, parseKm, showErrorToast, showToast, showErrorToastMessage, useCalculateDeliveryFee } from '@/utils'
import { getValidatingFromCustomerChange } from '@/utils'
import { OrderTypeSegmented, PickupTimeSelect } from '@/components/app/select'
import { IOrderItem, OrderTypeEnum } from '@/types'
import { CartItemCard, ItemNoteChip, ItemNoteEditor, ItemNoteTrigger, SystemCartItemRow } from './system-cart-item-row'
import { CartOrderNoteRow } from './cart-order-note-row'
import { StaffVoucherListSheet } from '@/components/app/sheet'
import { APPLICABILITY_RULE, Role, VOUCHER_TYPE } from '@/constants'
import { useValidateVoucher } from '@/hooks'

function CustomPriceCartItem({
  item,
  onPriceChange,
  onRemove,
  highlight = false,
}: {
  item: IOrderItem
  onPriceChange: (v: number) => void
  onRemove: () => void
  highlight?: boolean
}) {
  const { t } = useTranslation(['menu'])
  const [raw, setRaw] = useState((item.customPrice ?? 0) > 0 ? String(item.customPrice) : '')
  const [isEditingNote, setIsEditingNote] = useState(false)

  return (
    <CartItemCard highlight={highlight} editing={isEditingNote}>
      {/* Tên + giá đã nhập */}
      <div className="flex gap-3 justify-between items-start">
        <span className="min-w-0 text-sm font-semibold leading-snug break-words xl:text-[15px]">
          {item.name}
        </span>
        <span className="text-sm font-semibold whitespace-nowrap tabular-nums text-orange-700 shrink-0 xl:text-[15px]">
          {(item.customPrice ?? 0) > 0 ? formatCurrency(item.customPrice ?? 0) : '—'}
        </span>
      </div>

      {/* Nhập giá + ghi chú + xoá */}
      <div className="flex gap-2 items-center">
        <Input
          type="number"
          min={0}
          placeholder={t('menu.enterCustomPrice')}
          className="flex-1 h-8 text-sm border-orange-300 focus-visible:ring-orange-400"
          value={raw}
          onChange={(e) => {
            setRaw(e.target.value)
            const parsed = parseFloat(e.target.value)
            if (!isNaN(parsed) && parsed >= 0) onPriceChange(parsed)
          }}
        />
        {!item.note && !isEditingNote && <ItemNoteTrigger onClick={() => setIsEditingNote(true)} />}
        <Button
          variant="ghost"
          size="icon"
          onClick={onRemove}
          aria-label={t('menu.removeItem')}
          className="shrink-0 text-destructive hover:bg-destructive/10 hover:text-destructive"
        >
          <Trash2 className="w-4 h-4" />
        </Button>
      </div>

      {isEditingNote ? (
        <ItemNoteEditor item={item} onDone={() => setIsEditingNote(false)} />
      ) : (
        item.note && <ItemNoteChip note={item.note} onClick={() => setIsEditingNote(true)} />
      )}
    </CartItemCard>
  )
}

/**
 * Bàn / thông tin giao của đơn, hiện ngay dưới loại đơn. Thiếu thì có nút đi thẳng tới
 * tab cần điền, thay vì chỉ thấy nút "Chưa chọn bàn" bị khoá ở cuối giỏ.
 */
function CartFulfillmentRow({ onGoToTab }: { onGoToTab: (tab: 'table' | 'delivery') => void }) {
  const { t } = useTranslation(['menu'])
  const { getCartItems } = useOrderFlowStore()
  const cartItems = getCartItems()

  if (cartItems?.type === OrderTypeEnum.TAKE_OUT) {
    return <PickupTimeSelect />
  }

  const isDelivery = cartItems?.type === OrderTypeEnum.DELIVERY
  const isReady = isDelivery ? isDeliveryInfoComplete(cartItems) : !!cartItems?.table
  const tab = isDelivery ? 'delivery' : 'table'

  if (isReady) {
    return (
      <div className="flex gap-2 items-center py-1 pr-1 pl-3 rounded-md border min-h-10">
        <Check className="w-4 h-4 text-green-600 shrink-0" aria-hidden="true" />
        <span className="flex-1 min-w-0 text-sm font-semibold truncate">
          {isDelivery
            ? cartItems?.deliveryAddress
            : t('menu.tableLabel', { name: cartItems?.tableName || cartItems?.table })}
        </span>
        <Button variant="ghost" size="sm" className="font-semibold text-primary" onClick={() => onGoToTab(tab)}>
          {isDelivery ? t('menu.changeDeliveryInfo') : t('menu.changeTable')}
        </Button>
      </div>
    )
  }

  return (
    <div className="flex gap-2 items-center py-1 pr-1 pl-3 bg-orange-50 rounded-md border border-orange-300 min-h-11 dark:bg-orange-950">
      <TriangleAlert className="w-4 h-4 text-orange-700 shrink-0 dark:text-orange-300" aria-hidden="true" />
      <span className="flex-1 min-w-0 text-sm font-semibold text-orange-800 dark:text-orange-200">
        {isDelivery ? t('menu.deliveryInfoMissing') : t('menu.noSelectedTable')}
      </span>
      <Button size="sm" className="text-white" onClick={() => onGoToTab(tab)}>
        {isDelivery ? t('menu.enterDeliveryInfo') : t('menu.selectTable')}
      </Button>
    </div>
  )
}

// Cùng điều kiện với nút Tạo đơn trước đây: đủ địa chỉ, SĐT người nhận và placeId
function isDeliveryInfoComplete(cartItems: IOrderingData | null) {
  return !!cartItems?.deliveryAddress && !!cartItems?.deliveryPhone && !!cartItems?.deliveryPlaceId
}

export function CartContent() {
  const { t } = useTranslation(['menu'])
  const { t: tCommon } = useTranslation(['common'])
  const { t: tToast } = useTranslation(['toast'])
  const { t: tVoucher } = useTranslation(['voucher'])
  const { userInfo } = useUserStore()
  const [, setSearchParams] = useSearchParams()
  const { removeVoucher, getCartItems, removeOrderingItem, removeOrderingCustomer, updateOrderingItemCustomPrice } = useOrderFlowStore()
  const { mutate: validateVoucher } = useValidateVoucher()

  const cartItems = getCartItems()
  const hasCustomPriceItems = useMemo(
    () => cartItems?.orderItems?.some((i) => i.isCustomPrice) ?? false,
    [cartItems?.orderItems]
  )
  const hasUnpricedCustomItems = useMemo(
    () => (cartItems?.orderItems ?? []).some((i) => i.isCustomPrice === true && !(i.customPrice != null && i.customPrice > 0)),
    [cartItems?.orderItems]
  )
  const orderItemsPayloadRef = useRef<{ quantity: number; variant: string }[]>([])

  useEffect(() => {
    orderItemsPayloadRef.current =
      cartItems?.orderItems?.map(item => ({
        quantity: item?.quantity,
        variant: item?.variant?.slug,
      })) || []
  }, [cartItems?.orderItems])

  const voucherSlug = useMemo(() => {
    return cartItems?.voucher?.slug
  }, [cartItems?.voucher])

  const voucherMaxItems = cartItems?.voucher?.maxItems || 0
  const nonGiftOrderItems = useMemo(() => {
    return (cartItems?.orderItems || []).filter(item => !(item as { isGift?: boolean }).isGift)
  }, [cartItems?.orderItems])
  const cartItemQuantity = useMemo(() => {
    return nonGiftOrderItems.reduce((total, item) => total + (item.quantity || 0), 0)
  }, [nonGiftOrderItems])

  const orderOwner = useMemo(() => {
    return cartItems?.owner
  }, [cartItems?.owner])

  const displayItems = calculateCartItemDisplay(
    cartItems,
    cartItems?.voucher || null
  )

  const cartTotals = calculateCartTotals(displayItems, cartItems?.voucher || null)
  // Chỉ tính phí giao hàng cho đơn DELIVERY. Giỏ hàng cũ lưu trong localStorage có thể
  // mang type khác kèm deliveryDistance còn sót lại (trước khi setOrderingType dọn dẹp
  // được thêm vào) — nếu không gate theo type, tổng tiền sẽ cộng nhầm phí ship vô hình
  // (P0-1). branchSlug rỗng ⇒ query bị disable, không gọi API thừa.
  const chargesDelivery = cartItems?.type === OrderTypeEnum.DELIVERY
  const rawDeliveryFee = useCalculateDeliveryFee(
    chargesDelivery ? parseKm(cartItems?.deliveryDistance) || 0 : 0,
    chargesDelivery ? userInfo?.branch?.slug || '' : '',
  )
  const deliveryFee = {
    ...rawDeliveryFee,
    deliveryFee: chargesDelivery ? rawDeliveryFee.deliveryFee : 0,
  }

  // Validate voucher
  useEffect(() => {
    // Skip nếu đang validate từ customer change để tránh duplicate toast
    if (voucherSlug && !getValidatingFromCustomerChange()) {
      validateVoucher({
        voucher: voucherSlug,
        user: orderOwner ?? '',
        orderItems: orderItemsPayloadRef.current
      }, {
        onError: () => {
          removeVoucher()
        }
      })
    }
  }, [voucherSlug, orderOwner, validateVoucher, removeVoucher])

  // Remove voucher if total quantity exceeds maxItems
  useEffect(() => {
    if (!voucherSlug || !voucherMaxItems) return
    if (cartItemQuantity > voucherMaxItems) {
      removeVoucher()
      showErrorToastMessage('toast.voucherMaxItemsExceeded')
    }
  }, [voucherSlug, voucherMaxItems, cartItemQuantity, removeVoucher])

  // Kiểm tra voucher validity cho SAME_PRICE_PRODUCT
  useEffect(() => {
    if (cartItems?.voucher && cartItems.voucher.type === VOUCHER_TYPE.SAME_PRICE_PRODUCT) {
      const voucherProductSlugs = cartItems.voucher.voucherProducts?.map(vp => vp.product.slug) || []
      const hasValidProducts = cartItems.orderItems.some(item => voucherProductSlugs.includes(item.slug))

      if (!hasValidProducts) {
        showErrorToast(143422)
        removeVoucher()
      }
    }
  }, [cartItems, removeVoucher])

  // use useEffect to check if subtotal is less than minOrderValue of voucher
  useEffect(() => {
    if (cartItems && cartItems.voucher) {
      const { voucher, orderItems } = cartItems

      // Nếu không phải SAME_PRICE_PRODUCT thì mới cần check
      const shouldCheckMinOrderValue = voucher.type !== VOUCHER_TYPE.SAME_PRICE_PRODUCT

      if (shouldCheckMinOrderValue) {
        // Tính subtotal trực tiếp từ orderItems sau promotion, không sử dụng calculations để tránh circular dependency
        const subtotalAfterPromotion = orderItems.reduce((total, item) => {
          const original = item?.originalPrice
          const afterPromotion = (original || 0) - (item.promotionDiscount || 0)
          return total + afterPromotion * item.quantity
        }, 0)

        if (subtotalAfterPromotion < (voucher.minOrderValue || 0)) {
          removeVoucher()
          showErrorToast(1004)
        }
      }
    }
  }, [cartItems, removeVoucher])

  // Món vừa thêm từ menu: nháy nền ~1,2 giây để biết món nằm đâu trong giỏ. Mỗi lần thêm
  // món, store luôn tạo item mới với id mới (không gộp món trùng), nên chỉ cần so id.
  // Lần render đầu (giỏ khôi phục từ localStorage) không nháy.
  const [recentlyAddedIds, setRecentlyAddedIds] = useState<string[]>([])
  const prevItemIdsRef = useRef<Set<string> | null>(null)
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout>>()

  useEffect(() => {
    const ids = (cartItems?.orderItems ?? []).map((item) => item.id)
    const prev = prevItemIdsRef.current
    prevItemIdsRef.current = new Set(ids)
    if (!prev) return
    const added = ids.filter((id) => !prev.has(id))
    if (added.length === 0) return
    setRecentlyAddedIds(added)
    // Timer giữ trong ref (không huỷ ở cleanup của effect) để đổi số lượng ngay sau khi
    // thêm món không làm mất lệnh tắt nháy
    clearTimeout(highlightTimerRef.current)
    highlightTimerRef.current = setTimeout(() => setRecentlyAddedIds([]), 1200)
  }, [cartItems?.orderItems])

  useEffect(() => () => clearTimeout(highlightTimerRef.current), [])

  const handleRemoveCartItem = (id: string) => {
    const cartItems = getCartItems()
    if (cartItems) {
      const { orderItems } = cartItems
      if (orderItems.length === 1) {
        removeVoucher()
      }
    }
    removeOrderingItem(id)
  }

  // check if customer info is removed, then check if voucher.isVerificationIdentity is true, then show toast
  useEffect(() => {
    const hasNoCustomerInfo = !cartItems?.ownerFullName && !cartItems?.ownerPhoneNumber
    const isPrivateVoucher = cartItems?.voucher?.isVerificationIdentity === true

    if (hasNoCustomerInfo && isPrivateVoucher) {
      showToast(tToast('toast.voucherVerificationIdentity'))
      removeOrderingCustomer()
      removeVoucher()
    }
  }, [
    cartItems?.ownerFullName,
    cartItems?.ownerPhoneNumber,
    cartItems?.voucher?.isVerificationIdentity,
    tToast,
    removeVoucher,
    removeOrderingCustomer
  ])

  // Chuyển tab bên trái (chọn bàn / thông tin giao) — cùng cách SystemMenuTabs đổi tab qua URL
  const handleGoToTab = (tab: 'table' | 'delivery') => {
    setSearchParams({ tab }, { replace: true })
  }

  // "Xóa hết": chỉ bỏ các món (và voucher đi kèm), giữ khách / bàn / loại đơn
  const handleClearItems = () => {
    const ids = (getCartItems()?.orderItems ?? []).map((item) => item.id)
    removeVoucher()
    ids.forEach((id) => removeOrderingItem(id))
  }

  const itemCount = (cartItems?.orderItems ?? []).reduce((sum, item) => sum + (item.quantity || 0), 0)
  const hasItems = (cartItems?.orderItems?.length ?? 0) > 0
  const showCreateCustomer =
    hasItems &&
    (!cartItems?.ownerFullName || !cartItems?.ownerPhoneNumber || cartItems?.ownerRole !== Role.CUSTOMER)

  // Thiếu bàn / thông tin giao: thay nút Tạo đơn bị khoá bằng nút đi điền luôn
  const missingTable = cartItems?.type === OrderTypeEnum.AT_TABLE && !cartItems?.table
  const missingDelivery = cartItems?.type === OrderTypeEnum.DELIVERY && !isDeliveryInfoComplete(cartItems)

  const grandTotal = hasCustomPriceItems
    ? (cartItems?.orderItems ?? []).reduce((sum, i) => sum + (i.customPrice ?? 0) * i.quantity, 0)
    : cartTotals.finalTotal + deliveryFee.deliveryFee
  // Chỉ hiện "Tạm tính" khi có dòng giảm giá / phí làm tổng khác tạm tính
  const hasBreakdown =
    !hasCustomPriceItems &&
    (cartTotals.promotionDiscount > 0 ||
      cartTotals.voucherDiscount > 0 ||
      cartItems?.type === OrderTypeEnum.DELIVERY)

  return (
    <motion.div
      initial={{ x: 100, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      className="flex flex-col z-30 fixed right-0 top-14 h-[calc(100vh-3.5rem)] w-full md:w-[26%] xl:w-[25%] shadow-lg overflow-hidden bg-background transition-all duration-300"
    >
      {/* Đầu giỏ: tiêu đề + số món + xoá hết */}
      <div className="flex gap-1.5 items-center px-3 pt-3 pb-1 shrink-0">
        <span className="text-base font-bold">{t('menu.cartTitle')}</span>
        {hasItems && (
          <span className="text-sm text-muted-foreground">· {t('menu.cartItemCount', { n: itemCount })}</span>
        )}
        <div className="flex-1" />
        {hasItems && (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="ghost" size="sm" className="h-8 text-[13px] font-normal text-muted-foreground">
                {t('order.deleteAll')}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{t('menu.clearCartConfirmTitle')}</AlertDialogTitle>
                <AlertDialogDescription>{t('menu.clearCartConfirmDescription')}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{tCommon('common.cancel')}</AlertDialogCancel>
                <AlertDialogAction
                  className="bg-destructive hover:bg-destructive/90"
                  onClick={handleClearItems}
                >
                  {t('order.deleteAll')}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </div>

      <ScrollArea className="flex-1 p-0 scrollbar-hidden">
        {/* Loại đơn, bàn / giao hàng, khách */}
        <div className="flex flex-col gap-2.5 px-3 pt-1 pb-3 border-b">
          <OrderTypeSegmented />
          <CartFulfillmentRow onGoToTab={handleGoToTab} />
          <CustomerSearchInput compact />
          {showCreateCustomer && <CreateCustomerDialog triggerVariant="link" />}
        </div>

        {/* Danh sách món */}
        {/* Mỗi món là một thẻ nhẹ, cách nhau 6px */}
        <div className="flex flex-col gap-1.5 px-3 py-2">
          <AnimatePresence>
            {hasItems ? (
              cartItems?.orderItems?.map((item, index) => (
                <motion.div
                  key={item.id}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, x: -100 }}
                  transition={{ delay: index * 0.1 }}
                  className="p-0 bg-transparent border-0"
                >
                  {item.isCustomPrice ? (
                    <CustomPriceCartItem
                      item={item}
                      onPriceChange={(v) => updateOrderingItemCustomPrice(item.id, v)}
                      onRemove={() => handleRemoveCartItem(item.id)}
                      highlight={recentlyAddedIds.includes(item.id)}
                    />
                  ) : (
                    <SystemCartItemRow
                      item={item}
                      unitPrice={displayItems.find(di => di.slug === item.slug)?.finalPrice ?? 0}
                      onRemove={() => handleRemoveCartItem(item.id)}
                      highlight={recentlyAddedIds.includes(item.id)}
                    />
                  )}
                </motion.div>
              ))
            ) : (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="flex flex-col items-center justify-center min-h-[12rem] gap-2 text-muted-foreground"
              >
                <div className="p-2 rounded-full bg-muted/30">
                  <ShoppingCart className="w-10 h-10" />
                </div>
                <p className="text-sm text-center">{t('menu.cartEmptyDescription')}</p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </ScrollArea>

      {/* Chân giỏ: ghi chú đơn, voucher, tổng, nút tạo đơn */}
      {hasItems && cartItems ? (
        <motion.div
          initial={{ y: 20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          className="flex z-10 flex-col gap-2.5 p-3 border-t backdrop-blur-sm shrink-0 bg-background/95"
        >
          <div className="overflow-hidden rounded-md border">
            <CartOrderNoteRow key={cartItems.id} note={cartItems.description ?? ''} />
          </div>
          {/* Voucher đứng riêng: component dùng chung đã có nền/khoảng cách riêng, đặt chung
              khung với ghi chú đơn sẽ thành khung lồng khung */}
          {!hasCustomPriceItems && <StaffVoucherListSheet />}

          {cartItems.voucher && (
            <Badge variant="outline" className="self-start px-1.5 text-[11px] font-medium border-primary text-primary">
              {(() => {
                const voucher = cartItems.voucher
                if (!voucher) return null

                const { type, value, applicabilityRule: rule } = voucher

                // Mô tả phần giá trị khuyến mãi
                const discountValueText =
                  type === VOUCHER_TYPE.PERCENT_ORDER
                    ? tVoucher('voucher.percentDiscount', { value }) // "Giảm {value}%"
                    : type === VOUCHER_TYPE.FIXED_VALUE
                      ? tVoucher('voucher.fixedDiscount', { value: formatCurrency(value) }) // "Giảm {value}₫"
                      : type === VOUCHER_TYPE.SAME_PRICE_PRODUCT
                        ? tVoucher('voucher.samePriceProduct', { value: formatCurrency(value) }) // "Đồng giá {value}₫"
                        : ''

                // Mô tả điều kiện áp dụng (rule)
                const ruleText =
                  rule === APPLICABILITY_RULE.ALL_REQUIRED
                    ? tVoucher(
                      type === VOUCHER_TYPE.SAME_PRICE_PRODUCT
                        ? 'voucher.requireAllSamePrice'
                        : type === VOUCHER_TYPE.PERCENT_ORDER
                          ? 'voucher.requireAllPercent'
                          : 'voucher.requireAllFixed'
                    )
                    : rule === APPLICABILITY_RULE.AT_LEAST_ONE_REQUIRED
                      ? tVoucher(
                        type === VOUCHER_TYPE.SAME_PRICE_PRODUCT
                          ? 'voucher.requireAtLeastOneSamePrice'
                          : type === VOUCHER_TYPE.PERCENT_ORDER
                            ? 'voucher.requireAtLeastOnePercent'
                            : 'voucher.requireAtLeastOneFixed'
                      )
                      : ''

                return `${discountValueText} ${ruleText}`
              })()}
            </Badge>
          )}

          {/* Tổng: chỉ hiện tạm tính và các dòng giảm giá / phí khi có */}
          <div className="flex flex-col gap-1 text-sm tabular-nums">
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
                    <span>{t('order.voucherDiscount')}</span>
                    <span>−{formatCurrency(cartTotals.voucherDiscount)}</span>
                  </div>
                )}
                {cartItems.type === OrderTypeEnum.DELIVERY && (
                  <div className="flex justify-between text-muted-foreground">
                    <span>{t('order.deliveryFee')}</span>
                    <span>{formatCurrency(deliveryFee.deliveryFee)}</span>
                  </div>
                )}
              </>
            )}
            <div className={`flex justify-between items-baseline ${hasBreakdown ? 'pt-1.5 mt-1 border-t' : ''}`}>
              <span className="font-semibold">{t('order.grandTotalPayment')}</span>
              <span className="text-2xl font-bold text-primary">{formatCurrency(grandTotal)}</span>
            </div>
          </div>

          {missingTable || missingDelivery ? (
            <Button
              variant="outline"
              className="w-full h-11 text-sm font-bold rounded-full border-2 border-primary text-primary hover:text-primary"
              onClick={() => handleGoToTab(missingTable ? 'table' : 'delivery')}
            >
              {missingTable ? t('menu.selectTableToCreateOrder') : t('menu.enterDeliveryInfoToCreateOrder')}
            </Button>
          ) : (
            <CreateOrderDialog
              disabled={!cartItems || hasUnpricedCustomItems}
              disabledText={hasUnpricedCustomItems ? t('menu.enterCustomPriceFirst') : undefined}
              totalAmount={cartTotals.finalTotal + deliveryFee.deliveryFee}
              deliveryFee={deliveryFee.deliveryFee}
            />
          )}
        </motion.div>
      ) : null}
    </motion.div>
  )
}
