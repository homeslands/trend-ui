import { useTranslation } from 'react-i18next'
import { TriangleAlert } from 'lucide-react'

import { Button } from '@/components/ui'
import { IMenu } from '@/types'

import { countMenuProducts, getCloneMenuLabel } from '@/utils/menu-sync'
import { CloneMenuItemsPreview } from '../clone-menu-items-preview'
import type { CloneWizardStepId } from './wizard-steps'

interface ICloneMenuConfirmStepProps {
  type: 'dated' | 'template'
  /** Hôm nay (YYYY-MM-DD, giờ server VN) — để ghi "(hôm nay)" cho nguồn */
  today: string
  // Không có = "Bắt đầu trống"
  copySource?: IMenu
  createLabels: string[]
  overwriteRows: { label: string; from: number; to: number }[]
  showTodayStockWarning: boolean
  canEditItems: boolean
  onEdit: (step: CloneWizardStepId) => void
  /** Đang gửi: khoá các nút "Sửa" */
  disabled?: boolean
}

const rowClass =
  'grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3.5 gap-y-1.5 p-3.5 sm:grid-cols-[96px_minmax(0,1fr)_auto]'
const labelClass =
  'col-start-1 pt-px text-[13px] text-muted-foreground sm:col-auto'
const valueClass =
  'col-span-2 flex min-w-0 flex-col gap-2 sm:col-span-1 sm:col-auto'

/** Bước Xác nhận: tóm tắt loại / món / ngày, mỗi dòng có "Sửa" về bước tương ứng. */
export function CloneMenuConfirmStep({
  type,
  today,
  copySource,
  createLabels,
  overwriteRows,
  showTodayStockWarning,
  canEditItems,
  onEdit,
  disabled = false,
}: ICloneMenuConfirmStepProps) {
  const { t } = useTranslation(['menu', 'common'])
  const count = createLabels.length + overwriteRows.length
  const isDated = type === 'dated'

  const editButton = (step: CloneWizardStepId) => (
    <Button
      type="button"
      variant="link"
      className="col-start-2 row-start-1 h-auto self-start p-0 text-[13px] sm:col-start-auto sm:row-start-auto"
      disabled={disabled}
      onClick={() => onEdit(step)}
    >
      {t('menu.wizardConfirmEdit')}
    </Button>
  )

  return (
    <div className="flex flex-col gap-3">
      <div>
        <h3 tabIndex={-1} className="text-base font-semibold outline-none">
          {t('menu.wizardConfirmTitle')}
        </h3>
        <p className="text-sm text-muted-foreground">
          {t('menu.wizardConfirmHint')}
        </p>
      </div>

      <div className="flex flex-col divide-y rounded-[10px] border">
        <div className={rowClass}>
          <span className={labelClass}>{t('menu.wizardConfirmRowType')}</span>
          <div className={valueClass}>
            <b className="font-semibold">
              {isDated ? t('menu.cloneTypeDated') : t('menu.cloneTypeTemplate')}
            </b>
          </div>
          {editButton('type')}
        </div>

        <div className={rowClass}>
          <span className={labelClass}>{t('menu.wizardConfirmRowItems')}</span>
          <div className={valueClass}>
            {copySource ? (
              <>
                <b className="font-semibold">
                  {t('menu.wizardConfirmCopyFrom', {
                    source: getCloneMenuLabel(copySource, t, today),
                    count: countMenuProducts(copySource),
                  })}
                </b>
                <span className="text-[13px] text-muted-foreground">
                  {t('menu.wizardConfirmCopyNote')}
                </span>
                <CloneMenuItemsPreview
                  key={copySource.slug}
                  menu={copySource}
                  size="sm"
                />
              </>
            ) : (
              <>
                <b className="font-semibold">{t('menu.wizardConfirmBlank')}</b>
                <span className="text-[13px] text-muted-foreground">
                  {t('menu.wizardConfirmBlankNote')}
                </span>
              </>
            )}
          </div>
          {canEditItems && editButton('items')}
        </div>

        <div className={rowClass}>
          <span className={labelClass}>
            {t(
              isDated
                ? 'menu.wizardConfirmRowDates'
                : 'menu.wizardConfirmRowWeekdays',
              { count },
            )}
          </span>
          <div className={valueClass}>
            {createLabels.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-muted-foreground">
                  {t('menu.cloneGroupCreate')} ({createLabels.length})
                </span>
                <ul className="flex flex-wrap gap-1.5">
                  {createLabels.map((label) => (
                    <li
                      key={label}
                      className="rounded-full border bg-muted px-2.5 py-0.5 text-sm"
                    >
                      {label}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {overwriteRows.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-muted-foreground">
                  {t('menu.cloneGroupOverwrite')} ({overwriteRows.length})
                </span>
                <ul className="flex flex-col gap-1 text-sm">
                  {overwriteRows.map((row) => (
                    <li key={row.label}>
                      {t('menu.wizardConfirmOverwriteRow', {
                        date: row.label,
                        from: row.from,
                        to: row.to,
                      })}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {showTodayStockWarning && (
              <p className="flex items-start gap-1.5 text-[13px] text-amber-600">
                <TriangleAlert className="mt-px h-3.5 w-3.5 shrink-0" />
                <span>{t('menu.cloneTodayStockWarning')}</span>
              </p>
            )}
          </div>
          {editButton('dates')}
        </div>
      </div>
    </div>
  )
}
