import { useTranslation } from 'react-i18next'
import { Copy, File } from 'lucide-react'

import {
  Label,
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui'
import { ChoiceCardGroup, IChoiceCardOption } from '@/components/app/radio'
import { IMenu } from '@/types'
import { countMenuProducts } from '@/utils'
import { CloneMenuItemsPreview } from '../clone-menu-items-preview'
import { CloneStepHeading } from './step-heading'

export type CloneMenuContent = 'copy' | 'blank'

interface ICloneMenuItemsStepProps {
  content: CloneMenuContent
  onContentChange: (value: CloneMenuContent) => void
  /** false: role không được chép → chỉ còn "Bắt đầu trống" */
  canCopy: boolean
  /** Chi nhánh chưa có thực đơn nào để chép */
  copyUnavailable: boolean
  sourceSlug?: string
  source?: IMenu
  datedOptions: IMenu[]
  templateOptions: IMenu[]
  onSourceChange: (slug: string) => void
  getMenuLabel: (menu: IMenu) => string
  isLoading: boolean
  disabled?: boolean
}

/** Bước Món: chép từ thực đơn có sẵn (chọn nguồn + xem trước) hoặc bắt đầu trống. */
export function CloneMenuItemsStep({
  content,
  onContentChange,
  canCopy,
  copyUnavailable,
  sourceSlug,
  source,
  datedOptions,
  templateOptions,
  onSourceChange,
  getMenuLabel,
  isLoading,
  disabled = false,
}: ICloneMenuItemsStepProps) {
  const { t } = useTranslation(['menu'])
  const isBlank = content === 'blank'

  const options: IChoiceCardOption<CloneMenuContent>[] = [
    ...(canCopy
      ? [
          {
            value: 'copy' as const,
            icon: <Copy />,
            title: t('menu.cloneContentCopy'),
            description: t('menu.cloneContentCopyDescription'),
            disabled: copyUnavailable,
            disabledReason: t('menu.cloneContentCopyUnavailable'),
          },
        ]
      : []),
    {
      value: 'blank',
      icon: <File />,
      title: t('menu.cloneContentBlank'),
      description: t('menu.cloneContentBlankDescription'),
    },
  ]

  const optionLabel = (m: IMenu) =>
    t('menu.cloneSourceOption', {
      label: getMenuLabel(m),
      count: countMenuProducts(m),
    })

  return (
    <section
      aria-labelledby="clone-menu-step-items"
      className="flex flex-col gap-4"
    >
      <CloneStepHeading
        id="clone-menu-step-items"
        title={t('menu.wizardItemsTitle')}
        description={t('menu.wizardItemsHint')}
      />
      <ChoiceCardGroup
        value={content}
        onChange={onContentChange}
        options={options}
        ariaLabel={t('menu.wizardItemsTitle')}
        disabled={disabled}
      />
      {isBlank ? (
        <p className="rounded-lg border border-dashed p-3 text-[13px] leading-relaxed text-muted-foreground">
          {t('menu.cloneBlankInfo')}
        </p>
      ) : (
        <div className="flex min-w-0 flex-col gap-2.5 rounded-lg border p-3">
          <div className="flex flex-col gap-1.5">
            <Label
              htmlFor="clone-menu-source"
              className="text-xs font-normal text-muted-foreground"
            >
              {t('menu.cloneSource')}
            </Label>
            <Select
              value={sourceSlug ?? ''}
              onValueChange={onSourceChange}
              disabled={isLoading || disabled}
            >
              {/* Mobile: chữ dài cắt bằng "…", mũi tên luôn thấy */}
              <SelectTrigger
                id="clone-menu-source"
                className="gap-2 [&>span]:block [&>span]:min-w-0 [&>span]:truncate [&>svg]:shrink-0"
              >
                <SelectValue placeholder={t('menu.cloneSource')} />
              </SelectTrigger>
              <SelectContent>
                {datedOptions.length > 0 && (
                  <SelectGroup>
                    <SelectLabel>{t('menu.datedMenus')}</SelectLabel>
                    {datedOptions.map((m) => (
                      <SelectItem key={m.slug} value={m.slug}>
                        {optionLabel(m)}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                )}
                {templateOptions.length > 0 && (
                  <SelectGroup>
                    <SelectLabel>{t('menu.templateMenus')}</SelectLabel>
                    {templateOptions.map((m) => (
                      <SelectItem key={m.slug} value={m.slug}>
                        {optionLabel(m)}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                )}
              </SelectContent>
            </Select>
          </div>
          {source && <CloneMenuItemsPreview key={source.slug} menu={source} />}
        </div>
      )}
    </section>
  )
}
