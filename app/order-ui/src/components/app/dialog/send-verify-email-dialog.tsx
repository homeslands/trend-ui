import React, { useEffect, useState, cloneElement, isValidElement, type ReactNode } from 'react'
import { useForm } from 'react-hook-form'
import { useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Loader2, Mail } from 'lucide-react'

import {
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  FormField,
  FormItem,
  FormLabel,
  FormControl,
  FormMessage,
  Form,
  Input,
  DialogDescription,
  OTPInput,
  CountdownTimer,
} from '@/components/ui'

import { IVerifyEmailRequest } from '@/types'
import { useConfirmEmailVerification, useResendEmailVerification, useVerifyEmail } from '@/hooks'
import { showToast } from '@/utils'
import { QUERYKEY } from '@/constants'
import { useAuthStore, useUserStore } from '@/stores'
import { TVerifyEmailSchema, verifyEmailSchema } from '@/schemas'
import { zodResolver } from '@hookform/resolvers/zod'

/** `trigger`: nút mở tuỳ biến (thay nút "Xác thực" mặc định) */
export default function SendVerifyEmailDialog({ onSuccess, trigger }: { onSuccess: () => void; trigger?: ReactNode }) {
  const queryClient = useQueryClient()
  const { token } = useAuthStore()
  const { userInfo, setEmailVerificationStatus, emailVerificationStatus } = useUserStore()
  const { t } = useTranslation(['profile', 'common', 'toast'])
  const [isOpen, setIsOpen] = useState(false)
  const [otpValue, setOtpValue] = useState('')
  const [isVerifyingOtp, setIsVerifyingOtp] = useState(false)
  const { mutate: verifyEmail, isPending: isSendingEmail } = useVerifyEmail()
  const { mutate: confirmEmailVerification, isPending: isConfirmingEmailVerification } = useConfirmEmailVerification()
  const { mutate: resendEmailVerification, isPending: isResendingEmailVerification } = useResendEmailVerification()

  const form = useForm<TVerifyEmailSchema>({
    resolver: zodResolver(verifyEmailSchema),
    defaultValues: {
      accessToken: token,
      email: userInfo?.email || '',
    },
  })

  // Không tự mở khi vào trang dù còn mã đã gửi; khách tự mở lại thì vào thẳng bước nhập mã

  useEffect(() => {
    // Update form values when userInfo changes
    form.reset({
      accessToken: token,
      email: userInfo?.email || '',
    })
  }, [userInfo?.email, token, form])

  const handleOpenDialog = () => {
    setIsOpen(true)
    // Don't reset store - let existing state determine which component to show
    // Only reset local OTP input value if no verification is in progress
    if (!emailVerificationStatus?.expiresAt) {
      setOtpValue('')
    }
  }

  const handleSubmit = (data: IVerifyEmailRequest) => {
    verifyEmail(data, {
      onSuccess: (response) => {
        queryClient.invalidateQueries({
          queryKey: [QUERYKEY.profile],
        })
        // Store the expiration time and slug from response
        setEmailVerificationStatus({
          expiresAt: response.result.expiresAt,
          slug: response.result.slug,
        })
        showToast(t('toast.sendVerifyEmailSuccess', { ns: 'toast' }))
        // Don't close dialog, show OTP input instead
      },
    })
  }

  const handleVerifyOtp = async () => {

    if (otpValue.length !== 6) {
      showToast(t('toast.invalidOtp', { ns: 'toast' }))
      return
    }

    setIsVerifyingOtp(true)

    try {
      // Mock OTP verification - replace with real API call
      confirmEmailVerification(otpValue, {
        onSuccess: () => {
          queryClient.invalidateQueries({
            queryKey: [QUERYKEY.profile],
          })
          showToast(t('profile.verifyEmailSuccessfully'))
          setEmailVerificationStatus(null)
          setIsOpen(false)
          setOtpValue('')
          onSuccess()
        },
      })

    } finally {
      setIsVerifyingOtp(false)
    }
  }

  const handleResendOtp = () => {
    resendEmailVerification(undefined, {
      onSuccess: (response) => {
        setEmailVerificationStatus({
          expiresAt: response.result.expiresAt,
          slug: response.result.slug,
        })
        showToast(t('toast.resendVerifyEmailSuccess', { ns: 'toast' }))
        setOtpValue('')
      },
    })
  }

  const handleCountdownExpired = () => {
    setEmailVerificationStatus(null)
    setOtpValue('')
  }

  const formFields = {
    email: (
      <FormField
        control={form.control}
        name="email"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{t('profile.email')}</FormLabel>
            <FormControl>
              {/* sửa được: đây cũng là lối thêm / đổi email (BE lưu email khi xác thực xong) */}
              <Input {...field} placeholder={t('profile.enterEmail')} />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
    ),
  }

  // Show OTP input if verification has started
  const showOtpInput = emailVerificationStatus?.expiresAt

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild className="flex justify-start w-fit">
        {trigger ? (
          isValidElement<{ onClick?: () => void }>(trigger)
          ? cloneElement(trigger, { onClick: handleOpenDialog })
          : trigger
        ) : (
        <Button className="gap-1 px-2 text-sm" onClick={() => handleOpenDialog()}>
          <span className="text-xs sm:text-sm">{t('profile.verify')}</span>
        </Button>
        )}
      </DialogTrigger>

      <DialogContent className="max-w-[22rem] rounded-md px-6 sm:max-w-[32rem]">
        <DialogHeader>
          <DialogTitle className="pb-4 border-b">
            <div className="flex items-center gap-2 text-primary">
              <Mail className="w-6 h-6" />
              {t('profile.verifyEmail')}
            </div>
          </DialogTitle>
          <DialogDescription>
            {showOtpInput
              ? t('profile.otpDescription')
              : t('profile.verifyEmailDescription')
            }
          </DialogDescription>
        </DialogHeader>

        {showOtpInput ? (
          // OTP Input Section
          <div className="space-y-6">
            <div className="space-y-4">
              <div className="text-center">
                <label className="text-sm font-medium text-gray-700 dark:text-gray-300">
                  {t('profile.otpCode')}
                </label>
              </div>

              <OTPInput
                value={otpValue}
                onChange={setOtpValue}
                length={6}
                className="justify-center"
                allowText={true}
              />

              {emailVerificationStatus?.expiresAt && (
                <CountdownTimer
                  expiresAt={emailVerificationStatus.expiresAt}
                  onExpired={handleCountdownExpired}
                  className="mt-2"
                />
              )}
            </div>

            <Button
              onClick={handleVerifyOtp}
              disabled={isVerifyingOtp || otpValue.length !== 6 || isConfirmingEmailVerification}
              className="w-full"
            >
              {isVerifyingOtp ? <Loader2 className="w-4 h-4 animate-spin" /> : isConfirmingEmailVerification ? <Loader2 className="w-4 h-4 animate-spin" /> : t('profile.verifyOtp')}
            </Button>

            <Button
              variant="outline"
              onClick={handleResendOtp}
              className="w-full"
              disabled={isResendingEmailVerification}
            >
              {isResendingEmailVerification ? <Loader2 className="w-4 h-4 animate-spin" /> : t('profile.resendOtp')}
            </Button>
          </div>
        ) : (
          // Email Input Section
          <Form {...form}>
            <form
              onSubmit={form.handleSubmit(handleSubmit)}
              className="space-y-6"
            >
              <div className="grid grid-cols-1 gap-2">
                {Object.keys(formFields).map((key) => (
                  <React.Fragment key={key}>
                    {formFields[key as keyof typeof formFields]}
                  </React.Fragment>
                ))}
              </div>
              <div className="flex justify-end">
                <Button className="flex justify-end gap-2" type="submit" disabled={isSendingEmail} aria-busy={isSendingEmail}>
                  {isSendingEmail && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />}
                  {t('profile.sendVerifyEmail')}
                </Button>
              </div>
            </form>
          </Form>
        )}
      </DialogContent>
    </Dialog>
  )
}
