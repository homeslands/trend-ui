import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

import { MenuSyncBanner } from '@/app/system/menu-detail-management/components'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts?.count !== undefined ? `${key} ${opts.count}` : key,
  }),
}))

describe('MenuSyncBanner', () => {
  it('shows the count of different menus', () => {
    render(<MenuSyncBanner differentCount={6} onApply={vi.fn()} />)
    expect(screen.getByText(/6/)).toBeTruthy()
  })

  it('calls onApply when clicking apply', () => {
    const onApply = vi.fn()
    render(<MenuSyncBanner differentCount={6} onApply={onApply} />)
    fireEvent.click(screen.getByText('menu.syncBannerApply'))
    expect(onApply).toHaveBeenCalledTimes(1)
  })

  it('hides after dismiss and shows again when resetKey changes', () => {
    const { rerender } = render(
      <MenuSyncBanner differentCount={6} onApply={vi.fn()} resetKey={1} />,
    )
    fireEvent.click(screen.getByLabelText('menu.syncBannerDismiss'))
    expect(screen.queryByText('menu.syncBannerApply')).toBeNull()
    rerender(<MenuSyncBanner differentCount={6} onApply={vi.fn()} resetKey={2} />)
    expect(screen.getByText('menu.syncBannerApply')).toBeTruthy()
  })

  it('renders nothing when differentCount is 0', () => {
    const { container } = render(
      <MenuSyncBanner differentCount={0} onApply={vi.fn()} />,
    )
    expect(container.firstChild).toBeNull()
  })
})
