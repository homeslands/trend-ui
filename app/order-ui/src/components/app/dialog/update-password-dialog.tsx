import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { KeyRound } from 'lucide-react'

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui'

import { UpdatePasswordForm } from '@/components/app/form'

/** `trigger`: nút mở tuỳ biến (thay nút mặc định) */
export default function UpdatePasswordDialog({ trigger }: { trigger?: ReactNode } = {}) {
  const { t } = useTranslation(['profile'])
  const [isOpen, setIsOpen] = useState(false)
  const handleSubmit = (isOpen: boolean) => {
    setIsOpen(isOpen)
  }

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild className="flex justify-start w-fit">
        {trigger ? (
          trigger
        ) : (
        <Button variant="outline" className="gap-1 px-2 text-sm" onClick={() => setIsOpen(true)}>
          <KeyRound className="hidden icon sm:block" />
          <span className="text-xs sm:text-sm">{t('profile.updatePassword')}
          </span>
        </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-w-[20rem] rounded-md px-6 sm:max-w-[36rem]">
        <DialogHeader>
          <DialogTitle>{t('profile.updatePassword')}</DialogTitle>
          <DialogDescription>
            {t('profile.updatePasswordDescription')}
          </DialogDescription>
        </DialogHeader>
        <UpdatePasswordForm onSubmit={handleSubmit} />
      </DialogContent>
    </Dialog>
  )
}
