import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import _ from 'lodash'
import moment from 'moment'
import Lottie from "lottie-react";
import { Helmet } from 'react-helmet'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ChevronLeft, CircleX, Download, FileDown, FileText, NotebookPen, Printer, SquareMenu } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui'
import { useAutoPrintQRPayment, useAutoPrintTemporaryPayment, useExportPayment, useGetOrderProvisionalBill, useInitiatePayment, useOrderBySlug, usePaymentResolver, useValidateVoucherPaymentMethod } from '@/hooks'
import { PaymentMethod, paymentStatus, PointPaymentType, Role, ROUTE } from '@/constants'
import { calculateCashTender, calculateOrderItemDisplay, calculatePlacedOrderTotals, formatCurrency, formatPhoneNumber, getApiErrorCode, getCashAmountDue, isPointQrUsable, isWalkInCustomer, loadDataToPrinter, showToast } from '@/utils'
import { ButtonLoading } from '@/components/app/loading'
import { OrderStatus, OrderTypeEnum } from '@/types'
import PaymentPageSkeleton from "@/app/client/payment/skeleton/page"
import { OrderCountdown } from '@/components/app/countdown'
import { useCartItemStore, useUpdateOrderStore, useOrderFlowStore, useCustomerDisplaySignalStore, useUserStore, OrderFlowStep } from '@/stores'
import DownloadQrCode from '@/components/app/button/download-qr-code'
import { RevealOnCustomerDisplayButton } from '@/components/app/button'
import LoadingAnimation from "@/assets/images/loading-animation.json"
import { StaffRemoveVoucherWhenPayingDialog } from '@/components/app/dialog';
import { StaffVoucherListSheetInPayment } from '@/components/app/sheet';
import { StaffLoyaltyPointSelector, StaffPaymentMethodSelect } from '@/components/app/select';
import { pickOrderForSlug } from '@/app/system/customer-display/utils'
import { resolveStaffQrDisplay } from './staff-qr-display'
import { getInitiateErrorAction } from './initiate-error-action'
import { useClearPaymentDataOnLeave } from './use-clear-payment-data-on-leave'
import { useSyncPaymentMethodToStore } from './use-sync-payment-method'
import { buildOrderSyncSignature } from './order-sync-signature'
import StaffCashTenderedPanel from './staff-cash-tendered-panel'
import { buildPaymentItemRows } from './payment-item-rows'

export default function PaymentPage() {
  const [searchParams] = useSearchParams()
  const { t } = useTranslation(['menu'])
  const { t: tToast } = useTranslation(['toast'])
  const { t: tHelmet } = useTranslation('helmet')
  const slug = searchParams.get('order')
  const navigate = useNavigate()
  // Waiter chỉ được chuyển khoản / xu (BE chặn tiền mặt, thẻ). Các role nhân viên khác vẫn
  // dùng danh sách phương thức của Staff như trước.
  const loggedInRole = useUserStore((state) => state.userInfo?.role?.name)
  const staffPaymentRole = loggedInRole === Role.WAITER ? Role.WAITER : Role.STAFF
  const { mutate: getOrderProvisionalBill, isPending: isPendingGetOrderProvisionalBill } = useGetOrderProvisionalBill()
  const { data: order, isPending, refetch: refetchOrder } = useOrderBySlug(slug)
  const { mutate: initiatePayment, isPending: isPendingInitiatePayment } =
    useInitiatePayment()
  const { mutate: validateVoucherPaymentMethod } = useValidateVoucherPaymentMethod()
  const { mutate: exportPayment, isPending: isPendingExportPayment } =
    useExportPayment()
  const {mutate: autoPrintQRPayment, isPending: isPendingAutoPrintQRPayment} = useAutoPrintQRPayment()
  const {mutate: autoPrintTemporaryPayment, isPending: isPendingAutoPrintTemporaryPayment} = useAutoPrintTemporaryPayment() 
  const { clearCart: clearCartItemStore } = useCartItemStore()
  const { signalPaid } = useCustomerDisplaySignalStore()
  const { clearStore: clearUpdateOrderStore } = useUpdateOrderStore()

  const [isPolling, setIsPolling] = useState<boolean>(false)
  const [isExpired, setIsExpired] = useState<boolean>(false)
  const [isLoading, setIsLoading] = useState<boolean>(false)
  const [isRemoveVoucherOption, setIsRemoveVoucherOption] = useState<boolean>(false)
  const [previousPaymentMethod, setPreviousPaymentMethod] = useState<PaymentMethod | undefined>()
  const [pendingPaymentMethod, setPendingPaymentMethod] = useState<PaymentMethod | undefined>()
  const isRemovingVoucherRef = useRef<boolean>(false) // Track if voucher removal is in progress
  const {
    currentStep,
    paymentData,
    isHydrated,
    initializePayment,
    setCurrentStep,
    updatePaymentMethod,
    updateQrCode,
    setOrderFromAPI,
    setCashReceived,
    clearPaymentData
  } = useOrderFlowStore()

  useClearPaymentDataOnLeave()

  const qrCodeSetRef = useRef<boolean>(false) // Track if QR code has been set to avoid repeated calls
  const initializedSlugRef = useRef<string>('') // Track initialized slug to avoid repeated initialization
  const timeDefaultExpired = "Sat Jan 01 2000 07:00:00 GMT+0700 (Indochina Time)" // Khi order không tồn tại
  // `useOrderBySlug` bật `placeholderData: keepPreviousData`, nên ngay sau khi thu ngân đổi
  // đơn, `order.result` vẫn là đơn TRƯỚC. Trang này ghi thẳng dữ liệu đó vào store dùng chung
  // với màn hình phụ, nên phải lọc theo slug trên URL trước khi dùng (TRE-476).
  const orderData = pickOrderForSlug(order?.result, slug || '')
  // Cùng lý do: chủ đơn cấp cho bộ chọn điểm tích luỹ phải là chủ của ĐÚNG đơn đang mở,
  // không được là khách của đơn trước còn đọng lại trong cache của query.
  const ownerSlug = orderData?.owner?.firstName !== 'Default' ? orderData?.owner?.slug : null

  const orderItems = order?.result?.orderItems || []
  const voucher = order?.result?.voucher || null
  const hasCustomPriceItems = orderItems.some((i) => i.isCustomPrice || (i.customPrice != null && i.customPrice > 0))

  const voucherPaymentMethods = useMemo(() =>
    orderData?.voucher?.voucherPaymentMethods || [],
    [orderData?.voucher?.voucherPaymentMethods]
  )
  const deliveryFee = orderData?.deliveryFee || 0
  const accumulatedPointsToUse = orderData?.accumulatedPointsToUse || 0
  // Use payment resolver to get available methods and handle conflicts
  const {
    effectiveMethods,
    defaultMethod,
    disabledMethods,
    reasonMap,
    bannerMessage,
  } = usePaymentResolver(orderData || null, staffPaymentRole, paymentData?.paymentMethod || null);

  // Use payment method from order flow store, fallback to default method from payment resolver
  const paymentMethod = useMemo(() => {
    // Nếu đang có pending method (đang chờ remove voucher), ưu tiên dùng nó
    if (pendingPaymentMethod) {
      return pendingPaymentMethod
    }

    // Nếu có payment data từ store và method đó có trong effective methods, ưu tiên dùng nó
    if (paymentData?.paymentMethod && effectiveMethods.includes(paymentData.paymentMethod)) {
      return paymentData.paymentMethod
    }

    // Nếu có voucher, ưu tiên dùng method của voucher
    if (voucherPaymentMethods?.length > 0) {
      return voucherPaymentMethods[0].paymentMethod
    }

    // If no voucher, use method from payment resolver
    return defaultMethod || PaymentMethod.BANK_TRANSFER
  }, [pendingPaymentMethod, paymentData?.paymentMethod, voucherPaymentMethods, defaultMethod, effectiveMethods])

  // Đồng bộ store theo phương thức đang hiển thị (voucher-derived), để màn hình phụ của
  // khách không lệch với thu ngân trước khi thu ngân bấm radio (TRE-479).
  useSyncPaymentMethodToStore(slug, paymentMethod as PaymentMethod, pendingPaymentMethod)

  // Check if there's a conflict between voucher payment methods and user's available payment methods
  const hasVoucherPaymentConflict = useMemo(() => {
    return effectiveMethods.length === 0 && !!voucher
  }, [effectiveMethods.length, voucher])

  const isDisabled = !paymentMethod || !slug

  const isPointReady =
    paymentMethod !== PaymentMethod.POINT ||
    paymentData?.pointPaymentType === PointPaymentType.QR ||
    (paymentData?.pointPaymentType === PointPaymentType.SELF &&
      !!(paymentData?.qrToken || paymentData?.transactionId))

  // Tiền khách đưa chỉ để thu ngân thối cho đúng, không gửi API. Bỏ trống thì thanh toán như cũ,
  // đã nhập mà thiếu thì chặn (TRE-479).
  const cashAmountDue = getCashAmountDue(orderData?.subtotal)
  const cashTender = calculateCashTender(cashAmountDue, paymentData?.cashReceived ?? null)
  const isCashShortage = paymentMethod === PaymentMethod.CASH && cashTender.status === 'short'

  useEffect(() => {
    if (slug) {
      // Initialize payment phase with order slug
      if (slug !== initializedSlugRef.current || currentStep !== OrderFlowStep.PAYMENT) {
        // Use current payment method from store if available, otherwise fallback to voucher method
        // const currentPaymentMethod = (voucherPaymentMethods?.[0]?.paymentMethod || PaymentMethod.BANK_TRANSFER) as PaymentMethod
        initializePayment(
          slug,
          paymentMethod as PaymentMethod
        )

        // Mark as initialized only for new slugs
        if (slug !== initializedSlugRef.current) {
          initializedSlugRef.current = slug
          qrCodeSetRef.current = false // Reset QR code tracking for new order
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, currentStep, initializePayment])


  // Ensure we're in ORDERING phase when component mounts
  useEffect(() => {
    if (isHydrated) {
      const paymentMethod = voucherPaymentMethods.find(method => method.paymentMethod === PaymentMethod.BANK_TRANSFER)
      // Switch to ORDERING phase if we're not in PAYMENT phase
      if (currentStep !== OrderFlowStep.PAYMENT) {
        setCurrentStep(OrderFlowStep.PAYMENT)
      }

      // Initialize ordering data if it doesn't exist
      if (!paymentData) {
        initializePayment(slug as string, paymentMethod?.paymentMethod as PaymentMethod)
        return
      }
    }
  }, [isHydrated, currentStep, paymentData, setCurrentStep, initializePayment, slug, voucherPaymentMethods])

  const displayItems = calculateOrderItemDisplay(orderItems, voucher)
  const cartTotals = calculatePlacedOrderTotals(displayItems, voucher, deliveryFee, accumulatedPointsToUse)

  // Get QR code from Order Flow Store or orderData as fallback
  const qrCode = paymentData?.qrCode || orderData?.payment?.qrCode || ''
  const paymentSlug = orderData?.payment?.slug || ''

  const pointPaymentType = paymentData?.pointPaymentType
  const isPointQrMode =
    paymentMethod === PaymentMethod.POINT && pointPaymentType === PointPaymentType.QR

  const qrDisplay = resolveStaffQrDisplay({
    order: orderData,
    paymentMethod: paymentMethod as PaymentMethod,
    pointPaymentType,
    storeQrCode: paymentData?.qrCode,
  })

  // Mở lại đơn đang có QR xu chờ quét (reload, quay lại từ danh sách): chọn lại POINT + qr
  // đúng MỘT lần cho mỗi đơn, để thu ngân thấy lại QR cũ thay vì bấm tạo QR mới (BE sẽ trả
  // 123008). Chỉ một lần để không giành quyền chọn của thu ngân sau đó (TRE-481).
  const restoredPointQrSlugRef = useRef<string>('')
  useEffect(() => {
    if (!slug || restoredPointQrSlugRef.current === slug) return
    if (paymentData?.orderSlug !== slug) return
    if (!isPointQrUsable(orderData)) return

    restoredPointQrSlugRef.current = slug
    if (!isPointQrMode) {
      updatePaymentMethod(PaymentMethod.POINT, undefined, undefined, PointPaymentType.QR)
    }
  }, [slug, orderData, paymentData?.orderSlug, isPointQrMode, updatePaymentMethod])

  const syncedSignatureRef = useRef<string>('')
  const orderSignature = buildOrderSyncSignature(orderData)

  // Đổi đơn thì chữ ký của đơn cũ không còn nghĩa gì.
  useEffect(() => {
    syncedSignatureRef.current = ''
  }, [slug])

  useEffect(() => {
    if (!orderData || !slug) return
    if (paymentData?.orderSlug !== slug) return
    if (orderSignature === syncedSignatureRef.current) return

    syncedSignatureRef.current = orderSignature
    setOrderFromAPI(orderData)
  }, [orderData, slug, paymentData?.orderSlug, orderSignature, setOrderFromAPI])

  // Check voucher payment method compatibility on render
  useEffect(() => {
    // Skip if voucher removal is in progress to avoid double dialog
    if (isRemovingVoucherRef.current) {
      return
    }

    if (hasVoucherPaymentConflict && voucher && !isRemoveVoucherOption) {
      // Automatically show remove voucher dialog when there's a conflict
      setIsRemoveVoucherOption(true)
    }
    // Reset dialog state when voucher is removed (voucher becomes null)
    else if (!voucher && isRemoveVoucherOption) {
      setIsRemoveVoucherOption(false)
    }
  }, [hasVoucherPaymentConflict, voucher, isRemoveVoucherOption])

  // Stable QR code update function
  const handleUpdateQrCode = useCallback(() => {
    if (qrCode && qrCode.trim() !== '' && !qrCodeSetRef.current) {
      updateQrCode(qrCode)
      qrCodeSetRef.current = true
    }
  }, [qrCode, updateQrCode])

  useEffect(() => {
    handleUpdateQrCode()
  }, [handleUpdateQrCode])

  // Check voucher payment method compatibility on render
  useEffect(() => {
    // Skip if voucher removal is in progress to avoid double dialog
    if (isRemovingVoucherRef.current) {
      return
    }

    if (hasVoucherPaymentConflict && voucher && !isRemoveVoucherOption) {
      // Automatically show remove voucher dialog when there's a conflict
      setIsRemoveVoucherOption(true)
    }
    // Reset dialog state when voucher is removed (voucher becomes null)
    else if (!voucher && isRemoveVoucherOption) {
      setIsRemoveVoucherOption(false)
    }
  }, [hasVoucherPaymentConflict, voucher, isRemoveVoucherOption])

  const handleGetOrderProvisionalBill = (slug: string) => {
    getOrderProvisionalBill(slug, {
      onSuccess: (data: Blob) => {
        showToast(tToast('toast.exportOrderProvisionalBillSuccess'))
        // Load data to print
        loadDataToPrinter(data)
      },
    })
  }

  // Check if payment amount matches order subtotal and QR code is valid
  const hasValidPaymentAndQr = orderData?.payment?.amount != null &&
    orderData?.subtotal != null &&
    orderData.payment.amount === orderData.subtotal &&
    qrCode && qrCode.trim() !== ''

  // Debug logs to check payment validation
  useEffect(() => {
    if (orderData) {
      // Remove debug logs for production
    }
  }, [orderData, qrCode, hasValidPaymentAndQr, paymentMethod])

  useEffect(() => {
    if (isExpired) {
      setIsPolling(false)
    }
  }, [isExpired])

  // Start polling when QR code exists and payment is valid, or when payment method is selected
  useEffect(() => {
    // Đơn có payment POINT mà chưa PAID: hoặc QR xu đang chờ người quét, hoặc khách vừa trả
    // và đơn đang chờ job chuyển sang PAID. Poll bất kể thu ngân đang chọn gì — kể cả khi
    // họ vừa bấm đổi sang tiền mặt đúng lúc khách trả (TC12) (TRE-481).
    if (
      !isExpired &&
      orderData?.payment?.paymentMethod === PaymentMethod.POINT &&
      orderData.status !== OrderStatus.PAID
    ) {
      setIsPolling(true)
      return
    }

    if (
      !isExpired &&
      (paymentMethod === PaymentMethod.BANK_TRANSFER ||
        paymentMethod === PaymentMethod.CASH ||
        paymentMethod === PaymentMethod.CREDIT_CARD)
    ) {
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
      } else if (orderData?.payment && !qrCode && orderData.payment.amount === orderData.subtotal) {
        // Case 3: Payment exists but no QR code (amount < 2000) - start polling
        setIsPolling(true)
      } else if (!orderData?.payment) {
        // Case 4: No payment exists yet - start polling to wait for payment creation
        setIsPolling(true)
      } else if (paymentMethod === PaymentMethod.CREDIT_CARD && orderData?.payment) {
        // Case 5: CREDIT_CARD - Payment exists, check if order is PAID
        // For CREDIT_CARD, continue polling until order status is PAID
        if (orderData.status === OrderStatus.PAID) {
          setIsPolling(false)
        } else {
          setIsPolling(true)
        }
      } else {
        // Case 6: Other cases - stop polling only if order is already PAID
        if (orderData?.status === OrderStatus.PAID) {
          setIsPolling(false)
        } else {
          // Keep current polling state, don't force stop
          // This prevents overriding manual polling start from handleConfirmPayment
        }
      }
    } else {
      setIsPolling(false)
    }
  }, [hasValidPaymentAndQr, isExpired, orderData, paymentMethod, qrCode])

  // Stable polling function
  const handlePolling = useCallback(async () => {
    const updatedOrder = await refetchOrder()
    const orderStatus = updatedOrder.data?.result?.status
    const updatedOrderData = updatedOrder.data?.result

    // Sync order data with Order Flow Store
    if (updatedOrderData) {
      // setOrderFromAPI(updatedOrderData)
    }

    // Only update QR code if it's not already set and becomes available during polling
    if (updatedOrderData?.payment?.qrCode &&
      updatedOrderData.payment.qrCode.trim() !== '' &&
      !qrCodeSetRef.current) {
      updateQrCode(updatedOrderData.payment.qrCode)
      qrCodeSetRef.current = true
    }

    if (orderStatus === OrderStatus.PAID) {
      // Sync orderData vào store TRƯỚC KHI clear để customer-display có thể detect PAID
      // Đảm bảo sync với status PAID vào store (updatedOrderData.status === "paid")
      if (updatedOrderData && 
          updatedOrderData.status === OrderStatus.PAID &&
          paymentData?.orderSlug === updatedOrderData.slug) {
        setOrderFromAPI(updatedOrderData)
      }
      
      // Delay một chút để đảm bảo customer-display có thể detect PAID từ store
      // Sau đó mới clear và navigate
      // Báo sang màn khách TRƯỚC khi dọn phiên: màn phụ không tự đoán được thời điểm này
      // (nó poll 2 giây/lần, còn ta dọn sau 200ms), nên lời cảm ơn phải do bên này bật.
      signalPaid()

      setTimeout(() => {
        clearCartItemStore()
        clearUpdateOrderStore()
        clearPaymentData()
        setIsLoading(false)
        navigate(`${ROUTE.ORDER_SUCCESS}/${slug}`)
      }, 200) // Delay 200ms để đảm bảo store được update và customer-display có thể detect
      
      return true // Signal to stop polling
    } else {
      // Turn off loading if order is updated but not yet paid (for orders without QR code)
      if (updatedOrderData?.payment && !updatedOrderData.payment.qrCode &&
        updatedOrderData.payment.amount === updatedOrderData.subtotal) {
        setIsLoading(false)
      }
      return false // Continue polling
    }
  }, [refetchOrder, updateQrCode, clearCartItemStore, clearUpdateOrderStore, clearPaymentData, navigate, slug, paymentData?.orderSlug, setOrderFromAPI, signalPaid])

  //polling order status every 3 seconds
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
      if (pollingInterval) clearInterval(pollingInterval)
    }
  }, [isPolling, handlePolling])

  const handleSelectPaymentMethod = (selectedPaymentMethod: PaymentMethod, transactionId?: string, qrToken?: string, pointPaymentType?: PointPaymentType) => {
    // Lưu method hiện tại để có thể restore nếu validate fail
    setPreviousPaymentMethod(paymentMethod as PaymentMethod)

    // Set pending method ngay để UI cập nhật mượt mà
    setPendingPaymentMethod(selectedPaymentMethod)

    // Check if selected method is disabled
    const isMethodDisabled = disabledMethods.includes(selectedPaymentMethod)

    // Show dialog if method is disabled
    if (isMethodDisabled) {
      if (!isRemoveVoucherOption) {
        setIsRemoveVoucherOption(true)
      }
      setIsLoading(false)
      return
    }

    if (voucher?.slug) {
      validateVoucherPaymentMethod(
        { slug: voucher.slug, paymentMethod: selectedPaymentMethod },
        {
          onSuccess: () => {
            updatePaymentMethod(selectedPaymentMethod, transactionId, qrToken, pointPaymentType)
            setPendingPaymentMethod(undefined)
            setPreviousPaymentMethod(undefined)
            setIsLoading(false)
          },
          onError: () => {
            setPendingPaymentMethod(undefined)
            setIsRemoveVoucherOption(true)
            setIsLoading(false)
          },
        }
      )
    } else {
      updatePaymentMethod(selectedPaymentMethod, transactionId, qrToken, pointPaymentType)
      setPendingPaymentMethod(undefined)
      setPreviousPaymentMethod(undefined)
      setIsLoading(false)
    }
  }

  const handleInitiateError = (error: unknown) => {
    const code = getApiErrorCode(error)
    const action = getInitiateErrorAction(code)
    if (action.refetch) refetchOrder()
    if (action.poll) setIsPolling(true)
    setIsLoading(false)
  }

  const handleConfirmPayment = () => {
    if (!slug || !paymentMethod) return
    if (isCashShortage) return
    setIsLoading(true)

    if (paymentMethod === PaymentMethod.BANK_TRANSFER) {
      initiatePayment(
        { orderSlug: slug, paymentMethod },
        {
          onSuccess: (data) => {
            // Set QR code immediately from response if available
            if (data.result.qrCode && data.result.qrCode.trim() !== '') {
              updateQrCode(data.result.qrCode)
              qrCodeSetRef.current = true
            }
            // Refetch order to get latest payment data and sync with customer display
            refetchOrder()
            setIsPolling(true)

            // Only turn off loading if we get a QR code (amount > 2000)
            if (data.result.qrCode) {
              setIsLoading(false)
            }
          },
          onError: handleInitiateError,
        },
      )
    } else if (paymentMethod === PaymentMethod.CASH) {
      initiatePayment(
        { orderSlug: slug, paymentMethod },
        {
          onSuccess: () => {
            // Điều hướng ngay khi thanh toán CASH thành công (giống client page)
            signalPaid()
            clearPaymentData()
            navigate(`${ROUTE.ORDER_SUCCESS}/${slug}`)
          },
          onError: handleInitiateError,
        },
      )
    } else if (paymentMethod === PaymentMethod.CREDIT_CARD) {
      initiatePayment(
        { orderSlug: slug, paymentMethod, transactionId: paymentData?.transactionId },
        {
          onSuccess: () => {
            setIsPolling(true)
            refetchOrder()
          },
          onError: handleInitiateError,
        },
      )
    } else if (paymentMethod === PaymentMethod.POINT && paymentData?.pointPaymentType === PointPaymentType.QR) {
      initiatePayment(
        { orderSlug: slug, paymentMethod, pointPaymentType: PointPaymentType.QR },
        {
          onSuccess: (data) => {
            if (data.result.qrCode && data.result.qrCode.trim() !== '') {
              updateQrCode(data.result.qrCode)
              qrCodeSetRef.current = true
            }
            // Chưa ai trả: đơn vẫn pending tới khi khách quét, nên chỉ hiện QR và poll.
            setIsPolling(true)
            // Chỉ tắt loading SAU KHI order mới (với QR) đã về, không tắt ngay: tắt sớm để lộ
            // nút "Tạo QR" một nhịp, bấm lần nữa sẽ gặp 123008 (đơn đã có QR).
            refetchOrder().finally(() => setIsLoading(false))
          },
          onError: handleInitiateError,
        },
      )
    } else if (paymentMethod === PaymentMethod.POINT) {
      initiatePayment(
        {
          orderSlug: slug,
          paymentMethod,
          membershipCard: paymentData?.qrToken ? undefined : paymentData?.transactionId,
          qrToken: paymentData?.qrToken || undefined,
          pointPaymentType: PointPaymentType.SELF,
        },
        {
          onSuccess: () => {
            // Điều hướng ngay khi thanh toán POINT thành công (giống CASH - thanh toán ngay lập tức)
            signalPaid()
            clearPaymentData()
            navigate(`${ROUTE.ORDER_SUCCESS}/${slug}`)
          },
          onError: handleInitiateError,
        },
      )
    }
  }

  const handleExportPayment = () => {
    if (!slug) return
    exportPayment(paymentSlug, {
      onSuccess: (data: Blob) => {
        showToast(tToast('toast.exportPaymentSuccess'))
        // Load data to print
        loadDataToPrinter(data)
      },
    })
  }

  const handleAutoPrintQRPayment = () => {
    if (!slug) return
    autoPrintQRPayment(slug, {
      onSuccess: () => {
        showToast(tToast('toast.autoPrintQRPaymentSuccess'))
      },
      onError: () => {
        showToast(tToast('toast.autoPrintQRPaymentError'))
      },
    })
  }

  const handleAutoPrintTemporaryPayment = () => {
    if (!slug) return
    autoPrintTemporaryPayment(slug, {
      onSuccess: () => {
        showToast(tToast('toast.autoPrintTemporaryPaymentSuccess'))
      },
      onError: () => {
        showToast(tToast('toast.autoPrintTemporaryPaymentError'))
      },
    })
  }

  const handleExpire = useCallback((value: boolean) => {
    setIsExpired(value)
    if (value) {
      // Clear payment store when order expires
      clearPaymentData()
    }
  }, [clearPaymentData])

  if (isExpired) {
    return (
      <div className="container py-20 lg:h-[60vh]">
        <div className="flex flex-col gap-5 justify-center items-center">
          <CircleX className="w-32 h-32 text-destructive" />
          <p className="text-center text-muted-foreground">
            {t('order.orderExpired')}
          </p>
          <Button variant="default" onClick={() => navigate(-1)}>
            {t('order.goBackToMenu')}
          </Button>
        </div>
      </div>
    )
  }

  if (isPending) return <PaymentPageSkeleton />

  // ---- Dữ liệu hiển thị (bố cục 2 cột) ----
  const orderResult = order?.result
  const owner = orderResult?.owner
  // Chủ đơn là nhân viên (mặc định khi chưa chọn khách) hoặc tài khoản "Default" → "Khách lẻ"
  const isCustomerOwner = !!owner && owner.role?.name === Role.CUSTOMER && !isWalkInCustomer(owner)

  const orderTypeLabel = (() => {
    if (!orderResult) return ''
    if (orderResult.type === OrderTypeEnum.AT_TABLE) {
      return [t('order.dineIn'), orderResult.table?.name ? t('menu.tableLabel', { name: orderResult.table.name }) : '']
        .filter(Boolean)
        .join(' · ')
    }
    if (orderResult.type === OrderTypeEnum.DELIVERY) return t('order.delivery')
    const pickup = orderResult.timeLeftTakeOut === 0
      ? t('menu.immediately')
      : `${t('menu.waiting')} ${orderResult.timeLeftTakeOut} ${t('menu.minutes')}`
    return `${t('order.takeAway')} · ${pickup}`
  })()

  // Gộp các dòng món giống hệt nhau chỉ để hiển thị (xem buildPaymentItemRows)
  const itemRows = buildPaymentItemRows(orderResult?.orderItems ?? [], displayItems, voucher)

  // Chỉ hiện tạm tính và các dòng giảm / phí khi có — không còn các dòng "- 0 đ"
  const hasBreakdown = !!orderResult && !hasCustomPriceItems && (
    (cartTotals?.promotionDiscount || 0) > 0 ||
    (cartTotals?.voucherDiscount || 0) > 0 ||
    (orderResult.accumulatedPointsToUse || 0) > 0 ||
    orderResult.type === OrderTypeEnum.DELIVERY
  )

  const isQrShown = !!qrDisplay.variant
  const showProvisionalActions =
    paymentMethod === PaymentMethod.BANK_TRANSFER ||
    paymentMethod === PaymentMethod.CASH ||
    paymentMethod === PaymentMethod.POINT
  const hasPaymentMethod = showProvisionalActions || paymentMethod === PaymentMethod.CREDIT_CARD

  return (
    <div className="pb-8">
      {isLoading && (
        <div className="flex fixed inset-0 z-50 justify-center items-center bg-white bg-opacity-40">
          <div className="w-64 h-64">
            <Lottie animationData={LoadingAnimation} loop={true} />
          </div>
        </div>
      )}
      <Helmet>
        <meta charSet='utf-8' />
        <title>
          {tHelmet('helmet.payment.title')}
        </title>
        <meta name='description' content={tHelmet('helmet.bankConfig.title')} />
      </Helmet>

      {/* Tiêu đề: quay lại thực đơn (nút phụ) · mã đơn · loại đơn · đồng hồ · soát màn khách.
          Dính ở đầu vùng cuộn để luôn thấy mã đơn và thời gian còn lại khi cuộn danh sách món.
          -mx-4 px-4: phủ hết bề ngang vùng nội dung (main có px-4) để nội dung cuộn qua không lộ. */}
      <div className="flex sticky top-0 z-20 flex-wrap gap-x-3 gap-y-2 items-center px-4 py-2 -mx-4 border-b bg-background">
        <Button variant="ghost" size="sm" className="gap-1 px-2 -ml-2 text-muted-foreground" onClick={() => navigate(-1)}>
          <ChevronLeft className="w-4 h-4" />
          {t('order.backToMenu')}
        </Button>
        <h1 className="flex gap-2 items-center text-lg font-semibold">
          <SquareMenu className="w-5 h-5" />
          {t('menu.payment')}
          <span>{orderResult?.referenceNumber ? `#${orderResult.referenceNumber}` : `#${slug}`}</span>
        </h1>
        {orderTypeLabel && (
          <span className="inline-flex items-center px-2.5 h-7 text-sm font-semibold rounded-full bg-muted">
            {orderTypeLabel}
          </span>
        )}
        <div className="flex-1" />
        {/* Màn hình phụ che SĐT và ẩn địa chỉ ở bước thanh toán vì nó quay ra quầy.
            Nút này hé lại đúng một nhịp ngắn để khách soát — lỗi hay gặp nhất là nghe
            khách đọc rồi gõ sai số nhà hoặc số điện thoại, mà bản che thì không soát được. */}
        <OrderCountdown
          variant="inline"
          createdAt={order?.result.createdAt || timeDefaultExpired}
          setIsExpired={handleExpire}
        />
        {order && <RevealOnCustomerDisplayButton />}
      </div>

      {order && orderResult && (
        <div className="grid gap-5 items-start mt-4 lg:grid-cols-[minmax(0,1fr)_26rem]">
          {/* ===== Cột trái: soát đơn ===== */}
          <div className="flex flex-col gap-4 min-w-0">
            <div className="px-5 py-4 rounded-xl border bg-background">
              <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-4 gap-y-2.5 text-sm">
                <dt className="text-muted-foreground">{t('order.customer')}</dt>
                <dd className="min-w-0 font-medium">
                  {isCustomerOwner ? (
                    <>
                      {`${owner?.lastName ?? ''} ${owner?.firstName ?? ''}`.trim()}
                      {owner?.phonenumber && (
                        <span className="font-normal text-muted-foreground"> · {formatPhoneNumber(owner.phonenumber)}</span>
                      )}
                    </>
                  ) : (
                    t('order.walkInCustomer')
                  )}
                </dd>
                <dt className="text-muted-foreground">{t('order.orderDate')}</dt>
                <dd className="min-w-0">
                  {moment(orderResult.createdAt).format('HH:mm · DD/MM/YYYY')}
                  {orderResult.approvalBy?.firstName && (
                    <span className="text-muted-foreground">
                      {` · ${t('order.cashier')} ${orderResult.approvalBy.firstName} ${orderResult.approvalBy.lastName ?? ''}`.trimEnd()}
                    </span>
                  )}
                </dd>
                {orderResult.type === OrderTypeEnum.DELIVERY && orderResult.deliveryTo && (
                  <>
                    <dt className="text-muted-foreground">{t('order.deliveryAddress')}</dt>
                    <dd className="min-w-0 break-words">
                      {orderResult.deliveryTo.formattedAddress}
                      {orderResult.deliveryPhone && (
                        <span className="text-muted-foreground">
                          {` · ${t('order.recipient')}: ${formatPhoneNumber(orderResult.deliveryPhone)}`}
                        </span>
                      )}
                    </dd>
                  </>
                )}
                {orderResult.description && (
                  <>
                    <dt className="text-muted-foreground">{t('order.note')}</dt>
                    <dd className="min-w-0">
                      <span className="block px-2.5 py-2 text-orange-900 bg-orange-50 rounded-md dark:bg-orange-950 dark:text-orange-100">
                        {orderResult.description}
                      </span>
                    </dd>
                  </>
                )}
              </dl>
            </div>

            <div className="overflow-hidden rounded-xl border bg-background">
              <h2 className="px-5 py-3 text-sm font-semibold border-b bg-muted/50">
                {t('order.itemsCount', { n: itemRows.reduce((sum, row) => sum + row.quantity, 0) })}
              </h2>
              {itemRows.map((row) => (
                <div key={row.key} className="flex gap-4 items-start px-5 py-3 border-b last:border-b-0">
                  <div className="flex flex-col flex-1 gap-0.5 min-w-0">
                    <span className="font-semibold">
                      <span className={`tabular-nums ${row.quantity > 1 ? 'text-primary' : 'text-muted-foreground'}`}>
                        {`${row.quantity} ×`}
                      </span>{' '}
                      {row.name}
                    </span>
                    {row.size && <span className="text-[13px] text-muted-foreground">{row.size}</span>}
                    {row.note && (
                      <span className="inline-flex gap-1 items-start self-start px-2 py-1 mt-1 max-w-full text-[13px] font-medium text-orange-800 bg-orange-50 rounded-md dark:bg-orange-950 dark:text-orange-200">
                        <NotebookPen className="mt-0.5 w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span className="break-words min-w-0">{row.note}</span>
                      </span>
                    )}
                  </div>
                  <div className="flex flex-col gap-0.5 items-end tabular-nums shrink-0">
                    <span className="font-semibold">{formatCurrency(row.unitPrice * row.quantity)}</span>
                    {row.showStrike && (
                      <span className="text-[13px] line-through text-muted-foreground">
                        {formatCurrency(row.originalUnitPrice * row.quantity)}
                      </span>
                    )}
                    {row.quantity > 1 && (
                      <span className="text-[13px] text-muted-foreground">
                        {`${formatCurrency(row.unitPrice)} ${t('order.perUnit')}`}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* ===== Cột phải: MỘT khung liền (tổng · voucher · điểm · phương thức · nút), đứng yên khi cuộn ===== */}
          {/* lg:top-[4.5rem]: dính ngay dưới dòng tiêu đề (cũng dính). Khung cao hơn phần nhìn thấy
              (mở QR / ô tiền mặt trên màn thấp) thì tự cuộn bên trong để luôn bấm được nút Thanh toán.
              [&>*]:shrink-0: không cho các phần co lại khi khung bị giới hạn chiều cao — thiếu nó,
              flex ép dòng voucher mỏng đi và cắt hàng nút ở đáy thay vì cuộn. */}
          <div className="flex overflow-hidden flex-col rounded-xl border divide-y lg:sticky lg:top-[4.5rem] lg:max-h-[calc(100dvh-13rem)] lg:overflow-y-auto bg-background [&>*]:shrink-0">
            {/* Tổng thanh toán */}
            <div className="flex flex-col gap-1.5 px-5 py-4 text-sm tabular-nums">
              {hasBreakdown && (
                <>
                  <div className="flex justify-between text-muted-foreground">
                    <span>{t('order.tempTotal')}</span>
                    <span>{formatCurrency(orderResult.originalSubtotal || 0)}</span>
                  </div>
                  {(cartTotals?.promotionDiscount || 0) > 0 && (
                    <div className="flex justify-between text-green-700">
                      <span>{t('order.promotionDiscount')}</span>
                      <span>−{formatCurrency(cartTotals?.promotionDiscount || 0)}</span>
                    </div>
                  )}
                  {(cartTotals?.voucherDiscount || 0) > 0 && (
                    <div className="flex justify-between text-green-700">
                      <span>{t('order.voucher')}</span>
                      <span>−{formatCurrency(cartTotals?.voucherDiscount || 0)}</span>
                    </div>
                  )}
                  {(orderResult.accumulatedPointsToUse || 0) > 0 && (
                    <div className="flex justify-between text-green-700">
                      <span>{t('order.loyaltyPoint')}</span>
                      <span>−{formatCurrency(orderResult.accumulatedPointsToUse || 0)}</span>
                    </div>
                  )}
                  {orderResult.type === OrderTypeEnum.DELIVERY && (
                    <div className="flex justify-between text-muted-foreground">
                      <span>{t('order.deliveryFee')}</span>
                      <span>{formatCurrency(orderResult.deliveryFee || 0)}</span>
                    </div>
                  )}
                </>
              )}
              <div className={`flex justify-between items-baseline ${hasBreakdown ? 'pt-2 mt-1 border-t' : ''}`}>
                <span className="text-base font-semibold">{t('order.grandTotalPayment')}</span>
                <span className={`text-3xl font-extrabold ${hasCustomPriceItems ? 'text-orange-600' : 'text-primary'}`}>
                  {formatCurrency(orderResult.subtotal)}
                </span>
              </div>
            </div>

            {!hasCustomPriceItems && (
              <StaffVoucherListSheetInPayment
                order={order?.result}
                onSuccess={() => {
                  refetchOrder().then(() => {
                    if (slug) {
                      initializePayment(slug, (paymentData?.paymentMethod || paymentMethod) as PaymentMethod)
                    }
                  })
                }}
              />
            )}

            {/* Remove Voucher Dialog */}
            {isRemoveVoucherOption && (
              <StaffRemoveVoucherWhenPayingDialog
                voucher={voucher}
                selectedPaymentMethod={pendingPaymentMethod || paymentMethod || PaymentMethod.BANK_TRANSFER}
                previousPaymentMethod={previousPaymentMethod}
                isOpen={isRemoveVoucherOption}
                onOpenChange={setIsRemoveVoucherOption}
                order={order?.result}
                onRemoveStart={() => {
                  // Set flag immediately when user clicks remove
                  isRemovingVoucherRef.current = true
                }}
                onCancel={() => {
                  // Reset pending payment method sau khi cancel
                  setPendingPaymentMethod(undefined)
                  // Reset previous payment method
                  setPreviousPaymentMethod(undefined)
                  // Reset voucher removal flag
                  isRemovingVoucherRef.current = false
                }}
                onSuccess={() => {
                  // Không reset initializedSlugRef để tránh trigger lại initializePayment
                  qrCodeSetRef.current = false

                  // Explicitly close dialog FIRST to prevent flicker
                  setIsRemoveVoucherOption(false)

                  // Reset states sau khi đã sync order data
                  setPreviousPaymentMethod(undefined)

                  // Sync updated order data với Order Flow Store
                  // setOrderFromAPI(updatedOrder)
                  const selectedMethod = pendingPaymentMethod || PaymentMethod.BANK_TRANSFER

                  // Reset states sau khi đã sync order data
                  setPendingPaymentMethod(selectedMethod as PaymentMethod)

                  // Update payment method in store immediately BEFORE refetch
                  updatePaymentMethod(selectedMethod as PaymentMethod, paymentData?.transactionId, paymentData?.qrToken)

                  // Refetch order data immediately
                  refetchOrder().then(() => {
                    // Re-initialize payment with updated order data (no voucher)
                    if (slug) {
                      initializePayment(slug, (paymentData?.paymentMethod || selectedMethod) as PaymentMethod)
                    }

                    // Reset flag after everything is complete - allow new voucher dialogs
                    setTimeout(() => {
                      isRemovingVoucherRef.current = false
                      setPendingPaymentMethod(undefined)
                    }, 100)
                  })
                }}
              />
            )}

            {/* Điểm tích lũy đứng TRƯỚC phương thức: dùng điểm làm đổi số tiền phải trả */}
            {!hasCustomPriceItems && order?.result.owner.firstName !== 'Default' && order?.result.owner.role.name === Role.CUSTOMER && (
              <StaffLoyaltyPointSelector
                usedPoints={order.result.accumulatedPointsToUse}
                orderSlug={slug ?? ''}
                ownerSlug={ownerSlug ?? null}
                total={order.result.subtotal}
                onSuccess={() => {
                  refetchOrder().then(() => {
                    // Re-initialize payment with updated order data after voucher update
                    if (slug) {
                      initializePayment(slug, (paymentData?.paymentMethod || paymentMethod) as PaymentMethod)
                    }
                  })
                }}
              />
            )}

            {/* Payment method */}
            {/* Show banner message if exists */}
            {bannerMessage && (
              <div className="px-5 py-3 text-sm text-orange-800 bg-orange-50 dark:bg-orange-950 dark:text-orange-200">
                <p>{bannerMessage}</p>
              </div>
            )}
            <StaffPaymentMethodSelect
              order={order?.result}
              paymentMethod={effectiveMethods}
              defaultMethod={paymentMethod as PaymentMethod}
              disabledMethods={disabledMethods}
              disabledReasons={reasonMap}
              qrCode={qrDisplay.qrCode}
              qrVariant={qrDisplay.variant}
              pointPaymentType={paymentData?.pointPaymentType}
              total={order.result ? order.result.subtotal : 0}
              onSubmit={handleSelectPaymentMethod}
              initialQrToken={paymentData?.qrToken}
              sidePanel={
                paymentMethod === PaymentMethod.CASH ? (
                  <StaffCashTenderedPanel
                    amountDue={cashAmountDue}
                    value={paymentData?.cashReceived ?? null}
                    onChange={setCashReceived}
                    onSubmit={() => {
                      if (!isPendingInitiatePayment) handleConfirmPayment()
                    }}
                  />
                ) : undefined
              }
            />

            {/* Thao tác: một nút chính duy nhất, các thao tác in / xuất là nút viền phụ */}
            {hasPaymentMethod && (
              <div className="flex flex-col gap-2 px-5 py-4">
                {isQrShown ? (
                  // Đang hiện QR: một hàng nút đều nhau cho QR (Tải / Xuất / In), cùng kiểu viền,
                  // nhãn ngắn kèm icon. QR xu chỉ có nút Tải.
                  <div className={`grid gap-2 ${qrDisplay.variant === 'bank-transfer' ? 'grid-cols-3' : 'grid-cols-1'}`}>
                    <DownloadQrCode
                      qrCode={qrDisplay.qrCode}
                      slug={slug}
                      variant="outline"
                      className="gap-1.5 px-2 w-full"
                      label={<><Download className="w-4 h-4" />{t('paymentMethod.downloadQrShort')}</>}
                    />
                    {qrDisplay.variant === 'bank-transfer' && (
                      <>
                        <Button
                          variant="outline"
                          className="gap-1.5 px-2 w-full"
                          disabled={isDisabled || isPendingExportPayment}
                          onClick={handleExportPayment}
                          title={t('paymentMethod.exportPayment')}
                        >
                          {isPendingExportPayment ? <ButtonLoading /> : <FileDown className="w-4 h-4" />}
                          {t('paymentMethod.exportQrShort')}
                        </Button>
                        <Button
                          variant="outline"
                          className="gap-1.5 px-2 w-full"
                          disabled={isDisabled || isPendingAutoPrintQRPayment}
                          onClick={() => handleAutoPrintQRPayment()}
                          title={t('paymentMethod.autoPrintQRPayment')}
                        >
                          {isPendingAutoPrintQRPayment ? <ButtonLoading /> : <Printer className="w-4 h-4" />}
                          {t('paymentMethod.printQrShort')}
                        </Button>
                      </>
                    )}
                  </div>
                ) : (
                  <Button
                    disabled={
                      isDisabled ||
                      isPendingInitiatePayment ||
                      !isPointReady ||
                      isCashShortage ||
                      // POINT+qr riêng: isPendingInitiatePayment tắt ngay khi request settle,
                      // TRƯỚC KHI refetchOrder() (đợi order mang QR mới) xong — khoá thêm bằng
                      // isLoading cho tới lúc đó để tránh bấm lần hai ra 123008 (TRE-481 #6).
                      (isPointQrMode && isLoading)
                    }
                    className="w-full h-12 text-base font-bold"
                    onClick={handleConfirmPayment}
                  >
                    {isPendingInitiatePayment && <ButtonLoading />}
                    {isPointQrMode
                      ? t('paymentMethod.createPointQr')
                      : `${t('paymentMethod.confirmPayment')} · ${formatCurrency(orderResult.subtotal)}`}
                  </Button>
                )}

                {showProvisionalActions && (
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      variant="outline"
                      disabled={isDisabled || isPendingGetOrderProvisionalBill}
                      className="h-auto min-h-9 min-w-0 px-3 py-2 leading-tight text-center whitespace-normal"
                      onClick={() => handleGetOrderProvisionalBill(slug as string)}
                    >
                      {isPendingGetOrderProvisionalBill ? <ButtonLoading /> : <FileText className="w-4 h-4" />}
                      {t('paymentMethod.exportOrderProvisionalBill')}
                    </Button>
                    <Button
                      variant="outline"
                      disabled={isDisabled || isPendingAutoPrintTemporaryPayment}
                      className="h-auto min-h-9 min-w-0 px-3 py-2 leading-tight text-center whitespace-normal"
                      onClick={() => handleAutoPrintTemporaryPayment()}
                    >
                      {isPendingAutoPrintTemporaryPayment ? <ButtonLoading /> : <Printer className="w-4 h-4" />}
                      {t('paymentMethod.autoPrintTemporaryPayment')}
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
