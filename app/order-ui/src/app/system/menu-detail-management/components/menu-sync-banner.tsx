import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Info, X } from 'lucide-react'

import { Button } from '@/components/ui'

interface MenuSyncBannerProps {
  differentCount: number
  onApply: () => void
  /** Giá trị mới → hiện lại thanh sau khi đã bấm ✕ */
  resetKey?: number
}

export function MenuSyncBanner({
  differentCount,
  onApply,
  resetKey,
}: MenuSyncBannerProps) {
  const { t } = useTranslation(['menu'])
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    setDismissed(false)
  }, [resetKey])

  if (differentCount <= 0 || dismissed) return null

  return (
    <div className="flex gap-3 justify-between items-center p-3 mb-4 text-sm rounded-md border border-primary/40 bg-primary/10">
      <div className="flex gap-2 items-center">
        <Info className="w-4 h-4 shrink-0 text-primary" />
        <span>{t('menu.syncBannerText', { count: differentCount })}</span>
      </div>
      <div className="flex gap-2 items-center shrink-0">
        <Button size="sm" onClick={onApply}>
          {t('menu.syncBannerApply')}
        </Button>
        <button
          type="button"
          aria-label={t('menu.syncBannerDismiss')}
          onClick={() => setDismissed(true)}
          className="p-1 rounded hover:bg-primary/20"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  )
}
