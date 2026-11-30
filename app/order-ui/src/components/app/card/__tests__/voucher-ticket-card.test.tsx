import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi } from 'vitest'

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))

import { VOUCHER_TYPE } from '@/constants'
import { IVoucher } from '@/types'
import VoucherTicketCard from '../voucher-ticket-card'

const voucher = {
  slug: 'v-1',
  code: 'CHAOBAN',
  title: 'Giảm 10K đơn đầu',
  type: VOUCHER_TYPE.FIXED_VALUE,
  value: 10000,
  minOrderValue: 50000,
  remainingUsage: 5,
  maxUsage: 10,
  endDate: '2099-01-01T00:00:00Z',
  voucherProducts: [
    { product: { slug: 'p-a', name: 'Bạc xỉu' } },
    { product: { slug: 'p-b', name: 'Cà phê sữa' } },
  ],
} as unknown as IVoucher

const base = { voucher, isValid: true, isSelected: false, onCopyCode: vi.fn() }

describe('VoucherTicketCard', () => {
  it('kiểu checkbox: bấm "Chọn" thì báo chọn voucher', async () => {
    const onCheckedChange = vi.fn()
    render(<VoucherTicketCard {...base} selection={{ mode: 'checkbox', checked: false, onCheckedChange }} />)

    await userEvent.click(screen.getByText('voucher.cardSelect'))
    expect(onCheckedChange).toHaveBeenCalledWith(true)
  })

  it('kiểu checkbox: không hợp lệ thì khoá chọn và hiện lý do', () => {
    render(
      <VoucherTicketCard
        {...base}
        isValid={false}
        errorMessage="Chưa đủ giá trị đơn"
        selection={{ mode: 'checkbox', checked: false, onCheckedChange: vi.fn() }}
      />,
    )
    expect(screen.getByRole('checkbox', { name: voucher.title })).toBeDisabled()
    expect(screen.getByText('voucher.cardUnavailable')).toBeInTheDocument()
    expect(screen.getByText('Chưa đủ giá trị đơn')).toBeInTheDocument()
  })

  it('bấm vào thân thẻ cũng chọn được voucher', async () => {
    const onCheckedChange = vi.fn()
    render(<VoucherTicketCard {...base} selection={{ mode: 'checkbox', checked: false, onCheckedChange }} />)

    await userEvent.click(screen.getByText(voucher.title))
    expect(onCheckedChange).toHaveBeenCalledWith(true)
  })

  it('voucher đang áp đã thành không hợp lệ: vẫn bỏ chọn được', async () => {
    const onCheckedChange = vi.fn()
    render(
      <VoucherTicketCard
        {...base}
        isValid={false}
        isSelected
        isCurrentlyApplied
        selection={{ mode: 'checkbox', checked: true, onCheckedChange }}
      />,
    )

    await userEvent.click(screen.getByText(voucher.title))
    expect(onCheckedChange).toHaveBeenCalledWith(false)
  })

  it('điều kiện: món có trong đơn in đậm và lên đầu; nút sao chép mã', async () => {
    const onCopyCode = vi.fn()
    render(
      <VoucherTicketCard
        {...base}
        onCopyCode={onCopyCode}
        cartProductSlugs={new Set(['p-b'])}
        selection={{ mode: 'checkbox', checked: false, onCheckedChange: vi.fn() }}
      />,
    )
    await userEvent.click(screen.getByRole('button', { name: /voucher.condition/ }))
    const inCart = screen.getByText('Cà phê sữa')
    expect(inCart).toHaveClass('font-semibold')
    expect(inCart.compareDocumentPosition(screen.getByText('Bạc xỉu')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    await userEvent.click(screen.getByRole('button', { name: 'voucher.copyCode' }))
    expect(onCopyCode).toHaveBeenCalledWith('CHAOBAN')
  })
})
