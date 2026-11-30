import { describe, it, expect, vi } from 'vitest'
import { AxiosError } from 'axios'

import { IMenu, IMenuItem, IProduct } from '@/types'
import {
  getMenuSessionChanges,
  getProductMenuTargets,
  isEmptyMenuDeltaPlan,
  planMenuDelta,
  runMenuDeltaPlan,
  MenuDeltaChange,
  MenuDeltaPlan,
} from '../menu-delta'

const product = (slug: string, isLimit = true): IProduct =>
  ({ slug, name: `N-${slug}`, isLimit }) as unknown as IProduct

const item = (
  slug: string,
  p: IProduct,
  defaultStock: number | null = 10,
  extra: Partial<IMenuItem> = {},
): IMenuItem =>
  ({
    slug,
    product: p,
    defaultStock,
    currentStock: defaultStock,
    isLocked: false,
    ...extra,
  }) as unknown as IMenuItem

const menu = (slug: string, items: IMenuItem[], extra: Partial<IMenu> = {}) =>
  ({ slug, menuItems: items, ...extra }) as unknown as IMenu

describe('getMenuSessionChanges', () => {
  const a = product('a')
  const b = product('b')
  const c = product('c')
  const u = product('u', false)

  it('orders add, remove, stock and ignores lock / unlimited stock', () => {
    const snapshot = [
      item('1', a, 10),
      item('2', b, 10),
      item('3', u, 0),
      item('4', c, 5),
    ]
    const current = [
      item('1', a, 30),
      item('3', u, 99),
      item('4', c, 5, { isLocked: true }),
      item('5', product('d'), 7),
    ]
    const changes = getMenuSessionChanges(snapshot, current)
    expect(changes.map((x) => x.id)).toEqual(['add:d', 'remove:b', 'stock:a'])
    expect(changes[2]).toMatchObject({ from: 10, to: 30 })
  })

  it('treats null stock as 0', () => {
    const changes = getMenuSessionChanges(
      [item('1', a, null)],
      [item('1', a, 0)],
    )
    expect(changes).toEqual([])
  })
})

describe('planMenuDelta', () => {
  const a = product('a')
  const b = product('b')
  const d = product('d', false)
  const changes: MenuDeltaChange[] = [
    {
      id: 'add:d',
      type: 'add',
      product: d,
      isLimit: false,
      defaultStock: null,
    },
    { id: 'add:b', type: 'add', product: b, isLimit: true, defaultStock: 20 },
    { id: 'remove:x', type: 'remove', product: product('x') },
    { id: 'stock:a', type: 'stock', product: a, from: 30, to: 40 },
  ]

  it('adds only missing, removes only present, updates stock', () => {
    const target = menu('m', [
      item('i-a', a, 30, { currentStock: 5 }),
      item('i-x', product('x'), 3),
    ])
    const plan = planMenuDelta(target, changes)
    expect(plan.add).toEqual([
      {
        menuSlug: 'm',
        productSlug: 'd',
        productName: 'N-d',
        isLimit: false,
        defaultStock: 0,
      },
      {
        menuSlug: 'm',
        productSlug: 'b',
        productName: 'N-b',
        isLimit: true,
        defaultStock: 20,
      },
    ])
    expect(plan.remove).toEqual([{ menuItemSlug: 'i-x', productName: 'N-x' }])
    expect(plan.stock).toHaveLength(1)
    expect(plan.stock[0].to).toBe(40)
    expect(plan.skippedStock).toEqual([])
  })

  it('skips when target already has product / lacks it', () => {
    const target = menu('m', [item('i-b', b, 20), item('i-d', d, 0)])
    const plan = planMenuDelta(target, changes)
    expect(plan.add).toEqual([])
    expect(plan.remove).toEqual([])
    expect(plan.stock).toEqual([])
  })

  it('skips stock when target currentStock > to (45 vs 40)', () => {
    const target = menu('m', [item('i-a', a, 30, { currentStock: 45 })])
    const plan = planMenuDelta(target, changes)
    expect(plan.stock).toEqual([])
    expect(plan.skippedStock).toEqual([
      { productName: 'N-a', current: 45, to: 40 },
    ])
    expect(plan.add).toHaveLength(2)
  })

  it('skips stock when target item not limited or default equal', () => {
    const t1 = menu('m', [item('i-a', product('a', false), 30)])
    expect(planMenuDelta(t1, changes).stock).toEqual([])
    const t2 = menu('m', [item('i-a', a, 40)])
    expect(planMenuDelta(t2, changes).stock).toEqual([])
  })
})

describe('menu items whose product is null (deleted product)', () => {
  const a = product('a')
  const b = product('b')
  const gone = (slug: string) =>
    ({
      slug,
      product: null,
      defaultStock: null,
      currentStock: null,
      isLocked: false,
    }) as unknown as IMenuItem

  it('getMenuSessionChanges ignores them on both sides', () => {
    expect(
      getMenuSessionChanges(
        [item('1', a, 10), gone('g1')],
        [item('1', a, 20), gone('g2'), item('2', b, 5)],
      ).map((c) => c.id),
    ).toEqual(['add:b', 'stock:a'])
    expect(getMenuSessionChanges([gone('g1')], [])).toEqual([])
    expect(getMenuSessionChanges([], [gone('g1')])).toEqual([])
  })

  it('planMenuDelta leaves them untouched in the target', () => {
    const target = menu('m', [gone('g1'), item('i-a', a, 30)])
    const plan = planMenuDelta(target, [
      { id: 'add:b', type: 'add', product: b, isLimit: true, defaultStock: 3 },
      { id: 'remove:a', type: 'remove', product: a },
    ])
    expect(plan.add.map((x) => x.productSlug)).toEqual(['b'])
    expect(plan.remove).toEqual([{ menuItemSlug: 'i-a', productName: 'N-a' }])
    expect(plan.stock).toEqual([])
  })

  it('a plan built from a target with them runs without touching them', async () => {
    const target = menu('m', [gone('g1'), item('i-a', a, 30)])
    const plan = planMenuDelta(target, [
      { id: 'stock:a', type: 'stock', product: a, from: 30, to: 40 },
    ])
    const api = {
      addItems: vi.fn().mockResolvedValue(undefined),
      removeItems: vi.fn().mockResolvedValue(undefined),
      updateItem: vi.fn().mockResolvedValue(undefined),
    }
    expect(await runMenuDeltaPlan('m', plan, api)).toEqual({ ok: true })
    expect(api.removeItems).not.toHaveBeenCalled()
    expect(api.updateItem.mock.calls.map((c) => c[0].slug)).toEqual(['i-a'])
  })

  it('getProductMenuTargets skips them', () => {
    const m = menu('m', [gone('g1'), item('i-a', a)], {
      isTemplate: true,
      dayIndex: 0,
    })
    expect(
      getProductMenuTargets('a', [m], '2026-11-22')[0].menuItem?.slug,
    ).toBe('i-a')
  })
})

describe('isEmptyMenuDeltaPlan', () => {
  const empty: MenuDeltaPlan = {
    add: [],
    remove: [],
    stock: [],
    skippedStock: [],
  }
  it('is empty with only skippedStock', () => {
    expect(isEmptyMenuDeltaPlan(empty)).toBe(true)
    expect(
      isEmptyMenuDeltaPlan({
        ...empty,
        skippedStock: [{ productName: 'a', current: 5, to: 1 }],
      }),
    ).toBe(true)
    expect(
      isEmptyMenuDeltaPlan({
        ...empty,
        remove: [{ menuItemSlug: 'i', productName: 'a' }],
      }),
    ).toBe(false)
  })
})

const axiosErr = (statusCode: unknown, message: unknown) =>
  new AxiosError(
    'Request failed with status code 500',
    '500',
    undefined,
    undefined,
    {
      status: 500,
      data: { statusCode, message },
    } as never,
  )

describe('runMenuDeltaPlan', () => {
  const a = product('a')
  const plan: MenuDeltaPlan = {
    add: [{ menuSlug: 'm', productSlug: 'b', defaultStock: 1 }],
    remove: [
      { menuItemSlug: 'r1', productName: 'R1' },
      { menuItemSlug: 'r2', productName: 'R2' },
    ],
    stock: [{ menuItem: item('i-a', a, 30, { isLocked: true }), to: 40 }],
    skippedStock: [],
  }
  const mkApi = () => ({
    addItems: vi.fn().mockResolvedValue(undefined),
    removeItems: vi.fn().mockResolvedValue(undefined),
    updateItem: vi.fn().mockResolvedValue(undefined),
  })

  it('runs add, remove, update in order', async () => {
    const api = mkApi()
    const res = await runMenuDeltaPlan('m', plan, api)
    expect(res).toEqual({ ok: true })
    expect(api.addItems).toHaveBeenCalledTimes(1)
    // gỡ nhiều món của thực đơn trong một request
    expect(api.removeItems.mock.calls).toEqual([['m', ['r1', 'r2']]])
    expect(api.updateItem).toHaveBeenCalledWith({
      slug: 'i-a',
      menuSlug: 'm',
      productSlug: 'a',
      productName: 'N-a',
      defaultStock: 40,
      isLocked: true,
      isResetCurrentStock: false,
    })
  })

  it('does not call addItems when add is empty', async () => {
    const api = mkApi()
    await runMenuDeltaPlan('m', { ...plan, add: [] }, api)
    expect(api.addItems).not.toHaveBeenCalled()
  })

  it('does not call removeItems when remove is empty', async () => {
    const api = mkApi()
    await runMenuDeltaPlan('m', { ...plan, remove: [] }, api)
    expect(api.removeItems).not.toHaveBeenCalled()
  })

  it('stops at a bulk remove error with code and BE message only', async () => {
    const api = mkApi()
    api.removeItems.mockRejectedValueOnce(axiosErr(113010, 'not in menu'))
    const res = await runMenuDeltaPlan('m', plan, api)
    expect(res).toEqual({ ok: false, code: 113010, message: 'not in menu' })
    expect(api.removeItems).toHaveBeenCalledTimes(1)
    expect(api.updateItem).not.toHaveBeenCalled()
  })

  it('does not leak JS error message', async () => {
    const api = mkApi()
    api.addItems.mockRejectedValueOnce(new Error('Network Error'))
    const res = await runMenuDeltaPlan('m', plan, api)
    expect(res).toEqual({ ok: false, code: undefined, message: undefined })
    expect(api.removeItems).not.toHaveBeenCalled()
  })
})

describe('getProductMenuTargets', () => {
  const a = product('a')
  const t = (slug: string, dayIndex: number) =>
    menu(slug, [item(`i-${slug}`, a)], {
      isTemplate: true,
      dayIndex,
      date: '2026-01-01',
    })
  const dated = (slug: string, date: string, items: IMenuItem[] = []) =>
    menu(slug, items, { isTemplate: false, date })

  it('templates Mon→Sun then dated >= today by date', () => {
    const menus = [
      dated('d3', '2026-11-25'),
      t('sun', 6),
      dated('old', '2026-11-21'),
      t('mon', 0),
      dated('today', '2026-11-22', [item('x', a)]),
    ]
    const res = getProductMenuTargets('a', menus, '2026-11-22')
    expect(res.map((r) => r.menu.slug)).toEqual(['mon', 'sun', 'today', 'd3'])
    expect(res.map((r) => r.isToday)).toEqual([false, false, true, false])
    expect(res[0].menuItem?.slug).toBe('i-mon')
    expect(res[2].menuItem?.slug).toBe('x')
    expect(res[3].menuItem).toBeUndefined()
  })
})
