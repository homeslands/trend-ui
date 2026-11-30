import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import SendVerifyEmailDialog from '@/components/app/dialog/send-verify-email-dialog'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'vi' } }),
}))
vi.mock('@/hooks', () => {
  const idle = () => ({ mutate: vi.fn(), isPending: false })
  return { useVerifyEmail: idle, useConfirmEmailVerification: idle, useResendEmailVerification: idle }
})
vi.mock('@/stores', () => ({
  useAuthStore: () => ({ token: 't' }),
  useUserStore: () => ({ userInfo: { email: '' }, emailVerificationStatus: null, setEmailVerificationStatus: vi.fn() }),
}))

describe('verify email dialog', () => {
  it('the email field can be typed in (it is how a customer adds or changes the email)', () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SendVerifyEmailDialog onSuccess={vi.fn()} />
      </QueryClientProvider>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'profile.verify' }))
    expect(screen.getByPlaceholderText('profile.enterEmail')).not.toHaveAttribute('readonly')
  })
})
