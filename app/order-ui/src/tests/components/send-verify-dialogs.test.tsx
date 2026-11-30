import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'

import SendVerifyEmailDialog from '@/components/app/dialog/send-verify-email-dialog'
import SendVerifyPhoneNumberDialog from '@/components/app/dialog/send-verify-phone-number-dialog'

// mã đã gửi lúc trước, còn hạn 5 phút
const { pending } = vi.hoisted(() => ({
  pending: { expiresAt: new Date(Date.now() + 5 * 60_000).toISOString(), slug: 'v1' },
}))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'vi' } }),
}))

vi.mock('@/hooks', () => {
  const idle = () => ({ mutate: vi.fn(), isPending: false })
  return {
  useVerifyEmail: idle,
  useConfirmEmailVerification: idle,
  useResendEmailVerification: idle,
  useVerifyPhoneNumber: idle,
  useConfirmPhoneNumberVerification: idle,
  useResendPhoneNumberVerification: idle,
  }
})

vi.mock('@/stores', () => ({
  useAuthStore: () => ({ token: 't' }),
  useUserStore: () => ({
    userInfo: { email: 'a@b.vn', phonenumber: '0901234567' },
    emailVerificationStatus: pending,
    phoneNumberVerificationStatus: pending,
    setEmailVerificationStatus: vi.fn(),
    setPhoneNumberVerificationStatus: vi.fn(),
  }),
}))

const wrap = (ui: ReactNode) => (
  <QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>
)

describe.each([
  ['email', () => <SendVerifyEmailDialog onSuccess={vi.fn()} />],
  ['phone', () => <SendVerifyPhoneNumberDialog onSuccess={vi.fn()} />],
])('verify %s dialog', (_name, make) => {
  it('does not open by itself when a code was sent earlier', () => {
    render(wrap(make()))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('opening it again goes straight to the code step', () => {
    render(wrap(make()))
    fireEvent.click(screen.getByRole('button', { name: 'profile.verify' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByText('profile.otpCode')).toBeInTheDocument()
  })
})
