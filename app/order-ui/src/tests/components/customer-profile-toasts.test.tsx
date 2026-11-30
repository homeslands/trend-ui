import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'

import viToast from '@/locales/vi/toast.json'
import enToast from '@/locales/en/toast.json'
import viMenu from '@/locales/vi/menu.json'
import enMenu from '@/locales/en/menu.json'
import viProfile from '@/locales/vi/profile.json'
import enProfile from '@/locales/en/profile.json'
import { UpdateCustomerProfileForm } from '@/components/app/form/update-customer-profile-form'
import { UpdatePasswordForm } from '@/components/app/form/update-password-form'
import { showToast } from '@/utils'

// t ghi lại namespace để test kiểm được khoá toast đọc từ file toast
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { ns?: string }) =>
      opts?.ns ? `${opts.ns}:${key}` : key,
    i18n: { language: 'vi' },
  }),
}))

vi.mock('@/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks')>()),
  // gọi thành công ngay
  useUpdateProfile: () => ({
    mutate: (_: unknown, o?: { onSuccess?: () => void }) => o?.onSuccess?.(),
  }),
  useUpdatePassword: () => ({
    mutate: (_: unknown, o?: { onSuccess?: () => void }) => o?.onSuccess?.(),
  }),
}))

vi.mock('@/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api')>()),
  getProfile: () => Promise.resolve({ result: {} }),
}))

vi.mock('@/utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils')>()),
  showToast: vi.fn(),
}))

// bỏ qua kiểm tra dữ liệu form: test chỉ quan tâm thông báo khi lưu xong
vi.mock('@hookform/resolvers/zod', () => ({
  zodResolver: () => async (values: unknown) => ({ values, errors: {} }),
}))

const wrap = (ui: ReactNode) => (
  <QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>
)

describe('profile forms toast from the toast namespace', () => {
  beforeEach(() => {
    vi.mocked(showToast).mockReset()
  })

  it('update profile form toasts from the toast namespace', async () => {
    render(
      wrap(
        <UpdateCustomerProfileForm
          userProfile={{ firstName: 'Minh', lastName: 'Anh' } as never}
          onSubmit={vi.fn()}
        />,
      ),
    )
    fireEvent.click(screen.getByRole('button', { name: 'profile.update' }))
    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith('toast:toast.updateProfileSuccess'),
    )
  })

  it('update password form toasts from the toast namespace', async () => {
    const { container } = render(wrap(<UpdatePasswordForm onSubmit={vi.fn()} />))
    container.querySelectorAll('input').forEach((input) =>
      fireEvent.change(input, { target: { value: 'Abc@12345' } }),
    )
    const submit = container.querySelector('button[type="submit"]') as HTMLButtonElement
    await waitFor(() => expect(submit).toBeEnabled())
    fireEvent.click(submit)
    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith('toast:toast.updatePasswordSuccess'),
    )
  })
})

describe('profile locale keys', () => {
  it.each([
    ['vi', viToast, viMenu, viProfile],
    ['en', enToast, enMenu, enProfile],
  ])('new keys exist (%s)', (_lang, toast, menu, profile) => {
    const tk = toast.toast as Record<string, string>
    expect(tk.invalidOtp, 'toast.invalidOtp').toBeTruthy()
    expect(tk.uploadProfilePictureSuccess, 'toast.uploadProfilePictureSuccess').toBeTruthy()
    expect((menu.order as Record<string, string>).selectStatus, 'order.selectStatus').toBeTruthy()
    expect((profile.profile as Record<string, unknown>).tryAgain, 'profile.tryAgain').toBeTruthy()
  })
})
