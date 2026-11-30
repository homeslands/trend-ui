import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

import { BottomBarStatic } from '@/app/layouts/client/components/bottom-bar-static'
import viSidebar from '@/locales/vi/sidebar.json'
import enSidebar from '@/locales/en/sidebar.json'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'vi' } }),
}))

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <BottomBarStatic />
    </MemoryRouter>,
  )

describe('BottomBarStatic', () => {
  it('has five tabs including Account', () => {
    renderAt('/')
    expect(screen.getAllByRole('link')).toHaveLength(5)
    expect(screen.getByRole('link', { name: /bottombar\.account/ })).toHaveAttribute('href', '/profile')
  })

  it('Account is active on profile sub pages', () => {
    renderAt('/profile/coin')
    expect(screen.getByRole('link', { name: /bottombar\.account/ })).toHaveAttribute('aria-current', 'page')
  })

  it('sidebar locale has bottombar.account in vi and en', () => {
    expect((viSidebar.bottombar as Record<string, string>).account).toBeTruthy()
    expect((enSidebar.bottombar as Record<string, string>).account).toBeTruthy()
  })
})
