import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

import { createPortal } from 'react-dom'

import { ErrorState, FilterChips, KeyValueList, OrderCard, TransactionRow } from '@/components/app/account'
import ProfilePicture from '@/components/app/avatar/profile-picture'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'vi' } }),
}))

describe('account blocks', () => {
  it('KeyValueList shows "empty" and the empty action for missing values', () => {
    render(
      <KeyValueList
        items={[
          { label: 'Họ và tên', value: 'Minh Anh' },
          { label: 'Địa chỉ', value: '', emptyAction: <button type="button">Thêm địa chỉ</button> },
        ]}
      />,
    )
    expect(screen.getByText('Minh Anh')).toBeInTheDocument()
    expect(screen.getByText('profile.account.common.empty')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Thêm địa chỉ' })).toBeInTheDocument()
  })

  it('FilterChips marks the chosen chip and reports changes', () => {
    const onChange = vi.fn()
    render(
      <FilterChips
        ariaLabel="status"
        value="all"
        onChange={onChange}
        options={[
          { value: 'all', label: 'Tất cả' },
          { value: 'pending', label: 'Chờ thanh toán', count: 2 },
        ]}
      />,
    )
    expect(screen.getByRole('button', { name: 'Tất cả' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: /Chờ thanh toán/ }))
    expect(onChange).toHaveBeenCalledWith('pending')
  })

  it('ErrorState retries', () => {
    const onRetry = vi.fn()
    render(<ErrorState message="Không tải được" onRetry={onRetry} />)
    fireEvent.click(screen.getByRole('button', { name: 'profile.account.common.retry' }))
    expect(onRetry).toHaveBeenCalled()
  })

  it('TransactionRow shows the sign of the amount', () => {
    render(<TransactionRow icon="in" title="Tích điểm" subtitle="24/11" amount="12 điểm" positive />)
    expect(screen.getByText('+12 điểm')).toBeInTheDocument()
    render(<TransactionRow icon="out" title="Dùng điểm" subtitle="25/11" amount="50 điểm" positive={false} />)
    expect(screen.getByText('−50 điểm')).toBeInTheDocument()
  })

  it('avatar edit badge sits outside the picture (does not cover the initials)', () => {
    render(<ProfilePicture height={56} width={56} fallback="UT" onUpload={vi.fn()} />)
    expect(document.querySelector('label[for="profile-picture-upload"]')?.className).toContain('-bottom-1')
  })

  it('OrderCard: clicks inside its actions (incl. an open dialog in a portal) do not open the card', () => {
    const open = vi.fn()
    render(
      <OrderCard
        code="#1"
        statusTone="warn"
        statusLabel="Chờ"
        time="10:00"
        total="10.000"
        itemsSummary="x"
        onClick={open}
        actions={createPortal(<button type="button">Xác nhận huỷ</button>, document.body)}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận huỷ' }))
    expect(open).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('#1'))
    expect(open).toHaveBeenCalledTimes(1)
  })
})
