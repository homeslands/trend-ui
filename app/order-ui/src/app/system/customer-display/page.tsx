import { useCallback, useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { User, Phone, MapPin, FileText, QrCode, AlertCircle } from "lucide-react"

import { Badge } from "@/components/ui"
import { calculateCartItemDisplay, calculateCartTotals, calculateOrderItemDisplay, calculatePlacedOrderTotals, formatCurrency, transformOrderItemToOrderDetail } from "@/utils"
import { OrderSuccess, Logo } from "@/assets/images"
import { useCustomerDisplaySignalStore, useOrderFlowStore, OrderFlowStep } from "@/stores"
import { PaymentMethod, paymentStatus, VOUCHER_TYPE } from "@/constants"
import { useOrderBySlug } from "@/hooks"
import { OrderStatus, OrderTypeEnum, IOrderItem, IOrderDetail } from "@/types"
import { IDisplayCartItem, IDisplayOrderItem } from "@/types/dish.type"
import { CustomerDisplayCountdown } from "@/components/app/countdown"
import { PAYMENT_WINDOW_SECONDS } from "@/components/app/countdown/customer-display-countdown"
import { maskPhoneNumber, pickOrderForSlug, shortenAddress, sumDiscounts } from "./utils"
import { useCustomerDisplaySync } from "./use-customer-display-sync"

export default function CustomerDisplayPage() {
    const { t } = useTranslation("menu")
    const {
        orderingData,
        paymentData,
        updatingData,
        currentStep,
        isHydrated: orderFlowIsHydrated,
        clearUpdatingData,
        clearPaymentData,
        setOrderFromAPI,
        updateQrCode
    } = useOrderFlowStore()

    const cartIsHydrated = orderFlowIsHydrated
    // Get updating data from Order Flow Store
    const updateDraft = updatingData?.updateDraft
    const updateOrderIsHydrated = orderFlowIsHydrated && currentStep === OrderFlowStep.UPDATING

    // Get payment data from Order Flow Store
    // Lấy orderSlug và paymentMethod từ paymentData hoặc updatingData (nếu đang ở updating step)
    const orderSlug = paymentData?.orderSlug || updateDraft?.slug || ''
    const paymentMethod = paymentData?.paymentMethod || updateDraft?.paymentMethod || null
    const paymentQrCode = paymentData?.qrCode || ''
    const [isExpired, setIsExpired] = useState<boolean>(false)
    const [isPolling, setIsPolling] = useState<boolean>(false)
    const expiredTimerRef = useRef<NodeJS.Timeout | null>(null) // Timer dọn phiên đã hết hạn
    const qrCodeSetRef = useRef<boolean>(false) // Track if QR code has been set to avoid repeated calls
    const timeDefaultExpired = "Sat Jan 01 2000 07:00:00 GMT+0700 (Indochina Time)" // Khi order không tồn tại

    // Fetch order từ API để polling (giống payment-page)
    // Sử dụng orderSlug từ paymentData hoặc updatingData để polling
    // Luôn fetch khi có orderSlug để đảm bảo polling có data
    const shouldFetchOrder = (currentStep === OrderFlowStep.PAYMENT || currentStep === OrderFlowStep.UPDATING) && 
        orderSlug && 
        orderSlug.trim() !== '' && 
        (paymentData || updatingData) // Fetch khi có payment data hoặc updating data
    const { data: order, refetch: refetchOrder, isLoading: isOrderLoading } = useOrderBySlug(shouldFetchOrder ? orderSlug : '', { ignoreGlobalError: true })
    const orderDataFromAPI = shouldFetchOrder ? pickOrderForSlug(order?.result, orderSlug) : null
    
    // Ưu tiên dùng orderData từ paymentData.orderData hoặc updatingData.originalOrder, fallback về API
    // `orderSlug` ở màn này lấy từ chính `paymentData.orderSlug`, nên lọc qua `pickOrderForSlug`
    // chính là khẳng định bất biến "orderData phải thuộc đúng đơn đang thanh toán". Bản ghi
    // localStorage cũ (hoặc bất kỳ đường ghi nào sót lại) vi phạm bất biến đó sẽ bị bỏ thay vì
    // đem tên/SĐT/địa chỉ và QR của khách trước lên màn hình công cộng (TRE-476).
    const paymentOrderData = pickOrderForSlug(paymentData?.orderData, orderSlug)
    const updatingOrderData = updatingData?.originalOrder
    const orderData = paymentData 
        ? (paymentOrderData || orderDataFromAPI) 
        : updatingData 
        ? (updatingOrderData || orderDataFromAPI)
        : null

    const deliveryFee = orderData?.deliveryFee || 0
    const accumulatedPointsToUse = orderData?.accumulatedPointsToUse || 0

    // Transform order items cho update phase
    const transformedOrderItems = updateDraft ? transformOrderItemToOrderDetail(updateDraft.orderItems || []) : []

    // Computed values - Ưu tiên theo logic: payment store → update store → cart
    // Determine data source priority based on current step and available data
    const determineDataSource = () => {
        // Priority 1: Payment data (đang ở PAYMENT step và còn payment data)
        if (currentStep === OrderFlowStep.PAYMENT && 
            paymentData && // Chỉ khi còn payment data
            paymentData?.orderSlug && 
            paymentData.orderSlug.trim() !== '') {
            // Có orderData trong store hoặc từ API
            if (paymentOrderData || orderDataFromAPI) {
                return 'payment'
            }
        }

        // Priority 2: Update order data (đang ở UPDATING step)
        if (currentStep === OrderFlowStep.UPDATING && 
            updateOrderIsHydrated && 
            updateDraft && 
            updateDraft.orderItems && 
            Array.isArray(updateDraft.orderItems) && 
            updateDraft.orderItems.length > 0) {
            return 'updateOrderStore'
        }

        // Priority 3: Cart data (đang ở ORDERING step)
        if (currentStep === OrderFlowStep.ORDERING && 
            cartIsHydrated && 
            orderingData?.orderItems && 
            orderingData.orderItems.length > 0) {
            return 'cart'
        }

        return 'none'
    }

    const dataSource = determineDataSource()

    // Check if we're in payment flow but order data is still loading
    const isPaymentFlowLoading = dataSource === 'payment' && isOrderLoading && !paymentOrderData

    // Only show QR code when using payment as data source
    const rawQrCode = dataSource === 'payment' 
        ? (paymentQrCode || paymentData?.qrCode || orderData?.payment?.qrCode || '') 
        : ''

    // Get orderItems from dataSource - prioritize from store
    const currentOrderItems = (() => {
        switch (dataSource) {
            case 'payment':
                // Ưu tiên từ paymentData.orderData, fallback về orderData từ API
                return paymentOrderData?.orderItems || orderDataFromAPI?.orderItems || []
            case 'cart':
                return orderingData?.orderItems || []
            case 'updateOrderStore':
                return updateDraft?.orderItems || []
            default:
                return []
        }
    })()

    // Get voucher from dataSource
    const currentVoucher = (() => {
        switch (dataSource) {
            case 'payment':
                return paymentOrderData?.voucher || orderDataFromAPI?.voucher || null
            case 'cart':
                return orderingData?.voucher || null
            case 'updateOrderStore':
                return updateDraft?.voucher || null
            default:
                return null
        }
    })()

    // Get owner from dataSource
    const currentOwner = (() => {
        switch (dataSource) {
            case 'payment':
                return orderData?.owner || null
            case 'cart':
                return orderingData ? {
                    firstName: orderingData.ownerFullName?.split(' ')[0] || '',
                    lastName: orderingData.ownerFullName?.split(' ').slice(1).join(' ') || '',
                    phonenumber: orderingData.ownerPhoneNumber || ''
                } : null
            case 'updateOrderStore':
                return updateDraft ? {
                    firstName: updateDraft.ownerFullName?.split(' ')[0] || '',
                    lastName: updateDraft.ownerFullName?.split(' ').slice(1).join(' ') || '',
                    phonenumber: updateDraft.ownerPhoneNumber || ''
                } : null
            default:
                return null
        }
    })()

    // Get type from dataSource
    const currentType = (() => {
        switch (dataSource) {
            case 'payment':
                return orderData?.type || null
            case 'cart':
                return orderingData?.type || null
            case 'updateOrderStore':
                return updateDraft?.type || null
            default:
                return null
        }
    })()

    // Get table from dataSource
    const currentTable = (() => {
        switch (dataSource) {
            case 'payment':
                return orderData?.table || null
            case 'cart':
                return orderingData ? { name: orderingData.tableName } : null
            case 'updateOrderStore':
                return updateDraft ? { name: updateDraft.tableName } : null
            default:
                return null
        }
    })()

    // Get description from dataSource
    const currentDescription = (() => {
        switch (dataSource) {
            case 'payment':
                return orderData?.description || null
            case 'cart':
                return orderingData?.description || null
            case 'updateOrderStore':
                return updateDraft?.description || null
            default:
                return null
        }
    })()

    // Get delivery address from dataSource
    const currentDeliveryTo = (() => {
        switch (dataSource) {
            case 'payment':
                return orderData?.deliveryTo || null
            case 'cart':
                return orderingData?.deliveryAddress ? {
                    formattedAddress: orderingData.deliveryAddress
                } : null
            case 'updateOrderStore':
                return updateDraft?.deliveryAddress ? {
                    formattedAddress: updateDraft.deliveryAddress
                } : null
            default:
                return null
        }
    })()

    // Get delivery phone from dataSource
    const currentDeliveryPhone = (() => {
        switch (dataSource) {
            case 'payment':
                return orderData?.deliveryPhone || null
            case 'cart':
                return orderingData?.deliveryPhone || null
            case 'updateOrderStore':
                return updateDraft?.deliveryPhone || null
            default:
                return null
        }
    })()

    // Ở bước thanh toán khách đã soát và xác nhận thông tin từ bước đặt món rồi, nên số
    // điện thoại và địa chỉ đầy đủ không còn tác dụng gì cho họ nữa. Đây lại đúng là bước
    // màn hình đứng lâu nhất và hàng chờ phía sau đông nhất, mà màn hình phụ thì quay ra
    // quầy — nên che bớt. Ở ORDERING/UPDATING vẫn hiện đủ vì đó mới là lúc khách soát,
    // và sai một số nhà là hỏng đơn giao (TRE-476).
    // Thu ngân có thể hé thông tin trong ít giây để khách soát (xem
    // `customer-display-signal.store.ts`). Đếm ngược bằng một interval TỰ TẮT khi hết giờ,
    // để màn hình đứng cả ca không phải nuôi một interval chạy mãi.
    // Màn "đã thanh toán" do CỬA SỔ THU NGÂN báo sang, không phải màn phụ tự đoán.
    // Trước đây màn phụ tự phát hiện bằng polling 2 giây/lần, trong khi màn thu ngân dọn
    // `paymentData` chỉ 200ms sau khi thấy PAID — nên polling bên này gần như không bao giờ
    // kịp và lời cảm ơn hầu như không xuất hiện. Xem `customer-display-signal.store.ts`.
    const paidUntil = useCustomerDisplaySignalStore((state) => state.paidUntil)
    const [paidNow, setPaidNow] = useState<number>(() => Date.now())

    useEffect(() => {
        if (paidUntil == null) return

        setPaidNow(Date.now())
        const interval = setInterval(() => {
            const tick = Date.now()
            setPaidNow(tick)
            if (tick >= paidUntil) clearInterval(interval)
        }, 250)

        return () => clearInterval(interval)
    }, [paidUntil])

    const showOrderSuccess = paidUntil != null && paidNow < paidUntil

    const revealUntil = useCustomerDisplaySignalStore((state) => state.revealUntil)
    const [revealNow, setRevealNow] = useState<number>(() => Date.now())

    useEffect(() => {
        if (revealUntil == null) return

        setRevealNow(Date.now())
        const interval = setInterval(() => {
            const tick = Date.now()
            setRevealNow(tick)
            if (tick >= revealUntil) clearInterval(interval)
        }, 250)

        return () => clearInterval(interval)
    }, [revealUntil])

    const revealSecondsLeft =
        revealUntil == null ? 0 : Math.max(0, Math.ceil((revealUntil - revealNow) / 1000))
    const isRevealed = revealSecondsLeft > 0

    const shouldMaskPersonalInfo = currentStep === OrderFlowStep.PAYMENT && !isRevealed
    const displayOwnerPhone = shouldMaskPersonalInfo
        ? maskPhoneNumber(currentOwner?.phonenumber)
        : currentOwner?.phonenumber
    const displayDeliveryPhone = shouldMaskPersonalInfo
        ? maskPhoneNumber(currentDeliveryPhone)
        : currentDeliveryPhone
    const displayDeliveryAddress = shouldMaskPersonalInfo
        ? shortenAddress(currentDeliveryTo?.formattedAddress)
        : currentDeliveryTo?.formattedAddress

    // Get delivery fee from dataSource
    const currentDeliveryFee = (() => {
        switch (dataSource) {
            case 'payment':
                return orderData?.deliveryFee || 0
            case 'cart':
                // orderingData không có deliveryFee, chỉ có trong orderData từ API
                return 0
            case 'updateOrderStore':
                // updateDraft không có deliveryFee, chỉ có trong orderData từ API
                return 0
            default:
                return 0
        }
    })()

    // Đổi đơn thì QR cũ hết giá trị. Không reset cờ này thì `handlePolling` sẽ bỏ qua
    // QR của đơn mới vĩnh viễn và màn hình phụ tiếp tục hiện QR đơn trước (TRE-476).
    useEffect(() => {
        qrCodeSetRef.current = false
    }, [orderSlug])

    useEffect(() => {
        if (isExpired) {
            setIsPolling(false)
            // Clear Order Flow Store updating data when expired
            if (currentStep === OrderFlowStep.UPDATING && updatingData) {
                clearUpdatingData()
            }
        }
    }, [isExpired, currentStep, updatingData, clearUpdatingData])

    // Hết hạn thanh toán thì BE huỷ đơn, nên màn phụ không giữ lại làm gì: hiện thông báo
    // một nhịp ngắn cho khách hiểu chuyện gì xảy ra rồi dọn phiên và về logo.
    //
    // Điều kiện `createdAt` hợp lệ là phần chịu lực: khi `orderData` chưa kịp về, đồng hồ
    // chạy với mốc mặc định năm 2000 và báo hết hạn ngay ở tick đầu tiên. Dọn phiên lúc đó
    // sẽ giết một phiên thanh toán còn sống — mà `clearPaymentData` thì không hoàn tác được,
    // khác với `isExpired` vốn tự reset khi orderData về (effect ngay bên dưới).
    useEffect(() => {
        if (!isExpired) return
        if (currentStep !== OrderFlowStep.PAYMENT || !paymentData) return

        const createdAt = orderData?.createdAt
        if (!createdAt || createdAt === timeDefaultExpired) return
        if (expiredTimerRef.current) return

        expiredTimerRef.current = setTimeout(() => {
            clearPaymentData()
            expiredTimerRef.current = null
        }, 5000)
    }, [isExpired, currentStep, paymentData, orderData?.createdAt, clearPaymentData])

    // Dọn cả hai timer khi rời trang, tránh setState trên component đã unmount.
    useEffect(() => {
        return () => {
            if (expiredTimerRef.current) clearTimeout(expiredTimerRef.current)
        }
    }, [])

    // Gỡ cờ hết hạn khi nó bị bật NHẦM.
    //
    // Đồng hồ nhận `createdAt` fallback là mốc mặc định năm 2000 khi `orderData` chưa về,
    // nên nó báo hết hạn ngay ở tick đầu tiên. Effect này sinh ra để gỡ cú báo giả đó.
    //
    // Nhưng trước đây nó gỡ cờ cho MỌI đơn có `createdAt` hợp lệ — tức gỡ luôn cả lần hết
    // hạn THẬT, ngay trong cùng một commit. Hậu quả: khối "đơn đã hết hạn" không bao giờ
    // kịp render, màn hình cứ thế nhảy về logo sau 5 giây mà không nói gì với khách.
    // Giờ chỉ gỡ khi đơn THỰC SỰ còn hạn.
    useEffect(() => {
        if (!isExpired) return

        const createdAt = orderData?.createdAt
        if (!createdAt || createdAt === timeDefaultExpired) return

        const elapsedSeconds = (Date.now() - new Date(createdAt).getTime()) / 1000
        if (elapsedSeconds < PAYMENT_WINDOW_SECONDS) {
            setIsExpired(false)
        }
    }, [orderData?.createdAt, isExpired])

    // Start polling when QR code exists and payment is valid, or when payment method is selected (giống payment-page)
    useEffect(() => {
        if (!isExpired && 
            (paymentMethod === PaymentMethod.BANK_TRANSFER ||
             paymentMethod === PaymentMethod.CASH ||
             paymentMethod === PaymentMethod.CREDIT_CARD ||
             paymentMethod === PaymentMethod.POINT)) {
            // Nếu orderData chưa có, start polling ngay để fetch data
            if (!orderData) {
                setIsPolling(true)
                return
            }

            // Check if payment is valid and has QR code (for BANK_TRANSFER)
            const hasValidPaymentAndQr = orderData?.payment?.amount != null &&
                orderData.payment.amount === orderData.subtotal &&
                rawQrCode && rawQrCode.trim() !== ''

            if (hasValidPaymentAndQr) {
                // Case 1: Valid QR code - check if payment is completed
                if (orderData.payment.statusMessage === paymentStatus.COMPLETED) {
                    setIsPolling(false)
                } else {
                    setIsPolling(true)
                }
            } else if (orderData?.payment && orderData.payment.amount !== orderData.subtotal) {
                // Case 2: Payment exists but amount doesn't match - start polling for status updates
                setIsPolling(true)
            } else if (orderData?.payment && !rawQrCode && orderData.payment.amount === orderData.subtotal) {
                // Case 3: Payment exists but no QR code (amount < 2000) - start polling
                setIsPolling(true)
            } else if (!orderData?.payment) {
                // Case 4: No payment exists yet - start polling to wait for payment creation
                setIsPolling(true)
            } else {
                setIsPolling(false)
            }
        } else {
            setIsPolling(false)
        }
    }, [isExpired, orderData, paymentMethod, rawQrCode])

    // Stable polling function (giống payment-page)
    const handlePolling = useCallback(async () => {
        const updatedOrder = await refetchOrder()
        const orderStatus = updatedOrder.data?.result?.status
        const updatedOrderData = updatedOrder.data?.result

        // Sync order data với Order Flow Store (check từ paymentData hoặc updatingData)
        const currentOrderSlug = paymentData?.orderSlug || updateDraft?.slug || ''
        if (updatedOrderData && currentOrderSlug === updatedOrderData.slug) {
            // Chỉ sync vào paymentData nếu đang ở PAYMENT step
            if (currentStep === OrderFlowStep.PAYMENT && paymentData) {
                setOrderFromAPI(updatedOrderData)
            }
            // Nếu đang ở UPDATING step, không sync vào paymentData (vì paymentData = null)
        }

        // Only update QR code if it's not already set and becomes available during polling
        // Cùng lý do với nhánh sync ở trên: `refetchOrder` có thể trả về đơn trước khi thu ngân
        // vừa chuyển đơn, ghi QR đó vào store là đưa QR sai lên màn hình khách (TRE-476).
        if (updatedOrderData?.payment?.qrCode &&
            currentOrderSlug === updatedOrderData.slug &&
            updatedOrderData.payment.qrCode.trim() !== '' &&
            !qrCodeSetRef.current) {
            updateQrCode(updatedOrderData.payment.qrCode)
            qrCodeSetRef.current = true
        }

        if (orderStatus === OrderStatus.PAID) {
            // Sync orderData vào store TRƯỚC KHI hiển thị success để đảm bảo data được update
            const currentOrderSlug = paymentData?.orderSlug || updateDraft?.slug || ''
            if (updatedOrderData && currentOrderSlug === updatedOrderData.slug) {
                // Chỉ sync vào paymentData nếu đang ở PAYMENT step
                if (currentStep === OrderFlowStep.PAYMENT && paymentData) {
                    setOrderFromAPI(updatedOrderData)
                }
            }
            
            // Không tự dựng màn cảm ơn ở đây nữa, cũng không tự dọn `paymentData`: cả hai
            // đều do cửa sổ thu ngân quyết định. Ở đây chỉ dừng polling.
            return true // Signal to stop polling
        } else {
            return false // Continue polling
        }
    }, [refetchOrder, updateDraft?.slug, currentStep, paymentData, setOrderFromAPI, updateQrCode])

    // Polling order status every 2 seconds (giống payment-page)
    useEffect(() => {   
        let pollingInterval: NodeJS.Timeout | null = null

        if (isPolling) {
            pollingInterval = setInterval(async () => {
                const shouldStop = await handlePolling()
                if (shouldStop && pollingInterval) {
                    clearInterval(pollingInterval)
                }
            }, 2000)
        }

        return () => {
            if (pollingInterval) {
                clearInterval(pollingInterval)
            }
        }
    }, [isPolling, handlePolling])


    // Đồng bộ với cửa sổ thu ngân; xem hook để biết vì sao phải xử lý localStorage.clear().
    useCustomerDisplaySync()

    // Tính toán displayItems và cartTotals dựa trên dataSource đã xác định
    const displayItems: (IDisplayCartItem | IDisplayOrderItem)[] | null = (() => {
        switch (dataSource) {
            case 'payment': {
                // Get orderItems from orderData (đã ưu tiên paymentData.orderData)
                // Ở payment phase, currentOrderItems là IOrderDetail[] từ API
                const orderItemsToDisplay = currentOrderItems as IOrderDetail[]
                return orderItemsToDisplay.length > 0 ? calculateOrderItemDisplay(orderItemsToDisplay, currentVoucher) : null
            }
            case 'cart':
                return orderingData ? calculateCartItemDisplay(orderingData, currentVoucher) : null
            case 'updateOrderStore':
                // Sử dụng calculateOrderItemDisplay thay vì calculateCartItemDisplay để đảm bảo consistency với update order page
                // transformedOrderItems đã là IOrderDetail[]
                return transformedOrderItems.length > 0 ? calculateOrderItemDisplay(transformedOrderItems, currentVoucher) : null
            case 'none':
            default:
                return null
        }
    })()

    const cartTotals = (() => {
        if (!displayItems) return null

        switch (dataSource) {
            case 'payment':
                return calculatePlacedOrderTotals(displayItems as IDisplayOrderItem[], currentVoucher, deliveryFee, accumulatedPointsToUse)
            case 'cart':
                return calculateCartTotals(displayItems as IDisplayCartItem[], currentVoucher)
            case 'updateOrderStore':
                // Sử dụng calculatePlacedOrderTotals vì đã dùng calculateOrderItemDisplay
                return calculatePlacedOrderTotals(displayItems as IDisplayOrderItem[], currentVoucher, deliveryFee, accumulatedPointsToUse)
            case 'none':
            default:
                return null
        }
    })()

    // Gộp khuyến mãi + voucher + điểm tích lũy thành một khoản để hiển thị (xem sumDiscounts).
    const totalDiscount = sumDiscounts(cartTotals)

    // Đơn có bất kỳ món giá tuỳ chỉnh nào thì cả khối giảm giá bị ẩn — đúng quy tắc màn
    // thu ngân đang áp (`payment-page.tsx` bọc toàn bộ phần này trong `!hasCustomPriceItems`,
    // và cũng khoá luôn sheet chọn voucher). Giá tính tiền lúc đó là giá nhân viên nhập tay.
    const hasCustomPriceItems = currentOrderItems.some(
        (item) => item.isCustomPrice === true || (item.customPrice != null && item.customPrice > 0),
    )

    // Số khách NHÌN THẤY phải đúng bằng số khách TRẢ. `subtotal` là con số API dùng để dựng
    // mã QR — chính màn này cũng lấy nó để kiểm mã có hợp lệ không — nên ở bước thanh toán
    // lấy thẳng từ đó, thay vì cộng lại từ giá niêm yết ở phía client. Cộng lại là chỗ sai
    // với món giá tuỳ chỉnh, và là chỗ có thể lệch với mọi đơn khác nếu backend đổi cách tính.
    // Bước đặt món chưa có đơn trên server nên vẫn phải dùng số tính ở client.
    const grandTotal =
        dataSource === 'payment' && orderData?.subtotal != null
            ? orderData.subtotal
            : cartTotals?.finalTotal || 0

    // Cùng lý do, và cùng nguồn màn thu ngân đang dùng cho dòng này (`originalSubtotal`).
    const subtotalBeforeDiscount =
        dataSource === 'payment' && orderData?.originalSubtotal != null
            ? orderData.originalSubtotal
            : cartTotals?.subTotalBeforeDiscount || 0

    // Validate QR code - must be after cartTotals calculation
    // QR code chỉ hợp lệ khi payment amount = order total (tức là chưa bị thay đổi giá trị)
    let hasValidPaymentAndQr = false

    if (dataSource === 'payment' && orderData) {
        // Validate for payment source using orderData
        const paymentAmount = orderData?.payment?.amount
        const subtotal = orderData?.subtotal
        hasValidPaymentAndQr = paymentAmount != null &&
            subtotal != null &&
            paymentAmount === subtotal &&
            !!(rawQrCode && rawQrCode.trim() !== '')
    } else {
        // For other data sources, no QR validation
        hasValidPaymentAndQr = false
    }

    // Only display QR code if validation passes and payment method is not cash
    const qrCode = hasValidPaymentAndQr && paymentMethod !== PaymentMethod.CASH ? rawQrCode : ''

    // Thẻ này chỉ có nghĩa khi thật sự có mã để quét, hoặc khi đang chờ mã chuyển khoản
    // được tạo. Tiền mặt, điểm, thẻ và bước sửa đơn đều không sinh mã — trước đây điều kiện
    // là `qrCode || orderSlug`, mà `orderSlug` thì luôn có, nên màn khách vẫn bày ra tiêu đề
    // "Quét để thanh toán" kèm đồng hồ đếm ngược mà chẳng có mã nào: bảo khách quét một thứ
    // không tồn tại.
    const isAwaitingQrCode =
        dataSource === 'payment' && paymentMethod === PaymentMethod.BANK_TRANSFER && !qrCode
    const shouldShowQrCard = !!qrCode || isAwaitingQrCode

    const renderPaymentSummary = () => {
        return (
            // `h-full` để cột này thực sự lấp đầy chiều cao mà lưới cha (đã có min-h-0,
            // xem wrapper `landscape:col-span-1`) cấp cho nó, thay vì co theo nội dung — nếu
            // không, khối này luôn cao bằng tổng các phần bên trong, y hệt lỗi cũ.
            //
            // THỨ TỰ NHƯỜNG CHIỀU CAO khi khung hình thấp (ví dụ 1024×600) — giữ nguyên
            // thứ tự này, đừng đảo ngược:
            //   1. Trang trí ngoài cột này nhường trước — dòng "cảm ơn quý khách" cuối trang
            //      đã bị bỏ vì lý do này (~62px, ~10% khung hình).
            //   2. Nhãn trạng thái "đang chờ thanh toán" — đã bỏ, trùng nghĩa với đồng hồ
            //      đếm ngược ngay phía trên nó (~32px).
            //   3. Padding của header / băng đếm ngược.
            //   4. Header "quét mã để thanh toán" — bỏ sau cùng trong nhóm chrome, vì đó là
            //      câu duy nhất chỉ cho khách phải làm gì.
            //   KHÔNG BAO GIỜ lấy chiều cao từ ảnh QR (đã có sàn min-h-[180px]) hay từ khối
            //   tổng tiền (shrink-0).
            // Lý do: không ai cuộn được màn này và không ai chạm được nó. Một mã QR bị co
            // xuống ~95px vẫn *trông* như một mã QR nhưng không điện thoại nào quét nổi ở khoảng
            // cách quầy — hỏng im lặng, lại còn phụ thuộc dữ liệu.
            //
            // NGÂN SÁCH CHIỀU CAO Ở 1024x600 NGANG (số đã tính lại sau khi gộp dòng giảm giá
            // và sau khi hạ tổng tiền xuống 36px ở hướng ngang):
            //   568 (100dvh 600 - py-4 32) - gap-4 16 - khối tổng tiền 179 - chrome thẻ QR 156
            //   = 217px cho ảnh QR, trên sàn 180px 37px.
            // Khối tổng tiền 179px = border 2 + p-2 16 + 3 dòng tiền 28px + 2 khoảng 8px
            // + dòng tổng (border-t 1 + pt-3 12 + 40px). Mỗi dòng tiền TÙY CHỌN (giảm giá,
            // phí giao hàng) tốn ~36px = 28px dòng + 8px space-y-2; con số "~112px" trong
            // bản cũ của comment này là của thời còn ba dòng giảm giá riêng, đã sai.
            //
            // Cảnh báo: hai lần hỏng nặng nhất từ trước tới nay KHÔNG phải lỗi phân bổ chiều
            // cao mà là chữ RỘNG HƠN hộp chứa nó rồi ngắt dòng (đồng hồ đếm ngược, dòng tổng
            // tiền). Cộng dồn line-height khai báo không nhìn thấy việc ngắt dòng. Trước khi
            // đổi cỡ chữ ở cột này, hãy tính cả BỀ NGANG: cột phải chỉ có 328px.
            <div className="flex flex-col gap-4 h-full min-h-0">
                {/* QR Code Section - Only show if QR exists */}
                {shouldShowQrCard && (
                    // Thẻ QR chỉ co giãn khi THỰC SỰ có mã (flex-1); ở bước cập nhật đơn
                    // (`orderSlug` có nhưng `qrCode` rỗng) thẻ phải co theo nội dung (shrink-0),
                    // nếu không nó chiếm hết chỗ trống và bày ra một không gian rỗng.
                    <div className={`flex overflow-hidden relative flex-col min-h-0 bg-white rounded-2xl border-2 border-primary/20 flex-1`}>
                        {/* Header */}
                        <div className="p-3 text-center shrink-0 bg-gradient-to-r from-primary/10 to-primary/5">
                            <div className="flex gap-2 justify-center items-center mb-1">
                                <QrCode className="w-5 h-5 text-primary" />
                                <h3 className="text-2xl font-bold text-primary">{t("paymentMethod.scanToPay")}</h3>
                            </div>
                        </div>

                        {/* QR Code — chỉ render khi có mã thật: `<img src="">` nằm trong một
                            khung nét đứt cao bằng cả cột trông y như lỗi render. */}
                        {isAwaitingQrCode && !isExpired && (
                            <div className="flex flex-col flex-1 gap-3 justify-center items-center p-6 min-h-[180px] text-center">
                                <div className="w-10 h-10 rounded-full border-b-2 animate-spin border-primary"></div>
                                <div className="text-base text-muted-foreground">{t('order.creatingQrCode')}</div>
                            </div>
                        )}

                        {qrCode && isExpired && (
                            // Hết giờ thì mã phải BIẾN MẤT, không chỉ là đồng hồ về 0:00. Một mã QR
                            // đã chết trông y hệt một mã còn sống; khách vẫn giơ điện thoại lên quét
                            // và không ai ở quầy biết vì sao không được.
                            <div className="flex flex-col flex-1 gap-3 justify-center items-center p-6 min-h-[180px] text-center">
                                <AlertCircle className="w-12 h-12 text-destructive" />
                                <div className="text-xl font-semibold text-destructive">{t('order.orderExpired')}</div>
                                <div className="text-base text-muted-foreground">{t('order.expiredAskStaff')}</div>
                            </div>
                        )}

                        {qrCode && !isExpired && (
                            <div className="flex flex-col flex-1 justify-center p-3 min-h-0">
                                {/* aspect-square: mã QR luôn vuông, nhờ vậy khung nét đứt (absolute
                                    inset-0 — nó vẽ theo VÙNG CHỨA chứ không theo ảnh) ôm sát ảnh, thay vì
                                    thành hình chữ nhật rỗng hai bên như khi bề ngang và chiều cao rời nhau.
                                    min-h-[180px] là SÀN cứng: dưới ngưỡng đó một payload VietQR (69–97
                                    module) chỉ còn ~1 pixel/module và camera điện thoại không giải mã
                                    nổi ở khoảng cách quầy. max-h-[520px] là TRẦN RỘNG có chủ đích: trần
                                    320px cũ được đặt khi chỉ nghĩ tới màn 1024×600 chật, nên trên màn
                                    rộng nó để lại một khoảng trắng lớn giữa mã và đồng hồ. Mã QR to hơn
                                    thì quét dễ hơn, nên chỗ trống phải được trả cho nó trước. Bề ngang
                                    vẫn bị `max-w-full` chặn nên mã không bao giờ vượt quá cột phải. */}
                                <div className="overflow-hidden relative flex-1 mx-auto min-h-[180px] max-h-[520px] max-w-full bg-white rounded-xl aspect-square">
                                    <img src={qrCode} alt="QR Code" className="object-contain w-full h-full" />
                                    <div className="absolute inset-0 rounded-xl border-2 border-dashed border-primary/30"></div>
                                </div>
                            </div>
                        )}

                        {/* Countdown — ẩn khi đã hết hạn, lúc đó khối phía trên đã nói rõ rồi */}
                        {!isExpired && (
                        <div className="p-3 shrink-0 bg-gray-50">
                            <CustomerDisplayCountdown
                                createdAt={orderData?.createdAt || timeDefaultExpired}
                                setIsExpired={handleExpire}
                            />
                        </div>
                        )}
                    </div>
                )}

                {/* Order Summary - Always show; shrink-0 vì đây là phần bắt buộc phải luôn
                    trọn vẹn, phần co giãn là thẻ QR ở trên */}
                <div className="overflow-hidden shrink-0 bg-white rounded-xl border border-gray-200">
                    <div className="p-3 bg-gray-50">
                        <div className="space-y-2 text-xl tabular-nums">
                            {!hasCustomPriceItems && (
                            <>
                            {/* Subtotal */}
                            <div className="flex justify-between items-center">
                                {/* "text-bold" không phải class Tailwind hợp lệ nên nhãn này chưa
                                    từng in đậm; kích cỡ giờ lấy từ container (text-xl) thay vì tự
                                    khai lại text-sm để khỏi đè kích cỡ nhỏ hơn lên trên nó. */}
                                <span className="font-bold whitespace-nowrap text-muted-foreground">{t('order.total')}</span>
                                <span className="font-bold whitespace-nowrap text-muted-foreground">{formatCurrency(subtotalBeforeDiscount)}</span>
                            </div>

                            {/* Gộp khuyến mãi + voucher + điểm tích lũy. Ba dòng riêng ở thang
                                chữ mới chiếm đúng phần chiều cao mà ảnh QR cần để không tụt
                                xuống dưới sàn 180px. Chi tiết từng loại vẫn còn ở màn thu ngân
                                và trên hóa đơn in. */}
                            {totalDiscount > 0 && (
                                <div className="flex justify-between items-center">
                                    <span className="whitespace-nowrap text-primary">{t('order.discount')}</span>
                                    <span className="font-medium whitespace-nowrap text-primary">-{formatCurrency(totalDiscount)}</span>
                                </div>
                            )}

                            {/* Delivery Fee */}
                            {currentDeliveryFee > 0 && (
                                <div className="flex justify-between items-center">
                                    {/* Không khai lại text-xl: container `space-y-2 text-xl` đã cấp cỡ chữ,
                                        khai lại chỉ tạo chỗ để một lần chỉnh thang chữ sau này bỏ sót
                                        (cùng lý do đã bỏ nó ở dòng tạm tính). */}
                                    <span className="italic whitespace-nowrap text-muted-foreground/70">{t('order.deliveryFee')}</span>
                                    <span className="italic whitespace-nowrap text-muted-foreground/70">{formatCurrency(currentDeliveryFee)}</span>
                                </div>
                            )}
                            </>
                            )}

                            <div className="pt-3 border-t border-gray-200">
                                {/* Dòng này KHÔNG được phép xuống dòng. Bề ngang dùng được trong thẻ
                                    tổng tiền ở 1024x600 ngang là 310px (cột phải 328 - border 2 - p-2 16).
                                    Ở cỡ 48px, "1,170,000 đ" đo ~277px; cộng nhãn 24px ~114px là 391px —
                                    cả hai cùng co về min-content rồi ngắt dòng, khối tổng tiền cao thêm
                                    ~48px và đẩy ảnh QR xuống dưới sàn 180px. Khi đó `min-h-[180px]` thắng,
                                    cột phải tràn hàng lưới và `overflow-hidden h-[100dvh]` của tổ tiên cắt
                                    mất ĐÁY thẻ tổng tiền — đúng thứ mà thứ tự nhường chiều cao nói không
                                    bao giờ được nhường.
                                    Cách chữa nằm ở BỀ NGANG, không phải cắt chrome: hướng ngang dùng 36px
                                    (~208px) + nhãn 20px (~95px) = ~303px, vừa trong 310px; hướng dọc rộng
                                    776px nên giữ nguyên 48px/24px theo thang chữ đã chốt.
                                    `whitespace-nowrap` là chốt an toàn: đơn lớn bất thường (10 triệu trở
                                    lên) sẽ tràn NGANG và thấy ngay, thay vì âm thầm cao thêm. */}
                                <div className="flex justify-between items-center">
                                    <span className="text-xl portrait:text-2xl font-bold whitespace-nowrap text-gray-900">{t('order.totalPayment')}</span>
                                    <span className="text-4xl portrait:text-5xl font-bold whitespace-nowrap shrink-0 text-primary">
                                        {formatCurrency(grandTotal)}
                                    </span>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        )
    }

    const handleExpire = useCallback((value: boolean) => {
        setIsExpired(value)
    }, [])

    // Show order success overlay
    if (showOrderSuccess) {
        return (
            <div className="flex overflow-hidden flex-col gap-4 justify-center items-center w-full h-[100dvh]">
                <img src={OrderSuccess} className="w-[min(30vw,320px)] max-w-full" />
                <div className='text-4xl font-semibold text-primary'>{t('order.orderSuccess')}</div>
            </div>
        )
    }

    // Show simple logo khi không có bất kỳ dữ liệu nào
    const hasAnyData =
        (currentOrderItems && currentOrderItems.length > 0) ||
        currentOwner ||
        currentTable ||
        currentDescription ||
        qrCode

    if (!hasAnyData && !isPaymentFlowLoading) {
        return (
            <div className="flex overflow-hidden flex-col justify-center items-center h-[100dvh]">
                <img src={Logo} className="w-[min(45vw,560px)] max-w-full" />
            </div>
        )
    }

    return (
        /* Màn hình phụ không có ai cuộn được: khóa trang trong đúng một khung hình để
            tổng tiền và QR không bao giờ rơi xuống dưới đáy. Cùng cặp class với các
            layout hệ thống khác (`client-view-layout.tsx`, `SystemLayout.tsx`). */
        <div className="flex overflow-hidden flex-col h-[100dvh]">
            <div className="flex flex-col flex-1 gap-2 px-3 py-4 w-full min-h-0">
                {/* Breakpoint của màn hình phụ là HƯỚNG màn hình, không phải bề rộng: màn quầy
                    hay gặp là 1024×600 ngang và 800×1280 dọc. Dọc thì xếp một cột và ghim khối
                    QR + tổng tiền ở hàng cuối (`auto`), để danh sách món co lại chứ không đẩy
                    chúng ra khỏi khung hình. */}
                <div className="grid flex-1 gap-2 min-h-0 grid-rows-[minmax(0,1fr)_auto] landscape:grid-rows-1 landscape:grid-cols-3">
                    {/* Left: Order Details */}
                    <div className="flex flex-col gap-2 min-h-0 landscape:col-span-2">
                        {/* Customer Information Card - Only show if customer info exists */}
                        {(currentOwner || currentType || currentTable || currentDescription) && (
                            <div className="p-4 bg-white rounded-xl border border-gray-200 shrink-0">
                                <div className="flex gap-2 items-center mb-4">
                                    <div className="p-1.5 rounded-lg bg-primary/10">
                                        <User className="w-5 h-5 text-primary" />
                                    </div>
                                    <h2 className="text-sm font-semibold tracking-wide uppercase text-muted-foreground">{t("menu.customerInformation")}</h2>
                                    {isRevealed && (
                                        <Badge variant="outline" className="ml-auto text-sm border-primary/50 text-primary">
                                            {t('order.revealingForCheck')} · {revealSecondsLeft}s
                                        </Badge>
                                    )}
                                </div>

                                <div className="grid gap-4 sm:grid-cols-2">
                                    {currentOwner && currentOwner.firstName && (
                                        <div className="flex gap-2 items-start">
                                            <User className="mt-0.5 w-4 h-4 shrink-0 text-muted-foreground" />
                                            <div>
                                                <div className="text-sm text-muted-foreground">{t("menu.customerName")}</div>
                                                <div className="text-lg font-medium">{currentOwner?.firstName} {currentOwner?.lastName}</div>
                                            </div>
                                        </div>
                                    )}

                                    {displayOwnerPhone && (
                                        <div className="flex gap-2 items-start">
                                            <Phone className="mt-0.5 w-4 h-4 shrink-0 text-muted-foreground" />
                                            <div>
                                                <div className="text-sm text-muted-foreground">{t("order.phoneNumber")}</div>
                                                <div className="text-lg font-medium">{displayOwnerPhone}</div>
                                            </div>
                                        </div>
                                    )}

                                    {currentType && (
                                        <div className="flex gap-2 items-start">
                                            <MapPin className="mt-0.5 w-4 h-4 shrink-0 text-muted-foreground" />
                                            <div>
                                                <div className="text-sm text-muted-foreground">{t("menu.orderType")}</div>
                                                <div className="flex gap-2 items-center">
                                                    <span className="text-lg font-medium">
                                                        {currentType === OrderTypeEnum.AT_TABLE
                                                            ? t("menu.dineIn")
                                                            : currentType === OrderTypeEnum.DELIVERY
                                                            ? t("menu.delivery")
                                                            : t("menu.takeAway")}
                                                    </span>
                                                    {/* Chỉ hiển thị table khi order type là AT_TABLE */}
                                                    {currentType === OrderTypeEnum.AT_TABLE && currentTable && currentTable.name && (
                                                        <Badge className="px-1 py-0 text-base">
                                                            {t("menu.tableNumber")} {currentTable?.name}
                                                        </Badge>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    )}

                                    {currentType === OrderTypeEnum.DELIVERY && displayDeliveryAddress && (
                                        <div className="flex gap-2 items-start sm:col-span-2">
                                            <MapPin className="mt-0.5 w-4 h-4 shrink-0 text-muted-foreground" />
                                            <div>
                                                <div className="text-sm text-muted-foreground">{t("order.deliveryAddress")}</div>
                                                <div className="text-lg font-medium">{displayDeliveryAddress}</div>
                                            </div>
                                        </div>
                                    )}

                                    {currentType === OrderTypeEnum.DELIVERY && displayDeliveryPhone && (
                                        <div className="flex gap-2 items-start">
                                            <Phone className="mt-0.5 w-4 h-4 shrink-0 text-muted-foreground" />
                                            <div>
                                                <div className="text-sm text-muted-foreground">{t("order.deliveryPhone")}</div>
                                                <div className="text-lg font-medium">{displayDeliveryPhone}</div>
                                            </div>
                                        </div>
                                    )}

                                    {currentDescription && (
                                        <div className="flex gap-2 items-start sm:col-span-2">
                                            <FileText className="mt-0.5 w-4 h-4 shrink-0 text-muted-foreground" />
                                            <div>
                                                <div className="text-sm text-muted-foreground">{t("menu.description")}</div>
                                                <div className="text-lg font-medium">{currentDescription}</div>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}

                        {/* Order Items Card - Compact Grid Layout */}
                        {/* KHÔNG dùng `flex-1`: thẻ này chỉ cần cao bằng nội dung. Với `flex-1`
                            nó luôn giãn hết cột, nên một đơn 4 món bày ra một hộp trắng có viền
                            gần như rỗng. Mặc định `flex: 0 1 auto` + `min-h-0` cho nó co lại khi
                            đơn dài (vùng cuộn bên trong lúc đó mới có chiều cao xác định), còn khi
                            đơn ngắn thì chỗ thừa rơi ra ngoài thẻ chứ không nằm trong nó. */}
                        <div className="flex overflow-hidden flex-col min-h-0 bg-white rounded-xl border border-gray-200">
                            <div className="px-4 py-3 border-b border-gray-200 shrink-0 bg-primary/10">
                                <h2 className="text-sm font-semibold tracking-wide uppercase text-muted-foreground">{t("order.orderItems")}</h2>
                            </div>

                            {/* Compact Items Display */}
                            <div className="overflow-y-auto flex-1 min-h-0">
                                {/* h-full: vùng cuộn đã bị khung hình giới hạn chiều cao, nên
                                    trạng thái rỗng lấp đầy đúng khung của nó thay vì tự đặt một
                                    chiều cao theo viewport (min-h-[40vh] cũ) — cái đó ép ra thanh
                                    cuộn ở đúng trạng thái không có gì để cuộn. */}
                                <div className="px-4 py-2 h-full">
                                    {isPaymentFlowLoading ? (
                                        <div className="flex flex-col items-center justify-center min-h-[12rem] gap-2 text-muted-foreground">
                                            <div className="w-8 h-8 rounded-full border-b-2 animate-spin border-primary"></div>
                                            <div className="text-center">
                                                <p className="text-xl font-medium">{t('order.loadingOrder')}</p>
                                            </div>
                                        </div>
                                    ) : !currentOrderItems || currentOrderItems.length === 0 ? (
                                        <div className="flex flex-col gap-4 justify-center items-center h-full">
                                            <img src={OrderSuccess} className="w-32 h-32 opacity-20" />
                                        </div>
                                    ) : (
                                        <table className="w-full table-auto border-collapse">
                                            <tbody>
                                            {currentOrderItems.map((item: IOrderItem | IOrderDetail, index: number) => {
                                                // Extract data based on different item structures
                                                let productName = ''
                                                // let productSize = ''
                                                let originalPrice = 0
                                                let itemSlug = ''
                                                let itemNote = ''
                                                let itemQuantity = 1

                                                if (dataSource === 'cart') {
                                                    // IOrderItem structure from Order Flow Store
                                                    const cartItem = item as IOrderItem
                                                    productName = cartItem.name || ''
                                                    // productSize = typeof cartItem.size === 'string' ? cartItem.size : (cartItem.size as ISize)?.name || ''
                                                    originalPrice = cartItem.originalPrice || 0
                                                    itemSlug = cartItem.slug || ''
                                                    itemNote = cartItem.note || ''
                                                    itemQuantity = cartItem.quantity || 1
                                                } else if (dataSource === 'updateOrderStore') {
                                                    // From update order store
                                                    const updateItem = item as IOrderItem
                                                    productName = updateItem.name || ''
                                                    // productSize = typeof updateItem.size === 'string' ? updateItem.size : (updateItem.size as ISize)?.name || ''
                                                    originalPrice = updateItem.originalPrice || 0
                                                    itemSlug = updateItem.productSlug || ''
                                                    itemNote = updateItem.note || ''
                                                    itemQuantity = updateItem.quantity || 1
                                                } else {
                                                    // IOrderDetail structure from API (payment/orderData)
                                                    const orderDetail = item as IOrderDetail
                                                    productName = orderDetail?.variant?.product?.name || ''
                                                    // productSize = orderDetail?.variant?.size?.name || ''
                                                    originalPrice = orderDetail?.variant?.price || 0
                                                    itemSlug = orderDetail?.variant?.product?.slug || ''
                                                    itemNote = orderDetail?.note || ''
                                                    itemQuantity = orderDetail?.quantity || 1
                                                }

                                                const displayItem = displayItems?.find((di: IDisplayCartItem | IDisplayOrderItem) => {
                                                    let displaySlug = ''

                                                    if (dataSource === 'updateOrderStore') {
                                                        displaySlug = (di as IDisplayOrderItem).productSlug
                                                    } else if (dataSource === 'cart') {
                                                        displaySlug = (di as IDisplayCartItem).slug
                                                    } else {
                                                        displaySlug = 'productSlug' in di ? di.productSlug : di.slug
                                                    }

                                                    return displaySlug === itemSlug
                                                })

                                                const priceAfterPromotion = displayItem?.priceAfterPromotion || 0
                                                const finalPrice = displayItem?.finalPrice || 0

                                                const isSamePriceVoucher =
                                                    currentVoucher?.type === VOUCHER_TYPE.SAME_PRICE_PRODUCT &&
                                                    currentVoucher?.voucherProducts?.some((vp) => {
                                                        const voucherProductSlug = vp?.product?.slug
                                                        return voucherProductSlug && itemSlug && voucherProductSlug === itemSlug
                                                    })

                                                const hasPromotionDiscount = (displayItem?.promotionDiscount || 0) > 0

                                                // Món giá tuỳ chỉnh: giá tính tiền là giá nhân viên NHẬP TAY.
                                                // `variant.price` lúc này chỉ là giá tham khảo lúc tạo món, và
                                                // loại đơn này không áp khuyến mãi hay voucher.
                                                const itemCustomPrice = item.customPrice
                                                const isItemCustomPrice =
                                                    item.isCustomPrice === true ||
                                                    (itemCustomPrice != null && itemCustomPrice > 0)

                                                const displayPrice = isItemCustomPrice
                                                    ? itemCustomPrice ?? 0
                                                    : isSamePriceVoucher
                                                        ? finalPrice
                                                        : hasPromotionDiscount
                                                            ? priceAfterPromotion
                                                            : originalPrice

                                                // const shouldShowLineThrough = isSamePriceVoucher || hasPromotionDiscount

                                                return (
                                                    <tr key={item.id || index} className={`border-b border-dashed border-gray-300 ${index % 2 === 0 ? 'bg-gray-50/30' : ''}`}>
                                                        {/* Dùng <table> thật, không phải grid theo từng hàng.
                                                            Trước đây MỖI hàng món là một `grid` RIÊNG, nên track `auto`
                                                            chỉ đo nội dung của chính hàng đó — các hàng không thể nào
                                                            thẳng cột với nhau, và không cách căn lề nào bên trong một
                                                            hàng sửa được điều đó. Table thì chia sẻ bề rộng cột giữa
                                                            mọi hàng theo mặc định, đúng thứ cần ở đây. Ô tên món nhận
                                                            `w-full` để nuốt phần dư, ba ô số `w-px whitespace-nowrap`
                                                            để co đúng bằng nội dung rộng nhất của cột. */}
                                                        <td className="py-3 w-full align-middle">
                                                            <div className="flex flex-col gap-1.5 min-w-0">
                                                                <div className="w-full text-xl font-semibold leading-tight truncate">
                                                                    {productName}
                                                                </div>
                                                                {itemNote && (
                                                                    <div className="text-base leading-tight text-muted-foreground">
                                                                        {itemNote}
                                                                    </div>
                                                                )}
                                                            </div>
                                                        </td>

                                                        <td className="py-3 pl-8 w-px align-middle whitespace-nowrap">
                                                            <Badge variant='outline' className='justify-center w-full text-base tabular-nums border-muted-foreground/50 text-muted-foreground'>
                                                                {formatCurrency(displayPrice)}
                                                            </Badge>
                                                        </td>

                                                        <td className="py-3 pl-8 w-px align-middle whitespace-nowrap">
                                                            <Badge className='justify-center w-full text-base'>
                                                                x{itemQuantity}
                                                            </Badge>
                                                        </td>

                                                        <td className="py-3 pl-8 w-px text-xl font-semibold tabular-nums text-right align-middle whitespace-nowrap text-primary">
                                                            {formatCurrency(displayPrice * itemQuantity)}
                                                        </td>
                                                    </tr>
                                                )
                                            })}
                                            </tbody>
                                        </table>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Right: QR Code & Summary */}
                    {/* `min-h-0` là phần chịu lực, đừng xóa:
                        - hướng ngang: nó ghi đè "automatic minimum size" (min-content) của ô lưới;
                          không có nó, ô này không co xuống dưới chiều cao nội dung tối thiểu của
                          cột phải và cột phải bị kéo cao hơn hàng lưới chứa nó.
                        - hướng dọc: nó hạ phần đóng góp tối thiểu của track `auto` xuống 0, nhờ đó
                          thuật toán chia track mới kẹp được hàng dưới thay vì để nó tràn khung hình.
                        `flex flex-col` chỉ để `h-full` bên trong renderPaymentSummary có chỗ bám —
                        thừa nhưng vô hại. (TRE-476: comment cũ ghi sai lý do) */}
                    <div className="flex flex-col min-h-0 landscape:col-span-1">
                        {renderPaymentSummary()}
                    </div>
                </div>
            </div>
        </div>
    )
}
