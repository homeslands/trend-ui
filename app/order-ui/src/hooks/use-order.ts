import { keepPreviousData, useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query'
import { isAxiosError } from 'axios'

import {
  addNewOrderItem,
  createOrder,
  createOrderTracking,
  deleteOrder,
  deleteOrderItem,
  exportOrderInvoice,
  exportPaymentQRCode,
  getAllOrders,
  getOrderBySlug,
  getOrderInvoice,
  initiatePayment,
  updateOrderType,
  createOrderWithoutLogin,
  deleteOrderWithoutLogin,
  exportPublicOrderInvoice,
  getAllOrdersPublic,
  getAllOrderWithoutLogin,
  getPublicOrderInvoice,
  initiatePublicPayment,
  updateNoteOrderItem,
  updateOrderItem,
  updateVoucherInOrder,
  getOrderProvisionalBill,
  updatePublicVoucherInOrder,
  getAddressDirection,
  getDistanceAndDuration,
  getAddressByPlaceId,
  getAddressSuggestions,
  callCustomerToGetOrder,
  completeOrder,
  getPrinterEvents,
  reprintFailedInvoicePrinterJobs,
  autoPrintQRPayment,
  autoPrintTemporaryPayment,
} from '@/api'
import {
  ICreateOrderRequest,
  IInitiatePaymentRequest,
  ICreateOrderTrackingRequest,
  IGetOrderInvoiceRequest,
  IOrdersQuery,
  IAddNewOrderItemRequest,
  IUpdateOrderTypeRequest,
  IUpdateOrderItemRequest,
  IUpdateNoteRequest,
  IOrderItemsParam,
  IGetPrinterEventsRequest,
} from '@/types'
import { QUERYKEY } from '@/constants'

export const useOrders = (q: IOrdersQuery) => {
  return useQuery({
    queryKey: ['orders', q],
    queryFn: () => getAllOrders(q),
    placeholderData: keepPreviousData,
    select: (data) => data.result,
  })
}

export const useOrdersPublic = () => {
  return useQuery({
    queryKey: ['orders-public'],
    queryFn: () => getAllOrdersPublic(),
    placeholderData: keepPreviousData,
  })
}

// Hook
/** Thử lại tối đa 3 lần với lỗi mạng / 5xx; lỗi 4xx (vd. không có đơn) không thử lại */
export const retryUnlessClientError = (failureCount: number, error: unknown): boolean => {
  const status = isAxiosError(error) ? error.response?.status : undefined
  if (status !== undefined && status >= 400 && status < 500) return false
  return failureCount < 3
}

export const useOrderBySlug = (
  slug: string | null | undefined,
  options?: { ignoreGlobalError?: boolean; skipRetryOnClientError?: boolean },
) => {
  const isValidSlug = !!slug?.trim()

  return useQuery({
    queryKey: ['order', slug],
    queryFn: () => getOrderBySlug(slug!), // dùng ! vì đã kiểm tra ở trên
    enabled: isValidSlug, // ✅ Chặn không fetch nếu slug không hợp lệ
    placeholderData: keepPreviousData,
    // Trang chi tiết đơn của khách: mã sai thì báo ngay, không quay chờ ~7 giây thử lại
    ...(options?.skipRetryOnClientError ? { retry: retryUnlessClientError } : {}),
    // Màn hình phụ quay ra quầy: một toast lỗi kỹ thuật ở đó là khách đọc, không phải
    // nhân viên. Nó tự truyền cờ này; màn thu ngân thì vẫn muốn thấy lỗi.
    meta: { ignoreGlobalError: options?.ignoreGlobalError ?? false },
  })
}

export const useCallCustomerToGetOrder = () => {
  return useMutation({
    mutationFn: async (slug: string) => {
      return callCustomerToGetOrder(slug)
    },
  })
}

export const useCompleteOrder = () => {
  return useMutation({
    mutationFn: async (slug: string) => {
      return completeOrder(slug)
    },
  })
}

export const useCreateOrder = () => {
  return useMutation({
    mutationFn: async (data: ICreateOrderRequest) => {
      return createOrder(data)
    },
  })
}

export const useInitiatePayment = () => {
  return useMutation({
    mutationFn: async (data: IInitiatePaymentRequest) => {
      return initiatePayment(data)
    },
  })
}

export const useInitiatePublicPayment = () => {
  return useMutation({
    mutationFn: async (data: IInitiatePaymentRequest) => {
      return initiatePublicPayment(data)
    },
  })
}

export const useAutoPrintQRPayment = () => {
  return useMutation({
    mutationFn: async (slug : string) => {
      return autoPrintQRPayment(slug)
    },
  })
}

export const useAutoPrintTemporaryPayment = () => {
  return useMutation({
    mutationFn: async (slug : string) => {
      return autoPrintTemporaryPayment(slug)
    },
  })
}

export const useCreateOrderTracking = () => {
  return useMutation({
    mutationFn: async (data: ICreateOrderTrackingRequest) => {
      return createOrderTracking(data)
    },
  })
}

export const useGetOrderInvoice = (params: IGetOrderInvoiceRequest) => {
  return useQuery({
    queryKey: ['order-invoice', params],
    queryFn: () => getOrderInvoice(params),
    placeholderData: keepPreviousData,
  })
}

export const useGetPublicOrderInvoice = (order: string) => {
  return useQuery({
    queryKey: ['public-order-invoice', order],
    queryFn: () => getPublicOrderInvoice(order),
  })
}

export const useExportOrderInvoice = () => {
  return useMutation({
    mutationFn: async (slug: string) => {
      return exportOrderInvoice(slug)
    },
  })
}

export const useExportPublicOrderInvoice = () => {
  return useMutation({
    mutationFn: async (slug: string) => {
      return exportPublicOrderInvoice(slug)
    },
  })
}

export const useExportPayment = () => {
  return useMutation({
    mutationFn: async (slug: string) => {
      return exportPaymentQRCode(slug)
    },
  })
}

export const useGetOrderProvisionalBill = () => {
  return useMutation({
    mutationFn: async (slug: string) => {
      return getOrderProvisionalBill(slug)
    },
  })
}

//Update order
export const useAddNewOrderItem = () => {
  return useMutation({
    mutationFn: async (data: IAddNewOrderItemRequest) => {
      return addNewOrderItem(data)
    },
  })
}

export const useUpdateOrderItem = () => {
  return useMutation({
    mutationFn: async ({
      slug,
      data,
    }: {
      slug: string
      data: IUpdateOrderItemRequest
    }) => {
      return updateOrderItem(slug, data)
    },
  })
}

export const useUpdateNoteOrderItem = () => {
  return useMutation({
    mutationFn: async ({
      slug,
      data,
    }: {
      slug: string
      data: IUpdateNoteRequest
    }) => {
      return updateNoteOrderItem(slug, data)
    },
  })
}

export const useDeleteOrderItem = () => {
  return useMutation({
    mutationFn: async (slug: string) => {
      return deleteOrderItem(slug)
    },
  })
}

// update voucher
export const useUpdateVoucherInOrder = () => {
  return useMutation({
    mutationFn: async ({
      slug,
      voucher,
      orderItems,
    }: {
      slug: string
      voucher: string | null
      orderItems: IOrderItemsParam[]
    }) => {
      return updateVoucherInOrder(slug, voucher, orderItems)
    },
  })
}

export const useUpdatePublicVoucherInOrder = () => {
  return useMutation({
    mutationFn: async ({
      slug,
      voucher,
      orderItems,
    }: {
      slug: string
      voucher: string | null
      orderItems: IOrderItemsParam[]
    }) => {
      return updatePublicVoucherInOrder(slug, voucher, orderItems)
    },
  })
}

//Update order type
export const useUpdateOrderType = () => {
  return useMutation({
    mutationFn: async ({
      slug,
      params,
    }: {
      slug: string
      params: IUpdateOrderTypeRequest
    }) => {
      return updateOrderType(slug, params)
    },
  })
}

//Delete order
export const useDeleteOrder = () => {
  return useMutation({
    mutationFn: async (slug: string) => {
      return deleteOrder(slug)
    },
  })
}

export const useDeletePublicOrder = () => {
  return useMutation({
    mutationFn: async (slug: string) => {
      return deleteOrderWithoutLogin(slug)
    },
  })
}

// order without login
export const useCreateOrderWithoutLogin = () => {
  return useMutation({
    mutationFn: async (data: ICreateOrderRequest) => {
      return createOrderWithoutLogin(data)
    },
  })
}

export const useGetAllOrderWithoutLogin = () => {
  return useQuery({
    queryKey: ['orders-without-login'],
    queryFn: () => getAllOrderWithoutLogin(),
  })
}

export const useReprintFailedInvoicePrinterJobs = () => {
  return useMutation({
    mutationFn: async (slug: string) => {
      return reprintFailedInvoicePrinterJobs(slug)
    },
  })
}

export const useGetAddressSuggestions = (address: string) => {
  return useQuery({
    queryKey: [QUERYKEY.addressSuggestions, address],
    queryFn: () => getAddressSuggestions(address),
    enabled: !!address,
  })
}

export const useGetAddressByPlaceId = (placeId: string) => {
  return useQuery({
    queryKey: [QUERYKEY.addressByPlaceId, placeId],
    queryFn: () => getAddressByPlaceId(placeId),
    enabled: !!placeId,
  })
}

export const useGetAddressDirection = (
  branch: string,
  lat: number,
  lng: number,
) => {
  return useQuery({
    queryKey: [QUERYKEY.addressDirection, branch, lat, lng],
    queryFn: () => getAddressDirection(branch, lat, lng),
    enabled: !!branch && !!lat && !!lng,
  })
}

export const useGetDistanceAndDuration = (
  branch: string,
  lat: number,
  lng: number,
) => {
  return useQuery({
    queryKey: [QUERYKEY.distanceAndDuration, branch, lat, lng],
    queryFn: () => getDistanceAndDuration(branch, lat, lng),
    enabled: !!branch && !!lat && !!lng,
  })
}

export const useGetPrinterEvents = (params?: IGetPrinterEventsRequest) => {
  // Tách page và size ra khỏi params để dùng cho pagination
  const { page: _, size: __, ...baseParams } = params || {}
  const pageSize = params?.size || 10

  return useInfiniteQuery({
    queryKey: [QUERYKEY.printerEvents, baseParams],
    queryFn: async ({ pageParam = 1 }) => {
      const response = await getPrinterEvents({
        params: {
          ...baseParams,
          page: pageParam as number,
          size: pageSize,
        },
      })

      // Response có cấu trúc: { result: { items: IPrinterEvent[], hasNext, page, ... } }
      return response
    },
    initialPageParam: 1,
    getNextPageParam: (lastPage) => {
      if (lastPage?.result && typeof lastPage.result === 'object' && 'hasNext' in lastPage.result) {
        const paginationResult = lastPage.result as { hasNext: boolean; page: number }
        return paginationResult.hasNext ? paginationResult.page + 1 : undefined
      }
      return undefined
    },
    refetchOnWindowFocus: false,
    refetchOnMount: true,
  })
}
