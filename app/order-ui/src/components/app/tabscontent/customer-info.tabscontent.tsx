import { useTranslation } from 'react-i18next'
import moment from 'moment'
import { Check, Lock, Pencil, Trash2 } from 'lucide-react'

import { Button } from '@/components/ui'
import {
  AccountPageHeader,
  AccountSection,
  ErrorState,
  KeyValueList,
  StatusPill,
} from '@/components/app/account'
import {
  DeleteAccountDialog,
  SendVerifyEmailDialog,
  SendVerifyPhoneNumberDialog,
  UpdateCustomerProfileDialog,
  UpdatePasswordDialog,
} from '@/components/app/dialog'
import { DESKTOP_ACCOUNT_QUERY, useMediaQuery, useProfile } from '@/hooks'
import { formatCustomerName } from '@/utils'

const linkClass =
  'rounded text-sm font-semibold text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary'

/** Thông tin cá nhân: xem dạng chữ, một nút "Sửa thông tin"; mật khẩu / xoá tài khoản ở mục Bảo mật */
export function CustomerInfoTabsContent() {
  const { t } = useTranslation(['profile'])
  const isDesktop = useMediaQuery(DESKTOP_ACCOUNT_QUERY)
  const { data, refetch, isLoading, isError } = useProfile()
  const profile = data?.result

  const editDialog = (trigger: React.ReactNode) => (
    <UpdateCustomerProfileDialog userProfile={profile} trigger={trigger} />
  )

  const verification = (verified: boolean | undefined, dialog: React.ReactNode) =>
    verified ? (
      <StatusPill tone="ok">
        <Check className="h-3 w-3" aria-hidden="true" />
        {t('profile.account.info.verified')}
      </StatusPill>
    ) : (
      <>
        <StatusPill tone="danger-solid">{t('profile.account.info.notVerified')}</StatusPill>
        {dialog}
      </>
    )

  const verifyLink = (
    <button type="button" className={linkClass}>
      {t('profile.account.info.verify')}
    </button>
  )

  return (
    <div className="flex flex-col gap-4">
      <AccountPageHeader
        title={t('profile.account.menu.info')}
        description={t('profile.account.info.description')}
        actions={
          isDesktop &&
          editDialog(
            <Button type="button" className="gap-2">
              <Pencil className="h-4 w-4" aria-hidden="true" />
              {t('profile.account.edit')}
            </Button>,
          )
        }
      />

      {isError && !profile ? (
        <AccountSection>
          <ErrorState message={t('profile.account.common.loadError')} onRetry={() => refetch()} />
        </AccountSection>
      ) : (
        <>
          <AccountSection
            title={t('profile.account.info.profile')}
            action={
              !isDesktop &&
              editDialog(
                <Button type="button" variant="ghost" size="sm" className="gap-1.5">
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                  {t('profile.account.edit')}
                </Button>,
              )
            }
          >
            <KeyValueList
              loading={isLoading}
              items={[
                { label: t('profile.account.info.fullName'), value: formatCustomerName(profile) },
                {
                  label: t('profile.dob'),
                  value: profile?.dob ? <span className="tabular-nums">{moment(profile.dob).format('DD/MM/YYYY')}</span> : '',
                  emptyAction: editDialog(
                    <button type="button" className={linkClass}>
                      {t('profile.account.info.addDob')}
                    </button>,
                  ),
                },
                {
                  label: t('profile.address'),
                  value: profile?.address,
                  emptyAction: editDialog(
                    <button type="button" className={linkClass}>
                      {t('profile.account.info.addAddress')}
                    </button>,
                  ),
                },
              ]}
            />
          </AccountSection>

          <AccountSection title={t('profile.account.info.contact')}>
            <KeyValueList
              loading={isLoading}
              items={[
                {
                  label: t('profile.email'),
                  value: profile?.email && (
                    <>
                      <span className="break-all">{profile.email}</span>
                      {verification(
                        profile.isVerifiedEmail,
                        <SendVerifyEmailDialog onSuccess={() => refetch()} trigger={verifyLink} />,
                      )}
                    </>
                  ),
                  // chưa có email: thêm qua bước xác thực email (nơi duy nhất BE nhận email mới)
                  emptyAction: (
                    <SendVerifyEmailDialog
                      onSuccess={() => refetch()}
                      trigger={
                        <button type="button" className={linkClass}>
                          {t('profile.account.info.addEmail')}
                        </button>
                      }
                    />
                  ),
                },
                {
                  label: t('profile.phoneNumber'),
                  value: profile?.phonenumber && (
                    <>
                      <span className="tabular-nums">{profile.phonenumber}</span>
                      {verification(
                        profile.isVerifiedPhonenumber,
                        <SendVerifyPhoneNumberDialog onSuccess={() => refetch()} trigger={verifyLink} />,
                      )}
                    </>
                  ),
                },
              ]}
            />
          </AccountSection>
        </>
      )}

      <AccountSection title={t('profile.account.info.security')}>
        <div>
          <div className="divider-inset flex items-center gap-3 px-4 py-3 [--divider-inset:46px]">
            <Lock className="h-[18px] w-[18px] shrink-0 text-muted-foreground" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <div className="font-medium">{t('profile.account.info.password')}</div>
              <div className="text-sm text-muted-foreground">{t('profile.account.info.passwordHint')}</div>
            </div>
            <UpdatePasswordDialog
              trigger={
                <Button type="button" variant="outline" size="sm">
                  {t('profile.account.info.change')}
                </Button>
              }
            />
          </div>
          <div className="divider-inset flex items-center gap-3 px-4 py-3 [--divider-inset:46px]">
            <Trash2 className="h-[18px] w-[18px] shrink-0 text-destructive" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <div className="font-medium text-destructive">{t('profile.account.info.deleteTitle')}</div>
              <div className="text-sm text-destructive/70">{t('profile.account.info.deleteHint')}</div>
            </div>
            <DeleteAccountDialog
              trigger={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="shrink-0 border-destructive text-destructive hover:bg-destructive/10 hover:text-destructive"
                >
                  {t('profile.account.info.deleteAction')}
                </Button>
              }
            />
          </div>
        </div>
      </AccountSection>
    </div>
  )
}
