import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'

import { PeriodFilter } from '@/components/app/account'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => {
      const vals = opts ? Object.entries(opts).filter(([k]) => k !== 'ns').map(([, v]) => String(v)) : []
      return vals.length ? `${key}(${vals.join('|')})` : key
    },
    i18n: { language: 'vi' },
  }),
}))
vi.mock('@/hooks', async (o) => ({
  ...(await o<typeof import('@/hooks')>()),
  useMediaQuery: () => false, // một tháng trên lịch
}))

describe('custom period picker', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 26, 10, 0, 0))
  })
  afterEach(() => vi.useRealTimers())

  const open = () => {
    const onChange = vi.fn()
    render(<PeriodFilter period="30d" range={{ fromDate: '2026-10-28', toDate: '2026-11-26' }} onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: /^profile\.account\.period\.label/ }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'profile.account.period.custom' }))
    return { onChange, dialog: screen.getByRole('dialog') }
  }

  it('is one dropdown button showing the current period; presets live in its menu', () => {
    const onChange = vi.fn()
    render(<PeriodFilter period="30d" range={{ fromDate: '2026-10-28', toDate: '2026-11-26' }} onChange={onChange} />)
    // không còn chip thời gian nằm ngoài: chỉ một nút
    expect(screen.queryByRole('button', { name: 'profile.account.period.90d' })).not.toBeInTheDocument()
    const trigger = screen.getByRole('button', { name: 'profile.account.period.label: profile.account.period.30d' })
    fireEvent.click(trigger)
    const menu = screen.getByRole('dialog')
    expect(within(menu).getByRole('button', { name: 'profile.account.period.30d' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(within(menu).getByRole('button', { name: 'profile.account.period.90d' }))
    expect(onChange).toHaveBeenCalledWith('90d', expect.objectContaining({ toDate: '2026-11-26' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('a custom range shows short dates on the button', () => {
    render(<PeriodFilter period="custom" range={{ fromDate: '2026-11-03', toDate: '2026-11-10' }} onChange={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'profile.account.period.label: 03/11 – 10/11' })).toBeInTheDocument()
  })

  it('is one range calendar (no separate from / to pickers) and starts empty', () => {
    const { dialog } = open()
    expect(within(dialog).getByRole('grid')).toBeInTheDocument()
    expect(within(dialog).getByText('profile.account.period.pickStart')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'profile.account.period.apply' })).toBeDisabled()
  })

  it('picking a start and an end applies the custom range', () => {
    const { dialog, onChange } = open()
    fireEvent.click(within(dialog).getByRole('gridcell', { name: '3' }))
    expect(within(dialog).getByRole('button', { name: 'profile.account.period.apply' })).toBeDisabled()
    // ô "Đến" chỉ có chữ ngắn (không xuống dòng); hướng dẫn đầy đủ ở chân khung
    expect(within(dialog).getByText('profile.account.period.pickShort')).toBeInTheDocument()
    expect(within(dialog).getByText('profile.account.period.pickEnd')).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('gridcell', { name: '10' }))
    expect(within(dialog).getByText('profile.account.period.dayCount(8)')).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'profile.account.period.apply' }))
    expect(onChange).toHaveBeenCalledWith('custom', { fromDate: '2026-11-03', toDate: '2026-11-10' })
  })

  it('future days cannot be picked', () => {
    const { dialog } = open()
    expect(within(dialog).getByRole('gridcell', { name: '28' })).toBeDisabled()
  })

  it('cancel closes without changing anything', () => {
    const { dialog, onChange } = open()
    fireEvent.click(within(dialog).getByRole('button', { name: 'profile.account.period.cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
  })
})
