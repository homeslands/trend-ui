import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import viProduct from '@/locales/vi/product.json'
import enProduct from '@/locales/en/product.json'
import type { IProduct } from '@/types'

vi.mock('react-i18next', () => {
  const t = (key: string) => key
  return { useTranslation: () => ({ t, i18n: { language: 'vi' } }) }
})

const { mutateMock } = vi.hoisted(() => ({ mutateMock: vi.fn() }))
vi.mock('@/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks')>()),
  useDeleteProduct: () => ({ mutate: mutateMock }),
}))
vi.mock('@/utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils')>()),
  showToast: vi.fn(),
}))

import { DeleteProductDialog } from '@/components/app/dialog'

const PRODUCT = { slug: 'p1', name: 'Trà vải' } as unknown as IProduct
const vi_ = (viProduct as unknown as { product: Record<string, string> }).product
const en_ = (enProduct as unknown as { product: Record<string, string> }).product

const renderDialog = (props: Partial<React.ComponentProps<typeof DeleteProductDialog>> = {}) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DeleteProductDialog product={PRODUCT} {...props} />
    </QueryClientProvider>,
  )

describe('DeleteProductDialog', () => {
  beforeEach(() => {
    mutateMock.mockReset()
    mutateMock.mockImplementation((_slug: string, opts?: { onSuccess?: () => void }) =>
      opts?.onSuccess?.(),
    )
  })

  it('default trigger "Xóa món" opens a dialog that explains what deleting does', () => {
    renderDialog()
    fireEvent.click(screen.getByRole('button', { name: 'product.delete' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('heading', { name: 'product.delete' })).toBeInTheDocument()
    expect(within(dialog).getByText('product.deleteProductScope')).toBeInTheDocument()
  })

  it('uses a custom trigger and calls onDeleted after a successful delete', () => {
    const onDeleted = vi.fn()
    renderDialog({ trigger: <button type="button">custom-trigger</button>, onDeleted })
    expect(screen.queryByRole('button', { name: 'product.delete' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'custom-trigger' }))
    fireEvent.click(screen.getByRole('button', { name: 'common.confirmDelete' }))
    expect(mutateMock).toHaveBeenCalledWith('p1', expect.anything())
    expect(onDeleted).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('a failed delete does not call onDeleted', () => {
    mutateMock.mockImplementation(() => {})
    const onDeleted = vi.fn()
    renderDialog({ onDeleted })
    fireEvent.click(screen.getByRole('button', { name: 'product.delete' }))
    fireEvent.click(screen.getByRole('button', { name: 'common.confirmDelete' }))
    expect(onDeleted).not.toHaveBeenCalled()
  })

  it('locale: "Xóa món" / "Delete dish" and the scope note in vi + en', () => {
    expect(vi_.delete).toBe('Xóa món')
    expect(en_.delete).toBe('Delete dish')
    expect(vi_.deleteProductScope).toContain('thực đơn mẫu')
    expect(vi_.deleteProductScope).toContain('Gỡ khỏi thực đơn…')
    expect(en_.deleteProductScope).toBeTruthy()
    // Chính tả thống nhất "Xóa" trong file món (vi)
    expect(JSON.stringify(viProduct)).not.toMatch(/[Xx]oá/)
  })
})
