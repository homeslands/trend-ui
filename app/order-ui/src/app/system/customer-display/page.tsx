import { useCallback, useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { User, Phone, MapPin, FileText, QrCode, AlertCircle, Banknote } from "lucide-react"

import { Badge } from "@/components/ui"
import { formatCurrency } from "@/utils"
import { OrderSuccess, Logo } from "@/assets/images"
import { useCustomerDisplaySignalStore, useOrderFlowStore, OrderFlowStep } from "@/stores"
import { PaymentMethod, paymentStatus } from "@/constants"
import { OrderStatus, OrderTypeEnum } from "@/types"
import { CustomerDisplayCountdown } from "@/components/app/countdown"
import { PAYMENT_WINDOW_SECONDS } from "@/components/app/countdown/customer-display-countdown"
import { hasMoreBelow, IDiscountRow, pickDiscountRows, pickOrderForSlug } from "./utils"
import { useCustomerDisplaySync } from "./use-customer-display-sync"
import { useDisplayView } from "./use-display-view"

// Cùng nhãn với màn thu ngân (`payment-page.tsx`), để khách và nhân viên đọc cùng một chữ.
const DISCOUNT_LABEL_KEYS: Record<IDiscountRow['kind'], string> = {
    promotion: 'order.promotionDiscount',
    voucher: 'order.voucher',
    loyaltyPoint: 'order.loyaltyPoint',
    total: 'order.discount',
}

export default function CustomerDisplayPage() {
    const { t } = useTranslation("menu")
    // Vòng đời của màn phụ (dọn phiên hết hạn, polling, đồng bộ QR) vẫn đọc thẳng store:
    // đó là những thứ KHÔNG thuộc về "cái khách nhìn thấy" nên view-model không mô tả.
    const {
        paymentData,
        updatingData,
        currentStep,
        clearUpdatingData,
        clearPaymentData,
        setOrderFromAPI,
        updateQrCode
    } = useOrderFlowStore()

    const updateDraft = updatingData?.updateDraft

    // Toàn bộ dữ liệu HIỂN THỊ nay do một view-model duy nhất dựng, dùng chung cho cả ba
    // bước (đặt món / sửa đơn / thanh toán). Trước đây màn này tự dẫn xuất bằng 9 khối
    // `switch (dataSource)` song song, nên mỗi bước tính tiền và che thông tin theo một
    // đường riêng — chính là chỗ sinh ra lệch số với màn thu ngân (xem `display-view.ts`).
    const { view, orderSlug, isOrderLoading, refetchOrder, apiOrder } = useDisplayView()
    const { items, customer, money, qr, cash } = view
    // Có thẻ tiền mặt (nghĩa là không có thẻ QR) thì ở hướng ngang bốn thẻ dùng chung một
    // lưới hai hàng: khách hàng ↔ tổng tiền, danh sách món ↔ tiền mặt, cùng khoảng cách 8px.
    // Thẻ tổng tiền cao bằng thẻ khách hàng (nội dung căn trên); thẻ tiền mặt thẳng mép trên
    // với danh sách món nhưng cao theo nội dung (self-start), vì danh sách món dài bao nhiêu
    // cũng được (TRE-479). Bước QR giữ nguyên bố cục cột cũ.
    const alignCashRows = !!cash
    // "Tổng tiền hàng" chỉ có nghĩa khi khác "Tổng tiền" (có giảm giá hoặc phí ship). Bằng nhau
    // thì chỉ là hai số trùng nhau bắt khách đọc. Món giá tuỳ chỉnh vẫn ẩn cả phần chi tiết như cũ.
    const showMoneyBreakdown =
        !money.hasCustomPriceItems &&
        (money.discount > 0 || money.deliveryFee > 0 || money.subtotalBeforeDiscount !== money.grandTotal)
    // Chỉ thêm cột giá gốc khi có món đang được giảm; không thì cột trống vẫn chiếm pl-8.
    const hasStruckPrices = items.some((item) => item.originalUnitPrice != null)

    // Không ai cuộn màn hình phụ, nên danh sách món dài bị cắt ngang ở đáy thẻ trông như lỗi.
    // Lớp mờ ở đáy báo cho khách biết còn món bên dưới; tắt khi không còn gì để xem.
    const itemsScrollRef = useRef<HTMLDivElement>(null)
    const [hasMoreItemsBelow, setHasMoreItemsBelow] = useState(false)
    const updateItemsScrollHint = useCallback(() => {
        const el = itemsScrollRef.current
        setHasMoreItemsBelow(el ? hasMoreBelow(el.scrollTop, el.clientHeight, el.scrollHeight) : false)
    }, [])
    useEffect(() => {
        updateItemsScrollHint()
        const el = itemsScrollRef.current
        if (!el) return
        // Khung đổi cỡ (xoay màn, thẻ bên phải đổi chiều cao) cũng làm thay đổi phần bị khuất.
        const observer = new ResizeObserver(updateItemsScrollHint)
        observer.observe(el)
        return () => observer.disconnect()
    }, [items, updateItemsScrollHint])

    const paymentMethod = paymentData?.paymentMethod || updateDraft?.paymentMethod || null
    const [isExpired, setIsExpired] = useState<boolean>(false)
    const [isPolling, setIsPolling] = useState<boolean>(false)
    const expiredTimerRef = useRef<NodeJS.Timeout | null>(null) // Timer dọn phiên đã hết hạn
    const qrCodeSetRef = useRef<boolean>(false) // Track if QR code has been set to avoid repeated calls
    const timeDefaultExpired = "Sat Jan 01 2000 07:00:00 GMT+0700 (Indochina Time)" // Khi order không tồn tại

    // Đơn dùng cho QUYẾT ĐỊNH POLLING, không phải để hiển thị. Nó cần `payment.amount`,
    // `subtotal` và `payment.statusMessage` — ba trường view-model cố ý không mang theo vì
    // khách không nhìn thấy chúng. Giữ nguyên thứ tự ưu tiên cũ (store trước, API sau) để
    // nhịp polling không đổi; `pickOrderForSlug` vẫn là chốt chặn đơn cũ còn sót trong
    // localStorage, đừng bỏ (TRE-476).
    const pollingOrder = paymentData
        ? (pickOrderForSlug(paymentData.orderData, orderSlug) || apiOrder)
        : updatingData
        ? (updatingData.originalOrder || apiOrder)
        : null

    // Ở bước thanh toán mà chưa có món nào để bày thì là đang CHỜ đơn về, không phải đơn rỗng.
    const isPaymentFlowLoading = view.mode === 'payment' && isOrderLoading && items.length === 0

    // Thẻ QR chỉ có nghĩa khi thật sự có mã để quét, hoặc khi đang chờ mã chuyển khoản được
    // tạo. Tiền mặt, điểm, thẻ và bước sửa đơn đều không sinh mã — trước đây điều kiện là
    // `qrCode || orderSlug`, mà `orderSlug` thì luôn có, nên màn khách vẫn bày ra tiêu đề
    // "Quét để thanh toán" kèm đồng hồ đếm ngược mà chẳng có mã nào: bảo khách quét một thứ
    // không tồn tại.
    const qrCode = qr.code
    const isAwaitingQrCode = qr.awaiting && !isExpired
    const shouldShowQrCard = !!qrCode || isAwaitingQrCode

    // Che thông tin cá nhân giờ là MẶC ĐỊNH ở cả ba bước, không còn là đặc lệ của bước
    // thanh toán — quy tắc và lý do nằm trong `display-view.ts`. Ở đây chỉ còn phần nhịp:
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

    // Chỉ còn con số đếm ngược cho badge. Quyết định che/hiện đã về một nguồn duy nhất là
    // `view.masked`. Nhưng `revealNow` + `setInterval` ở trên PHẢI giữ: đó là nhịp ép
    // component render lại, nhờ nó `masked` mới tự bật lại lúc hết giờ hé — gỡ đi thì màn
    // phụ hé thông tin cá nhân của khách xong sẽ không bao giờ tự che lại.
    const revealSecondsLeft =
        revealUntil == null ? 0 : Math.max(0, Math.ceil((revealUntil - revealNow) / 1000))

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
    // Điều kiện `createdAt` hợp lệ là phần chịu lực: khi đơn chưa kịp về, `qr.createdAt`
    // còn null nên đồng hồ chạy với mốc mặc định năm 2000 và báo hết hạn ngay ở tick đầu. Dọn phiên lúc đó
    // sẽ giết một phiên thanh toán còn sống — mà `clearPaymentData` thì không hoàn tác được,
    // khác với `isExpired` vốn tự reset khi đơn về (effect ngay bên dưới).
    useEffect(() => {
        if (!isExpired) return
        if (currentStep !== OrderFlowStep.PAYMENT || !paymentData) return

        const createdAt = qr.createdAt
        if (!createdAt || createdAt === timeDefaultExpired) return
        if (expiredTimerRef.current) return

        expiredTimerRef.current = setTimeout(() => {
            clearPaymentData()
            expiredTimerRef.current = null
        }, 5000)
    }, [isExpired, currentStep, paymentData, qr.createdAt, clearPaymentData])

    // Dọn cả hai timer khi rời trang, tránh setState trên component đã unmount.
    useEffect(() => {
        return () => {
            if (expiredTimerRef.current) clearTimeout(expiredTimerRef.current)
        }
    }, [])

    // Gỡ cờ hết hạn khi nó bị bật NHẦM.
    //
    // Đồng hồ nhận `createdAt` fallback là mốc mặc định năm 2000 khi `qr.createdAt` chưa có,
    // nên nó báo hết hạn ngay ở tick đầu tiên. Effect này sinh ra để gỡ cú báo giả đó.
    //
    // Nhưng trước đây nó gỡ cờ cho MỌI đơn có `createdAt` hợp lệ — tức gỡ luôn cả lần hết
    // hạn THẬT, ngay trong cùng một commit. Hậu quả: khối "đơn đã hết hạn" không bao giờ
    // kịp render, màn hình cứ thế nhảy về logo sau 5 giây mà không nói gì với khách.
    // Giờ chỉ gỡ khi đơn THỰC SỰ còn hạn.
    useEffect(() => {
        if (!isExpired) return

        const createdAt = qr.createdAt
        if (!createdAt || createdAt === timeDefaultExpired) return

        const elapsedSeconds = (Date.now() - new Date(createdAt).getTime()) / 1000
        if (elapsedSeconds < PAYMENT_WINDOW_SECONDS) {
            setIsExpired(false)
        }
    }, [qr.createdAt, isExpired])

    // Start polling when QR code exists and payment is valid, or when payment method is selected (giống payment-page)
    useEffect(() => {
        if (!isExpired && 
            (paymentMethod === PaymentMethod.BANK_TRANSFER ||
             paymentMethod === PaymentMethod.CASH ||
             paymentMethod === PaymentMethod.CREDIT_CARD ||
             paymentMethod === PaymentMethod.POINT)) {
            // Nếu pollingOrder chưa có, start polling ngay để fetch data
            if (!pollingOrder) {
                setIsPolling(true)
                return
            }

            // Check if payment is valid and has QR code (for BANK_TRANSFER)
            const hasValidPaymentAndQr = pollingOrder?.payment?.amount != null &&
                pollingOrder.payment.amount === pollingOrder.subtotal &&
                qrCode && qrCode.trim() !== ''

            if (hasValidPaymentAndQr) {
                // Case 1: Valid QR code - check if payment is completed
                if (pollingOrder.payment.statusMessage === paymentStatus.COMPLETED) {
                    setIsPolling(false)
                } else {
                    setIsPolling(true)
                }
            } else if (pollingOrder?.payment && pollingOrder.payment.amount !== pollingOrder.subtotal) {
                // Case 2: Payment exists but amount doesn't match - start polling for status updates
                setIsPolling(true)
            } else if (pollingOrder?.payment && !qrCode && pollingOrder.payment.amount === pollingOrder.subtotal) {
                // Case 3: Payment exists but no QR code (amount < 2000) - start polling
                setIsPolling(true)
            } else if (!pollingOrder?.payment) {
                // Case 4: No payment exists yet - start polling to wait for payment creation
                setIsPolling(true)
            } else {
                setIsPolling(false)
            }
        } else {
            setIsPolling(false)
        }
    }, [isExpired, pollingOrder, paymentMethod, qrCode])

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
            <div className={`flex flex-col gap-4 h-full min-h-0 ${alignCashRows ? 'landscape:contents' : ''}`}>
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
                                <h3 className="text-2xl font-bold text-primary">
                                  {qr.kind === 'point' ? t('paymentMethod.scanToPayWithCoin') : t('paymentMethod.scanToPay')}
                                </h3>
                            </div>
                            {/* QR xu không phải URL: camera điện thoại không mở được, phải quét trong
                                web/app Order. Dòng này ~20px, lấy từ phần dư 37px của ngân sách chiều
                                cao ở 1024x600; giữ ngắn để không ngắt dòng trong cột 328px. */}
                            {qr.kind === 'point' && (
                                <p className="text-sm text-muted-foreground">{t('paymentMethod.scanToPayWithCoinHint')}</p>
                            )}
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
                                createdAt={qr.createdAt || timeDefaultExpired}
                                setIsExpired={handleExpire}
                            />
                        </div>
                        )}
                    </div>
                )}

                {/* Order Summary - Always show; shrink-0 vì đây là phần bắt buộc phải luôn
                    trọn vẹn, phần co giãn là thẻ QR ở trên */}
                <div className="flex overflow-hidden flex-col shrink-0 bg-white rounded-xl border border-gray-200 landscape:col-start-3 landscape:row-start-1">
                    {/* Khi dùng chung hàng lưới với thẻ khách hàng (alignCashRows), thẻ giãn cao bằng
                        thẻ đó để hàng trên cân hai bên, còn nội dung giữ ở mép trên (phần thân không
                        flex-1/justify-center) nên chỗ thừa nằm dưới con số, không bao quanh nó.
                        Nền trắng như mọi thẻ khác trên màn này; padding p-3 dùng chung với thẻ tiền
                        mặt để nhãn hai thẻ thẳng một mép trái. */}
                    <div className="p-3">
                        <div className="space-y-2 text-xl tabular-nums">
                            {showMoneyBreakdown && (
                            <>
                            {/* Subtotal */}
                            <div className="flex justify-between items-center">
                                {/* "text-bold" không phải class Tailwind hợp lệ nên nhãn này chưa
                                    từng in đậm; kích cỡ giờ lấy từ container (text-xl) thay vì tự
                                    khai lại text-sm để khỏi đè kích cỡ nhỏ hơn lên trên nó. */}
                                <span className="font-bold whitespace-nowrap text-muted-foreground">{t('order.total')}</span>
                                <span className="font-bold whitespace-nowrap text-muted-foreground">{formatCurrency(money.subtotalBeforeDiscount)}</span>
                            </div>

                            {/* Giảm giá theo từng loại, cùng nhãn với màn thu ngân. Chỉ gộp thành một
                                dòng "Giảm giá" khi có thẻ QR và từ hai loại trở lên: ba dòng riêng ở
                                thang chữ này ăn đúng phần chiều cao mà ảnh QR cần để không tụt xuống
                                dưới sàn 180px (xem `pickDiscountRows`). */}
                            {pickDiscountRows(money.discountLines, shouldShowQrCard).map((row) => (
                                <div key={row.kind} className="flex justify-between items-center">
                                    <span className="whitespace-nowrap text-primary">{t(DISCOUNT_LABEL_KEYS[row.kind])}</span>
                                    <span className="font-medium whitespace-nowrap text-primary">-{formatCurrency(row.amount)}</span>
                                </div>
                            ))}

                            {/* Delivery Fee */}
                            {money.deliveryFee > 0 && (
                                <div className="flex justify-between items-center">
                                    {/* Không khai lại text-xl: container `space-y-2 text-xl` đã cấp cỡ chữ,
                                        khai lại chỉ tạo chỗ để một lần chỉnh thang chữ sau này bỏ sót
                                        (cùng lý do đã bỏ nó ở dòng tạm tính). */}
                                    <span className="italic whitespace-nowrap text-muted-foreground/70">{t('order.deliveryFee')}</span>
                                    <span className="italic whitespace-nowrap text-muted-foreground/70">{formatCurrency(money.deliveryFee)}</span>
                                </div>
                            )}
                            </>
                            )}

                            <div className={showMoneyBreakdown ? 'pt-3 border-t border-gray-200' : ''}>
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
                                        {formatCurrency(money.grandTotal)}
                                    </span>
                                </div>
                            </div>

                        </div>
                    </div>
                </div>

                {/* Tiền mặt (TRE-479): thẻ RIÊNG dưới thẻ tổng tiền. Gộp chung thì "Tiền thừa" và
                    "Tổng tiền" cùng là số cam cỡ lớn, khách không biết số nào là số phải trả. Chỉ
                    "Tổng tiền" dùng chữ cam; "Tiền thừa" nổi nhờ ô nền cam nhạt với số màu đen.
                    Chỉ có khi trả tiền mặt, lúc đó không có thẻ QR, nên thêm chiều cao ở đây không
                    đẩy ảnh QR xuống dưới sàn 180px đã nói ở trên. Ở hướng ngang thẻ nằm cùng hàng
                    lưới với thẻ danh sách món (xem `alignCashRows`): thẳng mép trên với thẻ đó nhưng
                    cao theo nội dung (self-start), không giãn theo danh sách món dài.
                    Tiền thừa xếp nhãn trên, số dưới, nên số được dùng gần hết bề ngang ô.
                    BỀ NGANG ở 1024x600 ngang: cột 328 - border 2 - p-3 24 - border ô 2 - px-3 24 = 276px.
                    "1,170,000 đ" ở 36px ~238px, vừa. Hướng dọc rộng hơn nhiều nên nâng lên 48px.
                    Vẫn whitespace-nowrap như dòng tổng tiền. */}
                {cash && (
                    <div data-testid="cash-tendered-card" className="flex flex-col p-3 bg-white rounded-xl border border-gray-200 shrink-0 landscape:col-start-3 landscape:row-start-2 landscape:self-start">
                        <div className="flex gap-2 items-center mb-3 shrink-0">
                            <div className="p-1.5 rounded-lg bg-primary/10">
                                <Banknote className="w-5 h-5 text-primary" />
                            </div>
                            <h2 className="text-sm font-semibold tracking-wide uppercase whitespace-nowrap text-muted-foreground">{t('paymentMethod.cash')}</h2>
                        </div>
                        <div className="flex flex-col gap-3 tabular-nums">
                            <div className="flex justify-between items-center">
                                <span className="text-lg portrait:text-xl whitespace-nowrap text-muted-foreground">{t('paymentMethod.cashReceivedOnDisplay')}</span>
                                <span className="text-xl portrait:text-2xl font-semibold whitespace-nowrap text-gray-900">{formatCurrency(cash.received)}</span>
                            </div>
                            <div className={`flex flex-col gap-1 items-center px-3 py-3 text-center rounded-lg border ${cash.shortage > 0 ? 'bg-red-50 border-red-100 text-destructive' : 'bg-orange-50 border-orange-200'}`}>
                                <span className={`text-base portrait:text-lg font-semibold whitespace-nowrap ${cash.shortage > 0 ? '' : 'text-orange-800'}`}>
                                    {cash.shortage > 0 ? t('paymentMethod.cashShortage') : t('paymentMethod.cashChange')}
                                </span>
                                <span className={`text-4xl portrait:text-5xl font-bold whitespace-nowrap ${cash.shortage > 0 ? '' : 'text-gray-900'}`}>
                                    {formatCurrency(cash.shortage > 0 ? cash.shortage : cash.change)}
                                </span>
                            </div>
                        </div>
                    </div>
                )}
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
        items.length > 0 ||
        !!customer.name ||
        !!customer.phone ||
        !!customer.tableName ||
        !!customer.note ||
        !!qrCode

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
                {/* alignCashRows: hàng 2 là `minmax(0,auto)` chứ không phải `1fr`, để thẻ món vẫn cao
                    theo nội dung (xem ghi chú "KHÔNG dùng flex-1" bên dưới) nhưng bị kẹp và cuộn
                    bên trong khi đơn dài; hàng `1fr` cuối nuốt phần thừa của khung hình. */}
                <div className={`grid flex-1 gap-2 min-h-0 grid-rows-[minmax(0,1fr)_auto] landscape:grid-cols-3 ${alignCashRows ? 'landscape:grid-rows-[auto_minmax(0,auto)_1fr]' : 'landscape:grid-rows-1'}`}>
                    {/* Left: Order Details */}
                    <div className={`flex flex-col gap-2 min-h-0 landscape:col-span-2 ${alignCashRows ? 'landscape:contents' : ''}`}>
                        {/* Customer Information Card - Only show if customer info exists */}
                        {(customer.name || customer.phone || customer.type || customer.tableName || customer.note) && (
                            <div className="p-4 bg-white rounded-xl border border-gray-200 shrink-0 landscape:col-span-2 landscape:row-start-1">
                                <div className="flex gap-2 items-center mb-4">
                                    <div className="p-1.5 rounded-lg bg-primary/10">
                                        <User className="w-5 h-5 text-primary" />
                                    </div>
                                    <h2 className="text-sm font-semibold tracking-wide uppercase text-muted-foreground">{t("menu.customerInformation")}</h2>
                                    {/* Badge đi theo ĐÚNG nguồn đang quyết định che/hiện là `view.masked`;
                                        một cờ `isRevealed` tự tính song song sẽ lệch với nó đúng một frame ở
                                        nhịp cuối, tức badge còn khoe "đang hé" trong khi dữ liệu đã che lại. */}
                                    {!view.masked && (
                                        <Badge variant="outline" className="ml-auto text-sm border-primary/50 text-primary">
                                            {t('order.revealingForCheck')} · {revealSecondsLeft}s
                                        </Badge>
                                    )}
                                </div>

                                <div className="grid gap-4 sm:grid-cols-2">
                                    {customer.name && (
                                        <div className="flex gap-2 items-start">
                                            <User className="mt-0.5 w-4 h-4 shrink-0 text-muted-foreground" />
                                            <div>
                                                <div className="text-sm text-muted-foreground">{t("menu.customerName")}</div>
                                                <div className="text-lg font-medium">{customer.name}</div>
                                            </div>
                                        </div>
                                    )}

                                    {customer.phone && (
                                        <div className="flex gap-2 items-start">
                                            <Phone className="mt-0.5 w-4 h-4 shrink-0 text-muted-foreground" />
                                            <div>
                                                <div className="text-sm text-muted-foreground">{t("order.phoneNumber")}</div>
                                                <div className="text-lg font-medium">{customer.phone}</div>
                                            </div>
                                        </div>
                                    )}

                                    {customer.type && (
                                        <div className="flex gap-2 items-start">
                                            <MapPin className="mt-0.5 w-4 h-4 shrink-0 text-muted-foreground" />
                                            <div>
                                                <div className="text-sm text-muted-foreground">{t("menu.orderType")}</div>
                                                <div className="flex gap-2 items-center">
                                                    <span className="text-lg font-medium">
                                                        {customer.type === OrderTypeEnum.AT_TABLE
                                                            ? t("menu.dineIn")
                                                            : customer.type === OrderTypeEnum.DELIVERY
                                                            ? t("menu.delivery")
                                                            : t("menu.takeAway")}
                                                    </span>
                                                    {/* Chỉ hiển thị table khi order type là AT_TABLE */}
                                                    {customer.type === OrderTypeEnum.AT_TABLE && customer.tableName && (
                                                        <Badge className="px-1 py-0 text-base">
                                                            {t("menu.tableNumber")} {customer.tableName}
                                                        </Badge>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    )}

                                    {customer.type === OrderTypeEnum.DELIVERY && customer.deliveryAddress && (
                                        <div className="flex gap-2 items-start sm:col-span-2">
                                            <MapPin className="mt-0.5 w-4 h-4 shrink-0 text-muted-foreground" />
                                            <div>
                                                <div className="text-sm text-muted-foreground">{t("order.deliveryAddress")}</div>
                                                <div className="text-lg font-medium">{customer.deliveryAddress}</div>
                                            </div>
                                        </div>
                                    )}

                                    {customer.type === OrderTypeEnum.DELIVERY && customer.deliveryPhone && (
                                        <div className="flex gap-2 items-start">
                                            <Phone className="mt-0.5 w-4 h-4 shrink-0 text-muted-foreground" />
                                            <div>
                                                <div className="text-sm text-muted-foreground">{t("order.deliveryPhone")}</div>
                                                <div className="text-lg font-medium">{customer.deliveryPhone}</div>
                                            </div>
                                        </div>
                                    )}

                                    {customer.note && (
                                        <div className="flex gap-2 items-start sm:col-span-2">
                                            <FileText className="mt-0.5 w-4 h-4 shrink-0 text-muted-foreground" />
                                            <div>
                                                <div className="text-sm text-muted-foreground">{t("menu.description")}</div>
                                                <div className="text-lg font-medium">{customer.note}</div>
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
                        <div className="flex overflow-hidden relative flex-col min-h-0 bg-white rounded-xl border border-gray-200 landscape:col-span-2 landscape:row-start-2">
                            <div className="px-4 py-3 border-b border-gray-200 shrink-0 bg-primary/10">
                                <h2 className="text-sm font-semibold tracking-wide uppercase text-muted-foreground">{t("order.orderItems")}</h2>
                            </div>

                            {/* Compact Items Display */}
                            <div ref={itemsScrollRef} onScroll={updateItemsScrollHint} className="overflow-y-auto flex-1 min-h-0">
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
                                    ) : items.length === 0 ? (
                                        <div className="flex flex-col gap-4 justify-center items-center h-full">
                                            <img src={OrderSuccess} className="w-32 h-32 opacity-20" />
                                        </div>
                                    ) : (
                                        <table className="w-full table-auto border-collapse">
                                            <tbody>
                                            {items.map((item, index) => (
                                                    <tr key={item.key} className={`border-b border-dashed border-gray-300 ${index % 2 === 0 ? 'bg-gray-50/30' : ''}`}>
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
                                                                <div className="w-full text-lg font-semibold leading-tight truncate">
                                                                    {item.name}
                                                                </div>
                                                                {item.note && (
                                                                    <div className="text-sm leading-tight text-muted-foreground">
                                                                        {item.note}
                                                                    </div>
                                                                )}
                                                            </div>
                                                        </td>

                                                        {/* Giá gốc gạch ngang ở CỘT RIÊNG chứ không nhét cạnh badge: bảng chia bề
                                                            rộng cột cho mọi hàng, nên badge đơn giá vẫn thẳng cột và bằng nhau
                                                            dù chỉ vài món được giảm. */}
                                                        {hasStruckPrices && (
                                                            <td className="py-3 pl-8 w-px text-right align-middle whitespace-nowrap">
                                                                {item.originalUnitPrice != null && (
                                                                    <span className="text-sm tabular-nums line-through text-muted-foreground">
                                                                        {formatCurrency(item.originalUnitPrice)}
                                                                    </span>
                                                                )}
                                                            </td>
                                                        )}

                                                        <td className={`py-3 w-px align-middle whitespace-nowrap ${hasStruckPrices ? 'pl-2' : 'pl-8'}`}>
                                                            <Badge variant='outline' className='justify-center w-full text-sm tabular-nums border-muted-foreground/50 text-muted-foreground'>
                                                                {formatCurrency(item.unitPrice)}
                                                            </Badge>
                                                        </td>

                                                        <td className="py-3 pl-8 w-px align-middle whitespace-nowrap">
                                                            {/* Nền nhạt thay vì nền cam đặc: màu cam đậm dành cho "Tổng tiền". */}
                                                            <Badge className='justify-center w-full text-sm border-transparent shadow-none bg-primary/10 text-primary hover:bg-primary/10'>
                                                                x{item.quantity}
                                                            </Badge>
                                                        </td>

                                                        <td className="py-3 pl-8 w-px text-lg font-semibold tabular-nums text-right align-middle whitespace-nowrap text-gray-900">
                                                            {formatCurrency(item.lineTotal)}
                                                        </td>
                                                    </tr>
                                            ))}
                                            </tbody>
                                        </table>
                                    )}
                                </div>
                            </div>

                            {/* Lớp mờ báo còn món bên dưới (xem `hasMoreItemsBelow`). Nằm đè lên đáy vùng
                                cuộn, không nhận chạm, nên không che mất thao tác cuộn nếu có. */}
                            {hasMoreItemsBelow && (
                                <div
                                    aria-hidden="true"
                                    data-testid="items-more-below"
                                    className="absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-white to-transparent pointer-events-none"
                                />
                            )}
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
                    <div className={`flex flex-col min-h-0 landscape:col-span-1 ${alignCashRows ? 'landscape:contents' : ''}`}>
                        {renderPaymentSummary()}
                    </div>
                </div>
            </div>
        </div>
    )
}
