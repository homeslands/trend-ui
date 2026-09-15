import { useState } from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { formatCurrency } from '@/utils'
import StaffCashTenderedPanel from '../staff-cash-tendered-panel'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

/** Giữ state như payment-page để test gõ phím trên ô nhập có kiểm soát. */
function Harness({
  amountDue,
  initial = null,
  onChange = () => {},
  onSubmit,
}: {
  amountDue: number
  initial?: number | null
  onChange?: (value: number | null) => void
  onSubmit?: () => void
}) {
  const [value, setValue] = useState<number | null>(initial)
  return (
    <StaffCashTenderedPanel
      amountDue={amountDue}
      value={value}
      onChange={(next) => {
        setValue(next)
        onChange(next)
      }}
      onSubmit={onSubmit}
    />
  )
}

describe('StaffCashTenderedPanel', () => {
  it('hiện 4 nút gợi ý và bấm nút thì chọn đúng số tiền', async () => {
    const onChange = vi.fn()
    render(<Harness amountDue={35000} onChange={onChange} />)

    for (const amount of [35000, 50000, 100000, 500000]) {
      expect(screen.getByRole('button', { name: formatCurrency(amount) })).toBeInTheDocument()
    }

    await userEvent.click(screen.getByRole('button', { name: formatCurrency(50000) }))

    expect(onChange).toHaveBeenLastCalledWith(50000)
    expect(screen.getByRole('button', { name: formatCurrency(50000) })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('paymentMethod.cashChange')).toBeInTheDocument()
    expect(screen.getByTestId('cash-tender-result')).toHaveTextContent(formatCurrency(15000))
  })

  it('gõ số tiền thì báo lên số nguyên, không có dấu phân cách', async () => {
    const onChange = vi.fn()
    render(<Harness amountDue={35000} onChange={onChange} />)

    await userEvent.type(screen.getByRole('textbox'), '200000')

    expect(onChange).toHaveBeenLastCalledWith(200000)
    expect(screen.getByTestId('cash-tender-result')).toHaveTextContent(formatCurrency(165000))
  })

  it('đưa thiếu thì hiện còn thiếu và gợi ý sửa', () => {
    render(<Harness amountDue={35000} initial={20000} />)

    expect(screen.getByText('paymentMethod.cashShortage')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('paymentMethod.cashShortageHint')
    expect(screen.getByTestId('cash-tender-result')).toHaveTextContent(formatCurrency(15000))
  })

  it('tiền thừa lớn thì nhắc kiểm tra', () => {
    render(<Harness amountDue={35000} initial={1035000} />)

    expect(screen.getByText('paymentMethod.cashLargeChangeWarning')).toBeInTheDocument()
  })

  it('Enter gọi xác nhận khi đủ tiền, không gọi khi thiếu', async () => {
    const onSubmit = vi.fn()
    const { unmount } = render(<Harness amountDue={35000} initial={50000} onSubmit={onSubmit} />)

    await userEvent.type(screen.getByRole('textbox'), '{Enter}')
    expect(onSubmit).toHaveBeenCalledTimes(1)
    unmount()

    const onSubmitShort = vi.fn()
    render(<Harness amountDue={35000} initial={20000} onSubmit={onSubmitShort} />)
    await userEvent.type(screen.getByRole('textbox'), '{Enter}')
    expect(onSubmitShort).not.toHaveBeenCalled()
  })

  it('nút xoá đưa về chưa nhập', async () => {
    const onChange = vi.fn()
    render(<Harness amountDue={35000} initial={50000} onChange={onChange} />)

    await userEvent.click(screen.getByRole('button', { name: 'paymentMethod.cashClear' }))

    expect(onChange).toHaveBeenLastCalledWith(null)
    expect(screen.queryByRole('button', { name: 'paymentMethod.cashClear' })).not.toBeInTheDocument()
  })

  it('đơn được miễn thu thì không có ô nhập', () => {
    render(<Harness amountDue={0} />)

    expect(screen.getByText('paymentMethod.cashFreeOrder')).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })

  it('tự focus khi ô nhập chỉ xuất hiện sau khi đổi đơn (amountDue từ 0 lên khác 0)', () => {
    const { rerender } = render(<Harness amountDue={0} />)

    rerender(<Harness amountDue={35000} />)

    expect(screen.getByRole('textbox')).toBe(document.activeElement)
  })
})
