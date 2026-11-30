import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'

import viMenu from '@/locales/vi/menu.json'
import viCommon from '@/locales/vi/common.json'
import viProduct from '@/locales/vi/product.json'
import {
  getCloneWizardSteps,
  CloneMenuConfirmStep,
  CloneMenuDatesStep,
} from '@/components/app/form/clone-menu-wizard'
import WizardStepper from '@/components/app/form/create-product-wizard/wizard-stepper'
import { IMenu } from '@/types'

const translate = (key: string, opts?: Record<string, unknown>) => {
  const sources = [viMenu, viCommon, viProduct] as Record<string, unknown>[]
  let text: unknown
  for (const src of sources) {
    text = key
      .split('.')
      .reduce<unknown>(
        (obj, k) => (obj as Record<string, unknown> | undefined)?.[k],
        src,
      )
    if (typeof text === 'string') break
  }
  if (typeof text !== 'string') return key
  return text.replace(/\{\{(\w+)\}\}/g, (_, name) => String(opts?.[name] ?? ''))
}

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: translate, i18n: { language: 'vi' } }),
}))

const source = {
  slug: 'src',
  isTemplate: true,
  dayIndex: 4,
  menuItems: Array.from({ length: 24 }, (_, i) => ({
    slug: `i${i}`,
    product: { slug: `p${i}`, name: `Món ${i}`, image: '', variants: [] },
  })),
} as unknown as IMenu

const baseProps = {
  type: 'dated' as const,
  today: '2026-11-20',
  copySource: source,
  createLabels: ['Hai, 23/11', 'Ba, 25/11'],
  overwriteRows: [{ label: 'Thứ ba, 24/11', from: 20, to: 24 }],
  showTodayStockWarning: false,
  canEditItems: true,
  onEdit: vi.fn(),
}

const datesProps = {
  isTemplate: false,
  isBlank: true,
  maxDates: 31,
  notice: null,
  onDismissNotice: vi.fn(),
  isLoading: false,
  today: '2026-11-20',
  selectedDates: [] as string[],
  isAtMax: false,
  getStatus: () => 'create' as const,
  getBlockedReason: () => '',
  onDatesChange: vi.fn(),
  onQuickPick: vi.fn(),
  onClearDates: vi.fn(),
  templates: [] as IMenu[],
  selectedWeekdays: [] as number[],
  getTargetDate: () => '',
  onToggleWeekday: vi.fn(),
  onOpenTemplate: vi.fn(),
  createItems: [],
  overwriteItems: [],
}

describe('getCloneWizardSteps', () => {
  it('có bước Món khi tạo và chép được', () => {
    expect(getCloneWizardSteps({ canCopy: true, isDuplicate: false })).toEqual([
      'type',
      'items',
      'dates',
      'confirm',
    ])
  })
  it('bỏ bước Món khi không chép được hoặc nhân bản', () => {
    const three = ['type', 'dates', 'confirm']
    expect(getCloneWizardSteps({ canCopy: false, isDuplicate: false })).toEqual(
      three,
    )
    expect(getCloneWizardSteps({ canCopy: true, isDuplicate: true })).toEqual(
      three,
    )
  })
})

describe('WizardStepper jumpLabel', () => {
  it('dùng jumpLabel và không cảnh báo key khi trùng nhãn', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const onJump = vi.fn()
    render(
      <WizardStepper
        steps={['Loại', 'Ngày', 'Ngày', 'Xác nhận']}
        current={3}
        onJump={onJump}
        jumpLabel={(n) => 'Quay về bước ' + n}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Quay về bước Loại' }))
    expect(onJump).toHaveBeenCalledWith(0)
    expect(err).not.toHaveBeenCalled()
    err.mockRestore()
  })
})

describe('CloneMenuConfirmStep', () => {
  it('hiện chép, nhóm tạo mới và dòng thay món', () => {
    render(<CloneMenuConfirmStep {...baseProps} />)
    expect(
      screen.getByText('Chép từ Thực đơn mẫu Thứ sáu · 24 món'),
    ).toBeInTheDocument()
    expect(screen.getByText('Tạo mới (2)')).toBeInTheDocument()
    expect(
      screen.getByText('Thứ ba, 24/11 — đang có 20 món → 24 món'),
    ).toBeInTheDocument()
  })

  it('"Sửa" ở dòng Món gọi onEdit("items")', () => {
    const onEdit = vi.fn()
    render(<CloneMenuConfirmStep {...baseProps} onEdit={onEdit} />)
    const row = screen.getByText('Món').parentElement as HTMLElement
    fireEvent.click(within(row).getByRole('button', { name: 'Sửa' }))
    expect(onEdit).toHaveBeenCalledWith('items')
  })

  it('canEditItems=false không có "Sửa" ở dòng Món', () => {
    render(<CloneMenuConfirmStep {...baseProps} canEditItems={false} />)
    const row = screen.getByText('Món').parentElement as HTMLElement
    expect(within(row).queryByRole('button', { name: 'Sửa' })).toBeNull()
  })

  it('canEditItems=false renders no placeholder span in the grid', () => {
    render(<CloneMenuConfirmStep {...baseProps} canEditItems={false} />)
    const row = screen.getByText('Món').parentElement as HTMLElement
    expect(row.querySelector(':scope > span:empty')).toBeNull()
  })

  it('không có copySource là "Bắt đầu trống"', () => {
    render(<CloneMenuConfirmStep {...baseProps} copySource={undefined} />)
    expect(screen.getByText('Bắt đầu trống')).toBeInTheDocument()
  })

  it('cảnh báo tồn kho hôm nay', () => {
    render(<CloneMenuConfirmStep {...baseProps} showTodayStockWarning />)
    expect(screen.getByText(viMenu.menu.cloneTodayStockWarning)).toBeInTheDocument()
  })
})

describe('CloneMenuDatesStep notice', () => {
  it('describes the heading with the notice text', () => {
    render(
      <CloneMenuDatesStep
        {...datesProps}
        notice="Đã bỏ 2 ngày không hợp lệ"
      />,
    )
    expect(
      screen.getByRole('heading', { name: 'Áp dụng cho những ngày nào?' }),
    ).toHaveAccessibleDescription('Đã bỏ 2 ngày không hợp lệ')
  })
})

describe('en locale', () => {
  it('wizardConfirmCopyFrom có dạng _one', async () => {
    const en = (await import('@/locales/en/menu.json')).default as unknown as {
      menu: Record<string, string>
    }
    expect(en.menu.wizardConfirmCopyFrom_one).toBe(
      'Copy from {{source}} · {{count}} item',
    )
  })
})
