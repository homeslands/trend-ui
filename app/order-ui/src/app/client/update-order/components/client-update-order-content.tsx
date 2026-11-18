import { useEffect, useMemo, useRef, useState } from 'react'
import { ShoppingCart } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { motion, AnimatePresence } from 'framer-motion'

import { ScrollArea } from '@/components/ui'
import { ClientTableSelectInUpdateOrder, OrderTypeInUpdateOrderSelect, PickupTimeSelectInUpdateOrder } from '@/components/app/select'
import { calculateOrderItemDisplay, calculatePlacedOrderTotals, formatCurrency, showErrorToastMessage, transformOrderItemToOrderDetail } from '@/utils'
import { IOrderItem, OrderStatus, OrderTypeEnum } from '@/types'
import { ClientVoucherListSheetInUpdateOrderWithLocalStorage } from '@/components/app/sheet'
import { APPLICABILITY_RULE, VOUCHER_TYPE } from '@/constants'
import { useOrderFlowStore } from '@/stores'
import { CartOrderNoteRow } from '@/components/app/input'
import { ClientConfirmUpdateOrderDialog, RemoveOrderItemInUpdateOrderDialog } from '@/components/app/dialog'
import { useIsMobile } from '@/hooks'
import { SystemCartItemRow } from '@/app/system/menu/components/system-cart-item-row'
import { CartFulfillmentStatus } from '@/app/system/menu/components/cart-fulfillment-status'
import { CartVoucherBadge } from '@/app/system/menu/components/cart-voucher-badge'

// Sửa đơn trước đây không giới hạn số lượng một món — giữ nguyên
const NO_QUANTITY_LIMIT = Number.MAX_SAFE_INTEGER

interface ClientUpdateOrderContentProps {
    orderType: OrderTypeEnum
    table: string
}

/**
 * Khung đơn của màn sửa đơn (khách). Cùng bố cục với màn sửa đơn của nhân viên: loại đơn dạng
 * nút bấm, bàn / thông tin giao, thẻ món nhẹ có ghi chú ngay trong thẻ, chân giỏ gọn.
 * Mọi thay đổi ghi vào bản nháp (updateDraft) — chỉ gửi lên server khi bấm "Cập nhật đơn".
 */
export default function ClientUpdateOrderContent({
    orderType,
    table,
}: ClientUpdateOrderContentProps) {
    const { t } = useTranslation(['menu'])

    const isMobile = useIsMobile()
    const {
        updatingData,
        setDraftTable,
        removeDraftVoucher,
        updateDraftItemQuantity,
        addDraftNote,
        setDraftDescription,
    } = useOrderFlowStore()

    const draft = updatingData?.updateDraft
    const voucher = draft?.voucher || null
    const voucherSlug = voucher?.slug
    const voucherMaxItems = voucher?.maxItems || 0
    const orderItems = useMemo(() => draft?.orderItems || [], [draft?.orderItems])
    const cartItemQuantity = orderItems.reduce((total, item) => total + (item.quantity || 0), 0)
    const deliveryFee = updatingData?.originalOrder?.deliveryFee || 0
    const accumulatedPointsToUse = updatingData?.originalOrder?.accumulatedPointsToUse || 0
    const transformedOrderItems = transformOrderItemToOrderDetail(orderItems)
    const displayItems = calculateOrderItemDisplay(transformedOrderItems, voucher)
    const cartTotals = calculatePlacedOrderTotals(displayItems, voucher, deliveryFee, accumulatedPointsToUse)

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

    // Đơn giá hiển thị của một món (sau khuyến mãi / voucher)
    const getUnitPrice = (item: IOrderItem) => {
        const displayItem = displayItems.find(di => di.slug === item.slug)
        const original = item.originalPrice || 0
        const priceAfterPromotion = displayItem?.priceAfterPromotion || 0
        const finalPrice = displayItem?.finalPrice || 0

        const isSamePriceVoucher =
            voucher?.type === VOUCHER_TYPE.SAME_PRICE_PRODUCT &&
            voucher?.voucherProducts?.some(vp => vp.product?.slug === item.productSlug)

        const isAtLeastOneVoucher =
            voucher?.applicabilityRule === APPLICABILITY_RULE.AT_LEAST_ONE_REQUIRED &&
            voucher?.voucherProducts?.some(vp => vp.product?.slug === item.productSlug)

        const hasVoucherDiscount = (displayItem?.voucherDiscount ?? 0) > 0
        const hasPromotionDiscount = (displayItem?.promotionDiscount ?? 0) > 0

        return isSamePriceVoucher
            ? finalPrice // đồng giá
            : isAtLeastOneVoucher && hasVoucherDiscount
                ? original - (displayItem?.voucherDiscount || 0)
                : hasPromotionDiscount
                    ? priceAfterPromotion
                    : original
    }

    const isDelivery = orderType === OrderTypeEnum.DELIVERY
    const deliveryAddress = draft?.deliveryTo?.formattedAddress || draft?.deliveryAddress
    const itemCount = orderItems.reduce((sum, item) => sum + (item.quantity || 0), 0)
    const hasItems = orderItems.length > 0
    const voucherDiscount = cartTotals?.voucherDiscount || 0
    // Chỉ hiện "Tạm tính" khi có dòng giảm giá / phí làm tổng khác tạm tính
    const hasBreakdown =
        (cartTotals?.promotionDiscount || 0) > 0 ||
        voucherDiscount > 0 ||
        accumulatedPointsToUse > 0 ||
        isDelivery

    return (
        <div
            className={`flex flex-col ${isMobile
                ? 'w-screen max-w-none -mx-4 sm:-mx-6 px-4 sm:px-6 min-h-[50vh] border-t border-b bg-background'
                : 'z-30 fixed right-0 top-14 h-[calc(100vh-3.5rem)] w-full md:w-[30%] xl:w-[30%] shadow-lg overflow-hidden bg-background transition-all duration-300'
                }`}
        >
            {/* Đầu khung: tiêu đề + số món */}
            <div className="flex gap-1.5 items-center px-3 pt-3 pb-1 shrink-0">
                <span className="text-base font-bold">{t('menu.editOrderCartTitle')}</span>
                {hasItems && (
                    <span className="text-sm text-muted-foreground">· {t('menu.cartItemCount', { n: itemCount })}</span>
                )}
            </div>

            <ScrollArea className={isMobile ? 'overflow-y-auto p-0 max-h-[45vh] min-h-[200px]' : 'flex-1 p-0 scrollbar-hidden'}>
                {/* Loại đơn, bàn / giờ lấy / thông tin giao */}
                <div className="flex flex-col gap-2.5 px-3 pt-1 pb-3 border-b">
                    <OrderTypeInUpdateOrderSelect typeOrder={orderType} variant="segmented" />
                    {orderType === OrderTypeEnum.AT_TABLE ? (
                        <ClientTableSelectInUpdateOrder tableOrder={updatingData?.originalOrder?.table} orderType={orderType} onTableSelect={setDraftTable} />
                    ) : (
                        // Chỉ hiện cho đơn mang đi (tự ẩn với loại khác)
                        <PickupTimeSelectInUpdateOrder orderType={orderType} pickupTime={updatingData?.originalOrder?.timeLeftTakeOut} />
                    )}
                    {/* Địa chỉ giao sửa ở tab "Địa chỉ" bên menu (tự mở khi chọn giao hàng) */}
                    {isDelivery && (
                        <CartFulfillmentStatus
                            isDelivery
                            isReady={!!draft?.deliveryAddress}
                            label={[deliveryAddress, draft?.deliveryPhone].filter(Boolean).join(' · ')}
                        />
                    )}
                </div>

                {/* Danh sách món — mỗi món là một thẻ nhẹ, cách nhau 6px */}
                <div className="flex flex-col gap-1.5 px-3 py-2">
                    <AnimatePresence>
                        {hasItems ? (
                            orderItems.map((item: IOrderItem) => (
                                <motion.div
                                    key={item.id || item.slug}
                                    initial={{ opacity: 0, y: 20 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, x: -100 }}
                                    transition={{ duration: 0.25, ease: 'easeInOut' }}
                                    className="p-0 bg-transparent border-0"
                                >
                                    <SystemCartItemRow
                                        item={item}
                                        unitPrice={getUnitPrice(item)}
                                        // Xoá đi qua hộp thoại xác nhận (món cuối = huỷ đơn)
                                        onRemove={() => undefined}
                                        removeSlot={
                                            <RemoveOrderItemInUpdateOrderDialog
                                                orderItem={item}
                                                totalOrderItems={orderItems.length}
                                            />
                                        }
                                        onQuantityChange={updateDraftItemQuantity}
                                        onSaveNote={addDraftNote}
                                        maxQuantity={NO_QUANTITY_LIMIT}
                                        highlight={recentlyAddedIds.includes(item.id)}
                                    />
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

            {/* Chân khung: ghi chú đơn, voucher, tổng, nút cập nhật */}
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
                    <ClientVoucherListSheetInUpdateOrderWithLocalStorage />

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
                                {voucherDiscount > 0 && (
                                    <>
                                        <div className="flex justify-between text-green-700">
                                            <span>{t('order.voucherDiscount')}</span>
                                            <span>−{formatCurrency(voucherDiscount)}</span>
                                        </div>
                                        <span className="text-xs text-muted-foreground">({t('order.partialAppliedNote')})</span>
                                    </>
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
                            <span className="text-2xl font-bold text-primary">{formatCurrency(cartTotals?.finalTotal || 0)}</span>
                        </div>
                    </div>

                    {updatingData?.originalOrder?.status === OrderStatus.PENDING && (
                        <ClientConfirmUpdateOrderDialog
                            disabled={
                                (orderType === OrderTypeEnum.AT_TABLE && !table) ||
                                (isDelivery && !draft?.deliveryAddress)
                            }
                        />
                    )}
                </motion.div>
            )}
        </div>
    )
}
