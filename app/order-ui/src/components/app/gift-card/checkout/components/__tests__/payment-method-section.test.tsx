import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

import { Role } from '@/constants'
import PaymentMethodSection from '../payment-method-section'

describe('PaymentMethodSection (bán gift card)', () => {
  it('Waiter không thấy tiền mặt (BE chặn)', () => {
    render(<PaymentMethodSection role={Role.WAITER} />)
    expect(screen.getByText('paymentMethod.bankTransfer')).toBeInTheDocument()
    expect(screen.queryByText('paymentMethod.cash')).not.toBeInTheDocument()
  })

  it('Staff vẫn thấy tiền mặt', () => {
    render(<PaymentMethodSection role={Role.STAFF} />)
    expect(screen.getByText('paymentMethod.cash')).toBeInTheDocument()
  })

  it('khách không thấy tiền mặt (như cũ)', () => {
    render(<PaymentMethodSection role={Role.CUSTOMER} />)
    expect(screen.queryByText('paymentMethod.cash')).not.toBeInTheDocument()
  })
})
