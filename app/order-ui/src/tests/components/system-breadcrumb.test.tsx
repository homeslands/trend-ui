import { afterEach, describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

import viRoute from '@/locales/vi/route.json'

const dict = (viRoute as unknown as { route: Record<string, string> }).route
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (k: string) => dict[k.replace('route.', '')] ?? k,
  }),
}))
vi.mock('@/stores', () => ({
  useUserStore: () => ({ userInfo: { role: { name: 'MANAGER' } } }),
}))

import SystemBreadcrumb from '@/components/app/breadcrumb/system-breadcrumb'
import { rememberProductListQuery } from '@/utils'

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <SystemBreadcrumb />
    </MemoryRouter>,
  )

describe('SystemBreadcrumb', () => {
  afterEach(() => sessionStorage.clear())

  it('product detail: parent goes back to the "Sản phẩm" tab of Thực đơn & Sản phẩm', () => {
    renderAt('/system/product/abc123')
    const parent = screen.getByRole('link', {
      name: dict['menu-and-product-management'],
    })
    expect(parent).toHaveAttribute(
      'href',
      '/system/menu-and-product-management?tab=product',
    )
    expect(
      screen.queryByRole('link', { name: dict.product }),
    ).not.toBeInTheDocument()
    expect(screen.getByText(dict.details)).toBeInTheDocument()
  })

  it('product detail: parent keeps the remembered search / filters / sort of the list', () => {
    rememberProductListQuery('productSearch=tra&productFilters=isLimit&productSort=az')
    renderAt('/system/product/abc123')
    expect(
      screen.getByRole('link', { name: dict['menu-and-product-management'] }),
    ).toHaveAttribute(
      'href',
      '/system/menu-and-product-management?tab=product&productSearch=tra&productFilters=isLimit&productSort=az',
    )
  })

  it('menu detail keeps linking to Thực đơn & Sản phẩm (menu tab by default)', () => {
    renderAt('/system/menu-and-product-management/menu-1')
    expect(
      screen.getByRole('link', { name: dict['menu-and-product-management'] }),
    ).toHaveAttribute('href', '/system/menu-and-product-management')
  })

  it('the standalone /system/product page itself is unchanged', () => {
    renderAt('/system/product')
    expect(screen.getByText(dict.product)).toBeInTheDocument()
  })
})
