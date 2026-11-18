import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import moment from 'moment'
import { useTranslation } from 'react-i18next'
import {
  ChevronRight,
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
  Label,
  SheetFooter,
} from '@/components/ui'
import { VoucherQrScanButton } from '@/components/app/button'
import { VoucherTicketCard } from '@/components/app/card'
import {
  usePagination,
  useViewportHeight,
  useSpecificVoucher,
  useValidateVoucher,
  useVouchersForOrder,
} from '@/hooks'
import {  isVoucherApplicableToCartItems, showErrorToast, showToast, normalizeVoucherCartLines } from '@/utils'
import { isVoucherExpired, isVoucherInActiveTimeWindow } from '@/utils/voucher-time'
import {
  IValidateVoucherRequest,
  IVoucher,
  IGetAllVoucherRequest,
} from '@/types'
import { useVoucherCartFix, useVoucherScanRejection } from '@/hooks'
import { useOrderFlowStore, useThemeStore, useUserStore } from '@/stores'
import { APPLICABILITY_RULE, Role, VOUCHER_TYPE, VOUCHER_USAGE_FREQUENCY_UNIT } from '@/constants'

export default function StaffVoucherListSheet() {
  const viewportHeight = useViewportHeight()
  const { getTheme } = useThemeStore()
  const { t } = useTranslation(['voucher'])
  const { t: tToast } = useTranslation('toast')
  const { userInfo } = useUserStore()
  const { getCartItems, addVoucher, removeVoucher } = useOrderFlowStore()
  const { mutate: validateVoucher } = useValidateVoucher()
  const { pagination } = usePagination()
  const isRemovingVoucherRef = useRef(false)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [localVoucherList, setLocalVoucherList] = useState<IVoucher[]>([])
  const [selectedVoucher, setSelectedVoucher] = useState<string>('')
  const [appliedVoucher, setAppliedVoucher] = useState<string>('')
  // Voucher đang tick trong sheet; chỉ áp / gỡ khi bấm "Hoàn tất"
  const [tempSelectedVoucher, setTempSelectedVoucher] = useState<string>('')
  // Pagination state for load more
  const [currentPage, setCurrentPage] = useState(1)
  const [hasMore, setHasMore] = useState(true)
  const [isLoadingMore, setIsLoadingMore] = useState(false)

  const cartItems = getCartItems()

  const isVoucherSelected = useCallback((voucherSlug: string) => {
    return (
      cartItems?.voucher?.slug === voucherSlug ||
      // selectedVoucher === voucherSlug
      appliedVoucher === voucherSlug
    )
  }, [cartItems?.voucher?.slug, appliedVoucher])

  // 1. Owner là khách hàng có tài khoản (Lấy theo userInfo của nhân viên)
  const isCustomerOwner =
    !!cartItems?.owner &&
    cartItems.ownerRole === Role.CUSTOMER &&
    cartItems.ownerPhoneNumber !== 'default-customer';

  const nonGiftOrderItems = useMemo(() => {
    return (cartItems?.orderItems || []).filter(item => !(item as { isGift?: boolean }).isGift)
  }, [cartItems?.orderItems])

  // ✅ Tính minOrderValue chỉ từ nonGiftOrderItems (không tính gift items)
  const minOrderValue = useMemo(() => {
    return nonGiftOrderItems.reduce((total, item) => {
      const original = item.originalPrice || 0
      const promotionDiscount = item.promotionDiscount || 0
      return total + (original - promotionDiscount) * item.quantity
    }, 0)
  }, [nonGiftOrderItems])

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
    canAddCustomer: true,
  })

  const voucherForOrderRequestParam: IGetAllVoucherRequest = useMemo(() => ({
    hasPaging: true,
    page: currentPage,
    size: pagination.pageSize,
    ...(isCustomerOwner ? { user: cartItems?.owner || '' } : {}),
    ...(cartItems?.paymentMethod ? { paymentMethod: cartItems.paymentMethod } : {}),
    minOrderValue: minOrderValue,
    orderItems: nonGiftOrderItems.map(item => ({
      quantity: item.quantity,
      variant: item.variant.slug,
      promotion: item.promotion ? item.promotion.slug : '',
      order: item.slug || '',
    })),
  }), [currentPage, pagination.pageSize, isCustomerOwner, cartItems?.owner, cartItems?.paymentMethod, minOrderValue, nonGiftOrderItems])

  const { data: voucherList } = useVouchersForOrder(
    voucherForOrderRequestParam,
    !!sheetOpen
  );


  const { data: specificVoucher, refetch: refetchSpecificVoucher } = useSpecificVoucher(
    {
      code: selectedVoucher
    },
    !!sheetOpen && !!selectedVoucher && selectedVoucher.trim().length > 0
  )

  const handleToggleVoucher = useCallback((voucher: IVoucher) => {
    if (cartItems) {
      if (isVoucherSelected(voucher.slug)) {
        // Remove voucher
        removeVoucher()
        setAppliedVoucher('')
        setSelectedVoucher('')
        showToast(tToast('toast.removeVoucherSuccess'))
      } else {
        // Apply voucher
        const validateVoucherParam: IValidateVoucherRequest = {
          voucher: voucher.slug,
          user: isCustomerOwner ? cartItems.owner || '' : userInfo?.slug || '',
          orderItems: cartItems?.orderItems.map(item => ({
            quantity: item.quantity,
            variant: item.variant.slug,
            note: item.note,
            promotion: item.promotion ? item.promotion.slug : null,
            order: null, // hoặc bỏ nếu không cần
          })) || []
        }

        if (voucher.isVerificationIdentity && !cartItems.owner) {
          showErrorToast(1004) // Show error if voucher requires verification but no owner
          return
        }
        validateVoucher(validateVoucherParam, {
          onSuccess: () => {
            addVoucher(voucher)
            setAppliedVoucher(voucher.slug)
            setSelectedVoucher(voucher.code)
            setSheetOpen(false)
            showToast(tToast('toast.applyVoucherSuccess'))
          },
        })
      }
    }
  }, [cartItems, removeVoucher, addVoucher, setAppliedVoucher, setSelectedVoucher, setSheetOpen, tToast, validateVoucher, isVoucherSelected, isCustomerOwner, userInfo?.slug])

  // Mỗi lần mở sheet (hoặc voucher trên đơn đổi): ô chọn khớp với voucher đang áp
  useEffect(() => {
    setTempSelectedVoucher(cartItems?.voucher?.slug ?? '')
  }, [sheetOpen, cartItems?.voucher?.slug])

  const handleCompleteSelection = () => {
    const currentVoucher = cartItems?.voucher

    if (!tempSelectedVoucher) {
      // Bỏ tick voucher đang áp → gỡ (handleToggleVoucher đi nhánh gỡ)
      if (currentVoucher) handleToggleVoucher(currentVoucher)
      setSheetOpen(false)
      return
    }

    if (currentVoucher?.slug === tempSelectedVoucher) {
      setSheetOpen(false)
      return
    }

    const selectedVoucherData = localVoucherList.find((v) => v.slug === tempSelectedVoucher)
    if (!selectedVoucherData) {
      showErrorToast(1000)
      return
    }
    // Voucher chưa áp → handleToggleVoucher đi nhánh áp (validate rồi đóng sheet)
    handleToggleVoucher(selectedVoucherData)
  }

  const handleQrResolved = useCallback(
    (voucher: IVoucher) => {
      // handleToggleVoucher là TOGGLE. Không có chốt chặn này, quét trúng
      // voucher đang áp sẽ gỡ nó khỏi đơn — đúng ngược điều người dùng muốn,
      // và không có lỗi nào bắn ra để phát hiện.
      if (isVoucherSelected(voucher.slug)) {
        showToast(tToast('toast.voucherAlreadyApplied'))
        return
      }

      // Chặn tại máy trước khi phiền tới server, và nói RÕ lý do thay vì để
      // toast lỗi chung chung từ handler toàn cục. Trả `false` để màn quét ở
      // lại cho người dùng thử phiếu khác ngay.
      if (!isVoucherValid(voucher)) {

        return buildScanRejection(voucher, getVoucherErrorMessage(voucher))
      }
      handleToggleVoucher(voucher)
    },
    [isVoucherSelected, handleToggleVoucher, tToast],
  )

  // Auto-check voucher validity when orderItems change
  useEffect(() => {
    if (!cartItems?.voucher || !cartItems?.orderItems || isRemovingVoucherRef.current) {
      isRemovingVoucherRef.current = false
      return
    }

    const { voucher } = cartItems
    // ✅ Chỉ tính với nonGiftOrderItems (không tính gift items)
    const nonGiftItems = cartItems.orderItems.filter(item => !(item as { isGift?: boolean }).isGift)

    if (nonGiftItems.length === 0) {
      // Nếu không còn món nào (chỉ còn gift), remove voucher
      isRemovingVoucherRef.current = true
      handleToggleVoucher(voucher)
      return
    }

    const voucherProductSlugs = voucher.voucherProducts?.map(vp => vp.product.slug) || []
    // ✅ Chỉ tính với nonGiftOrderItems
    const cartProductSlugs = nonGiftItems.map(item => item.productSlug || item.slug)

    // ✅ Tổng tiền gốc chỉ từ nonGiftOrderItems (sau promotion nhưng chưa áp voucher)
    const subtotalBeforeVoucher = nonGiftItems.reduce((acc, item) => {
      const original = item.originalPrice
      const promotionDiscount = item.promotionDiscount ?? 0
      return acc + ((original ?? 0) - promotionDiscount) * item.quantity
    }, 0)

    // ✅ Chỉ tính quantity từ nonGiftOrderItems
    const cartItemQuantity = nonGiftItems.reduce((total, item) => {
      return total + (item.quantity || 0)
    }, 0)

    let shouldRemove = false

    switch (voucher.applicabilityRule) {
      case APPLICABILITY_RULE.ALL_REQUIRED: {
        const hasInvalidProducts = cartProductSlugs.some(slug => !voucherProductSlugs.includes(slug))
        if (hasInvalidProducts) shouldRemove = true
        break
      }
      case APPLICABILITY_RULE.AT_LEAST_ONE_REQUIRED: {
        const hasAtLeastOne = cartProductSlugs.some(slug => voucherProductSlugs.includes(slug))
        if (!hasAtLeastOne) shouldRemove = true
        break
      }
      default:
        break
    }

    // Check minOrderValue (trừ type SAME_PRICE_PRODUCT)
    if (!shouldRemove && voucher.type !== VOUCHER_TYPE.SAME_PRICE_PRODUCT) {
      if (subtotalBeforeVoucher < (voucher.minOrderValue || 0)) {
        shouldRemove = true
      }
    }

    if (!shouldRemove && voucher.maxItems && voucher.maxItems > 0) {
      if (cartItemQuantity > voucher.maxItems) {
        shouldRemove = true
      }
    }

    // Remove voucher nếu cần
    if (shouldRemove) {
      isRemovingVoucherRef.current = true
      handleToggleVoucher(voucher)
    }

  }, [cartItems, cartItems?.orderItems, cartItems?.voucher, handleToggleVoucher])

  // check if specificVoucher or specificPublicVoucher is not null, then set the voucher list to the local voucher list
  useEffect(() => {
    const vouchers = [specificVoucher?.result].filter((v): v is IVoucher => !!v)

    if (vouchers.length > 0) {
      setLocalVoucherList(prevList => {
        const newList = [...(prevList || [])];
        vouchers.forEach(voucher => {
          const existingIndex = newList.findIndex(v => v.slug === voucher.slug);
          if (existingIndex === -1) {
            newList.unshift(voucher);
          }
        });
        return newList;
      });
    }
  }, [userInfo, specificVoucher?.result]);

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

      if (specificVoucher?.result) {
        const existingIndex = newList.findIndex(v => v.slug === specificVoucher.result.slug)
        if (existingIndex === -1) {
          newList = [specificVoucher.result, ...newList]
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
        return unique
      })
    }
  }, [voucherList?.result, currentPage, specificVoucher?.result, localVoucherList.length])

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
  }, [sheetOpen, minOrderValue, nonGiftOrderItems, cartItems?.paymentMethod, isCustomerOwner])

  useEffect(() => {
    if (cartItems?.voucher) {
      const code = cartItems.voucher.code;
      setSelectedVoucher(code);
      setAppliedVoucher(cartItems.voucher.slug);

      if (cartItems.voucher.isPrivate) {
        refetchSpecificVoucher();
      }
    } else {
      // Clear selected and applied voucher when cart voucher is removed
      setSelectedVoucher('');
      setAppliedVoucher('');
    }
  }, [cartItems?.voucher, refetchSpecificVoucher]);

  // check if voucher is private and user is logged in, then refetch specific voucher
  useEffect(() => {
    if (userInfo && specificVoucher?.result?.isPrivate) {
      refetchSpecificVoucher();
    }
  }, [
    userInfo,
    specificVoucher?.result?.isPrivate,
    refetchSpecificVoucher
  ]);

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

  const isVoucherValid = (voucher: IVoucher) => {
    // ✅ Tính minOrderValue chỉ từ nonGiftOrderItems
    const currentMinOrderValue = nonGiftOrderItems.reduce((total, item) => {
      const original = item.originalPrice || 0
      const promotionDiscount = item.promotionDiscount || 0
      return total + (original - promotionDiscount) * item.quantity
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

      // ✅ Chỉ check với nonGiftOrderItems (không tính gift items)
      const voucherProductSlugs = voucher.voucherProducts.map(vp => vp.product.slug)
      const cartProductSlugs = nonGiftOrderItems.reduce((acc, item) => {
        if (item.slug) acc.push(item.slug) // Slug của product
        return acc
      }, [] as string[])

      const hasValidProducts = isVoucherApplicableToCartItems(cartProductSlugs, voucherProductSlugs, voucher.applicabilityRule)

      return hasValidProducts
    })()
    const sevenAmToday = moment().set({ hour: 7, minute: 0, second: 0, millisecond: 0 });
    const isValidDate = sevenAmToday.isSameOrBefore(moment(voucher.endDate));
    const requiresLogin = voucher.isVerificationIdentity === true
    const isUserLoggedIn = !!cartItems?.owner && cartItems.ownerRole === Role.CUSTOMER
    const isIdentityValid = !requiresLogin || (requiresLogin && isUserLoggedIn)
    return isActive && !isExpired && hasUsage && isValidAmount && isValidDate && isIdentityValid && hasValidProducts && isInActiveWindow
  }

  const getVoucherErrorMessage = (voucher: IVoucher) => {
    // Ba lý do phụ thuộc giỏ hàng — thiếu món, thừa món, chưa đủ tiền — gộp làm
    // một, vì cả ba đều trả lời cùng câu hỏi "sửa đơn thế nào".
    const cartFix = getVoucherCartFix(voucher)

    // if (voucher.isVerificationIdentity && !isCustomerOwner) {
    //   return t('voucher.needVerifyIdentity')
    // }

    // if (voucher.remainingUsage === 0) {
    //   return t('voucher.outOfStock')
    // }

    // if (moment.utc(voucher.endDate).isBefore(moment())) {
    //   return t('voucher.expired')
    // }

    // if (
    //   voucher.type !== VOUCHER_TYPE.SAME_PRICE_PRODUCT &&
    //   voucher.minOrderValue > subTotalAfterPromotion
    // ) {
    //   return t('voucher.minOrderNotMet')
    // }

    // // 💡 Bổ sung lỗi theo applicabilityRule
    // if (voucher.voucherProducts?.length > 0) {
    //   if (
    //     voucher.applicabilityRule === APPLICABILITY_RULE.ALL_REQUIRED &&
    //     !allCartProductsInVoucher
    //   ) {
    //     return t('voucher.requireOnlyApplicableProducts')
    //   }

    //   if (
    //     voucher.applicabilityRule === APPLICABILITY_RULE.AT_LEAST_ONE_REQUIRED &&
    //     !hasAnyCartProductInVoucher
    //   ) {
    //     return t('voucher.requireSomeApplicableProducts')
    //   }
    // }

    // return ''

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
        condition: voucher.remainingUsage === 0,
        message: t('voucher.outOfStock'),
      },
      {
        condition: !!cartFix,
        message: cartFix?.message || '',
      },
    ]

    const firstError = errorChecks.find(error => error.condition)
    return firstError?.message || ''
  }

  // Món trong đơn — món áp dụng của voucher trùng thì in đậm trong phần điều kiện
  const cartProductSlugs = new Set(
    nonGiftOrderItems.map((item) => item.productSlug || item.slug).filter((slug): slug is string => !!slug),
  )

  // Thẻ dạng vé dùng chung cho mọi sheet chọn voucher (components/app/card/voucher-ticket-card)
  const renderVoucherCard = (voucher: IVoucher) => (
    <VoucherTicketCard
      key={voucher.slug}
      voucher={voucher}
      isValid={isVoucherValid(voucher)}
      errorMessage={getVoucherErrorMessage(voucher)}
      hint={getVoucherCartFix(voucher)?.hint}
      isSelected={tempSelectedVoucher === voucher.slug}
      isCurrentlyApplied={cartItems?.voucher?.slug === voucher.slug}
      cartProductSlugs={cartProductSlugs}
      usageFrequencyText={getUsageFrequencyText(voucher) || undefined}
      onCopyCode={handleCopyCode}
      selection={{
        mode: 'checkbox',
        checked: tempSelectedVoucher === voucher.slug,
        onCheckedChange: (checked) => setTempSelectedVoucher(checked ? voucher.slug : ''),
      }}
    />
  )

  return (
    <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" className="px-0 mt-3 w-full bg-primary/15 hover:bg-primary/20">
          <div className="flex gap-3 items-center p-2 w-full rounded-md cursor-pointer">
            <div className="flex gap-1 items-center">
              <TicketPercent className="icon text-primary" />
              <span className="text-xs text-muted-foreground">
                {t('voucher.useVoucher')}
              </span>
            </div>
            {/* {cartItems?.voucher && (
              <div className="flex justify-start w-full">
                <span className="px-2 py-[0.1rem] text-[0.5rem] xl:text-xs font-semibold text-white rounded-full bg-primary/60">
                  -{`${formatCurrency(cartItems?.voucher?.value || 0)}`}
                </span>
              </div>
            )} */}
            {/* {cartItems?.voucher && (
              <div className="flex justify-start w-full">
                <div className="flex gap-2 items-center w-full">
                  <span className="px-2 py-[0.1rem] text-[0.5rem] xl:text-xs font-semibold text-white rounded-full bg-primary/60">
                    -{`${formatCurrency(discount || 0)}`}
                  </span>
                </div>
              </div>
            )} */}
            <div>
              <ChevronRight className="icon text-muted-foreground" />
            </div>
          </div>
        </Button>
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
              {/* <div className="grid grid-cols-4 gap-2 items-center sm:grid-cols-5">
                <div className="relative col-span-3 p-1 sm:col-span-4">
                  <TicketPercent className="absolute left-2 top-1/2 text-gray-400 -translate-y-1/2" />
                  <Input
                    placeholder={t('voucher.enterVoucher')}
                    className="pl-10"
                    onChange={(e) => setSelectedVoucher(e.target.value)}
                    value={selectedVoucher}
                  />
                </div>
                <Button
                  className="col-span-1"
                  disabled={!selectedVoucher}
                  onClick={handleApplyVoucher}
                >
                  {t('voucher.apply')}
                </Button>
              </div> */}
              <div className="grid grid-cols-1 gap-2 items-center">
                <div className="flex gap-2 items-center p-1">
                  <div className="relative flex-1">
                    <TicketPercent className="absolute left-2 top-1/2 text-gray-400 -translate-y-1/2" />
                    <Input
                      placeholder={t('voucher.enterVoucher')}
                      className="pl-10"
                      onChange={(e) => setSelectedVoucher(e.target.value)}
                      value={selectedVoucher}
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
                    // Hợp lệ trước, không hợp lệ sau
                    const validVouchers = localVoucherList.filter(voucher => isVoucherValid(voucher))
                    const invalidVouchers = localVoucherList.filter(voucher => !isVoucherValid(voucher))

                    return (
                      <>
                        {validVouchers.length > 0 ? (
                          validVouchers.map((voucher) => renderVoucherCard(voucher))
                        ) : (
                          <div className="py-4 text-center text-muted-foreground">
                            {t('voucher.noVoucher')}
                          </div>
                        )}

                        {invalidVouchers.length > 0 && (
                          <>
                            <div className="flex items-center py-2 mt-4">
                              <Label className="text-sm font-semibold text-muted-foreground">
                                {t('voucher.invalidVoucher')} ({invalidVouchers.length})
                              </Label>
                            </div>
                            {invalidVouchers.map((voucher) => renderVoucherCard(voucher))}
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
            <Button className="w-full" onClick={() => handleCompleteSelection()}>
              {t('voucher.complete')}
            </Button>
          </SheetFooter>
        </div>
      </SheetContent>
    </Sheet>
  )
}
