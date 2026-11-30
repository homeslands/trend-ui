import { describe, it, expect, vi } from 'vitest'
import { AxiosError } from 'axios'

import { IMenu, IMenuItem } from '@/types'
import {
  applyCopyItemsSequentially,
  canUseMenuSync,
  createMenusSequentially,
  deleteMenuItemsSequentially,
  diffMenuItems,
  extractMenuDates,
  getBlankDateStatus,
  getCloneDateStatus,
  getDefaultSourceMenu,
  getMenuDayIndex,
  getNextFreeDateForWeekday,
  getTemplateWeekdayState,
  isMenuDateTaken,
  isMenuNotFoundError,
  MAX_BULK_MENU_ITEMS,
  runBulkMenuItemsInChunks,
  summarizeCloneDates,
  toDateKey,
} from '../menu-sync'

const TODAY = '2026-11-20' // Thứ 6 -> dayIndex 4

function item(
  slug: string,
  opts: { isLimit?: boolean; defaultStock?: number } = {},
): IMenuItem {
  return {
    slug,
    defaultStock: opts.defaultStock ?? 0,
    currentStock: 0,
    product: { slug, isLimit: opts.isLimit ?? false },
  } as unknown as IMenuItem
}

function nullItem(): IMenuItem {
  return { slug: 'n', product: null } as unknown as IMenuItem
}

function menu(
  slug: string,
  date: string,
  opts: {
    isTemplate?: boolean
    dayIndex?: number | null
    createdAt?: string
    menuItems?: IMenuItem[]
  } = {},
): IMenu {
  return {
    slug,
    date,
    isTemplate: opts.isTemplate ?? false,
    dayIndex: opts.dayIndex === undefined ? null : opts.dayIndex,
    createdAt: opts.createdAt ?? '2026-01-01T00:00:00.000Z',
    menuItems: opts.menuItems ?? [],
  } as unknown as IMenu
}

describe('toDateKey', () => {
  it('formats string and Date as YYYY-MM-DD', () => {
    expect(toDateKey('2026-11-23T05:00:00.000Z')).toBe('2026-11-23')
    expect(toDateKey(new Date(2026, 10, 23, 8))).toBe('2026-11-23')
  })
})

describe('getMenuDayIndex', () => {
  it('derives from date when dayIndex is null', () => {
    expect(
      getMenuDayIndex({ date: '2026-11-23', dayIndex: null as unknown as number }),
    ).toBe(0)
  })
  it('uses dayIndex when present', () => {
    expect(getMenuDayIndex({ date: '2026-11-23', dayIndex: 3 })).toBe(3)
  })
})

describe('diffMenuItems', () => {
  const G = () => item('G', { isLimit: true, defaultStock: 50 })
  it('counts added/removed/stockReset', () => {
    expect(
      diffMenuItems([G(), item('K'), item('P')], [G(), item('X')]),
    ).toEqual({ added: 2, removed: 1, stockReset: 1, isSame: false })
  })
  it('is same when identical', () => {
    expect(diffMenuItems([G(), item('K')], [G(), item('K')]).isSame).toBe(true)
  })
  it('is not same when default stock differs', () => {
    const r = diffMenuItems(
      [G()],
      [item('G', { isLimit: true, defaultStock: 10 })],
    )
    expect(r.isSame).toBe(false)
  })
  it('ignores null-product source items without crashing', () => {
    const r = diffMenuItems([nullItem(), item('K')], [item('K')])
    expect(r.added).toBe(0)
    expect(r.isSame).toBe(true)
  })
  it('counts null-product target items as removed', () => {
    expect(diffMenuItems([item('K')], [item('K'), nullItem()]).removed).toBe(1)
  })
})

describe('getNextFreeDateForWeekday', () => {
  it('skips dates that already have a menu', () => {
    expect(
      getNextFreeDateForWeekday(0, [menu('m', '2026-11-23')], TODAY),
    ).toBe('2026-11-30')
  })
  it('returns today when free and matching weekday', () => {
    expect(getNextFreeDateForWeekday(4, [], TODAY)).toBe('2026-11-20')
  })
})

describe('getCloneDateStatus', () => {
  const normalSource = menu('src', '2026-11-25')
  const templateSource = menu('tpl-src', '2026-11-27', {
    isTemplate: true,
    dayIndex: 4,
  })
  it('blocks past dates', () => {
    expect(getCloneDateStatus('2026-11-19', [], false, normalSource, TODAY)).toBe(
      'blocked',
    )
  })
  it('overwrites an existing normal menu', () => {
    const menus = [menu('t', '2026-11-24')]
    expect(
      getCloneDateStatus('2026-11-24', menus, false, normalSource, TODAY),
    ).toBe('overwrite')
  })
  it('creates on an empty date', () => {
    expect(getCloneDateStatus('2026-11-24', [], false, normalSource, TODAY)).toBe(
      'create',
    )
  })
  it('blocks a normal clone onto a template date', () => {
    const menus = [menu('t', '2026-11-24', { isTemplate: true, dayIndex: 1 })]
    expect(
      getCloneDateStatus('2026-11-24', menus, false, normalSource, TODAY),
    ).toBe('blocked')
  })
  it('template: overwrites existing template of same weekday', () => {
    const menus = [
      templateSource,
      menu('T', '2026-12-04', { isTemplate: true, dayIndex: 4 }),
    ]
    // source is a Friday template; use another source of different slug
    const src = menu('other', '2026-11-20', { isTemplate: true, dayIndex: 4 })
    expect(
      getCloneDateStatus('2026-11-27', [...menus, src], true, src, TODAY),
    ).toBe('overwrite')
  })
  it('template: blocks own weekday of source', () => {
    expect(
      getCloneDateStatus(
        '2026-11-27',
        [templateSource],
        true,
        templateSource,
        TODAY,
      ),
    ).toBe('blocked')
  })
  it('template: dayIndex null falls back to date weekday', () => {
    const src = menu('s', '2026-12-01', { isTemplate: true, dayIndex: 1 })
    const T = menu('T', '2026-12-07', { isTemplate: true, dayIndex: null })
    expect(getCloneDateStatus('2026-12-14', [src, T], true, src, TODAY)).toBe(
      'overwrite',
    )
  })
  it('template: blocks date occupied by a non-slot menu', () => {
    const normal = menu('n', '2026-11-24')
    expect(
      getCloneDateStatus('2026-11-24', [normal], true, templateSource, TODAY),
    ).toBe('blocked')
  })
})

describe('summarizeCloneDates', () => {
  it('groups into three buckets', () => {
    const src = menu('src', '2026-11-25')
    const menus = [
      menu('a', '2026-11-24'),
      menu('t', '2026-11-26', { isTemplate: true, dayIndex: 3 }),
    ]
    expect(
      summarizeCloneDates(
        ['2026-11-19', '2026-11-24', '2026-11-26', '2026-11-27'],
        menus,
        false,
        src,
        TODAY,
      ),
    ).toEqual({
      create: ['2026-11-27'],
      overwrite: ['2026-11-24'],
      blocked: ['2026-11-19', '2026-11-26'],
    })
  })
})

describe('getDefaultSourceMenu', () => {
  const todayMenu = menu('today', TODAY)
  const friTpl = menu('fri', '2026-11-13', {
    isTemplate: true,
    dayIndex: 4,
    createdAt: '2026-01-01T00:00:00.000Z',
  })
  const monTpl = menu('mon', '2026-11-16', {
    isTemplate: true,
    dayIndex: 0,
    createdAt: '2026-05-01T00:00:00.000Z',
  })
  it('prefers today normal menu', () => {
    expect(getDefaultSourceMenu([friTpl, todayMenu], TODAY)).toBe(todayMenu)
  })
  it('then template for today weekday', () => {
    expect(getDefaultSourceMenu([monTpl, friTpl], TODAY)).toBe(friTpl)
  })
  it('then latest created template', () => {
    expect(getDefaultSourceMenu([monTpl], TODAY)).toBe(monTpl)
  })
  it('undefined when empty', () => {
    expect(getDefaultSourceMenu([], TODAY)).toBeUndefined()
  })
})

describe('extractMenuDates', () => {
  it('extracts dates', () => {
    expect(
      extractMenuDates(
        'Menu already exist at target date, ...: 2026-11-24, 2026-11-25',
      ),
    ).toEqual(['2026-11-24', '2026-11-25'])
  })
  it('handles undefined', () => {
    expect(extractMenuDates(undefined)).toEqual([])
  })
})

describe('canUseMenuSync', () => {
  it('allows manager and above only', () => {
    expect(canUseMenuSync('MANAGER')).toBe(true)
    expect(canUseMenuSync('ADMIN')).toBe(true)
    expect(canUseMenuSync('SUPER_ADMIN')).toBe(true)
    expect(canUseMenuSync('STAFF')).toBe(false)
    expect(canUseMenuSync(undefined)).toBe(false)
  })
})

describe('applyCopyItemsSequentially', () => {
  it('runs sequentially, collects failures, reports progress', async () => {
    const events: string[] = []
    const copy = vi.fn(async (slug: string) => {
      events.push(`start:${slug}`)
      await Promise.resolve()
      if (slug === 'b') {
        const err = new AxiosError('fail')
        err.response = {
          data: { statusCode: 117012, message: 'x' },
        } as AxiosError['response']
        events.push(`end:${slug}`)
        throw err
      }
      events.push(`end:${slug}`)
    })
    const onProgress = vi.fn()
    const result = await applyCopyItemsSequentially(
      ['a', 'b', 'c'],
      copy,
      onProgress,
    )
    expect(result).toEqual({
      succeeded: ['a', 'c'],
      failed: [{ slug: 'b', code: 117012, message: 'x' }],
    })
    expect(events).toEqual([
      'start:a',
      'end:a',
      'start:b',
      'end:b',
      'start:c',
      'end:c',
    ])
    expect(onProgress.mock.calls.map((c) => c[0])).toEqual([1, 2, 3])
  })
})

describe('isMenuDateTaken', () => {
  const menus = [
    menu('d1', '2026-11-22'),
    menu('t-mon', '2026-11-23', { isTemplate: true, dayIndex: 0 }),
  ]

  it('blocks a date that already has any menu', () => {
    expect(isMenuDateTaken('2026-11-22', menus, false)).toBe(true)
    expect(isMenuDateTaken('2026-11-23', menus, false)).toBe(true)
    expect(isMenuDateTaken('2026-11-24', menus, false)).toBe(false)
  })

  it('template: blocks dates on a weekday that already has a template', () => {
    expect(isMenuDateTaken('2026-11-30', menus, true)).toBe(true)
    expect(isMenuDateTaken('2026-11-30', menus, false)).toBe(false)
    expect(isMenuDateTaken('2026-12-01', menus, true)).toBe(false)
  })
})

describe('isMenuNotFoundError', () => {
  const axiosErr = (statusCode: number) =>
    new AxiosError('x', undefined, undefined, undefined, {
      data: { statusCode },
    } as never)

  it('true với mã 117002', () => {
    expect(isMenuNotFoundError(axiosErr(117002))).toBe(true)
  })
  it('false với mã khác hoặc lỗi không phải axios', () => {
    expect(isMenuNotFoundError(axiosErr(500))).toBe(false)
    expect(isMenuNotFoundError(new Error('x'))).toBe(false)
    expect(isMenuNotFoundError(undefined)).toBe(false)
  })
})

describe('getBlankDateStatus', () => {
  const menus = [
    menu('n1', '2026-11-25'),
    menu('t1', '2026-11-23', { isTemplate: true }),
    menu('t2', '2026-11-24', { isTemplate: true }),
  ]
  it('blocks past dates', () => {
    expect(getBlankDateStatus('2026-11-19', [], TODAY)).toBe('blocked')
  })
  it('blocks dates with a regular menu', () => {
    expect(getBlankDateStatus('2026-11-25', menus, TODAY)).toBe('blocked')
  })
  it('blocks dates of templates, including dayIndex null', () => {
    expect(getBlankDateStatus('2026-11-23', menus, TODAY)).toBe('blocked')
    expect(getBlankDateStatus('2026-11-24', menus, TODAY)).toBe('blocked')
  })
  it('allows empty dates, including today', () => {
    expect(getBlankDateStatus('2026-11-26', menus, TODAY)).toBe('create')
    expect(getBlankDateStatus(TODAY, [], TODAY)).toBe('create')
  })
})

describe('getTemplateWeekdayState', () => {
  const t = menu('t1', '2026-11-23', { isTemplate: true })
  it('locks weekday with a template (dayIndex null derived from date)', () => {
    expect(getTemplateWeekdayState(0, [t])).toEqual({
      state: 'locked',
      template: t,
    })
  })
  it('uses explicit dayIndex', () => {
    const t2 = menu('t2', '2026-11-23', { isTemplate: true, dayIndex: 2 })
    expect(getTemplateWeekdayState(2, [t2])).toEqual({
      state: 'locked',
      template: t2,
    })
    expect(getTemplateWeekdayState(0, [t2])).toEqual({ state: 'create' })
  })
  it('returns create when none', () => {
    expect(getTemplateWeekdayState(1, [t])).toEqual({ state: 'create' })
    expect(getTemplateWeekdayState(1, [])).toEqual({ state: 'create' })
  })
})

describe('createMenusSequentially', () => {
  const axiosErr = (statusCode: number, message = 'x') => {
    const err = new AxiosError('fail')
    err.response = {
      data: { statusCode, message },
    } as AxiosError['response']
    return err
  }

  it('runs sequentially, flags non-retryable codes, reports status', async () => {
    const events: string[] = []
    const create = vi.fn(async (d: string) => {
      events.push(`start:${d}`)
      await Promise.resolve()
      events.push(`end:${d}`)
      if (d === 'b') throw axiosErr(117007, 'exists')
    })
    const onStatus = vi.fn()
    const result = await createMenusSequentially(
      ['a', 'b', 'c'],
      create,
      onStatus,
    )
    expect(result.succeeded).toEqual(['a', 'c'])
    expect(result.failed).toEqual([
      { date: 'b', code: 117007, message: 'exists', retryable: false },
    ])
    expect(events).toEqual([
      'start:a',
      'end:a',
      'start:b',
      'end:b',
      'start:c',
      'end:c',
    ])
    expect(onStatus.mock.calls).toEqual([
      ['a', 'running'],
      ['a', 'done'],
      ['b', 'running'],
      ['b', 'failed'],
      ['c', 'running'],
      ['c', 'done'],
    ])
  })

  it('treats 117003 as non-retryable and 500 / generic errors as retryable', async () => {
    const create = vi.fn(async (d: string) => {
      if (d === 'x') throw axiosErr(117003)
      if (d === 'y') throw axiosErr(500)
      throw new Error('boom')
    })
    const result = await createMenusSequentially(['x', 'y', 'z'], create)
    expect(result.succeeded).toEqual([])
    expect(result.failed.map((f) => [f.date, f.code, f.retryable])).toEqual([
      ['x', 117003, false],
      ['y', 500, true],
      ['z', undefined, true],
    ])
    expect(result.failed[2].message).toBe('boom')
  })
})

describe('deleteMenuItemsSequentially', () => {
  const axiosErr = (statusCode: number, message = 'x') => {
    const err = new AxiosError('fail')
    err.response = {
      data: { statusCode, message },
    } as AxiosError['response']
    return err
  }

  it('deletes one by one in the given order and reports status', async () => {
    const events: string[] = []
    const remove = vi.fn(async (slug: string) => {
      events.push(`start:${slug}`)
      await Promise.resolve()
      events.push(`end:${slug}`)
    })
    const onStatus = vi.fn()
    const result = await deleteMenuItemsSequentially(
      ['a', 'b', 'c'],
      remove,
      onStatus,
    )
    expect(result).toEqual({ succeeded: ['a', 'b', 'c'], failed: [] })
    expect(events).toEqual([
      'start:a',
      'end:a',
      'start:b',
      'end:b',
      'start:c',
      'end:c',
    ])
    expect(onStatus.mock.calls).toEqual([
      ['a', 'running'],
      ['a', 'done'],
      ['b', 'running'],
      ['b', 'done'],
      ['c', 'running'],
      ['c', 'done'],
    ])
  })

  it('returns the BE message, never the axios JS message ("Request failed with status code 500")', async () => {
    const withBody = (data: unknown) => {
      const err = new AxiosError('Request failed with status code 500')
      err.response = { data } as AxiosError['response']
      return err
    }
    const remove = vi.fn(async (slug: string) => {
      if (slug === 'a') throw withBody({ statusCode: 500, message: 'Lỗi máy chủ' })
      if (slug === 'b') throw withBody({ statusCode: 500 })
      if (slug === 'c') throw withBody('<html>Bad Gateway</html>')
      if (slug === 'd') throw withBody({ statusCode: 400, message: ['a', 'b'] })
    })
    const result = await deleteMenuItemsSequentially(['a', 'b', 'c', 'd'], remove)
    expect(result.failed).toEqual([
      { slug: 'a', code: 500, message: 'Lỗi máy chủ' },
      { slug: 'b', code: 500, message: undefined },
      { slug: 'c', code: undefined, message: undefined },
      { slug: 'd', code: 400, message: undefined },
    ])
  })

  it('treats 113000 (item already gone) as deleted, other errors as failed', async () => {
    const remove = vi.fn(async (slug: string) => {
      if (slug === 'b') throw axiosErr(500, 'server')
      if (slug === 'c') throw axiosErr(113000, 'not found')
      if (slug === 'd') throw new Error('boom')
    })
    const onStatus = vi.fn()
    const result = await deleteMenuItemsSequentially(
      ['a', 'b', 'c', 'd'],
      remove,
      onStatus,
    )
    expect(result.succeeded).toEqual(['a', 'c'])
    expect(result.failed).toEqual([
      { slug: 'b', code: 500, message: 'server' },
      // lỗi JS không phải câu của BE → để dialog dùng câu chung
      { slug: 'd', code: undefined, message: undefined },
    ])
    expect(onStatus.mock.calls.filter((c) => c[1] !== 'running')).toEqual([
      ['a', 'done'],
      ['b', 'failed'],
      ['c', 'done'],
      ['d', 'failed'],
    ])
  })

  it('returns empty lists for no slugs', async () => {
    const remove = vi.fn()
    expect(await deleteMenuItemsSequentially([], remove)).toEqual({
      succeeded: [],
      failed: [],
    })
    expect(remove).not.toHaveBeenCalled()
  })
})

describe('runBulkMenuItemsInChunks', () => {
  const slugs = (n: number, prefix = 's') =>
    Array.from({ length: n }, (_, i) => `${prefix}${i}`)

  it('sends everything in one request when ≤ 200 (duplicates sent once)', async () => {
    const request = vi.fn().mockResolvedValue(undefined)
    const result = await runBulkMenuItemsInChunks(['a', 'b', 'a'], request)
    expect(request).toHaveBeenCalledTimes(1)
    expect(request).toHaveBeenCalledWith(['a', 'b'])
    expect(result).toEqual({ done: ['a', 'b'], remaining: [] })
  })

  it('splits into chunks of 200', async () => {
    expect(MAX_BULK_MENU_ITEMS).toBe(200)
    const request = vi.fn().mockResolvedValue(undefined)
    const all = slugs(450)
    const result = await runBulkMenuItemsInChunks(all, request)
    expect(request.mock.calls.map(([c]) => c.length)).toEqual([200, 200, 50])
    expect(result.done).toEqual(all)
    expect(result.remaining).toEqual([])
  })

  it('stops at the first failed chunk and reports what is left', async () => {
    const boom = new Error('boom')
    const request = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(boom)
    const all = slugs(450)
    const result = await runBulkMenuItemsInChunks(all, request)
    expect(request).toHaveBeenCalledTimes(2)
    expect(result.done).toEqual(all.slice(0, 200))
    expect(result.remaining).toEqual(all.slice(200))
    expect(result.error).toBe(boom)
  })

  it('does nothing for an empty list', async () => {
    const request = vi.fn()
    expect(await runBulkMenuItemsInChunks([], request)).toEqual({
      done: [],
      remaining: [],
    })
    expect(request).not.toHaveBeenCalled()
  })
})
