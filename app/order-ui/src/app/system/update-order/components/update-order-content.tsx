import { ShoppingCart } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { Button, ScrollArea } from '@/components/ui'
import { OrderTypeInUpdateOrderSelect, PickupTimeSelectInUpdateOrder } from '@/components/app/select'
import { calculateOrderItemDisplay, calculatePlacedOrderTotals, formatCurrency, showErrorToastMessage, showToast, transformOrderItemToOrderDetail } from '@/utils'
import { IOrderItem, IVoucherProduct, OrderStatus, OrderTypeEnum } from '@/types'
import { StaffVoucherListSheetInUpdateOrderWithLocalStorage } from '@/components/app/sheet'
import { APPLICABILITY_RULE, VOUCHER_TYPE } from '@/constants'
import { useOrderFlowStore } from '@/stores'
import { CartOrderNoteRow } from '@/components/app/input'
import { StaffConfirmUpdateOrderDialog, DeleteLastOrderItemDialog } from '@/components/app/dialog'
import { useIsMobile } from '@/hooks'
import { CustomPriceCartItem, SystemCartItemRow } from '@/app/system/menu/components/system-cart-item-row'
import { CartFulfillmentStatus } from '@/app/system/menu/components/cart-fulfillment-status'
import { CartVoucherBadge } from '@/app/system/menu/components/cart-voucher-badge'

// Sửa đơn trước đây không giới hạn số lượng một món — giữ nguyên (giỏ tạo đơn mặc định 20)
const NO_QUANTITY_LIMIT = Number.MAX_SAFE_INTEGER

interface UpdateOrderContentProps {
    orderType: OrderTypeEnum
    table: string
}

/**
 * Giỏ của màn sửa đơn (nhân viên). Bố cục giống giỏ tạo đơn (cart-content): loại đơn dạng
 * nút bấm, dòng bàn / thông tin giao, thẻ món nhẹ có ghi chú ngay trong thẻ, chân giỏ gọn.
 * Mọi thay đổi ghi vào bản nháp (updateDraft) — chỉ gửi lên server khi bấm "Cập nhật đơn".
 */
export default function UpdateOrderContent({
    orderType,
    table,
}: UpdateOrderContentProps) {
    const { t } = useTranslation(['menu'])
    const { t: tToast } = useTranslation(['toast'])
    const [, setSearchParams] = useSearchParams()
    const {
        updatingData,
        removeDraftItem,
        removeDraftVoucher,
        updateDraftItem,
        updateDraftItemQuantity,
        addDraftNote,
        setDraftDescription,
    } = useOrderFlowStore()
    const isMobile = useIsMobile()

    const draft = updatingData?.updateDraft
    const voucher = draft?.voucher || null
    const voucherSlug = voucher?.slug
    const voucherMaxItems = voucher?.maxItems || 0
    const deliveryFee = draft?.deliveryFee || 0
    const accumulatedPointsToUse = updatingData?.originalOrder?.accumulatedPointsToUse || 0

    // Memoize orderItems để tránh dependency thay đổi
    const orderItems = useMemo(() => draft?.orderItems || [], [draft?.orderItems])

    const isGiftItem = useCallback((item: IOrderItem) => {
        const itemWithGift = item as { isGift?: boolean; product?: { isGift?: boolean }; variant?: { product?: { isGift?: boolean } } }
        return (
            itemWithGift.isGift === true ||
            itemWithGift.product?.isGift === true ||
            itemWithGift.variant?.product?.isGift === true
        )
    }, [])

    const nonGiftOrderItems = useMemo(() =>
        orderItems.filter(item => !isGiftItem(item)),
        [orderItems, isGiftItem]
    )

    // Memoize cartItemQuantity để tránh trigger useEffect không cần thiết khi chỉ thêm gift items
    const cartItemQuantity = useMemo(() =>
        nonGiftOrderItems.reduce((total, item) => total + (item.quantity || 0), 0),
        [nonGiftOrderItems]
    )

    // Memoize calculations để tránh re-render không cần thiết
    const { displayItems, cartTotals } = useMemo(() => {
        const transformed = transformOrderItemToOrderDetail(orderItems)
        const display = calculateOrderItemDisplay(transformed, voucher)
        const totals = calculatePlacedOrderTotals(display, voucher, deliveryFee, accumulatedPointsToUse)
        return {
            displayItems: display,
            cartTotals: totals
        }
    }, [orderItems, voucher, deliveryFee, accumulatedPointsToUse])

    const hasCustomPriceItems = useMemo(
        () => orderItems.some((i) => i.isCustomPrice) ?? false,
        [orderItems]
    )

    const hasUnpricedCustomItems = useMemo(
        () => orderItems.some((i) => i.isCustomPrice === true && !(i.customPrice != null && i.customPrice > 0)),
        [orderItems]
    )

    const handleRemoveOrderItem = (item: IOrderItem) => {
        // 💡 Xóa khỏi store (local) - không gọi API
        removeDraftItem(item.id)
        showToast(tToast('toast.deleteOrderItemSuccess'))
    }

    // Check if the total quantity of products in the cart exceeds the voucher's maxItems
    useEffect(() => {
        if (!voucherSlug || !voucherMaxItems) return
        if (cartItemQuantity > voucherMaxItems) {
            removeDraftVoucher()
            showErrorToastMessage('toast.voucherMaxItemsExceeded')
        }
    }, [
        voucherSlug,
        voucherMaxItems,
        cartItemQuantity,
        removeDraftVoucher,
        nonGiftOrderItems.length,
    ])

    // Món vừa thêm từ menu: nháy nền ~1,2 giây (cùng cách giỏ tạo đơn). Lần render đầu không nháy.
    const [recentlyAddedIds, setRecentlyAddedIds] = useState<string[]>([])
    const prevItemIdsRef = useRef<Set<string> | null>(null)
    const highlightTimerRef = useRef<ReturnType<typeof setTimeout>>()

    useEffect(() => {
        const ids = orderItems.map((item) => item.id)
        const prev = prevItemIdsRef.current
        prevItemIdsRef.current = new Set(ids)
        if (!prev) return
        const added = ids.filter((id) => !prev.has(id))
        if (added.length === 0) return
        setRecentlyAddedIds(added)
        clearTimeout(highlightTimerRef.current)
        highlightTimerRef.current = setTimeout(() => setRecentlyAddedIds([]), 1200)
    }, [orderItems])

    useEffect(() => () => clearTimeout(highlightTimerRef.current), [])

    // Chuyển tab bên trái (chọn bàn / thông tin giao) — cùng cách SystemMenuInUpdateOrderTabs đổi tab qua URL
    const handleGoToTab = (tab: 'table' | 'delivery') => {
        setSearchParams({ tab }, { replace: true })
    }

    // Đơn giá hiển thị của một món (sau khuyến mãi / voucher)
    const getUnitPrice = (item: IOrderItem) => {
        const displayItem = displayItems.find(di => di.productSlug === item.productSlug)

        const original = item.variant?.price || 0
        const priceAfterPromotion = displayItem?.priceAfterPromotion || original
        const finalPrice = displayItem?.finalPrice || priceAfterPromotion

        const isSamePriceVoucher =
            voucher?.type === VOUCHER_TYPE.SAME_PRICE_PRODUCT &&
            voucher?.voucherProducts?.some((vp: IVoucherProduct) => vp.product?.slug === item.productSlug)

        const isAtLeastOneVoucher =
            voucher?.applicabilityRule === APPLICABILITY_RULE.AT_LEAST_ONE_REQUIRED &&
            voucher?.voucherProducts?.some(vp => vp.product?.slug === item.productSlug)

        const hasPromotionDiscount = (displayItem?.promotionDiscount || 0) > 0
        const hasVoucherDiscount = (displayItem?.voucherDiscount || 0) > 0

        return isSamePriceVoucher
            ? finalPrice // đồng giá
            : isAtLeastOneVoucher && hasVoucherDiscount
                ? original - (displayItem?.voucherDiscount || 0)
                : hasPromotionDiscount
                    ? priceAfterPromotion
                    : original
    }

    // Món cuối của đơn: xoá = huỷ đơn, phải qua hộp thoại xác nhận
    const lastItemRemoveSlot = (item: IOrderItem) =>
        orderItems.length === 1
            ? <DeleteLastOrderItemDialog orderItem={item} onSuccess={() => removeDraftItem(item.id)} />
            : undefined

    const isDelivery = orderType === OrderTypeEnum.DELIVERY
    const itemCount = orderItems.reduce((sum, item) => sum + (item.quantity || 0), 0)
    const hasItems = orderItems.length > 0

    // Thiếu bàn / địa chỉ giao: thay nút Cập nhật bị khoá bằng nút đi điền luôn
    const missingTable = orderType === OrderTypeEnum.AT_TABLE && !table
    const missingDelivery = isDelivery && !draft?.deliveryAddress

    const grandTotal = hasCustomPriceItems
        ? orderItems.reduce((sum, i) => sum + (i.customPrice ?? 0) * i.quantity, 0)
        : cartTotals?.finalTotal || 0
    // Chỉ hiện "Tạm tính" khi có dòng giảm giá / phí làm tổng khác tạm tính
    const hasBreakdown =
        !hasCustomPriceItems &&
        ((cartTotals?.promotionDiscount || 0) > 0 ||
            (cartTotals?.voucherDiscount || 0) > 0 ||
            accumulatedPointsToUse > 0 ||
            isDelivery)

    return (
        <div
            className={`flex flex-col ${isMobile
                ? 'w-screen max-w-none -mx-2 sm:-mx-6 sm:px-6 min-h-[50vh] border-t border-b bg-background'
                : 'z-30 fixed right-0 top-14 h-[calc(100vh-3.5rem)] w-full md:w-[26%] xl:w-[25%] shadow-lg overflow-hidden bg-background transition-all duration-300'
                }`}
        >
            {/* Đầu giỏ: tiêu đề + số món */}
            <div className="flex gap-1.5 items-center px-3 pt-3 pb-1 shrink-0">
                <span className="text-base font-bold">{t('menu.editOrderCartTitle')}</span>
                {hasItems && (
                    <span className="text-sm text-muted-foreground">· {t('menu.cartItemCount', { n: itemCount })}</span>
                )}
            </div>

            <ScrollArea className={isMobile ? 'overflow-y-auto p-0 max-h-[45vh] min-h-[200px]' : 'flex-1 p-0 scrollbar-hidden'}>
                {/* Loại đơn, bàn / giao hàng / giờ lấy */}
                <div className="flex flex-col gap-2.5 px-3 pt-1 pb-3 border-b">
                    <OrderTypeInUpdateOrderSelect typeOrder={orderType} variant="segmented" />
                    {orderType === OrderTypeEnum.TAKE_OUT ? (
                        <PickupTimeSelectInUpdateOrder orderType={orderType} pickupTime={updatingData?.originalOrder?.timeLeftTakeOut} />
                    ) : (
                        <CartFulfillmentStatus
                            isDelivery={isDelivery}
                            isReady={isDelivery ? !missingDelivery : !missingTable}
                            label={isDelivery ? draft?.deliveryAddress : t('menu.tableLabel', { name: draft?.tableName || table })}
                            onGoToTab={handleGoToTab}
                        />
                    )}
                </div>

                {/* Danh sách món — mỗi món là một thẻ nhẹ, cách nhau 6px */}
                <div className="flex flex-col gap-1.5 px-3 py-2">
                    <AnimatePresence>
                        {hasItems ? (
                            orderItems.map((item: IOrderItem, index: number) => (
                                <motion.div
                                    // Key theo id: đơn có thể có nhiều món giống nhau (cùng sản phẩm, size)
                                    key={item.id || `${item.productSlug}-${item.variant?.slug || 'default'}-${index}`}
                                    initial={{ opacity: 0, y: 20 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, x: -100 }}
                                    transition={{ duration: 0.25, ease: 'easeInOut' }}
                                    className="p-0 bg-transparent border-0"
                                >
                                    {item.isCustomPrice ? (
                                        <CustomPriceCartItem
                                            item={item}
                                            onPriceChange={(v) => updateDraftItem(item.id, { customPrice: v, originalPrice: v })}
                                            onRemove={() => handleRemoveOrderItem(item)}
                                            onSaveNote={addDraftNote}
                                            removeSlot={lastItemRemoveSlot(item)}
                                            highlight={recentlyAddedIds.includes(item.id)}
                                        />
                                    ) : (
                                        <SystemCartItemRow
                                            item={item}
                                            unitPrice={getUnitPrice(item)}
                                            onRemove={() => handleRemoveOrderItem(item)}
                                            onQuantityChange={updateDraftItemQuantity}
                                            onSaveNote={addDraftNote}
                                            maxQuantity={NO_QUANTITY_LIMIT}
                                            removeSlot={lastItemRemoveSlot(item)}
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

            {/* Chân giỏ: ghi chú đơn, voucher, tổng, nút cập nhật */}
            {hasItems && (
                <motion.div
                    initial={{ y: 20, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    className={`flex flex-col gap-2.5 p-3 border-t ${isMobile ? 'bg-background' : 'z-10 backdrop-blur-sm shrink-0 bg-background/95'}`}
                >
                    <div className="overflow-hidden rounded-md border">
                        <CartOrderNoteRow
                            key={draft?.slug}
                            note={draft?.description ?? ''}
                            onSave={setDraftDescription}
                        />
                    </div>
                    {!hasCustomPriceItems && <StaffVoucherListSheetInUpdateOrderWithLocalStorage />}

                    {voucher && <CartVoucherBadge voucher={voucher} />}

                    {/* Tổng: chỉ hiện tạm tính và các dòng giảm giá / phí khi có */}
                    <div className="flex flex-col gap-1 text-sm tabular-nums">
                        {hasBreakdown && (
                            <>
                                <div className="flex justify-between text-muted-foreground">
                                    <span>{t('order.tempTotal')}</span>
                                    <span>{formatCurrency(cartTotals?.subTotalBeforeDiscount || 0)}</span>
                                </div>
                                {(cartTotals?.promotionDiscount || 0) > 0 && (
                                    <div className="flex justify-between text-green-700">
                                        <span>{t('order.promotionDiscount')}</span>
                                        <span>−{formatCurrency(cartTotals?.promotionDiscount || 0)}</span>
                                    </div>
                                )}
                                {(cartTotals?.voucherDiscount || 0) > 0 && (
                                    <div className="flex justify-between text-green-700">
                                        <span>{t('order.voucherDiscount')}</span>
                                        <span>−{formatCurrency(cartTotals?.voucherDiscount || 0)}</span>
                                    </div>
                                )}
                                {accumulatedPointsToUse > 0 && (
                                    <div className="flex justify-between text-green-700">
                                        <span>{t('order.accumulatedPointsToUse')}</span>
                                        <span>−{formatCurrency(accumulatedPointsToUse)}</span>
                                    </div>
                                )}
                                {isDelivery && (
                                    <div className="flex justify-between text-muted-foreground">
                                        <span>{t('order.deliveryFee')}</span>
                                        <span>{formatCurrency(deliveryFee)}</span>
                                    </div>
                                )}
                            </>
                        )}
                        <div className={`flex justify-between items-baseline ${hasBreakdown ? 'pt-1.5 mt-1 border-t' : ''}`}>
                            <span className="font-semibold">{t('order.grandTotalPayment')}</span>
                            <span className="text-2xl font-bold text-primary">{formatCurrency(grandTotal)}</span>
                        </div>
                    </div>

                    {updatingData?.originalOrder?.status === OrderStatus.PENDING && (
                        missingTable || missingDelivery ? (
                            <Button
                                variant="outline"
                                className="w-full h-11 text-sm font-bold rounded-full border-2 border-primary text-primary hover:text-primary"
                                onClick={() => handleGoToTab(missingTable ? 'table' : 'delivery')}
                            >
                                {missingTable ? t('menu.selectTableToUpdateOrder') : t('menu.enterDeliveryInfoToUpdateOrder')}
                            </Button>
                        ) : (
                            <StaffConfirmUpdateOrderDialog
                                disabled={hasUnpricedCustomItems}
                                disabledText={hasUnpricedCustomItems ? t('menu.enterCustomPriceFirst') : undefined}
                            />
                        )
                    )}
                </motion.div>
            )}
        </div>
    )
}
