import React, { useMemo } from 'react'
import { useForm } from 'react-hook-form'
import { useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import {
  FormField,
  FormItem,
  FormLabel,
  FormControl,
  FormMessage,
  Form,
  Button,
} from '@/components/ui'
import { updateMenuSchema, TUpdateMenuSchema } from '@/schemas'

import { zodResolver } from '@hookform/resolvers/zod'
import { IUpdateMenuRequest, IMenu } from '@/types'
import { useBranchMenus, useUpdateMenu } from '@/hooks'
import { isMenuDateTaken, showToast, toDateKey } from '@/utils'
import { SimpleDatePicker } from '../picker'

interface IFormUpdateMenuProps {
  menu: IMenu
  onSubmit: (isOpen: boolean) => void
}

export const UpdateMenuForm: React.FC<IFormUpdateMenuProps> = ({
  menu,
  onSubmit,
}) => {
  const queryClient = useQueryClient()
  const { t } = useTranslation(['menu'])
  const { mutate: updateMenu } = useUpdateMenu()
  const form = useForm<TUpdateMenuSchema>({
    resolver: zodResolver(updateMenuSchema),
    defaultValues: {
      slug: menu.slug,
      date: menu.date,
      isTemplate: menu.isTemplate,
      branchSlug: menu.branch.slug,
    },
  })
  // Chỉ đổi ngày: chi nhánh và loại (mẫu / theo ngày) giữ nguyên theo thực đơn
  const branchSlug = menu.branch.slug
  const isTemplate = menu.isTemplate
  const { templates, datedMenus } = useBranchMenus(branchSlug)
  // bỏ chính menu đang sửa để ngày / thứ hiện tại của nó vẫn chọn được
  const otherMenus = useMemo(
    () => [...templates, ...datedMenus].filter((m) => m.slug !== menu.slug),
    [templates, datedMenus, menu.slug],
  )

  const isDateDisabled = (date: Date) =>
    isMenuDateTaken(toDateKey(date), otherMenus, isTemplate)

  const handleSubmit = (data: IUpdateMenuRequest) => {
    updateMenu(data, {
      onSuccess: () => {
        queryClient.invalidateQueries({
          queryKey: ['menus'],
        })
        onSubmit(false)
        form.reset()
        showToast(t('toast.updateMenuSuccess'))
      },
    })
  }

  const formFields = {
    date: (
      <FormField
        control={form.control}
        name="date"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{t('menu.date')}</FormLabel>
            <FormControl>
              <SimpleDatePicker
                value={field.value}
                onChange={(date) => field.onChange(date)}
                disabledDates={isDateDisabled}
              />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
    ),
  }

  return (
    <div className="mt-3">
      <Form {...form}>
        <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-6">
          <div className="grid grid-cols-1 gap-2">
            {Object.keys(formFields).map((key) => (
              <React.Fragment key={key}>
                {formFields[key as keyof typeof formFields]}
              </React.Fragment>
            ))}
          </div>
          <div className="flex justify-end">
            <Button className="flex justify-end" type="submit">
              {t('menu.changeDate')}
            </Button>
          </div>
        </form>
      </Form>
    </div>
  )
}
