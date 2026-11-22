import { describe, it, expect } from 'vitest'

import { IMenu, IMenuItem } from '@/types'
import {
  buildUpcomingDays,
  buildWeekTemplates,
  findTemplateForDate,
  getMenuItemsDelta,
  getTemplateUpcoming,
} from '../menu-week'

const TODAY = '2026-11-20' // Thứ 6 -> dayIndex 4

function item(slug: string, name = slug): IMenuItem {
  return { slug, product: { slug, name } } as unknown as IMenuItem
}
const nullItem = () => ({ slug: 'n', product: null }) as unknown as IMenuItem

function menu(
  slug: string,
  date: string,
  opts: { isTemplate?: boolean; dayIndex?: number; items?: IMenuItem[] } = {},
): IMenu {
  return {
    slug,
    date,
    isTemplate: opts.isTemplate ?? false,
    dayIndex: opts.dayIndex ?? null,
    menuItems: opts.items ?? [],
  } as unknown as IMenu
}

describe('getMenuItemsDelta', () => {
  it('trả món thêm/bỏ theo tên, sắp vi; product null ở other tính là khác', () => {
    const base = [item('a', 'Trà'), item('b', 'Cà phê'), nullItem()]
    const other = [
      item('a', 'Trà'),
      item('c', 'Bánh'),
      item('d', 'Ăn nhẹ'),
      nullItem(),
    ]
    expect(getMenuItemsDelta(base, other)).toEqual({
      added: ['Ăn nhẹ', 'Bánh'],
      removed: ['Cà phê'],
      deletedCount: 1,
      count: 4,
    })
  })
  it('đếm từng món product null ở other (giống diffMenuItems), bỏ qua ở base', () => {
    const other = [item('a'), nullItem(), nullItem()]
    expect(getMenuItemsDelta([item('a')], other)).toEqual({
      added: [],
      removed: [],
      deletedCount: 2,
      count: 2,
    })
    expect(getMenuItemsDelta([item('a'), nullItem()], [item('a')])).toEqual({
      added: [],
      removed: [],
      deletedCount: 0,
      count: 0,
    })
  })
  it('giống nhau -> count 0', () => {
    expect(getMenuItemsDelta([item('a')], [item('a')]).count).toBe(0)
  })
})

describe('buildWeekTemplates', () => {
  it('7 phần tử, mẫu không có món -> itemCount 0', () => {
    const t0 = menu('t0', '2026-11-16', { isTemplate: true, dayIndex: 0 })
    const t4 = menu('t4', '2026-11-20', {
      isTemplate: true,
      items: [item('a'), nullItem()],
    })
    const slots = buildWeekTemplates([t0, t4])
    expect(slots).toHaveLength(7)
    expect(slots.map((s) => s.dayIndex)).toEqual([0, 1, 2, 3, 4, 5, 6])
    expect(slots[0]).toMatchObject({ template: t0, itemCount: 0 })
    expect(slots[1].template).toBeUndefined()
    expect(slots[4]).toMatchObject({ template: t4, itemCount: 1 })
  })
})

describe('findTemplateForDate', () => {
  it('tìm mẫu cùng thứ', () => {
    const t4 = menu('t4', '2026-11-20', { isTemplate: true, dayIndex: 4 })
    expect(findTemplateForDate([t4], '2026-11-27')).toBe(t4)
    expect(findTemplateForDate([t4], '2026-11-21')).toBeUndefined()
  })
})

describe('buildUpcomingDays', () => {
  const t4 = menu('t4', '2026-11-20', {
    isTemplate: true,
    dayIndex: 4,
    items: [item('a'), item('b')],
  })
  const t5 = menu('t5', '2026-11-21', {
    isTemplate: true,
    dayIndex: 5,
    items: [item('a')],
  })

  it('đủ 5 trạng thái', () => {
    const dated = [
      menu('d20', '2026-11-20', { items: [item('a'), item('b')] }), // same
      menu('d21', '2026-11-21', { items: [item('a'), item('x')] }), // diff 2
      menu('d22', '2026-11-22', { items: [item('a'), nullItem()] }), // noTemplate
    ]
    const days = buildUpcomingDays(TODAY, 5, [t4, t5], dated)
    expect(days.map((d) => d.date)).toEqual([
      '2026-11-20',
      '2026-11-21',
      '2026-11-22',
      '2026-11-23',
      '2026-11-24',
    ])
    expect(days.map((d) => d.state)).toEqual([
      'same',
      'diff',
      'noTemplate',
      'missing',
      'missing',
    ])
    expect(days[0]).toMatchObject({
      isToday: true,
      dayIndex: 4,
      itemCount: 2,
      diffCount: 0,
    })
    expect(days[1]).toMatchObject({
      isToday: false,
      itemCount: 2,
      diffCount: 1,
    })
    expect(days[2].itemCount).toBe(1)
    expect(days[2].template).toBeUndefined()
  })

  it('chưa có thực đơn nhưng có mẫu -> pending; 7 ngày sau cùng thứ', () => {
    // ngày của mẫu nằm ngoài khoảng (ngày của chính mẫu -> 'template', xem test dưới)
    const past4 = { ...t4, date: '2026-11-13' } as IMenu
    const days = buildUpcomingDays(TODAY, 8, [past4], [])
    expect(days[0]).toMatchObject({
      state: 'pending',
      template: past4,
      itemCount: 0,
    })
    expect(days[7]).toMatchObject({ date: '2026-11-27', state: 'pending' })
    expect(days[1].state).toBe('missing')
  })

  it('trùng nhiều thực đơn trong ngày -> lấy cái đầu; mẫu không có món', () => {
    const empty = menu('e4', '2026-11-20', { isTemplate: true, dayIndex: 4 })
    const first = menu('first', '2026-11-20')
    const second = menu('second', '2026-11-20', { items: [item('z')] })
    const [d] = buildUpcomingDays(TODAY, 1, [empty], [first, second])
    expect(d.menu).toBe(first)
    expect(d.state).toBe('same')
  })

  it('ngày của chính mẫu (chưa có thực đơn theo ngày) -> template, kể cả hôm nay', () => {
    // mẫu T6 mang ngày 27/11; mẫu T7 mang ngày hôm nay của test thứ hai
    const own4 = menu('own4', '2026-11-27', {
      isTemplate: true,
      dayIndex: 4,
      items: [item('a'), item('b'), nullItem()],
    })
    const days = buildUpcomingDays(TODAY, 8, [own4], [])
    expect(days[0]).toMatchObject({ date: '2026-11-20', state: 'pending' })
    expect(days[7]).toMatchObject({
      date: '2026-11-27',
      state: 'template',
      menu: own4,
      template: own4,
      itemCount: 2,
      diffCount: 0,
    })

    const ownToday = menu('ownToday', '2026-11-20', {
      isTemplate: true,
      dayIndex: 4,
      items: [item('a')],
    })
    const [today] = buildUpcomingDays(TODAY, 1, [ownToday], [])
    expect(today).toMatchObject({
      isToday: true,
      state: 'template',
      menu: ownToday,
      itemCount: 1,
      diffCount: 0,
    })
  })

  it('thực đơn theo ngày có món đã xoá sản phẩm -> diff, không phải same', () => {
    const d20 = menu('d20', '2026-11-20', {
      items: [item('a'), item('b'), nullItem()],
    })
    const [d] = buildUpcomingDays(TODAY, 1, [t4], [d20])
    expect(d).toMatchObject({ state: 'diff', diffCount: 1, itemCount: 2 })
  })

  it('ngày của chính mẫu: mẫu có món đã xoá sản phẩm vẫn là template, diffCount 0', () => {
    const own = menu('own', '2026-11-21', {
      isTemplate: true,
      dayIndex: 5,
      items: [item('a'), nullItem(), nullItem()],
    })
    const days = buildUpcomingDays(TODAY, 2, [own], [])
    expect(days[1]).toMatchObject({
      date: '2026-11-21',
      state: 'template',
      menu: own,
      diffCount: 0,
      itemCount: 1,
    })
  })

  it('có thực đơn theo ngày trùng ngày của mẫu -> thực đơn đó thắng', () => {
    const own = menu('own', '2026-11-20', {
      isTemplate: true,
      dayIndex: 4,
      items: [item('a')],
    })
    const d20 = menu('d20', '2026-11-20', { items: [item('a'), item('b')] })
    const [d] = buildUpcomingDays(TODAY, 1, [own], [d20])
    expect(d).toMatchObject({ state: 'diff', menu: d20, diffCount: 1 })
  })
})

describe('getTemplateUpcoming', () => {
  const t4 = menu('t4', '2026-11-20', {
    isTemplate: true,
    dayIndex: 4,
    items: [item('a')],
  })
  it('limit ngày cùng thứ từ hôm nay (gồm hôm nay)', () => {
    const dated = [
      menu('d20', '2026-11-20', { items: [item('a')] }),
      menu('d4', '2026-12-04', { items: [item('a'), item('b')] }),
    ]
    const res = getTemplateUpcoming(t4, dated, TODAY, 3)
    expect(res.map((r) => r.date)).toEqual([
      '2026-11-20',
      '2026-11-27',
      '2026-12-04',
    ])
    expect(res.map((r) => r.state)).toEqual(['same', 'pending', 'diff'])
    expect(res[2].diffCount).toBe(1)
    expect(res[1].menu).toBeUndefined()
  })
  it('thực đơn theo ngày có món đã xoá sản phẩm -> diff', () => {
    const d20 = menu('d20', '2026-11-20', { items: [item('a'), nullItem()] })
    expect(getTemplateUpcoming(t4, [d20], TODAY, 1)[0]).toMatchObject({
      state: 'diff',
      diffCount: 1,
    })
  })
  it('hôm nay khác thứ -> ngày kế tiếp', () => {
    const res = getTemplateUpcoming(t4, [], '2026-11-21', 2)
    expect(res.map((r) => r.date)).toEqual(['2026-11-27', '2026-12-04'])
  })
  it('ngày của chính mẫu -> template (gồm hôm nay); thực đơn theo ngày trùng ngày thắng', () => {
    const ownToday = menu('own', TODAY, {
      isTemplate: true,
      dayIndex: 4,
      items: [item('a')],
    })
    const res = getTemplateUpcoming(ownToday, [], TODAY, 2)
    expect(res[0]).toMatchObject({
      date: TODAY,
      state: 'template',
      menu: ownToday,
      diffCount: 0,
    })
    expect(res[1]).toMatchObject({ date: '2026-11-27', state: 'pending' })

    const ownLater = menu('own2', '2026-11-27', {
      isTemplate: true,
      dayIndex: 4,
      items: [item('a')],
    })
    expect(getTemplateUpcoming(ownLater, [], TODAY, 2)[1]).toMatchObject({
      date: '2026-11-27',
      state: 'template',
      menu: ownLater,
    })

    const d20 = menu('d20', TODAY, { items: [item('a'), item('b')] })
    expect(getTemplateUpcoming(ownToday, [d20], TODAY, 1)[0]).toMatchObject({
      state: 'diff',
      menu: d20,
      diffCount: 1,
    })
  })
})
