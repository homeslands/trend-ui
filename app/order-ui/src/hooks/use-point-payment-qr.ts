import { useMutation, useQuery } from '@tanstack/react-query'

import { getPointPaymentQr, payPointPaymentQr } from '@/api'
import { QUERYKEY } from '@/constants'
import { IPayPointPaymentQrRequest } from '@/types'

/** Lỗi hiện ngay trên trang xem trước (màn lỗi + quét lại), không toast. */
export const useGetPointPaymentQr = (qrData: string, enabled: boolean) => {
  return useQuery({
    queryKey: [...QUERYKEY.pointPaymentQr, qrData],
    queryFn: () => getPointPaymentQr(qrData),
    enabled: enabled && !!qrData,
    retry: false,
    refetchOnWindowFocus: false,
    meta: { ignoreGlobalError: true },
  })
}

export const usePayPointPaymentQr = () => {
  return useMutation({
    mutationFn: (body: IPayPointPaymentQrRequest) => payPointPaymentQr(body),
    meta: { ignoreGlobalError: true },
  })
}
