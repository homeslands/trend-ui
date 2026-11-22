import { useState } from 'react'
import i18next from 'i18next'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'

import viMenu from '@/locales/vi/menu.json'
import enMenu from '@/locales/en/menu.json'
import { ProductImage } from '@/assets/images'
import { publicFileURL } from '@/constants'
import { ChoiceCardGroup, IChoiceCardOption } from '@/components/app/radio'
import { CloneMenuItemsPreview } from '@/components/app/form/clone-menu-items-preview'
import {
  CloneMenuCreateProgress,
  ICloneMenuCreateProgressItem,
} from '@/components/app/form/clone-menu-create-progress'
import { IMenu } from '@/types'
import { formatCurrency } from '@/utils'

// t thật theo file dịch vi để test đọc được như giao diện
const translate = (key: string, opts?: Record<string, unknown>) => {
  const text = key
    .split('.')
    .reduce<unknown>(
      (obj, k) => (obj as Record<string, unknown> | undefined)?.[k],
      viMenu,
    )
  if (typeof text !== 'string') return key
  return text.replace(/\{\{(\w+)\}\}/g, (_, name) => String(opts?.[name] ?? ''))
}

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: translate, i18n: { language: 'vi' } }),
}))

type Kind = 'dated' | 'template' | 'locked'

const options: IChoiceCardOption<Kind>[] = [
  { value: 'dated', icon: <span />, title: 'Theo ngày', description: 'Mô tả 1' },
  { value: 'template', icon: <span />, title: 'Mẫu', description: 'Mô tả 2' },
  {
    value: 'locked',
    icon: <span />,
    title: 'Khoá',
    description: 'Mô tả 3',
    disabled: true,
    disabledReason: 'Không có thực đơn để chép',
  },
]

function StatefulGroup({ onChange }: { onChange: (v: Kind) => void }) {
  const [value, setValue] = useState<Kind>('dated')
  return (
    <ChoiceCardGroup
      value={value}
      ariaLabel="Loại"
      options={options}
      onChange={(v) => {
        setValue(v)
        onChange(v)
      }}
    />
  )
}

describe('ChoiceCardGroup', () => {
  it('renders a radiogroup with aria-checked and roving tabindex', () => {
    render(
      <ChoiceCardGroup
        value="template"
        ariaLabel="Loại"
        options={options}
        onChange={vi.fn()}
      />,
    )
    expect(screen.getByRole('radiogroup', { name: 'Loại' })).toBeInTheDocument()
    const radios = screen.getAllByRole('radio')
    expect(radios).toHaveLength(3)
    expect(radios.map((r) => r.getAttribute('aria-checked'))).toEqual([
      'false',
      'true',
      'false',
    ])
    expect(radios.map((r) => r.getAttribute('tabindex'))).toEqual([
      '-1',
      '0',
      '-1',
    ])
  })

  it('clicking a card calls onChange; a disabled card does not and shows its reason', () => {
    const onChange = vi.fn()
    render(
      <ChoiceCardGroup
        value="dated"
        ariaLabel="Loại"
        options={options}
        onChange={onChange}
      />,
    )
    fireEvent.click(screen.getByRole('radio', { name: /Mẫu/ }))
    expect(onChange).toHaveBeenCalledWith('template')

    onChange.mockClear()
    const locked = screen.getByRole('radio', { name: /Khoá/ })
    expect(locked).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(locked)
    expect(onChange).not.toHaveBeenCalled()
    expect(within(locked).getByText('Không có thực đơn để chép')).toBeInTheDocument()
  })

  it('arrow keys move to the next / previous enabled card and focus it', () => {
    const onChange = vi.fn()
    render(<StatefulGroup onChange={onChange} />)
    const [dated, template] = screen.getAllByRole('radio')

    fireEvent.keyDown(dated, { key: 'ArrowRight' })
    expect(onChange).toHaveBeenLastCalledWith('template')
    expect(template).toHaveAttribute('aria-checked', 'true')
    expect(template).toHaveFocus()

    // thẻ thứ 3 bị khoá → bỏ qua, quay vòng về thẻ đầu
    fireEvent.keyDown(template, { key: 'ArrowDown' })
    expect(onChange).toHaveBeenLastCalledWith('dated')
    expect(dated).toHaveFocus()

    fireEvent.keyDown(dated, { key: 'ArrowLeft' })
    expect(onChange).toHaveBeenLastCalledWith('template')
    fireEvent.keyDown(template, { key: 'ArrowUp' })
    expect(onChange).toHaveBeenLastCalledWith('dated')
  })

  it('Home / End on the card that is already selected only moves focus, no onChange', () => {
    const onChange = vi.fn()
    render(
      <ChoiceCardGroup
        value="dated"
        ariaLabel="Loại"
        options={options}
        onChange={onChange}
      />,
    )
    const [dated, template] = screen.getAllByRole('radio')
    template.focus()
    fireEvent.keyDown(dated, { key: 'Home' })
    expect(onChange).not.toHaveBeenCalled()
    expect(dated).toHaveFocus()

    // End → thẻ bật cuối cùng (thẻ khoá bị bỏ qua) khác giá trị hiện tại → đổi
    fireEvent.keyDown(dated, { key: 'End' })
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('template')
  })
})

const product = (i: number, image: string | null, prices: number[]) => ({
  slug: `p${i}`,
  name: `Món ${i}`,
  image,
  variants: prices.map((price, k) => ({ slug: `v${i}-${k}`, price })),
})

const previewMenu = {
  slug: 'menu-1',
  date: '2026-11-20',
  isTemplate: false,
  menuItems: [
    { slug: 'i1', product: product(1, null, [30000, 25000]) },
    { slug: 'i2', product: product(2, 'p2.png', [40000]) },
    { slug: 'i3', product: product(3, 'p3.png', [15000]) },
    { slug: 'i-null', product: null },
    { slug: 'i4', product: product(4, 'p4.png', [20000]) },
    { slug: 'i5', product: product(5, 'p5.png', [20000]) },
    { slug: 'i6', product: product(6, 'p6.png', [20000]) },
    { slug: 'i7', product: product(7, 'p7.png', [20000]) },
    { slug: 'i8', product: product(8, 'p8.png', [20000]) },
  ],
} as unknown as IMenu

describe('CloneMenuItemsPreview', () => {
  it('shows up to 6 thumbnails, "+N", and the first 3 names (skips null products)', () => {
    render(<CloneMenuItemsPreview menu={previewMenu} />)
    const imgs = screen.getAllByRole('img')
    expect(imgs).toHaveLength(6)
    expect(imgs[0]).toHaveAttribute('src', ProductImage)
    expect(imgs[1]).toHaveAttribute('src', `${publicFileURL}/p2.png`)
    expect(screen.getByText('+2')).toBeInTheDocument()
    expect(screen.getByText('Món 1, Món 2, Món 3…')).toBeInTheDocument()
  })

  it('"Xem tất cả N món" expands the full list with min price, "Thu gọn" collapses', () => {
    render(<CloneMenuItemsPreview menu={previewMenu} />)
    const toggle = screen.getByRole('button', { name: 'Xem tất cả 8 món' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('list')).not.toBeInTheDocument()

    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(toggle).toHaveTextContent('Thu gọn')
    const list = screen.getByRole('list')
    // Không có khung cuộn lồng trong thân dialog: danh sách dài ra, dialog cuộn một lần
    expect(list.className).not.toMatch(/overflow-y-auto|max-h-/)
    const rows = within(list).getAllByRole('listitem')
    expect(rows).toHaveLength(8)
    expect(rows[0]).toHaveTextContent('Món 1')
    expect(rows[0]).toHaveTextContent(formatCurrency(25000))
    expect(rows[1]).toHaveTextContent(formatCurrency(40000))

    fireEvent.click(toggle)
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
  })

  it('size="sm" renders 30px thumbnails and "+N" tile', () => {
    render(<CloneMenuItemsPreview menu={previewMenu} size="sm" />)
    screen.getAllByRole('img').forEach((img) => {
      expect(img.className).toContain('h-[30px]')
      expect(img.className).not.toContain('h-10')
    })
    expect(screen.getByText('+2').className).toContain('h-[30px]')
  })

  it('shows an empty note when the menu has no items', () => {
    render(
      <CloneMenuItemsPreview
        menu={{ ...previewMenu, menuItems: [] } as unknown as IMenu}
      />,
    )
    expect(screen.getByText('Thực đơn này chưa có món')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})

const progressItems: ICloneMenuCreateProgressItem[] = [
  { key: 'd1', label: 'Thứ bảy, 21/11', status: 'done' },
  { key: 'd2', label: 'Chủ nhật, 22/11', status: 'running' },
  { key: 'd3', label: 'Thứ hai, 23/11', status: 'pending' },
]

describe('CloneMenuCreateProgress', () => {
  it('while running shows "Đang tạo x/n thực đơn…", percent and row statuses', () => {
    render(
      <CloneMenuCreateProgress
        items={progressItems}
        done={1}
        total={3}
        running
        failed={0}
      />,
    )
    expect(screen.getByText('Đang tạo 1/3 thực đơn…')).toBeInTheDocument()
    expect(screen.getByText('33%')).toBeInTheDocument()
    expect(screen.getByRole('progressbar')).toBeInTheDocument()
    const statuses = Array.from(
      document.querySelectorAll('[data-status]'),
    ).map((el) => el.getAttribute('data-status'))
    expect(statuses).toEqual(['done', 'running', 'pending'])
    expect(screen.getByText('Chủ nhật, 22/11')).toBeInTheDocument()
  })

  it('after a run with failures shows success ratio and the red failed count', () => {
    render(
      <CloneMenuCreateProgress
        items={[
          { key: 'd1', label: 'Thứ bảy, 21/11', status: 'done' },
          {
            key: 'd2',
            label: 'Chủ nhật, 22/11',
            status: 'failed',
            error: 'Ngày này đã có thực đơn',
          },
          { key: 'd3', label: 'Thứ hai, 23/11', status: 'done' },
          { key: 'd4', label: 'Thứ ba, 24/11', status: 'done' },
        ]}
        done={4}
        total={4}
        running={false}
        failed={1}
      />,
    )
    expect(screen.getByText(/Đã tạo 3\/4 thực đơn/)).toBeInTheDocument()
    const failedPart = screen.getByText('1 lỗi')
    expect(failedPart).toHaveClass('text-destructive')
    expect(screen.getByText('75%')).toBeInTheDocument()
    expect(screen.getByText('Ngày này đã có thực đơn')).toBeInTheDocument()
    // hết chạy: thanh tiến trình đọc kết quả, không còn "Đang tạo"
    expect(screen.getByRole('progressbar')).toHaveAccessibleName(
      'Đã tạo 3/4 thực đơn · 1 lỗi',
    )
  })
})

describe('clone menu English plurals (real i18next)', () => {
  const tFor = async (lng: 'vi' | 'en') => {
    const instance = i18next.createInstance()
    await instance.init({
      lng,
      defaultNS: 'menu',
      resources: { vi: { menu: viMenu }, en: { menu: enMenu } },
      interpolation: { escapeValue: false },
    })
    return instance.t
  }

  it.each([
    ['cloneSubmitCreate', {}, 'Create 1 menu', 'Create 2 menus'],
    ['cloneSubmitDuplicate', {}, 'Duplicate 1 menu', 'Duplicate 2 menus'],
    ['cloneSubmitCreateBlank', {}, 'Create 1 blank menu', 'Create 2 blank menus'],
    ['cloneBlankSuccess', {}, 'Created 1 menu', 'Created 2 menus'],
    ['retryCount', {}, 'Retry 1 menu', 'Retry 2 menus'],
    ['cloneSourceOption', { label: 'Mon' }, 'Mon — 1 item', 'Mon — 2 items'],
    ['cloneWeekdayLocked', {}, 'Has a template (1 item)', 'Has a template (2 items)'],
    ['cloneDuplicateDescription', { source: 'Mon' }, 'From Mon · 1 item', 'From Mon · 2 items'],
    ['cloneItemsPreviewMore', {}, 'and 1 more item', 'and 2 more items'],
  ])('en %s picks _one for count 1', async (key, opts, one, other) => {
    const t = await tFor('en')
    expect(t(`menu.${key}`, { ...opts, count: 1 })).toBe(one)
    expect(t(`menu.${key}`, { ...opts, count: 2 })).toBe(other)
  })

  it('en progress / result lines agree with the total', async () => {
    const t = await tFor('en')
    expect(t('menu.cloneCreateProgress', { done: 0, total: 1, count: 1 })).toBe(
      'Creating 0/1 menu…',
    )
    expect(t('menu.cloneCreateResultDone', { done: 1, total: 1, count: 1 })).toBe(
      'Created 1/1 menu',
    )
    expect(t('menu.cloneCreateResultDone', { done: 2, total: 3, count: 3 })).toBe(
      'Created 2/3 menus',
    )
  })

  it('vi has no plural forms and still resolves the base key', async () => {
    const t = await tFor('vi')
    expect(t('menu.cloneSubmitCreate', { count: 1 })).toBe('Tạo 1 thực đơn')
    expect(t('menu.cloneBlankSuccess', { count: 1 })).toBe('Đã tạo 1 thực đơn')
  })
})

describe('clone menu pieces locale keys', () => {
  const keys = [
    'cloneItemsPreviewShowAll',
    'cloneItemsPreviewCollapse',
    'cloneItemsPreviewEmpty',
    'cloneItemsPreviewMore',
    'cloneCreateProgress',
    'cloneCreateResultDone',
    'cloneCreateResultFailed',
    'cloneCreateStatusRunning',
    'applyStatusPending',
    'applyStatusDone',
    'applyStatusFailed',
  ]
  it.each([
    ['vi', viMenu],
    ['en', enMenu],
  ])('has all keys under "menu" (%s)', (_lang, json) => {
    for (const k of keys) {
      expect((json.menu as unknown as Record<string, string>)[k], k).toBeTruthy()
    }
  })
})
