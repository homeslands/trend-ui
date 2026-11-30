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
import { useBranchMenus, useCreateMenu } from '@/hooks'
import { createMenuSchema, TCreateMenuSchema } from '@/schemas'
import { SimpleDatePicker } from '@/components/app/picker'
import { ICreateMenuRequest } from '@/types'
import { isMenuDateTaken, showToast, toDateKey } from '@/utils'
import { BranchSelect } from '@/components/app/select'
import { IsTemplateSwitch } from '@/components/app/switch'
import { useUserStore } from '@/stores'
import { zodResolver } from '@hookform/resolvers/zod'
import moment from 'moment'

interface IFormCreateMenuProps {
  onSubmit: (isOpen: boolean) => void
}

export const CreateMenuForm: React.FC<IFormCreateMenuProps> = ({
  onSubmit,
}) => {
  const queryClient = useQueryClient()
  const { t } = useTranslation(['menu'])
  const { userInfo } = useUserStore()
  const { mutate: createMenu } = useCreateMenu()

  const form = useForm<TCreateMenuSchema>({
    resolver: zodResolver(createMenuSchema),
    defaultValues: {
      date: moment().format('YYYY-MM-DD'),
      branchSlug: userInfo?.branch?.slug,
      isTemplate: false,
    },
  })

  const branchSlug = form.watch('branchSlug')
  const isTemplate = form.watch('isTemplate')
  const { templates, datedMenus } = useBranchMenus(branchSlug)
  const menus = useMemo(
    () => [...templates, ...datedMenus],
    [templates, datedMenus],
  )

  const isDateDisabled = (date: Date) =>
    isMenuDateTaken(toDateKey(date), menus, isTemplate)

  const handleSubmit = (data: ICreateMenuRequest) => {
    createMenu(data, {
      onSuccess: () => {
        queryClient.invalidateQueries({
          queryKey: ['menus'],
        })
        onSubmit(false)
        form.reset()
        showToast(t('toast.createMenuSuccess'))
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
    branchSlug: (
      <FormField
        control={form.control}
        name="branchSlug"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{t('menu.branchSlug')}</FormLabel>
            <FormControl>
              <BranchSelect defaultValue={userInfo?.branch?.slug} {...field} />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
    ),
    isTemplate: (
      <FormField
        control={form.control}
        name="isTemplate"
        render={({ field }) => (
          <FormItem>
            <FormControl>
              <IsTemplateSwitch defaultValue={false} {...field} />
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
              {t('menu.create')}
            </Button>
          </div>
        </form>
      </Form>
    </div>
  )
}
