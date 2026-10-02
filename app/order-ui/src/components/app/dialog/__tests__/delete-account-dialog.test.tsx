import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

const deleteAccount = vi.hoisted(() => vi.fn())
vi.mock('@/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks')>()),
  useDeleteAccount: () => ({ mutate: deleteAccount, isPending: false }),
  useSessionCleanup: () => vi.fn(),
}))

vi.mock('../../form', () => ({
  DeleteAccountForm: () => <div data-testid="delete-account-form" />,
}))

const { default: DeleteAccountDialog } = await import('../delete-account-dialog')

async function openDialog() {
  render(
    <MemoryRouter>
      <DeleteAccountDialog />
    </MemoryRouter>,
  )
  await userEvent.click(screen.getByRole('button', { name: /deleteAccount.title/ }))
}

describe('DeleteAccountDialog — cảnh báo khoá đăng ký lại 30 ngày', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('hiện ngay khi mở hộp thoại', async () => {
    await openDialog()

    expect(screen.getByTestId('delete-account-cooldown')).toBeInTheDocument()
    expect(screen.getByText('profile.deleteAccount.cooldownNotice')).toBeInTheDocument()
  })

  it('vẫn hiện sau khi khối cảnh báo cũ bị thu gọn lúc khách bấm vào ô nhập', async () => {
    await openDialog()

    await userEvent.click(screen.getByPlaceholderText('DELETE'))

    expect(screen.getByTestId('delete-account-cooldown')).toBeInTheDocument()
  })

  it('vẫn hiện ở bước nhập mật khẩu', async () => {
    await openDialog()

    await userEvent.type(screen.getByPlaceholderText('DELETE'), 'DELETE')
    await userEvent.click(screen.getByRole('button', { name: 'profile.deleteAccount.proceed' }))

    expect(screen.getByTestId('delete-account-form')).toBeInTheDocument()
    expect(screen.getByTestId('delete-account-cooldown')).toBeInTheDocument()
  })
})
