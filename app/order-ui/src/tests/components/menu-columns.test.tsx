import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, renderHook, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'

import viMenu from '@/locales/vi/menu.json'
import viCommon from '@/locales/vi/common.json'

const translate = (key: string) => {
  for (const src of [viMenu, viCommon] as Record<string, unknown>[]) {
    const v = key
      .split('.')
      .reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], src)
    if (typeof v === 'string') return v
  }
  return key
}
vi.mock('react-i18next', () => {
  const t = (key: string) => translate(key)
  return { useTranslation: () => ({ t, i18n: { language: 'vi' } }) }
})

const updateMenu = vi.fn()
vi.mock('@/hooks', async (orig) => ({
  ...(await orig<typeof import('@/hooks')>()),
  useUpdateMenu: () => ({ mutate: updateMenu }),
  useBranchMenus: () => ({ templates: [], datedMenus: [], isLoading: false }),
}))

import { useMenusColumns } from '@/app/system/menu-management/DataTable/columns'
import { UpdateMenuForm } from '@/components/app/form'
import { useUserStore } from '@/stores'
import type { IMenu, IUserInfo } from '@/types'

const dated = {
  slug: 'm1',
  date: '2026-11-24',
  isTemplate: false,
  dayIndex: null,
  branch: { slug: 'b1', name: 'Q1' },
  menuItems: [],
} as unknown as IMenu

const wrap = (ui: React.ReactNode) =>
  render(
    <MemoryRouter>
      <QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>
    </MemoryRouter>,
  )

describe('useMenusColumns', () => {
  beforeEach(() => {
    useUserStore.setState({
      userInfo: { role: { name: 'MANAGER' } } as unknown as IUserInfo,
    })
  })

  // flexRender coi hàm `cell` là component: mảng cột tạo mới mỗi lần render
  // → ô hành động bị gắn lại → dialog trong menu "…" (Nhân bản, Đổi ngày) nháy mở rồi đóng
  it('giữ nguyên mảng cột giữa các lần render', () => {
    const { result, rerender } = renderHook(() => useMenusColumns())
    const first = result.current
    rerender()
    expect(result.current).toBe(first)
  })
})

describe('UpdateMenuForm (đổi ngày)', () => {
  beforeEach(() => updateMenu.mockReset())

  it('chỉ còn ô ngày: không còn chọn chi nhánh hay công tắc "là mẫu"', () => {
    wrap(<UpdateMenuForm menu={dated} onSubmit={vi.fn()} />)
    expect(screen.queryByText(translate('menu.branchSlug'))).not.toBeInTheDocument()
    expect(screen.queryByRole('switch')).not.toBeInTheDocument()
    expect(screen.getByText(/^Ngày:/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Đổi ngày' })).toBeInTheDocument()
  })
})
