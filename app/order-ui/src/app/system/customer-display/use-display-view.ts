import { useOrderFlowStore, OrderFlowStep, useCustomerDisplaySignalStore, useUserStore } from '@/stores'
import { useOrderBySlug } from '@/hooks'
import { parseKm, useCalculateDeliveryFee } from '@/utils'
import { IOrder, OrderTypeEnum } from '@/types'

import { buildDisplayView, DisplayMode, ICustomerDisplayView } from './display-view'
import { pickOrderForSlug } from './utils'

/**
 * Gom input cho `buildDisplayView`. Hook này cố ý mỏng: mọi quyết định nằm trong hàm
 * thuần để test được mà không cần render — đó là chỗ giữ tính đồng nhất giữa ba bước.
 */
export function useDisplayView(): {
  view: ICustomerDisplayView
  orderSlug: string
  isOrderLoading: boolean
  refetchOrder: ReturnType<typeof useOrderBySlug>['refetch']
  /**
   * Order thô từ API, đã lọc qua `pickOrderForSlug`.
   *
   * View-model cố ý KHÔNG mang theo `payment.amount`, `subtotal`, `payment.statusMessage`
   * vì đó không phải thứ khách nhìn thấy — nhưng vòng đời polling của `page.tsx` lại quyết
   * định dừng/tiếp bằng đúng ba trường đó. Trả nguyên order ra đây để trang không phải gọi
   * `useOrderBySlug` lần thứ hai (hai lần gọi là hai nguồn sự thật, và là chỗ dễ lệch nhau
   * khi thu ngân chuyển đơn).
   */
  apiOrder: IOrder | null
} {
  const { orderingData, paymentData, updatingData, currentStep, isHydrated } =
    useOrderFlowStore()
  const { userInfo } = useUserStore()

  const revealUntil = useCustomerDisplaySignalStore((state) => state.revealUntil)
  const isRevealed = revealUntil != null && Date.now() < revealUntil

  const updateDraft = updatingData?.updateDraft ?? null
  const orderSlug = paymentData?.orderSlug || updateDraft?.slug || ''

  const shouldFetchOrder =
    (currentStep === OrderFlowStep.PAYMENT || currentStep === OrderFlowStep.UPDATING) &&
    orderSlug.trim() !== '' &&
    !!(paymentData || updatingData)

  const {
    data: order,
    refetch: refetchOrder,
    isLoading: isOrderLoading,
  } = useOrderBySlug(shouldFetchOrder ? orderSlug : '', { ignoreGlobalError: true })

  const apiOrder = shouldFetchOrder ? pickOrderForSlug(order?.result, orderSlug) : null

  // Phí ship ở bước đặt món phải tính đúng như màn giỏ hàng của thu ngân
  // (`cart-content.tsx:129-137`), nếu không khách nhìn thấy tổng NHỎ HƠN số thật sự thu.
  // Gate theo type: giỏ cũ trong localStorage có thể còn `deliveryDistance` sót lại.
  const chargesDelivery = orderingData?.type === OrderTypeEnum.DELIVERY
  const { deliveryFee: orderingDeliveryFee } = useCalculateDeliveryFee(
    chargesDelivery ? parseKm(orderingData?.deliveryDistance) || 0 : 0,
    chargesDelivery ? userInfo?.branch?.slug || '' : '',
  )

  const mode: DisplayMode =
    !isHydrated
      ? 'none'
      : currentStep === OrderFlowStep.PAYMENT && paymentData?.orderSlug
        ? 'payment'
        : currentStep === OrderFlowStep.UPDATING && (updateDraft?.orderItems?.length ?? 0) > 0
          ? 'updating'
          : currentStep === OrderFlowStep.ORDERING && (orderingData?.orderItems?.length ?? 0) > 0
            ? 'ordering'
            : 'none'

  const view = buildDisplayView({
    mode,
    orderingData: orderingData ?? null,
    updatingData: updatingData ?? null,
    paymentData: paymentData ?? null,
    apiOrder,
    orderingDeliveryFee: chargesDelivery ? orderingDeliveryFee || 0 : 0,
    isRevealed,
  })

  return { view, orderSlug, isOrderLoading, refetchOrder, apiOrder }
}
