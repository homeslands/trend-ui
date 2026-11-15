import { useEffect, useState, useCallback, useMemo } from 'react'
import moment from 'moment'
import { useTranslation } from 'react-i18next'
import {
  Check,
  Info,
  ChevronRight,
  Copy,
  TicketPercent,
} from 'lucide-react'

import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
  Button,
  ScrollArea,
  Input,
  Progress,
  Label,
  SheetFooter,
  Checkbox,
} from '@/components/ui'
import { VoucherQrScanButton } from '@/components/app/button'
import {
  usePagination,
  useViewportHeight,
  useSpecificVoucher,
  useValidateVoucher,
  useVouchersForOrder,
  useUpdateVoucherInOrder,
  useVoucherCartFix,
  useVoucherScanRejection,
} from '@/hooks'
import { formatCurrency, isVoucherApplicableToCartItems, showErrorToast, showToast, normalizeVoucherCartLines } from '@/utils'
import { isVoucherExpired, isVoucherInActiveTimeWindow } from '@/utils/voucher-time'
import {
  IValidateVoucherRequest,
  IVoucher,
  IGetAllVoucherRequest,
  IOrder,
} from '@/types'
import { useOrderFlowStore, useThemeStore, useUserStore } from '@/stores'
import { cn } from '@/lib/utils'
import { LogoIcon } from '@/assets/images'
import { Role, VOUCHER_TYPE, VOUCHER_USAGE_FREQUENCY_UNIT } from '@/constants'

export default function StaffVoucherListSheetInPayment({
  onSuccess,
  order,
}: {
  onSuccess: () => void
  order?: IOrder | null
}) {
  const viewportHeight = useViewportHeight()
  const { getTheme } = useThemeStore()
  const { t } = useTranslation(['voucher'])
  const { t: tToast } = useTranslation('toast')
  const { userInfo } = useUserStore()
  const { paymentData, setOrderFromAPI } = useOrderFlowStore()
  const { mutate: validateVoucher } = useValidateVoucher()
  const { mutate: updateVoucherInOrder } = useUpdateVoucherInOrder()
  const { pagination } = usePagination()
  const [sheetOpen, setSheetOpen] = useState(false)
  const [localVoucherList, setLocalVoucherList] = useState<IVoucher[]>([])
  const [selectedVoucher, setSelectedVoucher] = useState<string>('')
  // Voucher đang mở phần "Điều kiện" ngay trong thẻ (thay cho tooltip / popover đè lên thẻ khác)
  const [expandedConditionSlug, setExpandedConditionSlug] = useState<string | null>(null)
  const [inputValue, setInputValue] = useState<string>('')
  // Voucher vừa quét từ QR. Phải giữ riêng ra vì effect gom trang bên dưới có
  // `localVoucherList.length` trong deps: chính cú unshift của luồng quét làm length đổi
  // → effect chạy lại → nhánh "replace" dựng lại danh sách từ trang đã fetch và xoá mất
  // voucher vừa chèn. Giữ nó ở đây để nhánh replace chèn lại, y như `specificVoucher`.
  const [scannedVoucher, setScannedVoucher] = useState<IVoucher | null>(null)
  // Pagination state for load more
  const [currentPage, setCurrentPage] = useState(1)
  const [hasMore, setHasMore] = useState(true)
  const [isLoadingMore, setIsLoadingMore] = useState(false)

  const storeOrderSlug = paymentData?.orderSlug
  const storedOrderDataSlug = paymentData?.orderData?.slug
  const storedVoucherSlug = paymentData?.orderData?.voucher?.slug || null
  const storedUpdatedAt =
    (paymentData?.orderData as { updatedAt?: string })?.updatedAt || null

  useEffect(() => {
    if (!order || !storeOrderSlug) return
    if (storeOrderSlug !== order.slug) return

    const currentVoucherSlug = order.voucher?.slug || null
    const currentUpdatedAt = (order as { updatedAt?: string })?.updatedAt || null
    const shouldSync =
      !paymentData?.orderData ||
      storedOrderDataSlug !== order.slug ||
      storedVoucherSlug !== currentVoucherSlug ||
      (storedUpdatedAt && currentUpdatedAt ? storedUpdatedAt !== currentUpdatedAt : false)

    if (shouldSync) {
      setOrderFromAPI(order)
    }
  }, [
    order,
    paymentData?.orderData,
    setOrderFromAPI,
    storeOrderSlug,
    storedOrderDataSlug,
    storedUpdatedAt,
    storedVoucherSlug,
  ])

  const orderData = paymentData?.orderData || order || null
  const voucher = orderData?.voucher || null

  // Ưu tiên method đang được chọn trong store, sau đó fallback sang method đầu tiên của voucher
  const paymentMethod = useMemo(() => {
    if (paymentData?.paymentMethod) return paymentData.paymentMethod
    if (voucher?.voucherPaymentMethods?.length && voucher.voucherPaymentMethods.length > 0) {
      return voucher.voucherPaymentMethods[0].paymentMethod
    }
    return undefined
  }, [paymentData?.paymentMethod, voucher?.voucherPaymentMethods])

  // const displayItems = calculateOrderItemDisplay(orderData?.orderItems || [], voucher) // Không dùng nữa vì tính từ nonGiftOrderItems

  // 1. Owner là khách hàng có tài khoản (Lấy theo userInfo của nhân viên)
  const isCustomerOwner =
    !!orderData?.owner &&
    orderData.owner.role.name === Role.CUSTOMER &&
    orderData.owner.phonenumber !== 'default-customer';

  const nonGiftOrderItems = useMemo(() => {
    return (orderData?.orderItems || []).filter(item => {
      const legacyGiftFlag = (item as { isGift?: boolean }).isGift
      const productGiftFlag = (item.variant?.product as { isGift?: boolean })?.isGift
      return !(legacyGiftFlag ?? productGiftFlag)
    })
  }, [orderData?.orderItems])

  // ✅ Tính minOrderValue chỉ từ nonGiftOrderItems (không tính gift items)
  const minOrderValue = useMemo(() => {
    return nonGiftOrderItems.reduce((total, item) => {
      const original = item.variant.price || 0
      // Tính promotion discount từ promotion.value (IOrderDetail không có promotionDiscount property)
      const promotionDiscount = item.promotion?.value
        ? original * item.quantity * (item.promotion.value / 100)
        : 0
      return total + (original * item.quantity - promotionDiscount)
    }, 0)
  }, [nonGiftOrderItems])

  const voucherForOrderRequestParam: IGetAllVoucherRequest = useMemo(() => ({
    hasPaging: true,
    page: currentPage,
    size: pagination.pageSize,
    ...(isCustomerOwner ? { user: orderData?.owner?.slug || '' } : {}),
    ...(paymentMethod ? { paymentMethod } : {}),
    minOrderValue: minOrderValue,
    orderItems: nonGiftOrderItems.map(item => ({
      quantity: item.quantity,
      variant: item.variant.slug,
      promotion: item.promotion ? item.promotion.slug : '',
      order: item.slug || '',
    })),
  }), [currentPage, pagination.pageSize, isCustomerOwner, orderData?.owner?.slug, paymentMethod, minOrderValue, nonGiftOrderItems])

  const { data: voucherList, refetch: refetchVoucherList } = useVouchersForOrder(
    voucherForOrderRequestParam,
    !!sheetOpen
  );

  const { data: specificVoucher, refetch: refetchSpecificVoucher } = useSpecificVoucher(
    {
      code: inputValue
    },
    !!sheetOpen && !!inputValue && inputValue.trim().length > 0
  )

  const isVoucherSelected = (voucherSlug: string) => {
    // Nếu user đã chọn voucher mới, chỉ hiển thị voucher đó là selected
    if (selectedVoucher && selectedVoucher !== '') {
      return selectedVoucher === voucherSlug
    }
    // Nếu chưa chọn voucher mới, hiển thị voucher hiện tại của order
    return orderData?.voucher?.slug === voucherSlug
  }

  // `overrideVoucher`: voucher được truyền thẳng vào (luồng quét QR). Bắt buộc phải có
  // vì state React set ở cùng một tick chưa nhìn thấy được trong hàm gọi ngay sau đó —
  // đọc `selectedVoucher` lúc ấy sẽ ra giá trị CŨ và áp nhầm voucher vào ĐƠN HÀNG THẬT.
  // Lưu ý: mọi call site truyền hàm này vào `onClick` phải bọc `() => ...`, nếu không
  // React sẽ nhét MouseEvent vào tham số này (TypeScript không bắt được).
  const handleCompleteSelection = async (overrideVoucher?: IVoucher) => {
    if (!orderData) return

    const orderSlug = orderData.slug
    const effectiveSlug = overrideVoucher?.slug ?? selectedVoucher

    // Nếu không có voucher nào được chọn, xóa voucher hiện tại nếu có
    if (!effectiveSlug) {
      if (orderData.voucher && orderData.voucher !== null) {
        const orderItemsPayload = orderData.orderItems.map((item) => ({
          quantity: item.quantity,
          variant: item.variant.slug,
          note: item.note,
          promotion: item.promotion ? item.promotion.slug : null,
        }))

        const successCallback = () => {
          showToast(tToast('toast.removeVoucherSuccess'))
          if (isCustomerOwner) {
            refetchVoucherList()
          } else if (userInfo) {
            refetchVoucherList()
          }
          setSelectedVoucher('') // Clear selected voucher state
          setSheetOpen(false)
          onSuccess()
        }
        // For logged in users
        updateVoucherInOrder({
          slug: orderSlug,
          voucher: null,
          orderItems: orderItemsPayload
        }, {
          onSuccess: successCallback,
        })
        return
      } else {
        setSheetOpen(false)
      }
      return
    }

    // Tìm voucher được chọn. Voucher quét từ QR gần như không nằm trong
    // `localVoucherList` (danh sách chỉ chứa các trang đã tải) nên phải ưu tiên bản
    // truyền thẳng vào, không thì luôn rơi vào nhánh lỗi 1000 bên dưới.
    const selectedVoucherData = overrideVoucher ?? localVoucherList.find(v => v.slug === effectiveSlug)

    if (!selectedVoucherData) {
      showErrorToast(1000)
      return
    }

    // Kiểm tra lại voucher có hợp lệ không trước khi apply
    if (!isVoucherValid(selectedVoucherData)) {
      showToast(t('voucher.notValid'))
      // Trả lựa chọn về voucher ĐANG ÁP của đơn, không xoá trắng. Nhánh này giờ
      // với tới được bằng một thao tác thường: quét QR một voucher không hợp lệ
      // với đơn này. Xoá trắng thì lần bấm nút xác nhận kế tiếp rơi vào nhánh
      // `!effectiveSlug` và GỠ voucher đang áp của khách, kèm toast "gỡ thành công".
      setSelectedVoucher(orderData?.voucher?.slug ?? '')
      return
    }

    // Nếu voucher được chọn giống với voucher hiện tại, chỉ đóng sheet
    if (orderData.voucher?.slug === effectiveSlug) {
      setSheetOpen(false)
      return
    }

    const orderItemsParam = orderData.orderItems.map((item) => ({
      quantity: item.quantity,
      variant: item.variant.slug,
      note: item.note,
      promotion: item.promotion ? item.promotion.slug : null,
    }))

    const successCallback = () => {
      if (userInfo) {
        refetchVoucherList()
      } else {
        refetchVoucherList()
      }
      setSheetOpen(false)
      showToast(tToast('toast.applyVoucherSuccess'))
      onSuccess()
    }

    const errorCallback = () => {
      showErrorToast(1000)
    }
    const validateVoucherParam: IValidateVoucherRequest = {
      voucher: selectedVoucherData.slug,
      user: isCustomerOwner ? orderData.owner.slug : userInfo?.slug || '',
      orderItems: orderData.orderItems.map((item) => ({
        quantity: item.quantity,
        variant: item.variant.slug,
        note: item.note,
        promotion: item.promotion ? item.promotion.slug : null,
      }))
    }

    validateVoucher(validateVoucherParam, {
      onSuccess: () => {
        updateVoucherInOrder({
          slug: orderSlug,
          voucher: selectedVoucherData.slug,
          orderItems: orderItemsParam
        }, {
          onSuccess: successCallback,
          onError: errorCallback
        })
      },
      onError: () => {
        showErrorToast(1000)
      }
    })
  }

  const handleQrResolved = (voucher: IVoucher) => {
    if (orderData?.voucher?.slug === voucher.slug) {
      showToast(tToast('toast.voucherAlreadyApplied'))
      return
    }

    // Kiểm tra hợp lệ NGAY tại đây thay vì để `handleCompleteSelection` lo. Quét
    // xong chỉ chọn sẵn chứ không commit, nên nếu tick một voucher không hợp lệ
    // thì nút "Hoàn thành" tự disable mà không có lời giải thích nào — người dùng
    // chỉ thấy bấm không được. Chặn ở đây để họ biết ngay lý do.
    // Nói RÕ lý do thay vì "Voucher không hợp lệ": `getVoucherErrorMessage`
    // đã dựng sẵn câu cụ thể cho từng nguyên nhân, luồng quét chỉ việc dùng.
    // Trả `false` để màn quét ở lại cho khách thử phiếu khác ngay.
    if (!isVoucherValid(voucher)) {      return buildScanRejection(voucher, getVoucherErrorMessage(voucher))
    }

    // Nhớ lại voucher này để effect gom trang chèn nó vào mỗi lần dựng lại danh sách.
    setScannedVoucher(voucher)

    // Chèn vào danh sách để thẻ voucher hiện ra ngay — cùng khuôn với effect tra cứu
    // theo code ở dưới.
    setLocalVoucherList((prevList) => {
      const newList = [...(prevList || [])]
      if (!newList.some((v) => v.slug === voucher.slug)) {
        newList.unshift(voucher)
      }
      return newList
    })
    setSelectedVoucher(voucher.slug)

    // Áp luôn, KHÔNG bắt bấm "Hoàn thành": ba màn phía khách phải hành xử giống
    // nhau, cùng một thao tác không thể cho hai kết quả khác nhau. Truyền thẳng
    // voucher vì hai state vừa set ở trên chưa thấy được trong lượt render này.
    handleCompleteSelection(voucher)
  }

  // Set initial selected voucher when order has a voucher OR when sheet opens
  useEffect(() => {
    if (sheetOpen) {
      // Reset input value mỗi khi mở sheet
      setInputValue('')

      if (orderData?.voucher && orderData.voucher !== null) {
        const slug = orderData.voucher.slug
        setSelectedVoucher(slug)

        if (orderData.voucher.isPrivate) {
          refetchSpecificVoucher()
        }
      } else {
        setSelectedVoucher('')
      }
    }
  }, [orderData?.voucher, refetchSpecificVoucher, sheetOpen])

  // Clear selectedVoucher when orderData.voucher becomes null (voucher removed)
  // But only if we're not in the middle of selecting a new voucher
  useEffect(() => {
    if (!orderData?.voucher && selectedVoucher && !sheetOpen) {
      setSelectedVoucher('')
    }
  }, [orderData?.voucher, selectedVoucher, sheetOpen])

  // check if specificVoucher is not null, then set the voucher list to the local voucher list
  useEffect(() => {
    const vouchers = [specificVoucher?.result].filter((v): v is IVoucher => !!v)

    if (vouchers.length > 0) {
      setLocalVoucherList(prevList => {
        const newList = [...(prevList || [])]
        vouchers.forEach(voucher => {
          const existingIndex = newList.findIndex(v => v.slug === voucher.slug)
          if (existingIndex === -1) {
            newList.unshift(voucher)
          }
        })
        return newList
      })

      // Nếu tìm thấy voucher từ input code, tự động select nó
      if (specificVoucher?.result && inputValue.trim() !== '') {
        setSelectedVoucher(specificVoucher.result.slug)
      }
    }
  }, [specificVoucher?.result, inputValue])

  // Accumulate vouchers from multiple pages
  useEffect(() => {
    const currentData = voucherList?.result

    if (!currentData) return

    // Only process data if it matches the current page (avoid stale data)
    // Nhưng nếu localVoucherList đang rỗng (khi mở sheet mới), cho phép update để tránh trường hợp
    // cached data từ page khác ngăn không cho hiển thị danh sách khi mở lại sheet
    if (currentData.page !== currentPage) {
      // Chỉ bỏ qua nếu list đã có data (đang ở giữa pagination)
      // Nếu list rỗng, cho phép update để hiển thị data (kể cả page không khớp do cache)
      if (localVoucherList.length > 0) return
    }

    // Update hasMore based on API response
    setHasMore(currentData.hasNext || false)
    setIsLoadingMore(false)

    // If it's page 1 or list is empty (force update when reopening sheet), replace the list; otherwise append
    if (currentPage === 1 || localVoucherList.length === 0) {
      let newList = [...(currentData.items || [])]

      // Add specific voucher from search
      if (specificVoucher?.result) {
        const existingIndex = newList.findIndex(v => v.slug === specificVoucher.result.slug)
        if (existingIndex === -1) {
          newList = [specificVoucher.result, ...newList]
        }
      }

      // Add current voucher from order if it exists and not already in list
      if (orderData?.voucher) {
        const existingIndex = newList.findIndex(v => v.slug === orderData.voucher!.slug)
        if (existingIndex === -1) {
          newList = [orderData.voucher, ...newList]
        }
      }

      // Voucher quét từ QR không nằm trong trang fetch được, nên nhánh replace này sẽ
      // xoá mất nó nếu không chèn lại — giống hệt cách `specificVoucher` được giữ ở trên.
      if (scannedVoucher) {
        const existingIndex = newList.findIndex(v => v.slug === scannedVoucher.slug)
        if (existingIndex === -1) {
          newList = [scannedVoucher, ...newList]
        }
      }

      setLocalVoucherList(newList)
    } else {
      // Append new items to existing list
      setLocalVoucherList(prevList => {
        const newItems = currentData.items || []
        const combined = [...prevList, ...newItems]
        // Remove duplicates based on slug
        const unique = combined.filter((v, index, self) =>
          index === self.findIndex(t => t.slug === v.slug)
        )
        // Add specific vouchers if needed
        if (specificVoucher?.result) {
          const existingIndex = unique.findIndex(v => v.slug === specificVoucher.result.slug)
          if (existingIndex === -1) {
            unique.unshift(specificVoucher.result)
          }
        }
        if (orderData?.voucher) {
          const existingIndex = unique.findIndex(v => v.slug === orderData.voucher!.slug)
          if (existingIndex === -1) {
            unique.unshift(orderData.voucher)
          }
        }
        if (scannedVoucher) {
          const existingIndex = unique.findIndex(v => v.slug === scannedVoucher.slug)
          if (existingIndex === -1) {
            unique.unshift(scannedVoucher)
          }
        }
        return unique
      })
    }
  }, [voucherList?.result, currentPage, specificVoucher?.result, orderData?.voucher, scannedVoucher, localVoucherList.length])

  // Load more handler
  const handleLoadMore = useCallback(() => {
    if (isLoadingMore || !hasMore || !sheetOpen) return
    setIsLoadingMore(true)
    setCurrentPage(prev => prev + 1)
  }, [isLoadingMore, hasMore, sheetOpen])

  // Reset pagination and voucher list when sheet opens
  useEffect(() => {
    if (sheetOpen) {
      // Reset pagination
      setCurrentPage(1)
      setHasMore(true)
      setIsLoadingMore(false)
      // Reset voucher list để lấy danh sách mới nhất
      setLocalVoucherList([])
      // Quên voucher đã quét ở lần mở trước, tránh nó dính lại ở phiên mở mới.
      setScannedVoucher(null)

      // Không cần invalidate hoặc refetch thủ công ở đây vì:
      // - React Query sẽ tự động refetch khi enabled thay đổi từ false -> true
      // - Invalidate hoặc refetch thủ công sẽ gây gọi API 2 lần (1 lần từ enabled, 1 lần từ invalidate/refetch)
      // - Chỉ cần reset localVoucherList và pagination, React Query sẽ tự fetch khi enabled = true
    }
  }, [sheetOpen])

  // Reset to page 1 when filters change
  useEffect(() => {
    if (sheetOpen) {
      setCurrentPage(1)
      setHasMore(true)
      setIsLoadingMore(false)
      // Don't clear list here - let the accumulate effect handle it when new data arrives
    }
  }, [sheetOpen, minOrderValue, nonGiftOrderItems, paymentMethod, isCustomerOwner])

  // check if voucher is private and user is logged in, then refetch specific voucher
  useEffect(() => {
    if (userInfo && specificVoucher?.result?.isPrivate) {
      refetchSpecificVoucher()
    }
  }, [
    userInfo,
    specificVoucher?.result?.isPrivate,
    refetchSpecificVoucher
  ])

  const handleCopyCode = (code: string) => {
    navigator.clipboard.writeText(code)
    showToast(tToast('toast.copyCodeSuccess'))
  }

  const getUsageFrequencyText = (voucher: IVoucher) => {
    if (!voucher.usageFrequencyUnit || !voucher.usageFrequencyValue) return null

    const unitText =
      voucher.usageFrequencyUnit === VOUCHER_USAGE_FREQUENCY_UNIT.HOUR
        ? t('voucher.hour')
        : voucher.usageFrequencyUnit === VOUCHER_USAGE_FREQUENCY_UNIT.DAY
          ? t('voucher.day')
          : voucher.usageFrequencyUnit === VOUCHER_USAGE_FREQUENCY_UNIT.WEEK
            ? t('voucher.week')
            : voucher.usageFrequencyUnit === VOUCHER_USAGE_FREQUENCY_UNIT.MONTH
              ? t('voucher.month')
              : t('voucher.year')

    return `${voucher.usageFrequencyValue} ${t('voucher.times')}/${unitText}`
  }

  const isVoucherValid = useCallback((voucher: IVoucher) => {
    // Không có slug thì không phải voucher dùng được. Phải chặn TRƯỚC so sánh bên
    // dưới: khi đơn chưa có voucher, `orderData?.voucher?.slug` cũng là undefined
    // và `undefined === undefined` sẽ coi object rác là "đang áp" => hợp lệ.
    if (!voucher?.slug) return false

    // Nếu voucher đang được áp dụng cho đơn hàng, vẫn coi là hợp lệ (cho phép giữ voucher)
    const isCurrentlyApplied = orderData?.voucher?.slug === voucher.slug

    // Nếu voucher đang được áp dụng, bỏ qua một số validation để cho phép hiển thị ở khu vực hợp lệ
    if (isCurrentlyApplied) {
      return true
    }

    // Tính minOrderValue chỉ từ nonGiftOrderItems
    const currentMinOrderValue = nonGiftOrderItems.reduce((total, item) => {
      const original = item.variant.price || 0
      // Tính promotion discount từ promotion.value (IOrderDetail không có promotionDiscount property)
      const promotionDiscount = item.promotion?.value
        ? original * item.quantity * (item.promotion.value / 100)
        : 0
      return total + (original * item.quantity - promotionDiscount)
    }, 0)

    const isValidAmount =
      voucher?.type === VOUCHER_TYPE.SAME_PRICE_PRODUCT
        ? true
        : (voucher?.minOrderValue || 0) <= currentMinOrderValue
    const isActive = voucher.isActive
    const isExpired = isVoucherExpired(voucher)
    const isInActiveWindow = isVoucherInActiveTimeWindow(voucher)
    const hasUsage = (voucher.remainingUsage || 0) > 0
    // Check if voucher has voucherProducts and if cart items match
    const hasValidProducts = (() => {
      // If voucher doesn't have voucherProducts or it's empty, return false
      if (!voucher.voucherProducts || voucher.voucherProducts.length === 0) {
        return false
      }

      // If cart is empty, return false
      if (!nonGiftOrderItems || nonGiftOrderItems.length === 0) {
        return false
      }

      // Chỉ check với nonGiftOrderItems (không tính gift items)
      const voucherProductSlugs = voucher.voucherProducts.map(vp => vp.product.slug)

      const cartProductSlugs = nonGiftOrderItems.reduce((acc, item) => {
        if (item.variant.product.slug) acc.push(item.variant.product.slug) // Slug của product
        return acc
      }, [] as string[])
      return isVoucherApplicableToCartItems(
        cartProductSlugs,
        voucherProductSlugs,
        voucher.applicabilityRule
      )
    })()

    const sevenAmToday = moment().set({ hour: 7, minute: 0, second: 0, millisecond: 0 });
    const isValidDate = sevenAmToday.isSameOrBefore(moment(voucher.endDate));
    const requiresIdentity = voucher.isVerificationIdentity === true
    const hasValidIdentity = isCustomerOwner // Chỉ coi là valid khi owner là khách có tài khoản
    const isIdentityValid = !requiresIdentity || (requiresIdentity && hasValidIdentity)
    return isActive && !isExpired && hasUsage && isValidAmount && isValidDate && isIdentityValid && hasValidProducts && isInActiveWindow
  }, [nonGiftOrderItems, isCustomerOwner, orderData?.voucher?.slug])

  // Auto-deselect voucher if it becomes invalid (out of stock or other conditions)
  useEffect(() => {
    if (selectedVoucher && localVoucherList.length > 0) {
      const currentSelectedVoucher = localVoucherList.find(v => v.slug === selectedVoucher)

      if (currentSelectedVoucher && !isVoucherValid(currentSelectedVoucher)) {
        // Không deselect nếu voucher đang được áp dụng cho đơn hàng
        const isCurrentlyApplied = orderData?.voucher?.slug === currentSelectedVoucher.slug
        if (isCurrentlyApplied) {
          return
        }

        // Auto-deselect invalid voucher
        setSelectedVoucher('')

        // Show warning notification - use showToast instead of showErrorToast for messages
        if (currentSelectedVoucher.remainingUsage === 0) {
          showToast(t('voucher.outOfStock'))
        } else {
          showToast(t('voucher.becameInvalid'))
        }
      }
    }
  }, [selectedVoucher, localVoucherList, t, isVoucherValid, orderData?.voucher?.slug])

  // MỘT nguồn giỏ hàng cho cả bộ phân loại lẫn bộ dựng lời khuyên: hai
  // chỗ đọc hai field khác nhau từng khiến chúng nói hai chuyện khác nhau.
  const cartLines = useMemo(() => normalizeVoucherCartLines(nonGiftOrderItems), [nonGiftOrderItems])
  const voucherCartFix = useVoucherCartFix()
  const getVoucherCartFix = useCallback(
    (voucher: IVoucher) =>
      voucherCartFix(voucher, { cartItems: cartLines, subTotal: minOrderValue }),
    [voucherCartFix, cartLines, minOrderValue],
  )
  const buildScanRejection = useVoucherScanRejection({
    cartLines,
    subTotal: minOrderValue,
    // Định danh của KHÁCH trên đơn, không phải của người đang đăng nhập.
    isOrderOwnerIdentified: isCustomerOwner,
    // Tắt ở đây, KHÔNG phải vì phía nhân viên không được thêm khách, mà vì
    // trang này chưa có lối nào để thêm: `requestOpenCustomerScan` chỉ được
    // `CustomerSearchInput` lắng nghe, mà component đó nằm trong drawer giỏ
    // hàng của trang menu. Bật lên sẽ hiện một cái nút bấm không ra gì.
    canAddCustomer: false,
  })

  const getVoucherErrorMessage = (voucher: IVoucher) => {
    const cartFix = getVoucherCartFix(voucher)
    const isCurrentlyApplied = orderData?.voucher?.slug === voucher.slug
    const errorChecks: Array<{ condition: boolean; message: string }> = [
      {
        condition: !!voucher.isVerificationIdentity && !isCustomerOwner,
        message: t('voucher.needVerifyIdentity'),
      },
      {
        condition: isVoucherExpired(voucher),
        message: t('voucher.expired'),
      },
      {
        condition: !isVoucherInActiveTimeWindow(voucher),
        message: voucher.activeStartTime && voucher.activeEndTime
          ? t('voucher.notInActiveTimeWindow', {
              start: voucher.activeStartTime,
              end: voucher.activeEndTime,
            })
          : t('voucher.invalidVoucher'),
      },
      {
        condition: voucher.remainingUsage === 0 && !isCurrentlyApplied,
        message: t('voucher.outOfStock'),
      },
      {
        // Thiếu món, thừa món, chưa đủ tiền — gộp làm một, vì cả ba đều
        // trả lời cùng câu hỏi "sửa đơn thế nào".
        condition: !!cartFix,
        message: cartFix?.message || '',
      },
    ]

    const firstError = errorChecks.find(error => error.condition)
    return firstError?.message || ''
  }

  const renderVoucherCard = (voucher: IVoucher) => {

    // Hiển thị thời gian theo endDate thực tế (cho badge)
    const expiryTextForBadge = (endDate: string) => {
      const now = moment()
      const end = moment.utc(endDate).local() // Convert UTC to local timezone
      const diff = moment.duration(end.diff(now))

      if (diff.asSeconds() <= 0) {
        // Hết hạn thì fix cứng 0h 0m
        return t('voucher.expiresInHoursMinutes', { hours: 0, minutes: 0 })
      }

      if (diff.asHours() < 24) {
        // Dưới 24h: hiển thị "X giờ Y phút"
        const hours = Math.floor(diff.asHours())
        const minutes = Math.floor(diff.asMinutes()) % 60
        return t('voucher.expiresInHoursMinutes', { hours, minutes })
      }

      // Từ 24h trở lên: chỉ ghi số ngày — giờ phút lẻ không giúp gì khi còn nhiều ngày
      return t('voucher.expiresInDays', { days: Math.floor(diff.asDays()) })
    }

    // Hiển thị thời gian cộng thêm 30 phút (cho list - có thể dùng sau)
    // const _expiryText = (endDate: string) => {
    //   const now = moment()
    //   const end = moment.utc(endDate).local().add(30, 'minutes') // Cộng thêm 30 phút
    //   const diff = moment.duration(end.diff(now))

    //   if (diff.asSeconds() <= 0) {
    //     // Hết hạn thì fix cứng 0h 0m
    //     return t('voucher.expiresInHoursMinutes', { hours: 0, minutes: 0 })
    //   }

    //   if (diff.asHours() < 24) {
    //     // Dưới 24h: hiển thị "X giờ Y phút"
    //     const hours = Math.floor(diff.asHours())
    //     const minutes = Math.floor(diff.asMinutes()) % 60
    //     return t('voucher.expiresInHoursMinutes', { hours, minutes })
    //   }

    //   // Từ 24h trở lên: hiển thị "X ngày Y giờ Z phút"
    //   const days = Math.floor(diff.asDays())
    //   const hours = Math.floor(diff.asHours()) % 24
    //   const minutes = Math.floor(diff.asMinutes()) % 60
    //   return t('voucher.expiresInDaysHoursMinutes', { days, hours, minutes })
    // }
    const isValid = isVoucherValid(voucher)
    const errorMessage = getVoucherErrorMessage(voucher)
    const cartFixHint = getVoucherCartFix(voucher)?.hint
    const isOutOfStockError = errorMessage === t('voucher.outOfStock')
    const isSelected = isVoucherSelected(voucher.slug)
    const isSelectedButInvalid = isSelected && !isValid
    const isCurrentlyApplied = orderData?.voucher?.slug === voucher.slug
    const canSelect = (isValid && voucher.remainingUsage > 0) || isCurrentlyApplied
    const isConditionOpen = expandedConditionSlug === voucher.slug

    // Món áp dụng: món có trong đơn lên đầu và in đậm, để nhân viên thấy ngay voucher khớp món nào
    const cartProductSlugs = new Set(nonGiftOrderItems.map((item) => item.variant?.product?.slug))
    const voucherProducts = [...(voucher.voucherProducts ?? [])].sort(
      (a, b) => Number(cartProductSlugs.has(b.product.slug)) - Number(cartProductSlugs.has(a.product.slug)),
    )

    const usagePercentage = Math.round((voucher.remainingUsage / voucher.maxUsage) * 100)
    // Dòng giá trị lớn: "10% Giảm", "20.000 ₫ Giảm", "Đồng giá 29.000 ₫"
    const valueText =
      voucher.type === VOUCHER_TYPE.PERCENT_ORDER ? `${voucher.value}%` : formatCurrency(voucher.value)
    const isSamePrice = voucher.type === VOUCHER_TYPE.SAME_PRICE_PRODUCT
    const valueCaption = isSamePrice ? t('voucher.samePriceShort') : t('voucher.discountShort')
    const isDimmed = !isValid && !isCurrentlyApplied
    const endMoment = moment.utc(voucher.endDate).local()
    const notchBorderClass = isSelected
      ? isSelectedButInvalid
        ? 'border-2 border-destructive'
        : 'border-2 border-amber-600'
      : ''

    return (
      // Thẻ dạng vé dọc: phần trên (giá trị, tên, hiệu lực, lượt còn lại) · đường răng cưa có hai
      // vết khuyết ở mép trái/phải · phần dưới (mã, điều kiện, nút Chọn). Nền kem, logo in chìm.
      <div
        key={voucher.slug}
        className={cn(
          'overflow-hidden relative rounded-lg transition-colors',
          'has-[[role=checkbox]:focus-visible]:ring-2 has-[[role=checkbox]:focus-visible]:ring-inset has-[[role=checkbox]:focus-visible]:ring-amber-600',
          isDimmed ? 'bg-muted/60' : 'bg-amber-50 dark:bg-amber-950/40',
          isSelected
            ? isSelectedButInvalid
              ? 'ring-2 ring-inset ring-destructive'
              : 'ring-2 ring-inset ring-amber-600'
            : '',
          isDimmed && 'opacity-70',
        )}
      >
        {/* Mộc TREND in chìm ở góc trên phải như dấu đóng tràn mép: hai vòng tròn (ngoài liền,
            trong nét đứt) bọc logo, nghiêng nhẹ; vé cắt bớt phần tràn ra ngoài (overflow-hidden) */}
        <div
          aria-hidden="true"
          className="flex absolute -top-10 -right-8 justify-center items-center w-52 h-52 rounded-full border-4 border-amber-800 opacity-[0.06] -rotate-[15deg] pointer-events-none select-none dark:border-amber-300"
        >
          <div className="flex justify-center items-center w-44 h-44 rounded-full border-2 border-dashed border-amber-800 dark:border-amber-300">
            <img
              src={LogoIcon}
              alt=""
              className="object-contain w-40 h-40 mix-blend-multiply"
            />
          </div>
        </div>

        {/* Ô chọn thật (ẩn) — nút "Chọn" ở góc dưới và phần trên của vé đều trỏ tới nó */}
        <Checkbox
          id={voucher.slug}
          checked={selectedVoucher === voucher.slug}
          onCheckedChange={(checked) => {
            setSelectedVoucher(checked ? voucher.slug : '')
          }}
          disabled={!canSelect}
          aria-label={voucher.title}
          className="sr-only"
        />

        {/* Phần trên */}
        <label
          htmlFor={voucher.slug}
          className={cn('flex relative flex-col gap-1 px-5 pt-4 pb-3', canSelect ? 'cursor-pointer' : 'cursor-not-allowed')}
        >
          <span className={cn('flex flex-wrap gap-x-1.5 items-baseline', isDimmed ? 'text-muted-foreground' : 'text-amber-800 dark:text-amber-300')}>
            {isSamePrice && <span className="text-base font-bold">{valueCaption}</span>}
            <span className="text-2xl font-extrabold tracking-tight">{valueText}</span>
            {!isSamePrice && <span className="text-xl font-bold">{valueCaption}</span>}
          </span>
          <span className="text-sm font-medium break-words text-foreground">{voucher.title}</span>
          <span className="text-xs text-muted-foreground">
            {t('voucher.validUntil', { date: endMoment.format('DD/MM/YYYY HH:mm') })}
            <span className={isDimmed ? '' : 'text-amber-700 dark:text-amber-400'}> · {expiryTextForBadge(voucher.endDate)}</span>
          </span>
          <span className="text-xs text-muted-foreground">
            {t('voucher.minOrderShort', { value: formatCurrency(voucher.minOrderValue) })}
          </span>

          {/* Số lượng còn lại */}
          <span className="flex gap-2 items-center mt-1">
            {isOutOfStockError ? (
              <span className="text-xs text-destructive">{t('voucher.outOfStock')}</span>
            ) : (
              <>
                <Progress value={usagePercentage} className="flex-1 h-1.5 bg-amber-100 dark:bg-amber-900" />
                <span className="text-[11px] whitespace-nowrap text-muted-foreground tabular-nums">
                  {t('voucher.remainingShort', { percent: usagePercentage })}
                </span>
              </>
            )}
          </span>

          {errorMessage && !isOutOfStockError && (
            <span className="text-xs text-destructive">{errorMessage}</span>
          )}
          {cartFixHint && <span className="text-xs text-muted-foreground">{cartFixHint}</span>}
        </label>

        {/* Đường răng cưa + hai vết khuyết bán nguyệt ở mép trái / phải (cùng màu nền sheet).
            Khi chọn, vết khuyết có viền cùng màu viền thẻ để viền chạy vòng theo vết khuyết —
            không có nó, hình tròn nền trắng đè lên viền (vẽ bên trong thẻ) làm viền bị đứt. */}
        <div className="relative mx-5 border-t-2 border-dashed border-amber-300/80 dark:border-amber-800" aria-hidden="true">
          <span className={cn('absolute -left-7 -top-[9px] w-4 h-4 rounded-full bg-background', notchBorderClass)} />
          <span className={cn('absolute -right-7 -top-[9px] w-4 h-4 rounded-full bg-background', notchBorderClass)} />
        </div>

        {/* Phần dưới: mã · điều kiện · Chọn */}
        <div className="flex relative gap-2 items-center px-5 py-2">
          <span className="inline-flex gap-1 items-center text-xs text-muted-foreground">
            {t('voucher.code')}:
            <span className="font-semibold tracking-wide text-foreground">{voucher.code}</span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="w-6 h-6 hover:bg-amber-100"
              aria-label={t('voucher.copyCode')}
              title={t('voucher.copyCode')}
              onClick={() => handleCopyCode(voucher.code)}
            >
              <Copy className="w-3.5 h-3.5 text-amber-700" />
            </Button>
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-expanded={isConditionOpen}
            className="gap-1 px-1.5 h-7 text-xs font-normal text-muted-foreground hover:bg-amber-100"
            onClick={() => setExpandedConditionSlug(isConditionOpen ? null : voucher.slug)}
          >
            {t('voucher.condition')}
            <Info className="w-3.5 h-3.5" />
          </Button>
          <div className="flex-1" />
          <label
            htmlFor={voucher.slug}
            className={cn(
              'inline-flex gap-1 items-center text-sm font-semibold underline underline-offset-4',
              !canSelect
                ? 'no-underline cursor-not-allowed text-muted-foreground'
                : isSelected
                  ? 'cursor-pointer text-amber-800 dark:text-amber-300'
                  : 'cursor-pointer text-amber-700 dark:text-amber-400',
            )}
          >
            {!canSelect ? (
              t('voucher.cardUnavailable')
            ) : isSelected ? (
              <>
                <Check className="w-4 h-4" />
                {t('voucher.cardSelected')}
              </>
            ) : (
              t('voucher.cardSelect')
            )}
          </label>
        </div>

        {isConditionOpen && (
          <ul className="flex relative flex-col gap-1 px-5 pb-3 pl-9 text-xs list-disc text-muted-foreground">
            {voucher.isVerificationIdentity && <li>{t('voucher.needVerifyIdentity')}</li>}
            {voucher.numberOfUsagePerUser && (
              <li>
                {t('voucher.numberOfUsagePerUser')}: {voucher.numberOfUsagePerUser}
              </li>
            )}
            {voucher.maxItems && voucher.maxItems > 0 && (
              <li>{t('voucher.maxItemsDetail', { value: voucher.maxItems })}</li>
            )}
            {getUsageFrequencyText(voucher) && (
              <li>
                {t('voucher.usageFrequencyUnit')}: {getUsageFrequencyText(voucher)}
              </li>
            )}
            {voucherProducts.length > 0 && (
              <li>
                {t('voucher.products')}:{' '}
                {voucherProducts.map((vp, index) => (
                  <span key={vp.product.slug}>
                    <span className={cartProductSlugs.has(vp.product.slug) ? 'font-semibold text-foreground' : ''}>
                      {vp.product.name}
                    </span>
                    {index < voucherProducts.length - 1 && ', '}
                  </span>
                ))}
              </li>
            )}
          </ul>
        )}
      </div>
    )
  }

  return (
    <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
      <SheetTrigger asChild>
        {/* Một dòng gọn trong khung thanh toán (cột phải): icon · "Voucher" · voucher đang áp / "Chọn" ›.
            Trước đây là thanh nền cam riêng, tách rời khỏi phần tổng tiền. */}
        <button
          type="button"
          className="flex gap-2.5 items-center px-5 w-full h-12 text-sm text-left transition-colors hover:bg-muted/50"
        >
          <TicketPercent className="w-[18px] h-[18px] shrink-0 text-primary" aria-hidden="true" />
          <span className="flex-1 min-w-0">{t('voucher.useVoucher')}</span>
          <span className="max-w-[45%] text-[13px] truncate text-muted-foreground">
            {order?.voucher?.title || order?.voucher?.code || ''}
          </span>
          <ChevronRight className="w-4 h-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </button>
      </SheetTrigger>
      <SheetContent className="sm:max-w-xl">
        <SheetHeader className="p-4">
          <SheetTitle className="text-primary">{t('voucher.list')}</SheetTitle>
        </SheetHeader>
        <div className="flex flex-col h-full min-h-0 overflow-hidden bg-transparent backdrop-blur-md">
          <ScrollArea
            className={`min-h-0 flex-1 gap-4 p-4 bg-${getTheme() === 'light' ? 'white' : 'black'}`}
            style={{ maxHeight: viewportHeight > 0 ? `${viewportHeight - 8 * 16}px` : undefined }}
          >
            {/* Voucher search */}
            <div className="flex flex-col flex-1">
              <div className="grid grid-cols-1 gap-2 items-center">
                <div className="flex gap-2 items-center p-1">
                  <div className="relative flex-1">
                    <TicketPercent className="absolute left-2 top-1/2 text-gray-400 -translate-y-1/2" />
                    <Input
                      placeholder={t('voucher.enterVoucher')}
                      className="pl-10"
                      onChange={(e) => setInputValue(e.target.value)}
                      value={inputValue}
                    />
                  </div>
                  <VoucherQrScanButton
                    isPublic={!userInfo}
                    onResolved={handleQrResolved}
                    scannerMode="hardware"
                  />
                </div>
              </div>
            </div>
            {/* Voucher list */}
            <div>
              <div className="flex justify-between items-center py-4">
                <Label className="text-sm font-semibold">
                  {t('voucher.availableVouchers')} ({localVoucherList.filter((v) => isVoucherValid(v)).length})
                </Label>
                <span className="text-xs text-muted-foreground">
                  {t('voucher.maxApply')}: 1
                </span>
              </div>
              <div className="grid grid-cols-1 gap-3 px-0.5 pb-4">
                {localVoucherList && localVoucherList.length > 0 ? (
                  (() => {
                    // Sắp xếp voucher: hợp lệ trước, không hợp lệ sau
                    const validVouchers = localVoucherList.filter(voucher => isVoucherValid(voucher))
                    const invalidVouchers = localVoucherList.filter(voucher => !isVoucherValid(voucher))

                    return (
                      <>
                        {/* Voucher hợp lệ */}
                        {validVouchers.length > 0 ? (
                          validVouchers.map((voucher) =>
                            renderVoucherCard(voucher)
                          )
                        ) : (
                          <div className="py-4 text-center text-muted-foreground">
                            {t('voucher.noVoucher')}
                          </div>
                        )}

                        {/* Voucher không khả dụng */}
                        {invalidVouchers.length > 0 && (
                          <>
                            <div className="flex items-center py-2 mt-4">
                              <Label className="text-sm font-semibold text-muted-foreground">
                                {t('voucher.invalidVoucher')} ({invalidVouchers.length})
                              </Label>
                            </div>
                            {invalidVouchers.map((voucher) =>
                              renderVoucherCard(voucher)
                            )}
                          </>
                        )}
                      </>
                    )
                  })()
                ) : (
                  <div>{t('voucher.noVoucher')}</div>
                )}
              </div>
              {/* Load More Button */}
              {hasMore && localVoucherList.length > 0 && (
                <div className="flex justify-center py-4">
                  <Button
                    onClick={handleLoadMore}
                    disabled={isLoadingMore}
                    variant="outline"
                    className="w-full sm:w-auto"
                  >
                    {isLoadingMore ? t('voucher.loading') || 'Đang tải...' : t('voucher.loadMore') || 'Tải thêm'}
                  </Button>
                </div>
              )}
            </div>
          </ScrollArea>
          <SheetFooter className="shrink-0 p-4">
            {/* Bọc `() => ...`: truyền thẳng hàm sẽ khiến React nhét MouseEvent vào
                tham số `overrideVoucher` và nó được coi như một voucher hợp lệ. */}
            <Button
              className="w-full"
              onClick={() => handleCompleteSelection()}
              disabled={!!selectedVoucher && localVoucherList.length > 0 &&
                (() => {
                  const selected = localVoucherList.find(v => v.slug === selectedVoucher)
                  return selected ? !isVoucherValid(selected) : false
                })()
              }
            >
              {t('voucher.complete')}
            </Button>
          </SheetFooter>
        </div>
      </SheetContent>
    </Sheet>
  )
}
