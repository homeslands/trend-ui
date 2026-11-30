import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'
import moment from 'moment'
import {
  ICartItem,
  IOrder,
  IOrderItem,
  IOrderToUpdate,
  IUserInfo,
  IVoucher,
  ITable,
  OrderStatus,
  OrderTypeEnum,
  IOrderDetail,
  IOrderPayment,
} from '@/types'
import { PaymentMethod, PointPaymentType } from '@/constants'
import { showErrorToastMessage } from '@/utils'
import { useUserStore } from './user.store'

// Order Flow Steps
export enum OrderFlowStep {
  ORDERING = 'ordering',
  PAYMENT = 'payment',
  UPDATING = 'updating',
}

// Ordering Phase Data (tương tự cart store)
export interface IOrderingData {
  id: string
  slug: string
  orderItems: IOrderItem[]
  owner: string
  ownerFullName: string
  ownerPhoneNumber: string
  ownerRole?: string
  type: OrderTypeEnum
  timeLeftTakeOut?: number
  table?: string
  tableName?: string
  voucher: IVoucher | null
  description?: string
  approvalBy: string
  paymentMethod?: string
  payment?: IOrderPayment
  // Delivery info
  deliveryAddress?: string
  deliveryDistance?: number
  deliveryDuration?: number
  deliveryPhone?: string
  // New: Persisted delivery coordinates & placeId for map address selection
  deliveryLat?: number
  deliveryLng?: number
  deliveryPlaceId?: string
}

// Payment Phase Data (tương tự payment store)
export interface IPaymentData {
  orderSlug: string
  paymentMethod: PaymentMethod
  transactionId?: string
  qrToken?: string
  /** Chỉ có nghĩa khi `paymentMethod` là POINT: `self` trừ xu chủ đơn, `qr` sinh QR cho khách quét (TRE-481). */
  pointPaymentType?: PointPaymentType
  qrCode: string
  paymentSlug: string
  orderData?: IOrder
  paymentAmount?: number
  isQrValid: boolean
  /** Tiền khách đưa khi trả tiền mặt, `null` là chưa nhập. Chỉ để tính tiền thừa, không gửi API (TRE-479). */
  cashReceived?: number | null
}

// Updating Phase Data (tương tự update-order store)
export interface IUpdatingData {
  originalOrder: IOrder
  updateDraft: IOrderToUpdate
  hasChanges: boolean
}

// Main Order Flow State
export interface IOrderFlowStore {
  // Current flow state
  currentStep: OrderFlowStep
  isHydrated: boolean
  lastModified: number

  // Flow data cho từng bước
  orderingData: IOrderingData | null
  paymentData: IPaymentData | null
  updatingData: IUpdatingData | null

  // Actions for flow management
  setCurrentStep: (step: OrderFlowStep) => void

  // Ordering phase actions (tương tự cart store)
  initializeOrdering: () => void
  setOrderingData: (data: IOrderingData) => void
  addOrderingItem: (item: IOrderItem) => boolean
  changeOrderingItemVariant: (itemId: string, variantSlug: string) => void
  addPickupTime: (time: number) => void
  removePickupTime: () => void
  updateOrderingItemQuantity: (itemId: string, quantity: number) => void
  updateOrderingItemCustomPrice: (itemId: string, customPrice: number) => void
  removeOrderingItem: (itemId: string) => void
  addOrderingNote: (itemId: string, note: string) => void
  updateOrderingCustomer: (customer: IUserInfo) => void
  removeOrderingCustomer: () => void
  setOrderingTable: (table: ITable) => void
  removeOrderingTable: () => void
  setOrderingVoucher: (voucher: IVoucher | null) => void
  removeOrderingVoucher: () => void
  setOrderingType: (type: OrderTypeEnum) => void
  setOrderingDescription: (description: string) => void
  setOrderingApprovalBy: (approvalBy: string) => void
  clearOrderingData: () => void
  // Delivery info actions
  setDeliveryAddress: (address: string) => void
  setDeliveryDistanceDuration: (distance: number, duration: number) => void
  setDeliveryCoords: (lat: number, lng: number, placeId?: string) => void
  setDeliveryPlaceId: (placeId: string) => void
  setDeliveryPhone: (phone: string) => void
  clearDeliveryInfo: () => void

  // Payment phase actions (tương tự payment store)
  initializePayment: (orderSlug: string, paymentMethod?: PaymentMethod) => void
  setPaymentData: (data: Partial<IPaymentData>) => void
  setCashReceived: (amount: number | null) => void
  updatePaymentMethod: (
    method: PaymentMethod,
    transactionId?: string,
    qrToken?: string,
    pointPaymentType?: PointPaymentType,
  ) => void
  updateQrCode: (qrCode: string) => void
  setOrderFromAPI: (order: IOrder) => void
  setPaymentSlug: (slug: string) => void
  clearPaymentData: () => void

  // Updating phase actions (tương tự update-order store)
  initializeUpdating: (originalOrder: IOrder) => void
  setUpdateDraft: (draft: IOrderToUpdate) => void
  updateDraftItem: (itemId: string, changes: Partial<IOrderItem>) => void
  updateDraftItemQuantity: (itemId: string, quantity: number) => void
  addDraftPickupTime: (time: number) => void
  removeDraftPickupTime: () => void
  addDraftItem: (item: IOrderItem) => boolean
  removeDraftItem: (itemId: string) => void
  addDraftNote: (itemId: string, note: string) => void
  updateDraftCustomer: (customer: IUserInfo) => void
  removeDraftCustomer: () => void
  setDraftTable: (table: ITable) => void
  removeDraftTable: () => void
  setDraftVoucher: (voucher: IVoucher | null) => void
  removeDraftVoucher: () => void
  setDraftType: (type: OrderTypeEnum) => void
  setDraftDescription: (description: string) => void
  setDraftApprovalBy: (approvalBy: string) => void
  setDraftPaymentMethod: (method: string) => void
  resetDraftToOriginal: () => void
  // Delivery info actions
  setDraftDeliveryAddress: (address: string) => void
  setDraftDeliveryDistanceDuration: (distance: number, duration: number) => void
  setDraftDeliveryCoords: (lat: number, lng: number, placeId?: string) => void
  setDraftDeliveryPlaceId: (placeId: string) => void
  setDraftDeliveryPhone: (phone: string) => void
  clearDraftDeliveryInfo: () => void
  clearUpdatingData: () => void

  // Flow transition actions
  transitionToPayment: (orderSlug: string) => void
  transitionToUpdating: (originalOrder: IOrder) => void
  transitionBackToOrdering: () => void

  // Utility actions
  clearAllData: () => void
  getActiveData: () => IOrderingData | IPaymentData | IUpdatingData | null

  // Compatibility methods for existing code
  getCartItems: () => IOrderingData | null
  getOrderItems: () => IUpdatingData | null
  clearCart: () => void
  clearStore: () => void
  addCartItem: (item: ICartItem) => void
  updateCartItemQuantity: (id: string, quantity: number) => void
  addNote: (id: string, note: string) => void
  addCustomerInfo: (owner: IUserInfo) => void
  removeCustomerInfo: () => void
  addTable: (table: ITable) => void
  removeTable: () => void
  addVoucher: (voucher: IVoucher) => void
  removeVoucher: () => void
  addApprovalBy: (approvalBy: string) => void
  addOrderType: (orderType: OrderTypeEnum) => void
  addOrderNote: (note: string) => void
  setPaymentMethod: (method: PaymentMethod | string, transactionId?: string, qrToken?: string) => void
  setQrCode: (qrCode: string) => void
  setOrderSlug: (slug: string) => void
  removeCartItem: (itemId: string) => void
}

const generateOrderId = () => {
  return `order_${moment().valueOf()}_${Math.random().toString(36).substr(2, 9)}`
}

const generateOrderItemId = () => {
  return `item_${moment().valueOf()}_${Math.random().toString(36).substr(2, 9)}`
}

// Helper function to convert IOrderDetail to IOrderItem
const convertOrderDetailToOrderItem = (
  orderDetail: IOrderDetail,
): IOrderItem => {
  const isCustomPrice = orderDetail.isCustomPrice || (orderDetail.customPrice != null && orderDetail.customPrice > 0)
  return {
    isGift: false,
    id: orderDetail.id || generateOrderItemId(),
    slug: orderDetail.slug,
    image: orderDetail.variant?.product?.image || '',
    name: orderDetail.variant?.product?.name || '',
    quantity: orderDetail.quantity,
    size: orderDetail.variant?.size?.name || '',
    allVariants: orderDetail.variant?.product?.variants || [],
    variant: orderDetail.variant,
    originalPrice: isCustomPrice ? (orderDetail.customPrice ?? 0) : (orderDetail.variant?.price || 0),
    isCustomPrice: isCustomPrice || false,
    customPrice: isCustomPrice ? (orderDetail.customPrice ?? 0) : undefined,
    promotion: isCustomPrice ? null : (orderDetail.promotion || null),
    promotionValue: isCustomPrice ? 0 : (orderDetail.promotion?.value || 0),
    productSlug: orderDetail.variant?.product?.slug || '',
    description: orderDetail.variant?.product?.description || '',
    isLimit: orderDetail.variant?.product?.isLimit || false,
    note: orderDetail.note || '',
  }
}

// Helper function to convert ICartItem to IOrderItem[]
const convertCartItemToOrderItems = (cartItem: ICartItem): IOrderItem[] => {
  return cartItem.orderItems.map((item) => ({
    ...item,
    isGift: false,
    id: item.id || generateOrderItemId(),
  }))
}

/**
 * Bản ghi persist v1 được ghi bởi `initializePayment` cũ — nó kế thừa `qrCode`/`orderData`
 * qua mọi lần đổi đơn nên trên máy thu ngân có thể tồn tại state `orderSlug = đơn X` nhưng
 * `orderData`/`qrCode` lại là của đơn Y. Code mới đọc lại đúng bản ghi đó sẽ tưởng là cùng
 * một đơn (slug khớp), giữ nguyên QR của đơn Y rồi ghép vào đơn X — đúng lỗi TRE-476 mà
 * bản vá này chặn. Vì không thể phân biệt bản ghi sạch với bản ghi hỏng, cách an toàn duy
 * nhất là bỏ hẳn phiên thanh toán cũ; thu ngân chỉ phải mở lại màn thanh toán một lần và
 * QR sẽ được lấy lại từ `order.payment.qrCode`.
 */
export function migrateOrderFlowPersistedState(
  persistedState: unknown,
  version: number,
): IOrderFlowStore {
  const state = persistedState as IOrderFlowStore

  if (version >= 2) return state

  return {
    ...state,
    paymentData: null,
    currentStep: OrderFlowStep.ORDERING,
  }
}

export const useOrderFlowStore = create<IOrderFlowStore>()(
  persist(
    (set, get) => ({
      // Initial state
      currentStep: OrderFlowStep.ORDERING,
      isHydrated: false,
      lastModified: moment().valueOf(),
      orderingData: null,
      paymentData: null,
      updatingData: null,

      // Flow management
      setCurrentStep: (step: OrderFlowStep) => {
        set({
          currentStep: step,
          lastModified: moment().valueOf(),
        })
      },

      // ===================
      // ORDERING PHASE
      // ===================
      initializeOrdering: () => {
        const timestamp = moment().valueOf()
        const newOrderingData: IOrderingData = {
          id: generateOrderId(),
          slug: generateOrderId(),
          orderItems: [],
          owner: useUserStore.getState().getUserInfo()?.slug || '',
          ownerFullName:
            `${useUserStore.getState().getUserInfo()?.firstName || ''} ${useUserStore.getState().getUserInfo()?.lastName || ''}`.trim() ||
            '',
          ownerPhoneNumber:
            useUserStore.getState().getUserInfo()?.phonenumber || '',
          ownerRole: useUserStore.getState().getUserInfo()?.role?.name || '',
          type: OrderTypeEnum.AT_TABLE,
          timeLeftTakeOut: undefined,
          table: '',
          tableName: '',
          voucher: null,
          description: '',
          approvalBy: '',
          deliveryAddress: '',
          deliveryDistance: 0,
          deliveryDuration: 0,
          deliveryPhone:
            useUserStore.getState().getUserInfo()?.phonenumber || '',
          deliveryLat: undefined,
          deliveryLng: undefined,
          deliveryPlaceId: '',
        }
        set({
          currentStep: OrderFlowStep.ORDERING,
          orderingData: newOrderingData,
          paymentData: null,
          updatingData: null,
          lastModified: timestamp,
        })
      },

      setOrderingData: (data: IOrderingData) => {
        set({
          orderingData: data,
          lastModified: moment().valueOf(),
        })
      },

      addOrderingItem: (item: IOrderItem): boolean => {
        const { orderingData } = get()
        if (!orderingData) {
          const newOrderingData: IOrderingData = {
            id: generateOrderId(),
            slug: generateOrderId(),
            orderItems: [
              {
                ...item,
                id: generateOrderItemId(),
                note: item.note || '',
              },
            ],
            owner: '',
            ownerFullName: '',
            ownerPhoneNumber: '',
            type: OrderTypeEnum.AT_TABLE,
            timeLeftTakeOut: undefined,
            table: '',
            tableName: '',
            voucher: null,
            description: '',
            approvalBy: '',
          }
          set({
            currentStep: OrderFlowStep.ORDERING,
            orderingData: newOrderingData,
            paymentData: null,
            updatingData: null,
            lastModified: moment().valueOf(),
          })
          return true
        }

        // Guard: không cho trộn món custom price với món thường
        if (orderingData.orderItems.length > 0) {
          const incomingIsCustom = !!item.isCustomPrice
          const existingIsCustom = orderingData.orderItems.some((i) => i.isCustomPrice)
          if (incomingIsCustom !== existingIsCustom) {
            showErrorToastMessage('toast.cannotMixCustomPriceItems')
            return false
          }
        }

        // Guard: mỗi sản phẩm giá tùy chỉnh chỉ được có 1 trong giỏ hàng
        if (item.isCustomPrice) {
          const isDuplicate = orderingData.orderItems.some(
            (i) => i.productSlug === item.productSlug || i.slug === item.slug
          )
          if (isDuplicate) {
            showErrorToastMessage('toast.customPriceItemAlreadyInCart')
            return false
          }
        }

        // ✅ Theo logic cũ: không merge, chỉ thêm item mới vào array
        const updatedItems = [
          ...orderingData.orderItems,
          {
            ...item,
            id: generateOrderItemId(),
            note: item.note || '',
          },
        ]

        // Auto-remove voucher nếu thêm custom price item
        const updatedVoucher = item.isCustomPrice ? null : orderingData.voucher

        set({
          currentStep: OrderFlowStep.ORDERING,
          orderingData: {
            ...orderingData,
            orderItems: updatedItems,
            voucher: updatedVoucher,
          },
          paymentData: null,
          updatingData: null,
          lastModified: moment().valueOf(),
        })
        return true
      },

      changeOrderingItemVariant: (itemId: string, variantSlug: string) => {
        const { orderingData } = get()
        if (!orderingData) return

        const updatedItems = orderingData.orderItems.map((item) => {
          if (item.id !== itemId) return item
          const nextVariant = item.allVariants?.find((v) => v.slug === variantSlug)
          if (!nextVariant) return item
          return {
            ...item,
            variant: nextVariant,
            size: nextVariant.size?.name ?? item.size,
            originalPrice: nextVariant.price,
          }
        })

        set({
          orderingData: { ...orderingData, orderItems: updatedItems },
          lastModified: moment().valueOf(),
        })
      },

      updateOrderingItemQuantity: (itemId: string, quantity: number) => {
        const { orderingData } = get()
        if (!orderingData) return

        const updatedItems = orderingData.orderItems.map((item) =>
          item.id === itemId ? { ...item, quantity } : item,
        )

        set({
          orderingData: {
            ...orderingData,
            orderItems: updatedItems,
          },
          lastModified: moment().valueOf(),
        })
      },

      updateOrderingItemCustomPrice: (itemId: string, customPrice: number) => {
        const { orderingData } = get()
        if (!orderingData) return

        const updatedItems = orderingData.orderItems.map((item) =>
          item.id === itemId ? { ...item, customPrice, originalPrice: customPrice } : item,
        )

        set({
          orderingData: {
            ...orderingData,
            orderItems: updatedItems,
          },
          lastModified: moment().valueOf(),
        })
      },

      removeOrderingItem: (itemId: string) => {
        const { orderingData } = get()
        if (!orderingData) return

        const updatedItems = orderingData.orderItems.filter(
          (item) => item.id !== itemId,
        )

        set({
          orderingData: {
            ...orderingData,
            orderItems: updatedItems,
          },
          lastModified: moment().valueOf(),
        })
      },

      addPickupTime: (time: number) => {
        const { orderingData } = get()
        if (!orderingData) return

        set({
          orderingData: {
            ...orderingData,
            timeLeftTakeOut: time,
          },
          lastModified: moment().valueOf(),
        })
      },

      removePickupTime: () => {
        const { orderingData } = get()
        if (!orderingData) return

        set({
          orderingData: { ...orderingData, timeLeftTakeOut: undefined },
          lastModified: moment().valueOf(),
        })
      },

      addOrderingNote: (itemId: string, note: string) => {
        const { orderingData } = get()
        if (!orderingData) return

        const updatedItems = orderingData.orderItems.map((item) =>
          item.id === itemId ? { ...item, note } : item,
        )

        set({
          orderingData: {
            ...orderingData,
            orderItems: updatedItems,
          },
          lastModified: moment().valueOf(),
        })
      },

      updateOrderingCustomer: (customer: IUserInfo) => {
        const { orderingData } = get()
        if (!orderingData) return

        const fullName =
          `${customer.firstName || ''} ${customer.lastName || ''}`.trim()

        set({
          orderingData: {
            ...orderingData,
            owner: customer.slug,
            ownerFullName: fullName,
            ownerPhoneNumber: customer.phonenumber,
            ownerRole: customer.role.name,
            approvalBy: customer.slug,
          },
          lastModified: moment().valueOf(),
        })
      },

      removeOrderingCustomer: () => {
        const { orderingData } = get()
        if (!orderingData) return

        // Check if current voucher requires verification
        const requiresVerification =
          orderingData.voucher?.isVerificationIdentity === true

        set({
          orderingData: {
            ...orderingData,
            owner: '',
            ownerFullName: '',
            ownerPhoneNumber: '',
            ownerRole: '',
            // Remove voucher if it requires verification
            voucher: requiresVerification ? null : orderingData.voucher,
            // Clear delivery info when removing customer
            deliveryAddress: '',
            deliveryDistance: 0,
            deliveryDuration: 0,
            deliveryPhone: '',
          },
          lastModified: moment().valueOf(),
        })
      },

      setOrderingTable: (table: ITable) => {
        const { orderingData } = get()
        if (!orderingData) return

        set({
          orderingData: {
            ...orderingData,
            table: table.slug,
            tableName: table.name,
            type: OrderTypeEnum.AT_TABLE,
          },
          lastModified: moment().valueOf(),
        })
      },

      removeOrderingTable: () => {
        const { orderingData } = get()
        if (!orderingData) return

        set({
          orderingData: {
            ...orderingData,
            table: '',
            tableName: '',
            // Clear delivery info when removing table
            deliveryAddress: '',
            deliveryDistance: 0,
            deliveryDuration: 0,
          },
          lastModified: moment().valueOf(),
        })
      },

      setOrderingVoucher: (voucher: IVoucher | null) => {
        const { orderingData } = get()
        if (!orderingData) return

        set({
          orderingData: {
            ...orderingData,
            voucher,
          },
          lastModified: moment().valueOf(),
        })
      },

      removeOrderingVoucher: () => {
        const { orderingData } = get()
        if (!orderingData) return

        set({
          orderingData: {
            ...orderingData,
            voucher: null,
          },
          lastModified: moment().valueOf(),
        })
      },

      setOrderingType: (type: OrderTypeEnum) => {
        if (!get().orderingData) {
          get().initializeOrdering()
        }
        const { orderingData } = get()
        if (!orderingData) return

        // Dữ liệu chỉ có nghĩa với đúng một loại đơn. Giữ lại sẽ khiến tổng tiền
        // cộng phí giao hàng của một địa chỉ không còn hiển thị ở đâu (P0-1).
        const clearedDelivery =
          type === OrderTypeEnum.DELIVERY
            ? {}
            : {
                deliveryAddress: '',
                deliveryDistance: 0,
                deliveryDuration: 0,
                deliveryLat: undefined,
                deliveryLng: undefined,
                deliveryPlaceId: '',
                deliveryPhone: '',
              }

        const clearedTable =
          type === OrderTypeEnum.AT_TABLE ? {} : { table: '', tableName: '' }

        set({
          orderingData: {
            ...orderingData,
            type,
            ...clearedDelivery,
            ...clearedTable,
          },
          lastModified: moment().valueOf(),
        })
      },

      setOrderingDescription: (description: string) => {
        const { orderingData } = get()
        if (!orderingData) return

        set({
          orderingData: {
            ...orderingData,
            description,
          },
          lastModified: moment().valueOf(),
        })
      },

      setOrderingApprovalBy: (approvalBy: string) => {
        const { orderingData } = get()
        if (!orderingData) return

        set({
          orderingData: {
            ...orderingData,
            approvalBy,
          },
          lastModified: moment().valueOf(),
        })
      },

      clearOrderingData: () => {
        set({
          orderingData: null,
          lastModified: moment().valueOf(),
        })
      },

      // ===================
      // DELIVERY INFO
      // ===================
      setDeliveryAddress: (address: string) => {
        const { orderingData } = get()
        if (!orderingData) return

        set({
          orderingData: {
            ...orderingData,
            deliveryAddress: address,
          },
          lastModified: moment().valueOf(),
        })
      },

      setDeliveryDistanceDuration: (distance: number, duration: number) => {
        const { orderingData } = get()
        if (!orderingData) return

        set({
          orderingData: {
            ...orderingData,
            deliveryDistance: distance,
            deliveryDuration: duration,
          },
          lastModified: moment().valueOf(),
        })
      },

      setDeliveryPhone: (phone: string) => {
        const { orderingData } = get()
        if (!orderingData) return

        set({
          orderingData: {
            ...orderingData,
            deliveryPhone: phone,
          },
          lastModified: moment().valueOf(),
        })
      },

      setDeliveryCoords: (lat: number, lng: number, placeId?: string) => {
        const { orderingData } = get()
        if (!orderingData) return

        set({
          orderingData: {
            ...orderingData,
            deliveryLat: lat,
            deliveryLng: lng,
            deliveryPlaceId: placeId || orderingData.deliveryPlaceId || '',
          },
          lastModified: moment().valueOf(),
        })
      },

      setDeliveryPlaceId: (placeId: string) => {
        const { orderingData } = get()
        if (!orderingData) return

        set({
          orderingData: {
            ...orderingData,
            deliveryPlaceId: placeId,
          },
          lastModified: moment().valueOf(),
        })
      },

      clearDeliveryInfo: () => {
        const { orderingData } = get()
        if (!orderingData) return

        set({
          orderingData: {
            ...orderingData,
            deliveryAddress: '',
            deliveryDistance: 0,
            deliveryDuration: 0,
            deliveryLat: undefined,
            deliveryLng: undefined,
            deliveryPlaceId: '',
          },
          lastModified: moment().valueOf(),
        })
      },

      // ===================
      // PAYMENT PHASE
      // ===================
      initializePayment: (orderSlug: string, paymentMethod?: PaymentMethod) => {
        const { paymentData: existingPaymentData } = get()

        // Chỉ kế thừa state cũ khi vẫn đang thanh toán ĐÚNG đơn đó. Khi thu ngân bỏ dở
        // đơn A rồi mở đơn B, mọi thứ gắn với đơn A (QR, orderData, số tiền, token định
        // danh) phải bị bỏ — nếu không màn hình phụ vẫn hiển thị đơn A và khách quét
        // nhầm QR của đơn trước (TRE-476).
        const previous =
          existingPaymentData?.orderSlug === orderSlug ? existingPaymentData : undefined

        const nextPaymentMethod = paymentMethod || PaymentMethod.BANK_TRANSFER

        const newPaymentData: IPaymentData = {
          orderSlug,
          paymentMethod: nextPaymentMethod,
          qrCode: previous?.qrCode || '',
          paymentSlug: previous?.paymentSlug || '',
          isQrValid: previous?.isQrValid || false,
          // transactionId/qrToken là token định danh khách, không phụ thuộc số tiền, nên
          // vẫn phải giữ khi khởi tạo lại cùng đơn (lúc áp/huỷ điểm tích luỹ).
          transactionId: previous?.transactionId,
          qrToken: previous?.qrToken,
          // Áp voucher/điểm khởi tạo lại cùng đơn: giữ kiểu trả xu, nếu không thu ngân
          // đang xem QR xu sẽ bị bật về trạng thái "chưa chọn kiểu" (TRE-481).
          pointPaymentType:
            nextPaymentMethod === PaymentMethod.POINT ? previous?.pointPaymentType : undefined,
          orderData: previous?.orderData,
          paymentAmount: previous?.paymentAmount,
          // Áp voucher hay điểm sẽ khởi tạo lại cùng đơn: giữ số khách đưa để tiền thừa tự tính
          // lại. Khác đơn thì `previous` đã là undefined, khác phương thức thì bỏ (TRE-479).
          cashReceived:
            previous?.paymentMethod === nextPaymentMethod ? (previous.cashReceived ?? null) : null,
        }

        set({
          currentStep: OrderFlowStep.PAYMENT,
          paymentData: newPaymentData,
          orderingData: null,
          lastModified: moment().valueOf(),
        })
      },

      setPaymentData: (data: Partial<IPaymentData>) => {
        const { paymentData } = get()
        if (!paymentData) return

        set({
          paymentData: {
            ...paymentData,
            ...data,
          },
          lastModified: moment().valueOf(),
        })
      },

      setCashReceived: (amount: number | null) => {
        const { paymentData } = get()
        if (!paymentData) return

        set({
          paymentData: {
            ...paymentData,
            cashReceived: amount,
          },
          lastModified: moment().valueOf(),
        })
      },

      updatePaymentMethod: (
        method: PaymentMethod,
        transactionId?: string,
        qrToken?: string,
        pointPaymentType?: PointPaymentType,
      ) => {
        const { paymentData } = get()
        if (!paymentData) return

        set({
          paymentData: {
            ...paymentData,
            paymentMethod: method,
            transactionId,
            qrToken,
            // Không truyền kiểu (vd `useSyncPaymentMethodToStore`) thì giữ kiểu đang chọn.
            pointPaymentType:
              method === PaymentMethod.POINT
                ? (pointPaymentType ?? paymentData.pointPaymentType)
                : undefined,
            // Chỉ xoá khi đổi SANG phương thức khác tiền mặt. Panel tiền mặt đã hiện và
            // nhận số ngay khi CASH còn đang chờ xác thực voucher (paymentMethod suy ra
            // từ pendingPaymentMethod), tức là trước khi store được cập nhật ở đây — nên
            // nếu xoá theo đúng/khác phương thức cũ sẽ mất số khách vừa gõ (TRE-479).
            cashReceived: method === PaymentMethod.CASH ? (paymentData.cashReceived ?? null) : null,
          },
          lastModified: moment().valueOf(),
        })
      },

      updateQrCode: (qrCode: string) => {
        const { paymentData } = get()
        if (!paymentData) return

        // Validate QR code against order data
        const isQrValid =
          paymentData.orderData?.payment?.amount != null &&
          paymentData.orderData.subtotal != null &&
          paymentData.orderData.payment.amount ===
            paymentData.orderData.subtotal &&
          qrCode.trim() !== ''

        set({
          paymentData: {
            ...paymentData,
            qrCode,
            isQrValid,
          },
          lastModified: moment().valueOf(),
        })
      },

      setOrderFromAPI: (order: IOrder) => {
        const { paymentData } = get()
        if (!paymentData) return

        // Chỉ nhận dữ liệu của ĐÚNG đơn đang thanh toán. `useOrderBySlug` bật
        // `placeholderData: keepPreviousData` nên caller hoàn toàn có thể đẩy vào order
        // của đơn trước trong lúc request đơn mới chưa xong (TRE-476).
        if (order.slug !== paymentData.orderSlug) return

        const hasQrCodeInStore =
          !!paymentData.qrCode && paymentData.qrCode.trim() !== ''

        // API có payment: ưu tiên dùng từ API, chỉ ghép thêm QR của store khi API chưa trả.
        const mergedOrder =
          order.payment && hasQrCodeInStore && !order.payment.qrCode
            ? { ...order, payment: { ...order.payment, qrCode: paymentData.qrCode } }
            : order

        // API KHÔNG còn payment nghĩa là BE đã huỷ nó thật (sửa món -> cancelPayment ->
        // soft delete). `orderData` chỉ có DUY NHẤT hàm này ghi vào, còn `initiatePayment`
        // chỉ ghi `qrCode` chứ không ghi `orderData.payment` — nên payment đang nằm trong
        // store thì chắc chắn từng được API xác nhận. Vắng mặt bây giờ là bị xoá, không
        // phải trả thiếu tạm thời, nên nhánh "giữ payment cũ" ở đây trước kia không bảo vệ
        // được gì: nó chỉ hồi sinh một QR đã chết, ghi số tiền cũ, trên màn hình quay ra
        // quầy. Nặng hơn: `shouldSync` bên `payment-page` so API với store, nên giữ lại
        // làm điều kiện sync không bao giờ hội tụ và trang sập với React #185 (TRE-478).
        const paymentDropped = !mergedOrder.payment

        set({
          paymentData: {
            ...paymentData,
            // Giữ phương thức người dùng đang chọn; API có thể trả về giá trị cũ hơn
            // và làm UI nhảy ngược.
            paymentMethod: paymentData.paymentMethod,
            orderData: mergedOrder,
            paymentAmount: mergedOrder.payment?.amount || 0,
            paymentSlug: mergedOrder.payment?.slug || '',
            ...(paymentDropped ? { qrCode: '', isQrValid: false } : {}),
          },
          lastModified: moment().valueOf(),
        })
      },

      setPaymentSlug: (slug: string) => {
        const { paymentData } = get()
        if (!paymentData) return

        set({
          paymentData: {
            ...paymentData,
            paymentSlug: slug,
          },
          lastModified: moment().valueOf(),
        })
      },

      clearPaymentData: () => {
        set({
          paymentData: null,
          currentStep: OrderFlowStep.ORDERING, // Reset to ORDERING step when clearing payment data
          lastModified: moment().valueOf(),
        })
      },

      // ===================
      // UPDATING PHASE
      // ===================
      initializeUpdating: (originalOrder: IOrder) => {
        // Tạo ID cho các order items và cập nhật originalOrder
        const orderItemsWithIds = originalOrder.orderItems.map((item) => ({
          ...item,
          id: item.slug || generateOrderItemId(), // Giữ ID cũ nếu có, tạo mới nếu không
        }))

        const updatedOriginalOrder: IOrder = {
          ...originalOrder,
          orderItems: orderItemsWithIds,
          accumulatedPointsToUse: originalOrder.accumulatedPointsToUse,
          deliveryAddress: originalOrder.deliveryTo?.formattedAddress || '',
          deliveryDistance: originalOrder.deliveryDistance,
          deliveryDuration: originalOrder.deliveryDuration,
          deliveryPhone: originalOrder.deliveryPhone,
          deliveryTo: originalOrder.deliveryTo,
          deliveryFee: originalOrder.deliveryFee,
          voucher: originalOrder.voucher || null,
        }

        // Create initial draft from original order với cùng IDs
        const updateDraft: IOrderToUpdate = {
          id: generateOrderId(), // Draft có ID riêng
          slug: updatedOriginalOrder.slug,
          productSlug:
            updatedOriginalOrder.orderItems[0]?.variant?.product?.slug || '',
          status: updatedOriginalOrder.status || OrderStatus.PENDING,
          owner: updatedOriginalOrder.owner?.slug || '',
          ownerFullName:
            updatedOriginalOrder.owner?.firstName +
              ' ' +
              updatedOriginalOrder.owner?.lastName || '',
          ownerPhoneNumber: updatedOriginalOrder.owner?.phonenumber || '',
          ownerRole: updatedOriginalOrder.owner?.role.name || '',
          paymentMethod: updatedOriginalOrder.payment?.paymentMethod || PaymentMethod.BANK_TRANSFER,
          type: updatedOriginalOrder.type,
          timeLeftTakeOut: updatedOriginalOrder.timeLeftTakeOut,
          table: updatedOriginalOrder.table?.slug || '',
          tableName: updatedOriginalOrder.table?.name || '',
          orderItems: orderItemsWithIds.map((item) => ({
            ...convertOrderDetailToOrderItem(item),
            id: item.id, // Sử dụng cùng ID
          })),
          accumulatedPointsToUse: updatedOriginalOrder.accumulatedPointsToUse,
          deliveryAddress:
            updatedOriginalOrder.deliveryTo?.formattedAddress || '',
          deliveryDistance: updatedOriginalOrder.deliveryDistance,
          deliveryDuration: updatedOriginalOrder.deliveryDuration,
          deliveryPhone: updatedOriginalOrder.deliveryPhone,
          // deliveryPlaceId: updatedOriginalOrder.deliveryPlaceId,
          voucher: updatedOriginalOrder.voucher,
          description: updatedOriginalOrder.description || '',
          approvalBy: updatedOriginalOrder.approvalBy?.slug || '',
          deliveryTo: updatedOriginalOrder.deliveryTo,
          deliveryFee: updatedOriginalOrder.deliveryFee,
        }

        const newUpdatingData: IUpdatingData = {
          originalOrder: updatedOriginalOrder,
          updateDraft,
          hasChanges: false,
        }

        set({
          currentStep: OrderFlowStep.UPDATING,
          updatingData: newUpdatingData,
          paymentData: null,
          lastModified: moment().valueOf(),
        })
      },

      setUpdateDraft: (draft: IOrderToUpdate) => {
        const { updatingData } = get()
        if (!updatingData) return

        // Check if there are changes compared to original
        const hasChanges =
          JSON.stringify(draft) !== JSON.stringify(updatingData.updateDraft)

        set({
          updatingData: {
            ...updatingData,
            updateDraft: draft,
            hasChanges,
          },
          lastModified: moment().valueOf(),
        })
      },

      updateDraftItem: (itemId: string, changes: Partial<IOrderItem>) => {
        const { updatingData } = get()
        if (!updatingData) return

        const updatedItems = updatingData.updateDraft.orderItems.map((item) =>
          item.id === itemId ? { ...item, ...changes } : item,
        )

        const updatedDraft = {
          ...updatingData.updateDraft,
          orderItems: updatedItems,
        }

        const hasChanges =
          JSON.stringify(updatedDraft) !==
          JSON.stringify(updatingData.updateDraft)

        set({
          updatingData: {
            ...updatingData,
            updateDraft: updatedDraft,
            hasChanges,
          },
          lastModified: moment().valueOf(),
        })
      },

      updateDraftItemQuantity: (itemId: string, quantity: number) => {
        const { updatingData } = get()
        if (!updatingData) return

        const updatedItems = updatingData.updateDraft.orderItems.map((item) =>
          item.id === itemId ? { ...item, quantity } : item,
        )

        const updatedDraft = {
          ...updatingData.updateDraft,
          orderItems: updatedItems,
        }

        set({
          updatingData: {
            ...updatingData,
            updateDraft: updatedDraft,
            hasChanges: true,
          },
          lastModified: moment().valueOf(),
        })
      },

      addDraftItem: (item: IOrderItem) => {
        const { updatingData } = get()
        if (!updatingData) return false

        // Guard: không cho trộn món custom price với món thường
        const existingItems = updatingData.updateDraft.orderItems
        if (existingItems.length > 0) {
          const incomingIsCustom = !!item.isCustomPrice
          const existingIsCustom = existingItems.some((i) => i.isCustomPrice)
          if (incomingIsCustom !== existingIsCustom) {
            showErrorToastMessage('toast.cannotMixCustomPriceItems')
            return false
          }
        }

        // Guard: mỗi sản phẩm giá tùy chỉnh chỉ được có 1 trong giỏ hàng
        if (item.isCustomPrice) {
          const isDuplicate = existingItems.some(
            (i) => i.productSlug === item.productSlug || i.slug === item.slug
          )
          if (isDuplicate) {
            showErrorToastMessage('toast.customPriceItemAlreadyInCart')
            return false
          }
        }

        const newItem = {
          ...item,
          slug: item.productSlug || '',
          id: generateOrderItemId(),
        }

        const updatedDraft = {
          ...updatingData.updateDraft,
          orderItems: [...updatingData.updateDraft.orderItems, newItem],
        }

        set({
          updatingData: {
            ...updatingData,
            updateDraft: updatedDraft,
            hasChanges: true,
          },
          lastModified: moment().valueOf(),
        })
        return true
      },

      removeDraftItem: (itemId: string) => {
        const { updatingData } = get()
        if (!updatingData) return

        const updatedItems = updatingData.updateDraft.orderItems.filter(
          (item) => item.id !== itemId,
        )
        const updatedDraft = {
          ...updatingData.updateDraft,
          orderItems: updatedItems,
        }

        set({
          updatingData: {
            ...updatingData,
            updateDraft: updatedDraft,
            hasChanges: true,
          },
          lastModified: moment().valueOf(),
        })
      },

      addDraftPickupTime: (time: number) => {
        const { updatingData } = get()
        if (!updatingData) return

        set({
          updatingData: {
            ...updatingData,
            updateDraft: { ...updatingData.updateDraft, timeLeftTakeOut: time },
          },
          lastModified: moment().valueOf(),
        })
      },

      removeDraftPickupTime: () => {
        const { updatingData } = get()
        if (!updatingData) return
        set({
          updatingData: {
            ...updatingData,
            updateDraft: {
              ...updatingData.updateDraft,
              timeLeftTakeOut: undefined,
            },
          },
          lastModified: moment().valueOf(),
        })
      },

      addDraftNote: (itemId: string, note: string) => {
        const { updatingData } = get()
        if (!updatingData) return

        const updatedItems = updatingData.updateDraft.orderItems.map((item) =>
          item.id === itemId ? { ...item, note } : item,
        )

        const updatedDraft = {
          ...updatingData.updateDraft,
          orderItems: updatedItems,
        }

        set({
          updatingData: {
            ...updatingData,
            updateDraft: updatedDraft,
            hasChanges: true,
          },
          lastModified: moment().valueOf(),
        })
      },

      updateDraftCustomer: (customer: IUserInfo) => {
        const { updatingData } = get()
        if (!updatingData) return

        const fullName =
          `${customer.firstName || ''} ${customer.lastName || ''}`.trim()

        const updatedDraft = {
          ...updatingData.updateDraft,
          owner: customer.slug,
          ownerFullName: fullName,
          ownerPhoneNumber: customer.phonenumber,
          ownerRole: customer.role.name,
          approvalBy: customer.slug,
        }

        set({
          updatingData: {
            ...updatingData,
            updateDraft: updatedDraft,
            hasChanges: true,
          },
          lastModified: moment().valueOf(),
        })
      },

      removeDraftCustomer: () => {
        const { updatingData } = get()
        if (!updatingData) return

        const requiresVerification =
          updatingData.updateDraft.voucher?.isVerificationIdentity === true

        const updatedDraft = {
          ...updatingData.updateDraft,
          owner: '',
          ownerFullName: '',
          ownerPhoneNumber: '',
          ownerRole: '',
          voucher: requiresVerification
            ? null
            : updatingData.updateDraft.voucher,
        }

        set({
          updatingData: {
            ...updatingData,
            updateDraft: updatedDraft,
            hasChanges: true,
          },
          lastModified: moment().valueOf(),
        })
      },

      setDraftTable: (table: ITable) => {
        const { updatingData } = get()
        if (!updatingData) return

        const updatedDraft = {
          ...updatingData.updateDraft,
          timeLeftTakeOut: undefined,
          table: table.slug,
          tableName: table.name,
          type: table.type || OrderTypeEnum.AT_TABLE,
        }

        set({
          updatingData: {
            ...updatingData,
            updateDraft: updatedDraft,
            hasChanges: true,
          },
          lastModified: moment().valueOf(),
        })
      },

      removeDraftTable: () => {
        const { updatingData } = get()
        if (!updatingData) return

        const updatedDraft = {
          ...updatingData.updateDraft,
          timeLeftTakeOut: undefined,
          table: '',
          tableName: '',
          type: OrderTypeEnum.AT_TABLE,
        }

        set({
          updatingData: {
            ...updatingData,
            updateDraft: updatedDraft,
            hasChanges: true,
          },
          lastModified: moment().valueOf(),
        })
      },

      setDraftVoucher: (voucher: IVoucher | null) => {
        const { updatingData } = get()
        if (!updatingData) return
        const updatedDraft = {
          ...updatingData.updateDraft,
          voucher,
        }

        set({
          updatingData: {
            ...updatingData,
            updateDraft: updatedDraft,
            hasChanges: true,
          },
          lastModified: moment().valueOf(),
        })
      },

      removeDraftVoucher: () => {
        const { updatingData } = get()
        if (!updatingData) return

        const updatedDraft = {
          ...updatingData.updateDraft,
          voucher: null,
        }

        set({
          updatingData: {
            ...updatingData,
            updateDraft: updatedDraft,
            hasChanges: true,
          },
          lastModified: moment().valueOf(),
        })
      },

      setDraftType: (type: OrderTypeEnum) => {
        const { updatingData } = get()
        if (!updatingData) return

        const updatedDraft = {
          ...updatingData.updateDraft,
          type,
          // Nếu type là take-out, chỉ remove table, giữ nguyên timeLeftTakeOut
          ...(type === OrderTypeEnum.TAKE_OUT && {
            table: '',
            tableName: '',
          }),
          // Nếu type là at-table, remove timeLeftTakeOut
          ...(type === OrderTypeEnum.AT_TABLE && {
            timeLeftTakeOut: undefined,
          }),
        }

        set({
          updatingData: {
            ...updatingData,
            updateDraft: updatedDraft,
            hasChanges: true,
          },
          lastModified: moment().valueOf(),
        })
      },

      setDraftDeliveryAddress: (address: string) => {
        const { updatingData } = get()
        if (!updatingData) return

        const updatedDraft = {
          ...updatingData.updateDraft,
          deliveryAddress: address,
        }

        set({
          updatingData: {
            ...updatingData,
            updateDraft: updatedDraft,
            hasChanges: true,
          },
          lastModified: moment().valueOf(),
        })
      },
      setDraftDeliveryDistanceDuration: (
        distance: number,
        duration: number,
      ) => {
        const { updatingData } = get()
        if (!updatingData) return
        const updatedDraft = {
          ...updatingData.updateDraft,
          deliveryDistance: distance,
          deliveryDuration: duration,
        }
        set({
          updatingData: {
            ...updatingData,
            updateDraft: updatedDraft,
            hasChanges: true,
          },
          lastModified: moment().valueOf(),
        })
      },
      setDraftDeliveryCoords: (lat: number, lng: number, placeId?: string) => {
        const { updatingData } = get()
        if (!updatingData) return
        const updatedDraft = {
          ...updatingData.updateDraft,
          deliveryLat: lat,
          deliveryLng: lng,
          deliveryPlaceId: placeId,
        }
        set({
          updatingData: {
            ...updatingData,
            updateDraft: updatedDraft,
            hasChanges: true,
          },
          lastModified: moment().valueOf(),
        })
      },
      setDraftDeliveryPlaceId: (placeId: string) => {
        const { updatingData } = get()
        if (!updatingData) return
        const updatedDraft = {
          ...updatingData.updateDraft,
          deliveryPlaceId: placeId,
        }
        set({
          updatingData: {
            ...updatingData,
            updateDraft: {
              ...updatedDraft,
              deliveryPlaceId: placeId,
            },
            hasChanges: true,
          },
          lastModified: moment().valueOf(),
        })
      },
      setDraftDeliveryPhone: (phone: string) => {
        const { updatingData } = get()
        if (!updatingData) return
        const updatedDraft = {
          ...updatingData.updateDraft,
          deliveryPhone: phone,
        }
        set({
          updatingData: {
            ...updatingData,
            updateDraft: updatedDraft,
            hasChanges: true,
          },
          lastModified: moment().valueOf(),
        })
      },
      clearDraftDeliveryInfo: () => {
        const { updatingData } = get()
        if (!updatingData) return
        const updatedDraft = {
          ...updatingData.updateDraft,
          deliveryAddress: '',
          deliveryDistance: 0,
          deliveryDuration: 0,
          deliveryPhone: '',
        }
        set({
          updatingData: {
            ...updatingData,
            updateDraft: updatedDraft,
            hasChanges: true,
          },
          lastModified: moment().valueOf(),
        })
      },

      setDraftDescription: (description: string) => {
        const { updatingData } = get()
        if (!updatingData) return

        const updatedDraft = {
          ...updatingData.updateDraft,
          description,
        }

        set({
          updatingData: {
            ...updatingData,
            updateDraft: updatedDraft,
            hasChanges: true,
          },
          lastModified: moment().valueOf(),
        })
      },

      setDraftApprovalBy: (approvalBy: string) => {
        const { updatingData } = get()
        if (!updatingData) return

        const updatedDraft = {
          ...updatingData.updateDraft,
          approvalBy,
        }

        set({
          updatingData: {
            ...updatingData,
            updateDraft: updatedDraft,
            hasChanges: true,
          },
          lastModified: moment().valueOf(),
        })
      },

      setDraftPaymentMethod: (method: string) => {
        const { updatingData } = get()
        if (!updatingData) return

        const updatedDraft = {
          ...updatingData.updateDraft,
          paymentMethod: method,
        }

        set({
          updatingData: {
            ...updatingData,
            updateDraft: updatedDraft,
            hasChanges: true,
          },
          lastModified: moment().valueOf(),
        })
      },

      resetDraftToOriginal: () => {
        const { updatingData } = get()
        if (!updatingData) return

        const resetDraft: IOrderToUpdate = {
          id: generateOrderId(),
          slug: updatingData.originalOrder.slug,
          productSlug:
            updatingData.originalOrder.orderItems[0]?.variant?.product?.slug || '',
          status: updatingData.originalOrder.status || OrderStatus.PENDING,
          owner: updatingData.originalOrder.owner?.slug || '',
          ownerFullName: updatingData.originalOrder.owner?.firstName || '',
          ownerPhoneNumber: updatingData.originalOrder.owner?.phonenumber || '',
          paymentMethod:
            updatingData.originalOrder.payment?.paymentMethod || PaymentMethod.BANK_TRANSFER,
          type: updatingData.originalOrder.type,
          table: updatingData.originalOrder.table?.slug || '',
          tableName: updatingData.originalOrder.table?.name || '',
          orderItems: updatingData.originalOrder.orderItems.map(
            convertOrderDetailToOrderItem,
          ),
          voucher: updatingData.originalOrder.voucher,
          description: updatingData.originalOrder.description || '',
          approvalBy: updatingData.originalOrder.approvalBy?.slug || '',
        }

        set({
          updatingData: {
            ...updatingData,
            updateDraft: resetDraft,
            hasChanges: false,
          },
          lastModified: moment().valueOf(),
        })
      },

      clearUpdatingData: () => {
        set({
          updatingData: null,
          lastModified: moment().valueOf(),
        })
      },

      // ===================
      // FLOW TRANSITIONS
      // ===================
      transitionToPayment: (orderSlug: string) => {
        get().clearOrderingData()
        get().initializePayment(orderSlug, PaymentMethod.BANK_TRANSFER)
      },

      transitionToUpdating: (originalOrder: IOrder) => {
        get().clearPaymentData()
        get().initializeUpdating(originalOrder)
      },

      transitionBackToOrdering: () => {
        get().clearPaymentData()
        get().clearUpdatingData()
        get().initializeOrdering()
      },

      // ===================
      // UTILITIES
      // ===================
      clearAllData: () => {
        set({
          currentStep: OrderFlowStep.ORDERING,
          orderingData: null,
          paymentData: null,
          updatingData: null,
          lastModified: moment().valueOf(),
        })
      },

      getActiveData: () => {
        const { currentStep, orderingData, paymentData, updatingData } = get()

        switch (currentStep) {
          case OrderFlowStep.ORDERING:
            return orderingData
          case OrderFlowStep.PAYMENT:
            return paymentData
          case OrderFlowStep.UPDATING:
            return updatingData
          default:
            return null
        }
      },

      // ===================
      // COMPATIBILITY METHODS
      // ===================
      getCartItems: () => {
        const { currentStep, orderingData } = get()
        return currentStep === OrderFlowStep.ORDERING ? orderingData : null
      },

      getOrderItems: () => {
        const { currentStep, updatingData } = get()
        return currentStep === OrderFlowStep.UPDATING ? updatingData : null
      },

      clearCart: () => {
        get().clearOrderingData()
      },

      clearStore: () => {
        get().clearAllData()
      },

      addCartItem: (item: ICartItem) => {
        const { orderingData } = get()

        if (!orderingData) {
          get().initializeOrdering()
        }

        const orderItems = convertCartItemToOrderItems(item)
        orderItems.forEach((orderItem) => {
          get().addOrderingItem(orderItem)
        })

        // Update other cart info
        if (item.owner) {
          const { orderingData: updatedOrderingData } = get()
          if (updatedOrderingData) {
            set({
              orderingData: {
                ...updatedOrderingData,
                owner: item.owner,
                ownerFullName: item.ownerFullName || '',
                ownerPhoneNumber: item.ownerPhoneNumber || '',
                ownerRole: item.ownerRole || '',
                type: item.type as OrderTypeEnum,
                table: item.table || '',
                tableName: item.tableName || '',
                voucher: item.voucher || null,
                description: item.description || '',
                approvalBy: item.approvalBy || '',
                paymentMethod: item.paymentMethod || '',
                payment: item.payment,
              },
              lastModified: moment().valueOf(),
            })
          }
        }
      },

      updateCartItemQuantity: (id: string, quantity: number) => {
        get().updateOrderingItemQuantity(id, quantity)
      },

      addNote: (id: string, note: string) => {
        get().addOrderingNote(id, note)
      },

      addCustomerInfo: (owner: IUserInfo) => {
        get().updateOrderingCustomer(owner)
      },

      removeCustomerInfo: () => {
        get().removeOrderingCustomer()
      },

      addTable: (table: ITable) => {
        get().setOrderingTable(table)
      },

      removeTable: () => {
        get().removeOrderingTable()
      },

      addVoucher: (voucher: IVoucher) => {
        get().setOrderingVoucher(voucher)
      },

      removeVoucher: () => {
        get().removeOrderingVoucher()
      },

      addApprovalBy: (approvalBy: string) => {
        get().setOrderingApprovalBy(approvalBy)
      },

      addOrderType: (orderType: OrderTypeEnum) => {
        get().setOrderingType(orderType)
      },

      addOrderNote: (note: string) => {
        get().setOrderingDescription(note)
      },

      setPaymentMethod: (
        method: PaymentMethod | string,
        transactionId?: string,
        qrToken?: string,
      ) => {
        const { currentStep, orderingData, paymentData } = get()

        if (currentStep === OrderFlowStep.ORDERING && orderingData) {
          set({
            orderingData: {
              ...orderingData,
              paymentMethod: method as string,
            },
            lastModified: moment().valueOf(),
          })
        } else if (currentStep === OrderFlowStep.PAYMENT && paymentData) {
          get().updatePaymentMethod(method as PaymentMethod, transactionId, qrToken)
        }
      },

      setQrCode: (qrCode: string) => {
        get().updateQrCode(qrCode)
      },

      setOrderSlug: (slug: string) => {
        const { currentStep, orderingData, paymentData } = get()

        if (currentStep === OrderFlowStep.ORDERING && orderingData) {
          set({
            orderingData: {
              ...orderingData,
              payment: {
                ...orderingData.payment,
                orderSlug: slug,
              } as IOrderPayment,
            },
            lastModified: moment().valueOf(),
          })
        } else if (currentStep === OrderFlowStep.PAYMENT && paymentData) {
          set({
            paymentData: {
              ...paymentData,
              orderSlug: slug,
            },
            lastModified: moment().valueOf(),
          })
        }
      },

      removeCartItem: (itemId: string) => {
        get().removeOrderingItem(itemId)
      },
    }),
    {
      name: 'order-flow-store',
      version: 2,
      migrate: migrateOrderFlowPersistedState,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        currentStep: state.currentStep,
        orderingData: state.orderingData,
        paymentData: state.paymentData,
        updatingData: state.updatingData,
        lastModified: state.lastModified,
      }),
      onRehydrateStorage: () => () => {
        // Không kiểm tra `state`: khi đọc storage lỗi persist gọi callback với
        // state = undefined, cờ sẽ kẹt false và MapAddressSelector không bao giờ
        // khôi phục địa chỉ đã lưu (P1-7).
        queueMicrotask(() => {
          useOrderFlowStore.setState({ isHydrated: true })
        })
      },
    },
  ),
)
