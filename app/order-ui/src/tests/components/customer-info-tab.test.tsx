import { describe, it, expect, vi, afterEach } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import { CustomerInfoTabsContent } from '@/components/app/tabscontent'
import { UpdateCustomerProfileForm } from '@/components/app/form/update-customer-profile-form'

const { profile, pending, query, refetchProfile } = vi.hoisted(() => ({
  profile: {
    current: {
      firstName: 'Minh Anh', lastName: 'Nguyễn', email: 'a@b.vn', phonenumber: '0901234567',
      isVerifiedEmail: true, isVerifiedPhonenumber: false, dob: '1998-03-14', address: '',
    } as Record<string, unknown>,
  },
  pending: { current: false },
  query: { current: { isLoading: false, isError: false } },
  refetchProfile: vi.fn(),
}))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'vi' } }),
}))

vi.mock('@/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks')>()),
  useMediaQuery: () => true,
  useIsMobile: () => false,
  useProfile: () =>
    query.current.isLoading || query.current.isError
      ? { data: undefined, refetch: refetchProfile, ...query.current }
      : { data: { result: profile.current }, refetch: refetchProfile, ...query.current },
  useUpdateProfile: () => ({ mutate: vi.fn(), isPending: pending.current }),
}))

vi.mock('@/stores', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/stores')>()),
  useUserStore: () => ({ emailVerificationStatus: null, phoneNumberVerificationStatus: null, setUserInfo: vi.fn() }),
}))

// dialog giả: hiện nút mở tuỳ biến được truyền vào
vi.mock('@/components/app/dialog', () => {
  const passTrigger = ({ trigger }: { trigger?: ReactNode }) => <>{trigger}</>
  return {
    SendVerifyEmailDialog: passTrigger,
    SendVerifyPhoneNumberDialog: passTrigger,
    UpdateCustomerProfileDialog: passTrigger,
    UpdatePasswordDialog: passTrigger,
    DeleteAccountDialog: passTrigger,
  }
})

describe('personal info tab', () => {
  afterEach(() => {
    query.current = { isLoading: false, isError: false }
  })

  it('while loading shows placeholders, not "not set"', () => {
    query.current = { isLoading: true, isError: false }
    render(<CustomerInfoTabsContent />)
    expect(screen.queryByText('profile.account.common.empty')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'profile.account.info.addAddress' })).not.toBeInTheDocument()
    expect(document.querySelectorAll('[aria-busy="true"]').length).toBeGreaterThan(0)
  })

  it('load failure shows an error with retry instead of empty values', () => {
    query.current = { isLoading: false, isError: true }
    render(<CustomerInfoTabsContent />)
    expect(screen.queryByText('profile.account.common.empty')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'profile.account.common.retry' }))
    expect(refetchProfile).toHaveBeenCalled()
  })

  it('shows values as text, not locked inputs', () => {
    render(<CustomerInfoTabsContent />)
    expect(document.querySelectorAll('input[disabled], textarea[disabled]')).toHaveLength(0)
    expect(screen.getByText('Minh Anh Nguyễn')).toBeInTheDocument()
    expect(screen.getByText('a@b.vn')).toBeInTheDocument()
  })

  it('empty address shows "not set" with a shortcut to add it', () => {
    render(<CustomerInfoTabsContent />)
    expect(screen.getByText('profile.account.common.empty')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'profile.account.info.addAddress' })).toBeInTheDocument()
  })

  it('shows verification state; unverified phone has a verify link', () => {
    render(<CustomerInfoTabsContent />)
    expect(screen.getByText('profile.account.info.verified')).toBeInTheDocument()
    expect(screen.getByText('profile.account.info.notVerified')).toBeInTheDocument()
    // chưa xác thực: nhãn nền đỏ đặc, chữ trắng
    expect(screen.getByText('profile.account.info.notVerified')).toHaveAttribute('data-tone', 'danger-solid')
    expect(screen.getAllByRole('button', { name: 'profile.account.info.verify' })).toHaveLength(1)
  })

  it('security section has change password and a clearly destructive delete action', () => {
    render(<CustomerInfoTabsContent />)
    expect(screen.getByRole('button', { name: 'profile.account.info.change' })).toBeInTheDocument()
    const del = screen.getByRole('button', { name: 'profile.account.info.deleteAction' })
    expect(del).toHaveClass('border-destructive', 'text-destructive')
    expect(screen.getByText('profile.account.info.deleteTitle')).toHaveClass('text-destructive')
    // mô tả: cùng màu cảnh báo nhưng nhạt hơn
    expect(screen.getByText('profile.account.info.deleteHint')).toHaveClass('text-destructive/70')
  })

  it('desktop header has the edit button', () => {
    render(<CustomerInfoTabsContent />)
    expect(screen.getByRole('button', { name: /profile\.account\.edit/ })).toBeInTheDocument()
  })
})

describe('personal info — missing data', () => {
  it('a customer without email can add one (opens the email verification)', () => {
    const before = profile.current
    profile.current = { ...before, email: '', isVerifiedEmail: false }
    render(<CustomerInfoTabsContent />)
    expect(screen.getByRole('button', { name: 'profile.account.info.addEmail' })).toBeInTheDocument()
    profile.current = before
  })

  it('a missing date of birth has an add shortcut', () => {
    const before = profile.current
    profile.current = { ...before, dob: '' }
    render(<CustomerInfoTabsContent />)
    expect(screen.getByRole('button', { name: 'profile.account.info.addDob' })).toBeInTheDocument()
    profile.current = before
  })
})

describe('update profile form', () => {
  it('save button is disabled and says saving while the request runs', () => {
    pending.current = true
    render(
      <QueryClientProvider client={new QueryClient()}>
        <UpdateCustomerProfileForm userProfile={profile.current as never} onSubmit={vi.fn()} />
      </QueryClientProvider>,
    )
    const save = screen.getByRole('button', { name: /profile\.account\.info\.saving/ })
    expect(save).toBeDisabled()
    pending.current = false
  })
})
