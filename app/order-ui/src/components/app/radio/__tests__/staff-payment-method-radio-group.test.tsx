import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

vi.mock('@/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks')>()),
  useGetUserBalance: () => ({ data: undefined }),
}))

vi.mock('@/components/app/dialog', () => ({
  ScanRFIDCustomerDialog: () => null,
}))

import { Role } from '@/constants'
import { useUserStore } from '@/stores'
import { IUserInfo } from '@/types'
import StaffPaymentMethodRadioGroup from '../staff-payment-method-radio-group'

function renderAs(role: Role) {
  useUserStore.setState({
    userInfo: { slug: 'u1', role: { name: role } } as unknown as IUserInfo,
  })
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <StaffPaymentMethodRadioGroup defaultValue={null} />
    </QueryClientProvider>,
  )
}

describe('StaffPaymentMethodRadioGroup — phương thức theo role', () => {
  beforeEach(() => {
    useUserStore.setState({ userInfo: null } as never)
  })

  it('Waiter chỉ thấy chuyển khoản và xu, không có tiền mặt / thẻ', () => {
    renderAs(Role.WAITER)

    expect(screen.getByText('order.bankTransfer')).toBeInTheDocument()
    expect(screen.getByText('order.point')).toBeInTheDocument()
    expect(screen.queryByText('order.cash')).not.toBeInTheDocument()
    expect(screen.queryByText('order.creditCard')).not.toBeInTheDocument()
  })

  it('Staff vẫn thấy đủ 4 phương thức', () => {
    renderAs(Role.STAFF)

    expect(screen.getByText('order.bankTransfer')).toBeInTheDocument()
    expect(screen.getByText('order.cash')).toBeInTheDocument()
    expect(screen.getByText('order.creditCard')).toBeInTheDocument()
    expect(screen.getByText('order.point')).toBeInTheDocument()
  })
})
