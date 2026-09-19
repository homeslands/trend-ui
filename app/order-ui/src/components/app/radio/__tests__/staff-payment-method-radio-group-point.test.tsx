import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { PaymentMethod, PointPaymentType, Role } from '@/constants'
import { useUserStore } from '@/stores'
import { IOrder, IUserInfo } from '@/types'
import StaffPaymentMethodRadioGroup from '../staff-payment-method-radio-group'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

vi.mock('@/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks')>()),
  useGetUserBalance: () => ({ data: { result: { points: 0 } } }),
}))

vi.mock('@/components/app/dialog', () => ({
  ScanRFIDCustomerDialog: ({ isOpen }: { isOpen: boolean }) =>
    isOpen ? <div data-testid="scan-dialog" /> : null,
}))

const order = { slug: 'order-a', subtotal: 44000, owner: { slug: 'owner-a' } } as unknown as IOrder

function renderGroup(props: Partial<Parameters<typeof StaffPaymentMethodRadioGroup>[0]> = {}) {
  const onSubmit = vi.fn()
  render(
    <StaffPaymentMethodRadioGroup
      order={order}
      defaultValue={PaymentMethod.POINT}
      onSubmit={onSubmit}
      {...props}
    />,
  )
  return { onSubmit }
}

describe('StaffPaymentMethodRadioGroup - kiểu trả xu', () => {
  beforeEach(() => {
    useUserStore.setState({ userInfo: { role: { name: Role.STAFF } } as unknown as IUserInfo })
  })

  it('chọn Xu thì hiện 2 lựa chọn con, chưa chọn cái nào', () => {
    renderGroup()

    expect(screen.getByRole('button', { name: 'paymentMethod.pointPaymentTypeSelf' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: 'paymentMethod.pointPaymentTypeQr' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('chọn "Tạo QR" → onSubmit(POINT, undefined, undefined, qr), không mở dialog quét', async () => {
    const { onSubmit } = renderGroup()

    await userEvent.click(screen.getByRole('button', { name: 'paymentMethod.pointPaymentTypeQr' }))

    expect(onSubmit).toHaveBeenLastCalledWith(PaymentMethod.POINT, undefined, undefined, PointPaymentType.QR)
    expect(screen.queryByTestId('scan-dialog')).not.toBeInTheDocument()
  })

  it('chọn "Chủ đơn trả" khi chưa có thẻ/token → mở dialog quét như cũ', async () => {
    const { onSubmit } = renderGroup()

    await userEvent.click(screen.getByRole('button', { name: 'paymentMethod.pointPaymentTypeSelf' }))

    expect(onSubmit).toHaveBeenLastCalledWith(PaymentMethod.POINT, undefined, undefined, PointPaymentType.SELF)
    expect(screen.getByTestId('scan-dialog')).toBeInTheDocument()
  })

  it('kiểu QR đang chọn thì hiện ghi chú QR, ẩn ghi chú thẻ thành viên', () => {
    renderGroup({ pointPaymentType: PointPaymentType.QR })

    expect(screen.getByRole('button', { name: 'paymentMethod.pointPaymentTypeQr' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('paymentMethod.pointQrNote')).toBeInTheDocument()
    expect(screen.queryByText('paymentMethod.pointMethodNote')).not.toBeInTheDocument()
  })

  it('chuyển từ phương thức khác sang Xu, chưa chọn kiểu con → onSubmit(POINT, undefined, undefined, undefined), không mở dialog quét', async () => {
    const { onSubmit } = renderGroup({ defaultValue: PaymentMethod.BANK_TRANSFER })

    await userEvent.click(screen.getByRole('radio', { name: 'paymentMethod.coin' }))

    expect(onSubmit).toHaveBeenLastCalledWith(PaymentMethod.POINT, undefined, undefined, undefined)
    expect(screen.queryByTestId('scan-dialog')).not.toBeInTheDocument()
  })

  it('chuyển từ phương thức khác sang Xu khi kiểu con đang là "Chủ đơn trả" (prop), chưa có thẻ/token → mở dialog quét như cũ', async () => {
    const { onSubmit } = renderGroup({
      defaultValue: PaymentMethod.BANK_TRANSFER,
      pointPaymentType: PointPaymentType.SELF,
    })

    await userEvent.click(screen.getByRole('radio', { name: 'paymentMethod.coin' }))

    expect(onSubmit).toHaveBeenLastCalledWith(PaymentMethod.POINT, undefined, undefined, PointPaymentType.SELF)
    expect(screen.getByTestId('scan-dialog')).toBeInTheDocument()
  })
})
