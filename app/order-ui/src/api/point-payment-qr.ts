import { http } from '@/utils'
import { IApiResponse, IPayPointPaymentQrRequest, IPointPaymentQr } from '@/types'

export async function getPointPaymentQr(qrData: string): Promise<IApiResponse<IPointPaymentQr>> {
  const response = await http.get<IApiResponse<IPointPaymentQr>>('/payment/qr/point', {
    params: { qrData },
  })
  return response.data
}

export async function payPointPaymentQr(
  body: IPayPointPaymentQrRequest,
): Promise<IApiResponse<IPointPaymentQr>> {
  const response = await http.post<IApiResponse<IPointPaymentQr>>('/payment/qr/point/pay', body)
  return response.data
}
