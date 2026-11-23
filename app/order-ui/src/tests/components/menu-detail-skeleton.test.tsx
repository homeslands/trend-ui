import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

import { MenuDetailSkeleton } from '@/app/system/menu-detail-management/components/menu-detail-skeleton'

describe('MenuDetailSkeleton', () => {
  it('is an accessible busy status with the menu detail layout: header card, toolbar, 2 groups of rows', () => {
    render(<MenuDetailSkeleton />)
    const root = screen.getByRole('status', { name: 'common.loading' })
    expect(root).toHaveAttribute('aria-busy', 'true')
    expect(within(root).getByTestId('menu-detail-skeleton-header')).toBeInTheDocument()
    expect(within(root).getByTestId('menu-detail-skeleton-toolbar')).toBeInTheDocument()
    const groups = within(root).getAllByTestId('menu-detail-skeleton-group')
    expect(groups).toHaveLength(2)
    for (const g of groups) {
      expect(within(g).getAllByTestId('menu-detail-skeleton-row').length).toBeGreaterThan(0)
    }
  })
})
