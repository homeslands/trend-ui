import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'

import TodayMenuPage from '@/app/system/today-menu/page'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

const { authorityState } = vi.hoisted(() => ({ authorityState: vi.fn() }))

vi.mock('@/hooks', () => ({
  useHasAuthorityState: () => authorityState(),
}))

vi.mock('@/stores', () => ({
  useUserStore: () => ({ userInfo: { branch: { slug: 'b1' } } }),
}))

vi.mock('@/app/system/menu-detail-management/components/menu-detail-skeleton', () => ({
  MenuDetailSkeleton: () => <div data-testid="skeleton" />,
}))

vi.mock('@/app/system/menu-detail-management/menu-detail-view', () => ({
  MenuDetailView: () => <div data-testid="menu-detail-view" />,
}))

describe('TodayMenuPage', () => {
  beforeEach(() => authorityState.mockReset())

  it('shows a skeleton, not "no permission", while authorities load', () => {
    authorityState.mockReturnValue({ hasAuthority: false, isLoading: true })
    render(<TodayMenuPage />)
    expect(screen.getByTestId('skeleton')).toBeInTheDocument()
    expect(screen.queryByText('menu.noTodayMenuPermission')).not.toBeInTheDocument()
  })

  it('shows "no permission" once loaded without the authority', () => {
    authorityState.mockReturnValue({ hasAuthority: false, isLoading: false })
    render(<TodayMenuPage />)
    expect(screen.getByText('menu.noTodayMenuPermission')).toBeInTheDocument()
  })

  it('renders today menu when the user has the authority', () => {
    authorityState.mockReturnValue({ hasAuthority: true, isLoading: false })
    render(<TodayMenuPage />)
    expect(screen.getByTestId('menu-detail-view')).toBeInTheDocument()
  })
})
